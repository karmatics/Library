class DictationSettings {

  static KEY = 'dictation_exp_flags_v3';
  static _listeners = new Set();

  static defaults() {
      return {
        tentativePopup: true,
        interimDisplay: 'inline',
        fluxTheme: 'green-on-black',
        interimPopupOnly: false,
        smoothGlideCommit: true,
        mouseVoiceEdit: true,
        triggerMode: 'both',
        requireMouseHoverForFix: true,
        retroactivePullEnabled: true,
        lockHoverOnEdit: true,
        autoCommitEditOnFinal: false,
        dedupBoundaryEcho: true,
        dragMoveMode: false,
        clickBetweenWordsInserts: false,
        clickMovesWriteHead: false,
        autoReturnWriteHeadSec: 0,
        literalEscape: true,
        jointsMode: true,
        formattingEnabled: true,
        voiceUndoEnabled: true,
        autoOpenControls: false,
        logRawSpeech: true,
        autoClearSnapshotsOnCopy: true,
        anchorRadius: 16,
        whisperEnabled: false,
        whisperUrl: 'ws://localhost:9090',
        whisperAuthority: 'punct-and-suggest'
      };
    }
  static get() {
    const base = this.defaults();
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(this.KEY);
        if (raw) Object.assign(base, JSON.parse(raw));
      }
    } catch (e) {}
    return base;
  }

  static set(patch) {
    const next = { ...this.get(), ...patch };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.KEY, JSON.stringify(next));
      }
    } catch (e) {}
    this._listeners.forEach(fn => { try { fn(next); } catch (e) {} });
    return next;
  }

  static reset() {
    const def = this.defaults();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.KEY, JSON.stringify(def));
      }
    } catch (e) {}
    this._listeners.forEach(fn => { try { fn(def); } catch (e) {} });
    return def;
  }

  static subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }
}

class DictationSnapshotter {
  static shots = [];
  static MAX_SHOTS = 6;

  static captureComposer(composer) {
      if (!composer || !composer.element) return null;
      const el = composer.element;
      const rootRect = el.getBoundingClientRect();
      const surface = composer.surface;
      const surfRect = surface?.root?.getBoundingClientRect() || rootRect;

      const scale = 1.5;
      const pad = 14;
      let minX = rootRect.left;
      let minY = rootRect.top;
      let maxX = rootRect.right;
      let maxY = rootRect.bottom;

      const popVisible = surface?.tentativePop && surface.tentativePop.style.display !== 'none';
      const popRect = popVisible ? surface.tentativePop.getBoundingClientRect() : null;
      if (popRect && popRect.width > 0) {
        minX = Math.min(minX, popRect.left);
        minY = Math.min(minY, popRect.top);
        maxX = Math.max(maxX, popRect.right);
        maxY = Math.max(maxY, popRect.bottom);
      }

      const totalW = Math.max(320, Math.round(maxX - minX + pad * 2));
      const totalH = Math.max(160, Math.round(maxY - minY + pad * 2));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(totalW * scale);
      canvas.height = Math.round(totalH * scale);
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);

      const ox = -minX + pad;
      const oy = -minY + pad;

      ctx.fillStyle = '#04070e';
      ctx.fillRect(0, 0, totalW, totalH);

      const rx = rootRect.left + ox;
      const ry = rootRect.top + oy;
      ctx.fillStyle = '#090d16';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      this._roundRect(ctx, rx, ry, rootRect.width, rootRect.height, 8, true, true);

      const toolbarH = Math.max(28, surfRect.top - rootRect.top);
      ctx.fillStyle = '#11151c';
      ctx.fillRect(rx + 1, ry + 1, rootRect.width - 2, toolbarH - 1);
      ctx.fillStyle = '#00f2fe';
      ctx.font = 'bold 11px monospace';
      const statusTxt = composer.statusEl?.textContent || 'Dictation';
      ctx.fillText(`Shot #${this.shots.length + 1} • ${statusTxt}`, rx + 10, ry + 18);

      ctx.save();
      ctx.beginPath();
      ctx.rect(surfRect.left + ox, surfRect.top + oy, surfRect.width, surfRect.height);
      ctx.clip();

      if (surface?.doc) {
        const spans = surface.doc.querySelectorAll('.ls-w, .ls-joint, .ls-head, .ls-head-caret');
        spans.forEach(node => {
          const nr = node.getBoundingClientRect();
          if (!nr.width || !nr.height) return;
          const x = nr.left + ox;
          const y = nr.top + oy;

          if (node.classList.contains('ls-head-caret')) {
            ctx.fillStyle = '#00f2fe';
            ctx.fillRect(x, y, 2, nr.height);
            return;
          }
          if (node.classList.contains('ls-head')) {
            ctx.fillStyle = 'rgba(0,242,254,0.22)';
            this._roundRect(ctx, x, y, nr.width, nr.height, 5, true, false);
            ctx.fillStyle = '#00f2fe';
            ctx.fillRect(x + nr.width - 4, y + 3, 2, nr.height - 6);
            return;
          }

          if (node.classList.contains('ls-sel')) {
            ctx.fillStyle = 'rgba(0,242,254,0.28)';
            ctx.fillRect(x, y, nr.width, nr.height);
          } else if (node.classList.contains('ls-joint-sel')) {
            ctx.fillStyle = 'rgba(16,185,129,0.42)';
            ctx.fillRect(x, y, nr.width, nr.height);
          } else if (node.classList.contains('ls-hover-target')) {
            ctx.fillStyle = 'rgba(245,158,11,0.26)';
            ctx.fillRect(x, y, nr.width, nr.height);
          } else if (node.classList.contains('ls-splice-preview')) {
            ctx.fillStyle = 'rgba(0,255,102,0.24)';
            ctx.fillRect(x, y, nr.width, nr.height);
          } else if (node.classList.contains('ls-drag-sel')) {
            ctx.fillStyle = 'rgba(192,132,252,0.32)';
            ctx.fillRect(x, y, nr.width, nr.height);
          }

          const compFont = window.getComputedStyle(node).font || '17px system-ui, sans-serif';
          if (node.classList.contains('ls-w')) {
            ctx.fillStyle = node.classList.contains('ls-cmd') ? '#7dd3fc'
              : (node.classList.contains('ls-literal') ? '#fbbf24' : '#f1f5f9');
            ctx.font = compFont;
            ctx.fillText(node.textContent || '', x, y + nr.height - 4);
          } else if (node.classList.contains('ls-joint')) {
            const pEl = node.querySelector('.ls-joint-punct');
            if (pEl && pEl.textContent) {
              ctx.fillStyle = '#38bdf8';
              ctx.font = compFont;
              ctx.fillText(pEl.textContent, x, y + nr.height - 4);
            }
          }
        });
      }
      ctx.restore();

      if (surface?.speakingDock && surface.speakingDock.classList.contains('visible')) {
        const dr = surface.speakingDock.getBoundingClientRect();
        const dx = dr.left + ox;
        const dy = dr.top + oy;
        const isEdit = surface.speakingDock.classList.contains('edit-mode');
        const isIdle = surface.speakingDock.classList.contains('idle');
        ctx.fillStyle = isEdit ? '#0d0904' : (isIdle ? '#070a13' : '#050b09');
        ctx.fillRect(dx, dy, dr.width, dr.height);
        ctx.fillStyle = isEdit ? '#f59e0b' : (isIdle ? '#1e293b' : '#00ff66');
        ctx.fillRect(dx, dy, dr.width, 2);
        ctx.fillStyle = isIdle ? '#475569' : '#ffffff';
        ctx.font = isIdle ? 'italic 13px system-ui, sans-serif' : '19px system-ui, sans-serif';
        ctx.fillText((surface.shelfText?.textContent || '').slice(0, 62), dx + 12, dy + 24);
        ctx.fillStyle = isEdit ? '#f59e0b' : (isIdle ? '#64748b' : '#00ff66');
        ctx.font = 'bold 10px monospace';
        ctx.fillText(surface.shelfLabel?.textContent || '', dx + 12, dy + dr.height - 8);
      }

