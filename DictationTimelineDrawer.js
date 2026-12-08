/**
 * DictationTimelineDrawer: sleek dark-glass playback scrubber & caption exporter
 * (WebVTT with per-word karaoke tags, SRT, Timed JSON) with optional <video> sync.
 */
class DictationTimelineDrawer {
  static _instance = null;

  static open(lattice, policy = null, opts = {}) {
    if (this._instance && this._instance.el && this._instance.el.isConnected) {
      if (this._instance.lattice === lattice) {
        this._instance.close();
        return null;
      }
      this._instance.close();
    }
    const inst = new DictationTimelineDrawer(lattice, policy, opts);
    this._instance = inst;
    inst.mount();
    return inst;
  }

  constructor(lattice, policy = null, opts = {}) {
    this.lattice = lattice;
    this.policy = policy;
    this.surface = opts.surface || lattice?._surface || null;
    this.video = opts.video || null;
    this.el = null;
    this.words = [];
    this.totalMs = 0;
    this.curMs = 0;
    this.playing = false;
    this.speed = 1;
    this._raf = 0;
    this._lastTs = 0;
    this._activeHighlightEl = null;
    this._videoSyncHandler = null;
  }

  _injectStyles() {
    const css = `
      .dtl-drawer {
        position: fixed !important; left: 50% !important; bottom: 20px !important;
        transform: translateX(-50%) !important; z-index: 2147483647 !important;
        width: min(640px, 94vw) !important; box-sizing: border-box !important;
        background: rgba(8, 12, 23, 0.96) !important;
        border: 1.5px solid rgba(0, 242, 254, 0.62) !important;
        border-radius: 14px !important; padding: 10px 14px 12px !important;
        box-shadow: 0 18px 46px rgba(0, 0, 0, 0.82), 0 0 28px rgba(0, 242, 254, 0.18) !important;
        backdrop-filter: blur(16px) !important; color: #e2e8f0 !important;
        font-family: system-ui, -apple-system, sans-serif !important;
        display: flex !important; flex-direction: column !important; gap: 8px !important;
      }
      .dtl-row { display: flex !important; align-items: center !important; gap: 7px !important; flex-wrap: wrap !important; }
      .dtl-btn {
        background: rgba(255, 255, 255, 0.06) !important; border: 1px solid rgba(255, 255, 255, 0.16) !important;
        color: #e2e8f0 !important; border-radius: 999px !important; padding: 4px 10px !important;
        font-family: ui-monospace, Menlo, monospace !important; font-size: 11px !important; font-weight: 700 !important;
        cursor: pointer !important; transition: background 140ms ease, border-color 140ms ease, color 140ms ease !important;
      }
      .dtl-btn:hover { background: rgba(0, 242, 254, 0.16) !important; border-color: #00f2fe !important; color: #ffffff !important; }
      .dtl-btn.pri { background: linear-gradient(135deg, #0284c7, #00f2fe) !important; border-color: transparent !important; color: #070a13 !important; }
      .dtl-btn.active { background: rgba(250, 204, 21, 0.2) !important; border-color: #facc15 !important; color: #fef08a !important; }
      .dtl-time { font-family: ui-monospace, Menlo, monospace !important; font-size: 11px !important; color: #7dd3fc !important; min-width: 96px !important; }
      .dtl-scrub { flex: 1 !important; min-width: 120px !important; accent-color: #00f2fe !important; cursor: pointer !important; }
      .dtl-karaoke {
        background: rgba(255, 255, 255, 0.03) !important; border: 1px solid rgba(255, 255, 255, 0.07) !important;
        border-radius: 8px !important; padding: 7px 10px !important; font-size: 14px !important;
        line-height: 1.5 !important; color: #94a3b8 !important; min-height: 24px !important;
        white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
      }
      .dtl-karaoke-cur { color: #fef08a !important; font-weight: 700 !important; text-shadow: 0 0 10px rgba(250, 204, 21, 0.5) !important; }
      .dtl-karaoke-past { color: #e2e8f0 !important; }
      .ls-playback-active {
        background-color: rgba(0, 242, 254, 0.28) !important; color: #ffffff !important;
        box-shadow: 0 0 10px rgba(0, 242, 254, 0.45) !important; border-radius: 3px !important;
      }
    `;
    let st = document.getElementById('DictationTimelineDrawerStyles');
    if (!st) {
      st = document.createElement('style');
      st.id = 'DictationTimelineDrawerStyles';
      (document.head || document.documentElement).appendChild(st);
    }
    st.textContent = css;
  }

