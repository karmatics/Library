/**
 * ScaleHandles3D
 * Bounding-cage uniform + X/Y/Z axial 3D resize handles with base-grounding
 * Extracted from Library/AccuDrawManipulator.js for modular loading.
 */

class ScaleHandles3D {
  constructor(THREE, opts = {}) {
    this.THREE = THREE || globalThis.THREE;
    this.camera = opts.camera || null;
    this.domElement = opts.domElement || null;
    this.frame = opts.frame || new RelativeFrame3D(this.THREE, opts);
    this.allowNonUniform = opts.allowNonUniformScale !== false;
    this.snapScaleStep = opts.snapScaleStep !== undefined ? opts.snapScaleStep : 0.05;

    this.onDragStart = typeof opts.onDragStart === 'function' ? opts.onDragStart : null;
    this.onDragMove = typeof opts.onDragMove === 'function' ? opts.onDragMove : null;
    this.onDragEnd = typeof opts.onDragEnd === 'function' ? opts.onDragEnd : null;

    this.group = new this.THREE.Group();
    this.group.name = 'AccuDrawScaleHandles3D';
    this.group.userData.isPickable = false;

    this._visualScale = 1.0;
    this._centerWorld = new this.THREE.Vector3();
    this._halfExtents = new this.THREE.Vector3(0.10, 0.10, 0.10);
    this._cageGroup = null;
    this._wireBox = null;
    this._handles = {};
    this._hitTargets = [];
    this._tetherLine = null;
    this._tetherMat = null;
    this._drag = null;
    this._disposables = [];

    this._buildVisuals();
  }

