/**
 * GlbInspectorKit: Dual-environment (Node.js + Browser/Three.js) GLB scraper,
 * inspector, symmetry auditor, and UV-preserving geometry sculpting toolkit
 * for Luno & LLM workflows.
 */
class GlbInspectorKit {
  // -------------------------------------------------------------------------
  // 1. PURE BINARY GLB PARSER (Works in Node.js Buffer or Browser ArrayBuffer)
  // -------------------------------------------------------------------------
  static parseGlbBinary(bufOrArrayBuffer) {
    let bytes;
    if (typeof Buffer !== 'undefined' && Buffer.isBuffer(bufOrArrayBuffer)) {
      bytes = new Uint8Array(bufOrArrayBuffer.buffer, bufOrArrayBuffer.byteOffset, bufOrArrayBuffer.byteLength);
    } else if (bufOrArrayBuffer instanceof ArrayBuffer) {
      bytes = new Uint8Array(bufOrArrayBuffer);
    } else if (ArrayBuffer.isView(bufOrArrayBuffer)) {
      bytes = new Uint8Array(bufOrArrayBuffer.buffer, bufOrArrayBuffer.byteOffset, bufOrArrayBuffer.byteLength);
    } else {
      throw new Error('GlbInspectorKit.parseGlbBinary expects a Buffer or ArrayBuffer.');
    }

    if (bytes.byteLength < 20) throw new Error('File too small to be a valid GLB.');
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const magic = dv.getUint32(0, true);
    if (magic !== 0x46546c67) throw new Error('Invalid GLB magic header (expected "glTF").');
    const version = dv.getUint32(4, true);
    const totalLength = dv.getUint32(8, true);

    let offset = 12;
    let json = null;
    let binChunk = null;

    while (offset + 8 <= bytes.byteLength) {
      const chunkLen = dv.getUint32(offset, true);
      const chunkType = dv.getUint32(offset + 4, true);
      const dataStart = offset + 8;
      const dataEnd = Math.min(bytes.byteLength, dataStart + chunkLen);
      const slice = bytes.subarray(dataStart, dataEnd);

      if (chunkType === 0x4e4f534a) { // JSON
        const txt = typeof TextDecoder !== 'undefined'
          ? new TextDecoder('utf-8').decode(slice)
          : Buffer.from(slice).toString('utf8');
        json = JSON.parse(txt.replace(/\0+$/, ''));
      } else if (chunkType === 0x004e4942) { // BIN
        binChunk = slice;
      }
      offset = dataEnd;
    }

    return { version, totalLength, json, binChunk };
  }

