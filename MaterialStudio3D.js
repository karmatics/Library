// ============================================================================
// MaterialStudio3D - Shared Live PBR & Preset Material Editor
// Works uniformly across imported Sketchfab GLBs, procedural Workshop props,
// and Basic3D-forked standalone apps. Preserves original materials for instant
// revert, supports per-slot or whole-object editing, and provides UITools UI.
// ============================================================================
class MaterialStudio3D {
  static _getTHREE(fallback = null) {
    return fallback || globalThis.THREE || null;
  }

  static _isSkipMesh(node) {
    if (!node || !node.isMesh || !node.material) return true;
    return Boolean(
      node.userData?.isAccuDrawManipulator ||
      node.userData?.isPivotMarker ||
      node.userData?.isInspectorHelper ||
      node.userData?.isInspectorOverlay ||
      node.userData?.isSupportSurfaceHighlight ||
      node.userData?.isDjActivityRing ||
      node.userData?.isGlass
    );
  }

  static snapshotOriginals(rootObj) {
    if (!rootObj) return 0;
    let count = 0;
    rootObj.traverse((node) => {
      if (MaterialStudio3D._isSkipMesh(node)) return;
      if (!node.userData._matStudioOrig) {
        node.userData._matStudioOrig = Array.isArray(node.material)
          ? node.material.slice()
          : node.material;
      }
      count++;
    });
    return count;
  }

  static restoreOriginals(rootObj) {
    if (!rootObj) return 0;
    let restored = 0;
    rootObj.traverse((node) => {
      if (!node.isMesh || !node.userData?._matStudioOrig) return;
      const cur = node.material;
      const orig = node.userData._matStudioOrig;
      if (cur !== orig) {
        MaterialStudio3D._disposeWorking(cur, orig);
        node.material = Array.isArray(orig) ? orig.slice() : orig;
        restored++;
      }
    });
    if (rootObj.userData) {
      delete rootObj.userData._matStudioPreset;
    }
    return restored;
  }

  static _disposeWorking(cur, orig) {
    const origSet = new Set(Array.isArray(orig) ? orig : [orig]);
    const list = Array.isArray(cur) ? cur : [cur];
    for (const m of list) {
      if (m && !origSet.has(m) && m.userData?._matStudioWorking) {
        try { m.dispose(); } catch (e) {}
      }
    }
  }

  static _collectSlots(rootObj) {
    const slots = [];
    if (!rootObj) return slots;
    MaterialStudio3D.snapshotOriginals(rootObj);
    rootObj.traverse((node) => {
      if (MaterialStudio3D._isSkipMesh(node)) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((m, idx) => {
        if (!m) return;
        slots.push({
          mesh: node,
          matIndex: idx,
          isArray: Array.isArray(node.material),
          mat: m,
          label: `${node.name || 'mesh'}${mats.length > 1 ? `[${idx}]` : ''}: ${m.name || m.type || 'mat'}`
        });
      });
    });
    return slots;
  }

  static getSummary(rootObj) {
    const slots = MaterialStudio3D._collectSlots(rootObj);
    if (slots.length === 0) {
      return {
        slotCount: 0,
        slots: [],
        preset: rootObj?.userData?._matStudioPreset || 'original',
        color: '#cbd5e1',
        roughness: 0.5,
        metalness: 0.2,
        clearcoat: 0.0,
        emissiveIntensity: 0.0,
        opacity: 1.0,
        wireframe: false
      };
    }

    let rSum = 0, mSum = 0, cSum = 0, eSum = 0, oSum = 0;
    let firstCol = '#cbd5e1';
    let firstGotCol = false;
    let wireCount = 0;

    for (const s of slots) {
      const m = s.mat;
      if (!firstGotCol && m.color) {
        firstCol = '#' + m.color.getHexString();
        firstGotCol = true;
      }
      rSum += m.roughness !== undefined ? m.roughness : 0.5;
      mSum += m.metalness !== undefined ? m.metalness : 0.0;
      cSum += m.clearcoat !== undefined ? m.clearcoat : 0.0;
      eSum += m.emissiveIntensity !== undefined ? m.emissiveIntensity : 0.0;
      oSum += m.opacity !== undefined ? m.opacity : 1.0;
      if (m.wireframe) wireCount++;
    }

    const n = slots.length;
    return {
      slotCount: n,
      slots,
      preset: rootObj?.userData?._matStudioPreset || 'original',
      color: firstCol,
      roughness: +(rSum / n).toFixed(2),
      metalness: +(mSum / n).toFixed(2),
      clearcoat: +(cSum / n).toFixed(2),
      emissiveIntensity: +(eSum / n).toFixed(2),
      opacity: +(oSum / n).toFixed(2),
      wireframe: wireCount > 0 && wireCount >= Math.ceil(n * 0.5)
    };
  }

