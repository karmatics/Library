/**
 * CadMidiBridge — Opt-In Hardware-Agnostic MIDI-to-AccuDraw Bridge
 * -----------------------------------------------------------------
 * Built directly on Library/MidiInputHandler.js + Library/MidiControlBridge.js.
 * Respects localStorage['midi-controller-enabled'] === 'true' so users without
 * MIDI hardware are never prompted. Supports 1-click/hold-to-learn binding on
 * ANY knob, fader, jog encoder, wheel, or button (iCON iKeyboard X, DJ-Tech MIX-101, etc.)
 * and persists assignments automatically in localStorage.
 */
class CadMidiBridge {
  static PREF_KEY = 'midi-controller-enabled';

  static isPreferenceEnabled() {
    try {
      return localStorage.getItem(CadMidiBridge.PREF_KEY) === 'true';
    } catch (e) {
      return false;
    }
  }

  static setPreferenceEnabled(enabled) {
    try {
      localStorage.setItem(CadMidiBridge.PREF_KEY, enabled ? 'true' : 'false');
    } catch (e) {}
    if (typeof globalThis.SliderControl !== 'undefined' && typeof globalThis.SliderControl.syncAllDisplay === 'function') {
      try { globalThis.SliderControl.syncAllDisplay(); } catch (e) {}
    }
  }

  static async ensureDeps() {
    const missing = [];
    if (typeof globalThis.MidiInputHandler === 'undefined') missing.push('Library/MidiInputHandler.js');
    if (typeof globalThis.MidiControlBridge === 'undefined') missing.push('Library/MidiControlBridge.js');
    if (missing.length === 0) return true;

    if (typeof globalThis.LunoLoader !== 'undefined' && typeof globalThis.LunoLoader.lazyLoad === 'function') {
      await globalThis.LunoLoader.lazyLoad(missing);
    } else if (typeof globalThis.CadModules !== 'undefined') {
      for (const lib of missing) {
        await globalThis.CadModules._loadScriptOnce({ lib });
      }
    }
    return typeof globalThis.MidiControlBridge !== 'undefined';
  }

  constructor(sliceOrAdapter, options = {}) {
    this.slice = sliceOrAdapter?.adapter ? sliceOrAdapter : null;
    this.adapter = sliceOrAdapter?.adapter || sliceOrAdapter;
    this.options = Object.assign({
      profileId: 'cad_accudraw_universal',
      profileName: 'AccuDraw CAD MIDI',
      onStateChange: null,
      onSetModelOpacity: null,
      onColorChange: null,
      onRadiusChange: null,
      onLineWidthChange: null
    }, options);

    this.bridge = null;
    this.dialog = null;
    this.statusText = CadMidiBridge.isPreferenceEnabled() ? 'MIDI Ready' : 'MIDI Off (opt-in)';
    this.state = {
      hue: 150,
      lineWidth: this.adapter?.lineWidth || 3,
      radiusNorm: 0.24,
      compassScale: 1.0,
      zOffsetDisp: 0,
      modelOpacity: 1.0
    };
    this._planeCycle = ['top', 'front', 'side', 'view'];
    this._planeIdx = 0;
    this._toolCycle = ['path', 'curve', 'capsule', 'arc', 'circle', 'rectangle'];
    this._toolIdx = 0;
    this._rowRefs = new Map();
    this._statusEl = null;
    this._portsEl = null;
  }

  _getUnitInfo() {
    const logic = this.adapter?.accuDrawLogic;
    const scale = logic?.unitScale || 1.0;
    const label = logic?.unitLabel || 'm';
    const maxRadiusDisp = scale <= 0.002 ? 25 : (scale <= 0.03 ? 2.0 : 1.5);
    const zStepDisp = scale <= 0.002 ? 0.5 : (scale <= 0.03 ? 0.05 : 0.05);
    return { scale, label, maxRadiusDisp, zStepDisp };
  }