      // Draw translucent dual-bezier beam if active
      if (surface?.beamSvg && surface.beamSvg.style.display !== 'none' && surface._beamCur) {
        const sr = surface.shell.getBoundingClientRect();
        const bx = sr.left + ox;
        const by = sr.top + oy;
        const c = surface._beamCur;
        const midY = (c.tY + c.dY) * 0.5;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(bx + c.tL, by + c.tY);
        ctx.bezierCurveTo(bx + c.tL, by + midY, bx + c.dL, by + midY, bx + c.dL, by + c.dY);
        ctx.lineTo(bx + c.dR, by + c.dY);
        ctx.bezierCurveTo(bx + c.dR, by + midY, bx + c.tR, by + midY, bx + c.tR, by + c.tY);
        ctx.closePath();
        ctx.fillStyle = surface.speakingDock.classList.contains('edit-mode') ? 'rgba(245,158,11,0.16)' : 'rgba(0,255,102,0.16)';
        ctx.fill();
        ctx.strokeStyle = surface.speakingDock.classList.contains('edit-mode') ? '#f59e0b' : '#00ff66';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }

      if (popRect && popRect.width > 0) {
        const px = popRect.left + ox;
        const py = popRect.top + oy;
        ctx.fillStyle = '#000000';
        ctx.strokeStyle = '#00ff66';
        ctx.lineWidth = 2;
        this._roundRect(ctx, px, py, popRect.width, popRect.height, 8, true, true);
        ctx.fillStyle = '#00ff66';
        ctx.font = 'bold 10px monospace';
        ctx.fillText(surface.tentativeHeader?.textContent || 'Interim', px + 10, py + 16);
        ctx.fillStyle = '#ffffff';
        ctx.font = '16px system-ui, sans-serif';
        ctx.fillText((surface.tentativeText?.textContent || '').slice(0, 56), px + 10, py + 38);
      }

      const shot = {
        id: 'shot_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        canvas,
        dataUrl: canvas.toDataURL('image/png'),
        width: totalW,
        height: totalH,
        label: statusTxt
      };
      this.shots.push(shot);
      if (this.shots.length > this.MAX_SHOTS) this.shots.shift();
      return shot;
    }
  static _roundRect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  static buildCombinedCanvas() {
    if (!this.shots.length) return null;
    if (this.shots.length === 1) return this.shots[0].canvas;

    const cols = this.shots.length <= 2 ? 1 : 2;
    const rows = Math.ceil(this.shots.length / cols);
    const cellW = 460;
    const cellH = 240;
    const gap = 10;

    const out = document.createElement('canvas');
    out.width = cols * cellW + (cols + 1) * gap;
    out.height = rows * cellH + (rows + 1) * gap;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#020408';
    ctx.fillRect(0, 0, out.width, out.height);

    this.shots.forEach((s, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const x = gap + c * (cellW + gap);
      const y = gap + r * (cellH + gap);
      ctx.fillStyle = '#070a13';
      ctx.strokeStyle = '#1e293b';
      ctx.fillRect(x, y, cellW, cellH);
      ctx.strokeRect(x, y, cellW, cellH);

      const scale = Math.min(cellW / s.canvas.width, (cellH - 18) / s.canvas.height);
      const dw = s.canvas.width * scale;
      const dh = s.canvas.height * scale;
      ctx.drawImage(s.canvas, x + (cellW - dw) / 2, y + 18 + (cellH - 18 - dh) / 2, dw, dh);
      ctx.fillStyle = '#00f2fe';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(`#${idx + 1} (${s.ts})`, x + 6, y + 12);
    });
    return out;
  }

  static async copyCombinedToClipboard(clearAfter = false) {
    const canvas = this.buildCombinedCanvas();
    if (!canvas) return { ok: false, error: 'No snapshots yet.' };
    const count = this.shots.length;

    const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
    if (!blob) return { ok: false, error: 'Canvas export failed.' };

    try {
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        if (clearAfter) this.shots = [];
        return { ok: true, count, method: 'clipboard' };
      }
    } catch (e) {}

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dictation_snapshots_${Date.now()}.png`;
    a.click();
    URL.revokeObjectURL(url);
    if (clearAfter) this.shots = [];
    return { ok: true, count, method: 'download' };
  }

  static clear() {
    this.shots = [];
  }
}

class DictationAnchorMatcher {
  static norm(w) {
    return String(w || '').toLowerCase().replace(/[^a-z0-9']/g, '');
  }

  static similar(a, b) {
    const na = this.norm(a);
    const nb = this.norm(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    if (na.length < 4 || nb.length < 4) return false;
    if (Math.abs(na.length - nb.length) > 1) return false;
    let diffs = 0;
    let i = 0, j = 0;
    while (i < na.length && j < nb.length) {
      if (na[i] === nb[j]) { i++; j++; continue; }
      diffs++;
      if (diffs > 1) return false;
      if (na.length > nb.length) i++;
      else if (nb.length > na.length) j++;
      else { i++; j++; }
    }
    if (i < na.length || j < nb.length) diffs++;
    return diffs <= 1;
  }

  static _matchesAt(wordItems, startIdx, spokenSlice) {
    if (startIdx < 0 || startIdx + spokenSlice.length > wordItems.length) return false;
    for (let k = 0; k < spokenSlice.length; k++) {
      if (!this.similar(wordItems[startIdx + k].text, spokenSlice[k])) return false;
    }
    return true;
  }

  static findBestSplice(wordItems, hoverIdx, spokenWords, radius = 16) {
    if (!wordItems.length || !spokenWords.length) return null;
    const hIdx = Math.max(0, Math.min(wordItems.length - 1, hoverIdx ?? wordItems.length - 1));
    const winStart = Math.max(0, hIdx - radius);
    const winEnd = Math.min(wordItems.length - 1, hIdx + radius);
    const R = spokenWords.slice();

    let bestTwo = null;
    for (let pLen = Math.min(3, R.length); pLen >= 1; pLen--) {
      for (let sLen = Math.min(3, R.length - pLen); sLen >= 1; sLen--) {
        const leftAnchor = R.slice(0, pLen);
        const rightAnchor = R.slice(R.length - sLen);
        for (let lStart = winStart; lStart <= winEnd - pLen + 1; lStart++) {
          if (!this._matchesAt(wordItems, lStart, leftAnchor)) continue;
          const minRStart = lStart + pLen;
          for (let rStart = minRStart; rStart <= winEnd - sLen + 1; rStart++) {
            if (!this._matchesAt(wordItems, rStart, rightAnchor)) continue;
            const spanLeft = lStart;
            const spanRight = rStart + sLen - 1;
            const coversHover = hIdx >= spanLeft && hIdx <= spanRight;
            const dist = coversHover ? 0 : Math.min(Math.abs(hIdx - spanLeft), Math.abs(hIdx - spanRight));
            const gap = rStart - (lStart + pLen);
            const score = (pLen + sLen) * 120 + (coversHover ? 260 : 0) - dist * 14 - Math.max(0, gap - 6) * 3;

            if (!bestTwo || score > bestTwo.score) {
              bestTwo = {
                mode: 'two-sided',
                score,
                pLen,
                sLen,
                leftStart: lStart,
                leftEnd: lStart + pLen - 1,
                rightStart: rStart,
                rightEnd: rStart + sLen - 1,
                replaceStart: lStart + pLen,
                replaceEnd: rStart - 1,
                newMidTokens: R.slice(pLen, R.length - sLen),
                previewStart: lStart,
                previewEnd: rStart + sLen - 1,
                trace: `Anchored "${leftAnchor.join(' ')}" [#${lStart}] ... "${rightAnchor.join(' ')}" [#${rStart}]`
              };
            }
          }
        }
      }
    }
    if (bestTwo) return bestTwo;

    let bestOne = null;
    for (let pLen = Math.min(3, R.length - 1); pLen >= 1; pLen--) {
      const leftAnchor = R.slice(0, pLen);
      for (let lStart = winStart; lStart <= Math.min(hIdx, winEnd - pLen + 1); lStart++) {
        if (!this._matchesAt(wordItems, lStart, leftAnchor)) continue;
        const repStart = lStart + pLen;
        const repEnd = Math.min(wordItems.length - 1, Math.max(hIdx, repStart));
        const dist = Math.abs(hIdx - lStart);
        const score = pLen * 90 - dist * 10;
        if (!bestOne || score > bestOne.score) {
          bestOne = {
            mode: 'left-anchor',
            score,
            leftStart: lStart,
            leftEnd: lStart + pLen - 1,
            replaceStart: repStart,
            replaceEnd: repEnd,
            newMidTokens: R.slice(pLen),
            previewStart: lStart,
            previewEnd: repEnd,
            trace: `Left-anchored "${leftAnchor.join(' ')}" [#${lStart}]`
          };
        }
      }
    }

    for (let sLen = Math.min(3, R.length - 1); sLen >= 1; sLen--) {
      const rightAnchor = R.slice(R.length - sLen);
      for (let rStart = Math.max(winStart, hIdx); rStart <= winEnd - sLen + 1; rStart++) {
        if (!this._matchesAt(wordItems, rStart, rightAnchor)) continue;
        const repEnd = rStart - 1;
        const repStart = Math.max(0, Math.min(hIdx, repEnd));
        const dist = Math.abs(rStart - hIdx);
        const score = sLen * 90 - dist * 10;
        if (!bestOne || score > bestOne.score) {
          bestOne = {
            mode: 'right-anchor',
            score,
            rightStart: rStart,
            rightEnd: rStart + sLen - 1,
            replaceStart: repStart,
            replaceEnd: repEnd,
            newMidTokens: R.slice(0, R.length - sLen),
            previewStart: repStart,
            previewEnd: rStart + sLen - 1,
            trace: `Right-anchored "${rightAnchor.join(' ')}" [#${rStart}]`
          };
        }
      }
    }
    if (bestOne) return bestOne;

    return {
      mode: 'direct-hover',
      score: 10,
      replaceStart: hIdx,
      replaceEnd: hIdx,
      newMidTokens: R,
      previewStart: hIdx,
      previewEnd: hIdx,
      trace: `Direct replace of hovered "${wordItems[hIdx].text}" [#${hIdx}]`
    };
  }
}

