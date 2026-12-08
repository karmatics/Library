/**
 * LatticeSurface: the view. The lattice is the source of truth; this never reads a caret from the DOM.
 * Two independent cursors:
 *   - WRITE HEAD (🎙️ glowing badge): where new speech lands. Can be dropped anywhere via Alt+click.
 *   - EDIT SELECTION:
 *       • Selected Word: Electric Cyan box
 *       • Selected Boundary Box: Emerald Green box surrounding punctuation + space together
 * Text size never changes. Age is shown only by colour.
 * Raw ContentEditable mode provides an instant escape hatch for standard cursor editing.
 */
class LatticeSurface {
  static h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'className') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    kids.flat().forEach(c => { if (c == null || c === false) return; el.appendChild(c instanceof Node ? c : document.createTextNode(String(c))); });
    return el;
  }

  constructor(container, lattice, policy, opts = {}) {
      this.container = container;
      this.lattice = lattice;
      this.policy = policy;
      this.opts = opts || {};
      if (lattice) lattice._surface = this;
      this.openChoice = null;
      this.openRule = null;
      this.ruleRect = null;
      this.edit = null;
      this.typing = null;
      this._typingCreatedSpanId = null;
      this.hoverTarget = null;
      this.lockHover = false;
      this.lockedHoverTarget = null;
      this.previewKeys = new Set();
      this.dragSelection = null;
      this.stagedMove = null;
      this._dragState = null;
      this._spanDom = new Map();
      this._prevFinalMap = new Map();
      this._commitMorph = null;
      this._seenCorrectionCounts = new Map();
      this._scrollRaf = 0;
      this._tentative = { visible: false, text: '', label: '🎙️ Hearing…', mode: 'normal', targetWk: null };
      this.isRawEditing = false;
      this._shiftTap = false;
      this._popSig = '';
      this._sig = '';
      this._raf = 0;
      LatticeSurface.installAutoDialogGuard();
      policy.jointLookup = (s, i) => lattice.jointFor(s, i);
      if (typeof lattice.styleFor === 'function') {
        policy.styleLookup = (s, i) => lattice.styleFor(s, i);
      }
      this._injectStyles();
      this._build();
      this._unsubL = lattice.on((ev) => {
        if (ev && ev.type === 'undoState') return;
        if (ev && ev.type === 'restore') {
          this.typing = null;
          this._typingNewWord = false;
          this._typingMidInsert = false;
          this._typingAtWriteHead = false;
          this._typingCreatedSpanId = null;
          this.edit = null;
          if (this.softRange) this.setSoftRange(null);
        }
        if (ev && ev.type === 'ingest' && this.typing !== null && !this._committingTyping) {
          this._commitTyping();
          this.edit = null;
        }
        this.requestRender();
        if (ev && ev.type === 'select' && lattice.corrections && typeof policy.addRule === 'function') {
          for (const [pairKey, count] of lattice.corrections.entries()) {
            const prevCount = this._seenCorrectionCounts.get(pairKey) || 0;
            if (count <= prevCount) continue;
            this._seenCorrectionCounts.set(pairKey, count);
            const [heard, chose] = pairKey.split('|');
            if (!heard || !chose || heard.toLowerCase() === chose.toLowerCase()) continue;
            const hKey = heard.toLowerCase().trim();
            if (policy.rules.has(hKey) || policy.disabled.has(hKey)) continue;
            if (count >= 2) {
              policy.addRule(hKey, chose, { source: 'auto', state: 'learned' });
              this.overlaySvg?._showToast?.(`✨ Learned rule: "${heard}" → "${chose}"`, {
                accent: '#facc15',
                durationMs: 5200,
                actions: [{ label: '↩ Undo rule', onClick: () => policy.removeRule(hKey) }]
              });
            } else if (count === 1) {
              this.overlaySvg?._showToast?.(`💡 Always write "${chose}" for "${heard}"?`, {
                accent: '#00f2fe',
                durationMs: 4600,
                actions: [{ label: '✓ Always', onClick: () => policy.addRule(hKey, chose, { source: 'manual', state: 'confirmed' }) }]
              });
            }
          }
        }
      });
      this._unsubP = policy.on(() => this.requestRender());
      this._timer = setInterval(() => {
        if (this.isRawEditing) return;
        const ch = this.lattice.compact();
        const sig = this.lattice.order.map(id => { const s = this.lattice.spans.get(id); return s ? this.lattice.tierOf(s)[0] + (s.final ? 'f' : 'l') : ''; }).join('');
        if (ch || sig !== this._sig) { this._sig = sig; this.render(); }
      }, 1000);
      this.render();
    }
  _injectStyles() {
          const css = `
            .ls-shell{height:100%;display:flex;flex-direction:column;overflow:hidden;background:#090d16;position:relative}
            .ls-root{flex:1;min-height:44px;overflow-y:auto;padding:12px 16px 22px;box-sizing:border-box;background:#090d16;color:#f1f5f9;outline:none;
              font-family:'Plus Jakarta Sans',-apple-system,system-ui,sans-serif;font-size:18.5px;line-height:1.8;font-weight:400;cursor:text;position:relative;display:flex;flex-direction:column}
            .ls-root.ls-compact{padding:10px 14px 18px;font-size:17px;line-height:1.78}
            .ls-doc{flex:1;min-height:40px}
            .ls-empty-hint{color:#64748b;font-style:italic;font-size:0.88em}
            .ls-span{transition:background-color 0.65s ease, color 0.65s ease}
            .ls-hot{color:#f8fafc}.ls-warm{color:#e2e8f0}.ls-cold{color:#cbd5e1}
            .ls-live{background:rgba(0,255,102,.05)}

            .ls-raw-textarea{
              flex:1;width:100%;min-height:160px;box-sizing:border-box;resize:none;
              background:#0a0e1a;color:#f8fafc;border:1.5px solid #c084fc;border-radius:8px;
              padding:12px 14px;outline:none;font:inherit;line-height:1.75;
              box-shadow:0 0 0 3px rgba(192,132,252,0.14);
            }

            @keyframes lsWordEnter{
              0%{opacity:0.22}
              100%{opacity:1}
            }
            @keyframes lsSheetUp{
              0%{transform:translateY(28px);opacity:0}
              100%{transform:translateY(0);opacity:1}
            }
            .ls-w-enter{animation:lsWordEnter 180ms cubic-bezier(0.22,1,0.36,1) both}
            .ls-w-changed{background-color:rgba(250,204,21,0.20)!important;color:#fef08a!important}

            .ls-commit-ghost{
              position:fixed;pointer-events:none;z-index:2147483647;margin:0;padding:0;
              color:#fef08a;text-shadow:0 0 16px rgba(250,204,21,0.62), 0 0 6px rgba(0,242,254,0.35);
              font-family:'Plus Jakarta Sans',-apple-system,system-ui,sans-serif;
              font-size:17px;font-weight:600;line-height:1.45;
              transform-origin:top left;will-change:transform,opacity,color;
              transition:transform 320ms cubic-bezier(0.16,1,0.3,1), opacity 280ms ease-out 70ms, color 260ms ease-out;
            }

            .ls-w, .ls-joint, .ls-joint-punct{
              transition:color 0.65s ease, background-color 0.65s ease;
              border-radius:0;
            }

            .ls-flux-theme-green-on-black .ls-flux .ls-w,
            .ls-flux-theme-green-on-black .ls-flux .ls-joint,
            .ls-flux-theme-green-on-black .ls-flux .ls-joint-punct{color:#4ade80!important;background-color:#000000!important}

            .ls-flux-theme-white-on-gray .ls-flux .ls-w,
            .ls-flux-theme-white-on-gray .ls-flux .ls-joint,
            .ls-flux-theme-white-on-gray .ls-flux .ls-joint-punct{color:#ffffff!important;background-color:#1e293b!important}

            .ls-flux-theme-green-text .ls-flux .ls-w,
            .ls-flux-theme-green-text .ls-flux .ls-joint,
            .ls-flux-theme-green-text .ls-flux .ls-joint-punct{color:#4ade80!important;background-color:transparent!important}

            .ls-flux-theme-cyan-tint .ls-flux .ls-w,
            .ls-flux-theme-cyan-tint .ls-flux .ls-joint,
            .ls-flux-theme-cyan-tint .ls-flux .ls-joint-punct{color:#7dd3fc!important;background-color:rgba(56,189,248,0.14)!important}

            .ls-flux-theme-dark-on-amber .ls-flux .ls-w,
            .ls-flux-theme-dark-on-amber .ls-flux .ls-joint,
            .ls-flux-theme-dark-on-amber .ls-flux .ls-joint-punct{color:#1c0f02!important;background-color:#fbbf24!important}

            .ls-w{display:inline;padding:0;margin:0;border:none;cursor:pointer}
            .ls-w:hover{background-color:rgba(0,242,254,.14)}
            .ls-bold{font-weight:800;color:#ffffff}
            .ls-italic{font-style:italic}

            .ls-hot .ls-choice,.ls-warm .ls-choice{text-decoration:underline dotted rgba(0,242,254,0.28);text-underline-offset:4px;cursor:pointer}
            .ls-hot .ls-choice:hover,.ls-warm .ls-choice:hover{text-decoration-color:rgba(0,242,254,0.85)}
            .ls-choice.ls-pinned{text-decoration:underline solid rgba(192,132,252,0.38)!important;text-underline-offset:4px}

            .ls-sel{background-color:rgba(0,242,254,.26)!important;color:#fff!important}
            .ls-joint-sel{background-color:rgba(16,185,129,.40)!important;color:#fff!important}
            .ls-hover-target{background-color:rgba(245,158,11,.24)!important;text-decoration:underline solid rgba(245,158,11,0.65);text-underline-offset:4px}
            .ls-splice-preview{background-color:rgba(0,255,102,.22)!important;color:#fff!important}
            .ls-drag-sel{background-color:rgba(192,132,252,.30)!important;color:#fff!important}

            .ls-joint{display:inline;padding:0;margin:0;border:none;cursor:pointer;user-select:none;color:#94a3b8}
            .ls-joint:hover{background-color:rgba(16,185,129,.22)}
            .ls-joint-punct{color:#38bdf8;font-weight:700}
            .ls-joint-space{white-space:pre-wrap}

            .ls-typing{color:#fbbf24!important;text-decoration:underline solid #fbbf24!important;font-weight:bold}
            .ls-rule{text-decoration:underline dashed rgba(245,158,11,0.32);text-underline-offset:4px}
            .ls-spell{text-decoration:underline dotted rgba(192,132,252,0.42);text-underline-offset:4px}
            .ls-cmd{color:#7dd3fc;text-decoration:underline dashed rgba(56,189,248,0.32);text-underline-offset:4px}
            .ls-literal{color:#fef3c7;text-decoration:underline dotted rgba(251,191,36,0.30);text-underline-offset:4px}
            .ls-brk{opacity:.5;padding:0 3px}

            .ls-head-caret{display:inline-block;width:2px;height:1.05em;background:#00f2fe;vertical-align:text-bottom;margin-left:2px;
              box-shadow:0 0 6px #00f2fe}
            .ls-head{display:inline-flex;align-items:center;vertical-align:middle;margin:0 2px;padding:0 3px;
              background:rgba(0,242,254,0.2);border-radius:3px;cursor:default;user-select:none}
            .ls-head-badge{font-size:11px;margin-right:2px;line-height:1}
            .ls-head-bar{display:inline-block;width:2px;height:14px;background:#00f2fe}

            .ls-speaking-dock{flex-shrink:0;display:none;flex-direction:column;
              border-top:2px solid #00ff66;background:#050b09;padding:6px 14px 6px;box-sizing:border-box;
              transition:border-color 0.2s ease, background-color 0.2s ease}
            .ls-speaking-dock.visible{display:flex}
            .ls-speaking-dock.edit-mode{border-top-color:#f59e0b;background:#0d0904}
            .ls-speaking-dock.idle{border-top-color:#1e293b;background:#070a13}
            .ls-speaking-dock-txt{font-size:19px;line-height:1.4;color:#ffffff;font-weight:500;word-break:break-word;
              min-height:28px;max-height:84px;overflow-y:auto;padding-bottom:2px}
            .ls-speaking-dock.idle .ls-speaking-dock-txt{font-size:13px;color:#475569;font-style:italic;line-height:28px}
            .ls-speaking-dock-foot{flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:4px;
              padding-top:3px;border-top:1px solid rgba(255,255,255,0.06);font-family:monospace;font-size:10px;color:#64748b}
            .ls-speaking-dock.active .ls-speaking-dock-lbl{color:#00ff66;font-weight:700}
            .ls-speaking-dock.edit-mode .ls-speaking-dock-lbl{color:#f59e0b;font-weight:700}

            .ls-beam-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:8;overflow:visible}

            .ls-glide-ghost{position:fixed;pointer-events:none;z-index:2147483645;margin:0;padding:0;
              color:#00ff66;text-shadow:0 0 10px rgba(0,255,102,0.55);font-family:'Plus Jakarta Sans',system-ui,sans-serif;
              font-size:19px;font-weight:500;line-height:1.4;transform-origin:top left;will-change:transform,opacity;
              transition:transform 0.28s cubic-bezier(0.22,1,0.36,1), opacity 0.28s ease-out, color 0.28s ease-out}

            .ls-move-banner{position:sticky;top:0;z-index:12;background:rgba(39,16,82,0.96);border-bottom:1.5px solid #c084fc;
              border-radius:6px;padding:6px 12px;margin-bottom:8px;display:none;justify-content:space-between;align-items:center;
              gap:8px;font-family:monospace;font-size:11.5px;color:#f3e8ff}

            .ls-tentative-popup{position:fixed;top:0;left:0;z-index:2147483647;display:none;max-width:460px;min-width:160px;
              background:#000000;color:#ffffff;border:2px solid #00ff66;border-radius:8px;padding:9px 13px;
              box-shadow:0 4px 20px rgba(0,255,102,0.45),0 8px 26px rgba(0,0,0,0.9);pointer-events:none;
              font-family:system-ui,sans-serif;font-size:17px;line-height:1.45;white-space:pre-wrap;word-break:break-word;
              transition:transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1)}
            .ls-tentative-hdr{font-family:monospace;font-size:10px;font-weight:800;color:#00ff66;letter-spacing:.05em;text-transform:uppercase;margin-bottom:3px}
            .ls-tentative-connector{position:fixed;top:0;left:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483646;display:none;overflow:visible}
            .ls-tentative-connector path{fill:none;stroke:#00ff66;stroke-width:2px;filter:drop-shadow(0 0 4px #00ff66)}

            .ls-raw-banner{flex-shrink:0;background:linear-gradient(135deg,#271052,#0f172a);
              border:1.5px solid #c084fc;border-radius:8px;padding:7px 12px;margin-bottom:10px;
              display:flex;justify-content:space-between;align-items:center;gap:10px;font-family:monospace;font-size:11.5px;flex-wrap:wrap}

            .ls-pop{position:fixed;z-index:2147483647;display:none;min-width:260px;max-width:380px;background:#0f1624;
              border:1.5px solid #00f2fe;border-radius:10px;padding:12px;box-shadow:0 14px 40px rgba(0,0,0,.85),0 0 18px rgba(0,242,254,.25);
              font-family:system-ui,sans-serif;font-size:12.5px;color:#e2e8f0}
            .ls-pop.ls-pop-sheet{
              left:0!important;right:0!important;top:auto!important;bottom:0!important;
              width:100%!important;max-width:none!important;min-width:0!important;box-sizing:border-box;
              border-radius:18px 18px 0 0;border-left:none;border-right:none;border-bottom:none;
              padding:18px 16px max(20px, env(safe-area-inset-bottom));
              background:rgba(10,15,28,0.98);backdrop-filter:blur(16px);
              max-height:58vh;overflow-y:auto;
              animation:lsSheetUp 220ms cubic-bezier(0.16,1,0.3,1) both;
            }
            .ls-pop.ls-pop-sheet::before{
              content:'';display:block;width:42px;height:4px;border-radius:99px;
              background:rgba(148,163,184,0.45);margin:-6px auto 12px;
            }
            .ls-pop.ls-pop-sheet .ls-chip{min-height:44px;padding:10px 12px;font-size:15px}
            .ls-pop.ls-pop-sheet .ls-btn{min-height:40px;padding:8px 14px;font-size:14px}
            .ls-pop.ls-pop-sheet .ls-in{min-height:40px;font-size:15px}
            .ls-pop-title{font-size:10.5px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#00f2fe;margin-bottom:8px}
            .ls-chips{display:flex;flex-direction:column;gap:5px}
            .ls-chip{display:flex;align-items:center;gap:8px;justify-content:space-between;text-align:left;cursor:pointer;
              background:rgba(255,255,255,.04);border:1px solid #1e293b;border-radius:7px;padding:6px 9px;color:#e2e8f0;font:inherit}
            .ls-chip:hover{border-color:#00f2fe}
            .ls-chip.sel{background:rgba(0,242,254,.14);border-color:#00f2fe}
            .ls-chip-t{font-weight:700}
            .ls-chip-m{color:#64748b;font-size:10.5px;margin-left:auto}
            .ls-chip-ok{color:#00f2fe;font-weight:800}
            .ls-row{display:flex;gap:6px;margin-top:8px}
            .ls-in{flex:1;background:#070a13;border:1px solid #30363d;border-radius:6px;color:#00f2fe;padding:5px 8px;font:inherit;outline:none}
            .ls-btn{background:rgba(255,255,255,.05);border:1px solid #334155;border-radius:6px;color:#e2e8f0;padding:5px 10px;cursor:pointer;font:inherit;font-weight:700}
            .ls-btn:hover{border-color:#00f2fe}
            .ls-btn.pri{background:linear-gradient(135deg,#0284c7,#00f2fe);color:#070a13;border:none}
            .ls-leader{position:fixed;top:0;left:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483646;display:none;overflow:visible}
            .ls-leader path{fill:none;stroke:#00f2fe;stroke-width:2;filter:drop-shadow(0 0 4px #00f2fe)}
            .ls-touch-bar{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2147483640;max-width:94vw;overflow-x:auto;
              background:rgba(15,22,36,0.96);border:1.5px solid #00f2fe;border-radius:30px;padding:4px 8px;
              box-shadow:0 12px 36px rgba(0,0,0,0.8),0 0 16px rgba(0,242,254,0.3);display:flex;align-items:center;gap:4px;
              font-family:monospace;font-size:11.5px;backdrop-filter:blur(12px)}
            @media (pointer: coarse), (max-width: 680px) {
              .ls-touch-bar{bottom:max(12px, env(safe-area-inset-bottom));padding:6px 10px;gap:6px}
              .ls-tb-btn{min-height:36px;min-width:36px;padding:6px 11px;font-size:13px}
            }
            .ls-tb-btn{background:rgba(255,255,255,0.06);border:1px solid #334155;border-radius:16px;color:#e2e8f0;
              padding:4px 8px;cursor:pointer;font:inherit;font-weight:700;display:inline-flex;align-items:center;justify-content:center;
              min-width:28px;flex-shrink:0;transition:all 0.12s}
            .ls-tb-btn:hover{background:#00f2fe;color:#070a13;border-color:#00f2fe}
            .ls-tb-btn.green{color:#10b981;border-color:rgba(16,185,129,0.4)}
            .ls-tb-btn.cyan{color:#00f2fe;border-color:rgba(0,242,254,0.4)}
            .ls-tb-btn.gold{color:#fbbf24;border-color:rgba(251,191,36,0.4)}
          `;
          if (typeof applyCss === 'function') applyCss(css, 'LatticeSurfaceStyles');
          else {
            let s = document.getElementById('LatticeSurfaceStyles');
            if (!s) { s = document.createElement('style'); s.id = 'LatticeSurfaceStyles'; document.head.appendChild(s); }
            s.textContent = css;
          }
        }

  _build() {
          const h = LatticeSurface.h;
          this.rawBanner = h('div', { className: 'ls-raw-banner', style: { display: 'none' } });
          this.moveBanner = h('div', { className: 'ls-move-banner' });
          this.doc = h('div', { className: 'ls-doc' });
          this.rawTextarea = null;
          this.softRange = null;
          this._wheelSelectMode = false;
          this._lastPointerMoveAt = 0;
          this._lastEditPickAt = 0;
          this._lastNormalDictationAt = 0;
          this._longPressTimer = 0;
          this._longPressStart = null;

          try {
            this._dragMoveEnabled = localStorage.getItem('dictation_drag_move') === '1';
          } catch (e) {
            this._dragMoveEnabled = false;
          }

          const rootCls = this.opts && this.opts.compact ? 'ls-root ls-compact' : 'ls-root';
          this.root = h('div', {
            className: rootCls,
            tabindex: '0',
            role: 'textbox',
            'aria-multiline': 'true',
            'aria-label': 'Dictation document',
            'data-aardvark-ignore': 'true',
            'data-keycommand-ignore': 'true'
          }, this.rawBanner, this.moveBanner, this.doc);

          this.pasteBuffer = [];
          this.pasteDock = h('div', {
            className: 'ls-paste-dock',
            style: {
              display: 'none', flexShrink: '0', flexWrap: 'wrap', gap: '6px', alignItems: 'center',
              padding: '6px 12px', background: '#0b1220', borderTop: '1px solid #1e293b',
              fontFamily: 'monospace', fontSize: '11px'
            }
          });

          this.shelfText = h('div', { className: 'ls-speaking-dock-txt' }, 'Listening… speak naturally');
          this.shelfLabel = h('span', { className: 'ls-speaking-dock-lbl' }, '🎙️ Listening');
          this.shelfCancelBtn = h('button', {
            className: 'ls-btn',
            style: { padding: '1px 8px', fontSize: '10px', color: '#fbbf24', borderColor: '#f59e0b66' },
            onclick: (e) => {
              e.stopPropagation();
              if (typeof this.opts.onCancelEdit === 'function') this.opts.onCancelEdit();
              else if (typeof this.opts.onEscape === 'function') this.opts.onEscape();
              else {
                this.setHoverLock(false);
                this.setSplicePreview([]);
                this.hideTentativePopup();
              }
            }
          }, '✕ Cancel');
          this.speakingDock = h('div', { className: 'ls-speaking-dock' },
            this.shelfText,
            h('div', { className: 'ls-speaking-dock-foot' }, this.shelfLabel, this.shelfCancelBtn)
          );

          const NS = 'http://www.w3.org/2000/svg';
          this.beamSvg = document.createElementNS(NS, 'svg');
          this.beamSvg.setAttribute('class', 'ls-beam-svg');
          const defs = document.createElementNS(NS, 'defs');
          const grad = document.createElementNS(NS, 'linearGradient');
          grad.setAttribute('id', 'ls-beam-grad');
          grad.setAttribute('x1', '0%'); grad.setAttribute('y1', '0%');
          grad.setAttribute('x2', '0%'); grad.setAttribute('y2', '100%');
          this.beamStop1 = document.createElementNS(NS, 'stop');
          this.beamStop1.setAttribute('offset', '0%');
          this.beamStop1.setAttribute('stop-color', '#facc15');
          this.beamStop1.setAttribute('stop-opacity', '0.24');
          this.beamStop2 = document.createElementNS(NS, 'stop');
          this.beamStop2.setAttribute('offset', '100%');
          this.beamStop2.setAttribute('stop-color', '#facc15');
          this.beamStop2.setAttribute('stop-opacity', '0.07');
          grad.append(this.beamStop1, this.beamStop2);
          defs.appendChild(grad);

          this.beamFill = document.createElementNS(NS, 'path');
          this.beamFill.setAttribute('fill', 'url(#ls-beam-grad)');
          this.beamEdgeL = document.createElementNS(NS, 'path');
          this.beamEdgeL.setAttribute('fill', 'none');
          this.beamEdgeL.setAttribute('stroke', '#facc15');
          this.beamEdgeL.setAttribute('stroke-width', '1.4');
          this.beamEdgeL.setAttribute('opacity', '0.75');
          this.beamEdgeR = document.createElementNS(NS, 'path');
          this.beamEdgeR.setAttribute('fill', 'none');
          this.beamEdgeR.setAttribute('stroke', '#facc15');
          this.beamEdgeR.setAttribute('stroke-width', '1.4');
          this.beamEdgeR.setAttribute('opacity', '0.75');
          this.beamSvg.append(defs, this.beamFill, this.beamEdgeL, this.beamEdgeR);
          this._beamCur = null;
          this._beamRaf = 0;

          this.shell = h('div', { className: 'ls-shell', 'data-aardvark-ignore': 'true' }, this.root, this.pasteDock, this.speakingDock, this.beamSvg);
          this.container.appendChild(this.shell);

          this.pop = h('div', { className: 'ls-pop' });
          this.leader = document.createElementNS(NS, 'svg');
          this.leader.setAttribute('class', 'ls-leader');
          this.leaderPath = document.createElementNS(NS, 'path');
          this.leader.appendChild(this.leaderPath);

          this.tentativeHeader = h('div', { className: 'ls-tentative-hdr' }, '🎙️ Listening…');
          this.tentativeText = h('div', {});
          this.tentativePop = h('div', { className: 'ls-tentative-popup' }, this.tentativeHeader, this.tentativeText);
          this.tentativeSvg = document.createElementNS(NS, 'svg');
          this.tentativeSvg.setAttribute('class', 'ls-tentative-connector');
          this.tentativePath = document.createElementNS(NS, 'path');
          this.tentativeSvg.appendChild(this.tentativePath);

          this.touchBar = h('div', { className: 'ls-touch-bar', style: { display: 'none' } });
          document.body.appendChild(this.pop);
          document.body.appendChild(this.leader);
          document.body.appendChild(this.tentativeSvg);
          document.body.appendChild(this.tentativePop);
          document.body.appendChild(this.touchBar);

          if (typeof LatticeOverlaySvg !== 'undefined') {
            this.overlaySvg = new LatticeOverlaySvg(this);
          }
          this.applyAppearance();

          const clearLongPress = () => {
            if (this._longPressTimer) {
              clearTimeout(this._longPressTimer);
              this._longPressTimer = 0;
            }
            this._longPressStart = null;
          };

          this.root.addEventListener('click', e => {
            this._justTypedEnd = false;
            this._onClick(e);
          });
          this.root.addEventListener('dblclick', () => {
            if (!this.isRawEditing) this.enterRawEdit();
          });
          this.root.addEventListener('keydown', this._onRootKey = e => this._handleKey(e));
          this.root.addEventListener('keyup', this._onRootKeyUp = e => {
            if (!this.isRawEditing && !e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation();
            if (e.key === 'Shift' && this._shiftTap && this.typing === null) this._toggleCap();
            if (e.key === 'Shift') this._shiftTap = false;
          });
          this.root.addEventListener('blur', () => { if (!this.isRawEditing) this._commitTyping(); });
          this.root.addEventListener('copy', e => this._onCopy(e));
          this.root.addEventListener('cut', e => this._onCut(e));
          this.root.addEventListener('paste', e => this._onPaste(e));
          this.root.addEventListener('wheel', e => {
            if (this._scrollRaf) { cancelAnimationFrame(this._scrollRaf); this._scrollRaf = 0; }
            if (this.isRawEditing) return;
            const minDelta = this.lockHover ? 10 : 2;
            if (Math.abs(e.deltaY) < minDelta) return;
            const canScroll = this.root.scrollHeight > this.root.clientHeight + 4;
            if (e.shiftKey || e.altKey || this._wheelSelectMode || this.lockHover || (this.previewKeys && this.previewKeys.size) || (!canScroll && (this.hoverTarget || this.softRange))) {
              e.preventDefault();
              this._rollSoftRange(e.deltaY);
            }
          }, { passive: false });

          this.root.addEventListener('pointerdown', e => {
            if (this.isRawEditing || e.button !== 0 || e.altKey) return;

            if (e.pointerType === 'touch' || e.pointerType === 'pen') {
              clearLongPress();
              const hitEl = e.target.closest && e.target.closest('.ls-w[data-wk], .ls-joint');
              if (hitEl && hitEl.dataset.span && typeof this.lattice.splitSpanAt === 'function') {
                this._longPressStart = { x: e.clientX, y: e.clientY };
                this._longPressTimer = setTimeout(() => {
                  this._longPressTimer = 0;
                  this._longPressStart = null;
                  if (!hitEl.isConnected) return;
                  const isWord = hitEl.classList.contains('ls-w');
                  const r = hitEl.getBoundingClientRect();
                  const after = isWord ? ((e.clientX - r.left) >= r.width / 2) : true;
                  const targetIdx = +hitEl.dataset.idx + (after ? 1 : 0);
                  this.lattice.splitSpanAt(hitEl.dataset.span, targetIdx);
                  if (typeof this.opts.onWriteHeadMoved === 'function') this.opts.onWriteHeadMoved();
                  this._skipNextClick = true;
                  setTimeout(() => { this._skipNextClick = false; }, 120);
                  try { navigator.vibrate?.(18); } catch (_) {}
                  this.overlaySvg?._playHaloBloom?.([r]);
                  this.overlaySvg?._showToast?.('📍 Write head moved here', { accent: '#00f2fe', durationMs: 2000 });
                }, 480);
              }
            }

            const dragEnabled = this._dragMoveEnabled || (typeof DictationSettings !== 'undefined' && DictationSettings.get().dragMoveMode);
            if (!dragEnabled || this.stagedMove) return;
            const wEl = e.target.closest && e.target.closest('.ls-w[data-wk]');
            if (!wEl) return;
            const allW = [...this.doc.querySelectorAll('.ls-w[data-wk]')];
            const startIndex = allW.indexOf(wEl);
            if (startIndex === -1) return;
            this._dragState = { startX: e.clientX, startY: e.clientY, startIndex, curIndex: startIndex, active: false };
          });

          this.root.addEventListener('pointermove', e => {
            if (this._longPressStart && Math.hypot(e.clientX - this._longPressStart.x, e.clientY - this._longPressStart.y) > 10) {
              clearLongPress();
            }
            this._lastPointerX = e.clientX;
            this._lastPointerMoveAt = Date.now();
            const sp = e.target.closest && e.target.closest('.ls-span');
            if (sp) this.lattice.touch(sp.dataset.span);

            if (this._dragState && (e.buttons & 1)) {
              const dist = Math.hypot(e.clientX - this._dragState.startX, e.clientY - this._dragState.startY);
              const wEl = e.target.closest && e.target.closest('.ls-w[data-wk]');
              if (dist > 10 && wEl) {
                const allW = [...this.doc.querySelectorAll('.ls-w[data-wk]')];
                const curIdx = allW.indexOf(wEl);
                if (curIdx !== -1) {
                  this._dragState.active = true;
                  this._dragState.curIndex = curIdx;
                  const lo = Math.min(this._dragState.startIndex, curIdx);
                  const hi = Math.max(this._dragState.startIndex, curIdx);
                  this.dragSelection = new Set(allW.slice(lo, hi + 1).map(n => n.dataset.wk));
                  this._applyHoverAndPreview();
                  return;
                }
              }
            }

            if (!this.isRawEditing) {
              const wEl = e.target.closest && e.target.closest('.ls-w[data-wk]');
              const nextWk = wEl ? wEl.dataset.wk : null;
              const curWk = this.hoverTarget ? this.hoverTarget.wk : null;
              if (nextWk !== curWk) {
                this._justTypedEnd = false;
                this.hoverTarget = wEl ? {
                  wk: wEl.dataset.wk,
                  spanId: wEl.dataset.span,
                  idx: +wEl.dataset.idx,
                  endSpan: wEl.dataset.endSpan || wEl.dataset.span,
                  endIdx: +(wEl.dataset.endIdx !== undefined ? wEl.dataset.endIdx : wEl.dataset.idx)
                } : null;
                this._applyHoverAndPreview();
              } else if (this.stagedMove && this.overlaySvg) {
                this.overlaySvg.scheduleSync();
              }
            }
          });

          this.root.addEventListener('pointerup', () => {
            clearLongPress();
            if (this._dragState && this._dragState.active) {
              const allW = [...this.doc.querySelectorAll('.ls-w[data-wk]')];
              const lo = Math.min(this._dragState.startIndex, this._dragState.curIndex);
              const hi = Math.max(this._dragState.startIndex, this._dragState.curIndex);
              const startEl = allW[lo];
              const endEl = allW[hi];
              if (startEl && endEl && allW.length > (hi - lo + 1)) {
                this.stagedMove = {
                  startSpanId: startEl.dataset.span,
                  startIdx: +startEl.dataset.idx,
                  endSpanId: endEl.dataset.endSpan || endEl.dataset.span,
                  endIdx: +(endEl.dataset.endIdx !== undefined ? endEl.dataset.endIdx : endEl.dataset.idx),
                  count: hi - lo + 1,
                  wks: new Set(allW.slice(lo, hi + 1).map(n => n.dataset.wk))
                };
                this.dragSelection = this.stagedMove.wks;
                this._skipNextClick = true;
                setTimeout(() => { this._skipNextClick = false; }, 60);
                this._syncMoveBanner();
                this._applyHoverAndPreview();
              }
            }
            this._dragState = null;
          });
          this.root.addEventListener('pointercancel', clearLongPress);

          this.root.addEventListener('pointerleave', () => {
            clearLongPress();
            if (!this.lockHover && this.hoverTarget) {
              this.hoverTarget = null;
              this._applyHoverAndPreview();
            }
          });
          this.root.addEventListener('scroll', () => {
            this._syncPopover();
            this._syncTentativePopup();
            this._scheduleBeamUpdate();
            if (this.overlaySvg) this.overlaySvg.scheduleSync();
          }, { passive: true });
          window.addEventListener('resize', this._onResize = () => {
            this._syncPopover();
            this._syncTentativePopup();
            this._scheduleBeamUpdate();
            if (this.overlaySvg) this.overlaySvg.scheduleSync();
          });
          document.addEventListener('pointerdown', this._onDown = e => {
            if (!this.openChoice && !this.openRule) return;
            if (this.pop.contains(e.target) || (e.target.closest && e.target.closest('.ls-w'))) return;
            this._closePopover();
          }, true);
          document.addEventListener('keydown', this._onDocKey = e => {
            if (e.key === 'Escape') {
              this._closePopover();
              if (this.stagedMove) this._clearStagedMove();
              if (this.softRange) this.setSoftRange(null);
              return;
            }
            if (!this.opts?.captureUnfocusedTyping || this.isRawEditing || !this.root?.isConnected) return;
            if (this.root.contains(e.target)) return;
            const ae = document.activeElement;
            const tag = ae?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ae?.isContentEditable) return;
            if (ae && ae.closest && ae.closest('.uw-dialog, .ls-pop')) return;
            const isEditShortcut = (e.ctrlKey || e.metaKey) && ['a', 'z', 'y', 'b', 'i', 'e'].includes(e.key.toLowerCase());
            const isVoiceEditActive = Boolean(this.lockHover || (this._tentative?.visible && this._tentative?.mode === 'edit'));
            const isNavKey = !e.ctrlKey && !e.metaKey && !e.altKey && ['Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key);
            const isTypingKey = !e.ctrlKey && !e.metaKey && !e.altKey && (
              e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Enter' ||
              (e.key.length === 1 && (e.key !== ' ' || isVoiceEditActive || tag !== 'BUTTON'))
            );
            if (isEditShortcut || isTypingKey || isNavKey) {
              if (tag === 'BUTTON') ae.blur();
              this.root.focus({ preventScroll: true });
              this._handleKey(e);
            }
          });
        }
  requestRender() {
    if (this.isRawEditing) return;
    if (!this._raf) this._raf = requestAnimationFrame(() => this.render());
  }

  _head() {
        const L = this.lattice;
        if (this.overlaySvg) {
          return LatticeSurface.h('span', {
            className: 'ls-head-caret',
            style: { width: '0px', marginLeft: '0px', opacity: '0', pointerEvents: 'none' },
            title: 'Write Head (floating SVG caret)'
          });
        }
        const atEnd = L.order.length > 0 && L.writeAfter === L.order[L.order.length - 1];
        if (atEnd || !L.order.length) {
          return LatticeSurface.h('span', { className: 'ls-head-caret', title: 'Write Head (new speech lands here)' });
        }
        return LatticeSurface.h('span', { className: 'ls-head', title: 'Mid-Document Write Head: Next speech lands here' },
          LatticeSurface.h('span', { className: 'ls-head-badge' }, '🎙️'),
          LatticeSurface.h('span', { className: 'ls-head-bar' })
        );
      }

  render() {
          this._raf = 0;
          if (this.isRawEditing) return;
          this._ensureOverlaySvg();
          const h = LatticeSurface.h, L = this.lattice, doc = this.doc;
          const nearBottom = this.root.scrollHeight - this.root.scrollTop - this.root.clientHeight < 110;
          const cfg = typeof DictationSettings !== 'undefined' ? DictationSettings.get() : {};
          const displayStyle = cfg.interimDisplay || 'inline';
          const fluxTheme = cfg.fluxTheme || 'green-on-black';

          doc.className = `ls-doc ls-flux-theme-${fluxTheme}`;

          const items = this.policy.apply(L.allItems());
          const bySpan = new Map();
          for (const it of items) {
            if (!bySpan.has(it.spanId)) bySpan.set(it.spanId, []);
            bySpan.get(it.spanId).push(it);
          }

          const currWordItems = [];
          let scanPrev = null;
          for (const id of L.order) {
            const sp = L.spans.get(id), group = bySpan.get(id);
            if (!sp || !group) continue;
            for (let i = 0; i < group.length; i++) {
              const it = group[i];
              if (it.empty) { scanPrev = it; continue; }
              if (scanPrev && (it.jointPunct || it.kind === 'punct')) { scanPrev = it; continue; }
              if (it.kind !== 'break') currWordItems.push(it);
              scanPrev = it;
            }
          }

          const prevTexts = Array.isArray(this._prevWordTexts) ? this._prevWordTexts : [];
          const currTexts = currWordItems.map(it => String(it.text || ''));
          const freshItems = new Set();

          if (currTexts.length > 0 && !this._suppressNextWordAnim && !(prevTexts.length === 0 && currTexts.length > 4)) {
            const m = prevTexts.length;
            const n = currTexts.length;
            const matched = new Uint8Array(n);

            let p0 = 0, c0 = 0;
            while (p0 < m && c0 < n && prevTexts[p0] === currTexts[c0]) {
              matched[c0] = 1;
              p0++; c0++;
            }
            let p1 = m - 1, c1 = n - 1;
            while (p1 >= p0 && c1 >= c0 && prevTexts[p1] === currTexts[c1]) {
              matched[c1] = 1;
              p1--; c1--;
            }

            const pm = p1 - p0 + 1;
            const cn = c1 - c0 + 1;
            if (pm > 0 && cn > 0) {
              if (pm * cn > 40000) {
                for (let j = c0; j <= c1; j++) matched[j] = 1;
              } else {
                const cols = cn + 1;
                const dp = new Uint16Array((pm + 1) * cols);
                for (let i = 1; i <= pm; i++) {
                  const pw = prevTexts[p0 + i - 1];
                  const rowOff = i * cols;
                  const prevOff = (i - 1) * cols;
                  for (let j = 1; j <= cn; j++) {
                    if (pw === currTexts[c0 + j - 1]) {
                      dp[rowOff + j] = dp[prevOff + j - 1] + 1;
                    } else {
                      const up = dp[prevOff + j];
                      const left = dp[rowOff + j - 1];
                      dp[rowOff + j] = up >= left ? up : left;
                    }
                  }
                }
                let i = pm, j = cn;
                while (i > 0 && j > 0) {
                  if (prevTexts[p0 + i - 1] === currTexts[c0 + j - 1]) {
                    matched[c0 + j - 1] = 1;
                    i--; j--;
                  } else if (dp[(i - 1) * cols + j] >= dp[i * cols + j - 1]) {
                    i--;
                  } else {
                    j--;
                  }
                }
              }
            }

            for (let k = 0; k < n; k++) {
              if (!matched[k]) freshItems.add(currWordItems[k]);
            }
          }
          this._suppressNextWordAnim = false;
          this._prevWordTexts = currTexts;

          const liveParts = [];
          for (const id of L.order) {
            const sp = L.spans.get(id);
            if (sp && !sp.final) {
              const g = bySpan.get(id) || [];
              const txt = g.filter(x => !x.empty && x.kind !== 'break').map(x => x.text).join(' ').trim();
              if (txt) liveParts.push(txt);
            }
          }
          this._liveLatticeInterim = liveParts.join(' ').trim();

          const desired = [];
          if (!L.order.length) {
            if (!this._emptyHintEl) {
              this._emptyHintEl = h('span', { className: 'ls-empty-hint' }, this.opts.placeholder || 'Click Listen to dictate, start typing, or press Ctrl+E for Plain Text mode.');
            }
            desired.push(this._emptyHintEl);
          }
          if (L.writeAfter === null) {
            this._headEl = this._head();
            desired.push(this._headEl);
          }

          let glideSpanEl = null;
          const pendingGlide = (this._pendingGlide && Date.now() - this._pendingGlide.ts < 1200) ? this._pendingGlide : null;
          const pendingMorph = (this._commitMorph && Date.now() - this._commitMorph.ts < 1500) ? this._commitMorph : null;

          let prev = null;
          const seenSpans = new Set();
          const changedEls = [];

          for (const id of L.order) {
            const span = L.spans.get(id), group = bySpan.get(id);
            if (span && group) {
              seenSpans.add(id);
              const tier = L.tierOf(span);
              const wasFinal = this._prevFinalMap.get(id);
              const justFinalized = Boolean(wasFinal === false && span.final && displayStyle === 'inline');
              this._prevFinalMap.set(id, !!span.final);

              const typingInThisSpan = this.typing !== null && this.edit && this.edit.spanId === id;
              const spanSig = JSON.stringify([
                Boolean(prev),
                prev ? prev.jointKey : null,
                prev ? (L.jointFor(prev.endSpan, prev.endIdx)?.punct || '') : '',
                typingInThisSpan ? `${this.edit.idx}:${this.typing}` : '',
                group.map(it => [
                  it.text, it.kind || '', it.empty ? 1 : 0, it.choiceId || '', it.alts || 0, it.pinned ? 1 : 0,
                  it.style?.bold ? 1 : 0, it.style?.italic ? 1 : 0,
                  L.jointFor(it.endSpan, it.endIdx)?.punct || ''
                ])
              ]);

              let el = this._spanDom.get(id);
              const needsRebuild = !el || el._spanSig !== spanSig;

              if (!el) {
                el = h('span', { 'data-span': id });
                this._spanDom.set(id, el);
              }

              const baseCls = `ls-span ls-${tier}` + (!span.final ? (displayStyle === 'inline' ? ' ls-flux' : ' ls-live') : '');

              if (needsRebuild) {
                const children = [];
                for (let i = 0; i < group.length; i++) {
                  const it = group[i];
                  const common = {
                    'data-span': it.spanId,
                    'data-idx': it.idx,
                    'data-end-span': it.endSpan || it.spanId,
                    'data-end-idx': it.endIdx !== undefined ? it.endIdx : it.idx,
                    'data-wk': `${it.spanId}:${it.idx}`,
                    'data-jk': it.jointKey
                  };
                  if (it.empty) {
                    children.push(h('span', { className: 'ls-w ls-choice', 'data-choice': it.choiceId, title: 'Deleted by choice — click to restore', ...common }, '⌀'));
                    prev = it; continue;
                  }

                  if (prev && (it.jointPunct || it.kind === 'punct' || DictationPolicy.needsSpace(prev, it))) {
                    const jointK = prev.jointKey;
                    const jointData = L.jointFor(prev.endSpan, prev.endIdx);
                    const punctText = (it.jointPunct || it.kind === 'punct') ? it.text : (jointData?.punct || '');
                    const hasSpace = it.kind !== 'break';

                    const jointBox = h('span', {
                      className: 'ls-joint',
                      'data-joint': jointK,
                      'data-span': prev.endSpan,
                      'data-idx': prev.endIdx,
                      title: 'Space Joint [Click to insert here | Type , . ? to punctuate | Shift to capitalize next]'
                    },
                      punctText ? h('span', { className: 'ls-joint-punct' }, punctText) : null,
                      hasSpace ? h('span', { className: 'ls-joint-space' }, ' ') : null
                    );
                    children.push(jointBox);

                    if (it.jointPunct || it.kind === 'punct') {
                      prev = it;
                      continue;
                    }
                  }

                  const cls = ['ls-w'];
                  let wordTitle = null;
                  if (it.choiceId && it.alts > 1) {
                    cls.push('ls-choice');
                    wordTitle = it.pinned ? 'Pinned reading — click to change or unpin' : 'Multiple speech readings — click to view alternatives';
                  }
                  if (it.pinned) cls.push('ls-pinned');
                  if (it.kind === 'rule') {
                    cls.push('ls-rule');
                    wordTitle = `Replacement rule (heard "${it.raw || it.phrase || ''}") — click to revert or edit`;
                  } else if (it.kind === 'literal') {
                    cls.push('ls-literal');
                    wordTitle = 'Literal word (escaped command or rule) — click for options';
                  } else if (it.kind === 'break') {
                    cls.push('ls-cmd');
                    wordTitle = 'Paragraph break command — click to treat as plain words';
                  }
                  if (it.style && it.style.bold) cls.push('ls-bold');
                  if (it.style && it.style.italic) cls.push('ls-italic');

                  const isBeingTyped = this.typing !== null && this.edit && it.kind !== 'break' && this.edit.spanId === it.spanId && this.edit.idx === it.idx;
                  const isFreshWord = freshItems.has(it) && it.kind !== 'break' && !isBeingTyped;
                  const shouldSoftEnter = isFreshWord && (!span.final || justFinalized) && !pendingMorph;
                  const shouldWarmHighlight = isFreshWord && span.final && !justFinalized;

                  if (shouldSoftEnter) cls.push('ls-w-enter');
                  else if (shouldWarmHighlight && !pendingMorph) cls.push('ls-w-changed');

                  let text = it.text;
                  if (isBeingTyped) {
                    text = this.typing || '…'; cls.push('ls-typing');
                    wordTitle = 'Typing — press Space/Enter to finish or Escape to cancel';
                  }
                  const attrs = {
                    className: cls.join(' '), ...common,
                    title: wordTitle,
                    'data-choice': it.choiceId && it.alts > 1 ? it.choiceId : null,
                    'data-phrase': it.phrase || null, 'data-raw': it.raw || null, 'data-kind': it.kind || null
                  };
                  if (it.kind === 'break') {
                    children.push(h('span', { ...attrs, className: attrs.className + ' ls-brk' }, '¶'));
                    children.push(h('br'));
                    children.push(h('br'));
                  } else {
                    const wordEl = h('span', attrs, text);
                    if (shouldSoftEnter) {
                      wordEl.addEventListener('animationend', () => wordEl.classList.remove('ls-w-enter'), { once: true });
                    } else if (shouldWarmHighlight) {
                      changedEls.push(wordEl);
                    }
                    children.push(wordEl);
                  }
                  prev = it;
                }

                if (justFinalized) {
                  el._settlingFlux = true;
                  el.className = `ls-span ls-${tier} ls-flux`;
                  el.replaceChildren(...children);
                  el._spanSig = spanSig;
                  void el.offsetWidth;
                  const settleEl = el;
                  const settleId = id;
                  requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                      settleEl._settlingFlux = false;
                      if (settleEl.isConnected) {
                        const curSp = L.spans.get(settleId);
                        const curTier = curSp ? L.tierOf(curSp) : tier;
                        settleEl.className = `ls-span ls-${curTier}` + (curSp && !curSp.final ? (displayStyle === 'inline' ? ' ls-flux' : ' ls-live') : '');
                      }
                    });
                  });
                } else {
                  if (!el._settlingFlux) el.className = baseCls;
                  el.replaceChildren(...children);
                  el._spanSig = spanSig;
                }
              } else {
                for (let i = 0; i < group.length; i++) {
                  prev = group[i];
                }
                if (justFinalized) {
                  el._settlingFlux = true;
                  const settleEl = el;
                  const settleId = id;
                  requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                      settleEl._settlingFlux = false;
                      if (settleEl.isConnected) {
                        const curSp = L.spans.get(settleId);
                        const curTier = curSp ? L.tierOf(curSp) : tier;
                        settleEl.className = `ls-span ls-${curTier}` + (curSp && !curSp.final ? (displayStyle === 'inline' ? ' ls-flux' : ' ls-live') : '');
                      }
                    });
                  });
                } else if (!el._settlingFlux && el.className !== baseCls) {
                  el.className = baseCls;
                }
              }

              desired.push(el);
              if (pendingGlide && (span.key === pendingGlide.key || id === pendingGlide.key)) {
                glideSpanEl = el;
              }
            }
            if (id === L.writeAfter) {
              this._headEl = this._head();
              desired.push(this._headEl);
            }
          }

          for (const oldId of Array.from(this._spanDom.keys())) {
            if (!seenSpans.has(oldId)) this._spanDom.delete(oldId);
          }

          const desiredSet = new Set(desired);
          Array.from(doc.childNodes).forEach(node => {
            if (!desiredSet.has(node)) doc.removeChild(node);
          });
          desired.forEach((node, idx) => {
            const cur = doc.childNodes[idx];
            if (cur !== node) doc.insertBefore(node, cur || null);
          });

          if (pendingMorph) {
            this._commitMorph = null;
            let toRect = null;
            if (changedEls.length) {
              let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
              for (const ce of changedEls) {
                const r = ce.getBoundingClientRect();
                if (r.width <= 0 && r.height <= 0) continue;
                if (r.left < minL) minL = r.left;
                if (r.top < minT) minT = r.top;
                if (r.right > maxR) maxR = r.right;
                if (r.bottom > maxB) maxB = r.bottom;
              }
              if (minL < Infinity) {
                toRect = { x: minL, y: minT, w: Math.max(14, maxR - minL), h: Math.max(16, maxB - minT) };
              }
            }
            if (this.overlaySvg && typeof this.overlaySvg._playCommitMorph === 'function') {
              this.overlaySvg._playCommitMorph(pendingMorph, toRect, changedEls);
            } else if (changedEls.length) {
              changedEls.forEach(node => node.classList.add('ls-w-changed'));
              void doc.offsetWidth;
              requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                  changedEls.forEach(node => { if (node.isConnected) node.classList.remove('ls-w-changed'); });
                });
              });
            }
          } else if (changedEls.length) {
            void doc.offsetWidth;
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                changedEls.forEach(node => {
                  if (node.isConnected) node.classList.remove('ls-w-changed');
                });
              });
            });
          }

          if (nearBottom && !this.edit) {
            this._smoothScrollToBottom();
          }
          if (glideSpanEl && pendingGlide) {
            this._pendingGlide = null;
            this._runGlideAnimation(glideSpanEl, pendingGlide);
          }
          this._applySel();
          this._applyHoverAndPreview();
          this._syncPopover();
          this._syncTentativePopup();
          if (this.overlaySvg) this.overlaySvg.scheduleSync();
        }
  // ---------- edit selection (word + joint) ----------
  _parseKey(key) { const c = key.lastIndexOf(':'); return [key.slice(0, c), +key.slice(c + 1)]; }

  _applySel() {
      this.doc.querySelectorAll('.ls-sel,.ls-joint-sel').forEach(n => n.classList.remove('ls-sel', 'ls-joint-sel'));
      if (!this.edit || this.isRawEditing) {
        if (this.touchBar) this.touchBar.style.display = 'none';
        if (this.overlaySvg) this.overlaySvg.scheduleSync();
        return;
      }
      if (!this.overlaySvg) {
        if (!this.edit.jointOnly && this.edit.wk) {
          this.doc.querySelectorAll(`[data-wk="${this.edit.wk}"]`).forEach(n => { n.classList.add('ls-sel'); });
        }
        if (this.edit.jointKey) this.doc.querySelectorAll(`[data-joint="${this.edit.jointKey}"]`).forEach(n => n.classList.add('ls-joint-sel'));
      }
      this._renderTouchBar();
      if (this.overlaySvg) this.overlaySvg.scheduleSync();
    }

  _renderTouchBar() {
        if (!this.touchBar || !this.edit) return;
        const h = LatticeSurface.h, L = this.lattice;
        const jk = this.edit.jointKey ? this._parseKey(this.edit.jointKey) : null;
        const el = this.doc.querySelector(`.ls-w[data-wk="${this.edit.wk}"]`);
        const choiceId = el?.dataset?.choice;
        const found = choiceId ? L.findChoice(choiceId) : null;
        const hasAlts = Boolean(found && found.choice && found.choice.alts.length > 1);
        const isBold = Boolean(typeof L.styleFor === 'function' && L.styleFor(this.edit.spanId, this.edit.idx)?.bold);

        const makeBtn = (label, fn, cls = '') => h('button', { className: 'ls-tb-btn ' + cls, onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); } }, label);

        const buttons = [];
        if (typeof L.canUndo === 'function' && L.canUndo()) {
          buttons.push(makeBtn('↩️', () => L.undo(), 'cyan'));
        }
        buttons.push(
          makeBtn(isBold ? '𝐁 ✓' : '𝐁', () => this.toggleBoldSelected(), 'gold'),
          makeBtn('⇪ Shift', () => this._toggleCap(), 'cyan'),
          makeBtn(',', () => { if (jk) L.setJoint(jk[0], jk[1], { punct: ',' }); }, 'green'),
          makeBtn('.', () => { if (jk) L.setJoint(jk[0], jk[1], { punct: '.', cap: true }); }, 'green'),
          makeBtn('?', () => { if (jk) L.setJoint(jk[0], jk[1], { punct: '?', cap: true }); }, 'green'),
          makeBtn('!', () => { if (jk) L.setJoint(jk[0], jk[1], { punct: '!', cap: true }); }, 'green'),
          makeBtn('␣', () => { if (jk) L.setJoint(jk[0], jk[1], { punct: null }); }),
          makeBtn('📍 Mic Here', () => {
            if (typeof L.splitSpanAt === 'function') {
              L.splitSpanAt(this.edit.spanId, this.edit.idx + 1);
              if (typeof this.opts.onWriteHeadMoved === 'function') this.opts.onWriteHeadMoved();
            }
          }, 'cyan')
        );

        if (typeof this.opts.onPullLastHere === 'function' && L.order.length > 1) {
          buttons.push(makeBtn('🧲 Pull Last', () => this.opts.onPullLastHere(this.edit.wk), 'gold'));
        }

        if (hasAlts) {
          const alts = found.choice.alts;
          const stepAlt = (dir) => {
            const curIdx = alts.findIndex(a => a.id === found.choice.selected);
            const nextIdx = (curIdx + dir + alts.length) % alts.length;
            L.select(choiceId, alts[nextIdx].id, { user: true });
            this.requestRender();
          };
          buttons.push(makeBtn('◀ Alt', () => stepAlt(-1), 'gold'));
          buttons.push(makeBtn('Alt ▶', () => stepAlt(1), 'gold'));
        }

        buttons.push(makeBtn('⌫', () => {
          const curJ = jk ? L.jointFor(jk[0], jk[1]) : null;
          if (curJ && curJ.punct) L.setJoint(jk[0], jk[1], { punct: null });
          else L.editWord(this.edit.spanId, this.edit.idx, '');
        }));

        buttons.push(makeBtn('✕', () => { this.edit = null; this._applySel(); }));

        this.touchBar.replaceChildren(...buttons);
        this.touchBar.style.display = 'flex';
      }

  _pick(el, e) {
          this._commitTyping();
          this._typingNewWord = false;
          this._typingCreatedSpanId = null;
          this._lastEditPickAt = Date.now();
          let jk = el.dataset.jk || null;
          let jointSide = 'right';
          if (e) {
            const r = el.getBoundingClientRect();
            if (e.clientX - r.left < r.width / 2) {
              const allItems = [...this.doc.querySelectorAll('.ls-w[data-wk], .ls-joint')];
              const pos = allItems.indexOf(el);
              for (let k = pos - 1; k >= 0; k--) {
                if (allItems[k].classList.contains('ls-joint')) {
                  jk = allItems[k].dataset.joint;
                  jointSide = 'left';
                  break;
                }
              }
            }
          }
          this.edit = {
            wk: el.dataset.wk,
            spanId: el.dataset.span,
            idx: +el.dataset.idx,
            endSpan: el.dataset.endSpan || el.dataset.span,
            endIdx: +(el.dataset.endIdx !== undefined ? el.dataset.endIdx : el.dataset.idx),
            jointKey: jk,
            jointSide
          };
          this.typing = null;
          this._applySel();
        }
  _pickJoint(j) {
        const spanId = j.dataset.span;
        const idx = +j.dataset.idx;
        this._commitTyping();
        this._typingNewWord = false;
        this._lastEditPickAt = Date.now();
        this.edit = { wk: `${spanId}:${idx}`, spanId, idx, jointKey: j.dataset.joint, jointOnly: true };
        this.typing = null;
        this._applySel();
      }

  _commitTyping() {
        if (this.typing === null) return;
        this._committingTyping = true;
        const t = this.typing;
        const isNew = !!this._typingNewWord;
        this.typing = null;
        this._typingNewWord = false;
        this._typingCreatedSpanId = null;
        try {
          if (this.edit) {
            const isMultiToken = (this.edit.endSpan && this.edit.endSpan !== this.edit.spanId) ||
              (this.edit.endIdx !== undefined && this.edit.endIdx !== this.edit.idx);
            if (isMultiToken && typeof this.lattice.spliceTokenRange === 'function') {
              this.lattice.spliceTokenRange(
                this.edit.spanId, this.edit.idx,
                this.edit.endSpan || this.edit.spanId,
                this.edit.endIdx !== undefined ? this.edit.endIdx : this.edit.idx,
                DictationLattice.tokenize(t),
                { label: 'Type replacement' }
              );
            } else if (isNew && typeof this.lattice.setPlainWord === 'function') {
              this.lattice.setPlainWord(this.edit.spanId, this.edit.idx, t);
            } else if (t.length) {
              this.lattice.editWord(this.edit.spanId, this.edit.idx, t);
            } else {
              this.requestRender();
            }
          } else {
            this.requestRender();
          }
        } finally {
          this._committingTyping = false;
        }
      }

  _move(dir) {
      if (!this.edit) return;
      this._commitTyping();
      const els = [...this.doc.querySelectorAll('.ls-w[data-wk]')];
      const i = els.findIndex(n => n.dataset.wk === this.edit.wk);
      const t = els[i + dir];
      if (t) {
        this._pick(t, null);
        t.scrollIntoView({ block: 'nearest' });
      } else if (dir > 0 && this.lattice.order.length) {
        this.edit = null;
        this._applySel();
        this.lattice.setWriteHead(this.lattice.order[this.lattice.order.length - 1]);
      } else if (dir < 0) {
        this.edit = null;
        this._applySel();
        this.lattice.setWriteHead(null);
      }
    }
  _toggleCap() {
      if (this.edit && this.edit.jointKey) {
        const [s, i] = this._parseKey(this.edit.jointKey);
        const curJoint = this.lattice.jointFor(s, i) || {};
        const sp = this.doc.querySelector(`.ls-joint[data-joint="${this.edit.jointKey}"]`);
        let n = sp && sp.nextElementSibling;
        while (n && !n.classList.contains('ls-w')) n = n.nextElementSibling;
        const t = n ? n.textContent : '';
        const isUp = curJoint.cap !== undefined ? curJoint.cap : (t ? t.charAt(0) !== t.charAt(0).toLowerCase() : false);
        this.lattice.setJoint(s, i, { cap: !isUp });
        this.requestRender();
        return;
      }

      const hov = this.lockHover ? this.lockedHoverTarget : this.hoverTarget;
      if (!hov || !hov.wk) return;
      const wEl = this.doc.querySelector(`.ls-w[data-wk="${hov.wk}"]`);
      if (!wEl) return;

      const allItems = [...this.doc.querySelectorAll('.ls-w[data-wk], .ls-joint')];
      const pos = allItems.indexOf(wEl);
      let prevJointEl = null;
      for (let k = pos - 1; k >= 0; k--) {
        if (allItems[k].classList.contains('ls-joint')) {
          prevJointEl = allItems[k];
          break;
        }
      }

      const txt = wEl.textContent || '';
      const isUp = txt ? txt.charAt(0) !== txt.charAt(0).toLowerCase() : false;

      if (prevJointEl && prevJointEl.dataset.joint) {
        const [s, i] = this._parseKey(prevJointEl.dataset.joint);
        const curJoint = this.lattice.jointFor(s, i) || {};
        const effectiveUp = curJoint.cap !== undefined ? curJoint.cap : isUp;
        this.lattice.setJoint(s, i, { cap: !effectiveUp });
        this.requestRender();
      } else if (txt) {
        const flipped = (isUp ? txt.charAt(0).toLowerCase() : txt.charAt(0).toUpperCase()) + txt.slice(1);
        if (typeof this.lattice.setPlainWord === 'function') {
          this.lattice.setPlainWord(hov.spanId, hov.idx, flipped);
        } else {
          this.lattice.editWord(hov.spanId, hov.idx, flipped);
        }
      }
    }

  _handleKey(e) {
      if (this.isRawEditing) return;
      const L = this.lattice;
      const k = e.key;

      const hasActiveVoiceEdit = Boolean(this.lockHover || (this._tentative?.visible && this._tentative?.mode === 'edit') || (this.previewKeys && this.previewKeys.size));
      if (hasActiveVoiceEdit && typeof this.opts.onEditKey === 'function') {
        if (this.opts.onEditKey(e) === true) {
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'a') {
        const allW = [...this.doc.querySelectorAll('.ls-w[data-wk]')];
        if (allW.length) {
          e.preventDefault(); e.stopPropagation();
          this._commitTyping();
          this.edit = null;
          this._applySel();
          this.setSoftRange(allW[0].dataset.wk, allW[allW.length - 1].dataset.wk, allW[allW.length - 1].dataset.wk);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') {
        e.preventDefault(); e.stopPropagation();
        if (this.typing !== null) this._commitTyping();
        if (e.shiftKey) { if (typeof L.redo === 'function') L.redo(); }
        else { if (typeof L.undo === 'function') L.undo(); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'y') {
        e.preventDefault(); e.stopPropagation();
        if (this.typing !== null) this._commitTyping();
        if (typeof L.redo === 'function') L.redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (k.toLowerCase() === 'b' || k.toLowerCase() === 'i')) {
        const prop = k.toLowerCase() === 'i' ? 'italic' : 'bold';
        let rangeWords = this._getSelectionRangeWords();
        if (!rangeWords.length && this.softRange) {
          rangeWords = this.getSoftRangeElements().filter(n => n.classList?.contains('ls-w'));
        }
        if (rangeWords.length && typeof L.setTokenStyle === 'function') {
          e.preventDefault(); e.stopPropagation();
          L.pushUndo(prop === 'italic' ? 'Italic selection' : 'Bold selection');
          const firstVal = Boolean(L.styleFor(rangeWords[0].dataset.span, +rangeWords[0].dataset.idx)?.[prop]);
          rangeWords.forEach(el => L.setTokenStyle(el.dataset.span, +el.dataset.idx, { [prop]: !firstVal }, { noUndo: true }));
          this.requestRender();
          return;
        }
        if (this.edit && !this.edit.jointOnly && typeof L.setTokenStyle === 'function') {
          e.preventDefault(); e.stopPropagation();
          const cur = L.styleFor(this.edit.spanId, this.edit.idx);
          L.setTokenStyle(this.edit.spanId, this.edit.idx, { [prop]: !(cur && cur[prop]) });
          this.requestRender();
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'e') {
        e.preventDefault(); e.stopPropagation();
        this.toggleRawEdit();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      e.stopPropagation();

      if (k === 'Shift') {
        if (!e.repeat) this._shiftTap = true;
        return;
      }
      this._shiftTap = false;

      if (k === 'Home' || k === 'End') {
        e.preventDefault();
        this._commitTyping();
        this._typingMidInsert = false;
        this._typingAtWriteHead = false;
        this.edit = null;
        this.setSoftRange(null);
        this._applySel();
        if (k === 'Home') {
          L.setWriteHead(null);
          if (this.root) this.root.scrollTop = 0;
        } else {
          L.setWriteHead(L.order.length ? L.order[L.order.length - 1] : null);
          this._smoothScrollToBottom();
        }
        return;
      }

      if (k === 'Escape' && typeof this.opts.onEscape === 'function') {
        if (hasActiveVoiceEdit && this.opts.onEscape() === true) {
          e.preventDefault();
          return;
        }
      }

      if (k === 'Backspace' || k === 'Delete') {
        if (this.softRange && typeof L.spliceTokenRange === 'function') {
          e.preventDefault();
          if (this.softRange.includeTrailingPunct && typeof L.setJoint === 'function') {
            L.setJoint(this.softRange.endSpanId, this.softRange.endIdx, { punct: null });
          }
          L.spliceTokenRange(
            this.softRange.startSpanId, this.softRange.startIdx,
            this.softRange.endSpanId, this.softRange.endIdx,
            [],
            { label: 'Delete range' }
          );
          this.setSoftRange(null);
          this.render();
          return;
        }
        const rangeWords = this._getSelectionRangeWords();
        if (rangeWords.length && typeof L.spliceTokenRange === 'function') {
          e.preventDefault();
          const first = rangeWords[0];
          const last = rangeWords[rangeWords.length - 1];
          L.spliceTokenRange(
            first.dataset.span, +first.dataset.idx,
            last.dataset.endSpan || last.dataset.span,
            +(last.dataset.endIdx !== undefined ? last.dataset.endIdx : last.dataset.idx),
            [],
            { label: 'Delete selection' }
          );
          window.getSelection()?.removeAllRanges();
          this.edit = null;
          this._applySel();
          this.render();
          return;
        }
      }

      // Typing any character over an active softRange or browser drag-selection replaces it in place
      if (k.length === 1 && !'.,;:?!'.includes(k) && k !== ' ') {
        let selFirst = null, selLast = null, wasSoft = false;
        if (this.softRange && typeof L.spliceTokenRange === 'function') {
          selFirst = { spanId: this.softRange.startSpanId, idx: this.softRange.startIdx };
          selLast = { spanId: this.softRange.endSpanId, idx: this.softRange.endIdx };
          wasSoft = true;
        } else {
          const rangeWords = this._getSelectionRangeWords();
          if (rangeWords.length && typeof L.spliceTokenRange === 'function') {
            const f = rangeWords[0], l = rangeWords[rangeWords.length - 1];
            selFirst = { spanId: f.dataset.span, idx: +f.dataset.idx };
            selLast = { spanId: l.dataset.endSpan || l.dataset.span, idx: +(l.dataset.endIdx !== undefined ? l.dataset.endIdx : l.dataset.idx) };
          }
        }
        if (selFirst && selLast) {
          e.preventDefault();
          this._commitTyping();
          const firstSp = L.spans.get(selFirst.spanId);
          const newIdx = firstSp ? L.items(firstSp).filter(it => !it.empty && it.idx < selFirst.idx).length : 0;
          const ok = L.spliceTokenRange(selFirst.spanId, selFirst.idx, selLast.spanId, selLast.idx, [k], { label: 'Type over selection' });
          window.getSelection()?.removeAllRanges();
          if (wasSoft) this.setSoftRange(null);
          if (ok) {
            const sid = selFirst.spanId;
            this.edit = { wk: `${sid}:${newIdx}`, spanId: sid, idx: newIdx, endSpan: sid, endIdx: newIdx, jointKey: `${sid}:${newIdx}` };
            this.typing = k;
            this._typingNewWord = true;
            this._typingMidInsert = true;
            this._typingAtWriteHead = false;
            this._typingCreatedSpanId = null;
            this.render();
          }
          return;
        }
      }

      const finishTypedWord = () => {
        const spanId = this.edit.spanId;
        const idx = this.edit.idx;
        const wasMid = Boolean(this._typingMidInsert);
        this._commitTyping();
        this._typingNewWord = false;
        this._typingMidInsert = false;
        this._typingAtWriteHead = false;
        if (wasMid && L.spans.has(spanId)) {
          this.edit = { wk: `${spanId}:${idx}`, spanId, idx, jointKey: `${spanId}:${idx}`, jointOnly: true };
          this._applySel();
        } else {
          this.edit = null;
          this._applySel();
        }
      };

      if (!this.edit) {
        if (k === 'Escape' && typeof this.opts.onEscape === 'function') {
          if (this.opts.onEscape() === true) { e.preventDefault(); return; }
        }
        if (k === 'Backspace') {
          e.preventDefault();
          this._justTypedEnd = true;
          const target = this._getWriteHeadTargetWord();
          if (target) {
            const endSpan = target.dataset.endSpan || target.dataset.span;
            const endIdx = +(target.dataset.endIdx !== undefined ? target.dataset.endIdx : target.dataset.idx);
            const curJ = L.jointFor(endSpan, endIdx);
            if (curJ && curJ.punct) {
              L.setJoint(endSpan, endIdx, { punct: null });
              this.render();
            } else if (target.dataset.kind === 'break') {
              if (typeof L.spliceTokenRange === 'function') {
                L.spliceTokenRange(target.dataset.span, +target.dataset.idx, endSpan, endIdx, [], { label: 'Delete break' });
                this.render();
              }
            } else {
              const rawTxt = target.textContent || '';
              if (rawTxt.length > 1) {
                if (typeof L.pushUndo === 'function') L.pushUndo('Edit word');
                this.edit = {
                  wk: target.dataset.wk, spanId: target.dataset.span, idx: +target.dataset.idx,
                  endSpan, endIdx, jointKey: target.dataset.jk || null
                };
                this.typing = rawTxt.slice(0, -1);
                this._typingNewWord = true;
                this._typingAtWriteHead = true;
                this._typingMidInsert = false;
                this._typingCreatedSpanId = null;
                this.render();
              } else if (typeof L.spliceTokenRange === 'function') {
                L.spliceTokenRange(target.dataset.span, +target.dataset.idx, endSpan, endIdx, [], { label: 'Backspace word' });
                this.render();
              }
            }
          }
          return;
        }
        if (k === 'ArrowLeft' || k === 'ArrowRight') {
          e.preventDefault();
          const target = this._getWriteHeadTargetWord();
          if (target) this._pick(target, null);
          return;
        }
        if (k === 'ArrowUp' || k === 'ArrowDown') {
          e.preventDefault();
          this._moveVertical(k === 'ArrowDown' ? 1 : -1);
          return;
        }
        if (k === 'Enter') {
          e.preventDefault();
          this._justTypedEnd = true;
          if (typeof L.insertTokensAtWriteHead === 'function') {
            L.insertTokensAtWriteHead(['new', 'paragraph'], { label: 'New paragraph' });
            this.render();
          }
          return;
        }
        if (k === ' ') {
          e.preventDefault();
          this._justTypedEnd = true;
          return;
        }
        if (k.length === 1 && '.,;:?!'.includes(k)) {
          e.preventDefault();
          const hov = !this._justTypedEnd ? (this.lockHover ? this.lockedHoverTarget : this.hoverTarget) : null;
          if (hov) {
            const hSpan = hov.endSpan || hov.spanId;
            const hIdx = hov.endIdx !== undefined ? hov.endIdx : hov.idx;
            L.setJoint(hSpan, hIdx, { punct: k, cap: /[.?!]/.test(k) ? true : undefined });
            return;
          }
          const target = this._getWriteHeadTargetWord();
          if (target) {
            const endSpan = target.dataset.endSpan || target.dataset.span;
            const endIdx = +(target.dataset.endIdx !== undefined ? target.dataset.endIdx : target.dataset.idx);
            L.setJoint(endSpan, endIdx, { punct: k, cap: /[.?!]/.test(k) ? true : undefined });
          }
          return;
        }
        if (k.length === 1 && typeof L.insertTokensAtWriteHead === 'function') {
          e.preventDefault();
          this._justTypedEnd = true;
          const sp = L.insertTokensAtWriteHead([k], { label: 'Type word' });
          if (sp) {
            this.edit = { wk: `${sp.id}:0`, spanId: sp.id, idx: 0, endSpan: sp.id, endIdx: 0, jointKey: `${sp.id}:0` };
            this.typing = k;
            this._typingNewWord = true;
            this._typingAtWriteHead = true;
            this._typingMidInsert = false;
            this._typingCreatedSpanId = sp.id;
            this.render();
          }
          return;
        }
        return;
      }

      if (this.edit.jointOnly) {
        if (k === 'Escape') { e.preventDefault(); this.edit = null; this._applySel(); return; }
        if (k === 'ArrowLeft') {
          e.preventDefault();
          const prevEl = this.doc.querySelector(`.ls-w[data-wk="${this.edit.wk}"]`);
          if (prevEl) this._pick(prevEl, null);
          return;
        }
        if (k === 'ArrowRight') {
          e.preventDefault();
          const jEl = this.doc.querySelector(`.ls-joint[data-joint="${this.edit.jointKey}"]`);
          let n = jEl && jEl.nextElementSibling;
          while (n && !n.classList.contains('ls-w')) n = n.nextElementSibling;
          if (n) this._pick(n, null);
          return;
        }
        if (k === 'Enter' && typeof L.spliceTokenRange === 'function') {
          e.preventDefault();
          L.spliceTokenRange(null, 0, null, 0, ['new', 'paragraph'], {
            insertAfter: { spanId: this.edit.spanId, idx: this.edit.idx },
            label: 'New paragraph'
          });
          this.edit = null; this._applySel();
          this.render();
          return;
        }
        if (k === 'Backspace') {
          e.preventDefault();
          const curJ = L.jointFor(this.edit.spanId, this.edit.idx);
          if (curJ && curJ.punct) {
            L.setJoint(this.edit.spanId, this.edit.idx, { punct: null });
            this.render();
          } else {
            const prevEl = this.doc.querySelector(`.ls-w[data-wk="${this.edit.wk}"]`);
            const rawTxt = prevEl ? (prevEl.textContent || '') : '';
            if (prevEl && rawTxt.length > 1 && prevEl.dataset.kind !== 'break') {
              if (typeof L.pushUndo === 'function') L.pushUndo('Edit word');
              this.edit = {
                wk: prevEl.dataset.wk, spanId: prevEl.dataset.span, idx: +prevEl.dataset.idx,
                endSpan: prevEl.dataset.endSpan || prevEl.dataset.span,
                endIdx: +(prevEl.dataset.endIdx !== undefined ? prevEl.dataset.endIdx : prevEl.dataset.idx),
                jointKey: prevEl.dataset.jk || null
              };
              this.typing = rawTxt.slice(0, -1);
              this._typingNewWord = true;
              this._typingMidInsert = true;
              this._typingAtWriteHead = false;
              this._typingCreatedSpanId = null;
              this.render();
            } else if (typeof L.spliceTokenRange === 'function') {
              L.spliceTokenRange(this.edit.spanId, this.edit.idx, this.edit.spanId, this.edit.idx, [], { label: 'Delete word' });
              this.edit = null; this._applySel();
              this.render();
            }
          }
          return;
        }
        if (k.length === 1 && '.,;:?!'.includes(k)) {
          e.preventDefault();
          L.setJoint(this.edit.spanId, this.edit.idx, { punct: k, cap: /[.?!]/.test(k) ? true : undefined });
          return;
        }
        if (k === ' ') {
          e.preventDefault();
          L.setJoint(this.edit.spanId, this.edit.idx, { punct: null });
          return;
        }
        if (k.length === 1 && typeof L.spliceTokenRange === 'function') {
          e.preventDefault();
          const sp = L.spans.get(this.edit.spanId);
          const newIdx = sp ? L.items(sp).filter(it => !it.empty && it.idx <= this.edit.idx).length : 0;
          const ok = L.spliceTokenRange(null, 0, null, 0, [k], {
            insertAfter: { spanId: this.edit.spanId, idx: this.edit.idx },
            label: 'Insert word'
          });
          if (ok) {
            const sid = this.edit.spanId;
            this.edit = { wk: `${sid}:${newIdx}`, spanId: sid, idx: newIdx, endSpan: sid, endIdx: newIdx, jointKey: `${sid}:${newIdx}` };
            this.typing = k;
            this._typingNewWord = true;
            this._typingMidInsert = true;
            this._typingAtWriteHead = false;
            this._typingCreatedSpanId = null;
            this.render();
          }
          return;
        }
        return;
      }

      if (k === 'Escape') {
        e.preventDefault();
        if (this.typing !== null) {
          if ((this._typingCreatedSpanId && this._typingCreatedSpanId === this.edit.spanId) && typeof L.spliceTokenRange === 'function') {
            L.spliceTokenRange(this.edit.spanId, this.edit.idx, this.edit.spanId, this.edit.idx, [], { noUndo: true });
          }
          this.typing = null;
          this._typingNewWord = false;
          this._typingMidInsert = false;
          this._typingAtWriteHead = false;
          this._typingCreatedSpanId = null;
          this.edit = null;
          this._applySel();
          this.requestRender();
        } else {
          this.edit = null; this._applySel();
        }
        return;
      }
      if (k === 'ArrowUp' || k === 'ArrowDown') {
        e.preventDefault();
        const el = this.doc.querySelector(`.ls-w[data-wk="${this.edit.wk}"]`);
        const choiceId = el?.dataset?.choice;
        if (choiceId) {
          const found = L.findChoice(choiceId);
          if (found && found.choice && found.choice.alts.length > 1) {
            const alts = found.choice.alts;
            const curIdx = alts.findIndex(a => a.id === found.choice.selected);
            const dir = k === 'ArrowDown' ? 1 : -1;
            const nextIdx = (curIdx + dir + alts.length) % alts.length;
            L.select(choiceId, alts[nextIdx].id, { user: true });
            this.requestRender();
            return;
          }
        }
        this._moveVertical(k === 'ArrowDown' ? 1 : -1);
        return;
      }
      if (k === 'ArrowRight') { e.preventDefault(); this._move(1); return; }
      if (k === 'ArrowLeft') { e.preventDefault(); this._move(-1); return; }
      if (k === 'Enter') {
        e.preventDefault();
        const atHead = Boolean(this._typingAtWriteHead);
        const wasTyping = this.typing !== null;
        if (wasTyping) this._commitTyping();
        this._typingNewWord = false;
        this._typingMidInsert = false;
        this._typingAtWriteHead = false;
        if (atHead && typeof L.insertTokensAtWriteHead === 'function') {
          L.insertTokensAtWriteHead(['new', 'paragraph'], { label: 'New paragraph' });
        }
        this.edit = null;
        this._applySel();
        this.render();
        return;
      }

      if (k === 'Backspace' || k === 'Delete') {
        e.preventDefault();
        if (this.typing !== null) {
          this.typing = this.typing.slice(0, -1);
          if (!this.typing && typeof L.spliceTokenRange === 'function') {
            const curSpan = this.edit.spanId, curIdx = this.edit.idx;
            const endSpan = this.edit.endSpan || curSpan;
            const endIdx = this.edit.endIdx !== undefined ? this.edit.endIdx : curIdx;
            this.typing = null;
            this._typingNewWord = false;
            this._typingMidInsert = false;
            this._typingAtWriteHead = false;
            this._typingCreatedSpanId = null;
            this.edit = null;
            L.spliceTokenRange(curSpan, curIdx, endSpan, endIdx, [], { label: 'Backspace word' });
            this.render();
          } else {
            this.render();
          }
        } else {
          const curEl = this.doc.querySelector(`.ls-w[data-wk="${this.edit.wk}"]`);
          const rawTxt = curEl ? (curEl.textContent || '') : '';
          if (k === 'Backspace' && curEl && rawTxt.length > 1 && curEl.dataset.kind !== 'break') {
            if (typeof L.pushUndo === 'function') L.pushUndo('Edit word');
            this.typing = rawTxt.slice(0, -1);
            this._typingNewWord = true;
            this._typingMidInsert = false;
            this._typingAtWriteHead = false;
            this._typingCreatedSpanId = null;
            this.render();
            return;
          }
          const jk = this.edit.jointKey ? this._parseKey(this.edit.jointKey) : null;
          const curJ = jk ? L.jointFor(jk[0], jk[1]) : null;
          if (curJ && curJ.punct && k === 'Backspace') {
            L.setJoint(jk[0], jk[1], { punct: null });
            this.render();
          } else if (typeof L.spliceTokenRange === 'function') {
            const allEls = [...this.doc.querySelectorAll('.ls-w[data-wk]')];
            const curPos = allEls.findIndex(n => n.dataset.wk === this.edit.wk);
            const nextWkOffset = k === 'Backspace' ? (curPos - 1) : curPos;
            const endSpan = curEl?.dataset?.endSpan || this.edit.spanId;
            const endIdx = +(curEl?.dataset?.endIdx !== undefined ? curEl.dataset.endIdx : this.edit.idx);
            this.edit = null;
            L.spliceTokenRange(curEl?.dataset?.span || endSpan, curEl ? +curEl.dataset.idx : endIdx, endSpan, endIdx, [], { label: k === 'Backspace' ? 'Backspace word' : 'Delete word' });
            this.render();
            if (k === 'Delete') {
              const refreshed = [...this.doc.querySelectorAll('.ls-w[data-wk]')];
              const pickEl = refreshed[nextWkOffset] || refreshed[refreshed.length - 1] || null;
              if (pickEl) this._pick(pickEl, null);
            }
          } else {
            L.editWord(this.edit.spanId, this.edit.idx, '');
          }
        }
        return;
      }

      const jointKeyed = key => { if (!key) return null; return this._parseKey(key); };
      if (k.length === 1 && '.,;:?!'.includes(k)) {
        e.preventDefault();
        const wasTyping = this.typing !== null;
        const spanId = this.edit.spanId, idx = this.edit.idx;
        const jk = wasTyping ? [spanId, idx] : jointKeyed(this.edit.jointKey);
        if (wasTyping) finishTypedWord();
        if (jk) {
          const isSentenceEnd = /[.?!]/.test(k);
          L.setJoint(jk[0], jk[1], { punct: k, cap: isSentenceEnd ? true : undefined });
        }
        return;
      }
      if (k === ' ') {
        e.preventDefault();
        if (this.typing !== null) {
          finishTypedWord();
          return;
        }
        const jk = jointKeyed(this.edit.jointKey);
        if (jk) L.setJoint(jk[0], jk[1], { punct: null });
        return;
      }
      if (k.length === 1) {
        e.preventDefault();
        this.typing = (this.typing || '') + k;
        this.render();
      }
    }
  _onClick(e) {
        if (this.isRawEditing || this._skipNextClick) return;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

        const L = this.lattice;
        const w = e.target.closest('.ls-w'), sp = e.target.closest('.ls-span'), j = e.target.closest('.ls-joint');
        this.root.focus({ preventScroll: true });

        if (e.shiftKey && w && w.dataset.wk) {
          const anch = this.softRange?.anchorWk || this.edit?.wk || w.dataset.wk;
          this.setSoftRange(w.dataset.wk, anch, anch);
          return;
        }

        if (this.softRange && !e.shiftKey) {
          this.setSoftRange(null);
        }

        if (this.stagedMove) {
          if (w && w.dataset.span && typeof L.moveTokenRange === 'function') {
            const r = w.getBoundingClientRect();
            const after = (e.clientX - r.left) >= r.width / 2;
            const destSpan = after ? (w.dataset.endSpan || w.dataset.span) : w.dataset.span;
            const destIdx = after ? +(w.dataset.endIdx !== undefined ? w.dataset.endIdx : w.dataset.idx) : +w.dataset.idx;
            L.moveTokenRange(
              this.stagedMove.startSpanId, this.stagedMove.startIdx,
              this.stagedMove.endSpanId, this.stagedMove.endIdx,
              destSpan, destIdx, after
            );
            this._clearStagedMove();
            return;
          }
          this._clearStagedMove();
          return;
        }

        const cfg = typeof DictationSettings !== 'undefined' ? DictationSettings.get() : {};
        if (e.altKey || cfg.clickMovesWriteHead) {
          if (w && w.dataset.span && typeof L.splitSpanAt === 'function') {
            const r = w.getBoundingClientRect();
            const after = (e.clientX - r.left) >= r.width / 2;
            L.splitSpanAt(w.dataset.span, +w.dataset.idx + (after ? 1 : 0));
            if (typeof this.opts.onWriteHeadMoved === 'function') this.opts.onWriteHeadMoved();
            if (!cfg.clickMovesWriteHead) return;
          } else if (j && j.dataset.span && typeof L.splitSpanAt === 'function') {
            L.splitSpanAt(j.dataset.span, +j.dataset.idx + 1);
            if (typeof this.opts.onWriteHeadMoved === 'function') this.opts.onWriteHeadMoved();
            if (!cfg.clickMovesWriteHead) return;
          } else if (sp && e.altKey) {
            L.setWriteHead(sp.dataset.span);
            if (typeof this.opts.onWriteHeadMoved === 'function') this.opts.onWriteHeadMoved();
            return;
          }
        }

        if (j) {
          if (cfg.clickBetweenWordsInserts && j.dataset.span && typeof L.splitSpanAt === 'function') {
            L.splitSpanAt(j.dataset.span, +j.dataset.idx + 1);
            if (typeof this.opts.onWriteHeadMoved === 'function') this.opts.onWriteHeadMoved();
          }
          this._pickJoint(j);
          this._closePopover();
          return;
        }

        if (w && w.dataset.wk) {
          this._pick(w, e);
          if (w.dataset.choice) {
            if (sp) L.touch(sp.dataset.span);
            this.openRule = null; this.openChoice = w.dataset.choice; this._popSig = ''; this._syncPopover();
          } else if (w.dataset.kind) this._openRulePopover(w);
          else this._closePopover();
          return;
        }

        if (!sp && L.order.length) {
          this._commitTyping(); this.edit = null; this._applySel();
          L.setWriteHead(L.order[L.order.length - 1]); this._closePopover(); return;
        }
        this._closePopover();
      }

  _onPaste(e) {
      if (this.isRawEditing) return;
      e.preventDefault();
      const cd = e.clipboardData || window.clipboardData;
      const text = cd ? cd.getData('text/plain') : '';
      const html = cd ? (cd.getData('text/html') || '') : '';
      if (!text && !html) return;
      this._commitTyping();

      const L = this.lattice;
      const clean = String(text || '').replace(/\r\n/g, '\n').trim();
      const smart = LatticeSurface._smartClipboard;

      const insertTokensCleanly = (toks, extraOpts = {}) => {
        if (!toks.length) return;
        if (this.softRange && typeof L.spliceTokenRange === 'function') {
          L.spliceTokenRange(
            this.softRange.startSpanId, this.softRange.startIdx,
            this.softRange.endSpanId, this.softRange.endIdx,
            toks,
            { label: extraOpts.label || 'Paste replace' }
          );
          this.setSoftRange(null);
          return;
        }
        if (this.edit?.jointOnly && L.spans.has(this.edit.spanId) && typeof L.spliceTokenRange === 'function') {
          L.spliceTokenRange(null, 0, null, 0, toks, {
            insertAfter: { spanId: this.edit.spanId, idx: this.edit.idx },
            label: extraOpts.label || 'Paste at joint'
          });
          this.edit = null;
          this._applySel();
          return;
        }
        this.edit = null;
        this._applySel();
        if (typeof L.insertTokensAtWriteHead === 'function') {
          L.insertTokensAtWriteHead(toks, extraOpts);
        } else {
          L.ingest('paste:' + Date.now(), toks.join(' '), { final: true });
        }
      };

      if (smart && smart.text === clean) {
        insertTokensCleanly(smart.tokens, {
          styles: smart.styles,
          joints: smart.joints,
          label: 'Smart paste'
        });
        return;
      }

      const wordCount = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
      const lineCount = clean ? clean.split('\n').length : 0;
      const isRichHtml = Boolean(html && /<(strong|b|em|i|h[1-6]|ul|ol|li|pre|code|table|a)\b/i.test(html));
      const shouldBuffer = clean.length > 120 || wordCount > 16 || lineCount > 2 || isRichHtml;

      if (shouldBuffer) {
        const bytes = typeof Blob !== 'undefined' ? new Blob([html || text]).size : (html || text).length;
        this.pasteBuffer.push({
          id: 'pb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          text: clean,
          html,
          bytes,
          words: wordCount,
          lines: lineCount
        });
        this._syncPasteDock();
        return;
      }

      const blocks = clean.split(/\n\n+/);
      blocks.forEach((blk, idx) => {
        const toks = DictationLattice.tokenize(blk.replace(/\n/g, ' '));
        insertTokensCleanly(toks, { label: 'Smart paste' });
        if (idx < blocks.length - 1 && typeof L.insertTokensAtWriteHead === 'function') {
          L.insertTokensAtWriteHead(['new', 'paragraph'], { noUndo: true });
        }
      });
    }
  // ---------- Raw ContentEditable Escape Hatch ----------
  toggleRawEdit() {
    if (this.isRawEditing) this.exitRawEdit();
    else this.enterRawEdit();
  }

  enterRawEdit() {
      this._commitTyping();
      this.isRawEditing = true;
      this.edit = null;
      this.setSoftRange?.(null);
      this._closePopover();
      if (this.touchBar) this.touchBar.style.display = 'none';
      if (this.overlaySvg) this.overlaySvg.scheduleSync();

      const currentText = this.policy.toText(this.policy.apply(this.lattice.allItems()));
      this.doc.style.display = 'none';

      const h = LatticeSurface.h;
      this.rawBanner.replaceChildren(
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          h('span', { style: { fontSize: '15px' } }, '📝'),
          h('strong', { style: { color: '#c084fc' } }, 'Plain Text Editor Mode'),
          h('span', { style: { color: '#94a3b8', fontSize: '11px' } }, '— Standard textarea (full keyboard, selection & OS/built-in dictation). Press Esc or Ctrl+E to return.')
        ),
        h('button', { className: 'ls-btn pri', onclick: () => this.exitRawEdit() }, '✨ Back to Lattice')
      );
      this.rawBanner.style.display = 'flex';

      if (!this.rawTextarea) {
        this.rawTextarea = h('textarea', {
          className: 'ls-raw-textarea',
          spellcheck: 'true',
          placeholder: 'Type or use built-in OS dictation here…',
          onkeydown: (e) => {
            e.stopPropagation();
            if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e')) {
              e.preventDefault();
              this.exitRawEdit();
            }
          }
        });
        this.root.appendChild(this.rawTextarea);
      }
      this.rawTextarea.value = currentText;
      this.rawTextarea.style.display = 'block';
      this.rawTextarea.focus();
      const len = this.rawTextarea.value.length;
      try { this.rawTextarea.setSelectionRange(len, len); } catch (e) {}

      if (typeof this.opts?.onRawModeChange === 'function') this.opts.onRawModeChange(true);
    }

  exitRawEdit() {
        if (!this.isRawEditing) return;
        const editedText = this.rawTextarea ? this.rawTextarea.value : (this.doc.innerText || this.doc.textContent || '');
        this.isRawEditing = false;
        if (this.rawTextarea) this.rawTextarea.style.display = 'none';
        this.doc.style.display = '';
        this.rawBanner.style.display = 'none';

        const prevText = this.policy.toText(this.policy.apply(this.lattice.allItems()));
        if (editedText.trim() !== prevText.trim()) {
          this._suppressNextWordAnim = true;
          if (typeof this.lattice.pushUndo === 'function' && this.lattice.order.length) {
            this.lattice.pushUndo('Plain text edit');
          }
          this.lattice.reset({ keepUndo: true });
          if (editedText.trim()) {
            const p = 'sync' + Date.now();
            const paras = editedText.trim().split(/\n\n+/);
            paras.forEach((para, idx) => {
              const cleanPara = para.replace(/\n/g, ' ').trim();
              if (cleanPara) {
                this.lattice.ingest(`${p}:${idx}`, cleanPara, { final: true });
              }
              if (idx < paras.length - 1 && typeof this.lattice.insertTokensAtWriteHead === 'function') {
                this.lattice.insertTokensAtWriteHead(['new', 'paragraph'], { noUndo: true });
              }
            });
          }
        }
        this.render();
        this.root.focus({ preventScroll: true });
        if (typeof this.opts?.onRawModeChange === 'function') this.opts.onRawModeChange(false);
      }
  _closePopover() { this.openChoice = null; this.openRule = null; this._popSig = ''; this._syncPopover(); }

  _ago(t) { const s = Math.max(0, Math.round((this.lattice.now() - t) / 1000)); return s < 2 ? 'now' : s + 's ago'; }

  _syncPopover() {
    if (!this.openChoice && !this.openRule) { this.pop.style.display = 'none'; this.leader.style.display = 'none'; return; }
    if (this.openChoice) {
      const f = this.lattice.findChoice(this.openChoice);
      if (!f) { this.openChoice = null; return this._syncPopover(); }
      const sig = JSON.stringify([f.choice.alts.map(a => a.id), f.choice.selected, f.choice.engineAlt, f.choice.pinned]);
      if (sig !== this._popSig) { this._popSig = sig; this._buildChoicePopover(f); }
      const anchor = this.doc.querySelector(`[data-choice="${this.openChoice}"]`);
      this._place(anchor ? anchor.getBoundingClientRect() : null);
    } else this._place(this.ruleRect);
  }

  _buildChoicePopover({ choice }) {
      const h = LatticeSurface.h, L = this.lattice;
      const sel = choice.alts.find(a => a.id === choice.selected);
      const alts = choice.alts.slice().sort((a, b) => ((b.id === choice.selected) - (a.id === choice.selected)) || (b.last - a.last));

      const bounds = typeof DictationLattice.choiceCoreBounds === 'function'
        ? DictationLattice.choiceCoreBounds(choice)
        : { lead: 0, tail: 0 };
      const trimToks = (toks) => (toks || []).slice(bounds.lead, Math.max(bounds.lead, (toks || []).length - bounds.tail));
      const leadPrefix = (sel?.tokens || []).slice(0, bounds.lead);
      const tailSuffix = bounds.tail > 0 ? (sel?.tokens || []).slice((sel?.tokens || []).length - bounds.tail) : [];

      const list = h('div', { className: 'ls-chips' });
      alts.forEach(a => {
        const isSel = a.id === choice.selected;
        const coreText = trimToks(a.tokens).join(' ') || '∅';
        list.appendChild(h('button', {
          className: 'ls-chip' + (isSel ? ' sel' : ''),
          style: { padding: '5px 10px' },
          onclick: () => {
            L.select(choice.id, a.id);
            this._closePopover();
          }
        },
          h('span', { className: 'ls-chip-t' }, coreText),
          a.source === 'whisper' ? h('span', { className: 'ls-chip-m', style: { color: '#c084fc' } }, '✦') : null,
          isSel ? h('span', { className: 'ls-chip-ok' }, '✓') : null));
      });

      const customRow = h('div', { className: 'ls-row', style: { display: 'none', marginTop: '6px' } });
      const input = h('input', { className: 'ls-in', placeholder: 'Type word…' });
      const useIt = () => {
        const typed = input.value.trim();
        if (typed || confirm('Delete these words?')) {
          const full = [...leadPrefix, ...(typed ? [typed] : []), ...tailSuffix].join(' ');
          L.addAlternative(choice.id, full);
          this._closePopover();
        }
      };
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); useIt(); } });
      customRow.append(input, h('button', { className: 'ls-btn pri', onclick: useIt }, '✓'));

      const miniFoot = h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '4px', marginTop: '5px' } },
        h('button', {
          className: 'ls-btn',
          style: { padding: '2px 7px', fontSize: '10.5px', color: '#94a3b8' },
          title: 'Type a custom word',
          onclick: () => {
            const open = customRow.style.display === 'none';
            customRow.style.display = open ? 'flex' : 'none';
            if (open) input.focus();
          }
        }, '✎'),
        choice.pinned ? h('button', {
          className: 'ls-btn',
          style: { padding: '2px 7px', fontSize: '10.5px', color: '#94a3b8' },
          title: 'Unpin reading',
          onclick: () => { L.unpin(choice.id); this._closePopover(); }
        }, 'Unpin') : null
      );

      this.pop.replaceChildren(list, customRow, miniFoot);
    }
  _openRulePopover(w) {
      const h = LatticeSurface.h;
      const phrase = w.dataset.phrase, raw = w.dataset.raw, kind = w.dataset.kind, wk = w.dataset.wk;
      this.openChoice = null; this.openRule = { phrase, raw, kind, wk };
      this.ruleRect = w.getBoundingClientRect();

      const meta = phrase && this.policy.ruleMeta ? this.policy.ruleMeta.get(phrase.toLowerCase().trim()) : null;
      const statsText = (kind === 'rule' && meta)
        ? `Applied ${meta.applied || 0}× · Rejected ${meta.rejected || 0}×${meta.state ? ' · ' + meta.state : ''}`
        : '';

      const titleMap = {
        rule: 'Replacement rule',
        spell: 'Spelled word',
        literal: 'Literal escape'
      };

      const rows = [
        h('div', { className: 'ls-pop-title' }, titleMap[kind] || 'Voice command'),
        h('div', { style: { marginBottom: '4px' } }, `You said “${raw || phrase}”` + ((kind === 'rule' || kind === 'spell') ? `, written “${w.textContent || ''}”` : '')),
        statsText ? h('div', { style: { fontSize: '10.5px', color: '#94a3b8', marginBottom: '6px' } }, statsText) : null
      ].filter(Boolean);

      if (phrase) {
        const btnRow1 = h('div', { className: 'ls-row' },
          h('button', {
            className: 'ls-btn pri',
            title: 'Keep your original words for this occurrence only',
            onclick: () => {
              if (kind === 'rule' && typeof this.policy.rejectRuleOnce === 'function') {
                const info = this.policy.rejectRuleOnce(phrase, wk);
                if (info?.demoted) {
                  this.overlaySvg?._showToast?.(`✦ Auto-paused rule "${phrase}" after repeated rejections`, {
                    accent: '#f59e0b',
                    actions: [{ label: 'Re-enable', onClick: () => this.policy.setDisabled(phrase, false) }]
                  });
                }
              } else if (typeof this.policy.ignoreOccurrence === 'function') {
                this.policy.ignoreOccurrence(wk, true);
              } else {
                this.policy.setDisabled(phrase, true);
              }
              this._closePopover();
            }
          }, 'Use what I said here'),
          kind !== 'spell' ? h('button', {
            className: 'ls-btn',
            onclick: () => { this.policy.setDisabled(phrase, true); this._closePopover(); }
          }, kind === 'rule' ? 'Stop replacing' : 'Disable command') : null
        );
        rows.push(btnRow1);

        if (kind === 'rule') {
          const editInput = h('input', {
            className: 'ls-in',
            placeholder: 'Change what it writes…',
            value: this.policy.rules.get(phrase.toLowerCase().trim()) || w.textContent || ''
          });
          const applyChange = () => {
            const v = editInput.value.trim();
            if (!v) return;
            this.policy.addRule(phrase, v, { state: 'confirmed', source: 'manual' });
            this._closePopover();
          };
          editInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyChange(); } });
          rows.push(h('div', { className: 'ls-row' },
            editInput,
            h('button', { className: 'ls-btn', onclick: applyChange }, 'Update'),
            h('button', {
              className: 'ls-btn',
              style: { color: '#ff7b72', borderColor: '#da363366' },
              onclick: () => { this.policy.removeRule(phrase); this._closePopover(); }
            }, 'Delete')
          ));
        }
      } else {
        rows.push(h('div', { style: { color: '#94a3b8', marginTop: '6px' } }, 'Forced literal with the word “literal”.'));
      }

      this.pop.replaceChildren(...rows);
      this._place(this.ruleRect);
    }

  _place(rect) {
      const pop = this.pop;
      const isTouchSheet = window.innerWidth <= 680 || (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
      pop.classList.toggle('ls-pop-sheet', Boolean(isTouchSheet));
      pop.style.display = 'block';

      if (isTouchSheet) {
        this.leader.style.display = 'none';
        return;
      }

      if (!rect) { this.leader.style.display = 'none'; return; }
      const pw = pop.offsetWidth, ph = pop.offsetHeight;
      const left = Math.max(8, Math.min(window.innerWidth - pw - 8, rect.left + rect.width / 2 - pw / 2));
      let top = rect.bottom + 34;
      if (top + ph > window.innerHeight - 8) top = Math.max(8, rect.top - ph - 34);
      pop.style.left = left + 'px'; pop.style.top = top + 'px';

      const dir = top > rect.bottom ? 1 : -1;
      const sx = rect.left + rect.width / 2, sy = dir > 0 ? rect.bottom : rect.top;
      const ex = left + pw / 2, ey = dir > 0 ? top : top + ph;
      this.leaderPath.setAttribute('d', `M ${sx},${sy} C ${sx},${sy + 30 * dir} ${ex},${ey - 30 * dir} ${ex},${ey}`);
      this.leader.style.display = 'block';
    }

  getText() {
      if (this.isRawEditing && this.rawTextarea) return this.rawTextarea.value;
      return this.policy.toText(this.policy.apply(this.lattice.allItems()));
    }

  destroy() {
          clearInterval(this._timer);
          if (this._longPressTimer) clearTimeout(this._longPressTimer);
          if (this._beamRaf) cancelAnimationFrame(this._beamRaf);
          if (this._scrollRaf) cancelAnimationFrame(this._scrollRaf);
          if (this._unsubL) this._unsubL();
          if (this._unsubP) this._unsubP();
          if (this.overlaySvg) this.overlaySvg.destroy();
          window.removeEventListener('resize', this._onResize);
          document.removeEventListener('pointerdown', this._onDown, true);
          document.removeEventListener('keydown', this._onDocKey);
          this.pop.remove();
          this.leader.remove();
          if (this.tentativePop) this.tentativePop.remove();
          if (this.tentativeSvg) this.tentativeSvg.remove();
          if (this.touchBar) this.touchBar.remove();
          if (this.shell) this.shell.remove();
          else if (this.root) this.root.remove();
        }
  _applyHoverAndPreview() {
        if (!this.doc) return;
        this.doc.querySelectorAll('.ls-hover-target,.ls-splice-preview,.ls-drag-sel').forEach(n => {
          n.classList.remove('ls-hover-target', 'ls-splice-preview', 'ls-drag-sel');
        });
        const activeHover = this.lockHover ? this.lockedHoverTarget : this.hoverTarget;
        if (!this.overlaySvg && activeHover && activeHover.wk) {
          this.doc.querySelectorAll(`[data-wk="${activeHover.wk}"]`).forEach(n => n.classList.add('ls-hover-target'));
        }
        if (!this.overlaySvg && this.previewKeys && this.previewKeys.size) {
          this.previewKeys.forEach(wk => {
            this.doc.querySelectorAll(`[data-wk="${wk}"]`).forEach(n => n.classList.add('ls-splice-preview'));
          });
        }
        const dragSet = this.stagedMove?.wks || this.dragSelection;
        if (dragSet && dragSet.size) {
          dragSet.forEach(wk => {
            this.doc.querySelectorAll(`[data-wk="${wk}"]`).forEach(n => n.classList.add('ls-drag-sel'));
          });
        }
        this._syncTentativePopup();
        if (this.overlaySvg) this.overlaySvg.scheduleSync();
      }

  setHoverLock(locked, lockedTarget = null) {
        if (locked && this.typing !== null) {
          this._commitTyping();
        }
        this.lockHover = !!locked;
        this.lockedHoverTarget = locked ? (lockedTarget || this.hoverTarget) : null;
        this._applyHoverAndPreview();
      }
  setSplicePreview(keys = []) {
      this.previewKeys = new Set(keys || []);
      this._applyHoverAndPreview();
      this._syncTentativePopup();
    }

  showTentativePopup(text, opts = {}) {
      const isEdit = opts.mode === 'edit';
      const clean = String(text || '').trim();
      if (!clean && !isEdit) {
        this.hideTentativePopup();
        return;
      }
      this._tentative = {
        visible: true,
        text: clean,
        label: opts.label || (isEdit ? '✏️ VOICE EDIT' : '🎙️ Interim Speech'),
        mode: opts.mode || 'normal',
        targetWk: opts.targetWk || null
      };
      this._syncTentativePopup();
    }
  hideTentativePopup() {
      this._tentative.visible = false;
      this._tentative.text = '';
      this._syncTentativePopup();
    }

  _syncTentativePopup() {
        const hudMode = this.getHudMode();
        const isEditMode = Boolean((this._tentative && this._tentative.mode === 'edit' && this._tentative.visible) || this.lockHover || (this.previewKeys && this.previewKeys.size));
        const hasText = Boolean(this._tentative && this._tentative.visible && this._tentative.text);

        if (this.tentativePop) this.tentativePop.style.display = 'none';
        if (this.tentativeSvg) this.tentativeSvg.style.display = 'none';

        if (hudMode === 'svg-flyover') {
          if (this.speakingDock) this.speakingDock.classList.remove('visible');
          if (this.beamSvg) this.beamSvg.style.display = 'none';
          this._ensureOverlaySvg();
          if (this.overlaySvg) {
            try { this.overlaySvg.scheduleSync(); }
            catch (err) { LatticeSurface._flashSvgError('scheduleSync failed: ' + (err?.message || err)); }
          }
          return;
        }

        if (!isEditMode && hudMode !== 'dock') {
          if (this.speakingDock) this.speakingDock.classList.remove('visible');
          this._scheduleBeamUpdate();
          return;
        }

        if (this.speakingDock) {
          const keepDockOpen = Boolean(isEditMode || (this._listeningDock && hudMode === 'dock'));
          this.speakingDock.classList.toggle('visible', keepDockOpen);
          this.speakingDock.classList.toggle('active', hasText && !isEditMode);
          this.speakingDock.classList.toggle('edit-mode', hasText && isEditMode);
          this.speakingDock.classList.toggle('idle', !hasText);

          const hovEl = !this.lockHover && this.hoverTarget?.wk ? this.doc.querySelector(`.ls-w[data-wk="${this.hoverTarget.wk}"]`) : null;
          const hovWord = hovEl ? hovEl.textContent : '';

          if (hasText) {
            this.shelfText.textContent = this._tentative.text;
            this.shelfLabel.textContent = this._tentative.label;
          } else if (this._listeningDock) {
            this.shelfText.textContent = hovWord
              ? `Pointing at "${hovWord}" — say "fix/edit ... done" or "cancel"`
              : 'Listening… speak naturally';
            this.shelfLabel.textContent = hovWord ? `🎯 Target: "${hovWord}"` : '🔴 Mic Ready';
          }
          this._scheduleBeamUpdate();
        }
      }
  toggleBoldSelected() {
      if (!this.edit || typeof this.lattice.setTokenStyle !== 'function') return false;
      const cur = this.lattice.styleFor(this.edit.spanId, this.edit.idx);
      const nextBold = !(cur && cur.bold);
      this.lattice.setTokenStyle(this.edit.spanId, this.edit.idx, { bold: nextBold });
      this.requestRender();
      return true;
    }

  _syncMoveBanner() {
      if (!this.moveBanner) return;
      if (!this.stagedMove) {
        this.moveBanner.style.display = 'none';
        return;
      }
      const h = LatticeSurface.h;
      this.moveBanner.replaceChildren(
        h('span', {}, `✂️ Moving ${this.stagedMove.count} word(s) — click before or after any target word to drop`),
        h('button', { className: 'ls-btn', style: { padding: '2px 8px', fontSize: '10.5px' }, onclick: (e) => { e.stopPropagation(); this._clearStagedMove(); } }, 'Cancel')
      );
      this.moveBanner.style.display = 'flex';
    }

  _clearStagedMove() {
      this.stagedMove = null;
      this.dragSelection = null;
      this._syncMoveBanner();
      this._applyHoverAndPreview();
    }

  setListeningDock(listening) {
      this._listeningDock = Boolean(listening);
      this._syncTentativePopup();
    }

  _scheduleBeamUpdate() {
      if (this._beamRaf || !this.shell || !this.shell.isConnected) return;
      this._beamRaf = requestAnimationFrame(() => {
        this._beamRaf = 0;
        this._renderSmoothBeam();
      });
    }

  _renderSmoothBeam() {
      if (!this.beamSvg || !this.shell || !this.shell.isConnected) return;
      const dockOpen = this.speakingDock && this.speakingDock.classList.contains('visible');
      if (!dockOpen) {
        this.beamSvg.style.display = 'none';
        this._beamCur = null;
        return;
      }

      const L = this.lattice;
      const isEdit = this._tentative && this._tentative.mode === 'edit';
      const isMidHead = L.order.length > 0 && L.writeAfter !== L.order[L.order.length - 1];

      if (!isEdit && !isMidHead) {
        this.beamSvg.style.display = 'none';
        this._beamCur = null;
        return;
      }

      let targetEl = null;
      if (isEdit) {
        if (this.previewKeys && this.previewKeys.size) {
          const wks = Array.from(this.previewKeys);
          const firstEl = this.doc.querySelector(`.ls-w[data-wk="${wks[0]}"]`);
          const lastEl = this.doc.querySelector(`.ls-w[data-wk="${wks[wks.length - 1]}"]`);
          if (firstEl && lastEl) targetEl = { firstEl, lastEl };
        }
        if (!targetEl) {
          const twk = this._tentative.targetWk || this.lockedHoverTarget?.wk || this.hoverTarget?.wk;
          const el = twk ? this.doc.querySelector(`.ls-w[data-wk="${twk}"]`) : null;
          if (el) targetEl = { firstEl: el, lastEl: el };
        }
      } else if (isMidHead) {
        const headEl = this.doc.querySelector('.ls-head');
        if (headEl) targetEl = { firstEl: headEl, lastEl: headEl };
      }

      if (!targetEl) {
        this.beamSvg.style.display = 'none';
        this._beamCur = null;
        return;
      }

      const shellR = this.shell.getBoundingClientRect();
      const rootR = this.root.getBoundingClientRect();
      const dockR = this.speakingDock.getBoundingClientRect();
      const r1 = targetEl.firstEl.getBoundingClientRect();
      const r2 = targetEl.lastEl.getBoundingClientRect();

      // Clamp vertical origin inside visible scroll box
      const clampedY = Math.max(rootR.top + 4, Math.min(rootR.bottom - 2, Math.max(r1.bottom, r2.bottom)));
      const tL = Math.max(8, Math.min(shellR.width - 20, r1.left - shellR.left));
      const tR = Math.max(tL + 10, Math.min(shellR.width - 8, r2.right - shellR.left));
      const tY = clampedY - shellR.top;

      const dY = dockR.top - shellR.top;
      const dL = 12;
      const textW = Math.min(dockR.width - 24, Math.max(110, (this.shelfText?.textContent?.length || 12) * 9.5));
      const dR = Math.max(dL + 90, Math.min(dockR.width - 12, dL + textW));

      const goal = { tL, tR, tY, dL, dR, dY };
      if (!this._beamCur) {
        this._beamCur = { ...goal };
      } else {
        const k = 0.28;
        this._beamCur.tL += (goal.tL - this._beamCur.tL) * k;
        this._beamCur.tR += (goal.tR - this._beamCur.tR) * k;
        this._beamCur.tY += (goal.tY - this._beamCur.tY) * k;
        this._beamCur.dL += (goal.dL - this._beamCur.dL) * k;
        this._beamCur.dR += (goal.dR - this._beamCur.dR) * k;
        this._beamCur.dY += (goal.dY - this._beamCur.dY) * k;
      }

      const c = this._beamCur;
      const midY = (c.tY + c.dY) * 0.5;
      const leftCurve = `M ${c.tL.toFixed(1)},${c.tY.toFixed(1)} C ${c.tL.toFixed(1)},${midY.toFixed(1)} ${c.dL.toFixed(1)},${midY.toFixed(1)} ${c.dL.toFixed(1)},${c.dY.toFixed(1)}`;
      const rightCurve = `M ${c.tR.toFixed(1)},${c.tY.toFixed(1)} C ${c.tR.toFixed(1)},${midY.toFixed(1)} ${c.dR.toFixed(1)},${midY.toFixed(1)} ${c.dR.toFixed(1)},${c.dY.toFixed(1)}`;
      const ribbonPath = `${leftCurve} L ${c.dR.toFixed(1)},${c.dY.toFixed(1)} C ${c.dR.toFixed(1)},${midY.toFixed(1)} ${c.tR.toFixed(1)},${midY.toFixed(1)} ${c.tR.toFixed(1)},${c.tY.toFixed(1)} Z`;

      const color = isEdit ? '#f59e0b' : '#00ff66';
      this.beamStop1.setAttribute('stop-color', color);
      this.beamStop2.setAttribute('stop-color', color);
      this.beamEdgeL.setAttribute('stroke', color);
      this.beamEdgeR.setAttribute('stroke', color);
      this.beamEdgeL.setAttribute('d', leftCurve);
      this.beamEdgeR.setAttribute('d', rightCurve);
      this.beamFill.setAttribute('d', ribbonPath);
      this.beamSvg.style.display = 'block';

      const dist = Math.abs(goal.tL - c.tL) + Math.abs(goal.tR - c.tR) + Math.abs(goal.tY - c.tY) + Math.abs(goal.dR - c.dR) + Math.abs(goal.dY - c.dY);
      if (dist > 0.6) {
        this._scheduleBeamUpdate();
      }
    }

  queueGlideCommit(key, fromRect, text) {
      if (!fromRect || !text) return;
      this._pendingGlide = { key, fromRect, text, ts: Date.now() };
    }

  _runGlideAnimation(spanEl, pending) {
      if (!spanEl || !pending || !pending.fromRect) return;
      const fromR = pending.fromRect;
      const endR = spanEl.getBoundingClientRect();
      if (!endR.width || !endR.height || !fromR.width) return;

      spanEl.style.opacity = '0';
      const ghost = document.createElement('div');
      ghost.className = 'ls-glide-ghost';
      ghost.textContent = spanEl.textContent || pending.text;
      ghost.style.left = `${Math.round(fromR.left)}px`;
      ghost.style.top = `${Math.round(fromR.top)}px`;
      ghost.style.maxWidth = `${Math.max(180, Math.round(fromR.width))}px`;
      ghost.style.opacity = '1';
      document.body.appendChild(ghost);

      void ghost.offsetWidth;
      const dx = endR.left - fromR.left;
      const dy = endR.top - fromR.top;
      const sx = Math.max(0.65, Math.min(1.05, endR.height / Math.max(18, fromR.height)));

      requestAnimationFrame(() => {
        ghost.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)})`;
        ghost.style.opacity = '0';
        ghost.style.color = '#f8fafc';
        spanEl.style.opacity = '1';
      });

      setTimeout(() => {
        if (ghost.parentNode) ghost.remove();
      }, 320);
    }

  _smoothScrollToBottom() {
      if (!this.root) return;
      const maxTop = Math.max(0, this.root.scrollHeight - this.root.clientHeight);
      if (maxTop <= 0) return;
      if (this._scrollRaf) return;

      const step = () => {
        this._scrollRaf = 0;
        if (!this.root || !this.root.isConnected) return;
        const target = Math.max(0, this.root.scrollHeight - this.root.clientHeight);
        const diff = target - this.root.scrollTop;
        if (diff <= 0.8) {
          this.root.scrollTop = target;
          return;
        }
        this.root.scrollTop += Math.max(0.8, diff * 0.16);
        this._scrollRaf = requestAnimationFrame(step);
      };
      this._scrollRaf = requestAnimationFrame(step);
    }

  _onCopy(e) {
        if (this.isRawEditing) return;
        const sel = window.getSelection();
        let selectedEls = [];

        if (sel && !sel.isCollapsed && sel.rangeCount) {
          const range = sel.getRangeAt(0);
          if (this.doc.contains(range.commonAncestorContainer)) {
            selectedEls = [...this.doc.querySelectorAll('.ls-w[data-wk]')].filter(el => {
              try { return range.intersectsNode(el); } catch (err) { return false; }
            });
          }
        } else if (this.softRange) {
          selectedEls = this.getSoftRangeElements().filter(el => el.classList && el.classList.contains('ls-w'));
        }

        if (!selectedEls.length) return;

        const tokens = [];
        const styles = {};
        const joints = {};
        selectedEls.forEach((el, idx) => {
          tokens.push(el.textContent || '');
          const st = typeof this.lattice.styleFor === 'function'
            ? this.lattice.styleFor(el.dataset.span, +el.dataset.idx)
            : null;
          if (st) styles[idx] = { ...st };
          const jEndSpan = el.dataset.endSpan || el.dataset.span;
          const jEndIdx = +(el.dataset.endIdx !== undefined ? el.dataset.endIdx : el.dataset.idx);
          const j = this.lattice.jointFor(jEndSpan, jEndIdx);
          if (j && idx < selectedEls.length - 1) joints[idx] = { ...j };
        });

        const plainText = (sel && !sel.isCollapsed && sel.toString().trim())
          ? sel.toString().replace(/\s+/g, ' ').trim()
          : (this.softRange?.preview || tokens.join(' '));
        LatticeSurface._smartClipboard = { text: plainText, tokens, styles, joints };
        if (e.clipboardData) {
          e.preventDefault();
          e.clipboardData.setData('text/plain', plainText);
        }
      }
  _getWriteHeadTargetWord() {
      const L = this.lattice;
      const spanId = L.writeAfter;
      if (!spanId) return null;
      const allWords = [...this.doc.querySelectorAll(`.ls-w[data-span="${spanId}"]`)];
      if (allWords.length) return allWords[allWords.length - 1];
      const docWords = [...this.doc.querySelectorAll('.ls-w[data-wk]')];
      return docWords.length ? docWords[docWords.length - 1] : null;
    }

  _getSelectionRangeWords() {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return [];
      const range = sel.getRangeAt(0);
      if (!this.doc.contains(range.commonAncestorContainer)) return [];
      return [...this.doc.querySelectorAll('.ls-w[data-wk]')].filter(el => {
        try { return range.intersectsNode(el); } catch (err) { return false; }
      });
    }

  applyAppearance(cfg = null) {
      let saved = cfg;
      if (!saved) {
        try {
          const raw = localStorage.getItem('dictation_appearance_v2');
          if (raw) saved = JSON.parse(raw);
        } catch (e) {}
      } else {
        try {
          localStorage.setItem('dictation_appearance_v2', JSON.stringify(saved));
        } catch (e) {}
      }
      const opts = Object.assign({
        fluxFg: '#facc15',
        fluxBg: '#000000',
        settledFg: '#f8fafc',
        fadeMs: 650
      }, saved || {});

      this._appearance = opts;
      const ms = Math.max(120, Math.min(2500, Number(opts.fadeMs) || 650));
      const css = `
        .ls-w, .ls-joint, .ls-joint-punct, .ls-span {
          transition: color ${ms}ms ease, background-color ${ms}ms ease !important;
        }
        .ls-hot { color: ${opts.settledFg}; }
        .ls-doc .ls-flux .ls-w,
        .ls-doc .ls-flux .ls-joint,
        .ls-doc .ls-flux .ls-joint-punct {
          color: ${opts.fluxFg} !important;
          background-color: ${opts.fluxBg} !important;
        }
      `;
      if (typeof applyCss === 'function') {
        applyCss(css, 'LatticeAppearanceStyles');
      } else {
        let s = document.getElementById('LatticeAppearanceStyles');
        if (!s) { s = document.createElement('style'); s.id = 'LatticeAppearanceStyles'; document.head.appendChild(s); }
        s.textContent = css;
      }
      return opts;
    }
  _syncPasteDock() {
      if (!this.pasteDock) return;
      if (!this.pasteBuffer || !this.pasteBuffer.length) {
        this.pasteDock.style.display = 'none';
        this.pasteDock.replaceChildren();
        if (this.overlaySvg) this.overlaySvg.scheduleSync();
        return;
      }
      const h = LatticeSurface.h;
      const fmtSize = (b) => b >= 1024 ? (b / 1024).toFixed(1) + ' KB' : b + ' B';
      const pills = this.pasteBuffer.map((item, idx) => h('div', {
        style: {
          display: 'inline-flex', alignItems: 'center', gap: '6px',
          background: 'rgba(56,189,248,0.10)', border: '1px solid rgba(56,189,248,0.45)',
          borderRadius: '14px', padding: '3px 8px', color: '#e2e8f0'
        }
      }, [
        h('span', { style: { color: '#38bdf8', fontWeight: 'bold' } }, `📋 #${idx + 1}`),
        h('span', {}, `${fmtSize(item.bytes)} · ${item.words}w`),
        item.html ? h('span', { style: { fontSize: '9px', background: 'rgba(192,132,252,0.2)', color: '#d2a8ff', padding: '1px 4px', borderRadius: '4px' } }, 'HTML') : null,
        h('button', {
          className: 'ls-btn',
          style: { padding: '1px 6px', fontSize: '10px' },
          title: 'Preview buffered paste',
          onclick: () => this._previewBufferedPaste(item)
        }, '👁️'),
        h('button', {
          className: 'ls-btn pri',
          style: { padding: '1px 7px', fontSize: '10px' },
          title: 'Insert text inline at write head',
          onclick: () => this._insertBufferedPaste(item.id)
        }, '📥 Inline'),
        h('button', {
          className: 'ls-btn',
          style: { padding: '1px 5px', fontSize: '10px', color: '#ff7b72' },
          title: 'Remove buffered paste',
          onclick: () => {
            this.pasteBuffer = this.pasteBuffer.filter(p => p.id !== item.id);
            this._syncPasteDock();
          }
        }, '✕')
      ]));

      this.pasteDock.replaceChildren(
        h('span', { style: { color: '#94a3b8', fontWeight: 'bold', marginRight: '4px' } }, 'Paste Buffer:'),
        ...pills
      );
      this.pasteDock.style.display = 'flex';
      if (this.overlaySvg) this.overlaySvg.scheduleSync();
    }

  _insertBufferedPaste(id) {
      const idx = (this.pasteBuffer || []).findIndex(p => p.id === id);
      if (idx === -1) return false;
      const item = this.pasteBuffer[idx];
      this.pasteBuffer.splice(idx, 1);
      this._syncPasteDock();

      const L = this.lattice;
      const insertJoint = this.edit?.jointOnly && L.spans.has(this.edit.spanId)
        ? { spanId: this.edit.spanId, idx: this.edit.idx }
        : null;
      this.edit = null;
      this._applySel();

      const blocks = item.text.split(/\n\n+/);
      if (insertJoint && blocks.length === 1 && typeof L.spliceTokenRange === 'function') {
        const toks = DictationLattice.tokenize(blocks[0].replace(/\n/g, ' '));
        if (toks.length) {
          L.spliceTokenRange(null, 0, null, 0, toks, { insertAfter: insertJoint, label: 'Inline buffered paste' });
        }
        return true;
      }
      blocks.forEach((blk, bIdx) => {
        const toks = DictationLattice.tokenize(blk.replace(/\n/g, ' '));
        if (toks.length && typeof L.insertTokensAtWriteHead === 'function') {
          L.insertTokensAtWriteHead(toks, { label: 'Inline buffered paste' });
        }
        if (bIdx < blocks.length - 1 && typeof L.insertTokensAtWriteHead === 'function') {
          L.insertTokensAtWriteHead(['new', 'paragraph'], { noUndo: true });
        }
      });
      return true;
    }
  _previewBufferedPaste(item) {
      if (!item) return;
      const h = LatticeSurface.h;
      const box = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', fontFamily: 'monospace', fontSize: '12px', color: '#e2e8f0' } }, [
        h('div', { style: { color: '#38bdf8' } }, `${item.words} words · ${item.bytes} bytes${item.html ? ' · Rich HTML preserved' : ''}`),
        h('textarea', {
          readOnly: true,
          style: { width: '100%', height: '240px', background: '#050811', color: '#f8fafc', border: '1px solid #30363d', borderRadius: '6px', padding: '10px', fontFamily: 'monospace', fontSize: '11.5px', resize: 'vertical' }
        }, item.text)
      ]);
      if (typeof UITools !== 'undefined' && typeof UITools.makeDialog === 'function') {
        UITools.makeDialog({
          title: '📋 Buffered Paste Attachment',
          size: [520, 360],
          contentElement: box,
          appendTo: document.body
        });
      } else {
        alert(item.text.slice(0, 1200));
      }
    }

  getExportText() {
      const base = this.getText();
      if (!this.pasteBuffer || !this.pasteBuffer.length) return base;
      const att = this.pasteBuffer.map((p, i) => `--- [Attachment ${i + 1}: ${p.words} words, ${p.bytes} bytes] ---\n${p.text}`).join('\n\n');
      return base ? `${base}\n\n${att}` : att;
    }

  setDragMoveMode(enabled) {
      this._dragMoveEnabled = Boolean(enabled);
      try { localStorage.setItem('dictation_drag_move', this._dragMoveEnabled ? '1' : '0'); } catch (e) {}
      return this._dragMoveEnabled;
    }

  setWheelSelectMode(enabled) {
      this._wheelSelectMode = Boolean(enabled);
      return this._wheelSelectMode;
    }

  setSoftRange(startWk, endWk, anchorWk = null) {
      if (!startWk || !endWk) {
        this.softRange = null;
        if (this.overlaySvg) this.overlaySvg.scheduleSync();
        return null;
      }
      const allW = [...this.doc.querySelectorAll('.ls-w[data-wk]')];
      const i1 = allW.findIndex(n => n.dataset.wk === startWk);
      const i2 = allW.findIndex(n => n.dataset.wk === endWk);
      if (i1 === -1 || i2 === -1) {
        this.softRange = null;
        if (this.overlaySvg) this.overlaySvg.scheduleSync();
        return null;
      }
      const lo = Math.min(i1, i2);
      const hi = Math.max(i1, i2);
      const sEl = allW[lo];
      const eEl = allW[hi];
      this.softRange = {
        anchorWk: anchorWk || endWk,
        startWk: sEl.dataset.wk,
        endWk: eEl.dataset.wk,
        startSpanId: sEl.dataset.span,
        startIdx: +sEl.dataset.idx,
        endSpanId: eEl.dataset.endSpan || eEl.dataset.span,
        endIdx: +(eEl.dataset.endIdx !== undefined ? eEl.dataset.endIdx : eEl.dataset.idx),
        preview: allW.slice(lo, hi + 1).map(n => n.textContent).join(' ')
      };
      if (this.overlaySvg) this.overlaySvg.scheduleSync();
      return this.softRange;
    }

  getSoftRangeElements() {
        if (!this.softRange || !this.doc) return [];
        const allNodes = [...this.doc.querySelectorAll('.ls-w[data-wk], .ls-joint')];
        const sIdx = allNodes.findIndex(n => n.dataset.wk === this.softRange.startWk);
        const eIdx = allNodes.findIndex(n => n.dataset.wk === this.softRange.endWk);
        if (sIdx === -1 || eIdx === -1) return [];
        const lo = Math.min(sIdx, eIdx);
        let hi = Math.max(sIdx, eIdx);
        if (this.softRange.includeTrailingPunct && hi + 1 < allNodes.length) {
          const nextNode = allNodes[hi + 1];
          if (nextNode && nextNode.classList?.contains('ls-joint') && nextNode.querySelector('.ls-joint-punct')) {
            hi += 1;
          }
        }
        return allNodes.slice(lo, hi + 1);
      }
  _rollSoftRange(deltaY) {
      const allW = [...this.doc.querySelectorAll('.ls-w[data-wk]')];
      if (!allW.length) return false;

      if (!this.softRange && this.previewKeys && this.previewKeys.size) {
        const wks = [...this.previewKeys];
        const first = wks[0], last = wks[wks.length - 1];
        this.setSoftRange(first, last, last);
      }

      if (!this.softRange) {
        const seedWk = this.hoverTarget?.wk || this.edit?.wk || allW[allW.length - 1].dataset.wk;
        const seedIdx = Math.max(0, allW.findIndex(n => n.dataset.wk === seedWk));
        this._activeRangeEnd = 'start';
        if (deltaY < 0) {
          const startIdx = Math.max(0, seedIdx - 1);
          this.setSoftRange(allW[startIdx].dataset.wk, allW[seedIdx].dataset.wk, allW[seedIdx].dataset.wk);
        } else {
          this.setSoftRange(allW[seedIdx].dataset.wk, allW[seedIdx].dataset.wk, allW[seedIdx].dataset.wk);
        }
        return true;
      }

      const lo = allW.findIndex(n => n.dataset.wk === this.softRange.startWk);
      const hi = allW.findIndex(n => n.dataset.wk === this.softRange.endWk);
      if (lo === -1 || hi === -1) { this.setSoftRange(null); return false; }

      let endMode = this._activeRangeEnd || 'start';
      if (this.hoverTarget?.wk) {
        const hovIdx = allW.findIndex(n => n.dataset.wk === this.hoverTarget.wk);
        if (hovIdx !== -1) {
          const distStart = Math.abs(hovIdx - lo);
          const distEnd = Math.abs(hovIdx - hi);
          if (hovIdx < lo) endMode = 'start';
          else if (hovIdx > hi) endMode = 'end';
          else if (lo !== hi) endMode = distEnd < distStart ? 'end' : 'start';
        }
      }
      this._activeRangeEnd = endMode;

      let nextLo = lo, nextHi = hi;
      if (endMode === 'end') {
        if (deltaY > 0) nextHi = Math.min(allW.length - 1, hi + 1);
        else if (hi > lo) nextHi = hi - 1;
        else nextLo = Math.max(0, lo - 1);
      } else {
        if (deltaY < 0) nextLo = Math.max(0, lo - 1);
        else if (lo < hi) nextLo = lo + 1;
        else if (hi < allW.length - 1) nextHi = hi + 1;
        else if (!this.lockHover) { this.setSoftRange(null); return true; }
      }

      const nextRange = this.setSoftRange(allW[nextLo].dataset.wk, allW[nextHi].dataset.wk, allW[nextHi].dataset.wk);
      if (this.lockHover && nextRange) {
        this.previewKeys = new Set(allW.slice(nextLo, nextHi + 1).map(n => n.dataset.wk));
        this._applyHoverAndPreview();
        if (typeof this.opts.onEditRangeChange === 'function') this.opts.onEditRangeChange(nextRange);
      }
      return true;
    }

  static installAutoDialogGuard() {
      if (!globalThis.__dictationGuardListeners) {
        globalThis.__dictationGuardListeners = true;
        globalThis.__dictationControlsAllowUntil = 0;

        document.addEventListener('pointerdown', (e) => {
          const btn = e.target?.closest?.('button, [role="button"], .dr-nav-btn, .ls-btn');
          if (!btn) return;
          const txt = ((btn.textContent || '') + ' ' + (btn.title || '') + ' ' + (btn.getAttribute('aria-label') || '') + ' ' + (btn.id || '')).toLowerCase();
          if (/control|setting|gear|⚙|🎛|🔧|pref|option|📸|shot/.test(txt)) {
            globalThis.__dictationControlsAllowUntil = Date.now() + 2500;
          } else if (/listen|dictat|mic|🎙|start|speak/.test(txt)) {
            globalThis.__dictationControlsAllowUntil = 0;
          }
        }, true);
      }

      const dlgCls = globalThis.DictationControlDialog;
      if (dlgCls && !dlgCls._autoOpenGuarded) {
        dlgCls._autoOpenGuarded = true;
        ['open', 'show', 'ensureOpen', 'toggle'].forEach((m) => {
          if (typeof dlgCls[m] === 'function') {
            const orig = dlgCls[m].bind(dlgCls);
            dlgCls[m] = (...args) => {
              const explicitForce = args[0] && typeof args[0] === 'object' && args[0].fromControlsButton === true;
              if (!explicitForce && Date.now() > (globalThis.__dictationControlsAllowUntil || 0)) {
                return null;
              }
              return orig(...args);
            };
          }
        });
      }

      if (typeof globalThis.UITools !== 'undefined' && !globalThis.UITools._dictationControlGuarded && typeof globalThis.UITools.makeDialog === 'function') {
        globalThis.UITools._dictationControlGuarded = true;
        const origMakeDialog = globalThis.UITools.makeDialog.bind(globalThis.UITools);
        globalThis.UITools.makeDialog = (opts = {}) => {
          const title = String(opts?.title || '');
          const stateId = String(opts?.stateId || '');
          const isControlsDlg = stateId === 'dictation_lab_controls' ||
            /dictation\s*lab.*controls|experimental\s*controls|dictation\s*control|speech\s*control|voice\s*control/i.test(title);
          if (isControlsDlg) {
            if (Date.now() > (globalThis.__dictationControlsAllowUntil || 0)) {
              return { element: null, close: () => {}, bringToFront: () => {}, setTitle: () => {} };
            }
            const activeSurface = globalThis.DictationControlDialog?._activeComposer?.surface?.root || document.querySelector('.ls-root');
            if (activeSurface) {
              const r = activeSurface.getBoundingClientRect();
              const dlgW = Array.isArray(opts.size) ? (parseFloat(opts.size[0]) || 360) : 360;
              if (r.right + 14 + dlgW <= window.innerWidth) {
                opts = { ...opts, position: [Math.round(r.right + 14), Math.max(48, Math.round(r.top))] };
              } else if (r.left - 14 - dlgW >= 8) {
                opts = { ...opts, position: [Math.round(r.left - 14 - dlgW), Math.max(48, Math.round(r.top))] };
              }
            }
          }
          return origMakeDialog(opts);
        };
      }
    }
  getPreviewRangeElements() {
      if (!this.previewKeys || !this.previewKeys.size || !this.doc) return [];
      const allNodes = [...this.doc.querySelectorAll('.ls-w[data-wk], .ls-joint')];
      let first = -1, last = -1;
      allNodes.forEach((n, i) => {
        if (n.dataset.wk && this.previewKeys.has(n.dataset.wk)) {
          if (first === -1) first = i;
          last = i;
        }
      });
      if (first === -1) return [];
      return allNodes.slice(first, last + 1);
    }

  static _flashSvgError(msg) {
      console.error('[LatticeOverlaySvg ERROR]', msg);
      if (typeof document === 'undefined' || !document.body) return;
      let el = document.getElementById('ls-svg-fatal-banner');
      if (!el) {
        el = document.createElement('div');
        el.id = 'ls-svg-fatal-banner';
        el.setAttribute('data-style-exclude', 'true');
        el.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#7f1d1d;color:#fef2f2;border:2px solid #f87171;border-radius:10px;padding:10px 16px;font-family:monospace;font-size:12px;font-weight:700;max-width:90vw;box-shadow:0 0 28px rgba(239,68,68,0.85);cursor:pointer;';
        el.onclick = () => el.remove();
        document.body.appendChild(el);
      }
      el.textContent = `🚨 SVG FLYOVER ERROR (click to dismiss): ${msg}`;
    }

  _ensureOverlaySvg() {
      if (this.overlaySvg) return;
      if (typeof LatticeOverlaySvg !== 'undefined') {
        try {
          this.overlaySvg = new LatticeOverlaySvg(this);
          this.overlaySvg.scheduleSync();
        } catch (err) {
          LatticeSurface._flashSvgError('Construct failed: ' + (err?.message || err));
        }
        return;
      }
      if (LatticeSurface._loadingOverlaySvg) return;
      LatticeSurface._loadingOverlaySvg = true;

      const loadFrom = (urls) => {
        if (!urls.length) {
          LatticeSurface._loadingOverlaySvg = false;
          LatticeSurface._flashSvgError('Could not load Library/LatticeOverlaySvg.js from server');
          return;
        }
        const url = urls[0];
        const s = document.createElement('script');
        s.src = url + '?v=' + Date.now();
        s.onload = () => {
          LatticeSurface._loadingOverlaySvg = false;
          if (typeof LatticeOverlaySvg !== 'undefined') {
            if (this.root?.isConnected && !this.overlaySvg) {
              try {
                this.overlaySvg = new LatticeOverlaySvg(this);
                this.requestRender();
                this.overlaySvg.scheduleSync();
              } catch (err) {
                LatticeSurface._flashSvgError('Init after load failed: ' + (err?.message || err));
              }
            }
          } else {
            LatticeSurface._flashSvgError('Loaded ' + url + ' but LatticeOverlaySvg is still undefined');
          }
        };
        s.onerror = () => loadFrom(urls.slice(1));
        document.head.appendChild(s);
      };

      loadFrom(['/Library/LatticeOverlaySvg.js', '../Library/LatticeOverlaySvg.js']);
    }

  getHudMode() {
      if (this._hudMode) return this._hudMode;
      try {
        const saved = localStorage.getItem('dictation_hud_mode_v1');
        if (saved === 'dock' || saved === 'svg-flyover') {
          this._hudMode = saved;
          return saved;
        }
      } catch (e) {}
      this._hudMode = 'svg-flyover';
      return this._hudMode;
    }

  setHudMode(mode) {
      const next = mode === 'dock' ? 'dock' : 'svg-flyover';
      this._hudMode = next;
      try {
        localStorage.setItem('dictation_hud_mode_v1', next);
      } catch (e) {}
      this._syncTentativePopup();
      if (this.overlaySvg) this.overlaySvg.scheduleSync();
      return next;
    }

  setFlyoverInterim(text) {
      this._flyoverInterim = String(text || '').trim();
      this._syncTentativePopup();
      if (this.overlaySvg) this.overlaySvg.scheduleSync();
    }

  focus() {
      if (this.isRawEditing && this.rawTextarea) {
        this.rawTextarea.focus();
      } else if (this.root) {
        this.root.focus({ preventScroll: true });
      }
    }

  _moveVertical(dir) {
      const els = [...this.doc.querySelectorAll('.ls-w[data-wk]')];
      if (!els.length) return false;
      const curEl = this.edit?.wk
        ? this.doc.querySelector(`.ls-w[data-wk="${this.edit.wk}"]`)
        : this._getWriteHeadTargetWord();
      if (!curEl) return false;
      const cr = curEl.getBoundingClientRect();
      const cx = cr.left + cr.width / 2;
      const cy = cr.top + cr.height / 2;
      const minBand = Math.max(8, cr.height * 0.55);

      let bestEl = null;
      let bestRowDist = Infinity;
      let bestXDist = Infinity;
      for (const el of els) {
        if (el === curEl) continue;
        const r = el.getBoundingClientRect();
        if (r.height <= 0) continue;
        const ey = r.top + r.height / 2;
        const dy = (ey - cy) * dir;
        if (dy < minBand) continue;
        const dx = Math.abs((r.left + r.width / 2) - cx);
        if (dy < bestRowDist - minBand * 0.5 || (Math.abs(dy - bestRowDist) <= minBand * 0.5 && dx < bestXDist)) {
          bestRowDist = dy;
          bestXDist = dx;
          bestEl = el;
        }
      }
      if (bestEl) {
        this._pick(bestEl, null);
        bestEl.scrollIntoView({ block: 'nearest' });
        return true;
      }
      return false;
    }

  _onCut(e) {
      if (this.isRawEditing) return;
      this._commitTyping();
      const L = this.lattice;
      if (typeof L.spliceTokenRange !== 'function') return;

      let selectedEls = this._getSelectionRangeWords();
      let isSoft = false;
      if (!selectedEls.length && this.softRange) {
        selectedEls = this.getSoftRangeElements().filter(el => el.classList && el.classList.contains('ls-w'));
        isSoft = true;
      }
      if (!selectedEls.length && this.edit && !this.edit.jointOnly) {
        const el = this.doc.querySelector(`.ls-w[data-wk="${this.edit.wk}"]`);
        if (el) selectedEls = [el];
      }
      if (!selectedEls.length) return;

      this._onCopy(e);
      if (e.clipboardData && !e.defaultPrevented) {
        e.preventDefault();
        e.clipboardData.setData('text/plain', selectedEls.map(n => n.textContent).join(' '));
      }

      const first = selectedEls[0];
      const last = selectedEls[selectedEls.length - 1];
      const endSpan = last.dataset.endSpan || last.dataset.span;
      const endIdx = +(last.dataset.endIdx !== undefined ? last.dataset.endIdx : last.dataset.idx);
      if (isSoft && this.softRange?.includeTrailingPunct && typeof L.setJoint === 'function') {
        L.setJoint(endSpan, endIdx, { punct: null });
      }
      L.spliceTokenRange(first.dataset.span, +first.dataset.idx, endSpan, endIdx, [], { label: 'Cut' });
      window.getSelection()?.removeAllRanges();
      if (isSoft) this.setSoftRange(null);
      this.edit = null;
      this._applySel();
      this.render();
    }

  async getExportTextAsync(timeoutMs = 700) {
      if (typeof this.opts?.onBeforeCopyFlush === 'function') {
        try {
          await Promise.race([
            Promise.resolve(this.opts.onBeforeCopyFlush()),
            new Promise(resolve => setTimeout(resolve, timeoutMs))
          ]);
        } catch (e) {}
      }
      return this.getExportText();
    }
}

globalThis.LatticeSurface = LatticeSurface;
if (typeof module !== 'undefined' && module.exports) module.exports = LatticeSurface;
