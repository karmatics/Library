/**
 * OrthographicBlueprint3D — Reusable 4-View Orthographic SVG -> 3D Blueprint Layer Lego
 * -------------------------------------------------------------------------------------
 * Parses a calibrated 4-view orthographic SVG (with <metadata id="orthographic-calibration">
 * and <g data-view="front|top|back|side"> path groups) and projects all 4 views into
 * real-world Three.js 3D space (1 unit = 1 meter, MM = 0.001).
 *
 * Supports:
 *   • 'slice' mode (views projected onto centerline/baseplate planes through the model)
 *   • 'cage' mode  (views projected onto an offset engineering blueprint box around the model)
 *   • Per-view CadLayerManager part tagging (Blueprint_Front, Blueprint_Top, Blueprint_Back, Blueprint_Side)
 *   • Native TentativePointHandler snapping directly onto blueprint vertices/lines
 */
class OrthographicBlueprint3D {

  static samplePathPolylines(d, curveSteps = 6) {
    const polylines = [];
    let current = [];
    let cx = 0, cy = 0, sx = 0, sy = 0;
    let lastCtrlX = 0, lastCtrlY = 0, lastCmd = '';

    const tokens = String(d || '').match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g) || [];
    let cmd = '';
    let i = 0;
    const num = () => parseFloat(tokens[i++]) || 0;

    const flush = () => {
      if (current.length >= 2) polylines.push(current);
      current = [];
    };

    const push = (x, y) => {
      if (current.length > 0) {
        const prev = current[current.length - 1];
        if (Math.hypot(x - prev[0], y - prev[1]) < 0.35) return;
      }
      current.push([x, y]);
    };

