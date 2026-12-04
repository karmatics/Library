/**
 * AccuDrawManipulator (Core Facade)
 * Unified Direct-3D AccuDraw & Context-Hint Toolkit.
 * Submodules live in Library/manipulator/ and are auto-loaded by LunoLoader & ThreeJSLoader:
 *   - manipulator/AccuDrawContextHints.js
 *   - manipulator/RelativeFrame3D.js
 *   - manipulator/TwoBoneIKSolver3D.js
 *   - manipulator/PlaneFlipper3D.js
 *   - manipulator/AxisGesture3D.js
 *   - manipulator/Dial3D.js
 *   - manipulator/ScaleHandles3D.js
 */

if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
  if (typeof AccuDrawContextHints === 'undefined') globalThis.AccuDrawContextHints = require('./manipulator/AccuDrawContextHints.js');
  if (typeof RelativeFrame3D === 'undefined') globalThis.RelativeFrame3D = require('./manipulator/RelativeFrame3D.js');
  if (typeof TwoBoneIKSolver3D === 'undefined') globalThis.TwoBoneIKSolver3D = require('./manipulator/TwoBoneIKSolver3D.js');
  if (typeof PlaneFlipper3D === 'undefined') globalThis.PlaneFlipper3D = require('./manipulator/PlaneFlipper3D.js');
  if (typeof AxisGesture3D === 'undefined') globalThis.AxisGesture3D = require('./manipulator/AxisGesture3D.js');
  if (typeof Dial3D === 'undefined') globalThis.Dial3D = require('./manipulator/Dial3D.js');
  if (typeof ScaleHandles3D === 'undefined') globalThis.ScaleHandles3D = require('./manipulator/ScaleHandles3D.js');
}

class AccuDrawManipulator {

  constructor(THREE, opts = {}) {
        this.THREE = THREE || globalThis.THREE;
        this.scene = opts.scene || null;
        this.camera = opts.camera || null;
        this.domElement = opts.domElement || null;
        this.hints = AccuDrawContextHints.normalize(opts, opts.targetObject || null);
        this.mode = this.hints.mode;

        this.frame = new RelativeFrame3D(this.THREE, {
          referenceObject: this.hints.referenceObject,
          objectTarget: this.hints.objectTarget,
          frameMode: this.hints.frameMode,
          localBasis: this.hints.localBasis,
          allowedPlanes: this.hints.allowedPlanes,
          customPlanes: this.hints.customPlanes,
          planeProvider: this.hints.planeProvider,
          defaultPlane: this.hints.defaultPlane,
          planeBias: this.hints.planeBias,
          preferredDurationMs: this.hints.preferredDurationMs
        });

        this.group = new this.THREE.Group();
        this.group.name = 'AccuDrawManipulatorRoot';
        this.group.userData.isPickable = false;

        this._anchorWorld = new this.THREE.Vector3();
        this._userVisualScale = 1.0;
        this._activeFreeTool = null;
        this._widgetChips = [];
        this._chipGroup = null;

        this.planeFlipper = new PlaneFlipper3D(this.THREE, {
          camera: this.camera,
          domElement: this.domElement,
          frame: this.frame,
          discRadius: this.hints.discRadius,
          snapStep: this.hints.snapStep,
          snapDeg: this.hints.snapDeg,
          popToCursorOnDisc: this.hints.popToCursorOnDisc,
          idleDismissSec: this.hints.idleDismissSec,
          autoFlipAfterDrag: this.hints.autoFlipAfterDrag,
          cycleAllOnTap: this.hints.cycleAllOnTap,
          allowTranslate: this.hints.allowTranslate,
          allowRimRotate: this.hints.allowRimRotate,
          onDragStart: this.hints.onDragStart,
          onDragMove: this.hints.onDragMove,
          onDragEnd: this.hints.onDragEnd,
          onPlaneChanged: this.hints.onPlaneChanged,
          onIdleDismiss: this.hints.onIdleDismiss
        });

        this.axisGesture = new AxisGesture3D(this.THREE, {
          camera: this.camera,
          domElement: this.domElement,
          frame: this.frame,
          triadLength: this.hints.triadLength,
          snapStep: this.hints.snapStep,
          allowedAxes: this.hints.allowedAxes,
          onDragStart: this.hints.onDragStart,
          onDragMove: this.hints.onDragMove,
          onDragEnd: this.hints.onDragEnd
        });

        this.dial = new Dial3D(this.THREE, {
          camera: this.camera,
          domElement: this.domElement,
          frame: this.frame,
          dialRadius: this.hints.dialRadius,
          dialAxis: this.hints.dialAxis,
          allowedAxes: this.hints.allowedAxes,
          snapDeg: this.hints.snapDeg,
          multiAxis: this.hints.multiAxisDial,
          ringHitOnly: true,
          onDragStart: this.hints.onDragStart,
          onDragMove: this.hints.onDragMove,
          onDragEnd: this.hints.onDragEnd
        });

        this.scaleHandles = new ScaleHandles3D(this.THREE, {
          camera: this.camera,
          domElement: this.domElement,
          frame: this.frame,
          allowNonUniformScale: this.hints.allowNonUniformScale,
          snapScaleStep: this.hints.snapScaleStep,
          onDragStart: this.hints.onDragStart,
          onDragMove: this.hints.onDragMove,
          onDragEnd: this.hints.onDragEnd
        });

        this.group.add(
          this.planeFlipper.group,
          this.axisGesture.group,
          this.dial.group,
          this.scaleHandles.group
        );
        if (this.scene && opts.autoAttach !== false) {
          this.scene.add(this.group);
        }

        this.setMode(this.mode);
      }

