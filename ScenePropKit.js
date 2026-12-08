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

  static setCapabilities(obj, caps = {}) {
      if (!obj || !caps) return null;
      if (!obj.userData) obj.userData = {};
      const prev = obj.userData.capabilities || {};
      obj.userData.capabilities = {
        ...prev,
        ...caps,
        manipulatorHints: {
          ...(prev.manipulatorHints || {}),
          ...(caps.manipulatorHints || {})
        }
      };
      return obj.userData.capabilities;
    }

  static getCapabilities(obj) {
      let cur = obj;
      while (cur) {
        if (cur.userData?.capabilities) return cur.userData.capabilities;
        cur = cur.parent;
      }
      return null;
    }

  static tagInteractiveControls(rootObj, instance = null) {
      if (!rootObj) return 0;
      const tagged = new Set();
      const mark = (node) => {
        if (!node) return;
        if (node.isMesh) {
          if (!node.userData) node.userData = {};
          if (node.userData.isInteractiveControl !== false) {
            node.userData.isInteractiveControl = true;
            tagged.add(node);
          }
        } else if (typeof node.traverse === 'function') {
          node.traverse((n) => {
            if (n.isMesh) {
              if (!n.userData) n.userData = {};
              if (n.userData.isInteractiveControl !== false) {
                n.userData.isInteractiveControl = true;
                tagged.add(n);
              }
            }
          });
        }
      };

      const addCollection = (col) => {
        if (!col) return;
        if (Array.isArray(col) || col instanceof Set) {
          for (const item of col) mark(item);
        } else if (col instanceof Map) {
          for (const item of col.values()) mark(item);
        } else if (typeof col === 'object') {
          if (col.isObject3D) mark(col);
          else {
            for (const item of Object.values(col)) {
              if (item && (item.isObject3D || item.mesh)) mark(item.mesh || item);
            }
          }
        }
      };

      if (instance && typeof instance === 'object') {
        const candidateKeys = [
          'interactiveMeshes', 'buttons', '_buttons', 'buttonMeshes', '_buttonMeshes',
          'controls', '_controls', 'clickTargets', '_clickTargets', 'hitTargets', '_hitTargets',
          'powerButton', 'toggleButton', 'buttonMesh', 'switchMesh', 'controlPod'
        ];
        for (const k of candidateKeys) {
          if (instance[k]) addCollection(instance[k]);
        }
        for (const [k, v] of Object.entries(instance)) {
          if (!v || typeof v !== 'object') continue;
          if (/(btn|button|switch|toggle|knob|dial|lever|pad|brew|steam|power)/i.test(k)) {
            addCollection(v.mesh || v);
          }
        }
      }

      const nameRe = /(?:^|[_\-\s])(btn|button|switch|toggle|powerbtn|power_btn|knob|dial|lever|fader|crossfader|jog|pad|brew|steambtn|controlpod)/i;
      rootObj.traverse((n) => {
        if (!n || n === rootObj || !n.isMesh) return;
        const ud = n.userData || {};
        if (
          ud.isInteractiveControl === true ||
          ud.consumesClick === true ||
          ud.controlId ||
          ud.isButton ||
          ud.buttonAction ||
          ud.onClick ||
          ud.gearAction === 'toggleMotor' ||
          nameRe.test(n.name || '')
        ) {
          if (ud.isInteractiveControl !== false) {
            n.userData.isInteractiveControl = true;
            tagged.add(n);
          }
        }
      });

      return tagged.size;
    }

  static isInteractiveControlMesh(hitObj, propRoot = null) {
      if (!hitObj) return false;
      let cur = hitObj;
      while (cur && cur !== propRoot) {
        const ud = cur.userData || {};
        if (ud.isInteractiveControl === false) return false;
        if (
          ud.isInteractiveControl === true ||
          ud.consumesClick === true ||
          Boolean(ud.controlId) ||
          Boolean(ud.isButton) ||
          Boolean(ud.buttonAction) ||
          ud.gearAction === 'toggleMotor'
        ) {
          return true;
        }
        cur = cur.parent;
      }
      return false;
    }

  static formatInches(meters, opts = {}) {
      const val = Number(meters);
      if (!Number.isFinite(val)) return '0"';
      const totalIn = val * 39.37007874;
      const sign = totalIn < -0.005 ? '-' : '';
      const absIn = Math.abs(totalIn);
      const dec = opts.decimals !== undefined ? opts.decimals : 1;
      if (absIn < 12 || opts.inchesOnly) {
        return `${sign}${absIn.toFixed(dec)}"`;
      }
      let ft = Math.floor(absIn / 12);
      let remIn = absIn - ft * 12;
      if (Number(remIn.toFixed(dec)) >= 12) {
        ft += 1;
        remIn = 0;
      }
      return `${sign}${ft}' ${remIn.toFixed(dec)}"`;
    }
}

globalThis.ScenePropKit = ScenePropKit;
if (typeof window !== 'undefined') window.ScenePropKit = ScenePropKit;
if (typeof module !== 'undefined' && module.exports) module.exports = ScenePropKit;