/**
 * PullSurfacePointCommand
 * AccuDraw-driven surface point-pulling command with C1 tangent-preserving falloff,
 * bilateral X-mirroring, GeometryInspector grid coordinate mapping, and LLM delta export.
 */
class PullSurfacePointCommand {
  constructor(baseController, options = {}) {
    this.base = baseController;
    this.influenceRadius = options.influenceRadius !== undefined ? options.influenceRadius : 0.09;
    this.mirrorX = options.mirrorX !== undefined ? options.mirrorX : true;
    this.autoAlignNormal = options.autoAlignNormal !== undefined ? options.autoAlignNormal : true;
    this.allowSelfSnap = false;
    this.excludeGlobalSettings = true;

    this.targetMeshesProvider = typeof options.targetMeshesProvider === 'function' ? options.targetMeshesProvider : null;
    this.onBeforeCommit = typeof options.onBeforeCommit === 'function' ? options.onBeforeCommit : null;
    this.onCommit = typeof options.onCommit === 'function' ? options.onCommit : null;
    this.onDeform = typeof options.onDeform === 'function' ? options.onDeform : null;

    this._raycaster = new THREE.Raycaster();
    this._activeMesh = null;
    this._anchorWorld = null;
    this._anchorLocal = null;
    this._anchorNormalWorld = null;
    this._anchorNormalLocal = null;
    this._anchorVertIdx = -1;
    this._anchorGridInfo = null;
    this._basePositions = null;
    this._baseRestPositions = null;
    this._lastPoint = null;
    this._lastRestDelta = null;
    this._guidesGroup = null;
    this._pushedContext = false;
  }

  _getTargetMeshes() {
    if (this.targetMeshesProvider) {
      return (this.targetMeshesProvider() || []).filter((m) => m && m.isMesh && m.visible);
    }
    const out = [];
    const scene = this.base?.view?.scene;
    if (!scene) return out;
    scene.traverse((obj) => {
      if (!obj.isMesh || !obj.visible || !obj.geometry) return;
      if (
        obj.userData?.isPickable === false ||
        obj.userData?.isCompassPart ||
        obj.userData?.isWireCage ||
        obj.userData?.isInspectorOverlay ||
        obj.userData?.isInspectorHelper
      ) return;
      out.push(obj);
    });
    return out;
  }

  _raycastSurface(clientX, clientY) {
    const dom = this.base?.domElement;
    const cam = this.base?.view?.camera;
    if (!dom || !cam) return null;

    const rect = dom.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const mouse = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this._raycaster.setFromCamera(mouse, cam);
    const targets = this._getTargetMeshes();
    if (targets.length === 0) return null;

    const hits = this._raycaster.intersectObjects(targets, false);
    if (hits.length === 0) return null;
    return hits[0];
  }

  hasPickableUnderPointer(controller, event) {
    if (!event) return false;
    return Boolean(this._raycastSurface(event.clientX, event.clientY));
  }

  isMidAction() {
    return Boolean(this._activeMesh && this._anchorWorld);
  }

  onPoint(data) {
    if (!data) return;
    if (data.mode === 'click') {
      this.onMouseDown(data);
    } else if (data.mode === 'hover') {
      this.onMouseMove(data);
    }
  }