  static inspectGlbBuffer(bufOrArrayBuffer, label = 'model.glb') {
    const { version, totalLength, json, binChunk } = GlbInspectorKit.parseGlbBinary(bufOrArrayBuffer);
    if (!json) throw new Error('GLB has no JSON chunk.');

    const round = (n) => Math.round(n * 10000) / 10000;
    const accessors = json.accessors || [];
    const meshes = json.meshes || [];
    const nodes = json.nodes || [];
    const materials = json.materials || [];
    const images = json.images || [];
    const bufferViews = json.bufferViews || [];
    const scenes = json.scenes || [];

    const meshSummaries = meshes.map((m, mi) => {
      let tris = 0;
      let verts = 0;
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      const matSet = new Set();

      for (const prim of (m.primitives || [])) {
        if (prim.material !== undefined) matSet.add(prim.material);
        const posAcc = prim.attributes?.POSITION !== undefined ? accessors[prim.attributes.POSITION] : null;
        if (posAcc) {
          verts += posAcc.count || 0;
          if (Array.isArray(posAcc.min) && Array.isArray(posAcc.max)) {
            for (let k = 0; k < 3; k++) {
              if (posAcc.min[k] < min[k]) min[k] = posAcc.min[k];
              if (posAcc.max[k] > max[k]) max[k] = posAcc.max[k];
            }
          }
        }
        const idxAcc = prim.indices !== undefined ? accessors[prim.indices] : null;
        tris += idxAcc ? Math.round((idxAcc.count || 0) / 3) : Math.round((posAcc?.count || 0) / 3);
      }

      const hasBounds = Number.isFinite(min[0]);
      return {
        index: mi,
        name: m.name || `mesh_${mi}`,
        verts,
        tris,
        materials: [...matSet].map(i => materials[i]?.name || `mat_${i}`),
        min: hasBounds ? min.map(round) : null,
        max: hasBounds ? max.map(round) : null,
        size: hasBounds ? [round(max[0] - min[0]), round(max[1] - min[1]), round(max[2] - min[2])] : null,
        center: hasBounds ? [round((min[0] + max[0]) * 0.5), round((min[1] + max[1]) * 0.5), round((min[2] + max[2]) * 0.5)] : null,
        extras: m.extras || undefined
      };
    });

    const nodeSummaries = nodes.map((n, ni) => ({
      index: ni,
      name: n.name || `node_${ni}`,
      mesh: n.mesh !== undefined ? n.mesh : undefined,
      meshName: n.mesh !== undefined ? (meshes[n.mesh]?.name || `mesh_${n.mesh}`) : undefined,
      children: n.children || undefined,
      translation: n.translation ? n.translation.map(round) : undefined,
      rotation: n.rotation ? n.rotation.map(round) : undefined,
      scale: n.scale ? n.scale.map(round) : undefined,
      extras: n.extras || undefined
    }));

    const imageSummaries = images.map((im, ii) => {
      const bv = im.bufferView !== undefined ? bufferViews[im.bufferView] : null;
      return {
        index: ii,
        name: im.name || `img_${ii}`,
        mimeType: im.mimeType || null,
        kb: bv ? Math.round(bv.byteLength / 1024) : null
      };
    });

    const materialSummaries = materials.map((mat, mi) => ({
      index: mi,
      name: mat.name || `mat_${mi}`,
      baseColorFactor: mat.pbrMetallicRoughness?.baseColorFactor?.map(round),
      roughness: mat.pbrMetallicRoughness?.roughnessFactor,
      metalness: mat.pbrMetallicRoughness?.metallicFactor,
      doubleSided: mat.doubleSided || false,
      hasBaseColorTex: mat.pbrMetallicRoughness?.baseColorTexture !== undefined,
      hasNormalTex: mat.normalTexture !== undefined,
      hasRoughMetalTex: mat.pbrMetallicRoughness?.metallicRoughnessTexture !== undefined
    }));

    return {
      label,
      version,
      sizeKB: Math.round(totalLength / 1024),
      binChunkKB: binChunk ? Math.round(binChunk.byteLength / 1024) : 0,
      generator: json.asset?.generator || null,
      sceneExtras: scenes.map(s => ({ name: s.name, nodes: s.nodes, extras: s.extras || null })),
      counts: {
        nodes: nodes.length,
        meshes: meshes.length,
        materials: materials.length,
        images: images.length,
        totalTris: meshSummaries.reduce((a, b) => a + b.tris, 0),
        totalVerts: meshSummaries.reduce((a, b) => a + b.verts, 0)
      },
      meshes: meshSummaries,
      nodes: nodeSummaries,
      materials: materialSummaries,
      images: imageSummaries
    };
  }

  static inspectGlbFile(filePath) {
    if (typeof require !== 'function') {
      throw new Error('inspectGlbFile is only available in Node.js (RUN: SERVER).');
    }
    const fs = require('fs');
    const path = require('path');
    const buf = fs.readFileSync(filePath);
    return GlbInspectorKit.inspectGlbBuffer(buf, path.basename(filePath));
  }

