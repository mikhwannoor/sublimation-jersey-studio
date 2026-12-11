import type {
  CustomPiecePattern,
  GradedPiece,
  NeckStyle,
  OrderProject,
  PieceId,
  PieceLandmarks,
  Point2D,
  SizeSpec,
  SleeveStyle,
  SublimationTolerances,
  UnitSystem,
} from '../types';
import { PIECE_LABELS } from '../data/defaults';

export const CM_PER_INCH = 2.54;

export function cmToDisplay(cm: number, unit: UnitSystem, decimals = 1): string {
  const val = unit === 'in' ? cm / CM_PER_INCH : cm;
  return val.toFixed(decimals);
}

export function formatDim(cm: number, unit: UnitSystem, decimals = 1): string {
  return `${cmToDisplay(cm, unit, decimals)} ${unit}`;
}

export function parseInputToCm(val: number, unit: UnitSystem): number {
  return unit === 'in' ? val * CM_PER_INCH : val;
}

/** Sample a cubic Bézier curve from p0 to p3 (excluding p0 to avoid duplicates when chaining) */
function sampleCubic(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  steps = 14
): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x =
      mt * mt * mt * p0.x +
      3 * mt * mt * t * p1.x +
      3 * mt * t * t * p2.x +
      t * t * t * p3.x;
    const y =
      mt * mt * mt * p0.y +
      3 * mt * mt * t * p1.y +
      3 * mt * t * t * p2.y +
      t * t * t * p3.y;
    pts.push({ x, y });
  }
  return pts;
}

/** Sample a quadratic Bézier curve from p0 to p2 (excluding p0) */
function sampleQuad(p0: Point2D, p1: Point2D, p2: Point2D, steps = 10): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push({
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    });
  }
  return pts;
}

