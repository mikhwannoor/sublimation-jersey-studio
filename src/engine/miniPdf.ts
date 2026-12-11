/**
 * Lightweight, zero-dependency PDF 1.4 writer for embedding 1:1 physical-scale JPEG pages.
 * Produces exact millimeter-sized pages (1 mm = 72 / 25.4 PDF points) compatible with
 * Adobe Acrobat, CorelDRAW, Illustrator, Wasatch, ErgoSoft, and browser PDF viewers.
 */

export interface PdfJpegPage {
  /** Base64 JPEG data URL (data:image/jpeg;base64,...) */
  jpegDataUrl: string;
  pixelWidth: number;
  pixelHeight: number;
  /** Physical page width in millimeters */
  widthMm: number;
  /** Physical page height in millimeters */
  heightMm: number;
}

const MM_TO_PT = 72 / 25.4;

function base64ToBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function asciiBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

export function buildMultiPagePdfBlob(pages: PdfJpegPage[]): Blob {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // 1-indexed object table (index 0 unused)
  let cursor = 0;

  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    cursor += bytes.length;
  };
  const pushStr = (s: string) => push(asciiBytes(s));

  // PDF 1.4 Header with binary marker comment
  push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Object layout:
  // 1: Catalog
  // 2: Pages root
  // For each page i (0..N-1):
  //   pageObj = 3 + i * 3
  //   imgObj  = 4 + i * 3
  //   cntObj  = 5 + i * 3
  const pageObjIds = pages.map((_, i) => 3 + i * 3);

  // Obj 1: Catalog
  offsets[1] = cursor;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages
  offsets[2] = cursor;
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );

  // Per-page objects
  pages.forEach((pg, i) => {
    const pageId = 3 + i * 3;
    const imgId = 4 + i * 3;
    const cntId = 5 + i * 3;
    const wPt = (pg.widthMm * MM_TO_PT).toFixed(2);
    const hPt = (pg.heightMm * MM_TO_PT).toFixed(2);
    const jpegBytes = base64ToBytes(pg.jpegDataUrl);

    // Page object
    offsets[pageId] = cursor;
    pushStr(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${cntId} 0 R >>\nendobj\n`
    );

    // Image XObject (raw JPEG stream via DCTDecode)
    offsets[imgId] = cursor;
    pushStr(
      `${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pg.pixelWidth} /Height ${pg.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    );
    push(jpegBytes);
    pushStr('\nendstream\nendobj\n');

    // Content stream drawing image edge-to-edge at exact 1:1 physical dimensions
    const streamStr = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
    offsets[cntId] = cursor;
    pushStr(
      `${cntId} 0 obj\n<< /Length ${streamStr.length} >>\nstream\n${streamStr}endstream\nendobj\n`
    );
  });

  // Cross-reference table
  const xrefPos = cursor;
  const totalObjs = 2 + pages.length * 3;
  pushStr(`xref\n0 ${totalObjs + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjs; id++) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`
  );

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}
