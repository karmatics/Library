/**
 * CadSketchBridge — Universal Lego Sketch-to-LLM JSON, Overlay & 4-View Capture
 * -----------------------------------------------------------------------------
 * Reusable across accuCad, Skateboard, Workshop, and any ThreeJSLoader + CadModules app.
 * Exports all drawn AccuDraw CAD primitives (Path, Curve, Capsule, Arc, Circle, Rectangle)
 * plus scene landmarks & camera metadata into clean JSON in the app's canonical coordinate frame,
 * and imports LLM-generated JSON either as a comparison overlay or live editable CAD geometry.
 */
class CadSketchBridge {
  static resolveUnitConfig(units) {
    if (units && typeof units === 'object' && typeof units.scale === 'number') {
      return {
        label: units.label || 'm',
        scale: units.scale,
        decimals: typeof units.decimals === 'number' ? units.decimals : (units.scale <= 0.002 ? 2 : 3)
      };
    }
    const u = String(units || 'm').toLowerCase();
    if (u === 'mm' || u === 'millimeters') return { label: 'mm', scale: 0.001, decimals: 2 };
    if (u === 'cm' || u === 'centimeters') return { label: 'cm', scale: 0.01, decimals: 2 };
    if (u === 'in' || u === 'inch' || u === 'inches') return { label: 'in', scale: 0.0254, decimals: 3 };
    return { label: 'm', scale: 1.0, decimals: 4 };
  }

  static _round(n, dec = 2) {
    const f = Math.pow(10, dec);
    return Math.round((Number(n) || 0) * f) / f;
  }

  static _sampleCurveWorld(el, samplesPerSpan = 10) {
    const THREE = globalThis.THREE;
    if (!el || !Array.isArray(el.vertices) || el.vertices.length < 2 || !THREE) {
      return (el?.points || []).map(p => [...p]);
    }
    if (typeof globalThis.UpdateControlPoints !== 'undefined') {
      globalThis.UpdateControlPoints.run(el.vertices, 8);
    }
    const out = [];
    for (let i = 0; i < el.vertices.length - 1; i++) {
      const v0 = el.vertices[i];
      const v1 = el.vertices[i + 1];
      const p0 = new THREE.Vector3(v0.point[0], v0.point[1], v0.point[2] || 0);
      const cp1 = v0.controlPoints?.[1] || v0.point;
      const cp2 = v1.controlPoints?.[0] || v1.point;
      const p1 = new THREE.Vector3(cp1[0], cp1[1], cp1[2] || 0);
      const p2 = new THREE.Vector3(cp2[0], cp2[1], cp2[2] || 0);
      const p3 = new THREE.Vector3(v1.point[0], v1.point[1], v1.point[2] || 0);
      const bez = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
      const pts = bez.getPoints(samplesPerSpan);
      pts.forEach((pt, idx) => {
        if (i > 0 && idx === 0) return;
        out.push([pt.x, pt.y, pt.z]);
      });
    }
    return out;
  }

