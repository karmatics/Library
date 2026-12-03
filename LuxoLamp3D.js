// ============================================================================
// LuxoLamp3D - Standalone Articulated 2-Bone IK Desk Lamp
// Reusable across Workshop, Basic3D-forked apps (WorkshopLamp), and any
// Three.js scene. Provides FK posing, analytical 2-bone IK aiming, smooth
// target tracking, SpotLight control, and ScenePropKit registration.
// ============================================================================
class LuxoLamp3D {
  constructor(THREE, opts = {}) {
    this.THREE = THREE || globalThis.THREE;
    this.opts = opts || {};
    this.group = null;
    this.rig = null;
    this.isOn = opts.enabled !== false;
    this.trackingTarget = null;
    this.isTrackingPaused = false;
    this._disposables = [];
    this._createdLights = [];
  }

  static mountInto(appOrThree, parentGroup, opts = {}) {
    const THREE = appOrThree?.THREE || appOrThree || globalThis.THREE;
    if (!THREE) return null;
    const inst = new LuxoLamp3D(THREE, {
      ...opts,
      scene: opts.scene || appOrThree?.scene || null
    });
    inst.build(parentGroup, opts);
    return inst;
  }

  build(parentGroup = null, opts = {}) {
    const THREE = this.THREE;
    const pos = opts.position || [0, 0, 0];
    const yaw = opts.rotationY !== undefined ? opts.rotationY : 1.15;
    const extMats = opts.materials || null;
    const addEdges = opts.addEdges !== false;

    const lampGroup = new THREE.Group();
    lampGroup.name = opts.name || 'WorkshopLuxoRedLamp';
    lampGroup.position.set(pos[0], pos[1], pos[2]);
    lampGroup.rotation.y = yaw;

    const luxoRedMat = new THREE.MeshPhysicalMaterial({
      color: 0xd91c24,
      roughness: 0.24,
      metalness: 0.26,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12
    });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff3d6,
      emissive: 0xffbe66,
      emissiveIntensity: 2.2,
      roughness: 0.2
    });
    this._disposables.push(luxoRedMat, bulbMat);

    const makeFallbackMat = (hex, rough, metal) => {
      const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });
      this._disposables.push(m);
      return m;
    };

    const mats = {
      luxoRed: luxoRedMat,
      luxoBulb: bulbMat,
      darkMetal: extMats?.darkMetal || makeFallbackMat(0x282e36, 0.45, 0.58),
      steel: extMats?.steel || makeFallbackMat(0x6d7785, 0.38, 0.65),
      brass: extMats?.brass || makeFallbackMat(0xd4a448, 0.30, 0.78),
      copper: extMats?.copper || makeFallbackMat(0xa8643c, 0.36, 0.70),
      ceramicWhite: extMats?.ceramicWhite || makeFallbackMat(0xe8e4dc, 0.28, 0.04)
    };
    if (extMats) {
      extMats.luxoRed = luxoRedMat;
      extMats.luxoBulb = bulbMat;
    }

    const edgeMat = opts.edgeMaterial || new THREE.LineBasicMaterial({ color: 0x14181f, transparent: true, opacity: 0.68 });
    if (!opts.edgeMaterial) this._disposables.push(edgeMat);

    const addPart = (parent, geo, matKey, p = [0, 0, 0], rot = [0, 0, 0], partName = 'base', pOpts = {}) => {
      const mat = typeof matKey === 'string' ? mats[matKey] : matKey;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(p[0], p[1], p[2]);
      mesh.rotation.set(rot[0], rot[1], rot[2]);
      mesh.castShadow = pOpts.castShadow !== false;
      mesh.receiveShadow = pOpts.receiveShadow !== false;
      mesh.userData.workshopAction = 'luxoLamp';
      mesh.userData.luxoPart = partName;
      mesh.userData.architectural = true;
      mesh.userData.preserveMaterial = true;
      mesh.userData.originalMaterial = mat;
      this._disposables.push(geo);

      let line = null;
      if (addEdges && pOpts.noEdge !== true) {
        const eGeo = new THREE.EdgesGeometry(geo, 18);
        line = new THREE.LineSegments(eGeo, edgeMat);
        mesh.add(line);
        this._disposables.push(eGeo);
      }

      parent.add(mesh);
      if (typeof opts.onPartCreated === 'function') {
        opts.onPartCreated(mesh, line);
      }
      return mesh;
    };

    const box = (parent, w, h, d, mk, p, partName, rot = [0, 0, 0], pOpts = {}) =>
      addPart(parent, new THREE.BoxGeometry(w, h, d), mk, p, rot, partName, pOpts);

    const cyl = (parent, rt, rb, h, segs, mk, p, partName, rot = [0, 0, 0], pOpts = {}) =>
      addPart(parent, new THREE.CylinderGeometry(rt, rb, h, segs), mk, p, rot, partName, pOpts);

    // Weighted desktop base
    cyl(lampGroup, 0.105, 0.125, 0.026, 20, 'luxoRed', [0, 0.013, 0], 'base');
    cyl(lampGroup, 0.072, 0.095, 0.016, 18, 'darkMetal', [0, 0.032, 0], 'base');

    // Swivel turret
    const swivelGroup = new THREE.Group();
    swivelGroup.name = 'LuxoSwivel';
    swivelGroup.position.set(0, 0.040, 0);
    lampGroup.add(swivelGroup);
    cyl(swivelGroup, 0.024, 0.028, 0.038, 14, 'brass', [0, 0.018, 0], 'base');

    // Shoulder + lower parallel-bar arm
    const L1 = 0.28;
    const L2 = 0.27;
    const lowerArm = new THREE.Group();
    lowerArm.name = 'LuxoLowerArm';
    lowerArm.position.set(0, 0.036, 0);
    swivelGroup.add(lowerArm);
    cyl(lowerArm, 0.017, 0.017, 0.048, 12, 'brass', [0, 0, 0], 'lowerArm', [0, 0, Math.PI * 0.5]);
    box(lowerArm, 0.011, L1, 0.014, 'steel', [-0.014, L1 * 0.5, 0], 'lowerArm');
    box(lowerArm, 0.011, L1, 0.014, 'steel', [0.014, L1 * 0.5, 0], 'lowerArm');
    cyl(lowerArm, 0.008, 0.008, 0.16, 8, 'copper', [0, L1 * 0.5, -0.020], 'lowerArm');

    // Elbow + upper parallel-bar arm
    const upperArm = new THREE.Group();
    upperArm.name = 'LuxoUpperArm';
    upperArm.position.set(0, L1, 0);
    lowerArm.add(upperArm);
    cyl(upperArm, 0.017, 0.017, 0.048, 12, 'brass', [0, 0, 0], 'upperArm', [0, 0, Math.PI * 0.5]);
    box(upperArm, 0.010, L2, 0.013, 'steel', [-0.012, L2 * 0.5, 0], 'upperArm');
    box(upperArm, 0.010, L2, 0.013, 'steel', [0.012, L2 * 0.5, 0], 'upperArm');
    cyl(upperArm, 0.007, 0.007, 0.14, 8, 'copper', [0, L2 * 0.5, 0.018], 'upperArm');

    // Wrist + shade head
    const head = new THREE.Group();
    head.name = 'LuxoHead';
    head.position.set(0, L2, 0);
    upperArm.add(head);
    cyl(head, 0.016, 0.016, 0.044, 12, 'brass', [0, 0, 0], 'head', [0, 0, Math.PI * 0.5]);
    cyl(head, 0.020, 0.022, 0.036, 12, 'brass', [0, -0.012, 0], 'head');
    cyl(head, 0.032, 0.048, 0.055, 20, 'luxoRed', [0, -0.045, 0], 'head');
    cyl(head, 0.048, 0.115, 0.105, 24, 'luxoRed', [0, -0.125, 0], 'head');
    cyl(head, 0.042, 0.108, 0.085, 20, 'ceramicWhite', [0, -0.132, 0], 'head', [0, 0, 0], { noEdge: true, castShadow: false });
    addPart(head, new THREE.SphereGeometry(0.032, 14, 10), bulbMat, [0, -0.138, 0], [0, 0, 0], 'head', { noEdge: true, castShadow: false });

    const ringGeo = new THREE.TorusGeometry(0.125, 0.0045, 8, 32);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85, visible: false, toneMapped: false });
    this._disposables.push(ringGeo, ringMat);
    const selRing = new THREE.Mesh(ringGeo, ringMat);
    selRing.rotation.x = Math.PI * 0.5;
    selRing.position.set(0, -0.17, 0);
    selRing.raycast = () => {};
    head.add(selRing);

    let spot = null;
    if (opts.includeSpotLight !== false) {
      spot = new THREE.SpotLight(0xffe0b2, 1.55, 3.8, Math.PI * 0.30, 0.55, 1.25);
      spot.position.set(0, -0.08, 0);
      spot.target.position.set(0, -0.95, 0);
      spot.userData.baseIntensity = spot.intensity;
      spot.userData.isDeskLampLight = true;
      head.add(spot);
      head.add(spot.target);
      this._createdLights.push(spot, spot.target);
      if (typeof opts.onLightCreated === 'function') {
        opts.onLightCreated(spot, spot.target);
      }
    }

    this.group = lampGroup;
    this.rig = {
      group: lampGroup,
      swivelGroup,
      lowerArm,
      upperArm,
      head,
      bulbMat,
      spot,
      selRingMat: ringMat,
      L1,
      L2,
      state: {
        swivel: 0.0,
        shoulder: -0.36,
        elbow: 1.22,
        headPitch: -1.24,
        headRoll: 0.0
      },
      defaults: {
        swivel: 0.0,
        shoulder: -0.36,
        elbow: 1.22,
        headPitch: -1.24,
        headRoll: 0.0
      }
    };

    if (typeof globalThis.ScenePropKit !== 'undefined') {
      globalThis.ScenePropKit.registerProp(lampGroup, {
        id: 'luxo_lamp',
        label: 'Articulated Red Luxo Lamp',
        forceDefault: true,
        accuDrawHints: {
          defaultPlane: 'top',
          planeBias: { y: 0.65 },
          gravityAware: true,
          topUpOnSurface: true,
          groundY: 0.0
        }
      });
    } else {
      lampGroup.userData.isRoomPropRoot = true;
      lampGroup.userData.roomPropId = 'luxo_lamp';
      lampGroup.userData.roomPropLabel = 'Articulated Red Luxo Lamp';
    }

    this.pose(this.rig.state);
    this.setOn(opts.enabled !== false);
    if (parentGroup) parentGroup.add(lampGroup);
    return lampGroup;
  }

  getObject3D() {
    return this.group;
  }

  getRig() {
    return this.rig;
  }

  pose(patch = {}) {
    const rig = this.rig;
    if (!rig) return null;
    const s = rig.state;
    if (patch.swivel !== undefined) s.swivel = Math.max(-Math.PI, Math.min(Math.PI, Number(patch.swivel)));
    if (patch.shoulder !== undefined) s.shoulder = Math.max(-1.15, Math.min(1.05, Number(patch.shoulder)));
    if (patch.elbow !== undefined) s.elbow = Math.max(0.22, Math.min(2.35, Number(patch.elbow)));
    if (patch.headPitch !== undefined) s.headPitch = Math.max(-2.45, Math.min(0.65, Number(patch.headPitch)));
    if (patch.headRoll !== undefined) s.headRoll = Math.max(-0.85, Math.min(0.85, Number(patch.headRoll)));

    rig.swivelGroup.rotation.y = s.swivel;
    rig.lowerArm.rotation.x = s.shoulder;
    rig.upperArm.rotation.x = s.elbow;
    rig.head.rotation.set(s.headPitch, 0, s.headRoll, 'XZY');
    rig.group.updateMatrixWorld(true);
    return { ...s };
  }

  solveIK(worldTarget, opts = {}) {
    const rig = this.rig;
    const THREE = this.THREE;
    if (!rig || !THREE || !worldTarget) return null;

    rig.group.updateMatrixWorld(true);
    const localPt = rig.group.worldToLocal(worldTarget.clone());
    const horiz = Math.hypot(localPt.x, localPt.z);
    let swivel = rig.state.swivel;
    if (horiz > 0.03) {
      swivel = Math.atan2(localPt.x, localPt.z);
    }

    const rRaw = Math.max(0.05, horiz);
    const yRaw = Math.max(-0.04, localPt.y - 0.076);
    const L1 = rig.L1;
    const L2 = rig.L2;
    const maxReach = L1 + L2 - 0.025;
    const minReach = 0.11;
    const d = Math.max(minReach, Math.min(maxReach, Math.hypot(rRaw, yRaw)));

    const scale = d / Math.max(1e-5, Math.hypot(rRaw, yRaw));
    const r = rRaw * scale;
    const y = yRaw * scale;

    const cosElbow = Math.max(-0.98, Math.min(0.98, (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2)));
    const elbow = Math.acos(cosElbow);
    const alpha = Math.atan2(L2 * Math.sin(elbow), L1 + L2 * Math.cos(elbow));
    const baseAngle = Math.atan2(r, y);
    const shoulder = baseAngle - alpha;

    const desiredGlobalTilt = opts.desiredGlobalTilt !== undefined ? opts.desiredGlobalTilt : -0.38;
    const headPitch = desiredGlobalTilt - (shoulder + elbow);

    return this.pose({ swivel, shoulder, elbow, headPitch });
  }

  setOn(on) {
    this.isOn = Boolean(on);
    if (this.rig?.bulbMat) {
      this.rig.bulbMat.emissiveIntensity = this.isOn ? 2.2 : 0.04;
    }
    if (this.rig?.spot) {
      this.rig.spot.intensity = this.isOn ? (this.rig.spot.userData.baseIntensity || 1.35) : 0.0;
    }
  }

  trackObject(targetObj, dtSec = 0.016) {
    if (!targetObj || !this.rig || this.isTrackingPaused) return false;
    const THREE = this.THREE;
    targetObj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(targetObj);
    const ctr = box.isEmpty() ? targetObj.position.clone() : box.getCenter(new THREE.Vector3());

    const baseW = new THREE.Vector3();
    this.rig.group.getWorldPosition(baseW);
    const dir = ctr.clone().sub(baseW);
    dir.y = 0;
    if (dir.lengthSq() > 1e-4) dir.normalize();

    const aimTarget = baseW.clone().addScaledVector(dir, Math.min(0.46, Math.max(0.24, baseW.distanceTo(ctr) * 0.45)));
    aimTarget.y = Math.max(1.12, ctr.y + 0.24);

    const prev = { ...this.rig.state };
    const next = this.solveIK(aimTarget, { desiredGlobalTilt: -0.52 });
    if (next) {
      const k = Math.min(1.0, dtSec * 8.0);
      const lerpAngle = (a, b) => {
        let diff = b - a;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        return a + diff * k;
      };
      this.pose({
        swivel: lerpAngle(prev.swivel, next.swivel),
        shoulder: prev.shoulder + (next.shoulder - prev.shoulder) * k,
        elbow: prev.elbow + (next.elbow - prev.elbow) * k,
        headPitch: prev.headPitch + (next.headPitch - prev.headPitch) * k
      });
      return true;
    }
    return false;
  }

  update(dtSec = 0.016) {
    if (this.trackingTarget) {
      this.trackObject(this.trackingTarget, dtSec);
    }
  }

  dispose() {
    if (this.group && this.group.parent) {
      this.group.parent.remove(this.group);
    }
    for (const d of this._disposables) {
      try { d.dispose(); } catch (e) {}
    }
    this._disposables = [];
    this._createdLights = [];
    this.group = null;
    this.rig = null;
  }
}

globalThis.LuxoLamp3D = LuxoLamp3D;
if (typeof window !== 'undefined') window.LuxoLamp3D = LuxoLamp3D;
if (typeof module !== 'undefined' && module.exports) module.exports = LuxoLamp3D;