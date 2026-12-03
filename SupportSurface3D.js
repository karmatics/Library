// ============================================================================
// SupportSurface3D - Horizontal Support Surfaces & Soft Gravity Engine
// Reusable across Workshop, Basic3D-forked apps, and standalone 3D tools.
// Supports dynamic object-bound surfaces, top-up Yaw orientation, and
// non-blocking soft gravity (items can still overlap or float in mid-air).
// ============================================================================
class SupportSurface3D {

  constructor(THREE = null) {
      this.THREE = THREE || globalThis.THREE || null;
      this.surfaces = new Map();
      this._highlightLine = null;
      this._highlightMat = null;
      this._carryState = null;
    }
  static get shared() {
    if (!globalThis.__sharedSupportSurface3D) {
      globalThis.__sharedSupportSurface3D = new SupportSurface3D(globalThis.THREE || null);
    }
    return globalThis.__sharedSupportSurface3D;
  }

  _getTHREE(fallback = null) {
    return this.THREE || fallback || globalThis.THREE || null;
  }

  registerSurface(spec = {}) {
        if (!spec || !spec.id) return null;
        const orientation = spec.orientation === 'vertical' ? 'vertical' : 'horizontal';
        const T = this._getTHREE();
        let normalVec = null;
        let uVec = null;
        let vVec = null;
        if (orientation === 'vertical' && T) {
          normalVec = Array.isArray(spec.normal) ? new T.Vector3(...spec.normal).normalize() : new T.Vector3(0, 0, 1);
          vVec = Array.isArray(spec.vAxis) ? new T.Vector3(...spec.vAxis).normalize() : new T.Vector3(0, 1, 0);
          uVec = Array.isArray(spec.uAxis) ? new T.Vector3(...spec.uAxis).normalize() : new T.Vector3().crossVectors(vVec, normalVec).normalize();
        }
        const entry = {
          id: spec.id,
          label: spec.label || spec.id,
          owner: spec.owner || 'default',
          orientation,
          object: spec.object || null,
          localBounds: spec.localBounds || null,
          topY: spec.topY !== undefined ? Number(spec.topY) : 0,
          minX: spec.minX !== undefined ? Number(spec.minX) : -Infinity,
          maxX: spec.maxX !== undefined ? Number(spec.maxX) : Infinity,
          minZ: spec.minZ !== undefined ? Number(spec.minZ) : -Infinity,
          maxZ: spec.maxZ !== undefined ? Number(spec.maxZ) : Infinity,
          radius: spec.radius !== undefined ? Number(spec.radius) : null,
          cx: spec.cx !== undefined ? Number(spec.cx) : 0,
          cz: spec.cz !== undefined ? Number(spec.cz) : 0,
          normal: normalVec,
          uAxis: uVec,
          vAxis: vVec,
          planeOffset: spec.planeOffset !== undefined ? Number(spec.planeOffset) : 0,
          minU: spec.minU !== undefined ? Number(spec.minU) : -Infinity,
          maxU: spec.maxU !== undefined ? Number(spec.maxU) : Infinity,
          minV: spec.minV !== undefined ? Number(spec.minV) : -Infinity,
          maxV: spec.maxV !== undefined ? Number(spec.maxV) : Infinity,
          priority: spec.priority !== undefined ? Number(spec.priority) : 0,
          isFloor: Boolean(spec.isFloor)
        };
        this.surfaces.set(entry.id, entry);
        if (entry.object) {
          if (!entry.object.userData) entry.object.userData = {};
          entry.object.userData.isSupportSurface = true;
          entry.object.userData.supportSurfaceId = entry.id;
        }
        return entry;
      }
  unregisterSurface(id) {
    return this.surfaces.delete(id);
  }

  clearByOwner(ownerTag) {
    for (const [id, s] of this.surfaces.entries()) {
      if (s.owner === ownerTag) this.surfaces.delete(id);
    }
  }

  listSurfaces() {
    return Array.from(this.surfaces.values());
  }