class DictationControlDialog {
  static _dlg = null;
  static _activeComposer = null;
  static _traceLog = [];
  static _bodyEl = null;
  static _showCaptureDrawer = true;

  static logTrace(msg) {
    const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    this._traceLog.unshift(`[${t}] ${msg}`);
    if (this._traceLog.length > 14) this._traceLog.length = 14;
    this.refresh();
  }

  static setActiveComposer(composer) {
    this._activeComposer = composer;
    this.refresh();
  }

  static open(composer = null) {
    if (composer) this._activeComposer = composer;

    if (this._dlg && this._dlg.element && this._dlg.element.isConnected) {
      if (typeof this._dlg.bringToFront === 'function') this._dlg.bringToFront();
      this.refresh();
      return this._dlg;
    }

    this._bodyEl = makeElement('div', {
      style: {
        display: 'flex', flexDirection: 'column', gap: '9px', color: '#e2e8f0',
        fontFamily: 'system-ui, -apple-system, monospace', fontSize: '11.5px'
      }
    });

    const w = Math.min(410, window.innerWidth - 20);
    const h = Math.min(600, window.innerHeight - 40);

    if (typeof UITools !== 'undefined' && typeof UITools.makeDialog === 'function') {
      this._dlg = UITools.makeDialog({
        title: '🎛️ Dictation Lab — Experimental Controls',
        stateId: 'dictation_lab_controls',
        size: [w, h],
        position: [Math.max(12, window.innerWidth - w - 18), 64],
        contentElement: this._bodyEl,
        appendTo: document.body,
        onClose: () => {
          this._dlg = null;
          this._bodyEl = null;
        }
      });
    } else {
      const panel = makeElement('div', {
        style: {
          position: 'fixed', top: '64px', right: '18px', width: `${w}px`, maxHeight: `${h}px`,
          zIndex: '2147483645', background: 'rgba(15, 22, 36, 0.98)', border: '1.5px solid #00f2fe',
          borderRadius: '10px', boxShadow: '0 14px 40px rgba(0,0,0,0.85)', display: 'flex', flexDirection: 'column', overflow: 'hidden'
        }
      });
      const hdr = makeElement('div', {
        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#0b1120', borderBottom: '1px solid #1e293b', color: '#00f2fe', fontWeight: 'bold', fontSize: '12px' }
      }, [
        makeElement('span', {}, '🎛️ Dictation Lab — Experimental Controls'),
        makeElement('button', { type: 'button', style: { background: 'none', border: 'none', color: '#ff7b72', cursor: 'pointer', fontSize: '14px' }, onclick: () => { panel.remove(); this._dlg = null; this._bodyEl = null; } }, '✕')
      ]);
      const bodyWrap = makeElement('div', { style: { padding: '10px', overflowY: 'auto', flex: '1' } }, this._bodyEl);
      panel.append(hdr, bodyWrap);
      document.body.appendChild(panel);
      this._dlg = { element: panel, bringToFront: () => {}, close: () => { panel.remove(); this._dlg = null; this._bodyEl = null; } };
    }

    this.refresh();
    return this._dlg;
  }

