class LunoLoader {
  static loadedUrls = new Set();

  static RESERVED_WORDS = new Set([
    'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default',
    'delete', 'do', 'else', 'export', 'extends', 'finally', 'for', 'function',
    'if', 'import', 'in', 'instanceof', 'new', 'return', 'super', 'switch',
    'this', 'throw', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield',
    'let', 'static', 'enum', 'await', 'null', 'true', 'false', 'undefined'
  ]);

  static isStaticHosting() {
    try {
      if (typeof window !== 'undefined' && window.location) {
        const proto = window.location.protocol || '';
        if (proto === 'file:') return true;
        const host = (window.location.hostname || '').toLowerCase();
        if (host.endsWith('github.io') || host.endsWith('pages.dev') || host.endsWith('vercel.app')) return true;
      }
    } catch(e) {}
    return false;
  }

  static getLibraryBaseUrl() {
    try {
      if (typeof window !== 'undefined' && window.location && window.location.hostname) {
        const host = window.location.hostname.toLowerCase();
        if (host.endsWith('.github.io')) {
          const user = host.split('.')[0];
          return `https://${user}.github.io/Library/`;
        }
      }
    } catch(e) {}
    return '/Library/';
  }

  static async fetchText(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
    return await res.text();
  }

  static extractClassNames(codeText) {
    if (!codeText || typeof codeText !== 'string') return [];
    const classNames = [];
    const matches = codeText.matchAll(/(?:^|\n|\r)\s*(?:export\s+)?class\s+([A-Za-z0-9_$]+)/g);
    for (const m of matches) {
      const name = m[1];
      if (name && !LunoLoader.RESERVED_WORDS.has(name)) {
        classNames.push(name);
      }
    }
    return classNames;
  }

