class UniversalCommentsOverlay {
  static _instances = new WeakMap();
  static _pill = null;
  static _activeState = null;
  static _hideTimer = null;

  static attach(rootEl, options = {}) {
    if (!rootEl) return null;
    this.detach(rootEl);

    const state = {
      rootEl,
      dossierId: options.dossierId || 'Document',
      getPageId: typeof options.getPageId === 'function' ? options.getPageId : () => (options.pageId || 'overview'),
      onMouseMove: null,
      onMouseLeave: null,
      onScroll: null
    };

    this._ensurePill();

    state.onMouseMove = (e) => {
      if (this._pill && (e.target === this._pill || this._pill.contains(e.target))) {
        clearTimeout(this._hideTimer);
        return;
      }
      const target = this._resolveTarget(e.target, rootEl);
      if (!target) {
        this._scheduleHide();
        return;
      }
      clearTimeout(this._hideTimer);
      this._showPillFor(target, state);
    };

    state.onMouseLeave = () => {
      this._scheduleHide();
    };

    state.onScroll = () => {
      if (this._activeState && this._activeState.state === state && this._pill?.style.display !== 'none') {
        this._positionPill(this._activeState.targetEl);
      }
    };

    rootEl.addEventListener('mousemove', state.onMouseMove, { passive: true });
    rootEl.addEventListener('mouseleave', state.onMouseLeave, { passive: true });
    window.addEventListener('scroll', state.onScroll, { passive: true });

    this._instances.set(rootEl, state);
    this.syncForContainer(rootEl, { dossierId: state.dossierId, pageId: state.getPageId() });
    return state;
  }

  static detach(rootEl) {
    if (!rootEl) return;
    const state = this._instances.get(rootEl);
    if (!state) return;
    rootEl.removeEventListener('mousemove', state.onMouseMove);
    rootEl.removeEventListener('mouseleave', state.onMouseLeave);
    window.removeEventListener('scroll', state.onScroll);
    this._instances.delete(rootEl);
    if (this._activeState?.state === state) {
      this._hidePillNow();
    }
  }

