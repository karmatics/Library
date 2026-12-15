/**
 * AccuDrawPanel — Shared Global Floating AccuDraw, Parts/Markup List & Sketch-to-LLM Panel
 * -----------------------------------------------------------------------------------------
 * Reusable plug-in Lego panel usable by any ThreeJSLoader + CadModules app:
 *   • Drawing / Modify Tools (incl. Named Point A/B/C) + Compass Planes + Index Toggle (B)
 *   • Active Tool Settings (Ink color, line width, dynamic tool sliders/toggles)
 *   • CAD Layers & Wireframe Presets (Wire+X, X-Ray, Edges, Solid)
 *   • Unified Parts & Markup List (Model Parts + User/LLM Construction Lines + Labeled Points A, B, C...)
 *     with per-item 👁️ hide (disables snapping!), Solid/Wire/Edges/X-Ray mode, rename, & 🎛 Quick SmartPlane
 *   • Sketch-to-LLM & Inspection actions (Copy Sketch JSON, Overlay JSON, 4-View, Snapshot)
 */
class AccuDrawPanel {
  constructor(slice, options = {}) {
    this.slice = slice;
    this.adapter = slice?.adapter || null;
    this.accuDraw = slice?.accuDraw || null;
    this.layerManager = options.layerManager || null;
    this.options = Object.assign({
      title: 'AccuDraw & CAD Studio',
      position: null,
      width: 276,
      onToolSelect: null,
      onManipulate: null,
      onManipulateItem: null,
      onExportSketch: null,
      onImportSketch: null,
      onFourView: null,
      onSnapshot: null,
      embedded: false
    }, options);

    this.dialog = null;
    this.rootElement = null;
    this._toolBtns = new Map();
    this._toolSettingsBox = null;
    this._layersBox = null;
    this._partsBox = null;
    this._partsFilter = 'all'; // 'all' | 'markup' | 'model'
    this._compassSettingsBox = null;
    this._statusEl = null;
    this._layerUnsub = null;
  }

  setLayerManager(layerManager) {
    if (this._layerUnsub) {
      try { this._layerUnsub(); } catch (e) {}
      this._layerUnsub = null;
    }
    this.layerManager = layerManager || null;
    if (this.layerManager?.onChangeListener) {
      this._layerUnsub = this.layerManager.onChangeListener(() => {
        this.refreshLayers();
        this.refreshPartsAndMarkup();
      });
    }
    this.refreshLayers();
    this.refreshPartsAndMarkup();
  }

