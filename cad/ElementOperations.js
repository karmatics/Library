
class ElementOperations {
  static initStatics() {
      if (this._staticsInitialized) return;
      this.materialSettings = { materialType: 'physical', metalness: 0.0, roughness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.1, removeTextures: true, color: null, scope: 'all' };
      this._staticsInitialized = true;
    }

  static deleteElement(element, cadElements) {
        if (!element) {
          console.warn('No valid element provided for deletion');
          return;
        }
        if (typeof element.dispose === 'function') {
          try { element.dispose(); } catch (e) {}
        }
        const threejsObject = element.threejsObject;
        if (threejsObject && threejsObject.parent) {
          threejsObject.parent.remove(threejsObject);
        }
        if (cadElements) {
          const index = cadElements.indexOf(element);
          if (index !== -1) cadElements.splice(index, 1);
        }
      }
  static wireframeElement(element, options = {}) {
      const defaultOptions = {
        showEdgesOnly: true,
        lineColor: 0xffffff,
        lineWidth: 1,
        preserveOriginal: false,
        opacity: 1.0,
      };
      const settings = { ...defaultOptions, ...options };

      if (!element || !element.threejsObject) {
        console.warn('No valid element provided for wireframe conversion');
        return;
      }

      const object = element.threejsObject;
      let wireframeCreated = false;

      function processObject(obj) {
        if (obj.type === 'Group' || obj.type === 'Object3D') {
          obj.children.forEach((child) => processObject(child));
        } else if (obj.type === 'Mesh') {
          if (settings.showEdgesOnly) {
            try {
              const edges = new THREE.EdgesGeometry(obj.geometry);
              const wireMaterial = new THREE.LineBasicMaterial({
                color: settings.lineColor,
                linewidth: settings.lineWidth,
                opacity: settings.opacity,
                transparent: settings.opacity < 1.0,
              });
              const line = new THREE.LineSegments(edges, wireMaterial);
              const parent = obj.parent;
              obj.updateWorldMatrix(true, false);
              const worldTransform = obj.matrixWorld.clone();

              if (parent) {
                parent.add(line);
                const parentWorldInverse = new THREE.Matrix4();
                parent.updateWorldMatrix(true, false);
                parentWorldInverse.copy(parent.matrixWorld).invert();
                const localMatrix = worldTransform
                  .clone()
                  .premultiply(parentWorldInverse);
                line.matrix.copy(localMatrix);
                line.matrix.decompose(line.position, line.quaternion, line.scale);
              } else {
                object.parent.add(line);
                line.matrix.copy(worldTransform);
                line.matrix.decompose(line.position, line.quaternion, line.scale);
              }

              line.matrixAutoUpdate = true;
              if (settings.preserveOriginal) {
                obj.visible = false;
              } else if (obj.parent) {
                obj.parent.remove(obj);
              }
              wireframeCreated = true;
            } catch (e) {
              console.error('Error creating wireframe:', e);
            }
          } else {
            try {
              obj.userData.originalMaterial = obj.material;
              obj.material = new THREE.MeshBasicMaterial({
                wireframe: true,
                color: settings.lineColor,
                opacity: settings.opacity,
                transparent: settings.opacity < 1.0,
              });
              wireframeCreated = true;
            } catch (e) {
              console.error('Error applying wireframe material:', e);
            }
          }
        }
      }

      try {
        processObject(object);
        if (!wireframeCreated) {
          console.warn('No meshes found to convert to wireframe');
        }
      } catch (e) {
        console.error('Error in wireframe conversion:', e);
      }
    }

