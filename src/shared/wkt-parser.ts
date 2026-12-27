/**
 * 零依赖 WKT ↔ GeoJSON 解析，供无 OpenLayers 依赖的引擎（Cesium / core）复用。
 * 支持 SRID=XXXX; 前缀、Z/M/ZM 维度标记、EMPTY、Multi* 与 GeometryCollection。
 */

import { SdkError } from '../types/common';
import type { GeoJsonGeometry } from '../types/analysis';

type Coord = number[];

function tokenize(wkt: string): string[] {
  return wkt
    .replace(/^\s*SRID\s*=\s*\d+\s*;\s*/i, '')
    .match(/[A-Za-z]+|[()]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g)
    ?? [];
}

class WktParser {
  private pos = 0;
  constructor(private readonly tokens: string[]) {}

  private peek(): string | undefined { return this.tokens[this.pos]; }
  private next(): string {
    const t = this.tokens[this.pos++];
    if (t === undefined) throw new SdkError('INVALID_COORD', 'WKT 意外结束');
    return t;
  }
  private expect(t: string): void {
    const got = this.next();
    if (got.toUpperCase() !== t.toUpperCase()) {
      throw new SdkError('INVALID_COORD', `WKT 语法错误：期望 ${t}，实际 ${got}`);
    }
  }
  private readNumber(): number {
    const n = Number(this.next());
    if (!Number.isFinite(n)) throw new SdkError('INVALID_COORD', 'WKT 坐标不是有效数字');
    return n;
  }
  private readCoord(dim: number): Coord {
    const out: Coord = [];
    for (let i = 0; i < dim; i++) out.push(this.readNumber());
    return out;
  }
  private readCoordSeq(dim: number): Coord[] {
    this.expect('(');
    const list: Coord[] = [];
    while (this.peek() && this.peek() !== ')') {
      list.push(this.readCoord(dim));
      if (this.peek() === ',') this.next();
    }
    this.expect(')');
    return list;
  }
  private readNested(depth: number, dim: number): unknown {
    this.expect('(');
    const list: Coord[][] = [];
    while (this.peek() && this.peek() !== ')') {
      list.push((depth === 1 ? this.readCoordSeq(dim) : this.readNested(depth - 1, dim)) as Coord[]);
      if (this.peek() === ',') this.next();
    }
    this.expect(')');
    return list;
  }

  parse(): GeoJsonGeometry {
    const raw = this.next().toUpperCase();
    let type = raw.replace(/[ZM]+$/, '') || raw;
    let dim = /ZM$/.test(raw) ? 4 : /[ZM]$/.test(raw) ? 3 : 2;
    // 支持 WKT 标准写法 "POINT Z (...)" / "POINT M (...)" / "POINT ZM (...)"
    const dimToken = this.peek()?.toUpperCase();
    if (dimToken === 'Z' || dimToken === 'M' || dimToken === 'ZM') {
      this.next();
      dim = dimToken === 'ZM' ? 4 : 3;
    }
    const isEmpty = this.peek()?.toUpperCase() === 'EMPTY';
    if (isEmpty) this.next();

    switch (type) {
      case 'POINT':
        if (isEmpty) return { type: 'Point', coordinates: [] };
        this.expect('(');
        const pt = this.readCoord(dim);
        this.expect(')');
        return { type: 'Point', coordinates: pt };
      case 'LINESTRING':
      case 'MULTIPOINT': {
        if (isEmpty) return { type: type === 'LINESTRING' ? 'LineString' : 'MultiPoint', coordinates: [] };
        if (type === 'MULTIPOINT' && this.peek() === '(' && this.tokens[this.pos + 1]?.toUpperCase() === 'EMPTY') {
          // MULTIPOINT(EMPTY,...) 罕见情况按空点处理
          this.next(); this.next();
          return { type: 'MultiPoint', coordinates: [] };
        }
        const list = this.readCoordSeq(dim);
        return type === 'LINESTRING'
          ? { type: 'LineString', coordinates: list }
          : { type: 'MultiPoint', coordinates: list };
      }
      case 'POLYGON':
        if (isEmpty) return { type: 'Polygon', coordinates: [] };
        return { type: 'Polygon', coordinates: this.readNested(1, dim) as unknown as number[][][] };
      case 'MULTILINESTRING':
        if (isEmpty) return { type: 'MultiLineString', coordinates: [] };
        return { type: 'MultiLineString', coordinates: this.readNested(1, dim) as unknown as number[][][] };
      case 'MULTIPOLYGON':
        if (isEmpty) return { type: 'MultiPolygon', coordinates: [] };
        return { type: 'MultiPolygon', coordinates: this.readNested(2, dim) as unknown as number[][][][] };
      case 'GEOMETRYCOLLECTION': {
        const geometries: GeoJsonGeometry[] = [];
        if (!isEmpty) {
          this.expect('(');
          while (this.peek() && this.peek() !== ')') {
            geometries.push(this.parse());
            if (this.peek() === ',') this.next();
          }
          this.expect(')');
        }
        return { type: 'GeometryCollection', geometries };
      }
      default:
        throw new SdkError('INVALID_COORD', `不支持的 WKT 几何类型：${type}`);
    }
  }
}

