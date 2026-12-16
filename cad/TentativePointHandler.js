
class TentativePointHandler {
  static initStatics() {
    if (this._staticsInitialized) return;
    this._nonCadMeshEdgeGeometries = new Map();
    this._staticsInitialized = true;
  }

  static handleTentativePoint(controller, event) {
                  this.initStatics();
                  const canvas = controller.domElement;
                  const canvasRect = canvas.getBoundingClientRect();
                  if (canvasRect.width <= 0 || canvasRect.height <= 0) return;

                  const camera = controller.view.camera;
                  camera.updateMatrixWorld(true);
                  const mouse = new THREE.Vector2(
                    ((event.clientX - canvasRect.left) / canvasRect.width) * 2 - 1,
                    -((event.clientY - canvasRect.top) / canvasRect.height) * 2 + 1
                  );

                  const proj = new THREE.Vector3();
                  const candidates = [];
                  const seenPts = new Set();
                  const addCandidate = (cand) => {
                    if (!cand || !Array.isArray(cand.point) || cand.point.length < 3) return;
                    const k = `${cand.point[0].toFixed(4)}_${cand.point[1].toFixed(4)}_${cand.point[2].toFixed(4)}`;
                    if (seenPts.has(k)) return;
                    seenPts.add(k);
                    candidates.push(cand);
                  };

                  // Tier 0: All VISIBLE explicit CAD elements (LabeledPoints A/B/C, SoftLine Paths, Curves, Cross-Sections)
                  const activeCommand = controller.activeCommand;
                  const tempElement = activeCommand ? activeCommand.tempElement : null;
                  for (const el of (controller.cadElements || [])) {
                    const isSelfSnap = (el === tempElement && activeCommand && activeCommand.allowSelfSnap);
                    if (el === tempElement && !isSelfSnap) continue;
                    if (el.visible === false) continue;
                    if (!el?.threejsObject || (!el.threejsObject.visible && !isSelfSnap)) continue;
                    if (!Array.isArray(el.points) || el.points.length === 0) continue;

                    const res = this._findClosestVertexScreenSpace(controller, el, event.clientX, event.clientY, 40);
                    if (res && res.point) {
                      const lbl = el.type === 'point'
                        ? `Point ${el.label || el.name || ''}`
                        : (el.name ? `${el.name} ${res.label}` : (res.label || 'CAD Vertex'));
                      addCandidate({
                        tier: el.type === 'point' ? -1 : 0,
                        distSq: res.distSq,
                        element: el,
                        point: res.point.slice(),
                        label: lbl.trim(),
                        normal: null
                      });
                    }
                  }

                  // Tier 1: Explicit visible scene landmarks (e.g. TruckBlockout X=0 midline & feature points)
                  for (const lm of this._collectSceneLandmarks(controller)) {
                    proj.set(lm.point[0], lm.point[1], lm.point[2]).project(camera);
                    if (proj.z < -1 || proj.z > 1) continue;
                    const sx = (proj.x * 0.5 + 0.5) * canvasRect.width + canvasRect.left;
                    const sy = (1 - (proj.y * 0.5 + 0.5)) * canvasRect.height + canvasRect.top;
                    const d2 = (sx - event.clientX) ** 2 + (sy - event.clientY) ** 2;
                    if (d2 < 32 * 32) {
                      const lbl = lm.onMidline && !String(lm.label || '').toLowerCase().includes('midline')
                        ? `[Midline] ${lm.label || 'Point'}`
                        : (lm.label || 'Landmark');
                      addCandidate({
                        tier: 1,
                        distSq: lm.onMidline ? d2 * 0.85 : d2,
                        element: lm.element,
                        point: lm.point.slice(),
                        label: lbl,
                        normal: lm.normal || null
                      });
                    }
                  }

                  // Tier 2 / 3: Raycast ALL visible intersections (lines, Line2, wireframe overlays, blueprint & meshes)
                  const raycaster = new THREE.Raycaster();
                  const compassSize = controller.accuDraw?.options?.size || 1;
                  const lineThresh = Math.max(0.012, Math.min(0.10, 0.25 * compassSize));
                  raycaster.params.Line.threshold = lineThresh;
                  if (raycaster.params.Line2 !== undefined) {
                    raycaster.params.Line2.threshold = lineThresh;
                  }
                  raycaster.setFromCamera(mouse, camera);

                  const candidateObjects = this._getSnappableThreeObjects(controller);
                  const intersections = raycaster.intersectObjects(candidateObjects, true).filter((hit) => {
                    let cur = hit.object;
                    while (cur) {
                      if (!cur.visible) return false;
                      if (
                        (cur.userData?.isPickable === false && !cur.userData?.isWireframePassThrough) ||
                        cur.userData?.isWireCage ||
                        cur.userData?.isInspectorOverlay ||
                        cur.userData?.isInspectorHelper ||
                        cur.userData?.isCompassPart ||
                        cur.userData?.isTentativeMarker ||
                        cur.type === 'GridHelper'
                      ) {
                        return false;
                      }
                      cur = cur.parent;
                    }
                    return true;
                  });

                  for (const hit of intersections) {
                    const hitObj = hit.object;
                    let ownerEl = this._findOwnerElement(controller, hitObj);
                    if (ownerEl && ownerEl.visible === false) continue;
                    if (!ownerEl && (hitObj.isMesh || hitObj.isLine || hitObj.isLineSegments || hitObj.isLine2)) {
                      ownerEl = {
                        threejsObject: hitObj,
                        isExternalModel: true,
                        type: hitObj.isMesh ? 'mesh' : 'line',
                        points: []
                      };
                    }
                    if (!ownerEl) continue;

                    let norm = null;
                    if (hit.face && hitObj.isMesh) {
                      const wn = hit.face.normal.clone().transformDirection(hitObj.matrixWorld).normalize();
                      norm = [wn.x, wn.y, wn.z];
                    }

                    const isPassThrough = Boolean(hitObj.userData?.isWireframePassThrough || hitObj.userData?.isLayerOverlay);

                    if (hitObj.isLine || hitObj.isLineSegments || hitObj.isLine2) {
                      const lineSnap = this._extractSmartLineSnapPoint(hitObj, hit, camera, canvasRect, event.clientX, event.clientY);
                      if (lineSnap) {
                        addCandidate({
                          tier: isPassThrough ? 3 : 2,
                          distSq: hit.distance * hit.distance,
                          element: ownerEl,
                          point: lineSnap.point,
                          label: `${hitObj.userData?.partName || hitObj.name || 'Line'} ${lineSnap.label}`,
                          normal: norm
                        });
                      }
                    } else if (hitObj.isMesh) {
                      const smartSnap = this._extractSmartMeshSnapPoint(hitObj, hit, camera, canvasRect, event.clientX, event.clientY);
                      if (smartSnap) {
                        addCandidate({
                          tier: isPassThrough ? 4 : 3,
                          distSq: hit.distance * hit.distance,
                          element: ownerEl,
                          point: smartSnap.point,
                          label: `${hitObj.userData?.partName || hitObj.name || 'Mesh'} ${smartSnap.label}`,
                          normal: norm
                        });
                      }
                    }
                  }

                  candidates.sort((a, b) => (a.tier - b.tier) || (a.distSq - b.distSq));

                  if (candidates.length > 0) {
                    controller._tentativeMissCount = 0;
                    this._clearAllSnapPointsOverlay(controller);
                    this._clearTentativeMissMarker(controller);

                    const now = performance.now();
                    const prevClick = controller._tentativeCycleClick;
                    const sameSpot = Boolean(
                      prevClick &&
                      (now - prevClick.at) < 3500 &&
                      Math.hypot(event.clientX - prevClick.x, event.clientY - prevClick.y) <= 18
                    );

                    let idx = 0;
                    if (sameSpot && candidates.length > 1) {
                      idx = ((controller._tentativeCycleIdx || 0) + 1) % candidates.length;
                    }
                    controller._tentativeCycleIdx = idx;
                    controller._tentativeCycleClick = { x: event.clientX, y: event.clientY, at: now };

                    const chosen = candidates[idx];
                    this._updateHighlighting(controller, chosen.element, 0x00ffff);
                    controller._tentativeOriginalPoint = chosen.point.slice();
                    controller._tentativeNormal = chosen.normal;

                    const cycleTag = candidates.length > 1 ? ` [${idx + 1}/${candidates.length}]` : '';
                    this._showSnapBadge(controller, `${chosen.label}${cycleTag}`, controller._tentativeOriginalPoint);
                    this._updateTentativeMarker(controller, controller._tentativeOriginalPoint);
                    controller.refreshMousePosition();
                    return;
                  }

                  // Nothing valid snappable under the tentative click!
                  controller._tentativeCycleClick = null;
                  controller._tentativeCycleIdx = 0;
                  this._updateHighlighting(controller, null);
                  controller._tentativeOriginalPoint = null;
                  controller._tentativeNormal = null;
                  this._updateTentativeMarker(controller, null);

                  const now = performance.now();
                  const withinWindow = controller._lastTentativeMissAt && (now - controller._lastTentativeMissAt) < 2500;
                  controller._tentativeMissCount = withinWindow ? (controller._tentativeMissCount || 0) + 1 : 1;
                  controller._lastTentativeMissAt = now;

                  const missWorld = this._computeMissCursorWorld(controller, event);
                  if (missWorld) {
                    this._showTentativeMissMarker(controller, missWorld);
                  }

                  if (controller._tentativeMissCount >= 2) {
                    const count = this._showAllAvailableSnapPoints(controller);
                    this._showMissBadge(controller, count > 0
                      ? `No point under cursor — showing ${count} snap points`
                      : 'No snap points found in scene');
                  } else {
                    this._showMissBadge(controller, 'No snap point there (tap again to show all)');
                  }

                  controller.refreshMousePosition();
                }
  // NEW: Helper to find elements by checking distance to their line segments in 2D