  static applyMaterials(element, settings = {}) {
      this.initStatics();
      const mergedSettings = {
        ...ElementOperations.materialSettings,
        ...settings,
      };
      if (!element || !element.threejsObject) {
        console.warn('No valid element provided for material application');
        return;
      }

      const object = element.threejsObject;
      const color = mergedSettings.color
        ? new THREE.Color(parseInt(mergedSettings.color.replace('#', ''), 16))
        : new THREE.Color().setHSL(Math.random(), 1.0, 0.5);

      let targets = [];
      if (mergedSettings.scope === 'single') {
        if (object.isMesh) {
          targets = [object];
        } else {
          console.warn('Selected element is not a mesh for single scope');
          return;
        }
      } else {
        targets = [];
        object.traverse((child) => {
          if (child.isMesh) targets.push(child);
        });
      }

      targets.forEach((mesh) => {
        if (mesh.material) {
          let newMaterial;
          if (mergedSettings.materialType === 'physical') {
            newMaterial = new THREE.MeshPhysicalMaterial({});
          } else {
            newMaterial = new THREE.MeshStandardMaterial({});
          }

          const oldMaterial = mesh.material;
          mesh.material = newMaterial;
          if (oldMaterial.dispose) oldMaterial.dispose();

          if (mergedSettings.removeTextures) {
            for (let prop in newMaterial) {
              if (newMaterial[prop] instanceof THREE.Texture) {
                newMaterial[prop].dispose();
                newMaterial[prop] = null;
              }
            }
            newMaterial.envMap = null;
          }

          if (newMaterial.color) newMaterial.color.copy(color);
          if ('metalness' in newMaterial)
            newMaterial.metalness = mergedSettings.metalness;
          if ('roughness' in newMaterial)
            newMaterial.roughness = mergedSettings.roughness;
          if ('clearcoat' in newMaterial)
            newMaterial.clearcoat = mergedSettings.clearcoat || 0;
          if ('clearcoatRoughness' in newMaterial)
            newMaterial.clearcoatRoughness =
              mergedSettings.clearcoatRoughness || 0;
          newMaterial.needsUpdate = true;
        }
      });

      return targets.length > 0;
    }

  static bisectElement(element, a) {
      if (!element || !element.threejsObject) {
        console.warn('bisectElement: No valid element provided for bisecting');
        return null;
      }

      const threejsObject = element.threejsObject;

      if (!(threejsObject instanceof THREE.Mesh)) {
        console.error('bisectElement: threejsObject is not a THREE.Mesh');
        return null;
      }

      const originalGeometry = threejsObject.geometry;
      if (!(originalGeometry instanceof THREE.BufferGeometry)) {
        console.error('bisectElement: Expected a BufferGeometry');
        return null;
      }

      const positions = originalGeometry.attributes.position.array;
      const indices = originalGeometry.index
        ? originalGeometry.index.array
        : null;

      if (!indices) {
        console.error('bisectElement: Non-indexed BufferGeometry not supported');
        return null;
      }

      let newPositions = [];
      let newIndices = [];
      let vertexIndex = 0;
      const positionMap = new Map();

      for (let i = 0; i < originalGeometry.attributes.position.count; i++) {
        const x = positions[i * 3];
        if (x >= a) {
          positionMap.set(i, vertexIndex);
          newPositions.push(x, positions[i * 3 + 1], positions[i * 3 + 2]);
          vertexIndex++;
        }
      }

      for (let t = 0; t < indices.length / 3; t++) {
        const i0 = indices[t * 3];
        const i1 = indices[t * 3 + 1];
        const i2 = indices[t * 3 + 2];

        const p0 = [
          positions[i0 * 3],
          positions[i0 * 3 + 1],
          positions[i0 * 3 + 2],
        ];
        const p1 = [
          positions[i1 * 3],
          positions[i1 * 3 + 1],
          positions[i1 * 3 + 2],
        ];
        const p2 = [
          positions[i2 * 3],
          positions[i2 * 3 + 1],
          positions[i2 * 3 + 2],
        ];

        const onRight = [p0[0] >= a, p1[0] >= a, p2[0] >= a];
        const countOnRight = onRight.filter((b) => b).length;

        if (countOnRight === 3) {
          newIndices.push(
            positionMap.get(i0),
            positionMap.get(i1),
            positionMap.get(i2)
          );
        } else if (countOnRight === 2) {
          let leftIndex, rightIndex1, rightIndex2;
          let pLeft, pRight1, pRight2;
          if (!onRight[0]) {
            leftIndex = i0;
            rightIndex1 = i1;
            rightIndex2 = i2;
            pLeft = p0;
            pRight1 = p1;
            pRight2 = p2;
          } else if (!onRight[1]) {
            leftIndex = i1;
            rightIndex1 = i0;
            rightIndex2 = i2;
            pLeft = p1;
            pRight1 = p0;
            pRight2 = p2;
          } else {
            leftIndex = i2;
            rightIndex1 = i0;
            rightIndex2 = i1;
            pLeft = p2;
            pRight1 = p0;
            pRight2 = p1;
          }

          const p01 = [a, pLeft[1], pLeft[2]];
          const p02 = [a, pLeft[1], pLeft[2]];

          const p01Index = vertexIndex++;
          newPositions.push(...p01);
          const p02Index = vertexIndex++;
          newPositions.push(...p02);

          newIndices.push(
            p01Index,
            positionMap.get(rightIndex1),
            positionMap.get(rightIndex2)
          );
          newIndices.push(p01Index, positionMap.get(rightIndex2), p02Index);
        } else if (countOnRight === 1) {
          let rightIndex, leftIndex1, leftIndex2;
          let pRight, pLeft1, pLeft2;
          if (onRight[0]) {
            rightIndex = i0;
            leftIndex1 = i1;
            leftIndex2 = i2;
            pRight = p0;
            pLeft1 = p1;
            pLeft2 = p2;
          } else if (onRight[1]) {
            rightIndex = i1;
            leftIndex1 = i0;
            leftIndex2 = i2;
            pRight = p1;
            pLeft1 = p0;
            pLeft2 = p2;
          } else {
            rightIndex = i2;
            leftIndex1 = i0;
            leftIndex2 = i1;
            pRight = p2;
            pLeft1 = p0;
            pLeft2 = p1;
          }

          const p01 = [a, pRight[1], pRight[2]];
          const p02 = [a, pRight[1], pRight[2]];

          const p01Index = vertexIndex++;
          newPositions.push(...p01);
          const p02Index = vertexIndex++;
          newPositions.push(...p02);

          newIndices.push(p01Index, positionMap.get(rightIndex), p02Index);
        }
      }

      const newGeometry = new THREE.BufferGeometry();
      newGeometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(newPositions, 3)
      );
      if (newIndices.length > 0) {
        newGeometry.setIndex(
          new THREE.BufferAttribute(new Uint32Array(newIndices), 1)
        );
      }
      newGeometry.computeVertexNormals();

