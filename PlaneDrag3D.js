// ============================================================================
// PlaneDrag3D - Reusable Eye-Ray to 3D Control-Plane Projection & Drag Visual
// ============================================================================
class PlaneDrag3D {
  constructor(THREE) {
    this.THREE = THREE;
    this.active = null;
    this._indicatorGroup = null;
    this._disposables = [];
  }

  _clearIndicator() {
    if (this._indicatorGroup) {
      if (this._indicatorGroup.parent) {
        this._indicatorGroup.parent.remove(this._indicatorGroup);
      }
      this._indicatorGroup = null;
    }
    for (const d of this._disposables) {
      try { d.dispose(); } catch (e) {}
    }
    this._disposables = [];
  }

  _buildIndicator(scene, colorHex, kind, pivot, normal, radius, travelAxis) {
    this._clearIndicator();
    if (!scene || !this.THREE) return;
    const THREE = this.THREE;
    const col = new THREE.Color(colorHex || '#ff8c00');

    const grp = new THREE.Group();
    grp.name = 'PlaneDrag3DIndicator';
    grp.raycast = () => {};
    grp.renderOrder = 950;

    const ringMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthTest: false,
      toneMapped: false
    });
    this._disposables.push(ringMat);

    const lineMat = new THREE.LineBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      toneMapped: false
    });
    this._disposables.push(lineMat);

    if (kind === 'fader' || kind === 'crossfader') {
      const len = Math.max(0.08, radius || 0.2);
      const pts = [
        pivot.clone().addScaledVector(travelAxis, -len * 0.55),
        pivot.clone().addScaledVector(travelAxis, len * 0.55)
      ];
      const lGeo = new THREE.BufferGeometry().setFromPoints(pts);
      this._disposables.push(lGeo);
      const line = new THREE.Line(lGeo, lineMat);
      line.raycast = () => {};
      grp.add(line);

      const dotGeo = new THREE.SphereGeometry(Math.max(0.006, len * 0.045), 12, 8);
      this._disposables.push(dotGeo);
      const dot = new THREE.Mesh(dotGeo, ringMat);
      dot.position.copy(pivot);
      dot.raycast = () => {};
      grp.add(dot);
      grp.userData.cursorDot = dot;
    } else {
      const r = Math.max(0.035, radius);
      const torusGeo = new THREE.RingGeometry(r * 0.94, r * 1.06, 48);
      this._disposables.push(torusGeo);
      const ring = new THREE.Mesh(torusGeo, ringMat);
      ring.position.copy(pivot);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      ring.raycast = () => {};
      grp.add(ring);

      const spokeGeo = new THREE.BufferGeometry().setFromPoints([
        pivot.clone(),
        pivot.clone().addScaledVector(new THREE.Vector3(1, 0, 0), r)
      ]);
      this._disposables.push(spokeGeo);
      const spoke = new THREE.Line(spokeGeo, lineMat);
      spoke.raycast = () => {};
      grp.add(spoke);
      grp.userData.spoke = spoke;
      grp.userData.radius = r;
    }

    this._indicatorGroup = grp;
    scene.add(grp);
  }

  _updateIndicator(pivot, currPoint, kind) {
    if (!this._indicatorGroup) return;
    if (kind === 'fader' || kind === 'crossfader') {
      const dot = this._indicatorGroup.userData.cursorDot;
      if (dot && currPoint) dot.position.copy(currPoint);
    } else {
      const spoke = this._indicatorGroup.userData.spoke;
      const r = this._indicatorGroup.userData.radius || 0.1;
      if (spoke && currPoint) {
        const dir = currPoint.clone().sub(pivot);
        if (dir.lengthSq() > 1e-8) {
          dir.normalize().multiplyScalar(r);
          const attr = spoke.geometry.getAttribute('position');
          attr.setXYZ(0, pivot.x, pivot.y, pivot.z);
          attr.setXYZ(1, pivot.x + dir.x, pivot.y + dir.y, pivot.z + dir.z);
          attr.needsUpdate = true;
        }
      }
    }
  }

  beginDrag(opts = {}) {
      const THREE = this.THREE;
      const {
        hitPoint,
        controlObject,
        travelParent = null,
        kind = 'pot',
        travelLocal = 0.45,
        travelAxisLocal = [0, 0, -1],
        normalLocal = [0, 1, 0],
        camera,
        scene = null,
        color = '#ff8c00',
        showIndicator = true,
        clientX = 0,
        clientY = 0
      } = opts;

      if (!controlObject || !camera) return false;
      controlObject.updateMatrixWorld(true);
      const parentObj = travelParent || controlObject.parent || controlObject;
      parentObj.updateMatrixWorld(true);

      const normalWorld = new THREE.Vector3(...normalLocal)
        .transformDirection(controlObject.matrixWorld)
        .normalize();

      const axisOrigin = new THREE.Vector3();
      controlObject.getWorldPosition(axisOrigin);

      const startHit = hitPoint ? hitPoint.clone() : axisOrigin.clone();
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normalWorld, startHit);
      const pivotOnPlane = plane.projectPoint(axisOrigin, new THREE.Vector3());

      const worldScaleVec = new THREE.Vector3();
      parentObj.getWorldScale(worldScaleVec);
      const worldScale = Math.max(1e-4, worldScaleVec.x || 1);

      const travelAxisWorld = new THREE.Vector3(...travelAxisLocal)
        .transformDirection(parentObj.matrixWorld)
        .normalize();

      const radialStart = startHit.clone().sub(pivotOnPlane);
      const minRadial = 0.008 * worldScale;
      const useRadial = (kind !== 'fader' && kind !== 'crossfader') && radialStart.length() >= minRadial;

      const raycaster = new THREE.Raycaster();
      const camDir = new THREE.Vector3();
      camera.getWorldDirection(camDir);
      const fallbackPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, startHit);

      this.active = {
        kind,
        plane,
        fallbackPlane,
        normalWorld,
        pivotOnPlane,
        prevPoint: startHit.clone(),
        prevRadial: radialStart.clone(),
        useRadial,
        minRadial,
        travelAxisWorld,
        travelWorld: travelLocal * worldScale,
        raycaster,
        lastX: clientX,
        lastY: clientY
      };

      if (showIndicator) {
        const visRadius = (kind === 'fader' || kind === 'crossfader')
          ? travelLocal * worldScale
          : Math.max(radialStart.length(), 0.55 * worldScale);
        this._buildIndicator(scene, color, kind, pivotOnPlane, normalWorld, visRadius, travelAxisWorld);
        this._updateIndicator(pivotOnPlane, startHit, kind);
      } else {
        this._clearIndicator();
      }
      return true;
    }
  _projectClientToPlane(clientX, clientY, camera, domElement) {
    const THREE = this.THREE;
    const a = this.active;
    if (!a || !camera || !domElement) return null;

    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );

    a.raycaster.setFromCamera(ndc, camera);
    const denom = Math.abs(a.raycaster.ray.direction.dot(a.normalWorld));

    const out = new THREE.Vector3();
    if (denom > 0.06) {
      const hit = a.raycaster.ray.intersectPlane(a.plane, out);
      if (hit) return hit;
    }

    // Grazing-angle / horizon fallback projected orthogonally back onto the control plane
    const fbHit = a.raycaster.ray.intersectPlane(a.fallbackPlane, out);
    if (fbHit) {
      return a.plane.projectPoint(fbHit, new THREE.Vector3());
    }
    return null;
  }

  updateDrag(clientX, clientY, camera, domElement) {
    const a = this.active;
    if (!a) return { deltaAngle: 0, deltaNorm: 0 };

    const currPoint = this._projectClientToPlane(clientX, clientY, camera, domElement);
    const dxScreen = clientX - a.lastX;
    const dyScreen = clientY - a.lastY;
    a.lastX = clientX;
    a.lastY = clientY;

    if (!currPoint) {
      return {
        deltaAngle: -dxScreen * 0.015,
        deltaNorm: (a.kind === 'crossfader' ? dxScreen : -dyScreen) / 120
      };
    }

    if (a.kind === 'fader' || a.kind === 'crossfader') {
      const disp = currPoint.clone().sub(a.prevPoint);
      const dDist = disp.dot(a.travelAxisWorld);
      a.prevPoint.copy(currPoint);
      const projPoint = a.pivotOnPlane.clone().addScaledVector(
        a.travelAxisWorld,
        currPoint.clone().sub(a.pivotOnPlane).dot(a.travelAxisWorld)
      );
      this._updateIndicator(a.pivotOnPlane, projPoint, a.kind);
      return {
        deltaAngle: 0,
        deltaNorm: dDist / Math.max(1e-4, a.travelWorld),
        point: currPoint
      };
    }

    // Rotary controls: pot, encoder, jog
    const currRadial = currPoint.clone().sub(a.pivotOnPlane);
    let deltaAngle = 0;

    if (a.useRadial && currRadial.length() >= a.minRadial && a.prevRadial.length() >= a.minRadial) {
      const cross = a.prevRadial.clone().cross(currRadial);
      const sinA = cross.dot(a.normalWorld);
      const cosA = a.prevRadial.dot(currRadial);
      deltaAngle = Math.atan2(sinA, cosA);
      a.prevRadial.copy(currRadial);
    } else {
      // Fallback when user clicked dead-center on the top cap axis
      const right = new this.THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const projDisp = currPoint.clone().sub(a.prevPoint);
      deltaAngle = -projDisp.dot(right) / Math.max(0.05, a.minRadial * 3.2);
      if (currRadial.length() >= a.minRadial) {
        a.prevRadial.copy(currRadial);
        a.useRadial = true;
      }
    }

    a.prevPoint.copy(currPoint);
    this._updateIndicator(a.pivotOnPlane, currPoint, a.kind);

    return {
      deltaAngle,
      deltaNorm: -deltaAngle / (Math.PI * 1.5),
      point: currPoint
    };
  }

  endDrag() {
    this.active = null;
    this._clearIndicator();
  }
}

globalThis.PlaneDrag3D = PlaneDrag3D;
if (typeof window !== 'undefined') window.PlaneDrag3D = PlaneDrag3D;
if (typeof module !== 'undefined' && module.exports) module.exports = PlaneDrag3D;