// ============================================================================
// ScenePropKit - Shared Transform Normalization & Prop Registration Contract
// Used by Workshop, Basic3D-forked prop apps, and standalone 3D exhibits so
// every prop captures its default Pos/Rot/Scale and attaches AccuDraw consistently.
// ============================================================================
class ScenePropKit {
  static registerProp(obj, opts = {}) {
    if (!obj) return null;
    if (!obj.userData) obj.userData = {};

    obj.userData.isRoomPropRoot = true;
    if (opts.id) obj.userData.roomPropId = opts.id;
    if (opts.label) obj.userData.roomPropLabel = opts.label;
    if (opts.accuDrawHints) {
      obj.userData.accuDrawHints = {
        ...(obj.userData.accuDrawHints || {}),
        ...opts.accuDrawHints
      };
    }

    if (opts.forceDefault || !obj.userData._origRoomTransform) {
      obj.userData._origRoomTransform = {
        position: obj.position.clone(),
        quaternion: obj.quaternion.clone(),
        scale: obj.scale.clone()
      };
    }
    return obj;
  }

  static snapshotDefaultTransforms(rootObj, opts = {}) {
    if (!rootObj) return 0;
    let count = 0;
    rootObj.traverse((obj) => {
      const isProp = Boolean(
        obj.userData?.isRoomPropRoot ||
        obj.userData?.glbPropId ||
        obj.userData?.teacupInstance ||
        obj.userData?.humanInstance ||
        obj.name === 'WorkshopLuxoRedLamp' ||
        obj.name === 'DeskCalibrationBlock' ||
        obj.name === 'WorkshopDjControllerWrapper' ||
        obj.name === 'WorkshopMicrophone3D' ||
        obj.name === 'GearsExhibitMountPlinth'
      );
      if (!isProp) return;
      if (opts.force || !obj.userData._origRoomTransform) {
        obj.userData._origRoomTransform = {
          position: obj.position.clone(),
          quaternion: obj.quaternion.clone(),
          scale: obj.scale.clone()
        };
      }
      count++;
    });
    return count;
  }

  static restoreDefaultTransform(obj, opts = {}) {
    if (!obj) return false;
    const orig = obj.userData?._origRoomTransform;
    if (orig) {
      if (orig.position) obj.position.copy(orig.position);
      if (orig.quaternion) obj.quaternion.copy(orig.quaternion);
      if (orig.scale) obj.scale.copy(orig.scale);
    } else if (opts.fallbackToOrigin) {
      obj.position.set(0, opts.groundY || 0, 0);
      obj.rotation.set(0, 0, 0);
      obj.scale.set(1, 1, 1);
    } else {
      return false;
    }
    obj.updateMatrixWorld(true);
    return true;
  }

  static restoreAllDefaultTransforms(rootObj, opts = {}) {
    if (!rootObj) return 0;
    let count = 0;
    rootObj.traverse((obj) => {
      if (!obj.userData?._origRoomTransform) return;
      if (ScenePropKit.restoreDefaultTransform(obj)) {
        count++;
        if (typeof opts.onRestored === 'function') {
          opts.onRestored(obj);
        }
      }
    });
    return count;
  }

  static attachSmartManipulator(threeCtx, targetObj, opts = {}) {
    if (typeof globalThis.AccuDrawManipulator === 'undefined' || !threeCtx || !targetObj) {
      return null;
    }
    ScenePropKit.registerProp(targetObj, {
      id: opts.id || targetObj.userData?.roomPropId,
      label: opts.label || targetObj.userData?.roomPropLabel,
      accuDrawHints: opts.accuDrawHints
    });
    return globalThis.AccuDrawManipulator.attach(threeCtx, targetObj, opts);
  }
}

globalThis.ScenePropKit = ScenePropKit;
if (typeof window !== 'undefined') window.ScenePropKit = ScenePropKit;
if (typeof module !== 'undefined' && module.exports) module.exports = ScenePropKit;