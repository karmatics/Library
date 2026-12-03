/**
 * ViewDepth3D
 * Shared sightline depth-plane projection utility.
 * Moves the camera's orbit target (middle depth plane) along the existing
 * camera view ray to pass through a 3D point WITHOUT altering the camera
 * position or changing the view's visual appearance.
 */
class ViewDepth3D {
  static _toArray(pt) {
    if (!pt) return null;
    if (Array.isArray(pt) && pt.length >= 3) {
      const x = Number(pt[0]);
      const y = Number(pt[1]);
      const z = Number(pt[2]);
      return (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) ? [x, y, z] : null;
    }
    if (typeof pt === 'object' && pt.x !== undefined && pt.y !== undefined && pt.z !== undefined) {
      const x = Number(pt.x);
      const y = Number(pt.y);
      const z = Number(pt.z);
      return (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) ? [x, y, z] : null;
    }
    return null;
  }

  static setViewDepth(newPoint, ctx = {}) {
      const pt = ViewDepth3D._toArray(newPoint);
      if (!pt) return null;

      const view = ctx.threeDView || ctx;
      const camera = ctx.camera || view?.camera;
      const controls = ctx.controls || null;
      const target = ctx.target || controls?.target || view?.target;
      if (!camera || !target) return null;

      // Unwrap any active view wobble before adjusting the base depth plane
      controls?._unwrapWobble?.();

      const cx = camera.position.x;
      const cy = camera.position.y;
      const cz = camera.position.z;

      const dx = target.x - cx;
      const dy = target.y - cy;
      const dz = target.z - cz;
      const curDist = Math.hypot(dx, dy, dz);
      if (curDist < 1e-6) return null;

      const vx = dx / curDist;
      const vy = dy / curDist;
      const vz = dz / curDist;

      const px = pt[0] - cx;
      const py = pt[1] - cy;
      const pz = pt[2] - cz;

      let dot = px * vx + py * vy + pz * vz;
      if (dot <= 1e-4) return null;

      const minD = ctx.minDepth !== undefined
        ? ctx.minDepth
        : Math.max(0.15, controls?.minDistance || 0.15);
      const maxD = ctx.maxDepth !== undefined
        ? ctx.maxDepth
        : (controls?.maxDistance && Number.isFinite(controls.maxDistance) ? controls.maxDistance : 500);
      dot = Math.max(minD, Math.min(maxD, dot));

      const nx = cx + vx * dot;
      const ny = cy + vy * dot;
      const nz = cz + vz * dot;

      target.set(nx, ny, nz);
      camera.lookAt(target);
      camera.updateMatrixWorld(true);
      return [nx, ny, nz];
    }
  static getViewDepthDistance(ctx = {}) {
    const view = ctx.threeDView || ctx;
    const camera = ctx.camera || view?.camera;
    const target = ctx.target || ctx.controls?.target || view?.target;
    if (!camera || !target) return 0;
    return Math.hypot(
      target.x - camera.position.x,
      target.y - camera.position.y,
      target.z - camera.position.z
    );
  }

  static zoomAtCursor(event, ctx = {}) {
      const THREE = ctx.THREE || globalThis.THREE;
      const camera = ctx.camera || ctx.threeDView?.camera;
      const controls = ctx.controls || null;
      const target = ctx.target || controls?.target || ctx.threeDView?.target;
      const dom = ctx.domElement || ctx.renderer?.domElement;
      if (!THREE || !camera || !target || !dom || !event) return false;

      const rect = dom.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;

      const ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      const zoomSpeed = ctx.zoomSpeed !== undefined ? ctx.zoomSpeed : 1.0;
      const normDelta = Math.max(-2.5, Math.min(2.5, (event.deltaY || 0) / 100));
      if (Math.abs(normDelta) < 1e-5) return false;
      const s = Math.pow(1.12, normDelta * zoomSpeed);

      camera.updateMatrixWorld(true);
      const viewDir = target.clone().sub(camera.position);
      const dist = viewDir.length();
      if (dist < 1e-6) return false;
      viewDir.divideScalar(dist);

      const rayOrigin = camera.position.clone();
      const rayPt = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera);
      const rayDir = rayPt.sub(rayOrigin).normalize();

      const denom = rayDir.dot(viewDir);
      if (Math.abs(denom) < 1e-5) return false;

      const tHit = target.clone().sub(rayOrigin).dot(viewDir) / denom;
      if (tHit <= 0) return false;

      const pCursor = rayOrigin.clone().addScaledVector(rayDir, tHit);

      const minD = Math.max(0.15, controls?.minDistance || 0.15);
      const maxD = (controls?.maxDistance && Number.isFinite(controls.maxDistance)) ? controls.maxDistance : 500;
      const newDist = Math.max(minD, Math.min(maxD, dist * s));
      const actualS = newDist / Math.max(1e-6, dist);

      camera.position.sub(pCursor).multiplyScalar(actualS).add(pCursor);
      target.sub(pCursor).multiplyScalar(actualS).add(pCursor);
      camera.lookAt(target);
      camera.updateMatrixWorld(true);

      // Keep any active view wobble delta scaled in sync so the next frame stays seamlessly locked
      controls?._scaleWobbleDelta?.(actualS);
      return true;
    }

  static attachCursorZoom(domElement, ctx = {}) {
      if (!domElement) return () => {};
      const controls = ctx.controls || null;
      const prevEnableZoom = controls ? controls.enableZoom : true;
      if (controls) controls.enableZoom = false;

      const onWheel = (e) => {
        if (typeof ctx.canZoom === 'function' && !ctx.canZoom(e)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        ViewDepth3D.zoomAtCursor(e, { ...ctx, domElement });
      };

      domElement.addEventListener('wheel', onWheel, { passive: false, capture: true });
      return () => {
        domElement.removeEventListener('wheel', onWheel, { capture: true });
        if (controls) controls.enableZoom = prevEnableZoom;
      };
    }
}

globalThis.ViewDepth3D = ViewDepth3D;
if (typeof window !== 'undefined') window.ViewDepth3D = ViewDepth3D;
if (typeof module !== 'undefined' && module.exports) module.exports = ViewDepth3D;