/**
 * LabeledPointElement — Precision Named 3D CAD Point (A, B, C, ...)
 * -------------------------------------------------------------------
 * Renders a crisp screen-sized marker + floating label sprite ('A', 'B', ...)
 * directly in 3D space so Human and LLM can reference exact points & lines ('AB').
 * Natively snappable by TentativePointHandler, movable via SmartPlane / AccuDraw,
 * hideable (hidden points don't snap), and cleanly exported in Sketch JSON.
 */
class LabeledPointElement {
  constructor(point = [0, 0, 0], options = {}) {
    this.id = options.id || Math.random().toString(36).slice(2, 10);
    this.type = 'point';
    this.label = String(options.label || 'A');
    this.name = options.name || `Point ${this.label}`;
    this.author = options.author || 'user'; // 'user' | 'llm'
    this.color = options.color || (this.author === 'llm' ? '#ff5e7e' : '#00ffaa');
    this.opacity = options.opacity !== undefined ? Number(options.opacity) : 1.0;
    this.visible = options.visible !== false;
    this.isSelected = false;
    this.isTemporary = Boolean(options.isTemporary);

    this.point = Array.isArray(point) ? [Number(point[0]) || 0, Number(point[1]) || 0, Number(point[2]) || 0] : [0, 0, 0];
    this.points = [this.point];
    this.threejsObject = null;
    this._dotSprite = null;
    this._labelSprite = null;

    this.updateDimensions();
  }

  static nextLabel(existingElements = []) {
    const used = new Set(
      (existingElements || [])
        .filter(e => e && e.type === 'point' && e.label)
        .map(e => String(e.label).toUpperCase())
    );
    const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (let i = 0; i < alpha.length; i++) {
      if (!used.has(alpha[i])) return alpha[i];
    }
    let idx = 1;
    while (used.has(`P${idx}`)) idx++;
    return `P${idx}`;
  }

  updateDimensions() {
    const p = this.point;
    this.points = [this.point];
    this.min = [...p];
    this.max = [...p];
    this.center = [...p];
    this.centerPoint = [...p];
    this.size = [0, 0, 0];
    if (this.threejsObject) {
      this.threejsObject.position.set(p[0], p[1], p[2]);
    }
  }

  setPosition(pt) {
    if (!Array.isArray(pt) || pt.length < 3) return;
    this.point[0] = Number(pt[0]) || 0;
    this.point[1] = Number(pt[1]) || 0;
    this.point[2] = Number(pt[2]) || 0;
    this.updateDimensions();
  }

  setLabel(newLabel) {
    this.label = String(newLabel || 'A').trim() || 'A';
    this.name = `Point ${this.label}`;
    this._redrawSprites();
  }

  setColor(hex) {
    this.color = hex || '#00ffaa';
    this._redrawSprites();
  }