  buildContentElement() {
    if (typeof DomBasics !== 'undefined' && typeof DomBasics.run === 'function') {
      DomBasics.run();
    }

    applyCss(`
      .adp-wrap { display: flex; flex-direction: column; gap: 7px; font-size: 11px; color: #c9d1d9; }
      .adp-sec { padding: 7px; border-radius: 7px; background: rgba(13,17,23,0.72); border: 1px solid #21262d; display: flex; flex-direction: column; gap: 5px; }
      .adp-hdr { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #00f2fe; display: flex; justify-content: space-between; align-items: center; }
      .adp-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
      .adp-row { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
      .adp-btn { padding: 4px 5px; border-radius: 5px; border: 1px solid #30363d; background: #161b22; color: #e6edf3; font-size: 10px; font-weight: 600; cursor: pointer; text-align: center; white-space: nowrap; flex: 1; }
      .adp-btn:hover { border-color: #00f2fe; background: #21262d; }
      .adp-btn.active { background: #0d2818; border-color: #3fb950; color: #7ee787; }
      .adp-btn.warn { background: #3b2307; border-color: #f59e0b; color: #fcd34d; }
      .adp-btn.primary { background: #1f6feb; border-color: #58a6ff; color: #fff; }
      .adp-range { width: 100%; accent-color: #00f2fe; cursor: pointer; height: 14px; }
      .adp-val { font-family: ui-monospace, monospace; color: #f0f6fc; font-size: 10.5px; }
      .adp-hint { font-family: ui-monospace, monospace; font-size: 9.5px; color: #8b949e; line-height: 1.35; }
      .adp-layer-row { display: flex; flex-direction: column; gap: 3px; padding: 4px 6px; border-radius: 5px; background: rgba(22,27,34,0.68); border: 1px solid #21262d; }
      .adp-part-list { max-height: 176px; overflow-y: auto; display: flex; flex-direction: column; gap: 3px; }
      .adp-part-row { display: flex; align-items: center; gap: 4px; padding: 3px 5px; border-radius: 5px; background: rgba(22,27,34,0.75); border: 1px solid #21262d; font-size: 10px; }
      .adp-part-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; color: #e6edf3; }
      .adp-part-name.hidden { opacity: 0.45; text-decoration: line-through; }
      .adp-tag { font-size: 8.5px; padding: 1px 4px; border-radius: 3px; font-weight: 700; text-transform: uppercase; }
      .adp-tag.user { background: #0d2818; color: #7ee787; border: 1px solid #238636; }
      .adp-tag.llm { background: #3b0d24; color: #ff8fa3; border: 1px solid #9e2a5c; }
      .adp-tag.model { background: #0c2238; color: #7dd3fc; border: 1px solid #1f6feb; }
      .adp-mini-btn { padding: 1px 5px; border-radius: 4px; border: 1px solid #30363d; background: #0d1117; color: #cbd5e1; font-size: 9.5px; font-weight: 700; cursor: pointer; }
      .adp-mini-btn:hover { border-color: #00f2fe; color: #00f2fe; }
      .adp-mode-pill { padding: 2px 6px; border-radius: 4px; border: 1px solid #30363d; background: #0d1117; color: #7dd3fc; font-size: 9.5px; font-weight: 700; cursor: pointer; text-transform: uppercase; }
      .adp-mode-pill:hover { border-color: #00f2fe; }
    `, 'accudraw-global-panel-css');

    const root = makeElement('div', { className: 'adp-wrap' });
    this.rootElement = root;

    // 1. Drawing & Modify Tools (including Point A/B/C!)
    const tools = [
      { id: 'orbit', label: '🖱️ Orbit' },
      { id: 'point', label: '📍 Pt A/B' },
      { id: 'path', label: '📐 Line' },
      { id: 'curve', label: '〰 Curve' },
      { id: 'arc', label: '⌒ Arc' },
      { id: 'circle', label: '○ Circle' },
      { id: 'rectangle', label: '▭ Rect' },
      { id: 'capsule', label: '💊 Caps' },
      { id: 'move', label: '✥ Move' },
      { id: 'rotate', label: '↻ Rot' },
      { id: 'scale', label: '⤢ Scale' },
      { id: 'delete', label: '🗑 Del' },
      { id: 'manipulate', label: '🎛 Gizmo' }
    ];

    const grid = makeElement('div', { className: 'adp-grid' });
    this._toolBtns.clear();
    tools.forEach((t) => {
      const btn = makeElement('button', {
        className: 'adp-btn',
        onclick: async (e) => {
          e.currentTarget.blur();
          if (typeof this.options.onToolSelect === 'function') {
            await this.options.onToolSelect(t.id);
          } else if (t.id === 'manipulate') {
            this.options.onManipulate?.();
          } else {
            await this.slice.setTool(t.id);
          }
          this.adapter?.domElement?.focus?.();
          this.refresh();
          this.refreshPartsAndMarkup();
        }
      }, t.label);
      this._toolBtns.set(t.id, btn);
      grid.appendChild(btn);
    });

    const planeRow = makeElement('div', { className: 'adp-row' }, [
      { id: 'top', label: 'T:Top' },
      { id: 'front', label: 'F:Front' },
      { id: 'side', label: 'S:Side' },
      { id: 'view', label: 'V:View' }
    ].map(p => makeElement('button', {
      className: 'adp-btn',
      onclick: (e) => {
        e.currentTarget.blur();
        this.slice.setPlane(p.id);
        this.adapter?.domElement?.focus?.();
      }
    }, p.label)));

    this._indexBtn = makeElement('button', {
      className: 'adp-btn',
      title: 'Toggle Axis Auto-Indexing ON/OFF (Hotkey: B) — turn OFF to draw near axes without fighting snap',
      onclick: (e) => {
        e.currentTarget.blur();
        if (typeof this.adapter?.toggleAxisIndex === 'function') {
          this.adapter.toggleAxisIndex();
        } else if (this.adapter) {
          this.adapter.indexEnabled = !this.adapter.indexEnabled;
          this.adapter.accuDraw?.setIndexEnabled?.(this.adapter.indexEnabled);
          this.adapter.refreshMousePosition?.();
        }
        this.refresh();
        this.adapter?.domElement?.focus?.();
      }
    }, '⌖ Index: ON');

    const utilRow = makeElement('div', { className: 'adp-row' }, [
      this._indexBtn,
      makeElement('button', {
        className: 'adp-btn',
        onclick: (e) => {
          e.currentTarget.blur();
          const ui = this.accuDraw?.ui;
          const isVis = ui && ui.outerBox?.style.display !== 'none';
          this.slice.setUiVisible(!isVis);
        }
      }, '🔢 X/Y/Z (U)'),
      makeElement('button', {
        className: 'adp-btn',
        onclick: (e) => {
          e.currentTarget.blur();
          const m = this.slice.logic?.mode || 'rectangular';
          const next = m === 'rectangular' ? 'polar' : (m === 'polar' ? 'mixed' : 'rectangular');
          this.slice.setMode(next);
          if (this._statusEl) this._statusEl.textContent = `Mode: ${next}`;
        }
      }, '⌖ Mode'),
      makeElement('button', {
        className: 'adp-btn',
        onclick: (e) => {
          e.currentTarget.blur();
          if (typeof globalThis.SmartDrawKeys !== 'undefined' && this.adapter) {
            globalThis.SmartDrawKeys.showHelpDialog(this.adapter, this.adapter.keyScope);
          }
        }
      }, '⌨ (K)')
    ]);

    root.appendChild(makeElement('div', { className: 'adp-sec' }, [
      makeElement('div', { className: 'adp-hdr' }, '🧭 Tools & Planes'),
      grid,
      planeRow,
      utilRow
    ]));

    // 2. Dynamic Active Tool Settings
    this._toolSettingsBox = makeElement('div', { className: 'adp-sec' });
    root.appendChild(this._toolSettingsBox);

    // 3. Shared CAD Layers & Wireframe Presets
    this._layersBox = makeElement('div', { className: 'adp-sec' });
    root.appendChild(this._layersBox);

    // 4. Unified Parts & Markup List (Model Parts + Labeled Points A, B, C + Construction Lines)
    this._partsBox = makeElement('div', { className: 'adp-sec' });
    root.appendChild(this._partsBox);

    // 5. Sketch-to-LLM & Inspection Row
    const bridgeBtns = [
      makeElement('button', {
        className: 'adp-btn primary',
        title: 'Copy drawn geometry, labeled points (A,B,C...) & landmarks JSON (Hotkey: E+J)',
        onclick: async (e) => {
          e.currentTarget.blur();
          if (typeof this.options.onExportSketch === 'function') {
            await this.options.onExportSketch();
          } else if (typeof this.slice?.copySketchJson === 'function') {
            const r = await this.slice.copySketchJson();
            if (this._statusEl) this._statusEl.textContent = `Copied ${r?.payload?.elements?.length || 0} sketch el!`;
          }
        }
      }, '📋 Sketch JSON'),
      makeElement('button', {
        className: 'adp-btn',
        title: 'Paste LLM JSON as editable markup / labeled points or overlay (Hotkey: E+I)',
        onclick: async (e) => {
          e.currentTarget.blur();
          if (typeof this.options.onImportSketch === 'function') {
            await this.options.onImportSketch();
          } else {
            const raw = window.prompt('Paste Sketch JSON:');
            if (raw && typeof this.slice?.importSketch === 'function') {
              await this.slice.importSketch(raw);
            }
          }
          this.refreshPartsAndMarkup();
        }
      }, '📥 Import LLM'),
      makeElement('button', {
        className: 'adp-btn',
        title: 'Open 4-View Orthographic & Wireframe Sheet (Hotkey: E+4)',
        onclick: async (e) => {
          e.currentTarget.blur();
          if (typeof this.options.onFourView === 'function') {
            await this.options.onFourView();
          } else if (typeof this.slice?.openFourView === 'function') {
            await this.slice.openFourView();
          }
        }
      }, '📐 4-View')
    ];
    if (typeof this.options.onSnapshot === 'function') {
      bridgeBtns.push(makeElement('button', {
        className: 'adp-btn',
        title: 'Export composite screenshot PNG (Hotkey: E+S)',
        onclick: (e) => { e.currentTarget.blur(); this.options.onSnapshot(); }
      }, '📸 Snap'));
    }

    root.appendChild(makeElement('div', { className: 'adp-sec' }, [
      makeElement('div', { className: 'adp-hdr' }, '📤 Sketch ↔ LLM Markup'),
      makeElement('div', { className: 'adp-row' }, bridgeBtns)
    ]));

    // 6. Shared Compass Controls
    this._compassSettingsBox = makeElement('div', { className: 'adp-sec' });
    this._buildCompassControls();
    root.appendChild(this._compassSettingsBox);

    this._statusEl = makeElement('div', { className: 'adp-hint' }, 'B = No-Index • LMB+RMB = Snap (2x cycles behind / shows all) • C+N = Point A/B');
    root.appendChild(this._statusEl);

    if (this.layerManager?.onChangeListener && !this._layerUnsub) {
      this._layerUnsub = this.layerManager.onChangeListener(() => {
        this.refreshLayers();
        this.refreshPartsAndMarkup();
      });
    }

    this.refresh();
    this.refreshLayers();
    this.refreshPartsAndMarkup();
    return root;
  }

