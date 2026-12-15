/**
 * MeshCrossSection — Reusable Lego Plane Slicer -> Native AccuDraw PathElements
 * ------------------------------------------------------------------------------
 * Slices any 3D mesh hierarchy against an arbitrary plane (default: X = 0 midline)
 * by computing exact triangle-plane intersections, chaining segments into clean
 * ordered polylines, simplifying near-collinear points, offsetting cleanly away
 * from the model (e.g. +6 inches = 152.4 mm along centerline), and spawning real
 * AccuDraw PathElements so every vertex/midpoint is natively snappable & exportable.
 */
class MeshCrossSection {
  static sliceMeshesByPlane(THREE, rootObj, opts = {}) {
    if (!THREE || !rootObj) return [];
    rootObj.updateMatrixWorld(true);

    const normal = (opts.planeNormal ? new THREE.Vector3(...opts.planeNormal) : new THREE.Vector3(1, 0, 0)).normalize();
    const planePoint = opts.planePoint ? new THREE.Vector3(...opts.planePoint) : new THREE.Vector3(0, 0, 0);
    const planeDist = normal.dot(planePoint);
    const includeLayers = Array.isArray(opts.includeLayers) ? new Set(opts.includeLayers) : null;
    const minSegLen = opts.minSegmentLen !== undefined ? opts.minSegmentLen : 0.00005;

    const rawGroups = new Map();
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();

    const edgeCross = (p1, d1, p2, d2) => {
      const denom = d1 - d2;
      const t = Math.abs(denom) > 1e-9 ? d1 / denom : 0.5;
      return [
        p1.x + (p2.x - p1.x) * t,
        p1.y + (p2.y - p1.y) * t,
        p1.z + (p2.z - p1.z) * t
      ];
    };

    rootObj.traverse((obj) => {
      if (!obj.isMesh || !obj.visible || !obj.geometry) return;
      if (obj.userData?.isPickable === false || obj.userData?.isCompassPart || obj.userData?.isLayerOverlay || obj.userData?.isInspectorOverlay) {
        return;
      }
      const layer = obj.userData?.cadLayer || 'surfaces';
      if (includeLayers && !includeLayers.has(layer)) return;

      const geo = obj.geometry;
      const pos = geo.attributes?.position;
      if (!pos || pos.count < 3) return;
      const idx = geo.index;

      if (!rawGroups.has(layer)) {
        rawGroups.set(layer, {
          layer,
          color: layer === 'hardware' ? '#ff5e7e' : '#00ffaa',
          segments: []
        });
      }
      const bucket = rawGroups.get(layer);

      const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
      for (let t = 0; t < triCount; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

        vA.fromBufferAttribute(pos, i0).applyMatrix4(obj.matrixWorld);
        vB.fromBufferAttribute(pos, i1).applyMatrix4(obj.matrixWorld);
        vC.fromBufferAttribute(pos, i2).applyMatrix4(obj.matrixWorld);

        const dA = normal.dot(vA) - planeDist;
        const dB = normal.dot(vB) - planeDist;
        const dC = normal.dot(vC) - planeDist;

        const minD = Math.min(dA, dB, dC);
        const maxD = Math.max(dA, dB, dC);
        if (minD > 1e-7 || maxD < -1e-7) continue;

        const pts = [];
        if ((dA >= 0 && dB < 0) || (dA < 0 && dB >= 0)) pts.push(edgeCross(vA, dA, vB, dB));
        if ((dB >= 0 && dC < 0) || (dB < 0 && dC >= 0)) pts.push(edgeCross(vB, dB, vC, dC));
        if ((dC >= 0 && dA < 0) || (dC < 0 && dA >= 0)) pts.push(edgeCross(vC, dC, vA, dA));

        if (pts.length >= 2) {
          const p0 = pts[0];
          const p1 = pts[1];
          const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
          if (len >= minSegLen) {
            bucket.segments.push([p0, p1]);
          }
        }
      }
    });

    const outPolylines = [];
    const offset = Array.isArray(opts.offset) ? opts.offset : [0, 0, 0];
    const simplifyTol = opts.simplifyTolerance !== undefined ? opts.simplifyTolerance : 0.00004;

    for (const bucket of rawGroups.values()) {
      const chains = this.chainSegments(bucket.segments, 0.00006);
      for (const ch of chains) {
        const simplified = simplifyTol > 0 ? this.simplifyPolyline(ch.points, simplifyTol) : ch.points;
        if (simplified.length < 2) continue;
        const shifted = simplified.map(p => [p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]]);
        outPolylines.push({
          layer: bucket.layer,
          color: opts.color || bucket.color,
          closed: ch.closed,
          points: shifted
        });
      }
    }

