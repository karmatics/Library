/**
 * LunoIconLab — Lazy-loaded Visual Icon Browser, Inspector & Per-App Subset Sync Tool.
 * Open via LunoIconLab.open() (wired into Luno's Tools menu).
 */
class LunoIconLab {
  static _dialog = null;
  static _overlay = null;
  static _selected = new Set();
  static _inspected = 'home';
  static _search = '';
  static _category = 'All';
  static _previewSize = 24;
  static _previewColor = '#e2e8f0';
  static _targetProject = null;
  static _statusMsg = '';

  static _resolveLibUrl(fileName) {
    const isStatic = typeof LunoFileSystem !== 'undefined' && LunoFileSystem.isStaticHosting && LunoFileSystem.isStaticHosting();
    if (!isStatic) return '/Library/' + fileName;
    const host = (typeof window !== 'undefined' && window.location && window.location.hostname) || '';
    const user = host.endsWith('.github.io') ? host.split('.')[0] : 'karmatics';
    return 'https://' + user.toLowerCase() + '.github.io/Library/' + fileName;
  }

  static _loadScript(fileName) {
    return new Promise((resolve, reject) => {
      const primary = LunoIconLab._resolveLibUrl(fileName);
      const fallback = 'https://karmatics.github.io/Library/' + fileName;
      const s = document.createElement('script');
      s.src = primary;
      s.onload = () => resolve(true);
      s.onerror = () => {
        if (primary === fallback) return reject(new Error('Failed to load ' + fileName));
        const s2 = document.createElement('script');
        s2.src = fallback;
        s2.onload = () => resolve(true);
        s2.onerror = () => reject(new Error('Failed to load ' + fileName));
        document.head.appendChild(s2);
      };
      document.head.appendChild(s);
    });
  }

  static async ensureDeps() {
    if (typeof globalThis.SvgIcons === 'undefined') {
      await LunoIconLab._loadScript('SvgIcons.js');
    }
    if (typeof globalThis.SvgIconCatalog === 'undefined') {
      await LunoIconLab._loadScript('SvgIconCatalog.js');
    }
    if (typeof globalThis.SvgIcons !== 'undefined' && typeof globalThis.SvgIconCatalog !== 'undefined') {
      globalThis.SvgIcons.register(globalThis.SvgIconCatalog.ICONS);
    }
  }

  static async open(opts = {}) {
    await LunoIconLab.ensureDeps();
    if (opts.project) {
      LunoIconLab._targetProject = opts.project;
    } else if (!LunoIconLab._targetProject) {
      LunoIconLab._targetProject = (typeof ClientApp !== 'undefined' && ClientApp.getTargetProject)
        ? ClientApp.getTargetProject()
        : 'Luno';
    }

    if (LunoIconLab._dialog && LunoIconLab._dialog.element && LunoIconLab._dialog.element.isConnected) {
      LunoIconLab._dialog.bringToFront?.();
      LunoIconLab.render();
      return LunoIconLab;
    }

    if (LunoIconLab._overlay && LunoIconLab._overlay.isConnected) {
      LunoIconLab.render();
      return LunoIconLab;
    }

    const host = document.createElement('div');
    host.id = 'luno-icon-lab-body';
    host.style.cssText = 'display:flex;flex-direction:column;gap:10px;height:100%;font-family:monospace;color:#e2e8f0;box-sizing:border-box;';
    LunoIconLab._bodyEl = host;

    if (typeof UITools !== 'undefined' && typeof UITools.makeDialog === 'function') {
      const w = Math.min(860, (window.innerWidth || 900) - 24);
      const h = Math.min(680, (window.innerHeight || 720) - 36);
      LunoIconLab._dialog = UITools.makeDialog({
        title: '🎯 Luno SVG Icon Library & Per-App Sync (89 Icons)',
        stateId: 'luno_icon_lab_dialog',
        size: [w, h],
        position: [Math.max(12, Math.round(((window.innerWidth || 900) - w) / 2)), 20],
        contentElement: host,
        appendTo: document.body,
        onClose: () => {
          LunoIconLab._dialog = null;
          LunoIconLab._bodyEl = null;
        }
      });
    } else {
      const overlay = document.createElement('div');
      overlay.id = 'luno-icon-lab-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.82);z-index:9955;display:flex;align-items:center;justify-content:center;padding:12px;backdrop-filter:blur(6px);';
      const card = document.createElement('div');
      card.style.cssText = 'width:min(880px,96vw);height:min(700px,92vh);background:#161b22;border:2px solid #00f2fe;border-radius:12px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 16px 40px rgba(0,0,0,0.8);';
      const hdr = document.createElement('div');
      hdr.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:#0d1117;border-bottom:1px solid #30363d;font-family:monospace;';
      hdr.innerHTML = '<strong style="color:#00f2fe;font-size:0.92rem;">🎯 Luno SVG Icon Library & Per-App Sync</strong>';
      const closeBtn = document.createElement('button');
      closeBtn.textContent = '✖';
      closeBtn.style.cssText = 'background:#21262d;color:#ff7b72;border:1px solid #da3633;border-radius:5px;padding:3px 8px;cursor:pointer;font-weight:bold;';
      closeBtn.onclick = () => { overlay.remove(); LunoIconLab._overlay = null; LunoIconLab._bodyEl = null; };
      hdr.appendChild(closeBtn);
      const bodyWrap = document.createElement('div');
      bodyWrap.style.cssText = 'flex:1;min-height:0;padding:12px;overflow:hidden;display:flex;flex-direction:column;';
      bodyWrap.appendChild(host);
      card.append(hdr, bodyWrap);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
      LunoIconLab._overlay = overlay;
    }

    LunoIconLab.render();
    return LunoIconLab;
  }

