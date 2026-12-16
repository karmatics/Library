// ============================================================================
// CameraViewTools - Shared 3D Camera Fly-To, Safe Framing, Wobble, Walk &
// Cursor View-Depth Pivot Utilities for any Three.js Environment
// ============================================================================
class CameraViewTools {
  static isAncestryVisible(obj) {
    let cur = obj;
    while (cur) {
      if (cur.visible === false) return false;
      cur = cur.parent;
    }
    return true;
  }

  static computeSafeFlyPose(THREE, camera, center, radius, hint = null, targetObj = null, opts = {}) {
    if (!THREE || !camera || !center) return null;

    const fovRad = ((camera.fov || 50) * Math.PI) / 180;
    const aspect = Math.max(0.5, camera.aspect || 1.5);
    const halfV = fovRad * 0.5;
    const halfH = Math.atan(Math.tan(halfV) * aspect);
    const fitDist = (radius / Math.sin(Math.min(halfV, halfH))) * 1.24;
    const dist = hint?.distance || Math.max(0.45, Math.min(3.3, fitDist));

    const clampFn = typeof opts.clampPosition === 'function'
      ? (pos) => opts.clampPosition(pos, center)
      : (pos) => pos;

    const candidates = [];
    if (hint?.dir) {
      candidates.push(new THREE.Vector3(...hint.dir).normalize());
    }

    const curDir = camera.position.clone().sub(center);
    if (curDir.lengthSq() < 1e-4) curDir.set(0.45, 0.35, 0.80);
    curDir.y = Math.max(0.22, Math.min(0.62, curDir.normalize().y));
    curDir.normalize();
    candidates.push(curDir);

    const toCenter = new THREE.Vector3(0, 1.35, 0).sub(center);
    if (toCenter.lengthSq() > 0.04) {
      toCenter.y = Math.max(0.25, Math.min(0.65, toCenter.normalize().y));
      candidates.push(toCenter.normalize());
    }

    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      candidates.push(new THREE.Vector3(Math.cos(a), 0.42, Math.sin(a)).normalize());
    }

    const targetSet = new Set();
    if (targetObj && targetObj.isObject3D) {
      targetObj.traverse((n) => targetSet.add(n));
    }

    const blockers = [];
    const blockerGroups = Array.isArray(opts.blockerGroups) ? opts.blockerGroups : [];
    for (const grp of blockerGroups) {
      if (!grp || !grp.visible) continue;
      grp.traverse((n) => {
        if (n.isMesh && n.visible && !targetSet.has(n) && !n.userData?.isGlass) {
          blockers.push(n);
        }
      });
    }

    const rc = new THREE.Raycaster();
    let bestPos = null;
    let bestScore = -Infinity;

    for (let i = 0; i < candidates.length; i++) {
      const dVec = candidates[i];
      const candPos = clampFn(center.clone().addScaledVector(dVec, dist));
      const toTarget = center.clone().sub(candPos);
      const segLen = toTarget.length();
      if (segLen < 0.25) continue;

      let occluded = false;
      if (blockers.length > 0) {
        rc.set(candPos, toTarget.clone().divideScalar(segLen));
        rc.far = Math.max(0.05, segLen - Math.max(0.12, radius * 0.85));
        const hits = rc.intersectObjects(blockers, false);
        if (hits.length > 0 && hits[0].distance < rc.far) {
          occluded = true;
        }
      }

      const alignScore = dVec.dot(curDir);
      const heightBonus = candPos.y >= center.y + 0.12 ? 0.35 : 0;
      const hintBonus = (i === 0 && hint?.dir) ? 0.6 : 0;
      const score = (occluded ? -10 : 1.0) + alignScore + heightBonus + hintBonus;

      if (score > bestScore) {
        bestScore = score;
        bestPos = candPos;
      }
    }

