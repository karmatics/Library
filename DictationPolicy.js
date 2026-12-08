/**
 * DictationPolicy: presentation-layer interpretation of the resolved token stream.
 * Spoken punctuation, "new paragraph", "literal <word>", learned replacement rules, user joint edits
 * (punctuation / capitalisation after a word), and automatic capitalisation.
 * Raw engine tokens are never modified; this runs at render/export time.
 * Set policy.jointLookup = (spanId, idx) => ({punct?, cap?}) | null to enable joint edits.
 */
class DictationPolicy {

  constructor(opts = {}) {
        this.enabled = true;
        this.capitalize = opts.capitalize !== false;
        this.literalWord = 'literal';
        this.literalEnabled = opts.literalEnabled !== false;
        this.spellEnabled = opts.spellEnabled !== false;
        this.disabled = new Set();
        this.occurrenceOverrides = new Set();
        this.rules = new Map();
        this.ruleMeta = new Map();
        this._countedRuleUses = new Set();
        this.listeners = new Set();
        this.jointLookup = opts.jointLookup || null;
        this.styleLookup = opts.styleLookup || null;
        this.commands = {
          'new paragraph': { out: '\n\n', kind: 'break' },
          'new line': { out: '\n\n', kind: 'break' },
          'newline': { out: '\n\n', kind: 'break' },
          'period': { out: '.', kind: 'punct' },
          'comma': { out: ',', kind: 'punct' },
          'question mark': { out: '?', kind: 'punct' },
          'exclamation point': { out: '!', kind: 'punct' },
          'exclamation mark': { out: '!', kind: 'punct' },
          'colon': { out: ':', kind: 'punct' },
          'semicolon': { out: ';', kind: 'punct' }
        };
        this._loadRules();
        Object.entries(opts.rules || {}).forEach(([h, w]) => {
          const key = String(h).toLowerCase().trim();
          this.rules.set(key, w);
          if (!this.ruleMeta.has(key)) {
            this.ruleMeta.set(key, {
              caseMode: /[A-Z]/.test(String(w)) ? 'exact' : 'adapt',
              state: 'confirmed',
              source: 'manual',
              applied: 0,
              rejected: 0,
              created: Date.now()
            });
          }
        });
      }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _emit() { this.listeners.forEach(fn => { try { fn(); } catch (e) {} }); }

