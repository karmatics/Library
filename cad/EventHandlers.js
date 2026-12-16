
class EventHandlers {

  static setupEventListeners(controller) {
        if (!controller || !controller.domElement) return;
        if (controller._listeners) {
          this.removeEventListeners(controller);
        }

        if (controller.domElement.tabIndex < 0) {
          controller.domElement.tabIndex = 0;
          controller.domElement.style.outline = 'none';
        }

        const listeners = {
          mousedown: (e) => this.handleMouseDown(controller, e),
          mouseup: (e) => {
            if (!controller._pointerDragState && controller.leftDownTime === null && controller.rightDownTime === null) return;
            this.handleMouseUp(controller, e);
          },
          mousemove: (e) => this.handleMouseMove(controller, e),
          wheel: (e) => this.handleMouseWheel(controller, e),
          contextmenu: (e) => e.preventDefault(),
          mouseenter: () => {
            if (controller.accuDraw?.setCursorVisible) controller.accuDraw.setCursorVisible(true);
          },
          mouseleave: () => {
            if (controller.accuDraw?.setCursorVisible) controller.accuDraw.setCursorVisible(false);
            if (typeof controller.activeCommand?.clearHover === 'function') {
              controller.activeCommand.clearHover();
            }
          },
          pointerdownFocus: () => {
            if (typeof BaseController !== 'undefined') {
              BaseController.activeController = controller;
            }
            if (controller.keyScope && typeof controller.keyScope.activate === 'function') {
              controller.keyScope.activate();
            }
          },
          windowBlur: () => {
            controller._ctrlDown = false;
            controller._shiftDown = false;
            controller._pointerDragState = null;
            controller._lastControlMousePos = null;
            controller._lastMetaWorldPoint = null;
          },
          keydown: (e) => this.handleKeyDown(controller, e),
          keyup: (e) => this.handleKeyUp(controller, e)
        };

        controller.domElement.addEventListener('mousedown', listeners.mousedown);
        window.addEventListener('mouseup', listeners.mouseup);
        controller.domElement.addEventListener('mousemove', listeners.mousemove);
        controller.domElement.addEventListener('wheel', listeners.wheel, { passive: false });
        controller.domElement.addEventListener('contextmenu', listeners.contextmenu);
        controller.domElement.addEventListener('mouseenter', listeners.mouseenter);
        controller.domElement.addEventListener('mouseleave', listeners.mouseleave);
        controller.domElement.addEventListener('pointerdown', listeners.pointerdownFocus, { capture: true, passive: true });

        document.addEventListener('keydown', listeners.keydown);
        document.addEventListener('keyup', listeners.keyup);
        window.addEventListener('blur', listeners.windowBlur);

        controller._listeners = listeners;
      }

