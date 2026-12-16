class SmartDrawKeys {
  static initializeKeyCommands(kch, baseController) {
      this.registerPlaneCommands(kch, baseController);
      this.registerAccuDrawCommands(kch, baseController);
      this.registerDrawingCommands(kch, baseController);
      this.registerElementCommands(kch, baseController);
      this.registerViewCommands(kch, baseController);
      this.registerFileCommands(kch, baseController);
    }

  static registerPlaneCommands(kch, baseController) {
      kch.addKeyCommand('top', '', 'top', function (type) {
        const bc = baseController || BaseController.getActiveController();
        switch (type) {
          case 'command':
            if (bc) bc.setDrawingPlane('top');
            return 'Switched plane to TOP';
          case 'queryactive':
            this.statusText = ' plane';
            return true;
        }
      });

      kch.addKeyCommand('front', '', 'front', function (type) {
        const bc = baseController || BaseController.getActiveController();
        switch (type) {
          case 'command':
            if (bc) bc.setDrawingPlane('front');
            return 'Switched plane to FRONT';
          case 'queryactive':
            this.statusText = ' plane';
            return true;
        }
      });

      kch.addKeyCommand('side', '', 'side', function (type) {
        const bc = baseController || BaseController.getActiveController();
        switch (type) {
          case 'command':
            if (bc) bc.setDrawingPlane('side');
            return 'Switched plane to SIDE';
          case 'queryactive':
            this.statusText = ' plane';
            return true;
        }
      });
    }

  static registerAccuDrawCommands(kch, baseController) {
              const isAccuDrawOn = () => {
                const bc = baseController || BaseController.getActiveController();
                return Boolean(bc && !bc.viewModeActive && bc.accuDrawActive !== false);
              };

              kch.addKeyCommand(
                '&keyboard shortcuts',
                '',
                'show keyboard shortcuts',
                function (type) {
                  const bc = baseController || BaseController.getActiveController();
                  switch (type) {
                    case 'command':
                      SmartDrawKeys.showHelpDialog(bc, kch);
                      return null;
                    case 'queryactive':
                      return true;
                  }
                }
              );

              kch.addKeyCommand('&bypass axis index', '', 'B: Toggle axis auto-indexing ON/OFF (draw freely near axes)', function (type) {
                const bc = baseController || BaseController.getActiveController();
                if (type === 'command' && bc) {
                  const next = typeof bc.toggleAxisIndex === 'function'
                    ? bc.toggleAxisIndex()
                    : (bc.indexEnabled = !bc.indexEnabled);
                  bc.refreshMousePosition?.();
                  return next ? 'Axis Index: ON' : 'Axis Index: OFF (Free Plane)';
                }
                if (type === 'queryactive') return isAccuDrawOn();
                if (type === 'querystate') {
                  const bc = baseController || BaseController.getActiveController();
                  return bc ? bc.indexEnabled === false : false;
                }
              });

              kch.addKeyCommand('lock', '', 'smart lock', function (type) {
                const bc = baseController || BaseController.getActiveController();
                switch (type) {
                  case 'command':
                    if (bc?.accuDrawLogic) {
                      bc.accuDrawLogic.handleSmartLock();
                    }
                    return 'Smart Lock';
                  case 'queryactive':
                    if (!isAccuDrawOn()) return false;
                    if (bc?.accuDrawLogic) {
                      const l = bc.accuDrawLogic;
                      const anyLocked =
                        l.isLocked.x ||
                        l.isLocked.y ||
                        l.isLocked.dist ||
                        l.isLocked.angle;
                      this.statusText = anyLocked ? ' (locked)' : '';
                    }
                    return true;
                }
              });

              kch.addKeyCommand('SPACE', '', 'mode toggle', function (type) {
                const bc = baseController || BaseController.getActiveController();
                switch (type) {
                  case 'command':
                    if (bc?.accuDrawLogic) {
                      bc.accuDrawLogic.switchMode();
                    }
                    return 'Mode: ' + (bc?.accuDrawLogic ? bc.accuDrawLogic.mode : '?');
                  case 'queryactive':
                    if (!isAccuDrawOn()) return false;
                    if (bc?.accuDrawLogic) {
                      this.statusText = ' (' + bc.accuDrawLogic.mode + ')';
                    }
                    return true;
                }
              });

              kch.addKeyCommand('g', '', 'G: Move AccuDraw origin here (and start drawing if in View mode)', function (type) {
                const bc = baseController || BaseController.getActiveController();
                if (type === 'command' && bc) {
                  if (typeof bc.onGoOriginAndStart === 'function') {
                    return bc.onGoOriginAndStart();
                  }
                  const pointToUse = bc._tentativeOriginalPoint || bc.getLastWorldPoint();
                  if (pointToUse) {
                    bc.setOrigin(pointToUse);
                  }
                  if (bc._tentativeOriginalPoint && typeof TentativePointHandler !== 'undefined') {
                    TentativePointHandler._clearTentativePoint(bc);
                  }
                  return 'Origin Set [G]';
                }
                if (type === 'queryactive') return Boolean(bc);
              });

              kch.addKeyCommand('&get origin', '', 'origin (legacy)', function (type) {
                const bc = baseController || BaseController.getActiveController();
                if (type === 'command' && bc) {
                  const pointToUse = bc._tentativeOriginalPoint || bc.getLastWorldPoint();
                  if (pointToUse) {
                    bc.setOrigin(pointToUse);
                  }
                  if (bc._tentativeOriginalPoint && typeof TentativePointHandler !== 'undefined') {
                    TentativePointHandler._clearTentativePoint(bc);
                  }
                  return 'Origin Set [O]';
                }
                if (type === 'queryactive') return isAccuDrawOn();
              });

              kch.addKeyCommand('n', '', 'nearest element intersection snap', function (type) {
                const bc = baseController || BaseController.getActiveController();
                if (type === 'command' && bc) {
                  if (bc.accuDrawLogic) {
                    bc.accuDrawLogic.snapMode = 'nearest_intersection';
                  }
                  bc.refreshMousePosition();
                  return 'Nearest Intersection Snap [N]';
                }
                if (type === 'queryactive') return isAccuDrawOn();
              });

              kch.addKeyCommand('q', '', 'align to surface normal', function (type) {
                const bc = baseController || BaseController.getActiveController();
                if (type === 'command' && bc) {
                  if (bc._tentativeNormal) {
                    const normal = bc._tentativeNormal;
                    const zAxis = new THREE.Vector3(...normal).normalize();
                    const up = Math.abs(zAxis.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
                    const xAxis = new THREE.Vector3().crossVectors(up, zAxis).normalize();
                    const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();

                    const matrix = [
                      [xAxis.x, xAxis.y, xAxis.z],
                      [yAxis.x, yAxis.y, yAxis.z],
                      [zAxis.x, zAxis.y, zAxis.z]
                    ];

                    bc.rotationMatrix = matrix;
                    if (bc.accuDraw) {
                      bc.accuDraw.setRotationAnimated(matrix, 0.3);
                    }
                    if (bc.accuDrawLogic) {
                      bc.accuDrawLogic.setRotation(matrix);
                    }
                    bc.refreshMousePosition();
                    return 'Aligned to Surface Normal';
                  }
                  return 'No surface normal selected';
                }
                if (type === 'queryactive') return isAccuDrawOn();
              });

              kch.addKeyCommand('x', '', 'lock X', function (type) {
                const bc = baseController || BaseController.getActiveController();
                if (type === 'command' && bc?.accuDrawLogic) {
                  bc.accuDrawLogic.toggleLock('x');
                  return 'X Toggled';
                }
                if (type === 'queryactive') return isAccuDrawOn();
              });

              kch.addKeyCommand('y', '', 'lock Y', function (type) {
                const bc = baseController || BaseController.getActiveController();
                if (type === 'command' && bc?.accuDrawLogic) {
                  bc.accuDrawLogic.toggleLock('y');
                  return 'Y Toggled';
                }
                if (type === 'queryactive') return isAccuDrawOn();
              });

              kch.addKeyCommand('z', '', 'lock Z', function (type) {
                const bc = baseController || BaseController.getActiveController();
                if (type === 'command' && bc) {
                  if (bc.accuDrawLogic) {
                    bc.accuDrawLogic.toggleLock('z');
                    bc.zPlaneLocked = bc.accuDrawLogic.isLocked.z;
                  } else {
                    bc.zPlaneLocked = !bc.zPlaneLocked;
                  }
                  bc.refreshMousePosition();
                  return 'Z ' + (bc.zPlaneLocked ? 'Locked' : 'Unlocked');
                }
                if (type === 'queryactive') return isAccuDrawOn();
              });

              const addAlign = (sub, desc, fn) => {
                kch.addKeyCommand('&align', sub, desc, function (type) {
                  const bc = baseController || BaseController.getActiveController();
                  if (type === 'command' && bc) return fn(bc);
                  if (type === 'queryactive') return isAccuDrawOn();
                });
              };
              addAlign('top', 'AT: Align compass to Top plane', (bc) => { bc._localFrameActive = false; bc.setDrawingPlane('top'); return 'Plane: Top'; });
              addAlign('front', 'AF: Align compass to Front plane', (bc) => { bc._localFrameActive = false; bc.setDrawingPlane('front'); return 'Plane: Front'; });
              addAlign('side', 'AS: Align compass to Side plane', (bc) => { bc._localFrameActive = false; bc.setDrawingPlane('side'); return 'Plane: Side'; });
              addAlign('view', 'AV: Align compass to Camera View', (bc) => { bc._localFrameActive = false; bc.setDrawingPlane('view'); return 'Plane: View'; });
              addAlign('&local', 'AL: Align compass to Object-Local coords', (bc) => {
                if (bc._contextObject && typeof bc.alignToObject === 'function') {
                  bc.alignToObject(bc._contextObject);
                  return 'Local Object Coords';
                }
                return 'No context object';
              });
              addAlign('&world', 'AW: Reset to World coordinates', (bc) => {
                bc._localFrameActive = false;
                bc.setDrawingPlane('top');
                return 'World Coords';
              });
            }
  static registerDrawingCommands(kch, baseController) {
            const regTool = (label, desc, cmdKey) => {
              kch.addKeyCommand('command', label, desc, function (type) {
                const bc = baseController || BaseController.getActiveController();
                if (type === 'command' && bc) {
                  bc.setCommandByName(cmdKey);
                  return 'Tool: ' + cmdKey;
                }
                if (type === 'queryactive') {
                  return Boolean(bc && (cmdKey === 'orbit' || (bc.commands && bc.commands[cmdKey]) || bc.canLoadCommand?.(cmdKey)));
                }
                if (type === 'querystate') {
                  if (cmdKey === 'orbit') return Boolean(bc && !bc.activeCommand);
                  return Boolean(bc?.activeCommand && bc.commands?.[cmdKey] === bc.activeCommand);
                }
              });
            };

            regTool('orbit / view', 'CO: Return to View / Orbit mode', 'orbit');
            regTool('&named point', 'CN: Place Labeled Point (A, B, C...)', 'point');
            regTool('rectangle', 'CR: Switch to Rectangle', 'rectangle');
            regTool('circle', 'CC: Switch to Circle', 'circle');
            regTool('arc', 'CA: Switch to Arc', 'arc');
            regTool('linear path', 'CL: Switch to SmartLine / Path', 'path');
            regTool('bezier', 'CB: Switch to On-Curve Spline', 'curve');
            regTool('ca&psule', 'CP: Switch to 3D Capsule', 'capsule');
            regTool('move', 'CM: Switch to Move', 'move');
            regTool('ro&tate', 'CT: Switch to Rotate', 'rotate');
            regTool('scale', 'CS: Switch to Scale', 'scale');
            regTool('delete', 'CD: Switch to Delete', 'delete');

            kch.addKeyCommand('command', '&gizmo', 'CG: Attach 3D SmartPlane Manipulator', function (type) {
              const bc = baseController || BaseController.getActiveController();
              if (type === 'command' && bc && typeof bc.onRequestManipulator === 'function') {
                bc.onRequestManipulator();
                return 'SmartPlane Gizmo';
              }
              if (type === 'queryactive') return Boolean(bc && typeof bc.onRequestManipulator === 'function');
            });
          }
  static registerElementCommands(kch, baseController) {
        kch.addKeyCommand('delete', '', '', function (type) {
          const bc = baseController || BaseController.getActiveController();
          switch (type) {
            case 'command':
              if (typeof ElementOperations !== 'undefined' && bc?.activeCommand && typeof bc.activeCommand.getSelectedElement === 'function') {
                ElementOperations.deleteElement(
                  bc.activeCommand.getSelectedElement(),
                  bc.cadElements
                );
              }
              return '';
            case 'queryactive':
              this.statusText = ' ';
              return Boolean(typeof ElementOperations !== 'undefined' && bc?.activeCommand?.getSelectedElement);
          }
        });

        kch.addKeyCommand('d&ump info', '', '', function (type) {
          const bc = baseController || BaseController.getActiveController();
          switch (type) {
            case 'command':
              if (bc?.activeCommand && typeof bc.activeCommand.dumpElementInfo === 'function') {
                bc.activeCommand.dumpElementInfo();
              }
              return '';
            case 'queryactive':
              this.statusText = ' ';
              return Boolean(bc?.activeCommand?.dumpElementInfo);
          }
        });

        kch.addKeyCommand('spl&it', '', '', function (type) {
          const bc = baseController || BaseController.getActiveController();
          switch (type) {
            case 'command':
              if (typeof ElementOperations !== 'undefined' && bc?.activeCommand && typeof bc.activeCommand.getSelectedElement === 'function') {
                const selectedElement = bc.activeCommand.getSelectedElement();
                if (selectedElement) {
                  const rightHalfElement = ElementOperations.bisectElement(selectedElement, 0);
                  if (rightHalfElement) {
                    bc.view.scene.add(rightHalfElement.threejsObject);
                    ElementOperations.deleteElement(selectedElement, bc.cadElements);
                  }
                }
              }
              return '';
            case 'queryactive':
              this.statusText = ' ';
              return Boolean(typeof ElementOperations !== 'undefined' && bc?.activeCommand?.getSelectedElement);
          }
        });

        kch.addKeyCommand('&element', 'wireframe', '', function (type) {
          const bc = baseController || BaseController.getActiveController();
          switch (type) {
            case 'command':
              if (typeof ElementOperations !== 'undefined' && bc?.activeCommand && typeof bc.activeCommand.getSelectedElement === 'function') {
                ElementOperations.wireframeElement(
                  bc.activeCommand.getSelectedElement(),
                  { showEdgesOnly: false, lineColor: 0xff0088, lineWidth: 4, preserveOriginal: false, opacity: 1.0 }
                );
              }
              return '';
            case 'queryactive':
              this.statusText = ' ';
              return Boolean(typeof ElementOperations !== 'undefined' && bc?.activeCommand?.getSelectedElement);
          }
        });

        kch.addKeyCommand('apply &materials', '', '', function (type) {
          const bc = baseController || BaseController.getActiveController();
          switch (type) {
            case 'command':
              if (typeof ElementOperations !== 'undefined' && bc?.activeCommand && typeof bc.activeCommand.getSelectedElement === 'function') {
                ElementOperations.applyMaterials(
                  bc.activeCommand.getSelectedElement(),
                  ElementOperations.materialSettings
                );
              }
              return '';
            case 'queryactive':
              this.statusText = ' ';
              return Boolean(typeof ElementOperations !== 'undefined' && bc?.activeCommand?.getSelectedElement);
          }
        });
      }
  static registerViewCommands(kch, baseController) {
      kch.addKeyCommand(
        'view',
        'ui',
        'toggles the visibility of the view control panels',
        function (type) {
          switch (type) {
            case 'command':
              if (typeof ViewControlsManager !== 'undefined' && ViewControlsManager.instance) {
                ViewControlsManager.toggle();
                return 'Toggled View Controls';
              }
              return 'View Controls UI not mounted';
            case 'queryactive':
              return Boolean(typeof ViewControlsManager !== 'undefined' && ViewControlsManager.instance);
          }
        }
      );

      kch.addKeyCommand('view', 'center', '', function (type) {
        const bc = baseController || BaseController.getActiveController();
        if (type === 'command' && bc && typeof TransformView !== 'undefined') {
          const pt = bc.getLastWorldPoint();
          if (pt) TransformView.animateTransformToPoint(pt, 0.3, bc.view);
          if (bc._tentativeOriginalPoint && typeof TentativePointHandler !== 'undefined') {
            TentativePointHandler._clearTentativePoint(bc);
          }
          return 'Centered View';
        }
        if (type === 'queryactive') return Boolean(typeof TransformView !== 'undefined');
      });

      kch.addKeyCommand('view', 'depth', '', function (type) {
        const bc = baseController || BaseController.getActiveController();
        if (type === 'command' && bc && typeof TransformView !== 'undefined') {
          const pt = bc.getLastWorldPoint();
          if (pt) TransformView.setViewDepth(pt, bc.view);
          if (bc._tentativeOriginalPoint && typeof TentativePointHandler !== 'undefined') {
            TentativePointHandler._clearTentativePoint(bc);
          }
          return 'View Depth Set';
        }
        if (type === 'queryactive') return Boolean(typeof TransformView !== 'undefined');
      });

      kch.addKeyCommand('view', 'oscillate', '', function (type) {
        if (type === 'command' && typeof CameraOrbitAnimator !== 'undefined') {
          CameraOrbitAnimator.toggle();
          return 'Toggled Oscillation';
        }
        if (type === 'queryactive') return Boolean(typeof CameraOrbitAnimator !== 'undefined');
      });

      kch.addKeyCommand('view', 'plane', 'align compass plane to camera view', function (type) {
        const bc = baseController || BaseController.getActiveController();
        if (type === 'command' && bc) {
          bc.setDrawingPlane('view');
          return 'Switched plane to VIEW';
        }
        if (type === 'queryactive') return true;
      });
    }

  static registerFileCommands(kch, baseController) {
          kch.addKeyCommand('&ui readout', '', 'U: Toggle AccuDraw X/Y/Z numeric box', function (type) {
            const bc = baseController || BaseController.getActiveController();
            if (type === 'command' && bc) {
              if (typeof bc.toggleAccuDrawUi === 'function') {
                const vis = bc.toggleAccuDrawUi();
                return vis ? 'AccuDraw Box ON' : 'AccuDraw Box OFF';
              }
              if (bc.accuDraw?.ui) {
                bc.accuDraw.ui.toggle();
                return 'Toggled AccuDraw Box';
              }
            }
            if (type === 'queryactive') return Boolean(bc && (typeof bc.toggleAccuDrawUi === 'function' || bc.accuDraw?.ui));
          });

          kch.addKeyCommand('&midi', '&inspector / learn', 'MI: Open AccuDraw MIDI Controller & Twist-to-Learn panel', function (type) {
            const bc = baseController || BaseController.getActiveController();
            if (type === 'command' && bc && typeof bc.onOpenMidiPanel === 'function') {
              bc.onOpenMidiPanel();
              return 'MIDI Panel';
            }
            if (type === 'queryactive') return Boolean(bc && typeof bc.onOpenMidiPanel === 'function');
          });

          kch.addKeyCommand('&export', '&json sketch', 'EJ: Copy Sketch JSON (coords + landmarks) for LLM', function (type) {
            const bc = baseController || BaseController.getActiveController();
            if (type === 'command' && bc) {
              if (typeof bc.onExportSketchJson === 'function') {
                bc.onExportSketchJson();
                return 'Exported Sketch JSON';
              }
              if (typeof globalThis.CadSketchBridge !== 'undefined') {
                globalThis.CadSketchBridge.copyPayloadToClipboard(bc).then((r) => {
                  if (typeof globalThis.KeyCommandHandler !== 'undefined') {
                    globalThis.KeyCommandHandler.lateFollowupBox?.(
                      r.copied ? `Copied ${r.payload.elements.length} CAD el` : `Exported ${r.payload.elements.length} CAD el`
                    );
                  }
                });
                return 'Copying Sketch JSON...';
              }
            }
            if (type === 'queryactive') return Boolean(bc && (typeof bc.onExportSketchJson === 'function' || typeof globalThis.CadSketchBridge !== 'undefined'));
          });

          kch.addKeyCommand('&export', '&import / overlay', 'EI: Paste LLM Sketch JSON as overlay/editable CAD', function (type) {
            const bc = baseController || BaseController.getActiveController();
            if (type === 'command' && bc) {
              if (typeof bc.onImportSketchJson === 'function') {
                bc.onImportSketchJson();
                return 'Import Sketch JSON';
              }
              if (typeof globalThis.CadSketchBridge !== 'undefined') {
                const raw = window.prompt('Paste Sketch JSON (loads editable CAD elements):');
                if (raw) globalThis.CadSketchBridge.importPayload(bc, raw);
                return 'Imported Sketch';
              }
            }
            if (type === 'queryactive') return Boolean(bc && (typeof bc.onImportSketchJson === 'function' || typeof globalThis.CadSketchBridge !== 'undefined'));
          });

          kch.addKeyCommand('&export', '&4-view capture', 'E4: Open / Capture 4-View Orthographic Sheet', function (type) {
            const bc = baseController || BaseController.getActiveController();
            if (type === 'command' && bc && typeof bc.onFourViewCapture === 'function') {
              bc.onFourViewCapture();
              return '4-View Inspector';
            }
            if (type === 'queryactive') return Boolean(bc && typeof bc.onFourViewCapture === 'function');
          });

          kch.addKeyCommand('&export', '&snapshot', 'ES: Capture composite viewport PNG snapshot', function (type) {
            const bc = baseController || BaseController.getActiveController();
            if (type === 'command' && bc && typeof bc.onSnapshotCapture === 'function') {
              bc.onSnapshotCapture();
              return 'Captured Snapshot';
            }
            if (type === 'queryactive') return Boolean(bc && typeof bc.onSnapshotCapture === 'function');
          });

          kch.addKeyCommand('write', '', 'Save drawing file', function (type) {
            const bc = baseController || BaseController.getActiveController();
            if (type === 'command' && bc && typeof FileUtilities !== 'undefined') {
              FileUtilities.saveToFile(bc.cadElements);
              return 'Saved Drawing';
            }
            if (type === 'queryactive') return Boolean(typeof FileUtilities !== 'undefined');
          });

          kch.addKeyCommand('read', '', 'Load drawing file', function (type) {
            const bc = baseController || BaseController.getActiveController();
            if (type === 'command' && bc && typeof FileUtilities !== 'undefined') {
              FileUtilities.loadFromFile(bc);
              return 'Opened File Picker';
            }
            if (type === 'queryactive') return Boolean(typeof FileUtilities !== 'undefined');
          });

          kch.addKeyCommand('&import', 'l', 'Load GLB', function (type) {
            const bc = baseController || BaseController.getActiveController();
            switch (type) {
              case 'command':
                if (bc && typeof ModelLoader !== 'undefined' && ModelLoader.loadGLBModel) {
                  ModelLoader.loadGLBModel(bc.view.scene);
                }
                return '';
              case 'queryactive':
                this.statusText = ' ';
                return Boolean(typeof ModelLoader !== 'undefined' && ModelLoader.loadGLBModel);
            }
          });

          kch.addKeyCommand('&import', 'p', 'Load GLB (positioned)', function (type) {
            const bc = baseController || BaseController.getActiveController();
            switch (type) {
              case 'command':
                if (bc && typeof ModelLoader !== 'undefined' && ModelLoader.loadGLBModel) {
                  ModelLoader.loadGLBModel(
                    bc.view.scene,
                    { min: { x: -1, y: 0, z: -1 }, max: { x: 1, y: 1, z: 1 } },
                    true
                  );
                }
                return '';
              case 'queryactive':
                this.statusText = ' ';
                return Boolean(typeof ModelLoader !== 'undefined' && ModelLoader.loadGLBModel);
            }
          });
        }
  static showHelpDialog(baseController, kchOverride = null) {
      const hostContainer =
        baseController?.domElement?.parentElement || document.body;
      const kch = kchOverride || baseController?.keyScope || KeyCommandHandler;

      const formatCmd = (cmd) => {
        const displayKey =
          cmd.displayKey ||
          cmd.key ||
          (cmd.numRange ? cmd.numRange[0] + '-' + cmd.numRange[1] : '');
        const pre = '<span style="color:#666">' + (cmd.pre || '') + '</span>';
        const key =
          '<strong style="color:#4af; font-size:1.2em; margin:0 1px;">' +
          displayKey +
          '</strong>';
        const post = '<span style="color:#666">' + (cmd.post || '') + '</span>';
        return pre + key + post;
      };

      const contentContainer = document.createElement('div');
      contentContainer.style.cssText =
        'display:flex; flex-direction:column; gap:12px; max-height:75vh; overflow-y:auto; padding:5px 10px; font-family:-apple-system, system-ui, sans-serif; font-size:12px; color:#ddd;';

      const createSection = (title, items) => {
        const sec = document.createElement('div');
        sec.style.cssText =
          'border:1px solid #333; background:rgba(20,20,20,0.8); border-radius:8px; padding:12px; box-shadow:0 4px 6px rgba(0,0,0,0.2);';

        const h = document.createElement('div');
        h.style.cssText =
          'font-weight:800; color:#4af; border-bottom:1px solid #444; padding-bottom:6px; margin-bottom:10px; text-transform:uppercase; font-size:11px; letter-spacing:1px;';
        h.textContent = title;
        sec.appendChild(h);

        const grid = document.createElement('div');
        grid.style.cssText =
          'display:grid; grid-template-columns:auto 1fr; gap:6px 15px; align-items:center;';

        items.forEach((item) => {
          const kWrap = document.createElement('div');
          kWrap.style.cssText =
            'font-family:monospace; white-space:nowrap; text-align:right;';
          kWrap.innerHTML = item.keyStr;

          const desc = document.createElement('div');
          desc.style.cssText = 'color:#bbb; line-height:1.3;';
          desc.textContent = item.desc;

          grid.appendChild(kWrap);
          grid.appendChild(desc);
        });

        sec.appendChild(grid);
        return sec;
      };

      const standaloneItems = [];
      const menuSections = [];

      (kch.commands || []).forEach((cmd) => {
        if (cmd.children && cmd.children.length > 0) {
          const items = cmd.children.map((child) => {
            return {
              keyStr:
                formatCmd(cmd) +
                ' <span style="color:#555; margin:0 4px">\u203A</span> ' +
                formatCmd(child),
              desc: child.desc || '',
            };
          });
          menuSections.push({
            title:
              (cmd.pre || '') +
              (cmd.displayKey || cmd.key) +
              (cmd.post || '') +
              ' Menu',
            items: items,
          });
        } else {
          standaloneItems.push({
            keyStr: formatCmd(cmd),
            desc: cmd.desc || '',
          });
        }
      });

      if (standaloneItems.length > 0) {
        contentContainer.appendChild(
          createSection('Single Key Commands', standaloneItems)
        );
      }

      menuSections.forEach((sec) => {
        contentContainer.appendChild(createSection(sec.title, sec.items));
      });

      const directItems = [
        { keyStr: '<strong style="color:#4af;">L</strong>', desc: 'Smart Lock (lock nearest axis)' },
        { keyStr: '<strong style="color:#4af;">Space</strong>', desc: 'Toggle rectangular / polar / mixed mode' },
        { keyStr: '<strong style="color:#4af;">Left Click</strong>', desc: 'Place data point' },
        { keyStr: '<strong style="color:#4af;">Both Buttons</strong>', desc: 'Tentative snap to nearest element' },
        { keyStr: '<strong style="color:#4af;">Right Click</strong>', desc: 'Reset (release tentative \u2192 unlock \u2192 reset command)' },
        { keyStr: '<strong style="color:#4af;">Alt + Drag</strong>', desc: 'Rotate view' },
        { keyStr: '<strong style="color:#4af;">Shift + Drag</strong>', desc: 'Pan view' },
        { keyStr: '<strong style="color:#4af;">Alt + Scroll</strong>', desc: 'Zoom view' },
        { keyStr: '<strong style="color:#4af;">Type numbers</strong>', desc: 'Enter precise distance on active axis' },
        { keyStr: '<strong style="color:#4af;">Tab</strong>', desc: 'Switch active axis (X \u2194 Y)' },
        { keyStr: '<strong style="color:#4af;">Esc</strong>', desc: 'Clear all locks and input' },
      ];
      contentContainer.appendChild(
        createSection('Mouse & Direct Hotkeys', directItems)
      );

      if (baseController) {
        baseController._helpDialog = UITools.makeDialog({
          title: 'Keyboard Shortcuts  \u2014  AccuDraw',
          content: contentContainer,
          width: '520px',
          height: 'auto',
          buttons: [{ label: 'Close', className: 'primary' }],
          appendTo: hostContainer,
          onClose: () => {
            baseController._helpDialog = null;
          },
        });
      }
    }
}

/* recursi-meta
{
  "schema": 1,
  "lines": 639,
  "provides": [
    "SmartDrawKeys"
  ]
}
recursi-meta */
if (typeof window !== 'undefined') window.SmartDrawKeys = SmartDrawKeys;
globalThis.SmartDrawKeys = SmartDrawKeys;
