import type {
  GradedPiece,
  KitVariant,
  LogoItem,
  OrderProject,
  PanelArtwork,
  RosterPlayer,
  SizeBracketRule,
  SizeSpec,
} from '../types';
import { getBuiltInLogoSvg } from '../data/defaults';
import { pointsToSvgPath } from './patternEngine';

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function getSizeBracketForSize(project: OrderProject, size: SizeSpec): SizeBracketRule {
  if (size.group === 'youth') {
    return project.letteringLayout.brackets.youth;
  }
  const upper = size.label.toUpperCase();
  if (
    upper.includes('2XL') ||
    upper.includes('3XL') ||
    upper.includes('4XL') ||
    upper.includes('5XL') ||
    upper.includes('XXL') ||
    size.chestHalf >= 60.5
  ) {
    return project.letteringLayout.brackets.adultExtended;
  }
  return project.letteringLayout.brackets.adultStandard;
}

export function buildFontFaceStyle(project: OrderProject): string {
  const { customFontName, customFontDataUrl, customFontFormat } = project.typography;
  if (!customFontName || !customFontDataUrl) return '';
  const fmt = customFontFormat || 'truetype';
  return `<style>@font-face { font-family: "${escXml(customFontName)}"; src: url("${customFontDataUrl}") format("${fmt}"); font-weight: 100 900; font-style: normal; }</style>`;
}

function getEffectiveFontFamily(project: OrderProject): string {
  if (project.typography.customFontName && project.typography.customFontDataUrl) {
    return `"${project.typography.customFontName}", ${project.typography.fontFamily}`;
  }
  return project.typography.fontFamily;
}

