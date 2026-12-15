/**
 * SpriteSheetStudio — Streamlined Blueprint, 1-Click Clipboard Paste & Luno Disk-Save Studio
 */
class SpriteSheetStudio {
  constructor(opts = {}) {
    SpriteSheetStudio._ensureStyles();
    this.onApplied = typeof opts.onApplied === 'function' ? opts.onApplied : null;
    this.appName = opts.appName || globalThis._starterTemplateMeta?.name || 'WordPrediction';
    this.atlasId = opts.atlasId || this._firstAtlasId();
    this.tab = 'blueprint';

    this.showGrid = true;
    this.showLabels = true;
    this.showSilhouettes = true;
    this.bgColor = 'transparent';
    this.promptCopied = false;
    this.statusMsg = '';

    this.loadedImg = null;
    this.loadedSrc = '';
    this.cleanMode = 'auto-corner';
    this.tolerance = 34;
    this.insetPx = 4;
    this.selectedCellId = null;
    this.cellOverrides = {};
    this.slicedPreviewMap = null;

    this.overlayEl = null;
    this._onPaste = this._handlePaste.bind(this);
    this._onKeyDown = (e) => { if (e.key === 'Escape') this.close(); };
  }

  static _ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById('luno-studio-styles')) return;
    const style = document.createElement('style');
    style.id = 'luno-studio-styles';
    style.textContent = `
      .lss-backdrop { position: fixed; inset: 0; z-index: 9800; background: rgba(20, 17, 15, 0.64); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 14px; }
      .lss-dialog { width: min(1080px, 96vw); max-height: 92vh; background: #faf6ee; color: #241e1a; border: 2px solid #c2b29b; border-radius: 20px; box-shadow: 0 24px 64px rgba(0, 0, 0, 0.38); display: flex; flex-direction: column; overflow: hidden; font-family: 'Newsreader', Georgia, serif; }
      .lss-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; padding: 12px 20px; background: #fffdf8; border-bottom: 1.5px dashed #c2b29b; }
      .lss-title { font-family: 'Architects Daughter', cursive; font-size: 1.28rem; margin: 0; display: flex; align-items: center; gap: 8px; }
      .lss-tabs { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
      .lss-btn { font-family: 'Architects Daughter', cursive; font-size: 0.88rem; background: #fffdf8; color: #241e1a; border: 1.5px solid #c2b29b; border-radius: 10px; padding: 6px 12px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 2px 0 #c2b29b; }
      .lss-btn:hover:not(:disabled) { background: #fff; transform: translateY(-1px); }
      .lss-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .lss-btn.active { background: #241e1a; color: #faf6ee; border-color: #241e1a; box-shadow: 0 2px 0 #000; }
      .lss-btn.primary { background: #2b825b; color: #fff; border-color: #1f6143; box-shadow: 0 2px 0 #184e35; }
      .lss-btn.cobalt { background: #2563c7; color: #fff; border-color: #184491; box-shadow: 0 2px 0 #12336e; }
      .lss-btn.accent { background: #fef4e0; color: #8a4f06; border-color: #d99b43; }
      .lss-body { flex: 1; overflow-y: auto; padding: 16px 20px; display: grid; grid-template-columns: 1.05fr 0.95fr; gap: 16px; align-items: start; }
      @media (max-width: 820px) { .lss-body { grid-template-columns: 1fr; } }
      .lss-card { background: #fffdf8; border: 1.5px solid #ddd2c0; border-radius: 16px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
      .lss-card-title { font-family: 'Architects Daughter', cursive; font-size: 1.06rem; margin: 0; }
      .lss-checker { background-color: #eee; background-image: linear-gradient(45deg, #d8d2c7 25%, transparent 25%), linear-gradient(-45deg, #d8d2c7 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #d8d2c7 75%), linear-gradient(-45deg, transparent 75%, #d8d2c7 75%); background-size: 16px 16px; background-position: 0 0, 0 8px, 8px -8px, -8px 0; border: 1.5px solid #c2b29b; border-radius: 12px; overflow: hidden; display: flex; align-items: center; justify-content: center; position: relative; }
      .lss-preview-canvas { max-width: 100%; height: auto; display: block; }
      .lss-prompt-box { width: 100%; min-height: 210px; font-family: 'JetBrains Mono', monospace; font-size: 0.75rem; line-height: 1.48; padding: 11px; border-radius: 12px; border: 1.5px solid #c2b29b; background: #faf6ee; color: #241e1a; resize: vertical; }
      .lss-ctrl-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; font-family: 'JetBrains Mono', monospace; font-size: 0.75rem; }
      .lss-paste-bar { display: flex; gap: 8px; flex-wrap: wrap; align-items: stretch; }
      .lss-slice-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
      .lss-slice-tile { border: 1.5px solid #ddd2c0; border-radius: 10px; padding: 6px; background: #faf6ee; display: flex; flex-direction: column; align-items: center; gap: 4px; cursor: pointer; text-align: center; }
      .lss-slice-tile.selected { border-color: #2563c7; background: #e8f0fe; }
      .lss-slice-thumb { width: 64px; height: 64px; border-radius: 8px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
      .lss-slice-lbl { font-family: 'JetBrains Mono', monospace; font-size: 0.65rem; color: #5c5147; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
      .lss-status { font-family: 'JetBrains Mono', monospace; font-size: 0.75rem; color: #2b825b; background: #e7f6ee; padding: 7px 10px; border-radius: 8px; border: 1px solid rgba(43,130,91,0.28); }
    `;
    document.head.appendChild(style);
  }

  _firstAtlasId() {
    const list = typeof LunoSpriteAtlas !== 'undefined' ? LunoSpriteAtlas.listManifests() : [];
    return list[0]?.id || null;
  }

  get manifest() {
    if (!this.atlasId || typeof LunoSpriteAtlas === 'undefined') return null;
    return LunoSpriteAtlas.getManifest(this.atlasId);
  }

  static open(opts = {}) {
    if (globalThis._activeSpriteStudio) globalThis._activeSpriteStudio.close();
    const inst = new SpriteSheetStudio(opts);
    inst.mount();
    globalThis._activeSpriteStudio = inst;
    return inst;
  }

  mount() {
    if (this.overlayEl) this.close();
    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'lss-backdrop';
    this.overlayEl.addEventListener('click', (e) => { if (e.target === this.overlayEl) this.close(); });
    document.body.appendChild(this.overlayEl);
    window.addEventListener('paste', this._onPaste);
    window.addEventListener('keydown', this._onKeyDown);
    this.render();
  }

  close() {
    window.removeEventListener('paste', this._onPaste);
    window.removeEventListener('keydown', this._onKeyDown);
    if (this.overlayEl) { this.overlayEl.remove(); this.overlayEl = null; }
    if (globalThis._activeSpriteStudio === this) globalThis._activeSpriteStudio = null;
  }

  compileNanoBananaPrompt(m) {
    if (!m) return '';
    const cellLines = m.cells.map(c => `- Cell ${c.gridCode} (${c.x},${c.y} ${c.w}x${c.h}px): ${c.prompt || c.label}`).join('\n');
    const bgDesc = this.bgColor === 'transparent'
      ? 'TRUE TRANSPARENT ALPHA BACKGROUND (clean PNG transparency with zero solid backdrop box, zero checkerboard pattern, zero drop-shadow rectangles).'
      : (this.bgColor === '#ff00ff' ? 'solid pure magenta (#FF00FF) everywhere outside the artwork.'
        : (this.bgColor === '#00ff00' ? 'solid chroma green (#00FF00) everywhere outside the artwork.'
          : 'solid pure white (#FFFFFF) everywhere outside the artwork.'));

    return [
      `Create a single ${m.width}x${m.height} sprite sheet laid out in an exact ${m.cols}-column by ${m.rows}-row grid matching the attached Blueprint Guide image.`,
      `Keep each artwork tightly filling ~85% of its cell box (minimal empty margin, NEVER crossing or touching cell boundaries).`,
      `Do NOT draw the dashed guide lines, grid letters, or text labels from the guide image in the final render.`,
      `Background: ${bgDesc}`,
      `Art Direction: ${m.artStyle || 'Clean studio illustration'}`,
      ``,
      `Cell Contents (${m.cells.length} total):`,
      cellLines
    ].join('\n');
  }

  async pasteFromClipboardClick() {
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      this.statusMsg = 'Direct clipboard read unavailable in this browser — opening file chooser instead.';
      this.render();
      this.overlayEl?.querySelector('#lss-file-inp')?.click();
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find(t => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          this._loadImageBlob(blob);
          return;
        }
      }
      this.statusMsg = 'No image found on clipboard — choose a PNG file or copy an image from Gemini first.';
      this.render();
      this.overlayEl?.querySelector('#lss-file-inp')?.click();
    } catch (err) {
      this.statusMsg = 'Clipboard permission blocked — choose a PNG file or press Ctrl+V.';
      this.render();
      this.overlayEl?.querySelector('#lss-file-inp')?.click();
    }
  }

  _handlePaste(e) {
    if (!this.overlayEl) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) { this._loadImageBlob(blob); e.preventDefault(); break; }
      }
    }
  }

  _loadImageBlob(blobOrFile) {
    const reader = new FileReader();
    reader.onload = () => this._loadImageSrc(reader.result);
    reader.readAsDataURL(blobOrFile);
  }

  _loadImageSrc(src) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this.loadedImg = img;
      this.loadedSrc = src;
      this.tab = 'slice';
      this.statusMsg = `Loaded ${img.naturalWidth}x${img.naturalHeight}px image — ready to apply & save!`;
      this._recomputeSlices();
      this.render();
    };
    img.src = src;
  }

  _recomputeSlices() {
    if (!this.loadedImg || !this.manifest) { this.slicedPreviewMap = null; return; }
    this.slicedPreviewMap = LunoSpriteAtlas.sliceImageElement(
      this.loadedImg, this.manifest,
      { mode: this.cleanMode, tolerance: this.tolerance, insetPx: this.insetPx, autoTrim: true },
      this.cellOverrides
    );
  }

  _buildCleanSheetDataUrl(m) {
    const c = document.createElement('canvas');
    c.width = m.width; c.height = m.height;
    c.getContext('2d').drawImage(this.loadedImg, 0, 0, m.width, m.height);
    if (this.cleanMode !== 'none') LunoSpriteAtlas.chromaCleanCanvas(c, { mode: this.cleanMode, tolerance: this.tolerance });
    return c.toDataURL('image/png');
  }

  async render() {
    if (!this.overlayEl) return;
    const manifests = LunoSpriteAtlas.listManifests();
    const m = this.manifest;
    if (!m) {
      this.overlayEl.innerHTML = `<div class="lss-dialog"><div class="lss-head"><h2 class="lss-title">Luno Sprite Sheet Studio</h2><button class="lss-btn" id="lss-close">Close</button></div><div style="padding:24px;">No asset manifests registered yet.</div></div>`;
      this.overlayEl.querySelector('#lss-close')?.addEventListener('click', () => this.close());
      return;
    }

    const atlasOpts = manifests.map(it => `<option value="${it.id}" ${it.id === m.id ? 'selected' : ''}>${it.title} (${it.cols}x${it.rows} • ${it.width}x${it.height})</option>`).join('');
    const hasLive = LunoSpriteAtlas.hasLiveSheet(m.id);

    this.overlayEl.innerHTML = `
      <div class="lss-dialog" role="dialog" aria-label="Sprite Sheet Studio">
        <div class="lss-head">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <h2 class="lss-title">Luno Asset Studio</h2>
            <select id="lss-atlas-select" class="lss-btn" style="font-family:'JetBrains Mono',monospace;font-size:0.78rem;">${atlasOpts}</select>
            ${hasLive ? '<span style="font-family:JetBrains Mono,monospace;font-size:0.72rem;color:#2b825b;background:#e7f6ee;padding:2px 8px;border-radius:999px;">Active</span>' : ''}
          </div>
          <div class="lss-tabs">
            <button class="lss-btn cobalt" id="lss-quick-paste">Paste from Clipboard</button>
            <button class="lss-btn ${this.tab === 'blueprint' ? 'active' : ''}" data-lss-tab="blueprint">1. Guide &amp; Prompt</button>
            <button class="lss-btn ${this.tab === 'slice' ? 'active' : ''}" data-lss-tab="slice">2. Slice &amp; Save</button>
            <button class="lss-btn" id="lss-close">Close</button>
          </div>
        </div>
        <div class="lss-body" id="lss-body">
          ${this.tab === 'blueprint' ? this._renderBlueprintHtml(m) : this._renderSliceHtml(m)}
        </div>
      </div>
    `;

    this._wireEvents(m);
    if (this.tab === 'blueprint') await this._paintBlueprintPreview(m);
    else this._paintSlicePreview(m);
  }

  _renderBlueprintHtml(m) {
    const promptText = this.compileNanoBananaPrompt(m);
    return `
      <div class="lss-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <h3 class="lss-card-title">Step 1: Guide Image (${m.width}x${m.height}px)</h3>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="lss-btn primary" id="lss-copy-guide">Copy Guide to Clipboard</button>
            <button class="lss-btn accent" id="lss-dl-guide">Download Guide PNG</button>
          </div>
        </div>
        <div class="lss-ctrl-row">
          <label><input type="checkbox" id="lss-chk-grid" ${this.showGrid ? 'checked' : ''}> Grid</label>
          <label><input type="checkbox" id="lss-chk-labels" ${this.showLabels ? 'checked' : ''}> Cell IDs</label>
          <label><input type="checkbox" id="lss-chk-sil" ${this.showSilhouettes ? 'checked' : ''}> Silhouettes</label>
          <label>BG:
            <select id="lss-bg-sel" style="font-family:inherit;font-size:inherit;">
              <option value="transparent" ${this.bgColor === 'transparent' ? 'selected' : ''}>Transparent PNG</option>
              <option value="#ffffff" ${this.bgColor === '#ffffff' ? 'selected' : ''}>White (#FFF)</option>
              <option value="#ff00ff" ${this.bgColor === '#ff00ff' ? 'selected' : ''}>Magenta (#F0F)</option>
              <option value="#00ff00" ${this.bgColor === '#00ff00' ? 'selected' : ''}>Green (#0F0)</option>
            </select>
          </label>
        </div>
        <div class="lss-checker"><canvas id="lss-bp-canvas" class="lss-preview-canvas"></canvas></div>
        ${this.statusMsg ? `<div class="lss-status">${this._esc(this.statusMsg)}</div>` : ''}
      </div>
      <div class="lss-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <h3 class="lss-card-title">Step 2: Copy Prompt → Render → Click "Paste from Clipboard"</h3>
          <button class="lss-btn primary" id="lss-copy-prompt">${this.promptCopied ? 'Copied!' : 'Copy Prompt'}</button>
        </div>
        <textarea id="lss-prompt-ta" class="lss-prompt-box" readonly>${this._esc(promptText)}</textarea>
        <div class="lss-paste-bar">
          <button class="lss-btn cobalt" id="lss-paste-step2" style="flex:1;justify-content:center;">Paste Rendered Image from Clipboard</button>
          <button class="lss-btn" id="lss-choose-file-bp">Choose PNG File...</button>
          <input type="file" id="lss-file-inp" accept="image/*" style="display:none;">
        </div>
      </div>
    `;
  }

  _renderSliceHtml(m) {
    const selCell = m.cells.find(c => c.id === this.selectedCellId) || m.cells[0];
    const ov = (selCell && this.cellOverrides[selCell.id]) || { dx: 0, dy: 0, dw: 0, dh: 0 };

    const thumbsHtml = m.cells.map(c => {
      const url = this.slicedPreviewMap?.get(c.id) || LunoSpriteAtlas.getCellDataUrl(m.id, c.id);
      const isSel = selCell && selCell.id === c.id;
      return `
        <div class="lss-slice-tile ${isSel ? 'selected' : ''}" data-sel-cell="${c.id}">
          <div class="lss-slice-thumb lss-checker">
            ${url ? `<img src="${url}" style="max-width:100%;max-height:100%;object-fit:contain;">` : LunoSpriteAtlas.iconHtml(m.id, c.id, { size: 42 })}
          </div>
          <span class="lss-slice-lbl">${c.gridCode} ${this._esc(c.label)}</span>
        </div>
      `;
    }).join('');

    return `
      <div class="lss-card">
        <div class="lss-paste-bar">
          <button class="lss-btn cobalt" id="lss-paste-btn" style="flex:1;justify-content:center;padding:9px 14px;font-size:0.98rem;">
            Paste Image from Clipboard
          </button>
          <button class="lss-btn" id="lss-choose-btn">Choose File</button>
          <input type="file" id="lss-file-inp" accept="image/*" style="display:none;">
        </div>
        <div class="lss-ctrl-row">
          <label>Key Cleanup:
            <select id="lss-clean-mode">
              <option value="auto-corner" ${this.cleanMode === 'auto-corner' ? 'selected' : ''}>Auto Corner / Keep Alpha</option>
              <option value="white" ${this.cleanMode === 'white' ? 'selected' : ''}>Flood-Fill White</option>
              <option value="magenta" ${this.cleanMode === 'magenta' ? 'selected' : ''}>Flood-Fill Magenta</option>
              <option value="green" ${this.cleanMode === 'green' ? 'selected' : ''}>Flood-Fill Green</option>
              <option value="none" ${this.cleanMode === 'none' ? 'selected' : ''}>Keep Original Alpha</option>
            </select>
          </label>
          <label>Tol: <strong>${this.tolerance}</strong> <input id="lss-tol" type="range" min="5" max="110" value="${this.tolerance}" style="width:90px;vertical-align:middle;"></label>
          <label>Trim: <strong>${this.insetPx}px</strong> <input id="lss-inset" type="range" min="0" max="20" value="${this.insetPx}" style="width:75px;vertical-align:middle;"></label>
        </div>
        <div class="lss-checker"><canvas id="lss-slice-canvas" class="lss-preview-canvas"></canvas></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;">
          <button class="lss-btn" id="lss-test-bp">Load Guide as Test</button>
          <button class="lss-btn" id="lss-reset-atlas">Reset to Blueprints</button>
        </div>
        ${this.statusMsg ? `<div class="lss-status">${this._esc(this.statusMsg)}</div>` : ''}
      </div>

      <div class="lss-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <h3 class="lss-card-title">Sliced Assets (${m.cells.length})</h3>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="lss-btn primary" id="lss-apply-save" ${this.loadedImg ? '' : 'disabled'}>Apply Now</button>
            <button class="lss-btn cobalt" id="lss-luno-disk-save" ${this.loadedImg ? '' : 'disabled'} title="Send to Luno to save into ${this.appName}/assets/">Save to Disk via Luno</button>
          </div>
        </div>
        ${selCell ? `
          <div style="background:#f2eadc;border-radius:10px;padding:8px 10px;font-family:JetBrains Mono,monospace;font-size:0.74rem;display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <span>Nudge <strong>${selCell.gridCode}</strong>:</span>
            <label>dX <input type="number" id="lss-ov-dx" value="${ov.dx || 0}" style="width:48px;"></label>
            <label>dY <input type="number" id="lss-ov-dy" value="${ov.dy || 0}" style="width:48px;"></label>
            <label>dW <input type="number" id="lss-ov-dw" value="${ov.dw || 0}" style="width:48px;"></label>
            <label>dH <input type="number" id="lss-ov-dh" value="${ov.dh || 0}" style="width:48px;"></label>
          </div>
        ` : ''}
        <div class="lss-slice-grid">${thumbsHtml}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:4px;">
          <button class="lss-btn" id="lss-dl-single-sheet" ${this.loadedImg ? '' : 'disabled'}>Download ${m.id}-sheet.png</button>
          <button class="lss-btn accent" id="lss-dl-all-slices" ${this.slicedPreviewMap ? '' : 'disabled'}>Download ${m.cells.length} Individual PNGs</button>
        </div>
      </div>
    `;
  }

  async _paintBlueprintPreview(m) {
    const canvas = this.overlayEl?.querySelector('#lss-bp-canvas');
    if (!canvas) return;
    const rendered = await LunoSpriteAtlas.renderBlueprintCanvas(m, {
      showGrid: this.showGrid, showLabels: this.showLabels, showSilhouettes: this.showSilhouettes, bgColor: this.bgColor
    });
    canvas.width = rendered.width; canvas.height = rendered.height;
    canvas.getContext('2d').drawImage(rendered, 0, 0);
  }

  _paintSlicePreview(m) {
    const canvas = this.overlayEl?.querySelector('#lss-slice-canvas');
    if (!canvas) return;
    canvas.width = m.width; canvas.height = m.height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, m.width, m.height);

    if (this.loadedImg) ctx.drawImage(this.loadedImg, 0, 0, m.width, m.height);
    else {
      ctx.fillStyle = '#faf6ee'; ctx.fillRect(0, 0, m.width, m.height);
      ctx.fillStyle = '#8c7f72'; ctx.font = 'bold 28px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Click "Paste Image from Clipboard" Above', m.width / 2, m.height / 2);
    }

    m.cells.forEach(c => {
      const ov = this.cellOverrides[c.id] || {};
      const x = c.x + (ov.dx || 0) + this.insetPx, y = c.y + (ov.dy || 0) + this.insetPx;
      const w = c.w + (ov.dw || 0) - this.insetPx * 2, h = c.h + (ov.dh || 0) - this.insetPx * 2;
      const isSel = c.id === this.selectedCellId;
      ctx.save();
      ctx.strokeStyle = isSel ? '#c93b5b' : 'rgba(37, 99, 199, 0.72)';
      ctx.lineWidth = isSel ? 4 : 2;
      ctx.setLineDash(isSel ? [] : [6, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    });
  }

  _wireEvents(m) {
    const $ = (sel) => this.overlayEl.querySelector(sel);
    $('#lss-close')?.addEventListener('click', () => this.close());
    $('#lss-atlas-select')?.addEventListener('change', (e) => {
      this.atlasId = e.target.value; this.loadedImg = null; this.slicedPreviewMap = null; this.selectedCellId = null; this.statusMsg = ''; this.render();
    });
    this.overlayEl.querySelectorAll('[data-lss-tab]').forEach(btn => {
      btn.addEventListener('click', () => { this.tab = btn.dataset.lssTab; this.render(); });
    });

    $('#lss-quick-paste')?.addEventListener('click', () => this.pasteFromClipboardClick());
    $('#lss-paste-step2')?.addEventListener('click', () => this.pasteFromClipboardClick());
    $('#lss-paste-btn')?.addEventListener('click', () => this.pasteFromClipboardClick());

    const fi = $('#lss-file-inp');
    $('#lss-choose-btn')?.addEventListener('click', () => fi?.click());
    $('#lss-choose-file-bp')?.addEventListener('click', () => fi?.click());
    fi?.addEventListener('change', (e) => { if (e.target.files?.[0]) this._loadImageBlob(e.target.files[0]); });

    $('#lss-chk-grid')?.addEventListener('change', (e) => { this.showGrid = e.target.checked; this._paintBlueprintPreview(m); });
    $('#lss-chk-labels')?.addEventListener('change', (e) => { this.showLabels = e.target.checked; this._paintBlueprintPreview(m); });
    $('#lss-chk-sil')?.addEventListener('change', (e) => { this.showSilhouettes = e.target.checked; this._paintBlueprintPreview(m); });
    $('#lss-bg-sel')?.addEventListener('change', (e) => {
      this.bgColor = e.target.value; this._paintBlueprintPreview(m);
      const ta = $('#lss-prompt-ta'); if (ta) ta.value = this.compileNanoBananaPrompt(m);
    });
    $('#lss-copy-prompt')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(this.compileNanoBananaPrompt(m)); } catch (e) {}
      this.promptCopied = true; this.render(); setTimeout(() => { this.promptCopied = false; }, 1600);
    });

    $('#lss-dl-guide')?.addEventListener('click', async () => {
      const c = await LunoSpriteAtlas.renderBlueprintCanvas(m, { showGrid: this.showGrid, showLabels: this.showLabels, showSilhouettes: this.showSilhouettes, bgColor: this.bgColor });
      this._triggerDownload(c.toDataURL('image/png'), `${m.id}-blueprint-guide.png`);
      this.statusMsg = `Downloaded ${m.id}-blueprint-guide.png (${m.width}x${m.height}).`;
      this.render();
    });

    $('#lss-copy-guide')?.addEventListener('click', async () => {
      try {
        const c = await LunoSpriteAtlas.renderBlueprintCanvas(m, { showGrid: this.showGrid, showLabels: this.showLabels, showSilhouettes: this.showSilhouettes, bgColor: this.bgColor });
        const blob = await new Promise(res => c.toBlob(res, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        this.statusMsg = 'Guide PNG copied to clipboard — paste right into Nano Banana!';
      } catch (err) { this.statusMsg = 'Clipboard image copy not allowed here — use Download Guide PNG.'; }
      this.render();
    });

    $('#lss-clean-mode')?.addEventListener('change', (e) => { this.cleanMode = e.target.value; this._recomputeSlices(); this.render(); });
    $('#lss-tol')?.addEventListener('input', (e) => { this.tolerance = Number(e.target.value); this._recomputeSlices(); this.render(); });
    $('#lss-inset')?.addEventListener('input', (e) => { this.insetPx = Number(e.target.value); this._recomputeSlices(); this.render(); });
    this.overlayEl.querySelectorAll('[data-sel-cell]').forEach(tile => {
      tile.addEventListener('click', () => { this.selectedCellId = tile.dataset.selCell; this.render(); });
    });

    const selId = this.selectedCellId || m.cells[0]?.id;
    ['dx', 'dy', 'dw', 'dh'].forEach(k => {
      $(`#lss-ov-${k}`)?.addEventListener('change', (e) => {
        if (!selId) return;
        this.cellOverrides[selId] = this.cellOverrides[selId] || { dx: 0, dy: 0, dw: 0, dh: 0 };
        this.cellOverrides[selId][k] = Number(e.target.value) || 0;
        this._recomputeSlices(); this.render();
      });
    });

    $('#lss-test-bp')?.addEventListener('click', async () => {
      const c = await LunoSpriteAtlas.renderBlueprintCanvas(m, { showGrid: true, showLabels: true, showSilhouettes: true, bgColor: '#ffffff' });
      this._loadImageSrc(c.toDataURL('image/png'));
    });

    $('#lss-reset-atlas')?.addEventListener('click', async () => {
      await LunoSpriteAtlas.clearSheet(m.id);
      this.loadedImg = null; this.slicedPreviewMap = null;
      this.statusMsg = `Reset ${m.id} back to SVG blueprints.`;
      if (this.onApplied) this.onApplied(m.id);
      this.render();
    });

    const applyLocal = async () => {
      const cleanOpts = { mode: this.cleanMode, tolerance: this.tolerance, insetPx: this.insetPx, autoTrim: true };
      await LunoSpriteAtlas.loadSheetFromSource(m.id, this.loadedSrc, cleanOpts, true, this.cellOverrides);
      if (typeof globalThis.LunoAssets !== 'undefined' && this.slicedPreviewMap) {
        for (const [cellId, dataUrl] of this.slicedPreviewMap.entries()) {
          try { await globalThis.LunoAssets.saveAsset(`${m.id}:${cellId}`, { kind: 'sprite', data: dataUrl, meta: { atlasId: m.id, cellId } }); } catch (e) {}
        }
      }
      if (this.onApplied) this.onApplied(m.id);
    };

    $('#lss-apply-save')?.addEventListener('click', async () => {
      if (!this.loadedSrc) return;
      await applyLocal();
      this.statusMsg = `Applied ${m.cells.length} sprites live in LunoAssets!`;
      this.render();
    });

    $('#lss-luno-disk-save')?.addEventListener('click', async () => {
      if (!this.loadedSrc) return;
      await applyLocal();
      const sheetUrl = this._buildCleanSheetDataUrl(m);
      const files = [{ path: `assets/${m.id}-sheet.png`, dataUrl: sheetUrl, mimeType: 'image/png' }];
      if (typeof globalThis.LunoAssets?.requestDiskSave === 'function') {
        const pkt = globalThis.LunoAssets.requestDiskSave({
          appName: this.appName,
          files,
          meta: { atlasId: m.id, cellCount: m.cells.length }
        });
        this.statusMsg = `Sent save request (${pkt.files[0].path}) to Luno! Confirm overwrite in the Luno tab.`;
      } else {
        this.statusMsg = 'LunoAssets.requestDiskSave unavailable — use Download PNG below.';
      }
      this.render();
    });

    $('#lss-dl-single-sheet')?.addEventListener('click', () => {
      if (!this.loadedImg) return;
      this._triggerDownload(this._buildCleanSheetDataUrl(m), `${m.id}-sheet.png`);
    });

    $('#lss-dl-all-slices')?.addEventListener('click', () => {
      if (!this.slicedPreviewMap) return;
      let delay = 0;
      this.slicedPreviewMap.forEach((dataUrl, cellId) => {
        setTimeout(() => this._triggerDownload(dataUrl, `${m.id}_${cellId}.png`), delay);
        delay += 120;
      });
      this.statusMsg = `Downloading ${this.slicedPreviewMap.size} individual PNG files...`;
      this.render();
    });
  }

  _triggerDownload(dataUrl, filename) {
    const a = document.createElement('a');
    a.href = dataUrl; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
  }

  _esc(s) {
    return String(s || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
}

globalThis.SpriteSheetStudio = SpriteSheetStudio;
if (typeof module !== 'undefined' && module.exports) module.exports = SpriteSheetStudio;