  _isRelatedObject(surfObj, targetObj) {
    if (!surfObj || !targetObj) return false;
    if (surfObj === targetObj) return true;
    let cur = surfObj;
    while (cur) {
      if (cur === targetObj) return true;
      cur = cur.parent;
    }
    cur = targetObj;
    while (cur) {
      if (cur === surfObj) return true;
      cur = cur.parent;
    }
    return false;
  }

  getSurfaceBounds(surface, THREE = null) {
      if (!surface) return null;
      const T = this._getTHREE(THREE);
      if (surface.object && surface.localBounds && T) {
        surface.object.updateMatrixWorld(true);
        const lb = surface.localBounds;
        if (lb.radius !== undefined && lb.radius !== null) {
          const wc = new T.Vector3(lb.cx || 0, lb.topY, lb.cz || 0).applyMatrix4(surface.object.matrixWorld);
          const e = surface.object.matrixWorld.elements;
          const sc = Math.max(Math.hypot(e[0], e[2]), Math.hypot(e[8], e[10])) || 1;
          const r = lb.radius * sc;
          return {
            id: surface.id,
            label: surface.label,
            topY: wc.y,
            minX: wc.x - r,
            maxX: wc.x + r,
            minZ: wc.z - r,
            maxZ: wc.z + r,
            cx: wc.x,
            cz: wc.z,
            radius: r,
            corners: null,
            area: Math.max(1e-4, Math.PI * r * r),
            priority: surface.priority,
            isFloor: surface.isFloor
          };
        }

        const rawCorners = [
          new T.Vector3(lb.minX, lb.topY, lb.minZ).applyMatrix4(surface.object.matrixWorld),
          new T.Vector3(lb.maxX, lb.topY, lb.minZ).applyMatrix4(surface.object.matrixWorld),
          new T.Vector3(lb.maxX, lb.topY, lb.maxZ).applyMatrix4(surface.object.matrixWorld),
          new T.Vector3(lb.minX, lb.topY, lb.maxZ).applyMatrix4(surface.object.matrixWorld)
        ];
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, ySum = 0;
        for (const c of rawCorners) {
          if (c.x < minX) minX = c.x;
          if (c.x > maxX) maxX = c.x;
          if (c.z < minZ) minZ = c.z;
          if (c.z > maxZ) maxZ = c.z;
          ySum += c.y;
        }
        return {
          id: surface.id,
          label: surface.label,
          topY: ySum * 0.25,
          minX,
          maxX,
          minZ,
          maxZ,
          cx: (minX + maxX) * 0.5,
          cz: (minZ + maxZ) * 0.5,
          radius: null,
          corners: rawCorners,
          area: Math.max(1e-4, (lb.maxX - lb.minX) * (lb.maxZ - lb.minZ)),
          priority: surface.priority,
          isFloor: surface.isFloor
        };
      }

      if (surface.object && T) {
        surface.object.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(surface.object);
        if (!box.isEmpty()) {
          const minX = box.min.x;
          const maxX = box.max.x;
          const minZ = box.min.z;
          const maxZ = box.max.z;
          const topY = box.max.y;
          return {
            id: surface.id,
            label: surface.label,
            topY,
            minX,
            maxX,
            minZ,
            maxZ,
            cx: (minX + maxX) * 0.5,
            cz: (minZ + maxZ) * 0.5,
            radius: surface.radius,
            corners: null,
            area: Math.max(1e-4, (maxX - minX) * (maxZ - minZ)),
            priority: surface.priority,
            isFloor: surface.isFloor
          };
        }
      }

      const minX = surface.radius !== null ? surface.cx - surface.radius : surface.minX;
      const maxX = surface.radius !== null ? surface.cx + surface.radius : surface.maxX;
      const minZ = surface.radius !== null ? surface.cz - surface.radius : surface.minZ;
      const maxZ = surface.radius !== null ? surface.cz + surface.radius : surface.maxZ;
      const spanX = Number.isFinite(maxX - minX) ? (maxX - minX) : 1000;
      const spanZ = Number.isFinite(maxZ - minZ) ? (maxZ - minZ) : 1000;
      return {
        id: surface.id,
        label: surface.label,
        topY: surface.topY,
        minX,
        maxX,
        minZ,
        maxZ,
        cx: Number.isFinite(minX + maxX) ? (minX + maxX) * 0.5 : surface.cx,
        cz: Number.isFinite(minZ + maxZ) ? (minZ + maxZ) * 0.5 : surface.cz,
        radius: surface.radius,
        corners: null,
        area: Math.max(1e-4, spanX * spanZ),
        priority: surface.priority,
        isFloor: surface.isFloor
      };
    }