  static refresh() {
      if (!this._bodyEl) return;
      const cfg = DictationSettings.get();
      const comp = this._activeComposer;
      const lattice = comp?.lattice || null;

      this._bodyEl.innerHTML = '';

      const isEdit = Boolean(comp?._voiceEdit?.active);
      const isList = Boolean(comp?.adapter?.isListening);
      const shotCount = DictationSnapshotter.shots.length;

      const snapBtn = makeElement('button', {
        className: 'dr-nav-btn',
        style: { padding: '4px 10px', fontSize: '11px', color: '#a7f3d0', borderColor: '#10b98188', background: 'rgba(16,185,129,0.12)', fontWeight: 'bold' },
        onclick: async () => {
          if (!comp) return;
          DictationSnapshotter.captureComposer(comp);
          const res = await DictationSnapshotter.copyCombinedToClipboard(false);
          this._showCaptureDrawer = true;
          this.logTrace(`📸 Captured shot #${DictationSnapshotter.shots.length} (${res.method || 'ready'})`);
          this.refresh();
        }
      }, `📸 Snap Shot (${shotCount})`);

      const copyAllTopBtn = makeElement('button', {
        className: 'dr-nav-btn primary',
        style: { padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', opacity: shotCount ? '1' : '0.45' },
        onclick: async () => {
          const res = await DictationSnapshotter.copyCombinedToClipboard(cfg.autoClearSnapshotsOnCopy);
          if (res.ok) {
            copyAllTopBtn.textContent = `✓ Copied ${res.count}!`;
            setTimeout(() => this.refresh(), 900);
          }
        }
      }, `📋 Copy Grid`);

      const moreSnapBtn = makeElement('button', {
        className: 'dr-nav-btn',
        style: { padding: '4px 8px', fontSize: '11px', fontWeight: 'bold', color: this._showCaptureDrawer ? '#00f2fe' : '#cbd5e1' },
        onclick: () => { this._showCaptureDrawer = !this._showCaptureDrawer; this.refresh(); }
      }, '⋯');

      this._bodyEl.appendChild(makeElement('div', {
        style: {
          padding: '8px 10px', borderRadius: '8px',
          background: isEdit ? 'rgba(0,255,102,0.12)' : (isList ? 'rgba(0,242,254,0.1)' : '#0b1120'),
          border: `1px solid ${isEdit ? '#00ff66' : (isList ? '#00f2fe' : '#1e293b')}`,
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap'
        }
      }, [
        makeElement('strong', { style: { color: isEdit ? '#00ff66' : (isList ? '#00f2fe' : '#94a3b8'), fontSize: '11px', flex: '1' } },
          isEdit ? '✏️ FIX/EDIT MODE ACTIVE (say "done")' : (isList ? '🔴 Listening Active' : '🔇 Idle — Ready')
        ),
        makeElement('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } }, [
          snapBtn, copyAllTopBtn, moreSnapBtn
        ])
      ]));

      // Mode Checkbox + 5 Zero-Reflow Color/Background Presets
      const isInlineMode = cfg.interimDisplay === 'inline';
      const modeBox = makeElement('div', {
        style: {
          display: 'flex', flexDirection: 'column', gap: '7px',
          padding: '8px 10px', borderRadius: '8px',
          background: isInlineMode ? 'rgba(74, 222, 128, 0.1)' : 'rgba(255,255,255,0.03)',
          border: `1.5px solid ${isInlineMode ? '#4ade80' : '#334155'}`
        }
      });

      modeBox.appendChild(makeElement('label', {
        style: { display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }
      }, [
        makeElement('input', {
          type: 'checkbox',
          checked: isInlineMode,
          style: { accentColor: '#4ade80', width: '16px', height: '16px', cursor: 'pointer' },
          onchange: (e) => {
            const nextStyle = e.target.checked ? 'inline' : 'shelf';
            DictationSettings.set({ interimDisplay: nextStyle, interimPopupOnly: !e.target.checked });
            if (comp?.surface) comp.surface.requestRender();
            this.refresh();
          }
        }),
        makeElement('div', { style: { display: 'flex', flexDirection: 'column', gap: '1px' } }, [
          makeElement('strong', { style: { fontSize: '11.5px', color: isInlineMode ? '#4ade80' : '#e2e8f0' } }, '✨ Inline Color Flow (No Separate Box)'),
          makeElement('span', { style: { fontSize: '10px', color: '#94a3b8' } }, 'Checked: smooth color cross-fade inline (same font size, zero wiggle). Unchecked: dock below.')
        ])
      ]));

      if (isInlineMode) {
        const themes = [
          { id: 'green-on-black', label: 'Green on Black', fg: '#4ade80', bg: '#000000' },
          { id: 'white-on-gray', label: 'White on Gray', fg: '#ffffff', bg: '#1e293b' },
          { id: 'green-text', label: 'Green Text Only', fg: '#4ade80', bg: 'transparent' },
          { id: 'cyan-tint', label: 'Cyan Tint', fg: '#7dd3fc', bg: 'rgba(56,189,248,0.14)' },
          { id: 'dark-on-amber', label: 'Dark on Amber', fg: '#1c0f02', bg: '#fbbf24' }
        ];
        const themeRow = makeElement('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap', paddingTop: '4px', borderTop: '1px solid rgba(255,255,255,0.08)' } });
        themes.forEach(th => {
          const active = (cfg.fluxTheme || 'green-on-black') === th.id;
          themeRow.appendChild(makeElement('button', {
            type: 'button',
            style: {
              background: th.bg, color: th.fg,
              border: active ? '2px solid #ffffff' : '1px solid #475569',
              borderRadius: '3px', padding: '3px 7px', fontSize: '10px', fontWeight: '600', cursor: 'pointer'
            },
            onclick: () => {
              DictationSettings.set({ fluxTheme: th.id });
              if (comp?.surface) comp.surface.requestRender();
              this.refresh();
            }
          }, th.label));
        });
        modeBox.appendChild(themeRow);
      }
      this._bodyEl.appendChild(modeBox);

      if (this._showCaptureDrawer) {
        const tray = makeElement('div', {
          style: {
            background: '#050811', border: '1px solid #10b98155', borderRadius: '8px',
            padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px'
          }
        });
        tray.appendChild(makeElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
          makeElement('span', { style: { color: '#10b981', fontWeight: 'bold', fontSize: '10.5px' } }, `Multi-Shot Capture Tray (${shotCount}/${DictationSnapshotter.MAX_SHOTS})`),
          makeElement('button', {
            className: 'dr-nav-btn',
            style: { padding: '2px 7px', fontSize: '10px', color: '#ff7b72' },
            onclick: () => { DictationSnapshotter.clear(); this.refresh(); }
          }, '🗑️ Clear Shots')
        ]));

        if (shotCount === 0) {
          tray.appendChild(makeElement('div', { style: { color: '#64748b', fontStyle: 'italic', fontSize: '10.5px' } }, 'Press "📸 Snap Shot" 1–4 times, then hit "📋 Copy Grid" to paste them all in one PNG!'));
        } else {
          const grid = makeElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '6px' } });
          DictationSnapshotter.shots.forEach((s, i) => {
            grid.appendChild(makeElement('div', {
              style: { background: '#0b1120', border: '1px solid #1e293b', borderRadius: '6px', padding: '4px', display: 'flex', flexDirection: 'column', gap: '3px' }
            }, [
              makeElement('img', { src: s.dataUrl, style: { width: '100%', height: '56px', objectFit: 'contain', borderRadius: '3px', background: '#04070e' } }),
              makeElement('div', { style: { fontSize: '9px', color: '#94a3b8', display: 'flex', justifyContent: 'space-between' } }, [
                makeElement('span', {}, `#${i + 1} ${s.ts}`),
                makeElement('button', {
                  style: { background: 'none', border: 'none', color: '#ff7b72', cursor: 'pointer', fontSize: '9px', padding: 0 },
                  onclick: () => { DictationSnapshotter.shots.splice(i, 1); this.refresh(); }
                }, '✕')
              ])
            ]));
          });
          tray.appendChild(grid);
        }
        this._bodyEl.appendChild(tray);
      }

      const undoCount = lattice?._undoStack?.length || 0;
      const redoCount = lattice?._redoStack?.length || 0;
      this._bodyEl.appendChild(makeElement('div', {
        style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }
      }, [
        makeElement('button', {
          className: 'dr-nav-btn',
          style: { flex: 1, justifyContent: 'center', fontSize: '11px', opacity: undoCount ? '1' : '0.45' },
          onclick: () => { if (comp) comp.undo(); }
        }, `↩️ Undo (${undoCount})`),
        makeElement('button', {
          className: 'dr-nav-btn',
          style: { flex: 1, justifyContent: 'center', fontSize: '11px', opacity: redoCount ? '1' : '0.45' },
          onclick: () => { if (comp) comp.redo(); }
        }, `↪️ Redo (${redoCount})`),
        makeElement('button', {
          className: 'dr-nav-btn',
          style: { fontSize: '11px', color: '#fbbf24', borderColor: '#fbbf2466' },
          title: 'Pull last finalized utterance into selected/hovered spot',
          onclick: () => { if (comp) comp.pullLastUtteranceToTarget(); }
        }, '🧲 Pull Last'),
        makeElement('button', {
          className: 'dr-nav-btn',
          style: { fontSize: '11px', color: '#c084fc', borderColor: '#c084fc66' },
          onclick: () => { if (comp?.surface) comp.surface.toggleRawEdit(); }
        }, '⌨️ Type')
      ]));

      const trigSelect = makeElement('select', {
        style: { background: '#0b1120', color: '#00f2fe', border: '1px solid #30363d', borderRadius: '4px', padding: '2px 6px', fontSize: '10.5px', fontFamily: 'monospace' },
        onchange: (e) => { DictationSettings.set({ triggerMode: e.target.value }); this.refresh(); }
      }, [
        makeElement('option', { value: 'both', selected: cfg.triggerMode === 'both' }, 'Both "fix" & "edit" (Recommended)'),
        makeElement('option', { value: 'fix', selected: cfg.triggerMode === 'fix' }, '"fix ... done" only'),
        makeElement('option', { value: 'edit', selected: cfg.triggerMode === 'edit' }, '"edit ... done" only')
      ]);

      const listWrap = makeElement('div', {
        style: {
          display: 'flex', flexDirection: 'column', gap: '4px',
          background: '#050811', border: '1px solid #1e293b', borderRadius: '8px', padding: '8px'
        }
      });

      listWrap.appendChild(makeElement('div', {
        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '4px', borderBottom: '1px solid #1e293b', gap: '6px' }
      }, [
        makeElement('strong', { style: { fontSize: '10.5px', color: '#00f2fe' } }, 'Voice Repair Trigger:'),
        trigSelect
      ]));

      const toggles = [
        { key: 'clickBetweenWordsInserts', label: '📍 Click Space Between Words to Insert There', desc: 'Click any gap between words to dictate or paste there' },
        { key: 'retroactivePullEnabled', label: '🧲 Retroactive Pull ("put that here" / "fix here")', desc: 'Hover word + say "put that here" to pull back last phrase' },
        { key: 'requireMouseHoverForFix', label: '🖱️ Require Mouse Over Word to Trigger Fix/Edit', desc: 'Mouse outside box = "fix"/"edit"/"done" stay plain words' },
        { key: 'dedupBoundaryEcho', label: '🧹 Dedup Trailing Word Echoes', desc: 'Trim duplicate boundary word across Chrome pauses' },
        { key: 'dragMoveMode', label: '✂️ Drag-Select & Click-to-Move (Off = Normal Select/Copy)', desc: 'When off, drag-highlighting lets you Cmd+C / Cmd+V smartly' },
        { key: 'lockHoverOnEdit', label: '🔒 Lock Hover Target While Fixing', desc: 'Freeze hovered word once fix/edit starts' },
        { key: 'autoCommitEditOnFinal', label: '⏱️ Auto-Commit Fix on Pause', desc: 'Commit fix on silence without saying "done"' },
        { key: 'literalEscape', label: '🔤 "literal" Escape Word', desc: 'Say "literal fix" / "literal done" / "literal comma"' },
        { key: 'jointsMode', label: '🧱 Joints & Segments Policy', desc: 'Auto punctuation, capitalization & boundary joints' },
        { key: 'formattingEnabled', label: '𝐁 Bold / Formatting Support', desc: 'Ctrl+B or touch bar Bold + Markdown **export**' },
        { key: 'voiceUndoEnabled', label: '🗣️ Spoken "undo" / "scratch that"', desc: 'Whole-utterance voice undo' },
        { key: 'logRawSpeech', label: '🐛 Log Raw Chrome Speech Events', desc: 'Show exact incoming transcripts in trace box below' }
      ];

      toggles.forEach(t => {
        const checked = Boolean(cfg[t.key]);
        listWrap.appendChild(makeElement('label', {
          style: {
            display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer',
            padding: '3px 5px', borderRadius: '5px', background: checked ? 'rgba(0,242,254,0.05)' : 'transparent'
          }
        }, [
          makeElement('input', {
            type: 'checkbox', checked,
            style: { accentColor: '#00f2fe', marginTop: '3px', cursor: 'pointer' },
            onchange: (e) => { DictationSettings.set({ [t.key]: e.target.checked }); this.refresh(); }
          }),
          makeElement('div', { style: { display: 'flex', flexDirection: 'column', gap: '1px' } }, [
            makeElement('strong', { style: { fontSize: '10.5px', color: checked ? '#f8fafc' : '#94a3b8' } }, t.label),
            makeElement('span', { style: { fontSize: '9.5px', color: '#64748b' } }, t.desc)
          ])
        ]));
      });

      const radVal = makeElement('span', { style: { color: '#00f2fe', fontWeight: 'bold' } }, `${cfg.anchorRadius} words`);
      const radSlider = makeElement('input', {
        type: 'range', min: '6', max: '32', step: '2', value: String(cfg.anchorRadius),
        style: { flex: 1, accentColor: '#00f2fe' },
        oninput: (e) => {
          const v = parseInt(e.target.value, 10);
          radVal.textContent = `${v} words`;
          DictationSettings.set({ anchorRadius: v });
        }
      });
      listWrap.appendChild(makeElement('div', {
        style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '5px 5px 1px', borderTop: '1px solid #1e293b', marginTop: '3px', fontSize: '10px' }
      }, [
        makeElement('span', { style: { color: '#cbd5e1' } }, 'Anchor Radius:'),
        radSlider,
        radVal
      ]));

      this._bodyEl.appendChild(listWrap);

      const traceBox = makeElement('div', {
        style: {
          background: '#050811', border: '1px solid #1e293b', borderRadius: '8px',
          padding: '7px', fontSize: '9.5px', fontFamily: 'monospace', color: '#94a3b8',
          maxHeight: '100px', overflowY: 'auto'
        }
      });
      if (!this._traceLog.length) {
        traceBox.textContent = '// Trace log: raw Chrome events and anchor-splice matches appear here.';
      } else {
        this._traceLog.forEach(line => {
          traceBox.appendChild(makeElement('div', { style: { marginBottom: '2px', color: line.includes('[raw') ? '#7dd3fc' : '#a7f3d0' } }, line));
        });
      }
      this._bodyEl.appendChild(traceBox);

      this._bodyEl.appendChild(makeElement('div', {
        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }
      }, [
        makeElement('span', { style: { fontSize: '10px', color: '#64748b' } }, 'Double-click text anytime for Keyboard Edit'),
        makeElement('button', {
          className: 'dr-nav-btn',
          style: { padding: '3px 8px', fontSize: '10px' },
          onclick: () => { DictationSettings.reset(); this.refresh(); }
        }, '↺ Reset')
      ]));
    }
}

