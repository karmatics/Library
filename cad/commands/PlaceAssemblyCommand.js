/**
 * PlaceAssemblyCommand
 * Carries a lightweight skeleton/wireframe preview under the AccuDraw cursor,
 * then spawns and selects the full Lego assembly at the placed 3D point.
 */
class PlaceAssemblyCommand {
  constructor(baseController) {
    this.base = baseController;
    this.previewGroup = null;
    this.pendingSpec = null;
    this.excludeGlobalSettings = true;
    this.allowSelfSnap = false;
  }

  startPlacing(spec) {
    this.reset();
    this.pendingSpec = spec || null;
    if (!spec || !this.base?.view?.scene) return false;

    if (typeof spec.buildPreview === 'function') {
      this.previewGroup = spec.buildPreview();
      if (this.previewGroup) {
        this.previewGroup.traverse((c) => {
          c.userData = c.userData || {};
          c.userData.isPickable = false;
          c.userData.isCompassPart = true;
        });
        const pt = this.base.getLastWorldPoint?.() || this.base.origin || [0, 0, 0];
        this.previewGroup.position.set(pt[0] || 0, pt[1] || 0, pt[2] || 0);
        this.base.view.scene.add(this.previewGroup);
      }
    }
    return true;
  }

  isMidAction() {
    return Boolean(this.pendingSpec);
  }

  onPoint(data) {
    if (!data || !data.point || !this.pendingSpec) return;
    if (data.mode === 'hover') {
      if (this.previewGroup) {
        this.previewGroup.position.set(data.point[0], data.point[1], data.point[2]);
      }
    } else if (data.mode === 'click') {
      if (data.event && data.event.button !== 0) return;
      const spec = this.pendingSpec;
      const placedPt = data.point.slice();
      this.reset();
      if (typeof spec.onPlace === 'function') {
        spec.onPlace(placedPt);
      }
    }
  }

  reset() {
    if (this.previewGroup) {
      this.base?.view?.scene?.remove(this.previewGroup);
      this.previewGroup.traverse((c) => {
        c.geometry?.dispose?.();
        if (c.material) {
          if (Array.isArray(c.material)) c.material.forEach((m) => m?.dispose?.());
          else c.material.dispose?.();
        }
      });
      this.previewGroup = null;
    }
    this.pendingSpec = null;
  }

  dispose() {
    this.reset();
  }
}

globalThis.PlaceAssemblyCommand = PlaceAssemblyCommand;
if (typeof module !== 'undefined' && module.exports) module.exports = PlaceAssemblyCommand;