/** Compute signed polygon area in screen coords (+Y down). Positive => clockwise on screen. */
export function signedArea(pts: Point2D[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

export function polygonArea(pts: Point2D[]): number {
  return Math.abs(signedArea(pts));
}

export function polygonBBox(pts: Point2D[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (!isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/** Ensure clockwise winding in +Y-down screen coordinate system (signedArea > 0) */
export function ensureClockwise(pts: Point2D[]): Point2D[] {
  const cleaned: Point2D[] = [];
  for (const p of pts) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.01) {
      cleaned.push(p);
    }
  }
  if (cleaned.length > 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < 0.01) {
      cleaned.pop();
    }
  }
  if (cleaned.length < 3) return cleaned;
  return signedArea(cleaned) < 0 ? [...cleaned].reverse() : cleaned;
}

/**
 * Outward offset for a clockwise (+Y down) closed polygon using miter-clamped edge normals.
 * Positive distance expands outward.
 */
export function offsetPolygon(rawPts: Point2D[], dist: number): Point2D[] {
  const pts = ensureClockwise(rawPts);
  if (pts.length < 3 || Math.abs(dist) < 0.001) {
    return pts.map((p) => ({ ...p }));
  }

  const n = pts.length;
  // For CW polygon in +Y-down coords:
  // edge e = (dx, dy) => outward normal pointing left of edge in screen space is (dy, -dx) / len
  const normals: Point2D[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    normals.push({ x: dy / len, y: -dx / len });
  }

  const result: Point2D[] = [];
  for (let i = 0; i < n; i++) {
    const nPrev = normals[(i - 1 + n) % n];
    const nCurr = normals[i];
    let bx = nPrev.x + nCurr.x;
    let by = nPrev.y + nCurr.y;
    const bLen = Math.hypot(bx, by);
    if (bLen < 1e-4) {
      result.push({
        x: pts[i].x + nCurr.x * dist,
        y: pts[i].y + nCurr.y * dist,
      });
    } else {
      bx /= bLen;
      by /= bLen;
      const dot = bx * nCurr.x + by * nCurr.y;
      const miter = dot > 0.35 ? Math.min(dist / dot, Math.abs(dist) * 1.85) * Math.sign(dist) : dist;
      result.push({
        x: pts[i].x + bx * miter,
        y: pts[i].y + by * miter,
      });
    }
  }
  return result;
}

function polylineLength(pts: Point2D[]): number {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) {
    sum += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return sum;
}

/** Generate parametric Front or Back body sew-line centered at X=0, HPS at Y=0 */
function buildBodySewLine(
  size: SizeSpec,
  isFront: boolean,
  sleeveStyle: SleeveStyle,
  neckStyle: NeckStyle
): { points: Point2D[]; neckArcCm: number; landmarks: Omit<PieceLandmarks, 'innerWidthCm' | 'innerHeightCm'> } {
  const halfNeck = size.neckWidth / 2;
  const halfShoulder = size.shoulderWidth / 2;
  const halfChest = size.chestHalf / 2;
  const halfHem = size.hemHalf / 2;
  const bodyLen = size.bodyLength;
  const armDepth = size.armholeDepth;
  const neckDrop = isFront
    ? neckStyle === 'v-neck'
      ? size.frontNeckDrop + 4.2
      : size.frontNeckDrop
    : size.backNeckDrop;

  // Shoulder drop increases gently with shoulder width
  const shoulderDrop = 2.4 + Math.max(0, (size.shoulderWidth - 36) * 0.08);
  // Subtle waist suppression (~1.2 cm per side) for athletic fit
  const halfWaist = halfChest - Math.min(1.4, (halfChest - halfHem) * 0.4 + 0.8);
  const waistY = armDepth + (bodyLen - armDepth) * 0.48;
  const hemCurveDrop = isFront ? 0.8 : 1.4; // subtle drop-tail on back

  const pts: Point2D[] = [];
  const leftHps: Point2D = { x: -halfNeck, y: 0 };
  const rightHps: Point2D = { x: halfNeck, y: 0 };
  pts.push(leftHps);

  // 1. Neckline (left HPS -> center neck -> right HPS)
  let neckCurvePts: Point2D[];
  if (isFront && neckStyle === 'v-neck') {
    const vBottom: Point2D = { x: 0, y: neckDrop };
    const leftLeg = sampleQuad(
      leftHps,
      { x: -halfNeck * 0.55, y: neckDrop * 0.52 },
      vBottom,
      8
    );
    const rightLeg = sampleQuad(
      vBottom,
      { x: halfNeck * 0.55, y: neckDrop * 0.52 },
      rightHps,
      8
    );
    neckCurvePts = [...leftLeg, ...rightLeg];
  } else {
    const cpY = isFront ? neckDrop * 1.15 : neckDrop * 1.25;
    neckCurvePts = sampleCubic(
      leftHps,
      { x: -halfNeck * 0.55, y: cpY },
      { x: halfNeck * 0.55, y: cpY },
      rightHps,
      16
    );
  }
  const neckArcCm = polylineLength([leftHps, ...neckCurvePts]);
  pts.push(...neckCurvePts);

  const rightUnderarm: Point2D = { x: halfChest, y: armDepth };
  const leftUnderarm: Point2D = { x: -halfChest, y: armDepth };

  if (sleeveStyle === 'set-in') {
    // 2. Right shoulder seam
    const rightShoulder: Point2D = { x: halfShoulder, y: shoulderDrop };
    pts.push(rightShoulder);

    // 3. Right set-in armhole curve (subtle scoop inward on front, slightly fuller on back)
    const scoop = isFront ? 1.5 : 0.7;
    const rightArmhole = sampleCubic(
      rightShoulder,
      { x: halfShoulder - scoop, y: shoulderDrop + (armDepth - shoulderDrop) * 0.45 },
      { x: halfShoulder - scoop * 0.4, y: armDepth - 1.2 },
      rightUnderarm,
      14
    );
    pts.push(...rightArmhole);
  } else {
    // Raglan diagonal seam directly from neck edge (offset slightly outward for collar) to underarm
    const raglanTopR: Point2D = { x: halfNeck + 1.2, y: 0.4 };
    pts.push(raglanTopR);
    const raglanCurveR = sampleCubic(
      raglanTopR,
      { x: halfNeck + (halfChest - halfNeck) * 0.36, y: armDepth * 0.32 },
      { x: halfChest - (halfChest - halfNeck) * 0.25, y: armDepth * 0.82 },
      rightUnderarm,
      16
    );
    pts.push(...raglanCurveR);
  }

  // 4. Right side seam (underarm -> subtle waist -> hem)
  const rightHem: Point2D = { x: halfHem, y: bodyLen };
  const rightSide = sampleCubic(
    rightUnderarm,
    { x: halfWaist, y: waistY },
    { x: halfHem + 0.2, y: bodyLen - (bodyLen - waistY) * 0.4 },
    rightHem,
    12
  );
  pts.push(...rightSide);

  // 5. Bottom hem (gentle athletic curve)
  const leftHem: Point2D = { x: -halfHem, y: bodyLen };
  const bottomHem = sampleQuad(
    rightHem,
    { x: 0, y: bodyLen + hemCurveDrop },
    leftHem,
    10
  );
  pts.push(...bottomHem);

  // 6. Left side seam (hem -> waist -> underarm)
  const leftSide = sampleCubic(
    leftHem,
    { x: -halfHem - 0.2, y: bodyLen - (bodyLen - waistY) * 0.4 },
    { x: -halfWaist, y: waistY },
    leftUnderarm,
    12
  );
  pts.push(...leftSide);

  // 7. Left armhole & shoulder back to leftHps
  if (sleeveStyle === 'set-in') {
    const leftShoulder: Point2D = { x: -halfShoulder, y: shoulderDrop };
    const scoop = isFront ? 1.5 : 0.7;
    const leftArmhole = sampleCubic(
      leftUnderarm,
      { x: -halfShoulder + scoop * 0.4, y: armDepth - 1.2 },
      { x: -halfShoulder + scoop, y: shoulderDrop + (armDepth - shoulderDrop) * 0.45 },
      leftShoulder,
      14
    );
    pts.push(...leftArmhole);
  } else {
    const raglanTopL: Point2D = { x: -halfNeck - 1.2, y: 0.4 };
    const raglanCurveL = sampleCubic(
      leftUnderarm,
      { x: -halfChest + (halfChest - halfNeck) * 0.25, y: armDepth * 0.82 },
      { x: -halfNeck - (halfChest - halfNeck) * 0.36, y: armDepth * 0.32 },
      raglanTopL,
      16
    );
    pts.push(...raglanCurveL);
  }

  return {
    points: ensureClockwise(pts),
    neckArcCm,
    landmarks: {
      centerX: 0,
      topY: 0,
      bottomY: bodyLen + hemCurveDrop * 0.5,
      neckCenterY: neckDrop,
      chestLineY: armDepth + 1.5,
      hemY: bodyLen,
    },
  };
}

/** Generate parametric Left or Right Short Sleeve centered at X=0, top cap at Y=0 */
function buildSleeveSewLine(
  size: SizeSpec,
  isLeft: boolean,
  sleeveStyle: SleeveStyle
): { points: Point2D[]; neckTopArcCm: number; landmarks: Omit<PieceLandmarks, 'innerWidthCm' | 'innerHeightCm'> } {
  const halfBicep = size.bicepHalf;
  const halfCuff = size.sleeveOpeningHalf;
  const len = size.sleeveLength;
  const pts: Point2D[] = [];

  if (sleeveStyle === 'set-in') {
    const capH = Math.max(8.5, size.armholeDepth * 0.46);
    const totalLen = Math.max(len + capH * 0.35, capH + 10);
    // Asymmetric subtle front/back bell cap
    const frontBias = isLeft ? -1 : 1; // front side slightly deeper scoop
    const topCap: Point2D = { x: 0, y: 0 };
    const rightUnder: Point2D = { x: halfBicep, y: capH };
    const leftUnder: Point2D = { x: -halfBicep, y: capH };
    const rightCuff: Point2D = { x: halfCuff, y: totalLen };
    const leftCuff: Point2D = { x: -halfCuff, y: totalLen };

    pts.push(topCap);
    // Right bell cap curve
    pts.push(
      ...sampleCubic(
        topCap,
        { x: halfBicep * 0.42, y: frontBias > 0 ? 0.6 : 0.2 },
        { x: halfBicep * 0.65, y: capH - (frontBias > 0 ? 0.8 : 1.4) },
        rightUnder,
        14
      )
    );
    // Right underarm seam to cuff
    pts.push(rightCuff);
    // Cuff hem
    pts.push(leftCuff);
    // Left underarm seam
    pts.push(leftUnder);
    // Left bell cap curve back to topCap
    pts.push(
      ...sampleCubic(
        leftUnder,
        { x: -halfBicep * 0.65, y: capH - (frontBias < 0 ? 0.8 : 1.4) },
        { x: -halfBicep * 0.42, y: frontBias < 0 ? 0.6 : 0.2 },
        topCap,
        14
      )
    );

    return {
      points: ensureClockwise(pts),
      neckTopArcCm: 0,
      landmarks: {
        centerX: 0,
        topY: 0,
        bottomY: totalLen,
        neckCenterY: capH * 0.5,
        chestLineY: capH + (totalLen - capH) * 0.42,
        hemY: totalLen,
      },
    };
  } else {
    // Raglan sleeve extends all the way up to collar opening!
    const topNeckW = Math.max(5.2, size.neckWidth * 0.34);
    const capH = size.armholeDepth * 0.85;
    const totalLen = len + size.shoulderWidth * 0.24;

    const topL: Point2D = { x: -topNeckW / 2, y: 0.4 };
    const topR: Point2D = { x: topNeckW / 2, y: 0.4 };
    const rightUnder: Point2D = { x: halfBicep + 1.2, y: capH };
    const leftUnder: Point2D = { x: -(halfBicep + 1.2), y: capH };
    const rightCuff: Point2D = { x: halfCuff, y: totalLen };
    const leftCuff: Point2D = { x: -halfCuff, y: totalLen };

    pts.push(topL);
    const neckCurve = sampleQuad(topL, { x: 0, y: 1.5 }, topR, 6);
    const neckTopArcCm = polylineLength([topL, ...neckCurve]);
    pts.push(...neckCurve);

    // Right raglan seam down to underarm
    pts.push(
      ...sampleCubic(
        topR,
        { x: topNeckW * 0.75, y: capH * 0.32 },
        { x: (halfBicep + 1.2) * 0.8, y: capH * 0.75 },
        rightUnder,
        14
      )
    );
    pts.push(rightCuff);
    pts.push(leftCuff);
    pts.push(leftUnder);
    pts.push(
      ...sampleCubic(
        leftUnder,
        { x: -(halfBicep + 1.2) * 0.8, y: capH * 0.75 },
        { x: -topNeckW * 0.75, y: capH * 0.32 },
        topL,
        14
      )
    );

    return {
      points: ensureClockwise(pts),
      neckTopArcCm,
      landmarks: {
        centerX: 0,
        topY: 0,
        bottomY: totalLen,
        neckCenterY: capH * 0.4,
        chestLineY: capH + (totalLen - capH) * 0.45,
        hemY: totalLen,
      },
    };
  }
}

/** Generate Collar / Neckband sew-line calculated from actual neck curve perimeter */
function buildCollarSewLine(
  frontNeckArcCm: number,
  backNeckArcCm: number,
  raglanExtraNeckCm: number,
  neckStyle: NeckStyle
): { points: Point2D[]; landmarks: Omit<PieceLandmarks, 'innerWidthCm' | 'innerHeightCm'> } {
  // Athletic rib/interlock knit stretches ~10% so cut length = 0.91 * neckline circumference
  const stretchFactor = neckStyle === 'v-neck' ? 0.94 : 0.90;
  const bandLen = Math.max(32, (frontNeckArcCm + backNeckArcCm + raglanExtraNeckCm) * stretchFactor);
  const bandH = neckStyle === 'v-neck' ? 5.6 : 5.0; // folded in half when sewn => ~2.5-2.8cm visible collar
  const halfW = bandLen / 2;
  const pts: Point2D[] = [
    { x: -halfW, y: 0 },
    { x: halfW, y: 0 },
    { x: halfW, y: bandH },
    { x: -halfW, y: bandH },
  ];
  return {
    points: pts,
    landmarks: {
      centerX: 0,
      topY: 0,
      bottomY: bandH,
      neckCenterY: 0,
      chestLineY: bandH / 2,
      hemY: bandH,
    },
  };
}

/**
 * 9-Zone / Anchor-Zone Grading for custom uploaded SVG/DXF sewing patterns.
 * Preserves anatomical neckline, shoulder, armhole, chest, and hem proportions cleanly.
 */
function gradeCustomPattern(
  custom: CustomPiecePattern,
  baseSize: SizeSpec,
  targetSize: SizeSpec
): { points: Point2D[]; landmarks: Omit<PieceLandmarks, 'innerWidthCm' | 'innerHeightCm'> } {
  const rChest = targetSize.chestHalf / baseSize.chestHalf;
  const rLen = targetSize.bodyLength / baseSize.bodyLength;
  const rShoulder = targetSize.shoulderWidth / baseSize.shoulderWidth;
  const rNeck = targetSize.neckWidth / baseSize.neckWidth;
  const rArm = targetSize.armholeDepth / baseSize.armholeDepth;
  const rHem = targetSize.hemHalf / baseSize.hemHalf;
  const rSleeveLen = targetSize.sleeveLength / baseSize.sleeveLength;
  const rBicep = targetSize.bicepHalf / baseSize.bicepHalf;
  const rCuff = targetSize.sleeveOpeningHalf / baseSize.sleeveOpeningHalf;

  const cx = custom.baseWidthCm / 2;
  const w = Math.max(custom.baseWidthCm, 1);
  const h = Math.max(custom.baseHeightCm, 1);

  const gradedPts = custom.points.map((p) => {
    const dx = p.x - cx; // centered horizontally
    const nx = Math.abs(dx) / (w / 2); // 0 at center, 1 at outer edge
    const ny = Math.max(0, Math.min(1, p.y / h)); // 0 at top, 1 at bottom

    if (custom.gradingMode === 'proportional') {
      let sx = rChest;
      let sy = rLen;
      if (custom.pieceId === 'sleeveL' || custom.pieceId === 'sleeveR') {
        sx = rBicep;
        sy = rSleeveLen;
      } else if (custom.pieceId === 'collar') {
        sx = rNeck;
        sy = 1;
      }
      return { x: dx * sx, y: p.y * sy };
    }

    // Anchor-zone anatomical grading
    if (custom.pieceId === 'front' || custom.pieceId === 'back') {
      // Horizontal scale blends smoothly from neck (center-top) -> shoulder -> chest -> hem
      let sx: number;
      if (ny < 0.22) {
        const neckWeight = Math.max(0, 1 - nx * 1.8);
        sx = rNeck * neckWeight + rShoulder * (1 - neckWeight);
      } else if (ny < 0.42) {
        const t = (ny - 0.22) / 0.2;
        sx = rShoulder * (1 - t) + rChest * t;
      } else {
        const t = (ny - 0.42) / 0.58;
        sx = rChest * (1 - t) + rHem * t;
      }

      // Vertical scale preserves armhole depth upper region & total length lower region
      let sy: number;
      if (ny < 0.35) {
        sy = rArm;
      } else {
        const t = (ny - 0.35) / 0.65;
        sy = rArm * (1 - t) + rLen * t;
      }
      return { x: dx * sx, y: p.y * sy };
    }

    if (custom.pieceId === 'sleeveL' || custom.pieceId === 'sleeveR') {
      const sx = rBicep * (1 - ny) + rCuff * ny;
      const sy = ny < 0.35 ? rArm : rArm * (1 - ny) + rSleeveLen * ny;
      return { x: dx * sx, y: p.y * sy };
    }

    // Collar
    return { x: dx * rNeck, y: p.y };
  });

  const bbox = polygonBBox(gradedPts);
  const topY = bbox.minY;
  const bottomY = bbox.maxY;
  const totalH = bbox.height || 1;

  return {
    points: ensureClockwise(gradedPts),
    landmarks: {
      centerX: (bbox.minX + bbox.maxX) / 2,
      topY,
      bottomY,
      neckCenterY:
        topY +
        (custom.pieceId === 'front'
          ? targetSize.frontNeckDrop
          : custom.pieceId === 'back'
          ? targetSize.backNeckDrop
          : totalH * 0.15),
      chestLineY: topY + Math.min(totalH * 0.36, targetSize.armholeDepth),
      hemY: bottomY,
    },
  };
}

/**
 * Build a complete GradedPiece with:
 * - Sew line, Cut line (+seamAllowance), Bleed line (+bleed)
 * - Heat-press X/Y shrinkage compensation
 * - Coordinates normalized so the outer bleed bounding box starts cleanly at (0, 0)
 */
export function buildGradedPiece(
  project: OrderProject,
  pieceId: PieceId,
  sizeId: string,
  neckOverride?: NeckStyle | ''
): GradedPiece {
  const size = project.sizes.find((s) => s.id === sizeId) ?? project.sizes[0];
  const baseSize = project.sizes.find((s) => s.id === project.baseSizeId) ?? project.sizes[0];
  const neckStyle: NeckStyle = neckOverride || project.neckStyle;
  const sleeveStyle: SleeveStyle = project.sleeveStyle;
  const tol: SublimationTolerances = project.tolerances;

  const custom = project.customPieces[pieceId];
  let rawSew: Point2D[];
  let rawLandmarks: Omit<PieceLandmarks, 'innerWidthCm' | 'innerHeightCm'>;
  let isCustom = false;

  if (custom && custom.points.length >= 3) {
    const graded = gradeCustomPattern(custom, baseSize, size);
    rawSew = graded.points;
    rawLandmarks = graded.landmarks;
    isCustom = true;
  } else {
    if (pieceId === 'front') {
      const built = buildBodySewLine(size, true, sleeveStyle, neckStyle);
      rawSew = built.points;
      rawLandmarks = built.landmarks;
    } else if (pieceId === 'back') {
      const built = buildBodySewLine(size, false, sleeveStyle, neckStyle);
      rawSew = built.points;
      rawLandmarks = built.landmarks;
    } else if (pieceId === 'sleeveL') {
      const built = buildSleeveSewLine(size, true, sleeveStyle);
      rawSew = built.points;
      rawLandmarks = built.landmarks;
    } else if (pieceId === 'sleeveR') {
      const built = buildSleeveSewLine(size, false, sleeveStyle);
      rawSew = built.points;
      rawLandmarks = built.landmarks;
    } else {
      // Collar length matches actual front + back (+ raglan sleeve) neck curves!
      const f = buildBodySewLine(size, true, sleeveStyle, neckStyle);
      const b = buildBodySewLine(size, false, sleeveStyle, neckStyle);
      const sl = sleeveStyle === 'raglan' ? buildSleeveSewLine(size, true, sleeveStyle).neckTopArcCm * 2 : 0;
      const built = buildCollarSewLine(f.neckArcCm, b.neckArcCm, sl, neckStyle);
      rawSew = built.points;
      rawLandmarks = built.landmarks;
    }
  }

  const finishedBBox = polygonBBox(rawSew);

  // Offset sew -> cut -> bleed (before heat-press shrinkage scaling)
  const rawCut = offsetPolygon(rawSew, tol.seamAllowanceCm);
  const rawBleed = offsetPolygon(rawCut, tol.bleedCm);

  // Apply independent heat-press shrinkage compensation:
  // If fabric shrinks by s%, print at 1 / (1 - s/100) so after pressing it lands on spec.
  const shrinkScaleX = 1 / Math.max(0.7, 1 - tol.shrinkXPercent / 100);
  const shrinkScaleY = 1 / Math.max(0.7, 1 - tol.shrinkYPercent / 100);

  const scalePt = (p: Point2D): Point2D => ({
    x: p.x * shrinkScaleX,
    y: p.y * shrinkScaleY,
  });

  const scaledSew = rawSew.map(scalePt);
  const scaledCut = rawCut.map(scalePt);
  const scaledBleed = rawBleed.map(scalePt);

  const bleedBBox = polygonBBox(scaledBleed);
  const shiftX = -bleedBBox.minX;
  const shiftY = -bleedBBox.minY;

  const shiftPt = (p: Point2D): Point2D => ({
    x: p.x + shiftX,
    y: p.y + shiftY,
  });

  const sewLine = scaledSew.map(shiftPt);
  const cutLine = scaledCut.map(shiftPt);
  const bleedLine = scaledBleed.map(shiftPt);
  const sewShiftedBBox = polygonBBox(sewLine);

  const landmarks: PieceLandmarks = {
    centerX: rawLandmarks.centerX * shrinkScaleX + shiftX,
    topY: rawLandmarks.topY * shrinkScaleY + shiftY,
    bottomY: rawLandmarks.bottomY * shrinkScaleY + shiftY,
    neckCenterY: rawLandmarks.neckCenterY * shrinkScaleY + shiftY,
    chestLineY: rawLandmarks.chestLineY * shrinkScaleY + shiftY,
    hemY: rawLandmarks.hemY * shrinkScaleY + shiftY,
    innerWidthCm: sewShiftedBBox.width,
    innerHeightCm: sewShiftedBBox.height,
  };

  return {
    pieceId,
    label: PIECE_LABELS[pieceId],
    sizeId: size.id,
    sewLine,
    cutLine,
    bleedLine,
    widthCm: bleedBBox.width,
    heightCm: bleedBBox.height,
    finishedWidthCm: finishedBBox.width,
    finishedHeightCm: finishedBBox.height,
    shrinkScaleX,
    shrinkScaleY,
    landmarks,
    isCustom,
  };
}

/**
 * Build raw centered sew-line (unshifted around X=0, HPS=0) for concentric Stacked Grade Nest CAD view!
 */
export function buildStackedGradeContour(
  project: OrderProject,
  pieceId: PieceId,
  sizeId: string
): { size: SizeSpec; sewLine: Point2D[]; cutLine: Point2D[]; bbox: ReturnType<typeof polygonBBox> } {
  const size = project.sizes.find((s) => s.id === sizeId) ?? project.sizes[0];
  const baseSize = project.sizes.find((s) => s.id === project.baseSizeId) ?? project.sizes[0];
  const custom = project.customPieces[pieceId];
  let sewLine: Point2D[];

  if (custom && custom.points.length >= 3) {
    sewLine = gradeCustomPattern(custom, baseSize, size).points;
  } else if (pieceId === 'front') {
    sewLine = buildBodySewLine(size, true, project.sleeveStyle, project.neckStyle).points;
  } else if (pieceId === 'back') {
    sewLine = buildBodySewLine(size, false, project.sleeveStyle, project.neckStyle).points;
  } else if (pieceId === 'sleeveL') {
    sewLine = buildSleeveSewLine(size, true, project.sleeveStyle).points;
  } else if (pieceId === 'sleeveR') {
    sewLine = buildSleeveSewLine(size, false, project.sleeveStyle).points;
  } else {
    const f = buildBodySewLine(size, true, project.sleeveStyle, project.neckStyle);
    const b = buildBodySewLine(size, false, project.sleeveStyle, project.neckStyle);
    const sl =
      project.sleeveStyle === 'raglan'
        ? buildSleeveSewLine(size, true, project.sleeveStyle).neckTopArcCm * 2
        : 0;
    sewLine = buildCollarSewLine(f.neckArcCm, b.neckArcCm, sl, project.neckStyle).points;
  }

  const cutLine = offsetPolygon(sewLine, project.tolerances.seamAllowanceCm);
  return {
    size,
    sewLine,
    cutLine,
    bbox: polygonBBox(cutLine),
  };
}

export function pointsToSvgPath(pts: Point2D[]): string {
  if (pts.length === 0) return '';
  let d = `M ${pts[0].x.toFixed(3)} ${pts[0].y.toFixed(3)}`;
  for (let i = 1; i < pts.length; i++) {
    d += ` L ${pts[i].x.toFixed(3)} ${pts[i].y.toFixed(3)}`;
  }
  return `${d} Z`;
}
