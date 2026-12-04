
class HighlightUtilities {

  static applyHighlight(element, highlightColor) {
        if (!element || !element.threejsObject) return;
        const THREE = globalThis.THREE;

        const tintMat = (cloned) => {
          if (!cloned) return;
          const hlCol = THREE ? new THREE.Color(highlightColor) : null;
          if (cloned.emissive && typeof cloned.emissive.setHex === 'function') {
            cloned.emissive.setHex(highlightColor);
            if ('emissiveIntensity' in cloned) {
              cloned.emissiveIntensity = 0.35;
            }
            if (cloned.color && hlCol && typeof cloned.color.lerp === 'function') {
              cloned.color.lerp(hlCol, 0.22);
            }
          } else if (cloned.color && typeof cloned.color.setHex === 'function') {
            cloned.color.setHex(highlightColor);
          }
          cloned.needsUpdate = true;
        };

        const makeHighlightMat = (srcMat) => {
          if (!srcMat || typeof srcMat.clone !== 'function') return srcMat;
          const cloned = srcMat.clone();
          if (srcMat.resolution && cloned.resolution && typeof cloned.resolution.copy === 'function') {
            cloned.resolution.copy(srcMat.resolution);
          }
          tintMat(cloned);
          return cloned;
        };

        const disposeMat = (m) => {
          if (!m) return;
          if (Array.isArray(m)) m.forEach((item) => item?.dispose?.());
          else m.dispose?.();
        };

        element.threejsObject.traverse(function (child) {
          if (!child.material) return;
          if (child.userData?.isPickable === false || child.userData?.isWireCage || child.userData?.isInspectorOverlay) return;

          if (child.userData._hlOriginalMaterial === undefined) {
            child.userData._hlOriginalMaterial = child.material;
          } else if (child.userData._hlTempMaterial && child.material === child.userData._hlTempMaterial) {
            disposeMat(child.userData._hlTempMaterial);
            child.userData._hlTempMaterial = null;
          }

          const baseMat = child.userData._hlOriginalMaterial;
          const hlMat = Array.isArray(baseMat)
            ? baseMat.map(makeHighlightMat)
            : makeHighlightMat(baseMat);

          child.userData._hlTempMaterial = hlMat;
          child.material = hlMat;
        });
      }

  static removeHighlight(element) {
        if (!element || !element.threejsObject) return;

        const disposeMat = (m) => {
          if (!m) return;
          if (Array.isArray(m)) m.forEach((item) => item?.dispose?.());
          else m.dispose?.();
        };

        element.threejsObject.traverse(function (child) {
          if (child.userData._hlOriginalMaterial !== undefined) {
            child.material = child.userData._hlOriginalMaterial;
            delete child.userData._hlOriginalMaterial;
            if (child.userData._hlTempMaterial) {
              disposeMat(child.userData._hlTempMaterial);
              delete child.userData._hlTempMaterial;
            }
          } else if (child.material) {
            if (child.userData.originalColor !== undefined && child.material.color) {
              child.material.color.setHex(child.userData.originalColor);
              delete child.userData.originalColor;
            }
            if (child.userData.originalEmissive !== undefined && child.material.emissive) {
              child.material.emissive.setHex(child.userData.originalEmissive);
              delete child.userData.originalEmissive;
            }
          }
        });
      }
}

