class CadPlanItemNotes {
  /**
   * Persistent IndexedDB & LocalStorage Item-Notes Engine for HomeSetup.
   * Manages the Living Specification lifecycle: attaching thoughts to specific blocks,
   * touring notes sequentially, and compiling them into AI patch prompts.
   */
  static DB_NAME = 'CadPlan_ItemNotes_DB';
  static DB_VERSION = 1;
  static STORE_NAME = 'item_notes';
  static LOCAL_STORAGE_KEY = 'cadplan_item_notes_v1';
  static _subscribers = new Set();
  static _dbPromise = null;

  static async getDB() {
    if (this._dbPromise) return this._dbPromise;
    this._dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(this.DB_NAME, this.DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(this.STORE_NAME)) {
          const store = db.createObjectStore(this.STORE_NAME, { keyPath: 'id' });
          store.createIndex('blockKey', 'blockKey', { unique: false });
          store.createIndex('pageId', 'pageId', { unique: false });
          store.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        console.warn('[CadPlanItemNotes] IndexedDB open error, falling back to localStorage');
        resolve(null);
      };
    });
    return this._dbPromise;
  }

  static getLocalMap() {
    try {
      const raw = localStorage.getItem(this.LOCAL_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  static saveLocalMap(map) {
    try {
      localStorage.setItem(this.LOCAL_STORAGE_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  static async getAllNotes(dossierFilter = null) {
      if (typeof MockServerAPI !== 'undefined') {
        const threads = await MockServerAPI.getSharedInstance().getAllThreadsSummary(dossierFilter);
        const out = [];
        threads.forEach(t => {
          t.comments.forEach(c => {
            out.push({
              id: c.id,
              key: `${t.dossierId}:${t.pageId}:${t.blockId}`,
              blockKey: `${t.pageId}:${t.blockId}`,
              dossierId: t.dossierId,
              pageId: t.pageId,
              blockId: t.blockId,
              enclosingBlockId: t.enclosingBlockId || null,
              text: c.text,
              author: c.authorName,
              timestamp: new Date(c.timestamp).getTime() || Date.now(),
              status: t.status || 'active',
              blockPreview: t.blockPreview || '',
              xpath: t.xpath || null,
              tagName: t.tagName || null
            });
          });
        });
        return out;
      }
      return [];
    }
  static async getNotesForBlock(pageId, blockId, dossierId = null) {
        const resolvedDossier = this._resolveDossierId(dossierId);
        const key = `${resolvedDossier}:${pageId}:${blockId}`;
        const all = await this.getAllNotes(resolvedDossier);
        return all.filter(n => n.key === key || (n.pageId === pageId && n.blockId === blockId));
      }
  static async getAnnotatedBlocks() {
    const all = await this.getAllNotes();
    const active = all.filter(n => n.status !== 'resolved');
    const seen = new Map();
    active.forEach(n => {
      if (!seen.has(n.blockKey)) {
        seen.set(n.blockKey, {
          blockKey: n.blockKey,
          pageId: n.pageId,
          blockId: n.blockId,
          notes: []
        });
      }
      seen.get(n.blockKey).notes.push(n);
    });
    return Array.from(seen.values());
  }

  static async addNote(pageId, blockId, text, options = {}) {
          if (!text || !text.trim()) return null;
          const dossierId = this._resolveDossierId(options.dossierId);
          const key = `${dossierId}:${pageId}:${blockId}`;
          const id = 'note_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now();

          const entry = {
            id,
            key,
            blockKey: `${pageId}:${blockId}`,
            pageId,
            blockId,
            enclosingBlockId: options.enclosingBlockId || null,
            dossierId,
            text: text.trim(),
            timestamp: Date.now(),
            status: options.status || 'active',
            author: options.author || (options.isLLM ? 'LLM' : 'Author'),
            isLLM: Boolean(options.isLLM || options.author === 'LLM'),
            type: options.type || (options.isLLM ? 'proposal' : 'note'),
            proposedPatch: options.proposedPatch || null,
            proposedText: options.proposedText || null,
            videoLink: options.videoLink || null,
            blockPreview: options.blockPreview || '',
            xpath: options.xpath || null,
            cssPath: options.cssPath || null,
            tagName: options.tagName || null,
            isUniversalElement: Boolean(options.xpath || options.isUniversalElement)
          };

          const map = this.getLocalMap();
          map[key] = map[key] || [];
          map[key].push(entry);
          this.saveLocalMap(map);

          const db = await this.getDB();
          if (db) {
            try {
              const tx = db.transaction(this.STORE_NAME, 'readwrite');
              tx.objectStore(this.STORE_NAME).put(entry);
            } catch (err) {}
          }

          this._notify();
          return entry;
        }
  static async updateNote(noteId, updates) {
      const all = await this.getAllNotes();
      const note = all.find(n => n.id === noteId);
      if (!note) return null;

      Object.assign(note, updates, { updatedTimestamp: Date.now() });

      const map = this.getLocalMap();
      const storageKey = note.key || `${note.dossierId || 'HomeSetup'}:${note.pageId}:${note.blockId}`;
      if (map[storageKey]) {
        const idx = map[storageKey].findIndex(n => n.id === noteId);
        if (idx !== -1) map[storageKey][idx] = note;
        this.saveLocalMap(map);
      }

      const db = await this.getDB();
      if (db) {
        try {
          const tx = db.transaction(this.STORE_NAME, 'readwrite');
          tx.objectStore(this.STORE_NAME).put(note);
        } catch (err) {}
      }

      this._notify();
      return note;
    }

  static async deleteNote(noteId) {
      const all = await this.getAllNotes();
      const note = all.find(n => n.id === noteId);
      if (!note) return false;

      const map = this.getLocalMap();
      const storageKey = note.key || `${note.dossierId || 'HomeSetup'}:${note.pageId}:${note.blockId}`;
      if (map[storageKey]) {
        map[storageKey] = map[storageKey].filter(n => n.id !== noteId);
        if (map[storageKey].length === 0) delete map[storageKey];
        this.saveLocalMap(map);
      }

      const db = await this.getDB();
      if (db) {
        try {
          const tx = db.transaction(this.STORE_NAME, 'readwrite');
          tx.objectStore(this.STORE_NAME).delete(noteId);
        } catch (err) {}
      }

      this._notify();
      return true;
    }

  static subscribe(fn) {
      this._subscribers.add(fn);
      let unsubMock = null;
      if (typeof MockServerAPI !== 'undefined' && typeof MockServerAPI.subscribe === 'function') {
        unsubMock = MockServerAPI.subscribe(fn);
      }
      return () => {
        this._subscribers.delete(fn);
        if (unsubMock) unsubMock();
      };
    }
  static _notify() {
    this._subscribers.forEach(fn => {
      try { fn(); } catch (e) {}
    });
  }

  static async buildNotesDirectivePrompt(docReader = null) {
            const reader = docReader || globalThis._activeDocumentReader || null;
            const dossierId = this._resolveDossierId(reader?.options?.dossierId, reader);
            const all = await this.getAllNotes(dossierId);
            const active = all.filter(n => n.status !== 'resolved');

            const DocEditor = globalThis.CadPlanDocumentEditor || globalThis.DocumentEditor;
            const overrides = [];
            if (DocEditor && typeof DocEditor.getOverridesMap === 'function') {
              const oMap = DocEditor.getOverridesMap();
              Object.values(oMap).forEach(ov => {
                if ((ov?.dossierId || 'CadPlan') === dossierId) overrides.push(ov);
              });
            }

            if (active.length === 0 && overrides.length === 0) {
              return `# NO ACTIVE LIVING SPEC DIRECTIVES\nThere are currently no active author notes, element annotations, or in-situ edits attached in the living dossier [${dossierId}].`;
            }

            let out = `# 🎯 LIVING SPECIFICATION EVOLUTION: AUTHOR DIRECTIVES & UNIVERSAL ANNOTATIONS\n`;
            out += `**Dossier:** ${dossierId} • **Generated:** ${new Date().toISOString()} • **Author/Inventor:** Rob Brown\n`;
            out += `**Active Directives:** ${active.length} notes across ${new Set(active.map(n => n.blockKey)).size} locations • **In-Situ Text Revisions:** ${overrides.length}\n`;
            out += '**Execution Directive:** Incorporate the following author directives and text revisions directly into the specified source files and class methods. Keep all existing verified mathematics, direction cosines, and repository connections fully intact.\n\n';
            out += '---\n\n';

            const grouped = {};
            active.forEach(n => {
              grouped[n.blockKey] = grouped[n.blockKey] || [];
              grouped[n.blockKey].push(n);
            });

            const componentClassMap = {
              comp_teleport_hub: { cls: 'LunoTeleportHubComponent', file: 'Luno/docs/LunoDocChapters.js', desc: 'Teleport Hub & DSL Console' },
              comp_instructions_hub: { cls: 'LunoInstructionsHubComponent', file: 'Luno/docs/LunoDocChapters.js', desc: 'Modular LLM Instructions Hub' },
              comp_context_sandbox: { cls: 'LunoDemandPagedComponent', file: 'Luno/docs/LunoDocChapters.js', desc: 'Demand-Paged Context Sandbox' },
              comp_metrics: { cls: 'LunoMetricsComponent', file: 'Luno/docs/LunoDocChapters.js', desc: 'Codebase Metrics Analyzer' },
              comp_stringifier: { cls: 'LunoStringifierComponent', file: 'Luno/docs/LunoDocChapters.js', desc: 'Runtime Stringifier' },
              comp_satellites: { cls: 'LunoSatelliteToolsComponent', file: 'Luno/docs/LunoDocChapters.js', desc: 'Satellite Sibling Projects' },
              comp_ecosystem_cleanup: { cls: 'LunoEcosystemCleanupDoc', file: 'Luno/docs/LunoEcosystemCleanupDoc.js', desc: 'Ecosystem & Lego Cleanup Map' },
              comp_reference_docs: { cls: 'LunoReferenceDocsComponent', file: 'Luno/docs/LunoReferenceDocsChapter.js', desc: 'Reference Guides & Teleport HTML Reader' },
              comp_fleet_map: { cls: 'HomeFleetVisualizer', file: 'HomeSetup/js/HomeFleetVisualizer.js', desc: 'Interactive Fleet Topology Map' },
              comp_handoff_deck: { cls: 'HomeHandoffComponent', file: 'HomeSetup/js/HomeHandoffComponent.js', desc: 'Master Opus Router & Fleet Git Synchronizer' },
              comp_dictation_studio: { cls: 'HomeDictationStudioComponent', file: 'HomeSetup/js/HomeDictationStudioComponent.js', desc: 'Universal Speech & Dictation Studio' },
              comp_tentative_snapping_lab: { cls: 'TentativeSnappingLab', file: 'CadPlan/js/TentativeSnappingLab.js', desc: 'Interactive Snapping Lab' },
              comp_nearest_intersection_lab: { cls: 'CadNearestIntersectionLab', file: 'CadPlan/js/CadNearestIntersectionLab.js', desc: 'Nearest Snap Lab' },
              comp_surface_normal_lab: { cls: 'CadSurfaceNormalLab', file: 'CadPlan/js/CadSurfaceNormalLab.js', desc: 'Surface Normal Lab' },
              comp_smart_keyin_lab: { cls: 'CadSmartKeyinLab', file: 'CadPlan/js/CadSmartKeyinLab.js', desc: 'SmartKeyin Lab' },
              comp_tangent_arc_swing_lab: { cls: 'CadTangentArcSwingLab', file: 'CadPlan/js/CadTangentArcSwingLab.js', desc: 'Tangent Arc Swing Studio' },
              comp_transform_gym: { cls: 'CadTransformGymLab', file: 'CadPlan/js/CadTransformGymLab.js', desc: '3-Point Transform Lab' },
              comp_zplane_gym: { cls: 'CadZPlaneElevationLab', file: 'CadPlan/js/CadZPlaneElevationLab.js', desc: 'Z-Elevation Lab' },
              comp_3d_smartline_lab: { cls: 'Cad3DSmartLineLab', file: 'CadPlan/js/Cad3DSmartLineLab.js', desc: '3D SmartLine Studio' },
              comp_model_studio: { cls: 'CadModelStudioComponent', file: 'CadPlan/js/CadModelStudioComponent.js', desc: '3D Model Studio' },
              comp_cad_studio_demo: { cls: 'CadStudioDemoComponent', file: 'CadPlan/js/CadStudioDemoComponent.js', desc: 'Production Studio' },
              comp_studio: { cls: 'QuoraStudioComponent', file: 'QuoraToys/js/QuoraStudioComponent.js', desc: 'Spot-The-Difference Comparator' },
              comp_annotation: { cls: 'QuoraAnnotationComponent', file: 'QuoraToys/js/QuoraAnnotationComponent.js', desc: 'Universal Annotation & Vector Studio' },
              comp_bookmarklet: { cls: 'QuoraBookmarkletComponent', file: 'QuoraToys/js/QuoraBookmarkletComponent.js', desc: 'In-Situ Bookmarklet Hub' },
              comp_extension: { cls: 'QuoraExtensionComponent', file: 'QuoraToys/js/QuoraExtensionComponent.js', desc: 'Chrome Extension Cockpit' },
              comp_archiver: { cls: 'QuoraArchiverComponent', file: 'QuoraToys/js/QuoraArchiverComponent.js', desc: 'Quora Answer Archiver' },
              comp_opus_router: { cls: 'OpusRouterComponent', file: 'Opus/js/OpusRouterComponent.js', desc: 'Master Opus Knowledge Router' },
              block_economic_impact: { cls: 'OpusEconomicImpactComponent', file: 'Opus/js/OpusEconomicImpactComponent.js', desc: 'Google Search Economic Impact Exhibit' },
              comp_convergence_stepper: { cls: 'OpusConvergenceStepperLab', file: 'Opus/js/OpusConvergenceStepperLab.js', desc: '4-Turn Sifting Stepper' }
            };

            const dossierPageMaps = {
              Luno: {
                teleport_hub: { cls: 'LunoTeleportDocContent', file: 'Luno/docs/LunoDocChapters.js' },
                teleport_spec: { cls: 'LunoTeleportSpecContent', file: 'Luno/docs/LunoDocChapters.js' },
                protocol_hub: { cls: 'LunoProtocolDocContent', file: 'Luno/docs/LunoDocChapters.js' },
                workspace_tools: { cls: 'LunoToolsDocContent', file: 'Luno/docs/LunoDocChapters.js' },
                architecture_map: { cls: 'LunoArchitectureDocContent', file: 'Luno/docs/LunoDocChapters.js' },
                next_handoff: { cls: 'LunoNextThreadHandoffContent', file: 'Luno/docs/LunoDocChapters.js' },
                unified_docs_plan: { cls: 'LunoUnifiedDocsPlan', file: 'Luno/docs/LunoUnifiedDocsPlan.js' },
                reference_docs: { cls: 'LunoReferenceDocsContent', file: 'Luno/docs/LunoReferenceDocsChapter.js' }
              },
              HomeSetup: {
                topology: { cls: 'HomeTopologyContent', file: 'HomeSetup/js/HomeTopologyContent.js' },
                network: { cls: 'HomeNetworkContent', file: 'HomeSetup/js/HomeNetworkContent.js' },
                storage: { cls: 'HomeStorageContent', file: 'HomeSetup/js/HomeStorageContent.js' },
                nodes: { cls: 'HomeNodesContent', file: 'HomeSetup/js/HomeNodesContent.js' },
                orchestration: { cls: 'HomeOrchestrationContent', file: 'HomeSetup/js/HomeOrchestrationContent.js' },
                secrets: { cls: 'HomeSecretsContent', file: 'HomeSetup/js/HomeSecretsContent.js' },
                handoff: { cls: 'HomeHandoffContent', file: 'HomeSetup/js/HomeHandoffContent.js' },
                dictation: { cls: 'HomeDictationContent', file: 'HomeSetup/js/HomeDictationContent.js' }
              },
              QuoraToys: {
                studio: { cls: 'QuoraStudioContent', file: 'QuoraToys/js/QuoraToysContent.js' },
                bookmarklet: { cls: 'QuoraBookmarkletContent', file: 'QuoraToys/js/QuoraToysContent.js' },
                extension: { cls: 'QuoraExtensionContent', file: 'QuoraToys/js/QuoraToysContent.js' },
                archiver: { cls: 'QuoraArchiverContent', file: 'QuoraToys/js/QuoraToysContent.js' },
                vision: { cls: 'QuoraVisionContent', file: 'QuoraToys/js/QuoraToysContent.js' },
                architecture: { cls: 'QuoraArchitectureContent', file: 'QuoraToys/js/QuoraToysContent.js' },
                annotation: { cls: 'QuoraAnnotationContent', file: 'QuoraToys/js/QuoraToysContent.js' }
              },
              CadPlan: {
                meta: { cls: 'CadPlanMetaContent', file: 'CadPlan/js/CadPlanMetaContent.js' },
                origins: { cls: 'CadOriginsContent', file: 'CadPlan/js/CadOriginsContent.js' },
                philosophy: { cls: 'AccuDrawPhilosophyContent', file: 'CadPlan/js/AccuDrawPhilosophyContent.js' },
                accucad: { cls: 'AccuCadAuditContent', file: 'CadPlan/js/AccuCadAuditContent.js' },
                shortcuts: { cls: 'KeyCommandEngineContent', file: 'CadPlan/js/KeyCommandEngineContent.js' },
                curvedrawer: { cls: 'CadCurveDrawerContent', file: 'CadPlan/js/CadCurveDrawerContent.js' },
                touchp2p: { cls: 'CadTouchP2PContent', file: 'CadPlan/js/CadTouchP2PContent.js' },
                demos: { cls: 'CadInteractiveDemoContent', file: 'CadPlan/js/CadInteractiveDemoContent.js' },
                ecosystem: { cls: 'CadLunoEcosystemContent', file: 'CadPlan/js/CadLunoEcosystemContent.js' },
                architecture: { cls: 'CadArchitectureDecisionsContent', file: 'CadPlan/js/CadArchitectureDecisionsContent.js' },
                cadcraft: { cls: 'CadCraftIntegrationContent', file: 'CadPlan/js/CadCraftIntegrationContent.js' },
                itwin: { cls: 'CadITwinParityContent', file: 'CadPlan/js/CadITwinParityContent.js' },
                interview: { cls: 'CadVisionInterviewContent', file: 'CadPlan/js/CadVisionInterviewContent.js' }
              },
              situation: {
                overview: { cls: 'OverviewPage', file: 'situation/js/OverviewPage.js' },
                'elder-advocacy': { cls: 'ElderAdvocacyPage', file: 'situation/js/ElderAdvocacyPage.js' },
                'caretaker-bias': { cls: 'CaretakerBiasPage', file: 'situation/js/CaretakerBiasPage.js' },
                'ai-perspective': { cls: 'AiPerspectivePage', file: 'situation/js/AiPerspectivePage.js' },
                'current-work': { cls: 'CurrentWorkPage', file: 'situation/js/CurrentWorkPage.js' },
                valuation: { cls: 'ValuationPage', file: 'situation/js/ValuationPage.js' },
                'court-filing': { cls: 'CourtFilingPage', file: 'situation/js/CourtFilingPage.js' }
              },
              EconomicsOfAutomation: {
                dividend: { cls: 'ArticleContent', file: 'EconomicsOfAutomation/js/ArticleContent.js' },
                colony: { cls: 'ColonyContent', file: 'EconomicsOfAutomation/js/ColonyContent.js' },
                earth: { cls: 'EarthContent', file: 'EconomicsOfAutomation/js/EarthContent.js' },
                statusquo: { cls: 'KineticContent', file: 'EconomicsOfAutomation/js/KineticContent.js' },
                doomer: { cls: 'DoomerContent', file: 'EconomicsOfAutomation/js/DoomerContent.js' },
                paradigms: { cls: 'ParadigmsContent', file: 'EconomicsOfAutomation/js/ParadigmsContent.js' },
                objections: { cls: 'ObjectionsContent', file: 'EconomicsOfAutomation/js/ObjectionsContent.js' },
                gametheory: { cls: 'GameTheoryContent', file: 'EconomicsOfAutomation/js/GameTheoryContent.js' },
                rules: { cls: 'RulesContent', file: 'EconomicsOfAutomation/js/RulesContent.js' },
                'ai-rules': { cls: 'AiRulesContent', file: 'EconomicsOfAutomation/js/AiRulesContent.js' }
              },
              Opus: {
                overview: { cls: 'OpusOverviewContent', file: 'Opus/js/OpusOverviewContent.js' },
                verification: { cls: 'OpusVerificationContent', file: 'Opus/js/OpusVerificationContent.js' },
                q1_cad: { cls: 'OpusQ1CadContent', file: 'Opus/js/OpusQ1CadContent.js' },
                q2_narrative: { cls: 'OpusQ2NarrativeContent', file: 'Opus/js/OpusQ2NarrativeContent.js' },
                q3_economics: { cls: 'OpusQ3EconomicsContent', file: 'Opus/js/OpusQ3EconomicsContent.js' },
                q4_cockpit: { cls: 'OpusQ4CockpitContent', file: 'Opus/js/OpusQ4CockpitContent.js' },
                strategy: { cls: 'OpusGrandStrategyContent', file: 'Opus/js/OpusGrandStrategyContent.js' }
              },
              accudraw: {
                overview: { cls: 'AccuDrawArchiveApp', file: 'accudraw/js/AccuDrawArchiveApp.js' },
                inventions: { cls: 'AccuDrawArchiveApp', file: 'accudraw/js/AccuDrawArchiveApp.js' },
                articles: { cls: 'AccuDrawArchiveApp', file: 'accudraw/js/AccuDrawArchiveApp.js' },
                lore: { cls: 'AccuDrawArchiveApp', file: 'accudraw/js/AccuDrawArchiveApp.js' },
                valuation: { cls: 'AccuDrawArchiveApp', file: 'accudraw/js/AccuDrawArchiveApp.js' },
                verify: { cls: 'AccuDrawArchiveApp', file: 'accudraw/js/AccuDrawArchiveApp.js' }
              },
              ValuationOfAccudraw: {
                overview: { cls: 'ValuationOfAccudraw', file: 'ValuationOfAccudraw/js/ValuationOfAccudraw.js' }
              },
              JobsAndAI: {
                overview: { cls: 'JobsAndAI', file: 'JobsAndAI/js/JobsAndAI.js' },
                thesis: { cls: 'ThesisPage', file: 'JobsAndAI/js/ThesisPage.js' },
                'ai-perspective': { cls: 'AiPerspectivePage', file: 'JobsAndAI/js/AiPerspectivePage.js' }
              }
            };

            let itemNumber = 1;
            const allNoteIds = [];

            for (const [key, notes] of Object.entries(grouped)) {
              const [pageId, blockId] = key.split(':');
              const isComponent = Boolean(componentClassMap[blockId] || blockId.startsWith('comp_'));
              const isUniversal = Boolean(notes[0]?.isUniversalElement || notes[0]?.xpath);

              let targetCls = '';
              let targetFile = '';
              let targetDesc = '';
              let previewText = '';

              if (isComponent && componentClassMap[blockId]) {
                targetCls = componentClassMap[blockId].cls;
                targetFile = componentClassMap[blockId].file;
                targetDesc = componentClassMap[blockId].desc;
              } else {
                const readerPage = reader?.pages?.find(p => p.id === pageId);
                const readerDocCls = readerPage?.docClass ? readerPage.docClass() : null;
                const mapped = dossierPageMaps[dossierId]?.[pageId];
                targetCls = mapped?.cls || readerDocCls?.name || (pageId.charAt(0).toUpperCase() + pageId.slice(1) + 'Content');
                targetFile = mapped?.file || `${dossierId}/js/${targetCls}.js`;

                const docCls = readerDocCls || globalThis[targetCls];
                if (docCls && typeof docCls[blockId] === 'function') {
                  const val = docCls[blockId]();
                  previewText = Array.isArray(val) ? val.join('\n\n') : String(val);
                }
              }

              if (!previewText) {
                const domEl = document.querySelector(`[data-block-id="${blockId}"], [data-block="${blockId}"]`);
                if (domEl) {
                  previewText = (domEl.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 320);
                }
              }
              if (!previewText && notes[0]?.blockPreview) {
                previewText = notes[0].blockPreview;
              }

              const hasStaticMethod = Boolean(globalThis[targetCls] && typeof globalThis[targetCls][blockId] === 'function');
              const targetMethod = isComponent ? 'render' : (hasStaticMethod ? blockId : 'render');

              out += `## ${itemNumber++}. Target: \`${targetCls}.${isComponent ? 'render' : blockId}\`\n`;
              out += `**Page / Section:** \`${pageId}\` • **Block / Element ID:** \`${blockId}\`\n`;
              if (notes[0]?.enclosingBlockId && notes[0].enclosingBlockId !== blockId) {
                out += `**Enclosing Block:** \`${notes[0].enclosingBlockId}\`\n`;
              }
              out += `**Target File:** \`${targetFile}\`\n`;
              if (targetDesc) out += `**Component Role:** *${targetDesc}*\n`;

              if (isUniversal && notes[0]?.xpath) {
                out += `**DOM XPath Locator:** \`${notes[0].xpath}\`\n`;
                if (notes[0].cssPath) out += `**CSS Selector:** \`${notes[0].cssPath}\`\n`;
              }
              out += '\n';

              if (previewText) {
                out += '### Context / Code Excerpt:\n';
                out += '> ' + previewText.replace(/\n+/g, '\n> ') + '\n\n';
              }

              out += '### Author Directives & Living Annotations:\n';
              notes.sort((a, b) => a.timestamp - b.timestamp).forEach((note, idx) => {
                allNoteIds.push(note.id);
                const timeStr = new Date(note.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                const cleanTag = note.status === 'pending_cleanup' ? ' `[🧹 MARKED FOR ARCHIVE]`' : '';
                out += `${idx + 1}. **(${timeStr} • ID: \`${note.id}\`)${cleanTag}:** ${note.text}\n`;
                if (note.videoLink) {
                  out += `   - 📹 *Video Anchor:* \`${note.videoLink.videoId}\` @ **${note.videoLink.time}s** (${note.videoLink.label || 'Timestamp'})\n`;
                }
              });
              out += '\n';

              out += '### Expected Implementation Output Container:\n';
              out += '<' + `script data-file="${targetFile}" data-method="${targetCls}.${targetMethod}" data-action="patch">\n`;
              out += `// Updated implementation incorporating author directives for [${blockId}]...\n`;
              out += '<' + '/script>\n\n';
              out += '---\n\n';
            }

            if (overrides.length > 0 && DocEditor && typeof DocEditor.generateSurgicalPatches === 'function') {
              const revPatches = DocEditor.generateSurgicalPatches(dossierId);
              if (revPatches) {
                out += `## ✏️ In-Situ Text Revisions (${overrides.length})\n\n`;
                overrides.forEach((ov, idx) => {
                  out += `${idx + 1}. **\`${ov.pageId}/${ov.blockId}\`**: ${ov.text}\n`;
                });
                out += `\n\`\`\`html\n${revPatches}\n\`\`\`\n\n`;
              }
            }

            if (allNoteIds.length > 0) {
              out += `### Auto-Resolution Footer (Include inside your html patch block when finished):\n`;
              out += `\`<!-- RESOLVED_NOTES: ${allNoteIds.join(', ')} -->\`\n`;
            }

            return out.trim();
          }
  static async openPromptBuilderDialog(docReader = null) {
      const reader = docReader || globalThis._activeDocumentReader || null;
      const dossierId = this._resolveDossierId(reader?.options?.dossierId, reader);
      if (typeof DocumentReader !== 'undefined' && typeof DocumentReader.openCommentsHub === 'function') {
        return await DocumentReader.openCommentsHub({ dossierId, reader });
      }
      return null;
    }

  static async openBlockNotesDialog(pageId, blockId, currentDoc, onUpdated, hostReader = null, extraOptions = {}) {
      const activeReader = hostReader || globalThis._activeDocumentReader || null;
      const dossierId = this._resolveDossierId(extraOptions.dossierId, activeReader);
      const targetEl = extraOptions.targetElement ||
        document.querySelector(`[data-block-id="${blockId}"], [data-block="${blockId}"]`);

      if (targetEl && typeof DocumentReader !== 'undefined' && typeof DocumentReader.toggleInlineCommentSlot === 'function') {
        return await DocumentReader.toggleInlineCommentSlot(targetEl, {
          dossierId,
          pageId,
          blockId,
          enclosingBlockId: extraOptions.enclosingBlockId || null,
          xpath: extraOptions.locator?.xpath || null,
          tagName: extraOptions.locator?.tagName || null,
          blockPreview: extraOptions.locator?.textSnippet || '',
          forceOpen: true,
          startComposing: true
        });
      }
      return await DocumentReader.openCommentsHub({ dossierId, reader: activeReader });
    }
  static async addAIProposal(pageId, blockId, proposalText, options = {}) {
    return await this.addNote(pageId, blockId, proposalText, {
      ...options,
      author: 'LLM',
      isLLM: true,
      type: options.type || 'proposal',
      status: 'active'
    });
  }

  static async compactDossier(dossierId, options = {}) {
    const all = await this.getAllNotes(dossierId);
    const active = all.filter(n => n.status !== 'resolved');
    if (active.length === 0) {
      return { success: true, count: 0, message: 'No active notes or proposals to compact.' };
    }

    // 1. Generate consolidated surgical method patch bundle
    const patchBundle = await this.buildNotesDirectivePrompt({ options: { dossierId } });

    // 2. If direct server write is requested/available, write to local file
    let wroteToDisk = false;
    if (!options.dryRun) {
      try {
        const dumpPath = `PromptDumps/${dossierId}_CompactedBundle.md`;
        const res = await fetch(`/api/save?project=${encodeURIComponent(dossierId)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files: [{ path: dumpPath, content: patchBundle }]
          })
        });
        const data = await res.json();
        if (data && data.success) {
          wroteToDisk = true;
        }
      } catch (e) {}

      // 3. Mark compacted notes as resolved in IndexedDB
      for (const note of active) {
        await this.updateNote(note.id, { 
          status: 'resolved', 
          compactedTimestamp: Date.now() 
        });
      }
    }

    this._notify();
    return {
      success: true,
      compactedCount: active.length,
      wroteToDisk,
      patchBundle
    };
  }

  static createNoteTrigger(pageId, blockId, componentName = '', label = '📝 Note') {
      const btn = document.createElement('button');
      btn.className = 'dr-nav-btn';
      btn.style.cssText = 'padding: 3px 8px; font-size: 10px; font-weight: bold; font-family: monospace; color: #38bdf8; border-color: rgba(56, 189, 248, 0.4); background: rgba(56, 189, 248, 0.08); border-radius: 4px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;';
      btn.title = `Add a note to ${componentName || blockId}`;
      btn.innerHTML = `<span>${label}</span>`;

      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();

        const docCls = globalThis[componentName] || { name: componentName || blockId };
        CadPlanItemNotes.openBlockNotesDialog(pageId, blockId, docCls, () => {
          CadPlanItemNotes._notify();
        });
      };

      return btn;
    }

  static _drawTetherToBlock(dialogElement, targetElement) {
      if (globalThis._cadPlanInstance?.aardvark) {
        return globalThis._cadPlanInstance.aardvark._drawOuterCornerConnectors(targetElement, dialogElement);
      }
      return () => {};
    }

  static playHapticSound(type = 'click') {
    // Obnoxious navigation clicks permanently silenced per user directive
    return;
  }
  static generateElementLocator(element) {
      if (!element || !(element instanceof Element)) {
        return { key: 'unknown', xpath: '', cssPath: '', textSnippet: '', isOfficial: false };
      }

      // 1. Check for official data-block or ID
      const explicitId = element.getAttribute('data-block') ||
                         element.getAttribute('data-block-id') ||
                         element.getAttribute('data-id') ||
                         (element.id && !element.id.startsWith('uw') && !element.id.startsWith('comp-') ? element.id : null);

      // 2. Compute full XPath from body
      const getXPath = (el) => {
        if (!el || el.nodeType !== Node.ELEMENT_NODE) return '';
        if (el === document.body) return '/html/body';
        let index = 1;
        let sibling = el.previousElementSibling;
        while (sibling) {
          if (sibling.tagName === el.tagName) index++;
          sibling = sibling.previousElementSibling;
        }
        return `${getXPath(el.parentElement)}/${el.tagName.toLowerCase()}[${index}]`;
      };

      // 3. Compute CSS selector path
      const getCssPath = (el) => {
        if (!el || el === document.body) return 'body';
        const tag = el.tagName.toLowerCase();
        let selector = tag;
        if (el.id && !el.id.startsWith('uw')) {
          selector += `#${el.id}`;
          return selector;
        }
        if (el.className && typeof el.className === 'string') {
          const firstClass = el.className.trim().split(/\s+/).filter(c => !c.startsWith('block-') && !c.startsWith('has-'))[0];
          if (firstClass) selector += `.${firstClass}`;
        }
        return `${getCssPath(el.parentElement)} > ${selector}`;
      };

      const xpath = getXPath(element);
      const cssPath = getCssPath(element);
      const textSnippet = (element.textContent || '').replace(/\s+/g, ' ').trim().substring(0, 100);

      // Compute simple 32-bit hash of XPath for compact addressing
      let hash = 0;
      for (let i = 0; i < xpath.length; i++) {
        hash = ((hash << 5) - hash) + xpath.charCodeAt(i);
        hash |= 0;
      }
      const cleanHash = Math.abs(hash).toString(36);

      const key = explicitId ? explicitId : `elem_${element.tagName.toLowerCase()}_${cleanHash}`;

      return {
        key,
        isOfficial: Boolean(explicitId),
        xpath,
        cssPath,
        tagName: element.tagName.toLowerCase(),
        textSnippet,
        nearestContainer: explicitId || element.closest('[data-block], [data-block-id], section, article')?.tagName?.toLowerCase() || 'body'
      };
    }

  static dispatchToOutbox(title, payloadText, options = {}) {
      const text = payloadText || '';
      const bundleTitle = title || 'HomeSetup Living Directives';

      // 1. Direct In-Memory Luno OutboxQueue
      if (typeof globalThis.OutboxQueue !== 'undefined' && typeof globalThis.OutboxQueue.addBundle === 'function') {
        globalThis.OutboxQueue.addBundle(bundleTitle, text, { priority: 'high', ...options });
        return { success: true, channel: 'in-memory-outbox' };
      }

      // 2. Parent Window Outbox (when embedded in Luno preview iframe)
      try {
        if (window.parent && window.parent !== window && window.parent.OutboxQueue && typeof window.parent.OutboxQueue.addBundle === 'function') {
          window.parent.OutboxQueue.addBundle(bundleTitle, text, { priority: 'high', ...options });
          return { success: true, channel: 'parent-outbox' };
        }
      } catch (e) {}

      // 3. Opener Window Outbox (when popped out in standalone window)
      try {
        if (window.opener && window.opener.OutboxQueue && typeof window.opener.OutboxQueue.addBundle === 'function') {
          window.opener.OutboxQueue.addBundle(bundleTitle, text, { priority: 'high', ...options });
          return { success: true, channel: 'opener-outbox' };
        }
      } catch (e) {}

      // 4. Cross-Domain postMessage to Luno Host
      try {
        const msg = {
          type: 'LUNO_ADD_OUTBOX_BUNDLE',
          title: bundleTitle,
          payload: text,
          priority: 'high'
        };
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(msg, '*');
        }
        if (window.opener) {
          window.opener.postMessage(msg, '*');
        }
      } catch (e) {}

      // 5. Fallback to System Clipboard
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        return { success: true, channel: 'clipboard-fallback' };
      }

      return { success: false, channel: 'none' };
    }

  static async getNotesForElement(element, pageId = 'overview', dossierId = null) {
        if (!element) return [];
        const resolvedDossier = this._resolveDossierId(dossierId);
        const loc = this.generateElementLocator(element);
        const all = await this.getAllNotes(resolvedDossier);

        return all.filter(n => {
          if (n.dossierId && n.dossierId !== resolvedDossier) return false;
          if (n.blockKey === `${pageId}:${loc.key}`) return true;
          if (loc.xpath && n.xpath && n.xpath === loc.xpath) return true;
          if (loc.cssPath && n.cssPath && n.cssPath === loc.cssPath) return true;
          return false;
        });
      }
  static async resolveNotesFromLlmPayload(rawPayloadText) {
      if (!rawPayloadText || typeof rawPayloadText !== 'string') return [];

      const resolvedIds = new Set();
      const testUpdates = [];

      const resolveRegex = /<(?:script|template)[^>]*?data-action=["'](?:resolve|resolve-notes)["'][^>]*?data-notes=["']([^"']+)["'][^>]*>/gi;
      let match;
      while ((match = resolveRegex.exec(rawPayloadText)) !== null) {
        match[1].split(/[\s,]+/).forEach(id => {
          if (id.trim()) resolvedIds.add(id.trim());
        });
      }

      const commentRegex = /<!--\s*RESOLVE(?:D)?_NOTES?:\s*([^->]+)-->/gi;
      while ((match = commentRegex.exec(rawPayloadText)) !== null) {
        match[1].split(/[\s,]+/).forEach(id => {
          if (id.trim()) resolvedIds.add(id.trim());
        });
      }

      const testNoteRegex = /<script[^>]*?data-action=["']test-note["'][^>]*?data-id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/script>/gi;
      while ((match = testNoteRegex.exec(rawPayloadText)) !== null) {
        testUpdates.push({
          id: match[1].trim(),
          instructions: match[2].trim()
        });
      }

      for (const id of resolvedIds) {
        await CadPlanItemNotes.updateNote(id, {
          status: 'resolved',
          resolvedTimestamp: Date.now(),
          resolutionSource: 'llm-patch-applied'
        });
      }

      for (const item of testUpdates) {
        await CadPlanItemNotes.updateNote(item.id, {
          status: 'test_ready',
          testInstructions: item.instructions,
          updatedTimestamp: Date.now()
        });
      }

      if (resolvedIds.size > 0 || testUpdates.length > 0) {
        const readers = [
          globalThis._activeDocumentReader,
          globalThis._cadPlanInstance?.reader,
          globalThis._quoraToysAppInstance?.reader,
          globalThis._economicsInstance?.reader,
          globalThis._opusInstance?.reader,
          globalThis._homeSetupInstance?.reader
        ].filter(Boolean);

        readers.forEach(r => {
          try { r._updateBlockNoteBadges?.(); } catch (e) {}
          try { r._populateSidePanelNotes?.(); } catch (e) {}
        });

        [
          globalThis._cadPlanInstance?.aardvark,
          globalThis._quoraToysAppInstance?.aardvark,
          globalThis._economicsInstance?.aardvark,
          globalThis._opusInstance?.aardvark,
          globalThis._homeSetupInstance?.aardvark
        ].filter(Boolean).forEach(a => {
          try { a._highlightAnnotatedElements?.(); } catch (e) {}
        });
      }

      return {
        resolved: Array.from(resolvedIds),
        testReady: testUpdates.map(t => t.id)
      };
    }
  static generateSingleNotePrompt(note) {
      if (!note) return '';

      const [pageId, blockId] = (note.blockKey || `${note.pageId}:${note.blockId}`).split(':');
      const dossierId = note.dossierId || 'HomeSetup';

      let targetCls = `${pageId.charAt(0).toUpperCase() + pageId.slice(1)}Content`;
      let targetFile = `${dossierId}/js/${targetCls}.js`;

      if (globalThis[targetCls] && typeof globalThis[targetCls][blockId] === 'function') {
        // Confirmed method on content class
      } else if (blockId.startsWith('comp_')) {
        targetFile = `HomeSetup/content/${pageId}.html`;
      }

      let p = `# 🎯 LIVING SPEC DIRECTIVE: SURGICAL CODE MUTATION\n`;
      p += `**Dossier:** ${dossierId} • **Target Method/Block:** \`${targetCls}.${blockId}\`\n`;
      p += `**Target File:** \`${targetFile}\`\n`;
      if (note.xpath) p += `**DOM XPath:** \`${note.xpath}\`\n`;
      p += `\n---\n\n`;

      if (note.blockPreview) {
        p += `### Context Excerpt:\n> ${note.blockPreview.replace(/\n+/g, '\n> ')}\n\n`;
      }

      p += `### Author / Inventor Directive:\n"${note.text}"\n\n`;
      p += `### Execution Mandate:\n`;
      p += `Return the surgical method patch wrapped in a single markdown code fence so Luno can compile it instantly:\n\n`;
      p += `<` + `script data-file="${targetFile}" data-method="${targetCls}.${blockId}" data-action="patch">\n`;
      p += `// Complete updated implementation reflecting author directive...\n`;
      p += `<` + `/script>\n`;

      return p;
    }

  static async syncWithFleetLedger() {
      try {
        // 1. Fetch remote ledger from Port 8080 server
        const res = await fetch('/api/notes/sync', { method: 'GET' });
        if (!res.ok) return;
        const remoteNotes = await res.json();
        if (!Array.isArray(remoteNotes)) return;

        // 2. Merge with local storage
        const map = this.getLocalMap();
        let changed = false;

        remoteNotes.forEach(rn => {
          const key = rn.key || `${rn.dossierId}:${rn.pageId}:${rn.blockId}`;
          map[key] = map[key] || [];
          const existingIdx = map[key].findIndex(n => n.id === rn.id);
          if (existingIdx === -1) {
            map[key].push(rn);
            changed = true;
          } else if ((rn.updatedTimestamp || 0) > (map[key][existingIdx].updatedTimestamp || 0)) {
            map[key][existingIdx] = rn;
            changed = true;
          }
        });

        if (changed) {
          this.saveLocalMap(map);
          this._notify();
        }
      } catch (e) {
        // Running offline or outside local node server; keep local copy
      }
    }

    static async pushFleetLedgerUpdate(entry) {
      try {
        await fetch('/api/notes/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry)
        });
      } catch (e) {}
    }
    static async pushFleetLedgerUpdate(entry) {
      try {
        await fetch('/api/notes/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry)
        });
      } catch (e) {}
    }

  static renderNoteCard(note, onRefresh, dialogInstance) {
      const isTestReady = note.status === 'test_ready';
      const isResolved = note.status === 'resolved';

      const card = makeElement('div', {
        style: {
          background: isTestReady 
            ? 'rgba(192, 132, 252, 0.08)' 
            : (isResolved ? 'rgba(255,255,255,0.02)' : 'rgba(0, 242, 254, 0.05)'),
          borderLeft: `4px solid ${isTestReady ? '#c084fc' : (isResolved ? '#64748b' : '#00f2fe')}`,
          border: isTestReady ? '1.5px solid rgba(192, 132, 252, 0.4)' : '1px solid #1e293b',
          borderRadius: '6px',
          padding: '10px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px'
        }
      });

      // Top status line
      const header = makeElement('div', {
        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '10.5px' }
      }, [
        makeElement('span', {
          style: {
            color: isTestReady ? '#c084fc' : '#38bdf8',
            fontWeight: 'bold',
            display: 'flex',
            alignItems: 'center',
            gap: '4px'
          }
        }, isTestReady ? '🧪 LLM: Ready for Testing' : (note.author || 'Author')),
        makeElement('span', { style: { color: '#64748b' } }, new Date(note.timestamp).toLocaleTimeString())
      ]);
      card.appendChild(header);

      // Note body / Author original thought
      const textBody = makeElement('div', {
        style: {
          color: isResolved ? '#64748b' : '#f8fafc',
          textDecoration: isResolved ? 'line-through' : 'none',
          lineHeight: '1.45',
          fontSize: '11.5px'
        }
      }, note.text);
      card.appendChild(textBody);

      // If in Test-Ready state, display the LLM's test guidance and the verification button
      if (isTestReady && note.testInstructions) {
        const testBox = makeElement('div', {
          style: {
            background: 'rgba(15, 23, 42, 0.8)',
            border: '1px dashed #c084fc',
            borderRadius: '6px',
            padding: '8px 10px',
            marginTop: '4px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px'
          }
        }, [
          makeElement('strong', { style: { color: '#d2a8ff', fontSize: '10.5px' } }, '📋 How to test this fix:'),
          makeElement('div', { style: { color: '#cbd5e1', fontSize: '11px', lineHeight: '1.4' } }, note.testInstructions)
        ]);
        card.appendChild(testBox);
      }

      // Action buttons footer
      const actions = makeElement('div', {
        style: { display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '4px' }
      });

      if (isTestReady) {
        // THE "VERIFIED / GOT IT" BUTTON
        const verifyBtn = makeElement('button', {
          className: 'dr-nav-btn primary',
          style: {
            padding: '4px 12px',
            fontSize: '11px',
            fontWeight: 'bold',
            background: '#238636',
            borderColor: '#2ea043',
            color: '#fff'
          },
          onclick: async () => {
            // 1. Mark resolved
            await CadPlanItemNotes.updateNote(note.id, {
              status: 'resolved',
              verifiedTimestamp: Date.now()
            });

            // 2. Queue acknowledgment to Outbox
            const outboxFeedback = `✓ Verified fix for [${note.pageId}/${note.blockId}]: ${note.testInstructions || note.text}`;
            if (typeof OutboxQueue !== 'undefined' && OutboxQueue.addItem) {
              OutboxQueue.addItem(`Verification: ${note.blockId}`, outboxFeedback, { priority: 'low' });
            }

            if (dialogInstance) dialogInstance.close();
            if (onRefresh) onRefresh();
          }
        }, '✓ Verified — Got It!');
        actions.appendChild(verifyBtn);
      } else {
        const resolveBtn = makeElement('button', {
          className: 'dr-nav-btn',
          style: { padding: '2px 8px', fontSize: '10px', color: isResolved ? '#10b981' : '#f59e0b' },
          onclick: async () => {
            await CadPlanItemNotes.updateNote(note.id, { status: isResolved ? 'active' : 'resolved' });
            if (dialogInstance) dialogInstance.close();
            if (onRefresh) onRefresh();
          }
        }, isResolved ? '↺ Reopen' : '✓ Resolve');
        actions.appendChild(resolveBtn);
      }

      const deleteBtn = makeElement('button', {
        className: 'dr-nav-btn',
        style: { padding: '2px 8px', fontSize: '10px', color: '#ef4444' },
        onclick: async () => {
          if (confirm('Delete this directive?')) {
            await CadPlanItemNotes.deleteNote(note.id);
            if (dialogInstance) dialogInstance.close();
            if (onRefresh) onRefresh();
          }
        }
      }, '✕');
      actions.appendChild(deleteBtn);

      card.appendChild(actions);
      return card;
    }

  static _injectNoteStudioStyles() {
      if (document.getElementById('cadplan-studio-styles')) return;

      const css = `
        /* Studio Canvas Styles */
        .dr-note-studio-wrap {
          animation: dr-studio-scale-in 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
        }
        @keyframes dr-studio-scale-in {
          0% { transform: scale(0.97); opacity: 0; }
          100% { transform: scale(1); opacity: 1; }
        }

        /* Audio Waveform Equalizer Bars */
        .dr-audio-wave-bars {
          display: flex;
          align-items: center;
          gap: 3px;
          height: 14px;
        }
        .dr-wave-bar {
          width: 3px;
          height: 4px;
          background: #334155;
          border-radius: 2px;
          transition: height 0.15s ease, background 0.15s ease;
        }
        .dr-audio-wave-bars.active .dr-wave-bar {
          background: #00f2fe;
          animation: dr-wave-bounce 0.6s ease-in-out infinite alternate;
        }
        .dr-audio-wave-bars.active .dr-wave-bar:nth-child(2) { animation-delay: 0.15s; }
        .dr-audio-wave-bars.active .dr-wave-bar:nth-child(3) { animation-delay: 0.3s; }
        .dr-audio-wave-bars.active .dr-wave-bar:nth-child(4) { animation-delay: 0.45s; }

        @keyframes dr-wave-bounce {
          0% { height: 4px; }
          100% { height: 14px; }
        }

        /* Button Commit Flash */
        .dr-btn-commit-flash {
          animation: dr-commit-glow 0.35s ease-out forwards;
        }
        @keyframes dr-commit-glow {
          0% { box-shadow: 0 0 0 0 rgba(0, 242, 254, 0.8); transform: scale(0.98); }
          50% { box-shadow: 0 0 25px 6px rgba(0, 242, 254, 0.6); transform: scale(1.02); }
          100% { box-shadow: 0 0 10px 2px rgba(0, 242, 254, 0.3); transform: scale(1); }
        }

        .dr-note-count-pill {
          background: rgba(0, 242, 254, 0.15);
          border: 1px solid #00f2fe;
          color: #00f2fe;
          font-family: monospace;
          font-size: 10px;
          font-weight: bold;
          padding: 1px 7px;
          border-radius: 10px;
        }
      `;

      if (typeof applyCss === 'function') {
        applyCss(css, 'cadplan-studio-styles');
      } else {
        const s = document.createElement('style');
        s.id = 'cadplan-studio-styles';
        s.textContent = css;
        document.head.appendChild(s);
      }
    }

    static playHapticChime(type = 'commit') {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        const now = ctx.currentTime;

        if (type === 'commit') {
          // High-end dual glass ping (E5 -> G#5)
          osc.type = 'sine';
          osc.frequency.setValueAtTime(659.25, now);
          osc.frequency.exponentialRampToValueAtTime(830.61, now + 0.08);
          gain.gain.setValueAtTime(0.2, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
          osc.start(now);
          osc.stop(now + 0.36);
        } else if (type === 'mic-on') {
          // Ascending alert
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(440, now);
          osc.frequency.exponentialRampToValueAtTime(880, now + 0.06);
          gain.gain.setValueAtTime(0.15, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
          osc.start(now);
          osc.stop(now + 0.19);
        } else if (type === 'mic-off') {
          // Soft descending tone
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(660, now);
          osc.frequency.exponentialRampToValueAtTime(330, now + 0.06);
          gain.gain.setValueAtTime(0.12, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
          osc.start(now);
          osc.stop(now + 0.17);
        } else if (type === 'verify') {
          // Triumph major chord (C5 -> E5 -> G5)
          osc.type = 'sine';
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.12);
          gain.gain.setValueAtTime(0.25, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
          osc.start(now);
          osc.stop(now + 0.46);
        }
      } catch (e) {
        // AudioContext unavailable or blocked by browser gesture policy
      }
    }

  static _resolveDossierId(explicit = null, hostReader = null) {
      if (explicit) return explicit;
      if (hostReader?.options?.dossierId) return hostReader.options.dossierId;
      if (globalThis._activeDocumentReader?.options?.dossierId) {
        return globalThis._activeDocumentReader.options.dossierId;
      }
      if (hostReader?.brandTitle) return hostReader.brandTitle;
      if (globalThis._activeDocumentReader?.brandTitle) {
        return globalThis._activeDocumentReader.brandTitle;
      }
      if (typeof window !== 'undefined' && window.location?.pathname) {
        const segs = window.location.pathname.split('/').filter(Boolean);
        if (segs.length > 0 && !segs[0].endsWith('.html')) return segs[0];
      }
      return 'Document';
    }
}

globalThis.CadPlanItemNotes = CadPlanItemNotes;
if (typeof module !== 'undefined' && module.exports) module.exports = CadPlanItemNotes;