/**
 * AccuDrawManipulator
 * Unified Direct-3D AccuDraw & Context-Hint Toolkit:
 *   1. AccuDrawContextHints - Generic defaults + declarative tool/object hints
 *   2. RelativeFrame3D      - Object/joint-relative orthonormal planes + sticky primary memory
 *   3. PlaneFlipper3D       - View-ranked plane disc, circle-wide hit/pop-to-cursor after grid snap
 *   4. AxisGesture3D        - Timed screen-stroke 3-axis inference with pause-to-reanchor
 *   5. Dial3D               - Reusable 3D degree dial with sweep wedge, multi-axis cycle & Shift 15° snap
 *   6. ScaleHandles3D       - Bounding-cage uniform + X/Y/Z axial 3D resize handles with base-grounding
 *   7. TwoBoneIKSolver3D    - Analytical 2-bone IK (Human limbs, Luxo lamp, articulated props)
 *   8. AccuDrawManipulator  - Unified facade + attach() helper + smart HUD for any Three.js object
 */

class AccuDrawContextHints {

  static normalize(rawHints = {}, targetObj = null) {
          const objHints = targetObj?.userData?.accuDrawHints || {};
          const h = { ...objHints, ...(rawHints || {}) };
          const defaultModes = ['planeFlip', 'dial', 'scale'];
          const allowedModes = Array.isArray(h.allowedModes) && h.allowedModes.length
            ? h.allowedModes.slice()
            : defaultModes;

          const aliasPlane = (p) => {
            if (p === 'top') return 'y';
            if (p === 'front') return 'z';
            if (p === 'side') return 'x';
            return p;
          };

          const defaultPlane = h.defaultPlane ? aliasPlane(h.defaultPlane) : null;
          const rawBias = h.planeBias && typeof h.planeBias === 'object' ? { ...h.planeBias } : {};
          const planeBias = {};
          for (const [k, v] of Object.entries(rawBias)) {
            planeBias[aliasPlane(k)] = Number(v) || 0;
          }
          if (defaultPlane && planeBias[defaultPlane] === undefined) {
            planeBias[defaultPlane] = h.defaultPlaneBias !== undefined ? Number(h.defaultPlaneBias) : 0.65;
          }

          const allowedPlanes = Array.isArray(h.allowedPlanes) && h.allowedPlanes.length
            ? h.allowedPlanes.map(aliasPlane)
            : ['x', 'y', 'z'];

          const requestedMode = (h.mode === 'free3d' || h.mode === 'axisGesture') ? 'planeFlip' : h.mode;
          const surfaceKind = h.surfaceKind || ((defaultPlane === 'z' || defaultPlane === 'x') ? 'wall' : 'floor');

          return {
            mode: requestedMode || allowedModes[0] || 'planeFlip',
            allowedModes,
            frameMode: h.frameMode === 'local' ? 'local' : 'world',
            referenceObject: h.referenceObject !== undefined ? h.referenceObject : (targetObj?.parent || null),
            objectTarget: h.objectTarget !== undefined ? h.objectTarget : (targetObj || null),
            localBasis: h.localBasis || null,
            allowedPlanes,
            customPlanes: Array.isArray(h.customPlanes) ? h.customPlanes : null,
            planeProvider: typeof h.planeProvider === 'function' ? h.planeProvider : null,
            defaultPlane,
            planeBias,
            surfaceKind,
            autoFlipAfterDrag: Boolean(h.autoFlipAfterDrag),
            cycleAllOnTap: h.cycleAllOnTap !== undefined ? Boolean(h.cycleAllOnTap) : Boolean(h.planeProvider || h.customPlanes),
            allowTranslate: h.allowTranslate !== false,
            allowRimRotate: h.allowRimRotate !== false,
            autoViewDepth: h.autoViewDepth !== false,
            gravityAware: Boolean(h.gravityAware),
            topUpOnSurface: h.topUpOnSurface !== undefined ? Boolean(h.topUpOnSurface) : Boolean(h.gravityAware && surfaceKind !== 'wall'),
            supportSurfaceRegistry: h.supportSurfaceRegistry || globalThis.SupportSurface3D?.shared || null,
            carrySupportedProps: h.carrySupportedProps !== false,
            onCarriedMoved: typeof h.onCarriedMoved === 'function' ? h.onCarriedMoved : null,
            showWidgetButtons: h.showWidgetButtons !== false,
            flashOutlineOnSelect: h.flashOutlineOnSelect !== false,
            hierarchyRoot: h.hierarchyRoot || null,
            lastPickedLeaf: h.lastPickedLeaf || null,
            onStepHierarchy: typeof h.onStepHierarchy === 'function' ? h.onStepHierarchy : null,
            onSelectHierarchyNode: typeof h.onSelectHierarchyNode === 'function' ? h.onSelectHierarchyNode : null,
            onGroupAction: typeof h.onGroupAction === 'function' ? h.onGroupAction : null,
            onMaterialAction: typeof h.onMaterialAction === 'function' ? h.onMaterialAction : null,
            onFrameModeChanged: typeof h.onFrameModeChanged === 'function' ? h.onFrameModeChanged : null,
            env: h.env || null,
            allowedAxes: Array.isArray(h.allowedAxes) && h.allowedAxes.length ? h.allowedAxes : ['y', 'x', 'z'],
            preferredDurationMs: h.preferredDurationMs !== undefined ? h.preferredDurationMs : 28000,
            discRadius: h.discRadius !== undefined ? h.discRadius : 0.14,
            triadLength: h.triadLength !== undefined ? h.triadLength : 0.16,
            dialRadius: h.dialRadius !== undefined ? h.dialRadius : 0.22,
            dialAxis: h.dialAxis || 'y',
            multiAxisDial: Boolean(h.multiAxisDial),
            snapStep: h.snapStep !== undefined ? h.snapStep : 0.025,
            snapDeg: h.snapDeg !== undefined ? h.snapDeg : 15,
            snapScaleStep: h.snapScaleStep !== undefined ? h.snapScaleStep : 0.05,
            minScale: h.minScale !== undefined ? h.minScale : 0.20,
            maxScale: h.maxScale !== undefined ? h.maxScale : 4.5,
            allowNonUniformScale: h.allowNonUniformScale !== false,
            keepGrounded: Boolean(h.keepGrounded),
            groundY: h.groundY !== undefined ? h.groundY : null,
            bounds: h.bounds || null,
            hitPoint: h.hitPoint || null,
            autoScaleWithCamera: h.autoScaleWithCamera !== false,
            cameraScaleFactor: h.cameraScaleFactor !== undefined ? h.cameraScaleFactor : 0.40,
            minVisualScale: h.minVisualScale !== undefined ? h.minVisualScale : 0.45,
            maxVisualScale: h.maxVisualScale !== undefined ? h.maxVisualScale : 2.1,
            popToCursorOnDisc: h.popToCursorOnDisc === true,
            idleDismissSec: h.idleDismissSec !== undefined ? Number(h.idleDismissSec) : 0,
            handleHitsOnly: Boolean(h.handleHitsOnly),
            allowBodyDrag: h.handleHitsOnly ? false : (h.allowBodyDrag !== false),
            showHud: Boolean(h.showHud),
            hudTitle: h.hudTitle || targetObj?.userData?.roomPropLabel || targetObj?.name || 'SmartPlane',
            extraActions: Array.isArray(h.extraActions) ? h.extraActions : [],
            snapFn: typeof h.snapFn === 'function' ? h.snapFn : null,
            clampFn: typeof h.clampFn === 'function' ? h.clampFn : null,
            kinematics: h.kinematics || { type: 'free' },
            onDragStart: typeof h.onDragStart === 'function' ? h.onDragStart : null,
            onDragMove: typeof h.onDragMove === 'function' ? h.onDragMove : null,
            onDragEnd: typeof h.onDragEnd === 'function' ? h.onDragEnd : null,
            onPlaneChanged: typeof h.onPlaneChanged === 'function' ? h.onPlaneChanged : null,
            onModeChanged: typeof h.onModeChanged === 'function' ? h.onModeChanged : null,
            onDismiss: typeof h.onDismiss === 'function' ? h.onDismiss : null,
            onIdleDismiss: typeof h.onIdleDismiss === 'function' ? h.onIdleDismiss : null
          };
        }
}

class RelativeFrame3D {

  constructor(THREE, opts = {}) {
        this.THREE = THREE || globalThis.THREE;
        this.referenceObject = opts.referenceObject || null;
        this.objectTarget = opts.objectTarget || null;
        this.frameMode = opts.frameMode === 'local' ? 'local' : 'world';
        this.allowedPlanes = Array.isArray(opts.allowedPlanes) && opts.allowedPlanes.length
          ? opts.allowedPlanes.slice()
          : ['x', 'y', 'z'];
        this.customPlanes = Array.isArray(opts.customPlanes) ? opts.customPlanes : null;
        this.planeProvider = typeof opts.planeProvider === 'function' ? opts.planeProvider : null;
        this.defaultPlane = opts.defaultPlane && this.allowedPlanes.includes(opts.defaultPlane)
          ? opts.defaultPlane
          : null;
        this.planeBias = opts.planeBias && typeof opts.planeBias === 'object' ? { ...opts.planeBias } : {};
        if (this.defaultPlane && this.planeBias[this.defaultPlane] === undefined) {
          this.planeBias[this.defaultPlane] = 0.65;
        }

        this.localBasis = opts.localBasis || {
          x: new this.THREE.Vector3(1, 0, 0),
          y: new this.THREE.Vector3(0, 1, 0),
          z: new this.THREE.Vector3(0, 0, 1),
        };

        this.preferredPlane = null;
        this.preferredPlaneAt = 0;
        this.preferredCamDir = null;
        this.preferredDurationMs = opts.preferredDurationMs !== undefined ? opts.preferredDurationMs : 28000;
      }
  setReferenceObject(obj) {
    this.referenceObject = obj || null;
  }

  setAllowedPlanes(planes) {
    if (Array.isArray(planes) && planes.length > 0) {
      this.allowedPlanes = planes.slice();
      if (this.preferredPlane && !this.allowedPlanes.includes(this.preferredPlane)) {
        this.clearPreferredPlane();
      }
    }
  }

  setLocalBasis(xVec, yVec, zVec) {
    this.localBasis = {
      x: xVec.clone().normalize(),
      y: yVec.clone().normalize(),
      z: zVec.clone().normalize(),
    };
  }

  getWorldAxes() {
      const THREE = this.THREE;
      const bx = this.localBasis.x.clone().normalize();
      const by = this.localBasis.y.clone().normalize();
      const bz = this.localBasis.z.clone().normalize();

      const activeBasisObj = this.frameMode === 'local'
        ? (this.objectTarget || this.referenceObject)
        : this.referenceObject;

      if (activeBasisObj) {
        activeBasisObj.updateMatrixWorld(true);
        const e = activeBasisObj.matrixWorld.elements;
        // Gram-Schmidt orthonormal basis extraction: stays perpendicular under arbitrary rotation + non-uniform scale
        const ox = new THREE.Vector3(e[0], e[1], e[2]);
        const oy = new THREE.Vector3(e[4], e[5], e[6]);
        if (ox.lengthSq() > 1e-8) ox.normalize(); else ox.set(1, 0, 0);
        oy.addScaledVector(ox, -oy.dot(ox));
        if (oy.lengthSq() > 1e-8) oy.normalize();
        else {
          oy.set(Math.abs(ox.y) < 0.9 ? 0 : 1, Math.abs(ox.y) < 0.9 ? 1 : 0, 0);
          oy.addScaledVector(ox, -oy.dot(ox)).normalize();
        }
        const oz = new THREE.Vector3().crossVectors(ox, oy).normalize();
        const rotMat = new THREE.Matrix4().makeBasis(ox, oy, oz);
        bx.applyMatrix4(rotMat).normalize();
        by.applyMatrix4(rotMat).normalize();
        bz.applyMatrix4(rotMat).normalize();
      }
      return { x: bx, y: by, z: bz };
    }
  getPlaneSpec(planeKey) {
      const list = this.planeProvider ? this.planeProvider() : this.customPlanes;
      if (Array.isArray(list) && list.length > 0) {
        const hit = list.find((p) => (p.key || p.axis) === planeKey) || list[0];
        if (hit && hit.normal) {
          const n = hit.normal.clone().normalize();
          let u = hit.uAxis ? hit.uAxis.clone() : null;
          if (!u || u.lengthSq() < 1e-6) {
            u = Math.abs(n.y) < 0.9 ? new this.THREE.Vector3(0, 1, 0) : new this.THREE.Vector3(1, 0, 0);
            u.crossVectors(u, n);
          }
          u.addScaledVector(n, -u.dot(n)).normalize();
          const v = hit.vAxis ? hit.vAxis.clone().normalize() : new this.THREE.Vector3().crossVectors(n, u).normalize();
          return {
            axis: hit.key || hit.axis,
            label: hit.label || String(hit.key || hit.axis).toUpperCase(),
            colorHex: hit.colorHex !== undefined ? hit.colorHex : 0x38bdf8,
            colorCss: hit.colorCss || '#38bdf8',
            normal: n,
            uAxis: u,
            vAxis: v,
            uColor: hit.uColor !== undefined ? hit.uColor : (hit.colorHex || 0x38bdf8),
            vColor: hit.vColor !== undefined ? hit.vColor : (hit.colorHex || 0x38bdf8),
            meta: hit.meta || null
          };
        }
      }

      const axes = this.getWorldAxes();
      if (planeKey === 'x') {
        return {
          axis: 'x',
          label: 'SIDE (YZ)',
          colorHex: 0xff334b,
          colorCss: '#ff4d63',
          normal: axes.x,
          uAxis: axes.y,
          vAxis: axes.z,
          uColor: 0x1ee87a,
          vColor: 0x2684ff,
        };
      }
      if (planeKey === 'y') {
        return {
          axis: 'y',
          label: 'TOP (Horiz)',
          colorHex: 0x1ee87a,
          colorCss: '#22e584',
          normal: axes.y,
          uAxis: axes.z,
          vAxis: axes.x,
          uColor: 0x2684ff,
          vColor: 0xff334b,
        };
      }
      return {
        axis: 'z',
        label: 'FRONT (XY)',
        colorHex: 0x2684ff,
        colorCss: '#38bdf8',
        normal: axes.z,
        uAxis: axes.x,
        vAxis: axes.y,
        uColor: 0xff334b,
        vColor: 0x1ee87a,
      };
    }

  rankPlanesForView(camera, worldPoint) {
      const pool = this.getPlaneKeys();
      if (!camera || !worldPoint) {
        if (this.defaultPlane && pool.includes(this.defaultPlane)) {
          return [this.defaultPlane, ...pool.filter((k) => k !== this.defaultPlane)];
        }
        return pool.slice();
      }
      const viewDir = worldPoint.clone().sub(camera.position).normalize();
      const biasMap = this.planeBias || {};
      const scores = pool.map((k) => {
        const sp = this.getPlaneSpec(k);
        const align = Math.abs(sp.normal.dot(viewDir));
        const bias = align >= 0.14 ? (Number(biasMap[k]) || 0) : -0.5;
        return { axis: k, align, score: align + bias };
      });
      scores.sort((a, b) => b.score - a.score);
      return scores.map((s) => s.axis);
    }

  setPreferredPlane(planeKey, camera = null, worldPoint = null) {
      if (!this.getPlaneKeys().includes(planeKey)) return;
      this.preferredPlane = planeKey;
      this.preferredPlaneAt = performance.now();
      if (camera && worldPoint) {
        const vd = worldPoint.clone().sub(camera.position);
        this.preferredCamDir = vd.lengthSq() > 1e-8 ? vd.normalize() : null;
      } else {
        this.preferredCamDir = null;
      }
    }
  touchPreferredPlane() {
    if (this.preferredPlane) {
      this.preferredPlaneAt = performance.now();
    }
  }

  clearPreferredPlane() {
    this.preferredPlane = null;
    this.preferredPlaneAt = 0;
    this.preferredCamDir = null;
  }

  isPreferredPlaneValid(camera = null, worldPoint = null) {
      if (!this.preferredPlane || !this.getPlaneKeys().includes(this.preferredPlane)) return false;
      if ((performance.now() - this.preferredPlaneAt) > this.preferredDurationMs) {
        this.clearPreferredPlane();
        return false;
      }
      if (camera && worldPoint && this.preferredCamDir) {
        const vd = worldPoint.clone().sub(camera.position);
        if (vd.lengthSq() > 1e-8) {
          vd.normalize();
          if (vd.dot(this.preferredCamDir) < 0.45) {
            this.clearPreferredPlane();
            return false;
          }
        }
      }
      return true;
    }
  getEffectiveRankedPlanes(camera, worldPoint) {
    const ranked = this.rankPlanesForView(camera, worldPoint);
    if (this.isPreferredPlaneValid(camera, worldPoint)) {
      return [this.preferredPlane, ...ranked.filter((k) => k !== this.preferredPlane)];
    }
    return ranked;
  }

  setPlaneProvider(providerOrList = null) {
      if (typeof providerOrList === 'function') {
        this.planeProvider = providerOrList;
        this.customPlanes = null;
      } else if (Array.isArray(providerOrList)) {
        this.planeProvider = null;
        this.customPlanes = providerOrList;
      } else {
        this.planeProvider = null;
        this.customPlanes = null;
      }
      const keys = this.getPlaneKeys();
      if (this.preferredPlane && !keys.includes(this.preferredPlane)) {
        this.clearPreferredPlane();
      }
    }

  getPlaneKeys() {
      const list = this.planeProvider ? this.planeProvider() : this.customPlanes;
      if (Array.isArray(list) && list.length > 0) {
        return list.map((p) => p.key || p.axis);
      }
      return this.allowedPlanes.length ? this.allowedPlanes : ['z', 'y', 'x'];
    }

  setFrameMode(mode = 'world') {
      this.frameMode = mode === 'local' ? 'local' : 'world';
      return this.frameMode;
    }

  toggleFrameMode() {
      return this.setFrameMode(this.frameMode === 'local' ? 'world' : 'local');
    }
}

class TwoBoneIKSolver3D {
  static solve(THREE, { rootPos, targetPos, len1, len2, poleDir, minHingeRad = 0, maxHingeRad = 2.65 }) {
    const L1 = Math.max(1e-4, len1);
    const L2 = Math.max(1e-4, len2);

    const delta = new THREE.Vector3().subVectors(targetPos, rootPos);
    const rawDist = delta.length();
    const u = rawDist > 1e-6 ? delta.clone().divideScalar(rawDist) : new THREE.Vector3(0, -1, 0);

    const minReach = Math.abs(L1 - L2) + 0.004;
    const maxReach = (L1 + L2) - 0.0015;
    const d = Math.max(minReach, Math.min(maxReach, rawDist));

    const cosAlpha = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
    const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

    const pPerp = poleDir ? poleDir.clone().addScaledVector(u, -poleDir.dot(u)) : new THREE.Vector3(0, 0, -1);
    if (pPerp.lengthSq() < 1e-6) {
      pPerp.set(Math.abs(u.z) < 0.85 ? 0 : 1, 0, Math.abs(u.z) < 0.85 ? -1 : 0);
      pPerp.addScaledVector(u, -pPerp.dot(u));
    }
    pPerp.normalize();

    const dir1 = u.clone().multiplyScalar(cosAlpha).addScaledVector(pPerp, sinAlpha).normalize();
    const midPos = rootPos.clone().addScaledVector(dir1, L1);
    const endPos = rootPos.clone().addScaledVector(u, d);
    const dir2 = endPos.clone().sub(midPos).normalize();

    const rawHinge = Math.acos(Math.max(-1, Math.min(1, dir1.dot(dir2))));
    const hingeRad = Math.max(minHingeRad, Math.min(maxHingeRad, rawHinge));

    return { midPos, endPos, dir1, dir2, polePerp: pPerp, hingeRad, clampedDist: d };
  }

