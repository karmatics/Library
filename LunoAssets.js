/**
 * LunoAssets — Shared Cross-App Asset Store & Luno Disk-Save Bridge
 */
const LunoAssets = (() => {
  const DB_NAME = 'Luno_Assets_DB';
  const DB_VERSION = 1;
  const STORE_NAME = 'assets';
  const CHANNEL_NAME = 'luno_assets_v1';

  const listeners = new Set();
  const saveListeners = new Set();
  const memoryFallback = new Map();
  let dbPromise = null;
  let channel = null;

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (ev) => {
        if (!ev || !ev.data) return;
        if (ev.data.type === 'luno:save-assets-request') {
          saveListeners.forEach(fn => { try { fn(ev.data); } catch (e) {} });
        } else {
          _notify(ev.data);
        }
      };
    }
  } catch (e) {}

  if (typeof window !== 'undefined') {
    window.addEventListener('message', (ev) => {
      if (ev?.data?.type === 'luno:save-assets-request') {
        saveListeners.forEach(fn => { try { fn(ev.data); } catch (e) {} });
      }
    });
  }

  function _openDb() {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            store.createIndex('kind', 'kind', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return dbPromise;
  }

  function _notify(evt) {
    listeners.forEach((fn) => { try { fn(evt); } catch (e) {} });
  }

  function _broadcast(evt) {
    _notify(evt);
    if (channel) { try { channel.postMessage(evt); } catch (e) {} }
  }

  function onChange(cb) {
    if (typeof cb !== 'function') return () => {};
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  function onDiskSaveRequest(cb) {
    if (typeof cb !== 'function') return () => {};
    saveListeners.add(cb);
    return () => saveListeners.delete(cb);
  }

  async function saveAsset(id, payload = {}) {
    if (!id) throw new Error('[LunoAssets] saveAsset requires an id.');
    const record = {
      id: String(id),
      kind: payload.kind || 'sprite',
      data: payload.data ?? null,
      meta: payload.meta || {},
      updatedAt: Date.now()
    };
    memoryFallback.set(record.id, record);

    const db = await _openDb();
    if (db) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
      });
    }

    _broadcast({ type: 'save', id: record.id, kind: record.kind, updatedAt: record.updatedAt });
    return record;
  }

  async function getAsset(id) {
    const key = String(id);
    const db = await _openDb();
    if (db) {
      const rec = await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
      if (rec) { memoryFallback.set(key, rec); return rec; }
    }
    return memoryFallback.get(key) || null;
  }

  async function listAssets(kind = null) {
    const db = await _openDb();
    if (db) {
      const all = await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = kind ? store.index('kind').getAll(kind) : store.getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      });
      return all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
    const items = Array.from(memoryFallback.values());
    return (kind ? items.filter(it => it.kind === kind) : items)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  async function deleteAsset(id) {
    const key = String(id);
    memoryFallback.delete(key);
    const db = await _openDb();
    if (db) {
      await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
    _broadcast({ type: 'delete', id: key, updatedAt: Date.now() });
  }

  async function saveSheet(atlasId, dataUrl, manifest, cleanOpts = null, cellOverrides = null) {
    const rec = await saveAsset(`sheet:${atlasId}`, {
      kind: 'sheet',
      data: dataUrl,
      meta: { atlasId, manifest, cleanOpts, cellOverrides }
    });
    return {
      dataUrl: rec.data,
      manifest: rec.meta.manifest,
      cleanOpts: rec.meta.cleanOpts,
      cellOverrides: rec.meta.cellOverrides,
      updatedAt: rec.updatedAt
    };
  }

  async function getSheet(atlasId) {
    const rec = await getAsset(`sheet:${atlasId}`);
    if (!rec) return null;
    return {
      dataUrl: rec.data,
      manifest: rec.meta?.manifest || null,
      cleanOpts: rec.meta?.cleanOpts || null,
      cellOverrides: rec.meta?.cellOverrides || null,
      updatedAt: rec.updatedAt
    };
  }

  async function deleteSheet(atlasId) {
    return deleteAsset(`sheet:${atlasId}`);
  }

  /**
   * Sends a structured binary/asset write request to Luno Core (and any listening
   * Chrome extension / opener / parent window) so Luno can prompt the user to
   * confirm target paths & overwrites and save files directly to <appName>/assets/.
   * files: Array<{ path: string, dataUrl: string, mimeType?: string }>
   */
  function requestDiskSave({ appName, files, meta = {} }) {
    const packet = {
      type: 'luno:save-assets-request',
      requestId: 'luno_save_' + Date.now() + '_' + Math.floor(Math.random() * 999),
      appName: appName || globalThis._starterTemplateMeta?.name || 'WordPrediction',
      files: Array.isArray(files) ? files : [],
      meta,
      sentAt: Date.now()
    };

    if (channel) { try { channel.postMessage(packet); } catch (e) {} }
    if (typeof window !== 'undefined') {
      try { window.postMessage(packet, '*'); } catch (e) {}
      try { if (window.opener && window.opener !== window) window.opener.postMessage(packet, '*'); } catch (e) {}
      try { if (window.parent && window.parent !== window) window.parent.postMessage(packet, '*'); } catch (e) {}
    }
    saveListeners.forEach(fn => { try { fn(packet); } catch (e) {} });
    return packet;
  }

  return {
    DB_NAME, CHANNEL_NAME,
    saveAsset, getAsset, listAssets, deleteAsset,
    saveSheet, getSheet, deleteSheet,
    requestDiskSave, onDiskSaveRequest, onChange
  };
})();

globalThis.LunoAssets = LunoAssets;
if (typeof module !== 'undefined' && module.exports) module.exports = LunoAssets;