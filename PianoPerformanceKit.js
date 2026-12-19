/**
 * PianoPerformanceKit: Shared performance, chord-splitting, arpeggiator,
 * video/audio toolbar, 3D piano controls, and toggleable key-command module
 * shared between Piano3D and AardvarkPlaylist.
 */
class PianoPerformanceKit {
  static INSTRUMENT_MAP = {
    '&piano': 'Piano',
    '&vibes': 'Vibes',
    '&guitar': 'Electric Guitar',
    '&wurlitzer': 'Wurlitzer EP',
    '&marimba': 'Marimba',
    '&steel drum': 'Steel Drum',
    '&harp': 'Harp',
    'music bo&x': 'Music Box',
    '&choir': 'Choir Aahs',
    'c&elesta': 'Celesta',
    'chi&mes': 'Chimes',
    '&blocks': 'Blocks',
    's&ynth': 'Synth'
  };

  static INSTRUMENT_LIST = [
    'Piano', 'Vibes', 'Electric Guitar', 'Wurlitzer EP', 'Marimba',
    'Steel Drum', 'Harp', 'Music Box', 'Choir Aahs',
    'Celesta', 'Chimes', 'Blocks', 'Synth'
  ];

  static midiToName(mc) {
    const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const m = Number(mc);
    return names[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  }

  static _mk(tag, attrs = {}, ...children) {
    if (typeof globalThis.makeElement === 'function') {
      return globalThis.makeElement(tag, attrs, ...children);
    }
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'textContent' || k === 'innerHTML') el[k] = v;
      else if (typeof v === 'boolean') { if (v) el.setAttribute(k, ''); }
      else if (v != null) el.setAttribute(k === 'className' ? 'class' : k, String(v));
    }
    children.flat().forEach(c => {
      if (typeof c === 'string') el.appendChild(document.createTextNode(c));
      else if (c instanceof Node) el.appendChild(c);
    });
    return el;
  }

  static extractTrueChords(timedEvents) {
    if (typeof SmartArpController !== 'undefined' && typeof SmartArpController.extractTrueChords === 'function') {
      return SmartArpController.extractTrueChords(timedEvents);
    }
    const notes = (timedEvents || []).filter(e => e && e.type === 'note');
    const sorted = [...notes].sort((a, b) => a.t - b.t);
    const clusters = [];
    if (sorted.length > 0) {
      let cur = [sorted[0]];
      for (let i = 1; i < sorted.length; i++) {
        if (Math.abs(sorted[i].t - cur[0].t) <= 10) cur.push(sorted[i]);
        else { clusters.push(cur); cur = [sorted[i]]; }
      }
      clusters.push(cur);
    }
    const chords = [];
    for (const c of clusters) {
      if (c.length < 3) continue;
      c.sort((a, b) => a.mc - b.mc);
      for (let i = 0; i <= c.length - 3; i++) {
        const sub = c.slice(i, i + 3);
        const d1 = sub[0].d || 500;
        const d2 = sub[1].d || 500;
        const d3 = sub[2].d || 500;
        const sameDur = Math.abs(d1 - d2) <= 10 && Math.abs(d2 - d3) <= 10;
        const closePitches = (sub[1].mc - sub[0].mc <= 12) && (sub[2].mc - sub[1].mc <= 12);
        if (sameDur && closePitches) {
          chords.push(sub);
          break;
        }
      }
    }
    return chords;
  }

  static splitVeqTracks(veq, method = 'smart', splitPitch = 60) {
      if (!veq || !Array.isArray(veq.timedEvents)) return 0;
      if (typeof VideoEventQueue !== 'undefined' && typeof VideoEventQueue.pushUndoState === 'function') {
        VideoEventQueue.pushUndoState();
      }
      const notes = veq.timedEvents.filter(e => e && e.type === 'note');
      let count = 0;

      // Reset track & chord tags cleanly before splitting
      notes.forEach(n => {
        n.tr = n.mc < splitPitch ? 1 : 0;
        delete n.chordId;
        delete n.chordRank;
      });

      const tagBassClusters = (bassList) => {
        const sorted = [...bassList].sort((a, b) => a.t - b.t);
        const clusters = [];
        if (sorted.length > 0) {
          let cur = [sorted[0]];
          for (let i = 1; i < sorted.length; i++) {
            if (Math.abs(sorted[i].t - cur[0].t) <= 30) cur.push(sorted[i]);
            else { clusters.push(cur); cur = [sorted[i]]; }
          }
          clusters.push(cur);
        }
        let chordCount = 0;
        clusters.forEach((cluster) => {
          if (cluster.length >= 2) {
            chordCount++;
            const chordId = `ch_${cluster[0].t}_${chordCount}`;
            cluster.sort((a, b) => a.mc - b.mc);
            cluster.slice(0, 6).forEach((n, rank) => {
              n.chordId = chordId;
              n.chordRank = rank;
            });
          }
        });
        return chordCount;
      };

      if (method === 'chord' || method === 'smart' || method === 'pitch') {
        const bassNotes = notes.filter(n => n.tr === 1);
        count = tagBassClusters(bassNotes);
        if (method === 'pitch') {
          count = bassNotes.length;
        }
      }
      return count;
    }
  static mergeVeqTracks(veq) {
    if (!veq || !Array.isArray(veq.timedEvents)) return;
    if (typeof VideoEventQueue !== 'undefined' && typeof VideoEventQueue.pushUndoState === 'function') {
      VideoEventQueue.pushUndoState();
    }
    veq.timedEvents.forEach(e => {
      if (e && e.type === 'note') {
        e.tr = 0;
        delete e.chordId;
        delete e.chordRank;
      }
    });
  }

  static swapVeqTracks(veq) {
    if (!veq || !Array.isArray(veq.timedEvents)) return;
    if (typeof VideoEventQueue !== 'undefined' && typeof VideoEventQueue.pushUndoState === 'function') {
      VideoEventQueue.pushUndoState();
    }
    veq.timedEvents.forEach(e => {
      if (e && e.type === 'note') {
        e.tr = e.tr === 1 ? 0 : 1;
      }
    });
  }

  static getArpState() {
    return {
      enabled: Boolean(globalThis.arpEnabled),
      spread: globalThis.arpGlobalSpread !== undefined ? Number(globalThis.arpGlobalSpread) : 89,
      anchor: globalThis.arpAnchor !== undefined ? Number(globalThis.arpAnchor) : 0.8,
      lenFactor: globalThis.arpGlobalLenFactor !== undefined ? Number(globalThis.arpGlobalLenFactor) : 1.0,
      pattern: Array.isArray(globalThis.arpPattern) ? [...globalThis.arpPattern] : [0, 1, 2]
    };
  }

  static setArpState(updates = {}) {
    if (updates.enabled !== undefined) globalThis.arpEnabled = Boolean(updates.enabled);
    if (updates.spread !== undefined) globalThis.arpGlobalSpread = Number(updates.spread) || 0;
    if (updates.anchor !== undefined) globalThis.arpAnchor = Number(updates.anchor);
    if (updates.lenFactor !== undefined) globalThis.arpGlobalLenFactor = Number(updates.lenFactor) || 1.0;
    if (Array.isArray(updates.pattern)) globalThis.arpPattern = [...updates.pattern];
    return PianoPerformanceKit.getArpState();
  }

  static fromPiano3D(pianoAsset) {
      if (pianoAsset && pianoAsset._perfCtrl) return pianoAsset._perfCtrl;

      const prefs = PianoPerformanceKit.loadUserPrefs();
      const getBridge = () => pianoAsset?._glowBridge || null;
      const ensureBridge = () => {
        if (!pianoAsset) return null;
        if (!pianoAsset._glowBridge && typeof globalThis.GlowTunesBridge !== 'undefined') {
          pianoAsset._glowBridge = new globalThis.GlowTunesBridge(pianoAsset);
        }
        return pianoAsset._glowBridge || null;
      };
      const getVeq = () => (globalThis.VideoEventQueueClass?.current || globalThis.VideoEventQueue?.current || getBridge()?.currentVeq || null);
      const getVp = () => (getBridge()?.videoPlayer || null);
      const getSync = () => (getBridge()?.synchronizer || null);
      const ensureInst = async () => {
        const bridge = getBridge();
        if (bridge && typeof bridge.ensureAudio === 'function') return await bridge.ensureAudio();
        if (pianoAsset && typeof pianoAsset.ensureAudio === 'function') return await pianoAsset.ensureAudio();
        return pianoAsset?.instruments || null;
      };

      const state = {
        keepUserPrefs: prefs.keepUserPrefs !== false,
        splitEnabled: prefs.splitEnabled !== undefined ? prefs.splitEnabled : null,
        splitPitch: Number(prefs.splitPitch) || 60,
        splitMethod: prefs.splitMethod || 'smart',
        transposeOffset: 0,
        videoVolume: prefs.videoVolume !== undefined ? Number(prefs.videoVolume) : 100,
        playbackRate: Number(prefs.playbackRate) || 1,
        lastNonZeroVideoVolume: Math.max(5, Number(prefs.videoVolume) || 100),
        tracks: [
          {
            instrument: prefs.tracks?.[0]?.instrument || 'Piano',
            volume: prefs.tracks?.[0]?.volume !== undefined ? Number(prefs.tracks[0].volume) : 6.0,
            octaveShift: parseInt(prefs.tracks?.[0]?.octaveShift || 0, 10) || 0
          },
          {
            instrument: prefs.tracks?.[1]?.instrument || 'Vibes',
            volume: prefs.tracks?.[1]?.volume !== undefined ? Number(prefs.tracks[1].volume) : 3.0,
            octaveShift: parseInt(prefs.tracks?.[1]?.octaveShift || 0, 10) || 0
          }
        ],
        keyCommandsEnabled: Boolean(pianoAsset?._keyCommandsScope && !pianoAsset._keyCommandsScope.paused)
      };

      // Hydrate global arpeggiator & Piano3D initial state from remembered prefs
      globalThis.arpEnabled = Boolean(prefs.arpEnabled);
      globalThis.arpGlobalSpread = prefs.arpSpread !== undefined ? Number(prefs.arpSpread) : 89;
      globalThis.arpAnchor = prefs.arpAnchor !== undefined ? Number(prefs.arpAnchor) : 0.8;
      globalThis.arpGlobalLenFactor = prefs.arpLenFactor !== undefined ? Number(prefs.arpLenFactor) : 1.0;
      globalThis.arpPattern = Array.isArray(prefs.arpPattern) ? [...prefs.arpPattern] : [0, 1, 2];

      if (pianoAsset) {
        pianoAsset.audioEnabled = prefs.autoplay !== false;
        pianoAsset._preferredInstrument = state.tracks[0].instrument;
        pianoAsset._preferredTracks = state.tracks.map(t => ({ ...t }));
        if (pianoAsset.instruments?.tracks) {
          state.tracks.forEach((t, idx) => {
            pianoAsset.instruments.tracks[idx] = { ...t };
          });
        }
      }

      const persistPrefs = (patch = {}) => {
        PianoPerformanceKit.saveUserPrefs({
          keepUserPrefs: state.keepUserPrefs,
          autoplay: pianoAsset ? pianoAsset.audioEnabled !== false : true,
          videoVolume: state.videoVolume,
          playbackRate: state.playbackRate,
          tracks: state.tracks.map(t => ({ ...t })),
          splitEnabled: state.splitEnabled,
          splitMethod: state.splitMethod,
          splitPitch: state.splitPitch,
          ...PianoPerformanceKit.getArpState(),
          arpEnabled: Boolean(globalThis.arpEnabled),
          arpSpread: Number(globalThis.arpGlobalSpread ?? 89),
          arpAnchor: Number(globalThis.arpAnchor ?? 0.8),
          arpLenFactor: Number(globalThis.arpGlobalLenFactor ?? 1.0),
          arpPattern: Array.isArray(globalThis.arpPattern) ? [...globalThis.arpPattern] : [0, 1, 2],
          ...patch
        });
      };

      const resyncLivePlayback = (veq) => {
        if (!veq) return;
        pianoAsset?.fallingNotes?.setVeq?.(veq);
        const sync = getSync();
        if (!sync) return;
        if (typeof sync.resyncScheduler === 'function' && sync.currentVEQ === veq) {
          sync.resyncScheduler();
        } else if (typeof sync.loadVEQ === 'function') {
          sync.loadVEQ(veq);
        }
      };

      const ctrl = {
        kind: 'piano3d',
        piano: pianoAsset,
        get bridge() { return getBridge(); },
        _listeners: new Set(),
        onChange(fn) { ctrl._listeners.add(fn); return () => ctrl._listeners.delete(fn); },
        _emit(meta = null) { ctrl._listeners.forEach(fn => { try { fn(ctrl, meta); } catch (e) {} }); },

        getKeepUserPrefs() { return Boolean(state.keepUserPrefs); },
        setKeepUserPrefs(on) {
          state.keepUserPrefs = Boolean(on);
          persistPrefs();
          ctrl._emit();
          return state.keepUserPrefs;
        },

        getVeq,
        hasNotes() {
          const veq = getVeq();
          return Boolean(veq && Array.isArray(veq.timedEvents) && veq.timedEvents.some(e => e.type === 'note'));
        },
        async loadSongItem(itemOrId, opts = {}) {
          const bridge = ensureBridge();
          if (!bridge) return null;
          const res = await bridge.loadSong(itemOrId, opts);
          ctrl._emit();
          return res;
        },
        getCurrentSongItem() {
          const b = getBridge();
          return b?.currentItem || (b?.currentVideoId ? { id: b.currentVideoId, title: b.currentVideoId } : null);
        },
        has3DMonitor() {
          return Boolean(getBridge()?.has3DMonitor?.() || ensureBridge()?.has3DMonitor?.());
        },
        getDisplayMode() {
          return getBridge()?.displayMode || 'window';
        },
        setDisplayMode(mode) {
          const b = ensureBridge();
          const res = b?.setDisplayMode?.(mode);
          ctrl._emit();
          return res;
        },
        isVideoReady() {
          const vp = getVp();
          return Boolean(vp && vp.isReady);
        },
        isPlaying() {
          const vp = getVp();
          try { return Boolean(vp && vp.isPlaying && vp.isPlaying()); } catch (e) { return false; }
        },
        togglePlayPause() {
          const vp = getVp();
          if (!vp) {
            pianoAsset?.playDemo?.();
            return true;
          }
          if (ctrl.isPlaying()) { vp.pause?.(); ctrl._emit({ skipTrackRebuild: true }); return false; }
          vp.play?.();
          ctrl._emit({ skipTrackRebuild: true });
          return true;
        },
        stopPlayback() {
          const vp = getVp();
          if (vp && vp.isReady) {
            vp.pause?.();
            vp.seekTo?.(0);
          }
          pianoAsset?.stopDemo?.();
          pianoAsset?.turnOffAllNotes?.();
          ctrl._emit({ skipTrackRebuild: true });
        },
        getCurrentTimeSec() {
          const vp = getVp();
          try { return vp?.getCurrentRawTime?.() || 0; } catch (e) { return 0; }
        },
        getDurationSec() {
          const vp = getVp();
          try { return vp?.getDuration?.() || 0; } catch (e) { return 0; }
        },
        seekTo(sec) {
          const vp = getVp();
          if (vp && vp.isReady) vp.seekTo?.(Math.max(0, sec));
        },
        seekBy(deltaSec) {
          const dur = ctrl.getDurationSec();
          let target = Math.max(0, ctrl.getCurrentTimeSec() + (Number(deltaSec) || 0));
          if (dur > 0) target = Math.min(dur, target);
          ctrl.seekTo(target);
          return target;
        },
        getPlaybackRate() {
          const vp = getVp();
          if (vp && vp.isReady && typeof vp.getPlaybackRate === 'function') {
            const r = Number(vp.getPlaybackRate());
            if (Number.isFinite(r) && r > 0) return r;
          }
          return state.playbackRate || 1;
        },
        setPlaybackRate(rate) {
          const next = Math.max(0.25, Math.min(2.0, Number(rate) || 1));
          state.playbackRate = next;
          const vp = getVp();
          vp?.setPlaybackRate?.(next);
          persistPrefs();
          ctrl._emit({ skipTrackRebuild: true });
        },
        getVideoVolume() {
          const vp = getVp();
          if (vp && vp.isReady && typeof vp.getVolume === 'function') {
            const v = Math.round(vp.getVolume());
            if (!isNaN(v)) state.videoVolume = v;
          }
          return state.videoVolume;
        },
        setVideoVolume(pct) {
          const v = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
          if (v > 0) state.lastNonZeroVideoVolume = v;
          state.videoVolume = v;
          const vp = getVp();
          if (vp && typeof vp.setVolume === 'function') vp.setVolume(v);
          persistPrefs();
          ctrl._emit({ skipTrackRebuild: true });
          return v;
        },
        toggleVideoMute() {
          const cur = ctrl.getVideoVolume();
          if (cur > 0) {
            state.lastNonZeroVideoVolume = cur;
            return ctrl.setVideoVolume(0);
          }
          return ctrl.setVideoVolume(Math.max(5, state.lastNonZeroVideoVolume || 70));
        },
        getInstrumentsList() {
          return pianoAsset?.instruments?.getAvailableInstruments?.() || PianoPerformanceKit.INSTRUMENT_LIST;
        },
        getTrack(trackId) {
          const tracks = pianoAsset?.instruments?.tracks;
          const t = tracks && tracks[trackId];
          if (t) {
            state.tracks[trackId] = {
              instrument: t.instrument || state.tracks[trackId]?.instrument || (trackId === 1 ? 'Vibes' : 'Piano'),
              volume: t.volume !== undefined ? Number(t.volume) : (state.tracks[trackId]?.volume ?? (trackId === 1 ? 3.0 : 6.0)),
              octaveShift: parseInt(t.octaveShift || 0, 10) || 0
            };
            return state.tracks[trackId];
          }
          return state.tracks[trackId] || { instrument: trackId === 1 ? 'Vibes' : 'Piano', volume: trackId === 1 ? 3.0 : 6.0, octaveShift: 0 };
        },
        async setTrackInstrument(trackId, instName, opts = {}) {
          const idx = Number(trackId) || 0;
          if (!state.tracks[idx]) state.tracks[idx] = { instrument: instName, volume: idx === 1 ? 3.0 : 6.0, octaveShift: 0 };
          state.tracks[idx].instrument = instName;
          if (idx === 0 && pianoAsset) pianoAsset._preferredInstrument = instName;
          if (pianoAsset) pianoAsset._preferredTracks = state.tracks.map(t => ({ ...t }));
          if (!opts.skipSave) persistPrefs();
          const inst = await ensureInst();
          if (!inst) return;
          if (!inst.tracks[idx]) inst.tracks[idx] = { ...state.tracks[idx] };
          await inst.setTrackInstrument(idx, instName);
          if (!opts.silent) ctrl._emit();
        },
        async setTrackVolume(trackId, vol, opts = {}) {
          const idx = Number(trackId) || 0;
          const v = Math.max(0, Math.min(10, Number(vol) || 0));
          if (!state.tracks[idx]) state.tracks[idx] = { instrument: idx === 1 ? 'Vibes' : 'Piano', volume: v, octaveShift: 0 };
          state.tracks[idx].volume = v;
          if (pianoAsset) pianoAsset._preferredTracks = state.tracks.map(t => ({ ...t }));
          if (!opts.skipSave) persistPrefs();
          const inst = await ensureInst();
          if (!inst) return;
          if (!inst.tracks[idx]) inst.tracks[idx] = { ...state.tracks[idx] };
          inst.setTrackVolume(idx, v);
          if (!opts.silent) ctrl._emit({ skipTrackRebuild: Boolean(opts.fromSlider) });
        },
        async setTrackOctave(trackId, shift, opts = {}) {
          const idx = Number(trackId) || 0;
          const clamped = Math.max(-3, Math.min(3, parseInt(shift, 10) || 0));
          if (!state.tracks[idx]) state.tracks[idx] = { instrument: idx === 1 ? 'Vibes' : 'Piano', volume: idx === 1 ? 3.0 : 6.0, octaveShift: clamped };
          state.tracks[idx].octaveShift = clamped;
          if (pianoAsset) pianoAsset._preferredTracks = state.tracks.map(t => ({ ...t }));
          if (!opts.skipSave) persistPrefs();
          const inst = await ensureInst();
          if (inst) inst.setTrackOctave(idx, clamped);
          if (!opts.silent) ctrl._emit({ skipTrackRebuild: true });
          return clamped;
        },
        getAutoplay() {
          return pianoAsset?.audioEnabled !== false;
        },
        setAutoplay(on) {
          pianoAsset?.setAudioEnabled?.(Boolean(on));
          getBridge()?._syncAudioEnabled?.();
          persistPrefs();
          ctrl._emit({ skipTrackRebuild: true });
        },
        getTranspose() {
          return getBridge()?.transposeOffset ?? state.transposeOffset;
        },
        setTranspose(semitones) {
          const next = Math.max(-12, Math.min(12, parseInt(semitones, 10) || 0));
          const prev = ctrl.getTranspose();
          const delta = next - prev;
          state.transposeOffset = next;
          const bridge = getBridge();
          if (bridge) bridge.transposeOffset = next;
          pianoAsset?.instruments?.setTranspose?.(-next);
          const veq = getVeq();
          if (delta !== 0) {
            if (typeof globalThis.VideoEventScheduler !== 'undefined' && typeof globalThis.VideoEventScheduler.stopAndClearQueue === 'function') {
              globalThis.VideoEventScheduler.stopAndClearQueue();
            }
            pianoAsset?.turnOffAllNotes?.();
            if (veq && Array.isArray(veq.timedEvents)) {
              veq.timedEvents.forEach(e => {
                if (e.type === 'note' && typeof e.mc === 'number') e.mc += delta;
              });
              state.splitPitch = Math.max(21, Math.min(108, state.splitPitch + delta));
              pianoAsset?.fallingNotes?.setVeq?.(veq);
              if (getSync()?.currentVEQ === veq) {
                getSync()?.loadVEQ?.(veq);
              }
            }
          }
          ctrl._emit({ skipTrackRebuild: true });
        },
        getSplitPitch() {
          return state.splitPitch;
        },
        getSplitMethod() {
          return state.splitMethod;
        },
        isSplitActive() {
          const veq = getVeq();
          if (veq && Array.isArray(veq.timedEvents) && veq.timedEvents.length > 0) {
            return veq.timedEvents.some(e => e.type === 'note' && e.tr === 1);
          }
          if (state.splitEnabled !== null) return Boolean(state.splitEnabled);
          return Boolean(globalThis.arpEnabled);
        },
        async splitTracks(method = 'smart', pitch = state.splitPitch, opts = {}) {
          state.splitEnabled = true;
          state.splitMethod = method || 'smart';
          state.splitPitch = Number(pitch) || 60;
          if (!opts.skipSave) persistPrefs();

          const inst = await ensureInst();
          if (inst) {
            if (!inst.tracks[1]) inst.tracks[1] = { ...state.tracks[1] };
            if (inst.tracks[1].instrument) {
              inst.setTrackInstrument(1, inst.tracks[1].instrument).catch(() => {});
            }
          }
          const veq = getVeq();
          if (veq) {
            pianoAsset?.turnOffAllNotes?.();
            PianoPerformanceKit.splitVeqTracks(veq, state.splitMethod, state.splitPitch);
            resyncLivePlayback(veq);
          }
          if (!opts.silent) ctrl._emit();
        },
        mergeTracks(opts = {}) {
          state.splitEnabled = false;
          globalThis.arpEnabled = false;
          if (!opts.skipSave) persistPrefs();
          const veq = getVeq();
          if (veq) {
            pianoAsset?.turnOffAllNotes?.();
            PianoPerformanceKit.mergeVeqTracks(veq);
            resyncLivePlayback(veq);
          }
          if (!opts.silent) ctrl._emit();
        },
        swapTracks() {
          const veq = getVeq();
          if (veq) {
            pianoAsset?.turnOffAllNotes?.();
            PianoPerformanceKit.swapVeqTracks(veq);
            resyncLivePlayback(veq);
          }
          ctrl._emit();
        },
        getArpState() {
          return PianoPerformanceKit.getArpState();
        },
        setArpState(updates, opts = {}) {
          PianoPerformanceKit.setArpState(updates);
          if (!opts.skipSave) persistPrefs();
          const veq = getVeq();
          const hasChordedTrack1 = Boolean(
            veq && Array.isArray(veq.timedEvents) &&
            veq.timedEvents.some(e => e.type === 'note' && e.tr === 1 && e.chordRank !== undefined)
          );
          if (globalThis.arpEnabled && veq && !hasChordedTrack1) {
            state.splitEnabled = true;
            PianoPerformanceKit.splitVeqTracks(veq, state.splitMethod || 'smart', state.splitPitch);
            if (!opts.skipSave) persistPrefs();
            ensureInst().then((inst) => {
              if (inst && !inst.tracks[1]) inst.tracks[1] = { ...state.tracks[1] };
              if (inst?.tracks?.[1]?.instrument) inst.setTrackInstrument(1, inst.tracks[1].instrument).catch(() => {});
            }).catch(() => {});
          } else if (veq && globalThis.arpEnabled && typeof globalThis.VideoEventQueueClass?.findChords === 'function') {
            globalThis.VideoEventQueueClass.findChords(false);
          }
          if (veq) {
            pianoAsset?.turnOffAllNotes?.();
            resyncLivePlayback(veq);
          }
          if (!opts.silent) ctrl._emit({ skipTrackRebuild: Boolean(opts.fromSlider) });
        },
        isMidiEnabled() {
          return Boolean(pianoAsset?.isMidiEnabled?.());
        },
        async setMidiEnabled(on) {
          const res = await pianoAsset?.setMidiEnabled?.(on);
          ctrl._emit({ skipTrackRebuild: true });
          return Boolean(res);
        },
        async openMidiController(mode = '2d', env = null) {
          return await pianoAsset?.openMidiControllerOverlay?.(env || pianoAsset._env, mode);
        },
        isKeyCommandsEnabled() {
          return Boolean(pianoAsset?._keyCommandsScope && !pianoAsset._keyCommandsScope.paused);
        },
        setKeyCommandsEnabled(on, opts = {}) {
          if (!pianoAsset) return false;
          if (on) {
            if (!pianoAsset._keyCommandsScope) {
              pianoAsset._keyCommandsScope = PianoPerformanceKit.attachKeyCommands(ctrl, {
                containers: [document.body],
                priority: 35
              });
            } else {
              pianoAsset._keyCommandsScope.setPaused(false);
              pianoAsset._keyCommandsScope.activate();
            }
            state.keyCommandsEnabled = true;
          } else {
            if (pianoAsset._keyCommandsScope) {
              pianoAsset._keyCommandsScope.setPaused(true);
              pianoAsset._keyCommandsScope.deactivate();
            }
            state.keyCommandsEnabled = false;
          }
          if (!opts.skipSave) persistPrefs({ keyCommandsEnabled: state.keyCommandsEnabled });
          ctrl._emit({ skipTrackRebuild: true });
          return state.keyCommandsEnabled;
        },
        cycleCaseOrStyle() {
          const st = pianoAsset?.cycleCaseStyle?.();
          ctrl._emit({ skipTrackRebuild: true });
          return st ? `Case: ${st}` : 'Case toggled';
        }
      };
      if (pianoAsset) pianoAsset._perfCtrl = ctrl;
      return ctrl;
    }

  static fromAardvarkPlayer(player) {
      if (player && player._perfCtrl) return player._perfCtrl;
      const prefs = PianoPerformanceKit.loadUserPrefs();
      const getVeq = () => (globalThis.VideoEventQueueClass?.current || globalThis.VideoEventQueue?.current || null);
      const persistFromPlayer = (extra = {}) => {
        const tracks = player?.gt?.instruments?.tracks;
        PianoPerformanceKit.saveUserPrefs({
          autoplay: player?.state?.settings?.autoplay !== false,
          tracks: tracks ? [
            { instrument: tracks[0]?.instrument || 'Piano', volume: tracks[0]?.volume ?? 5.0, octaveShift: tracks[0]?.octaveShift || 0 },
            { instrument: tracks[1]?.instrument || 'Vibes', volume: tracks[1]?.volume ?? 3.0, octaveShift: tracks[1]?.octaveShift || 0 }
          ] : undefined,
          splitPitch: player?.state?.settings?.splitPitch || 60,
          arpEnabled: Boolean(globalThis.arpEnabled),
          arpSpread: Number(globalThis.arpGlobalSpread ?? 89),
          arpAnchor: Number(globalThis.arpAnchor ?? 0.8),
          arpLenFactor: Number(globalThis.arpGlobalLenFactor ?? 1.0),
          arpPattern: Array.isArray(globalThis.arpPattern) ? [...globalThis.arpPattern] : [0, 1, 2],
          ...extra
        });
      };

      const ctrl = {
        kind: 'aardvark',
        player,
        piano: player?.piano3DApp || null,
        _listeners: new Set(),
        onChange(fn) { ctrl._listeners.add(fn); return () => ctrl._listeners.delete(fn); },
        _emit(meta = null) { ctrl._listeners.forEach(fn => { try { fn(ctrl, meta); } catch (e) {} }); },

        getKeepUserPrefs() { return prefs.keepUserPrefs !== false; },
        setKeepUserPrefs(on) {
          prefs.keepUserPrefs = Boolean(on);
          PianoPerformanceKit.saveUserPrefs({ keepUserPrefs: prefs.keepUserPrefs });
          ctrl._emit();
          return prefs.keepUserPrefs;
        },

        getVeq,
        hasNotes() {
          const veq = getVeq();
          return Boolean(veq && Array.isArray(veq.timedEvents) && veq.timedEvents.some(e => e.type === 'note'));
        },
        async loadSongItem(itemOrId) {
          const item = typeof itemOrId === 'string'
            ? { id: itemOrId, title: itemOrId }
            : itemOrId;
          if (!item || !item.id) return null;
          if (player?.playlistManager) {
            const idx = player.playlistManager.add(item.id, item.title || item.id, false, false, 'next');
            const target = player.playlistManager.playlist[idx] || item;
            if (item.songSettings) target.songSettings = item.songSettings;
            if (item.hasPianoRoll !== undefined) target.hasPianoRoll = item.hasPianoRoll;
            if (item.startTime !== undefined) target.startTime = item.startTime;
            if (item.endTime !== undefined) target.endTime = item.endTime;
            player.playlistManager.setCurrentIndex(idx);
            player._playVideo?.(target, idx);
          } else {
            player._playVideo?.(item, 0);
          }
          ctrl._emit();
          return item;
        },
        getCurrentSongItem() {
          return player?.currentPlayItem || null;
        },
        isVideoReady() { return Boolean(player?.gt?.videoPlayer?.isReady); },
        isPlaying() { return Boolean(player?.gt?.videoPlayer?.isPlaying?.()); },
        togglePlayPause() { return player?.togglePlayPause?.(); },
        getCurrentTimeSec() { return player?.gt?.videoPlayer?.getCurrentRawTime?.() || 0; },
        getDurationSec() { return player?.gt?.videoPlayer?.getDuration?.() || 0; },
        seekTo(sec) { player?.gt?.seekTo?.(sec); },
        seekBy(delta) { return player?.seekBy?.(delta); },
        getPlaybackRate() { return player?.gt?.videoPlayer?.getPlaybackRate?.() ?? 1; },
        setPlaybackRate(rate) {
          player?.gt?.videoPlayer?.setPlaybackRate?.(rate);
          persistFromPlayer({ playbackRate: Number(rate) || 1 });
          ctrl._emit({ skipTrackRebuild: true });
        },
        getVideoVolume() { return player?.getVideoVolume?.() ?? 100; },
        setVideoVolume(pct) {
          const v = player?.setVideoVolume?.(pct, { showOsd: true });
          persistFromPlayer({ videoVolume: Number(v) });
          ctrl._emit({ skipTrackRebuild: true });
          return v;
        },
        toggleVideoMute() {
          const v = player?.toggleVideoMute?.({ showOsd: true });
          persistFromPlayer({ videoVolume: Number(v) });
          ctrl._emit({ skipTrackRebuild: true });
          return v;
        },
        getInstrumentsList() { return player?.gt?.instruments?.getAvailableInstruments?.() || PianoPerformanceKit.INSTRUMENT_LIST; },
        getTrack(trackId) {
          return player?.gt?.instruments?.tracks?.[trackId] || prefs.tracks?.[trackId] || { instrument: trackId === 1 ? 'Vibes' : 'Piano', volume: trackId === 1 ? 3.0 : 5.0, octaveShift: 0 };
        },
        async setTrackInstrument(trackId, instName) {
          await player?.gt?.instruments?.setTrackInstrument(trackId, instName);
          player?._updateSongSettings?.({ tracks: player.gt?.instruments?.tracks });
          player?._saveSettings?.();
          persistFromPlayer();
          player?.headerControlsUI?.build?.();
          ctrl._emit();
        },
        async setTrackVolume(trackId, vol, opts = {}) {
          player?.gt?.instruments?.setTrackVolume(trackId, Number(vol));
          player?._updateSongSettings?.({ tracks: player.gt?.instruments?.tracks });
          player?._saveSettings?.();
          persistFromPlayer();
          ctrl._emit({ skipTrackRebuild: Boolean(opts.fromSlider) });
        },
        async setTrackOctave(trackId, shift) {
          const s = Math.max(-3, Math.min(3, parseInt(shift, 10) || 0));
          player?.gt?.instruments?.setTrackOctave(trackId, s);
          player?._updateSongSettings?.({ tracks: player.gt?.instruments?.tracks });
          player?._saveSettings?.();
          persistFromPlayer();
          ctrl._emit({ skipTrackRebuild: true });
          return s;
        },
        getAutoplay() { return player?.state?.settings?.autoplay !== false; },
        setAutoplay(on) {
          if (player?.state?.settings) player.state.settings.autoplay = Boolean(on);
          player?.gt?.setAutoplay?.(Boolean(on));
          if (!on) player?.gt?.instruments?.stopAllNotes?.();
          player?._saveSettings?.();
          persistFromPlayer({ autoplay: Boolean(on) });
          ctrl._emit({ skipTrackRebuild: true });
        },
        getTranspose() { return player?.gt?.transposeOffset ?? player?.state?.settings?.transpose ?? 0; },
        setTranspose(semitones) {
          const v = parseInt(semitones, 10) || 0;
          if (player?.state?.settings) player.state.settings.transpose = v;
          player?.gt?.setTranspose?.(v);
          player?._updateSongSettings?.({ transpose: v });
          player?._saveSettings?.();
          player?.headerControlsUI?.build?.();
          ctrl._emit({ skipTrackRebuild: true });
        },
        getSplitPitch() { return player?.state?.settings?.splitPitch || 60; },
        isSplitActive() {
          const veq = getVeq();
          const hasT1 = Boolean(veq && veq.timedEvents && veq.timedEvents.some(e => e.type === 'note' && e.tr === 1));
          return hasT1 || Boolean(globalThis.arpEnabled) || Boolean(player?.currentPlayItem?.songSettings?.splitMethod);
        },
        splitTracks(method = 'smart', pitch = 60) {
          if (player?.state?.settings) player.state.settings.splitPitch = Number(pitch) || 60;
          player?.pianoLogic?.splitTracks(method, Number(pitch) || 60);
          persistFromPlayer({ splitEnabled: true, splitMethod: method || 'smart', splitPitch: Number(pitch) || 60 });
          player?.headerControlsUI?.build?.();
          ctrl._emit();
        },
        mergeTracks() {
          const veq = getVeq();
          if (veq) PianoPerformanceKit.mergeVeqTracks(veq);
          globalThis.arpEnabled = false;
          player?._updateSongSettings?.({ splitMethod: null, arpEnabled: false });
          persistFromPlayer({ splitEnabled: false, arpEnabled: false });
          player?._refreshVisuals?.();
          player?.headerControlsUI?.build?.();
          player?.gt?.synchronizer?.resyncScheduler?.();
          ctrl._emit();
        },
        swapTracks() {
          player?.pianoLogic?.swapTracks?.();
          ctrl._emit();
        },
        getArpState() { return PianoPerformanceKit.getArpState(); },
        setArpState(updates, opts = {}) {
          PianoPerformanceKit.setArpState(updates);
          player?._updateSongSettings?.(updates);
          persistFromPlayer();
          player?._applyArpVisuals?.();
          player?.headerControlsUI?.build?.();
          ctrl._emit({ skipTrackRebuild: Boolean(opts.fromSlider) });
        },
        isKeyCommandsEnabled() { return !globalThis.KeyCommandHandler?.isPaused; },
        setKeyCommandsEnabled(on) {
          globalThis.KeyCommandHandler?.setPaused?.(!on);
          PianoPerformanceKit.saveUserPrefs({ keyCommandsEnabled: Boolean(on) });
          ctrl._emit({ skipTrackRebuild: true });
          return Boolean(on);
        }
      };
      if (player) player._perfCtrl = ctrl;
      return ctrl;
    }

  static attachKeyCommands(ctrl, opts = {}) {
      if (typeof globalThis.KeyCommandHandler === 'undefined') return null;
      const kch = globalThis.KeyCommandHandler;
      kch.init();

      const scopeId = opts.scopeId || `piano-perf-${Math.random().toString(36).slice(2, 7)}`;
      const scope = kch.createScope(scopeId, {
        container: opts.containers?.[0] || document.body,
        extraContainers: (opts.containers || []).slice(1),
        requireFocusOrHover: false,
        priority: opts.priority !== undefined ? opts.priority : 35
      });
      scope.isFocusedOrHovered = () => !scope.paused;

      const fmtTime = (sec) => {
        const s = Math.max(0, Math.floor(Number(sec) || 0));
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      };

      const addCmd = (menu, key, desc, fn) => {
        scope.addKeyCommand(menu, key, desc, (type, keys) => {
          if (type === 'queryactive') return true;
          return fn(type, keys);
        });
      };

      const ensureSplit = () => {
        if (!ctrl.isSplitActive()) {
          ctrl.splitTracks('smart', ctrl.getSplitPitch());
          return true;
        }
        return false;
      };

      addCmd('&keyboard', null, 'Show Keyboard Shortcuts', (type) => {
        if (type === 'command') {
          PianoPerformanceKit.showShortcutsDialog(scope);
          return null;
        }
      });

      // Video & Stage Mode controls (GlowTunes parity + Stage ergonomics)
      addCmd('&video', '&mute', 'Toggle Video Mute', (type) => {
        if (type === 'querystate') return ctrl.getVideoVolume() === 0 ? true : null;
        if (type === 'command') {
          const v = ctrl.toggleVideoMute();
          return v === 0 ? 'Muted' : `Unmuted (${v}%)`;
        }
      });
      addCmd('&video', 'volume #0-9', 'Set Video Volume', (type, keys) => {
        if (type === 'querystate') return Math.round(ctrl.getVideoVolume() / 10);
        if (type === 'command') {
          const digit = parseInt(keys[1], 10);
          const v = digit === 0 ? 0 : digit * 10;
          ctrl.setVideoVolume(v);
          return `Video Vol: ${v}%`;
        }
      });
      if (ctrl.setDisplayMode) {
        addCmd('&video', '&stage mode', 'Switch to Stage Mode', (type) => {
          if (type === 'querystate') return ctrl.getDisplayMode?.() === 'stage' ? true : null;
          if (type === 'command') { ctrl.setDisplayMode('stage'); return 'Stage Mode'; }
        });
        addCmd('&video', '&window mode', 'Switch to Window Mode', (type) => {
          if (type === 'querystate') return ctrl.getDisplayMode?.() === 'window' ? true : null;
          if (type === 'command') { ctrl.setDisplayMode('window'); return 'Window Mode'; }
        });
        addCmd('&video', '&tv monitor', 'Switch to 3D TV Monitor Mode', (type) => {
          if (type === 'queryactive') return Boolean(ctrl.has3DMonitor?.());
          if (type === 'querystate') return ctrl.getDisplayMode?.() === 'monitor' ? true : null;
          if (type === 'command') { ctrl.setDisplayMode('monitor'); return '3D TV Mode'; }
        });
        addCmd('&video', '&controls dialog', 'Toggle Studio Controls Dialog', (type) => {
          if (type === 'command') {
            ctrl.bridge?.toggleStudioControlsDialog?.();
            return 'Controls Toggled';
          }
        });
        addCmd('&video', 'c&licks target', 'Stage Clicks: 3D vs YouTube', (type) => {
          if (type === 'querystate') return ctrl.bridge?.stageInteractive ? 'YT' : '3D';
          if (type === 'command') {
            const on = ctrl.bridge?.toggleStageInteractive?.();
            return on ? 'Clicks: YouTube' : 'Clicks: 3D';
          }
        });
      }

      addCmd('&instrument', 'volume #0-9', 'Set Master Inst Volume', (type, keys) => {
        const splitActive = ctrl.isSplitActive();
        if (type === 'querystate') {
          const v0 = Math.round(ctrl.getTrack(0).volume ?? 5);
          const v1 = Math.round(ctrl.getTrack(1).volume ?? 3);
          return splitActive ? `𝄢 ${v1} 𝄞 ${v0}` : v0;
        }
        if (type === 'command') {
          const v = parseInt(keys[1], 10);
          ctrl.setTrackVolume(0, v);
          if (splitActive) ctrl.setTrackVolume(1, v);
          return splitActive ? `𝄢 ${v} 𝄞 ${v}` : `Inst Vol: ${v}`;
        }
      });
      Object.entries(PianoPerformanceKit.INSTRUMENT_MAP).forEach(([shortcut, instName]) => {
        addCmd('&instrument', shortcut, `Set All to ${instName}`, (type) => {
          if (type === 'querystate') return ctrl.getTrack(0).instrument === instName ? true : null;
          if (type === 'command') {
            ctrl.setTrackInstrument(0, instName);
            if (ctrl.isSplitActive()) ctrl.setTrackInstrument(1, instName);
            return `Inst: ${instName}`;
          }
        });
      });

      [
        ['&treble', 0, 'Treble'],
        ['&bass', 1, 'Bass']
      ].forEach(([menuKey, trackId, trackName]) => {
        addCmd(menuKey, 'volume #0-9', `${trackName} Vol`, (type, keys) => {
          if (type === 'querystate') return Math.round(ctrl.getTrack(trackId).volume ?? (trackId === 0 ? 6 : 3));
          if (type === 'command') {
            if (trackId === 1) ensureSplit();
            const v = parseFloat(parseInt(keys[1], 10));
            ctrl.setTrackVolume(trackId, v);
            return `${trackName} Vol: ${v}`;
          }
        });
        addCmd(menuKey, 'octave &up', `${trackName} Octave +1`, (type) => {
          const s = ctrl.getTrack(trackId).octaveShift || 0;
          if (type === 'querystate') return s > 0 ? `+${s}` : s;
          if (type === 'command') {
            if (trackId === 1) ensureSplit();
            ctrl.setTrackOctave(trackId, s + 1);
            const next = s + 1;
            return `${trackName} Oct: ${next > 0 ? '+' : ''}${next}`;
          }
        });
        addCmd(menuKey, 'octave &down', `${trackName} Octave -1`, (type) => {
          const s = ctrl.getTrack(trackId).octaveShift || 0;
          if (type === 'querystate') return s > 0 ? `+${s}` : s;
          if (type === 'command') {
            if (trackId === 1) ensureSplit();
            ctrl.setTrackOctave(trackId, s - 1);
            const next = s - 1;
            return `${trackName} Oct: ${next > 0 ? '+' : ''}${next}`;
          }
        });
        Object.entries(PianoPerformanceKit.INSTRUMENT_MAP).forEach(([shortcut, instName]) => {
          addCmd(menuKey, shortcut, `Set ${trackName} to ${instName}`, (type) => {
            if (type === 'querystate') return ctrl.getTrack(trackId).instrument === instName ? true : null;
            if (type === 'command') {
              if (trackId === 1) ensureSplit();
              ctrl.setTrackInstrument(trackId, instName);
              return `${trackName}: ${instName}`;
            }
          });
        });
      });

      addCmd('&arpeggiator', '&toggle', 'Toggle Arpeggiator', (type) => {
        if (type === 'querystate') return ctrl.getArpState().enabled ? true : null;
        if (type === 'command') {
          const didSplit = ensureSplit();
          const cur = ctrl.getArpState().enabled;
          const next = didSplit ? true : !cur;
          ctrl.setArpState({ enabled: next });
          return `Arpeggiator ${next ? 'ON' : 'OFF'}`;
        }
      });
      addCmd('&arpeggiator', 'spread (#0-9)', 'Set Spread (0=0ms, 9=400ms)', (type, keys) => {
        if (type === 'querystate') return `${ctrl.getArpState().spread}ms`;
        if (type === 'command') {
          const val = parseInt(keys[1], 10);
          const spread = isNaN(val) ? 89 : Math.round((val / 9) * 400);
          ensureSplit();
          ctrl.setArpState({ enabled: true, spread });
          return `Arp Spread: ${spread}ms`;
        }
      });
      addCmd('&arpeggiator', '&direction', 'Cycle Pattern', (type) => {
        const lbl = (p) => (p || [0, 1, 2]).map(x => x + 1).join(' ');
        if (type === 'querystate') return lbl(ctrl.getArpState().pattern);
        if (type === 'command') {
          const patterns = [[0, 1, 2], [2, 1, 0], [0, 2, 1], [1, 0, 2]];
          const cur = JSON.stringify(ctrl.getArpState().pattern);
          const idx = patterns.findIndex(p => JSON.stringify(p) === cur);
          const nextPat = patterns[(idx + 1) % patterns.length];
          ensureSplit();
          ctrl.setArpState({ enabled: true, pattern: nextPat });
          return `Arp Pattern: ${lbl(nextPat)}`;
        }
      });
      addCmd('&arpeggiator', '&anchor', 'Cycle Anchor', (type) => {
        const lbl = (v) => (v === 0 ? '1' : v === 1 ? '3' : '2');
        const curA = ctrl.getArpState().anchor;
        if (type === 'querystate') return lbl(curA);
        if (type === 'command') {
          const anchors = [0, 0.5, 1];
          const idx = anchors.indexOf(curA);
          const nextA = anchors[(idx + 1) % anchors.length];
          ensureSplit();
          ctrl.setArpState({ enabled: true, anchor: nextA });
          return `Arp Anchor: ${lbl(nextA)}`;
        }
      });

      addCmd('&options', '&autoplay', 'Toggle Audio Autoplay', (type) => {
        if (type === 'querystate') return ctrl.getAutoplay() ? true : null;
        if (type === 'command') {
          const next = !ctrl.getAutoplay();
          ctrl.setAutoplay(next);
          return `Autoplay ${next ? 'ON' : 'OFF'}`;
        }
      });
      addCmd('&options', '&split chords', 'Toggle Chord Split', (type) => {
        if (type === 'querystate') return ctrl.isSplitActive() ? true : null;
        if (type === 'command') {
          if (ctrl.isSplitActive()) { ctrl.mergeTracks(); return 'Tracks Merged'; }
          ctrl.splitTracks('smart', ctrl.getSplitPitch());
          return 'Chords Split';
        }
      });
      if (ctrl.setKeepUserPrefs) {
        addCmd('&options', '&keep prefs', 'Keep My Settings Across Songs', (type) => {
          if (type === 'querystate') return ctrl.getKeepUserPrefs() ? true : null;
          if (type === 'command') {
            const on = !ctrl.getKeepUserPrefs();
            ctrl.setKeepUserPrefs(on);
            return on ? 'Keep Prefs: ON' : 'Song Presets: ON';
          }
        });
      }
      addCmd('&options', 'set &defaults', 'Save Current Settings as Defaults', (type) => {
        if (type === 'command') {
          PianoPerformanceKit.saveCurrentAsDefaults(ctrl);
          return 'Defaults Saved';
        }
      });
      addCmd('&options', '&reset defaults', 'Restore Saved Defaults', (type) => {
        if (type === 'command') {
          PianoPerformanceKit.resetToDefaults(ctrl);
          return 'Defaults Restored';
        }
      });
      if (ctrl.piano) {
        addCmd('&options', '&case style', 'Cycle Piano Case Style', (type) => {
          if (type === 'querystate') return ctrl.piano?.caseStyle || 'wood';
          if (type === 'command') return ctrl.cycleCaseOrStyle();
        });
        addCmd('&options', '&floor mode', 'Cycle Stage Floor (Off/Glass/Room)', (type) => {
          if (type === 'querystate') return ctrl.bridge?.stageFloorMode || 'off';
          if (type === 'command') {
            const b = ctrl.bridge;
            if (!b) return 'No Stage Bridge';
            const order = ['off', 'glass', 'room'];
            const next = order[(order.indexOf(b.stageFloorMode || 'off') + 1) % order.length];
            b.stageFloorMode = next;
            b.stageKeepFloor = next !== 'off';
            PianoPerformanceKit.saveUserPrefs({ stageFloorMode: next });
            b._applyStageFloorMode?.();
            return `Floor: ${next}`;
          }
        });
        addCmd('&options', 'christmas &tree', 'Toggle Stage Christmas Tree', (type) => {
          if (type === 'querystate') return ctrl.bridge?.stageKeepTree ? true : null;
          if (type === 'command') {
            const b = ctrl.bridge;
            if (!b) return 'No Stage Bridge';
            b.stageKeepTree = !b.stageKeepTree;
            PianoPerformanceKit.saveUserPrefs({ stageKeepTree: b.stageKeepTree });
            b._applyStageSideProps?.();
            return `Tree: ${b.stageKeepTree ? 'ON' : 'OFF'}`;
          }
        });
      }

      addCmd('&jump', 'to percent (#0-9)', 'Jump to %', (type, keys) => {
        if (type === 'queryactive') return ctrl.isVideoReady();
        if (type === 'command') {
          const v = parseInt(keys[1], 10);
          const pct = v === 0 ? 0 : v * 10;
          const dur = ctrl.getDurationSec();
          if (dur > 0) {
            const t = dur * (pct / 100);
            ctrl.seekTo(t);
            return `${pct}% (${fmtTime(t)})`;
          }
          return 'Video not ready';
        }
      });
      addCmd('&jump', '&forward', 'Jump +10s', (type) => {
        if (type === 'queryactive') return ctrl.isVideoReady();
        if (type === 'command') { const t = ctrl.seekBy(10); return t !== null ? `+10s (${fmtTime(t)})` : 'No video'; }
      });
      addCmd('&jump', '&backwards', 'Jump -10s', (type) => {
        if (type === 'queryactive') return ctrl.isVideoReady();
        if (type === 'command') { const t = ctrl.seekBy(-10); return t !== null ? `-10s (${fmtTime(t)})` : 'No video'; }
      });

      [['&full', 1, 'Full Speed'], ['&3/4', 0.75, '3/4 Speed'], ['&half', 0.5, 'Half Speed'], ['&quarter', 0.25, 'Quarter Speed']].forEach(([k, r, lbl]) => {
        addCmd('&speed', k, `${lbl} (${r}x)`, (type) => {
          if (type === 'querystate') return ctrl.getPlaybackRate() === r ? true : null;
          if (type === 'command') { ctrl.setPlaybackRate(r); return lbl; }
        });
      });

      addCmd('&pianoroll', 'transpose &up', 'Transpose +1', (type) => {
        if (type === 'command') {
          const tr = ctrl.getTranspose() + 1;
          ctrl.setTranspose(tr);
          return `Transpose ${tr > 0 ? '+' : ''}${tr}`;
        }
      });
      addCmd('&pianoroll', 'transpose &down', 'Transpose -1', (type) => {
        if (type === 'command') {
          const tr = ctrl.getTranspose() - 1;
          ctrl.setTranspose(tr);
          return `Transpose ${tr > 0 ? '+' : ''}${tr}`;
        }
      });

      const showBox = (msg) => kch.showFollowupBox(msg, window.innerWidth / 2, window.innerHeight / 2 + 80);
      let lastArrowSeekAt = 0;
      let lastArrowSeekTarget = 0;
      const seekAccum = (deltaSec) => {
        if (!ctrl.isVideoReady()) return;
        const now = Date.now();
        const raw = ctrl.getCurrentTimeSec() || 0;
        const base = (lastArrowSeekAt && now - lastArrowSeekAt < 650) ? lastArrowSeekTarget : raw;
        const dur = ctrl.getDurationSec() || 0;
        let target = Math.max(0, base + deltaSec);
        if (dur > 0) target = Math.min(dur, target);
        lastArrowSeekAt = now;
        lastArrowSeekTarget = target;
        ctrl.seekTo(target);
        showBox(`${deltaSec > 0 ? '+' : ''}${deltaSec}s (${fmtTime(target)})`);
      };

      scope.addCommand(32, () => {
        const playing = ctrl.togglePlayPause();
        showBox(playing ? 'Play' : 'Pause');
      });
      scope.addCommand(39, (e) => {
        if (e && (e.ctrlKey || e.metaKey)) showBox(`Video Vol: ${ctrl.setVideoVolume(ctrl.getVideoVolume() + 5)}%`);
        else seekAccum(5);
      });
      scope.addCommand(37, (e) => {
        if (e && (e.ctrlKey || e.metaKey)) showBox(`Video Vol: ${ctrl.setVideoVolume(ctrl.getVideoVolume() - 5)}%`);
        else seekAccum(-5);
      });
      scope.addCommand(38, (e) => {
        if (e && (e.ctrlKey || e.metaKey)) {
          const nextV = Math.max(0, Math.min(10, Math.round((ctrl.getTrack(0).volume ?? 5) + 1)));
          ctrl.setTrackVolume(0, nextV);
          if (ctrl.isSplitActive()) ctrl.setTrackVolume(1, nextV);
          showBox(`Inst Vol: ${nextV}`);
        } else {
          showBox(`Video Vol: ${ctrl.setVideoVolume(ctrl.getVideoVolume() + 5)}%`);
        }
      });
      scope.addCommand(40, (e) => {
        if (e && (e.ctrlKey || e.metaKey)) {
          const nextV = Math.max(0, Math.min(10, Math.round((ctrl.getTrack(0).volume ?? 5) - 1)));
          ctrl.setTrackVolume(0, nextV);
          if (ctrl.isSplitActive()) ctrl.setTrackVolume(1, nextV);
          showBox(`Inst Vol: ${nextV}`);
        } else {
          showBox(`Video Vol: ${ctrl.setVideoVolume(ctrl.getVideoVolume() - 5)}%`);
        }
      });
      // '?' key (191 with shiftKey) opens shortcuts dialog
      scope.addCommand(191, (e) => {
        if (e && e.shiftKey) PianoPerformanceKit.showShortcutsDialog(scope);
      });

      scope.activate();
      return scope;
    }
  static showShortcutsDialog(scope = null) {
    if (typeof UITools === 'undefined') return null;
    const mk = PianoPerformanceKit._mk;
    const target = scope || globalThis.KeyCommandHandler;
    const cmds = target?.commands || [];

    const fmt = (c) => {
      const k = c.key || (c.numRange ? `${c.numRange[0]}-${c.numRange[1]}` : '');
      return `<span style="color:#64748b">${c.pre || ''}</span><b style="color:#38bdf8">${k}</b><span style="color:#64748b">${c.post || ''}</span>`;
    };

    const wrap = mk('div', {
      style: { display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '70vh', overflowY: 'auto', fontFamily: 'monospace', fontSize: '11.5px', color: '#e2e8f0' }
    });

    cmds.forEach(cmd => {
      const card = mk('div', { style: { border: '1px solid #1e293b', background: '#070c16', borderRadius: '6px', padding: '8px 10px' } });
      card.appendChild(mk('div', { style: { fontWeight: 'bold', color: '#38bdf8', marginBottom: '5px', borderBottom: '1px solid #1e293b', paddingBottom: '3px' } }, `${cmd.pre || ''}${cmd.key || ''}${cmd.post || ''} Menu`));
      if (cmd.children?.length) {
        const grid = mk('div', { style: { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', alignItems: 'center' } });
        cmd.children.forEach(ch => {
          const kEl = mk('div', {});
          kEl.innerHTML = `${fmt(cmd)} › ${fmt(ch)}`;
          grid.appendChild(kEl);
          grid.appendChild(mk('div', { style: { color: '#94a3b8' } }, ch.desc || ''));
        });
        card.appendChild(grid);
      } else {
        card.appendChild(mk('div', { style: { color: '#94a3b8' } }, cmd.desc || ''));
      }
      wrap.appendChild(card);
    });

    return UITools.makeDialog({
      title: '⌨️ Piano Key Commands',
      width: '460px',
      contentElement: wrap
    });
  }

  static createVideoBar(ctrl, opts = {}) {
      const mk = PianoPerformanceKit._mk;
      const fmtTime = (sec) => {
        const s = Math.max(0, Math.floor(Number(sec) || 0));
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      };

      const outer = mk('div', {
        style: {
          display: 'flex', flexDirection: 'column', gap: '4px',
          padding: '6px 8px', background: '#0a0f1a', border: '1px solid #1e293b',
          borderRadius: '6px', fontFamily: 'monospace', fontSize: '11px', color: '#e2e8f0'
        }
      });

      const bar = mk('div', {
        style: { display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }
      });

      const btnSt = {
        padding: '3px 7px', background: '#1e293b', color: '#e2e8f0',
        border: '1px solid #334155', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', fontFamily: 'monospace'
      };

      const playBtn = mk('button', {
        style: { ...btnSt, background: '#16a34a', borderColor: '#22c55e', color: '#fff', fontWeight: 'bold' },
        title: 'Play / Pause [Space]',
        onclick: () => ctrl.togglePlayPause()
      }, '⏯');

      const backBtn = mk('button', { style: btnSt, title: 'Back 10s [J B / ←]', onclick: () => ctrl.seekBy(-10) }, '-10s');
      const fwdBtn = mk('button', { style: btnSt, title: 'Forward 10s [J F / →]', onclick: () => ctrl.seekBy(10) }, '+10s');

      const speedSel = mk('select', {
        style: { background: '#070a13', color: '#38bdf8', border: '1px solid #334155', borderRadius: '4px', padding: '2px 4px', fontSize: '10.5px', cursor: 'pointer' },
        title: 'Playback Speed [S]',
        onchange: (e) => ctrl.setPlaybackRate(parseFloat(e.target.value))
      }, [0.25, 0.5, 0.75, 1, 1.25, 1.5].map(r => mk('option', { value: String(r), selected: r === (ctrl.getPlaybackRate() || 1) }, `${r}x`)));

      const muteBtn = mk('button', {
        style: { ...btnSt, padding: '2px 5px' },
        title: 'Mute / Unmute Video [V M]',
        onclick: () => ctrl.toggleVideoMute()
      }, '🔊');
      const volSl = mk('input', {
        type: 'range', min: '0', max: '100', step: '1', value: String(ctrl.getVideoVolume()),
        style: { width: '64px', cursor: 'pointer', accentColor: '#38bdf8' },
        title: 'Video Volume [↑ / ↓]',
        oninput: (e) => ctrl.setVideoVolume(e.target.value)
      });
      const volLbl = mk('span', { style: { fontSize: '10px', color: '#94a3b8', minWidth: '28px' } }, `${ctrl.getVideoVolume()}%`);

      const autoChk = mk('input', {
        type: 'checkbox',
        checked: ctrl.getAutoplay(),
        onchange: (e) => ctrl.setAutoplay(e.target.checked)
      });

      const trLbl = mk('span', { style: { fontSize: '10px', color: '#38bdf8', minWidth: '22px', textAlign: 'right' } }, '0');
      const trSl = mk('input', {
        type: 'range', min: '-12', max: '12', step: '1', value: String(ctrl.getTranspose()),
        style: { width: '58px', cursor: 'pointer' },
        title: 'Transpose (Semitones — double-click to reset)',
        oninput: (e) => ctrl.setTranspose(e.target.value),
        ondblclick: () => ctrl.setTranspose(0)
      });

      const splitBtn = mk('button', {
        style: { ...btnSt, fontFamily: 'serif', fontSize: '13px', fontWeight: 'bold' },
        title: 'Split Chords (Bass) from Melody (Treble) [O S]',
        onclick: () => {
          if (ctrl.isSplitActive()) ctrl.mergeTracks();
          else ctrl.splitTracks('smart', ctrl.getSplitPitch());
        }
      }, '\u{1D122}\u{1D11E} Split');

      let midiBtn = null;
      if (typeof ctrl.setMidiEnabled === 'function') {
        midiBtn = mk('button', {
          style: btnSt,
          title: 'Toggle Web MIDI Keyboard Input (Right-click or Shift+Click for 2D Controller)',
          onclick: async (e) => {
            if (e.shiftKey && typeof ctrl.openMidiController === 'function') {
              await ctrl.openMidiController('2d');
              return;
            }
            await ctrl.setMidiEnabled(!ctrl.isMidiEnabled?.());
          },
          oncontextmenu: async (e) => {
            if (typeof ctrl.openMidiController !== 'function') return;
            e.preventDefault();
            await ctrl.openMidiController('2d');
          }
        }, '🎹 MIDI');
      }

      let panelBtn = null;
      if (typeof ctrl.openMidiController === 'function') {
        panelBtn = mk('button', {
          style: btnSt,
          title: 'Open 2D MIDI Controller Surface & Guided Learn',
          onclick: () => ctrl.openMidiController('2d')
        }, '🎛️ Panel');
      }

      let keysBtn = null;
      let helpBtn = null;
      if (opts.showKeyCommands !== false && typeof ctrl.setKeyCommandsEnabled === 'function') {
        keysBtn = mk('button', {
          style: btnSt,
          title: 'Enable / Disable GlowTunes Keyboard Shortcuts (Space, Arrows, V, I, T, B, A, J, S, O, P)',
          onclick: () => ctrl.setKeyCommandsEnabled(!ctrl.isKeyCommandsEnabled())
        }, '⌨️ Keys');
        helpBtn = mk('button', {
          style: { ...btnSt, padding: '3px 6px' },
          title: 'Show Keyboard Shortcuts [K or ?]',
          onclick: () => PianoPerformanceKit.showShortcutsDialog(ctrl.piano?._keyCommandsScope)
        }, '?');
      }

      let btn3D = null;
      if (opts.onToggle3D) {
        btn3D = mk('button', {
          style: btnSt,
          title: 'Open 3D Piano Settings',
          onclick: () => opts.onToggle3D()
        }, '🎹 3D');
      }

      // Interactive video seek scrubber row
      let scrubRow = null;
      let scrubbing = false;
      let scrubSl = null;
      let timeLbl = null;
      if (opts.showScrubber !== false) {
        scrubSl = mk('input', {
          type: 'range', min: '0', max: '100', step: '0.25', value: '0',
          style: { flex: '1', cursor: 'pointer', accentColor: '#00f2fe', height: '14px' },
          title: 'Scrub video position',
          onpointerdown: () => { scrubbing = true; },
          oninput: (e) => {
            if (timeLbl) timeLbl.textContent = `${fmtTime(e.target.value)} / ${fmtTime(ctrl.getDurationSec())}`;
          },
          onchange: (e) => {
            scrubbing = false;
            ctrl.seekTo(parseFloat(e.target.value) || 0);
          }
        });
        scrubSl.addEventListener('pointerup', () => { scrubbing = false; });
        timeLbl = mk('span', {
          style: { fontSize: '10px', color: '#94a3b8', minWidth: '72px', textAlign: 'right' }
        }, '0:00 / 0:00');
        scrubRow = mk('div', {
          style: { display: 'flex', alignItems: 'center', gap: '6px' }
        }, [scrubSl, timeLbl]);
      }

      const sync = () => {
        const v = ctrl.getVideoVolume();
        volSl.value = String(v);
        volLbl.textContent = `${v}%`;
        muteBtn.textContent = v === 0 ? '🔇' : v < 40 ? '🔈' : '🔊';
        playBtn.textContent = ctrl.isPlaying() ? '⏸' : '⏯';
        const rate = ctrl.getPlaybackRate() || 1;
        speedSel.value = String(rate);
        autoChk.checked = ctrl.getAutoplay();
        const tr = ctrl.getTranspose();
        trSl.value = String(tr);
        trLbl.textContent = (tr > 0 ? '+' : '') + tr;
        const sp = ctrl.isSplitActive();
        splitBtn.style.background = sp ? '#14532d' : '#1e293b';
        splitBtn.style.borderColor = sp ? '#4ade80' : '#334155';
        splitBtn.style.color = sp ? '#4ade80' : '#cbd5e1';
        if (midiBtn) {
          const on = Boolean(ctrl.isMidiEnabled?.());
          midiBtn.style.background = on ? '#0c4a6e' : '#1e293b';
          midiBtn.style.borderColor = on ? '#38bdf8' : '#334155';
          midiBtn.style.color = on ? '#7dd3fc' : '#cbd5e1';
        }
        if (keysBtn) {
          const kc = ctrl.isKeyCommandsEnabled();
          keysBtn.style.background = kc ? '#0c4a6e' : '#1e293b';
          keysBtn.style.borderColor = kc ? '#38bdf8' : '#334155';
          keysBtn.style.color = kc ? '#7dd3fc' : '#cbd5e1';
        }
      };

      const syncTime = () => {
        if (!scrubSl || !timeLbl) return;
        const ready = ctrl.isVideoReady();
        const dur = ready ? (ctrl.getDurationSec() || 0) : 0;
        const cur = ready ? (ctrl.getCurrentTimeSec() || 0) : 0;
        scrubSl.disabled = !ready || dur <= 0;
        if (dur > 0) scrubSl.max = String(dur);
        if (!scrubbing) {
          scrubSl.value = String(Math.min(dur || 100, cur));
          timeLbl.textContent = `${fmtTime(cur)} / ${fmtTime(dur)}`;
        }
        playBtn.textContent = ctrl.isPlaying() ? '⏸' : '⏯';
      };

      const unsub = ctrl.onChange(sync);
      const timer = scrubRow ? setInterval(syncTime, 300) : null;
      outer._cleanup = () => {
        unsub?.();
        if (timer) clearInterval(timer);
      };
      sync();
      syncTime();

      bar.append(
        playBtn, backBtn, fwdBtn, speedSel,
        muteBtn, volSl, volLbl,
        mk('label', { style: { display: 'flex', alignItems: 'center', gap: '3px', fontSize: '10px', cursor: 'pointer' } }, [autoChk, 'Auto']),
        mk('span', { style: { fontSize: '10px', color: '#94a3b8' } }, 'TR'), trSl, trLbl,
        splitBtn,
        ...(midiBtn ? [midiBtn] : []),
        ...(panelBtn ? [panelBtn] : []),
        ...(keysBtn ? [keysBtn, helpBtn] : []),
        ...(btn3D ? [btn3D] : [])
      );
      outer.append(bar, ...(scrubRow ? [scrubRow] : []));
      return outer;
    }

  static createTrackAndArpPanel(ctrl, opts = {}) {
      const mk = PianoPerformanceKit._mk;
      const isCompact = Boolean(opts.compact);
      const host = mk('div', {
        style: isCompact
          ? { display: 'flex', flexDirection: 'column', gap: '5px', width: '100%', fontFamily: 'monospace', fontSize: '11px', color: '#e2e8f0' }
          : {
              display: 'flex', flexDirection: 'column', gap: '6px',
              padding: '7px 8px', background: '#070c16', border: '1px solid #1e293b',
              borderRadius: '6px', fontFamily: 'monospace', fontSize: '11px', color: '#e2e8f0'
            }
      });

      const mkPrefsBar = () => {
        const keepChk = mk('input', {
          type: 'checkbox',
          checked: ctrl.getKeepUserPrefs ? Boolean(ctrl.getKeepUserPrefs()) : true,
          onchange: (e) => ctrl.setKeepUserPrefs?.(e.target.checked)
        });

        const toastEl = mk('span', {
          style: { fontSize: '10px', color: '#4ade80', marginLeft: '4px' }
        }, '');

        const flash = (msg) => {
          toastEl.textContent = msg;
          setTimeout(() => { if (toastEl.textContent === msg) toastEl.textContent = ''; }, 2000);
        };

        const btnSt = {
          padding: '2px 7px', borderRadius: '4px', cursor: 'pointer',
          fontSize: '10px', fontFamily: 'monospace', fontWeight: 'bold',
          background: '#1e293b', color: '#cbd5e1', border: '1px solid #334155'
        };

        const saveDefBtn = mk('button', {
          style: { ...btnSt, background: '#0f2537', color: '#7dd3fc', borderColor: '#38bdf866' },
          title: 'Save current instruments, volumes, treble/bass, split & arpeggiator settings as your personal defaults',
          onclick: () => {
            PianoPerformanceKit.saveCurrentAsDefaults(ctrl);
            flash('✓ Defaults saved');
          }
        }, '💾 Set Defaults');

        const resetDefBtn = mk('button', {
          style: { ...btnSt },
          title: 'Restore your saved defaults (Shift+Click for factory defaults)',
          onclick: async (e) => {
            await PianoPerformanceKit.resetToDefaults(ctrl, { factory: Boolean(e.shiftKey) });
            flash(e.shiftKey ? '↺ Factory defaults' : '↺ Restored defaults');
          }
        }, '↺ Defaults');

        return mk('div', {
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px',
            flexWrap: 'wrap', padding: '4px 6px', background: 'rgba(15, 23, 42, 0.72)',
            border: '1px solid #1e293b', borderRadius: '5px'
          }
        }, [
          mk('label', {
            style: { display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10px', color: '#bae6fd', cursor: 'pointer' },
            title: 'When checked, your remembered instrumentation, volumes, treble/bass, split & arpeggiator settings stay applied when each song starts'
          }, [keepChk, '🔒 Keep My Settings Across Songs']),
          mk('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, [
            toastEl, saveDefBtn, resetDefBtn
          ])
        ]);
      };

      const mkTrackBox = (trackId, glyph, label, accent) => {
        const t = ctrl.getTrack(trackId);
        const insts = ctrl.getInstrumentsList();
        const sel = mk('select', {
          style: { background: '#050912', color: accent, border: '1px solid #334155', borderRadius: '4px', padding: '2px 4px', fontSize: '10.5px', cursor: 'pointer', maxWidth: '108px' },
          onchange: (e) => ctrl.setTrackInstrument(trackId, e.target.value)
        }, insts.map(n => mk('option', { value: n, selected: n === t.instrument }, n)));

        const volVal = mk('span', { style: { fontSize: '10px', color: '#94a3b8', minWidth: '24px' } }, (t.volume ?? 5).toFixed(1));
        const volSl = mk('input', {
          type: 'range', min: '0', max: '10', step: '0.1', value: String(t.volume ?? 5),
          style: { width: '68px', accentColor: accent, cursor: 'pointer' },
          oninput: (e) => {
            const val = parseFloat(e.target.value);
            volVal.textContent = val.toFixed(1);
            ctrl.setTrackVolume(trackId, val, { fromSlider: true });
          }
        });

        const octLbl = mk('span', { style: { fontSize: '10px', color: '#cbd5e1', minWidth: '34px', textAlign: 'center' } }, `Oct:${(t.octaveShift || 0) > 0 ? '+' : ''}${t.octaveShift || 0}`);
        const btnSt = { width: '18px', height: '18px', background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '3px', cursor: 'pointer', fontSize: '11px', padding: '0' };
        const shiftOct = async (d) => {
          const next = await ctrl.setTrackOctave(trackId, (ctrl.getTrack(trackId).octaveShift || 0) + d);
          octLbl.textContent = `Oct:${next > 0 ? '+' : ''}${next}`;
        };

        return mk('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', padding: '4px 6px', background: '#0b1220', border: '1px solid #1e293b', borderRadius: '5px' } }, [
          mk('div', { style: { display: 'flex', alignItems: 'center', gap: '5px' } }, [
            mk('span', { style: { fontSize: '15px', color: accent, fontFamily: 'serif' } }, glyph),
            mk('span', { style: { fontSize: '10px', color: accent, fontWeight: 'bold' } }, label),
            sel
          ]),
          mk('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, [
            volSl, volVal,
            mk('button', { style: btnSt, onclick: () => shiftOct(-1) }, '-'),
            octLbl,
            mk('button', { style: btnSt, onclick: () => shiftOct(1) }, '+')
          ])
        ]);
      };

      const render = (_ctrlArg, meta = null) => {
        if (meta && meta.skipTrackRebuild) return;
        host.innerHTML = '';
        host.appendChild(mkPrefsBar());

        const splitActive = ctrl.isSplitActive();
        const arp = ctrl.getArpState();

        if (!splitActive) {
          const singleRow = mk('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } }, [
            mkTrackBox(0, '\u{1D11E}', 'Main', '#4ade80'),
            mk('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' } }, [
              mk('button', {
                style: { padding: '5px 10px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '11px' },
                onclick: () => ctrl.splitTracks('smart', ctrl.getSplitPitch())
              }, '\u{1D122}\u{1D11E} Split Chords & Melody'),
              mk('span', { style: { fontSize: '10px', color: '#64748b' } }, 'Separates bass chords (Track 2) for arpeggiation')
            ])
          ]);
          host.appendChild(singleRow);
          return;
        }

        const pitchOpts = [];
        for (let mc = 36; mc <= 84; mc++) {
          pitchOpts.push(mk('option', { value: String(mc), selected: mc === ctrl.getSplitPitch() }, `${PianoPerformanceKit.midiToName(mc)} (${mc})`));
        }
        const splitSel = mk('select', {
          title: 'Split point',
          style: { background: '#050912', color: '#38bdf8', border: '1px solid #334155', borderRadius: '4px', padding: '2px 5px', fontSize: '10.5px', cursor: 'pointer' },
          onchange: (e) => ctrl.splitTracks('smart', parseInt(e.target.value, 10))
        }, pitchOpts);

        const arpBtn = mk('button', {
          style: {
            padding: '3px 10px', borderRadius: '10px', cursor: 'pointer', fontWeight: 'bold', fontSize: '10.5px',
            border: `1px solid ${arp.enabled ? '#38bdf8' : '#334155'}`,
            background: arp.enabled ? 'rgba(56, 189, 248, 0.16)' : '#0f172a',
            color: arp.enabled ? '#38bdf8' : '#94a3b8'
          },
          onclick: () => ctrl.setArpState({ enabled: !arp.enabled })
        }, arp.enabled ? 'ARP: ON' : 'ARP: OFF');

        const swapBtn = mk('button', {
          style: { padding: '3px 7px', background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '4px', cursor: 'pointer', fontSize: '10px' },
          title: 'Swap Treble and Bass tracks',
          onclick: () => ctrl.swapTracks()
        }, '⇄ Swap');

        const mergeBtn = mk('button', {
          style: { padding: '3px 7px', background: '#450a0a', color: '#fecaca', border: '1px solid #7f1d1d', borderRadius: '4px', cursor: 'pointer', fontSize: '10px' },
          title: 'Merge tracks back to single instrument',
          onclick: () => ctrl.mergeTracks()
        }, 'Merge');

        host.appendChild(mk('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', justifyContent: 'space-between' } }, [
          mk('div', { style: { display: 'flex', alignItems: 'center', gap: '5px' } }, [
            mk('span', { style: { fontSize: '10px', color: '#94a3b8' } }, 'Split @'),
            splitSel,
            arpBtn
          ]),
          mk('div', { style: { display: 'flex', gap: '4px' } }, [swapBtn, mergeBtn])
        ]));

        host.appendChild(mk('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'space-between' } }, [
          mkTrackBox(1, '\u{1D122}', 'Bass/Chords', '#fbbf24'),
          mkTrackBox(0, '\u{1D11E}', 'Treble/Melody', '#4ade80')
        ]));

        if (arp.enabled) {
          const patSel = mk('select', {
            style: { background: '#050912', color: '#f8fafc', border: '1px solid #334155', borderRadius: '4px', padding: '2px 5px', fontSize: '11px', cursor: 'pointer' },
            onchange: (e) => ctrl.setArpState({ enabled: true, pattern: JSON.parse(e.target.value) })
          }, [
            ['[0,1,2]', '↑ Up (1-2-3)'],
            ['[2,1,0]', '↓ Down (3-2-1)'],
            ['[0,2,1]', '↕ Alt (1-3-2)'],
            ['[1,0,2]', '⇄ In-Out (2-1-3)']
          ].map(([v, l]) => mk('option', { value: v, selected: JSON.stringify(arp.pattern) === v }, l)));

          const mkMini = (lbl, val, min, max, step, unit, color, onChg) => {
            const disp = mk('span', { style: { color, fontSize: '10px', minWidth: '34px', textAlign: 'right' } }, `${val}${unit}`);
            const sl = mk('input', {
              type: 'range', min: String(min), max: String(max), step: String(step), value: String(val),
              style: { flex: '1', accentColor: color, cursor: 'pointer' },
              oninput: (e) => {
                const num = parseFloat(e.target.value);
                disp.textContent = `${step < 1 ? num.toFixed(2) : num}${unit}`;
                onChg(num);
              }
            });
            return mk('div', { style: { display: 'flex', alignItems: 'center', gap: '5px', flex: '1', minWidth: '130px' } }, [
              mk('span', { style: { fontSize: '10px', color: '#94a3b8' } }, lbl),
              sl, disp
            ]);
          };

          host.appendChild(mk('div', {
            style: { display: 'flex', flexWrap: 'wrap', gap: '6px 10px', alignItems: 'center', padding: '5px 7px', background: 'rgba(56, 189, 248, 0.06)', border: '1px solid rgba(56, 189, 248, 0.22)', borderRadius: '5px' }
          }, [
            patSel,
            mkMini('Spread', arp.spread, 0, 400, 10, 'ms', '#38bdf8', (v) => ctrl.setArpState({ enabled: true, spread: v }, { fromSlider: true })),
            mkMini('Anchor', arp.anchor, 0, 1, 0.1, '', '#c084fc', (v) => ctrl.setArpState({ enabled: true, anchor: v }, { fromSlider: true })),
            mkMini('Length', arp.lenFactor, 0.1, 1.5, 0.05, 'x', '#4ade80', (v) => ctrl.setArpState({ enabled: true, lenFactor: v }, { fromSlider: true }))
          ]));
        }
      };

      const unsub = ctrl.onChange(render);
      host._cleanup = unsub;
      render();
      return host;
    }
  static create3DPianoPanel(pianoAsset, env = null, opts = {}) {
          const mk = PianoPerformanceKit._mk;
          const panel = mk('div', {
            style: {
              display: 'flex', flexDirection: 'column', gap: '7px',
              padding: '8px', background: '#070c16', border: '1px solid #1e293b',
              borderRadius: '6px', fontFamily: 'monospace', fontSize: '11px', color: '#e2e8f0'
            }
          });

          if (!pianoAsset || !pianoAsset.fallingNotes) {
            panel.appendChild(mk('div', { style: { color: '#94a3b8' } }, '3D Piano Asset not attached in this view.'));
            return panel;
          }

          const ctrl = PianoPerformanceKit.fromPiano3D(pianoAsset);
          const styleButtons = {};
          const midiPanelButtons = {};
          const rainbowButtons = {};
          const rangeButtons = {};
          const fxButtons = {};
          const sliders = {};

          const mkSlider = (id, label, val, min, max, step, fmt, onIn) => {
            const disp = mk('span', { style: { color: '#38bdf8' } }, fmt(val));
            const sl = mk('input', {
              type: 'range', min: String(min), max: String(max), step: String(step), value: String(val),
              style: { width: '100%', cursor: 'pointer', accentColor: '#38bdf8' },
              oninput: (e) => {
                const n = Number(e.target.value);
                disp.textContent = fmt(n);
                onIn(n);
              }
            });
            sliders[id] = { sl, disp, fmt };
            return mk('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } }, [
              mk('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '10.5px' } }, [mk('span', {}, label), disp]),
              sl
            ]);
          };

          const styleBtn = (id, lbl) => {
            const b = mk('button', {
              style: {
                flex: '1', padding: '5px 4px', borderRadius: '4px', cursor: 'pointer',
                fontSize: '10px', fontFamily: 'monospace', fontWeight: 'bold',
                background: '#1e293b', color: '#fff', border: '1px solid #334155'
              },
              onclick: () => pianoAsset.setCaseStyle(id)
            }, lbl);
            styleButtons[id] = b;
            return b;
          };

          const midiPanelBtn = (id, lbl) => {
            const b = mk('button', {
              style: {
                flex: '1', padding: '4px 3px', borderRadius: '4px', cursor: 'pointer',
                fontSize: '9.5px', fontFamily: 'monospace', fontWeight: 'bold',
                background: '#1e293b', color: '#cbd5e1', border: '1px solid #334155'
              },
              onclick: () => pianoAsset.setMidiPanelStyle?.(id)
            }, lbl);
            midiPanelButtons[id] = b;
            return b;
          };

          const rainbowBtn = (mode, lbl) => {
            const b = mk('button', {
              style: {
                flex: '1', padding: '4px 4px', borderRadius: '4px', cursor: 'pointer',
                fontSize: '10px', fontFamily: 'monospace', fontWeight: 'bold',
                background: '#1e293b', color: '#cbd5e1', border: '1px solid #334155'
              },
              onclick: () => pianoAsset.setRainbowKeys(mode)
            }, lbl);
            rainbowButtons[mode] = b;
            return b;
          };

          const rangeBtn = (minM, maxM, lbl) => {
            const key = `${minM}-${maxM}`;
            const b = mk('button', {
              style: {
                flex: '1', padding: '4px', borderRadius: '4px', cursor: 'pointer',
                fontSize: '10.5px', fontFamily: 'monospace',
                background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155'
              },
              onclick: () => pianoAsset.setKeyRange(minM, maxM)
            }, lbl);
            rangeButtons[key] = b;
            return b;
          };

          const fxBtn = (id, lbl) => {
            const b = mk('button', {
              style: {
                flex: '1', padding: '4px 3px', borderRadius: '4px', cursor: 'pointer',
                fontSize: '10px', fontFamily: 'monospace', fontWeight: 'bold',
                background: '#1e293b', color: '#cbd5e1', border: '1px solid #334155'
              },
              onclick: () => pianoAsset.setFxMode?.(id)
            }, lbl);
            fxButtons[id] = b;
            return b;
          };

          const flowQuickBtn = (deg, lbl) => mk('button', {
            style: {
              flex: '1', padding: '4px', borderRadius: '4px', cursor: 'pointer',
              fontSize: '10.5px', fontFamily: 'monospace',
              background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155'
            },
            onclick: () => {
              pianoAsset.setFlowAngleDeg(deg, false);
              sync();
            }
          }, lbl);

          const notesChk = mk('input', {
            type: 'checkbox',
            checked: Boolean(pianoAsset.fallingNotes.enabled),
            onchange: (e) => { pianoAsset.fallingNotes.setEnabled(e.target.checked); ctrl._emit(); }
          });
          const standChk = mk('input', {
            type: 'checkbox',
            checked: Boolean(pianoAsset.showLegs),
            onchange: (e) => pianoAsset.setLegsVisible(e.target.checked)
          });

          const clearanceBadge = mk('span', {
            style: { fontSize: '10px', color: '#4ade80' }
          }, '');

          const sync = () => {
            Object.entries(styleButtons).forEach(([id, b]) => {
              const active = pianoAsset.caseStyle === id;
              b.style.background = active ? (id === 'steampunk' ? '#991b1b' : '#0284c7') : '#1e293b';
              b.style.borderColor = active ? (id === 'steampunk' ? '#f87171' : '#38bdf8') : '#334155';
            });
            const curMp = pianoAsset.midiPanelStyle || 'none';
            Object.entries(midiPanelButtons).forEach(([id, b]) => {
              const active = curMp === id;
              b.style.background = active ? '#78350f' : '#1e293b';
              b.style.borderColor = active ? '#fbbf24' : '#334155';
              b.style.color = active ? '#fef3c7' : '#cbd5e1';
            });
            const curRainbow = pianoAsset.rainbowKeys === true ? 'full' : (pianoAsset.rainbowKeys === false ? 'off' : (pianoAsset.rainbowKeys || 'pastel'));
            Object.entries(rainbowButtons).forEach(([m, b]) => {
              const active = curRainbow === m;
              b.style.background = active ? '#0c4a6e' : '#1e293b';
              b.style.borderColor = active ? '#38bdf8' : '#334155';
              b.style.color = active ? '#e0f2fe' : '#cbd5e1';
            });
            const curRange = `${pianoAsset.minMidi}-${pianoAsset.maxMidi}`;
            Object.entries(rangeButtons).forEach(([k, b]) => {
              const active = curRange === k;
              b.style.background = active ? '#0284c7' : '#1e293b';
              b.style.borderColor = active ? '#38bdf8' : '#334155';
              b.style.color = active ? '#fff' : '#cbd5e1';
            });
            const curFx = pianoAsset.effects?.mode || 'off';
            Object.entries(fxButtons).forEach(([id, b]) => {
              const active = curFx === id;
              b.style.background = active ? (id === 'off' ? '#475569' : '#7c3aed') : '#1e293b';
              b.style.borderColor = active ? (id === 'off' ? '#94a3b8' : '#c084fc') : '#334155';
              b.style.color = active ? '#ffffff' : '#cbd5e1';
            });

            notesChk.checked = Boolean(pianoAsset.fallingNotes?.enabled);
            standChk.checked = Boolean(pianoAsset.showLegs);

            const setSl = (id, val) => {
              const s = sliders[id];
              if (!s) return;
              s.sl.value = String(val);
              s.disp.textContent = s.fmt(val);
            };
            setSl('timeScale', pianoAsset.fallingNotes.getTimeScale());
            setSl('height', pianoAsset.fallingNotes.getHeightFeet());
            setSl('angle', Math.round(pianoAsset.fallingNotes.flowAngleDeg || 0));
            setSl('opacity', pianoAsset.fallingNotes.opacity);
            setSl('keyDepth', pianoAsset.dimensions.whiteKeyHeight);
            setSl('fxIntensity', pianoAsset.effects ? pianoAsset.effects.intensity : 1.0);

            const ang = Math.round(pianoAsset.fallingNotes.flowAngleDeg || 0);
            if (pianoAsset.caseStyle === 'upright') {
              clearanceBadge.textContent = 'Classic upright cabinet';
              clearanceBadge.style.color = '#94a3b8';
            } else if (ang > 10) {
              clearanceBadge.textContent = pianoAsset.caseStyle === 'steampunk'
                ? '✓ Riveted deck flattened for notes'
                : '✓ Auto rear-deck clearance active';
              clearanceBadge.style.color = '#4ade80';
            } else {
              clearanceBadge.textContent = 'Upright hologram';
              clearanceBadge.style.color = '#64748b';
            }
          };

          const unsub = ctrl.onChange(sync);
          panel._cleanup = unsub;

          panel.append(
            mk('div', { style: { fontWeight: 'bold', color: '#94a3b8', fontSize: '10px' } }, 'PIANO MODEL & CASE STYLE'),
            mk('div', { style: { display: 'flex', gap: '4px' } }, [
              styleBtn('wood', '🪵 Walnut'), styleBtn('flat', 'Flat'), styleBtn('dark', 'Dark'), styleBtn('none', 'Floating')
            ]),
            mk('div', { style: { display: 'flex', gap: '4px' } }, [
              styleBtn('steampunk', '⚙️ Steampunk Red Baron'), styleBtn('upright', '🎹 Classic Upright')
            ]),
            mk('div', { style: { fontWeight: 'bold', color: '#fbbf24', fontSize: '10px', marginTop: '2px' } }, '🎛️ SLANTED MIDI CONSOLE PANEL (WALNUT / HARDWARE)'),
            mk('div', { style: { display: 'flex', gap: '4px' } }, [
              midiPanelBtn('none', 'Off'),
              midiPanelBtn('walnut-clean', '🪵 Pure Walnut'),
              midiPanelBtn('walnut-labels', '🪵 + Labels'),
              midiPanelBtn('walnut-dark', '🪵 Smoked'),
              midiPanelBtn('classic', '🖤 Hardware')
            ]),
            mk('div', { style: { display: 'flex', gap: '4px' } }, [
              mk('button', {
                style: { flex: 1, padding: '4px', background: '#0c2238', color: '#7dd3fc', border: '1px solid #38bdf866', borderRadius: '4px', cursor: 'pointer', fontSize: '10px', fontWeight: 'bold' },
                onclick: () => pianoAsset.openPanelMidiLearnWizard?.(env || pianoAsset._env)
              }, '🪄 Panel MIDI Learn'),
              mk('button', {
                style: { flex: 1, padding: '4px', background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '4px', cursor: 'pointer', fontSize: '10px' },
                onclick: () => pianoAsset.openPanel2DOverlay?.(env || pianoAsset._env)
              }, '📐 2D Panel Overlay')
            ]),
            mk('div', { style: { display: 'flex', gap: '4px', alignItems: 'center' } }, [
              mk('span', { style: { fontSize: '10px', color: '#94a3b8', marginRight: '2px' } }, '🌈 Keys:'),
              rainbowBtn('pastel', 'Pastel'),
              rainbowBtn('full', 'Full'),
              rainbowBtn('off', 'Ivory')
            ]),
            mk('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } }, [
              mk('label', { style: { display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' } }, [notesChk, '✨ 3D Notes']),
              mk('label', { style: { display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' } }, [standChk, '🪑 Stand'])
            ]),
            mk('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, [
              mk('span', { style: { fontSize: '10px', color: '#94a3b8', marginRight: '2px' } }, 'Span:'),
              rangeBtn(48, 84, '37'), rangeBtn(36, 84, '49'), rangeBtn(36, 96, '61'), rangeBtn(21, 108, '88')
            ]),
            mkSlider('keyDepth', 'White Key Depth', pianoAsset.dimensions.whiteKeyHeight, 0.14, 1.05, 0.02, (v) => Number(v).toFixed(2), (v) => pianoAsset.setKeyDepth(v)),
            mk('div', { style: { fontWeight: 'bold', color: '#c084fc', fontSize: '10px', marginTop: '2px' } }, '⚡ KEY-STRIKE FX (PLASMA / NEON / SPARKLES)'),
            mk('div', { style: { display: 'flex', gap: '4px' } }, [
              fxBtn('off', 'Off'), fxBtn('neon', 'Neon'), fxBtn('plasma', 'Plasma'), fxBtn('sparkles', 'Sparkles'), fxBtn('all', '⚡ All')
            ]),
            mkSlider('fxIntensity', 'FX Intensity', pianoAsset.effects ? pianoAsset.effects.intensity : 1.0, 0.2, 2.0, 0.05, (v) => `${Math.round(Number(v) * 100)}%`, (v) => pianoAsset.setFxIntensity?.(v)),
            mk('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' } }, [
              mk('span', { style: { fontWeight: 'bold', color: '#94a3b8', fontSize: '10px' } }, '3D NOTE HIGHWAY'),
              clearanceBadge
            ]),
            mkSlider('angle', 'Flow Angle (0° Vert → 90° Flat)', pianoAsset.fallingNotes.flowAngleDeg, 0, 90, 1, (v) => `${Math.round(v)}°`, (v) => { pianoAsset.setFlowAngleDeg(v, false); sync(); }),
            mk('div', { style: { display: 'flex', gap: '4px' } }, [
              flowQuickBtn(0, '⬇ Vertical'),
              flowQuickBtn(48, '⬋ Angled'),
              flowQuickBtn(90, '➡ Horizontal')
            ]),
            mkSlider('timeScale', 'Note Speed & Length', pianoAsset.fallingNotes.getTimeScale(), 0.15, 2.5, 0.05, (v) => `${Number(v).toFixed(2)}x`, (v) => pianoAsset.fallingNotes.setTimeScale(v)),
            mkSlider('height', 'Hologram Height', pianoAsset.fallingNotes.getHeightFeet(), 1.5, 12.0, 0.25, (v) => `${Number(v).toFixed(1)} ft`, (v) => pianoAsset.setHologramHeightFeet(v)),
            mkSlider('opacity', 'Note Opacity', pianoAsset.fallingNotes.opacity, 0.2, 1.0, 0.02, (v) => `${Math.round(Number(v) * 100)}%`, (v) => pianoAsset.fallingNotes.setOpacity(v)),
            mk('div', { style: { display: 'flex', gap: '5px', marginTop: '2px' } }, [
              mk('button', { style: { flex: 1, padding: '6px', background: '#238636', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }, onclick: () => pianoAsset.playDemo() }, '🎹 Demo'),
              mk('button', { style: { flex: 1, padding: '6px', background: '#0e7490', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }, onclick: () => pianoAsset.toggleHologramProjector() }, '🔮 Rail'),
              opts.showGlbLab !== false ? mk('button', { style: { flex: 1, padding: '6px', background: '#7c3aed', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }, onclick: () => pianoAsset.openGlbLabDialog(env || pianoAsset._env) }, '🔬 GLB Lab') : null
            ])
          );

          sync();
          return panel;
        }
  static openToolbarDialog(ctrl, pianoAsset = null, opts = {}) {
    if (typeof UITools === 'undefined' || !UITools.makeDialog) return null;
    const mk = PianoPerformanceKit._mk;
    const pAsset = pianoAsset || ctrl.piano || null;

    let show3D = opts.show3D !== false && Boolean(pAsset && pAsset.fallingNotes);
    const panel3D = pAsset && pAsset.fallingNotes ? PianoPerformanceKit.create3DPianoPanel(pAsset, opts.env) : null;
    if (panel3D) panel3D.style.display = show3D ? 'flex' : 'none';

    const videoBar = PianoPerformanceKit.createVideoBar(ctrl, {
      onToggle3D: panel3D ? () => {
        show3D = !show3D;
        panel3D.style.display = show3D ? 'flex' : 'none';
      } : null
    });
    const trackArp = PianoPerformanceKit.createTrackAndArpPanel(ctrl);

    const wrap = mk('div', {
      style: { display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }
    }, [videoBar, trackArp, panel3D]);

    return UITools.makeDialog({
      title: opts.title || '🎛️ Performance Toolbar, Chords & 3D Piano',
      width: opts.width || '660px',
      contentElement: wrap,
      env: opts.env || null,
      onClose: () => {
        videoBar._cleanup?.();
        trackArp._cleanup?.();
        opts.onClose?.();
      }
    });
  }

  static DEFAULT_PLAYLISTS = [
      { id: 'pianoSongs', name: '🎹 Best of GlowTunes (Piano)', url: 'playlists/pianoSongs.txt' },
      { id: 'robsMixTape', name: "🎵 Rob's Mixtape", url: 'playlists/robsMixTape.txt' },
      { id: 'kidsPianoSongs', name: '🧸 Kids Piano Songs', url: 'playlists/kidsPianoSongs.txt' },
      { id: 'allPianorolls', name: '🎼 All Pianorolls Catalog', url: 'pianorolls/index.json' }
    ];

  static _resolveAssetUrl(relPath) {
      const clean = String(relPath || '').replace(/^\/+/, '');
      if (/^https?:\/\//i.test(clean) || clean.startsWith('blob:') || clean.startsWith('data:')) return clean;
      if (typeof ThreeJSLoader !== 'undefined' && typeof ThreeJSLoader.resolveAppUrl === 'function') {
        return ThreeJSLoader.resolveAppUrl(clean);
      }
      const host = (typeof window !== 'undefined' && window.location && window.location.hostname) || '';
      if (host.endsWith('.github.io')) {
        return `https://${host.split('.')[0]}.github.io/${clean}`;
      }
      return '/' + clean;
    }

  static parsePlaylistText(text) {
      const raw = String(text || '').trim();
      if (!raw) return [];

      // Try JSON first (array, { playlist: [...] }, or pianorolls/index.json map { id: title })
      if (raw.startsWith('{') || raw.startsWith('[')) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return parsed.filter(i => i && i.id).map(i => ({
              id: String(i.id),
              title: String(i.title || i.id),
              hasPianoRoll: i.hasPianoRoll !== undefined ? Boolean(i.hasPianoRoll) : true,
              songSettings: i.songSettings || undefined,
              startTime: i.startTime,
              endTime: i.endTime
            }));
          }
          if (parsed && Array.isArray(parsed.playlist)) {
            return parsed.playlist.filter(i => i && i.id).map(i => ({
              id: String(i.id),
              title: String(i.title || i.id),
              hasPianoRoll: Boolean(i.hasPianoRoll),
              songSettings: i.songSettings || undefined,
              startTime: i.startTime,
              endTime: i.endTime
            }));
          }
          if (parsed && typeof parsed === 'object') {
            return Object.entries(parsed).map(([id, title]) => ({
              id: String(id),
              title: String(title || id),
              hasPianoRoll: true
            }));
          }
        } catch (e) {}
      }

      const items = [];
      const lines = raw.split(/\r?\n/);
      for (const rawLine of lines) {
        if (typeof globalThis.PlaylistFormat !== 'undefined' && typeof globalThis.PlaylistFormat.parseLine === 'function') {
          const pfItem = globalThis.PlaylistFormat.parseLine(rawLine);
          if (pfItem) items.push(pfItem);
          continue;
        }
        let line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        let extraStr = '';
        let hasPipe = false;
        const pipeIdx = line.indexOf('|');
        if (pipeIdx !== -1) {
          extraStr = line.substring(pipeIdx + 1).trim();
          line = line.substring(0, pipeIdx).trim();
          hasPipe = true;
        }
        const spaceIdx = line.indexOf(' ');
        const id = spaceIdx === -1 ? line : line.substring(0, spaceIdx).trim();
        const rawTitle = spaceIdx === -1 ? line : line.substring(spaceIdx + 1).trim();
        if (!id || !(id.length === 11 || id.includes('.') || id.includes('/'))) continue;

        const title = (rawTitle || id)
          .replace(/\s*[\(\[]\s*(?:official\s+)?(?:music\s+|lyric\s+|lyrics\s+)?(?:video|visualizer|visualiser|audio|m\/v|mv|hd|4k|live\s+video)\s*[\)\]]\s*$/i, '')
          .trim();

        const item = { id, title: title || id, hasPianoRoll: false };
        if (!hasPipe) {
          items.push(item);
          continue;
        }
        if (extraStr.startsWith('{')) {
          try {
            const j = JSON.parse(extraStr);
            if (j.hasPianoRoll) item.hasPianoRoll = true;
            if (j.songSettings) item.songSettings = j.songSettings;
            if (j.startTime !== undefined) item.startTime = j.startTime;
            if (j.endTime !== undefined) item.endTime = j.endTime;
            items.push(item);
            continue;
          } catch (e) {}
        }

        item.hasPianoRoll = true;
        if (extraStr) {
          const s = {};
          const tracks = [null, null];
          let singleTrack = null;
          let hasAnyTrack = false;
          const patMap = { U: [0, 1, 2], D: [2, 1, 0], A: [0, 2, 1], B: [1, 0, 2] };
          const splitMap = { s: 'smart', p: 'pitch', c: 'chord' };
          const decodeTr = (str) => {
            const p = str.split(':');
            return {
              instrument: p[0] || 'Celesta',
              volume: p[1] !== undefined && !isNaN(parseFloat(p[1])) ? parseFloat(p[1]) : 3.8,
              octaveShift: p[2] !== undefined && !isNaN(parseInt(p[2], 10)) ? parseInt(p[2], 10) : 0
            };
          };
          for (const pair of extraStr.split(',').map(x => x.trim()).filter(Boolean)) {
            const eq = pair.indexOf('=');
            if (eq === -1) {
              if (pair.toLowerCase() === 'ds') {
                s.splitMethod = 'smart'; s.splitPitch = 60; s.arpEnabled = true;
                s.arpSpread = 30; s.arpAnchor = 0.8; s.arpLen = 1.0; s.arpPattern = [0, 1, 2];
                s.tracks = [{ instrument: 'Piano', volume: 8.0, octaveShift: 0 }, { instrument: 'Vibes', volume: 4.0, octaveShift: 0 }];
                hasAnyTrack = true;
              }
              continue;
            }
            const k = pair.slice(0, eq).trim();
            const v = pair.slice(eq + 1).trim();
            if (k === 't') s.transpose = parseInt(v, 10);
            else if (k === 's') s.splitMethod = splitMap[v] || 'smart';
            else if (k === 'sp') s.splitPitch = parseInt(v, 10);
            else if (k === 'ds') {
              s.splitMethod = 'smart'; s.splitPitch = parseInt(v, 10) || 60; s.arpEnabled = true;
              s.arpSpread = 30; s.arpAnchor = 0.8; s.arpLen = 1.0; s.arpPattern = [0, 1, 2];
              s.tracks = [{ instrument: 'Piano', volume: 8.0, octaveShift: 0 }, { instrument: 'Vibes', volume: 4.0, octaveShift: 0 }];
              hasAnyTrack = true;
            } else if (k === 'a') {
              s.arpEnabled = true;
              const segs = v.split('/');
              s.arpSpread = parseFloat(segs[0]);
              s.arpAnchor = segs[1] !== undefined ? parseFloat(segs[1]) : 0.8;
              s.arpLen = segs[2] !== undefined ? parseFloat(segs[2]) : 1.0;
              s.arpPattern = patMap[segs[3] || 'U'] || [0, 1, 2];
            } else if (k === 'i') { singleTrack = decodeTr(v); hasAnyTrack = true; }
            else if (k === 'i1') { tracks[0] = decodeTr(v); hasAnyTrack = true; }
            else if (k === 'i2') { tracks[1] = decodeTr(v); hasAnyTrack = true; }
            else if (k === 'st') item.startTime = parseFloat(v);
            else if (k === 'et') item.endTime = parseFloat(v);
          }
          if (singleTrack) s.tracks = [singleTrack];
          else if (hasAnyTrack) {
            if (!tracks[0]) tracks[0] = decodeTr('Celesta');
            if (!tracks[1]) tracks[1] = decodeTr('Celesta');
            s.tracks = tracks;
          }
          if (Object.keys(s).length > 0) item.songSettings = s;
        }
        items.push(item);
      }
      return items;
    }

  static async fetchPlaylist(urlOrId, opts = {}) {
      PianoPerformanceKit._playlistCache = PianoPerformanceKit._playlistCache || new Map();
      const preset = PianoPerformanceKit.DEFAULT_PLAYLISTS.find(p => p.id === urlOrId || p.url === urlOrId);
      const relOrUrl = preset ? preset.url : String(urlOrId || 'playlists/pianoSongs.txt');
      const resolved = PianoPerformanceKit._resolveAssetUrl(relOrUrl);
      if (!opts.force && PianoPerformanceKit._playlistCache.has(resolved)) {
        return PianoPerformanceKit._playlistCache.get(resolved);
      }
      const res = await fetch(resolved);
      if (!res.ok) throw new Error(`HTTP ${res.status} loading playlist ${relOrUrl}`);
      const text = await res.text();
      const items = PianoPerformanceKit.parsePlaylistText(text);
      PianoPerformanceKit._playlistCache.set(resolved, items);
      return items;
    }

  static async applySongSettings(ctrl, item, opts = {}) {
      if (!ctrl) return;
      const s = item?.songSettings || {};
      const veq = opts.veq || ctrl.getVeq?.();
      const prefs = PianoPerformanceKit.loadUserPrefs();
      const keepMine = ctrl.getKeepUserPrefs ? Boolean(ctrl.getKeepUserPrefs()) : (prefs.keepUserPrefs !== false);

      // Apply song's key transpose (keeps falling notes aligned with the video recording's key)
      const tr = s.transpose !== undefined ? parseInt(s.transpose, 10) : 0;
      if (!isNaN(tr) && typeof ctrl.setTranspose === 'function') {
        ctrl.setTranspose(tr);
      }

      const hasNotes = Boolean(veq && Array.isArray(veq.timedEvents) && veq.timedEvents.some(e => e.type === 'note'));

      if (keepMine) {
        // Honor the user's remembered sound, volume, treble, bass, split & arpeggiator preferences across songs
        ctrl.setAutoplay?.(prefs.autoplay !== false);
        if (prefs.videoVolume !== undefined) ctrl.setVideoVolume?.(prefs.videoVolume);
        if (prefs.playbackRate !== undefined) ctrl.setPlaybackRate?.(prefs.playbackRate);

        const savedSplitEnabled = prefs.splitEnabled;
        const savedSplitMethod = prefs.splitMethod || 'smart';
        const savedSplitPitch = Number(prefs.splitPitch) || 60;
        const savedArpEnabled = Boolean(prefs.arpEnabled);

        if (hasNotes) {
          if (savedSplitEnabled === true || savedArpEnabled) {
            await ctrl.splitTracks?.(savedSplitMethod, savedSplitPitch, { skipSave: true, silent: true });
            ctrl.setArpState?.({
              enabled: savedArpEnabled,
              spread: prefs.arpSpread !== undefined ? prefs.arpSpread : 89,
              anchor: prefs.arpAnchor !== undefined ? prefs.arpAnchor : 0.8,
              lenFactor: prefs.arpLenFactor !== undefined ? prefs.arpLenFactor : 1.0,
              pattern: Array.isArray(prefs.arpPattern) ? [...prefs.arpPattern] : [0, 1, 2]
            }, { skipSave: true, silent: true });
          } else if (savedSplitEnabled === false) {
            ctrl.mergeTracks?.({ skipSave: true, silent: true });
          } else if (typeof globalThis.SmartArpController !== 'undefined') {
            const autoRes = globalThis.SmartArpController.detectOptimalSplitAndChords(veq);
            if (autoRes) {
              await ctrl.splitTracks?.('smart', autoRes.splitPitch, { skipSave: true, silent: true });
              ctrl.setArpState?.({
                enabled: savedArpEnabled,
                spread: prefs.arpSpread !== undefined ? prefs.arpSpread : 89,
                anchor: prefs.arpAnchor !== undefined ? prefs.arpAnchor : 0.8,
                lenFactor: prefs.arpLenFactor !== undefined ? prefs.arpLenFactor : 1.0,
                pattern: Array.isArray(prefs.arpPattern) ? [...prefs.arpPattern] : [0, 1, 2]
              }, { skipSave: true, silent: true });
            }
          }
        }

        if (Array.isArray(prefs.tracks)) {
          for (let i = 0; i < prefs.tracks.length; i++) {
            const t = prefs.tracks[i];
            if (!t) continue;
            if (t.instrument) await ctrl.setTrackInstrument?.(i, t.instrument, { skipSave: true, silent: true });
            if (t.volume !== undefined) await ctrl.setTrackVolume?.(i, t.volume, { skipSave: true, silent: true });
            if (t.octaveShift !== undefined) await ctrl.setTrackOctave?.(i, t.octaveShift, { skipSave: true, silent: true });
          }
        }
        ctrl._emit?.();
        return;
      }

      // Song-preset mode (when "Keep Mine" is explicitly turned OFF)
      const prevArp = PianoPerformanceKit.getArpState();
      if (hasNotes) {
        if (s.splitMethod) {
          const sp = s.splitPitch !== undefined ? s.splitPitch : 60;
          await ctrl.splitTracks?.(s.splitMethod, sp, { skipSave: true, silent: true });
          ctrl.setArpState?.({
            enabled: s.arpEnabled !== undefined ? Boolean(s.arpEnabled) : true,
            spread: s.arpSpread !== undefined ? s.arpSpread : (prevArp.spread || 89),
            anchor: s.arpAnchor !== undefined ? s.arpAnchor : prevArp.anchor,
            lenFactor: s.arpLen !== undefined ? s.arpLen : prevArp.lenFactor,
            pattern: Array.isArray(s.arpPattern) ? s.arpPattern : prevArp.pattern
          }, { skipSave: true, silent: true });
        } else if (typeof globalThis.SmartArpController !== 'undefined') {
          const autoRes = globalThis.SmartArpController.detectOptimalSplitAndChords(veq);
          const defs = globalThis.SmartArpController.smartArpDefaults || {};
          if (autoRes) {
            await ctrl.splitTracks?.('smart', autoRes.splitPitch, { skipSave: true, silent: true });
            ctrl.setArpState?.({
              enabled: s.arpEnabled !== undefined ? Boolean(s.arpEnabled) : true,
              spread: defs.arpSpread ?? 89,
              anchor: defs.arpAnchor ?? 0.8,
              lenFactor: defs.arpLenFactor ?? 1.0,
              pattern: defs.arpPattern || [0, 1, 2]
            }, { skipSave: true, silent: true });
          } else {
            ctrl.setArpState?.({ enabled: false }, { skipSave: true, silent: true });
          }
        }
      }

      if (Array.isArray(s.tracks) && s.tracks.length > 0) {
        for (let i = 0; i < s.tracks.length; i++) {
          const t = s.tracks[i];
          if (!t) continue;
          if (t.instrument) await ctrl.setTrackInstrument?.(i, t.instrument, { skipSave: true, silent: true });
          if (t.volume !== undefined) await ctrl.setTrackVolume?.(i, t.volume, { skipSave: true, silent: true });
          if (t.octaveShift !== undefined) await ctrl.setTrackOctave?.(i, t.octaveShift, { skipSave: true, silent: true });
        }
      }
      ctrl._emit?.();
    }
  static createPlaylistBrowser(ctrl, opts = {}) {
      const mk = PianoPerformanceKit._mk;
      const onPlay = opts.onPlayItem || ((item) => ctrl?.loadSongItem?.(item));

      const wrap = mk('div', {
        style: {
          display: 'flex', flexDirection: 'column', gap: '6px',
          fontFamily: 'monospace', fontSize: '11px', color: '#e2e8f0'
        }
      });

      let allItems = [];
      let currentPlaylistUrl = opts.initialPlaylist || PianoPerformanceKit.DEFAULT_PLAYLISTS[0].url;

      const plSelect = mk('select', {
        style: {
          flex: '1', background: '#070a13', color: '#38bdf8', border: '1px solid #334155',
          borderRadius: '4px', padding: '4px 6px', fontFamily: 'monospace', fontSize: '11px', cursor: 'pointer'
        }
      }, PianoPerformanceKit.DEFAULT_PLAYLISTS.map(p => mk('option', { value: p.url, selected: p.url === currentPlaylistUrl }, p.name)));

      const customUrlInput = mk('input', {
        type: 'text',
        placeholder: 'Custom playlist .txt/.json URL or YouTube ID…',
        style: {
          flex: '1', background: '#050912', color: '#e2e8f0', border: '1px solid #334155',
          borderRadius: '4px', padding: '4px 6px', fontFamily: 'monospace', fontSize: '11px'
        }
      });

      const fileInp = mk('input', { type: 'file', accept: '.txt,.json', style: { display: 'none' } });
      const searchInput = mk('input', {
        type: 'text',
        placeholder: '🔍 Search songs by title or ID…',
        style: {
          flex: '1', background: '#050912', color: '#e2e8f0', border: '1px solid #334155',
          borderRadius: '4px', padding: '4px 6px', fontFamily: 'monospace', fontSize: '11px'
        }
      });

      const rollOnlyChk = mk('input', { type: 'checkbox', checked: false });
      const countEl = mk('span', { style: { fontSize: '10px', color: '#94a3b8' } }, 'Loading…');
      const listEl = mk('div', {
        style: {
          display: 'flex', flexDirection: 'column', gap: '3px',
          maxHeight: opts.maxHeight || '230px', overflowY: 'auto',
          padding: '4px', background: '#050912', border: '1px solid #1e293b', borderRadius: '6px'
        }
      });

      const renderList = () => {
        listEl.innerHTML = '';
        const q = (searchInput.value || '').trim().toLowerCase();
        const onlyRoll = Boolean(rollOnlyChk.checked);
        const curId = ctrl?.getCurrentSongItem?.()?.id || '';

        const filtered = allItems.filter(it => {
          if (onlyRoll && !it.hasPianoRoll) return false;
          if (!q) return true;
          return (it.title || '').toLowerCase().includes(q) || (it.id || '').toLowerCase().includes(q);
        });

        countEl.textContent = `${filtered.length}/${allItems.length} songs`;

        if (!filtered.length) {
          listEl.appendChild(mk('div', { style: { padding: '12px', textAlign: 'center', color: '#64748b' } },
            allItems.length ? 'No songs match your filter.' : 'No playlist loaded.'
          ));
          return;
        }

        const maxRender = Math.min(filtered.length, 250);
        for (let i = 0; i < maxRender; i++) {
          const it = filtered[i];
          const isActive = curId && curId === it.id;
          const row = mk('div', {
            style: {
              display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 7px',
              borderRadius: '4px', cursor: 'pointer',
              border: isActive ? '1px solid #38bdf8' : '1px solid #1e293b',
              background: isActive ? '#0f2537' : '#0b1220'
            },
            onclick: () => onPlay?.(it)
          }, [
            mk('span', { style: { color: it.hasPianoRoll ? '#4ade80' : '#64748b', flexShrink: '0' }, title: it.hasPianoRoll ? 'Has pianoroll' : 'Video only' }, it.hasPianoRoll ? '🎹' : '🎬'),
            mk('span', { style: { flex: '1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: isActive ? '#7dd3fc' : '#e2e8f0' }, title: `${it.title} (${it.id})` }, it.title || it.id),
            mk('span', { style: { fontSize: '9.5px', color: '#64748b', flexShrink: '0' } }, it.id),
            mk('span', { style: { color: '#38bdf8', fontWeight: 'bold', flexShrink: '0' } }, '▶')
          ]);
          listEl.appendChild(row);
        }
        if (filtered.length > maxRender) {
          listEl.appendChild(mk('div', { style: { padding: '6px', textAlign: 'center', color: '#94a3b8', fontSize: '10px' } },
            `Showing first ${maxRender} of ${filtered.length} matches — type in search box to narrow down.`
          ));
        }
      };

      const loadPlaylist = async (urlOrId) => {
        countEl.textContent = '⏳ Loading…';
        try {
          allItems = await PianoPerformanceKit.fetchPlaylist(urlOrId);
          renderList();
        } catch (e) {
          allItems = [];
          countEl.textContent = `Err: ${e.message}`;
          renderList();
        }
      };

      plSelect.onchange = () => loadPlaylist(plSelect.value);
      searchInput.oninput = renderList;
      rollOnlyChk.onchange = renderList;

      const loadCustomBtn = mk('button', {
        style: { padding: '4px 8px', background: '#0284c7', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '10.5px' },
        onclick: async () => {
          const val = customUrlInput.value.trim();
          if (!val) return;
          if (/\.txt($|\?)|\.json($|\?)|playlists\//i.test(val)) {
            await loadPlaylist(val);
          } else {
            onPlay?.({ id: val, title: val, hasPianoRoll: true });
          }
        }
      }, 'Load');

      const fileBtn = mk('button', {
        style: { padding: '4px 8px', background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', borderRadius: '4px', cursor: 'pointer', fontSize: '10.5px' },
        title: 'Load local playlist .txt / .json file',
        onclick: () => fileInp.click()
      }, '📂 File');

      fileInp.onchange = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const txt = await f.text();
        allItems = PianoPerformanceKit.parsePlaylistText(txt);
        renderList();
        e.target.value = '';
      };

      customUrlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') loadCustomBtn.click();
      });

      const unsub = ctrl?.onChange ? ctrl.onChange(renderList) : null;
      wrap._cleanup = () => unsub?.();

      wrap.append(
        fileInp,
        mk('div', { style: { display: 'flex', gap: '5px', alignItems: 'center' } }, [plSelect, fileBtn]),
        mk('div', { style: { display: 'flex', gap: '5px', alignItems: 'center' } }, [customUrlInput, loadCustomBtn]),
        mk('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, [
          searchInput,
          mk('label', { style: { display: 'flex', alignItems: 'center', gap: '3px', fontSize: '10px', cursor: 'pointer', flexShrink: '0' } }, [rollOnlyChk, '🎹 Only']),
          countEl
        ]),
        listEl
      );

      loadPlaylist(currentPlaylistUrl);
      return wrap;
    }

  static createStudioPanel(ctrl, pianoAsset = null, opts = {}) {
      const mk = PianoPerformanceKit._mk;
      const pAsset = pianoAsset || ctrl?.piano || null;
      const bridge = pAsset?._glowBridge || null;
      const normTab = (t) => {
        if (t === 'play' || t === 'video') return 'playlists';
        if (t === 'sound' || t === 'arp') return 'perf';
        if (t === '3d') return 'piano3d';
        return t || 'playlists';
      };
      let currentTab = normTab(opts.initialTab);

      const tabBtns = {};
      const tabPanels = {};
      const cleanups = [];

      const wrap = mk('div', {
        style: { display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', fontFamily: 'monospace', fontSize: '11px', color: '#e2e8f0' }
      });

      const switchTab = (id) => {
        currentTab = normTab(id);
        Object.entries(tabPanels).forEach(([k, el]) => {
          el.style.display = k === currentTab ? 'flex' : 'none';
        });
        Object.entries(tabBtns).forEach(([k, b]) => {
          const on = k === currentTab;
          b.style.background = on ? '#0284c7' : '#0f172a';
          b.style.color = on ? '#fff' : '#94a3b8';
          b.style.borderColor = on ? '#38bdf8' : '#1e293b';
        });
        setTimeout(() => bridge?.syncVideoHost?.(), 20);
      };

      const mkTab = (id, label) => {
        const b = mk('button', {
          style: {
            flex: '1', padding: '6px 4px', borderRadius: '5px', border: '1px solid #1e293b',
            cursor: 'pointer', fontWeight: 'bold', fontFamily: 'monospace', fontSize: '11px'
          },
          onclick: () => switchTab(id)
        }, label);
        tabBtns[id] = b;
        return b;
      };

      // 1) Shared compact Transport Bar with scrubber & GlowTunes keyboard shortcut toggle
      const videoBar = PianoPerformanceKit.createVideoBar(ctrl, {
        showKeyCommands: opts.showKeyCommands !== false,
        showScrubber: opts.showScrubber !== false,
        onToggle3D: pAsset?.fallingNotes ? () => switchTab('piano3d') : null
      });
      cleanups.push(() => videoBar._cleanup?.());

      // 2) Optional pinned YouTube + 3-mode Stage/Monitor dock (when attached to Piano3D GlowTunesBridge)
      let videoDeck = null;
      let syncDisplayModeUI = null;
      if (bridge) {
        const urlInput = mk('input', {
          type: 'text',
          value: bridge.currentVideoId || (globalThis.GlowTunesBridge?.PRESET_SONGS?.[0]?.id || ''),
          placeholder: 'YouTube ID or URL…',
          style: {
            flex: '1', background: '#070a13', color: '#38bdf8', border: '1px solid #334155',
            borderRadius: '4px', padding: '4px 7px', fontFamily: 'monospace', fontSize: '11px'
          }
        });
        const playUrlBtn = mk('button', {
          style: {
            padding: '4px 10px', background: '#16a34a', color: '#fff', border: 'none',
            borderRadius: '4px', fontWeight: 'bold', fontFamily: 'monospace', fontSize: '11px', cursor: 'pointer'
          },
          onclick: () => bridge.loadSong(urlInput.value)
        }, '▶ Play');
        urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') bridge.loadSong(urlInput.value); });

        const modeBtns = {};
        const mkMode = (id, lbl, disabled = false) => {
          const b = mk('button', {
            style: {
              flex: '1', padding: '4px 5px', fontSize: '10.5px', fontFamily: 'monospace', fontWeight: 'bold',
              background: '#1e293b', color: disabled ? '#64748b' : '#e2e8f0',
              border: '1px solid #334155', borderRadius: '4px',
              cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? '0.5' : '1'
            },
            title: disabled ? 'Available when a 3D Studio Monitor is in the scene' : lbl,
            onclick: () => {
              if (disabled) return;
              if (!bridge.videoPlayer) bridge.loadSong(urlInput.value);
              bridge.setDisplayMode(id);
            }
          }, lbl);
          modeBtns[id] = b;
          return b;
        };

        let videoCollapsed = Boolean(opts.videoCollapsed || bridge.displayMode !== 'window');
        const videoSlot = mk('div', {
          style: {
            width: '100%', aspectRatio: '16 / 9', minHeight: '160px', maxHeight: '220px',
            background: '#05070c', border: '1px solid #1e293b', borderRadius: '6px',
            display: videoCollapsed ? 'none' : 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#64748b', fontSize: '11px', textAlign: 'center', padding: '10px'
          }
        }, 'Pick a song below or click ▶ Play to launch YouTube + 3D Notes');

        const toggleVidBtn = mk('button', {
          style: {
            padding: '4px 7px', background: '#1e293b', color: '#cbd5e1',
            border: '1px solid #334155', borderRadius: '4px', cursor: 'pointer', fontSize: '10.5px'
          },
          title: 'Show / Hide docked YouTube viewport',
          onclick: () => {
            if (bridge.displayMode !== 'window') {
              bridge.setDisplayMode('window');
              return;
            }
            videoCollapsed = !videoCollapsed;
            videoSlot.style.display = videoCollapsed ? 'none' : 'flex';
            toggleVidBtn.textContent = videoCollapsed ? '📺 Show' : '📺 Hide';
            setTimeout(() => bridge.syncVideoHost(), 20);
          }
        }, videoCollapsed ? '📺 Show' : '📺 Hide');

        const stageClickBtn = mk('button', {
          style: {
            padding: '4px 8px', background: '#0369a1', color: '#ffffff',
            border: '1px solid #38bdf8', borderRadius: '4px', cursor: 'pointer',
            fontSize: '10.5px', fontWeight: 'bold', display: bridge.displayMode === 'stage' ? 'inline-block' : 'none'
          },
          title: 'Flip where mouse clicks go in Stage Mode: 3D Scene vs YouTube Video',
          onclick: () => bridge.toggleStageInteractive()
        }, bridge.stageInteractive ? '🖱️ Clicks: YT' : '🖱️ Clicks: 3D');

        const statusEl = mk('div', { style: { fontSize: '10.5px', color: '#94a3b8' } },
          'Pick a song — switch seamlessly between 🪟 Window, 🖥️ 3D Monitor, and 🌌 Stage Mode!'
        );

        bridge.videoSlot = videoSlot;
        bridge.statusEl = statusEl;
        bridge._modeBtns = modeBtns;

        syncDisplayModeUI = (mode) => {
          const m = mode || bridge.displayMode || 'window';
          if (m !== 'window') {
            videoCollapsed = true;
            videoSlot.style.display = 'none';
            toggleVidBtn.textContent = m === 'stage' ? '📺 On Stage (Dock)' : '📺 On TV (Dock)';
          } else {
            videoCollapsed = Boolean(opts.videoCollapsed);
            videoSlot.style.display = videoCollapsed ? 'none' : 'flex';
            toggleVidBtn.textContent = videoCollapsed ? '📺 Show' : '📺 Hide';
          }
          stageClickBtn.style.display = m === 'stage' ? 'inline-block' : 'none';
          stageClickBtn.textContent = bridge.stageInteractive ? '🖱️ Clicks: YT' : '🖱️ Clicks: 3D';
          stageClickBtn.style.background = bridge.stageInteractive ? '#b45309' : '#0369a1';
          stageClickBtn.style.borderColor = bridge.stageInteractive ? '#fbbf24' : '#38bdf8';
        };

        const syncModeUI = () => {
          if (bridge.currentVideoId) urlInput.value = bridge.currentVideoId;
          syncDisplayModeUI(bridge.displayMode);
          bridge._updateModeButtonHighlights?.();
        };
        cleanups.push(ctrl.onChange(syncModeUI));
        syncModeUI();

        videoDeck = mk('div', {
          style: {
            display: 'flex', flexDirection: 'column', gap: '6px',
            padding: '7px', background: '#070c16', border: '1px solid #1e293b', borderRadius: '6px'
          }
        }, [
          mk('div', { style: { display: 'flex', gap: '5px', alignItems: 'center' } }, [urlInput, playUrlBtn, stageClickBtn, toggleVidBtn]),
          mk('div', { style: { display: 'flex', gap: '4px' } }, [
            mkMode('window', '🪟 Window'),
            mkMode('monitor', '🖥️ 3D Monitor', !bridge.has3DMonitor()),
            mkMode('stage', '🌌 Stage Mode')
          ]),
          videoSlot,
          statusEl
        ]);
      }

      // 3) Tabbed modular panels
      const playlistsPanel = mk('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } });
      const browser = PianoPerformanceKit.createPlaylistBrowser(ctrl, {
        maxHeight: '205px',
        onPlayItem: opts.onPlayItem || (async (item) => {
          await ctrl.loadSongItem?.(item);
        })
      });
      cleanups.push(() => browser._cleanup?.());
      playlistsPanel.appendChild(browser);

      const perfPanel = mk('div', { style: { display: 'none', flexDirection: 'column', gap: '6px' } });
      const trackArp = PianoPerformanceKit.createTrackAndArpPanel(ctrl);
      cleanups.push(() => trackArp._cleanup?.());
      perfPanel.appendChild(trackArp);

      const p3dPanel = mk('div', { style: { display: 'none', flexDirection: 'column', gap: '6px' } });
      if (pAsset?.fallingNotes) {
        const p3d = PianoPerformanceKit.create3DPianoPanel(pAsset, opts.env || pAsset._env);
        cleanups.push(() => p3d._cleanup?.());
        p3dPanel.appendChild(p3d);
      } else {
        p3dPanel.appendChild(mk('div', { style: { color: '#94a3b8', padding: '8px' } }, '3D Piano controls available when Piano3D is mounted.'));
      }

      tabPanels.playlists = playlistsPanel;
      tabPanels.perf = perfPanel;
      tabPanels.piano3d = p3dPanel;

      const tabs = mk('div', { style: { display: 'flex', gap: '4px' } }, [
        mkTab('playlists', '🎵 Songs & Playlists'),
        mkTab('perf', '🎛️ Sound, Chords & Arp'),
        ...(pAsset?.fallingNotes ? [mkTab('piano3d', '🎹 3D Piano')] : [])
      ]);

      wrap.append(videoBar, ...(videoDeck ? [videoDeck] : []), tabs, playlistsPanel, perfPanel, p3dPanel);
      switchTab(currentTab);

      wrap._switchTab = switchTab;
      wrap._syncDisplayModeUI = syncDisplayModeUI;
      wrap._cleanup = () => cleanups.forEach(fn => { try { fn(); } catch (e) {} });
      return wrap;
    }

  static openStudioDialog(ctrl, pianoAsset = null, opts = {}) {
      if (typeof UITools === 'undefined' || !UITools.makeDialog) return null;
      const pAsset = pianoAsset || ctrl?.piano || null;
      const bridge = pAsset?._glowBridge || null;

      // Auto-enable GlowTunes keyboard shortcuts unless user explicitly turned them off
      const prefs = PianoPerformanceKit.loadUserPrefs();
      if (prefs.keyCommandsEnabled !== false && ctrl?.setKeyCommandsEnabled && !ctrl.isKeyCommandsEnabled?.()) {
        ctrl.setKeyCommandsEnabled(true, { skipSave: true });
      }

      // Reuse a single live Studio dialog per piano/controller (zero duplicate windows!)
      const existing = pAsset?._studioDialog || ctrl?._studioDialog || null;
      if (existing && existing.element && existing.element.isConnected) {
        if (opts.initialTab && existing._studioPanel?._switchTab) {
          existing._studioPanel._switchTab(opts.initialTab);
        }
        if (opts.initialMode && bridge) {
          bridge.setDisplayMode(opts.initialMode);
        } else if (bridge && bridge.displayMode !== 'window') {
          bridge.setDisplayMode('window');
        } else {
          existing.element.style.display = '';
          existing.bringToFront?.();
        }
        setTimeout(() => bridge?.syncVideoHost?.(), 20);
        return existing;
      }

      const panel = PianoPerformanceKit.createStudioPanel(ctrl, pAsset, opts);

      const dlg = UITools.makeDialog({
        title: opts.title || '🎹 Piano3D Studio',
        width: opts.width || '560px',
        contentElement: panel,
        env: opts.env || null,
        onMove: () => bridge?.syncVideoHost?.(),
        onResize: () => bridge?.syncVideoHost?.(),
        onClose: () => {
          panel._cleanup?.();
          if (pAsset && pAsset._studioDialog === dlg) pAsset._studioDialog = null;
          if (ctrl && ctrl._studioDialog === dlg) ctrl._studioDialog = null;
          if (bridge && bridge.dialog === dlg) {
            bridge.dialog = null;
            bridge.videoSlot = null;
            bridge.stop();
          }
          opts.onClose?.();
        }
      });

      dlg._studioPanel = panel;
      if (pAsset) pAsset._studioDialog = dlg;
      if (ctrl) ctrl._studioDialog = dlg;
      if (bridge) {
        bridge.dialog = dlg;
        if (opts.initialMode && opts.initialMode !== 'window') {
          bridge.setDisplayMode(opts.initialMode);
        } else {
          bridge._updateModeButtonHighlights?.();
          setTimeout(() => bridge.syncVideoHost(), 30);
        }
      }
      return dlg;
    }
  static createUIPiece(pieceId, ctrl, opts = {}) {
        const id = String(pieceId || 'studio').toLowerCase();
        const pAsset = opts.pianoAsset || ctrl?.piano || null;
        if (id === 'transport' || id === 'videobar') return PianoPerformanceKit.createVideoBar(ctrl, opts);
        if (id === 'sound' || id === 'trackarp' || id === 'arp') return PianoPerformanceKit.createTrackAndArpPanel(ctrl, opts);
        if (id === 'playlists' || id === 'songs') return PianoPerformanceKit.createPlaylistBrowser(ctrl, opts);
        if (id === 'piano3d' || id === '3d') return PianoPerformanceKit.create3DPianoPanel(pAsset, opts.env || null, opts);
        return PianoPerformanceKit.createStudioPanel(ctrl, pAsset, opts);
      }

  static getMidiTargetSpec(ctrl) {
          if (!ctrl) return null;
          const p = ctrl.piano || null;
          const actions = [
            { id: 'playPause', kind: 'button', label: 'Play / Pause' },
            { id: 'stop', kind: 'button', label: 'Stop & Rewind' },
            { id: 'seekBack', kind: 'button', label: 'Seek -10s' },
            { id: 'seekForward', kind: 'button', label: 'Seek +10s' },
            { id: 'scrub', kind: 'encoder|fader', label: 'Scrub Video Timeline' },
            { id: 'speed', kind: 'fader|encoder', label: 'Playback Speed (0.25x..1.5x)' },
            { id: 'videoVolume', kind: 'fader|pot', label: 'Video Volume (0..100%)' },
            { id: 'videoMuteToggle', kind: 'button', label: 'Mute / Unmute Video' },
            { id: 'autoplayToggle', kind: 'button', label: 'Toggle Soundfont Autoplay' },
            { id: 'transpose', kind: 'pot|fader|encoder', label: 'Transpose (-12..+12)' },
            { id: 'transposeUp', kind: 'button', label: 'Transpose +1 Semitone' },
            { id: 'transposeDown', kind: 'button', label: 'Transpose -1 Semitone' },
            { id: 'splitToggle', kind: 'button', label: 'Toggle Split Chords / Melody' },
            { id: 'splitPitch', kind: 'fader|pot', label: 'Split Pitch (C2..C6)' },
            { id: 'swapTracks', kind: 'button', label: 'Swap Bass / Treble Tracks' },
            { id: 'trebleVolume', kind: 'fader|pot', label: 'Treble Volume (0..10)' },
            { id: 'trebleInstrumentCycle', kind: 'button|encoder', label: 'Cycle Treble Instrument' },
            { id: 'bassVolume', kind: 'fader|pot', label: 'Bass Volume (0..10)' },
            { id: 'bassInstrumentCycle', kind: 'button|encoder', label: 'Cycle Bass Instrument' },
            { id: 'arpToggle', kind: 'button', label: 'Toggle Arpeggiator' },
            { id: 'arpSpread', kind: 'fader|pot|encoder', label: 'Arp Spread (0..400ms)' },
            { id: 'arpAnchor', kind: 'fader|pot', label: 'Arp Anchor (0..1)' },
            { id: 'arpLength', kind: 'fader|pot', label: 'Arp Note Length (0.1x..1.5x)' },
            { id: 'arpPatternCycle', kind: 'button', label: 'Cycle Arp Pattern' }
          ];
          if (p?.fallingNotes) {
            actions.push(
              { id: 'flowAngle', kind: 'fader|pot|wheel', label: 'Note Flow Angle (0°..90°)' },
              { id: 'hologramHeight', kind: 'fader|pot', label: 'Hologram Height (1.5..12ft)' },
              { id: 'noteSpeed', kind: 'fader|pot', label: 'Note Speed & Length (0.15x..2.5x)' },
              { id: 'noteOpacity', kind: 'fader|pot', label: 'Note Opacity' },
              { id: 'fxModeCycle', kind: 'button', label: 'Cycle Key-Strike FX' },
              { id: 'fxIntensity', kind: 'fader|pot|wheel', label: 'FX Intensity (20..200%)' },
              { id: 'rainbowToggle', kind: 'button', label: 'Toggle Rainbow Keys' },
              { id: 'caseStyleCycle', kind: 'button', label: 'Cycle Piano Case Style' },
              { id: 'demoPlay', kind: 'button', label: 'Play Demo Chords' },
              { id: 'displayModeCycle', kind: 'button', label: 'Cycle Window / 3D TV / Stage' }
            );
          }
          return {
            id: 'piano_performance',
            label: 'Piano & GlowTunes Performance',
            actions
          };
        }

  static dispatchMidiAction(ctrl, actionId, evt = {}) {
          if (!ctrl || !actionId) return false;
          const p = ctrl.piano || null;
          const v = Math.max(0, Math.min(1, Number(evt.value ?? 0.5)));
          const d = Number(evt.delta || 0);
          const isDelta = evt.event === 'turn' || Math.abs(d) > 1e-5;
          const isPress = evt.event === 'press' || (evt.pressed === true) || (evt.kind !== 'button' && !evt.event);

          switch (actionId) {
            case 'playPause':
              if (isPress) return ctrl.togglePlayPause?.();
              return true;
            case 'stop':
              if (isPress) ctrl.stopPlayback?.();
              return true;
            case 'seekBack':
              if (isPress) ctrl.seekBy?.(-10);
              return true;
            case 'seekForward':
              if (isPress) ctrl.seekBy?.(10);
              return true;
            case 'scrub': {
              if (isDelta) {
                ctrl.seekBy?.(-d * 18);
              } else {
                const dur = ctrl.getDurationSec?.() || 0;
                if (dur > 0) ctrl.seekTo?.(v * dur);
              }
              return true;
            }
            case 'speed': {
              const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5];
              const idx = Math.min(rates.length - 1, Math.floor(v * rates.length));
              ctrl.setPlaybackRate?.(rates[idx]);
              return true;
            }
            case 'videoVolume':
              ctrl.setVideoVolume?.(Math.round(v * 100));
              return true;
            case 'videoMuteToggle':
              if (isPress) ctrl.toggleVideoMute?.();
              return true;
            case 'autoplayToggle':
              if (isPress) ctrl.setAutoplay?.(!ctrl.getAutoplay?.());
              return true;
            case 'transpose':
              if (isDelta) {
                const step = d < 0 ? 1 : -1;
                ctrl.setTranspose?.((ctrl.getTranspose?.() || 0) + step);
              } else {
                ctrl.setTranspose?.(Math.round((v - 0.5) * 24));
              }
              return true;
            case 'transposeUp':
              if (isPress) ctrl.setTranspose?.((ctrl.getTranspose?.() || 0) + 1);
              return true;
            case 'transposeDown':
              if (isPress) ctrl.setTranspose?.((ctrl.getTranspose?.() || 0) - 1);
              return true;
            case 'splitToggle':
              if (isPress) {
                if (ctrl.isSplitActive?.()) ctrl.mergeTracks?.();
                else ctrl.splitTracks?.('smart', ctrl.getSplitPitch?.() || 60);
              }
              return true;
            case 'splitPitch':
              ctrl.splitTracks?.('smart', Math.round(36 + v * 48));
              return true;
            case 'swapTracks':
              if (isPress) ctrl.swapTracks?.();
              return true;
            case 'trebleVolume':
              ctrl.setTrackVolume?.(0, v * 10);
              return true;
            case 'bassVolume':
              ctrl.setTrackVolume?.(1, v * 10);
              return true;
            case 'trebleInstrumentCycle':
            case 'bassInstrumentCycle': {
              const trId = actionId.startsWith('bass') ? 1 : 0;
              const list = ctrl.getInstrumentsList?.() || PianoPerformanceKit.INSTRUMENT_LIST;
              const cur = ctrl.getTrack?.(trId)?.instrument || list[0];
              const step = isDelta ? (d < 0 ? 1 : -1) : (isPress ? 1 : 0);
              if (!step) return true;
              const nextIdx = (list.indexOf(cur) + step + list.length) % list.length;
              ctrl.setTrackInstrument?.(trId, list[nextIdx]);
              return true;
            }
            case 'arpToggle':
              if (isPress) {
                const a = ctrl.getArpState?.();
                ctrl.setArpState?.({ enabled: !a?.enabled });
              }
              return true;
            case 'arpSpread': {
              const cur = ctrl.getArpState?.()?.spread ?? 89;
              const next = isDelta ? Math.max(0, Math.min(400, cur - d * 120)) : Math.round(v * 400);
              ctrl.setArpState?.({ enabled: true, spread: Math.round(next) });
              return true;
            }
            case 'arpAnchor':
              ctrl.setArpState?.({ enabled: true, anchor: v });
              return true;
            case 'arpLength':
              ctrl.setArpState?.({ enabled: true, lenFactor: 0.1 + v * 1.4 });
              return true;
            case 'arpPatternCycle': {
              if (!isPress) return true;
              const patterns = [[0, 1, 2], [2, 1, 0], [0, 2, 1], [1, 0, 2]];
              const cur = JSON.stringify(ctrl.getArpState?.()?.pattern || [0, 1, 2]);
              const idx = patterns.findIndex(pt => JSON.stringify(pt) === cur);
              ctrl.setArpState?.({ enabled: true, pattern: patterns[(idx + 1) % patterns.length] });
              return true;
            }
            case 'flowAngle': {
              if (!p?.fallingNotes) return false;
              const cur = p.fallingNotes.flowAngleDeg || 0;
              const next = isDelta ? Math.max(0, Math.min(90, cur - d * 90)) : (v * 90);
              p.setFlowAngleDeg?.(next, false);
              ctrl._emit?.();
              return true;
            }
            case 'hologramHeight':
              p?.setHologramHeightFeet?.(1.5 + v * 10.5);
              ctrl._emit?.();
              return true;
            case 'noteSpeed':
              p?.fallingNotes?.setTimeScale?.(0.15 + v * 2.35);
              ctrl._emit?.();
              return true;
            case 'noteOpacity':
              p?.fallingNotes?.setOpacity?.(0.2 + v * 0.8);
              ctrl._emit?.();
              return true;
            case 'fxModeCycle':
              if (isPress && p?.effects) {
                p.setFxMode?.(p.effects.cycleMode());
              }
              return true;
            case 'fxIntensity':
              p?.setFxIntensity?.(0.2 + v * 1.8);
              return true;
            case 'rainbowToggle':
              if (isPress) p?.toggleRainbowKeys?.();
              return true;
            case 'caseStyleCycle':
              if (isPress) p?.cycleCaseStyle?.();
              return true;
            case 'demoPlay':
              if (isPress) p?.playDemo?.();
              return true;
            case 'displayModeCycle':
              if (isPress && ctrl.setDisplayMode) {
                const modes = ctrl.has3DMonitor?.() ? ['window', 'monitor', 'stage'] : ['window', 'stage'];
                const next = modes[(modes.indexOf(ctrl.getDisplayMode()) + 1) % modes.length];
                ctrl.setDisplayMode(next);
              }
              return true;
            default:
              return false;
          }
        }

  static getFactoryDefaults() {
      return {
        keepUserPrefs: true,
        autoplay: true,
        videoVolume: 100,
        playbackRate: 1,
        tracks: [
          { instrument: 'Piano', volume: 6.0, octaveShift: 0 },
          { instrument: 'Vibes', volume: 3.0, octaveShift: 0 }
        ],
        splitEnabled: null,
        splitMethod: 'smart',
        splitPitch: 60,
        arpEnabled: false,
        arpSpread: 89,
        arpAnchor: 0.8,
        arpLenFactor: 1.0,
        arpPattern: [0, 1, 2],
        keyCommandsEnabled: true,
        stageFloorMode: 'off',
        stageKeepTree: false,
        stageKeepMidi: false,
        stageVideoBrightness: 0.82
      };
    }

  static loadSavedDefaults() {
      const base = PianoPerformanceKit.getFactoryDefaults();
      try {
        const raw = localStorage.getItem('luno_piano_saved_defaults_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            const merged = { ...base, ...parsed };
            if (Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
              merged.tracks = [
                { ...base.tracks[0], ...(parsed.tracks[0] || {}) },
                { ...base.tracks[1], ...(parsed.tracks[1] || {}) }
              ];
            }
            if (Array.isArray(parsed.arpPattern)) {
              merged.arpPattern = [...parsed.arpPattern];
            }
            return merged;
          }
        }
      } catch (e) {}
      return base;
    }

  static loadUserPrefs() {
      const defaults = PianoPerformanceKit.loadSavedDefaults();
      try {
        const raw = localStorage.getItem('luno_piano_user_prefs_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            const merged = { ...defaults, ...parsed };
            if (Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
              merged.tracks = [
                { ...defaults.tracks[0], ...(parsed.tracks[0] || {}) },
                { ...defaults.tracks[1], ...(parsed.tracks[1] || {}) }
              ];
            }
            if (Array.isArray(parsed.arpPattern)) {
              merged.arpPattern = [...parsed.arpPattern];
            }
            return merged;
          }
        }
      } catch (e) {}
      return defaults;
    }

  static saveUserPrefs(patch = {}) {
      try {
        const cur = PianoPerformanceKit.loadUserPrefs();
        const next = { ...cur, ...patch };
        if (Array.isArray(patch.tracks)) {
          next.tracks = [
            { ...(cur.tracks?.[0] || { instrument: 'Piano', volume: 6.0, octaveShift: 0 }), ...(patch.tracks[0] || {}) },
            { ...(cur.tracks?.[1] || { instrument: 'Vibes', volume: 3.0, octaveShift: 0 }), ...(patch.tracks[1] || {}) }
          ];
        }
        if (Array.isArray(patch.arpPattern)) {
          next.arpPattern = [...patch.arpPattern];
        }
        localStorage.setItem('luno_piano_user_prefs_v1', JSON.stringify(next));
        return next;
      } catch (e) {
        return PianoPerformanceKit.loadUserPrefs();
      }
    }

  static capturePrefsFromCtrl(ctrl) {
      const cur = PianoPerformanceKit.loadUserPrefs();
      if (!ctrl) return cur;
      const t0 = ctrl.getTrack?.(0) || cur.tracks[0];
      const t1 = ctrl.getTrack?.(1) || cur.tracks[1];
      const arp = ctrl.getArpState?.() || {};
      const b = ctrl.bridge || ctrl.piano?._glowBridge || null;
      return {
        ...cur,
        keepUserPrefs: ctrl.getKeepUserPrefs ? Boolean(ctrl.getKeepUserPrefs()) : cur.keepUserPrefs,
        autoplay: ctrl.getAutoplay ? Boolean(ctrl.getAutoplay()) : cur.autoplay,
        videoVolume: ctrl.getVideoVolume ? Number(ctrl.getVideoVolume()) : cur.videoVolume,
        playbackRate: ctrl.getPlaybackRate ? Number(ctrl.getPlaybackRate() || 1) : cur.playbackRate,
        tracks: [
          {
            instrument: t0.instrument || 'Piano',
            volume: t0.volume !== undefined ? Number(t0.volume) : 6.0,
            octaveShift: parseInt(t0.octaveShift || 0, 10) || 0
          },
          {
            instrument: t1.instrument || 'Vibes',
            volume: t1.volume !== undefined ? Number(t1.volume) : 3.0,
            octaveShift: parseInt(t1.octaveShift || 0, 10) || 0
          }
        ],
        splitEnabled: ctrl.isSplitActive ? Boolean(ctrl.isSplitActive()) : cur.splitEnabled,
        splitMethod: (ctrl.getSplitMethod && ctrl.getSplitMethod()) || cur.splitMethod || 'smart',
        splitPitch: ctrl.getSplitPitch ? Number(ctrl.getSplitPitch() || 60) : cur.splitPitch,
        arpEnabled: arp.enabled !== undefined ? Boolean(arp.enabled) : cur.arpEnabled,
        arpSpread: arp.spread !== undefined ? Number(arp.spread) : cur.arpSpread,
        arpAnchor: arp.anchor !== undefined ? Number(arp.anchor) : cur.arpAnchor,
        arpLenFactor: arp.lenFactor !== undefined ? Number(arp.lenFactor) : cur.arpLenFactor,
        arpPattern: Array.isArray(arp.pattern) ? [...arp.pattern] : cur.arpPattern,
        keyCommandsEnabled: ctrl.isKeyCommandsEnabled ? Boolean(ctrl.isKeyCommandsEnabled()) : cur.keyCommandsEnabled,
        stageFloorMode: b?.stageFloorMode || cur.stageFloorMode || 'off',
        stageKeepTree: b ? Boolean(b.stageKeepTree) : cur.stageKeepTree,
        stageKeepMidi: b ? Boolean(b.stageKeepMidi) : cur.stageKeepMidi,
        stageVideoBrightness: b?.stageVideoBrightness !== undefined ? Number(b.stageVideoBrightness) : cur.stageVideoBrightness
      };
    }

  static saveCurrentAsDefaults(ctrl) {
      const snap = PianoPerformanceKit.capturePrefsFromCtrl(ctrl);
      try {
        localStorage.setItem('luno_piano_saved_defaults_v1', JSON.stringify(snap));
        localStorage.setItem('luno_piano_user_prefs_v1', JSON.stringify(snap));
      } catch (e) {}
      return snap;
    }

  static async resetToDefaults(ctrl, opts = {}) {
      const defs = opts.factory ? PianoPerformanceKit.getFactoryDefaults() : PianoPerformanceKit.loadSavedDefaults();
      try {
        localStorage.setItem('luno_piano_user_prefs_v1', JSON.stringify(defs));
      } catch (e) {}
      if (!ctrl) return defs;

      ctrl.setAutoplay?.(defs.autoplay !== false);
      ctrl.setVideoVolume?.(defs.videoVolume !== undefined ? defs.videoVolume : 100);
      ctrl.setPlaybackRate?.(defs.playbackRate || 1);
      ctrl.setKeepUserPrefs?.(defs.keepUserPrefs !== false);

      if (defs.splitEnabled === true) {
        await ctrl.splitTracks?.(defs.splitMethod || 'smart', defs.splitPitch || 60);
      } else if (defs.splitEnabled === false) {
        ctrl.mergeTracks?.();
      }
      ctrl.setArpState?.({
        enabled: Boolean(defs.arpEnabled),
        spread: defs.arpSpread !== undefined ? defs.arpSpread : 89,
        anchor: defs.arpAnchor !== undefined ? defs.arpAnchor : 0.8,
        lenFactor: defs.arpLenFactor !== undefined ? defs.arpLenFactor : 1.0,
        pattern: Array.isArray(defs.arpPattern) ? [...defs.arpPattern] : [0, 1, 2]
      });

      if (Array.isArray(defs.tracks)) {
        for (let i = 0; i < defs.tracks.length; i++) {
          const t = defs.tracks[i];
          if (!t) continue;
          if (t.instrument) await ctrl.setTrackInstrument?.(i, t.instrument);
          if (t.volume !== undefined) await ctrl.setTrackVolume?.(i, t.volume);
          if (t.octaveShift !== undefined) await ctrl.setTrackOctave?.(i, t.octaveShift);
        }
      }

      const b = ctrl.bridge || ctrl.piano?._glowBridge;
      if (b) {
        b.stageFloorMode = defs.stageFloorMode || 'off';
        b.stageKeepFloor = b.stageFloorMode !== 'off';
        b.stageKeepTree = Boolean(defs.stageKeepTree);
        b.stageKeepMidi = Boolean(defs.stageKeepMidi);
        b.stageVideoBrightness = defs.stageVideoBrightness !== undefined ? Number(defs.stageVideoBrightness) : 0.82;
        b._applyStageFloorMode?.();
        b._applyStageSideProps?.();
        b.syncVideoHost?.();
      }

      ctrl._emit?.();
      return defs;
    }
}

globalThis.PianoPerformanceKit = PianoPerformanceKit;
if (typeof window !== 'undefined') window.PianoPerformanceKit = PianoPerformanceKit;
if (typeof module !== 'undefined' && module.exports) module.exports = PianoPerformanceKit;