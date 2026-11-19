class KeyCommandHandler {
  static pendingFirstItem = null;

  static commands = [];

  static intMap = [];

  static lastSingleCommandItem = null;

  static elems = { topLevel: null, secondLevel: null };

  static keydownEventListener = null;

  static keyupEventListener = null;

  static controlKeyCallback = null;

  static isPaused = false;

  static unusedKeyCallback = null;

  static _getPos(elem) {
    const rect = elem.getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  }

  static setCtrlCallback(cb) {
    if (!this.controlKeyCallback) {
      const el = (e) => {
        if (this.controlKeyCallback && e.key === 'Control') {
          this.controlKeyCallback(false);
        }
      };
      window.addEventListener('keyup', el);
    }
    this.controlKeyCallback = cb;
  }

  static setUnusedKeyCallback(cb) {
    this.unusedKeyCallback = cb;
  }

  static clear() {
    if (this.keydownEventListener)
      window.removeEventListener('keydown', this.keydownEventListener);
    if (this.keyupEventListener)
      window.removeEventListener('keyup', this.keyupEventListener);
    this.commands = [];
    this.intMap = [];
    this.lastNumberCommand = null;
  }

  static markDisabled(a) {
    let count = 0;
    for (let i = 0; i < a.length; i++) {
      const item = a[i];
      item.disabled = null;
      item.statusText = null;
      item.statusMarkup = null;
      if (item.func) {
        if (item.func.call(item, 'queryactive') === false) {
          item.disabled = true;
          count++;
        }
        const qs = item.func('querystate');
        if (qs === true) {
          item.statusMarkup = `<span style="color:#4f4; font-size:1.1em; line-height:1;">✔</span>`;
        } else if (
          qs !== null &&
          qs !== undefined &&
          qs !== false &&
          qs !== ''
        ) {
          // Strip out "Current" or "Current: " safely if it was hardcoded anywhere
          let displayVal = String(qs)
            .replace(/current:?\s*/gi, '')
            .trim();
          if (displayVal.length > 0) {
            // Nudge down slightly using relative positioning to fix baseline mismatch
            item.statusMarkup = `<span style="color:#4a90e2; font-weight:bold; font-size:1.1em; line-height:1; position:relative; top:0.15em;">[${displayVal}]</span>`;
          } else {
            // If it was exactly "Current", show a checkmark instead
            item.statusMarkup = `<span style="color:#4f4; font-size:1.1em; line-height:1;">✔</span>`;
          }
        }
      }
    }
    return a.length - count;
  }

  static processInt(intKey, e) {
      return this._processIntOnTarget(this, intKey, e);
    }

  static processKey(key) {
      return this._processKeyOnTarget(this, key);
    }
  static checkCommandForKey(command, key) {
    if (command.numRange) {
      const num = parseInt(key);
      if (
        typeof num === 'number' &&
        num >= command.numRange[0] &&
        num <= command.numRange[1]
      ) {
        return {};
      }
      return null;
    }
    if (command.key === key) return { isDisabled: command.disabled };
    return null;
  }

  static showTopLevelCommand(item, target = null) {
      if (this.elems.topLevel) this._exitTarget(target || this);
      const boxElem = PopupBox.makeBox([255, 235, 0]);
      this.fillBox(boxElem, [item]);
      const pos = this.getMenuOffset(target);
      PopupBox.showBox(boxElem, false, pos.x, pos.y);
      setTimeout(() => {
        boxElem.style.opacity = '0';
        setTimeout(() => {
          if (boxElem.parentNode) boxElem.parentNode.removeChild(boxElem);
        }, 300);
      }, 800);
    }

  static showTwoLevelCommand(item, target = null) {
      const owner = target || this;
      this.elems.topLevel = PopupBox.makeBox([255, 235, 0], true);
      this.fillBox(this.elems.topLevel, [item]);
      const pos = this.getMenuOffset(owner);
      PopupBox.showBox(this.elems.topLevel, false, pos.x, pos.y);
      setTimeout(() => {
        if (owner.pendingFirstItem === item) {
          this.elems.secondLevel = PopupBox.makeBox([0, 246, 0]);
          this.fillBox(this.elems.secondLevel, item.children);
          PopupBox.showBox(
            this.elems.secondLevel,
            true,
            pos.x + this.elems.topLevel.offsetWidth,
            pos.y
          );
        }
      }, 100);
    }

  static exit() {
      return this._exitTarget(this);
    }
  static showFollowupBox(str, x, y) {
      if (
        typeof window !== 'undefined' &&
        window.UITools &&
        window.UITools.safeArea
      ) {
        const safe = window.UITools.safeArea;
        if (x === window.innerWidth / 2) {
          x = safe.left + (window.innerWidth - safe.left - safe.right) / 2;
        }
      }

      const didBox = PopupBox.makeBox([190, 0, 255]);
      this.fillBox(didBox, this.breakUpString(str, 14));
      PopupBox.showBox(didBox, true, x, y);
      if (didBox) {
        setTimeout(() => {
          didBox.style.transform = 'scale3d(1,0,1)';
          didBox.style.transformOrigin = '50% 50%';
          setTimeout(() => {
            if (didBox.parentNode) didBox.parentNode.removeChild(didBox);
          }, 400);
        }, 1100);
      }
    }

  static showSecondLevelCommandDone(which, returnVal) {
    let followup = null;
    let newKey = null;
    if (returnVal) {
      if (typeof returnVal === 'string') {
        followup = returnVal;
      } else {
        followup = returnVal.followup;
        newKey = returnVal.newKey;
      }
    }

    if (this.elems.secondLevel) {
      let selectedElem;
      const cn = this.elems.secondLevel.childNodes;
      for (let i = 0; i < cn.length; i++) {
        if (i === which) {
          selectedElem = cn[i];
          selectedElem.style.color = '#ff0';
          if (newKey) {
            const spans = selectedElem.getElementsByTagName('span');
            if (spans[0]) spans[0].innerHTML = newKey;
          }
        } else {
          cn[i].style.opacity = '.3';
        }
      }
      const sl = this.elems.secondLevel;
      const tl = this.elems.topLevel;
      if (tl) tl.style.opacity = '0';
      this.elems.topLevel = null;
      this.elems.secondLevel = null;

      if (followup && selectedElem) {
        const pos = this._getPos(sl);
        const posItem = this._getPos(selectedElem);
        this.showFollowupBox(
          followup,
          pos.x + sl.offsetWidth + 8,
          posItem.y + selectedElem.offsetHeight / 2
        );
      }
      setTimeout(() => {
        if (tl && tl.parentNode) tl.parentNode.removeChild(tl);
        sl.style.opacity = '0';
        setTimeout(() => {
          if (sl.parentNode) sl.parentNode.removeChild(sl);
        }, 400);
      }, 400);
    } else {
      setTimeout(() => this.exit(), 400);
    }
  }

  static breakUpString(s, max) {
    const ss = s.split(' ');
    const outArray = [];
    let curr = null;
    for (let i = 0; i < ss.length; i++) {
      const len = ss[i].length;
      if (!curr || curr.pre.length + len > max) {
        curr = { pre: ss[i], key: '', post: '' };
        outArray.push(curr);
      } else {
        curr.pre += ' ' + ss[i];
      }
    }
    return outArray;
  }

  static focus() {
    if (document.activeElement) document.activeElement.blur();
    window.focus();
  }

  static setPaused(isPaused) {
    this.isPaused = isPaused;
    if (!isPaused) this.focus();
  }

  static addCommand(c, f, altName) {
    const item = { func: f };
    if (typeof c === 'number') this.intMap[c] = item;
  }

  static makeTriggerAndLabel(nameString) {
    // Handle special key tokens: ENTER, SPACE, ESCAPE
    const upperName = nameString.toUpperCase().trim();
    if (upperName === 'ENTER' || upperName === '&ENTER') {
      return { pre: '', post: '', key: 'ENTER', displayKey: 'Enter' };
    }
    if (upperName === 'SPACE' || upperName === '&SPACE') {
      return { pre: '', post: '', key: 'SPACE', displayKey: 'Space' };
    }
    if (upperName === 'ESCAPE' || upperName === '&ESCAPE') {
      return { pre: '', post: '', key: 'ESCAPE', displayKey: 'Esc' };
    }

    const numIndex = nameString.indexOf('#');
    if (numIndex !== -1) {
      const first = parseInt(nameString.charAt(numIndex + 1));
      if (nameString.charAt(numIndex + 2) === '-' && first >= 0 && first <= 9) {
        const second = parseInt(nameString.charAt(numIndex + 3));
        if (second > first && second <= 9) {
          return {
            key: first + '-' + second,
            numRange: [first, second],
            pre: nameString.substring(0, numIndex),
            post: nameString.substring(numIndex + 4),
          };
        }
      }
    }
    const index = nameString.indexOf('&');
    if (index === -1) {
      return {
        pre: '',
        post: nameString.substring(1),
        key: nameString.substring(0, 1).toUpperCase(),
      };
    } else if (index === 0) {
      return {
        pre: '',
        post: nameString.substring(2),
        key: nameString.substring(1, 2).toUpperCase(),
      };
    } else {
      return {
        pre: nameString.substring(0, index),
        post: nameString.substring(index + 2),
        key: nameString.substring(index + 1, index + 2).toUpperCase(),
      };
    }
  }

  static addKeyCommand(name1, name2, description, commandFunc) {
      this._addKeyCommandToTarget(this, name1, name2, description, commandFunc);
    }
  static fillBox(elem, itemArray) {
    for (let i = 0; i < itemArray.length; i++) {
      const item = itemArray[i];
      const displayKey = item.displayKey || item.key;

      const div = makeElement('div', {
        className: item.disabled ? 'keyShortcutSingleCommandDisabled' : '',
        style:
          'display: flex; justify-content: space-between; align-items: center; min-width: 160px; padding-right: 5px;',
      });

      // Wrap the original text elements in a container so flexbox pushes the status to the far right
      const leftContent = makeElement(
        'div',
        {},
        item.pre,
        makeElement('span', { className: 'keyShortcutBigLetter' }, displayKey),
        item.post
      );
      div.appendChild(leftContent);

      if (item.statusMarkup) {
        const st = makeElement('div', {
          style: 'margin-left: 15px; display: flex; align-items: center;',
        });
        st.innerHTML = item.statusMarkup;
        div.appendChild(st);
      } else if (item.statusText) {
        const st = makeElement(
          'div',
          {
            style:
              'font-size: .8em; color: #ddd; margin-left: 15px; display: flex; align-items: center;',
          },
          item.statusText
        );
        div.appendChild(st);
      }
      elem.appendChild(div);
    }
  }

  static lateFollowupBox(s) {
    const pos = { x: 400, y: 200 };
    const didBox = PopupBox.makeBox([190, 0, 255]);
    this.fillBox(didBox, this.breakUpString(s, 14));
    PopupBox.showBox(didBox, true, pos.x, pos.y);
    if (didBox) {
      setTimeout(() => {
        didBox.style.transform = 'scale3d(1,0,1)';
        didBox.style.transformOrigin = '50% 50%';
        setTimeout(() => {
          if (didBox.parentNode) didBox.parentNode.removeChild(didBox);
        }, 400);
      }, 1300);
    }
  }

  static init() {
      if (navigator.userAgent.toLowerCase().indexOf('android') === -1) {
        this._ensureGlobalScopeBlurListener();
        if (this.keydownEventListener) {
          return;
        }
        this.keydownEventListener = (e) => {
          if (e._accuCadHandled) return;
          if (this.isEditableTarget(e.target)) return;

          const ctx = this._resolveActiveContext();
          if (!ctx) return;

          const keyCode = e.which || e.keyCode;
          if (this._processIntOnTarget(ctx, keyCode, e)) {
            e._accuCadHandled = true;
            e.preventDefault();
            e.stopPropagation();
            return;
          }

          if (e.ctrlKey || e.metaKey || e.altKey) {
            return;
          }

          const s =
            e.key && e.key.length === 1 ? e.key : String.fromCharCode(keyCode);
          const suc = s.toUpperCase();
          if (this._processKeyOnTarget(ctx, suc)) {
            e._accuCadHandled = true;
            e.preventDefault();
            e.stopPropagation();
          } else if (ctx.unusedKeyCallback) {
            ctx.unusedKeyCallback({ key: s, event: e });
          }
        };
        window.addEventListener('keydown', this.keydownEventListener);

        if (!this._windowBlurListener) {
          this._windowBlurListener = () => {
            this.setActiveScope(null);
            this._exitTarget(this);
          };
          window.addEventListener('blur', this._windowBlurListener);
        }
      }
    }
  static getMenuOffset(target = null) {
      if (target && Array.isArray(target.containers) && target.containers[0]) {
        const el = target.containers[0];
        if (el.isConnected) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            return {
              x: Math.max(20, Math.round(r.left + 20)),
              y: Math.max(80, Math.round(r.top + Math.min(180, r.height * 0.35)))
            };
          }
        }
      }

      let x = 20;
      let y = 180;
      if (
        typeof window !== 'undefined' &&
        window.UITools &&
        window.UITools.safeArea
      ) {
        x += window.UITools.safeArea.left;
      }
      return { x, y };
    }
  

  

  static destroy() {
      this.clear();
    }

  static isEditableTarget(el) {
      if (!el) return false;
      if (el.isContentEditable) return true;
      const tag = el.tagName;
      if (tag === 'TEXTAREA') return true;
      if (tag === 'INPUT') {
        const type = (el.type || 'text').toLowerCase();
        const nonEditable = [
          'range',
          'checkbox',
          'radio',
          'button',
          'submit',
          'reset',
          'color',
          'file',
          'image',
          'hidden',
        ];
        return !nonEditable.includes(type);
      }
      return false;
    }

  static _getScopeState() {
      if (!this.hasOwnProperty('_scopeState')) {
        Object.defineProperty(this, '_scopeState', {
          value: {
            scopes: new Map(),
            activeScopeId: null,
            docClickBound: false,
            globalContainers: []
          },
          writable: true,
          configurable: true
        });
      }
      return this._scopeState;
    }

  static createScope(scopeId, options = {}) {
      const id = scopeId || ('kch_scope_' + Math.random().toString(36).slice(2, 9));
      const state = this._getScopeState();
      if (state.scopes.has(id)) {
        state.scopes.get(id).destroy();
      }

      this._ensureGlobalScopeBlurListener();

      const containers = [];
      if (options.container) containers.push(options.container);
      if (Array.isArray(options.extraContainers)) {
        options.extraContainers.forEach(c => { if (c) containers.push(c); });
      }

      const scope = {
        id,
        containers,
        commands: [],
        intMap: [],
        pendingFirstItem: null,
        lastNumberCommand: null,
        paused: Boolean(options.paused),
        requireFocusOrHover: options.requireFocusOrHover !== false,
        priority: typeof options.priority === 'number' ? options.priority : 0,
        unusedKeyCallback: options.unusedKeyCallback || null,
        onFocusChange: typeof options.onFocusChange === 'function' ? options.onFocusChange : null,
        _containerListeners: [],

        addContainer(el) {
          if (!el || scope.containers.includes(el)) return;
          scope.containers.push(el);
          KeyCommandHandler._bindScopeContainerListeners(scope, el);
        },

        addKeyCommand(name1, name2, description, commandFunc) {
          KeyCommandHandler._addKeyCommandToTarget(scope, name1, name2, description, commandFunc);
        },

        addCommand(c, f, altName) {
          if (typeof c === 'number') scope.intMap[c] = { func: f };
        },

        processKey(key) {
          return KeyCommandHandler._processKeyOnTarget(scope, key);
        },

        processInt(intKey, e) {
          return KeyCommandHandler._processIntOnTarget(scope, intKey, e);
        },

        exit() {
          return KeyCommandHandler._exitTarget(scope);
        },

        setPaused(isPaused) {
          scope.paused = Boolean(isPaused);
          if (scope.paused && scope.pendingFirstItem) {
            KeyCommandHandler._exitTarget(scope);
          }
        },

        activate() {
          KeyCommandHandler.setActiveScope(scope.id);
        },

        deactivate() {
          if (KeyCommandHandler.getActiveScopeId() === scope.id) {
            KeyCommandHandler.setActiveScope(null);
          }
        },

        isFocusedOrHovered() {
          const ae = typeof document !== 'undefined' ? document.activeElement : null;
          return scope.containers.some(c => {
            if (!c || !c.isConnected) return false;
            const hovered = typeof c.matches === 'function' && c.matches(':hover');
            const focused = ae && (c === ae || c.contains(ae));
            return hovered || focused;
          });
        },

        clear() {
          KeyCommandHandler._exitTarget(scope);
          scope.commands = [];
          scope.intMap = [];
          scope.pendingFirstItem = null;
          scope.lastNumberCommand = null;
        },

        destroy() {
          scope._containerListeners.forEach(({ el, type, fn, opts }) => {
            try { el.removeEventListener(type, fn, opts); } catch (e) {}
          });
          scope._containerListeners = [];
          scope.clear();
          if (state.activeScopeId === scope.id) {
            state.activeScopeId = null;
          }
          state.scopes.delete(scope.id);
        }
      };

      containers.forEach(c => this._bindScopeContainerListeners(scope, c));
      state.scopes.set(id, scope);
      return scope;
    }

  static _bindScopeContainerListeners(scope, el) {
      if (!el || typeof el.addEventListener !== 'function') return;
      const onPointerDown = () => {
        KeyCommandHandler.setActiveScope(scope.id);
      };
      const onMouseEnter = () => {
        KeyCommandHandler._notifyScopeHoverOrFocus(scope, true);
      };
      el.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
      el.addEventListener('mouseenter', onMouseEnter, { passive: true });
      scope._containerListeners.push(
        { el, type: 'pointerdown', fn: onPointerDown, opts: { capture: true, passive: true } },
        { el, type: 'mouseenter', fn: onMouseEnter, opts: { passive: true } }
      );
    }

  static _notifyScopeHoverOrFocus(scope, active) {
      if (scope && typeof scope.onFocusChange === 'function') {
        try { scope.onFocusChange(Boolean(active)); } catch (e) {}
      }
    }

  static _ensureGlobalScopeBlurListener() {
      const state = this._getScopeState();
      if (state.docClickBound || typeof document === 'undefined') return;
      state.docClickBound = true;
      document.addEventListener('pointerdown', (e) => {
        const target = e.target;
        if (!target) return;
        if (target.closest && target.closest('.keyShortcutBox')) return;

        let matchedScopeId = null;
        for (const scope of state.scopes.values()) {
          if (scope.containers.some(c => c && c.isConnected && c.contains(target))) {
            matchedScopeId = scope.id;
            break;
          }
        }
        if (matchedScopeId !== state.activeScopeId) {
          this.setActiveScope(matchedScopeId);
        }
      }, { capture: true, passive: true });
    }

  static setActiveScope(scopeId) {
      const state = this._getScopeState();
      const prevId = state.activeScopeId;
      if (prevId === scopeId) return;

      if (prevId && state.scopes.has(prevId)) {
        const prevScope = state.scopes.get(prevId);
        this._exitTarget(prevScope);
        this._notifyScopeHoverOrFocus(prevScope, false);
      }

      state.activeScopeId = scopeId && state.scopes.has(scopeId) ? scopeId : null;
      if (state.activeScopeId) {
        const nextScope = state.scopes.get(state.activeScopeId);
        this._notifyScopeHoverOrFocus(nextScope, true);
      }
    }

  static getActiveScopeId() {
      return this._getScopeState().activeScopeId;
    }

  static getActiveScope() {
      const state = this._getScopeState();
      return state.activeScopeId ? (state.scopes.get(state.activeScopeId) || null) : null;
    }

  static _resolveActiveContext() {
      if (globalThis._cadPlanInstance?.aardvark?.isActive) {
        return null;
      }

      const state = this._getScopeState();
      const ae = typeof document !== 'undefined' ? document.activeElement : null;

      // 1. Prefer any unpaused scope whose container currently has hover or DOM focus
      let bestHovered = null;
      for (const scope of state.scopes.values()) {
        if (scope.paused || scope.commands.length === 0) continue;
        if (scope.isFocusedOrHovered()) {
          if (!bestHovered || scope.priority >= bestHovered.priority) {
            bestHovered = scope;
          }
        }
      }
      if (bestHovered) return bestHovered;

      // 2. Next, check the explicitly clicked/active scope if its container is still in the DOM
      if (state.activeScopeId && state.scopes.has(state.activeScopeId)) {
        const activeScope = state.scopes.get(state.activeScopeId);
        const anyConnected = activeScope.containers.length === 0 || activeScope.containers.some(c => c && c.isConnected);
        if (!activeScope.paused && activeScope.commands.length > 0 && anyConnected) {
          return activeScope;
        }
      }

      // 3. Fallback to the legacy global static commands only if not paused and not shadowed
      if (!this.isPaused && this.commands.length > 0) {
        return this;
      }

      return null;
    }

  static _addKeyCommandToTarget(target, name1, name2, description, commandFunc) {
      let item = this.makeTriggerAndLabel(name1);
      let found = false;
      for (let i = 0; i < target.commands.length; i++) {
        if (target.commands[i].key === item.key) {
          const origItem = target.commands[i];
          Object.assign(origItem, item);
          item = origItem;
          found = true;
          break;
        }
      }
      if (!found) target.commands.push(item);

      if (name2) {
        item.children = item.children || [];
        const childItem = this.makeTriggerAndLabel(name2);
        found = false;
        for (let i = 0; i < item.children.length; i++) {
          if (item.children[i].key === childItem.key) {
            const oldChild = item.children[i];
            Object.assign(oldChild, childItem);
            item = oldChild;
            found = true;
            break;
          }
        }
        if (!found) {
          item.children.push(childItem);
          item = childItem;
        }
      }
      item.desc = description;
      item.func = commandFunc;
    }

  static _processIntOnTarget(target, intKey, e) {
      if (intKey === 13) {
        if (typeof PopupBox !== 'undefined' && PopupBox.ok()) return true;
        if (target.pendingFirstItem) {
          this._exitTarget(target);
          target.pendingFirstItem = null;
        }
        if (this._processKeyOnTarget(target, 'ENTER')) return true;
      } else if (intKey === 27) {
        if (typeof PopupBox !== 'undefined' && PopupBox.cancel()) return true;
        if (this._exitTarget(target)) return true;
        if (this._processKeyOnTarget(target, 'ESCAPE')) return true;
      } else if (intKey === 32) {
        if (target.pendingFirstItem) {
          this._exitTarget(target);
          target.pendingFirstItem = null;
        }
        if (this._processKeyOnTarget(target, 'SPACE')) return true;
      }
      if (target.paused || (target === this && this.isPaused)) return false;
      const intKeyItem = target.intMap[intKey];
      if (intKeyItem) {
        intKeyItem.func(e);
        return true;
      }
      return false;
    }

  static _processKeyOnTarget(target, key) {
      if (target.pendingFirstItem) {
        const a = target.pendingFirstItem.children;
        this.markDisabled(a);
        for (let i = 0; i < a.length; i++) {
          const checkStatus = this.checkCommandForKey(a[i], key);
          if (checkStatus != null) {
            if (checkStatus.isDisabled) {
              const sl = this.elems.secondLevel;
              const tl = this.elems.topLevel;
              if (tl) tl.style.opacity = '0';
              if (sl) sl.style.opacity = '0';
              setTimeout(() => {
                if (tl && tl.parentNode) tl.parentNode.removeChild(tl);
                if (sl && sl.parentNode) sl.parentNode.removeChild(sl);
              }, 400);
              this.elems.topLevel = null;
              this.elems.secondLevel = null;
            } else {
              const ret = a[i].func('command', target.pendingFirstItem.key + key);
              if (a[i].numRange) {
                target.lastNumberCommand = {
                  parent: target.pendingFirstItem,
                  child: a[i],
                };
              }
              this.showSecondLevelCommandDone(i, ret);
            }
            target.pendingFirstItem = null;
            return true;
          }
        }
        this._exitTarget(target);
        target.pendingFirstItem = null;
      }

      if (/^[0-9]$/.test(key) && target.lastNumberCommand) {
        const lnc = target.lastNumberCommand;
        if (lnc.child.func('queryactive') !== false) {
          const ret = lnc.child.func('command', lnc.parent.key + key);
          if (ret) {
            const followup = typeof ret === 'string'
              ? ret
              : (ret.newKey ? ret.newKey + ' ' : '') + (ret.followup ? ret.followup : '');
            this.showFollowupBox(
              followup,
              window.innerWidth / 2,
              window.innerHeight / 2 + 80
            );
          }
          return true;
        }
      }

      const a = target.commands;
      for (let i = 0; i < a.length; i++) {
        if (this.checkCommandForKey(a[i], key)) {
          if (a[i].children) {
            const enabledCount = this.markDisabled(a[i].children);
            if (enabledCount) {
              target.pendingFirstItem = a[i];
              this.showTwoLevelCommand(a[i], target);
            }
            return true;
          } else {
            const enabledCount = this.markDisabled([a[i]]);
            if (enabledCount) {
              this.showTopLevelCommand(a[i], target);
              a[i].func('command', key);
            }
            return true;
          }
        }
      }
      return false;
    }

  static _exitTarget(target) {
      target.pendingFirstItem = null;
      if (this.elems.topLevel) {
        const tl = this.elems.topLevel;
        tl.style.transform = 'scale3d(2,2,1)';
        tl.style.opacity = '0';
        this.elems.topLevel = null;
        const sl = this.elems.secondLevel;
        this.elems.secondLevel = null;
        setTimeout(() => {
          if (tl.parentNode) tl.parentNode.removeChild(tl);
          if (sl) {
            sl.style.transform = 'scale3d(2,2,1)';
            sl.style.opacity = '0';
            setTimeout(() => {
              if (sl.parentNode) sl.parentNode.removeChild(sl);
            }, 150);
          }
        }, 150);
        return true;
      }
      return false;
    }
}