  // -------------------------------------------------------------------------
  // 2. LIVE THREE.JS SCENE INSPECTOR (Works in Browser / RUN: CLIENT)
  // -------------------------------------------------------------------------
  static inspectThreeScene(THREE, rootObj) {
    if (!rootObj || !THREE) return null;
    rootObj.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(rootObj.matrixWorld).invert();
    const tmpMat = new THREE.Matrix4();
    const tmpBox = new THREE.Box3();
    const round = (n) => Math.round(n * 10000) / 10000;
    const r3 = (v) => [round(v.x), round(v.y), round(v.z)];

    const meshes = [];
    rootObj.traverse((n) => {
      if (!n.isMesh || !n.geometry) return;
      if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
      tmpBox.copy(n.geometry.boundingBox || new THREE.Box3());
      tmpMat.multiplyMatrices(invRoot, n.matrixWorld);
      tmpBox.applyMatrix4(tmpMat);
      const sz = tmpBox.getSize(new THREE.Vector3());
      const ctr = tmpBox.getCenter(new THREE.Vector3());
      const pos = n.geometry.attributes?.position;
      const tris = n.geometry.index ? Math.round(n.geometry.index.count / 3) : Math.round((pos?.count || 0) / 3);
      meshes.push({
        name: n.name || 'Mesh',
        visible: n.visible,
        tris,
        verts: pos?.count || 0,
        min: r3(tmpBox.min),
        max: r3(tmpBox.max),
        size: r3(sz),
        center: r3(ctr),
        userData: {
          pianoRole: n.userData?.pianoRole,
          colorGroup: n.userData?.colorGroup,
          mirrorX: n.userData?.mirrorX,
          isMirrorTwin: n.userData?.isMirrorTwin
        }
      });
    });

    const overall = new THREE.Box3().setFromObject(rootObj);
    return {
      rootName: rootObj.name || 'Scene',
      meta: rootObj.userData?.pianoCaseMeta || null,
      meshCount: meshes.length,
      totalTris: meshes.reduce((s, m) => s + m.tris, 0),
      bounds: overall.isEmpty() ? null : {
        min: r3(overall.min),
        max: r3(overall.max),
        size: r3(overall.getSize(new THREE.Vector3()))
      },
      meshes
    };
  }

