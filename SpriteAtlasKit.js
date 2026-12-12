/**
 * SpriteAtlasKit
 * Tiny, zero-dependency shared library for the Flexible Sheet -> Dual-BG Gemini ->
 * QuoraToys Alpha Strip -> Runtime Slicer pipeline.
 *
 * Supports THREE flexible layout styles (all compiling to canonical `regions`):
 *   1. Arbitrary rectangles:  regions: [{ key, x, y, w, h, label?, round?, outWidth?, outHeight? }]
 *   2. Shelf auto-packing:    SpriteAtlasKit.packRegions([{ key, w, h, ... }], { maxWidth, gap, padding })
 *   3. Uniform / spanned grid: cols, rows, cellWidth, cellHeight + cells with optional colSpan/rowSpan
 *
 * Regions scale proportionally to whatever pixel dimensions Gemini returns, and
 * each sliced sprite preserves its region's own aspect ratio (so tall full-body
 * characters stay tall right beside square icons).
 */
class SpriteAtlasKit {
  static BRIDGE_DB = 'SpriteAtlasKit_Bridge_DB';
  static BRIDGE_STORE = 'kv';
  static CHANNEL_NAME = 'sprite_atlas_kit_bridge_v1';

  /**
   * Automatically shelf-pack mixed-size items [{ key, w, h, label?, group?, round?, ... }]
   * into a tight, non-overlapping sheet `{ width, height, regions }`.
   */
  static packRegions(items = [], opts = {}) {
    const maxWidth = Math.max(256, Math.round(opts.maxWidth || 2000));
    const gap = opts.gap !== undefined ? Math.max(0, Math.round(opts.gap)) : 16;
    const padding = opts.padding !== undefined ? Math.max(0, Math.round(opts.padding)) : 16;

    let x = padding;
    let y = padding;
    let rowH = 0;
    let usedW = padding * 2;
    const regions = [];

    for (let i = 0; i < items.length; i++) {
      const it = items[i] || {};
      const w = Math.max(24, Math.round(it.w || it.width || 200));
      const h = Math.max(24, Math.round(it.h || it.height || w));

      if (x > padding && x + w + padding > maxWidth) {
        x = padding;
        y += rowH + gap;
        rowH = 0;
      }

      regions.push({
        ...it,
        key: it.key || `sprite_${i}`,
        label: it.label || it.key || `Sprite ${i + 1}`,
        x,
        y,
        w,
        h
      });

      x += w + gap;
      if (x - gap + padding > usedW) usedW = x - gap + padding;
      if (h > rowH) rowH = h;
    }

    const width = opts.fixedWidth ? maxWidth : Math.max(256, usedW);
    const height = Math.max(128, y + rowH + padding);
    return { width, height, regions };
  }

  /**
   * Normalize any flexible manifest (arbitrary regions, spanned grid, or simple cols×rows)
   * into a canonical `{ appId, title, width, height, regions, isUniformGrid, cols, rows, ... }`.
   */
  static normalizeSpec(raw = {}) {
    const insetPct = raw.insetPct !== undefined ? Number(raw.insetPct) : 2.5;
    const autoCenter = raw.autoCenter !== undefined ? Boolean(raw.autoCenter) : true;
    const outMaxDim = Math.max(32, Math.round(raw.outMaxDim || raw.outSize || 260));

    let width = Math.round(raw.width || 0);
    let height = Math.round(raw.height || 0);
    let cols = raw.cols ? Math.max(1, Math.min(32, Math.round(raw.cols))) : null;
    let rows = raw.rows ? Math.max(1, Math.min(32, Math.round(raw.rows))) : null;
    const cellWidth = Math.max(32, Math.round(raw.cellWidth || raw.cellSize || 200));
    const cellHeight = Math.max(32, Math.round(raw.cellHeight || raw.cellSize || cellWidth));

    let regions = [];
    let isUniformGrid = false;

    if (Array.isArray(raw.regions) && raw.regions.length > 0) {
      regions = raw.regions.map((r, idx) => {
        const rx = Math.max(0, Number(r.x || 0));
        const ry = Math.max(0, Number(r.y || 0));
        const rw = Math.max(8, Number(r.w || r.width || cellWidth));
        const rh = Math.max(8, Number(r.h || r.height || cellHeight));
        return {
          ...r,
          key: r.key || `region_${idx}`,
          label: r.label || r.key || `Region ${idx + 1}`,
          group: r.group || 'default',
          round: Boolean(r.round),
          x: rx,
          y: ry,
          w: rw,
          h: rh,
          outWidth: r.outWidth ? Math.round(r.outWidth) : null,
          outHeight: r.outHeight ? Math.round(r.outHeight) : null,
          padFrac: r.padFrac !== undefined ? Number(r.padFrac) : null
        };
      });
      if (!width) width = Math.max(128, ...regions.map(r => Math.ceil(r.x + r.w)));
      if (!height) height = Math.max(128, ...regions.map(r => Math.ceil(r.y + r.h)));
    } else {
      cols = cols || 4;
      rows = rows || 4;
      width = width || cols * cellWidth;
      height = height || rows * cellHeight;

      let hasSpan = false;
      const occupied = new Set();
      const explicitCells = [];

      if (Array.isArray(raw.cells)) {
        raw.cells.forEach((entry, idx) => {
          if (typeof entry === 'string') {
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            explicitCells.push({ col, row, colSpan: 1, rowSpan: 1, key: entry, label: entry, group: 'default', round: false });
          } else if (entry && typeof entry === 'object') {
            const col = entry.col !== undefined ? entry.col : (idx % cols);
            const row = entry.row !== undefined ? entry.row : Math.floor(idx / cols);
            const colSpan = Math.max(1, Math.round(entry.colSpan || 1));
            const rowSpan = Math.max(1, Math.round(entry.rowSpan || 1));
            if (colSpan > 1 || rowSpan > 1) hasSpan = true;
            explicitCells.push({
              ...entry,
              col,
              row,
              colSpan,
              rowSpan,
              key: entry.key || `r${row}_c${col}`,
              label: entry.label || entry.key || `R${row + 1}·C${col + 1}`,
              group: entry.group || 'default',
              round: Boolean(entry.round)
            });
          }
        });
      }

      const byPos = new Map();
      explicitCells.forEach(ec => {
        byPos.set(`${ec.col},${ec.row}`, ec);
        for (let dr = 0; dr < ec.rowSpan; dr++) {
          for (let dc = 0; dc < ec.colSpan; dc++) {
            occupied.add(`${ec.col + dc},${ec.row + dr}`);
          }
        }
      });

      const list = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const hit = byPos.get(`${c},${r}`);
          if (hit) {
            list.push(hit);
          } else if (!occupied.has(`${c},${r}`)) {
            list.push({
              col: c, row: r, colSpan: 1, rowSpan: 1,
              key: `r${r}_c${c}`, label: `R${r + 1}·C${c + 1}`, group: 'default', round: false
            });
          }
        }
      }

