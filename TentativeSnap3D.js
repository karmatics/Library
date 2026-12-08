// ============================================================================
// TentativeSnap3D - MicroStation-Style 3D Tentative Point & AccuSnap Engine
// Supports LMB+RMB chord (and Middle-Click tap fallback) to snap onto exact
// geometric features (Vertex, Edge Midpoint, Face/Cylinder Center, Surface)
// across procedural primitives, GLBs, and InstancedMeshes.
// ============================================================================
class TentativeSnap3D {
  constructor(THREE, scene, opts = {}) {
    this.THREE = THREE || globalThis.THREE;
    this.scene = scene || null;
    this.camera = opts.camera || null;
    this.domElement = opts.domElement || null;

    this._reticleGroup = null;
    this._reticleMat = null;
    this._ringMat = null;
    this._badgeSprite = null;
    this._badgeCanvas = null;
    this._badgeTex = null;
    this._badgeMat = null;
    this._disposables = [];

    this._visible = false;
    this._fadeHoldSec = 0;
    this._fadeDurSec = 0;
    this._fadeElapsed = 0;
    this._reticlePos = new this.THREE.Vector3();
    this._lastBadgeKey = '';

    this._buildReticle();
  }

  _buildReticle() {
    const THREE = this.THREE;
    if (!THREE) return;

    const grp = new THREE.Group();
    grp.name = 'TentativeSnapReticle3D';
    grp.visible = false;
    grp.renderOrder = 60;
    grp.raycast = () => {};
    grp.userData.isTentativeReticle = true;
    grp.userData.isAccuDrawManipulator = true;
    grp.userData.isPickable = false;

    const lineMat = new THREE.LineBasicMaterial({
      color: 0x00f2fe,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
      toneMapped: false
    });
    const ringMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      toneMapped: false
    });
    this._reticleMat = lineMat;
    this._ringMat = ringMat;
    this._disposables.push(lineMat, ringMat);

    // Classic MicroStation-style diagonal X + upright + diamond crosshair
    const pts = [
      new THREE.Vector3(-1.0, 0, 0), new THREE.Vector3(1.0, 0, 0),
      new THREE.Vector3(0, -1.0, 0), new THREE.Vector3(0, 1.0, 0),
      new THREE.Vector3(-0.72, -0.72, 0), new THREE.Vector3(0.72, 0.72, 0),
      new THREE.Vector3(-0.72, 0.72, 0), new THREE.Vector3(0.72, -0.72, 0),
      new THREE.Vector3(0, 0.42, 0), new THREE.Vector3(0.42, 0, 0),
      new THREE.Vector3(0.42, 0, 0), new THREE.Vector3(0, -0.42, 0),
      new THREE.Vector3(0, -0.42, 0), new THREE.Vector3(-0.42, 0, 0),
      new THREE.Vector3(-0.42, 0, 0), new THREE.Vector3(0, 0.42, 0)
    ];
    const crossGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const cross = new THREE.LineSegments(crossGeo, lineMat);
    cross.renderOrder = 61;
    cross.raycast = () => {};
    grp.add(cross);

    const ringPts = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    const ring = new THREE.Line(ringGeo, ringMat);
    ring.renderOrder = 60;
    ring.raycast = () => {};
    grp.add(ring);

    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 52;
    this._badgeCanvas = canvas;
    const tex = new THREE.CanvasTexture(canvas);
    if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
    this._badgeTex = tex;
    const spMat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
      depthWrite: false,
      toneMapped: false
    });
    this._badgeMat = spMat;
    const sp = new THREE.Sprite(spMat);
    sp.position.set(1.35, 1.15, 0);
    sp.scale.set(2.8, 0.66, 1);
    sp.renderOrder = 62;
    sp.raycast = () => {};
    this._badgeSprite = sp;
    grp.add(sp);

    this._disposables.push(crossGeo, ringGeo, tex, spMat);
    this._reticleGroup = grp;
    if (this.scene) this.scene.add(grp);
  }

  _drawBadge(snapType = 'vertex', accentHex = '#00f2fe') {
    const key = `${snapType}_${accentHex}`;
    if (this._lastBadgeKey === key) return;
    this._lastBadgeKey = key;

    const canvas = this._badgeCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const labelMap = {
      vertex: '⌖ VERTEX',
      midpoint: '⌖ MIDPOINT',
      center: '⌖ CENTER',
      surface: '⌖ SURFACE'
    };
    const text = labelMap[snapType] || '⌖ SNAP';

    const r = 12;
    ctx.beginPath();
    ctx.moveTo(r, 2);
    ctx.lineTo(w - r, 2);
    ctx.quadraticCurveTo(w - 2, 2, w - 2, r);
    ctx.lineTo(w - 2, h - r);
    ctx.quadraticCurveTo(w - 2, h - 2, w - r, h - 2);
    ctx.lineTo(r, h - 2);
    ctx.quadraticCurveTo(2, h - 2, 2, h - r);
    ctx.lineTo(2, r);
    ctx.quadraticCurveTo(2, 2, r, 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(9, 13, 22, 0.92)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = accentHex;
    ctx.stroke();

    ctx.fillStyle = accentHex;
    ctx.font = 'bold 23px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w * 0.5, h * 0.53);

    if (this._badgeTex) this._badgeTex.needsUpdate = true;
  }

  showReticle(worldPos, snapType = 'vertex', opts = {}) {
    if (!this._reticleGroup || !worldPos) return;
    if (this.scene && this._reticleGroup.parent !== this.scene) {
      this.scene.add(this._reticleGroup);
    }
    this._reticlePos.copy(worldPos);
    this._reticleGroup.position.copy(worldPos);

    const isTargetMode = opts.variant === 'target';
    const colHex = opts.colorHex !== undefined
      ? opts.colorHex
      : (isTargetMode ? 0xfbbf24 : 0x00f2fe);
    const ringHex = isTargetMode ? 0x34d399 : 0xfbbf24;
    const cssHex = '#' + new this.THREE.Color(colHex).getHexString();

    if (this._reticleMat) this._reticleMat.color.setHex(colHex);
    if (this._ringMat) this._ringMat.color.setHex(ringHex);
    this._drawBadge(snapType, cssHex);

    this._fadeHoldSec = opts.fadeHoldSec !== undefined ? Number(opts.fadeHoldSec) : 1.6;
    this._fadeDurSec = opts.fadeDurSec !== undefined ? Number(opts.fadeDurSec) : 0.6;
    this._fadeElapsed = 0;
    this._visible = true;
    this._reticleGroup.visible = true;
    this._applyOpacity(1.0);
    this._syncScaleAndBillboard();
  }

  hideReticle() {
    this._visible = false;
    if (this._reticleGroup) this._reticleGroup.visible = false;
  }

  _applyOpacity(alpha) {
    if (this._reticleMat) this._reticleMat.opacity = 0.96 * alpha;
    if (this._ringMat) this._ringMat.opacity = 0.9 * alpha;
    if (this._badgeMat) this._badgeMat.opacity = 0.96 * alpha;
  }

  _syncScaleAndBillboard() {
    if (!this._reticleGroup || !this._reticleGroup.visible || !this.camera) return;
    const dist = Math.max(0.25, this.camera.position.distanceTo(this._reticlePos));
    const sc = Math.max(0.014, Math.min(0.26, dist * 0.026));
    this._reticleGroup.scale.setScalar(sc);
    this._reticleGroup.quaternion.copy(this.camera.quaternion);
  }

  update(dtSec = 0.016) {
    if (!this._visible || !this._reticleGroup) return;
    this._syncScaleAndBillboard();

    if (this._fadeDurSec > 0 && this._fadeHoldSec > 0) {
      this._fadeElapsed += Math.max(0, dtSec);
      if (this._fadeElapsed >= this._fadeHoldSec) {
        const u = (this._fadeElapsed - this._fadeHoldSec) / this._fadeDurSec;
        if (u >= 1.0) {
          this.hideReticle();
        } else {
          this._applyOpacity(1.0 - u);
        }
      }
    }
  }

  _isEligibleMesh(o, opts = {}) {
    if (!o || !o.isMesh) return false;
    let cur = o;
    while (cur) {
      if (!cur.visible) return false;
      if (opts.excludeObject && cur === opts.excludeObject) return false;
      if (
        cur.userData?.isAccuDrawManipulator ||
        cur.userData?.isTentativeReticle ||
        cur.userData?.isPivotMarker ||
        cur.userData?.isGlass ||
        cur.userData?.isInspectorHelper ||
        cur.userData?.isInspectorOverlay ||
        cur.userData?.isSupportSurfaceHighlight ||
        cur.userData?.isCompassPart ||
        cur.userData?.isDjActivityRing ||
        cur.userData?.isPickable === false ||
        cur.name === 'HumanRotationGizmo' ||
        cur.name === 'WorkshopHumanJointGizmo' ||
        cur.name === 'WorkshopObjectAxisGizmo' ||
        cur.name === 'WorkshopTargetIndicators' ||
        cur.name === 'WorkshopMultiSelectHelpers' ||
        cur.name === 'AccuDrawManipulatorRoot' ||
        cur.name === 'TentativeSnapReticle3D'
      ) {
        return false;
      }
      cur = cur.parent;
    }
    return true;
  }

  _collectGeometryFeatures(mesh, hit, hitPoint, radiusWorld) {
      const THREE = this.THREE;
      const geo = mesh.geometry;
      if (!geo) return [];

      mesh.updateMatrixWorld(true);
      let worldMat = mesh.matrixWorld;
      if (mesh.isInstancedMesh && hit.instanceId !== undefined) {
        const instMat = new THREE.Matrix4();
        mesh.getMatrixAt(hit.instanceId, instMat);
        worldMat = mesh.matrixWorld.clone().multiply(instMat);
      }

      const feats = [];
      const pushWorld = (lx, ly, lz, type) => {
        const wp = new THREE.Vector3(lx, ly, lz).applyMatrix4(worldMat);
        feats.push({ point: wp, type });
      };

      // On BoxGeometry: ALWAYS return the 4 corner vertices of the visible hit face
      if (geo.type === 'BoxGeometry') {
        if (!geo.boundingBox) geo.computeBoundingBox();
        const gb = geo.boundingBox;
        if (gb && !gb.isEmpty()) {
          const min = gb.min;
          const max = gb.max;
          const n = hit.face?.normal;

          if (n && Math.abs(n.y) >= Math.abs(n.x) && Math.abs(n.y) >= Math.abs(n.z)) {
            const fy = n.y >= 0 ? max.y : min.y;
            [min.x, max.x].forEach((x) => [min.z, max.z].forEach((z) => pushWorld(x, fy, z, 'vertex')));
            return feats;
          }
          if (n && Math.abs(n.x) >= Math.abs(n.y) && Math.abs(n.x) >= Math.abs(n.z)) {
            const fx = n.x >= 0 ? max.x : min.x;
            [min.y, max.y].forEach((y) => [min.z, max.z].forEach((z) => pushWorld(fx, y, z, 'vertex')));
            return feats;
          }
          if (n) {
            const fz = n.z >= 0 ? max.z : min.z;
            [min.x, max.x].forEach((x) => [min.y, max.y].forEach((y) => pushWorld(x, y, fz, 'vertex')));
            return feats;
          }
        }
      }

      // On CylinderGeometry: snap to cap center if aiming inside inner half of circular cap, else rim vertices
      if (geo.type === 'CylinderGeometry') {
        if (!geo.boundingBox) geo.computeBoundingBox();
        const gb = geo.boundingBox;
        const pos = geo.attributes?.position;
        if (gb && !gb.isEmpty()) {
          const cx = (gb.min.x + gb.max.x) * 0.5;
          const cz = (gb.min.z + gb.max.z) * 0.5;
          const capR = Math.max(0.001, (gb.max.x - gb.min.x) * 0.5);
          const n = hit.face?.normal;
          const invWorld = worldMat.clone().invert();
          const localHit = hitPoint.clone().applyMatrix4(invWorld);
          const radial = Math.hypot(localHit.x - cx, localHit.z - cz);

          if (n && Math.abs(n.y) > 0.7) {
            const fy = n.y > 0 ? gb.max.y : gb.min.y;
            if (radial <= capR * 0.45) {
              pushWorld(cx, fy, cz, 'center');
              return feats;
            }
            if (pos && hit.face) {
              [hit.face.a, hit.face.b, hit.face.c].forEach((vi) => {
                const vx = pos.getX(vi);
                const vy = pos.getY(vi);
                const vz = pos.getZ(vi);
                if (Math.hypot(vx - cx, vz - cz) >= capR * 0.5) {
                  pushWorld(vx, vy, vz, 'vertex');
                }
              });
              if (feats.length > 0) return feats;
            }
          }
        }
      }

      // Exact vertices of the hit triangle + nearby vertices on the hit mesh
      const pos = geo.attributes?.position;
      if (pos && hit.face) {
        const a = new THREE.Vector3().fromBufferAttribute(pos, hit.face.a).applyMatrix4(worldMat);
        const b = new THREE.Vector3().fromBufferAttribute(pos, hit.face.b).applyMatrix4(worldMat);
        const c = new THREE.Vector3().fromBufferAttribute(pos, hit.face.c).applyMatrix4(worldMat);
        feats.push({ point: a, type: 'vertex' });
        feats.push({ point: b, type: 'vertex' });
        feats.push({ point: c, type: 'vertex' });
      }

      if (pos && pos.count > 0 && pos.count <= 8000) {
        const invWorld = worldMat.clone().invert();
        const localHit = hitPoint.clone().applyMatrix4(invWorld);
        const sVec = new THREE.Vector3();
        worldMat.decompose(new THREE.Vector3(), new THREE.Quaternion(), sVec);
        const minScale = Math.max(0.01, Math.min(Math.abs(sVec.x), Math.abs(sVec.y), Math.abs(sVec.z)));
        const localR = (radiusWorld || 0.25) / minScale;
        const localRSq = localR * localR;
        const stride = pos.count > 4000 ? 2 : 1;
        let added = 0;
        for (let i = 0; i < pos.count; i += stride) {
          const vx = pos.getX(i);
          const vy = pos.getY(i);
          const vz = pos.getZ(i);
          const dx = vx - localHit.x;
          const dy = vy - localHit.y;
          const dz = vz - localHit.z;
          if (dx * dx + dy * dy + dz * dz <= localRSq) {
            pushWorld(vx, vy, vz, 'vertex');
            added++;
            if (added >= 64) break;
          }
        }
      }

      return feats;
    }

  snapAtClientXY(clientX, clientY, opts = {}) {
      const THREE = this.THREE;
      const camera = opts.camera || this.camera;
      const dom = opts.domElement || this.domElement;
      const scene = opts.scene || this.scene;
      if (!THREE || !camera || !dom || !scene) return null;

      const rect = dom.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      const rc = new THREE.Raycaster();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      rc.setFromCamera(ndc, camera);
      const hits = rc.intersectObjects(scene.children, true);

      let hit = null;
      for (const h of hits) {
        if (!this._isEligibleMesh(h.object, opts)) continue;
        if (typeof opts.filterMesh === 'function' && !opts.filterMesh(h.object)) continue;
        hit = h;
        break;
      }
      // Fail cleanly if nothing under cursor was hit
      if (!hit) return null;

      const camDist = Math.max(0.2, camera.position.distanceTo(hit.point));
      const approxWorldRadius = Math.max(0.12, camDist * 0.22);
      const features = this._collectGeometryFeatures(hit.object, hit, hit.point, approxWorldRadius);

      // Always jump to the closest significant point (Vertex / Cap Center) on the hit element to hit.point
      let best = null;
      let bestDistSq = Infinity;
      for (const f of features) {
        const dSq = f.point.distanceToSquared(hit.point);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = {
            point: f.point.clone(),
            type: f.type || 'vertex',
            mesh: hit.object,
            hit,
            dist3d: Math.sqrt(dSq)
          };
        }
      }

      return best;
    }

  static attachChordHandler(domElement, opts = {}) {
          if (!domElement) return () => {};
          const camera = opts.camera || null;
          const controls = opts.controls || null;
          const shouldHandle = typeof opts.shouldHandleChord === 'function' ? opts.shouldHandleChord : () => true;
          const state = {
            firstBtn: null,
            mmbDown: null,
            chordConsumed: false,
            dragChordSuppressRmbUp: false,
            bypassCapture: false,
            savedControlsEnabled: true,
            suppressContextUntil: 0
          };

          const markMouseSuppressed = (ms = 280) => {
            domElement._lunoSuppressMouseUntil = performance.now() + ms;
          };

          const isUiTarget = (target) => {
            if (!target || target === domElement) return false;
            if (target.closest?.('#accudraw-manip-hud, .uw-dialog, button, input, select, textarea')) return true;
            return false;
          };

          const resetOrbitControlsPointer = () => {
            if (!controls || !state.firstBtn || state.firstBtn.pointerId === undefined) return;
            const pid = state.firstBtn.pointerId;
            const wasEnabled = controls.enabled;
            controls.enabled = true;
            state.bypassCapture = true;
            try {
              if (domElement.hasPointerCapture?.(pid)) {
                domElement.releasePointerCapture(pid);
              }
            } catch (_) {}
            try {
              domElement.dispatchEvent(new PointerEvent('pointercancel', {
                pointerId: pid,
                pointerType: 'mouse',
                isPrimary: true,
                bubbles: false
              }));
            } catch (_) {}
            state.bypassCapture = false;
            controls.enabled = wasEnabled;
          };

          const triggerChord = (e) => {
            if (!shouldHandle(e)) return false;

            const now = performance.now();
            state.suppressContextUntil = now + 750;
            markMouseSuppressed(320);

            const isManipDragging = Boolean(opts.isManipDragging?.());
            const hasManipMoved = Boolean(opts.hasManipMoved?.());

            if (isManipDragging && hasManipMoved) {
              if (typeof opts.onDragChord === 'function') {
                const handled = opts.onDragChord(e);
                if (handled !== false) {
                  state.dragChordSuppressRmbUp = true;
                  e.stopImmediatePropagation();
                  e.preventDefault();
                  return true;
                }
              }
            }

            if (isManipDragging && !hasManipMoved) {
              opts.cancelManipMicroDrag?.();
            }

            if (controls) {
              state.savedControlsEnabled = controls.enabled;
              resetOrbitControlsPointer();
              controls.enabled = false;
              if (
                state.firstBtn &&
                (now - state.firstBtn.at) < 260 &&
                Math.hypot(e.clientX - state.firstBtn.x, e.clientY - state.firstBtn.y) < 14
              ) {
                if (camera && state.firstBtn.camPos) camera.position.copy(state.firstBtn.camPos);
                if (controls.target && state.firstBtn.target) controls.target.copy(state.firstBtn.target);
                camera?.lookAt(controls.target);
                controls.update?.();
              }
            }
            state.chordConsumed = true;
            e.stopImmediatePropagation();
            e.preventDefault();
            opts.onChord?.(e);
            return true;
          };

          const onPointerDown = (e) => {
            if (state.bypassCapture || isUiTarget(e.target)) return;
            const now = performance.now();

            if ((e.buttons & 3) === 3) {
              triggerChord(e);
              return;
            }

            if (e.button === 0 || e.button === 2) {
              state.firstBtn = {
                button: e.button,
                pointerId: e.pointerId,
                x: e.clientX,
                y: e.clientY,
                at: now,
                camPos: camera ? camera.position.clone() : null,
                target: controls?.target ? controls.target.clone() : null
              };
            } else if (e.button === 1) {
              state.mmbDown = { x: e.clientX, y: e.clientY, at: now };
            }
          };

          const onMouseDown = (e) => {
            if (state.bypassCapture || isUiTarget(e.target)) return;
            if ((e.buttons & 3) === 3 && !state.chordConsumed && !state.dragChordSuppressRmbUp) {
              triggerChord(e);
            }
          };

          const onPointerMove = (e) => {
            if (state.bypassCapture || isUiTarget(e.target)) return;
            if ((e.buttons & 3) === 3 && !state.chordConsumed && !state.dragChordSuppressRmbUp) {
              triggerChord(e);
            }
          };

          const onPointerUp = (e) => {
            if (state.bypassCapture) return;
            const now = performance.now();
            if (state.dragChordSuppressRmbUp && e.button === 2) {
              state.dragChordSuppressRmbUp = false;
              markMouseSuppressed(260);
              e.stopImmediatePropagation();
              e.preventDefault();
              return;
            }
            if (state.chordConsumed) {
              markMouseSuppressed(260);
              if ((e.buttons & 3) === 0) {
                state.chordConsumed = false;
                try {
                  if (e.pointerId !== undefined && domElement.hasPointerCapture?.(e.pointerId)) {
                    domElement.releasePointerCapture(e.pointerId);
                  }
                } catch (_) {}
                if (controls) controls.enabled = state.savedControlsEnabled !== false;
              }
              e.stopImmediatePropagation();
              e.preventDefault();
              return;
            }
            if (e.button === 1 && state.mmbDown) {
              const dist = Math.hypot(e.clientX - state.mmbDown.x, e.clientY - state.mmbDown.y);
              const dt = now - state.mmbDown.at;
              state.mmbDown = null;
              if (dist <= 6 && dt < 450 && !isUiTarget(e.target) && shouldHandle(e)) {
                markMouseSuppressed(260);
                if (opts.onChord?.(e) !== false) {
                  e.stopImmediatePropagation();
                  e.preventDefault();
                }
              }
            }
          };

          const onContextMenu = (e) => {
            if (performance.now() < state.suppressContextUntil || ((e.buttons & 3) === 3 && shouldHandle(e))) {
              e.preventDefault();
              e.stopPropagation();
            }
          };

          const onBlur = () => {
            if (state.chordConsumed && controls) {
              controls.enabled = state.savedControlsEnabled !== false;
            }
            state.chordConsumed = false;
            state.dragChordSuppressRmbUp = false;
            state.firstBtn = null;
            state.mmbDown = null;
          };

          domElement.addEventListener('pointerdown', onPointerDown, true);
          domElement.addEventListener('mousedown', onMouseDown, true);
          domElement.addEventListener('contextmenu', onContextMenu, true);
          window.addEventListener('pointermove', onPointerMove, true);
          window.addEventListener('pointerup', onPointerUp, true);
          window.addEventListener('pointercancel', onPointerUp, true);
          window.addEventListener('blur', onBlur);

          return () => {
            domElement.removeEventListener('pointerdown', onPointerDown, true);
            domElement.removeEventListener('mousedown', onMouseDown, true);
            domElement.removeEventListener('contextmenu', onContextMenu, true);
            window.removeEventListener('pointermove', onPointerMove, true);
            window.removeEventListener('pointerup', onPointerUp, true);
            window.removeEventListener('pointercancel', onPointerUp, true);
            window.removeEventListener('blur', onBlur);
          };
        }
  dispose() {
    this.hideReticle();
    if (this._reticleGroup && this._reticleGroup.parent) {
      this._reticleGroup.parent.remove(this._reticleGroup);
    }
    for (const d of this._disposables) {
      try { d.dispose(); } catch (e) {}
    }
    this._disposables = [];
    this._reticleGroup = null;
  }
}

globalThis.TentativeSnap3D = TentativeSnap3D;
if (typeof window !== 'undefined') window.TentativeSnap3D = TentativeSnap3D;
if (typeof module !== 'undefined' && module.exports) module.exports = TentativeSnap3D;