    while (i < tokens.length) {
      if (/^[a-zA-Z]$/.test(tokens[i])) {
        cmd = tokens[i++];
        if (cmd === 'Z' || cmd === 'z') {
          push(sx, sy);
          cx = sx; cy = sy;
          flush();
          lastCmd = cmd;
          continue;
        }
      }
      if (cmd === 'M') {
        flush();
        cx = num(); cy = num();
        sx = cx; sy = cy;
        current.push([cx, cy]);
        lastCmd = 'M';
        cmd = 'L';
      } else if (cmd === 'm') {
        flush();
        cx += num(); cy += num();
        sx = cx; sy = cy;
        current.push([cx, cy]);
        lastCmd = 'm';
        cmd = 'l';
      } else if (cmd === 'L') {
        cx = num(); cy = num();
        push(cx, cy);
        lastCmd = 'L';
      } else if (cmd === 'l') {
        cx += num(); cy += num();
        push(cx, cy);
        lastCmd = 'l';
      } else if (cmd === 'H') {
        cx = num();
        push(cx, cy);
        lastCmd = 'H';
      } else if (cmd === 'h') {
        cx += num();
        push(cx, cy);
        lastCmd = 'h';
      } else if (cmd === 'V') {
        cy = num();
        push(cx, cy);
        lastCmd = 'V';
      } else if (cmd === 'v') {
        cy += num();
        push(cx, cy);
        lastCmd = 'v';
      } else if (cmd === 'C' || cmd === 'c') {
        const rel = cmd === 'c';
        const x1 = (rel ? cx : 0) + num(), y1 = (rel ? cy : 0) + num();
        const x2 = (rel ? cx : 0) + num(), y2 = (rel ? cy : 0) + num();
        const x = (rel ? cx : 0) + num(), y = (rel ? cy : 0) + num();
        for (let s = 1; s <= curveSteps; s++) {
          const t = s / curveSteps;
          const mt = 1 - t;
          push(
            mt * mt * mt * cx + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x,
            mt * mt * mt * cy + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y
          );
        }
        lastCtrlX = x2; lastCtrlY = y2;
        cx = x; cy = y;
        lastCmd = cmd;
      } else if (cmd === 'S' || cmd === 's') {
        const rel = cmd === 's';
        const hasPrev = /[CcSs]/.test(lastCmd);
        const x1 = hasPrev ? (2 * cx - lastCtrlX) : cx;
        const y1 = hasPrev ? (2 * cy - lastCtrlY) : cy;
        const x2 = (rel ? cx : 0) + num(), y2 = (rel ? cy : 0) + num();
        const x = (rel ? cx : 0) + num(), y = (rel ? cy : 0) + num();
        for (let s = 1; s <= curveSteps; s++) {
          const t = s / curveSteps;
          const mt = 1 - t;
          push(
            mt * mt * mt * cx + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x,
            mt * mt * mt * cy + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y
          );
        }
        lastCtrlX = x2; lastCtrlY = y2;
        cx = x; cy = y;
        lastCmd = cmd;
      } else if (cmd === 'Q' || cmd === 'q') {
        const rel = cmd === 'q';
        const x1 = (rel ? cx : 0) + num(), y1 = (rel ? cy : 0) + num();
        const x = (rel ? cx : 0) + num(), y = (rel ? cy : 0) + num();
        for (let s = 1; s <= curveSteps; s++) {
          const t = s / curveSteps;
          const mt = 1 - t;
          push(
            mt * mt * cx + 2 * mt * t * x1 + t * t * x,
            mt * mt * cy + 2 * mt * t * y1 + t * t * y
          );
        }
        lastCtrlX = x1; lastCtrlY = y1;
        cx = x; cy = y;
        lastCmd = cmd;
      } else if (cmd === 'T' || cmd === 't') {
        const rel = cmd === 't';
        const hasPrev = /[QqTt]/.test(lastCmd);
        const x1 = hasPrev ? (2 * cx - lastCtrlX) : cx;
        const y1 = hasPrev ? (2 * cy - lastCtrlY) : cy;
        const x = (rel ? cx : 0) + num(), y = (rel ? cy : 0) + num();
        for (let s = 1; s <= curveSteps; s++) {
          const t = s / curveSteps;
          const mt = 1 - t;
          push(
            mt * mt * cx + 2 * mt * t * x1 + t * t * x,
            mt * mt * cy + 2 * mt * t * y1 + t * t * y
          );
        }
        lastCtrlX = x1; lastCtrlY = y1;
        cx = x; cy = y;
        lastCmd = cmd;
      } else if (cmd === 'A' || cmd === 'a') {
        const rel = cmd === 'a';
        num(); num(); num(); num(); num();
        cx = (rel ? cx : 0) + num();
        cy = (rel ? cy : 0) + num();
        push(cx, cy);
        lastCmd = cmd;
      } else {
        i++;
      }
    }
    flush();
    return polylines;
  }

  static parseSvgText(svgText) {
      const parser = typeof DOMParser !== 'undefined' ? new DOMParser() : null;
      if (!parser) throw new Error('[OrthographicBlueprint3D] DOMParser unavailable.');

      const doc = parser.parseFromString(svgText, 'image/svg+xml');
      let calibration = null;
      const metaEl = doc.querySelector('metadata#orthographic-calibration') || doc.querySelector('metadata');
      if (metaEl && metaEl.textContent) {
        try { calibration = JSON.parse(metaEl.textContent.trim()); } catch (e) {}
      }

      const viewPolylines = { front: [], top: [], back: [], side: [] };
      const viewPaths = { front: [], top: [], back: [], side: [] };
      const viewColors = {};

      ['front', 'top', 'back', 'side'].forEach((viewName) => {
        const grp = doc.querySelector(`g[data-view="${viewName}"], g#view-${viewName}`);
        if (!grp) return;
        const grpFill = grp.getAttribute('fill');
        const grpStroke = grp.getAttribute('stroke');
        if (grpFill && grpFill !== 'none') viewColors[viewName] = grpFill;
        else if (grpStroke && grpStroke !== 'none') viewColors[viewName] = grpStroke;

        const paths = grp.querySelectorAll('path');
        paths.forEach((pEl) => {
          const d = pEl.getAttribute('d');
          if (!d) return;
          viewPaths[viewName].push({
            d,
            fill: pEl.getAttribute('fill') ?? grpFill ?? null,
            stroke: pEl.getAttribute('stroke') ?? grpStroke ?? null,
            strokeWidth: parseFloat(pEl.getAttribute('stroke-width') || grp.getAttribute('stroke-width') || '1') || 1
          });
          const polys = this.samplePathPolylines(d, 5);
          for (const poly of polys) viewPolylines[viewName].push(poly);
        });
      });

      return { calibration, viewPolylines, viewPaths, viewColors };
    }

  static build3DGroup(THREE, parsedOrSvgText, opts = {}) {
      const parsed = typeof parsedOrSvgText === 'string'
        ? this.parseSvgText(parsedOrSvgText)
        : parsedOrSvgText;
      if (!parsed || !parsed.viewPolylines) return null;

      const cal = opts.calibration || parsed.calibration || {};
      const pxPerMM = cal.pxPerMM || 5.7705;
      const MM = 0.001;
      const toM = MM / pxPerMM;

      const mode = opts.projectionMode || 'cage'; // 'cage' (expanded outside!) | 'slice' (centerline)
      const spreadMM = opts.spreadMM !== undefined ? Math.max(0, Number(opts.spreadMM)) : (mode === 'cage' ? 75 : 0);
      const spreadM = spreadMM * MM;
      const flipped = opts.flippedForPhoto !== undefined ? Boolean(opts.flippedForPhoto) : true;
      const totalHeightMM = opts.totalHeightMM || 75.0;
      const truckOffsetZ_MM = opts.truckOffsetZ_MM || 0;
      const normalizeBackHeight = opts.normalizeBackHeight !== false;
      const showFill = opts.showFill !== false;
      const fillAlpha = opts.fillAlpha !== undefined ? Number(opts.fillAlpha) : 0.88;

      const vCal = cal.views || {
        front: { cx: 880, yBase: 99, yAxle: 347.5 },
        top:   { cx: 880, cyBase: 902.5, yAxle: 830.5 },
        back:  { cx: 880, yBase: 1656.3, yAxle: 1347.5 },
        side:  { xBase: 2095, cyBase: 899.4, xAxle: 1829, yAxle: 830.5 }
      };

      const sideAxleH_px = Math.abs((vCal.side?.xBase ?? 2095) - (vCal.side?.xAxle ?? 1829));
      const frontAxleH_px = Math.abs((vCal.front?.yAxle ?? 347.5) - (vCal.front?.yBase ?? 99));
      const backAxleH_px = Math.abs((vCal.back?.yBase ?? 1656.3) - (vCal.back?.yAxle ?? 1347.5));
      const refAxleH_px = sideAxleH_px > 10 ? sideAxleH_px : frontAxleH_px;
      const frontYScale = (normalizeBackHeight && frontAxleH_px > 10) ? (refAxleH_px / frontAxleH_px) : 1.0;
      const backYScale = (normalizeBackHeight && backAxleH_px > 10) ? (refAxleH_px / backAxleH_px) : 1.0;

      const axleZ_M = ((vCal.top?.cyBase ?? 902.5) - (vCal.top?.yAxle ?? 830.5)) * toM;
      const axleY_M = refAxleH_px * toM;

      // Top View SVG sits ABOVE the upside-down truck (+Y) so you can sight straight down through it!
      const planes = mode === 'slice' && spreadMM < 1
        ? { frontZ: axleZ_M, backZ: -0.021, topY: 0.0, sideX: 0.0 }
        : {
            frontZ: 0.052 + spreadM,
            backZ: -(0.052 + spreadM),
            topY: 0.078 + spreadM * 0.85,
            sideX: 0.118 + spreadM * 0.85
          };

      const colors = {
        front: opts.frontColor ?? 0x00f2fe,
        top:   opts.topColor   ?? 0x34d399,
        back:  opts.backColor  ?? 0xfacc15,
        side:  opts.sideColor  ?? 0xf472b6
      };
      const hexCss = (hexInt) => '#' + Number(hexInt).toString(16).padStart(6, '0');

      const root = new THREE.Group();
      root.name = 'OrthographicBlueprint4ViewRoot';
      root.userData.cadLayer = 'blueprint_4view';

      const asm = new THREE.Group();
      asm.name = 'OrthographicBlueprint4ViewAsm';
      root.add(asm);

      const makeViewFillQuad = (viewName, label, polys, mapPt) => {
        if (!showFill || typeof document === 'undefined' || typeof Path2D === 'undefined') return null;
        const paths = parsed.viewPaths?.[viewName];
        if (!Array.isArray(paths) || paths.length === 0 || !polys.length) return null;

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const poly of polys) {
          for (const [sx, sy] of poly) {
            if (sx < minX) minX = sx;
            if (sy < minY) minY = sy;
            if (sx > maxX) maxX = sx;
            if (sy > maxY) maxY = sy;
          }
        }
        if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;

        const pad = 6;
        minX -= pad; minY -= pad; maxX += pad; maxY += pad;
        const spanX = maxX - minX;
        const spanY = maxY - minY;
        const maxDim = 1536;
        const scale = Math.min(1.5, maxDim / Math.max(spanX, spanY));
        const cw = Math.max(16, Math.ceil(spanX * scale));
        const ch = Math.max(16, Math.ceil(spanY * scale));

        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, cw, ch);
        ctx.save();
        ctx.scale(cw / spanX, ch / spanY);
        ctx.translate(-minX, -minY);

        const fallbackCss = parsed.viewColors?.[viewName] || hexCss(colors[viewName]);
        for (const item of paths) {
          const p2d = new Path2D(item.d);
          if (item.fill !== 'none') {
            ctx.globalAlpha = fillAlpha;
            ctx.fillStyle = (item.fill && item.fill !== 'currentColor') ? item.fill : fallbackCss;
            ctx.fill(p2d, 'evenodd');
          }
          if (item.stroke && item.stroke !== 'none') {
            ctx.globalAlpha = Math.min(1, fillAlpha + 0.1);
            ctx.strokeStyle = item.stroke === 'currentColor' ? fallbackCss : item.stroke;
            ctx.lineWidth = Math.max(1.2, item.strokeWidth || 1.2);
            ctx.stroke(p2d);
          }
        }
        ctx.restore();

        const tex = new THREE.CanvasTexture(canvas);
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;

        const p0 = mapPt(minX, minY); // canvas top-left     -> UV (0, 1)
        const p1 = mapPt(maxX, minY); // canvas top-right    -> UV (1, 1)
        const p2 = mapPt(maxX, maxY); // canvas bottom-right -> UV (1, 0)
        const p3 = mapPt(minX, maxY); // canvas bottom-left  -> UV (0, 0)

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute([
          p0[0], p0[1], p0[2],
          p1[0], p1[1], p1[2],
          p2[0], p2[1], p2[2],
          p3[0], p3[1], p3[2]
        ], 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute([
          0, 1,
          1, 1,
          1, 0,
          0, 0
        ], 2));
        geo.setIndex([0, 1, 2, 0, 2, 3]);
        geo.computeVertexNormals();

        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: opts.opacity !== undefined ? opts.opacity : 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
          alphaTest: 0.01
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = `${label}_Fill`;
        mesh.userData.cadLayer = 'blueprint_4view';
        mesh.userData.blueprintView = viewName;
        mesh.userData.isPickable = false;
        mesh.raycast = () => {};
        mesh.renderOrder = 2;
        asm.add(mesh);
        return mesh;
      };

      const makeViewSegments = (viewName, label, mapPt) => {
        const polys = parsed.viewPolylines[viewName] || [];
        const positions = [];
        for (const poly of polys) {
          for (let k = 0; k < poly.length - 1; k++) {
            const a = mapPt(poly[k][0], poly[k][1]);
            const b = mapPt(poly[k + 1][0], poly[k + 1][1]);
            positions.push(a[0], a[1], a[2], b[0], b[1], b[2]);
          }
        }
        if (positions.length === 0) return null;

        // Translucent ~50% filled SVG decal aligned 1:1 with the vector lines
        makeViewFillQuad(viewName, label, polys, mapPt);

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        const mat = new THREE.LineBasicMaterial({
          color: colors[viewName],
          transparent: true,
          opacity: opts.opacity !== undefined ? opts.opacity : 0.55
        });
        const segs = new THREE.LineSegments(geo, mat);
        segs.name = label;
        segs.userData.partName = label;
        segs.userData.cadLayer = 'blueprint_4view';
        segs.userData.cadWireColor = colors[viewName];
        segs.userData.blueprintView = viewName;
        segs.userData.isPickable = true;
        asm.add(segs);
        return segs;
      };

      // Front View (+Z): +sx -> +X, +sy -> +Y
      makeViewSegments('front', 'Blueprint_Front', (sx, sy) => [
        (sx - vCal.front.cx) * toM,
        (sy - vCal.front.yBase) * toM * frontYScale,
        planes.frontZ
      ]);

      // Top View (ABOVE truck at +topY): +sx -> +X, -sy -> +Z
      makeViewSegments('top', 'Blueprint_Top', (sx, sy) => [
        (sx - vCal.top.cx) * toM,
        planes.topY,
        -(sy - vCal.top.cyBase) * toM
      ]);

      // Back View (-Z): +sx -> +X, -sy -> +Y
      makeViewSegments('back', 'Blueprint_Back', (sx, sy) => [
        (sx - vCal.back.cx) * toM,
        -(sy - vCal.back.yBase) * toM * backYScale,
        planes.backZ
      ]);

      // Side View (+X): -sx -> +Y, -sy -> +Z
      makeViewSegments('side', 'Blueprint_Side', (sx, sy) => [
        planes.sideX,
        -(sx - vCal.side.xBase) * toM,
        -(sy - vCal.side.cyBase) * toM
      ]);

      // Projection rails linking truck center & axle to all 4 expanded planes (including Top View above!)
      if (spreadMM >= 1 || mode === 'cage') {
        const rayPts = [
          // Axle Z ray (Back <-> Front)
          [0, axleY_M, planes.backZ], [0, axleY_M, planes.frontZ],
          // Baseplate centerline Z ray (Back <-> Front at Y=0)
          [0, 0, planes.backZ], [0, 0, planes.frontZ],
          // Axle X ray (Truck Axle -> Side plane)
          [0, axleY_M, axleZ_M], [planes.sideX, axleY_M, axleZ_M],
          // Vertical Y ray (Baseplate Y=0 -> Top plane above)
          [0, 0, 0], [0, planes.topY, 0],
          // Subtle base footprint border at Y=0
          [-planes.sideX, 0, planes.backZ], [planes.sideX, 0, planes.backZ],
          [planes.sideX, 0, planes.backZ],  [planes.sideX, 0, planes.frontZ],
          [planes.sideX, 0, planes.frontZ], [-planes.sideX, 0, planes.frontZ],
          [-planes.sideX, 0, planes.frontZ],[-planes.sideX, 0, planes.backZ]
        ];
        const fGeo = new THREE.BufferGeometry().setFromPoints(rayPts.map(p => new THREE.Vector3(...p)));
        const fMat = new THREE.LineBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.36 });
        const fLines = new THREE.LineSegments(fGeo, fMat);
        fLines.name = 'Blueprint_ProjectionRails';
        fLines.userData.cadLayer = 'blueprint_4view';
        fLines.userData.isPickable = false;
        asm.add(fLines);
      }

      asm.position.z = truckOffsetZ_MM * MM;

      if (!flipped) {
        const wrap = new THREE.Group();
        wrap.name = 'OrthographicBlueprint4ViewUpright';
        wrap.rotation.z = Math.PI;
        wrap.position.y = totalHeightMM * MM;
        root.remove(asm);
        wrap.add(asm);
        root.add(wrap);
      }

      return { group: root, parsed, calibration: cal, planes };
    }
  static async loadFromUrl(THREE, url, opts = {}) {
    const cleanUrl = url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now();
    const res = await fetch(cleanUrl);
    if (!res.ok) throw new Error(`[OrthographicBlueprint3D] HTTP ${res.status} loading ${url}`);
    const svgText = await res.text();
    const parsed = this.parseSvgText(svgText);
    const built = this.build3DGroup(THREE, parsed, opts);
    return { ...built, svgText };
  }
}

globalThis.OrthographicBlueprint3D = OrthographicBlueprint3D;
if (typeof window !== 'undefined') window.OrthographicBlueprint3D = OrthographicBlueprint3D;
if (typeof module !== 'undefined' && module.exports) module.exports = OrthographicBlueprint3D;