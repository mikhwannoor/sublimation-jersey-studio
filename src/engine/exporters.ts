import { buildMultiPagePdfBlob, type PdfJpegPage } from './miniPdf';
import type {
  NestingResult,
  OrderProject,
  PieceId,
  RosterPlayer,
  UnitSystem,
} from '../types';
import { PIECE_ORDER } from '../data/defaults';
import { buildGradedPiece, cmToDisplay } from './patternEngine';
import {
  buildFontFaceStyle,
  buildPieceInnerSvg,
  buildSinglePlayerSheetSvg,
} from './panelSvgBuilder';

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function sanitizeFileSlug(text: string): string {
  return (text || 'jersey')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

/**
 * Build a complete 1:1 physical-scale Vector SVG of the nested sublimation paper roll.
 */
export function buildNestedRollSvg(
  project: OrderProject,
  nesting: NestingResult,
  includeHeaderBanner = true
): { svg: string; widthCm: number; heightCm: number } {
  const headerH = includeHeaderBanner ? 5.5 : 0;
  const totalW = nesting.rollWidthCm;
  const totalH = Math.max(20, nesting.rollLengthCm + headerH);

  const defsList: string[] = [];
  const fontFace = buildFontFaceStyle(project);
  if (fontFace) defsList.push(fontFace);

  const itemsSvg: string[] = [];
  const playerMap = new Map(project.roster.map((p) => [p.id, p]));
  const kitMap = new Map(project.kits.map((k) => [k.id, k]));

  nesting.placements.forEach((pl, idx) => {
    const player = playerMap.get(pl.playerId) ?? project.roster[0];
    const kit = kitMap.get(pl.kitVariantId) ?? project.kits[0];
    if (!player || !kit) return;

    const built = buildPieceInnerSvg({
      project,
      piece: pl.piece,
      player,
      kit,
      uid: `rn-${idx}-${pl.pieceId}`,
      includeTechnicalLines: true,
      applyMirror: true,
    });
    defsList.push(built.defs);

    const yPos = pl.yCm + headerH;
    const transform = pl.rotated180
      ? `translate(${(pl.xCm + pl.widthCm).toFixed(3)}, ${(yPos + pl.heightCm).toFixed(3)}) rotate(180)`
      : `translate(${pl.xCm.toFixed(3)}, ${yPos.toFixed(3)})`;

    itemsSvg.push(`<g transform="${transform}">${built.content}</g>`);
  });

  // Registration ruler ticks every 25 cm down both roll edges
  const ticks: string[] = [];
  for (let y = headerH; y <= totalH; y += 25) {
    const labelCm = Math.round(y - headerH);
    ticks.push(
      `<line x1="0" y1="${y.toFixed(1)}" x2="1.2" y2="${y.toFixed(1)}" stroke="#64748B" stroke-width="0.15" />`
    );
    ticks.push(
      `<line x1="${(totalW - 1.2).toFixed(1)}" y1="${y.toFixed(1)}" x2="${totalW.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#64748B" stroke-width="0.15" />`
    );
    if (labelCm > 0) {
      ticks.push(
        `<text x="1.5" y="${(y + 0.5).toFixed(1)}" font-family="ui-monospace, Menlo, monospace" font-size="1.1" fill="#64748B">${labelCm}cm</text>`
      );
    }
  }

  const headerBanner = includeHeaderBanner
    ? `
    <rect x="0" y="0" width="${totalW.toFixed(2)}" height="${headerH}" fill="#F8FAFC" />
    <line x1="0" y1="${headerH}" x2="${totalW.toFixed(2)}" y2="${headerH}" stroke="#CBD5E1" stroke-width="0.2" />
    <text x="${project.nesting.rollMarginCm.toFixed(2)}" y="2.6" font-family="ui-monospace, Menlo, sans-serif" font-size="1.55" font-weight="700" fill="#0F172A">
      ${escXml(project.orderNumber)} · ${escXml(project.teamName)} · ROLL ${totalW.toFixed(1)}cm × ${(nesting.rollLengthCm / 100).toFixed(2)}m (${nesting.placements.length} pcs · ${nesting.utilizationPercent.toFixed(1)}% util)
    </text>
    <text x="${project.nesting.rollMarginCm.toFixed(2)}" y="4.5" font-family="ui-monospace, Menlo, sans-serif" font-size="1.15" fill="#475569">
      Seam ${project.tolerances.seamAllowanceCm}cm · Bleed ${project.tolerances.bleedCm}cm · Shrink X:${project.tolerances.shrinkXPercent}% Y:${project.tolerances.shrinkYPercent}% · ${project.tolerances.mirrorFlip ? 'MIRRORED FOR TRANSFER' : 'NORMAL ORIENTATION'} · Fabric: ${escXml(project.fabricSpec)}
    </text>
  `
    : '';

  const widthMm = (totalW * 10).toFixed(2);
  const heightMm = (totalH * 10).toFixed(2);

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${totalW.toFixed(3)} ${totalH.toFixed(3)}">
  <defs>
    ${defsList.join('\n')}
  </defs>
  <rect x="0" y="0" width="${totalW.toFixed(3)}" height="${totalH.toFixed(3)}" fill="#FFFFFF" />
  ${headerBanner}
  ${ticks.join('\n')}
  ${itemsSvg.join('\n')}
</svg>`;

  return { svg, widthCm: totalW, heightCm: totalH };
}

export function downloadNestedRollSvg(project: OrderProject, nesting: NestingResult): void {
  const { svg } = buildNestedRollSvg(project, nesting, true);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const slug = sanitizeFileSlug(`${project.orderNumber}-${project.teamName}`);
  triggerDownload(blob, `${slug}-roll-${Math.round(nesting.rollWidthCm)}cm.svg`);
}

export function downloadSinglePlayerSvg(project: OrderProject, player: RosterPlayer): void {
  const pieces = PIECE_ORDER.map((pid: PieceId) =>
    buildGradedPiece(project, pid, player.sizeId, player.neckOverride)
  );
  const { svg } = buildSinglePlayerSheetSvg(project, player, pieces);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const slug = sanitizeFileSlug(
    `${project.orderNumber}-${player.number}-${player.name}-${player.sizeId}`
  );
  triggerDownload(blob, `${slug}-1to1.svg`);
}

/** Rasterize an SVG string to an HTMLCanvasElement at the requested physical DPI (clamped safely for browser memory) */
async function rasterizeSvgToCanvas(
  svgString: string,
  widthCm: number,
  heightCm: number,
  dpi: number
): Promise<{ canvas: HTMLCanvasElement; actualDpi: number }> {
  const pxPerCm = dpi / 2.54;
  let targetW = Math.round(widthCm * pxPerCm);
  let targetH = Math.round(heightCm * pxPerCm);

  // Browser canvas safe ceiling (~10000px side, ~64M total pixels)
  const MAX_SIDE = 10000;
  const MAX_PIXELS = 56_000_000;
  let scale = 1;
  if (targetW > MAX_SIDE) scale = Math.min(scale, MAX_SIDE / targetW);
  if (targetH > MAX_SIDE) scale = Math.min(scale, MAX_SIDE / targetH);
  if (targetW * targetH * scale * scale > MAX_PIXELS) {
    scale = Math.min(scale, Math.sqrt(MAX_PIXELS / (targetW * targetH)));
  }

  targetW = Math.max(100, Math.round(targetW * scale));
  targetH = Math.max(100, Math.round(targetH * scale));
  const actualDpi = Math.round(dpi * scale);

  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to render SVG to canvas image.'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return { canvas, actualDpi };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportSinglePlayerPng(
  project: OrderProject,
  player: RosterPlayer,
  dpi = 150
): Promise<{ actualDpi: number }> {
  const pieces = PIECE_ORDER.map((pid) =>
    buildGradedPiece(project, pid, player.sizeId, player.neckOverride)
  );
  const { svg, widthCm, heightCm } = buildSinglePlayerSheetSvg(project, player, pieces);
  const { canvas, actualDpi } = await rasterizeSvgToCanvas(svg, widthCm, heightCm, dpi);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png')
  );
  const slug = sanitizeFileSlug(`${project.orderNumber}-${player.number}-${player.name}-${player.sizeId}`);
  triggerDownload(blob, `${slug}-${actualDpi}dpi.png`);
  return { actualDpi };
}

export async function exportNestedRollPng(
  project: OrderProject,
  nesting: NestingResult,
  dpi = 150
): Promise<{ actualDpi: number }> {
  const { svg, widthCm, heightCm } = buildNestedRollSvg(project, nesting, true);
  const { canvas, actualDpi } = await rasterizeSvgToCanvas(svg, widthCm, heightCm, dpi);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png')
  );
  const slug = sanitizeFileSlug(`${project.orderNumber}-${project.teamName}`);
  triggerDownload(blob, `${slug}-roll-${actualDpi}dpi.png`);
  return { actualDpi };
}

/** Export a 1:1 physical-scale multi-page PDF with one page per player */
export async function exportPerPlayerPdf(project: OrderProject, dpi = 120): Promise<void> {
  if (project.roster.length === 0) return;

  const pages: PdfJpegPage[] = [];
  for (let i = 0; i < project.roster.length; i++) {
    const player = project.roster[i];
    const pieces = PIECE_ORDER.map((pid) =>
      buildGradedPiece(project, pid, player.sizeId, player.neckOverride)
    );
    const { svg, widthCm, heightCm } = buildSinglePlayerSheetSvg(project, player, pieces);
    const { canvas } = await rasterizeSvgToCanvas(svg, widthCm, heightCm, dpi);
    pages.push({
      jpegDataUrl: canvas.toDataURL('image/jpeg', 0.94),
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      widthMm: widthCm * 10,
      heightMm: heightCm * 10,
    });
  }

  const blob = buildMultiPagePdfBlob(pages);
  const slug = sanitizeFileSlug(`${project.orderNumber}-${project.teamName}`);
  triggerDownload(blob, `${slug}-per-player-1to1.pdf`);
}

/** Export a 1:1 physical-scale Nested Roll Sheet PDF */
export async function exportNestedRollPdf(
  project: OrderProject,
  nesting: NestingResult,
  dpi = 120
): Promise<{ actualDpi: number }> {
  const { svg, widthCm, heightCm } = buildNestedRollSvg(project, nesting, true);
  const { canvas, actualDpi } = await rasterizeSvgToCanvas(svg, widthCm, heightCm, dpi);
  const blob = buildMultiPagePdfBlob([
    {
      jpegDataUrl: canvas.toDataURL('image/jpeg', 0.93),
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      widthMm: widthCm * 10,
      heightMm: heightCm * 10,
    },
  ]);

  const slug = sanitizeFileSlug(`${project.orderNumber}-${project.teamName}`);
  triggerDownload(blob, `${slug}-roll-marker-1to1.pdf`);
  return { actualDpi };
}

/** Build & download / print a clean Production Cut-Sheet & Order Ticket */
export function buildProductionCutSheetHtml(
  project: OrderProject,
  nesting: NestingResult,
  unit: UnitSystem
): string {
  const kitMap = new Map(project.kits.map((k) => [k.id, k]));
  const totalJerseys = project.roster.reduce((sum, p) => sum + Math.max(1, p.qty || 1), 0);

  // Tally by size and kit
  const sizeCounts = new Map<string, number>();
  const kitCounts = new Map<string, number>();
  for (const p of project.roster) {
    const q = Math.max(1, p.qty || 1);
    sizeCounts.set(p.sizeId, (sizeCounts.get(p.sizeId) || 0) + q);
    kitCounts.set(p.kitVariantId, (kitCounts.get(p.kitVariantId) || 0) + q);
  }

  const activeSizes = project.sizes.filter((s) => (sizeCounts.get(s.id) || 0) > 0);
  const sizeMatrixRows = activeSizes
    .map(
      (s) => `
      <tr>
        <td><strong>${escXml(s.label)}</strong> (${s.group})</td>
        <td>${cmToDisplay(s.chestHalf, unit)} ${unit}</td>
        <td>${cmToDisplay(s.bodyLength, unit)} ${unit}</td>
        <td>${cmToDisplay(s.sleeveLength, unit)} ${unit}</td>
        <td style="text-align:right;font-weight:700">${sizeCounts.get(s.id) || 0}</td>
      </tr>`
    )
    .join('');

  const rosterRows = project.roster
    .map((p, i) => {
      const kit = kitMap.get(p.kitVariantId);
      return `
      <tr>
        <td>${i + 1}</td>
        <td style="font-weight:700;font-size:15px">#${escXml(p.number)}</td>
        <td style="font-weight:600">${escXml(p.name || '—')}</td>
        <td><strong>${escXml(p.sizeId)}</strong></td>
        <td>${escXml(kit?.name || p.kitVariantId)}</td>
        <td style="text-align:center">${p.qty || 1}</td>
        <td>${escXml(p.neckOverride || project.neckStyle)}</td>
        <td>${escXml(p.notes || '')}</td>
        <td style="font-family:monospace;white-space:nowrap">☐ Print ☐ Press ☐ Sew ☐ QC</td>
      </tr>`;
    })
    .join('');

  const rollMeters = (nesting.rollLengthCm / 100).toFixed(2);
  const rollYards = (nesting.rollLengthCm / 91.44).toFixed(2);

  const linkedCatalogSummary = project.kits
    .filter((k) => k.catalogDesign)
    .map((k) => {
      const ref = k.catalogDesign!;
      const aiTag = ref.aiUrl
        ? ` · Master .AI: <a href="${escXml(ref.aiUrl)}" target="_blank">${escXml(ref.aiUrl)}</a>`
        : '';
      return `<li><strong>${escXml(ref.sku)}</strong> (${escXml(ref.packTitle)} · ${escXml(ref.cut)}) — Kit: ${escXml(k.name)}${aiTag}</li>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Production Cut Sheet — ${escXml(project.orderNumber)} ${escXml(project.teamName)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0F172A; margin: 28px; line-height: 1.45; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0F172A; padding-bottom: 14px; margin-bottom: 20px; }
  h1 { margin: 0 0 4px; font-size: 22px; }
  .sub { color: #475569; font-size: 13px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
  .card { border: 1px solid #CBD5E1; border-radius: 6px; padding: 10px 12px; background: #F8FAFC; }
  .card .k { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748B; }
  .card .v { font-size: 16px; font-weight: 700; margin-top: 2px; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: #334155; margin: 20px 0 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-bottom: 18px; }
  th, td { border: 1px solid #CBD5E1; padding: 6px 8px; text-align: left; }
  th { background: #F1F5F9; font-weight: 700; font-size: 11.5px; text-transform: uppercase; }
  .notes { background: #FFFBEB; border: 1px solid #FDE68A; padding: 10px 12px; border-radius: 6px; font-size: 13px; margin-bottom: 12px; }
  .catalog-box { background: #EFF6FF; border: 1px solid #BFDBFE; padding: 10px 14px; border-radius: 6px; font-size: 12.5px; margin-bottom: 12px; }
  .catalog-box ul { margin: 4px 0 0 18px; padding: 0; }
  @media print { body { margin: 12px; } .no-print { display: none; } }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escXml(project.teamName)} — Sublimation Production Ticket</h1>
      <div class="sub">Order <strong>${escXml(project.orderNumber)}</strong> · Client: ${escXml(project.clientName)} · Due: ${escXml(project.dueDate || 'TBD')}</div>
      <div class="sub">Pattern: ${project.sleeveStyle.toUpperCase()} / ${project.neckStyle.toUpperCase()} · Fabric: ${escXml(project.fabricSpec)}</div>
    </div>
    <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#1D4ED8;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer">Print Ticket</button>
  </div>

  <div class="grid">
    <div class="card"><div class="k">Total Jerseys</div><div class="v">${totalJerseys} pcs (${nesting.placements.length} panels)</div></div>
    <div class="card"><div class="k">Roll Estimate (${cmToDisplay(nesting.rollWidthCm, unit)} ${unit})</div><div class="v">${rollMeters} m (${rollYards} yd)</div></div>
    <div class="card"><div class="k">Paper Utilization</div><div class="v">${nesting.utilizationPercent.toFixed(1)}% (${nesting.wastePercent.toFixed(1)}% waste)</div></div>
    <div class="card"><div class="k">Press Tolerances</div><div class="v">X:${project.tolerances.shrinkXPercent}% Y:${project.tolerances.shrinkYPercent}% · ${project.tolerances.mirrorFlip ? 'Mirror ON' : 'Normal'}</div></div>
  </div>

  ${linkedCatalogSummary ? `<div class="catalog-box"><strong>Linked Catalog Designs:</strong><ul>${linkedCatalogSummary}</ul></div>` : ''}
  ${project.notes ? `<div class="notes"><strong>Production Notes:</strong> ${escXml(project.notes)}</div>` : ''}

  <h2>1. Size Breakdown & Finished Spec</h2>
  <table>
    <thead><tr><th>Size</th><th>1/2 Chest</th><th>Body Length</th><th>Sleeve Length</th><th style="text-align:right">Qty</th></tr></thead>
    <tbody>${sizeMatrixRows}</tbody>
  </table>

  <h2>2. Player Roster & Shop Floor QC Checklist</h2>
  <table>
    <thead><tr><th>#</th><th>No.</th><th>Player Name</th><th>Size</th><th>Kit Variant</th><th>Qty</th><th>Neck</th><th>Notes</th><th>Production Sign-off</th></tr></thead>
    <tbody>${rosterRows}</tbody>
  </table>
</body>
</html>`;
}

export function downloadProductionCutSheet(
  project: OrderProject,
  nesting: NestingResult,
  unit: UnitSystem
): void {
  const html = buildProductionCutSheetHtml(project, nesting, unit);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const slug = sanitizeFileSlug(`${project.orderNumber}-${project.teamName}`);
  triggerDownload(blob, `${slug}-production-cut-sheet.html`);
}

export function exportRosterCsv(project: OrderProject): void {
  const kitMap = new Map(project.kits.map((k) => [k.id, k.name]));
  const header = 'Number,Name,Size,Kit,Qty,NeckOverride,Notes';
  const rows = project.roster.map((p) => {
    const cells = [
      p.number,
      p.name,
      p.sizeId,
      kitMap.get(p.kitVariantId) || p.kitVariantId,
      String(p.qty || 1),
      p.neckOverride || '',
      p.notes || '',
    ];
    return cells.map((c) => `"${c.replace(/"/g, '""')}"`).join(',');
  });
  const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
  const slug = sanitizeFileSlug(`${project.orderNumber}-${project.teamName}`);
  triggerDownload(blob, `${slug}-roster.csv`);
}

/** Parse pasted CSV or TSV text into RosterPlayer rows */
export function parseRosterText(
  rawText: string,
  project: OrderProject
): RosterPlayer[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const defaultKitId = project.kits[0]?.id ?? 'kit-home';
  const validSizes = new Map(project.sizes.map((s) => [s.id.toUpperCase(), s.id]));

  const results: RosterPlayer[] = [];
  lines.forEach((line, idx) => {
    const delimiter = line.includes('\t') ? '\t' : ',';
    const cols = line
      .split(delimiter)
      .map((c) => c.trim().replace(/^"|"$/g, ''));

    // Skip obvious header row
    if (
      idx === 0 &&
      cols.some((c) => /^(number|no\.?|#|name|player|size)$/i.test(c))
    ) {
      return;
    }

    const num = cols[0] ?? '';
    const name = cols[1] ?? '';
    const rawSize = (cols[2] ?? 'M').toUpperCase();
    const sizeId = validSizes.get(rawSize) ?? project.baseSizeId ?? 'M';

    let kitVariantId = defaultKitId;
    if (cols[3]) {
      const q = cols[3].toLowerCase();
      const matched = project.kits.find(
        (k) => k.id.toLowerCase() === q || k.name.toLowerCase().includes(q)
      );
      if (matched) kitVariantId = matched.id;
    }

    const qty = Math.max(1, Number.parseInt(cols[4] || '1', 10) || 1);
    const notes = cols[5] || '';

    results.push({
      id: `p-imp-${Date.now()}-${idx}`,
      number: num,
      name,
      sizeId,
      kitVariantId,
      qty,
      notes,
    });
  });

  return results;
}

export function exportProjectJson(project: OrderProject): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const slug = sanitizeFileSlug(`${project.orderNumber}-${project.teamName}`);
  triggerDownload(blob, `${slug}-subligrade-project.json`);
}
