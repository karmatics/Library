/**
 * Dial3D
 * Reusable 3D degree dial with sweep wedge, multi-axis cycle & Shift 15° snap
 * Extracted from Library/AccuDrawManipulator.js for modular loading.
 */

class Dial3D {

  constructor(THREE, opts = {}) {
      this.THREE = THREE || globalThis.THREE;
      this.camera = opts.camera || null;
      this.domElement = opts.domElement || null;
      this.frame = opts.frame || new RelativeFrame3D(this.THREE, opts);
      this.radius = opts.dialRadius || 0.24;
      this.allowedAxes = Array.isArray(opts.allowedAxes) && opts.allowedAxes.length ? opts.allowedAxes.slice() : ['y', 'x', 'z'];
      this.axisKey = this.allowedAxes.includes(opts.dialAxis) ? opts.dialAxis : (this.allowedAxes[0] || 'y');
      this.snapDeg = opts.snapDeg !== undefined ? opts.snapDeg : 15;
      this.multiAxis = Boolean(opts.multiAxis);
      this.ringHitOnly = Boolean(opts.ringHitOnly);

      this.onDragStart = typeof opts.onDragStart === 'function' ? opts.onDragStart : null;
      this.onDragMove = typeof opts.onDragMove === 'function' ? opts.onDragMove : null;
      this.onDragEnd = typeof opts.onDragEnd === 'function' ? opts.onDragEnd : null;
      this.onAxisChanged = typeof opts.onAxisChanged === 'function' ? opts.onAxisChanged : null;

      this.group = new this.THREE.Group();
      this.group.name = 'AccuDrawDial3D';
      this.group.userData.isPickable = false;

      this._visualScale = 1.0;
      this._scaleMult = 1.0;
      this._anchorWorld = new this.THREE.Vector3();
      this._dialGroup = null;
      this._singleRingGroup = null;
      this._multiRingGroups = {};
      this._ringMat = null;
      this._sweepMat = null;
      this._sweepMesh = null;
      this._hubMesh = null;
      this._hitRing = null;
      this._multiHitRings = [];
      this._drag = null;
      this._disposables = [];

      this._buildVisuals();
    }
  _axisColor(axisKey) {
    return axisKey === 'x' ? 0xff334b : (axisKey === 'z' ? 0x2684ff : 0x1ee87a);
  }

