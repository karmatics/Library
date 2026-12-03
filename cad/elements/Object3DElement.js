class Object3DElement {
  constructor(object3D, options = {}) {
    this.initCadElement();
    this.type = 'object3d';
    this.subType = options.subType || 'assembly';
    this.label = options.label || object3D?.name || '3D Assembly';
    this.threejsObject = object3D || null;
    this.controllerRef = options.controllerRef || null;
    this.extraData = options.extraData ? JSON.parse(JSON.stringify(options.extraData)) : null;

    this.position = object3D
      ? [object3D.position.x, object3D.position.y, object3D.position.z]
      : [0, 0, 0];
    this.quaternion = object3D
      ? [object3D.quaternion.x, object3D.quaternion.y, object3D.quaternion.z, object3D.quaternion.w]
      : [0, 0, 0, 1];
    this.scale = object3D
      ? [object3D.scale.x, object3D.scale.y, object3D.scale.z]
      : [1, 1, 1];

    this.center = [...this.position];
    this.centerPoint = [...this.position];
    this.min = [...this.position];
    this.max = [...this.position];
    this.size = [0, 0, 0];
    this.points = [[...this.position]];

    if (this.threejsObject) {
      this.threejsObject.userData.cadElementId = this.id;
      this.updateDimensions();
    }
  }

  initCadElement() {
    this.id = Math.random().toString(36).substr(2, 9);
    this.color = 0x88ccff;
    this.opacity = 1.0;
    this.lineWidth = 1;
    this.isSelected = false;
    this.isTemporary = false;
    this.points = [];
  }

  syncFromObject() {
    if (!this.threejsObject) return;
    const o = this.threejsObject;
    this.position = [o.position.x, o.position.y, o.position.z];
    this.quaternion = [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w];
    this.scale = [o.scale.x, o.scale.y, o.scale.z];
  }

  updateDimensions() {
    const THREE = globalThis.THREE;
    if (!this.threejsObject || !THREE) return;

    this.threejsObject.position.set(this.position[0], this.position[1], this.position[2]);
    this.threejsObject.quaternion.set(
      this.quaternion[0],
      this.quaternion[1],
      this.quaternion[2],
      this.quaternion[3]
    );
    this.threejsObject.scale.set(this.scale[0], this.scale[1], this.scale[2]);
    this.threejsObject.updateMatrixWorld(true);

    if (this.controllerRef && this.controllerRef.transformOptions) {
      const e = new THREE.Euler().setFromQuaternion(this.threejsObject.quaternion, 'YXZ');
      const R2D = 180 / Math.PI;
      this.controllerRef.transformOptions.position = {
        x: this.position[0],
        y: this.position[1],
        z: this.position[2],
      };
      this.controllerRef.transformOptions.orientation = {
        x: e.x * R2D,
        y: e.y * R2D,
        z: e.z * R2D,
      };
      this.controllerRef.transformOptions.scale = this.scale[0];
    }

    const box = new THREE.Box3().setFromObject(this.threejsObject);
    if (!box.isEmpty()) {
      const mn = box.min;
      const mx = box.max;
      this.min = [mn.x, mn.y, mn.z];
      this.max = [mx.x, mx.y, mx.z];
      this.center = [(mn.x + mx.x) * 0.5, (mn.y + mx.y) * 0.5, (mn.z + mx.z) * 0.5];
      this.centerPoint = [...this.center];
      this.size = [mx.x - mn.x, mx.y - mn.y, mx.z - mn.z];
      this.points = [
        [...this.position],
        [mn.x, mn.y, mn.z],
        [mx.x, mn.y, mn.z],
        [mx.x, mn.y, mx.z],
        [mn.x, mn.y, mx.z],
        [mn.x, mx.y, mn.z],
        [mx.x, mx.y, mn.z],
        [mx.x, mx.y, mx.z],
        [mn.x, mx.y, mx.z],
      ];
    } else {
      this.center = [...this.position];
      this.centerPoint = [...this.position];
      this.points = [[...this.position]];
    }
  }

  clonePreviewObject() {
    if (!this.threejsObject) return null;
    const cloned = this.threejsObject.clone(true);
    cloned.traverse((child) => {
      if (child.userData) {
        child.userData = { ...child.userData, isPickable: false, _sharedGeometry: true };
        delete child.userData.originalMaterial;
        delete child.userData.originalColor;
        delete child.userData.originalEmissive;
      }
    });
    return cloned;
  }

  clonePermanent(THREE, scene = null) {
    if (this.subType === 'human' && this.controllerRef && typeof this.controllerRef.exportConfig === 'function' && typeof globalThis.Human !== 'undefined') {
      const cfg = this.controllerRef.exportConfig();
      const copyHuman = new globalThis.Human(cfg);
      const grp = copyHuman.buildInto(THREE, scene);
      return new Object3DElement(grp, {
        subType: 'human',
        label: this.label,
        controllerRef: copyHuman,
      });
    }

    if (!this.threejsObject) return null;
    const cloned = this.threejsObject.clone(true);
    cloned.traverse((child) => {
      if (child.userData) {
        child.userData = { ...child.userData, _sharedGeometry: true };
        delete child.userData.originalMaterial;
        delete child.userData.originalColor;
        delete child.userData.originalEmissive;
      }
      if (child.material) {
        child.material = Array.isArray(child.material)
          ? child.material.map((m) => (m && m.clone ? m.clone() : m))
          : (child.material.clone ? child.material.clone() : child.material);
      }
    });
    if (scene) scene.add(cloned);
    return new Object3DElement(cloned, {
      subType: this.subType,
      label: this.label,
      extraData: this.extraData,
    });
  }

  dispose() {
    if (this.controllerRef && typeof this.controllerRef.destroy === 'function') {
      try { this.controllerRef.destroy(); } catch (e) {}
      this.controllerRef = null;
    }
  }

  toJSONBase() {
    return { id: this.id, type: this.type, color: this.color, isTemporary: this.isTemporary };
  }

  toJSON() {
    const base = this.toJSONBase();
    const out = {
      ...base,
      type: 'object3d',
      subType: this.subType,
      label: this.label,
      position: [...this.position],
      quaternion: [...this.quaternion],
      scale: [...this.scale],
      extraData: this.extraData,
    };
    if (this.controllerRef && typeof this.controllerRef.exportConfig === 'function') {
      out.controllerConfig = this.controllerRef.exportConfig();
    }
    return out;
  }

  static fromJSON(data) {
    const el = new Object3DElement(null, {
      subType: data.subType,
      label: data.label,
      extraData: data.extraData,
    });
    el.id = data.id || el.id;
    el.color = data.color !== undefined ? data.color : el.color;
    el.isTemporary = Boolean(data.isTemporary);
    if (Array.isArray(data.position)) el.position = [...data.position];
    if (Array.isArray(data.quaternion)) el.quaternion = [...data.quaternion];
    if (Array.isArray(data.scale)) el.scale = [...data.scale];
    el.controllerConfig = data.controllerConfig || null;
    return el;
  }
}

globalThis.Object3DElement = Object3DElement;
if (typeof module !== 'undefined' && module.exports) module.exports = Object3DElement;