/**
 * CadLayerManager — Reusable Lego Layer, Per-Part & Display-Mode Manager
 * -----------------------------------------------------------------------------------
 * Manages:
 *   1. Named CAD layers ('surfaces', 'hardware', 'guides', 'sketch', 'overlay')
 *   2. Individual Model Parts (per-mesh / per-sub-assembly visibility, Solid/Wire/Edges/X-Ray, opacity)
 *   3. Individual Markup / Sketch Elements (visibility, displayMode, opacity, label/author)
 *
 * Hiding any layer, part, or markup item sets `.visible = false`, which immediately
 * removes it from TentativePointHandler snapping as well!
 */
class CadLayerManager {
  constructor(opts = {}) {
    this.THREE = opts.THREE || globalThis.THREE || null;
    this.scene = opts.scene || null;
    this.accuDrawSlice = opts.accuDrawSlice || null;
    this.onChange = typeof opts.onChange === 'function' ? opts.onChange : null;

    this.layers = new Map();
    this.parts = new Map(); // id -> { id, label, layerId, object, visible, mode, opacity, allowMode }
    this._savedMat = new WeakMap();
    this._edgeOverlays = new WeakMap();
    this._listeners = new Set();
  }

  setScene(scene, THREE = null) {
    if (scene) this.scene = scene;
    if (THREE) this.THREE = THREE;
  }

  setAccuDrawSlice(slice) {
    this.accuDrawSlice = slice || null;
  }

  registerLayer(id, cfg = {}) {
    const prev = this.layers.get(id);
    const layer = {
      id,
      label: cfg.label || prev?.label || id,
      order: cfg.order !== undefined ? cfg.order : (prev?.order ?? this.layers.size * 10),
      visible: cfg.visible !== undefined ? Boolean(cfg.visible) : (prev?.visible ?? true),
      mode: cfg.mode || prev?.mode || 'solid',
      opacity: cfg.opacity !== undefined ? Number(cfg.opacity) : (prev?.opacity ?? 1.0),
      wireColor: cfg.wireColor !== undefined ? cfg.wireColor : (prev?.wireColor ?? 0x00f2fe),
      allowMode: cfg.allowMode !== undefined ? Boolean(cfg.allowMode) : (prev?.allowMode ?? true),
      kind: cfg.kind || prev?.kind || 'scene',
      onApply: typeof cfg.onApply === 'function' ? cfg.onApply : (prev?.onApply || null),
      roots: new Set(prev?.roots || [])
    };
    if (Array.isArray(cfg.roots)) {
      layer.roots.clear();
      cfg.roots.forEach(r => r && layer.roots.add(r));
    } else if (cfg.root) {
      layer.roots.add(cfg.root);
    }
    this.layers.set(id, layer);
    return layer;
  }

  discoverParts(rootOrRoots, opts = {}) {
      const roots = Array.isArray(rootOrRoots) ? rootOrRoots.filter(Boolean) : (rootOrRoots ? [rootOrRoots] : []);
      if (roots.length === 0) return [];
      const seenIds = new Set();
      const nextParts = new Map();

      const addPart = (id, label, obj, layerId, allowMode = true, wireColor = 0x00f2fe) => {
        if (!id || seenIds.has(id)) return;
        seenIds.add(id);
        const prev = this.parts.get(id);
        const part = {
          id,
          label: label || id,
          layerId: layerId || obj.userData?.cadLayer || 'surfaces',
          object: obj,
          visible: prev ? prev.visible : (obj.visible !== false),
          mode: prev ? prev.mode : (this.layers.get(layerId)?.mode || 'solid'),
          opacity: prev ? prev.opacity : (this.layers.get(layerId)?.opacity ?? 1.0),
          allowMode,
          wireColor: obj.userData?.cadWireColor ?? wireColor
        };
        nextParts.set(id, part);
      };

      for (const rootObj of roots) {
        rootObj.traverse((obj) => {
          if (!obj || obj === rootObj) return;
          if (obj.userData?.isLayerOverlay || obj.userData?.isCompassPart || obj.userData?.isInspectorOverlay) return;
          if (obj.userData?.isPickable === false && !obj.userData?.partName) return;

          const pname = obj.userData?.partName || (obj.isMesh ? obj.name : null);
          if (pname) {
            addPart(pname, pname, obj, obj.userData?.cadLayer || 'surfaces', obj.isMesh, obj.userData?.cadWireColor);
          } else if (obj.name === 'WheelsBlockoutGroup' || obj.name === 'DeckFootprintGuide') {
            addPart(obj.name, obj.name === 'WheelsBlockoutGroup' ? 'Wheels Guide' : 'Deck Footprint', obj, 'guides', false, 0x58a6ff);
          }
        });
      }

      this.parts = nextParts;
      return this.getParts();
    }
  getLayers() {
    return Array.from(this.layers.values()).sort((a, b) => a.order - b.order);
  }

