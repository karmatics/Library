/**
 * SvgLabModel: Pure, declarative, live-editable SVG document model for Luno SVG Lab.
 * Supports keyed layers & elements, $palette color tokens, custom crop views,
 * construction guides, coordinate grids, undo/redo snapshots, live JSON patching,
 * and clean standalone SVG export.
 */
class SvgLabModel {
  constructor(initial = null) {
    this._listeners = new Set();
    this._undoStack = [];
    this._redoStack = [];
    this._idSeq = 1;
    this.reset(initial || {}, { recordUndo: false, silent: true });
  }

  static get DEFAULT_OUTLINE_COLORS() {
    return ['#00f5d4', '#fbbf24', '#60a5fa', '#ff4d94', '#c084fc', '#38bdf8', '#fb923c', '#34d399', '#ffee32'];
  }

  static escAttr(val) {
    return String(val === undefined || val === null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  static escText(val) {
    return String(val === undefined || val === null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  _clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  _nextId(prefix = 'el') {
    return `${prefix}_${this._idSeq++}`;
  }

  _defaultState() {
    return {
      stage: {
        name: 'Untitled SVG',
        stageLabel: 'Stage 1: Block-In',
        width: 1600,
        height: 900,
        bg: '#f6f5f0',
        includeBgInExport: true
      },
      palette: {
        bg: '#f6f5f0'
      },
      views: {
        full: {
          id: 'full',
          label: 'Full',
          title: 'Full Frame (1600x900)',
          x: 0,
          y: 0,
          w: 1600,
          h: 900,
          majorStep: 100,
          minorStep: 50,
          exportWidth: 1280
        }
      },
      guides: {
        primitives: [],
        guides: [],
        landmarks: []
      },
      defs: [],
      layers: []
    };
  }

  subscribe(fn) {
    if (typeof fn === 'function') this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit(kind = 'change', detail = null) {
    this._listeners.forEach((fn) => {
      try { fn({ kind, detail, model: this }); } catch (e) { console.error('[SvgLabModel] listener error:', e); }
    });
  }

  _pushUndo(label = 'Patch') {
    this._undoStack.push({ label, snapshot: this._clone(this.doc) });
    if (this._undoStack.length > 60) this._undoStack.shift();
    this._redoStack.length = 0;
  }

  canUndo() { return this._undoStack.length > 0; }
  canRedo() { return this._redoStack.length > 0; }

  undo() {
    if (!this._undoStack.length) return { ok: false, error: 'Nothing to undo' };
    const entry = this._undoStack.pop();
    this._redoStack.push({ label: entry.label, snapshot: this._clone(this.doc) });
    this.doc = entry.snapshot;
    this._emit('undo', { label: entry.label });
    return { ok: true, label: entry.label, undoDepth: this._undoStack.length, redoDepth: this._redoStack.length };
  }

  redo() {
    if (!this._redoStack.length) return { ok: false, error: 'Nothing to redo' };
    const entry = this._redoStack.pop();
    this._undoStack.push({ label: entry.label, snapshot: this._clone(this.doc) });
    this.doc = entry.snapshot;
    this._emit('redo', { label: entry.label });
    return { ok: true, label: entry.label, undoDepth: this._undoStack.length, redoDepth: this._redoStack.length };
  }

  _syncFullView() {
      const w = Math.max(16, Number(this.doc.stage.width) || 1600);
      const h = Math.max(16, Number(this.doc.stage.height) || 900);
      this.doc.stage.width = w;
      this.doc.stage.height = h;
      const maxDim = Math.max(w, h);
      let major = 100;
      let minor = 50;
      if (maxDim < 80) { major = 10; minor = 2; }
      else if (maxDim < 160) { major = 10; minor = 5; }
      else if (maxDim < 320) { major = 25; minor = 5; }
      else if (maxDim < 600) { major = 50; minor = 10; }
      else if (maxDim < 1100) { major = 100; minor = 25; }
      this.doc.views.full = {
        id: 'full',
        label: 'Full',
        title: `Full Frame (${w}x${h})`,
        x: 0,
        y: 0,
        w,
        h,
        majorStep: major,
        minorStep: minor,
        exportWidth: Math.min(1440, Math.max(800, w))
      };
    }
  reset(initial = {}, opts = {}) {
    if (opts.recordUndo !== false && this.doc) {
      this._pushUndo('Reset');
    }
    this.doc = this._defaultState();
    this._syncFullView();
    if (initial && typeof initial === 'object' && Object.keys(initial).length > 0) {
      this.applyPatch(initial, { recordUndo: false, silent: true });
    }
    if (!opts.silent) this._emit('reset');
    return this.getSummary();
  }

  resolveColor(val) {
    if (typeof val !== 'string') return val;
    const trimmed = val.trim();
    if ((trimmed.startsWith('$') || trimmed.startsWith('@')) && trimmed.length > 1) {
      const key = trimmed.slice(1);
      if (this.doc.palette && Object.prototype.hasOwnProperty.call(this.doc.palette, key)) {
        return this.doc.palette[key];
      }
    }
    return val;
  }

  _normalizeElement(spec, fallbackOutline) {
    if (!spec || typeof spec !== 'object') return null;
    if (typeof spec.raw === 'string') {
      return {
        id: spec.id || this._nextId('raw'),
        tag: 'raw',
        raw: spec.raw,
        visible: spec.visible !== false,
        note: spec.note || ''
      };
    }
    const tag = String(spec.tag || spec.type || (spec.d ? 'path' : 'path')).toLowerCase();
    const attrs = Object.assign({}, spec.attrs || {});
    // Allow shorthand top-level SVG attributes for ergonomics (e.g. { id, tag:'ellipse', cx:100, cy:100, rx:20, ry:10, fill:'$eye' })
    const reserved = new Set(['id', 'tag', 'type', 'layer', 'attrs', 'children', 'text', 'visible', 'outlineColor', 'note', 'delete', 'remove', 'moveBefore', 'moveAfter', 'index', 'raw']);
    for (const [k, v] of Object.entries(spec)) {
      if (!reserved.has(k) && v !== undefined && v !== null) {
        attrs[k] = v;
      }
    }
    const el = {
      id: spec.id || this._nextId(tag),
      tag,
      attrs,
      visible: spec.visible !== false
    };
    if (spec.text !== undefined) el.text = String(spec.text);
    if (spec.outlineColor || fallbackOutline) el.outlineColor = spec.outlineColor || fallbackOutline;
    if (spec.note) el.note = String(spec.note);
    if (Array.isArray(spec.children)) {
      el.children = spec.children.map(ch => this._normalizeElement(ch, el.outlineColor)).filter(Boolean);
    }
    return el;
  }

  _ensureLayer(layerId, layerDefaults = {}) {
    const id = String(layerId || 'main').trim() || 'main';
    let layer = this.doc.layers.find(l => l.id === id);
    if (!layer) {
      const colorIdx = this.doc.layers.length % SvgLabModel.DEFAULT_OUTLINE_COLORS.length;
      layer = {
        id,
        label: layerDefaults.label || id,
        visible: layerDefaults.visible !== false,
        opacity: typeof layerDefaults.opacity === 'number' ? layerDefaults.opacity : 1,
        outlineColor: layerDefaults.outlineColor || SvgLabModel.DEFAULT_OUTLINE_COLORS[colorIdx],
        transform: layerDefaults.transform || '',
        elements: []
      };
      this.doc.layers.push(layer);
    }
    return layer;
  }

  _findElementLocation(elId) {
    for (let li = 0; li < this.doc.layers.length; li++) {
      const layer = this.doc.layers[li];
      const ei = layer.elements.findIndex(e => e.id === elId);
      if (ei !== -1) return { layer, layerIndex: li, element: layer.elements[ei], elementIndex: ei };
    }
    return null;
  }

  _upsertElementInLayer(layer, spec) {
    if (!spec || typeof spec !== 'object') return { action: 'skip' };
    const id = spec.id;

    if (spec.delete || spec.remove) {
      if (!id) return { action: 'skip' };
      const loc = this._findElementLocation(id);
      if (loc) {
        loc.layer.elements.splice(loc.elementIndex, 1);
        return { action: 'deleted', id };
      }
      return { action: 'not-found', id };
    }

    const existingLoc = id ? this._findElementLocation(id) : null;
    if (existingLoc) {
      const targetLayer = spec.layer ? this._ensureLayer(spec.layer) : existingLoc.layer;
      const prev = existingLoc.element;
      const incoming = this._normalizeElement(spec, prev.outlineColor || targetLayer.outlineColor);

      if (incoming.tag === 'raw') {
        prev.tag = 'raw';
        prev.raw = incoming.raw;
      } else {
        if (spec.tag || spec.type) prev.tag = incoming.tag;
        prev.attrs = Object.assign({}, prev.attrs || {}, incoming.attrs || {});
        // Allow null attribute values to delete an attribute cleanly
        for (const [ak, av] of Object.entries(spec.attrs || {})) {
          if (av === null) delete prev.attrs[ak];
        }
        if (spec.text !== undefined) prev.text = incoming.text;
        if (spec.children !== undefined) prev.children = incoming.children;
      }
      if (spec.visible !== undefined) prev.visible = Boolean(spec.visible);
      if (spec.outlineColor !== undefined) prev.outlineColor = spec.outlineColor;
      if (spec.note !== undefined) prev.note = String(spec.note);

      // Reparent or reorder if requested
      const movedLayer = targetLayer !== existingLoc.layer;
      const wantsOrder = spec.moveBefore || spec.moveAfter || typeof spec.index === 'number';
      if (movedLayer || wantsOrder) {
        existingLoc.layer.elements.splice(existingLoc.elementIndex, 1);
        this._insertIntoArray(targetLayer.elements, prev, spec);
      }
      return { action: 'updated', id: prev.id, layer: targetLayer.id };
    }

    const created = this._normalizeElement(spec, layer.outlineColor);
    if (!created) return { action: 'skip' };
    this._insertIntoArray(layer.elements, created, spec);
    return { action: 'added', id: created.id, layer: layer.id };
  }

  _insertIntoArray(arr, item, spec = {}) {
    if (spec.moveBefore) {
      const idx = arr.findIndex(x => x.id === spec.moveBefore);
      if (idx !== -1) { arr.splice(idx, 0, item); return; }
    }
    if (spec.moveAfter) {
      const idx = arr.findIndex(x => x.id === spec.moveAfter);
      if (idx !== -1) { arr.splice(idx + 1, 0, item); return; }
    }
    if (typeof spec.index === 'number') {
      const clamped = Math.max(0, Math.min(arr.length, spec.index));
      arr.splice(clamped, 0, item);
      return;
    }
    arr.push(item);
  }

  applyPatch(patch, opts = {}) {
      if (!patch || typeof patch !== 'object') {
        return { ok: false, error: 'Patch must be an object' };
      }

      const recordUndo = opts.recordUndo !== false;
      if (recordUndo) {
        this._pushUndo(patch.label || patch.stage?.stageLabel || 'Live Patch');
      }

      const stats = { added: 0, updated: 0, deleted: 0, layersTouched: new Set(), viewsUpdated: 0 };

      if (patch.reset) {
        this.doc = this._defaultState();
        this._syncFullView();
      }

      if (typeof patch.svg === 'string' && patch.svg.trim()) {
        this.importSvgString(patch.svg, { recordUndo: false, silent: true, replace: patch.replace !== false });
      }

      // 1. Stage settings
      if (patch.stage && typeof patch.stage === 'object') {
        const st = patch.stage;
        if (st.name !== undefined) this.doc.stage.name = String(st.name);
        if (st.stageLabel !== undefined) this.doc.stage.stageLabel = String(st.stageLabel);
        if (st.width !== undefined) this.doc.stage.width = Math.max(16, Number(st.width) || 1600);
        if (st.height !== undefined) this.doc.stage.height = Math.max(16, Number(st.height) || 900);
        if (st.bg !== undefined) {
          this.doc.stage.bg = String(st.bg);
          this.doc.palette.bg = String(st.bg);
        }
        if (st.includeBgInExport !== undefined) this.doc.stage.includeBgInExport = Boolean(st.includeBgInExport);
        this._syncFullView();
      }

      // 2. Palette tokens
      if (patch.palette && typeof patch.palette === 'object') {
        for (const [k, v] of Object.entries(patch.palette)) {
          if (v === null) delete this.doc.palette[k];
          else {
            this.doc.palette[k] = String(v);
            if (k === 'bg') this.doc.stage.bg = String(v);
          }
        }
      }

      // 3. Crop / Zoom Views (with auto-adaptive grid spacing)
      if (patch.views && typeof patch.views === 'object') {
        const entries = Array.isArray(patch.views)
          ? patch.views.map(v => [v.id, v])
          : Object.entries(patch.views);
        for (const [vid, vSpec] of entries) {
          if (!vid || vid === 'full') continue;
          if (vSpec === null || vSpec.delete || vSpec.remove) {
            delete this.doc.views[vid];
            stats.viewsUpdated++;
            continue;
          }
          const prev = this.doc.views[vid] || {};
          const w = Math.max(16, Number(vSpec.w !== undefined ? vSpec.w : (prev.w || 600)));
          const h = Math.max(16, Number(vSpec.h !== undefined ? vSpec.h : (prev.h || 600)));
          const maxDim = Math.max(w, h);
          let autoMajor = 100;
          let autoMinor = 50;
          if (maxDim < 80) { autoMajor = 10; autoMinor = 2; }
          else if (maxDim < 160) { autoMajor = 10; autoMinor = 5; }
          else if (maxDim < 320) { autoMajor = 25; autoMinor = 5; }
          else if (maxDim < 600) { autoMajor = 50; autoMinor = 10; }
          else if (maxDim < 1100) { autoMajor = 100; autoMinor = 25; }

          const dimsChanged = (vSpec.w !== undefined || vSpec.h !== undefined);
          const resolvedMajor = Number(vSpec.majorStep || (!dimsChanged && prev.majorStep) || autoMajor);
          const resolvedMinor = Number(vSpec.minorStep || (!dimsChanged && prev.minorStep) || autoMinor);

          this.doc.views[vid] = {
            id: vid,
            label: vSpec.label || prev.label || vid,
            title: vSpec.title || prev.title || (vSpec.label || vid),
            x: Number(vSpec.x !== undefined ? vSpec.x : (prev.x || 0)),
            y: Number(vSpec.y !== undefined ? vSpec.y : (prev.y || 0)),
            w,
            h,
            majorStep: resolvedMajor,
            minorStep: resolvedMinor,
            exportWidth: Number(vSpec.exportWidth || prev.exportWidth || 1140)
          };
          stats.viewsUpdated++;
        }
      }

      // 4. Construction Guides (primitives / guides / landmarks)
      if (patch.guides && typeof patch.guides === 'object') {
        if (patch.guides.clear) {
          this.doc.guides = { primitives: [], guides: [], landmarks: [] };
        }
        if (Array.isArray(patch.guides.primitives)) this.doc.guides.primitives = this._clone(patch.guides.primitives);
        if (Array.isArray(patch.guides.guides)) this.doc.guides.guides = this._clone(patch.guides.guides);
        if (Array.isArray(patch.guides.landmarks)) this.doc.guides.landmarks = this._clone(patch.guides.landmarks);
      }

      // 5. Defs (gradients, filters, clipPaths)
      if (Array.isArray(patch.defs)) {
        for (const dSpec of patch.defs) {
          if (!dSpec || !dSpec.id) continue;
          const idx = this.doc.defs.findIndex(d => d.id === dSpec.id);
          if (dSpec.delete || dSpec.remove) {
            if (idx !== -1) this.doc.defs.splice(idx, 1);
          } else if (idx !== -1) {
            this.doc.defs[idx] = Object.assign({}, this.doc.defs[idx], dSpec);
          } else {
            this.doc.defs.push(this._clone(dSpec));
          }
        }
      }

      // 6. Layers (upsert, reorder, delete, or batch-upsert elements)
      if (Array.isArray(patch.layers)) {
        for (const lSpec of patch.layers) {
          if (!lSpec || !lSpec.id) continue;
          if (lSpec.delete || lSpec.remove) {
            const idx = this.doc.layers.findIndex(l => l.id === lSpec.id);
            if (idx !== -1) {
              this.doc.layers.splice(idx, 1);
              stats.deleted++;
            }
            continue;
          }
          const layer = this._ensureLayer(lSpec.id, lSpec);
          if (lSpec.label !== undefined) layer.label = String(lSpec.label);
          if (lSpec.visible !== undefined) layer.visible = Boolean(lSpec.visible);
          if (typeof lSpec.opacity === 'number') layer.opacity = lSpec.opacity;
          if (lSpec.outlineColor !== undefined) layer.outlineColor = String(lSpec.outlineColor);
          if (lSpec.transform !== undefined) layer.transform = String(lSpec.transform);
          if (lSpec.replaceElements) layer.elements = [];

          if (lSpec.moveBefore || lSpec.moveAfter || typeof lSpec.index === 'number') {
            const curIdx = this.doc.layers.indexOf(layer);
            if (curIdx !== -1) {
              this.doc.layers.splice(curIdx, 1);
              this._insertIntoArray(this.doc.layers, layer, lSpec);
            }
          }

          const els = lSpec.elements || lSpec.shapes;
          if (Array.isArray(els)) {
            for (const elSpec of els) {
              const res = this._upsertElementInLayer(layer, elSpec);
              if (res.action === 'added') stats.added++;
              else if (res.action === 'updated') stats.updated++;
              else if (res.action === 'deleted') stats.deleted++;
            }
          }
          stats.layersTouched.add(layer.id);
        }
      }

      // 7. Flat element/shape operations (convenience for surgical tweaks across layers)
      const flatEls = patch.elements || patch.shapes;
      if (Array.isArray(flatEls)) {
        for (const elSpec of flatEls) {
          if (!elSpec || typeof elSpec !== 'object') continue;
          const targetLayer = this._ensureLayer(elSpec.layer || (this.doc.layers[0]?.id || 'main'));
          const res = this._upsertElementInLayer(targetLayer, elSpec);
          if (res.action === 'added') stats.added++;
          else if (res.action === 'updated') stats.updated++;
          else if (res.action === 'deleted') stats.deleted++;
          if (res.layer) stats.layersTouched.add(res.layer);
        }
      }

      // 8. Bulk delete by IDs
      if (Array.isArray(patch.deleteIds)) {
        for (const delId of patch.deleteIds) {
          const loc = this._findElementLocation(delId);
          if (loc) {
            loc.layer.elements.splice(loc.elementIndex, 1);
            stats.deleted++;
            stats.layersTouched.add(loc.layer.id);
            continue;
          }
          const lIdx = this.doc.layers.findIndex(l => l.id === delId);
          if (lIdx !== -1) {
            this.doc.layers.splice(lIdx, 1);
            stats.deleted++;
          }
        }
      }

      // 9. Explicit layer ordering array
      if (Array.isArray(patch.layerOrder)) {
        const byId = new Map(this.doc.layers.map(l => [l.id, l]));
        const ordered = [];
        for (const id of patch.layerOrder) {
          if (byId.has(id)) {
            ordered.push(byId.get(id));
            byId.delete(id);
          }
        }
        byId.forEach(l => ordered.push(l));
        this.doc.layers = ordered;
      }

      if (!opts.silent) this._emit('patch', stats);

      return {
        ok: true,
        added: stats.added,
        updated: stats.updated,
        deleted: stats.deleted,
        layersTouched: Array.from(stats.layersTouched),
        viewsUpdated: stats.viewsUpdated,
        summary: this.getSummary()
      };
    }
  _renderElementSvg(el, opts = {}) {
    if (!el || el.visible === false) return '';
    if (el.tag === 'raw') return el.raw || '';

    const outline = Boolean(opts.outlineOnly);
    const oSw = opts.outlineStrokeWidth || '2.0';
    const outlineCol = el.outlineColor || opts.layerOutlineColor || '#00f5d4';

    const attrs = Object.assign({}, el.attrs || {});
    if (el.id && !attrs.id) attrs.id = el.id;

    // Resolve $palette references on color-bearing attributes
    for (const colorKey of ['fill', 'stroke', 'stop-color', 'flood-color']) {
      if (attrs[colorKey] !== undefined) {
        attrs[colorKey] = this.resolveColor(attrs[colorKey]);
      }
    }

    if (outline && el.tag !== 'g') {
      const hasFill = attrs.fill !== 'none' && (attrs.fill !== undefined || attrs.stroke === undefined);
      const hasStrokeOnly = attrs.fill === 'none' && attrs.stroke && attrs.stroke !== 'none';
      if (hasStrokeOnly) {
        attrs.stroke = outlineCol;
        const origW = parseFloat(attrs['stroke-width'] || '2') || 2;
        attrs['stroke-width'] = Math.max(origW, parseFloat(oSw)).toFixed(2);
      } else if (hasFill) {
        if (!attrs.fill) attrs.fill = outlineCol;
        attrs['fill-opacity'] = '0.22';
        attrs.stroke = outlineCol;
        attrs['stroke-width'] = oSw;
      }
    }

    const attrStr = Object.entries(attrs)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${k}="${SvgLabModel.escAttr(v)}"`)
      .join(' ');

    const hasChildren = Array.isArray(el.children) && el.children.length > 0;
    const hasText = el.text !== undefined && el.text !== '';

    if (hasChildren || hasText || el.tag === 'g' || el.tag === 'text') {
      const innerParts = [];
      if (hasText) innerParts.push(SvgLabModel.escText(el.text));
      if (hasChildren) {
        for (const ch of el.children) {
          const rendered = this._renderElementSvg(ch, opts);
          if (rendered) innerParts.push(rendered);
        }
      }
      return `<${el.tag}${attrStr ? ' ' + attrStr : ''}>${innerParts.join('')}</${el.tag}>`;
    }

    return `<${el.tag}${attrStr ? ' ' + attrStr : ''} />`;
  }

  renderDefsLayer() {
    if (!this.doc.defs || this.doc.defs.length === 0) return '';
    const parts = this.doc.defs.map((d) => {
      if (typeof d.raw === 'string') return d.raw;
      return this._renderElementSvg(d, { outlineOnly: false });
    }).filter(Boolean);
    return parts.length ? `<defs>\n  ${parts.join('\n  ')}\n</defs>` : '';
  }

  renderArtLayer(opts = {}) {
    const view = opts.view || this.doc.views.full;
    const outlineOnly = Boolean(opts.outlineOnly);
    const scale = view ? Math.max(0.5, Math.min(1.3, view.w / 850)) : 1;
    const oSw = (2.0 * scale).toFixed(2);

    const layerStrings = [];
    for (const layer of this.doc.layers) {
      if (layer.visible === false) continue;
      const gAttrs = [`id="layer-${SvgLabModel.escAttr(layer.id)}"`];
      if (typeof layer.opacity === 'number' && layer.opacity < 1) {
        gAttrs.push(`opacity="${layer.opacity}"`);
      }
      if (layer.transform) {
        gAttrs.push(`transform="${SvgLabModel.escAttr(layer.transform)}"`);
      }
      const elLines = [];
      for (const el of layer.elements) {
        const s = this._renderElementSvg(el, {
          outlineOnly,
          outlineStrokeWidth: oSw,
          layerOutlineColor: layer.outlineColor
        });
        if (s) elLines.push('    ' + s);
      }
      layerStrings.push(`  <g ${gAttrs.join(' ')}>\n${elLines.join('\n')}\n  </g>`);
    }

    return `<g id="layer-svg-art">\n${layerStrings.join('\n')}\n</g>`;
  }

  renderConstructionLayer(view) {
    const c = this.doc.guides || {};
    const primitives = c.primitives || [];
    const guides = c.guides || [];
    const landmarks = c.landmarks || [];
    if (!primitives.length && !guides.length && !landmarks.length) return '';

    const scale = view ? Math.max(0.5, Math.min(1.3, view.w / 820)) : 1;
    const sw = (2.2 * scale).toFixed(2);
    const dotR = (4.5 * scale).toFixed(2);
    const fontSize = (13 * scale).toFixed(1);
    const smallFont = (11 * scale).toFixed(1);
    const cs = 5 * scale;

    const parts = ['<g id="layer-construction" fill="none" stroke-linecap="round" stroke-linejoin="round">'];

    for (const p of primitives) {
      const col = this.resolveColor(p.color || '#00f5d4');
      if (p.type === 'circle') {
        parts.push(
          `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" stroke="${col}" stroke-width="${sw}" stroke-dasharray="${(7 * scale).toFixed(1)} ${(5 * scale).toFixed(1)}" fill="${col}" fill-opacity="0.06" />`
        );
      } else if (p.type === 'ellipse') {
        const tf = p.rot ? ` transform="rotate(${p.rot} ${p.cx} ${p.cy})"` : '';
        parts.push(
          `<ellipse cx="${p.cx}" cy="${p.cy}" rx="${p.rx}" ry="${p.ry}"${tf} stroke="${col}" stroke-width="${sw}" stroke-dasharray="${(8 * scale).toFixed(1)} ${(5 * scale).toFixed(1)}" fill="${col}" fill-opacity="0.05" />`
        );
      } else if (p.type === 'rect') {
        parts.push(
          `<rect x="${p.x}" y="${p.y}" width="${p.w || p.width}" height="${p.h || p.height}" stroke="${col}" stroke-width="${sw}" stroke-dasharray="${(8 * scale).toFixed(1)} ${(5 * scale).toFixed(1)}" fill="${col}" fill-opacity="0.05" />`
        );
      }
      if (p.cx !== undefined && p.cy !== undefined) {
        parts.push(
          `<path d="M ${(p.cx - cs).toFixed(1)} ${p.cy} L ${(p.cx + cs).toFixed(1)} ${p.cy} M ${p.cx} ${(p.cy - cs).toFixed(1)} L ${p.cx} ${(p.cy + cs).toFixed(1)}" stroke="${col}" stroke-width="${(1.5 * scale).toFixed(2)}" opacity="0.85" />`
        );
        if (p.id) {
          parts.push(
            `<text x="${(p.cx + 6 * scale).toFixed(1)}" y="${(p.cy - 4 * scale).toFixed(1)}" font-family="ui-monospace, monospace" font-size="${smallFont}" font-weight="700" fill="${col}" stroke="#080c14" stroke-width="${(2.6 * scale).toFixed(2)}" paint-order="stroke">${SvgLabModel.escText(p.id)}</text>`
          );
        }
      }
    }

    for (const g of guides) {
      const col = this.resolveColor(g.color || '#fbbf24');
      const pts = (g.points || []).map(pt => `${pt[0]},${pt[1]}`).join(' ');
      if (!pts) continue;
      const dash = g.dashed ? ` stroke-dasharray="${(6 * scale).toFixed(1)} ${(5 * scale).toFixed(1)}"` : '';
      parts.push(`<polyline points="${pts}" stroke="${col}" stroke-width="${sw}"${dash} opacity="0.92" />`);
    }

    for (const lm of landmarks) {
      parts.push(`<circle cx="${lm.x}" cy="${lm.y}" r="${dotR}" fill="#ff2e63" stroke="#ffffff" stroke-width="${(1.5 * scale).toFixed(2)}" />`);
      if (lm.id) {
        parts.push(
          `<text x="${(lm.x + 7 * scale).toFixed(1)}" y="${(lm.y - 5 * scale).toFixed(1)}" font-family="ui-monospace, monospace" font-size="${fontSize}" font-weight="700" fill="#ffffff" stroke="#080c14" stroke-width="${(3 * scale).toFixed(2)}" paint-order="stroke">${SvgLabModel.escText(lm.id)}</text>`
        );
      }
    }

    parts.push('</g>');
    return parts.join('\n');
  }

  renderGridLayer(view) {
      const v = view || this.doc.views.full;
      const major = Math.max(2, Number(v.majorStep) || 100);
      const minor = Math.max(1, Number(v.minorStep) || Math.max(1, Math.round(major / 2)));
      const scale = Math.max(0.06, Math.min(1.35, v.w / 900));
      const majorW = (1.35 * scale).toFixed(2);
      const minorW = (0.75 * scale).toFixed(2);
      const fontSize = (13.5 * scale).toFixed(2);
      const padX = 5 * scale;
      const badgeH = 18 * scale;
      const emphasisMod = major >= 100 ? 100 : (major * 2);

      const startX = Math.floor(v.x / minor) * minor;
      const endX = v.x + v.w;
      const startY = Math.floor(v.y / minor) * minor;
      const endY = v.y + v.h;

      const parts = ['<g id="layer-grid" pointer-events="none">'];

      for (let x = startX; x <= endX; x += minor) {
        if (x < v.x || x % major === 0) continue;
        parts.push(`<line x1="${x}" y1="${v.y}" x2="${x}" y2="${endY}" stroke="rgba(148, 210, 255, 0.22)" stroke-width="${minorW}" />`);
      }
      for (let y = startY; y <= endY; y += minor) {
        if (y < v.y || y % major === 0) continue;
        parts.push(`<line x1="${v.x}" y1="${y}" x2="${endX}" y2="${y}" stroke="rgba(148, 210, 255, 0.22)" stroke-width="${minorW}" />`);
      }

      for (let x = Math.ceil(v.x / major) * major; x <= endX; x += major) {
        const isStrong = x % emphasisMod === 0;
        const stroke = isStrong ? 'rgba(56, 189, 248, 0.65)' : 'rgba(56, 189, 248, 0.42)';
        parts.push(`<line x1="${x}" y1="${v.y}" x2="${x}" y2="${endY}" stroke="${stroke}" stroke-width="${majorW}" />`);

        if (x > v.x + 18 * scale && x < endX - 18 * scale) {
          const label = String(x);
          const bw = (label.length * 8.2 + 8) * scale;
          parts.push(`<rect x="${(x - bw / 2).toFixed(2)}" y="${(v.y + 3 * scale).toFixed(2)}" width="${bw.toFixed(2)}" height="${badgeH.toFixed(2)}" rx="${(3 * scale).toFixed(2)}" fill="rgba(10, 15, 26, 0.88)" stroke="rgba(56, 189, 248, 0.45)" stroke-width="${(0.8 * scale).toFixed(2)}" />`);
          parts.push(`<text x="${x}" y="${(v.y + 3 * scale + badgeH * 0.74).toFixed(2)}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="${fontSize}" font-weight="700" fill="${isStrong ? '#7dd3fc' : '#cbd5e1'}">${label}</text>`);
          parts.push(`<rect x="${(x - bw / 2).toFixed(2)}" y="${(endY - badgeH - 3 * scale).toFixed(2)}" width="${bw.toFixed(2)}" height="${badgeH.toFixed(2)}" rx="${(3 * scale).toFixed(2)}" fill="rgba(10, 15, 26, 0.88)" stroke="rgba(56, 189, 248, 0.45)" stroke-width="${(0.8 * scale).toFixed(2)}" />`);
          parts.push(`<text x="${x}" y="${(endY - 3 * scale - badgeH * 0.26).toFixed(2)}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="${fontSize}" font-weight="700" fill="${isStrong ? '#7dd3fc' : '#cbd5e1'}">${label}</text>`);
        }
      }

      for (let y = Math.ceil(v.y / major) * major; y <= endY; y += major) {
        const isStrong = y % emphasisMod === 0;
        const stroke = isStrong ? 'rgba(56, 189, 248, 0.65)' : 'rgba(56, 189, 248, 0.42)';
        parts.push(`<line x1="${v.x}" y1="${y}" x2="${endX}" y2="${y}" stroke="${stroke}" stroke-width="${majorW}" />`);

        if (y > v.y + 22 * scale && y < endY - 22 * scale) {
          const label = String(y);
          const bw = (label.length * 8.2 + 8) * scale;
          parts.push(`<rect x="${(v.x + padX).toFixed(2)}" y="${(y - badgeH / 2).toFixed(2)}" width="${bw.toFixed(2)}" height="${badgeH.toFixed(2)}" rx="${(3 * scale).toFixed(2)}" fill="rgba(10, 15, 26, 0.88)" stroke="rgba(56, 189, 248, 0.45)" stroke-width="${(0.8 * scale).toFixed(2)}" />`);
          parts.push(`<text x="${(v.x + padX + bw / 2).toFixed(2)}" y="${(y + badgeH * 0.24).toFixed(2)}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="${fontSize}" font-weight="700" fill="${isStrong ? '#7dd3fc' : '#cbd5e1'}">${label}</text>`);
          parts.push(`<rect x="${(endX - bw - padX).toFixed(2)}" y="${(y - badgeH / 2).toFixed(2)}" width="${bw.toFixed(2)}" height="${badgeH.toFixed(2)}" rx="${(3 * scale).toFixed(2)}" fill="rgba(10, 15, 26, 0.88)" stroke="rgba(56, 189, 248, 0.45)" stroke-width="${(0.8 * scale).toFixed(2)}" />`);
          parts.push(`<text x="${(endX - padX - bw / 2).toFixed(2)}" y="${(y + badgeH * 0.24).toFixed(2)}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="${fontSize}" font-weight="700" fill="${isStrong ? '#7dd3fc' : '#cbd5e1'}">${label}</text>`);
        }
      }

      const dotStep = major >= 100 ? 100 : major;
      for (let x = Math.ceil(v.x / dotStep) * dotStep; x <= endX; x += dotStep) {
        for (let y = Math.ceil(v.y / dotStep) * dotStep; y <= endY; y += dotStep) {
          if (x <= v.x + 25 * scale || x >= endX - 25 * scale || y <= v.y + 25 * scale || y >= endY - 25 * scale) continue;
          parts.push(`<circle cx="${x}" cy="${y}" r="${(2.2 * scale).toFixed(2)}" fill="#7dd3fc" opacity="0.7" />`);
        }
      }

      parts.push('</g>');
      return parts.join('\n');
    }
  buildCompositeSvg({ view, showArt = true, showGuides = false, showGrid = true, outlineOnly = false, includeBg = false } = {}) {
    const v = view || this.doc.views.full;
    const layers = [];
    const defsStr = this.renderDefsLayer();
    if (defsStr) layers.push(defsStr);
    if (includeBg && this.doc.stage.bg && this.doc.stage.bg !== 'transparent') {
      layers.push(`<rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="${SvgLabModel.escAttr(this.resolveColor(this.doc.stage.bg))}" />`);
    }
    if (showArt) layers.push(this.renderArtLayer({ outlineOnly, view: v }));
    if (showGuides) {
      const gStr = this.renderConstructionLayer(v);
      if (gStr) layers.push(gStr);
    }
    if (showGrid) layers.push(this.renderGridLayer(v));

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" width="${v.w}" height="${v.h}">\n${layers.join('\n')}\n</svg>`;
  }

  buildCleanStandaloneSvg(opts = {}) {
    const w = this.doc.stage.width;
    const h = this.doc.stage.height;
    const includeBg = opts.includeBg !== undefined ? Boolean(opts.includeBg) : (this.doc.stage.includeBgInExport !== false);
    const parts = [];
    const defsStr = this.renderDefsLayer();
    if (defsStr) parts.push(defsStr);
    if (includeBg && this.doc.stage.bg && this.doc.stage.bg !== 'transparent') {
      parts.push(`<rect width="${w}" height="${h}" fill="${SvgLabModel.escAttr(this.resolveColor(this.doc.stage.bg))}" />`);
    }
    parts.push(this.renderArtLayer({ outlineOnly: false, view: this.doc.views.full }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">\n${parts.join('\n')}\n</svg>`;
  }

  importSvgString(svgStr, opts = {}) {
    if (!svgStr || typeof svgStr !== 'string') return { ok: false, error: 'Empty SVG string' };
    if (opts.recordUndo !== false) this._pushUndo('Import SVG');

    if (typeof DOMParser === 'undefined') {
      return { ok: false, error: 'DOMParser is required to import raw SVG markup (browser environment)' };
    }

    const parser = new DOMParser();
    const xml = parser.parseFromString(svgStr, 'image/svg+xml');
    const svgEl = xml.querySelector('svg');
    if (!svgEl) return { ok: false, error: 'No <svg> root element found' };

    if (opts.replace !== false) {
      this.doc.layers = [];
      this.doc.defs = [];
    }

    // Parse viewBox or width/height
    const vb = svgEl.getAttribute('viewBox');
    if (vb) {
      const nums = vb.trim().split(/[\s,]+/).map(Number);
      if (nums.length === 4 && nums[2] > 0 && nums[3] > 0) {
        this.doc.stage.width = nums[2];
        this.doc.stage.height = nums[3];
      }
    } else {
      const wAttr = parseFloat(svgEl.getAttribute('width') || '0');
      const hAttr = parseFloat(svgEl.getAttribute('height') || '0');
      if (wAttr > 0 && hAttr > 0) {
        this.doc.stage.width = wAttr;
        this.doc.stage.height = hAttr;
      }
    }
    this._syncFullView();

    const skipTags = new Set(['title', 'desc', 'metadata']);
    const nodeToElement = (node) => {
      const tag = node.tagName.toLowerCase();
      if (skipTags.has(tag)) return null;
      const attrs = {};
      for (const a of Array.from(node.attributes || [])) {
        attrs[a.name] = a.value;
      }
      const id = attrs.id || this._nextId(tag);
      delete attrs.id;
      const obj = { id, tag, attrs, visible: true };
      const childEls = Array.from(node.children || []).map(nodeToElement).filter(Boolean);
      if (childEls.length) obj.children = childEls;
      else if (tag === 'text' || tag === 'tspan') obj.text = node.textContent || '';
      return obj;
    };

    const unwrapTopChildren = (rootNode) => {
      const children = Array.from(rootNode.children || []);
      // If wrapped inside a single outer art group (like #layer-duck-art or #layer-svg-art), unwrap it
      const nonDefs = children.filter(c => c.tagName.toLowerCase() !== 'defs');
      if (nonDefs.length === 1 && nonDefs[0].tagName.toLowerCase() === 'g' && Array.from(nonDefs[0].children).some(c => c.tagName.toLowerCase() === 'g')) {
        return {
          defs: children.filter(c => c.tagName.toLowerCase() === 'defs'),
          nodes: Array.from(nonDefs[0].children)
        };
      }
      return {
        defs: children.filter(c => c.tagName.toLowerCase() === 'defs'),
        nodes: nonDefs
      };
    };

    const { defs, nodes } = unwrapTopChildren(svgEl);

    for (const dNode of defs) {
      for (const child of Array.from(dNode.children || [])) {
        const parsed = nodeToElement(child);
        if (parsed) this.doc.defs.push(parsed);
      }
    }

    let looseLayer = null;
    for (const node of nodes) {
      const tag = node.tagName.toLowerCase();
      if (skipTags.has(tag)) continue;

      // Detect full-bleed background rect
      if (tag === 'rect' && !looseLayer && this.doc.layers.length === 0) {
        const rw = parseFloat(node.getAttribute('width') || '0');
        const rh = parseFloat(node.getAttribute('height') || '0');
        const fill = node.getAttribute('fill');
        if (rw >= this.doc.stage.width * 0.98 && rh >= this.doc.stage.height * 0.98 && fill && fill !== 'none') {
          this.doc.stage.bg = fill;
          this.doc.palette.bg = fill;
          continue;
        }
      }

      if (tag === 'g') {
        const rawId = node.getAttribute('id') || this._nextId('layer');
        const cleanId = rawId.replace(/^layer-/, '');
        const layer = this._ensureLayer(cleanId, {
          label: cleanId,
          transform: node.getAttribute('transform') || '',
          opacity: node.getAttribute('opacity') ? parseFloat(node.getAttribute('opacity')) : 1
        });
        for (const ch of Array.from(node.children || [])) {
          const parsed = nodeToElement(ch);
          if (parsed) layer.elements.push(parsed);
        }
      } else {
        if (!looseLayer) looseLayer = this._ensureLayer('main', { label: 'Main' });
        const parsed = nodeToElement(node);
        if (parsed) looseLayer.elements.push(parsed);
      }
    }

    if (!opts.silent) this._emit('import');
    return { ok: true, summary: this.getSummary() };
  }

  toJSON() {
    return this._clone(this.doc);
  }

  getSummary() {
    let totalElements = 0;
    const layers = this.doc.layers.map((l) => {
      totalElements += l.elements.length;
      return {
        id: l.id,
        label: l.label,
        visible: l.visible !== false,
        count: l.elements.length,
        elementIds: l.elements.map(e => e.id)
      };
    });
    return {
      stage: this._clone(this.doc.stage),
      paletteCount: Object.keys(this.doc.palette || {}).length,
      palette: this._clone(this.doc.palette),
      views: Object.keys(this.doc.views || {}),
      layerCount: layers.length,
      totalElements,
      layers,
      guides: {
        primitives: (this.doc.guides?.primitives || []).length,
        guides: (this.doc.guides?.guides || []).length,
        landmarks: (this.doc.guides?.landmarks || []).length
      },
      undoDepth: this._undoStack.length,
      redoDepth: this._redoStack.length
    };
  }

  _computeElementBBox(el) {
      if (!el || el.visible === false || el.tag === 'raw') return null;
      const a = el.attrs || {};
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const addPt = (x, y) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      };

      const tag = el.tag;
      if (tag === 'circle') {
        const cx = parseFloat(a.cx || 0), cy = parseFloat(a.cy || 0), r = Math.abs(parseFloat(a.r || 0));
        addPt(cx - r, cy - r);
        addPt(cx + r, cy + r);
      } else if (tag === 'ellipse') {
        const cx = parseFloat(a.cx || 0), cy = parseFloat(a.cy || 0);
        const rx = Math.abs(parseFloat(a.rx || 0)), ry = Math.abs(parseFloat(a.ry || 0));
        const padR = a.transform ? Math.max(rx, ry) : null;
        addPt(cx - (padR !== null ? padR : rx), cy - (padR !== null ? padR : ry));
        addPt(cx + (padR !== null ? padR : rx), cy + (padR !== null ? padR : ry));
      } else if (tag === 'rect') {
        const x = parseFloat(a.x || 0), y = parseFloat(a.y || 0);
        const w = parseFloat(a.width || 0), h = parseFloat(a.height || 0);
        addPt(x, y);
        addPt(x + w, y + h);
      } else if (tag === 'line') {
        addPt(parseFloat(a.x1 || 0), parseFloat(a.y1 || 0));
        addPt(parseFloat(a.x2 || 0), parseFloat(a.y2 || 0));
      } else if (tag === 'polygon' || tag === 'polyline') {
        const nums = String(a.points || '').match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
        for (let i = 0; i + 1 < nums.length; i += 2) {
          addPt(parseFloat(nums[i]), parseFloat(nums[i + 1]));
        }
      } else if (tag === 'path' && a.d) {
        const tokens = String(a.d).match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
        let cmd = '', cx = 0, cy = 0, sx = 0, sy = 0;
        let idx = 0;
        const isLetter = (s) => /^[a-zA-Z]$/.test(s);
        while (idx < tokens.length) {
          if (isLetter(tokens[idx])) {
            cmd = tokens[idx++];
            if (cmd === 'Z' || cmd === 'z') { cx = sx; cy = sy; }
            continue;
          }
          if (!cmd) { idx++; continue; }
          const rel = cmd === cmd.toLowerCase();
          const up = cmd.toUpperCase();
          const num = (offset) => parseFloat(tokens[idx + offset]);

          if (up === 'M' || up === 'L' || up === 'T') {
            if (idx + 2 > tokens.length || isLetter(tokens[idx + 1])) break;
            const nx = rel ? cx + num(0) : num(0);
            const ny = rel ? cy + num(1) : num(1);
            cx = nx; cy = ny;
            if (up === 'M') { sx = cx; sy = cy; cmd = rel ? 'l' : 'L'; }
            addPt(cx, cy);
            idx += 2;
          } else if (up === 'H') {
            const nx = rel ? cx + num(0) : num(0);
            cx = nx;
            addPt(cx, cy);
            idx += 1;
          } else if (up === 'V') {
            const ny = rel ? cy + num(0) : num(0);
            cy = ny;
            addPt(cx, cy);
            idx += 1;
          } else if (up === 'C') {
            if (idx + 6 > tokens.length) break;
            const x1 = rel ? cx + num(0) : num(0), y1 = rel ? cy + num(1) : num(1);
            const x2 = rel ? cx + num(2) : num(2), y2 = rel ? cy + num(3) : num(3);
            const x = rel ? cx + num(4) : num(4), y = rel ? cy + num(5) : num(5);
            addPt(x1, y1); addPt(x2, y2); addPt(x, y);
            cx = x; cy = y;
            idx += 6;
          } else if (up === 'S' || up === 'Q') {
            if (idx + 4 > tokens.length) break;
            const x1 = rel ? cx + num(0) : num(0), y1 = rel ? cy + num(1) : num(1);
            const x = rel ? cx + num(2) : num(2), y = rel ? cy + num(3) : num(3);
            addPt(x1, y1); addPt(x, y);
            cx = x; cy = y;
            idx += 4;
          } else if (up === 'A') {
            if (idx + 7 > tokens.length) break;
            const x = rel ? cx + num(5) : num(5), y = rel ? cy + num(6) : num(6);
            addPt(cx, cy); addPt(x, y);
            cx = x; cy = y;
            idx += 7;
          } else {
            idx++;
          }
        }
      } else if (tag === 'text') {
        const x = parseFloat(a.x || 0), y = parseFloat(a.y || 0);
        const fs = parseFloat(a['font-size'] || 16);
        const estW = Math.max(20, (el.text || '').length * fs * 0.6);
        addPt(x, y - fs);
        addPt(x + estW, y);
      } else if (Array.isArray(el.children) && el.children.length) {
        for (const ch of el.children) {
          const cb = this._computeElementBBox(ch);
          if (cb) { addPt(cb.x, cb.y); addPt(cb.x + cb.w, cb.y + cb.h); }
        }
      }

      if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
      return {
        x: Math.round(minX),
        y: Math.round(minY),
        w: Math.max(1, Math.round(maxX - minX)),
        h: Math.max(1, Math.round(maxY - minY))
      };
    }

  getElementsInBounds(bounds, opts = {}) {
      if (!bounds) return [];
      const pad = Number(opts.pad !== undefined ? opts.pad : 12);
      const bx0 = bounds.x - pad;
      const by0 = bounds.y - pad;
      const bx1 = bounds.x + bounds.w + pad;
      const by1 = bounds.y + bounds.h + pad;
      const includeAttrs = opts.includeAttrs !== false;
      const matches = [];

      for (const layer of this.doc.layers) {
        if (layer.visible === false && !opts.includeHidden) continue;
        for (const el of layer.elements) {
          if (el.visible === false && !opts.includeHidden) continue;
          const bb = this._computeElementBBox(el);
          const intersects = !bb || (
            bb.x <= bx1 && (bb.x + bb.w) >= bx0 &&
            bb.y <= by1 && (bb.y + bb.h) >= by0
          );
          if (!intersects) continue;

          const spansOutside = Boolean(bb && (bb.w > bounds.w * 1.6 || bb.h > bounds.h * 1.6));
          const entry = {
            layer: layer.id,
            id: el.id,
            tag: el.tag,
            bbox: bb,
            scope: spansOutside ? 'spans-view' : 'local'
          };
          if (includeAttrs && el.attrs) {
            entry.attrs = this._clone(el.attrs);
          }
          matches.push(entry);
        }
      }
      return matches;
    }
}

globalThis.SvgLabModel = SvgLabModel;
if (typeof window !== 'undefined') window.SvgLabModel = SvgLabModel;
if (typeof module !== 'undefined' && module.exports) module.exports = SvgLabModel;