// [LUNO-PARTIAL: skeleton (85 shown, 0 omitted) — pull remaining via application/luno-request]
class LatticeSurface {
  static h(tag, props = {}, ...kids) { /* omitted */ }

  constructor(container, lattice, policy, opts = {}) { /* omitted */ }

  _injectStyles() { /* omitted */ }

  _build() { /* omitted */ }

  requestRender() { /* omitted */ }

  _head() { /* omitted */ }

  render() { /* omitted */ }

  _parseKey(key) { /* omitted */ }

  _applySel() { /* omitted */ }

  _renderTouchBar() { /* omitted */ }

  _pick(el, e, explicitJoint = undefined) { /* omitted */ }

  _pickJoint(j) { /* omitted */ }

  _commitTyping() { /* omitted */ }

  _move(dir) { /* omitted */ }

  _toggleCap() { /* omitted */ }

  _handleKey(e) { /* omitted */ }

  _onClick(e) { /* omitted */ }

  _onPaste(e) { /* omitted */ }

  toggleRawEdit() { /* omitted */ }

  enterRawEdit() { /* omitted */ }

  exitRawEdit() { /* omitted */ }

  _closePopover() { /* omitted */ }

  _ago(t) { /* omitted */ }

  _syncPopover() { /* omitted */ }

  _buildChoicePopover({ choice }) { /* omitted */ }

  _openRulePopover(w) { /* omitted */ }

  _place(rect) { /* omitted */ }

  getText() { /* omitted */ }

  destroy() { /* omitted */ }

  _applyHoverAndPreview() { /* omitted */ }

  setHoverLock(locked, lockedTarget = null) { /* omitted */ }

  setSplicePreview(keys = []) { /* omitted */ }

  showTentativePopup(text, opts = {}) { /* omitted */ }

  hideTentativePopup() { /* omitted */ }

  _syncTentativePopup() { /* omitted */ }

  toggleBoldSelected() { /* omitted */ }

  _syncMoveBanner() { /* omitted */ }

  _clearStagedMove() { /* omitted */ }

  setListeningDock(listening) { /* omitted */ }

  _scheduleBeamUpdate() { /* omitted */ }

  _renderSmoothBeam() { /* omitted */ }

  queueGlideCommit(key, fromRect, text) { /* omitted */ }

  _runGlideAnimation(spanEl, pending) { /* omitted */ }

  _smoothScrollToBottom(force = false) { /* omitted */ }

  _onCopy(e) { /* omitted */ }

  _getWriteHeadTargetWord() { /* omitted */ }

  _getSelectionRangeWords() { /* omitted */ }

  applyAppearance(cfg = null) { /* omitted */ }

  _syncPasteDock() { /* omitted */ }

  _insertBufferedPaste(id) { /* omitted */ }

  _previewBufferedPaste(item) { /* omitted */ }

  getExportText() { /* omitted */ }

  setDragMoveMode(enabled) { /* omitted */ }

  setWheelSelectMode(enabled) { /* omitted */ }

  setSoftRange(startWk, endWk, anchorWk = null) { /* omitted */ }

  getSoftRangeElements() { /* omitted */ }

  _rollSoftRange(deltaY) { /* omitted */ }

  static installAutoDialogGuard() { /* omitted */ }

  getPreviewRangeElements() { /* omitted */ }

  static _flashSvgError(msg) { /* omitted */ }

  _ensureOverlaySvg() { /* omitted */ }

  getHudMode() { /* omitted */ }

  setHudMode(mode) { /* omitted */ }

  setFlyoverInterim(text) { /* omitted */ }

  focus() { /* omitted */ }

  _moveVertical(dir) { /* omitted */ }

  _onCut(e) { /* omitted */ }

  async getExportTextAsync(timeoutMs = 700) { /* omitted */ }

  setListening(listening) { /* omitted */ }

  setChoicePreview(preview) { /* omitted */ }

  getChoicePreviewElements() { /* omitted */ }

  _computeChoiceAltSpan(choice, alt, clickedWk) { /* omitted */ }

  _historyKey() { /* omitted */ }

  getDraftHistory() { /* omitted */ }

  pushDraftHistory(text, reason = 'cleared') { /* omitted */ }

  restoreDraft(text, opts = {}) { /* omitted */ }

  syncRestoreBar() { /* omitted */ }

  openPreviousPopover(anchorEl) { /* omitted */ }

  closePreviousPopover() { /* omitted */ }

  cancelCopyClearCountdown(flashKept = false) { /* omitted */ }

  async startCopyClearCountdown(btn, opts = {}) { /* omitted */ }

  _findNeighborJoint(wEl, dir) { /* omitted */ }

  _resolvePointerIntent(e, opts = {}) { /* omitted */ }

  _playWordReflow(moved) { /* omitted */ }

  _cancelWordReflow() { /* omitted */ }
}