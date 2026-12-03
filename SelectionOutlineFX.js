// ============================================================================
// SelectionOutlineFX - Temporary Actual-Mesh Group Identification & Oriented
// Bounding Cage. Flashes crisp edge contours + tinted actual silhouettes per
// member when selecting or changing a group, then smoothly bounces back to a
// clean oriented bounding box (aligned to World or Object-Local coordinates).
// ============================================================================
class SelectionOutlineFX {
  static PALETTE = [
    0x00f2fe,
    0xfbbf24,
    0x34d399,
    0xf472b6,
    0xa78bfa,
    0xfb923c
  ];

  static createOrientedBox(THREE, colorHex = 0x00f2fe) {
    const grp = new THREE.Group();
    grp.name = 'OrientedBoundingCage3D';
    grp.raycast = () => {};

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const edgesGeo = new THREE.EdgesGeometry(unitBox);
    unitBox.dispose();

    const mat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.65,
      depthTest: false,
      toneMapped: false
    });

    const wire = new THREE.LineSegments(edgesGeo, mat);
    wire.renderOrder = 22;
    wire.raycast = () => {};
    grp.add(wire);

    grp.userData = {
      isAccuDrawManipulator: true,
      isPickable: false,
      wire,
      mat,
      edgesGeo,
      updateBox(center, size, axes = null, bounceScale = 1.0, opacity = null) {
        if (center) grp.position.copy(center);
        if (size) {
          grp.scale.set(
            Math.max(0.02, size.x) * bounceScale,
            Math.max(0.02, size.y) * bounceScale,
            Math.max(0.02, size.z) * bounceScale
          );
        }
        if (axes && axes.x && axes.y && axes.z) {
          const rotMat = new THREE.Matrix4().makeBasis(axes.x, axes.y, axes.z);
          grp.quaternion.setFromRotationMatrix(rotMat);
        } else {
          grp.quaternion.identity();
        }
        if (opacity !== null && opacity !== undefined) {
          mat.opacity = opacity;
        }
      },
      dispose() {
        if (grp.parent) grp.parent.remove(grp);
        try { edgesGeo.dispose(); } catch (e) {}
        try { mat.dispose(); } catch (e) {}
      }
    };

    return grp;
  }

  constructor(THREE, scene) {
    this.THREE = THREE || globalThis.THREE;
    this.scene = scene || null;
    this._bursts = [];
  }

  _isSkipMesh(node) {
    if (!node || !node.isMesh || !node.geometry) return true;
    if (node.isSkinnedMesh) return true;
    let cur = node;
    while (cur) {
      if (!cur.visible) return true;
      if (
        cur.userData?.isAccuDrawManipulator ||
        cur.userData?.isPivotMarker ||
        cur.userData?.isInspectorHelper ||
        cur.userData?.isInspectorOverlay ||
        cur.userData?.isSupportSurfaceHighlight ||
        cur.userData?.isDjActivityRing ||
        cur.userData?.isGlass
      ) {
        return true;
      }
      cur = cur.parent;
    }
    return false;
  }

  _collectMembers(targetObj) {
    if (!targetObj) return [];
    const isGroup = Boolean(targetObj.userData?.isCustomGroup);
    const children = (targetObj.children || []).filter((c) => c && !c.userData?.isAccuDrawManipulator);

    const hasAssemblyChildren = children.filter((c) => (
      c.userData?.isCustomGroup ||
      c.userData?.isRoomPropRoot ||
      c.name?.startsWith('GlbProp_') ||
      c.name?.startsWith('CustomGroup_') ||
      c.userData?.teacupInstance ||
      c.name === 'WorkshopMicrophone3D' ||
      c.name === 'WorkshopDjControllerWrapper'
    )).length >= 2;

    if (isGroup || hasAssemblyChildren) {
      return children.map((ch, idx) => ({
        root: ch,
        color: SelectionOutlineFX.PALETTE[idx % SelectionOutlineFX.PALETTE.length]
      }));
    }

    return [{
      root: targetObj,
      color: SelectionOutlineFX.PALETTE[0]
    }];
  }

  flashObject(targetObj, opts = {}) {
    const THREE = this.THREE;
    const scene = opts.scene || this.scene;
    if (!THREE || !scene || !targetObj) return null;

    if (opts.replace !== false) {
      this.clear();
    }

    const durationSec = opts.durationSec !== undefined ? Number(opts.durationSec) : 1.25;
    const holdSec = Math.min(durationSec * 0.45, opts.holdSec !== undefined ? Number(opts.holdSec) : 0.44);
    const members = Array.isArray(opts.objects)
      ? opts.objects.map((o, idx) => ({
          root: o,
          color: SelectionOutlineFX.PALETTE[idx % SelectionOutlineFX.PALETTE.length]
        }))
      : this._collectMembers(targetObj);

    const group = new THREE.Group();
    group.name = 'SelectionOutlineBurstFX';
    group.raycast = () => {};
    scene.add(group);

    const entries = [];
    const disposables = [];
    const memberCages = [];
    const multiMember = members.length >= 2;

    for (const mem of members) {
      if (!mem.root) continue;
      mem.root.updateMatrixWorld(true);

      const shellMat = new THREE.MeshBasicMaterial({
        color: mem.color,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        depthTest: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        toneMapped: false
      });
      const edgeMat = new THREE.LineBasicMaterial({
        color: mem.color,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        toneMapped: false
      });
      disposables.push(shellMat, edgeMat);

      let meshCountForMember = 0;
      mem.root.traverse((node) => {
        if (this._isSkipMesh(node)) return;
        node.updateMatrixWorld(true);
        meshCountForMember++;

        let overlayMesh = null;
        if (node.isInstancedMesh) {
          overlayMesh = new THREE.InstancedMesh(node.geometry, shellMat, node.count);
          overlayMesh.instanceMatrix.copy(node.instanceMatrix);
          overlayMesh.instanceMatrix.needsUpdate = true;
        } else {
          overlayMesh = new THREE.Mesh(node.geometry, shellMat);
        }
        overlayMesh.matrixAutoUpdate = false;
        overlayMesh.matrix.copy(node.matrixWorld);
        overlayMesh.matrixWorldNeedsUpdate = true;
        overlayMesh.renderOrder = 30;
        overlayMesh.raycast = () => {};
        overlayMesh.userData.isAccuDrawManipulator = true;
        group.add(overlayMesh);

        let edgeLine = null;
        if (!node.isInstancedMesh) {
          const posAttr = node.geometry.attributes?.position;
          const vertCount = posAttr ? posAttr.count : 0;
          if (vertCount > 0 && vertCount <= 24000) {
            let eGeo = node.geometry.userData?._cachedOutlineEdgesGeo;
            if (!eGeo) {
              eGeo = new THREE.EdgesGeometry(node.geometry, 24);
              if (!node.geometry.userData) node.geometry.userData = {};
              node.geometry.userData._cachedOutlineEdgesGeo = eGeo;
            }
            edgeLine = new THREE.LineSegments(eGeo, edgeMat);
            edgeLine.matrixAutoUpdate = false;
            edgeLine.matrix.copy(node.matrixWorld);
            edgeLine.matrixWorldNeedsUpdate = true;
            edgeLine.renderOrder = 31;
            edgeLine.raycast = () => {};
            edgeLine.userData.isAccuDrawManipulator = true;
            group.add(edgeLine);
          }
        }

        entries.push({ src: node, overlayMesh, edgeLine });
      });

      if (multiMember && meshCountForMember > 0) {
        const subBox = new THREE.Box3().setFromObject(mem.root);
        if (!subBox.isEmpty()) {
          const cage = SelectionOutlineFX.createOrientedBox(THREE, mem.color);
          const ctr = subBox.getCenter(new THREE.Vector3());
          const sz = subBox.getSize(new THREE.Vector3());
          cage.userData.updateBox(ctr, sz, null, 1.0, 0.72);
          group.add(cage);
          memberCages.push({ root: mem.root, cage, mat: cage.userData.mat });
        }
      }
    }

    const burst = {
      group,
      entries,
      memberCages,
      disposables,
      shellMats: disposables.filter((m) => m.isMeshBasicMaterial),
      edgeMats: disposables.filter((m) => m.isLineBasicMaterial),
      elapsed: 0,
      holdSec,
      durationSec
    };

    this._bursts.push(burst);
    return burst;
  }

  update(dtSec = 0.016) {
    const THREE = this.THREE;
    if (this._bursts.length === 0) {
      return { active: false, boxScale: 1.0, boxOpacity: 0.65 };
    }

    let latestBoxScale = 1.0;
    let latestBoxOpacity = 0.65;
    let anyActive = false;

    for (let i = this._bursts.length - 1; i >= 0; i--) {
      const b = this._bursts[i];
      b.elapsed += Math.max(0.001, dtSec);

      if (b.elapsed >= b.durationSec) {
        this._disposeBurst(b);
        this._bursts.splice(i, 1);
        continue;
      }

      anyActive = true;
      for (const item of b.entries) {
        if (!item.src || !item.src.parent) continue;
        item.src.updateMatrixWorld(true);
        item.overlayMesh.matrix.copy(item.src.matrixWorld);
        item.overlayMesh.matrixWorldNeedsUpdate = true;
        if (item.edgeLine) {
          item.edgeLine.matrix.copy(item.src.matrixWorld);
          item.edgeLine.matrixWorldNeedsUpdate = true;
        }
      }

      const fadeDur = Math.max(0.05, b.durationSec - b.holdSec);
      let outlineAlpha = 1.0;
      if (b.elapsed > b.holdSec) {
        const u = Math.min(1, (b.elapsed - b.holdSec) / fadeDur);
        outlineAlpha = Math.max(0, 1.0 - Math.pow(u, 1.35));
        latestBoxScale = 1.0 + Math.sin(u * Math.PI) * 0.07 * (1.0 - u * 0.4);
        latestBoxOpacity = 0.22 + 0.48 * u;
      } else {
        latestBoxScale = 1.02;
        latestBoxOpacity = 0.22;
      }

      for (const sm of b.shellMats) sm.opacity = 0.24 * outlineAlpha;
      for (const em of b.edgeMats) em.opacity = 0.95 * outlineAlpha;

      for (const mc of b.memberCages) {
        if (mc.root && mc.root.parent && THREE) {
          const box = new THREE.Box3().setFromObject(mc.root);
          if (!box.isEmpty()) {
            mc.cage.userData.updateBox(
              box.getCenter(new THREE.Vector3()),
              box.getSize(new THREE.Vector3()),
              null,
              1.0,
              0.72 * outlineAlpha
            );
          }
        }
      }
    }

    return {
      active: anyActive,
      boxScale: latestBoxScale,
      boxOpacity: latestBoxOpacity
    };
  }

  _disposeBurst(b) {
    if (!b) return;
    if (b.group && b.group.parent) {
      b.group.parent.remove(b.group);
    }
    for (const mc of b.memberCages || []) {
      try { mc.cage?.userData?.dispose?.(); } catch (e) {}
    }
    for (const d of b.disposables || []) {
      try { d.dispose(); } catch (e) {}
    }
  }

  clear() {
    for (const b of this._bursts) {
      this._disposeBurst(b);
    }
    this._bursts = [];
  }

  dispose() {
    this.clear();
  }
}

globalThis.SelectionOutlineFX = SelectionOutlineFX;
if (typeof window !== 'undefined') window.SelectionOutlineFX = SelectionOutlineFX;
if (typeof module !== 'undefined' && module.exports) module.exports = SelectionOutlineFX;