  _redrawSprites() {
    const THREE = globalThis.THREE;
    if (!THREE || !this.threejsObject) return;

    if (this._dotSprite?.material?.map) this._dotSprite.material.map.dispose();
    if (this._dotSprite?.material) this._dotSprite.material.dispose();
    if (this._labelSprite?.material?.map) this._labelSprite.material.map.dispose();
    if (this._labelSprite?.material) this._labelSprite.material.dispose();

    // 1. Crisp center crosshair/dot sprite (constant screen size)
    const dc = document.createElement('canvas');
    dc.width = 48; dc.height = 48;
    const dctx = dc.getContext('2d');
    dctx.clearRect(0, 0, 48, 48);
    dctx.strokeStyle = '#090d16';
    dctx.lineWidth = 6;
    dctx.beginPath();
    dctx.arc(24, 24, 12, 0, Math.PI * 2);
    dctx.stroke();
    dctx.fillStyle = this.color;
    dctx.beginPath();
    dctx.arc(24, 24, 10, 0, Math.PI * 2);
    dctx.fill();
    dctx.fillStyle = '#ffffff';
    dctx.beginPath();
    dctx.arc(24, 24, 3.5, 0, Math.PI * 2);
    dctx.fill();

    const dotTex = new THREE.CanvasTexture(dc);
    if ('SRGBColorSpace' in THREE) dotTex.colorSpace = THREE.SRGBColorSpace;
    const dotMat = new THREE.SpriteMaterial({
      map: dotTex,
      transparent: true,
      opacity: this.opacity,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
      toneMapped: false
    });
    if (!this._dotSprite) {
      this._dotSprite = new THREE.Sprite(dotMat);
      this._dotSprite.renderOrder = 60;
      this.threejsObject.add(this._dotSprite);
    } else {
      this._dotSprite.material = dotMat;
    }
    this._dotSprite.scale.set(0.022, 0.022, 1);

    // 2. Crisp floating label pill ('A', 'B', ...)
    const txt = this.label;
    const lc = document.createElement('canvas');
    const padX = 14;
    const fontPx = 28;
    const tmp = lc.getContext('2d');
    tmp.font = `800 ${fontPx}px ui-monospace, monospace`;
    const textW = Math.max(24, Math.ceil(tmp.measureText(txt).width));
    const w = Math.max(56, textW + padX * 2);
    const h = 44;
    lc.width = w;
    lc.height = h;
    const lctx = lc.getContext('2d');
    lctx.clearRect(0, 0, w, h);

    const r = 10;
    lctx.beginPath();
    lctx.moveTo(r, 2);
    lctx.lineTo(w - r, 2);
    lctx.quadraticCurveTo(w - 2, 2, w - 2, r);
    lctx.lineTo(w - 2, h - r);
    lctx.quadraticCurveTo(w - 2, h - 2, w - r, h - 2);
    lctx.lineTo(r, h - 2);
    lctx.quadraticCurveTo(2, h - 2, 2, h - r);
    lctx.lineTo(2, r);
    lctx.quadraticCurveTo(2, 2, r, 2);
    lctx.closePath();
    lctx.fillStyle = 'rgba(9, 13, 22, 0.90)';
    lctx.fill();
    lctx.lineWidth = 3;
    lctx.strokeStyle = this.color;
    lctx.stroke();

    lctx.fillStyle = this.color;
    lctx.font = `800 ${fontPx}px ui-monospace, monospace`;
    lctx.textAlign = 'center';
    lctx.textBaseline = 'middle';
    lctx.fillText(txt, w * 0.5, h * 0.53);

    const lblTex = new THREE.CanvasTexture(lc);
    if ('SRGBColorSpace' in THREE) lblTex.colorSpace = THREE.SRGBColorSpace;
    const lblMat = new THREE.SpriteMaterial({
      map: lblTex,
      transparent: true,
      opacity: this.opacity,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
      toneMapped: false
    });
    if (!this._labelSprite) {
      this._labelSprite = new THREE.Sprite(lblMat);
      this._labelSprite.center.set(-0.22, -0.22);
      this._labelSprite.renderOrder = 61;
      this.threejsObject.add(this._labelSprite);
    } else {
      this._labelSprite.material = lblMat;
    }
    const hNdc = 0.032;
    this._labelSprite.scale.set(hNdc * (w / h), hNdc, 1);
  }

  buildVisual(THREE) {
    if (!THREE) return null;
    if (this.threejsObject) return this.threejsObject;
    const grp = new THREE.Group();
    grp.name = `LabeledPoint_${this.label}`;
    grp.position.set(this.point[0], this.point[1], this.point[2]);
    grp.visible = this.visible;
    grp.userData.cadLayer = 'sketch';
    grp.userData.cadElementId = this.id;
    grp.userData.getSnapPoints = () => this.visible ? [{
      label: `Point ${this.label}`,
      kind: 'point',
      point: this.point.slice(),
      onMidline: Math.abs(this.point[0]) < 0.0002
    }] : [];

    this.threejsObject = grp;
    this._redrawSprites();
    return grp;
  }

  dispose() {
    if (this._dotSprite?.material?.map) this._dotSprite.material.map.dispose();
    if (this._dotSprite?.material) this._dotSprite.material.dispose();
    if (this._labelSprite?.material?.map) this._labelSprite.material.map.dispose();
    if (this._labelSprite?.material) this._labelSprite.material.dispose();
    this._dotSprite = null;
    this._labelSprite = null;
  }

  toJSON() {
    return {
      id: this.id,
      type: 'point',
      label: this.label,
      name: this.name,
      author: this.author,
      color: this.color,
      visible: this.visible,
      point: [...this.point]
    };
  }

  static fromJSON(data) {
    return new LabeledPointElement(data.point, {
      id: data.id,
      label: data.label,
      name: data.name,
      author: data.author || 'user',
      color: data.color,
      visible: data.visible !== false
    });
  }
}

globalThis.LabeledPointElement = LabeledPointElement;
if (typeof window !== 'undefined') window.LabeledPointElement = LabeledPointElement;
if (typeof module !== 'undefined' && module.exports) module.exports = LabeledPointElement;