/**
 * LunoSpriteAtlas — Shared Luno Sprite Sheet Slicer, Flood-Fill Cleaner & Recon Grid
 */
const LunoSpriteAtlas = (() => {
  const STORAGE_SHEETS_KEY = 'luno_sprite_sheets_v1';
  const manifests = new Map();
  const slicedDataCache = new Map();
  const slicedCanvasCache = new Map();
  const listeners = new Set();

  if (typeof globalThis.LunoAssets !== 'undefined' && typeof globalThis.LunoAssets.onChange === 'function') {
    globalThis.LunoAssets.onChange((evt) => {
      if (evt && evt.id && evt.id.startsWith('sheet:')) {
        const atlasId = evt.id.slice(6);
        if (!manifests.has(atlasId)) return;
        if (evt.type === 'delete') {
          slicedDataCache.delete(atlasId);
          slicedCanvasCache.delete(atlasId);
          _notify(atlasId);
        } else {
          _hydrateFromStore(atlasId);
        }
      }
    });
  }

  function loadStoredSheets() {
    try { return JSON.parse(localStorage.getItem(STORAGE_SHEETS_KEY) || '{}'); } catch (e) { return {}; }
  }

  function saveStoredSheets(map) {
    try { localStorage.setItem(STORAGE_SHEETS_KEY, JSON.stringify(map)); } catch (e) {}
  }

  async function _hydrateFromStore(atlasId) {
    if (typeof globalThis.LunoAssets !== 'undefined') {
      try {
        const rec = await globalThis.LunoAssets.getSheet(atlasId);
        if (rec && rec.dataUrl) {
          await loadSheetFromSource(atlasId, rec.dataUrl, rec.cleanOpts || null, false, rec.cellOverrides || null);
          return true;
        }
      } catch (e) {}
    }
    const stored = loadStoredSheets()[atlasId];
    if (stored && stored.src) {
      try {
        await loadSheetFromSource(atlasId, stored.src, stored.cleanOpts || null, false, stored.cellOverrides || null);
        return true;
      } catch (e) {}
    }
    return false;
  }

  function registerManifest(manifest) {
    if (!manifest || !manifest.id || !Array.isArray(manifest.cells)) {
      throw new Error('[LunoSpriteAtlas] Manifest requires id and cells[].');
    }
    const norm = normalizeManifest(manifest);
    manifests.set(norm.id, norm);
    _hydrateFromStore(norm.id);
    return norm;
  }

  async function autoLoadFromCandidates(atlasId, candidateUrls, cleanOpts = null) {
    if (hasLiveSheet(atlasId)) return true;
    const hydrated = await _hydrateFromStore(atlasId);
    if (hydrated) return true;

    for (const url of candidateUrls) {
      try {
        await loadSheetFromSource(atlasId, url, cleanOpts || { mode: 'auto-corner', tolerance: 34, insetPx: 4, autoTrim: true }, false);
        return true;
      } catch (e) {}
    }
    return false;
  }

  function normalizeManifest(m) {
    const cols = m.cols || 4;
    const rows = m.rows || Math.ceil(m.cells.length / cols);
    const width = m.width || 1024;
    const height = m.height || 1024;
    const pad = m.padding || 0;
    const cellW = Math.floor((width - pad * (cols + 1)) / cols);
    const cellH = Math.floor((height - pad * (rows + 1)) / rows);

    const cells = m.cells.map((c, idx) => {
      const col = typeof c.col === 'number' ? c.col : (idx % cols);
      const row = typeof c.row === 'number' ? c.row : Math.floor(idx / cols);
      const x = typeof c.x === 'number' ? c.x : (pad + col * (cellW + pad));
      const y = typeof c.y === 'number' ? c.y : (pad + row * (cellH + pad));
      return {
        ...c, col, row, x, y,
        w: c.w || cellW,
        h: c.h || cellH,
        gridCode: `${String.fromCharCode(65 + col)}${row + 1}`
      };
    });
    return { ...m, cols, rows, width, height, padding: pad, cells };
  }

  function getManifest(atlasId) { return manifests.get(atlasId) || null; }
  function listManifests() { return Array.from(manifests.values()); }
  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  function _notify(atlasId) { listeners.forEach(fn => { try { fn(atlasId); } catch (e) {} }); }

  function chromaCleanCanvas(canvas, opts = {}) {
    const mode = opts.mode || 'none';
    if (mode === 'none') return canvas;

    const tol = typeof opts.tolerance === 'number' ? opts.tolerance : 34;
    const W = canvas.width, H = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, W, H);
    const d = imgData.data;

    let kr = 255, kg = 255, kb = 255;
    if (mode === 'magenta') { kr = 255; kg = 0; kb = 255; }
    else if (mode === 'green') { kr = 0; kg = 255; kb = 0; }
    else if (mode === 'auto-corner') {
      kr = d[0]; kg = d[1]; kb = d[2];
      if (d[3] < 12) return canvas; // Already transparent!
    }

    const colorDist = (idx4) => {
      const dr = d[idx4] - kr, dg = d[idx4 + 1] - kg, db = d[idx4 + 2] - kb;
      return Math.sqrt(dr * dr + dg * dg + db * db);
    };

    const total = W * H;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0, tail = 0;

    const trySeed = (x, y) => {
      const p = y * W + x;
      if (visited[p]) return;
      const idx4 = p * 4;
      if (d[idx4 + 3] === 0 || colorDist(idx4) <= tol) {
        visited[p] = 1;
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < W; x++) { trySeed(x, 0); trySeed(x, H - 1); }
    for (let y = 0; y < H; y++) { trySeed(0, y); trySeed(W - 1, y); }

    while (head < tail) {
      const p = queue[head++];
      d[p * 4 + 3] = 0;
      const x = p % W, y = (p - x) / W;
      if (x > 0) trySeed(x - 1, y);
      if (x < W - 1) trySeed(x + 1, y);
      if (y > 0) trySeed(x, y - 1);
      if (y < H - 1) trySeed(x, y + 1);
    }

    const soft = Math.max(12, tol * 0.6);
    for (let p = 0; p < total; p++) {
      if (visited[p]) continue;
      const x = p % W, y = (p - x) / W;
      const touchesBg =
        (x > 0 && visited[p - 1]) || (x < W - 1 && visited[p + 1]) ||
        (y > 0 && visited[p - W]) || (y < H - 1 && visited[p + W]);
      if (!touchesBg) continue;
      const idx4 = p * 4;
      const dist = colorDist(idx4);
      if (dist < tol + soft) {
        const factor = Math.max(0, Math.min(1, (dist - tol * 0.5) / (soft + tol * 0.5)));
        d[idx4 + 3] = Math.round(d[idx4 + 3] * factor);
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas;
  }

  function trimTransparentBounds(canvas, pad = 1) {
    const W = canvas.width, H = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, W, H).data;
    let minX = W, minY = H, maxX = -1, maxY = -1;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (d[(y * W + x) * 4 + 3] > 14) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return canvas;
    const sx = Math.max(0, minX - pad), sy = Math.max(0, minY - pad);
    const sw = Math.min(W - sx, (maxX - minX + 1) + pad * 2);
    const sh = Math.min(H - sy, (maxY - minY + 1) + pad * 2);
    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    out.getContext('2d').drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return out;
  }

  function sliceImageToCanvases(img, manifest, cleanOpts = null, cellOverrides = null) {
    const m = normalizeManifest(manifest);
    const canvasMap = new Map();
    const dataMap = new Map();
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = m.width;
    fullCanvas.height = m.height;
    fullCanvas.getContext('2d').drawImage(img, 0, 0, m.width, m.height);

    const inset = (cleanOpts && typeof cleanOpts.insetPx === 'number') ? cleanOpts.insetPx : 4;
    const shouldTrim = !cleanOpts || cleanOpts.autoTrim !== false;

    m.cells.forEach(cell => {
      const ov = (cellOverrides && cellOverrides[cell.id]) || {};
      const sx = Math.max(0, (cell.x + (ov.dx || 0)) + inset);
      const sy = Math.max(0, (cell.y + (ov.dy || 0)) + inset);
      const sw = Math.max(8, (cell.w + (ov.dw || 0)) - inset * 2);
      const sh = Math.max(8, (cell.h + (ov.dh || 0)) - inset * 2);

      let c = document.createElement('canvas');
      c.width = sw;
      c.height = sh;
      c.getContext('2d').drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
      if (cleanOpts && cleanOpts.mode && cleanOpts.mode !== 'none') {
        chromaCleanCanvas(c, cleanOpts);
      }
      if (shouldTrim) {
        c = trimTransparentBounds(c, 1);
      }
      canvasMap.set(cell.id, c);
      dataMap.set(cell.id, c.toDataURL('image/png'));
    });

    return { canvasMap, dataMap };
  }

  function sliceImageElement(img, manifest, cleanOpts = null, cellOverrides = null) {
    return sliceImageToCanvases(img, manifest, cleanOpts, cellOverrides).dataMap;
  }

  function loadSheetFromSource(atlasId, src, cleanOpts = null, persist = false, cellOverrides = null) {
    const m = manifests.get(atlasId);
    if (!m) return Promise.reject(new Error(`Unknown atlas: ${atlasId}`));

    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = async () => {
        try {
          const { canvasMap, dataMap } = sliceImageToCanvases(img, m, cleanOpts, cellOverrides);
          slicedCanvasCache.set(atlasId, canvasMap);
          slicedDataCache.set(atlasId, dataMap);
          if (persist) {
            if (typeof globalThis.LunoAssets !== 'undefined') {
              try { await globalThis.LunoAssets.saveSheet(atlasId, src, m, cleanOpts, cellOverrides); } catch (e) {}
            }
            const stored = loadStoredSheets();
            stored[atlasId] = { src, cleanOpts, cellOverrides, updatedAt: Date.now() };
            saveStoredSheets(stored);
          }
          _notify(atlasId);
          resolve(dataMap);
        } catch (err) { reject(err); }
      };
      img.onerror = () => reject(new Error('Failed to load sheet image: ' + src));
      img.src = src;
    });
  }

  async function clearSheet(atlasId) {
    slicedDataCache.delete(atlasId);
    slicedCanvasCache.delete(atlasId);
    if (typeof globalThis.LunoAssets !== 'undefined') {
      try { await globalThis.LunoAssets.deleteSheet(atlasId); } catch (e) {}
    }
    const stored = loadStoredSheets();
    delete stored[atlasId];
    saveStoredSheets(stored);
    _notify(atlasId);
  }

  function getCellDataUrl(atlasId, cellId) { return slicedDataCache.get(atlasId)?.get(cellId) || null; }
  function getCellCanvas(atlasId, cellId) { return slicedCanvasCache.get(atlasId)?.get(cellId) || null; }
  function hasLiveSheet(atlasId) { return slicedDataCache.has(atlasId) && slicedDataCache.get(atlasId).size > 0; }

  function iconHtml(atlasId, cellId, opts = {}) {
    const size = opts.size || 24;
    const cls = opts.className ? ` ${opts.className}` : '';
    const liveUrl = getCellDataUrl(atlasId, cellId);
    if (liveUrl) {
      return `<img src="${liveUrl}" alt="${cellId}" width="${size}" height="${size}" class="luno-sprite${cls}" style="width:${size}px;height:${size}px;object-fit:contain;vertical-align:middle;display:inline-block;transition:transform 0.18s ease;" />`;
    }
    const m = manifests.get(atlasId);
    const cell = m?.cells?.find(c => c.id === cellId);
    if (cell && cell.svg) {
      return `<span class="luno-sprite-svg${cls}" style="width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;">${cell.svg}</span>`;
    }
    return `<span style="display:inline-block;width:${size}px;height:${size}px;border:1.5px dashed currentColor;border-radius:4px;vertical-align:middle;"></span>`;
  }

  async function renderBlueprintCanvas(manifest, opts = {}) {
    const m = normalizeManifest(manifest);
    const showGrid = opts.showGrid !== false;
    const showLabels = opts.showLabels !== false;
    const showSilhouettes = opts.showSilhouettes !== false;
    const bgColor = opts.bgColor || 'transparent';

    const canvas = document.createElement('canvas');
    canvas.width = m.width; canvas.height = m.height;
    const ctx = canvas.getContext('2d');
    if (bgColor && bgColor !== 'transparent') {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, m.width, m.height);
    }

    if (showGrid) {
      ctx.strokeStyle = 'rgba(217, 70, 239, 0.5)'; ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, m.width - 2, m.height - 2);
    }

    for (const cell of m.cells) {
      if (showGrid) {
        ctx.save();
        ctx.strokeStyle = 'rgba(0, 180, 216, 0.6)'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
        ctx.strokeRect(cell.x, cell.y, cell.w, cell.h);
        const padX = Math.round(cell.w * 0.08), padY = Math.round(cell.h * 0.08);
        ctx.strokeStyle = 'rgba(217, 70, 239, 0.32)'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
        ctx.strokeRect(cell.x + padX, cell.y + padY, cell.w - padX * 2, cell.h - padY * 2);
        ctx.restore();
      }
      if (showSilhouettes && cell.svg) {
        try {
          const inner = (cell.svg.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i) || [])[1] || cell.svg;
          const dw = Math.round(cell.w * 0.72), dh = Math.round(cell.h * 0.72);
          const svgDoc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${dw}" height="${dh}">${inner}</svg>`;
          const url = URL.createObjectURL(new Blob([svgDoc], { type: 'image/svg+xml;charset=utf-8' }));
          await new Promise((res) => {
            const im = new Image();
            im.onload = () => { ctx.save(); ctx.globalAlpha = 0.30; ctx.drawImage(im, cell.x + (cell.w - dw) / 2, cell.y + (cell.h - dh) / 2, dw, dh); ctx.restore(); URL.revokeObjectURL(url); res(); };
            im.onerror = () => { URL.revokeObjectURL(url); res(); };
            im.src = url;
          });
        } catch (e) {}
      }
      if (showLabels) {
        ctx.save();
        ctx.fillStyle = bgColor === '#0a0e1a' ? 'rgba(0, 242, 254, 0.85)' : 'rgba(36, 30, 26, 0.75)';
        ctx.font = `bold ${Math.max(12, Math.round(cell.h * 0.06))}px monospace`;
        ctx.fillText(`${cell.gridCode} • ${cell.label || cell.id}`, cell.x + 10, cell.y + Math.max(18, Math.round(cell.h * 0.08)));
        ctx.restore();
      }
    }
    return canvas;
  }

  let reconEl = null;
  function isReconGridVisible() { return Boolean(reconEl && reconEl.isConnected); }
  function toggleReconGrid(force) {
    const enable = typeof force === 'boolean' ? force : !isReconGridVisible();
    if (!enable && reconEl) { window.removeEventListener('resize', _paintReconGrid); reconEl.remove(); reconEl = null; return false; }
    if (enable && !isReconGridVisible() && typeof document !== 'undefined') {
      reconEl = document.createElement('div');
      reconEl.id = 'luno-recon-grid';
      reconEl.setAttribute('data-luno-recon-overlay', '2d');
      reconEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:22;';
      _paintReconGrid();
      window.addEventListener('resize', _paintReconGrid);
      document.body.appendChild(reconEl);
      return true;
    }
    return isReconGridVisible();
  }
  function _paintReconGrid() {
    if (!reconEl) return;
    const W = window.innerWidth, H = window.innerHeight, step = 100;
    let lines = '';
    for (let x = step; x < W; x += step) {
      lines += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="rgba(0, 180, 216, 0.34)" stroke-width="1"/>`;
      lines += `<rect x="${x - 16}" y="2" width="32" height="14" rx="3" fill="rgba(13,17,23,0.78)"/><text x="${x}" y="12" text-anchor="middle" fill="#00f2fe" font-family="monospace" font-size="9.5">${x}</text>`;
    }
    for (let y = step; y < H; y += step) {
      lines += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="rgba(217, 70, 239, 0.30)" stroke-width="1"/>`;
      lines += `<rect x="2" y="${y - 7}" width="32" height="14" rx="3" fill="rgba(13,17,23,0.78)"/><text x="18" y="${y + 3}" text-anchor="middle" fill="#f472b6" font-family="monospace" font-size="9.5">${y}</text>`;
    }
    reconEl.innerHTML = `<svg width="${W}" height="${H}" style="display:block;">${lines}<rect x="4" y="${H - 22}" width="185" height="18" rx="4" fill="rgba(13,17,23,0.85)"/><text x="12" y="${H - 9}" fill="#fde68a" font-family="monospace" font-size="10.5">2D RECON ${W}x${H}px (100px)</text></svg>`;
  }

  return {
    registerManifest, autoLoadFromCandidates, getManifest, listManifests, onChange,
    chromaCleanCanvas, trimTransparentBounds, sliceImageToCanvases, sliceImageElement,
    loadSheetFromSource, clearSheet, getCellDataUrl, getCellCanvas, hasLiveSheet,
    iconHtml, renderBlueprintCanvas, toggleReconGrid, isReconGridVisible
  };
})();

globalThis.LunoSpriteAtlas = LunoSpriteAtlas;
if (typeof module !== 'undefined' && module.exports) module.exports = LunoSpriteAtlas;