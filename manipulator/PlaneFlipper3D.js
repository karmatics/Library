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
          this.canRotatePlane = typeof opts.canRotatePlane === 'function' ? opts.canRotatePlane : null;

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
          this._hoverArrowAxis = null;
          this._hoverArrowSign = 0;
          this._hoverRimAngle = 0;
          this._syncedPlaneKey = null;
          this._flipAnim = null;
          this._drag = null;

          this._anchorWorld = new this.THREE.Vector3();
          this._liveWorld = new this.THREE.Vector3();

          this._discGroup = null;
          this._moveArrowsGroup = null;
          this._uArrowGroup = null;
          this._vArrowGroup = null;
          this._arrowHits = [];
          this._fillMat = null;
          this._rimMat = null;
          this._innerMat = null;
          this._uMat = null;
          this._vMat = null;
          this._sweepMat = null;
          this._sweepMesh = null;
          this._rimVisualGroup = null;
          this._rimHoverCueGroup = null;
          this._rimHoverCueMat = null;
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
            const innerHitR = R * 0.74;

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
            this._ticksMat = new THREE.MeshBasicMaterial({
              color: 0x1ee87a,
              transparent: true,
              opacity: 0.88,
              side: THREE.DoubleSide,
              depthWrite: false,
              depthTest: false,
              toneMapped: false
            });
            this._originMat = new THREE.MeshBasicMaterial({
              color: 0x1ee87a,
              transparent: true,
              opacity: 0.92,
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
            this._rimHoverCueMat = new THREE.MeshBasicMaterial({
              color: 0xfef08a,
              transparent: true,
              opacity: 0.96,
              side: THREE.DoubleSide,
              depthWrite: false,
              depthTest: false,
              toneMapped: false
            });
            this._disposables.push(
              this._fillMat, this._rimMat, this._ticksMat, this._originMat,
              this._innerMat, this._uMat, this._vMat, this._sweepMat, this._rimHoverCueMat
            );

            const hitDiscGeo = new THREE.CircleGeometry(innerHitR, 36);
            const hitMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
            this._hitDisc = new THREE.Mesh(hitDiscGeo, hitMat);
            this._hitDisc.userData.isAccuDrawManipulator = true;
            this._hitDisc.userData.isPlaneDisc = true;
            this._hitDisc.userData.isPickable = false;
            grp.add(this._hitDisc);

            const hitRimGeo = new THREE.RingGeometry(innerHitR, R * 1.08, 48);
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
            const originDot = new THREE.Mesh(originGeo, this._originMat);
            [fillMesh, innerMesh, originDot].forEach((m) => {
              m.renderOrder = 25;
              m.raycast = () => {};
            });
            grp.add(fillMesh, innerMesh, originDot);

            const arrowsGrp = new THREE.Group();
            arrowsGrp.raycast = () => {};
            const uGrp = new THREE.Group();
            uGrp.raycast = () => {};
            const vGrp = new THREE.Group();
            vGrp.raycast = () => {};
            this._uArrowGroup = uGrp;
            this._vArrowGroup = vGrp;
            this._arrowHits = [];

            const shaftGeo = new THREE.BoxGeometry(R * 0.34, R * 0.046, R * 0.028);
            const arrowGeo = new THREE.ConeGeometry(R * 0.094, R * 0.21, 12);
            arrowGeo.rotateZ(-Math.PI * 0.5);
            const arrowHitGeo = new THREE.BoxGeometry(R * 0.50, R * 0.30, R * 0.14);

            const addMoveArrow = (dirSign, isU, mat, targetGrp) => {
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
              hitBox.userData.planeSign = dirSign;
              hitBox.userData.isPickable = false;

              const shaftCenter = R * 1.07;
              const headCenter = R * 1.33;
              if (isU) {
                shaft.position.set(dirSign * shaftCenter, 0, 0);
                arrow.position.set(dirSign * headCenter, 0, 0);
                hitBox.position.set(dirSign * (R * 1.31), 0, 0);
                if (dirSign < 0) arrow.rotation.z = Math.PI;
              } else {
                shaft.rotation.z = Math.PI * 0.5;
                shaft.position.set(0, dirSign * shaftCenter, 0);
                arrow.rotation.z = dirSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
                arrow.position.set(0, dirSign * headCenter, 0);
                hitBox.rotation.z = Math.PI * 0.5;
                hitBox.position.set(0, dirSign * (R * 1.31), 0);
              }
              targetGrp.add(shaft, arrow, hitBox);
              this._arrowHits.push(hitBox);
            };
            addMoveArrow(1, true, this._uMat, uGrp);
            addMoveArrow(-1, true, this._uMat, uGrp);
            addMoveArrow(1, false, this._vMat, vGrp);
            addMoveArrow(-1, false, this._vMat, vGrp);
            arrowsGrp.add(uGrp, vGrp);
            arrowsGrp.visible = this.allowTranslate;
            this._moveArrowsGroup = arrowsGrp;
            grp.add(arrowsGrp);

            const rimGrp = new THREE.Group();
            rimGrp.raycast = () => {};
            const rimGeo = new THREE.RingGeometry(R * 0.915, R * 1.015, 64);
            const rimMesh = new THREE.Mesh(rimGeo, this._rimMat);
            rimMesh.renderOrder = 26;
            rimMesh.raycast = () => {};
            this._rimRingMesh = rimMesh;
            rimGrp.add(rimMesh);

            const ticksGrp = new THREE.Group();
            ticksGrp.raycast = () => {};
            const tickGeo = new THREE.BoxGeometry(R * 0.022, R * 0.078, R * 0.016);
            for (let i = 0; i < 24; i++) {
              if (i % 6 === 0) continue;
              const a = (i / 24) * Math.PI * 2;
              const tMesh = new THREE.Mesh(tickGeo, this._ticksMat);
              const tr = R * 1.032;
              tMesh.position.set(Math.cos(a) * tr, Math.sin(a) * tr, 0);
              tMesh.rotation.z = a - Math.PI * 0.5;
              tMesh.renderOrder = 26;
              tMesh.raycast = () => {};
              ticksGrp.add(tMesh);
            }
            ticksGrp.visible = this.allowRimRotate;
            this._ticksGroup = ticksGrp;
            rimGrp.add(ticksGrp);

            // Curved bidirectional rotation hover cue placed along rim at hovered angle
            const cueGrp = new THREE.Group();
            cueGrp.visible = false;
            cueGrp.raycast = () => {};
            const cueArcR = R * 1.15;
            const cueArcGeo = new THREE.RingGeometry(cueArcR - R * 0.022, cueArcR + R * 0.022, 18, 1, -0.34, 0.68);
            const cueArc = new THREE.Mesh(cueArcGeo, this._rimHoverCueMat);
            cueArc.renderOrder = 30;
            cueArc.raycast = () => {};
            const cueConeGeo = new THREE.ConeGeometry(R * 0.056, R * 0.135, 10);
            const coneCcw = new THREE.Mesh(cueConeGeo, this._rimHoverCueMat);
            coneCcw.position.set(Math.cos(0.35) * cueArcR, Math.sin(0.35) * cueArcR, 0);
            coneCcw.rotation.z = 0.35;
            coneCcw.renderOrder = 30;
            coneCcw.raycast = () => {};
            const coneCw = new THREE.Mesh(cueConeGeo, this._rimHoverCueMat);
            coneCw.position.set(Math.cos(-0.35) * cueArcR, Math.sin(-0.35) * cueArcR, 0);
            coneCw.rotation.z = Math.PI - 0.35;
            coneCw.renderOrder = 30;
            coneCw.raycast = () => {};
            const spokeGeo = new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(0, 0, 0),
              new THREE.Vector3(R * 0.94, 0, 0)
            ]);
            const spokeLine = new THREE.Line(spokeGeo, new THREE.LineBasicMaterial({
              color: 0xfef08a,
              transparent: true,
              opacity: 0.72,
              depthTest: false,
              toneMapped: false
            }));
            spokeLine.renderOrder = 29;
            spokeLine.raycast = () => {};
            cueGrp.add(cueArc, coneCcw, coneCw, spokeLine);
            this._rimHoverCueGroup = cueGrp;
            rimGrp.add(cueGrp);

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

            const normalStemGeo = new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(),
              new THREE.Vector3()
            ]);
            this._normalStemMat = new THREE.LineBasicMaterial({
              color: 0xfde047,
              transparent: true,
              opacity: 0.92,
              depthTest: false,
              toneMapped: false
            });
            this._normalStemLine = new THREE.Line(normalStemGeo, this._normalStemMat);
            this._normalStemLine.visible = false;
            this._normalStemLine.renderOrder = 29;
            this._normalStemLine.raycast = () => {};

            const normalBaseGeo = new THREE.RingGeometry(R * 0.20, R * 0.26, 28);
            this._normalBaseMat = new THREE.MeshBasicMaterial({
              color: 0xfde047,
              transparent: true,
              opacity: 0.72,
              side: THREE.DoubleSide,
              depthWrite: false,
              depthTest: false,
              toneMapped: false
            });
            this._normalBaseRing = new THREE.Mesh(normalBaseGeo, this._normalBaseMat);
            this._normalBaseRing.visible = false;
            this._normalBaseRing.renderOrder = 29;
            this._normalBaseRing.raycast = () => {};
            this.group.add(this._normalStemLine, this._normalBaseRing);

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
            const projRing = new THREE.Mesh(projRingGeo, this._originMat);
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
              cueArcGeo, cueConeGeo, spokeGeo, spokeLine.material,
              tetherGeo, this._tetherMat, axisGuideGeo, this._axisGuideMat,
              normalStemGeo, this._normalStemMat, normalBaseGeo, this._normalBaseMat,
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
            const canRot = this._isRimRotateAllowedForPlane(this.activePlane);
            if (this.allowTranslate && Array.isArray(this._arrowHits)) {
              for (const ah of this._arrowHits) {
                if (this._isAxisAllowed(ah.userData.planeAxis, this.activePlane)) {
                  targets.push(ah);
                }
              }
            }
            if (canRot && this._hitRim) targets.push(this._hitRim);
            if (this._hitDisc) {
              this._hitDisc.scale.setScalar(canRot ? 1.0 : (1.04 / 0.74));
              targets.push(this._hitDisc);
            }
            return targets;
          }
  setAnchorPosition(worldPos) {
      if (!worldPos) return;
      if (!this._drag && worldPos.distanceToSquared(this._anchorWorld) > 1e-6) {
        this._clearNormalStem();
      }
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
        this._syncOrientationToFrame(true);
        this._startFade(3.5, 1.0);
        this.onPlaneChanged?.(this.activePlane, this.frame.getPlaneSpec(this.activePlane));
        return this.activePlane;
      }

  _syncOrientationToFrame(animateFlip = false) {
            if (!this._discGroup) return;
            const prevPlane = this._syncedPlaneKey;
            if (!this._drag && !this.isPinned) {
              const ranked = this.frame.getEffectiveRankedPlanes(this.camera, this._anchorWorld);
              this.activePlane = ranked[0];
            }
            const planeChanged = Boolean(prevPlane && prevPlane !== this.activePlane);
            this._syncedPlaneKey = this.activePlane;

            const spec = this.frame.getPlaneSpec(this.activePlane);
            const mat = new this.THREE.Matrix4().makeBasis(spec.uAxis, spec.vAxis, spec.normal);
            const targetQuat = new this.THREE.Quaternion().setFromRotationMatrix(mat);
            const canRot = this._isRimRotateAllowedForPlane(this.activePlane);
            const allowU = this._isAxisAllowed('u', this.activePlane);
            const allowV = this._isAxisAllowed('v', this.activePlane);

            if (this._uArrowGroup) this._uArrowGroup.visible = allowU;
            if (this._vArrowGroup) this._vArrowGroup.visible = allowV;
            if (this._moveArrowsGroup) this._moveArrowsGroup.visible = allowU || allowV;
            if (this._ticksGroup) this._ticksGroup.visible = canRot;
            if (this._hitDisc) this._hitDisc.scale.setScalar(canRot ? 1.0 : (1.04 / 0.74));
            if (!canRot && this._hoverZone === 'rim') this._hoverZone = null;

            if ((animateFlip || planeChanged) && !this._drag && this.group.visible) {
              this._flipAnim = {
                startQuat: this._discGroup.quaternion.clone(),
                targetQuat,
                startFillCol: this._fillMat ? this._fillMat.color.clone() : new this.THREE.Color(spec.colorHex),
                targetFillCol: new this.THREE.Color(spec.colorHex),
                startUCol: this._uMat ? this._uMat.color.clone() : new this.THREE.Color(spec.uColor || spec.colorHex),
                targetUCol: new this.THREE.Color(spec.uColor || spec.colorHex),
                startVCol: this._vMat ? this._vMat.color.clone() : new this.THREE.Color(spec.vColor || spec.colorHex),
                targetVCol: new this.THREE.Color(spec.vColor || spec.colorHex),
                elapsed: 0,
                duration: 0.21
              };
            } else if (this._flipAnim) {
              this._flipAnim.targetQuat.copy(targetQuat);
            } else {
              this._discGroup.quaternion.copy(targetQuat);
              if (this._fillMat) this._fillMat.color.setHex(spec.colorHex);
              if (this._originMat) this._originMat.color.setHex(spec.colorHex);
              if (this._ticksMat) this._ticksMat.color.setHex(spec.colorHex);
              if (this._innerMat) this._innerMat.color.setHex(spec.colorHex);
              if (this._sweepMat) this._sweepMat.color.setHex(spec.colorHex);
              if (this._uMat) this._uMat.color.setHex(spec.uColor || spec.colorHex);
              if (this._vMat) this._vMat.color.setHex(spec.vColor || spec.colorHex);
            }
            this._applyAlpha(this._fadeAlpha);
          }

  _applyAlpha(alpha) {
            const isDragging = Boolean(this._drag);
            const spec = this.frame.getPlaneSpec(this.activePlane);
            const canRot = this._isRimRotateAllowedForPlane(this.activePlane);
            const allowU = this._isAxisAllowed('u', this.activePlane);
            const allowV = this._isAxisAllowed('v', this.activePlane);
            const canTrans = allowU || allowV;
            const rimHot = canRot && (
              (isDragging && this._drag.subMode === 'rotate') ||
              this._hoverZone === 'rim' ||
              (!canTrans && this._hoverZone === 'disc')
            );
            const arrowHotU = !isDragging && allowU && this._hoverZone === 'arrow' && this._hoverArrowAxis === 'u';
            const arrowHotV = !isDragging && allowV && this._hoverZone === 'arrow' && this._hoverArrowAxis === 'v';
            const discHot = !isDragging && this._hoverZone === 'disc' && canTrans;

            const fillOp = (isDragging && this._drag.subMode === 'move')
              ? 0.24
              : (discHot ? 0.22 : (rimHot ? 0.09 : 0.13));
            const rimOp = rimHot ? 1.0 : (canRot ? 0.86 : 0.42);

            if (this._fillMat) this._fillMat.opacity = fillOp * alpha;
            if (this._rimMat) {
              if (!this._flipAnim) {
                this._rimMat.color.setHex(rimHot ? 0xfef08a : spec.colorHex);
              }
              this._rimMat.opacity = rimOp * alpha;
            }
            if (this._ticksMat) {
              if (!this._flipAnim) {
                this._ticksMat.color.setHex(rimHot ? 0xfef08a : spec.colorHex);
              }
              this._ticksMat.opacity = (rimHot ? 1.0 : 0.86) * alpha;
            }
            if (this._ticksGroup) {
              this._ticksGroup.visible = canRot;
            }
            if (this._rimRingMesh) {
              this._rimRingMesh.scale.setScalar(canRot ? 1.0 : 0.96);
            }
            if (this._rimVisualGroup) {
              this._rimVisualGroup.scale.setScalar(rimHot ? 1.065 : 1.0);
            }
            if (this._rimHoverCueGroup) {
              this._rimHoverCueGroup.visible = Boolean(rimHot && !isDragging);
              if (this._rimHoverCueGroup.visible) {
                this._rimHoverCueGroup.rotation.z = this._hoverRimAngle || 0;
              }
            }
            if (this._rimHoverCueMat) {
              this._rimHoverCueMat.opacity = 0.96 * alpha;
            }

            if (this._uArrowGroup) {
              this._uArrowGroup.visible = allowU;
              this._uArrowGroup.scale.setScalar(arrowHotU ? 1.24 : (arrowHotV ? 0.90 : 1.0));
            }
            if (this._vArrowGroup) {
              this._vArrowGroup.visible = allowV;
              this._vArrowGroup.scale.setScalar(arrowHotV ? 1.24 : (arrowHotU ? 0.90 : 1.0));
            }
            if (this._moveArrowsGroup) {
              this._moveArrowsGroup.visible = canTrans;
            }
            if (this._originMat) this._originMat.opacity = 0.92 * alpha;
            if (this._innerMat) this._innerMat.opacity = (discHot ? 0.44 : 0.28) * alpha;
            if (this._uMat) {
              this._uMat.opacity = (arrowHotU ? 1.0 : (arrowHotV ? 0.36 : (discHot ? 1.0 : 0.92))) * alpha;
            }
            if (this._vMat) {
              this._vMat.opacity = (arrowHotV ? 1.0 : (arrowHotU ? 0.36 : (discHot ? 1.0 : 0.92))) * alpha;
            }
            if (this._axisGuideLine && !isDragging) {
              if (arrowHotU || arrowHotV) {
                const gVec = arrowHotU ? spec.uAxis : spec.vAxis;
                const gCol = arrowHotU ? (spec.uColor || spec.colorHex) : (spec.vColor || spec.colorHex);
                const span = Math.max(0.95, this.discRadius * 6.5 * this._visualScale);
                const p = this._anchorWorld;
                const attr = this._axisGuideLine.geometry.getAttribute('position');
                attr.setXYZ(0, p.x - gVec.x * span, p.y - gVec.y * span, p.z - gVec.z * span);
                attr.setXYZ(1, p.x + gVec.x * span, p.y + gVec.y * span, p.z + gVec.z * span);
                attr.needsUpdate = true;
                this._axisGuideMat.color.setHex(gCol);
                this._axisGuideMat.opacity = 0.58 * alpha;
                this._axisGuideLine.visible = true;
              } else {
                this._axisGuideLine.visible = false;
              }
            }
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
            if (this._flipAnim) {
              this._discGroup.quaternion.copy(this._flipAnim.targetQuat);
              this._discGroup.scale.setScalar(this._visualScale);
              this._flipAnim = null;
            }
            const ranked = this.frame.getEffectiveRankedPlanes(this.camera, this._anchorWorld);
            const top2 = ranked.length > 1 ? [ranked[0], ranked[1]] : [ranked[0], ranked[0]];
            const wasAlreadyPinned = this.isPinned;

            if (!wasAlreadyPinned || !this.frame.getPlaneKeys().includes(this.activePlane)) {
              this.activePlane = top2[0];
              this._moveStage = 0;
            }
            this.isPinned = true;
            this._cancelFade();
            this._syncOrientationToFrame(false);

            const canRot = this._isRimRotateAllowedForPlane(this.activePlane);
            const allowU = this._isAxisAllowed('u', this.activePlane);
            const allowV = this._isAxisAllowed('v', this.activePlane);
            const canTrans = allowU || allowV;
            const rawArrowAxis = opts.hitObject?.userData?.isPlaneArrow ? (opts.hitObject.userData.planeAxis || 'u') : null;
            const fromArrow = (rawArrowAxis && this._isAxisAllowed(rawArrowAxis, this.activePlane)) ? rawArrowAxis : null;
            const fromRim = !fromArrow && Boolean(opts.fromRim || opts.hitObject?.userData?.isPlaneRim);
            const fromDisc = !fromArrow && Boolean(opts.fromDisc || opts.hitObject?.userData?.isPlaneDisc);
            const fromBody = Boolean(opts.fromBody);
            const wantRotate = !fromArrow && ((fromRim && canRot) || (!canTrans && canRot));

            if (fromBody && hitWorld && canTrans && !wantRotate) {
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
            const allowU = this._isAxisAllowed('u', d.planeKey);
            const allowV = this._isAxisAllowed('v', d.planeKey);
            if (!allowU && !allowV) return true;

            const targetWorld = hit.clone().add(d.grabOffset);
            let deltaWorld = targetWorld.clone().sub(d.startWorld);
            let uLen = allowU ? deltaWorld.dot(d.spec.uAxis) : 0;
            let vLen = allowV ? deltaWorld.dot(d.spec.vAxis) : 0;
            let indexedAxis = null;

            if (!allowU && allowV) {
              indexedAxis = 'v';
            } else if (!allowV && allowU) {
              indexedAxis = 'u';
            } else if (d.fromArrow === 'u') {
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
              if (allowU) uLen = Math.round(uLen / this.snapStep) * this.snapStep;
              if (allowV) vLen = Math.round(vLen / this.snapStep) * this.snapStep;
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
            this._clearNormalStem();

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
              this._syncOrientationToFrame(d.subMode === 'move' && this.autoFlipAfterDrag);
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
              this._syncOrientationToFrame(true);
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
          this._clearNormalStem();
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
        if (!this._drag) {
          if (this.isPinned && this.camera && this.frame.getPlaneKeys().length > 1) {
            const sp = this.frame.getPlaneSpec(this.activePlane);
            const vd = this._anchorWorld.clone().sub(this.camera.position);
            if (vd.lengthSq() > 1e-8) {
              const align = Math.abs(sp.normal.dot(vd.normalize()));
              if (align < 0.12) {
                this.isPinned = false;
                this.frame.clearPreferredPlane();
              }
            }
          }
          if (!this.isPinned) {
            this._syncOrientationToFrame(false);
          }
        }
        if (this._flipAnim && this._discGroup) {
          const a = this._flipAnim;
          a.elapsed += Math.max(0.001, dtSec);
          const t = Math.min(1, a.elapsed / a.duration);
          const eased = 1 - Math.pow(1 - t, 3);
          this._discGroup.quaternion.copy(a.startQuat).slerp(a.targetQuat, eased);

          const pulse = 1.0 + 0.14 * Math.sin(t * Math.PI);
          this._discGroup.scale.setScalar(this._visualScale * pulse);

          const rimHot = this._hoverZone === 'rim' && this._isRimRotateAllowedForPlane(this.activePlane);
          const lerpC = (mat, c0, c1) => { if (mat && c0 && c1) mat.color.copy(c0).lerp(c1, eased); };
          lerpC(this._fillMat, a.startFillCol, a.targetFillCol);
          lerpC(this._originMat, a.startFillCol, a.targetFillCol);
          lerpC(this._innerMat, a.startFillCol, a.targetFillCol);
          lerpC(this._sweepMat, a.startFillCol, a.targetFillCol);
          if (!rimHot) {
            lerpC(this._rimMat, a.startFillCol, a.targetFillCol);
            lerpC(this._ticksMat, a.startFillCol, a.targetFillCol);
          }
          lerpC(this._uMat, a.startUCol, a.targetUCol);
          lerpC(this._vMat, a.startVCol, a.targetVCol);

          if (t >= 1) {
            this._flipAnim = null;
            this._discGroup.quaternion.copy(a.targetQuat);
            this._discGroup.scale.setScalar(this._visualScale);
            this._applyAlpha(this._fadeAlpha);
          }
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

  setHoverZone(zone = null, info = {}) {
        const nextAxis = zone === 'arrow' ? (info.axis || null) : null;
        const nextSign = zone === 'arrow' ? (info.sign || 0) : 0;
        const nextRimAng = info.rimAngle !== undefined ? Number(info.rimAngle) : this._hoverRimAngle;
        const changed = (
          this._hoverZone !== zone ||
          this._hoverArrowAxis !== nextAxis ||
          this._hoverArrowSign !== nextSign ||
          (zone === 'rim' && Math.abs(nextRimAng - this._hoverRimAngle) > 0.04)
        );
        this._hoverZone = zone;
        this._hoverArrowAxis = nextAxis;
        this._hoverArrowSign = nextSign;
        if (zone === 'rim' && Number.isFinite(nextRimAng)) {
          this._hoverRimAngle = nextRimAng;
        }
        if (changed) {
          this._applyAlpha(this._fadeAlpha);
        }
      }

  setAllowRimRotate(allow = true) {
          this.allowRimRotate = Boolean(allow);
          const canRot = this._isRimRotateAllowedForPlane(this.activePlane);
          if (this._ticksGroup) {
            this._ticksGroup.visible = canRot;
          }
          if (this._hitDisc) {
            this._hitDisc.scale.setScalar(canRot ? 1.0 : (1.04 / 0.74));
          }
          if (!canRot && this._hoverZone === 'rim') {
            this._hoverZone = null;
          }
          this._applyAlpha(this._fadeAlpha);
        }
  _updateNormalStem(baseWorld, curWorld, colorHex = 0xfde047) {
        if (!this._normalStemLine || !this._normalBaseRing) return;
        if (!baseWorld || !curWorld || baseWorld.distanceToSquared(curWorld) < 1e-7) {
          this._clearNormalStem();
          return;
        }
        const attr = this._normalStemLine.geometry.getAttribute('position');
        attr.setXYZ(0, baseWorld.x, baseWorld.y, baseWorld.z);
        attr.setXYZ(1, curWorld.x, curWorld.y, curWorld.z);
        attr.needsUpdate = true;
        if (this._normalStemMat) this._normalStemMat.color.setHex(colorHex);
        if (this._normalBaseMat) this._normalBaseMat.color.setHex(colorHex);
        this._normalStemLine.visible = true;
        this._normalBaseRing.position.copy(baseWorld);
        this._normalBaseRing.quaternion.copy(this._discGroup.quaternion);
        this._normalBaseRing.scale.setScalar(this._visualScale);
        this._normalBaseRing.visible = true;
      }

  _clearNormalStem() {
        this._normalOriginWorld = null;
        if (this._normalStemLine) this._normalStemLine.visible = false;
        if (this._normalBaseRing) this._normalBaseRing.visible = false;
      }

  nudgeNormal(deltaMeters = 0) {
          if (!this.group.visible || !this._discGroup?.visible) return false;
          if (!this._isAxisAllowed('normal', this.activePlane)) return false;
          const dZ = Number(deltaMeters) || 0;
          if (Math.abs(dZ) < 1e-7) return false;

          if (this._drag && this._drag.subMode === 'move') {
            const d = this._drag;
            if (!this._normalOriginWorld) this._normalOriginWorld = d.startWorld.clone();
            const nShift = d.spec.normal.clone().multiplyScalar(dZ);
            d.startWorld.add(nShift);
            d.dragPlane.setFromNormalAndCoplanarPoint(d.spec.normal, d.startWorld);
            d.lastWorld.add(nShift);
            d.moved = true;
            this._anchorWorld.copy(d.startWorld);
            this._liveWorld.copy(d.lastWorld);
            this._discGroup.position.copy(d.startWorld);

            this._updateNormalStem(this._normalOriginWorld, d.startWorld, d.spec.colorHex);
            this._updateTether(d.startWorld, d.lastWorld, d.spec.colorHex);
            if (this._projGroup) {
              this._projGroup.position.copy(d.lastWorld);
              this._projGroup.visible = true;
            }
            this.frame.touchPreferredPlane();

            this.onDragMove?.({
              subMode: 'move',
              planeKey: d.planeKey,
              startWorld: d.startWorld.clone(),
              worldPos: d.lastWorld.clone(),
              deltaWorld: nShift.clone(),
              isNormalNudge: true,
              normalOffset: d.startWorld.clone().sub(this._normalOriginWorld),
              spec: d.spec
            });
            return true;
          }

          if (this._drag) return false;
          const spec = this.frame.getPlaneSpec(this.activePlane);
          if (!this._normalOriginWorld) this._normalOriginWorld = this._anchorWorld.clone();
          const startW = this._anchorWorld.clone();
          const nextW = startW.clone().addScaledVector(spec.normal, dZ);

          this._anchorWorld.copy(nextW);
          this._liveWorld.copy(nextW);
          this._discGroup.position.copy(nextW);
          this.isPinned = true;
          this.frame.setPreferredPlane(this.activePlane, this.camera, this._anchorWorld);
          this._updateNormalStem(this._normalOriginWorld, nextW, spec.colorHex);
          this._cancelFade();

          this.onDragMove?.({
            subMode: 'move',
            planeKey: this.activePlane,
            startWorld: startW,
            worldPos: nextW.clone(),
            deltaWorld: nextW.clone().sub(startW),
            isNormalNudge: true,
            normalOffset: nextW.clone().sub(this._normalOriginWorld),
            spec
          });
          return true;
        }
  _isRimRotateAllowedForPlane(planeKey = this.activePlane) {
        if (!this.allowRimRotate) return false;
        const spec = this.frame.getPlaneSpec(planeKey);
        if (spec?.meta?.allowRotate === false || spec?.allowRotate === false) return false;
        if (typeof this.canRotatePlane === 'function' && !this.canRotatePlane(planeKey, spec)) return false;
        return true;
      }

  _isAxisAllowed(axisChar, planeKey = this.activePlane) {
          if (!this.allowTranslate) return false;
          const spec = this.frame.getPlaneSpec(planeKey);
          if (axisChar === 'u') return spec.allowU !== false;
          if (axisChar === 'v') return spec.allowV !== false;
          if (axisChar === 'normal') return spec.allowNormal !== false;
          return true;
        }

  nudgePlanar(deltaU = 0, deltaV = 0) {
          if (!this.group.visible || !this._discGroup?.visible) return false;
          const allowU = this._isAxisAllowed('u', this.activePlane);
          const allowV = this._isAxisAllowed('v', this.activePlane);
          const du = allowU ? (Number(deltaU) || 0) : 0;
          const dv = allowV ? (Number(deltaV) || 0) : 0;
          if (Math.abs(du) < 1e-7 && Math.abs(dv) < 1e-7) return false;

          if (this._drag && this._drag.subMode === 'move') {
            const d = this._drag;
            const pShift = d.spec.uAxis.clone().multiplyScalar(du).addScaledVector(d.spec.vAxis, dv);
            d.grabOffset.add(pShift);
            d.lastWorld.add(pShift);
            d.moved = true;
            this._liveWorld.copy(d.lastWorld);

            this._updateTether(d.startWorld, d.lastWorld, d.spec.colorHex);
            if (this._projGroup) {
              this._projGroup.position.copy(d.lastWorld);
              this._projGroup.visible = true;
            }
            this.frame.touchPreferredPlane();

            this.onDragMove?.({
              subMode: 'move',
              planeKey: d.planeKey,
              startWorld: d.startWorld.clone(),
              worldPos: d.lastWorld.clone(),
              deltaWorld: pShift.clone(),
              isPlanarNudge: true,
              spec: d.spec
            });
            return true;
          }

          if (this._drag) return false;
          const spec = this.frame.getPlaneSpec(this.activePlane);
          const startW = this._anchorWorld.clone();
          const deltaW = spec.uAxis.clone().multiplyScalar(du).addScaledVector(spec.vAxis, dv);
          const nextW = startW.clone().add(deltaW);

          this._anchorWorld.copy(nextW);
          this._liveWorld.copy(nextW);
          this._discGroup.position.copy(nextW);
          this.isPinned = true;
          this.frame.setPreferredPlane(this.activePlane, this.camera, this._anchorWorld);
          this._cancelFade();

          this.onDragMove?.({
            subMode: 'move',
            planeKey: this.activePlane,
            startWorld: startW,
            worldPos: nextW.clone(),
            deltaWorld: deltaW,
            isPlanarNudge: true,
            spec
          });
          return true;
        }

  nudgeRotate(deltaRad = 0) {
          if (!this.group.visible || !this._discGroup?.visible) return false;
          if (!this._isRimRotateAllowedForPlane(this.activePlane)) return false;
          const dr = Number(deltaRad) || 0;
          if (Math.abs(dr) < 1e-6) return false;

          if (this._drag && this._drag.subMode === 'rotate') {
            const d = this._drag;
            d.totalRad += dr;
            d.lastSnapRad += dr;
            d.moved = true;
            this.frame.touchPreferredPlane();
            this.onDragMove?.({
              subMode: 'rotate',
              planeKey: d.planeKey,
              axisKey: d.planeKey,
              worldAxis: d.spec.normal.clone(),
              angleRad: d.lastSnapRad,
              deltaAngleRad: dr,
              angleDeg: (d.lastSnapRad * 180) / Math.PI,
              isRotateNudge: true,
              spec: d.spec
            });
            return true;
          }

          if (this._drag) return false;
          const spec = this.frame.getPlaneSpec(this.activePlane);
          this.isPinned = true;
          this.frame.setPreferredPlane(this.activePlane, this.camera, this._anchorWorld);
          this._cancelFade();

          this.onDragMove?.({
            subMode: 'rotate',
            planeKey: this.activePlane,
            axisKey: this.activePlane,
            worldAxis: spec.normal.clone(),
            angleRad: dr,
            deltaAngleRad: dr,
            angleDeg: (dr * 180) / Math.PI,
            isRotateNudge: true,
            spec
          });
          return true;
        }
}

globalThis.PlaneFlipper3D = PlaneFlipper3D;
if (typeof window !== 'undefined') window.PlaneFlipper3D = PlaneFlipper3D;
if (typeof module !== 'undefined' && module.exports) module.exports = PlaneFlipper3D;
