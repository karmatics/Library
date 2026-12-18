class DocumentReader {

  constructor(options = {}) {
    this.options = options || {};
    this.container = options.container || document.body;
    this.brandTitle = options.brandTitle || 'Document Reader';
    this.brandIcon = options.brandIcon || '📖';
    this.pages = options.pages || [];
    this.activeVariants = {};
    this.selectedBlockId = null;
    this.assistantDialog = null;

    const parsed = this._parseUrlRoute();
    const validInitial = (parsed.pageId && this.pages.some((p) => p.id === parsed.pageId)) ? parsed.pageId : (this.pages[0]?.id || 'overview');
    this.currentPageId = validInitial;

    this._setupStyles();
  }

  _setupStyles() {
      if (typeof applyCss !== 'function') return;

      const css = `
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;900&family=Lora:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400;1,500&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&display=swap');

        :root {
          --dr-bg: #faf7f2;
          --dr-surface: #ffffff;
          --dr-text: #1f242e;
          --dr-text-subtle: #475569;
          --dr-muted: #64748b;
          --dr-accent: #0284c7;
          --dr-accent-soft: rgba(2, 132, 199, 0.08);
          --dr-border: #e6dfd5;
          --dr-card-bg: #f3efe7;
          --dr-quote-bg: #f3efe7;
          --dr-quote-border: #0284c7;
          --dr-toolbar-bg: rgba(250, 247, 242, 0.94);
          --dr-toolbar-border: rgba(0, 0, 0, 0.08);

          --cad-cyan: #00f2fe;
          --cad-cyan-soft: rgba(0, 242, 254, 0.08);
          --cad-cyan-glow: rgba(0, 242, 254, 0.35);

          --dr-font-body: 'Newsreader', 'Lora', Georgia, serif;
          --dr-font-sans: 'Plus Jakarta Sans', -apple-system, system-ui, sans-serif;
          --dr-font-mono: 'JetBrains Mono', monospace;
        }

        body.theme-dark, .theme-dark {
          --dr-bg: #090d16;
          --dr-surface: #0f1624;
          --dr-text: #f1f5f9;
          --dr-text-subtle: #94a3b8;
          --dr-muted: #64748b;
          --dr-accent: #38bdf8;
          --dr-accent-soft: rgba(56, 189, 248, 0.1);
          --dr-border: #1e293b;
          --dr-card-bg: #111827;
          --dr-quote-bg: #111827;
          --dr-quote-border: #38bdf8;
          --dr-toolbar-bg: rgba(9, 13, 22, 0.95);
          --dr-toolbar-border: rgba(255, 255, 255, 0.08);
        }

        body.theme-blueprint, .theme-blueprint {
          --dr-bg: #0b192c;
          --dr-surface: #10233d;
          --dr-text: #eef6ff;
          --dr-text-subtle: #a8c7ea;
          --dr-muted: #6b93c2;
          --dr-accent: #38bdf8;
          --dr-accent-soft: rgba(56, 189, 248, 0.14);
          --dr-border: #1e3a5f;
          --dr-card-bg: #0f2038;
          --dr-quote-bg: #0f2038;
          --dr-quote-border: #00f2fe;
          --dr-toolbar-bg: rgba(11, 25, 44, 0.95);
          --dr-toolbar-border: rgba(56, 189, 248, 0.22);
        }

        body.theme-phosphor, .theme-phosphor {
          --dr-bg: #030b05;
          --dr-surface: #07140a;
          --dr-text: #d8ffe2;
          --dr-text-subtle: #7cd896;
          --dr-muted: #3d8c54;
          --dr-accent: #10b981;
          --dr-accent-soft: rgba(16, 185, 129, 0.12);
          --dr-border: #12361c;
          --dr-card-bg: #061309;
          --dr-quote-bg: #061309;
          --dr-quote-border: #10b981;
          --dr-toolbar-bg: rgba(3, 11, 5, 0.95);
          --dr-toolbar-border: rgba(16, 185, 129, 0.25);
          --cad-cyan: #34d399;
        }

        .dr-shell {
          width: 100%;
          min-height: 100vh;
          background-color: var(--dr-bg);
          color: var(--dr-text);
          font-family: var(--dr-font-body);
          padding: 84px 20px 140px;
          box-sizing: border-box;
          display: flex;
          justify-content: center;
          transition: background-color 0.2s ease, color 0.2s ease;
        }

        .dr-article-container {
          max-width: 820px;
          width: 100%;
          position: relative;
        }

        .dr-nav-bar {
          position: fixed;
          top: 0; left: 0; width: 100%; min-height: 58px; height: auto;
          background: var(--dr-toolbar-bg);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border-bottom: 1px solid var(--dr-toolbar-border);
          display: flex; align-items: center; justify-content: space-between;
          flex-wrap: wrap;
          padding: 8px 16px; box-sizing: border-box; z-index: 1000; gap: 10px;
        }

        .dr-brand {
          font-family: var(--dr-font-sans);
          font-size: 0.88rem; font-weight: 800;
          letter-spacing: 0.06em; text-transform: uppercase;
          color: var(--cad-cyan);
          display: flex; align-items: center; gap: 8px;
          flex-shrink: 0; user-select: none; cursor: pointer;
          text-shadow: 0 0 12px rgba(0, 242, 254, 0.4);
        }

        .dr-tab-btn {
          background: transparent; border: none;
          color: var(--dr-text-subtle);
          font-family: var(--dr-font-sans);
          font-size: 0.78rem; font-weight: 600;
          padding: 5px 12px; border-radius: 16px;
          cursor: pointer; white-space: nowrap; transition: all 0.15s ease;
        }
        .dr-tab-btn:hover { color: var(--dr-text); background: rgba(255, 255, 255, 0.06); }
        .dr-tab-btn.active {
          background: linear-gradient(135deg, #0284c7 0%, #00f2fe 100%);
          color: #070a13; font-weight: 800;
          box-shadow: 0 2px 10px rgba(0, 242, 254, 0.4);
        }

        .dr-nav-btn {
          background: rgba(255, 255, 255, 0.04); color: var(--dr-text);
          border: 1px solid var(--dr-border);
          padding: 5px 12px; border-radius: 16px;
          font-family: var(--dr-font-sans); font-size: 0.78rem; font-weight: 700;
          cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
          transition: all 0.15s ease;
        }
        .dr-nav-btn:hover {
          border-color: var(--cad-cyan); color: #fff;
          box-shadow: 0 0 10px rgba(0, 242, 254, 0.25);
        }
        .dr-nav-btn.primary {
          background: linear-gradient(135deg, #0284c7 0%, #00f2fe 100%);
          color: #070a13; border: none; font-weight: 800;
        }

        .dr-progress-track {
          position: fixed; top: 58px; left: 0; width: 100%; height: 3px;
          background: transparent; z-index: 999; pointer-events: none;
        }
        .dr-progress-bar {
          height: 100%; width: 0%;
          background: linear-gradient(90deg, #38bdf8, #00f2fe, #c084fc);
          box-shadow: 0 0 10px rgba(0, 242, 254, 0.6);
          transition: width 0.08s ease-out;
        }

        .dr-article-header {
          margin-bottom: 44px; padding-bottom: 24px;
          border-bottom: 1.5px solid var(--dr-border);
        }
        .dr-kicker {
          font-family: 'Cinzel', serif;
          font-size: 0.82rem; font-weight: 900;
          letter-spacing: 0.16em; text-transform: uppercase;
          color: var(--cad-cyan); margin-bottom: 12px;
          text-shadow: 0 0 10px rgba(0, 242, 254, 0.3);
        }
        .dr-title {
          font-family: var(--dr-font-sans);
          font-size: 2.45rem; font-weight: 800; line-height: 1.18;
          letter-spacing: -0.03em; margin: 0 0 14px 0; color: var(--dr-text);
        }
        .dr-subtitle {
          font-size: 1.2rem; font-style: italic; color: var(--dr-text-subtle);
          line-height: 1.5; margin: 0; font-family: var(--dr-font-body);
        }

        .dr-section-divider {
          margin: 48px 0 24px 0; padding-top: 28px;
          border-top: 1px solid var(--dr-border);
        }
        .dr-section-part {
          font-family: var(--dr-font-sans); font-size: 0.74rem; font-weight: 800;
          text-transform: uppercase; letter-spacing: 0.14em;
          color: var(--cad-cyan); margin-bottom: 6px;
        }
        .dr-section-title {
          font-family: var(--dr-font-sans); font-size: 1.6rem; font-weight: 800;
          letter-spacing: -0.025em; color: var(--dr-text); margin: 0 0 20px 0;
        }

        .dr-block-wrapper {
          position: relative; margin: 18px 0; padding: 6px 12px;
          border-radius: 8px; transition: all 0.18s ease; cursor: pointer;
        }
        .dr-block-wrapper:hover {
          background: var(--cad-cyan-soft);
        }
        .dr-block-wrapper.block-selected {
          background: var(--cad-cyan-soft);
          box-shadow: inset 3.5px 0 0 var(--cad-cyan), 0 0 20px rgba(0, 242, 254, 0.15);
        }
        .dr-component-mount-wrap {
          padding: 4px;
          cursor: default;
        }
        .dr-component-mount-wrap:hover {
          background: transparent;
        }

        .dr-block-p-wrap {
          margin: 14px 0;
        }
        .dr-block-p-wrap:first-child { margin-top: 0; }
        .dr-block-p-wrap:last-child { margin-bottom: 0; }

        .dr-block-p {
          font-size: 1.2rem; line-height: 1.8; margin: 0 0 14px 0; color: var(--dr-text);
        }
        .dr-block-p:last-child { margin-bottom: 0; }

        .dr-content-list {
          margin: 10px 0 14px 22px;
          padding: 0;
        }
        .dr-content-list-item {
          font-size: 1.15rem;
          line-height: 1.7;
          margin: 6px 0;
          color: var(--dr-text);
        }
        .dr-sidebar-body .dr-content-list-item {
          font-size: 1.02rem;
          line-height: 1.6;
          color: var(--dr-text-subtle);
        }

        .dr-inline-code {
          background: rgba(0, 242, 254, 0.12);
          color: var(--cad-cyan);
          border: 1px solid rgba(0, 242, 254, 0.25);
          border-radius: 4px;
          padding: 1px 6px;
          font-family: var(--dr-font-mono);
          font-size: 0.9em;
        }
        .dr-inline-strong {
          font-weight: 700;
          color: var(--dr-text);
        }
        .dr-inline-em {
          font-style: italic;
        }

        .dr-block-quote {
          margin: 26px 0; padding: 16px 22px;
          border-left: 3.5px solid var(--dr-quote-border);
          font-style: italic; font-size: 1.28rem; line-height: 1.55;
          color: var(--dr-text); background: var(--dr-quote-bg);
          border-radius: 0 10px 10px 0;
        }

        .dr-block-sidebar {
          margin: 26px 0; padding: 18px 22px;
          background: var(--dr-card-bg);
          border-left: 4px solid var(--cad-cyan);
          border-top: 1px solid var(--dr-border);
          border-right: 1px solid var(--dr-border);
          border-bottom: 1px solid var(--dr-border);
          border-radius: 0 12px 12px 0;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
        }
        .dr-sidebar-kicker {
          font-family: var(--dr-font-sans); font-size: 0.74rem; font-weight: 800;
          letter-spacing: 0.14em; text-transform: uppercase;
          color: var(--cad-cyan); margin-bottom: 6px;
        }
        .dr-sidebar-title {
          font-family: var(--dr-font-sans); font-size: 1.15rem; font-weight: 700;
          color: var(--dr-text); margin-bottom: 8px;
        }
        .dr-sidebar-body {
          font-size: 1.05rem; line-height: 1.65; color: var(--dr-text-subtle);
        }

        .dr-hover-action-pill {
          position: absolute;
          top: -12px;
          right: 12px;
          display: flex;
          align-items: center;
          gap: 4px;
          background: rgba(15, 23, 42, 0.94);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border: 1px solid rgba(0, 242, 254, 0.35);
          border-radius: 20px;
          padding: 2px 8px;
          box-shadow: 0 4px 18px rgba(0, 0, 0, 0.6), 0 0 12px rgba(0, 242, 254, 0.2);
          opacity: 0;
          pointer-events: none;
          transform: translateY(4px);
          transition: opacity 0.15s ease, transform 0.15s ease;
          z-index: 50;
        }
        .dr-block-wrapper:hover .dr-hover-action-pill,
        .dr-block-wrapper.block-selected .dr-hover-action-pill,
        .dr-block-wrapper.has-attached-notes .dr-hover-action-pill {
          opacity: 1;
          pointer-events: auto;
          transform: translateY(0);
        }
        .dr-pill-btn {
          background: transparent; border: none;
          color: var(--dr-text-subtle); cursor: pointer;
          font-family: var(--dr-font-sans); font-size: 0.7rem; font-weight: 700;
          padding: 3px 6px; border-radius: 12px; display: inline-flex;
          align-items: center; gap: 4px; transition: all 0.12s ease;
        }
        .dr-pill-btn:hover {
          color: #fff; background: rgba(0, 242, 254, 0.2);
        }
        .dr-pill-btn.has-notes {
          color: var(--cad-cyan); font-weight: 800;
        }

        .dr-notes-navigator-dock {
          position: fixed;
          bottom: 20px;
          left: 50%;
          transform: translateX(-50%);
          z-index: 9990;
          background: rgba(9, 13, 22, 0.96);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border: 1.5px solid #00f2fe;
          border-radius: 30px;
          padding: 6px 14px;
          box-shadow: 0 14px 45px rgba(0, 0, 0, 0.85), 0 0 24px rgba(0, 242, 254, 0.35);
          display: flex;
          align-items: center;
          gap: 8px;
          max-width: calc(100vw - 24px);
          overflow-x: auto;
          font-family: var(--dr-font-sans);
          font-size: 11.5px;
          color: #f8fafc;
        }

        @media (max-width: 720px) {
          .dr-brand span:last-child { display: none; }
          .dr-nav-bar { padding: 8px 10px; gap: 6px; }
          .dr-shell { padding: 92px 12px 130px; }
          .dr-title { font-size: 1.75rem; }
        }
      `;

      applyCss(css, 'DocumentReaderStyles');
    }

  async init() {
          const isEmbedded = Boolean(this.options.embedded);
          if (!isEmbedded) {
            this.container.innerHTML = '';
          }
          globalThis._activeDocumentReader = this;

          if (!isEmbedded) {
            document.documentElement.style.overflowY = 'auto';
            document.body.style.overflowY = 'auto';
            document.documentElement.style.height = 'auto';
            document.body.style.height = 'auto';

            if (this.container && this.container.style) {
              this.container.style.overflow = 'visible';
              this.container.style.height = 'auto';
              this.container.style.minHeight = '100vh';
            }
          }

          if (typeof LunoLoader !== 'undefined') {
            if (typeof LunoLoader.ensureCommentsLoaded === 'function') {
              try { await LunoLoader.ensureCommentsLoaded(); } catch (e) {}
            }
            if (typeof LunoLoader.ensurePartialEngineLoaded === 'function') {
              try { await LunoLoader.ensurePartialEngineLoaded(); } catch (e) {}
            }
          }

          const savedTheme = localStorage.getItem('dr_theme') || 'dark';
          if (!isEmbedded) {
            document.body.classList.remove('theme-dark', 'theme-blueprint', 'theme-phosphor');
            if (savedTheme === 'blueprint') document.body.classList.add('theme-blueprint');
            else if (savedTheme === 'phosphor') document.body.classList.add('theme-phosphor');
            else document.body.classList.add('theme-dark');
          }

          this._renderChrome();
          this.toggleTheme(savedTheme);
          this.renderCurrentDocument();

          if (typeof UniversalCommentsOverlay !== 'undefined' && this.articleContainer) {
            UniversalCommentsOverlay.attach(this.articleContainer, {
              dossierId: this.options.dossierId || this.brandTitle,
              getPageId: () => this.currentPageId
            });
          }

          if (typeof MockServerAPI !== 'undefined' && typeof MockServerAPI.subscribe === 'function') {
            this._unsubComments = MockServerAPI.subscribe(() => {
              this._syncCommentsUiState();
            });
          }

          if (typeof PartialDocumentEngine !== 'undefined' && typeof PartialDocumentEngine.subscribe === 'function') {
            this._unsubPartial = PartialDocumentEngine.subscribe(() => {
              this._syncPartialPills();
            });
          }

          const ItemNotes = this.itemNotes;
          if (ItemNotes && typeof ItemNotes.subscribe === 'function') {
            this._unsubNotes = ItemNotes.subscribe(() => {
              this._updateBlockNoteBadges();
            });
          }

          if (!isEmbedded) {
            this._routeHandler = () => this._handleUrlRouting();
            window.addEventListener('hashchange', this._routeHandler, { passive: true });
            window.addEventListener('popstate', this._routeHandler, { passive: true });
          }

          this._keyboardTourHandler = (e) => {
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
            if (e.key === 'Escape') {
              const menu = document.getElementById('dr-header-overflow-menu');
              if (menu) menu.remove();
            }
          };
          window.addEventListener('keydown', this._keyboardTourHandler);

          if (!isEmbedded) {
            const parsed = this._parseUrlRoute();
            if (parsed.anchorId) {
              setTimeout(() => this.highlightTarget(parsed.anchorId), 300);
            }
          }
        }

  _renderChrome() {
        const isEmbedded = Boolean(this.options.embedded);
        this.navPageButtons = {};
        const resolveActiveSidePanel = () => {
          return this.options.sidePanel || globalThis._portalInstance?.sidePanel || globalThis._economicsInstance?.sidePanel || globalThis._quoraToysAppInstance?.sidePanel ||
            globalThis._cadPlanInstance?.sidePanel || globalThis._homeSetupInstance?.sidePanel || globalThis._opusInstance?.sidePanel ||
            this.navSidePanel || null;
        };

        const leftNavChildren = [];
        const spaCtx = globalThis._lunoSpaHostContext || null;
        if (spaCtx && typeof spaCtx.onNavigateHome === 'function') {
          leftNavChildren.push(makeElement('button', {
            className: 'dr-nav-btn primary',
            id: 'dr-btn-spa-portal-home',
            style: { padding: '5px 12px', fontSize: '0.78rem', borderRadius: '20px' },
            onclick: () => spaCtx.onNavigateHome()
          }, '← Portal'));
        }

        const sidePanelBtn = makeElement('button', {
          className: 'dr-nav-btn', id: 'dr-btn-sidepanel-toggle', title: 'Toggle Navigation & Chapter Outline Sidebar',
          style: { padding: '5px 12px', fontSize: '0.78rem', fontWeight: '800', color: '#00f2fe', borderColor: 'rgba(0, 242, 254, 0.45)', background: 'rgba(0, 242, 254, 0.08)', borderRadius: '20px' },
          onclick: () => {
            const sp = resolveActiveSidePanel();
            if (sp && typeof sp.toggle === 'function') sp.toggle(!sp.isOpen);
            else this.toggleNavigationSidePanel();
          }
        }, '☰ Chapters');
        leftNavChildren.push(sidePanelBtn);

        leftNavChildren.push(makeElement('div', { className: 'dr-brand', onclick: () => this.switchPage(this.pages[0]?.id, !isEmbedded) }, [
          makeElement('span', { style: { fontSize: '1.1rem' } }, this.brandIcon),
          makeElement('span', { style: { letterSpacing: '0.04em' } }, this.brandTitle)
        ]));

        this.activeChapterBreadcrumb = makeElement('div', {
          id: 'dr-active-chapter-breadcrumb',
          style: { fontFamily: 'var(--dr-font-sans)', fontSize: '0.82rem', fontWeight: '700', color: 'var(--dr-text-subtle)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, padding: '0 8px', userSelect: 'none' }
        }, this.pages.find(p => p.id === this.currentPageId)?.title || this.brandTitle);

        const rightControls = [];
        const dossierId = this.options.dossierId || this.brandTitle;

        if (spaCtx && typeof spaCtx.onOpenComposed === 'function') {
          this.composedNavBtn = makeElement('button', {
            className: 'dr-nav-btn', id: 'dr-btn-view-composed',
            style: { padding: '5px 10px', fontSize: '0.76rem', fontWeight: '800', color: '#34d399', borderColor: 'rgba(52, 211, 153, 0.45)', background: 'rgba(16, 185, 129, 0.1)', borderRadius: '16px' },
            onclick: () => spaCtx.onOpenComposed()
          }, '🧩 Composed Page');
          rightControls.push(this.composedNavBtn);
        }

        this.directivesNavBtn = makeElement('button', {
          className: 'dr-nav-btn', id: 'dr-btn-comments-hub', title: 'Open Central Comments Hub (view, filter & combine comments)',
          style: { padding: '5px 11px', fontSize: '0.76rem', fontWeight: '800', color: '#d2a8ff', borderColor: 'rgba(130, 87, 229, 0.55)', background: 'rgba(130, 87, 229, 0.14)', borderRadius: '16px' },
          onclick: () => DocumentReader.openCommentsHub({ dossierId, reader: this })
        }, '💬 Comments Hub');
        rightControls.push(this.directivesNavBtn);

        const visibleNow = DocumentReader.areInlineCommentsVisible();
        this.toggleCommentsBtn = makeElement('button', {
          className: 'dr-nav-btn', id: 'dr-btn-toggle-inline-comments', title: 'Show or Hide all inline comments in this document',
          style: {
            padding: '5px 10px', fontSize: '0.76rem', fontWeight: '800', borderRadius: '16px',
            color: visibleNow ? '#10b981' : '#94a3b8',
            borderColor: visibleNow ? 'rgba(16, 185, 129, 0.45)' : 'var(--dr-border)',
            background: visibleNow ? 'rgba(16, 185, 129, 0.1)' : 'rgba(255,255,255,0.03)'
          },
          onclick: () => {
            const next = !DocumentReader.areInlineCommentsVisible();
            DocumentReader.setInlineCommentsVisible(next);
            this.toggleCommentsBtn.textContent = next ? '👁️ Comments: On' : '🙈 Comments: Off';
            this.toggleCommentsBtn.style.color = next ? '#10b981' : '#94a3b8';
            this.toggleCommentsBtn.style.borderColor = next ? 'rgba(16, 185, 129, 0.45)' : 'var(--dr-border)';
            this._syncInlineCommentsForPage();
          }
        }, visibleNow ? '👁️ Comments: On' : '🙈 Comments: Off');
        rightControls.push(this.toggleCommentsBtn);

        if (this.documentEditor && typeof this.documentEditor.openRevisionManager === 'function') {
          rightControls.push(makeElement('button', {
            className: 'dr-nav-btn', id: 'dr-btn-revisions-manager', title: 'View & Compile In-Situ Text Revisions',
            style: { padding: '5px 10px', fontSize: '0.76rem', fontWeight: '700', color: '#f59e0b', borderColor: 'rgba(245, 158, 11, 0.45)', background: 'rgba(245, 158, 11, 0.08)', borderRadius: '16px' },
            onclick: () => this.documentEditor.openRevisionManager(() => this.renderCurrentDocument(), dossierId)
          }, '✏️ Revisions'));
        }

        if (typeof CadPlanAardvark !== 'undefined') {
          rightControls.push(makeElement('button', {
            className: 'dr-nav-btn', id: 'dr-btn-aardvark-toggle', title: 'Toggle Aardvark In-Situ Comment Picker',
            style: { padding: '5px 10px', fontSize: '0.76rem', fontWeight: '700', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.45)', background: 'rgba(16, 185, 129, 0.08)', borderRadius: '16px' },
            onclick: (e) => {
              const aard = this.aardvark || globalThis._portalInstance?.aardvark || globalThis._quoraToysAppInstance?.aardvark || globalThis._cadPlanInstance?.aardvark ||
                globalThis._economicsInstance?.aardvark || globalThis._homeSetupInstance?.aardvark || globalThis._opusInstance?.aardvark ||
                (this._ownAardvark ||= (() => { const a = new CadPlanAardvark({ container: this.container, dossierId, documentReader: this }); a.init(); return a; })());
              aard.toggle();
              e.currentTarget.style.background = aard.isActive ? '#065f46' : 'rgba(16, 185, 129, 0.08)';
            }
          }, '🔍 Inspect'));
        }

        rightControls.push(makeElement('button', {
          className: 'dr-nav-btn', id: 'dr-btn-export-markdown', title: 'Extract Complete Document as Markdown',
          style: { padding: '5px 11px', fontSize: '0.76rem', fontWeight: '800', color: '#00f2fe', borderColor: 'rgba(0, 242, 254, 0.45)', background: 'rgba(0, 242, 254, 0.08)', borderRadius: '16px' },
          onclick: () => this.showExportDialog()
        }, '📤 Export MD'));

        rightControls.push(makeElement('button', {
          className: 'dr-nav-btn', title: 'Toggle Dark/Light Theme',
          style: { padding: '5px 10px', fontSize: '0.8rem', borderRadius: '16px' },
          onclick: () => this.toggleTheme()
        }, '🌓'));

        this.navBar = makeElement('nav', {
          className: 'dr-nav-bar',
          style: isEmbedded ? { position: 'sticky', top: '0', left: '0', width: '100%', zIndex: '45', borderRadius: '8px 8px 0 0' } : null
        }, [
          makeElement('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } }, leftNavChildren),
          this.activeChapterBreadcrumb,
          makeElement('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } }, rightControls)
        ]);

        this.progressTrack = makeElement('div', {
          className: 'dr-progress-track',
          style: isEmbedded ? { position: 'relative', top: '0', left: '0', width: '100%' } : null
        });
        this.progressBar = makeElement('div', { className: 'dr-progress-bar' });
        this.progressTrack.appendChild(this.progressBar);

        if (isEmbedded) {
          this.container.appendChild(this.navBar);
          this.container.appendChild(this.progressTrack);
        } else {
          document.body.appendChild(this.navBar);
          document.body.appendChild(this.progressTrack);
        }

        if (typeof SensitiveContextGate !== 'undefined') SensitiveContextGate.syncToolbarButton(this);

        this._scrollHandler = () => {
          const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
          if (maxScroll > 0) this.progressBar.style.width = `${Math.min(100, Math.max(0, (window.scrollY / maxScroll) * 100))}%`;
        };
        window.addEventListener('scroll', this._scrollHandler, { passive: true });

        this.shell = makeElement('div', {
          className: 'dr-shell',
          style: {
            width: '100%',
            minHeight: isEmbedded ? '65vh' : '100vh',
            boxSizing: 'border-box',
            display: 'flex',
            justifyContent: 'center',
            padding: isEmbedded ? '18px 16px 80px' : '76px 20px 140px',
            transition: 'margin-left 0.25s cubic-bezier(0.2, 0.0, 0.2, 1), width 0.25s cubic-bezier(0.2, 0.0, 0.2, 1)'
          }
        });
        this.articleContainer = makeElement('div', { className: 'dr-article-container', style: { width: '100%', maxWidth: '820px', position: 'relative' } });
        this.shell.appendChild(this.articleContainer);
        this.container.appendChild(this.shell);

        this._safeAreaSync = (e) => {
          const left = (window.innerWidth < 860) ? 0 : (e.detail?.left || 0);
          if (isEmbedded) {
            if (this.container) {
              this.container.style.marginLeft = `${left}px`;
              this.container.style.width = left > 0 ? `calc(100% - ${left}px)` : '100%';
            }
            if (this.navBar) { this.navBar.style.left = '0'; this.navBar.style.width = '100%'; }
            if (this.progressTrack) { this.progressTrack.style.left = '0'; this.progressTrack.style.width = '100%'; }
            if (this.shell) { this.shell.style.marginLeft = '0'; this.shell.style.width = '100%'; }
            return;
          }
          if (this.navBar) { this.navBar.style.left = `${left}px`; this.navBar.style.width = left > 0 ? `calc(100% - ${left}px)` : '100%'; }
          if (this.progressTrack) { this.progressTrack.style.left = `${left}px`; this.progressTrack.style.width = left > 0 ? `calc(100% - ${left}px)` : '100%'; }
          if (this.shell) {
            const rem = Math.max(0, left - parseFloat(this.container?.style?.marginLeft || '0'));
            this.shell.style.marginLeft = `${rem}px`;
            this.shell.style.width = rem > 0 ? `calc(100% - ${rem}px)` : '100%';
          }
        };
        window.addEventListener('layout-safe-area-change', this._safeAreaSync);
        const initLeft = (window.innerWidth >= 860 && typeof SidePanel !== 'undefined' && SidePanel.getInstances()?.left?.isOpen) ? (SidePanel.getInstances().left.width || 280) : 0;
        if (initLeft > 0) this._safeAreaSync({ detail: { left: initLeft } });
      }
  getCurrentDoc() {
    const pageCfg = this.pages.find((p) => p.id === this.currentPageId) || this.pages[0];
    return pageCfg?.docClass ? pageCfg.docClass() : null;
  }

  renderCurrentDocument() {
      if (typeof CadStudioDemoComponent !== 'undefined' && CadStudioDemoComponent._instances) {
        this.articleContainer.querySelectorAll('[id^="accucad-mount-"], [id^="comp-mount-"]').forEach(el => {
          if (el._accuCadId) CadStudioDemoComponent.unregisterInstance(el._accuCadId);
        });
      }

      this.articleContainer.innerHTML = '';
      const doc = this.getCurrentDoc();
      if (!doc) {
        this.articleContainer.innerHTML = '<div style="padding:2rem;text-align:center;">No document content found.</div>';
        return;
      }

      const meta = doc.getMeta ? doc.getMeta() : { kicker: 'Dossier', title: 'Document', subtitle: '' };
      const manifest = doc.manifest ? doc.manifest() : [];

      const header = makeElement('header', { className: 'dr-article-header' }, [
        meta.kicker ? makeElement('div', { className: 'dr-kicker' }, meta.kicker) : null,
        makeElement('h1', { className: 'dr-title' }, meta.title),
        meta.subtitle ? makeElement('p', { className: 'dr-subtitle' }, meta.subtitle) : null
      ]);
      this.articleContainer.appendChild(header);

      const summaryCard = this._renderChapterSummaryCard();
      if (summaryCard) this.articleContainer.appendChild(summaryCard);

      if (meta.sensitive && typeof SensitiveContextGate !== 'undefined' && !SensitiveContextGate.isUnlocked()) {
        this.articleContainer.appendChild(
          SensitiveContextGate.renderLockedBlock({
            id: `page_${this.currentPageId}`,
            sensitiveLabel: meta.sensitiveLabel || meta.title,
            sensitiveSummary: meta.sensitiveSummary
          }, () => this.renderCurrentDocument())
        );
        if (typeof SensitiveContextGate !== 'undefined') SensitiveContextGate.syncToolbarButton(this);
        this._updateBlockNoteBadges();
        this._setupScrollSpy();
        return;
      }

      manifest.forEach((sec) => {
        const secWrap = makeElement('section', {
          className: 'dr-section-divider',
          id: sec.section ? `sec-${sec.section}` : null,
          'data-section': sec.section || null
        });
        if (sec.partLabel) secWrap.appendChild(makeElement('div', { className: 'dr-section-part' }, sec.partLabel));
        if (sec.title) secWrap.appendChild(makeElement('h2', { className: 'dr-section-title' }, sec.title));

        if (sec.sensitive && typeof SensitiveContextGate !== 'undefined' && !SensitiveContextGate.isUnlocked()) {
          secWrap.appendChild(
            SensitiveContextGate.renderLockedBlock({
              id: `sec_${sec.section || 'sensitive'}`,
              sensitiveLabel: sec.sensitiveLabel || sec.title,
              sensitiveSummary: sec.sensitiveSummary
            }, () => this.renderCurrentDocument())
          );
        } else {
          (sec.blocks || []).forEach((b) => secWrap.appendChild(this._renderBlock(b, doc)));
        }
        this.articleContainer.appendChild(secWrap);
      });

      if (typeof SensitiveContextGate !== 'undefined') {
        SensitiveContextGate.syncToolbarButton(this);
      }
      this._updateBlockNoteBadges();
      this._setupScrollSpy();
    }

  _renderBlock(blockDef, doc) {
      const blockId = blockDef.id;
      if (blockDef.sensitive && typeof SensitiveContextGate !== 'undefined' && !SensitiveContextGate.isUnlocked()) {
        return SensitiveContextGate.renderLockedBlock(blockDef, () => this.renderCurrentDocument());
      }

      const dossierId = this.options.dossierId || this.brandTitle;
      let overrideText = null;
      const DocEditor = this.documentEditor;
      if (DocEditor) {
        const ov = DocEditor.getOverride(this.currentPageId, blockId, dossierId);
        if (ov) overrideText = ov.text;
      }

      if (blockDef.type === 'component') {
        const mountId = `comp-mount-${blockId}-${Math.random().toString(36).substr(2, 6)}`;
        const wrapper = makeElement('div', {
          className: `dr-block-wrapper dr-component-mount-wrap ${this.selectedBlockId === blockId ? 'block-selected' : ''}`,
          id: `block-${blockId}`, 'data-block-id': blockId, 'data-block': blockId, 'data-component': blockDef.component,
          style: { margin: '28px 0', width: '100%', position: 'relative' },
          onclick: () => this.selectBlock(blockId, false)
        });
        wrapper.appendChild(makeElement('div', { id: mountId, style: { width: '100%', position: 'relative' } }));
        wrapper.appendChild(this._buildBlockHoverPill(blockId, wrapper, doc, false, null));

        const compClass = globalThis[blockDef.component];
        if (compClass) {
          setTimeout(() => {
            const el = document.getElementById(mountId);
            if (el) {
              if (typeof compClass.render === 'function') compClass.render(el, blockDef.options || {});
              else if (typeof compClass.renderInteractiveWidget === 'function') compClass.renderInteractiveWidget(el);
            }
          }, 0);
        }
        return wrapper;
      }

      let rawItems = [];
      if (overrideText) {
        rawItems = Array.isArray(overrideText) ? overrideText : [overrideText];
      } else {
        const htmlContent = this.resolveHtmlBlockContent(this.currentPageId, blockId);
        if (htmlContent) rawItems = [htmlContent];
        else if (typeof doc[blockId] === 'function') {
          const val = doc[blockId]();
          rawItems = Array.isArray(val) ? val : [val];
        } else rawItems = ['[Content missing]'];
      }

      const wrapper = makeElement('div', {
        className: `dr-block-wrapper ${this.selectedBlockId === blockId ? 'block-selected' : ''}`,
        id: `block-${blockId}`, 'data-block-id': blockId, 'data-block': blockId,
        onclick: () => this.selectBlock(blockId, false),
        ondblclick: (e) => {
          e.stopPropagation();
          if (DocEditor) DocEditor.openBlockEditor(this.currentPageId, blockId, doc, () => this.renderCurrentDocument(), this);
        }
      });

      if (overrideText) {
        wrapper.appendChild(makeElement('div', {
          style: { display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.35)', borderRadius: '12px', padding: '2px 8px', marginBottom: '8px', cursor: 'pointer' },
          onclick: (e) => { e.stopPropagation(); if (DocEditor) DocEditor.openBlockEditor(this.currentPageId, blockId, doc, () => this.renderCurrentDocument(), this); }
        }, [
          makeElement('span', { style: { fontSize: '10px', color: '#f59e0b', fontWeight: 'bold', fontFamily: 'var(--dr-font-mono)' } }, '⚡ Active In-Situ Revision'),
          makeElement('span', { style: { fontSize: '9.5px', color: '#cbd5e1' } }, '• Double-click to edit')
        ]));
      }

      const contentHost = blockDef.semiSensitive
        ? makeElement('details', {
            className: 'dr-semi-sensitive-details',
            style: {
              background: 'rgba(15, 23, 42, 0.55)',
              border: '1px solid var(--dr-border)',
              borderLeft: '3px solid #64748b',
              borderRadius: '8px',
              padding: '10px 14px',
              fontFamily: 'var(--dr-font-sans, system-ui)'
            },
            onclick: (e) => e.stopPropagation()
          }, [
            makeElement('summary', {
              style: { cursor: 'pointer', fontSize: '0.84rem', fontWeight: '700', color: '#94a3b8', outline: 'none' }
            }, `▸ ${blockDef.semiSensitiveLabel || 'Additional Context & Conversation Background (Optional Expand • Included in AI Q&A)'}`)
          ])
        : wrapper;

      if (blockDef.type === 'image') contentHost.appendChild(this._renderImageBlock(blockDef, rawItems));
      else if (blockDef.type === 'image-group') contentHost.appendChild(this._renderImageGroupBlock(blockDef));
      else if (blockDef.type === 'youtube' || blockDef.type === 'video') contentHost.appendChild(this._renderYouTubeBlock(blockDef));
      else if (blockDef.type === 'link-card' || blockDef.type === 'bookmark') contentHost.appendChild(this._renderLinkCardBlock(blockDef));
      else if (blockDef.type === 'sidebar') {
        const aside = makeElement('aside', { className: 'dr-block-sidebar' });
        if (blockDef.kicker) aside.appendChild(makeElement('div', { className: 'dr-sidebar-kicker' }, blockDef.kicker));
        if (blockDef.title) aside.appendChild(makeElement('div', { className: 'dr-sidebar-title' }, blockDef.title));
        const body = makeElement('div', { className: 'dr-sidebar-body' });
        rawItems.forEach(item => body.appendChild(this._renderFormattedBlockText(item)));
        aside.appendChild(body);
        contentHost.appendChild(aside);
      } else if (blockDef.type === 'quote') {
        const bq = makeElement('blockquote', { className: 'dr-block-quote' });
        rawItems.forEach(item => bq.appendChild(this._renderFormattedBlockText(item)));
        contentHost.appendChild(bq);
      } else {
        rawItems.forEach(item => {
          const pEl = makeElement('div', { className: 'dr-block-p-wrap' });
          pEl.appendChild(this._renderFormattedBlockText(item, true));
          contentHost.appendChild(pEl);
        });
      }

      if (blockDef.semiSensitive) wrapper.appendChild(contentHost);
      wrapper.appendChild(this._buildBlockHoverPill(blockId, wrapper, doc, true, overrideText));
      return wrapper;
    }
  _formatText(text) {
    if (!text) return document.createTextNode('');
    const str = String(text);
    if (!str.includes('*') && !str.includes('_')) return document.createTextNode(str);

    const frag = document.createDocumentFragment();
    const parts = str.split(/(\*\*.*?\*\*|\*.*?\*)/g);
    for (const part of parts) {
      if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        frag.appendChild(strong);
      } else if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
        const em = document.createElement('em');
        em.textContent = part.slice(1, -1);
        frag.appendChild(em);
      } else if (part) {
        frag.appendChild(document.createTextNode(part));
      }
    }
    return frag;
  }

  selectBlock(blockId, openDialog = false) {
    this.selectedBlockId = blockId;
    document.querySelectorAll('.dr-block-wrapper').forEach((el) => el.classList.remove('block-selected'));
    const el = document.getElementById(`block-${blockId}`);
    if (el) el.classList.add('block-selected');

    if (openDialog) {
      this.setupAssistantDialog(blockId);
    }
  }

  setupAssistantDialog(blockId) {
    if (this.assistantDialog && this.assistantDialog.element?.isConnected) {
      this.assistantDialog.bringToFront();
      this.updateAssistant(blockId);
      return;
    }

    this.assistantContent = makeElement('div', { style: { padding: '4px' } });

    if (typeof UITools !== 'undefined' && typeof UITools.makeDialog === 'function') {
      this.assistantDialog = UITools.makeDialog({
        appendTo: document.body,
        title: 'Method Editor & AI Patch Generator',
        size: [420, 520],
        position: [Math.max(20, window.innerWidth - 460), 68],
        contentElement: this.assistantContent,
        onClose: () => {
          this.assistantDialog = null;
        }
      });
    }

    this.updateAssistant(blockId);
  }

  updateAssistant(blockId) {
    if (!this.assistantContent) return;
    this.assistantContent.innerHTML = '';
    const doc = this.getCurrentDoc();
    if (!doc) return;

    const docName = doc.name || 'ContentDoc';
    const variants = (typeof doc[blockId] === 'function') ? doc[blockId]() : [];
    const vKey = `${this.currentPageId}:${blockId}`;
    const activeIdx = this.activeVariants[vKey] || 0;

    const header = makeElement('div', {
      style: { marginBottom: '14px', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '10px' }
    }, [
      makeElement('div', { style: { fontSize: '11px', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em' } }, 'Active Method Hook'),
      makeElement('div', { style: { fontSize: '15px', fontWeight: '700', color: '#38bdf8', marginTop: '2px' } }, `${docName}.${blockId}()`),
      makeElement('div', { style: { fontSize: '11px', color: '#64748b', marginTop: '3px' } }, `Available versions: ${variants.length}`)
    ]);
    this.assistantContent.appendChild(header);

    const variantsBox = makeElement('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' } });
    variants.forEach((v, i) => {
      const isCur = (i === activeIdx);
      variantsBox.appendChild(makeElement('div', {
        style: {
          background: isCur ? 'rgba(2, 132, 199, 0.2)' : 'rgba(255,255,255,0.03)',
          border: isCur ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.08)',
          borderRadius: '6px', padding: '10px', cursor: 'pointer'
        },
        onclick: () => {
          this.activeVariants[vKey] = i;
          this.renderCurrentDocument();
          this.updateAssistant(blockId);
        }
      }, [
        makeElement('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: '4px' } }, [
          makeElement('strong', { style: { fontSize: '11px', color: isCur ? '#38bdf8' : '#94a3b8' } }, `Version ${i + 1}${isCur ? ' (Active)' : ''}`),
          makeElement('span', { style: { fontSize: '10px', color: '#64748b' } }, `${v.length} chars`)
        ]),
        makeElement('div', { style: { fontSize: '12px', color: '#cbd5e1', lineHeight: '1.4' } }, v)
      ]));
    });
    this.assistantContent.appendChild(variantsBox);

    const copyPatchPromptBtn = makeElement('button', {
      style: {
        width: '100%', padding: '10px', background: '#0284c7', color: '#fff',
        border: 'none', borderRadius: '6px', fontWeight: 'bold', fontSize: '12px',
        cursor: 'pointer', marginBottom: '10px'
      },
      onclick: () => {
        const patchCode =
`<` + `script data-file="CadPlan/js/${docName}.js" data-method="${docName}.${blockId}" data-action="patch">
static ${blockId}() {
  return [
    ${JSON.stringify(variants[activeIdx] || '')},
    "New refined paragraph or alternative version..."
  ];
}
<` + `/script>`;
        navigator.clipboard.writeText(patchCode);
        alert(`Copied surgical patch container for ${docName}.${blockId}() to clipboard!\n\nYou can ask the LLM to rewrite this method, and it will stream back a direct patch container.`);
      }
    }, '📋 Copy Surgical Patch Container Prompt');
    this.assistantContent.appendChild(copyPatchPromptBtn);
  }

  switchPage(pageId, updateUrl = true) {
      if (this.currentPageId === pageId) return;

      if (typeof CameraOrbitAnimator !== 'undefined' && typeof CameraOrbitAnimator.stop === 'function') {
        CameraOrbitAnimator.stop();
      }

      this.currentPageId = pageId;

      if (updateUrl) {
        const spaPrefix = globalThis._lunoSpaHostContext?.hashPrefix || '';
        const targetHash = spaPrefix ? `#/${spaPrefix}${pageId}` : `#${pageId}`;
        try {
          if (window.location.protocol !== 'about:' && window.history && window.history.pushState) {
            window.history.pushState(null, '', targetHash);
          } else {
            window.location.hash = targetHash;
          }
        } catch (e) {
          try { window.location.hash = targetHash; } catch (err) {}
        }
      }

      const pageObj = this.pages.find(p => p.id === pageId);
      if (this.activeChapterBreadcrumb && pageObj) {
        const parts = pageObj.title.split('.');
        const chNum = parts[0].trim();
        const chTitle = parts.slice(1).join('.').trim() || pageObj.title;
        this.activeChapterBreadcrumb.innerHTML = `<span style="color:var(--cad-cyan);font-weight:800;">${chNum}.</span> ${chTitle}`;
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });
      this.renderCurrentDocument();

      if (typeof KeyCommandHandler !== 'undefined') {
        KeyCommandHandler.setPaused(false);
      }
    }

  toggleTheme(targetTheme = null) {
        const themes = ['dark', 'blueprint', 'phosphor'];
        const cur = localStorage.getItem('dr_theme') || 'dark';
        const next = targetTheme || themes[(themes.indexOf(cur) + 1) % themes.length];

        localStorage.setItem('dr_theme', next);

        const themeHost = this.options.embedded ? (this.container || this.shell || document.body) : document.body;
        themeHost.classList.remove('theme-dark', 'theme-blueprint', 'theme-phosphor');
        if (next === 'blueprint') {
          themeHost.classList.add('theme-blueprint');
        } else if (next === 'phosphor') {
          themeHost.classList.add('theme-phosphor');
        } else {
          themeHost.classList.add('theme-dark');
        }

        const btn = (this.navBar || document).querySelector('.dr-nav-btn[title*="Theme"]');
        if (btn) {
          if (next === 'blueprint') btn.textContent = '📐 Blueprint';
          else if (next === 'phosphor') btn.textContent = '📟 Phosphor';
          else btn.textContent = '🌒 Cyber';
        }

        if (typeof CadStudioDemoComponent !== 'undefined' && CadStudioDemoComponent._instances && typeof globalThis.THREE !== 'undefined') {
          const bgHex = next === 'blueprint' ? 0x0f1c2e : (next === 'phosphor' ? 0x020a04 : 0x070a13);
          CadStudioDemoComponent._instances.forEach(inst => {
            if (inst.app?.threeDView?.scene) {
              inst.app.threeDView.scene.background = new globalThis.THREE.Color(bgHex);
            }
            if (inst.app?.baseController?.accuDraw?.updateContrast) {
              inst.app.baseController.accuDraw.updateContrast();
            }
          });
        }
      }
  copyAnchorLink(pageId, blockId, btn = null) {
    const url = `${window.location.origin}${window.location.pathname}#${pageId}/${blockId}`;
    navigator.clipboard.writeText(url).then(() => {
      if (btn) {
        const orig = btn.textContent;
        btn.textContent = '✓';
        setTimeout(() => { btn.textContent = orig; }, 2000);
      }
    }).catch(() => {
      prompt('Direct anchor URL:', url);
    });
  }

  highlightTarget(targetId, targetXPath = null, retryCount = 0) {
      if (!targetId && !targetXPath) return;

      let el = null;
      if (targetId) {
        const clean = targetId.replace(/^#/, '');
        el = document.querySelector(`[data-block="${clean}"], [data-block-id="${clean}"], #block-${clean}, #${clean}, [id*="${clean}"]`);
      }

      if (!el && targetXPath) {
        try {
          const res = document.evaluate(targetXPath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
          if (res.singleNodeValue instanceof Element) {
            el = res.singleNodeValue;
          }
        } catch (e) {}
      }

      if (el) {
        const topBarOffset = 70;
        const elementPosition = el.getBoundingClientRect().top + window.pageYOffset;
        const offsetPosition = elementPosition - topBarOffset;

        window.scrollTo({
          top: Math.max(0, offsetPosition),
          behavior: 'smooth'
        });

        el.classList.remove('dr-pulse-highlight');
        void el.offsetWidth;
        el.classList.add('dr-pulse-highlight');
      } else if (retryCount < 5) {
        setTimeout(() => this.highlightTarget(targetId, targetXPath, retryCount + 1), 160);
      }
  }

  _parseUrlRoute() {
      let pageId = null;
      let anchorId = null;
      if (window.location.hash) {
        let hashStr = window.location.hash.replace(/^#\/?/, '');
        const spaPrefix = globalThis._lunoSpaHostContext?.hashPrefix || '';
        if (spaPrefix && hashStr.startsWith(spaPrefix)) {
          hashStr = hashStr.slice(spaPrefix.length);
        }
        if (hashStr.includes('/')) {
          const parts = hashStr.split('/').filter(Boolean);
          pageId = parts[0];
          anchorId = parts[1];
        } else if (hashStr) {
          const matched = this.pages.find((p) => p.id === hashStr);
          if (matched) pageId = matched.id;
          else anchorId = hashStr;
        }
      }
      return { pageId, anchorId };
    }
  _handleUrlRouting() {
      const { pageId, anchorId } = this._parseUrlRoute();
      const targetPageId = pageId || ((!window.location.hash && !this.options.disableEmptyHashFallback) ? (this.pages[0]?.id || null) : null);
      if (targetPageId && targetPageId !== this.currentPageId) {
        this.switchPage(targetPageId, false);
      }
      if (anchorId) {
        setTimeout(() => this.highlightTarget(anchorId), 250);
      }
    }
  showExportDialog() {
      let exportScope = 'full';
      const dossierName = (this.options.dossierId || this.brandTitle || 'Document').replace(/[^a-zA-Z0-9_-]/g, '_');

      const getMarkdownContent = () => {
        if (exportScope === 'current') {
          const curPage = this.pages.find(p => p.id === this.currentPageId) || this.pages[0];
          return this.generatePageMarkdown(curPage);
        }
        return this.generateFullMarkdown();
      };

      let currentText = getMarkdownContent();

      const dialogWrap = makeElement('div', {
        style: {
          display: 'flex', flexDirection: 'column', gap: '14px', padding: '6px 2px',
          color: '#f8fafc', fontFamily: 'var(--dr-font-sans, system-ui, sans-serif)', boxSizing: 'border-box'
        }
      });

      const topBar = makeElement('div', {
        style: {
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          flexWrap: 'wrap', gap: '10px', borderBottom: '1px solid #1e293b', paddingBottom: '10px'
        }
      });

      const scopeToggleBox = makeElement('div', {
        style: {
          display: 'flex', background: '#0d131f', border: '1px solid #1e293b',
          borderRadius: '20px', padding: '3px', gap: '4px'
        }
      });

      const btnScopeFull = makeElement('button', {
        className: 'dr-nav-btn primary',
        style: { padding: '4px 12px', fontSize: '11px', borderRadius: '16px' },
        onclick: () => {
          exportScope = 'full';
          btnScopeFull.classList.add('primary');
          btnScopeCur.classList.remove('primary');
          currentText = getMarkdownContent();
          textarea.value = currentText;
          updateCounts();
        }
      }, `📚 Full Document (${this.pages.length} Parts)`);

      const curPageObj = this.pages.find(p => p.id === this.currentPageId) || this.pages[0];
      const btnScopeCur = makeElement('button', {
        className: 'dr-nav-btn',
        style: { padding: '4px 12px', fontSize: '11px', borderRadius: '16px' },
        onclick: () => {
          exportScope = 'current';
          btnScopeCur.classList.add('primary');
          btnScopeFull.classList.remove('primary');
          currentText = getMarkdownContent();
          textarea.value = currentText;
          updateCounts();
        }
      }, `📄 Current Part (${curPageObj.title.split('.')[0]})`);

      scopeToggleBox.append(btnScopeFull, btnScopeCur);

      const statsBadge = makeElement('div', {
        id: 'export-stats-badge',
        style: {
          fontSize: '11px', fontFamily: 'var(--dr-font-mono, monospace)',
          color: '#00f2fe', background: 'rgba(0, 242, 254, 0.08)',
          border: '1px solid rgba(0, 242, 254, 0.25)', borderRadius: '12px', padding: '3px 10px'
        }
      });

      topBar.append(scopeToggleBox, statsBadge);
      dialogWrap.appendChild(topBar);

      const textarea = makeElement('textarea', {
        spellcheck: 'false',
        style: {
          width: '100%', height: '380px', background: '#070a13', color: '#e2e8f0',
          border: '1.5px solid #1e293b', borderRadius: '8px', padding: '12px 14px',
          fontFamily: 'var(--dr-font-mono, monospace)', fontSize: '11.5px', lineHeight: '1.6',
          resize: 'vertical', outline: 'none', boxSizing: 'border-box', whiteSpace: 'pre'
        }
      });
      textarea.value = currentText;
      dialogWrap.appendChild(textarea);

      const updateCounts = () => {
        const words = (textarea.value.trim().match(/\S+/g) || []).length;
        const chars = textarea.value.length;
        statsBadge.textContent = `${words.toLocaleString()} words • ${chars.toLocaleString()} chars`;
      };
      updateCounts();
      textarea.addEventListener('input', updateCounts);

      const footerBar = makeElement('div', {
        style: {
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          paddingTop: '6px', borderTop: '1px solid #1e293b'
        }
      });

      const copyBtn = makeElement('button', {
        className: 'dr-nav-btn primary',
        style: { padding: '7px 18px', fontSize: '12px', fontWeight: '800', borderRadius: '20px' },
        onclick: () => {
          textarea.select();
          const copySuccess = () => {
            const orig = copyBtn.textContent;
            copyBtn.textContent = '✓ Copied Markdown to Clipboard!';
            copyBtn.style.background = '#10b981';
            setTimeout(() => { copyBtn.textContent = orig; copyBtn.style.background = ''; }, 2000);
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(textarea.value).then(copySuccess).catch(() => { document.execCommand('copy'); copySuccess(); });
          } else {
            document.execCommand('copy');
            copySuccess();
          }
        }
      }, '📋 Copy to Clipboard');

      const downloadBtn = makeElement('button', {
        className: 'dr-nav-btn',
        style: {
          padding: '7px 16px', fontSize: '12px', fontWeight: '700',
          color: '#00f2fe', borderColor: 'rgba(0, 242, 254, 0.45)', borderRadius: '20px'
        },
        onclick: () => {
          const text = textarea.value;
          const cur = this.pages.find(p => p.id === this.currentPageId) || this.pages[0];
          const filename = exportScope === 'full' ? `${dossierName}_FullDocument.md` : `${dossierName}_${cur.id}.md`;
          const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        }
      }, '💾 Download .md File');

      footerBar.append(
        makeElement('span', { style: { fontSize: '11px', color: '#64748b' } }, 'Ready to paste into Claude, GPT-4, or any markdown editor.'),
        makeElement('div', { style: { display: 'flex', gap: '8px' } }, [downloadBtn, copyBtn])
      );
      dialogWrap.appendChild(footerBar);

      if (typeof UITools !== 'undefined' && typeof UITools.makeDialog === 'function') {
        UITools.makeDialog({
          title: `📤 Export ${this.brandTitle} as Markdown`,
          size: [760, 560],
          position: [Math.max(16, Math.floor((window.innerWidth - 760) / 2)), 45],
          contentElement: dialogWrap,
          appendTo: document.body
        });
      } else {
        prompt('Markdown text:', currentText);
      }
    }

  destroy() {
        if (this._unsubNotes) { try { this._unsubNotes(); } catch (e) {} this._unsubNotes = null; }
        if (this._unsubComments) { try { this._unsubComments(); } catch (e) {} this._unsubComments = null; }
        if (this._unsubPartial) { try { this._unsubPartial(); } catch (e) {} this._unsubPartial = null; }
        if (this._sectionObserver) { try { this._sectionObserver.disconnect(); } catch (e) {} this._sectionObserver = null; }
        if (typeof UniversalCommentsOverlay !== 'undefined' && this.articleContainer) {
          try { UniversalCommentsOverlay.detach(this.articleContainer); } catch (e) {}
        }
        if (this._scrollHandler) window.removeEventListener('scroll', this._scrollHandler);
        if (this._safeAreaSync) window.removeEventListener('layout-safe-area-change', this._safeAreaSync);
        if (this._keyboardTourHandler) window.removeEventListener('keydown', this._keyboardTourHandler);
        if (this._routeHandler) {
          window.removeEventListener('hashchange', this._routeHandler);
          window.removeEventListener('popstate', this._routeHandler);
        }
        const dock = document.getElementById('dr-notes-nav-dock');
        if (dock) dock.remove();
        if (this._ownAardvark) { try { this._ownAardvark.destroy(); } catch (e) {} this._ownAardvark = null; }
        if (this.navBar) this.navBar.remove();
        if (this.progressTrack) this.progressTrack.remove();
        if (this.options.embedded && this.shell) this.shell.remove();
        if (this.options.embedded && this.container) {
          this.container.style.marginLeft = '';
          this.container.style.width = '';
          this.container.classList.remove('theme-dark', 'theme-blueprint', 'theme-phosphor');
        }
        if (this.navSidePanel && typeof this.navSidePanel.destroy === 'function') {
          this.navSidePanel.destroy();
        }
        if (this.assistantDialog && typeof this.assistantDialog.close === 'function') {
          this.assistantDialog.close();
        }
        if (globalThis._activeDocumentReader === this) globalThis._activeDocumentReader = null;
      }
  _initNavigationSidePanel() {
      if (this.navSidePanel || typeof SidePanel === 'undefined') return this.navSidePanel;
      this.navSidePanel = new SidePanel('left', 300, null);
      this.navSidePanel.header.innerHTML = '';
      this.navSidePanel.header.append(
        makeElement('span', { style: { fontFamily: 'monospace', fontSize: '11px', fontWeight: '800', color: '#00f2fe', flex: 1 } }, `${this.brandIcon} ${this.brandTitle}`),
        makeElement('button', {
          className: 'dr-nav-btn',
          style: { padding: '2px 8px', fontSize: '10px' },
          onclick: () => this.navSidePanel.close()
        }, '✕')
      );
      this.spTocSection = this.navSidePanel.addSection('toc', 'Chapters & Outline', true);
      this.spNotesSection = this.navSidePanel.addSection('notes', 'Living Directives', true);
      return this.navSidePanel;
    }
  toggleNavigationSidePanel() {
    if (!this.navSidePanel) {
      this._initNavigationSidePanel();
    }
    if (this.navSidePanel) {
      this.navSidePanel.toggle(!this.navSidePanel.isOpen);
      if (this.navSidePanel.isOpen) {
        this._populateSidePanelToc();
        this._populateSidePanelNotes();
      }
    }
  }

  _populateSidePanelToc() {
    if (!this.spTocSection) return;
    this.spTocSection.innerHTML = '';

    const list = makeElement('div', {
      style: { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '11px', fontFamily: 'var(--dr-font-sans)' }
    });

    this.pages.forEach((p, idx) => {
      const doc = p.docClass ? p.docClass() : null;
      const manifest = doc?.manifest ? doc.manifest() : [];
      const isCurrent = p.id === this.currentPageId;

      const chapterCard = makeElement('div', {
        style: {
          background: isCurrent ? 'rgba(56, 189, 248, 0.12)' : 'rgba(255, 255, 255, 0.02)',
          border: isCurrent ? '1.5px solid #38bdf8' : '1px solid #21262d',
          borderRadius: '6px', padding: '8px 10px', cursor: 'pointer',
          transition: 'all 0.15s ease'
        },
        onclick: () => {
          this.switchPage(p.id);
        }
      }, [
        makeElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
          makeElement('strong', { style: { color: isCurrent ? '#38bdf8' : '#f8fafc', fontSize: '11.5px' } }, `${idx}. ${p.title.split('.')[1] || p.title}`),
          isCurrent ? makeElement('span', { style: { fontSize: '9px', background: '#38bdf8', color: '#000', padding: '1px 5px', borderRadius: '10px', fontWeight: 'bold' } }, 'Active') : null
        ])
      ]);

      if (isCurrent && manifest.length > 0) {
        const secList = makeElement('div', {
          style: { display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '6px', paddingLeft: '8px', borderLeft: '2px solid rgba(56, 189, 248, 0.3)' }
        });

        manifest.forEach(sec => {
          const firstBlock = sec.blocks?.[0]?.id;
          secList.appendChild(makeElement('div', {
            style: { color: '#94a3b8', fontSize: '10.5px', cursor: 'pointer', padding: '2px 0' },
            onclick: (e) => {
              e.stopPropagation();
              if (firstBlock) this.highlightTarget(firstBlock);
            }
          }, `• ${sec.title}`));
        });

        chapterCard.appendChild(secList);
      }

      list.appendChild(chapterCard);
    });

    this.spTocSection.appendChild(list);
  }

  async _populateSidePanelNotes() {
      if (!this.spNotesSection) return;
      const ItemNotes = this.itemNotes;
      if (!ItemNotes) return;

      this.spNotesSection.innerHTML = '';
      const dossierId = this.options.dossierId || this.brandTitle;
      const allNotes = await ItemNotes.getAllNotes(dossierId);
      const activeNotes = allNotes.filter(n => n.status !== 'resolved');

      const topHeader = makeElement('div', {
        style: {
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          paddingBottom: '6px', marginBottom: '8px', borderBottom: '1px solid #232d3f',
          fontSize: '11px', fontFamily: 'monospace'
        }
      }, [
        makeElement('span', { style: { color: '#00f2fe', fontWeight: 'bold' } }, `Living Directives: ${activeNotes.length}`),
        makeElement('div', { style: { display: 'flex', gap: '4px' } }, [
          makeElement('button', {
            className: 'dr-nav-btn',
            style: { padding: '2px 6px', fontSize: '10px', color: '#00f2fe', borderColor: '#00f2fe66' },
            onclick: () => ItemNotes.openPromptBuilderDialog(this)
          }, '⚡ Outbox / Compile'),
          makeElement('button', {
            className: 'dr-nav-btn',
            style: { padding: '2px 6px', fontSize: '10px' },
            onclick: () => this._populateSidePanelNotes()
          }, '↻')
        ])
      ]);
      this.spNotesSection.appendChild(topHeader);

      if (activeNotes.length === 0) {
        this.spNotesSection.appendChild(makeElement('div', {
          style: { padding: '16px 8px', textAlign: 'center', color: '#64748b', fontStyle: 'italic', fontSize: '11.5px' }
        }, 'No active directives on any block. Hover any element with Aardvark [C/M] or click 📝 to attach thoughts.'));
        return;
      }

      const list = makeElement('div', {
        style: { display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '480px', overflowY: 'auto' }
      });

      activeNotes.forEach((n) => {
        const isCleanup = n.status === 'pending_cleanup';
        const isUniversal = Boolean(n.isUniversalElement || n.xpath);
        const timeStr = new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

        const card = makeElement('div', {
          style: {
            background: isCleanup ? 'rgba(245, 158, 11, 0.08)' : 'rgba(0, 242, 254, 0.03)',
            border: isCleanup ? '1px dashed #f59e0b' : '1px solid #1e293b',
            borderLeft: '3.5px solid #00f2fe',
            borderRadius: '6px', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '4px',
            cursor: 'pointer', transition: 'all 0.15s ease'
          },
          onclick: () => {
            if (n.pageId && this.currentPageId !== n.pageId) {
              this.switchPage(n.pageId);
            }
            setTimeout(() => this.highlightTarget(n.blockId, n.xpath), 250);
          }
        }, [
          makeElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
            makeElement('strong', { style: { fontSize: '10.5px', color: '#00f2fe', fontFamily: 'monospace' } },
              isUniversal ? `${n.pageId} / <${n.tagName || 'element'}>` : `${n.pageId} / ${n.blockId}`
            ),
            makeElement('span', { style: { fontSize: '9px', color: '#64748b' } }, timeStr)
          ]),
          makeElement('div', {
            style: { fontSize: '11px', color: '#e2e8f0', lineHeight: '1.4', overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' }
          }, n.text)
        ]);

        if (n.xpath && isUniversal) {
          card.appendChild(makeElement('div', {
            style: { fontSize: '9px', color: '#64748b', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
          }, n.xpath));
        }

        if (n.videoLink) {
          card.appendChild(makeElement('div', {
            style: { fontSize: '10px', color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '4px' }
          }, `📹 Video: ${n.videoLink.label || n.videoLink.videoId} @ ${n.videoLink.time}s`));
        }

        list.appendChild(card);
      });

      this.spNotesSection.appendChild(list);
    }

  async _updateBlockNoteBadges() {
      await this._syncInlineCommentsForPage();
    }
  _renderNotesNavigatorDock(activeNotes) {
      let dock = document.getElementById('dr-notes-nav-dock');

      if (!activeNotes || activeNotes.length === 0) {
        if (dock) dock.remove();
        return;
      }

      if (!dock) {
        dock = makeElement('div', {
          className: 'dr-notes-navigator-dock',
          id: 'dr-notes-nav-dock'
        });
        document.body.appendChild(dock);
      }

      dock.innerHTML = '';

      const annotatedTargets = [];
      const seen = new Set();
      activeNotes.forEach(n => {
        const uniqueKey = n.blockKey || n.xpath || n.id;
        if (!seen.has(uniqueKey)) {
          seen.add(uniqueKey);
          annotatedTargets.push(n);
        }
      });

      if (!this._currentDockBlockIdx || this._currentDockBlockIdx >= annotatedTargets.length) {
        this._currentDockBlockIdx = 0;
      }

      const currentItem = annotatedTargets[this._currentDockBlockIdx];
      const [pageId, rawBlockId] = (currentItem.blockKey || 'meta:unknown').split(':');
      const isUniversal = Boolean(currentItem.isUniversalElement || currentItem.xpath);
      const displayLabel = isUniversal ? `<${currentItem.tagName || 'element'}>` : (rawBlockId || currentItem.blockId);

      const jumpToCurrent = () => {
        if (pageId && this.currentPageId !== pageId) {
          this.switchPage(pageId);
        }
        setTimeout(() => {
          this.highlightTarget(rawBlockId, currentItem.xpath);
        }, 250);
      };

      // 1. Prev Button
      const prevBtn = makeElement('button', {
        className: 'dr-nav-btn',
        style: { padding: '4px 10px', fontSize: '11px', borderRadius: '16px' },
        title: 'Jump to previous note [Hotkey: []',
        onclick: () => {
          this._currentDockBlockIdx = (this._currentDockBlockIdx - 1 + annotatedTargets.length) % annotatedTargets.length;
          this._renderNotesNavigatorDock(activeNotes);
          const target = annotatedTargets[this._currentDockBlockIdx];
          const [p, b] = (target.blockKey || 'meta:unknown').split(':');
          if (p && this.currentPageId !== p) this.switchPage(p);
          setTimeout(() => this.highlightTarget(b, target.xpath), 250);
        }
      }, '◀');

      // 2. Hardware Status Label (Center Display)
      const labelSpan = makeElement('div', {
        style: {
          color: '#f8fafc', fontWeight: 'bold', fontSize: '11.5px', cursor: 'pointer',
          display: 'flex', alignItems: 'center', gap: '8px', maxWidth: '320px',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
        },
        onclick: jumpToCurrent
      }, [
        makeElement('span', {
          style: {
            color: currentItem.isLLM ? '#c084fc' : '#00f2fe',
            background: currentItem.isLLM ? 'rgba(192, 132, 252, 0.18)' : 'rgba(0, 242, 254, 0.18)',
            border: `1px solid ${currentItem.isLLM ? '#c084fc66' : '#00f2fe66'}`,
            padding: '2px 8px', borderRadius: '12px', fontSize: '10.5px', fontFamily: 'var(--dr-font-mono)'
          }
        }, `${this._currentDockBlockIdx + 1}/${annotatedTargets.length}${currentItem.isLLM ? ' 🤖' : ''}`),
        makeElement('span', {
          style: { overflow: 'hidden', textOverflow: 'ellipsis' },
          title: currentItem.xpath || currentItem.text
        }, `${pageId} • ${displayLabel}`)
      ]);

      // 3. Next Button
      const nextBtn = makeElement('button', {
        className: 'dr-nav-btn',
        style: { padding: '4px 10px', fontSize: '11px', borderRadius: '16px' },
        title: 'Jump to next note [Hotkey: ]]',
        onclick: () => {
          this._currentDockBlockIdx = (this._currentDockBlockIdx + 1) % annotatedTargets.length;
          this._renderNotesNavigatorDock(activeNotes);
          const target = annotatedTargets[this._currentDockBlockIdx];
          const [p, b] = (target.blockKey || 'meta:unknown').split(':');
          if (p && this.currentPageId !== p) this.switchPage(p);
          setTimeout(() => this.highlightTarget(b, target.xpath), 250);
        }
      }, '▶');

      // 4. Quick Dictate Button
      const dictateBtn = makeElement('button', {
        className: 'dr-nav-btn',
        style: { padding: '4px 10px', fontSize: '11px', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.4)' },
        onclick: () => {
          const ItemNotes = this.options?.itemNotesClass || globalThis.DocumentItemNotes || globalThis.CadPlanItemNotes;
          if (ItemNotes) {
            let targetEl = null;
            if (currentItem.xpath) {
              try {
                const res = document.evaluate(currentItem.xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
                if (res.singleNodeValue) targetEl = res.singleNodeValue;
              } catch(e) {}
            }
            ItemNotes.openBlockNotesDialog(pageId, rawBlockId, this.getCurrentDoc(), () => {
              this._updateBlockNoteBadges();
              this._populateSidePanelNotes();
            }, this, { targetElement: targetEl, locator: { key: rawBlockId, xpath: currentItem.xpath } });
          }
        }
      }, '🎙️ Dictate');

      // 5. Compile Spec Button
      const compileBtn = makeElement('button', {
        className: 'dr-nav-btn primary',
        style: { padding: '4px 12px', fontSize: '11px', fontWeight: '800' },
        onclick: () => {
          const ItemNotes = this.options?.itemNotesClass || globalThis.DocumentItemNotes || globalThis.CadPlanItemNotes;
          if (ItemNotes) {
            ItemNotes.openPromptBuilderDialog(this);
          }
        }
      }, '⚡ Compile Spec');

      dock.append(prevBtn, labelSpan, nextBtn, dictateBtn, compileBtn);
    }

  static decorateContainer(container, options = {}) {
        if (!container) return;
        const dossierId = options.dossierId || 'Dossier';
        const pageId = options.pageId || 'main';
        const DocEditor = options.editorClass || globalThis.DocumentEditor || globalThis.CadPlanDocumentEditor;

        const setup = async () => {
          if (typeof LunoLoader !== 'undefined' && typeof LunoLoader.ensureCommentsLoaded === 'function') {
            try { await LunoLoader.ensureCommentsLoaded(); } catch (e) {}
          }

          const blockEls = container.querySelectorAll('[data-block-id]');
          const showInline = DocumentReader.areInlineCommentsVisible();
          const threads = (typeof MockServerAPI !== 'undefined')
            ? await MockServerAPI.getSharedInstance().getAllThreadsSummary(dossierId)
            : [];
          const activeThreads = threads.filter(t => t.status !== 'resolved' && t.pageId === pageId);
          const byBlock = new Map();
          activeThreads.forEach(t => byBlock.set(t.blockId, t));

          blockEls.forEach(blockEl => {
            const blockId = blockEl.getAttribute('data-block-id');
            if (!blockId) return;

            if (DocEditor && typeof DocEditor.getOverride === 'function') {
              const override = DocEditor.getOverride(pageId, blockId, dossierId);
              if (override) {
                const textEl = blockEl.querySelector('[data-editable-text], p, .text-sm, .card-text');
                if (textEl) textEl.textContent = override.text;
              }
            }

            const t = byBlock.get(blockId);
            let gutter = Array.from(blockEl.children).find(c => c.classList?.contains('dr-universal-gutter'));
            if (!gutter) {
              gutter = makeElement('div', {
                className: 'dr-universal-gutter',
                'data-style-exclude': 'true',
                style: {
                  display: 'flex', alignItems: 'center', gap: '6px', marginTop: '8px',
                  paddingTop: '6px', borderTop: '1px solid rgba(148, 163, 184, 0.22)',
                  fontSize: '11px', fontFamily: 'monospace'
                }
              });

              const cmtBtn = makeElement('button', {
                className: 'dr-nav-btn dr-gutter-cmt-btn',
                style: { padding: '2px 8px', fontSize: '10px', color: '#00f2fe', borderColor: 'rgba(0, 242, 254, 0.45)', background: 'rgba(0, 242, 254, 0.08)' },
                title: 'Expand inline Comments right below this block',
                onclick: (e) => {
                  e.stopPropagation();
                  const preview = (blockEl.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180);
                  DocumentReader.toggleInlineCommentSlot(blockEl, {
                    dossierId, pageId, blockId, blockPreview: preview, forceOpen: true, startComposing: true
                  });
                }
              }, t ? `💬 ${t.commentCount}` : '💬 Comment');

              const editBtn = makeElement('button', {
                className: 'dr-nav-btn',
                style: { padding: '2px 8px', fontSize: '10px', color: '#d97706', borderColor: 'rgba(217, 119, 6, 0.45)', background: 'rgba(245, 158, 11, 0.08)' },
                title: 'Edit block text in-situ',
                onclick: (e) => {
                  e.stopPropagation();
                  if (DocEditor && typeof DocEditor.openBlockEditor === 'function') {
                    const targetTxt = blockEl.querySelector('[data-editable-text], p, .text-sm, .card-text');
                    const excerpt = (targetTxt ? targetTxt.textContent : blockEl.textContent).trim();
                    DocEditor.openBlockEditor(pageId, blockId, { [blockId]: () => excerpt, name: dossierId }, () => setup(), { options: { dossierId } });
                  }
                }
              }, '✎ Edit');

              const hubBtn = makeElement('button', {
                className: 'dr-nav-btn',
                style: { padding: '2px 8px', fontSize: '10px', color: '#d2a8ff', borderColor: 'rgba(192, 132, 252, 0.4)' },
                title: 'Open Central Comments Hub',
                onclick: (e) => {
                  e.stopPropagation();
                  DocumentReader.openCommentsHub({ dossierId });
                }
              }, '🗂️ Hub');

              gutter.append(cmtBtn, editBtn, hubBtn);
              blockEl.appendChild(gutter);
            } else {
              const btn = gutter.querySelector('.dr-gutter-cmt-btn');
              if (btn) btn.textContent = t ? `💬 ${t.commentCount}` : '💬 Comment';
            }

            const existingSlot = blockEl.querySelector(':scope > .dr-inline-comments-slot');
            if (t && showInline && !existingSlot) {
              DocumentReader.mountInlineCommentSlot(blockEl, {
                dossierId, pageId, blockId, threadId: t.threadId, blockPreview: t.blockPreview, status: t.status
              });
            } else if ((!t || !showInline) && existingSlot) {
              existingSlot.remove();
            }
          });

          if (typeof UniversalCommentsOverlay !== 'undefined') {
            UniversalCommentsOverlay.attach(container, { dossierId, pageId });
          }
        };

        setup();
      }
  static _renderNotesNavigatorDockStatic(activeNotes, dossierId, currentPageId) {
      let dock = document.getElementById('dr-notes-nav-dock');

      if (!activeNotes || activeNotes.length === 0) {
        if (dock) dock.remove();
        return;
      }

      if (!dock) {
        dock = makeElement('div', {
          className: 'dr-notes-navigator-dock',
          id: 'dr-notes-nav-dock',
          style: {
            position: 'fixed',
            bottom: '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: '10000',
            background: 'rgba(9, 13, 22, 0.96)',
            backdropFilter: 'blur(16px)',
            webkitBackdropFilter: 'blur(16px)',
            border: '1.5px solid #00f2fe',
            borderRadius: '30px',
            padding: '6px 16px',
            boxShadow: '0 14px 45px rgba(0, 0, 0, 0.9), 0 0 24px rgba(0, 242, 254, 0.35)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: '11.5px',
            color: '#f8fafc'
          }
        });
        document.body.appendChild(dock);
      }

      dock.innerHTML = '';

      const annotatedTargets = [];
      const seen = new Set();
      activeNotes.forEach(n => {
        const uniqueKey = n.blockKey || n.xpath || n.id;
        if (!seen.has(uniqueKey)) {
          seen.add(uniqueKey);
          annotatedTargets.push(n);
        }
      });

      if (!this._currentStaticDockIdx || this._currentStaticDockIdx >= annotatedTargets.length) {
        this._currentStaticDockIdx = 0;
      }

      const currentItem = annotatedTargets[this._currentStaticDockIdx];
      const [pageId, rawBlockId] = (currentItem.blockKey || `${currentPageId}:unknown`).split(':');
      const isUniversal = Boolean(currentItem.isUniversalElement || currentItem.xpath);
      const displayLabel = isUniversal ? `<${currentItem.tagName || 'element'}>` : (rawBlockId || currentItem.blockId);

      const jumpToTarget = (bId, pId, xpath) => {
        if (pId && window.location.hash.indexOf(pId) === -1) {
          window.location.hash = `#/${pId}`;
        }
        setTimeout(() => {
          let el = document.querySelector(`[data-block-id="${bId}"]`) ||
                   document.querySelector(`[data-block="${bId}"]`) ||
                   document.getElementById(`block-${bId}`) ||
                   document.getElementById(bId);

          if (!el && xpath) {
            try {
              const res = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
              if (res.singleNodeValue) el = res.singleNodeValue;
            } catch(e) {}
          }

          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.classList.remove('dr-pulse-highlight');
            void el.offsetWidth;
            el.classList.add('dr-pulse-highlight');
          }
        }, 220);
      };

      // 1. Prev Button
      const prevBtn = makeElement('button', {
        className: 'dr-nav-btn',
        style: { padding: '3px 8px', fontSize: '11px' },
        title: 'Jump to previous note',
        onclick: () => {
          this._currentStaticDockIdx = (this._currentStaticDockIdx - 1 + annotatedTargets.length) % annotatedTargets.length;
          const target = annotatedTargets[this._currentStaticDockIdx];
          const [p, b] = (target.blockKey || `${currentPageId}:unknown`).split(':');
          jumpToTarget(b, p, target.xpath);
          DocumentReader._renderNotesNavigatorDockStatic(activeNotes, dossierId, currentPageId);
        }
      }, '◀ Prev');

      // 2. Indicator Label
      const labelSpan = makeElement('div', {
        style: {
          color: '#f8fafc', fontWeight: 'bold', fontSize: '11.5px', cursor: 'pointer',
          display: 'flex', alignItems: 'center', gap: '6px', maxWidth: '300px',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'
        },
        onclick: () => {
          jumpToTarget(rawBlockId, pageId, currentItem.xpath);
        }
      }, [
        makeElement('span', { style: { color: currentItem.isLLM ? '#c084fc' : '#00f2fe' } },
          `[${this._currentStaticDockIdx + 1}/${annotatedTargets.length}${currentItem.isLLM ? ' 🤖' : ''}]`
        ),
        makeElement('span', { title: currentItem.xpath || currentItem.text }, `${pageId} / ${displayLabel}`)
      ]);

      // 3. Next Button
      const nextBtn = makeElement('button', {
        className: 'dr-nav-btn',
        style: { padding: '3px 8px', fontSize: '11px' },
        title: 'Jump to next note',
        onclick: () => {
          this._currentStaticDockIdx = (this._currentStaticDockIdx + 1) % annotatedTargets.length;
          const target = annotatedTargets[this._currentStaticDockIdx];
          const [p, b] = (target.blockKey || `${currentPageId}:unknown`).split(':');
          jumpToTarget(b, p, target.xpath);
          DocumentReader._renderNotesNavigatorDockStatic(activeNotes, dossierId, currentPageId);
        }
      }, 'Next ▶');

      // 4. Compact Staged Button
      const compactBtn = makeElement('button', {
        className: 'dr-nav-btn',
        style: { padding: '3px 8px', fontSize: '10.5px', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.4)', fontWeight: 'bold' },
        title: 'Compact all staged notes & proposals into code/text',
        onclick: async () => {
          const ItemNotes = globalThis.DocumentItemNotes || globalThis.CadPlanItemNotes;
          if (ItemNotes && typeof ItemNotes.compactDossier === 'function') {
            const res = await ItemNotes.compactDossier(dossierId);
            alert(`✓ Compacted ${res.compactedCount || 0} staged directives in [${dossierId}].`);
            dock.remove();
          }
        }
      }, '🚀 Compact Staged');

      // 5. Open Directives Deck
      const compileBtn = makeElement('button', {
        className: 'dr-nav-btn primary',
        style: { padding: '3px 10px', fontSize: '11px', fontWeight: 'bold' },
        onclick: () => {
          const ItemNotes = globalThis.DocumentItemNotes || globalThis.CadPlanItemNotes;
          if (ItemNotes && typeof ItemNotes.openPromptBuilderDialog === 'function') {
            ItemNotes.openPromptBuilderDialog({ options: { dossierId } });
          }
        }
      }, `⚡ Compile (${activeNotes.length})`);

      dock.append(prevBtn, labelSpan, nextBtn, compactBtn, compileBtn);
    }

  resolveHtmlBlockContent(pageId, blockId) {
      if (!pageId || !blockId) return null;

      const tpl = document.querySelector(`template[data-file$="${pageId}.html"], template[data-page="${pageId}"]`);
      if (tpl && tpl.content) {
        const match = tpl.content.querySelector(`[data-block="${blockId}"], [data-block-id="${blockId}"]`);
        if (match) {
          return match.innerHTML.trim() || match.textContent.trim();
        }
      }

      if (globalThis._DocumentReaderHtmlCache) {
        return globalThis._DocumentReaderHtmlCache[`${pageId}:${blockId}`] || null;
      }

      return null;
    }
  _openHeaderMoreMenu(triggerBtn) {
      const existing = document.getElementById('dr-header-overflow-menu');
      if (existing) {
        existing.remove();
        return;
      }

      const rect = triggerBtn.getBoundingClientRect();
      const menu = makeElement('div', {
        id: 'dr-header-overflow-menu',
        style: {
          position: 'fixed',
          top: `${rect.bottom + 8}px`,
          right: '16px',
          background: 'rgba(15, 23, 42, 0.98)',
          backdropFilter: 'blur(16px)',
          border: '1.5px solid rgba(0, 242, 254, 0.35)',
          borderRadius: '12px',
          padding: '8px',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
          minWidth: '210px',
          zIndex: '10000',
          boxShadow: '0 16px 40px rgba(0,0,0,0.85), 0 0 20px rgba(0,242,254,0.25)',
          fontFamily: 'var(--dr-font-sans)',
          fontSize: '11.5px'
        }
      });

      const makeItem = (label, icon, onClick) => {
        const b = makeElement('button', {
          style: {
            background: 'transparent',
            border: 'none',
            color: '#f8fafc',
            padding: '8px 10px',
            borderRadius: '6px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontWeight: '600',
            textAlign: 'left',
            transition: 'background 0.15s ease'
          },
          onmouseenter: (e) => e.currentTarget.style.background = 'rgba(0, 242, 254, 0.15)',
          onmouseleave: (e) => e.currentTarget.style.background = 'transparent',
          onclick: () => {
            menu.remove();
            onClick();
          }
        }, [
          makeElement('span', { style: { fontSize: '14px' } }, icon),
          makeElement('span', {}, label)
        ]);
        return b;
      };

      menu.appendChild(makeItem('Document Revision Manager', '✏️', () => {
        if (typeof CadPlanDocumentEditor !== 'undefined') {
          CadPlanDocumentEditor.openRevisionManager(() => this.renderCurrentDocument());
        }
      }));

      menu.appendChild(makeItem('Configure & Export Dossier', '📤', () => {
        if (typeof CadPromptBundlerDialog !== 'undefined') {
          CadPromptBundlerDialog.open();
        } else {
          this.showExportDialog();
        }
      }));

      menu.appendChild(makeItem('Toggle Dark/Light Theme', '🌓', () => {
        this.toggleTheme();
      }));

      menu.appendChild(makeItem('Aardvark Note Picker [Ctrl+Shift+A]', '🔍', () => {
        const aardBtn = document.getElementById('btn-toggle-aardvark-inspector');
        if (aardBtn) aardBtn.click();
      }));

      document.body.appendChild(menu);

      const closeListener = (e) => {
        if (!menu.contains(e.target) && e.target !== triggerBtn) {
          menu.remove();
          document.removeEventListener('pointerdown', closeListener);
        }
      };
      setTimeout(() => document.addEventListener('pointerdown', closeListener), 50);
  }

  _renderFormattedBlockText(rawText, isLeadCandidate = false) {
      if (!rawText) return document.createTextNode('');
      const str = String(rawText).trim();

      // Check if the input is already rich HTML markup (from an HTML template)
      if (/<[a-z][\s\S]*>/i.test(str)) {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = str;
        const frag = document.createDocumentFragment();
        while (tempDiv.firstChild) {
          frag.appendChild(tempDiv.firstChild);
        }
        return frag;
      }

      // Standard markdown line-by-line fallback for JavaScript string arrays
      const container = document.createDocumentFragment();
      const lines = str.split('\n');

      let currentList = null;
      let listType = null; // 'ul' or 'ol'

      const flushList = () => {
        if (currentList) {
          container.appendChild(currentList);
          currentList = null;
          listType = null;
        }
      };

      lines.forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed) {
          flushList();
          return;
        }

        const bulletMatch = trimmed.match(/^([•\-\*])\s+(.+)$/);
        const numberMatch = trimmed.match(/^(\d+)[\.\)]\s+(.+)$/);

        if (bulletMatch) {
          if (listType !== 'ul') {
            flushList();
            currentList = makeElement('ul', { className: 'dr-content-list dr-list-unordered' });
            listType = 'ul';
          }
          const li = makeElement('li', { className: 'dr-content-list-item' });
          li.appendChild(this._formatInlineTokens(bulletMatch[2]));
          currentList.appendChild(li);
        } else if (numberMatch) {
          if (listType !== 'ol') {
            flushList();
            currentList = makeElement('ol', { className: 'dr-content-list dr-list-ordered' });
            listType = 'ol';
          }
          const li = makeElement('li', { className: 'dr-content-list-item' });
          li.appendChild(this._formatInlineTokens(numberMatch[2]));
          currentList.appendChild(li);
        } else {
          flushList();
          const p = makeElement('p', { className: 'dr-block-p' });
          p.appendChild(this._formatInlineTokens(trimmed));
          container.appendChild(p);
        }
      });

      flushList();
      return container;
  }

  _formatInlineTokens(text, depth = 0) {
        if (!text) return document.createTextNode('');
        const str = String(text);
        const frag = document.createDocumentFragment();
        if (depth > 4) {
          frag.appendChild(document.createTextNode(str));
          return frag;
        }

        const resolveLinkHref = (rawHref) => {
          if (!rawHref) return '#';
          if (rawHref.startsWith('http://') || rawHref.startsWith('https://') || rawHref.startsWith('#')) {
            return rawHref;
          }
          if (rawHref.startsWith('../') && typeof window !== 'undefined' && window.location) {
            const tail = rawHref.slice(3);
            if (window.location.hostname.endsWith('.github.io')) {
              const user = window.location.hostname.split('.')[0] || 'karmatics';
              return `https://${user}.github.io/${tail}`;
            }
            if (window.location.protocol === 'about:') {
              try {
                const pHost = window.parent?.location?.hostname || '';
                if (pHost.endsWith('.github.io')) {
                  return `https://${pHost.split('.')[0] || 'karmatics'}.github.io/${tail}`;
                }
                if (window.parent?.location?.origin && window.parent.location.origin !== 'null') {
                  return `${window.parent.location.origin}/${tail}`;
                }
              } catch (e) {}
              return `https://karmatics.github.io/${tail}`;
            }
          }
          return rawHref;
        };

        const tokenRegex = /(\[[^\]]+\]\([^)]+\)|`[^`]+`|https?:\/\/[^\s)<>"'][^\s)<>"'.,;!?]*|\*\*[^*]+\*\*|\*[^*]+\*)/g;
        const parts = str.split(tokenRegex);

        for (const part of parts) {
          if (!part) continue;

          if (part.startsWith('[') && part.includes('](') && part.endsWith(')')) {
            const linkMatch = part.match(/^\[(.*?)\]\((.*?)\)$/);
            if (linkMatch) {
              const resolvedHref = resolveLinkHref(linkMatch[2]);
              const isHashLink = resolvedHref.startsWith('#');
              const a = makeElement('a', {
                href: resolvedHref,
                target: isHashLink ? null : '_blank',
                rel: isHashLink ? null : 'noopener noreferrer',
                className: 'dr-inline-link',
                style: {
                  color: 'var(--cad-cyan, #00f2fe)',
                  textDecoration: 'underline',
                  textUnderlineOffset: '3px',
                  fontWeight: '600'
                },
                onclick: isHashLink ? (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const targetPage = resolvedHref.replace(/^#\/?/, '').split('/')[0];
                  if (targetPage && this && typeof this.switchPage === 'function') {
                    this.switchPage(targetPage, true);
                  }
                } : null
              });
              a.appendChild(this._formatInlineTokens(linkMatch[1], depth + 1));
              frag.appendChild(a);
              continue;
            }
          }

          if (/^https?:\/\//.test(part)) {
            frag.appendChild(makeElement('a', {
              href: part,
              target: '_blank',
              rel: 'noopener noreferrer',
              className: 'dr-inline-link',
              style: {
                color: 'var(--cad-cyan, #00f2fe)',
                textDecoration: 'underline',
                textUnderlineOffset: '3px'
              }
            }, part));
          } else if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
            const innerCode = part.slice(1, -1);
            if (/^(?:\.\.\/|https?:\/\/)/.test(innerCode)) {
              frag.appendChild(makeElement('a', {
                href: resolveLinkHref(innerCode),
                target: '_blank',
                rel: 'noopener noreferrer',
                className: 'dr-inline-link',
                style: {
                  color: 'var(--cad-cyan, #00f2fe)',
                  fontFamily: 'var(--dr-font-mono)',
                  fontSize: '0.9em',
                  textDecoration: 'underline'
                }
              }, innerCode));
            } else {
              frag.appendChild(makeElement('code', { className: 'dr-inline-code' }, innerCode));
            }
          } else if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
            const strongEl = makeElement('strong', { className: 'dr-inline-strong' });
            strongEl.appendChild(this._formatInlineTokens(part.slice(2, -2), depth + 1));
            frag.appendChild(strongEl);
          } else if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
            const emEl = makeElement('em', { className: 'dr-inline-em' });
            emEl.appendChild(this._formatInlineTokens(part.slice(1, -1), depth + 1));
            frag.appendChild(emEl);
          } else {
            frag.appendChild(document.createTextNode(part));
          }
        }

        return frag;
      }
  openElementDiscussion(pageId, blockId, targetEl) {
    const dossierId = this.options?.dossierId || this.brandTitle || 'Dossier';
    const anchorThreadId = `thread_${dossierId}_${pageId}_${blockId}`.replace(/[^a-zA-Z0-9_-]/g, '_');

    const content = makeElement('div', {
      style: {
        padding: '8px',
        minHeight: '340px',
        maxHeight: '520px',
        overflowY: 'auto',
        background: '#070a13',
        color: '#e2e8f0',
        display: 'flex',
        flexDirection: 'column'
      }
    });

    let clearTether = null;

    const dlg = UITools.makeDialog({
      title: `💬 In-Situ Discussion [${blockId}]`,
      size: [600, 520],
      position: [Math.max(20, (window.innerWidth - 600) / 2), 60],
      contentElement: content,
      appendTo: document.body,
      onClose: () => {
        if (clearTether) clearTether();
      }
    });

    if (targetEl && globalThis._cadPlanInstance?.aardvark?._drawOuterCornerConnectors) {
      clearTether = globalThis._cadPlanInstance.aardvark._drawOuterCornerConnectors(targetEl, dlg.element);
    }

    if (typeof Comments !== 'undefined') {
      const app = new Comments();
      app.init(content, {
        threadId: anchorThreadId,
        showTitle: false,
        elementAnchor: `${dossierId}:${pageId}:${blockId}`
      });
    } else {
      content.innerHTML = '<div style="padding:20px;text-align:center;color:#00f2fe;font-family:monospace;">⚡ Initializing comments engine...</div>';
      setTimeout(() => {
        if (typeof Comments !== 'undefined') {
          content.innerHTML = '';
          const app = new Comments();
          app.init(content, {
            threadId: anchorThreadId,
            showTitle: false,
            elementAnchor: `${dossierId}:${pageId}:${blockId}`
          });
        } else {
          content.innerHTML = '<div style="padding:20px;color:#ff7b72;font-family:monospace;">Comments engine module not loaded in scope.</div>';
        }
      }, 120);
    }
  }

  _toggleLunoCockpitDrawer() {
        let drawer = document.getElementById('dr-luno-cockpit-drawer');
        const btn = document.getElementById('btn-toggle-luno-cockpit');

        if (drawer) {
          const isOpen = drawer.style.transform === 'translateX(0%)';
          drawer.style.transform = isOpen ? 'translateX(100%)' : 'translateX(0%)';
          if (btn) btn.style.background = isOpen ? 'rgba(130, 87, 229, 0.15)' : '#8257e5';
          return;
        }

        const drawerWidth = 380;
        drawer = makeElement('div', {
          id: 'dr-luno-cockpit-drawer',
          style: {
            position: 'fixed',
            top: '58px',
            right: '0',
            width: `${drawerWidth}px`,
            maxWidth: '90vw',
            height: 'calc(100vh - 58px)',
            background: 'rgba(15, 23, 42, 0.98)',
            borderLeft: '2px solid #00f2fe',
            boxShadow: '-8px 0 32px rgba(0, 0, 0, 0.7), 0 0 20px rgba(0, 242, 254, 0.25)',
            zIndex: 10000,
            display: 'flex',
            flexDirection: 'column',
            fontFamily: 'monospace',
            color: '#f8fafc',
            boxSizing: 'border-box',
            transform: 'translateX(0%)',
            transition: 'transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)',
            backdropFilter: 'blur(16px)',
            overflowY: 'auto',
            padding: '14px'
          }
        });

        // Drawer Header
        const dHeader = makeElement('div', {
          style: {
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            paddingBottom: '10px', borderBottom: '1px solid #232d3f', marginBottom: '12px'
          }
        }, [
          makeElement('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, [
            makeElement('span', { style: { fontSize: '16px' } }, '🌙'),
            makeElement('strong', { style: { color: '#00f2fe', fontSize: '13px' } }, 'Luno In-Process Cockpit'),
            makeElement('span', { style: { color: '#10b981', fontSize: '10px', fontWeight: 'bold' } }, '● Zero-Iframe')
          ]),
          makeElement('button', {
            className: 'dr-nav-btn',
            style: { padding: '2px 6px', fontSize: '11px', color: '#ff7b72' },
            onclick: () => this._toggleLunoCockpitDrawer()
          }, '✕')
        ]);
        drawer.appendChild(dHeader);

        // Outbox Deck
        const outboxCard = makeElement('div', {
          style: {
            background: '#070a13', border: '1.5px solid #8257e5', borderRadius: '8px',
            padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px'
          }
        }, [
          makeElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
            makeElement('strong', { style: { color: '#d2a8ff', fontSize: '12px' } }, '📦 OUTBOX QUEUE'),
            makeElement('span', { id: 'drawer-outbox-count', style: { color: '#10b981', fontSize: '10px', fontWeight: 'bold' } },
              typeof OutboxQueue !== 'undefined' ? `${OutboxQueue.queue?.length || 0} queued` : 'Ready'
            )
          ]),
          makeElement('div', { style: { display: 'flex', gap: '6px' } }, [
            makeElement('button', {
              className: 'dr-nav-btn primary',
              style: { flex: 1, padding: '6px', fontSize: '11px', fontWeight: 'bold' },
              onclick: () => {
                if (typeof OutboxQueue !== 'undefined' && OutboxQueue.copyPackageToClipboard) {
                  OutboxQueue.copyPackageToClipboard();
                }
              }
            }, '📋 Copy Outbox'),
            makeElement('button', {
              className: 'dr-nav-btn',
              style: { flex: 1, padding: '6px', fontSize: '11px', color: '#d2a8ff', borderColor: '#8257e5' },
              onclick: () => {
                if (typeof OutboxPromptBox !== 'undefined' && OutboxPromptBox.promptWriteNoteModal) {
                  OutboxPromptBox.promptWriteNoteModal('', '');
                }
              }
            }, '✍️ Write Prompt')
          ])
        ]);
        drawer.appendChild(outboxCard);

        // Git Checkpoint & Multi-Project Deployment Deck
        let selectedDeployTarget = this.options?.dossierId || 'CadPlan';

        const checkpointCard = makeElement('div', {
          style: {
            background: '#070a13', border: '1px solid #1e293b', borderRadius: '8px',
            padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px'
          }
        }, [
          makeElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
            makeElement('strong', { style: { color: '#10b981', fontSize: '12px' } }, '🚀 1-TAP DEPLOY TO PAGES'),
            deployTargetSelect = makeElement('select', {
              style: {
                background: '#0d1117', color: '#00f2fe', border: '1px solid #30363d',
                borderRadius: '4px', padding: '2px 6px', fontSize: '10.5px', fontFamily: 'monospace', outline: 'none'
              },
              onchange: (e) => {
                selectedDeployTarget = e.target.value;
              }
            }, [
              makeElement('option', { value: 'CadPlan', selected: selectedDeployTarget === 'CadPlan' }, 'CadPlan'),
              makeElement('option', { value: 'Library', selected: selectedDeployTarget === 'Library' }, 'Library (Shared)'),
              makeElement('option', { value: 'accuCad' }, 'accuCad'),
              makeElement('option', { value: 'TouchController' }, 'TouchController')
            ])
          ]),
          noteInput = makeElement('input', {
            type: 'text', placeholder: 'Commit message...',
            style: {
              width: '100%', padding: '6px 8px', background: '#0d1117', color: '#00f2fe',
              border: '1px solid #30363d', borderRadius: '6px', fontSize: '11px', outline: 'none'
            }
          }),
          makeElement('div', { style: { display: 'flex', gap: '6px' } }, [
            makeElement('button', {
              className: 'dr-nav-btn',
              style: { flex: 1, padding: '6px', fontSize: '11px', background: '#238636', color: '#fff', border: 'none', fontWeight: 'bold' },
              onclick: async () => {
                const msg = noteInput.value.trim() || `[${selectedDeployTarget}] Checkpoint & Pages deploy ${new Date().toLocaleTimeString()}`;
                if (typeof LunoDeployEngine !== 'undefined') {
                  const res = await LunoDeployEngine.checkpointTargetProject(selectedDeployTarget, msg, { deployToPages: true });
                  alert(res && res.success ? `✓ Deployed ${selectedDeployTarget} to GitHub Pages!` : `Notice: ${res?.error || 'Recorded'}`);
                  noteInput.value = '';
                } else {
                  alert(`LunoDeployEngine not mounted in scope.`);
                }
              }
            }, '🚀 Deploy Selected'),
            makeElement('button', {
              className: 'dr-nav-btn',
              style: { padding: '6px 10px', fontSize: '11px', color: '#38bdf8', borderColor: '#38bdf866', fontWeight: 'bold' },
              title: 'Deploy Library specifically so GitHub Pages has all shared modules',
              onclick: async () => {
                const msg = `[Library] Deploy shared modules & CommunityOracle ${new Date().toLocaleTimeString()}`;
                if (typeof LunoDeployEngine !== 'undefined') {
                  const res = await LunoDeployEngine.checkpointTargetProject('Library', msg, { deployToPages: true });
                  alert(res && res.success ? '✓ Deployed Library to GitHub Pages!' : `Notice: ${res?.error || 'Recorded'}`);
                }
              }
            }, '📚 Deploy Library')
          ])
        ]);
        let deployTargetSelect, noteInput;
        drawer.appendChild(checkpointCard);

        // Standalone Tabs Links
        const linksRow = makeElement('div', {
          style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', paddingTop: '8px', borderTop: '1px solid #232d3f' }
        }, [
          makeElement('a', { href: '../Luno/index.html', target: '_blank', style: { color: '#00f2fe', textDecoration: 'none', fontWeight: 'bold' } }, '↗ Open Luno Workspace'),
          makeElement('a', { href: '../accuCad/index.html', target: '_blank', style: { color: '#38bdf8', textDecoration: 'none' } }, '↗ Full accuCad')
        ]);
        drawer.appendChild(linksRow);

        document.body.appendChild(drawer);
        if (btn) btn.style.background = '#8257e5';
    }

  get itemNotes() {
      return this.options.itemNotes ||
             this.options.itemNotesClass ||
             globalThis.CadPlanItemNotes ||
             globalThis.DocumentItemNotes ||
             globalThis.CommentsItemNotes ||
             null;
    }
  get documentEditor() {
      return this.options.editorClass || globalThis.CadPlanDocumentEditor || globalThis.DocumentEditor || null;
    }

  _setupScrollSpy() {
    if (this._sectionObserver) {
      this._sectionObserver.disconnect();
      this._sectionObserver = null;
    }

    this._sectionObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const secTitle = entry.target.querySelector('.dr-section-title')?.textContent || '';
          const secSectionId = entry.target.getAttribute('data-section') || '';

          if (secTitle && this.activeChapterBreadcrumb) {
            const pageObj = this.pages.find(p => p.id === this.currentPageId);
            const chNum = pageObj ? pageObj.title.split('.')[0] : '';
            this.activeChapterBreadcrumb.innerHTML = `<span style="color:var(--cad-cyan);font-weight:800;">${chNum}.</span> ${secTitle}`;
          }

          window.dispatchEvent(new CustomEvent('cadplan-section-visible', {
            detail: {
              pageId: this.currentPageId,
              sectionTitle: secTitle,
              sectionId: secSectionId
            }
          }));
        }
      }
    }, { threshold: 0.15, rootMargin: '-70px 0px -40% 0px' });

    document.querySelectorAll('.dr-section-divider').forEach((el) => {
      this._sectionObserver.observe(el);
    });
  }

  _renderImageBlock(blockDef, rawItems = []) {
    const caption = (rawItems.length > 0 && rawItems[0] !== '[Content missing]') ? rawItems[0] : (blockDef.caption || '');
    const card = this._createThumbCard(blockDef.file || blockDef.src, blockDef.title, caption);
    return makeElement('div', {
      className: 'dr-media-block-wrap dr-image-single-wrap',
      style: { margin: '18px 0', display: 'flex', flexDirection: 'column', alignItems: 'center' }
    }, [card]);
  }

  _renderImageGroupBlock(blockDef) {
    const isGrid4 = blockDef.layout === 'grid-4';
    const grid = makeElement('div', {
      className: 'dr-media-block-wrap dr-image-group-wrap',
      style: {
        display: 'grid',
        gridTemplateColumns: isGrid4 ? 'repeat(2, 1fr)' : 'repeat(auto-fit, minmax(280px, 1fr))',
        gap: '16px',
        margin: '18px 0',
        width: '100%'
      }
    });

    (blockDef.images || []).forEach(img => {
      grid.appendChild(this._createThumbCard(img.file || img.src, img.title, img.caption));
    });

    return grid;
  }

  _createThumbCard(fileName, title = '', caption = '') {
      const spaProj = globalThis._lunoSpaHostContext?.activeProject || null;
      const prefix = (spaProj && !fileName.startsWith('http') && !fileName.startsWith('../')) ? `../${spaProj}/` : '';
      const fullPath = fileName.startsWith('http') ? fileName : `${prefix}images/${fileName}`;
      const thumbPath = fileName.startsWith('http') ? fileName : `${prefix}images/thumbs/${fileName}`;

      const card = makeElement('div', {
        className: 'dr-thumb-card',
        style: {
          borderRadius: '8px',
          overflow: 'hidden',
          border: '1px solid var(--dr-border)',
          background: 'var(--dr-card-bg)',
          cursor: 'zoom-in',
          transition: 'transform 0.18s ease, box-shadow 0.18s ease',
          boxShadow: '0 4px 16px rgba(0,0,0,0.1)'
        }
      });

      const img = makeElement('img', {
        src: thumbPath,
        alt: title || fileName,
        loading: 'lazy',
        style: { width: '100%', height: 'auto', display: 'block', objectFit: 'cover', aspectRatio: '16/10' }
      });

      img.onerror = () => { img.src = fullPath; };

      card.addEventListener('click', (e) => {
        e.stopPropagation();
        this.showLightbox(fullPath, title || caption);
      });

      card.appendChild(img);

      if (title || caption) {
        const metaBox = makeElement('div', { style: { padding: '8px 12px', fontSize: '0.78rem', color: 'var(--dr-text-subtle)' } });
        if (title) metaBox.appendChild(makeElement('div', { style: { fontWeight: '700', color: 'var(--dr-text)' } }, title));
        if (caption) metaBox.appendChild(makeElement('div', { style: { fontStyle: 'italic', marginTop: '2px' } }, caption));
        card.appendChild(metaBox);
      }

      return card;
    }
  showLightbox(imagePath, captionText = '') {
    const existing = document.querySelector('.dr-lightbox-popout');
    if (existing) existing.remove();

    const backdrop = makeElement('div', {
      className: 'dr-lightbox-popout',
      style: {
        position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
        backgroundColor: 'rgba(5, 8, 15, 0.92)', backdropFilter: 'blur(14px)',
        zIndex: 100000, display: 'flex', flexDirection: 'column',
        justifyContent: 'center', alignItems: 'center', cursor: 'zoom-out'
      }
    });

    const img = makeElement('img', {
      src: imagePath,
      style: {
        maxWidth: '92vw', maxHeight: '85vh', objectFit: 'contain',
        borderRadius: '8px', boxShadow: '0 20px 60px rgba(0,0,0,0.8), 0 0 0 1px rgba(255,255,255,0.1)'
      }
    });

    backdrop.appendChild(img);

    if (captionText) {
      backdrop.appendChild(makeElement('div', {
        style: {
          marginTop: '12px', color: '#cbd5e1', fontSize: '0.88rem',
          fontFamily: 'var(--dr-font-sans)', maxWidth: '680px', textAlign: 'center'
        }
      }, captionText));
    }

    const close = () => {
      backdrop.remove();
      window.removeEventListener('keydown', keyHandler);
    };

    const keyHandler = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', keyHandler);
    backdrop.addEventListener('click', close);

    document.body.appendChild(backdrop);
  }

  _renderYouTubeBlock(blockDef) {
    const videoId = blockDef.videoId || this._extractYouTubeId(blockDef.url);
    const startTime = blockDef.start || blockDef.time || 0;
    const title = blockDef.title || 'Video Reference';
    const caption = blockDef.caption || '';

    const wrap = makeElement('div', {
      className: 'dr-media-block-wrap dr-youtube-wrap',
      style: { margin: '24px 0', width: '100%' }
    });

    const frameContainer = makeElement('div', {
      className: 'dr-video-container',
      style: {
        position: 'relative',
        width: '100%',
        paddingTop: '56.25%',
        backgroundColor: '#070a13',
        borderRadius: '10px',
        overflow: 'hidden',
        border: '1.5px solid var(--dr-border)',
        boxShadow: '0 8px 30px rgba(0, 0, 0, 0.4)',
        cursor: 'pointer'
      }
    });

    // Lazy Thumbnail
    const posterUrl = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
    const posterImg = makeElement('img', {
      src: posterUrl,
      alt: title,
      style: {
        position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
        objectFit: 'cover', opacity: '0.85', transition: 'opacity 0.2s, transform 0.2s'
      }
    });
    posterImg.onerror = () => { posterImg.src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`; };

    // Glowing Cyber Play Button
    const playButton = makeElement('div', {
      className: 'dr-video-play-btn',
      style: {
        position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
        width: '68px', height: '48px', backgroundColor: 'rgba(15, 23, 42, 0.85)',
        backdropFilter: 'blur(8px)', border: '1.5px solid var(--cad-cyan, #00f2fe)',
        borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: '0 0 20px rgba(0, 242, 254, 0.4)', transition: 'all 0.18s ease'
      }
    }, [
      makeElement('span', { style: { color: '#ffffff', fontSize: '20px', marginLeft: '3px' } }, '▶')
    ]);

    if (startTime > 0) {
      const timeBadge = makeElement('div', {
        style: {
          position: 'absolute', bottom: '12px', right: '12px',
          background: 'rgba(0,0,0,0.85)', color: '#00f2fe', padding: '3px 8px',
          borderRadius: '6px', fontSize: '11px', fontFamily: 'var(--dr-font-mono)', fontWeight: 'bold'
        }
      }, `Starts @ ${Math.floor(startTime / 60)}:${String(startTime % 60).padStart(2, '0')}`);
      frameContainer.appendChild(timeBadge);
    }

    // Click-to-Play Activation
    frameContainer.addEventListener('click', () => {
      frameContainer.innerHTML = '';
      const iframe = makeElement('iframe', {
        src: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&start=${startTime}&rel=0`,
        title: title,
        style: {
          position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
          border: 'none'
        },
        allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture',
        allowFullscreen: 'true'
      });
      frameContainer.appendChild(iframe);
    });

    frameContainer.appendChild(posterImg);
    frameContainer.appendChild(playButton);
    wrap.appendChild(frameContainer);

    if (title || caption) {
      wrap.appendChild(makeElement('div', {
        style: { marginTop: '8px', fontSize: '0.82rem', color: 'var(--dr-text-subtle)', textAlign: 'center', fontStyle: 'italic' }
      }, caption ? `${title} — ${caption}` : title));
    }

    return wrap;
  }

  _extractYouTubeId(url) {
    if (!url) return '';
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
    return match ? match[1] : url;
  }

  _renderLinkCardBlock(blockDef) {
    const url = blockDef.url || '#';
    const title = blockDef.title || url;
    let site = blockDef.site || '';
    if (!site && url.startsWith('http')) {
      try {
        site = new URL(url).hostname.replace('www.', '');
      } catch(e) {
        site = 'Link';
      }
    }
    const snippet = blockDef.snippet || blockDef.description || '';
    const badge = blockDef.badge || 'Reference';

    return makeElement('div', {
      className: 'dr-media-block-wrap dr-link-card-wrap',
      style: { margin: '20px 0' }
    }, [
      makeElement('a', {
        href: url,
        target: '_blank',
        rel: 'noopener noreferrer',
        style: {
          display: 'flex', flexDirection: 'column', gap: '6px',
          padding: '16px 20px', borderRadius: '10px',
          background: 'var(--dr-card-bg)', border: '1px solid var(--dr-border)',
          textDecoration: 'none', transition: 'all 0.16s ease',
          boxShadow: '0 4px 14px rgba(0,0,0,0.06)'
        },
        onmouseenter: (e) => {
          e.currentTarget.style.borderColor = 'var(--cad-cyan, #00f2fe)';
          e.currentTarget.style.transform = 'translateY(-2px)';
        },
        onmouseleave: (e) => {
          e.currentTarget.style.borderColor = 'var(--dr-border)';
          e.currentTarget.style.transform = 'none';
        }
      }, [
        makeElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
          makeElement('span', {
            style: {
              fontSize: '0.68rem', fontWeight: '800', textTransform: 'uppercase',
              letterSpacing: '0.08em', color: 'var(--cad-cyan, #00f2fe)',
              background: 'rgba(0, 242, 254, 0.08)', padding: '2px 8px', borderRadius: '12px'
            }
          }, `🔗 ${site} • ${badge}`),
          makeElement('span', { style: { fontSize: '0.8rem', color: 'var(--dr-muted)' } }, '↗')
        ]),
        makeElement('strong', { style: { fontSize: '1.05rem', color: 'var(--dr-text)', marginTop: '2px' } }, title),
        snippet ? makeElement('p', { style: { fontSize: '0.85rem', color: 'var(--dr-text-subtle)', margin: 0, lineHeight: '1.45' } }, snippet) : null
      ])
    ]);
  }

  static _renderTestBanner(note, onClick) {
      return makeElement('div', {
        className: 'dr-attached-notes-banner test-ready',
        style: {
          background: 'rgba(192, 132, 252, 0.12)',
          border: '1.5px solid #c084fc',
          boxShadow: '0 0 14px rgba(192, 132, 252, 0.35)',
          borderRadius: '6px',
          padding: '6px 12px',
          marginTop: '8px',
          color: '#e2e8f0',
          fontSize: '11px',
          fontFamily: 'monospace',
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        },
        onclick: onClick
      }, [
        makeElement('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' } }, [
          makeElement('span', { style: { fontSize: '13px' } }, '🧪'),
          makeElement('strong', { style: { color: '#d2a8ff' } }, 'Test Directive:'),
          makeElement('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, 
            note.testInstructions || 'Patch ready for live verification.'
          )
        ]),
        makeElement('span', { style: { color: '#00f2fe', fontWeight: 'bold' } }, 'Test & Verify ➔')
      ]);
    }

  _htmlToMarkdown(html) {
      if (!html) return '';
      let md = String(html);

      // Convert blockquotes
      md = md.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (m, c) => {
        const clean = c.replace(/<p[^>]*>/gi, '').replace(/<\/p>/gi, '\n');
        return '\n> ' + clean.trim().split('\n').map(l => l.trim()).filter(Boolean).join('\n> ') + '\n\n';
      });

      // Convert headings
      md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n\n');
      md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n\n');
      md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n\n');

      // Convert lists
      md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1');
      md = md.replace(/<\/ul>|<\/ol>/gi, '\n\n');

      // Formatting tags
      md = md.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**');
      md = md.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*');
      md = md.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$2`');

      // Paragraphs and linebreaks
      md = md.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '\n$1\n\n');
      md = md.replace(/<br\s*[\/]?>/gi, '\n');

      // Strip any remaining markup tags
      md = md.replace(/<[^>]+>/g, '');

      // Entity decoding
      md = md.replace(/&nbsp;/g, ' ')
             .replace(/&amp;/g, '&')
             .replace(/&lt;/g, '<')
             .replace(/&gt;/g, '>')
             .replace(/&quot;/g, '"')
             .replace(/&#39;/g, "'");

      return md.replace(/\n{3,}/g, '\n\n').trim();
    }

  generatePageMarkdown(pageDef) {
      if (!pageDef) return '';
      const doc = pageDef.docClass ? pageDef.docClass() : null;
      if (!doc) return '';

      const dossierId = this.options.dossierId || this.brandTitle;
      const syncNotes = this._getSyncNotesForPage(dossierId, pageDef.id);
      const emittedNoteIds = new Set();
      const meta = doc.getMeta ? doc.getMeta() : { title: pageDef.title };
      const manifest = doc.manifest ? doc.manifest() : [];
      const lines = [`# ${meta.title || pageDef.title}`];

      if (meta.kicker) lines.push(`*${meta.kicker}*`);
      if (meta.subtitle) lines.push(`> *${meta.subtitle}*`);
      lines.push('');

      if (meta.sensitive && typeof SensitiveContextGate !== 'undefined' && !SensitiveContextGate.isUnlocked()) {
        const summary = meta.sensitiveSummary ? ` ${meta.sensitiveSummary}` : '';
        lines.push(`> 🔒 **[${meta.sensitiveLabel || meta.title} — Protected Layer]**${summary} (Unlock in app to view or export full details)`, '');
        return lines.join('\n');
      }

      const appendBlockNotes = (blockId) => {
        const blockNotes = syncNotes.byBlock[blockId];
        if (!blockNotes || blockNotes.length === 0) return;
        lines.push(`> **📝 Author Note(s) on \`${blockId}\`:**`);
        blockNotes.forEach(n => {
          emittedNoteIds.add(n.id);
          lines.push(`> - ${this._formatNoteLine(n)}`);
        });
        lines.push('');
      };

      manifest.forEach((sec) => {
        if (sec.title) {
          lines.push(`## ${sec.title}`);
          if (sec.partLabel) lines.push(`*${sec.partLabel}*`);
          lines.push('');
        }
        if (sec.sensitive && typeof SensitiveContextGate !== 'undefined' && !SensitiveContextGate.isUnlocked()) {
          const summary = sec.sensitiveSummary ? ` ${sec.sensitiveSummary}` : '';
          lines.push(`> 🔒 **[${sec.sensitiveLabel || sec.title} — Protected Section]**${summary} (Unlock in app to view or export full details)`, '');
          return;
        }
        (sec.blocks || []).forEach((b) => {
          if (b.sensitive && typeof SensitiveContextGate !== 'undefined' && !SensitiveContextGate.isUnlocked()) {
            const summary = b.sensitiveSummary ? ` ${b.sensitiveSummary}` : '';
            lines.push(`> 🔒 **[${b.sensitiveLabel || 'Protected Family / Conflict Context'} — Locked]**${summary} (Unlock in app to include details)`, '');
            appendBlockNotes(b.id);
            return;
          }
          let blockText = null;
          if (this.documentEditor) {
            const ov = this.documentEditor.getOverride(pageDef.id, b.id, dossierId);
            if (ov) blockText = Array.isArray(ov.text) ? ov.text.join('\n\n') : ov.text;
          }
          if (b.type === 'component') {
            const compMd = this._componentMarkdown(b.component);
            if (compMd) lines.push(compMd, '');
            appendBlockNotes(b.id);
            return;
          }
          if (!blockText) {
            const htmlContent = this.resolveHtmlBlockContent(pageDef.id, b.id);
            if (htmlContent) blockText = this._htmlToMarkdown(htmlContent);
            else if (typeof doc[b.id] === 'function') {
              const rawVal = doc[b.id]();
              blockText = (Array.isArray(rawVal) ? rawVal : [rawVal]).map(item => this._htmlToMarkdown(item)).join('\n\n');
            }
          }
          if (blockText) {
            if (b.semiSensitive) {
              lines.push(`### ${b.semiSensitiveLabel || 'Additional Context & Conversation Background'}`, blockText.trim(), '');
            } else if (b.type === 'quote') lines.push(`> "${blockText.trim()}"`, '');
            else if (b.type === 'sidebar') lines.push(`> **${b.kicker ? b.kicker + ': ' : ''}${b.title || 'Note'}**`, '>', ...blockText.trim().split('\n').map(l => `> ${l}`), '');
            else lines.push(blockText.trim(), '');
          }
          appendBlockNotes(b.id);
        });
      });

      const unemitted = syncNotes.all.filter(n => !emittedNoteIds.has(n.id));
      if (unemitted.length > 0) {
        lines.push('### 📝 Additional In-Situ Element Notes');
        unemitted.forEach(n => {
          lines.push(`- **Target \`${n.blockId}\`**${n.xpath ? ` (\`${n.xpath}\`)` : ''}: ${n.text}`);
          if (n.blockPreview) lines.push(`  > ${n.blockPreview.replace(/\n+/g, ' ').trim()}`);
        });
        lines.push('');
      }
      return lines.join('\n');
    }
  generateFullMarkdown() {
      const chapters = [];
      this.pages.forEach((pageDef) => {
        const pageMd = this.generatePageMarkdown(pageDef);
        if (pageMd && pageMd.trim()) {
          chapters.push(pageMd.trim());
        }
      });
      return chapters.join('\n\n---\n\n');
    }

  _getSyncNotesForPage(dossierId, pageId) {
      const res = { byBlock: {}, all: [] };
      const ItemNotes = this.itemNotes || globalThis.DocumentItemNotes || globalThis.CadPlanItemNotes;
      if (!ItemNotes || typeof ItemNotes.getLocalMap !== 'function') return res;

      const map = ItemNotes.getLocalMap();
      Object.values(map).forEach(arr => {
        if (!Array.isArray(arr)) return;
        arr.forEach(n => {
          if (!n || n.status === 'resolved') return;
          if (dossierId && n.dossierId && n.dossierId !== dossierId) return;
          if (pageId && n.pageId !== pageId) return;
          res.all.push(n);
          const key = n.enclosingBlockId || n.blockId;
          res.byBlock[key] = res.byBlock[key] || [];
          res.byBlock[key].push(n);
        });
      });
      return res;
    }

  static exportContainerMarkdown(container, options = {}) {
        if (!container) return '';
        const dossierId = options.dossierId || 'Dossier';
        const pageId = options.pageId || 'main';
        const title = options.title || `${dossierId} (${pageId})`;

        const ItemNotes = options.itemNotesClass || globalThis.DocumentItemNotes || globalThis.CadPlanItemNotes;
        const notesByBlock = {};
        const allPageNotes = [];
        if (ItemNotes && typeof ItemNotes.getLocalMap === 'function') {
          const map = ItemNotes.getLocalMap();
          Object.values(map).forEach(arr => {
            if (!Array.isArray(arr)) return;
            arr.forEach(n => {
              if (!n || n.status === 'resolved') return;
              if (n.dossierId && n.dossierId !== dossierId) return;
              if (n.pageId && n.pageId !== pageId) return;
              allPageNotes.push(n);
              const k = n.enclosingBlockId || n.blockId;
              notesByBlock[k] = notesByBlock[k] || [];
              notesByBlock[k].push(n);
            });
          });
        }

        const emittedNoteIds = new Set();
        const lines = [`# ${title}`, ''];

        const extractCleanText = (el) => {
          const clone = el.cloneNode(true);
          clone.querySelectorAll('.dr-universal-gutter, .dr-attached-notes-banner, .dr-xpath-note-pill, [data-style-exclude]').forEach(n => n.remove());
          return (clone.textContent || '').replace(/\s+/g, ' ').trim();
        };

        const blocks = container.querySelectorAll('[data-block-id]');
        if (blocks.length > 0) {
          blocks.forEach(b => {
            const blockId = b.getAttribute('data-block-id');
            const heading = b.querySelector('h1, h2, h3, h4, strong');
            const txt = extractCleanText(b);
            if (txt) {
              if (heading) {
                const hText = extractCleanText(heading);
                lines.push(`## ${hText}`);
                const body = txt.startsWith(hText) ? txt.slice(hText.length).trim() : txt;
                if (body) lines.push(body);
              } else {
                lines.push(txt);
              }
              lines.push('');
            }

            const attached = notesByBlock[blockId];
            if (attached && attached.length > 0) {
              lines.push(`> **📝 Author Note(s) on \`${blockId}\`:**`);
              attached.forEach(n => {
                emittedNoteIds.add(n.id);
                lines.push(`> - ${n.text}`);
              });
              lines.push('');
            }
          });
        } else {
          container.querySelectorAll('h1, h2, h3, h4, p, blockquote, li').forEach(el => {
            if (el.closest('.dr-universal-gutter, .dr-attached-notes-banner, [data-style-exclude]')) return;
            const txt = extractCleanText(el);
            if (!txt) return;
            const tag = el.tagName.toLowerCase();
            if (tag === 'h1') lines.push(`# ${txt}`, '');
            else if (tag === 'h2') lines.push(`## ${txt}`, '');
            else if (tag === 'h3' || tag === 'h4') lines.push(`### ${txt}`, '');
            else if (tag === 'blockquote') lines.push(`> ${txt}`, '');
            else if (tag === 'li') lines.push(`- ${txt}`);
            else lines.push(txt, '');
          });
        }

        const remaining = allPageNotes.filter(n => !emittedNoteIds.has(n.id));
        if (remaining.length > 0) {
          lines.push(`## 📝 Additional In-Situ Element Notes (${remaining.length})`, '');
          remaining.forEach(n => {
            lines.push(`- **Target \`${n.blockId}\`**${n.xpath ? ` (\`${n.xpath}\`)` : ''}: ${n.text}`);
            if (n.blockPreview) {
              lines.push(`  > ${n.blockPreview.replace(/\n+/g, ' ').trim()}`);
            }
          });
          lines.push('');
        }

        return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      }

  static openContainerExportDialog(container, options = {}) {
        const md = DocumentReader.exportContainerMarkdown(container, options);
        const dossierId = options.dossierId || 'Dossier';
        const pageId = options.pageId || 'main';

        const wrap = makeElement('div', {
          style: {
            display: 'flex', flexDirection: 'column', gap: '12px', padding: '4px',
            color: '#f8fafc', fontFamily: 'system-ui, -apple-system, sans-serif'
          }
        });

        const info = makeElement('div', {
          style: { fontSize: '12px', color: '#94a3b8' }
        }, `Includes active in-situ text edits and all attached Living Directives / notes for [${dossierId}/${pageId}].`);

        const textarea = makeElement('textarea', {
          spellcheck: 'false',
          style: {
            width: '100%', height: '380px', background: '#070a13', color: '#e2e8f0',
            border: '1.5px solid #1e293b', borderRadius: '8px', padding: '12px',
            fontFamily: 'ui-monospace, monospace', fontSize: '11.5px', lineHeight: '1.55',
            resize: 'vertical', outline: 'none', boxSizing: 'border-box'
          }
        });
        textarea.value = md;

        const copyBtn = makeElement('button', {
          className: 'dr-nav-btn primary',
          style: { padding: '7px 16px', fontSize: '12px', fontWeight: 'bold' },
          onclick: () => {
            navigator.clipboard.writeText(textarea.value).then(() => {
              copyBtn.textContent = '✓ Copied Markdown + Notes!';
              setTimeout(() => { copyBtn.textContent = '📋 Copy Markdown + Notes'; }, 1800);
            });
          }
        }, '📋 Copy Markdown + Notes');

        const dlBtn = makeElement('button', {
          className: 'dr-nav-btn',
          style: { padding: '7px 14px', fontSize: '12px', color: '#00f2fe', borderColor: '#00f2fe66' },
          onclick: () => {
            const blob = new Blob([textarea.value], { type: 'text/markdown;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${dossierId}_${pageId}.md`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
          }
        }, '💾 Download .md');

        const footer = makeElement('div', {
          style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' }
        }, [dlBtn, copyBtn]);

        wrap.append(info, textarea, footer);

        if (typeof UITools !== 'undefined' && typeof UITools.makeDialog === 'function') {
          return UITools.makeDialog({
            title: `📤 Export Markdown + Notes [${dossierId}/${pageId}]`,
            size: [720, 520],
            position: [Math.max(16, Math.floor((window.innerWidth - 720) / 2)), 50],
            contentElement: wrap,
            appendTo: document.body
          });
        }
        navigator.clipboard?.writeText(md);
        return null;
      }

  _buildBlockHoverPill(blockId, wrapper, doc, includeEdit = true, overrideText = null) {
      const DocEditor = this.documentEditor;
      const dossierId = this.options.dossierId || this.brandTitle;
      const pill = makeElement('div', { className: 'dr-hover-action-pill' });

      if (overrideText) {
        pill.appendChild(makeElement('span', { style: { fontSize: '9px', color: '#f59e0b', fontWeight: 'bold', marginRight: '4px' } }, 'Edited'));
      }

      pill.appendChild(makeElement('button', {
        className: 'dr-pill-btn dr-gutter-note-btn', id: `btn-note-${blockId}`,
        title: 'Expand inline Comments below this block',
        onclick: (e) => {
          e.stopPropagation();
          const preview = (wrapper.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180);
          DocumentReader.toggleInlineCommentSlot(wrapper, {
            dossierId,
            pageId: this.currentPageId,
            blockId,
            blockPreview: preview,
            forceOpen: true,
            startComposing: true
          });
        }
      }, '💬 Comment'));

      if (typeof PartialDocumentEngine !== 'undefined') {
        const isPicked = PartialDocumentEngine.isBlockExplicitlySelected(dossierId, this.currentPageId, blockId);
        pill.appendChild(makeElement('button', {
          className: `dr-pill-btn dr-partial-block-btn ${isPicked ? 'has-notes' : ''}`,
          'data-partial-block': blockId,
          title: 'Add or remove this specific block in your Global Partial Composition',
          onclick: (e) => {
            e.stopPropagation();
            PartialDocumentEngine.toggleBlock(dossierId, this.currentPageId, blockId);
          }
        }, isPicked ? '🧩 In Partial ✓' : '🧩 +Partial'));
      }

      if (includeEdit) {
        pill.appendChild(makeElement('button', {
          className: 'dr-pill-btn', title: 'Edit In-Situ [Double-Click]',
          onclick: (e) => { e.stopPropagation(); if (DocEditor) DocEditor.openBlockEditor(this.currentPageId, blockId, doc, () => this.renderCurrentDocument(), this); }
        }, '✎ Edit'));
      }

      pill.appendChild(makeElement('button', {
        className: 'dr-pill-btn', title: 'Copy direct anchor link',
        onclick: (e) => { e.stopPropagation(); this.copyAnchorLink(this.currentPageId, blockId, e.currentTarget); }
      }, '🔗'));

      return pill;
    }
  _getSummariesClass() {
    if (this.options.summariesClass) return this.options.summariesClass;
    const dId = this.options.dossierId || '';
    if (dId === 'Opus' && globalThis.OpusSummaries) return globalThis.OpusSummaries;
    if (dId === 'HomeSetup' && globalThis.HomeSummaries) return globalThis.HomeSummaries;
    return globalThis[`${dId}Summaries`] || null;
  }

  _renderChapterSummaryCard() {
    const sumCls = this._getSummariesClass();
    const summary = sumCls && typeof sumCls.get === 'function' ? sumCls.get(this.currentPageId) : null;
    if (!summary) return null;

    return makeElement('div', {
      className: 'dr-chapter-summary-card',
      'data-block-id': `summary_${this.currentPageId}`,
      style: {
        margin: '0 0 28px 0',
        padding: '14px 18px',
        background: 'rgba(0, 242, 254, 0.05)',
        border: '1px solid rgba(0, 242, 254, 0.28)',
        borderLeft: '4px solid #00f2fe',
        borderRadius: '0 10px 10px 0',
        fontFamily: 'var(--dr-font-sans)'
      }
    }, [
      makeElement('div', { style: { fontSize: '0.7rem', fontWeight: '800', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#00f2fe', marginBottom: '6px' } }, '🧭 At a Glance & What Follows'),
      makeElement('p', { style: { margin: '0 0 6px 0', fontSize: '0.92rem', lineHeight: '1.55', color: 'var(--dr-text)' } }, summary.tldr),
      summary.whatsNext ? makeElement('p', { style: { margin: '0', fontSize: '0.84rem', lineHeight: '1.45', color: 'var(--dr-text-subtle)', fontStyle: 'italic' } }, `Next: ${summary.whatsNext}`) : null
    ]);
  }

  _formatNoteLine(n) {
    const ts = n.timestamp ? new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    const sub = (n.enclosingBlockId && n.blockId !== n.enclosingBlockId) ? ` on \`<${n.tagName || 'el'}>\`` : '';
    const excerpt = n.blockPreview ? ` [excerpt: "${n.blockPreview.replace(/\s+/g, ' ').trim().slice(0, 90)}"]` : '';
    return `${ts ? `(${ts}${sub}) ` : ''}${n.text}${excerpt}`;
  }

  _componentMarkdown(componentName) {
    const map = {
      OpusEconomicImpactComponent: '### Public Google Search Verification & Economic Attribution\n- Unprimed Google Search attributes $1.2B to $5.54B+ of Bentley Systems market cap to Rob Brown (US Patent #5,754,182).',
      OpusRouterComponent: '### Interactive 4-Quadrant Tiered Knowledge Router\n- Catalogs 11 interconnected projects across Quadrants I–IV with Tier 0–3 context depth.',
      OpusConvergenceStepperLab: '### 4-Turn Blind Query Sifting Stepper\n- Tracks AI convergence from surface PR noise (Cortesi/Ray/Barry) to Rob Brown (Turn 4).',
      HomeFleetVisualizer: '### Interactive Fleet Topology Map\n- Mac Mini (`10.0.0.226:8080`) ↔ Ubuntu (`10.0.0.245:8080`) ↔ Windows Rig ↔ Mobile Nodes ↔ GitHub Pages & Supabase.',
      HomeHandoffComponent: '### Master Opus Router & Fleet Git Synchronizer\n- Provides 1-tap Fleet Git Sync, remote node probe, and fresh-thread handoff dispatch.',
      HomeDictationStudioComponent: '### Universal Speech & Dictation Studio\n- Live testbed for `DictationWidget.attach()`, 26-section `DictationDocs`, and sub-apps.'
    };
    return map[componentName] || '';
  }

  generateNotesBundleMarkdown() {
    const dossierId = this.options.dossierId || this.brandTitle;
    const lines = [`# 📝 Attached Notes & Document References — ${dossierId}`, ''];
    const isLocked = typeof SensitiveContextGate !== 'undefined' && !SensitiveContextGate.isUnlocked();
    let totalCount = 0;

    this.pages.forEach((pageDef) => {
      const syncNotes = this._getSyncNotesForPage(dossierId, pageDef.id);
      if (!syncNotes.all.length) return;

      const doc = pageDef.docClass ? pageDef.docClass() : null;
      const manifest = doc?.manifest ? doc.manifest() : [];
      const blockToSec = {};
      const sensitiveBlocks = new Set();
      manifest.forEach(sec => (sec.blocks || []).forEach(b => {
        blockToSec[b.id] = sec.title || sec.section || '';
        if (b.sensitive) sensitiveBlocks.add(b.id);
      }));

      lines.push(`## Chapter: ${pageDef.title} (\`${pageDef.id}\`)`);
      syncNotes.all.forEach((n, idx) => {
        totalCount++;
        const refBlock = n.enclosingBlockId || n.blockId;
        const secName = blockToSec[refBlock] || 'Page Element';
        const hideExcerpt = isLocked && sensitiveBlocks.has(refBlock);
        lines.push(`${idx + 1}. **Section:** *${secName}* • **Block:** \`${refBlock}\`${n.blockId !== refBlock ? ` → \`<${n.tagName || 'el'}>\`` : ''}`);
        if (n.xpath) lines.push(`   - **XPath:** \`${n.xpath}\``);
        if (n.blockPreview && !hideExcerpt) lines.push(`   - **Referenced Text:** > ${n.blockPreview.replace(/\s+/g, ' ').trim().slice(0, 180)}`);
        else if (hideExcerpt) lines.push(`   - **Referenced Text:** > [Protected Context — Locked]`);
        lines.push(`   - **Note:** ${n.text}`);
      });
      lines.push('');
    });

    if (totalCount === 0) return `# No active notes attached in ${dossierId}.`;
    return lines.join('\n').trim();
  }
  copyNotesBundle(btnEl = null) {
    const md = this.generateNotesBundleMarkdown();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(md).then(() => {
        if (btnEl) {
          const orig = btnEl.textContent;
          btnEl.textContent = '✓ Notes Copied!';
          setTimeout(() => { btnEl.textContent = orig; }, 1800);
        } else {
          alert('✓ Copied all notes + document references to clipboard!');
        }
      });
    } else {
      prompt('Copy notes markdown:', md);
    }
  }

  static copyContainerNotesBundle(options = {}, btnEl = null) {
    const dossierId = options.dossierId || 'Dossier';
    const ItemNotes = options.itemNotesClass || globalThis.DocumentItemNotes || globalThis.CadPlanItemNotes;
    const map = (ItemNotes && typeof ItemNotes.getLocalMap === 'function') ? ItemNotes.getLocalMap() : {};
    const notes = [];

    Object.values(map).forEach(arr => {
      if (!Array.isArray(arr)) return;
      arr.forEach(n => {
        if (!n || n.status === 'resolved') return;
        if (n.dossierId && n.dossierId !== dossierId) return;
        notes.push(n);
      });
    });

    const md = notes.length === 0
      ? `# No active notes attached in ${dossierId}.`
      : [`# 📝 Attached Notes & References — ${dossierId}`, ''].concat(
          notes.map((n, i) => {
            const loc = n.enclosingBlockId ? `${n.enclosingBlockId} → <${n.tagName || 'el'}>` : n.blockId;
            const excerpt = n.blockPreview ? `\n   - **Excerpt:** > ${n.blockPreview.replace(/\s+/g, ' ').trim().slice(0, 160)}` : '';
            return `${i + 1}. **Page:** \`${n.pageId}\` • **Target:** \`${loc}\`${n.xpath ? ` (\`${n.xpath}\`)` : ''}${excerpt}\n   - **Note:** ${n.text}`;
          })
        ).join('\n');

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(md).then(() => {
        if (btnEl) {
          const orig = btnEl.textContent;
          btnEl.textContent = '✓ Notes Copied!';
          setTimeout(() => { btnEl.textContent = orig; }, 1800);
        }
      });
    }
    return md;
  }

  static areInlineCommentsVisible() {
      try { return localStorage.getItem('dr_inline_comments_visible') !== 'false'; }
      catch (e) { return true; }
    }

  static setInlineCommentsVisible(val) {
      try { localStorage.setItem('dr_inline_comments_visible', val ? 'true' : 'false'); } catch (e) {}
    }

  static getThreadId(dossierId, pageId, blockId) {
      return `doc_${dossierId}_${pageId}_${blockId}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    }

  static async toggleInlineCommentSlot(targetEl, options = {}) {
      if (!targetEl) return null;
      if (typeof LunoLoader !== 'undefined' && typeof LunoLoader.ensureCommentsLoaded === 'function') {
        await LunoLoader.ensureCommentsLoaded();
      }

      const dossierId = options.dossierId || 'Document';
      const pageId = options.pageId || 'overview';
      const blockId = options.blockId || 'block';
      const threadId = options.threadId || DocumentReader.getThreadId(dossierId, pageId, blockId);

      const existing = targetEl.querySelector(`:scope > .dr-inline-comments-slot[data-thread-id="${threadId}"]`) ||
                       (targetEl.nextElementSibling?.classList?.contains('dr-inline-comments-slot') && targetEl.nextElementSibling.getAttribute('data-thread-id') === threadId ? targetEl.nextElementSibling : null);

      if (existing && !options.forceOpen) {
        existing.remove();
        return null;
      }

      if (existing) {
        const ta = existing.querySelector('.comment-input');
        if (ta) ta.focus();
        else {
          const postBtn = existing.querySelector('.post-comment-button');
          if (postBtn && options.startComposing) postBtn.click();
        }
        existing.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return existing;
      }

      return await DocumentReader.mountInlineCommentSlot(targetEl, {
        ...options,
        dossierId,
        pageId,
        blockId,
        threadId
      });
    }

  static async mountInlineCommentSlot(targetEl, options = {}) {
        if (!targetEl) return null;
        if (typeof LunoLoader !== 'undefined' && typeof LunoLoader.ensureCommentsLoaded === 'function') {
          await LunoLoader.ensureCommentsLoaded();
        }

        const dossierId = options.dossierId || 'Document';
        const pageId = options.pageId || 'overview';
        const blockId = options.blockId || 'block';
        const threadId = options.threadId || DocumentReader.getThreadId(dossierId, pageId, blockId);
        const isResolved = options.status === 'resolved';

        const slot = makeElement('div', {
          className: 'dr-inline-comments-slot',
          'data-thread-id': threadId,
          'data-style-exclude': 'true',
          'data-uco-ignore': 'true',
          style: {
            marginTop: '10px',
            marginBottom: '8px',
            borderRadius: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            width: '100%',
            gridColumn: '1 / -1',
            flexBasis: '100%'
          },
          onclick: (e) => e.stopPropagation()
        });

        const statusBtn = makeElement('button', {
          className: 'dr-nav-btn',
          style: {
            padding: '2px 8px',
            fontSize: '10px',
            color: isResolved ? '#f59e0b' : '#10b981',
            borderColor: isResolved ? 'rgba(245, 158, 11, 0.45)' : 'rgba(16, 185, 129, 0.45)'
          },
          onclick: async () => {
            if (typeof MockServerAPI !== 'undefined') {
              const next = isResolved ? 'active' : 'resolved';
              await MockServerAPI.getSharedInstance().setThreadStatus(threadId, next);
              if (next === 'resolved') slot.remove();
            }
          }
        }, isResolved ? '↺ Reopen' : '✓ Resolve');

        const headerStrip = makeElement('div', {
          style: {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '4px 10px',
            background: 'rgba(15, 23, 42, 0.9)',
            border: '1px solid rgba(0, 242, 254, 0.28)',
            borderRadius: '8px',
            fontFamily: 'var(--dr-font-mono, monospace)',
            fontSize: '10.5px',
            color: '#00f2fe',
            flexWrap: 'wrap',
            gap: '6px'
          }
        }, [
          makeElement('span', { style: { fontWeight: '700' } }, `💬 Comments • ${blockId}`),
          makeElement('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, [
            makeElement('button', {
              className: 'dr-nav-btn',
              style: { padding: '2px 8px', fontSize: '10px', color: '#d2a8ff', borderColor: 'rgba(192, 132, 252, 0.4)' },
              onclick: () => DocumentReader.openCommentsHub({ dossierId, focusThreadId: threadId })
            }, '🗂️ Hub'),
            statusBtn,
            makeElement('button', {
              className: 'dr-nav-btn',
              style: { padding: '2px 7px', fontSize: '10px', color: '#94a3b8' },
              title: 'Collapse inline comments box',
              onclick: () => slot.remove()
            }, '✕')
          ])
        ]);

        const mountBody = makeElement('div', { style: { width: '100%' } });
        slot.append(headerStrip, mountBody);

        const tag = targetEl.tagName;
        const isContainerLike = targetEl.classList?.contains('dr-block-wrapper') ||
          targetEl.hasAttribute('data-block-id') ||
          tag === 'LI' || tag === 'FIGURE' || tag === 'ASIDE' ||
          targetEl.classList?.contains('pt-card') ||
          targetEl.classList?.contains('pt-highlight-card') ||
          targetEl.classList?.contains('dr-thumb-card');

        if (isContainerLike) {
          targetEl.appendChild(slot);
        } else if (targetEl.parentElement) {
          const pStyle = window.getComputedStyle(targetEl.parentElement);
          if (pStyle.display === 'flex' && !pStyle.flexDirection.startsWith('column') && targetEl.parentElement.parentElement) {
            targetEl.parentElement.parentElement.insertBefore(slot, targetEl.parentElement.nextSibling);
          } else {
            targetEl.parentElement.insertBefore(slot, targetEl.nextSibling);
          }
        }

        if (typeof Comments !== 'undefined') {
          const cApp = new Comments();
          await cApp.init(mountBody, {
            threadId,
            inlineMode: true,
            showTitle: false,
            startComposing: Boolean(options.startComposing),
            threadMeta: {
              dossierId,
              pageId,
              blockId,
              enclosingBlockId: options.enclosingBlockId || null,
              blockPreview: options.blockPreview || '',
              xpath: options.xpath || null,
              tagName: options.tagName || null
            }
          });
          slot._commentsInstance = cApp;
        }

        return slot;
      }

  async _syncInlineCommentsForPage() {
        const dossierId = this.options.dossierId || this.brandTitle;
        const showInline = DocumentReader.areInlineCommentsVisible();

        if (typeof MockServerAPI === 'undefined') return;
        const allThreads = await MockServerAPI.getSharedInstance().getAllThreadsSummary(dossierId);
        const activeAll = allThreads.filter(t => t.status !== 'resolved');

        if (this.directivesNavBtn) {
          const totalMsgs = activeAll.reduce((acc, t) => acc + t.commentCount, 0);
          this.directivesNavBtn.textContent = totalMsgs > 0 ? `💬 Comments Hub (${totalMsgs})` : '💬 Comments Hub';
        }

        const pageThreads = activeAll.filter(t => t.pageId === this.currentPageId);
        const byBlock = new Map();
        pageThreads.forEach(t => {
          byBlock.set(t.blockId, t);
        });

        document.querySelectorAll('.dr-block-wrapper').forEach(wrapper => {
          const blockId = wrapper.getAttribute('data-block-id');
          if (!blockId) return;
          const t = byBlock.get(blockId);
          const pillBtn = wrapper.querySelector('.dr-gutter-note-btn');
          const existingSlot = wrapper.querySelector(':scope > .dr-inline-comments-slot');

          if (t) {
            wrapper.classList.add('has-attached-notes');
            if (pillBtn) {
              pillBtn.textContent = `💬 ${t.commentCount}`;
              pillBtn.classList.add('has-notes');
            }
            if (showInline && !existingSlot) {
              DocumentReader.mountInlineCommentSlot(wrapper, {
                dossierId,
                pageId: this.currentPageId,
                blockId,
                threadId: t.threadId,
                blockPreview: t.blockPreview,
                status: t.status
              });
            } else if (!showInline && existingSlot) {
              existingSlot.remove();
            }
          } else {
            wrapper.classList.remove('has-attached-notes');
            if (pillBtn) {
              pillBtn.textContent = '💬 Comment';
              pillBtn.classList.remove('has-notes');
            }
          }
        });

        if (!showInline) {
          if (this.articleContainer) {
            this.articleContainer.querySelectorAll('.dr-inline-comments-slot').forEach(el => el.remove());
          }
        } else if (typeof UniversalCommentsOverlay !== 'undefined' && this.articleContainer) {
          await UniversalCommentsOverlay.syncForContainer(this.articleContainer, {
            dossierId,
            pageId: this.currentPageId
          });
        }
      }
  async _syncCommentsUiState() {
      const dossierId = this.options.dossierId || this.brandTitle;
      if (typeof MockServerAPI === 'undefined') return;
      const allThreads = await MockServerAPI.getSharedInstance().getAllThreadsSummary(dossierId);
      const activeAll = allThreads.filter(t => t.status !== 'resolved');
      if (this.directivesNavBtn) {
        const totalMsgs = activeAll.reduce((acc, t) => acc + t.commentCount, 0);
        this.directivesNavBtn.textContent = totalMsgs > 0 ? `💬 Comments Hub (${totalMsgs})` : '💬 Comments Hub';
      }
    }

  static async openCommentsHub(options = {}) {
          if (typeof LunoLoader !== 'undefined' && typeof LunoLoader.ensureCommentsLoaded === 'function') {
            await LunoLoader.ensureCommentsLoaded();
          }

          const defaultDossier = options.dossierId || globalThis._activeDocumentReader?.options?.dossierId || null;
          const state = {
            scope: defaultDossier ? 'current' : 'all',
            statusFilter: 'active',
            query: '',
            promptMode: 'luno',
            selectedIds: new Set()
          };

          const wrap = makeElement('div', {
            style: {
              display: 'flex', flexDirection: 'column', gap: '12px', height: '100%',
              color: '#f8fafc', fontFamily: 'var(--dr-font-sans, system-ui, sans-serif)'
            }
          });

          const listCol = makeElement('div', {
            style: {
              flex: '1 1 320px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px',
              paddingRight: '4px', maxHeight: '380px'
            }
          });

          const previewArea = makeElement('textarea', {
            spellcheck: 'false',
            style: {
              flex: '1', minHeight: '220px', width: '100%', background: '#050811', color: '#e2e8f0',
              border: '1px solid #1e293b', borderRadius: '8px', padding: '10px 12px',
              fontFamily: 'ui-monospace, monospace', fontSize: '11.5px', lineHeight: '1.5',
              resize: 'vertical', outline: 'none', boxSizing: 'border-box'
            }
          });

          let allThreads = [];
          const buildCombinedPrompt = () => {
            const picked = allThreads.filter(t => state.selectedIds.has(t.threadId));
            if (picked.length === 0) {
              previewArea.value = '// Check one or more comment threads on the left to combine them into a prompt.';
              return;
            }

            if (state.promptMode === 'standard') {
              const lines = [
                '# Combined Document Comments & Questions',
                `Generated: ${new Date().toISOString()}`,
                '',
                'Below are selected comments and their exact document excerpts for review and discussion:',
                ''
              ];
              picked.forEach((t, idx) => {
                lines.push(`## ${idx + 1}. [${t.dossierId}] ${t.pageId} → ${t.blockId} (threadId: \`${t.threadId}\`)`);
                if (t.blockPreview) lines.push(`> **Document Context:** ${t.blockPreview.replace(/\n+/g, ' ').trim()}`);
                lines.push('');
                t.comments.forEach(c => {
                  const indent = '  '.repeat(c.depth || 0);
                  lines.push(`${indent}- **${c.authorName}** (\`commentId: ${c.id}\`): ${c.text}`);
                });
                lines.push('');
              });
              previewArea.value = lines.join('\n').trim();
            } else {
              const lines = [
                '# 🎯 LUNO LIVING COMMENTS DIRECTIVE BUNDLE',
                `Selected Threads: ${picked.length}`,
                'Integrate the relevant comments below directly into the matching documentation/source files.',
                'For ONLY the comments you actually address/integrate, emit `<!-- DELETE_COMMENTS: commentId1, commentId2 -->` (and/or `<!-- RESOLVE_THREADS: threadId1 -->`) inside your html response block so Luno deletes them automatically; leave any unaddressed comments untouched.',
                ''
              ];
              picked.forEach((t, idx) => {
                lines.push(`## ${idx + 1}. [${t.dossierId}] Page: \`${t.pageId}\` • Target: \`${t.blockId}\` • Thread: \`${t.threadId}\``);
                if (t.xpath) lines.push(`- **XPath:** \`${t.xpath}\``);
                if (t.blockPreview) lines.push(`> ${t.blockPreview.replace(/\n+/g, ' ').trim()}`);
                t.comments.forEach(c => {
                  const indent = '  '.repeat(c.depth || 0);
                  lines.push(`${indent}- **Comment (${c.authorName})** \`[commentId: ${c.id} | threadId: ${t.threadId}]\`: ${c.text}`);
                });
                lines.push('');
              });
              previewArea.value = lines.join('\n').trim();
            }
          };

          const loadAndRender = async () => {
            if (typeof MockServerAPI === 'undefined') return;
            const filter = state.scope === 'current' && defaultDossier ? defaultDossier : null;
            allThreads = await MockServerAPI.getSharedInstance().getAllThreadsSummary(filter);

            const visible = allThreads.filter(t => {
              if (state.statusFilter !== 'all' && t.status !== state.statusFilter) return false;
              if (!state.query) return true;
              const hay = `${t.dossierId} ${t.pageId} ${t.blockId} ${t.blockPreview} ${t.comments.map(c => c.text).join(' ')}`.toLowerCase();
              return hay.includes(state.query);
            });

            if (state.selectedIds.size === 0 && visible.length > 0) {
              visible.forEach(t => { if (t.status !== 'resolved') state.selectedIds.add(t.threadId); });
            }

            listCol.innerHTML = '';
            if (visible.length === 0) {
              listCol.appendChild(makeElement('div', {
                style: { padding: '24px', textAlign: 'center', color: '#64748b', fontStyle: 'italic', fontSize: '12px' }
              }, 'No matching comments found. Hover any heading, image, or paragraph and click "💬" to start a thread.'));
              buildCombinedPrompt();
              return;
            }

            visible.forEach(t => {
              const isChecked = state.selectedIds.has(t.threadId);
              const isRes = t.status === 'resolved';
              const chk = makeElement('input', {
                type: 'checkbox',
                checked: isChecked,
                style: { accentColor: '#00f2fe', cursor: 'pointer', marginTop: '3px' },
                onchange: () => {
                  if (chk.checked) state.selectedIds.add(t.threadId);
                  else state.selectedIds.delete(t.threadId);
                  buildCombinedPrompt();
                }
              });

              const firstTxt = t.comments[0]?.text || '';
              const card = makeElement('div', {
                style: {
                  background: isChecked ? 'rgba(0, 242, 254, 0.06)' : 'rgba(255,255,255,0.02)',
                  border: `1px solid ${isChecked ? 'rgba(0, 242, 254, 0.45)' : '#1e293b'}`,
                  borderLeft: `4px solid ${isRes ? '#64748b' : '#00f2fe'}`,
                  borderRadius: '8px', padding: '10px 12px', display: 'flex', gap: '10px', alignItems: 'flex-start'
                }
              }, [
                chk,
                makeElement('div', { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px' } }, [
                  makeElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } }, [
                    makeElement('strong', { style: { fontSize: '11px', color: '#00f2fe', fontFamily: 'monospace' } }, `[${t.dossierId}] ${t.pageId} / ${t.blockId}`),
                    makeElement('span', { style: { fontSize: '10px', color: isRes ? '#10b981' : '#94a3b8' } }, `${t.commentCount} msg • ${isRes ? 'Resolved' : 'Active'}`)
                  ]),
                  t.blockPreview ? makeElement('div', { style: { fontSize: '10.5px', color: '#64748b', fontStyle: 'italic', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, `"${t.blockPreview}"`) : null,
                  makeElement('div', { style: { fontSize: '12px', color: '#e2e8f0', lineHeight: '1.45' } }, firstTxt),
                  makeElement('div', { style: { display: 'flex', gap: '6px', marginTop: '4px', flexWrap: 'wrap' } }, [
                    makeElement('button', {
                      className: 'dr-nav-btn',
                      style: { padding: '2px 8px', fontSize: '10px', color: '#38bdf8' },
                      onclick: async () => {
                        const activeReader = options.reader || globalThis._activeDocumentReader;
                        const portalInst = globalThis._portalInstance || null;
                        if (activeReader && (!defaultDossier || t.dossierId === defaultDossier)) {
                          if (activeReader.currentPageId !== t.pageId) activeReader.switchPage(t.pageId);
                          setTimeout(() => activeReader.highlightTarget(t.blockId, t.xpath), 200);
                          dlg.close();
                        } else if (portalInst) {
                          dlg.close();
                          if (t.dossierId === 'Portal' && t.pageId === 'frontpage') {
                            await portalInst.goToFrontPage(true);
                            setTimeout(() => {
                              const target = document.querySelector(`[data-uco-id="${t.blockId}"], [data-block-id="${t.blockId}"]`);
                              target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }, 220);
                          } else if (t.dossierId === 'Portal') {
                            await portalInst.openInDocumentReader(t.pageId, true);
                            setTimeout(() => portalInst.reader?.highlightTarget(t.blockId, t.xpath), 260);
                          } else {
                            await portalInst.openProjectInPlace(t.dossierId, t.pageId, t.blockId, true);
                          }
                        } else {
                          window.open(`../${t.dossierId}/index.html#${t.pageId}/${t.blockId}`, '_blank');
                        }
                      }
                    }, '↗ Jump'),
                    makeElement('button', {
                      className: 'dr-nav-btn',
                      style: { padding: '2px 8px', fontSize: '10px', color: isRes ? '#f59e0b' : '#10b981' },
                      onclick: async () => {
                        await MockServerAPI.getSharedInstance().setThreadStatus(t.threadId, isRes ? 'active' : 'resolved');
                        await loadAndRender();
                      }
                    }, isRes ? '↺ Reopen' : '✓ Resolve'),
                    makeElement('button', {
                      className: 'dr-nav-btn',
                      style: { padding: '2px 8px', fontSize: '10px', color: '#ff7b72', borderColor: 'rgba(248,81,73,0.4)' },
                      title: 'Delete all comments in this thread',
                      onclick: async () => {
                        const api = MockServerAPI.getSharedInstance();
                        for (const c of (t.comments || []).slice().reverse()) {
                          await api.deleteComment(c.id, null, t.threadId);
                        }
                        state.selectedIds.delete(t.threadId);
                        await loadAndRender();
                      }
                    }, '🗑️ Delete')
                  ])
                ])
              ]);
              listCol.appendChild(card);
            });

            buildCombinedPrompt();
          };

          const searchInput = makeElement('input', {
            type: 'text',
            placeholder: '🔍 Search comments or block text...',
            style: {
              flex: '1 1 200px', background: '#050811', color: '#00f2fe',
              border: '1px solid #30363d', borderRadius: '6px', padding: '5px 10px', fontSize: '11.5px', outline: 'none'
            },
            oninput: (e) => { state.query = e.target.value.toLowerCase().trim(); loadAndRender(); }
          });

          const scopeSelect = makeElement('select', {
            style: { background: '#0b111e', color: '#f8fafc', border: '1px solid #30363d', borderRadius: '6px', padding: '5px 8px', fontSize: '11px' },
            onchange: (e) => { state.scope = e.target.value; state.selectedIds.clear(); loadAndRender(); }
          }, [
            defaultDossier ? makeElement('option', { value: 'current', selected: true }, `This Document (${defaultDossier})`) : null,
            makeElement('option', { value: 'all', selected: !defaultDossier }, 'All Documents')
          ].filter(Boolean));

          const statusSelect = makeElement('select', {
            style: { background: '#0b111e', color: '#f8fafc', border: '1px solid #30363d', borderRadius: '6px', padding: '5px 8px', fontSize: '11px' },
            onchange: (e) => { state.statusFilter = e.target.value; loadAndRender(); }
          }, [
            makeElement('option', { value: 'active', selected: true }, 'Active Only'),
            makeElement('option', { value: 'resolved' }, 'Resolved'),
            makeElement('option', { value: 'all' }, 'All Statuses')
          ]);

          const filterRow = makeElement('div', {
            style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', paddingBottom: '8px', borderBottom: '1px solid #1e293b' }
          }, [
            searchInput, scopeSelect, statusSelect,
            makeElement('button', {
              className: 'dr-nav-btn',
              style: { padding: '4px 10px', fontSize: '10.5px' },
              onclick: () => { allThreads.forEach(t => state.selectedIds.add(t.threadId)); loadAndRender(); }
            }, '☑ Select All'),
            makeElement('button', {
              className: 'dr-nav-btn',
              style: { padding: '4px 10px', fontSize: '10.5px' },
              onclick: () => { state.selectedIds.clear(); loadAndRender(); }
            }, '☐ Clear'),
            makeElement('button', {
              className: 'dr-nav-btn',
              style: { padding: '4px 10px', fontSize: '10.5px', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.4)' },
              onclick: async () => {
                const ids = Array.from(state.selectedIds);
                if (!ids.length) return;
                for (const id of ids) {
                  await MockServerAPI.getSharedInstance().setThreadStatus(id, 'resolved');
                }
                state.selectedIds.clear();
                await loadAndRender();
              }
            }, '🧹 Resolve Selected')
          ]);

          const modeBtnStd = makeElement('button', {
            className: 'dr-tab-btn',
            onclick: () => { state.promptMode = 'standard'; modeBtnStd.classList.add('active'); modeBtnLuno.classList.remove('active'); buildCombinedPrompt(); }
          }, '🧠 Standard LLM Prompt');

          const modeBtnLuno = makeElement('button', {
            className: 'dr-tab-btn active',
            onclick: () => { state.promptMode = 'luno'; modeBtnLuno.classList.add('active'); modeBtnStd.classList.remove('active'); buildCombinedPrompt(); }
          }, '🌙 Luno Dev Prompt');

          const sendToOutbox = (btn) => {
            const text = (previewArea.value || '').trim();
            if (!text || text.startsWith('// Check one or more')) return;
            const count = state.selectedIds.size;
            const title = `💬 Comments (${count} thread${count === 1 ? '' : 's'}): ${defaultDossier || 'Docs'}`;
            let sent = false;
            if (typeof globalThis.OutboxQueue !== 'undefined' && typeof globalThis.OutboxQueue.addBundle === 'function') {
              globalThis.OutboxQueue.addBundle(title, text, { priority: 'high', type: 'directives' });
              sent = true;
            } else {
              try {
                if (window.parent && window.parent !== window) {
                  window.parent.postMessage({ type: 'LUNO_ADD_OUTBOX_BUNDLE', title, payload: text, priority: 'high' }, '*');
                  sent = true;
                } else if (window.opener) {
                  window.opener.postMessage({ type: 'LUNO_ADD_OUTBOX_BUNDLE', title, payload: text, priority: 'high' }, '*');
                  sent = true;
                }
              } catch (e) {}
            }
            if (sent) {
              btn.textContent = '✓ Sent to Outbox!';
              setTimeout(() => { btn.textContent = '📤 Send to Outbox'; }, 1800);
            } else {
              navigator.clipboard?.writeText(text);
              btn.textContent = '📋 Copied (No Outbox)';
              setTimeout(() => { btn.textContent = '📤 Send to Outbox'; }, 1800);
            }
          };

          const rightCol = makeElement('div', {
            style: { flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: '8px' }
          }, [
            makeElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' } }, [
              makeElement('div', { style: { display: 'flex', gap: '4px' } }, [modeBtnLuno, modeBtnStd]),
              makeElement('div', { style: { display: 'flex', gap: '6px' } }, [
                makeElement('button', {
                  className: 'dr-nav-btn primary',
                  style: { padding: '5px 12px', fontSize: '11px', fontWeight: 'bold', background: '#8257e5', borderColor: '#a371f7', color: '#fff' },
                  onclick: (e) => sendToOutbox(e.currentTarget)
                }, '📤 Send to Outbox'),
                makeElement('button', {
                  className: 'dr-nav-btn',
                  style: { padding: '5px 12px', fontSize: '11px', fontWeight: 'bold' },
                  onclick: (e) => {
                    const btn = e.currentTarget;
                    navigator.clipboard?.writeText(previewArea.value).then(() => {
                      btn.textContent = '✓ Copied!';
                      setTimeout(() => { btn.textContent = '📋 Copy'; }, 1600);
                    });
                  }
                }, '📋 Copy')
              ])
            ]),
            previewArea
          ]);

          const splitGrid = makeElement('div', {
            style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '14px', flex: 1, minHeight: 0 }
          }, [listCol, rightCol]);

          wrap.append(filterRow, splitGrid);

          const dlgW = Math.min(920, window.innerWidth - 20);
          const dlgH = Math.min(600, window.innerHeight - 36);
          const dlg = UITools.makeDialog({
            title: '💬 Central Comments Hub — Browse, Send to Outbox & Resolve',
            size: [dlgW, dlgH],
            position: [Math.max(10, Math.floor((window.innerWidth - dlgW) / 2)), Math.max(18, Math.floor((window.innerHeight - dlgH) / 2))],
            contentElement: wrap,
            appendTo: document.body
          });

          await loadAndRender();
          return dlg;
        }
  _syncPartialPills() {
      if (typeof PartialDocumentEngine === 'undefined') return;
      const dossierId = this.options.dossierId || this.brandTitle;
      document.querySelectorAll('.dr-partial-block-btn').forEach(btn => {
        const bId = btn.getAttribute('data-partial-block');
        if (!bId) return;
        const picked = PartialDocumentEngine.isBlockExplicitlySelected(dossierId, this.currentPageId, bId);
        btn.textContent = picked ? '🧩 In Partial ✓' : '🧩 +Partial';
        btn.classList.toggle('has-notes', picked);
      });
    }
}

globalThis.DocumentReader = DocumentReader;
if (typeof module !== 'undefined' && module.exports) module.exports = DocumentReader;