    return outPolylines;
  }

  static chainSegments(segments, snapTol = 0.00006) {
    if (!segments || segments.length === 0) return [];
    const inv = 1 / Math.max(1e-6, snapTol * 0.5);
    const keyOf = (p) => `${Math.round(p[0] * inv)}_${Math.round(p[1] * inv)}_${Math.round(p[2] * inv)}`;
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

    const adj = new Map();
    const used = new Uint8Array(segments.length);

    segments.forEach(([a, b], idx) => {
      const ka = keyOf(a);
      const kb = keyOf(b);
      if (!adj.has(ka)) adj.set(ka, []);
      if (!adj.has(kb)) adj.set(kb, []);
      adj.get(ka).push({ idx, pt: a, other: b });
      adj.get(kb).push({ idx, pt: b, other: a });
    });

    const chains = [];
    for (let i = 0; i < segments.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const chain = [segments[i][0].slice(), segments[i][1].slice()];

      let growing = true;
      while (growing) {
        growing = false;
        const tail = chain[chain.length - 1];
        const list = adj.get(keyOf(tail)) || [];
        for (const edge of list) {
          if (used[edge.idx]) continue;
          if (dist(tail, edge.pt) <= snapTol * 2.5) {
            used[edge.idx] = 1;
            chain.push(edge.other.slice());
            growing = true;
            break;
          }
        }
      }

      growing = true;
      while (growing) {
        growing = false;
        const head = chain[0];
        const list = adj.get(keyOf(head)) || [];
        for (const edge of list) {
          if (used[edge.idx]) continue;
          if (dist(head, edge.pt) <= snapTol * 2.5) {
            used[edge.idx] = 1;
            chain.unshift(edge.other.slice());
            growing = true;
            break;
          }
        }
      }

      let closed = false;
      if (chain.length >= 3 && dist(chain[0], chain[chain.length - 1]) <= snapTol * 2.5) {
        chain.pop();
        closed = true;
      }

      if (chain.length >= 2) {
        chains.push({ points: chain, closed });
      }
    }

    return chains;
  }

  static simplifyPolyline(points, tol = 0.00004) {
    if (!points || points.length <= 2) return points;
    const out = [points[0]];
    const pointLineDist = (p, a, b) => {
      const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
      const lenSq = abx * abx + aby * aby + abz * abz;
      if (lenSq < 1e-12) return Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / lenSq));
      const px = a[0] + abx * t, py = a[1] + aby * t, pz = a[2] + abz * t;
      return Math.hypot(p[0] - px, p[1] - py, p[2] - pz);
    };

    let anchor = points[0];
    for (let i = 1; i < points.length - 1; i++) {
      const d = pointLineDist(points[i], anchor, points[i + 1]);
      if (d > tol) {
        out.push(points[i]);
        anchor = points[i];
      }
    }
    out.push(points[points.length - 1]);
    return out;
  }

  static async spawnSliceIntoAccuDraw(accuDrawSlice, rootObj, opts = {}) {
    const adapter = accuDrawSlice?.adapter || accuDrawSlice;
    const THREE = globalThis.THREE;
    if (!adapter || !THREE || !rootObj) return { count: 0, elements: [] };

    if (accuDrawSlice && typeof accuDrawSlice.loadTool === 'function') {
      await accuDrawSlice.loadTool('path', false);
    } else if (typeof globalThis.CadModules !== 'undefined') {
      await globalThis.CadModules.loadToolSlice('path');
    }

    const polylines = this.sliceMeshesByPlane(THREE, rootObj, opts);
    const created = [];
    const lw = opts.lineWidth || adapter.lineWidth || 3;

    polylines.forEach((pl, idx) => {
      const pts = pl.closed && pl.points.length >= 2
        ? [...pl.points, pl.points[0].slice()]
        : pl.points;

      const el = new globalThis.PathElement();
      el.color = pl.color || '#00ffaa';
      el.lineWidth = lw;
      el.closed = false;
      el.isCrossSection = true;
      el.author = opts.author || 'user';
      el.name = opts.namePrefix
        ? `${opts.namePrefix} ${idx + 1}`
        : `X-Section (${pl.layer}) #${idx + 1}`;
      el.visible = true;
      el.vertices = pts.map(p => ({ point: p.slice(), radius: 0, bulge: 0 }));
      el.points = pts.map(p => p.slice());
      el.updateDimensions();
      adapter.cadElements.push(el);
      globalThis.ElementOperations.rebuildPermanentVisual(adapter, el);
      if (el.threejsObject) {
        el.threejsObject.userData.cadLayer = opts.targetLayer || 'sketch';
      }
      created.push(el);
    });

    return { count: created.length, elements: created, polylines };
  }
}

globalThis.MeshCrossSection = MeshCrossSection;
if (typeof window !== 'undefined') window.MeshCrossSection = MeshCrossSection;
if (typeof module !== 'undefined' && module.exports) module.exports = MeshCrossSection;