  static solveHumanLimb({ THREE, human, jointName, targetWorldPos }) {
    if (!THREE || !human || !human.joints || !human.pose || !targetWorldPos) return null;

    const isArm = jointName === 'leftWrist' || jointName === 'rightWrist';
    const isLeg = jointName === 'leftAnkle' || jointName === 'rightAnkle';
    if (!isArm && !isLeg) return null;

    const side = jointName.startsWith('right') ? 'right' : 'left';
    const xSign = side === 'right' ? -1 : 1;
    const rootName = isArm ? `${side}Shoulder` : `${side}Hip`;
    const midName = isArm ? `${side}Elbow` : `${side}Knee`;
    const parentName = isArm ? 'thorax' : 'pelvis';

    const rootJoint = human.joints[rootName];
    const midJoint = human.joints[midName];
    const endJoint = human.joints[jointName];
    const parentJoint = human.joints[parentName];
    if (!rootJoint || !midJoint || !endJoint || !parentJoint) return null;

    human.rootGroup?.updateMatrixWorld(true);
    const rootScale = Math.max(0.25, human.rootGroup?.scale?.y || 1);
    const len1 = (isArm ? human.proportions.upperArmLength : human.proportions.thighLength) * rootScale;
    const len2 = (isArm ? human.proportions.forearmLength : human.proportions.shinLength) * rootScale;

    const rootPos = new THREE.Vector3();
    const midPosCur = new THREE.Vector3();
    const endPosCur = new THREE.Vector3();
    const qParentWorld = new THREE.Quaternion();
    rootJoint.getWorldPosition(rootPos);
    midJoint.getWorldPosition(midPosCur);
    endJoint.getWorldPosition(endPosCur);
    parentJoint.getWorldQuaternion(qParentWorld);

    const restPoleLocal = isArm
      ? new THREE.Vector3(xSign * 0.24, -0.18, -0.95).normalize()
      : new THREE.Vector3(xSign * 0.16, -0.08, 0.98).normalize();
    const restPoleWorld = restPoleLocal.applyQuaternion(qParentWorld).normalize();

    const chordCur = endPosCur.clone().sub(rootPos);
    let poleHint = restPoleWorld.clone();
    if (chordCur.lengthSq() > 1e-5) {
      const uCur = chordCur.normalize();
      const curElbowVec = midPosCur.clone().sub(rootPos);
      curElbowVec.addScaledVector(uCur, -curElbowVec.dot(uCur));
      if (curElbowVec.length() > 0.018 * rootScale) {
        curElbowVec.normalize();
        poleHint = curElbowVec.multiplyScalar(0.68).addScaledVector(restPoleWorld, 0.32).normalize();
      }
    }

    const D2R = Math.PI / 180;
    const R2D = 180 / Math.PI;
    const maxHingeRad = 145 * D2R;

    const solved = TwoBoneIKSolver3D.solve(THREE, {
      rootPos,
      targetPos: targetWorldPos,
      len1,
      len2,
      poleDir: poleHint,
      minHingeRad: 0,
      maxHingeRad,
    });

    const yRoot = solved.dir1.clone().negate();
    const bendPerp = solved.dir2.clone().addScaledVector(solved.dir1, -solved.dir2.dot(solved.dir1));
    let zRoot;
    if (solved.hingeRad > 0.035 && bendPerp.lengthSq() > 1e-6) {
      bendPerp.normalize();
      zRoot = isArm ? bendPerp : bendPerp.negate();
    } else {
      zRoot = isArm ? solved.polePerp.clone().negate() : solved.polePerp.clone();
    }

    const xRoot = new THREE.Vector3().crossVectors(yRoot, zRoot);
    if (xRoot.lengthSq() < 1e-6) {
      xRoot.set(1, 0, 0);
    } else {
      xRoot.normalize();
    }
    zRoot.crossVectors(xRoot, yRoot).normalize();

    const qRootWorld = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(xRoot, yRoot, zRoot)
    );
    const qLocal = qParentWorld.clone().invert().multiply(qRootWorld).normalize();

    const wrapDeg = (deg) => ((deg + 180) % 360 + 360) % 360 - 180;
    const e = new THREE.Euler().setFromQuaternion(qLocal, 'ZXY');
    const candA = {
      flex: -e.x * R2D,
      twist: wrapDeg(xSign * (e.y * R2D)),
      abduct: wrapDeg(xSign * (e.z * R2D)),
    };
    const xB = e.x >= 0 ? Math.PI - e.x : -Math.PI - e.x;
    const candB = {
      flex: -xB * R2D,
      twist: wrapDeg(xSign * ((e.y + Math.PI) * R2D)),
      abduct: wrapDeg(xSign * ((e.z + Math.PI) * R2D)),
    };

    const lims = HumanPresets.JOINT_LIMITS[rootName].axes;
    const mapLim = {};
    for (const ax of lims) mapLim[ax.key] = ax;

    const curPose = human.pose[rootName];
    const scoreCand = (c) => {
      let outPen = 0;
      for (const k of ['flex', 'abduct', 'twist']) {
        const ax = mapLim[k];
        if (!ax) continue;
        if (c[k] < ax.min) outPen += (ax.min - c[k]) * 100;
        if (c[k] > ax.max) outPen += (c[k] - ax.max) * 100;
      }
      const dist =
        Math.abs(c.flex - (curPose.flex || 0)) +
        Math.abs(c.abduct - (curPose.abduct || 0)) +
        Math.abs(c.twist - (curPose.twist || 0)) * 0.6;
      return outPen + dist;
    };

    const chosen = scoreCand(candB) < scoreCand(candA) ? candB : candA;
    const clampAxis = (k, v) => Math.max(mapLim[k].min, Math.min(mapLim[k].max, v));

    human.pose[rootName].flex = clampAxis('flex', chosen.flex);
    human.pose[rootName].abduct = clampAxis('abduct', chosen.abduct);
    human.pose[rootName].twist = clampAxis('twist', chosen.twist);
    human.pose[midName].flex = Math.max(0, Math.min(145, solved.hingeRad * R2D));

    return {
      rootName,
      midName,
      solved,
      rootPose: { ...human.pose[rootName] },
      midFlexDeg: human.pose[midName].flex,
    };
  }
}

class PlaneFlipper3D {

  constructor(THREE, opts = {}) {
        this.THREE = THREE || globalThis.THREE;
        this.camera = opts.camera || null;
        this.domElement = opts.domElement || null;
        this.frame = opts.frame || new RelativeFrame3D(this.THREE, opts);
        this.discRadius = opts.discRadius || 0.14;
        this.snapStep = opts.snapStep || 0.025;
        this.snapDeg = opts.snapDeg !== undefined ? opts.snapDeg : 15;
        this.ctrlSnapDeg = opts.ctrlSnapDeg !== undefined ? opts.ctrlSnapDeg : 90;
        this.popToCursorOnDisc = opts.popToCursorOnDisc === true;
        this.idleDismissSec = opts.idleDismissSec !== undefined ? Number(opts.idleDismissSec) : 0;
        this.autoFlipAfterDrag = Boolean(opts.autoFlipAfterDrag);
        this.cycleAllOnTap = Boolean(opts.cycleAllOnTap);
        this.allowTranslate = opts.allowTranslate !== false;
        this.allowRimRotate = opts.allowRimRotate !== false;

        this.onDragStart = typeof opts.onDragStart === 'function' ? opts.onDragStart : null;
        this.onDragMove = typeof opts.onDragMove === 'function' ? opts.onDragMove : null;
        this.onDragEnd = typeof opts.onDragEnd === 'function' ? opts.onDragEnd : null;
        this.onPlaneChanged = typeof opts.onPlaneChanged === 'function' ? opts.onPlaneChanged : null;
        this.onIdleDismiss = typeof opts.onIdleDismiss === 'function' ? opts.onIdleDismiss : null;

        this.group = new this.THREE.Group();
        this.group.name = 'AccuDrawPlaneFlipper3D';
        this.group.userData.isPickable = false;

        const keys = this.frame.getPlaneKeys();
        this.activePlane = this.frame.defaultPlane && keys.includes(this.frame.defaultPlane)
          ? this.frame.defaultPlane
          : (keys[0] || 'z');
        this.isPinned = false;
        this._visualScale = 1.0;
        this._moveStage = 0;
        this._fadeTimer = 0;
        this._fadeHoldSec = 0;
        this._fadeDurSec = 0;
        this._fadeAlpha = 1.0;
        this._hoverZone = null;
        this._drag = null;

        this._anchorWorld = new this.THREE.Vector3();
        this._liveWorld = new this.THREE.Vector3();

        this._discGroup = null;
        this._moveArrowsGroup = null;
        this._arrowHits = [];
        this._fillMat = null;
        this._rimMat = null;
        this._innerMat = null;
        this._uMat = null;
        this._vMat = null;
        this._sweepMat = null;
        this._sweepMesh = null;
        this._rimVisualGroup = null;
        this._projGroup = null;
        this._projMat = null;
        this._hitDisc = null;
        this._hitRim = null;
        this._tetherLine = null;
        this._tetherMat = null;
        this._axisGuideLine = null;
        this._axisGuideMat = null;
        this._disposables = [];

        this._buildVisuals();
      }

