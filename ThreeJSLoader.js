class ThreeJSLoader {

  constructor(containerId, options = {}) {
      this.containerId = containerId;
      this.options = Object.assign(
        {
          cameraPos: null,
          enableControls: false,
          useThickLines: false,
          useRaycaster: false,
          commonLoaders: false,
          hdrPath: '/Assets/hdr/venice_sunset_1k.hdr',
          environment: true,  // Beautiful HDR reflections ON by default
          lighting: true,     // Balanced studio lighting ON by default
          alpha: true,
          preserveDrawingBuffer: false,
          fov: 50
        },
        options
      );

      this.scene = null;
      this.camera = null;
      this.renderer = null;
      this.controls = null;
      this.raycaster = null;
      this.modules = {};
      this.loaders = {};
      this.studioLights = [];
      this.onUpdateCallback = null;
      this._onResizeBound = this._onResize.bind(this);
      this._envTexture = null;
    }
  add(obj) {
    if (this.scene && obj) this.scene.add(obj);
    return this;
  }

  remove(obj) {
    if (this.scene && obj) this.scene.remove(obj);
    return this;
  }

  static isReady() {
    return typeof window !== 'undefined' && Boolean(window.THREE);
  }

  async init(containerElement) {
            const CDN_BASE = 'https://cdn.jsdelivr.net/npm/three@0.153.0';
            const FALLBACK_CDN = 'https://unpkg.com/three@0.153.0';

            const THREE_URL = CDN_BASE + '/build/three.module.js';
            const ADDONS = CDN_BASE + '/examples/jsm';

            try {
              if (window.THREE && window.THREE.WebGLRenderer) {
                this.THREE = window.THREE;
              } else {
                try {
                  this.THREE = await import(THREE_URL);
                } catch(cdnErr) {
                  this.THREE = await import(FALLBACK_CDN + '/build/three.module.js');
                }
                window.THREE = this.THREE;
                globalThis.THREE = this.THREE;
              }
            } catch (e) {
              console.error('[ThreeJSLoader] THREE import/reuse FAILED:', e);
              throw e;
            }

            const THREE = this.THREE;

            const loadAddon = async (subPath) => {
              const blobUrl = await this._fetchAndRewrite(ADDONS + subPath, THREE_URL, 1);
              return await import(blobUrl);
            };

            const jobs = [];

            if (this.options.enableControls) {
              jobs.push(
                loadAddon('/controls/OrbitControls.js').then((m) => {
                  this.modules.OrbitControls = m.OrbitControls;
                  window.OrbitControls = m.OrbitControls;
                  globalThis.OrbitControls = m.OrbitControls;
                })
              );
            }

            if (this.options.useThickLines) {
              jobs.push(
                loadAddon('/lines/LineSegmentsGeometry.js').then((m) => {
                  this.modules.LineSegmentsGeometry = m.LineSegmentsGeometry;
                  window.LineSegmentsGeometry = m.LineSegmentsGeometry;
                  globalThis.LineSegmentsGeometry = m.LineSegmentsGeometry;
                })
              );
              jobs.push(
                loadAddon('/lines/LineGeometry.js').then((m) => {
                  this.modules.LineGeometry = m.LineGeometry;
                  window.LineGeometry = m.LineGeometry;
                  globalThis.LineGeometry = m.LineGeometry;
                })
              );
              jobs.push(
                loadAddon('/lines/LineMaterial.js').then((m) => {
                  this.modules.LineMaterial = m.LineMaterial;
                  window.LineMaterial = m.LineMaterial;
                  globalThis.LineMaterial = m.LineMaterial;
                })
              );
              jobs.push(
                loadAddon('/lines/Line2.js').then((m) => {
                  this.modules.Line2 = m.Line2;
                  window.Line2 = m.Line2;
                  globalThis.Line2 = m.Line2;
                })
              );
            }

            jobs.push(
              loadAddon('/loaders/GLTFLoader.js').then((m) => {
                this.modules.GLTFLoader = m.GLTFLoader;
                window.GLTFLoader = m.GLTFLoader;
                globalThis.GLTFLoader = m.GLTFLoader;
              })
            );
            jobs.push(
              loadAddon('/loaders/RGBELoader.js').then((m) => {
                this.modules.RGBELoader = m.RGBELoader;
                window.RGBELoader = m.RGBELoader;
                globalThis.RGBELoader = m.RGBELoader;
              })
            );

            await Promise.all(jobs);

            const container =
              containerElement ||
              document.getElementById(this.containerId) ||
              document.body;

            this.scene = new THREE.Scene();

            const rect = container.getBoundingClientRect();
            const width = Math.max(1, rect.width || container.clientWidth || 640);
            const height = Math.max(1, rect.height || container.clientHeight || 360);

            const fov = this.options.fov || 50;
            this.camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 2000);

            if (this.options.cameraPos) {
              this.camera.position.set(
                this.options.cameraPos.x,
                this.options.cameraPos.y,
                this.options.cameraPos.z
              );
            } else {
              this.camera.position.z = 5;
            }

            this.renderer = new THREE.WebGLRenderer({
              antialias: true,
              alpha: this.options.alpha !== false,
              preserveDrawingBuffer: Boolean(this.options.preserveDrawingBuffer)
            });
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

            this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
            this.renderer.toneMappingExposure = 1.0;

            this.renderer.domElement.style.display = 'block';
            this.renderer.domElement.style.width = '100%';
            this.renderer.domElement.style.height = '100%';

            this.renderer.setSize(width, height, false);
            container.appendChild(this.renderer.domElement);

            if (this.options.enableControls && this.modules.OrbitControls) {
              this.controls = new this.modules.OrbitControls(
                this.camera,
                this.renderer.domElement
              );
              this.controls.enableDamping = true;
              this.controls.dampingFactor = 0.05;
            }

            if (this.options.useRaycaster) this.raycaster = new THREE.Raycaster();
            if (this.modules.GLTFLoader) this.loaders.gltf = new this.modules.GLTFLoader();

            if (this.options.lighting !== false) {
              this.setupStudioLighting();
            }

            if (this.options.environment !== false) {
              const targetHdr = this.options.hdrPath || '/Assets/hdr/venice_sunset_1k.hdr';
              this.loadEnvironment(targetHdr).catch(err => {
                console.warn('[ThreeJSLoader] Auto environment map note:', err.message);
              });
            }

            window.addEventListener('resize', this._onResizeBound, false);

            if (typeof ResizeObserver !== 'undefined') {
              this._resizeObserver = new ResizeObserver(() => {
                this._onResize();
              });
              this._resizeObserver.observe(container);
            }

            this.renderer.setAnimationLoop(() => {
              if (this.isPaused) return;

              if (this.controls && this.controls.enabled && !this.controls._accuCadPaused) {
                this.controls.update();
              }
              if (this.onUpdateCallback) {
                try { this.onUpdateCallback(); } catch(e) {}
              }
              if (typeof this.customRender === 'function') {
                this.customRender(this.renderer, this.scene, this.camera);
              } else {
                this.renderer.render(this.scene, this.camera);
              }
            });

            return this;
          }
  setupStudioLighting() {
    if (!this.scene || !this.THREE) return;
    const THREE = this.THREE;

    this.clearStudioLighting();

    // Soft, natural fill that leaves colors saturated without washed-out pastels
    const hemi = new THREE.HemisphereLight(0xffffff, 0x334455, 0.45);
    hemi.position.set(0, 20, 0);
    this.scene.add(hemi);
    this.studioLights.push(hemi);

    const key = new THREE.DirectionalLight(0xfffaed, 0.55);
    key.position.set(5, 10, 7);
    this.scene.add(key);
    this.studioLights.push(key);

    const fill = new THREE.DirectionalLight(0x58a6ff, 0.25);
    fill.position.set(-6, 5, -4);
    this.scene.add(fill);
    this.studioLights.push(fill);

    return this.studioLights;
  }

  clearStudioLighting() {
    if (this.scene && this.studioLights.length > 0) {
      this.studioLights.forEach(l => this.scene.remove(l));
      this.studioLights = [];
    }
  }

  setLighting(enable = true) {
    if (enable) {
      this.setupStudioLighting();
    } else {
      this.clearStudioLighting();
    }
  }

  async loadEnvironment(url) {
    if (!this.scene || !this.renderer) return;

    // Resolve HDR asset gracefully without throwing 404 errors on GitHub Pages
    let targetUrl = url;
    if (!targetUrl || targetUrl.includes('venice_sunset_1k.hdr')) {
      const isGitHub = window.location.hostname.endsWith('.github.io');
      targetUrl = isGitHub
        ? 'https://karmatics.github.io/Assets/hdr/venice_sunset_1k.hdr'
        : '/Assets/hdr/venice_sunset_1k.hdr';
    }

    if (this.modules.RGBELoader) {
      const pmremGenerator = new this.THREE.PMREMGenerator(this.renderer);
      pmremGenerator.compileEquirectangularShader();

      return new Promise((resolve) => {
        new this.modules.RGBELoader().load(
          targetUrl,
          (texture) => {
            const envMap = pmremGenerator.fromEquirectangular(texture).texture;
            this.scene.environment = envMap;
            this._envTexture = envMap;
            texture.dispose();
            pmremGenerator.dispose();
            resolve(envMap);
          },
          undefined,
          (err) => {
            const cdnFallback = 'https://raw.githubusercontent.com/mrdoob/three.js/r128/examples/textures/equirectangular/venice_sunset_1k.hdr';
            if (targetUrl !== cdnFallback) {
              new this.modules.RGBELoader().load(
                cdnFallback,
                (texture) => {
                  const envMap = pmremGenerator.fromEquirectangular(texture).texture;
                  this.scene.environment = envMap;
                  this._envTexture = envMap;
                  texture.dispose();
                  pmremGenerator.dispose();
                  resolve(envMap);
                },
                undefined,
                () => { pmremGenerator.dispose(); resolve(null); }
              );
            } else {
              pmremGenerator.dispose();
              resolve(null);
            }
          }
        );
      });
    }
  }
  clearEnvironment() {
    if (this.scene) {
      this.scene.environment = null;
      this._envTexture = null;
    }
  }

  setEnvironment(enable = true) {
    if (enable) {
      this.loadEnvironment('/Assets/hdr/venice_sunset_1k.hdr');
    } else {
      this.clearEnvironment();
    }
  }

  async _fetchAndRewrite(url, threeUrl, depth = 0) {
    this._rewriteCache = this._rewriteCache || new Map();
    if (this._rewriteCache.has(url)) {
      return await this._rewriteCache.get(url);
    }

    let resolver, rejecter;
    const promise = new Promise((res, rej) => {
      resolver = res;
      rejecter = rej;
    });
    this._rewriteCache.set(url, promise);

    try {
      let cleanFetchUrl = url.replace(/https?:\/\/recursi\.dev\/thirdparty\/three-js-r153\/examples\/jsm/g, 'https://cdn.jsdelivr.net/npm/three@0.153.0/examples/jsm');
      cleanFetchUrl = cleanFetchUrl.replace(/https?:\/\/recursi\.dev\/thirdparty\/three-js-r153\/build/g, 'https://cdn.jsdelivr.net/npm/three@0.153.0/build');

      const res = await fetch(cleanFetchUrl);
      if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + cleanFetchUrl);
      let code = await res.text();

      code = code.replace(/from ['"]three['"]/g, `from '${threeUrl}'`);

      const relRegex = /from ['"](\.\.?\/[^'"]+)['"]/g;
      const relatives = [];
      let m;
      while ((m = relRegex.exec(code)) !== null) {
        if (!relatives.includes(m[1])) relatives.push(m[1]);
      }

      for (const rel of relatives) {
        const absUrl = new URL(rel, cleanFetchUrl).href;
        const childBlobUrl = await this._fetchAndRewrite(
          absUrl,
          threeUrl,
          depth + 1
        );
        const escaped = rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        code = code.replace(
          new RegExp(`from '${escaped}'`, 'g'),
          `from '${childBlobUrl}'`
        );
        code = code.replace(
          new RegExp(`from "${escaped}"`, 'g'),
          `from '${childBlobUrl}'`
        );
      }

      const blob = new Blob([code], { type: 'text/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      resolver(blobUrl);
      return blobUrl;
    } catch (err) {
      rejecter(err);
      throw err;
    }
  }

  _onResize() {
        if (!this.renderer || !this.camera) return;
        const container = this.renderer.domElement.parentElement;
        if (!container) return;

        const rect = container.getBoundingClientRect();
        const w = rect.width || container.clientWidth;
        const h = rect.height || container.clientHeight;
        if (!w || !h) return;

        const aspect = w / h;
        if (this.camera.isOrthographicCamera) {
          const halfH = Math.abs(this.camera.top) || 1;
          this.camera.left = -halfH * aspect;
          this.camera.right = halfH * aspect;
        } else {
          this.camera.aspect = aspect;
        }
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h, false);

        if (this.scene) {
          this.scene.traverse((child) => {
            if (child.material && child.material.resolution && typeof child.material.resolution.set === 'function') {
              child.material.resolution.set(w, h);
            }
          });
        }
      }
  resize(width, height) {
    this._onResize();
    return true;
  }

  enableOrbit(enabled = true) {
    if (this.controls) this.controls.enabled = !!enabled;
    return true;
  }

  destroy() {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this.renderer) {
      this.renderer.setAnimationLoop(null);
      if (this.renderer.domElement && this.renderer.domElement.parentElement) {
        this.renderer.domElement.parentElement.removeChild(
          this.renderer.domElement
        );
      }
      this.renderer.dispose();
    }
    window.removeEventListener('resize', this._onResizeBound);
  }

  async setupBloom(options = {}) {
      if (!this.renderer || !this.scene || !this.camera) return null;
      const THREE = this.THREE;

      const CDN_BASE = 'https://cdn.jsdelivr.net/npm/three@0.153.0';
      const THREE_URL = CDN_BASE + '/build/three.module.js';
      const ADDONS = CDN_BASE + '/examples/jsm';

      try {
        const [mComposer, mRenderPass, mBloomPass, mShaderPass, mCopyShader] = await Promise.all([
          this._fetchAndRewrite(ADDONS + '/postprocessing/EffectComposer.js', THREE_URL, 1).then(u => import(u)),
          this._fetchAndRewrite(ADDONS + '/postprocessing/RenderPass.js', THREE_URL, 1).then(u => import(u)),
          this._fetchAndRewrite(ADDONS + '/postprocessing/UnrealBloomPass.js', THREE_URL, 1).then(u => import(u)),
          this._fetchAndRewrite(ADDONS + '/postprocessing/ShaderPass.js', THREE_URL, 1).then(u => import(u)),
          this._fetchAndRewrite(ADDONS + '/shaders/CopyShader.js', THREE_URL, 1).then(u => import(u))
        ]);

        const size = this.renderer.getSize(new THREE.Vector2());
        const composer = new mComposer.EffectComposer(this.renderer);
        const renderPass = new mRenderPass.RenderPass(this.scene, this.camera);
        composer.addPass(renderPass);

        const strength = options.strength !== undefined ? options.strength : 1.25;
        const radius = options.radius !== undefined ? options.radius : 0.6;
        const threshold = options.threshold !== undefined ? options.threshold : 0.2;

        const bloomPass = new mBloomPass.UnrealBloomPass(
          new THREE.Vector2(size.x, size.y),
          strength,
          radius,
          threshold
        );
        composer.addPass(bloomPass);

        const copyPass = new mShaderPass.ShaderPass(mCopyShader.CopyShader);
        copyPass.renderToScreen = true;
        composer.addPass(copyPass);

        this.composer = composer;
        this.bloomPass = bloomPass;
        this.isBloomActive = true;

        // Swap default render pipeline to composer
        this.customRender = () => {
          if (this.isBloomActive && this.composer) {
            this.composer.render();
          } else {
            this.renderer.render(this.scene, this.camera);
          }
        };

        return this.composer;
      } catch (err) {
        console.warn('[ThreeJSLoader] Bloom post-processing setup note:', err.message);
        this.isBloomActive = false;
        return null;
      }
  }

  setBloom(enabled = true) {
      this.isBloomActive = Boolean(enabled);
      if (!this.composer && enabled) {
        this.setupBloom();
      }
      return this.isBloomActive;
  }

  async loadAccuDraw(options = {}) {
      if (!this.scene || !this.camera || !this.renderer || !this.THREE) {
        throw new Error('[ThreeJSLoader.loadAccuDraw] Initialize ThreeJSLoader before loading AccuDraw.');
      }

      const CDN_BASE = 'https://cdn.jsdelivr.net/npm/three@0.153.0';
      const THREE_URL = CDN_BASE + '/build/three.module.js';
      const ADDONS = CDN_BASE + '/examples/jsm';

      if (!globalThis.Line2 || !globalThis.LineGeometry || !globalThis.LineMaterial) {
        const loadAddon = async (subPath) => {
          const blobUrl = await this._fetchAndRewrite(ADDONS + subPath, THREE_URL, 1);
          return await import(blobUrl);
        };
        const [mSeg, mGeo, mMat, mLine2] = await Promise.all([
          loadAddon('/lines/LineSegmentsGeometry.js'),
          loadAddon('/lines/LineGeometry.js'),
          loadAddon('/lines/LineMaterial.js'),
          loadAddon('/lines/Line2.js')
        ]);
        this.modules.LineSegmentsGeometry = globalThis.LineSegmentsGeometry = mSeg.LineSegmentsGeometry;
        this.modules.LineGeometry = globalThis.LineGeometry = mGeo.LineGeometry;
        this.modules.LineMaterial = globalThis.LineMaterial = mMat.LineMaterial;
        this.modules.Line2 = globalThis.Line2 = mLine2.Line2;
      }

      if (typeof globalThis.CadModules === 'undefined') {
        const cadModulesUrl = this._resolveLibraryAssetUrl('Library/CadModules.js');
        try {
          await new Promise((resolve, reject) => {
            if (typeof globalThis.CadModules !== 'undefined') return resolve();
            const s = document.createElement('script');
            s.src = cadModulesUrl;
            s.onload = () => resolve();
            s.onerror = () => reject(new Error(`Failed to load ${cadModulesUrl}`));
            document.head.appendChild(s);
          });
        } catch (e) {
          // Fallback to legacy AccuCadSlices.js if CadModules isn't present
          if (typeof globalThis.AccuCadSlices === 'undefined') {
            const sliceUrl = this._resolveLibraryAssetUrl('accuCad/js/AccuCadSlices.js');
            await new Promise((resolve, reject) => {
              const s = document.createElement('script');
              s.src = sliceUrl;
              s.onload = () => resolve();
              s.onerror = () => reject(new Error(`Failed to load ${sliceUrl}`));
              document.head.appendChild(s);
            });
          }
        }
      }

      if (typeof globalThis.CadModules !== 'undefined') {
        return await globalThis.CadModules.mountOnThreeJSLoader(this, options);
      }
      if (typeof globalThis.AccuCadSlices !== 'undefined') {
        return await globalThis.AccuCadSlices.mountOnThreeJSLoader(this, options);
      }
      throw new Error('[ThreeJSLoader.loadAccuDraw] CadModules unavailable.');
    }
  _resolveLibraryAssetUrl(relPath) {
      const clean = String(relPath || '').replace(/^\/+/, '');
      if (typeof LunoLoader !== 'undefined' && typeof LunoLoader.resolveScriptUrl === 'function') {
        return LunoLoader.resolveScriptUrl(clean);
      }
      if (typeof window !== 'undefined' && window.location) {
        const host = window.location.hostname || '';
        if (host.endsWith('.github.io')) {
          const user = host.split('.')[0] || 'karmatics';
          return `https://${user}.github.io/${clean}`;
        }
        if (window.location.protocol === 'about:') {
          try {
            const pHost = window.parent?.location?.hostname || '';
            if (pHost.endsWith('.github.io')) {
              return `https://${pHost.split('.')[0] || 'karmatics'}.github.io/${clean}`;
            }
            if (window.parent?.location?.origin && window.parent.location.origin !== 'null') {
              return `${window.parent.location.origin}/${clean}`;
            }
          } catch (e) {}
          return `https://karmatics.github.io/${clean}`;
        }
      }
      return `/${clean}`;
    }

  async loadFBXLoader() {
      if (this.modules.FBXLoader) return this.modules.FBXLoader;
      if (!this.THREE) {
        throw new Error('[ThreeJSLoader.loadFBXLoader] Initialize ThreeJSLoader before loading FBXLoader.');
      }
      const CDN_BASE = 'https://cdn.jsdelivr.net/npm/three@0.153.0';
      const THREE_URL = CDN_BASE + '/build/three.module.js';
      const ADDONS = CDN_BASE + '/examples/jsm';
      const blobUrl = await this._fetchAndRewrite(ADDONS + '/loaders/FBXLoader.js', THREE_URL, 1);
      const mod = await import(blobUrl);
      this.modules.FBXLoader = mod.FBXLoader;
      window.FBXLoader = mod.FBXLoader;
      globalThis.FBXLoader = mod.FBXLoader;
      this.loaders.fbx = new mod.FBXLoader();
      return mod.FBXLoader;
    }

  async loadGLTFExporter() {
      if (this.modules.GLTFExporter) return this.modules.GLTFExporter;
      if (!this.THREE) {
        throw new Error('[ThreeJSLoader.loadGLTFExporter] Initialize ThreeJSLoader before loading GLTFExporter.');
      }
      const CDN_BASE = 'https://cdn.jsdelivr.net/npm/three@0.153.0';
      const THREE_URL = CDN_BASE + '/build/three.module.js';
      const ADDONS = CDN_BASE + '/examples/jsm';
      const blobUrl = await this._fetchAndRewrite(ADDONS + '/exporters/GLTFExporter.js', THREE_URL, 1);
      const mod = await import(blobUrl);
      this.modules.GLTFExporter = mod.GLTFExporter;
      window.GLTFExporter = mod.GLTFExporter;
      globalThis.GLTFExporter = mod.GLTFExporter;
      return mod.GLTFExporter;
    }

  static loadScript(url) {
    if (!url) return Promise.reject(new Error('ThreeJSLoader.loadScript requires a URL.'));
    ThreeJSLoader._scriptPromises = ThreeJSLoader._scriptPromises || new Map();
    if (ThreeJSLoader._scriptPromises.has(url)) {
      return ThreeJSLoader._scriptPromises.get(url);
    }
    const cleanUrl = url.split('?')[0];
    if (cleanUrl.endsWith('/AccuDrawManipulator.js') && typeof globalThis.PlaneFlipper3D === 'undefined') {
      const baseDir = cleanUrl.slice(0, cleanUrl.lastIndexOf('/') + 1);
      const deps = [
        'manipulator/AccuDrawContextHints.js',
        'manipulator/RelativeFrame3D.js',
        'manipulator/TwoBoneIKSolver3D.js',
        'manipulator/PlaneFlipper3D.js',
        'manipulator/AxisGesture3D.js',
        'manipulator/Dial3D.js',
        'manipulator/ScaleHandles3D.js'
      ];
      const chain = deps.reduce(
        (acc, rel) => acc.then(() => ThreeJSLoader.loadScript(baseDir + rel)),
        Promise.resolve()
      ).then(() => {
        ThreeJSLoader._scriptPromises.delete(url);
        return ThreeJSLoader._loadSingleScript(url);
      });
      ThreeJSLoader._scriptPromises.set(url, chain);
      return chain;
    }
    return ThreeJSLoader._loadSingleScript(url);
  }

  static _loadSingleScript(url) {
    ThreeJSLoader._scriptPromises = ThreeJSLoader._scriptPromises || new Map();
    if (ThreeJSLoader._scriptPromises.has(url)) {
      return ThreeJSLoader._scriptPromises.get(url);
    }
    const p = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.onload = () => resolve(url);
      s.onerror = () => {
        ThreeJSLoader._scriptPromises.delete(url);
        reject(new Error('Failed to load ' + url));
      };
      document.head.appendChild(s);
    });
    ThreeJSLoader._scriptPromises.set(url, p);
    return p;
  }

  static async loadGlobal(globalName, url, opts = {}) {
    if (globalName && typeof globalThis[globalName] !== 'undefined') {
      return globalThis[globalName];
    }
    if (opts.optional) {
      await ThreeJSLoader.loadScript(url).catch(() => {});
    } else {
      await ThreeJSLoader.loadScript(url);
    }
    return globalName ? globalThis[globalName] : true;
  }

  static resolveAppUrl(relPath) {
      const clean = String(relPath || '').replace(/^\/+/, '');
      const resolveFromLoc = (loc) => {
        if (!loc) return null;
        const origin = loc.origin && loc.origin !== 'null' ? loc.origin : '';
        const pathname = loc.pathname || '';
        for (const appName of [
          'Assets', 'Workshop', 'WorkshopAssets', 'PleasureAndPain', 'DjController',
          'Gears', 'human', 'ChristmasTree', 'DNABases', 'JackOLantern', 'HoloStand',
          'teacup', 'Fireplace', 'CyberSteamPunk'
        ]) {
          const idx = pathname.indexOf('/' + appName);
          if (idx !== -1 && (pathname.length === idx + appName.length + 1 || pathname[idx + appName.length + 1] === '/')) {
            const prefix = pathname.slice(0, idx);
            return origin ? `${origin}${prefix}/${clean}` : `${prefix}/${clean}`;
          }
        }
        const host = loc.hostname || '';
        if (host.endsWith('.github.io')) {
          const user = host.split('.')[0] || 'karmatics';
          return `https://${user}.github.io/${clean}`;
        }
        return origin ? `${origin}/${clean}` : null;
      };

      if (typeof window !== 'undefined' && window.location) {
        if (window.location.protocol === 'about:') {
          try {
            const parentUrl = resolveFromLoc(window.parent?.location);
            if (parentUrl) return parentUrl;
          } catch (e) {}
          return `https://karmatics.github.io/${clean}`;
        }
        const directUrl = resolveFromLoc(window.location);
        if (directUrl) return directUrl;
      }
      return `/${clean}`;
    }
  static async ensureDraco(loader, app = null) {
    if (!loader) return null;
    if (!loader._dracoPromise) {
      loader._dracoPromise = (async () => {
        try {
          if (typeof app?._fetchAndRewrite === 'function') {
            const CDN = 'https://cdn.jsdelivr.net/npm/three@0.153.0';
            const mod = await app._fetchAndRewrite(
              CDN + '/examples/jsm/loaders/DRACOLoader.js',
              CDN + '/build/three.module.js',
              1
            ).then((u) => import(u));
            if (mod?.DRACOLoader) {
              const draco = new mod.DRACOLoader();
              draco.setDecoderPath(CDN + '/examples/jsm/libs/draco/');
              loader.setDRACOLoader(draco);
            }
          }
        } catch (e) {}
      })();
    }
    await loader._dracoPromise;
    return loader;
  }
}

globalThis.ThreeJSLoader = ThreeJSLoader;
window.ThreeJSLoader = ThreeJSLoader;
if (typeof module !== "undefined" && module.exports) module.exports = ThreeJSLoader;