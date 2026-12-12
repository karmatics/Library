class LatticeOverlaySvg {
  constructor(surface) {
    this.surface = surface;
    this.NS = 'http://www.w3.org/2000/svg';
    this._raf = 0;
    this._animRaf = 0;
    this._clipId = 'ls-ov-clip-' + Math.random().toString(36).slice(2, 8);
    this._cur = {
      head: null,
      hover: null,
      sel: null,
      joint: null
    };
    this._build();
    this._attachObservers();
  }

  _el(tag, attrs = {}) {
    const n = document.createElementNS(this.NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v != null) n.setAttribute(k, String(v));
    }
    return n;
  }

  _build() {
        this._flyOffset = this._loadFlyOffset();
        this._flyHintSeen = (() => { try { return localStorage.getItem('dictation_flyover_hint_seen_v1') === '1'; } catch (e) { return false; } })();
        this._flyTextCacheKey = '';
        this._flyMeasured = null;
        this._flyOpacity = 0;
        this._flyDragging = null;
        this._capDragging = null;
        this._hoveredCap = null;
        this._lastActualDy = this._flyOffset.dy;
        this._lastAnchorCenter = null;
        this._lastAnchorRect = null;
        this._flyLastTs = 0;
        this._curRib = null;
        this._ribAxis = 'v';
        this._ribOpacity = 0;
        this._suppressCloseGlideUntil = 0;
        this._commitAnimUntil = 0;
        this._toastTimer = 0;

        // ==================== LAYER 1: BACK SVG (BEHIND TEXT FOR CRISP LEGIBILITY) ====================
        this._backClipId = this._clipId + '-back';
        this.backSvg = this._el('svg', {
          style: 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;overflow:hidden;'
        });
        this.backSvg.setAttribute('data-style-exclude', 'true');

        const backDefs = this._el('defs');
        const backClip = this._el('clipPath', { id: this._backClipId });
        this.backClipRect = this._el('rect', { x: 0, y: 0, width: 0, height: 0, rx: 4 });
        backClip.appendChild(this.backClipRect);

        const bHullGrad = this._el('linearGradient', { id: this._backClipId + '-hull', x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
        bHullGrad.append(
          this._el('stop', { offset: '0%', 'stop-color': '#facc15', 'stop-opacity': '0.16' }),
          this._el('stop', { offset: '100%', 'stop-color': '#00f2fe', 'stop-opacity': '0.09' })
        );

        const bChoiceGrad = this._el('linearGradient', { id: this._backClipId + '-choice', x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
        bChoiceGrad.append(
          this._el('stop', { offset: '0%', 'stop-color': '#00f2fe', 'stop-opacity': '0.22' }),
          this._el('stop', { offset: '100%', 'stop-color': '#38bdf8', 'stop-opacity': '0.12' })
        );

        const bEditGrad = this._el('linearGradient', { id: this._backClipId + '-edit', x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
        bEditGrad.append(
          this._el('stop', { offset: '0%', 'stop-color': '#f59e0b', 'stop-opacity': '0.24' }),
          this._el('stop', { offset: '100%', 'stop-color': '#fbbf24', 'stop-opacity': '0.12' })
        );

        const bJointRadial = this._el('radialGradient', { id: this._backClipId + '-jring', cx: '50%', cy: '50%', r: '50%' });
        bJointRadial.append(
          this._el('stop', { offset: '0%', 'stop-color': '#34d399', 'stop-opacity': '0.26' }),
          this._el('stop', { offset: '78%', 'stop-color': '#10b981', 'stop-opacity': '0.14' }),
          this._el('stop', { offset: '100%', 'stop-color': '#10b981', 'stop-opacity': '0.08' })
        );

        backDefs.append(backClip, bHullGrad, bChoiceGrad, bEditGrad, bJointRadial);
        this.backSvg.appendChild(backDefs);

        this.backLayer = this._el('g', { 'clip-path': `url(#${this._backClipId})` });
        this.backViewportGroup = this._el('g');

        this.backEditHull = this._el('path', { fill: `url(#${this._backClipId}-edit)`, stroke: 'none', opacity: 0 });
        this.backChoiceHull = this._el('path', { fill: `url(#${this._backClipId}-choice)`, stroke: 'none', opacity: 0 });
        this.backSoftHull = this._el('path', { fill: `url(#${this._backClipId}-hull)`, stroke: 'none', opacity: 0 });
        this.backHoverWord = this._el('rect', { rx: 5, ry: 5, fill: 'rgba(250,204,21,0.13)', stroke: 'rgba(250,204,21,0.30)', 'stroke-width': 1, opacity: 0 });
        this.backHoverJoint = this._el('ellipse', {
          cx: 0, cy: 0, rx: 12, ry: 13,
          fill: `url(#${this._backClipId}-jring)`,
          stroke: 'rgba(52,211,153,0.88)',
          'stroke-width': 1.5,
          opacity: 0
        });
        this.backSelBox = this._el('rect', { rx: 5, ry: 5, fill: 'rgba(0,242,254,0.15)', stroke: 'none', opacity: 0 });
        this.backJointFill = this._el('rect', { rx: 4, ry: 4, fill: 'rgba(16,185,129,0.28)', stroke: 'none', opacity: 0 });

        this.backViewportGroup.append(
          this.backEditHull,
          this.backChoiceHull,
          this.backSoftHull,
          this.backHoverWord,
          this.backHoverJoint,
          this.backSelBox,
          this.backJointFill
        );
        this.backLayer.appendChild(this.backViewportGroup);
        this.backSvg.appendChild(this.backLayer);

        if (this.surface?.shell) {
          this.surface.shell.insertBefore(this.backSvg, this.surface.shell.firstChild);
        }

        // ==================== LAYER 2: FRONT SVG (CRISP STROKES, HANDLES & FLYOVER HUD) ====================
        this.svg = this._el('svg', {
          style: 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483646;overflow:visible;'
        });
        this.svg.setAttribute('data-style-exclude', 'true');

        let st = document.getElementById('ls-ov-anim-css');
        if (!st) {
          st = document.createElement('style');
          st.id = 'ls-ov-anim-css';
          document.head.appendChild(st);
        }
        st.textContent = `
          @keyframes lsDashMarch { to { stroke-dashoffset: -20; } }
          @keyframes lsHeadPulse { 0%, 100% { opacity: 0.95; transform: scale(1); } 50% { opacity: 0.45; transform: scale(0.8); } }
          @keyframes lsCaretBlink { 0%, 48% { opacity: 0.95; } 55%, 100% { opacity: 0.15; } }
          @keyframes lsCommitRibbonOut {
            0% { opacity: 0.9; }
            65% { opacity: 0.45; }
            100% { opacity: 0; }
          }
          @keyframes lsCommitHaloBloom {
            0% { opacity: 0; transform: scale(0.95); }
            26% { opacity: 0.95; transform: scale(1.018); }
            100% { opacity: 0; transform: scale(1.055); }
          }
          @keyframes lsDeleteImplode {
            0% { opacity: 0.92; transform: scale(1.02); }
            100% { opacity: 0; transform: scale(0.86); }
          }
          .ls-ov-march { animation: lsDashMarch 1.1s linear infinite; }
          .ls-ov-pip { animation: lsHeadPulse 1.6s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
          .ls-ov-blink { animation: lsCaretBlink 1.05s steps(1, end) infinite; }
          .ls-ov-ribbon-out { animation: lsCommitRibbonOut 340ms cubic-bezier(0.22,1,0.36,1) forwards; }
          .ls-ov-halo-bloom { animation: lsCommitHaloBloom 580ms cubic-bezier(0.16,1,0.3,1) forwards; transform-box: fill-box; transform-origin: center; }
          .ls-ov-del-burst { animation: lsDeleteImplode 360ms cubic-bezier(0.22,1,0.36,1) forwards; transform-box: fill-box; transform-origin: center; }
          .ls-ov-toast {
            position: fixed; left: 50%; bottom: 26px; transform: translate(-50%, 14px);
            z-index: 2147483647; opacity: 0; pointer-events: none;
            display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; max-width: 92vw;
            padding: 7px 13px; border-radius: 999px;
            background: rgba(8, 12, 23, 0.94); border: 1.4px solid rgba(0, 242, 254, 0.55);
            box-shadow: 0 12px 34px rgba(0, 0, 0, 0.72), 0 0 22px rgba(0, 242, 254, 0.18);
            color: #f1f5f9; font-family: system-ui, -apple-system, sans-serif; font-size: 12.5px; font-weight: 600;
            backdrop-filter: blur(12px);
            transition: opacity 220ms ease, transform 280ms cubic-bezier(0.16, 1, 0.3, 1);
          }
          .ls-ov-toast.visible { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
          .ls-ov-toast-btn {
            background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.22);
            color: #e2e8f0; border-radius: 999px; padding: 2px 9px; font-size: 11px;
            font-family: monospace; font-weight: 700; cursor: pointer;
            transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
          }
          .ls-ov-toast-btn:hover { background: rgba(0, 242, 254, 0.18); border-color: #00f2fe; color: #ffffff; }
        `;

        const defs = this._el('defs');
        const clipPath = this._el('clipPath', { id: this._clipId });
        this.clipRect = this._el('rect', { x: 0, y: 0, width: 0, height: 0, rx: 4 });
        clipPath.appendChild(this.clipRect);

        const glow = this._el('filter', { id: this._clipId + '-glow', x: '-40%', y: '-40%', width: '180%', height: '180%' });
        const blur = this._el('feGaussianBlur', { stdDeviation: '2.2', result: 'coloredBlur' });
        const merge = this._el('feMerge');
        merge.append(this._el('feMergeNode', { in: 'coloredBlur' }), this._el('feMergeNode', { in: 'SourceGraphic' }));
        glow.append(blur, merge);

        const commitGlow = this._el('filter', { id: this._clipId + '-cglow', x: '-50%', y: '-50%', width: '200%', height: '200%' });
        const cBlur = this._el('feGaussianBlur', { stdDeviation: '3.6', result: 'softGlow' });
        const cMerge = this._el('feMerge');
        cMerge.append(this._el('feMergeNode', { in: 'softGlow' }), this._el('feMergeNode', { in: 'SourceGraphic' }));
        commitGlow.append(cBlur, cMerge);

        const ribGrad = this._el('linearGradient', { id: this._clipId + '-rib', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
        this.ribStopA = this._el('stop', { offset: '0%', 'stop-color': '#f59e0b', 'stop-opacity': '0.24' });
        this.ribStopB = this._el('stop', { offset: '100%', 'stop-color': '#00f2fe', 'stop-opacity': '0.07' });
        ribGrad.append(this.ribStopA, this.ribStopB);

        const haloGrad = this._el('linearGradient', { id: this._clipId + '-halo', x1: '0%', y1: '0%', x2: '100%', y2: '0%' });
        haloGrad.append(
          this._el('stop', { offset: '0%', 'stop-color': '#fef08a', 'stop-opacity': '0.95' }),
          this._el('stop', { offset: '55%', 'stop-color': '#f59e0b', 'stop-opacity': '0.88' }),
          this._el('stop', { offset: '100%', 'stop-color': '#00f2fe', 'stop-opacity': '0.92' })
        );

        const haloFill = this._el('linearGradient', { id: this._clipId + '-halofill', x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
        haloFill.append(
          this._el('stop', { offset: '0%', 'stop-color': '#fef08a', 'stop-opacity': '0.22' }),
          this._el('stop', { offset: '100%', 'stop-color': '#00f2fe', 'stop-opacity': '0.12' })
        );

        defs.append(clipPath, glow, commitGlow, ribGrad, haloGrad, haloFill);
        this.svg.appendChild(defs);

        this.layer = this._el('g', { 'clip-path': `url(#${this._clipId})` });

        this.editHullPath = this._el('path', {
          fill: 'none',
          stroke: '#f59e0b',
          'stroke-width': 2.0,
          'stroke-dasharray': '7,4',
          'stroke-linejoin': 'round',
          class: 'ls-ov-march',
          filter: `url(#${this._clipId}-glow)`,
          opacity: 0
        });

        this.choiceHullPath = this._el('path', {
          fill: 'none',
          stroke: '#00f2fe',
          'stroke-width': 1.85,
          'stroke-linejoin': 'round',
          filter: `url(#${this._clipId}-glow)`,
          opacity: 0
        });

        this.softHullPath = this._el('path', {
          fill: 'none',
          stroke: '#facc15',
          'stroke-width': 1.6,
          'stroke-dasharray': '6,4',
          'stroke-linejoin': 'round',
          class: 'ls-ov-march',
          filter: `url(#${this._clipId}-glow)`,
          opacity: 0
        });
        this.softStartCap = this._el('path', { fill: '#facc15', filter: `url(#${this._clipId}-glow)`, opacity: 0 });
        this.softEndCap = this._el('path', { fill: '#facc15', filter: `url(#${this._clipId}-glow)`, opacity: 0 });
        this.softStartHit = this._el('rect', {
          x: 0, y: 0, width: 22, height: 32, rx: 6, fill: 'transparent',
          style: 'pointer-events:none;cursor:ew-resize;'
        });
        this.softEndHit = this._el('rect', {
          x: 0, y: 0, width: 22, height: 32, rx: 6, fill: 'transparent',
          style: 'pointer-events:none;cursor:ew-resize;'
        });

        this.punctPillGroup = this._el('g', { style: 'display:none;pointer-events:auto;cursor:pointer;' });
        this.punctPillBg = this._el('rect', {
          x: 0, y: 0, width: 26, height: 18, rx: 9,
          fill: 'rgba(8, 12, 23, 0.94)', stroke: '#facc15', 'stroke-width': 1.3,
          filter: `url(#${this._clipId}-glow)`
        });
        this.punctPillTxt = this._el('text', {
          x: 13, y: 12.5, 'text-anchor': 'middle',
          fill: '#fef08a', 'font-family': 'monospace', 'font-size': '11', 'font-weight': '800',
          style: 'user-select:none;pointer-events:none;'
        });
        this.punctPillTitle = this._el('title');
        this.punctPillGroup.append(this.punctPillTitle, this.punctPillBg, this.punctPillTxt);

        this.hoverBrackets = this._el('path', {
          fill: 'none',
          stroke: '#facc15',
          'stroke-width': 1.5,
          'stroke-linecap': 'round',
          filter: `url(#${this._clipId}-glow)`,
          opacity: 0
        });

        this.hoverJointGroup = this._el('g', { opacity: 0 });
        this.hoverJointLine = this._el('line', {
          stroke: '#34d399', 'stroke-width': 1.7, 'stroke-linecap': 'round',
          filter: `url(#${this._clipId}-glow)`
        });
        this.hoverJointCup = this._el('path', {
          fill: 'none', stroke: '#34d399', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
        });
        this.hoverJointGroup.append(this.hoverJointLine, this.hoverJointCup);

        this.selBox = this._el('rect', {
          rx: 4.5, ry: 4.5, fill: 'none', stroke: 'rgba(0,242,254,0.92)',
          'stroke-width': 1.5, filter: `url(#${this._clipId}-glow)`, opacity: 0
        });

        this.jointGroup = this._el('g', { opacity: 0 });
        this.jointPill = this._el('rect', { rx: 3.5, ry: 3.5, fill: 'none', stroke: 'none' });
        this.jointDivider = this._el('line', { stroke: 'rgba(52,211,153,0.65)', 'stroke-width': 1.15, 'stroke-dasharray': '2,2', opacity: 0 });
        this.jointCup = this._el('path', { fill: 'none', stroke: '#34d399', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0 });
        this.jointCaret = this._el('rect', { rx: 1, width: 1.8, height: 15, fill: '#34d399', opacity: 0 });
        this.jointGroup.append(this.jointPill, this.jointDivider, this.jointCup, this.jointCaret);

        this.dropBar = this._el('rect', {
          x: 0, y: 0, width: 3, height: 22, rx: 1.5, fill: '#c084fc', filter: `url(#${this._clipId}-glow)`, opacity: 0
        });

        this.headGroup = this._el('g', { opacity: 0 });
        this.headBar = this._el('rect', { x: 0, y: 0, width: 2.5, height: 24, rx: 1.25, fill: '#00f2fe' });
        this.headPip = this._el('polygon', { class: 'ls-ov-pip', points: '1.25,-5 5,-1.2 1.25,2.6 -2.5,-1.2', fill: '#facc15', stroke: '#070a13', 'stroke-width': 0.8 });
        this.headGroup.append(this.headBar, this.headPip);

        this.layer.append(
          this.editHullPath, this.choiceHullPath, this.softHullPath, this.hoverBrackets, this.hoverJointGroup, this.selBox, this.jointGroup,
          this.softStartCap, this.softEndCap, this.softStartHit, this.softEndHit,
          this.dropBar, this.headGroup
        );

        this.morphLayer = this._el('g', { style: 'pointer-events:none;' });

        this.flyoverLayer = this._el('g', { style: 'display:none;', opacity: 0 });
        this.flyRibGroup = this._el('g', { opacity: 0 });
        this.flyRibbon = this._el('path', { fill: `url(#${this._clipId}-rib)` });
        this.flyEdgeA = this._el('path', { fill: 'none', stroke: '#f59e0b', 'stroke-width': 1.55, 'stroke-linecap': 'round', opacity: 0.86, filter: `url(#${this._clipId}-glow)` });
        this.flyEdgeB = this._el('path', { fill: 'none', stroke: '#f59e0b', 'stroke-width': 1.55, 'stroke-linecap': 'round', opacity: 0.86, filter: `url(#${this._clipId}-glow)` });
        this.flyRibGroup.append(this.flyRibbon, this.flyEdgeA, this.flyEdgeB);

        this.flyCardGroup = this._el('g', { style: 'pointer-events:auto;' });
        this.flyCardBg = this._el('rect', {
          x: 0, y: 0, width: 220, height: 40, rx: 12,
          fill: 'rgba(8, 12, 23, 0.94)', stroke: '#f59e0b', 'stroke-width': 1.65,
          filter: `url(#${this._clipId}-glow)`,
          style: 'pointer-events:auto;cursor:grab;'
        });

        const XHTML = 'http://www.w3.org/1999/xhtml';
        this.flyFo = this._el('foreignObject', { x: 0, y: 0, width: 220, height: 40, style: 'pointer-events:auto;' });
        const foBody = document.createElementNS(XHTML, 'div');
        foBody.style.cssText = 'box-sizing:border-box;width:100%;height:100%;padding:6px 9px 6px 8px;display:flex;align-items:center;justify-content:space-between;gap:7px;font-family:system-ui,-apple-system,sans-serif;color:#fef08a;cursor:grab;user-select:none;';
        this.flyFoBody = foBody;

        this.flyGripEl = document.createElementNS(XHTML, 'span');
        this.flyGripEl.textContent = '⋮⋮';
        this.flyGripEl.title = 'Drag to position above, below, or beside the target';
        this.flyGripEl.style.cssText = 'font-size:11px;line-height:1;letter-spacing:-2px;color:#f59e0b;opacity:0.45;pointer-events:none;flex-shrink:0;padding-right:1px;';

        this.flyTextEl = document.createElementNS(XHTML, 'div');
        this.flyTextEl.style.cssText = 'flex:1;min-width:0;font-size:15.5px;line-height:1.35;font-weight:600;color:#fef08a;word-break:break-word;overflow-y:auto;max-height:144px;';

        this.flyBtnsEl = document.createElementNS(XHTML, 'div');
        this.flyBtnsEl.style.cssText = 'display:flex;align-items:center;gap:4px;flex-shrink:0;align-self:flex-start;';

        this.flyMicEl = document.createElementNS(XHTML, 'span');
        this.flyMicEl.textContent = '🎙️';
        this.flyMicEl.title = 'Edit active — speak + "done", or type + Enter';
        this.flyMicEl.style.cssText = 'font-size:12px;line-height:1;opacity:0.9;pointer-events:none;';

        const mkMini = (lbl, col, title, fn) => {
          const b = document.createElementNS(XHTML, 'button');
          b.textContent = lbl;
          if (title) b.title = title;
          b.style.cssText = `background:rgba(255,255,255,0.07);border:1px solid ${col}66;color:${col};border-radius:8px;padding:1px 6px;font-size:10px;font-family:monospace;font-weight:700;cursor:pointer;line-height:1.4;transition:background 0.16s ease,border-color 0.16s ease,transform 0.14s ease;`;
          b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); fn(); };
          return b;
        };

        this.flyApplyBtn = mkMini('✓', '#4ade80', 'Apply edit now (or say "done" / press Enter)', () => {
          if (typeof this.surface?.opts?.onEditKey === 'function') {
            this.surface.opts.onEditKey({ key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, preventDefault() {}, stopPropagation() {} });
          }
        });
        this.flyApplyBtn.style.display = 'none';

        this.flyKeepBtn = mkMini('📥', '#34d399', 'Not an edit — keep spoken words at write head', () => {
          if (typeof this.surface?._onKeepEditAtEnd === 'function') {
            this.surface._onKeepEditAtEnd();
            return;
          }
          const txt = String(this.surface?._tentative?.text || '').trim();
          if (this.surface?.opts?.onCancelEdit) this.surface.opts.onCancelEdit();
          else {
            const composer = globalThis.DictationControlDialog?._activeComposer;
            if (typeof composer?._cancelVoiceEdit === 'function') composer._cancelVoiceEdit();
            this.surface?.setHoverLock?.(false);
            this.surface?.setSplicePreview?.([]);
            this.surface?.hideTentativePopup?.();
          }
          if (txt && this.surface?.lattice) {
            this.surface.lattice.ingest(`keep:${Date.now()}`, txt, { final: true });
            this._showToast(`📥 Kept at end: "${txt}"`, { accent: '#34d399', durationMs: 3000 });
          }
        });
        this.flyKeepBtn.style.display = 'none';

        this.flyResetBtn = mkMini('↺', '#00f2fe', 'Snap back to auto placement', () => {
          this._flyOffset = { dx: 0, dy: -64, custom: false };
          this._saveFlyOffset();
          this._flyTextCacheKey = '';
          this.flyResetBtn.style.display = 'none';
          this.scheduleSync();
        });
        this.flyResetBtn.style.display = this._flyOffset.custom ? 'inline-block' : 'none';

        this.flyCancelBtn = mkMini('✕', '#fbbf24', 'Cancel edit (spoken words stay recoverable)', () => {
          if (typeof this.surface?._onCancelEditWithRescue === 'function') {
            this.surface._onCancelEditWithRescue();
            return;
          }
          if (this.surface?.opts?.onCancelEdit) this.surface.opts.onCancelEdit();
          else {
            const composer = globalThis.DictationControlDialog?._activeComposer;
            if (typeof composer?._cancelVoiceEdit === 'function') composer._cancelVoiceEdit();
            this.surface?.setHoverLock?.(false);
            this.surface?.setSplicePreview?.([]);
            this.surface?.hideTentativePopup?.();
          }
        });

        this.flyBtnsEl.append(this.flyMicEl, this.flyApplyBtn, this.flyKeepBtn, this.flyResetBtn, this.flyCancelBtn);
        foBody.append(this.flyGripEl, this.flyTextEl, this.flyBtnsEl);
        this.flyFo.appendChild(foBody);
        this.flyCardGroup.append(this.flyCardBg, this.flyFo);

        this.flyoverLayer.append(this.flyRibGroup, this.flyCardGroup);

        this.svg.append(this.layer, this.punctPillGroup, this.morphLayer, this.flyoverLayer);
        document.body.appendChild(this.svg);

        const oldToast = document.getElementById('ls-ov-toast');
        if (oldToast) oldToast.remove();
        this.toastEl = document.createElement('div');
        this.toastEl.id = 'ls-ov-toast';
        this.toastEl.className = 'ls-ov-toast';
        this.toastEl.setAttribute('data-style-exclude', 'true');
        document.body.appendChild(this.toastEl);

        this._showToast = (message, opts = {}) => {
          if (!this.toastEl || !message) return;
          if (this._toastTimer) clearTimeout(this._toastTimer);
          const accent = opts.accent || '#00f2fe';
          this.toastEl.style.borderColor = accent;
          this.toastEl.style.boxShadow = `0 12px 34px rgba(0,0,0,0.72), 0 0 22px ${accent}33`;
          this.toastEl.replaceChildren();
          const txt = document.createElement('span');
          txt.textContent = message;
          this.toastEl.appendChild(txt);
          const actions = Array.isArray(opts.actions) ? opts.actions : [];
          actions.forEach(act => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ls-ov-toast-btn';
            btn.textContent = act.label;
            btn.onclick = (e) => {
              e.preventDefault();
              e.stopPropagation();
              this.toastEl.classList.remove('visible');
              if (typeof act.onClick === 'function') act.onClick();
            };
            this.toastEl.appendChild(btn);
          });
          void this.toastEl.offsetWidth;
          this.toastEl.classList.add('visible');
          this._toastTimer = setTimeout(() => {
            if (this.toastEl) this.toastEl.classList.remove('visible');
          }, opts.durationMs || 4400);
        };

        this._playHaloBloom = (rects = []) => {
          if (!this.morphLayer || !rects.length) return;
          const lineRects = [];
          rects.forEach(r => {
            if (!r || (r.width <= 0 && r.height <= 0)) return;
            const last = lineRects[lineRects.length - 1];
            if (last && Math.abs(last.top - r.top) < Math.max(8, r.height * 0.45)) {
              last.left = Math.min(last.left, r.left);
              last.right = Math.max(last.right, r.right);
              last.top = Math.min(last.top, r.top);
              last.bottom = Math.max(last.bottom, r.bottom);
            } else {
              lineRects.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
            }
          });
          const nodes = [];
          lineRects.forEach(lr => {
            const halo = this._el('rect', {
              x: (lr.left - 4).toFixed(1),
              y: (lr.top - 2).toFixed(1),
              width: Math.max(16, (lr.right - lr.left) + 8).toFixed(1),
              height: Math.max(18, (lr.bottom - lr.top) + 4).toFixed(1),
              rx: 6,
              fill: `url(#${this._clipId}-halofill)`,
              stroke: `url(#${this._clipId}-halo)`,
              'stroke-width': 1.75,
              filter: `url(#${this._clipId}-cglow)`,
              class: 'ls-ov-halo-bloom'
            });
            this.morphLayer.appendChild(halo);
            nodes.push(halo);
          });
          setTimeout(() => nodes.forEach(n => n.remove()), 640);
        };

        this._playDeleteBurst = (rects = []) => {
          if (!this.morphLayer || !rects.length) return;
          const nodes = [];
          rects.forEach(r => {
            if (!r || (r.width <= 0 && r.height <= 0)) return;
            const box = this._el('rect', {
              x: (r.left - 3).toFixed(1),
              y: (r.top - 2).toFixed(1),
              width: Math.max(12, r.width + 6).toFixed(1),
              height: Math.max(16, r.height + 4).toFixed(1),
              rx: 6,
              fill: `url(#${this._clipId}-halofill)`,
              stroke: `url(#${this._clipId}-halo)`,
              'stroke-width': 1.8,
              filter: `url(#${this._clipId}-cglow)`,
              class: 'ls-ov-del-burst'
            });
            this.morphLayer.appendChild(box);
            nodes.push(box);
          });
          setTimeout(() => nodes.forEach(n => n.remove()), 400);
        };

        this._playCommitMorph = (morph, toRect, changedEls = []) => {
          this._commitAnimUntil = performance.now() + 720;
          this._flyOpacity = 0;
          this._cur.fly = null;
          this._cur.hover = null;
          this._cur.hoverJoint = null;
          this._curRib = null;
          this._ribOpacity = 0;
          this._flyTextCacheKey = '';
          if (this.flyoverLayer) {
            this.flyoverLayer.setAttribute('opacity', '0');
            this.flyoverLayer.style.display = 'none';
          }
          if (this.editHullPath) this.editHullPath.setAttribute('opacity', '0');
          if (this.backEditHull) this.backEditHull.setAttribute('opacity', '0');
          if (this.choiceHullPath) this.choiceHullPath.setAttribute('opacity', '0');
          if (this.backChoiceHull) this.backChoiceHull.setAttribute('opacity', '0');
          if (this.hoverBrackets) this.hoverBrackets.setAttribute('opacity', '0');
          if (this.backHoverWord) this.backHoverWord.setAttribute('opacity', '0');
          if (this.hoverJointGroup) this.hoverJointGroup.setAttribute('opacity', '0');
          if (this.backHoverJoint) this.backHoverJoint.setAttribute('opacity', '0');
          if (this.selBox) this.selBox.setAttribute('opacity', '0');
          if (this.backSelBox) this.backSelBox.setAttribute('opacity', '0');
          if (this.jointGroup) this.jointGroup.setAttribute('opacity', '0');
          if (this.backJointFill) this.backJointFill.setAttribute('opacity', '0');

          const cleanupSvg = [];
          const targetRect = toRect || morph?.fromAnchor || null;

          if (!changedEls.length) {
            if (targetRect) {
              this._playDeleteBurst([{ left: targetRect.x, top: targetRect.y, width: targetRect.w, height: targetRect.h }]);
            }
            return;
          }

          if (targetRect && morph?.fromCard && this.morphLayer) {
            const fc = morph.fromCard;
            const aL = targetRect.x + 2;
            const aR = targetRect.x + Math.max(10, targetRect.w - 2);
            const above = (fc.y + fc.h / 2) < (targetRect.y + targetRect.h / 2);
            const aY = above ? targetRect.y : (targetRect.y + targetRect.h);
            const cL = fc.x + 14;
            const cR = fc.x + fc.w - 14;
            const cY = above ? (fc.y + fc.h) : fc.y;
            const midY = (aY + cY) * 0.5;
            const d = `M ${aL.toFixed(1)},${aY.toFixed(1)} C ${aL.toFixed(1)},${midY.toFixed(1)} ${cL.toFixed(1)},${midY.toFixed(1)} ${cL.toFixed(1)},${cY.toFixed(1)} L ${cR.toFixed(1)},${cY.toFixed(1)} C ${cR.toFixed(1)},${midY.toFixed(1)} ${aR.toFixed(1)},${midY.toFixed(1)} ${aR.toFixed(1)},${aY.toFixed(1)} Z`;
            const rib = this._el('path', {
              d,
              fill: `url(#${this._clipId}-halofill)`,
              stroke: `url(#${this._clipId}-halo)`,
              'stroke-width': 1.5,
              filter: `url(#${this._clipId}-cglow)`,
              class: 'ls-ov-ribbon-out'
            });
            this.morphLayer.appendChild(rib);
            cleanupSvg.push(rib);
          }

          const lineRects = [];
          changedEls.forEach(el => {
            const r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) return;
            const last = lineRects[lineRects.length - 1];
            if (last && Math.abs(last.top - r.top) < Math.max(8, r.height * 0.45)) {
              last.left = Math.min(last.left, r.left);
              last.right = Math.max(last.right, r.right);
              last.top = Math.min(last.top, r.top);
              last.bottom = Math.max(last.bottom, r.bottom);
            } else {
              lineRects.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
            }
          });

          changedEls.forEach(el => {
            el.classList.add('ls-w-changed');
            el.style.opacity = '0.06';
            el.style.transition = 'opacity 260ms cubic-bezier(0.22,1,0.36,1), color 720ms ease, background-color 720ms ease';
          });

          const ghostText = (morph?.text || changedEls.map(e => e.textContent).join(' ')).trim();
          const fromBox = morph?.fromTextRect || (morph?.fromCard ? { left: morph.fromCard.x + 14, top: morph.fromCard.y + 8, width: morph.fromCard.w - 40, height: 24 } : null);
          let ghost = null;
          if (ghostText && fromBox && targetRect) {
            ghost = document.createElement('div');
            ghost.className = 'ls-commit-ghost';
            ghost.textContent = ghostText;
            ghost.style.left = `${fromBox.left.toFixed(1)}px`;
            ghost.style.top = `${fromBox.top.toFixed(1)}px`;
            ghost.style.maxWidth = `${Math.max(160, Math.round(fromBox.width || 240))}px`;
            document.body.appendChild(ghost);
            void ghost.offsetWidth;
            const dx = targetRect.x - fromBox.left;
            const dy = targetRect.y - fromBox.top;
            requestAnimationFrame(() => {
              if (!ghost) return;
              ghost.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1.01)`;
              ghost.style.color = '#ffffff';
              ghost.style.opacity = '0';
            });
          }

          setTimeout(() => {
            changedEls.forEach(el => {
              if (el.isConnected) el.style.opacity = '1';
            });
            if (this.morphLayer) {
              lineRects.forEach(lr => {
                const halo = this._el('rect', {
                  x: (lr.left - 4).toFixed(1),
                  y: (lr.top - 2).toFixed(1),
                  width: Math.max(16, (lr.right - lr.left) + 8).toFixed(1),
                  height: Math.max(18, (lr.bottom - lr.top) + 4).toFixed(1),
                  rx: 6,
                  fill: `url(#${this._clipId}-halofill)`,
                  stroke: `url(#${this._clipId}-halo)`,
                  'stroke-width': 1.75,
                  filter: `url(#${this._clipId}-cglow)`,
                  class: 'ls-ov-halo-bloom'
                });
                this.morphLayer.appendChild(halo);
                cleanupSvg.push(halo);
              });
            }
          }, ghost ? 110 : 16);

          setTimeout(() => {
            changedEls.forEach(el => {
              if (el.isConnected) {
                el.classList.remove('ls-w-changed');
                el.style.transition = '';
                el.style.opacity = '';
              }
            });
          }, 300);

          setTimeout(() => {
            if (ghost && ghost.parentNode) ghost.remove();
            cleanupSvg.forEach(n => n.remove());
            this.scheduleSync();
          }, 760);
        };

        const bindCapHandle = (hitEl, endName) => {
          hitEl.addEventListener('pointerenter', () => {
            this._hoveredCap = endName;
            this.scheduleSync();
          });
          hitEl.addEventListener('pointerleave', () => {
            if (this._hoveredCap === endName) {
              this._hoveredCap = null;
              this.scheduleSync();
            }
          });
          hitEl.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            const s = this.surface;
            if (!s || !s.doc) return;
            e.preventDefault();
            e.stopPropagation();

            if (!s.softRange && s.previewKeys && s.previewKeys.size) {
              const wks = [...s.previewKeys];
              s.setSoftRange(wks[0], wks[wks.length - 1], wks[wks.length - 1]);
            }
            if (!s.softRange) return;

            this._capDragging = { end: endName };
            s._activeRangeEnd = endName;
            document.body.style.cursor = 'ew-resize';
            this.scheduleSync();

            const onMove = (ev) => {
              if (!this._capDragging || !s.softRange) return;
              const allW = [...s.doc.querySelectorAll('.ls-w[data-wk]')];
              if (!allW.length) return;
              const curLo = allW.findIndex(n => n.dataset.wk === s.softRange.startWk);
              const curHi = allW.findIndex(n => n.dataset.wk === s.softRange.endWk);
              if (curLo === -1 || curHi === -1) return;

              let bestIdx = this._capDragging.end === 'start' ? curLo : curHi;
              let bestScore = Infinity;
              for (let i = 0; i < allW.length; i++) {
                const r = allW[i].getBoundingClientRect();
                if (r.width <= 0 && r.height <= 0) continue;
                const dy = ev.clientY < r.top - 4 ? (r.top - 4 - ev.clientY) : (ev.clientY > r.bottom + 4 ? (ev.clientY - (r.bottom + 4)) : 0);
                const edgeX = this._capDragging.end === 'start' ? (r.left + r.width * 0.35) : (r.right - r.width * 0.35);
                const dx = Math.abs(ev.clientX - edgeX);
                const score = dy * 6.5 + dx;
                if (score < bestScore) {
                  bestScore = score;
                  bestIdx = i;
                }
              }

              let nextLo = curLo;
              let nextHi = curHi;
              if (this._capDragging.end === 'start') {
                if (bestIdx > curHi) {
                  nextLo = curHi;
                  nextHi = bestIdx;
                  this._capDragging.end = 'end';
                  s._activeRangeEnd = 'end';
                } else {
                  nextLo = bestIdx;
                }
              } else {
                if (bestIdx < curLo) {
                  nextLo = bestIdx;
                  nextHi = curLo;
                  this._capDragging.end = 'start';
                  s._activeRangeEnd = 'start';
                } else {
                  nextHi = bestIdx;
                }
              }

              if (nextLo !== curLo || nextHi !== curHi) {
                const keepPunct = Boolean(s.softRange?.includeTrailingPunct);
                const nextRange = s.setSoftRange(allW[nextLo].dataset.wk, allW[nextHi].dataset.wk, allW[nextHi].dataset.wk);
                if (nextRange) nextRange.includeTrailingPunct = keepPunct;
                if (s.lockHover && nextRange) {
                  s.previewKeys = new Set(allW.slice(nextLo, nextHi + 1).map(n => n.dataset.wk));
                  s._applyHoverAndPreview();
                  if (typeof s.opts?.onEditRangeChange === 'function') s.opts.onEditRangeChange(nextRange);
                }
              }
            };

            const onUp = () => {
              if (!this._capDragging) return;
              this._capDragging = null;
              document.body.style.cursor = '';
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              window.removeEventListener('pointercancel', onUp);
              window.removeEventListener('blur', onUp);
              this.scheduleSync();
            };

            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp, { once: true });
            window.addEventListener('blur', onUp, { once: true });
          });
        };

        bindCapHandle(this.softStartHit, 'start');
        bindCapHandle(this.softEndHit, 'end');

        this.punctPillGroup.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const s = this.surface;
          if (!s || !s.softRange) return;
          s.softRange.includeTrailingPunct = !s.softRange.includeTrailingPunct;
          const pChar = this._lastTrailingPunctChar || '';
          this._showToast(
            s.softRange.includeTrailingPunct
              ? `✦ Including trailing "${pChar}" in selection`
              : `✦ Preserving trailing "${pChar}" outside selection`,
            { accent: s.softRange.includeTrailingPunct ? '#facc15' : '#00f2fe', durationMs: 1800 }
          );
          this.scheduleSync();
        });

        this._attachFlyoverDrag();
      }
  _attachObservers() {
    this._onScroll = () => this.scheduleSync();
    this._onResize = () => this.scheduleSync();
    window.addEventListener('resize', this._onResize, { passive: true });
    window.addEventListener('scroll', this._onScroll, { passive: true, capture: true });

    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this.scheduleSync());
      if (this.surface.root) this._ro.observe(this.surface.root);
      if (this.surface.doc) this._ro.observe(this.surface.doc);
      if (document.body) this._ro.observe(document.body);
    }
  }

  scheduleSync() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      this.sync();
    });
  }

  _lerpRect(key, target, k = 0.38) {
    if (!target) {
      this._cur[key] = null;
      return { rect: null, moving: false };
    }
    const prev = this._cur[key];
    if (!prev) {
      this._cur[key] = { ...target };
      return { rect: this._cur[key], moving: false };
    }
    const dx = target.x - prev.x;
    const dy = target.y - prev.y;
    const dw = target.w - prev.w;
    const dh = target.h - prev.h;
    const dist = Math.abs(dx) + Math.abs(dy) + Math.abs(dw) + Math.abs(dh);
    if (dist < 0.6) {
      this._cur[key] = { ...target };
      return { rect: this._cur[key], moving: false };
    }
    prev.x += dx * k;
    prev.y += dy * k;
    prev.w += dw * k;
    prev.h += dh * k;
    return { rect: prev, moving: true };
  }

  _rectOf(el, padX = 2, padY = 1) {
    if (!el || !el.isConnected) return null;
    const r = el.getBoundingClientRect();
    if (r.height === 0 && r.width === 0) return null;
    return {
      x: r.left - padX,
      y: r.top - padY,
      w: Math.max(4, r.width + padX * 2),
      h: Math.max(14, r.height + padY * 2)
    };
  }

  _applyBox(node, state) {
    if (!state.rect) {
      node.setAttribute('opacity', '0');
      return false;
    }
    const r = state.rect;
    node.setAttribute('x', r.x.toFixed(1));
    node.setAttribute('y', r.y.toFixed(1));
    node.setAttribute('width', r.w.toFixed(1));
    node.setAttribute('height', r.h.toFixed(1));
    node.setAttribute('opacity', '1');
    return state.moving;
  }

  sync() {
        try {
          const s = this.surface;
          if (!s || !s.root || !s.root.isConnected || s.isRawEditing) {
            this.svg.style.display = 'none';
            if (this.backSvg) this.backSvg.style.display = 'none';
            return;
          }
          const rootR = s.root.getBoundingClientRect();
          if (rootR.width < 4 || rootR.height < 4) {
            this.svg.style.display = 'none';
            if (this.backSvg) this.backSvg.style.display = 'none';
            return;
          }

          // Sync Back SVG viewport alignment inside .ls-shell (strictly behind text)
          if (this.backSvg && s.shell) {
            if (this.backSvg.parentNode !== s.shell) {
              s.shell.insertBefore(this.backSvg, s.shell.firstChild);
            }
            const shellR = s.shell.getBoundingClientRect();
            this.backSvg.style.display = 'block';
            this.backClipRect.setAttribute('x', (rootR.left - shellR.left).toFixed(1));
            this.backClipRect.setAttribute('y', (rootR.top - shellR.top).toFixed(1));
            this.backClipRect.setAttribute('width', rootR.width.toFixed(1));
            this.backClipRect.setAttribute('height', rootR.height.toFixed(1));
            this.backViewportGroup.setAttribute('transform', `translate(${(-shellR.left).toFixed(1)}, ${(-shellR.top).toFixed(1)})`);
          }

          this.svg.style.display = 'block';
          this.clipRect.setAttribute('x', rootR.left.toFixed(1));
          this.clipRect.setAttribute('y', rootR.top.toFixed(1));
          this.clipRect.setAttribute('width', rootR.width.toFixed(1));
          this.clipRect.setAttribute('height', rootR.height.toFixed(1));

          let keepGoing = false;
          const nowPerf = performance.now();
          const inCommitAnim = Boolean(this._commitAnimUntil && nowPerf < this._commitAnimUntil);
          if (inCommitAnim) keepGoing = true;

          const composer = globalThis.DictationControlDialog?._activeComposer;
          const isEditMode = Boolean((s._tentative?.visible && s._tentative?.mode === 'edit') || s.lockHover || (s.previewKeys && s.previewKeys.size) || composer?._voiceEdit?.active);

          // 1. Edit Preview Hull (Back fill + Front dashed stroke)
          const previewEls = typeof s.getPreviewRangeElements === 'function' ? s.getPreviewRangeElements() : [];
          const editHullD = previewEls.length ? this._buildHullPath(previewEls) : '';
          if (this.editHullPath) {
            if (editHullD && !inCommitAnim) {
              this.editHullPath.setAttribute('d', editHullD);
              this.editHullPath.setAttribute('opacity', '1');
              if (this.backEditHull) { this.backEditHull.setAttribute('d', editHullD); this.backEditHull.setAttribute('opacity', '1'); }
            } else {
              this.editHullPath.setAttribute('opacity', '0');
              if (this.backEditHull) this.backEditHull.setAttribute('opacity', '0');
            }
          }

          // 2. Choice Replacement Hull (Back fill + Front stroke)
          const choiceEls = (!inCommitAnim && !editHullD && typeof s.getChoicePreviewElements === 'function')
            ? s.getChoicePreviewElements()
            : [];
          const choiceHullD = choiceEls.length ? this._buildHullPath(choiceEls) : '';
          if (this.choiceHullPath) {
            if (choiceHullD) {
              this.choiceHullPath.setAttribute('d', choiceHullD);
              this.choiceHullPath.setAttribute('opacity', '1');
              if (this.backChoiceHull) { this.backChoiceHull.setAttribute('d', choiceHullD); this.backChoiceHull.setAttribute('opacity', '1'); }
            } else {
              this.choiceHullPath.setAttribute('opacity', '0');
              if (this.backChoiceHull) this.backChoiceHull.setAttribute('opacity', '0');
            }
          }

          // 3. Multi-Line Soft Selection Hull (Back fill + Front dashed stroke)
          const softEls = typeof s.getSoftRangeElements === 'function' ? s.getSoftRangeElements() : [];
          const hullD = (!editHullD && !choiceHullD && !inCommitAnim && softEls.length) ? this._buildHullPath(softEls) : '';

          const suppressSingleSel = inCommitAnim || Boolean(editHullD) || Boolean(choiceHullD) || isEditMode;
          const selEl = (!suppressSingleSel && !s.edit?.jointOnly && s.edit?.wk)
            ? s.doc.querySelector(`.ls-w[data-wk="${s.edit.wk}"]`)
            : null;
          const jEl = (!suppressSingleSel && s.edit?.jointKey)
            ? s.doc.querySelector(`.ls-joint[data-joint="${s.edit.jointKey}"]`)
            : null;

          const suppressHover = suppressSingleSel || Boolean(hullD);

          // 4a. Desktop Word Hover Preview (Back soft glow + Front corner brackets — active for both word-only AND word+space)
          const hov = s.lockHover ? s.lockedHoverTarget : s.hoverTarget;
          const rawHovEl = (!suppressHover && hov?.wk) ? s.doc.querySelector(`.ls-w[data-wk="${hov.wk}"]`) : null;
          const hovEl = (rawHovEl && rawHovEl !== selEl) ? rawHovEl : null;
          const hovR = hovEl ? this._rectOf(hovEl, 3, 1.5) : null;
          const hovState = this._lerpRect('hover', hovR, 0.42);
          if (!hovState.rect) {
            this.hoverBrackets.setAttribute('opacity', '0');
            if (this.backHoverWord) this.backHoverWord.setAttribute('opacity', '0');
          } else {
            const { x, y, w, h } = hovState.rect;
            const c = Math.min(6, w * 0.28, h * 0.35);
            const d = `M ${x + c},${y} L ${x},${y} L ${x},${y + c} M ${x + w - c},${y} L ${x + w},${y} L ${x + w},${y + c} M ${x},${y + h - c} L ${x},${y + h} L ${x + c},${y + h} M ${x + w - c},${y + h} L ${x + w},${y + h} L ${x + w},${y + h - c}`;
            this.hoverBrackets.setAttribute('d', d);
            this.hoverBrackets.setAttribute('opacity', '1');
            if (this.backHoverWord) this._applyBox(this.backHoverWord, hovState);
            if (hovState.moving) keepGoing = true;
          }

          // 4b. Crisp Circular Space Halo Behind Text (Active for BOTH space-only AND word+space!)
          const isPairedJoint = s.hoverJoint?.mode === 'paired';
          const hovJointEl = (!suppressHover && s.hoverJoint?.jointKey && !(s.edit?.jointOnly && s.edit?.jointKey === s.hoverJoint.jointKey))
            ? s.doc.querySelector(`.ls-joint[data-joint="${s.hoverJoint.jointKey}"]`)
            : null;
          let hovJointTarget = null;
          if (hovJointEl && hovJointEl.isConnected) {
            const jr = hovJointEl.getBoundingClientRect();
            if (jr.height > 0) {
              const cx = jr.left + jr.width / 2;
              const cy = jr.top + jr.height / 2;
              const radX = isPairedJoint ? Math.max(9.5, jr.width / 2 + 5.5) : Math.max(12, jr.width / 2 + 7.5);
              const radY = isPairedJoint ? Math.max(11, jr.height * 0.50) : Math.max(13, jr.height * 0.58);
              hovJointTarget = { x: cx - radX, y: cy - radY, w: radX * 2, h: radY * 2 };
            }
          }
          const hovJState = this._lerpRect('hoverJoint', hovJointTarget, 0.48);
          if (!hovJState.rect) {
            if (this.backHoverJoint) this.backHoverJoint.setAttribute('opacity', '0');
            if (this.hoverJointGroup) this.hoverJointGroup.setAttribute('opacity', '0');
          } else {
            const { x, y, w, h } = hovJState.rect;
            const cx = x + w / 2;
            const cy = y + h / 2;
            if (this.backHoverJoint) {
              this.backHoverJoint.setAttribute('cx', cx.toFixed(1));
              this.backHoverJoint.setAttribute('cy', cy.toFixed(1));
              this.backHoverJoint.setAttribute('rx', (w / 2).toFixed(1));
              this.backHoverJoint.setAttribute('ry', (h / 2).toFixed(1));
              this.backHoverJoint.setAttribute('stroke', isPairedJoint ? 'rgba(52,211,153,0.72)' : 'rgba(52,211,153,0.92)');
              this.backHoverJoint.setAttribute('stroke-dasharray', isPairedJoint ? '3,2' : 'none');
              this.backHoverJoint.setAttribute('opacity', '1');
            }
            if (this.hoverJointGroup) {
              if (isPairedJoint) {
                this.hoverJointLine.setAttribute('opacity', '0');
              } else {
                this.hoverJointLine.setAttribute('x1', cx.toFixed(1));
                this.hoverJointLine.setAttribute('y1', (y + 4).toFixed(1));
                this.hoverJointLine.setAttribute('x2', cx.toFixed(1));
                this.hoverJointLine.setAttribute('y2', (y + h - 5).toFixed(1));
                this.hoverJointLine.setAttribute('opacity', '0.92');
              }
              const cupHalf = Math.min(4.8, w * 0.24);
              const cupB = y + h - 2.5;
              const cupT = cupB - 2.8;
              this.hoverJointCup.setAttribute('d', `M ${(cx - cupHalf).toFixed(1)},${cupT.toFixed(1)} L ${(cx - cupHalf).toFixed(1)},${cupB.toFixed(1)} L ${(cx + cupHalf).toFixed(1)},${cupB.toFixed(1)} L ${(cx + cupHalf).toFixed(1)},${cupT.toFixed(1)}`);
              this.hoverJointGroup.setAttribute('opacity', '0.95');
            }
            if (hovJState.moving) keepGoing = true;
          }

          // 5. Selected Word / Unified Word+Joint Box (Back fill + Front crisp border)
          let unifiedTarget = null;
          let jointTarget = null;
          let jointMode = 'none';

          if (selEl) {
            const wRaw = selEl.getBoundingClientRect();
            const jRaw = jEl ? jEl.getBoundingClientRect() : null;
            const sameLine = Boolean(
              wRaw.height > 0 && jRaw && jRaw.height > 0 && jRaw.width > 0.5 &&
              Math.abs((jRaw.top + jRaw.height / 2) - (wRaw.top + wRaw.height / 2)) < Math.max(12, wRaw.height * 0.65)
            );
            if (wRaw.height > 0 && sameLine) {
              const isLeft = (jRaw.left + jRaw.width / 2) < (wRaw.left + wRaw.width / 2);
              const top = Math.min(wRaw.top, jRaw.top) - 1.5;
              const bot = Math.max(wRaw.bottom, jRaw.bottom) + 1.5;
              const h = Math.max(16, bot - top);
              if (isLeft) {
                const slotLeft = jRaw.left - 0.5;
                const divX = wRaw.left - 0.5;
                const boxRight = wRaw.right + 2.5;
                const slotW = Math.max(4.5, divX - slotLeft);
                unifiedTarget = { x: slotLeft, y: top, w: Math.max(14, boxRight - slotLeft), h };
                jointTarget = { x: slotLeft + 0.7, y: top + 0.8, w: Math.max(3.5, slotW - 0.7), h: h - 1.6 };
                jointMode = 'attached-left';
              } else {
                const boxLeft = wRaw.left - 2.5;
                const divX = wRaw.right + 0.5;
                const slotRight = jRaw.right + 0.5;
                const slotW = Math.max(4.5, slotRight - divX);
                unifiedTarget = { x: boxLeft, y: top, w: Math.max(14, slotRight - boxLeft), h };
                jointTarget = { x: divX, y: top + 0.8, w: Math.max(3.5, slotW - 0.7), h: h - 1.6 };
                jointMode = 'attached-right';
              }
            } else {
              unifiedTarget = this._rectOf(selEl, 2.5, 1.5);
              if (jRaw && jRaw.height > 0) {
                const cx = jRaw.left + jRaw.width / 2;
                const w = Math.max(9, jRaw.width + 4);
                jointTarget = { x: cx - w / 2, y: jRaw.top - 1.5, w, h: Math.max(16, jRaw.height + 3) };
                jointMode = 'standalone';
              }
            }
          } else if (!suppressSingleSel && s.edit?.jointOnly && jEl) {
            const jRaw = jEl.getBoundingClientRect();
            if (jRaw.height > 0) {
              const cx = jRaw.left + jRaw.width / 2;
              const w = Math.max(12, jRaw.width + 6);
              jointTarget = { x: cx - w / 2, y: jRaw.top - 1.5, w, h: Math.max(16, jRaw.height + 3) };
              jointMode = 'joint-only';
            }
          }

          const selState = this._lerpRect('sel', unifiedTarget, 0.42);
          if (this._applyBox(this.selBox, selState)) keepGoing = true;
          if (this.backSelBox) this._applyBox(this.backSelBox, selState);

          const jState = this._lerpRect('joint', jointTarget, 0.42);
          if (!jState.rect || jointMode === 'none') {
            this.jointGroup.setAttribute('opacity', '0');
            if (this.backJointFill) this.backJointFill.setAttribute('opacity', '0');
          } else {
            const { x, y, w, h } = jState.rect;
            this.jointPill.setAttribute('x', x.toFixed(1));
            this.jointPill.setAttribute('y', y.toFixed(1));
            this.jointPill.setAttribute('width', w.toFixed(1));
            this.jointPill.setAttribute('height', h.toFixed(1));
            if (this.backJointFill) this._applyBox(this.backJointFill, jState);

            const cupPad = Math.min(1.2, w * 0.15);
            const cupL = x + cupPad;
            const cupR = x + Math.max(cupPad + 2.5, w - cupPad);
            const cupB = y + h - 2.2;
            const cupT = cupB - 2.6;
            this.jointCup.setAttribute('d', `M ${cupL.toFixed(1)},${cupT.toFixed(1)} L ${cupL.toFixed(1)},${cupB.toFixed(1)} L ${cupR.toFixed(1)},${cupB.toFixed(1)} L ${cupR.toFixed(1)},${cupT.toFixed(1)}`);

            if (jointMode === 'attached-left' || jointMode === 'attached-right') {
              const divX = jointMode === 'attached-left' ? (x + w) : x;
              this.jointPill.setAttribute('rx', '3');
              this.jointPill.setAttribute('ry', '3');
              this.jointPill.setAttribute('stroke', 'none');
              this.jointDivider.setAttribute('x1', divX.toFixed(1));
              this.jointDivider.setAttribute('y1', (y + 2.5).toFixed(1));
              this.jointDivider.setAttribute('x2', divX.toFixed(1));
              this.jointDivider.setAttribute('y2', (y + h - 2.5).toFixed(1));
              this.jointDivider.setAttribute('opacity', '0.65');
              this.jointCup.setAttribute('opacity', '0.95');
              this.jointCaret.setAttribute('opacity', '0');
            } else {
              this.jointPill.setAttribute('rx', '4');
              this.jointPill.setAttribute('ry', '4');
              this.jointPill.setAttribute('stroke', '#10b981');
              this.jointPill.setAttribute('stroke-width', '1.35');
              this.jointDivider.setAttribute('opacity', '0');
              this.jointCup.setAttribute('opacity', '0.9');
              if (jointMode === 'joint-only') {
                this.jointCaret.setAttribute('x', (x + w / 2 - 0.9).toFixed(1));
                this.jointCaret.setAttribute('y', (y + 2.5).toFixed(1));
                this.jointCaret.setAttribute('height', Math.max(9, h - 7.5).toFixed(1));
                this.jointCaret.setAttribute('opacity', '0.95');
              } else {
                this.jointCaret.setAttribute('opacity', '0');
              }
            }
            this.jointGroup.setAttribute('opacity', '1');
            if (jState.moving) keepGoing = true;
          }

          const capEls = (!inCommitAnim && editHullD) ? previewEls : (hullD ? softEls : []);
          let startCapTarget = null, endCapTarget = null;
          if (hullD) {
            this.softHullPath.setAttribute('d', hullD);
            this.softHullPath.setAttribute('opacity', '1');
            if (this.backSoftHull) { this.backSoftHull.setAttribute('d', hullD); this.backSoftHull.setAttribute('opacity', '1'); }
          } else {
            this.softHullPath.setAttribute('opacity', '0');
            if (this.backSoftHull) this.backSoftHull.setAttribute('opacity', '0');
          }
          if (capEls.length) {
            const firstR = capEls[0].getBoundingClientRect();
            const lastR = capEls[capEls.length - 1].getBoundingClientRect();
            if (firstR.height > 0) startCapTarget = { x: firstR.left - 4, y: firstR.top - 1, w: 4, h: Math.max(14, firstR.height + 2) };
            if (lastR.height > 0) endCapTarget = { x: lastR.right + 1, y: lastR.top - 1, w: 4, h: Math.max(14, lastR.height + 2) };
            const activeCol = editHullD ? '#f59e0b' : '#facc15';
            const startHot = this._capDragging?.end === 'start' || this._hoveredCap === 'start' || s._activeRangeEnd === 'start';
            const endHot = this._capDragging?.end === 'end' || this._hoveredCap === 'end' || s._activeRangeEnd === 'end';
            this.softStartCap.setAttribute('fill', startHot ? '#00f2fe' : activeCol);
            this.softEndCap.setAttribute('fill', endHot ? '#00f2fe' : activeCol);
          }

          const stS = this._lerpRect('softStart', startCapTarget, 0.45);
          if (!stS.rect) {
            this.softStartCap.setAttribute('opacity', '0');
            if (this.softStartHit) this.softStartHit.style.pointerEvents = 'none';
          } else {
            const { x, y, h } = stS.rect;
            const big = (this._capDragging?.end === 'start' || this._hoveredCap === 'start') ? 1.4 : 0;
            const dSz = 4 + big;
            this.softStartCap.setAttribute('d', `M ${x},${y} L ${x + 3},${y} L ${x + 3},${y + h} L ${x},${y + h} Z M ${x + 1.5},${y - dSz} L ${x + 1.5 + dSz},${y} L ${x + 1.5},${y + dSz} L ${x + 1.5 - dSz},${y} Z`);
            this.softStartCap.setAttribute('opacity', '1');
            if (this.softStartHit) {
              this.softStartHit.setAttribute('x', (x - 10).toFixed(1));
              this.softStartHit.setAttribute('y', (y - 9).toFixed(1));
              this.softStartHit.setAttribute('width', '23');
              this.softStartHit.setAttribute('height', (h + 18).toFixed(1));
              this.softStartHit.style.pointerEvents = 'auto';
            }
            if (stS.moving) keepGoing = true;
          }

          const stE = this._lerpRect('softEnd', endCapTarget, 0.45);
          if (!stE.rect) {
            this.softEndCap.setAttribute('opacity', '0');
            if (this.softEndHit) this.softEndHit.style.pointerEvents = 'none';
            if (this.punctPillGroup) this.punctPillGroup.style.display = 'none';
          } else {
            const { x, y, h } = stE.rect;
            const big = (this._capDragging?.end === 'end' || this._hoveredCap === 'end') ? 1.4 : 0;
            const dSz = 4 + big;
            this.softEndCap.setAttribute('d', `M ${x},${y} L ${x + 3},${y} L ${x + 3},${y + h} L ${x},${y + h} Z M ${x + 1.5},${y - dSz} L ${x + 1.5 + dSz},${y} L ${x + 1.5},${y + dSz} L ${x + 1.5 - dSz},${y} Z`);
            this.softEndCap.setAttribute('opacity', '1');
            if (this.softEndHit) {
              this.softEndHit.setAttribute('x', (x - 10).toFixed(1));
              this.softEndHit.setAttribute('y', (y - 9).toFixed(1));
              this.softEndHit.setAttribute('width', '23');
              this.softEndHit.setAttribute('height', (h + 18).toFixed(1));
              this.softEndHit.style.pointerEvents = 'auto';
            }
            if (this.punctPillGroup) {
              let pChar = '';
              if (s.softRange && typeof s.lattice?.jointFor === 'function') {
                pChar = s.lattice.jointFor(s.softRange.endSpanId, s.softRange.endIdx)?.punct || '';
              }
              if (pChar && s.softRange) {
                this._lastTrailingPunctChar = pChar;
                const inc = Boolean(s.softRange.includeTrailingPunct);
                const px = Math.min(window.innerWidth - 34, x + 8);
                const py = Math.max(8, y - 18);
                this.punctPillGroup.setAttribute('transform', `translate(${px.toFixed(1)}, ${py.toFixed(1)})`);
                this.punctPillBg.setAttribute('stroke', inc ? '#facc15' : '#475569');
                this.punctPillBg.setAttribute('fill', inc ? 'rgba(250, 204, 21, 0.22)' : 'rgba(8, 12, 23, 0.90)');
                this.punctPillTxt.setAttribute('fill', inc ? '#fef08a' : '#94a3b8');
                this.punctPillTxt.textContent = inc ? `+${pChar}` : `${pChar}`;
                if (this.punctPillTitle) {
                  this.punctPillTitle.textContent = inc
                    ? `Including trailing "${pChar}" — click to exclude`
                    : `Excluding trailing "${pChar}" — click to include`;
                }
                this.punctPillGroup.style.display = 'block';
              } else {
                this.punctPillGroup.style.display = 'none';
              }
            }
            if (stE.moving) keepGoing = true;
          }

          let dropTarget = null;
          if (s.stagedMove && rawHovEl) {
            const wr = rawHovEl.getBoundingClientRect();
            if (wr.height > 0) {
              const after = s._lastPointerX !== undefined ? (s._lastPointerX - wr.left) >= wr.width / 2 : true;
              dropTarget = { x: (after ? wr.right : wr.left) - 1.5, y: wr.top, w: 3, h: Math.max(16, wr.height) };
            }
          }
          if (this._applyBox(this.dropBar, this._lerpRect('drop', dropTarget, 0.5))) keepGoing = true;

          // STRICTLY ONE CURSOR AT A TIME
          const isListening = Boolean(s._isListening);
          const isFocused = Boolean(s._isFocused || document.activeElement === s.root);
          const typingEl = (!inCommitAnim && s.typing !== null && s.edit?.wk)
            ? s.doc.querySelector(`.ls-w.ls-typing[data-wk="${s.edit.wk}"]`)
            : null;

          let headTarget = null;
          let cursorMode = 'none';

          if (typingEl) {
            const tr = typingEl.getBoundingClientRect();
            if (tr.height > 0 && tr.bottom >= rootR.top && tr.top <= rootR.bottom) {
              const tx = Math.max(rootR.left + 4, Math.min(rootR.right - 5, tr.right + 1.5));
              const ty = Math.max(rootR.top + 3, tr.top - 1);
              const th = Math.max(20, Math.min(tr.height + 3, rootR.bottom - ty - 2));
              headTarget = { x: tx, y: ty, w: 2, h: th };
              cursorMode = 'typing';
            }
          } else if (isListening || (isFocused && !s.edit && !s.softRange)) {
            const headEl = s._headEl && s._headEl.isConnected ? s._headEl : s.doc.querySelector('.ls-head, .ls-head-caret');
            const hr = headEl ? headEl.getBoundingClientRect() : null;
            if (hr && hr.height > 0 && hr.bottom >= rootR.top - 2 && hr.top <= rootR.bottom + 2) {
              const hasWords = Boolean(s.lattice?.order?.length);
              const padLeft = hasWords ? 2.5 : 0.5;
              const hx = Math.max(rootR.left + 4, Math.min(rootR.right - 6, hr.left + padLeft));
              const hy = Math.max(rootR.top + 6, Math.min(rootR.bottom - 22, hr.top - 1));
              const hh = Math.max(23, Math.min(hr.height + 5, rootR.bottom - hy - 2));
              headTarget = { x: hx, y: hy, w: isListening ? 2.5 : 2, h: hh };
              cursorMode = isListening ? 'dictation' : 'typing';
            } else if (!s.lattice?.order?.length) {
              const dr = s.doc.getBoundingClientRect();
              if (dr.width > 0 && dr.top >= rootR.top - 4 && dr.top <= rootR.bottom - 20) {
                headTarget = {
                  x: Math.max(rootR.left + 6, dr.left + 1),
                  y: Math.max(rootR.top + 7, dr.top + 1),
                  w: isListening ? 2.5 : 2,
                  h: 25
                };
                cursorMode = isListening ? 'dictation' : 'typing';
              }
            }
          }

          const headState = this._lerpRect('head', headTarget, 0.48);
          if (!headState.rect || cursorMode === 'none') {
            this.headGroup.setAttribute('opacity', '0');
          } else {
            this.headGroup.setAttribute('opacity', '1');
            this.headGroup.setAttribute('transform', `translate(${headState.rect.x.toFixed(1)}, ${headState.rect.y.toFixed(1)})`);
            this.headBar.setAttribute('height', headState.rect.h.toFixed(1));
            if (cursorMode === 'dictation') {
              this.headGroup.setAttribute('filter', `url(#${this._clipId}-glow)`);
              this.headBar.setAttribute('width', '2.5');
              this.headBar.setAttribute('fill', '#00f2fe');
              this.headBar.classList.remove('ls-ov-blink');
              this.headPip.setAttribute('opacity', '1');
            } else {
              this.headGroup.removeAttribute('filter');
              this.headBar.setAttribute('width', '2');
              this.headBar.setAttribute('fill', '#e2e8f0');
              this.headBar.classList.add('ls-ov-blink');
              this.headPip.setAttribute('opacity', '0');
            }
            if (headState.moving) keepGoing = true;
          }

          const flyText = isEditMode ? (s._tentative?.text || '') : '';
          let flyAnchor = null;
          const anchorEls = previewEls.length
            ? previewEls
            : (s.lockedHoverTarget?.wk
                ? [s.doc.querySelector(`.ls-w[data-wk="${s.lockedHoverTarget.wk}"]`)]
                : (s.edit?.wk ? [s.doc.querySelector(`.ls-w[data-wk="${s.edit.wk}"]`)] : [])
              ).filter(Boolean);
          if (isEditMode && anchorEls.length) {
            let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
            for (const el of anchorEls) {
              const r = el.getBoundingClientRect();
              if (r.width <= 0 && r.height <= 0) continue;
              if (r.left < minL) minL = r.left;
              if (r.top < minT) minT = r.top;
              if (r.right > maxR) maxR = r.right;
              if (r.bottom > maxB) maxB = r.bottom;
            }
            if (minL < Infinity) {
              flyAnchor = {
                x: minL,
                y: minT,
                w: Math.max(18, maxR - minL),
                h: Math.max(18, maxB - minT)
              };
            }
          }
          if (this._syncFlyoverHud(rootR, flyAnchor, isEditMode, flyText, '')) keepGoing = true;

          if (keepGoing) this.scheduleSync();
        } catch (err) {
          if (typeof LatticeSurface !== 'undefined' && LatticeSurface._flashSvgError) {
            LatticeSurface._flashSvgError('sync() exception: ' + (err?.message || err));
          }
        }
      }
  destroy() {
          if (this._raf) cancelAnimationFrame(this._raf);
          if (this._toastTimer) clearTimeout(this._toastTimer);
          if (this._ro) this._ro.disconnect();
          window.removeEventListener('resize', this._onResize);
          window.removeEventListener('scroll', this._onScroll, true);
          if (this._onFlyMove) window.removeEventListener('pointermove', this._onFlyMove);
          if (this._onFlyUp) window.removeEventListener('pointerup', this._onFlyUp);
          if (this.backSvg) this.backSvg.remove();
          if (this.svg) this.svg.remove();
          if (this.toastEl) this.toastEl.remove();
        }
  _buildHullPath(elements) {
      if (!elements || !elements.length) return '';
      const raw = [];
      for (const el of elements) {
        if (!el || !el.isConnected) continue;
        const rects = el.getClientRects ? el.getClientRects() : [el.getBoundingClientRect()];
        for (const r of rects) {
          if (r.width <= 0 || r.height <= 0) continue;
          raw.push({ left: r.left - 4, right: r.right + 4, top: r.top - 2, bottom: r.bottom + 2 });
        }
      }
      if (!raw.length) return '';

      const bands = [];
      for (const r of raw) {
        const h = r.bottom - r.top;
        let merged = false;
        for (const b of bands) {
          const overlapY = Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top);
          if (overlapY > Math.min(b.bottom - b.top, h) * 0.45) {
            b.left = Math.min(b.left, r.left);
            b.right = Math.max(b.right, r.right);
            b.top = Math.min(b.top, r.top);
            b.bottom = Math.max(b.bottom, r.bottom);
            merged = true;
            break;
          }
        }
        if (!merged) bands.push({ ...r });
      }

      bands.sort((a, b) => a.top - b.top);
      for (let i = 0; i < bands.length - 1; i++) {
        const midY = (bands[i].bottom + bands[i + 1].top) / 2;
        bands[i].bottom = midY;
        bands[i + 1].top = midY;
      }

      const groups = [];
      let cur = [bands[0]];
      for (let i = 1; i < bands.length; i++) {
        const prev = cur[cur.length - 1];
        const next = bands[i];
        if (prev.right <= next.left + 1 || next.right <= prev.left + 1) {
          groups.push(cur);
          cur = [next];
        } else {
          cur.push(next);
        }
      }
      groups.push(cur);

      const traceRoundedPolygon = (bList) => {
        const pts = [];
        pts.push([bList[0].left, bList[0].top]);
        pts.push([bList[0].right, bList[0].top]);
        for (let i = 0; i < bList.length - 1; i++) {
          pts.push([bList[i].right, bList[i].bottom]);
          pts.push([bList[i + 1].right, bList[i + 1].top]);
        }
        const last = bList[bList.length - 1];
        pts.push([last.right, last.bottom]);
        pts.push([last.left, last.bottom]);
        for (let i = bList.length - 1; i > 0; i--) {
          pts.push([bList[i].left, bList[i].top]);
          pts.push([bList[i - 1].left, bList[i - 1].bottom]);
        }

        const clean = [];
        for (const p of pts) {
          const prev = clean[clean.length - 1];
          if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.8) clean.push(p);
        }
        if (clean.length < 3) return '';

        const n = clean.length;
        const rad = 6;
        const parts = [];
        for (let i = 0; i < n; i++) {
          const p0 = clean[(i - 1 + n) % n];
          const p1 = clean[i];
          const p2 = clean[(i + 1) % n];
          const d1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
          const d2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
          const r = Math.min(rad, d1 * 0.45, d2 * 0.45);
          const ax = p1[0] - ((p1[0] - p0[0]) / (d1 || 1)) * r;
          const ay = p1[1] - ((p1[1] - p0[1]) / (d1 || 1)) * r;
          const bx = p1[0] + ((p2[0] - p1[0]) / (d2 || 1)) * r;
          const by = p1[1] + ((p2[1] - p1[1]) / (d2 || 1)) * r;
          parts.push((i === 0 ? `M ${ax.toFixed(1)},${ay.toFixed(1)}` : `L ${ax.toFixed(1)},${ay.toFixed(1)}`) + ` Q ${p1[0].toFixed(1)},${p1[1].toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)}`);
        }
        return parts.join(' ') + ' Z';
      };

      return groups.map(traceRoundedPolygon).filter(Boolean).join(' ');
    }

  flashSpan(spanId) {
        const s = this.surface;
        if (!s || !s.doc || !this.layer || !spanId) return;
        const spanEl = s.doc.querySelector(`.ls-span[data-span="${spanId}"]`);
        if (!spanEl) return;
        const words = [...spanEl.querySelectorAll('.ls-w[data-wk]')];
        const hullD = this._buildHullPath(words.length ? words : [spanEl]);
        if (!hullD) return;

        const fadeMs = Math.max(900, Math.min(2600, (s._appearance?.fadeMs || 650) * 2.2));
        const pulse = this._el('path', {
          d: hullD,
          fill: 'rgba(250,204,21,0.20)',
          stroke: '#00f2fe',
          'stroke-width': 2.4,
          'stroke-linejoin': 'round',
          filter: `url(#${this._clipId}-glow)`,
          opacity: 0.96
        });
        pulse.style.transition = `opacity ${fadeMs}ms cubic-bezier(0.22, 1, 0.36, 1), stroke ${Math.round(fadeMs * 0.6)}ms ease-out`;
        this.layer.appendChild(pulse);
        requestAnimationFrame(() => {
          pulse.setAttribute('stroke', '#facc15');
          pulse.style.opacity = '0';
        });
        setTimeout(() => {
          if (pulse.parentNode) pulse.remove();
        }, fadeMs + 80);
      }

  _syncFlyoverHud(rootR, anchorRect, isEditMode, text, label) {
      if (!this.flyoverLayer) return false;
      const s = this.surface;
      const hudMode = typeof s.getHudMode === 'function' ? s.getHudMode() : 'svg-flyover';
      const active = hudMode === 'svg-flyover' && Boolean(isEditMode);

      const now = performance.now();
      const dt = this._flyLastTs ? Math.min(0.05, Math.max(0.004, (now - this._flyLastTs) / 1000)) : 0.016;
      this._flyLastTs = now;

      if (!active) {
        this.flyCardGroup.style.pointerEvents = 'none';
        this.flyCardBg.style.pointerEvents = 'none';
        this.flyFo.style.pointerEvents = 'none';
        if (this._suppressCloseGlideUntil && now < this._suppressCloseGlideUntil) {
          this._flyOpacity = 0;
          this._cur.fly = null;
          this._curRib = null;
          this._ribOpacity = 0;
          this._flyLastTs = 0;
          this._flyTextCacheKey = '';
          this.flyoverLayer.setAttribute('opacity', '0');
          if (this.flyRibGroup) this.flyRibGroup.setAttribute('opacity', '0');
          this.flyoverLayer.style.display = 'none';
          return false;
        }
        if (this._flyOpacity > 0.015 && this._cur.fly) {
          this._flyOpacity *= Math.exp(-32 * dt);
          if (this._lastAnchorCenter) {
            const c = this._cur.fly;
            const kRetreat = 1 - Math.exp(-14 * dt);
            c.y += (this._lastAnchorCenter.y - (c.y + c.h / 2)) * kRetreat * 0.14;
            this.flyCardGroup.setAttribute('transform', `translate(${c.x.toFixed(1)}, ${c.y.toFixed(1)})`);
          }
          this.flyoverLayer.setAttribute('opacity', this._flyOpacity.toFixed(3));
          return true;
        }
        this._flyOpacity = 0;
        this._cur.fly = null;
        this._curRib = null;
        this._ribOpacity = 0;
        this._flyLastTs = 0;
        this._flyTextCacheKey = '';
        this.flyoverLayer.setAttribute('opacity', '0');
        if (this.flyRibGroup) this.flyRibGroup.setAttribute('opacity', '0');
        this.flyoverLayer.style.display = 'none';
        return false;
      }

      this._suppressCloseGlideUntil = 0;

      const safeAnchor = anchorRect || {
        x: rootR.left + Math.min(180, rootR.width * 0.25),
        y: rootR.top + Math.min(40, rootR.height * 0.35),
        w: 36,
        h: 22
      };

      const isFirstFrame = !this._cur.fly;
      this.flyoverLayer.style.display = 'block';
      if (isFirstFrame) this._flyOpacity = Math.max(this._flyOpacity, 0.55);
      const kOp = 1 - Math.exp(-40 * dt);
      this._flyOpacity = Math.min(1, this._flyOpacity + (1 - this._flyOpacity) * kOp);
      if (1 - this._flyOpacity < 0.008) this._flyOpacity = 1;
      this.flyoverLayer.setAttribute('opacity', this._flyOpacity.toFixed(3));
      this.flyCardGroup.style.pointerEvents = 'auto';
      this.flyCardBg.style.pointerEvents = 'auto';
      this.flyFo.style.pointerEvents = 'auto';

      const shownText = String(text || '').trim();
      if (shownText && !this._flyHintSeen) {
        this._flyHintSeen = true;
        try { localStorage.setItem('dictation_flyover_hint_seen_v1', '1'); } catch (e) {}
      }

      const displayStr = shownText || (this._flyHintSeen ? '…' : 'Speak or type · say "done"');
      const cacheKey = `${displayStr}|${shownText ? 1 : 0}|${this._flyOffset.custom ? 1 : 0}|${window.innerWidth}`;

      if (this._flyTextCacheKey !== cacheKey || !this._flyMeasured) {
        this._flyTextCacheKey = cacheKey;
        const accent = '#f59e0b';
        this.flyCancelBtn.style.display = 'inline-block';
        if (this.flyApplyBtn) this.flyApplyBtn.style.display = shownText ? 'inline-block' : 'none';
        if (this.flyKeepBtn) this.flyKeepBtn.style.display = shownText ? 'inline-block' : 'none';
        if (this.flyResetBtn) this.flyResetBtn.style.display = this._flyOffset.custom ? 'inline-block' : 'none';
        this.flyTextEl.textContent = displayStr;
        this.flyTextEl.style.color = shownText ? '#fef08a' : '#94a3b8';
        this.flyTextEl.style.fontSize = shownText ? '15.5px' : '12.5px';
        this.flyTextEl.style.fontStyle = shownText ? 'normal' : 'italic';
        this.flyTextEl.style.fontWeight = shownText ? '600' : '500';
        this.flyCardBg.setAttribute('stroke', accent);
        this.flyEdgeA.setAttribute('stroke', accent);
        this.flyEdgeB.setAttribute('stroke', accent);
        this.ribStopA.setAttribute('stop-color', accent);

        const btnPad = (shownText ? 142 : 76) + (this._flyOffset.custom ? 26 : 0);
        const minW = shownText ? 190 : (this._flyHintSeen ? 116 : 225);
        const cardW = Math.min(420, Math.max(minW, Math.min(window.innerWidth - 24, (displayStr.length * 8.6) + btnPad)));
        const estLines = Math.max(1, Math.ceil((displayStr.length * 8.6) / Math.max(80, cardW - btnPad)));
        const estH = 18 + estLines * 22;
        this.flyFo.setAttribute('width', cardW.toFixed(1));
        const measuredTextH = this.flyTextEl.scrollHeight || 0;
        const cardH = Math.min(168, Math.max(40, measuredTextH > 0 ? (measuredTextH + 16) : estH));
        this._flyMeasured = { w: cardW, h: cardH };
      }

      const cardW = this._flyMeasured.w;
      const cardH = this._flyMeasured.h;

      const pad = 12;
      const axCenter = safeAnchor.x + safeAnchor.w / 2;
      const ayCenter = safeAnchor.y + safeAnchor.h / 2;
      this._lastAnchorCenter = { x: axCenter, y: ayCenter };
      this._lastAnchorRect = safeAnchor;

      const spaceAbove = safeAnchor.y - pad;
      const spaceBelow = window.innerHeight - (safeAnchor.y + safeAnchor.h) - pad;

      let rawX, rawY;
      if (this._flyDragging) {
        rawX = axCenter + this._flyOffset.dx - cardW / 2;
        rawY = ayCenter + this._flyOffset.dy - cardH / 2;
      } else if (!this._flyOffset.custom) {
        const wantAbove = spaceAbove >= cardH + 22 || spaceAbove > spaceBelow;
        const gap = 20;
        rawX = axCenter - cardW / 2;
        rawY = wantAbove ? (safeAnchor.y - gap - cardH) : (safeAnchor.y + safeAnchor.h + gap);
      } else {
        let side = this._flyOffset.relSide;
        let gap = typeof this._flyOffset.edgeGap === 'number' ? this._flyOffset.edgeGap : null;
        if (!side) {
          if (Math.abs(this._flyOffset.dy) >= Math.abs(this._flyOffset.dx) * 0.55) {
            side = this._flyOffset.dy >= 0 ? 'below' : 'above';
            gap = Math.max(10, Math.abs(this._flyOffset.dy) - 32);
          } else {
            side = this._flyOffset.dx >= 0 ? 'right' : 'left';
            gap = Math.max(10, Math.abs(this._flyOffset.dx) - 96);
          }
        }
        gap = Math.max(10, gap ?? 20);
        if (side === 'below') {
          rawX = axCenter + this._flyOffset.dx - cardW / 2;
          if (spaceBelow < cardH + 12 && spaceAbove >= cardH + 16) {
            rawY = safeAnchor.y - Math.min(gap, 28) - cardH;
          } else {
            rawY = safeAnchor.y + safeAnchor.h + gap;
          }
        } else if (side === 'above') {
          rawX = axCenter + this._flyOffset.dx - cardW / 2;
          if (spaceAbove < cardH + 12 && spaceBelow >= cardH + 16) {
            rawY = safeAnchor.y + safeAnchor.h + Math.min(gap, 28);
          } else {
            rawY = safeAnchor.y - gap - cardH;
          }
        } else if (side === 'right') {
          rawX = safeAnchor.x + safeAnchor.w + gap;
          rawY = ayCenter + this._flyOffset.dy - cardH / 2;
        } else {
          rawX = safeAnchor.x - gap - cardW;
          rawY = ayCenter + this._flyOffset.dy - cardH / 2;
        }
      }

      const prefX = Math.max(pad, Math.min(window.innerWidth - cardW - pad, rawX));
      const prefY = Math.max(pad, Math.min(window.innerHeight - cardH - pad, rawY));
      this._lastActualDy = (prefY + cardH / 2) - ayCenter;

      if (!this._cur.fly) {
        const dxSeed = (prefX + cardW / 2) - axCenter;
        const dySeed = (prefY + cardH / 2) - ayCenter;
        const distSeed = Math.hypot(dxSeed, dySeed) || 1;
        const pull = Math.min(5, distSeed * 0.14);
        this._cur.fly = {
          x: prefX - (dxSeed / distSeed) * pull,
          y: prefY - (dySeed / distSeed) * pull,
          w: cardW,
          h: cardH
        };
      }

      const kPos = 1 - Math.exp(-(this._flyDragging ? 46 : 36) * dt);
      const state = this._lerpRect('fly', { x: prefX, y: prefY, w: cardW, h: cardH }, kPos);
      const c = state.rect;
      this.flyCardBg.setAttribute('width', c.w.toFixed(1));
      this.flyCardBg.setAttribute('height', c.h.toFixed(1));
      this.flyFo.setAttribute('width', c.w.toFixed(1));
      this.flyFo.setAttribute('height', c.h.toFixed(1));
      this.flyCardGroup.setAttribute('transform', `translate(${c.x.toFixed(1)}, ${c.y.toFixed(1)})`);

      const cxCenter = c.x + c.w / 2;
      const cyCenter = c.y + c.h / 2;
      const vecX = cxCenter - axCenter;
      const vecY = cyCenter - ayCenter;

      if (this._ribAxis === 'v' && Math.abs(vecX) > Math.abs(vecY) * 1.95) this._ribAxis = 'h';
      else if (this._ribAxis === 'h' && Math.abs(vecY) > Math.abs(vecX) * 0.65) this._ribAxis = 'v';

      let targetRib;
      if (this._ribAxis === 'v') {
        const cardIsAbove = cyCenter < ayCenter;
        const aL = safeAnchor.x + 2;
        const aR = safeAnchor.x + Math.max(8, safeAnchor.w - 2);
        const aY = cardIsAbove ? safeAnchor.y : (safeAnchor.y + safeAnchor.h);
        const cL = c.x + 14;
        const cR = c.x + c.w - 14;
        const cY = cardIsAbove ? (c.y + c.h) : c.y;
        const midY = (aY + cY) * 0.5;
        targetRib = [aL, aY, aR, aY, cL, cY, cR, cY, aL, midY, cL, midY, aR, midY, cR, midY];
      } else {
        const cardIsLeft = cxCenter < axCenter;
        const aX = cardIsLeft ? safeAnchor.x : (safeAnchor.x + safeAnchor.w);
        const aT = safeAnchor.y + 2;
        const aB = safeAnchor.y + Math.max(10, safeAnchor.h - 2);
        const cX = cardIsLeft ? (c.x + c.w) : c.x;
        const cT = c.y + 10;
        const cB = c.y + c.h - 10;
        const midX = (aX + cX) * 0.5;
        targetRib = [aX, aT, aX, aB, cX, cT, cX, cB, midX, aT, midX, cT, midX, aB, midX, cB];
      }

      const gapX = Math.max(0, c.x - (safeAnchor.x + safeAnchor.w), safeAnchor.x - (c.x + c.w));
      const gapY = Math.max(0, c.y - (safeAnchor.y + safeAnchor.h), safeAnchor.y - (c.y + c.h));
      const sep = Math.max(gapX, gapY);
      const targetRibOp = sep <= 3 ? 0 : Math.min(1, (sep - 3) / 14);
      const kRibOp = 1 - Math.exp(-36 * dt);
      this._ribOpacity += (targetRibOp - this._ribOpacity) * kRibOp;
      let ribOpMoving = Math.abs(targetRibOp - this._ribOpacity) > 0.012;
      if (!ribOpMoving) this._ribOpacity = targetRibOp;
      if (this.flyRibGroup) this.flyRibGroup.setAttribute('opacity', this._ribOpacity.toFixed(3));

      let ribMoving = false;
      if (!this._curRib || this._ribOpacity < 0.02) {
        this._curRib = targetRib.slice();
      } else {
        const kRib = 1 - Math.exp(-(this._flyDragging ? 44 : 34) * dt);
        let maxDiff = 0;
        for (let i = 0; i < 16; i++) {
          const diff = targetRib[i] - this._curRib[i];
          if (Math.abs(diff) > maxDiff) maxDiff = Math.abs(diff);
          this._curRib[i] += diff * kRib;
        }
        if (maxDiff > 0.35) ribMoving = true;
        else this._curRib = targetRib.slice();
      }

      const r = this._curRib;
      const f = (n) => n.toFixed(1);
      const leftPath = `M ${f(r[0])},${f(r[1])} C ${f(r[8])},${f(r[9])} ${f(r[10])},${f(r[11])} ${f(r[4])},${f(r[5])}`;
      const rightPath = `M ${f(r[2])},${f(r[3])} C ${f(r[12])},${f(r[13])} ${f(r[14])},${f(r[15])} ${f(r[6])},${f(r[7])}`;
      const ribPath = `${leftPath} L ${f(r[6])},${f(r[7])} C ${f(r[14])},${f(r[15])} ${f(r[12])},${f(r[13])} ${f(r[2])},${f(r[3])} Z`;

      this.flyEdgeA.setAttribute('d', leftPath);
      this.flyEdgeB.setAttribute('d', rightPath);
      this.flyRibbon.setAttribute('d', ribPath);
      return state.moving || ribMoving || ribOpMoving || this._flyOpacity < 0.995;
    }
  _loadFlyOffset() {
      try {
        const raw = localStorage.getItem('dictation_flyover_offset_v1');
        if (raw) {
          const p = JSON.parse(raw);
          if (typeof p?.dx === 'number' && typeof p?.dy === 'number') {
            return { dx: p.dx, dy: p.dy, custom: Boolean(p.custom) };
          }
        }
      } catch (e) {}
      return { dx: 0, dy: -74, custom: false };
    }

  _saveFlyOffset() {
      try {
        localStorage.setItem('dictation_flyover_offset_v1', JSON.stringify(this._flyOffset));
      } catch (e) {}
    }

  _attachFlyoverDrag() {
      if (!this.flyCardGroup) return;
      const onDown = (e) => {
        if (e.button !== 0 || e.target?.closest?.('button')) return;
        e.preventDefault();
        e.stopPropagation();
        const ac = this._lastAnchorCenter || { x: e.clientX, y: e.clientY };
        const fc = this._cur.fly
          ? { x: this._cur.fly.x + this._cur.fly.w / 2, y: this._cur.fly.y + this._cur.fly.h / 2 }
          : { x: ac.x + this._flyOffset.dx, y: ac.y + (this._lastActualDy ?? this._flyOffset.dy) };
        this._flyDragging = {
          startX: e.clientX,
          startY: e.clientY,
          origDx: fc.x - ac.x,
          origDy: fc.y - ac.y,
          moved: false
        };
        this.flyCardBg.style.cursor = 'grabbing';
        this.flyFoBody.style.cursor = 'grabbing';
        this.flyCardBg.setAttribute('stroke-width', '2.1');
        if (this.flyGripEl) this.flyGripEl.style.opacity = '0.9';
        window.addEventListener('pointercancel', onUp, { once: true });
        window.addEventListener('blur', onUp, { once: true });
      };
      const onMove = (e) => {
        if (!this._flyDragging) return;
        const deltaX = e.clientX - this._flyDragging.startX;
        const deltaY = e.clientY - this._flyDragging.startY;
        if (!this._flyDragging.moved && Math.hypot(deltaX, deltaY) < 4) return;
        this._flyDragging.moved = true;
        const dx = this._flyDragging.origDx + deltaX;
        const dy = this._flyDragging.origDy + deltaY;
        this._flyOffset = { dx: Math.round(dx), dy: Math.round(dy), custom: true };
        if (this.flyResetBtn) this.flyResetBtn.style.display = 'inline-block';
        this.scheduleSync();
      };
      const onUp = () => {
        if (!this._flyDragging) return;
        const didMove = this._flyDragging.moved;
        this._flyDragging = null;
        window.removeEventListener('pointercancel', onUp);
        window.removeEventListener('blur', onUp);
        this.flyCardBg.style.cursor = 'grab';
        this.flyFoBody.style.cursor = 'grab';
        this.flyCardBg.setAttribute('stroke-width', '1.65');
        if (this.flyGripEl) this.flyGripEl.style.opacity = '0.45';
        if (didMove) {
          if (this._cur.fly && this._lastAnchorCenter) {
            const c = this._cur.fly;
            const a = this._lastAnchorRect || { x: this._lastAnchorCenter.x - 16, y: this._lastAnchorCenter.y - 11, w: 32, h: 22 };
            const fcX = c.x + c.w / 2;
            const fcY = c.y + c.h / 2;
            const dx = Math.round(fcX - this._lastAnchorCenter.x);
            const dy = Math.round(fcY - this._lastAnchorCenter.y);
            let relSide = 'above';
            let edgeGap = 24;
            if (Math.abs(dy) >= Math.abs(dx) * 0.55) {
              if (dy >= 0) {
                relSide = 'below';
                edgeGap = Math.max(10, Math.round(c.y - (a.y + a.h)));
              } else {
                relSide = 'above';
                edgeGap = Math.max(10, Math.round(a.y - (c.y + c.h)));
              }
            } else {
              if (dx >= 0) {
                relSide = 'right';
                edgeGap = Math.max(10, Math.round(c.x - (a.x + a.w)));
              } else {
                relSide = 'left';
                edgeGap = Math.max(10, Math.round(a.x - (c.x + c.w)));
              }
            }
            this._flyOffset = { dx, dy, relSide, edgeGap, custom: true };
          }
          this._saveFlyOffset();
          this.scheduleSync();
        }
      };
      this.flyCardGroup.addEventListener('pointerdown', onDown);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      this._onFlyMove = onMove;
      this._onFlyUp = onUp;
    }
}

globalThis.LatticeOverlaySvg = LatticeOverlaySvg;
if (typeof module !== 'undefined' && module.exports) module.exports = LatticeOverlaySvg;