  getLayer(id) {
    return this.layers.get(id) || null;
  }

  getParts() {
    return Array.from(this.parts.values());
  }

  getPart(id) {
    return this.parts.get(id) || null;
  }

  setPartState(id, partial = {}, emit = true) {
    const part = this.parts.get(id);
    if (!part) return null;
    if (partial.visible !== undefined) part.visible = Boolean(partial.visible);
    if (partial.mode && ['solid', 'wireframe', 'edges', 'xray'].includes(partial.mode)) {
      part.mode = partial.mode;
    }
    if (partial.opacity !== undefined && Number.isFinite(Number(partial.opacity))) {
      part.opacity = Math.max(0, Math.min(1, Number(partial.opacity)));
    }
    if (part.object) {
      this._applyObjectAppearance(part.object, part);
    }
    if (emit) this._notify();
    return part;
  }

  setLayerState(id, partial = {}, emit = true) {
    const layer = this.layers.get(id);
    if (!layer) return null;
    if (partial.visible !== undefined) layer.visible = Boolean(partial.visible);
    if (partial.mode && ['solid', 'wireframe', 'edges', 'xray'].includes(partial.mode)) {
      layer.mode = partial.mode;
    }
    if (partial.opacity !== undefined && Number.isFinite(Number(partial.opacity))) {
      layer.opacity = Math.max(0, Math.min(1, Number(partial.opacity)));
    }
    // Sync matching parts cleanly to layer override
    for (const part of this.parts.values()) {
      if (part.layerId === id) {
        if (partial.visible !== undefined) part.visible = layer.visible;
        if (partial.mode !== undefined) part.mode = layer.mode;
        if (partial.opacity !== undefined) part.opacity = layer.opacity;
      }
    }
    this.applyLayer(id);
    if (emit) this._notify();
    return layer;
  }