  // -------------------------------------------------------------------------
  // 3. UV-PRESERVING CORRIDOR FLATTEN / SCULPT BEHIND KEYS
  //    Lowers vertices inside the horizontal note corridor [minX..maxX, z <= backZ]
  //    down to flatTopY with smooth shoulder transitions so tilted/horizontal notes
  //    glide cleanly right over a textured GLB housing!
  // -------------------------------------------------------------------------
  static flattenCorridorDeck(THREE, rootObj, keybedSlot, opts = {}) {
    if (!THREE || !rootObj || !keybedSlot) return { modifiedMeshes: 0, movedVerts: 0 };
    rootObj.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(rootObj.matrixWorld).invert();

    const whiteTopY = keybedSlot.min[1] + (keybedSlot.travelClearance !== undefined ? keybedSlot.travelClearance : 0.022);
    const flatTopY = opts.flatTopY !== undefined ? opts.flatTopY : (whiteTopY - 0.008);
    const padX = opts.padX !== undefined ? opts.padX : 0.008;
    const minX = keybedSlot.min[0] - padX;
    const maxX = keybedSlot.max[0] + padX;
    const shoulderW = opts.shoulderWidth !== undefined ? opts.shoulderWidth : 0.032;
    const backZ = keybedSlot.min[2] + (opts.backZMargin !== undefined ? opts.backZMargin : 0.015);
    const maxZ = backZ;
    const skipRoles = new Set(['pedals', 'stand_legs', 'keybed_apron']);

    const toRoot = new THREE.Matrix4();
    const toLocal = new THREE.Matrix4();
    const v = new THREE.Vector3();

    let modifiedMeshes = 0;
    let movedVerts = 0;

    rootObj.traverse((node) => {
      if (!node.isMesh || !node.geometry) return;
      if (skipRoles.has(node.userData?.pianoRole)) return;
      if (Array.isArray(opts.onlyMeshNames) && !opts.onlyMeshNames.includes(node.name)) return;

      const geo = node.geometry;
      const pos = geo.attributes?.position;
      if (!pos) return;

      toRoot.multiplyMatrices(invRoot, node.matrixWorld);
      toLocal.copy(toRoot).invert();

      let meshMoved = 0;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(toRoot);

        // Only sculpt vertices behind the back of the keys & above flatTopY
        if (v.z > maxZ || v.y <= flatTopY) continue;
        if (v.x < minX - shoulderW || v.x > maxX + shoulderW) continue;

        // Smooth shoulder blend on left & right edges so cheeks stay intact & watertight
        let blendX = 1.0;
        if (v.x < minX) {
          const t = (v.x - (minX - shoulderW)) / Math.max(0.0001, shoulderW);
          blendX = t * t * (3 - 2 * t);
        } else if (v.x > maxX) {
          const t = ((maxX + shoulderW) - v.x) / Math.max(0.0001, shoulderW);
          blendX = t * t * (3 - 2 * t);
        }

        // Smooth front-edge transition right at backZ
        let blendZ = 1.0;
        const zTrans = 0.02;
        if (v.z > maxZ - zTrans) {
          const t = (maxZ - v.z) / zTrans;
          blendZ = t * t * (3 - 2 * t);
        }

        const w = blendX * blendZ;
        if (w <= 0.001) continue;

        // Gently compress excess height into a clean slightly-beveled flat top (preserves UVs & topology!)
        const targetY = v.y * (1 - w) + flatTopY * w;
        if (targetY < v.y - 1e-5) {
          v.y = targetY;
          v.applyMatrix4(toLocal);
          pos.setXYZ(i, v.x, v.y, v.z);
          meshMoved++;
        }
      }

      if (meshMoved > 0) {
        pos.needsUpdate = true;
        geo.computeVertexNormals();
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
        modifiedMeshes++;
        movedVerts += meshMoved;
      }
    });

