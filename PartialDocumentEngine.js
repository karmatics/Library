class PartialDocumentEngine {
  static STORAGE_KEY = 'luno_partial_doc_state_v1';
  static _subscribers = new Set();

  static getDefaultState() {
    return {
      activeId: 'default',
      compositions: {
        default: {
          id: 'default',
          name: 'Custom Workspace Composition',
          question: '',
          includeComments: true,
          excludeDevMeta: true,
          docModes: { Portal: 'summary' },
          sectionModes: {},
          blockSelections: {}
        }
      }
    };
  }

  static getState() {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.compositions && Object.keys(parsed.compositions).length > 0) {
          if (!parsed.activeId || !parsed.compositions[parsed.activeId]) {
            parsed.activeId = Object.keys(parsed.compositions)[0];
          }
          return parsed;
        }
      }
    } catch (e) {}
    return this.getDefaultState();
  }

  static saveState(state) {
    try {
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
    this._notify();
  }

  static getActiveComposition() {
    const st = this.getState();
    return st.compositions[st.activeId] || Object.values(st.compositions)[0];
  }

  static updateActiveComposition(mutatorFn) {
    const st = this.getState();
    const comp = st.compositions[st.activeId] || this.getDefaultState().compositions.default;
    comp.docModes = comp.docModes || {};
    comp.sectionModes = comp.sectionModes || {};
    comp.blockSelections = comp.blockSelections || {};
    mutatorFn(comp, st);
    st.compositions[comp.id] = comp;
    this.saveState(st);
    return comp;
  }

  static subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    this._subscribers.add(fn);
    return () => this._subscribers.delete(fn);
  }

  static _notify() {
    this._subscribers.forEach(fn => {
      try { fn(this.getActiveComposition()); } catch (e) {}
    });
  }

  static saveNamedComposition(name) {
    const cleanName = String(name || '').trim();
    if (!cleanName) return null;
    const id = 'comp_' + Date.now().toString(36);
    const st = this.getState();
    const cur = JSON.parse(JSON.stringify(this.getActiveComposition()));
    cur.id = id;
    cur.name = cleanName;
    st.compositions[id] = cur;
    st.activeId = id;
    this.saveState(st);
    return cur;
  }

  static switchComposition(id) {
    const st = this.getState();
    if (st.compositions[id]) {
      st.activeId = id;
      this.saveState(st);
    }
  }

  static deleteComposition(id) {
    const st = this.getState();
    if (Object.keys(st.compositions).length <= 1) return false;
    delete st.compositions[id];
    if (st.activeId === id) {
      st.activeId = Object.keys(st.compositions)[0];
    }
    this.saveState(st);
    return true;
  }

  static getSectionMode(docId, secId, comp = null) {
    const c = comp || this.getActiveComposition();
    const key = `${docId}:${secId}`;
    return (c.sectionModes && c.sectionModes[key]) || (c.docModes && c.docModes[docId]) || 'off';
  }

  static isBlockExplicitlySelected(docId, pageId, blockId, comp = null) {
    const c = comp || this.getActiveComposition();
    return Boolean(c.blockSelections && c.blockSelections[`${docId}:${pageId}:${blockId}`] === 'include');
  }

  static setDocMode(doc, mode) {
    this.updateActiveComposition(comp => {
      comp.docModes[doc.id] = mode;
      (doc.sections || []).forEach(s => {
        delete comp.sectionModes[`${doc.id}:${s.id}`];
        Object.keys(comp.blockSelections).forEach(bk => {
          if (bk.startsWith(`${doc.id}:${s.id}:`)) delete comp.blockSelections[bk];
        });
      });
    });
  }

  static setSectionMode(doc, sec, mode) {
    this.updateActiveComposition(comp => {
      comp.sectionModes[`${doc.id}:${sec.id}`] = mode;
      if (mode !== 'custom') {
        Object.keys(comp.blockSelections).forEach(bk => {
          if (bk.startsWith(`${doc.id}:${sec.id}:`)) delete comp.blockSelections[bk];
        });
      }
      const modes = new Set((doc.sections || []).map(s => this.getSectionMode(doc.id, s.id, comp)));
      comp.docModes[doc.id] = modes.size === 1 ? Array.from(modes)[0] : 'custom';
    });
  }

  static toggleBlock(docId, pageId, blockId, label = '') {
    let added = false;
    this.updateActiveComposition(comp => {
      const key = `${docId}:${pageId}:${blockId}`;
      if (comp.blockSelections[key] === 'include') {
        delete comp.blockSelections[key];
        added = false;
      } else {
        comp.blockSelections[key] = 'include';
        if (this.getSectionMode(docId, pageId, comp) === 'off') {
          comp.sectionModes[`${docId}:${pageId}`] = 'custom';
          comp.docModes[docId] = 'custom';
        }
        added = true;
      }
    });
    return added;
  }

  static toggleSectionQuick(docId, pageId, mode = 'core') {
    let active = false;
    this.updateActiveComposition(comp => {
      const key = `${docId}:${pageId}`;
      const cur = this.getSectionMode(docId, pageId, comp);
      if (cur === 'off') {
        comp.sectionModes[key] = mode;
        comp.docModes[docId] = 'custom';
        active = true;
      } else {
        comp.sectionModes[key] = 'off';
        Object.keys(comp.blockSelections).forEach(bk => {
          if (bk.startsWith(`${docId}:${pageId}:`)) delete comp.blockSelections[bk];
        });
        active = false;
      }
    });
    return active;
  }

  static applyPreset(presetName, catalog = []) {
    this.updateActiveComposition(comp => {
      comp.docModes = {};
      comp.sectionModes = {};
      comp.blockSelections = {};
      if (presetName === 'legal') {
        comp.docModes.situation = 'indepth';
        comp.docModes.ValuationOfAccudraw = 'summary';
        comp.excludeDevMeta = true;
      } else if (presetName === 'family') {
        comp.sectionModes['situation:overview'] = 'core';
        comp.sectionModes['situation:valuation'] = 'summary';
        comp.docModes.Portal = 'summary';
        comp.docModes.situation = 'custom';
        comp.excludeDevMeta = true;
      } else if (presetName === 'career') {
        comp.docModes.CadPlan = 'core';
        comp.docModes.accudraw = 'summary';
        comp.docModes.ValuationOfAccudraw = 'indepth';
        comp.excludeDevMeta = true;
      } else if (presetName === 'econ') {
        comp.docModes.EconomicsOfAutomation = 'core';
        comp.docModes.JobsAndAI = 'indepth';
        comp.excludeDevMeta = true;
      } else if (presetName === 'all_summaries') {
        catalog.forEach(d => { comp.docModes[d.id] = 'summary'; });
      }
    });
  }

  static isDevMetaBlock(blockId = '', sectionId = '') {
    const b = String(blockId).toLowerCase();
    const s = String(sectionId).toLowerCase();
    if (s.includes('luno') || s.includes('token_economy') || s.includes('fleet_sync') || s.includes('mobile_touch') || s.includes('supabase')) return true;
    if (b.includes('luno') || b.includes('outbox') || b.includes('aardvark') || b.includes('runner') || b.includes('token_economy') || b.includes('file_request')) return true;
    return false;
  }

  static getSelectedSummaryCount(catalog = []) {
    const comp = this.getActiveComposition();
    let count = 0;
    catalog.forEach(doc => {
      (doc.sections || []).forEach(sec => {
        const m = this.getSectionMode(doc.id, sec.id, comp);
        if (m !== 'off') count++;
      });
    });
    return count;
  }

  static async compileComposition(options = {}) {
    if (typeof PortalContentExtractor === 'undefined') {
      return { markdown: '// PortalContentExtractor not loaded.', segments: [], selectedCount: 0, words: 0, approxTokens: 0 };
    }
    const comp = this.getActiveComposition();
    const catalog = PortalContentExtractor.getCatalog();
    const unlocked = typeof SensitiveContextGate !== 'undefined' && SensitiveContextGate.isUnlocked();
    const segments = [];
    const docBlocks = [];
    let selectedCount = 0;

    for (const doc of catalog) {
      const secEntries = [];
      for (const sec of (doc.sections || [])) {
        const mode = this.getSectionMode(doc.id, sec.id, comp);
        const pickedBlocks = Object.keys(comp.blockSelections || {})
          .filter(k => k.startsWith(`${doc.id}:${sec.id}:`) && comp.blockSelections[k] === 'include')
          .map(k => k.split(':')[2]);

        if (mode === 'off' && pickedBlocks.length === 0) continue;
        if (comp.excludeDevMeta && mode !== 'indepth' && pickedBlocks.length === 0 && this.isDevMetaBlock('', sec.id)) {
          continue;
        }

        selectedCount++;
        let bodyMd = '';
        let modeLabel = mode.toUpperCase();

        if (mode === 'custom' || pickedBlocks.length > 0) {
          modeLabel = pickedBlocks.length > 0 ? `${pickedBlocks.length} BLOCK(S)` : 'PARTIAL';
          bodyMd = await PortalContentExtractor.extractSelectedBlocks(doc, sec, pickedBlocks, unlocked, comp.excludeDevMeta);
        } else if (mode === 'summary') {
          bodyMd = await PortalContentExtractor.extractSectionSummary(doc, sec, unlocked);
        } else if (mode === 'core') {
          bodyMd = await PortalContentExtractor.extractSectionCore(doc, sec, unlocked, comp.excludeDevMeta);
        } else {
          bodyMd = await PortalContentExtractor.extractSectionInDepth(doc, sec, unlocked, comp.excludeDevMeta);
        }

        if (bodyMd && bodyMd.trim()) {
          secEntries.push({ sec, modeLabel, bodyMd: bodyMd.trim() });
          segments.push({
            docId: doc.id,
            docTitle: doc.title,
            docIcon: doc.icon,
            secId: sec.id,
            secLabel: sec.label,
            modeLabel,
            markdown: bodyMd.trim(),
            pickedBlocks
          });
        }
      }

      if (secEntries.length > 0) {
        const docLines = [
          '================================================================================',
          `DOCUMENT: ${doc.title} [${doc.id}]`,
          '================================================================================',
          ''
        ];
        secEntries.forEach(e => {
          docLines.push(`--- SECTION (${e.modeLabel}): ${e.sec.label} ---`);
          docLines.push(e.bodyMd, '');
        });
        docBlocks.push(docLines.join('\n').trim());
      }
    }

    if (comp.includeComments && typeof MockServerAPI !== 'undefined') {
      try {
        const threads = await MockServerAPI.getSharedInstance().getAllThreadsSummary(null);
        const activeThreads = threads.filter(t => t.status !== 'resolved');
        if (activeThreads.length > 0) {
          const cLines = [
            '================================================================================',
            'ATTACHED COMMENTS & ANNOTATIONS',
            '================================================================================',
            ''
          ];
          activeThreads.forEach((t, i) => {
            cLines.push(`${i + 1}. [${t.dossierId} / ${t.pageId} / ${t.blockId}]`);
            if (t.blockPreview) cLines.push(`   Context: "${t.blockPreview.replace(/\s+/g, ' ').trim()}"`);
            t.comments.forEach(c => cLines.push(`   - ${c.authorName}: ${c.text}`));
            cLines.push('');
          });
          docBlocks.push(cLines.join('\n').trim());
        }
      } catch (e) {}
    }

    const header = [];
    if (comp.question && comp.question.trim()) {
      header.push(`# Request / Question\n${comp.question.trim()}\n`);
    }
    if (segments.length > 1) {
      header.push('## Table of Contents');
      segments.forEach((s, i) => {
        header.push(`${i + 1}. **${s.docTitle}** → ${s.secLabel} *(${s.modeLabel})*`);
      });
      header.push('');
    }
    header.push(
      '# Reference Context Packet (Rob Brown)',
      '> Note for reader or AI: Each delimited block below is a verified slice from Rob Brown\'s living documents.',
      ''
    );

    const markdown = docBlocks.length > 0
      ? header.join('\n') + '\n' + docBlocks.join('\n\n')
      : '// Select documents, chapters, sections, or individual blocks to compose a partial page.';

    const words = (markdown.trim().match(/\S+/g) || []).length;
    const approxTokens = Math.round(markdown.length / 4);
    return { markdown, segments, selectedCount, words, approxTokens, composition: comp };
  }
}

globalThis.PartialDocumentEngine = PartialDocumentEngine;
if (typeof module !== 'undefined' && module.exports) module.exports = PartialDocumentEngine;