/** Build SVG background defs + fill elements inside the piece's bleed bounding box (in cm coords) */
function buildPanelBackgroundSvg(
  uid: string,
  panel: PanelArtwork,
  w: number,
  h: number
): { defs: string; body: string } {
  const defs: string[] = [];
  const body: string[] = [];

  if (panel.fillType === 'solid') {
    body.push(`<rect x="-1" y="-1" width="${w + 2}" height="${h + 2}" fill="${escXml(panel.primaryColor)}" />`);
  } else if (panel.fillType === 'gradient') {
    const rad = ((panel.gradientAngle - 90) * Math.PI) / 180;
    const x1 = 50 - Math.cos(rad) * 50;
    const y1 = 50 - Math.sin(rad) * 50;
    const x2 = 50 + Math.cos(rad) * 50;
    const y2 = 50 + Math.sin(rad) * 50;
    defs.push(`
      <linearGradient id="bg-${uid}" x1="${x1.toFixed(1)}%" y1="${y1.toFixed(1)}%" x2="${x2.toFixed(1)}%" y2="${y2.toFixed(1)}%">
        <stop offset="0%" stop-color="${escXml(panel.primaryColor)}" />
        <stop offset="100%" stop-color="${escXml(panel.secondaryColor)}" />
      </linearGradient>
    `);
    body.push(`<rect x="-1" y="-1" width="${w + 2}" height="${h + 2}" fill="url(#bg-${uid})" />`);
    // Subtle shoulder/hem accent bar
    body.push(
      `<rect x="-1" y="${(h * 0.91).toFixed(2)}" width="${w + 2}" height="${Math.max(1.2, h * 0.025).toFixed(2)}" fill="${escXml(panel.accentColor)}" opacity="0.85" />`
    );
  } else if (panel.fillType === 'stripes') {
    const count = Math.max(2, Math.min(16, panel.stripeCount || 5));
    const stripeW = w / count;
    body.push(`<rect x="-1" y="-1" width="${w + 2}" height="${h + 2}" fill="${escXml(panel.primaryColor)}" />`);
    const groupRot = panel.gradientAngle && panel.gradientAngle !== 180 && panel.gradientAngle !== 0
      ? ` transform="rotate(${(panel.gradientAngle - 180).toFixed(1)} ${(w / 2).toFixed(2)} ${(h / 2).toFixed(2)})"`
      : '';
    let stripes = `<g${groupRot}>`;
    for (let i = -2; i < count + 2; i += 2) {
      const sx = i * stripeW;
      stripes += `<rect x="${sx.toFixed(2)}" y="${(-h * 0.4).toFixed(2)}" width="${stripeW.toFixed(2)}" height="${(h * 1.8).toFixed(2)}" fill="${escXml(panel.secondaryColor)}" />`;
      stripes += `<rect x="${(sx + stripeW - 0.35).toFixed(2)}" y="${(-h * 0.4).toFixed(2)}" width="0.35" height="${(h * 1.8).toFixed(2)}" fill="${escXml(panel.accentColor)}" opacity="0.7" />`;
    }
    stripes += '</g>';
    body.push(stripes);
  } else if (panel.fillType === 'hoops') {
    const count = Math.max(2, Math.min(14, panel.stripeCount || 5));
    const bandH = h / count;
    body.push(`<rect x="-1" y="-1" width="${w + 2}" height="${h + 2}" fill="${escXml(panel.primaryColor)}" />`);
    for (let i = 0; i < count; i += 2) {
      const sy = i * bandH;
      body.push(
        `<rect x="-1" y="${sy.toFixed(2)}" width="${w + 2}" height="${(bandH * 0.72).toFixed(2)}" fill="${escXml(panel.secondaryColor)}" />`
      );
      body.push(
        `<rect x="-1" y="${(sy + bandH * 0.72).toFixed(2)}" width="${w + 2}" height="${Math.max(0.4, bandH * 0.08).toFixed(2)}" fill="${escXml(panel.accentColor)}" />`
      );
    }
  } else if (panel.fillType === 'chevron') {
    defs.push(`
      <linearGradient id="bg-${uid}" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${escXml(panel.primaryColor)}" />
        <stop offset="100%" stop-color="${escXml(panel.secondaryColor)}" />
      </linearGradient>
    `);
    body.push(`<rect x="-1" y="-1" width="${w + 2}" height="${h + 2}" fill="url(#bg-${uid})" />`);
    const count = Math.max(2, Math.min(8, panel.stripeCount || 4));
    const cx = w / 2;
    const step = h / (count + 2.2);
    for (let i = 0; i < count; i++) {
      const yTop = h * 0.16 + i * step * 0.85;
      const drop = w * 0.24;
      const thick = step * 0.42;
      const fill = i % 2 === 0 ? panel.secondaryColor : panel.accentColor;
      const op = i % 2 === 0 ? 0.55 : 0.22;
      body.push(
        `<polygon points="-2,${yTop.toFixed(2)} ${cx.toFixed(2)},${(yTop + drop).toFixed(2)} ${(w + 2).toFixed(2)},${yTop.toFixed(2)} ${(w + 2).toFixed(2)},${(yTop + thick).toFixed(2)} ${cx.toFixed(2)},${(yTop + drop + thick).toFixed(2)} -2,${(yTop + thick).toFixed(2)}" fill="${escXml(fill)}" opacity="${op}" />`
      );
    }
    // Crisp accent chest chevron
    const cy = h * 0.28;
    const cd = w * 0.19;
    body.push(
      `<polyline points="-2,${cy.toFixed(2)} ${cx.toFixed(2)},${(cy + cd).toFixed(2)} ${(w + 2).toFixed(2)},${cy.toFixed(2)}" fill="none" stroke="${escXml(panel.accentColor)}" stroke-width="${Math.max(0.7, h * 0.015).toFixed(2)}" opacity="0.92" />`
    );
  } else if (panel.fillType === 'image' && panel.imageDataUrl) {
    body.push(`<rect x="-1" y="-1" width="${w + 2}" height="${h + 2}" fill="${escXml(panel.primaryColor)}" />`);
    const scale = (panel.imageScale || 100) / 100;
    const imgW = w * scale;
    const imgH = h * scale;
    const imgX = (w - imgW) / 2 + (panel.imageOffsetX || 0);
    const imgY = (h - imgH) / 2 + (panel.imageOffsetY || 0);
    body.push(
      `<image href="${panel.imageDataUrl}" x="${imgX.toFixed(2)}" y="${imgY.toFixed(2)}" width="${imgW.toFixed(2)}" height="${imgH.toFixed(2)}" preserveAspectRatio="xMidYMid slice" />`
    );
  } else {
    body.push(`<rect x="-1" y="-1" width="${w + 2}" height="${h + 2}" fill="${escXml(panel.primaryColor)}" />`);
  }

  return { defs: defs.join('\n'), body: body.join('\n') };
}

