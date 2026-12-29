/**
 * Cesium 数据重投影（只补数据，不实现任意 2D 投影平面视图）
 *
 * Cesium 场景固定 WGS84 大地坐标（EPSG:4979 / 经纬度输入 EPSG:4326）。
 * 投影坐标或国内偏移坐标系的矢量数据在进入 Cesium 前统一重投影到 EPSG:4326。
 * 纯逻辑、零引擎依赖，供单测直接验证。
 */

import type { GeoJsonFeature, GeoJsonFeatureCollection, GeoJsonGeometry, LngLat } from '../../types';
import { SdkError } from '../../types/common';
import {
  bd09ToWgs84, gcj02ToWgs84, gcj02ToBd09, wgs84ToGcj02,
} from '../../shared/coord-transform';

const EARTH_RADIUS = 6378137.0;
const WEBMERCATOR_LIMIT = 20037508.342789244;
const MAX_MERCATOR_LAT = 85.0511287798066;

const CRS_ALIASES: Record<string, string> = {
  '4326': 'EPSG:4326', 'epsg:4326': 'EPSG:4326', 'crs:84': 'EPSG:4326', wgs84: 'EPSG:4326',
  '3857': 'EPSG:3857', 'epsg:3857': 'EPSG:3857', 'epsg:900913': 'EPSG:3857', 'epsg:3785': 'EPSG:3857',
  'epsg:102100': 'EPSG:3857', 'epsg:102113': 'EPSG:3857', google: 'EPSG:3857', webmercator: 'EPSG:3857',
  '4490': 'EPSG:4490', 'epsg:4490': 'EPSG:4490', cgcs2000: 'EPSG:4490',
  'gcj-02': 'GCJ-02', gcj02: 'GCJ-02',
  'bd-09': 'BD-09', bd09: 'BD-09',
};

/** 归一化 EPSG / OGC URN / HTTP CRS 标识；不支持或未识别返回 undefined */
export function normalizeCrs(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  let raw = String(value).trim();
  if (!raw) return undefined;
  raw = raw.replace(/^urn:ogc:def:crs:[^:]+::?/i, '')
    .replace(/^http:\/\/www\.opengis\.net\/def\/crs\//i, '')
    .replace(/^https?:\/\/[^\s,]*\/crs\//i, '')
    .replace(/\/$/, '');
  const last = raw.includes('/') ? raw.split('/').pop() ?? raw : raw;
  return CRS_ALIASES[last.toLowerCase()] ?? CRS_ALIASES[raw.toLowerCase()];
}

/** WebMercator 米 → WGS84 经纬度 */
export function webMercatorToWgs84(coord: LngLat): LngLat {
  return [
    (coord[0] * 180) / WEBMERCATOR_LIMIT,
    ((2 * Math.atan(Math.exp(coord[1] / EARTH_RADIUS)) - Math.PI / 2) * 180) / Math.PI,
  ];
}

/** WGS84 经纬度 → WebMercator 米 */
export function wgs84ToWebMercator(coord: LngLat): LngLat {
  const lat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, coord[1]));
  return [
    (coord[0] * WEBMERCATOR_LIMIT) / 180,
    EARTH_RADIUS * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
  ];
}

/** 二维坐标转换，保留第三维高度及后续字段 */
export function reprojectCoord(coord: number[], sourceCrs: string, targetCrs = 'EPSG:4326'): number[] {
  if (coord.length < 2) return [...coord];
  const from = normalizeCrs(sourceCrs);
  const to = normalizeCrs(targetCrs);
  if (!from || !to) {
    throw new SdkError('INVALID_CONFIG', `不支持的坐标系：${!from ? sourceCrs : targetCrs}`);
  }
  const horizontal: LngLat = [Number(coord[0]), Number(coord[1])];
  if (!Number.isFinite(horizontal[0]) || !Number.isFinite(horizontal[1])) return [...coord];
  let value = horizontal;
  if (from !== to) {
    // 先转到 WGS84
    if (from === 'EPSG:3857') value = webMercatorToWgs84(value);
    else if (from === 'GCJ-02') value = gcj02ToWgs84(value);
    else if (from === 'BD-09') value = bd09ToWgs84(value);
    // EPSG:4490 / CGCS2000 在 Web 展示精度下与 WGS84 等价
    if (to === 'EPSG:3857') value = wgs84ToWebMercator(value);
    else if (to === 'GCJ-02') value = wgs84ToGcj02(value);
    else if (to === 'BD-09') value = gcj02ToBd09(wgs84ToGcj02(value));
  }
  return [value[0], value[1], ...coord.slice(2)];
}