    return { modifiedMeshes, movedVerts, flatTopY, corridorX: [minX, maxX], backZ };
  }

  static prepareMorphableCorridorFlatten(THREE, rootObj, keybedSlot, opts = {}) {
        if (!THREE || !rootObj || !keybedSlot) return null;
        rootObj.updateMatrixWorld(true);
        const invRoot = new THREE.Matrix4().copy(rootObj.matrixWorld).invert();

        const whiteTopY = keybedSlot.min[1] + (keybedSlot.travelClearance !== undefined ? keybedSlot.travelClearance : 0.022);
        const flatTopY = opts.flatTopY !== undefined ? opts.flatTopY : (whiteTopY - 0.008);
        const minX = keybedSlot.min[0];
        const maxX = keybedSlot.max[0];
        const maxZ = keybedSlot.min[2] + (opts.backZMargin !== undefined ? opts.backZMargin : 0.025);
        const skipRoles = new Set(['pedals', 'stand_legs', 'keybed_apron']);

        const toRoot = new THREE.Matrix4();
        const toLocal = new THREE.Matrix4();
        const tmpBox = new THREE.Box3();
        const v = new THREE.Vector3();

        const morphMeshes = [];
        const retractNodes = [];

        rootObj.traverse((node) => {
          if (!node.isMesh || !node.geometry) return;
          if (skipRoles.has(node.userData?.pianoRole)) return;

          const geo = node.geometry;
          const pos = geo.attributes?.position;
          if (!pos) return;
          if (!geo.boundingBox) geo.computeBoundingBox();

          toRoot.multiplyMatrices(invRoot, node.matrixWorld);
          tmpBox.copy(geo.boundingBox).applyMatrix4(toRoot);

          // Skip anything completely below flatTopY or purely in front of the key back line
          if (tmpBox.max.y <= flatTopY + 0.003 || tmpBox.min.z > maxZ) return;

          const szX = tmpBox.max.x - tmpBox.min.x;
          const szY = tmpBox.max.y - tmpBox.min.y;
          const szZ = tmpBox.max.z - tmpBox.min.z;
          const maxDim = Math.max(szX, szY, szZ);

          // 1) Small surface hardware (knobs/buttons sitting above flatTopY) retract cleanly straight down
          if (maxDim < 0.095 && tmpBox.min.y > flatTopY - 0.015) {
            retractNodes.push({
              node,
              origY: node.position.y,
              dropY: (tmpBox.max.y - flatTopY) + 0.028
            });
            return;
          }

          // 2) Skip outer side cheek walls (all vertices above flatTopY are outside the keybed X span)
          let hasCenterTopVert = false;
          let spansCenterHorizontally = tmpBox.min.x < (minX + 0.05) && tmpBox.max.x > (maxX - 0.05);
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
            if (v.y > flatTopY + 0.004 && v.z <= maxZ && v.x > minX + 0.02 && v.x < maxX - 0.02) {
              hasCenterTopVert = true;
              break;
            }
          }
          // Only flatten meshes that actually form the center deck (e.g. sloped bezel & rear top lid, NOT side cheeks!)
          // A low-poly wide deck box (like mesh_29 / mesh_33, <= 300 verts) has corner verts at ±0.42 spanning across the whole center
          const isWideCenterDeckBox = spansCenterHorizontally && tmpBox.max.z <= maxZ + 0.02 && pos.count <= 400;
          if (!hasCenterTopVert && !isWideCenterDeckBox) return;

          // 3) Uniformly flatten ALL top vertices (y > flatTopY) of this deck mesh to the EXACT same level plane flatTopY!
          toLocal.copy(toRoot).invert();
          const origArr = new Float32Array(pos.array.length);
          origArr.set(pos.array);
          const flatArr = new Float32Array(pos.array.length);
          flatArr.set(pos.array);

          let moved = 0;
          for (let i = 0; i < pos.count; i++) {
            v.set(origArr[i * 3], origArr[i * 3 + 1], origArr[i * 3 + 2]).applyMatrix4(toRoot);
            if (v.y <= flatTopY) continue;
            if (!isWideCenterDeckBox && (v.z > maxZ || v.x < minX || v.x > maxX)) continue;

            v.y = flatTopY;
            v.applyMatrix4(toLocal);
            flatArr[i * 3] = v.x;
            flatArr[i * 3 + 1] = v.y;
            flatArr[i * 3 + 2] = v.z;
            moved++;
          }

          if (moved > 0) {
            morphMeshes.push({ node, geo, origArr, flatArr, moved });
          }
        });

        return {
          morphMeshes,
          retractNodes,
          flatTopY,
          lastT: 0
        };
      }
  static applyMorphableCorridorFlatten(state, t = 0) {
        if (!state) return 0;
        const clamped = Math.max(0, Math.min(1, Number(t) || 0));
        if (Math.abs(clamped - state.lastT) < 0.001) return clamped;
        state.lastT = clamped;

        const ease = clamped < 0.5 ? 4 * clamped * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 3) / 2;

        for (const rn of state.retractNodes) {
          if (!rn.node) continue;
          rn.node.position.y = rn.origY - ease * rn.dropY;
          rn.node.visible = ease < 0.72;
        }

        for (const mm of state.morphMeshes) {
          const pos = mm.geo?.attributes?.position;
          if (!pos) continue;
          const arr = pos.array;
          const a = mm.origArr;
          const b = mm.flatArr;
          const inv = 1 - ease;
          for (let i = 0; i < arr.length; i++) {
            arr[i] = a[i] * inv + b[i] * ease;
          }
          pos.needsUpdate = true;
          mm.geo.computeVertexNormals();
        }
        return clamped;
      }
}

globalThis.GlbInspectorKit = GlbInspectorKit;
if (typeof window !== 'undefined') window.GlbInspectorKit = GlbInspectorKit;
if (typeof module !== 'undefined' && module.exports) module.exports = GlbInspectorKit;