  static attach(threeCtx, targetObject, rawHints = {}) {
                  const THREE = threeCtx.THREE || globalThis.THREE;
                  const scene = threeCtx.scene;
                  const camera = threeCtx.camera;
                  const dom = threeCtx.domElement || threeCtx.renderer?.domElement;
                  const controls = threeCtx.controls || null;
                  if (!THREE || !scene || !camera || !dom || !targetObject) return null;

                  const hints = AccuDrawContextHints.normalize(rawHints, targetObject);
                  targetObject.updateMatrixWorld(true);

                  if (!targetObject.userData) targetObject.userData = {};
                  if (!targetObject.userData._origRoomTransform) {
                    targetObject.userData._origRoomTransform = {
                      position: targetObject.position.clone(),
                      quaternion: targetObject.quaternion.clone(),
                      scale: targetObject.scale.clone()
                    };
                  }

                  let manip = null;

                  const getBoxAxes = () => {
                    if (manip && manip.frame.frameMode === 'local') {
                      return manip.frame.getWorldAxes();
                    }
                    return {
                      x: new THREE.Vector3(1, 0, 0),
                      y: new THREE.Vector3(0, 1, 0),
                      z: new THREE.Vector3(0, 0, 1)
                    };
                  };

                  const measureBounds = () => {
                    targetObject.updateMatrixWorld(true);
                    const b = new THREE.Box3().setFromObject(targetObject);
                    const axes = getBoxAxes();
                    if (b.isEmpty()) {
                      const wp = new THREE.Vector3();
                      targetObject.getWorldPosition(wp);
                      return { box: b, center: wp, size: new THREE.Vector3(0.14, 0.14, 0.14), axes };
                    }
                    const center = b.getCenter(new THREE.Vector3());
                    const size = b.getSize(new THREE.Vector3());
                    if (manip && manip.frame.frameMode === 'local') {
                      let minU = Infinity, maxU = -Infinity;
                      let minV = Infinity, maxV = -Infinity;
                      let minW = Infinity, maxW = -Infinity;
                      const vTmp = new THREE.Vector3();
                      let hasMesh = false;
                      targetObject.traverse((n) => {
                        if (!n.isMesh || !n.geometry || n.userData?.isAccuDrawManipulator) return;
                        if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
                        const gb = n.geometry.boundingBox;
                        if (!gb || gb.isEmpty()) return;
                        hasMesh = true;
                        n.updateMatrixWorld(true);
                        for (let ix = 0; ix < 2; ix++) {
                          for (let iy = 0; iy < 2; iy++) {
                            for (let iz = 0; iz < 2; iz++) {
                              vTmp.set(
                                ix ? gb.max.x : gb.min.x,
                                iy ? gb.max.y : gb.min.y,
                                iz ? gb.max.z : gb.min.z
                              ).applyMatrix4(n.matrixWorld);
                              const u = vTmp.dot(axes.x);
                              const v = vTmp.dot(axes.y);
                              const w = vTmp.dot(axes.z);
                              if (u < minU) minU = u; if (u > maxU) maxU = u;
                              if (v < minV) minV = v; if (v > maxV) maxV = v;
                              if (w < minW) minW = w; if (w > maxW) maxW = w;
                            }
                          }
                        }
                      });
                      if (hasMesh && Number.isFinite(minU)) {
                        const oCenter = new THREE.Vector3()
                          .addScaledVector(axes.x, (minU + maxU) * 0.5)
                          .addScaledVector(axes.y, (minV + maxV) * 0.5)
                          .addScaledVector(axes.z, (minW + maxW) * 0.5);
                        const oSize = new THREE.Vector3(
                          Math.max(0.05, maxU - minU),
                          Math.max(0.05, maxV - minV),
                          Math.max(0.05, maxW - minW)
                        );
                        return { box: b, center: oCenter, size: oSize, axes };
                      }
                    }
                    return { box: b, center, size, axes };
                  };

                  let anchorLocalOffset = null;
                  const setAnchorFromWorldPoint = (worldPt) => {
                    if (!worldPt) return;
                    targetObject.updateMatrixWorld(true);
                    anchorLocalOffset = targetObject.worldToLocal(worldPt.clone());
                  };
                  if (hints.hitPoint) {
                    setAnchorFromWorldPoint(hints.hitPoint);
                  }

                  const getAnchorForMode = (modeName) => {
                    if (modeName === 'scale') {
                      return measureBounds().center;
                    }
                    targetObject.updateMatrixWorld(true);
                    if (anchorLocalOffset) {
                      return anchorLocalOffset.clone().applyMatrix4(targetObject.matrixWorld);
                    }
                    const wp = new THREE.Vector3();
                    targetObject.getWorldPosition(wp);
                    if (targetObject.children?.length > 0) {
                      const b = measureBounds();
                      if (!b.box.isEmpty()) {
                        return new THREE.Vector3(b.center.x, wp.y + Math.min(0.28, b.size.y * 0.45), b.center.z);
                      }
                    }
                    return wp;
                  };

                  const undoStack = [];
                  const captureSnap = () => ({
                    pos: targetObject.position.clone(),
                    quat: targetObject.quaternion.clone(),
                    scale: targetObject.scale.clone()
                  });
                  const applySnap = (s) => {
                    if (!s) return;
                    targetObject.position.copy(s.pos);
                    targetObject.quaternion.copy(s.quat);
                    targetObject.scale.copy(s.scale);
                    targetObject.updateMatrixWorld(true);
                  };

                  let gravityEnabled = Boolean(hints.gravityAware);
                  let surfaceKind = hints.surfaceKind || 'floor';
                  let dragStartPos = null;
                  let dragStartQuat = null;
                  let dragStartScale = null;
                  let dragStartSnap = null;
                  let dragStartMinY = 0;
                  let dragStartBottomOffset = 0;
                  let dragStartCenterOffsetX = 0;
                  let dragStartCenterOffsetZ = 0;
                  let dragStartCenterOffset = new THREE.Vector3();
                  let dragStartHalfDepth = 0.04;
                  let dragStartAnchor = null;
                  let activeSurfaceLabel = null;
                  let carryingCount = 0;
                  let hudRefs = null;
                  let activePointerId = null;
                  let rmbDown = null;
                  let suppressContextMenuUntil = 0;
                  let isDisposed = false;
                  let lastHoverAt = 0;
                  let ownCursorActive = false;
                  let hoveredChip = null;
                  let lastHudTrackKey = '';
                  let isDraggingHud = false;
                  let latestBoxMetrics = null;
                  let lastBoxBounce = 1.0;
                  let lastBoxOpacity = 0.65;
                  let kchScope = null;

                  const CHIPS_VIS_KEY = 'accudraw_chips_visible_v1';
                  const loadChipsVisible = () => {
                    if (AccuDrawManipulator._savedChipsVisible !== undefined) {
                      return Boolean(AccuDrawManipulator._savedChipsVisible);
                    }
                    try {
                      const raw = localStorage.getItem(CHIPS_VIS_KEY);
                      const v = raw === null ? true : raw !== 'false';
                      AccuDrawManipulator._savedChipsVisible = v;
                      return v;
                    } catch (e) {
                      return true;
                    }
                  };
                  const saveChipsVisible = (val) => {
                    AccuDrawManipulator._savedChipsVisible = Boolean(val);
                    try { localStorage.setItem(CHIPS_VIS_KEY, val ? 'true' : 'false'); } catch (e) {}
                  };
                  let chipsVisible = loadChipsVisible();

                  const tentSnap = (typeof globalThis.TentativeSnap3D !== 'undefined')
                    ? new globalThis.TentativeSnap3D(THREE, scene, { camera, domElement: dom })
                    : null;
                  let placeActive = false;
                  let placeLockedSnap = null;
                  let placeStartSnap = null;
                  let placePlane = null;
                  let placeSpec = null;
                  let dragTentativeSnap = null;

                  const HUD_OFFSET_KEY = 'accudraw_hud_offset_v1';
                  const loadSavedHudOffset = () => {
                    if (AccuDrawManipulator._savedHudOffset) return AccuDrawManipulator._savedHudOffset;
                    try {
                      const raw = localStorage.getItem(HUD_OFFSET_KEY);
                      if (raw) {
                        const parsed = JSON.parse(raw);
                        if (Number.isFinite(parsed?.dx) && Number.isFinite(parsed?.dy)) {
                          AccuDrawManipulator._savedHudOffset = { dx: parsed.dx, dy: parsed.dy };
                          return AccuDrawManipulator._savedHudOffset;
                        }
                      }
                    } catch (e) {}
                    return null;
                  };
                  const saveHudOffset = (offset) => {
                    AccuDrawManipulator._savedHudOffset = offset;
                    try {
                      if (offset) localStorage.setItem(HUD_OFFSET_KEY, JSON.stringify(offset));
                      else localStorage.removeItem(HUD_OFFSET_KEY);
                    } catch (e) {}
                  };

                  const syncChipVisibility = () => {
                    if (!manip?._chipGroup) return;
                    const isMovingNow = Boolean(manip.isDragging?.() || placeActive);
                    manip._chipGroup.visible = Boolean(chipsVisible && !isMovingNow);
                  };

                  const setChipsVisible = (nextVal) => {
                    chipsVisible = Boolean(nextVal);
                    saveChipsVisible(chipsVisible);
                    syncChipVisibility();
                    if (chipsVisible) {
                      manip.refreshWidgetChips?.();
                      manip._layoutWidgetChips?.();
                    }
                    updateHudReadout(chipsVisible ? '🏷️ Compass chips shown beside SmartPlane' : '🏷️ Compass chips hidden (use HUD button to restore)');
                  };

                  const clampWorldWithBounds = (pt) => {
                    const b = hints.bounds;
                    if (!b) return pt;
                    if (b.minX !== undefined) pt.x = Math.max(b.minX, pt.x);
                    if (b.maxX !== undefined) pt.x = Math.min(b.maxX, pt.x);
                    if (b.minY !== undefined) pt.y = Math.max(b.minY, pt.y);
                    if (b.maxY !== undefined) pt.y = Math.min(b.maxY, pt.y);
                    if (b.minZ !== undefined) pt.z = Math.max(b.minZ, pt.z);
                    if (b.maxZ !== undefined) pt.z = Math.min(b.maxZ, pt.z);
                    return pt;
                  };

                  const applyOrientedBoxState = (bounceScale = lastBoxBounce, opacity = lastBoxOpacity) => {
                    if (!manip?._selectionBoxHelper || !latestBoxMetrics) return;
                    const showBox = !latestBoxMetrics.box.isEmpty() && manip.mode !== 'scale';
                    manip._selectionBoxHelper.visible = showBox;
                    if (!showBox) return;
                    if (manip._selectionBoxHelper.userData?.updateBox) {
                      manip._selectionBoxHelper.userData.updateBox(
                        latestBoxMetrics.center,
                        latestBoxMetrics.size,
                        latestBoxMetrics.axes,
                        bounceScale,
                        opacity
                      );
                    } else {
                      manip._selectionBoxHelper.box.copy(latestBoxMetrics.box);
                    }
                  };

                  const syncVisualAnchors = (updateDepth = false) => {
                    if (!manip) return;
                    const m = measureBounds();
                    latestBoxMetrics = m;
                    manip.scaleHandles.setBoxBounds(m.center, m.size);
                    applyOrientedBoxState(lastBoxBounce, lastBoxOpacity);
                    const anchor = getAnchorForMode(manip.mode);
                    manip.planeFlipper.setAnchorPosition(anchor);
                    manip.axisGesture.setAnchorPosition(anchor);
                    manip.dial.setAnchorPosition(anchor);
                    manip._anchorWorld.copy(manip.mode === 'scale' ? m.center : anchor);
                    if (updateDepth) {
                      manip._applyViewDepth(manip._anchorWorld);
                    }
                  };

                  const setPlaneAxisDirect = (axisKey) => {
                    if (!manip || manip.mode !== 'planeFlip') return;
                    const keys = manip.frame.getPlaneKeys();
                    if (!keys.includes(axisKey)) return;
                    manip.planeFlipper.activePlane = axisKey;
                    manip.planeFlipper.isPinned = true;
                    manip.frame.setPreferredPlane(axisKey, camera, manip._anchorWorld);
                    manip.planeFlipper._syncOrientationToFrame();
                    const spec = manip.frame.getPlaneSpec(axisKey);
                    if (placeActive) {
                      placeSpec = spec;
                      placePlane = new THREE.Plane().setFromNormalAndCoplanarPoint(spec.normal, dragStartAnchor);
                    }
                    manip.refreshWidgetChips?.();
                    updateHudReadout(`Plane → ${spec.label}`);
                    hints.onPlaneChanged?.(axisKey, spec);
                  };

                  const toggleFrameModeAction = () => {
                    if (!manip) return;
                    const next = manip.frame.toggleFrameMode();
                    manip.planeFlipper.isPinned = false;
                    syncVisualAnchors(false);
                    if (placeActive) {
                      placeSpec = manip.frame.getPlaneSpec(manip.planeFlipper.activePlane);
                      placePlane = new THREE.Plane().setFromNormalAndCoplanarPoint(placeSpec.normal, dragStartAnchor);
                    }
                    manip.refreshWidgetChips?.();
                    manip.flashOutline?.({ durationSec: 0.95, holdSec: 0.30 });
                    hints.onFrameModeChanged?.(next);
                    updateHudReadout(`Frame: ${next === 'local' ? '📐 Object-Local (Oriented Box)' : '🌍 World (Axis Box)'}`);
                  };

                  const toggleGravityAction = () => {
                    gravityEnabled = !gravityEnabled;
                    if (gravityEnabled && hints.supportSurfaceRegistry) {
                      undoStack.push(captureSnap());
                      const surf = hints.supportSurfaceRegistry.seatObjectOnSurface(targetObject, {
                        surfaceKind,
                        topUp: surfaceKind !== 'wall' && hints.topUpOnSurface,
                        fallbackFloorY: hints.groundY !== null ? hints.groundY : 0.0,
                        THREE
                      });
                      activeSurfaceLabel = surf?.label || (surfaceKind === 'wall' ? 'Wall' : 'Surface');
                      syncVisualAnchors(true);
                      hints.onDragMove?.({});
                      hints.onDragEnd?.({ moved: true });
                    }
                    manip.refreshWidgetChips?.();
                    updateHudReadout(gravityEnabled
                      ? (surfaceKind === 'wall' ? `🧲 Wall Stick ON (${activeSurfaceLabel || 'Seated'})` : `⚖️ Gravity ON (${activeSurfaceLabel || 'Seated'})`)
                      : '☁️ Surface Stick OFF (Free Float)');
                  };

                  const updateHudReadout = (extraText = null) => {
                    if (!hudRefs || !manip) return;
                    const planeSpec = manip.frame.getPlaneSpec(manip.planeFlipper.activePlane);
                    const frameTag = manip.frame.frameMode === 'local' ? 'LOC' : 'WLD';
                    const modeNames = {
                      planeFlip: `SMARTPLANE [${frameTag} • ${planeSpec.label}]`,
                      axisGesture: 'AXIS MOVE',
                      dial: `ROTATE [${frameTag} • ${manip.dial.axisKey.toUpperCase()}]`,
                      scale: `RESIZE [${frameTag}]`
                    };
                    hudRefs.modeBtns.forEach((btn, k) => {
                      btn.style.background = k === manip.mode ? '#0284c7' : '#0f172a';
                      btn.style.color = k === manip.mode ? '#ffffff' : '#94a3b8';
                      btn.style.borderColor = k === manip.mode ? '#38bdf8' : '#334155';
                    });
                    if (hudRefs.placeBtn) {
                      hudRefs.placeBtn.textContent = placeActive ? '✓ Moving' : '📍 Move';
                      hudRefs.placeBtn.style.background = placeActive ? '#00f2fe' : '#0c2238';
                      hudRefs.placeBtn.style.color = placeActive ? '#050811' : '#7dd3fc';
                      hudRefs.placeBtn.style.borderColor = placeActive ? '#00f2fe' : '#38bdf866';
                    }
                    if (hudRefs.chipsBtn) {
                      hudRefs.chipsBtn.textContent = chipsVisible ? '🏷️ Chips: ON' : '🏷️ Chips';
                      hudRefs.chipsBtn.style.background = chipsVisible ? '#1e293b' : '#0f172a';
                      hudRefs.chipsBtn.style.color = chipsVisible ? '#a5f3fc' : '#64748b';
                      hudRefs.chipsBtn.style.borderColor = chipsVisible ? '#38bdf866' : '#334155';
                    }
                    if (hudRefs.frameBtn) {
                      const isLoc = manip.frame.frameMode === 'local';
                      hudRefs.frameBtn.textContent = isLoc ? '📐 Local' : '🌍 World';
                      hudRefs.frameBtn.style.background = isLoc ? '#312e81' : '#0f172a';
                      hudRefs.frameBtn.style.color = isLoc ? '#c7d2fe' : '#93c5fd';
                    }
                    if (hudRefs.gravBtn) {
                      hudRefs.gravBtn.textContent = gravityEnabled
                        ? (surfaceKind === 'wall' ? '🧲 Wall' : '⚖️ Grav')
                        : '☁️ Float';
                      hudRefs.gravBtn.style.background = gravityEnabled ? '#052e16' : '#1e293b';
                      hudRefs.gravBtn.style.color = gravityEnabled ? '#34d399' : '#cbd5e1';
                    }
                    if (hudRefs.flipBtn) {
                      if (manip.mode === 'planeFlip') {
                        hudRefs.flipBtn.style.display = 'inline-block';
                        hudRefs.flipBtn.textContent = `⇄ ${planeSpec.label}`;
                      } else if (manip.mode === 'dial') {
                        hudRefs.flipBtn.style.display = 'inline-block';
                        hudRefs.flipBtn.textContent = `↻ ${manip.dial.axisKey.toUpperCase()}`;
                      } else {
                        hudRefs.flipBtn.style.display = 'none';
                      }
                    }
                    if (hudRefs.resetPosBtn) {
                      hudRefs.resetPosBtn.style.display = loadSavedHudOffset() ? 'inline-block' : 'none';
                    }
                    if (hudRefs.undoBtn) {
                      hudRefs.undoBtn.style.opacity = undoStack.length > 0 ? '1' : '0.45';
                    }
                    if (extraText) {
                      hudRefs.readout.textContent = extraText;
                    } else if (placeActive) {
                      hudRefs.readout.textContent = '📍 MOVING FROM ANCHOR: Click LMB to Place • LMB+RMB = Tentative Snap • Space/T/F = Plane • RMB = Reset';
                    } else {
                      const p = targetObject.position;
                      const s = targetObject.scale;
                      const carryTag = carryingCount > 0 ? ` • Carrying ${carryingCount}` : '';
                      const surfTag = gravityEnabled && activeSurfaceLabel ? ` • On: ${activeSurfaceLabel}` : (hints.supportSurfaceRegistry && !gravityEnabled ? ' • ☁️ Floating' : '');
                      if (manip.mode === 'scale') {
                        hudRefs.readout.textContent = `${modeNames[manip.mode]} • Scale (${s.x.toFixed(2)}, ${s.y.toFixed(2)}, ${s.z.toFixed(2)})${surfTag}`;
                      } else if (manip.mode === 'dial') {
                        const R2D = 180 / Math.PI;
                        const r = targetObject.rotation;
                        hudRefs.readout.textContent = `${modeNames[manip.mode]} • Rot (${Math.round(r.x * R2D)}°, ${Math.round(r.y * R2D)}°, ${Math.round(r.z * R2D)}°)${surfTag}${carryTag}`;
                      } else {
                        hudRefs.readout.textContent = `${modeNames[manip.mode]} • Pos (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})${surfTag}${carryTag} • LMB+RMB: Tentative`;
                      }
                    }
                  };

                  const applyAnchoredWorldMove = (nextAnchorWorld, info = {}) => {
                    const anchorDelta = nextAnchorWorld.clone().sub(dragStartAnchor);
                    let nextWorld = dragStartPos.clone().add(anchorDelta);

                    if (gravityEnabled && hints.supportSurfaceRegistry) {
                      const solved = AccuDrawManipulator._solveSurfaceConstraint(THREE, targetObject, nextWorld, {
                        is3DSnap: Boolean(info.is3DSnap),
                        surfaceKind,
                        planeKey: info.planeKey,
                        dragStartCenterOffset,
                        dragStartCenterOffsetX,
                        dragStartCenterOffsetZ,
                        dragStartBottomOffset,
                        dragStartHalfDepth
                      }, {
                        registry: hints.supportSurfaceRegistry,
                        scene,
                        groundY: hints.groundY
                      });
                      nextWorld = solved.nextWorld;
                      if (!solved.gravityEnabled) {
                        gravityEnabled = false;
                        activeSurfaceLabel = null;
                        manip.refreshWidgetChips?.();
                      } else if (solved.activeSurfaceLabel) {
                        activeSurfaceLabel = solved.activeSurfaceLabel;
                      }
                    }

                    nextWorld = clampWorldWithBounds(nextWorld);
                    if (hints.clampFn) nextWorld = hints.clampFn(nextWorld, info);
                    if (hints.snapFn) nextWorld = hints.snapFn(nextWorld, info);

                    if (carryingCount > 0 && hints.supportSurfaceRegistry) {
                      const carryDelta = nextWorld.clone().sub(dragStartPos);
                      hints.supportSurfaceRegistry.applyCarry(carryDelta, dragStartAnchor, new THREE.Quaternion(), THREE, hints.onCarriedMoved);
                    }

                    if (targetObject.parent && targetObject.parent !== scene) {
                      targetObject.parent.updateMatrixWorld(true);
                      targetObject.position.copy(targetObject.parent.worldToLocal(nextWorld.clone()));
                    } else {
                      targetObject.position.copy(nextWorld);
                    }
                    targetObject.updateMatrixWorld(true);
                    syncVisualAnchors(false);
                  };

                  manip = new AccuDrawManipulator(THREE, {
                    ...hints,
                    scene,
                    camera,
                    domElement: dom,
                    targetObject,
                    onPlaneChanged: (planeKey, spec) => {
                      if (placeActive) {
                        placeSpec = spec;
                        placePlane = new THREE.Plane().setFromNormalAndCoplanarPoint(spec.normal, dragStartAnchor);
                      }
                      manip.refreshWidgetChips?.();
                      updateHudReadout(`Flipped SmartPlane → ${spec.label}`);
                      hints.onPlaneChanged?.(planeKey, spec);
                    },
                    onDragStart: (info) => {
                      targetObject.updateMatrixWorld(true);
                      dragStartSnap = captureSnap();
                      dragStartPos = new THREE.Vector3();
                      dragStartQuat = new THREE.Quaternion();
                      dragStartScale = targetObject.scale.clone();
                      targetObject.getWorldPosition(dragStartPos);
                      targetObject.getWorldQuaternion(dragStartQuat);
                      dragTentativeSnap = null;

                      const mStart = measureBounds();
                      dragStartMinY = hints.groundY !== null ? hints.groundY : mStart.box.min.y;
                      dragStartBottomOffset = mStart.box.isEmpty() ? 0 : (dragStartPos.y - mStart.box.min.y);
                      dragStartCenterOffsetX = mStart.box.isEmpty() ? 0 : (mStart.center.x - dragStartPos.x);
                      dragStartCenterOffsetZ = mStart.box.isEmpty() ? 0 : (mStart.center.z - dragStartPos.z);
                      dragStartCenterOffset = mStart.box.isEmpty() ? new THREE.Vector3() : mStart.center.clone().sub(dragStartPos);
                      dragStartHalfDepth = 0.04;
                      if (surfaceKind === 'wall' && hints.supportSurfaceRegistry && !mStart.box.isEmpty()) {
                        const wCur = hints.supportSurfaceRegistry.findVerticalSurface(mStart.center, { excludeObject: targetObject, maxDistance: 0.6, THREE });
                        if (wCur) {
                          let minP = Infinity;
                          const c = new THREE.Vector3();
                          for (let ix = 0; ix < 2; ix++) for (let iy = 0; iy < 2; iy++) for (let iz = 0; iz < 2; iz++) {
                            c.set(ix ? mStart.box.max.x : mStart.box.min.x, iy ? mStart.box.max.y : mStart.box.min.y, iz ? mStart.box.max.z : mStart.box.min.z);
                            const p = c.dot(wCur.normal);
                            if (p < minP) minP = p;
                          }
                          dragStartHalfDepth = Math.max(0.01, mStart.center.dot(wCur.normal) - minP);
                        }
                      }

                      if (info?.fromBody && info?.hitWorld && manip.mode === 'planeFlip' && manip.planeFlipper.allowTranslate) {
                        setAnchorFromWorldPoint(info.hitWorld);
                        manip._anchorWorld.copy(info.hitWorld);
                      }

                      dragStartAnchor = manip._anchorWorld.clone();

                      carryingCount = 0;
                      if (hints.carrySupportedProps && hints.supportSurfaceRegistry && targetObject.userData?.isSupportSurface) {
                        const carried = hints.supportSurfaceRegistry.beginCarry(targetObject, hints.hierarchyRoot || scene, THREE);
                        carryingCount = carried.length;
                      }

                      if (manip._chipGroup) manip._chipGroup.visible = false;
                      if (controls) controls.enabled = false;
                      hints.onDragStart?.(info);
                    },
                    onDragMove: (info) => {
                      if (manip._chipGroup) manip._chipGroup.visible = false;
                      if (info.worldAxis) {
                        const qRot = new THREE.Quaternion().setFromAxisAngle(info.worldAxis, info.angleRad);
                        const qNext = dragStartQuat.clone().premultiply(qRot).normalize();
                        const relOffset = dragStartPos.clone().sub(dragStartAnchor).applyQuaternion(qRot);
                        let nextWorldPos = dragStartAnchor.clone().add(relOffset);
                        nextWorldPos = clampWorldWithBounds(nextWorldPos);

                        if (targetObject.parent && targetObject.parent !== scene) {
                          targetObject.parent.updateMatrixWorld(true);
                          const pInv = new THREE.Quaternion();
                          targetObject.parent.getWorldQuaternion(pInv).invert();
                          targetObject.quaternion.copy(pInv.multiply(qNext));
                          targetObject.position.copy(targetObject.parent.worldToLocal(nextWorldPos));
                        } else {
                          targetObject.quaternion.copy(qNext);
                          targetObject.position.copy(nextWorldPos);
                        }

                        if (carryingCount > 0 && hints.supportSurfaceRegistry) {
                          hints.supportSurfaceRegistry.applyCarry(new THREE.Vector3(), dragStartAnchor, qRot, THREE, hints.onCarriedMoved);
                        }

                        if (gravityEnabled && hints.supportSurfaceRegistry && surfaceKind !== 'wall' && Math.abs(info.worldAxis.y) < 0.85 && Math.abs(info.angleDeg) > 6) {
                          gravityEnabled = false;
                          hints.supportSurfaceRegistry.hideHighlight?.();
                          manip.refreshWidgetChips?.();
                        } else if (gravityEnabled && hints.supportSurfaceRegistry && surfaceKind !== 'wall') {
                          const surf = hints.supportSurfaceRegistry.findSupportingSurface(
                            nextWorldPos.x + dragStartCenterOffsetX,
                            nextWorldPos.z + dragStartCenterOffsetZ,
                            nextWorldPos.y - dragStartBottomOffset,
                            { excludeObject: targetObject, fallbackFloorY: hints.groundY !== null ? hints.groundY : 0.0, THREE }
                          );
                          if (surf) {
                            activeSurfaceLabel = surf.label;
                            hints.supportSurfaceRegistry.showHighlight?.(scene, surf, THREE);
                            targetObject.updateMatrixWorld(true);
                            const curBox = new THREE.Box3().setFromObject(targetObject);
                            if (isFinite(curBox.min.y)) {
                              targetObject.position.y += surf.topY - curBox.min.y;
                            }
                          }
                        } else if (hints.keepGrounded || hints.groundY !== null) {
                          targetObject.updateMatrixWorld(true);
                          const curBox = new THREE.Box3().setFromObject(targetObject);
                          if (isFinite(curBox.min.y)) {
                            const targetMinY = hints.groundY !== null ? hints.groundY : dragStartMinY;
                            if (curBox.min.y < targetMinY) {
                              targetObject.position.y += targetMinY - curBox.min.y;
                            }
                          }
                        }
                        syncVisualAnchors(false);
                        updateHudReadout(`ROTATE [${String(info.axisKey).toUpperCase()}] • ${info.angleDeg >= 0 ? '+' : ''}${info.angleDeg.toFixed(1)}°${info.snapped ? ` (Snap${info.snapLabel ? ' ' + info.snapLabel : ''})` : ''}`);
                      } else if (info.factor !== undefined) {
                        const clampS = (v) => Math.max(hints.minScale, Math.min(hints.maxScale, v));
                        const sx = dragStartScale.x;
                        const sy = dragStartScale.y;
                        const sz = dragStartScale.z;
                        if (info.scaleMode === 'x') {
                          targetObject.scale.set(clampS(sx * info.factor), sy, sz);
                        } else if (info.scaleMode === 'y') {
                          targetObject.scale.set(sx, clampS(sy * info.factor), sz);
                        } else if (info.scaleMode === 'z') {
                          targetObject.scale.set(sx, sy, clampS(sz * info.factor));
                        } else {
                          targetObject.scale.set(clampS(sx * info.factor), clampS(sy * info.factor), clampS(sz * info.factor));
                        }
                        targetObject.updateMatrixWorld(true);
                        if (gravityEnabled && hints.supportSurfaceRegistry && surfaceKind !== 'wall') {
                          const curBox = new THREE.Box3().setFromObject(targetObject);
                          if (isFinite(curBox.min.y)) {
                            const ctr = curBox.getCenter(new THREE.Vector3());
                            const surf = hints.supportSurfaceRegistry.findSupportingSurface(ctr.x, ctr.z, curBox.min.y, {
                              excludeObject: targetObject,
                              fallbackFloorY: hints.groundY !== null ? hints.groundY : 0.0,
                              THREE
                            });
                            if (surf) {
                              activeSurfaceLabel = surf.label;
                              targetObject.position.y += surf.topY - curBox.min.y;
                            }
                          }
                        } else if (hints.keepGrounded || hints.groundY !== null) {
                          const curBox = new THREE.Box3().setFromObject(targetObject);
                          if (isFinite(curBox.min.y)) {
                            const targetMinY = hints.groundY !== null ? hints.groundY : dragStartMinY;
                            targetObject.position.y += targetMinY - curBox.min.y;
                          }
                        }
                        const m = measureBounds();
                        latestBoxMetrics = m;
                        manip.scaleHandles.setBoxBounds(m.center, m.size);
                        updateHudReadout(`RESIZE [${info.scaleMode.toUpperCase()}] • (${targetObject.scale.x.toFixed(2)}, ${targetObject.scale.y.toFixed(2)}, ${targetObject.scale.z.toFixed(2)})`);
                      } else if (info.worldPos) {
                        let targetAnchor = info.worldPos.clone();
                        let snapType = null;
                        let is3DSnap = Boolean(info.is3DSnap);

                        if (dragTentativeSnap) {
                          targetAnchor.copy(dragTentativeSnap.point);
                          snapType = dragTentativeSnap.type;
                          is3DSnap = true;
                        }

                        applyAnchoredWorldMove(targetAnchor, { ...info, is3DSnap });
                        if (snapType) {
                          updateHudReadout(`⌖ TENTATIVE [${snapType.toUpperCase()}] • (${targetObject.position.x.toFixed(2)}, ${targetObject.position.y.toFixed(2)}, ${targetObject.position.z.toFixed(2)})`);
                        } else if (info.indexedAxis === 'origin') {
                          updateHudReadout('Indexed back to Origin (0, 0)');
                        } else if (info.indexedAxis) {
                          updateHudReadout(`Axis Locked [${info.indexedAxis.toUpperCase()}] • (${targetObject.position.x.toFixed(2)}, ${targetObject.position.y.toFixed(2)}, ${targetObject.position.z.toFixed(2)})`);
                        } else {
                          updateHudReadout();
                        }
                      }
                      targetObject.updateMatrixWorld(true);
                      hints.onDragMove?.(info);
                    },
                    onDragEnd: (info) => {
                      if (controls) controls.enabled = true;
                      tentSnap?.hideReticle();
                      dragTentativeSnap = null;
                      hints.supportSurfaceRegistry?.hideHighlight?.();
                      if (carryingCount > 0) {
                        hints.supportSurfaceRegistry?.endCarry?.(hints.onCarriedMoved);
                        carryingCount = 0;
                      }
                      if (info?.moved && dragStartSnap) {
                        undoStack.push(dragStartSnap);
                        if (undoStack.length > 40) undoStack.shift();
                      }
                      dragStartSnap = null;

                      if (info && !info.moved && info.fromBody && info.hitWorld) {
                        setAnchorFromWorldPoint(info.hitWorld);
                        syncVisualAnchors(true);
                        updateHudReadout('SmartPlane & View Depth anchored to clicked point');
                      } else {
                        syncVisualAnchors(Boolean(info?.moved));
                        updateHudReadout();
                      }
                      syncChipVisibility();
                      manip._layoutWidgetChips?.();
                      hints.onDragEnd?.(info);
                    }
                  });

                  manip.targetObject = targetObject;
                  manip._tentativeSnap = tentSnap;

                  let boxHelper = null;
                  if (typeof globalThis.SelectionOutlineFX !== 'undefined') {
                    boxHelper = globalThis.SelectionOutlineFX.createOrientedBox(THREE, 0x00f2fe);
                    manip._outlineFX = new globalThis.SelectionOutlineFX(THREE, scene);
                  } else {
                    boxHelper = new THREE.Box3Helper(new THREE.Box3(), 0x00f2fe);
                    boxHelper.raycast = () => {};
                    boxHelper.renderOrder = 22;
                    if (boxHelper.material) {
                      boxHelper.material.transparent = true;
                      boxHelper.material.opacity = 0.55;
                      boxHelper.material.depthTest = false;
                    }
                  }
                  manip.group.add(boxHelper);
                  manip._selectionBoxHelper = boxHelper;

                  manip.flashOutline = (flashOpts = {}) => {
                    if (!manip._outlineFX || !hints.flashOutlineOnSelect) return;
                    lastBoxBounce = 1.02;
                    lastBoxOpacity = 0.22;
                    applyOrientedBoxState(lastBoxBounce, lastBoxOpacity);
                    manip._outlineFX.flashObject(targetObject, {
                      durationSec: flashOpts.durationSec !== undefined ? flashOpts.durationSec : 1.25,
                      holdSec: flashOpts.holdSec !== undefined ? flashOpts.holdSec : 0.44
                    });
                  };

                  manip._updateOutlineFx = (dtSec) => {
                    tentSnap?.update(dtSec);
                    if (!manip._outlineFX) return;
                    const st = manip._outlineFX.update(dtSec);
                    if (st.active) {
                      lastBoxBounce = st.boxScale;
                      lastBoxOpacity = st.boxOpacity;
                      applyOrientedBoxState(st.boxScale, st.boxOpacity);
                    } else if (lastBoxBounce !== 1.0 || lastBoxOpacity !== 0.65) {
                      lastBoxBounce = 1.0;
                      lastBoxOpacity = 0.65;
                      applyOrientedBoxState(1.0, 0.65);
                    }
                  };

                  manip._attachedControls = controls;
                  manip._attachedTarget = controls?.target || null;
                  if (controls) {
                    controls._stickyWobblePivot = null;
                  }

                  manip.dial.onAxisChanged = (ax) => {
                    updateHudReadout(`Rotation plane switched to ${ax.toUpperCase()}`);
                  };

                  const beginPlaceMode = () => {
                    if (!hints.allowTranslate) return false;
                    if (manip.isDragging()) manip.endDrag();
                    if (manip.mode !== 'planeFlip') manip.setMode('planeFlip');
                    targetObject.updateMatrixWorld(true);
                    placeActive = true;
                    placeLockedSnap = null;
                    placeStartSnap = captureSnap();
                    dragStartPos = new THREE.Vector3();
                    dragStartQuat = new THREE.Quaternion();
                    dragStartScale = targetObject.scale.clone();
                    targetObject.getWorldPosition(dragStartPos);
                    targetObject.getWorldQuaternion(dragStartQuat);

                    const mStart = measureBounds();
                    dragStartMinY = hints.groundY !== null ? hints.groundY : mStart.box.min.y;
                    dragStartBottomOffset = mStart.box.isEmpty() ? 0 : (dragStartPos.y - mStart.box.min.y);
                    dragStartCenterOffsetX = mStart.box.isEmpty() ? 0 : (mStart.center.x - dragStartPos.x);
                    dragStartCenterOffsetZ = mStart.box.isEmpty() ? 0 : (mStart.center.z - dragStartPos.z);
                    dragStartCenterOffset = mStart.box.isEmpty() ? new THREE.Vector3() : mStart.center.clone().sub(dragStartPos);
                    dragStartHalfDepth = 0.04;

                    dragStartAnchor = manip._anchorWorld.clone();
                    placeSpec = manip.frame.getPlaneSpec(manip.planeFlipper.activePlane);
                    placePlane = new THREE.Plane().setFromNormalAndCoplanarPoint(placeSpec.normal, dragStartAnchor);
                    manip.planeFlipper.isPinned = true;

                    carryingCount = 0;
                    if (hints.carrySupportedProps && hints.supportSurfaceRegistry && targetObject.userData?.isSupportSurface) {
                      const carried = hints.supportSurfaceRegistry.beginCarry(targetObject, hints.hierarchyRoot || scene, THREE);
                      carryingCount = carried.length;
                    }

                    syncChipVisibility();
                    dom.style.cursor = 'crosshair';
                    ownCursorActive = true;
                    manip.refreshWidgetChips?.();
                    updateHudReadout();
                    return true;
                  };

                  const cancelPlaceMode = () => {
                    if (!placeActive) return false;
                    placeActive = false;
                    placeLockedSnap = null;
                    tentSnap?.hideReticle();
                    manip.planeFlipper?._tetherLine && (manip.planeFlipper._tetherLine.visible = false);
                    manip.planeFlipper?._axisGuideLine && (manip.planeFlipper._axisGuideLine.visible = false);
                    manip.planeFlipper?._projGroup && (manip.planeFlipper._projGroup.visible = false);
                    hints.supportSurfaceRegistry?.hideHighlight?.();
                    if (carryingCount > 0) {
                      hints.supportSurfaceRegistry?.endCarry?.(hints.onCarriedMoved);
                      carryingCount = 0;
                    }
                    if (placeStartSnap) applySnap(placeStartSnap);
                    placeStartSnap = null;
                    syncVisualAnchors(true);
                    syncChipVisibility();
                    dom.style.cursor = 'default';
                    ownCursorActive = false;
                    manip.refreshWidgetChips?.();
                    manip._layoutWidgetChips?.();
                    updateHudReadout('Cancelled Move (Reset)');
                    hints.onDragMove?.({});
                    return true;
                  };

                  const commitPlaceMode = () => {
                    if (!placeActive) return false;
                    const movedDist = placeStartSnap ? targetObject.position.distanceTo(placeStartSnap.pos) : 1;
                    if (placeStartSnap && movedDist > 1e-5) {
                      undoStack.push(placeStartSnap);
                      if (undoStack.length > 40) undoStack.shift();
                    }
                    placeActive = false;
                    placeLockedSnap = null;
                    placeStartSnap = null;
                    tentSnap?.hideReticle();
                    manip.planeFlipper?._tetherLine && (manip.planeFlipper._tetherLine.visible = false);
                    manip.planeFlipper?._axisGuideLine && (manip.planeFlipper._axisGuideLine.visible = false);
                    manip.planeFlipper?._projGroup && (manip.planeFlipper._projGroup.visible = false);
                    hints.supportSurfaceRegistry?.hideHighlight?.();
                    if (carryingCount > 0) {
                      hints.supportSurfaceRegistry?.endCarry?.(hints.onCarriedMoved);
                      carryingCount = 0;
                    }
                    syncVisualAnchors(true);
                    syncChipVisibility();
                    dom.style.cursor = 'default';
                    ownCursorActive = false;
                    manip.refreshWidgetChips?.();
                    manip._layoutWidgetChips?.();
                    updateHudReadout('✓ Placed (RMB Reset to release SmartPlane)');
                    hints.onDragEnd?.({ moved: true, placed: true });
                    return true;
                  };

                  manip.beginPlaceMode = beginPlaceMode;
                  manip.cancelPlaceMode = cancelPlaceMode;
                  manip.isPlacing = () => placeActive;

                  manip.handleTentativeChord = (ev) => {
                    if (!tentSnap) return false;
                    const snap = tentSnap.snapAtClientXY(ev.clientX, ev.clientY, {
                      excludeObject: placeActive ? targetObject : null
                    });
                    if (!snap) {
                      tentSnap.hideReticle();
                      updateHudReadout('⌖ Tentative failed: no element under cursor');
                      return false;
                    }

                    if (placeActive) {
                      placeLockedSnap = {
                        point: snap.point.clone(),
                        type: snap.type,
                        clientX: ev.clientX,
                        clientY: ev.clientY
                      };
                      applyAnchoredWorldMove(snap.point, { is3DSnap: true, worldPos: snap.point });
                      manip.planeFlipper?._updateTether(dragStartAnchor, snap.point, placeSpec?.colorHex || 0xfbbf24);
                      tentSnap.showReticle(snap.point, snap.type, { variant: 'target', fadeHoldSec: 0, fadeDurSec: 0 });
                      updateHudReadout(`⌖ TENTATIVE [${snap.type.toUpperCase()}] Locked — LMB: Accept & Place, RMB: Reset`);
                      hints.onDragMove?.({ worldPos: snap.point.clone(), is3DSnap: true });
                      return true;
                    }

                    setAnchorFromWorldPoint(snap.point);
                    syncVisualAnchors(true);
                    tentSnap.showReticle(snap.point, snap.type, { variant: 'anchor', fadeHoldSec: 1.8, fadeDurSec: 0.7 });
                    updateHudReadout(`⌖ Anchored SmartPlane at [${snap.type.toUpperCase()}]`);
                    return true;
                  };

                  manip.handleDragChord = (ev) => {
                    if (!tentSnap || !manip.isDragging() || manip.mode !== 'planeFlip') return false;
                    if (manip.planeFlipper?._drag?.subMode !== 'move') return false;
                    const snap = tentSnap.snapAtClientXY(ev.clientX, ev.clientY, {
                      excludeObject: targetObject
                    });
                    if (!snap) {
                      tentSnap.hideReticle();
                      return false;
                    }

                    dragTentativeSnap = {
                      point: snap.point.clone(),
                      type: snap.type,
                      clientX: ev.clientX,
                      clientY: ev.clientY
                    };
                    applyAnchoredWorldMove(snap.point, { is3DSnap: true, worldPos: snap.point });
                    manip.planeFlipper?._updateTether(dragStartAnchor, snap.point, 0xfbbf24);
                    tentSnap.showReticle(snap.point, snap.type, { variant: 'target', fadeHoldSec: 0, fadeDurSec: 0 });
                    updateHudReadout(`⌖ TENTATIVE [${snap.type.toUpperCase()}] — Release LMB to Place!`);
                    hints.onDragMove?.({ worldPos: snap.point.clone(), is3DSnap: true });
                    return true;
                  };

                  const chipDefs = [];
                  const drawChipCanvas = (canvas, text, bg, border, fg) => {
                    const ctx = canvas.getContext('2d');
                    const w = canvas.width;
                    const h = canvas.height;
                    ctx.clearRect(0, 0, w, h);
                    const r = 14;
                    ctx.beginPath();
                    ctx.moveTo(r, 2);
                    ctx.lineTo(w - r, 2);
                    ctx.quadraticCurveTo(w - 2, 2, w - 2, r);
                    ctx.lineTo(w - 2, h - r);
                    ctx.quadraticCurveTo(w - 2, h - 2, w - r, h - 2);
                    ctx.lineTo(r, h - 2);
                    ctx.quadraticCurveTo(2, h - 2, 2, h - r);
                    ctx.lineTo(2, r);
                    ctx.quadraticCurveTo(2, 2, r, 2);
                    ctx.closePath();
                    ctx.fillStyle = bg;
                    ctx.fill();
                    ctx.lineWidth = 2.5;
                    ctx.strokeStyle = border;
                    ctx.stroke();
                    ctx.fillStyle = fg;
                    ctx.font = 'bold 21px monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(text, w * 0.5, h * 0.52);
                  };

                  if (hints.showWidgetButtons) {
                    const chipGrp = new THREE.Group();
                    chipGrp.name = 'AccuDrawWidgetChips';
                    chipGrp.raycast = () => {};
                    manip.group.add(chipGrp);
                    manip._chipGroup = chipGrp;

                    const makeChip = (id, getStyle, onClick) => {
                      const canvas = document.createElement('canvas');
                      canvas.width = 148;
                      canvas.height = 48;
                      const st = getStyle();
                      drawChipCanvas(canvas, st.text, st.bg, st.border, st.fg);
                      const tex = new THREE.CanvasTexture(canvas);
                      if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
                      const mat = new THREE.SpriteMaterial({
                        map: tex,
                        transparent: true,
                        opacity: 0.94,
                        depthTest: false,
                        depthWrite: false,
                        toneMapped: false
                      });
                      const sp = new THREE.Sprite(mat);
                      sp.renderOrder = 40;
                      sp.userData = {
                        isAccuDrawManipulator: true,
                        isWidgetChip: true,
                        isPickable: false,
                        chipId: id,
                        onClick,
                        refresh: () => {
                          const next = getStyle();
                          sp.visible = next.visible !== false;
                          drawChipCanvas(canvas, next.text, next.bg, next.border, next.fg);
                          tex.needsUpdate = true;
                        }
                      };
                      chipGrp.add(sp);
                      manip._widgetChips.push(sp);
                      chipDefs.push(sp);
                    };

                    if (hints.allowTranslate) {
                      makeChip('place', () => ({
                        text: placeActive ? '✓ MOVING' : '📍 MOVE',
                        bg: placeActive ? 'rgba(0,242,254,0.95)' : 'rgba(12,34,56,0.92)',
                        border: '#00f2fe',
                        fg: placeActive ? '#050811' : '#7dd3fc'
                      }), () => {
                        if (placeActive) cancelPlaceMode();
                        else beginPlaceMode();
                      });
                    }

                    makeChip('frame', () => ({
                      text: manip.frame.frameMode === 'local' ? '📐 LOC' : '🌍 WLD',
                      bg: manip.frame.frameMode === 'local' ? 'rgba(49,46,129,0.94)' : 'rgba(15,23,42,0.92)',
                      border: manip.frame.frameMode === 'local' ? '#818cf8' : '#38bdf8',
                      fg: manip.frame.frameMode === 'local' ? '#e0e7ff' : '#93c5fd'
                    }), toggleFrameModeAction);

                    makeChip('flip', () => ({
                      text: manip.mode === 'dial' ? `↻ ${manip.dial.axisKey.toUpperCase()}` : '⇄ FLIP',
                      bg: 'rgba(5,46,22,0.92)',
                      border: '#10b981',
                      fg: '#6ee7b7',
                      visible: manip.mode === 'planeFlip' || manip.mode === 'dial'
                    }), () => {
                      if (manip.mode === 'planeFlip') manip.planeFlipper.flipNextPlane();
                      else if (manip.mode === 'dial') manip.dial.cycleAxis();
                      manip.refreshWidgetChips?.();
                      updateHudReadout();
                    });

                    if (hints.supportSurfaceRegistry) {
                      makeChip('gravity', () => ({
                        text: gravityEnabled ? (surfaceKind === 'wall' ? '🧲 WALL' : '⚖ GRAV') : '☁ FLT',
                        bg: gravityEnabled ? 'rgba(6,78,59,0.94)' : 'rgba(30,41,59,0.92)',
                        border: gravityEnabled ? '#34d399' : '#64748b',
                        fg: gravityEnabled ? '#a7f3d0' : '#cbd5e1'
                      }), toggleGravityAction);
                    }

                    if (hints.onStepHierarchy) {
                      const hasParent = typeof globalThis.HierarchyGroupKit !== 'undefined' && hints.hierarchyRoot
                        ? Boolean(globalThis.HierarchyGroupKit.stepParent(targetObject, hints.hierarchyRoot))
                        : true;
                      const hasChild = typeof globalThis.HierarchyGroupKit !== 'undefined'
                        ? Boolean(globalThis.HierarchyGroupKit.stepChild(targetObject, hints.lastPickedLeaf))
                        : Boolean(targetObject.children?.length);

                      if (hasParent) {
                        makeChip('parent', () => ({
                          text: '🔼 UP',
                          bg: 'rgba(23,37,84,0.92)',
                          border: '#60a5fa',
                          fg: '#bfdbfe'
                        }), () => hints.onStepHierarchy('up', targetObject));
                      }
                      if (hasChild) {
                        makeChip('child', () => ({
                          text: '🔽 IN',
                          bg: 'rgba(23,37,84,0.92)',
                          border: '#60a5fa',
                          fg: '#bfdbfe'
                        }), () => hints.onStepHierarchy('down', targetObject));
                      }
                    }

                    makeChip('hideChips', () => ({
                      text: '⊟ HIDE',
                      bg: 'rgba(15,23,42,0.90)',
                      border: '#64748b',
                      fg: '#cbd5e1'
                    }), () => setChipsVisible(false));

                    makeChip('close', () => ({
                      text: '✕ OFF',
                      bg: 'rgba(69,10,10,0.92)',
                      border: '#f87171',
                      fg: '#fecaca'
                    }), () => manip.dispose());
                  }

                  manip.refreshWidgetChips = () => {
                    for (const sp of chipDefs) sp.userData?.refresh?.();
                  };

                  const _camRight = new THREE.Vector3();
                  const _camUp = new THREE.Vector3();
                  manip._layoutWidgetChips = () => {
                    if (!manip._chipGroup || chipDefs.length === 0 || !camera) return;
                    const isMovingNow = Boolean(manip.isDragging?.() || placeActive);
                    manip._chipGroup.visible = Boolean(chipsVisible && !isMovingNow);
                    if (!manip._chipGroup.visible) return;

                    const visibleChips = chipDefs.filter((sp) => sp.visible);
                    if (visibleChips.length === 0) return;

                    _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
                    _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

                    const vScale = manip._lockedVisualScale || manip._userVisualScale || 1.0;
                    const ringR = Math.max(hints.discRadius, hints.dialRadius * 0.72) * vScale;
                    const chipH = Math.max(0.032, ringR * 0.34);
                    const chipW = chipH * (148 / 48);
                    const stepY = chipH * 1.18;
                    const startY = ((visibleChips.length - 1) * stepY) * 0.5;
                    const rightDist = ringR * 1.28 + chipW * 0.52;

                    visibleChips.forEach((sp, i) => {
                      const hoverBoost = hoveredChip === sp ? 1.12 : 1.0;
                      sp.scale.set(chipW * hoverBoost, chipH * hoverBoost, 1);
                      sp.position
                        .copy(manip._anchorWorld)
                        .addScaledVector(_camRight, rightDist)
                        .addScaledVector(_camUp, startY - i * stepY);
                    });
                  };

                  syncVisualAnchors(true);
                  manip.lockCameraScale();
                  syncChipVisibility();
                  manip._layoutWidgetChips?.();
                  manip.flashOutline?.();

                  manip.undo = () => {
                    if (placeActive) {
                      return cancelPlaceMode();
                    }
                    if (manip.isDragging()) {
                      manip.dismiss();
                      if (dragStartSnap) applySnap(dragStartSnap);
                      if (controls) controls.enabled = true;
                      tentSnap?.hideReticle();
                      dragTentativeSnap = null;
                      hints.supportSurfaceRegistry?.hideHighlight?.();
                      syncVisualAnchors(true);
                      syncChipVisibility();
                      manip._layoutWidgetChips?.();
                      hints.onDragMove?.({});
                      updateHudReadout('Cancelled drag');
                      return true;
                    }
                    const prev = undoStack.pop();
                    if (!prev) {
                      updateHudReadout('Nothing left to undo on this object');
                      return false;
                    }
                    applySnap(prev);
                    syncVisualAnchors(true);
                    hints.onDragMove?.({});
                    hints.onDragEnd?.({ moved: true, isUndo: true });
                    updateHudReadout(`↶ Undid change (${undoStack.length} left)`);
                    return true;
                  };

                  manip.restoreNormalRotation = () => {
                    const origQ = targetObject.userData?._origRoomTransform?.quaternion;
                    undoStack.push(captureSnap());
                    if (origQ) {
                      targetObject.quaternion.copy(origQ);
                    } else {
                      targetObject.rotation.set(0, 0, 0);
                    }
                    targetObject.updateMatrixWorld(true);
                    if (gravityEnabled && hints.supportSurfaceRegistry) {
                      const surf = hints.supportSurfaceRegistry.seatObjectOnSurface(targetObject, {
                        surfaceKind,
                        topUp: false,
                        fallbackFloorY: hints.groundY !== null ? hints.groundY : 0.0,
                        THREE
                      });
                      if (surf) activeSurfaceLabel = surf.label;
                    } else if (hints.keepGrounded || hints.groundY !== null) {
                      const curBox = new THREE.Box3().setFromObject(targetObject);
                      if (isFinite(curBox.min.y)) {
                        const targetMinY = hints.groundY !== null ? hints.groundY : 0;
                        targetObject.position.y += targetMinY - curBox.min.y;
                        targetObject.updateMatrixWorld(true);
                      }
                    }
                    syncVisualAnchors(true);
                    hints.onDragMove?.({});
                    hints.onDragEnd?.({ moved: true, restoredRotation: true });
                    updateHudReadout('↺ Restored normal rotation');
                  };

                  manip.restoreDefaultTransform = () => {
                    const orig = targetObject.userData?._origRoomTransform;
                    undoStack.push(captureSnap());
                    if (orig) {
                      if (orig.position) targetObject.position.copy(orig.position);
                      if (orig.quaternion) targetObject.quaternion.copy(orig.quaternion);
                      if (orig.scale) targetObject.scale.copy(orig.scale);
                    } else {
                      targetObject.position.set(0, hints.groundY !== null ? hints.groundY : 0, 0);
                      targetObject.rotation.set(0, 0, 0);
                      targetObject.scale.set(1, 1, 1);
                    }
                    targetObject.updateMatrixWorld(true);
                    syncVisualAnchors(true);
                    hints.onDragMove?.({});
                    hints.onDragEnd?.({ moved: true, restoredTransform: true });
                    updateHudReadout('↺ Restored default Pos + Rot + Scale');
                  };

                  manip.refreshBounds = (newHitPoint = null) => {
                    if (newHitPoint) {
                      setAnchorFromWorldPoint(newHitPoint);
                    }
                    syncVisualAnchors(true);
                    manip.lockCameraScale();
                    syncChipVisibility();
                    manip._layoutWidgetChips?.();
                    updateHudReadout();
                  };

                  manip.dropToGround = (yTarget = null) => {
                    targetObject.updateMatrixWorld(true);
                    if (hints.supportSurfaceRegistry && yTarget === null) {
                      undoStack.push(captureSnap());
                      const surf = hints.supportSurfaceRegistry.seatObjectOnSurface(targetObject, {
                        surfaceKind,
                        topUp: surfaceKind !== 'wall' && hints.topUpOnSurface,
                        fallbackFloorY: hints.groundY !== null ? hints.groundY : 0.0,
                        THREE
                      });
                      gravityEnabled = true;
                      activeSurfaceLabel = surf?.label || (surfaceKind === 'wall' ? 'Wall' : 'Surface');
                      manip.refreshWidgetChips?.();
                      syncVisualAnchors(true);
                      hints.onDragMove?.({});
                      hints.onDragEnd?.({ moved: true });
                      updateHudReadout(`Seated on ${activeSurfaceLabel}`);
                      return;
                    }
                    const yG = yTarget !== null ? yTarget : (hints.groundY !== null ? hints.groundY : 0);
                    const b = new THREE.Box3().setFromObject(targetObject);
                    if (isFinite(b.min.y)) {
                      undoStack.push(captureSnap());
                      targetObject.position.y += yG - b.min.y;
                      targetObject.updateMatrixWorld(true);
                      syncVisualAnchors(true);
                      hints.onDragMove?.({});
                      hints.onDragEnd?.({ moved: true });
                      updateHudReadout(`Grounded flush to Y=${yG.toFixed(3)}m`);
                    }
                  };

                  if (hints.showHud && typeof document !== 'undefined') {
                    const existing = document.getElementById('accudraw-manip-hud');
                    if (existing) existing.remove();

                    const hud = document.createElement('div');
                    hud.id = 'accudraw-manip-hud';
                    hud.style.cssText = [
                      'position:fixed',
                      'top:62px',
                      'left:50%',
                      'z-index:99000',
                      'background:rgba(9,13,22,0.92)',
                      'border:1.5px solid #00f2fe',
                      'border-radius:10px',
                      'padding:5px 9px',
                      'display:flex',
                      'flex-direction:column',
                      'gap:4px',
                      'font-family:monospace',
                      'font-size:10.5px',
                      'color:#e2e8f0',
                      'box-shadow:0 10px 28px rgba(0,0,0,0.72), 0 0 16px rgba(0,242,254,0.22)',
                      'backdrop-filter:blur(10px)',
                      'max-width:min(610px, calc(100vw - 24px))',
                      'user-select:none'
                    ].join(';');

                    const topRow = document.createElement('div');
                    topRow.style.cssText = 'display:flex;align-items:center;gap:4px;flex-wrap:wrap;cursor:grab;';
                    topRow.title = 'Drag to move this label clear (offset is remembered)';

                    const gripEl = document.createElement('span');
                    gripEl.textContent = '⠿';
                    gripEl.style.cssText = 'color:#64748b;font-size:12px;margin-right:2px;';
                    topRow.appendChild(gripEl);

                    const titleEl = document.createElement('strong');
                    titleEl.style.cssText = 'color:#00f2fe;margin-right:3px;';
                    titleEl.textContent = hints.hudTitle;
                    topRow.appendChild(titleEl);

                    const modeLabels = {
                      planeFlip: 'SmartPlane',
                      dial: 'Dial',
                      scale: 'Resize',
                      axisGesture: 'Axis'
                    };
                    const modeBtns = new Map();
                    for (const mKey of hints.allowedModes) {
                      if (!modeLabels[mKey]) continue;
                      const b = document.createElement('button');
                      b.textContent = modeLabels[mKey];
                      b.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #334155;cursor:pointer;font-weight:bold;';
                      b.onclick = (ev) => {
                        ev.stopPropagation();
                        if (placeActive) cancelPlaceMode();
                        manip.setMode(mKey);
                        syncVisualAnchors(false);
                        manip.refreshWidgetChips?.();
                        updateHudReadout();
                        hints.onModeChanged?.(mKey);
                      };
                      modeBtns.set(mKey, b);
                      topRow.appendChild(b);
                    }

                    let placeBtn = null;
                    if (hints.allowTranslate) {
                      placeBtn = document.createElement('button');
                      placeBtn.textContent = '📍 Move';
                      placeBtn.title = 'Click-to-Move Mode: move cursor freely, LMB+RMB = Tentative Snap to destination, LMB = Place [P]';
                      placeBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #38bdf866;background:#0c2238;color:#7dd3fc;cursor:pointer;font-weight:bold;';
                      placeBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        if (placeActive) cancelPlaceMode();
                        else beginPlaceMode();
                      };
                      topRow.appendChild(placeBtn);
                    }

                    const frameBtn = document.createElement('button');
                    frameBtn.textContent = '🌍 World';
                    frameBtn.title = 'Switch SmartPlane & bounding box between World axes and Object-Local rotated axes [W]';
                    frameBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#0f172a;color:#93c5fd;cursor:pointer;font-weight:bold;';
                    frameBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      toggleFrameModeAction();
                    };
                    topRow.appendChild(frameBtn);