/** Compute landmark center point (in cm) on a graded piece */
function resolveLogoPosition(
  logo: LogoItem,
  piece: GradedPiece
): { cx: number; cy: number } {
  const lm = piece.landmarks;
  const cxBase = lm.centerX;
  const chestOff = lm.innerWidthCm * 0.21;

  let cx = cxBase;
  let cy = lm.chestLineY;

  switch (logo.anchor) {
    case 'left-chest':
      // Wearer's left chest => viewer's right side on front panel
      cx = cxBase + chestOff;
      cy = lm.chestLineY - 2.0;
      break;
    case 'right-chest':
      cx = cxBase - chestOff;
      cy = lm.chestLineY - 2.0;
      break;
    case 'center-chest':
      cx = cxBase;
      cy = lm.chestLineY + 2.0;
      break;
    case 'below-collar':
      cx = cxBase;
      cy = lm.neckCenterY + 5.0;
      break;
    case 'above-hem':
      cx = cxBase;
      cy = lm.hemY - 7.5;
      break;
    case 'sleeve-center':
      cx = cxBase;
      cy = lm.chestLineY;
      break;
  }

  return {
    cx: cx + logo.offsetXCm * piece.shrinkScaleX,
    cy: cy + logo.offsetYCm * piece.shrinkScaleY,
  };
}

function buildLogoSvg(logo: LogoItem, piece: GradedPiece, isYouth: boolean): string {
  const { cx, cy } = resolveLogoPosition(logo, piece);
  const scaleFactor = isYouth ? logo.youthScale : 1;
  const wCm = logo.widthCm * scaleFactor * piece.shrinkScaleX;

  if (logo.dataUrl) {
    // Aspect approximated as square container with xMidYMid meet so uploaded logos never distort!
    const hCm = wCm;
    return `<image href="${logo.dataUrl}" x="${(cx - wCm / 2).toFixed(2)}" y="${(cy - hCm / 2).toFixed(2)}" width="${wCm.toFixed(2)}" height="${hCm.toFixed(2)}" preserveAspectRatio="xMidYMid meet" opacity="${logo.opacity}" />`;
  }

  if (logo.builtInId) {
    const built = getBuiltInLogoSvg(logo.builtInId);
    const hCm = (wCm / built.aspect) * (piece.shrinkScaleY / piece.shrinkScaleX);
    return `
      <svg x="${(cx - wCm / 2).toFixed(2)}" y="${(cy - hCm / 2).toFixed(2)}" width="${wCm.toFixed(2)}" height="${hCm.toFixed(2)}" viewBox="${built.viewBox}" opacity="${logo.opacity}">
        ${built.content}
      </svg>
    `;
  }
  return '';
}