  static _toast(msg, type = 'info') {
    LunoIconLab._statusMsg = msg;
    const statusEl = document.getElementById('luno-icon-lab-status');
    if (statusEl) {
      statusEl.textContent = msg;
      statusEl.style.color = type === 'error' ? '#ff7b72' : (type === 'success' ? '#3fb950' : '#00f2fe');
    }
    if (typeof ClientApp !== 'undefined' && ClientApp.showToast) {
      ClientApp.showToast(msg, type, '🎯');
    }
  }

  static _copy(text, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => LunoIconLab._toast(msg, 'success'));
    } else {
      prompt('Copy:', text);
    }
  }

  static scanProjectCode(filesMap, projectName) {
    const used = new Set();
    const unknown = new Set();
    const catalog = globalThis.SvgIconCatalog?.ICONS || {};
    const exts = ['.js', '.mjs', '.ts', '.tsx', '.jsx', '.html', '.htm'];

    for (const [rawPath, content] of Object.entries(filesMap || {})) {
      const clean = String(rawPath || '').replace(/\\/g, '/');
      if (!content || typeof content !== 'string') continue;
      if (clean.startsWith('Library/') || clean.toLowerCase().includes('/library/')) continue;
      if (clean.endsWith('/AppIcons.js') || clean === 'AppIcons.js') continue;
      if (!exts.some(ext => clean.toLowerCase().endsWith(ext))) continue;

      const callRe = /\bSvgIcons\.(?:draw|toSvgString|has)\(\s*["']([a-z0-9-]+)["']/g;
      let m;
      while ((m = callRe.exec(content)) !== null) {
        if (catalog[m[1]]) used.add(m[1]);
        else unknown.add(m[1]);
      }

      const tagRe = /@icons:\s*([a-z0-9-\s,]+)/gi;
      while ((m = tagRe.exec(content)) !== null) {
        m[1].split(/[\s,]+/).forEach(name => {
          const n = name.trim();
          if (!n) return;
          if (catalog[n]) used.add(n);
          else unknown.add(n);
        });
      }
    }

    return {
      project: projectName,
      used: Array.from(used).sort(),
      unknown: Array.from(unknown).sort()
    };
  }

  static async scanTargetProject(projectName) {
    const proj = projectName || LunoIconLab._targetProject || 'Luno';
    LunoIconLab._toast(`Scanning [${proj}] for SvgIcons usage...`, 'info');
    if (typeof LunoApiClient === 'undefined' || !LunoApiClient.fetchAllCode) {
      LunoIconLab._toast('LunoApiClient unavailable.', 'error');
      return null;
    }

    const res = await LunoApiClient.fetchAllCode(proj, { includeProjectLibrary: false });
    const scan = LunoIconLab.scanProjectCode(res?.filesMap || {}, proj);
    LunoIconLab._selected = new Set(scan.used);
    if (scan.used.length > 0 && !LunoIconLab._selected.has(LunoIconLab._inspected)) {
      LunoIconLab._inspected = scan.used[0];
    }
    const warn = scan.unknown.length ? ` (unknown: ${scan.unknown.join(', ')})` : '';
    LunoIconLab._toast(`Scan [${proj}]: found ${scan.used.length} icon(s)${warn}.`, scan.used.length ? 'success' : 'info');
    LunoIconLab.render();
    return scan;
  }

  static async syncSubsetToProject(projectName, iconNames) {
    const proj = projectName || LunoIconLab._targetProject || 'Luno';
    const names = Array.from(iconNames || LunoIconLab._selected).sort();
    if (names.length === 0) {
      LunoIconLab._toast('Select at least 1 icon (or Scan Project) before syncing.', 'error');
      return { success: false };
    }

    const subset = globalThis.SvgIcons.buildSubsetCode(names, globalThis.SvgIconCatalog.ICONS, { className: 'AppIcons' });
    const relIconPath = proj === 'Luno' ? 'app/AppIcons.js' : 'src/AppIcons.js';
    const filesToWrite = [
      { filePath: `${proj}/${relIconPath}`, content: subset.code, action: 'direct' }
    ];

    let updatedManifest = false;
    try {
      const metaRes = await LunoApiClient.fetchFsRead('luno.json', proj);
      if (metaRes && metaRes.success && metaRes.content) {
        const meta = JSON.parse(metaRes.content);
        let changed = false;

        if (Array.isArray(meta.library)) {
          if (!meta.library.includes('SvgIcons.js')) {
            meta.library.push('SvgIcons.js');
            changed = true;
          }
        } else {
          meta.library = ['SvgIcons.js'];
          changed = true;
        }

        if (Array.isArray(meta.main) && !meta.main.includes(relIconPath)) {
          const entryFile = meta.entrypoint?.file;
          const entryIdx = entryFile ? meta.main.indexOf(entryFile) : -1;
          if (entryIdx >= 0) meta.main.splice(entryIdx, 0, relIconPath);
          else meta.main.unshift(relIconPath);
          changed = true;
        }

        if (changed) {
          filesToWrite.push({
            filePath: `${proj}/luno.json`,
            content: JSON.stringify(meta, null, 2) + '\n',
            action: 'direct'
          });
          updatedManifest = true;
        }
      }
    } catch (e) {}

    const saveRes = await LunoApiClient.savePayload({
      files: filesToWrite,
      serverScript: '',
      project: proj
    }, proj);

    if (saveRes && saveRes.success) {
      const kb = (subset.code.length / 1024).toFixed(2);
      const manifestNote = updatedManifest ? ' + luno.json' : '';
      LunoIconLab._toast(`Synced ${subset.count} icon(s) (${kb} KB) to ${proj}/${relIconPath}${manifestNote}!`, 'success');
      if (typeof ClientApp !== 'undefined' && ClientApp.fetchCodebaseMetrics) {
        ClientApp.fetchCodebaseMetrics(proj);
      }
      return { success: true, count: subset.count, path: `${proj}/${relIconPath}` };
    }

    LunoIconLab._toast('Sync failed: ' + (saveRes?.error || 'Storage error'), 'error');
    return { success: false, error: saveRes?.error };
  }

  static _mk(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined) continue;
      if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'className') el.className = v;
      else if (k in el) {
        try { el[k] = v; } catch (e) { el.setAttribute(k, v); }
      } else el.setAttribute(k, v);
    }
    children.flat().forEach(c => {
      if (c === null || c === undefined) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }

  static render() {
    const body = LunoIconLab._bodyEl;
    if (!body || typeof globalThis.SvgIconCatalog === 'undefined') return;
    body.innerHTML = '';

    const mk = LunoIconLab._mk;
    const cats = globalThis.SvgIconCatalog.CATEGORIES;
    const allIcons = globalThis.SvgIconCatalog.ICONS;
    const proj = LunoIconLab._targetProject || 'Luno';

    // 1. Top Controls Bar (Search, Size, Color, Target Sync)
    const searchInput = mk('input', {
      type: 'text',
      value: LunoIconLab._search,
      placeholder: '🔍 Search 89 icons (e.g. chart, lock, cloud)...',
      style: { flex: '1 1 180px', padding: '6px 9px', background: '#070a13', color: '#00f2fe', border: '1px solid #30363d', borderRadius: '6px', fontSize: '0.78rem', fontFamily: 'monospace', outline: 'none' },
      oninput: (e) => { LunoIconLab._search = e.target.value.toLowerCase().trim(); renderGrid(); }
    });

    const sizeSel = mk('select', {
      title: 'Preview icon size',
      style: { background: '#070a13', color: '#cbd5e1', border: '1px solid #30363d', borderRadius: '6px', padding: '5px 7px', fontSize: '0.75rem', fontFamily: 'monospace' },
      onchange: (e) => { LunoIconLab._previewSize = parseInt(e.target.value, 10) || 24; LunoIconLab.render(); }
    }, [16, 20, 24, 32, 40].map(sz => mk('option', { value: String(sz), selected: LunoIconLab._previewSize === sz }, `${sz}px`)));

    const colorInput = mk('input', {
      type: 'color',
      value: LunoIconLab._previewColor.startsWith('#') ? LunoIconLab._previewColor : '#e2e8f0',
      title: 'Preview icon color',
      style: { width: '32px', height: '28px', padding: '1px', background: '#070a13', border: '1px solid #30363d', borderRadius: '6px', cursor: 'pointer' },
      oninput: (e) => { LunoIconLab._previewColor = e.target.value; LunoIconLab.render(); }
    });

    const projSelect = mk('select', {
      title: 'Target project for Scan & Sync',
      style: { background: '#0d1117', color: '#3fb950', border: '1px solid #238636', borderRadius: '6px', padding: '5px 8px', fontSize: '0.75rem', fontFamily: 'monospace', fontWeight: 'bold', maxWidth: '150px' },
      onchange: (e) => { LunoIconLab._targetProject = e.target.value; LunoIconLab.render(); }
    }, mk('option', { value: proj, selected: true }, `📁 ${proj}`));

    setTimeout(async () => {
      try {
        if (typeof LunoApiClient !== 'undefined' && LunoApiClient.fetchProjectsList && projSelect.isConnected) {
          const pData = await LunoApiClient.fetchProjectsList();
          if (pData && Array.isArray(pData.projects) && projSelect.isConnected) {
            projSelect.innerHTML = '';
            pData.projects.forEach(p => {
              if (!p || p.isLibrary || p.name === 'Library') return;
              projSelect.appendChild(mk('option', { value: p.name, selected: p.name === LunoIconLab._targetProject }, `📁 ${p.name}`));
            });
          }
        }
      } catch (e) {}
    }, 10);

    const btnScan = mk('button', {
      style: { padding: '6px 10px', background: '#003847', color: '#00f2fe', border: '1px solid #00f2fe', borderRadius: '6px', fontSize: '0.74rem', fontWeight: 'bold', cursor: 'pointer', fontFamily: 'monospace' },
      title: 'Scan target project for SvgIcons.draw(...) and @icons: comments',
      onclick: () => LunoIconLab.scanTargetProject(projSelect.value)
    }, '🔍 Scan Used');

    const btnSync = mk('button', {
      style: { padding: '6px 10px', background: '#238636', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '0.74rem', fontWeight: 'bold', cursor: 'pointer', fontFamily: 'monospace' },
      title: 'Write selected subset to target app (zero bloat)',
      onclick: () => LunoIconLab.syncSubsetToProject(projSelect.value, LunoIconLab._selected)
    }, `⚡ Sync (${LunoIconLab._selected.size})`);

    const btnClearSel = mk('button', {
      style: { padding: '6px 8px', background: '#21262d', color: '#94a3b8', border: '1px solid #30363d', borderRadius: '6px', fontSize: '0.72rem', cursor: 'pointer', fontFamily: 'monospace' },
      title: 'Clear selection',
      onclick: () => { LunoIconLab._selected.clear(); LunoIconLab.render(); }
    }, 'Clear');

    const topBar = mk('div', {
      style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }
    }, searchInput, sizeSel, colorInput, projSelect, btnScan, btnSync, btnClearSel);

    // 2. Category Pills
    const catBar = mk('div', {
      style: { display: 'flex', gap: '5px', overflowX: 'auto', paddingBottom: '2px', flexShrink: 0 }
    }, ['All', ...cats.map(c => c.name)].map(cName => {
      const active = LunoIconLab._category === cName;
      return mk('button', {
        style: {
          padding: '3px 9px', borderRadius: '12px', fontSize: '0.69rem', fontWeight: 'bold',
          cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: 'monospace',
          background: active ? '#271052' : '#0d1117',
          color: active ? '#d2a8ff' : '#8b949e',
          border: '1px solid ' + (active ? '#8257e5' : '#30363d')
        },
        onclick: () => { LunoIconLab._category = cName; LunoIconLab.render(); }
      }, cName);
    }));

    // 3. Icon Grid
    const gridWrap = mk('div', {
      style: {
        flex: '1', minHeight: '140px', overflowY: 'auto',
        display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))',
        gap: '6px', padding: '4px', background: '#070a13',
        border: '1px solid #21262d', borderRadius: '8px', alignContent: 'start'
      }
    });

    const renderGrid = () => {
      gridWrap.innerHTML = '';
      const q = LunoIconLab._search;
      let names = [];
      if (LunoIconLab._category === 'All') {
        names = Object.keys(allIcons);
      } else {
        const catObj = cats.find(c => c.name === LunoIconLab._category);
        names = catObj ? catObj.icons : Object.keys(allIcons);
      }
      if (q) names = names.filter(n => n.toLowerCase().includes(q));

      if (names.length === 0) {
        gridWrap.appendChild(mk('div', { style: { gridColumn: '1/-1', padding: '20px', textAlign: 'center', color: '#64748b' } }, 'No icons matched "' + q + '".'));
        return;
      }

      names.forEach(name => {
        const isChecked = LunoIconLab._selected.has(name);
        const isInspected = LunoIconLab._inspected === name;
        const card = mk('div', {
          style: {
            position: 'relative',
            background: isInspected ? 'rgba(0, 242, 254, 0.12)' : (isChecked ? 'rgba(63, 185, 80, 0.1)' : '#0d1117'),
            border: '1.5px solid ' + (isInspected ? '#00f2fe' : (isChecked ? '#3fb950' : '#21262d')),
            borderRadius: '8px', padding: '10px 6px 7px', cursor: 'pointer',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px',
            transition: 'border-color 0.12s ease'
          },
          onclick: () => {
            LunoIconLab._inspected = name;
            LunoIconLab.render();
          }
        });

        const chk = mk('input', {
          type: 'checkbox',
          checked: isChecked,
          title: 'Include in per-app subset',
          style: { position: 'absolute', top: '4px', right: '4px', accentColor: '#3fb950', cursor: 'pointer' },
          onclick: (e) => e.stopPropagation(),
          onchange: (e) => {
            if (e.target.checked) LunoIconLab._selected.add(name);
            else LunoIconLab._selected.delete(name);
            LunoIconLab.render();
          }
        });

        const svgEl = globalThis.SvgIcons.draw(name, {
          size: LunoIconLab._previewSize,
          color: LunoIconLab._previewColor
        });

        const lbl = mk('span', {
          style: { fontSize: '0.66rem', color: isInspected ? '#00f2fe' : '#cbd5e1', textAlign: 'center', wordBreak: 'break-word', lineHeight: '1.2' }
        }, name);

        card.append(chk, svgEl, lbl);
        gridWrap.appendChild(card);
      });
    };

    renderGrid();

    // 4. Bottom Inspector & Subset Export Bar
    const inspName = LunoIconLab._inspected || 'home';
    const inspSvg = globalThis.SvgIcons.draw(inspName, { size: 28, color: LunoIconLab._previewColor });
    const subsetNames = LunoIconLab._selected.size > 0 ? Array.from(LunoIconLab._selected).sort() : [inspName];

    const inspBar = mk('div', {
      style: {
        background: '#0d1117', border: '1px solid #30363d', borderRadius: '8px',
        padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '6px', flexShrink: 0
      }
    },
      mk('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' } },
        mk('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          mk('div', { style: { padding: '5px', background: '#070a13', borderRadius: '6px', border: '1px solid #21262d', display: 'flex' } }, inspSvg),
          mk('div', {},
            mk('strong', { style: { color: '#00f2fe', fontSize: '0.84rem', display: 'block' } }, inspName),
            mk('span', { style: { color: '#8b949e', fontSize: '0.69rem' } }, `SvgIcons.draw('${inspName}', { size: ${LunoIconLab._previewSize} })`)
          )
        ),
        mk('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } },
          mk('button', {
            style: { padding: '4px 8px', background: '#161b22', color: '#7ee787', border: '1px solid #238636', borderRadius: '5px', fontSize: '0.71rem', cursor: 'pointer', fontFamily: 'monospace', fontWeight: 'bold' },
            onclick: () => LunoIconLab._copy(`SvgIcons.draw('${inspName}', { size: ${LunoIconLab._previewSize} })`, `Copied SvgIcons.draw('${inspName}')!`)
          }, '📋 Copy Call'),
          mk('button', {
            style: { padding: '4px 8px', background: '#161b22', color: '#00f2fe', border: '1px solid #00f2fe66', borderRadius: '5px', fontSize: '0.71rem', cursor: 'pointer', fontFamily: 'monospace', fontWeight: 'bold' },
            onclick: () => LunoIconLab._copy(globalThis.SvgIcons.toSvgString(inspName, { size: LunoIconLab._previewSize }), `Copied <svg> for "${inspName}"!`)
          }, '📋 Copy <svg>'),
          mk('button', {
            style: { padding: '4px 8px', background: '#161b22', color: '#fbbf24', border: '1px solid #fbbf2466', borderRadius: '5px', fontSize: '0.71rem', cursor: 'pointer', fontFamily: 'monospace', fontWeight: 'bold' },
            onclick: () => {
              const out = globalThis.SvgIcons.buildSubsetCode(subsetNames, allIcons, { className: 'AppIcons' });
              LunoIconLab._copy(out.code, `Copied ${out.count}-icon subset (${(out.code.length / 1024).toFixed(2)} KB)!`);
            }
          }, `📋 Copy Subset (${subsetNames.length})`),
          mk('button', {
            style: { padding: '4px 8px', background: '#271052', color: '#d2a8ff', border: '1px solid #8257e5', borderRadius: '5px', fontSize: '0.71rem', cursor: 'pointer', fontFamily: 'monospace', fontWeight: 'bold' },
            onclick: () => {
              const out = globalThis.SvgIcons.buildSubsetCode(subsetNames, allIcons, { className: 'AppIcons' });
              if (typeof OutboxQueue !== 'undefined' && OutboxQueue.addBundle) {
                OutboxQueue.addBundle(`🎯 Icon Subset [${proj}] (${out.count})`, out.code, { priority: 'normal' });
                LunoIconLab._toast(`Sent ${out.count}-icon subset to Outbox!`, 'success');
              }
            }
          }, '📤 Outbox')
        )
      ),
      mk('div', {
        id: 'luno-icon-lab-status',
        style: { fontSize: '0.7rem', color: '#8b949e', minHeight: '14px' }
      }, LunoIconLab._statusMsg || 'Tip: Check icons or click "🔍 Scan Used", then click "⚡ Sync" to embed only used icons into the target app.')
    );

    body.append(topBar, catBar, gridWrap, inspBar);
  }
}

globalThis.LunoIconLab = LunoIconLab;
if (typeof window !== 'undefined') window.LunoIconLab = LunoIconLab;
if (typeof module !== 'undefined' && module.exports) module.exports = LunoIconLab;