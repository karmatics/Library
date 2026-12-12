/**
 * LunoSvgLab: Lazy-loaded generalized 2D SVG Tracing & Live Iteration Studio inside Luno.
 * Mirrors Library/LunoGlbLab.js: zero startup overhead, opens in a floating/maximizable
 * UITools dialog, supports drag/drop & Ctrl+V reference images, live zero-refresh
 * declarative patching from the LLM, Shift+Drag crop views, pixel eyedropper, diff blend,
 * and 1-click PNG / Side-by-Side / standalone SVG exports.
 */
class LunoSvgLab {
  static _activeInstance = null;
  static _cssInjected = false;

  static _resolveUrl(relPath) {
    const clean = String(relPath || '').replace(/^\/+/, '');
    if (typeof ThreeJSLoader !== 'undefined' && typeof ThreeJSLoader.resolveAppUrl === 'function') {
      return ThreeJSLoader.resolveAppUrl(clean);
    }
    const host = (typeof window !== 'undefined' && window.location && window.location.hostname) || '';
    if (host.endsWith('.github.io')) {
      return `https://${host.split('.')[0]}.github.io/${clean}`;
    }
    return '/' + clean;
  }

  static _loadScript(url) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.onload = () => resolve(url);
      s.onerror = () => reject(new Error('Failed to load ' + url));
      document.head.appendChild(s);
    });
  }

  static async ensureDependencies() {
    if (typeof DomBasics !== 'undefined' && typeof DomBasics.run === 'function') {
      DomBasics.run();
    }
    if (typeof globalThis.SvgLabModel === 'undefined') {
      const primary = LunoSvgLab._resolveUrl('Library/SvgLabModel.js');
      try {
        await LunoSvgLab._loadScript(primary);
      } catch (err) {
        const fallback = 'https://karmatics.github.io/Library/SvgLabModel.js';
        if (primary !== fallback) await LunoSvgLab._loadScript(fallback);
        else throw err;
      }
    }
    return typeof globalThis.SvgLabModel !== 'undefined';
  }

  static _injectStyles() {
    if (LunoSvgLab._cssInjected) return;
    LunoSvgLab._cssInjected = true;
    const css = `
      .lsl-root {
        display: flex; flex-direction: column; width: 100%; height: 100%;
        background: #0b0f17; color: #e2e8f0; font-family: system-ui, -apple-system, sans-serif;
        overflow: hidden; box-sizing: border-box;
      }
      .lsl-bar {
        display: flex; flex-wrap: wrap; align-items: center; gap: 5px;
        padding: 6px 8px; background: #141a24; border-bottom: 1px solid #243044; flex-shrink: 0;
      }
      .lsl-bar.sub { background: #10151f; padding: 5px 8px; }
      .lsl-grp {
        display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px;
        padding: 2px 6px; background: #0b0f17; border: 1px solid #222d3f; border-radius: 6px;
      }
      .lsl-lbl {
        font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em;
        color: #94a3b8; margin-right: 2px; font-family: ui-monospace, monospace;
      }
      .lsl-btn {
        appearance: none; border: 1px solid #334155; background: #1e293b; color: #e2e8f0;
        font-size: 11px; font-weight: 600; padding: 4px 8px; border-radius: 5px;
        cursor: pointer; white-space: nowrap; font-family: ui-monospace, monospace;
        transition: background 0.12s, border-color 0.12s;
      }
      .lsl-btn:hover { background: #2c3c55; border-color: #475569; }
      .lsl-btn.active { background: #0284c7; border-color: #38bdf8; color: #fff; }
      .lsl-btn.primary { background: #0f766e; border-color: #14b8a6; color: #fff; }
      .lsl-btn.primary:hover { background: #0d9488; }
      .lsl-btn.secondary { background: #1d4ed8; border-color: #3b82f6; color: #fff; }
      .lsl-btn.secondary:hover { background: #2563eb; }
      .lsl-btn.danger { background: #451a1a; border-color: #ef4444; color: #fca5a5; }
      .lsl-chk {
        display: inline-flex; align-items: center; gap: 4px; font-size: 11px;
        color: #cbd5e1; cursor: pointer; user-select: none; padding: 2px 4px;
        font-family: ui-monospace, monospace;
      }
      .lsl-chk input { accent-color: #38bdf8; cursor: pointer; margin: 0; }
      .lsl-slider {
        display: inline-flex; align-items: center; gap: 4px; font-size: 11px;
        color: #cbd5e1; font-family: ui-monospace, monospace;
      }
      .lsl-slider input[type="range"] { width: 66px; accent-color: #38bdf8; }
      .lsl-main {
        flex: 1; min-height: 0; display: flex; overflow: hidden; position: relative;
      }
      .lsl-stage-col {
        flex: 1; min-width: 0; display: flex; flex-direction: column; padding: 8px; gap: 6px; overflow: hidden;
      }
      .lsl-hud {
        display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
        padding: 5px 9px; background: #141a24; border: 1px solid #243044; border-radius: 6px;
        font-family: ui-monospace, monospace; font-size: 11px; flex-shrink: 0;
      }
      .lsl-hud-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
      .lsl-swatch {
        display: inline-block; width: 12px; height: 12px; border-radius: 3px;
        border: 1px solid rgba(255,255,255,0.45); vertical-align: middle; margin-right: 4px;
      }
      .lsl-stage-frame {
        position: relative; flex: 1; min-height: 0; width: 100%;
        background: #070a10; border: 1px solid #2a364c; border-radius: 8px;
        display: flex; align-items: center; justify-content: center; overflow: hidden;
      }
      .lsl-stage-frame.pulse {
        border-color: #38bdf8; box-shadow: 0 0 18px rgba(56, 189, 248, 0.45);
      }
      .lsl-stage-inner {
        position: relative; max-width: 100%; max-height: 100%;
        cursor: crosshair; user-select: none; display: flex; align-items: center; justify-content: center;
      }
      .lsl-stage-inner svg { display: block; width: 100%; height: 100%; }
      .lsl-drop {
        position: absolute; inset: 14px; border: 2px dashed #38bdf8; border-radius: 8px;
        background: rgba(11, 15, 23, 0.88); display: flex; flex-direction: column;
        align-items: center; justify-content: center; gap: 8px; text-align: center;
        padding: 16px; z-index: 12;
      }
      .lsl-drop.hidden { display: none; }
      .lsl-sidebar {
        width: 220px; flex-shrink: 0; background: #111621; border-left: 1px solid #243044;
        display: flex; flex-direction: column; overflow: hidden; font-family: ui-monospace, monospace;
      }
      .lsl-sidebar.hidden { display: none; }
      .lsl-sb-head {
        padding: 7px 9px; font-size: 11px; font-weight: 700; color: #38bdf8;
        border-bottom: 1px solid #243044; display: flex; justify-content: space-between; align-items: center;
      }
      .lsl-sb-list {
        flex: 1; overflow-y: auto; padding: 6px; display: flex; flex-direction: column; gap: 5px;
      }
      .lsl-layer-row {
        background: #0b0f17; border: 1px solid #222d3f; border-radius: 5px; padding: 5px 7px;
        display: flex; flex-direction: column; gap: 3px; font-size: 11px;
      }
      .lsl-layer-top { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
      .lsl-layer-ids { font-size: 10px; color: #94a3b8; word-break: break-all; line-height: 1.35; }
      .lsl-pill {
        font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px;
        background: #1e293b; color: #38bdf8; border: 1px solid #334155; font-family: ui-monospace, monospace;
      }
      .lsl-status-bar {
        padding: 4px 9px; background: #0d121c; border-top: 1px solid #1e293b;
        font-family: ui-monospace, monospace; font-size: 11px; color: #94a3b8;
        display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-shrink: 0;
      }
    `;
    if (typeof globalThis.applyCss === 'function') {
      globalThis.applyCss(css, 'LunoSvgLab');
    } else if (typeof document !== 'undefined') {
      let el = document.getElementById('cssId_LunoSvgLab');
      if (!el) {
        el = document.createElement('style');
        el.id = 'cssId_LunoSvgLab';
        document.head.appendChild(el);
      }
      el.textContent = css;
    }
  }

  static async open(opts = {}) {
    await LunoSvgLab.ensureDependencies();
    LunoSvgLab._injectStyles();

    if (LunoSvgLab._activeInstance && LunoSvgLab._activeInstance.dialog?.element?.isConnected) {
      const inst = LunoSvgLab._activeInstance;
      inst.dialog.bringToFront?.();
      if (opts.patch) inst.patch(opts.patch);
      if (opts.svg) inst.importSvg(opts.svg);
      if (opts.viewId) inst.setView(opts.viewId);
      return inst;
    }

    const lab = new LunoSvgLab(opts);
    await lab.mountDialog(opts);
    LunoSvgLab._activeInstance = lab;
    globalThis.activeSvgLab = lab;
    return lab;
  }

  constructor(opts = {}) {
      this.model = new globalThis.SvgLabModel(opts.initialDoc || {});
      this.state = {
        viewId: 'full',
        showRef: true,
        dimRef: 42,
        showArt: true,
        showGuides: false,
        showGrid: true,
        outlineOnly: true,
        diffMode: false,
        diffAlgo: 'rgb-boost',
        sideBySide: false,
        quadMode: false,
        artOpacity: 100,
        showLayers: false
      };
      this.refImage = null;
      this.refDataUrl = null;
      this.refSamplerCanvas = null;
      this.refSamplerCtx = null;
      this.lastPicked = null;
      this.dialog = null;
      this._cropDrag = null;
      this._suppressNextClick = false;
      this._onPasteBound = null;
      this._onWindowMouseUpBound = null;
      this._saveTimer = null;
      this._diffRenderSeq = 0;

      // Lazy Vectorizer integration state
      this._vecClient = null;
      this._vecRefDirty = true;
      this._vecPreset = 'flat';
      this._vecOptions = {
        preset: 'flat',
        scale: 2,
        detail: 0.65,
        merge: { minArea: 8 }
      };
      this._vecTimer = null;
      this._vecUndoRecorded = false;
      this._traceBarOpen = false;
      this._vecChannel = null;

      this.model.subscribe(() => {
        if (!this.model.doc.views[this.state.viewId]) {
          this.state.viewId = 'full';
        }
        this._renderViewButtons();
        this._renderLayersPanel();
        this._renderStage();
        this._schedulePersistDoc();
      });
    }
  _mk(tag, attrs, ...children) {
    if (typeof globalThis.makeElement === 'function') {
      return globalThis.makeElement(tag, attrs, ...children);
    }
    const el = document.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'className') el.className = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (v !== undefined && v !== null) el[k] = v;
      }
    }
    children.flat().forEach((c) => {
      if (c === null || c === undefined) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }

  async mountDialog(opts = {}) {
    this.rootEl = this._buildUI();

    const w = Math.min(1040, Math.max(620, window.innerWidth - 60));
    const h = Math.min(760, Math.max(480, window.innerHeight - 80));

    this.dialog = UITools.makeDialog({
      title: '🎨 Luno SVG Lab — Live Tracer & Studio',
      stateId: 'luno_svg_lab_window',
      width: `${w}px`,
      height: `${h}px`,
      position: [Math.max(16, Math.round((window.innerWidth - w) / 2)), 44],
      noPadding: true,
      contentElement: this.rootEl,
      onResize: () => this._fitStageInner(),
      onClose: () => this.destroy()
    });

    this._bindEvents();
    await this._restoreFromIdb();

    if (opts.patch) this.patch(opts.patch);
    if (opts.svg) this.importSvg(opts.svg);
    if (opts.viewId) this.setView(opts.viewId);

    this._renderViewButtons();
    this._renderLayersPanel();
    this._renderStage();
    setTimeout(() => this._fitStageInner(), 40);
  }

  _buildUI() {
      const mk = (...a) => this._mk(...a);
      const root = mk('div', { className: 'lsl-root' });

      // Top bar: stage pill + Focus Capture / WYSIWYG copy + project I/O + analysis/edit actions
      const topBar = mk('div', { className: 'lsl-bar' });
      this.stagePill = mk('span', { className: 'lsl-pill' }, this.model.doc.stage.stageLabel);

      const copyGrp = mk('div', { className: 'lsl-grp' },
        mk('button', {
          className: 'lsl-btn secondary',
          style: { background: '#0369a1', borderColor: '#38bdf8', color: '#fff' },
          title: '1-Click Dual Export: Copies 2×2 Diagnostic Quad PNG to Clipboard AND stages Scoped Focus JSON (bounds, colors, hotspots & overlapping SVG shapes) to Luno Outbox',
          onclick: () => this.captureFocus(this.state.viewId)
        }, '🎯 Focus Capture'),
        mk('button', {
          className: 'lsl-btn primary',
          title: 'Copy EXACTLY what you see on screen right now (Normal, Outline, Diff, Side-by-Side, or 2×2 Quad) as PNG to clipboard',
          onclick: () => this.copyCapture(this.state.viewId)
        }, '📋 Copy Image'),
        mk('button', {
          className: 'lsl-btn',
          title: 'Copy clean standalone SVG code to clipboard',
          onclick: () => this.copySvgMarkup()
        }, '📋 Copy SVG'),
        mk('button', {
          className: 'lsl-btn',
          title: 'Stage JSON text digest for active view into Luno Outbox (no clipboard overwrite)',
          onclick: () => this.stageDigestToOutbox()
        }, '📤 Info → Outbox')
      );

      this.fileInput = mk('input', {
        type: 'file',
        accept: 'image/*,.svg,.json',
        style: { display: 'none' },
        onchange: (e) => {
          const f = e.target.files && e.target.files[0];
          if (f) this._handleDroppedFile(f);
          e.target.value = '';
        }
      });

      const ioGrp = mk('div', { className: 'lsl-grp' },
        this.fileInput,
        mk('button', { className: 'lsl-btn', title: 'Load reference image or local .svg/.json file', onclick: () => this.fileInput.click() }, '🖼️ Ref/File'),
        mk('button', { className: 'lsl-btn', title: 'Paste image from clipboard (or Ctrl+V)', onclick: () => this._pasteFromClipboard() }, '📥 Paste'),
        mk('button', {
          className: 'lsl-btn',
          title: 'Open an .svg or .svglab.json file from the active Luno Target project',
          onclick: () => this._promptOpenProjectFile()
        }, '📂 Open'),
        mk('button', {
          className: 'lsl-btn primary',
          title: 'Save clean .svg (or .svglab.json) directly into the active Luno Target project',
          onclick: () => this._promptSaveProjectFile()
        }, '💾 Save'),
        mk('button', {
          className: 'lsl-btn',
          title: 'Start a brand-new SVG (clears art, views & reference image)',
          onclick: () => this.newProject()
        }, '✨ New')
      );

      this.autoTraceBtn = mk('button', {
        className: 'lsl-btn',
        style: { background: '#5b21b6', borderColor: '#a78bfa', color: '#fff' },
        title: 'Run built-in pure-JS Vectorizer directly on the reference image with live Detail slider',
        onclick: () => this._toggleAutoTraceBar()
      }, '⚡ Auto-Trace');

      const toolGrp = mk('div', { className: 'lsl-grp' },
        this.autoTraceBtn,
        mk('button', {
          className: 'lsl-btn',
          title: 'Auto-detect subject bounding box, background color & dominant palette',
          onclick: () => {
            const info = this.analyzeReference({ createView: true });
            if (!info.ok) {
              this._setStatus(info.error, '#f87171');
              return;
            }
            if (info.autoViewId) this.setView(info.autoViewId);
            this._setStatus(
              `Subject bbox [${info.bounds.x},${info.bounds.y} ${info.bounds.w}×${info.bounds.h}] • bg ${info.bgHex} • ${info.dominantColors.length} colors`,
              '#34d399'
            );
          }
        }, '🎯 Auto-Crop'),
        mk('button', {
          className: 'lsl-btn',
          title: 'Compute pixel match score & mismatch hotspots between SVG and Reference',
          onclick: async () => {
            this._setStatus('Computing SVG vs Ref match score...', '#38bdf8');
            const res = await this.computeMismatch(this.state.viewId);
            if (!res.ok) {
              this._setStatus(res.error, '#f87171');
              return;
            }
            const top = res.hotspots && res.hotspots[0];
            const hotTxt = top ? ` • Worst cell [${top.x},${top.y} ${top.w}×${top.h}] (${top.mismatchPct}% off)` : '';
            this._setStatus(`Match: ${res.matchPct}% (Δ${res.meanDelta})${hotTxt}`, res.matchPct >= 90 ? '#34d399' : '#fbbf24');
          }
        }, '📊 Score'),
        mk('button', { className: 'lsl-btn', title: 'Undo last SVG patch', onclick: () => this.undo() }, '↩'),
        mk('button', { className: 'lsl-btn', title: 'Redo SVG patch', onclick: () => this.redo() }, '↪'),
        mk('button', {
          className: 'lsl-btn',
          title: 'Toggle Layers & Elements inspector',
          onclick: () => {
            this.state.showLayers = !this.state.showLayers;
            this.sidebarEl.classList.toggle('hidden', !this.state.showLayers);
            this._fitStageInner();
          }
        }, '📚 Layers'),
        mk('button', {
          className: 'lsl-btn danger',
          title: 'Clear SVG layers only (keeps reference image loaded)',
          onclick: () => {
            if (confirm('Clear all SVG layers & shapes? (Reference image will stay loaded)')) {
              this.model.applyPatch({
                label: 'Clear Art',
                layers: [],
                layerOrder: [],
                deleteIds: this.model.doc.layers.map(l => l.id)
              });
              this._setStatus('Cleared all SVG layers.');
            }
          }
        }, '🗑️')
      );

      topBar.append(this.stagePill, copyGrp, ioGrp, toolGrp);

      // Second bar: dynamic views + layer/viewing modes + diff algo + dim/opacity sliders
      const subBar = mk('div', { className: 'lsl-bar sub' });

      this.viewButtonsWrap = mk('div', { className: 'lsl-grp' });
      subBar.appendChild(this.viewButtonsWrap);

      const toggleGrp = mk('div', { className: 'lsl-grp' });
      this._toggleInputs = {};
      const syncExclusiveModes = (activeKey) => {
        const exclusives = ['diffMode', 'sideBySide', 'quadMode'];
        for (const k of exclusives) {
          if (k !== activeKey) {
            this.state[k] = false;
            if (this._toggleInputs[k]) this._toggleInputs[k].checked = false;
          }
        }
      };
      const addChk = (key, label) => {
        const cb = mk('input', {
          type: 'checkbox',
          checked: Boolean(this.state[key]),
          onchange: (e) => {
            this.state[key] = e.target.checked;
            if (this.state[key] && (key === 'diffMode' || key === 'sideBySide' || key === 'quadMode')) {
              syncExclusiveModes(key);
            }
            this._renderStage();
          }
        });
        this._toggleInputs[key] = cb;
        toggleGrp.appendChild(mk('label', { className: 'lsl-chk' }, [cb, label]));
      };

      addChk('showRef', 'Ref');
      addChk('showGrid', 'Grid');
      addChk('showGuides', 'Guides');
      addChk('showArt', 'Art');
      addChk('outlineOnly', 'Outline');
      addChk('diffMode', 'Diff');

      this.diffAlgoSelect = mk('select', {
        title: 'Pixel Diff Algorithm: ΔRGB (Black=match, RGB channel error boosted) or ±Signed (Red=SVG brighter/extra, Cyan=missing)',
        style: {
          background: '#1e293b',
          color: '#e2e8f0',
          border: '1px solid #334155',
          borderRadius: '4px',
          fontSize: '10px',
          fontFamily: 'ui-monospace, monospace',
          padding: '2px 4px',
          cursor: 'pointer'
        },
        onchange: (e) => {
          this.state.diffAlgo = e.target.value;
          if (!this.state.diffMode && !this.state.quadMode) {
            this.state.diffMode = true;
            syncExclusiveModes('diffMode');
            if (this._toggleInputs.diffMode) this._toggleInputs.diffMode.checked = true;
          }
          this._renderStage();
        }
      },
        mk('option', { value: 'rgb-boost', selected: this.state.diffAlgo === 'rgb-boost' }, 'ΔRGB'),
        mk('option', { value: 'signed', selected: this.state.diffAlgo === 'signed' }, '±Signed')
      );
      toggleGrp.appendChild(this.diffAlgoSelect);

      addChk('sideBySide', 'Side-by-Side');
      addChk('quadMode', 'Quad');

      this.dimLabel = mk('span', {}, `${this.state.dimRef}%`);
      this.dimSlider = mk('input', {
        type: 'range', min: 0, max: 85, step: 1, value: this.state.dimRef,
        oninput: (e) => {
          this.state.dimRef = Number(e.target.value);
          this.dimLabel.textContent = `${this.state.dimRef}%`;
          this._updateRefDimOnly();
        }
      });
      toggleGrp.appendChild(mk('label', { className: 'lsl-slider' }, ['Dim:', this.dimSlider, this.dimLabel]));

      this.opacLabel = mk('span', {}, `${this.state.artOpacity}%`);
      this.opacSlider = mk('input', {
        type: 'range', min: 15, max: 100, step: 5, value: this.state.artOpacity,
        oninput: (e) => {
          this.state.artOpacity = Number(e.target.value);
          this.opacLabel.textContent = `${this.state.artOpacity}%`;
          this._updateArtOpacityOnly();
        }
      });
      toggleGrp.appendChild(mk('label', { className: 'lsl-slider' }, ['Artα:', this.opacSlider, this.opacLabel]));

      subBar.appendChild(toggleGrp);

      // Collapsible inline Auto-Trace bar (lazy-loaded pure-JS Vectorizer)
      this.traceBarEl = this._buildTraceBar();

      // Workspace: HUD + Stage + Collapsible Layers sidebar
      const main = mk('div', { className: 'lsl-main' });
      const stageCol = mk('div', { className: 'lsl-stage-col' });

      this.hudCoordEl = mk('span', {}, 'X —  Y —');
      this.hudSwatchEl = mk('span', { className: 'lsl-swatch', style: { background: 'transparent' } });
      this.hudHexEl = mk('span', {}, '#------');
      this.hudPinnedEl = mk('span', {
        style: { color: '#94a3b8', cursor: 'pointer' },
        title: 'Click canvas to pin (X, Y) + #HEX; drag any box to Focus Zoom',
        onclick: () => {
          if (!this.lastPicked) return;
          const txt = this.lastPicked.hex
            ? `(${this.lastPicked.x}, ${this.lastPicked.y}) ${this.lastPicked.hex.toUpperCase()}`
            : `(${this.lastPicked.x}, ${this.lastPicked.y})`;
          navigator.clipboard?.writeText?.(txt);
          this._setStatus(`Copied pinned point: ${txt}`, '#34d399');
        }
      }, 'Click to pin • Drag box to Focus Zoom');

      this.hudRefInfoEl = mk('span', { style: { color: '#94a3b8' } }, 'Ref: None');

      const hud = mk('div', { className: 'lsl-hud' },
        mk('div', { className: 'lsl-hud-row' },
          this.hudCoordEl,
          mk('span', {}, [this.hudSwatchEl, this.hudHexEl]),
          this.hudPinnedEl
        ),
        mk('div', { className: 'lsl-hud-row' }, this.hudRefInfoEl)
      );

      this.stageFrame = mk('div', { className: 'lsl-stage-frame' });
      this.stageInner = mk('div', { className: 'lsl-stage-inner' });

      this.dropBanner = mk('div', { className: 'lsl-drop' },
        mk('div', { style: { fontSize: '15px', fontWeight: '700', color: '#f8fafc' } }, 'Drop or Paste Reference Image (or .SVG)'),
        mk('div', { style: { fontSize: '12px', color: '#94a3b8', maxWidth: '420px', lineHeight: '1.45' } },
          'Drop or Ctrl+V any image, click ⚡ Auto-Trace to vectorize it instantly, then drag any box to Focus Zoom & click 🎯 Focus Capture.'
        ),
        mk('div', { style: { display: 'flex', gap: '8px', marginTop: '4px' } },
          mk('button', { className: 'lsl-btn primary', onclick: () => this._pasteFromClipboard() }, '📥 Paste Clipboard'),
          mk('button', { className: 'lsl-btn', onclick: () => this.fileInput.click() }, '🖼️ Choose File'),
          mk('button', {
            className: 'lsl-btn',
            onclick: () => {
              this.state.showRef = false;
              if (this._toggleInputs.showRef) this._toggleInputs.showRef.checked = false;
              this.dropBanner.classList.add('hidden');
              this._renderStage();
            }
          }, '✨ Start Blank')
        )
      );

      this.stageFrame.append(this.stageInner, this.dropBanner);
      stageCol.append(hud, this.stageFrame);

      // Collapsible Layers Sidebar
      this.sidebarListEl = mk('div', { className: 'lsl-sb-list' });
      this.sidebarEl = mk('div', { className: 'lsl-sidebar hidden' },
        mk('div', { className: 'lsl-sb-head' },
          mk('span', {}, '📚 Layers & Elements'),
          mk('button', {
            className: 'lsl-btn',
            style: { padding: '1px 6px', fontSize: '10px' },
            onclick: () => {
              this.state.showLayers = false;
              this.sidebarEl.classList.add('hidden');
              this._fitStageInner();
            }
          }, '✕')
        ),
        this.sidebarListEl
      );

      main.append(stageCol, this.sidebarEl);

      this.statusLeftEl = mk('span', {}, 'Ready — drop an image, hit ⚡ Auto-Trace, or drag a box to Focus Zoom.');
      this.statusRightEl = mk('span', {}, '1600×900 • 0 shapes');
      const statusBar = mk('div', { className: 'lsl-status-bar' }, this.statusLeftEl, this.statusRightEl);

      root.append(topBar, subBar, this.traceBarEl, main, statusBar);
      return root;
    }

  _bindEvents() {
      this._onPasteBound = (e) => {
        if (!this.dialog?.element?.isConnected) return;
        const items = e.clipboardData && e.clipboardData.items;
        if (!items) return;
        for (const item of items) {
          if (item.type && item.type.startsWith('image/')) {
            const blob = item.getAsFile();
            if (blob) {
              e.preventDefault();
              e.stopImmediatePropagation();
              this._loadRefBlob(blob, true, 'Pasted');
              break;
            }
          }
        }
      };
      window.addEventListener('paste', this._onPasteBound, true);

      this._onWindowMouseUpBound = (e) => {
        if (this._cropDrag) this._onStageMouseUp(e);
      };
      window.addEventListener('mouseup', this._onWindowMouseUpBound);

      if (typeof BroadcastChannel !== 'undefined') {
        try {
          this._vecChannel = new BroadcastChannel('luno_svg_lab_sync');
          this._vecChannel.onmessage = async (ev) => {
            const msg = ev && ev.data;
            if (!msg || msg.type !== 'LOAD_FROM_VECTORIZER') return;
            if (msg.doc && msg.doc.stage) {
              this.model.reset(msg.doc);
            }
            if (msg.refDataUrl) {
              await this._setRefDataUrl(msg.refDataUrl, 'Vectorizer', { autoFitIfEmpty: false });
            }
            this.dialog?.bringToFront?.();
            this._flashStagePulse();
            this._setStatus(`🎨 Received live vectorization from Vectorizer (${this.model.getSummary().totalElements} shapes)!`, '#34d399');
            if (msg.replyId) {
              this._vecChannel.postMessage({ type: 'ACK_VECTORIZER', replyId: msg.replyId });
            }
          };
        } catch (_) {}
      }

      this.stageFrame.addEventListener('dragover', (e) => {
        e.preventDefault();
        this.stageFrame.style.borderColor = '#38bdf8';
      });
      this.stageFrame.addEventListener('dragleave', () => {
        this.stageFrame.style.borderColor = '';
      });
      this.stageFrame.addEventListener('drop', (e) => {
        e.preventDefault();
        this.stageFrame.style.borderColor = '';
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) this._handleDroppedFile(f);
      });

      this.stageInner.addEventListener('mousemove', (e) => this._onStageMouseMove(e));
      this.stageInner.addEventListener('mouseleave', () => this._hideCrosshair());
      this.stageInner.addEventListener('mousedown', (e) => this._onStageMouseDown(e));
      this.stageInner.addEventListener('mouseup', (e) => this._onStageMouseUp(e));
      this.stageInner.addEventListener('click', (e) => this._onStageClick(e));
    }
  _getCurrentView() {
    return this.model.doc.views[this.state.viewId] || this.model.doc.views.full;
  }

  _renderViewButtons() {
      if (!this.viewButtonsWrap) return;
      this.viewButtonsWrap.innerHTML = '';
      this.viewButtonsWrap.appendChild(this._mk('span', { className: 'lsl-lbl' }, 'View:'));
      for (const [id, v] of Object.entries(this.model.doc.views)) {
        const btn = this._mk('button', {
          className: `lsl-btn${this.state.viewId === id ? ' active' : ''}`,
          title: `${v.title} [x:${v.x}..${v.x + v.w}, y:${v.y}..${v.y + v.h}] • Grid(${v.majorStep}/${v.minorStep})`,
          onclick: () => this.setView(id)
        }, v.label || id);
        this.viewButtonsWrap.appendChild(btn);
      }

      if (this.state.viewId === 'focus' && this.model.doc.views.focus) {
        const fv = this.model.doc.views.focus;
        this.viewButtonsWrap.appendChild(this._mk('button', {
          className: 'lsl-btn',
          title: 'Save this Focus box as a permanent named View tab',
          onclick: async () => {
            const rawName = await this._showModal({
              title: '📌 Save Named Crop View',
              badge: `${fv.w}×${fv.h}`,
              message: `Save focus box [x:${fv.x}..${fv.x + fv.w}, y:${fv.y}..${fv.y + fv.h}] as a named view tab:`,
              input: 'detail',
              placeholder: 'e.g. wheel, headlight, grille',
              confirmLabel: '📌 Save View'
            });
            if (!rawName || !String(rawName).trim()) return;
            const clean = String(rawName).trim();
            const id = clean.toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
            this.model.applyPatch({
              label: `Save View: ${clean}`,
              views: { [id]: { label: clean, x: fv.x, y: fv.y, w: fv.w, h: fv.h } }
            });
            this.setView(id);
            this._setStatus(`Saved view "${clean}" [${fv.x},${fv.y} ${fv.w}×${fv.h}]`, '#34d399');
          }
        }, '📌 Save'));
      }

      if (this.state.viewId !== 'full') {
        this.viewButtonsWrap.appendChild(this._mk('button', {
          className: 'lsl-btn',
          title: 'Reset zoom back to Full stage',
          onclick: () => this.setView('full')
        }, '↩ Full'));
      }
    }
  _renderLayersPanel() {
    if (!this.sidebarListEl) return;
    this.sidebarListEl.innerHTML = '';
    const summary = this.model.getSummary();
    if (this.stagePill) {
      this.stagePill.textContent = `${summary.stage.name} • ${summary.stage.stageLabel}`;
    }
    if (this.statusRightEl) {
      this.statusRightEl.textContent = `${summary.stage.width}×${summary.stage.height} • ${summary.layerCount} layers • ${summary.totalElements} shapes`;
    }

    if (!this.model.doc.layers.length) {
      this.sidebarListEl.appendChild(
        this._mk('div', { style: { fontSize: '11px', color: '#64748b', padding: '8px' } }, 'No SVG layers yet. Send a luno.svg.patch(...) or import an .svg file.')
      );
      return;
    }

    for (const layer of this.model.doc.layers) {
      const visCb = this._mk('input', {
        type: 'checkbox',
        checked: layer.visible !== false,
        style: { accentColor: layer.outlineColor || '#38bdf8', cursor: 'pointer' },
        onchange: (e) => {
          layer.visible = e.target.checked;
          this._renderStage();
        }
      });
      const row = this._mk('div', { className: 'lsl-layer-row' },
        this._mk('div', { className: 'lsl-layer-top' },
          this._mk('label', { style: { display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer', color: '#f8fafc', fontWeight: '700' } },
            [visCb, layer.label || layer.id]
          ),
          this._mk('span', { style: { color: layer.outlineColor || '#38bdf8', fontSize: '10px' } }, `${layer.elements.length}`)
        ),
        this._mk('div', { className: 'lsl-layer-ids' }, layer.elements.map(e => e.id).join(', ') || '(empty)')
      );
      this.sidebarListEl.appendChild(row);
    }
  }

  _fitStageInner() {
      if (!this.stageFrame || !this.stageInner) return;
      const v = this._getCurrentView();
      const fr = this.stageFrame.getBoundingClientRect();
      if (!fr.width || !fr.height) return;
      const aspect = this.state.sideBySide ? ((v.w * 2) / v.h) : (v.w / v.h);
      let targetW = fr.width;
      let targetH = targetW / aspect;
      if (targetH > fr.height) {
        targetH = fr.height;
        targetW = targetH * aspect;
      }
      this.stageInner.style.width = `${Math.max(40, Math.floor(targetW))}px`;
      this.stageInner.style.height = `${Math.max(40, Math.floor(targetH))}px`;
    }

  _renderStage() {
      if (!this.stageInner) return;
      const v = this._getCurrentView();
      const W = this.model.doc.stage.width;
      const H = this.model.doc.stage.height;
      const bgCol = this.model.resolveColor(this.model.doc.stage.bg || '#f6f5f0');
      const refHref = this.refDataUrl || '';
      const defsLayer = this.model.renderDefsLayer();
      const gridLayer = this.state.showGrid ? this.model.renderGridLayer(v) : '';
      const guideLayer = this.state.showGuides ? this.model.renderConstructionLayer(v) : '';
      const diffSeq = ++this._diffRenderSeq;

      const scale = Math.max(0.08, Math.min(1.25, v.w / 900));
      const crossLayer = `
        <g id="live-crop-box" style="display:none;" pointer-events="none">
          <rect id="crop-rect" x="0" y="0" width="0" height="0" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" stroke-width="${(2 * scale).toFixed(2)}" stroke-dasharray="${(6 * scale).toFixed(2)} ${(4 * scale).toFixed(2)}" />
        </g>
        <g id="live-crosshair" style="display:none;" pointer-events="none">
          <line id="ch-v" x1="0" y1="${v.y}" x2="0" y2="${v.y + v.h}" stroke="#facc15" stroke-width="${(1.2 * scale).toFixed(2)}" stroke-dasharray="${(5 * scale).toFixed(2)} ${(4 * scale).toFixed(2)}" />
          <line id="ch-h" x1="${v.x}" y1="0" x2="${v.x + v.w}" y2="0" stroke="#facc15" stroke-width="${(1.2 * scale).toFixed(2)}" stroke-dasharray="${(5 * scale).toFixed(2)} ${(4 * scale).toFixed(2)}" />
          <circle id="ch-dot" cx="0" cy="0" r="${(3.5 * scale).toFixed(2)}" fill="none" stroke="#facc15" stroke-width="${(1.5 * scale).toFixed(2)}" />
          <g id="ch-badge">
            <rect id="ch-bg" x="0" y="0" width="${(108 * scale).toFixed(2)}" height="${(22 * scale).toFixed(2)}" rx="${(4 * scale).toFixed(2)}" fill="rgba(10,15,26,0.92)" stroke="#facc15" stroke-width="${(1 * scale).toFixed(2)}" />
            <text id="ch-txt" x="0" y="0" font-family="ui-monospace, monospace" font-size="${(12.5 * scale).toFixed(2)}" font-weight="700" fill="#fef08a"></text>
          </g>
        </g>
      `;

      if (this.state.quadMode) {
        const dimAlpha = (this.state.dimRef / 100).toFixed(3);
        const refOnly = refHref
          ? `<image href="${refHref}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" />`
          : `<rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="#111622" />`;
        const refDimmed = refHref
          ? `<image href="${refHref}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" /><rect id="live-dim-rect" x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="#080c14" fill-opacity="${dimAlpha}" />`
          : `<rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="#111622" />`;
        const solidArt = this.model.renderArtLayer({ outlineOnly: false, view: v });
        const outlineArt = this.model.renderArtLayer({ outlineOnly: true, view: v });
        const hdrStyle = 'padding:2px 6px; font-family:ui-monospace,monospace; font-size:10px; font-weight:700; color:#7dd3fc; background:#0f172a; border-bottom:1px solid #1e293b; flex-shrink:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;';
        const cellStyle = 'display:flex; flex-direction:column; min-width:0; min-height:0; background:#0b0f17; border:1px solid #1e293b; overflow:hidden;';
        const svgWrapStyle = 'flex:1; min-height:0; position:relative; overflow:hidden;';
        const algoShort = this.state.diffAlgo === 'signed' ? '±Signed' : 'ΔRGB';

        this.stageInner.innerHTML = `
          <div style="display:grid; grid-template-columns:1fr 1fr; grid-template-rows:1fr 1fr; gap:4px; width:100%; height:100%; background:#070a10; padding:2px; box-sizing:border-box;">
            <div style="${cellStyle}">
              <div style="${hdrStyle}">1. REF [${v.x}..${v.x + v.w}, ${v.y}..${v.y + v.h}] (Drag to Zoom)</div>
              <div style="${svgWrapStyle}">
                <svg id="lsl-live-svg" xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}">
                  ${refOnly}
                  ${gridLayer}
                  ${crossLayer}
                </svg>
              </div>
            </div>
            <div style="${cellStyle}">
              <div style="${hdrStyle}">2. SVG OUTPUT (${this.model.doc.stage.stageLabel})</div>
              <div style="${svgWrapStyle}; background:${bgCol};">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}">
                  ${defsLayer}
                  <rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${bgCol}" />
                  ${solidArt}
                  ${guideLayer}
                  ${gridLayer}
                </svg>
              </div>
            </div>
            <div style="${cellStyle}">
              <div style="${hdrStyle}">3. OUTLINE OVERLAY (Dim ${this.state.dimRef}%)</div>
              <div style="${svgWrapStyle}">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}">
                  ${defsLayer}
                  ${refDimmed}
                  ${outlineArt}
                  ${guideLayer}
                  ${gridLayer}
                </svg>
              </div>
            </div>
            <div style="${cellStyle}">
              <div id="lsl-quad-diff-hdr" style="${hdrStyle}">4. DIFF (${algoShort} • computing...)</div>
              <div style="${svgWrapStyle}; background:#000000;">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}">
                  <rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="#000000" />
                  <image id="live-diff-img" x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" preserveAspectRatio="none" />
                  ${gridLayer}
                </svg>
              </div>
            </div>
          </div>
        `;
        this.liveSvg = this.stageInner.querySelector('#lsl-live-svg');
        const hasContent = Boolean(this.refImage) || this.model.doc.layers.length > 0 || !this.state.showRef;
        if (this.dropBanner) this.dropBanner.classList.toggle('hidden', hasContent);
        this._fitStageInner();
        if (this.refImage) this._updateLiveDiffImage(v, diffSeq);
        return;
      }

      if (this.state.sideBySide) {
        const leftRef = refHref
          ? `<image href="${refHref}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" />`
          : `<rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="#111622" />`;
        const rightArt = this.model.renderArtLayer({ outlineOnly: false, view: v });

        this.stageInner.innerHTML = `
          <div style="display:flex; width:100%; height:100%; gap:6px; background:#0f172a; padding:2px; box-sizing:border-box;">
            <div style="flex:1; position:relative; overflow:hidden; background:#0b0f17;">
              <svg id="lsl-live-svg" xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}">
                ${leftRef}
                ${gridLayer}
                ${crossLayer}
              </svg>
            </div>
            <div style="flex:1; position:relative; overflow:hidden; background:${bgCol};">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}">
                ${defsLayer}
                <rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${bgCol}" />
                ${rightArt}
                ${guideLayer}
                ${gridLayer}
              </svg>
            </div>
          </div>
        `;
        this.liveSvg = this.stageInner.querySelector('#lsl-live-svg');
        const hasContent = Boolean(this.refImage) || this.model.doc.layers.length > 0 || !this.state.showRef;
        if (this.dropBanner) this.dropBanner.classList.toggle('hidden', hasContent);
        this._fitStageInner();
        return;
      }

      if (this.state.diffMode && this.refImage) {
        this.stageInner.innerHTML = `
          <svg id="lsl-live-svg" xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}">
            <rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="#000000" />
            <image id="live-diff-img" x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" preserveAspectRatio="none" />
            ${guideLayer}
            ${gridLayer}
            ${crossLayer}
          </svg>
        `;
        this.liveSvg = this.stageInner.querySelector('#lsl-live-svg');
        if (this.dropBanner) this.dropBanner.classList.add('hidden');
        this._fitStageInner();
        this._updateLiveDiffImage(v, diffSeq);
        return;
      }

      const dimAlpha = (this.state.dimRef / 100).toFixed(3);
      const refLayer = (this.state.showRef && refHref)
        ? `<g id="live-ref-layer">
             <image href="${refHref}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" />
             <rect id="live-dim-rect" x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="#080c14" fill-opacity="${dimAlpha}" />
           </g>`
        : `<rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${this.state.showRef ? '#111622' : bgCol}" />`;

      const artOpac = (this.state.artOpacity / 100).toFixed(2);
      const artLayer = this.state.showArt
        ? `<g id="live-art-wrap" opacity="${artOpac}">${this.model.renderArtLayer({ outlineOnly: this.state.outlineOnly, view: v })}</g>`
        : '';

      this.stageInner.innerHTML = `
        <svg id="lsl-live-svg" xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}">
          ${defsLayer}
          ${refLayer}
          ${artLayer}
          ${guideLayer}
          ${gridLayer}
          ${crossLayer}
        </svg>
      `;
      this.liveSvg = this.stageInner.querySelector('#lsl-live-svg');

      const hasContent = Boolean(this.refImage) || this.model.doc.layers.length > 0 || !this.state.showRef;
      if (this.dropBanner) this.dropBanner.classList.toggle('hidden', hasContent);
      this._fitStageInner();
    }
  _updateRefDimOnly() {
    const el = this.stageInner?.querySelector('#live-dim-rect');
    if (el) el.setAttribute('fill-opacity', this.state.diffMode ? '0' : (this.state.dimRef / 100).toFixed(3));
  }

  _updateArtOpacityOnly() {
    const el = this.stageInner?.querySelector('#live-art-wrap');
    if (el) el.setAttribute('opacity', (this.state.artOpacity / 100).toFixed(2));
  }

  _clientToStageCoords(clientX, clientY) {
    if (!this.liveSvg) return null;
    const rect = this.liveSvg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const v = this._getCurrentView();
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    return {
      x: Math.round(v.x + nx * v.w),
      y: Math.round(v.y + ny * v.h),
      v
    };
  }

  samplePixel(x, y) {
    if (!this.refSamplerCtx) return null;
    const w = this.refSamplerCanvas.width;
    const h = this.refSamplerCanvas.height;
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= w || py >= h) return null;
    const d = this.refSamplerCtx.getImageData(px, py, 1, 1).data;
    const hex = '#' + [d[0], d[1], d[2]].map(n => n.toString(16).padStart(2, '0')).join('');
    return { x: px, y: py, r: d[0], g: d[1], b: d[2], a: d[3], hex };
  }

  _onStageMouseMove(e) {
      const pt = this._clientToStageCoords(e.clientX, e.clientY);
      if (!pt) return;
      const { x, y, v } = pt;
      const sample = this.samplePixel(x, y);
      const hex = sample ? sample.hex : null;

      this.hudCoordEl.textContent = `X ${x}  Y ${y}`;
      if (hex) {
        this.hudSwatchEl.style.background = hex;
        this.hudHexEl.textContent = hex.toUpperCase();
      } else {
        this.hudSwatchEl.style.background = 'transparent';
        this.hudHexEl.textContent = '#------';
      }

      if (this._cropDrag && this.liveSvg) {
        const dist = Math.hypot(e.clientX - this._cropDrag.clientX0, e.clientY - this._cropDrag.clientY0);
        if (dist >= 6) this._cropDrag.moved = true;
        if (this._cropDrag.moved) {
          const box = this.liveSvg.querySelector('#live-crop-box');
          const rectEl = this.liveSvg.querySelector('#crop-rect');
          if (box && rectEl) {
            box.style.display = '';
            const cx = Math.max(0, Math.min(this.model.doc.stage.width, x));
            const cy = Math.max(0, Math.min(this.model.doc.stage.height, y));
            const rx = Math.min(this._cropDrag.x0, cx);
            const ry = Math.min(this._cropDrag.y0, cy);
            const rw = Math.abs(cx - this._cropDrag.x0);
            const rh = Math.abs(cy - this._cropDrag.y0);
            rectEl.setAttribute('x', rx);
            rectEl.setAttribute('y', ry);
            rectEl.setAttribute('width', rw);
            rectEl.setAttribute('height', rh);
            this._setStatus(`Focus Box: [x:${rx}..${rx + rw}, y:${ry}..${ry + rh}] (${rw}×${rh}) — release to zoom`, '#38bdf8');
          }
        }
      }

      const ch = this.liveSvg?.querySelector('#live-crosshair');
      if (!ch) return;
      ch.style.display = '';
      const scale = Math.max(0.08, Math.min(1.25, v.w / 900));
      ch.querySelector('#ch-v').setAttribute('x1', x);
      ch.querySelector('#ch-v').setAttribute('x2', x);
      ch.querySelector('#ch-h').setAttribute('y1', y);
      ch.querySelector('#ch-h').setAttribute('y2', y);
      ch.querySelector('#ch-dot').setAttribute('cx', x);
      ch.querySelector('#ch-dot').setAttribute('cy', y);

      const bw = 108 * scale;
      const bh = 22 * scale;
      const bx = (x + 12 * scale + bw > v.x + v.w) ? (x - 12 * scale - bw) : (x + 12 * scale);
      const by = (y - 12 * scale - bh < v.y) ? (y + 12 * scale) : (y - 12 * scale - bh);
      ch.querySelector('#ch-bg').setAttribute('x', bx.toFixed(2));
      ch.querySelector('#ch-bg').setAttribute('y', by.toFixed(2));
      const txt = ch.querySelector('#ch-txt');
      txt.setAttribute('x', (bx + 7 * scale).toFixed(2));
      txt.setAttribute('y', (by + 15.5 * scale).toFixed(2));
      txt.textContent = `${x}, ${y}`;
    }
  _hideCrosshair() {
    const ch = this.liveSvg?.querySelector('#live-crosshair');
    if (ch) ch.style.display = 'none';
  }

  _onStageMouseDown(e) {
      if (e.button !== 0) return;
      const pt = this._clientToStageCoords(e.clientX, e.clientY);
      if (!pt) return;
      const W = this.model.doc.stage.width;
      const H = this.model.doc.stage.height;
      if (pt.x < pt.v.x || pt.x > pt.v.x + pt.v.w || pt.y < pt.v.y || pt.y > pt.v.y + pt.v.h) return;
      e.preventDefault();
      this._cropDrag = {
        x0: Math.max(0, Math.min(W, pt.x)),
        y0: Math.max(0, Math.min(H, pt.y)),
        clientX0: e.clientX,
        clientY0: e.clientY,
        moved: false
      };
    }

  _onStageMouseUp(e) {
      if (!this._cropDrag) return;
      const start = this._cropDrag;
      this._cropDrag = null;
      const box = this.liveSvg?.querySelector('#live-crop-box');
      if (box) box.style.display = 'none';
      if (!start.moved) return;

      this._suppressNextClick = true;
      setTimeout(() => { this._suppressNextClick = false; }, 60);

      const pt = this._clientToStageCoords(e.clientX, e.clientY);
      if (!pt) return;

      const W = this.model.doc.stage.width;
      const H = this.model.doc.stage.height;
      const x1 = Math.max(0, Math.min(W, pt.x));
      const y1 = Math.max(0, Math.min(H, pt.y));
      const x = Math.min(start.x0, x1);
      const y = Math.min(start.y0, y1);
      const w = Math.abs(x1 - start.x0);
      const h = Math.abs(y1 - start.y0);
      if (w < 16 || h < 16) return;

      this.model.applyPatch({
        label: 'Focus Zoom',
        views: {
          focus: {
            label: '🔍 Focus',
            title: `Focus [${x}..${x + w}, ${y}..${y + h}]`,
            x,
            y,
            w,
            h
          }
        }
      }, { recordUndo: false });
      this.setView('focus');
      const fv = this.model.doc.views.focus;
      this._setStatus(`Focused on [x:${x}..${x + w}, y:${y}..${y + h}] (${w}×${h}) • Grid(${fv.majorStep}/${fv.minorStep})`, '#34d399');
    }

  _onStageClick(e) {
      if (this._suppressNextClick) return;
      const pt = this._clientToStageCoords(e.clientX, e.clientY);
      if (!pt) return;
      if (pt.x < pt.v.x || pt.x > pt.v.x + pt.v.w || pt.y < pt.v.y || pt.y > pt.v.y + pt.v.h) return;
      const sample = this.samplePixel(pt.x, pt.y);
      const hex = sample ? sample.hex : '';
      this.lastPicked = { x: pt.x, y: pt.y, hex };
      const text = hex ? `(${pt.x}, ${pt.y}) ${hex.toUpperCase()}` : `(${pt.x}, ${pt.y})`;
      this.hudPinnedEl.textContent = `Pinned: ${text}`;
      this.hudPinnedEl.style.color = '#38bdf8';
    }
  async _handleDroppedFile(file) {
      const nameLow = (file.name || '').toLowerCase();
      if (nameLow.endsWith('.json')) {
        try {
          const parsed = JSON.parse(await file.text());
          if (parsed && parsed.stage && Array.isArray(parsed.layers)) {
            this.model.reset(parsed);
            this._setStatus(`Loaded SVG Lab project: ${file.name}`, '#34d399');
            return;
          }
        } catch (err) {
          this._setStatus(`Invalid JSON file: ${err.message}`, '#f87171');
          return;
        }
      }
      if (nameLow.endsWith('.svg') || file.type === 'image/svg+xml') {
        const text = await file.text();
        this.importSvg(text);
        this._setStatus(`Imported SVG: ${file.name}`, '#34d399');
        return;
      }
      if (file.type && file.type.startsWith('image/')) {
        await this._loadRefBlob(file, true, file.name);
      }
    }
  async _pasteFromClipboard() {
    try {
      if (!navigator.clipboard || !navigator.clipboard.read) {
        this._setStatus('Press Ctrl+V directly to paste an image.', '#fbbf24');
        return;
      }
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find(t => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          await this._loadRefBlob(blob, true, 'Clipboard');
          return;
        }
      }
      this._setStatus('No image found in clipboard.', '#f87171');
    } catch (err) {
      this._setStatus('Clipboard read blocked — press Ctrl+V instead.', '#fbbf24');
    }
  }

  async _loadRefBlob(blob, persist = true, sourceLabel = 'Loaded') {
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
    if (persist) {
      try { await this._idbSet('refImageDataUrl', dataUrl); } catch (_) {}
    }
    await this._setRefDataUrl(dataUrl, sourceLabel, { autoFitIfEmpty: true });
    this._setStatus(`Reference image loaded (${sourceLabel}) & cached.`, '#34d399');
  }

  async _setRefDataUrl(dataUrl, sourceLabel = 'Loaded', opts = {}) {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = dataUrl;
      });
      this.refImage = img;
      this.refDataUrl = dataUrl;
      this._vecRefDirty = true;

      // Auto-adapt stage dimensions to match reference image aspect ratio when starting fresh
      if (opts.autoFitIfEmpty && this.model.doc.layers.length === 0) {
        const nw = img.naturalWidth || 1600;
        const nh = img.naturalHeight || 900;
        const maxDim = Math.max(nw, nh);
        const scale = maxDim > 1600 ? (1600 / maxDim) : 1;
        const sw = Math.max(100, Math.round((nw * scale) / 2) * 2);
        const sh = Math.max(100, Math.round((nh * scale) / 2) * 2);
        this.model.applyPatch({ stage: { width: sw, height: sh } }, { recordUndo: false, silent: true });
      }

      this._rebuildRefSampler();
      this.state.showRef = true;
      if (this._toggleInputs?.showRef) this._toggleInputs.showRef.checked = true;
      this.hudRefInfoEl.textContent = `Ref: ${img.naturalWidth}×${img.naturalHeight} (${sourceLabel}) → ${this.model.doc.stage.width}×${this.model.doc.stage.height}`;
      this.hudRefInfoEl.style.color = '#34d399';
      this._renderViewButtons();
      this._renderLayersPanel();
      this._renderStage();
    }
  _rebuildRefSampler() {
    if (!this.refImage) return;
    const c = document.createElement('canvas');
    c.width = this.model.doc.stage.width;
    c.height = this.model.doc.stage.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(this.refImage, 0, 0, c.width, c.height);
    this.refSamplerCanvas = c;
    this.refSamplerCtx = ctx;
  }

  // ==================== PUBLIC LIVE API (CALLED BY UI & luno.svg) ====================

  patch(patchObj, opts = {}) {
    const prevW = this.model.doc.stage.width;
    const prevH = this.model.doc.stage.height;
    const res = this.model.applyPatch(patchObj, opts);
    if (this.refImage && (this.model.doc.stage.width !== prevW || this.model.doc.stage.height !== prevH)) {
      this._rebuildRefSampler();
    }
    this._flashStagePulse();
    this._setStatus(
      `Live patch applied (+${res.added} / ~${res.updated} / -${res.deleted}) — ${this.model.doc.stage.stageLabel}`,
      '#38bdf8'
    );
    return res;
  }

  importSvg(svgStr, opts = {}) {
    const res = this.model.importSvgString(svgStr, opts);
    if (this.refImage) this._rebuildRefSampler();
    this._flashStagePulse();
    return res;
  }

  setView(viewId) {
    if (this.model.doc.views[viewId]) {
      this.state.viewId = viewId;
      this._renderViewButtons();
      this._renderStage();
      return { ok: true, viewId, view: this.model.doc.views[viewId] };
    }
    return { ok: false, error: `Unknown view "${viewId}". Available: ${Object.keys(this.model.doc.views).join(', ')}` };
  }

  setDisplay(opts = {}) {
      const keys = ['showRef', 'dimRef', 'showArt', 'showGuides', 'showGrid', 'outlineOnly', 'diffMode', 'diffAlgo', 'sideBySide', 'quadMode', 'artOpacity', 'showLayers'];
      for (const k of keys) {
        if (opts[k] !== undefined) {
          this.state[k] = opts[k];
          if (this._toggleInputs?.[k]) this._toggleInputs[k].checked = Boolean(opts[k]);
        }
      }
      if (opts.diffAlgo !== undefined && this.diffAlgoSelect) {
        this.diffAlgoSelect.value = this.state.diffAlgo;
      }
      if (opts.dimRef !== undefined && this.dimSlider) {
        this.dimSlider.value = this.state.dimRef;
        this.dimLabel.textContent = `${this.state.dimRef}%`;
      }
      if (opts.artOpacity !== undefined && this.opacSlider) {
        this.opacSlider.value = this.state.artOpacity;
        this.opacLabel.textContent = `${this.state.artOpacity}%`;
      }
      if (opts.showLayers !== undefined && this.sidebarEl) {
        this.sidebarEl.classList.toggle('hidden', !this.state.showLayers);
      }
      this._renderStage();
      return { ok: true, display: Object.assign({}, this.state) };
    }
  undo() {
    const r = this.model.undo();
    this._setStatus(r.ok ? `Undid: ${r.label}` : 'Nothing to undo', r.ok ? '#38bdf8' : '#94a3b8');
    return r;
  }

  redo() {
    const r = this.model.redo();
    this._setStatus(r.ok ? `Redid: ${r.label}` : 'Nothing to redo', r.ok ? '#38bdf8' : '#94a3b8');
    return r;
  }

  getSvg(opts = {}) {
    return this.model.buildCleanStandaloneSvg(opts);
  }

  getSummary() {
    return {
      ...this.model.getSummary(),
      activeView: this.state.viewId,
      hasRefImage: Boolean(this.refImage),
      refSize: this.refImage ? { w: this.refImage.naturalWidth, h: this.refImage.naturalHeight } : null,
      display: Object.assign({}, this.state)
    };
  }

  _flashStagePulse() {
    if (!this.stageFrame) return;
    this.stageFrame.classList.add('pulse');
    clearTimeout(this._pulseTimer);
    this._pulseTimer = setTimeout(() => this.stageFrame?.classList.remove('pulse'), 550);
  }

  _setStatus(msg, color = '#94a3b8') {
    if (!this.statusLeftEl) return;
    this.statusLeftEl.textContent = msg;
    this.statusLeftEl.style.color = color;
  }

  // ==================== PNG / SIDE-BY-SIDE / SVG EXPORTS ====================

  async _svgStringToImage(svgStr) {
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async renderViewToCanvas(viewId, opts = {}) {
      const v = this.model.doc.views[viewId] || this.model.doc.views.full;
      const W = this.model.doc.stage.width;
      const H = this.model.doc.stage.height;
      const headerH = opts.noHeader ? 0 : 32;
      const outW = opts.outWidth || v.exportWidth || 1140;
      const outH = Math.round(outW * (v.h / v.w));

      const useDiff = opts.forceDiff !== undefined ? opts.forceDiff : this.state.diffMode;
      const diffAlgo = opts.diffAlgo || this.state.diffAlgo || 'rgb-boost';
      const useRef = opts.forceRef !== undefined ? opts.forceRef : this.state.showRef;
      const useArt = opts.forceArt !== undefined ? opts.forceArt : this.state.showArt;
      const useGuides = opts.forceGuides !== undefined ? opts.forceGuides : this.state.showGuides;
      const useGrid = opts.forceGrid !== undefined ? opts.forceGrid : this.state.showGrid;
      const useOutline = (opts.forceOutline !== undefined ? opts.forceOutline : this.state.outlineOnly) && !useDiff;
      const artOpac = opts.forceArtOpacity !== undefined ? opts.forceArtOpacity : (this.state.artOpacity / 100);
      const dimPct = useDiff ? 0 : (opts.forceDim !== undefined ? opts.forceDim : this.state.dimRef);

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH + headerH;
      const ctx = canvas.getContext('2d');

      let diffStats = null;
      if (useDiff && this.refImage) {
        diffStats = await this.renderPixelDiffCanvas(v.id, { outWidth: outW, algo: diffAlgo });
      }

      if (headerH > 0) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, outW, headerH);
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 13px ui-monospace, SFMono-Regular, Menlo, monospace';
        const diffLabel = diffStats
          ? `Diff(${diffAlgo === 'signed' ? '±Signed' : 'ΔRGB-Boost'} | Match ${diffStats.matchPct}% | Δ${diffStats.meanDelta})`
          : 'Diff';
        const layers = diffStats
          ? [diffLabel, useGuides ? 'Guides' : null, useGrid ? `Grid(${v.majorStep}/${v.minorStep})` : null].filter(Boolean).join(' + ')
          : [
              useRef ? `Ref(dim ${dimPct}%)` : 'NoRef',
              useGuides ? 'Guides' : null,
              useArt ? (useOutline ? 'Art(Outline)' : 'Art') : null,
              useGrid ? `Grid(${v.majorStep}/${v.minorStep})` : null
            ].filter(Boolean).join(' + ');
        ctx.fillText(`VIEW: ${(v.label || v.id).toUpperCase()} [x:${v.x}..${v.x + v.w}, y:${v.y}..${v.y + v.h}]  |  ${this.model.doc.stage.stageLabel}  |  ${layers}`, 10, 21);
      }

      const bgCol = this.model.resolveColor(this.model.doc.stage.bg || '#f6f5f0');
      if (diffStats && diffStats.canvas) {
        ctx.drawImage(diffStats.canvas, 0, headerH, outW, outH);
      } else {
        if (useRef && this.refImage) {
          const sx = (v.x / W) * this.refImage.naturalWidth;
          const sy = (v.y / H) * this.refImage.naturalHeight;
          const sw = (v.w / W) * this.refImage.naturalWidth;
          const sh = (v.h / H) * this.refImage.naturalHeight;
          ctx.drawImage(this.refImage, sx, sy, sw, sh, 0, headerH, outW, outH);

          if (dimPct > 0) {
            ctx.fillStyle = `rgba(8, 12, 20, ${(dimPct / 100).toFixed(3)})`;
            ctx.fillRect(0, headerH, outW, outH);
          }
        } else {
          ctx.fillStyle = useRef ? '#111622' : bgCol;
          ctx.fillRect(0, headerH, outW, outH);
        }

        if (useArt) {
          const artSvg = this.model.buildCompositeSvg({
            view: v,
            showArt: true,
            showGuides: false,
            showGrid: false,
            outlineOnly: useOutline,
            includeBg: false
          });
          const artImg = await this._svgStringToImage(artSvg);
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, artOpac));
          ctx.drawImage(artImg, 0, headerH, outW, outH);
          ctx.restore();
        }
      }

      if (useGuides || useGrid) {
        const overSvg = this.model.buildCompositeSvg({
          view: v,
          showArt: false,
          showGuides: useGuides,
          showGrid: useGrid,
          outlineOnly: false,
          includeBg: false
        });
        const overImg = await this._svgStringToImage(overSvg);
        ctx.drawImage(overImg, 0, headerH, outW, outH);
      }

      return canvas;
    }

  async copyCapture(viewId) {
      try {
        const vid = viewId || this.state.viewId;
        if (this.state.quadMode) {
          return await this.copyQuad(vid);
        }
        if (this.state.sideBySide) {
          return await this.copySideBySide(vid);
        }
        const canvas = await this.renderViewToCanvas(vid);
        const modeTag = this.state.diffMode ? 'Diff' : (this.state.outlineOnly ? 'Outline' : 'View');
        await this._copyCanvasToClipboard(canvas, `Copied ${modeTag} "${vid}" (${canvas.width}×${canvas.height}) to clipboard!`);
      } catch (err) {
        this._setStatus(`Capture failed: ${err.message}`, '#f87171');
      }
    }
  async copySideBySide(viewId) {
      try {
        const vid = viewId || this.state.viewId;
        const v = this.model.doc.views[vid] || this.model.doc.views.full;
        const halfW = 640;
        const left = await this.renderViewToCanvas(vid, {
          noHeader: true, outWidth: halfW, forceRef: true, forceDim: 0, forceArt: false, forceGuides: false, forceGrid: this.state.showGrid, forceDiff: false
        });
        const right = await this.renderViewToCanvas(vid, {
          noHeader: true, outWidth: halfW, forceRef: false, forceDim: 0, forceArt: true, forceGuides: this.state.showGuides, forceGrid: this.state.showGrid, forceOutline: false, forceDiff: false, forceArtOpacity: 1
        });
        const headerH = 32;
        const gap = 8;
        const out = document.createElement('canvas');
        out.width = halfW * 2 + gap;
        out.height = left.height + headerH;
        const ctx = out.getContext('2d');
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, out.width, out.height);
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 13px ui-monospace, monospace';
        ctx.fillText(`LEFT: Reference (${v.label || vid})`, 12, 21);
        ctx.fillText(`RIGHT: SVG Output (${this.model.doc.stage.stageLabel})`, halfW + gap + 12, 21);
        ctx.drawImage(left, 0, headerH);
        ctx.drawImage(right, halfW + gap, headerH);
        await this._copyCanvasToClipboard(out, `Copied Side-by-Side (${out.width}×${out.height}) to clipboard!`);
      } catch (err) {
        this._setStatus(`Side-by-Side failed: ${err.message}`, '#f87171');
      }
    }
  async copySvgMarkup() {
    try {
      const svg = this.getSvg();
      await navigator.clipboard.writeText(svg);
      this._setStatus(`Standalone SVG (${svg.length} chars) copied to clipboard!`, '#34d399');
    } catch (err) {
      this._setStatus(`Copy SVG failed: ${err.message}`, '#f87171');
    }
  }

  async _copyCanvasToClipboard(canvas, msg) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG encoding failed');
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      this._setStatus(msg, '#34d399');
      if (typeof ClientApp !== 'undefined' && ClientApp.showToast) ClientApp.showToast(msg, 'success', '📋');
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `svglab_${this.state.viewId}.png`;
      a.click();
      URL.revokeObjectURL(url);
      this._setStatus('Downloaded PNG (Clipboard API unavailable).', '#fbbf24');
    }
  }

  // ==================== INDEXEDDB CACHE ====================

  _openIdb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('LunoSvgLabDB', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('kv')) req.result.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async _idbGet(key) {
    const db = await this._openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readonly');
      const req = tx.objectStore('kv').get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async _idbSet(key, val) {
    const db = await this._openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  _schedulePersistDoc() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._idbSet('activeDocJson', this.model.toJSON()).catch(() => {});
    }, 350);
  }

  async _restoreFromIdb() {
    try {
      const savedDoc = await this._idbGet('activeDocJson');
      if (savedDoc && typeof savedDoc === 'object' && savedDoc.stage) {
        this.model.reset(savedDoc, { recordUndo: false, silent: true });
      }
      const cachedRef = await this._idbGet('refImageDataUrl');
      if (cachedRef && typeof cachedRef === 'string') {
        await this._setRefDataUrl(cachedRef, 'Cached', { autoFitIfEmpty: false });
      }
    } catch (_) {}
  }

  destroy() {
      if (this._onPasteBound) {
        window.removeEventListener('paste', this._onPasteBound, true);
        this._onPasteBound = null;
      }
      if (this._onWindowMouseUpBound) {
        window.removeEventListener('mouseup', this._onWindowMouseUpBound);
        this._onWindowMouseUpBound = null;
      }
      if (this._vecChannel) {
        try { this._vecChannel.close(); } catch (_) {}
        this._vecChannel = null;
      }
      if (this._vecClient) {
        try { this._vecClient.dispose(); } catch (_) {}
        this._vecClient = null;
      }
      clearTimeout(this._saveTimer);
      clearTimeout(this._pulseTimer);
      clearTimeout(this._vecTimer);
      if (LunoSvgLab._activeInstance === this) LunoSvgLab._activeInstance = null;
      if (globalThis.activeSvgLab === this) globalThis.activeSvgLab = null;
    }
  _rgbToHex(r, g, b) {
      return '#' + [r, g, b].map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
    }

  samplePoints(points = [], opts = {}) {
      if (!this.refSamplerCtx) return { ok: false, error: 'No reference image loaded' };
      const radius = Math.max(0, Math.min(5, Number(opts.radius || 0)));
      const w = this.refSamplerCanvas.width;
      const h = this.refSamplerCanvas.height;
      const results = [];

      for (const pt of (points || [])) {
        const x = Array.isArray(pt) ? pt[0] : pt.x;
        const y = Array.isArray(pt) ? pt[1] : pt.y;
        const id = Array.isArray(pt) ? undefined : pt.id;
        const px = Math.round(x);
        const py = Math.round(y);
        if (px < 0 || py < 0 || px >= w || py >= h) {
          results.push({ id, x: px, y: py, hex: null, outOfBounds: true });
          continue;
        }
        if (radius === 0) {
          const s = this.samplePixel(px, py);
          results.push({ id, x: px, y: py, hex: s.hex, r: s.r, g: s.g, b: s.b });
        } else {
          const x0 = Math.max(0, px - radius);
          const y0 = Math.max(0, py - radius);
          const rw = Math.min(w - x0, radius * 2 + 1);
          const rh = Math.min(h - y0, radius * 2 + 1);
          const data = this.refSamplerCtx.getImageData(x0, y0, rw, rh).data;
          let sr = 0, sg = 0, sb = 0, cnt = 0;
          for (let i = 0; i < data.length; i += 4) {
            sr += data[i]; sg += data[i + 1]; sb += data[i + 2]; cnt++;
          }
          const r = Math.round(sr / cnt), g = Math.round(sg / cnt), b = Math.round(sb / cnt);
          results.push({ id, x: px, y: py, hex: this._rgbToHex(r, g, b), r, g, b });
        }
      }
      return { ok: true, count: results.length, samples: results };
    }

  sampleRegion(x, y, w, h, opts = {}) {
      if (!this.refSamplerCtx) return { ok: false, error: 'No reference image loaded' };
      const cw = this.refSamplerCanvas.width;
      const ch = this.refSamplerCanvas.height;
      const rx = Math.max(0, Math.min(cw - 1, Math.round(x)));
      const ry = Math.max(0, Math.min(ch - 1, Math.round(y)));
      const rw = Math.max(1, Math.min(cw - rx, Math.round(w)));
      const rh = Math.max(1, Math.min(ch - ry, Math.round(h)));
      const maxColors = Math.max(1, Math.min(20, Number(opts.maxColors || 8)));
      const step = Math.max(1, Math.floor(Math.sqrt((rw * rh) / 6000)));
      const bucketSize = 16;

      const imgData = this.refSamplerCtx.getImageData(rx, ry, rw, rh).data;
      const buckets = new Map();
      let total = 0;

      for (let py = 0; py < rh; py += step) {
        for (let px = 0; px < rw; px += step) {
          const idx = (py * rw + px) * 4;
          const a = imgData[idx + 3];
          if (a < 20) continue;
          const r = imgData[idx], g = imgData[idx + 1], b = imgData[idx + 2];
          const key = `${Math.floor(r / bucketSize)},${Math.floor(g / bucketSize)},${Math.floor(b / bucketSize)}`;
          let bObj = buckets.get(key);
          if (!bObj) {
            bObj = { sr: 0, sg: 0, sb: 0, count: 0 };
            buckets.set(key, bObj);
          }
          bObj.sr += r; bObj.sg += g; bObj.sb += b; bObj.count++;
          total++;
        }
      }

      const sorted = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
      const merged = [];
      for (const bObj of sorted) {
        const r = bObj.sr / bObj.count;
        const g = bObj.sg / bObj.count;
        const b = bObj.sb / bObj.count;
        const near = merged.find(m => Math.abs(m.r - r) + Math.abs(m.g - g) + Math.abs(m.b - b) < 34);
        if (near) {
          const nTot = near.count + bObj.count;
          near.r = (near.r * near.count + r * bObj.count) / nTot;
          near.g = (near.g * near.count + g * bObj.count) / nTot;
          near.b = (near.b * near.count + b * bObj.count) / nTot;
          near.count = nTot;
        } else {
          merged.push({ r, g, b, count: bObj.count });
        }
      }

      merged.sort((a, b) => b.count - a.count);
      const colors = merged.slice(0, maxColors).map(m => ({
        hex: this._rgbToHex(m.r, m.g, m.b),
        pct: Number(((m.count / Math.max(1, total)) * 100).toFixed(1)),
        count: m.count
      }));

      return { ok: true, region: { x: rx, y: ry, w: rw, h: rh }, sampledPixels: total, colors };
    }

  analyzeReference(opts = {}) {
      if (!this.refSamplerCtx) return { ok: false, error: 'No reference image loaded' };
      const W = this.refSamplerCanvas.width;
      const H = this.refSamplerCanvas.height;
      const data = this.refSamplerCtx.getImageData(0, 0, W, H).data;

      // Estimate background color from 4 corners
      const corners = [[4, 4], [W - 5, 4], [4, H - 5], [W - 5, H - 5]];
      let bgR = 0, bgG = 0, bgB = 0;
      for (const [cx, cy] of corners) {
        const i = (Math.max(0, cy) * W + Math.max(0, cx)) * 4;
        bgR += data[i]; bgG += data[i + 1]; bgB += data[i + 2];
      }
      bgR /= 4; bgG /= 4; bgB /= 4;
      const bgHex = this._rgbToHex(bgR, bgG, bgB);
      const threshold = Number(opts.bgThreshold || 24);
      const step = Math.max(2, Math.floor(Math.max(W, H) / 400));

      let minX = W, minY = H, maxX = 0, maxY = 0, fgCount = 0;
      for (let y = 0; y < H; y += step) {
        for (let x = 0; x < W; x += step) {
          const i = (y * W + x) * 4;
          if (data[i + 3] < 20) continue;
          const diff = Math.abs(data[i] - bgR) + Math.abs(data[i + 1] - bgG) + Math.abs(data[i + 2] - bgB);
          if (diff > threshold) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            fgCount++;
          }
        }
      }

      let bounds = { x: 0, y: 0, w: W, h: H };
      if (fgCount > 10 && maxX > minX && maxY > minY) {
        const padX = Math.round((maxX - minX) * 0.06);
        const padY = Math.round((maxY - minY) * 0.06);
        const bx = Math.max(0, Math.floor((minX - padX) / 10) * 10);
        const by = Math.max(0, Math.floor((minY - padY) / 10) * 10);
        const bw = Math.min(W - bx, Math.ceil((maxX - minX + padX * 2) / 10) * 10);
        const bh = Math.min(H - by, Math.ceil((maxY - minY + padY * 2) / 10) * 10);
        bounds = { x: bx, y: by, w: bw, h: bh };
      }

      const regionRes = this.sampleRegion(bounds.x, bounds.y, bounds.w, bounds.h, { maxColors: opts.maxColors || 12 });
      const dominantColors = (regionRes.colors || []).filter((c) => {
        const r = parseInt(c.hex.slice(1, 3), 16);
        const g = parseInt(c.hex.slice(3, 5), 16);
        const b = parseInt(c.hex.slice(5, 7), 16);
        return (Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB)) > 26;
      });

      let autoViewId = null;
      if (opts.createView && (bounds.w < W * 0.92 || bounds.h < H * 0.92)) {
        autoViewId = opts.viewId || 'subject';
        this.model.applyPatch({
          label: 'Auto-Crop Subject',
          stage: { bg: bgHex },
          views: { [autoViewId]: { label: 'Subject', title: 'Auto-Cropped Subject', ...bounds } }
        });
      }

      const result = {
        ok: true,
        stage: { width: W, height: H },
        bgHex,
        bounds,
        autoViewId,
        dominantColors
      };
      this._lastAnalysis = result;
      return result;
    }

  async computeMismatch(viewId = null, opts = {}) {
      if (!this.refImage) return { ok: false, error: 'No reference image loaded' };
      const vid = viewId || this.state.viewId;
      const v = this.model.doc.views[vid] || this.model.doc.views.full;
      const sampleW = Math.max(80, Math.min(480, Number(opts.sampleWidth || 320)));
      const cols = Math.max(2, Math.min(8, Number(opts.cols || 4)));
      const rows = Math.max(2, Math.min(8, Number(opts.rows || 4)));

      const refCanvas = await this.renderViewToCanvas(vid, {
        noHeader: true, outWidth: sampleW, forceRef: true, forceDim: 0, forceArt: false, forceGuides: false, forceGrid: false
      });
      const svgCanvas = await this.renderViewToCanvas(vid, {
        noHeader: true, outWidth: sampleW, forceRef: false, forceDim: 0, forceArt: true, forceGuides: false, forceGrid: false, forceOutline: false
      });

      const cw = refCanvas.width;
      const ch = refCanvas.height;
      const refData = refCanvas.getContext('2d').getImageData(0, 0, cw, ch).data;
      const svgData = svgCanvas.getContext('2d').getImageData(0, 0, cw, ch).data;

      const cellW = cw / cols;
      const cellH = ch / rows;
      const cells = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          cells.push({
            row: r, col: c, sumDelta: 0, mismatchPixels: 0, count: 0,
            refR: 0, refG: 0, refB: 0, svgR: 0, svgG: 0, svgB: 0
          });
        }
      }

      let totalDelta = 0;
      let totalMismatchPx = 0;
      const totalPixels = cw * ch;
      const pxThresh = Number(opts.pixelThreshold || 30);

      for (let y = 0; y < ch; y++) {
        const rIdx = Math.min(rows - 1, Math.floor(y / cellH));
        for (let x = 0; x < cw; x++) {
          const cIdx = Math.min(cols - 1, Math.floor(x / cellW));
          const i = (y * cw + x) * 4;
          const d = (Math.abs(refData[i] - svgData[i]) + Math.abs(refData[i + 1] - svgData[i + 1]) + Math.abs(refData[i + 2] - svgData[i + 2])) / 3;
          totalDelta += d;
          const cell = cells[rIdx * cols + cIdx];
          cell.sumDelta += d;
          cell.count++;
          if (d > pxThresh) {
            totalMismatchPx++;
            cell.mismatchPixels++;
            cell.refR += refData[i]; cell.refG += refData[i + 1]; cell.refB += refData[i + 2];
            cell.svgR += svgData[i]; cell.svgG += svgData[i + 1]; cell.svgB += svgData[i + 2];
          }
        }
      }

      const meanDelta = Number((totalDelta / Math.max(1, totalPixels)).toFixed(2));
      const matchPct = Number((100 - (totalMismatchPx / Math.max(1, totalPixels)) * 100).toFixed(1));

      const hotspots = cells
        .map((cell) => {
          const mPct = Number(((cell.mismatchPixels / Math.max(1, cell.count)) * 100).toFixed(1));
          const mDelta = Number((cell.sumDelta / Math.max(1, cell.count)).toFixed(1));
          const sx = Math.round(v.x + (cell.col / cols) * v.w);
          const sy = Math.round(v.y + (cell.row / rows) * v.h);
          const sw = Math.round(v.w / cols);
          const sh = Math.round(v.h / rows);
          const mc = Math.max(1, cell.mismatchPixels);
          return {
            x: sx, y: sy, w: sw, h: sh,
            mismatchPct: mPct,
            meanDelta: mDelta,
            refHex: cell.mismatchPixels ? this._rgbToHex(cell.refR / mc, cell.refG / mc, cell.refB / mc) : null,
            svgHex: cell.mismatchPixels ? this._rgbToHex(cell.svgR / mc, cell.svgG / mc, cell.svgB / mc) : null
          };
        })
        .filter(h => h.mismatchPct > 0.5)
        .sort((a, b) => b.mismatchPct - a.mismatchPct)
        .slice(0, 6);

      const result = { ok: true, viewId: vid, matchPct, meanDelta, hotspots };
      this._lastMismatch = result;
      return result;
    }

  async saveToProject(relPath, opts = {}) {
      if (typeof LunoApiClient === 'undefined' || !LunoApiClient.savePayload) {
        return { ok: false, error: 'LunoApiClient is unavailable in this context' };
      }
      const targetProj = opts.project || (typeof ClientApp !== 'undefined' && ClientApp.getTargetProject ? ClientApp.getTargetProject() : 'Luno');
      const cleanRel = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
      if (!cleanRel) return { ok: false, error: 'Missing file path' };

      const isJson = cleanRel.toLowerCase().endsWith('.json');
      const content = isJson
        ? JSON.stringify(this.model.toJSON(), null, 2) + '\n'
        : this.getSvg({ includeBg: opts.includeBg });

      const files = [{ filePath: cleanRel, content, action: 'direct' }];
      if (!isJson && opts.alsoSaveProjectJson) {
        const jsonPath = cleanRel.replace(/\.svg$/i, '') + '.svglab.json';
        files.push({ filePath: jsonPath, content: JSON.stringify(this.model.toJSON(), null, 2) + '\n', action: 'direct' });
      }

      const res = await LunoApiClient.savePayload({ files, project: targetProj }, targetProj);
      if (res && res.success) {
        this.lastSavePath = cleanRel;
        this._setStatus(`Saved to [${targetProj}]/${cleanRel}`, '#34d399');
        if (typeof ClientApp !== 'undefined' && ClientApp.showToast) {
          ClientApp.showToast(`Saved ${cleanRel} in [${targetProj}]`, 'success', '💾');
        }
        return { ok: true, project: targetProj, filePath: cleanRel, bytes: content.length };
      }
      return { ok: false, error: (res && res.error) || 'Save failed' };
    }

  async loadFromProject(relPath, opts = {}) {
      if (typeof LunoApiClient === 'undefined' || !LunoApiClient.fetchFsRead) {
        return { ok: false, error: 'LunoApiClient is unavailable in this context' };
      }
      const targetProj = opts.project || (typeof ClientApp !== 'undefined' && ClientApp.getTargetProject ? ClientApp.getTargetProject() : 'Luno');
      const cleanRel = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
      if (!cleanRel) return { ok: false, error: 'Missing file path' };

      const res = await LunoApiClient.fetchFsRead(cleanRel, targetProj);
      if (!res || !res.success || res.content === undefined) {
        return { ok: false, error: (res && res.error) || `Could not read ${cleanRel}` };
      }

      if (cleanRel.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(res.content);
        this.model.reset(parsed);
        this.lastSavePath = cleanRel;
        this._setStatus(`Loaded SVG Lab project: [${targetProj}]/${cleanRel}`, '#34d399');
        return { ok: true, project: targetProj, filePath: cleanRel, summary: this.getSummary() };
      }

      const imp = this.importSvg(res.content);
      if (imp && imp.ok) {
        this.lastSavePath = cleanRel;
        this._setStatus(`Imported SVG: [${targetProj}]/${cleanRel}`, '#34d399');
        return { ok: true, project: targetProj, filePath: cleanRel, summary: this.getSummary() };
      }
      return { ok: false, error: (imp && imp.error) || 'SVG import failed' };
    }

  async _promptSaveProjectFile() {
      const targetProj = (typeof ClientApp !== 'undefined' && ClientApp.getTargetProject) ? ClientApp.getTargetProject() : 'Luno';
      const slug = (this.model.doc.stage.name || 'artwork').toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
      const defaultPath = this.lastSavePath || `assets/${slug}.svg`;

      const chosen = await this._showModal({
        title: '💾 Save SVG to Project',
        badge: `Project: ${targetProj}`,
        message: 'Save a clean standalone .svg or a full lossless .svglab.json project file.',
        input: defaultPath,
        placeholder: 'assets/artwork.svg',
        quickChips: [
          { label: '.svg (Clean)', apply: (v) => v.replace(/(?:\.svglab\.json|\.json|\.svg)$/i, '') + '.svg' },
          { label: '.svglab.json (Full State)', apply: (v) => v.replace(/(?:\.svglab\.json|\.json|\.svg)$/i, '') + '.svglab.json' }
        ],
        extraAction: '⬇ Download .svg',
        confirmLabel: `💾 Save to [${targetProj}]`
      });
      if (!chosen) return;

      if (typeof chosen === 'object' && chosen.extra) {
        const svg = this.getSvg();
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = (chosen.value || `${slug}.svg`).split('/').pop();
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this._setStatus(`Downloaded ${a.download}`, '#34d399');
        return;
      }

      const res = await this.saveToProject(String(chosen).trim());
      if (!res.ok) this._setStatus(`Save failed: ${res.error}`, '#f87171');
    }

  async _promptOpenProjectFile() {
      const targetProj = (typeof ClientApp !== 'undefined' && ClientApp.getTargetProject) ? ClientApp.getTargetProject() : 'Luno';
      let matches = [];
      try {
        if (typeof LunoApiClient !== 'undefined' && LunoApiClient.fetchFsListRecursive) {
          const ls = await LunoApiClient.fetchFsListRecursive('', targetProj);
          matches = (ls && ls.items ? ls.items : [])
            .map(it => it.relativePath || it.name)
            .filter(p => /\.(?:svg|svglab\.json)$/i.test(p))
            .slice(0, 20);
        }
      } catch (_) {}

      const chosen = await this._showModal({
        title: '📂 Open SVG / Project File',
        badge: `Project: ${targetProj}`,
        message: matches.length
          ? 'Click any file below to open immediately, or enter a path:'
          : 'Enter an .svg or .svglab.json path inside the active project:',
        input: this.lastSavePath || matches[0] || '',
        placeholder: 'assets/artwork.svg',
        pickList: matches,
        confirmLabel: '📂 Open'
      });
      if (!chosen || !String(chosen).trim()) return;
      const res = await this.loadFromProject(String(chosen).trim());
      if (!res.ok) this._setStatus(`Open failed: ${res.error}`, '#f87171');
    }
  async stageDigestToOutbox(customTitle = '', opts = {}) {
      if (typeof OutboxQueue === 'undefined' || !OutboxQueue.addBundle) {
        this._setStatus('OutboxQueue unavailable.', '#f87171');
        return { ok: false, error: 'OutboxQueue unavailable' };
      }
      const vid = opts.viewId || this.state.viewId;
      const v = this.model.doc.views[vid] || this.model.doc.views.full;
      const isZoomed = vid !== 'full' || (v.w < this.model.doc.stage.width * 0.95 || v.h < this.model.doc.stage.height * 0.95);
      const regionColors = this.refImage
        ? this.sampleRegion(v.x, v.y, v.w, v.h, { maxColors: 10 })
        : null;
      const mismatch = (this.refImage && this.model.doc.layers.length > 0)
        ? await this.computeMismatch(vid, { cols: 4, rows: 4 })
        : null;
      const pad = Math.max(8, Math.round(Math.max(v.w, v.h) * 0.04));
      const overlappingElements = typeof this.model.getElementsInBounds === 'function'
        ? this.model.getElementsInBounds(v, { pad, includeAttrs: isZoomed || opts.includeElementAttrs === true })
        : [];

      const scr = 'scr' + 'ipt';
      const digest = {
        _protocol: `Luno SVG Lab live focus session. Emit <${scr} type="application/json" data-action="svg-patch" data-view="${vid}">{...}</${scr}> inside one html fence to patch live with zero refresh.`,
        stage: this.model.doc.stage,
        focusView: {
          id: v.id,
          label: v.label,
          x: v.x,
          y: v.y,
          w: v.w,
          h: v.h,
          grid: `${v.majorStep}/${v.minorStep}`
        },
        diffAlgo: this.state.diffAlgo === 'signed'
          ? '±Signed (Black=match, Red=+SVG brighter/extra, Cyan=-Ref darker/missing, Magenta=hue)'
          : 'ΔRGB-Boost (Black=match |Δ|<=4, channel glow = 255*((|Δc|-4)/180)^0.65)',
        palette: this.model.doc.palette,
        pinnedPoint: this.lastPicked || null,
        boxDominantColors: regionColors && regionColors.ok ? regionColors.colors : null,
        mismatch: mismatch && mismatch.ok ? {
          matchPct: mismatch.matchPct,
          meanDelta: mismatch.meanDelta,
          hotspots: mismatch.hotspots
        } : null,
        overlappingElements: overlappingElements,
        layersSummary: this.model.getSummary().layers
      };

      const title = customTitle || `🎯 SVG Focus Digest: ${this.model.doc.stage.name} [${v.label || vid} ${v.x},${v.y} ${v.w}×${v.h}]`;
      OutboxQueue.addBundle(title, JSON.stringify(digest, null, 2), {
        priority: 'high',
        type: 'llm-request',
        meta: { fromLlm: true, unread: true, category: 'svg-lab' }
      });

      const obCard = typeof document !== 'undefined' ? document.querySelector('.outbox-card') : null;
      if (obCard && typeof LunoAnimationEngine !== 'undefined') {
        LunoAnimationEngine.pulseTarget(obCard, { color: '#00f2fe', glowColor: 'rgba(0, 242, 254, 0.85)' });
      }

      if (!opts.silent) {
        this._setStatus(`Staged Focus Digest (${overlappingElements.length} shapes in box) to Outbox!`, '#34d399');
        if (typeof ClientApp !== 'undefined' && ClientApp.showToast) {
          ClientApp.showToast('Staged SVG Focus JSON Digest to Outbox!', 'success', '📤');
        }
      }
      return { ok: true, digest };
    }

  async newProject(opts = {}) {
      if (!opts.force && (this.model.doc.layers.length > 0 || this.refImage)) {
        const ok = await this._showModal({
          title: '✨ Start Brand-New SVG?',
          message: 'This clears all current SVG layers, crop views, and the cached reference image.',
          confirmLabel: '✨ Start Fresh',
          danger: true
        });
        if (!ok) return { ok: false, cancelled: true };
      }
      this.refImage = null;
      this.refDataUrl = null;
      this.refSamplerCanvas = null;
      this.refSamplerCtx = null;
      this._vecRefDirty = true;
      this.lastPicked = null;
      this.lastSavePath = null;
      this._lastAnalysis = null;
      this._lastMismatch = null;
      this.state.viewId = 'full';
      this.state.showRef = true;
      this.state.showArt = true;
      this.state.showGrid = true;
      this.state.outlineOnly = true;
      this.state.diffMode = false;
      this.state.sideBySide = false;
      this.state.quadMode = false;
      for (const k of ['showRef', 'showArt', 'showGrid', 'outlineOnly', 'diffMode', 'sideBySide', 'quadMode']) {
        if (this._toggleInputs?.[k]) this._toggleInputs[k].checked = Boolean(this.state[k]);
      }
      this.model.reset({});
      if (this.hudRefInfoEl) {
        this.hudRefInfoEl.textContent = 'Ref: None';
        this.hudRefInfoEl.style.color = '#94a3b8';
      }
      if (this.hudPinnedEl) {
        this.hudPinnedEl.textContent = 'Click to pin • Drag box to Focus Zoom';
        this.hudPinnedEl.style.color = '#94a3b8';
      }
      try {
        await this._idbSet('refImageDataUrl', null);
        await this._idbSet('activeDocJson', null);
      } catch (_) {}
      this._renderViewButtons();
      this._renderLayersPanel();
      this._renderStage();
      this._setStatus('Started a brand-new SVG project — drop or Ctrl+V your reference image!', '#34d399');
      return { ok: true };
    }
  async renderPixelDiffCanvas(viewId, opts = {}) {
      const vid = viewId || this.state.viewId;
      const v = this.model.doc.views[vid] || this.model.doc.views.full;
      const outW = Math.max(64, Math.min(1600, Number(opts.outWidth || v.exportWidth || 1140)));
      const algo = opts.algo || this.state.diffAlgo || 'rgb-boost';
      const noiseFloor = typeof opts.noiseFloor === 'number' ? opts.noiseFloor : 4;
      const pxThresh = typeof opts.pixelThreshold === 'number' ? opts.pixelThreshold : 24;

      const refCanvas = await this.renderViewToCanvas(vid, {
        noHeader: true,
        outWidth: outW,
        forceRef: true,
        forceDim: 0,
        forceArt: false,
        forceGuides: false,
        forceGrid: false,
        forceDiff: false
      });
      const svgCanvas = await this.renderViewToCanvas(vid, {
        noHeader: true,
        outWidth: outW,
        forceRef: false,
        forceDim: 0,
        forceArt: true,
        forceGuides: false,
        forceGrid: false,
        forceOutline: false,
        forceDiff: false,
        forceArtOpacity: 1
      });

      const cw = refCanvas.width;
      const ch = refCanvas.height;
      const refData = refCanvas.getContext('2d').getImageData(0, 0, cw, ch).data;
      const svgData = svgCanvas.getContext('2d').getImageData(0, 0, cw, ch).data;

      const diffCanvas = document.createElement('canvas');
      diffCanvas.width = cw;
      diffCanvas.height = ch;
      const dCtx = diffCanvas.getContext('2d');
      const outImg = dCtx.createImageData(cw, ch);
      const out = outImg.data;

      const boost = (val) => {
        if (val <= noiseFloor) return 0;
        const norm = Math.min(1, (val - noiseFloor) / 180);
        return Math.min(255, Math.round(255 * Math.pow(norm, 0.65)));
      };

      let totalDelta = 0;
      let mismatchPx = 0;
      const totalPx = cw * ch;

      for (let i = 0; i < refData.length; i += 4) {
        const dr = svgData[i] - refData[i];
        const dg = svgData[i + 1] - refData[i + 1];
        const db = svgData[i + 2] - refData[i + 2];

        const adR = Math.abs(dr);
        const adG = Math.abs(dg);
        const adB = Math.abs(db);
        const meanAbs = (adR + adG + adB) / 3;

        totalDelta += meanAbs;
        if (meanAbs > pxThresh) mismatchPx++;

        if (adR <= noiseFloor && adG <= noiseFloor && adB <= noiseFloor) {
          out[i] = 0;
          out[i + 1] = 0;
          out[i + 2] = 0;
          out[i + 3] = 255;
          continue;
        }

        if (algo === 'signed') {
          const dL = 0.299 * dr + 0.587 * dg + 0.114 * db;
          const absL = Math.abs(dL);
          const chroma = Math.max(0, Math.max(adR, adG, adB) - absL * 0.75);
          if (absL > noiseFloor) {
            const vMag = boost(absL);
            if (dL > 0) {
              out[i] = vMag;
              out[i + 1] = Math.round(vMag * 0.28);
              out[i + 2] = Math.round(boost(chroma) * 0.25);
            } else {
              out[i] = Math.round(boost(chroma) * 0.25);
              out[i + 1] = Math.round(vMag * 0.78);
              out[i + 2] = vMag;
            }
          } else {
            const cMag = boost(chroma);
            out[i] = Math.round(cMag * 0.88);
            out[i + 1] = 0;
            out[i + 2] = cMag;
          }
          out[i + 3] = 255;
        } else {
          out[i] = boost(adR);
          out[i + 1] = boost(adG);
          out[i + 2] = boost(adB);
          out[i + 3] = 255;
        }
      }

      dCtx.putImageData(outImg, 0, 0);

      return {
        ok: true,
        canvas: diffCanvas,
        algo,
        matchPct: Number((100 - (mismatchPx / Math.max(1, totalPx)) * 100).toFixed(1)),
        meanDelta: Number((totalDelta / Math.max(1, totalPx)).toFixed(1))
      };
    }

  async _updateLiveDiffImage(view, seq) {
      if (!this.refImage) return;
      try {
        const previewW = this.state.quadMode
          ? Math.min(560, Math.max(260, Math.round(view.w)))
          : Math.min(760, Math.max(320, Math.round(view.w)));
        const res = await this.renderPixelDiffCanvas(view.id, {
          outWidth: previewW,
          algo: this.state.diffAlgo
        });
        if (seq !== this._diffRenderSeq) return;
        const imgEl = this.stageInner?.querySelector('#live-diff-img');
        if (imgEl && res && res.canvas) {
          imgEl.setAttribute('href', res.canvas.toDataURL('image/png'));
        }
        const hdrEl = this.stageInner?.querySelector('#lsl-quad-diff-hdr');
        const algoShort = res.algo === 'signed' ? '±Signed' : 'ΔRGB';
        if (hdrEl) {
          hdrEl.textContent = `4. DIFF (${algoShort} • ${res.matchPct}% • Δ${res.meanDelta})`;
        }
        const algoTag = res.algo === 'signed' ? '±Signed (Red=extra, Cyan=missing)' : 'ΔRGB Boost (Black=match)';
        this._setStatus(`Diff [${algoTag}] — Match: ${res.matchPct}% • Mean Δ${res.meanDelta}`, res.matchPct >= 90 ? '#34d399' : '#38bdf8');
      } catch (err) {
        if (seq === this._diffRenderSeq) {
          this._setStatus(`Diff render error: ${err.message}`, '#f87171');
        }
      }
    }

  async renderQuadToCanvas(viewId, opts = {}) {
      const vid = viewId || this.state.viewId;
      const v = this.model.doc.views[vid] || this.model.doc.views.full;
      const aspect = v.h / v.w;
      let panelW = opts.panelWidth || 720;
      let panelH = Math.round(panelW * aspect);
      const maxPanelH = opts.maxPanelHeight || 720;
      if (panelH > maxPanelH) {
        panelH = maxPanelH;
        panelW = Math.max(160, Math.round(panelH / aspect));
      }

      const diffAlgo = opts.diffAlgo || this.state.diffAlgo || 'rgb-boost';
      const showGrid = opts.forceGrid !== undefined ? opts.forceGrid : this.state.showGrid;
      const showGuides = opts.forceGuides !== undefined ? opts.forceGuides : this.state.showGuides;
      const dimPct = opts.forceDim !== undefined ? opts.forceDim : this.state.dimRef;

      const pRef = await this.renderViewToCanvas(vid, {
        noHeader: true, outWidth: panelW, forceRef: true, forceDim: 0, forceArt: false, forceGuides: false, forceGrid: showGrid, forceDiff: false
      });
      const pSvg = await this.renderViewToCanvas(vid, {
        noHeader: true, outWidth: panelW, forceRef: false, forceDim: 0, forceArt: true, forceGuides: showGuides, forceGrid: showGrid, forceOutline: false, forceDiff: false, forceArtOpacity: 1
      });
      const pOut = await this.renderViewToCanvas(vid, {
        noHeader: true, outWidth: panelW, forceRef: true, forceDim: dimPct, forceArt: true, forceGuides: showGuides, forceGrid: showGrid, forceOutline: true, forceDiff: false, forceArtOpacity: 1
      });

      let diffStats = null;
      let pDiff = null;
      if (this.refImage) {
        diffStats = await this.renderPixelDiffCanvas(vid, { outWidth: panelW, algo: diffAlgo });
        pDiff = document.createElement('canvas');
        pDiff.width = pRef.width;
        pDiff.height = pRef.height;
        const dCtx = pDiff.getContext('2d');
        dCtx.drawImage(diffStats.canvas, 0, 0, pDiff.width, pDiff.height);
        if (showGrid) {
          const gSvg = this.model.buildCompositeSvg({ view: v, showArt: false, showGuides: false, showGrid: true, includeBg: false });
          const gImg = await this._svgStringToImage(gSvg);
          dCtx.drawImage(gImg, 0, 0, pDiff.width, pDiff.height);
        }
      } else {
        pDiff = document.createElement('canvas');
        pDiff.width = pRef.width;
        pDiff.height = pRef.height;
        const dCtx = pDiff.getContext('2d');
        dCtx.fillStyle = '#000000';
        dCtx.fillRect(0, 0, pDiff.width, pDiff.height);
      }

      const topBannerH = 32;
      const subHdrH = 22;
      const gap = 8;
      const pw = pRef.width;
      const ph = pRef.height;

      const out = document.createElement('canvas');
      out.width = pw * 2 + gap;
      out.height = topBannerH + (subHdrH + ph) * 2 + gap;
      const ctx = out.getContext('2d');

      ctx.fillStyle = '#070a10';
      ctx.fillRect(0, 0, out.width, out.height);

      // Master banner
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, out.width, topBannerH);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      const matchTxt = diffStats ? `  |  Match ${diffStats.matchPct}% (Δ${diffStats.meanDelta})` : '';
      ctx.fillText(
        `QUAD: ${(v.label || v.id).toUpperCase()} [x:${v.x}..${v.x + v.w}, y:${v.y}..${v.y + v.h}] (${v.w}×${v.h})  |  ${this.model.doc.stage.stageLabel}  |  Grid(${v.majorStep}/${v.minorStep})${matchTxt}`,
        10,
        21
      );

      const algoDesc = diffAlgo === 'signed'
        ? '±Signed (Black=Match, Red=+SVG, Cyan=-Ref)'
        : 'ΔRGB-Boost (Black=Match, Channel=Error)';

      const panels = [
        { title: '1. REFERENCE', canvas: pRef, col: 0, row: 0 },
        { title: '2. SVG OUTPUT', canvas: pSvg, col: 1, row: 0 },
        { title: `3. OUTLINE OVERLAY (Dim ${dimPct}%)`, canvas: pOut, col: 0, row: 1 },
        { title: `4. PIXEL DIFF — ${algoDesc}`, canvas: pDiff, col: 1, row: 1 }
      ];

      for (const p of panels) {
        const px = p.col * (pw + gap);
        const py = topBannerH + p.row * (subHdrH + ph + gap);
        ctx.fillStyle = '#141a24';
        ctx.fillRect(px, py, pw, subHdrH);
        ctx.fillStyle = '#93c5fd';
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(p.title, px + 8, py + 15);
        ctx.drawImage(p.canvas, px, py + subHdrH);
      }

      return { canvas: out, view: v, diffStats };
    }

  async copyQuad(viewId) {
      try {
        const vid = viewId || this.state.viewId;
        const res = await this.renderQuadToCanvas(vid);
        const mTxt = res.diffStats ? ` • Match ${res.diffStats.matchPct}%` : '';
        await this._copyCanvasToClipboard(
          res.canvas,
          `Copied 2×2 Quad "${vid}" (${res.canvas.width}×${res.canvas.height}${mTxt}) to clipboard!`
        );
        return res;
      } catch (err) {
        this._setStatus(`Quad copy failed: ${err.message}`, '#f87171');
        return null;
      }
    }

  async captureFocus(viewId, opts = {}) {
      try {
        const vid = viewId || this.state.viewId;
        const v = this.model.doc.views[vid] || this.model.doc.views.full;
        this._setStatus(`Capturing 2×2 Focus Quad [${v.x}..${v.x + v.w}, ${v.y}..${v.y + v.h}] + Outbox JSON...`, '#38bdf8');

        // 1. Render 2x2 Diagnostic Quad PNG and copy to clipboard
        const quadRes = await this.renderQuadToCanvas(vid, opts);
        let clipOk = false;
        try {
          const blob = await new Promise((resolve) => quadRes.canvas.toBlob(resolve, 'image/png'));
          if (blob && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            clipOk = true;
          }
        } catch (_) {}

        // 2. Stage scoped Focus JSON Digest (bounds, colors, hotspots, overlapping elements) into Luno Outbox
        const outboxRes = await this.stageDigestToOutbox(
          `🎯 Focus [${v.label || vid}] ${this.model.doc.stage.name} (${v.x},${v.y} ${v.w}×${v.h})`,
          { viewId: vid, includeElementAttrs: true, silent: true }
        );

        const mTxt = quadRes.diffStats ? ` • Match ${quadRes.diffStats.matchPct}%` : '';
        const shapeCnt = outboxRes?.digest?.overlappingElements?.length || 0;
        const msg = clipOk
          ? `🎯 Focus Quad PNG copied to Clipboard (${quadRes.canvas.width}×${quadRes.canvas.height}${mTxt}) + ${shapeCnt} box shapes staged in Outbox!`
          : `📤 Focus JSON staged in Outbox (${shapeCnt} shapes) — clipboard PNG blocked; use 📋 Copy Image.`;

        this._setStatus(msg, clipOk ? '#34d399' : '#fbbf24');
        if (typeof ClientApp !== 'undefined' && ClientApp.showToast) {
          ClientApp.showToast(
            clipOk ? `Quad PNG → Clipboard + Focus JSON → Outbox (${mTxt.replace(/^ • /, '') || 'ready'})` : 'Focus JSON staged in Outbox!',
            clipOk ? 'success' : 'info',
            '🎯'
          );
        }
        return { ok: true, clipOk, outboxOk: Boolean(outboxRes?.ok), view: v, diffStats: quadRes.diffStats, digest: outboxRes?.digest };
      } catch (err) {
        this._setStatus(`Focus Capture failed: ${err.message}`, '#f87171');
        return { ok: false, error: err.message };
      }
    }

  _buildTraceBar() {
      const mk = (...a) => this._mk(...a);
      this._vecPresetBtns = {};

      const presetGrp = mk('div', { className: 'lsl-grp' },
        mk('span', { className: 'lsl-lbl', style: { color: '#c4b5fd' } }, '⚡ Vectorizer:')
      );
      for (const [id, label] of [['flat', 'Flat / AI'], ['photo', 'Photo']]) {
        const btn = mk('button', {
          className: `lsl-btn${this._vecPreset === id ? ' active' : ''}`,
          onclick: () => {
            this._vecPreset = id;
            Object.entries(this._vecPresetBtns).forEach(([k, el]) => el.classList.toggle('active', k === id));
            this._vecOptions = id === 'photo'
              ? { preset: 'photo', scale: this._vecOptions.scale || 2, detail: 0.45, merge: { minArea: 20 } }
              : { preset: 'flat', scale: this._vecOptions.scale || 2, detail: 0.65, merge: { minArea: 8 } };
            this._syncTraceBarUI();
            this._scheduleAutoTraceUpdate(this._vecOptions, 20);
          }
        }, label);
        this._vecPresetBtns[id] = btn;
        presetGrp.appendChild(btn);
      }

      this.vecDetailLbl = mk('span', { style: { color: '#c4b5fd', fontWeight: '700', minWidth: '40px' } }, `${Math.round(this._vecOptions.detail * 100)}%`);
      this.vecDetailSlider = mk('input', {
        type: 'range', min: 0, max: 1, step: 0.02, value: this._vecOptions.detail,
        style: { width: '130px', accentColor: '#a78bfa' },
        oninput: (e) => {
          const d = Number(e.target.value);
          this._vecOptions.detail = d;
          this.vecDetailLbl.textContent = `${Math.round(d * 100)}%`;
          this._scheduleAutoTraceUpdate({ detail: d }, 55);
        }
      });

      this.vecMinAreaLbl = mk('span', { style: { color: '#94a3b8' } }, `${this._vecOptions.merge.minArea}px`);
      this.vecMinAreaSlider = mk('input', {
        type: 'range', min: 0, max: 60, step: 2, value: this._vecOptions.merge.minArea,
        style: { width: '64px', accentColor: '#a78bfa' },
        oninput: (e) => {
          const ma = Number(e.target.value);
          this._vecOptions.merge = Object.assign({}, this._vecOptions.merge, { minArea: ma });
          this.vecMinAreaLbl.textContent = `${ma}px`;
          this._scheduleAutoTraceUpdate({ merge: { minArea: ma } }, 90);
        }
      });

      this.vecScaleSel = mk('select', {
        style: {
          background: '#1e293b', color: '#e2e8f0', border: '1px solid #4c1d95',
          borderRadius: '4px', fontSize: '10px', fontFamily: 'ui-monospace, monospace', padding: '2px 4px'
        },
        onchange: (e) => {
          const sc = Number(e.target.value);
          this._vecOptions.scale = sc;
          this._scheduleAutoTraceUpdate({ scale: sc }, 30);
        }
      },
        mk('option', { value: '1', selected: this._vecOptions.scale === 1 }, '1×'),
        mk('option', { value: '2', selected: this._vecOptions.scale === 2 }, '2×')
      );

      this.vecStatsPill = mk('span', { className: 'lsl-pill', style: { color: '#c4b5fd', borderColor: '#5b21b6' } }, 'Idle');

      const bar = mk('div', {
        className: 'lsl-bar sub',
        style: { display: 'none', background: '#131024', borderBottomColor: '#4c1d95' }
      },
        presetGrp,
        mk('div', { className: 'lsl-grp', style: { borderColor: '#4c1d95' } },
          mk('label', { className: 'lsl-slider' }, ['Detail:', this.vecDetailSlider, this.vecDetailLbl]),
          mk('label', { className: 'lsl-slider' }, ['MinArea:', this.vecMinAreaSlider, this.vecMinAreaLbl]),
          mk('label', { className: 'lsl-slider' }, ['Scale:', this.vecScaleSel])
        ),
        mk('div', { className: 'lsl-grp', style: { borderColor: '#4c1d95' } },
          mk('button', {
            className: 'lsl-btn',
            style: { background: '#6d28d9', borderColor: '#a78bfa', color: '#fff' },
            onclick: () => this.autoTrace(this._vecOptions)
          }, '⚡ Trace Now'),
          this.vecStatsPill,
          mk('button', {
            className: 'lsl-btn',
            style: { padding: '2px 6px' },
            title: 'Hide Auto-Trace bar',
            onclick: () => {
              this._traceBarOpen = false;
              this.traceBarEl.style.display = 'none';
              this._fitStageInner();
            }
          }, '✕')
        )
      );
      return bar;
    }

  _syncTraceBarUI() {
      if (this.vecDetailSlider) {
        this.vecDetailSlider.value = this._vecOptions.detail;
        this.vecDetailLbl.textContent = `${Math.round(this._vecOptions.detail * 100)}%`;
      }
      if (this.vecMinAreaSlider && this._vecOptions.merge) {
        this.vecMinAreaSlider.value = this._vecOptions.merge.minArea;
        this.vecMinAreaLbl.textContent = `${this._vecOptions.merge.minArea}px`;
      }
      if (this.vecScaleSel) {
        this.vecScaleSel.value = String(this._vecOptions.scale || 2);
      }
    }

  async ensureVectorizerLoaded() {
      const load = async (rel, globalName) => {
        if (typeof globalThis[globalName] !== 'undefined') return;
        const primary = LunoSvgLab._resolveUrl(rel);
        try {
          await LunoSvgLab._loadScript(primary);
        } catch (err) {
          const fallback = 'https://karmatics.github.io/' + rel;
          if (primary !== fallback) await LunoSvgLab._loadScript(fallback);
          else throw err;
        }
      };
      await load('Vectorizer/js/core/VectorizerOptions.js', 'VectorizerOptions');
      await load('Vectorizer/js/core/VectorizerClient.js', 'VectorizerClient');
      if (!this._vecClient) {
        this._vecClient = new globalThis.VectorizerClient({
          workerUrl: LunoSvgLab._resolveUrl('Vectorizer/js/core/VectorizerWorker.js')
        });
      }
      return this._vecClient;
    }

  async _toggleAutoTraceBar() {
      this._traceBarOpen = !this._traceBarOpen;
      if (this.traceBarEl) {
        this.traceBarEl.style.display = this._traceBarOpen ? 'flex' : 'none';
        this._fitStageInner();
      }
      if (this._traceBarOpen && this.refImage && this._vecRefDirty) {
        await this.autoTrace(this._vecOptions);
      } else if (this._traceBarOpen && !this.refImage) {
        this._setStatus('Load or paste a reference image first, then click ⚡ Trace Now.', '#fbbf24');
      }
    }

  async autoTrace(opts = null) {
      if (!this.refImage || !this.refSamplerCtx) {
        this._setStatus('Load or paste a reference image before running ⚡ Auto-Trace.', '#f87171');
        return { ok: false, error: 'No reference image loaded' };
      }
      if (this.traceBarEl && !this._traceBarOpen) {
        this._traceBarOpen = true;
        this.traceBarEl.style.display = 'flex';
        this._fitStageInner();
      }

      try {
        const client = await this.ensureVectorizerLoaded();
        if (opts && typeof opts === 'object') {
          this._vecOptions = Object.assign({}, this._vecOptions, opts);
          if (opts.preset) {
            this._vecPreset = opts.preset;
            Object.entries(this._vecPresetBtns || {}).forEach(([k, el]) => el.classList.toggle('active', k === opts.preset));
          }
          this._syncTraceBarUI();
        }

        const w = this.refSamplerCanvas.width;
        const h = this.refSamplerCanvas.height;
        const imgData = this.refSamplerCtx.getImageData(0, 0, w, h);

        this._vecUndoRecorded = false;
        this._setStatus('⚡ Vectorizing reference image in background worker...', '#a78bfa');
        if (this.vecStatsPill) this.vecStatsPill.textContent = 'Running...';

        const res = await client.vectorize(imgData, this._vecOptions, (p) => {
          if (this.vecStatsPill) {
            this.vecStatsPill.textContent = p.stage === 'done' ? 'Done' : `${p.stage} (${Math.round(p.fraction * 100)}%)`;
          }
        });
        if (!res || res.stale || !res.svg) return { ok: false, stale: true };

        this._vecRefDirty = false;
        this._applyAutoTraceResult(res.svg, res.stats, true);
        return { ok: true, stats: res.stats };
      } catch (err) {
        if (this.vecStatsPill) this.vecStatsPill.textContent = 'Error';
        this._setStatus(`Auto-Trace failed: ${err.message}`, '#f87171');
        return { ok: false, error: err.message };
      }
    }

  _scheduleAutoTraceUpdate(patch, delayMs = 55) {
      if (!this.refImage) return;
      clearTimeout(this._vecTimer);
      this._vecTimer = setTimeout(async () => {
        if (this._vecRefDirty || !this._vecClient) {
          await this.autoTrace(this._vecOptions);
          return;
        }
        try {
          const res = await this._vecClient.update(patch, (p) => {
            if (this.vecStatsPill) this.vecStatsPill.textContent = p.stage === 'done' ? 'Done' : `${p.stage}...`;
          });
          if (!res || res.stale || !res.svg) return;
          this._applyAutoTraceResult(res.svg, res.stats, !this._vecUndoRecorded);
        } catch (err) {
          this._setStatus(`Auto-Trace update failed: ${err.message}`, '#f87171');
        }
      }, delayMs);
    }

  _applyAutoTraceResult(svg, stats, recordUndo) {
      const imp = this.model.importSvgString(svg, { recordUndo: Boolean(recordUndo), silent: true, replace: true });
      if (recordUndo) this._vecUndoRecorded = true;
      const label = stats ? `Auto-Traced (${stats.pathCount} paths)` : 'Auto-Traced';
      this.model.applyPatch({ stage: { stageLabel: label } }, { recordUndo: false, silent: false });
      this._flashStagePulse();
      if (stats) {
        const pillTxt = `${stats.totalMs}ms (${stats.firstStageRun}) • ${stats.pathCount}p / ${stats.segmentCount}s`;
        if (this.vecStatsPill) this.vecStatsPill.textContent = pillTxt;
        this._setStatus(`⚡ Vectorized: ${stats.pathCount} paths, ${stats.segmentCount} segs in ${stats.totalMs}ms — drag Detail or zoom with Focus Quad!`, '#34d399');
      }
      return imp;
    }

  _showModal(opts = {}) {
      const mk = (...a) => this._mk(...a);
      return new Promise((resolve) => {
        const overlay = mk('div', {
          style: {
            position: 'fixed', inset: '0', zIndex: '1000000',
            background: 'rgba(5, 9, 18, 0.78)', backdropFilter: 'blur(3px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px'
          },
          onclick: (e) => { if (e.target === overlay) finish(null); }
        });

        let inputEl = null;
        const finish = (val) => {
          window.removeEventListener('keydown', onKey);
          if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
          resolve(val);
        };
        const onKey = (e) => {
          if (e.key === 'Escape') finish(null);
          else if (e.key === 'Enter' && opts.confirmOnEnter !== false) {
            finish(inputEl ? inputEl.value.trim() : true);
          }
        };
        window.addEventListener('keydown', onKey);

        const children = [
          mk('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
            mk('span', { style: { fontWeight: '800', fontSize: '14px', color: opts.danger ? '#fca5a5' : '#38bdf8' } }, opts.title || 'SVG Lab'),
            opts.badge ? mk('span', { className: 'lsl-pill' }, opts.badge) : null
          )
        ];

        if (opts.message) {
          children.push(mk('div', { style: { fontSize: '12px', color: '#cbd5e1', lineHeight: '1.45' } }, opts.message));
        }

        if (opts.input !== undefined) {
          inputEl = mk('input', {
            type: 'text',
            value: String(opts.input || ''),
            placeholder: opts.placeholder || '',
            style: {
              width: '100%', padding: '8px 10px', borderRadius: '6px',
              background: '#0b0f17', color: '#f8fafc', border: '1px solid #38bdf8',
              fontFamily: 'ui-monospace, monospace', fontSize: '12px', boxSizing: 'border-box'
            }
          });
          children.push(inputEl);
        }

        if (Array.isArray(opts.quickChips) && opts.quickChips.length && inputEl) {
          const chipRow = mk('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '5px' } });
          for (const chip of opts.quickChips) {
            chipRow.appendChild(mk('button', {
              className: 'lsl-btn',
              style: { fontSize: '10px', padding: '3px 7px' },
              onclick: () => {
                inputEl.value = chip.apply(inputEl.value);
                inputEl.focus();
              }
            }, chip.label));
          }
          children.push(chipRow);
        }

        if (Array.isArray(opts.pickList) && opts.pickList.length) {
          const listBox = mk('div', {
            style: {
              maxHeight: '190px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px',
              background: '#0b0f17', border: '1px solid #243044', borderRadius: '6px', padding: '6px'
            }
          });
          for (const item of opts.pickList) {
            listBox.appendChild(mk('button', {
              className: 'lsl-btn',
              style: { textAlign: 'left', display: 'flex', justifyContent: 'space-between', width: '100%', padding: '5px 8px' },
              onclick: () => finish(item)
            }, item));
          }
          children.push(listBox);
        }

        const btnRow = mk('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' } },
          mk('button', {
            className: 'lsl-btn',
            onclick: () => finish(null)
          }, opts.cancelLabel || 'Cancel'),
          opts.extraAction ? mk('button', {
            className: 'lsl-btn secondary',
            onclick: () => {
              const v = inputEl ? inputEl.value.trim() : true;
              finish({ extra: true, value: v });
            }
          }, opts.extraAction) : null,
          mk('button', {
            className: `lsl-btn ${opts.danger ? 'danger' : 'primary'}`,
            onclick: () => finish(inputEl ? inputEl.value.trim() : true)
          }, opts.confirmLabel || 'OK')
        );
        children.push(btnRow);

        const card = mk('div', {
          style: {
            width: 'min(460px, 94vw)', background: '#111622', color: '#e2e8f0',
            border: `1px solid ${opts.danger ? '#ef4444' : '#38bdf8'}`, borderRadius: '10px',
            padding: '14px 16px', boxShadow: '0 20px 55px rgba(0,0,0,0.65)',
            display: 'flex', flexDirection: 'column', gap: '10px',
            fontFamily: 'system-ui, -apple-system, sans-serif'
          }
        }, ...children);

        overlay.appendChild(card);
        document.body.appendChild(overlay);
        if (inputEl) {
          setTimeout(() => { inputEl.focus(); inputEl.select(); }, 10);
        }
      });
    }

  async _confirmClearArt() {
      const ok = await this._showModal({
        title: '🗑️ Clear SVG Layers?',
        message: 'Removes all SVG layers and shapes while keeping your loaded reference image intact.',
        confirmLabel: '🗑️ Clear Layers',
        danger: true
      });
      if (!ok) return;
      this.model.applyPatch({
        label: 'Clear Art',
        layers: [],
        layerOrder: [],
        deleteIds: this.model.doc.layers.map(l => l.id)
      });
      this._setStatus('Cleared all SVG layers.');
    }
}

globalThis.LunoSvgLab = LunoSvgLab;
if (typeof window !== 'undefined') window.LunoSvgLab = LunoSvgLab;
if (typeof module !== 'undefined' && module.exports) module.exports = LunoSvgLab;