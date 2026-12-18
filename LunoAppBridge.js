/**
 * LunoAppBridge — Built-in App-Side Bridge for Luno Workspace
 * Auto-attached by Library/LunoLoader.js on every Luno app so Luno can inspect,
 * reload, and run code inside the live app (iframe, Luno-opened tab, same-origin tab,
 * or LunoExtension MAIN-world RPC) with zero boilerplate.
 */
class LunoAppBridge {
  static VERSION = '1.0.0';
  static CHANNEL_NAME = 'luno_app_bridge_v1';
  static _attached = false;
  static _bc = null;
  static _appId = null;
  static _lunoHostId = null;
  static _state = {
    project: '',
    meta: null,
    instance: null,
    container: null,
    bootedAt: Date.now()
  };
  static _listeners = new Set();

  static _readHostIdFromLocation() {
    let fromQuery = '';
    try {
      const params = new URLSearchParams(window.location.search || '');
      fromQuery = (params.get('lunoHost') || '').trim();
    } catch (_) {}

    const storageKey = 'luno_app_host_id';
    if (fromQuery) {
      try { sessionStorage.setItem(storageKey, fromQuery); } catch (_) {}
      return fromQuery;
    }

    if (typeof window !== 'undefined' && window.__LUNO_HOST_ID__) {
      return String(window.__LUNO_HOST_ID__);
    }

    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) return saved;
    } catch (_) {}
    return '';
  }

  static _safeClone(val, depth = 0, seen = new WeakSet()) {
    if (val === undefined) return undefined;
    if (val === null || typeof val === 'boolean' || typeof val === 'number' || typeof val === 'string') return val;
    if (typeof val === 'bigint') return val.toString();
    if (typeof val === 'function') return `[Function ${val.name || 'anonymous'}]`;
    if (val instanceof Error) return { name: val.name, message: val.message, stack: val.stack };
    if (depth > 6) return '[MaxDepth]';

    if (typeof Node !== 'undefined' && val instanceof Node) {
      if (val.nodeType === 1) {
        return `<${val.tagName.toLowerCase()}${val.id ? '#' + val.id : ''}>`;
      }
      return `[Node ${val.nodeName}]`;
    }

    if (typeof val === 'object') {
      if (seen.has(val)) return '[Circular]';
      seen.add(val);

      if (val.isVector3) return { x: +val.x.toFixed(4), y: +val.y.toFixed(4), z: +val.z.toFixed(4) };
      if (val.isVector2) return { x: +val.x.toFixed(4), y: +val.y.toFixed(4) };
      if (val.isColor) return '#' + val.getHexString();
      if (val.isEuler) return { x: +val.x.toFixed(4), y: +val.y.toFixed(4), z: +val.z.toFixed(4), order: val.order };
      if (val.isObject3D) {
        return {
          type: val.type,
          name: val.name || '',
          visible: Boolean(val.visible),
          childrenCount: Array.isArray(val.children) ? val.children.length : 0,
          position: LunoAppBridge._safeClone(val.position, depth + 1, seen)
        };
      }

      if (Array.isArray(val)) {
        return val.slice(0, 200).map(item => LunoAppBridge._safeClone(item, depth + 1, seen));
      }

      const out = {};
      const keys = Object.keys(val);
      for (let i = 0; i < Math.min(keys.length, 100); i++) {
        const k = keys[i];
        try {
          const v = val[k];
          if (typeof v === 'function') continue;
          out[k] = LunoAppBridge._safeClone(v, depth + 1, seen);
        } catch (_) {
          out[k] = '[Unreadable]';
        }
      }
      return out;
    }

    return String(val);
  }

  static getInfo() {
    const st = LunoAppBridge._state;
    let customInfo = null;
    if (st.instance && typeof st.instance.getLunoAppInfo === 'function') {
      try {
        customInfo = LunoAppBridge._safeClone(st.instance.getLunoAppInfo());
      } catch (_) {}
    }

    return {
      appId: LunoAppBridge._appId,
      version: LunoAppBridge.VERSION,
      project: st.project || st.meta?.name || '',
      title: typeof document !== 'undefined' ? document.title : '',
      url: typeof window !== 'undefined' ? window.location.href : '',
      origin: typeof window !== 'undefined' ? window.location.origin : '',
      isIframe: typeof window !== 'undefined' ? (window !== window.top) : false,
      hasOpener: typeof window !== 'undefined' ? Boolean(window.opener && !window.opener.closed) : false,
      lunoHostId: LunoAppBridge._lunoHostId || '',
      bootedAt: st.bootedAt,
      hasInstance: Boolean(st.instance),
      instanceClass: st.instance?.constructor?.name || '',
      customInfo
    };
  }

  static attach(opts = {}) {
    const o = opts || {};
    LunoAppBridge._state = {
      project: o.project || o.meta?.name || LunoAppBridge._state.project || '',
      meta: o.meta || LunoAppBridge._state.meta || null,
      instance: o.instance !== undefined ? o.instance : LunoAppBridge._state.instance,
      container: o.container || LunoAppBridge._state.container || null,
      bootedAt: Date.now()
    };

    if (!LunoAppBridge._appId) {
      LunoAppBridge._appId = 'app_' + Math.random().toString(36).slice(2, 8) + '_' + Date.now().toString(36);
    }
    LunoAppBridge._lunoHostId = LunoAppBridge._readHostIdFromLocation();

    if (typeof window === 'undefined') return LunoAppBridge;

    if (!LunoAppBridge._attached) {
      LunoAppBridge._attached = true;
      window.addEventListener('message', LunoAppBridge._onWindowMessage);

      if (typeof BroadcastChannel !== 'undefined') {
        try {
          LunoAppBridge._bc = new BroadcastChannel(LunoAppBridge.CHANNEL_NAME);
          LunoAppBridge._bc.onmessage = (ev) => LunoAppBridge._onChannelMessage(ev.data);
        } catch (_) {}
      }

      window.addEventListener('pagehide', () => {
        LunoAppBridge._broadcast({
          __lunoApp: 1,
          type: 'APP_BYE',
          appId: LunoAppBridge._appId,
          project: LunoAppBridge._state.project,
          lunoHostId: LunoAppBridge._lunoHostId
        });
      });
    }

    LunoAppBridge.announceHello();
    return LunoAppBridge;
  }

  static announceHello() {
    const msg = {
      __lunoApp: 1,
      type: 'APP_HELLO',
      info: LunoAppBridge.getInfo(),
      ts: Date.now()
    };
    LunoAppBridge._broadcast(msg);
    LunoAppBridge._postToParentAndOpener(msg);
  }

  static sendEvent(eventName, data = null) {
    const msg = {
      __lunoApp: 1,
      type: 'APP_EVENT',
      appId: LunoAppBridge._appId,
      project: LunoAppBridge._state.project,
      lunoHostId: LunoAppBridge._lunoHostId,
      event: String(eventName || 'event'),
      data: LunoAppBridge._safeClone(data),
      ts: Date.now()
    };
    LunoAppBridge._broadcast(msg);
    LunoAppBridge._postToParentAndOpener(msg);
  }

  static onActivity(fn) {
    if (typeof fn === 'function') LunoAppBridge._listeners.add(fn);
    return () => LunoAppBridge._listeners.delete(fn);
  }

  static _notifyActivity(detail) {
    LunoAppBridge._listeners.forEach(fn => {
      try { fn(detail); } catch (_) {}
    });
    const inst = LunoAppBridge._state.instance;
    if (inst && typeof inst.onLunoBridgeActivity === 'function') {
      try { inst.onLunoBridgeActivity(detail); } catch (_) {}
    }
  }

  static _broadcast(msg) {
    if (LunoAppBridge._bc) {
      try { LunoAppBridge._bc.postMessage(msg); } catch (_) {}
    }
  }

  static _postToParentAndOpener(msg) {
    if (typeof window === 'undefined') return;
    const origin = window.location.origin;
    const targetOrigin = (origin && origin !== 'null') ? origin : '*';
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(msg, targetOrigin);
      }
    } catch (_) {}
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(msg, targetOrigin);
      }
    } catch (_) {}
  }

  static _matchesProject(filterProj) {
    if (!filterProj) return true;
    const mine = String(LunoAppBridge._state.project || '').toLowerCase();
    const want = String(filterProj || '').toLowerCase();
    return Boolean(mine && mine === want);
  }

  static async execLocal(payload = {}) {
    const t0 = Date.now();
    const logs = [];
    const st = LunoAppBridge._state;
    const app = st.instance || globalThis.__LUNO_APP_INSTANCE__ || null;

    const appEnv = {
      project: st.project || st.meta?.name || '',
      meta: st.meta || globalThis.__LUNO_APP_META__ || null,
      container: st.container || document.getElementById('app-container') || document.body,
      app,
      instance: app,
      prev: payload.prev !== undefined ? payload.prev : payload.input,
      input: payload.input !== undefined ? payload.input : payload.prev,
      steps: payload.steps || {},
      stepId: payload.stepId || null,
      stepIndex: payload.stepIndex !== undefined ? payload.stepIndex : 0,
      getInfo: () => LunoAppBridge.getInfo(),
      sendToLuno: (eventName, data) => LunoAppBridge.sendEvent(eventName, data),
      log: (...args) => {
        const line = args.map(a => {
          if (typeof a === 'object' && a !== null) {
            try { return JSON.stringify(LunoAppBridge._safeClone(a)); } catch (_) { return String(a); }
          }
          return String(a);
        }).join(' ');
        logs.push(line);
      }
    };

    LunoAppBridge._notifyActivity({ kind: 'exec-start', reqId: payload.reqId || null, stepId: appEnv.stepId });

    try {
      const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
      const fn = new AsyncFn('app', 'env', 'luno', String(payload.code || ''));
      const rawResult = await fn(app, appEnv, appEnv);
      const safeResult = LunoAppBridge._safeClone(rawResult);
      const ms = Date.now() - t0;

      LunoAppBridge._notifyActivity({
        kind: 'exec-ok',
        reqId: payload.reqId || null,
        stepId: appEnv.stepId,
        ms,
        logsCount: logs.length
      });

      return {
        ok: true,
        result: safeResult,
        logs,
        ms,
        info: LunoAppBridge.getInfo()
      };
    } catch (err) {
      const ms = Date.now() - t0;
      LunoAppBridge._notifyActivity({
        kind: 'exec-error',
        reqId: payload.reqId || null,
        stepId: appEnv.stepId,
        error: err?.message || String(err),
        ms
      });

      return {
        ok: false,
        error: err?.stack || err?.message || String(err),
        logs,
        ms,
        info: LunoAppBridge.getInfo()
      };
    }
  }

  static _onWindowMessage(ev) {
    const d = ev && ev.data;
    if (!d || d.__lunoApp !== 1) return;
    if (window.location.origin && window.location.origin !== 'null' && ev.origin && ev.origin !== 'null' && ev.origin !== window.location.origin) {
      return;
    }
    const reply = (msg) => {
      try {
        if (ev.source && typeof ev.source.postMessage === 'function') {
          ev.source.postMessage(msg, ev.origin && ev.origin !== 'null' ? ev.origin : '*');
        }
      } catch (_) {}
    };
    LunoAppBridge._handleCommand(d, reply);
  }

  static _onChannelMessage(d) {
    if (!d || d.__lunoApp !== 1) return;
    const reply = (msg) => LunoAppBridge._broadcast(msg);
    LunoAppBridge._handleCommand(d, reply);
  }

  static async _handleCommand(d, reply) {
    if (d.targetAppId && d.targetAppId !== LunoAppBridge._appId) return;

    if (d.type === 'APP_DISCOVER' || d.type === 'APP_PING') {
      if (!d.targetAppId && d.project && !LunoAppBridge._matchesProject(d.project)) return;
      reply({
        __lunoApp: 1,
        type: 'APP_PONG',
        reqId: d.reqId || null,
        hostId: d.hostId || null,
        info: LunoAppBridge.getInfo(),
        ts: Date.now()
      });
      return;
    }

    if (d.type === 'APP_RELOAD') {
      if (!d.targetAppId && d.project && !LunoAppBridge._matchesProject(d.project)) return;
      reply({
        __lunoApp: 1,
        type: 'APP_RELOADING',
        reqId: d.reqId || null,
        appId: LunoAppBridge._appId,
        project: LunoAppBridge._state.project,
        ts: Date.now()
      });
      setTimeout(() => { window.location.reload(); }, 40);
      return;
    }

    if (d.type === 'APP_EXEC') {
      if (!d.targetAppId && d.project && !LunoAppBridge._matchesProject(d.project)) return;
      const res = await LunoAppBridge.execLocal(d);
      reply({
        __lunoApp: 1,
        type: 'APP_EXEC_RES',
        reqId: d.reqId || null,
        hostId: d.hostId || null,
        appId: LunoAppBridge._appId,
        ...res,
        ts: Date.now()
      });
    }
  }
}

globalThis.LunoAppBridge = LunoAppBridge;
if (typeof module !== 'undefined' && module.exports) module.exports = LunoAppBridge;