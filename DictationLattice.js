/**
 * DictationLattice: the pure model behind the dictation experiment. See Library/DictationDocs.js for the full design.
 *
 * span.segments = [ {type:'text', tokens:[...]} | {type:'choice', id, alts:[...], selected, engineAlt, pinned} ]
 *   engineAlt = what the speech engine currently believes (raw truth). selected = what is displayed.
 * span.joints   = { [resolvedTokenIndex]: {punct?:string, cap?:boolean} }  user edits to the joint AFTER that word.
 * No DOM access anywhere in this file. Engine events in -> state out. Replayable via static replay(log).
 */
class DictationLattice {

  constructor(opts = {}) {
      this.hotMs = opts.hotMs ?? 30000;
      this.warmMs = opts.warmMs ?? 180000;
      this.keepAlts = opts.keepAlts ?? 2;
      this.now = opts.now || (() => Date.now());
      this.perfNow = opts.perfNow || (() => (typeof performance !== 'undefined' && performance.now ? performance.now() : this.now()));
      this.latencyMs = opts.latencyMs ?? 350;
      this.mediaClock = typeof opts.mediaClock === 'function' ? opts.mediaClock : null;
      this.sessionStart = this.now();
      this.timingMarks = [];
      this.commandWindows = [];
      this.whisperWatermark = 0;
      this.recordLog = opts.recordLog !== false;
      this.spans = new Map();
      this.order = [];
      this.keyToSpan = new Map();
      this.writeAfter = null;
      this.corrections = new Map();
      this.listeners = new Set();
      this.log = [];
      this._n = 0;
      this._undoStack = [];
      this._redoStack = [];
    }
  static tokenize(text) { return String(text || '').trim().split(/\s+/).filter(Boolean); }
  static norm(t) { return t.toLowerCase(); }