  static _collectCandidateObjects(controller) {
    const candidateObjects = [];
    const activeCommand = controller.activeCommand;

    controller.view.scene.traverse((child) => {
      // Basic visibility and pickability check
      if (
        (child.isMesh || child.isLine) &&
        child.userData.isPickable !== false
      ) {
        // --- NEW LOGIC for Self-Snapping ---
        // Check if this child belongs to the tempElement of the active command.
        if (
          activeCommand &&
          activeCommand.tempElement &&
          activeCommand.tempElement.threejsObject
        ) {
          let isPartOfTempElement = false;
          activeCommand.tempElement.threejsObject.traverse((c) => {
            if (c === child) isPartOfTempElement = true;
          });

          // If it is part of the temp element and self-snapping is disallowed, skip it.
          if (isPartOfTempElement && activeCommand.allowSelfSnap === false) {
            return; // Skips this child, doesn't add it to candidates.
          }
        }
        candidateObjects.push(child);
      }
    });
    return candidateObjects;
  }

  static _processIntersection(controller, intersection, pickedObject) {
    let pickedElement = null;
    let tentativePoint = null;

    const cadElements = controller.cadElements || [];

    for (const el of cadElements) {
      if (!el.threejsObject) continue;

      let found = false;
      el.threejsObject.traverse((child) => {
        if (child === pickedObject) found = true;
      });
      if (found) {
        pickedElement = el;
        break;
      }
    }

    if (
      pickedElement &&
      pickedElement.points &&
      pickedElement.points.length > 0
    ) {
      let closestDistance = Infinity;
      const closestVertex = new THREE.Vector3();
      const tempVertex = new THREE.Vector3();

      pickedElement.points.forEach((pt) => {
        tempVertex.set(pt[0], pt[1], pt[2]);
        const distance = tempVertex.distanceTo(intersection.point);
        if (distance < closestDistance) {
          closestDistance = distance;
          closestVertex.copy(tempVertex);
        }
      });

      tentativePoint = [closestVertex.x, closestVertex.y, closestVertex.z];
    } else {
      pickedElement = {
        threejsObject: pickedObject,
        type: pickedObject.type.toLowerCase(),
      };

      if (pickedObject.isLine) {
        const geometry = pickedObject.geometry;
        if (
          geometry &&
          geometry.isBufferGeometry &&
          geometry.attributes.position
        ) {
          const positions = geometry.attributes.position.array;
          let closestDistance = Infinity;
          const closestVertex = new THREE.Vector3();
          const tempVertex = new THREE.Vector3();

          for (let i = 0; i < positions.length; i += 3) {
            tempVertex.set(positions[i], positions[i + 1], positions[i + 2]);
            tempVertex.applyMatrix4(pickedObject.matrixWorld);
            const distance = tempVertex.distanceTo(intersection.point);
            if (distance < closestDistance) {
              closestDistance = distance;
              closestVertex.copy(tempVertex);
            }
          }
          tentativePoint = [closestVertex.x, closestVertex.y, closestVertex.z];
        } else {
          tentativePoint = [
            intersection.point.x,
            intersection.point.y,
            intersection.point.z,
          ];
        }
      } else if (pickedObject.isMesh) {
        tentativePoint = null;
      } else {
        tentativePoint = [
          intersection.point.x,
          intersection.point.y,
          intersection.point.z,
        ];
      }
    }

    return [pickedElement, tentativePoint];
  }

  static _findClosestPointOnLineGeometry(lineGeometry, point) {
    if (!lineGeometry || !lineGeometry.attributes.position) return null;

    const positions = lineGeometry.attributes.position.array;
    let minDistance = Infinity;
    let closestPoint = null;

    for (let i = 0; i < positions.length - 3; i += 6) {
      const p1 = new THREE.Vector3(
        positions[i],
        positions[i + 1],
        positions[i + 2]
      );
      const p2 = new THREE.Vector3(
        positions[i + 3],
        positions[i + 4],
        positions[i + 5]
      );

      const v = p2.clone().sub(p1);
      const w = point.clone().sub(p1);
      const vLengthSquared = v.dot(v);
      if (vLengthSquared === 0) continue;

      const t = Math.max(0, Math.min(1, w.dot(v) / vLengthSquared));
      const projPoint = p1.clone().add(v.clone().multiplyScalar(t));
      const distance = point.distanceTo(projPoint);

      if (distance < minDistance) {
        minDistance = distance;
        closestPoint = projPoint;
      }
    }

    return closestPoint;
  }