  _buildControlsSpec() {
    return [
      { id: 'colorHue', kind: 'pot', label: 'Ink Color Hue', defaultValue: 0.42 },
      { id: 'radius', kind: 'fader', label: 'Capsule / Fillet R', defaultValue: 0.24 },
      { id: 'lineWidth', kind: 'fader', label: 'Line Thickness', defaultValue: 0.25 },
      { id: 'compassSize', kind: 'pot', label: 'Compass Size', defaultValue: 0.35 },
      { id: 'accuDrawZ', kind: 'encoder', label: 'AccuDraw Z Depth', bipolar: true, defaultValue: 0.5 },
      { id: 'modelOpacity', kind: 'fader', label: 'Model Opacity', defaultValue: 1.0 },
      { id: 'planeFlip', kind: 'button', label: 'Flip Plane (T/F/S/V)' },
      { id: 'toolNext', kind: 'button', label: 'Next CAD Tool' },
      { id: 'exportJson', kind: 'button', label: 'Export Sketch JSON' }
    ];
  }

  _buildDefaultBindings() {
    // Sensible iCON iKeyboard X defaults (any control can be twisted-to-rebind in 1 click)
    const mk = globalThis.MidiControlBridge?.makeSig;
    if (!mk) return {};
    return {
      [mk(0xb0, 1, 1)]: { controlId: 'radius', kind: 'fader', mode: 'absolute' },       // Mod Wheel -> Radius
      [mk(0xb0, 1, 7)]: { controlId: 'lineWidth', kind: 'fader', mode: 'absolute' },    // Touch Fader -> Line Width
      [mk(0xb0, 1, 60)]: { controlId: 'colorHue', kind: 'encoder', mode: 'relative' },  // Jog Encoder -> Color Hue
      [mk(0xe0, 1, 0)]: { controlId: 'accuDrawZ', kind: 'wheel', mode: 'pitchbend' }    // Pitch Wheel -> AccuDraw Z
    };
  }

  async init(autoConnectIfEnabled = true) {
    const ok = await CadMidiBridge.ensureDeps();
    if (!ok) {
      this.statusText = 'MidiControlBridge unavailable';
      return false;
    }

    if (!this.bridge) {
      this.bridge = new globalThis.MidiControlBridge({
        profileId: this.options.profileId,
        profileName: this.options.profileName,
        controls: this._buildControlsSpec(),
        defaultBindings: this._buildDefaultBindings(),
        claimNotesWhenBound: true,
        priority: 22,
        onStatus: (txt) => {
          this.statusText = txt;
          this._refreshPanel();
        },
        onBindingChange: () => this._refreshPanel(),
        onControlEvent: (evt) => this._handleControlEvent(evt)
      });
    }

    if (autoConnectIfEnabled && CadMidiBridge.isPreferenceEnabled()) {
      await this.bridge.setEnabled(true);
    }
    this._refreshPanel();
    return true;
  }

  async setEnabled(enabled) {
    const next = Boolean(enabled);
    CadMidiBridge.setPreferenceEnabled(next);
    if (!this.bridge && next) {
      await this.init(false);
    }
    if (this.bridge) {
      await this.bridge.setEnabled(next);
    }
    this.statusText = next ? (this.statusText || 'MIDI Connected') : 'MIDI Off (opt-in)';
    this._refreshPanel();
    return next;
  }

  _hslToHex(h, s = 92, l = 56) {
    const hn = ((h % 360) + 360) % 360;
    const sn = s / 100, ln = l / 100;
    const c = (1 - Math.abs(2 * ln - 1)) * sn;
    const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
    const m = ln - c / 2;
    let r = 0, g = 0, b = 0;
    if (hn < 60) { r = c; g = x; }
    else if (hn < 120) { r = x; g = c; }
    else if (hn < 180) { g = c; b = x; }
    else if (hn < 240) { g = x; b = c; }
    else if (hn < 300) { r = x; b = c; }
    else { r = c; b = x; }
    const toH = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return '#' + toH(r) + toH(g) + toH(b);
  }

  _toast(msg) {
    if (typeof globalThis.TentativePointHandler !== 'undefined' && typeof globalThis.TentativePointHandler._showSnapBadge === 'function' && this.adapter) {
      globalThis.TentativePointHandler._showSnapBadge(this.adapter, msg);
    }
  }