  _containsXZ(bounds, x, z, margin = 0.02, surface = null, THREE = null) {
      const T = this._getTHREE(THREE);
      if (surface?.object && surface?.localBounds && T && !surface.localBounds.radius) {
        surface.object.updateMatrixWorld(true);
        const lp = surface.object.worldToLocal(new T.Vector3(x, bounds.topY, z));
        const lb = surface.localBounds;
        return (
          lp.x >= lb.minX - margin &&
          lp.x <= lb.maxX + margin &&
          lp.z >= lb.minZ - margin &&
          lp.z <= lb.maxZ + margin
        );
      }
      if (bounds.radius !== null) {
        return Math.hypot(x - bounds.cx, z - bounds.cz) <= bounds.radius + margin;
      }
      return (
        x >= bounds.minX - margin &&
        x <= bounds.maxX + margin &&
        z >= bounds.minZ - margin &&
        z <= bounds.maxZ + margin
      );
    }

  findSupportingSurface(x, z, curBottomY = Infinity, opts = {}) {
        const excludeObject = opts.excludeObject || null;
        const stepUpTol = opts.stepUpTolerance !== undefined ? Number(opts.stepUpTolerance) : 0.25;
        const margin = opts.edgeMargin !== undefined ? Number(opts.edgeMargin) : 0.015;
        const ignoreMaxHeight = Boolean(opts.ignoreMaxHeight);
        const THREE = this._getTHREE(opts.THREE);

        let best = null;
        for (const s of this.surfaces.values()) {
          if (s.orientation === 'vertical') continue;
          if (excludeObject && s.object && this._isRelatedObject(s.object, excludeObject)) {
            continue;
          }
          const b = this.getSurfaceBounds(s, THREE);
          if (!b || !this._containsXZ(b, x, z, margin, s, THREE)) continue;
          if (!ignoreMaxHeight && Number.isFinite(curBottomY) && b.topY > curBottomY + stepUpTol) {
            continue;
          }

          if (!best) {
            best = b;
          } else if (b.topY > best.topY + 1e-4) {
            best = b;
          } else if (Math.abs(b.topY - best.topY) <= 1e-4) {
            if (b.priority > best.priority || (b.priority === best.priority && b.area < best.area)) {
              best = b;
            }
          }
        }

        if (!best && opts.fallbackFloorY !== undefined && opts.fallbackFloorY !== null) {
          return {
            id: 'fallback_floor',
            label: 'Floor',
            topY: Number(opts.fallbackFloorY),
            isFloor: true
          };
        }
        return best;
      }
  extractTopUpQuaternion(THREE, worldQuat) {
    const T = this._getTHREE(THREE);
    if (!T || !worldQuat) return worldQuat;
    const fwd = new T.Vector3(0, 0, 1).applyQuaternion(worldQuat);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-5) {
      const right = new T.Vector3(1, 0, 0).applyQuaternion(worldQuat);
      right.y = 0;
      if (right.lengthSq() < 1e-5) return new T.Quaternion();
      right.normalize();
      const yawFromRight = Math.atan2(-right.z, right.x);
      return new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yawFromRight);
    }
    fwd.normalize();
    const yaw = Math.atan2(fwd.x, fwd.z);
    return new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw);
  }

  seatObjectOnSurface(targetObj, opts = {}) {
      const T = this._getTHREE(opts.THREE);
      if (!targetObj || !T) return null;

      const kind = opts.surfaceKind || targetObj.userData?.accuDrawHints?.surfaceKind || 'floor';
      if (kind === 'wall') {
        return this.seatObjectOnWall(targetObj, opts);
      }

      targetObj.updateMatrixWorld(true);
      if (opts.topUp) {
        const worldQ = new T.Quaternion();
        targetObj.getWorldQuaternion(worldQ);
        const uprightQ = this.extractTopUpQuaternion(T, worldQ);
        if (targetObj.parent) {
          targetObj.parent.updateMatrixWorld(true);
          const pInv = new T.Quaternion();
          targetObj.parent.getWorldQuaternion(pInv).invert();
          targetObj.quaternion.copy(pInv.multiply(uprightQ));
        } else {
          targetObj.quaternion.copy(uprightQ);
        }
        targetObj.updateMatrixWorld(true);
      }

      const box = new T.Box3().setFromObject(targetObj);
      if (box.isEmpty()) return null;
      const ctr = box.getCenter(new T.Vector3());
      const surf = opts.surface || this.findSupportingSurface(ctr.x, ctr.z, box.min.y, {
        excludeObject: targetObj,
        stepUpTolerance: opts.stepUpTolerance !== undefined ? opts.stepUpTolerance : 0.35,
        fallbackFloorY: opts.fallbackFloorY !== undefined ? opts.fallbackFloorY : 0.0,
        THREE: T
      });
      if (!surf) return null;

      const dy = surf.topY - box.min.y;
      const wp = new T.Vector3();
      targetObj.getWorldPosition(wp);
      wp.y += dy;
      if (targetObj.parent) {
        targetObj.parent.updateMatrixWorld(true);
        targetObj.position.copy(targetObj.parent.worldToLocal(wp));
      } else {
        targetObj.position.copy(wp);
      }
      targetObj.updateMatrixWorld(true);
      return surf;
    }

  showHighlight(scene, bounds, THREE = null) {
        const T = this._getTHREE(THREE);
        if (!scene || !bounds || !T) return;
        if (bounds.isFloor) {
          this.hideHighlight();
          return;
        }

        const pts = [];
        if (bounds.orientation === 'vertical' && bounds.normal && bounds.uAxis && bounds.vAxis) {
          const base = bounds.normal.clone().multiplyScalar(bounds.planeOffset + 0.008);
          const mkPt = (u, v) => base.clone().addScaledVector(bounds.uAxis, u).addScaledVector(bounds.vAxis, v);
          pts.push(
            mkPt(bounds.minU, bounds.minV),
            mkPt(bounds.maxU, bounds.minV),
            mkPt(bounds.maxU, bounds.maxV),
            mkPt(bounds.minU, bounds.maxV),
            mkPt(bounds.minU, bounds.minV)
          );
        } else {
          const y = bounds.topY + 0.005;
          if (bounds.radius !== null && bounds.radius !== undefined) {
            const segs = 36;
            for (let i = 0; i <= segs; i++) {
              const a = (i / segs) * Math.PI * 2;
              pts.push(new T.Vector3(bounds.cx + Math.cos(a) * bounds.radius, y, bounds.cz + Math.sin(a) * bounds.radius));
            }
          } else if (Array.isArray(bounds.corners) && bounds.corners.length === 4) {
            bounds.corners.forEach((c) => pts.push(new T.Vector3(c.x, y, c.z)));
            pts.push(new T.Vector3(bounds.corners[0].x, y, bounds.corners[0].z));
          } else if (Number.isFinite(bounds.minX) && Number.isFinite(bounds.maxX)) {
            pts.push(
              new T.Vector3(bounds.minX, y, bounds.minZ),
              new T.Vector3(bounds.maxX, y, bounds.minZ),
              new T.Vector3(bounds.maxX, y, bounds.maxZ),
              new T.Vector3(bounds.minX, y, bounds.maxZ),
              new T.Vector3(bounds.minX, y, bounds.minZ)
            );
          } else {
            this.hideHighlight();
            return;
          }
        }

        if (!this._highlightMat) {
          this._highlightMat = new T.LineBasicMaterial({
            color: 0x34d399,
            transparent: true,
            opacity: 0.88,
            depthTest: false,
            toneMapped: false
          });
        }
        if (this._highlightLine) {
          this._highlightLine.geometry?.dispose?.();
          this._highlightLine.geometry = new T.BufferGeometry().setFromPoints(pts);
          if (this._highlightLine.parent !== scene) scene.add(this._highlightLine);
        } else {
          const geo = new T.BufferGeometry().setFromPoints(pts);
          this._highlightLine = new T.Line(geo, this._highlightMat);
          this._highlightLine.name = 'SupportSurfaceHighlight';
          this._highlightLine.renderOrder = 24;
          this._highlightLine.raycast = () => {};
          this._highlightLine.userData.isSupportSurfaceHighlight = true;
          scene.add(this._highlightLine);
        }
        this._highlightLine.visible = true;
      }
  hideHighlight() {
      if (this._highlightLine) {
        this._highlightLine.visible = false;
      }
    }

  beginCarry(surfaceObj, rootObj, THREE = null) {
      const T = this._getTHREE(THREE);
      this._carryState = null;
      if (!surfaceObj || !rootObj || !T) return [];

      const owned = [];
      for (const s of this.surfaces.values()) {
        if (s.object === surfaceObj) {
          const b = this.getSurfaceBounds(s, T);
          if (b) owned.push({ surface: s, bounds: b });
        }
      }
      if (owned.length === 0) return [];

      const candidates = [];
      rootObj.traverse((node) => {
        if (!node || this._isRelatedObject(node, surfaceObj)) return;
        const isProp = Boolean(
          node.userData?.isRoomPropRoot ||
          node.userData?.glbPropId ||
          node.userData?.teacupInstance ||
          node.userData?.humanInstance ||
          node.name === 'WorkshopLuxoRedLamp' ||
          node.name === 'DeskCalibrationBlock' ||
          node.name === 'WorkshopDjControllerWrapper' ||
          node.name === 'WorkshopMicrophone3D'
        );
        if (!isProp) return;
        if (node.userData?.accuDrawHints?.gravityAware === false) return;
        candidates.push(node);
      });

      const filtered = candidates.filter((c) => !candidates.some((other) => other !== c && this._isRelatedObject(other, c) && c.parent && this._isRelatedObject(c.parent, other)));
      const carried = [];
      const box = new T.Box3();
      const ctr = new T.Vector3();

      for (const obj of filtered) {
        obj.updateMatrixWorld(true);
        box.setFromObject(obj);
        if (box.isEmpty()) continue;
        box.getCenter(ctr);

        const restsOnOwned = owned.some(({ surface, bounds }) => (
          this._containsXZ(bounds, ctr.x, ctr.z, 0.03, surface, T) &&
          Math.abs(box.min.y - bounds.topY) <= 0.045
        ));
        if (!restsOnOwned) continue;

        const startWorldPos = new T.Vector3();
        const startWorldQuat = new T.Quaternion();
        obj.getWorldPosition(startWorldPos);
        obj.getWorldQuaternion(startWorldQuat);
        carried.push({ obj, startWorldPos, startWorldQuat });
      }

      if (carried.length > 0) {
        this._carryState = { surfaceObj, carried };
      }
      return carried;
    }

  applyCarry(deltaPos, pivotWorld, deltaQuat, THREE = null, onMoved = null) {
      const T = this._getTHREE(THREE);
      if (!this._carryState || !T) return 0;
      const dPos = deltaPos || new T.Vector3();
      const dQuat = deltaQuat || new T.Quaternion();
      const piv = pivotWorld || new T.Vector3();

      for (const item of this._carryState.carried) {
        const obj = item.obj;
        if (!obj || !obj.parent) continue;
        const nextWorldPos = item.startWorldPos.clone()
          .sub(piv)
          .applyQuaternion(dQuat)
          .add(piv)
          .add(dPos);
        const nextWorldQuat = dQuat.clone().multiply(item.startWorldQuat).normalize();

        obj.parent.updateMatrixWorld(true);
        const pInv = new T.Quaternion();
        obj.parent.getWorldQuaternion(pInv).invert();
        obj.quaternion.copy(pInv.multiply(nextWorldQuat));
        obj.position.copy(obj.parent.worldToLocal(nextWorldPos));
        obj.updateMatrixWorld(true);
        if (typeof onMoved === 'function') onMoved(obj, false);
      }
      return this._carryState.carried.length;
    }

  endCarry(onMoved = null) {
      if (!this._carryState) return 0;
      const items = this._carryState.carried;
      this._carryState = null;
      if (typeof onMoved === 'function') {
        for (const item of items) {
          if (item.obj) onMoved(item.obj, true);
        }
      }
      return items.length;
    }

  findVerticalSurface(pos, opts = {}) {
        const T = this._getTHREE(opts.THREE);
        if (!pos || !T) return null;
        const excludeObject = opts.excludeObject || null;
        const maxDist = opts.maxDistance !== undefined ? Number(opts.maxDistance) : Infinity;
        const margin = opts.edgeMargin !== undefined ? Number(opts.edgeMargin) : 0.15;

        let best = null;
        let bestScore = Infinity;

        for (const s of this.surfaces.values()) {
          if (s.orientation !== 'vertical' || !s.normal || !s.uAxis || !s.vAxis) continue;
          if (excludeObject && s.object && this._isRelatedObject(s.object, excludeObject)) continue;

          const nDot = pos.dot(s.normal);
          const signedDist = nDot - s.planeOffset;
          const absDist = Math.abs(signedDist);
          if (absDist > maxDist) continue;

          const uCoord = pos.dot(s.uAxis);
          const vCoord = pos.dot(s.vAxis);
          if (uCoord < s.minU - margin || uCoord > s.maxU + margin) continue;
          if (vCoord < s.minV - margin || vCoord > s.maxV + margin) continue;

          const score = absDist - s.priority * 0.01;
          if (score < bestScore) {
            bestScore = score;
            best = {
              id: s.id,
              label: s.label,
              orientation: 'vertical',
              normal: s.normal.clone(),
              uAxis: s.uAxis.clone(),
              vAxis: s.vAxis.clone(),
              planeOffset: s.planeOffset,
              minU: s.minU,
              maxU: s.maxU,
              minV: s.minV,
              maxV: s.maxV,
              signedDist,
              isFloor: false
            };
          }
        }
        return best;
      }

  seatObjectOnWall(targetObj, opts = {}) {
        const T = this._getTHREE(opts.THREE);
        if (!targetObj || !T) return null;
        targetObj.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(targetObj);
        if (box.isEmpty()) return null;
        const ctr = box.getCenter(new T.Vector3());

        const wall = opts.surface || this.findVerticalSurface(ctr, {
          excludeObject: targetObj,
          maxDistance: opts.maxDistance !== undefined ? opts.maxDistance : Infinity,
          THREE: T
        });
        if (!wall) return null;

        let minProj = Infinity;
        const corner = new T.Vector3();
        for (let ix = 0; ix < 2; ix++) {
          for (let iy = 0; iy < 2; iy++) {
            for (let iz = 0; iz < 2; iz++) {
              corner.set(
                ix ? box.max.x : box.min.x,
                iy ? box.max.y : box.min.y,
                iz ? box.max.z : box.min.z
              );
              const proj = corner.dot(wall.normal);
              if (proj < minProj) minProj = proj;
            }
          }
        }

        const shift = wall.planeOffset - minProj;
        const wp = new T.Vector3();
        targetObj.getWorldPosition(wp);
        wp.addScaledVector(wall.normal, shift);
        if (targetObj.parent) {
          targetObj.parent.updateMatrixWorld(true);
          targetObj.position.copy(targetObj.parent.worldToLocal(wp));
        } else {
          targetObj.position.copy(wp);
        }
        targetObj.updateMatrixWorld(true);
        return wall;
      }
}

globalThis.SupportSurface3D = SupportSurface3D;
if (typeof window !== 'undefined') window.SupportSurface3D = SupportSurface3D;
if (typeof module !== 'undefined' && module.exports) module.exports = SupportSurface3D;