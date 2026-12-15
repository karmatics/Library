/**
 * MidiControlBridge — Hardware-Agnostic MIDI Control Surface Mapper, Decoder & Guided Learn Tool
 * --------------------------------------------------------------------------------------------
 * Connects any 2D SVG or 3D controller model (buttons, pots, faders, relative encoders/jogs,
 * spring-return pitchbend wheels, mod wheels, capacitive touch faders) to the shared
 * MidiInputHandler bus, provides bidirectional LED/feedback output, Guided MIDI Learn,
 * and exports compact JSON snapshots for LLM wiring.
 */
class MidiControlBridge {
  constructor(opts = {}) {
    this.profileId = opts.profileId || 'default_controller';
    this.profileName = opts.profileName || this.profileId;
    this.storageKey = opts.storageKey || `luno_midi_ctrl_map_v1_${this.profileId}`;
    this.portFilter = opts.portFilter || null;
    this.priority = opts.priority !== undefined ? opts.priority : 25;
    this.claimNotesWhenBound = opts.claimNotesWhenBound !== false;
    this.onStatus = typeof opts.onStatus === 'function' ? opts.onStatus : () => {};
    this.onControlEvent = typeof opts.onControlEvent === 'function' ? opts.onControlEvent : () => {};
    this.onBindingChange = typeof opts.onBindingChange === 'function' ? opts.onBindingChange : () => {};
    this.onHighlightControl = typeof opts.onHighlightControl === 'function' ? opts.onHighlightControl : () => {};
    this.getTargetSpec = typeof opts.getTargetSpec === 'function' ? opts.getTargetSpec : null;

    this.controls = new Map(); // id -> descriptor { id, kind, label, bipolar, springReturn, defaultValue, mode, ... }
    this.bindings = {};        // sig -> { controlId, kind, mode, portName, minVal, maxVal, encMode, touchSig }
    this.defaultBindings = opts.defaultBindings || {};

    this.enabled = false;
    this._unsubMidi = null;
    this._learnState = null;   // { controlId, mode: 'hold'|'guided', expiresAt, packets: [], ... }
    this._guidedQueue = [];
    this._guidedIdx = -1;
    this._telemetry = new Map();
    this._recentLogs = [];
    this._recentMsb = new Map();
    this._lsbValues = new Map();
    this._encLastRaw = new Map();
    this._encFmt = new Map();
    this._touchActive = new Set();
    this._wizardDialog = null;
    this._wizardEls = {};

    if (Array.isArray(opts.controls)) {
      this.setControls(opts.controls);
    }
    this._loadBindings();
  }

  static makeSig(type, channel, d1) {
    if (type === 0xe0) return `${0xe0}:${channel}:0`;
    if (type === 0xc0) return `${0xc0}:${channel}:0`;
    return `${type}:${channel}:${d1}`;
  }

  static formatSigLabel(sig) {
    if (!sig) return 'unbound';
    const [tStr, chStr, d1Str] = String(sig).split(':');
    const t = Number(tStr);
    if (t === 0xe0) return `Ch${chStr} PitchBend`;
    if (t === 0xc0) return `Ch${chStr} ProgChg`;
    if (t === 0x90 || t === 0x80) return `Ch${chStr} Note#${d1Str}`;
    if (t === 0xb0) return `Ch${chStr} CC#${d1Str}`;
    return sig;
  }

  setControls(controlsList = []) {
    this.controls.clear();
    for (const c of controlsList) {
      if (!c || !c.id) continue;
      this.controls.set(c.id, {
        id: c.id,
        kind: c.kind || c.type || 'button',
        label: c.label || c.panelLabel || c.capText || c.id,
        section: c.section || '',
        bipolar: Boolean(c.bipolar),
        springReturn: Boolean(c.springReturn),
        mode: c.mode || (c.kind === 'button' ? 'toggle' : 'absolute'),
        outSig: c.outSig || null,
        midiHint: c.midi || null
      });
    }
  }