  static _updateHighlighting(controller, pickedElement, color = 0xffff00) {
    if (
      controller._highlightedElement &&
      controller._highlightedElement !== pickedElement
    ) {
      HighlightUtilities.removeHighlight(controller._highlightedElement);
    }

    if (pickedElement) {
      // Re-apply highlight if element changed OR color changed
      // (Simple way: just always re-apply if picked)
      HighlightUtilities.applyHighlight(pickedElement, color);
    }

    controller._highlightedElement = pickedElement;
  }

  static _updateTentativeMarker(controller, tentativePoint) {
    if (controller.tentativeMarker) {
      controller.view.scene.remove(controller.tentativeMarker);
      controller.tentativeMarker = null;
    }
    if (controller.tentativeProjectionLine) {
      controller.view.scene.remove(controller.tentativeProjectionLine);
      controller.tentativeProjectionLine = null;
    }

    if (!tentativePoint) {
      if (!controller._tentativeTimeout) {
        controller._tentativeTimeout = setTimeout(
          () => this._clearTentativePoint(controller),
          2000
        );
      }
      return;
    }

    if (controller._tentativeTimeout) {
      clearTimeout(controller._tentativeTimeout);
      controller._tentativeTimeout = null;
    }

    controller.tentativeMarker = this._createTentativeMarker(
      controller,
      tentativePoint
    );
    controller.view.scene.add(controller.tentativeMarker);

    // This is where the Z-lock projection happens, AFTER the 3D snap.
    if (controller.zPlaneLocked) {
      const planeNormal = controller.rotationMatrix[2];
      const projectedPoint = this._projectPointOntoPlane(
        tentativePoint,
        controller.origin,
        planeNormal
      );
      controller._tentativeProjectedPoint = projectedPoint; // Store the projected point
      controller.tentativeProjectionLine = this._createProjectionLine(
        tentativePoint,
        projectedPoint
      );
      controller.view.scene.add(controller.tentativeProjectionLine);
    } else {
      controller._tentativeProjectedPoint = null;
    }
  }

