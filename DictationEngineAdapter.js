/**
 * DictationEngineAdapter: wraps Web Speech and feeds normalised events into a DictationLattice.
 * - Recognizer is created lazily on start() and fully released on stop()/destroy()/pagehide.
 * - Only one adapter at a time may hold the microphone (globalThis.__dictationActive).
 * - Auto-restart has a back-off and a give-up limit, so a recognizer that keeps ending cannot flap on/off forever.
 * - Every (re)start opens a new key namespace so result indexes never collide.
 * - Smooths jerky interim ASR updates by applying growth immediately while debouncing sudden shrinks / prefix drops.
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
        this.shrinkDelayMs = typeof opts.shrinkDelayMs === 'number' ? opts.shrinkDelayMs : 1800;
        this.reconcileDropDelayMs = typeof opts.reconcileDropDelayMs === 'number' ? opts.reconcileDropDelayMs : 1600;
        this._now = typeof opts.now === 'function' ? opts.now : (() => Date.now());
        this._setTimer = typeof opts.setTimer === 'function' ? opts.setTimer : ((fn, ms) => setTimeout(fn, ms));
        this._clearTimer = typeof opts.clearTimer === 'function' ? opts.clearTimer : ((id) => clearTimeout(id));
        if (typeof opts.mediaClock === 'function' && lattice) {
          lattice.mediaClock = opts.mediaClock;
        }
        this.session = 0;
        this.isListening = false;
        this.rec = null;
        this._restarts = [];
        this._interimState = new Map();
        this._pendingDropTimers = new Map();
        this._onPageHide = () => this._release();
        if (typeof window !== 'undefined' && window.addEventListener) {
          window.addEventListener('pagehide', this._onPageHide);
        }
      }

  static get supported() {
    return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  static _normalizeTokens(text) {
    return String(text || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(w => w.toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, ''))
      .filter(Boolean);
  }

  static _charLen(text) {
    return String(text || '').replace(/\s+/g, '').length;
  }

  static _detectInterimShrink(prevTokens, prevCharLen, nextTokens, nextCharLen) {
    if (!prevTokens || !prevTokens.length) return { isShrink: false, reason: null, factor: 0 };
    if (!nextTokens || !nextTokens.length) return { isShrink: true, reason: 'empty', factor: 1.35 };

    // 1. Prefix-drop (tail-only partial packet): leading words vanished and incoming starts at a later offset
    if (prevTokens.length >= 3 && nextTokens.length >= 2) {
      const firstPrev = prevTokens[0];
      const headStillPresent = nextTokens[0] === firstPrev || nextTokens[1] === firstPrev;
      if (!headStillPresent) {
        for (let k = 1; k < prevTokens.length; k++) {
          if (prevTokens[k] === nextTokens[0]) {
            const secondMatches = (k + 1 < prevTokens.length && nextTokens.length >= 2)
              ? prevTokens[k + 1] === nextTokens[1]
              : (k === prevTokens.length - 1 && nextTokens.length === 1);
            if (secondMatches) {
              return { isShrink: true, reason: 'prefix-drop', droppedPrefixCount: k, factor: 1.35 };
            }
          }
        }
      }
    }

    // 2. Token-count shrink (e.g. truncated tail hiccup, or "you too" -> "U2")
    if (nextTokens.length < prevTokens.length) {
      const prefixChanged = prevTokens.length >= 3 && prevTokens[0] !== nextTokens[0];
      return {
        isShrink: true,
        reason: prefixChanged ? 'early-shrink' : 'token-shrink',
        factor: prefixChanged ? 1.3 : 1.0
      };
    }

    // 3. Equal token count with notable character shrink (e.g. "YouTube" -> "U2")
    if (nextTokens.length === prevTokens.length && prevCharLen >= 6) {
      const charDrop = prevCharLen - nextCharLen;
      if (charDrop >= 4 && nextCharLen < prevCharLen * 0.78) {
        return { isShrink: true, reason: 'char-shrink', factor: 0.65 };
      }
    }

    return { isShrink: false, reason: null, factor: 0 };
  }

  _clearInterimTimer(key) {
    const st = this._interimState.get(key);
    if (st && st.pending) {
      if (st.pending.timerId !== null && st.pending.timerId !== undefined) {
        this._clearTimer(st.pending.timerId);
      }
      st.pending = null;
    }
  }

  _clearDropTimer(key) {
    if (this._pendingDropTimers.has(key)) {
      this._clearTimer(this._pendingDropTimers.get(key));
      this._pendingDropTimers.delete(key);
    }
  }

  _clearAllSmoothingTimers() {
    for (const st of this._interimState.values()) {
      if (st && st.pending && st.pending.timerId !== null && st.pending.timerId !== undefined) {
        this._clearTimer(st.pending.timerId);
      }
      if (st) st.pending = null;
    }
    for (const tid of this._pendingDropTimers.values()) {
      this._clearTimer(tid);
    }
    this._pendingDropTimers.clear();
  }

  _ingestInterimSmoothed(key, transcript, confidence) {
    const raw = String(transcript || '').trim();
    if (!raw) return;

    if (this.shrinkDelayMs <= 0) {
      this._clearInterimTimer(key);
      this.lattice.ingest(key, transcript, { final: false, confidence });
      return;
    }

    const nextTokens = DictationEngineAdapter._normalizeTokens(raw);
    const nextCharLen = DictationEngineAdapter._charLen(raw);
    const hasSpanInLattice = Boolean(this.lattice?.keyToSpan?.has(key));
    let st = this._interimState.get(key);

    if (!st || !hasSpanInLattice) {
      this._clearInterimTimer(key);
      st = {
        appliedText: raw,
        appliedTokens: nextTokens,
        appliedCharLen: nextCharLen,
        pending: null
      };
      this._interimState.set(key, st);
      this.lattice.ingest(key, transcript, { final: false, confidence });
      return;
    }

    if (raw === st.appliedText) {
      this._clearInterimTimer(key);
      return;
    }

    const shrink = DictationEngineAdapter._detectInterimShrink(
      st.appliedTokens,
      st.appliedCharLen,
      nextTokens,
      nextCharLen
    );

    if (!shrink.isShrink) {
      this._clearInterimTimer(key);
      st.appliedText = raw;
      st.appliedTokens = nextTokens;
      st.appliedCharLen = nextCharLen;
      this.lattice.ingest(key, transcript, { final: false, confidence });
      return;
    }

    const delayMs = Math.max(200, Math.round(this.shrinkDelayMs * (shrink.factor || 1)));
    if (st.pending) {
      st.pending.transcript = transcript;
      st.pending.raw = raw;
      st.pending.tokens = nextTokens;
      st.pending.charLen = nextCharLen;
      st.pending.confidence = confidence;
      st.pending.reason = shrink.reason;
      return;
    }

    const expectedSession = this.session;
    st.pending = {
      transcript,
      raw,
      tokens: nextTokens,
      charLen: nextCharLen,
      confidence,
      reason: shrink.reason,
      firstShrankAt: this._now(),
      delayMs,
      timerId: null
    };
    st.pending.timerId = this._setTimer(() => {
      const cur = this._interimState.get(key);
      if (!cur || !cur.pending) return;
      const p = cur.pending;
      cur.pending = null;
      if (!this.isListening || this.session !== expectedSession) return;
      if (this._suppressedEditKeys?.has(key)) return;
      const spanId = this.lattice?.keyToSpan?.get(key);
      const span = spanId ? this.lattice.spans.get(spanId) : null;
      if (!span || span.final) return;
      cur.appliedText = p.raw;
      cur.appliedTokens = p.tokens;
      cur.appliedCharLen = p.charLen;
      this.lattice.ingest(key, p.transcript, { final: false, confidence: p.confidence });
    }, delayMs);
  }

  _reconcileInterimsSmoothed(sessionNum, activeInterimIndices, activeCombinedNorm) {
    if (typeof this.lattice?.reconcileSessionInterims !== 'function') return;
    if (this.reconcileDropDelayMs <= 0) {
      this.lattice.reconcileSessionInterims(sessionNum, activeInterimIndices);
      return;
    }

    const prefix = `${sessionNum}:`;
    const immediateKeep = new Set(activeInterimIndices);

    for (const id of this.lattice.order) {
      const s = this.lattice.spans.get(id);
      if (!s || s.final || !s.key || !s.key.startsWith(prefix)) continue;
      const idxPart = parseInt(s.key.slice(prefix.length), 10);
      if (Number.isNaN(idxPart)) continue;

      if (activeInterimIndices.has(idxPart)) {
        this._clearDropTimer(s.key);
        continue;
      }

      // If this vanished interim's words are already present in active results (merged), drop immediately
      const spanText = this.lattice.items(s)
        .filter(it => !it.empty && it.text)
        .map(it => it.text)
        .join(' ');
      const spanNorm = DictationEngineAdapter._normalizeTokens(spanText).join(' ');
      const wasAbsorbed = Boolean(spanNorm && activeCombinedNorm && activeCombinedNorm.includes(spanNorm));
      if (wasAbsorbed) {
        this._clearDropTimer(s.key);
        this._clearInterimTimer(s.key);
        this._interimState.delete(s.key);
        continue;
      }

      // Otherwise hold briefly to prevent transient ASR disappearance flicker
      immediateKeep.add(idxPart);
      if (!this._pendingDropTimers.has(s.key)) {
        const keyToDrop = s.key;
        const expectedSession = sessionNum;
        const tid = this._setTimer(() => {
          this._pendingDropTimers.delete(keyToDrop);
          if (!this.isListening || this.session !== expectedSession) return;
          this._clearInterimTimer(keyToDrop);
          this._interimState.delete(keyToDrop);
          if (typeof this.lattice?.removeSpanByKey === 'function') {
            this.lattice.removeSpanByKey(keyToDrop, { onlyInterim: true });
          }
        }, this.reconcileDropDelayMs);
        this._pendingDropTimers.set(keyToDrop, tid);
      }
    }

    this.lattice.reconcileSessionInterims(sessionNum, immediateKeep);
  }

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
          this._clearAllSmoothingTimers();
          this._interimState.clear();
          if (this.onAfterBatch) this.onAfterBatch(null, '');
        };
        rec.onresult = e => { if (rec === this.rec) this._onResult(e); };
        rec.onerror = e => {
          if (e.error === 'no-speech' || e.error === 'aborted') return;
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.onStatus('❌ Microphone access denied.'); this.stop(); }
        };
        rec.onend = () => {
          this._clearAllSmoothingTimers();
          this._interimState.clear();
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
          this._clearInterimTimer(key);
          this._interimState.delete(key);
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
          if (handled === true) {
            this._clearInterimTimer(key);
            this._interimState.delete(key);
            continue;
          }
        } else {
          const editingNow = this._isEditModeActive();
          if (editingNow) {
            const isExplicitCancel = /^(?:cancel\s+(?:fix|edit)|never\s*mind|quit\s+edit|exit\s+edit|stop\s+editing)$/i.test(low) ||
              /\b(?:cancel\s+(?:fix|edit)|never\s*mind|exit\s+edit)\s*$/i.test(low);
            const isFinalCancel = r.isFinal && (/^(?:cancel|abort)$/i.test(low) || /\b(?:cancel|abort)\s*$/i.test(low));
            if (isExplicitCancel || isFinalCancel) {
              this._suppressedEditKeys.add(key);
              this._clearInterimTimer(key);
              this._interimState.delete(key);
              this._abortActiveEdit(key);
              this.onStatus('✕ Voice edit cancelled');
              continue;
            }

            const isLiteralBacktrack = /(?:^|\s)literal(?:ly)?$/i.test(low);
            if (isLiteralBacktrack && r.isFinal) {
              this._suppressedEditKeys.add(key);
              this._clearInterimTimer(key);
              this._interimState.delete(key);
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

        if (r.isFinal) {
          this._clearInterimTimer(key);
          this._clearDropTimer(key);
          this._interimState.delete(key);
          this.lattice.ingest(key, r[0].transcript, { final: true, confidence: r.confidence });
          for (const alt of alts) {
            this.lattice.ingest(key, alt.transcript, { asAlt: true, confidence: alt.confidence });
          }
        } else {
          this._clearDropTimer(key);
          this._ingestInterimSmoothed(key, r[0].transcript, r.confidence);
        }
      }

      const activeInterimIndices = new Set();
      const liveParts = [];
      const activeNormParts = [];
      for (let k = 0; k < event.results.length; k++) {
        const res = event.results[k];
        const kId = `${this.session}:${k}`;
        const rawTxt = String(res[0]?.transcript || '').trim();
        if (rawTxt && !this._suppressedEditKeys.has(kId)) {
          const normChunk = DictationEngineAdapter._normalizeTokens(rawTxt).join(' ');
          if (normChunk) activeNormParts.push(normChunk);
        }
        if (!res.isFinal && !this._suppressedEditKeys.has(kId)) {
          activeInterimIndices.add(k);
          const smoothed = this._interimState.get(kId)?.appliedText || rawTxt;
          if (smoothed) liveParts.push(smoothed);
        }
      }
      this._reconcileInterimsSmoothed(this.session, activeInterimIndices, activeNormParts.join(' '));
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
      this._clearAllSmoothingTimers();
      this._interimState.clear();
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
    this._clearAllSmoothingTimers();
    this._interimState.clear();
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
    if (typeof window !== 'undefined' && window.removeEventListener) {
      window.removeEventListener('pagehide', this._onPageHide);
    }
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