  applyPreset(presetId) {
      const has = (id) => this.layers.has(id);
      if (presetId === 'wire-construction') {
        if (has('deck')) this.setLayerState('deck', { visible: true, mode: 'wireframe', opacity: 0.48 }, false);
        if (has('surfaces')) this.setLayerState('surfaces', { visible: true, mode: 'wireframe', opacity: 0.78 }, false);
        if (has('rear_truck')) this.setLayerState('rear_truck', { visible: true, mode: 'wireframe', opacity: 0.65 }, false);
        if (has('hardware')) this.setLayerState('hardware', { visible: true, mode: 'xray', opacity: 0.45 }, false);
        if (has('wheels')) this.setLayerState('wheels', { visible: true, mode: 'wireframe', opacity: 0.42 }, false);
        if (has('midline')) this.setLayerState('midline', { visible: true, opacity: 1.0 }, false);
        if (has('construction')) this.setLayerState('construction', { visible: true, opacity: 0.95 }, false);
        if (has('blueprint_4view')) this.setLayerState('blueprint_4view', { visible: true, opacity: 0.95 }, false);
        if (has('guides')) this.setLayerState('guides', { visible: true, opacity: 0.85 }, false);
        if (has('sketch')) this.setLayerState('sketch', { visible: true, opacity: 1.0 }, false);
      } else if (presetId === 'xray-midline') {
        if (has('deck')) this.setLayerState('deck', { visible: true, mode: 'xray', opacity: 0.25 }, false);
        if (has('surfaces')) this.setLayerState('surfaces', { visible: true, mode: 'xray', opacity: 0.30 }, false);
        if (has('rear_truck')) this.setLayerState('rear_truck', { visible: true, mode: 'xray', opacity: 0.25 }, false);
        if (has('hardware')) this.setLayerState('hardware', { visible: true, mode: 'xray', opacity: 0.35 }, false);
        if (has('wheels')) this.setLayerState('wheels', { visible: true, mode: 'xray', opacity: 0.22 }, false);
        if (has('midline')) this.setLayerState('midline', { visible: true, opacity: 1.0 }, false);
        if (has('blueprint_4view')) this.setLayerState('blueprint_4view', { visible: true, opacity: 0.98 }, false);
        if (has('sketch')) this.setLayerState('sketch', { visible: true, opacity: 1.0 }, false);
      } else if (presetId === 'edges-clean') {
        if (has('deck')) this.setLayerState('deck', { visible: true, mode: 'edges', opacity: 0.85 }, false);
        if (has('surfaces')) this.setLayerState('surfaces', { visible: true, mode: 'edges', opacity: 0.95 }, false);
        if (has('rear_truck')) this.setLayerState('rear_truck', { visible: true, mode: 'edges', opacity: 0.85 }, false);
        if (has('hardware')) this.setLayerState('hardware', { visible: true, mode: 'edges', opacity: 0.85 }, false);
        if (has('wheels')) this.setLayerState('wheels', { visible: true, mode: 'edges', opacity: 0.78 }, false);
      } else if (presetId === 'solid') {
        if (has('deck')) this.setLayerState('deck', { visible: true, mode: 'solid', opacity: 1.0 }, false);
        if (has('surfaces')) this.setLayerState('surfaces', { visible: true, mode: 'solid', opacity: 1.0 }, false);
        if (has('rear_truck')) this.setLayerState('rear_truck', { visible: true, mode: 'solid', opacity: 1.0 }, false);
        if (has('hardware')) this.setLayerState('hardware', { visible: true, mode: 'solid', opacity: 1.0 }, false);
        if (has('wheels')) this.setLayerState('wheels', { visible: true, mode: 'solid', opacity: 1.0 }, false);
      } else if (presetId === 'sketch-only') {
        for (const l of this.layers.values()) {
          this.setLayerState(l.id, { visible: l.id === 'sketch' || l.id === 'overlay' || l.id === 'blueprint_4view' }, false);
        }
      }
      this._notify();
      return presetId;
    }
  applyAll() {
    for (const id of this.layers.keys()) {
      this.applyLayer(id);
    }
    for (const part of this.parts.values()) {
      if (part.object) this._applyObjectAppearance(part.object, part);
    }
  }

  _collectObjectsForLayer(layer) {
    const out = [];
    const seen = new Set();
    const addRoot = (root) => {
      if (!root) return;
      root.traverse((obj) => {
        if (obj.userData?.isLayerOverlay || obj.userData?.isCompassPart || obj.userData?.isInspectorOverlay) return;
        const tag = obj.userData?.cadLayer;
        if (tag === layer.id || (layer.roots.has(obj) && !tag)) {
          if (!seen.has(obj)) {
            seen.add(obj);
            out.push(obj);
          }
        }
      });
    };

    if (layer.roots.size > 0) {
      layer.roots.forEach(addRoot);
    }
    if (this.scene) {
      this.scene.traverse((obj) => {
        if (obj.userData?.isLayerOverlay || obj.userData?.isCompassPart || obj.userData?.isInspectorOverlay) return;
        if (obj.userData?.cadLayer === layer.id && !seen.has(obj)) {
          seen.add(obj);
          out.push(obj);
        }
      });
    }
    return out;
  }

