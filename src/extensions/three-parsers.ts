/** 点云格式轻量解析器（PLY / PCD / LAS / JSON），零引擎依赖 */

export interface ParsedPointCloud {
  positions: number[][];
  colors?: number[][];
  intensity?: number[];
  classification?: number[];
}

function cap<T>(arr: T[], max?: number): T[] {
  return max && max > 0 ? arr.slice(0, max) : arr;
}

export function parseJsonPoints(text: string, maxPoints?: number): ParsedPointCloud {
  const raw = JSON.parse(text) as unknown;
  const list = Array.isArray(raw)
    ? raw
    : (raw as { points?: unknown[]; positions?: unknown[] })?.points
      ?? (raw as { positions?: unknown[] })?.positions
      ?? [];
  const positions: number[][] = [];
  const colors: number[][] = [];
  const intensity: number[] = [];
  for (const item of (list as unknown[]).slice(0, maxPoints ?? Infinity)) {
    if (Array.isArray(item) && item.length >= 3) {
      positions.push([Number(item[0]), Number(item[1]), Number(item[2])]);
      if (item.length >= 6) colors.push([Number(item[3]), Number(item[4]), Number(item[5])]);
      continue;
    }
    const rec = item as Record<string, unknown>;
    const p = rec.position ?? rec.coordinates ?? rec.xyz ?? [rec.x, rec.y, rec.z];
    if (Array.isArray(p) && p.length >= 3) positions.push([Number(p[0]), Number(p[1]), Number(p[2])]);
    else if (rec.x !== undefined && rec.y !== undefined && rec.z !== undefined) {
      positions.push([Number(rec.x), Number(rec.y), Number(rec.z)]);
    } else continue;
    const c = rec.color ?? rec.rgb;
    if (Array.isArray(c) && c.length >= 3) colors.push([Number(c[0]), Number(c[1]), Number(c[2])]);
    if (rec.intensity !== undefined) intensity.push(Number(rec.intensity));
  }
  return { positions: cap(positions, maxPoints), colors: cap(colors, maxPoints), intensity: cap(intensity, maxPoints) };
}

/** PLY ASCII / binary_little_endian 1.0 解析 */
export function parsePly(buffer: ArrayBuffer, maxPoints?: number): ParsedPointCloud {
  const bytes = new Uint8Array(buffer);
  const headerEnd = findHeaderEnd(bytes);
  const header = new TextDecoder().decode(bytes.slice(0, headerEnd));
  const lines = header.split(/\r?\n/);
  const isBinary = lines.some((l) => l.startsWith('format binary_little_endian'));
  const props: Array<{ name: string; type: string; size: number; offset: number }> = [];
  let vertexCount = 0;
  let inVertex = false;
  let offset = 0;
  const typeSize = (t: string): number => ({
    char: 1, int8: 1, uchar: 1, uint8: 1,
    short: 2, int16: 2, ushort: 2, uint16: 2,
    int: 4, int32: 4, uint: 4, uint32: 4,
    float: 4, float32: 4, double: 8, float64: 8,
  }[t] ?? 0);
  for (const line of lines) {
    if (line.startsWith('element vertex ')) { vertexCount = Number(line.split(/\s+/)[2]); inVertex = true; offset = 0; continue; }
    if (line.startsWith('element ') && !line.startsWith('element vertex ')) inVertex = false;
    if (inVertex && line.startsWith('property ')) {
      const [, type, name] = line.split(/\s+/);
      const size = typeSize(type);
      props.push({ name, type, size, offset });
      offset += size;
    }
  }
  const stride = offset;
  const positions: number[][] = [];
  const colors: number[][] = [];
  const intensity: number[] = [];
  const classification: number[] = [];
  const count = Math.min(vertexCount, maxPoints ?? Infinity);
  const getByName = (rec: Record<string, number>, names: string[]) => {
    for (const n of names) if (rec[n] !== undefined) return rec[n];
    return undefined;
  };
  if (isBinary) {
    const dv = new DataView(buffer, headerEnd);
    const readProp = (base: number, p: typeof props[number]): number => {
      const o = base + p.offset;
      if (o + p.size > dv.byteLength) return 0;
      switch (p.type) {
        case 'char': case 'int8': return dv.getInt8(o);
        case 'uchar': case 'uint8': return dv.getUint8(o);
        case 'short': case 'int16': return dv.getInt16(o, true);
        case 'ushort': case 'uint16': return dv.getUint16(o, true);
        case 'int': case 'int32': return dv.getInt32(o, true);
        case 'uint': case 'uint32': return dv.getUint32(o, true);
        case 'double': case 'float64': return dv.getFloat64(o, true);
        default: return dv.getFloat32(o, true);
      }
    };
    for (let i = 0; i < count; i++) {
      const rec: Record<string, number> = {};
      for (const p of props) rec[p.name] = readProp(i * stride, p);
      const x = getByName(rec, ['x']); const y = getByName(rec, ['y']); const z = getByName(rec, ['z']);
      if (x === undefined || y === undefined || z === undefined) continue;
      positions.push([x, y, z]);
      const r = getByName(rec, ['red', 'r']);
      if (r !== undefined) colors.push([r, getByName(rec, ['green', 'g']) ?? r, getByName(rec, ['blue', 'b']) ?? r]);
      const inten = getByName(rec, ['intensity']);
      if (inten !== undefined) intensity.push(inten);
      const cls = getByName(rec, ['classification', 'label']);
      if (cls !== undefined) classification.push(cls);
    }
  } else {
    const body = new TextDecoder().decode(bytes.slice(headerEnd)).split(/\r?\n/);
    for (const line of body) {
      if (line.startsWith('end_header')) continue;
      if (!line.trim()) continue;
      if (positions.length >= count) break;
      const parts = line.trim().split(/\s+/);
      const rec: Record<string, number> = {};
      props.forEach((p, idx) => { rec[p.name] = Number(parts[idx]); });
      positions.push([rec.x, rec.y, rec.z]);
      if (rec.red !== undefined) colors.push([rec.red, rec.green ?? rec.red, rec.blue ?? rec.red]);
      if (rec.intensity !== undefined) intensity.push(rec.intensity);
    }
  }
  return { positions, colors, intensity, classification };
}

