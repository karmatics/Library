/**
 * RelativeFrame3D
 * Object/joint-relative orthonormal planes + sticky primary memory
 * Extracted from Library/AccuDrawManipulator.js for modular loading.
 */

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
              allowU: hit.allowU !== false,
              allowV: hit.allowV !== false,
              allowNormal: hit.allowNormal !== false,
              allowRotate: hit.allowRotate !== false,
              taskBias: hit.taskBias !== undefined ? Number(hit.taskBias) : (hit.bias !== undefined ? Number(hit.bias) : 0),
              minViewAlign: hit.minViewAlign !== undefined ? Number(hit.minViewAlign) : 0.24,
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
            allowU: true,
            allowV: true,
            allowNormal: true,
            allowRotate: true,
            taskBias: 0,
            minViewAlign: 0.24,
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
            allowU: true,
            allowV: true,
            allowNormal: true,
            allowRotate: true,
            taskBias: 0,
            minViewAlign: 0.24,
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
          allowU: true,
          allowV: true,
          allowNormal: true,
          allowRotate: true,
          taskBias: 0,
          minViewAlign: 0.24,
        };
      }

  rankPlanesForView(camera, worldPoint) {
        const pool = this.getPlaneKeys();
        const biasMap = this.planeBias || {};
        if (!camera || !worldPoint) {
          const fallback = pool.map((k) => {
            const sp = this.getPlaneSpec(k);
            const planarDofs = (sp.allowU !== false ? 1 : 0) + (sp.allowV !== false ? 1 : 0);
            const rotDof = sp.allowRotate !== false ? 1 : 0;
            const normDof = sp.allowNormal !== false ? 1 : 0;
            const defBoost = this.defaultPlane === k ? 0.5 : 0;
            return {
              axis: k,
              score: planarDofs * 0.14 + rotDof * 0.22 + normDof * 0.04 + (Number(sp.taskBias) || 0) + (Number(biasMap[k]) || 0) + defBoost
            };
          });
          fallback.sort((a, b) => b.score - a.score);
          return fallback.map((s) => s.axis);
        }

        const viewDir = worldPoint.clone().sub(camera.position).normalize();
        const scores = pool.map((k) => {
          const sp = this.getPlaneSpec(k);
          const align = Math.abs(sp.normal.dot(viewDir));
          const minAlign = sp.minViewAlign !== undefined ? sp.minViewAlign : 0.24;
          const planarDofs = (sp.allowU !== false ? 1 : 0) + (sp.allowV !== false ? 1 : 0);
          const rotDof = sp.allowRotate !== false ? 1 : 0;
          const normDof = sp.allowNormal !== false ? 1 : 0;
          const dofScore = planarDofs * 0.14 + rotDof * 0.22 + normDof * 0.04;
          const bias = (Number(biasMap[k]) || 0) + (Number(sp.taskBias) || 0);
          const score = align >= minAlign
            ? (align + dofScore + bias)
            : (-0.90 + align + dofScore * 0.25);
          return { axis: k, align, score };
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

globalThis.RelativeFrame3D = RelativeFrame3D;
if (typeof window !== 'undefined') window.RelativeFrame3D = RelativeFrame3D;
if (typeof module !== 'undefined' && module.exports) module.exports = RelativeFrame3D;
