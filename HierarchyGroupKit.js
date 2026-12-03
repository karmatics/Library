// ============================================================================
// HierarchyGroupKit - Shared Assembly Tree Picking, Stepping & Grouping
// Resolves sensible intermediate levels (leaving parent desks/rooms in place
// while selecting child lamps/props, or outermost user CustomGroups), and
// lets users walk up/down the parent-child tree and group/ungroup assemblies.
// ============================================================================
class HierarchyGroupKit {
  static isAssemblyNode(node) {
    if (!node) return false;
    return Boolean(
      node.userData?.isCustomGroup ||
      node.userData?.isRoomPropRoot ||
      node.name?.startsWith('GlbProp_') ||
      node.name?.startsWith('CustomGroup_') ||
      node.userData?.teacupInstance ||
      node.userData?.humanInstance ||
      node.name === 'WorkshopMicrophone3D' ||
      node.name === 'WorkshopDjControllerWrapper'
    );
  }

  static resolveTarget(hitObj, boundaryRoot = null, opts = {}) {
    if (!hitObj) return null;
    const ungroupedSet = opts.ungroupedSet || null;

    const chain = [];
    let cur = hitObj;
    while (cur && cur !== boundaryRoot && cur.parent) {
      chain.push(cur);
      cur = cur.parent;
    }
    if (chain.length === 0) return hitObj;

    // 1. User-created CustomGroups take priority from outermost down unless explicitly opened
    for (let i = chain.length - 1; i >= 0; i--) {
      const node = chain[i];
      if (node.userData?.isCustomGroup) {
        if (!ungroupedSet || !ungroupedSet.has(node)) {
          return node;
        }
      }
    }

    // 2. Otherwise pick the most immediate meaningful intermediate assembly above the clicked leaf
    for (let i = 0; i < chain.length; i++) {
      const node = chain[i];
      if (!HierarchyGroupKit.isAssemblyNode(node)) continue;
      if (ungroupedSet && ungroupedSet.has(node)) {
        let j = i - 1;
        while (j > 0 && chain[j].children?.length === 1 && !chain[j].isMesh) {
          j--;
        }
        return j >= 0 ? chain[j] : hitObj;
      }
      return node;
    }

    return hitObj;
  }

  static getHierarchyChain(obj, boundaryRoot = null, preferredLeaf = null) {
    if (!obj) return { chain: [], index: -1 };
    const startNode = (preferredLeaf && HierarchyGroupKit.isDescendantOf(preferredLeaf, obj))
      ? preferredLeaf
      : obj;

    const raw = [];
    let cur = startNode;
    while (cur && cur !== boundaryRoot && cur.parent) {
      raw.push(cur);
      cur = cur.parent;
    }

    const chain = [];
    raw.forEach((n, idx) => {
      if (idx === 0 || n === obj || HierarchyGroupKit.isAssemblyNode(n)) {
        if (!chain.includes(n)) chain.push(n);
      }
    });

    if (!chain.includes(obj)) {
      chain.push(obj);
    }

    return {
      chain,
      index: chain.indexOf(obj)
    };
  }