  _buildVisuals() {
      const THREE = this.THREE;
      const R = this.radius;
      const dg = new THREE.Group();
      dg.renderOrder = 25;
      dg.userData.isPickable = false;

      const col = this._axisColor(this.axisKey);
      const ringMat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: false,
        toneMapped: false
      });
      this._ringMat = ringMat;

      const singleGrp = new THREE.Group();
      const ringGeo = new THREE.RingGeometry(R * 0.93, R, 64);
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.raycast = () => {};
      singleGrp.add(ringMesh);

      const hubGeo = new THREE.CircleGeometry(R * 0.14, 24);
      const hubMesh = new THREE.Mesh(hubGeo, ringMat);
      hubMesh.raycast = () => {};
      this._hubMesh = hubMesh;
      singleGrp.add(hubMesh);

      const hitTorusGeo = new THREE.TorusGeometry(R, R * 0.15, 8, 36);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
      this._hitRing = new THREE.Mesh(hitTorusGeo, hitMat);
      this._hitRing.userData.isAccuDrawManipulator = true;
      this._hitRing.userData.isDialRing = true;
      this._hitRing.userData.isPickable = false;
      singleGrp.add(this._hitRing);

      const tickGeo = new THREE.BoxGeometry(R * 0.024, R * 0.10, R * 0.02);
      const majorGeo = new THREE.BoxGeometry(R * 0.038, R * 0.17, R * 0.024);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const isMajor = i % 6 === 0;
        const tMesh = new THREE.Mesh(isMajor ? majorGeo : tickGeo, ringMat);
        const tr = R + (isMajor ? R * 0.065 : R * 0.032);
        tMesh.position.set(Math.cos(a) * tr, Math.sin(a) * tr, 0);
        tMesh.rotation.z = a - Math.PI * 0.5;
        tMesh.raycast = () => {};
        singleGrp.add(tMesh);
      }

      this._singleRingGroup = singleGrp;
      dg.add(singleGrp);

      this._multiRingGroups = {};
      this._multiHitRings = [];
      const multiRingGeo = new THREE.TorusGeometry(R, R * 0.028, 8, 48);
      const multiHitGeo = new THREE.TorusGeometry(R, R * 0.13, 8, 36);

      for (const k of ['x', 'y', 'z']) {
        const mMat = new THREE.MeshBasicMaterial({
          color: this._axisColor(k),
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          depthTest: false,
          toneMapped: false
        });
        this._disposables.push(mMat);

        const mGrp = new THREE.Group();
        const vis = new THREE.Mesh(multiRingGeo, mMat);
        vis.renderOrder = 26;
        vis.raycast = () => {};

        const mHit = new THREE.Mesh(multiHitGeo, hitMat);
        mHit.userData.isAccuDrawManipulator = true;
        mHit.userData.isDialRing = true;
        mHit.userData.dialAxisKey = k;
        mHit.userData.isPickable = false;

        mGrp.add(vis, mHit);
        mGrp.visible = false;
        dg.add(mGrp);
        this._multiRingGroups[k] = { group: mGrp, mat: mMat, hit: mHit };
        this._multiHitRings.push(mHit);
      }

      const sweepMat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: false,
        toneMapped: false
      });
      this._sweepMat = sweepMat;

      const sweepGeo = new THREE.CircleGeometry(R * 0.92, 48, 0, 0.001);
      this._sweepMesh = new THREE.Mesh(sweepGeo, sweepMat);
      this._sweepMesh.visible = false;
      this._sweepMesh.raycast = () => {};
      dg.add(this._sweepMesh);

      this._disposables.push(
        ringMat, ringGeo, hubGeo, hitTorusGeo, hitMat,
        tickGeo, majorGeo, multiRingGeo, multiHitGeo, sweepMat, sweepGeo
      );
      this._dialGroup = dg;
      this.group.add(dg);
      this._refreshRingVisibility();
    }
  setAxis(axisKey) {
    if (!['x', 'y', 'z'].includes(axisKey)) return this.axisKey;
    this.axisKey = axisKey;
    const col = this._axisColor(axisKey);
    if (this._ringMat) this._ringMat.color.setHex(col);
    if (this._sweepMat) this._sweepMat.color.setHex(col);
    this._syncOrientation();
    this.onAxisChanged?.(this.axisKey);
    return this.axisKey;
  }

  cycleAxis() {
    if (this.allowedAxes.length <= 1) return this.axisKey;
    const idx = this.allowedAxes.indexOf(this.axisKey);
    const next = this.allowedAxes[(idx + 1) % this.allowedAxes.length];
    return this.setAxis(next);
  }

  setVisualScale(s) {
      this._visualScale = Math.max(0.05, Number(s) || 1.0);
      if (this._dialGroup) {
        this._dialGroup.scale.setScalar(this._visualScale * (this._scaleMult || 1.0));
      }
    }

  getHitTargets() {
      if (!this.group.visible) return [];
      if (this.multiAxis) {
        return this._multiHitRings.filter((h) => h.parent?.visible !== false);
      }
      return this._hitRing ? [this._hitRing] : [];
    }
  setAnchorPosition(worldPos) {
    if (!worldPos) return;
    this._anchorWorld.copy(worldPos);
    if (!this._drag) {
      this._dialGroup.position.copy(worldPos);
      this._syncOrientation();
    }
  }

  _syncOrientation() {
      if (!this._dialGroup) return;
      if (this.multiAxis) {
        const axes = this.frame.getWorldAxes();
        const baseMat = new this.THREE.Matrix4().makeBasis(axes.x, axes.y, axes.z);
        this._dialGroup.quaternion.setFromRotationMatrix(baseMat);
        for (const k of ['x', 'y', 'z']) {
          const g = this._multiRingGroups[k]?.group;
          if (!g) continue;
          if (k === 'x') g.quaternion.setFromEuler(new this.THREE.Euler(0, Math.PI * 0.5, 0));
          else if (k === 'y') g.quaternion.setFromEuler(new this.THREE.Euler(Math.PI * 0.5, 0, 0));
          else g.quaternion.identity();
        }
        if (this._sweepMesh) {
          if (this.axisKey === 'x') this._sweepMesh.quaternion.setFromEuler(new this.THREE.Euler(0, Math.PI * 0.5, 0));
          else if (this.axisKey === 'y') this._sweepMesh.quaternion.setFromEuler(new this.THREE.Euler(Math.PI * 0.5, 0, 0));
          else this._sweepMesh.quaternion.identity();
        }
        return;
      }
      const sp = this.frame.getPlaneSpec(this.axisKey);
      const mat = new this.THREE.Matrix4().makeBasis(sp.uAxis, sp.vAxis, sp.normal);
      this._dialGroup.quaternion.setFromRotationMatrix(mat);
      if (this._sweepMesh) this._sweepMesh.quaternion.identity();
    }
  _intersectPlane(clientX, clientY, plane) {
    if (!this.camera || !this.domElement) return null;
    const rect = this.domElement.getBoundingClientRect();
    const ndc = new this.THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const rc = new this.THREE.Raycaster();
    rc.setFromCamera(ndc, this.camera);
    const pt = new this.THREE.Vector3();
    return rc.ray.intersectPlane(plane, pt) ? pt : null;
  }

  beginDrag(ev, hitWorld = null, opts = {}) {
      const clickedAxis = opts?.hitObject?.userData?.dialAxisKey;
      if (clickedAxis && this.allowedAxes.includes(clickedAxis) && clickedAxis !== this.axisKey) {
        this.setAxis(clickedAxis);
      } else {
        this._syncOrientation();
      }

      if (this.multiAxis) {
        for (const k of ['x', 'y', 'z']) {
          if (this._multiRingGroups[k]) {
            this._multiRingGroups[k].mat.opacity = k === this.axisKey ? 1.0 : 0.28;
          }
        }
      }

      const sp = this.frame.getPlaneSpec(this.axisKey);
      const plane = new this.THREE.Plane().setFromNormalAndCoplanarPoint(sp.normal, this._anchorWorld);
      const hit = this._intersectPlane(ev.clientX, ev.clientY, plane) || hitWorld || this._anchorWorld.clone().add(sp.uAxis);
      const v0 = hit.clone().sub(this._anchorWorld);
      const startAngle = Math.atan2(v0.dot(sp.vAxis), v0.dot(sp.uAxis));

      this._drag = {
        spec: sp,
        plane,
        startAngle,
        prevAngle: startAngle,
        totalRad: 0,
        lastSnapRad: 0,
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        moved: false
      };
      this.onDragStart?.({ axisKey: this.axisKey, startWorld: this._anchorWorld.clone() });
      return true;
    }

  updateDrag(ev) {
        if (!this._drag) return false;
        const d = this._drag;
        if (Math.hypot(ev.clientX - d.startClientX, ev.clientY - d.startClientY) > 5) {
          d.moved = true;
        }
        if (!d.moved) return true;

        const hit = this._intersectPlane(ev.clientX, ev.clientY, d.plane);
        if (!hit) return true;

        const v = hit.clone().sub(this._anchorWorld);
        if (v.lengthSq() < 1e-6) return true;
        const curAngle = Math.atan2(v.dot(d.spec.vAxis), v.dot(d.spec.uAxis));

        let delta = curAngle - d.prevAngle;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        d.prevAngle = curAngle;
        d.totalRad += delta;

        let outRad = d.totalRad;
        let snapped = false;
        if (ev.ctrlKey) {
          const snapRad = Math.PI * 0.5;
          outRad = Math.round(outRad / snapRad) * snapRad;
          snapped = true;
        } else if ((ev.shiftKey || this.alwaysSnap) && this.snapDeg > 0) {
          const snapRad = (this.snapDeg * Math.PI) / 180;
          outRad = Math.round(outRad / snapRad) * snapRad;
          snapped = true;
        }

        const deltaRad = outRad - d.lastSnapRad;
        d.lastSnapRad = outRad;

        if (this._sweepMesh) {
          this._sweepMesh.visible = Math.abs(outRad) > 0.01;
          if (this._sweepMesh.visible) {
            this._sweepMesh.geometry.dispose();
            const thetaStart = outRad >= 0 ? d.startAngle : d.startAngle + outRad;
            this._sweepMesh.geometry = new this.THREE.CircleGeometry(
              this.radius * 0.92,
              40,
              thetaStart,
              Math.abs(outRad)
            );
          }
        }

        this.onDragMove?.({
          axisKey: this.axisKey,
          worldAxis: d.spec.normal.clone(),
          angleRad: outRad,
          deltaAngleRad: deltaRad,
          angleDeg: (outRad * 180) / Math.PI,
          snapped
        });
        return true;
      }
  endDrag() {
      if (!this._drag) return null;
      const d = this._drag;
      this._drag = null;
      if (this._sweepMesh) this._sweepMesh.visible = false;
      if (this.multiAxis) {
        for (const k of ['x', 'y', 'z']) {
          if (this._multiRingGroups[k]) this._multiRingGroups[k].mat.opacity = 0.85;
        }
      }

      if (!d.moved && !this.multiAxis && this.allowedAxes.length > 1) {
        const nextAxis = this.cycleAxis();
        this.onDragEnd?.({ moved: false, swappedAxis: nextAxis, axisKey: nextAxis, angleDeg: 0 });
        return d;
      }

      this.onDragEnd?.({
        moved: d.moved,
        axisKey: this.axisKey,
        angleDeg: (d.lastSnapRad * 180) / Math.PI
      });
      return d;
    }
  dismiss() {
    this._drag = null;
    if (this._sweepMesh) this._sweepMesh.visible = false;
  }

  update() {
    if (!this._drag) this._syncOrientation();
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

  _refreshRingVisibility() {
      if (!this._singleRingGroup) return;
      this._singleRingGroup.visible = !this.multiAxis;
      if (this._hubMesh) this._hubMesh.visible = !this.ringHitOnly && !this.multiAxis;
      for (const k of ['x', 'y', 'z']) {
        if (this._multiRingGroups[k]) {
          this._multiRingGroups[k].group.visible = this.multiAxis && this.allowedAxes.includes(k);
        }
      }
    }

  setRingMode({ multiAxis = false, ringHitOnly = false, scaleMult = 1.0 } = {}) {
      this.multiAxis = Boolean(multiAxis);
      this.ringHitOnly = Boolean(ringHitOnly);
      this._scaleMult = Math.max(0.4, Number(scaleMult) || 1.0);
      this._refreshRingVisibility();
      this.setVisualScale(this._visualScale);
      this._syncOrientation();
    }
}

globalThis.Dial3D = Dial3D;
if (typeof window !== 'undefined') window.Dial3D = Dial3D;
if (typeof module !== 'undefined' && module.exports) module.exports = Dial3D;