class DictationComposer {

  constructor(options = {}) {
      this.options = options || {};
      this.compact = Boolean(options.compact);
      this.placeholder = options.placeholder || 'Click Listen to dictate, double-click to type with keyboard, or hover word + say "fix ... done"...';
      this.subscribers = new Set();
      this._liveInterim = '';
      this.voiceEditor = null;
      this._destroyed = false;
      this._fadeTimer = null;
      this._detachTimer = null;

      this.lattice = new DictationLattice({ hotMs: 30000, warmMs: 180000 });
      this.policy = new DictationPolicy();
      this._syncPolicySettings();

      this.adapter = new DictationEngineAdapter(this.lattice, {
        onStatus: (txt) => { if (!this.voiceEditor?.isEditing) this._updateStatus(txt); },
        onStateChange: (on) => this._onListenStateChange(on),
        onTranscript: (ev) => this._handleTranscript(ev),
        onAfterBatch: (_ev, liveInterim) => {
          this._liveInterim = liveInterim || '';
          this._syncActiveInterimDisplay();
        }
      });

      this._buildUI();
      this._ensureVoiceEditor();

      this._unsubLattice = this.lattice.on(() => {
        this._updateToolbarButtons();
        this._notifySubscribers();
        if (DictationControlDialog._activeComposer === this) DictationControlDialog.refresh();
      });
      this._unsubPolicy = this.policy.on(() => this._notifySubscribers());
      this._unsubSettings = DictationSettings.subscribe(() => {
        this._syncPolicySettings();
        if (this.surface) this.surface._syncTentativePopup();
      });

      if (options.initialText) {
        this.setText(options.initialText);
      }

      this._detachObserver = new MutationObserver(() => {
        if (this._destroyed) return;
        if (this.element && this.element.isConnected) {
          this._hadParent = true;
          if (this._detachTimer) { clearTimeout(this._detachTimer); this._detachTimer = null; }
        } else if (this._hadParent && this.element && !this.element.isConnected && !this._detachTimer) {
          this._detachTimer = setTimeout(() => {
            this._detachTimer = null;
            if (!this._destroyed && this.element && !this.element.isConnected) {
              this.destroy();
            }
          }, 500);
        }
      });
      this._detachObserver.observe(document.body, { childList: true, subtree: true });
    }
  get editorContent() {
    const self = this;
    return {
      focus: () => self.focus(),
      get textContent() { return self.getText(); },
      set textContent(v) { self.setText(v); }
    };
  }