  applyParamValue(controlId, normOrDelta, isDelta = false) {
    const adapter = this.adapter;
    if (!adapter) return;
    const u = this._getUnitInfo();

    if (controlId === 'colorHue') {
      if (isDelta) {
        this.state.hue = (this.state.hue + normOrDelta * 8 + 360) % 360;
      } else {
        this.state.hue = Math.max(0, Math.min(360, normOrDelta * 360));
      }
      const hex = this._hslToHex(this.state.hue);
      adapter.setColor?.(hex);
      this.options.onColorChange?.(hex);
      adapter.refreshMousePosition?.();
      this._toast(`MIDI Color ${hex}`);
    } else if (controlId === 'lineWidth') {
      const nextW = isDelta
        ? Math.max(1, Math.min(14, Math.round(this.state.lineWidth + normOrDelta)))
        : Math.max(1, Math.min(14, Math.round(1 + normOrDelta * 13)));
      this.state.lineWidth = nextW;
      adapter.setLineWidth?.(nextW);
      this.options.onLineWidthChange?.(nextW);
      adapter.refreshMousePosition?.();
      this._toast(`MIDI Line Width: ${nextW}px`);
    } else if (controlId === 'radius') {
      const nextNorm = isDelta
        ? Math.max(0, Math.min(1, this.state.radiusNorm + normOrDelta * 0.04))
        : Math.max(0, Math.min(1, normOrDelta));
      this.state.radiusNorm = nextNorm;
      const dispR = Number((nextNorm * u.maxRadiusDisp).toFixed(u.scale <= 0.002 ? 1 : 2));
      const worldR = dispR * u.scale;
      adapter.commandControlValue = worldR;
      if (adapter.activeCommand?.tempElement && adapter.activeCommand.constructor?.name === 'DrawCapsuleCommand') {
        adapter.activeCommand.tempElement.radius = Math.max(0.5 * u.scale, worldR);
      }
      this.options.onRadiusChange?.(dispR, worldR);
      adapter.refreshMousePosition?.();
      this._toast(`MIDI Radius: ${dispR} ${u.label}`);
    } else if (controlId === 'compassSize') {
      const nextS = isDelta
        ? Math.max(0.4, Math.min(2.5, this.state.compassScale + normOrDelta * 0.08))
        : (0.4 + Math.max(0, Math.min(1, normOrDelta)) * 2.1);
      this.state.compassScale = Number(nextS.toFixed(2));
      if (adapter.accuDraw) {
        adapter.accuDraw.options.userScaleMultiplier = this.state.compassScale;
        adapter.accuDraw.syncScaleToView?.(adapter.view?.camera, true);
      }
      this._toast(`MIDI Compass: ${this.state.compassScale.toFixed(2)}x`);
    } else if (controlId === 'accuDrawZ') {
      const stepDelta = isDelta ? normOrDelta : (normOrDelta - 0.5) * 2;
      if (Math.abs(stepDelta) < 0.04) return;
      const dzDisp = stepDelta * u.zStepDisp;
      const dzWorld = dzDisp * u.scale;
      const zAxis = adapter.rotationMatrix?.[2] || [0, 1, 0];
      const org = adapter.origin || [0, 0, 0];
      adapter.setOrigin?.([
        org[0] + zAxis[0] * dzWorld,
        org[1] + zAxis[1] * dzWorld,
        org[2] + zAxis[2] * dzWorld
      ]);
      this.state.zOffsetDisp = Number((this.state.zOffsetDisp + dzDisp).toFixed(2));
      this._toast(`MIDI Z-Depth: ${this.state.zOffsetDisp >= 0 ? '+' : ''}${this.state.zOffsetDisp} ${u.label}`);
    } else if (controlId === 'modelOpacity') {
      const nextOp = isDelta
        ? Math.max(0, Math.min(1, this.state.modelOpacity + normOrDelta * 0.06))
        : Math.max(0, Math.min(1, normOrDelta));
      this.state.modelOpacity = nextOp;
      this.options.onSetModelOpacity?.(nextOp);
      this._toast(`MIDI Model Opacity: ${Math.round(nextOp * 100)}%`);
    } else if (controlId === 'planeFlip') {
      this._planeIdx = (this._planeIdx + 1) % this._planeCycle.length;
      const pl = this._planeCycle[this._planeIdx];
      adapter.setDrawingPlane?.(pl);
      this._toast(`MIDI Plane: ${pl.toUpperCase()}`);
    } else if (controlId === 'toolNext') {
      this._toolIdx = (this._toolIdx + 1) % this._toolCycle.length;
      const t = this._toolCycle[this._toolIdx];
      if (this.slice?.setTool) this.slice.setTool(t);
      else adapter.setCommandByName?.(t);
      this._toast(`MIDI Tool: ${t.toUpperCase()}`);
    } else if (controlId === 'exportJson') {
      if (typeof adapter.onExportSketchJson === 'function') {
        adapter.onExportSketchJson();
      } else {
        globalThis.CadSketchBridge?.copyPayloadToClipboard?.(adapter);
      }
      this._toast('MIDI Exported Sketch JSON');
    }

    this.options.onStateChange?.(controlId, this.state);
    this._refreshPanel();
  }

