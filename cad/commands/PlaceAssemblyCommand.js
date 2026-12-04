class PlaceAssemblyCommand {
  constructor(baseController) {
    this.base = baseController;
    this.state = 0; // 0 = idle, 1 = pick base P0, 2 = pick Y-axis tip P1, 3 = pick facing P2
    this.excludeGlobalSettings = true;
    this.allowSelfSnap = false;

    this.autoVerticalPlane = true;
    this.specifyFacing = true;

    this.appName = 'Assembly';
    this.buildPreviewFn = null;
    this.onPlaceFn = null;

    this.previewGroup = null;
    this.guideGroup = null;
    this.hudEl = null;

    this.naturalMinY = 0;
    this.naturalHeight = 1.0;
    this.defaultLength = 1.0;

    this.basePoint = null;
    this.topPoint = null;
    this.lockedDirY = null;
    this.lockedScale = 1.0;
    this.defaultDirZ = null;
    this.hasPushedContext = false;
  }

  startPlacing(opts = {}) {
    this.reset();
    this.appName = opts.appName || 'Assembly';
    this.buildPreviewFn = typeof opts.buildPreview === 'function' ? opts.buildPreview : null;
    this.onPlaceFn = typeof opts.onPlace === 'function' ? opts.onPlace : null;

    const THREE = globalThis.THREE;
    if (!THREE || !this.base?.view?.scene) return;

    this.previewGroup = new THREE.Group();
    this.previewGroup.name = 'PlaceAssemblyPreview';
    this.previewGroup.userData.isPickable = false;

    let inner = this.buildPreviewFn ? this.buildPreviewFn() : null;
    if (!inner) {
      const boxGeo = new THREE.BoxGeometry(0.6, 1.2, 0.6);
      boxGeo.translate(0, 0.6, 0);
      inner = new THREE.Mesh(
        boxGeo,
        new THREE.MeshBasicMaterial({ color: 0x00f2fe, wireframe: true, transparent: true, opacity: 0.6 })
      );
    }

    inner.traverse((obj) => {
      obj.userData.isPickable = false;
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          m.transparent = true;
          m.opacity = Math.min(m.opacity !== undefined ? m.opacity : 1, 0.72);
        });
      }
    });

    this.previewGroup.add(inner);
    this.previewGroup.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(this.previewGroup);
    if (!box.isEmpty()) {
      this.naturalMinY = isFinite(box.min.y) ? box.min.y : 0;
      this.naturalHeight = Math.max(0.05, box.max.y - this.naturalMinY);
    } else {
      this.naturalMinY = 0;
      this.naturalHeight = 1.0;
    }

    const isGears = this.appName.toLowerCase() === 'gears';
    this.defaultLength = isGears ? this.naturalHeight * 0.35 : this.naturalHeight;

    this.base.view.scene.add(this.previewGroup);
    this.state = 1;
    this._updateStepHud();

    const lastPt = this.base.getLastWorldPoint() || this.base.origin || [0, 0, 0];
    this._updatePreviewAt(lastPt);
  }

  onPoint(data) {
    if (!data || this.state === 0) return;
    if (data.mode === 'click') {
      this.onMouseDown(data);
    } else if (data.mode === 'hover') {
      this.onMouseMove(data);
    }
  }

  onMouseDown(data) {
    if (data.event && data.event.button !== 0) return;
    const pt = data.point;
    if (!pt) return;

    const THREE = globalThis.THREE;
    if (!THREE) return;

    if (this.state === 1) {
      this.basePoint = pt.slice();
      this.base.setOrigin(this.basePoint);

      if (this.autoVerticalPlane && this.base.accuDrawLogic) {
        if (!this.hasPushedContext) {
          this.base.accuDrawLogic.pushContextState();
          this.hasPushedContext = true;
        }
        const vertMatrix = this._computeCameraVerticalPlane(this.basePoint);
        this.base.rotationMatrix = vertMatrix;
        if (this.base.accuDraw) {
          this.base.accuDraw.setRotationAnimated(vertMatrix, 0.22);
        }
        this.base.accuDrawLogic.setRotation(vertMatrix);
        this.base.accuDrawLogic.setMode('rectangular', 'y');
      }

      this.state = 2;
      this._updateStepHud();
      this._updatePreviewAt(this.basePoint);
      return;
    }

    if (this.state === 2) {
      const p0 = new THREE.Vector3(...this.basePoint);
      const p1 = new THREE.Vector3(...pt);
      const vecY = p1.clone().sub(p0);
      const len = vecY.length();

      if (len > 0.02) {
        this.lockedDirY = vecY.divideScalar(len);
        this.lockedScale = len / this.naturalHeight;
        this.topPoint = pt.slice();
      } else {
        this.lockedDirY = new THREE.Vector3(0, 1, 0);
        this.lockedScale = this.defaultLength / this.naturalHeight;
        this.topPoint = [
          this.basePoint[0],
          this.basePoint[1] + this.defaultLength,
          this.basePoint[2],
        ];
      }

      this.defaultDirZ = this._computeDefaultDirZ(this.lockedDirY);

      if (!this.specifyFacing) {
        this._finalize(this.defaultDirZ);
        return;
      }

      if (this.base.accuDrawLogic) {
        if (!this.hasPushedContext) {
          this.base.accuDrawLogic.pushContextState();
          this.hasPushedContext = true;
        }
        const planeZ = this.lockedDirY.clone().normalize();
        const planeX = this.defaultDirZ.clone().normalize();
        const planeY = new THREE.Vector3().crossVectors(planeZ, planeX).normalize();
        const facingMatrix = [
          [planeX.x, planeX.y, planeX.z],
          [planeY.x, planeY.y, planeY.z],
          [planeZ.x, planeZ.y, planeZ.z],
        ];
        this.base.setOrigin(this.basePoint);
        this.base.rotationMatrix = facingMatrix;
        if (this.base.accuDraw) {
          this.base.accuDraw.setRotationAnimated(facingMatrix, 0.22);
        }
        this.base.accuDrawLogic.setRotation(facingMatrix);
        this.base.accuDrawLogic.setMode('polar', 'angle');
      }

      this.state = 3;
      this._updateStepHud();
      this._updatePreviewAt(pt);
      return;
    }

    if (this.state === 3) {
      const dirZ = this._computeFacingFromPoint(pt) || this.defaultDirZ;
      this._finalize(dirZ);
    }
  }

  onMouseMove(data) {
    if (!data?.point || this.state === 0) return;
    this._updatePreviewAt(data.point);
  }

  onRightClick() {
    if (this.state === 3) {
      this._finalize(this.defaultDirZ || new globalThis.THREE.Vector3(0, 0, 1));
      return;
    }
    this.reset();
  }

  _computeCameraVerticalPlane(originPt) {
    const THREE = globalThis.THREE;
    const cam = this.base?.view?.camera;
    let camToOrigin = new THREE.Vector3(0, 0, -1);
    if (cam) {
      camToOrigin.set(originPt[0] - cam.position.x, 0, originPt[2] - cam.position.z);
      if (camToOrigin.lengthSq() < 1e-6) {
        const fwd = new THREE.Vector3();
        cam.getWorldDirection(fwd);
        camToOrigin.set(fwd.x, 0, fwd.z);
      }
      if (camToOrigin.lengthSq() < 1e-6) camToOrigin.set(0, 0, -1);
      camToOrigin.normalize();
    }
    const planeZ = camToOrigin.clone().negate();
    const planeY = new THREE.Vector3(0, 1, 0);
    const planeX = new THREE.Vector3().crossVectors(planeY, planeZ).normalize();
    return [
      [planeX.x, planeX.y, planeX.z],
      [planeY.x, planeY.y, planeY.z],
      [planeZ.x, planeZ.y, planeZ.z],
    ];
  }

  _computeDefaultDirZ(dirY) {
    const THREE = globalThis.THREE;
    const cam = this.base?.view?.camera;
    const ref = new THREE.Vector3(0, 0, 1);
    if (cam) {
      cam.getWorldDirection(ref);
      ref.negate();
    }
    const proj = ref.clone().addScaledVector(dirY, -ref.dot(dirY));
    if (proj.lengthSq() > 1e-5) return proj.normalize();

    const fallback = Math.abs(dirY.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    return fallback.addScaledVector(dirY, -fallback.dot(dirY)).normalize();
  }

  _computeFacingFromPoint(pt) {
    const THREE = globalThis.THREE;
    if (!this.basePoint || !this.lockedDirY || !pt) return null;
    const p0 = new THREE.Vector3(...this.basePoint);
    const p2 = new THREE.Vector3(...pt);
    const v = p2.sub(p0);
    v.addScaledVector(this.lockedDirY, -v.dot(this.lockedDirY));
    if (v.lengthSq() < 1e-6) return null;
    return v.normalize();
  }

  _makeBasisQuaternion(dirY, dirZ) {
    const THREE = globalThis.THREE;
    const y = dirY.clone().normalize();
    const z = dirZ.clone().addScaledVector(y, -dirZ.dot(y));
    if (z.lengthSq() < 1e-6) {
      z.copy(this._computeDefaultDirZ(y));
    } else {
      z.normalize();
    }
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    const m = new THREE.Matrix4().makeBasis(x, y, z);
    return new THREE.Quaternion().setFromRotationMatrix(m);
  }

  _updatePreviewAt(pt) {
    const THREE = globalThis.THREE;
    if (!THREE || !this.previewGroup || !pt) return;

    let posVec;
    let dirY;
    let dirZ;
    let scale;
    let length;

    if (this.state === 1) {
      posVec = new THREE.Vector3(...pt);
      dirY = new THREE.Vector3(0, 1, 0);
      dirZ = this._computeDefaultDirZ(dirY);
      length = this.defaultLength;
      scale = length / this.naturalHeight;
    } else if (this.state === 2) {
      posVec = new THREE.Vector3(...this.basePoint);
      const p1 = new THREE.Vector3(...pt);
      const v = p1.sub(posVec);
      const dist = v.length();
      if (dist > 0.02) {
        dirY = v.divideScalar(dist);
        length = dist;
      } else {
        dirY = new THREE.Vector3(0, 1, 0);
        length = this.defaultLength;
      }
      dirZ = this._computeDefaultDirZ(dirY);
      scale = length / this.naturalHeight;
    } else {
      posVec = new THREE.Vector3(...this.basePoint);
      dirY = this.lockedDirY.clone();
      scale = this.lockedScale;
      length = scale * this.naturalHeight;
      dirZ = this._computeFacingFromPoint(pt) || this.defaultDirZ.clone();
    }

    const quat = this._makeBasisQuaternion(dirY, dirZ);
    const placedPos = posVec.clone().addScaledVector(dirY, -this.naturalMinY * scale);

    this.previewGroup.position.copy(placedPos);
    this.previewGroup.quaternion.copy(quat);
    this.previewGroup.scale.setScalar(scale);

    this._updateGuides(posVec, dirY, dirZ, length);
  }

  _updateGuides(p0, dirY, dirZ, length) {
    const THREE = globalThis.THREE;
    const scene = this.base?.view?.scene;
    if (!THREE || !scene) return;

    if (this.guideGroup) {
      scene.remove(this.guideGroup);
      this.disposeObject(this.guideGroup);
      this.guideGroup = null;
    }

    if (this.state < 2) return;

    const g = new THREE.Group();
    g.userData.isPickable = false;
    this.guideGroup = g;

    const tip = p0.clone().addScaledVector(dirY, length);
    const dotGeo = new THREE.SphereGeometry(Math.max(0.02, length * 0.022), 14, 12);

    const p0Mesh = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0x0088ff, depthTest: false }));
    p0Mesh.position.copy(p0);
    p0Mesh.renderOrder = 99998;
    g.add(p0Mesh);

    const p1Mesh = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0x00f2fe, depthTest: false }));
    p1Mesh.position.copy(tip);
    p1Mesh.renderOrder = 99998;
    g.add(p1Mesh);

    const yGeo = new LineGeometry();
    yGeo.setPositions([p0.x, p0.y, p0.z, tip.x, tip.y, tip.z]);
    const yMat = new LineMaterial({
      color: 0x00f2fe,
      linewidth: 3,
      dashed: true,
      dashScale: 6,
      dashSize: 0.12,
      gapSize: 0.08,
      resolution: new THREE.Vector2(window.innerWidth, window.innerHeight),
      depthTest: false,
    });
    const yLine = new Line2(yGeo, yMat);
    yLine.computeLineDistances();
    yLine.renderOrder = 99998;
    g.add(yLine);

    if (this.state === 3 && dirZ) {
      const fLen = Math.max(0.25, length * 0.45);
      const fTip = p0.clone().addScaledVector(dirZ, fLen);
      const fGeo = new LineGeometry();
      fGeo.setPositions([p0.x, p0.y, p0.z, fTip.x, fTip.y, fTip.z]);
      const fMat = new LineMaterial({
        color: 0x34d399,
        linewidth: 3,
        resolution: new THREE.Vector2(window.innerWidth, window.innerHeight),
        depthTest: false,
      });
      const fLine = new Line2(fGeo, fMat);
      fLine.renderOrder = 99998;
      g.add(fLine);

      const fDot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0x34d399, depthTest: false }));
      fDot.position.copy(fTip);
      fDot.renderOrder = 99998;
      g.add(fDot);
    }

    scene.add(g);
  }

  _finalize(dirZ) {
    const THREE = globalThis.THREE;
    const quat = this._makeBasisQuaternion(this.lockedDirY, dirZ);
    const scale = this.lockedScale;
    const length = scale * this.naturalHeight;
    const placement = {
      position: this.basePoint.slice(),
      topPoint: this.topPoint ? this.topPoint.slice() : null,
      dirY: [this.lockedDirY.x, this.lockedDirY.y, this.lockedDirY.z],
      dirZ: [dirZ.x, dirZ.y, dirZ.z],
      quaternion: quat,
      scale,
      length,
      naturalMinY: this.naturalMinY,
      naturalHeight: this.naturalHeight,
    };

    const cb = this.onPlaceFn;
    this.reset();
    if (typeof cb === 'function') {
      cb(placement);
    }
  }

  _updateStepHud() {
    const parent = this.base?.domElement?.parentElement;
    if (!parent) return;

    if (!this.hudEl) {
      this.hudEl = document.createElement('div');
      this.hudEl.style.cssText =
        'position:absolute; top:52px; left:50%; transform:translateX(-50%); z-index:130; pointer-events:none; padding:6px 14px; border-radius:999px; background:rgba(10,16,28,0.9); border:1px solid rgba(0,242,254,0.55); color:#e0faff; font-family:monospace; font-size:11px; white-space:nowrap; box-shadow:0 6px 20px rgba(0,0,0,0.45);';
      parent.appendChild(this.hudEl);
    }

    if (this.state === 1) {
      this.hudEl.textContent = `PLACE ${this.appName.toUpperCase()} [1/3]: Click base origin (P0)`;
      this.hudEl.style.display = 'block';
    } else if (this.state === 2) {
      this.hudEl.textContent = `PLACE ${this.appName.toUpperCase()} [2/3]: Draw Y-axis & height (P1) — type Y or click (T/F/S/V changes plane)`;
      this.hudEl.style.display = 'block';
    } else if (this.state === 3) {
      this.hudEl.textContent = `PLACE ${this.appName.toUpperCase()} [3/3]: Aim facing direction (P2) — or Right-Click for default`;
      this.hudEl.style.display = 'block';
    } else {
      this.hudEl.style.display = 'none';
    }
  }

  getCommandSettings() {
    return [
      {
        id: 'autoVerticalPlane',
        label: 'Auto Vertical Plane on P0',
        type: 'checkbox',
        value: this.autoVerticalPlane,
        callback: (checked) => {
          this.autoVerticalPlane = Boolean(checked);
        },
      },
      {
        id: 'specifyFacing',
        label: '3rd Point Aims Facing',
        type: 'checkbox',
        value: this.specifyFacing,
        callback: (checked) => {
          this.specifyFacing = Boolean(checked);
        },
      },
    ];
  }

  disposeObject(object) {
    if (!object) return;
    object.traverse((child) => {
      if (child.userData?._previewInstance?.destroy) {
        try { child.userData._previewInstance.destroy(); } catch (e) {}
        child.userData._previewInstance = null;
      }
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach((m) => m?.dispose?.());
        else child.material.dispose?.();
      }
    });
  }

  reset() {
    const scene = this.base?.view?.scene;
    if (this.previewGroup && scene) {
      scene.remove(this.previewGroup);
      this.disposeObject(this.previewGroup);
      this.previewGroup = null;
    }
    if (this.guideGroup && scene) {
      scene.remove(this.guideGroup);
      this.disposeObject(this.guideGroup);
      this.guideGroup = null;
    }
    if (this.hasPushedContext && this.base?.accuDrawLogic) {
      this.base.accuDrawLogic.popContextState();
      this.hasPushedContext = false;
    }
    if (this.hudEl) {
      this.hudEl.style.display = 'none';
    }
    this.state = 0;
    this.basePoint = null;
    this.topPoint = null;
    this.lockedDirY = null;
    this.defaultDirZ = null;
  }

  dispose() {
    this.reset();
    if (this.hudEl && this.hudEl.parentElement) {
      this.hudEl.parentElement.removeChild(this.hudEl);
    }
    this.hudEl = null;
  }
}

globalThis.PlaceAssemblyCommand = PlaceAssemblyCommand;
if (typeof module !== 'undefined' && module.exports) module.exports = PlaceAssemblyCommand;