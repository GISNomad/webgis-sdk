/**
 * OL 引擎 WKT / 几何工具实现
 * - 投影转换基于 ol/proj（支持 EPSG:4326 / EPSG:3857 及已注册投影）
 * - 球面面积与长度计算遵循 WGS84 测地线近似，兼容旧 OL2 SDK 的 getGeoAreaByWKT / getGeoLengthByWKT
 */

import Geometry from 'ol/geom/Geometry';
import WKTFormat from 'ol/format/WKT';
import { getTransform } from 'ol/proj';

import { SdkError, type Bounds, type LngLat } from '../../types';
import type { AreaUnits, GeometryMeasureOptions, LengthUnits, WktUtils } from '../../types/geometry-utils';
import { wktToGeoJson } from './ol-analysis';

const WKT = new WKTFormat();
const EARTH_RADIUS = 6378137; // WGS84 长半轴（米），与 OL2 getGeodesicArea 一致

const AREA_FACTORS: Record<AreaUnits, number> = {
  meters: 1,
  kilometers: 1e-6,
  hectares: 1e-4,
  acres: 1 / 4046.8564224,
  squareMiles: 1 / 2589988.110336,
};

const LENGTH_FACTORS: Record<LengthUnits, number> = {
  meters: 1,
  kilometers: 1e-3,
  miles: 1 / 1609.344,
  nauticalmiles: 1 / 1852,
  feet: 1 / 0.3048,
};

function round(value: number, precision?: number): number {
  if (precision === undefined || !Number.isFinite(precision)) return value;
  const p = Math.pow(10, Math.max(0, Math.min(12, Math.round(precision))));
  return Math.round(value * p) / p;
}

function walkPositions(coords: unknown, visit: (pos: number[]) => void): void {
  if (!Array.isArray(coords) || !coords.length) return;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    visit(coords as number[]);
    return;
  }
  for (const item of coords) walkPositions(item, visit);
}

function walkRings(coords: unknown, visit: (ring: number[][]) => void): void {
  if (!Array.isArray(coords) || !coords.length) return;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') return;
  if (typeof (coords[0] as unknown[])[0] === 'number') {
    visit(coords as number[][]);
    return;
  }
  for (const item of coords) walkRings(item, visit);
}

/** 递归转换 OL 几何坐标到目标投影 */
function transformGeometryCoords(geom: Geometry, from: string, to: string): void {
  const fn = getTransform(from, to);
  if (!fn) {
    throw new SdkError('INVALID_CONFIG', `未注册的投影转换：${from} → ${to}（可通过 proj4 注册目标投影）`);
  }
  switch (geom.getType()) {
    case 'Point':
    case 'MultiPoint':
    case 'LineString':
    case 'MultiLineString':
    case 'Polygon':
    case 'MultiPolygon': {
      const g = geom as unknown as { getCoordinates(): unknown; setCoordinates(c: unknown): void };
      const out = JSON.parse(JSON.stringify(g.getCoordinates()));
      walkPositions(out, (pos) => {
        const next = fn([pos[0], pos[1]]);
        pos[0] = next[0];
        pos[1] = next[1];
      });
      g.setCoordinates(out);
      return;
    }
    case 'GeometryCollection': {
      const collection = geom as unknown as { getGeometries(): Geometry[] };
      for (const child of collection.getGeometries()) transformGeometryCoords(child, from, to);
      return;
    }
    default:
      throw new SdkError('INVALID_CONFIG', `不支持 WKT 投影转换的几何类型：${geom.getType()}`);
  }
}

