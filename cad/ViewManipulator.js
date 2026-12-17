
class ViewManipulator {
  static initStatics() {
    if (this._staticsInitialized) return;
    this._threeDView = null;
    this.SPIN_PER_PIXEL = 0.3;
    this.TILT_PER_PIXEL = 0.3;
    this.ZOOM_FACTOR = 0.05;
    this._staticsInitialized = true;
  }

  static setDependencies(threeDView) {
    this._threeDView = threeDView;
  }

  static computePanningTransform(controller, event) {
      const camera = controller.view.camera;
      const target = controller.view.target;
      const viewNormalVec = new THREE.Vector3();
      viewNormalVec.subVectors(camera.position, target).normalize();
      const viewNormalArray = [viewNormalVec.x, viewNormalVec.y, viewNormalVec.z];
      const targetArray = [target.x, target.y, target.z];

      const pointData = GeneratePoint.generate({
        clientPoint: [event.clientX, event.clientY],
        domElement: controller.domElement,
        size: [
          controller.domElement.clientWidth,
          controller.domElement.clientHeight,
        ],
        camera: camera,
        origin: targetArray,
        planeNormal: viewNormalArray,
      });
      const currentWorldPoint = pointData.targetProjectedPoint;
      if (!currentWorldPoint) {
        return { dx: 0, dy: 0, dz: 0 };
      }

      if (!controller._lastMetaWorldPoint) {
        controller._lastMetaWorldPoint = currentWorldPoint;
        return { dx: 0, dy: 0, dz: 0 };
      }

      const delta = [
        controller._lastMetaWorldPoint[0] - currentWorldPoint[0],
        controller._lastMetaWorldPoint[1] - currentWorldPoint[1],
        controller._lastMetaWorldPoint[2] - currentWorldPoint[2],
      ];

      const distance = camera.position.distanceTo(target) || 1;
      const scaledDelta = [
        (delta[0] * 300) / distance,
        (delta[1] * 300) / distance,
        (delta[2] * 300) / distance,
      ];

      return { dx: scaledDelta[0], dy: scaledDelta[1], dz: scaledDelta[2] };
    }
  static computeRotatingTransform(controller, event) {
    if (!controller._lastControlMousePos) {
      controller._lastControlMousePos = {
        clientX: event.clientX,
        clientY: event.clientY,
      };
      return { spin: 0, tilt: 0 };
    }

    const deltaX = event.clientX - controller._lastControlMousePos.clientX;
    const deltaY = event.clientY - controller._lastControlMousePos.clientY;

    const spinMultiplier = window.SPIN_PER_PIXEL || this.SPIN_PER_PIXEL;
    const tiltMultiplier = window.TILT_PER_PIXEL || this.TILT_PER_PIXEL;

    const spinAmount = deltaX * spinMultiplier * 4;
    const tiltAmount = -deltaY * tiltMultiplier * 4;

    controller._lastControlMousePos = {
      clientX: event.clientX,
      clientY: event.clientY,
    };

    return { spin: spinAmount, tilt: tiltAmount };
  }

  static handleControlMouseMove(controller, event, { keys = {} } = {}) {
      this.initStatics();
      if (CameraOrbitAnimator._running) {
        CameraOrbitAnimator.pauseForInteraction();
      }
      const ctrls = controller.view?.controls || globalThis._activeSkateboard?.app?.controls;
      ctrls?._unwrapWobble?.();
      controller._manualControlActive = true;

      const wantOrbit = Boolean(keys.ctrl || keys.implicitMode === 'orbit');
      const wantPan = Boolean(keys.shift || keys.implicitMode === 'pan');

      const transform = { keys };
      let hasTransform = false;

      if (wantOrbit) {
        const rotateTransform = this.computeRotatingTransform(controller, event);
        Object.assign(transform, rotateTransform);
        hasTransform = true;
      }

      if (wantPan) {
        const panTransform = this.computePanningTransform(controller, event);
        Object.assign(transform, panTransform);
        hasTransform = true;
      }

      if (hasTransform) {
        TransformView.transform(transform, controller.view);
      }

      if (!wantOrbit) {
        controller._lastControlMousePos = null;
      }
      if (!wantPan) {
        controller._lastMetaWorldPoint = null;
      }
    }

  static handleControlMouseWheel(controller, event) {
      this.initStatics();
      event.preventDefault();

      if (CameraOrbitAnimator._running) {
        CameraOrbitAnimator.pauseForInteraction();
      }
      const ctrls = controller.view?.controls || globalThis._activeSkateboard?.app?.controls;
      ctrls?._unwrapWobble?.();

      const zoomMultiplier = window.ZOOM_FACTOR || this.ZOOM_FACTOR;
      const ddiagAmount = event.deltaY * zoomMultiplier;

      const transformObj = {
        ddiag: ddiagAmount,
        keys: { ctrl: event.ctrlKey || event.metaKey, shift: event.shiftKey },
      };
      TransformView.transform(transformObj, controller.view);
    }
}
if (typeof window !== 'undefined') window.ViewManipulator = ViewManipulator;
globalThis.ViewManipulator = ViewManipulator;
