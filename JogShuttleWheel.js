class JogShuttleWheel {

  static get DEFAULT_PARAMS() {
      return {
        outerRadius: 45.0,
        centerHeight: 10.8,
        edgeHeight: 7.6,
        skirtHeight: 6.2,
        rimFillet: 1.0,
        domePower: 2.0,

        spokeCount: 20,
        cutoutInnerRadius: 34.5,
        cutoutDepth: 1.45,
        outerSpokeDuty: 0.21,
        cutoutDraftWidth: 0.18,
        cutoutOuterBevel: 0.15,

        innerSpokeCount: 8,
        innerSpokeInnerRadius: 24.5,
        innerSpokeOuterRadius: 32.0,
        innerSpokeHeight: 1.05,
        innerSpokeDuty: 0.16,
        innerSpokePhase: 0.0,
        innerSpokeBevel: 0.45,
        omitInnerSpokeAtCup: true,

        thumbCupCenterRadius: 19.5,
        thumbCupRadius: 10.5,
        thumbCupDepth: 2.5,
        thumbCupAngleDeg: 315.0,
        thumbCupLipFillet: 0.45,

        wallThickness: 3.0,
        undersideRecess: 2.0
      };
    }

  static sanitizeParams(raw = {}) {
      const d = JogShuttleWheel.DEFAULT_PARAMS;
      const p = Object.assign({}, d, raw || {});

      p.outerRadius = Math.max(15, Math.min(120, Number(p.outerRadius) || d.outerRadius));
      p.rimFillet = Math.max(0.15, Math.min(p.outerRadius * 0.25, Number(p.rimFillet) || d.rimFillet));
      p.centerHeight = Math.max(3, Math.min(40, Number(p.centerHeight) || d.centerHeight));
      p.edgeHeight = Math.max(1.5, Math.min(p.centerHeight, Number(p.edgeHeight) || d.edgeHeight));
      p.skirtHeight = Math.max(0.5, Math.min(p.edgeHeight - 0.1, Number(p.skirtHeight) || d.skirtHeight));
      p.domePower = Math.max(1.2, Math.min(4.0, Number(p.domePower) || d.domePower));

      p.spokeCount = Math.max(4, Math.min(48, Math.round(Number(p.spokeCount) || d.spokeCount)));
      p.cutoutInnerRadius = Math.max(
        4,
        Math.min(p.outerRadius - p.rimFillet - 1.5, Number(p.cutoutInnerRadius) || d.cutoutInnerRadius)
      );
      p.cutoutDepth = Math.max(0.0, Math.min(p.skirtHeight - 0.3, Number(p.cutoutDepth) || 0));
      p.outerSpokeDuty = Math.max(0.06, Math.min(0.85, Number(p.outerSpokeDuty) || d.outerSpokeDuty));
      p.cutoutDraftWidth = Math.max(0.05, Math.min(3.5, Number(p.cutoutDraftWidth) || d.cutoutDraftWidth));
      p.cutoutOuterBevel = Math.max(0.05, Math.min(2.0, Number(p.cutoutOuterBevel) || d.cutoutOuterBevel));

      p.innerSpokeCount = Math.max(2, Math.min(48, Math.round(Number(p.innerSpokeCount) || d.innerSpokeCount)));
      p.innerSpokeInnerRadius = Math.max(3, Math.min(p.outerRadius - 4, Number(p.innerSpokeInnerRadius) || d.innerSpokeInnerRadius));
      p.innerSpokeOuterRadius = Math.max(
        p.innerSpokeInnerRadius + 1.0,
        Math.min(p.outerRadius - p.rimFillet, Number(p.innerSpokeOuterRadius) || d.innerSpokeOuterRadius)
      );
      p.innerSpokeHeight = Math.max(0.0, Math.min(6.0, Number(p.innerSpokeHeight) || 0));
      p.innerSpokeDuty = Math.max(0.05, Math.min(0.80, Number(p.innerSpokeDuty) || d.innerSpokeDuty));
      p.innerSpokePhase = Math.max(0.0, Math.min(1.0, Number(p.innerSpokePhase) || 0));
      p.innerSpokeBevel = Math.max(0.10, Math.min(2.0, Number(p.innerSpokeBevel) || d.innerSpokeBevel));
      p.omitInnerSpokeAtCup = p.omitInnerSpokeAtCup !== false;

      p.thumbCupRadius = Math.max(1.5, Math.min(p.outerRadius * 0.5, Number(p.thumbCupRadius) || d.thumbCupRadius));
      p.thumbCupCenterRadius = Math.max(0.0, Math.min(p.cutoutInnerRadius - 1.5, Number(p.thumbCupCenterRadius) || 0));
      p.thumbCupDepth = Math.max(0.0, Math.min(p.edgeHeight - 1.0, Number(p.thumbCupDepth) || 0));
      p.thumbCupAngleDeg = Number(p.thumbCupAngleDeg) || 0;
      p.thumbCupLipFillet = Math.max(0.15, Math.min(p.thumbCupRadius * 0.5, Number(p.thumbCupLipFillet) || d.thumbCupLipFillet));

      p.wallThickness = Math.max(1.0, Math.min(p.outerRadius * 0.3, Number(p.wallThickness) || d.wallThickness));
      p.undersideRecess = Math.max(0.0, Math.min(p.skirtHeight * 0.6, Number(p.undersideRecess) || d.undersideRecess));

      return p;
    }
  static _smoothstep(edge0, edge1, x) {
    if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  static evalOrangeTopY(r, p) {
    const rDome = Math.max(1, p.outerRadius - p.rimFillet);
    if (r <= rDome) {
      const t = Math.max(0, r / rDome);
      return p.edgeHeight + (p.centerHeight - p.edgeHeight) * (1 - Math.pow(t, p.domePower));
    }
    const u = Math.min(1, Math.max(0, (r - rDome) / p.rimFillet));
    const s0 = -p.domePower * (p.centerHeight - p.edgeHeight) / rDome;
    return (
      p.skirtHeight +
      (p.edgeHeight - p.skirtHeight) * Math.cos((Math.PI * 0.5) * u) +
      (Math.PI * 0.5) * s0 * p.rimFillet * u * (1 - u) * (1 - u)
    );
  }

  static evalThumbCupDrop(x, z, p) {
    if (p.thumbCupDepth <= 0.001) return 0;
    const ang = (p.thumbCupAngleDeg * Math.PI) / 180;
    const cx = p.thumbCupCenterRadius * Math.cos(ang);
    const cz = p.thumbCupCenterRadius * Math.sin(ang);
    const dx = x - cx;
    const dz = z - cz;
    const d = Math.sqrt(dx * dx + dz * dz);

    const R = p.thumbCupRadius;
    const w = Math.min(p.thumbCupLipFillet, R * 0.65);
    const d0 = R - w;
    const d1 = R + w;

    if (d >= d1) return 0;

    let factor;
    if (d <= d0) {
      factor = 1 - (d / R) * (d / R);
    } else {
      const v0 = 1 - (d0 / R) * (d0 / R);
      const m0 = (-2 * d0) / (R * R);
      const span = d1 - d0;
      const t = (d - d0) / span;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      factor = Math.max(0, h00 * v0 + h10 * span * m0);
    }

    return p.thumbCupDepth * factor;
  }

  static evalInnerSpokeArch(r, p) {
    const r0 = p.innerSpokeInnerRadius;
    const r1 = p.innerSpokeOuterRadius;
    if (r <= r0 || r >= r1 || p.innerSpokeHeight <= 0.001) return 0;
    const span = r1 - r0;
    const u = (r - r0) / span;
    const endBlend = Math.min(0.28, Math.max(0.08, p.innerSpokeBevel * 1.4 / span));
    const rise = JogShuttleWheel._smoothstep(0, endBlend, u);
    const fall = 1 - JogShuttleWheel._smoothstep(1 - endBlend, 1, u);
    const arch = 0.88 + 0.12 * Math.sin(Math.PI * u);
    return p.innerSpokeHeight * rise * fall * arch;
  }

  static _buildThetaGrid(p) {
      const N = p.spokeCount;
      const period = (Math.PI * 2) / N;
      const halfPeriod = period * 0.5;
      const alphaSpoke = 0.5 * p.outerSpokeDuty * period;
      const rMid = 0.5 * (p.cutoutInnerRadius + p.outerRadius);
      const maxWall = Math.max(0.001, Math.min(alphaSpoke, halfPeriod - alphaSpoke) * 0.45);
      const alphaWall = Math.min(p.cutoutDraftWidth / Math.max(1, rMid), maxWall);

      const a0 = Math.max(0.0005, alphaSpoke);
      const a1 = Math.min(halfPeriod - 0.0005, alphaSpoke + alphaWall);

      const nSpokeHalf = Math.max(2, Math.round(3 * (18 / N)));
      const nWall = p.cutoutDraftWidth > 0.35 ? 2 : 1;
      const nCutout = Math.max(4, Math.round(6 * (18 / N)));

      const periodAngles = [];
      for (let i = 0; i < nSpokeHalf; i++) {
        periodAngles.push((i / nSpokeHalf) * a0);
      }
      for (let i = 0; i < nWall; i++) {
        periodAngles.push(a0 + (i / nWall) * (a1 - a0));
      }
      for (let i = 0; i < nCutout; i++) {
        const t = i / nCutout;
        const ang = a1 + t * ((period - a1) - a1);
        periodAngles.push(ang);
      }
      for (let i = 0; i < nWall; i++) {
        periodAngles.push((period - a1) + (i / nWall) * (a1 - a0));
      }
      for (let i = 0; i < nSpokeHalf; i++) {
        periodAngles.push((period - a0) + (i / nSpokeHalf) * a0);
      }

      const thetas = [];
      const cutoutK = [];
      for (let s = 0; s < N; s++) {
        const base = s * period;
        for (let q = 0; q < periodAngles.length; q++) {
          const local = periodAngles[q];
          thetas.push(base + local);
          const distFromSpokeCenter = Math.min(local, period - local);
          let k = 0;
          if (distFromSpokeCenter >= a1) k = 1;
          else if (distFromSpokeCenter > a0) {
            k = JogShuttleWheel._smoothstep(a0, a1, distFromSpokeCenter);
          }
          cutoutK.push(k);
        }
      }

      return { thetas, cutoutK };
    }

  static _buildRadialRings(p) {
      const R = p.outerRadius;
      const rDome = Math.max(2, R - p.rimFillet);
      const stepW = Math.min(p.cutoutDraftWidth, Math.max(0.08, (rDome - p.cutoutInnerRadius) * 0.45));
      const rStep0 = Math.max(2, p.cutoutInnerRadius - stepW * 0.5);
      const rStep1 = Math.min(rDome - 0.5, p.cutoutInnerRadius + stepW * 0.5);

      const rings = [];
      const domeSteps = 44;
      for (let i = 1; i <= domeSteps; i++) {
        const r = (i / domeSteps) * rStep0;
        rings.push({ kind: 'dome', r, s: 0 });
      }

      const stepSub = p.cutoutDraftWidth > 0.35 ? 3 : 2;
      for (let i = 1; i <= stepSub; i++) {
        const t = i / stepSub;
        const r = rStep0 + t * (rStep1 - rStep0);
        const s = JogShuttleWheel._smoothstep(0, 1, t);
        rings.push({ kind: 'step', r, s });
      }

      const outerSpanSteps = 12;
      for (let i = 1; i <= outerSpanSteps; i++) {
        const t = i / outerSpanSteps;
        const r = rStep1 + t * (rDome - rStep1);
        rings.push({ kind: 'outer', r, s: 1 });
      }

      const filletSteps = 5;
      for (let i = 1; i <= filletSteps; i++) {
        const u = i / filletSteps;
        rings.push({ kind: 'fillet', u, s: 1 });
      }

      const skirtSteps = 2;
      for (let i = 1; i <= skirtSteps; i++) {
        const v = i / skirtSteps;
        rings.push({ kind: 'skirt', v, s: 1 });
      }

      const innerWallR = Math.max(2, R - p.wallThickness);
      rings.push({ kind: 'bottom', r: innerWallR });
      rings.push({ kind: 'bottom', r: Math.max(1.5, innerWallR - 0.5), y: p.undersideRecess });
      rings.push({ kind: 'bottom', r: Math.max(0.8, innerWallR * 0.45), y: p.undersideRecess });

      return rings;
    }
  static buildWheelBodyGeometry(THREE, rawParams) {
    const p = JogShuttleWheel.sanitizeParams(rawParams);
    const { thetas, cutoutK } = JogShuttleWheel._buildThetaGrid(p);
    const rings = JogShuttleWheel._buildRadialRings(p);

    const M = thetas.length;
    const nRings = rings.length;
    const totalVerts = 1 + nRings * M + 1;
    const positions = new Float32Array(totalVerts * 3);

    const R = p.outerRadius;
    const rDome = Math.max(2, R - p.rimFillet);
    const rCutBevel = Math.min(p.cutoutOuterBevel, p.rimFillet, 2.0);
    const rCutDome = R - rCutBevel;

    // Top center pole (index 0)
    const centerCupDrop = JogShuttleWheel.evalThumbCupDrop(0, 0, p);
    positions[0] = 0;
    positions[1] = p.centerHeight - centerCupDrop;
    positions[2] = 0;

    for (let ri = 0; ri < nRings; ri++) {
      const ring = rings[ri];
      const baseIdx = 1 + ri * M;

      for (let j = 0; j < M; j++) {
        const theta = thetas[j];
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const k = cutoutK[j];
        const c = (ring.s || 0) * k;

        let rPos = 0;
        let yPos = 0;

        if (ring.kind === 'dome' || ring.kind === 'step' || ring.kind === 'outer') {
          rPos = ring.r;
          const x = rPos * cosT;
          const z = rPos * sinT;
          const yOrange = JogShuttleWheel.evalOrangeTopY(rPos, p);
          const yCut = Math.max(0.6, yOrange - p.cutoutDepth);
          const cupFade = ring.kind === 'dome' ? 1 : (1 - c);
          const cupDrop = JogShuttleWheel.evalThumbCupDrop(x, z, p) * cupFade;
          yPos = (yOrange * (1 - c) + yCut * c) - cupDrop;
        } else if (ring.kind === 'fillet') {
          const u = ring.u;
          const rSpoke = rDome + p.rimFillet * Math.sin((Math.PI * 0.5) * u);
          const ySpoke = JogShuttleWheel.evalOrangeTopY(rSpoke, p);

          const rCut = rCutDome + rCutBevel * Math.sin((Math.PI * 0.5) * u);
          const yCutTop = Math.max(0.6, JogShuttleWheel.evalOrangeTopY(rCutDome, p) - p.cutoutDepth);
          const yCutBase = Math.max(0.35, yCutTop - rCutBevel);
          const yCut = yCutBase + (yCutTop - yCutBase) * Math.cos((Math.PI * 0.5) * u);

          rPos = rSpoke * (1 - c) + rCut * c;
          yPos = ySpoke * (1 - c) + yCut * c;
        } else if (ring.kind === 'skirt') {
          const v = ring.v;
          rPos = R;
          const yCutTop = Math.max(0.6, JogShuttleWheel.evalOrangeTopY(rCutDome, p) - p.cutoutDepth);
          const yCutBase = Math.max(0.35, yCutTop - rCutBevel);
          const yTop = p.skirtHeight * (1 - c) + yCutBase * c;
          yPos = yTop * (1 - v);
        } else if (ring.kind === 'bottom') {
          rPos = ring.r;
          yPos = ring.y || 0;
        }

        const idx3 = (baseIdx + j) * 3;
        positions[idx3] = rPos * cosT;
        positions[idx3 + 1] = yPos;
        positions[idx3 + 2] = rPos * sinT;
      }
    }

    // Bottom center pole (last vertex)
    const botCenterIdx = totalVerts - 1;
    positions[botCenterIdx * 3] = 0;
    positions[botCenterIdx * 3 + 1] = p.undersideRecess;
    positions[botCenterIdx * 3 + 2] = 0;

    const indices = [];
    // Top center fan
    for (let j = 0; j < M; j++) {
      const jNext = (j + 1) % M;
      indices.push(0, 1 + jNext, 1 + j);
    }

    // Ring-to-ring quads
    for (let ri = 0; ri < nRings - 1; ri++) {
      const rowA = 1 + ri * M;
      const rowB = 1 + (ri + 1) * M;
      for (let j = 0; j < M; j++) {
        const jNext = (j + 1) % M;
        const a = rowA + j;
        const b = rowB + j;
        const c = rowB + jNext;
        const d = rowA + jNext;
        indices.push(a, d, b);
        indices.push(d, c, b);
      }
    }

    // Bottom center fan (faces downward -Y)
    const lastRow = 1 + (nRings - 1) * M;
    for (let j = 0; j < M; j++) {
      const jNext = (j + 1) % M;
      indices.push(botCenterIdx, lastRow + j, lastRow + jNext);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    return geom;
  }

  static buildInnerSpokesGeometry(THREE, rawParams) {
      const p = JogShuttleWheel.sanitizeParams(rawParams);
      if (p.innerSpokeHeight <= 0.01) return null;

      const N = p.innerSpokeCount;
      const period = (Math.PI * 2) / N;
      const r0 = p.innerSpokeInnerRadius;
      const r1 = p.innerSpokeOuterRadius;
      const rMid = 0.5 * (r0 + r1);

      const halfWidthAngle = 0.5 * p.innerSpokeDuty * period;
      const bevelAngle = Math.min(p.innerSpokeBevel / Math.max(1, rMid), halfWidthAngle * 0.45);
      const phaseAngle = p.innerSpokePhase * period;

      let skipIndex = -1;
      if (p.omitInnerSpokeAtCup && p.thumbCupDepth > 0.01) {
        const cupAngle = (p.thumbCupAngleDeg * Math.PI) / 180;
        let bestDiff = Infinity;
        for (let s = 0; s < N; s++) {
          const ang = s * period + phaseAngle;
          const diff = Math.abs(Math.atan2(Math.sin(ang - cupAngle), Math.cos(ang - cupAngle)));
          if (diff < bestDiff) {
            bestDiff = diff;
            skipIndex = s;
          }
        }
        if (bestDiff > period * 0.65) {
          skipIndex = -1;
        }
      }

      const crossProf = [
        { angFrac: -1.0, topFrac: -0.25 },
        { angFrac: -1.0, topFrac: 0.0 },
        { angFrac: -1.0 + bevelAngle / halfWidthAngle, topFrac: 0.88 },
        { angFrac: -0.35, topFrac: 0.99 },
        { angFrac: 0.0, topFrac: 1.0 },
        { angFrac: 0.35, topFrac: 0.99 },
        { angFrac: 1.0 - bevelAngle / halfWidthAngle, topFrac: 0.88 },
        { angFrac: 1.0, topFrac: 0.0 },
        { angFrac: 1.0, topFrac: -0.25 }
      ];

      const nRad = 18;
      const nCross = crossProf.length;
      const positions = [];
      const indices = [];

      for (let s = 0; s < N; s++) {
        if (s === skipIndex) continue;

        const centerAng = s * period + phaseAngle;
        const baseVertexOffset = positions.length / 3;

        for (let ri = 0; ri <= nRad; ri++) {
          const u = ri / nRad;
          const r = r0 + u * (r1 - r0);
          const yOrange = JogShuttleWheel.evalOrangeTopY(r, p);
          const archH = JogShuttleWheel.evalInnerSpokeArch(r, p);

          for (let ci = 0; ci < nCross; ci++) {
            const cp = crossProf[ci];
            const theta = centerAng + cp.angFrac * halfWidthAngle;
            const x = r * Math.cos(theta);
            const z = r * Math.sin(theta);

            const cupDrop = JogShuttleWheel.evalThumbCupDrop(x, z, p);
            const yBase = yOrange - cupDrop;
            const y = cp.topFrac >= 0
              ? yBase + archH * cp.topFrac
              : yBase + cp.topFrac * Math.max(0.25, p.innerSpokeHeight * 0.25);

            positions.push(x, y, z);
          }
        }

        for (let ri = 0; ri < nRad; ri++) {
          for (let ci = 0; ci < nCross - 1; ci++) {
            const a = baseVertexOffset + ri * nCross + ci;
            const b = baseVertexOffset + (ri + 1) * nCross + ci;
            const c = baseVertexOffset + (ri + 1) * nCross + (ci + 1);
            const d = baseVertexOffset + ri * nCross + (ci + 1);
            indices.push(a, d, b);
            indices.push(d, c, b);
          }
        }

        const startRow = baseVertexOffset;
        const endRow = baseVertexOffset + nRad * nCross;
        const midTop = 4;
        for (let ci = 0; ci < nCross - 1; ci++) {
          if (ci === 0 || ci === nCross - 2) continue;
          indices.push(startRow, startRow + ci, startRow + ci + 1);
          indices.push(endRow + midTop, endRow + ci + 1, endRow + ci);
        }
      }

      if (positions.length === 0) return null;

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geom.setIndex(indices);
      geom.computeVertexNormals();
      return geom;
    }
  static buildCrossSectionOverlay(THREE, rawParams) {
    const p = JogShuttleWheel.sanitizeParams(rawParams);
    const group = new THREE.Group();
    group.name = 'JogWheelCrossSectionOverlay';

    const sliceTheta = (p.thumbCupAngleDeg * Math.PI) / 180;
    const cosT = Math.cos(sliceTheta);
    const sinT = Math.sin(sliceTheta);
    const pt = (r, y) => new THREE.Vector3(r * cosT, y + 0.12, r * sinT);

    const makeCurveLine = (points, colorHex) => {
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      const mat = new THREE.LineBasicMaterial({
        color: colorHex,
        depthTest: false,
        transparent: true,
        opacity: 0.95
      });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 20;
      return line;
    };

    // 1. Pink vertical center line
    group.add(makeCurveLine([pt(0, -1.5), pt(0, p.centerHeight + 3.0)], 0xff2ec4));

    // 2. Orange main surface of revolution
    const orangePts = [];
    const rDome = Math.max(2, p.outerRadius - p.rimFillet);
    for (let i = 0; i <= 60; i++) {
      const r = (i / 60) * rDome;
      orangePts.push(pt(r, JogShuttleWheel.evalOrangeTopY(r, p)));
    }
    for (let i = 1; i <= 12; i++) {
      const u = i / 12;
      const r = rDome + p.rimFillet * Math.sin((Math.PI * 0.5) * u);
      orangePts.push(pt(r, JogShuttleWheel.evalOrangeTopY(r, p)));
    }
    orangePts.push(pt(p.outerRadius, 0));
    group.add(makeCurveLine(orangePts, 0xff7b00));

    // 3. Blue outer cutout profile
    const bluePts = [];
    const rCutBevel = Math.min(p.cutoutOuterBevel, p.rimFillet, 2.0);
    const rCutDome = p.outerRadius - rCutBevel;
    bluePts.push(pt(p.cutoutInnerRadius, JogShuttleWheel.evalOrangeTopY(p.cutoutInnerRadius, p)));
    for (let i = 0; i <= 24; i++) {
      const r = p.cutoutInnerRadius + (i / 24) * (rCutDome - p.cutoutInnerRadius);
      const yCut = Math.max(0.6, JogShuttleWheel.evalOrangeTopY(r, p) - p.cutoutDepth);
      bluePts.push(pt(r, yCut));
    }
    const yCutEnd = Math.max(0.6, JogShuttleWheel.evalOrangeTopY(rCutDome, p) - p.cutoutDepth);
    bluePts.push(pt(p.outerRadius, Math.max(0.35, yCutEnd - rCutBevel)));
    group.add(makeCurveLine(bluePts, 0x1e90ff));

    // 4. Green inner spoke profile
    if (p.innerSpokeHeight > 0.01) {
      const greenPts = [];
      for (let i = 0; i <= 24; i++) {
        const r = p.innerSpokeInnerRadius + (i / 24) * (p.innerSpokeOuterRadius - p.innerSpokeInnerRadius);
        const y = JogShuttleWheel.evalOrangeTopY(r, p) + JogShuttleWheel.evalInnerSpokeArch(r, p);
        greenPts.push(pt(r, y));
      }
      group.add(makeCurveLine(greenPts, 0x22e55a));
    }

    // 5. Yellow thumb cup profile
    if (p.thumbCupDepth > 0.01) {
      const yellowPts = [];
      const rMin = Math.max(0, p.thumbCupCenterRadius - p.thumbCupRadius - p.thumbCupLipFillet);
      const rMax = Math.min(p.cutoutInnerRadius, p.thumbCupCenterRadius + p.thumbCupRadius + p.thumbCupLipFillet);
      for (let i = 0; i <= 32; i++) {
        const r = rMin + (i / 32) * (rMax - rMin);
        const x = r * cosT;
        const z = r * sinT;
        const y = JogShuttleWheel.evalOrangeTopY(r, p) - JogShuttleWheel.evalThumbCupDrop(x, z, p);
        yellowPts.push(pt(r, y));
      }
      group.add(makeCurveLine(yellowPts, 0xffe600));
    }

    return group;
  }

  static getMaterialPreset(THREE, finishId = 'matte-black') {
    if (finishId === 'satin-graphite') {
      return new THREE.MeshPhysicalMaterial({
        color: 0x353b46,
        metalness: 0.14,
        roughness: 0.32,
        clearcoat: 0.28,
        clearcoatRoughness: 0.24,
        reflectivity: 0.75
      });
    }
    if (finishId === 'brushed-alloy') {
      return new THREE.MeshPhysicalMaterial({
        color: 0xb2bac5,
        metalness: 0.84,
        roughness: 0.28,
        clearcoat: 0.12,
        clearcoatRoughness: 0.28,
        reflectivity: 0.9
      });
    }
    // Default: DJ-Tech MIX-101 Matte/Satin Black ABS Plastic
    return new THREE.MeshPhysicalMaterial({
      color: 0x1d2026,
      metalness: 0.04,
      roughness: 0.42,
      clearcoat: 0.18,
      clearcoatRoughness: 0.34,
      reflectivity: 0.65
    });
  }

  static buildWheelGroup(THREE, rawParams, options = {}) {
    const p = JogShuttleWheel.sanitizeParams(rawParams);
    const group = new THREE.Group();
    group.name = 'JogShuttleWheelGroup';

    const targetRadius = options.targetRadius !== undefined ? options.targetRadius : 1.0;
    const scale = targetRadius / p.outerRadius;

    const innerGroup = new THREE.Group();
    innerGroup.scale.setScalar(scale);
    group.add(innerGroup);

    const mat = JogShuttleWheel.getMaterialPreset(THREE, options.finish || 'matte-black');

    const bodyGeom = JogShuttleWheel.buildWheelBodyGeometry(THREE, p);
    const bodyMesh = new THREE.Mesh(bodyGeom, mat);
    bodyMesh.name = 'JogWheelBody';
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyMesh.userData.locked = true;
    innerGroup.add(bodyMesh);

    const meshes = [bodyMesh];

    const innerSpokesGeom = JogShuttleWheel.buildInnerSpokesGeometry(THREE, p);
    if (innerSpokesGeom) {
      const spokesMesh = new THREE.Mesh(innerSpokesGeom, mat);
      spokesMesh.name = 'JogWheelInnerSpokes';
      spokesMesh.castShadow = true;
      spokesMesh.receiveShadow = true;
      spokesMesh.userData.locked = true;
      innerGroup.add(spokesMesh);
      meshes.push(spokesMesh);
    }

    let crossSectionOverlay = null;
    if (options.showCrossSection) {
      crossSectionOverlay = JogShuttleWheel.buildCrossSectionOverlay(THREE, p);
      innerGroup.add(crossSectionOverlay);
    }

    return {
      group,
      innerGroup,
      meshes,
      params: p,
      crossSectionOverlay,
      dispose() {
        meshes.forEach((m) => {
          if (m.geometry) m.geometry.dispose();
        });
        if (mat && mat.dispose) mat.dispose();
        if (crossSectionOverlay) {
          crossSectionOverlay.traverse((child) => {
            if (child.geometry) child.geometry.dispose();
            if (child.material) child.material.dispose();
          });
        }
      }
    };
  }
}

globalThis.JogShuttleWheel = JogShuttleWheel;
if (typeof window !== 'undefined') window.JogShuttleWheel = JogShuttleWheel;
if (typeof module !== 'undefined' && module.exports) module.exports = JogShuttleWheel;