  _buildVisuals() {
    const THREE = this.THREE;
    const cg = new THREE.Group();
    cg.renderOrder = 26;
    cg.userData.isPickable = false;

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const wireGeo = new THREE.EdgesGeometry(unitBox);
    unitBox.dispose();
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x00f2fe,
      transparent: true,
      opacity: 0.72,
      depthTest: false,
      toneMapped: false,
    });
    this._wireBox = new THREE.LineSegments(wireGeo, wireMat);
    this._wireBox.renderOrder = 25;
    this._wireBox.raycast = () => {};
    cg.add(this._wireBox);

    const handleGeo = new THREE.BoxGeometry(0.026, 0.026, 0.026);
    const cornerGeo = new THREE.OctahedronGeometry(0.020, 0);
    const hitBoxGeo = new THREE.SphereGeometry(0.036, 10, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    this._disposables.push(wireGeo, wireMat, handleGeo, cornerGeo, hitBoxGeo, hitMat);

    const makeHandle = (kind, hex, isCorner = false) => {
      const mat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.94,
        depthTest: false,
        toneMapped: false,
      });
      this._disposables.push(mat);

      const holder = new THREE.Group();
      const vis = new THREE.Mesh(isCorner ? cornerGeo : handleGeo, mat);
      vis.renderOrder = 28;
      vis.raycast = () => {};
      holder.add(vis);

      const hit = new THREE.Mesh(hitBoxGeo, hitMat);
      hit.userData.isAccuDrawManipulator = true;
      hit.userData.isPickable = false;
      hit.userData.scaleHandleKind = kind;
      holder.add(hit);

      cg.add(holder);
      this._hitTargets.push(hit);
      return { holder, vis, hit, mat, kind };
    };

    this._handles.x = makeHandle('x', 0xff334b, false);
    this._handles.y = makeHandle('y', 0x1ee87a, false);
    this._handles.z = makeHandle('z', 0x2684ff, false);
    this._handles.uniformA = makeHandle('uniform', 0xfbbf24, true);
    this._handles.uniformB = makeHandle('uniform', 0xfbbf24, true);

    this._cageGroup = cg;
    this.group.add(cg);

    const tetherGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    this._tetherMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
      toneMapped: false,
    });
    this._tetherLine = new THREE.Line(tetherGeo, this._tetherMat);
    this._tetherLine.visible = false;
    this._tetherLine.renderOrder = 29;
    this._tetherLine.raycast = () => {};
    this.group.add(this._tetherLine);
    this._disposables.push(tetherGeo, this._tetherMat);

    this._layoutHandles();
  }

  setVisualScale(s) {
    this._visualScale = Math.max(0.25, Number(s) || 1.0);
    const knobScale = Math.max(0.55, Math.min(1.6, this._visualScale));
    for (const h of Object.values(this._handles)) {
      if (h?.holder) h.holder.scale.setScalar(knobScale);
    }
  }

  setAnchorPosition(worldPos) {
    if (!worldPos) return;
    if (!this._boxSyncActive) {
      this._centerWorld.copy(worldPos);
      this._cageGroup.position.copy(worldPos);
    }
  }

  setBoxBounds(centerWorld, sizeVec) {
    this._boxSyncActive = true;
    if (centerWorld) {
      this._centerWorld.copy(centerWorld);
      this._cageGroup.position.copy(centerWorld);
    }
    if (sizeVec) {
      this._halfExtents.set(
        Math.max(0.035, sizeVec.x * 0.5),
        Math.max(0.035, sizeVec.y * 0.5),
        Math.max(0.035, sizeVec.z * 0.5)
      );
    }
    this._layoutHandles();
  }

  _layoutHandles() {
    if (!this._cageGroup || !this._wireBox) return;
    const hx = this._halfExtents.x;
    const hy = this._halfExtents.y;
    const hz = this._halfExtents.z;

    this._wireBox.scale.set(hx * 2, hy * 2, hz * 2);

    const pad = 0.018 * Math.max(0.6, Math.min(1.5, this._visualScale));
    const showAxial = this.allowNonUniform;

    this._handles.x.holder.visible = showAxial;
    this._handles.y.holder.visible = showAxial;
    this._handles.z.holder.visible = showAxial;

    this._handles.x.holder.position.set(hx + pad, 0, 0);
    this._handles.y.holder.position.set(0, hy + pad, 0);
    this._handles.z.holder.position.set(0, 0, hz + pad);

    this._handles.uniformA.holder.position.set(hx + pad * 0.85, hy + pad * 0.85, hz + pad * 0.85);
    this._handles.uniformB.holder.position.set(-(hx + pad * 0.85), hy + pad * 0.85, -(hz + pad * 0.85));
  }

  _syncOrientation() {
    if (!this._cageGroup) return;
    const axes = this.frame.getWorldAxes();
    const mat = new this.THREE.Matrix4().makeBasis(axes.x, axes.y, axes.z);
    this._cageGroup.quaternion.setFromRotationMatrix(mat);
  }

  getHitTargets() {
    if (!this.group.visible) return [];
    return this._hitTargets.filter((h) => h.parent?.visible !== false);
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

  _intersectCamPlane(clientX, clientY, anchorWorld) {
    if (!this.camera || !this.domElement) return null;
    const rect = this.domElement.getBoundingClientRect();
    const ndc = new this.THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const rc = new this.THREE.Raycaster();
    rc.setFromCamera(ndc, this.camera);
    const camDir = new this.THREE.Vector3();
    this.camera.getWorldDirection(camDir);
    const plane = new this.THREE.Plane().setFromNormalAndCoplanarPoint(camDir, anchorWorld);
    const pt = new this.THREE.Vector3();
    return rc.ray.intersectPlane(plane, pt) ? pt : null;
  }

  beginDrag(ev, hitWorld = null, opts = {}) {
    this._syncOrientation();
    const kind = opts?.hitObject?.userData?.scaleHandleKind || 'uniform';
    const center = this._centerWorld.clone();
    const axes = this.frame.getWorldAxes();

    let axisDir = axes.y;
    let startT = 0.1;
    let startCamPt = hitWorld ? hitWorld.clone() : center.clone();

    if (kind === 'x' || kind === 'y' || kind === 'z') {
      axisDir = axes[kind];
      startT = Math.max(0.03, Math.abs(this._closestTOnWorldAxis(ev.clientX, ev.clientY, center, axisDir)));
    } else {
      const pCam = this._intersectCamPlane(ev.clientX, ev.clientY, center);
      if (pCam) startCamPt = pCam;
      startT = Math.max(0.04, startCamPt.distanceTo(center));
    }

    this._drag = {
      kind,
      center,
      axisDir,
      startT,
      startCamPt,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      moved: false,
      lastFactor: 1.0,
    };

    this.onDragStart?.({ mode: kind, startWorld: center.clone() });
    return true;
  }

  updateDrag(ev) {
      if (!this._drag) return false;
      const d = this._drag;
      if (Math.hypot(ev.clientX - d.startClientX, ev.clientY - d.startClientY) > 4) {
        d.moved = true;
      }
      if (!d.moved) return true;

      let factor = 1.0;
      let endPt = d.center.clone();

      if (d.kind === 'x' || d.kind === 'y' || d.kind === 'z') {
        const curT = this._closestTOnWorldAxis(ev.clientX, ev.clientY, d.center, d.axisDir);
        const signedCur = curT;
        factor = Math.max(0.15, signedCur / Math.max(0.03, d.startT));
        endPt = d.center.clone().addScaledVector(d.axisDir, Math.max(0.02, signedCur));
      } else {
        const pCam = this._intersectCamPlane(ev.clientX, ev.clientY, d.center);
        if (pCam) {
          const curDist = pCam.distanceTo(d.center);
          const dxScreen = ev.clientX - d.startClientX;
          const dyScreen = d.startClientY - ev.clientY;
          const radialRatio = curDist / Math.max(0.04, d.startT);
          const screenRatio = Math.max(0.15, 1.0 + (dxScreen + dyScreen) / 160);
          factor = d.startT >= 0.05 ? (radialRatio * 0.7 + screenRatio * 0.3) : screenRatio;
          endPt = pCam;
        } else {
          factor = Math.max(0.15, 1.0 + (ev.clientX - d.startClientX + (d.startClientY - ev.clientY)) / 160);
        }
      }

      const wantRound = Boolean(ev.shiftKey || this.alwaysSnap);
      if (wantRound && this.snapScaleStep > 0) {
        factor = Math.max(0.15, Math.round(factor / this.snapScaleStep) * this.snapScaleStep);
      }

      d.lastFactor = factor;
      this._updateTether(d.center, endPt, d.kind);

      this.onDragMove?.({
        scaleMode: d.kind,
        factor,
        snapped: wantRound,
        worldPos: d.center.clone(),
      });
      return true;
    }
  _updateTether(ptA, ptB, kind) {
    if (!this._tetherLine) return;
    const colMap = { x: 0xff334b, y: 0x1ee87a, z: 0x2684ff, uniform: 0xfbbf24 };
    const attr = this._tetherLine.geometry.getAttribute('position');
    attr.setXYZ(0, ptA.x, ptA.y, ptA.z);
    attr.setXYZ(1, ptB.x, ptB.y, ptB.z);
    attr.needsUpdate = true;
    this._tetherMat.color.setHex(colMap[kind] || 0xfbbf24);
    this._tetherLine.visible = true;
  }

  endDrag() {
    if (!this._drag) return null;
    const d = this._drag;
    this._drag = null;
    if (this._tetherLine) this._tetherLine.visible = false;
    this.onDragEnd?.({ moved: d.moved, scaleMode: d.kind, factor: d.lastFactor });
    return d;
  }

  dismiss() {
    this._drag = null;
    if (this._tetherLine) this._tetherLine.visible = false;
  }

  update() {
    if (!this._drag) {
      this._syncOrientation();
      this._layoutHandles();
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
    this._hitTargets = [];
  }
}

globalThis.ScaleHandles3D = ScaleHandles3D;
if (typeof window !== 'undefined') window.ScaleHandles3D = ScaleHandles3D;
if (typeof module !== 'undefined' && module.exports) module.exports = ScaleHandles3D;