      isUniformGrid = !hasSpan;
      regions = list.map(cell => ({
        ...cell,
        x: cell.col * cellWidth,
        y: cell.row * cellHeight,
        w: cell.colSpan * cellWidth,
        h: cell.rowSpan * cellHeight,
        outWidth: cell.outWidth ? Math.round(cell.outWidth) : null,
        outHeight: cell.outHeight ? Math.round(cell.outHeight) : null,
        padFrac: cell.padFrac !== undefined ? Number(cell.padFrac) : null
      }));
    }

    return {
      appId: raw.appId || 'CustomAtlas',
      title: raw.title || `${raw.appId || 'Sprite'} Atlas (${regions.length} regions)`,
      width,
      height,
      cols,
      rows,
      cellWidth,
      cellHeight,
      isUniformGrid,
      insetPct,
      autoCenter,
      outMaxDim,
      styleHint: raw.styleHint || 'rich, polished 3D Pixar-style illustration with soft studio lighting',
      subjectNotes: raw.subjectNotes || '',
      atlasPath: raw.atlasPath || 'assets/atlas.png',
      regions
    };
  }

  /* ---------------------------------------------------------------- Guide Builders */

  /**
   * Build a clean, text-free SVG guide sheet from any flexible spec + per-region SVG callback.
   * renderRegionSvg(region, idx, spec) -> inner SVG markup drawn in [0..region.w, 0..region.h].
   */
  static buildGuideSVG(rawSpec, renderRegionSvg, opts = {}) {
    const spec = SpriteAtlasKit.normalizeSpec(rawSpec);
    const W = spec.width;
    const H = spec.height;
    const bg = opts.bg !== undefined ? opts.bg : '#ffffff';
    const showGuides = Boolean(opts.showGuides);
    const defs = opts.svgDefs || '';

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}`;
    if (bg && bg !== 'transparent') {
      svg += `<rect width="${W}" height="${H}" fill="${bg}"/>`;
    }

    if (showGuides) {
      svg += '<g fill="none" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="6 6" opacity="0.4">';
      for (const r of spec.regions) {
        svg += `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`;
      }
      svg += '</g>';
    }

    for (let i = 0; i < spec.regions.length; i++) {
      const r = spec.regions[i];
      const inner = typeof renderRegionSvg === 'function'
        ? renderRegionSvg(r, i, spec)
        : '';
      if (inner) {
        svg += `<g transform="translate(${r.x},${r.y})">${inner}</g>`;
      }
    }

    svg += '</svg>';
    return svg;
  }

  static async renderGuideCanvas(rawSpec, renderRegionSvg, opts = {}) {
    const spec = SpriteAtlasKit.normalizeSpec(rawSpec);
    const svgText = SpriteAtlasKit.buildGuideSVG(spec, renderRegionSvg, opts);
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const img = await SpriteAtlasKit.loadImage(url);
      const canvas = document.createElement('canvas');
      canvas.width = spec.width;
      canvas.height = spec.height;
      canvas.getContext('2d').drawImage(img, 0, 0, spec.width, spec.height);
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /**
   * Direct Canvas2D guide builder for apps that draw sprites with Canvas instead of SVG.
   * drawRegionFn(ctx, region, idx, spec) draws inside local [0..region.w, 0..region.h].
   */
  static renderGuideFromCanvas(rawSpec, drawRegionFn, opts = {}) {
    const spec = SpriteAtlasKit.normalizeSpec(rawSpec);
    const bg = opts.bg !== undefined ? opts.bg : '#ffffff';
    const canvas = document.createElement('canvas');
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = canvas.getContext('2d');

    if (bg && bg !== 'transparent') {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, spec.width, spec.height);
    }
    if (opts.showGuides) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148,163,184,0.4)';
      ctx.setLineDash([6, 6]);
      spec.regions.forEach(r => ctx.strokeRect(r.x, r.y, r.w, r.h));
      ctx.restore();
    }
    for (let i = 0; i < spec.regions.length; i++) {
      const r = spec.regions[i];
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.beginPath();
      ctx.rect(0, 0, r.w, r.h);
      ctx.clip();
      if (typeof drawRegionFn === 'function') drawRegionFn(ctx, r, i, spec);
      ctx.restore();
    }
    return canvas;
  }

  /* ---------------------------------------------------------------- Dual-BG Gemini Prompts */

  static buildPass1Prompt(rawSpec, opts = {}) {
    const spec = SpriteAtlasKit.normalizeSpec(rawSpec);
    const bg1 = opts.bg1Name || 'pure solid white (#FFFFFF)';
    const style = opts.styleHint || spec.styleHint;
    const notes = (opts.subjectNotes !== undefined ? opts.subjectNotes : spec.subjectNotes || '').trim();
    const layoutDesc = spec.isUniformGrid && spec.cols && spec.rows
      ? `${spec.cols}-column by ${spec.rows}-row sprite sheet`
      : `multi-size sprite layout sheet (${spec.regions.length} distinct items across ${spec.width}×${spec.height} proportions)`;

    return [
      `Recreate this exact ${layoutDesc} in ${style}.`,
      '',
      'CRITICAL GEOMETRY & CONSISTENCY RULES:',
      '1. Keep EVERY single item in the EXACT same position, proportions, and bounding region as the reference sheet (do NOT rearrange, resize, or merge items), with generous blank margin around every object so neighbors never touch.',
      notes ? `2. Subject details:\n${notes}` : '2. Preserve the exact pose, silhouette, relative size, and identity of every item in its region.',
      `3. Background MUST be 100% flat uniform ${bg1} with NO cast shadows onto the background, NO ground shadows, NO grid lines, NO boxes/borders, and NO text labels anywhere.`
    ].join('\n');
  }

  static buildPass2Prompt(rawSpec, opts = {}) {
    const spec = SpriteAtlasKit.normalizeSpec(rawSpec);
    const bg2 = opts.bg2Name || 'pure solid black (#000000)';
    return [
      `Regenerate the EXACT same ${spec.regions.length}-item sprite sheet you just produced, keeping EVERY single sprite 100% pixel-aligned in the exact same position, size, pose, colors, and lighting — change ONLY the flat background color to ${bg2}.`,
      '',
      'CRITICAL FOR DUAL-BACKGROUND ALPHA EXTRACTION:',
      '1. Do NOT shift, resize, restyle, or re-crop any sprite even by a few pixels.',
      `2. Fill the entire background with 100% flat uniform ${bg2}.`,
      '3. NO cast shadows onto the background, NO vignette, NO grid lines, NO boxes, NO text labels.'
    ].join('\n');
  }

  /* ---------------------------------------------------------------- Flexible Runtime Slicer */

  static loadImage(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = src;
    });
  }

  /**
   * Slice ANY transparent atlas image (at any resolution!) using flexible regions.
   * Each region scales proportionally from (spec.width, spec.height) -> (iw, ih),
   * and preserves its own aspect ratio unless explicit outWidth/outHeight are given.
   */
  static sliceImage(imgOrCanvas, rawSpec, opts = {}) {
    const spec = SpriteAtlasKit.normalizeSpec({ ...rawSpec, ...opts });
    const iw = imgOrCanvas.naturalWidth || imgOrCanvas.width;
    const ih = imgOrCanvas.naturalHeight || imgOrCanvas.height;
    if (!iw || !ih) throw new Error('[SpriteAtlasKit] Invalid image dimensions.');

    const src = document.createElement('canvas');
    src.width = iw;
    src.height = ih;
    const sctx = src.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(imgOrCanvas, 0, 0);

    const scaleX = iw / Math.max(1, spec.width);
    const scaleY = ih / Math.max(1, spec.height);
    const defaultPad = opts.padFrac !== undefined ? opts.padFrac : 0.04;
    const asCanvas = Boolean(opts.asCanvas);
    const fullRes = Boolean(opts.fullRes);

    const map = {};
    const slicedRegions = [];

    for (const region of spec.regions) {
      const rx = region.x * scaleX;
      const ry = region.y * scaleY;
      const rw = region.w * scaleX;
      const rh = region.h * scaleY;

      const mX = rw * (spec.insetPct / 100);
      const mY = rh * (spec.insetPct / 100);
      const sx = Math.max(0, Math.floor(rx + mX));
      const sy = Math.max(0, Math.floor(ry + mY));
      const sw = Math.max(1, Math.min(iw - sx, Math.floor(rw - mX * 2)));
      const sh = Math.max(1, Math.min(ih - sy, Math.floor(rh - mY * 2)));

      let bx = 0, by = 0, bw = sw, bh = sh, hasOpaque = false;
      if (spec.autoCenter) {
        const data = sctx.getImageData(sx, sy, sw, sh).data;
        let minX = sw, minY = sh, maxX = -1, maxY = -1;
        for (let y = 0; y < sh; y++) {
          const rowOff = y * sw * 4;
          for (let x = 0; x < sw; x++) {
            if (data[rowOff + x * 4 + 3] > 18) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX >= minX && maxY >= minY) {
          bx = minX; by = minY;
          bw = maxX - minX + 1;
          bh = maxY - minY + 1;
          hasOpaque = true;
        }
      } else {
        hasOpaque = true;
      }

      // Preserve the region's own aspect ratio (tall heroes stay tall!)
      let outW, outH;
      if (fullRes) {
        outW = Math.max(1, Math.round(rw));
        outH = Math.max(1, Math.round(rh));
      } else if (region.outWidth && region.outHeight) {
        outW = region.outWidth;
        outH = region.outHeight;
      } else {
        const aspect = region.w / Math.max(1, region.h);
        const maxD = opts.outMaxDim || spec.outMaxDim;
        if (aspect >= 1) {
          outW = maxD;
          outH = Math.max(32, Math.round(maxD / aspect));
        } else {
          outH = maxD;
          outW = Math.max(32, Math.round(maxD * aspect));
        }
      }

      const padFrac = region.padFrac !== null ? region.padFrac : defaultPad;
      const target = document.createElement('canvas');
      target.width = outW;
      target.height = outH;
      const tctx = target.getContext('2d');
      tctx.clearRect(0, 0, outW, outH);

      const availW = outW * (1 - padFrac * 2);
      const availH = outH * (1 - padFrac * 2);
      const fit = Math.min(availW / bw, availH / bh);
      const dw = bw * fit;
      const dh = bh * fit;
      tctx.drawImage(src, sx + bx, sy + by, bw, bh, (outW - dw) / 2, (outH - dh) / 2, dw, dh);

      const val = asCanvas ? target : target.toDataURL('image/png');
      map[region.key] = val;
      slicedRegions.push({
        ...region,
        outWidth: outW,
        outHeight: outH,
        dataUrl: asCanvas ? null : val,
        canvas: asCanvas ? target : null,
        bbox: { x: bx, y: by, w: bw, h: bh },
        hasOpaque
      });
    }

    return { map, regions: slicedRegions, cells: slicedRegions, spec, width: iw, height: ih };
  }

  static async sliceToBlobs(imgOrCanvas, rawSpec, opts = {}) {
    const res = SpriteAtlasKit.sliceImage(imgOrCanvas, rawSpec, { ...opts, asCanvas: true, fullRes: opts.fullRes !== false });
    const out = [];
    for (const r of res.regions) {
      const blob = await new Promise(resolve => r.canvas.toBlob(resolve, 'image/png'));
      if (blob) {
        const safeName = String(r.key || 'sprite').toLowerCase().replace(/[^a-z0-9_-]+/g, '_') + '.png';
        out.push({ key: r.key, filename: safeName, region: r, blob });
      }
    }
    return out;
  }

  /* ---------------------------------------------------------------- Persistence & Live Bridge */

  static _idb(mode, fn) {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') return resolve(null);
      try {
        const req = indexedDB.open(SpriteAtlasKit.BRIDGE_DB, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(SpriteAtlasKit.BRIDGE_STORE)) {
            req.result.createObjectStore(SpriteAtlasKit.BRIDGE_STORE);
          }
        };
        req.onerror = () => resolve(null);
        req.onsuccess = () => {
          try {
            const tx = req.result.transaction(SpriteAtlasKit.BRIDGE_STORE, mode);
            const r = fn(tx.objectStore(SpriteAtlasKit.BRIDGE_STORE));
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => resolve(null);
          } catch (e) { resolve(null); }
        };
      } catch (e) { resolve(null); }
    });
  }

  static saveCached(appId, dataUrl, opts = {}) {
    return SpriteAtlasKit._idb('readwrite', s => s.put({ appId, dataUrl, opts, savedAt: Date.now() }, `atlas:${appId}`));
  }

  static loadCached(appId) {
    return SpriteAtlasKit._idb('readonly', s => s.get(`atlas:${appId}`));
  }

  static clearCached(appId) {
    return SpriteAtlasKit._idb('readwrite', s => s.delete(`atlas:${appId}`));
  }

  static async stageHandoff({ spec, guideDataUrl }) {
    const normalized = SpriteAtlasKit.normalizeSpec(spec);
    const payload = { spec: normalized, guideDataUrl, stagedAt: Date.now() };
    await SpriteAtlasKit._idb('readwrite', s => s.put(payload, 'handoff:latest'));
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(SpriteAtlasKit.CHANNEL_NAME);
        bc.postMessage({ type: 'handoff-staged', appId: normalized.appId, stagedAt: payload.stagedAt });
        bc.close();
      }
    } catch (e) {}
    return payload;
  }

  static readHandoff() {
    return SpriteAtlasKit._idb('readonly', s => s.get('handoff:latest'));
  }

  static clearHandoff() {
    return SpriteAtlasKit._idb('readwrite', s => s.delete('handoff:latest'));
  }

  static async publishResult(appId, dataUrl, opts = {}) {
    await SpriteAtlasKit.saveCached(appId, dataUrl, opts);
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(SpriteAtlasKit.CHANNEL_NAME);
        bc.postMessage({ type: 'atlas-updated', appId, opts, updatedAt: Date.now() });
        bc.close();
      }
    } catch (e) {}
    return true;
  }

  static listenForResult(appId, onResult) {
    if (typeof BroadcastChannel === 'undefined' || typeof onResult !== 'function') return () => {};
    let bc = null;
    try {
      bc = new BroadcastChannel(SpriteAtlasKit.CHANNEL_NAME);
      bc.onmessage = async (ev) => {
        if (ev?.data?.type === 'atlas-updated' && ev.data.appId === appId) {
          const cached = await SpriteAtlasKit.loadCached(appId);
          if (cached?.dataUrl) onResult(cached);
        }
      };
    } catch (e) {}
    return () => { try { bc?.close(); } catch (e) {} };
  }

  static listenForHandoff(onHandoff) {
    if (typeof BroadcastChannel === 'undefined' || typeof onHandoff !== 'function') return () => {};
    let bc = null;
    try {
      bc = new BroadcastChannel(SpriteAtlasKit.CHANNEL_NAME);
      bc.onmessage = async (ev) => {
        if (ev?.data?.type === 'handoff-staged') {
          const payload = await SpriteAtlasKit.readHandoff();
          if (payload?.spec) onHandoff(payload);
        }
      };
    } catch (e) {}
    return () => { try { bc?.close(); } catch (e) {} };
  }

  /* ---------------------------------------------------------------- Runtime Store */

  static createStore(rawSpec) {
    const spec = SpriteAtlasKit.normalizeSpec(rawSpec);
    return {
      spec,
      ready: false,
      map: {},
      regions: [],
      sourceDataUrl: null,
      opts: { autoCenter: spec.autoCenter, insetPct: spec.insetPct },

      get(key, fallbackKey = null) {
        if (!this.ready) return null;
        return this.map[key] || (fallbackKey ? this.map[fallbackKey] : null) || null;
      },

      sliceImage(img, opts = {}) {
        const merged = { ...this.opts, ...opts };
        this.opts = { autoCenter: merged.autoCenter, insetPct: merged.insetPct };
        const res = SpriteAtlasKit.sliceImage(img, this.spec, merged);
        this.map = res.map;
        this.regions = res.regions;
        this.ready = true;
        return this;
      },

      async loadFromUrl(url, opts = {}) {
        const img = await SpriteAtlasKit.loadImage(url);
        this.sourceDataUrl = url;
        return this.sliceImage(img, opts);
      },

      async save(dataUrl, opts = {}) {
        this.sourceDataUrl = dataUrl;
        await SpriteAtlasKit.saveCached(this.spec.appId, dataUrl, opts);
      },

      async clear() {
        this.ready = false;
        this.map = {};
        this.regions = [];
        this.sourceDataUrl = null;
        await SpriteAtlasKit.clearCached(this.spec.appId);
      },

      async autoload(explicitUrl = null, legacyLoader = null) {
        try {
          if (explicitUrl) {
            await this.loadFromUrl(explicitUrl);
            return true;
          }
          const cached = await SpriteAtlasKit.loadCached(this.spec.appId);
          if (cached?.dataUrl) {
            await this.loadFromUrl(cached.dataUrl, cached.opts || {});
            return true;
          }
          if (typeof legacyLoader === 'function') {
            const leg = await legacyLoader();
            if (leg?.dataUrl) {
              await this.loadFromUrl(leg.dataUrl, leg.opts || {});
              await SpriteAtlasKit.saveCached(this.spec.appId, leg.dataUrl, leg.opts || {});
              return true;
            }
          }
          if (this.spec.atlasPath) {
            await this.loadFromUrl(this.spec.atlasPath);
            return true;
          }
        } catch (e) {}
        return false;
      }
    };
  }

  /* ---------------------------------------------------------------- Slim Drop-In App Bridge */

  static resolveQuoraToysAtlasUrl() {
    if (typeof window === 'undefined') return '../QuoraToys/index.html#atlas';
    const { pathname } = window.location;
    if (pathname.includes('/QuoraToys/')) return '#atlas';
    return '../QuoraToys/index.html#atlas';
  }

  static openAppBridge({ store, renderGuideCanvas, onApply, onReset }) {
    const spec = store.spec;
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(7,10,19,0.72);backdrop-filter:blur(4px);z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

    const card = document.createElement('div');
    card.style.cssText = 'background:#0f172a;color:#f8fafc;border:1.5px solid #38bdf8;border-radius:14px;max-width:520px;width:100%;padding:18px 20px;box-shadow:0 24px 60px rgba(0,0,0,0.75);display:flex;flex-direction:column;gap:12px;';

    const status = document.createElement('div');
    status.style.cssText = 'font-size:12px;color:#38bdf8;min-height:18px;font-weight:600;';
    status.textContent = store.ready
      ? `✔ Custom transparent atlas active (${spec.regions.length} sprites · ${spec.width}×${spec.height}).`
      : `Using vector SVGs (${spec.regions.length} flexible regions ready for QuoraToys).`;

    const close = () => {
      document.removeEventListener('paste', onPaste);
      overlay.remove();
    };

    const launchQuoraToys = async (btn) => {
      try {
        btn.disabled = true;
        status.textContent = 'Rendering clean guide sheet & staging handoff to QuoraToys…';
        const canvas = await renderGuideCanvas({ bg: '#ffffff', showGuides: false });
        const guideDataUrl = canvas.toDataURL('image/png');
        await SpriteAtlasKit.stageHandoff({ spec, guideDataUrl });
        window.open(SpriteAtlasKit.resolveQuoraToysAtlasUrl(), 'quoratoys_atlas_lab');
        status.textContent = '✨ Opened QuoraToys Atlas Lab! Click "⚡ Send Live" there to hot-swap sprites here.';
      } catch (err) {
        status.textContent = '⚠️ Could not stage guide: ' + (err?.message || err);
      } finally {
        btn.disabled = false;
      }
    };

    const applyBlob = (blob) => {
      const r = new FileReader();
      r.onload = async () => {
        try {
          await store.loadFromUrl(r.result, store.opts);
          await store.save(r.result, store.opts);
          status.textContent = '✔ Applied transparent atlas!';
          onApply?.(store);
          setTimeout(close, 350);
        } catch (err) {
          status.textContent = '⚠️ Failed to load image.';
        }
      };
      r.readAsDataURL(blob);
    };

    const onPaste = (e) => {
      for (const it of (e.clipboardData?.items || [])) {
        if (it.type?.startsWith('image/')) {
          e.preventDefault();
          applyBlob(it.getAsFile());
          return;
        }
      }
    };
    document.addEventListener('paste', onPaste);

    const fileIn = document.createElement('input');
    fileIn.type = 'file';
    fileIn.accept = 'image/png,image/webp,image/*';
    fileIn.hidden = true;
    fileIn.onchange = () => { if (fileIn.files?.[0]) applyBlob(fileIn.files[0]); };

    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:8px;">
        <div>
          <div style="font-size:16px;font-weight:800;color:#00f2fe;">🧩 ${spec.title}</div>
          <div style="font-size:11.5px;color:#94a3b8;margin-top:2px;"><code>SpriteAtlasKit</code> + <b>QuoraToys Dual-BG Atlas Lab</b></div>
        </div>
        <button type="button" class="sak-close" style="background:none;border:0;color:#94a3b8;font-size:20px;cursor:pointer;padding:2px 6px;">✕</button>
      </div>
      <div style="font-size:12.5px;color:#cbd5e1;line-height:1.5;">
        Open <b>QuoraToys</b> with this app's <b>${spec.regions.length}-region</b> guide sheet &amp; Dual-BG Gemini prompts, strip the background with exact alpha math, inspect every slice, and push live back here.
      </div>
      <button type="button" class="sak-launch" style="padding:11px 14px;border-radius:10px;border:0;background:linear-gradient(135deg,#0284c7,#00e676);color:#04111d;font-weight:800;font-size:13.5px;cursor:pointer;">
        ✨ Open in QuoraToys Atlas Lab (Dual-BG Strip &amp; Slice)
      </button>
      <div class="sak-drop" style="border:1.5px dashed #334155;border-radius:10px;padding:12px;text-align:center;background:#070a13;cursor:pointer;font-size:12px;color:#94a3b8;">
        Or paste finished transparent <code>atlas.png</code> here (<b>Ctrl+V</b>), drag &amp; drop, or click to pick file
      </div>
      <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;padding-top:4px;border-top:1px solid #1e293b;">
        <button type="button" class="sak-copy-guide" style="padding:6px 10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:11.5px;font-weight:700;cursor:pointer;">📋 Copy Guide PNG</button>
        <button type="button" class="sak-save-png" ${store.sourceDataUrl ? '' : 'hidden'} style="padding:6px 10px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#38bdf8;font-size:11.5px;font-weight:700;cursor:pointer;">💾 Save atlas.png</button>
        <button type="button" class="sak-reset" style="padding:6px 10px;border-radius:8px;border:1px solid #7f1d1d;background:#2b1115;color:#fca5a5;font-size:11.5px;font-weight:700;cursor:pointer;margin-left:auto;">↺ Use Vector SVGs</button>
      </div>
    `;
    card.insertBefore(status, card.children[2]);
    card.appendChild(fileIn);

    card.querySelector('.sak-close').onclick = close;
    overlay.onclick = (e) => { if (e.target === overlay) close(); };
    card.querySelector('.sak-launch').onclick = (e) => launchQuoraToys(e.currentTarget);

    const drop = card.querySelector('.sak-drop');
    drop.onclick = () => fileIn.click();
    drop.ondragover = (e) => { e.preventDefault(); drop.style.borderColor = '#00f2fe'; };
    drop.ondragleave = () => { drop.style.borderColor = '#334155'; };
    drop.ondrop = (e) => {
      e.preventDefault();
      drop.style.borderColor = '#334155';
      if (e.dataTransfer?.files?.[0]) applyBlob(e.dataTransfer.files[0]);
    };

    card.querySelector('.sak-copy-guide').onclick = async () => {
      try {
        const canvas = await renderGuideCanvas({ bg: '#ffffff', showGuides: false });
        const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        status.textContent = '✔ Copied clean guide PNG to clipboard!';
      } catch (e) {
        status.textContent = '⚠️ Clipboard image write blocked — open QuoraToys Atlas Lab instead.';
      }
    };

    card.querySelector('.sak-save-png').onclick = () => {
      if (!store.sourceDataUrl) return;
      const a = document.createElement('a');
      a.download = 'atlas.png';
      a.href = store.sourceDataUrl;
      a.click();
    };

    card.querySelector('.sak-reset').onclick = async () => {
      await store.clear();
      onReset?.();
      close();
    };

    overlay.appendChild(card);
    document.body.appendChild(overlay);
    return { close };
  }

  /* ---------------------------------------------------------------- Mixed-Size Demo Sheet + LLM Recipe */

  static getDemoSpec() {
    // Mixed-size layout! Tall full-body hero on the left (320x460) + 4 square icons on the right (220x220)
    return SpriteAtlasKit.normalizeSpec({
      appId: 'QuoraToys_Demo',
      title: 'Demo Mixed-Size Sheet (1 Tall Hero + 4 Props)',
      width: 820,
      height: 500,
      insetPct: 2.5,
      autoCenter: true,
      outMaxDim: 280,
      styleHint: 'polished 3D Pixar-style miniature figurine illustration with soft rim lighting and translucent glass reflections',
      subjectNotes:
        'Left tall panel: full-body standing robot explorer waving cheerfully.\n' +
        'Right top row: friendly fox head bust, glowing emerald glass potion flask.\n' +
        'Right bottom row: wooden treasure chest bound in gold, gleaming golden compass.',
      regions: [
        { key: 'robot_full', label: 'Robot (Full)', x: 20,  y: 20,  w: 320, h: 460 },
        { key: 'fox_bust',   label: 'Fox Bust',     x: 360, y: 20,  w: 210, h: 220, round: true },
        { key: 'potion',     label: 'Glass Potion', x: 590, y: 20,  w: 210, h: 220 },
        { key: 'chest',      label: 'Chest',        x: 360, y: 260, w: 210, h: 220 },
        { key: 'compass',    label: 'Compass',      x: 590, y: 260, w: 210, h: 220 }
      ]
    });
  }

  static renderDemoRegionSVG(r) {
    const cx = r.w / 2, cy = r.h / 2;
    switch (r.key) {
      case 'robot_full':
        return `<g transform="translate(${cx},${cy}) scale(2.05)">
          <line x1="0" y1="-84" x2="0" y2="-100" stroke="#0369a1" stroke-width="3.5"/>
          <circle cx="0" cy="-104" r="6" fill="#fbbf24"/>
          <rect x="-26" y="-84" width="52" height="40" rx="12" fill="#38bdf8" stroke="#0369a1" stroke-width="2.5"/>
          <rect x="-18" y="-74" width="36" height="17" rx="6" fill="#0f172a"/>
          <circle cx="-8" cy="-65" r="4" fill="#00e676"/><circle cx="8" cy="-65" r="4" fill="#00e676"/>
          <rect x="-24" y="-38" width="48" height="58" rx="11" fill="#0284c7" stroke="#075985" stroke-width="2.5"/>
          <circle cx="0" cy="-12" r="10" fill="#fef08a" opacity="0.85"/>
          <path d="M-24 -28 L-48 -52" stroke="#0284c7" stroke-width="11" stroke-linecap="round"/>
          <circle cx="-51" cy="-55" r="7" fill="#fbbf24"/>
          <path d="M24 -28 L42 6" stroke="#0284c7" stroke-width="11" stroke-linecap="round"/>
          <circle cx="44" cy="10" r="7" fill="#fbbf24"/>
          <rect x="-18" y="20" width="14" height="56" rx="6" fill="#0369a1"/>
          <rect x="4" y="20" width="14" height="56" rx="6" fill="#0369a1"/>
          <rect x="-23" y="70" width="22" height="12" rx="5" fill="#1e293b"/>
          <rect x="1" y="70" width="22" height="12" rx="5" fill="#1e293b"/>
        </g>`;
      case 'fox_bust':
        return `<g transform="translate(${cx},${cy + 6}) scale(1.45)">
          <polygon points="-28,-12 -18,-44 -2,-20" fill="#ea580c"/><polygon points="28,-12 18,-44 2,-20" fill="#ea580c"/>
          <ellipse cx="0" cy="-2" rx="28" ry="24" fill="#f97316"/>
          <path d="M-24 4 Q0 28 24 4 Q10 10 0 8 Q-10 10 -24 4 Z" fill="#fff7ed"/>
          <circle cx="-10" cy="-6" r="3.5" fill="#1e293b"/><circle cx="10" cy="-6" r="3.5" fill="#1e293b"/>
          <ellipse cx="0" cy="4" rx="4.5" ry="3.2" fill="#1e293b"/>
          <rect x="-24" y="20" width="48" height="14" rx="7" fill="#0d9488"/>
        </g>`;
      case 'potion':
        return `<g transform="translate(${cx},${cy + 4}) scale(1.45)">
          <rect x="-10" y="-42" width="20" height="10" rx="3" fill="#b45309"/>
          <rect x="-8" y="-32" width="16" height="16" fill="#cbd5e1" opacity="0.8"/>
          <circle cx="0" cy="10" r="32" fill="#e2e8f0" fill-opacity="0.55" stroke="#94a3b8" stroke-width="3"/>
          <path d="M-27 10 A27 27 0 1 0 27 10 Z" fill="#10b981"/>
          <circle cx="-8" cy="18" r="4" fill="#a7f3d0"/><circle cx="9" cy="24" r="3" fill="#a7f3d0"/>
        </g>`;
      case 'chest':
        return `<g transform="translate(${cx},${cy + 8}) scale(1.45)">
          <path d="M-34 -8 Q0 -34 34 -8 Z" fill="#92400e" stroke="#f59e0b" stroke-width="3.5"/>
          <rect x="-34" y="-8" width="68" height="38" rx="6" fill="#78350f" stroke="#f59e0b" stroke-width="3.5"/>
          <rect x="-8" y="-12" width="16" height="16" rx="3" fill="#fbbf24" stroke="#78350f" stroke-width="2"/>
          <circle cx="0" cy="-4" r="3" fill="#451a03"/>
        </g>`;
      case 'compass':
        return `<g transform="translate(${cx},${cy}) scale(1.45)">
          <circle r="34" fill="#fbbf24" stroke="#92400e" stroke-width="3.5"/>
          <circle r="26" fill="#fffbeb" stroke="#d97706" stroke-width="2"/>
          <polygon points="0,-20 6,0 0,4 -6,0" fill="#dc2626"/>
          <polygon points="0,20 6,0 0,-4 -6,0" fill="#1e293b"/>
          <circle r="3.5" fill="#f59e0b"/>
        </g>`;
      default:
        return '';
    }
  }

  /**
   * Ready-to-paste LLM instructions + minimal example for wiring SpriteAtlasKit into ANY app.
   */
  static getLlmDropInRecipe() {
    return [
      '# Drop-In SpriteAtlasKit Recipe (Flexible Regions -> Dual-BG Gemini -> QuoraToys Alpha Strip -> Runtime Slicer)',
      '',
      '1. Add `"SpriteAtlasKit.js"` to the app\'s `luno.json` `"library"` array.',
      '2. Declare a flexible layout (mix arbitrary sizes with `regions` or `packRegions`, or use a uniform `cols × rows` grid):',
      '',
      'const PACKED = SpriteAtlasKit.packRegions([',
      '  { key: "hero_standing", label: "Hero Standing", w: 320, h: 480 }, // tall full-body!',
      '  { key: "hero_happy",    label: "Hero Happy",    w: 200, h: 200, round: true },',
      '  { key: "prop_vault",    label: "Vault",         w: 240, h: 200 }',
      '], { maxWidth: 1600, gap: 16, padding: 16 });',
      '',
      'const ATLAS_SPEC = SpriteAtlasKit.normalizeSpec({',
      '  appId: "MyAppName",',
      '  title: "MyApp Flexible Sprite Sheet",',
      '  ...PACKED,',
      '  styleHint: "polished 3D Pixar-style illustration with soft studio lighting",',
      '  subjectNotes: "Tall left sprite is full-body hero; smaller tiles are bust & vault prop."',
      '});',
      '',
      'const atlas = SpriteAtlasKit.createStore(ATLAS_SPEC);',
      'await atlas.autoload(); // checks IndexedDB cache first, then assets/atlas.png',
      'SpriteAtlasKit.listenForResult(ATLAS_SPEC.appId, async (cached) => {',
      '  await atlas.loadFromUrl(cached.dataUrl, cached.opts);',
      '  rerenderApp();',
      '});',
      '',
      '3. Read sprites anywhere (aspect ratio preserved; falls back to SVG when !atlas.ready):',
      'const imgSrc = atlas.get("hero_standing");',
      '',
      '4. Optional 1-line dev launcher to open QuoraToys Atlas Lab (easy to chop out when done):',
      'SpriteAtlasKit.openAppBridge({',
      '  store: atlas,',
      '  renderGuideCanvas: (opts) => SpriteAtlasKit.renderGuideCanvas(ATLAS_SPEC, renderMyRegionSvg, opts),',
      '  onApply: () => rerenderApp(),',
      '  onReset: () => rerenderApp()',
      '});',
      '',
      'See GameTheoryStory/js/AssetAtlas.js for the complete working reference example.'
    ].join('\n');
  }
}

globalThis.SpriteAtlasKit = SpriteAtlasKit;
if (typeof module !== 'undefined' && module.exports) module.exports = SpriteAtlasKit;