  _fmt(ms) {
    const s = Math.max(0, ms) / 1000;
    const mins = Math.floor(s / 60);
    const secs = (s % 60).toFixed(1).padStart(4, '0');
    return `${String(mins).padStart(2, '0')}:${secs}`;
  }

  _refreshWords() {
    this.words = typeof this.lattice?.getTimedWords === 'function'
      ? this.lattice.getTimedWords(this.policy)
      : [];
    this.totalMs = this.words.length ? Math.max(400, this.words[this.words.length - 1].t1) : 0;
    if (this.scrubEl) {
      this.scrubEl.max = String(Math.max(100, this.totalMs));
    }
  }

  mount() {
    this._injectStyles();
    this._refreshWords();

    const mkBtn = (label, title, cls, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dtl-btn' + (cls ? ' ' + cls : '');
      b.textContent = label;
      if (title) b.title = title;
      b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); fn(b); };
      return b;
    };

    this.el = document.createElement('div');
    this.el.className = 'dtl-drawer';
    this.el.setAttribute('data-style-exclude', 'true');
    this.el.setAttribute('data-aardvark-ignore', 'true');

    this.playBtn = mkBtn('▶ Play', 'Play/pause word timeline', 'pri', () => this.togglePlay());
    this.speedBtn = mkBtn('1×', 'Cycle playback speed', '', () => {
      const speeds = [0.75, 1, 1.5, 2];
      this.speed = speeds[(speeds.indexOf(this.speed) + 1) % speeds.length];
      this.speedBtn.textContent = `${this.speed}×`;
    });

    this.scrubEl = document.createElement('input');
    this.scrubEl.type = 'range';
    this.scrubEl.className = 'dtl-scrub';
    this.scrubEl.min = '0';
    this.scrubEl.max = String(Math.max(100, this.totalMs));
    this.scrubEl.value = '0';
    this.scrubEl.oninput = () => {
      this.curMs = Number(this.scrubEl.value) || 0;
      this._renderPlayhead();
    };

    this.timeEl = document.createElement('span');
    this.timeEl.className = 'dtl-time';
    this.timeEl.textContent = `${this._fmt(0)} / ${this._fmt(this.totalMs)}`;

    const closeBtn = mkBtn('✕', 'Close timeline drawer', '', () => this.close());

    const row1 = document.createElement('div');
    row1.className = 'dtl-row';
    row1.append(this.playBtn, this.speedBtn, this.scrubEl, this.timeEl, closeBtn);

    this.karaokeEl = document.createElement('div');
    this.karaokeEl.className = 'dtl-karaoke';

    const dl = (filename, content, mime) => {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const vttBtn = mkBtn('⬇ WebVTT', 'Download WebVTT karaoke captions', '', () => {
      if (typeof this.lattice.exportWebVTT === 'function') {
        dl(`dictation-${stamp()}.vtt`, this.lattice.exportWebVTT(this.policy), 'text/vtt;charset=utf-8');
      }
    });
    const srtBtn = mkBtn('⬇ SRT', 'Download SubRip (.srt) captions', '', () => {
      if (typeof this.lattice.exportSRT === 'function') {
        dl(`dictation-${stamp()}.srt`, this.lattice.exportSRT(this.policy), 'text/plain;charset=utf-8');
      }
    });
    const jsonBtn = mkBtn('⬇ JSON', 'Download full timed JSON', '', () => {
      if (typeof this.lattice.exportTimedJSON === 'function') {
        dl(`dictation-${stamp()}.json`, this.lattice.exportTimedJSON(this.policy), 'application/json;charset=utf-8');
      }
    });
    const copyVttBtn = mkBtn('📋 Copy VTT', 'Copy WebVTT to clipboard', '', async (b) => {
      if (typeof this.lattice.exportWebVTT !== 'function') return;
      const vtt = this.lattice.exportWebVTT(this.policy);
      try { await navigator.clipboard.writeText(vtt); } catch (_) {}
      const orig = b.textContent;
      b.textContent = '✓ Copied';
      setTimeout(() => { b.textContent = orig; }, 1100);
    });

    const pageVideo = this.video || document.querySelector('video');
    this.videoSyncBtn = pageVideo ? mkBtn('🎬 Sync Video', 'Lock word timeline to playing <video>', '', () => this.toggleVideoSync(pageVideo)) : null;

    const row2 = document.createElement('div');
    row2.className = 'dtl-row';
    row2.append(vttBtn, srtBtn, jsonBtn, copyVttBtn);
    if (this.videoSyncBtn) row2.appendChild(this.videoSyncBtn);

    this.el.append(row1, this.karaokeEl, row2);
    document.body.appendChild(this.el);

    this._unsubL = this.lattice?.on?.(() => {
      this._refreshWords();
      this._renderPlayhead();
    });
    this._renderPlayhead();
  }

  toggleVideoSync(videoEl) {
    if (!videoEl) return;
    if (this._videoSyncHandler) {
      videoEl.removeEventListener('timeupdate', this._videoSyncHandler);
      this._videoSyncHandler = null;
      if (this.videoSyncBtn) this.videoSyncBtn.classList.remove('active');
      return;
    }
    this.playing = false;
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
    if (this.playBtn) this.playBtn.textContent = '▶ Play';
    this._videoSyncHandler = () => {
      this.curMs = Math.round((videoEl.currentTime || 0) * 1000);
      if (this.scrubEl) this.scrubEl.value = String(Math.min(this.totalMs, this.curMs));
      this._renderPlayhead();
    };
    videoEl.addEventListener('timeupdate', this._videoSyncHandler);
    if (this.videoSyncBtn) this.videoSyncBtn.classList.add('active');
    this._videoSyncHandler();
  }

  togglePlay() {
    this._refreshWords();
    if (!this.words.length) return;
    this.playing = !this.playing;
    if (this.playBtn) this.playBtn.textContent = this.playing ? '⏸ Pause' : '▶ Play';
    if (this.playing) {
      if (this.curMs >= this.totalMs) this.curMs = 0;
      this._lastTs = performance.now();
      const tick = (now) => {
        if (!this.playing) return;
        const dt = Math.min(80, Math.max(0, now - this._lastTs));
        this._lastTs = now;
        this.curMs += dt * this.speed;
        if (this.curMs >= this.totalMs) {
          this.curMs = this.totalMs;
          this.playing = false;
          if (this.playBtn) this.playBtn.textContent = '▶ Play';
        }
        if (this.scrubEl) this.scrubEl.value = String(Math.round(this.curMs));
        this._renderPlayhead();
        if (this.playing) this._raf = requestAnimationFrame(tick);
      };
      this._raf = requestAnimationFrame(tick);
    } else if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
  }

  _clearDocHighlight() {
    if (this._activeHighlightEl) {
      this._activeHighlightEl.classList.remove('ls-playback-active');
      this._activeHighlightEl = null;
    }
  }

  _renderPlayhead() {
    if (this.timeEl) this.timeEl.textContent = `${this._fmt(this.curMs)} / ${this._fmt(this.totalMs)}`;
    if (!this.words.length) {
      if (this.karaokeEl) this.karaokeEl.textContent = 'No timed words yet — dictate a sentence to scrub & export.';
      this._clearDocHighlight();
      return;
    }

    let activeIdx = 0;
    for (let i = 0; i < this.words.length; i++) {
      if (this.curMs >= this.words[i].t0) activeIdx = i;
      else break;
    }

    const start = Math.max(0, activeIdx - 5);
    const end = Math.min(this.words.length, activeIdx + 8);
    if (this.karaokeEl) {
      this.karaokeEl.replaceChildren();
      for (let i = start; i < end; i++) {
        const w = this.words[i];
        const sp = document.createElement('span');
        if (i < activeIdx) sp.className = 'dtl-karaoke-past';
        else if (i === activeIdx) sp.className = 'dtl-karaoke-cur';
        sp.textContent = (i > start && w.kind !== 'punct' ? ' ' : '') + w.text;
        this.karaokeEl.appendChild(sp);
      }
    }

    this._clearDocHighlight();
    const curW = this.words[activeIdx];
    if (curW && this.surface?.doc) {
      const el = this.surface.doc.querySelector(`.ls-w[data-wk="${curW.spanId}:${curW.idx}"]`);
      if (el) {
        el.classList.add('ls-playback-active');
        this._activeHighlightEl = el;
        el.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  close() {
    this.playing = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._videoSyncHandler) {
      const v = this.video || document.querySelector('video');
      if (v) v.removeEventListener('timeupdate', this._videoSyncHandler);
      this._videoSyncHandler = null;
    }
    if (this._unsubL) this._unsubL();
    this._clearDocHighlight();
    if (this.el) this.el.remove();
    if (DictationTimelineDrawer._instance === this) DictationTimelineDrawer._instance = null;
  }
}

globalThis.DictationTimelineDrawer = DictationTimelineDrawer;
if (typeof module !== 'undefined' && module.exports) module.exports = DictationTimelineDrawer;