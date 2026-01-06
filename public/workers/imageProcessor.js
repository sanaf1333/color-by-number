/* global cv */
self.importScripts("/opencv/opencv.js");

function waitForOpenCV() {
  return new Promise((resolve) => {
    const check = () => {
      if (self.cv && cv.Mat) resolve();
      else setTimeout(check, 25);
    };
    check();
  });
}

// Merge tiny connected components of a given label into their dominant neighbor
function mergeTinyComponents(labelImg, width, height, groupCount, minAreaPx) {
  for (let g = 0; g < groupCount; g++) {
    const mask = new cv.Mat(height, width, cv.CV_8UC1);
    mask.setTo(new cv.Scalar(0));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const ii = y * width + x;
        if (labelImg[ii] === g) mask.ucharPtr(y, x)[0] = 255;
      }
    }
    const compLabels = new cv.Mat();
    const stats = new cv.Mat();
    const cents = new cv.Mat();
    cv.connectedComponentsWithStats(
      mask,
      compLabels,
      stats,
      cents,
      8,
      cv.CV_32S
    );

    const kernel3 = cv.getStructuringElement(
      cv.MORPH_ELLIPSE,
      new cv.Size(3, 3)
    );

    const n = stats.rows;
    for (let i = 1; i < n; i++) {
      const area = stats.intPtr(i, cv.CC_STAT_AREA)[0];
      if (area >= minAreaPx) continue;

      const compMask = new cv.Mat();
      const labelVal = new cv.Mat(
        compLabels.rows,
        compLabels.cols,
        compLabels.type()
      );
      labelVal.setTo(new cv.Scalar(i));
      cv.compare(compLabels, labelVal, compMask, cv.CMP_EQ);
      labelVal.delete();

      const compDil = new cv.Mat();
      cv.dilate(compMask, compDil, kernel3);

      const ring = new cv.Mat();
      cv.subtract(compDil, compMask, ring);

      // Restrict work to the component bounding box to avoid scanning full image
      const left = stats.intPtr(i, cv.CC_STAT_LEFT)[0];
      const top = stats.intPtr(i, cv.CC_STAT_TOP)[0];
      const wComp = stats.intPtr(i, cv.CC_STAT_WIDTH)[0];
      const hComp = stats.intPtr(i, cv.CC_STAT_HEIGHT)[0];
      const x0 = Math.max(0, left - 1);
      const y0 = Math.max(0, top - 1);
      const x1 = Math.min(width - 1, left + wComp);
      const y1 = Math.min(height - 1, top + hComp);

      const neighborCount = new Array(groupCount).fill(0);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (ring.ucharPtr(y, x)[0] > 0) {
            const id = labelImg[y * width + x];
            if (id >= 0 && id < groupCount) neighborCount[id] += 1;
          }
        }
      }
      let target = g;
      let best = 0;
      for (let id = 0; id < groupCount; id++) {
        if (id === g) continue;
        if (neighborCount[id] > best) {
          best = neighborCount[id];
          target = id;
        }
      }
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (compMask.ucharPtr(y, x)[0] > 0) {
            labelImg[y * width + x] = target;
          }
        }
      }

      compMask.delete();
      compDil.delete();
      ring.delete();
    }

    kernel3.delete();
    cents.delete();
    stats.delete();
    compLabels.delete();
    mask.delete();
  }
}

self.postMessage({ type: "WORKER_READY" });