  _buildVisuals() {
        const THREE = this.THREE;
        const R = this.discRadius;
        const innerHitR = R * 0.78;

        const grp = new THREE.Group();
        grp.renderOrder = 25;
        grp.userData.isPickable = false;

        this._fillMat = new THREE.MeshBasicMaterial({
          color: 0x1ee87a,
          transparent: true,
          opacity: 0.13,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: false,
          toneMapped: false
        });
        this._rimMat = new THREE.MeshBasicMaterial({
          color: 0x1ee87a,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: false,
          toneMapped: false
        });
        this._innerMat = new THREE.MeshBasicMaterial({
          color: 0x1ee87a,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: false,
          toneMapped: false
        });
        this._uMat = new THREE.MeshBasicMaterial({
          color: 0x2684ff,
          transparent: true,
          opacity: 0.94,
          depthWrite: false,
          depthTest: false,
          toneMapped: false
        });
        this._vMat = new THREE.MeshBasicMaterial({
          color: 0xff334b,
          transparent: true,
          opacity: 0.94,
          depthWrite: false,
          depthTest: false,
          toneMapped: false
        });
        this._sweepMat = new THREE.MeshBasicMaterial({
          color: 0x1ee87a,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: false,
          toneMapped: false
        });
        this._disposables.push(this._fillMat, this._rimMat, this._innerMat, this._uMat, this._vMat, this._sweepMat);

        const hitDiscGeo = new THREE.CircleGeometry(innerHitR, 36);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
        this._hitDisc = new THREE.Mesh(hitDiscGeo, hitMat);
        this._hitDisc.userData.isAccuDrawManipulator = true;
        this._hitDisc.userData.isPlaneDisc = true;
        this._hitDisc.userData.isPickable = false;
        grp.add(this._hitDisc);

        const hitRimGeo = new THREE.RingGeometry(innerHitR, R * 1.12, 48);
        this._hitRim = new THREE.Mesh(hitRimGeo, hitMat);
        this._hitRim.userData.isAccuDrawManipulator = true;
        this._hitRim.userData.isPlaneRim = true;
        this._hitRim.userData.isPickable = false;
        grp.add(this._hitRim);

        const fillGeo = new THREE.CircleGeometry(R * 0.925, 64);
        const innerGeo = new THREE.RingGeometry(R * 0.45, R * 0.47, 48);
        const originGeo = new THREE.CircleGeometry(R * 0.075, 20);
        const fillMesh = new THREE.Mesh(fillGeo, this._fillMat);
        const innerMesh = new THREE.Mesh(innerGeo, this._innerMat);
        const originDot = new THREE.Mesh(originGeo, this._rimMat);
        [fillMesh, innerMesh, originDot].forEach((m) => {
          m.renderOrder = 25;
          m.raycast = () => {};
        });
        grp.add(fillMesh, innerMesh, originDot);

        const arrowsGrp = new THREE.Group();
        arrowsGrp.raycast = () => {};
        this._arrowHits = [];
        const shaftGeo = new THREE.BoxGeometry(R * 0.34, R * 0.044, R * 0.028);
        const arrowGeo = new THREE.ConeGeometry(R * 0.088, R * 0.20, 12);
        arrowGeo.rotateZ(-Math.PI * 0.5);
        const arrowHitGeo = new THREE.BoxGeometry(R * 0.56, R * 0.26, R * 0.14);

        const addMoveArrow = (dirSign, isU, mat) => {
          const shaft = new THREE.Mesh(shaftGeo, mat);
          const arrow = new THREE.Mesh(arrowGeo, mat);
          const hitBox = new THREE.Mesh(arrowHitGeo, hitMat);
          shaft.renderOrder = 27;
          arrow.renderOrder = 27;
          shaft.raycast = () => {};
          arrow.raycast = () => {};
          hitBox.userData.isAccuDrawManipulator = true;
          hitBox.userData.isPlaneArrow = true;
          hitBox.userData.planeAxis = isU ? 'u' : 'v';
          hitBox.userData.isPickable = false;

          const headCenter = R + R * 0.24;
          if (isU) {
            shaft.position.set(dirSign * R, 0, 0);
            arrow.position.set(dirSign * headCenter, 0, 0);
            hitBox.position.set(dirSign * (R + R * 0.16), 0, 0);
            if (dirSign < 0) arrow.rotation.z = Math.PI;
          } else {
            shaft.rotation.z = Math.PI * 0.5;
            shaft.position.set(0, dirSign * R, 0);
            arrow.rotation.z = dirSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
            arrow.position.set(0, dirSign * headCenter, 0);
            hitBox.rotation.z = Math.PI * 0.5;
            hitBox.position.set(0, dirSign * (R + R * 0.16), 0);
          }
          arrowsGrp.add(shaft, arrow, hitBox);
          this._arrowHits.push(hitBox);
        };
        addMoveArrow(1, true, this._uMat);
        addMoveArrow(-1, true, this._uMat);
        addMoveArrow(1, false, this._vMat);
        addMoveArrow(-1, false, this._vMat);
        arrowsGrp.visible = this.allowTranslate;
        this._moveArrowsGroup = arrowsGrp;
        grp.add(arrowsGrp);

        const rimGrp = new THREE.Group();
        rimGrp.raycast = () => {};
        const rimGeo = new THREE.RingGeometry(R * 0.925, R, 64);
        const rimMesh = new THREE.Mesh(rimGeo, this._rimMat);
        rimMesh.renderOrder = 26;
        rimMesh.raycast = () => {};
        rimGrp.add(rimMesh);

        const tickGeo = new THREE.BoxGeometry(R * 0.018, R * 0.068, R * 0.016);
        for (let i = 0; i < 24; i++) {
          if (i % 6 === 0) continue;
          const a = (i / 24) * Math.PI * 2;
          const tMesh = new THREE.Mesh(tickGeo, this._rimMat);
          const tr = R * 1.022;
          tMesh.position.set(Math.cos(a) * tr, Math.sin(a) * tr, 0);
          tMesh.rotation.z = a - Math.PI * 0.5;
          tMesh.renderOrder = 26;
          tMesh.raycast = () => {};
          rimGrp.add(tMesh);
        }

        rimGrp.visible = this.allowRimRotate;
        this._rimVisualGroup = rimGrp;
        grp.add(rimGrp);

        const sweepGeo = new THREE.CircleGeometry(R * 0.925, 48, 0, 0.001);
        this._sweepMesh = new THREE.Mesh(sweepGeo, this._sweepMat);
        this._sweepMesh.visible = false;
        this._sweepMesh.renderOrder = 25;
        this._sweepMesh.raycast = () => {};
        grp.add(this._sweepMesh);

        this._discGroup = grp;
        this.group.add(grp);

        const tetherGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(),
          new THREE.Vector3()
        ]);
        this._tetherMat = new THREE.LineBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.82,
          depthTest: false,
          toneMapped: false
        });
        this._tetherLine = new THREE.Line(tetherGeo, this._tetherMat);
        this._tetherLine.visible = false;
        this._tetherLine.renderOrder = 28;
        this._tetherLine.raycast = () => {};
        this.group.add(this._tetherLine);

        const axisGuideGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(),
          new THREE.Vector3()
        ]);
        this._axisGuideMat = new THREE.LineBasicMaterial({
          color: 0x00f2fe,
          transparent: true,
          opacity: 0.88,
          depthTest: false,
          toneMapped: false
        });
        this._axisGuideLine = new THREE.Line(axisGuideGeo, this._axisGuideMat);
        this._axisGuideLine.visible = false;
        this._axisGuideLine.renderOrder = 24;
        this._axisGuideLine.raycast = () => {};
        this.group.add(this._axisGuideLine);

        const projGrp = new THREE.Group();
        projGrp.visible = false;
        projGrp.renderOrder = 29;
        projGrp.raycast = () => {};
        this._projMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.95,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: false,
          toneMapped: false
        });
        const projDotGeo = new THREE.CircleGeometry(R * 0.055, 16);
        const projRingGeo = new THREE.RingGeometry(R * 0.11, R * 0.155, 24);
        const projDot = new THREE.Mesh(projDotGeo, this._projMat);
        const projRing = new THREE.Mesh(projRingGeo, this._rimMat);
        [projDot, projRing].forEach((m) => {
          m.renderOrder = 29;
          m.raycast = () => {};
        });
        projGrp.add(projRing, projDot);
        this._projGroup = projGrp;
        this.group.add(projGrp);

        this._disposables.push(
          hitDiscGeo, hitRimGeo, hitMat, fillGeo, innerGeo, originGeo,
          shaftGeo, arrowGeo, arrowHitGeo, rimGeo, tickGeo, sweepGeo,
          tetherGeo, this._tetherMat, axisGuideGeo, this._axisGuideMat,
          this._projMat, projDotGeo, projRingGeo
        );
      }
  setVisualScale(s) {
    this._visualScale = Math.max(0.05, Number(s) || 1.0);
    if (this._discGroup) {
      this._discGroup.scale.setScalar(this._visualScale * (this._drag ? 1.06 : 1.0));
    }
  }

  getHitTargets() {
        if (!this.group.visible || !this._discGroup?.visible || this._fadeAlpha <= 0.05) return [];
        const targets = [];
        if (this.allowTranslate && Array.isArray(this._arrowHits)) {
          for (const ah of this._arrowHits) targets.push(ah);
        }
        if (this.allowRimRotate && this._hitRim) targets.push(this._hitRim);
        if (this._hitDisc) targets.push(this._hitDisc);
        return targets;
      }
  setAnchorPosition(worldPos) {
    if (!worldPos) return;
    this._anchorWorld.copy(worldPos);
    if (!this._drag) {
      this._liveWorld.copy(worldPos);
      this._discGroup.position.copy(worldPos);
      this._syncOrientationToFrame();
    }
  }

  flipNextPlane() {
      const ranked = this.frame.getEffectiveRankedPlanes(this.camera, this._anchorWorld);
      const pool = ranked.length > 1 ? ranked : this.frame.getPlaneKeys();
      if (pool.length <= 1) return this.activePlane;
      const idx = pool.indexOf(this.activePlane);
      this.activePlane = pool[(idx + 1) % pool.length];
      this.isPinned = true;
      this.frame.setPreferredPlane(this.activePlane, this.camera, this._anchorWorld);
      this._syncOrientationToFrame();
      this._startFade(3.5, 1.0);
      this.onPlaneChanged?.(this.activePlane, this.frame.getPlaneSpec(this.activePlane));
      return this.activePlane;
    }

  _syncOrientationToFrame() {
      if (!this._discGroup) return;
      if (!this._drag && !this.isPinned) {
        const ranked = this.frame.getEffectiveRankedPlanes(this.camera, this._anchorWorld);
        this.activePlane = ranked[0];
      }
      const spec = this.frame.getPlaneSpec(this.activePlane);
      const mat = new this.THREE.Matrix4().makeBasis(spec.uAxis, spec.vAxis, spec.normal);
      this._discGroup.quaternion.setFromRotationMatrix(mat);

      if (this._fillMat) this._fillMat.color.setHex(spec.colorHex);
      if (this._rimMat) this._rimMat.color.setHex(spec.colorHex);
      if (this._innerMat) this._innerMat.color.setHex(spec.colorHex);
      if (this._sweepMat) this._sweepMat.color.setHex(spec.colorHex);
      if (this._uMat) this._uMat.color.setHex(spec.uColor || spec.colorHex);
      if (this._vMat) this._vMat.color.setHex(spec.vColor || spec.colorHex);
    }

  _applyAlpha(alpha) {
      const isDragging = Boolean(this._drag);
      const fillOp = (isDragging && this._drag.subMode === 'move')
        ? 0.24
        : (this._hoverZone === 'disc' ? 0.20 : 0.13);
      const rimOp = (isDragging && this._drag.subMode === 'rotate')
        ? 1.0
        : (this._hoverZone === 'rim' ? 1.0 : 0.86);
      if (this._fillMat) this._fillMat.opacity = fillOp * alpha;
      if (this._rimMat) this._rimMat.opacity = rimOp * alpha;
      if (this._innerMat) this._innerMat.opacity = 0.28 * alpha;
      if (this._uMat) this._uMat.opacity = (this._hoverZone === 'disc' ? 1.0 : 0.92) * alpha;
      if (this._vMat) this._vMat.opacity = (this._hoverZone === 'disc' ? 1.0 : 0.92) * alpha;
      if (this._tetherMat) this._tetherMat.opacity = 0.82 * alpha;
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
        const THREE = this.THREE;
        const ranked = this.frame.getEffectiveRankedPlanes(this.camera, this._anchorWorld);
        const top2 = ranked.length > 1 ? [ranked[0], ranked[1]] : [ranked[0], ranked[0]];
        const wasAlreadyPinned = this.isPinned;

        if (!wasAlreadyPinned || !this.frame.getPlaneKeys().includes(this.activePlane)) {
          this.activePlane = top2[0];
          this._moveStage = 0;
        }
        this.isPinned = true;
        this._cancelFade();
        this._syncOrientationToFrame();

        const fromArrow = (opts.hitObject?.userData?.isPlaneArrow && this.allowTranslate)
          ? (opts.hitObject.userData.planeAxis || 'u')
          : null;
        const fromRim = !fromArrow && Boolean(opts.fromRim || opts.hitObject?.userData?.isPlaneRim);
        const fromDisc = !fromArrow && Boolean(opts.fromDisc || opts.hitObject?.userData?.isPlaneDisc);
        const fromBody = Boolean(opts.fromBody);
        const wantRotate = !fromArrow && ((fromRim && this.allowRimRotate) || (!this.allowTranslate && this.allowRimRotate));

        if (fromBody && hitWorld && this.allowTranslate && !wantRotate) {
          this._anchorWorld.copy(hitWorld);
          this._liveWorld.copy(hitWorld);
        }

        const spec = this.frame.getPlaneSpec(this.activePlane);
        const startWorld = this._anchorWorld.clone();
        const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(spec.normal, startWorld);
        const grabHit = this._intersectPlane(ev.clientX, ev.clientY, dragPlane) || hitWorld || startWorld;

        this._discGroup.position.copy(startWorld);
        this._discGroup.scale.setScalar(this._visualScale * 1.04);

        if (wantRotate) {
          const v0 = grabHit.clone().sub(startWorld);
          const startAngle = v0.lengthSq() > 1e-8 ? Math.atan2(v0.dot(spec.vAxis), v0.dot(spec.uAxis)) : 0;
          this._drag = {
            subMode: 'rotate',
            planeKey: this.activePlane,
            spec,
            dragPlane,
            startWorld,
            startAngle,
            prevAngle: startAngle,
            hasAngle: v0.lengthSq() > 1e-8,
            totalRad: 0,
            lastSnapRad: 0,
            lastWorld: startWorld.clone(),
            startClientX: ev.clientX,
            startClientY: ev.clientY,
            lastClientX: ev.clientX,
            lastClientY: ev.clientY,
            fromRim,
            fromDisc,
            fromBody,
            fromArrow: null,
            hitWorld: hitWorld ? hitWorld.clone() : grabHit.clone(),
            wasAlreadyPinned,
            moved: false
          };
        } else {
          const rawOffset = startWorld.clone().sub(grabHit);
          const worldR = this.discRadius * this._visualScale;
          const shouldPop = !fromArrow && (
            opts.popToCursor === true ||
            (this.popToCursorOnDisc && (
              (fromDisc && rawOffset.length() > worldR * 0.14) ||
              rawOffset.length() > worldR * 0.28
            ))
          );
          const grabOffset = shouldPop ? new THREE.Vector3(0, 0, 0) : rawOffset;

          this._drag = {
            subMode: 'move',
            planeKey: this.activePlane,
            spec,
            dragPlane,
            startWorld,
            grabOffset,
            lastWorld: startWorld.clone(),
            startClientX: ev.clientX,
            startClientY: ev.clientY,
            fromRim,
            fromDisc,
            fromBody,
            fromArrow,
            hitWorld: hitWorld ? hitWorld.clone() : grabHit.clone(),
            wasAlreadyPinned,
            popped: shouldPop,
            moved: false
          };
        }

        if (this.frame.preferredPlane === this.activePlane) {
          this.frame.touchPreferredPlane();
        }
        this._applyAlpha(1.0);
        this.onDragStart?.({
          planeKey: this.activePlane,
          subMode: this._drag.subMode,
          fromBody,
          fromArrow,
          hitWorld: this._drag.hitWorld.clone(),
          startWorld: startWorld.clone(),
          popped: Boolean(this._drag.popped)
        });
        return true;
      }

  updateDrag(ev) {
          if (!this._drag) return false;
          const d = this._drag;
          if (Math.hypot(ev.clientX - d.startClientX, ev.clientY - d.startClientY) > 5) {
            d.moved = true;
          }
          if (!d.moved) return true;

          const hit = this._intersectPlane(ev.clientX, ev.clientY, d.dragPlane);
          const wantRound = Boolean(ev.shiftKey || this.alwaysSnap);

          if (d.subMode === 'rotate') {
            let delta = 0;
            const v = hit ? hit.clone().sub(d.startWorld) : null;
            if (v && v.length() > 0.012 * Math.max(0.4, this._visualScale)) {
              const curAngle = Math.atan2(v.dot(d.spec.vAxis), v.dot(d.spec.uAxis));
              if (d.hasAngle) {
                delta = curAngle - d.prevAngle;
                while (delta > Math.PI) delta -= Math.PI * 2;
                while (delta < -Math.PI) delta += Math.PI * 2;
              }
              d.prevAngle = curAngle;
              d.hasAngle = true;
            } else if (d.lastClientX !== undefined) {
              delta = ((ev.clientX - d.lastClientX) - (ev.clientY - d.lastClientY)) * 0.014;
            }
            d.lastClientX = ev.clientX;
            d.lastClientY = ev.clientY;
            d.totalRad += delta;

            let outRad = d.totalRad;
            let snapLabel = null;
            if (ev.ctrlKey && this.ctrlSnapDeg > 0) {
              const snapRad = (this.ctrlSnapDeg * Math.PI) / 180;
              outRad = Math.round(outRad / snapRad) * snapRad;
              snapLabel = `${this.ctrlSnapDeg}°`;
            } else if (wantRound && this.snapDeg > 0) {
              const snapRad = (this.snapDeg * Math.PI) / 180;
              outRad = Math.round(outRad / snapRad) * snapRad;
              snapLabel = `${this.snapDeg}°`;
            }
            const deltaAngleRad = outRad - d.lastSnapRad;
            d.lastSnapRad = outRad;

            if (this._sweepMesh) {
              this._sweepMesh.visible = Math.abs(outRad) > 0.01;
              if (this._sweepMesh.visible) {
                this._sweepMesh.geometry.dispose();
                const thetaStart = outRad >= 0 ? d.startAngle : d.startAngle + outRad;
                this._sweepMesh.geometry = new this.THREE.CircleGeometry(
                  this.discRadius * 0.925,
                  40,
                  thetaStart,
                  Math.abs(outRad)
                );
              }
            }

            this.frame.touchPreferredPlane();
            this.onDragMove?.({
              subMode: 'rotate',
              planeKey: d.planeKey,
              axisKey: d.planeKey,
              worldAxis: d.spec.normal.clone(),
              angleRad: outRad,
              deltaAngleRad,
              angleDeg: (outRad * 180) / Math.PI,
              spec: d.spec,
              snapped: Boolean(snapLabel),
              snapLabel
            });
            return true;
          }

          if (!hit) return true;
          const targetWorld = hit.clone().add(d.grabOffset);
          let deltaWorld = targetWorld.clone().sub(d.startWorld);
          let uLen = deltaWorld.dot(d.spec.uAxis);
          let vLen = deltaWorld.dot(d.spec.vAxis);
          let indexedAxis = null;

          if (d.fromArrow === 'u') {
            vLen = 0;
            indexedAxis = 'u';
          } else if (d.fromArrow === 'v') {
            uLen = 0;
            indexedAxis = 'v';
          } else if (ev.ctrlKey) {
            const zeroTol = Math.max(0.025, this.discRadius * 0.14 * this._visualScale);
            if (Math.abs(uLen) < zeroTol && Math.abs(vLen) < zeroTol) {
              uLen = 0;
              vLen = 0;
              indexedAxis = 'origin';
            } else if (Math.abs(uLen) >= Math.abs(vLen)) {
              vLen = 0;
              indexedAxis = 'u';
            } else {
              uLen = 0;
              indexedAxis = 'v';
            }
          }

          if (wantRound && this.snapStep > 0) {
            uLen = Math.round(uLen / this.snapStep) * this.snapStep;
            vLen = Math.round(vLen / this.snapStep) * this.snapStep;
          }

          if (this._axisGuideLine) {
            if (indexedAxis === 'u' || indexedAxis === 'v') {
              const gVec = indexedAxis === 'u' ? d.spec.uAxis : d.spec.vAxis;
              const gCol = indexedAxis === 'u' ? (d.spec.uColor || d.spec.colorHex) : (d.spec.vColor || d.spec.colorHex);
              const span = Math.max(1.2, this.discRadius * 8.0 * this._visualScale);
              const attr = this._axisGuideLine.geometry.getAttribute('position');
              attr.setXYZ(0, d.startWorld.x - gVec.x * span, d.startWorld.y - gVec.y * span, d.startWorld.z - gVec.z * span);
              attr.setXYZ(1, d.startWorld.x + gVec.x * span, d.startWorld.y + gVec.y * span, d.startWorld.z + gVec.z * span);
              attr.needsUpdate = true;
              this._axisGuideMat.color.setHex(gCol);
              this._axisGuideLine.visible = true;
            } else {
              this._axisGuideLine.visible = false;
            }
          }

          deltaWorld = d.spec.uAxis.clone().multiplyScalar(uLen).addScaledVector(d.spec.vAxis, vLen);
          const finalWorld = d.startWorld.clone().add(deltaWorld);
          d.lastWorld.copy(finalWorld);
          this._liveWorld.copy(finalWorld);

          this._updateTether(d.startWorld, finalWorld, d.spec.colorHex);
          if (this._projGroup) {
            this._projGroup.position.copy(finalWorld);
            this._projGroup.quaternion.copy(this._discGroup.quaternion);
            this._projGroup.scale.setScalar(this._visualScale);
            this._projGroup.visible = true;
          }
          this.frame.touchPreferredPlane();

          this.onDragMove?.({
            subMode: 'move',
            planeKey: d.planeKey,
            startWorld: d.startWorld.clone(),
            worldPos: finalWorld.clone(),
            deltaWorld,
            indexedAxis,
            spec: d.spec,
            snapped: Boolean(wantRound || ev.ctrlKey),
            popped: d.popped
          });
          return true;
        }
  endDrag() {
        if (!this._drag) return null;
        const d = this._drag;
        this._drag = null;
        this._discGroup.scale.setScalar(this._visualScale);
        if (this._tetherLine) this._tetherLine.visible = false;
        if (this._axisGuideLine) this._axisGuideLine.visible = false;
        if (this._sweepMesh) this._sweepMesh.visible = false;
        if (this._projGroup) this._projGroup.visible = false;

        const ranked = this.frame.getEffectiveRankedPlanes(this.camera, this._liveWorld);
        const pool = ranked.length > 1 ? ranked : this.frame.getPlaneKeys();
        const top2 = pool.length > 1 ? [pool[0], pool[1]] : [pool[0], pool[0]];

        const shouldTapFlip = !d.moved && !d.fromRim && !d.fromArrow && pool.length > 1 && (
          d.fromDisc || (d.fromBody && !this.allowTranslate)
        );

        if (d.moved) {
          this._moveStage++;
          this._anchorWorld.copy(this._liveWorld);
          this._discGroup.position.copy(this._anchorWorld);

          if (d.subMode === 'move' && this.autoFlipAfterDrag && top2[0] !== top2[1]) {
            this.activePlane = this.activePlane === top2[0] ? top2[1] : top2[0];
          } else {
            this.activePlane = d.planeKey;
            this.frame.setPreferredPlane(this.activePlane, this.camera, this._anchorWorld);
          }
          this.isPinned = true;
          this._syncOrientationToFrame();
          this._startFade(4.5, 1.2);

          this.onDragEnd?.({
            moved: true,
            subMode: d.subMode,
            planeKey: d.planeKey,
            nextPlaneKey: this.activePlane,
            worldPos: d.lastWorld.clone(),
            angleDeg: d.subMode === 'rotate' ? (d.lastSnapRad * 180) / Math.PI : 0
          });
        } else if (shouldTapFlip) {
          if (this.cycleAllOnTap) {
            const idx = pool.indexOf(this.activePlane);
            this.activePlane = pool[(idx + 1) % pool.length];
          } else {
            this.activePlane = this.activePlane === top2[0] ? top2[1] : top2[0];
          }
          this.isPinned = true;
          this.frame.setPreferredPlane(this.activePlane, this.camera, this._anchorWorld);
          this._syncOrientationToFrame();
          this._startFade(4.5, 1.2);

          this.onPlaneChanged?.(this.activePlane, this.frame.getPlaneSpec(this.activePlane));
          this.onDragEnd?.({
            moved: false,
            fromDisc: Boolean(d.fromDisc),
            fromBody: Boolean(d.fromBody),
            swappedToPrimary: this.activePlane
          });
        } else {
          this.isPinned = true;
          this._startFade(4.5, 1.2);
          this.onDragEnd?.({
            moved: false,
            fromBody: Boolean(d.fromBody),
            fromRim: Boolean(d.fromRim),
            fromArrow: d.fromArrow || null,
            hitWorld: d.hitWorld ? d.hitWorld.clone() : null,
            pinnedPlane: this.activePlane
          });
        }
        return d;
      }

  dismiss() {
        this.isPinned = false;
        this._moveStage = 0;
        this._drag = null;
        this._cancelFade();
        if (this._tetherLine) this._tetherLine.visible = false;
        if (this._axisGuideLine) this._axisGuideLine.visible = false;
        if (this._sweepMesh) this._sweepMesh.visible = false;
        if (this._projGroup) this._projGroup.visible = false;
        this._syncOrientationToFrame();
      }
  _updateTether(ptA, ptB, colorHex) {
    if (!this._tetherLine) return;
    if (ptA.distanceToSquared(ptB) < 1e-6) {
      this._tetherLine.visible = false;
      return;
    }
    const attr = this._tetherLine.geometry.getAttribute('position');
    attr.setXYZ(0, ptA.x, ptA.y, ptA.z);
    attr.setXYZ(1, ptB.x, ptB.y, ptB.z);
    attr.needsUpdate = true;
    this._tetherMat.color.setHex(colorHex || 0xffffff);
    this._tetherLine.visible = true;
  }

  _startFade(holdSec, fadeSec) {
      this._fadeTimer = 0;
      this._fadeAlpha = 1.0;
      this._applyAlpha(1.0);
      if (this.idleDismissSec <= 0) {
        this._fadeHoldSec = 0;
        this._fadeDurSec = 0;
        return;
      }
      this._fadeHoldSec = holdSec !== undefined ? holdSec : this.idleDismissSec;
      this._fadeDurSec = fadeSec || 1.0;
    }
  _cancelFade() {
    this._fadeTimer = 0;
    this._fadeHoldSec = 0;
    this._fadeDurSec = 0;
    this._fadeAlpha = 1.0;
    this._applyAlpha(1.0);
  }

  update(dtSec = 0.016) {
    if (!this._drag && !this.isPinned) {
      this._syncOrientationToFrame();
    }
    if (this._fadeDurSec > 0 && !this._drag && this.isPinned) {
      this._fadeTimer += dtSec;
      if (this._fadeTimer >= this._fadeHoldSec) {
        const t = (this._fadeTimer - this._fadeHoldSec) / this._fadeDurSec;
        if (t >= 1.0) {
          this.dismiss();
          this.onIdleDismiss?.();
        } else {
          this._fadeAlpha = 1.0 - t;
          this._applyAlpha(this._fadeAlpha);
        }
      }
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
    this._discLayers = {};
  }

  setAllowTranslate(allow = true) {
      this.allowTranslate = Boolean(allow);
      if (this._moveArrowsGroup) {
        this._moveArrowsGroup.visible = this.allowTranslate;
      }
    }

  setHoverZone(zone = null) {
      if (this._hoverZone === zone) return;
      this._hoverZone = zone;
      this._applyAlpha(this._fadeAlpha);
    }
}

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

class AccuDrawManipulator {

  constructor(THREE, opts = {}) {
        this.THREE = THREE || globalThis.THREE;
        this.scene = opts.scene || null;
        this.camera = opts.camera || null;
        this.domElement = opts.domElement || null;
        this.hints = AccuDrawContextHints.normalize(opts, opts.targetObject || null);
        this.mode = this.hints.mode;

        this.frame = new RelativeFrame3D(this.THREE, {
          referenceObject: this.hints.referenceObject,
          objectTarget: this.hints.objectTarget,
          frameMode: this.hints.frameMode,
          localBasis: this.hints.localBasis,
          allowedPlanes: this.hints.allowedPlanes,
          customPlanes: this.hints.customPlanes,
          planeProvider: this.hints.planeProvider,
          defaultPlane: this.hints.defaultPlane,
          planeBias: this.hints.planeBias,
          preferredDurationMs: this.hints.preferredDurationMs
        });

        this.group = new this.THREE.Group();
        this.group.name = 'AccuDrawManipulatorRoot';
        this.group.userData.isPickable = false;

        this._anchorWorld = new this.THREE.Vector3();
        this._userVisualScale = 1.0;
        this._activeFreeTool = null;
        this._widgetChips = [];
        this._chipGroup = null;

        this.planeFlipper = new PlaneFlipper3D(this.THREE, {
          camera: this.camera,
          domElement: this.domElement,
          frame: this.frame,
          discRadius: this.hints.discRadius,
          snapStep: this.hints.snapStep,
          snapDeg: this.hints.snapDeg,
          popToCursorOnDisc: this.hints.popToCursorOnDisc,
          idleDismissSec: this.hints.idleDismissSec,
          autoFlipAfterDrag: this.hints.autoFlipAfterDrag,
          cycleAllOnTap: this.hints.cycleAllOnTap,
          allowTranslate: this.hints.allowTranslate,
          allowRimRotate: this.hints.allowRimRotate,
          onDragStart: this.hints.onDragStart,
          onDragMove: this.hints.onDragMove,
          onDragEnd: this.hints.onDragEnd,
          onPlaneChanged: this.hints.onPlaneChanged,
          onIdleDismiss: this.hints.onIdleDismiss
        });

        this.axisGesture = new AxisGesture3D(this.THREE, {
          camera: this.camera,
          domElement: this.domElement,
          frame: this.frame,
          triadLength: this.hints.triadLength,
          snapStep: this.hints.snapStep,
          allowedAxes: this.hints.allowedAxes,
          onDragStart: this.hints.onDragStart,
          onDragMove: this.hints.onDragMove,
          onDragEnd: this.hints.onDragEnd
        });

        this.dial = new Dial3D(this.THREE, {
          camera: this.camera,
          domElement: this.domElement,
          frame: this.frame,
          dialRadius: this.hints.dialRadius,
          dialAxis: this.hints.dialAxis,
          allowedAxes: this.hints.allowedAxes,
          snapDeg: this.hints.snapDeg,
          multiAxis: this.hints.multiAxisDial,
          ringHitOnly: true,
          onDragStart: this.hints.onDragStart,
          onDragMove: this.hints.onDragMove,
          onDragEnd: this.hints.onDragEnd
        });

        this.scaleHandles = new ScaleHandles3D(this.THREE, {
          camera: this.camera,
          domElement: this.domElement,
          frame: this.frame,
          allowNonUniformScale: this.hints.allowNonUniformScale,
          snapScaleStep: this.hints.snapScaleStep,
          onDragStart: this.hints.onDragStart,
          onDragMove: this.hints.onDragMove,
          onDragEnd: this.hints.onDragEnd
        });

        this.group.add(
          this.planeFlipper.group,
          this.axisGesture.group,
          this.dial.group,
          this.scaleHandles.group
        );
        if (this.scene && opts.autoAttach !== false) {
          this.scene.add(this.group);
        }

        this.setMode(this.mode);
      }

