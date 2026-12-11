import type {
  GradedPiece,
  NestedPlacement,
  NestingResult,
  OrderProject,
  PieceId,
} from '../types';
import { PIECE_ORDER } from '../data/defaults';
import { buildGradedPiece, polygonArea } from './patternEngine';

interface FreeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PendingPiece {
  id: string;
  playerId: string;
  playerNumber: string;
  playerName: string;
  copyIndex: number;
  sizeId: string;
  kitVariantId: string;
  pieceId: PieceId;
  piece: GradedPiece;
  playerOrderIdx: number;
}

/**
 * 2D MaxRects Bottom-Left Strip Packing on a continuous sublimation paper roll.
 * Keeps garment grainline warp-aligned (0° or 180°) to preserve knit stretch and X/Y shrinkage accuracy.
 */
export function computeRollNesting(project: OrderProject): NestingResult {
  const { rollWidthCm, rollMarginCm, pieceGapCm, allow180Rotation, groupByPlayer, includePieces } =
    project.nesting;

  const usableWidth = Math.max(20, rollWidthCm - rollMarginCm * 2);
  const pieceCache = new Map<string, GradedPiece>();

  const getCachedPiece = (
    pieceId: PieceId,
    sizeId: string,
    neckOverride?: '' | 'crew' | 'v-neck'
  ): GradedPiece => {
    const key = `${pieceId}|${sizeId}|${neckOverride || ''}`;
    const existing = pieceCache.get(key);
    if (existing) return existing;
    const built = buildGradedPiece(project, pieceId, sizeId, neckOverride);
    pieceCache.set(key, built);
    return built;
  };

  // Expand roster into individual print pieces (respecting player qty)
  const pending: PendingPiece[] = [];
  project.roster.forEach((player, pIdx) => {
    const copies = Math.max(1, Math.min(50, Math.round(player.qty || 1)));
    for (let copy = 1; copy <= copies; copy++) {
      for (const pieceId of PIECE_ORDER) {
        if (!includePieces[pieceId]) continue;
        const piece = getCachedPiece(pieceId, player.sizeId, player.neckOverride);
        pending.push({
          id: `${player.id}-c${copy}-${pieceId}`,
          playerId: player.id,
          playerNumber: player.number,
          playerName: player.name,
          copyIndex: copy,
          sizeId: player.sizeId,
          kitVariantId: player.kitVariantId,
          pieceId,
          piece,
          playerOrderIdx: pIdx * 100 + copy,
        });
      }
    }
  });

  if (groupByPlayer) {
    pending.sort((a, b) => {
      if (a.playerOrderIdx !== b.playerOrderIdx) return a.playerOrderIdx - b.playerOrderIdx;
      return b.piece.heightCm - a.piece.heightCm;
    });
  } else {
    // Sort largest area/height first for high-density MaxRects packing
    pending.sort((a, b) => {
      const hDiff = b.piece.heightCm - a.piece.heightCm;
      if (Math.abs(hDiff) > 2.5) return hDiff;
      return b.piece.widthCm - a.piece.widthCm;
    });
  }

  const MAX_STRIP_H = 1_000_000;
  let freeRects: FreeRect[] = [
    { x: rollMarginCm, y: rollMarginCm, w: usableWidth, h: MAX_STRIP_H },
  ];

  const placements: NestedPlacement[] = [];
  let overflowCount = 0;
  let maxUsedY = rollMarginCm;
  let totalPieceAreaCm2 = 0;

  for (let idx = 0; idx < pending.length; idx++) {
    const item = pending[idx];
    const pw = item.piece.widthCm;
    const ph = item.piece.heightCm;

    if (pw > usableWidth + 0.01) {
      overflowCount++;
      // Still place at left margin at bottom so user can see what overflowed
      const yPos = maxUsedY + (placements.length > 0 ? pieceGapCm : 0);
      placements.push({
        id: item.id,
        playerId: item.playerId,
        playerNumber: item.playerNumber,
        playerName: item.playerName,
        copyIndex: item.copyIndex,
        sizeId: item.sizeId,
        kitVariantId: item.kitVariantId,
        pieceId: item.pieceId,
        piece: item.piece,
        xCm: rollMarginCm,
        yCm: yPos,
        widthCm: pw,
        heightCm: ph,
        rotated180: false,
      });
      maxUsedY = Math.max(maxUsedY, yPos + ph);
      totalPieceAreaCm2 += polygonArea(item.piece.bleedLine);
      continue;
    }

    // Find best bottom-left free rect
    let bestRectIdx = -1;
    let bestY = Infinity;
    let bestX = Infinity;

    for (let r = 0; r < freeRects.length; r++) {
      const fr = freeRects[r];
      if (pw <= fr.w + 0.001 && ph <= fr.h + 0.001) {
        if (fr.y < bestY - 0.01 || (Math.abs(fr.y - bestY) <= 0.01 && fr.x < bestX)) {
          bestY = fr.y;
          bestX = fr.x;
          bestRectIdx = r;
        }
      }
    }

    if (bestRectIdx === -1) {
      bestX = rollMarginCm;
      bestY = maxUsedY + pieceGapCm;
    }

    // Alternate 180° rotation for adjacent sleeves or odd-column body pieces when enabled
    const rotated180 =
      allow180Rotation &&
      ((item.pieceId === 'sleeveR' && idx % 2 === 1) ||
        (item.pieceId === 'back' && bestX > rollMarginCm + 5));

    placements.push({
      id: item.id,
      playerId: item.playerId,
      playerNumber: item.playerNumber,
      playerName: item.playerName,
      copyIndex: item.copyIndex,
      sizeId: item.sizeId,
      kitVariantId: item.kitVariantId,
      pieceId: item.pieceId,
      piece: item.piece,
      xCm: bestX,
      yCm: bestY,
      widthCm: pw,
      heightCm: ph,
      rotated180,
    });

    maxUsedY = Math.max(maxUsedY, bestY + ph);
    totalPieceAreaCm2 += polygonArea(item.piece.bleedLine);

    // Reserve placed rect + inter-piece gap in MaxRects free list
    const placed: FreeRect = {
      x: bestX,
      y: bestY,
      w: pw + pieceGapCm,
      h: ph + pieceGapCm,
    };

    const nextFree: FreeRect[] = [];
    for (const fr of freeRects) {
      if (!rectsOverlap(fr, placed)) {
        nextFree.push(fr);
        continue;
      }
      // Split intersecting free rect into up to 4 sub-rectangles
      if (placed.x > fr.x && placed.x < fr.x + fr.w) {
        nextFree.push({ x: fr.x, y: fr.y, w: placed.x - fr.x, h: fr.h });
      }
      if (placed.x + placed.w < fr.x + fr.w) {
        nextFree.push({
          x: placed.x + placed.w,
          y: fr.y,
          w: fr.x + fr.w - (placed.x + placed.w),
          h: fr.h,
        });
      }
      if (placed.y > fr.y && placed.y < fr.y + fr.h) {
        nextFree.push({ x: fr.x, y: fr.y, w: fr.w, h: placed.y - fr.y });
      }
      if (placed.y + placed.h < fr.y + fr.h) {
        nextFree.push({
          x: fr.x,
          y: placed.y + placed.h,
          w: fr.w,
          h: fr.y + fr.h - (placed.y + placed.h),
        });
      }
    }

    // Prune degenerate and contained rectangles to keep packing snappy
    freeRects = pruneFreeRects(nextFree);
  }

  const rollLengthCm = placements.length > 0 ? maxUsedY + rollMarginCm : 0;
  const rollAreaCm2 = rollWidthCm * rollLengthCm;
  const utilizationPercent =
    rollAreaCm2 > 0 ? Math.min(100, (totalPieceAreaCm2 / rollAreaCm2) * 100) : 0;
  const wastePercent = Math.max(0, 100 - utilizationPercent);

  return {
    placements,
    rollWidthCm,
    rollLengthCm,
    totalPieceAreaCm2,
    rollAreaCm2,
    utilizationPercent,
    wastePercent,
    overflowCount,
  };
}

function rectsOverlap(a: FreeRect, b: FreeRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function rectContains(outer: FreeRect, inner: FreeRect): boolean {
  return (
    inner.x >= outer.x - 0.001 &&
    inner.y >= outer.y - 0.001 &&
    inner.x + inner.w <= outer.x + outer.w + 0.001 &&
    inner.y + inner.h <= outer.y + outer.h + 0.001
  );
}

function pruneFreeRects(rects: FreeRect[]): FreeRect[] {
  const valid = rects.filter((r) => r.w >= 4 && r.h >= 3);
  const kept: FreeRect[] = [];
  for (let i = 0; i < valid.length; i++) {
    let contained = false;
    for (let j = 0; j < valid.length; j++) {
      if (i === j) continue;
      if (rectContains(valid[j], valid[i])) {
        // Break ties deterministically if identical
        if (
          valid[j].w > valid[i].w + 0.001 ||
          valid[j].h > valid[i].h + 0.001 ||
          j < i
        ) {
          contained = true;
          break;
        }
      }
    }
    if (!contained) kept.push(valid[i]);
  }
  return kept;
}