      const newMesh = new THREE.Mesh(newGeometry, threejsObject.material);

      newMesh.position.copy(threejsObject.position);
      newMesh.rotation.copy(threejsObject.rotation);
      newMesh.scale.copy(threejsObject.scale);
      newMesh.updateMatrix();

      const newElement = {
        threejsObject: newMesh,
      };

      return newElement;
    }

  static backupState(el) {
        if (!el) return null;
        if (el.type === 'path') {
          return {
            vertices: el.vertices.map(v => ({ point: [...v.point], radius: v.radius })),
            closed: el.closed
          };
        } else if (el.type === 'capsule') {
          return {
            start: [...el.start],
            end: [...el.end],
            radius: el.radius
          };
        } else if (el.type === 'rectangle') {
          return {
            start: [...el.start],
            end: [...el.end],
            rotationMatrix: el.rotationMatrix ? el.rotationMatrix.map(row => [...row]) : null
          };
        } else if (el.type === 'arc') {
          return {
            startPt: [...el.startPt],
            center: [...el.center],
            endPt: [...el.endPt]
          };
        } else if (el.type === 'curve') {
          return {
            controlPoints: el.controlPoints.map(p => [...p])
          };
        } else if (el.type === 'circle') {
          return {
            points: el.points.map(p => [...p])
          };
        } else if (el.type === 'object3d') {
          return {
            position: [...el.position],
            quaternion: [...el.quaternion],
            scale: [...el.scale]
          };
        }
        return null;
      }

  static ghostOriginal(el) {
          if (!el || !el.threejsObject) return;
          if (typeof HighlightUtilities !== 'undefined') {
            HighlightUtilities.removeHighlight(el);
          }
          el.threejsObject.traverse(child => {
            if (child.material) {
              if (!child.userData.originalMaterial) {
                child.userData.originalMaterial = child.material;
              }
              const cloneOne = (m) => {
                if (!m || typeof m.clone !== 'function') return m;
                const c = m.clone();
                c.transparent = true;
                c.opacity = 0.25;
                if (c.color) c.color.setHex(0x888888);
                return c;
              };
              child.material = Array.isArray(child.material)
                ? child.material.map(cloneOne)
                : cloneOne(child.material);
            }
          });
        }
  static restoreOriginal(el) {
        if (!el || !el.threejsObject) return;
        el.threejsObject.traverse(child => {
          if (child.userData.originalMaterial) {
            const ghostMat = child.material;
            child.material = child.userData.originalMaterial;
            delete child.userData.originalMaterial;
            if (ghostMat && ghostMat !== child.material) {
              if (Array.isArray(ghostMat)) ghostMat.forEach(m => m?.dispose?.());
              else ghostMat.dispose?.();
            }
          }
        });
        el.threejsObject.visible = true;
      }

  static disposeObject(object) {
        if (!object) return;
        object.traverse((child) => {
          if (child.geometry && !child.userData?._sharedGeometry) {
            child.geometry.dispose();
          }
          if (child.material) {
            if (Array.isArray(child.material)) {
              child.material.forEach((mat) => mat?.dispose?.());
            } else {
              child.material.dispose?.();
            }
          }
        });
      }

  static handleHover(controller, data) {
        const event = data.event;
        if (!event) return null;

        const canvasRect = controller.domElement.getBoundingClientRect();
        if (canvasRect.width <= 0 || canvasRect.height <= 0) return null;

        const mouse = new THREE.Vector2(
          ((event.clientX - canvasRect.left) / canvasRect.width) * 2 - 1,
          -((event.clientY - canvasRect.top) / canvasRect.height) * 2 + 1
        );

        const camera = controller.view.camera;
        const raycaster = new THREE.Raycaster();
        raycaster.params.Line.threshold = 0.15;
        raycaster.setFromCamera(mouse, camera);

        const candidates = [];
        controller.cadElements.forEach((el) => {
          if (el.threejsObject && el.threejsObject.visible && !el.isTemporary) {
            candidates.push(el.threejsObject);
          }
        });

        const intersections = raycaster.intersectObjects(candidates, true).filter((hit) => {
          let cur = hit.object;
          while (cur) {
            if (!cur.visible) return false;
            if (cur.userData?.isPickable === false || cur.userData?.isWireCage || cur.userData?.isInspectorOverlay || cur.userData?.isInspectorHelper || cur.userData?.isCompassPart) {
              return false;
            }
            cur = cur.parent;
          }
          return true;
        });
        let pickedElement = null;

        if (intersections.length > 0) {
          const hitObj = intersections[0].object;
          pickedElement = controller.cadElements.find(el => {
            let matches = false;
            if (el.threejsObject) {
              el.threejsObject.traverse(child => {
                if (child === hitObj) matches = true;
              });
            }
            return matches;
          });
        }
        return pickedElement;
      }

  static rebuildPermanentVisual(controller, el) {
          if (el.type === 'object3d') {
            if (typeof el.updateDimensions === 'function') el.updateDimensions();
            if (el.threejsObject && controller?.view?.scene && el.threejsObject.parent !== controller.view.scene) {
              controller.view.scene.add(el.threejsObject);
            }
            return;
          }

          if (el.type === 'point') {
            if (!el.threejsObject && typeof el.buildVisual === 'function') {
              el.buildVisual(globalThis.THREE);
            } else {
              el.updateDimensions?.();
            }
            if (el.threejsObject && controller?.view?.scene && el.threejsObject.parent !== controller.view.scene) {
              controller.view.scene.add(el.threejsObject);
            }
            return;
          }

          if (el.threejsObject) {
            controller.view.scene.remove(el.threejsObject);
            ElementOperations.disposeObject(el.threejsObject);
          }

          if (el.type === 'path') {
            const cmd = new DrawPathCommand(controller);
            cmd.tempElement = el;
            cmd.updatePermanentGeometry();
          } else if (el.type === 'capsule') {
            const cmd = new DrawCapsuleCommand(controller);
            cmd.tempElement = el;
            cmd.finalizeCapsule();
          } else if (el.type === 'rectangle') {
            const cmd = new DrawRectangleCommand(controller);
            cmd.tempElement = el;
            cmd.finalizeRectangle();
          } else if (el.type === 'arc') {
            ElementOperations.buildVisualArc(controller, el);
          } else if (el.type === 'curve') {
            ElementOperations.buildVisualCurve(controller, el);
          } else if (el.type === 'circle') {
            ElementOperations.buildVisualCircle(controller, el);
          }
        }
  static buildVisualArc(controller, el) {
      const cmd = new DrawArcCommand(controller);
      const arcData = cmd.computeArcData(el.startPt, el.center, el.endPt);
      if (!arcData) return;

      const arcCurve = new THREE.ArcCurve(
        0,
        0,
        arcData.radius,
        arcData.startAngle,
        arcData.endAngle,
        arcData.clockwise
      );
      const points2D = arcCurve.getPoints(50);
      const points3D = points2D.map((pt) => {
        const vec = new THREE.Vector3().addVectors(
          arcData.u.clone().multiplyScalar(pt.x),
          arcData.v.clone().multiplyScalar(pt.y)
        );
        vec.add(new THREE.Vector3(...el.center));
        return vec;
      });

      const positions = points3D.flatMap((v) => [v.x, v.y, v.z]);
      const geometry = new LineGeometry();
      geometry.setPositions(positions);
      const material = new LineMaterial({
        color: el.color ? (typeof el.color === 'string' ? parseInt(el.color.replace('#', ''), 16) : el.color) : 0xff0000,
        linewidth: el.lineWidth || controller.lineWidth || 4,
        resolution: new THREE.Vector2(window.innerWidth, window.innerHeight),
      });
      const line = new Line2(geometry, material);
      el.threejsObject = line;
      controller.view.scene.add(line);
    }

  static buildVisualCurve(controller, el) {
    const solver = (typeof UpdateControlPoints !== 'undefined') ? UpdateControlPoints : globalThis.UpdateControlPoints;
    const vertexClass = (typeof BezierVertex !== 'undefined') ? BezierVertex : globalThis.BezierVertex;

    // Reconstitute vertices if missing or raw points
    if (!el.vertices || el.vertices.length === 0) {
      if (el.points && el.points.length >= 2) {
        el.vertices = el.points.map(p => new vertexClass([...p]));
      } else if (el.controlPoints && el.controlPoints.length >= 2) {
        el.vertices = el.controlPoints.map(p => new vertexClass([...p]));
      }
    }

    if (!el.vertices || el.vertices.length < 2) return;

    // Run the 8-iteration relaxation solver to guarantee smooth G1 tangencies
    solver.run(el.vertices, 8);

    const points = [];
    const segmentsPerSpan = 24;

    for (let i = 0; i < el.vertices.length - 1; i++) {
      const vStart = el.vertices[i];
      const vEnd = el.vertices[i + 1];

      const p0 = new THREE.Vector3(vStart.point[0], vStart.point[1], vStart.point[2]);
      const p1 = new THREE.Vector3(vStart.controlPoints[1][0], vStart.controlPoints[1][1], vStart.controlPoints[1][2]);
      const p2 = new THREE.Vector3(vEnd.controlPoints[0][0], vEnd.controlPoints[0][1], vEnd.controlPoints[0][2]);
      const p3 = new THREE.Vector3(vEnd.point[0], vEnd.point[1], vEnd.point[2]);

      const bezier = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
      const spanPts = bezier.getPoints(segmentsPerSpan);
      spanPts.forEach(pt => points.push(pt));
    }

    const positions = points.flatMap((p) => [p.x, p.y, p.z]);
    const geometry = new LineGeometry();
    geometry.setPositions(positions);
    const material = new LineMaterial({
      color: el.color ? (typeof el.color === 'string' ? parseInt(el.color.replace('#', ''), 16) : el.color) : 0x00ff66,
      linewidth: el.lineWidth || controller.lineWidth || 4,
      resolution: new THREE.Vector2(window.innerWidth, window.innerHeight),
    });
    const curveLine = new Line2(geometry, material);
    el.threejsObject = curveLine;
    controller.view.scene.add(curveLine);
  }
  static buildVisualCircle(controller, el) {
      const cmd = new DrawCircleCommand(controller);
      const center = el.points[0];
      const edge = el.points[1] || [center[0] + 1, center[1], center[2]];
      const line = cmd.createCircleVisual(center, edge, false);
      if (line) {
        el.threejsObject = line;
        controller.view.scene.add(line);
      }
    }

  static renderPreviewObject(controller, el) {
        let obj = null;

        if (el.type === 'path') {
          const cmd = new DrawPathCommand(controller);
          cmd.tempElement = el;
          cmd.updatePermanentGeometry();
          obj = el.threejsObject;
          el.threejsObject = null;
        } else if (el.type === 'capsule') {
          const cmd = new DrawCapsuleCommand(controller);
          obj = cmd.renderVisual(el, true);
        } else if (el.type === 'rectangle') {
          const cmd = new DrawRectangleCommand(controller);
          obj = cmd.renderVisual(el, true);
        } else if (el.type === 'arc') {
          ElementOperations.buildVisualArc(controller, el);
          obj = el.threejsObject;
          el.threejsObject = null;
        } else if (el.type === 'curve') {
          ElementOperations.buildVisualCurve(controller, el);
          obj = el.threejsObject;
          el.threejsObject = null;
        } else if (el.type === 'circle') {
          const cmd = new DrawCircleCommand(controller);
          obj = cmd.createCircleVisual(el.points[0], el.points[1] || [el.points[0][0] + 1, el.points[0][1], el.points[0][2]], true);
        } else if (el.type === 'object3d') {
          obj = el.threejsObject;
          el.threejsObject = null;
        }

        if (obj) {
          const makeYellow = (mat) => {
            if (!mat || typeof mat.clone !== 'function') return mat;
            const c = mat.clone();
            c.transparent = true;
            c.opacity = 0.45;
            if (c.color) c.color.setHex(0xffff00);
            return c;
          };
          obj.traverse(child => {
            if (child.material) {
              child.material = Array.isArray(child.material)
                ? child.material.map(makeYellow)
                : makeYellow(child.material);
            }
          });
        }

        return obj;
      }
  static applyMaterialPreset(target, presetName = 'clearcoat') {
      if (!target) return false;

      const THREE = globalThis.THREE || (typeof window !== 'undefined' ? window.THREE : null);
      if (!THREE) return false;

      const meshes = [];
      if (target.isMesh) {
        meshes.push(target);
      } else if (target.traverse) {
        target.traverse((child) => {
          if (child.isMesh && child.userData.isCompassPart !== true && child.userData.isPickable !== false) {
            meshes.push(child);
          }
        });
      }

      if (meshes.length === 0) return false;

      meshes.forEach((mesh) => {
        if (!mesh.material) return;

        // Ensure material is a physical/standard material capable of clearcoats
        if (!(mesh.material instanceof THREE.MeshPhysicalMaterial)) {
          const oldColor = mesh.material.color ? mesh.material.color.clone() : new THREE.Color(0x38bdf8);
          mesh.material.dispose();
          mesh.material = new THREE.MeshPhysicalMaterial({ color: oldColor });
        }

        const mat = mesh.material;

        if (presetName === 'clearcoat') {
          mat.metalness = 0.05;
          mat.roughness = 0.15;
          mat.clearcoat = 1.0;
          mat.clearcoatRoughness = 0.05;
          mat.reflectivity = 0.9;
        } else if (presetName === 'titanium') {
          mat.metalness = 0.85;
          mat.roughness = 0.25;
          mat.clearcoat = 0.2;
          mat.clearcoatRoughness = 0.2;
          mat.reflectivity = 0.7;
        } else if (presetName === 'clay') {
          mat.metalness = 0.0;
          mat.roughness = 0.85;
          mat.clearcoat = 0.0;
          mat.clearcoatRoughness = 0.0;
          mat.reflectivity = 0.2;
        }

        mat.needsUpdate = true;
      });

      return true;
  }
}
if (typeof window !== 'undefined') window.ElementOperations = ElementOperations;
globalThis.ElementOperations = ElementOperations;