/** Render layered double-outline + fill athletic text cleanly in SVG (cm units) */
function renderLayeredAthleticText(params: {
  text: string;
  x: number;
  y: number;
  fontSizeCm: number;
  fontFamily: string;
  fontWeight: number;
  italic: boolean;
  letterSpacingEm: number;
  fillColor: string;
  innerStrokeColor: string;
  innerStrokeCm: number;
  outerStrokeColor: string;
  outerStrokeCm: number;
  scaleX?: number;
  archPathId?: string;
}): string {
  const {
    text,
    x,
    y,
    fontSizeCm,
    fontFamily,
    fontWeight,
    italic,
    letterSpacingEm,
    fillColor,
    innerStrokeColor,
    innerStrokeCm,
    outerStrokeColor,
    outerStrokeCm,
    scaleX = 1,
    archPathId,
  } = params;

  const safeText = escXml(text);
  const fontStyle = italic ? 'italic' : 'normal';
  const commonAttrs = `font-family='${escXml(fontFamily)}' font-size="${fontSizeCm.toFixed(3)}" font-weight="${fontWeight}" font-style="${fontStyle}" letter-spacing="${letterSpacingEm}em" text-anchor="middle" dominant-baseline="central"`;
  const transformAttr =
    Math.abs(scaleX - 1) > 0.005
      ? ` transform="translate(${x.toFixed(3)}, ${y.toFixed(3)}) scale(${scaleX.toFixed(4)}, 1) translate(${(-x).toFixed(3)}, ${(-y).toFixed(3)})"`
      : '';

  const innerW = innerStrokeCm * 2;
  const outerW = (innerStrokeCm + outerStrokeCm) * 2;

  const makeTextEl = (extraAttrs: string) => {
    if (archPathId) {
      return `<text ${commonAttrs} ${extraAttrs}><textPath href="#${archPathId}" startOffset="50%" text-anchor="middle">${safeText}</textPath></text>`;
    }
    return `<text x="${x.toFixed(3)}" y="${y.toFixed(3)}" ${commonAttrs} ${extraAttrs}>${safeText}</text>`;
  };

  const layers: string[] = [];
  if (outerStrokeCm > 0.005) {
    layers.push(
      makeTextEl(
        `fill="${escXml(outerStrokeColor)}" stroke="${escXml(outerStrokeColor)}" stroke-width="${outerW.toFixed(3)}" stroke-linejoin="round" stroke-linecap="round"`
      )
    );
  }
  if (innerStrokeCm > 0.005) {
    layers.push(
      makeTextEl(
        `fill="${escXml(innerStrokeColor)}" stroke="${escXml(innerStrokeColor)}" stroke-width="${innerW.toFixed(3)}" stroke-linejoin="round" stroke-linecap="round"`
      )
    );
  }
  layers.push(makeTextEl(`fill="${escXml(fillColor)}"`));

  return `<g${transformAttr}>${layers.join('')}</g>`;
}

/** Estimate natural text width in cm for athletic lettering auto-fit */
function estimateAthleticTextWidthCm(text: string, fontSizeCm: number, letterSpacingEm: number): number {
  if (!text) return 0;
  let units = 0;
  for (const ch of text) {
    if (ch === ' ') units += 0.34;
    else if ('I1!|.,'.includes(ch)) units += 0.36;
    else if ('MW'.includes(ch)) units += 0.84;
    else units += 0.62;
  }
  const spacing = Math.max(0, text.length - 1) * letterSpacingEm;
  return (units + spacing) * fontSizeCm;
}

export interface RenderPieceOptions {
  project: OrderProject;
  piece: GradedPiece;
  player: RosterPlayer;
  kit: KitVariant;
  uid: string;
  /** Override showing technical cut/sew/bleed/grainline overlays */
  includeTechnicalLines?: boolean;
  /** Apply mirror flip from tolerances (default true for print/preview) */
  applyMirror?: boolean;
}

/**
 * Returns the inner SVG markup (defs + group content) for a single GradedPiece in physical cm coordinates
 * where the outer bleed bounding box spans (0, 0) to (piece.widthCm, piece.heightCm).
 */