/** PCD ASCII / binary 解析 */
export function parsePcd(buffer: ArrayBuffer, maxPoints?: number): ParsedPointCloud {
  const bytes = new Uint8Array(buffer);
  const headerEnd = findHeaderEnd(bytes);
  const header = new TextDecoder().decode(bytes.slice(0, headerEnd));
  const fields = (header.match(/^FIELDS\s+(.+)$/m)?.[1] ?? 'x y z').split(/\s+/);
  const size = (header.match(/^SIZE\s+(.+)$/m)?.[1] ?? '4 4 4').split(/\s+/).map(Number);
  const count = Number(header.match(/^POINTS\s+(\d+)/m)?.[1] ?? 0);
  const isBinary = /^DATA\s+binary/m.test(header);
  const positions: number[][] = [];
  const colors: number[][] = [];
  const intensity: number[] = [];
  const limit = Math.min(count, maxPoints ?? Infinity);
  const stride = size.reduce((a, b) => a + b, 0);
  const dv = new DataView(buffer, headerEnd);
  for (let i = 0; i < limit; i++) {
    let rec: Record<string, number> = {};
    if (isBinary) {
      let o = i * stride;
      fields.forEach((f, k) => {
        const s = size[k] ?? 4;
        rec[f] = s === 1 ? dv.getUint8(o) : s === 2 ? dv.getUint16(o, true) : s === 8 ? dv.getFloat64(o, true) : dv.getFloat32(o, true);
        o += s;
      });
    } else {
      const line = new TextDecoder().decode(bytes.slice(headerEnd)).split(/\r?\n/)[i];
      if (!line) break;
      const vals = line.trim().split(/\s+/).map(Number);
      fields.forEach((f, k) => { rec[f] = vals[k]; });
    }
    if (rec.x === undefined || rec.y === undefined || rec.z === undefined) continue;
    positions.push([rec.x, rec.y, rec.z]);
    if (rec.rgb !== undefined) {
      const n = rec.rgb;
      colors.push([(n >> 16) & 255, (n >> 8) & 255, n & 255]);
    } else if (rec.red !== undefined) colors.push([rec.red, rec.green ?? rec.red, rec.blue ?? rec.red]);
    if (rec.intensity !== undefined) intensity.push(rec.intensity);
  }
  return { positions, colors, intensity };
}

/** LAS 1.0–1.4 简化解析（格式 0/1/2/3；LAZ 需外部解压） */
export function parseLas(buffer: ArrayBuffer, maxPoints?: number): ParsedPointCloud {
  const dv = new DataView(buffer);
  if (dv.byteLength < 227 || new TextDecoder().decode(new Uint8Array(buffer, 0, 4)) !== 'LASF') {
    throw new Error('无效的 LAS 文件头');
  }
  const headerSize = dv.getUint16(94, true);
  const offsetToPoints = dv.getUint32(96, true);
  const pointFormat = dv.getUint8(104);
  const pointRecordLength = dv.getUint16(105, true);
  const legacyCount = dv.getUint32(107, true);
  const count = dv.byteLength > 247 ? dv.getUint32(247, true) || legacyCount : legacyCount;
  const scale = [dv.getFloat64(131, true), dv.getFloat64(139, true), dv.getFloat64(147, true)];
  const offset = [dv.getFloat64(155, true), dv.getFloat64(163, true), dv.getFloat64(171, true)];
  const limit = Math.min(count, maxPoints ?? Infinity);
  const positions: number[][] = [];
  const colors: number[][] = [];
  const intensity: number[] = [];
  const classification: number[] = [];
  let p = offsetToPoints || headerSize;
  for (let i = 0; i < limit && p + pointRecordLength <= dv.byteLength; i++, p += pointRecordLength) {
    const x = dv.getInt32(p, true) * scale[0] + offset[0];
    const y = dv.getInt32(p + 4, true) * scale[1] + offset[1];
    const z = dv.getInt32(p + 8, true) * scale[2] + offset[2];
    positions.push([x, y, z]);
    if (p + 20 <= dv.byteLength) intensity.push(dv.getUint16(p + 12, true));
    if (p + 16 <= dv.byteLength) classification.push(dv.getUint8(p + 15) & 0x1f);
    if ((pointFormat === 2 || pointFormat === 3 || pointFormat === 5 || pointFormat === 7 || pointFormat === 8 || pointFormat === 10)
      && p + 30 <= dv.byteLength) {
      colors.push([dv.getUint16(p + 20, true), dv.getUint16(p + 22, true), dv.getUint16(p + 24, true)]);
    }
  }
  return { positions, colors, intensity, classification };
}

function findHeaderEnd(bytes: Uint8Array): number {
  const decoder = new TextDecoder();
  for (let i = 0; i < Math.min(bytes.length, 65536); i++) {
    if (bytes[i] === 0x0a) {
      const segment = decoder.decode(bytes.slice(Math.max(0, i - 64), i + 1));
      const line = segment.trim().split('\n').pop()?.trim() ?? '';
      if (/^end_header$/i.test(line) || /^DATA\s+(ascii|binary|binary_compressed)/i.test(line)) return i + 1;
    }
  }
  return Math.min(bytes.length, 1024);
}
