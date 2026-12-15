/**
 * SvgIcons — Compact, on-demand SVG icon renderer for Luno & sibling apps.
 * Uses Library/DomBasics.js makeElement('svg:...') when active, with createElementNS fallback.
 * Apps can either lazy-load Library/SvgIconCatalog.js OR register only the subset they need.
 */
class SvgIcons {
  static icons = Object.create(null);
  static _makeElOk = undefined;

  static TX = {
    mx: 'translate(24,0) scale(-1,1)',
    my: 'translate(0,24) scale(1,-1)',
    mxy: 'translate(24,24) scale(-1,-1)',
    r180: 'rotate(180 12 12)'
  };

  static register(map) {
    if (!map || typeof map !== 'object') return SvgIcons;
    for (const [name, def] of Object.entries(map)) {
      if (def) SvgIcons.icons[name] = def;
    }
    return SvgIcons;
  }

  static has(name) {
    return Boolean(name && SvgIcons.icons[name]);
  }

  static list() {
    return Object.keys(SvgIcons.icons);
  }

  static _canUseMakeElement() {
    if (SvgIcons._makeElOk !== undefined) return SvgIcons._makeElOk;
    try {
      if (typeof globalThis.makeElement !== 'function' && typeof globalThis.DomBasics?.run === 'function') {
        globalThis.DomBasics.run();
      }
      if (typeof globalThis.makeElement === 'function') {
        const probe = globalThis.makeElement('svg:svg', { viewBox: '0 0 1 1' });
        SvgIcons._makeElOk = Boolean(probe && probe.namespaceURI === 'http://www.w3.org/2000/svg');
        return SvgIcons._makeElOk;
      }
    } catch (e) {}
    SvgIcons._makeElOk = false;
    return false;
  }

  static el(tag, attrs = {}, ...children) {
    const cleanAttrs = {};
    if (attrs && typeof attrs === 'object') {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== null && v !== undefined) cleanAttrs[k] = v;
      }
    }
    if (SvgIcons._canUseMakeElement()) {
      return globalThis.makeElement('svg:' + tag, cleanAttrs, ...children);
    }
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(cleanAttrs)) {
      if (k === 'textContent') node.textContent = String(v);
      else if (k === 'className') node.setAttribute('class', String(v));
      else node.setAttribute(k, String(v));
    }
    children.flat().forEach(c => {
      if (typeof c === 'string') node.appendChild(document.createTextNode(c));
      else if (c instanceof Node) node.appendChild(c);
    });
    return node;
  }

  static _expandItem(item, emit) {
    if (typeof item === 'string') {
      const eo = item[0] === '!';
      emit('path', { d: eo ? item.slice(1) : item, 'fill-rule': eo ? 'evenodd' : null });
      return;
    }
    if (!Array.isArray(item) || item.length === 0) return;

    if (typeof item[0] === 'number') {
      if (item.length === 3) {
        emit('circle', { cx: item[0], cy: item[1], r: item[2] });
      } else {
        emit('rect', { x: item[0], y: item[1], width: item[2], height: item[3], rx: item[4] });
      }
      return;
    }

    const [rawD, mode] = item;
    const eo = rawD[0] === '!';
    const d = eo ? rawD.slice(1) : rawD;
    const txList = mode === '*2'
      ? [null, 'r180']
      : (mode === '*4' ? [null, 'mx', 'my', 'mxy'] : [mode]);

    for (const tx of txList) {
      emit('path', {
        d,
        'fill-rule': eo ? 'evenodd' : null,
        transform: tx ? (SvgIcons.TX[tx] || tx) : null
      });
    }
  }

  static _resolveDef(nameOrDef, registry) {
    if (Array.isArray(nameOrDef)) return nameOrDef;
    if (typeof nameOrDef === 'string') {
      const map = registry || SvgIcons.icons;
      if (map && map[nameOrDef]) return map[nameOrDef];
      if (globalThis.SvgIconCatalog?.ICONS?.[nameOrDef]) {
        return globalThis.SvgIconCatalog.ICONS[nameOrDef];
      }
    }
    return null;
  }

  static draw(nameOrDef, opts = {}) {
    const def = SvgIcons._resolveDef(nameOrDef, opts.icons);
    if (!def) {
      throw new Error(`[SvgIcons] Unknown icon "${nameOrDef}". Load SvgIconCatalog or register it first.`);
    }

    const size = opts.size ?? 24;
    const color = opts.color ?? 'currentColor';
    const svgAttrs = {
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: color,
      className: opts.className || null,
      'aria-hidden': opts.title ? null : 'true',
      role: opts.title ? 'img' : null
    };
    if (opts.style) svgAttrs.style = opts.style;

    const svg = SvgIcons.el('svg', svgAttrs);
    if (opts.title) {
      svg.appendChild(SvgIcons.el('title', { textContent: String(opts.title) }));
    }
    for (const item of def) {
      SvgIcons._expandItem(item, (tag, attrs) => {
        svg.appendChild(SvgIcons.el(tag, attrs));
      });
    }
    return svg;
  }

  static toSvgString(nameOrDef, opts = {}) {
    const def = SvgIcons._resolveDef(nameOrDef, opts.icons);
    if (!def) return '';
    const size = opts.size ?? 24;
    const color = opts.color ?? 'currentColor';
    const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const parts = [];
    if (opts.title) parts.push(`<title>${esc(opts.title)}</title>`);
    for (const item of def) {
      SvgIcons._expandItem(item, (tag, attrs) => {
        const attrStr = Object.entries(attrs)
          .filter(([, v]) => v !== null && v !== undefined)
          .map(([k, v]) => `${k}="${esc(v)}"`)
          .join(' ');
        parts.push(`<${tag} ${attrStr}/>`);
      });
    }
    const cls = opts.className ? ` class="${esc(opts.className)}"` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${esc(size)}" height="${esc(size)}" fill="${esc(color)}"${cls}>${parts.join('')}</svg>`;
  }

  static buildSubsetCode(names, catalogMap, opts = {}) {
    const source = catalogMap || globalThis.SvgIconCatalog?.ICONS || SvgIcons.icons;
    const subset = {};
    const missing = [];
    for (const raw of (names || [])) {
      const name = String(raw || '').trim();
      if (!name) continue;
      if (source[name]) subset[name] = source[name];
      else missing.push(name);
    }
    const className = opts.className || 'AppIcons';
    const json = JSON.stringify(subset, null, 2);
    return {
      missing,
      count: Object.keys(subset).length,
      code: [
        `// Auto-generated lean icon subset (${Object.keys(subset).length} icons)`,
        `const ${className} = ${json};`,
        `if (typeof SvgIcons !== 'undefined') SvgIcons.register(${className});`,
        `globalThis.${className} = ${className};`,
        `if (typeof module !== 'undefined' && module.exports) module.exports = ${className};`,
        ''
      ].join('\n')
    };
  }
}

globalThis.SvgIcons = SvgIcons;
if (typeof window !== 'undefined') window.SvgIcons = SvgIcons;
if (typeof module !== 'undefined' && module.exports) module.exports = SvgIcons;