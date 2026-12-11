import type { CustomPiecePattern, PieceId, Point2D } from '../types';
import { ensureClockwise, polygonBBox } from './patternEngine';

/**
 * Sample an SVG file using the browser's native SVGGeometryElement API.
 * Supports <path>, <polygon>, <polyline>, <rect>, <circle>, <ellipse>.
 */
export function parseSvgPattern(
  svgText: string,
  pieceId: PieceId,
  fileName: string,
  baseSizeId: string,
  calibratedWidthCm: number
): CustomPiecePattern {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) {
    throw new Error('No <svg> root element found in uploaded file.');
  }

  // Mount temporarily off-screen to leverage native getTotalLength / getPointAtLength
  const wrapper = document.createElement('div');
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-99999px';
  wrapper.style.top = '-99999px';
  wrapper.style.width = '1000px';
  wrapper.style.height = '1000px';
  wrapper.style.visibility = 'hidden';
  const imported = document.importNode(svgEl, true);
  wrapper.appendChild(imported);
  document.body.appendChild(wrapper);

  try {
    const candidates = imported.querySelectorAll('path, polygon, polyline, rect, ellipse, circle');
    let bestPts: Point2D[] = [];
    let bestArea = 0;

    candidates.forEach((node) => {
      const geom = node as unknown as SVGGeometryElement;
      if (typeof geom.getTotalLength !== 'function') return;
      const len = geom.getTotalLength();
      if (!isFinite(len) || len < 1) return;

      const sampleCount = 110;
      const pts: Point2D[] = [];
      for (let i = 0; i < sampleCount; i++) {
        const pt = geom.getPointAtLength((i / sampleCount) * len);
        pts.push({ x: pt.x, y: pt.y });
      }
      const box = polygonBBox(pts);
      const area = box.width * box.height;
      if (area > bestArea) {
        bestArea = area;
        bestPts = pts;
      }
    });

    if (bestPts.length < 3 || bestArea <= 0) {
      throw new Error('Could not find a valid vector contour (<path>, <polygon>, or <rect>) in the SVG.');
    }

    return normalizeToCustomPattern(bestPts, pieceId, fileName, baseSizeId, calibratedWidthCm);
  } finally {
    document.body.removeChild(wrapper);
  }
}

/**
 * Parse standard CAD ASCII DXF pattern files (LWPOLYLINE, POLYLINE/VERTEX, LINE, ARC).
 * Flips Y-axis from CAD (+Y up) to screen/garment coordinates (+Y down).
 */