  _syncPolicySettings() {
    const cfg = DictationSettings.get();
    if (typeof makeElement === 'undefined' && typeof DomBasics !== 'undefined' && typeof DomBasics.run === 'function') {
      DomBasics.run();
    }
    this.policy.enabled = cfg.jointsMode;
    this.policy.literalEnabled = cfg.literalEscape;
    if (typeof this.policy._emit === 'function') {
      this.policy._emit();
    }
  }

  _buildUI() {
      const mkBtn = (label, title, styleObj, onclick) => makeElement('button', {
        type: 'button',
        title,
        style: {
          padding: this.compact ? '3px 7px' : '4px 10px',
          fontSize: this.compact ? '11px' : '12px',
          fontFamily: 'monospace',
          fontWeight: '700',
          borderRadius: '6px',
          cursor: 'pointer',
          border: '1px solid #30363d',
          backgroundColor: '#161e2b',
          color: '#e2e8f0',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          flexShrink: '0',
          ...styleObj
        },
        onclick: (e) => { e.preventDefault(); e.stopPropagation(); onclick(e); }
      }, label);

      this.listenBtn = mkBtn('🎙️ Listen', 'Start or stop voice dictation', {
        backgroundColor: '#0d2818', borderColor: '#238636', color: '#3fb950'
      }, () => this.toggleListening());

      this.undoBtn = mkBtn('↩️', 'Undo [Ctrl+Z]', {}, () => this.undo());
      this.redoBtn = mkBtn('↪️', 'Redo [Ctrl+Shift+Z]', {}, () => this.redo());
      this.boldBtn = mkBtn('𝐁', 'Toggle Bold on selected word [Ctrl+B]', { color: '#fbbf24' }, () => {
        if (this.surface) this.surface.toggleBoldSelected();
      });
      this.timelineBtn = mkBtn('⏱️', 'Timeline playback & WebVTT / SRT / JSON export', { color: '#7dd3fc', borderColor: '#38bdf866' }, () => {
        if (typeof DictationTimelineDrawer !== 'undefined') {
          DictationTimelineDrawer.open(this.lattice, this.policy, { surface: this.surface });
        }
      });
      this.rawBtn = mkBtn('⌨️ Type', 'Toggle Plain Text <textarea> mode (Ctrl+E or double-click)', { color: '#c084fc', borderColor: '#8257e566' }, () => {
        if (this.surface) {
          if (!this.surface.isRawEditing && this.adapter?.isListening) this.stopListening();
          this.surface.toggleRawEdit();
        }
      });
      this.snapBtn = mkBtn('📸 Snap', 'Capture dictation screenshot to multi-shot tray & clipboard', {
        color: '#a7f3d0', borderColor: '#10b98188', backgroundColor: '#0b291e'
      }, async () => {
        DictationSnapshotter.captureComposer(this);
        const res = await DictationSnapshotter.copyCombinedToClipboard(false);
        DictationControlDialog._showCaptureDrawer = true;
        DictationControlDialog.open(this);
        this._updateStatus(`📸 Shot #${DictationSnapshotter.shots.length} (${res.method || 'copied'})`);
      });
      this.controlsBtn = mkBtn('🎛️ Controls', 'Open Experimental Dictation Controls', {
        color: '#00f2fe', borderColor: '#00f2fe66', backgroundColor: '#003847'
      }, () => DictationControlDialog.open(this));
      this.clearBtn = mkBtn('🧹', 'Clear text', { color: '#ff7b72', borderColor: '#da363366' }, () => this.clearContent());

      this.statusEl = makeElement('div', {
        style: {
          flex: '1', minWidth: '60px', fontSize: '11px', fontFamily: 'monospace', color: '#8b949e',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginLeft: '4px'
        }
      }, '🔇 Idle');

      const toolbar = makeElement('div', {
        style: {
          display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap',
          padding: this.compact ? '5px 8px' : '6px 10px',
          backgroundColor: '#11151c', borderBottom: '1px solid #21262d'
        }
      }, [this.listenBtn, this.undoBtn, this.redoBtn, this.boldBtn, this.timelineBtn, this.rawBtn, this.snapBtn, this.controlsBtn, this.clearBtn, this.statusEl]);

      const stage = makeElement('div', {
        style: {
          flex: '1',
          minHeight: this.options.minHeight || (this.compact ? '110px' : '160px'),
          maxHeight: this.options.maxHeight || 'none',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative'
        }
      });

      this.element = makeElement('div', {
        className: 'dictation-composer-root',
        style: {
          width: '100%', display: 'flex', flexDirection: 'column',
          backgroundColor: '#070a13', border: '1.5px solid #21262d',
          borderRadius: '8px', overflow: 'hidden', boxSizing: 'border-box'
        }
      }, [toolbar, stage]);

      this.surface = new LatticeSurface(stage, this.lattice, this.policy, {
        compact: this.compact,
        placeholder: this.placeholder,
        onWriteHeadMoved: () => this._scheduleWriteHeadFade(),
        onPullLastHere: (targetWk) => this.pullLastUtteranceToTarget(targetWk),
        onEditKey: (e) => (this.voiceEditor && this.voiceEditor.isEditing ? this.voiceEditor.handleEditKey(e) : false),
        onRawModeChange: (isRaw) => {
          if (this.rawBtn) this.rawBtn.textContent = isRaw ? '✨ Lattice' : '⌨️ Type';
        },
        onCancelEdit: () => {
          if (this.voiceEditor && this.voiceEditor.isEditing) {
            this.voiceEditor.cancelEdit('Cancelled');
            return true;
          }
          return false;
        },
        onEscape: () => {
          if (this.voiceEditor && this.voiceEditor.isEditing) {
            this.voiceEditor.cancelEdit('Cancelled via Escape');
            return true;
          }
          if (this.surface && this.surface.softRange) {
            this.surface.setSoftRange(null);
            return true;
          }
          return false;
        }
      });

      if (this.options.onSubmit) {
        this.surface.root.addEventListener('keydown', (e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            this.options.onSubmit(this.getText());
          }
        });
      }

