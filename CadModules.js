class CadModules {
  static _loadPromises = new Map();

  static getSliceManifest() {
                  return {
                    compass: [
                      { cad: 'ArcSquircleCalc.js', cls: 'ArcSquircleCalc' },
                      { cad: 'BezierSquircleCalc.js', cls: 'BezierSquircleCalc' },
                      { cad: 'Squircle3D.js', cls: 'Squircle3D' },
                      { cad: 'ui/AccuDrawInput.js', cls: 'AccuDrawInput' },
                      { cad: 'ui/AccuDrawUi.js', cls: 'AccuDrawUi' },
                      { cad: 'ui/AccuDrawPanel.js', cls: 'AccuDrawPanel' },
                      { cad: 'AccuDraw.js', cls: 'AccuDraw' }
                    ],
                    logic: [
                      { cad: 'GeometryUtils3D.js', cls: 'GeometryUtils3D' },
                      { cad: 'GeneratePoint.js', cls: 'GeneratePoint' },
                      { cad: 'CameraOrbitAnimator.js', cls: 'CameraOrbitAnimator' },
                      { cad: 'TransformView.js', cls: 'TransformView' },
                      { cad: 'ViewManipulator.js', cls: 'ViewManipulator' },
                      { cad: 'accudraw/AccuDrawLogic.js', cls: 'AccuDrawLogic' }
                    ],
                    manipulator: [
                      { lib: 'Library/AccuDrawManipulator.js', cls: 'AccuDrawManipulator' }
                    ],
                    snapping: [
                      { cad: 'HighlightUtilities.js', cls: 'HighlightUtilities' },
                      { cad: 'TentativePointHandler.js', cls: 'TentativePointHandler' }
                    ],
                    keyboard: [
                      { lib: 'Library/PopupBox.js', cls: 'PopupBox' },
                      { lib: 'Library/KeyCommandHandler.js', cls: 'KeyCommandHandler' },
                      { cad: 'SmartDrawKeys.js', cls: 'SmartDrawKeys' },
                      { cad: 'EventHandlers.js', cls: 'EventHandlers' }
                    ],
                    touch: [
                      { lib: 'Library/QRCodeGenerator.js', cls: 'QRCodeGenerator' },
                      { lib: 'Library/P2PConnector.js', cls: 'P2PConnector' }
                    ],
                    blueprint: [
                      { cad: 'OrthographicBlueprint3D.js', cls: 'OrthographicBlueprint3D' }
                    ],
                    sketch: [
                      { lib: 'Library/CadSketchBridge.js', cls: 'CadSketchBridge' },
                      { cad: 'CadLayerManager.js', cls: 'CadLayerManager' },
                      { cad: 'MeshCrossSection.js', cls: 'MeshCrossSection' },
                      { cad: 'OrthographicBlueprint3D.js', cls: 'OrthographicBlueprint3D' }
                    ],
                    drawing: [
                      { lib: 'Library/CadSketchBridge.js', cls: 'CadSketchBridge' },
                      { cad: 'CadLayerManager.js', cls: 'CadLayerManager' },
                      { cad: 'MeshCrossSection.js', cls: 'MeshCrossSection' },
                      { cad: 'OrthographicBlueprint3D.js', cls: 'OrthographicBlueprint3D' },
                      { cad: 'RoundingUtils3D.js', cls: 'RoundingUtils3D' },
                      { cad: 'BezierVertex.js', cls: 'BezierVertex' },
                      { cad: 'UpdateControlPoints.js', cls: 'UpdateControlPoints' },
                      { cad: 'elements/CadElement.js', cls: 'CadElement' },
                      { cad: 'elements/Object3DElement.js', cls: 'Object3DElement' },
                      { cad: 'elements/PathElement.js', cls: 'PathElement' },
                      { cad: 'elements/RectangleElement.js', cls: 'RectangleElement' },
                      { cad: 'elements/ArcElement.js', cls: 'ArcElement' },
                      { cad: 'elements/CurveElement.js', cls: 'CurveElement' },
                      { cad: 'elements/CapsuleElement.js', cls: 'CapsuleElement' },
                      { cad: 'ElementOperations.js', cls: 'ElementOperations' },
                      { cad: 'commands/BaseDrawCommand.js', cls: 'BaseDrawCommand' },
                      { cad: 'commands/DrawPathCommand.js', cls: 'DrawPathCommand' },
                      { cad: 'commands/DrawRectangleCommand.js', cls: 'DrawRectangleCommand' },
                      { cad: 'commands/DrawArcCommand.js', cls: 'DrawArcCommand' },
                      { cad: 'commands/DrawCircleCommand.js', cls: 'DrawCircleCommand' },
                      { cad: 'commands/DrawCurveCommand.js', cls: 'DrawCurveCommand' },
                      { cad: 'commands/DrawCapsuleCommand.js', cls: 'DrawCapsuleCommand' },
                      { cad: 'commands/MoveElementCommand.js', cls: 'MoveElementCommand' },
                      { cad: 'commands/RotateElementCommand.js', cls: 'RotateElementCommand' },
                      { cad: 'commands/ScaleElementCommand.js', cls: 'ScaleElementCommand' },
                      { cad: 'commands/DeleteElementCommand.js', cls: 'DeleteElementCommand' },
                      { cad: 'EventHandlers.js', cls: 'EventHandlers' }
                    ]
                  };
                }
  static resolveRootPrefix() {
    if (typeof window !== 'undefined' && window.location) {
      const host = window.location.hostname || '';
      if (host.endsWith('.github.io')) {
        const user = host.split('.')[0] || 'karmatics';
        return `https://${user}.github.io`;
      }
      if (window.location.protocol === 'about:') {
        try {
          const pHost = window.parent?.location?.hostname || '';
          if (pHost.endsWith('.github.io')) {
            return `https://${pHost.split('.')[0] || 'karmatics'}.github.io`;
          }
          if (window.parent?.location?.origin && window.parent.location.origin !== 'null') {
            return window.parent.location.origin;
          }
        } catch (e) {}
        return 'https://karmatics.github.io';
      }
    }
    return '';
  }

  static resolveUrl(relPath) {
    const clean = String(relPath || '').replace(/^\/+/, '');
    if (typeof LunoLoader !== 'undefined' && typeof LunoLoader.resolveScriptUrl === 'function' && clean.startsWith('Library/')) {
      return LunoLoader.resolveScriptUrl(clean);
    }
    const prefix = this.resolveRootPrefix();
    return prefix ? `${prefix}/${clean}` : `/${clean}`;
  }

  static _injectScriptUrl(url) {
    if (this._loadPromises.has(url)) {
      return this._loadPromises.get(url);
    }
    const p = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.async = false;
      s.onload = () => resolve(true);
      s.onerror = () => {
        this._loadPromises.delete(url);
        reject(new Error(`[CadModules] Failed loading ${url}`));
      };
      document.head.appendChild(s);
    });
    this._loadPromises.set(url, p);
    return p;
  }

  static async _loadScriptOnce(entry) {
      const bindGlobal = (clsName) => {
        if (!clsName) return false;
        if (typeof globalThis[clsName] !== 'undefined') return true;
        try {
          const val = (0, eval)(clsName);
          if (typeof val !== 'undefined') {
            globalThis[clsName] = val;
            if (typeof window !== 'undefined') window[clsName] = val;
            return true;
          }
        } catch (e) {}
        return false;
      };

      if (entry.cls && bindGlobal(entry.cls)) {
        return true;
      }

      const candidates = [];
      if (entry.lib) {
        candidates.push(this.resolveUrl(entry.lib));
      } else if (entry.cad) {
        candidates.push(this.resolveUrl(`Library/cad/${entry.cad}`));
        candidates.push(this.resolveUrl(`accuCad/js/${entry.cad}`));
      } else if (entry.path) {
        candidates.push(this.resolveUrl(entry.path));
      }

      let lastErr = null;
      for (const url of candidates) {
        try {
          await this._injectScriptUrl(url);
          if (entry.cls) bindGlobal(entry.cls);
          return true;
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr || new Error('[CadModules] No valid candidate URL');
    }
  static async loadSlices(sliceNames = ['compass', 'logic']) {
    const manifest = this.getSliceManifest();
    const list = Array.isArray(sliceNames) ? sliceNames : [sliceNames];

    for (const name of list) {
      const key = name === 'tools' ? 'drawing' : name;
      const entries = manifest[key];
      if (!entries) continue;
      for (const entry of entries) {
        await this._loadScriptOnce(entry);
      }
    }
    return true;
  }

  static async mountOnThreeJSLoader(threeApp, options = {}) {
                    if (!threeApp || !threeApp.scene || !threeApp.camera || !threeApp.renderer) {
                      throw new Error('[CadModules] mountOnThreeJSLoader requires an initialized ThreeJSLoader instance.');
                    }

                    if (typeof DomBasics !== 'undefined' && typeof DomBasics.run === 'function') {
                      DomBasics.run();
                    }

                    const wantKeyboard = options.keyboard !== false;
                    const wantSnapping = options.snapping !== false;
                    const wantAllTools = Boolean(options.tools || options.drawing);
                    const singleToolName = typeof options.tool === 'string' && options.tool !== 'orbit' ? options.tool : null;
                    const wantTouch = Boolean(options.touch);
                    const startActive = options.active !== undefined ? Boolean(options.active) : Boolean(wantAllTools || singleToolName);
                    const autoShowUi = options.autoShowUi !== false;

                    const slicesToLoad = Array.isArray(options.slices) ? [...options.slices] : ['compass', 'logic', 'sketch'];
                    if (!slicesToLoad.includes('sketch')) slicesToLoad.push('sketch');
                    if (wantSnapping && !slicesToLoad.includes('snapping')) slicesToLoad.push('snapping');
                    if (wantKeyboard && !slicesToLoad.includes('keyboard')) slicesToLoad.push('keyboard');
                    if (wantAllTools && !slicesToLoad.includes('drawing')) slicesToLoad.push('drawing');
                    if (wantTouch && !slicesToLoad.includes('touch')) slicesToLoad.push('touch');

                    await this.loadSlices(slicesToLoad);

                    const THREE = threeApp.THREE || globalThis.THREE;
                    const PLANE_MATRICES = {
                      top: [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
                      front: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
                      side: [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]
                    };

                    const initialPlane = options.initialPlane || 'top';
                    const initialMatrix = (PLANE_MATRICES[initialPlane] || PLANE_MATRICES.top).map(r => [...r]);

                    const threeDView = {
                      scene: threeApp.scene,
                      camera: threeApp.camera,
                      renderer: threeApp.renderer,
                      target: (threeApp.controls && threeApp.controls.target) ? threeApp.controls.target : new THREE.Vector3(0, 0, 0),
                      envRotation: 0
                    };

                    if (typeof CameraOrbitAnimator !== 'undefined') CameraOrbitAnimator.setDependencies(threeDView);
                    if (typeof ViewManipulator !== 'undefined') ViewManipulator.setDependencies(threeDView);
                    if (typeof PopupBox !== 'undefined' && typeof PopupBox.init === 'function') PopupBox.init();

                    const persistedElements = options.cadElements || (threeApp._accuCadElements ||= []);
                    const origControlsEnabled = threeApp.controls ? threeApp.controls.enabled : true;
                    const origMouseButtons = threeApp.controls && threeApp.controls.mouseButtons
                      ? { ...threeApp.controls.mouseButtons }
                      : null;

                    const adapter = {
                      view: threeDView,
                      domElement: threeApp.renderer.domElement,
                      cadElements: persistedElements,
                      commands: {},
                      activeCommand: null,
                      accuDrawActive: startActive,
                      viewModeActive: !startActive,
                      currentColor: options.currentColor || '#00f2fe',
                      lineWidth: options.lineWidth || 3,
                      commandControlValue: options.commandControlValue !== undefined ? options.commandControlValue : 0,
                      origin: Array.isArray(options.center) ? options.center.slice() : [0, 0, 0],
                      basePlaneMatrix: initialMatrix.map(r => [...r]),
                      rotationMatrix: initialMatrix.map(r => [...r]),
                      floatingOrigin: options.floatingOrigin !== false,
                      zPlaneLocked: false,
                      indexEnabled: options.indexEnabled !== false,
                      indexTolerance: options.indexTolerance || 0.2,
                      chordThreshold: options.chordThreshold || 120,
                      viewControlMode: options.viewMode || 'smart-background',
                      wheelZoomMode: options.wheelZoomMode || 'always',
                      wheelZoomWhenInactive: options.wheelZoomWhenInactive !== false,
                      pauseKeyboardWhenInactive: Boolean(options.pauseKeyboardWhenInactive),
                      previousPoints: [],
                      tentativeMarker: null,
                      tentativeProjectionLine: null,
                      _highlightedElement: null,
                      _tentativeTimeout: null,
                      _lastMousePosition: null,
                      _lastWorldPoint: null,
                      _lastControlMousePos: null,
                      _ctrlDown: false,
                      _lockedHoverPoint: null,
                      _lastMetaWorldPoint: null,
                      _shiftDown: false,
                      _pointerDragState: null,
                      _localFrameActive: false,
                      _contextObject: null,
                      _accuDrawUiWasVisible: options.showUi !== undefined ? Boolean(options.showUi) : autoShowUi,
                      leftDownTime: null,
                      rightDownTime: null,
                      pendingClickTimer: null,
                      keyboardEnabled: wantKeyboard,
                      isKeystrokeCaptureActive: wantKeyboard,
                      accuDraw: null,
                      accuDrawLogic: null,
                      keyScope: null,
                      p2pConnector: null,
                      formatWorldPointForDisplay: typeof options.formatWorldPointForDisplay === 'function' ? options.formatWorldPointForDisplay : null,
                      onRequestManipulator: typeof options.onRequestManipulator === 'function' ? options.onRequestManipulator : null,
                      onExportSketchJson: typeof options.onExportSketchJson === 'function' ? options.onExportSketchJson : null,
                      onImportSketchJson: typeof options.onImportSketchJson === 'function' ? options.onImportSketchJson : null,
                      onFourViewCapture: typeof options.onFourViewCapture === 'function'
                        ? options.onFourViewCapture
                        : () => globalThis.CadSketchBridge?.openOrCaptureFourView(threeApp, { target: threeDView.target }),
                      onSnapshotCapture: typeof options.onSnapshotCapture === 'function' ? options.onSnapshotCapture : null,

                      toggleAxisIndex(forceState = null) {
                        this.indexEnabled = forceState !== null ? Boolean(forceState) : !this.indexEnabled;
                        if (this.accuDraw && typeof this.accuDraw.setIndexEnabled === 'function') {
                          this.accuDraw.setIndexEnabled(this.indexEnabled);
                        }
                        if (typeof options.onIndexChange === 'function') {
                          options.onIndexChange(this.indexEnabled);
                        }
                        this.refreshMousePosition();
                        return this.indexEnabled;
                      },

                      toggleAccuDrawUi() {
                        if (!this.accuDraw) return false;
                        if (!this.accuDraw.ui && typeof globalThis.AccuDrawUi !== 'undefined') {
                          this.accuDraw.ui = new globalThis.AccuDrawUi(this.accuDraw);
                          if (this.accuDrawLogic) {
                            this.accuDraw.ui.setUnitLabel?.(this.accuDrawLogic.unitLabel);
                            this.accuDraw.ui.setIndexEnabled?.(this.indexEnabled);
                            this.accuDraw.ui.setMode(this.accuDrawLogic.mode);
                            this.accuDrawLogic.updateUiLocks();
                          }
                          this._accuDrawUiWasVisible = true;
                          this.accuDraw.ui.show();
                          return true;
                        }
                        if (!this.accuDraw.ui) return false;
                        const nextVis = this.accuDraw.ui.outerBox?.style.display === 'none';
                        this._accuDrawUiWasVisible = nextVis;
                        if (nextVis) this.accuDraw.ui.show();
                        else this.accuDraw.ui.hide();
                        return nextVis;
                      },

                      onAccuDrawStateChange(logicRef) {
                        if (typeof options.onMotion === 'function' && logicRef) {
                          options.onMotion(logicRef.lastLocalDelta, logicRef);
                        }
                      },

                      _storePoint(pointData) {
                        this.previousPoints.push(pointData);
                        if (this.previousPoints.length > 10) this.previousPoints.shift();
                      },

                      addObject3D(object3D, objOptions = {}) {
                        if (!object3D) return null;
                        if (this.view?.scene && object3D.parent !== this.view.scene) {
                          this.view.scene.add(object3D);
                        }
                        if (typeof globalThis.Object3DElement !== 'undefined') {
                          const el = new globalThis.Object3DElement(object3D, objOptions);
                          this.cadElements.push(el);
                          return el;
                        }
                        return null;
                      },

                      registerCommand(name, command) {
                        this.commands[name] = command;
                      },

                      canLoadCommand(name) {
                        return Boolean(this.commands[name] || CadModules.getToolManifest()[name]);
                      },

                      setAccuDrawActive(enabled) {
                        const next = Boolean(enabled);
                        if (next && typeof options.onBeforeActivateAccuDraw === 'function') {
                          try { options.onBeforeActivateAccuDraw(); } catch (e) {}
                        }
                        this.accuDrawActive = next;
                        this.viewModeActive = !next;
                        const keysAllowed = this.pauseKeyboardWhenInactive ? (next && Boolean(this.keyboardEnabled)) : Boolean(this.keyboardEnabled);
                        this.isKeystrokeCaptureActive = keysAllowed;

                        if (this.accuDraw) {
                          this.accuDraw.getObject3D().visible = next;
                          this.accuDraw.setCursorVisible(next);
                          if (next) this.accuDraw.syncScaleToView?.(threeApp.camera, true);

                          if (next && this._accuDrawUiWasVisible && !this.accuDraw.ui && typeof globalThis.AccuDrawUi !== 'undefined') {
                            this.accuDraw.ui = new globalThis.AccuDrawUi(this.accuDraw);
                            if (this.accuDrawLogic) {
                              this.accuDraw.ui.setUnitLabel?.(this.accuDrawLogic.unitLabel);
                              this.accuDraw.ui.setIndexEnabled?.(this.indexEnabled);
                              this.accuDraw.ui.setMode(this.accuDrawLogic.mode);
                              this.accuDrawLogic.updateUiLocks();
                            }
                          }

                          if (this.accuDraw.ui) {
                            if (next && this._accuDrawUiWasVisible) this.accuDraw.ui.show();
                            else if (!next) {
                              this._accuDrawUiWasVisible = this.accuDraw.ui.outerBox?.style.display !== 'none';
                              this.accuDraw.ui.hide();
                            }
                          }
                        }
                        if (this.keyScope) {
                          this.keyScope.setPaused(!keysAllowed);
                          if (keysAllowed) {
                            this.keyScope.activate();
                          } else {
                            this.keyScope.deactivate();
                          }
                        }
                        if (!next && typeof globalThis.TentativePointHandler !== 'undefined') {
                          globalThis.TentativePointHandler._clearTentativePoint(this, true);
                        }
                        if (threeApp.controls) {
                          if (next) {
                            threeApp.controls.enabled = false;
                            threeApp.controls._accuCadPaused = true;
                          } else {
                            threeApp.controls._accuCadPaused = false;
                            threeApp.controls.enabled = origControlsEnabled;
                            if (origMouseButtons) threeApp.controls.mouseButtons = { ...origMouseButtons };
                            if (typeof threeApp.controls.update === 'function') threeApp.controls.update();
                          }
                        }
                        if (typeof options.onActiveChange === 'function') {
                          options.onActiveChange(next);
                        }
                      },

                      setCommand(newCommand) {
                        if (this.activeCommand && typeof this.activeCommand.reset === 'function') {
                          this.activeCommand.reset();
                        }
                        this.activeCommand = newCommand || null;
                        if (typeof options.onToolChange === 'function') {
                          options.onToolChange(newCommand);
                        }
                      },

                      setCommandByName(name) {
                        if (name === 'orbit' || !name) {
                          this.setCommand(null);
                          this.setAccuDrawActive(false);
                          return true;
                        }
                        if (this.commands[name]) {
                          this.setAccuDrawActive(true);
                          this.setCommand(this.commands[name]);
                          return true;
                        }
                        if (CadModules.getToolManifest()[name]) {
                          loadSingleTool(name, true).catch((err) => {
                            console.warn('[CadModules] Lazy tool load error:', err);
                          });
                          return true;
                        }
                        return false;
                      },

                      setViewControlMode(mode) {
                        const valid = ['smart-background', 'smart-drag', 'middle-right', 'modifiers'];
                        if (valid.includes(mode)) {
                          this.viewControlMode = mode;
                        }
                        return this.viewControlMode;
                      },

                      setWheelZoomMode(mode) {
                        const valid = ['always', 'when-focused', 'alt'];
                        if (valid.includes(mode)) {
                          this.wheelZoomMode = mode;
                        }
                        return this.wheelZoomMode;
                      },

                      setColor(colorInput) {
                        this.currentColor = colorInput ? String(colorInput).trim() : '#00f2fe';
                      },

                      setLineWidth(width) {
                        this.lineWidth = Math.max(1, Number(width) || 2);
                      },

                      setDrawingPlane(planeType) {
                        let m;
                        if (planeType === 'view' && threeApp.camera) {
                          threeApp.camera.updateMatrixWorld(true);
                          const vX = new THREE.Vector3();
                          const vY = new THREE.Vector3();
                          const vZ = new THREE.Vector3();
                          threeApp.camera.matrixWorld.extractBasis(vX, vY, vZ);
                          m = [[vX.x, vX.y, vX.z], [vY.x, vY.y, vY.z], [vZ.x, vZ.y, vZ.z]];
                        } else {
                          m = (PLANE_MATRICES[planeType] || PLANE_MATRICES.top).map(r => [...r]);
                        }
                        this._localFrameActive = false;
                        this.basePlaneMatrix = m.map(r => [...r]);
                        this.rotationMatrix = m;
                        if (this.accuDraw) {
                          this.accuDraw.setRotationAnimated(m, 0.22);
                          this.accuDraw.syncScaleToView?.(threeApp.camera, true);
                        }
                        if (this.accuDrawLogic) this.accuDrawLogic.setRotation(m);
                        if (typeof options.onPlaneChange === 'function') options.onPlaneChange(planeType);
                        this.refreshMousePosition();
                      },

                      alignToObject(obj, planeType = 'top') {
                        this._contextObject = obj || this._contextObject;
                        if (!this._contextObject) return null;
                        this._contextObject.updateMatrixWorld(true);
                        const e = this._contextObject.matrixWorld.elements;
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
                        let matrix;
                        if (planeType === 'front') {
                          matrix = [[ox.x, ox.y, ox.z], [oy.x, oy.y, oy.z], [oz.x, oz.y, oz.z]];
                        } else if (planeType === 'side') {
                          matrix = [[oz.x, oz.y, oz.z], [oy.x, oy.y, oy.z], [-ox.x, -ox.y, -ox.z]];
                        } else {
                          matrix = [[ox.x, ox.y, ox.z], [-oz.x, -oz.y, -oz.z], [oy.x, oy.y, oy.z]];
                        }
                        this._localFrameActive = true;
                        this.rotationMatrix = matrix;
                        if (this.accuDraw) {
                          this.accuDraw.setRotationAnimated(matrix, 0.2);
                          this.accuDraw.syncScaleToView?.(threeApp.camera, true);
                        }
                        if (this.accuDrawLogic) this.accuDrawLogic.setRotation(matrix);
                        this.refreshMousePosition();
                        return matrix;
                      },

                      setOrigin(newOrigin) {
                        if (!Array.isArray(newOrigin) || newOrigin.length < 3) return;
                        this.origin = newOrigin.slice();
                        if (this.accuDraw) {
                          this.accuDraw.setCenterAnimated(this.origin, 0.16);
                          this.accuDraw.syncScaleToView?.(threeApp.camera, true);
                        }
                        if (this.accuDrawLogic) this.accuDrawLogic.setOrigin(this.origin);
                        this.refreshMousePosition();
                      },

                      getLastWorldPoint() {
                        return this._lastWorldPoint;
                      },

                      resetOrientationToBasePlane(animated = true) {
                        if (!this.basePlaneMatrix) {
                          this.basePlaneMatrix = PLANE_MATRICES.top.map(r => [...r]);
                        }
                        this._localFrameActive = false;
                        this.rotationMatrix = this.basePlaneMatrix.map(r => [...r]);
                        if (this.accuDraw) {
                          if (animated && typeof this.accuDraw.setRotationAnimated === 'function') {
                            this.accuDraw.setRotationAnimated(this.rotationMatrix, 0.2);
                          } else {
                            this.accuDraw.update({ rotationMatrix: this.rotationMatrix });
                          }
                        }
                        if (this.accuDrawLogic) this.accuDrawLogic.setRotation(this.rotationMatrix);
                        this.refreshMousePosition();
                        return this.rotationMatrix;
                      },

                      alignToSurfaceNormal(normalVector) {
                        if (!normalVector) return null;
                        const nx0 = normalVector[0] !== undefined ? normalVector[0] : normalVector.x;
                        const ny0 = normalVector[1] !== undefined ? normalVector[1] : normalVector.y;
                        const nz0 = normalVector[2] !== undefined ? normalVector[2] : normalVector.z;
                        const len = Math.hypot(nx0, ny0, nz0);
                        if (len < 1e-9) return null;
                        const nx = nx0 / len, ny = ny0 / len, nz = nz0 / len;
                        let upX = 0, upY = 1, upZ = 0;
                        if (Math.abs(ny) > 0.95) { upX = 0; upY = 0; upZ = 1; }
                        let xx = upY * nz - upZ * ny;
                        let xy = upZ * nx - upX * nz;
                        let xz = upX * ny - upY * nx;
                        const xLen = Math.hypot(xx, xy, xz) || 1;
                        xx /= xLen; xy /= xLen; xz /= xLen;
                        const yx = ny * xz - nz * xy;
                        const yy = nz * xx - nx * xz;
                        const yz = nx * xy - ny * xx;
                        const matrix = [[xx, xy, xz], [yx, yy, yz], [nx, ny, nz]];
                        this.rotationMatrix = matrix;
                        if (this.accuDraw) {
                          this.accuDraw.setRotationAnimated(matrix, 0.25);
                          this.accuDraw.syncScaleToView?.(threeApp.camera, true);
                        }
                        if (this.accuDrawLogic) this.accuDrawLogic.setRotation(matrix);
                        this.refreshMousePosition();
                        return matrix;
                      },

                      refreshMousePosition() {
                        if (this.accuDraw && this.accuDrawActive) {
                          this.accuDraw.syncScaleToView?.(threeApp.camera, false);
                        }
                        if (this.accuDrawActive && this._lastMousePosition && typeof globalThis.EventHandlers !== 'undefined') {
                          globalThis.EventHandlers.handleMouseMove(this, {
                            clientX: this._lastMousePosition.clientX,
                            clientY: this._lastMousePosition.clientY,
                            altKey: this._ctrlDown,
                            shiftKey: this._shiftDown,
                            buttons: 0
                          });
                        }
                        if (typeof options.onRefresh === 'function') options.onRefresh();
                      },

                      handleKeyDown(event) {
                        if (typeof globalThis.EventHandlers !== 'undefined') {
                          globalThis.EventHandlers.handleKeyDown(this, event);
                        }
                      },

                      handleRemoteDrag(dx, dy, mode) {
                        if (!this.view || !this.view.camera || typeof globalThis.TransformView === 'undefined') return;
                        if (mode === 'rotate') {
                          globalThis.TransformView.transform({ spin: dx * 0.5, tilt: -dy * 0.5 }, this.view);
                        } else if (mode === 'pan') {
                          const vX = new THREE.Vector3();
                          const vY = new THREE.Vector3();
                          this.view.camera.matrix.extractBasis(vX, vY, new THREE.Vector3());
                          const distance = this.view.camera.position.distanceTo(this.view.target) || 1;
                          const panSpeed = 0.003 * (distance / 3);
                          const translation = new THREE.Vector3()
                            .addScaledVector(vX, -dx * panSpeed)
                            .addScaledVector(vY, dy * panSpeed);
                          globalThis.TransformView.transform({
                            dx: (translation.x * 300) / distance,
                            dy: (translation.y * 300) / distance,
                            dz: (translation.z * 300) / distance
                          }, this.view);
                        }
                      },

                      handleRemoteZoom(ratio) {
                        if (!this.view || typeof globalThis.TransformView === 'undefined') return;
                        const factor = 1 / (ratio || 1);
                        let ddiag = factor > 1 ? (factor - 1) * 100 : (1 - 1 / factor) * 100;
                        ddiag = Math.max(-50, Math.min(50, ddiag));
                        globalThis.TransformView.transform({ ddiag }, this.view);
                      },

                      handleRemotePerspective(dy) {
                        if (!this.view || typeof globalThis.TransformView === 'undefined') return;
                        globalThis.TransformView.transform({ dfov: dy * 0.15 }, this.view);
                      },

                      getP2PCapabilities() {
                        return {
                          leftTrackpad: {
                            title: 'Navigation',
                            modes: {
                              rotate: { label: 'Rotate View', type: 'drag' },
                              pan: { label: 'Pan View', type: 'drag' }
                            }
                          },
                          rightTrackpad: {
                            title: 'Controls',
                            modes: {
                              sliders: { label: 'Compass Sliders', type: 'sliders' },
                              tool: { label: 'Tool Sliders', type: 'sliders' }
                            }
                          }
                        };
                      }
                    };

                    const accuDraw = new globalThis.AccuDraw(threeDView, {
                      squircleAmount: options.squircleAmount !== undefined ? options.squircleAmount : 0.48,
                      center: adapter.origin.slice(),
                      rotationMatrix: adapter.rotationMatrix.map(r => [...r]),
                      color: options.color !== undefined ? options.color : 0x00f2fe,
                      outlineThickness: options.outlineThickness || 2.5,
                      opacity: options.opacity !== undefined ? options.opacity : 0.35,
                      size: options.size !== undefined ? options.size : 0.45,
                      depthTest: options.depthTest !== undefined ? options.depthTest : false,
                      cameraOffset: options.cameraOffset !== undefined ? options.cameraOffset : 0.002,
                      showUi: Boolean(options.showUi === true || (startActive && autoShowUi)),
                      uiPosition: options.uiPosition || null,
                      showFreeCursor: Boolean(options.showFreeCursor),
                      autoScaleWithCamera: options.autoScaleWithCamera !== false,
                      indexEnabled: adapter.indexEnabled,
                      baseController: adapter
                    });

                    adapter.accuDraw = accuDraw;
                    threeApp.scene.add(accuDraw.getObject3D());
                    accuDraw.syncScaleToView?.(threeApp.camera, true);

                    let logic = null;
                    if (typeof globalThis.AccuDrawLogic !== 'undefined') {
                      logic = new globalThis.AccuDrawLogic(adapter);
                      if (options.units) {
                        logic.setUnits(options.units);
                      }
                      logic.setOrigin(adapter.origin.slice());
                      logic.setRotation(adapter.rotationMatrix.map(r => [...r]));
                      adapter.accuDrawLogic = logic;

                      if (typeof options.onMotion === 'function') {
                        const origOnMotion = logic.onMotion.bind(logic);
                        logic.onMotion = (...args) => {
                          origOnMotion(...args);
                          options.onMotion(logic.lastLocalDelta, logic);
                        };
                      }
                    }

                    let eventHandlersBound = false;
                    const ensureEventHandlers = () => {
                      if (!eventHandlersBound && typeof globalThis.EventHandlers !== 'undefined') {
                        globalThis.EventHandlers.setupEventListeners(adapter);
                        eventHandlersBound = true;
                      }
                    };

                    ensureEventHandlers();

                    const setupKeyboard = async (enable = true) => {
                      await this.loadSlices(['keyboard', 'snapping']);
                      if (!adapter.keyScope && typeof globalThis.KeyCommandHandler !== 'undefined' && typeof globalThis.SmartDrawKeys !== 'undefined') {
                        globalThis.KeyCommandHandler.init();
                        const scope = globalThis.KeyCommandHandler.createScope('slice_' + Math.random().toString(36).slice(2, 8), {
                          container: options.keyboardContainer || threeApp.renderer.domElement,
                          extraContainers: Array.isArray(options.extraContainers) ? options.extraContainers : [],
                          menuOffset: options.menuOffset || null,
                          requireFocusOrHover: true,
                          onFocusChange: options.onKeyboardFocusChange
                        });
                        globalThis.SmartDrawKeys.initializeKeyCommands(scope, adapter);
                        adapter.keyScope = scope;
                      }
                      ensureEventHandlers();
                      adapter.keyboardEnabled = Boolean(enable);
                      const keysAllowed = adapter.pauseKeyboardWhenInactive
                        ? (adapter.accuDrawActive && Boolean(enable))
                        : Boolean(enable);
                      adapter.isKeystrokeCaptureActive = keysAllowed;
                      if (adapter.keyScope) {
                        adapter.keyScope.setPaused(!keysAllowed);
                      }
                      return adapter.keyScope;
                    };

                    if (wantKeyboard) {
                      await setupKeyboard(true);
                    }

                    const loadSingleTool = async (toolName, activate = true) => {
                      if (toolName === 'orbit' || !toolName) {
                        adapter.setCommandByName('orbit');
                        return null;
                      }
                      if (!adapter.commands[toolName]) {
                        const CmdClass = await this.loadToolSlice(toolName);
                        adapter.registerCommand(toolName, new CmdClass(adapter));
                        ensureEventHandlers();
                      }
                      if (activate) {
                        adapter.setCommandByName(toolName);
                      }
                      return adapter.commands[toolName];
                    };

                    let allToolsLoaded = false;
                    const loadTools = async (toolOptions = {}) => {
                      if (!allToolsLoaded) {
                        const names = Object.keys(this.getToolManifest());
                        for (const n of names) {
                          if (!adapter.commands[n]) {
                            await loadSingleTool(n, false);
                          }
                        }
                        allToolsLoaded = true;
                      }
                      const initialTool = toolOptions.initialTool !== undefined ? toolOptions.initialTool : 'rectangle';
                      adapter.setCommandByName(initialTool);
                      return true;
                    };

                    const registerCustomCommand = (name, commandOrClass, cmdOptions = {}) => {
                      const cmd = typeof commandOrClass === 'function' ? new commandOrClass(adapter) : commandOrClass;
                      adapter.registerCommand(name, cmd);
                      ensureEventHandlers();
                      if (cmdOptions.hotkey && adapter.keyScope) {
                        adapter.keyScope.addKeyCommand(
                          cmdOptions.hotkey,
                          cmdOptions.subkey || '',
                          cmdOptions.desc || `Switch to ${name}`,
                          (type) => {
                            if (type === 'command') {
                              adapter.setCommandByName(name);
                              return `Tool: ${name}`;
                            }
                            if (type === 'queryactive') return true;
                          }
                        );
                      }
                      if (cmdOptions.activate !== false) {
                        adapter.setCommandByName(name);
                      }
                      return cmd;
                    };

                    if (wantAllTools) {
                      await loadTools({ initialTool: options.initialTool || 'rectangle' });
                    } else if (singleToolName) {
                      await loadSingleTool(singleToolName, true);
                    } else {
                      adapter.setAccuDrawActive(startActive);
                    }

                    const loadTouchController = async (uiContainer = null) => {
                      await this.loadSlices(['touch']);
                      if (!adapter.p2pConnector && typeof globalThis.P2PConnector !== 'undefined') {
                        adapter.p2pConnector = new globalThis.P2PConnector(adapter);
                      }
                      if (adapter.p2pConnector && uiContainer) {
                        adapter.p2pConnector.renderControls(uiContainer);
                      }
                      return adapter.p2pConnector;
                    };

                    return {
                      accuDraw,
                      logic,
                      adapter,
                      threeDView,
                      setActive(enabled) {
                        adapter.setAccuDrawActive(enabled);
                      },
                      isActive() {
                        return Boolean(adapter.accuDrawActive);
                      },
                      setUnits(unitSpec) {
                        return logic ? logic.setUnits(unitSpec) : null;
                      },
                      setPlane(planeType) {
                        adapter.setDrawingPlane(planeType);
                      },
                      alignToObject(obj, planeType = 'top') {
                        return adapter.alignToObject(obj, planeType);
                      },
                      setOrigin(pt) {
                        adapter.setOrigin(pt);
                      },
                      setMode(mode) {
                        if (logic) logic.setMode(mode);
                      },
                      toggleAxisIndex(forceState = null) {
                        return adapter.toggleAxisIndex(forceState);
                      },
                      setSquircle(t) {
                        accuDraw.setSquircleAnimated(t, 0);
                      },
                      toggleLock(axis) {
                        if (logic) logic.toggleLock(axis);
                      },
                      setViewMode(mode) {
                        return adapter.setViewControlMode(mode);
                      },
                      getViewMode() {
                        return adapter.viewControlMode;
                      },
                      setWheelZoomMode(mode) {
                        return adapter.setWheelZoomMode(mode);
                      },
                      setUiVisible(visible) {
                        adapter._accuDrawUiWasVisible = Boolean(visible);
                        if (visible && !accuDraw.ui && typeof globalThis.AccuDrawUi !== 'undefined') {
                          accuDraw.ui = new globalThis.AccuDrawUi(accuDraw);
                          if (logic) {
                            accuDraw.ui.setUnitLabel?.(logic.unitLabel);
                            accuDraw.ui.setIndexEnabled?.(adapter.indexEnabled);
                          }
                        }
                        if (accuDraw.ui) {
                          if (visible) {
                            if (logic) {
                              accuDraw.ui.setMode(logic.mode);
                              logic.updateUiLocks();
                            }
                            accuDraw.ui.show();
                          } else {
                            accuDraw.ui.hide();
                          }
                        }
                      },
                      exportSketch(exportOpts = {}) {
                        return globalThis.CadSketchBridge?.exportPayload(adapter, {
                          units: logic?.unitLabel || options.units || 'm',
                          ...exportOpts
                        });
                      },
                      async copySketchJson(exportOpts = {}) {
                        return await globalThis.CadSketchBridge?.copyPayloadToClipboard(adapter, {
                          units: logic?.unitLabel || options.units || 'm',
                          ...exportOpts
                        });
                      },
                      async importSketch(rawJson, importOpts = {}) {
                        return await globalThis.CadSketchBridge?.importPayload(this, rawJson, {
                          units: logic?.unitLabel || options.units || 'm',
                          ...importOpts
                        });
                      },
                      async openFourView(viewOpts = {}) {
                        return await globalThis.CadSketchBridge?.openOrCaptureFourView(threeApp, {
                          target: threeDView.target,
                          ...viewOpts
                        });
                      },
                      async loadKeyboard(enable = true) {
                        return await setupKeyboard(enable);
                      },
                      setKeyboardEnabled(enable) {
                        adapter.keyboardEnabled = Boolean(enable);
                        const keysAllowed = adapter.pauseKeyboardWhenInactive
                          ? (adapter.accuDrawActive && Boolean(enable))
                          : Boolean(enable);
                        adapter.isKeystrokeCaptureActive = keysAllowed;
                        if (adapter.keyScope) {
                          adapter.keyScope.setPaused(!keysAllowed);
                          if (keysAllowed) adapter.keyScope.activate();
                          else adapter.keyScope.deactivate();
                        }
                      },
                      isKeyboardEnabled() {
                        return Boolean(adapter.keyboardEnabled);
                      },
                      addKeyboardContainer(el) {
                        if (adapter.keyScope && el) adapter.keyScope.addContainer(el);
                      },
                      async loadTool(toolName, activate = true) {
                        return await loadSingleTool(toolName, activate);
                      },
                      async loadTools(toolOpts = {}) {
                        return await loadTools(toolOpts);
                      },
                      areToolsLoaded() {
                        return allToolsLoaded;
                      },
                      registerCustomCommand(name, commandOrClass, cmdOptions = {}) {
                        return registerCustomCommand(name, commandOrClass, cmdOptions);
                      },
                      async addObject3D(object3D, objOptions = {}) {
                        await CadModules._loadScriptOnce({ cad: 'elements/CadElement.js', cls: 'CadElement' });
                        await CadModules._loadScriptOnce({ cad: 'elements/Object3DElement.js', cls: 'Object3DElement' });
                        return adapter.addObject3D(object3D, objOptions);
                      },
                      async loadTouchController(uiContainer = null) {
                        return await loadTouchController(uiContainer);
                      },
                      async setTool(name) {
                        if (name === 'orbit' || !name || adapter.commands[name]) {
                          return adapter.setCommandByName(name);
                        }
                        if (CadModules.getToolManifest()[name]) {
                          await loadSingleTool(name, true);
                          return true;
                        }
                        return false;
                      },
                      setColor(c) {
                        adapter.setColor(c);
                      },
                      setLineWidth(w) {
                        adapter.setLineWidth(w);
                      },
                      clearElements() {
                        while (adapter.cadElements.length > 0) {
                          const el = adapter.cadElements.pop();
                          if (typeof el?.dispose === 'function') {
                            try { el.dispose(); } catch (e) {}
                          }
                          if (el?.threejsObject) {
                            threeApp.scene.remove(el.threejsObject);
                            if (typeof globalThis.ElementOperations !== 'undefined' && globalThis.ElementOperations.disposeObject) {
                              globalThis.ElementOperations.disposeObject(el.threejsObject);
                            }
                          }
                        }
                      },
                      destroy() {
                        try {
                          if (adapter.p2pConnector && typeof adapter.p2pConnector.destroy === 'function') {
                            adapter.p2pConnector.destroy();
                            adapter.p2pConnector = null;
                          }
                        } catch (e) {}
                        try {
                          if (adapter.activeCommand && typeof adapter.activeCommand.reset === 'function') {
                            adapter.activeCommand.reset();
                          }
                        } catch (e) {}
                        try {
                          if (typeof globalThis.TentativePointHandler !== 'undefined') {
                            globalThis.TentativePointHandler._clearTentativePoint(adapter, true);
                          }
                        } catch (e) {}
                        try {
                          if (eventHandlersBound && typeof globalThis.EventHandlers !== 'undefined') {
                            globalThis.EventHandlers.removeEventListeners(adapter);
                          }
                        } catch (e) {}
                        try {
                          if (adapter.keyScope) {
                            adapter.keyScope.destroy();
                            adapter.keyScope = null;
                          }
                        } catch (e) {}
                        try {
                          if (threeApp.controls) {
                            threeApp.controls._accuCadPaused = false;
                            threeApp.controls.enabled = origControlsEnabled;
                            if (origMouseButtons) threeApp.controls.mouseButtons = { ...origMouseButtons };
                          }
                        } catch (e) {}
                        try { accuDraw.destroy(); } catch (e) {}
                      }
                    };
                  }

  static getToolManifest() {
              return {
                point: {
                  cls: 'DrawLabeledPointCommand',
                  files: [
                    { cad: 'elements/CadElement.js', cls: 'CadElement' },
                    { cad: 'elements/LabeledPointElement.js', cls: 'LabeledPointElement' },
                    { cad: 'commands/DrawLabeledPointCommand.js', cls: 'DrawLabeledPointCommand' }
                  ]
                },
                rectangle: {
                  cls: 'DrawRectangleCommand',
                  files: [
                    { cad: 'elements/CadElement.js', cls: 'CadElement' },
                    { cad: 'elements/RectangleElement.js', cls: 'RectangleElement' },
                    { cad: 'commands/BaseDrawCommand.js', cls: 'BaseDrawCommand' },
                    { cad: 'commands/DrawRectangleCommand.js', cls: 'DrawRectangleCommand' }
                  ]
                },
                path: {
                  cls: 'DrawPathCommand',
                  files: [
                    { cad: 'RoundingUtils3D.js', cls: 'RoundingUtils3D' },
                    { cad: 'elements/CadElement.js', cls: 'CadElement' },
                    { cad: 'elements/PathElement.js', cls: 'PathElement' },
                    { cad: 'commands/BaseDrawCommand.js', cls: 'BaseDrawCommand' },
                    { cad: 'commands/DrawPathCommand.js', cls: 'DrawPathCommand' }
                  ]
                },
                curve: {
                  cls: 'DrawCurveCommand',
                  files: [
                    { cad: 'BezierVertex.js', cls: 'BezierVertex' },
                    { cad: 'UpdateControlPoints.js', cls: 'UpdateControlPoints' },
                    { cad: 'elements/CadElement.js', cls: 'CadElement' },
                    { cad: 'elements/CurveElement.js', cls: 'CurveElement' },
                    { cad: 'commands/BaseDrawCommand.js', cls: 'BaseDrawCommand' },
                    { cad: 'commands/DrawCurveCommand.js', cls: 'DrawCurveCommand' }
                  ]
                },
                circle: {
                  cls: 'DrawCircleCommand',
                  files: [
                    { cad: 'elements/CadElement.js', cls: 'CadElement' },
                    { cad: 'commands/BaseDrawCommand.js', cls: 'BaseDrawCommand' },
                    { cad: 'commands/DrawCircleCommand.js', cls: 'DrawCircleCommand' }
                  ]
                },
                arc: {
                  cls: 'DrawArcCommand',
                  files: [
                    { cad: 'elements/CadElement.js', cls: 'CadElement' },
                    { cad: 'elements/ArcElement.js', cls: 'ArcElement' },
                    { cad: 'commands/BaseDrawCommand.js', cls: 'BaseDrawCommand' },
                    { cad: 'commands/DrawArcCommand.js', cls: 'DrawArcCommand' }
                  ]
                },
                capsule: {
                  cls: 'DrawCapsuleCommand',
                  files: [
                    { cad: 'elements/CadElement.js', cls: 'CadElement' },
                    { cad: 'elements/CapsuleElement.js', cls: 'CapsuleElement' },
                    { cad: 'commands/BaseDrawCommand.js', cls: 'BaseDrawCommand' },
                    { cad: 'commands/DrawCapsuleCommand.js', cls: 'DrawCapsuleCommand' }
                  ]
                },
                pull: {
                  cls: 'PullSurfacePointCommand',
                  files: [
                    { cad: 'commands/PullSurfacePointCommand.js', cls: 'PullSurfacePointCommand' }
                  ]
                },
                place: {
                  cls: 'PlaceAssemblyCommand',
                  files: [
                    { path: 'accuCad/js/commands/PlaceAssemblyCommand.js', cls: 'PlaceAssemblyCommand' }
                  ]
                },
                move: {
                  cls: 'MoveElementCommand',
                  files: [
                    { cad: 'elements/CadElement.js', cls: 'CadElement' },
                    { cad: 'elements/Object3DElement.js', cls: 'Object3DElement' },
                    { cad: 'ElementOperations.js', cls: 'ElementOperations' },
                    { cad: 'commands/MoveElementCommand.js', cls: 'MoveElementCommand' }
                  ]
                },
                rotate: {
                  cls: 'RotateElementCommand',
                  files: [
                    { cad: 'elements/CadElement.js', cls: 'CadElement' },
                    { cad: 'elements/Object3DElement.js', cls: 'Object3DElement' },
                    { cad: 'ElementOperations.js', cls: 'ElementOperations' },
                    { cad: 'commands/RotateElementCommand.js', cls: 'RotateElementCommand' }
                  ]
                },
                scale: {
                  cls: 'ScaleElementCommand',
                  files: [
                    { cad: 'elements/CadElement.js', cls: 'CadElement' },
                    { cad: 'elements/Object3DElement.js', cls: 'Object3DElement' },
                    { cad: 'ElementOperations.js', cls: 'ElementOperations' },
                    { cad: 'commands/ScaleElementCommand.js', cls: 'ScaleElementCommand' }
                  ]
                },
                delete: {
                  cls: 'DeleteElementCommand',
                  files: [
                    { cad: 'elements/CadElement.js', cls: 'CadElement' },
                    { cad: 'elements/Object3DElement.js', cls: 'Object3DElement' },
                    { cad: 'ElementOperations.js', cls: 'ElementOperations' },
                    { cad: 'commands/DeleteElementCommand.js', cls: 'DeleteElementCommand' }
                  ]
                }
              };
            }
  static async loadToolSlice(toolName) {
        const normalized = toolName === 'smartline' ? 'path' : toolName;
        const manifest = this.getToolManifest();
        const spec = manifest[normalized];
        if (!spec) {
          throw new Error(`[CadModules] Unknown CAD tool "${toolName}"`);
        }
        await this.loadSlices(['snapping']);
        for (const entry of spec.files) {
          await this._loadScriptOnce(entry);
        }
        await this._loadScriptOnce({ cad: 'EventHandlers.js', cls: 'EventHandlers' });
        if (spec.cls && typeof globalThis[spec.cls] === 'undefined') {
          try {
            const val = (0, eval)(spec.cls);
            if (typeof val !== 'undefined') {
              globalThis[spec.cls] = val;
              if (typeof window !== 'undefined') window[spec.cls] = val;
            }
          } catch (e) {}
        }
        return globalThis[spec.cls];
      }
  static async embed(container, options = {}) {
      if (!container) throw new Error('[CadModules.embed] requires a valid container element.');
      if (typeof ThreeJSLoader === 'undefined') {
        throw new Error('[CadModules.embed] ThreeJSLoader must be loaded first.');
      }

      const canvasId = 'cad-embed-' + Math.random().toString(36).slice(2, 9);
      const mount = document.createElement('div');
      mount.id = canvasId;
      mount.tabIndex = 0;
      mount.style.cssText = 'position:relative; width:100%; height:100%; min-height:240px; overflow:hidden; background:#050811; outline:none;';
      container.appendChild(mount);

      const threeApp = new ThreeJSLoader(canvasId, {
        cameraPos: options.cameraPos || { x: 2.2, y: 2.0, z: 2.8 },
        enableControls: options.enableControls !== false,
        useThickLines: true,
        useRaycaster: true,
        commonLoaders: Boolean(options.commonLoaders),
        environment: Boolean(options.environment),
        lighting: options.lighting !== false
      });

      await threeApp.init(mount);
      const THREE = threeApp.THREE;
      if (threeApp.scene) {
        threeApp.scene.background = new THREE.Color(options.background !== undefined ? options.background : 0x050811);
      }

      if (options.grid !== false) {
        const grid = new THREE.GridHelper(options.gridSize || 8, options.gridDivisions || 16, 0x00f2fe, 0x1e293b);
        grid.position.y = -0.01;
        threeApp.scene.add(grid);
      }

      if (options.primitives && typeof globalThis.Simple3dShapes !== 'undefined') {
        globalThis.Simple3dShapes.buildPrimitives(threeApp, threeApp.scene);
      }

      let slice = null;
      if (options.accudraw !== false) {
        slice = await this.mountOnThreeJSLoader(threeApp, {
          size: options.compassSize || 0.85,
          center: options.center || [0, 0.02, 0],
          showUi: Boolean(options.showUi),
          keyboard: options.keyboard !== false,
          snapping: options.snapping !== false,
          tools: Boolean(options.tools),
          tool: options.tool || null,
          touch: Boolean(options.touch),
          viewMode: options.viewMode || 'smart-drag',
          wheelZoomMode: options.wheelZoomMode || 'when-focused',
          keyboardContainer: mount,
          extraContainers: options.extraContainers || [],
          onMotion: options.onMotion,
          onToolChange: options.onToolChange,
          onPlaneChange: options.onPlaneChange,
          onKeyboardFocusChange: options.onKeyboardFocusChange
        });
      }

      const io = typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
              threeApp.isPaused = !entry.isIntersecting;
            });
          }, { threshold: 0.1 })
        : null;
      if (io) io.observe(mount);

      const destroy = () => {
        if (io) io.disconnect();
        if (mo) mo.disconnect();
        if (slice) try { slice.destroy(); } catch (e) {}
        try { threeApp.destroy(); } catch (e) {}
        if (mount.parentElement) mount.parentElement.removeChild(mount);
      };

      const mo = typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            if (!document.body.contains(mount)) destroy();
          })
        : null;
      if (mo) mo.observe(container, { childList: true });

      return { threeApp, slice, mount, destroy };
    }

  static async discoverApps(forceRefresh = false) {
        if (!forceRefresh && Array.isArray(this._discoveredAppsCache)) {
          return this._discoveredAppsCache;
        }

        const fallbackNames = ['human', 'Gears', 'ElfHouse', 'workshop', 'Basic3D', 'accuCad'];
        let apps = null;

        try {
          const res = await fetch(this.resolveUrl('api/apps'));
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data)) apps = data;
            else if (data && Array.isArray(data.apps)) apps = data.apps;
          }
        } catch (e) {}

        if (!apps) {
          apps = [];
          for (const name of fallbackNames) {
            try {
              const r = await fetch(this.resolveUrl(`${name}/luno.json`));
              if (r.ok) {
                const meta = await r.json();
                apps.push({
                  name: meta.name || name,
                  dir: name,
                  description: meta.description || '',
                  mainClass: meta.mainClass || meta.entrypoint?.class || name,
                  slices: meta.slices || null
                });
              }
            } catch (e) {}
          }
        }

        this._discoveredAppsCache = apps;
        return apps;
      }

  static async loadAppSlice(appName, sliceName = 'viewer', options = {}) {
        if (!appName) throw new Error('[CadModules.loadAppSlice] appName is required.');

        this._appMetaCache ||= new Map();
        this._loadedAppSlices ||= new Set();
        this._appClassMaps ||= {};

        let meta = options.meta || this._appMetaCache.get(appName);
        if (!meta) {
          const res = await fetch(this.resolveUrl(`${appName}/luno.json`) + '?v=' + Date.now());
          if (!res.ok) {
            throw new Error(`[CadModules.loadAppSlice] Failed to load ${appName}/luno.json (HTTP ${res.status})`);
          }
          meta = await res.json();
          this._appMetaCache.set(appName, meta);
        }

        const libs = Array.isArray(meta.library) ? meta.library : [];
        for (const lib of libs) {
          const cleanLib = String(lib).replace(/^(?:Library|library)[\/\\]/, '');
          await this._loadScriptOnce({ lib: `Library/${cleanLib}` });
        }
        if (typeof DomBasics !== 'undefined' && typeof DomBasics.run === 'function') {
          DomBasics.run();
        }

        const slicesMap = meta.slices || {};
        const sliceDef = slicesMap[sliceName];

        if (sliceDef && Array.isArray(sliceDef.dependsOn)) {
          for (const depSlice of sliceDef.dependsOn) {
            await this.loadAppSlice(appName, depSlice, { meta });
          }
        }

        const cacheKey = `${appName}:${sliceName || 'default'}`;
        if (this._loadedAppSlices.has(cacheKey)) {
          const savedMap = this._appClassMaps[appName] || {};
          Object.entries(savedMap).forEach(([k, v]) => {
            globalThis[k] = v;
          });
          const entryClsName = meta.mainClass || meta.entrypoint?.class || appName;
          return { meta, mainClass: savedMap[entryClsName] || globalThis[entryClsName] || null, classes: savedMap };
        }

        const fileList = sliceDef && Array.isArray(sliceDef.files)
          ? sliceDef.files
          : (Array.isArray(meta.main) ? meta.main : []);

        const appMap = (this._appClassMaps[appName] ||= {});
        const extractClasses = (src) => {
          if (typeof LunoLoader !== 'undefined' && typeof LunoLoader.extractClassNames === 'function') {
            return LunoLoader.extractClassNames(src);
          }
          const names = [];
          const re = /(?:^|\n|\r)\s*(?:export\s+)?class\s+([A-Za-z0-9_$]+)/g;
          let m;
          while ((m = re.exec(src)) !== null) {
            if (m[1]) names.push(m[1]);
          }
          return names;
        };

        for (const rel of fileList) {
          const cleanRel = String(rel).replace(/^\/+/, '');
          const url = cleanRel.startsWith('Library/')
            ? this.resolveUrl(cleanRel)
            : this.resolveUrl(`${appName}/${cleanRel}`);

          const fileCacheKey = `${appName}/${cleanRel}`;
          this._loadedAppFileSet ||= new Set();
          if (this._loadedAppFileSet.has(fileCacheKey)) continue;

          const resp = await fetch(url);
          if (!resp.ok) {
            throw new Error(`[CadModules.loadAppSlice] HTTP ${resp.status} fetching ${url}`);
          }
          const text = await resp.text();
          const declared = extractClasses(text);
          const exportTail = declared
            .map((c) => `if (typeof ${c} !== 'undefined') { globalThis['${c}'] = ${c}; __appMap['${c}'] = ${c}; }`)
            .join('\n');
          const wrapped = `${text}\n;\n${exportTail}\n//# sourceURL=${fileCacheKey}`;
          const fn = new Function('__appMap', 'window', 'globalThis', wrapped);
          fn(appMap, typeof window !== 'undefined' ? window : globalThis, globalThis);
          this._loadedAppFileSet.add(fileCacheKey);
        }

        this._loadedAppSlices.add(cacheKey);
        const entryClsName = meta.mainClass || meta.entrypoint?.class || appName;
        return {
          meta,
          mainClass: appMap[entryClsName] || globalThis[entryClsName] || null,
          classes: appMap
        };
      }

  static async mountManipulator(threeApp, options = {}) {
          if (!threeApp || !threeApp.scene || !threeApp.camera || !threeApp.renderer) {
            throw new Error('[CadModules.mountManipulator] requires an initialized ThreeJSLoader instance.');
          }
          await this.loadSlices(['manipulator']);
          const THREE = threeApp.THREE || globalThis.THREE;
          if (options.targetObject) {
            return globalThis.AccuDrawManipulator.attach({
              THREE,
              scene: threeApp.scene,
              camera: threeApp.camera,
              domElement: threeApp.renderer.domElement,
              controls: threeApp.controls || null,
            }, options.targetObject, options);
          }
          return new globalThis.AccuDrawManipulator(THREE, {
            scene: threeApp.scene,
            camera: threeApp.camera,
            domElement: threeApp.renderer.domElement,
            ...options,
          });
        }

  static async attachMidiBridge(sliceOrAdapter, midiOptions = {}) {
      if (typeof globalThis.CadMidiBridge === 'undefined') {
        if (typeof globalThis.LunoLoader !== 'undefined' && typeof globalThis.LunoLoader.loadSlice === 'function') {
          await globalThis.LunoLoader.loadSlice('cad-midi');
        } else {
          await this._loadScriptOnce({ lib: 'Library/MidiInputHandler.js', cls: 'MidiInputHandler' });
          await this._loadScriptOnce({ lib: 'Library/MidiControlBridge.js', cls: 'MidiControlBridge' });
          await this._loadScriptOnce({ lib: 'Library/cad/CadMidiBridge.js', cls: 'CadMidiBridge' });
        }
      }
      const adapter = sliceOrAdapter?.adapter || sliceOrAdapter;
      if (!adapter._cadMidiBridge && typeof globalThis.CadMidiBridge !== 'undefined') {
        adapter._cadMidiBridge = new globalThis.CadMidiBridge(sliceOrAdapter, midiOptions);
      }
      if (adapter._cadMidiBridge) {
        await adapter._cadMidiBridge.init(midiOptions.autoConnect !== false);
      }
      return adapter._cadMidiBridge || null;
    }
}

globalThis.CadModules = CadModules;
window.CadModules = CadModules;
if (typeof module !== 'undefined' && module.exports) module.exports = CadModules;