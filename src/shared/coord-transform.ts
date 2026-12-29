/**
 * 坐标转换与格式化（shared/* 纯逻辑，零引擎依赖）
 * 供状态栏 cursorCoord.crs / format 与 分析复用
 */

import type { LngLat } from '../types';

const PI = Math.PI;
const A = 6378245.0; // 克拉索夫斯基椭球长半轴
const EE = 0.00669342162296594323;

function outOfChina(lng: number, lat: number): boolean {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x: number, y: number): number {
  let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3;
  ret += ((20 * Math.sin(y * PI) + 40 * Math.sin((y / 3) * PI)) * 2) / 3;
  ret += ((160 * Math.sin((y / 12) * PI) + 320 * Math.sin((y * PI) / 30)) * 2) / 3;
  return ret;
}

function transformLng(x: number, y: number): number {
  let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3;
  ret += ((20 * Math.sin(x * PI) + 40 * Math.sin((x / 3) * PI)) * 2) / 3;
  ret += ((150 * Math.sin((x / 12) * PI) + 300 * Math.sin((x / 30) * PI)) * 2) / 3;
  return ret;
}

/** WGS84(EPSG:4326) → GCJ-02 */
export function wgs84ToGcj02(coord: LngLat): LngLat {
  const [lng, lat] = coord;
  if (outOfChina(lng, lat)) return [lng, lat];
  let dLat = transformLat(lng - 105, lat - 35);
  let dLng = transformLng(lng - 105, lat - 35);
  const radLat = (lat / 180) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180) / ((A / sqrtMagic) * Math.cos(radLat) * PI);
  return [lng + dLng, lat + dLat];
}

/** GCJ-02 → BD-09 */
export function gcj02ToBd09(coord: LngLat): LngLat {
  const [lng, lat] = coord;
  const x = lng + 0.0065;
  const y = lat + 0.006;
  const z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * PI * 3000 / 180);
  const theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * PI * 3000 / 180);
  return [z * Math.cos(theta), z * Math.sin(theta)];
}

/** GCJ-02 → WGS84（迭代反解，国内公里级偏移收敛到厘米级） */
export function gcj02ToWgs84(coord: LngLat): LngLat {
  const [lng, lat] = coord;
  if (outOfChina(lng, lat)) return [lng, lat];
  let wgs: LngLat = [lng, lat];
  for (let i = 0; i < 8; i++) {
    const shifted = wgs84ToGcj02(wgs);
    wgs = [wgs[0] + (lng - shifted[0]), wgs[1] + (lat - shifted[1])];
    if (Math.abs(lng - shifted[0]) < 1e-8 && Math.abs(lat - shifted[1]) < 1e-8) break;
  }
  return wgs;
}

/** BD-09 → GCJ-02（对本文件 gcj02ToBd09 精确迭代反解） */
export function bd09ToGcj02(coord: LngLat): LngLat {
  const [bdLng, bdLat] = coord;
  const z = Math.hypot(bdLng, bdLat);
  const theta = Math.atan2(bdLat, bdLng);
  let x = bdLng;
  let y = bdLat;
  for (let i = 0; i < 4; i++) {
    const r = z + 0.00002 * Math.sin((y * PI * 3000) / 180);
    const phi = theta + 0.000003 * Math.cos((x * PI * 3000) / 180);
    x = r * Math.cos(phi);
    y = r * Math.sin(phi);
  }
  return [x - 0.0065, y - 0.006];
}

/** BD-09 → WGS84 */
export function bd09ToWgs84(coord: LngLat): LngLat {
  return gcj02ToWgs84(bd09ToGcj02(coord));
}

/** WGS84 → 目标坐标系（状态栏展示用） */
export function transformCoord(coord: LngLat, crs: 'EPSG:4326' | 'GCJ-02' | 'BD-09' | 'CGCS2000'): LngLat {
  if (crs === 'GCJ-02') return wgs84ToGcj02(coord);
  if (crs === 'BD-09') return gcj02ToBd09(wgs84ToGcj02(coord));
  return coord; // EPSG:4326 与 CGCS2000 在 Web 展示精度下等价
}

/** 十进制度 → 度分秒 */
export function toDms(value: number, isLat: boolean, precision = 2): string {
  const hemi = isLat ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W';
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = ((minFloat - min) * 60).toFixed(precision);
  return `${deg}°${String(min).padStart(2, '0')}′${sec.padStart(precision + 3, '0')}″${hemi}`;
}

/** WGS84 → UTM（WGS84 椭球，返回带号、东距、北距） */
export function toUtm(coord: LngLat): { zone: number; hemisphere: 'N' | 'S'; easting: number; northing: number } {
  const [lng, lat] = coord;
  const zone = Math.floor((lng + 180) / 6) + 1;
  const hemisphere = lat >= 0 ? 'N' : 'S';
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const k0 = 0.9996;
  const radLng = (lng * PI) / 180;
  const radLat = (lat * PI) / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(radLat) ** 2);
  const T = Math.tan(radLat) ** 2;
  const C = ep2 * Math.cos(radLat) ** 2;
  const A = Math.cos(radLat) * (radLng - (((zone - 1) * 6 - 180 + 3) * PI) / 180);
  const M = a * (
    (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * radLat
    - ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * radLat)
    + ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * radLat)
    - ((35 * e2 ** 3) / 3072) * Math.sin(6 * radLat)
  );
  const easting = k0 * N * (
    A + ((1 - T + C) * A ** 3) / 6 + ((5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5) / 120
  ) + 500000;
  let northing = k0 * (
    M + N * Math.tan(radLat) * (
      A ** 2 / 2 + ((5 - T + 9 * C + 4 * C ** 2) * A ** 4) / 24
      + ((61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6) / 720
    )
  );
  if (hemisphere === 'S') northing += 10000000;
  return { zone, hemisphere, easting, northing };
}

/** 按配置格式化鼠标坐标展示文本 */
export function formatCursorCoord(
  coord: LngLat,
  opts: {
    format?: 'decimal' | 'dms' | 'utm';
    precision?: number;
    crs?: 'EPSG:4326' | 'GCJ-02' | 'BD-09' | 'CGCS2000';
    showLabel?: boolean;
  } = {},
): string {
  const precision = opts.precision ?? 6;
  const crs = opts.crs ?? 'EPSG:4326';
  const [lng, lat] = transformCoord(coord, crs);
  if (opts.format === 'utm') {
    const u = toUtm([lng, lat]);
    return `${u.zone}${u.hemisphere} ${u.easting.toFixed(precision >= 3 ? 1 : 0)} m E, ${u.northing.toFixed(precision >= 3 ? 1 : 0)} m N`;
  }
  if (opts.format === 'dms') {
    const dmsPrecision = Math.min(2, Math.max(0, precision - 4));
    const text = `${toDms(lng, false, dmsPrecision)}, ${toDms(lat, true, dmsPrecision)}`;
    return opts.showLabel ? `经度 ${toDms(lng, false, dmsPrecision)}  纬度 ${toDms(lat, true, dmsPrecision)}` : text;
  }
  return opts.showLabel
    ? `经度 ${lng.toFixed(precision)}°, 纬度 ${lat.toFixed(precision)}°`
    : `${lng.toFixed(precision)}, ${lat.toFixed(precision)}`;
}
