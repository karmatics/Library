/**
 * LunoGlbLab: Lazy-loaded standalone 3D GLB Inspector & JS Sandbox inside Luno.
 * Reuses Piano3D's GlbQueryTools & GlbLab3D without requiring Piano3DApp to be mounted.
 */
class LunoGlbLab {
  static _resolveUrl(relPath) {
    if (typeof ThreeJSLoader !== 'undefined' && typeof ThreeJSLoader.resolveAppUrl === 'function') {
      return ThreeJSLoader.resolveAppUrl(relPath);
    }
    const host = (typeof window !== 'undefined' && window.location && window.location.hostname) || '';
    if (host.endsWith('.github.io')) {
      return `https://${host.split('.')[0]}.github.io/${String(relPath).replace(/^\/+/, '')}`;
    }
    return '/' + String(relPath).replace(/^\/+/, '');
  }

  static _loadScript(url) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.onload = () => resolve(url);
      s.onerror = () => reject(new Error('Failed to load ' + url));
      document.head.appendChild(s);
    });
  }

  static async ensureDependencies() {
    if (typeof globalThis.ThreeJSLoader === 'undefined') {
      await LunoGlbLab._loadScript(LunoGlbLab._resolveUrl('Library/ThreeJSLoader.js'));
    }
    const deps = [
      ['GlbQueryTools', 'Piano3D/src/GlbQueryTools.js'],
      ['GlbLab3D', 'Piano3D/src/GlbLab3D.js'],
      ['KeyboardCase3D', 'Piano3D/src/KeyboardCase3D.js']
    ];
    for (const [gn, rel] of deps) {
      if (typeof globalThis[gn] === 'undefined') {
        const url = ThreeJSLoader.resolveAppUrl(rel);
        await ThreeJSLoader.loadGlobal(gn, url, { optional: gn === 'KeyboardCase3D' });
      }
    }
    return typeof globalThis.GlbLab3D !== 'undefined';
  }

  static async loadUrlIntoLab(lab, rawUrl) {
    const clean = String(rawUrl || '').trim();
    if (!clean || !lab) return null;
    const url = /^https?:\/\//i.test(clean) || clean.startsWith('blob:') || clean.startsWith('data:')
      ? clean
      : LunoGlbLab._resolveUrl(clean);
    lab._setStatus(`⏳ Fetching ${clean}...`, '#38bdf8');
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
    const blob = await res.blob();
    const fileName = clean.split('/').pop().split('?')[0] || 'model.glb';
    const file = new File([blob], fileName, { type: 'model/gltf-binary' });
    await lab.loadFile(file);
    return lab;
  }

  static async open(opts = {}) {
    if (LunoGlbLab._activeInstance && LunoGlbLab._activeInstance.viewportDialog?.element?.isConnected) {
      LunoGlbLab._activeInstance.viewportDialog.bringToFront?.();
      LunoGlbLab._activeInstance.lab?.openDialog?.();
      if (opts.url) {
        await LunoGlbLab.loadUrlIntoLab(LunoGlbLab._activeInstance.lab, opts.url);
      }
      return LunoGlbLab._activeInstance;
    }

    await LunoGlbLab.ensureDependencies();

    const mk = globalThis.makeElement || ((t, a, ...c) => {
      const el = document.createElement(t);
      if (a) Object.assign(el, a);
      c.flat().forEach(ch => ch && el.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch));
      return el;
    });

    const urlInput = mk('input', {
      type: 'text',
      value: opts.url || 'assets/models/guitar.glb',
      placeholder: 'Workspace .glb path or URL...',
      style: {
        flex: '1', background: '#050912', color: '#38bdf8', border: '1px solid #334155',
        borderRadius: '4px', padding: '4px 7px', fontFamily: 'monospace', fontSize: '11.5px'
      }
    });

    const fileInp = mk('input', {
      type: 'file',
      accept: '.glb,.gltf',
      style: { display: 'none' }
    });

    const canvasHost = mk('div', {
      style: {
        width: '100%', flex: '1', minHeight: '340px', position: 'relative',
        background: '#090d16', borderRadius: '6px', overflow: 'hidden', border: '1px solid #1e293b'
      }
    });

    let lab = null;
    let threeApp = null;

    const loadBtn = mk('button', {
      style: { padding: '4px 10px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '11px', fontFamily: 'monospace' },
      onclick: async () => {
        if (!lab) return;
        try { await LunoGlbLab.loadUrlIntoLab(lab, urlInput.value); }
        catch (err) { lab._setStatus('Load failed: ' + err.message, '#f87171'); }
      }
    }, 'Load URL');

    const browseBtn = mk('button', {
      style: { padding: '4px 8px', background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontFamily: 'monospace' },
      onclick: () => fileInp.click()
    }, '📦 Drop/File');

    const inspBtn = mk('button', {
      style: { padding: '4px 8px', background: '#7c3aed', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '11px', fontFamily: 'monospace' },
      onclick: () => lab?.openDialog?.()
    }, '🔬 Inspector');

    const toolbar = mk('div', {
      style: { display: 'flex', gap: '5px', alignItems: 'center', flexWrap: 'wrap' }
    }, [fileInp, urlInput, loadBtn, browseBtn, inspBtn]);

    const hint = mk('div', {
      style: { fontSize: '10.5px', fontFamily: 'monospace', color: '#94a3b8' }
    }, 'Tip: Drop any .glb onto the viewport, or run JS via Inspector → Orient/JS or Luno RUN: CLIENT on globalThis.activeGlbLab.');

    const wrap = mk('div', {
      style: { display: 'flex', flexDirection: 'column', gap: '6px', width: '100%', height: '100%', minHeight: '420px' }
    }, [toolbar, canvasHost, hint]);

    const viewportDialog = UITools.makeDialog({
      title: '🔬 Luno 3D GLB Viewport',
      width: '680px',
      height: '520px',
      position: [40, 60],
      contentElement: wrap,
      onResize: () => threeApp?.resize?.(),
      onClose: () => {
        if (lab) {
          try { lab.dispose(); } catch (e) {}
          if (globalThis.activeGlbLab === lab) globalThis.activeGlbLab = null;
          lab = null;
        }
        if (threeApp) {
          try { threeApp.destroy(); } catch (e) {}
          threeApp = null;
        }
        LunoGlbLab._activeInstance = null;
      }
    });

    threeApp = new ThreeJSLoader(null, {
      cameraPos: { x: 1.2, y: 1.0, z: 2.0 },
      enableControls: true,
      lighting: true,
      environment: true
    });
    await threeApp.init(canvasHost);

    const THREE = threeApp.THREE || globalThis.THREE;
    threeApp.scene.background = new THREE.Color(0x0b101b);

    const grid = new THREE.GridHelper(6, 12, 0x334155, 0x1e293b);
    threeApp.scene.add(grid);

    lab = new globalThis.GlbLab3D(null, threeApp);
    globalThis.activeGlbLab = lab;
    lab.openDialog();

    fileInp.onchange = async (e) => {
      const f = e.target.files?.[0];
      if (f && lab) await lab.loadFile(f);
      e.target.value = '';
    };

    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') loadBtn.click();
    });

    canvasHost.addEventListener('dragover', (e) => { e.preventDefault(); });
    canvasHost.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const f = Array.from(e.dataTransfer?.files || []).find(x => /\.(glb|gltf)$/i.test(x.name)) || e.dataTransfer?.files?.[0];
      if (f && lab) await lab.loadFile(f);
    });

    LunoGlbLab._activeInstance = { viewportDialog, threeApp, lab };
    if (opts.url) {
      await LunoGlbLab.loadUrlIntoLab(lab, opts.url).catch(err => lab._setStatus('Load failed: ' + err.message, '#f87171'));
    }
    return LunoGlbLab._activeInstance;
  }
}

globalThis.LunoGlbLab = LunoGlbLab;
if (typeof window !== 'undefined') window.LunoGlbLab = LunoGlbLab;
if (typeof module !== 'undefined' && module.exports) module.exports = LunoGlbLab;