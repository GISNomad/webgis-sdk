/**
 * 零依赖最小 PDF 1.4 生成器：将一张 JPEG 图像包装为单页 PDF。
 * 用于 exportPdf / exportTimelineFrames，避免引入 jspdf 等重型前端库。
 */

export interface SimplePdfOptions {
  /** PDF 页面宽高（pt），默认按图像比例适配 A4 横向 */
  width?: number;
  height?: number;
  title?: string;
}

const encoder = new TextEncoder();

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const binary = typeof atob === 'function'
    ? atob(clean)
    : Buffer.from(clean, 'base64').toString('binary');
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function concat(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function escapePdfText(text: string): string {
  return text.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?');
}

/** 由 JPEG base64（或 dataURL）生成单页 PDF Blob */
export function jpegToPdf(jpegDataUrl: string, opts: SimplePdfOptions = {}): Blob {
  const jpeg = base64ToBytes(jpegDataUrl);
  if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
    throw new Error('jpegToPdf 需要有效的 JPEG 数据');
  }
  // 从 JPEG SOF 段读取像素宽高，用于等比适配与 XObject 声明
  const size = readJpegSize(jpeg);
  const imageWidth = size?.width ?? 800;
  const imageHeight = size?.height ?? 600;

  const maxWidth = opts.width ?? 842; // A4 横向 pt
  const maxHeight = opts.height ?? 595;
  const aspect = imageWidth / imageHeight;
  let pageW = maxWidth;
  let pageH = pageW / aspect;
  if (pageH > maxHeight) {
    pageH = maxHeight;
    pageW = pageH * aspect;
  }
  const W = Math.round(pageW * 100) / 100;
  const H = Math.round(pageH * 100) / 100;

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;
  const push = (textOrBytes: string | Uint8Array) => {
    const bytes = typeof textOrBytes === 'string' ? encoder.encode(textOrBytes) : textOrBytes;
    chunks.push(bytes);
    cursor += bytes.length;
  };
  const beginObj = (num: number) => {
    offsets[num] = cursor;
    push(`${num} 0 obj\n`);
  };
  const endObj = () => push('\nendobj\n');

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  beginObj(1);
  push('<< /Type /Catalog /Pages 2 0 R >>');
  endObj();

  beginObj(2);
  push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  endObj();

  beginObj(3);
  push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] `
    + '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
  endObj();

  beginObj(4);
  push(`<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} `
    + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
  push(jpeg);
  push('\nendstream');
  endObj();

  const content = `q\n${W} 0 0 ${H} 0 0 cm\n/Im0 Do\nQ\n`;
  beginObj(5);
  push(`<< /Length ${encoder.encode(content).length} >>\nstream\n${content}endstream`);
  endObj();

  beginObj(6);
  push(`<< /Title (${escapePdfText(opts.title ?? 'WebGIS Map Export')}) /Producer (WebGIS SDK) >>`);
  endObj();

  const xrefOffset = cursor;
  push(`xref\n0 7\n0000000000 65535 f \n`);
  for (let i = 1; i <= 6; i++) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return new Blob([concat(chunks) as BlobPart], { type: 'application/pdf' });
}

/** 读取 JPEG 的宽高（遍历 SOF0~SOF3 / SOF5~SOF7 / SOF9~SOF11 / SOF13~SOF15 段） */
function readJpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue; }
    const marker = bytes[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (len < 2) return null;
    const isSof = (marker >= 0xc0 && marker <= 0xc3)
      || (marker >= 0xc5 && marker <= 0xc7)
      || (marker >= 0xc9 && marker <= 0xcb)
      || (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      return {
        height: (bytes[i + 5] << 8) | bytes[i + 6],
        width: (bytes[i + 7] << 8) | bytes[i + 8],
      };
    }
    i += 2 + len;
  }
  return null;
}
