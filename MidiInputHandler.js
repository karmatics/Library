/**
 * MidiInputHandler — Shared Web MIDI Bus (Inputs, Outputs & Claim-Aware Routing)
 * Backwards-compatible with legacy callers (init, addDataHandler, removeDataHandler, resetHandlers)
 * while supporting port-aware multi-subscriber priority routing and MIDI output feedback.
 */
class MidiInputHandler {
  static _getState() {
    if (!this.hasOwnProperty('_state')) {
      Object.defineProperty(this, '_state', {
        value: {
          midiAccess: null,
          initPromise: null,
          inputList: [],
          outputList: [],
          subscribers: [], // { fn, priority, portFilter, consumeClaimed, includeClaimed, onPortsChanged }
          legacyMap: new Map(), // fn -> subscriber entry
          isInitialized: false
        },
        writable: true,
        configurable: true
      });
    }
    return this._state;
  }

  static parseMessage(eventOrData, portInfo = null) {
    const raw = eventOrData?.data ? Array.from(eventOrData.data) : Array.from(eventOrData || []);
    if (!raw.length) return null;
    const status = raw[0] || 0;
    const type = status & 0xf0;
    const channel = (status & 0x0f) + 1;
    const data1 = raw.length > 1 ? raw[1] : 0;
    const data2 = raw.length > 2 ? raw[2] : 0;
    const isNoteOn = type === 0x90 && data2 > 0;
    const isNoteOff = type === 0x80 || (type === 0x90 && data2 === 0);

    return {
      // Legacy fields expected by DrawingApp/SliderControl/RotaryEncoders
      type: status,
      data: raw,
      // Rich decoded fields for MidiControlBridge & piano note managers
      status,
      command: type,
      typeHex: '0x' + type.toString(16).toUpperCase(),
      channel,
      data1,
      data2,
      isNoteOn,
      isNoteOff,
      isCC: type === 0xb0,
      isPitchBend: type === 0xe0,
      isProgramChange: type === 0xc0,
      pitchBend14: type === 0xe0 ? ((data2 << 7) | data1) : null,
      portId: portInfo?.id || null,
      portName: portInfo?.name || '',
      timestamp: typeof performance !== 'undefined' ? performance.now() : Date.now()
    };
  }

  static async initAsync() {
    const st = this._getState();
    if (st.isInitialized && st.midiAccess) {
      return { ok: true, inputs: this.getInputs(), outputs: this.getOutputs() };
    }
    if (st.initPromise) return await st.initPromise;

    if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') {
      return { ok: false, error: 'Web MIDI API not supported in this browser', inputs: [], outputs: [] };
    }

    st.initPromise = navigator.requestMIDIAccess().then(
      (midi) => {
        st.midiAccess = midi;
        st.isInitialized = true;
        this._readInputsAndOutputs();

        midi.onstatechange = () => {
          this._readInputsAndOutputs();
          for (const sub of st.subscribers) {
            if (typeof sub.onPortsChanged === 'function') {
              try { sub.onPortsChanged(this.getInputs(), this.getOutputs()); } catch (e) {}
            }
          }
        };

        return { ok: true, inputs: this.getInputs(), outputs: this.getOutputs() };
      },
      (err) => {
        st.initPromise = null;
        return { ok: false, error: err?.message || 'Failed to initialize MIDI', inputs: [], outputs: [] };
      }
    );

