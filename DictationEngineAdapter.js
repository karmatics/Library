/**
 * DictationEngineAdapter: wraps Web Speech and feeds normalised events into a DictationLattice.
 * - Recognizer is created lazily on start() and fully released on stop()/destroy()/pagehide.
 * - Only one adapter at a time may hold the microphone (globalThis.__dictationActive).
 * - Auto-restart has a back-off and a give-up limit, so a recognizer that keeps ending cannot flap on/off forever.
 * - Every (re)start opens a new key namespace so result indexes never collide.
 */
class DictationEngineAdapter {

  constructor(lattice, opts = {}) {
        this.lattice = lattice;
        this.lang = opts.lang || 'en-US';
        this.maxAlternatives = opts.maxAlternatives || 3;
        this.onStatus = opts.onStatus || (() => {});
        this.onStateChange = opts.onStateChange || (() => {});
        this.onTranscript = opts.onTranscript || null;
        this.onAfterBatch = opts.onAfterBatch || null;
        if (typeof opts.mediaClock === 'function' && lattice) {
          lattice.mediaClock = opts.mediaClock;
        }
        this.session = 0;
        this.isListening = false;
        this.rec = null;
        this._restarts = [];
        this._onPageHide = () => this._release();
        if (typeof window !== 'undefined' && window.addEventListener) {
          window.addEventListener('pagehide', this._onPageHide);
        }
      }
  static get supported() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }

  _create() {
        const API = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!API) { this.onStatus('❌ Speech API not supported in this browser.'); return null; }
        const rec = new API();
        rec.lang = this.lang;
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = this.maxAlternatives;

        rec.onstart = () => {
          this.session++;
          if (this.onAfterBatch) this.onAfterBatch(null, '');
        };
        rec.onresult = e => { if (rec === this.rec) this._onResult(e); };
        rec.onerror = e => {
          if (e.error === 'no-speech' || e.error === 'aborted') return;
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.onStatus('❌ Microphone access denied.'); this.stop(); }
        };
        rec.onend = () => {
          this.lattice.finalizeAll();
          if (this.onAfterBatch) this.onAfterBatch(null, '');
          if (!this.isListening || rec !== this.rec) return;
          const now = Date.now();
          this._restarts = this._restarts.filter(t => now - t < 10000);
          this._restarts.push(now);
          if (this._restarts.length > 8) {
            this.onStatus('⚠️ Recognizer keeps ending, stopped. Press Start to retry.');
            this.stop();
            return;
          }
          const delay = this._restarts.length > 3 ? 800 : 120;
          setTimeout(() => {
            if (this.isListening && rec === this.rec) { try { rec.start(); } catch (e) {} }
          }, delay);
        };
        rec.onaudiostart = () => { this.lattice?.markTiming?.('audiostart'); };
        rec.onsoundstart = () => { this.lattice?.markTiming?.('soundstart'); };
        rec.onspeechstart = () => {
          this.lattice?.markTiming?.('speechstart');
          if (this.isListening) this.onStatus('🎙️ Hearing speech…');
        };
        rec.onspeechend = () => {
          this.lattice?.markTiming?.('speechend');
          if (this.isListening) this.onStatus('🔴 Listening…');
        };
        rec.onsoundend = () => { this.lattice?.markTiming?.('soundend'); };
        rec.onaudioend = () => { this.lattice?.markTiming?.('audioend'); };
        return rec;
      }

  _onResult(event) {
      this._suppressedEditKeys = this._suppressedEditKeys || new Set();

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const r = event.results[i];
        const key = `${this.session}:${i}`;
        const raw = String(r[0]?.transcript || '').trim();
        const low = raw.toLowerCase().replace(/[.,!?]+$/g, '').trim();

        if (this._suppressedEditKeys.has(key)) {
          continue;
        }

        const alts = [];
        if (r.isFinal) {
          for (let j = 1; j < r.length; j++) {
            alts.push({ transcript: r[j].transcript, confidence: r[j].confidence });
          }
        }

        if (this.onTranscript) {
          const wasEditing = this._isEditModeActive();
          const handled = this.onTranscript({
            key,
            transcript: r[0].transcript,
            final: r.isFinal,
            confidence: r[0].confidence,
            alternatives: alts
          });
          const nowEditing = this._isEditModeActive();
          if (!wasEditing && nowEditing) {
            this._activeEditTrigger = { key, text: raw };
          } else if (!nowEditing) {
            this._activeEditTrigger = null;
          }
          if (handled === true) continue;
        } else {
          const editingNow = this._isEditModeActive();
          if (editingNow) {
            const isExplicitCancel = /^(?:cancel\s+(?:fix|edit)|never\s*mind|quit\s+edit|exit\s+edit|stop\s+editing)$/i.test(low) ||
              /\b(?:cancel\s+(?:fix|edit)|never\s*mind|exit\s+edit)\s*$/i.test(low);
            const isFinalCancel = r.isFinal && (/^(?:cancel|abort)$/i.test(low) || /\b(?:cancel|abort)\s*$/i.test(low));
            if (isExplicitCancel || isFinalCancel) {
              this._suppressedEditKeys.add(key);
              this._abortActiveEdit(key);
              this.onStatus('✕ Voice edit cancelled');
              continue;
            }

            const isLiteralBacktrack = /(?:^|\s)literal(?:ly)?$/i.test(low);
            if (isLiteralBacktrack && r.isFinal) {
              this._suppressedEditKeys.add(key);
              const sameTriggerKey = this._activeEditTrigger && this._activeEditTrigger.key === key;
              const prefix = sameTriggerKey ? '' : (this._activeEditTrigger?.text || 'edit');
              const tail = raw.replace(/(?:^|\s)literal(?:ly)?\s*[.,!?]*$/i, '').trim();
              const recovered = [prefix, tail].filter(Boolean).join(' ').trim();
              this._abortActiveEdit(key);
              if (recovered) {
                this.lattice.ingest(`${key}:lit`, recovered, { final: true });
              }
              this.onStatus('✓ Backtracked to literal text');
              continue;
            }
          }
        }

        this.lattice.ingest(key, r[0].transcript, { final: r.isFinal, confidence: r.confidence });
        if (r.isFinal) {
          for (const alt of alts) {
            this.lattice.ingest(key, alt.transcript, { asAlt: true, confidence: alt.confidence });
          }
        }
      }

      const activeInterimIndices = new Set();
      const liveParts = [];
      for (let k = 0; k < event.results.length; k++) {
        const res = event.results[k];
        const kId = `${this.session}:${k}`;
        if (!res.isFinal && !this._suppressedEditKeys.has(kId)) {
          activeInterimIndices.add(k);
          const txt = String(res[0]?.transcript || '').trim();
          if (txt) liveParts.push(txt);
        }
      }
      if (typeof this.lattice.reconcileSessionInterims === 'function') {
        this.lattice.reconcileSessionInterims(this.session, activeInterimIndices);
      }
      if (this.onAfterBatch) {
        this.onAfterBatch(event, liveParts.join(' ').trim());
      }
    }
  start() {
      if (typeof LatticeSurface !== 'undefined' && typeof LatticeSurface.installAutoDialogGuard === 'function') {
        LatticeSurface.installAutoDialogGuard();
      }
      if (this.isListening) return true;
      const prev = globalThis.__dictationActive;
      if (prev && prev !== this) { try { prev.stop(); } catch (e) {} }
      this._restarts = [];
      this._suppressedEditKeys = new Set();
      this._activeEditTrigger = null;
      this.rec = this._create();
      if (!this.rec) return false;
      this.isListening = true;
      globalThis.__dictationActive = this;
      try { this.rec.start(); } catch (e) { this._release(); return false; }
      this.onStatus('🔴 Listening…');
      this.onStateChange(true);
      return true;
    }
  _release() {
    const rec = this.rec;
    const was = this.isListening;
    this.rec = null;
    this.isListening = false;
    if (globalThis.__dictationActive === this) globalThis.__dictationActive = null;
    if (rec) {
      rec.onresult = rec.onend = rec.onerror = rec.onstart = rec.onspeechstart = rec.onspeechend = null;
      try { rec.abort(); } catch (e) {}
    }
    if (was) this.onStateChange(false);
  }

  stop() {
    if (!this.isListening && !this.rec) return;
    this._release();
    this.lattice.finalizeAll();
    this.onStatus('🔇 Idle');
  }

  destroy() {
    window.removeEventListener('pagehide', this._onPageHide);
    this._release();
  }

  _isEditModeActive() {
      const surf = this.lattice?._surface;
      const composer = globalThis.DictationControlDialog?._activeComposer;
      return Boolean(
        surf?.lockHover ||
        (surf?._tentative?.visible && surf?._tentative?.mode === 'edit') ||
        composer?._voiceEdit?.active
      );
    }

  _abortActiveEdit(key = null) {
      const surf = this.lattice?._surface;
      const composer = globalThis.DictationControlDialog?._activeComposer;
      if (key && composer?._consumedEditKeys?.add) composer._consumedEditKeys.add(key);
      if (typeof composer?._cancelVoiceEdit === 'function') {
        try { composer._cancelVoiceEdit(); } catch (e) {}
      }
      if (surf) {
        if (typeof surf.opts?.onCancelEdit === 'function') {
          try { surf.opts.onCancelEdit(); } catch (e) {}
        }
        surf.setHoverLock?.(false);
        surf.setSplicePreview?.([]);
        surf.hideTentativePopup?.();
        if (typeof surf.setSoftRange === 'function') surf.setSoftRange(null);
      }
      this._activeEditTrigger = null;
    }
}

globalThis.DictationEngineAdapter = DictationEngineAdapter;
if (typeof module !== 'undefined' && module.exports) module.exports = DictationEngineAdapter;