export function parseDxfPattern(
  dxfText: string,
  pieceId: PieceId,
  fileName: string,
  baseSizeId: string,
  calibratedWidthCm: number
): CustomPiecePattern {
  const lines = dxfText.split(/\r?\n/).map((l) => l.trim());
  const pairs: Array<{ code: number; value: string }> = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number.parseInt(lines[i], 10);
    if (!Number.isNaN(code)) {
      pairs.push({ code, value: lines[i + 1] });
    }
  }

  const loops: Point2D[][] = [];
  const looseSegments: Array<[Point2D, Point2D]> = [];

  let i = 0;
  while (i < pairs.length) {
    const p = pairs[i];
    if (p.code === 0 && p.value === 'LWPOLYLINE') {
      const pts: Point2D[] = [];
      let currX: number | null = null;
      i++;
      while (i < pairs.length && pairs[i].code !== 0) {
        if (pairs[i].code === 10) {
          currX = Number.parseFloat(pairs[i].value);
        } else if (pairs[i].code === 20 && currX !== null) {
          const y = Number.parseFloat(pairs[i].value);
          if (isFinite(currX) && isFinite(y)) {
            pts.push({ x: currX, y: -y });
          }
          currX = null;
        }
        i++;
      }
      if (pts.length >= 3) loops.push(pts);
      continue;
    }

    if (p.code === 0 && p.value === 'POLYLINE') {
      const pts: Point2D[] = [];
      i++;
      while (i < pairs.length && !(pairs[i].code === 0 && pairs[i].value === 'SEQEND')) {
        if (pairs[i].code === 0 && pairs[i].value === 'VERTEX') {
          let vx: number | null = null;
          let vy: number | null = null;
          i++;
          while (i < pairs.length && pairs[i].code !== 0) {
            if (pairs[i].code === 10) vx = Number.parseFloat(pairs[i].value);
            if (pairs[i].code === 20) vy = Number.parseFloat(pairs[i].value);
            i++;
          }
          if (vx !== null && vy !== null && isFinite(vx) && isFinite(vy)) {
            pts.push({ x: vx, y: -vy });
          }
          continue;
        }
        i++;
      }
      if (pts.length >= 3) loops.push(pts);
      i++;
      continue;
    }

    if (p.code === 0 && p.value === 'LINE') {
      let x1 = 0,
        y1 = 0,
        x2 = 0,
        y2 = 0;
      i++;
      while (i < pairs.length && pairs[i].code !== 0) {
        if (pairs[i].code === 10) x1 = Number.parseFloat(pairs[i].value);
        if (pairs[i].code === 20) y1 = Number.parseFloat(pairs[i].value);
        if (pairs[i].code === 11) x2 = Number.parseFloat(pairs[i].value);
        if (pairs[i].code === 21) y2 = Number.parseFloat(pairs[i].value);
        i++;
      }
      looseSegments.push([
        { x: x1, y: -y1 },
        { x: x2, y: -y2 },
      ]);
      continue;
    }

    if (p.code === 0 && p.value === 'ARC') {
      let cx = 0,
        cy = 0,
        r = 0,
        a1 = 0,
        a2 = 0;
      i++;
      while (i < pairs.length && pairs[i].code !== 0) {
        if (pairs[i].code === 10) cx = Number.parseFloat(pairs[i].value);
        if (pairs[i].code === 20) cy = Number.parseFloat(pairs[i].value);
        if (pairs[i].code === 40) r = Number.parseFloat(pairs[i].value);
        if (pairs[i].code === 50) a1 = Number.parseFloat(pairs[i].value);
        if (pairs[i].code === 51) a2 = Number.parseFloat(pairs[i].value);
        i++;
      }
      if (r > 0) {
        let end = a2;
        if (end <= a1) end += 360;
        const steps = 10;
        let prev: Point2D | null = null;
        for (let s = 0; s <= steps; s++) {
          const rad = ((a1 + ((end - a1) * s) / steps) * Math.PI) / 180;
          const pt = { x: cx + r * Math.cos(rad), y: -(cy + r * Math.sin(rad)) };
          if (prev) looseSegments.push([prev, pt]);
          prev = pt;
        }
      }
      continue;
    }

    i++;
  }

  // Chain loose segments if no closed polyline was found
  if (loops.length === 0 && looseSegments.length >= 3) {
    const remaining = [...looseSegments];
    const chain: Point2D[] = [remaining[0][0], remaining[0][1]];
    remaining.shift();
    const eps = 1.5;
    let progress = true;
    while (remaining.length > 0 && progress) {
      progress = false;
      const tail = chain[chain.length - 1];
      let bestIdx = -1;
      let bestDist = Infinity;
      let flip = false;
      for (let k = 0; k < remaining.length; k++) {
        const d0 = Math.hypot(remaining[k][0].x - tail.x, remaining[k][0].y - tail.y);
        const d1 = Math.hypot(remaining[k][1].x - tail.x, remaining[k][1].y - tail.y);
        if (d0 < bestDist) {
          bestDist = d0;
          bestIdx = k;
          flip = false;
        }
        if (d1 < bestDist) {
          bestDist = d1;
          bestIdx = k;
          flip = true;
        }
      }
      if (bestIdx >= 0 && bestDist <= eps * 10) {
        const seg = remaining.splice(bestIdx, 1)[0];
        chain.push(flip ? seg[0] : seg[1]);
        progress = true;
      }
    }
    if (chain.length >= 3) loops.push(chain);
  }

  let bestLoop: Point2D[] = [];
  let bestArea = 0;
  for (const loop of loops) {
    const box = polygonBBox(loop);
    const area = box.width * box.height;
    if (area > bestArea) {
      bestArea = area;
      bestLoop = loop;
    }
  }

  if (bestLoop.length < 3 || bestArea <= 0) {
    throw new Error('No valid LWPOLYLINE, POLYLINE, or LINE contour found in the DXF file.');
  }

  return normalizeToCustomPattern(bestLoop, pieceId, fileName, baseSizeId, calibratedWidthCm);
}

function normalizeToCustomPattern(
  rawPts: Point2D[],
  pieceId: PieceId,
  fileName: string,
  baseSizeId: string,
  calibratedWidthCm: number
): CustomPiecePattern {
  const box = polygonBBox(rawPts);
  const scale = calibratedWidthCm / Math.max(box.width, 0.001);
  const normalized = ensureClockwise(
    rawPts.map((p) => ({
      x: (p.x - box.minX) * scale,
      y: (p.y - box.minY) * scale,
    }))
  );
  const finalBox = polygonBBox(normalized);
  return {
    pieceId,
    fileName,
    points: normalized,
    baseWidthCm: finalBox.width,
    baseHeightCm: finalBox.height,
    baseSizeId,
    gradingMode: 'anchor-zone',
  };
}