/** 球面两点距离（米，haversine） */
function haversine(a: number[], b: number[]): number {
  const toRad = Math.PI / 180;
  const lat1 = a[1] * toRad;
  const lat2 = b[1] * toRad;
  const dLat = (b[1] - a[1]) * toRad;
  const dLon = (b[0] - a[0]) * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 球面多边形环面积（平方米，Chamberlain & Duquette，与 OL2 getGeodesicArea 同源） */
function ringGeodesicArea(ring: number[][]): number {
  if (ring.length < 3) return 0;
  const toRad = Math.PI / 180;
  let total = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const p1 = ring[i];
    const p2 = ring[i + 1];
    const x1 = p1[0] * toRad;
    const y1 = p1[1] * toRad;
    const x2 = p2[0] * toRad;
    const y2 = p2[1] * toRad;
    const dx = x2 - x1;
    const sinY = Math.sin(y1);
    const sinY2 = Math.sin(y2);
    total += (dx / 2) * (2 + sinY + sinY2);
  }
  return Math.abs(total * EARTH_RADIUS * EARTH_RADIUS);
}

export class OlWktUtils implements WktUtils {
  transformWkt(wkt: string, fromProjection: string, toProjection: string): string {
    if (!wkt || typeof wkt !== 'string') {
      throw new SdkError('INVALID_CONFIG', 'transformWkt 需要 WKT 字符串');
    }
    const from = fromProjection || 'EPSG:4326';
    const to = toProjection || 'EPSG:4326';
    let geom: Geometry;
    try {
      // 不带 projection 选项读写，坐标完全由 transformGeometryCoords 显式控制，避免双重转换
      geom = WKT.readGeometry(wkt.trim());
    } catch (err) {
      throw new SdkError('INVALID_CONFIG', `WKT 解析失败：${(err as Error)?.message ?? String(err)}`, { cause: err });
    }
    if (from.toUpperCase() !== to.toUpperCase()) transformGeometryCoords(geom, from, to);
    return WKT.writeGeometry(geom);
  }

  getWktBounds(wkt: string): Bounds {
    const geom = wktToGeoJson(wkt);
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    walkPositions(geom.coordinates, ([x, y]) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      west = Math.min(west, x);
      east = Math.max(east, x);
      south = Math.min(south, y);
      north = Math.max(north, y);
    });
    if (!Number.isFinite(west)) return [0, 0, 0, 0];
    return [west, south, east, north];
  }

  getWktPoints(wkt: string): LngLat[] {
    const geom = wktToGeoJson(wkt);
    const points: LngLat[] = [];
    const coords = (geom as unknown as { coordinates: unknown }).coordinates;
    if (geom.type === 'Point') {
      const pos = coords as number[];
      points.push([pos[0], pos[1]]);
      return points;
    }
    if (geom.type === 'Polygon') {
      const ring = (coords as number[][][])[0] ?? [];
      for (const pos of ring) points.push([pos[0], pos[1]]);
      return points;
    }
    walkPositions(coords, (pos) => {
      if (Number.isFinite(pos[0]) && Number.isFinite(pos[1])) points.push([pos[0], pos[1]]);
    });
    return points;
  }

  getWktArea(wkt: string, opts: GeometryMeasureOptions = {}): number {
    const geom = wktToGeoJson(wkt);
    const factor = AREA_FACTORS[(opts.units as AreaUnits) ?? 'meters'] ?? 1;
    const polygonArea = (rings: number[][][]): number => {
      if (!rings.length) return 0;
      let a = ringGeodesicArea(rings[0]);
      for (let i = 1; i < rings.length; i++) a -= ringGeodesicArea(rings[i]);
      return Math.max(0, a);
    };
    let area = 0;
    if (geom.type === 'Polygon') {
      area = polygonArea(geom.coordinates as number[][][]);
    } else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates as number[][][][]) area += polygonArea(poly);
    }
    return round(area * factor, opts.precision);
  }

  getWktLength(wkt: string, opts: GeometryMeasureOptions = {}): number {
    const geom = wktToGeoJson(wkt);
    const factor = LENGTH_FACTORS[(opts.units as LengthUnits) ?? 'meters'] ?? 1;
    let length = 0;
    walkRings(geom.coordinates, (ring) => {
      for (let i = 0; i < ring.length - 1; i++) length += haversine(ring[i], ring[i + 1]);
    });
    return round(length * factor, opts.precision);
  }
}
