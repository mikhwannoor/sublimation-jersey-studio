import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PieceId } from '../types';

// Configure pdfjs worker safely for both standard Vite builds and single-file data-URI bundles
let workerConfigured = false;
function ensurePdfWorker(): void {
  if (workerConfigured) return;
  workerConfigured = true;
  if (pdfWorkerUrl.startsWith('data:')) {
    const commaIdx = pdfWorkerUrl.indexOf(',');
    const meta = pdfWorkerUrl.slice(0, commaIdx);
    const body = pdfWorkerUrl.slice(commaIdx + 1);
    const isBase64 = meta.includes(';base64');
    const decoded = isBase64 ? atob(body) : decodeURIComponent(body);
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
    const blob = new Blob([bytes], { type: 'text/javascript' });
    pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
  } else {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  }
}

export interface AiOcgLayer {
  id: string;
  name: string;
  visibleByDefault: boolean;
  autoHideRecommended: boolean;
}

export interface AiClipRegion {
  id: string;
  index: number;
  kind: 'panel' | 'overlay';
  label: string;
  /** Start/end character offsets in the decoded content stream */
  startOffset: number;
  endOffset: number;
  /** Normalized top-left artboard coordinates [0..1] */
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  /** Suggested PieceId assignment (if panel) */
  suggestedPiece: PieceId | null;
  byteSize: number;
}

export interface AiInspectionResult {
  fileName: string;
  fileSizeBytes: number;
  isPdfCompatible: boolean;
  warningMessage?: string;
  pageWidthPt: number;
  pageHeightPt: number;
  contentObjId: number | null;
  rawPdfBytes: Uint8Array;
  decodedStream: string;
  ocgLayers: AiOcgLayer[];
  clipRegions: AiClipRegion[];
  textSamples: string[];
  textBlockCount: number;
}

export interface AiCleanOptions {
  hiddenOcgIds: string[];
  hiddenClipIds: string[];
  removeTextBlocks: boolean;
}

export interface ManualCleanPatch {
  id: string;
  /** Normalized artboard coords [0..1] */
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  /** 'auto' samples surrounding border color on canvas; or hex color */
  fillColor: string;
}

export interface PanelCropAssignment {
  pieceId: PieceId;
  enabled: boolean;
  /** Normalized artboard coords [0..1] */
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  sourceLabel: string;
}

const AUTO_HIDE_LAYER_REGEX =
  /logo|sponsor|name|nama|number|nombor|no\.|cut|die|guide|mockup|mock|text|brand|badge|watermark|sample|collar\s*tag|size/i;

function bytesToLatin1(bytes: Uint8Array): string {
  // Chunked conversion avoids call-stack limits on large PDFs
  const CHUNK = 32768;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    parts.push(String.fromCharCode(...slice));
  }
  return parts.join('');
}

function latin1ToBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