  /** LCS token diff. Returns hunks {oa,ob,nb,ne}: old [oa,ob) replaced by new [nb,ne). */
  static diff(a, b) {
    const n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const hunks = [];
    let i = 0, j = 0, cur = null;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) {
        if (cur) { hunks.push(cur); cur = null; }
        i++; j++;
      } else {
        if (!cur) cur = { oa: i, ob: i, nb: j, ne: j };
        if (i < n && (j >= m || dp[i + 1][j] >= dp[i][j + 1])) { i++; cur.ob = i; }
        else { j++; cur.ne = j; }
      }
    }
    if (cur) hunks.push(cur);
    return hunks;
  }

  _id(p) { return p + (++this._n); }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _emit(type, spanId) { this.listeners.forEach(fn => { try { fn({ type, spanId }); } catch (e) { console.error(e); } }); }

  ingest(key, text, opts = {}) {
      let words = DictationLattice.tokenize(text);
      if (!words.length) return null;
      const now = this.now();
      const pNow = this.perfNow();
      const mediaNow = typeof this.mediaClock === 'function' ? (() => { try { const v = this.mediaClock(); return Number.isFinite(v) ? v : null; } catch (e) { return null; } })() : null;
      if (this.recordLog) this.log.push({ t: now, perfT: pNow, op: 'ingest', key, text, final: !!opts.final, asAlt: !!opts.asAlt, confidence: opts.confidence, mediaT: mediaNow });

      let span = this.spans.get(this.keyToSpan.get(key));
      if (!span) {
        if (opts.asAlt) return null;

        const prevSpan = this.writeAfter ? this.spans.get(this.writeAfter) : null;
        if (prevSpan && (now - prevSpan.lastT) < 4000) {
          const prevToks = this.items(prevSpan).filter(i => !i.empty && i.text).map(i => i.text.toLowerCase().replace(/[.,!?;:]+$/g, ''));
          const cleanNew = words.map(w => w.toLowerCase().replace(/[.,!?;:]+$/g, ''));
          if (prevToks.length > 0 && cleanNew.length === 1 && (now - prevSpan.lastT) < 1500 &&
              cleanNew[0] === prevToks[prevToks.length - 1]) {
            return null;
          }
          const maxK = Math.min(3, prevToks.length, cleanNew.length - 1);
          for (let k = maxK; k >= 2; k--) {
            let match = true;
            for (let j = 0; j < k; j++) {
              if (prevToks[prevToks.length - k + j] !== cleanNew[j]) { match = false; break; }
            }
            if (match) {
              words = words.slice(k);
              break;
            }
          }
        }

        let nearestSpeechStart = null;
        if (Array.isArray(this.timingMarks)) {
          for (let i = this.timingMarks.length - 1; i >= 0; i--) {
            const mk = this.timingMarks[i];
            if (mk.kind === 'speechstart' && now - mk.t >= 0 && now - mk.t <= 4500) {
              nearestSpeechStart = mk.t;
              break;
            }
          }
        }

        span = {
          id: this._id('s'), key, createdAt: now, lastT: now, lastInteract: 0, revCount: 1,
          perfStart: pNow,
          perfEnd: opts.final ? pNow : null,
          reconcileState: 'raw',
          lockedTokens: {},
          speechStart: nearestSpeechStart ?? Math.max(this.sessionStart, now - this.latencyMs),
          speechEnd: null,
          mediaT0: mediaNow,
          mediaT1: mediaNow,
          final: !!opts.final, collapsed: false, confidence: opts.confidence ?? null,
          segments: [{ type: 'text', tokens: words, firstT: now }], joints: {}
        };
        this.spans.set(span.id, span);
        this.keyToSpan.set(key, span.id);
        let idx = this.writeAfter === null ? 0 : this.order.indexOf(this.writeAfter) + 1;
        if (this.writeAfter !== null && idx === 0) idx = this.order.length;
        this.order.splice(idx, 0, span.id);
        this.writeAfter = span.id;
      } else {
        this._revise(span, words, opts);
        if (!opts.asAlt) {
          span.lastT = now;
          span.perfEnd = pNow;
          span.revCount++;
          if (mediaNow !== null) span.mediaT1 = mediaNow;
        }
        if (opts.final) {
          span.final = true;
          span.perfEnd = pNow;
          if (!span.speechEnd) span.speechEnd = now;
        }
      }
      this._emit('ingest', span.id);
      return span;
    }
  _revise(span, words, opts) {
        const now = this.now(), asAlt = !!opts.asAlt, segs = span.segments;
        const cells = [], oldFlat = [], segEnd = [];
        segs.forEach((s, si) => {
          const toks = s.type === 'text' ? s.tokens : s.alts.find(a => a.id === s.engineAlt).tokens;
          toks.forEach((t, k) => { cells.push({ seg: si, off: k }); oldFlat.push(t); });
          segEnd[si] = cells.length;
        });
        const n = oldFlat.length, m = words.length;
        const isChoice = si => segs[si].type === 'choice';
        const norm = DictationLattice.norm;

        const hunks = [];
        for (const raw of DictationLattice.diff(oldFlat.map(norm), words.map(norm))) {
          let { oa, ob, nb, ne } = raw, kind = 'reg';
          if (!asAlt) {
            if (oa === ob && (oa === n || oa === 0)) kind = 'ins';
            else if (nb === ne && ob === n && oa < ob && !(isChoice(cells[oa].seg) && cells[oa].off > 0)) kind = 'del';
            else if (nb === ne && oa === 0 && ob > 0 && !(ob < n && cells[ob].seg === cells[ob - 1].seg && isChoice(cells[ob].seg))) kind = 'del';
          }
          if (kind === 'reg') {
            if (oa === ob) { if (oa < n) { ob++; ne++; } else if (oa > 0) { oa--; nb--; } }
            else if (nb === ne) { if (ob < n) { ob++; ne++; } else if (oa > 0) { oa--; nb--; } }
            if (oa < n && isChoice(cells[oa].seg) && cells[oa].off > 0) { const d = cells[oa].off; oa -= d; nb -= d; }
            if (ob < n && ob > 0 && cells[ob].seg === cells[ob - 1].seg && isChoice(cells[ob].seg)) {
              const e = segEnd[cells[ob].seg]; ne += e - ob; ob = e;
            }
            oa = Math.max(0, Math.min(n, oa));
            ob = Math.max(oa, Math.min(n, ob));
            nb = Math.max(0, Math.min(m, nb));
            ne = Math.max(nb, Math.min(m, ne));
          }
          const last = hunks[hunks.length - 1];
          if (last && oa <= last.ob) {
            last.kind = 'reg';
            last.ob = Math.max(last.ob, ob);
            last.ne = Math.max(last.ne, ne);
          } else {
            hunks.push({ oa, ob, nb, ne, kind });
          }
        }

        const out = [];
        const pushText = (toks, firstT = now) => {
          if (!toks.length) return;
          const l = out[out.length - 1];
          if (l && l.type === 'text' && l.firstT === firstT) l.tokens = l.tokens.concat(toks);
          else out.push({ type: 'text', tokens: toks.slice(), firstT });
        };
        const unchanged = (x, y, ns) => {
          let p = x;
          while (p < y) {
            const c = cells[p], seg = segs[c.seg];
            if (seg.type === 'choice') {
              const e = seg.alts.find(a => a.id === seg.engineAlt);
              if (!asAlt) { e.last = now; e.count++; }
              out.push(seg);
              p += Math.max(1, e.tokens.length);
            } else {
              let q = p;
              while (q < y && cells[q].seg === c.seg) q++;
              const keepT = seg.firstT ?? span.createdAt;
              if (asAlt) {
                pushText(oldFlat.slice(p, q), keepT);
              } else {
                const sIdx = Math.max(0, ns + (p - x));
                const eIdx = Math.min(m, Math.max(sIdx, ns + (q - x)));
                const slice = words.slice(sIdx, eIdx);
                pushText(slice.length ? slice : oldFlat.slice(p, q), keepT);
              }
              p = q;
            }
          }
        };
        let pos = 0;
        for (const h of hunks) {
          unchanged(pos, h.oa, Math.max(0, h.nb - (h.oa - pos)));
          if (h.kind === 'ins') pushText(words.slice(Math.max(0, h.nb), Math.min(m, h.ne)), now);
          else if (h.kind === 'reg') out.push(this._region(span, h, cells, segs, oldFlat, words, asAlt, now));
          pos = h.ob;
        }
        unchanged(pos, n, Math.max(0, m - (n - pos)));
        span.segments = out;
      }
  _region(span, h, cells, segs, oldFlat, words, asAlt, now) {
    const oldTok = oldFlat.slice(h.oa, h.ob), newTok = words.slice(h.nb, h.ne);
    const key = t => t.join(' ');
    const mk = (tokens, source, first, last, count) => ({ id: this._id('a'), tokens, source, first, last, count });
    const newSource = asAlt ? 'nbest' : 'engine';
    const pieces = [];
    let p = h.oa;
    while (p < h.ob) {
      const c = cells[p], seg = segs[c.seg];
      if (seg.type === 'choice') {
        pieces.push({ choice: seg });
        p += Math.max(1, seg.alts.find(a => a.id === seg.engineAlt).tokens.length);
      } else {
        let q = p;
        while (q < h.ob && cells[q].seg === c.seg) q++;
        pieces.push({ tokens: oldFlat.slice(p, q) });
        p = q;
      }
    }

    // a) revision lands exactly on an existing choice point
    if (pieces.length === 1 && pieces[0].choice) {
      const ch = pieces[0].choice;
      let alt = ch.alts.find(a => key(a.tokens) === key(newTok));
      if (alt) { if (!asAlt) { alt.last = now; alt.count++; } }
      else { alt = mk(newTok, newSource, now, now, 1); ch.alts.push(alt); }
      if (!asAlt) { ch.engineAlt = alt.id; if (!ch.pinned) ch.selected = alt.id; }
      return ch;
    }

    // b) plain text region becomes a new choice point
    if (pieces.every(pc => !pc.choice)) {
      const oldAlt = mk(oldTok, 'engine', span.createdAt, span.lastT, Math.max(1, span.revCount));
      const newAlt = mk(newTok, newSource, now, now, 1);
      const eng = asAlt ? oldAlt : newAlt;
      return { type: 'choice', id: this._id('c'), alts: [oldAlt, newAlt], selected: eng.id, engineAlt: eng.id, pinned: false };
    }

    // c) hunk bridges several choice points / text: merge, re-padding every alternative to the full range
    const engTok = pieces.map(pc => pc.choice ? pc.choice.alts.find(a => a.id === pc.choice.engineAlt).tokens : pc.tokens);
    const alts = new Map();
    const add = (tokens, source, first, last, count) => {
      const k = key(tokens); let a = alts.get(k);
      if (a) { a.count += count; a.last = Math.max(a.last, last); } else { a = mk(tokens, source, first, last, count); alts.set(k, a); }
      return a;
    };
    const eo = add(engTok.flat(), 'engine', span.createdAt, span.lastT, Math.max(1, span.revCount));
    let pinnedAlt = null;
    pieces.forEach((pc, i) => {
      if (!pc.choice) return;
      const c = pc.choice;
      c.alts.forEach(a => {
        if (a.id === c.engineAlt) return;
        const padded = add(engTok.map((t, j) => j === i ? a.tokens : t).flat(), a.source, a.first, a.last, a.count);
        if (c.pinned && a.id === c.selected && !pinnedAlt) pinnedAlt = padded;
      });
      if (c.pinned && c.selected === c.engineAlt && !pinnedAlt) pinnedAlt = eo;
    });
    const na = add(newTok, newSource, now, now, 1);
    const eng = asAlt ? eo : na;
    const sel = pinnedAlt || eng;
    return { type: 'choice', id: this._id('c'), alts: [...alts.values()], selected: sel.id, engineAlt: eng.id, pinned: !!pinnedAlt };
  }

  // ---------- user actions ----------
  findChoice(id) {
    for (const span of this.spans.values()) for (const choice of span.segments) {
      if (choice.type === 'choice' && choice.id === id) return { span, choice };
    }
    return null;
  }

  select(choiceId, altId, opts = {}) {
    const f = this.findChoice(choiceId); if (!f) return false;
    const alt = f.choice.alts.find(a => a.id === altId); if (!alt) return false;
    if (this.recordLog) this.log.push({ t: this.now(), op: 'select', choiceId, altId });
    f.choice.selected = altId;
    f.choice.pinned = opts.pin !== false;
    f.span.lastInteract = this.now();
    if (f.choice.pinned) this._learn(f.choice, alt);
    this._emit('select', f.span.id);
    return true;
  }

  addAlternative(choiceId, text) {
    if (this.recordLog) this.log.push({ t: this.now(), op: 'addAlt', choiceId, text });
    return this._addAlt(choiceId, text);
  }

  _addAlt(choiceId, text) {
    const f = this.findChoice(choiceId); if (!f) return false;
    const tokens = DictationLattice.tokenize(text);
    let alt = f.choice.alts.find(a => a.tokens.join(' ') === tokens.join(' '));
    if (!alt) {
      const now = this.now();
      alt = { id: this._id('a'), tokens, source: 'user', first: now, last: now, count: 1 };
      f.choice.alts.push(alt);
    }
    f.choice.selected = alt.id; f.choice.pinned = true;
    f.span.lastInteract = this.now();
    this._learn(f.choice, alt);
    this._emit('select', f.span.id);
    return true;
  }

  editWord(spanId, idx, text, opts = {}) {
      const span = this.spans.get(spanId); if (!span) return false;
      if (this.recordLog && !opts.noUndo) this.pushUndo(text ? 'Edit word' : 'Delete word');
      if (this.recordLog) this.log.push({ t: this.now(), op: 'editWord', spanId, idx, text });
      let p = 0;
      for (let si = 0; si < span.segments.length; si++) {
        const seg = span.segments[si];
        const toks = seg.type === 'text' ? seg.tokens : seg.alts.find(a => a.id === seg.selected).tokens;
        const n = seg.type === 'text' ? toks.length : Math.max(1, toks.length);
        if (idx < p + n) {
          if (seg.type === 'choice') return this._addAlt(seg.id, text);
          const k = idx - p, now = this.now();
          const eng = { id: this._id('a'), tokens: [toks[k]], source: 'engine', first: span.createdAt, last: span.lastT, count: Math.max(1, span.revCount) };
          const usr = { id: this._id('a'), tokens: DictationLattice.tokenize(text), source: 'user', first: now, last: now, count: 1 };
          const choice = { type: 'choice', id: this._id('c'), alts: [eng, usr], selected: usr.id, engineAlt: eng.id, pinned: true };
          const before = toks.slice(0, k), after = toks.slice(k + 1), repl = [];
          if (before.length) repl.push({ type: 'text', tokens: before });
          repl.push(choice);
          if (after.length) repl.push({ type: 'text', tokens: after });
          span.segments.splice(si, 1, ...repl);
          span.lastInteract = now;
          this._learn(choice, usr);
          this._emit('select', spanId);
          return true;
        }
        p += n;
      }
      return false;
    }

  setJoint(spanId, idx, patch, opts = {}) {
      const span = this.spans.get(spanId); if (!span) return false;
      if (this.recordLog && !opts.noUndo) this.pushUndo('Joint edit');
      if (this.recordLog) this.log.push({ t: this.now(), op: 'joint', spanId, idx, patch });
      span.joints = span.joints || {};
      const j = { ...(span.joints[idx] || {}) };
      for (const k of Object.keys(patch)) { if (patch[k] === null || patch[k] === undefined) delete j[k]; else j[k] = patch[k]; }
      if (Object.keys(j).length) span.joints[idx] = j; else delete span.joints[idx];
      span.lastInteract = this.now();
      this._emit('joint', spanId);
      return true;
    }
  jointFor(spanId, idx) { const s = this.spans.get(spanId); return (s && s.joints && s.joints[idx]) || null; }

  unpin(choiceId) {
    const f = this.findChoice(choiceId); if (!f) return false;
    if (this.recordLog) this.log.push({ t: this.now(), op: 'unpin', choiceId });
    f.choice.pinned = false; f.choice.selected = f.choice.engineAlt;
    this._emit('select', f.span.id);
    return true;
  }

  splitSpanAt(spanId, tokenIndex) {
      const span = this.spans.get(spanId);
      if (!span) return;
      const items = this.items(span);
      if (tokenIndex <= 0) {
        const orderIdx = this.order.indexOf(spanId);
        this.writeAfter = orderIdx > 0 ? this.order[orderIdx - 1] : null;
        this._emit('head', this.writeAfter);
        return;
      }
      if (tokenIndex >= items.length) {
        this.writeAfter = spanId;
        this._emit('head', spanId);
        return;
      }

      const segsA = [];
      const segsB = [];
      let cursor = 0;
      for (const seg of (span.segments || [])) {
        if (seg.type === 'text') {
          const len = seg.tokens.length;
          if (cursor + len <= tokenIndex) {
            segsA.push({ ...seg, tokens: seg.tokens.slice() });
          } else if (cursor >= tokenIndex) {
            segsB.push({ ...seg, tokens: seg.tokens.slice() });
          } else {
            const cut = tokenIndex - cursor;
            const left = seg.tokens.slice(0, cut);
            const right = seg.tokens.slice(cut);
            if (left.length) segsA.push({ ...seg, tokens: left });
            if (right.length) segsB.push({ ...seg, tokens: right });
          }
          cursor += len;
        } else {
          const sel = seg.alts.find(a => a.id === seg.selected);
          const toks = sel ? sel.tokens : [];
          const len = Math.max(1, toks.length);
          if (cursor + len <= tokenIndex) {
            segsA.push(JSON.parse(JSON.stringify(seg)));
          } else if (cursor >= tokenIndex) {
            segsB.push(JSON.parse(JSON.stringify(seg)));
          } else {
            const cut = tokenIndex - cursor;
            const left = toks.slice(0, cut);
            const right = toks.slice(cut);
            if (left.length) segsA.push({ type: 'text', tokens: left, firstT: span.createdAt });
            if (right.length) segsB.push({ type: 'text', tokens: right, firstT: span.lastT });
          }
          cursor += len;
        }
      }

      const now = this.now();
      const idA = this._id('s');
      const idB = this._id('s');
      const spanA = {
        id: idA, key: `split:${idA}`, createdAt: span.createdAt, lastT: now, lastInteract: now,
        speechStart: span.speechStart ?? null, speechEnd: null,
        mediaT0: span.mediaT0 ?? null, mediaT1: span.mediaT1 ?? null,
        revCount: 1, final: true, collapsed: false, confidence: span.confidence,
        segments: segsA, joints: {}, styles: {}
      };
      const spanB = {
        id: idB, key: `split:${idB}`, createdAt: now, lastT: span.lastT, lastInteract: now,
        speechStart: null, speechEnd: span.speechEnd ?? null,
        mediaT0: span.mediaT0 ?? null, mediaT1: span.mediaT1 ?? null,
        revCount: 1, final: true, collapsed: false, confidence: span.confidence,
        segments: segsB, joints: {}, styles: {}
      };
      for (const [k, v] of Object.entries(span.joints || {})) {
        const idx = +k;
        if (idx < tokenIndex) spanA.joints[idx] = { ...v };
        else spanB.joints[idx - tokenIndex] = { ...v };
      }
      for (const [k, v] of Object.entries(span.styles || {})) {
        const idx = +k;
        if (idx < tokenIndex) spanA.styles[idx] = { ...v };
        else spanB.styles[idx - tokenIndex] = { ...v };
      }
      this.spans.delete(spanId);
      this.keyToSpan.delete(span.key);
      this.spans.set(idA, spanA);
      this.spans.set(idB, spanB);
      this.keyToSpan.set(spanA.key, idA);
      this.keyToSpan.set(spanB.key, idB);
      const oIdx = this.order.indexOf(spanId);
      if (oIdx !== -1) {
        this.order.splice(oIdx, 1, idA, idB);
      } else {
        this.order.push(idA, idB);
      }
      this.writeAfter = idA;
      if (this.recordLog) this.log.push({ t: now, op: 'splitSpan', spanId, tokenIndex, idA, idB });
      this._emit('head', idA);
      this._emit('change', idA);
    }
  setWriteHead(spanId) {
    if (spanId !== null && !this.spans.has(spanId)) return;
    if (this.recordLog) this.log.push({ t: this.now(), op: 'head', spanId });
    this.writeAfter = spanId;
    this._emit('head', spanId);
  }

  touch(spanId) { const s = this.spans.get(spanId); if (s) s.lastInteract = this.now(); }

  _learn(choice, alt) {
    const eng = choice.alts.find(a => a.id === choice.engineAlt);
    const heard = eng.tokens.join(' '), chose = alt.tokens.join(' ');
    if (heard === chose) return;
    const k = heard + '|' + chose;
    this.corrections.set(k, (this.corrections.get(k) || 0) + 1);
  }

  suggestedRules(min = 2) {
    return [...this.corrections.entries()].filter(([, c]) => c >= min).map(([k, c]) => {
      const [heard, chose] = k.split('|'); return { heard, chose, count: c };
    });
  }

  finalizeAll() {
      let changed = false;
      for (let i = this.order.length - 1; i >= 0; i--) {
        const id = this.order[i];
        const s = this.spans.get(id);
        if (!s || s.final) continue;
        if (i > 0) {
          const prevSpan = this.spans.get(this.order[i - 1]);
          const curToks = this.items(s).filter(x => !x.empty && x.text).map(x => x.text);
          const prevToks = prevSpan ? this.items(prevSpan).filter(x => !x.empty && x.text).map(x => x.text) : [];
          if (curToks.length === 1 && prevToks.length > 0 &&
              curToks[0].toLowerCase() === prevToks[prevToks.length - 1].toLowerCase()) {
            this.spans.delete(id);
            this.keyToSpan.delete(s.key);
            this.order.splice(i, 1);
            if (this.writeAfter === id) {
              this.writeAfter = this.order[i - 1] || null;
            }
            changed = true;
            continue;
          }
        }
        s.final = true;
        changed = true;
      }
      if (changed) this._emit('finalize');
    }

  items(span) {
      const out = [];
      let idx = 0;
      const baseT = this.sessionStart || 0;
      const lat = this.latencyMs ?? 350;
      const spanOnset = Math.max(0, (span.speechStart ?? (span.createdAt - lat)) - baseT);
      const saved = span.collapsed && Array.isArray(span.savedWordTimings) ? span.savedWordTimings : null;

      let cursorMs = spanOnset;
      const spreadTokens = (toks, targetEndMs, quality, emitFn) => {
        const chars = toks.map(t => Math.max(2, String(t || '').length));
        const totalChars = chars.reduce((a, b) => a + b, 0) || 1;
        const startMs = cursorMs;
        const minDur = Math.max(120, toks.length * 140);
        const endMs = Math.max(startMs + minDur, targetEndMs);
        const spanDur = endMs - startMs;
        let acc = startMs;
        toks.forEach((t, k) => {
          const wDur = (chars[k] / totalChars) * spanDur;
          const t0 = Math.round(acc);
          const t1 = Math.round(acc + wDur);
          acc += wDur;
          const sv = saved && saved[idx] ? saved[idx] : null;
          emitFn(t, k, sv ? sv.t0 : t0, sv ? sv.t1 : t1, sv ? sv.quality : quality);
        });
        cursorMs = Math.round(endMs);
      };

      for (const seg of span.segments) {
        if (seg.type === 'text') {
          const segHeardEnd = Math.max(0, ((seg.firstT ?? span.createdAt) - lat) - baseT);
          const estEnd = Math.max(cursorMs + seg.tokens.length * 180, segHeardEnd);
          spreadTokens(seg.tokens, estEnd, 'estimated', (t, _k, t0, t1, quality) => {
            out.push({ text: t, spanId: span.id, choiceId: null, source: 'engine', t0, t1, quality, idx: idx++ });
          });
        } else {
          const a = seg.alts.find(x => x.id === seg.selected);
          const src = (a && a.source) || 'engine';
          const engineAlts = seg.alts.filter(x => x.source === 'engine');
          const refAlts = engineAlts.length ? engineAlts : seg.alts;
          const earliestFirst = Math.min(...refAlts.map(x => x.first ?? span.createdAt));
          const inheritedEnd = Math.max(0, (earliestFirst - lat) - baseT);
          if (!a || !a.tokens.length) {
            const sv = saved && saved[idx] ? saved[idx] : null;
            out.push({
              text: '', empty: true, spanId: span.id, choiceId: seg.id, alts: seg.alts.length, pinned: seg.pinned, source: src,
              t0: sv ? sv.t0 : Math.round(cursorMs), t1: sv ? sv.t1 : Math.round(cursorMs), quality: sv ? sv.quality : 'estimated',
              idx: idx++
            });
          } else {
            const { lead, tail } = DictationLattice.choiceCoreBounds(seg);
            const coreEnd = a.tokens.length - tail;
            const estEnd = Math.max(cursorMs + a.tokens.length * 160, inheritedEnd);
            spreadTokens(a.tokens, estEnd, 'estimated', (t, k, t0, t1, quality) => {
              const inCore = k >= lead && k < coreEnd;
              out.push({
                text: t,
                spanId: span.id,
                choiceId: inCore ? seg.id : null,
                alts: inCore ? seg.alts.length : 1,
                pinned: inCore ? seg.pinned : false,
                source: inCore ? src : 'engine',
                t0, t1, quality,
                idx: idx++
              });
            });
          }
        }
      }
      return out;
    }
  allItems() {
    const out = [];
    for (const id of this.order) { const s = this.spans.get(id); if (s) this.items(s).forEach(i => out.push(i)); }
    return out;
  }

  // ---------- time / aging ----------
  _age(span) { return this.now() - Math.max(span.lastT, span.lastInteract || 0); }

  tierOf(span) {
    const age = this._age(span);
    if (!span.final && age < 15000) return 'hot';
    return age < this.hotMs ? 'hot' : age < this.warmMs ? 'warm' : 'cold';
  }

  _normalize(span) {
    const out = [];
    for (const s of span.segments) {
      let seg = s;
      if (seg.type === 'choice' && seg.alts.length === 1) seg = { type: 'text', tokens: seg.alts[0].tokens.slice() };
      if (seg.type === 'text') {
        if (!seg.tokens.length) continue;
        const l = out[out.length - 1];
        if (l && l.type === 'text') l.tokens = l.tokens.concat(seg.tokens);
        else out.push({ type: 'text', tokens: seg.tokens.slice() });
      } else out.push(seg);
    }
    span.segments = out;
  }

  compact() {
      let changed = false;
      for (const span of this.spans.values()) {
        if (span.collapsed) continue;
        const tier = this.tierOf(span);
        if (tier === 'hot') continue;
        if (tier === 'warm') {
          for (const s of span.segments) {
            if (s.type !== 'choice' || s.alts.length <= this.keepAlts + 2) continue;
            const keep = new Set([s.selected, s.engineAlt]);
            s.alts.slice().sort((a, b) => b.last - a.last).forEach(a => { if (keep.size < 2 + this.keepAlts) keep.add(a.id); });
            s.alts = s.alts.filter(a => keep.has(a.id));
            changed = true;
          }
          this._normalize(span);
        } else {
          const resolved = this.items(span).filter(i => !i.empty);
          span.savedWordTimings = resolved.map(i => ({ t0: i.t0, t1: i.t1, quality: i.quality || 'estimated' }));
          const toks = resolved.map(i => i.text);
          span.segments = toks.length ? [{ type: 'text', tokens: toks, firstT: span.createdAt }] : [];
          span.collapsed = true;
          changed = true;
        }
      }
      return changed;
    }
  stats() {
    const st = { spans: this.spans.size, hot: 0, warm: 0, cold: 0, choices: 0, alts: 0, corrections: this.corrections.size };
    for (const s of this.spans.values()) {
      st[this.tierOf(s)]++;
      s.segments.forEach(g => { if (g.type === 'choice') { st.choices++; st.alts += g.alts.length; } });
    }
    return st;
  }

  reset(opts = {}) {
      if (!opts.keepUndo && this.order.length && this.recordLog) {
        this.pushUndo('Clear');
      } else if (opts.clearHistory) {
        this._undoStack = [];
        this._redoStack = [];
      }
      this.spans.clear(); this.order = []; this.keyToSpan.clear(); this.writeAfter = null; this.log = [];
      this._emit('reset');
    }

  static replay(log, opts = {}) {
      let t = log.length ? log[0].t : 0;
      const L = new DictationLattice({ ...opts, now: () => t, recordLog: false });
      for (const e of log) {
        t = e.t;
        if (e.op === 'mark') L.markTiming(e.kind);
        else if (e.op === 'ingest') L.ingest(e.key, e.text, { final: e.final, asAlt: e.asAlt, confidence: e.confidence });
        else if (e.op === 'select') L.select(e.choiceId, e.altId);
        else if (e.op === 'addAlt') L.addAlternative(e.choiceId, e.text);
        else if (e.op === 'editWord') L.editWord(e.spanId, e.idx, e.text);
        else if (e.op === 'joint') L.setJoint(e.spanId, e.idx, e.patch);
        else if (e.op === 'unpin') L.unpin(e.choiceId);
        else if (e.op === 'head') L.setWriteHead(e.spanId);
      }
      return L;
    }

  _snapshot() {
        const spans = [];
        for (const id of this.order) {
          const s = this.spans.get(id);
          if (!s) continue;
          spans.push({
            id: s.id,
            key: s.key,
            createdAt: s.createdAt,
            lastT: s.lastT,
            lastInteract: s.lastInteract || 0,
            revCount: s.revCount,
            speechStart: s.speechStart ?? null,
            speechEnd: s.speechEnd ?? null,
            mediaT0: s.mediaT0 ?? null,
            mediaT1: s.mediaT1 ?? null,
            savedWordTimings: s.savedWordTimings ? JSON.parse(JSON.stringify(s.savedWordTimings)) : null,
            final: !!s.final,
            collapsed: !!s.collapsed,
            confidence: s.confidence ?? null,
            segments: JSON.parse(JSON.stringify(s.segments || [])),
            joints: JSON.parse(JSON.stringify(s.joints || {})),
            styles: JSON.parse(JSON.stringify(s.styles || {}))
          });
        }
        return {
          order: this.order.slice(),
          writeAfter: this.writeAfter,
          _n: this._n,
          spans
        };
      }
  _restoreSnapshot(snap) {
      if (!snap) return;
      this.spans.clear();
      this.keyToSpan.clear();
      this.order = (snap.order || []).slice();
      this.writeAfter = snap.writeAfter ?? null;
      this._n = Math.max(this._n, snap._n || 0);
      for (const s of (snap.spans || [])) {
        const clone = {
          ...s,
          segments: JSON.parse(JSON.stringify(s.segments || [])),
          joints: JSON.parse(JSON.stringify(s.joints || {})),
          styles: JSON.parse(JSON.stringify(s.styles || {}))
        };
        this.spans.set(clone.id, clone);
        this.keyToSpan.set(clone.key, clone.id);
      }
      this._emit('restore', null);
    }

  pushUndo(label = 'Edit') {
      this._undoStack.push({ label, snap: this._snapshot() });
      if (this._undoStack.length > 60) this._undoStack.shift();
      this._redoStack.length = 0;
      this._emit('undoState', null);
    }

  canUndo() { return this._undoStack.length > 0; }

  canRedo() { return this._redoStack.length > 0; }

  undo() {
      if (!this._undoStack.length) return { ok: false };
      const entry = this._undoStack.pop();
      this._redoStack.push({ label: entry.label, snap: this._snapshot() });
      this._restoreSnapshot(entry.snap);
      this._emit('undoState', null);
      return { ok: true, label: entry.label };
    }

  redo() {
      if (!this._redoStack.length) return { ok: false };
      const entry = this._redoStack.pop();
      this._undoStack.push({ label: entry.label, snap: this._snapshot() });
      this._restoreSnapshot(entry.snap);
      this._emit('undoState', null);
      return { ok: true, label: entry.label };
    }

  setTokenStyle(spanId, idx, patch, opts = {}) {
      const span = this.spans.get(spanId);
      if (!span) return false;
      if (this.recordLog && !opts.noUndo) this.pushUndo('Format');
      span.styles = span.styles || {};
      const st = { ...(span.styles[idx] || {}) };
      for (const k of Object.keys(patch || {})) {
        const v = patch[k];
        if (v === null || v === undefined || (v === false && k !== 'cap')) delete st[k];
        else st[k] = v;
      }
      if (Object.keys(st).length) span.styles[idx] = st;
      else delete span.styles[idx];
      span.lastInteract = this.now();
      this._emit('style', spanId);
      return true;
    }
  styleFor(spanId, idx) {
      const s = this.spans.get(spanId);
      return (s && s.styles && s.styles[idx]) || null;
    }

  spliceTokenRange(startSpanId, startIdx, endSpanId, endIdx, newTokens, opts = {}) {
          const cleanNew = Array.isArray(newTokens) ? newTokens.filter(Boolean) : DictationLattice.tokenize(newTokens);
          const isInsert = Boolean(opts.insertAfter);

          const siA = isInsert
            ? this.order.indexOf(opts.insertAfter.spanId)
            : this.order.indexOf(startSpanId);
          const siB = isInsert
            ? siA
            : this.order.indexOf(endSpanId);
          if (siA === -1 || siB === -1 || siA > siB) return false;

          const spanIds = this.order.slice(siA, siB + 1);
          const flat = [];
          for (const sid of spanIds) {
            const sp = this.spans.get(sid);
            if (!sp) continue;
            const items = this.items(sp);
            for (const it of items) {
              if (it.empty) continue;
              flat.push({
                text: it.text,
                spanId: sid,
                origIdx: it.idx,
                joint: (sp.joints && sp.joints[it.idx]) ? { ...sp.joints[it.idx] } : null,
                style: (sp.styles && sp.styles[it.idx]) ? { ...sp.styles[it.idx] } : null
              });
            }
          }

          let startPos = 0;
          let endPos = -1;
          if (isInsert) {
            const ins = opts.insertAfter;
            if (ins.idx < 0) {
              startPos = 0;
              endPos = -1;
            } else {
              const found = flat.findIndex(f => f.spanId === ins.spanId && f.origIdx === ins.idx);
              if (found === -1) return false;
              startPos = found + 1;
              endPos = startPos - 1;
            }
          } else {
            startPos = flat.findIndex(f => f.spanId === startSpanId && f.origIdx >= startIdx);
            endPos = flat.findIndex(f => f.spanId === endSpanId && f.origIdx === endIdx);
            if (endPos === -1) {
              for (let k = flat.length - 1; k >= 0; k--) {
                if (flat[k].spanId === endSpanId && flat[k].origIdx <= endIdx) { endPos = k; break; }
              }
            }
            if (endPos === -1) {
              endPos = flat.findIndex(f => f.spanId === endSpanId && f.origIdx >= endIdx);
            }
            if (startPos === -1 || endPos === -1 || startPos > endPos) return false;
          }

          if (this.recordLog && !opts.noUndo) {
            this.pushUndo(opts.label || 'Voice edit');
          }

          const before = flat.slice(0, startPos);
          const midOld = endPos >= startPos ? flat.slice(startPos, endPos + 1) : [];
          const after = endPos >= startPos ? flat.slice(endPos + 1) : flat.slice(startPos);
          const midNew = cleanNew.map(t => ({ text: t, joint: null, style: null }));

          if (midOld.length > 0 && midNew.length > 0) {
            const trailingJoint = midOld[midOld.length - 1].joint;
            if (trailingJoint) {
              const lastWord = (midNew[midNew.length - 1].text || '').toLowerCase();
              const prevWord = midNew.length >= 2 ? (midNew[midNew.length - 2].text || '').toLowerCase() : '';
              const punctWords = new Set(['period', 'comma', 'colon', 'semicolon', 'newline', 'paragraph', 'line', 'mark', 'point']);
              const newSuppliesPunct = /[.,!?;:]$/.test(lastWord) || (punctWords.has(lastWord) && prevWord !== 'literal');
              if (!newSuppliesPunct) {
                midNew[midNew.length - 1].joint = { ...trailingJoint };
              } else if (trailingJoint.cap !== undefined) {
                midNew[midNew.length - 1].joint = { cap: trailingJoint.cap };
              }
            }
            const inheritedStyle = midOld[0].style;
            if (inheritedStyle) midNew.forEach(m => { m.style = { ...inheritedStyle }; });
          }

          const now = this.now();
          const firstSpan = this.spans.get(spanIds[0]);
          const segments = [];
          if (before.length) segments.push({ type: 'text', tokens: before.map(x => x.text) });

          if (midOld.length > 0 && midNew.length > 0) {
            const eng = {
              id: this._id('a'),
              tokens: midOld.map(x => x.text),
              source: 'engine',
              first: firstSpan.createdAt,
              last: firstSpan.lastT,
              count: Math.max(1, firstSpan.revCount)
            };
            const usr = {
              id: this._id('a'),
              tokens: midNew.map(x => x.text),
              source: 'user',
              first: now,
              last: now,
              count: 1
            };
            const choice = {
              type: 'choice',
              id: this._id('c'),
              alts: [eng, usr],
              selected: usr.id,
              engineAlt: eng.id,
              pinned: true
            };
            segments.push(choice);
            this._learn(choice, usr);
          } else if (midNew.length > 0) {
            const lastSeg = segments[segments.length - 1];
            if (lastSeg && lastSeg.type === 'text') {
              lastSeg.tokens = lastSeg.tokens.concat(midNew.map(x => x.text));
            } else {
              segments.push({ type: 'text', tokens: midNew.map(x => x.text) });
            }
          }

          if (after.length) {
            const lastSeg = segments[segments.length - 1];
            if (lastSeg && lastSeg.type === 'text') {
              lastSeg.tokens = lastSeg.tokens.concat(after.map(x => x.text));
            } else {
              segments.push({ type: 'text', tokens: after.map(x => x.text) });
            }
          }

          const combined = [...before, ...midNew, ...after];
          const newJoints = {};
          const newStyles = {};
          combined.forEach((tok, idx) => {
            if (tok.joint && Object.keys(tok.joint).length) newJoints[idx] = tok.joint;
            if (tok.style && Object.keys(tok.style).length) newStyles[idx] = tok.style;
          });

          const mergedSpan = {
            id: firstSpan.id,
            key: firstSpan.key,
            createdAt: firstSpan.createdAt,
            lastT: now,
            lastInteract: now,
            revCount: firstSpan.revCount + 1,
            final: true,
            collapsed: false,
            confidence: firstSpan.confidence,
            segments,
            joints: newJoints,
            styles: newStyles
          };

          const wasWriteAfterInside = spanIds.includes(this.writeAfter);
          for (let k = 1; k < spanIds.length; k++) {
            const rem = this.spans.get(spanIds[k]);
            if (rem) {
              this.keyToSpan.delete(rem.key);
              this.spans.delete(rem.id);
            }
          }

          if (!combined.length) {
            this.keyToSpan.delete(firstSpan.key);
            this.spans.delete(firstSpan.id);
            this.order.splice(siA, spanIds.length);
            if (wasWriteAfterInside) {
              this.writeAfter = siA > 0 ? this.order[siA - 1] : null;
            }
          } else {
            this.spans.set(mergedSpan.id, mergedSpan);
            this.order.splice(siA, spanIds.length, mergedSpan.id);
            if (wasWriteAfterInside) this.writeAfter = mergedSpan.id;
          }

          if (this.recordLog) {
            this.log.push({ t: now, op: 'splice', startSpanId, startIdx, endSpanId, endIdx, newTokens: cleanNew });
          }
          this._emit('splice', mergedSpan.id);
          return true;
        }
  moveTokenRange(srcStartSpanId, srcStartIdx, srcEndSpanId, srcEndIdx, destSpanId, destIdx, insertAfter = true, opts = {}) {
      if (!this.order.length) return false;
      if (this.recordLog && !opts.noUndo) {
        this.pushUndo(opts.label || 'Move words');
      }

      // Flatten entire lattice into linear token array preserving joints & styles
      const flat = [];
      for (const sid of this.order) {
        const sp = this.spans.get(sid);
        if (!sp) continue;
        for (const it of this.items(sp)) {
          if (it.empty) continue;
          flat.push({
            text: it.text,
            spanId: sid,
            origIdx: it.idx,
            joint: (sp.joints && sp.joints[it.idx]) ? { ...sp.joints[it.idx] } : null,
            style: (sp.styles && sp.styles[it.idx]) ? { ...sp.styles[it.idx] } : null
          });
        }
      }

      const sPos = flat.findIndex(f => f.spanId === srcStartSpanId && f.origIdx >= srcStartIdx);
      const ePos = flat.findIndex(f => f.spanId === srcEndSpanId && f.origIdx >= srcEndIdx);
      const dPosRaw = flat.findIndex(f => f.spanId === destSpanId && f.origIdx >= destIdx);
      if (sPos === -1 || ePos === -1 || dPosRaw === -1 || sPos > ePos) return false;

      const dPos = insertAfter ? dPosRaw + 1 : dPosRaw;
      if (dPos >= sPos && dPos <= ePos + 1) return false; // dropping inside self is a no-op

      const moved = flat.slice(sPos, ePos + 1);
      // Clear trailing sentence-end punctuation on the moved chunk if moving mid-sentence? Preserve internal joints; keep trailing joint only if non-empty.
      const remaining = [...flat.slice(0, sPos), ...flat.slice(ePos + 1)];
      const adjustedDest = dPos > ePos ? dPos - moved.length : dPos;
      const finalFlat = [
        ...remaining.slice(0, adjustedDest),
        ...moved,
        ...remaining.slice(adjustedDest)
      ];

      const now = this.now();
      const newId = this._id('s');
      const newJoints = {};
      const newStyles = {};
      finalFlat.forEach((tok, idx) => {
        if (tok.joint && Object.keys(tok.joint).length) newJoints[idx] = tok.joint;
        if (tok.style && Object.keys(tok.style).length) newStyles[idx] = tok.style;
      });

      const mergedSpan = {
        id: newId,
        key: `move:${now}:${this._n}`,
        createdAt: now,
        lastT: now,
        lastInteract: now,
        revCount: 1,
        final: true,
        collapsed: false,
        confidence: 1,
        segments: finalFlat.length ? [{ type: 'text', tokens: finalFlat.map(t => t.text) }] : [],
        joints: newJoints,
        styles: newStyles
      };

      this.spans.clear();
      this.keyToSpan.clear();
      this.order = [newId];
      this.spans.set(newId, mergedSpan);
      this.keyToSpan.set(mergedSpan.key, newId);
      this.writeAfter = newId;
      this._emit('move', newId);
      return true;
    }

  popLastSpan(opts = {}) {
      if (!this.order.length) return null;
      if (this.recordLog && !opts.noUndo) {
        this.pushUndo(opts.label || 'Pull last utterance');
      }
      const lastId = this.order.pop();
      const span = this.spans.get(lastId);
      if (!span) return null;
      const tokens = this.items(span).filter(i => !i.empty && i.text).map(i => i.text);
      this.spans.delete(lastId);
      this.keyToSpan.delete(span.key);
      this.writeAfter = this.order.length ? this.order[this.order.length - 1] : null;
      this._emit('pop', lastId);
      return { spanId: lastId, key: span.key, tokens };
    }

  insertTokensAtWriteHead(tokens, opts = {}) {
      const cleanTokens = Array.isArray(tokens) ? tokens.filter(Boolean) : DictationLattice.tokenize(tokens);
      if (!cleanTokens.length) return null;

      if (this.recordLog && !opts.noUndo) {
        this.pushUndo(opts.label || 'Smart paste');
      }

      const now = this.now();
      const id = this._id('s');
      const key = `ins:${now}:${this._n}`;
      const joints = {};
      const styles = {};

      if (opts.joints) {
        for (const [k, v] of Object.entries(opts.joints)) {
          const ki = +k;
          if (ki >= 0 && ki < cleanTokens.length && v) joints[ki] = { ...v };
        }
      }
      if (opts.styles) {
        for (const [k, v] of Object.entries(opts.styles)) {
          const ki = +k;
          if (ki >= 0 && ki < cleanTokens.length && v) styles[ki] = { ...v };
        }
      }

      const span = {
        id,
        key,
        createdAt: now,
        lastT: now,
        lastInteract: now,
        revCount: 1,
        final: true,
        collapsed: false,
        confidence: 1,
        segments: [{ type: 'text', tokens: cleanTokens.slice() }],
        joints,
        styles
      };

      this.spans.set(id, span);
      this.keyToSpan.set(key, id);

      let idx = this.writeAfter === null ? 0 : this.order.indexOf(this.writeAfter) + 1;
      if (this.writeAfter !== null && idx === 0) idx = this.order.length;
      this.order.splice(idx, 0, id);
      this.writeAfter = id;

      if (this.recordLog) {
        this.log.push({ t: now, op: 'ingest', key, text: cleanTokens.join(' '), final: true });
      }
      this._emit('insert', id);
      return span;
    }

  reconcileSessionInterims(sessionNum, activeInterimIndices) {
      const prefix = `${sessionNum}:`;
      let changed = false;
      for (let i = this.order.length - 1; i >= 0; i--) {
        const id = this.order[i];
        const s = this.spans.get(id);
        if (!s || s.final || !s.key || !s.key.startsWith(prefix)) continue;
        const idxPart = parseInt(s.key.slice(prefix.length), 10);
        if (!Number.isNaN(idxPart) && !activeInterimIndices.has(idxPart)) {
          this.spans.delete(id);
          this.keyToSpan.delete(s.key);
          this.order.splice(i, 1);
          if (this.writeAfter === id) {
            this.writeAfter = i > 0 ? this.order[i - 1] : (this.order.length ? this.order[this.order.length - 1] : null);
          }
          changed = true;
        }
      }
      if (changed) this._emit('reconcile');
    }

  setPlainWord(spanId, idx, text) {
      const span = this.spans.get(spanId);
      if (!span) return false;
      const toks = DictationLattice.tokenize(text);
      if (!toks.length) {
        return this.spliceTokenRange(spanId, idx, spanId, idx, [], { noUndo: true });
      }
      let p = 0;
      for (let si = 0; si < span.segments.length; si++) {
        const seg = span.segments[si];
        if (seg.type === 'text') {
          const n = seg.tokens.length;
          if (idx < p + n) {
            const k = idx - p;
            seg.tokens.splice(k, 1, ...toks);
            span.lastInteract = this.now();
            this._emit('edit', spanId);
            return true;
          }
          p += n;
        } else {
          const sel = seg.alts.find(a => a.id === seg.selected);
          const n = Math.max(1, sel ? sel.tokens.length : 1);
          if (idx < p + n) return this._addAlt(seg.id, text);
          p += n;
        }
      }
      return false;
    }

  markTiming(kind) {
        const t = this.now();
        const sessionMs = Math.max(0, t - this.sessionStart);
        let mediaT = null;
        if (typeof this.mediaClock === 'function') {
          try {
            const mt = this.mediaClock();
            if (typeof mt === 'number' && Number.isFinite(mt)) mediaT = mt;
          } catch (e) {}
        }
        const mark = { kind: String(kind || ''), t, sessionMs, mediaT };
        this.timingMarks.push(mark);
        if (this.recordLog) this.log.push({ t, op: 'mark', kind: mark.kind, sessionMs, mediaT });
        if (kind === 'speechend' && this.order.length) {
          const last = this.spans.get(this.order[this.order.length - 1]);
          if (last && !last.final) {
            last.speechEnd = t;
            if (mediaT !== null) last.mediaT1 = mediaT;
          }
        }
        return mark;
      }

  getTimedWords(policy = null) {
      const raw = this.allItems();
      const items = policy && typeof policy.apply === 'function' ? policy.apply(raw) : raw;
      const words = items.filter(it => !it.empty && it.kind !== 'break');

      let lastEnd = 0;
      return words.map((it) => {
        let t0 = typeof it.t0 === 'number' && Number.isFinite(it.t0) ? it.t0 : null;
        let t1 = typeof it.t1 === 'number' && Number.isFinite(it.t1) ? it.t1 : null;
        let quality = it.quality || 'estimated';
        if (t0 === null || t1 === null) {
          t0 = lastEnd;
          t1 = lastEnd + Math.max(160, String(it.text || '').length * 45);
          quality = 'interpolated';
        }
        if (t0 < lastEnd) t0 = lastEnd;
        if (t1 < t0) t1 = t0;
        lastEnd = t1;
        return {
          text: it.text,
          spanId: it.spanId,
          idx: it.idx,
          kind: it.kind || 'word',
          t0,
          t1,
          quality
        };
      });
    }

  exportWebVTT(policy = null, opts = {}) {
      const fmt = (ms) => {
        const m = Math.max(0, Math.round(ms));
        const hrs = Math.floor(m / 3600000);
        const mins = Math.floor((m % 3600000) / 60000);
        const secs = Math.floor((m % 60000) / 1000);
        const rem = m % 1000;
        const p2 = (n) => String(n).padStart(2, '0');
        const p3 = (n) => String(n).padStart(3, '0');
        return `${p2(hrs)}:${p2(mins)}:${p2(secs)}.${p3(rem)}`;
      };

      const words = this.getTimedWords(policy);
      if (!words.length) return 'WEBVTT\n';

      const karaoke = opts.karaoke !== false;
      const cues = [];
      let cur = null;
      for (const w of words) {
        if (!cur || cur.spanId !== w.spanId || (w.t0 - cur.t1 > 1800) || cur.words.length >= 14) {
          cur = { spanId: w.spanId, t0: w.t0, t1: w.t1, words: [w] };
          cues.push(cur);
        } else {
          cur.t1 = Math.max(cur.t1, w.t1);
          cur.words.push(w);
        }
      }

      const lines = ['WEBVTT', ''];
      cues.forEach((cue, i) => {
        const endMs = Math.max(cue.t0 + 200, cue.t1);
        lines.push(String(i + 1));
        lines.push(`${fmt(cue.t0)} --> ${fmt(endMs)}`);
        let text = '';
        cue.words.forEach((w, wi) => {
          const isPunct = w.kind === 'punct';
          const sep = wi > 0 && !isPunct ? ' ' : '';
          if (karaoke && wi > 0 && !isPunct) {
            text += `${sep}<${fmt(w.t0)}>${w.text}`;
          } else {
            text += `${sep}${w.text}`;
          }
        });
        lines.push(text);
        lines.push('');
      });
      return lines.join('\n');
    }

  exportSRT(policy = null) {
      const fmt = (ms) => {
        const m = Math.max(0, Math.round(ms));
        const hrs = Math.floor(m / 3600000);
        const mins = Math.floor((m % 3600000) / 60000);
        const secs = Math.floor((m % 60000) / 1000);
        const rem = m % 1000;
        const p2 = (n) => String(n).padStart(2, '0');
        const p3 = (n) => String(n).padStart(3, '0');
        return `${p2(hrs)}:${p2(mins)}:${p2(secs)},${p3(rem)}`;
      };

      const words = this.getTimedWords(policy);
      if (!words.length) return '';

      const cues = [];
      let cur = null;
      for (const w of words) {
        if (!cur || cur.spanId !== w.spanId || (w.t0 - cur.t1 > 1800) || cur.words.length >= 14) {
          cur = { spanId: w.spanId, t0: w.t0, t1: w.t1, words: [w] };
          cues.push(cur);
        } else {
          cur.t1 = Math.max(cur.t1, w.t1);
          cur.words.push(w);
        }
      }

      return cues.map((cue, i) => {
        const endMs = Math.max(cue.t0 + 200, cue.t1);
        const text = cue.words.map((w, wi) => (wi > 0 && w.kind !== 'punct' ? ' ' : '') + w.text).join('');
        return `${i + 1}\n${fmt(cue.t0)} --> ${fmt(endMs)}\n${text}\n`;
      }).join('\n');
    }

  exportTimedJSON(policy = null) {
      const words = this.getTimedWords(policy);
      const items = policy && typeof policy.apply === 'function' ? policy.apply(this.allItems()) : this.allItems();
      const text = policy && typeof policy.toText === 'function' ? policy.toText(items) : words.map(w => w.text).join(' ');
      return JSON.stringify({
        version: 1,
        sessionStart: this.sessionStart,
        latencyMs: this.latencyMs,
        text,
        timingMarks: this.timingMarks || [],
        words
      }, null, 2);
    }

  static choiceCoreBounds(choice) {
      if (!choice || !Array.isArray(choice.alts) || choice.alts.length < 2) {
        return { lead: 0, tail: 0 };
      }
      const alts = choice.alts;
      const minLen = Math.min(...alts.map(a => (a.tokens ? a.tokens.length : 0)));
      if (minLen <= 1) return { lead: 0, tail: 0 };

      const norm = DictationLattice.norm;
      let lead = 0;
      while (lead < minLen) {
        const ref = norm(alts[0].tokens[lead]);
        if (alts.every(a => norm(a.tokens[lead]) === ref)) lead++;
        else break;
      }

      let tail = 0;
      while (lead + tail < minLen) {
        const ref = norm(alts[0].tokens[alts[0].tokens.length - 1 - tail]);
        if (alts.every(a => norm(a.tokens[a.tokens.length - 1 - tail]) === ref)) tail++;
        else break;
      }

      const sel = alts.find(a => a.id === choice.selected) || alts[0];
      const selLen = sel && sel.tokens ? sel.tokens.length : 0;
      if (selLen > 0 && (selLen - lead - tail) <= 0) {
        if (tail > 0) tail--;
        else if (lead > 0) lead--;
      }
      return { lead, tail };
    }

  removeSpanByKey(key, opts = {}) {
      if (!key) return null;
      const id = this.keyToSpan.get(key);
      if (!id) return null;
      const span = this.spans.get(id);
      if (!span) {
        this.keyToSpan.delete(key);
        return null;
      }
      if (opts.onlyInterim && span.final) return null;
      const oIdx = this.order.indexOf(id);
      this.spans.delete(id);
      this.keyToSpan.delete(key);
      if (oIdx !== -1) this.order.splice(oIdx, 1);
      if (this.writeAfter === id) {
        this.writeAfter = oIdx > 0 ? this.order[oIdx - 1] : (this.order.length ? this.order[this.order.length - 1] : null);
      }
      this._emit('reconcile', id);
      return id;
    }

  recordCommandWindow(t0, t1, kind = 'cmd') {
      if (!Number.isFinite(t0) || !Number.isFinite(t1)) return null;
      const win = { t0: Math.min(t0, t1), t1: Math.max(t0, t1), kind: String(kind || 'cmd') };
      this.commandWindows.push(win);
      if (this.commandWindows.length > 120) this.commandWindows.shift();
      return win;
    }

  isInCommandWindow(t0, t1) {
      if (!Number.isFinite(t0) || !Number.isFinite(t1) || !this.commandWindows.length) return false;
      const a = Math.min(t0, t1), b = Math.max(t0, t1);
      return this.commandWindows.some(w => a <= w.t1 && b >= w.t0);
    }

  applySecondOpinion(patch = {}) {
      const {
        t0 = null,
        t1 = null,
        text = '',
        authority = 'punct-and-suggest',
        confidence = 0.9,
        spanIds = null
      } = patch || {};

      if (!text || !String(text).trim()) return { applied: false, reason: 'empty' };
      if (t0 !== null && t1 !== null && this.isInCommandWindow(t0, t1)) {
        this.whisperWatermark = Math.max(this.whisperWatermark, t1);
        return { applied: false, reason: 'command-window' };
      }

      const targetSpans = [];
      if (Array.isArray(spanIds) && spanIds.length) {
        spanIds.forEach(id => {
          const sp = this.spans.get(id);
          if (sp && sp.final && sp.reconcileState !== 'locked') targetSpans.push(sp);
        });
      } else if (t0 !== null && t1 !== null) {
        for (const id of this.order) {
          const sp = this.spans.get(id);
          if (!sp || !sp.final || sp.reconcileState === 'locked') continue;
          const s0 = sp.perfStart ?? 0;
          const s1 = sp.perfEnd ?? s0;
          if (s1 >= t0 - 600 && s0 <= t1 + 600) targetSpans.push(sp);
        }
      } else {
        for (let i = this.order.length - 1; i >= 0; i--) {
          const sp = this.spans.get(this.order[i]);
          if (sp && sp.final && sp.reconcileState === 'raw') { targetSpans.push(sp); break; }
        }
      }
      if (!targetSpans.length) return { applied: false, reason: 'no-matching-spans' };

      const parseWhisper = (str) => String(str).trim().split(/\s+/).filter(Boolean).map(tok => {
        const m = tok.match(/^([("'“]*)([^.,!?;:"'”)]+)([.,!?;:]+)?$/);
        const word = m ? m[2] : tok.replace(/[.,!?;:]+$/, '');
        const punct = m && m[3] ? m[3].slice(-1) : null;
        return {
          raw: word || tok,
          norm: (word || tok).toLowerCase().replace(/[^a-z0-9']/g, ''),
          punct
        };
      }).filter(w => w.norm);

      const wToks = parseWhisper(text);
      if (!wToks.length) return { applied: false, reason: 'no-tokens' };

      const fastFlat = [];
      for (const sp of targetSpans) {
        for (const it of this.items(sp)) {
          if (it.empty) continue;
          fastFlat.push({
            span: sp,
            idx: it.idx,
            text: it.text,
            norm: String(it.text || '').toLowerCase().replace(/[^a-z0-9']/g, ''),
            locked: Boolean(
              it.pinned ||
              it.source === 'user' ||
              it.source === 'spell' ||
              sp.lockedTokens?.[it.idx]
            )
          });
        }
      }
      if (!fastFlat.length) return { applied: false, reason: 'empty-spans' };

      const hunks = DictationLattice.diff(fastFlat.map(f => f.norm), wToks.map(w => w.norm));
      let punctUpdates = 0, suggestions = 0, replacements = 0;

      // 1. Apply Whisper punctuation on matched words (never overriding user joints)
      let fi = 0, wi = 0;
      const applyMatchRange = (fEnd, wEnd) => {
        while (fi < fEnd && wi < wEnd) {
          const f = fastFlat[fi], w = wToks[wi];
          if (w.punct && !f.locked) {
            const curJ = f.span.joints?.[f.idx];
            if (!curJ || curJ.source === 'whisper') {
              f.span.joints = f.span.joints || {};
              f.span.joints[f.idx] = {
                ...(curJ || {}),
                punct: w.punct,
                cap: /[.?!]/.test(w.punct) ? true : curJ?.cap,
                source: 'whisper'
              };
              punctUpdates++;
            }
          }
          fi++; wi++;
        }
      };
      for (const h of hunks) {
        applyMatchRange(h.oa, h.nb);
        fi = h.ob; wi = h.ne;
      }
      applyMatchRange(fastFlat.length, wToks.length);

      // 2. Inject word disagreements as choice alternatives (or select them in full-polish)
      if (authority === 'punct-and-suggest' || authority === 'full-polish') {
        const selectWhisper = authority === 'full-polish' && confidence >= 0.75;
        const now = this.now();

        for (let hi = hunks.length - 1; hi >= 0; hi--) {
          const h = hunks[hi];
          if (h.oa >= h.ob || h.nb >= h.ne) continue;
          const slice = fastFlat.slice(h.oa, h.ob);
          if (slice.some(f => f.locked)) continue;
          const sp = slice[0].span;
          if (!slice.every(f => f.span === sp)) continue;

          const startIdx = slice[0].idx;
          const endIdx = slice[slice.length - 1].idx;
          const wWords = wToks.slice(h.nb, h.ne).map(w => w.raw);
          const wKey = wWords.join(' ');

          let p = 0;
          for (let si = 0; si < sp.segments.length; si++) {
            const seg = sp.segments[si];
            const segToks = seg.type === 'text' ? seg.tokens : (seg.alts.find(a => a.id === seg.selected)?.tokens || []);
            const segLen = seg.type === 'text' ? segToks.length : Math.max(1, segToks.length);
            if (startIdx >= p && endIdx < p + segLen) {
              if (seg.type === 'choice') {
                if (!seg.pinned) {
                  let alt = seg.alts.find(a => a.tokens.join(' ') === wKey);
                  if (!alt) {
                    alt = { id: this._id('a'), tokens: wWords, source: 'whisper', confidence, first: now, last: now, count: 1 };
                    seg.alts.push(alt);
                    suggestions++;
                  }
                  if (selectWhisper && seg.selected !== alt.id) {
                    seg.selected = alt.id;
                    replacements++;
                  }
                }
              } else {
                const locA = startIdx - p;
                const locB = endIdx - p + 1;
                const before = seg.tokens.slice(0, locA);
                const mid = seg.tokens.slice(locA, locB);
                const after = seg.tokens.slice(locB);
                const eng = { id: this._id('a'), tokens: mid, source: 'engine', first: sp.createdAt, last: sp.lastT, count: 1 };
                const whisp = { id: this._id('a'), tokens: wWords, source: 'whisper', confidence, first: now, last: now, count: 1 };
                const ch = {
                  type: 'choice',
                  id: this._id('c'),
                  alts: [eng, whisp],
                  selected: selectWhisper ? whisp.id : eng.id,
                  engineAlt: eng.id,
                  pinned: false
                };
                const rep = [];
                if (before.length) rep.push({ type: 'text', tokens: before, firstT: seg.firstT ?? sp.createdAt });
                rep.push(ch);
                if (after.length) rep.push({ type: 'text', tokens: after, firstT: seg.firstT ?? sp.createdAt });
                sp.segments.splice(si, 1, ...rep);
                if (selectWhisper) {
                  replacements++;
                  const delta = wWords.length - mid.length;
                  if (delta !== 0) {
                    const remap = (mapObj) => {
                      const next = {};
                      for (const [k, v] of Object.entries(mapObj || {})) {
                        const ki = +k;
                        if (ki < startIdx) next[ki] = v;
                        else if (ki === endIdx) next[startIdx + wWords.length - 1] = v;
                        else if (ki > endIdx) next[ki + delta] = v;
                      }
                      return next;
                    };
                    sp.joints = remap(sp.joints);
                    if (sp.styles) sp.styles = remap(sp.styles);
                  }
                } else {
                  suggestions++;
                }
              }
              break;
            }
            p += segLen;
          }
        }
      }

      targetSpans.forEach(sp => {
        if (sp.reconcileState === 'raw') sp.reconcileState = 'whisper_applied';
      });
      this.whisperWatermark = Math.max(this.whisperWatermark, t1 ?? this.perfNow());
      if (punctUpdates || suggestions || replacements) {
        this._emit('reconcile', targetSpans[0].id);
      }
      return { applied: true, punctUpdates, suggestions, replacements };
    }
}

globalThis.DictationLattice = DictationLattice;
if (typeof module !== 'undefined' && module.exports) module.exports = DictationLattice;