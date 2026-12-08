// ============================================================================
// SceneObjectInteractor - Shared 3D Point Manipulation, TentativeSnap3D,
// SmartPlane (AccuDrawManipulator), Classic AccuDraw Move/Rotate/Copy,
// HierarchyGroupKit, Multi-Select, KeyCommandHandler & Context Bar UI
// ============================================================================
class SceneObjectInteractor {

  constructor(opts = {}) {
      this.app = opts.app || null;
      this.rootElement = opts.rootElement || null;
      this.env = opts.env || null;
      this.storageKey = opts.storageKey || 'luno_scene_edits_v1';

      this.getRootGroup = typeof opts.getRootGroup === 'function' ? opts.getRootGroup : () => this.app?.scene;
      this.isBackgroundMesh = typeof opts.isBackgroundMesh === 'function' ? opts.isBackgroundMesh : () => false;
      this.isSkipMesh = typeof opts.isSkipMesh === 'function' ? opts.isSkipMesh : () => false;
      this.getWallPropIds = typeof opts.getWallPropIds === 'function'
        ? opts.getWallPropIds
        : () => ({ zWall: new Set(), xWall: new Set() });

      this.onSelectHit = typeof opts.onSelectHit === 'function' ? opts.onSelectHit : null;
      this.onResolveTentative = typeof opts.onResolveTentative === 'function' ? opts.onResolveTentative : null;
      this.onSelectionClearedOrChanged = typeof opts.onSelectionClearedOrChanged === 'function' ? opts.onSelectionClearedOrChanged : null;
      this.onFlyTo = typeof opts.onFlyTo === 'function' ? opts.onFlyTo : null;
      this.onObjectTransformChanged = typeof opts.onObjectTransformChanged === 'function' ? opts.onObjectTransformChanged : null;
      this.onRestoreDefaultsExtra = typeof opts.onRestoreDefaultsExtra === 'function' ? opts.onRestoreDefaultsExtra : null;
      this.onRegisterKeyCommands = typeof opts.onRegisterKeyCommands === 'function' ? opts.onRegisterKeyCommands : null;
      this.onBringMidi = typeof opts.onBringMidi === 'function' ? opts.onBringMidi : null;
      this.onOpenMoveMidi = typeof opts.onOpenMoveMidi === 'function' ? opts.onOpenMoveMidi : null;
      this.onFeedback = typeof opts.onFeedback === 'function' ? opts.onFeedback : null;
      this.getCadPaused = typeof opts.getCadPaused === 'function' ? opts.getCadPaused : () => false;
      this.setCadToolState = typeof opts.setCadToolState === 'function' ? opts.setCadToolState : null;
      this.ensureAccuDrawLoadedFn = typeof opts.ensureAccuDrawLoaded === 'function' ? opts.ensureAccuDrawLoaded : null;
      this.selectCadToolFn = typeof opts.selectCadTool === 'function' ? opts.selectCadTool : null;

      this.selectedObject = null;
      this.lastPickedLeaf = null;
      this.pendingGroupSource = null;
      this.multiSelection = [];
      this.ungroupedGroups = new Set();
      this.preferredFrameMode = 'world';
      this.preferredManipMode = 'planeFlip';

      this.activeManipulator = null;
      this.tentativeSnap = null;
      this.pendingTentative = null;
      this.transientOutlineFX = null;
      this.multiSelectGroup = null;
      this.pivotMarkerObj = null;
      this.pivotMarkerTimer = 0;
      this.pivotAnim = null;
      this.pivotArmed = false;
      this.flyInspectArmed = false;

      this.accuDrawSlice = null;
      this.accuDrawMoveCmd = null;
      this.accuDrawActiveTool = 'orbit';
      this.accuDrawReturnToOrbitOnCommit = false;
      this.keyScope = null;
      this.roomEdits = [];

      this._cleanupFns = [];
      this._suppressNextClickUntil = 0;
      this._ctxBarEl = null;
      this._accuMiniBarEl = null;
      this._toastEl = null;
      this._toastTimer = null;
      this._quickNavRefs = opts.quickNavRefs || null;
      this._depthBtnEl = opts.depthBtnEl || null;
      this._flyBtnEl = opts.flyBtnEl || null;
    }
  _makeEl(tag, attrs = {}, children = []) {
    if (typeof globalThis.makeElement === 'function') {
      return globalThis.makeElement(tag, attrs, children);
    }
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    }
    const arr = Array.isArray(children) ? children : [children];
    for (const c of arr) {
      if (typeof c === 'string') el.appendChild(document.createTextNode(c));
      else if (c instanceof Node) el.appendChild(c);
    }
    return el;
  }

  _hasAncestor(obj, ancestor) {
    let cur = obj;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  _isVisible(obj) {
    if (typeof CameraViewTools !== 'undefined') return CameraViewTools.isAncestryVisible(obj);
    let cur = obj;
    while (cur) {
      if (cur.visible === false) return false;
      cur = cur.parent;
    }
    return true;
  }

  _isGizmoOrOverlay(o) {
    if (!o || !o.isMesh || !this._isVisible(o)) return true;
    if (
      o.userData?.isPivotMarker ||
      o.userData?.isGlass ||
      o.userData?.isDjActivityRing ||
      o.userData?.isInspectorHelper ||
      o.userData?.isInspectorOverlay ||
      o.userData?.isSupportSurfaceHighlight ||
      o.userData?.isTentativeReticle ||
      o.userData?.isCompassPart ||
      o.userData?.isAccuDrawManipulator ||
      this.isSkipMesh(o)
    ) {
      return true;
    }
    let p = o;
    while (p) {
      if (
        p.name === 'HumanRotationGizmo' ||
        p.name === 'WorkshopHumanJointGizmo' ||
        p.name === 'WorkshopObjectAxisGizmo' ||
        p.name === 'WorkshopTargetIndicators' ||
        p.name === 'WorkshopMultiSelectHelpers' ||
        p.name === 'AccuDrawManipulatorRoot' ||
        p.name === 'TentativeSnapReticle3D'
      ) {
        return true;
      }
      p = p.parent;
    }
    return false;
  }

  pickFrontmostHit(clientX, clientY) {
    const THREE = this.app?.THREE;
    const dom = this.app?.renderer?.domElement;
    const camera = this.app?.camera;
    const scene = this.app?.scene;
    if (!THREE || !dom || !camera || !scene) return null;

    const rect = dom.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, camera);
    const hits = rc.intersectObjects(scene.children, true);
    for (const h of hits) {
      if (!this._isGizmoOrOverlay(h.object)) return h;
    }
    return null;
  }

  attach() {
        const THREE = this.app?.THREE;
        const dom = this.app?.renderer?.domElement;
        if (!THREE || !dom) return;

        if (typeof globalThis.ViewDepth3D !== 'undefined' && this.app.camera && this.app.controls) {
          this._cleanupFns.push(globalThis.ViewDepth3D.attachCursorZoom(dom, {
            THREE, camera: this.app.camera, controls: this.app.controls, domElement: dom,
            canZoom: () => !this.getCadPaused()
          }));
        }

        let pendingAcceptDown = null;
        let pendingResetDown = null;
        let cadRmbDown = null;
        let suppressTentContextUntil = 0;

        if (typeof globalThis.TentativeSnap3D !== 'undefined') {
          this.tentativeSnap = new globalThis.TentativeSnap3D(THREE, this.app.scene, {
            camera: this.app.camera, domElement: dom
          });

          const cleanupChord = globalThis.TentativeSnap3D.attachChordHandler(dom, {
            camera: this.app.camera,
            controls: this.app.controls,
            isManipDragging: () => Boolean(this.activeManipulator?.isDragging?.()),
            hasManipMoved: () => Boolean(this.activeManipulator?.hasMoved?.()),
            cancelManipMicroDrag: () => { this.activeManipulator?.cancelMicroDrag?.(); },
            onDragChord: (ev) => {
              pendingAcceptDown = null; pendingResetDown = null;
              return this.activeManipulator?.handleDragChord ? this.activeManipulator.handleDragChord(ev) : false;
            },
            onChord: (ev) => {
              pendingAcceptDown = null; pendingResetDown = null; cadRmbDown = null;
              dom._lunoSuppressMouseUntil = performance.now() + 320;
              if (this.getCadPaused() && this.accuDrawActiveTool === 'moveObj' && this.accuDrawMoveCmd?.isMidAction?.()) {
                const destSnap = this.tentativeSnap.snapAtClientXY(ev.clientX, ev.clientY, { excludeObject: this.selectedObject || null });
                if (!destSnap) {
                  this.tentativeSnap.hideReticle();
                  this.showToast('⌖ Tentative failed: no destination geometry under cursor', { tone: 'warn' });
                  return false;
                }
                this.accuDrawMoveCmd.lockTentativeTarget(destSnap.point, ev.clientX, ev.clientY);
                this.tentativeSnap.showReticle(destSnap.point, destSnap.type, { variant: 'target', fadeHoldSec: 0, fadeDurSec: 0 });
                this.showToast(`⌖ TARGET [${destSnap.type.toUpperCase()}] Locked  •  LMB: Place  •  RMB: Reset`, { tone: 'tentative', sticky: true });
                return true;
              }
              if (this.getCadPaused()) return false;
              const curManip = this.activeManipulator;
              if (curManip?.isPlacing?.() && typeof curManip.handleTentativeChord === 'function') {
                return curManip.handleTentativeChord(ev);
              }
              this.ensureAccuDrawObjectTools().catch(() => {});

              const snap = this.tentativeSnap.snapAtClientXY(ev.clientX, ev.clientY);
              if (!snap) {
                this.pendingTentative = null;
                this.tentativeSnap.hideReticle();
                this.showToast('⌖ Tentative failed: nothing under cursor to snap to', { tone: 'warn' });
                return false;
              }

              const hitObj = snap.mesh;
              if (this.isBackgroundMesh(hitObj)) {
                this.pendingTentative = { snap, isArch: true, hitObj };
                this.tentativeSnap.showReticle(snap.point, snap.type, { variant: 'anchor', fadeHoldSec: 0, fadeDurSec: 0 });
                globalThis.ViewDepth3D?.setViewDepth?.(snap.point, { camera: this.app.camera, controls: this.app.controls });
                this.showToast(`⌖ [${snap.type.toUpperCase()}] Background  •  LMB: Confirm View Depth  •  RMB: Reset`, { tone: 'tentative', sticky: true });
                return true;
              }

              const resolved = this.resolveTarget(hitObj);
              const capTent = globalThis.ScenePropKit?.getCapabilities?.(resolved)?.onResolveTentative?.(hitObj, snap, this);
              const customTent = capTent || (this.onResolveTentative ? this.onResolveTentative(hitObj, snap) : null);
              if (customTent && customTent.target) {
                this.pendingTentative = { snap, ...customTent, hitObj };
                this.highlightPickedObject(customTent.highlightObj || customTent.target);
                this.tentativeSnap.showReticle(snap.point, snap.type, { variant: 'anchor', fadeHoldSec: 0, fadeDurSec: 0 });
                const lbl = customTent.label || customTent.target.userData?.roomPropLabel || customTent.target.name || 'Target';
                this.showToast(`⌖ [${snap.type.toUpperCase()}] ${lbl}  •  LMB: Accept & Start AccuDraw  •  RMB: Reset`, { tone: 'tentative', sticky: true });
                return true;
              }

              if (!resolved) { this.pendingTentative = null; this.tentativeSnap.hideReticle(); return false; }
              this.pendingTentative = { snap, target: resolved, hitObj };
              this.highlightPickedObject(hitObj);
              this.tentativeSnap.showReticle(snap.point, snap.type, { variant: 'anchor', fadeHoldSec: 0, fadeDurSec: 0 });
              const lbl = resolved.userData?.roomPropLabel || resolved.name || 'Object';
              this.showToast(`⌖ [${snap.type.toUpperCase()}] ${lbl}  •  LMB: Accept & Start AccuDraw  •  RMB: Reset`, { tone: 'tentative', sticky: true });
              return true;
            }
          });

          const onPendingDown = (e) => {
            if (e.target?.closest?.('#accudraw-manip-hud, .uw-dialog, button, input, select, textarea')) return;
            if ((e.buttons & 3) === 3) return;
            if (this.getCadPaused() && this.accuDrawActiveTool === 'moveObj' && e.button === 2) {
              cadRmbDown = { x: e.clientX, y: e.clientY };
              dom._lunoSuppressMouseUntil = performance.now() + 320;
              return;
            }
            if (!this.pendingTentative) return;
            if (e.button === 0) {
              pendingAcceptDown = { x: e.clientX, y: e.clientY };
              dom._lunoSuppressMouseUntil = performance.now() + 320;
              e.stopImmediatePropagation(); e.preventDefault();
            } else if (e.button === 2) {
              pendingResetDown = { x: e.clientX, y: e.clientY };
              dom._lunoSuppressMouseUntil = performance.now() + 320;
              e.stopImmediatePropagation(); e.preventDefault();
            }
          };

          const onPendingUp = (e) => {
            if (e.button === 2 && cadRmbDown) {
              const d = Math.hypot(e.clientX - cadRmbDown.x, e.clientY - cadRmbDown.y);
              cadRmbDown = null;
              if (d <= 6 && this.getCadPaused() && this.accuDrawActiveTool === 'moveObj') {
                suppressTentContextUntil = performance.now() + 550;
                dom._lunoSuppressMouseUntil = performance.now() + 320;
                this._suppressNextClickUntil = performance.now() + 280;
                this.accuDrawMoveCmd?.reset?.();
                this.activateAccuDrawObjectTool('orbit');
                e.stopImmediatePropagation(); e.preventDefault();
                this.showToast('↺ Reset: Cancelled AccuDraw move', { tone: 'warn', durationMs: 1800 });
                return;
              }
            }
            if (e.button === 0 && pendingAcceptDown) {
              const down = pendingAcceptDown; pendingAcceptDown = null;
              if (!this.pendingTentative) return;
              const pt = this.pendingTentative; this.pendingTentative = null;
              this.tentativeSnap?.hideReticle();
              dom._lunoSuppressMouseUntil = performance.now() + 320;
              this._suppressNextClickUntil = performance.now() + 280;
              e.stopImmediatePropagation(); e.preventDefault();
              if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 16) return;
              if (pt.isArch) {
                globalThis.ViewDepth3D?.setViewDepth?.(pt.snap.point, { camera: this.app.camera, controls: this.app.controls });
                this.showToast(`⌖ View Depth set (${pt.snap.point.x.toFixed(2)}, ${pt.snap.point.y.toFixed(2)}, ${pt.snap.point.z.toFixed(2)})`, { tone: 'success' });
                return;
              }
              pt.onAccept?.();
              this.startAccuDrawMoveFromPoint(pt.target, pt.snap.point);
              return;
            }
            if (e.button === 2 && pendingResetDown) {
              pendingResetDown = null;
              suppressTentContextUntil = performance.now() + 550;
              dom._lunoSuppressMouseUntil = performance.now() + 320;
              this.pendingTentative = null;
              this.tentativeSnap?.hideReticle();
              e.stopImmediatePropagation(); e.preventDefault();
              this.showToast('↺ Reset: Tentative point cleared', { tone: 'warn', durationMs: 1600 });
            }
          };

          const onPendingCtx = (e) => {
            if (performance.now() < suppressTentContextUntil) { e.preventDefault(); e.stopPropagation(); }
          };
          dom.addEventListener('pointerdown', onPendingDown, true);
          dom.addEventListener('contextmenu', onPendingCtx, true);
          window.addEventListener('pointerup', onPendingUp, true);
          this._cleanupFns.push(() => {
            dom.removeEventListener('pointerdown', onPendingDown, true);
            dom.removeEventListener('contextmenu', onPendingCtx, true);
            window.removeEventListener('pointerup', onPendingUp, true);
            cleanupChord();
            this.tentativeSnap?.dispose?.();
            this.tentativeSnap = null;
            this.pendingTentative = null;
          });
        }

        let downPos = null;
        const onPointerDown = (e) => {
          if (e.button !== 0 || (e.buttons & 3) === 3 || this.pendingTentative) return;
          if (performance.now() < this._suppressNextClickUntil || this.getCadPaused()) return;
          let controlSnap = null;
          const preHit = this.pickFrontmostHit(e.clientX, e.clientY);
          if (preHit && !this.isBackgroundMesh(preHit.object)) {
            const res = this.resolveTarget(preHit.object);
            const caps = globalThis.ScenePropKit?.getCapabilities?.(res);
            if (caps?.captureControlState) controlSnap = { target: res, state: caps.captureControlState() };
          }
          downPos = { x: e.clientX, y: e.clientY, controlSnap };
        };

        const onDblClick = (e) => {
          if (!this.app?.camera || this.getCadPaused() || e.defaultPrevented || e._lunoControlHandled) return;
          const frontHit = this.pickFrontmostHit(e.clientX, e.clientY);
          if (!frontHit || this.isBackgroundMesh(frontHit.object)) return;
          const resolved = this.resolveTarget(frontHit.object);
          if (globalThis.ScenePropKit?.isInteractiveControlMesh?.(frontHit.object, resolved)) return;
          this.selectedObject = resolved;
          this.highlightPickedObject(frontHit.object);
          const caps = globalThis.ScenePropKit?.getCapabilities?.(resolved);
          if (caps?.onZoom) caps.onZoom(this);
          else this.onFlyTo?.(resolved || frontHit.object, caps?.cameraHint ? { cameraHint: caps.cameraHint } : undefined);
        };

        const completeSelection = (frontHit, e, resolved) => {
          const hitObj = frontHit.object;
          const hitPt = frontHit.point ? frontHit.point.clone() : null;
          const caps = globalThis.ScenePropKit?.getCapabilities?.(resolved);

          if (e.ctrlKey || e.metaKey) {
            this.highlightPickedObject(hitObj);
            this.toggleMultiSelect(resolved);
            this.attachManipulator(resolved, { hitPoint: hitPt });
            this.showContextBar({
              title: resolved?.userData?.roomPropLabel || resolved?.name || 'Object',
              onZoom: () => this.onFlyTo?.(resolved),
              onCenter: () => this.pickPivotFromClientXY(e.clientX, e.clientY),
              midiLabel: this.onOpenMoveMidi ? '🎛️ Move 3D' : null,
              onMidi: this.onOpenMoveMidi ? () => this.onOpenMoveMidi(resolved, caps) : null
            });
            return;
          }

          if (this.pendingGroupSource) {
            const src = this.pendingGroupSource;
            this.pendingGroupSource = null;
            const grouped = this.groupTwoObjects(src, resolved);
            if (grouped) {
              this.attachManipulator(grouped, { hitPoint: hitPt });
              this.onOpenMoveMidi?.(grouped);
              this.showContextBar({
                title: `📦 ${grouped.userData.roomPropLabel}`,
                onZoom: () => this.onFlyTo?.(grouped),
                onCenter: () => this.pickPivotFromClientXY(e.clientX, e.clientY),
                midiLabel: this.onOpenMoveMidi ? '🎛️ Move Group' : null,
                onMidi: this.onOpenMoveMidi ? () => this.onOpenMoveMidi(grouped) : null
              });
              return;
            }
          }

          if (this.onSelectHit && this.onSelectHit(frontHit, e, this) === true) return;
          if (caps?.onSelect && caps.onSelect(frontHit, e, this, resolved) === true) return;

          this.selectedObject = resolved;
          this.highlightPickedObject(hitObj);
          this.attachManipulator(resolved, { hitPoint: hitPt });
          this.onOpenMoveMidi?.(resolved, caps);
          const lbl = resolved?.userData?.roomPropLabel || resolved?.name || 'Object';
          this.showContextBar({
            title: caps?.contextTitle || `📦 ${lbl}`,
            zoomLabel: caps?.zoomLabel,
            onZoom: () => (caps?.onZoom ? caps.onZoom(this) : this.onFlyTo?.(resolved || hitObj, caps?.cameraHint ? { cameraHint: caps.cameraHint } : undefined)),
            onCenter: () => this.pickPivotFromClientXY(e.clientX, e.clientY),
            midiLabel: this.onOpenMoveMidi ? (caps?.midiLabel || '🎛️ Move 3D') : null,
            onMidi: this.onOpenMoveMidi ? () => this.onOpenMoveMidi(resolved, caps) : null,
            extras: typeof caps?.contextActions === 'function' ? caps.contextActions(this, resolved) : caps?.contextActions
          });
        };

        const onPointerUp = (e) => {
          if (e.button !== 0 || !downPos) return;
          const dx = e.clientX - downPos.x;
          const dy = e.clientY - downPos.y;
          const snap = downPos.controlSnap;
          downPos = null;
          if (performance.now() < this._suppressNextClickUntil || e.defaultPrevented || e._lunoControlHandled) return;
          if (dx * dx + dy * dy > 36 || this.getCadPaused()) return;

          const frontHit = this.pickFrontmostHit(e.clientX, e.clientY);
          if (this.flyInspectArmed) {
            if (frontHit) { this.highlightPickedObject(frontHit.object); this.onFlyTo?.(frontHit.object); }
            this.armFlyInspect(false);
            return;
          }
          if (this.pivotArmed || e.altKey) { this.pickPivotFromClientXY(e.clientX, e.clientY); return; }
          if (!frontHit || this.isBackgroundMesh(frontHit.object)) {
            this.pendingGroupSource = null; this.selectedObject = null;
            this.clearMultiSelection(); this.detachManipulator(); this.hideContextBar();
            return;
          }

          const resolved = this.resolveTarget(frontHit.object);
          if (globalThis.ScenePropKit?.isInteractiveControlMesh?.(frontHit.object, resolved)) return;

          const caps = globalThis.ScenePropKit?.getCapabilities?.(resolved);
          if (caps?.isControlHit?.(frontHit)) {
            if (frontHit.object.userData) frontHit.object.userData.isInteractiveControl = true;
            return;
          }

          if (snap && snap.target === resolved && typeof caps?.didControlConsumeClick === 'function') {
            setTimeout(() => {
              if (e.defaultPrevented || e._lunoControlHandled || caps.didControlConsumeClick(snap.state)) {
                if (frontHit.object.userData) frontHit.object.userData.isInteractiveControl = true;
                return;
              }
              completeSelection(frontHit, e, resolved);
            }, 0);
            return;
          }

          completeSelection(frontHit, e, resolved);
        };

        const onKeyDown = (e) => {
          if (e.key === 'Escape') {
            if (this.pendingTentative) {
              this.pendingTentative = null; this.tentativeSnap?.hideReticle();
              this.showToast('↺ Cancelled Tentative Point', { tone: 'warn', durationMs: 1400 });
            }
            this.pendingGroupSource = null; this.clearMultiSelection();
            if (!this.activeManipulator?.isDragging?.() && !this.activeManipulator?.isPlacing?.()) this.detachManipulator();
            if (this.pivotArmed) this.armSetDepth(false);
            if (this.flyInspectArmed) this.armFlyInspect(false);
            if (this.accuDrawActiveTool && this.accuDrawActiveTool !== 'orbit') {
              this.accuDrawMoveCmd?.reset?.(); this.activateAccuDrawObjectTool('orbit');
              this.showToast('↺ Exited AccuDraw', { tone: 'warn', durationMs: 1400 });
            }
            this.hideContextBar();
          }
        };

        dom.addEventListener('pointerdown', onPointerDown);
        dom.addEventListener('dblclick', onDblClick);
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('keydown', onKeyDown);
        this._cleanupFns.push(() => {
          dom.removeEventListener('pointerdown', onPointerDown);
          dom.removeEventListener('dblclick', onDblClick);
          window.removeEventListener('pointerup', onPointerUp);
          window.removeEventListener('keydown', onKeyDown);
        });
        this._initKeyScope();
      }
  update(dtSec = 0.016) {
      if (this.tentativeSnap) this.tentativeSnap.update(dtSec);
      if (this.activeManipulator) this.activeManipulator.update(dtSec);
      if (this.transientOutlineFX) this.transientOutlineFX.update(dtSec);
      if (this.accuDrawSlice?.isActive?.()) {
        this.accuDrawSlice.accuDraw?.syncScaleToView?.(this.app?.camera);
      }

      if (this.pivotAnim && this.app?.controls) {
        this.pivotAnim.elapsed += dtSec;
        const rawT = Math.min(1, this.pivotAnim.elapsed / this.pivotAnim.duration);
        const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
        this.app.controls.target.lerpVectors(this.pivotAnim.startTarget, this.pivotAnim.endTarget, t);
        this.app.controls.update();
        if (rawT >= 1) this.pivotAnim = null;
      }

      if (this.pivotMarkerObj?.group?.visible) {
        this.pivotMarkerTimer -= dtSec;
        if (this.pivotMarkerTimer <= 0) {
          this.pivotMarkerObj.group.visible = false;
        } else {
          this.pivotMarkerObj.group.scale.setScalar(0.85 + 0.3 * Math.sin(performance.now() * 0.012));
        }
      }
    }
  highlightPickedObject(obj) {
    if (!obj || !this.app?.THREE || !this.app?.scene) return;
    if (typeof globalThis.SelectionOutlineFX !== 'undefined') {
      if (!this.transientOutlineFX) {
        this.transientOutlineFX = new globalThis.SelectionOutlineFX(this.app.THREE, this.app.scene);
      }
      this.transientOutlineFX.flashObject(obj, { durationSec: 1.05, holdSec: 0.35 });
    }
  }

  showPivotMarker(worldPt) {
    if (!this.app?.scene || !this.app?.THREE || typeof CameraViewTools === 'undefined') return;
    if (!this.pivotMarkerObj) {
      this.pivotMarkerObj = CameraViewTools.createPivotMarker(this.app.THREE, this.app.scene);
    }
    this.pivotMarkerObj.group.position.copy(worldPt);
    this.pivotMarkerObj.group.scale.setScalar(1.0);
    this.pivotMarkerObj.group.visible = true;
    this.pivotMarkerTimer = 1.3;
  }

  pickPivotFromClientXY(clientX, clientY) {
    const dom = this.app?.renderer?.domElement;
    const THREE = this.app?.THREE;
    if (!dom || !THREE || !this.app?.camera || !this.app?.controls) return false;

    const rect = dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, this.app.camera);

    const hits = rc.intersectObjects(this.app.scene.children, true);
    const validHit = hits.find((h) =>
      h.object?.isMesh &&
      !h.object.userData?.isPivotMarker &&
      !h.object.material?.isShaderMaterial &&
      this._isVisible(h.object)
    );
    if (!validHit) return false;

    const pt = validHit.point;
    this.highlightPickedObject(validHit.object);
    this.showPivotMarker(pt);
    this.pivotAnim = {
      elapsed: 0,
      duration: 0.28,
      startTarget: this.app.controls.target.clone(),
      endTarget: pt.clone()
    };

    this.onFeedback?.(`Pivot depth set: (${pt.x.toFixed(2)}, ${pt.y.toFixed(2)}, ${pt.z.toFixed(2)})`);
    if (this.pivotArmed) this.armSetDepth(false);
    return true;
  }

  armSetDepth(forceState = null) {
    const next = forceState === null ? !this.pivotArmed : Boolean(forceState);
    this.pivotArmed = next;
    if (next && this.flyInspectArmed) this.armFlyInspect(false);
    const dom = this.app?.renderer?.domElement;
    if (dom) dom.style.cursor = next ? 'crosshair' : '';
    if (this._depthBtnEl) {
      this._depthBtnEl.style.background = next ? '#00f2fe' : '#0f2d38';
      this._depthBtnEl.style.color = next ? '#050811' : '#7dd3fc';
      this._depthBtnEl.textContent = next ? '🎯 Click 3D Object... (Esc)' : '🎯 Set View Depth (Pivot)';
    }
    if (this._quickNavRefs?.pivotBtn) {
      this._quickNavRefs.pivotBtn.style.background = next ? '#00f2fe' : '#161f2e';
      this._quickNavRefs.pivotBtn.style.color = next ? '#050811' : '#7dd3fc';
    }
    this.onFeedback?.(next
      ? 'Click any visible 3D point to set rotation depth pivot (or Esc).'
      : 'View depth tool disarmed.');
    return next;
  }

  armFlyInspect(forceState = null) {
    const next = forceState === null ? !this.flyInspectArmed : Boolean(forceState);
    this.flyInspectArmed = next;
    if (next && this.pivotArmed) this.armSetDepth(false);
    const dom = this.app?.renderer?.domElement;
    if (dom) dom.style.cursor = next ? 'zoom-in' : '';
    if (this._flyBtnEl) {
      this._flyBtnEl.style.background = next ? '#00f2fe' : '#0f2d38';
      this._flyBtnEl.style.color = next ? '#050811' : '#7dd3fc';
      this._flyBtnEl.textContent = next ? '🕊️ Click Any Object... (Esc)' : '🕊️ Click-to-Fly Inspect';
    }
    if (this._quickNavRefs?.flyBtn) {
      this._quickNavRefs.flyBtn.style.background = next ? '#00f2fe' : '#161f2e';
      this._quickNavRefs.flyBtn.style.color = next ? '#050811' : '#7dd3fc';
    }
    this.onFeedback?.(next
      ? 'Click any object to fly camera in & zoom (or Esc).'
      : 'Click-to-Fly inspect disarmed.');
    return next;
  }

  resolveTarget(obj) {
    if (!obj) return null;
    this.lastPickedLeaf = obj;
    const root = this.getRootGroup();
    if (typeof globalThis.HierarchyGroupKit !== 'undefined') {
      return globalThis.HierarchyGroupKit.resolveTarget(obj, root, {
        ungroupedSet: this.ungroupedGroups
      });
    }
    return obj;
  }

  findOwningRootGroup(obj) {
    const root = this.getRootGroup();
    if (typeof globalThis.HierarchyGroupKit !== 'undefined') {
      return globalThis.HierarchyGroupKit.findOwningRootGroup(obj, root);
    }
    return null;
  }

  stepSelectionParent(obj) {
    const root = this.getRootGroup();
    if (!obj || !obj.parent || typeof globalThis.HierarchyGroupKit === 'undefined') return null;
    const next = globalThis.HierarchyGroupKit.stepParent(obj, root);
    if (next) {
      this.selectedObject = next;
      this.highlightPickedObject(next);
      this.attachManipulator(next);
      this.showContextBar({
        title: `📦 ${next.userData?.roomPropLabel || next.name || 'Assembly'}`,
        onZoom: () => this.onFlyTo?.(next),
        onCenter: () => this.showPivotMarker(new this.app.THREE.Box3().setFromObject(next).getCenter(new this.app.THREE.Vector3())),
        midiLabel: this.onOpenMoveMidi ? '🎛️ Move 3D' : null,
        onMidi: this.onOpenMoveMidi ? () => this.onOpenMoveMidi(next) : null
      });
      this.onFeedback?.(`🔼 Selected parent: ${next.userData?.roomPropLabel || next.name}`);
      return next;
    }
    return null;
  }

  stepSelectionChild(obj) {
    if (!obj || typeof globalThis.HierarchyGroupKit === 'undefined') return null;
    const next = globalThis.HierarchyGroupKit.stepChild(obj, this.lastPickedLeaf);
    if (next) {
      this.selectedObject = next;
      this.highlightPickedObject(next);
      this.attachManipulator(next);
      this.showContextBar({
        title: `📦 ${next.userData?.roomPropLabel || next.name || 'Sub-Part'}`,
        onZoom: () => this.onFlyTo?.(next),
        onCenter: () => this.showPivotMarker(new this.app.THREE.Box3().setFromObject(next).getCenter(new this.app.THREE.Vector3())),
        midiLabel: this.onOpenMoveMidi ? '🎛️ Move 3D' : null,
        onMidi: this.onOpenMoveMidi ? () => this.onOpenMoveMidi(next) : null
      });
      this.onFeedback?.(`🔽 Selected sub-item: ${next.userData?.roomPropLabel || next.name}`);
      return next;
    }
    return null;
  }

  groupTwoObjects(objA, objB) {
    const root = this.getRootGroup();
    const THREE = this.app?.THREE;
    if (!objA || !objB || objA === objB || !THREE || !root) return null;
    let grp = null;
    if (typeof globalThis.HierarchyGroupKit !== 'undefined') {
      grp = globalThis.HierarchyGroupKit.groupObjects(THREE, [objA, objB], root);
    }
    if (!grp) return null;
    this.ungroupedGroups.delete(grp);
    this.selectedObject = grp;
    this.attachManipulator(grp);
    this.onFeedback?.(`🔗 Grouped ${grp.children.length} objects into ${grp.userData.roomPropLabel}!`);
    return grp;
  }

  ungroupOrToggleParts(obj) {
    if (!obj || typeof globalThis.HierarchyGroupKit === 'undefined') return obj;
    const root = this.getRootGroup();
    const res = globalThis.HierarchyGroupKit.ungroupObject(obj, {
      ungroupedSet: this.ungroupedGroups,
      boundaryRoot: root,
      onChildFreed: (ch) => {
        this.onObjectTransformChanged?.(ch, true);
        this.recordEdit(ch);
      }
    });
    if (res.mode === 'dissolved') {
      this.selectedObject = res.target;
      this.attachManipulator(this.selectedObject);
      this.onFeedback?.(`✂️ Dissolved group into ${res.freed.length} separate objects.`);
      return this.selectedObject;
    }
    if (res.mode === 'regrouped') {
      this.selectedObject = res.target;
      this.attachManipulator(this.selectedObject);
      this.onFeedback?.(`🔒 Regrouped ${res.target?.userData?.roomPropLabel || res.target?.name}`);
      return res.target;
    }
    if (res.mode === 'opened') {
      this.onFeedback?.('🔓 Opened sub-parts — click any individual part or press 🔽 to drill in!');
      return obj;
    }
    return obj;
  }

  _ensureMultiSelectGroup() {
    const root = this.getRootGroup();
    if (!this.multiSelectGroup && this.app?.THREE && root) {
      const grp = new this.app.THREE.Group();
      grp.name = 'WorkshopMultiSelectHelpers';
      grp.raycast = () => {};
      root.add(grp);
      this.multiSelectGroup = grp;
    }
    return this.multiSelectGroup;
  }

  _clearMultiHelpersOnly() {
    if (!this.multiSelectGroup) return;
    while (this.multiSelectGroup.children.length > 0) {
      const ch = this.multiSelectGroup.children[0];
      this.multiSelectGroup.remove(ch);
      if (ch.userData?.dispose) ch.userData.dispose();
      else {
        ch.geometry?.dispose?.();
        ch.material?.dispose?.();
      }
    }
  }

  updateMultiSelectionBoxes() {
    const grp = this._ensureMultiSelectGroup();
    const THREE = this.app?.THREE;
    if (!grp || !THREE) return;
    this._clearMultiHelpersOnly();
    this.multiSelection = this.multiSelection.filter((o) => o && o.parent);

    for (let i = 0; i < this.multiSelection.length; i++) {
      const obj = this.multiSelection[i];
      obj.updateMatrixWorld(true);
      const col = typeof globalThis.SelectionOutlineFX !== 'undefined'
        ? globalThis.SelectionOutlineFX.PALETTE[i % globalThis.SelectionOutlineFX.PALETTE.length]
        : 0x00f2fe;
      const box = new THREE.Box3().setFromObject(obj);
      if (box.isEmpty()) continue;
      if (typeof globalThis.SelectionOutlineFX !== 'undefined') {
        const cage = globalThis.SelectionOutlineFX.createOrientedBox(THREE, col);
        cage.userData.updateBox(box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3()), null, 1.0, 0.72);
        grp.add(cage);
      }
    }
  }

  toggleMultiSelect(obj, forceAdd = null) {
    if (!obj) return [];
    this.multiSelection = this.multiSelection.filter((o) => o && o.parent);
    if (this.multiSelection.length === 0 && this.selectedObject && this.selectedObject !== obj && this.selectedObject.parent) {
      this.multiSelection.push(this.selectedObject);
    }
    const idx = this.multiSelection.indexOf(obj);
    const shouldAdd = forceAdd === null ? idx === -1 : Boolean(forceAdd);
    if (shouldAdd && idx === -1) this.multiSelection.push(obj);
    else if (!shouldAdd && idx !== -1) this.multiSelection.splice(idx, 1);

    this.selectedObject = this.multiSelection[this.multiSelection.length - 1] || obj;
    this.updateMultiSelectionBoxes();

    if (typeof globalThis.SelectionOutlineFX !== 'undefined' && this.multiSelection.length > 0 && this.app?.THREE && this.app?.scene) {
      if (!this.transientOutlineFX) {
        this.transientOutlineFX = new globalThis.SelectionOutlineFX(this.app.THREE, this.app.scene);
      }
      this.transientOutlineFX.flashObject(this.selectedObject, {
        objects: this.multiSelection,
        durationSec: 1.25,
        holdSec: 0.44
      });
    }
    this.onFeedback?.(`📦 Multi-Selected: ${this.multiSelection.length} item(s) — click "🔗 Group" to combine!`);
    return this.multiSelection;
  }

  clearMultiSelection() {
    this.multiSelection = [];
    this._clearMultiHelpersOnly();
  }

  groupMultiSelection() {
    const items = this.multiSelection.filter((o) => o && o.parent && !o.userData?.humanInstance);
    if (items.length < 2) {
      this.onFeedback?.('Select at least 2 props (Ctrl/Cmd+Click or + Multi) to group.');
      return null;
    }
    let grp = items[0];
    for (let i = 1; i < items.length; i++) {
      const merged = this.groupTwoObjects(grp, items[i]);
      if (merged) grp = merged;
    }
    this.clearMultiSelection();
    this.selectedObject = grp;
    return grp;
  }

  detachManipulator() {
      if (this.activeManipulator) {
        const old = this.activeManipulator;
        this.activeManipulator = null;
        old.dispose();
      }
    }
  attachManipulator(targetObj, opts = {}) {
        this.detachManipulator();
        const THREE = this.app?.THREE;
        const dom = this.app?.renderer?.domElement;
        const Manip = globalThis.AccuDrawManipulator;
        if (!targetObj || !THREE || !dom || !this.app?.camera || !Manip) return null;

        if (this.accuDrawActiveTool && this.accuDrawActiveTool !== 'orbit') {
          this.activateAccuDrawObjectTool('orbit');
        }

        const root = this.getRootGroup();
        const wallIds = this.getWallPropIds();
        const propId = targetObj.userData?.glbPropId;
        const roomPropId = targetObj.userData?.roomPropId;
        const objHints = targetObj.userData?.accuDrawHints || {};
        const caps = globalThis.ScenePropKit?.getCapabilities?.(targetObj) || null;
        const capHints = caps?.manipulatorHints || {};

        let defaultPlane = capHints.defaultPlane || objHints.defaultPlane || 'top';
        let planeBias = capHints.planeBias || objHints.planeBias || { y: 0.55 };
        let surfaceKind = capHints.surfaceKind || objHints.surfaceKind || 'floor';

        if (wallIds.zWall.has(propId) || wallIds.zWall.has(roomPropId)) {
          defaultPlane = 'front'; planeBias = { z: 0.65 }; surfaceKind = 'wall';
        } else if (wallIds.xWall.has(propId) || wallIds.xWall.has(roomPropId)) {
          defaultPlane = 'side'; planeBias = { x: 0.65 }; surfaceKind = 'wall';
        }

        const isFloorHuman = Boolean(targetObj.userData?.humanInstance?._variantKey === 'floor');
        const label = targetObj.userData?.roomPropLabel || targetObj.name || 'Object';
        const baseMinY = isFloorHuman ? 0.0 : (opts.groundY !== undefined ? opts.groundY : 0.0);
        const gravityAware = capHints.gravityAware !== undefined
          ? capHints.gravityAware
          : (objHints.gravityAware !== undefined ? objHints.gravityAware : (!targetObj.userData?.isSupportSurface && opts.disableGravity !== true));
        const surfReg = globalThis.SupportSurface3D?.shared || null;

        const allowRotate = opts.allowRotate !== undefined ? opts.allowRotate
          : (capHints.allowRotate !== undefined ? capHints.allowRotate
          : (objHints.allowRotate !== undefined ? objHints.allowRotate : true));
        const allowScale = opts.allowScale !== undefined ? opts.allowScale
          : (capHints.allowScale !== undefined ? capHints.allowScale
          : (objHints.allowScale !== undefined ? objHints.allowScale : true));
        const allowTranslate = opts.allowTranslate !== undefined ? opts.allowTranslate
          : (capHints.allowTranslate !== undefined ? capHints.allowTranslate
          : (objHints.allowTranslate !== undefined ? objHints.allowTranslate : true));

        const rawAllowed = Array.isArray(opts.allowedModes) ? opts.allowedModes
          : (Array.isArray(capHints.allowedModes) ? capHints.allowedModes
          : (Array.isArray(objHints.allowedModes) ? objHints.allowedModes : ['planeFlip', 'dial', 'scale']));
        const allowed = rawAllowed.filter((m) => {
          if (!allowRotate && m === 'dial') return false;
          if (!allowScale && m === 'scale') return false;
          if (!allowTranslate && m === 'axisGesture') return false;
          return true;
        });
        if (allowed.length === 0) allowed.push('planeFlip');
        const prefMode = allowed.includes(this.preferredManipMode) ? this.preferredManipMode : allowed[0];

        const syncSideEffects = (fullSave = false) => {
          caps?.onTransformChanged?.(targetObj, fullSave, this);
          this.onObjectTransformChanged?.(targetObj, fullSave);
          if (fullSave) this.recordEdit(targetObj);
          this.updateMultiSelectionBoxes();
        };

        const extraActions = [
          ...(allowTranslate ? [{ id: 'drop', label: surfaceKind === 'wall' ? '🧲 Wall Seat' : '⬇ Seat', onClick: (m) => { m.dropToGround(); syncSideEffects(true); } }] : []),
          { id: 'zoom', label: '🔍 Zoom', onClick: () => (caps?.onZoom ? caps.onZoom(this) : this.onFlyTo?.(targetObj)) },
          ...(Array.isArray(capHints.extraActions) ? capHints.extraActions : []),
          ...(Array.isArray(opts.extraActions) ? opts.extraActions : [])
        ];

        this.activeManipulator = Manip.attach({
          THREE, scene: this.app.scene, camera: this.app.camera, domElement: dom,
          renderer: this.app.renderer, controls: this.app.controls
        }, targetObj, {
          ...objHints,
          ...capHints,
          mode: prefMode,
          allowedModes: allowed,
          allowTranslate,
          allowRotate,
          allowScale,
          frameMode: opts.frameMode || this.preferredFrameMode || 'world',
          env: this.env,
          defaultPlane,
          planeBias,
          surfaceKind,
          hitPoint: opts.hitPoint || null,
          multiAxisDial: false,
          handleHitsOnly: Boolean(opts.handleHitsOnly ?? capHints.handleHitsOnly),
          allowBodyDrag: opts.allowBodyDrag !== false && capHints.allowBodyDrag !== false,
          popToCursorOnDisc: false,
          idleDismissSec: 0,
          discRadius: opts.discRadius || capHints.discRadius || 0.14,
          dialRadius: opts.dialRadius || capHints.dialRadius || 0.22,
          gravityAware,
          topUpOnSurface: gravityAware && surfaceKind !== 'wall',
          supportSurfaceRegistry: surfReg,
          carrySupportedProps: true,
          onCarriedMoved: (carriedObj, fullSave) => {
            globalThis.ScenePropKit?.getCapabilities?.(carriedObj)?.onTransformChanged?.(carriedObj, Boolean(fullSave), this);
            this.onObjectTransformChanged?.(carriedObj, Boolean(fullSave));
            if (fullSave) this.recordEdit(carriedObj);
          },
          keepGrounded: isFloorHuman,
          groundY: baseMinY,
          hierarchyRoot: root,
          lastPickedLeaf: this.lastPickedLeaf || null,
          showHud: true,
          hudTitle: `🧭 ${opts.hudTitle || capHints.hudTitle || label}`,
          extraActions,
          onAccuDrawAction: () => {
            this.activateAccuDrawObjectTool('moveObj');
          },
          onFrameModeChanged: (fm) => { this.preferredFrameMode = fm; this.updateMultiSelectionBoxes(); },
          onModeChanged: (m) => { this.preferredManipMode = m; },
          onStepHierarchy: (dir, curObj) => (dir === 'up' ? this.stepSelectionParent(curObj) : this.stepSelectionChild(curObj)),
          onSelectHierarchyNode: (node) => { if (node) { this.selectedObject = node; this.attachManipulator(node); } },
          onGroupAction: (curObj) => {
            if (curObj.userData?.isCustomGroup) {
              const next = this.ungroupOrToggleParts(curObj);
              if (next) this.showContextBar({ title: `📦 ${next.userData?.roomPropLabel || next.name || 'Item'}` });
            } else {
              this.pendingGroupSource = curObj;
              this.onFeedback?.('🔗 Click a second object in the 3D scene to group with this one...');
            }
          },
          onMaterialAction: (curObj) => {
            globalThis.MaterialStudio3D?.openDialog(
              { THREE, scene: this.app.scene, camera: this.app.camera, renderer: this.app.renderer, env: this.env },
              curObj
            );
          },
          onDragStart: (info) => { opts.onDragStart?.(info); },
          onDragMove: (info) => { opts.onDragMove?.(info); syncSideEffects(false); },
          onDragEnd: (info) => { opts.onDragEnd?.(info); syncSideEffects(true); },
          onDismiss: () => { this.activeManipulator = null; opts.onDismiss?.(); }
        });

        this.onSelectionClearedOrChanged?.(targetObj);
        return this.activeManipulator;
      }
  applyWorldDelta(obj, dx, dy, dz) {
    const THREE = this.app?.THREE;
    if (!obj || !THREE) return;
    const wp = new THREE.Vector3();
    obj.getWorldPosition(wp);
    const nextY = obj.userData?.humanInstance?._variantKey === 'floor'
      ? Math.max(0, wp.y + dy)
      : Math.max(-0.2, wp.y + dy);
    wp.x += dx;
    wp.y = nextY;
    wp.z += dz;
    if (obj.parent) obj.position.copy(obj.parent.worldToLocal(wp));
    else obj.position.copy(wp);
    obj.updateMatrixWorld(true);
    this.onObjectTransformChanged?.(obj, false);
  }

  cloneObject(srcObj) {
    if (!srcObj || !srcObj.parent) return null;
    const clone = srcObj.clone(true);
    const baseId = srcObj.userData?.roomPropId || srcObj.userData?.glbPropId || srcObj.name || 'object';
    const copyId = `${baseId}_copy_${Date.now().toString(36).slice(-4)}`;
    clone.name = copyId;
    clone.userData = {
      ...srcObj.userData,
      isRoomPropRoot: true,
      roomPropId: copyId,
      roomPropLabel: `${srcObj.userData?.roomPropLabel || baseId} (Copy)`,
      isRoomCopy: true,
      copySourceId: baseId
    };
    clone.traverse((n) => {
      if (n.isMesh) {
        n.userData = { ...n.userData, roomPropId: copyId };
        delete n.userData.glbPropId;
      }
    });
    srcObj.parent.add(clone);
    return clone;
  }

  recordEdit(obj, extra = {}) {
    if (!obj || !this.app?.THREE) return;
    const id = obj.userData?.roomPropId || obj.userData?.glbPropId || obj.name;
    if (!id) return;
    const R2D = 180 / Math.PI;
    const rec = {
      id,
      label: obj.userData?.roomPropLabel || id,
      position: [+obj.position.x.toFixed(4), +obj.position.y.toFixed(4), +obj.position.z.toFixed(4)],
      rotationDeg: [+(obj.rotation.x * R2D).toFixed(2), +(obj.rotation.y * R2D).toFixed(2), +(obj.rotation.z * R2D).toFixed(2)],
      scale: [+obj.scale.x.toFixed(4), +obj.scale.y.toFixed(4), +obj.scale.z.toFixed(4)],
      ...(obj.userData?.isRoomCopy ? { copyOf: obj.userData.copySourceId } : {}),
      ...extra
    };
    const idx = this.roomEdits.findIndex((r) => r.id === id);
    if (idx >= 0) this.roomEdits[idx] = rec;
    else this.roomEdits.push(rec);

    try { localStorage.setItem(this.storageKey, JSON.stringify(this.roomEdits)); } catch (e) {}
    this.onObjectTransformChanged?.(obj, true);
  }

  applySavedEdits() {
    const root = this.getRootGroup();
    if (!root) return;
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;
      const list = JSON.parse(raw);
      if (!Array.isArray(list)) return;
      this.roomEdits = list;
      const D2R = Math.PI / 180;
      const findById = (id) => {
        let found = null;
        root.traverse((o) => {
          if (!found && (o.userData?.roomPropId === id || o.userData?.glbPropId === id || o.name === id || o.name === `GlbProp_${id}`)) {
            found = o;
          }
        });
        return found;
      };

      for (const rec of list) {
        let target = findById(rec.id);
        if (!target && rec.copyOf) {
          const src = findById(rec.copyOf);
          if (src) {
            target = this.cloneObject(src);
            if (target) {
              target.name = rec.id;
              target.userData.roomPropId = rec.id;
            }
          }
        }
        if (target) {
          if (!target.userData._origRoomTransform) {
            target.userData._origRoomTransform = {
              position: target.position.clone(),
              quaternion: target.quaternion.clone(),
              scale: target.scale.clone()
            };
          }
          const humanInst = target.userData?.humanInstance;
          if (Array.isArray(rec.position)) {
            const safeY = (humanInst && humanInst._variantKey === 'floor') ? 0 : rec.position[1];
            target.position.set(rec.position[0], safeY, rec.position[2]);
          }
          if (Array.isArray(rec.rotationDeg)) {
            target.rotation.set(rec.rotationDeg[0] * D2R, rec.rotationDeg[1] * D2R, rec.rotationDeg[2] * D2R);
          }
          if (Array.isArray(rec.scale)) {
            target.scale.set(rec.scale[0], rec.scale[1], rec.scale[2]);
          }
          target.updateMatrixWorld(true);
          this.onObjectTransformChanged?.(target, true);
        }
      }
    } catch (e) {}
  }

  snapshotDefaultTransforms(force = false) {
    const root = this.getRootGroup();
    if (!root) return 0;
    if (typeof globalThis.ScenePropKit !== 'undefined') {
      return globalThis.ScenePropKit.snapshotDefaultTransforms(root, { force });
    }
    return 0;
  }

  restoreAllRotations() {
    const root = this.getRootGroup();
    if (!root || !this.app?.THREE) return 0;
    let count = 0;
    root.traverse((obj) => {
      const orig = obj.userData?._origRoomTransform;
      if (!orig || !orig.quaternion) return;
      obj.quaternion.copy(orig.quaternion);
      obj.updateMatrixWorld(true);
      count++;
      this.onObjectTransformChanged?.(obj, true);
      this.recordEdit(obj);
    });
    this.activeManipulator?.refreshBounds?.();
    this.onFeedback?.(`↺ Restored normal rotation on ${count} element(s).`);
    return count;
  }

  restoreAllTransforms() {
      const root = this.getRootGroup();
      if (!root || !this.app?.THREE) return 0;

      const customGroups = [];
      root.traverse((obj) => {
        if (obj.userData?.isCustomGroup) customGroups.push(obj);
      });
      for (const cg of customGroups) {
        this.ungroupOrToggleParts(cg);
      }

      let count = 0;
      if (typeof globalThis.ScenePropKit !== 'undefined') {
        count = globalThis.ScenePropKit.restoreAllDefaultTransforms(root, {
          onRestored: (obj) => {
            obj.userData?.capabilities?.onRestoreDefault?.(obj, this);
            this.onObjectTransformChanged?.(obj, true);
          }
        });
      }

      if (typeof this.onRestoreDefaultsExtra === 'function') {
        count += Number(this.onRestoreDefaultsExtra() || 0);
      }

      this.roomEdits = [];
      try { localStorage.removeItem(this.storageKey); } catch (e) {}

      this.pendingTentative = null;
      this.clearMultiSelection();
      this.detachManipulator();
      this.hideContextBar();
      this.tentativeSnap?.hideReticle?.();
      this.showToast(`↺ Reset all ${count} objects to original positions & upright orientations.`, { tone: 'success' });
      return count;
    }

  async ensureAccuDrawObjectTools() {
          if (!this.accuDrawSlice && this.app?.loadAccuDraw) {
            this.accuDrawSlice = await this.app.loadAccuDraw({
              size: 0.20,
              autoScaleWithCamera: true,
              units: 'inches',
              center: [0, 0.76, 0],
              showUi: false,
              keyboard: true,
              snapping: true,
              viewMode: 'modifiers',
              wheelZoomMode: 'always',
              wheelZoomWhenInactive: false,
              pauseKeyboardWhenInactive: true,
              keyboardContainer: this.rootElement,
              onActiveChange: (isActive) => {
                this.keyScope?.setPaused?.(Boolean(isActive));
                if (!isActive && this.keyScope && !this.activeManipulator) {
                  this.keyScope.activate();
                }
              }
            });
          }
          const slice = this.accuDrawSlice;
          if (!slice || slice._sceneInteractorToolsReady) return slice;
          slice._sceneInteractorToolsReady = true;

          if (slice.threeDView && !slice.threeDView.transformData) {
            slice.threeDView.transformData = {};
          }

          const THREE = this.app.THREE;
          const self = this;

          if (slice.adapter && typeof slice.adapter.refreshMousePosition === 'function') {
            const origRefresh = slice.adapter.refreshMousePosition.bind(slice.adapter);
            slice.adapter.refreshMousePosition = () => {
              if (!slice.adapter._lastMousePosition && self.app?.camera && slice.adapter.domElement) {
                const rect = slice.adapter.domElement.getBoundingClientRect();
                const org = slice.adapter.origin || [0, 0, 0];
                const p = new THREE.Vector3(org[0], org[1], org[2]).project(self.app.camera);
                slice.adapter._lastMousePosition = {
                  clientX: rect.left + (p.x * 0.5 + 0.5) * rect.width,
                  clientY: rect.top + (-p.y * 0.5 + 0.5) * rect.height
                };
              }
              return origRefresh();
            };
          }

          const getObjWorldOrigin = (obj) => {
            const box = new THREE.Box3().setFromObject(obj);
            if (!box.isEmpty()) {
              const ctr = box.getCenter(new THREE.Vector3());
              return [ctr.x, box.min.y, ctr.z];
            }
            const wp = new THREE.Vector3();
            obj.getWorldPosition(wp);
            return [wp.x, wp.y, wp.z];
          };

          const setObjWorldPos = (obj, worldPt) => {
            if (!obj || !obj.parent) return;
            const curWorld = new THREE.Vector3();
            obj.getWorldPosition(curWorld);
            self.applyWorldDelta(obj, worldPt.x - curWorld.x, worldPt.y - curWorld.y, worldPt.z - curWorld.z);
          };

          const moveCmd = {
            anchor: null,
            startWorld: null,
            startLocal: null,
            startQuat: null,
            lockedTentativePt: null,
            lockedClient: null,
            suppressLegacyTentative: true,
            hasPickableUnderPointer: () => false,
            isMidAction() { return Boolean(this.anchor); },
            beginFromTentative(obj, worldPt) {
              if (!obj || !worldPt) return;
              this.anchor = [worldPt.x, worldPt.y, worldPt.z];
              this.startLocal = obj.position.clone();
              this.startQuat = obj.quaternion.clone();
              this.startWorld = new THREE.Vector3();
              obj.getWorldPosition(this.startWorld);
              this.lockedTentativePt = null;
              this.lockedClient = null;
              if (slice.adapter) slice.adapter._contextObject = obj;
              slice.setOrigin(this.anchor);
              slice.accuDraw?.syncScaleToView?.(self.app?.camera, true);
              slice.setUiVisible?.(true);
              slice.setKeyboardEnabled?.(true);
              const lbl = obj.userData?.roomPropLabel || obj.name || 'Object';
              self.showToast(`📐 ACCUDRAW MOVE [${lbl}]  •  LMB: Place  •  LMB+RMB: Target Vertex  •  T/F/Space/AL: Plane  •  RMB: Reset`, {
                tone: 'accudraw',
                sticky: true
              });
            },
            lockTentativeTarget(worldPt, clientX, clientY) {
              const obj = self.selectedObject;
              if (!this.anchor || !this.startWorld || !obj) return false;
              this.lockedTentativePt = worldPt.clone();
              this.lockedClient = { x: clientX, y: clientY };
              const delta = new THREE.Vector3(worldPt.x - this.anchor[0], worldPt.y - this.anchor[1], worldPt.z - this.anchor[2]);
              setObjWorldPos(obj, this.startWorld.clone().add(delta));
              return true;
            },
            onPoint(data) {
              const obj = self.selectedObject;
              if (!data?.point || !obj) return;
              if (data.mode === 'click') {
                if (data.event && data.event.button !== 0) return;
                if (!this.anchor) {
                  this.anchor = data.point.slice();
                  this.startLocal = obj.position.clone();
                  this.startQuat = obj.quaternion.clone();
                  this.startWorld = new THREE.Vector3();
                  obj.getWorldPosition(this.startWorld);
                  this.lockedTentativePt = null;
                  if (slice.adapter) slice.adapter._contextObject = obj;
                  slice.setOrigin(this.anchor);
                  slice.accuDraw?.syncScaleToView?.(self.app?.camera, true);
                  slice.setUiVisible?.(true);
                  const lbl = obj.userData?.roomPropLabel || obj.name || 'Object';
                  self.showToast(`📐 ACCUDRAW MOVE [${lbl}]  •  Move & LMB: Place  •  T/F/S/Space/AL  •  L: Lock  •  RMB: Reset`, {
                    tone: 'accudraw',
                    sticky: true
                  });
                } else {
                  const pt = this.lockedTentativePt
                    ? [this.lockedTentativePt.x, this.lockedTentativePt.y, this.lockedTentativePt.z]
                    : data.point;
                  const delta = new THREE.Vector3(pt[0] - this.anchor[0], pt[1] - this.anchor[1], pt[2] - this.anchor[2]);
                  setObjWorldPos(obj, this.startWorld.clone().add(delta));
                  self.recordEdit(obj);
                  this.anchor = null;
                  this.startWorld = null;
                  this.startLocal = null;
                  this.startQuat = null;
                  this.lockedTentativePt = null;
                  this.lockedClient = null;
                  self.tentativeSnap?.hideReticle?.();
                  self._suppressNextClickUntil = performance.now() + 280;
                  const lbl = obj.userData?.roomPropLabel || obj.name || 'Object';
                  if (self.accuDrawReturnToOrbitOnCommit) {
                    self.accuDrawReturnToOrbitOnCommit = false;
                    slice.setUiVisible?.(false);
                    self.activateAccuDrawObjectTool('orbit');
                  } else {
                    slice.setOrigin(getObjWorldOrigin(obj));
                  }
                  self.showToast(`✓ Placed ${lbl}`, { tone: 'success' });
                }
              } else if (data.mode === 'hover' && this.anchor && this.startWorld) {
                if (this.lockedTentativePt) {
                  const ev = data.event;
                  if (ev && this.lockedClient && Math.hypot(ev.clientX - this.lockedClient.x, ev.clientY - this.lockedClient.y) > 32) {
                    this.lockedTentativePt = null;
                    this.lockedClient = null;
                    self.tentativeSnap?.hideReticle?.();
                  } else {
                    return;
                  }
                }
                const delta = new THREE.Vector3(data.point[0] - this.anchor[0], data.point[1] - this.anchor[1], data.point[2] - this.anchor[2]);
                setObjWorldPos(obj, this.startWorld.clone().add(delta));
              }
            },
            reset() {
              const obj = self.selectedObject;
              if (this.anchor && this.startLocal && obj) {
                obj.position.copy(this.startLocal);
                if (this.startQuat) obj.quaternion.copy(this.startQuat);
                obj.updateMatrixWorld(true);
                self.applyWorldDelta(obj, 0, 0, 0);
                self.recordEdit(obj);
              }
              this.anchor = null;
              this.startWorld = null;
              this.startLocal = null;
              this.startQuat = null;
              this.lockedTentativePt = null;
              this.lockedClient = null;
              self.tentativeSnap?.hideReticle?.();
            }
          };

          this.accuDrawMoveCmd = moveCmd;
          slice.registerCustomCommand('moveObj', moveCmd, { activate: false });

          slice.registerCustomCommand('rotateObj', {
            pivot: null, refPoint: null, startQuat: null,
            suppressLegacyTentative: true,
            hasPickableUnderPointer: () => false,
            isMidAction() { return Boolean(this.pivot); },
            onPoint(data) {
              const obj = self.selectedObject;
              if (!data?.point || !obj) return;
              const rm = slice.adapter?.rotationMatrix || [[1, 0, 0], [0, 0, -1], [0, 1, 0]];
              const uAxis = new THREE.Vector3(...rm[0]).normalize();
              const vAxis = new THREE.Vector3(...rm[1]).normalize();
              const nAxis = new THREE.Vector3(...rm[2]).normalize();
              const applyRot = (pt) => {
                const pVec = new THREE.Vector3(...this.pivot);
                const sVec = new THREE.Vector3(...this.refPoint).sub(pVec);
                const eVec = new THREE.Vector3(...pt).sub(pVec);
                const a0 = Math.atan2(sVec.dot(vAxis), sVec.dot(uAxis));
                const a1 = Math.atan2(eVec.dot(vAxis), eVec.dot(uAxis));
                const qRot = new THREE.Quaternion().setFromAxisAngle(nAxis, a1 - a0);
                obj.quaternion.copy(this.startQuat).premultiply(qRot).normalize();
                obj.updateMatrixWorld(true);
              };
              if (data.mode === 'click') {
                if (data.event && data.event.button !== 0) return;
                if (!this.pivot) {
                  this.pivot = getObjWorldOrigin(obj); this.refPoint = data.point.slice(); this.startQuat = obj.quaternion.clone();
                  slice.setOrigin(this.pivot); slice.setMode('polar'); slice.setUiVisible?.(true);
                  self.showToast('📐 AccuDraw Rotate: sweep angle & LMB click to commit', { tone: 'accudraw', sticky: true });
                } else {
                  applyRot(data.point); self.recordEdit(obj);
                  this.pivot = null; this.refPoint = null; this.startQuat = null;
                  self.showToast(`✓ Rotated ${obj.userData?.roomPropLabel || obj.name}`, { tone: 'success' });
                }
              } else if (data.mode === 'hover' && this.pivot && this.refPoint) applyRot(data.point);
            },
            reset() {
              if (this.pivot && this.startQuat && self.selectedObject) self.selectedObject.quaternion.copy(this.startQuat);
              this.pivot = null; this.refPoint = null; this.startQuat = null;
            }
          }, { activate: false });

          slice.registerCustomCommand('copyObj', {
            cloneObj: null, anchor: null, startWorld: null,
            suppressLegacyTentative: true,
            hasPickableUnderPointer: () => false,
            isMidAction() { return Boolean(this.cloneObj); },
            onPoint(data) {
              const obj = self.selectedObject;
              if (!data?.point || !obj) return;
              if (data.mode === 'click') {
                if (data.event && data.event.button !== 0) return;
                if (!this.cloneObj) {
                  this.cloneObj = self.cloneObject(obj);
                  if (!this.cloneObj) return;
                  this.anchor = data.point.slice(); this.startWorld = new THREE.Vector3();
                  this.cloneObj.getWorldPosition(this.startWorld); slice.setOrigin(this.anchor); slice.setUiVisible?.(true);
                  self.showToast('📐 AccuDraw Copy: move copy & LMB click to drop', { tone: 'accudraw', sticky: true });
                } else {
                  const delta = new THREE.Vector3(data.point[0] - this.anchor[0], data.point[1] - this.anchor[1], data.point[2] - this.anchor[2]);
                  setObjWorldPos(this.cloneObj, this.startWorld.clone().add(delta));
                  self.recordEdit(this.cloneObj); self.selectedObject = this.cloneObj;
                  this.cloneObj = null; this.anchor = null; this.startWorld = null;
                  self.showToast('✓ Placed copy', { tone: 'success' });
                }
              } else if (data.mode === 'hover' && this.cloneObj && this.anchor && this.startWorld) {
                const delta = new THREE.Vector3(data.point[0] - this.anchor[0], data.point[1] - this.anchor[1], data.point[2] - this.anchor[2]);
                setObjWorldPos(this.cloneObj, this.startWorld.clone().add(delta));
              }
            },
            reset() {
              if (this.cloneObj && this.cloneObj.parent) this.cloneObj.parent.remove(this.cloneObj);
              this.cloneObj = null; this.anchor = null; this.startWorld = null;
            }
          }, { activate: false });

          return slice;
        }

  async activateAccuDrawObjectTool(toolName = 'moveObj', opts = {}) {
        const handoff = toolName !== 'orbit' ? this._captureSmartPlaneState() : null;
        const slice = await this.ensureAccuDrawObjectTools();
        if (!slice) return null;

        this.accuDrawActiveTool = toolName;
        if (toolName !== 'orbit') {
          if (this.activeManipulator) this.detachManipulator();
          this.setCadToolState?.(true, toolName);
          const obj = handoff?.target || this.selectedObject;
          if (obj) {
            this.selectedObject = obj;
            if (slice.adapter) slice.adapter._contextObject = obj;
            if ((handoff?.frameMode || this.preferredFrameMode) === 'local') {
              slice.alignToObject?.(obj, handoff?.planeName || 'top');
            } else if (handoff?.planeName) {
              slice.setPlane(handoff.planeName);
            }
            if (handoff?.anchor) {
              slice.setOrigin([handoff.anchor.x, handoff.anchor.y, handoff.anchor.z]);
            } else if (this.app?.THREE) {
              const box = new this.app.THREE.Box3().setFromObject(obj);
              if (!box.isEmpty()) {
                const ctr = box.getCenter(new this.app.THREE.Vector3());
                slice.setOrigin([ctr.x, box.min.y, ctr.z]);
              }
            }
          }
          await slice.setTool(toolName);
          slice.accuDraw?.syncScaleToView?.(this.app?.camera, true);
          if (toolName === 'moveObj' && opts.beginAtAnchor !== false && handoff?.anchor && obj && this.accuDrawMoveCmd) {
            this.accuDrawReturnToOrbitOnCommit = true;
            this.accuDrawMoveCmd.beginFromTentative(obj, handoff.anchor);
          }
        } else {
          this.setCadToolState?.(null, 'orbit');
          this.accuDrawReturnToOrbitOnCommit = false;
          await slice.setTool('orbit');
          slice.setUiVisible?.(false);
          if (this.app?.controls) {
            this.app.controls._accuCadPaused = false;
            this.app.controls.enabled = true;
          }
          if (opts.restoreSmartPlane && this.selectedObject) {
            this.attachManipulator(this.selectedObject);
          }
        }

        if (this._quickNavRefs?.accuBtn) {
          const on = toolName !== 'orbit';
          this._quickNavRefs.accuBtn.style.background = on ? '#00f2fe' : '#161f2e';
          this._quickNavRefs.accuBtn.style.color = on ? '#050811' : '#00f2fe';
        }

        this.showAccuDrawMiniStrip(toolName !== 'orbit');
        return slice;
      }
  async startAccuDrawMoveFromPoint(targetObj, worldPt) {
      if (!targetObj || !worldPt) return null;
      const handoff = this._captureSmartPlaneState();
      this.detachManipulator();
      this.selectedObject = targetObj;
      this.accuDrawReturnToOrbitOnCommit = true;

      try {
        const slice = await this.activateAccuDrawObjectTool('moveObj');
        if (slice && this.accuDrawMoveCmd) {
          if (slice.adapter) slice.adapter._contextObject = targetObj;
          const fMode = handoff?.frameMode || this.preferredFrameMode;
          const pName = handoff?.planeName || 'top';
          if (fMode === 'local') {
            slice.alignToObject?.(targetObj, pName);
          } else {
            slice.setPlane(pName);
          }
          this.accuDrawMoveCmd.beginFromTentative(targetObj, worldPt);
          if (typeof globalThis.ViewDepth3D !== 'undefined' && this.app?.camera && this.app?.controls) {
            globalThis.ViewDepth3D.setViewDepth(worldPt, { camera: this.app.camera, controls: this.app.controls });
          }
          slice.accuDraw?.syncScaleToView?.(this.app?.camera, true);
          return slice;
        }
      } catch (err) {
        console.warn('[SceneObjectInteractor] Classic AccuDraw fallback to SmartPlane:', err?.message || err);
      }

      this.accuDrawReturnToOrbitOnCommit = false;
      const m = await this.attachManipulator(targetObj, { hitPoint: worldPt });
      m?.beginPlaceMode?.();
      return m;
    }

  showAccuDrawMiniStrip(visible) {
      if (!this.rootElement) return;
      if (!visible) {
        if (this._accuMiniBarEl) this._accuMiniBarEl.style.display = 'none';
        return;
      }

      if (!this._accuMiniBarEl) {
        const btnCss = {
          padding: '3px 7px',
          fontSize: '10px',
          fontFamily: 'monospace',
          fontWeight: 'bold',
          borderRadius: '4px',
          border: '1px solid #334155',
          background: '#161b22',
          color: '#e2e8f0',
          cursor: 'pointer'
        };

        const strip = this._makeEl('div', {
          style: {
            position: 'absolute',
            top: '56px',
            right: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            padding: '6px 8px',
            background: 'rgba(10, 16, 26, 0.92)',
            border: '1px solid #00f2fe66',
            borderRadius: '8px',
            zIndex: '32',
            fontFamily: 'monospace',
            fontSize: '10px',
            color: '#e2e8f0',
            backdropFilter: 'blur(8px)'
          }
        });

        const objLbl = this._makeEl('div', { style: { color: '#7dd3fc', fontWeight: 'bold' } }, 'AccuDraw Object Mode');
        const toolRow = this._makeEl('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } }, [
          this._makeEl('button', { style: btnCss, onclick: () => this.activateAccuDrawObjectTool('moveObj') }, '✥ Move'),
          this._makeEl('button', { style: btnCss, onclick: () => this.activateAccuDrawObjectTool('rotateObj') }, '⟳ Rotate'),
          this._makeEl('button', { style: btnCss, onclick: () => this.activateAccuDrawObjectTool('copyObj') }, '📋 Copy'),
          this._makeEl('button', {
            style: { ...btnCss, color: '#7dd3fc', borderColor: '#38bdf866' },
            title: 'Return to SmartPlane widget on the selected object',
            onclick: () => {
              this.accuDrawMoveCmd?.reset?.();
              this.activateAccuDrawObjectTool('orbit', { restoreSmartPlane: true });
              this.showToast('', {});
            }
          }, '🧭 SmartPlane'),
          this._makeEl('button', {
            style: { ...btnCss, color: '#34d399' },
            onclick: () => {
              this.accuDrawMoveCmd?.reset?.();
              this.activateAccuDrawObjectTool('orbit');
              this.showToast('', {});
            }
          }, '✓ Done')
        ]);
        const planeRow = this._makeEl('div', { style: { display: 'flex', gap: '3px' } }, [
          this._makeEl('button', { style: btnCss, title: 'Top Plane [T]', onclick: () => this.accuDrawSlice?.setPlane('top') }, 'T'),
          this._makeEl('button', { style: btnCss, title: 'Front Plane [F]', onclick: () => this.accuDrawSlice?.setPlane('front') }, 'F'),
          this._makeEl('button', { style: btnCss, title: 'Side Plane [S]', onclick: () => this.accuDrawSlice?.setPlane('side') }, 'S'),
          this._makeEl('button', { style: btnCss, title: 'Rect / Polar [Space]', onclick: () => this.accuDrawSlice?.logic?.switchMode() }, 'Spc'),
          this._makeEl('button', { style: btnCss, title: 'Smart Lock [L]', onclick: () => this.accuDrawSlice?.logic?.handleSmartLock() }, 'Lock')
        ]);
        const hint = this._makeEl('div', { style: { color: '#94a3b8', fontSize: '9.5px' } }, 'Alt+Drag=Orbit • LMB+RMB=Snap • RMB/Esc=Reset');
        strip.append(objLbl, toolRow, planeRow, hint);
        strip._objLbl = objLbl;
        this.rootElement.appendChild(strip);
        this._accuMiniBarEl = strip;
      }

      const name = this.selectedObject?.userData?.roomPropLabel || this.selectedObject?.name || '(pick any object)';
      this._accuMiniBarEl._objLbl.textContent = `📐 AccuDraw [${this.accuDrawActiveTool}]: ${name}`;
      this._accuMiniBarEl.style.display = 'flex';
    }
  showContextBar(spec = {}) {
    if (!this.rootElement) return;
    if (!this._ctxBarEl) {
      const bar = this._makeEl('div', {
        style: {
          position: 'absolute',
          bottom: '12px',
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'none',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '4px',
          padding: '6px 11px',
          background: 'rgba(13, 18, 28, 0.92)',
          border: '1px solid #38bdf855',
          borderRadius: '999px',
          boxShadow: '0 8px 22px rgba(0,0,0,0.55)',
          zIndex: '35',
          fontFamily: 'monospace',
          fontSize: '10.5px',
          color: '#e2e8f0',
          backdropFilter: 'blur(8px)',
          maxWidth: 'calc(100% - 28px)'
        }
      });
      this.rootElement.appendChild(bar);
      this._ctxBarEl = bar;
    }

    const bar = this._ctxBarEl;
    bar.innerHTML = '';

    const btnCss = {
      padding: '3px 8px',
      fontSize: '10px',
      fontFamily: 'monospace',
      fontWeight: 'bold',
      borderRadius: '999px',
      border: '1px solid #334155',
      background: '#1e293b',
      color: '#e2e8f0',
      cursor: 'pointer'
    };

    const topRow = this._makeEl('div', {
      style: { display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', justifyContent: 'center' }
    });

    const multiCount = this.multiSelection.length;
    const titlePrefix = multiCount > 1 ? `📦 ${multiCount} Selected • ` : '';
    topRow.appendChild(this._makeEl('span', { style: { color: '#7dd3fc', fontWeight: 'bold', marginRight: '2px' } }, `${titlePrefix}${spec.title || 'Selected Item'}`));

    if (spec.onZoom) {
      topRow.appendChild(this._makeEl('button', {
        style: { ...btnCss, background: '#0f2d38', color: '#38bdf8', borderColor: '#38bdf888' },
        onclick: () => spec.onZoom()
      }, spec.zoomLabel || '🔍 Zoom'));
    }

    if (spec.onCenter) {
      topRow.appendChild(this._makeEl('button', {
        style: { ...btnCss, background: '#162436', color: '#7dd3fc' },
        title: 'Set camera orbit pivot depth to this object without zooming',
        onclick: () => spec.onCenter()
      }, '🎯 Pivot'));
    }

    if (spec.onBringMidi !== false && this.onBringMidi && (this.selectedObject || spec.bringTarget)) {
      topRow.appendChild(this._makeEl('button', {
        style: { ...btnCss, background: '#1e3a24', color: '#a3e635', borderColor: '#84cc1688' },
        title: 'Scoot the MIX-101 stand right in front of you & frame both',
        onclick: () => this.onBringMidi(spec.bringTarget || this.selectedObject)
      }, '🎛️ Bring MIDI'));
    }

    if (spec.onMidi) {
      topRow.appendChild(this._makeEl('button', {
        style: { ...btnCss, background: '#172554', color: '#84cc16', borderColor: '#84cc1688' },
        onclick: () => spec.onMidi()
      }, spec.midiLabel || '🎛️ MIDI'));
    }

    if (!this.activeManipulator && this.selectedObject && typeof globalThis.MaterialStudio3D !== 'undefined') {
      topRow.appendChild(this._makeEl('button', {
        style: { ...btnCss, background: '#2e1065', color: '#e9d5ff', borderColor: '#a855f788' },
        onclick: () => globalThis.MaterialStudio3D.openDialog(
          { THREE: this.app?.THREE, scene: this.app?.scene, renderer: this.app?.renderer, env: this.env },
          this.selectedObject
        )
      }, '🎨 Mat'));
    }

    const selObj = this.selectedObject;
    const owningRoot = this.findOwningRootGroup(selObj);
    const isUngrouped = Boolean(owningRoot && this.ungroupedGroups.has(owningRoot));
    const canUngroup = Boolean(selObj && (selObj.userData?.isCustomGroup || isUngrouped || (owningRoot && owningRoot.children.length > 0)));
    if (canUngroup && !selObj?.userData?.humanInstance) {
      topRow.appendChild(this._makeEl('button', {
        style: { ...btnCss, background: isUngrouped ? '#3b2412' : '#1b2434', color: '#fbbf24', borderColor: '#f59e0b66' },
        onclick: () => {
          const nextObj = this.ungroupOrToggleParts(selObj);
          const nextTitle = nextObj?.userData?.roomPropLabel || nextObj?.name || spec.title;
          this.showContextBar({ ...spec, title: `📦 ${nextTitle}` });
        }
      }, selObj.userData?.isCustomGroup ? '✂️ Dissolve' : (isUngrouped ? '🔒 Regroup' : '🔓 Parts')));
    }

    if (selObj && !selObj.userData?.humanInstance) {
      const inMulti = this.multiSelection.includes(selObj);
      topRow.appendChild(this._makeEl('button', {
        style: { ...btnCss, background: inMulti ? '#0e7490' : '#1e293b', color: '#cffafe', borderColor: '#22d3ee66' },
        title: 'Multi-select (or Ctrl/Cmd+Click)',
        onclick: () => {
          this.toggleMultiSelect(selObj);
          this.showContextBar(spec);
        }
      }, inMulti ? '✓ Multi' : '➕ Multi'));

      if (multiCount >= 2) {
        topRow.appendChild(this._makeEl('button', {
          style: { ...btnCss, background: '#854d0e', color: '#fef08a', borderColor: '#facc15' },
          onclick: () => {
            const grp = this.groupMultiSelection();
            if (grp) {
              this.attachManipulator(grp);
              this.showContextBar({ ...spec, title: `📦 ${grp.userData.roomPropLabel}` });
            }
          }
        }, `🔗 Group (${multiCount})`));
        topRow.appendChild(this._makeEl('button', {
          style: { ...btnCss, color: '#fca5a5' },
          onclick: () => {
            this.clearMultiSelection();
            this.showContextBar(spec);
          }
        }, 'Clear'));
      }
    }

    if (Array.isArray(spec.extras)) {
      for (const ex of spec.extras) {
        topRow.appendChild(this._makeEl('button', {
          style: { ...btnCss, ...(ex.style || {}) },
          onclick: () => ex.onClick()
        }, ex.label));
      }
    }

    topRow.appendChild(this._makeEl('button', {
      style: { ...btnCss, padding: '2px 6px', color: '#94a3b8', background: 'transparent', borderColor: 'transparent' },
      title: 'Dismiss',
      onclick: () => this.hideContextBar()
    }, '✕'));

    bar.appendChild(topRow);
    bar.style.display = 'flex';
  }

  hideContextBar() {
    if (this._ctxBarEl) this._ctxBarEl.style.display = 'none';
  }

  showToast(message, opts = {}) {
    if (message) this.onFeedback?.(message);
    if (!this.rootElement) return;

    if (!this._toastEl) {
      const el = this._makeEl('div', {
        style: {
          position: 'absolute',
          bottom: '64px',
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '6px 14px',
          borderRadius: '999px',
          background: 'rgba(9, 13, 22, 0.94)',
          border: '1.5px solid #00f2fe',
          color: '#e2e8f0',
          fontFamily: 'monospace',
          fontSize: '11px',
          fontWeight: 'bold',
          boxShadow: '0 8px 24px rgba(0,0,0,0.65), 0 0 14px rgba(0,242,254,0.25)',
          backdropFilter: 'blur(8px)',
          zIndex: '36',
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
          maxWidth: 'calc(100% - 32px)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          transition: 'opacity 0.2s ease'
        }
      });
      this.rootElement.appendChild(el);
      this._toastEl = el;
    }

    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
      this._toastTimer = null;
    }

    if (!message) {
      this._toastEl.style.opacity = '0';
      this._toastEl.style.display = 'none';
      return;
    }

    const tone = opts.tone || 'info';
    const colors = {
      info:      { border: '#38bdf8', text: '#e0f2fe' },
      tentative: { border: '#00f2fe', text: '#a5f3fc' },
      accudraw:  { border: '#34d399', text: '#a7f3d0' },
      success:   { border: '#10b981', text: '#6ee7b7' },
      warn:      { border: '#fbbf24', text: '#fde68a' }
    }[tone] || { border: '#38bdf8', text: '#e2e8f0' };

    this._toastEl.style.borderColor = colors.border;
    this._toastEl.style.color = colors.text;
    this._toastEl.textContent = message;
    this._toastEl.style.display = 'block';
    this._toastEl.style.opacity = '1';

    if (!opts.sticky) {
      const ms = opts.durationMs !== undefined ? Number(opts.durationMs) : 2600;
      this._toastTimer = setTimeout(() => {
        if (this._toastEl) {
          this._toastEl.style.opacity = '0';
          setTimeout(() => {
            if (this._toastEl && this._toastEl.style.opacity === '0') {
              this._toastEl.style.display = 'none';
            }
          }, 220);
        }
      }, ms);
    }
  }

  _initKeyScope() {
    if (this.keyScope || typeof globalThis.KeyCommandHandler === 'undefined' || typeof globalThis.PopupBox === 'undefined') {
      return this.keyScope || null;
    }
    const KCH = globalThis.KeyCommandHandler;
    KCH.init();
    globalThis.PopupBox.init();

    const dom = this.app?.renderer?.domElement;
    const scope = KCH.createScope('scene_interactor_' + Math.random().toString(36).slice(2, 8), {
      container: this.rootElement || dom,
      extraContainers: [dom].filter(Boolean),
      requireFocusOrHover: true,
      priority: 10
    });

    const isReady = () => Boolean(!this.accuDrawSlice?.isActive?.());

    const flyOrthoView = (axis) => {
      const cam = this.app?.camera;
      const ctrl = this.app?.controls;
      if (!cam || !ctrl || typeof CameraViewTools === 'undefined') return;
      const tgt = ctrl.target.clone();
      const dist = Math.max(0.8, Math.min(6.0, cam.position.distanceTo(tgt)));
      let pos;
      if (axis === 'top') pos = [tgt.x, Math.min(4.0, tgt.y + dist), tgt.z + 0.02];
      else if (axis === 'front') pos = [tgt.x, Math.max(0.4, tgt.y), Math.min(2.7, tgt.z + dist)];
      else pos = [Math.min(3.5, tgt.x + dist), Math.max(0.4, tgt.y), tgt.z];
      const fly = CameraViewTools.createFlyState(this.app.THREE, cam, ctrl, pos, tgt, { durationMs: 520 });
      if (fly) this.onFlyTo?.(null, { flyState: fly });
    };

    scope.addKeyCommand('top', '', 'camera top view over target', (type) => {
      if (type === 'command') { flyOrthoView('top'); return 'Top View'; }
      if (type === 'queryactive') return isReady();
    });
    scope.addKeyCommand('front', '', 'camera front view', (type) => {
      if (type === 'command') { flyOrthoView('front'); return 'Front View'; }
      if (type === 'queryactive') return isReady();
    });
    scope.addKeyCommand('side', '', 'camera side view', (type) => {
      if (type === 'command') { flyOrthoView('side'); return 'Side View'; }
      if (type === 'queryactive') return isReady();
    });

    const addCadCmd = (label, desc, toolName) => {
      scope.addKeyCommand('command', label, desc, (type) => {
        if (type === 'command') {
          if (this.selectCadToolFn) this.selectCadToolFn(toolName);
          else this.setCadTool(toolName);
          return toolName === 'orbit' ? 'Orbit Mode' : ('CAD: ' + toolName);
        }
        if (type === 'queryactive') return isReady();
      });
    };
    addCadCmd('rectangle', 'CR: Draw Rectangle (AccuDraw)', 'rectangle');
    addCadCmd('linear path', 'CL: Draw SmartLine / Path', 'path');
    addCadCmd('circle', 'CC: Draw Circle', 'circle');
    addCadCmd('arc', 'CA: Draw Arc', 'arc');
    addCadCmd('bezier', 'CB: Draw Bezier Curve', 'curve');
    addCadCmd('ca&psule', 'CP: Draw Capsule', 'capsule');
    addCadCmd('move', 'CM: CAD Move Element', 'move');
    addCadCmd('ro&tate', 'CT: CAD Rotate Element', 'rotate');
    addCadCmd('scale', 'CS: CAD Scale Element', 'scale');
    addCadCmd('delete', 'CD: CAD Delete Element', 'delete');
    addCadCmd('&orbit', 'CO: Exit CAD to View Mode', 'orbit');

    scope.addKeyCommand('&view', '&depth', 'VD: Set view depth pivot', (type) => {
      if (type === 'command') { this.armSetDepth(true); return 'Click 3D point'; }
      if (type === 'queryactive') return isReady();
    });
    scope.addKeyCommand('&view', '&center', 'VC: Fly camera to selected object', (type) => {
      if (type === 'command') {
        if (this.selectedObject) this.onFlyTo?.(this.selectedObject);
        return this.selectedObject ? 'Flying to object' : 'No object selected';
      }
      if (type === 'queryactive') return isReady() && Boolean(this.selectedObject);
    });
    scope.addKeyCommand('&view', '&reset transforms', 'VR: Reset all object transforms', (type) => {
      if (type === 'command') { this.restoreAllTransforms(); return 'Reset All'; }
      if (type === 'queryactive') return isReady();
    });

    if (this.onRegisterKeyCommands) {
      this.onRegisterKeyCommands(scope, this, isReady);
    }

    scope.addKeyCommand('ESCAPE', '', 'cancel tentative, disarm tool, or clear selection', (type) => {
      if (type === 'command') {
        if (this.pendingTentative) {
          this.pendingTentative = null;
          this.tentativeSnap?.hideReticle();
          this.showToast('↺ Cancelled Tentative Point', { tone: 'warn', durationMs: 1400 });
          return null;
        }
        this.pendingGroupSource = null;
        this.clearMultiSelection();
        if (!this.activeManipulator?.isDragging?.() && !this.activeManipulator?.isPlacing?.()) {
          this.detachManipulator();
        }
        if (this.pivotArmed) this.armSetDepth(false);
        if (this.flyInspectArmed) this.armFlyInspect(false);
        if (this.accuDrawActiveTool && this.accuDrawActiveTool !== 'orbit') {
          this.accuDrawMoveCmd?.reset?.();
          this.setCadTool('orbit');
        }
        this.hideContextBar();
        return null;
      }
      if (type === 'queryactive') {
        return Boolean(
          this.pendingTentative || this.pendingGroupSource || this.multiSelection.length ||
          this.activeManipulator || this.pivotArmed || this.flyInspectArmed ||
          (this.accuDrawActiveTool && this.accuDrawActiveTool !== 'orbit') ||
          this._ctxBarEl?.style?.display === 'flex'
        );
      }
    });

    scope.addKeyCommand('&keyboard shortcuts', '', 'show key commands', (type) => {
      if (type === 'command') {
        if (typeof globalThis.SmartDrawKeys !== 'undefined') {
          globalThis.SmartDrawKeys.showHelpDialog({ domElement: dom, keyScope: scope }, scope);
        } else {
          this.showToast('Shortcuts: T/F/S Views • C+R/L/C/A Draw • V+D/C/R View • LMB+RMB Tentative', { tone: 'info', durationMs: 4200 });
        }
        return null;
      }
      if (type === 'queryactive') return isReady();
    });

    scope.activate();
    this.keyScope = scope;
    return scope;
  }
  dispose() {
    this.detachManipulator();
    this.clearMultiSelection();
    if (this.multiSelectGroup?.parent) {
      this.multiSelectGroup.parent.remove(this.multiSelectGroup);
    }
    this.multiSelectGroup = null;
    if (this.transientOutlineFX) {
      this.transientOutlineFX.dispose();
      this.transientOutlineFX = null;
    }
    if (this.pivotMarkerObj) {
      this.pivotMarkerObj.dispose();
      this.pivotMarkerObj = null;
    }
    if (this.keyScope) {
      this.keyScope.destroy();
      this.keyScope = null;
    }
    if (this.accuDrawSlice) {
      try { this.accuDrawSlice.destroy(); } catch (e) {}
      this.accuDrawSlice = null;
    }
    for (const el of [this._ctxBarEl, this._accuMiniBarEl, this._toastEl]) {
      if (el && el.parentElement) el.parentElement.removeChild(el);
    }
    this._ctxBarEl = null;
    this._accuMiniBarEl = null;
    this._toastEl = null;
    for (const fn of this._cleanupFns.splice(0)) {
      try { fn(); } catch (e) {}
    }
  }

  async setCadTool(toolId = 'orbit', opts = {}) {
    const slice = (toolId !== 'orbit' || this.accuDrawSlice) ? await this.ensureAccuDrawObjectTools() : null;
    const isOrbit = toolId === 'orbit';
    const isObjTool = toolId === 'moveObj' || toolId === 'rotateObj' || toolId === 'copyObj';
    this.accuDrawActiveTool = isObjTool ? toolId : 'orbit';
    this.setCadToolState?.(Boolean(slice), toolId);

    if (slice) {
      if (isObjTool && this.selectedObject && this.app?.THREE) {
        const box = new this.app.THREE.Box3().setFromObject(this.selectedObject);
        if (!box.isEmpty()) {
          const ctr = box.getCenter(new this.app.THREE.Vector3());
          slice.setOrigin([ctr.x, box.min.y, ctr.z]);
        }
      }
      await slice.setTool(toolId);
      if (isOrbit) {
        this.accuDrawReturnToOrbitOnCommit = false;
        slice.setUiVisible?.(Boolean(opts.keepUiVisible));
        if (this.app?.controls) {
          this.app.controls._accuCadPaused = false;
          this.app.controls.enabled = true;
        }
      }
    }

    if (this._quickNavRefs?.accuBtn) {
      const on = isObjTool;
      this._quickNavRefs.accuBtn.style.background = on ? '#00f2fe' : '#161f2e';
      this._quickNavRefs.accuBtn.style.color = on ? '#050811' : '#00f2fe';
    }
    this.showAccuDrawMiniStrip(isObjTool);
    if (typeof opts.onToolChanged === 'function') opts.onToolChanged(toolId, slice);
    return slice;
  }

  setUiRefs(refs = {}) {
      if (refs.quickNavRefs) this._quickNavRefs = refs.quickNavRefs;
      if (refs.depthBtnEl) this._depthBtnEl = refs.depthBtnEl;
      if (refs.flyBtnEl) this._flyBtnEl = refs.flyBtnEl;
    }

  _captureSmartPlaneState() {
      const m = this.activeManipulator;
      if (!m) return null;
      const planeKey = m.planeFlipper?.activePlane || 'y';
      const planeMap = { y: 'top', z: 'front', x: 'side' };
      return {
        anchor: m._anchorWorld ? m._anchorWorld.clone() : null,
        planeKey,
        planeName: planeMap[planeKey] || 'top',
        frameMode: m.frame?.frameMode || this.preferredFrameMode || 'world',
        target: m.targetObject || this.selectedObject
      };
    }
}

globalThis.SceneObjectInteractor = SceneObjectInteractor;
if (typeof window !== 'undefined') window.SceneObjectInteractor = SceneObjectInteractor;
if (typeof module !== 'undefined' && module.exports) module.exports = SceneObjectInteractor;