  open() {
    if (this.dialog && this.dialog.element && this.dialog.element.isConnected) {
      this.dialog.element.style.display = 'flex';
      this.dialog.bringToFront?.();
      this.refresh();
      this.refreshLayers();
      this.refreshPartsAndMarkup();
      return this;
    }

    const root = this.buildContentElement();
    const hostW = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const pos = this.options.position || [Math.max(16, hostW - this.options.width - 18), 58];

    this.dialog = UITools.makeDialog({
      stateId: 'global-accudraw-panel',
      title: this.options.title,
      contentElement: root,
      size: [this.options.width, 'auto'],
      position: pos,
      onClose: () => { this.dialog = null; }
    });

    if (this.adapter?.keyScope && this.dialog?.element) {
      this.adapter.keyScope.addContainer(this.dialog.element);
    }

    return this;
  }

  _makeRange(label, min, max, step, val, unit, onInput) {
    const valEl = makeElement('span', { className: 'adp-val' }, `${Number(val).toFixed(step < 1 ? 2 : 0)}${unit}`);
    const inp = makeElement('input', {
      type: 'range',
      className: 'adp-range',
      min, max, step, value: val,
      oninput: (e) => {
        const n = parseFloat(e.target.value);
        valEl.textContent = `${n.toFixed(step < 1 ? 2 : 0)}${unit}`;
        onInput(n);
      }
    });
    return makeElement('div', { style: { display: 'flex', flexDirection: 'column', gap: '1px' } }, [
      makeElement('div', { className: 'adp-row' }, [makeElement('span', {}, label), valEl]),
      inp
    ]);
  }

