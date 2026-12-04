/**
 * TwoBoneIKSolver3D
 * Analytical 2-bone IK (Human limbs, Luxo lamp, articulated props)
 * Extracted from Library/AccuDrawManipulator.js for modular loading.
 */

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

globalThis.TwoBoneIKSolver3D = TwoBoneIKSolver3D;
if (typeof window !== 'undefined') window.TwoBoneIKSolver3D = TwoBoneIKSolver3D;
if (typeof module !== 'undefined' && module.exports) module.exports = TwoBoneIKSolver3D;