  _handleControlEvent(evt) {
    if (!evt || !evt.controlId) return;
    const id = evt.controlId;
    if (evt.kind === 'button') {
      if (evt.pressed === true || evt.value > 0.5) {
        this.applyParamValue(id, 1, false);
      }
      return;
    }
    if (typeof evt.delta === 'number' && evt.delta !== 0) {
      this.applyParamValue(id, evt.delta, true);
    } else if (typeof evt.value === 'number') {
      this.applyParamValue(id, evt.value, false);
    }
  }

  async openPanel() {
    await this.init(false);

    if (this.dialog && this.dialog.element && this.dialog.element.isConnected) {
      this.dialog.element.style.display = 'flex';
      this.dialog.bringToFront?.();
      this._refreshPanel();
      return this;
    }

    if (typeof DomBasics !== 'undefined' && typeof DomBasics.run === 'function') {
      DomBasics.run();
    }

    applyCss(`
      .cmb-wrap { display:flex; flex-direction:column; gap:7px; font-family:monospace; font-size:11px; color:#c9d1d9; }
      .cmb-top { display:flex; align-items:center; justify-content:space-between; gap:6px; padding:6px 8px; border-radius:7px; background:rgba(13,17,23,0.85); border:1px solid #263042; }
      .cmb-list { display:flex; flex-direction:column; gap:5px; }
      .cmb-row { display:grid; grid-template-columns: 1fr auto auto; gap:6px; align-items:center; padding:5px 7px; border-radius:6px; background:rgba(13,17,23,0.72); border:1px solid #21262d; transition:border-color 0.15s; }
      .cmb-row.learning { border-color:#facc15; background:rgba(250,204,21,0.14); }
      .cmb-lbl { display:flex; align-items:center; justify-content:space-between; gap:6px; font-weight:700; color:#e6edf3; }
      .cmb-val { font-size:10px; color:#00f2fe; }
      .cmb-bar { grid-column:1 / -1; height:6px; border-radius:999px; background:#0b0f17; border:1px solid #263042; overflow:hidden; cursor:ew-resize; }
      .cmb-bar-fill { height:100%; background:linear-gradient(90deg, #0284c7, #00f2fe); pointer-events:none; }
      .cmb-sig { font-size:9.5px; color:#8b949e; padding:2px 5px; border-radius:4px; background:#0b0f17; border:1px solid #263042; }
      .cmb-btn { padding:3px 7px; border-radius:5px; border:1px solid #30363d; background:#161b22; color:#c9d1d9; font-family:monospace; font-size:10px; font-weight:700; cursor:pointer; }
      .cmb-btn:hover { border-color:#00f2fe; color:#fff; }
      .cmb-btn.active { border-color:#facc15; color:#fde047; background:rgba(250,204,21,0.18); }
      .cmb-btn.primary { border-color:#2ea043; background:#196c2e; color:#fff; }
      .cmb-foot { display:flex; gap:5px; flex-wrap:wrap; }
      .cmb-status { font-size:10px; color:#7ee787; padding:4px 6px; border-radius:5px; background:rgba(13,17,23,0.75); border:1px solid #21262d; }
    `, 'cad-midi-bridge-styles');

    const root = makeElement('div', { className: 'cmb-wrap' });

    const enableChk = makeElement('input', {
      type: 'checkbox',
      checked: CadMidiBridge.isPreferenceEnabled(),
      style: { accentColor: '#00f2fe', cursor: 'pointer' },
      onchange: async (e) => {
        await this.setEnabled(e.target.checked);
      }
    });
    this._enableChk = enableChk;

    const top = makeElement('div', { className: 'cmb-top' }, [
      makeElement('label', { style: { display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: '700' } }, [
        enableChk,
        'Enable MIDI Controller'
      ]),
      makeElement('button', {
        className: 'cmb-btn primary',
        title: 'Walk through every CAD parameter and twist knobs to bind',
        onclick: async () => {
          if (!CadMidiBridge.isPreferenceEnabled()) await this.setEnabled(true);
          this.bridge?.openLearnWizard?.({ title: 'AccuDraw CAD MIDI Learn' });
        }
      }, '🧙 Wizard')
    ]);

    const statusEl = makeElement('div', { className: 'cmb-status' }, this.statusText);
    this._statusEl = statusEl;

    const listEl = makeElement('div', { className: 'cmb-list' });
    this._rowRefs.clear();

    const controls = this._buildControlsSpec();
    controls.forEach((ctrl) => {
      const valEl = makeElement('span', { className: 'cmb-val' }, '');
      const sigEl = makeElement('span', { className: 'cmb-sig' }, 'unbound');
      const learnBtn = makeElement('button', {
        className: 'cmb-btn',
        title: 'Click Learn, then twist any knob/fader or press a button on your MIDI controller',
        onclick: async () => {
          if (!CadMidiBridge.isPreferenceEnabled()) {
            enableChk.checked = true;
            await this.setEnabled(true);
          }
          if (this.bridge?._learnState?.controlId === ctrl.id) {
            this.bridge.cancelLearn();
          } else {
            this.bridge?.armSingleLearn(ctrl.id, 15000);
          }
          this._refreshPanel();
        }
      }, 'Learn');

      const barFill = makeElement('div', { className: 'cmb-bar-fill', style: { width: '50%' } });
      const bar = ctrl.kind !== 'button'
        ? makeElement('div', {
            className: 'cmb-bar',
            title: 'Drag to test live without hardware, or hold pointer + twist MIDI knob to assign',
            onmousedown: (ev) => {
              ev.preventDefault();
              if (this.bridge?.enabled) this.bridge.setHoldLearn(ctrl.id, true);
              const scrub = (e) => {
                const r = bar.getBoundingClientRect();
                const frac = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
                this.applyParamValue(ctrl.id, frac, false);
              };
              scrub(ev);
              const up = () => {
                if (this.bridge?.enabled) this.bridge.setHoldLearn(ctrl.id, false);
                window.removeEventListener('mousemove', scrub);
                window.removeEventListener('mouseup', up);
              };
              window.addEventListener('mousemove', scrub);
              window.addEventListener('mouseup', up);
            }
          }, [barFill])
        : null;

      const row = makeElement('div', {
        className: 'cmb-row',
        onmouseenter: () => {
          if (this.bridge?.enabled && !this.bridge?._learnState) {
            this._hoveredCtrlId = ctrl.id;
          }
        },
        onmouseleave: () => {
          if (this._hoveredCtrlId === ctrl.id) this._hoveredCtrlId = null;
        }
      }, [
        makeElement('div', { className: 'cmb-lbl' }, [
          makeElement('span', {}, ctrl.label),
          valEl
        ]),
        sigEl,
        learnBtn,
        bar
      ].filter(Boolean));

      this._rowRefs.set(ctrl.id, { row, valEl, sigEl, learnBtn, barFill, ctrl });
      listEl.appendChild(row);
    });

    const foot = makeElement('div', { className: 'cmb-foot' }, [
      makeElement('button', {
        className: 'cmb-btn',
        onclick: () => {
          this.bridge?.loadDefaultBindings(true);
          this._refreshPanel();
        }
      }, '↺ iCON Defaults'),
      makeElement('button', {
        className: 'cmb-btn',
        onclick: () => {
          this.bridge?.clearBindings();
          this._refreshPanel();
        }
      }, 'Clear All')
    ]);

    root.append(top, statusEl, listEl, foot);

    const dlgW = 310;
    const posX = Math.max(16, (window.innerWidth || 1000) - dlgW - 18);
    this.dialog = UITools.makeDialog({
      title: '🎹 AccuDraw MIDI Surface (M+I)',
      contentElement: root,
      size: [dlgW, 470],
      position: [posX, 110],
      onClose: () => {
        this.bridge?.cancelLearn?.();
        this.dialog = null;
      }
    });

    this._refreshPanel();
    return this;
  }