  _restoreObjectMaterial(obj) {
      if (obj?.userData) {
        delete obj.userData.isWireframePassThrough;
      }
      const saved = this._savedMat.get(obj);
      if (saved) {
        const cur = obj.material;
        obj.material = saved;
        this._savedMat.delete(obj);
        if (cur && cur !== saved) {
          if (Array.isArray(cur)) cur.forEach(m => m?.dispose?.());
          else cur.dispose?.();
        }
      }
      const edge = this._edgeOverlays.get(obj);
      if (edge) {
        if (edge.parent) edge.parent.remove(edge);
        if (!edge.userData?._sharedGeometry) edge.geometry?.dispose?.();
        edge.material?.dispose?.();
        this._edgeOverlays.delete(obj);
      }
    }
  _applyObjectAppearance(obj, state) {
      const THREE = this.THREE || globalThis.THREE;
      if (!obj || !THREE) return;

      const applyLeaf = (leaf) => {
        if (!leaf || leaf.userData?.isLayerOverlay || leaf.userData?.isCompassPart) return;
        if (state.id && !this.parts.has(state.id) && leaf.userData?.cadLayer && leaf.userData.cadLayer !== state.id) return;

        if (leaf.isLine || leaf.isLineSegments || leaf.isPoints) {
          leaf.visible = state.visible;
          if (leaf.material) {
            const mats = Array.isArray(leaf.material) ? leaf.material : [leaf.material];
            mats.forEach((m) => {
              if (!m) return;
              if (m.userData._clmBaseOp === undefined) m.userData._clmBaseOp = m.opacity !== undefined ? m.opacity : 1.0;
              m.opacity = m.userData._clmBaseOp * state.opacity;
              m.transparent = m.opacity < 0.99 || Boolean(m.userData._clmBaseTransp);
              m.needsUpdate = true;
            });
          }
          return;
        }

        if (!leaf.isMesh || !leaf.material) return;

        this._restoreObjectMaterial(leaf);
        leaf.visible = state.visible;
        if (!state.visible) return;

        const origMat = leaf.material;
        const mode = state.mode || 'solid';
        const op = state.opacity;

        if (mode === 'wireframe') {
          this._savedMat.set(leaf, origMat);
          leaf.userData.isWireframePassThrough = true;
          const wireCol = leaf.userData?.cadWireColor ?? state.wireColor ?? 0x00f2fe;

          if (leaf.userData?.cadQuadWireGeometry) {
            // Class-A CAD quad wireframe (pure U/V iso-lines with zero triangle diagonal clutter!)
            leaf.material = new THREE.MeshBasicMaterial({
              color: 0x0b1220,
              transparent: true,
              opacity: Math.min(0.14, op * 0.14),
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: 1,
              polygonOffsetUnits: 1
            });
            const quadMat = new THREE.LineBasicMaterial({
              color: wireCol,
              transparent: op < 0.99,
              opacity: Math.max(0.18, op)
            });
            const qLines = new THREE.LineSegments(leaf.userData.cadQuadWireGeometry, quadMat);
            qLines.userData.isLayerOverlay = true;
            qLines.userData.isPickable = false;
            qLines.userData._sharedGeometry = true;
            qLines.renderOrder = 6;
            leaf.add(qLines);
            this._edgeOverlays.set(leaf, qLines);
          } else {
            leaf.material = new THREE.MeshBasicMaterial({
              color: wireCol,
              wireframe: true,
              transparent: op < 0.99,
              opacity: Math.max(0.12, op * 0.85),
              depthWrite: false
            });
          }
        } else if (mode === 'edges') {
          this._savedMat.set(leaf, origMat);
          leaf.userData.isWireframePassThrough = true;
          leaf.material = new THREE.MeshBasicMaterial({
            colorWrite: false,
            depthWrite: false,
            transparent: true,
            opacity: 0.0
          });
          if (leaf.geometry) {
            const edgeGeo = new THREE.EdgesGeometry(leaf.geometry, 20);
            const wireCol = leaf.userData?.cadWireColor ?? state.wireColor ?? 0x00f2fe;
            const edgeMat = new THREE.LineBasicMaterial({
              color: wireCol,
              transparent: op < 0.99,
              opacity: Math.max(0.15, op)
            });
            const lines = new THREE.LineSegments(edgeGeo, edgeMat);
            lines.userData.isLayerOverlay = true;
            lines.userData.isPickable = false;
            lines.renderOrder = 6;
            leaf.add(lines);
            this._edgeOverlays.set(leaf, lines);
          }
        } else if (mode === 'xray' || op < 0.99) {
          this._savedMat.set(leaf, origMat);
          if (mode === 'xray') leaf.userData.isWireframePassThrough = true;
          const cloneMat = (m) => {
            if (!m || typeof m.clone !== 'function') return m;
            const c = m.clone();
            const baseOp = m.opacity !== undefined ? m.opacity : 1.0;
            const mult = mode === 'xray' ? Math.min(op, 0.38) : op;
            c.opacity = baseOp * mult;
            c.transparent = true;
            c.depthWrite = false;
            c.needsUpdate = true;
            return c;
          };
          leaf.material = Array.isArray(origMat) ? origMat.map(cloneMat) : cloneMat(origMat);
        }
      };

      if (obj.isMesh || obj.isLine || obj.isLineSegments || obj.isPoints) {
        applyLeaf(obj);
      } else if (typeof obj.traverse === 'function') {
        obj.traverse(applyLeaf);
      }
    }
  applyCadElementAppearance(el, layerDefaults = null) {
    if (!el || !el.threejsObject) return;
    const isVisible = el.visible !== false && (layerDefaults ? layerDefaults.visible : true);
    el.threejsObject.visible = isVisible;
    if (!isVisible) return;

    const op = (el.opacity !== undefined ? el.opacity : 1.0) * (layerDefaults ? layerDefaults.opacity : 1.0);
    const mode = el.displayMode || 'solid';
    el.threejsObject.traverse((child) => {
      if (!child.material) return;
      if (child.isMesh && (mode === 'wireframe' || mode === 'xray')) {
        if (!child.userData._cadOrigMat) child.userData._cadOrigMat = child.material;
        const orig = child.userData._cadOrigMat;
        const c = orig.clone();
        c.wireframe = mode === 'wireframe';
        c.opacity = mode === 'xray' ? op * 0.3 : op;
        c.transparent = c.opacity < 0.99 || mode === 'xray';
        c.needsUpdate = true;
        child.material = c;
      } else {
        if (child.userData._cadOrigMat) {
          child.material = child.userData._cadOrigMat;
          delete child.userData._cadOrigMat;
        }
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          if (!m) return;
          if (m.userData._clmBaseOp === undefined) m.userData._clmBaseOp = m.opacity !== undefined ? m.opacity : 1.0;
          m.opacity = m.userData._clmBaseOp * op;
          m.transparent = m.opacity < 0.99 || Boolean(m.userData._clmBaseTransp);
          m.needsUpdate = true;
        });
      }
    });
  }

  applyLayer(id) {
    const layer = this.layers.get(id);
    if (!layer) return;

    if (typeof layer.onApply === 'function') {
      layer.onApply(layer);
      return;
    }

    if (layer.kind === 'sketch' && this.accuDrawSlice?.adapter?.cadElements) {
      for (const el of this.accuDrawSlice.adapter.cadElements) {
        this.applyCadElementAppearance(el, layer);
      }
      return;
    }

    const objs = this._collectObjectsForLayer(layer);
    for (const obj of objs) {
      if (obj.userData?.cadLayer === layer.id && !obj.isMesh && !obj.isLine && !obj.isLineSegments) {
        obj.visible = layer.visible;
      }
      this._applyObjectAppearance(obj, layer);
    }
  }

  exportPartsState() {
    return this.getParts().map(p => ({
      id: p.id,
      label: p.label,
      layerId: p.layerId,
      visible: p.visible,
      mode: p.mode,
      opacity: Number(p.opacity.toFixed(2))
    }));
  }

  onChangeListener(fn) {
    if (typeof fn !== 'function') return () => {};
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _notify() {
    if (this.onChange) {
      try { this.onChange(this); } catch (e) {}
    }
    this._listeners.forEach((fn) => {
      try { fn(this); } catch (e) {}
    });
  }

  dispose() {
    if (this.scene) {
      this.scene.traverse((obj) => this._restoreObjectMaterial(obj));
    }
    this.layers.clear();
    this.parts.clear();
    this._listeners.clear();
  }
}

globalThis.CadLayerManager = CadLayerManager;
if (typeof window !== 'undefined') window.CadLayerManager = CadLayerManager;
if (typeof module !== 'undefined' && module.exports) module.exports = CadLayerManager;