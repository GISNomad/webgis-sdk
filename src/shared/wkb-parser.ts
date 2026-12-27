/** 零依赖 WKB（OGC Well-Known Binary）解析 → GeoJSON，支持 2D/3D 与 Multi* 几何 */

import type { GeoJsonGeometry } from '../types';
import { SdkError } from '../types/common';

type Coord = [number, number];

function toBytes(buffer: ArrayBuffer | Uint8Array | string): Uint8Array {
  if (typeof buffer === 'string') {
    const hex = buffer.trim().replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) {
      throw new SdkError('INVALID_CONFIG', 'WKB 十六进制字符串格式错误');
    }
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  return buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
}

export function parseWkb(input: ArrayBuffer | Uint8Array | string): GeoJsonGeometry {
  const bytes = toBytes(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  const u8 = () => bytes[offset++];
  const u32 = (le: boolean) => { const v = view.getUint32(offset, le); offset += 4; return v; };
  const f64 = (le: boolean) => { const v = view.getFloat64(offset, le); offset += 8; return v; };
  const coord = (le: boolean, dim: number): Coord => {
    const x = f64(le);
    const y = f64(le);
    for (let d = 2; d < dim; d++) offset += 8;
    return [x, y];
  };
  const coords = (le: boolean, dim: number, count: number): Coord[] =>
    Array.from({ length: count }, () => coord(le, dim));

  const readGeometry = (depth = 0): GeoJsonGeometry => {
    if (depth > 6 || offset >= bytes.length) throw new SdkError('INVALID_CONFIG', 'WKB 数据不完整');
    const le = u8() === 1;
    const rawType = u32(le);
    const type = rawType % 1000;
    const dim = rawType >= 1000 ? Math.min(4, rawType - 1000) : 2;
    switch (type) {
      case 1: return { type: 'Point', coordinates: coord(le, dim) };
      case 2: return { type: 'LineString', coordinates: coords(le, dim, u32(le)) };
      case 3: {
        const rings = u32(le);
        return { type: 'Polygon', coordinates: Array.from({ length: rings }, () => coords(le, dim, u32(le))) };
      }
      case 4: {
        const n = u32(le);
        return { type: 'MultiPoint', coordinates: Array.from({ length: n }, () => coord(le, dim)) };
      }
      case 5: {
        const n = u32(le);
        return { type: 'MultiLineString', coordinates: Array.from({ length: n }, () => coords(le, dim, u32(le))) };
      }
      case 6: {
        const n = u32(le);
        return {
          type: 'MultiPolygon',
          coordinates: Array.from({ length: n }, () =>
            Array.from({ length: u32(le) }, () => coords(le, dim, u32(le)))),
        };
      }
      case 7: {
        const n = u32(le);
        return { type: 'GeometryCollection', geometries: Array.from({ length: n }, () => readGeometry(depth + 1)) };
      }
      default:
        throw new SdkError('INVALID_CONFIG', `不支持的 WKB 几何类型：${type}`);
    }
  };
  return readGeometry();
}