  _findNearestVertex(mesh, worldPt) {
    const pos = mesh.geometry?.attributes?.position;
    if (!pos) return { vertIdx: -1, worldPos: worldPt.clone(), localPos: worldPt.clone() };
    mesh.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
    const localHit = worldPt.clone().applyMatrix4(inv);

    let bestIdx = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i) - localHit.x;
      const dy = pos.getY(i) - localHit.y;
      const dz = pos.getZ(i) - localHit.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    const localPos = new THREE.Vector3().fromBufferAttribute(pos, bestIdx);
    const worldPos = localPos.clone().applyMatrix4(mesh.matrixWorld);
    return { vertIdx: bestIdx, localPos, worldPos };
  }

  _computeGridInfo(mesh, vertIdx) {
    const grid = mesh.geometry?.userData?.inspectorGrid || mesh.userData?.inspectorGrid;
    if (!grid || !grid.numRings || !grid.radialSegments || vertIdx < 0) return null;
    const stride = grid.radialSegments + 1;
    const ringIdx = Math.floor(vertIdx / stride);
    const segIdx = vertIdx % stride;
    const rows = 10;
    const cols = 12;
    const rT = Math.max(0, Math.min(1, ((grid.numRings - 2) - ringIdx) / Math.max(1, grid.numRings - 3)));
    const rowIdx = Math.round(rT * (rows - 1));
    const colOffset = grid.colOffset || 0;
    const relSeg = (segIdx - colOffset + grid.radialSegments) % grid.radialSegments;
    const colIdx = Math.round((relSeg / grid.radialSegments) * cols) % cols;
    const rowChar = String.fromCharCode(65 + rowIdx);
    return {
      gridId: `${rowChar}${colIdx + 1}`,
      ringIdx,
      segIdx,
      vertIdx,
    };
  }

  _getUnifiedTorsoSkinMatrix3AtVertex(mesh, vertIdx) {
    const human = this._findHumanForMesh(mesh);
    const weights = mesh.userData?.skinWeights;
    if (!human || !weights || vertIdx < 0) return null;
    const lumbar = human.joints?.lumbar;
    const thorax = human.joints?.thorax;
    if (!lumbar || !thorax) return null;

    lumbar.updateMatrix();
    thorax.updateMatrix();
    const yL = mesh.userData.yLumbar || 0;
    const yT = mesh.userData.yThorax || 0;
    const invRestL = new THREE.Matrix4().makeTranslation(0, -yL, 0);
    const invRestT = new THREE.Matrix4().makeTranslation(0, -yT, 0);
    const mLumbar = new THREE.Matrix4().multiplyMatrices(lumbar.matrix, invRestL);
    const mThoraxWorld = new THREE.Matrix4().multiplyMatrices(lumbar.matrix, thorax.matrix);
    const mThorax = new THREE.Matrix4().multiplyMatrices(mThoraxWorld, invRestT);

    const i3 = vertIdx * 3;
    const wp = weights[i3];
    const wl = weights[i3 + 1];
    const wt = weights[i3 + 2];

    const ml = mLumbar.elements;
    const mt = mThorax.elements;
    const blended = new THREE.Matrix3();
    blended.set(
      wp * 1 + wl * ml[0] + wt * mt[0], wp * 0 + wl * ml[4] + wt * mt[4], wp * 0 + wl * ml[8] + wt * mt[8],
      wp * 0 + wl * ml[1] + wt * mt[1], wp * 1 + wl * ml[5] + wt * mt[5], wp * 0 + wl * ml[9] + wt * mt[9],
      wp * 0 + wl * ml[2] + wt * mt[2], wp * 0 + wl * ml[6] + wt * mt[6], wp * 1 + wl * ml[10] + wt * mt[10]
    );
    return blended;
  }

  _findHumanForMesh(mesh) {
    let cur = mesh;
    while (cur) {
      if (cur.userData?.humanInstance) return cur.userData.humanInstance;
      cur = cur.parent;
    }
    return null;
  }

  static applyDeformationToMesh(THREE, mesh, edit, baseArray = null) {
    if (!mesh || !mesh.geometry) return false;
    const isUnified = Boolean(mesh.userData?.isUnifiedTorso && mesh.userData?.restPositions);
    const rest = isUnified ? mesh.userData.restPositions : mesh.geometry.attributes.position.array;
    const src = baseArray || new Float32Array(rest);

    const ax = edit.restAnchor[0];
    const ay = edit.restAnchor[1];
    const az = edit.restAnchor[2];
    const dx = edit.restDelta[0];
    const dy = edit.restDelta[1];
    const dz = edit.restDelta[2];
    const R = Math.max(0.01, edit.radius || 0.09);
    const R2 = R * R;
    const doMirror = Boolean(edit.mirrorX) && Math.abs(ax) > 0.008;

    const count = src.length / 3;
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const sx = src[i3];
      const sy = src[i3 + 1];
      const sz = src[i3 + 2];

      let ox = 0;
      let oy = 0;
      let oz = 0;

      const d2 = (sx - ax) * (sx - ax) + (sy - ay) * (sy - ay) + (sz - az) * (sz - az);
      if (d2 < R2) {
        const w = 0.5 * (1 + Math.cos((Math.PI * Math.sqrt(d2)) / R));
        ox += dx * w;
        oy += dy * w;
        oz += dz * w;
      }

      if (doMirror) {
        const dm2 = (sx + ax) * (sx + ax) + (sy - ay) * (sy - ay) + (sz - az) * (sz - az);
        if (dm2 < R2) {
          const wm = 0.5 * (1 + Math.cos((Math.PI * Math.sqrt(dm2)) / R));
          ox += -dx * wm;
          oy += dy * wm;
          oz += dz * wm;
        }
      }

      rest[i3] = sx + ox;
      rest[i3 + 1] = sy + oy;
      rest[i3 + 2] = sz + oz;
    }

    if (isUnified && typeof TorsoBuilder !== 'undefined') {
      let cur = mesh;
      let human = null;
      while (cur) {
        if (cur.userData?.humanInstance) { human = cur.userData.humanInstance; break; }
        cur = cur.parent;
      }
      if (human) {
        TorsoBuilder.updateUnifiedTorsoPose(THREE, human);
        return true;
      }
    }

    const posAttr = mesh.geometry.attributes.position;
    posAttr.needsUpdate = true;
    mesh.geometry.computeVertexNormals();

    const grid = mesh.geometry.userData?.inspectorGrid;
    if (grid && grid.numRings && grid.radialSegments) {
      const normals = mesh.geometry.attributes.normal;
      const stride = grid.radialSegments + 1;
      for (let i = 1; i < grid.numRings - 1; i++) {
        const i0 = i * stride;
        const iL = i * stride + grid.radialSegments;
        const nx = (normals.getX(i0) + normals.getX(iL)) * 0.5;
        const ny = (normals.getY(i0) + normals.getY(iL)) * 0.5;
        const nz = (normals.getZ(i0) + normals.getZ(iL)) * 0.5;
        const len = Math.hypot(nx, ny, nz) || 1;
        normals.setXYZ(i0, nx / len, ny / len, nz / len);
        normals.setXYZ(iL, nx / len, ny / len, nz / len);
      }
      normals.needsUpdate = true;
    }
    return true;
  }

  onMouseDown(data) {
    if (data.event && data.event.button !== 0) return;

    if (!this._activeMesh) {
      let hit = data.event ? this._raycastSurface(data.event.clientX, data.event.clientY) : null;
      if (!hit && data.point) {
        const meshes = this._getTargetMeshes();
        if (meshes.length > 0) {
          const p = new THREE.Vector3(...data.point);
          hit = { object: meshes[0], point: p, face: null };
        }
      }
      if (!hit || !hit.object) return;

      const mesh = hit.object;
      const snapPoint = data.rawPoint ? new THREE.Vector3(...data.rawPoint) : hit.point.clone();
      const nearest = this._findNearestVertex(mesh, snapPoint);

      let worldNormal = new THREE.Vector3(0, 0, 1);
      if (hit.face) {
        worldNormal.copy(hit.face.normal).transformDirection(mesh.matrixWorld).normalize();
      } else if (mesh.geometry?.attributes?.normal && nearest.vertIdx >= 0) {
        const nMat = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
        worldNormal.fromBufferAttribute(mesh.geometry.attributes.normal, nearest.vertIdx).applyMatrix3(nMat).normalize();
      }

      mesh.updateMatrixWorld(true);
      const invNorm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld).invert();
      const localNormal = worldNormal.clone().applyMatrix3(invNorm).normalize();

      this._activeMesh = mesh;
      this._anchorWorld = nearest.worldPos.clone();
      this._anchorLocal = nearest.localPos.clone();
      this._anchorNormalWorld = worldNormal.clone();
      this._anchorNormalLocal = localNormal.clone();
      this._anchorVertIdx = nearest.vertIdx;
      this._anchorGridInfo = this._computeGridInfo(mesh, nearest.vertIdx);
      this._lastPoint = nearest.worldPos.toArray();
      this._lastRestDelta = [0, 0, 0];

      if (mesh.userData?.isUnifiedTorso && mesh.userData?.restPositions) {
        this._baseRestPositions = new Float32Array(mesh.userData.restPositions);
        const i3 = nearest.vertIdx * 3;
        this._anchorRest = new THREE.Vector3(
          this._baseRestPositions[i3],
          this._baseRestPositions[i3 + 1],
          this._baseRestPositions[i3 + 2]
        );
      } else {
        this._basePositions = new Float32Array(mesh.geometry.attributes.position.array);
        this._anchorRest = nearest.localPos.clone();
      }

      if (this.onBeforeCommit) {
        this._preEditSnapshot = this.onBeforeCommit(mesh);
      }

      if (this.base?.accuDrawLogic && !this._pushedContext) {
        this.base.accuDrawLogic.pushContextState();
        this._pushedContext = true;
      }

      this.base?.setOrigin(this._anchorWorld.toArray());
      if (this.autoAlignNormal && typeof this.base?.alignToSurfaceNormal === 'function') {
        this.base.alignToSurfaceNormal(this._anchorNormalWorld.toArray());
      }
      this._updateGuides(this._anchorWorld, this._anchorNormalWorld, this._anchorWorld);
      return;
    }

    // Second click: commit the pull
    const pt = data.point || this._lastPoint;
    if (pt) {
      this._applyLivePull(pt);
    }
    this._commitPull();
  }

  onMouseMove(data) {
    if (!this._activeMesh && data.event) {
      const hit = this._raycastSurface(data.event.clientX, data.event.clientY);
      if (hit && hit.object) {
        const nearest = this._findNearestVertex(hit.object, hit.point);
        const worldNormal = hit.face
          ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
          : new THREE.Vector3(0, 0, 1);
        this._updateGuides(nearest.worldPos, worldNormal, null, hit.object);
      } else {
        this._clearGuides();
      }
      return;
    }

    if (this._activeMesh && data.point) {
      this._lastPoint = data.point.slice();
      this._applyLivePull(data.point);
    }
  }

  _applyLivePull(targetPointArr) {
    const mesh = this._activeMesh;
    if (!mesh || !this._anchorWorld) return;

    const targetWorld = new THREE.Vector3(...targetPointArr);
    const worldDelta = targetWorld.clone().sub(this._anchorWorld);

    mesh.updateMatrixWorld(true);
    const invMeshRot = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld).invert();
    let restDelta = worldDelta.clone().applyMatrix3(invMeshRot);

    if (mesh.userData?.isUnifiedTorso) {
      const skinM3 = this._getUnifiedTorsoSkinMatrix3AtVertex(mesh, this._anchorVertIdx);
      if (skinM3) {
        restDelta.applyMatrix3(skinM3.invert());
      }
    }

    this._lastRestDelta = [restDelta.x, restDelta.y, restDelta.z];

    const baseArr = mesh.userData?.isUnifiedTorso ? this._baseRestPositions : this._basePositions;
    PullSurfacePointCommand.applyDeformationToMesh(THREE, mesh, {
      restAnchor: [this._anchorRest.x, this._anchorRest.y, this._anchorRest.z],
      restDelta: this._lastRestDelta,
      radius: this.influenceRadius,
      mirrorX: this.mirrorX,
    }, baseArr);

    this._updateGuides(this._anchorWorld, this._anchorNormalWorld, targetWorld, mesh);
    if (this.onDeform) this.onDeform(mesh);
  }

  _describeAnatomicalRegion(mesh, restPos) {
    if (!mesh || !restPos) return 'surface';
    const name = mesh.name || 'mesh';
    if (name === 'torso_unified') {
      const y = restPos.y;
      const z = restPos.z;
      const x = restPos.x;
      const vBand = y < 0.07 ? 'pelvis/glute' : y < 0.22 ? 'waist/lumbar' : y < 0.38 ? 'chest/mid-back' : 'upper-chest/shoulder';
      const fb = z > 0.025 ? 'front' : z < -0.025 ? 'back' : 'side';
      const lr = Math.abs(x) < 0.025 ? 'center' : (x > 0 ? 'left' : 'right');
      return `${vBand} (${fb}-${lr})`;
    }
    return name;
  }

  _commitPull() {
    const mesh = this._activeMesh;
    const rd = this._lastRestDelta || [0, 0, 0];
    const mag = Math.hypot(rd[0], rd[1], rd[2]);

    if (mesh && mag > 1e-5) {
      const normProj = this._anchorNormalLocal
        ? rd[0] * this._anchorNormalLocal.x + rd[1] * this._anchorNormalLocal.y + rd[2] * this._anchorNormalLocal.z
        : 0;
      const editRecord = {
        mesh: mesh.name || 'mesh',
        gridId: this._anchorGridInfo?.gridId || null,
        ringIdx: this._anchorGridInfo?.ringIdx ?? null,
        segIdx: this._anchorGridInfo?.segIdx ?? null,
        vertIdx: this._anchorVertIdx,
        region: this._describeAnatomicalRegion(mesh, this._anchorRest),
        restAnchor: [+this._anchorRest.x.toFixed(4), +this._anchorRest.y.toFixed(4), +this._anchorRest.z.toFixed(4)],
        restDelta: [+rd[0].toFixed(4), +rd[1].toFixed(4), +rd[2].toFixed(4)],
        normalDelta: +normProj.toFixed(4),
        radius: +this.influenceRadius.toFixed(4),
        mirrorX: Boolean(this.mirrorX),
      };

      if (this.onCommit) {
        this.onCommit(editRecord, this._preEditSnapshot, mesh);
      }
    }

    this._finishSession(false);
  }

  _finishSession(revert) {
    const mesh = this._activeMesh;
    if (revert && mesh) {
      if (mesh.userData?.isUnifiedTorso && this._baseRestPositions) {
        mesh.userData.restPositions.set(this._baseRestPositions);
        const human = this._findHumanForMesh(mesh);
        if (human && typeof TorsoBuilder !== 'undefined') {
          TorsoBuilder.updateUnifiedTorsoPose(THREE, human);
        }
      } else if (this._basePositions && mesh.geometry?.attributes?.position) {
        mesh.geometry.attributes.position.array.set(this._basePositions);
        mesh.geometry.attributes.position.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
      }
      if (this.onDeform) this.onDeform(mesh);
    }

    if (this._pushedContext && this.base?.accuDrawLogic) {
      this.base.accuDrawLogic.popContextState();
      this._pushedContext = false;
    }

    this._activeMesh = null;
    this._anchorWorld = null;
    this._anchorLocal = null;
    this._anchorNormalWorld = null;
    this._anchorNormalLocal = null;
    this._anchorRest = null;
    this._anchorVertIdx = -1;
    this._anchorGridInfo = null;
    this._basePositions = null;
    this._baseRestPositions = null;
    this._lastPoint = null;
    this._lastRestDelta = null;
    this._preEditSnapshot = null;
    this._clearGuides();
  }

  _clearGuides() {
    if (this._guidesGroup) {
      this.base?.view?.scene?.remove(this._guidesGroup);
      this._guidesGroup.traverse((c) => {
        c.geometry?.dispose?.();
        c.material?.dispose?.();
      });
      this._guidesGroup = null;
    }
  }

  _updateGuides(centerWorld, normalWorld, pulledWorld = null, mesh = null) {
    this._clearGuides();
    const scene = this.base?.view?.scene;
    if (!scene || !centerWorld || !normalWorld) return;

    const grp = new THREE.Group();
    grp.userData.isPickable = false;
    grp.userData.isCompassPart = true;

    const ringPts = [];
    const segs = 36;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * this.influenceRadius, Math.sin(a) * this.influenceRadius, 0));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    const ringMat = new THREE.LineBasicMaterial({ color: pulledWorld ? 0xffd33d : 0x00f2fe, depthTest: false, transparent: true, opacity: 0.85 });
    const ring = new THREE.Line(ringGeo, ringMat);
    ring.position.copy(centerWorld);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normalWorld.clone().normalize());
    ring.renderOrder = 99990;
    ring.userData.isPickable = false;
    ring.userData.isCompassPart = true;
    grp.add(ring);

    const dotGeo = new THREE.SphereGeometry(0.008, 12, 10);
    const dotMat = new THREE.MeshBasicMaterial({ color: pulledWorld ? 0xffd33d : 0x00ff88, depthTest: false });
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.position.copy(pulledWorld || centerWorld);
    dot.renderOrder = 99992;
    dot.userData.isPickable = false;
    dot.userData.isCompassPart = true;
    grp.add(dot);

    if (pulledWorld) {
      const lineGeo = new THREE.BufferGeometry().setFromPoints([centerWorld.clone(), pulledWorld.clone()]);
      const lineMat = new THREE.LineBasicMaterial({ color: 0xffd33d, depthTest: false });
      const line = new THREE.Line(lineGeo, lineMat);
      line.renderOrder = 99991;
      line.userData.isPickable = false;
      line.userData.isCompassPart = true;
      grp.add(line);
    } else if (this.mirrorX && mesh && Math.abs(centerWorld.x) > 0.008) {
      const mRing = ring.clone();
      mRing.position.set(-centerWorld.x, centerWorld.y, centerWorld.z);
      const mNormal = new THREE.Vector3(-normalWorld.x, normalWorld.y, normalWorld.z).normalize();
      mRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), mNormal);
      mRing.material = ringMat.clone();
      mRing.material.opacity = 0.42;
      grp.add(mRing);
    }

    this._guidesGroup = grp;
    scene.add(grp);
  }

  reset() {
    this._finishSession(true);
  }

  dispose() {
    this.reset();
  }

  getCommandSettings() {
    return [
      {
        id: 'pullRadius',
        label: 'Sculpt Falloff Radius',
        type: 'slider',
        min: 0.02,
        max: 0.25,
        step: 0.005,
        value: this.influenceRadius,
        callback: (val) => {
          this.influenceRadius = val;
          if (this._activeMesh && this._lastPoint) this._applyLivePull(this._lastPoint);
        }
      },
      {
        id: 'pullMirrorX',
        label: 'Bilateral Symmetry (Mirror X)',
        type: 'checkbox',
        value: this.mirrorX,
        callback: (checked) => {
          this.mirrorX = checked;
          if (this._activeMesh && this._lastPoint) this._applyLivePull(this._lastPoint);
        }
      },
      {
        id: 'pullAutoNormal',
        label: 'Auto-Align AccuDraw to Normal',
        type: 'checkbox',
        value: this.autoAlignNormal,
        callback: (checked) => {
          this.autoAlignNormal = checked;
        }
      }
    ];
  }
}

globalThis.PullSurfacePointCommand = PullSurfacePointCommand;
if (typeof module !== 'undefined' && module.exports) module.exports = PullSurfacePointCommand;