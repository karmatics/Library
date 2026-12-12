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
      const MAX_DELAY_BACK = 10;
      const ADJECTIVE_PRE = new Set([
        'a', 'an', 'the', 'my', 'your', 'his', 'her', 'its', 'our', 'their',
        'this', 'very', 'more', 'most', 'quite', 'so', 'too', 'purely', 'strictly', 'in', 'into', 'of'
      ]);
      this._delayedReverts = [];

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

      const isRevertableKind = (entry) => Boolean(
        entry &&
        entry.raw &&
        (entry.kind === 'punct' || entry.kind === 'break' || entry.kind === 'rule' || entry.kind === 'spell')
      );

      const findRecentRevertable = (targetWordHint = null, maxBack = MAX_DELAY_BACK) => {
        let wordsScanned = 0;
        let fallbackIdx = -1;
        const hintLow = targetWordHint ? String(targetWordHint).toLowerCase().trim() : null;
        for (let k = out.length - 1; k >= 0; k--) {
          const entry = out[k];
          if (!entry || entry.empty) continue;
          if (isRevertableKind(entry)) {
            if (hintLow) {
              const rLow = String(entry.raw || '').toLowerCase();
              const pLow = String(entry.phrase || '').toLowerCase();
              if (rLow === hintLow || pLow === hintLow || rLow.includes(hintLow)) return k;
            } else {
              return k;
            }
            if (fallbackIdx === -1) fallbackIdx = k;
          }
          wordsScanned++;
          if (wordsScanned >= maxBack) break;
        }
        return hintLow ? -1 : fallbackIdx;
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

      const matchDelayedLiteralPhraseAt = (startIdx) => {
        const toks = [];
        for (let k = startIdx; k < Math.min(items.length, startIdx + 5); k++) {
          if (items[k].empty) break;
          toks.push(items[k].text.toLowerCase().replace(/[.,!?]+$/g, ''));
        }
        if (toks.length < 2) return null;
        const joined4 = toks.slice(0, 4).join(' ');
        const joined3 = toks.slice(0, 3).join(' ');
        const joined2 = toks.slice(0, 2).join(' ');

        const mTarget4 = joined4.match(/^(?:make|that)\s+(?:that\s+)?(comma|period|colon|semicolon|newline|paragraph)\s+(?:literal|literally)$/);
        if (mTarget4) return { n: 4, hint: mTarget4[1] };

        const mTarget3 = joined3.match(/^(?:that|the)\s+(comma|period|colon|semicolon|newline|paragraph)\s+(?:literal|literally)$/)
          || joined3.match(/^(comma|period|colon|semicolon)\s+(?:was|is)\s+(?:literal|literally)$/);
        if (mTarget3) return { n: 3, hint: mTarget3[1] };

        if (/^(?:make\s+that|make\s+it|that\s+was|should\s+be|i\s+meant|write\s+that|say\s+that)\s+(?:literal|literally)$/.test(joined3)) {
          return { n: 3, hint: null };
        }
        if (/^(?:meant|was|go)\s+(?:literal|literally)$/.test(joined2)) {
          return { n: 2, hint: null };
        }
        return null;
      };

      for (let i = 0; i < items.length;) {
        const it = items[i];
        if (it.empty) { out.push({ ...it, endIdx: it.idx, endSpan: it.spanId }); i++; continue; }

        const occKey = `${it.spanId}:${it.idx}`;
        const isOccIgnored = Boolean(this.occurrenceOverrides && this.occurrenceOverrides.has(occKey));
        const lower = it.text.toLowerCase();
        const isLiteralWord = lower === this.literalWord;
        const isLiterallyWord = lower === 'literally';

        if (!isOccIgnored && this.literalEnabled) {
          const dPhrase = matchDelayedLiteralPhraseAt(i);
          if (dPhrase) {
            const revIdx = findRecentRevertable(dPhrase.hint, MAX_DELAY_BACK);
            if (revIdx !== -1) {
              const target = out[revIdx];
              const prevDisplay = target.kind === 'break' ? '¶' : target.text;
              out[revIdx] = {
                ...target,
                text: target.raw,
                kind: 'literal',
                raw: target.raw,
                phrase: null,
                delayedTriggerKey: occKey
              };
              this._delayedReverts.push({
                triggerKey: occKey,
                triggerSpanId: it.spanId,
                from: prevDisplay,
                to: target.raw
              });
              i += dPhrase.n;
              continue;
            }
          }
        }

        if (!isOccIgnored && this.literalEnabled && (isLiteralWord || isLiterallyWord)) {
          const hasNext = i + 1 < items.length && !items[i + 1].empty;
          const nextLow = hasNext ? items[i + 1].text.toLowerCase() : '';
          const nextIsLiteral = hasNext && (nextLow === this.literalWord || nextLow === 'literally');
          const forwardHit = hasNext ? matchAt(i + 1, true) : null;
          const prevOut = out.length ? out[out.length - 1] : null;
          const prevIsRevertible = isRevertableKind(prevOut);

          const crossedSpan = Boolean(prevIsRevertible && prevOut.spanId !== it.spanId);
          const sameSpanPeriodThenOtherPunct = Boolean(
            prevIsRevertible &&
            prevOut.kind === 'punct' &&
            String(prevOut.raw || '').toLowerCase() === 'period' &&
            forwardHit?.kind === 'punct' &&
            forwardHit.phrase !== 'period'
          );
          const preferBackwardRevert = prevIsRevertible && (crossedSpan || sameSpanPeriodThenOtherPunct);

          if (!preferBackwardRevert && (nextIsLiteral || forwardHit)) {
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

          if (prevIsRevertible) {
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

          const hasNextInSameSpan = hasNext && items[i + 1].spanId === it.spanId;
          const prevWord = prevOut && prevOut.text ? String(prevOut.text).toLowerCase().replace(/[^a-z']/g, '') : '';
          const looksLikeProseAdjective = isLiteralWord && hasNextInSameSpan && ADJECTIVE_PRE.has(prevWord);
          const looksLikeMidClauseLiterally = isLiterallyWord && hasNextInSameSpan;

          if (!looksLikeProseAdjective && !looksLikeMidClauseLiterally) {
            const revIdx = findRecentRevertable(null, MAX_DELAY_BACK);
            if (revIdx !== -1) {
              const target = out[revIdx];
              const prevDisplay = target.kind === 'break' ? '¶' : target.text;
              out[revIdx] = {
                ...target,
                text: target.raw,
                kind: 'literal',
                raw: target.raw,
                phrase: null,
                delayedTriggerKey: occKey
              };
              this._delayedReverts.push({
                triggerKey: occKey,
                triggerSpanId: it.spanId,
                from: prevDisplay,
                to: target.raw
              });
              i++;
              continue;
            }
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
      const lastNonEmptyIdx = () => {
        for (let k = res.length - 1; k >= 0; k--) if (!res[k].empty) return k;
        return -1;
      };

      for (let rawIt of out) {
        let it = rawIt;
        if (!it.empty && !it.kind && it.text) {
          if (/^[.,!?;:]+$/.test(it.text) && it.text !== '...') {
            const cleanP = it.text.replace(/([.,!?;:])\1+/g, '$1').slice(-1);
            it = { ...it, kind: 'punct', text: cleanP };
          } else if (/(^|[^.])\.\.$/.test(it.text)) {
            it = { ...it, text: it.text.slice(0, -1) };
          } else if (/([,;:]){2,}$/.test(it.text)) {
            it = { ...it, text: it.text.replace(/([,;:]){2,}$/, '$1') };
          }
        }

        if (it.kind === 'punct') {
          const pIdx = lastNonEmptyIdx();
          const prev = pIdx !== -1 ? res[pIdx] : null;
          if (prev) {
            if (prev.kind === 'punct') {
              const isIntentionalCombo = (prev.text === '?' && it.text === '!') || (prev.text === '!' && it.text === '?');
              if (!isIntentionalCombo) {
                prev.text = it.text;
                prev.phrase = it.phrase;
                prev.raw = it.raw;
                prev.jointPunct = Boolean(it.jointPunct);
                continue;
              }
            } else if (prev.kind !== 'break' && prev.kind !== 'literal' && /[.,!?;:]$/.test(prev.text || '')) {
              const isEllipsisKeep = prev.text.endsWith('...') && it.text !== '.';
              if (!isEllipsisKeep) {
                prev.text = prev.text.replace(/[.,!?;:]+$/, '');
                if (!prev.text) {
                  res.splice(pIdx, 1);
                }
              }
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
            const isEllipsisKeep = it.text.endsWith('...') && j.punct !== '.';
            if (!isEllipsisKeep) {
              it.text = it.text.replace(/[.,!?;:]+$/, '');
            }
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
            const wordForce = (it.style && it.style.cap !== undefined) ? it.style.cap : null;
            const effForce = wordForce !== null ? wordForce : force;
            if (it.text && it.caseMode !== 'exact') {
              if (effForce === true || (effForce === null && cap)) it.text = it.text.charAt(0).toUpperCase() + it.text.slice(1);
              else if (effForce === false && it.text !== 'I') it.text = it.text.charAt(0).toLowerCase() + it.text.slice(1);
            }
            cap = Boolean(it.text && /[.?!]$/.test(it.text) && !it.text.endsWith('...'));
            force = null;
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
        if (!txt) continue;
        if (it.kind === 'punct') {
          s = s.replace(/ +$/, '');
          if (txt.length === 1 && /[.,!?;:]/.test(txt) && s.endsWith(txt) && !(txt === '.' && s.endsWith('..'))) {
            prev = it;
            continue;
          }
          if (txt === '.' && /[.,!?;:]$/.test(s) && !s.endsWith('...')) {
            s = s.slice(0, -1) + '.';
            prev = it;
            continue;
          }
        }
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