async function inflatePdfStream(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    return compressed;
  }
  const ds = new DecompressionStream('deflate');
  const writer = ds.writable.getWriter();
  writer.write(compressed as unknown as BufferSource);
  writer.close();
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/** Extract top-level PDF objects map (objNum -> raw body text + byte range) */
function findPrimaryPageContentObject(pdfText: string): {
  contentObjId: number | null;
  mediaBox: [number, number, number, number];
} {
  let mediaBox: [number, number, number, number] = [0, 0, 1190.55, 841.89];
  let contentObjId: number | null = null;

  // Match page dictionary object (/Type /Page but not /Type /Pages)
  const objRegex = /(\d+)\s+0\s+obj[\r\n]+([\s\S]*?)[\r\n]+endobj/g;
  let match: RegExpExecArray | null;
  while ((match = objRegex.exec(pdfText)) !== null) {
    const body = match[2];
    if (/\/Type\s*\/Page\b(?!s)/.test(body)) {
      const mbMatch = body.match(
        /\/MediaBox\s*\[\s*([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s*\]/
      );
      if (mbMatch) {
        mediaBox = [
          Number.parseFloat(mbMatch[1]),
          Number.parseFloat(mbMatch[2]),
          Number.parseFloat(mbMatch[3]),
          Number.parseFloat(mbMatch[4]),
        ];
      }
      const cSingle = body.match(/\/Contents\s+(\d+)\s+0\s+R/);
      if (cSingle) {
        contentObjId = Number.parseInt(cSingle[1], 10);
      } else {
        const cArr = body.match(/\/Contents\s*\[\s*(\d+)\s+0\s+R/);
        if (cArr) contentObjId = Number.parseInt(cArr[1], 10);
      }
      break;
    }
  }
  return { contentObjId, mediaBox };
}

async function extractObjectStreamText(
  rawBytes: Uint8Array,
  pdfText: string,
  objId: number
): Promise<string> {
  const re = new RegExp(`(?:^|[\\r\\n])${objId}\\s+0\\s+obj[\\r\\n]+`);
  const startMatch = re.exec(pdfText);
  if (!startMatch) return '';

  const bodyStart = startMatch.index + startMatch[0].length;
  const endObjIdx = pdfText.indexOf('endobj', bodyStart);
  if (endObjIdx === -1) return '';

  const objSlice = pdfText.slice(bodyStart, endObjIdx);
  const streamWordIdx = objSlice.indexOf('stream');
  const endStreamIdx = objSlice.lastIndexOf('endstream');
  if (streamWordIdx === -1 || endStreamIdx === -1) return '';

  const dictPart = objSlice.slice(0, streamWordIdx);
  let dataStart = bodyStart + streamWordIdx + 'stream'.length;
  if (rawBytes[dataStart] === 0x0d && rawBytes[dataStart + 1] === 0x0a) {
    dataStart += 2;
  } else if (rawBytes[dataStart] === 0x0a || rawBytes[dataStart] === 0x0d) {
    dataStart += 1;
  }

  let dataEnd = bodyStart + endStreamIdx;
  while (
    dataEnd > dataStart &&
    (rawBytes[dataEnd - 1] === 0x0a || rawBytes[dataEnd - 1] === 0x0d)
  ) {
    dataEnd -= 1;
  }

  const streamBytes = rawBytes.subarray(dataStart, dataEnd);
  if (/\/FlateDecode\b/.test(dictPart)) {
    try {
      const inflated = await inflatePdfStream(streamBytes);
      return bytesToLatin1(inflated);
    } catch {
      return bytesToLatin1(streamBytes);
    }
  }
  return bytesToLatin1(streamBytes);
}

/** Parse depth-1 `q ... W n ... Q` clip masks from a decoded PDF content stream */
function parseClipRegions(
  decodedStream: string,
  mediaBox: [number, number, number, number]
): AiClipRegion[] {
  const [mbX0, mbY0, mbX1, mbY1] = mediaBox;
  const pageW = Math.max(1, mbX1 - mbX0);
  const pageH = Math.max(1, mbY1 - mbY0);

  const tokenRegex = /\bq\b|\bQ\b|\bW\*?\s+n\b/g;
  const stack: Array<{
    depth: number;
    start: number;
    isClip: boolean;
    clipPathEnd: number;
  }> = [];
  const rawClips: Array<{
    start: number;
    end: number;
    clipPathEnd: number;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(decodedStream)) !== null) {
    const tok = m[0];
    if (tok === 'q') {
      stack.push({
        depth: stack.length + 1,
        start: m.index,
        isClip: false,
        clipPathEnd: -1,
      });
    } else if (tok === 'Q') {
      const frame = stack.pop();
      if (frame && frame.depth === 1 && frame.isClip) {
        rawClips.push({
          start: frame.start,
          end: m.index + tok.length,
          clipPathEnd: frame.clipPathEnd,
        });
      }
    } else if (tok.startsWith('W')) {
      const top = stack[stack.length - 1];
      if (top && top.depth === 1 && !top.isClip) {
        top.isClip = true;
        top.clipPathEnd = m.index;
      }
    }
  }

  const regions: AiClipRegion[] = [];
  rawClips.forEach((rc, idx) => {
    const header = decodedStream.slice(rc.start, rc.clipPathEnd);
    const xs: number[] = [];
    const ys: number[] = [];

    // Check rectangle `x y w h re`
    const reMatches = header.matchAll(
      /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+re\b/g
    );
    for (const rm of reMatches) {
      const rx = Number.parseFloat(rm[1]);
      const ry = Number.parseFloat(rm[2]);
      const rw = Number.parseFloat(rm[3]);
      const rh = Number.parseFloat(rm[4]);
      xs.push(rx, rx + rw);
      ys.push(ry, ry + rh);
    }

    // Check path operators `m`, `l`, `c`, `v`, `y`
    const ptMatches = header.matchAll(
      /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+[mlcvy]\b/g
    );
    for (const pm of ptMatches) {
      xs.push(Number.parseFloat(pm[1]));
      ys.push(Number.parseFloat(pm[2]));
    }

    if (xs.length === 0 || ys.length === 0) return;

    const minX = Math.max(mbX0, Math.min(...xs));
    const maxX = Math.min(mbX1, Math.max(...xs));
    const minY = Math.max(mbY0, Math.min(...ys));
    const maxY = Math.min(mbY1, Math.max(...ys));

    const nx = Math.max(0, Math.min(1, (minX - mbX0) / pageW));
    const nw = Math.max(0.01, Math.min(1 - nx, (maxX - minX) / pageW));
    // PDF Y=0 is bottom; top-left screen normalized Y flips vertically
    const ny = Math.max(0, Math.min(1, (mbY1 - maxY) / pageH));
    const nh = Math.max(0.01, Math.min(1 - ny, (maxY - minY) / pageH));

    const areaFrac = nw * nh;
    const isFullPageOverlay = areaFrac >= 0.85;

    regions.push({
      id: `clip-${idx + 1}`,
      index: idx + 1,
      kind: isFullPageOverlay ? 'overlay' : 'panel',
      label: isFullPageOverlay
        ? `Overlay #${idx + 1} (Cutlines / Logos / Sponsors)`
        : `Vector Panel #${idx + 1}`,
      startOffset: rc.start,
      endOffset: rc.end,
      nx,
      ny,
      nw,
      nh,
      suggestedPiece: null,
      byteSize: rc.end - rc.start,
    });
  });

  // Auto-classify detected garment panels by aspect ratio & spatial layout
  const panels = regions.filter((r) => r.kind === 'panel');
  const bodyPanels = panels
    .filter((r) => {
      const wPt = r.nw * pageW;
      const hPt = r.nh * pageH;
      const aspect = wPt / Math.max(1, hPt);
      return aspect < 0.96 && r.nw * r.nh >= 0.06;
    })
    .sort((a, b) => a.nx - b.nx);

  if (bodyPanels[0]) {
    bodyPanels[0].suggestedPiece = 'front';
    bodyPanels[0].label = `Panel #${bodyPanels[0].index} (Auto: Front Body)`;
  }
  if (bodyPanels[1]) {
    bodyPanels[1].suggestedPiece = 'back';
    bodyPanels[1].label = `Panel #${bodyPanels[1].index} (Auto: Back Body)`;
  }

  const assignedIds = new Set(bodyPanels.slice(0, 2).map((p) => p.id));
  const sleevePanels = panels
    .filter((r) => {
      if (assignedIds.has(r.id)) return false;
      const wPt = r.nw * pageW;
      const hPt = r.nh * pageH;
      const aspect = wPt / Math.max(1, hPt);
      return aspect >= 1.05 && aspect <= 3.3 && r.nw * r.nh >= 0.015;
    })
    .sort((a, b) => a.ny - b.ny);

  if (sleevePanels[0]) {
    sleevePanels[0].suggestedPiece = 'sleeveL';
    sleevePanels[0].label = `Panel #${sleevePanels[0].index} (Auto: Left Sleeve)`;
    assignedIds.add(sleevePanels[0].id);
  }
  if (sleevePanels[1]) {
    sleevePanels[1].suggestedPiece = 'sleeveR';
    sleevePanels[1].label = `Panel #${sleevePanels[1].index} (Auto: Right Sleeve)`;
    assignedIds.add(sleevePanels[1].id);
  }

  const collarCandidate = panels.find((r) => {
    if (assignedIds.has(r.id)) return false;
    const wPt = r.nw * pageW;
    const hPt = r.nh * pageH;
    return wPt / Math.max(1, hPt) > 3.2;
  });
  if (collarCandidate) {
    collarCandidate.suggestedPiece = 'collar';
    collarCandidate.label = `Panel #${collarCandidate.index} (Auto: Collar Band)`;
  }

  return regions;
}

/**
 * Inspect an uploaded or fetched .AI / .PDF binary in browser memory:
 * detects PDF compatibility, Illustrator OCG layers, Print2U panel clip-masks,
 * full-artboard overlay masks (cutlines/logos), and placeholder text objects.
 */
export async function inspectAiBinary(
  buffer: ArrayBuffer,
  fileName: string
): Promise<AiInspectionResult> {
  ensurePdfWorker();
  const rawPdfBytes = new Uint8Array(buffer);
  const headerStr = bytesToLatin1(rawPdfBytes.subarray(0, 16));

  if (!headerStr.includes('%PDF-')) {
    return {
      fileName,
      fileSizeBytes: rawPdfBytes.length,
      isPdfCompatible: false,
      warningMessage:
        'This file does not contain a PDF-compatible stream. Open it in Adobe Illustrator and save with "Create PDF Compatible File" checked (or File → Export As → PDF).',
      pageWidthPt: 0,
      pageHeightPt: 0,
      contentObjId: null,
      rawPdfBytes,
      decodedStream: '',
      ocgLayers: [],
      clipRegions: [],
      textSamples: [],
      textBlockCount: 0,
    };
  }

  const pdfText = bytesToLatin1(rawPdfBytes);
  const { contentObjId, mediaBox } = findPrimaryPageContentObject(pdfText);
  const pageWidthPt = Math.max(1, mediaBox[2] - mediaBox[0]);
  const pageHeightPt = Math.max(1, mediaBox[3] - mediaBox[1]);

  let decodedStream = '';
  if (contentObjId !== null) {
    decodedStream = await extractObjectStreamText(rawPdfBytes, pdfText, contentObjId);
  }

  // Extract OCG layers using pdfjs-dist
  const ocgLayers: AiOcgLayer[] = [];
  let pageW = pageWidthPt;
  let pageH = pageHeightPt;

  const loadingTask = pdfjsLib.getDocument({ data: rawPdfBytes.slice() });
  const pdfDoc = await loadingTask.promise;
  try {
    const page = await pdfDoc.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    pageW = vp.width;
    pageH = vp.height;

    const ocConfig = await pdfDoc.getOptionalContentConfig();
    if (ocConfig) {
      const order = ocConfig.getOrder();
      const seen = new Set<string>();
      const walk = (items: unknown[] | null) => {
        if (!items) return;
        for (const item of items) {
          if (typeof item === 'string' && !seen.has(item)) {
            seen.add(item);
            const grp = ocConfig.getGroup(item);
            if (grp) {
              const name = grp.name || `Layer ${ocgLayers.length + 1}`;
              ocgLayers.push({
                id: item,
                name,
                visibleByDefault: grp.visible !== false,
                autoHideRecommended: AUTO_HIDE_LAYER_REGEX.test(name),
              });
            }
          } else if (Array.isArray(item)) {
            walk(item);
          } else if (item && typeof item === 'object' && 'order' in item) {
            walk((item as { order: unknown[] }).order);
          }
        }
      };
      walk(order as unknown[]);
    }
  } finally {
    await loadingTask.destroy();
  }

  // Detect non-PDF-compatible .AI files saved with empty artboard stream (e.g. SUB-V21-05)
  const hasAnyDrawOps =
    decodedStream.length >= 120 || /\b(Do|f|F|S|s|B|sh|Tj|TJ)\b/.test(decodedStream);
  if (!hasAnyDrawOps) {
    return {
      fileName,
      fileSizeBytes: rawPdfBytes.length,
      isPdfCompatible: false,
      warningMessage:
        'This .AI file was saved in Illustrator without "Create PDF Compatible File" (its PDF preview stream is empty — artwork is stored only in proprietary Illustrator private data). Open it in Illustrator and re-save with "Create PDF Compatible File" enabled (or export as PDF), then drop it here.',
      pageWidthPt: pageW,
      pageHeightPt: pageH,
      contentObjId,
      rawPdfBytes,
      decodedStream,
      ocgLayers,
      clipRegions: [],
      textSamples: [],
      textBlockCount: 0,
    };
  }

  const clipRegions = parseClipRegions(decodedStream, mediaBox);

  // Detect text blocks `BT ... ET` and sample text labels
  const btBlocks = decodedStream.match(/\bBT\b[\s\S]*?\bET\b/g) || [];
  const textSamples: string[] = [];
  for (const blk of btBlocks) {
    const tjs = blk.matchAll(/\(([^()]{1,40})\)\s*Tj/g);
    for (const tj of tjs) {
      const txt = tj[1].trim();
      if (txt && !textSamples.includes(txt) && textSamples.length < 15) {
        textSamples.push(txt);
      }
    }
  }

  return {
    fileName,
    fileSizeBytes: rawPdfBytes.length,
    isPdfCompatible: true,
    pageWidthPt: pageW,
    pageHeightPt: pageH,
    contentObjId,
    rawPdfBytes,
    decodedStream,
    ocgLayers,
    clipRegions,
    textSamples,
    textBlockCount: btBlocks.length,
  };
}

/**
 * Create a non-destructive cleaned PDF byte buffer by appending a spec-compliant
 * PDF incremental update that overrides the page's content stream object with
 * selected overlay clip-masks and placeholder text (`BT ... ET`) stripped out.
 */
export function buildCleanedPdfBytes(
  inspected: AiInspectionResult,
  options: AiCleanOptions
): Uint8Array {
  const { rawPdfBytes, decodedStream, contentObjId, clipRegions } = inspected;
  const needStreamEdit =
    contentObjId !== null &&
    decodedStream.length > 0 &&
    (options.hiddenClipIds.length > 0 || options.removeTextBlocks);

  if (!needStreamEdit) {
    return rawPdfBytes;
  }

  // Build removal spans sorted descending so offsets stay exact
  const hiddenSet = new Set(options.hiddenClipIds);
  const spans: Array<{ start: number; end: number }> = [];
  for (const clip of clipRegions) {
    if (hiddenSet.has(clip.id)) {
      spans.push({ start: clip.startOffset, end: clip.endOffset });
    }
  }
  spans.sort((a, b) => b.start - a.start);

  let cleaned = decodedStream;
  for (const sp of spans) {
    cleaned = `${cleaned.slice(0, sp.start)}\n${cleaned.slice(sp.end)}`;
  }

  if (options.removeTextBlocks) {
    cleaned = cleaned.replace(/\bBT\b[\s\S]*?\bET\b/g, ' ');
  }

  // Locate original trailer Root, Size, and startxref for classic PDF incremental update
  const tailText = bytesToLatin1(
    rawPdfBytes.subarray(Math.max(0, rawPdfBytes.length - 4096))
  );
  const startXrefMatch = tailText.match(/startxref[\r\n]+(\d+)/);
  const rootMatch = tailText.match(/\/Root\s+(\d+\s+\d+\s+R)/);
  const sizeMatch = tailText.match(/\/Size\s+(\d+)/);

  if (!startXrefMatch || !rootMatch || !sizeMatch) {
    // Fallback if PDF uses a non-classic trailer: return raw bytes (OCG toggles still work)
    return rawPdfBytes;
  }

  const prevStartXref = startXrefMatch[1];
  const rootRef = rootMatch[1];
  const origSize = Number.parseInt(sizeMatch[1], 10);
  const newSize = Math.max(origSize, contentObjId + 1);

  const streamBytes = latin1ToBytes(cleaned);
  const prefix = `\n`;
  const objOffset = rawPdfBytes.length + prefix.length;
  const objHeader = `${contentObjId} 0 obj\n<</Length ${streamBytes.length}>>\nstream\n`;
  const objFooter = `\nendstream\nendobj\n`;

  const xrefOffset =
    objOffset + objHeader.length + streamBytes.length + objFooter.length;
  const paddedOffset = String(objOffset).padStart(10, '0');
  const xrefAndTrailer =
    `xref\n${contentObjId} 1\n${paddedOffset} 00000 n \n` +
    `trailer\n<</Size ${newSize}/Root ${rootRef}/Prev ${prevStartXref}>>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;

  const p1 = latin1ToBytes(prefix + objHeader);
  const p3 = latin1ToBytes(objFooter + xrefAndTrailer);

  const combined = new Uint8Array(rawPdfBytes.length + p1.length + streamBytes.length + p3.length);
  let cursor = 0;
  combined.set(rawPdfBytes, cursor);
  cursor += rawPdfBytes.length;
  combined.set(p1, cursor);
  cursor += p1.length;
  combined.set(streamBytes, cursor);
  cursor += streamBytes.length;
  combined.set(p3, cursor);

  return combined;
}

/** Sample average RGB color along the outer border of a rectangle on a canvas */
function sampleSurroundingColor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): string {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  const pad = 4;
  let rSum = 0,
    gSum = 0,
    bSum = 0,
    count = 0;

  const samplePt = (sx: number, sy: number) => {
    const px = Math.max(0, Math.min(cw - 1, Math.round(sx)));
    const py = Math.max(0, Math.min(ch - 1, Math.round(sy)));
    const d = ctx.getImageData(px, py, 1, 1).data;
    if (d[3] > 200) {
      rSum += d[0];
      gSum += d[1];
      bSum += d[2];
      count++;
    }
  };

  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    samplePt(x + w * t, y - pad);
    samplePt(x + w * t, y + h + pad);
    samplePt(x - pad, y + h * t);
    samplePt(x + w + pad, y + h * t);
  }
  if (count === 0) return '#111827';
  const r = Math.round(rSum / count);
  const g = Math.round(gSum / count);
  const b = Math.round(bSum / count);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Render an inspected .AI / .PDF onto a canvas with OCG layers, stream cleaning,
 * and optional manual clean-patch rectangles applied.
 */
export async function renderAiArtboardToCanvas(
  inspected: AiInspectionResult,
  options: AiCleanOptions,
  patches: ManualCleanPatch[],
  targetWidthPx = 1400
): Promise<HTMLCanvasElement> {
  ensurePdfWorker();
  const pdfBytes = buildCleanedPdfBytes(inspected, options);
  const loadingTask = pdfjsLib.getDocument({ data: pdfBytes.slice() });
  const pdfDoc = await loadingTask.promise;

  try {
    const page = await pdfDoc.getPage(1);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.max(0.5, Math.min(4.5, targetWidthPx / Math.max(1, baseVp.width)));
    const vp = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let optionalContentConfigPromise: Promise<any> | undefined;
    if (options.hiddenOcgIds.length > 0) {
      const ocConfig = await pdfDoc.getOptionalContentConfig();
      if (ocConfig) {
        for (const id of options.hiddenOcgIds) {
          ocConfig.setVisibility(id, false);
        }
        optionalContentConfigPromise = Promise.resolve(ocConfig);
      }
    }

    await page.render({
      canvasContext: ctx,
      canvas,
      viewport: vp,
      optionalContentConfigPromise,
    } as any).promise;

    // Paint user-drawn clean-patch rectangles over any baked-in marks/logos
    for (const patch of patches) {
      const px = Math.round(patch.nx * canvas.width);
      const py = Math.round(patch.ny * canvas.height);
      const pw = Math.max(2, Math.round(patch.nw * canvas.width));
      const ph = Math.max(2, Math.round(patch.nh * canvas.height));
      ctx.fillStyle =
        patch.fillColor === 'auto'
          ? sampleSurroundingColor(ctx, px, py, pw, ph)
          : patch.fillColor;
      ctx.fillRect(px, py, pw, ph);
    }

    return canvas;
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Render the cleaned .AI artboard at high print resolution and crop each enabled panel
 * into its own PNG Data URL ready for SubliGrade's KitVariant.panels.
 */
export async function extractCleanPanelsFromAi(
  inspected: AiInspectionResult,
  options: AiCleanOptions,
  patches: ManualCleanPatch[],
  assignments: PanelCropAssignment[],
  renderWidthPx = 2200
): Promise<Partial<Record<PieceId, { dataUrl: string; widthPx: number; heightPx: number }>>> {
  const fullCanvas = await renderAiArtboardToCanvas(
    inspected,
    options,
    patches,
    renderWidthPx
  );

  const results: Partial<
    Record<PieceId, { dataUrl: string; widthPx: number; heightPx: number }>
  > = {};

  for (const a of assignments) {
    if (!a.enabled) continue;
    const sx = Math.max(0, Math.round(a.nx * fullCanvas.width));
    const sy = Math.max(0, Math.round(a.ny * fullCanvas.height));
    const sw = Math.max(16, Math.min(fullCanvas.width - sx, Math.round(a.nw * fullCanvas.width)));
    const sh = Math.max(16, Math.min(fullCanvas.height - sy, Math.round(a.nh * fullCanvas.height)));

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = sw;
    cropCanvas.height = sh;
    const cctx = cropCanvas.getContext('2d');
    if (!cctx) continue;

    cctx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    results[a.pieceId] = {
      dataUrl: cropCanvas.toDataURL('image/png'),
      widthPx: sw,
      heightPx: sh,
    };
  }

  return results;
}

/** Build initial panel crop assignments from auto-detected clip regions (or sensible default layout) */
export function buildDefaultPanelAssignments(
  inspected: AiInspectionResult
): PanelCropAssignment[] {
  const pieces: PieceId[] = ['front', 'back', 'sleeveL', 'sleeveR', 'collar'];
  const bySuggested = new Map<PieceId, AiClipRegion>();
  for (const r of inspected.clipRegions) {
    if (r.suggestedPiece && !bySuggested.has(r.suggestedPiece)) {
      bySuggested.set(r.suggestedPiece, r);
    }
  }

  const fallbackCoords: Record<PieceId, { nx: number; ny: number; nw: number; nh: number }> = {
    front: { nx: 0.04, ny: 0.12, nw: 0.34, nh: 0.64 },
    back: { nx: 0.39, ny: 0.12, nw: 0.34, nh: 0.64 },
    sleeveL: { nx: 0.76, ny: 0.19, nw: 0.2, nh: 0.17 },
    sleeveR: { nx: 0.76, ny: 0.38, nw: 0.2, nh: 0.17 },
    collar: { nx: 0.05, ny: 0.84, nw: 0.4, nh: 0.08 },
  };

  return pieces.map((pid) => {
    const found = bySuggested.get(pid);
    if (found) {
      return {
        pieceId: pid,
        enabled: true,
        nx: found.nx,
        ny: found.ny,
        nw: found.nw,
        nh: found.nh,
        sourceLabel: found.label,
      };
    }
    const fb = fallbackCoords[pid];
    return {
      pieceId: pid,
      enabled: pid !== 'collar' && bySuggested.size === 0,
      ...fb,
      sourceLabel: 'Manual crop region',
    };
  });
}