  static loadScriptTag(url, classNames = []) {
    const cleanUrl = url.split('?')[0];
    if (LunoLoader.loadedUrls.has(cleanUrl)) {
      return Promise.resolve({ success: true, url, cached: true });
    }
    LunoLoader.loadedUrls.add(cleanUrl);

    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = url;
      script.async = false;

      script.onload = () => {
        for (const cls of classNames) {
          if (!LunoLoader.RESERVED_WORDS.has(cls)) {
            try {
              const val = eval(cls);
              if (typeof val !== 'undefined') {
                globalThis[cls] = val;
                window[cls] = val;
              }
            } catch (e) {}
          }
        }
        resolve({ success: true, url });
      };

      script.onerror = () => {
        console.warn(`[LunoLoader] Error loading script: ${url}`);
        resolve({ success: false, url });
      };

      document.head.appendChild(script);
    });
  }

  static async loadApp(containerId) {
      try {
        var cId = containerId || 'app-container';
        var meta = null;

        var base = window.location.origin + window.location.pathname;
        if (!base.endsWith('/')) {
          base = base.substring(0, base.lastIndexOf('/') + 1);
        }

        try {
          var res = await fetch(base + 'luno.json?v=' + Date.now());
          if (res.ok) meta = await res.json();
        } catch (e) {}

        if (!meta) {
          try {
            var resFallback = await fetch('./luno.json?v=' + Date.now());
            if (resFallback.ok) meta = await resFallback.json();
          } catch (e2) {}
        }

        if (!meta) {
          throw new Error('Could not load luno.json for application.');
        }

        LunoLoader._activeMeta = meta;
        globalThis.__LUNO_APP_META__ = meta;

        if (typeof document !== 'undefined' && (meta.title || meta.name)) {
          document.title = meta.title || meta.name;
        }

        const statusMsg = document.getElementById('aardvark-boot-msg');
        const updateBootStatus = (txt) => {
          if (statusMsg) statusMsg.textContent = txt;
        };

        var rawLibs = Array.isArray(meta.library) ? meta.library : [];
        var libs = [];
        for (var li = 0; li < rawLibs.length; li++) {
          if (rawLibs[li] === 'AccuDrawManipulator.js') {
            libs.push(
              'manipulator/AccuDrawContextHints.js',
              'manipulator/RelativeFrame3D.js',
              'manipulator/TwoBoneIKSolver3D.js',
              'manipulator/PlaneFlipper3D.js',
              'manipulator/AxisGesture3D.js',
              'manipulator/Dial3D.js',
              'manipulator/ScaleHandles3D.js'
            );
          }
          libs.push(rawLibs[li]);
        }

        var isLunoCore = (meta.name === 'Luno' || meta.type === 'luno-core');
        if (!isLunoCore && !libs.includes('LunoAppBridge.js')) {
          libs.push('LunoAppBridge.js');
        }

        var libUrls = Array.from(new Set(libs)).map(lib => LunoLoader.resolveScriptUrl('Library/' + lib));

        var styles = Array.isArray(meta.styles) ? meta.styles : [];
        for (var s = 0; s < styles.length; s++) {
          var styleUrl = LunoLoader.resolveScriptUrl(styles[s]);
          LunoLoader.loadStylesheet(styleUrl);
        }

        updateBootStatus('Loading core libraries...');
        await LunoLoader.loadScriptsInOrder(libUrls);

        if (typeof DomBasics !== 'undefined' && typeof DomBasics.run === 'function') {
          DomBasics.run();
        }

        var scripts = Array.isArray(meta.main) ? meta.main : [];
        var mainUrls = scripts.map(s => LunoLoader.resolveScriptUrl(s));

        updateBootStatus('Loading player interface...');
        await LunoLoader.loadScriptsInOrder(mainUrls, (cur, total) => {
          updateBootStatus(`Loading player components (${cur}/${total})...`);
        });

        try {
          await LunoLoader.applyPatchLog(meta.name);
        } catch (plErr) {}

        var entry = meta.entrypoint || {};
        var clsName = entry.class || meta.mainClass || 'Main';
        var mthName = entry.method || 'run';

        var EntryClass = globalThis[clsName] || window[clsName];
        if (!EntryClass) {
          throw new Error('Entrypoint class [' + clsName + '] not found in loaded scope.');
        }

        var container = document.getElementById(cId) || document.body;
        var inst = new EntryClass();

        LunoLoader._activeInstance = inst;
        LunoLoader._activeContainer = container;
        globalThis.__LUNO_APP_INSTANCE__ = inst;

        updateBootStatus('Launching...');
        if (typeof inst[mthName] === 'function') {
          await inst[mthName]({ container: container, meta: meta });
        } else if (typeof EntryClass[mthName] === 'function') {
          await EntryClass[mthName]({ container: container, meta: meta });
        }

        if (!isLunoCore && typeof globalThis.LunoAppBridge !== 'undefined') {
          try {
            globalThis.LunoAppBridge.attach({
              project: meta.name || clsName,
              meta: meta,
              instance: inst,
              container: container
            });
          } catch (bridgeErr) {
            console.warn('[LunoLoader] LunoAppBridge attach warning:', bridgeErr);
          }
        }

        if (meta.universalComments) {
          LunoLoader.ensureCommentsLoaded().then(() => {
            if (typeof UniversalCommentsOverlay !== 'undefined') {
              UniversalCommentsOverlay.attach(container, { dossierId: meta.name, pageId: 'overview' });
            }
          }).catch(() => {});
        }

      } catch (err) {
        console.error('[LunoLoader Exception]', err);
        var box = document.getElementById(containerId || 'app-container') || document.body;
        box.innerHTML = '<div style="padding:1.5rem; background:#2c080a; color:#ff7b72; border:2px solid #f85149; border-radius:8px; font-family:monospace; margin:1rem;"><h3>⚠️ Application Load Error</h3><pre>' + err.message + '\n' + (err.stack || '') + '</pre></div>';
      }
    }
  static renderEmergencyCockpit(containerId, missingClass, meta) {
    const container = document.getElementById(containerId) || document.body;
    container.innerHTML = `
      <div style="padding: 1.5rem; background: #161b22; border: 2px solid #da3633; border-radius: 10px; max-width: 680px; margin: 2rem auto; font-family: monospace; color: #c9d1d9; box-shadow: 0 8px 32px rgba(0,0,0,0.8);">
        <h3 style="color: #ff7b72; margin-top: 0;">❌ Failed to Launch Application</h3>
        <p style="font-size: 13px;">Entrypoint class <strong style="color: #00f2fe;">[${missingClass}]</strong> was not found in global scope.</p>
        <p style="font-size: 12px; color: #8b949e;">Loaded ${meta.local ? meta.local.length : 0} local file(s) and ${meta.library ? meta.library.length : 0} library module(s).</p>
      </div>
    `;
  }

  static renderDiagnosticScreen(containerId, err) {
    const container = document.getElementById(containerId) || document.body;
    container.innerHTML = `
      <div style="padding: 1.5rem; background: #2c080a; border: 2px solid #f85149; border-radius: 10px; max-width: 680px; margin: 2rem auto; font-family: monospace; color: #ff7b72;">
        <h3 style="margin-top: 0;">⚠️ Application Initialization Error</h3>
        <pre style="background: #0d1117; padding: 1rem; border-radius: 6px; overflow-x: auto; color: #ff7b72; font-size: 12px;">${err.stack || err.message}</pre>
      </div>
    `;
  }

  static resolveScriptUrl(scriptPath) {
      if (!scriptPath || typeof scriptPath !== 'string') return '';
      var clean = scriptPath.replace(/\\/g, '/').trim();

      if (clean.startsWith('http://') || clean.startsWith('https://')) {
        return clean;
      }

      var account = (typeof window !== 'undefined' && window.location && window.location.hostname.endsWith('.github.io'))
        ? window.location.hostname.split('.')[0]
        : 'karmatics';
      var isGh = (typeof window !== 'undefined' && window.location && window.location.hostname.endsWith('.github.io'));

      if (clean.startsWith('../')) {
        var relSibling = clean.replace(/^\.\.\//, '');
        return isGh ? 'https://' + account + '.github.io/' + relSibling : '/' + relSibling;
      }

      if (clean.startsWith('Library/') || clean.startsWith('/Library/') || clean.startsWith('library/') || clean.startsWith('/library/')) {
        var libPath = clean.replace(/^\/?(?:Library|library)\//, '');
        return isGh ? 'https://' + account + '.github.io/Library/' + libPath : '/Library/' + libPath;
      }

      if (clean.startsWith('Comments/') || clean.startsWith('/Comments/')) {
        var cmtPath = clean.replace(/^\/?Comments\//, '');
        return isGh ? 'https://' + account + '.github.io/Comments/' + cmtPath : '/Comments/' + cmtPath;
      }

      clean = clean.replace(/^\/+/, '');
      var base = window.location.origin + window.location.pathname;
      if (!base.endsWith('/')) {
        base = base.substring(0, base.lastIndexOf('/') + 1);
      }
      return base + clean;
    }
  static loadScript(url) {
    return new Promise((resolve, reject) => {
      // Check if script already loaded
      var existing = document.querySelector('script[src="' + url + '"]');
      if (existing) {
        resolve();
        return;
      }

      var script = document.createElement('script');
      script.src = url;
      script.async = false;
      script.onload = () => resolve();
      script.onerror = () => {
        // Retry once without query params if failed
        var cleanUrl = url.split('?')[0];
        if (cleanUrl !== url) {
          script.src = cleanUrl;
        } else {
          reject(new Error('Failed to load script: ' + url));
        }
      };
      document.head.appendChild(script);
    });
  }

  static loadStylesheet(url) {
    if (!url) return;
    // Prevent duplicate stylesheet tags
    var existing = document.querySelector('link[href="' + url + '"]');
    if (existing) return;

    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.type = 'text/css';
    link.href = url;
    document.head.appendChild(link);
  }

  static loadScriptsInOrder(urls, onProgress) {
        return new Promise((resolve) => {
          if (!urls || urls.length === 0) return resolve();
          let remaining = urls.length;
          let loaded = 0;
          const bust = !LunoLoader.isStaticHosting() ? ('?v=' + Date.now()) : '';
          urls.forEach((url) => {
            const cleanUrl = url.split('?')[0];
            if (LunoLoader.loadedUrls.has(cleanUrl)) {
              loaded++;
              remaining--;
              if (onProgress) onProgress(loaded, urls.length, url);
              if (remaining === 0) resolve();
              return;
            }
            LunoLoader.loadedUrls.add(cleanUrl);

            const script = document.createElement('script');
            script.src = bust && !url.includes('?') ? (cleanUrl + bust) : url;
            script.async = false;
            script.onload = () => {
              loaded++;
              remaining--;
              if (onProgress) onProgress(loaded, urls.length, url);
              if (remaining === 0) resolve();
            };
            script.onerror = () => {
              console.warn(`[LunoLoader] Error loading script: ${url}`);
              loaded++;
              remaining--;
              if (onProgress) onProgress(loaded, urls.length, url);
              if (remaining === 0) resolve();
            };
            document.head.appendChild(script);
          });
        });
      }

  static async lazyLoad(scriptPaths) {
        if (!Array.isArray(scriptPaths)) scriptPaths = [scriptPaths];
        const expanded = [];
        for (const p of scriptPaths) {
          const clean = String(p || '').replace(/^\/+/, '');
          if (clean === 'Library/AccuDrawManipulator.js' || clean === 'AccuDrawManipulator.js') {
            expanded.push(
              'Library/manipulator/AccuDrawContextHints.js',
              'Library/manipulator/RelativeFrame3D.js',
              'Library/manipulator/TwoBoneIKSolver3D.js',
              'Library/manipulator/PlaneFlipper3D.js',
              'Library/manipulator/AxisGesture3D.js',
              'Library/manipulator/Dial3D.js',
              'Library/manipulator/ScaleHandles3D.js',
              'Library/AccuDrawManipulator.js'
            );
          } else {
            expanded.push(p);
          }
        }
        const urls = Array.from(new Set(expanded)).map(p => LunoLoader.resolveScriptUrl(p));
        return LunoLoader.loadScriptsInOrder(urls);
      }

    static async loadSlice(sliceName, metaOverride = null) {
              if (!sliceName) return false;
              if (sliceName === 'docs') return await LunoLoader.ensureDocsLoaded();
              if (sliceName === 'comments') return await LunoLoader.ensureCommentsLoaded();

              const defaults = {
                '3d': ['Library/ThreeJSLoader.js', 'Library/ModelLoader.js'],
                'view3d': ['Library/ViewDepth3D.js', 'Library/CameraViewTools.js'],
                'manipulator': ['Library/ScenePropKit.js', 'Library/AccuDrawManipulator.js'],
                'cad': ['Library/CadSketchBridge.js', 'Library/CadModules.js'],
                'cad-midi': ['Library/MidiInputHandler.js', 'Library/MidiControlBridge.js', 'Library/cad/CadMidiBridge.js'],
                'inspector': ['Library/GeometryInspector.js'],
                'assets': ['Library/LunoAssets.js'],
                'sprites': ['Library/LunoAssets.js', 'Library/LunoSpriteAtlas.js', 'Library/SpriteSheetStudio.js'],
                'icons': ['Library/SvgIcons.js']
              };

              const meta = metaOverride || LunoLoader._activeMeta || globalThis._starterTemplateMeta || null;
              const custom = meta?.lazySlices?.[sliceName];
              const files = Array.isArray(custom) ? custom : defaults[sliceName];
              if (!Array.isArray(files) || files.length === 0) {
                console.warn(`[LunoLoader.loadSlice] Unknown slice "${sliceName}"`);
                return false;
              }
              await LunoLoader.lazyLoad(files);
              return true;
            }
  static async ensureCommentsLoaded() {
          if (
            typeof globalThis.Comments !== 'undefined' &&
            typeof globalThis.CommentThreadView !== 'undefined' &&
            typeof globalThis.CommentNode !== 'undefined' &&
            typeof globalThis.CommentStyles !== 'undefined' &&
            typeof globalThis.MockServerAPI !== 'undefined' &&
            typeof globalThis.ServerAPI !== 'undefined' &&
            typeof globalThis.UniversalCommentsOverlay !== 'undefined' &&
            typeof globalThis.DictationComposer !== 'undefined'
          ) {
            return true;
          }

          if (LunoLoader._commentsLoadPromise) {
            return await LunoLoader._commentsLoadPromise;
          }

          LunoLoader._commentsLoadPromise = (async () => {
            const urls = [];
            if (typeof globalThis.CommunityOracle === 'undefined') {
              urls.push(LunoLoader.resolveScriptUrl('Library/CommunityOracle.js'));
            }
            if (typeof globalThis.UniversalCommentsOverlay === 'undefined') {
              urls.push(LunoLoader.resolveScriptUrl('Library/UniversalCommentsOverlay.js'));
            }
            const dictationLibs = [
              ['DictationLattice', 'Library/DictationLattice.js'],
              ['DictationPolicy', 'Library/DictationPolicy.js'],
              ['DictationEngineAdapter', 'Library/DictationEngineAdapter.js'],
              ['LatticeSurface', 'Library/LatticeSurface.js'],
              ['DictationComposer', 'Library/DictationComposer.js']
            ];
            dictationLibs.forEach(([cls, rel]) => {
              if (typeof globalThis[cls] === 'undefined') {
                urls.push(LunoLoader.resolveScriptUrl(rel));
              }
            });
            const coreFiles = [
              'Comments/js/DialogBoxExtended.js',
              'Comments/js/CommentStyles.js',
              'Comments/js/NameRenderer.js',
              'Comments/js/CommentNode.js',
              'Comments/js/RatingPanel.js',
              'Comments/js/CommentToolbar.js',
              'Comments/js/CommentThreadView.js',
              'Comments/js/UserManager.js',
              'Comments/js/UserAccountDialog.js',
              'Comments/js/MockServerAPI.js',
              'Comments/js/ServerAPI.js',
              'Comments/js/CloudDatabaseDialog.js',
              'Comments/js/Comments.js'
            ];
            coreFiles.forEach(f => urls.push(LunoLoader.resolveScriptUrl(f)));
            await LunoLoader.loadScriptsInOrder(urls);
            return typeof globalThis.Comments !== 'undefined';
          })();

          return await LunoLoader._commentsLoadPromise;
        }
  static async ensurePartialEngineLoaded() {
      if (typeof globalThis.PartialDocumentEngine !== 'undefined') return true;
      const url = LunoLoader.resolveScriptUrl('Library/PartialDocumentEngine.js');
      await LunoLoader.loadScriptsInOrder([url]);
      return typeof globalThis.PartialDocumentEngine !== 'undefined';
    }

  static async loadProjectIntoSpa(projectName) {
      if (!projectName) throw new Error('loadProjectIntoSpa requires a projectName');
      const resolveProjUrl = (rel) => {
        const clean = String(rel || '').replace(/^\/+/, '');
        if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
        if (clean.startsWith('Library/') || clean.startsWith('Comments/') || clean.startsWith('../')) {
          return LunoLoader.resolveScriptUrl(clean);
        }
        return LunoLoader.resolveScriptUrl(`../${projectName}/${clean}`);
      };

      const metaUrl = resolveProjUrl('luno.json') + '?v=' + Date.now();
      const res = await fetch(metaUrl);
      if (!res.ok) throw new Error(`Could not load ${projectName}/luno.json (HTTP ${res.status})`);
      const meta = await res.json();

      // 1. Load shared library dependencies cleanly (once globally)
      const libs = Array.isArray(meta.library) ? meta.library : [];
      const libUrls = libs.map(l => LunoLoader.resolveScriptUrl('Library/' + l.replace(/^(?:Library|library)\//, '')));
      await LunoLoader.loadScriptsInOrder(libUrls);

      if (typeof DomBasics !== 'undefined' && typeof DomBasics.run === 'function') {
        DomBasics.run();
      }

      // 2. Scope sibling stylesheets cleanly via data-spa-project
      document.querySelectorAll('link[data-spa-project]').forEach(el => {
        if (el.getAttribute('data-spa-project') !== projectName) {
          el.disabled = true;
        } else {
          el.disabled = false;
        }
      });

      const styles = Array.isArray(meta.styles) ? meta.styles : [];
      for (const s of styles) {
        const href = resolveProjUrl(s);
        let existing = document.querySelector(`link[data-spa-project="${projectName}"][href="${href}"]`);
        if (!existing) {
          existing = document.createElement('link');
          existing.rel = 'stylesheet';
          existing.type = 'text/css';
          existing.href = href;
          existing.setAttribute('data-spa-project', projectName);
          document.head.appendChild(existing);
        } else {
          existing.disabled = false;
        }
      }

      // 3. Isolated per-project class evaluation (prevents global `Identifier already declared` collisions)
      LunoLoader._projectClassMaps = LunoLoader._projectClassMaps || {};
      LunoLoader._projectLoaded = LunoLoader._projectLoaded || new Set();

      if (!LunoLoader._projectLoaded.has(projectName)) {
        const classMap = {};
        const mainFiles = Array.isArray(meta.main) ? meta.main : [];

        for (const rel of mainFiles) {
          const scriptUrl = resolveProjUrl(rel);
          const text = await LunoLoader.fetchText(scriptUrl);
          const declared = LunoLoader.extractClassNames(text);
          const exportTail = declared.map(c => `if (typeof ${c} !== 'undefined') { globalThis['${c}'] = ${c}; __spaMap['${c}'] = ${c}; }`).join('\n');
          const wrapped = `${text}\n;\n${exportTail}\n//# sourceURL=${projectName}/${rel}`;
          const fn = new Function('__spaMap', 'window', 'globalThis', wrapped);
          fn(classMap, window, globalThis);
        }

        LunoLoader._projectClassMaps[projectName] = classMap;
        LunoLoader._projectLoaded.add(projectName);
      } else {
        const savedMap = LunoLoader._projectClassMaps[projectName] || {};
        Object.entries(savedMap).forEach(([k, v]) => {
          globalThis[k] = v;
          if (typeof window !== 'undefined') window[k] = v;
        });
      }

      const entry = meta.entrypoint || {};
      const clsName = entry.class || meta.mainClass || 'Main';
      const methodName = entry.method || 'run';
      const EntryClass = (LunoLoader._projectClassMaps[projectName] && LunoLoader._projectClassMaps[projectName][clsName]) || globalThis[clsName];

      return { meta, EntryClass, clsName, methodName };
    }

  static unloadSpaStyles() {
      document.querySelectorAll('link[data-spa-project]').forEach(el => {
        el.disabled = true;
      });
    }

  static async ensureDocsLoaded() {
        if (typeof globalThis.DocumentReader !== 'undefined' && typeof globalThis.SidePanel !== 'undefined') {
          return true;
        }
        if (LunoLoader._docsLoadPromise) {
          return await LunoLoader._docsLoadPromise;
        }
        LunoLoader._docsLoadPromise = (async () => {
          if (typeof DomBasics !== 'undefined' && typeof DomBasics.run === 'function') {
            DomBasics.run();
          }
          const deps = [
            ['SidePanel', 'Library/SidePanel.js'],
            ['CadPlanDataRegistry', 'Library/CadPlanDataRegistry.js'],
            ['SupabaseCommentsAdapter', 'Library/SupabaseCommentsAdapter.js'],
            ['CadPlanItemNotes', 'Library/CadPlanItemNotes.js'],
            ['CadPlanDocumentEditor', 'Library/CadPlanDocumentEditor.js'],
            ['CadPlanAardvark', 'Library/CadPlanAardvark.js'],
            ['DocumentReader', 'Library/DocumentReader.js']
          ];
          const urls = deps
            .filter(([cls]) => typeof globalThis[cls] === 'undefined')
            .map(([, rel]) => LunoLoader.resolveScriptUrl(rel));
          if (urls.length > 0) {
            await LunoLoader.loadScriptsInOrder(urls);
          }
          if (typeof LunoLoader.ensureCommentsLoaded === 'function') {
            await LunoLoader.ensureCommentsLoaded().catch(() => {});
          }
          if (typeof LunoLoader.ensurePartialEngineLoaded === 'function') {
            await LunoLoader.ensurePartialEngineLoaded().catch(() => {});
          }
          return typeof globalThis.DocumentReader !== 'undefined';
        })();
        return await LunoLoader._docsLoadPromise;
      }
}

globalThis.LunoLoader = LunoLoader;
if (typeof module !== 'undefined' && module.exports) module.exports = LunoLoader;