                    const flipBtn = document.createElement('button');
                    flipBtn.textContent = '⇄ TOP';
                    flipBtn.title = 'Flip SmartPlane / rotation plane [Space]';
                    flipBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #10b98166;background:#052e16;color:#34d399;cursor:pointer;font-weight:bold;';
                    flipBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      if (manip.mode === 'planeFlip') manip.planeFlipper.flipNextPlane();
                      else if (manip.mode === 'dial') manip.dial.cycleAxis();
                      manip.refreshWidgetChips?.();
                      updateHudReadout();
                    };
                    topRow.appendChild(flipBtn);

                    let gravBtn = null;
                    if (hints.supportSurfaceRegistry) {
                      gravBtn = document.createElement('button');
                      gravBtn.textContent = surfaceKind === 'wall' ? '🧲 Wall' : '⚖️ Grav';
                      gravBtn.title = surfaceKind === 'wall'
                        ? 'Toggle Wall Sticking (stay flush on wall vs float freely) [G]'
                        : 'Toggle Soft Gravity (seat on horizontal surface vs float in mid-air) [G]';
                      gravBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #10b98166;background:#052e16;color:#34d399;cursor:pointer;font-weight:bold;';
                      gravBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        toggleGravityAction();
                      };
                      topRow.appendChild(gravBtn);
                    }

                    let chipsBtn = null;
                    if (hints.showWidgetButtons) {
                      chipsBtn = document.createElement('button');
                      chipsBtn.textContent = chipsVisible ? '🏷️ Chips: ON' : '🏷️ Chips';
                      chipsBtn.title = 'Show or hide the 3D quick-action chips beside the static SmartPlane compass';
                      chipsBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #38bdf866;background:#1e293b;color:#a5f3fc;cursor:pointer;font-weight:bold;';
                      chipsBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        setChipsVisible(!chipsVisible);
                      };
                      topRow.appendChild(chipsBtn);
                    }

                    if (hints.onMaterialAction || typeof globalThis.MaterialStudio3D !== 'undefined') {
                      const matBtn = document.createElement('button');
                      matBtn.textContent = '🎨 Mat';
                      matBtn.title = 'Open Material Studio (color, roughness, metalness, chrome/clay presets)';
                      matBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #a855f766;background:#2e1065;color:#e9d5ff;cursor:pointer;font-weight:bold;';
                      matBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        if (hints.onMaterialAction) {
                          hints.onMaterialAction(targetObject);
                        } else {
                          globalThis.MaterialStudio3D?.openDialog({ THREE, scene, camera, renderer: threeCtx.renderer, env: hints.env }, targetObject, {
                            onChanged: () => hints.onDragEnd?.({ moved: false, materialChanged: true })
                          });
                        }
                      };
                      topRow.appendChild(matBtn);
                    }

                    if (hints.onGroupAction) {
                      const grpBtn = document.createElement('button');
                      grpBtn.textContent = targetObject.userData?.isCustomGroup ? '✂️ Dissolve' : '🔗 Group+';
                      grpBtn.title = targetObject.userData?.isCustomGroup
                        ? 'Dissolve custom group into separate objects'
                        : 'Group with another object (or Ctrl/Cmd+Click multi-select)';
                      grpBtn.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #f59e0b66;background:#451a03;color:#fde68a;cursor:pointer;font-weight:bold;';
                      grpBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        hints.onGroupAction(targetObject);
                      };
                      topRow.appendChild(grpBtn);
                    }

                    const undoBtn = document.createElement('button');
                    undoBtn.textContent = '↶';
                    undoBtn.title = 'Undo last change on this object (Ctrl/Cmd+Z)';
                    undoBtn.style.cssText = 'padding:2px 6px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#fde68a;cursor:pointer;';
                    undoBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      manip.undo();
                    };
                    topRow.appendChild(undoBtn);

                    const levelBtn = document.createElement('button');
                    levelBtn.textContent = '↺ Level';
                    levelBtn.title = 'Restore normal upright rotation for this object';
                    levelBtn.style.cssText = 'padding:2px 6px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#a5f3fc;cursor:pointer;';
                    levelBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      manip.restoreNormalRotation();
                    };
                    topRow.appendChild(levelBtn);

                    const resetTransformBtn = document.createElement('button');
                    resetTransformBtn.textContent = '↺ Default';
                    resetTransformBtn.title = 'Restore default position, rotation & scale for this object';
                    resetTransformBtn.style.cssText = 'padding:2px 6px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#67e8f9;cursor:pointer;';
                    resetTransformBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      manip.restoreDefaultTransform();
                    };
                    topRow.appendChild(resetTransformBtn);

                    for (const act of hints.extraActions) {
                      const b = document.createElement('button');
                      b.textContent = act.label || act.id;
                      b.style.cssText = 'padding:2px 7px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#f8fafc;cursor:pointer;';
                      b.onclick = (ev) => {
                        ev.stopPropagation();
                        act.onClick?.(manip, targetObject);
                        syncVisualAnchors(true);
                        manip.refreshWidgetChips?.();
                        updateHudReadout();
                      };
                      topRow.appendChild(b);
                    }

                    const resetPosBtn = document.createElement('button');
                    resetPosBtn.textContent = '⌖';
                    resetPosBtn.title = 'Reset auto label placement (clear remembered offset)';
                    resetPosBtn.style.cssText = 'padding:2px 5px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#94a3b8;cursor:pointer;display:none;';
                    resetPosBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      saveHudOffset(null);
                      lastHudTrackKey = '';
                      manip._layoutAttachedHud?.(true);
                      updateHudReadout();
                    };
                    topRow.appendChild(resetPosBtn);

                    const closeBtn = document.createElement('button');
                    closeBtn.textContent = '✕';
                    closeBtn.title = 'Release / Dismiss SmartPlane [Esc or Right-Click]';
                    closeBtn.style.cssText = 'margin-left:auto;padding:2px 6px;font-size:10px;font-family:monospace;border-radius:5px;border:1px solid #475569;background:#1e293b;color:#f87171;cursor:pointer;';
                    closeBtn.onclick = (ev) => {
                      ev.stopPropagation();
                      manip.dispose();
                    };
                    topRow.appendChild(closeBtn);

                    hud.append(topRow);

                    if (typeof globalThis.HierarchyGroupKit !== 'undefined' && hints.hierarchyRoot) {
                      const { chain } = globalThis.HierarchyGroupKit.getHierarchyChain(targetObject, hints.hierarchyRoot, hints.lastPickedLeaf);
                      if (chain.length > 0) {
                        const crumbRow = document.createElement('div');
                        crumbRow.style.cssText = 'display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:9.5px;color:#94a3b8;border-top:1px solid rgba(255,255,255,0.08);padding-top:3px;';
                        const tag = document.createElement('span');
                        tag.textContent = 'Tree:';
                        tag.style.color = '#64748b';
                        crumbRow.appendChild(tag);

                        const topDown = [...chain].reverse();
                        topDown.forEach((node, idx) => {
                          if (idx > 0) {
                            const sep = document.createElement('span');
                            sep.textContent = '▸';
                            sep.style.color = '#475569';
                            crumbRow.appendChild(sep);
                          }
                          const isCur = node === targetObject;
                          const lbl = node.userData?.roomPropLabel || node.name || (node.isMesh ? 'Mesh' : 'Group');
                          const cBtn = document.createElement('button');
                          cBtn.textContent = lbl.length > 22 ? lbl.slice(0, 20) + '…' : lbl;
                          cBtn.style.cssText = `padding:1px 5px;font-size:9.5px;font-family:monospace;border-radius:4px;cursor:pointer;border:1px solid ${isCur ? '#00f2fe' : '#334155'};background:${isCur ? '#0f2d38' : 'transparent'};color:${isCur ? '#00f2fe' : '#cbd5e1'};font-weight:${isCur ? 'bold' : 'normal'};`;
                          cBtn.onclick = (ev) => {
                            ev.stopPropagation();
                            if (!isCur) {
                              if (hints.onSelectHierarchyNode) hints.onSelectHierarchyNode(node);
                              else if (hints.onStepHierarchy) {
                                const dir = chain.indexOf(node) > chain.indexOf(targetObject) ? 'up' : 'down';
                                hints.onStepHierarchy(dir, targetObject);
                              }
                            }
                          };
                          crumbRow.appendChild(cBtn);
                        });
                        hud.appendChild(crumbRow);
                      }
                    }

                    const readout = document.createElement('div');
                    readout.style.cssText = 'font-size:9.5px;color:#94a3b8;display:flex;justify-content:space-between;gap:8px;';

                    hud.append(readout);
                    document.body.appendChild(hud);
                    hudRefs = { hud, modeBtns, placeBtn, chipsBtn, frameBtn, flipBtn, gravBtn, resetPosBtn, undoBtn, readout };

                    const projectScreenPt = (worldPt) => {
                      const rect = dom.getBoundingClientRect();
                      const p = worldPt.clone().project(camera);
                      if (p.z > 1) return null;
                      return {
                        x: (p.x * 0.5 + 0.5) * rect.width + rect.left,
                        y: (-p.y * 0.5 + 0.5) * rect.height + rect.top
                      };
                    };

                    const getObjectScreenBox = () => {
                      const rect = dom.getBoundingClientRect();
                      const m = measureBounds();
                      const b = m.box;
                      if (b.isEmpty()) return null;
                      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                      const corner = new THREE.Vector3();
                      for (let ix = 0; ix < 2; ix++) {
                        for (let iy = 0; iy < 2; iy++) {
                          for (let iz = 0; iz < 2; iz++) {
                            corner.set(
                              ix ? b.max.x : b.min.x,
                              iy ? b.max.y : b.min.y,
                              iz ? b.max.z : b.min.z
                            ).project(camera);
                            const sx = (corner.x * 0.5 + 0.5) * rect.width + rect.left;
                            const sy = (-corner.y * 0.5 + 0.5) * rect.height + rect.top;
                            if (sx < minX) minX = sx; if (sx > maxX) maxX = sx;
                            if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
                          }
                        }
                      }
                      return { minX, maxX, minY, maxY };
                    };

                    manip._layoutAttachedHud = (force = false) => {
                      if (!hudRefs?.hud || isDraggingHud) return;
                      const anchorScreen = projectScreenPt(manip._anchorWorld);
                      if (!anchorScreen) return;

                      const key = `${Math.round(anchorScreen.x)}_${Math.round(anchorScreen.y)}`;
                      if (!force && key === lastHudTrackKey) return;
                      lastHudTrackKey = key;

                      const hudW = hud.offsetWidth || 340;
                      const hudH = hud.offsetHeight || 56;
                      const vw = window.innerWidth;
                      const vh = window.innerHeight;
                      const clampX = (x) => Math.max(12, Math.min(vw - hudW - 12, x));
                      const clampY = (y) => Math.max(54, Math.min(vh - hudH - 14, y));

                      const saved = loadSavedHudOffset();
                      if (saved) {
                        hud.style.left = `${Math.round(clampX(anchorScreen.x + saved.dx))}px`;
                        hud.style.top = `${Math.round(clampY(anchorScreen.y + saved.dy))}px`;
                        return;
                      }

                      const sb = getObjectScreenBox() || {
                        minX: anchorScreen.x - 45, maxX: anchorScreen.x + 45,
                        minY: anchorScreen.y - 45, maxY: anchorScreen.y + 45
                      };
                      const gap = 18;
                      const cands = [
                        { x: clampX(anchorScreen.x - hudW * 0.5), y: sb.minY - hudH - gap },
                        { x: clampX(anchorScreen.x - hudW * 0.5), y: sb.maxY + gap },
                        { x: sb.maxX + gap, y: clampY(anchorScreen.y - hudH * 0.5) },
                        { x: sb.minX - hudW - gap, y: clampY(anchorScreen.y - hudH * 0.5) }
                      ];

                      const overlapsObj = (cx, cy) => (
                        cx < sb.maxX + 6 && cx + hudW > sb.minX - 6 &&
                        cy < sb.maxY + 6 && cy + hudH > sb.minY - 6
                      );

                      let chosen = null;
                      for (const c of cands) {
                        if (c.x >= 12 && c.x + hudW <= vw - 12 && c.y >= 54 && c.y + hudH <= vh - 14 && !overlapsObj(c.x, c.y)) {
                          chosen = c;
                          break;
                        }
                      }
                      if (!chosen) {
                        chosen = { x: clampX(vw * 0.5 - hudW * 0.5), y: 58 };
                      }
                      hud.style.left = `${Math.round(chosen.x)}px`;
                      hud.style.top = `${Math.round(chosen.y)}px`;
                    };

                    let hudDragStart = null;
                    const onHudDown = (ev) => {
                      if (ev.button !== 0 || ev.target.closest('button')) return;
                      ev.preventDefault();
                      ev.stopPropagation();
                      isDraggingHud = true;
                      topRow.style.cursor = 'grabbing';
                      const r = hud.getBoundingClientRect();
                      hudDragStart = { px: ev.clientX, py: ev.clientY, left: r.left, top: r.top };
                      window.addEventListener('pointermove', onHudMove, true);
                      window.addEventListener('pointerup', onHudUp, true);
                    };
                    const onHudMove = (ev) => {
                      if (!hudDragStart) return;
                      const hudW = hud.offsetWidth || 340;
                      const hudH = hud.offsetHeight || 56;
                      const nx = Math.max(8, Math.min(window.innerWidth - hudW - 8, hudDragStart.left + (ev.clientX - hudDragStart.px)));
                      const ny = Math.max(8, Math.min(window.innerHeight - hudH - 8, hudDragStart.top + (ev.clientY - hudDragStart.py)));
                      hud.style.left = `${Math.round(nx)}px`;
                      hud.style.top = `${Math.round(ny)}px`;
                    };
                    const onHudUp = () => {
                      if (hudDragStart) {
                        const r = hud.getBoundingClientRect();
                        const anchorScreen = projectScreenPt(manip._anchorWorld);
                        if (anchorScreen) {
                          saveHudOffset({ dx: Math.round(r.left - anchorScreen.x), dy: Math.round(r.top - anchorScreen.y) });
                        }
                        hudDragStart = null;
                      }
                      isDraggingHud = false;
                      topRow.style.cursor = 'grab';
                      window.removeEventListener('pointermove', onHudMove, true);
                      window.removeEventListener('pointerup', onHudUp, true);
                      updateHudReadout();
                    };
                    topRow.addEventListener('pointerdown', onHudDown);
                    hudRefs.cleanupDrag = () => {
                      topRow.removeEventListener('pointerdown', onHudDown);
                      window.removeEventListener('pointermove', onHudMove, true);
                      window.removeEventListener('pointerup', onHudUp, true);
                    };

                    updateHudReadout();
                    setTimeout(() => manip._layoutAttachedHud?.(true), 0);
                  }

                  kchScope = AccuDrawManipulator._attachKeyCommandScope(dom, hudRefs?.hud, manip, {
                    canTranslate: () => hints.allowTranslate,
                    isPlacing: () => placeActive,
                    hasRegistry: () => Boolean(hints.supportSurfaceRegistry),
                    isGravityOn: () => gravityEnabled,
                    hasMode: (m) => hints.allowedModes.includes(m),
                    togglePlace: () => {
                      if (placeActive) { cancelPlaceMode(); return 'Move Cancelled'; }
                      beginPlaceMode(); return 'Move Mode ON';
                    },
                    toggleFrame: () => {
                      toggleFrameModeAction();
                      return manip.frame.frameMode === 'local' ? 'Local Coords' : 'World Coords';
                    },
                    setPlane: (ax) => {
                      setPlaneAxisDirect(ax);
                      return 'Plane: ' + ax.toUpperCase();
                    },
                    flipOrCycle: () => {
                      if (manip.mode === 'planeFlip') {
                        const p = manip.planeFlipper.flipNextPlane();
                        manip.refreshWidgetChips?.();
                        updateHudReadout();
                        return 'Plane: ' + p.toUpperCase();
                      }
                      if (manip.mode === 'dial') {
                        const a = manip.dial.cycleAxis();
                        manip.refreshWidgetChips?.();
                        updateHudReadout();
                        return 'Axis: ' + a.toUpperCase();
                      }
                    },
                    toggleGravity: () => {
                      toggleGravityAction();
                      return gravityEnabled ? (surfaceKind === 'wall' ? 'Wall Stick ON' : 'Gravity ON') : 'Free Float';
                    },
                    switchMode: (nextM) => {
                      if (!hints.allowedModes.includes(nextM)) return null;
                      if (placeActive) cancelPlaceMode();
                      manip.setMode(nextM);
                      syncVisualAnchors(false);
                      manip.refreshWidgetChips?.();
                      updateHudReadout();
                      hints.onModeChanged?.(nextM);
                      return nextM === 'planeFlip' ? 'SmartPlane' : (nextM === 'dial' ? 'Dial Rotate' : 'Resize Mode');
                    }
                  });

                  const rc = new THREE.Raycaster();
                  const getNDC = (ev) => {
                    const rect = dom.getBoundingClientRect();
                    return new THREE.Vector2(
                      ((ev.clientX - rect.left) / rect.width) * 2 - 1,
                      -((ev.clientY - rect.top) / rect.height) * 2 + 1
                    );
                  };

                  const isPickableSceneMesh = (o) => {
                    if (!o || !o.isMesh) return false;
                    let cur = o;
                    while (cur) {
                      if (!cur.visible) return false;
                      if (
                        cur.userData?.isAccuDrawManipulator ||
                        cur.userData?.isTentativeReticle ||
                        cur.userData?.isPivotMarker ||
                        cur.userData?.isGlass ||
                        cur.userData?.isInspectorHelper ||
                        cur.userData?.isInspectorOverlay ||
                        cur.userData?.isSupportSurfaceHighlight ||
                        cur.userData?.isCompassPart ||
                        cur.userData?.isDjActivityRing ||
                        cur.userData?.isPickable === false ||
                        cur.name === 'HumanRotationGizmo' ||
                        cur.name === 'WorkshopHumanJointGizmo' ||
                        cur.name === 'WorkshopObjectAxisGizmo' ||
                        cur.name === 'WorkshopTargetIndicators' ||
                        cur.name === 'WorkshopMultiSelectHelpers' ||
                        cur.name === 'AccuDrawManipulatorRoot' ||
                        cur.name === 'TentativeSnapReticle3D'
                      ) {
                        return false;
                      }
                      cur = cur.parent;
                    }
                    return true;
                  };

                  const isDescendantOf = (obj, ancestor) => {
                    let cur = obj;
                    while (cur) {
                      if (cur === ancestor) return true;
                      cur = cur.parent;
                    }
                    return false;
                  };

                  const releasePointer = () => {
                    if (activePointerId !== null) {
                      try {
                        if (dom.hasPointerCapture?.(activePointerId)) {
                          dom.releasePointerCapture(activePointerId);
                        }
                      } catch (_) {}
                      activePointerId = null;
                    }
                  };

                  manip.cancelMicroDrag = () => {
                    releasePointer();
                    manip.dismiss();
                    dragTentativeSnap = null;
                    rmbDown = null;
                    if (controls) controls.enabled = true;
                    syncChipVisibility();
                    dom.style.cursor = 'default';
                    ownCursorActive = false;
                    return true;
                  };

                  const endActiveDrag = () => {
                    releasePointer();
                    if (manip.isDragging()) {
                      manip.endDrag();
                    }
                    tentSnap?.hideReticle();
                    dragTentativeSnap = null;
                    hints.supportSurfaceRegistry?.hideHighlight?.();
                    if (controls) controls.enabled = true;
                    syncChipVisibility();
                    manip._layoutWidgetChips?.();
                    dom.style.cursor = 'default';
                    ownCursorActive = false;
                  };

                  const onDown = (e) => {
                    if (!manip.group.visible) return;
                    if (hudRefs?.hud && hudRefs.hud.contains(e.target)) return;

                    if ((e.buttons & 3) === 3) {
                      if (manip.isDragging() && manip.hasMoved()) {
                        if (manip.handleDragChord(e)) {
                          suppressContextMenuUntil = performance.now() + 550;
                          e.stopImmediatePropagation();
                          e.preventDefault();
                        }
                        return;
                      }
                      if (placeActive) {
                        if (manip.handleTentativeChord(e)) {
                          suppressContextMenuUntil = performance.now() + 550;
                          e.stopImmediatePropagation();
                          e.preventDefault();
                        }
                        return;
                      }
                    }

                    if (e.button === 2) {
                      if (manip.isDragging()) {
                        if (!manip.hasMoved() || !manip.handleDragChord(e)) {
                          suppressContextMenuUntil = performance.now() + 450;
                          manip.undo();
                        } else {
                          suppressContextMenuUntil = performance.now() + 550;
                        }
                        e.stopImmediatePropagation();
                        e.preventDefault();
                        return;
                      }
                      rmbDown = { x: e.clientX, y: e.clientY, at: performance.now() };
                      return;
                    }

                    if (e.button !== 0) return;
                    if (e.altKey || e.ctrlKey || e.metaKey) return;

                    rc.setFromCamera(getNDC(e), camera);

                    const chipHits = rc.intersectObjects(manip.getChipTargets(), false);
                    if (chipHits.length > 0) {
                      const chip = chipHits[0].object;
                      e.stopImmediatePropagation();
                      e.preventDefault();
                      chip.userData?.onClick?.();
                      return;
                    }

                    if (placeActive) {
                      e.stopImmediatePropagation();
                      e.preventDefault();
                      commitPlaceMode();
                      return;
                    }

                    const hits = rc.intersectObjects(manip.getHitTargets(), false);
                    if (hits.length > 0) {
                      const hitObj = hits[0].object;
                      manip.beginDrag(e, hits[0].point, {
                        fromDisc: Boolean(hitObj.userData?.isPlaneDisc),
                        fromRim: Boolean(hitObj.userData?.isPlaneRim),
                        fromArrow: Boolean(hitObj.userData?.isPlaneArrow),
                        hitObject: hitObj
                      });
                      activePointerId = e.pointerId;
                      try { dom.setPointerCapture?.(e.pointerId); } catch (_) {}
                      if (controls) controls.enabled = false;
                      dom.style.cursor = 'grabbing';
                      ownCursorActive = true;
                      e.stopImmediatePropagation();
                      e.preventDefault();
                      return;
                    }

                    if (hints.allowBodyDrag) {
                      const sceneHits = rc.intersectObjects(scene.children, true);
                      const frontHit = sceneHits.find((h) => isPickableSceneMesh(h.object));
                      if (frontHit && isDescendantOf(frontHit.object, targetObject)) {
                        manip.beginDrag(e, frontHit.point, {
                          fromDisc: false,
                          fromRim: false,
                          fromBody: true,
                          hitObject: frontHit.object
                        });
                        activePointerId = e.pointerId;
                        try { dom.setPointerCapture?.(e.pointerId); } catch (_) {}
                        if (controls) controls.enabled = false;
                        dom.style.cursor = 'grabbing';
                        ownCursorActive = true;
                        e.stopImmediatePropagation();
                        e.preventDefault();
                      }
                    }
                  };

                  const onMove = (e) => {
                    if (placeActive) {
                      if (placeLockedSnap) {
                        if (Math.hypot(e.clientX - placeLockedSnap.clientX, e.clientY - placeLockedSnap.clientY) > 36) {
                          placeLockedSnap = null;
                          tentSnap?.hideReticle();
                        } else {
                          return;
                        }
                      }

                      if (placePlane && placeSpec) {
                        rc.setFromCamera(getNDC(e), camera);
                        const hit = new THREE.Vector3();
                        if (rc.ray.intersectPlane(placePlane, hit)) {
                          let delta = hit.clone().sub(dragStartAnchor);
                          let uLen = delta.dot(placeSpec.uAxis);
                          let vLen = delta.dot(placeSpec.vAxis);
                          if (e.ctrlKey) {
                            if (Math.abs(uLen) >= Math.abs(vLen)) vLen = 0;
                            else uLen = 0;
                          }
                          if (e.shiftKey && hints.snapStep > 0) {
                            uLen = Math.round(uLen / hints.snapStep) * hints.snapStep;
                            vLen = Math.round(vLen / hints.snapStep) * hints.snapStep;
                          }
                          const nextPt = dragStartAnchor.clone()
                            .addScaledVector(placeSpec.uAxis, uLen)
                            .addScaledVector(placeSpec.vAxis, vLen);
                          applyAnchoredWorldMove(nextPt, { planeKey: placeSpec.axis, worldPos: nextPt });
                          manip.planeFlipper?._updateTether(dragStartAnchor, nextPt, placeSpec.colorHex);
                          updateHudReadout();
                          hints.onDragMove?.({ worldPos: nextPt.clone(), planeKey: placeSpec.axis });
                        }
                      }
                      return;
                    }

                    if (manip.isDragging()) {
                      if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
                      if (e.buttons !== undefined && (e.buttons & 1) === 0) {
                        endActiveDrag();
                        return;
                      }
                      if (dragTentativeSnap && Math.hypot(e.clientX - dragTentativeSnap.clientX, e.clientY - dragTentativeSnap.clientY) > 36) {
                        dragTentativeSnap = null;
                        tentSnap?.hideReticle();
                      }
                      manip.updateDrag(e);
                      return;
                    }

                    if (!manip.group.visible) return;
                    const now = performance.now();
                    if (now - lastHoverAt < 40) return;
                    lastHoverAt = now;

                    rc.setFromCamera(getNDC(e), camera);
                    const chipHits = rc.intersectObjects(manip.getChipTargets(), false);
                    if (chipHits.length > 0) {
                      hoveredChip = chipHits[0].object;
                      manip.planeFlipper.setHoverZone(null);
                      manip._layoutWidgetChips?.();
                      dom.style.cursor = 'pointer';
                      ownCursorActive = true;
                      return;
                    }
                    if (hoveredChip) {
                      hoveredChip = null;
                      manip._layoutWidgetChips?.();
                    }

                    if (manip.mode === 'planeFlip') {
                      const hits = rc.intersectObjects(manip.getHitTargets(), false);
                      if (hits.length > 0) {
                        const ho = hits[0].object;
                        const zone = ho.userData?.isPlaneArrow ? 'arrow' : (ho.userData?.isPlaneRim ? 'rim' : 'disc');
                        manip.planeFlipper.setHoverZone(zone);
                        dom.style.cursor = zone === 'rim' ? 'grab' : 'move';
                        ownCursorActive = true;
                        return;
                      }
                      manip.planeFlipper.setHoverZone(null);
                    }

                    if (ownCursorActive) {
                      dom.style.cursor = 'default';
                      ownCursorActive = false;
                    }
                  };

                  const onUp = (e) => {
                    if (e.button === 2 && rmbDown) {
                      const dist = Math.hypot(e.clientX - rmbDown.x, e.clientY - rmbDown.y);
                      rmbDown = null;
                      if (dist <= 5) {
                        suppressContextMenuUntil = performance.now() + 450;
                        if (placeActive) {
                          cancelPlaceMode();
                          e.preventDefault();
                          return;
                        }
                        if (controls) {
                          controls._stickyWobblePivot = manip._anchorWorld.clone();
                        }
                        manip.dispose();
                        e.preventDefault();
                        return;
                      }
                    }
                    if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
                    if (manip.isDragging() || activePointerId !== null) {
                      endActiveDrag();
                    }
                  };

                  const onContextMenu = (e) => {
                    if (performance.now() < suppressContextMenuUntil) {
                      e.preventDefault();
                      e.stopPropagation();
                    }
                  };

                  const onLostCapture = () => {
                    if (manip.isDragging() || activePointerId !== null) {
                      endActiveDrag();
                    }
                  };

                  const onBlur = () => {
                    if (manip.isDragging() || activePointerId !== null) {
                      endActiveDrag();
                    }
                  };

                  const onKey = (e) => {
                    if (!manip.group.visible) return;
                    const tag = e.target?.tagName;
                    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;

                    const k = e.key.toLowerCase();
                    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && k === 'z') {
                      e.preventDefault();
                      manip.undo();
                      return;
                    }

                    if (e.key === 'Escape') {
                      if (kchScope?.pendingFirstItem && kchScope.exit?.()) {
                        e.preventDefault();
                        return;
                      }
                      if (placeActive) {
                        cancelPlaceMode();
                      } else if (manip.isDragging()) {
                        manip.undo();
                      } else {
                        manip.dispose();
                      }
                      return;
                    }

                    let nextMode = null;
                    if (k === '1') nextMode = 'planeFlip';
                    else if (k === '2') nextMode = 'dial';
                    else if (k === '3') nextMode = 'scale';

                    if (nextMode && hints.allowedModes.includes(nextMode)) {
                      if (placeActive) cancelPlaceMode();
                      manip.setMode(nextMode);
                      syncVisualAnchors(false);
                      manip.refreshWidgetChips?.();
                      updateHudReadout();
                      hints.onModeChanged?.(nextMode);
                      return;
                    }

                    if (!kchScope) {
                      if (k === 'm' && hints.allowedModes.includes('planeFlip')) {
                        if (placeActive) cancelPlaceMode();
                        manip.setMode('planeFlip');
                        syncVisualAnchors(false); manip.refreshWidgetChips?.(); updateHudReadout();
                      } else if (k === 'r' && hints.allowedModes.includes('dial')) {
                        if (placeActive) cancelPlaceMode();
                        manip.setMode('dial');
                        syncVisualAnchors(false); manip.refreshWidgetChips?.(); updateHudReadout();
                      } else if (k === 'z' && hints.allowedModes.includes('scale')) {
                        if (placeActive) cancelPlaceMode();
                        manip.setMode('scale');
                        syncVisualAnchors(false); manip.refreshWidgetChips?.(); updateHudReadout();
                      } else if (k === 'p' && hints.allowTranslate) {
                        e.preventDefault();
                        if (placeActive) cancelPlaceMode();
                        else beginPlaceMode();
                      } else if (k === 't' && manip.mode === 'planeFlip') {
                        e.preventDefault();
                        setPlaneAxisDirect('y');
                      } else if (k === 'f' && manip.mode === 'planeFlip') {
                        e.preventDefault();
                        setPlaneAxisDirect('z');
                      } else if (k === 's' && manip.mode === 'planeFlip') {
                        e.preventDefault();
                        setPlaneAxisDirect('x');
                      } else if (e.key === ' ') {
                        if (manip.mode === 'planeFlip') {
                          manip.planeFlipper.flipNextPlane();
                          manip.refreshWidgetChips?.();
                          updateHudReadout();
                          e.preventDefault();
                        } else if (manip.mode === 'dial') {
                          manip.dial.cycleAxis();
                          manip.refreshWidgetChips?.();
                          updateHudReadout();
                          e.preventDefault();
                        }
                      } else if (k === 'w') {
                        toggleFrameModeAction();
                      } else if (k === 'g' && hints.supportSurfaceRegistry) {
                        toggleGravityAction();
                      }
                    }
                  };

                  dom.addEventListener('pointerdown', onDown, true);
                  dom.addEventListener('contextmenu', onContextMenu, true);
                  dom.addEventListener('lostpointercapture', onLostCapture);
                  window.addEventListener('pointermove', onMove, true);
                  window.addEventListener('pointerup', onUp, true);
                  window.addEventListener('pointercancel', onUp, true);
                  window.addEventListener('blur', onBlur);
                  window.addEventListener('keydown', onKey);

                  const origDispose = manip.dispose.bind(manip);
                  manip.dispose = () => {
                    if (isDisposed) return;
                    isDisposed = true;
                    if (placeActive) cancelPlaceMode();
                    releasePointer();
                    if (kchScope) {
                      kchScope.destroy();
                      kchScope = null;
                    }
                    if (tentSnap) {
                      tentSnap.dispose();
                    }
                    hints.supportSurfaceRegistry?.hideHighlight?.();
                    if (controls) controls.enabled = true;
                    if (ownCursorActive) dom.style.cursor = 'default';
                    dom.removeEventListener('pointerdown', onDown, true);
                    setTimeout(() => dom.removeEventListener('contextmenu', onContextMenu, true), 480);
                    dom.removeEventListener('lostpointercapture', onLostCapture);
                    window.removeEventListener('pointermove', onMove, true);
                    window.removeEventListener('pointerup', onUp, true);
                    window.removeEventListener('pointercancel', onUp, true);
                    window.removeEventListener('blur', onBlur);
                    window.removeEventListener('keydown', onKey);
                    if (manip._outlineFX) {
                      manip._outlineFX.dispose();
                      manip._outlineFX = null;
                    }
                    if (manip._selectionBoxHelper) {
                      if (manip._selectionBoxHelper.userData?.dispose) {
                        manip._selectionBoxHelper.userData.dispose();
                      } else {
                        manip._selectionBoxHelper.geometry?.dispose?.();
                        manip._selectionBoxHelper.material?.dispose?.();
                      }
                      manip._selectionBoxHelper = null;
                    }
                    hudRefs?.cleanupDrag?.();
                    if (hudRefs?.hud && hudRefs.hud.parentElement) {
                      hudRefs.hud.parentElement.removeChild(hudRefs.hud);
                    }
                    hudRefs = null;
                    origDispose();
                    hints.onDismiss?.();
                  };

                  manip.setAnchorPosition(getAnchorForMode(manip.mode));
                  return manip;
                }
  setMode(mode) {
        const valid = ['planeFlip', 'dial', 'scale', 'axisGesture', 'click'];
        const prevMode = this.mode;
        this.mode = valid.includes(mode) ? mode : 'planeFlip';
        this._activeFreeTool = null;

        if (this.mode === 'dial' && prevMode === 'planeFlip' && this.planeFlipper?.activePlane) {
          this.dial.setAxis(this.planeFlipper.activePlane);
        }

        this.planeFlipper.group.visible = this.mode === 'planeFlip';
        this.axisGesture.group.visible = this.mode === 'axisGesture';
        this.dial.group.visible = this.mode === 'dial';
        if (this.mode === 'dial') {
          this.dial.setRingMode({ multiAxis: this.hints.multiAxisDial, ringHitOnly: false, scaleMult: 1.0 });
        }
        this.scaleHandles.group.visible = this.mode === 'scale';
        if (this._selectionBoxHelper) {
          this._selectionBoxHelper.visible = this.mode !== 'scale';
        }
        return this.mode;
      }
  cycleMode() {
    const pool = this.hints.allowedModes || ['planeFlip', 'axisGesture', 'dial', 'scale'];
    const idx = pool.indexOf(this.mode);
    const next = pool[(idx + 1) % pool.length];
    this.setMode(next);
    this.hints.onModeChanged?.(next);
    return next;
  }

  setVisible(vis) {
    this.group.visible = Boolean(vis);
  }

  setVisualScale(s) {
    this._userVisualScale = Math.max(0.05, Number(s) || 1.0);
    this.planeFlipper.setVisualScale(this._userVisualScale);
    this.axisGesture.setVisualScale(this._userVisualScale);
    this.dial.setVisualScale(this._userVisualScale);
    this.scaleHandles.setVisualScale(this._userVisualScale);
  }

  _applyAdaptiveCameraScale() {
    if (!this.camera || !this.hints.autoScaleWithCamera) return;
    const dist = this.camera.position.distanceTo(this._anchorWorld);
    if (!Number.isFinite(dist) || dist <= 0) return;
    const raw = dist * this.hints.cameraScaleFactor * this._userVisualScale;
    const clamped = Math.max(this.hints.minVisualScale, Math.min(this.hints.maxVisualScale, raw));
    this.planeFlipper.setVisualScale(clamped);
    this.axisGesture.setVisualScale(clamped);
    this.dial.setVisualScale(clamped);
    this.scaleHandles.setVisualScale(clamped);
  }

  setAnchorPosition(worldPos) {
    if (!worldPos) return;
    this._anchorWorld.copy(worldPos);
    this.planeFlipper.setAnchorPosition(worldPos);
    this.axisGesture.setAnchorPosition(worldPos);
    this.dial.setAnchorPosition(worldPos);
    this.scaleHandles.setAnchorPosition(worldPos);
  }

  setReferenceObject(obj) {
    this.frame.setReferenceObject(obj);
  }

  getActiveTool() {
    if (this.mode === 'axisGesture') return this.axisGesture;
    if (this.mode === 'dial') return this.dial;
    if (this.mode === 'scale') return this.scaleHandles;
    if (this.mode === 'planeFlip') return this.planeFlipper;
    return null;
  }

  getHitTargets() {
      if (!this.group.visible) return [];
      const t = this.getActiveTool();
      return t ? t.getHitTargets() : [];
    }

  beginDrag(ev, hitWorld = null, opts = {}) {
      const t = this.getActiveTool();
      return t ? t.beginDrag(ev, hitWorld, opts) : false;
    }

  updateDrag(ev) {
      const t = this.getActiveTool();
      return t ? t.updateDrag(ev) : false;
    }

  endDrag() {
      const t = this.getActiveTool();
      return t ? t.endDrag() : null;
    }
  dismiss() {
    this.planeFlipper.dismiss();
    this.axisGesture.dismiss();
    this.dial.dismiss();
    this.scaleHandles.dismiss();
  }

  isDragging() {
      const t = this.getActiveTool();
      return Boolean(t && t._drag);
    }

  update(dtSec = 0.016) {
        if (!this.group.visible) return;
        if (this.mode === 'planeFlip') this.planeFlipper.update(dtSec);
        else if (this.mode === 'axisGesture') this.axisGesture.update(dtSec);
        else if (this.mode === 'dial') this.dial.update(dtSec);
        else if (this.mode === 'scale') this.scaleHandles.update(dtSec);
        this._updateOutlineFx?.(dtSec);
        this._layoutWidgetChips?.();
        this._layoutAttachedHud?.();
      }
  dispose() {
      this.planeFlipper.dispose();
      this.axisGesture.dispose();
      this.dial.dispose();
      this.scaleHandles.dispose();
      if (Array.isArray(this._widgetChips)) {
        for (const sp of this._widgetChips) {
          try { sp.material?.map?.dispose?.(); } catch (e) {}
          try { sp.material?.dispose?.(); } catch (e) {}
        }
        this._widgetChips = [];
      }
      if (this._chipGroup && this._chipGroup.parent) {
        this._chipGroup.parent.remove(this._chipGroup);
      }
      this._chipGroup = null;
      if (this.group && this.group.parent) {
        this.group.parent.remove(this.group);
      }
    }
  _applyViewDepth(worldPos) {
      if (!this.hints?.autoViewDepth || !worldPos || !this.camera) return null;
      const controls = this._attachedControls || null;
      if (typeof globalThis.ViewDepth3D !== 'undefined' && typeof globalThis.ViewDepth3D.setViewDepth === 'function') {
        return globalThis.ViewDepth3D.setViewDepth(worldPos, {
          camera: this.camera,
          controls,
          target: controls?.target || this._attachedTarget || null
        });
      }
      const target = controls?.target || this._attachedTarget;
      if (!target) return null;
      const cx = this.camera.position.x;
      const cy = this.camera.position.y;
      const cz = this.camera.position.z;
      const dx = target.x - cx;
      const dy = target.y - cy;
      const dz = target.z - cz;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-6) return null;
      const vx = dx / len, vy = dy / len, vz = dz / len;
      let dot = (worldPos.x - cx) * vx + (worldPos.y - cy) * vy + (worldPos.z - cz) * vz;
      if (dot <= 1e-4) return null;
      dot = Math.max(Math.max(0.15, controls?.minDistance || 0.15), dot);
      target.set(cx + vx * dot, cy + vy * dot, cz + vz * dot);
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld(true);
      return [target.x, target.y, target.z];
    }

  lockCameraScale() {
      if (!this.camera || !this.hints.autoScaleWithCamera) return this._userVisualScale;
      const dist = this.camera.position.distanceTo(this._anchorWorld);
      if (!Number.isFinite(dist) || dist <= 0) return this._userVisualScale;
      const raw = dist * this.hints.cameraScaleFactor * this._userVisualScale;
      const clamped = Math.max(this.hints.minVisualScale, Math.min(this.hints.maxVisualScale, raw));
      this._lockedVisualScale = clamped;
      this.planeFlipper.setVisualScale(clamped);
      this.axisGesture.setVisualScale(clamped);
      this.dial.setVisualScale(clamped);
      this.scaleHandles.setVisualScale(clamped);
      return clamped;
    }

  getChipTargets() {
        if (!this.group.visible || !this._chipGroup || !this._chipGroup.visible) return [];
        return this._widgetChips.filter((sp) => sp.visible);
      }
  hasMoved() {
      const t = this.getActiveTool();
      return Boolean(t && t._drag && t._drag.moved);
    }

  cancelMicroDrag() {
      this.dismiss();
      if (this._attachedControls) this._attachedControls.enabled = true;
      if (this.domElement) this.domElement.style.cursor = 'default';
      return true;
    }

  static _solveSurfaceConstraint(THREE, targetObject, nextWorld, state, opts = {}) {
        const registry = opts.registry;
        const scene = opts.scene;
        let gravityEnabled = true;
        let activeSurfaceLabel = null;
        if (!registry) return { nextWorld, gravityEnabled, activeSurfaceLabel };

        if (state.is3DSnap) {
          if (state.surfaceKind === 'wall') {
            const candCtr = nextWorld.clone().add(state.dragStartCenterOffset);
            const wall = registry.findVerticalSurface(candCtr, {
              excludeObject: targetObject,
              maxDistance: 0.45,
              THREE
            });
            if (wall && Math.abs(wall.signedDist) <= 0.14) {
              activeSurfaceLabel = wall.label;
              registry.showHighlight?.(scene, wall, THREE);
            } else {
              gravityEnabled = false;
              registry.hideHighlight?.();
            }
          } else {
            const qx = nextWorld.x + state.dragStartCenterOffsetX;
            const qz = nextWorld.z + state.dragStartCenterOffsetZ;
            const proposedBottomY = nextWorld.y - state.dragStartBottomOffset;
            const surf = registry.findSupportingSurface(qx, qz, proposedBottomY, {
              excludeObject: targetObject,
              stepUpTolerance: 0.08,
              fallbackFloorY: opts.groundY !== null && opts.groundY !== undefined ? opts.groundY : 0.0,
              THREE
            });
            if (surf && Math.abs(proposedBottomY - surf.topY) <= 0.03) {
              activeSurfaceLabel = surf.label;
              registry.showHighlight?.(scene, surf, THREE);
            } else {
              gravityEnabled = false;
              registry.hideHighlight?.();
            }
          }
          return { nextWorld, gravityEnabled, activeSurfaceLabel };
        }

        if (state.surfaceKind === 'wall') {
          const candCtr = nextWorld.clone().add(state.dragStartCenterOffset);
          const wall = registry.findVerticalSurface(candCtr, {
            excludeObject: targetObject,
            maxDistance: 0.55,
            THREE
          });
          if (wall) {
            const distFromFace = candCtr.dot(wall.normal) - state.dragStartHalfDepth - wall.planeOffset;
            if (Math.abs(distFromFace) > 0.22) {
              gravityEnabled = false;
              registry.hideHighlight?.();
            } else {
              nextWorld.addScaledVector(wall.normal, -distFromFace);
              activeSurfaceLabel = wall.label;
              registry.showHighlight?.(scene, wall, THREE);
            }
          }
        } else {
          const qx = nextWorld.x + state.dragStartCenterOffsetX;
          const qz = nextWorld.z + state.dragStartCenterOffsetZ;
          const proposedBottomY = nextWorld.y - state.dragStartBottomOffset;
          const surf = registry.findSupportingSurface(qx, qz, proposedBottomY, {
            excludeObject: targetObject,
            stepUpTolerance: 0.28,
            fallbackFloorY: opts.groundY !== null && opts.groundY !== undefined ? opts.groundY : 0.0,
            THREE
          });
          if (surf) {
            const isVerticalMove = state.planeKey === 'x' || state.planeKey === 'z';
            if (isVerticalMove && proposedBottomY > surf.topY + 0.12) {
              gravityEnabled = false;
              registry.hideHighlight?.();
            } else {
              nextWorld.y = surf.topY + state.dragStartBottomOffset;
              activeSurfaceLabel = surf.label;
              registry.showHighlight?.(scene, surf, THREE);
            }
          }
        }
        return { nextWorld, gravityEnabled, activeSurfaceLabel };
      }

  static _attachKeyCommandScope(dom, hud, manip, actions) {
    if (typeof globalThis.KeyCommandHandler === 'undefined' || typeof globalThis.PopupBox === 'undefined') {
      return null;
    }
    globalThis.KeyCommandHandler.init();
    globalThis.PopupBox.init();
    const scope = globalThis.KeyCommandHandler.createScope('manip_' + Math.random().toString(36).slice(2, 8), {
      container: dom,
      extraContainers: hud ? [hud] : [],
      requireFocusOrHover: true,
      priority: 30
    });

    const applyRgb = (ax, label) => {
      if (typeof actions.setRgbAxis === 'function') return actions.setRgbAxis(ax, label);
      if (manip.mode === 'dial') {
        manip.dial.setAxis(ax);
        manip.refreshWidgetChips?.();
        return `Axis: ${label} (${ax.toUpperCase()})`;
      }
      return actions.setPlane?.(ax);
    };

    scope.addKeyCommand('&place / move', '', 'toggle click-move-click mode', (type) => {
      if (type === 'command') return actions.togglePlace();
      if (type === 'queryactive') return actions.canTranslate();
      if (type === 'querystate') return actions.isPlacing();
    });
    scope.addKeyCommand('&world / local', '', 'toggle world / object-local coordinates', (type) => {
      if (type === 'command') return actions.toggleFrame();
      if (type === 'queryactive') return true;
      if (type === 'querystate') return manip.frame.frameMode === 'local';
    });
    scope.addKeyCommand('&red plane/axis', '', 'align to Red plane/axis (X)', (type) => {
      if (type === 'command') return applyRgb('x', 'Red');
      if (type === 'queryactive') return manip.mode === 'planeFlip' || manip.mode === 'dial';
    });
    scope.addKeyCommand('&green plane/axis', '', 'align to Green plane/axis (Y)', (type) => {
      if (type === 'command') return applyRgb('y', 'Green');
      if (type === 'queryactive') return manip.mode === 'planeFlip' || manip.mode === 'dial';
    });
    scope.addKeyCommand('&blue plane/axis', '', 'align to Blue plane/axis (Z)', (type) => {
      if (type === 'command') return applyRgb('z', 'Blue');
      if (type === 'queryactive') return manip.mode === 'planeFlip' || manip.mode === 'dial';
    });
    scope.addKeyCommand('&top plane', '', 'align SmartPlane to Top (Green)', (type) => {
      if (type === 'command') return applyRgb('y', 'Top');
      if (type === 'queryactive') return manip.mode === 'planeFlip';
    });
    scope.addKeyCommand('&front plane', '', 'align SmartPlane to Front (Blue)', (type) => {
      if (type === 'command') return applyRgb('z', 'Front');
      if (type === 'queryactive') return manip.mode === 'planeFlip';
    });
    scope.addKeyCommand('&side plane', '', 'align SmartPlane to Side (Red)', (type) => {
      if (type === 'command') return applyRgb('x', 'Side');
      if (type === 'queryactive') return manip.mode === 'planeFlip';
    });
    scope.addKeyCommand('SPACE', '', 'flip SmartPlane / cycle dial axis', (type) => {
      if (type === 'command') return actions.flipOrCycle();
      if (type === 'queryactive') return manip.mode === 'planeFlip' || manip.mode === 'dial';
    });
    if (actions.hasRegistry()) {
      scope.addKeyCommand('s&urface stick', '', 'toggle soft surface/wall sticking', (type) => {
        if (type === 'command') return actions.toggleGravity();
        if (type === 'queryactive') return true;
        if (type === 'querystate') return actions.isGravityOn();
      });
    }
    scope.addKeyCommand('s&martplane', '', 'SmartPlane move/rotate mode', (type) => {
      if (type === 'command') return actions.switchMode('planeFlip');
      if (type === 'queryactive') return actions.hasMode('planeFlip');
      if (type === 'querystate') return manip.mode === 'planeFlip';
    });
    scope.addKeyCommand('&dial rotate', '', 'Dial rotation mode', (type) => {
      if (type === 'command') return actions.switchMode('dial');
      if (type === 'queryactive') return actions.hasMode('dial');
      if (type === 'querystate') return manip.mode === 'dial';
    });
    scope.addKeyCommand('re&size', '', 'Scale / Resize mode', (type) => {
      if (type === 'command') return actions.switchMode('scale');
      if (type === 'queryactive') return actions.hasMode('scale');
      if (type === 'querystate') return manip.mode === 'scale';
    });
    scope.addKeyCommand('&1 smartplane', '', '1: SmartPlane mode', (type) => {
      if (type === 'command') return actions.switchMode('planeFlip');
      if (type === 'queryactive') return actions.hasMode('planeFlip');
      if (type === 'querystate') return manip.mode === 'planeFlip';
    });
    scope.addKeyCommand('&2 dial', '', '2: Dial rotation mode', (type) => {
      if (type === 'command') return actions.switchMode('dial');
      if (type === 'queryactive') return actions.hasMode('dial');
      if (type === 'querystate') return manip.mode === 'dial';
    });
    scope.addKeyCommand('&3 resize', '', '3: Scale / Resize mode', (type) => {
      if (type === 'command') return actions.switchMode('scale');
      if (type === 'queryactive') return actions.hasMode('scale');
      if (type === 'querystate') return manip.mode === 'scale';
    });
    scope.addKeyCommand('&object', '&level upright', 'OL: Restore normal upright rotation', (type) => {
      if (type === 'command') { manip.restoreNormalRotation?.(); return 'Leveled'; }
      if (type === 'queryactive') return Boolean(manip.restoreNormalRotation);
    });
    scope.addKeyCommand('&object', '&default transform', 'OD: Restore default Pos+Rot+Scale', (type) => {
      if (type === 'command') { manip.restoreDefaultTransform?.(); return 'Default Transform'; }
      if (type === 'queryactive') return Boolean(manip.restoreDefaultTransform);
    });
    scope.addKeyCommand('&object', '&seat on surface', 'OS: Seat object onto support surface', (type) => {
      if (type === 'command') { manip.dropToGround?.(); return 'Seated'; }
      if (type === 'queryactive') return Boolean(manip.dropToGround);
    });
    scope.addKeyCommand('ESCAPE', '', 'cancel active move/drag or dismiss SmartPlane', (type) => {
      if (type === 'command') {
        if (manip.isPlacing?.()) { manip.cancelPlaceMode?.(); return 'Cancelled Move'; }
        if (manip.isDragging?.()) { manip.undo?.(); return 'Cancelled Drag'; }
        manip.dispose();
        return null;
      }
      if (type === 'queryactive') return Boolean(manip.group?.visible);
    });

    scope.activate();
    return scope;
  }
  static _attachDoubleTapModifiers(dom, state) {
        let lastCtrlUp = 0;
        let lastShiftUp = 0;
        let ctrlDownAt = 0;
        let shiftDownAt = 0;
        let ctrlUsed = false;
        let shiftUsed = false;

        const onDown = (e) => {
          const tag = e.target?.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
          if (e.repeat) return;
          if (e.key === 'Control') {
            ctrlDownAt = performance.now();
            ctrlUsed = false;
          } else if (e.key === 'Shift') {
            shiftDownAt = performance.now();
            shiftUsed = false;
          }
        };

        const onMove = (e) => {
          if (state.isBusy?.()) {
            if (e.ctrlKey) ctrlUsed = true;
            if (e.shiftKey) shiftUsed = true;
          }
        };

        const onUp = (e) => {
          const tag = e.target?.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
          const now = performance.now();
          if (e.key === 'Control') {
            if (!ctrlUsed && ctrlDownAt && (now - ctrlDownAt) < 280) {
              if (lastCtrlUp && (now - lastCtrlUp) < 350) {
                lastCtrlUp = 0;
                state.onDoubleCtrl?.();
              } else {
                lastCtrlUp = now;
              }
            }
            ctrlDownAt = 0;
          } else if (e.key === 'Shift') {
            if (!shiftUsed && shiftDownAt && (now - shiftDownAt) < 280) {
              if (lastShiftUp && (now - lastShiftUp) < 350) {
                lastShiftUp = 0;
                state.onDoubleShift?.();
              } else {
                lastShiftUp = now;
              }
            }
            shiftDownAt = 0;
          }
        };

        window.addEventListener('keydown', onDown);
        window.addEventListener('pointermove', onMove, true);
        window.addEventListener('keyup', onUp);
        return () => {
          window.removeEventListener('keydown', onDown);
          window.removeEventListener('pointermove', onMove, true);
          window.removeEventListener('keyup', onUp);
        };
      }
}

globalThis.AccuDrawManipulator = AccuDrawManipulator;
if (typeof window !== 'undefined') window.AccuDrawManipulator = AccuDrawManipulator;

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    AccuDrawContextHints: globalThis.AccuDrawContextHints,
    RelativeFrame3D: globalThis.RelativeFrame3D,
    TwoBoneIKSolver3D: globalThis.TwoBoneIKSolver3D,
    PlaneFlipper3D: globalThis.PlaneFlipper3D,
    AxisGesture3D: globalThis.AxisGesture3D,
    Dial3D: globalThis.Dial3D,
    ScaleHandles3D: globalThis.ScaleHandles3D,
    AccuDrawManipulator,
  };
}