/** WKT 字符串 → GeoJSON Geometry */
export function parseWkt(wkt: string): GeoJsonGeometry {
  if (typeof wkt !== 'string' || !wkt.trim()) {
    throw new SdkError('INVALID_COORD', 'parseWkt 需要非空 WKT 字符串');
  }
  const tokens = tokenize(wkt);
  if (tokens.length === 0) throw new SdkError('INVALID_COORD', '无法解析 WKT');
  const geom = new WktParser(tokens).parse();
  return geom;
}

function coordToWkt(c: Coord): string {
  return c.map((n) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(8))))).join(' ');
}

function ringToWkt(ring: Coord[]): string {
  return `(${ring.map(coordToWkt).join(', ')})`;
}

function seqToWkt(seq: Coord[][]): string {
  return `(${seq.map(ringToWkt).join(', ')})`;
}

/** GeoJSON Geometry → WKT 字符串 */
export function stringifyWkt(geom: GeoJsonGeometry | null | undefined): string {
  if (!geom) return '';
  const gc = geom as unknown as { coordinates?: unknown; geometries?: GeoJsonGeometry[] };
  switch (geom.type) {
    case 'Point': {
      const c = gc.coordinates as Coord | undefined;
      return c?.length ? `POINT (${coordToWkt(c)})` : 'POINT EMPTY';
    }
    case 'MultiPoint': {
      const list = gc.coordinates as Coord[] | undefined;
      return list?.length ? `MULTIPOINT (${list.map(coordToWkt).join(', ')})` : 'MULTIPOINT EMPTY';
    }
    case 'LineString': {
      const list = gc.coordinates as Coord[] | undefined;
      return list?.length ? `LINESTRING (${list.map(coordToWkt).join(', ')})` : 'LINESTRING EMPTY';
    }
    case 'MultiLineString': {
      const list = gc.coordinates as Coord[][] | undefined;
      return list?.length ? `MULTILINESTRING ${seqToWkt(list)}` : 'MULTILINESTRING EMPTY';
    }
    case 'Polygon': {
      const list = gc.coordinates as Coord[][] | undefined;
      return list?.length ? `POLYGON ${seqToWkt(list)}` : 'POLYGON EMPTY';
    }
    case 'MultiPolygon': {
      const list = gc.coordinates as Coord[][][] | undefined;
      return list?.length
        ? `MULTIPOLYGON (${list.map((poly) => seqToWkt(poly)).join(', ')})`
        : 'MULTIPOLYGON EMPTY';
    }
    case 'GeometryCollection':
      return gc.geometries?.length
        ? `GEOMETRYCOLLECTION (${gc.geometries.map((g) => stringifyWkt(g)).join(', ')})`
        : 'GEOMETRYCOLLECTION EMPTY';
    default:
      return '';
  }
}

/** 从 GeoJSON / WKT 输入得到 GeoJSON Geometry */
export function normalizeGeometryInput(input: unknown): GeoJsonGeometry {
  if (typeof input === 'string') return parseWkt(input);
  if (!input || typeof input !== 'object') {
    throw new SdkError('INVALID_COORD', '不支持的几何输入');
  }
  const obj = input as Record<string, unknown>;
  if (typeof obj.type === 'string' && 'coordinates' in obj) {
    return obj as unknown as GeoJsonGeometry;
  }
  if (obj.type === 'Feature' && obj.geometry) return obj.geometry as GeoJsonGeometry;
  if (obj.type === 'FeatureCollection') {
    const first = (obj.features as Array<{ geometry?: unknown }> | undefined)?.[0]?.geometry;
    if (first) return first as GeoJsonGeometry;
  }
  throw new SdkError('INVALID_COORD', '无法识别的 GeoJSON 几何');
}