  refreshLayers() {
    if (!this._layersBox) return;
    if (!this.layerManager || this.layerManager.getLayers().length === 0) {
      this._layersBox.style.display = 'none';
      return;
    }
    this._layersBox.style.display = 'flex';
    this._layersBox.innerHTML = '';

    this._layersBox.appendChild(makeElement('div', { className: 'adp-hdr' }, '🗂 Layers & Wireframe'));

    const presetRow = makeElement('div', { className: 'adp-row' }, [
      { id: 'wire-construction', label: 'Wire Surfaces', title: 'Outer surfaces in wireframe + sketch visible' },
      { id: 'xray-midline', label: 'X-Ray', title: 'Ghost surfaces + bright sketch' },
      { id: 'edges-clean', label: 'Edges', title: 'Crisp outer silhouette edges' },
      { id: 'solid', label: 'Solid', title: 'Full solid shaded surfaces' }
    ].map(pr => makeElement('button', {
      className: 'adp-btn',
      title: pr.title,
      onclick: (e) => {
        e.currentTarget.blur();
        this.layerManager.applyPreset(pr.id);
      }
    }, pr.label)));
    this._layersBox.appendChild(presetRow);

    const modeOrder = ['solid', 'wireframe', 'edges', 'xray'];
    const modeLabels = { solid: 'Solid', wireframe: 'Wire', edges: 'Edges', xray: 'X-Ray' };

    for (const layer of this.layerManager.getLayers()) {
      const chk = makeElement('input', {
        type: 'checkbox',
        checked: layer.visible,
        style: { accentColor: '#00f2fe', cursor: 'pointer' },
        onchange: (e) => {
          this.layerManager.setLayerState(layer.id, { visible: e.target.checked });
        }
      });

      const titleRow = [
        makeElement('label', { style: { display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer', fontWeight: '600', flex: 1 } }, [
          chk,
          makeElement('span', {}, layer.label)
        ])
      ];

      if (layer.allowMode) {
        const modeBtn = makeElement('button', {
          className: 'adp-mode-pill',
          title: 'Cycle layer display mode: Solid → Wireframe → Edges → X-Ray',
          onclick: (e) => {
            e.currentTarget.blur();
            const next = modeOrder[(modeOrder.indexOf(layer.mode) + 1) % modeOrder.length];
            this.layerManager.setLayerState(layer.id, { visible: true, mode: next });
          }
        }, modeLabels[layer.mode] || layer.mode);
        titleRow.push(modeBtn);
      }

      const opVal = makeElement('span', { className: 'adp-val', style: { minWidth: '30px', textAlign: 'right' } }, `${Math.round(layer.opacity * 100)}%`);
      const opSlider = makeElement('input', {
        type: 'range',
        className: 'adp-range',
        min: 0, max: 100, step: 5,
        value: Math.round(layer.opacity * 100),
        oninput: (e) => {
          const pct = parseFloat(e.target.value);
          opVal.textContent = `${Math.round(pct)}%`;
          this.layerManager.setLayerState(layer.id, { opacity: pct / 100 }, false);
        }
      });

      this._layersBox.appendChild(makeElement('div', { className: 'adp-layer-row' }, [
        makeElement('div', { className: 'adp-row' }, titleRow),
        makeElement('div', { className: 'adp-row' }, [opSlider, opVal])
      ]));
    }
  }

  refreshPartsAndMarkup() {
    if (!this._partsBox) return;
    const parts = this.layerManager?.getParts ? this.layerManager.getParts() : [];
    const cadEls = (this.adapter?.cadElements || []).filter(el => el && !el.isTemporary && el.type !== 'object3d');

    this._partsBox.style.display = 'flex';
    this._partsBox.innerHTML = '';

    const hdrRow = makeElement('div', { className: 'adp-hdr' }, [
      makeElement('span', {}, `🧩 Parts & Markup (${parts.length + cadEls.length})`),
      makeElement('button', {
        className: 'adp-mini-btn',
        title: 'Activate Point tool (A, B, C...)',
        onclick: async (e) => {
          e.currentTarget.blur();
          if (typeof this.options.onToolSelect === 'function') await this.options.onToolSelect('point');
          else await this.slice.setTool('point');
          this.refresh();
        }
      }, '+ Pt A/B')
    ]);
    this._partsBox.appendChild(hdrRow);

    const filterRow = makeElement('div', { className: 'adp-row' }, [
      { id: 'all', label: `All (${parts.length + cadEls.length})` },
      { id: 'markup', label: `Markup (${cadEls.length})` },
      { id: 'model', label: `Parts (${parts.length})` }
    ].map(f => makeElement('button', {
      className: 'adp-btn' + (this._partsFilter === f.id ? ' active' : ''),
      onclick: (e) => {
        e.currentTarget.blur();
        this._partsFilter = f.id;
        this.refreshPartsAndMarkup();
      }
    }, f.label)));
    this._partsBox.appendChild(filterRow);

    const listEl = makeElement('div', { className: 'adp-part-list' });
    const modeOrder = ['solid', 'wireframe', 'edges', 'xray'];
    const modeShort = { solid: 'Sol', wireframe: 'Wire', edges: 'Edg', xray: 'XRay' };

    // 1. User & LLM Markup Items (Labeled Points A/B/C, Lines, Curves, Cross-Sections)
    if (this._partsFilter === 'all' || this._partsFilter === 'markup') {
      cadEls.forEach((el, idx) => {
        const isVis = el.visible !== false;
        const author = el.author === 'llm' ? 'llm' : 'user';
        const fallbackName = el.type === 'point'
          ? `Point ${el.label || '?'}`
          : `${el.type.charAt(0).toUpperCase() + el.type.slice(1)} #${idx + 1}`;
        const dispName = el.name || fallbackName;

        const chk = makeElement('input', {
          type: 'checkbox',
          checked: isVis,
          title: 'Show / Hide (hidden items do not snap)',
          style: { accentColor: '#00f2fe', cursor: 'pointer' },
          onchange: (e) => {
            el.visible = e.target.checked;
            if (this.layerManager?.applyCadElementAppearance) {
              this.layerManager.applyCadElementAppearance(el, this.layerManager.getLayer('sketch'));
            } else if (el.threejsObject) {
              el.threejsObject.visible = el.visible;
            }
            this.refreshPartsAndMarkup();
          }
        });

        const tag = makeElement('span', { className: `adp-tag ${author}` }, author === 'llm' ? 'LLM' : 'You');

        const nameEl = makeElement('span', {
          className: 'adp-part-name' + (isVis ? '' : ' hidden'),
          title: `${dispName} (click to rename)`,
          onclick: () => {
            const next = window.prompt(el.type === 'point' ? 'Point label (e.g. A, B, Valley):' : 'Item name:', el.type === 'point' ? (el.label || dispName) : dispName);
            if (!next || !next.trim()) return;
            if (el.type === 'point' && typeof el.setLabel === 'function') {
              el.setLabel(next.trim());
            } else {
              el.name = next.trim();
            }
            this.refreshPartsAndMarkup();
          }
        }, dispName);

        const rowChildren = [chk, tag, nameEl];

        if (el.type === 'rectangle' || el.type === 'capsule' || el.closed) {
          const curM = el.displayMode || 'solid';
          rowChildren.push(makeElement('button', {
            className: 'adp-mini-btn',
            title: 'Cycle Solid / Wire / X-Ray',
            onclick: () => {
              const nextM = curM === 'solid' ? 'wireframe' : (curM === 'wireframe' ? 'xray' : 'solid');
              el.displayMode = nextM;
              this.layerManager?.applyCadElementAppearance?.(el, this.layerManager.getLayer('sketch'));
              this.refreshPartsAndMarkup();
            }
          }, modeShort[curM] || 'Sol'));
        }

        if (typeof this.options.onManipulateItem === 'function') {
          rowChildren.push(makeElement('button', {
            className: 'adp-mini-btn',
            title: 'Quick SmartPlane Gizmo (2-Plane Flip move in 3D)',
            onclick: () => this.options.onManipulateItem({ kind: 'cad', element: el })
          }, '🎛'));
        }

        rowChildren.push(makeElement('button', {
          className: 'adp-mini-btn',
          title: 'Delete markup item',
          style: { color: '#ff7b72' },
          onclick: () => {
            if (typeof globalThis.ElementOperations !== 'undefined') {
              globalThis.ElementOperations.deleteElement(el, this.adapter.cadElements);
            }
            this.refreshPartsAndMarkup();
          }
        }, '✕'));

        listEl.appendChild(makeElement('div', { className: 'adp-part-row' }, rowChildren));
      });
    }

    // 2. Model Parts (discovered from 3D object)
    if (this._partsFilter === 'all' || this._partsFilter === 'model') {
      parts.forEach((part) => {
        const chk = makeElement('input', {
          type: 'checkbox',
          checked: part.visible,
          title: 'Show / Hide part (hidden parts do not snap)',
          style: { accentColor: '#00f2fe', cursor: 'pointer' },
          onchange: (e) => {
            this.layerManager.setPartState(part.id, { visible: e.target.checked });
          }
        });

        const tag = makeElement('span', { className: 'adp-tag model' }, 'Part');
        const nameEl = makeElement('span', {
          className: 'adp-part-name' + (part.visible ? '' : ' hidden'),
          title: `${part.label} [${part.layerId}]`
        }, part.label);

        const rowChildren = [chk, tag, nameEl];

        if (part.allowMode) {
          rowChildren.push(makeElement('button', {
            className: 'adp-mini-btn',
            title: 'Cycle part Solid / Wire / Edges / X-Ray',
            onclick: () => {
              const nextM = modeOrder[(modeOrder.indexOf(part.mode) + 1) % modeOrder.length];
              this.layerManager.setPartState(part.id, { visible: true, mode: nextM });
            }
          }, modeShort[part.mode] || 'Sol'));
        }

        if (typeof this.options.onManipulateItem === 'function' && part.object) {
          rowChildren.push(makeElement('button', {
            className: 'adp-mini-btn',
            title: 'Attach Quick SmartPlane Gizmo to this part',
            onclick: () => this.options.onManipulateItem({ kind: 'part', part })
          }, '🎛'));
        }

        listEl.appendChild(makeElement('div', { className: 'adp-part-row' }, rowChildren));
      });
    }

    if (listEl.children.length === 0) {
      listEl.appendChild(makeElement('div', { className: 'adp-hint', style: { padding: '4px' } }, 'No items yet — drop Pt A/B, draw a line, or slice X-Section.'));
    }

    this._partsBox.appendChild(listEl);
  }

  _buildCompassControls() {
    if (!this._compassSettingsBox || !this.accuDraw) return;
    this._compassSettingsBox.innerHTML = '';
    const opts = this.accuDraw.options;

    const details = makeElement('details', {}, [
      makeElement('summary', { style: { cursor: 'pointer', fontSize: '10px', fontWeight: '700', color: '#58a6ff', textTransform: 'uppercase' } }, '▸ Compass Settings'),
      this._makeRange('Compass Scale', 0.3, 2.5, 0.05, opts.userScaleMultiplier || 1.0, 'x', (v) => {
        opts.userScaleMultiplier = v;
        this.accuDraw.syncScaleToView(null, true);
      }),
      this._makeRange('Opacity', 0.1, 1.0, 0.05, opts.opacity ?? 0.35, '', (v) => {
        this.accuDraw.update({ opacity: v });
      }),
      this._makeRange('Square ↔ Circle', 0, 1, 0.05, opts.squircleAmount ?? 0.48, '', (v) => {
        this.accuDraw.setSquircleAnimated(v, 0);
      })
    ]);
    this._compassSettingsBox.appendChild(details);
  }

  refresh() {
    if (!this.adapter) return;
    const activeCmd = this.adapter.activeCommand;
    let activeId = this.adapter.accuDrawActive === false ? 'orbit' : null;
    if (activeCmd && this.adapter.commands) {
      const m = Object.keys(this.adapter.commands).find(k => this.adapter.commands[k] === activeCmd);
      if (m) activeId = m;
    }

    this._toolBtns.forEach((btn, id) => {
      btn.classList.toggle('active', id === activeId);
    });

    if (this._indexBtn) {
      const idxOn = this.adapter.indexEnabled !== false;
      this._indexBtn.textContent = idxOn ? '⌖ Index: ON' : '⚠ No-Index';
      this._indexBtn.classList.toggle('active', idxOn);
      this._indexBtn.classList.toggle('warn', !idxOn);
    }

    if (!this._toolSettingsBox) return;
    this._toolSettingsBox.innerHTML = '';
    this._toolSettingsBox.appendChild(makeElement('div', { className: 'adp-hdr' }, 'Active Tool Settings'));

    const colors = ['#00ff88', '#00f2fe', '#facc15', '#ff5e7e', '#c084fc'];
    const swRow = makeElement('div', { className: 'adp-row' }, [
      makeElement('span', {}, 'Color:'),
      makeElement('div', { style: { display: 'flex', gap: '4px' } }, colors.map(hex =>
        makeElement('div', {
          style: {
            width: '16px', height: '16px', borderRadius: '4px', cursor: 'pointer',
            backgroundColor: hex,
            border: (this.adapter.currentColor || '').toLowerCase() === hex ? '2px solid #fff' : '1px solid rgba(255,255,255,0.25)'
          },
          onclick: () => {
            this.slice.setColor(hex);
            this.adapter.refreshMousePosition?.();
            this.refresh();
          }
        })
      ))
    ]);
    this._toolSettingsBox.appendChild(swRow);

    this._toolSettingsBox.appendChild(this._makeRange('Line Width', 1, 12, 1, this.adapter.lineWidth || 3, 'px', (v) => {
      this.slice.setLineWidth(v);
      this.adapter.refreshMousePosition?.();
    }));

    if (activeCmd && typeof activeCmd.getCommandSettings === 'function') {
      const settings = activeCmd.getCommandSettings();
      const compassSize = this.accuDraw?.options?.size || 1.0;
      const uScale = this.adapter.accuDrawLogic?.unitScale || 1.0;
      const uLabel = this.adapter.accuDrawLogic?.unitLabel || 'm';
      settings.forEach((s) => {
        if (s.type === 'checkbox') {
          const chk = makeElement('input', {
            type: 'checkbox',
            checked: Boolean(s.value),
            style: { accentColor: '#00f2fe' },
            onchange: (e) => { s.callback(e.target.checked); e.target.blur(); }
          });
          this._toolSettingsBox.appendChild(makeElement('label', { className: 'adp-row', style: { cursor: 'pointer' } }, [s.label, chk]));
        } else if (s.type === 'slider') {
          const isMm = uScale <= 0.002 && (s.id === 'roundingRadius' || s.id === 'capsuleRadius');
          if (isMm) {
            const curMm = (Number(s.value) || 0) / uScale;
            this._toolSettingsBox.appendChild(this._makeRange(s.label, 0, 20, 0.5, curMm, uLabel, (mmVal) => {
              s.callback(mmVal * uScale);
            }));
          } else {
            const maxVal = s.id === 'roundingRadius' ? Math.min(s.max ?? 2, Math.max(0.02, compassSize * 0.6)) : (s.max ?? 2);
            const stepVal = s.id === 'roundingRadius' ? Math.max(0.0005, maxVal / 40) : (s.step ?? 0.05);
            this._toolSettingsBox.appendChild(this._makeRange(s.label, s.min ?? 0, maxVal, stepVal, Math.min(maxVal, s.value ?? 0), '', (v) => {
              s.callback(v);
            }));
          }
        }
      });
    }
  }

  hide() {
    if (this.dialog?.element) this.dialog.element.style.display = 'none';
  }

  destroy() {
    if (this._layerUnsub) {
      try { this._layerUnsub(); } catch (e) {}
      this._layerUnsub = null;
    }
    if (this.dialog?.close) {
      try { this.dialog.close(); } catch (e) {}
    }
    this.dialog = null;
  }
}

globalThis.AccuDrawPanel = AccuDrawPanel;
if (typeof module !== 'undefined' && module.exports) module.exports = AccuDrawPanel;