  static attach(threeCtx, targetObject, rawHints = {}) {
                  const THREE = threeCtx.THREE || globalThis.THREE;
                  const scene = threeCtx.scene;
                  const camera = threeCtx.camera;
                  const dom = threeCtx.domElement || threeCtx.renderer?.domElement;
                  const controls = threeCtx.controls || null;
                  if (!THREE || !scene || !camera || !dom || !targetObject) return null;

                  const hints = AccuDrawContextHints.normalize(rawHints, targetObject);
                  targetObject.updateMatrixWorld(true);

                  if (!targetObject.userData) targetObject.userData = {};
                  if (!targetObject.userData._origRoomTransform) {
                    targetObject.userData._origRoomTransform = {
                      position: targetObject.position.clone(),
                      quaternion: targetObject.quaternion.clone(),
                      scale: targetObject.scale.clone()
                    };
                  }

                  let manip = null;

                  const getBoxAxes = () => {
                    if (manip && manip.frame.frameMode === 'local') {
                      return manip.frame.getWorldAxes();
                    }
                    return {
                      x: new THREE.Vector3(1, 0, 0),
                      y: new THREE.Vector3(0, 1, 0),
                      z: new THREE.Vector3(0, 0, 1)
                    };
                  };

                  const measureBounds = () => {
                    targetObject.updateMatrixWorld(true);
                    const b = new THREE.Box3().setFromObject(targetObject);
                    const axes = getBoxAxes();
                    if (b.isEmpty()) {
                      const wp = new THREE.Vector3();
                      targetObject.getWorldPosition(wp);
                      return { box: b, center: wp, size: new THREE.Vector3(0.14, 0.14, 0.14), axes };
                    }
                    const center = b.getCenter(new THREE.Vector3());
                    const size = b.getSize(new THREE.Vector3());
                    if (manip && manip.frame.frameMode === 'local') {
                      let minU = Infinity, maxU = -Infinity;
                      let minV = Infinity, maxV = -Infinity;
                      let minW = Infinity, maxW = -Infinity;
                      const vTmp = new THREE.Vector3();
                      let hasMesh = false;
                      targetObject.traverse((n) => {
                        if (!n.isMesh || !n.geometry || n.userData?.isAccuDrawManipulator) return;
                        if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
                        const gb = n.geometry.boundingBox;
                        if (!gb || gb.isEmpty()) return;
                        hasMesh = true;
                        n.updateMatrixWorld(true);
                        for (let ix = 0; ix < 2; ix++) {
                          for (let iy = 0; iy < 2; iy++) {
                            for (let iz = 0; iz < 2; iz++) {
                              vTmp.set(
                                ix ? gb.max.x : gb.min.x,
                                iy ? gb.max.y : gb.min.y,
                                iz ? gb.max.z : gb.min.z
                              ).applyMatrix4(n.matrixWorld);
                              const u = vTmp.dot(axes.x);
                              const v = vTmp.dot(axes.y);
                              const w = vTmp.dot(axes.z);
                              if (u < minU) minU = u; if (u > maxU) maxU = u;
                              if (v < minV) minV = v; if (v > maxV) maxV = v;
                              if (w < minW) minW = w; if (w > maxW) maxW = w;
                            }
                          }
                        }
                      });
                      if (hasMesh && Number.isFinite(minU)) {
                        const oCenter = new THREE.Vector3()
                          .addScaledVector(axes.x, (minU + maxU) * 0.5)
                          .addScaledVector(axes.y, (minV + maxV) * 0.5)
                          .addScaledVector(axes.z, (minW + maxW) * 0.5);
                        const oSize = new THREE.Vector3(
                          Math.max(0.05, maxU - minU),
                          Math.max(0.05, maxV - minV),
                          Math.max(0.05, maxW - minW)
                        );
                        return { box: b, center: oCenter, size: oSize, axes };
                      }
                    }
                    return { box: b, center, size, axes };
                  };

                  let anchorLocalOffset = null;
                  const setAnchorFromWorldPoint = (worldPt) => {
                    if (!worldPt) return;
                    targetObject.updateMatrixWorld(true);
                    anchorLocalOffset = targetObject.worldToLocal(worldPt.clone());
                  };
                  if (hints.hitPoint) {
                    setAnchorFromWorldPoint(hints.hitPoint);
                  }

                  const getAnchorForMode = (modeName) => {
                    if (modeName === 'scale') {
                      return measureBounds().center;
                    }
                    targetObject.updateMatrixWorld(true);
                    if (anchorLocalOffset) {
                      return anchorLocalOffset.clone().applyMatrix4(targetObject.matrixWorld);
                    }
                    const wp = new THREE.Vector3();
                    targetObject.getWorldPosition(wp);
                    if (targetObject.children?.length > 0) {
                      const b = measureBounds();
                      if (!b.box.isEmpty()) {
                        return new THREE.Vector3(b.center.x, wp.y + Math.min(0.28, b.size.y * 0.45), b.center.z);
                      }
                    }
                    return wp;
                  };

                  const undoStack = [];
                  const captureSnap = () => ({
                    pos: targetObject.position.clone(),
                    quat: targetObject.quaternion.clone(),
                    scale: targetObject.scale.clone()
                  });
                  const applySnap = (s) => {
                    if (!s) return;
                    targetObject.position.copy(s.pos);
                    targetObject.quaternion.copy(s.quat);
                    targetObject.scale.copy(s.scale);
                    targetObject.updateMatrixWorld(true);
                  };

                  let gravityEnabled = Boolean(hints.gravityAware);
                  let surfaceKind = hints.surfaceKind || 'floor';
                  let dragStartPos = null;
                  let dragStartQuat = null;
                  let dragStartScale = null;
                  let dragStartSnap = null;
                  let dragStartMinY = 0;
                  let dragStartBottomOffset = 0;
                  let dragStartCenterOffsetX = 0;
                  let dragStartCenterOffsetZ = 0;
                  let dragStartCenterOffset = new THREE.Vector3();
                  let dragStartHalfDepth = 0.04;
                  let dragStartAnchor = null;
                  let activeSurfaceLabel = null;
                  let carryingCount = 0;
                  let hudRefs = null;
                  let activePointerId = null;
                  let rmbDown = null;
                  let suppressContextMenuUntil = 0;
                  let isDisposed = false;
                  let lastHoverAt = 0;
                  let ownCursorActive = false;
                  let hoveredChip = null;
                  let lastHudTrackKey = '';
                  let isDraggingHud = false;
                  let latestBoxMetrics = null;
                  let lastBoxBounce = 1.0;
                  let lastBoxOpacity = 0.65;
                  let kchScope = null;

                  const CHIPS_VIS_KEY = 'accudraw_chips_visible_v1';
                  const loadChipsVisible = () => {
                    if (AccuDrawManipulator._savedChipsVisible !== undefined) {
                      return Boolean(AccuDrawManipulator._savedChipsVisible);
                    }
                    try {
                      const raw = localStorage.getItem(CHIPS_VIS_KEY);
                      const v = raw === null ? true : raw !== 'false';
                      AccuDrawManipulator._savedChipsVisible = v;
                      return v;
                    } catch (e) {
                      return true;
                    }
                  };
                  const saveChipsVisible = (val) => {
                    AccuDrawManipulator._savedChipsVisible = Boolean(val);
                    try { localStorage.setItem(CHIPS_VIS_KEY, val ? 'true' : 'false'); } catch (e) {}
                  };
                  let chipsVisible = loadChipsVisible();

                  const tentSnap = (typeof globalThis.TentativeSnap3D !== 'undefined')
                    ? new globalThis.TentativeSnap3D(THREE, scene, { camera, domElement: dom })
                    : null;
                  let placeActive = false;
                  let placeLockedSnap = null;
                  let placeStartSnap = null;
                  let placePlane = null;
                  let placeSpec = null;
                  let dragTentativeSnap = null;

                  const HUD_OFFSET_KEY = 'accudraw_hud_offset_v1';
                  const loadSavedHudOffset = () => {
                    if (AccuDrawManipulator._savedHudOffset) return AccuDrawManipulator._savedHudOffset;
                    try {
                      const raw = localStorage.getItem(HUD_OFFSET_KEY);
                      if (raw) {
                        const parsed = JSON.parse(raw);
                        if (Number.isFinite(parsed?.dx) && Number.isFinite(parsed?.dy)) {
                          AccuDrawManipulator._savedHudOffset = { dx: parsed.dx, dy: parsed.dy };
                          return AccuDrawManipulator._savedHudOffset;
                        }
                      }
                    } catch (e) {}
                    return null;
                  };
                  const saveHudOffset = (offset) => {
                    AccuDrawManipulator._savedHudOffset = offset;
                    try {
                      if (offset) localStorage.setItem(HUD_OFFSET_KEY, JSON.stringify(offset));
                      else localStorage.removeItem(HUD_OFFSET_KEY);
                    } catch (e) {}
                  };

                  const syncChipVisibility = () => {
                    if (!manip?._chipGroup) return;
                    const isMovingNow = Boolean(manip.isDragging?.() || placeActive);
                    manip._chipGroup.visible = Boolean(chipsVisible && !isMovingNow);
                  };

                  const setChipsVisible = (nextVal) => {
                    chipsVisible = Boolean(nextVal);
                    saveChipsVisible(chipsVisible);
                    syncChipVisibility();
                    if (chipsVisible) {
                      manip.refreshWidgetChips?.();
                      manip._layoutWidgetChips?.();
                    }
                    updateHudReadout(chipsVisible ? '🏷️ Compass chips shown beside SmartPlane' : '🏷️ Compass chips hidden (use HUD button to restore)');
                  };

                  const clampWorldWithBounds = (pt) => {
                    const b = hints.bounds;
                    if (!b) return pt;
                    if (b.minX !== undefined) pt.x = Math.max(b.minX, pt.x);
                    if (b.maxX !== undefined) pt.x = Math.min(b.maxX, pt.x);
                    if (b.minY !== undefined) pt.y = Math.max(b.minY, pt.y);
                    if (b.maxY !== undefined) pt.y = Math.min(b.maxY, pt.y);
                    if (b.minZ !== undefined) pt.z = Math.max(b.minZ, pt.z);
                    if (b.maxZ !== undefined) pt.z = Math.min(b.maxZ, pt.z);
                    return pt;
                  };

                  const applyOrientedBoxState = (bounceScale = lastBoxBounce, opacity = lastBoxOpacity) => {
                    if (!manip?._selectionBoxHelper || !latestBoxMetrics) return;
                    const showBox = !latestBoxMetrics.box.isEmpty() && manip.mode !== 'scale';
                    manip._selectionBoxHelper.visible = showBox;
                    if (!showBox) return;
                    if (manip._selectionBoxHelper.userData?.updateBox) {
                      manip._selectionBoxHelper.userData.updateBox(
                        latestBoxMetrics.center,
                        latestBoxMetrics.size,
                        latestBoxMetrics.axes,
                        bounceScale,
                        opacity
                      );
                    } else {
                      manip._selectionBoxHelper.box.copy(latestBoxMetrics.box);
                    }
                  };

                  const syncVisualAnchors = (updateDepth = false) => {
                    if (!manip) return;
                    const m = measureBounds();
                    latestBoxMetrics = m;
                    manip.scaleHandles.setBoxBounds(m.center, m.size);
                    applyOrientedBoxState(lastBoxBounce, lastBoxOpacity);
                    const anchor = getAnchorForMode(manip.mode);
                    manip.planeFlipper.setAnchorPosition(anchor);
                    manip.axisGesture.setAnchorPosition(anchor);
                    manip.dial.setAnchorPosition(anchor);
                    manip._anchorWorld.copy(manip.mode === 'scale' ? m.center : anchor);
                    if (updateDepth) {
                      manip._applyViewDepth(manip._anchorWorld);
                    }
                  };

                  const setPlaneAxisDirect = (axisKey) => {
                    if (!manip || manip.mode !== 'planeFlip') return;
                    const keys = manip.frame.getPlaneKeys();
                    if (!keys.includes(axisKey)) return;
                    manip.planeFlipper.activePlane = axisKey;
                    manip.planeFlipper.isPinned = true;
                    manip.frame.setPreferredPlane(axisKey, camera, manip._anchorWorld);
                    manip.planeFlipper._syncOrientationToFrame();
                    const spec = manip.frame.getPlaneSpec(axisKey);
                    if (placeActive) {
                      placeSpec = spec;
                      placePlane = new THREE.Plane().setFromNormalAndCoplanarPoint(spec.normal, dragStartAnchor);
                    }
                    manip.refreshWidgetChips?.();
                    updateHudReadout(`Plane → ${spec.label}`);
                    hints.onPlaneChanged?.(axisKey, spec);
                  };

                  const toggleFrameModeAction = () => {
                    if (!manip) return;
                    const next = manip.frame.toggleFrameMode();
                    manip.planeFlipper.isPinned = false;
                    syncVisualAnchors(false);
                    if (placeActive) {
                      placeSpec = manip.frame.getPlaneSpec(manip.planeFlipper.activePlane);
                      placePlane = new THREE.Plane().setFromNormalAndCoplanarPoint(placeSpec.normal, dragStartAnchor);
                    }
                    manip.refreshWidgetChips?.();
                    manip.flashOutline?.({ durationSec: 0.95, holdSec: 0.30 });
                    hints.onFrameModeChanged?.(next);
                    updateHudReadout(`Frame: ${next === 'local' ? '📐 Object-Local (Oriented Box)' : '🌍 World (Axis Box)'}`);
                  };

                  const toggleGravityAction = () => {
                    gravityEnabled = !gravityEnabled;
                    if (gravityEnabled && hints.supportSurfaceRegistry) {
                      undoStack.push(captureSnap());
                      const surf = hints.supportSurfaceRegistry.seatObjectOnSurface(targetObject, {
                        surfaceKind,
                        topUp: surfaceKind !== 'wall' && hints.topUpOnSurface,
                        fallbackFloorY: hints.groundY !== null ? hints.groundY : 0.0,
                        THREE
                      });
                      activeSurfaceLabel = surf?.label || (surfaceKind === 'wall' ? 'Wall' : 'Surface');
                      syncVisualAnchors(true);
                      hints.onDragMove?.({});
                      hints.onDragEnd?.({ moved: true });
                    }
                    manip.refreshWidgetChips?.();
                    updateHudReadout(gravityEnabled
                      ? (surfaceKind === 'wall' ? `🧲 Wall Stick ON (${activeSurfaceLabel || 'Seated'})` : `⚖️ Gravity ON (${activeSurfaceLabel || 'Seated'})`)
                      : '☁️ Surface Stick OFF (Free Float)');
                  };

                  const updateHudReadout = (extraText = null) => {
                    if (!hudRefs || !manip) return;
                    const planeSpec = manip.frame.getPlaneSpec(manip.planeFlipper.activePlane);
                    const frameTag = manip.frame.frameMode === 'local' ? 'LOC' : 'WLD';
                    const modeNames = {
                      planeFlip: `SMARTPLANE [${frameTag} • ${planeSpec.label}]`,
                      axisGesture: 'AXIS MOVE',
                      dial: `ROTATE [${frameTag} • ${manip.dial.axisKey.toUpperCase()}]`,
                      scale: `RESIZE [${frameTag}]`
                    };
                    hudRefs.modeBtns.forEach((btn, k) => {
                      btn.style.background = k === manip.mode ? '#0284c7' : '#0f172a';
                      btn.style.color = k === manip.mode ? '#ffffff' : '#94a3b8';
                      btn.style.borderColor = k === manip.mode ? '#38bdf8' : '#334155';
                    });
                    if (hudRefs.placeBtn) {
                      hudRefs.placeBtn.textContent = placeActive ? '✓ Moving' : '📍 Move';
                      hudRefs.placeBtn.style.background = placeActive ? '#00f2fe' : '#0c2238';
                      hudRefs.placeBtn.style.color = placeActive ? '#050811' : '#7dd3fc';
                      hudRefs.placeBtn.style.borderColor = placeActive ? '#00f2fe' : '#38bdf866';
                    }
                    if (hudRefs.chipsBtn) {
                      hudRefs.chipsBtn.textContent = chipsVisible ? '🏷️ Chips: ON' : '🏷️ Chips';
                      hudRefs.chipsBtn.style.background = chipsVisible ? '#1e293b' : '#0f172a';
                      hudRefs.chipsBtn.style.color = chipsVisible ? '#a5f3fc' : '#64748b';
                      hudRefs.chipsBtn.style.borderColor = chipsVisible ? '#38bdf866' : '#334155';
                    }
                    if (hudRefs.frameBtn) {
                      const isLoc = manip.frame.frameMode === 'local';
                      hudRefs.frameBtn.textContent = isLoc ? '📐 Local' : '🌍 World';
                      hudRefs.frameBtn.style.background = isLoc ? '#312e81' : '#0f172a';
                      hudRefs.frameBtn.style.color = isLoc ? '#c7d2fe' : '#93c5fd';
                    }
                    if (hudRefs.gravBtn) {
                      hudRefs.gravBtn.textContent = gravityEnabled
                        ? (surfaceKind === 'wall' ? '🧲 Wall' : '⚖️ Grav')
                        : '☁️ Float';
                      hudRefs.gravBtn.style.background = gravityEnabled ? '#052e16' : '#1e293b';
                      hudRefs.gravBtn.style.color = gravityEnabled ? '#34d399' : '#cbd5e1';
                    }
                    if (hudRefs.flipBtn) {
                      if (manip.mode === 'planeFlip') {
                        hudRefs.flipBtn.style.display = 'inline-block';
                        hudRefs.flipBtn.textContent = `⇄ ${planeSpec.label}`;
                      } else if (manip.mode === 'dial') {
                        hudRefs.flipBtn.style.display = 'inline-block';
                        hudRefs.flipBtn.textContent = `↻ ${manip.dial.axisKey.toUpperCase()}`;
                      } else {
                        hudRefs.flipBtn.style.display = 'none';
                      }
                    }
                    if (hudRefs.resetPosBtn) {
                      hudRefs.resetPosBtn.style.display = loadSavedHudOffset() ? 'inline-block' : 'none';
                    }
                    if (hudRefs.undoBtn) {
                      hudRefs.undoBtn.style.opacity = undoStack.length > 0 ? '1' : '0.45';
                    }
                    if (extraText) {
                      hudRefs.readout.textContent = extraText;
                    } else if (placeActive) {
                      hudRefs.readout.textContent = '📍 MOVING FROM ANCHOR: Click LMB to Place • LMB+RMB = Tentative Snap • Space/T/F = Plane • RMB = Reset';
                    } else {
                      const p = targetObject.position;
                      const s = targetObject.scale;
                      const carryTag = carryingCount > 0 ? ` • Carrying ${carryingCount}` : '';
                      const surfTag = gravityEnabled && activeSurfaceLabel ? ` • On: ${activeSurfaceLabel}` : (hints.supportSurfaceRegistry && !gravityEnabled ? ' • ☁️ Floating' : '');
                      if (manip.mode === 'scale') {
                        hudRefs.readout.textContent = `${modeNames[manip.mode]} • Scale (${s.x.toFixed(2)}, ${s.y.toFixed(2)}, ${s.z.toFixed(2)})${surfTag}`;
                      } else if (manip.mode === 'dial') {
                        const R2D = 180 / Math.PI;
                        const r = targetObject.rotation;
                        hudRefs.readout.textContent = `${modeNames[manip.mode]} • Rot (${Math.round(r.x * R2D)}°, ${Math.round(r.y * R2D)}°, ${Math.round(r.z * R2D)}°)${surfTag}${carryTag}`;
                      } else {
                        hudRefs.readout.textContent = `${modeNames[manip.mode]} • Pos (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})${surfTag}${carryTag} • LMB+RMB: Tentative`;
                      }
                    }
                  };

                  const applyAnchoredWorldMove = (nextAnchorWorld, info = {}) => {
                    const anchorDelta = nextAnchorWorld.clone().sub(dragStartAnchor);
                    let nextWorld = dragStartPos.clone().add(anchorDelta);

                    if (gravityEnabled && hints.supportSurfaceRegistry) {
                      const solved = AccuDrawManipulator._solveSurfaceConstraint(THREE, targetObject, nextWorld, {
                        is3DSnap: Boolean(info.is3DSnap),
                        surfaceKind,
                        planeKey: info.planeKey,
                        dragStartCenterOffset,
                        dragStartCenterOffsetX,
                        dragStartCenterOffsetZ,
                        dragStartBottomOffset,
                        dragStartHalfDepth
                      }, {
                        registry: hints.supportSurfaceRegistry,
                        scene,
                        groundY: hints.groundY
                      });
                      nextWorld = solved.nextWorld;
                      if (!solved.gravityEnabled) {
                        gravityEnabled = false;
                        activeSurfaceLabel = null;
                        manip.refreshWidgetChips?.();
                      } else if (solved.activeSurfaceLabel) {
                        activeSurfaceLabel = solved.activeSurfaceLabel;
                      }
                    }

                    nextWorld = clampWorldWithBounds(nextWorld);
                    if (hints.clampFn) nextWorld = hints.clampFn(nextWorld, info);
                    if (hints.snapFn) nextWorld = hints.snapFn(nextWorld, info);

                    if (carryingCount > 0 && hints.supportSurfaceRegistry) {
                      const carryDelta = nextWorld.clone().sub(dragStartPos);
                      hints.supportSurfaceRegistry.applyCarry(carryDelta, dragStartAnchor, new THREE.Quaternion(), THREE, hints.onCarriedMoved);
                    }

                    if (targetObject.parent && targetObject.parent !== scene) {
                      targetObject.parent.updateMatrixWorld(true);
                      targetObject.position.copy(targetObject.parent.worldToLocal(nextWorld.clone()));
                    } else {
                      targetObject.position.copy(nextWorld);
                    }
                    targetObject.updateMatrixWorld(true);
                    syncVisualAnchors(false);
                  };

                  manip = new AccuDrawManipulator(THREE, {
                    ...hints,
                    scene,
                    camera,
                    domElement: dom,
                    targetObject,
                    onPlaneChanged: (planeKey, spec) => {
                      if (placeActive) {
                        placeSpec = spec;
                        placePlane = new THREE.Plane().setFromNormalAndCoplanarPoint(spec.normal, dragStartAnchor);
                      }
                      manip.refreshWidgetChips?.();
                      updateHudReadout(`Flipped SmartPlane → ${spec.label}`);
                      hints.onPlaneChanged?.(planeKey, spec);
                    },
                    onDragStart: (info) => {
                      targetObject.updateMatrixWorld(true);
                      dragStartSnap = captureSnap();
                      dragStartPos = new THREE.Vector3();
                      dragStartQuat = new THREE.Quaternion();
                      dragStartScale = targetObject.scale.clone();
                      targetObject.getWorldPosition(dragStartPos);
                      targetObject.getWorldQuaternion(dragStartQuat);
                      dragTentativeSnap = null;

                      const mStart = measureBounds();
                      dragStartMinY = hints.groundY !== null ? hints.groundY : mStart.box.min.y;
                      dragStartBottomOffset = mStart.box.isEmpty() ? 0 : (dragStartPos.y - mStart.box.min.y);
                      dragStartCenterOffsetX = mStart.box.isEmpty() ? 0 : (mStart.center.x - dragStartPos.x);
                      dragStartCenterOffsetZ = mStart.box.isEmpty() ? 0 : (mStart.center.z - dragStartPos.z);
                      dragStartCenterOffset = mStart.box.isEmpty() ? new THREE.Vector3() : mStart.center.clone().sub(dragStartPos);
                      dragStartHalfDepth = 0.04;
                      if (surfaceKind === 'wall' && hints.supportSurfaceRegistry && !mStart.box.isEmpty()) {
                        const wCur = hints.supportSurfaceRegistry.findVerticalSurface(mStart.center, { excludeObject: targetObject, maxDistance: 0.6, THREE });
                        if (wCur) {
                          let minP = Infinity;
                          const c = new THREE.Vector3();
                          for (let ix = 0; ix < 2; ix++) for (let iy = 0; iy < 2; iy++) for (let iz = 0; iz < 2; iz++) {
                            c.set(ix ? mStart.box.max.x : mStart.box.min.x, iy ? mStart.box.max.y : mStart.box.min.y, iz ? mStart.box.max.z : mStart.box.min.z);
                            const p = c.dot(wCur.normal);
                            if (p < minP) minP = p;
                          }
                          dragStartHalfDepth = Math.max(0.01, mStart.center.dot(wCur.normal) - minP);
                        }
                      }

                      if (info?.fromBody && info?.hitWorld && manip.mode === 'planeFlip' && manip.planeFlipper.allowTranslate) {
                        setAnchorFromWorldPoint(info.hitWorld);
                        manip._anchorWorld.copy(info.hitWorld);
                      }

                      dragStartAnchor = manip._anchorWorld.clone();

                      carryingCount = 0;
                      if (hints.carrySupportedProps && hints.supportSurfaceRegistry && targetObject.userData?.isSupportSurface) {
                        const carried = hints.supportSurfaceRegistry.beginCarry(targetObject, hints.hierarchyRoot || scene, THREE);
                        carryingCount = carried.length;
                      }

                      if (manip._chipGroup) manip._chipGroup.visible = false;
                      if (controls) controls.enabled = false;
                      hints.onDragStart?.(info);
                    },
                    onDragMove: (info) => {
                      if (manip._chipGroup) manip._chipGroup.visible = false;
                      if (info.worldAxis) {
                        const qRot = new THREE.Quaternion().setFromAxisAngle(info.worldAxis, info.angleRad);
                        const qNext = dragStartQuat.clone().premultiply(qRot).normalize();
                        const relOffset = dragStartPos.clone().sub(dragStartAnchor).applyQuaternion(qRot);
                        let nextWorldPos = dragStartAnchor.clone().add(relOffset);
                        nextWorldPos = clampWorldWithBounds(nextWorldPos);

                        if (targetObject.parent && targetObject.parent !== scene) {
                          targetObject.parent.updateMatrixWorld(true);
                          const pInv = new THREE.Quaternion();
                          targetObject.parent.getWorldQuaternion(pInv).invert();
                          targetObject.quaternion.copy(pInv.multiply(qNext));
                          targetObject.position.copy(targetObject.parent.worldToLocal(nextWorldPos));
                        } else {
                          targetObject.quaternion.copy(qNext);
                          targetObject.position.copy(nextWorldPos);
                        }

                        if (carryingCount > 0 && hints.supportSurfaceRegistry) {
                          hints.supportSurfaceRegistry.applyCarry(new THREE.Vector3(), dragStartAnchor, qRot, THREE, hints.onCarriedMoved);
                        }

                        if (gravityEnabled && hints.supportSurfaceRegistry && surfaceKind !== 'wall' && Math.abs(info.worldAxis.y) < 0.85 && Math.abs(info.angleDeg) > 6) {
                          gravityEnabled = false;
                          hints.supportSurfaceRegistry.hideHighlight?.();
                          manip.refreshWidgetChips?.();
                        } else if (gravityEnabled && hints.supportSurfaceRegistry && surfaceKind !== 'wall') {
                          const surf = hints.supportSurfaceRegistry.findSupportingSurface(
                            nextWorldPos.x + dragStartCenterOffsetX,
                            nextWorldPos.z + dragStartCenterOffsetZ,
                            nextWorldPos.y - dragStartBottomOffset,
                            { excludeObject: targetObject, fallbackFloorY: hints.groundY !== null ? hints.groundY : 0.0, THREE }
                          );
                          if (surf) {
                            activeSurfaceLabel = surf.label;
                            hints.supportSurfaceRegistry.showHighlight?.(scene, surf, THREE);
                            targetObject.updateMatrixWorld(true);
                            const curBox = new THREE.Box3().setFromObject(targetObject);
                            if (isFinite(curBox.min.y)) {
                              targetObject.position.y += surf.topY - curBox.min.y;
                            }
                          }
                        } else if (hints.keepGrounded || hints.groundY !== null) {
                          targetObject.updateMatrixWorld(true);
                          const curBox = new THREE.Box3().setFromObject(targetObject);
                          if (isFinite(curBox.min.y)) {
                            const targetMinY = hints.groundY !== null ? hints.groundY : dragStartMinY;
                            if (curBox.min.y < targetMinY) {
                              targetObject.position.y += targetMinY - curBox.min.y;
                            }
                          }
                        }
                        syncVisualAnchors(false);
                        updateHudReadout(`ROTATE [${String(info.axisKey).toUpperCase()}] • ${info.angleDeg >= 0 ? '+' : ''}${info.angleDeg.toFixed(1)}°${info.snapped ? ` (Snap${info.snapLabel ? ' ' + info.snapLabel : ''})` : ''}`);
                      } else if (info.factor !== undefined) {
                        const clampS = (v) => Math.max(hints.minScale, Math.min(hints.maxScale, v));
                        const sx = dragStartScale.x;
                        const sy = dragStartScale.y;
                        const sz = dragStartScale.z;
                        if (info.scaleMode === 'x') {
                          targetObject.scale.set(clampS(sx * info.factor), sy, sz);
                        } else if (info.scaleMode === 'y') {
                          targetObject.scale.set(sx, clampS(sy * info.factor), sz);
                        } else if (info.scaleMode === 'z') {
                          targetObject.scale.set(sx, sy, clampS(sz * info.factor));
                        } else {
                          targetObject.scale.set(clampS(sx * info.factor), clampS(sy * info.factor), clampS(sz * info.factor));
                        }
                        targetObject.updateMatrixWorld(true);
                        if (gravityEnabled && hints.supportSurfaceRegistry && surfaceKind !== 'wall') {
                          const curBox = new THREE.Box3().setFromObject(targetObject);
                          if (isFinite(curBox.min.y)) {
                            const ctr = curBox.getCenter(new THREE.Vector3());
                            const surf = hints.supportSurfaceRegistry.findSupportingSurface(ctr.x, ctr.z, curBox.min.y, {
                              excludeObject: targetObject,
                              fallbackFloorY: hints.groundY !== null ? hints.groundY : 0.0,
                              THREE
                            });
                            if (surf) {
                              activeSurfaceLabel = surf.label;
                              targetObject.position.y += surf.topY - curBox.min.y;
                            }
                          }
                        } else if (hints.keepGrounded || hints.groundY !== null) {
                          const curBox = new THREE.Box3().setFromObject(targetObject);
                          if (isFinite(curBox.min.y)) {
                            const targetMinY = hints.groundY !== null ? hints.groundY : dragStartMinY;
                            targetObject.position.y += targetMinY - curBox.min.y;
                          }
                        }
                        const m = measureBounds();
                        latestBoxMetrics = m;
                        manip.scaleHandles.setBoxBounds(m.center, m.size);
                        updateHudReadout(`RESIZE [${info.scaleMode.toUpperCase()}] • (${targetObject.scale.x.toFixed(2)}, ${targetObject.scale.y.toFixed(2)}, ${targetObject.scale.z.toFixed(2)})`);
                      } else if (info.worldPos) {
                        let targetAnchor = info.worldPos.clone();
                        let snapType = null;
                        let is3DSnap = Boolean(info.is3DSnap);

                        if (dragTentativeSnap) {
                          targetAnchor.copy(dragTentativeSnap.point);
                          snapType = dragTentativeSnap.type;
                          is3DSnap = true;
                        }

                        applyAnchoredWorldMove(targetAnchor, { ...info, is3DSnap });
                        if (snapType) {
                          updateHudReadout(`⌖ TENTATIVE [${snapType.toUpperCase()}] • (${targetObject.position.x.toFixed(2)}, ${targetObject.position.y.toFixed(2)}, ${targetObject.position.z.toFixed(2)})`);
                        } else if (info.indexedAxis === 'origin') {
                          updateHudReadout('Indexed back to Origin (0, 0)');
                        } else if (info.indexedAxis) {
                          updateHudReadout(`Axis Locked [${info.indexedAxis.toUpperCase()}] • (${targetObject.position.x.toFixed(2)}, ${targetObject.position.y.toFixed(2)}, ${targetObject.position.z.toFixed(2)})`);
                        } else {
                          updateHudReadout();
                        }
                      }
                      targetObject.updateMatrixWorld(true);
                      hints.onDragMove?.(info);
                    },
                    onDragEnd: (info) => {
                      if (controls) controls.enabled = true;
                      tentSnap?.hideReticle();
                      dragTentativeSnap = null;
                      hints.supportSurfaceRegistry?.hideHighlight?.();
                      if (carryingCount > 0) {
                        hints.supportSurfaceRegistry?.endCarry?.(hints.onCarriedMoved);
                        carryingCount = 0;
                      }
                      if (info?.moved && dragStartSnap) {
                        undoStack.push(dragStartSnap);
                        if (undoStack.length > 40) undoStack.shift();
                      }
                      dragStartSnap = null;

                      if (info && !info.moved && info.fromBody && info.hitWorld) {
                        setAnchorFromWorldPoint(info.hitWorld);
                        syncVisualAnchors(true);
                        updateHudReadout('SmartPlane & View Depth anchored to clicked point');
                      } else {
                        syncVisualAnchors(Boolean(info?.moved));
                        updateHudReadout();
                      }
                      syncChipVisibility();
                      manip._layoutWidgetChips?.();
                      hints.onDragEnd?.(info);
                    }
                  });

                  manip.targetObject = targetObject;
                  manip._tentativeSnap = tentSnap;

                  let boxHelper = null;
                  if (typeof globalThis.SelectionOutlineFX !== 'undefined') {
                    boxHelper = globalThis.SelectionOutlineFX.createOrientedBox(THREE, 0x00f2fe);
                    manip._outlineFX = new globalThis.SelectionOutlineFX(THREE, scene);
                  } else {
                    boxHelper = new THREE.Box3Helper(new THREE.Box3(), 0x00f2fe);
                    boxHelper.raycast = () => {};
                    boxHelper.renderOrder = 22;
                    if (boxHelper.material) {
                      boxHelper.material.transparent = true;
                      boxHelper.material.opacity = 0.55;
                      boxHelper.material.depthTest = false;
                    }
                  }
                  manip.group.add(boxHelper);
                  manip._selectionBoxHelper = boxHelper;

                  manip.flashOutline = (flashOpts = {}) => {
                    if (!manip._outlineFX || !hints.flashOutlineOnSelect) return;
                    lastBoxBounce = 1.02;
                    lastBoxOpacity = 0.22;
                    applyOrientedBoxState(lastBoxBounce, lastBoxOpacity);
                    manip._outlineFX.flashObject(targetObject, {
                      durationSec: flashOpts.durationSec !== undefined ? flashOpts.durationSec : 1.25,
                      holdSec: flashOpts.holdSec !== undefined ? flashOpts.holdSec : 0.44
                    });
                  };

                  manip._updateOutlineFx = (dtSec) => {
                    tentSnap?.update(dtSec);
                    if (!manip._outlineFX) return;
                    const st = manip._outlineFX.update(dtSec);
                    if (st.active) {
                      lastBoxBounce = st.boxScale;
                      lastBoxOpacity = st.boxOpacity;
                      applyOrientedBoxState(st.boxScale, st.boxOpacity);
                    } else if (lastBoxBounce !== 1.0 || lastBoxOpacity !== 0.65) {
                      lastBoxBounce = 1.0;
                      lastBoxOpacity = 0.65;
                      applyOrientedBoxState(1.0, 0.65);
                    }
                  };

                  manip._attachedControls = controls;
                  manip._attachedTarget = controls?.target || null;
                  if (controls) {
                    controls._stickyWobblePivot = null;
                  }

                  manip.dial.onAxisChanged = (ax) => {
                    updateHudReadout(`Rotation plane switched to ${ax.toUpperCase()}`);
                  };

                  const beginPlaceMode = () => {
                    if (!hints.allowTranslate) return false;
                    if (manip.isDragging()) manip.endDrag();
                    if (manip.mode !== 'planeFlip') manip.setMode('planeFlip');
                    targetObject.updateMatrixWorld(true);
                    placeActive = true;
                    placeLockedSnap = null;
                    placeStartSnap = captureSnap();
                    dragStartPos = new THREE.Vector3();
                    dragStartQuat = new THREE.Quaternion();
                    dragStartScale = targetObject.scale.clone();
                    targetObject.getWorldPosition(dragStartPos);
                    targetObject.getWorldQuaternion(dragStartQuat);

                    const mStart = measureBounds();
                    dragStartMinY = hints.groundY !== null ? hints.groundY : mStart.box.min.y;
                    dragStartBottomOffset = mStart.box.isEmpty() ? 0 : (dragStartPos.y - mStart.box.min.y);
                    dragStartCenterOffsetX = mStart.box.isEmpty() ? 0 : (mStart.center.x - dragStartPos.x);
                    dragStartCenterOffsetZ = mStart.box.isEmpty() ? 0 : (mStart.center.z - dragStartPos.z);
                    dragStartCenterOffset = mStart.box.isEmpty() ? new THREE.Vector3() : mStart.center.clone().sub(dragStartPos);
                    dragStartHalfDepth = 0.04;

                    dragStartAnchor = manip._anchorWorld.clone();
                    placeSpec = manip.frame.getPlaneSpec(manip.planeFlipper.activePlane);
                    placePlane = new THREE.Plane().setFromNormalAndCoplanarPoint(placeSpec.normal, dragStartAnchor);
                    manip.planeFlipper.isPinned = true;

                    carryingCount = 0;
                    if (hints.carrySupportedProps && hints.supportSurfaceRegistry && targetObject.userData?.isSupportSurface) {
                      const carried = hints.supportSurfaceRegistry.beginCarry(targetObject, hints.hierarchyRoot || scene, THREE);
                      carryingCount = carried.length;
                    }

                    syncChipVisibility();
                    dom.style.cursor = 'crosshair';
                    ownCursorActive = true;
                    manip.refreshWidgetChips?.();
                    updateHudReadout();
                    return true;
                  };

                  const cancelPlaceMode = () => {
                    if (!placeActive) return false;
                    placeActive = false;
                    placeLockedSnap = null;
                    tentSnap?.hideReticle();
                    manip.planeFlipper?._tetherLine && (manip.planeFlipper._tetherLine.visible = false);
                    manip.planeFlipper?._axisGuideLine && (manip.planeFlipper._axisGuideLine.visible = false);
                    manip.planeFlipper?._projGroup && (manip.planeFlipper._projGroup.visible = false);
                    hints.supportSurfaceRegistry?.hideHighlight?.();
                    if (carryingCount > 0) {
                      hints.supportSurfaceRegistry?.endCarry?.(hints.onCarriedMoved);
                      carryingCount = 0;
                    }
                    if (placeStartSnap) applySnap(placeStartSnap);
                    placeStartSnap = null;
                    syncVisualAnchors(true);
                    syncChipVisibility();
                    dom.style.cursor = 'default';
                    ownCursorActive = false;
                    manip.refreshWidgetChips?.();
                    manip._layoutWidgetChips?.();
                    updateHudReadout('Cancelled Move (Reset)');
                    hints.onDragMove?.({});
                    return true;
                  };

                  const commitPlaceMode = () => {
                    if (!placeActive) return false;
                    const movedDist = placeStartSnap ? targetObject.position.distanceTo(placeStartSnap.pos) : 1;
                    if (placeStartSnap && movedDist > 1e-5) {
                      undoStack.push(placeStartSnap);
                      if (undoStack.length > 40) undoStack.shift();
                    }
                    placeActive = false;
                    placeLockedSnap = null;
                    placeStartSnap = null;
                    tentSnap?.hideReticle();
                    manip.planeFlipper?._tetherLine && (manip.planeFlipper._tetherLine.visible = false);
                    manip.planeFlipper?._axisGuideLine && (manip.planeFlipper._axisGuideLine.visible = false);
                    manip.planeFlipper?._projGroup && (manip.planeFlipper._projGroup.visible = false);
                    hints.supportSurfaceRegistry?.hideHighlight?.();
                    if (carryingCount > 0) {
                      hints.supportSurfaceRegistry?.endCarry?.(hints.onCarriedMoved);
                      carryingCount = 0;
                    }
                    syncVisualAnchors(true);
                    syncChipVisibility();
                    dom.style.cursor = 'default';
                    ownCursorActive = false;
                    manip.refreshWidgetChips?.();
                    manip._layoutWidgetChips?.();
                    updateHudReadout('✓ Placed (RMB Reset to release SmartPlane)');
                    hints.onDragEnd?.({ moved: true, placed: true });
                    return true;
                  };

                  manip.beginPlaceMode = beginPlaceMode;
                  manip.cancelPlaceMode = cancelPlaceMode;
                  manip.isPlacing = () => placeActive;

                  manip.handleTentativeChord = (ev) => {
                    if (!tentSnap) return false;
                    const snap = tentSnap.snapAtClientXY(ev.clientX, ev.clientY, {
                      excludeObject: placeActive ? targetObject : null
                    });
                    if (!snap) {
                      tentSnap.hideReticle();
                      updateHudReadout('⌖ Tentative failed: no element under cursor');
                      return false;
                    }

                    if (placeActive) {
                      placeLockedSnap = {
                        point: snap.point.clone(),
                        type: snap.type,
                        clientX: ev.clientX,
                        clientY: ev.clientY
                      };
                      applyAnchoredWorldMove(snap.point, { is3DSnap: true, worldPos: snap.point });
                      manip.planeFlipper?._updateTether(dragStartAnchor, snap.point, placeSpec?.colorHex || 0xfbbf24);
                      tentSnap.showReticle(snap.point, snap.type, { variant: 'target', fadeHoldSec: 0, fadeDurSec: 0 });
                      updateHudReadout(`⌖ TENTATIVE [${snap.type.toUpperCase()}] Locked — LMB: Accept & Place, RMB: Reset`);
                      hints.onDragMove?.({ worldPos: snap.point.clone(), is3DSnap: true });
                      return true;
                    }

                    setAnchorFromWorldPoint(snap.point);
                    syncVisualAnchors(true);
                    tentSnap.showReticle(snap.point, snap.type, { variant: 'anchor', fadeHoldSec: 1.8, fadeDurSec: 0.7 });
                    updateHudReadout(`⌖ Anchored SmartPlane at [${snap.type.toUpperCase()}]`);
                    return true;
                  };

                  manip.handleDragChord = (ev) => {
                    if (!tentSnap || !manip.isDragging() || manip.mode !== 'planeFlip') return false;
                    if (manip.planeFlipper?._drag?.subMode !== 'move') return false;
                    const snap = tentSnap.snapAtClientXY(ev.clientX, ev.clientY, {
                      excludeObject: targetObject
                    });
                    if (!snap) {
                      tentSnap.hideReticle();
                      return false;
                    }

                    dragTentativeSnap = {
                      point: snap.point.clone(),
                      type: snap.type,
                      clientX: ev.clientX,
                      clientY: ev.clientY
                    };
                    applyAnchoredWorldMove(snap.point, { is3DSnap: true, worldPos: snap.point });
                    manip.planeFlipper?._updateTether(dragStartAnchor, snap.point, 0xfbbf24);
                    tentSnap.showReticle(snap.point, snap.type, { variant: 'target', fadeHoldSec: 0, fadeDurSec: 0 });
                    updateHudReadout(`⌖ TENTATIVE [${snap.type.toUpperCase()}] — Release LMB to Place!`);
                    hints.onDragMove?.({ worldPos: snap.point.clone(), is3DSnap: true });
                    return true;
                  };

                  const chipDefs = [];
                  const drawChipCanvas = (canvas, text, bg, border, fg) => {
                    const ctx = canvas.getContext('2d');
                    const w = canvas.width;
                    const h = canvas.height;
                    ctx.clearRect(0, 0, w, h);
                    const r = 14;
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
                    ctx.fillStyle = bg;
                    ctx.fill();
                    ctx.lineWidth = 2.5;
                    ctx.strokeStyle = border;
                    ctx.stroke();
                    ctx.fillStyle = fg;
                    ctx.font = 'bold 21px monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(text, w * 0.5, h * 0.52);
                  };

                  if (hints.showWidgetButtons) {
                    const chipGrp = new THREE.Group();
                    chipGrp.name = 'AccuDrawWidgetChips';
                    chipGrp.raycast = () => {};
                    manip.group.add(chipGrp);
                    manip._chipGroup = chipGrp;

                    const makeChip = (id, getStyle, onClick) => {
                      const canvas = document.createElement('canvas');
                      canvas.width = 148;
                      canvas.height = 48;
                      const st = getStyle();
                      drawChipCanvas(canvas, st.text, st.bg, st.border, st.fg);
                      const tex = new THREE.CanvasTexture(canvas);
                      if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
                      const mat = new THREE.SpriteMaterial({
                        map: tex,
                        transparent: true,
                        opacity: 0.94,
                        depthTest: false,
                        depthWrite: false,
                        toneMapped: false
                      });
                      const sp = new THREE.Sprite(mat);
                      sp.renderOrder = 40;
                      sp.userData = {
                        isAccuDrawManipulator: true,
                        isWidgetChip: true,
                        isPickable: false,
                        chipId: id,
                        onClick,
                        refresh: () => {
                          const next = getStyle();
                          sp.visible = next.visible !== false;
                          drawChipCanvas(canvas, next.text, next.bg, next.border, next.fg);
                          tex.needsUpdate = true;
                        }
                      };
                      chipGrp.add(sp);
                      manip._widgetChips.push(sp);
                      chipDefs.push(sp);
                    };

                    if (hints.allowTranslate) {
                      makeChip('place', () => ({
                        text: placeActive ? '✓ MOVING' : '📍 MOVE',
                        bg: placeActive ? 'rgba(0,242,254,0.95)' : 'rgba(12,34,56,0.92)',
                        border: '#00f2fe',
                        fg: placeActive ? '#050811' : '#7dd3fc'
                      }), () => {
                        if (placeActive) cancelPlaceMode();
                        else beginPlaceMode();
                      });
                    }

                    makeChip('frame', () => ({
                      text: manip.frame.frameMode === 'local' ? '📐 LOC' : '🌍 WLD',
                      bg: manip.frame.frameMode === 'local' ? 'rgba(49,46,129,0.94)' : 'rgba(15,23,42,0.92)',
                      border: manip.frame.frameMode === 'local' ? '#818cf8' : '#38bdf8',
                      fg: manip.frame.frameMode === 'local' ? '#e0e7ff' : '#93c5fd'
                    }), toggleFrameModeAction);

                    makeChip('flip', () => ({
                      text: manip.mode === 'dial' ? `↻ ${manip.dial.axisKey.toUpperCase()}` : '⇄ FLIP',
                      bg: 'rgba(5,46,22,0.92)',
                      border: '#10b981',
                      fg: '#6ee7b7',
                      visible: manip.mode === 'planeFlip' || manip.mode === 'dial'
                    }), () => {
                      if (manip.mode === 'planeFlip') manip.planeFlipper.flipNextPlane();
                      else if (manip.mode === 'dial') manip.dial.cycleAxis();
                      manip.refreshWidgetChips?.();
                      updateHudReadout();
                    });

                    if (hints.supportSurfaceRegistry) {
                      makeChip('gravity', () => ({
                        text: gravityEnabled ? (surfaceKind === 'wall' ? '🧲 WALL' : '⚖ GRAV') : '☁ FLT',
                        bg: gravityEnabled ? 'rgba(6,78,59,0.94)' : 'rgba(30,41,59,0.92)',
                        border: gravityEnabled ? '#34d399' : '#64748b',
                        fg: gravityEnabled ? '#a7f3d0' : '#cbd5e1'
                      }), toggleGravityAction);
                    }

                    if (hints.onStepHierarchy) {
                      const hasParent = typeof globalThis.HierarchyGroupKit !== 'undefined' && hints.hierarchyRoot
                        ? Boolean(globalThis.HierarchyGroupKit.stepParent(targetObject, hints.hierarchyRoot))
                        : true;
                      const hasChild = typeof globalThis.HierarchyGroupKit !== 'undefined'
                        ? Boolean(globalThis.HierarchyGroupKit.stepChild(targetObject, hints.lastPickedLeaf))
                        : Boolean(targetObject.children?.length);

                      if (hasParent) {
                        makeChip('parent', () => ({
                          text: '🔼 UP',
                          bg: 'rgba(23,37,84,0.92)',
                          border: '#60a5fa',
                          fg: '#bfdbfe'
                        }), () => hints.onStepHierarchy('up', targetObject));
                      }
                      if (hasChild) {
                        makeChip('child', () => ({
                          text: '🔽 IN',
                          bg: 'rgba(23,37,84,0.92)',
                          border: '#60a5fa',
                          fg: '#bfdbfe'
                        }), () => hints.onStepHierarchy('down', targetObject));
                      }
                    }

                    makeChip('hideChips', () => ({
                      text: '⊟ HIDE',
                      bg: 'rgba(15,23,42,0.90)',
                      border: '#64748b',
                      fg: '#cbd5e1'
                    }), () => setChipsVisible(false));

                    makeChip('close', () => ({
                      text: '✕ OFF',
                      bg: 'rgba(69,10,10,0.92)',
                      border: '#f87171',
                      fg: '#fecaca'
                    }), () => manip.dispose());
                  }

                  manip.refreshWidgetChips = () => {
                    for (const sp of chipDefs) sp.userData?.refresh?.();
                  };

                  const _camRight = new THREE.Vector3();
                  const _camUp = new THREE.Vector3();
                  manip._layoutWidgetChips = () => {
                    if (!manip._chipGroup || chipDefs.length === 0 || !camera) return;
                    const isMovingNow = Boolean(manip.isDragging?.() || placeActive);
                    manip._chipGroup.visible = Boolean(chipsVisible && !isMovingNow);
                    if (!manip._chipGroup.visible) return;

                    const visibleChips = chipDefs.filter((sp) => sp.visible);
                    if (visibleChips.length === 0) return;

                    _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
                    _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

                    const vScale = manip._lockedVisualScale || manip._userVisualScale || 1.0;
                    const ringR = Math.max(hints.discRadius, hints.dialRadius * 0.72) * vScale;
                    const chipH = Math.max(0.032, ringR * 0.34);
                    const chipW = chipH * (148 / 48);
                    const stepY = chipH * 1.18;
                    const startY = ((visibleChips.length - 1) * stepY) * 0.5;
                    const rightDist = ringR * 1.28 + chipW * 0.52;

                    visibleChips.forEach((sp, i) => {
                      const hoverBoost = hoveredChip === sp ? 1.12 : 1.0;
                      sp.scale.set(chipW * hoverBoost, chipH * hoverBoost, 1);
                      sp.position
                        .copy(manip._anchorWorld)
                        .addScaledVector(_camRight, rightDist)
                        .addScaledVector(_camUp, startY - i * stepY);
                    });
                  };

                  syncVisualAnchors(true);
                  manip.lockCameraScale();
                  syncChipVisibility();
                  manip._layoutWidgetChips?.();
                  manip.flashOutline?.();

                  manip.undo = () => {
                    if (placeActive) {
                      return cancelPlaceMode();
                    }
                    if (manip.isDragging()) {
                      manip.dismiss();
                      if (dragStartSnap) applySnap(dragStartSnap);
                      if (controls) controls.enabled = true;
                      tentSnap?.hideReticle();
                      dragTentativeSnap = null;
                      hints.supportSurfaceRegistry?.hideHighlight?.();
                      syncVisualAnchors(true);
                      syncChipVisibility();
                      manip._layoutWidgetChips?.();
                      hints.onDragMove?.({});
                      updateHudReadout('Cancelled drag');
                      return true;
                    }
                    const prev = undoStack.pop();
                    if (!prev) {
                      updateHudReadout('Nothing left to undo on this object');
                      return false;
                    }
                    applySnap(prev);
                    syncVisualAnchors(true);
                    hints.onDragMove?.({});
                    hints.onDragEnd?.({ moved: true, isUndo: true });
                    updateHudReadout(`↶ Undid change (${undoStack.length} left)`);
                    return true;
                  };

                  manip.restoreNormalRotation = () => {
                    const origQ = targetObject.userData?._origRoomTransform?.quaternion;
                    undoStack.push(captureSnap());
                    if (origQ) {
                      targetObject.quaternion.copy(origQ);
                    } else {
                      targetObject.rotation.set(0, 0, 0);
                    }
                    targetObject.updateMatrixWorld(true);
                    if (gravityEnabled && hints.supportSurfaceRegistry) {
                      const surf = hints.supportSurfaceRegistry.seatObjectOnSurface(targetObject, {
                        surfaceKind,
                        topUp: false,
                        fallbackFloorY: hints.groundY !== null ? hints.groundY : 0.0,
                        THREE
                      });
                      if (surf) activeSurfaceLabel = surf.label;
                    } else if (hints.keepGrounded || hints.groundY !== null) {
                      const curBox = new THREE.Box3().setFromObject(targetObject);
                      if (isFinite(curBox.min.y)) {
                        const targetMinY = hints.groundY !== null ? hints.groundY : 0;
                        targetObject.position.y += targetMinY - curBox.min.y;
                        targetObject.updateMatrixWorld(true);
                      }
                    }
                    syncVisualAnchors(true);
                    hints.onDragMove?.({});
                    hints.onDragEnd?.({ moved: true, restoredRotation: true });
                    updateHudReadout('↺ Restored normal rotation');
                  };

                  manip.restoreDefaultTransform = () => {
                    const orig = targetObject.userData?._origRoomTransform;
                    undoStack.push(captureSnap());
                    if (orig) {
                      if (orig.position) targetObject.position.copy(orig.position);
                      if (orig.quaternion) targetObject.quaternion.copy(orig.quaternion);
                      if (orig.scale) targetObject.scale.copy(orig.scale);
                    } else {
                      targetObject.position.set(0, hints.groundY !== null ? hints.groundY : 0, 0);
                      targetObject.rotation.set(0, 0, 0);
                      targetObject.scale.set(1, 1, 1);
                    }
                    targetObject.updateMatrixWorld(true);
                    syncVisualAnchors(true);
                    hints.onDragMove?.({});
                    hints.onDragEnd?.({ moved: true, restoredTransform: true });
                    updateHudReadout('↺ Restored default Pos + Rot + Scale');
                  };

                  manip.refreshBounds = (newHitPoint = null) => {
                    if (newHitPoint) {
                      setAnchorFromWorldPoint(newHitPoint);
                    }
                    syncVisualAnchors(true);
                    manip.lockCameraScale();
                    syncChipVisibility();
                    manip._layoutWidgetChips?.();
                    updateHudReadout();
                  };

                  manip.dropToGround = (yTarget = null) => {
                    targetObject.updateMatrixWorld(true);
                    if (hints.supportSurfaceRegistry && yTarget === null) {
                      undoStack.push(captureSnap());
                      const surf = hints.supportSurfaceRegistry.seatObjectOnSurface(targetObject, {
                        surfaceKind,
                        topUp: surfaceKind !== 'wall' && hints.topUpOnSurface,
                        fallbackFloorY: hints.groundY !== null ? hints.groundY : 0.0,
                        THREE
                      });
                      gravityEnabled = true;
                      activeSurfaceLabel = surf?.label || (surfaceKind === 'wall' ? 'Wall' : 'Surface');
                      manip.refreshWidgetChips?.();
                      syncVisualAnchors(true);
                      hints.onDragMove?.({});
                      hints.onDragEnd?.({ moved: true });
                      updateHudReadout(`Seated on ${activeSurfaceLabel}`);
                      return;
                    }
                    const yG = yTarget !== null ? yTarget : (hints.groundY !== null ? hints.groundY : 0);
                    const b = new THREE.Box3().setFromObject(targetObject);
                    if (isFinite(b.min.y)) {
                      undoStack.push(captureSnap());
                      targetObject.position.y += yG - b.min.y;
                      targetObject.updateMatrixWorld(true);
                      syncVisualAnchors(true);
                      hints.onDragMove?.({});
                      hints.onDragEnd?.({ moved: true });
                      updateHudReadout(`Grounded flush to Y=${yG.toFixed(3)}m`);
                    }
                  };

                  if (hints.showHud && typeof document !== 'undefined') {
                    const existing = document.getElementById('accudraw-manip-hud');
                    if (existing) existing.remove();

                    const hud = document.createElement('div');
                    hud.id = 'accudraw-manip-hud';
                    hud.style.cssText = [
                      'position:fixed',
                      'top:62px',
                      'left:50%',
                      'z-index:99000',
                      'background:rgba(9,13,22,0.92)',
                      'border:1.5px solid #00f2fe',
                      'border-radius:10px',
                      'padding:5px 9px',
                      'display:flex',
                      'flex-direction:column',
                      'gap:4px',
                      'font-family:monospace',
                      'font-size:10.5px',
                      'color:#e2e8f0',
                      'box-shadow:0 10px 28px rgba(0,0,0,0.72), 0 0 16px rgba(0,242,254,0.22)',
                      'backdrop-filter:blur(10px)',
                      'max-width:min(610px, calc(100vw - 24px))',
                      'user-select:none'
                    ].join(';');

                    const topRow = document.createElement('div');
                    topRow.style.cssText = 'display:flex;align-items:center;gap:4px;flex-wrap:wrap;cursor:grab;';
                    topRow.title = 'Drag to move this label clear (offset is remembered)';

                    const gripEl = document.createElement('span');
                    gripEl.textContent = '⠿';
                    gripEl.style.cssText = 'color:#64748b;font-size:12px;margin-right:2px;';
                    topRow.appendChild(gripEl);

                    const titleEl = document.createElement('strong');
                    titleEl.style.cssText = 'color:#00f2fe;margin-right:3px;';
                    titleEl.textContent = hints.hudTitle;
                    topRow.appendChild(titleEl);

                    const modeLabels = {
                      planeFlip: 'SmartPlane',
                      dial: 'Dial',
                      scale: 'Resize',
                      axisGesture: 'Axis'
                    };
                    const modeBtns = new Map();
                    for (const mKey of hints.allowedModes) {
                      if (!modeLabels[mKey]) continue;
                      const b = document.createElement('button');
                      b.textContent = modeLabels[mKey];
                      b.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #334155;cursor:pointer;font-weight:bold;';
                      b.onclick = (ev) => {
                        ev.stopPropagation();
                        if (placeActive) cancelPlaceMode();
                        manip.setMode(mKey);
                        syncVisualAnchors(false);
                        manip.refreshWidgetChips?.();
                        updateHudReadout();
                        hints.onModeChanged?.(mKey);
                      };
                      modeBtns.set(mKey, b);
                      topRow.appendChild(b);
                    }

                    let placeBtn = null;
                    if (hints.allowTranslate) {
                      placeBtn = document.createElement('button');
                      placeBtn.textContent = '📍 Move';
                      placeBtn.title = 'Click-to-Move Mode: move cursor freely, LMB+RMB = Tentative Snap to destination, LMB = Place [P]';
                      placeBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #38bdf866;background:#0c2238;color:#7dd3fc;cursor:pointer;font-weight:bold;';
                      placeBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        if (placeActive) cancelPlaceMode();
                        else beginPlaceMode();
                      };
                      topRow.appendChild(placeBtn);
                    }

                    const frameBtn = document.createElement('button');
                    frameBtn.textContent = '🌍 World';
                    frameBtn.title = 'Switch SmartPlane & bounding box between World axes and Object-Local rotated axes [W]';
                    frameBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#0f172a;color:#93c5fd;cursor:pointer;font-weight:bold;';
                    frameBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      toggleFrameModeAction();
                    };
                    topRow.appendChild(frameBtn);