  _refreshPanel() {
    if (!this.dialog) return;
    if (this._enableChk) this._enableChk.checked = CadMidiBridge.isPreferenceEnabled();
    if (this._statusEl) {
      const inputs = typeof globalThis.MidiInputHandler !== 'undefined' ? globalThis.MidiInputHandler.getInputs() : [];
      const devTxt = inputs.length > 0 ? inputs.map(i => i.name).join(', ') : 'No hardware detected';
      this._statusEl.textContent = `${this.statusText} • ${devTxt}`;
    }

    const u = this._getUnitInfo();
    const learningId = this.bridge?._learnState?.controlId || null;

    this._rowRefs.forEach((ref, id) => {
      const isLearn = learningId === id;
      ref.row.classList.toggle('learning', isLearn);
      ref.learnBtn.classList.toggle('active', isLearn);
      ref.learnBtn.textContent = isLearn ? 'Twist!' : 'Learn';

      const b = this.bridge?.getBindingForControl?.(id);
      ref.sigEl.textContent = b ? globalThis.MidiControlBridge.formatSigLabel(b.sig) : 'unbound';

      if (id === 'colorHue') {
        const hex = this._hslToHex(this.state.hue);
        ref.valEl.textContent = hex;
        ref.valEl.style.color = hex;
        if (ref.barFill) {
          ref.barFill.style.width = `${Math.round((this.state.hue / 360) * 100)}%`;
          ref.barFill.style.background = hex;
        }
      } else if (id === 'lineWidth') {
        ref.valEl.textContent = `${this.state.lineWidth}px`;
        if (ref.barFill) ref.barFill.style.width = `${Math.round(((this.state.lineWidth - 1) / 13) * 100)}%`;
      } else if (id === 'radius') {
        const disp = (this.state.radiusNorm * u.maxRadiusDisp).toFixed(u.scale <= 0.002 ? 1 : 2);
        ref.valEl.textContent = `${disp} ${u.label}`;
        if (ref.barFill) ref.barFill.style.width = `${Math.round(this.state.radiusNorm * 100)}%`;
      } else if (id === 'compassSize') {
        ref.valEl.textContent = `${this.state.compassScale.toFixed(2)}x`;
        if (ref.barFill) ref.barFill.style.width = `${Math.round(((this.state.compassScale - 0.4) / 2.1) * 100)}%`;
      } else if (id === 'accuDrawZ') {
        ref.valEl.textContent = `${this.state.zOffsetDisp >= 0 ? '+' : ''}${this.state.zOffsetDisp} ${u.label}`;
        if (ref.barFill) ref.barFill.style.width = '50%';
      } else if (id === 'modelOpacity') {
        ref.valEl.textContent = `${Math.round(this.state.modelOpacity * 100)}%`;
        if (ref.barFill) ref.barFill.style.width = `${Math.round(this.state.modelOpacity * 100)}%`;
      } else {
        ref.valEl.textContent = 'tap';
      }
    });
  }

  destroy() {
    if (this.bridge) {
      try { this.bridge.destroy(); } catch (e) {}
      this.bridge = null;
    }
    if (this.dialog && typeof this.dialog.close === 'function') {
      try { this.dialog.close(); } catch (e) {}
      this.dialog = null;
    }
  }
}

globalThis.CadMidiBridge = CadMidiBridge;
if (typeof window !== 'undefined') window.CadMidiBridge = CadMidiBridge;
if (typeof module !== 'undefined' && module.exports) module.exports = CadMidiBridge;