function mapCoordinates(value: unknown, fn: (coord: number[]) => number[]): unknown {
  if (!Array.isArray(value)) return value;
  if (typeof value[0] === 'number') return fn(value as number[]);
  return value.map((child) => mapCoordinates(child, fn));
}

/** GeoJSON 几何递归重投影 */
export function reprojectGeometry<T extends GeoJsonGeometry>(
  geometry: T,
  sourceCrs: string,
  targetCrs = 'EPSG:4326',
): T {
  if (!geometry || typeof geometry !== 'object') return geometry;
  if (geometry.type === 'GeometryCollection') {
    return {
      ...geometry,
      geometries: (geometry.geometries ?? []).map((g) => reprojectGeometry(g as GeoJsonGeometry, sourceCrs, targetCrs)),
    } as T;
  }
  return {
    ...geometry,
    coordinates: mapCoordinates(geometry.coordinates, (c) => reprojectCoord(c, sourceCrs, targetCrs)),
  } as T;
}

/** FeatureCollection / Feature / Geometry 统一重投影入口 */
export function reprojectGeoJson<T>(data: T, sourceCrs: string, targetCrs = 'EPSG:4326'): T {
  if (!data || typeof data !== 'object') return data;
  const obj = data as Record<string, unknown>;
  const crs = normalizeCrs(sourceCrs);
  if (!crs || crs === normalizeCrs(targetCrs)) return { ...obj, crs: undefined } as T;
  const { crs: _ignored, ...rest } = obj;
  if (obj.type === 'FeatureCollection') {
    return {
      ...rest,
      features: ((obj.features ?? []) as GeoJsonFeature[]).map((f) => reprojectGeoJson(f, sourceCrs, targetCrs)),
    } as T;
  }
  if (obj.type === 'Feature') {
    return {
      ...rest,
      geometry: obj.geometry
        ? reprojectGeometry(obj.geometry as GeoJsonGeometry, sourceCrs, targetCrs)
        : null,
    } as T;
  }
  if (typeof obj.type === 'string' && 'coordinates' in obj) {
    return reprojectGeometry(obj as unknown as GeoJsonGeometry, sourceCrs, targetCrs) as unknown as T;
  }
  return rest as T;
}

/** 从 GeoJSON crs 成员（旧版 name / link 形式）探测源坐标系 */
export function detectFeatureCrs(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const crs = (data as Record<string, unknown>).crs as Record<string, unknown> | string | undefined;
  if (typeof crs === 'string') return normalizeCrs(crs);
  if (!crs || typeof crs !== 'object') return undefined;
  const props = crs.properties as Record<string, unknown> | undefined;
  return normalizeCrs(props?.name ?? crs.href ?? crs.name);
}

/** 从图层参数探测源坐标系（crs / srsName / sourceCrs） */
export function detectParamCrs(params: Record<string, unknown> | undefined): string | undefined {
  if (!params) return undefined;
  return normalizeCrs(params.crs ?? params.sourceCrs ?? params.srsName ?? params.srs);
}

/** 归一化输出为纯 WGS84 FeatureCollection（供图层上图直接消费） */
export function toWgs84FeatureCollection(
  data: unknown,
  sourceCrs?: string,
): GeoJsonFeatureCollection {
  const obj = (data ?? {}) as Record<string, unknown>;
  let features: GeoJsonFeature[] = [];
  if (obj.type === 'FeatureCollection') features = ((obj.features ?? []) as GeoJsonFeature[]).map((f) => ({ ...f }));
  else if (obj.type === 'Feature') features = [{ ...(obj as unknown as GeoJsonFeature) }];
  else if (typeof obj.type === 'string' && 'coordinates' in obj) {
    features = [{ type: 'Feature', properties: {}, geometry: obj as unknown as GeoJsonGeometry }];
  }
  const crs = sourceCrs ?? detectFeatureCrs(obj);
  const normalized = crs ? reprojectGeoJson({ type: 'FeatureCollection', features }, crs) : { type: 'FeatureCollection', features };
  return normalized as GeoJsonFeatureCollection;
}