export function buildPieceInnerSvg(opts: RenderPieceOptions): { defs: string; content: string } {
  const {
    project,
    piece,
    player,
    kit,
    uid,
    includeTechnicalLines = true,
    applyMirror = true,
  } = opts;

  const size = project.sizes.find((s) => s.id === piece.sizeId) ?? project.sizes[0];
  const isYouth = size.group === 'youth';
  const bracket = getSizeBracketForSize(project, size);
  const tol = project.tolerances;
  const typo = project.typography;
  const layout = project.letteringLayout;

  const fillColor = kit.typographyOverride.fillColor || typo.fillColor;
  const innerStrokeColor = kit.typographyOverride.innerStrokeColor || typo.innerStrokeColor;
  const outerStrokeColor = kit.typographyOverride.outerStrokeColor || typo.outerStrokeColor;
  const innerStrokeCm = (typo.innerStrokeMm / 10) * piece.shrinkScaleX;
  const outerStrokeCm = (typo.outerStrokeMm / 10) * piece.shrinkScaleX;
  const fontFamily = getEffectiveFontFamily(project);

  const bleedPath = pointsToSvgPath(piece.bleedLine);
  const cutPath = pointsToSvgPath(piece.cutLine);
  const sewPath = pointsToSvgPath(piece.sewLine);

  const panelArtwork = kit.panels[piece.pieceId];
  const bg = buildPanelBackgroundSvg(uid, panelArtwork, piece.widthCm, piece.heightCm);

  const defsParts: string[] = [
    `<clipPath id="clip-${uid}"><path d="${bleedPath}" /></clipPath>`,
  ];
  if (bg.defs) defsParts.push(bg.defs);

  const graphicLayers: string[] = [bg.body];

  // 1. Logos anchored to this panel
  const panelLogos = kit.logos.filter((l) => l.panel === piece.pieceId);
  for (const logo of panelLogos) {
    graphicLayers.push(buildLogoSvg(logo, piece, isYouth));
  }

  // 2. Custom Player Name & Numbers
  const rawName = (player.name || '').trim();
  const displayName = typo.uppercase ? rawName.toUpperCase() : rawName;
  const displayNum = (player.number || '').trim();
  const lm = piece.landmarks;

  // Back Panel: Name + Back Number
  if (piece.pieceId === 'back') {
    if (layout.showBackName && displayName) {
      let nameFontCm = bracket.playerNameHeightCm * piece.shrinkScaleY * 1.18;
      const maxWidthCm = (layout.maxNameWidthPercent / 100) * lm.innerWidthCm;
      const estWidthCm = estimateAthleticTextWidthCm(displayName, nameFontCm, typo.letterSpacingEm);
      let scaleX = 1;

      if (estWidthCm > maxWidthCm && maxWidthCm > 1) {
        const ratio = maxWidthCm / estWidthCm;
        if (layout.longNameFitMode === 'squeeze') {
          scaleX = Math.max(0.42, ratio);
        } else {
          nameFontCm = Math.max(2.2, nameFontCm * ratio);
        }
      }

      const nameY = lm.neckCenterY + layout.backNameOffsetCm * piece.shrinkScaleY;

      if (layout.archedName && layout.archCurve > 2) {
        // Compute pre-squeeze span so SVG <textPath> never clips characters before scaleX compresses it
        const targetVisualHalf = Math.min(
          lm.innerWidthCm * 0.45,
          Math.max(estWidthCm * scaleX * 0.62, 16)
        );
        const unscaledSpanHalf = Math.max(targetVisualHalf / scaleX, estWidthCm * 0.72 + 4);
        const rise = (layout.archCurve / 100) * 6.5 * piece.shrinkScaleY;
        const archId = `arch-${uid}`;
        // Left-to-right upward quadratic arch centered at lm.centerX
        const pStartX = lm.centerX - unscaledSpanHalf;
        const pEndX = lm.centerX + unscaledSpanHalf;
        const baseArchY = nameY + rise * 0.7;
        const ctrlY = nameY - rise * 1.1;
        defsParts.push(
          `<path id="${archId}" d="M ${pStartX.toFixed(3)} ${baseArchY.toFixed(3)} Q ${lm.centerX.toFixed(3)} ${ctrlY.toFixed(3)} ${pEndX.toFixed(3)} ${baseArchY.toFixed(3)}" />`
        );
        graphicLayers.push(
          renderLayeredAthleticText({
            text: displayName,
            x: lm.centerX,
            y: nameY,
            fontSizeCm: nameFontCm,
            fontFamily,
            fontWeight: typo.fontWeight,
            italic: typo.italic,
            letterSpacingEm: typo.letterSpacingEm,
            fillColor,
            innerStrokeColor,
            innerStrokeCm,
            outerStrokeColor,
            outerStrokeCm,
            scaleX,
            archPathId: archId,
          })
        );
      } else {
        graphicLayers.push(
          renderLayeredAthleticText({
            text: displayName,
            x: lm.centerX,
            y: nameY,
            fontSizeCm: nameFontCm,
            fontFamily,
            fontWeight: typo.fontWeight,
            italic: typo.italic,
            letterSpacingEm: typo.letterSpacingEm,
            fillColor,
            innerStrokeColor,
            innerStrokeCm,
            outerStrokeColor,
            outerStrokeCm,
            scaleX,
          })
        );
      }
    }

    if (layout.showBackNumber && displayNum) {
      // Visual cap height ~ 0.74 of font-size in typical athletic fonts => multiply by 1.32 so visual height matches cm spec
      const numFontCm = bracket.backNumberHeightCm * piece.shrinkScaleY * 1.32;
      const numCenterY =
        lm.neckCenterY +
        (layout.backNumberOffsetCm + bracket.backNumberHeightCm * 0.5) * piece.shrinkScaleY;
      const maxNumW = lm.innerWidthCm * 0.72;
      const estW = estimateAthleticTextWidthCm(displayNum, numFontCm, typo.letterSpacingEm);
      const numScaleX = estW > maxNumW ? Math.max(0.55, maxNumW / estW) : 1;

      graphicLayers.push(
        renderLayeredAthleticText({
          text: displayNum,
          x: lm.centerX,
          y: numCenterY,
          fontSizeCm: numFontCm,
          fontFamily,
          fontWeight: typo.fontWeight,
          italic: typo.italic,
          letterSpacingEm: typo.letterSpacingEm,
          fillColor,
          innerStrokeColor,
          innerStrokeCm: innerStrokeCm * 1.25,
          outerStrokeColor,
          outerStrokeCm: outerStrokeCm * 1.25,
          scaleX: numScaleX,
        })
      );
    }
  }

  // Front Panel: Front Chest Number
  if (piece.pieceId === 'front' && layout.showFrontNumber && displayNum) {
    const numFontCm = bracket.frontNumberHeightCm * piece.shrinkScaleY * 1.32;
    const chestOff = lm.innerWidthCm * 0.21;
    let fx = lm.centerX;
    let fy = lm.chestLineY - 2.0;
    if (layout.frontNumberAnchor === 'right-chest') {
      fx = lm.centerX - chestOff;
    } else if (layout.frontNumberAnchor === 'left-chest') {
      fx = lm.centerX + chestOff;
    } else {
      fy = lm.chestLineY - 2.5;
    }
    fx += layout.frontNumberOffsetXCm * piece.shrinkScaleX;
    fy += layout.frontNumberOffsetYCm * piece.shrinkScaleY;

    graphicLayers.push(
      renderLayeredAthleticText({
        text: displayNum,
        x: fx,
        y: fy,
        fontSizeCm: numFontCm,
        fontFamily,
        fontWeight: typo.fontWeight,
        italic: typo.italic,
        letterSpacingEm: typo.letterSpacingEm,
        fillColor,
        innerStrokeColor,
        innerStrokeCm: innerStrokeCm * 0.85,
        outerStrokeColor,
        outerStrokeCm: outerStrokeCm * 0.85,
      })
    );
  }

  // Sleeves: Sleeve Number
  if ((piece.pieceId === 'sleeveL' || piece.pieceId === 'sleeveR') && layout.showSleeveNumber && displayNum) {
    const numFontCm = bracket.sleeveNumberHeightCm * piece.shrinkScaleY * 1.3;
    const sy = lm.hemY - layout.sleeveNumberFromHemCm * piece.shrinkScaleY;
    graphicLayers.push(
      renderLayeredAthleticText({
        text: displayNum,
        x: lm.centerX,
        y: sy,
        fontSizeCm: numFontCm,
        fontFamily,
        fontWeight: typo.fontWeight,
        italic: typo.italic,
        letterSpacingEm: typo.letterSpacingEm,
        fillColor,
        innerStrokeColor,
        innerStrokeCm: innerStrokeCm * 0.65,
        outerStrokeColor,
        outerStrokeCm: outerStrokeCm * 0.65,
      })
    );
  }

  // 3. Technical CAD Lines (Sew / Cut / Bleed / Grainline)
  const techLayers: string[] = [];
  if (includeTechnicalLines) {
    if (tol.showBleedLine) {
      techLayers.push(
        `<path d="${bleedPath}" fill="none" stroke="#2563EB" stroke-width="0.16" stroke-dasharray="0.8 0.5" opacity="0.85" />`
      );
    }
    if (tol.showCutLine) {
      techLayers.push(
        `<path d="${cutPath}" fill="none" stroke="#DC2626" stroke-width="0.22" stroke-dasharray="1.1 0.55" opacity="0.95" />`
      );
    }
    if (tol.showSewLine) {
      techLayers.push(
        `<path d="${sewPath}" fill="none" stroke="#0F766E" stroke-width="0.18" opacity="0.85" />`
      );
    }
    if (tol.showGrainline && piece.pieceId !== 'collar') {
      const gx = lm.centerX;
      const gTop = lm.hemY - Math.min(12, lm.innerHeightCm * 0.25);
      const gBot = lm.hemY - 3.2;
      if (gBot > gTop + 2) {
        techLayers.push(`
          <g stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="0.14">
            <line x1="${gx.toFixed(2)}" y1="${gTop.toFixed(2)}" x2="${gx.toFixed(2)}" y2="${gBot.toFixed(2)}" />
            <polyline points="${(gx - 0.5).toFixed(2)},${(gTop + 0.9).toFixed(2)} ${gx.toFixed(2)},${gTop.toFixed(2)} ${(gx + 0.5).toFixed(2)},${(gTop + 0.9).toFixed(2)}" fill="none" />
            <polyline points="${(gx - 0.5).toFixed(2)},${(gBot - 0.9).toFixed(2)} ${gx.toFixed(2)},${gBot.toFixed(2)} ${(gx + 0.5).toFixed(2)},${(gBot - 0.9).toFixed(2)}" fill="none" />
          </g>
        `);
      }
    }
  }

  // 4. Piece Identification Tag printed in bottom bleed/seam margin for sewing operators
  const tagLayer: string[] = [];
  if (tol.showPieceTags) {
    const tagText = `#${displayNum || '-'} ${displayName || 'BLANK'} · ${size.label} · ${piece.label.toUpperCase()} · ${kit.name.split('—')[0].trim().toUpperCase()}`;
    const tagFontSize = piece.pieceId === 'collar' ? 0.65 : 0.85;
    const tagY = Math.min(piece.heightCm - 0.45, lm.hemY + Math.max(0.55, tol.seamAllowanceCm * 0.6));
    tagLayer.push(`
      <g opacity="0.92">
        <rect x="${(lm.centerX - Math.min(piece.widthCm * 0.42, 16)).toFixed(2)}" y="${(tagY - tagFontSize * 0.72).toFixed(2)}" width="${Math.min(piece.widthCm * 0.84, 32).toFixed(2)}" height="${(tagFontSize * 1.45).toFixed(2)}" rx="0.25" fill="#0F172A" fill-opacity="0.72" />
        <text x="${lm.centerX.toFixed(2)}" y="${tagY.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-family="ui-monospace, Menlo, monospace" font-size="${tagFontSize}" font-weight="700" fill="#FFFFFF">${escXml(tagText)}</text>
      </g>
    `);
  }

  const mirrorTransform =
    applyMirror && tol.mirrorFlip
      ? ` transform="translate(${piece.widthCm.toFixed(3)}, 0) scale(-1, 1)"`
      : '';

  const content = `
    <g${mirrorTransform}>
      <g clip-path="url(#clip-${uid})">
        ${graphicLayers.join('\n')}
        ${tagLayer.join('\n')}
      </g>
      ${techLayers.join('\n')}
    </g>
  `;

  return {
    defs: defsParts.join('\n'),
    content,
  };
}