  static handleMouseDown(controller, event) {
                  if (event.defaultPrevented || event._accuCadHandled || event._lunoControlHandled) return;
                  if ((controller.domElement?._lunoSuppressMouseUntil || 0) > performance.now()) {
                    clearTimeout(controller.pendingClickTimer);
                    controller.pendingClickTimer = null;
                    controller.leftDownTime = null;
                    controller.rightDownTime = null;
                    return;
                  }
                  if (controller.isExternalGizmoBusy?.(event)) return;
                  if (controller.domElement && typeof controller.domElement.focus === 'function') {
                    try { controller.domElement.focus({ preventScroll: true }); } catch (e) {}
                  }
                  if (controller.keyScope && typeof controller.keyScope.activate === 'function') {
                    controller.keyScope.activate();
                  }

                  // Even in View/Orbit mode, allow Middle-Click OR Both-Button Chord to fire Tentative Snap!
                  if (controller.viewModeActive || controller.accuDrawActive === false) {
                    const isBoth = (event.buttons & 3) === 3;
                    const nowV = performance.now();
                    if (event.button === 1 || isBoth ||
                      (event.button === 2 && controller.leftDownTime !== null && nowV - controller.leftDownTime < 220) ||
                      (event.button === 0 && controller.rightDownTime !== null && nowV - controller.rightDownTime < 220)
                    ) {
                      if (typeof TentativePointHandler !== 'undefined') {
                        TentativePointHandler._clearTentativePoint(controller, true);
                        TentativePointHandler.handleTentativePoint(controller, event);
                      }
                      controller.leftDownTime = null;
                      controller.rightDownTime = null;
                      return;
                    }
                    if (event.button === 0) controller.leftDownTime = nowV;
                    if (event.button === 2) controller.rightDownTime = nowV;
                    controller._pointerDragState = {
                      button: event.button,
                      startX: event.clientX,
                      startY: event.clientY,
                      lastX: event.clientX,
                      lastY: event.clientY,
                      isDragging: false,
                      chordFired: false,
                      allowBgDrag: true,
                      isViewOnly: true,
                      downTime: nowV
                    };
                    return;
                  }

                  const viewMode = controller.viewControlMode || 'modifiers';
                  const cmd = controller.activeCommand;
                  const isMidAction = Boolean(cmd?.isMidAction?.());
                  const hasPickTarget = Boolean(cmd?.hasPickableUnderPointer?.(controller, event));
                  const suppressLegacyTent = Boolean(cmd?.suppressLegacyTentative);
                  const chordWindow = Math.max(120, controller.chordThreshold || 120);

                  controller._pointerDragState = {
                    button: event.button,
                    startX: event.clientX,
                    startY: event.clientY,
                    lastX: event.clientX,
                    lastY: event.clientY,
                    isDragging: false,
                    chordFired: false,
                    allowBgDrag: viewMode === 'smart-background' && !isMidAction && !hasPickTarget,
                    downTime: performance.now()
                  };

                  if (event.altKey || event.shiftKey || event.metaKey) {
                    return;
                  }

                  const now = performance.now();
                  const isBothButtons = (event.buttons & 3) === 3;

                  if (event.button === 1 && !suppressLegacyTent && (viewMode === 'modifiers' || viewMode === 'smart-background')) {
                    event.preventDefault();
                    clearTimeout(controller.pendingClickTimer);
                    controller.pendingClickTimer = null;
                    if (controller._pointerDragState) controller._pointerDragState.chordFired = true;
                    if (typeof TentativePointHandler !== 'undefined') {
                      TentativePointHandler._clearTentativePoint(controller, true);
                      TentativePointHandler.handleTentativePoint(controller, event);
                    }
                    return;
                  }

                  if (event.button === 0) {
                    controller.leftDownTime = now;

                    if (
                      !suppressLegacyTent && (
                        isBothButtons ||
                        (controller.rightDownTime !== null &&
                          now - controller.rightDownTime < chordWindow)
                      )
                    ) {
                      event.preventDefault();
                      clearTimeout(controller.pendingClickTimer);
                      controller.pendingClickTimer = null;
                      if (controller._pointerDragState) controller._pointerDragState.chordFired = true;

                      if (typeof TentativePointHandler !== 'undefined') {
                        TentativePointHandler._clearTentativePoint(controller, true);
                        TentativePointHandler.handleTentativePoint(controller, event);
                      }

                      controller.leftDownTime = null;
                      controller.rightDownTime = null;
                    } else if (!isBothButtons && viewMode === 'modifiers') {
                      clearTimeout(controller.pendingClickTimer);
                      controller.pendingClickTimer = setTimeout(() => {
                        if (
                          (controller.domElement?._lunoSuppressMouseUntil || 0) <= performance.now() &&
                          controller.leftDownTime !== null &&
                          controller.rightDownTime === null &&
                          (!controller._pointerDragState || !controller._pointerDragState.isDragging)
                        ) {
                          this._processSingleLeftClick(controller, event);
                          controller.leftDownTime = null;
                        }
                        controller.pendingClickTimer = null;
                      }, chordWindow);
                    }
                  } else if (event.button === 2) {
                    controller.rightDownTime = now;

                    if (
                      !suppressLegacyTent && (
                        isBothButtons ||
                        (controller.leftDownTime !== null &&
                          now - controller.leftDownTime < chordWindow)
                      )
                    ) {
                      event.preventDefault();
                      clearTimeout(controller.pendingClickTimer);
                      controller.pendingClickTimer = null;
                      if (controller._pointerDragState) controller._pointerDragState.chordFired = true;

                      if (typeof TentativePointHandler !== 'undefined') {
                        TentativePointHandler._clearTentativePoint(controller, true);
                        TentativePointHandler.handleTentativePoint(controller, event);
                      }

                      controller.leftDownTime = null;
                      controller.rightDownTime = null;
                    } else if (!isBothButtons && !suppressLegacyTent && viewMode === 'modifiers') {
                      clearTimeout(controller.pendingClickTimer);
                      controller.pendingClickTimer = setTimeout(() => {
                        if (
                          (controller.domElement?._lunoSuppressMouseUntil || 0) <= performance.now() &&
                          controller.rightDownTime !== null &&
                          controller.leftDownTime === null &&
                          (!controller._pointerDragState || !controller._pointerDragState.isDragging)
                        ) {
                          this._processSingleRightClick(controller, event);
                          controller.rightDownTime = null;
                        }
                        controller.pendingClickTimer = null;
                      }, chordWindow);
                    }
                  }
                }
  static handleMouseWheel(controller, event) {
              if (event.defaultPrevented || event._lunoWheelHandled) return;
              if (controller.accuDrawActive === false && controller.wheelZoomWhenInactive === false) return;
              if (controller.accuDrawActive === false && !controller.viewModeActive) return;
              const wheelMode = controller.viewModeActive ? 'always' : (controller.wheelZoomMode || 'always');
              const isFocused = controller.domElement && document.activeElement === controller.domElement;
              const shouldZoom =
                wheelMode === 'always' ||
                (wheelMode === 'when-focused' && isFocused) ||
                event.altKey ||
                event.metaKey;

              if (shouldZoom && typeof ViewManipulator !== 'undefined') {
                event._lunoWheelHandled = true;
                ViewManipulator.handleControlMouseWheel(controller, event);
                if (controller.accuDrawActive && controller.accuDraw?.syncScaleToView) {
                  controller.accuDraw.syncScaleToView(controller.view?.camera, false);
                }
              }
            }
  static handleMouseMove(controller, event) {
            if (controller.accuDrawActive === false && !controller.viewModeActive) return;
            if (controller.isExternalGizmoBusy?.(event)) return;

            const screenSize = [
              controller.domElement.clientWidth,
              controller.domElement.clientHeight,
            ];
            controller._lastMousePosition = {
              clientX: event.clientX,
              clientY: event.clientY,
            };
            controller._ctrlDown = event.altKey;
            controller._shiftDown = event.shiftKey;

            const dragState = controller._pointerDragState;

            if (controller.viewModeActive) {
              if (dragState && (event.buttons & 7) !== 0 && typeof ViewManipulator !== 'undefined') {
                const distMoved = Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY);
                if (dragState.isDragging || distMoved >= 4) {
                  if (!dragState.isDragging) {
                    dragState.isDragging = true;
                    controller._lastControlMousePos = { clientX: dragState.lastX, clientY: dragState.lastY };
                  }
                  const isPan = dragState.button === 2 || dragState.button === 1 || event.shiftKey;
                  const isOrbit = !isPan && dragState.button === 0;
                  dragState.lastX = event.clientX;
                  dragState.lastY = event.clientY;
                  ViewManipulator.handleControlMouseMove(controller, event, {
                    keys: { ctrl: isOrbit, shift: isPan },
                  });
                }
              }
              return;
            }

