/**
 * LunoImagePasteRouter
 * Lazy-loaded global image clipboard router for Luno.
 * Triggered when the user pastes an image (Ctrl+V or Paste button) in Luno,
 * presenting a thumbnail preview and 1-tap routing into SVG Lab, Auto-Trace,
 * Standalone Vectorizer, QuoraToys Image Editor/Annotator, or Project Save.
 */
class LunoImagePasteRouter {
  static _activeModal = null;

  static _resolveUrl(relPath) {
    const clean = String(relPath || '').replace(/^\/+/, '');
    const host = (typeof window !== 'undefined' && window.location && window.location.hostname) || '';
    if (host.endsWith('.github.io')) {
      return `https://${host.split('.')[0]}.github.io/${clean}`;
    }
    return '/' + clean;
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

  static async _ensureSvgLab() {
    if (typeof globalThis.LunoSvgLab === 'undefined') {
      const primary = LunoImagePasteRouter._resolveUrl('Library/LunoSvgLab.js');
      try {
        await LunoImagePasteRouter._loadScript(primary);
      } catch (err) {
        const fallback = 'https://karmatics.github.io/Library/LunoSvgLab.js';
        if (primary !== fallback) await LunoImagePasteRouter._loadScript(fallback);
        else throw err;
      }
    }
    return globalThis.LunoSvgLab;
  }

  static _blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  static _measureDataUrl(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = reject;
      img.src = dataUrl;
    });
  }

  static _writeHandoffIdb(key, val) {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('LunoImageHandoffDB', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('kv')) req.result.createObjectStore('kv');
      };
      req.onsuccess = () => {
        const tx = req.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  }

  static close() {
    if (LunoImagePasteRouter._activeModal) {
      const m = LunoImagePasteRouter._activeModal;
      LunoImagePasteRouter._activeModal = null;
      if (m.onKeyDown) window.removeEventListener('keydown', m.onKeyDown);
      if (m.overlay && m.overlay.parentNode) m.overlay.parentNode.removeChild(m.overlay);
    }
  }

  static async open(blob, opts = {}) {
    if (!blob) return;
    LunoImagePasteRouter.close();

    const dataUrl = await LunoImagePasteRouter._blobToDataUrl(blob);
    const dims = await LunoImagePasteRouter._measureDataUrl(dataUrl).catch(() => ({ width: 0, height: 0 }));
    const kb = Math.max(1, Math.round((blob.size || 0) / 1024));
    const sourceLabel = opts.source || 'Clipboard';
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const defaultName = `pasted_${stamp}`;

    const mk = (tag, attrs, ...children) => {
      const el = document.createElement(tag);
      if (attrs) {
        for (const [k, v] of Object.entries(attrs)) {
          if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
          else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
          else el[k] = v;
        }
      }
      children.flat().forEach((c) => {
        if (c === null || c === undefined) return;
        el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
      return el;
    };

    const overlay = mk('div', {
      style: {
        position: 'fixed', inset: '0', zIndex: '999999',
        background: 'rgba(5, 9, 18, 0.78)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px'
      },
      onclick: (e) => { if (e.target === overlay) LunoImagePasteRouter.close(); }
    });

    const card = mk('div', {
      style: {
        width: 'min(520px, 95vw)', background: '#111622', color: '#e2e8f0',
        border: '1px solid #38bdf8', borderRadius: '12px',
        boxShadow: '0 20px 60px rgba(0, 0, 0, 0.65), 0 0 24px rgba(56, 189, 248, 0.2)',
        fontFamily: 'system-ui, -apple-system, sans-serif', overflow: 'hidden'
      }
    });

    const header = mk('div', {
      style: {
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: '10px 14px', background: '#161e2e', borderBottom: '1px solid #243044'
      }
    },
      mk('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        mk('span', { style: { fontSize: '15px', fontWeight: '800', color: '#38bdf8' } }, '🖼️ Image Pasted into Luno'),
        mk('span', {
          style: {
            fontSize: '11px', fontFamily: 'ui-monospace, monospace', color: '#94a3b8',
            background: '#0b0f17', border: '1px solid #243044', borderRadius: '999px', padding: '2px 8px'
          }
        }, `${dims.width}×${dims.height} • ${kb} KB`)
      ),
      mk('button', {
        style: {
          background: '#1e293b', color: '#cbd5e1', border: '1px solid #334155',
          borderRadius: '6px', padding: '3px 8px', cursor: 'pointer', fontWeight: '700'
        },
        onclick: () => LunoImagePasteRouter.close()
      }, '✕')
    );

    const previewBox = mk('div', {
      style: {
        margin: '12px 14px 8px', padding: '10px', borderRadius: '8px',
        border: '1px solid #243044', display: 'flex', justifyContent: 'center', alignItems: 'center',
        background: 'repeating-conic-gradient(#1a2230 0% 25%, #101520 0% 50%) 50% / 14px 14px',
        maxHeight: '210px', overflow: 'hidden'
      }
    },
      mk('img', {
        src: dataUrl,
        style: { maxWidth: '100%', maxHeight: '188px', objectFit: 'contain', borderRadius: '4px', display: 'block' }
      })
    );

    const mkActionBtn = (title, desc, bg, border, handler) => mk('button', {
      style: {
        display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '2px',
        width: '100%', textAlign: 'left', padding: '9px 12px', borderRadius: '8px',
        background: bg, border: `1px solid ${border}`, color: '#f8fafc', cursor: 'pointer',
        transition: 'filter 0.12s'
      },
      onmouseenter: (e) => { e.currentTarget.style.filter = 'brightness(1.14)'; },
      onmouseleave: (e) => { e.currentTarget.style.filter = ''; },
      onclick: async () => {
        LunoImagePasteRouter.close();
        try {
          await handler();
        } catch (err) {
          if (typeof ClientApp !== 'undefined' && ClientApp.showToast) {
            ClientApp.showToast(`Image route error: ${err.message}`, 'error', '❌');
          }
        }
      }
    },
      mk('span', { style: { fontWeight: '700', fontSize: '13px' } }, title),
      mk('span', { style: { fontSize: '11px', color: 'rgba(241, 245, 249, 0.8)' } }, desc)
    );

    const actionsWrap = mk('div', {
      style: { display: 'flex', flexDirection: 'column', gap: '7px', padding: '6px 14px 14px' }
    },
      mkActionBtn(
        '⚡ Auto-Trace in SVG Lab',
        'Opens Luno SVG Lab, loads this image, and runs the pure-JS Vectorizer immediately (live Detail slider + 2×2 Focus Quad).',
        '#4c1d95', '#a78bfa',
        async () => {
          const SvgLab = await LunoImagePasteRouter._ensureSvgLab();
          const lab = await SvgLab.open();
          await lab._loadRefBlob(blob, true, sourceLabel);
          await lab.autoTrace({ preset: 'flat', detail: 0.65 });
        }
      ),
      mkActionBtn(
        '🎨 Open in SVG Lab (Reference Only)',
        'Loads this image onto the SVG Lab stage for manual / LLM tracing without auto-vectorizing.',
        '#0f766e', '#2dd4bf',
        async () => {
          const SvgLab = await LunoImagePasteRouter._ensureSvgLab();
          const lab = await SvgLab.open();
          await lab._loadRefBlob(blob, true, sourceLabel);
        }
      ),
      mkActionBtn(
        '🚀 Open in Standalone Vectorizer App',
        'Sends full-resolution image directly to Vectorizer/index.html for Split/Diff tuning & SVG export.',
        '#1e3a8a', '#60a5fa',
        async () => {
          await LunoImagePasteRouter._writeHandoffIdb('pendingVectorizerImage', {
            dataUrl,
            name: defaultName,
            ts: Date.now()
          });
          const url = LunoImagePasteRouter._resolveUrl('Vectorizer/index.html') + '?handoff=1';
          window.open(url, '_blank');
        }
      ),
      mkActionBtn(
        '✏️ Open in QuoraToys Image Editor / Annotator',
        'Opens QuoraToys Minimal Studio (annotator, matting, page slicer) — press Ctrl+V there to drop straight onto the canvas.',
        '#312e81', '#818cf8',
        async () => {
          await LunoImagePasteRouter._writeHandoffIdb('pendingQuoraToysImage', {
            dataUrl,
            name: defaultName,
            ts: Date.now()
          });
          const url = LunoImagePasteRouter._resolveUrl('QuoraToys/index.html');
          window.open(url, '_blank');
        }
      ),
      mkActionBtn(
        '💾 Save PNG into Active Project',
        'Saves this image directly into your active Luno target project (or downloads in static mode).',
        '#1e293b', '#475569',
        async () => {
          await LunoImagePasteRouter._saveImageToProject(blob, dataUrl, defaultName);
        }
      )
    );

    card.append(header, previewBox, actionsWrap);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') LunoImagePasteRouter.close();
    };
    window.addEventListener('keydown', onKeyDown);
    LunoImagePasteRouter._activeModal = { overlay, onKeyDown };
  }

  static async _saveImageToProject(blob, dataUrl, defaultName) {
      const targetProj = (typeof ClientApp !== 'undefined' && ClientApp.getTargetProject)
        ? ClientApp.getTargetProject()
        : 'Luno';
      const isStatic = typeof LunoApiClient === 'undefined' ||
        (typeof LunoApiClient.isStaticMode === 'function' && LunoApiClient.isStaticMode());

      const mk = (tag, attrs, ...children) => {
        const el = document.createElement(tag);
        if (attrs) {
          for (const [k, v] of Object.entries(attrs)) {
            if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
            else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
            else el[k] = v;
          }
        }
        children.flat().forEach((c) => {
          if (c === null || c === undefined) return;
          el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
        });
        return el;
      };

      const chosen = await new Promise((resolve) => {
        const overlay = mk('div', {
          style: {
            position: 'fixed', inset: '0', zIndex: '1000000',
            background: 'rgba(5, 9, 18, 0.78)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px'
          },
          onclick: (e) => { if (e.target === overlay) finish(null); }
        });

        const input = mk('input', {
          type: 'text',
          value: `assets/${defaultName}.png`,
          style: {
            width: '100%', padding: '8px 10px', borderRadius: '6px',
            background: '#0b0f17', color: '#f8fafc', border: '1px solid #38bdf8',
            fontFamily: 'ui-monospace, monospace', fontSize: '12px', boxSizing: 'border-box'
          }
        });

        const finish = (res) => {
          window.removeEventListener('keydown', onKey);
          if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
          resolve(res);
        };
        const onKey = (e) => {
          if (e.key === 'Escape') finish(null);
          else if (e.key === 'Enter') finish({ mode: isStatic ? 'download' : 'project', path: input.value.trim() });
        };
        window.addEventListener('keydown', onKey);

        const card = mk('div', {
          style: {
            width: 'min(440px, 94vw)', background: '#111622', color: '#e2e8f0',
            border: '1px solid #38bdf8', borderRadius: '10px', padding: '14px 16px',
            boxShadow: '0 20px 55px rgba(0,0,0,0.65)', display: 'flex', flexDirection: 'column', gap: '10px',
            fontFamily: 'system-ui, -apple-system, sans-serif'
          }
        },
          mk('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
            mk('span', { style: { fontWeight: '800', color: '#38bdf8', fontSize: '14px' } }, '💾 Save Pasted PNG'),
            mk('span', {
              style: {
                fontSize: '11px', fontFamily: 'ui-monospace, monospace', color: '#7dd3fc',
                background: '#0b0f17', border: '1px solid #243044', borderRadius: '999px', padding: '2px 8px'
              }
            }, `Project: ${targetProj}`)
          ),
          mk('label', { style: { fontSize: '12px', color: '#94a3b8' } }, 'Relative file path:'),
          input,
          mk('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' } },
            mk('button', {
              style: { padding: '6px 12px', borderRadius: '6px', background: '#1e293b', color: '#cbd5e1', border: '1px solid #334155', cursor: 'pointer', fontWeight: '600', fontSize: '12px' },
              onclick: () => finish(null)
            }, 'Cancel'),
            mk('button', {
              style: { padding: '6px 12px', borderRadius: '6px', background: '#1e3a8a', color: '#fff', border: '1px solid #60a5fa', cursor: 'pointer', fontWeight: '600', fontSize: '12px' },
              onclick: () => finish({ mode: 'download', path: input.value.trim() })
            }, '⬇ Download'),
            !isStatic ? mk('button', {
              style: { padding: '6px 12px', borderRadius: '6px', background: '#0f766e', color: '#fff', border: '1px solid #14b8a6', cursor: 'pointer', fontWeight: '700', fontSize: '12px' },
              onclick: () => finish({ mode: 'project', path: input.value.trim() })
            }, `💾 Save to [${targetProj}]`) : null
          )
        );

        overlay.appendChild(card);
        document.body.appendChild(overlay);
        setTimeout(() => { input.focus(); input.select(); }, 10);
      });

      if (!chosen || !chosen.path) return;
      const cleanRel = chosen.path.replace(/\\/g, '/').replace(/^\/+/, '');

      if (chosen.mode === 'project' && !isStatic && typeof LunoApiClient.savePayload === 'function') {
        const b64 = String(dataUrl).split(',')[1] || '';
        const serverCode = [
          'const fs = require("fs");',
          'const path = require("path");',
          'const outPath = path.resolve(env.rootDir, env.input.relPath);',
          'if (!outPath.startsWith(path.resolve(env.rootDir))) throw new Error("Path escapes project root");',
          'fs.mkdirSync(path.dirname(outPath), { recursive: true });',
          'const buf = Buffer.from(env.input.b64, "base64");',
          'fs.writeFileSync(outPath, buf);',
          'return { ok: true, relPath: env.input.relPath, bytes: buf.length };'
        ].join('\n');

        const res = await LunoApiClient.savePayload({
          files: [],
          serverScript: serverCode,
          serverInput: { relPath: cleanRel, b64 },
          project: targetProj
        }, targetProj);

        if (res && res.success && !res.serverError) {
          if (typeof ClientApp !== 'undefined' && ClientApp.showToast) {
            ClientApp.showToast(`Saved ${cleanRel} in [${targetProj}]!`, 'success', '💾');
          }
          return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = cleanRel.split('/').pop() || `${defaultName}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
}

globalThis.LunoImagePasteRouter = LunoImagePasteRouter;
if (typeof window !== 'undefined') window.LunoImagePasteRouter = LunoImagePasteRouter;
if (typeof module !== 'undefined' && module.exports) module.exports = LunoImagePasteRouter;