  static _ensurePhysicalClone(THREE, origMat, upgradePhysical = false) {
    if (!origMat) return null;
    if (origMat.userData?._matStudioWorking && (!upgradePhysical || origMat.isMeshPhysicalMaterial)) {
      return origMat;
    }

    let nextMat;
    if (upgradePhysical && !origMat.isMeshPhysicalMaterial && THREE.MeshPhysicalMaterial) {
      nextMat = new THREE.MeshPhysicalMaterial({
        color: origMat.color ? origMat.color.clone() : new THREE.Color(0xffffff),
        map: origMat.map || null,
        normalMap: origMat.normalMap || null,
        roughnessMap: origMat.roughnessMap || null,
        metalnessMap: origMat.metalnessMap || null,
        bumpMap: origMat.bumpMap || null,
        bumpScale: origMat.bumpScale || 0.015,
        roughness: origMat.roughness !== undefined ? origMat.roughness : 0.4,
        metalness: origMat.metalness !== undefined ? origMat.metalness : 0.1,
        emissive: origMat.emissive ? origMat.emissive.clone() : new THREE.Color(0x000000),
        emissiveIntensity: origMat.emissiveIntensity || 0,
        transparent: Boolean(origMat.transparent),
        opacity: origMat.opacity !== undefined ? origMat.opacity : 1.0,
        wireframe: Boolean(origMat.wireframe),
        envMap: origMat.envMap || null,
        envMapIntensity: origMat.envMapIntensity !== undefined ? origMat.envMapIntensity : 1.0
      });
    } else if (typeof origMat.clone === 'function') {
      nextMat = origMat.clone();
    } else {
      return origMat;
    }

    nextMat.userData = { ...(nextMat.userData || {}), _matStudioWorking: true };
    if (origMat.userData?._matStudioWorking) {
      try { origMat.dispose(); } catch (e) {}
    }
    return nextMat;
  }

  static updateMaterialProps(THREE, rootObj, patch = {}, opts = {}) {
    const T = MaterialStudio3D._getTHREE(THREE);
    if (!T || !rootObj) return false;
    MaterialStudio3D.snapshotOriginals(rootObj);

    const targetSlotIndex = opts.slotIndex !== undefined && opts.slotIndex !== null && opts.slotIndex >= 0
      ? Number(opts.slotIndex)
      : -1;
    const needPhysical = patch.clearcoat !== undefined && Number(patch.clearcoat) > 0.001;

    let globalIdx = 0;
    rootObj.traverse((node) => {
      if (MaterialStudio3D._isSkipMesh(node)) return;
      const wasArray = Array.isArray(node.material);
      const mats = wasArray ? node.material.slice() : [node.material];
      let changed = false;

      for (let i = 0; i < mats.length; i++) {
        const myIdx = globalIdx++;
        if (targetSlotIndex !== -1 && myIdx !== targetSlotIndex) continue;
        const m = MaterialStudio3D._ensurePhysicalClone(T, mats[i], needPhysical);
        if (!m) continue;

        if (patch.color !== undefined && m.color) {
          m.color.set(patch.color);
        }
        if (patch.roughness !== undefined && 'roughness' in m) {
          m.roughness = Math.max(0.02, Math.min(1.0, Number(patch.roughness)));
        }
        if (patch.metalness !== undefined && 'metalness' in m) {
          m.metalness = Math.max(0.0, Math.min(1.0, Number(patch.metalness)));
        }
        if (patch.clearcoat !== undefined && 'clearcoat' in m) {
          m.clearcoat = Math.max(0.0, Math.min(1.0, Number(patch.clearcoat)));
          m.clearcoatRoughness = 0.08;
        }
        if (patch.emissive !== undefined && m.emissive) {
          m.emissive.set(patch.emissive);
        }
        if (patch.emissiveIntensity !== undefined && 'emissiveIntensity' in m) {
          const ei = Math.max(0.0, Math.min(3.0, Number(patch.emissiveIntensity)));
          m.emissiveIntensity = ei;
          if (ei > 0.01 && m.emissive && m.emissive.getHex() === 0 && m.color) {
            m.emissive.copy(m.color);
          }
        }
        if (patch.opacity !== undefined) {
          const op = Math.max(0.12, Math.min(1.0, Number(patch.opacity)));
          m.opacity = op;
          m.transparent = op < 0.99;
        }
        if (patch.wireframe !== undefined && 'wireframe' in m) {
          m.wireframe = Boolean(patch.wireframe);
        }
        if (opts.envMap && 'envMap' in m && !m.envMap) {
          m.envMap = opts.envMap;
          m.envMapIntensity = 1.45;
        }
        m.needsUpdate = true;
        mats[i] = m;
        changed = true;
      }

      if (changed) {
        node.material = wasArray ? mats : mats[0];
      }
    });

    if (rootObj.userData) {
      rootObj.userData._matStudioPreset = opts.presetName || 'custom';
    }
    return true;
  }

