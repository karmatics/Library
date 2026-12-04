/**
 * PlaneFlipper3D
 * View-ranked plane disc, circle-wide hit/pop-to-cursor after grid snap
 * Extracted from Library/AccuDrawManipulator.js for modular loading.
 */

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

globalThis.PlaneFlipper3D = PlaneFlipper3D;
if (typeof window !== 'undefined') window.PlaneFlipper3D = PlaneFlipper3D;
if (typeof module !== 'undefined' && module.exports) module.exports = PlaneFlipper3D;
