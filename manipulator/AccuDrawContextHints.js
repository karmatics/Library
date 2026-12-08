/**
 * AccuDrawContextHints
 * Generic defaults + declarative tool/object hints
 * Extracted from Library/AccuDrawManipulator.js for modular loading.
 */

class AccuDrawContextHints {

  static normalize(rawHints = {}, targetObj = null) {
            const objHints = targetObj?.userData?.accuDrawHints || {};
            const h = { ...objHints, ...(rawHints || {}) };

            const allowTranslate = h.allowTranslate !== false;
            const allowRotate = h.allowRotate !== false;
            const allowScale = h.allowScale !== false;

            const baseModes = ['planeFlip', 'dial', 'scale'];
            const rawModes = Array.isArray(h.allowedModes) && h.allowedModes.length
              ? h.allowedModes.slice()
              : baseModes;
            const allowedModes = rawModes.filter((m) => {
              if (!allowRotate && m === 'dial') return false;
              if (!allowScale && m === 'scale') return false;
              if (!allowTranslate && m === 'axisGesture') return false;
              return true;
            });
            if (allowedModes.length === 0) allowedModes.push('planeFlip');

            const aliasPlane = (p) => {
              if (p === 'top') return 'y';
              if (p === 'front') return 'z';
              if (p === 'side') return 'x';
              return p;
            };

            const defaultPlane = h.defaultPlane ? aliasPlane(h.defaultPlane) : null;
            const rawBias = h.planeBias && typeof h.planeBias === 'object' ? { ...h.planeBias } : {};
            const planeBias = {};
            for (const [k, v] of Object.entries(rawBias)) {
              planeBias[aliasPlane(k)] = Number(v) || 0;
            }
            if (defaultPlane && planeBias[defaultPlane] === undefined) {
              planeBias[defaultPlane] = h.defaultPlaneBias !== undefined ? Number(h.defaultPlaneBias) : 0.65;
            }

            const allowedPlanes = Array.isArray(h.allowedPlanes) && h.allowedPlanes.length
              ? h.allowedPlanes.map(aliasPlane)
              : ['x', 'y', 'z'];

            const requestedMode = (h.mode === 'free3d' || h.mode === 'axisGesture') ? 'planeFlip' : h.mode;
            const mode = (requestedMode && allowedModes.includes(requestedMode))
              ? requestedMode
              : (allowedModes[0] || 'planeFlip');
            const surfaceKind = h.surfaceKind || ((defaultPlane === 'z' || defaultPlane === 'x') ? 'wall' : 'floor');
            const allowRimRotate = allowRotate && (h.allowRimRotate !== false);

            return {
              mode,
              allowedModes,
              frameMode: h.frameMode === 'local' ? 'local' : 'world',
              referenceObject: h.referenceObject !== undefined ? h.referenceObject : null,
              objectTarget: h.objectTarget !== undefined ? h.objectTarget : (targetObj || null),
              localBasis: h.localBasis || null,
              allowedPlanes,
              customPlanes: Array.isArray(h.customPlanes) ? h.customPlanes : null,
              planeProvider: typeof h.planeProvider === 'function' ? h.planeProvider : null,
              defaultPlane,
              planeBias,
              surfaceKind,
              autoFlipAfterDrag: Boolean(h.autoFlipAfterDrag),
              cycleAllOnTap: h.cycleAllOnTap !== undefined ? Boolean(h.cycleAllOnTap) : Boolean(h.planeProvider || h.customPlanes),
              allowTranslate,
              allowRotate,
              allowScale,
              allowRimRotate,
              canRotatePlane: typeof h.canRotatePlane === 'function' ? h.canRotatePlane : null,
              autoViewDepth: h.autoViewDepth !== false,
              gravityAware: Boolean(h.gravityAware),
              topUpOnSurface: h.topUpOnSurface !== undefined ? Boolean(h.topUpOnSurface) : Boolean(h.gravityAware && surfaceKind !== 'wall'),
              supportSurfaceRegistry: h.supportSurfaceRegistry || globalThis.SupportSurface3D?.shared || null,
              carrySupportedProps: h.carrySupportedProps !== false,
              onCarriedMoved: typeof h.onCarriedMoved === 'function' ? h.onCarriedMoved : null,
              showWidgetButtons: h.showWidgetButtons !== false,
              flashOutlineOnSelect: h.flashOutlineOnSelect !== false,
              hierarchyRoot: h.hierarchyRoot || null,
              lastPickedLeaf: h.lastPickedLeaf || null,
              onStepHierarchy: typeof h.onStepHierarchy === 'function' ? h.onStepHierarchy : null,
              onSelectHierarchyNode: typeof h.onSelectHierarchyNode === 'function' ? h.onSelectHierarchyNode : null,
              onGroupAction: typeof h.onGroupAction === 'function' ? h.onGroupAction : null,
              onMaterialAction: typeof h.onMaterialAction === 'function' ? h.onMaterialAction : null,
              onAccuDrawAction: typeof h.onAccuDrawAction === 'function' ? h.onAccuDrawAction : null,
              onFrameModeChanged: typeof h.onFrameModeChanged === 'function' ? h.onFrameModeChanged : null,
              env: h.env || null,
              allowedAxes: Array.isArray(h.allowedAxes) && h.allowedAxes.length ? h.allowedAxes : ['y', 'x', 'z'],
              preferredDurationMs: h.preferredDurationMs !== undefined ? h.preferredDurationMs : 28000,
              discRadius: h.discRadius !== undefined ? h.discRadius : 0.14,
              triadLength: h.triadLength !== undefined ? h.triadLength : 0.16,
              dialRadius: h.dialRadius !== undefined ? h.dialRadius : 0.22,
              dialAxis: h.dialAxis || 'y',
              multiAxisDial: Boolean(h.multiAxisDial),
              snapStep: h.snapStep !== undefined ? h.snapStep : 0.025,
              snapDeg: h.snapDeg !== undefined ? h.snapDeg : 15,
              snapScaleStep: h.snapScaleStep !== undefined ? h.snapScaleStep : 0.05,
              minScale: h.minScale !== undefined ? h.minScale : 0.20,
              maxScale: h.maxScale !== undefined ? h.maxScale : 4.5,
              allowNonUniformScale: h.allowNonUniformScale !== false,
              keepGrounded: Boolean(h.keepGrounded),
              groundY: h.groundY !== undefined ? h.groundY : null,
              bounds: h.bounds || null,
              hitPoint: h.hitPoint || null,
              autoScaleWithCamera: h.autoScaleWithCamera !== false,
              viewRadiusFraction: h.viewRadiusFraction !== undefined ? Number(h.viewRadiusFraction) : undefined,
              cameraScaleFactor: h.cameraScaleFactor !== undefined ? h.cameraScaleFactor : 0.125,
              minVisualScale: h.minVisualScale !== undefined ? h.minVisualScale : 0.15,
              maxVisualScale: h.maxVisualScale !== undefined ? h.maxVisualScale : 6.5,
              popToCursorOnDisc: h.popToCursorOnDisc === true,
              idleDismissSec: h.idleDismissSec !== undefined ? Number(h.idleDismissSec) : 0,
              handleHitsOnly: Boolean(h.handleHitsOnly),
              allowBodyDrag: h.handleHitsOnly ? false : (h.allowBodyDrag !== false),
              showHud: Boolean(h.showHud),
              hudTitle: h.hudTitle || targetObj?.userData?.roomPropLabel || targetObj?.name || 'SmartPlane',
              extraActions: Array.isArray(h.extraActions) ? h.extraActions : [],
              snapFn: typeof h.snapFn === 'function' ? h.snapFn : null,
              clampFn: typeof h.clampFn === 'function' ? h.clampFn : null,
              kinematics: h.kinematics || { type: 'free' },
              onDragStart: typeof h.onDragStart === 'function' ? h.onDragStart : null,
              onDragMove: typeof h.onDragMove === 'function' ? h.onDragMove : null,
              onDragEnd: typeof h.onDragEnd === 'function' ? h.onDragEnd : null,
              onPlaneChanged: typeof h.onPlaneChanged === 'function' ? h.onPlaneChanged : null,
              onModeChanged: typeof h.onModeChanged === 'function' ? h.onModeChanged : null,
              onDismiss: typeof h.onDismiss === 'function' ? h.onDismiss : null,
              onIdleDismiss: typeof h.onIdleDismiss === 'function' ? h.onIdleDismiss : null
            };
          }
}

globalThis.AccuDrawContextHints = AccuDrawContextHints;
if (typeof window !== 'undefined') window.AccuDrawContextHints = AccuDrawContextHints;
if (typeof module !== 'undefined' && module.exports) module.exports = AccuDrawContextHints;