  async setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      if (this._unsubMidi) {
        this._unsubMidi();
        this._unsubMidi = null;
      }
      this.onStatus('Web MIDI paused');
      return false;
    }

    if (typeof globalThis.MidiInputHandler === 'undefined') {
      this.onStatus('MidiInputHandler unavailable');
      return false;
    }

    const res = await globalThis.MidiInputHandler.initAsync();
    if (!res.ok) {
      this.onStatus(`MIDI unavailable: ${res.error || 'denied'}`);
      return false;
    }

    if (!this._unsubMidi) {
      this._unsubMidi = globalThis.MidiInputHandler.addHandler(
        (msg) => this._handleMidi(msg),
        {
          priority: this.priority,
          portFilter: this.portFilter,
          onPortsChanged: (ins) => {
            this.onStatus(ins.length ? `MIDI ready (${ins.map(i => i.name).join(', ')})` : 'MIDI listening (connect device)');
            this._refreshWizard();
          }
        }
      );
    }

    const names = res.inputs.map(i => i.name).join(', ');
    this.onStatus(res.inputs.length ? `MIDI ready: ${names}` : 'MIDI listening (connect device)');
    this._refreshWizard();
    return true;
  }

  // Hold-to-Learn (while holding mouse/touch on 2D SVG or 3D control)
  setHoldLearn(controlId, holding) {
    if (!holding || !controlId) {
      if (this._learnState?.mode === 'hold') {
        this._learnState = null;
        this.onHighlightControl(null, false);
      }
      return;
    }
    if (!this.enabled) this.setEnabled(true);
    this._learnState = {
      mode: 'hold',
      controlId,
      expiresAt: performance.now() + 15000,
      packets: []
    };
    this.onHighlightControl(controlId, true);
    const lbl = this.controls.get(controlId)?.label || controlId;
    this.onStatus(`MIDI LEARN: Move/press hardware for "${lbl}"...`);
  }

  armSingleLearn(controlId, timeoutMs = 15000) {
    if (!controlId || !this.controls.has(controlId)) return;
    if (!this.enabled) this.setEnabled(true);
    this._learnState = {
      mode: 'single',
      controlId,
      expiresAt: performance.now() + timeoutMs,
      packets: []
    };
    this.onHighlightControl(controlId, true);
    const lbl = this.controls.get(controlId)?.label || controlId;
    this.onStatus(`MIDI LEARN: Operate physical "${lbl}" now...`);
    this._refreshWizard();
  }

  cancelLearn() {
    this._learnState = null;
    this._guidedIdx = -1;
    this.onHighlightControl(null, false);
    this._refreshWizard();
  }

  getBindingForControl(controlId) {
    for (const [sig, b] of Object.entries(this.bindings)) {
      if (b && b.controlId === controlId) return { sig, ...b };
    }
    return null;
  }

  assignBinding(sig, controlId, extra = {}) {
    if (!sig || !controlId) return null;
    // Ensure a control only owns its newly learned signature (unless extra.keepPrevious)
    if (!extra.keepPrevious) {
      for (const [k, v] of Object.entries(this.bindings)) {
        if (k !== sig && v?.controlId === controlId) delete this.bindings[k];
      }
    }
    const desc = this.controls.get(controlId);
    const entry = {
      controlId,
      kind: desc?.kind || extra.kind || 'button',
      mode: extra.mode || desc?.mode || 'absolute',
      encMode: extra.encMode || null,
      touchSig: extra.touchSig || null,
      portName: extra.portName || '',
      label: MidiControlBridge.formatSigLabel(sig)
    };
    this.bindings[sig] = entry;
    this._encFmt.delete(controlId);
    this._encLastRaw.delete(controlId);
    this._saveBindings();
    this.onBindingChange(controlId, sig, entry);
    this._refreshWizard();
    return entry;
  }

  loadDefaultBindings(overwrite = false) {
    if (!this.defaultBindings || !Object.keys(this.defaultBindings).length) return this.bindings;
    if (overwrite) {
      this.bindings = {};
    }
    for (const [sig, val] of Object.entries(this.defaultBindings)) {
      const cfg = typeof val === 'string' ? { controlId: val } : val;
      if (!cfg?.controlId) continue;
      if (overwrite || (!this.bindings[sig] && !this.getBindingForControl(cfg.controlId))) {
        this.assignBinding(sig, cfg.controlId, cfg);
      }
    }
    this._saveBindings();
    this.onStatus(`Applied default MIDI bindings (${this.profileName})`);
    this._refreshWizard();
    return this.bindings;
  }

  clearBindings() {
    this.bindings = {};
    try { localStorage.removeItem(this.storageKey); } catch (e) {}
    this.onBindingChange(null, null, null);
    this.onStatus('Cleared saved MIDI bindings');
    this._refreshWizard();
  }

  _loadBindings() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.bindings = parsed;
          return;
        }
      }
    } catch (e) {}
    if (Object.keys(this.defaultBindings).length) {
      this.loadDefaultBindings(false);
    }
  }

  _saveBindings() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.bindings));
    } catch (e) {}
  }

  sendFeedback(controlId, { lit = null, value = null } = {}) {
    if (typeof globalThis.MidiInputHandler === 'undefined') return 0;
    const desc = this.controls.get(controlId);
    const bound = this.getBindingForControl(controlId);
    const sig = desc?.outSig || bound?.sig;
    if (!sig) return 0;

    const [tStr, chStr, d1Str] = sig.split(':');
    const type = Number(tStr);
    const ch = Math.max(0, Math.min(15, (Number(chStr) || 1) - 1));
    const d1 = Number(d1Str) || 0;

    if (type === 0x90 && lit !== null) {
      return globalThis.MidiInputHandler.send([0x90 | ch, d1, lit ? 127 : 0], this.portFilter);
    }
    if (type === 0xb0) {
      const valByte = value !== null
        ? Math.max(0, Math.min(127, Math.round(Number(value) * 127)))
        : (lit ? 127 : 0);
      return globalThis.MidiInputHandler.send([0xb0 | ch, d1, valByte], this.portFilter);
    }
    return 0;
  }

  _inferBehavior(t) {
    if (!t) return 'unknown';
    if (t.type === 0xe0) return 'pitchbend_14bit';
    if (t.type === 0xc0) return 'program_change';
    if (t.is14BitLsb) return 'cc_14bit_lsb';
    if (t.type === 0x90 || t.type === 0x80) {
      return t.max > 0 ? 'note_momentary' : 'note_off';
    }
    const vals = Array.from(t.uniqueVals).sort((a, b) => a - b);
    if (vals.length <= 2 && vals.every(v => v === 0 || v === 127)) return 'cc_button';
    if (vals.length <= 6 && vals.every(v => (v >= 60 && v <= 68) || (v >= 1 && v <= 5) || (v >= 123 && v <= 127))) {
      return 'relative_encoder';
    }
    return 'continuous_cc';
  }

  _recordTelemetry(msg, is14BitLsb) {
    const type = msg.command === 0x80 ? 0x90 : msg.command;
    const sig = MidiControlBridge.makeSig(type, msg.channel, msg.data1);
    let t = this._telemetry.get(sig);
    if (!t) {
      t = {
        sig,
        type,
        typeHex: '0x' + type.toString(16).toUpperCase(),
        channel: msg.channel,
        d1: msg.data1,
        portName: msg.portName || '',
        count: 0,
        min: msg.data2,
        max: msg.data2,
        uniqueVals: new Set(),
        lastVals: [],
        is14BitLsb: false
      };
      this._telemetry.set(sig, t);
    }
    t.count++;
    t.min = Math.min(t.min, msg.data2);
    t.max = Math.max(t.max, msg.data2);
    if (t.uniqueVals.size < 256) t.uniqueVals.add(msg.data2);
    t.lastVals.push(msg.command === 0xe0 ? msg.pitchBend14 : msg.data2);
    if (t.lastVals.length > 12) t.lastVals.shift();
    if (is14BitLsb) t.is14BitLsb = true;
    return { sig, telemetry: t };
  }

  _decodeRelativeDelta(controlId, data2, encModeHint = null) {
    const prev = this._encLastRaw.get(controlId);
    this._encLastRaw.set(controlId, data2);
    const fmt = encModeHint || this._encFmt.get(controlId);

    if (fmt === 'abs') {
      if (prev === undefined) return 0;
      const diff = data2 - prev;
      return Math.abs(diff) > 64 ? 0 : diff * 0.35;
    }

    if (data2 === 0 && fmt !== 'abs') return 0;
    if (data2 >= 48 && data2 <= 80) {
      if (prev !== undefined && ((prev > 16 && prev < 48) || (prev > 80 && prev < 112))) {
        this._encFmt.set(controlId, 'abs');
        return (data2 - prev) * 0.35;
      }
      return data2 - 64;
    }
    if (data2 >= 1 && data2 <= 16) {
      if (prev !== undefined && prev > 16 && prev < 48) {
        this._encFmt.set(controlId, 'abs');
        return (data2 - prev) * 0.35;
      }
      return data2;
    }
    if (data2 >= 112 && data2 <= 127) {
      if (prev !== undefined && prev > 80 && prev < 112) {
        this._encFmt.set(controlId, 'abs');
        return (data2 - prev) * 0.35;
      }
      return data2 - 128;
    }
    this._encFmt.set(controlId, 'abs');
    return prev === undefined ? 0 : (data2 - prev) * 0.35;
  }

  _handleMidi(msg) {
    if (!this.enabled) return false;
    const type = msg.command;
    if (type !== 0xb0 && type !== 0x90 && type !== 0x80 && type !== 0xe0 && type !== 0xc0) {
      return false;
    }

    const now = msg.timestamp;
    const canonicalType = type === 0x80 ? 0x90 : type;
    const d1 = (type === 0xe0 || type === 0xc0) ? 0 : msg.data1;
    const d2 = type === 0xc0 ? msg.data1 : msg.data2;

    // 14-bit CC MSB/LSB pair detection (CC 0..31 + CC 32..63)
    let is14BitLsb = false;
    if (type === 0xb0 && d1 < 32) {
      this._recentMsb.set(`${msg.channel}:${d1}`, { val: d2, ts: now });
    } else if (type === 0xb0 && d1 >= 32 && d1 < 64) {
      const msbRec = this._recentMsb.get(`${msg.channel}:${d1 - 32}`);
      if (msbRec && (now - msbRec.ts) < 35) {
        is14BitLsb = true;
        this._lsbValues.set(`${msg.channel}:${d1 - 32}`, d2);
      }
    }

    const { sig, telemetry } = this._recordTelemetry(msg, is14BitLsb);
    const isRelease = type === 0x80 || (type === 0x90 && d2 === 0);

    let normVal = d2 / 127;
    if (type === 0xe0) {
      normVal = msg.pitchBend14 / 16383;
    } else if (type === 0xb0 && d1 < 32 && this._lsbValues.has(`${msg.channel}:${d1}`)) {
      const lsb = this._lsbValues.get(`${msg.channel}:${d1}`) || 0;
      normVal = ((d2 << 7) | lsb) / 16383;
    }

    // Active MIDI Learn capture
    if (this._learnState && now <= this._learnState.expiresAt) {
      const ls = this._learnState;
      const targetDesc = this.controls.get(ls.controlId);
      if (targetDesc) {
        ls.packets.push({ sig, type: canonicalType, d1, d2, normVal, isRelease, is14BitLsb, ts: now });

        const isAnalogTarget = targetDesc.kind !== 'button';
        const isNote = canonicalType === 0x90;
        const alreadyBoundElsewhere = Boolean(this.bindings[sig] && this.bindings[sig].controlId !== ls.controlId);

        // If touch_fader receives a touch-note (e.g. Mackie touch sense) followed by CC/PitchBend, save touchSig!
        if (targetDesc.kind === 'touch_fader' && isNote && !isRelease) {
          ls.pendingTouchSig = sig;
        }

        const shouldBindNow =
          !is14BitLsb &&
          !isRelease &&
          !(targetDesc.kind === 'button' && canonicalType === 0xb0 && d2 === 0) &&
          !(isAnalogTarget && isNote) &&
          (ls.mode !== 'hold' || !alreadyBoundElsewhere);

        if (shouldBindNow) {
          const inferred = this._inferBehavior(telemetry);
          const entry = this.assignBinding(sig, ls.controlId, {
            portName: msg.portName,
            encMode: inferred === 'relative_encoder' ? 'rel' : null,
            touchSig: ls.pendingTouchSig || null
          });
          this.onStatus(`✓ Bound ${entry.label} -> ${targetDesc.label} (${inferred})`);

          if (ls.mode === 'single') {
            this._learnState = null;
            this.onHighlightControl(null, false);
          } else if (ls.mode === 'guided') {
            this._learnState = null;
            this.onHighlightControl(null, false);
            setTimeout(() => this._advanceGuidedStep(), 350);
          }
          this._refreshWizard();
        }
      }
    }

    // Match bound control (or touch-fader touch-sense note)
    const bound = this.bindings[sig];
    const logEntry = {
      ts: Math.round(now),
      sig,
      label: MidiControlBridge.formatSigLabel(sig),
      d2,
      normVal: +normVal.toFixed(4),
      boundTo: bound?.controlId || null,
      is14BitLsb
    };
    this._recentLogs.unshift(logEntry);
    if (this._recentLogs.length > 40) this._recentLogs.pop();
    this._refreshWizardLiveLog();

    if (!bound) {
      // Check if this is a touch-sense note for any bound touch_fader
      for (const b of Object.values(this.bindings)) {
        if (b?.touchSig === sig) {
          if (isRelease) this._touchActive.delete(b.controlId);
          else this._touchActive.add(b.controlId);
          this.onControlEvent({
            controlId: b.controlId,
            kind: 'touch_fader',
            event: isRelease ? 'touch_end' : 'touch_start',
            touching: !isRelease,
            source: 'midi'
          });
          return true;
        }
      }
      return false;
    }

    const desc = this.controls.get(bound.controlId);
    const kind = desc?.kind || bound.kind || 'button';

    if (kind === 'button') {
      const pressed = canonicalType === 0x90 ? !isRelease : (type === 0xb0 ? d2 >= 64 : true);
      this.onControlEvent({
        controlId: bound.controlId,
        kind: 'button',
        event: pressed ? 'press' : 'release',
        pressed,
        value: pressed ? 1 : 0,
        delta: 0,
        source: 'midi'
      });
      return this.claimNotesWhenBound;
    }

    if (kind === 'encoder' || kind === 'jog') {
      const dTicks = this._decodeRelativeDelta(bound.controlId, d2, bound.encMode);
      if (dTicks !== 0) {
        this.onControlEvent({
          controlId: bound.controlId,
          kind,
          event: 'turn',
          delta: -dTicks * 0.08,
          rawDelta: dTicks,
          source: 'midi'
        });
      }
      return true;
    }

    // pot, fader, touch_fader, wheel
    this.onControlEvent({
      controlId: bound.controlId,
      kind,
      event: kind === 'wheel' ? 'wheel' : 'slide',
      value: normVal,
      delta: 0,
      source: 'midi'
    });
    return true;
  }

  getDiagnosticSnapshot() {
    const inputs = typeof globalThis.MidiInputHandler !== 'undefined' ? globalThis.MidiInputHandler.getInputs() : [];
    const outputs = typeof globalThis.MidiInputHandler !== 'undefined' ? globalThis.MidiInputHandler.getOutputs() : [];
    const seenControls = [];
    for (const t of this._telemetry.values()) {
      const uniq = Array.from(t.uniqueVals).sort((a, b) => a - b);
      seenControls.push({
        sig: t.sig,
        label: MidiControlBridge.formatSigLabel(t.sig),
        portName: t.portName,
        count: t.count,
        min: t.min,
        max: t.max,
        uniqueCount: uniq.length,
        sample: uniq.length <= 14 ? uniq : [...uniq.slice(0, 5), '...', ...uniq.slice(-5)],
        lastVals: t.lastVals,
        inferred: this._inferBehavior(t),
        boundTo: this.bindings[t.sig]?.controlId || null
      });
    }

    const controlsSummary = [];
    for (const c of this.controls.values()) {
      const b = this.getBindingForControl(c.id);
      controlsSummary.push({
        id: c.id,
        kind: c.kind,
        label: c.label,
        section: c.section || undefined,
        bipolar: c.bipolar || undefined,
        springReturn: c.springReturn || undefined,
        binding: b ? { sig: b.sig, label: b.label, encMode: b.encMode || undefined, touchSig: b.touchSig || undefined } : null
      });
    }

    let targetActions = null;
    if (this.getTargetSpec) {
      try {
        const spec = this.getTargetSpec();
        if (spec) targetActions = spec;
      } catch (e) {}
    }

    return {
      schema: 'luno-midi-learn-report-v1',
      timestamp: new Date().toISOString(),
      controller: { id: this.profileId, name: this.profileName },
      ports: { inputs, outputs },
      controls: controlsSummary,
      seenMidiSignals: seenControls,
      targetActions
    };
  }

  _startGuidedLearn(onlyUnbound = false) {
    const list = Array.from(this.controls.values());
    this._guidedQueue = onlyUnbound
      ? list.filter(c => !this.getBindingForControl(c.id))
      : list;
    if (!this._guidedQueue.length) {
      this.onStatus('All controls are already bound! Click any row to re-learn.');
      return;
    }
    this._guidedIdx = -1;
    this._advanceGuidedStep();
  }

  _advanceGuidedStep() {
    this._guidedIdx++;
    if (this._guidedIdx >= this._guidedQueue.length) {
      this.cancelLearn();
      this.onStatus('✓ Guided MIDI Learn complete! Click "Copy JSON for LLM" to wire.');
      return;
    }
    const ctrl = this._guidedQueue[this._guidedIdx];
    if (!this.enabled) this.setEnabled(true);
    this._learnState = {
      mode: 'guided',
      controlId: ctrl.id,
      expiresAt: performance.now() + 30000,
      packets: []
    };
    this.onHighlightControl(ctrl.id, true);
    const hint = ctrl.kind === 'encoder' || ctrl.kind === 'jog'
      ? 'Turn knob/encoder a few clicks'
      : ctrl.kind === 'touch_fader' || ctrl.kind === 'fader'
        ? 'Touch & slide bottom → top'
        : ctrl.kind === 'wheel'
          ? 'Move wheel up/down'
          : 'Press & release button';
    this.onStatus(`Guided (${this._guidedIdx + 1}/${this._guidedQueue.length}): ${hint} for "${ctrl.label}"`);
    this._refreshWizard();
  }

  openLearnWizard(opts = {}) {
    if (this._wizardDialog?.element && document.body.contains(this._wizardDialog.element)) {
      this._wizardDialog.bringToFront?.();
      return this._wizardDialog;
    }
    if (typeof UITools === 'undefined') return null;
    if (!this.enabled) this.setEnabled(true);

    const mk = (tag, attrs = {}, ...children) => {
      if (typeof globalThis.makeElement === 'function') return globalThis.makeElement(tag, attrs, ...children);
      const el = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'textContent') el.textContent = v;
        else if (v != null) el.setAttribute(k, String(v));
      }
      children.flat().forEach(c => c && el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
      return el;
    };

    const promptBox = mk('div', {
      style: {
        padding: '8px 10px', borderRadius: '6px', background: '#091322',
        border: '1px solid #1e3a5f', color: '#7dd3fc', fontSize: '11.5px', lineHeight: '1.4'
      }
    });

    const controlsList = mk('div', {
      style: {
        display: 'flex', flexDirection: 'column', gap: '3px', maxHeight: '190px',
        overflowY: 'auto', padding: '5px', background: '#050810', border: '1px solid #1e293b', borderRadius: '5px'
      }
    });

    const logBox = mk('div', {
      style: {
        maxHeight: '115px', overflowY: 'auto', padding: '6px', background: '#04070d',
        border: '1px solid #1e293b', borderRadius: '5px', whiteSpace: 'pre',
        fontSize: '10px', lineHeight: '1.4', color: '#84cc16'
      }
    });

    const copyBtn = mk('button', {
      style: {
        flex: '1.3', padding: '6px', background: '#16a34a', color: '#fff',
        border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontFamily: 'monospace'
      },
      onclick: async () => {
        const txt = JSON.stringify(this.getDiagnosticSnapshot(), null, 2);
        try {
          await navigator.clipboard.writeText(txt);
          copyBtn.textContent = '✓ Copied JSON!';
          setTimeout(() => { copyBtn.textContent = '📋 Copy JSON for LLM'; }, 1500);
        } catch (e) {
          logBox.textContent = txt;
        }
      }
    }, '📋 Copy JSON for LLM');

    const btnSt = {
      padding: '5px 7px', background: '#1e293b', color: '#e2e8f0',
      border: '1px solid #334155', borderRadius: '5px', cursor: 'pointer', fontFamily: 'monospace', fontSize: '10.5px'
    };

    const row1 = mk('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } }, [
      mk('button', { style: { ...btnSt, flex: '1', background: '#0284c7', color: '#fff', borderColor: '#38bdf8', fontWeight: 'bold' }, onclick: () => this._startGuidedLearn(true) }, '🪄 Learn Unbound'),
      mk('button', { style: { ...btnSt, flex: '1' }, onclick: () => this._startGuidedLearn(false) }, '🔁 Learn All'),
      mk('button', { style: btnSt, onclick: () => this._advanceGuidedStep() }, 'Skip ⏭'),
      mk('button', { style: { ...btnSt, color: '#fca5a5' }, onclick: () => this.cancelLearn() }, 'Stop')
    ]);

    const row2 = mk('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } }, [
      copyBtn,
      Object.keys(this.defaultBindings).length ? mk('button', {
        style: { ...btnSt, background: '#064e3b', color: '#a7f3d0', borderColor: '#34d399' },
        onclick: () => this.loadDefaultBindings(true)
      }, '⚡ Defaults') : null,
      mk('button', {
        style: { ...btnSt, background: '#2b1b1d', color: '#fca5a5', borderColor: '#7f1d1d' },
        onclick: () => this.clearBindings()
      }, 'Clear All')
    ]);

    const wrap = mk('div', {
      style: { display: 'flex', flexDirection: 'column', gap: '8px', color: '#cbd5e1', fontFamily: 'monospace', fontSize: '11px' }
    }, [promptBox, row1, controlsList, logBox, row2]);

    this._wizardEls = { promptBox, controlsList, logBox, mk };
    this._refreshWizard();
    this._refreshWizardLiveLog();

    this._wizardDialog = UITools.makeDialog({
      env: opts.env || null,
      title: `🎛️ Guided MIDI Learn & LLM Export — ${this.profileName}`,
      width: '500px',
      contentElement: wrap,
      onClose: () => {
        this.cancelLearn();
        this._wizardEls = {};
        this._wizardDialog = null;
      }
    });
    return this._wizardDialog;
  }

  _refreshWizard() {
    const { promptBox, controlsList, mk } = this._wizardEls || {};
    if (!promptBox || !controlsList || !mk) return;

    const inputs = typeof globalThis.MidiInputHandler !== 'undefined' ? globalThis.MidiInputHandler.getInputs() : [];
    const devStr = inputs.length ? inputs.map(i => i.name).join(', ') : 'No hardware MIDI device detected (check USB)';

    if (this._learnState) {
      const c = this.controls.get(this._learnState.controlId);
      const stepTag = this._learnState.mode === 'guided' ? `[${this._guidedIdx + 1}/${this._guidedQueue.length}] ` : '';
      promptBox.style.borderColor = '#facc15';
      promptBox.style.color = '#fef08a';
      promptBox.textContent = `${stepTag}WAITING FOR HARDWARE: Operate "${c?.label || this._learnState.controlId}" (${c?.kind}) now! (${devStr})`;
    } else {
      promptBox.style.borderColor = '#1e3a5f';
      promptBox.style.color = '#7dd3fc';
      promptBox.textContent = `Inputs: ${devStr} • Click any control below (or hold it on the 2D/3D panel) to learn, then Copy JSON for LLM.`;
    }

    controlsList.innerHTML = '';
    for (const c of this.controls.values()) {
      const b = this.getBindingForControl(c.id);
      const isLearning = this._learnState?.controlId === c.id;
      const row = mk('div', {
        style: {
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px',
          padding: '4px 6px', borderRadius: '4px', cursor: 'pointer',
          border: isLearning ? '1px solid #facc15' : '1px solid #1e293b',
          background: isLearning ? '#2a1f07' : '#0b1220'
        },
        onclick: () => this.armSingleLearn(c.id)
      }, [
        mk('span', { style: { color: '#e2e8f0', fontWeight: 'bold', flex: '1' } }, c.label),
        mk('span', { style: { color: '#64748b', fontSize: '10px', width: '78px' } }, c.kind),
        mk('span', { style: { color: b ? '#4ade80' : '#94a3b8', fontSize: '10.5px' } }, b ? b.label : 'click to learn')
      ]);
      controlsList.appendChild(row);
    }
  }

  _refreshWizardLiveLog() {
    const { logBox } = this._wizardEls || {};
    if (!logBox) return;
    if (!this._recentLogs.length) {
      logBox.textContent = 'Waiting for incoming MIDI packets...';
      return;
    }
    logBox.textContent = this._recentLogs.slice(0, 10).map(l =>
      `${l.label.padEnd(18)} val=${String(l.d2).padStart(3)} (${Math.round(l.normVal * 100)}%) -> ${l.boundTo || 'unbound'}${l.is14BitLsb ? ' [LSB]' : ''}`
    ).join('\n');
  }

  destroy() {
    this.setEnabled(false);
    this.cancelLearn();
    if (this._wizardDialog?.close) {
      try { this._wizardDialog.close(); } catch (e) {}
    }
    this._wizardDialog = null;
  }
}

globalThis.MidiControlBridge = MidiControlBridge;
if (typeof window !== 'undefined') window.MidiControlBridge = MidiControlBridge;
if (typeof module !== 'undefined' && module.exports) module.exports = MidiControlBridge;