self.onmessage = async (e) => {
  const msg = e.data || {};
  if (msg.type !== "PROCESS_IMAGE") return;

  await waitForOpenCV();
  try {
    const { imageData, k } = msg.payload;
    const width = imageData.width;
    const height = imageData.height;
    const K = Math.max(2, Math.min(80, k)); // allow fewer than 10

    const rgbaMat = cv.matFromImageData(imageData);
    const rgbMat = new cv.Mat();
    cv.cvtColor(rgbaMat, rgbMat, cv.COLOR_RGBA2RGB);

    // Denoise but preserve edges to avoid gradient speckles
    const smoothMat = new cv.Mat();
    cv.bilateralFilter(
      rgbMat,
      smoothMat,
      /*d*/ 9,
      /*sigmaColor*/ 75,
      /*sigmaSpace*/ 75
    );

    // Build samples Nx3 (float) from smoothed image
    const samples = new cv.Mat(smoothMat.rows * smoothMat.cols, 3, cv.CV_32F);
    let idx = 0;
    for (let r = 0; r < smoothMat.rows; r++) {
      for (let c = 0; c < smoothMat.cols; c++) {
        const ptr = smoothMat.ucharPtr(r, c); // RGB
        samples.data32F[idx * 3 + 0] = ptr[0];
        samples.data32F[idx * 3 + 1] = ptr[1];
        samples.data32F[idx * 3 + 2] = ptr[2];
        idx++;
      }
    }

    const labels = new cv.Mat(samples.rows, 1, cv.CV_32S);
    const centers = new cv.Mat(K, 3, cv.CV_32F);
    const criteria = new cv.TermCriteria(
      cv.TermCriteria_EPS + cv.TermCriteria_MAX_ITER,
      12,
      2.0
    );
    cv.kmeans(samples, K, labels, criteria, 1, cv.KMEANS_PP_CENTERS, centers);

    // Convert labels -> typed array and count pixels per cluster
    const labelImg = new Int32Array(width * height);
    const counts = new Array(K).fill(0);
    for (let i = 0; i < labelImg.length; i++) {
      const l = labels.intPtr(i, 0)[0];
      labelImg[i] = l;
      counts[l] += 1;
    }

    // Smooth label map to suppress pepper noise before building outlines (2 passes)
    modeFilterLabels(labelImg, width, height, K, 2);
    // Recompute counts after smoothing
    counts.fill(0);
    for (let i = 0; i < labelImg.length; i++) counts[labelImg[i]] += 1;

    // Build a crisp outline mask from label boundaries BEFORE processing clusters
    const outline = new cv.Mat(height, width, cv.CV_8UC1);
    outline.setTo(new cv.Scalar(0));
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const ii = y * width + x;
        const l = labelImg[ii];
        if (
          labelImg[ii - 1] !== l ||
          labelImg[ii + 1] !== l ||
          labelImg[ii - width] !== l ||
          labelImg[ii + width] !== l
        ) {
          outline.ucharPtr(y, x)[0] = 255;
        }
      }
    }
    const kThin = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(3, 3));
    cv.morphologyEx(outline, outline, cv.MORPH_ERODE, kThin);
    kThin.delete();

    // Edge density guides how aggressively we merge tiny components
    const edgePixels = cv.countNonZero(outline);
    const edgeDensity = edgePixels / (width * height);

    const outlineInv = new cv.Mat();
    cv.bitwise_not(outline, outlineInv);

    // Adaptive K: drop tiny clusters and reassign their pixels to the nearest kept center
    const minPixels = Math.max(60, Math.floor(0.0008 * width * height)); // dynamic threshold
    const keepIdx = [];
    for (let i = 0; i < K; i++) if (counts[i] >= minPixels) keepIdx.push(i);
    const effectiveK = keepIdx.length > 0 ? keepIdx.length : Math.min(K, 3); // never zero

    // Prepare kept centers for reassign distances
    const keptCenters = keepIdx.map((ci) => {
      const r = centers.floatPtr(ci, 0)[0];
      const g = centers.floatPtr(ci, 1)[0];
      const b = centers.floatPtr(ci, 2)[0];
      return [r, g, b];
    });

    // Map old center -> new compact index
    const oldToNew = new Array(K).fill(-1);
    keepIdx.forEach((ci, i) => (oldToNew[ci] = i));

    if (keepIdx.length > 0) {
      // Reassign dropped labels to nearest kept center using smoothed pixel color
      for (let i = 0; i < labelImg.length; i++) {
        const old = labelImg[i];
        if (oldToNew[old] !== -1) continue; // already kept
        const y = Math.floor(i / width);
        const x = i % width;
        const p = smoothMat.ucharPtr(y, x);
        let best = 0;
        let bestDist = Infinity;
        for (let j = 0; j < keptCenters.length; j++) {
          const c = keptCenters[j];
          const dr = p[0] - c[0];
          const dg = p[1] - c[1];
          const db = p[2] - c[2];
          const d2 = dr * dr + dg * dg + db * db;
          if (d2 < bestDist) {
            bestDist = d2;
            best = j;
          }
        }
        labelImg[i] = keepIdx[best]; // temporarily store old center id for masks below
      }
    }

    // Merge tiny components to absorb micro-fragments before masks/contours
    mergeTinyComponents(
      labelImg,
      width,
      height,
      K,
      Math.max(200, Math.floor(0.0012 * width * height))
    );

    // Recompute palette from original (not smoothed) pixels for color fidelity
    const sumR = new Array(K).fill(0);
    const sumG = new Array(K).fill(0);
    const sumB = new Array(K).fill(0);
    const cntR = new Array(K).fill(0);

    for (let i = 0; i < labelImg.length; i++) {
      const y = Math.floor(i / width);
      const x = i % width;
      const lab = labelImg[i];
      const p = rgbMat.ucharPtr(y, x);
      sumR[lab] += p[0];
      sumG[lab] += p[1];
      sumB[lab] += p[2];
      cntR[lab] += 1;
    }

    let palette = []; // changed from const to let for later dedup reassignment
    const keptSet = new Set(keepIdx.length ? keepIdx : [...Array(K).keys()]);
    keptSet.forEach((cid) => {
      const count = cntR[cid] || 1;
      const r = Math.round(sumR[cid] / count);
      const g = Math.round(sumG[cid] / count);
      const b = Math.round(sumB[cid] / count);
      const hex =
        "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
      palette.push({ id: cid, hex });
    });

    const allPaths = [];
    // Increase minimum polygon area to avoid tiny colorable regions
    const minArea = Math.max(300, Math.floor(0.0016 * width * height));

    // Disable accidental second pass to prevent duplicate palette and reassign
    if (false) {
      // Adaptive K: drop tiny clusters and reassign their pixels to the nearest kept center
      for (let i = 0; i < K; i++) if (counts[i] >= minPixels) keepIdx.push(i);
      // Map old center -> new compact index
      keepIdx.forEach((ci, i) => (oldToNew[ci] = i));
      if (keepIdx.length > 0) {
        for (let i = 0; i < labelImg.length; i++) {
          const old = labelImg[i];
          if (oldToNew[old] !== -1) continue; // already kept
          const y = Math.floor(i / width);
          const x = i % width;
          const p = smoothMat.ucharPtr(y, x);
          let best = 0;
          let bestDist = Infinity;
          for (let j = 0; j < keptCenters.length; j++) {
            const c = keptCenters[j];
            const dr = p[0] - c[0];
            const dg = p[1] - c[1];
            const db = p[2] - c[2];
            const d2 = dr * dr + dg * dg + db * db;
            if (d2 < bestDist) {
              bestDist = d2;
              best = j;
            }
          }
          labelImg[i] = keepIdx[best]; // temporarily store old center id for masks below
        }
      }
    }

    for (let i = 0; i < labelImg.length; i++) {
      const y = Math.floor(i / width);
      const x = i % width;
      const lab = labelImg[i];
      const p = rgbMat.ucharPtr(y, x);
      sumR[lab] += p[0];
      sumG[lab] += p[1];
      sumB[lab] += p[2];
      cntR[lab] += 1;
    }

    keptSet.forEach((cid) => {
      const count = cntR[cid] || 1;
      const r = Math.round(sumR[cid] / count);
      const g = Math.round(sumG[cid] / count);
      const b = Math.round(sumB[cid] / count);
      const hex =
        "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
      palette.push({ id: cid, hex });
    });

    // Use a mutable palette and track clusters that should be overlays
    const overlayClusters = new Set();

    // Build masks per kept cluster and extract contours
    const clustersToProcess = keepIdx.length ? keepIdx : [...Array(K).keys()];
    for (const cId of clustersToProcess) {
      const mask = new cv.Mat(height, width, cv.CV_8UC1);
      mask.setTo(new cv.Scalar(0));

      // Fill mask for this cluster
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const ii = y * width + x;
          if (labelImg[ii] === cId) {
            mask.ucharPtr(y, x)[0] = 255;
          }
        }
      }

      // Detect outline-like cluster before subtraction
      const clusterPixels = cv.countNonZero(mask);
      const onOutline = new cv.Mat();
      cv.bitwise_and(mask, outline, onOutline);
      const outlinePixels = cv.countNonZero(onOutline);
      onOutline.delete();
      const overlapRatio = outlinePixels / Math.max(1, clusterPixels);

      // If most of the cluster is on edges, treat it as overlay (skip fillable regions)
      if (overlapRatio > 0.45 && clusterPixels < 0.35 * width * height) {
        overlayClusters.add(cId);
        mask.delete();
        continue;
      }

      // Subtract outline so black gaps remain holes inside regions
      cv.bitwise_and(mask, outlineInv, mask);

      // Cleanup speckles without bridging gaps
      const kernel3 = cv.getStructuringElement(
        cv.MORPH_ELLIPSE,
        new cv.Size(3, 3)
      );
      cv.morphologyEx(mask, mask, cv.MORPH_OPEN, kernel3);
      kernel3.delete();

      // Extract contours
      const contours = new cv.MatVector();
      const hierarchy = new cv.Mat();
      cv.findContours(
        mask,
        contours,
        hierarchy,
        cv.RETR_EXTERNAL,
        cv.CHAIN_APPROX_SIMPLE
      );

      const edgeMargin = 2;
      const hugeAreaThreshold = 0.08 * width * height;

      for (let i = 0; i < contours.size(); i++) {
        const cnt = contours.get(i);
        const area = cv.contourArea(cnt);
        if (area < minArea) {
          cnt.delete();
          continue;
        }
        const peri = cv.arcLength(cnt, true);
        const circularity = (4 * Math.PI * area) / (peri * peri + 1e-6);
        if (circularity < 0.02) {
          cnt.delete();
          continue;
        }

        // Tighter simplification to avoid slanted slabs
        const approx = new cv.Mat();
        cv.approxPolyDP(cnt, approx, 0.01 * peri, true);

        // Drop large edge-touching polygons (background leaks)
        let touchesEdge = false;
        for (let j = 0; j < approx.rows; j++) {
          const pt = approx.intPtr(j);
          const x = pt[0];
          const y = pt[1];
          if (
            x <= edgeMargin ||
            y <= edgeMargin ||
            x >= width - edgeMargin ||
            y >= height - edgeMargin
          ) {
            touchesEdge = true;
            break;
          }
        }
        if (touchesEdge && area > hugeAreaThreshold) {
          approx.delete();
          cnt.delete();
          continue;
        }

        let d = "";
        for (let j = 0; j < approx.rows; j++) {
          const pt = approx.intPtr(j);
          const x = pt[0];
          const y = pt[1];
          d += j === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
        }
        d += " Z";

        const moms = cv.moments(cnt);
        const cx = moms.m00 ? moms.m10 / moms.m00 : 0;
        const cy = moms.m00 ? moms.m01 / moms.m00 : 0;

        const id = `c-${cId}-p-${i}`;
        allPaths.push({
          id,
          colorId: cId,
          area,
          centroid: { x: cx, y: cy },
          d,
        });

        approx.delete();
        cnt.delete();
      }

      hierarchy.delete();
      contours.delete();
      mask.delete();
    }

    // Build thin, non-interactive outline overlay from the same outline mask
    const edgeContours = new cv.MatVector();
    const edgeHierarchy = new cv.Mat();
    cv.findContours(
      outline,
      edgeContours,
      edgeHierarchy,
      cv.RETR_EXTERNAL,
      cv.CHAIN_APPROX_SIMPLE
    );

    const gapColorId = -1; // overlay-only (no palette entry)
    const gapPaths = [];
    for (let i = 0; i < edgeContours.size(); i++) {
      const cnt = edgeContours.get(i);
      const area = cv.contourArea(cnt);
      if (area < 20) {
        cnt.delete();
        continue;
      }
      const peri = cv.arcLength(cnt, true);
      const approx = new cv.Mat();
      cv.approxPolyDP(cnt, approx, 0.01 * peri, true);

      let d = "";
      for (let j = 0; j < approx.rows; j++) {
        const pt = approx.intPtr(j);
        const x = pt[0];
        const y = pt[1];
        d += j === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
      }
      d += " Z";

      const moms = cv.moments(cnt);
      const cx = moms.m00 ? moms.m10 / moms.m00 : 0;
      const cy = moms.m00 ? moms.m01 / moms.m00 : 0;

      const id = `gap-${i}`;
      gapPaths.push({
        id,
        colorId: gapColorId,
        area,
        centroid: { x: cx, y: cy },
        d,
      });

      approx.delete();
      cnt.delete();
    }

    // Clean up outline mats
    outlineInv.delete();
    outline.delete();
    edgeHierarchy.delete();
    edgeContours.delete();

    // Optional: outer frame overlay
    const outerFrameId = "frame-0";
    const outerFrame = {
      id: outerFrameId,
      colorId: -2,
      area: width * height,
      centroid: { x: width / 2, y: height / 2 },
      d: `M 0 0 L ${width} 0 L ${width} ${height} L 0 ${height} Z`,
    };

    // Finalize palette: remove overlay clusters and dedupe before posting
    palette = palette.filter((c) => !overlayClusters.has(c.id));
    const uniq = new Map();
    for (const c of palette) if (!uniq.has(c.id)) uniq.set(c.id, c);
    palette = Array.from(uniq.values());

    // Draw order: large regions first; overlays last
    allPaths.sort((a, b) => b.area - a.area);
    const finalPaths = [...allPaths, ...gapPaths, outerFrame];

    rgbaMat.delete();
    rgbMat.delete();
    smoothMat.delete();
    samples.delete();
    labels.delete();
    centers.delete();

    const viewBox = `0 0 ${width} ${height}`;
    const svgString = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}">
    ${finalPaths
      .map(
        (p) =>
          `<path id="${p.id}" data-color="${p.colorId}" d="${p.d}" fill="none" stroke="currentColor" stroke-width="0.8"/>`
      )
      .join("\n")}
    </svg>`;

    self.postMessage({
      type: "PROCESS_DONE",
      payload: {
        viewBox,
        width,
        height,
        paths: finalPaths,
        palette,
        svgString,
      },
    });
    return;
  } catch (err) {
    self.postMessage({
      type: "PROCESS_ERROR",
      error: String((err && err.message) || err),
    });
  }
};

// New helper: smooth the label map with a 3x3 majority filter (1–2 passes)
// This suppresses pepper noise so outlines don’t explode into tiny interiors.
function modeFilterLabels(labelImg, width, height, groupCount, passes = 1) {
  const N = width * height;
  const out = new Int32Array(N);
  const freq = new Int32Array(groupCount);
  for (let p = 0; p < passes; p++) {
    out.set(labelImg);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        freq.fill(0);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const l = labelImg[(y + dy) * width + (x + dx)];
            freq[l] += 1;
          }
        }
        let bestLabel = labelImg[y * width + x];
        let bestCount = -1;
        for (let l = 0; l < groupCount; l++) {
          if (freq[l] > bestCount) {
            bestCount = freq[l];
            bestLabel = l;
          }
        }
        out[y * width + x] = bestLabel;
      }
    }
    labelImg.set(out);
  }
}