    return await st.initPromise;
  }

  static init(callback) {
    this.initAsync().then((res) => {
      if (!callback) return;
      if (!res.ok) {
        callback({ error: res.error || 'Failed to initialize MIDI' });
      } else if (res.inputs.length === 0) {
        callback({ warning: 'MIDI initialized but no devices connected' });
      } else {
        callback({ success: `MIDI initialized with ${res.inputs.length} device(s)` });
      }
    });
  }

  static getInputs() {
    return this._getState().inputList.map((inp) => ({
      id: inp.id,
      name: inp.name || 'MIDI Input',
      manufacturer: inp.manufacturer || '',
      state: inp.state || 'connected'
    }));
  }

  static getOutputs() {
    return this._getState().outputList.map((out) => ({
      id: out.id,
      name: out.name || 'MIDI Output',
      manufacturer: out.manufacturer || '',
      state: out.state || 'connected'
    }));
  }

  static _matchesPort(portInfo, portFilter) {
    if (!portFilter) return true;
    const name = String(portInfo?.name || '').toLowerCase();
    const id = String(portInfo?.id || '');
    if (typeof portFilter === 'function') return Boolean(portFilter(portInfo));
    if (portFilter instanceof RegExp) return portFilter.test(portInfo?.name || '') || portFilter.test(id);
    const needle = String(portFilter).toLowerCase();
    return id === String(portFilter) || name.includes(needle);
  }

  static addHandler(fn, opts = {}) {
    if (typeof fn !== 'function') return () => {};
    const st = this._getState();
    this.removeHandler(fn);

    const entry = {
      fn,
      priority: Number(opts.priority) || 0,
      portFilter: opts.portFilter || null,
      includeClaimed: Boolean(opts.includeClaimed),
      onPortsChanged: opts.onPortsChanged || null
    };
    st.subscribers.push(entry);
    st.subscribers.sort((a, b) => b.priority - a.priority);
    st.legacyMap.set(fn, entry);
    this._attachHandlers();
    return () => this.removeHandler(fn);
  }

  static removeHandler(fn) {
    const st = this._getState();
    const entry = st.legacyMap.get(fn);
    if (entry) {
      st.subscribers = st.subscribers.filter((s) => s !== entry);
      st.legacyMap.delete(fn);
    } else {
      st.subscribers = st.subscribers.filter((s) => s.fn !== fn);
    }
  }

  static addDataHandler(cb, opts = {}) {
    return this.addHandler(cb, opts);
  }

  static removeDataHandler(cb) {
    this.removeHandler(cb);
  }

  static send(bytes, portFilter = null) {
    const st = this._getState();
    if (!st.outputList || !st.outputList.length || !Array.isArray(bytes)) return 0;
    let sent = 0;
    for (const out of st.outputList) {
      if (out.state === 'disconnected') continue;
      if (!this._matchesPort({ id: out.id, name: out.name }, portFilter)) continue;
      try {
        out.send(bytes);
        sent++;
      } catch (e) {}
    }
    return sent;
  }

  static _attachHandlers() {
    const st = this._getState();
    for (let i = 0; i < st.inputList.length; i++) {
      const inp = st.inputList[i];
      inp.onmidimessage = (event) => {
        const portInfo = { id: inp.id, name: inp.name || '', manufacturer: inp.manufacturer || '' };
        const msg = this.parseMessage(event, portInfo);
        if (!msg) return;
        let claimed = false;

        for (let k = 0; k < st.subscribers.length; k++) {
          const sub = st.subscribers[k];
          if (claimed && !sub.includeClaimed) continue;
          if (!this._matchesPort(portInfo, sub.portFilter)) continue;
          try {
            const res = sub.fn(msg, { claimed, port: portInfo, rawEvent: event });
            if (res === true || (res && res.claimed === true)) {
              claimed = true;
            }
          } catch (err) {
            console.warn('[MidiInputHandler] Subscriber error:', err);
          }
        }
      };
    }
  }

  static _readInputsAndOutputs() {
    const st = this._getState();
    if (!st.midiAccess) return;
    const inputs = [];
    const outputs = [];
    st.midiAccess.inputs.forEach((input) => inputs.push(input));
    st.midiAccess.outputs.forEach((output) => outputs.push(output));
    st.inputList = inputs;
    st.outputList = outputs;
    this._attachHandlers();
  }

  static resetHandlers() {
    const st = this._getState();
    st.subscribers = [];
    st.legacyMap.clear();
    if (st.inputList) {
      for (let i = 0; i < st.inputList.length; i++) {
        st.inputList[i].onmidimessage = null;
      }
    }
  }
}

globalThis.MidiInputHandler = MidiInputHandler;
if (typeof window !== 'undefined') window.MidiInputHandler = MidiInputHandler;
if (typeof module !== 'undefined' && module.exports) module.exports = MidiInputHandler;