      this._updateToolbarButtons();
    }
  _scheduleWriteHeadFade() {
    if (this._fadeTimer) clearTimeout(this._fadeTimer);
    const sec = DictationSettings.get().autoReturnWriteHeadSec || 0;
    if (!sec) return;
    this._fadeTimer = setTimeout(() => {
      if (!this.lattice.order.length) return;
      const lastId = this.lattice.order[this.lattice.order.length - 1];
      if (this.lattice.writeAfter !== lastId) {
        this.lattice.setWriteHead(lastId);
      }
    }, sec * 1000);
  }

  _updateStatus(txt) {
    if (this.statusEl) this.statusEl.textContent = txt;
  }

  _onListenStateChange(on) {
      if (this.listenBtn) {
        this.listenBtn.textContent = on ? '⏹️ Stop' : '🎙️ Listen';
        this.listenBtn.style.backgroundColor = on ? '#3a1215' : '#0d2818';
        this.listenBtn.style.borderColor = on ? '#da3633' : '#238636';
        this.listenBtn.style.color = on ? '#ff7b72' : '#3fb950';
      }
      if (!on) {
        this._liveInterim = '';
      }
      if (this.surface) {
        if (typeof this.surface.setListeningDock === 'function') {
          this.surface.setListeningDock(on);
        }
        if (!on) {
          this.surface.hideTentativePopup();
          if (this._voiceEdit.active) this._cancelVoiceEdit();
        }
      }
      if (DictationControlDialog._activeComposer === this) DictationControlDialog.refresh();
    }
  _updateToolbarButtons() {
    if (this.undoBtn) this.undoBtn.style.opacity = this.lattice.canUndo() ? '1' : '0.4';
    if (this.redoBtn) this.redoBtn.style.opacity = this.lattice.canRedo() ? '1' : '0.4';
  }

  _getWordItems() {
    const items = this.policy.apply(this.lattice.allItems());
    return items.filter(it => !it.empty && !it.jointPunct && it.kind !== 'punct' && it.kind !== 'break');
  }

  _resolveLockedTarget() {
      const words = this._getWordItems();
      if (!words.length) return { wordItems: words, hoverIdx: -1, wk: null, fromHover: false };
      const tgt = this.surface?.hoverTarget || this.surface?.edit || null;
      const fromHover = Boolean(this.surface?.hoverTarget?.wk);
      let hoverIdx = -1;
      if (tgt && tgt.wk) {
        hoverIdx = words.findIndex(w => `${w.spanId}:${w.idx}` === tgt.wk);
      }
      if (hoverIdx === -1) hoverIdx = Math.max(0, words.length - 1);
      const chosen = words[hoverIdx];
      return {
        wordItems: words,
        hoverIdx,
        wk: `${chosen.spanId}:${chosen.idx}`,
        spanId: chosen.spanId,
        idx: chosen.idx,
        fromHover
      };
    }
  _startsWithTrigger(raw, mode) {
    if (/^\s*literal\s+(?:fix|edit)\b/i.test(raw)) return null;
    if (mode === 'fix' || mode === 'both') {
      const m = raw.match(/^\s*fix(?:\s+|$)/i);
      if (m) return 'fix';
    }
    if (mode === 'edit' || mode === 'both') {
      const m = raw.match(/^\s*edit(?:\s+|$)/i);
      if (m) return 'edit';
    }
    return null;
  }

  _dedupTrailingEcho(key, transcript) {
    const isNewSpan = !this.lattice.keyToSpan.has(key);
    if (!isNewSpan || !this.lattice.order.length) return transcript;
    const lastSpanId = this.lattice.order[this.lattice.order.length - 1];
    const lastSpan = this.lattice.spans.get(lastSpanId);
    if (!lastSpan) return transcript;
    const elapsed = this.lattice.now() - (lastSpan.lastT || lastSpan.createdAt || 0);
    if (elapsed > 2500) return transcript;

    const prevItems = this.lattice.items(lastSpan).filter(i => !i.empty && i.text);
    if (!prevItems.length) return transcript;
    const prevLast = DictationAnchorMatcher.norm(prevItems[prevItems.length - 1].text);
    const toks = DictationLattice.tokenize(transcript);
    if (!toks.length) return transcript;
    const newFirst = DictationAnchorMatcher.norm(toks[0]);

    if (prevLast && newFirst && prevLast === newFirst) {
      const trimmed = toks.slice(1).join(' ');
      DictationControlDialog.logTrace(`🧹 Trimmed boundary echo "${toks[0]}" on [${key}]`);
      return trimmed;
    }
    return transcript;
  }

  _handleTranscript(ev) {
      const cfg = DictationSettings.get();
      const { key, transcript, final, confidence, alternatives } = ev;
      let raw = String(transcript || '').trim();
      if (!raw) return true;

      if (cfg.logRawSpeech && (final || !this._lastRawLog || this._lastRawLog !== `${key}:${raw}`)) {
        this._lastRawLog = `${key}:${raw}`;
        if (final) DictationControlDialog.logTrace(`[raw ${key} FINAL] "${raw}"`);
      }

      const editor = this._ensureVoiceEditor();
      if (editor && editor.handleTranscript(ev) === true) {
        return true;
      }

      if (cfg.dedupBoundaryEcho) {
        raw = this._dedupTrailingEcho(key, raw);
        if (!raw) return true;
      }

      const usePopupOnly = cfg.interimDisplay !== 'inline' && cfg.interimPopupOnly;
      if (usePopupOnly && !final) {
        return true;
      }

      if (final) {
        if (cfg.interimDisplay !== 'inline' && cfg.smoothGlideCommit && this.surface) {
          let fromRect = null;
          if (cfg.interimDisplay === 'shelf' && this.surface.shelfText && this.surface.speakingDock?.classList.contains('visible')) {
            fromRect = this.surface.shelfText.getBoundingClientRect();
          } else if (this.surface.tentativePop && this.surface.tentativePop.style.display !== 'none') {
            fromRect = this.surface.tentativePop.getBoundingClientRect();
          }
          if (fromRect && fromRect.width > 0) {
            this.surface.queueGlideCommit(key, fromRect, raw);
          }
        }
        this.lattice.pushUndo('Dictated phrase');
        this._scheduleWriteHeadFade();
      }

      if (raw !== String(transcript || '').trim() || usePopupOnly) {
        this.lattice.ingest(key, raw, { final, confidence });
        if (final && Array.isArray(alternatives)) {
          for (const alt of alternatives) {
            this.lattice.ingest(key, alt.transcript, { asAlt: true, confidence: alt.confidence });
          }
        }
        return true;
      }

      return false;
    }
  _commitVoiceEdit(wordItems, match, opts = {}) {
        if (!match || !wordItems.length) {
          this._cancelVoiceEdit();
          return;
        }

        const ov = this.surface?.overlaySvg || null;
        if (this.surface) {
          const fromCard = ov?._cur?.fly ? { ...ov._cur.fly } : null;
          const tr = ov?.flyTextEl ? ov.flyTextEl.getBoundingClientRect() : null;
          const fromTextRect = (tr && tr.width > 0) ? { left: tr.left, top: tr.top, width: tr.width, height: tr.height } : null;
          const fromAnchor = ov?._lastAnchorRect ? { ...ov._lastAnchorRect } : null;
          this.surface._commitMorph = {
            text: (match.newMidTokens || []).join(' ').trim(),
            fromCard,
            fromTextRect,
            fromAnchor,
            ts: Date.now()
          };
          if (ov) ov._suppressCloseGlideUntil = performance.now() + 650;
        }

        if (match.replaceEnd < match.replaceStart) {
          const anchorIdx = match.replaceEnd;
          const insRef = anchorIdx >= 0
            ? { spanId: wordItems[anchorIdx].spanId, idx: wordItems[anchorIdx].endIdx ?? wordItems[anchorIdx].idx }
            : { spanId: wordItems[0].spanId, idx: -1 };
          this.lattice.spliceTokenRange(null, 0, null, 0, match.newMidTokens, {
            insertAfter: insRef,
            label: 'Voice insert',
            noUndo: Boolean(opts.noUndo)
          });
        } else {
          const startW = wordItems[match.replaceStart];
          const endW = wordItems[match.replaceEnd];
          this.lattice.spliceTokenRange(
            startW.spanId,
            startW.idx,
            endW.spanId,
            endW.endIdx ?? endW.idx,
            match.newMidTokens,
            { label: 'Voice fix splice', noUndo: Boolean(opts.noUndo) }
          );
        }

        DictationControlDialog.logTrace(match.trace);
        this._cancelVoiceEdit();
        this._updateStatus('✓ Fix applied');
      }

  _cancelVoiceEdit() {
      if (this.voiceEditor && this.voiceEditor.isEditing) {
        this.voiceEditor.cancelEdit('Cancelled');
      } else if (this.surface) {
        this.surface.setHoverLock(false);
        this.surface.setSplicePreview([]);
        this.surface.hideTentativePopup();
      }
      this._updateStatus(this.adapter.isListening ? '🔴 Listening…' : '🔇 Idle');
      if (DictationControlDialog._activeComposer === this) DictationControlDialog.refresh();
    }
  toggleListening() {
    if (this.adapter.isListening) this.stopListening();
    else this.startListening();
  }

  startListening() {
      DictationControlDialog.setActiveComposer(this);
      if (this.surface?.isRawEditing) this.surface.exitRawEdit();
      const editor = this._ensureVoiceEditor();
      if (editor && typeof editor.clearConsumedKeys === 'function') editor.clearConsumedKeys();
      if (DictationSettings.get().autoOpenControls) {
        DictationControlDialog.open(this);
      }
      return this.adapter.start();
    }
  stopListening() {
    this.adapter.stop();
    if (this.surface) this.surface.hideTentativePopup();
    if (this._voiceEdit.active) this._cancelVoiceEdit();
  }

  undo() {
    const res = this.lattice.undo();
    if (res.ok) this._updateStatus(`↩️ Undid: ${res.label}`);
    return res.ok;
  }

  redo() {
    const res = this.lattice.redo();
    if (res.ok) this._updateStatus(`↪️ Redid: ${res.label}`);
    return res.ok;
  }

  subscribe(fn) {
    this.subscribers.add(fn);
    try { fn(this.getText()); } catch (e) {}
    return () => this.subscribers.delete(fn);
  }

  unsubscribe(fn) {
    this.subscribers.delete(fn);
  }

  _notifySubscribers() {
    const txt = this.getText();
    this.subscribers.forEach(fn => { try { fn(txt); } catch (e) {} });
  }

  getText() {
      if (this.surface && this.surface.isRawEditing) {
        return (this.surface.getText ? this.surface.getText() : '').trim();
      }
      const items = this.policy.apply(this.lattice.allItems());
      return this.policy.toText(items, { markdown: DictationSettings.get().formattingEnabled }).trim();
    }
  setText(text) {
    this.lattice.reset({ keepUndo: true });
    const clean = String(text || '').trim();
    if (clean) {
      const paras = clean.split(/\n\n+/);
      paras.forEach((p, idx) => {
        this.lattice.ingest(`seed:${Date.now()}:${idx}`, p.replace(/\n/g, ' '), { final: true });
      });
    }
    this._notifySubscribers();
  }

  clearContent() {
      if (this.voiceEditor && this.voiceEditor.isEditing) this.voiceEditor.cancelEdit('Cleared');
      if (this.surface) {
        if (this.surface.isRawEditing) this.surface.exitRawEdit();
        this.surface.pasteBuffer = [];
        this.surface._syncPasteDock?.();
        this.surface.setSoftRange?.(null);
        this.surface.hideTentativePopup();
      }
      this.lattice.reset();
      this._notifySubscribers();
    }
  focus() {
    if (this.surface && this.surface.root) this.surface.root.focus();
  }

  getElement() {
    return this.element;
  }

  destroy() {
      if (this._destroyed) return;
      this._destroyed = true;
      if (this._fadeTimer) clearTimeout(this._fadeTimer);
      if (this._detachTimer) clearTimeout(this._detachTimer);
      if (this._detachObserver) {
        this._detachObserver.disconnect();
        this._detachObserver = null;
      }
      if (this._unsubLattice) this._unsubLattice();
      if (this._unsubPolicy) this._unsubPolicy();
      if (this._unsubSettings) this._unsubSettings();
      if (this.adapter) this.adapter.destroy();
      if (this.surface) this.surface.destroy();
      if (DictationControlDialog._activeComposer === this) {
        DictationControlDialog.setActiveComposer(null);
      }
      if (this.element) this.element.remove();
    }
  _syncActiveInterimDisplay() {
      if (this._voiceEdit.active) return;
      const cfg = DictationSettings.get();
      if (!cfg.tentativePopup || !this.surface || cfg.interimDisplay === 'inline') {
        if (this.surface) this.surface.hideTentativePopup();
        return;
      }
      const text = (this._liveInterim || '').trim();
      if (text) {
        this.surface.showTentativePopup(text, { mode: 'normal', label: '🎙️ Live Utterance' });
      } else {
        this.surface.hideTentativePopup();
      }
    }
  pullLastUtteranceToTarget(targetWk = null) {
      if (this.lattice.order.length < 2) {
        this._updateStatus('⚠️ Need at least 2 utterances to pull last');
        return false;
      }
      this.lattice.pushUndo('Pull last utterance here');
      const popped = this.lattice.popLastSpan({ noUndo: true });
      if (!popped || !popped.tokens.length) return false;

      const words = this._getWordItems();
      if (!words.length) return false;

      const useWk = targetWk || this.surface?.hoverTarget?.wk || this.surface?.edit?.wk || null;
      let hoverIdx = useWk ? words.findIndex(w => `${w.spanId}:${w.idx}` === useWk) : -1;
      if (hoverIdx === -1) hoverIdx = words.length - 1;

      const cfg = DictationSettings.get();
      const match = DictationAnchorMatcher.findBestSplice(words, hoverIdx, popped.tokens, cfg.anchorRadius);
      if (!match) return false;

      this._commitVoiceEdit(words, match, { noUndo: true });
      DictationControlDialog.logTrace(`🧲 Pulled "${popped.tokens.join(' ')}" -> ${match.trace}`);
      return true;
    }

  get _voiceEdit() {
      return { active: Boolean(this.voiceEditor && this.voiceEditor.isEditing) };
    }

  _ensureVoiceEditor() {
      if (this.voiceEditor) return this.voiceEditor;
      if (typeof DictationVoiceEditor !== 'undefined' && this.surface) {
        this.voiceEditor = new DictationVoiceEditor(this.lattice, this.policy, this.surface, {
          getSettings: () => DictationSettings.get(),
          onTrace: (msg) => DictationControlDialog.logTrace(msg),
          onStateChange: (ev) => {
            if (ev.mode === 'editing') this._updateStatus(`✏️ Editing "${ev.target?.word || ''}" — speak + "done", or type + Enter`);
            else if (ev.mode === 'committed') this._updateStatus(`✓ Edit applied`);
            else if (ev.mode === 'cancelled') this._updateStatus(this.adapter.isListening ? '🔴 Listening…' : '🔇 Idle');
            else if (ev.mode === 'undo') this._updateStatus(ev.ok ? '↩️ Undid last action' : 'Nothing to undo');
            else if (ev.mode === 'delete') this._updateStatus(`✂️ Deleted ${ev.count || 1} word${ev.count === 1 ? '' : 's'}`);
            if (DictationControlDialog._activeComposer === this) DictationControlDialog.refresh();
          }
        });
        return this.voiceEditor;
      }
      if (!DictationComposer._loadingVoiceEditor && typeof document !== 'undefined') {
        DictationComposer._loadingVoiceEditor = true;
        const loadFrom = (urls) => {
          if (!urls.length) { DictationComposer._loadingVoiceEditor = false; return; }
          const s = document.createElement('script');
          s.src = urls[0] + '?v=' + Date.now();
          s.onload = () => {
            DictationComposer._loadingVoiceEditor = false;
            if (!this._destroyed) this._ensureVoiceEditor();
          };
          s.onerror = () => loadFrom(urls.slice(1));
          document.head.appendChild(s);
        };
        loadFrom(['/Library/DictationVoiceEditor.js', '../Library/DictationVoiceEditor.js']);
      }
      return null;
    }
}

globalThis.DictationSettings = DictationSettings;
globalThis.DictationSnapshotter = DictationSnapshotter;
globalThis.DictationAnchorMatcher = DictationAnchorMatcher;
globalThis.DictationControlDialog = DictationControlDialog;
globalThis.DictationComposer = DictationComposer;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { DictationSettings, DictationSnapshotter, DictationAnchorMatcher, DictationControlDialog, DictationComposer };
}