  static isDescendantOf(child, ancestor) {
    let cur = child;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  static stepParent(currentObj, boundaryRoot = null) {
    if (!currentObj || !currentObj.parent) return null;
    let cur = currentObj.parent;
    while (cur && cur !== boundaryRoot && cur.parent) {
      if (HierarchyGroupKit.isAssemblyNode(cur)) {
        return cur;
      }
      cur = cur.parent;
    }
    return null;
  }

  static stepChild(currentObj, preferredLeaf = null) {
    if (!currentObj) return null;

    if (preferredLeaf && preferredLeaf !== currentObj && HierarchyGroupKit.isDescendantOf(preferredLeaf, currentObj)) {
      const chain = [];
      let cur = preferredLeaf;
      while (cur && cur !== currentObj) {
        chain.push(cur);
        cur = cur.parent;
      }
      for (let i = chain.length - 1; i >= 0; i--) {
        const candidate = chain[i];
        if (HierarchyGroupKit.isAssemblyNode(candidate) || candidate.isMesh || (candidate.children && candidate.children.length > 1)) {
          return candidate;
        }
      }
      return preferredLeaf;
    }

    const children = (currentObj.children || []).filter((c) =>
      c &&
      !c.userData?.isAccuDrawManipulator &&
      !c.userData?.isInspectorHelper &&
      !c.userData?.isPivotMarker
    );
    if (children.length === 0) return null;

    let next = children.find((c) => HierarchyGroupKit.isAssemblyNode(c)) || children[0];
    while (next && !next.isMesh && !HierarchyGroupKit.isAssemblyNode(next) && next.children?.length === 1) {
      next = next.children[0];
    }
    return next;
  }

  static findOwningRootGroup(obj, boundaryRoot = null) {
    let cur = obj;
    let found = null;
    while (cur && cur !== boundaryRoot && cur.parent) {
      if (HierarchyGroupKit.isAssemblyNode(cur)) {
        found = cur;
      }
      cur = cur.parent;
    }
    return found;
  }

  static groupObjects(THREE, objects = [], parentContainer = null, opts = {}) {
    if (!THREE || !Array.isArray(objects) || objects.length < 2) return null;
    const valid = [];
    for (const obj of objects) {
      if (!obj || !obj.parent) continue;
      if (valid.some((other) => HierarchyGroupKit.isDescendantOf(obj, other) || HierarchyGroupKit.isDescendantOf(other, obj))) {
        continue;
      }
      valid.push(obj);
    }
    if (valid.length < 2) return null;

    const hostParent = parentContainer || valid[0].parent;
    let grp = valid.find((o) => o.userData?.isCustomGroup && o.parent === hostParent) || null;

    if (!grp) {
      grp = new THREE.Group();
      const gid = `CustomGroup_${Date.now().toString(36).slice(-4)}`;
      grp.name = gid;
      grp.userData.isRoomPropRoot = true;
      grp.userData.isCustomGroup = true;
      grp.userData.roomPropId = gid;
      hostParent.add(grp);
    }

    for (const obj of valid) {
      if (obj === grp) continue;
      grp.attach(obj);
    }

    const count = grp.children.length;
    const firstLabel = grp.children[0]?.userData?.roomPropLabel || grp.children[0]?.name || 'Item';
    grp.userData.roomPropLabel = `Group (${count}: ${firstLabel}...)`;
    grp.updateMatrixWorld(true);

    if (typeof globalThis.ScenePropKit !== 'undefined') {
      globalThis.ScenePropKit.registerProp(grp, {
        id: grp.userData.roomPropId,
        label: grp.userData.roomPropLabel,
        forceDefault: true,
        accuDrawHints: opts.accuDrawHints || { defaultPlane: 'top', gravityAware: true, topUpOnSurface: true }
      });
    }
    return grp;
  }

  static ungroupObject(obj, opts = {}) {
    if (!obj) return { mode: 'none', target: null, freed: [] };
    const ungroupedSet = opts.ungroupedSet || null;
    const boundaryRoot = opts.boundaryRoot || null;

    if (obj.userData?.isCustomGroup && obj.parent) {
      const parent = obj.parent;
      const children = [...obj.children];
      for (const ch of children) {
        parent.attach(ch);
        ch.updateMatrixWorld(true);
        if (typeof opts.onChildFreed === 'function') {
          opts.onChildFreed(ch);
        }
      }
      parent.remove(obj);
      if (ungroupedSet) ungroupedSet.delete(obj);
      return { mode: 'dissolved', target: children[0] || null, freed: children };
    }

    const owningRoot = HierarchyGroupKit.findOwningRootGroup(obj, boundaryRoot);
    if (owningRoot && ungroupedSet) {
      if (ungroupedSet.has(owningRoot)) {
        ungroupedSet.delete(owningRoot);
        return { mode: 'regrouped', target: owningRoot, freed: [] };
      }
      ungroupedSet.add(owningRoot);
      return { mode: 'opened', target: obj, freed: [] };
    }

    return { mode: 'none', target: obj, freed: [] };
  }
}

globalThis.HierarchyGroupKit = HierarchyGroupKit;
if (typeof window !== 'undefined') window.HierarchyGroupKit = HierarchyGroupKit;
if (typeof module !== 'undefined' && module.exports) module.exports = HierarchyGroupKit;