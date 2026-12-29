/** WebMercator（EPSG:3857）与 WGS84 经纬度互转纯算法，零引擎依赖 */

import type { LngLat } from '../types/common';

const EARTH_RADIUS = 6378137;
const MAX_LAT = 85.05112878;

export function lonLatToMercator(coord: readonly number[]): [number, number] {
  const lng = Number(coord[0] ?? 0);
  const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, Number(coord[1] ?? 0)));
  return [
    EARTH_RADIUS * (lng * Math.PI) / 180,
    EARTH_RADIUS * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
  ];
}

export function mercatorToLonLat(coord: readonly number[]): LngLat {
  const x = Number(coord[0] ?? 0);
  const y = Number(coord[1] ?? 0);
  return [
    (x / EARTH_RADIUS) * (180 / Math.PI),
    (2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2) * (180 / Math.PI),
  ];
}