/**
 * Build a complete standalone 1:1 physical-scale SVG document for a single player's 5 pieces.
 * Uses true millimeter dimensions (1 cm = 10 mm) so CorelDRAW / Illustrator / RIPs open at exact 1:1 scale!
 */
export function buildSinglePlayerSheetSvg(
  project: OrderProject,
  player: RosterPlayer,
  pieces: GradedPiece[]
): { svg: string; widthCm: number; heightCm: number } {
  const kit = project.kits.find((k) => k.id === player.kitVariantId) ?? project.kits[0];
  const gap = 3.0;
  const pad = 3.0;

  const front = pieces.find((p) => p.pieceId === 'front');
  const back = pieces.find((p) => p.pieceId === 'back');
  const sleeveL = pieces.find((p) => p.pieceId === 'sleeveL');
  const sleeveR = pieces.find((p) => p.pieceId === 'sleeveR');
  const collar = pieces.find((p) => p.pieceId === 'collar');

  const layoutItems: Array<{ piece: GradedPiece; x: number; y: number }> = [];

  // Row 1: Front + Back side-by-side
  let row1W = pad;
  let row1H = 0;
  if (front) {
    layoutItems.push({ piece: front, x: row1W, y: pad + 4.5 });
    row1W += front.widthCm + gap;
    row1H = Math.max(row1H, front.heightCm);
  }
  if (back) {
    layoutItems.push({ piece: back, x: row1W, y: pad + 4.5 });
    row1W += back.widthCm + gap;
    row1H = Math.max(row1H, back.heightCm);
  }

  // Row 2: Left Sleeve + Right Sleeve + Collar
  const row2Y = pad + 4.5 + row1H + gap;
  let row2W = pad;
  let row2H = 0;
  for (const p of [sleeveL, sleeveR, collar]) {
    if (!p) continue;
    layoutItems.push({ piece: p, x: row2W, y: row2Y });
    row2W += p.widthCm + gap;
    row2H = Math.max(row2H, p.heightCm);
  }

  const totalW = Math.max(row1W, row2W) - gap + pad;
  const totalH = row2Y + row2H + pad;

  const defsList: string[] = [];
  const fontFace = buildFontFaceStyle(project);
  if (fontFace) defsList.push(fontFace);

  const piecesSvg: string[] = [];
  layoutItems.forEach((item, idx) => {
    const built = buildPieceInnerSvg({
      project,
      piece: item.piece,
      player,
      kit,
      uid: `sp-${idx}-${item.piece.pieceId}`,
      includeTechnicalLines: true,
      applyMirror: true,
    });
    defsList.push(built.defs);
    piecesSvg.push(
      `<g transform="translate(${item.x.toFixed(3)}, ${item.y.toFixed(3)})">${built.content}</g>`
    );
  });

  const headerText = `${project.teamName} | ${project.orderNumber} | #${player.number} ${player.name} | Size ${player.sizeId} | ${kit.name} | Shrink X:${project.tolerances.shrinkXPercent}% Y:${project.tolerances.shrinkYPercent}% | ${project.tolerances.mirrorFlip ? 'MIRRORED' : 'NORMAL'}`;

  const widthMm = (totalW * 10).toFixed(2);
  const heightMm = (totalH * 10).toFixed(2);

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${totalW.toFixed(3)} ${totalH.toFixed(3)}">
  <defs>
    ${defsList.join('\n')}
  </defs>
  <rect x="0" y="0" width="${totalW.toFixed(3)}" height="${totalH.toFixed(3)}" fill="#FFFFFF" />
  <text x="${pad.toFixed(2)}" y="${(pad + 2.0).toFixed(2)}" font-family="ui-monospace, Menlo, sans-serif" font-size="1.65" font-weight="700" fill="#1E293B">${escXml(headerText)}</text>
  ${piecesSvg.join('\n')}
</svg>`;

  return { svg, widthCm: totalW, heightCm: totalH };
}