  static getPresets() {
    return [
      { id: 'original', label: '↺ Original' },
      { id: 'chrome', label: '✨ Chrome' },
      { id: 'brushed_steel', label: '⚙ Steel' },
      { id: 'warm_brass', label: '🥇 Brass' },
      { id: 'matte_clay', label: '🏺 Clay' },
      { id: 'glossy_plastic', label: '🧊 Gloss' },
      { id: 'cyber_cyan', label: '💠 Cyber' },
      { id: 'obsidian', label: '🖤 Obsidian' }
    ];
  }

  static applyPreset(THREE, rootObj, presetId = 'original', opts = {}) {
    const T = MaterialStudio3D._getTHREE(THREE);
    if (!T || !rootObj) return false;
    MaterialStudio3D.snapshotOriginals(rootObj);

    if (presetId === 'original') {
      MaterialStudio3D.restoreOriginals(rootObj);
      return true;
    }

    const envMap = opts.envMap || null;
    if (presetId === 'chrome') {
      rootObj.traverse((node) => {
        if (MaterialStudio3D._isSkipMesh(node)) return;
        const orig = node.userData._matStudioOrig;
        const wasArray = Array.isArray(orig);
        const origList = wasArray ? orig : [orig];
        const nextList = origList.map((om) => {
          const lum = om?.color ? (0.299 * om.color.r + 0.587 * om.color.g + 0.114 * om.color.b) : 1.0;
          if (opts.preserveDarkTrim !== false && lum < 0.22) {
            return MaterialStudio3D._ensurePhysicalClone(T, om, false);
          }
          const cm = MaterialStudio3D._ensurePhysicalClone(T, om, true);
          cm.color?.setHex(0xf1f5f9);
          cm.metalness = 0.96;
          cm.roughness = 0.08;
          if ('clearcoat' in cm) cm.clearcoat = 0.78;
          if (envMap && 'envMap' in cm) {
            cm.envMap = envMap;
            cm.envMapIntensity = 1.65;
          }
          cm.needsUpdate = true;
          return cm;
        });
        MaterialStudio3D._disposeWorking(node.material, orig);
        node.material = wasArray ? nextList : nextList[0];
      });
      rootObj.userData._matStudioPreset = 'chrome';
      return true;
    }

    const map = {
      brushed_steel: { color: '#94a3b8', metalness: 0.82, roughness: 0.34, clearcoat: 0.1, emissiveIntensity: 0, wireframe: false },
      warm_brass:    { color: '#d9a84e', metalness: 0.86, roughness: 0.24, clearcoat: 0.25, emissiveIntensity: 0, wireframe: false },
      matte_clay:    { color: '#d4d7dc', metalness: 0.04, roughness: 0.88, clearcoat: 0.0, emissiveIntensity: 0, wireframe: false },
      glossy_plastic:{ metalness: 0.02, roughness: 0.16, clearcoat: 1.0, emissiveIntensity: 0, wireframe: false },
      cyber_cyan:    { color: '#0ea5e9', emissive: '#00f2fe', metalness: 0.45, roughness: 0.26, clearcoat: 0.6, emissiveIntensity: 0.65, wireframe: false },
      obsidian:      { color: '#161b22', metalness: 0.28, roughness: 0.68, clearcoat: 0.15, emissiveIntensity: 0, wireframe: false }
    };

    const spec = map[presetId];
    if (!spec) return false;
    return MaterialStudio3D.updateMaterialProps(T, rootObj, spec, { ...opts, presetName: presetId });
  }