  static _createTentativeMarker(controller, position) {
        const group = new THREE.Group();
        if (position) {
          if (typeof position.x === 'number') group.position.copy(position);
          else if (Array.isArray(position)) group.position.set(...position);
        }
        group.userData.isPickable = false;
        group.userData.isTentativeMarker = true;
        group.userData.isActive = true;
        group.renderOrder = 99999;

        // Clean classic 3-axis perpendicular white hairline reticle (X, Y, Z) with gentle pulse
        const material = new THREE.LineBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.96,
          depthTest: false,
          depthWrite: false
        });

        const axes = [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1]
        ];
        const arms = axes.map(([ax, ay, az]) => {
          const geo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(ax * 0.25, ay * 0.25, az * 0.25),
            new THREE.Vector3(ax * 1.0, ay * 1.0, az * 1.0)
          ]);
          const line = new THREE.Line(geo, material);
          line.userData.isPickable = false;
          line.userData.isTentativeMarker = true;
          line.renderOrder = 99999;
          group.add(line);
          return line;
        });

        if (controller.rotationMatrix && Array.isArray(controller.rotationMatrix) && controller.rotationMatrix.length === 3) {
          const rm = controller.rotationMatrix;
          const m = new THREE.Matrix4().makeBasis(
            new THREE.Vector3(...rm[0]),
            new THREE.Vector3(...rm[1]),
            new THREE.Vector3(...rm[2])
          );
          group.setRotationFromMatrix(m);
        }

        const startTime = performance.now();
        const cam = controller.view?.camera;
        const dom = controller.domElement;

        const updateScreenScaleAndPulse = () => {
          if (!group.userData.isActive) return;
          if (group.parent === null && performance.now() - startTime > 120) return;

          const elapsed = (performance.now() - startTime) / 1000;
          const pulse = 0.85 + 0.30 * ((Math.sin(elapsed * 5.2) + 1) * 0.5);

          let screenWorldUnit = 0.02;
          if (cam) {
            const dist = cam.position.distanceTo(group.position);
            const fovRad = ((cam.fov || 50) * Math.PI) / 180;
            const viewH = 2 * dist * Math.tan(fovRad * 0.5);
            const pxH = dom?.clientHeight || window.innerHeight || 720;
            // Keep arm span ~16px on screen at any zoom distance
            screenWorldUnit = Math.max(0.001, (viewH / Math.max(200, pxH)) * 16);
          }

          group.scale.setScalar(screenWorldUnit * pulse);
          arms.forEach((a) => { a.renderOrder = 99999; });
          requestAnimationFrame(updateScreenScaleAndPulse);
        };

        updateScreenScaleAndPulse();
        return group;
      }
  static _projectPointOntoPlane(point, planeOrigin, planeNormal) {
    const toPoint = [
      point[0] - planeOrigin[0],
      point[1] - planeOrigin[1],
      point[2] - planeOrigin[2],
    ];
    const dist =
      toPoint[0] * planeNormal[0] +
      toPoint[1] * planeNormal[1] +
      toPoint[2] * planeNormal[2];
    return [
      point[0] - dist * planeNormal[0],
      point[1] - dist * planeNormal[1],
      point[2] - dist * planeNormal[2],
    ];
  }

  static _createProjectionLine(originalPoint, projectedPoint) {
    const material = new THREE.LineBasicMaterial({
      color: 0xcccccc,
      linewidth: 1,
      opacity: 0.7,
      transparent: true,
    });
    const points = [
      new THREE.Vector3(...originalPoint),
      new THREE.Vector3(...projectedPoint),
    ];
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const line = new THREE.Line(geometry, material);
    line.userData.isPickable = false;
    return line;
  }

  static _clearTentativePoint(controller, suppressRefresh = false) {
        if (controller.tentativeMarker) {
          controller.tentativeMarker.userData.isActive = false;
          controller.view.scene.remove(controller.tentativeMarker);
          controller.tentativeMarker.traverse((obj) => {
            obj.geometry?.dispose?.();
            obj.material?.dispose?.();
          });
          controller.tentativeMarker = null;
        }
        if (controller.tentativeProjectionLine) {
          controller.view.scene.remove(controller.tentativeProjectionLine);
          controller.tentativeProjectionLine = null;
        }
        this._clearTentativeMissMarker(controller);
        this._clearAllSnapPointsOverlay(controller);
        if (controller._highlightedElement) {
          HighlightUtilities.removeHighlight(controller._highlightedElement);
          controller._highlightedElement = null;
        }
        controller._tentativeOriginalPoint = null;
        controller._tentativeProjectedPoint = null;
        controller._tentativeNormal = null;

        if (controller._tentativeTimeout) {
          clearTimeout(controller._tentativeTimeout);
          controller._tentativeTimeout = null;
        }
        if (!suppressRefresh) {
          controller.refreshMousePosition();
        }
      }
  static _findOwnerElement(controller, hitObject) {
    // Iterate through CAD elements to find which one owns the visual object
    for (const el of controller.cadElements) {
      if (!el.threejsObject) continue;

      // Direct match check
      if (el.threejsObject === hitObject) return el;

      // Descendant check (if threejsObject is a Group)
      let isDescendant = false;
      el.threejsObject.traverse((child) => {
        if (child === hitObject) {
          isDescendant = true;
        }
      });

      if (isDescendant) {
        return el;
      }
    }
    return null;
  }

  static _findSnapPointOnElement(element, intersectionPoint) {
    if (element.points && element.points.length > 0) {
      let closestDistance = Infinity;
      const closestVertex = new THREE.Vector3();
      const tempVertex = new THREE.Vector3();

      element.points.forEach((pt) => {
        tempVertex.set(pt[0], pt[1], pt[2]);
        // If the element's three.js object is transformed, we must apply that transform to its points
        if (element.threejsObject && element.threejsObject.matrixWorld) {
          tempVertex.applyMatrix4(element.threejsObject.matrixWorld);
        }
        const distance = tempVertex.distanceTo(intersectionPoint);
        if (distance < closestDistance) {
          closestDistance = distance;
          closestVertex.copy(tempVertex);
        }
      });

      return [closestVertex.x, closestVertex.y, closestVertex.z];
    }
    return null; // No snap points on this element
  }

  static _getSnappableThreeObjects(controller) {
          const snappableObjects = [];
          const activeCommand = controller.activeCommand;
          const tempElement = activeCommand ? activeCommand.tempElement : null;
          const previewShape = activeCommand ? activeCommand.previewShape : null;

          controller.cadElements.forEach((element) => {
            const isSelfSnap = (element === tempElement && activeCommand && activeCommand.allowSelfSnap);
            if (element === tempElement && !isSelfSnap) return;
            if (element.threejsObject) {
              if (isSelfSnap || (!element.isTemporary && element.threejsObject.visible)) {
                snappableObjects.push(element.threejsObject);
              }
            }
          });

          if (typeof ModelLoader !== 'undefined' && ModelLoader.currentModel) {
            snappableObjects.push(ModelLoader.currentModel);
          }

          const isPreviewDescendant = (obj) => {
            if (!previewShape) return false;
            let cur = obj;
            while (cur) {
              if (cur === previewShape) return true;
              cur = cur.parent;
            }
            return false;
          };

          if (controller.view && controller.view.scene) {
            controller.view.scene.traverse((child) => {
              if (
                (child.isMesh || child.isLine || child.isLineSegments) &&
                child.visible &&
                child.type !== 'GridHelper' &&
                (child.userData.isPickable !== false || child.userData.isWireframePassThrough) &&
                !child.userData.isCompassPart &&
                !child.userData.isTentativeMarker &&
                !isPreviewDescendant(child) &&
                !snappableObjects.includes(child)
              ) {
                snappableObjects.push(child);
              }
            });
          }

          return snappableObjects;
        }
  static _findClosestSnapPoint(controller, intersectionPoint) {
    let closestDistanceSq = Infinity;
    let bestSnap = null;

    // Using a world-space threshold that scales with the compass size. This is a simple but effective approach.
    const snapRadius = (controller.originMarker?.options.size || 1.0) * 0.25;
    const snapRadiusSq = snapRadius * snapRadius;

    const activeCommand = controller.activeCommand;
    const tempElement = activeCommand ? activeCommand.tempElement : null;

    for (const element of controller.cadElements) {
      if (element === tempElement && !activeCommand.allowSelfSnap) {
        continue;
      }

      if (element.points && element.points.length > 0) {
        for (let i = 0; i < element.points.length; i++) {
          const pt3D = element.points[i];
          const dx = pt3D[0] - intersectionPoint.x;
          const dy = pt3D[1] - intersectionPoint.y;
          const dz = pt3D[2] - intersectionPoint.z;
          const distSq = dx * dx + dy * dy + dz * dz;

          if (distSq < closestDistanceSq) {
            closestDistanceSq = distSq;
            if (distSq < snapRadiusSq) {
              // Check if it's within our snap radius
              bestSnap = {
                point: pt3D,
                ownerElement: element,
                index: i,
                worldDist: Math.sqrt(distSq),
              };
            }
          }
        }
      }
    }
    return bestSnap;
  }

  static _findClosestVertexOnElement(element, intersectionPoint) {
    if (!element.points || element.points.length === 0) {
      return null;
    }

    let closestDistSq = Infinity;
    let closestVertex = null;
    let closestIndex = -1;

    const intersectionVec3 = new THREE.Vector3(
      intersectionPoint.x,
      intersectionPoint.y,
      intersectionPoint.z
    );
    const tempVertexVec3 = new THREE.Vector3();

    for (let i = 0; i < element.points.length; i++) {
      const pt = element.points[i];
      // Ensure point is valid
      if (!Array.isArray(pt) || pt.length < 3) continue;

      tempVertexVec3.set(pt[0], pt[1], pt[2]);

      // We calculate distance from the *Intersection Point* on the element surface
      // to the *Control Vertex* (which might be floating if rounded).
      const distSq = intersectionVec3.distanceToSquared(tempVertexVec3);

      if (distSq < closestDistSq) {
        closestDistSq = distSq;
        closestVertex = pt;
        closestIndex = i;
      }
    }

    if (closestVertex) {
      return {
        point: closestVertex,
        index: closestIndex,
        distance: Math.sqrt(closestDistSq),
      };
    }
    return null;
  }

  static _findClosestVertexGlobal(controller, raycaster, threshold) {
    let bestDist = threshold;
    let bestResult = null;

    const activeCommand = controller.activeCommand;
    const tempElement = activeCommand ? activeCommand.tempElement : null;

    for (const el of controller.cadElements) {
      // Skip invisible or unselectable or missing points
      if (!el.points || !el.threejsObject || !el.threejsObject.visible)
        continue;

      // Skip self-snap if disabled
      if (el === tempElement && !activeCommand.allowSelfSnap) continue;

      for (const pt of el.points) {
        if (!Array.isArray(pt)) continue;
        const vec = new THREE.Vector3(pt[0], pt[1], pt[2]);

        // Distance from the ray (infinite line) to the point
        const dist = raycaster.ray.distanceToPoint(vec);

        // Ensure point is in front of camera
        const vecToPoint = vec.clone().sub(raycaster.ray.origin);
        const dot = vecToPoint.dot(raycaster.ray.direction);

        if (dot > 0 && dist < bestDist) {
          bestDist = dist;
          bestResult = { element: el, point: pt, dist: dist };
        }
      }
    }
    return bestResult;
  }

  static _findClosestVertexScreenSpace(controller, element, clientX, clientY, maxRadiusPx = 38) {
          if (!element.points || element.points.length === 0) return null;

          const camera = controller.view.camera;
          const canvas = controller.domElement;
          const rect = canvas.getBoundingClientRect();
          camera.updateMatrixWorld(true);

          const toScreen = (pt) => {
            if (!Array.isArray(pt) || pt.length < 3) return null;
            const v = new THREE.Vector3(pt[0], pt[1], pt[2]).project(camera);
            if (v.z < -1 || v.z > 1) return null;
            return {
              x: (v.x * 0.5 + 0.5) * rect.width + rect.left,
              y: (1 - (v.y * 0.5 + 0.5)) * rect.height + rect.top
            };
          };

          let closestDistSq = maxRadiusPx * maxRadiusPx;
          let closestPt = null;
          let closestLabel = null;

          // 1. Direct vertex & midpoint proximity check
          for (let i = 0; i < element.points.length; i++) {
            const s = toScreen(element.points[i]);
            if (s) {
              const d2 = (s.x - clientX) ** 2 + (s.y - clientY) ** 2;
              if (d2 < closestDistSq) {
                closestDistSq = d2;
                closestPt = element.points[i];
                closestLabel = (i === 0 || i === element.points.length - 1) ? 'Endpoint' : 'Vertex';
              }
            }
            if (i < element.points.length - 1) {
              const a = element.points[i];
              const b = element.points[i + 1];
              if (Array.isArray(a) && Array.isArray(b)) {
                const mid = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, ((a[2] || 0) + (b[2] || 0)) * 0.5];
                const sm = toScreen(mid);
                if (sm) {
                  const d2m = (sm.x - clientX) ** 2 + (sm.y - clientY) ** 2;
                  if (d2m < closestDistSq * 0.85) {
                    closestDistSq = d2m;
                    closestPt = mid;
                    closestLabel = 'Midpoint';
                  }
                }
              }
            }
          }

          // 2. Segment-near-end jump: if user clicks near a line segment, jump to its closest endpoint/vertex!
          if (element.points.length >= 2) {
            let segBestD2 = 30 * 30;
            let segBestPt = null;
            let segBestLabel = null;
            const segCount = element.closed ? element.points.length : element.points.length - 1;
            for (let i = 0; i < segCount; i++) {
              const a = element.points[i];
              const b = element.points[(i + 1) % element.points.length];
              const sa = toScreen(a);
              const sb = toScreen(b);
              if (!sa || !sb) continue;
              const vx = sb.x - sa.x, vy = sb.y - sa.y;
              const len2 = vx * vx + vy * vy;
              if (len2 < 1e-4) continue;
              const t = Math.max(0, Math.min(1, ((clientX - sa.x) * vx + (clientY - sa.y) * vy) / len2));
              const px = sa.x + t * vx, py = sa.y + t * vy;
              const d2 = (px - clientX) ** 2 + (py - clientY) ** 2;
              if (d2 < segBestD2) {
                segBestD2 = d2;
                if (t <= 0.35) {
                  segBestPt = a;
                  segBestLabel = i === 0 ? 'Endpoint' : 'Vertex';
                } else if (t >= 0.65) {
                  segBestPt = b;
                  segBestLabel = (i + 1) === element.points.length - 1 ? 'Endpoint' : 'Vertex';
                } else {
                  segBestPt = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, ((a[2] || 0) + (b[2] || 0)) * 0.5];
                  segBestLabel = 'Midpoint';
                }
              }
            }
            if (segBestPt && (!closestPt || segBestD2 < closestDistSq * 0.7)) {
              closestPt = segBestPt;
              closestDistSq = Math.min(closestDistSq, segBestD2);
              closestLabel = segBestLabel;
            }
          }

          return closestPt ? { point: closestPt, distSq: closestDistSq, label: closestLabel } : null;
        }
  static _findClosestElementVertexScreenSpaceGlobal(
      controller,
      clientX,
      clientY,
      thresholdPx
    ) {
      const activeCommand = controller.activeCommand;
      const tempElement = activeCommand ? activeCommand.tempElement : null;

      let globalBestDistSq = thresholdPx * thresholdPx;
      let globalBest = null;

      for (const el of controller.cadElements) {
        const isSelfSnap = (el === tempElement && activeCommand && activeCommand.allowSelfSnap);

        // Filter: Must have visible object (or be the self-snappable element)
        if (!el.threejsObject || (!el.threejsObject.visible && !isSelfSnap)) continue;
        if (el === tempElement && !isSelfSnap) continue;

        const result = this._findClosestVertexScreenSpace(
          controller,
          el,
          clientX,
          clientY
        );

        if (result && result.distSq < globalBestDistSq) {
          globalBestDistSq = result.distSq;
          globalBest = { element: el, point: result.point };
        }
      }

      return globalBest;
    }

  static _findClosestElementByScreenSegments(
      controller,
      clientX,
      clientY,
      threshold
    ) {
      const camera = controller.view.camera;
      const canvas = controller.domElement;
      const rect = canvas.getBoundingClientRect();
      const activeCommand = controller.activeCommand;
      const tempElement = activeCommand ? activeCommand.tempElement : null;

      let bestElement = null;
      let bestDistSq = threshold * threshold; // Start within tolerance

      const v1 = new THREE.Vector3();
      const v2 = new THREE.Vector3();

      // Helper to project 3D -> Screen
      const toScreen = (vec) => {
        vec.project(camera);
        return {
          x: (vec.x * 0.5 + 0.5) * rect.width + rect.left,
          y: (1 - (vec.y * 0.5 + 0.5)) * rect.height + rect.top,
          z: vec.z, // Keep Z for clipping check
        };
      };

      // Distance from point (p) to line segment (v-w)
      const distToSegmentSq = (px, py, vx, vy, wx, wy) => {
        const l2 = (vx - wx) ** 2 + (vy - wy) ** 2;
        if (l2 === 0) return (px - vx) ** 2 + (py - vy) ** 2;
        let t = ((px - vx) * (wx - vx) + (py - vy) * (wy - vy)) / l2;
        t = Math.max(0, Math.min(1, t));
        return (
          (px - (vx + t * (wx - vx))) ** 2 + (py - (vy + t * (wy - vy))) ** 2
        );
      };

      for (const el of controller.cadElements) {
        const isSelfSnap = (el === tempElement && activeCommand && activeCommand.allowSelfSnap);

        // Filter: Must be visible and linear-ish (has points), or the self-snappable element
        if (
          !el.threejsObject ||
          (!el.threejsObject.visible && !isSelfSnap) ||
          !el.points ||
          el.points.length < 2
        )
          continue;
        if (el === tempElement && !isSelfSnap) continue;

        // Skip closed shapes like Rectangles if they are filled (Mesh check handled by Raycast)
        // But for Paths/Arcs, this is critical.

        const pts = el.points;
        for (let i = 0; i < pts.length - 1; i++) {
          v1.set(pts[i][0], pts[i][1], pts[i][2]);
          v2.set(pts[i + 1][0], pts[i + 1][1], pts[i + 1][2]);

          const s1 = toScreen(v1);
          const s2 = toScreen(v2);

          // Clip if behind camera
          if (s1.z > 1 || s2.z > 1 || s1.z < -1 || s2.z < -1) continue;

          const dSq = distToSegmentSq(clientX, clientY, s1.x, s1.y, s2.x, s2.y);

          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestElement = el;
          }
        }

        // For closed paths/loops, check last segment
        if (el.closed || el.type === 'rectangle' || el.type === 'circle') {
          // simplified check
          v1.set(
            pts[pts.length - 1][0],
            pts[pts.length - 1][1],
            pts[pts.length - 1][2]
          );
          v2.set(pts[0][0], pts[0][1], pts[0][2]);
          const s1 = toScreen(v1);
          const s2 = toScreen(v2);
          if (s1.z <= 1 && s2.z <= 1 && s1.z >= -1 && s2.z >= -1) {
            const dSq = distToSegmentSq(clientX, clientY, s1.x, s1.y, s2.x, s2.y);
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestElement = el;
            }
          }
        }
      }

      return bestElement;
    }

  static _collectObject3DSnapPoints(ownerElement, hitObject) {
            const pts = [];
            const customSrc = ownerElement?.controllerRef?.getSnapPoints
              ? ownerElement.controllerRef.getSnapPoints()
              : ownerElement?.threejsObject?.userData?.getSnapPoints?.();
            if (Array.isArray(customSrc)) {
              customSrc.forEach((sp) => {
                if (sp && Array.isArray(sp.point)) pts.push(sp);
              });
            }

            const root = ownerElement?.threejsObject;
            if (root) {
              const seenKeys = new Set(pts.map((p) => p.point.map((n) => n.toFixed(4)).join(',')));
              const addPt = (vec, label, kind = 'landmark') => {
                const arr = [vec.x, vec.y, vec.z];
                const k = arr.map((n) => n.toFixed(4)).join(',');
                if (!seenKeys.has(k)) {
                  seenKeys.add(k);
                  pts.push({ point: arr, label, kind });
                }
              };

              root.updateMatrixWorld(true);
              if (hitObject) {
                if (hitObject.geometry) {
                  if (!hitObject.geometry.boundingBox) hitObject.geometry.computeBoundingBox();
                  const bb = hitObject.geometry.boundingBox;
                  if (bb) {
                    const c = new THREE.Vector3();
                    bb.getCenter(c).applyMatrix4(hitObject.matrixWorld);
                    addPt(c, hitObject.name ? `${hitObject.name} Center` : 'Part Center', 'center');
                  }
                }
              }

              root.traverse((child) => {
                if (!child.visible || child.userData?.isPickable === false || child.userData?.isWireCage || child.userData?.isInspectorOverlay) return;
                if (child.isMesh || (child.isGroup && child !== root && child.children.length > 0)) {
                  const name = (child.name || '').toLowerCase();
                  if (name.includes('gear') || name.includes('axle') || name.includes('hub') || name.includes('joint') || name.includes('shaft') || name.includes('pivot') || name.includes('kingpin')) {
                    const wp = new THREE.Vector3(0, 0, 0).applyMatrix4(child.matrixWorld);
                    addPt(wp, child.name || 'Center', 'hub');
                  }
                }
              });

              const wholeBox = new THREE.Box3().setFromObject(root);
              if (!wholeBox.isEmpty()) {
                const wholeCenter = new THREE.Vector3();
                wholeBox.getCenter(wholeCenter);
                addPt(wholeCenter, `${ownerElement.label || 'Assembly'} Center`, 'center');
              }
            }
            return pts;
          }

  static _showSnapBadge(controller, label, worldPoint = null) {
              const parent = controller?.domElement?.parentElement;
              if (!parent || !label) return;
              let el = parent.querySelector('.ad-snap-badge');
              if (!el) {
                el = document.createElement('div');
                el.className = 'ad-snap-badge';
                el.style.cssText = 'position:absolute; bottom:18px; left:18px; z-index:135; pointer-events:none; padding:4px 10px; border-radius:999px; font-family:monospace; font-size:11px; font-weight:bold; transition:opacity 0.2s;';
                parent.appendChild(el);
              }
              el.style.background = 'rgba(8,28,42,0.92)';
              el.style.border = '1px solid #00f2fe';
              el.style.color = '#00f2fe';
              let coordTxt = '';
              if (Array.isArray(worldPoint) && worldPoint.length >= 3) {
                const logic = controller?.accuDrawLogic;
                const unit = logic?.unitLabel || 'm';
                const dec = unit === 'mm' ? 1 : (logic?.unitDecimals ?? 3);
                const fmtPt = typeof controller?.formatWorldPointForDisplay === 'function'
                  ? controller.formatWorldPointForDisplay(worldPoint)
                  : worldPoint.map(v => Number((logic ? logic.toDisplay('x', v) : v).toFixed(dec)));
                coordTxt = ` (${fmtPt.join(', ')} ${unit})`;
              }
              el.textContent = `⌖ Snap: ${label}${coordTxt}`;
              el.style.opacity = '1';
              clearTimeout(controller._snapBadgeTimer);
              controller._snapBadgeTimer = setTimeout(() => {
                if (el) el.style.opacity = '0';
              }, 2200);
            }

  static _collectSceneLandmarks(controller) {
        const out = [];
        const seen = new Set();
        const isVisibleChain = (obj) => {
          let cur = obj;
          while (cur) {
            if (cur.visible === false) return false;
            cur = cur.parent;
          }
          return true;
        };
        const pushAll = (elOrObj, list) => {
          if (!Array.isArray(list)) return;
          for (const lm of list) {
            if (!lm || !Array.isArray(lm.point) || lm.point.length < 3) continue;
            const k = lm.point.map(n => Number(n).toFixed(4)).join(',') + ':' + (lm.label || '');
            if (seen.has(k)) continue;
            seen.add(k);
            out.push({ element: elOrObj, ...lm });
          }
        };

        for (const el of (controller.cadElements || [])) {
          if (el?.visible === false) continue;
          if (!el?.threejsObject || !isVisibleChain(el.threejsObject) || el.isTemporary) continue;
          if (el.type === 'object3d' || el.type === 'point' || el.controllerRef?.getSnapPoints || el.threejsObject.userData?.getSnapPoints) {
            pushAll(el, this._collectObject3DSnapPoints(el, null));
          }
        }

        if (controller.view?.scene) {
          controller.view.scene.traverse((obj) => {
            if (!obj || !isVisibleChain(obj)) return;
            const fn = obj.userData?.getSnapPoints;
            if (typeof fn === 'function') {
              try {
                const list = fn();
                pushAll({ threejsObject: obj, isExternalModel: true, type: 'landmarkGroup', points: [] }, list);
              } catch (e) {}
            }
          });
        }
        return out;
      }
  static _extractSmartMeshSnapPoint(mesh, hitIntersection, camera, canvasRect, clientX, clientY) {
      const geo = mesh?.geometry;
      if (!geo || !hitIntersection) return null;
      mesh.updateMatrixWorld(true);
      let worldMat = mesh.matrixWorld;
      if (mesh.isInstancedMesh && hitIntersection.instanceId !== undefined) {
        const instMat = new THREE.Matrix4();
        mesh.getMatrixAt(hitIntersection.instanceId, instMat);
        worldMat = mesh.matrixWorld.clone().multiply(instMat);
      }

      const cands = [];
      const addWorld = (v, label) => cands.push({ v, label });
      const addLocal = (lx, ly, lz, label) => addWorld(new THREE.Vector3(lx, ly, lz).applyMatrix4(worldMat), label);

      if (geo.type === 'BoxGeometry') {
        if (!geo.boundingBox) geo.computeBoundingBox();
        const gb = geo.boundingBox;
        const n = hitIntersection.face?.normal;
        if (gb && !gb.isEmpty() && n) {
          const cx = (gb.min.x + gb.max.x) * 0.5;
          const cy = (gb.min.y + gb.max.y) * 0.5;
          const cz = (gb.min.z + gb.max.z) * 0.5;
          if (Math.abs(n.y) >= Math.abs(n.x) && Math.abs(n.y) >= Math.abs(n.z)) {
            const fy = n.y >= 0 ? gb.max.y : gb.min.y;
            [gb.min.x, gb.max.x].forEach(x => [gb.min.z, gb.max.z].forEach(z => addLocal(x, fy, z, 'Corner')));
            addLocal(cx, fy, cz, 'Face Center');
            addLocal(cx, fy, gb.min.z, 'Midpoint'); addLocal(cx, fy, gb.max.z, 'Midpoint');
            addLocal(gb.min.x, fy, cz, 'Midpoint'); addLocal(gb.max.x, fy, cz, 'Midpoint');
          } else if (Math.abs(n.x) >= Math.abs(n.y) && Math.abs(n.x) >= Math.abs(n.z)) {
            const fx = n.x >= 0 ? gb.max.x : gb.min.x;
            [gb.min.y, gb.max.y].forEach(y => [gb.min.z, gb.max.z].forEach(z => addLocal(fx, y, z, 'Corner')));
            addLocal(fx, cy, cz, 'Face Center');
          } else {
            const fz = n.z >= 0 ? gb.max.z : gb.min.z;
            [gb.min.x, gb.max.x].forEach(x => [gb.min.y, gb.max.y].forEach(y => addLocal(x, y, fz, 'Corner')));
            addLocal(cx, cy, fz, 'Face Center');
          }
        }
      } else if (geo.type === 'CylinderGeometry') {
        if (!geo.boundingBox) geo.computeBoundingBox();
        const gb = geo.boundingBox;
        const n = hitIntersection.face?.normal;
        if (gb && !gb.isEmpty() && n && Math.abs(n.y) > 0.7) {
          const cx = (gb.min.x + gb.max.x) * 0.5;
          const cz = (gb.min.z + gb.max.z) * 0.5;
          const fy = n.y > 0 ? gb.max.y : gb.min.y;
          addLocal(cx, fy, cz, 'Cap Center');
        }
      }

      const pos = geo.attributes?.position;
      if (pos && hitIntersection.face) {
        const vA = new THREE.Vector3().fromBufferAttribute(pos, hitIntersection.face.a).applyMatrix4(worldMat);
        const vB = new THREE.Vector3().fromBufferAttribute(pos, hitIntersection.face.b).applyMatrix4(worldMat);
        const vC = new THREE.Vector3().fromBufferAttribute(pos, hitIntersection.face.c).applyMatrix4(worldMat);
        addWorld(vA, 'Vertex');
        addWorld(vB, 'Vertex');
        addWorld(vC, 'Vertex');
        addWorld(vA.clone().add(vB).multiplyScalar(0.5), 'Edge Mid');
        addWorld(vB.clone().add(vC).multiplyScalar(0.5), 'Edge Mid');
        addWorld(vC.clone().add(vA).multiplyScalar(0.5), 'Edge Mid');
      }

      const proj = new THREE.Vector3();
      let best = null;
      let bestPx2 = 18 * 18;
      for (const c of cands) {
        proj.copy(c.v).project(camera);
        if (proj.z < -1 || proj.z > 1) continue;
        const sx = (proj.x * 0.5 + 0.5) * canvasRect.width + canvasRect.left;
        const sy = (1 - (proj.y * 0.5 + 0.5)) * canvasRect.height + canvasRect.top;
        const d2 = (sx - clientX) ** 2 + (sy - clientY) ** 2;
        if (d2 < bestPx2) {
          bestPx2 = d2;
          best = { point: [c.v.x, c.v.y, c.v.z], label: c.label };
        }
      }
      return best;
    }

  static _extractSmartLineSnapPoint(lineObj, hitIntersection, camera, canvasRect, clientX, clientY) {
          const geo = lineObj?.geometry;
          if (!geo) return null;
          lineObj.updateMatrixWorld(true);
          const worldMat = lineObj.matrixWorld;
          const cands = [];

          // Support BOTH standard BufferGeometry (attributes.position) AND Three.js Line2/LineGeometry (instanceStart/instanceEnd)!
          const instStart = geo.attributes?.instanceStart;
          const instEnd = geo.attributes?.instanceEnd;
          const pos = geo.attributes?.position;

          if (instStart && instEnd && instStart.count > 0) {
            const step = instStart.count > 400 ? Math.ceil(instStart.count / 400) : 1;
            for (let i = 0; i < instStart.count; i += step) {
              const va = new THREE.Vector3(instStart.getX(i), instStart.getY(i), instStart.getZ(i)).applyMatrix4(worldMat);
              const vb = new THREE.Vector3(instEnd.getX(i), instEnd.getY(i), instEnd.getZ(i)).applyMatrix4(worldMat);
              cands.push({ v: va, label: i === 0 ? 'Endpoint' : 'Vertex' });
              cands.push({ v: vb, label: i >= instStart.count - step ? 'Endpoint' : 'Vertex' });
              cands.push({ v: va.clone().add(vb).multiplyScalar(0.5), label: 'Midpoint' });
            }
          } else if (pos && pos.count > 0) {
            const step = pos.count > 600 ? Math.ceil(pos.count / 600) : 1;
            for (let i = 0; i < pos.count; i += step) {
              const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(worldMat);
              const tag = (i === 0 || i >= pos.count - step) ? 'Endpoint' : 'Vertex';
              cands.push({ v, label: tag });
            }
            if (hitIntersection?.index !== undefined && hitIntersection.index < pos.count) {
              const idx = hitIntersection.index;
              const va = new THREE.Vector3().fromBufferAttribute(pos, idx).applyMatrix4(worldMat);
              cands.push({ v: va, label: 'Vertex' });
              if (idx + 1 < pos.count) {
                const vb = new THREE.Vector3().fromBufferAttribute(pos, idx + 1).applyMatrix4(worldMat);
                cands.push({ v: vb, label: 'Vertex' });
                cands.push({ v: va.clone().add(vb).multiplyScalar(0.5), label: 'Midpoint' });
              }
            }
          }

          const proj = new THREE.Vector3();
          let best = null;
          let bestPx2 = 34 * 34;
          for (const c of cands) {
            proj.copy(c.v).project(camera);
            if (proj.z < -1 || proj.z > 1) continue;
            const sx = (proj.x * 0.5 + 0.5) * canvasRect.width + canvasRect.left;
            const sy = (1 - (proj.y * 0.5 + 0.5)) * canvasRect.height + canvasRect.top;
            const d2 = (sx - clientX) ** 2 + (sy - clientY) ** 2;
            if (d2 < bestPx2) {
              bestPx2 = d2;
              best = { point: [c.v.x, c.v.y, c.v.z], label: c.label };
            }
          }
          if (!best && hitIntersection?.point) {
            return {
              point: [hitIntersection.point.x, hitIntersection.point.y, hitIntersection.point.z],
              label: 'On Line'
            };
          }
          return best;
        }
  static _computeMissCursorWorld(controller, event) {
        if (!controller?.view?.camera || !controller?.domElement || typeof GeneratePoint === 'undefined') {
          return controller?._lastWorldPoint ? controller._lastWorldPoint.slice() : null;
        }
        const res = GeneratePoint.generate({
          clientPoint: [event.clientX, event.clientY],
          domElement: controller.domElement,
          size: [controller.domElement.clientWidth, controller.domElement.clientHeight],
          camera: controller.view.camera,
          origin: controller.origin || [0, 0, 0],
          planeNormal: controller.rotationMatrix?.[2] || [0, 1, 0],
          indexEnabled: false,
          rotationMatrix: controller.rotationMatrix || [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
        });
        return res?.originProjectedPoint || controller?._lastWorldPoint || null;
      }

  static _clearTentativeMissMarker(controller) {
        if (controller._tentativeMissMarker) {
          controller._tentativeMissMarker.userData.isActive = false;
          controller.view?.scene?.remove(controller._tentativeMissMarker);
          controller._tentativeMissMarker.traverse((obj) => {
            obj.geometry?.dispose?.();
            obj.material?.dispose?.();
          });
          controller._tentativeMissMarker = null;
        }
      }

  static _showTentativeMissMarker(controller, worldPt) {
        if (!controller?.view?.scene || !worldPt) return;
        this._clearTentativeMissMarker(controller);

        const grp = new THREE.Group();
        grp.position.set(worldPt[0], worldPt[1], worldPt[2]);
        grp.userData.isPickable = false;
        grp.userData.isTentativeMarker = true;
        grp.userData.isActive = true;
        grp.renderOrder = 99999;

        const mat = new THREE.LineBasicMaterial({
          color: 0xff4d6d,
          transparent: true,
          opacity: 0.95,
          depthTest: false,
          depthWrite: false
        });

        // Subtle glowing diagonal red X + outer ring
        const pts = [
          new THREE.Vector3(-0.7, -0.7, 0), new THREE.Vector3(0.7, 0.7, 0),
          new THREE.Vector3(-0.7, 0.7, 0), new THREE.Vector3(0.7, -0.7, 0)
        ];
        for (let i = 0; i < 20; i++) {
          const a0 = (i / 20) * Math.PI * 2;
          const a1 = ((i + 1) / 20) * Math.PI * 2;
          pts.push(
            new THREE.Vector3(Math.cos(a0) * 0.95, Math.sin(a0) * 0.95, 0),
            new THREE.Vector3(Math.cos(a1) * 0.95, Math.sin(a1) * 0.95, 0)
          );
        }
        const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), mat);
        line.userData.isPickable = false;
        line.userData.isTentativeMarker = true;
        line.renderOrder = 99999;
        grp.add(line);

        const cam = controller.view.camera;
        const dom = controller.domElement;
        const startTime = performance.now();

        controller.view.scene.add(grp);
        controller._tentativeMissMarker = grp;

        const tick = () => {
          if (!grp.userData.isActive) return;
          const elapsed = (performance.now() - startTime) / 1000;
          if (elapsed >= 0.75) {
            this._clearTentativeMissMarker(controller);
            return;
          }
          const fade = 1 - elapsed / 0.75;
          mat.opacity = 0.92 * fade;
          if (cam) {
            grp.quaternion.copy(cam.quaternion);
            const dist = cam.position.distanceTo(grp.position);
            const fovRad = ((cam.fov || 50) * Math.PI) / 180;
            const viewH = 2 * dist * Math.tan(fovRad * 0.5);
            const pxH = dom?.clientHeight || window.innerHeight || 720;
            const unit = Math.max(0.001, (viewH / Math.max(200, pxH)) * 12);
            grp.scale.setScalar(unit * (0.9 + elapsed * 0.5));
          }
          requestAnimationFrame(tick);
        };
        tick();
      }

  static _showMissBadge(controller, text) {
        const parent = controller?.domElement?.parentElement;
        if (!parent || !text) return;
        let el = parent.querySelector('.ad-snap-badge');
        if (!el) {
          el = document.createElement('div');
          el.className = 'ad-snap-badge';
          el.style.cssText = 'position:absolute; bottom:18px; left:18px; z-index:135; pointer-events:none; padding:4px 10px; border-radius:999px; font-family:monospace; font-size:11px; font-weight:bold; transition:opacity 0.2s;';
          parent.appendChild(el);
        }
        el.style.background = 'rgba(48, 12, 20, 0.92)';
        el.style.border = '1px solid #ff4d6d';
        el.style.color = '#ff8fa3';
        el.textContent = `✕ ${text}`;
        el.style.opacity = '1';
        clearTimeout(controller._snapBadgeTimer);
        controller._snapBadgeTimer = setTimeout(() => {
          if (el) el.style.opacity = '0';
        }, 2200);
      }

  static _clearAllSnapPointsOverlay(controller) {
        if (controller._allSnapPointsTimer) {
          clearTimeout(controller._allSnapPointsTimer);
          controller._allSnapPointsTimer = null;
        }
        if (controller._allSnapPointsOverlay) {
          controller._allSnapPointsOverlay.userData.isActive = false;
          controller.view?.scene?.remove(controller._allSnapPointsOverlay);
          controller._allSnapPointsOverlay.traverse((obj) => {
            obj.geometry?.dispose?.();
            if (obj.material) {
              obj.material.map?.dispose?.();
              obj.material.dispose?.();
            }
          });
          controller._allSnapPointsOverlay = null;
        }
      }

  static _showAllAvailableSnapPoints(controller) {
        if (!controller?.view?.scene) return 0;
        this._clearAllSnapPointsOverlay(controller);

        const posArr = [];
        const colArr = [];
        const seen = new Set();
        const pushPt = (pt, r, g, b) => {
          if (!Array.isArray(pt) || pt.length < 3) return;
          const k = `${pt[0].toFixed(4)},${pt[1].toFixed(4)},${pt[2].toFixed(4)}`;
          if (seen.has(k)) return;
          seen.add(k);
          posArr.push(pt[0], pt[1], pt[2]);
          colArr.push(r, g, b);
        };

        for (const lm of this._collectSceneLandmarks(controller)) {
          if (lm.onMidline) pushPt(lm.point, 0.0, 1.0, 0.67); // Mint green for Midline X=0
          else pushPt(lm.point, 0.0, 0.95, 1.0); // Cyan for scene landmarks
        }

        for (const el of (controller.cadElements || [])) {
          if (!el || el.isTemporary || !el.threejsObject?.visible) continue;
          if (Array.isArray(el.points)) {
            for (const pt of el.points) pushPt(pt, 0.98, 0.80, 0.08); // Gold for CAD element vertices
          }
        }

        const count = posArr.length / 3;
        if (count === 0) return 0;

        const c = document.createElement('canvas');
        c.width = 32; c.height = 32;
        const ctx = c.getContext('2d');
        const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
        grad.addColorStop(0.0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.45, 'rgba(255,255,255,0.92)');
        grad.addColorStop(0.70, 'rgba(255,255,255,0.28)');
        grad.addColorStop(1.0, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 32, 32);
        const tex = new THREE.CanvasTexture(c);

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));

        const mat = new THREE.PointsMaterial({
          size: 11,
          sizeAttenuation: false,
          map: tex,
          vertexColors: true,
          transparent: true,
          opacity: 0.95,
          depthTest: false,
          depthWrite: false
        });

        const ptsObj = new THREE.Points(geo, mat);
        ptsObj.name = 'AllAvailableSnapPointsOverlay';
        ptsObj.userData.isPickable = false;
        ptsObj.userData.isTentativeMarker = true;
        ptsObj.userData.isActive = true;
        ptsObj.renderOrder = 99998;

        controller.view.scene.add(ptsObj);
        controller._allSnapPointsOverlay = ptsObj;

        const startTime = performance.now();
        const fadeAnim = () => {
          if (!ptsObj.userData.isActive) return;
          const elapsed = (performance.now() - startTime) / 1000;
          if (elapsed >= 3.5) {
            this._clearAllSnapPointsOverlay(controller);
            return;
          }
          if (elapsed > 2.5) {
            mat.opacity = 0.95 * (1 - (elapsed - 2.5) / 1.0);
          }
          requestAnimationFrame(fadeAnim);
        };
        fadeAnim();

        return count;
      }
}
if (typeof window !== 'undefined') window.TentativePointHandler = TentativePointHandler;
globalThis.TentativePointHandler = TentativePointHandler;