  _loadRules() {
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem('dictation_policy_rules_v1');
          if (raw) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) arr.forEach(([h, w]) => this.rules.set(h, w));
          }
          const metaRaw = localStorage.getItem('dictation_policy_meta_v1');
          if (metaRaw) {
            const mArr = JSON.parse(metaRaw);
            if (Array.isArray(mArr)) {
              mArr.forEach(([h, meta]) => {
                if (meta && typeof meta === 'object') {
                  this.ruleMeta.set(h, meta);
                  if (meta.state === 'disabled' || meta.state === 'suggested') {
                    this.disabled.add(h);
                  }
                }
              });
            }
          }
        }
      } catch (e) {}
    }

  _saveRules() {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('dictation_policy_rules_v1', JSON.stringify(Array.from(this.rules.entries())));
          localStorage.setItem('dictation_policy_meta_v1', JSON.stringify(Array.from(this.ruleMeta.entries())));
        }
      } catch (e) {}
    }

  addRule(heard, write, metaOpts = {}) {
      const key = String(heard).toLowerCase().trim();
      const val = String(write);
      if (!key) return;
      this.rules.set(key, val);
      this.disabled.delete(key);
      const prev = this.ruleMeta.get(key) || {};
      this.ruleMeta.set(key, {
        caseMode: metaOpts.caseMode || (/[A-Z]/.test(val) ? 'exact' : 'adapt'),
        state: metaOpts.state || 'confirmed',
        source: metaOpts.source || prev.source || 'manual',
        applied: prev.applied || 0,
        rejected: prev.rejected || 0,
        created: prev.created || Date.now()
      });
      this._saveRules();
      this._emit();
    }

  removeRule(heard) {
      const key = String(heard).toLowerCase().trim();
      this.rules.delete(key);
      this.ruleMeta.delete(key);
      this.disabled.delete(key);
      this._saveRules();
      this._emit();
    }

  setDisabled(phrase, v = true) {
      const key = String(phrase).toLowerCase().trim();
      if (v) this.disabled.add(key);
      else this.disabled.delete(key);
      if (this.ruleMeta.has(key)) {
        const m = this.ruleMeta.get(key);
        m.state = v ? 'disabled' : 'confirmed';
        this._saveRules();
      }
      this._emit();
    }
  static needsSpace(prev, it) {
    return !!prev && prev.kind !== 'break' && it.kind !== 'punct' && it.kind !== 'break';
  }

  apply(items) {
      if (!this.enabled) return items;
      const out = [];
      const MAX = 4;

      const mergeTime = (slice) => {
        if (!slice || !slice.length) return { t0: null, t1: null, quality: 'estimated' };
        const first = slice[0];
        const last = slice[slice.length - 1];
        return {
          t0: typeof first.t0 === 'number' ? first.t0 : null,
          t1: typeof last.t1 === 'number' ? last.t1 : (typeof first.t1 === 'number' ? first.t1 : null),
          quality: first.quality || 'estimated'
        };
      };

      const matchAt = (startIdx, ignoreDisabled = false) => {
        for (let n = Math.min(MAX, items.length - startIdx); n >= 1; n--) {
          const slice = items.slice(startIdx, startIdx + n);
          if (slice.some(s => s.empty)) continue;
          const firstKey = `${slice[0].spanId}:${slice[0].idx}`;
          if (this.occurrenceOverrides && this.occurrenceOverrides.has(firstKey)) continue;
          const phrase = slice.map(s => s.text.toLowerCase()).join(' ');
          if (!ignoreDisabled && this.disabled.has(phrase)) continue;
          const hasUserTyped = slice.some(s => s.source === 'user' || s.source === 'spell');
          if (!hasUserTyped && this.rules.has(phrase)) {
            const writeVal = this.rules.get(phrase);
            const meta = this.ruleMeta?.get(phrase);
            const caseMode = meta?.caseMode || (/[A-Z]/.test(String(writeVal)) ? 'exact' : 'adapt');
            if (!ignoreDisabled && this._countedRuleUses) {
              const useKey = `${phrase}@${firstKey}`;
              if (!this._countedRuleUses.has(useKey)) {
                this._countedRuleUses.add(useKey);
                if (meta) {
                  meta.applied = (meta.applied || 0) + 1;
                } else if (this.ruleMeta) {
                  this.ruleMeta.set(phrase, { caseMode, state: 'confirmed', source: 'manual', applied: 1, rejected: 0, created: Date.now() });
                }
              }
            }
            return { n, phrase, text: writeVal, kind: 'rule', caseMode, slice };
          }
          if (this.commands[phrase]) return { n, phrase, text: this.commands[phrase].out, kind: this.commands[phrase].kind, slice };
        }
        return null;
      };

      for (let i = 0; i < items.length;) {
        const it = items[i];
        if (it.empty) { out.push({ ...it, endIdx: it.idx, endSpan: it.spanId }); i++; continue; }

        const isOccIgnored = Boolean(this.occurrenceOverrides && this.occurrenceOverrides.has(`${it.spanId}:${it.idx}`));
        const lower = it.text.toLowerCase();
        const isLiteralWord = lower === this.literalWord;
        const isLiterallyWord = lower === 'literally';

        if (!isOccIgnored && this.literalEnabled && (isLiteralWord || isLiterallyWord)) {
          const hasNext = i + 1 < items.length && !items[i + 1].empty;
          const nextLow = hasNext ? items[i + 1].text.toLowerCase() : '';
          const nextIsLiteral = hasNext && (nextLow === this.literalWord || nextLow === 'literally');
          const forwardHit = hasNext ? matchAt(i + 1, true) : null;

          if (nextIsLiteral || forwardHit) {
            const matchedN = nextIsLiteral ? 1 : forwardHit.n;
            const slice = items.slice(i + 1, i + 1 + matchedN);
            const litText = slice.map(s => s.text).join(' ');
            const last = slice[slice.length - 1];
            const st = this.styleLookup ? this.styleLookup(slice[0].spanId, slice[0].idx) : null;
            out.push({
              text: litText, kind: 'literal', raw: `${it.text} ${litText}`, phrase: null,
              spanId: it.spanId, idx: it.idx, endIdx: last.idx, endSpan: last.spanId,
              choiceId: slice[0].choiceId, alts: slice[0].alts, pinned: slice[0].pinned,
              ...mergeTime(slice), style: st
            });
            i += 1 + matchedN;
            continue;
          }

          const prevOut = out.length ? out[out.length - 1] : null;
          if (prevOut && (prevOut.kind === 'punct' || prevOut.kind === 'break' || prevOut.kind === 'rule' || prevOut.kind === 'spell') && prevOut.raw) {
            out.pop();
            out.push({
              text: prevOut.raw, kind: 'literal', raw: `${prevOut.raw} ${it.text}`, phrase: null,
              spanId: prevOut.spanId, idx: prevOut.idx, endIdx: it.idx, endSpan: it.spanId,
              choiceId: prevOut.choiceId, alts: prevOut.alts, pinned: prevOut.pinned,
              t0: prevOut.t0 ?? it.t0, t1: it.t1 ?? prevOut.t1, quality: prevOut.quality || it.quality || 'estimated',
              style: prevOut.style || null
            });
            i++;
            continue;
          }
        }

        if (!isOccIgnored && this.spellEnabled && (lower === 'spell' || lower === 'letters')) {
          const sameSpanTail = [];
          for (let k = i + 1; k < items.length; k++) {
            if (items[k].empty || items[k].spanId !== it.spanId) break;
            sameSpanTail.push(items[k].text);
          }
          const dec = DictationPolicy.decodeSpelledTokens(sameSpanTail);
          if (dec.consumed > 0 && dec.text) {
            const slice = items.slice(i, i + 1 + dec.consumed);
            const last = slice[slice.length - 1];
            const st = this.styleLookup ? this.styleLookup(it.spanId, it.idx) : null;
            out.push({
              text: dec.text,
              kind: 'spell',
              source: 'spell',
              caseMode: /[A-Z]/.test(dec.text) ? 'exact' : 'adapt',
              phrase: lower,
              raw: slice.map(s => s.text).join(' '),
              spanId: it.spanId,
              idx: it.idx,
              endIdx: last.idx,
              endSpan: last.spanId,
              choiceId: it.choiceId,
              alts: it.alts,
              pinned: true,
              ...mergeTime(slice),
              style: st
            });
            i += 1 + dec.consumed;
            continue;
          }
        }

        const hit = isOccIgnored ? null : matchAt(i, false);
        if (hit) {
          const last = hit.slice[hit.n - 1];
          const st = this.styleLookup ? this.styleLookup(it.spanId, it.idx) : null;
          out.push({
            text: hit.text, spanId: it.spanId, choiceId: it.choiceId, alts: it.alts, pinned: it.pinned,
            kind: hit.kind, caseMode: hit.caseMode || null, phrase: hit.phrase, raw: hit.slice.map(s => s.text).join(' '),
            idx: it.idx, endIdx: last.idx, endSpan: last.spanId,
            ...mergeTime(hit.slice), style: st
          });
          i += hit.n;
        } else {
          const st = this.styleLookup ? this.styleLookup(it.spanId, it.idx) : null;
          out.push({ ...it, endIdx: it.idx, endSpan: it.spanId, style: st });
          i++;
        }
      }

      const res = [];
      const lastNonEmpty = () => {
        for (let k = res.length - 1; k >= 0; k--) if (!res[k].empty) return res[k];
        return null;
      };

      for (const it of out) {
        if (it.kind === 'punct') {
          const prev = lastNonEmpty();
          if (prev) {
            if (prev.kind === 'punct') {
              if (prev.text === it.text || prev.jointPunct) {
                prev.text = it.text;
                prev.phrase = it.phrase;
                prev.raw = it.raw;
                continue;
              }
            } else if (prev.kind !== 'break' && prev.kind !== 'literal' && /[.,!?;:]$/.test(prev.text || '')) {
              prev.text = prev.text.replace(/[.,!?;:]+$/, '');
            }
          }
        }

        res.push(it);
        if (it.empty || !this.jointLookup) continue;
        const j = this.jointLookup(it.endSpan, it.endIdx);
        if (!j) continue;
        let carrier = it;
        if (j.punct && it.kind !== 'punct' && it.kind !== 'break') {
          if (it.kind !== 'literal' && /[.,!?;:]$/.test(it.text || '')) {
            it.text = it.text.replace(/[.,!?;:]+$/, '');
          }
          carrier = {
            text: j.punct, kind: 'punct', jointPunct: true, spanId: it.endSpan, endSpan: it.endSpan, idx: it.endIdx, endIdx: it.endIdx, phrase: null,
            t0: it.t1 ?? it.t0 ?? null, t1: it.t1 ?? it.t0 ?? null, quality: it.quality || 'estimated'
          };
          res.push(carrier);
        }
        carrier._j = j;
      }
      for (const it of res) it.jointKey = it.endSpan + ':' + it.endIdx;

      if (this.capitalize) {
        let cap = true, force = null;
        for (const it of res) {
          if (it.empty) continue;
          if (it.kind === 'break') cap = true;
          else if (it.kind === 'punct') { if (/[.?!]/.test(it.text)) cap = true; }
          else {
            if (it.text === 'i') it.text = 'I';
            if (it.text && it.caseMode !== 'exact') {
              if (force === true || (force === null && cap)) it.text = it.text.charAt(0).toUpperCase() + it.text.slice(1);
              else if (force === false && it.text !== 'I') it.text = it.text.charAt(0).toLowerCase() + it.text.slice(1);
            }
            cap = false; force = null;
          }
          if (it._j && it._j.cap !== undefined) force = it._j.cap;
        }
      }
      return res;
    }
  toText(items, opts = {}) {
        let s = '', prev = null;
        for (const it of items) {
          if (it.empty) continue;
          if (it.kind === 'break') { s = s.replace(/ +$/, '') + it.text; prev = it; continue; }
          let txt = it.text;
          if (opts.markdown && it.style && it.kind !== 'punct') {
            if (it.style.bold && it.style.italic) txt = `***${txt}***`;
            else if (it.style.bold) txt = `**${txt}**`;
            else if (it.style.italic) txt = `*${txt}*`;
          }
          s += (DictationPolicy.needsSpace(prev, it) ? ' ' : '') + txt;
          prev = it;
        }
        return s;
      }
  ignoreOccurrence(occKey, v = true) {
      if (!occKey) return;
      if (!this.occurrenceOverrides) this.occurrenceOverrides = new Set();
      if (v) this.occurrenceOverrides.add(occKey);
      else this.occurrenceOverrides.delete(occKey);
      this._emit();
    }

  rejectRuleOnce(phrase, occKey) {
      if (occKey) {
        if (!this.occurrenceOverrides) this.occurrenceOverrides = new Set();
        this.occurrenceOverrides.add(occKey);
      }
      const key = String(phrase || '').toLowerCase().trim();
      let demoted = false;
      let applied = 0;
      let rejected = 0;
      if (key && this.rules.has(key)) {
        const m = this.ruleMeta.get(key) || {
          caseMode: /[A-Z]/.test(String(this.rules.get(key))) ? 'exact' : 'adapt',
          state: 'confirmed',
          source: 'manual',
          applied: 1,
          rejected: 0,
          created: Date.now()
        };
        m.rejected = (m.rejected || 0) + 1;
        applied = Math.max(m.applied || 0, m.rejected);
        rejected = m.rejected;
        if (m.rejected >= 3 && (m.rejected / Math.max(1, applied)) >= 0.28) {
          m.state = 'suggested';
          this.disabled.add(key);
          demoted = true;
        }
        this.ruleMeta.set(key, m);
        this._saveRules();
      }
      this._emit();
      return { demoted, applied, rejected };
    }

  static get SPELL_TABLE() {
      if (!this._spellTable) {
        this._spellTable = {
          a: 'a', b: 'b', c: 'c', d: 'd', e: 'e', f: 'f', g: 'g', h: 'h', i: 'i',
          j: 'j', k: 'k', l: 'l', m: 'm', n: 'n', o: 'o', p: 'p', q: 'q', r: 'r',
          s: 's', t: 't', u: 'u', v: 'v', w: 'w', x: 'x', y: 'y', z: 'z',
          // NATO phonetic alphabet
          alpha: 'a', alfa: 'a', bravo: 'b', charlie: 'c', delta: 'd', echo: 'e',
          foxtrot: 'f', golf: 'g', hotel: 'h', india: 'i', juliet: 'j', juliett: 'j',
          kilo: 'k', lima: 'l', mike: 'm', november: 'n', oscar: 'o', papa: 'p',
          quebec: 'q', romeo: 'r', sierra: 's', tango: 't', uniform: 'u',
          victor: 'v', whiskey: 'w', whisky: 'w', xray: 'x', 'x-ray': 'x',
          yankee: 'y', zulu: 'z',
          // Speech-engine letter homophones
          ay: 'a', eh: 'a', bee: 'b', cee: 'c', sea: 'c', see: 'c', dee: 'd',
          ee: 'e', ef: 'f', eff: 'f', gee: 'g', jee: 'g', aitch: 'h', ache: 'h',
          eye: 'i', aye: 'i', jay: 'j', jae: 'j', kay: 'k', cay: 'k',
          el: 'l', ell: 'l', em: 'm', en: 'n', oh: 'o', owe: 'o',
          pee: 'p', pea: 'p', cue: 'q', queue: 'q', ar: 'r', arr: 'r',
          es: 's', ess: 's', tee: 't', tea: 't', ewe: 'u', yew: 'u',
          vee: 'v', 'double-u': 'w', doubleu: 'w', dubya: 'w',
          ex: 'x', eks: 'x', wye: 'y', zee: 'z', zed: 'z',
          // Digits
          '0': '0', '1': '1', '2': '2', '3': '3', '4': '4',
          '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
          zero: '0', one: '1', two: '2', three: '3', four: '4',
          five: '5', six: '6', seven: '7', eight: '8', nine: '9'
        };
      }
      return this._spellTable;
    }

  static decodeSpelledTokens(rawTokens) {
      const tbl = this.SPELL_TABLE;
      const connectors = { hyphen: '-', dash: '-', underscore: '_', apostrophe: "'" };
      const cleanTok = (t) => String(t || '').toLowerCase().replace(/^[.,;:!?]+|[.,;:!?]+$/g, '');

      let out = '';
      let consumed = 0;
      let usedCap = false;
      let nextCap = false;

      const peekNextSpellable = (idx) => {
        if (idx >= rawTokens.length) return false;
        const w = cleanTok(rawTokens[idx]);
        if (w === 'capital' || w === 'cap' || w === 'uppercase') return peekNextSpellable(idx + 1);
        if (w === 'double' && idx + 1 < rawTokens.length) {
          const w2 = cleanTok(rawTokens[idx + 1]);
          if (w2 === 'u' || w2 === 'you') return true;
        }
        return Boolean(tbl[w]);
      };

      for (let i = 0; i < rawTokens.length;) {
        const w = cleanTok(rawTokens[i]);
        if (!w) break;

        if (w === 'capital' || w === 'cap' || w === 'uppercase') {
          if (peekNextSpellable(i + 1)) {
            nextCap = true;
            usedCap = true;
            consumed = i + 1;
            i++;
            continue;
          }
          break;
        }

        if (w === 'double' && i + 1 < rawTokens.length) {
          const w2 = cleanTok(rawTokens[i + 1]);
          if (w2 === 'u' || w2 === 'you') {
            out += nextCap ? 'W' : 'w';
            nextCap = false;
            consumed = i + 2;
            i += 2;
            continue;
          }
        }

        if (connectors[w]) {
          if (out.length > 0 && peekNextSpellable(i + 1)) {
            out += connectors[w];
            nextCap = false;
            consumed = i + 1;
            i++;
            continue;
          }
          break;
        }

        const ch = tbl[w];
        if (!ch) break;
        out += nextCap ? ch.toUpperCase() : ch;
        nextCap = false;
        consumed = i + 1;
        i++;
      }

      if (out.length < 2 && !(out.length === 1 && usedCap)) {
        return { text: '', consumed: 0, usedCap: false };
      }
      return { text: out, consumed, usedCap };
    }

  static decodeSpelledInText(rawText) {
      const toks = String(rawText || '').trim().split(/\s+/).filter(Boolean);
      if (!toks.length) return '';
      const out = [];
      for (let i = 0; i < toks.length;) {
        const low = toks[i].toLowerCase().replace(/[.,;:!?]+$/g, '');
        if (low === 'spell' || low === 'letters') {
          const dec = this.decodeSpelledTokens(toks.slice(i + 1));
          if (dec.consumed > 0 && dec.text) {
            out.push(dec.text);
            i += 1 + dec.consumed;
            continue;
          }
        }
        out.push(toks[i]);
        i++;
      }
      return out.join(' ');
    }

  buildWhisperPromptHint(lattice = null, maxWords = 120) {
      const terms = [];
      for (const [heard, write] of this.rules.entries()) {
        if (this.disabled.has(heard)) continue;
        const meta = this.ruleMeta?.get(heard);
        if (meta && (meta.state === 'disabled' || meta.state === 'suggested')) continue;
        if (write && !terms.includes(write)) terms.push(write);
        if (terms.length >= 25) break;
      }

      let recentWords = [];
      if (lattice && typeof lattice.allItems === 'function') {
        const text = this.toText(this.apply(lattice.allItems()));
        recentWords = text.trim().split(/\s+/).filter(Boolean).slice(-Math.max(20, maxWords - terms.length));
      }

      const parts = [];
      if (terms.length) parts.push(terms.join(', ') + '.');
      if (recentWords.length) parts.push(recentWords.join(' '));
      return parts.join(' ').trim();
    }
}

globalThis.DictationPolicy = DictationPolicy;
if (typeof module !== 'undefined' && module.exports) module.exports = DictationPolicy;