  static openDialog(threeCtx, targetObj, opts = {}) {
    const T = MaterialStudio3D._getTHREE(threeCtx?.THREE);
    if (!T || !targetObj || typeof UITools === 'undefined') return null;

    if (MaterialStudio3D._activeDialog?.element && document.body.contains(MaterialStudio3D._activeDialog.element)) {
      MaterialStudio3D._activeDialog.close();
    }

    MaterialStudio3D.snapshotOriginals(targetObj);
    const label = targetObj.userData?.roomPropLabel || targetObj.name || '3D Object';
    let selectedSlot = -1;

    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;color:#cbd5e1;font-size:11px;font-family:monospace;';

    const envMap = opts.envMap || threeCtx?.scene?.environment || null;
    const notifyChanged = () => {
      opts.onChanged?.(targetObj);
    };

    const summary = MaterialStudio3D.getSummary(targetObj);
    const slotSel = document.createElement('select');
    slotSel.style.cssText = 'width:100%;background:#0d1117;color:#7dd3fc;border:1px solid #30363d;border-radius:4px;padding:4px 6px;font-size:10.5px;font-family:monospace;';
    const allOpt = document.createElement('option');
    allOpt.value = '-1';
    allOpt.textContent = `All Material Slots (${summary.slotCount})`;
    slotSel.appendChild(allOpt);
    summary.slots.forEach((s, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${idx + 1}. ${s.label}`;
      slotSel.appendChild(opt);
    });
    slotSel.onchange = () => {
      selectedSlot = parseInt(slotSel.value, 10);
      syncFromTarget();
    };

    const presetGrid = document.createElement('div');
    presetGrid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:4px;';
    const presetBtns = {};

    MaterialStudio3D.getPresets().forEach((p) => {
      const b = document.createElement('button');
      b.textContent = p.label;
      b.style.cssText = 'padding:4px 3px;font-size:10px;font-family:monospace;background:#161b22;color:#e2e8f0;border:1px solid #30363d;border-radius:4px;cursor:pointer;';
      b.onclick = () => {
        MaterialStudio3D.applyPreset(T, targetObj, p.id, { envMap });
        syncFromTarget();
        notifyChanged();
      };
      presetBtns[p.id] = b;
      presetGrid.appendChild(b);
    });

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = summary.color;
    colorInput.style.cssText = 'width:34px;height:22px;border:none;background:none;cursor:pointer;';
    colorInput.oninput = () => {
      MaterialStudio3D.updateMaterialProps(T, targetObj, { color: colorInput.value }, { slotIndex: selectedSlot, envMap });
      notifyChanged();
    };

    const colorRow = document.createElement('div');
    colorRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;background:#0b111c;padding:4px 8px;border-radius:5px;border:1px solid #1e293b;';
    const wireChk = document.createElement('input');
    wireChk.type = 'checkbox';
    wireChk.checked = summary.wireframe;
    wireChk.onchange = () => {
      MaterialStudio3D.updateMaterialProps(T, targetObj, { wireframe: wireChk.checked }, { slotIndex: selectedSlot, envMap });
      notifyChanged();
    };
    const wireLbl = document.createElement('label');
    wireLbl.style.cssText = 'display:flex;align-items:center;gap:5px;cursor:pointer;color:#93c5fd;';
    wireLbl.append(wireChk, document.createTextNode('Wireframe'));

    const colorLeft = document.createElement('div');
    colorLeft.style.cssText = 'display:flex;align-items:center;gap:6px;';
    colorLeft.append(document.createTextNode('Base Color:'), colorInput);
    colorRow.append(colorLeft, wireLbl);

    const sliders = {};
    const makeSlider = (lbl, key, min, max, step, initVal) => {
      const valSpan = document.createElement('span');
      valSpan.style.color = '#fbbf24';
      valSpan.textContent = Number(initVal).toFixed(2);
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = String(min);
      inp.max = String(max);
      inp.step = String(step);
      inp.value = String(initVal);
      inp.style.width = '100%';
      inp.oninput = () => {
        const v = parseFloat(inp.value);
        valSpan.textContent = v.toFixed(2);
        MaterialStudio3D.updateMaterialProps(T, targetObj, { [key]: v }, { slotIndex: selectedSlot, envMap });
        notifyChanged();
      };
      sliders[key] = { inp, valSpan };
      const box = document.createElement('div');
      const hdr = document.createElement('div');
      hdr.style.cssText = 'display:flex;justify-content:space-between;font-size:10px;';
      hdr.append(document.createTextNode(lbl), valSpan);
      box.append(hdr, inp);
      return box;
    };

    const syncFromTarget = () => {
      const s = MaterialStudio3D.getSummary(targetObj);
      const activeSlot = selectedSlot >= 0 && s.slots[selectedSlot] ? s.slots[selectedSlot].mat : null;
      colorInput.value = activeSlot?.color ? ('#' + activeSlot.color.getHexString()) : s.color;
      wireChk.checked = activeSlot ? Boolean(activeSlot.wireframe) : s.wireframe;

      const setS = (k, v) => {
        if (!sliders[k]) return;
        sliders[k].inp.value = String(v);
        sliders[k].valSpan.textContent = Number(v).toFixed(2);
      };
      setS('roughness', activeSlot?.roughness !== undefined ? activeSlot.roughness : s.roughness);
      setS('metalness', activeSlot?.metalness !== undefined ? activeSlot.metalness : s.metalness);
      setS('clearcoat', activeSlot?.clearcoat !== undefined ? activeSlot.clearcoat : s.clearcoat);
      setS('emissiveIntensity', activeSlot?.emissiveIntensity !== undefined ? activeSlot.emissiveIntensity : s.emissiveIntensity);
      setS('opacity', activeSlot?.opacity !== undefined ? activeSlot.opacity : s.opacity);

      Object.entries(presetBtns).forEach(([id, btn]) => {
        const on = s.preset === id;
        btn.style.background = on ? '#0f2d38' : '#161b22';
        btn.style.borderColor = on ? '#38bdf8' : '#30363d';
        btn.style.color = on ? '#7dd3fc' : '#e2e8f0';
      });
    };

    wrap.append(
      slotSel,
      presetGrid,
      colorRow,
      makeSlider('Roughness', 'roughness', 0.02, 1.0, 0.02, summary.roughness),
      makeSlider('Metalness', 'metalness', 0.0, 1.0, 0.02, summary.metalness),
      makeSlider('Clearcoat Gloss', 'clearcoat', 0.0, 1.0, 0.02, summary.clearcoat),
      makeSlider('Emissive Glow', 'emissiveIntensity', 0.0, 2.5, 0.05, summary.emissiveIntensity),
      makeSlider('Opacity', 'opacity', 0.15, 1.0, 0.02, summary.opacity)
    );

    syncFromTarget();

    const dlg = UITools.makeDialog({
      env: opts.env || null,
      title: `🎨 Material Studio — ${label}`,
      contentElement: wrap,
      size: [330, 420],
      position: [Math.max(20, window.innerWidth - 360), 70],
      transparent: true,
      onClose: () => {
        if (MaterialStudio3D._activeDialog === dlg) MaterialStudio3D._activeDialog = null;
      }
    });
    MaterialStudio3D._activeDialog = dlg;
    return dlg;
  }
}

globalThis.MaterialStudio3D = MaterialStudio3D;
if (typeof window !== 'undefined') window.MaterialStudio3D = MaterialStudio3D;
if (typeof module !== 'undefined' && module.exports) module.exports = MaterialStudio3D;