  static _ensurePill() {
    if (this._pill && this._pill.isConnected) return this._pill;
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'uco-hover-pill';
    pill.setAttribute('data-style-exclude', 'true');
    pill.setAttribute('data-aardvark-ignore', 'true');
    pill.setAttribute('data-uco-ignore', 'true');
    pill.textContent = '💬';
    pill.title = 'Comment inline on this element';
    pill.style.cssText = [
      'position: fixed;',
      'z-index: 999990;',
      'display: none;',
      'align-items: center;',
      'gap: 4px;',
      'padding: 3px 8px;',
      'border-radius: 14px;',
      'background: rgba(9, 13, 22, 0.94);',
      'color: #00f2fe;',
      'border: 1px solid rgba(0, 242, 254, 0.55);',
      'box-shadow: 0 4px 14px rgba(0,0,0,0.55), 0 0 10px rgba(0, 242, 254, 0.25);',
      'font-family: ui-monospace, monospace;',
      'font-size: 11px;',
      'font-weight: 800;',
      'cursor: pointer;',
      'line-height: 1.2;',
      'backdrop-filter: blur(8px);',
      'transition: transform 0.12s ease, opacity 0.12s ease;'
    ].join('\n');

    pill.addEventListener('mouseenter', () => clearTimeout(this._hideTimer));
    pill.addEventListener('mouseleave', () => this._scheduleHide());
    pill.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this._activeState) return;
      const { targetEl, state } = this._activeState;
      this._openInlineFor(targetEl, state);
    });

    document.body.appendChild(pill);
    this._pill = pill;
    return pill;
  }

  static _scheduleHide() {
    clearTimeout(this._hideTimer);
    this._hideTimer = setTimeout(() => this._hidePillNow(), 160);
  }

  static _hidePillNow() {
    if (this._pill) this._pill.style.display = 'none';
    this._activeState = null;
  }

  static _isIgnored(el) {
    if (!el || !(el instanceof Element)) return true;
    return Boolean(
      el.hasAttribute('data-uco-ignore') ||
      el.hasAttribute('data-no-universal-comments') ||
      el.closest('[data-uco-ignore], [data-no-universal-comments], .dr-nav-bar, .pt-topbar, .yt-side-panel, .uw-dialog, .dr-inline-comments-slot, .comments-app-container, .dr-hover-action-pill, .dr-universal-gutter, .pt-builder-docs, .pt-builder-right, .pt-doc-mode-bar, .dr-notes-navigator-dock')
    );
  }

  static _resolveTarget(startEl, rootEl) {
    if (!startEl || !(startEl instanceof Element) || !rootEl.contains(startEl)) return null;
    if (this._isIgnored(startEl)) return null;

    const semanticTags = new Set(['H1', 'H2', 'H3', 'H4', 'P', 'IMG', 'FIGURE', 'FIGCAPTION', 'BLOCKQUOTE', 'LI', 'ASIDE', 'PRE', 'TR']);
    let cur = startEl;
    let candidate = null;

    while (cur && cur !== rootEl) {
      if (this._isIgnored(cur)) return null;
      const tag = cur.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'CANVAS' || tag === 'VIDEO') {
        return null;
      }
      if (
        semanticTags.has(tag) ||
        cur.hasAttribute('data-block-id') ||
        cur.hasAttribute('data-block') ||
        cur.classList?.contains('pt-card') ||
        cur.classList?.contains('pt-highlight-card') ||
        cur.classList?.contains('pt-eco-pill') ||
        cur.classList?.contains('dr-thumb-card') ||
        cur.classList?.contains('dr-block-sidebar')
      ) {
        candidate = cur;
        break;
      }
      cur = cur.parentElement;
    }

    if (!candidate) return null;

    // If inside a .dr-block-wrapper with a single child paragraph, let DocumentReader's block pill handle it without duplicating
    const blockWrap = candidate.closest('.dr-block-wrapper');
    if (blockWrap && (candidate === blockWrap || (candidate.tagName === 'P' && blockWrap.querySelectorAll('p, li, h1, h2, h3, h4, img, blockquote').length <= 1))) {
      return null;
    }

    const r = candidate.getBoundingClientRect();
    if (r.width < 28 || r.height < 14) return null;
    return candidate;
  }

  static _showPillFor(targetEl, state) {
    const pill = this._ensurePill();
    this._activeState = { targetEl, state };
    const existingCount = Number(targetEl.getAttribute('data-uco-count') || '0');
    pill.textContent = existingCount > 0 ? `💬 ${existingCount}` : '💬';
    pill.style.display = 'inline-flex';
    this._positionPill(targetEl);
  }

  static _positionPill(targetEl) {
    if (!this._pill || !targetEl || !targetEl.isConnected) return;
    const r = targetEl.getBoundingClientRect();
    const top = Math.max(6, Math.min(window.innerHeight - 30, r.top + 4));
    const left = Math.max(6, Math.min(window.innerWidth - 68, r.right - 46));
    this._pill.style.top = `${Math.round(top)}px`;
    this._pill.style.left = `${Math.round(left)}px`;
  }

  static getLocator(el, rootEl) {
    const explicitId = el.getAttribute('data-block-id') || el.getAttribute('data-block') ||
      (el.id && !el.id.startsWith('uw') && !el.id.startsWith('comp-') ? el.id.replace(/^block-/, '') : null);

    const buildRelXPath = (node) => {
      if (!node || node === rootEl) return '.';
      let idx = 1;
      let sib = node.previousElementSibling;
      while (sib) {
        if (sib.tagName === node.tagName) idx++;
        sib = sib.previousElementSibling;
      }
      const p = node.parentElement ? buildRelXPath(node.parentElement) : '.';
      return `${p}/${node.tagName.toLowerCase()}[${idx}]`;
    };

    const relXPath = buildRelXPath(el);
    let hash = 0;
    const keySource = `${relXPath}|${el.tagName}`;
    for (let i = 0; i < keySource.length; i++) {
      hash = ((hash << 5) - hash) + keySource.charCodeAt(i);
      hash |= 0;
    }
    const blockId = explicitId || `uco_${el.tagName.toLowerCase()}_${Math.abs(hash).toString(36)}`;
    const tagName = el.tagName.toLowerCase();
    const preview = tagName === 'img'
      ? (el.getAttribute('alt') || el.getAttribute('src') || 'Image')
      : (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160);

    return { blockId, relXPath, tagName, preview };
  }

  static async _openInlineFor(targetEl, state) {
    const pageId = state.getPageId();
    const loc = this.getLocator(targetEl, state.rootEl);
    targetEl.setAttribute('data-uco-id', loc.blockId);
    const enclosing = targetEl.closest('[data-block-id]');
    const enclosingBlockId = enclosing ? enclosing.getAttribute('data-block-id') : null;

    if (typeof DocumentReader !== 'undefined' && typeof DocumentReader.toggleInlineCommentSlot === 'function') {
      await DocumentReader.toggleInlineCommentSlot(targetEl, {
        dossierId: state.dossierId,
        pageId,
        blockId: loc.blockId,
        enclosingBlockId,
        xpath: loc.relXPath,
        tagName: loc.tagName,
        blockPreview: loc.preview,
        forceOpen: true,
        startComposing: true
      });
    }
  }

  static _findTargetInRoot(rootEl, thread) {
    if (!rootEl || !thread) return null;
    let target = rootEl.querySelector(`[data-uco-id="${thread.blockId}"]`) ||
                 rootEl.querySelector(`[data-block-id="${thread.blockId}"], [data-block="${thread.blockId}"]`);
    if (target) return target;

    if (thread.xpath) {
      try {
        const ctx = thread.xpath.startsWith('./') ? rootEl : document;
        const res = document.evaluate(thread.xpath, ctx, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
        if (res.singleNodeValue instanceof Element) return res.singleNodeValue;
      } catch (e) {}
    }
    return null;
  }

  static async syncForContainer(rootEl, options = {}) {
    if (!rootEl || typeof MockServerAPI === 'undefined') return;
    const dossierId = options.dossierId || 'Document';
    const pageId = options.pageId || 'overview';
    const showInline = typeof DocumentReader !== 'undefined' ? DocumentReader.areInlineCommentsVisible() : true;

    const allThreads = await MockServerAPI.getSharedInstance().getAllThreadsSummary(dossierId);
    const pageThreads = allThreads.filter(t => t.status !== 'resolved' && t.pageId === pageId);

    rootEl.querySelectorAll('[data-uco-count]').forEach(el => el.removeAttribute('data-uco-count'));

    for (const t of pageThreads) {
      const target = this._findTargetInRoot(rootEl, t);
      if (!target) continue;
      target.setAttribute('data-uco-id', t.blockId);
      target.setAttribute('data-uco-count', String(t.commentCount));

      const hasSlot = Boolean(
        target.querySelector(`:scope > .dr-inline-comments-slot[data-thread-id="${t.threadId}"]`) ||
        (target.nextElementSibling?.classList?.contains('dr-inline-comments-slot') &&
         target.nextElementSibling.getAttribute('data-thread-id') === t.threadId)
      );

      if (showInline && !hasSlot && typeof DocumentReader !== 'undefined') {
        await DocumentReader.mountInlineCommentSlot(target, {
          dossierId,
          pageId,
          blockId: t.blockId,
          threadId: t.threadId,
          xpath: t.xpath,
          tagName: t.tagName,
          blockPreview: t.blockPreview,
          status: t.status
        });
      }
    }
  }
}

globalThis.UniversalCommentsOverlay = UniversalCommentsOverlay;
if (typeof module !== 'undefined' && module.exports) module.exports = UniversalCommentsOverlay;