                    const flipBtn = document.createElement('button');
                    flipBtn.textContent = '⇄ TOP';
                    flipBtn.title = 'Flip SmartPlane / rotation plane [Space]';
                    flipBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #10b98166;background:#052e16;color:#34d399;cursor:pointer;font-weight:bold;';
                    flipBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      if (manip.mode === 'planeFlip') manip.planeFlipper.flipNextPlane();
                      else if (manip.mode === 'dial') manip.dial.cycleAxis();
                      manip.refreshWidgetChips?.();
                      updateHudReadout();
                    };
                    topRow.appendChild(flipBtn);

                    let gravBtn = null;
                    if (hints.supportSurfaceRegistry) {
                      gravBtn = document.createElement('button');
                      gravBtn.textContent = surfaceKind === 'wall' ? '🧲 Wall' : '⚖️ Grav';
                      gravBtn.title = surfaceKind === 'wall'
                        ? 'Toggle Wall Sticking (stay flush on wall vs float freely) [G]'
                        : 'Toggle Soft Gravity (seat on horizontal surface vs float in mid-air) [G]';
                      gravBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #10b98166;background:#052e16;color:#34d399;cursor:pointer;font-weight:bold;';
                      gravBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        toggleGravityAction();
                      };
                      topRow.appendChild(gravBtn);
                    }

                    let chipsBtn = null;
                    if (hints.showWidgetButtons) {
                      chipsBtn = document.createElement('button');
                      chipsBtn.textContent = chipsVisible ? '🏷️ Chips: ON' : '🏷️ Chips';
                      chipsBtn.title = 'Show or hide the 3D quick-action chips beside the static SmartPlane compass';
                      chipsBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #38bdf866;background:#1e293b;color:#a5f3fc;cursor:pointer;font-weight:bold;';
                      chipsBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        setChipsVisible(!chipsVisible);
                      };
                      topRow.appendChild(chipsBtn);
                    }

                    if (hints.onMaterialAction || typeof globalThis.MaterialStudio3D !== 'undefined') {
                      const matBtn = document.createElement('button');
                      matBtn.textContent = '🎨 Mat';
                      matBtn.title = 'Open Material Studio (color, roughness, metalness, chrome/clay presets)';
                      matBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #a855f766;background:#2e1065;color:#e9d5ff;cursor:pointer;font-weight:bold;';
                      matBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        if (hints.onMaterialAction) {
                          hints.onMaterialAction(targetObject);
                        } else {
                          globalThis.MaterialStudio3D?.openDialog({ THREE, scene, camera, renderer: threeCtx.renderer, env: hints.env }, targetObject, {
                            onChanged: () => hints.onDragEnd?.({ moved: false, materialChanged: true })
                          });
                        }
                      };
                      topRow.appendChild(matBtn);
                    }

                    if (hints.onGroupAction) {
                      const grpBtn = document.createElement('button');
                      grpBtn.textContent = targetObject.userData?.isCustomGroup ? '✂️ Dissolve' : '🔗 Group+';
                      grpBtn.title = targetObject.userData?.isCustomGroup
                        ? 'Dissolve custom group into separate objects'
                        : 'Group with another object (or Ctrl/Cmd+Click multi-select)';
                      grpBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #f59e0b66;background:#451a03;color:#fde68a;cursor:pointer;font-weight:bold;';
                      grpBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        hints.onGroupAction(targetObject);
                      };
                      topRow.appendChild(grpBtn);
                    }

                    const undoBtn = document.createElement('button');
                    undoBtn.textContent = '↶';
                    undoBtn.title = 'Undo last change on this object (Ctrl/Cmd+Z)';
                    undoBtn.style.cssText = 'padding:2px 6px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#fde68a;cursor:pointer;';
                    undoBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      manip.undo();
                    };
                    topRow.appendChild(undoBtn);

                    const levelBtn = document.createElement('button');
                    levelBtn.textContent = '↺ Level';
                    levelBtn.title = 'Restore normal upright rotation for this object';
                    levelBtn.style.cssText = 'padding:2px 6px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#a5f3fc;cursor:pointer;';
                    levelBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      manip.restoreNormalRotation();
                    };
                    topRow.appendChild(levelBtn);

                    const resetTransformBtn = document.createElement('button');
                    resetTransformBtn.textContent = '↺ Default';
                    resetTransformBtn.title = 'Restore default position, rotation & scale for this object';
                    resetTransformBtn.style.cssText = 'padding:2px 6px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#67e8f9;cursor:pointer;';
                    resetTransformBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      manip.restoreDefaultTransform();
                    };
                    topRow.appendChild(resetTransformBtn);

                    for (const act of hints.extraActions) {
                      const b = document.createElement('button');
                      b.textContent = act.label || act.id;
                      b.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#f8fafc;cursor:pointer;';
                      b.onclick = (ev) => {
                        ev.stopPropagation();
                        act.onClick?.(manip, targetObject);
                        syncVisualAnchors(true);
                        manip.refreshWidgetChips?.();
                        updateHudReadout();
                      };
                      topRow.appendChild(b);
                    }

                    const resetPosBtn = document.createElement('button');
                    resetPosBtn.textContent = '⌖';
                    resetPosBtn.title = 'Reset auto label placement (clear remembered offset)';
                    resetPosBtn.style.cssText = 'padding:2px 5px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#94a3b8;cursor:pointer;display:none;';
                    resetPosBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      saveHudOffset(null);
                      lastHudTrackKey = '';
                      manip._layoutAttachedHud?.(true);
                      updateHudReadout();
                    };
                    topRow.appendChild(resetPosBtn);

                    const closeBtn = document.createElement('button');
                    closeBtn.textContent = '✕';
                    closeBtn.title = 'Release / Dismiss SmartPlane [Esc or Right-Click]';
                    closeBtn.style.cssText = 'margin-left:auto;padding:2px 6px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#f87171;cursor:pointer;';
                    closeBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      manip.dispose();
                    };
                    topRow.appendChild(closeBtn);

                    hud.append(topRow);

                    if (typeof globalThis.HierarchyGroupKit !== 'undefined' && hints.hierarchyRoot) {
                      const { chain } = globalThis.HierarchyGroupKit.getHierarchyChain(targetObject, hints.hierarchyRoot, hints.lastPickedLeaf);
                      if (chain.length > 0) {
                        const crumbRow = document.createElement('div');
                        crumbRow.style.cssText = 'display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:9.5px;color:#94a3b8;border-top:1px solid rgba(255,255,255,0.08);padding-top:3px;';
                        const tag = document.createElement('span');
                        tag.textContent = 'Tree:';
                        tag.style.color = '#64748b';
                        crumbRow.appendChild(tag);

                        const topDown = [...chain].reverse();
                        topDown.forEach((node, idx) => {
                          if (idx > 0) {
                            const sep = document.createElement('span');
                            sep.textContent = '▸';
                            sep.style.color = '#475569';
                            crumbRow.appendChild(sep);
                          }
                          const isCur = node === targetObject;
                          const lbl = node.userData?.roomPropLabel || node.name || (node.isMesh ? 'Mesh' : 'Group');
                          const cBtn = document.createElement('button');
                          cBtn.textContent = lbl.length > 22 ? lbl.slice(0, 20) + '…' : lbl;
                          cBtn.style.cssText = `padding:1px 5px;font-size:9.5px;font-family:monospace;border-radius:4px;cursor:pointer;border:1px solid ${isCur ? '#00f2fe' : '#334155'};background:${isCur ? '#0f2d38' : 'transparent'};color:${isCur ? '#00f2fe' : '#cbd5e1'};font-weight:${isCur ? 'bold' : 'normal'};`;
                          cBtn.onclick = (ev) => {
                            ev.stopPropagation();
                            if (!isCur) {
                              if (hints.onSelectHierarchyNode) hints.onSelectHierarchyNode(node);
                              else if (hints.onStepHierarchy) {
                                const dir = chain.indexOf(node) > chain.indexOf(targetObject) ? 'up' : 'down';
                                hints.onStepHierarchy(dir, targetObject);
                              }
                            }
                          };
                          crumbRow.appendChild(cBtn);
                        });
                        hud.appendChild(crumbRow);
                      }
                    }

                    const readout = document.createElement('div');
                    readout.style.cssText = 'font-size:9.5px;color:#94a3b8;display:flex;justify-content:space-between;gap:8px;';

                    hud.append(readout);
                    document.body.appendChild(hud);
                    hudRefs = { hud, modeBtns, placeBtn, chipsBtn, frameBtn, flipBtn, gravBtn, resetPosBtn, undoBtn, readout };

                    const projectScreenPt = (worldPt) => {
                      const rect = dom.getBoundingClientRect();
                      const p = worldPt.clone().project(camera);
                      if (p.z > 1) return null;
                      return {
                        x: (p.x * 0.5 + 0.5) * rect.width + rect.left,
                        y: (-p.y * 0.5 + 0.5) * rect.height + rect.top
                      };
                    };

                    const getObjectScreenBox = () => {
                      const rect = dom.getBoundingClientRect();
                      const m = measureBounds();
                      const b = m.box;
                      if (b.isEmpty()) return null;
                      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                      const corner = new THREE.Vector3();
                      for (let ix = 0; ix < 2; ix++) {
                        for (let iy = 0; iy < 2; iy++) {
                          for (let iz = 0; iz < 2; iz++) {
                            corner.set(
                              ix ? b.max.x : b.min.x,
                              iy ? b.max.y : b.min.y,
                              iz ? b.max.z : b.min.z
                            ).project(camera);
                            const sx = (corner.x * 0.5 + 0.5) * rect.width + rect.left;
                            const sy = (-corner.y * 0.5 + 0.5) * rect.height + rect.top;
                            if (sx < minX) minX = sx; if (sx > maxX) maxX = sx;
                            if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
                          }
                        }
                      }
                      return { minX, maxX, minY, maxY };
                    };

                    manip._layoutAttachedHud = (force = false) => {
                      if (!hudRefs?.hud || isDraggingHud) return;
                      const anchorScreen = projectScreenPt(manip._anchorWorld);
                      if (!anchorScreen) return;

                      const key = `${Math.round(anchorScreen.x)}_${Math.round(anchorScreen.y)}`;
                      if (!force && key === lastHudTrackKey) return;
                      lastHudTrackKey = key;

                      const hudW = hud.offsetWidth || 340;
                      const hudH = hud.offsetHeight || 56;
                      const vw = window.innerWidth;
                      const vh = window.innerHeight;
                      const clampX = (x) => Math.max(12, Math.min(vw - hudW - 12, x));
                      const clampY = (y) => Math.max(54, Math.min(vh - hudH - 14, y));

                      const saved = loadSavedHudOffset();
                      if (saved) {
                        hud.style.left = `${Math.round(clampX(anchorScreen.x + saved.dx))}px`;
                        hud.style.top = `${Math.round(clampY(anchorScreen.y + saved.dy))}px`;
                        return;
                      }

                      const sb = getObjectScreenBox() || {
                        minX: anchorScreen.x - 45, maxX: anchorScreen.x + 45,
                        minY: anchorScreen.y - 45, maxY: anchorScreen.y + 45
                      };
                      const gap = 18;
                      const cands = [
                        { x: clampX(anchorScreen.x - hudW * 0.5), y: sb.minY - hudH - gap },
                        { x: clampX(anchorScreen.x - hudW * 0.5), y: sb.maxY + gap },
                        { x: sb.maxX + gap, y: clampY(anchorScreen.y - hudH * 0.5) },
                        { x: sb.minX - hudW - gap, y: clampY(anchorScreen.y - hudH * 0.5) }
                      ];

                      const overlapsObj = (cx, cy) => (
                        cx < sb.maxX + 6 && cx + hudW > sb.minX - 6 &&
                        cy < sb.maxY + 6 && cy + hudH > sb.minY - 6
                      );

                      let chosen = null;
                      for (const c of cands) {
                        if (c.x >= 12 && c.x + hudW <= vw - 12 && c.y >= 54 && c.y + hudH <= vh - 14 && !overlapsObj(c.x, c.y)) {
                          chosen = c;
                          break;
                        }
                      }
                      if (!chosen) {
                        chosen = { x: clampX(vw * 0.5 - hudW * 0.5), y: 58 };
                      }
                      hud.style.left = `${Math.round(chosen.x)}px`;
                      hud.style.top = `${Math.round(chosen.y)}px`;
                    };

                    let hudDragStart = null;
                    const onHudDown = (ev) => {
                      if (ev.button !== 0 || ev.target.closest('button')) return;
                      ev.preventDefault();
                      ev.stopPropagation();
                      isDraggingHud = true;
                      topRow.style.cursor = 'grabbing';
                      const r = hud.getBoundingClientRect();
                      hudDragStart = { px: ev.clientX, py: ev.clientY, left: r.left, top: r.top };
                      window.addEventListener('pointermove', onHudMove, true);
                      window.addEventListener('pointerup', onHudUp, true);
                    };
                    const onHudMove = (ev) => {
                      if (!hudDragStart) return;
                      const hudW = hud.offsetWidth || 340;
                      const hudH = hud.offsetHeight || 56;
                      const nx = Math.max(8, Math.min(window.innerWidth - hudW - 8, hudDragStart.left + (ev.clientX - hudDragStart.px)));
                      const ny = Math.max(8, Math.min(window.innerHeight - hudH - 8, hudDragStart.top + (ev.clientY - hudDragStart.py)));
                      hud.style.left = `${Math.round(nx)}px`;
                      hud.style.top = `${Math.round(ny)}px`;
                    };
                    const onHudUp = () => {
                      if (hudDragStart) {
                        const r = hud.getBoundingClientRect();
                        const anchorScreen = projectScreenPt(manip._anchorWorld);
                        if (anchorScreen) {
                          saveHudOffset({ dx: Math.round(r.left - anchorScreen.x), dy: Math.round(r.top - anchorScreen.y) });
                        }
                        hudDragStart = null;
                      }
                      isDraggingHud = false;
                      topRow.style.cursor = 'grab';
                      window.removeEventListener('pointermove', onHudMove, true);
                      window.removeEventListener('pointerup', onHudUp, true);
                      updateHudReadout();
                    };
                    topRow.addEventListener('pointerdown', onHudDown);
                    hudRefs.cleanupDrag = () => {
                      topRow.removeEventListener('pointerdown', onHudDown);
                      window.removeEventListener('pointermove', onHudMove, true);
                      window.removeEventListener('pointerup', onHudUp, true);
                    };

                    updateHudReadout();
                    setTimeout(() => manip._layoutAttachedHud?.(true), 0);
                  }

                  kchScope = AccuDrawManipulator._attachKeyCommandScope(dom, hudRefs?.hud, manip, {
                    canTranslate: () => hints.allowTranslate,
                    isPlacing: () => placeActive,
                    hasRegistry: () => Boolean(hints.supportSurfaceRegistry),
                    isGravityOn: () => gravityEnabled,
                    hasMode: (m) => hints.allowedModes.includes(m),
                    togglePlace: () => {
                      if (placeActive) { cancelPlaceMode(); return 'Move Cancelled'; }
                      beginPlaceMode(); return 'Move Mode ON';
                    },
                    toggleFrame: () => {
                      toggleFrameModeAction();
                      return manip.frame.frameMode === 'local' ? 'Local Coords' : 'World Coords';
                    },
                    setPlane: (ax) => {
                      setPlaneAxisDirect(ax);
                      return 'Plane: ' + ax.toUpperCase();
                    },
                    flipOrCycle: () => {
                      if (manip.mode === 'planeFlip') {
                        const p = manip.planeFlipper.flipNextPlane();
                        manip.refreshWidgetChips?.();
                        updateHudReadout();
                        return 'Plane: ' + p.toUpperCase();
                      }
                      if (manip.mode === 'dial') {
                        const a = manip.dial.cycleAxis();
                        manip.refreshWidgetChips?.();
                        updateHudReadout();
                        return 'Axis: ' + a.toUpperCase();
                      }
                    },
                    toggleGravity: () => {
                      toggleGravityAction();
                      return gravityEnabled ? (surfaceKind === 'wall' ? 'Wall Stick ON' : 'Gravity ON') : 'Free Float';
                    },
                    switchMode: (nextM) => {
                      if (!hints.allowedModes.includes(nextM)) return null;
                      if (placeActive) cancelPlaceMode();
                      manip.setMode(nextM);
                      syncVisualAnchors(false);
                      manip.refreshWidgetChips?.();
                      updateHudReadout();
                      hints.onModeChanged?.(nextM);
                      return nextM === 'planeFlip' ? 'SmartPlane' : (nextM === 'dial' ? 'Dial Rotate' : 'Resize Mode');
                    }
                  });

                  const rc = new THREE.Raycaster();
                  const getNDC = (ev) => {
                    const rect = dom.getBoundingClientRect();
                    return new THREE.Vector2(
                      ((ev.clientX - rect.left) / rect.width) * 2 - 1,
                      -((ev.clientY - rect.top) / rect.height) * 2 + 1
                    );
                  };

                  const isPickableSceneMesh = (o) => {
                    if (!o || !o.isMesh) return false;
                    let cur = o;
                    while (cur) {
                      if (!cur.visible) return false;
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
                  };

                  const isDescendantOf = (obj, ancestor) => {
                    let cur = obj;
                    while (cur) {
                      if (cur === ancestor) return true;
                      cur = cur.parent;
                    }
                    return false;
                  };

                  const releasePointer = () => {
                    if (activePointerId !== null) {
                      try {
                        if (dom.hasPointerCapture?.(activePointerId)) {
                          dom.releasePointerCapture(activePointerId);
                        }
                      } catch (_) {}
                      activePointerId = null;
                    }
                  };

                  manip.cancelMicroDrag = () => {
                    releasePointer();
                    manip.dismiss();
                    dragTentativeSnap = null;
                    rmbDown = null;
                    if (controls) controls.enabled = true;
                    syncChipVisibility();
                    dom.style.cursor = 'default';
                    ownCursorActive = false;
                    return true;
                  };

                  const endActiveDrag = () => {
                    releasePointer();
                    if (manip.isDragging()) {
                      manip.endDrag();
                    }
                    tentSnap?.hideReticle();
                    dragTentativeSnap = null;
                    hints.supportSurfaceRegistry?.hideHighlight?.();
                    if (controls) controls.enabled = true;
                    syncChipVisibility();
                    manip._layoutWidgetChips?.();
                    dom.style.cursor = 'default';
                    ownCursorActive = false;
                  };

                  const onDown = (e) => {
                    if (!manip.group.visible) return;
                    if (hudRefs?.hud && hudRefs.hud.contains(e.target)) return;

                    if ((e.buttons & 3) === 3) {
                      if (manip.isDragging() && manip.hasMoved()) {
                        if (manip.handleDragChord(e)) {
                          suppressContextMenuUntil = performance.now() + 550;
                          e.stopImmediatePropagation();
                          e.preventDefault();
                        }
                        return;
                      }
                      if (placeActive) {
                        if (manip.handleTentativeChord(e)) {
                          suppressContextMenuUntil = performance.now() + 550;
                          e.stopImmediatePropagation();
                          e.preventDefault();
                        }
                        return;
                      }
                    }

                    if (e.button === 2) {
                      if (manip.isDragging()) {
                        if (!manip.hasMoved() || !manip.handleDragChord(e)) {
                          suppressContextMenuUntil = performance.now() + 450;
                          manip.undo();
                        } else {
                          suppressContextMenuUntil = performance.now() + 550;
                        }
                        e.stopImmediatePropagation();
                        e.preventDefault();
                        return;
                      }
                      rmbDown = { x: e.clientX, y: e.clientY, at: performance.now() };
                      return;
                    }

                    if (e.button !== 0) return;
                    if (e.altKey || e.ctrlKey || e.metaKey) return;

                    rc.setFromCamera(getNDC(e), camera);

                    const chipHits = rc.intersectObjects(manip.getChipTargets(), false);
                    if (chipHits.length > 0) {
                      const chip = chipHits[0].object;
                      e.stopImmediatePropagation();
                      e.preventDefault();
                      chip.userData?.onClick?.();
                      return;
                    }

                    if (placeActive) {
                      e.stopImmediatePropagation();
                      e.preventDefault();
                      commitPlaceMode();
                      return;
                    }

                    const hits = rc.intersectObjects(manip.getHitTargets(), false);
                    if (hits.length > 0) {
                      const hitObj = hits[0].object;
                      manip.beginDrag(e, hits[0].point, {
                        fromDisc: Boolean(hitObj.userData?.isPlaneDisc),
                        fromRim: Boolean(hitObj.userData?.isPlaneRim),
                        fromArrow: Boolean(hitObj.userData?.isPlaneArrow),
                        hitObject: hitObj
                      });
                      activePointerId = e.pointerId;
                      try { dom.setPointerCapture?.(e.pointerId); } catch (_) {}
                      if (controls) controls.enabled = false;
                      dom.style.cursor = 'grabbing';
                      ownCursorActive = true;
                      e.stopImmediatePropagation();
                      e.preventDefault();
                      return;
                    }

                    if (hints.allowBodyDrag) {
                      const sceneHits = rc.intersectObjects(scene.children, true);
                      const frontHit = sceneHits.find((h) => isPickableSceneMesh(h.object));
                      if (frontHit && isDescendantOf(frontHit.object, targetObject)) {
                        manip.beginDrag(e, frontHit.point, {
                          fromDisc: false,
                          fromRim: false,
                          fromBody: true,
                          hitObject: frontHit.object
                        });
                        activePointerId = e.pointerId;
                        try { dom.setPointerCapture?.(e.pointerId); } catch (_) {}
                        if (controls) controls.enabled = false;
                        dom.style.cursor = 'grabbing';
                        ownCursorActive = true;
                        e.stopImmediatePropagation();
                        e.preventDefault();
                      }
                    }
                  };

                  const onMove = (e) => {
                    if (placeActive) {
                      if (placeLockedSnap) {
                        if (Math.hypot(e.clientX - placeLockedSnap.clientX, e.clientY - placeLockedSnap.clientY) > 36) {
                          placeLockedSnap = null;
                          tentSnap?.hideReticle();
                        } else {
                          return;
                        }
                      }

                      if (placePlane && placeSpec) {
                        rc.setFromCamera(getNDC(e), camera);
                        const hit = new THREE.Vector3();
                        if (rc.ray.intersectPlane(placePlane, hit)) {
                          let delta = hit.clone().sub(dragStartAnchor);
                          let uLen = delta.dot(placeSpec.uAxis);
                          let vLen = delta.dot(placeSpec.vAxis);
                          if (e.ctrlKey) {
                            if (Math.abs(uLen) >= Math.abs(vLen)) vLen = 0;
                            else uLen = 0;
                          }
                          if (e.shiftKey && hints.snapStep > 0) {
                            uLen = Math.round(uLen / hints.snapStep) * hints.snapStep;
                            vLen = Math.round(vLen / hints.snapStep) * hints.snapStep;
                          }
                          const nextPt = dragStartAnchor.clone()
                            .addScaledVector(placeSpec.uAxis, uLen)
                            .addScaledVector(placeSpec.vAxis, vLen);
                          applyAnchoredWorldMove(nextPt, { planeKey: placeSpec.axis, worldPos: nextPt });
                          manip.planeFlipper?._updateTether(dragStartAnchor, nextPt, placeSpec.colorHex);
                          updateHudReadout();
                          hints.onDragMove?.({ worldPos: nextPt.clone(), planeKey: placeSpec.axis });
                        }
                      }
                      return;
                    }

                    if (manip.isDragging()) {
                      if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
                      if (e.buttons !== undefined && (e.buttons & 1) === 0) {
                        endActiveDrag();
                        return;
                      }
                      if (dragTentativeSnap && Math.hypot(e.clientX - dragTentativeSnap.clientX, e.clientY - dragTentativeSnap.clientY) > 36) {
                        dragTentativeSnap = null;
                        tentSnap?.hideReticle();
                      }
                      manip.updateDrag(e);
                      return;
                    }

                    if (!manip.group.visible) return;
                    const now = performance.now();
                    if (now - lastHoverAt < 40) return;
                    lastHoverAt = now;

                    rc.setFromCamera(getNDC(e), camera);
                    const chipHits = rc.intersectObjects(manip.getChipTargets(), false);
                    if (chipHits.length > 0) {
                      hoveredChip = chipHits[0].object;
                      manip.planeFlipper.setHoverZone(null);
                      manip._layoutWidgetChips?.();
                      dom.style.cursor = 'pointer';
                      ownCursorActive = true;
                      return;
                    }
                    if (hoveredChip) {
                      hoveredChip = null;
                      manip._layoutWidgetChips?.();
                    }

                    if (manip.mode === 'planeFlip') {
                      const hits = rc.intersectObjects(manip.getHitTargets(), false);
                      if (hits.length > 0) {
                        const ho = hits[0].object;
                        const zone = ho.userData?.isPlaneArrow ? 'arrow' : (ho.userData?.isPlaneRim ? 'rim' : 'disc');
                        manip.planeFlipper.setHoverZone(zone);
                        dom.style.cursor = zone === 'rim' ? 'grab' : 'move';
                        ownCursorActive = true;
                        return;
                      }
                      manip.planeFlipper.setHoverZone(null);
                    }

                    if (ownCursorActive) {
                      dom.style.cursor = 'default';
                      ownCursorActive = false;
                    }
                  };

                  const onUp = (e) => {
                    if (e.button === 2 && rmbDown) {
                      const dist = Math.hypot(e.clientX - rmbDown.x, e.clientY - rmbDown.y);
                      rmbDown = null;
                      if (dist <= 5) {
                        suppressContextMenuUntil = performance.now() + 450;
                        if (placeActive) {
                          cancelPlaceMode();
                          e.preventDefault();
                          return;
                        }
                        if (controls) {
                          controls._stickyWobblePivot = manip._anchorWorld.clone();
                        }
                        manip.dispose();
                        e.preventDefault();
                        return;
                      }
                    }
                    if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
                    if (manip.isDragging() || activePointerId !== null) {
                      endActiveDrag();
                    }
                  };

                  const onContextMenu = (e) => {
                    if (performance.now() < suppressContextMenuUntil) {
                      e.preventDefault();
                      e.stopPropagation();
                    }
                  };

                  const onLostCapture = () => {
                    if (manip.isDragging() || activePointerId !== null) {
                      endActiveDrag();
                    }
                  };

                  const onBlur = () => {
                    if (manip.isDragging() || activePointerId !== null) {
                      endActiveDrag();
                    }
                  };

                  const onKey = (e) => {
                    if (!manip.group.visible) return;
                    const tag = e.target?.tagName;
                    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;

                    const k = e.key.toLowerCase();
                    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && k === 'z') {
                      e.preventDefault();
                      manip.undo();
                      return;
                    }

                    if (e.key === 'Escape') {
                      if (kchScope?.pendingFirstItem && kchScope.exit?.()) {
                        e.preventDefault();
                        return;
                      }
                      if (placeActive) {
                        cancelPlaceMode();
                      } else if (manip.isDragging()) {
                        manip.undo();
                      } else {
                        manip.dispose();
                      }
                      return;
                    }

                    let nextMode = null;
                    if (k === '1') nextMode = 'planeFlip';
                    else if (k === '2') nextMode = 'dial';
                    else if (k === '3') nextMode = 'scale';

                    if (nextMode && hints.allowedModes.includes(nextMode)) {
                      if (placeActive) cancelPlaceMode();
                      manip.setMode(nextMode);
                      syncVisualAnchors(false);
                      manip.refreshWidgetChips?.();
                      updateHudReadout();
                      hints.onModeChanged?.(nextMode);
                      return;
                    }

                    if (!kchScope) {
                      if (k === 'm' && hints.allowedModes.includes('planeFlip')) {
                        if (placeActive) cancelPlaceMode();
                        manip.setMode('planeFlip');
                        syncVisualAnchors(false); manip.refreshWidgetChips?.(); updateHudReadout();
                      } else if (k === 'r' && hints.allowedModes.includes('dial')) {
                        if (placeActive) cancelPlaceMode();
                        manip.setMode('dial');
                        syncVisualAnchors(false); manip.refreshWidgetChips?.(); updateHudReadout();
                      } else if (k === 'z' && hints.allowedModes.includes('scale')) {
                        if (placeActive) cancelPlaceMode();
                        manip.setMode('scale');
                        syncVisualAnchors(false); manip.refreshWidgetChips?.(); updateHudReadout();
                      } else if (k === 'p' && hints.allowTranslate) {
                        e.preventDefault();
                        if (placeActive) cancelPlaceMode();
                        else beginPlaceMode();
                      } else if (k === 't' && manip.mode === 'planeFlip') {
                        e.preventDefault();
                        setPlaneAxisDirect('y');
                      } else if (k === 'f' && manip.mode === 'planeFlip') {
                        e.preventDefault();
                        setPlaneAxisDirect('z');
                      } else if (k === 's' && manip.mode === 'planeFlip') {
                        e.preventDefault();
                        setPlaneAxisDirect('x');
                      } else if (e.key === ' ') {
                        if (manip.mode === 'planeFlip') {
                          manip.planeFlipper.flipNextPlane();
                          manip.refreshWidgetChips?.();
                          updateHudReadout();
                          e.preventDefault();
                        } else if (manip.mode === 'dial') {
                          manip.dial.cycleAxis();
                          manip.refreshWidgetChips?.();
                          updateHudReadout();
                          e.preventDefault();
                        }
                      } else if (k === 'w') {
                        toggleFrameModeAction();
                      } else if (k === 'g' && hints.supportSurfaceRegistry) {
                        toggleGravityAction();
                      }
                    }
                  };

                  dom.addEventListener('pointerdown', onDown, true);
                  dom.addEventListener('contextmenu', onContextMenu, true);
                  dom.addEventListener('lostpointercapture', onLostCapture);
                  window.addEventListener('pointermove', onMove, true);
                  window.addEventListener('pointerup', onUp, true);
                  window.addEventListener('pointercancel', onUp, true);
                  window.addEventListener('blur', onBlur);
                  window.addEventListener('keydown', onKey);

                  const origDispose = manip.dispose.bind(manip);
                  manip.dispose = () => {
                    if (isDisposed) return;
                    isDisposed = true;
                    if (placeActive) cancelPlaceMode();
                    releasePointer();
                    if (kchScope) {
                      kchScope.destroy();
                      kchScope = null;
                    }
                    if (tentSnap) {
                      tentSnap.dispose();
                    }
                    hints.supportSurfaceRegistry?.hideHighlight?.();
                    if (controls) controls.enabled = true;
                    if (ownCursorActive) dom.style.cursor = 'default';
                    dom.removeEventListener('pointerdown', onDown, true);
                    setTimeout(() => dom.removeEventListener('contextmenu', onContextMenu, true), 480);
                    dom.removeEventListener('lostpointercapture', onLostCapture);
                    window.removeEventListener('pointermove', onMove, true);
                    window.removeEventListener('pointerup', onUp, true);
                    window.removeEventListener('pointercancel', onUp, true);
                    window.removeEventListener('blur', onBlur);
                    window.removeEventListener('keydown', onKey);
                    if (manip._outlineFX) {
                      manip._outlineFX.dispose();
                      manip._outlineFX = null;
                    }
                    if (manip._selectionBoxHelper) {
                      if (manip._selectionBoxHelper.userData?.dispose) {
                        manip._selectionBoxHelper.userData.dispose();
                      } else {
                        manip._selectionBoxHelper.geometry?.dispose?.();
                        manip._selectionBoxHelper.material?.dispose?.();
                      }
                      manip._selectionBoxHelper = null;
                    }
                    hudRefs?.cleanupDrag?.();
                    if (hudRefs?.hud && hudRefs.hud.parentElement) {
                      hudRefs.hud.parentElement.removeChild(hudRefs.hud);
                    }
                    hudRefs = null;
                    origDispose();
                    hints.onDismiss?.();
                  };

                  manip.setAnchorPosition(getAnchorForMode(manip.mode));
                  return manip;
                }
  setMode(mode) {
        const valid = ['planeFlip', 'dial', 'scale', 'axisGesture', 'click'];
        const prevMode = this.mode;
        this.mode = valid.includes(mode) ? mode : 'planeFlip';
        this._activeFreeTool = null;

        if (this.mode === 'dial' && prevMode === 'planeFlip' && this.planeFlipper?.activePlane) {
          this.dial.setAxis(this.planeFlipper.activePlane);
        }

        this.planeFlipper.group.visible = this.mode === 'planeFlip';
        this.axisGesture.group.visible = this.mode === 'axisGesture';
        this.dial.group.visible = this.mode === 'dial';
        if (this.mode === 'dial') {
          this.dial.setRingMode({ multiAxis: this.hints.multiAxisDial, ringHitOnly: false, scaleMult: 1.0 });
        }
        this.scaleHandles.group.visible = this.mode === 'scale';
        if (this._selectionBoxHelper) {
          this._selectionBoxHelper.visible = this.mode !== 'scale';
        }
        return this.mode;
      }
  cycleMode() {
    const pool = this.hints.allowedModes || ['planeFlip', 'axisGesture', 'dial', 'scale'];
    const idx = pool.indexOf(this.mode);
    const next = pool[(idx + 1) % pool.length];
    this.setMode(next);
    this.hints.onModeChanged?.(next);
    return next;
  }

  setVisible(vis) {
    this.group.visible = Boolean(vis);
  }

  setVisualScale(s) {
    this._userVisualScale = Math.max(0.05, Number(s) || 1.0);
    this.planeFlipper.setVisualScale(this._userVisualScale);
    this.axisGesture.setVisualScale(this._userVisualScale);
    this.dial.setVisualScale(this._userVisualScale);
    this.scaleHandles.setVisualScale(this._userVisualScale);
  }

  _applyAdaptiveCameraScale() {
    if (!this.camera || !this.hints.autoScaleWithCamera) return;
    const dist = this.camera.position.distanceTo(this._anchorWorld);
    if (!Number.isFinite(dist) || dist <= 0) return;
    const raw = dist * this.hints.cameraScaleFactor * this._userVisualScale;
    const clamped = Math.max(this.hints.minVisualScale, Math.min(this.hints.maxVisualScale, raw));
    this.planeFlipper.setVisualScale(clamped);
    this.axisGesture.setVisualScale(clamped);
    this.dial.setVisualScale(clamped);
    this.scaleHandles.setVisualScale(clamped);
  }

  setAnchorPosition(worldPos) {
    if (!worldPos) return;
    this._anchorWorld.copy(worldPos);
    this.planeFlipper.setAnchorPosition(worldPos);
    this.axisGesture.setAnchorPosition(worldPos);
    this.dial.setAnchorPosition(worldPos);
    this.scaleHandles.setAnchorPosition(worldPos);
  }

  setReferenceObject(obj) {
    this.frame.setReferenceObject(obj);
  }

  getActiveTool() {
    if (this.mode === 'axisGesture') return this.axisGesture;
    if (this.mode === 'dial') return this.dial;
    if (this.mode === 'scale') return this.scaleHandles;
    if (this.mode === 'planeFlip') return this.planeFlipper;
    return null;
  }

  getHitTargets() {
      if (!this.group.visible) return [];
      const t = this.getActiveTool();
      return t ? t.getHitTargets() : [];
    }

  beginDrag(ev, hitWorld = null, opts = {}) {
      const t = this.getActiveTool();
      return t ? t.beginDrag(ev, hitWorld, opts) : false;
    }

  updateDrag(ev) {
      const t = this.getActiveTool();
      return t ? t.updateDrag(ev) : false;
    }

  endDrag() {
      const t = this.getActiveTool();
      return t ? t.endDrag() : null;
    }
  dismiss() {
    this.planeFlipper.dismiss();
    this.axisGesture.dismiss();
    this.dial.dismiss();
    this.scaleHandles.dismiss();
  }

  isDragging() {
      const t = this.getActiveTool();
      return Boolean(t && t._drag);
    }

  update(dtSec = 0.016) {
        if (!this.group.visible) return;
        if (this.mode === 'planeFlip') this.planeFlipper.update(dtSec);
        else if (this.mode === 'axisGesture') this.axisGesture.update(dtSec);
        else if (this.mode === 'dial') this.dial.update(dtSec);
        else if (this.mode === 'scale') this.scaleHandles.update(dtSec);
        this._updateOutlineFx?.(dtSec);
        this._layoutWidgetChips?.();
        this._layoutAttachedHud?.();
      }
  dispose() {
      this.planeFlipper.dispose();
      this.axisGesture.dispose();
      this.dial.dispose();
      this.scaleHandles.dispose();
      if (Array.isArray(this._widgetChips)) {
        for (const sp of this._widgetChips) {
          try { sp.material?.map?.dispose?.(); } catch (e) {}
          try { sp.material?.dispose?.(); } catch (e) {}
        }
        this._widgetChips = [];
      }
      if (this._chipGroup && this._chipGroup.parent) {
        this._chipGroup.parent.remove(this._chipGroup);
      }
      this._chipGroup = null;
      if (this.group && this.group.parent) {
        this.group.parent.remove(this.group);
      }
    }
  _applyViewDepth(worldPos) {
      if (!this.hints?.autoViewDepth || !worldPos || !this.camera) return null;
      const controls = this._attachedControls || null;
      if (typeof globalThis.ViewDepth3D !== 'undefined' && typeof globalThis.ViewDepth3D.setViewDepth === 'function') {
        return globalThis.ViewDepth3D.setViewDepth(worldPos, {
          camera: this.camera,
          controls,
          target: controls?.target || this._attachedTarget || null
        });
      }
      const target = controls?.target || this._attachedTarget;
      if (!target) return null;
      const cx = this.camera.position.x;
      const cy = this.camera.position.y;
      const cz = this.camera.position.z;
      const dx = target.x - cx;
      const dy = target.y - cy;
      const dz = target.z - cz;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-6) return null;
      const vx = dx / len, vy = dy / len, vz = dz / len;
      let dot = (worldPos.x - cx) * vx + (worldPos.y - cy) * vy + (worldPos.z - cz) * vz;
      if (dot <= 1e-4) return null;
      dot = Math.max(Math.max(0.15, controls?.minDistance || 0.15), dot);
      target.set(cx + vx * dot, cy + vy * dot, cz + vz * dot);
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld(true);
      return [target.x, target.y, target.z];
    }

  lockCameraScale() {
      if (!this.camera || !this.hints.autoScaleWithCamera) return this._userVisualScale;
      const dist = this.camera.position.distanceTo(this._anchorWorld);
      if (!Number.isFinite(dist) || dist <= 0) return this._userVisualScale;
      const raw = dist * this.hints.cameraScaleFactor * this._userVisualScale;
      const clamped = Math.max(this.hints.minVisualScale, Math.min(this.hints.maxVisualScale, raw));
      this._lockedVisualScale = clamped;
      this.planeFlipper.setVisualScale(clamped);
      this.axisGesture.setVisualScale(clamped);
      this.dial.setVisualScale(clamped);
      this.scaleHandles.setVisualScale(clamped);
      return clamped;
    }

  getChipTargets() {
        if (!this.group.visible || !this._chipGroup || !this._chipGroup.visible) return [];
        return this._widgetChips.filter((sp) => sp.visible);
      }
  hasMoved() {
      const t = this.getActiveTool();
      return Boolean(t && t._drag && t._drag.moved);
    }

  cancelMicroDrag() {
      this.dismiss();
      if (this._attachedControls) this._attachedControls.enabled = true;
      if (this.domElement) this.domElement.style.cursor = 'default';
      return true;
    }

  static _solveSurfaceConstraint(THREE, targetObject, nextWorld, state, opts = {}) {
        const registry = opts.registry;
        const scene = opts.scene;
        let gravityEnabled = true;
        let activeSurfaceLabel = null;
        if (!registry) return { nextWorld, gravityEnabled, activeSurfaceLabel };

        if (state.is3DSnap) {
          if (state.surfaceKind === 'wall') {
            const candCtr = nextWorld.clone().add(state.dragStartCenterOffset);
            const wall = registry.findVerticalSurface(candCtr, {
              excludeObject: targetObject,
              maxDistance: 0.45,
              THREE
            });
            if (wall && Math.abs(wall.signedDist) <= 0.14) {
              activeSurfaceLabel = wall.label;
              registry.showHighlight?.(scene, wall, THREE);
            } else {
              gravityEnabled = false;
              registry.hideHighlight?.();
            }
          } else {
            const qx = nextWorld.x + state.dragStartCenterOffsetX;
            const qz = nextWorld.z + state.dragStartCenterOffsetZ;
            const proposedBottomY = nextWorld.y - state.dragStartBottomOffset;
            const surf = registry.findSupportingSurface(qx, qz, proposedBottomY, {
              excludeObject: targetObject,
              stepUpTolerance: 0.08,
              fallbackFloorY: opts.groundY !== null && opts.groundY !== undefined ? opts.groundY : 0.0,
              THREE
            });
            if (surf && Math.abs(proposedBottomY - surf.topY) <= 0.03) {
              activeSurfaceLabel = surf.label;
              registry.showHighlight?.(scene, surf, THREE);
            } else {
              gravityEnabled = false;
              registry.hideHighlight?.();
            }
          }
          return { nextWorld, gravityEnabled, activeSurfaceLabel };
        }

        if (state.surfaceKind === 'wall') {
          const candCtr = nextWorld.clone().add(state.dragStartCenterOffset);
          const wall = registry.findVerticalSurface(candCtr, {
            excludeObject: targetObject,
            maxDistance: 0.55,
            THREE
          });
          if (wall) {
            const distFromFace = candCtr.dot(wall.normal) - state.dragStartHalfDepth - wall.planeOffset;
            if (Math.abs(distFromFace) > 0.22) {
              gravityEnabled = false;
              registry.hideHighlight?.();
            } else {
              nextWorld.addScaledVector(wall.normal, -distFromFace);
              activeSurfaceLabel = wall.label;
              registry.showHighlight?.(scene, wall, THREE);
            }
          }
        } else {
          const qx = nextWorld.x + state.dragStartCenterOffsetX;
          const qz = nextWorld.z + state.dragStartCenterOffsetZ;
          const proposedBottomY = nextWorld.y - state.dragStartBottomOffset;
          const surf = registry.findSupportingSurface(qx, qz, proposedBottomY, {
            excludeObject: targetObject,
            stepUpTolerance: 0.28,
            fallbackFloorY: opts.groundY !== null && opts.groundY !== undefined ? opts.groundY : 0.0,
            THREE
          });
          if (surf) {
            const isVerticalMove = state.planeKey === 'x' || state.planeKey === 'z';
            if (isVerticalMove && proposedBottomY > surf.topY + 0.12) {
              gravityEnabled = false;
              registry.hideHighlight?.();
            } else {
              nextWorld.y = surf.topY + state.dragStartBottomOffset;
              activeSurfaceLabel = surf.label;
              registry.showHighlight?.(scene, surf, THREE);
            }
          }
        }
        return { nextWorld, gravityEnabled, activeSurfaceLabel };
      }

  static _attachKeyCommandScope(dom, hud, manip, actions) {
        if (typeof globalThis.KeyCommandHandler === 'undefined' || typeof globalThis.PopupBox === 'undefined') {
          return null;
        }
        globalThis.KeyCommandHandler.init();
        globalThis.PopupBox.init();
        const scope = globalThis.KeyCommandHandler.createScope('manip_' + Math.random().toString(36).slice(2, 8), {
          container: dom,
          extraContainers: hud ? [hud] : [],
          requireFocusOrHover: true,
          priority: 30
        });

        scope.addKeyCommand('&place / move', '', 'toggle click-move-click mode', (type) => {
          if (type === 'command') return actions.togglePlace();
          if (type === 'queryactive') return actions.canTranslate();
          if (type === 'querystate') return actions.isPlacing();
        });
        scope.addKeyCommand('&world / local', '', 'toggle world / object-local coordinates', (type) => {
          if (type === 'command') return actions.toggleFrame();
          if (type === 'queryactive') return true;
          if (type === 'querystate') return manip.frame.frameMode === 'local';
        });
        scope.addKeyCommand('&red plane/axis', '', 'align to Red plane/axis (X)', (type) => {
          if (type === 'command') return actions.setRgbAxis('x', 'Red');
          if (type === 'queryactive') return manip.mode === 'planeFlip' || manip.mode === 'dial';
        });
        scope.addKeyCommand('&green plane/axis', '', 'align to Green plane/axis (Y)', (type) => {
          if (type === 'command') return actions.setRgbAxis('y', 'Green');
          if (type === 'queryactive') return manip.mode === 'planeFlip' || manip.mode === 'dial';
        });
        scope.addKeyCommand('&blue plane/axis', '', 'align to Blue plane/axis (Z)', (type) => {
          if (type === 'command') return actions.setRgbAxis('z', 'Blue');
          if (type === 'queryactive') return manip.mode === 'planeFlip' || manip.mode === 'dial';
        });
        scope.addKeyCommand('&top plane', '', 'align SmartPlane to Top (Green)', (type) => {
          if (type === 'command') return actions.setRgbAxis('y', 'Top');
          if (type === 'queryactive') return manip.mode === 'planeFlip';
        });
        scope.addKeyCommand('&front plane', '', 'align SmartPlane to Front (Blue)', (type) => {
          if (type === 'command') return actions.setRgbAxis('z', 'Front');
          if (type === 'queryactive') return manip.mode === 'planeFlip';
        });
        scope.addKeyCommand('&side plane', '', 'align SmartPlane to Side (Red)', (type) => {
          if (type === 'command') return actions.setRgbAxis('x', 'Side');
          if (type === 'queryactive') return manip.mode === 'planeFlip';
        });
        scope.addKeyCommand('SPACE', '', 'flip SmartPlane / cycle dial axis', (type) => {
          if (type === 'command') return actions.flipOrCycle();
          if (type === 'queryactive') return manip.mode === 'planeFlip' || manip.mode === 'dial';
        });
        if (actions.hasRegistry()) {
          scope.addKeyCommand('s&urface stick', '', 'toggle soft surface/wall sticking', (type) => {
            if (type === 'command') return actions.toggleGravity();
            if (type === 'queryactive') return true;
            if (type === 'querystate') return actions.isGravityOn();
          });
        }
        scope.addKeyCommand('s&martplane', '', 'SmartPlane move/rotate mode', (type) => {
          if (type === 'command') return actions.switchMode('planeFlip');
          if (type === 'queryactive') return actions.hasMode('planeFlip');
          if (type === 'querystate') return manip.mode === 'planeFlip';
        });
        scope.addKeyCommand('&dial rotate', '', 'Dial rotation mode', (type) => {
          if (type === 'command') return actions.switchMode('dial');
          if (type === 'queryactive') return actions.hasMode('dial');
          if (type === 'querystate') return manip.mode === 'dial';
        });
        scope.addKeyCommand('re&size', '', 'Scale / Resize mode', (type) => {
          if (type === 'command') return actions.switchMode('scale');
          if (type === 'queryactive') return actions.hasMode('scale');
          if (type === 'querystate') return manip.mode === 'scale';
        });

        scope.activate();
        return scope;
      }

  static _attachDoubleTapModifiers(dom, state) {
        let lastCtrlUp = 0;
        let lastShiftUp = 0;
        let ctrlDownAt = 0;
        let shiftDownAt = 0;
        let ctrlUsed = false;
        let shiftUsed = false;

        const onDown = (e) => {
          const tag = e.target?.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
          if (e.repeat) return;
          if (e.key === 'Control') {
            ctrlDownAt = performance.now();
            ctrlUsed = false;
          } else if (e.key === 'Shift') {
            shiftDownAt = performance.now();
            shiftUsed = false;
          }
        };

        const onMove = (e) => {
          if (state.isBusy?.()) {
            if (e.ctrlKey) ctrlUsed = true;
            if (e.shiftKey) shiftUsed = true;
          }
        };

        const onUp = (e) => {
          const tag = e.target?.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
          const now = performance.now();
          if (e.key === 'Control') {
            if (!ctrlUsed && ctrlDownAt && (now - ctrlDownAt) < 280) {
              if (lastCtrlUp && (now - lastCtrlUp) < 350) {
                lastCtrlUp = 0;
                state.onDoubleCtrl?.();
              } else {
                lastCtrlUp = now;
              }
            }
            ctrlDownAt = 0;
          } else if (e.key === 'Shift') {
            if (!shiftUsed && shiftDownAt && (now - shiftDownAt) < 280) {
              if (lastShiftUp && (now - lastShiftUp) < 350) {
                lastShiftUp = 0;
                state.onDoubleShift?.();
              } else {
                lastShiftUp = now;
              }
            }
            shiftDownAt = 0;
          }
        };

        window.addEventListener('keydown', onDown);
        window.addEventListener('pointermove', onMove, true);
        window.addEventListener('keyup', onUp);
        return () => {
          window.removeEventListener('keydown', onDown);
          window.removeEventListener('pointermove', onMove, true);
          window.removeEventListener('keyup', onUp);
        };
      }
}

globalThis.AccuDrawContextHints = AccuDrawContextHints;
globalThis.RelativeFrame3D = RelativeFrame3D;
globalThis.TwoBoneIKSolver3D = TwoBoneIKSolver3D;
globalThis.PlaneFlipper3D = PlaneFlipper3D;
globalThis.AxisGesture3D = AxisGesture3D;
globalThis.Dial3D = Dial3D;
globalThis.ScaleHandles3D = ScaleHandles3D;
globalThis.AccuDrawManipulator = AccuDrawManipulator;

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    AccuDrawContextHints,
    RelativeFrame3D,
    TwoBoneIKSolver3D,
    PlaneFlipper3D,
    AxisGesture3D,
    Dial3D,
    ScaleHandles3D,
    AccuDrawManipulator,
  };
}