    return bestPos || clampFn(center.clone().addScaledVector(curDir, dist));
  }

  static createFlyState(THREE, camera, controls, endPos, endTarget, opts = {}) {
    if (!THREE || !camera || !controls) return null;
    const startPos = camera.position.clone();
    const startTarget = controls.target.clone();
    const ep = endPos.isVector3 ? endPos.clone() : new THREE.Vector3(...endPos);
    const et = endTarget.isVector3 ? endTarget.clone() : new THREE.Vector3(...endTarget);

    const mid = startPos.clone().lerp(ep, 0.5);
    const flyDist = startPos.distanceTo(ep);
    const maxY = opts.maxArcY !== undefined ? opts.maxArcY : 3.85;
    mid.y = Math.min(maxY, Math.max(startPos.y, ep.y) + Math.min(0.45, flyDist * 0.14));

    return {
      elapsed: 0,
      duration: Math.max(0.32, (opts.durationMs || 700) / 1000),
      startPos,
      midPos: mid,
      endPos: ep,
      startTarget,
      endTarget: et,
      orbitSweepRad: opts.orbitSweepRad !== undefined ? opts.orbitSweepRad : 0.0,
      orbitRemaining: opts.orbitRemaining || 0.0
    };
  }

  static stepCameraFly(THREE, camera, controls, flyState, dt) {
    if (!flyState || !camera || !controls) return false;
    if (flyState.elapsed < flyState.duration) {
      flyState.elapsed = Math.min(flyState.duration, flyState.elapsed + dt);
      const rawT = flyState.elapsed / flyState.duration;
      const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
      const u = 1 - t;
      const bx = u * u * flyState.startPos.x + 2 * u * t * flyState.midPos.x + t * t * flyState.endPos.x;
      const by = u * u * flyState.startPos.y + 2 * u * t * flyState.midPos.y + t * t * flyState.endPos.y;
      const bz = u * u * flyState.startPos.z + 2 * u * t * flyState.midPos.z + t * t * flyState.endPos.z;
      camera.position.set(bx, by, bz);
      controls.target.lerpVectors(flyState.startTarget, flyState.endTarget, t);
      controls.update();
      return true;
    }
    if (flyState.orbitRemaining && Math.abs(flyState.orbitRemaining) > 0.004) {
      const step = Math.min(Math.abs(flyState.orbitRemaining), dt * 0.36) * Math.sign(flyState.orbitRemaining);
      flyState.orbitRemaining -= step;
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), step);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      return true;
    }
    return false;
  }

  static resolveObjectFraming(THREE, targetObjOrPt, opts = {}) {
    if (!THREE || !targetObjOrPt) return null;
    let hint = opts.cameraHint || null;
    let frameObj = null;
    const center = new THREE.Vector3();
    let radius = 0.40;

    if (targetObjOrPt.isVector3) {
      center.copy(targetObjOrPt);
    } else if (targetObjOrPt.isObject3D) {
      let cur = targetObjOrPt;
      while (cur) {
        if (!hint && cur.userData?.cameraHint) hint = cur.userData.cameraHint;
        if (!frameObj && (cur.userData?.glbPropId && cur.name?.startsWith('GlbProp_'))) frameObj = cur;
        if (!frameObj && cur.userData?.isRoomPropRoot) frameObj = cur;
        if (!frameObj && cur.userData?.teacupInstance) frameObj = cur.userData.teacupInstance.getObject3D?.() || cur;
        if (!frameObj && cur.name === 'WorkshopMicrophone3D') frameObj = cur;
        if (!frameObj && cur.userData?.humanInstance && !targetObjOrPt.userData?.jointName) frameObj = cur;
        cur = cur.parent;
      }
      const measureTarget = frameObj || targetObjOrPt;
      measureTarget.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(measureTarget);
      if (!box.isEmpty()) {
        box.getCenter(center);
        const sz = box.getSize(new THREE.Vector3());
        radius = Math.max(0.14, 0.5 * Math.hypot(sz.x, sz.y, sz.z));
      } else {
        measureTarget.getWorldPosition(center);
      }
    } else {
      return null;
    }

    if (hint?.targetOffset) {
      center.add(new THREE.Vector3(...hint.targetOffset));
    }

    return { center, radius, hint, frameObj: frameObj || targetObjOrPt };
  }

  static stepWalkState(THREE, camera, controls, walkState, dtSec, bounds = null) {
    if (!walkState || !THREE || !camera || !controls) return false;
    if (Math.abs(walkState.forward || 0) <= 0.01 && Math.abs(walkState.up || 0) <= 0.01 && Math.abs(walkState.strafe || 0) <= 0.01) {
      return false;
    }
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() > 1e-6) fwd.normalize();
    else fwd.set(0, 0, -1);
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();

    const move = new THREE.Vector3();
    move.addScaledVector(fwd, (walkState.forward || 0) * dtSec * 2.4);
    move.addScaledVector(right, (walkState.strafe || 0) * dtSec * 2.2);
    move.y += (walkState.up || 0) * dtSec * 1.8;

    camera.position.add(move);
    controls.target.add(move);
    const b = bounds || { minX: -10, maxX: 10, minY: 0.25, maxY: 8.5, minZ: -10, maxZ: 10 };
    camera.position.x = Math.max(b.minX, Math.min(b.maxX, camera.position.x));
    camera.position.z = Math.max(b.minZ, Math.min(b.maxZ, camera.position.z));
    camera.position.y = Math.max(b.minY, Math.min(b.maxY, camera.position.y));
    controls.update();
    return true;
  }

  static installCameraWobble(THREE, camera, controls, opts = {}) {
      if (!THREE || !camera || !controls) return () => {};
      if (controls._wobbleCleanup) return controls._wobbleCleanup;

      const origUpdate = controls.update.bind(controls);
      const camDelta = new THREE.Vector3();
      const tgtDelta = new THREE.Vector3();
      const baseUp = new THREE.Vector3(0, 1, 0);
      let hasActiveDelta = false;
      let wobblePivot = null;
      let phase = 0;
      let radiusEase = 0;
      let speedEase = 0;
      let lastTime = 0;
      let wasWantOn = false;

      const clearStickyOnManualView = () => {
        controls._stickyWobblePivot = null;
      };
      controls.addEventListener('start', clearStickyOnManualView);

      const unwrap = () => {
        if (!hasActiveDelta) return;
        camera.position.sub(camDelta);
        controls.target.sub(tgtDelta);
        camera.up.copy(baseUp);
        camera.lookAt(controls.target);
        camera.updateMatrixWorld(true);
        camDelta.set(0, 0, 0);
        tgtDelta.set(0, 0, 0);
        hasActiveDelta = false;
      };

      const commitAtRest = () => {
        if (!hasActiveDelta) return;
        camera.up.set(0, 1, 0);
        camera.lookAt(controls.target);
        camera.updateMatrixWorld(true);
        camDelta.set(0, 0, 0);
        tgtDelta.set(0, 0, 0);
        hasActiveDelta = false;
        wobblePivot = null;
        phase = 0;
        radiusEase = 0;
        speedEase = 0;
      };

      controls._unwrapWobble = unwrap;
      controls._isWobbleActive = () => hasActiveDelta || speedEase > 1e-4;
      controls._scaleWobbleDelta = (s) => {
        if (!hasActiveDelta) return;
        camDelta.multiplyScalar(s);
        tgtDelta.multiplyScalar(s);
      };

      const forward = new THREE.Vector3();
      const right = new THREE.Vector3();
      const up = new THREE.Vector3();
      const qYaw = new THREE.Quaternion();
      const qPitch = new THREE.Quaternion();
      const qWobble = new THREE.Quaternion();
      const newCam = new THREE.Vector3();
      const newTgt = new THREE.Vector3();
      const toPivot = new THREE.Vector3();

      const resolveActiveWobblePivot = (baseDist) => {
        const manip = opts.getActiveManipulator ? opts.getActiveManipulator() : null;
        if (manip && manip.group?.visible) {
          controls._stickyWobblePivot = null;
          const isMoving = manip.isDragging?.() && manip.mode === 'planeFlip' && manip.planeFlipper?._drag?.subMode === 'move';
          const pt = isMoving ? manip.planeFlipper._liveWorld : manip._anchorWorld;
          return { point: pt, lockInstant: Boolean(manip.isDragging?.() || manip.isPlacing?.()) };
        }
        if (controls._stickyWobblePivot && controls._accuCadPaused) {
          const p = controls._stickyWobblePivot;
          toPivot.copy(p).sub(camera.position);
          const fwdDot = toPivot.dot(forward);
          const maxRange = Math.max(1.8, baseDist * 3.8);
          if (
            Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) &&
            fwdDot > 0.005 && toPivot.length() <= maxRange
          ) {
            return { point: p, lockInstant: Boolean(controls._stickyWobbleInstant) };
          }
        }
        return { point: controls.target, lockInstant: false };
      };

      controls.update = () => {
        // If we were wobbling and just stopped coasting, commit the final settled pose in place (no snap-back!)
        if (!wasWantOn && hasActiveDelta && speedEase <= 1e-4) {
          commitAtRest();
        }
        unwrap();
        const res = origUpdate();

        const now = performance.now();
        const dtSec = lastTime ? Math.min(0.06, Math.max(0.001, (now - lastTime) / 1000)) : 0.016;
        lastTime = now;

        const st = opts.getSettings ? opts.getSettings() : {};
        const amp = Number(st.oscillationRadius ?? 0.085);
        const spd = Number(st.oscillationSpeed ?? 0.42);
        const wantOn = Boolean(st.oscillationEnabled && amp > 0.001);
        const easeInSec = Math.max(0.2, Number(st.wobbleEaseInSec ?? 0.85));
        const brakeSec = Math.max(0.08, Number(st.wobbleBrakeSec ?? 0.32));

        if (wantOn) {
          if (!wasWantOn && speedEase <= 1e-4) {
            // Starting fresh from exact standstill at current camera pose:
            // Set phase = PI/2 so sin/cos starts smoothly from 0 radius!
            phase = 0;
            radiusEase = 0;
          }
          radiusEase = Math.min(1, radiusEase + dtSec / easeInSec);
          speedEase = Math.min(1, speedEase + dtSec / (easeInSec * 0.65));
        } else {
          // Gentle brake in place: keep current radius, slow angular velocity to 0!
          speedEase = Math.max(0, speedEase - dtSec / brakeSec);
        }
        wasWantOn = wantOn;

        if ((wantOn || speedEase > 1e-4) && radiusEase > 1e-4 && amp > 0.001) {
          const sR = radiusEase * radiusEase * (3 - 2 * radiusEase);
          const sV = speedEase * speedEase * (3 - 2 * speedEase);
          const effAmp = amp * sR;
          const effSpd = spd * sV;
          phase += dtSec * effSpd * Math.PI * 2 * 0.35;

          forward.copy(controls.target).sub(camera.position);
          const dist = forward.length();
          if (dist > 0.01) {
            forward.divideScalar(dist);
            const { point: desiredPivot, lockInstant } = resolveActiveWobblePivot(dist);
            if (!wobblePivot) {
              wobblePivot = desiredPivot.clone();
            } else if (lockInstant) {
              wobblePivot.copy(desiredPivot);
            } else {
              const jumpRatio = wobblePivot.distanceTo(desiredPivot) / Math.max(0.05, dist);
              if (jumpRatio < 0.35) {
                wobblePivot.copy(desiredPivot);
              } else {
                wobblePivot.lerp(desiredPivot, Math.min(1, dtSec * 14.0));
              }
            }

            baseUp.copy(camera.up);
            camera.lookAt(controls.target);
            camera.updateMatrixWorld(true);
            right.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
            up.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

            // Use sin(phase) for yaw & (1 - cos(phase)) * 0.5 for pitch so at phase=0 BOTH are 0!
            const yawRad = Math.sin(phase) * effAmp;
            const pitchRad = (1 - Math.cos(phase)) * 0.5 * effAmp;
            qYaw.setFromAxisAngle(up, yawRad);
            qPitch.setFromAxisAngle(right, pitchRad);
            qWobble.multiplyQuaternions(qYaw, qPitch).normalize();

            const P = wobblePivot;
            newCam.copy(camera.position).sub(P).applyQuaternion(qWobble).add(P);
            newTgt.copy(controls.target).sub(P).applyQuaternion(qWobble).add(P);

            camDelta.copy(newCam).sub(camera.position);
            tgtDelta.copy(newTgt).sub(controls.target);

            camera.position.copy(newCam);
            controls.target.copy(newTgt);
            camera.up.copy(baseUp).applyQuaternion(qWobble).normalize();
            camera.lookAt(controls.target);
            camera.updateMatrixWorld(true);
            hasActiveDelta = true;
          }
        } else if (!wantOn && hasActiveDelta) {
          commitAtRest();
        }
        return res;
      };

      const cleanup = () => {
        unwrap();
        controls.removeEventListener('start', clearStickyOnManualView);
        delete controls._stickyWobblePivot;
        delete controls._stickyWobbleInstant;
        delete controls._unwrapWobble;
        delete controls._isWobbleActive;
        delete controls._scaleWobbleDelta;
        delete controls._wobbleCleanup;
        controls.update = origUpdate;
        wobblePivot = null;
      };
      controls._wobbleCleanup = cleanup;
      return cleanup;
    }
  static createPivotMarker(THREE, scene) {
    const grp = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.038, 0.056, 24);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x00f2fe,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthTest: false
    });
    const r1 = new THREE.Mesh(ringGeo, mat);
    const r2 = new THREE.Mesh(ringGeo, mat);
    r2.rotation.x = Math.PI / 2;
    const r3 = new THREE.Mesh(ringGeo, mat);
    r3.rotation.y = Math.PI / 2;
    grp.add(r1, r2, r3);
    grp.renderOrder = 999;
    grp.userData.isPivotMarker = true;
    grp.raycast = () => {};
    grp.visible = false;
    if (scene) scene.add(grp);
    return {
      group: grp,
      dispose() {
        if (grp.parent) grp.parent.remove(grp);
        ringGeo.dispose();
        mat.dispose();
      }
    };
  }

  static flyToObject(THREE, camera, controls, targetObjOrPt, opts = {}) {
    if (!THREE || !camera || !controls || !targetObjOrPt) return null;
    const fr = CameraViewTools.resolveObjectFraming(THREE, targetObjOrPt, opts);
    if (!fr) return null;

    const endPos = CameraViewTools.computeSafeFlyPose(
      THREE,
      camera,
      fr.center,
      fr.radius,
      fr.hint,
      fr.frameObj,
      opts
    );
    if (typeof opts.onPivot === 'function') {
      opts.onPivot(fr.center);
    }
    const flyState = CameraViewTools.createFlyState(THREE, camera, controls, endPos, fr.center, {
      durationMs: opts.durationMs || 720,
      orbitRemaining: opts.circleAround !== false ? (opts.orbitRad || 0.42) : 0,
      maxArcY: opts.maxArcY
    });
    return { center: fr.center, endPos, flyState };
  }
}

globalThis.CameraViewTools = CameraViewTools;
if (typeof window !== 'undefined') window.CameraViewTools = CameraViewTools;
if (typeof module !== 'undefined' && module.exports) module.exports = CameraViewTools;