            const viewMode = controller.viewControlMode || 'modifiers';

            if (dragState && (event.buttons & 7) !== 0 && typeof ViewManipulator !== 'undefined') {
              const distMoved = Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY);
              const wantsSmartDrag =
                (viewMode === 'smart-drag' && (dragState.button === 0 || dragState.button === 1 || dragState.button === 2)) ||
                (viewMode === 'smart-background' && (dragState.allowBgDrag || dragState.button === 1 || dragState.button === 2)) ||
                (viewMode === 'middle-right' && (dragState.button === 1 || dragState.button === 2));

              if (wantsSmartDrag && (dragState.isDragging || distMoved >= 5)) {
                if (!dragState.isDragging) {
                  dragState.isDragging = true;
                  clearTimeout(controller.pendingClickTimer);
                  controller.pendingClickTimer = null;
                  controller._lastControlMousePos = { clientX: dragState.lastX, clientY: dragState.lastY };
                }

                const isOrbit =
                  ((viewMode === 'smart-drag' || viewMode === 'smart-background') && (dragState.button === 0 || dragState.button === 1)) ||
                  (viewMode === 'middle-right' && dragState.button === 2);
                const isPan =
                  ((viewMode === 'smart-drag' || viewMode === 'smart-background') && dragState.button === 2) ||
                  (viewMode === 'middle-right' && dragState.button === 1);

                dragState.lastX = event.clientX;
                dragState.lastY = event.clientY;

                ViewManipulator.handleControlMouseMove(controller, event, {
                  keys: { ctrl: isOrbit, shift: isPan },
                });
                controller.accuDraw?.syncScaleToView?.(controller.view?.camera, false);
                return;
              }
            }

            if (event.altKey || event.metaKey || event.shiftKey) {
              if ((event.buttons & 7) !== 0 && typeof ViewManipulator !== 'undefined') {
                ViewManipulator.handleControlMouseMove(controller, event, {
                  keys: { ctrl: event.altKey || event.metaKey, shift: event.shiftKey },
                });
                controller.accuDraw?.syncScaleToView?.(controller.view?.camera, false);
                return;
              }
            }

            const compass = controller.originMarker || controller.accuDraw;
            const markerSize = compass?.options?.size || 1;

            const livePointData = GeneratePoint.generate({
              clientPoint: [event.clientX, event.clientY],
              domElement: controller.domElement,
              size: screenSize,
              camera: controller.view.camera,
              origin: controller.origin,
              planeNormal: controller.rotationMatrix[2],
              indexEnabled: controller.indexEnabled,
              indexTolerance: controller.indexTolerance,
              rotationMatrix: controller.rotationMatrix,
              markerSize: markerSize,
            });

            let rawInputPoint = livePointData.originProjectedPoint;
            const hasTentative = !!controller._tentativeOriginalPoint;

            if (hasTentative) {
              rawInputPoint = controller._tentativeOriginalPoint;
            } else if (livePointData.indexedToAxis && livePointData.indexedPoint) {
              rawInputPoint = livePointData.indexedPoint;
            }

            let finalConstrainedPoint = rawInputPoint;
            let isConstrained = false;

            if (controller.accuDrawLogic) {
              controller.accuDrawLogic.onMotion(
                rawInputPoint,
                controller._tentativeOriginalPoint,
                livePointData.indexedToAxis
              );

              finalConstrainedPoint = controller.accuDrawLogic.getConstrainedPoint(
                rawInputPoint,
                controller._tentativeOriginalPoint
              );

              let dx = 0, dy = 0, dz = 0, distSq = 0;
              if (finalConstrainedPoint && rawInputPoint) {
                dx = finalConstrainedPoint[0] - rawInputPoint[0];
                dy = finalConstrainedPoint[1] - rawInputPoint[1];
                dz = finalConstrainedPoint[2] - rawInputPoint[2];
                distSq = dx * dx + dy * dy + dz * dz;
              } else {
                finalConstrainedPoint = rawInputPoint;
              }

              if (distSq > 0.000001 || controller.zPlaneLocked || hasTentative) {
                isConstrained = true;
              }
            }

            controller._lastWorldPoint = finalConstrainedPoint;

            if (controller.accuDraw) {
              const logic = controller.accuDrawLogic;
              const EPSILON = 0.0001;
              const geometricIndex = livePointData.indexedToAxis;
              let visualAxis = null;

              if (logic) {
                const xLocked = logic.isLocked.x;
                const yLocked = logic.isLocked.y;
                const xLockedToZero = xLocked && Math.abs(logic.lockedValues.x) < EPSILON;
                const yLockedToZero = yLocked && Math.abs(logic.lockedValues.y) < EPSILON;
                const xLockedToNonZero = xLocked && !xLockedToZero;
                const yLockedToNonZero = yLocked && !yLockedToZero;

                if (xLockedToZero && yLockedToZero) {
                  visualAxis = 'xy';
                  isConstrained = true;
                } else if (yLockedToZero) {
                  visualAxis = 'x';
                  isConstrained = true;
                } else if (xLockedToZero) {
                  visualAxis = 'y';
                  isConstrained = true;
                } else if (xLockedToNonZero && yLockedToNonZero) {
                  visualAxis = null;
                  isConstrained = true;
                } else if (xLockedToNonZero) {
                  visualAxis = geometricIndex === 'x' ? 'x' : null;
                  isConstrained = true;
                } else if (yLockedToNonZero) {
                  visualAxis = geometricIndex === 'y' ? 'y' : null;
                  isConstrained = true;
                } else if (hasTentative) {
                  visualAxis = null;
                  isConstrained = true;
                } else {
                  visualAxis = geometricIndex;
                }
              } else {
                visualAxis = hasTentative ? null : geometricIndex;
              }

              controller.accuDraw.updateIndexIndicator(
                controller.origin,
                finalConstrainedPoint,
                rawInputPoint,
                visualAxis,
                isConstrained,
                hasTentative
              );

              if (controller.accuDraw.setAxisAnimation) {
                controller.accuDraw.setAxisAnimation(visualAxis);
              }
            }

            if (controller.activeCommand?.onPoint) {
              controller.activeCommand.onPoint({
                mode: 'hover',
                event: event,
                screenPoint: livePointData.screenPoint,
                rawPoint: rawInputPoint,
                point: finalConstrainedPoint,
                screenSize: screenSize,
                keys: { ctrl: event.altKey, shift: event.shiftKey },
                view: controller.view.transformData,
                indexedToAxis: livePointData.indexedToAxis,
              });
            }
          }

  static handleKeyDown(controller, event) {
                if (event._accuCadHandled) return;
                if (controller.isKeystrokeCaptureActive === false || controller.keyboardEnabled === false) {
                  return;
                }
                if (globalThis._cadPlanInstance?.aardvark?.isActive) {
                  return;
                }

                if (typeof BaseController !== 'undefined' && typeof BaseController.getActiveController === 'function') {
                  const active = BaseController.getActiveController();
                  if (active && active !== controller && !controller.keyScope) {
                    return;
                  }
                }

                const target = event.target;
                const isTextInput = target && (
                  target.tagName === 'INPUT' ||
                  target.tagName === 'TEXTAREA' ||
                  target.isContentEditable
                );
                if (isTextInput) {
                  return;
                }

                const dom = controller.domElement;
                const extraContainers = controller.keyScope?.containers || [];
                const isCanvasHovered = (dom && dom.matches && dom.matches(':hover')) ||
                  extraContainers.some(c => c && c.isConnected && c.matches && c.matches(':hover'));
                const ae = typeof document !== 'undefined' ? document.activeElement : null;
                const isCanvasFocused = (dom && (dom === ae || dom.contains(ae))) ||
                  extraContainers.some(c => c && c.isConnected && (c === ae || c.contains(ae)));
                const activeScope = typeof KeyCommandHandler !== 'undefined' && KeyCommandHandler.getActiveScope
                  ? KeyCommandHandler.getActiveScope()
                  : null;
                const isScopeActive = Boolean(controller.keyScope && activeScope === controller.keyScope);
                const isDrawingActive = Boolean(controller.accuDrawActive && !controller.viewModeActive && dom?.isConnected);

                if (!isDrawingActive && !isCanvasHovered && !isCanvasFocused && !isScopeActive) {
                  return;
                }

                // Allow 'G' ("Go here & start tool") and '`'/'\' (Tentative Snap) even when AccuDraw is exited to View/Orbit mode!
                if (!event.ctrlKey && !event.metaKey && !event.altKey) {
                  if (event.key === 'g' || event.key === 'G') {
                    if (typeof controller.onGoOriginAndStart === 'function') {
                      event._accuCadHandled = true;
                      event.preventDefault();
                      event.stopPropagation();
                      const msg = controller.onGoOriginAndStart();
                      if (msg && typeof globalThis.TentativePointHandler?._showSnapBadge === 'function') {
                        globalThis.TentativePointHandler._showSnapBadge(controller, msg);
                      }
                      return;
                    }
                  }
                  if ((event.key === '`' || event.key === '\\') && (controller.viewModeActive || controller.accuDrawActive === false)) {
                    if (controller._lastMousePosition && typeof globalThis.TentativePointHandler !== 'undefined') {
                      event._accuCadHandled = true;
                      event.preventDefault();
                      event.stopPropagation();
                      globalThis.TentativePointHandler._clearTentativePoint(controller, true);
                      globalThis.TentativePointHandler.handleTentativePoint(controller, controller._lastMousePosition);
                      return;
                    }
                  }
                }

                if (controller.accuDrawActive === false) return;

                if (event.key === 'Alt' || event.key === 'Meta') {
                  controller._ctrlDown = true;
                }
                if (event.key === 'Shift') {
                  controller._shiftDown = true;
                }

                if (event.ctrlKey || event.metaKey || event.altKey) {
                  return;
                }

                if (activeScope && controller.keyScope && activeScope !== controller.keyScope && activeScope.priority > (controller.keyScope.priority || 0)) {
                  return;
                }

                if (controller.viewModeActive) {
                  if (event.key === 'Escape') {
                    const hasPending = typeof KeyCommandHandler !== 'undefined' &&
                      KeyCommandHandler._resolveCandidateContexts?.().some(s => s.pendingFirstItem);
                    if (!hasPending) {
                      controller.onViewModeEscape?.();
                    }
                  }
                  return;
                }

                if (event.key === '[' || event.key === '{' || event.key === ']' || event.key === '}') {
                  event._accuCadHandled = true;
                  event.preventDefault();
                  event.stopPropagation();
                  const dir = (event.key === ']' || event.key === '}') ? 1 : -1;
                  const coarse = event.shiftKey || event.key === '{' || event.key === '}';
                  this._adjustCommandRadius(controller, dir, coarse);
                  return;
                }

                const kchPending = controller.keyScope?.pendingFirstItem || (typeof KeyCommandHandler !== 'undefined' && KeyCommandHandler.pendingFirstItem);
                if (kchPending) {
                  const kch = controller.keyScope || KeyCommandHandler;
                  const k = event.key === 'Escape' ? 'ESCAPE' : (event.key.length === 1 ? event.key.toUpperCase() : event.key);
                  if (k === 'ESCAPE') {
                    kch.exit?.();
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                  }
                  if (kch.processKey(k)) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                  }
                }

                const logic = controller.accuDrawLogic;
                const activeInput = controller.accuDraw?.ui?.inputs?.find(i => i.name === logic?.currentAxis) || null;
                const diag = controller.accuDrawDiagnostics;

                if (logic) {
                  if (/[0-9.\-+]/.test(event.key) && event.key.length === 1) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();

                    if (!logic.inputActive) {
                      logic.inputActive = true;
                      logic.stickyFocus = true;
                      logic.inputBuffer = '';
                      if (activeInput) activeInput.caretIndex = 0;
                      if (!logic.typingMouseAnchor) {
                        logic.typingMouseAnchor = { ...logic.lastLocalDelta };
                      }
                    }

                    const buffer = logic.inputBuffer || '';
                    const idx = activeInput ? activeInput.caretIndex : buffer.length;
                    const newBuffer = buffer.slice(0, idx) + event.key + buffer.slice(idx);

                    logic.inputBuffer = newBuffer;
                    if (activeInput) activeInput.caretIndex = idx + 1;
                    logic.isLocked[logic.currentAxis] = true;
                    controller.accuDraw?.ui?.setLocked(logic.currentAxis, true);

                    if (diag) {
                      diag.logEvent('key:insert', `char="${event.key}" buffer="${newBuffer}"`);
                    }

                    logic.onUiValueChange(logic.currentAxis, newBuffer);
                    if (activeInput) activeInput.renderText();
                    if (typeof controller.onAccuDrawStateChange === 'function') {
                      controller.onAccuDrawStateChange(logic);
                    }
                    return;
                  }

                  if (event.key === 'ArrowUp') {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    if (typeof logic.cycleValueHistory === 'function') {
                      logic.cycleValueHistory(logic.currentAxis, 1);
                    }
                    return;
                  }

                  if (event.key === 'ArrowDown') {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    if (typeof logic.cycleValueHistory === 'function') {
                      logic.cycleValueHistory(logic.currentAxis, -1);
                    }
                    return;
                  }

                  if (event.key === 'Backspace') {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();

                    if (logic.inputActive) {
                      const buffer = logic.inputBuffer || '';
                      const idx = activeInput ? activeInput.caretIndex : buffer.length;
                      if (idx > 0) {
                        const newBuffer = buffer.slice(0, idx - 1) + buffer.slice(idx);
                        logic.inputBuffer = newBuffer;
                        if (activeInput) activeInput.caretIndex = idx - 1;

                        if (newBuffer.length === 0) {
                          logic.inputActive = false;
                          logic.stickyFocus = false;
                          logic.isLocked[logic.currentAxis] = false;
                          controller.accuDraw?.ui?.setLocked(logic.currentAxis, false);
                          controller.refreshMousePosition();
                        } else {
                          logic.onUiValueChange(logic.currentAxis, newBuffer);
                        }
                        if (activeInput) activeInput.renderText();
                        if (typeof controller.onAccuDrawStateChange === 'function') {
                          controller.onAccuDrawStateChange(logic);
                        }
                      }
                    } else {
                      const axis = logic.currentAxis;
                      const rawDisp = activeInput
                        ? parseFloat(activeInput.currentValueStr)
                        : logic.toDisplay(axis, Number(logic.lastLocalDelta?.[axis]));
                      if (!isNaN(rawDisp)) {
                        const dec = axis === 'angle' ? 1 : (logic.unitDecimals ?? 4);
                        let valStr = rawDisp.toFixed(dec);
                        if (valStr.endsWith('.' + '0'.repeat(dec))) {
                          valStr = Math.trunc(rawDisp).toString();
                        }
                        const truncatedStr = valStr.slice(0, -1);

                        logic.inputActive = true;
                        logic.stickyFocus = true;
                        logic.inputBuffer = truncatedStr;
                        if (activeInput) activeInput.caretIndex = truncatedStr.length;
                        logic.isLocked[axis] = true;
                        controller.accuDraw?.ui?.setLocked(axis, true);

                        logic.onUiValueChange(axis, truncatedStr);
                        if (activeInput) activeInput.renderText();
                      }
                    }
                    return;
                  }

                  if (event.key === 'ArrowLeft' && activeInput && logic.inputActive) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    activeInput.caretIndex = Math.max(0, activeInput.caretIndex - 1);
                    activeInput.renderText();
                    return;
                  }

                  if (event.key === 'ArrowRight' && activeInput && logic.inputActive) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    const buffer = logic.inputBuffer || '';
                    activeInput.caretIndex = Math.min(buffer.length, activeInput.caretIndex + 1);
                    activeInput.renderText();
                    return;
                  }

                  if (event.key === 'Enter' && logic.inputActive) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    logic.confirmInput();
                    return;
                  }
                }

                if (event.key === 'Tab') {
                  if (controller.accuDrawLogic || controller.activeCommand) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    const dir = event.shiftKey ? 'prev' : 'next';
                    if (controller.accuDraw?.ui && typeof controller.accuDraw.ui.navigateField === 'function') {
                      controller.accuDraw.ui.navigateField(dir);
                    } else if (controller.accuDrawLogic) {
                      controller.accuDrawLogic.handleInput('Tab');
                    }
                  }
                  return;
                }

                if (event.key === 'Escape') {
                  if (controller.keyScope?.pendingFirstItem && controller.keyScope.exit?.()) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                  }

                  if (logic && logic.inputActive) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    logic.inputActive = false;
                    logic.inputBuffer = '';
                    logic.stickyFocus = false;
                    logic.typingMouseAnchor = null;

                    const currentAxis = logic.currentAxis;
                    logic.isLocked[currentAxis] = false;
                    if (controller.accuDraw?.ui) {
                      controller.accuDraw.ui.setLocked(currentAxis, false);
                      controller.accuDraw.ui.focusField(currentAxis);
                    }
                    controller.refreshMousePosition();
                    return;
                  }

                  if (logic) {
                    const currentAxis = logic.currentAxis;
                    if (logic.isLocked[currentAxis]) {
                      event._accuCadHandled = true;
                      event.preventDefault();
                      event.stopPropagation();
                      logic.isLocked[currentAxis] = false;
                      logic.stickyFocus = false;
                      if (controller.accuDraw?.ui) {
                        controller.accuDraw.ui.setLocked(currentAxis, false);
                        controller.accuDraw.ui.focusField(currentAxis);
                      }
                      controller.refreshMousePosition();
                      return;
                    }
                  }

                  if (controller._helpDialog) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    controller._helpDialog.close();
                    controller._helpDialog = null;
                    return;
                  }

                  if (controller.activeCommand?.reset) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    controller.activeCommand.reset();
                    return;
                  }
                }

                if (controller.accuDrawLogic) {
                  const handled = controller.accuDrawLogic.handleInput(event.key);
                  if (handled) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                  }
                }

                const kch = controller.keyScope || (typeof KeyCommandHandler !== 'undefined' ? KeyCommandHandler : null);
                if (kch) {
                  const key = event.key === ' '
                    ? 'SPACE'
                    : (event.key === 'Enter' ? 'ENTER' : (event.key === 'Escape' ? 'ESCAPE' : (event.key.length === 1 ? event.key.toUpperCase() : event.key)));
                  if (kch.processKey(key)) {
                    event._accuCadHandled = true;
                    event.preventDefault();
                    event.stopPropagation();
                  }
                }
              }
  static handleKeyUp(controller, event) {
      // Absolute Release: Bypass completely if capturing is disabled
      if (controller.isKeystrokeCaptureActive === false) {
        return;
      }

      if (event.key === 'Alt' || event.key === 'Meta') {
        controller._ctrlDown = false;
        controller._lastControlMousePos = null;
        controller._lastMetaWorldPoint = null;
      }
      if (event.key === 'Shift') {
        controller._shiftDown = false;
        controller._lastMetaWorldPoint = null;
      }
    }

  static _processSingleLeftClick(controller, event) {
      const screenSize = [
        controller.domElement.clientWidth,
        controller.domElement.clientHeight,
      ];

      let rawPointToUse = null;

      if (controller._tentativeOriginalPoint) {
        rawPointToUse = controller._tentativeOriginalPoint;
      } else {
        const compass = controller.originMarker || controller.accuDraw;
        const markerSize = compass?.options?.size || 1;
        const livePointData = GeneratePoint.generate({
          clientPoint: [event.clientX, event.clientY],
          domElement: controller.domElement,
          size: screenSize,
          camera: controller.view.camera,
          origin: controller.origin,
          planeNormal: controller.rotationMatrix[2],
          indexEnabled: controller.indexEnabled,
          indexTolerance: controller.indexTolerance,
          rotationMatrix: controller.rotationMatrix,
          markerSize: markerSize,
        });

        rawPointToUse = livePointData.originProjectedPoint;

        if (livePointData.indexedToAxis && livePointData.indexedPoint) {
          rawPointToUse = livePointData.indexedPoint;
        }
      }

      let finalPoint = rawPointToUse;

      if (controller.accuDrawLogic) {
        finalPoint = controller.accuDrawLogic.getConstrainedPoint(
          rawPointToUse,
          controller._tentativeOriginalPoint
        );
      }

      if (controller.activeCommand?.onPoint) {
        controller.activeCommand.onPoint({
          mode: 'click',
          event: event,
          screenPoint: [event.clientX, event.clientY],
          rawPoint: rawPointToUse,
          point: finalPoint,
          screenSize: screenSize,
          keys: { ctrl: event.altKey, shift: event.shiftKey },
          view: controller.view.transformData,
          indexedToAxis: null,
        });

        controller._storePoint({
          pointData: {
            targetProjectedPoint: finalPoint,
            originProjectedPoint: finalPoint,
            indexedPoint: finalPoint,
            indexedToAxis: null,
          },
          view: controller.view.transformData,
          screenSize: screenSize,
          keys: { ctrl: event.altKey, shift: event.shiftKey },
        });
      }

      if (controller.compassDrawBridge && typeof controller.compassDrawBridge.dispatchPointToHost === 'function') {
        controller.compassDrawBridge.dispatchPointToHost(finalPoint);
      }

      TentativePointHandler._clearTentativePoint(controller);

      if (controller.accuDrawLogic) {
        controller.accuDrawLogic.reset();
      }
    }

  static handleMouseUp(controller, event) {
          if (controller.accuDrawActive === false) return;
          const dragState = controller._pointerDragState;
          const wasDragging = Boolean(dragState && dragState.isDragging);
          const chordFired = Boolean(dragState && dragState.chordFired);
          const viewMode = controller.viewControlMode || 'modifiers';

          controller._pointerDragState = null;
          controller._lastControlMousePos = null;
          controller._lastMetaWorldPoint = null;

          if (event.defaultPrevented || (controller.domElement?._lunoSuppressMouseUntil || 0) > performance.now()) {
            clearTimeout(controller.pendingClickTimer);
            controller.pendingClickTimer = null;
            controller.leftDownTime = null;
            controller.rightDownTime = null;
            return;
          }

          if (dragState?.isViewOnly) {
            if (!wasDragging && event.button === 0 && !event.altKey && !event.shiftKey && !event.metaKey) {
              controller.onViewModeClick?.(event);
            }
            controller.leftDownTime = null;
            controller.rightDownTime = null;
            return;
          }

          if (wasDragging || chordFired || event.altKey || event.shiftKey || event.metaKey) {
            if (event.button === 0) controller.leftDownTime = null;
            if (event.button === 2) controller.rightDownTime = null;
            return;
          }

          if (event.button === 0) {
            if (viewMode !== 'modifiers') {
              if (controller.leftDownTime !== null && controller.rightDownTime === null) {
                this._processSingleLeftClick(controller, event);
              }
            } else if (
              controller.pendingClickTimer &&
              controller.leftDownTime !== null &&
              controller.rightDownTime === null
            ) {
              clearTimeout(controller.pendingClickTimer);
              controller.pendingClickTimer = null;
              this._processSingleLeftClick(controller, event);
            }
            controller.leftDownTime = null;
          } else if (event.button === 2) {
            if (viewMode !== 'modifiers') {
              if (controller.rightDownTime !== null && controller.leftDownTime === null) {
                this._processSingleRightClick(controller, event);
              }
            } else if (
              controller.pendingClickTimer &&
              controller.rightDownTime !== null &&
              controller.leftDownTime === null
            ) {
              clearTimeout(controller.pendingClickTimer);
              controller.pendingClickTimer = null;
              this._processSingleRightClick(controller, event);
            }
            controller.rightDownTime = null;
          }
        }
  static removeEventListeners(controller) {
        if (!controller || !controller._listeners) return;
        const l = controller._listeners;

        if (controller.domElement) {
          controller.domElement.removeEventListener('mousedown', l.mousedown);
          controller.domElement.removeEventListener('mousemove', l.mousemove);
          controller.domElement.removeEventListener('wheel', l.wheel);
          controller.domElement.removeEventListener('contextmenu', l.contextmenu);
          controller.domElement.removeEventListener('mouseenter', l.mouseenter);
          controller.domElement.removeEventListener('mouseleave', l.mouseleave);
          controller.domElement.removeEventListener('pointerdown', l.pointerdownFocus, { capture: true });
        }

        window.removeEventListener('mouseup', l.mouseup);
        document.removeEventListener('keydown', l.keydown);
        document.removeEventListener('keyup', l.keyup);
        if (l.windowBlur) window.removeEventListener('blur', l.windowBlur);

        delete controller._listeners;
      }

  static _processSingleRightClick(controller, event) {
      if (controller._tentativeOriginalPoint) {
        TentativePointHandler._clearTentativePoint(controller);
        controller.refreshMousePosition();
        return;
      }

      let consumed = false;
      if (controller.accuDrawLogic) {
        consumed = controller.accuDrawLogic.handleInput('Escape');
      }

      if (!consumed) {
        if (typeof controller.activeCommand?.onRightClick === 'function') {
          controller.activeCommand.onRightClick();
        } else if (controller.activeCommand?.reset) {
          controller.activeCommand.reset();
        }
        if (typeof controller.resetOrientationToBasePlane === 'function') {
          controller.resetOrientationToBasePlane(true);
        }
      }
    }

  static _adjustCommandRadius(controller, dir, coarse = false) {
      const logic = controller?.accuDrawLogic;
      const uScale = logic?.unitScale || 1.0;
      const uLabel = logic?.unitLabel || 'm';
      const baseStepDisp = uScale <= 0.002 ? (coarse ? 2.0 : 0.5) : (uScale <= 0.03 ? (coarse ? 0.25 : 0.05) : (coarse ? 0.2 : 0.05));
      const stepWorld = baseStepDisp * uScale;
      const isCapsule = controller?.activeCommand?.constructor?.name === 'DrawCapsuleCommand';
      const curWorld = Number(controller.commandControlValue) > 0
        ? Number(controller.commandControlValue)
        : (isCapsule ? (controller.activeCommand._resolveRadius?.() || (uScale <= 0.002 ? 0.006 : 0.3)) : 0);
      const minWorld = isCapsule ? (0.5 * uScale) : 0;
      const nextWorld = Math.max(minWorld, curWorld + dir * stepWorld);
      controller.commandControlValue = nextWorld;

      if (controller.activeCommand?.tempElement && isCapsule) {
        controller.activeCommand.tempElement.radius = nextWorld;
      }
      controller.refreshMousePosition?.();

      if (typeof globalThis.TentativePointHandler !== 'undefined' && typeof globalThis.TentativePointHandler._showSnapBadge === 'function') {
        const disp = (nextWorld / uScale).toFixed(uScale <= 0.002 ? 1 : 2);
        const kind = isCapsule ? 'Capsule Radius' : 'Fillet / Control Radius';
        globalThis.TentativePointHandler._showSnapBadge(controller, `${kind}: ${disp} ${uLabel}`);
      }
      return nextWorld;
    }
}
if (typeof window !== 'undefined') window.EventHandlers = EventHandlers;
globalThis.EventHandlers = EventHandlers;
