/**
 * DrawLabeledPointCommand — Drop Named CAD Points (A, B, C, ...) in 3D
 */
class DrawLabeledPointCommand {
  constructor(baseController) {
    this.base = baseController;
    this.allowSelfSnap = false;
    this.autoIncrement = true;
    this.nextCustomLabel = '';
  }

  onPoint(data) {
    if (!data) return;
    if (data.mode === 'click') {
      this.onMouseDown(data);
    }
  }

  onMouseDown(data) {
    const { point, event } = data;
    if ((event && event.button !== 0) || !point) return;

    if (this.base.floatingOrigin) {
      this.base.setOrigin(point);
    }

    const label = (!this.autoIncrement && this.nextCustomLabel.trim())
      ? this.nextCustomLabel.trim()
      : globalThis.LabeledPointElement.nextLabel(this.base.cadElements);

    const el = new globalThis.LabeledPointElement(point.slice(), {
      label,
      author: 'user',
      color: this.base.currentColor || '#00ffaa'
    });

    const obj = el.buildVisual(globalThis.THREE);
    if (obj && this.base.view?.scene) {
      this.base.view.scene.add(obj);
    }
    this.base.cadElements.push(el);
    this.base.refreshMousePosition?.();
  }

  getCommandSettings() {
    return [
      {
        id: 'autoIncrement',
        label: 'Auto-Label (A, B, C...)',
        type: 'checkbox',
        value: this.autoIncrement,
        callback: (checked) => { this.autoIncrement = Boolean(checked); }
      }
    ];
  }

  reset() {}
  dispose() {}
}

globalThis.DrawLabeledPointCommand = DrawLabeledPointCommand;
if (typeof window !== 'undefined') window.DrawLabeledPointCommand = DrawLabeledPointCommand;
if (typeof module !== 'undefined' && module.exports) module.exports = DrawLabeledPointCommand;