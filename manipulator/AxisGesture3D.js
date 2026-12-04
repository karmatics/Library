/**
 * AxisGesture3D
 * Timed screen-stroke 3-axis inference with pause-to-reanchor
 * Extracted from Library/AccuDrawManipulator.js for modular loading.
 */

class AxisGesture3D {

  constructor(THREE, opts = {}) {
      this.THREE = THREE || globalThis.THREE;
      this.camera = opts.camera || null;
      this.domElement = opts.domElement || null;
      this.frame = opts.frame || new RelativeFrame3D(this.THREE, opts);
      this.triadLength = opts.triadLength || 0.20;
      this.snapStep = opts.snapStep || 0.025;
      this.allowedAxes = Array.isArray(opts.allowedAxes) && opts.allowedAxes.length ? opts.allowedAxes : ['x', 'y', 'z'];

      this.onDragStart = typeof opts.onDragStart === 'function' ? opts.onDragStart : null;
      this.onDragMove = typeof opts.onDragMove === 'function' ? opts.onDragMove : null;
      this.onDragEnd = typeof opts.onDragEnd === 'function' ? opts.onDragEnd : null;

      this.group = new this.THREE.Group();
      this.group.name = 'AccuDrawAxisGesture3D';
      this.group.userData.isPickable = false;

      this._visualScale = 1.0;
      this._anchorWorld = new this.THREE.Vector3();
      this._triadGroup = null;
      this._triadArms = {};
      this._arrowHitTargets = [];
      this._hitSphere = null;
      this._guideLine = null;
      this._guideMat = null;
      this._tetherLine = null;
      this._tetherMat = null;
      this._drag = null;
      this._disposables = [];

      this._buildVisuals();
    }