  static collectSceneLandmarks(scene, toLocal) {
    const out = [];
    if (!scene) return out;
    const seen = new Set();
    scene.traverse((obj) => {
      if (!obj || !obj.visible) return;
      const fn = obj.userData?.getSnapPoints;
      if (typeof fn !== 'function') return;
      try {
        const list = fn();
        if (!Array.isArray(list)) return;
        for (const item of list) {
          if (!item || !Array.isArray(item.point)) continue;
          const pt = toLocal(item.point);
          const key = `${item.label || ''}:${pt.join(',')}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({
            label: item.label || 'Landmark',
            kind: item.kind || 'landmark',
            point: pt
          });
        }
      } catch (e) {}
    });
    return out;
  }

  static exportPayload(controllerOrSlice, options = {}) {
      const adapter = controllerOrSlice?.adapter || controllerOrSlice;
      const uCfg = this.resolveUnitConfig(options.units || adapter?.accuDrawLogic?.unitLabel || 'm');
      const dec = uCfg.decimals;

      const toLocal = typeof options.worldToLocal === 'function'
        ? options.worldToLocal
        : (pt) => [
            this._round((pt[0] || 0) / uCfg.scale, dec),
            this._round((pt[1] || 0) / uCfg.scale, dec),
            this._round((pt[2] || 0) / uCfg.scale, dec)
          ];

      const scaleLen = (val) => this._round((Number(val) || 0) / uCfg.scale, dec);

      const rawElements = (adapter?.cadElements || []).filter(el => el && !el.isTemporary && el.type !== 'object3d');
      const suffix = uCfg.label === 'mm' ? 'MM' : '';

      const labeledPoints = {};
      const elements = rawElements.map((el, idx) => {
        const base = {
          id: el.id || `el_${idx + 1}`,
          type: el.type,
          name: el.name || undefined,
          author: el.author || 'user',
          visible: el.visible !== false,
          displayMode: el.displayMode || 'solid',
          color: el.color
        };

        if (el.type === 'point') {
          const pt = toLocal(el.point);
          if (el.label) labeledPoints[el.label] = pt;
          return {
            ...base,
            label: el.label || `P${idx + 1}`,
            point: pt,
            ...(suffix ? { pointMM: pt } : {})
          };
        }

        if (el.type === 'path') {
          const verts = (el.vertices || []).map(v => ({
            point: toLocal(v.point),
            radius: scaleLen(v.radius || 0),
            ...(uCfg.label === 'mm' ? { radiusMM: scaleLen(v.radius || 0) } : {}),
            bulge: typeof v.bulge === 'number' ? this._round(v.bulge, 4) : 0
          }));
          const entry = {
            ...base,
            closed: Boolean(el.closed),
            isCrossSection: Boolean(el.isCrossSection),
            vertices: verts
          };
          if (suffix) entry.verticesMM = verts;
          return entry;
        }

        if (el.type === 'curve') {
          const pts = (el.points || []).map(p => toLocal(p));
          const sampled = this._sampleCurveWorld(el, 8).map(p => toLocal(p));
          const bezVerts = Array.isArray(el.vertices) ? el.vertices.map(v => ({
            point: toLocal(v.point),
            cpIn: v.controlPoints?.[0] ? toLocal(v.controlPoints[0]) : toLocal(v.point),
            cpOut: v.controlPoints?.[1] ? toLocal(v.controlPoints[1]) : toLocal(v.point),
            curvature: this._round(v.curvature ?? 1, 3),
            balance: this._round(v.balance ?? 1, 3)
          })) : undefined;
          const entry = {
            ...base,
            points: pts,
            sampledPoints: sampled,
            ...(bezVerts ? { bezierVertices: bezVerts } : {})
          };
          if (suffix) {
            entry.pointsMM = pts;
            entry.sampledPointsMM = sampled;
          }
          return entry;
        }

        if (el.type === 'capsule') {
          const start = toLocal(el.start);
          const end = toLocal(el.end);
          const radius = scaleLen(el.radius || 0);
          const length = this._round(Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]), dec);
          const entry = { ...base, start, end, radius, length };
          if (suffix) {
            entry.startMM = start;
            entry.endMM = end;
            entry.radiusMM = radius;
            entry.lengthMM = length;
          }
          return entry;
        }

        if (el.type === 'arc') {
          const start = toLocal(el.startPt);
          const center = toLocal(el.center);
          const end = toLocal(el.endPt);
          const radius = this._round(Math.hypot(end[0] - center[0], end[1] - center[1], end[2] - center[2]), dec);
          const entry = { ...base, start, center, end, radius };
          if (suffix) {
            entry.startMM = start;
            entry.centerMM = center;
            entry.endMM = end;
            entry.radiusMM = radius;
          }
          return entry;
        }

        if (el.type === 'circle') {
          const center = toLocal(el.points[0]);
          const edge = toLocal(el.points[1] || el.points[0]);
          const radius = this._round(Math.hypot(edge[0] - center[0], edge[1] - center[1], edge[2] - center[2]), dec);
          const entry = { ...base, center, edge, radius };
          if (suffix) {
            entry.centerMM = center;
            entry.edgeMM = edge;
            entry.radiusMM = radius;
          }
          return entry;
        }

        if (el.type === 'rectangle') {
          const start = toLocal(el.start);
          const end = toLocal(el.end);
          const entry = {
            ...base,
            start,
            end,
            size: el.size ? el.size.map(s => scaleLen(s)) : undefined,
            center: el.center ? toLocal(el.center) : undefined,
            rotationMatrix: el.rotationMatrix
          };
          if (suffix) {
            entry.startMM = start;
            entry.endMM = end;
          }
          return entry;
        }

        return {
          ...base,
          points: (el.points || []).map(p => toLocal(p)),
          ...(suffix ? { pointsMM: (el.points || []).map(p => toLocal(p)) } : {})
        };
      });

      const cam = adapter?.view?.camera;
      const target = adapter?.view?.target;
      const cameraInfo = cam ? {
        position: toLocal([cam.position.x, cam.position.y, cam.position.z]),
        target: target ? toLocal([target.x, target.y, target.z]) : [0, 0, 0],
        fov: this._round(cam.fov || 50, 1)
      } : null;

      const landmarks = options.includeLandmarks !== false
        ? this.collectSceneLandmarks(adapter?.view?.scene, toLocal)
        : [];

      const modelParts = options.layerManager?.exportPartsState
        ? options.layerManager.exportPartsState()
        : undefined;

      return {
        format: options.format || 'luno-cad-sketch-v3',
        units: uCfg.label,
        coordinateFrame: options.coordinateFrame || `World (${uCfg.label})`,
        ...(options.meta || {}),
        camera: cameraInfo,
        labeledPoints,
        ...(modelParts ? { modelParts } : {}),
        landmarks,
        elements
      };
    }

  static async importPayload(controllerOrSlice, rawInput, options = {}) {
      let parsed;
      try {
        parsed = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
      } catch (err) {
        throw new Error('Invalid Sketch JSON: ' + err.message);
      }

      const items = Array.isArray(parsed)
        ? [...parsed]
        : (Array.isArray(parsed?.elements) ? [...parsed.elements] : []);

      // Support shorthand { labeledPoints: { A: [x,y,z], B: [x,y,z] } }
      if (parsed?.labeledPoints && typeof parsed.labeledPoints === 'object') {
        const existingPtLabels = new Set(items.filter(i => i?.type === 'point').map(i => i.label));
        for (const [lbl, pt] of Object.entries(parsed.labeledPoints)) {
          if (!existingPtLabels.has(lbl) && Array.isArray(pt) && pt.length >= 3) {
            items.push({ type: 'point', label: lbl, point: pt, author: 'llm' });
          }
        }
      }

      if (items.length === 0) {
        return { count: 0, parsed };
      }

      const slice = controllerOrSlice?.adapter ? controllerOrSlice : null;
      const adapter = slice?.adapter || controllerOrSlice;
      const THREE = globalThis.THREE;
      const uCfg = this.resolveUnitConfig(parsed?.units || options.units || adapter?.accuDrawLogic?.unitLabel || 'm');

      const toWorld = typeof options.localToWorld === 'function'
        ? options.localToWorld
        : (pt) => [
            (pt[0] || 0) * uCfg.scale,
            (pt[1] || 0) * uCfg.scale,
            (pt[2] || 0) * uCfg.scale
          ];
      const unscaleLen = (v) => (Number(v) || 0) * uCfg.scale;

      if (options.asOverlay && options.overlayGroup && THREE) {
        const grp = options.overlayGroup;
        while (grp.children.length > 0) {
          const ch = grp.children.pop();
          grp.remove(ch);
          if (typeof globalThis.ElementOperations !== 'undefined') {
            globalThis.ElementOperations.disposeObject(ch);
          }
        }

        const Line2Cls = globalThis.Line2;
        const LineGeoCls = globalThis.LineGeometry;
        const LineMatCls = globalThis.LineMaterial;
        const dom = adapter?.domElement;
        const resVec = new THREE.Vector2(dom?.clientWidth || 800, dom?.clientHeight || 600);
        const overlayColor = options.overlayColor !== undefined ? options.overlayColor : 0xff5e7e;

        const addLine = (ptsW, col = overlayColor) => {
          if (ptsW.length < 2) return;
          if (Line2Cls && LineGeoCls && LineMatCls) {
            const geo = new LineGeoCls();
            geo.setPositions(ptsW.flat());
            const mat = new LineMatCls({ color: col, linewidth: 3, resolution: resVec, transparent: true, opacity: 0.92 });
            const ln = new Line2Cls(geo, mat);
            ln.userData.isPickable = false;
            grp.add(ln);
          } else {
            const geo = new THREE.BufferGeometry().setFromPoints(ptsW.map(p => new THREE.Vector3(...p)));
            const ln = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col }));
            ln.userData.isPickable = false;
            grp.add(ln);
          }
        };

        for (const item of items) {
          if (item.type === 'point') {
            const p = item.point || item.pointMM;
            if (!p) continue;
            if (typeof globalThis.LabeledPointElement === 'undefined' && typeof globalThis.CadModules !== 'undefined') {
              await globalThis.CadModules.loadToolSlice('point');
            }
            if (typeof globalThis.LabeledPointElement !== 'undefined') {
              const ptEl = new globalThis.LabeledPointElement(toWorld(p), {
                label: item.label || 'A',
                author: item.author || 'llm',
                color: item.color || '#ff5e7e'
              });
              const vis = ptEl.buildVisual(THREE);
              if (vis) grp.add(vis);
            }
          } else if (item.type === 'path') {
            const verts = item.vertices || item.verticesMM || [];
            const ptsW = verts.map(v => toWorld(v.point || v));
            if (item.closed && ptsW.length > 1) ptsW.push(ptsW[0]);
            addLine(ptsW);
          } else if (item.type === 'curve') {
            const rawPts = item.sampledPoints || item.sampledPointsMM || item.points || item.pointsMM || [];
            addLine(rawPts.map(p => toWorld(p)));
          } else if (item.type === 'capsule') {
            const s = toWorld(item.start || item.startMM);
            const e = toWorld(item.end || item.endMM);
            const r = unscaleLen(item.radius ?? item.radiusMM ?? 3);
            const vS = new THREE.Vector3(...s), vE = new THREE.Vector3(...e);
            const axis = vE.clone().sub(vS);
            const len = axis.length();
            const geo = new THREE.CapsuleGeometry(Math.max(0.0005, r), len, 10, 20);
            const mat = new THREE.MeshPhongMaterial({ color: overlayColor, transparent: true, opacity: 0.35 });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.copy(vS.clone().add(vE).multiplyScalar(0.5));
            if (len > 1e-6) {
              mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
            }
            mesh.userData.isPickable = false;
            grp.add(mesh);
          } else if (item.type === 'arc') {
            const s = toWorld(item.start || item.startMM);
            const c = toWorld(item.center || item.centerMM);
            const e = toWorld(item.end || item.endMM);
            addLine([s, c, e]);
          } else if (item.type === 'circle') {
            const c = toWorld(item.center || item.centerMM);
            const r = unscaleLen(item.radius ?? item.radiusMM ?? 5);
            const pts = [];
            for (let i = 0; i <= 48; i++) {
              const a = (i / 48) * Math.PI * 2;
              pts.push([c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r]);
            }
            addLine(pts);
          } else if (item.type === 'rectangle') {
            const s = toWorld(item.start || item.startMM);
            const e = toWorld(item.end || item.endMM);
            addLine([s, [e[0], s[1], s[2]], e, [s[0], e[1], e[2]], s]);
          } else if (Array.isArray(item.points || item.pointsMM)) {
            addLine((item.points || item.pointsMM).map(p => toWorld(p)));
          }
        }

        return { count: items.length, parsed };
      }

      const ensureTool = async (name) => {
        if (slice && typeof slice.loadTool === 'function') {
          await slice.loadTool(name, false);
        } else if (typeof globalThis.CadModules !== 'undefined') {
          await globalThis.CadModules.loadToolSlice(name);
        }
      };

      const defaultColor = options.defaultColor || adapter?.currentColor || '#00ff88';
      const defaultLW = options.lineWidth || adapter?.lineWidth || 3;
      const defaultAuthor = options.defaultAuthor || 'llm';
      let added = 0;

      for (const item of items) {
        const author = item.author || defaultAuthor;
        const itemColor = item.color || (author === 'llm' ? '#ff5e7e' : defaultColor);

        if (item.type === 'point') {
          const p = item.point || item.pointMM;
          if (!p) continue;
          await ensureTool('point');
          const el = new globalThis.LabeledPointElement(toWorld(p), {
            id: item.id,
            label: item.label || globalThis.LabeledPointElement.nextLabel(adapter.cadElements),
            name: item.name,
            author,
            color: itemColor,
            visible: item.visible !== false
          });
          adapter.cadElements.push(el);
          globalThis.ElementOperations.rebuildPermanentVisual(adapter, el);
          added++;
        } else if (item.type === 'path') {
          const verts = item.vertices || item.verticesMM || [];
          if (verts.length < 2) continue;
          await ensureTool('path');
          const el = new globalThis.PathElement();
          el.color = itemColor;
          el.lineWidth = defaultLW;
          el.name = item.name;
          el.author = author;
          el.visible = item.visible !== false;
          el.closed = Boolean(item.closed);
          el.isCrossSection = Boolean(item.isCrossSection);
          el.vertices = verts.map(v => ({
            point: toWorld(v.point || v),
            radius: unscaleLen(v.radius ?? v.radiusMM ?? 0),
            bulge: Number(v.bulge) || 0
          }));
          el.points = el.vertices.map(v => [...v.point]);
          el.updateDimensions();
          adapter.cadElements.push(el);
          globalThis.ElementOperations.rebuildPermanentVisual(adapter, el);
          added++;
        } else if (item.type === 'curve') {
          const pts = item.points || item.pointsMM || [];
          if (pts.length < 2) continue;
          await ensureTool('curve');
          const el = new globalThis.CurveElement(pts.map(p => toWorld(p)));
          if (Array.isArray(item.bezierVertices) && item.bezierVertices.length === el.vertices.length) {
            item.bezierVertices.forEach((bv, i) => {
              if (typeof bv.curvature === 'number') el.vertices[i].curvature = bv.curvature;
              if (typeof bv.balance === 'number') el.vertices[i].balance = bv.balance;
            });
          }
          el.color = itemColor;
          el.lineWidth = defaultLW;
          el.name = item.name;
          el.author = author;
          el.visible = item.visible !== false;
          adapter.cadElements.push(el);
          globalThis.ElementOperations.rebuildPermanentVisual(adapter, el);
          added++;
        } else if (item.type === 'capsule') {
          const s = item.start || item.startMM;
          const e = item.end || item.endMM;
          if (!s || !e) continue;
          await ensureTool('capsule');
          const el = new globalThis.CapsuleElement(toWorld(s), toWorld(e));
          el.radius = Math.max(0.0005, unscaleLen(item.radius ?? item.radiusMM ?? 4));
          el.color = itemColor;
          el.name = item.name;
          el.author = author;
          el.visible = item.visible !== false;
          el.updateDimensions();
          adapter.cadElements.push(el);
          globalThis.ElementOperations.rebuildPermanentVisual(adapter, el);
          added++;
        } else if (item.type === 'arc') {
          const s = item.start || item.startMM;
          const c = item.center || item.centerMM;
          const e = item.end || item.endMM;
          if (!s || !c || !e) continue;
          await ensureTool('arc');
          const el = new globalThis.ArcElement(toWorld(s), toWorld(c), toWorld(e));
          el.color = itemColor;
          el.lineWidth = defaultLW;
          el.name = item.name;
          el.author = author;
          el.visible = item.visible !== false;
          adapter.cadElements.push(el);
          globalThis.ElementOperations.rebuildPermanentVisual(adapter, el);
          added++;
        } else if (item.type === 'circle') {
          const c = item.center || item.centerMM;
          const e = item.edge || item.edgeMM;
          if (!c) continue;
          await ensureTool('circle');
          const cW = toWorld(c);
          const eW = e ? toWorld(e) : [cW[0] + unscaleLen(item.radius ?? item.radiusMM ?? 5), cW[1], cW[2]];
          const el = {
            type: 'circle',
            id: Math.random().toString(36).slice(2, 10),
            name: item.name,
            author,
            visible: item.visible !== false,
            color: itemColor,
            lineWidth: defaultLW,
            points: [cW, eW],
            isTemporary: false
          };
          adapter.cadElements.push(el);
          globalThis.ElementOperations.rebuildPermanentVisual(adapter, el);
          added++;
        } else if (item.type === 'rectangle') {
          const s = item.start || item.startMM;
          const e = item.end || item.endMM;
          if (!s || !e) continue;
          await ensureTool('rectangle');
          const el = new globalThis.RectangleElement(toWorld(s), toWorld(e), item.rotationMatrix || adapter.rotationMatrix);
          el.color = itemColor;
          el.name = item.name;
          el.author = author;
          el.visible = item.visible !== false;
          el.updateDimensions();
          adapter.cadElements.push(el);
          globalThis.ElementOperations.rebuildPermanentVisual(adapter, el);
          added++;
        }
      }

      return { count: added, parsed };
    }
  static async copyPayloadToClipboard(controllerOrSlice, options = {}) {
    const payload = this.exportPayload(controllerOrSlice, options);
    const json = JSON.stringify(payload, null, 2);

    // Save to LunoAssets if available so cross-app tools / LLM recon can read it directly
    try {
      globalThis.LunoAssets?.saveAsset?.(options.assetKey || 'cad:last_sketch_json', {
        kind: 'sketch-json',
        payload,
        updatedAt: Date.now()
      });
    } catch (e) {}

    // Stage into Luno Outbox if running inside Luno host bridge
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'luno:stage-outbox',
          title: options.outboxTitle || `CAD Sketch (${payload.elements.length} el, ${payload.units})`,
          data: payload
        }, '*');
      }
    } catch (e) {}

    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
        copied = true;
      }
    } catch (e) {}

    return { payload, json, copied };
  }

  static async openOrCaptureFourView(threeApp, options = {}) {
    if (!threeApp || !threeApp.scene || !threeApp.camera || !threeApp.renderer) return null;
    if (typeof globalThis.GeometryInspector === 'undefined') {
      if (typeof globalThis.LunoLoader !== 'undefined' && typeof globalThis.LunoLoader.lazyLoad === 'function') {
        await globalThis.LunoLoader.lazyLoad(['Library/GeometryInspector.js']);
      } else if (typeof globalThis.CadModules !== 'undefined') {
        await globalThis.CadModules._loadScriptOnce({ lib: 'Library/GeometryInspector.js', cls: 'GeometryInspector' });
      }
    }
    if (typeof globalThis.GeometryInspector === 'undefined') return null;

    if (!threeApp._cadSketchInspector) {
      threeApp._cadSketchInspector = new globalThis.GeometryInspector({
        THREE: threeApp.THREE || globalThis.THREE,
        scene: threeApp.scene,
        camera: threeApp.camera,
        renderer: threeApp.renderer,
        controls: threeApp.controls || { target: options.target || new (threeApp.THREE || globalThis.THREE).Vector3() },
        domElement: threeApp.renderer.domElement,
        targetRoot: options.targetRoot || threeApp.scene,
        defaultScope: 'all',
        defaultShadingMode: 'original',
        showGridPoints: false,
        showLabels: false,
        meshFilter: (obj) => !obj.userData?.isCompassPart && obj.userData?.isPickable !== false
      });
    }

    const insp = threeApp._cadSketchInspector;
    if (options.captureImmediately && typeof insp.captureMultiViewSheet === 'function') {
      return await insp.captureMultiViewSheet();
    }
    insp.toggle();
    return insp;
  }
}

globalThis.CadSketchBridge = CadSketchBridge;
if (typeof window !== 'undefined') window.CadSketchBridge = CadSketchBridge;
if (typeof module !== 'undefined' && module.exports) module.exports = CadSketchBridge;