  _buildVisuals() {
      const THREE = this.THREE;
      const L = this.triadLength;

      const triad = new THREE.Group();
      triad.renderOrder = 25;
      triad.userData.isPickable = false;

      const hitGeo = new THREE.SphereGeometry(L * 0.55, 12, 10);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      this._hitSphere = new THREE.Mesh(hitGeo, hitMat);
      this._hitSphere.userData.isAccuDrawManipulator = true;
      this._hitSphere.userData.isPickable = false;
      triad.add(this._hitSphere);

      const arrowHitGeo = new THREE.CylinderGeometry(L * 0.16, L * 0.16, L * 0.92, 8);
      const shaftGeo = new THREE.CylinderGeometry(L * 0.032, L * 0.032, L, 8);
      shaftGeo.translate(0, L * 0.5, 0);
      const headGeo = new THREE.ConeGeometry(L * 0.105, L * 0.25, 12);
      headGeo.translate(0, L + L * 0.125, 0);
      this._disposables.push(hitGeo, hitMat, arrowHitGeo, shaftGeo, headGeo);

      const defs = {
        x: { hex: 0xff334b, dir: new THREE.Vector3(1, 0, 0) },
        y: { hex: 0x1ee87a, dir: new THREE.Vector3(0, 1, 0) },
        z: { hex: 0x2684ff, dir: new THREE.Vector3(0, 0, 1) }
      };

      this._arrowHitTargets = [];

      for (const [k, def] of Object.entries(defs)) {
        const mat = new THREE.MeshBasicMaterial({
          color: def.hex,
          transparent: true,
          opacity: 0.88,
          depthTest: false,
          toneMapped: false
        });
        this._disposables.push(mat);

        const arm = new THREE.Group();
        arm.visible = this.allowedAxes.includes(k);
        const sPos = new THREE.Mesh(shaftGeo, mat);
        const hPos = new THREE.Mesh(headGeo, mat);
        const sNeg = new THREE.Mesh(shaftGeo, mat);
        const hNeg = new THREE.Mesh(headGeo, mat);
        sNeg.rotation.z = Math.PI;
        hNeg.rotation.z = Math.PI;
        [sPos, hPos, sNeg, hNeg].forEach((m) => {
          m.renderOrder = 26;
          m.raycast = () => {};
        });

        const hitPos = new THREE.Mesh(arrowHitGeo, hitMat);
        hitPos.position.set(0, L * 0.86, 0);
        hitPos.userData.isAccuDrawManipulator = true;
        hitPos.userData.isPickable = false;
        hitPos.userData.axisKey = k;

        const hitNeg = new THREE.Mesh(arrowHitGeo, hitMat);
        hitNeg.position.set(0, -L * 0.86, 0);
        hitNeg.userData.isAccuDrawManipulator = true;
        hitNeg.userData.isPickable = false;
        hitNeg.userData.axisKey = k;

        arm.add(sPos, hPos, sNeg, hNeg, hitPos, hitNeg);
        arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), def.dir);
        triad.add(arm);
        this._triadArms[k] = { arm, mat, hitPos, hitNeg };
        this._arrowHitTargets.push(hitPos, hitNeg);
      }

      this._triadGroup = triad;
      this.group.add(triad);

      const guideGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      this._guideMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        depthTest: false,
        toneMapped: false
      });
      this._guideLine = new THREE.Line(guideGeo, this._guideMat);
      this._guideLine.visible = false;
      this._guideLine.renderOrder = 24;
      this._guideLine.raycast = () => {};
      this.group.add(this._guideLine);

      const tetherGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      this._tetherMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.80,
        depthTest: false,
        toneMapped: false
      });
      this._tetherLine = new THREE.Line(tetherGeo, this._tetherMat);
      this._tetherLine.visible = false;
      this._tetherLine.renderOrder = 27;
      this._tetherLine.raycast = () => {};
      this.group.add(this._tetherLine);

      this._disposables.push(guideGeo, this._guideMat, tetherGeo, this._tetherMat);
    }
  setVisualScale(s) {
    this._visualScale = Math.max(0.05, Number(s) || 1.0);
    if (this._triadGroup) {
      this._triadGroup.scale.setScalar(this._visualScale);
    }
  }

  getHitTargets(opts = {}) {
      if (!this.group.visible) return [];
      const arrowHits = this._arrowHitTargets.filter((h) => h.parent?.visible !== false);
      if (opts.arrowsOnly) return arrowHits;
      return this._hitSphere ? [this._hitSphere, ...arrowHits] : arrowHits;
    }
  setAnchorPosition(worldPos) {
    if (!worldPos) return;
    this._anchorWorld.copy(worldPos);
    if (!this._drag) {
      this._triadGroup.position.copy(worldPos);
      this._syncOrientation();
    }
  }

  _syncOrientation() {
    if (!this._triadGroup) return;
    const axes = this.frame.getWorldAxes();
    const mat = new this.THREE.Matrix4().makeBasis(axes.x, axes.y, axes.z);
    this._triadGroup.quaternion.setFromRotationMatrix(mat);
  }

  _closestTOnWorldAxis(clientX, clientY, anchorWorld, axisDirWorld) {
    if (!this.camera || !this.domElement) return 0;
    const rect = this.domElement.getBoundingClientRect();
    const ndc = new this.THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const rc = new this.THREE.Raycaster();
    rc.setFromCamera(ndc, this.camera);
    const R0 = rc.ray.origin;
    const Rd = rc.ray.direction;
    const w0 = R0.clone().sub(anchorWorld);
    const b = Rd.dot(axisDirWorld);
    const d = Rd.dot(w0);
    const e = axisDirWorld.dot(w0);
    const denom = 1.0 - b * b;
    if (denom < 1e-4) return 0;
    return (e - b * d) / denom;
  }

  _projectAxesToScreen(anchorWorld) {
    if (!this.camera || !this.domElement) return null;
    const rect = this.domElement.getBoundingClientRect();
    const p0 = anchorWorld.clone().project(this.camera);
    const sx0 = (p0.x * 0.5 + 0.5) * rect.width;
    const sy0 = (-p0.y * 0.5 + 0.5) * rect.height;

    const axes = this.frame.getWorldAxes();
    const eps = 0.20;
    const out = {};
    for (const k of this.allowedAxes) {
      const pw = anchorWorld.clone().addScaledVector(axes[k], eps).project(this.camera);
      const dx = (pw.x * 0.5 + 0.5) * rect.width - sx0;
      const dy = (-pw.y * 0.5 + 0.5) * rect.height - sy0;
      const lenPx = Math.hypot(dx, dy);
      out[k] = {
        dirWorld: axes[k],
        ux: lenPx > 1e-4 ? dx / lenPx : 0,
        uy: lenPx > 1e-4 ? dy / lenPx : 0,
        ppm: lenPx / eps,
      };
    }
    return out;
  }

  beginDrag(ev, hitWorld = null, opts = {}) {
      this._syncOrientation();
      const now = performance.now();
      const clickedAxis = opts?.hitObject?.userData?.axisKey || null;
      const explicitAxis = Boolean(clickedAxis && this.allowedAxes.includes(clickedAxis));
      const axes = this.frame.getWorldAxes();

      let grabT = 0;
      if (explicitAxis) {
        grabT = this._closestTOnWorldAxis(ev.clientX, ev.clientY, this._anchorWorld, axes[clickedAxis]);
        for (const k of ['x', 'y', 'z']) {
          if (this._triadArms[k]) {
            this._triadArms[k].mat.opacity = k === clickedAxis ? 1.0 : 0.28;
          }
        }
        this._updateGuideLine(this._anchorWorld, clickedAxis, axes[clickedAxis]);
      }

      this._drag = {
        startWorld: this._anchorWorld.clone(),
        segmentOrigin: this._anchorWorld.clone(),
        lastWorld: this._anchorWorld.clone(),
        lockedAxis: explicitAxis ? clickedAxis : null,
        explicitAxis,
        grabT,
        samples: [{ x: ev.clientX, y: ev.clientY, t: now }],
        lastMoveAt: now,
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        moved: false
      };
      this.onDragStart?.({ startWorld: this._anchorWorld.clone(), axisKey: explicitAxis ? clickedAxis : null });
      return true;
    }

  updateDrag(ev) {
      if (!this._drag) return false;
      const d = this._drag;
      const now = performance.now();
      if (Math.hypot(ev.clientX - d.startClientX, ev.clientY - d.startClientY) > 4) {
        d.moved = true;
      }

      if (!d.explicitAxis) {
        if (d.lockedAxis && (now - d.lastMoveAt) > 135) {
          d.segmentOrigin.copy(d.lastWorld);
          d.samples = [{ x: ev.clientX, y: ev.clientY, t: now }];
          const axes = this.frame.getWorldAxes();
          d.grabT = this._closestTOnWorldAxis(ev.clientX, ev.clientY, d.segmentOrigin, axes[d.lockedAxis]);
        } else {
          d.samples.push({ x: ev.clientX, y: ev.clientY, t: now });
          while (d.samples.length > 2 && (now - d.samples[0].t) > 220) {
            d.samples.shift();
          }
        }
        d.lastMoveAt = now;

        const oldest = d.samples[0];
        const sdx = ev.clientX - oldest.x;
        const sdy = ev.clientY - oldest.y;
        const sDist = Math.hypot(sdx, sdy);

        if (sDist >= 7) {
          const ux = sdx / sDist;
          const uy = sdy / sDist;
          const proj = this._projectAxesToScreen(d.lastWorld);
          if (proj) {
            const scores = {};
            let bestAxis = this.allowedAxes[0] || 'x';
            let bestScore = -1;
            for (const k of this.allowedAxes) {
              const p = proj[k];
              if (!p) continue;
              const align = Math.abs(ux * p.ux + uy * p.uy);
              const visW = Math.min(1.0, p.ppm / 24.0);
              const sc = align * (0.30 + 0.70 * visW);
              scores[k] = sc;
              if (sc > bestScore) {
                bestScore = sc;
                bestAxis = k;
              }
            }

            const shouldSwitch = !d.lockedAxis || (
              bestAxis !== d.lockedAxis &&
              sDist >= 16 &&
              scores[bestAxis] > (scores[d.lockedAxis] + 0.18)
            );

            if (shouldSwitch) {
              d.lockedAxis = bestAxis;
              d.segmentOrigin.copy(d.lastWorld);
              d.grabT = this._closestTOnWorldAxis(ev.clientX, ev.clientY, d.segmentOrigin, proj[bestAxis].dirWorld);
              for (const k of ['x', 'y', 'z']) {
                if (this._triadArms[k]) {
                  this._triadArms[k].mat.opacity = k === bestAxis ? 1.0 : 0.25;
                }
              }
              this._updateGuideLine(d.segmentOrigin, bestAxis, proj[bestAxis].dirWorld);
            }
          }
        }
      }

      if (d.lockedAxis && d.moved) {
        const axes = this.frame.getWorldAxes();
        const dirWorld = axes[d.lockedAxis];
        const curT = this._closestTOnWorldAxis(ev.clientX, ev.clientY, d.segmentOrigin, dirWorld);
        let deltaT = curT - d.grabT;
        if (ev.shiftKey && this.snapStep > 0) {
          deltaT = Math.round(deltaT / this.snapStep) * this.snapStep;
        }
        const nextWorld = d.segmentOrigin.clone().addScaledVector(dirWorld, deltaT);
        d.lastWorld.copy(nextWorld);
        this._triadGroup.position.copy(nextWorld);
        this._updateTether(d.startWorld, nextWorld, d.lockedAxis);

        this.onDragMove?.({
          axisKey: d.lockedAxis,
          startWorld: d.startWorld.clone(),
          worldPos: nextWorld.clone(),
          deltaWorld: nextWorld.clone().sub(d.startWorld),
          snapped: Boolean(ev.shiftKey)
        });
      }
      return true;
    }
  _updateGuideLine(originWorld, axisKey, dirWorld) {
    if (!this._guideLine) return;
    const colMap = { x: 0xff334b, y: 0x1ee87a, z: 0x2684ff };
    const span = 1.4 * Math.max(0.5, this._visualScale);
    const attr = this._guideLine.geometry.getAttribute('position');
    attr.setXYZ(0, originWorld.x - dirWorld.x * span, originWorld.y - dirWorld.y * span, originWorld.z - dirWorld.z * span);
    attr.setXYZ(1, originWorld.x + dirWorld.x * span, originWorld.y + dirWorld.y * span, originWorld.z + dirWorld.z * span);
    attr.needsUpdate = true;
    this._guideMat.color.setHex(colMap[axisKey] || 0xffffff);
    this._guideLine.visible = true;
  }

  _updateTether(ptA, ptB, axisKey) {
    if (!this._tetherLine) return;
    if (ptA.distanceToSquared(ptB) < 1e-6) {
      this._tetherLine.visible = false;
      return;
    }
    const colMap = { x: 0xff334b, y: 0x1ee87a, z: 0x2684ff };
    const attr = this._tetherLine.geometry.getAttribute('position');
    attr.setXYZ(0, ptA.x, ptA.y, ptA.z);
    attr.setXYZ(1, ptB.x, ptB.y, ptB.z);
    attr.needsUpdate = true;
    this._tetherMat.color.setHex(colMap[axisKey] || 0xffffff);
    this._tetherLine.visible = true;
  }

  endDrag() {
      if (!this._drag) return null;
      const d = this._drag;
      this._drag = null;
      if (this._guideLine) this._guideLine.visible = false;
      if (this._tetherLine) this._tetherLine.visible = false;
      for (const k of ['x', 'y', 'z']) {
        if (this._triadArms[k]) this._triadArms[k].mat.opacity = 0.88;
      }
      this._anchorWorld.copy(d.lastWorld);
      this._triadGroup.position.copy(this._anchorWorld);
      this.onDragEnd?.({ moved: d.moved, axisKey: d.lockedAxis, worldPos: d.lastWorld.clone() });
      return d;
    }
  dismiss() {
    this._drag = null;
    if (this._guideLine) this._guideLine.visible = false;
    if (this._tetherLine) this._tetherLine.visible = false;
  }

  update() {
    if (!this._drag) {
      this._syncOrientation();
    }
  }

  dispose() {
    if (this.group && this.group.parent) {
      this.group.parent.remove(this.group);
    }
    for (const d of this._disposables) {
      try { d.dispose(); } catch (e) {}
    }
    this._disposables = [];
  }
}

globalThis.AxisGesture3D = AxisGesture3D;
if (typeof window !== 'undefined') window.AxisGesture3D = AxisGesture3D;
if (typeof module !== 'undefined' && module.exports) module.exports = AxisGesture3D;
