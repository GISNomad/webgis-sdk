/**
 * 地形/高程分析纯逻辑核心（D14–D18）：零引擎依赖
 * - computeProfile：沿 WKT 线/面外环等距采样地形剖面
 * - computeLineOfSight：通视分析（观测/目标高度、地球曲率校正、首个遮挡点）
 * - computeFloodSimulate：给定水位面淹没栅格模拟与水深分级
 * - computeSlopeAspect：Horn 3×3 差分坡度坡向与分级
 * - computeSkyline：全方位射线最大仰角天际线
 */

import type { Bounds, GeoJsonFeature, LngLat } from '../types/common';
import type { GeoJsonFeatureCollection, GeoJsonGeometry, GeoJsonInput, LegendItem } from '../types/analysis';
import type {
  ElevationSampler,
  FloodOptions,
  FloodResult,
  LineOfSightOptions,
  LineOfSightResult,
  LineOfSightSample,
  ProfileOptions,
  ProfilePoint,
  ProfileResult,
  SkylineOptions,
  SkylineResult,
  SlopeAspectOptions,
  SlopeAspectResult,
} from '../types/terrain';
import {
  EARTH_RADIUS_M,
  metersPerDegLat,
  metersPerDegLng,
  offsetByMeters,
  planarDistance,
  sampleElevations,
} from './elevation-sampler';
import { collectPositions } from './geometry-analysis';

export const DEFAULT_SLOPE_BREAKS = [5, 15, 25, 35, 45] as const;
export const DEFAULT_SLOPE_COLORS = ['#22c55e', '#84cc16', '#eab308', '#f97316', '#ef4444', '#991b1b'] as const;
export const DEFAULT_FLOOD_BREAKS = [0.5, 1.5, 3, 5] as const;
export const DEFAULT_FLOOD_COLORS = ['#bae6fd', '#7dd3fc', '#38bdf8', '#0284c7', '#1e3a8a'] as const;
export const DEFAULT_ANGLE_BREAKS = [0, 5, 12, 20] as const;
export const DEFAULT_ANGLE_COLORS = ['#94a3b8', '#38bdf8', '#f59e0b', '#ef4444', '#7c3aed'] as const;

const ASPECT_NAMES = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'] as const;

function fc(features: GeoJsonFeature[]): GeoJsonFeatureCollection {
  return { type: 'FeatureCollection', features };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function round(v: number, digits = 2): number {
  const p = 10 ** digits;
  return Math.round(v * p) / p;
}

/** 分级返回等级与颜色 */
export function gradeValue(
  value: number,
  breaks: readonly number[],
  colors: readonly string[],
): { level: number; color: string } {
  let level = 0;
  while (level < breaks.length && value >= breaks[level]) level += 1;
  return { level, color: colors[Math.min(level, colors.length - 1)] ?? '#2563eb' };
}

/** 分级断点 → 图例项 */
export function buildBreakLegend(
  title: string,
  breaks: readonly number[],
  colors: readonly string[],
  unit = '',
  shape: LegendItem['shape'] = 'fill',
): LegendItem[] {
  const labels: string[] = [];
  if (breaks.length === 0) labels.push(title);
  else {
    labels.push(`< ${breaks[0]}${unit}`);
    for (let i = 1; i < breaks.length; i += 1) labels.push(`${breaks[i - 1]}–${breaks[i]}${unit}`);
    labels.push(`≥ ${breaks[breaks.length - 1]}${unit}`);
  }
  return labels.map((label, i) => ({
    label,
    color: colors[Math.min(i, colors.length - 1)] ?? '#2563eb',
    shape,
  }));
}

function geometryBounds(g: GeoJsonGeometry): Bounds {
  const pts = collectPositions(g);
  if (!pts.length) return [0, 0, 0, 0];
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const [lng, lat] of pts) {
    if (lng < west) west = lng;
    if (lat < south) south = lat;
    if (lng > east) east = lng;
    if (lat > north) north = lat;
  }
  return [west, south, east, north];
}

function firstLineCoords(g: GeoJsonGeometry): LngLat[] {
  if (g.type === 'LineString') return (g.coordinates as LngLat[]).map((c) => [c[0], c[1]]);
  if (g.type === 'MultiLineString') {
    const lines = (g.coordinates as LngLat[][]).map((line) => line.map((c) => [c[0], c[1]] as LngLat));
    return lines.sort((a, b) => polylineLength(b) - polylineLength(a))[0] ?? [];
  }
  if (g.type === 'Polygon') {
    const ring = (g.coordinates as LngLat[][])[0] ?? [];
    return ring.map((c) => [c[0], c[1]]);
  }
  if (g.type === 'MultiPolygon') {
    const ring = ((g.coordinates as LngLat[][][])[0] ?? [])[0] ?? [];
    return ring.map((c) => [c[0], c[1]]);
  }
  return [];
}

function polylineLength(coords: readonly LngLat[]): number {
  let sum = 0;
  for (let i = 1; i < coords.length; i += 1) sum += planarDistance(coords[i - 1], coords[i]);
  return sum;
}

function resamplePolyline(coords: readonly LngLat[], stepMeters: number, samples?: number): LngLat[] {
  if (coords.length < 2) return coords.map((c) => [c[0], c[1]]);
  const cum = [0];
  for (let i = 1; i < coords.length; i += 1) cum.push(cum[i - 1] + planarDistance(coords[i - 1], coords[i]));
  const total = cum[cum.length - 1];
  if (total <= 0) return [coords[0]];
  const n = samples !== undefined
    ? clamp(Math.round(samples), 2, 2048)
    : clamp(Math.ceil(total / Math.max(1, stepMeters)) + 1, 2, 2048);
  const out: LngLat[] = [];
  let seg = 1;
  for (let i = 0; i < n; i += 1) {
    const target = (total * i) / (n - 1);
    while (seg < cum.length - 1 && cum[seg] < target) seg += 1;
    const prev = cum[seg - 1];
    const span = cum[seg] - prev;
    const t = span > 0 ? (target - prev) / span : 0;
    out.push([
      coords[seg - 1][0] + (coords[seg][0] - coords[seg - 1][0]) * t,
      coords[seg - 1][1] + (coords[seg][1] - coords[seg - 1][1]) * t,
    ]);
  }
  return out;
}

function normalizeGeometryInput(input: GeoJsonInput | readonly LngLat[]): GeoJsonGeometry {
  if (Array.isArray(input) && typeof input[0] === 'number') {
    return { type: 'LineString', coordinates: input as unknown as LngLat[] };
  }
  if (Array.isArray(input)) {
    return { type: 'LineString', coordinates: input as unknown as LngLat[] };
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('{')) return JSON.parse(trimmed) as GeoJsonGeometry;
    // 轻量 WKT 解析（LINESTRING / POLYGON / MULTILINESTRING / POINT），避免依赖 OL
    const m = /^\s*(LINESTRING|MULTILINESTRING|POLYGON|POINT)\s*(?:ZM?|M)?\s*\(([\s\S]*)\)\s*$/i.exec(trimmed);
    if (!m) return { type: 'LineString', coordinates: [] };
    const kind = m[1].toUpperCase();
    const body = m[2];
    const nums = body.match(/-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g)?.map(Number) ?? [];
    const pairs: LngLat[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pairs.push([nums[i], nums[i + 1]]);
    if (kind === 'POINT') return { type: 'Point', coordinates: pairs[0] ?? [0, 0] };
    if (kind === 'LINESTRING') return { type: 'LineString', coordinates: pairs };
    if (kind === 'POLYGON') return { type: 'Polygon', coordinates: [pairs] };
    return { type: 'MultiLineString', coordinates: [pairs] };
  }
  const obj = input as Record<string, unknown>;
  if (obj.type === 'Feature') return normalizeGeometryInput(obj.geometry as GeoJsonInput);
  if (obj.type === 'FeatureCollection') {
    const feats = (obj.features ?? []) as Array<{ geometry?: GeoJsonGeometry }>;
    return feats[0]?.geometry ?? { type: 'LineString', coordinates: [] };
  }
  return obj as unknown as GeoJsonGeometry;
}

/** D15 地形剖面 */
export async function computeProfile(
  input: GeoJsonInput | readonly LngLat[],
  sampler: ElevationSampler,
  opts: ProfileOptions = {},
): Promise<ProfileResult> {
  const coords = firstLineCoords(normalizeGeometryInput(input));
  if (coords.length < 2) throw new Error('地形剖面需要至少两个点的线或面几何');
  const sampled = resamplePolyline(coords, opts.stepMeters ?? 50, opts.samples);
  const elevs = await sampleElevations(sampler, sampled);
  const points: ProfilePoint[] = [];
  let distance = 0, min = Infinity, max = -Infinity, sum = 0, gain = 0, loss = 0, maxSlope = 0;
  for (let i = 0; i < sampled.length; i += 1) {
    if (i > 0) distance += planarDistance(sampled[i - 1], sampled[i]);
    const elevation = elevs[i];
    const delta = i > 0 ? elevation - elevs[i - 1] : 0;
    const segDist = i > 0 ? planarDistance(sampled[i - 1], sampled[i]) : 0;
    const slope = segDist > 0 ? (Math.atan(delta / segDist) * 180) / Math.PI : 0;
    if (delta > 0) gain += delta;
    else loss -= delta;
    min = Math.min(min, elevation);
    max = Math.max(max, elevation);
    sum += elevation;
    maxSlope = Math.max(maxSlope, Math.abs(slope));
    points.push({
      distance: round(distance, 1),
      lng: round(sampled[i][0], 6),
      lat: round(sampled[i][1], 6),
      elevation: round(elevation, 2),
      slope: round(slope, 2),
    });
  }
  const features = fc([{
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: sampled.map((c, i) => [c[0], c[1], round(elevs[i], 2)]) },
    properties: {
      kind: 'profile', color: '#2563eb', lengthMeters: round(distance, 1),
      minElevation: round(min, 2), maxElevation: round(max, 2),
      totalGain: round(gain, 2), totalLoss: round(loss, 2),
    },
  }]);
  return {
    type: 'profile',
    points,
    lengthMeters: round(distance, 1),
    minElevation: round(min, 2),
    maxElevation: round(max, 2),
    avgElevation: round(sum / points.length, 2),
    totalGain: round(gain, 2),
    totalLoss: round(loss, 2),
    maxSlope: round(maxSlope, 2),
    features,
    legend: [
      { label: `最低 ${round(min, 0)} m`, color: '#38bdf8', shape: 'line' },
      { label: `最高 ${round(max, 0)} m`, color: '#ef4444', shape: 'line' },
    ],
  };
}

/** D14 通视分析 */
export async function computeLineOfSight(
  from: LngLat,
  to: LngLat,
  sampler: ElevationSampler,
  opts: LineOfSightOptions = {},
): Promise<LineOfSightResult> {
  const n = clamp(Math.round(opts.samples ?? 128), 2, 2048);
  const totalDistance = planarDistance(from, to);
  if (totalDistance <= 0) throw new Error('通视分析起点与终点不能重合');
  const coords: LngLat[] = [];
  for (let i = 0; i < n; i += 1) {
    const t = i / (n - 1);
    coords.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
  }
  const elevs = await sampleElevations(sampler, coords);
  const obs = elevs[0] + (opts.observerHeight ?? 2);
  const target = elevs[n - 1] + (opts.targetHeight ?? 0);
  const curvature = opts.earthCurvature !== false;
  const samples: LineOfSightSample[] = [];
  let minClearance = Infinity;
  let blockedAt: LineOfSightResult['blockedAt'] = null;
  let maxBlockage = 0;

  for (let i = 0; i < n; i += 1) {
    const d = (totalDistance * i) / (n - 1);
    const bend = curvature ? (d * (totalDistance - d)) / (2 * EARTH_RADIUS_M) : 0;
    const los = obs + (target - obs) * (i / (n - 1)) + bend;
    const terrain = elevs[i];
    const clearance = los - terrain;
    const visible = clearance >= 0;
    if (clearance < minClearance) minClearance = clearance;
    if (!visible && !blockedAt) {
      blockedAt = {
        lng: round(coords[i][0], 6), lat: round(coords[i][1], 6),
        distance: round(d, 1), elevation: round(terrain, 2),
        los: round(los, 2), blockage: round(-clearance, 2),
      };
    }
    if (clearance < 0) maxBlockage = Math.max(maxBlockage, -clearance);
    samples.push({
      distance: round(d, 1), lng: round(coords[i][0], 6), lat: round(coords[i][1], 6),
      terrain: round(terrain, 2), los: round(los, 2),
      clearance: round(clearance, 2), visible,
    });
  }
  const visible = maxBlockage === 0;
  const features: GeoJsonFeature[] = [{
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: coords.map((c) => [c[0], c[1]]) },
    properties: {
      kind: 'sight-line', color: visible ? '#16a34a' : '#dc2626',
      visible, distanceMeters: round(totalDistance, 1), maxBlockage: round(maxBlockage, 2),
    },
  }];
  if (blockedAt) {
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [blockedAt.lng, blockedAt.lat] },
      properties: { kind: 'blocker', color: '#dc2626', ...blockedAt },
    });
  }
  return {
    type: 'lineOfSight',
    visible,
    distanceMeters: round(totalDistance, 1),
    maxBlockage: round(maxBlockage, 2),
    blockedAt,
    samples,
    features: fc(features),
    legend: [
      { label: visible ? '通视' : '被遮挡', color: visible ? '#22c55e' : '#ef4444', shape: 'line' },
      ...(blockedAt ? [{ label: `首遮挡 +${blockedAt.blockage}m`, color: '#ef4444', shape: 'circle' as const }] : []),
    ],
  };
}

function gridCells(g: GeoJsonGeometry, cols: number, rows: number): {
  bounds: Bounds; cols: number; rows: number; centers: LngLat[]; cellLng: number; cellLat: number;
} {
  const [west, south, east, north] = geometryBounds(g);
  const c = clamp(Math.round(cols), 2, 80);
  const r = clamp(Math.round(rows), 2, 80);
  const cellLng = (east - west) / c;
  const cellLat = (north - south) / r;
  const centers: LngLat[] = [];
  for (let row = 0; row < r; row += 1) {
    for (let col = 0; col < c; col += 1) {
      centers.push([west + (col + 0.5) * cellLng, south + (row + 0.5) * cellLat]);
    }
  }
  return { bounds: [west, south, east, north], cols: c, rows: r, centers, cellLng, cellLat };
}

function cellPolygon(west: number, south: number, cellLng: number, cellLat: number, col: number, row: number): LngLat[] {
  const x0 = west + col * cellLng;
  const y0 = south + row * cellLat;
  const x1 = x0 + cellLng;
  const y1 = y0 + cellLat;
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
}

/** D16 淹没模拟 */
export async function computeFloodSimulate(
  input: GeoJsonInput | readonly LngLat[],
  waterLevel: number,
  sampler: ElevationSampler,
  opts: FloodOptions = {},
): Promise<FloodResult> {
  const g = normalizeGeometryInput(input);
  const grid = gridCells(g, opts.cols ?? 40, opts.rows ?? 40);
  const elevs = await sampleElevations(sampler, grid.centers);
  const breaks = opts.depthBreaks ?? DEFAULT_FLOOD_BREAKS;
  const colors = opts.colors ?? DEFAULT_FLOOD_COLORS;
  const [west, south] = grid.bounds;
  const midLat = (grid.bounds[1] + grid.bounds[3]) / 2;
  const cellArea = Math.abs(grid.cellLng * metersPerDegLng(midLat) * grid.cellLat * metersPerDegLat(midLat));
  const features: GeoJsonFeature[] = [];
  let flooded = 0, maxDepth = 0, depthSum = 0;

  for (let i = 0; i < elevs.length; i += 1) {
    const depth = waterLevel - elevs[i];
    if (depth <= 0) continue;
    flooded += 1;
    maxDepth = Math.max(maxDepth, depth);
    depthSum += depth;
    const col = i % grid.cols;
    const row = Math.floor(i / grid.cols);
    const { level, color } = gradeValue(depth, breaks, colors);
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [cellPolygon(west, south, grid.cellLng, grid.cellLat, col, row)] },
      properties: {
        kind: 'flood', depth: round(depth, 2), elevation: round(elevs[i], 2),
        waterLevel: round(waterLevel, 2), level, color,
      },
    });
  }
  return {
    type: 'floodSimulate',
    waterLevel,
    totalCells: elevs.length,
    floodedCells: flooded,
    floodedAreaM2: round(flooded * cellArea, 1),
    maxDepth: round(maxDepth, 2),
    avgDepth: flooded ? round(depthSum / flooded, 2) : 0,
    floodRatio: round(flooded / Math.max(1, elevs.length), 4),
    features: fc(features),
    legend: buildBreakLegend('水深', breaks, colors, ' m'),
  };
}

/** D17 坡度坡向（Horn 3×3 差分） */
export async function computeSlopeAspect(
  input: GeoJsonInput | readonly LngLat[],
  sampler: ElevationSampler,
  opts: SlopeAspectOptions = {},
): Promise<SlopeAspectResult> {
  const g = normalizeGeometryInput(input);
  const grid = gridCells(g, Math.max(3, opts.cols ?? 40), Math.max(3, opts.rows ?? 40));
  const { cols, rows, bounds } = grid;
  const [west, south, east, north] = bounds;
  const dLng = (east - west) / cols;
  const dLat = (north - south) / rows;
  const midLat = (south + north) / 2;
  const cellW = Math.max(1e-6, dLng * metersPerDegLng(midLat));
  const cellH = Math.max(1e-6, dLat * metersPerDegLat(midLat));

  const padCenters: LngLat[] = [];
  for (let r = -1; r <= rows; r += 1) {
    for (let c = -1; c <= cols; c += 1) {
      padCenters.push([west + (c + 0.5) * dLng, south + (r + 0.5) * dLat]);
    }
  }
  const elevs = await sampleElevations(sampler, padCenters);
  const stride = cols + 2;
  const at = (r: number, c: number): number => elevs[(r + 1) * stride + (c + 1)] ?? 0;
  const breaks = opts.slopeBreaks ?? DEFAULT_SLOPE_BREAKS;
  const colors = opts.colors ?? DEFAULT_SLOPE_COLORS;
  const features: GeoJsonFeature[] = [];
  const aspectCounts = new Array<number>(8).fill(0);
  let slopeSum = 0, maxSlope = 0, validForAspect = 0;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const z1 = at(r - 1, c - 1), z2 = at(r - 1, c), z3 = at(r - 1, c + 1);
      const z4 = at(r, c - 1), z6 = at(r, c + 1);
      const z7 = at(r + 1, c - 1), z8 = at(r + 1, c), z9 = at(r + 1, c + 1);
      const dzdx = ((z3 + 2 * z6 + z9) - (z1 + 2 * z4 + z7)) / (8 * cellW);
      // padCenters 行号递增为北向（lat 增大），故 dz/dy = (北 - 南) / (8 * cellH)
      const dzdy = ((z7 + 2 * z8 + z9) - (z1 + 2 * z2 + z3)) / (8 * cellH);
      const slope = (Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI;
      // 下坡方向 (-dzdx, -dzdy)，方位角从北顺时针
      const aspect = (Math.atan2(-dzdx, -dzdy) * 180 / Math.PI + 360) % 360;
      const aspectDir = ASPECT_NAMES[Math.round(aspect / 45) % 8];
      const { level, color } = gradeValue(slope, breaks, colors);
      slopeSum += slope;
      maxSlope = Math.max(maxSlope, slope);
      if (slope > 5) {
        aspectCounts[Math.round(aspect / 45) % 8] += 1;
        validForAspect += 1;
      }
      features.push({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [cellPolygon(west, south, dLng, dLat, c, r)] },
        properties: {
          kind: 'slopeAspect', slope: round(slope, 2), aspect: round(aspect, 1),
          aspectDir, level, color,
        },
      });
    }
  }
  const dominantIndex = validForAspect ? aspectCounts.indexOf(Math.max(...aspectCounts)) : -1;
  return {
    type: 'slopeAspect',
    totalCells: rows * cols,
    avgSlope: round(slopeSum / Math.max(1, rows * cols), 2),
    maxSlope: round(maxSlope, 2),
    dominantAspect: dominantIndex >= 0 ? dominantIndex * 45 : -1,
    features: fc(features),
    legend: buildBreakLegend('坡度', breaks, colors, '°'),
  };
}

/** D18 天际线分析 */
export async function computeSkyline(
  origin: LngLat,
  sampler: ElevationSampler,
  opts: SkylineOptions = {},
): Promise<SkylineResult> {
  const directions = clamp(Math.round(opts.directions ?? 72), 8, 360);
  const maxDistance = Math.max(100, opts.maxDistance ?? 5000);
  const step = Math.max(10, opts.stepMeters ?? 100);
  const steps = clamp(Math.floor(maxDistance / step), 1, 512);
  const observerElevation = await sampler.sample(origin[0], origin[1]);
  const obsHeight = observerElevation + (opts.observerHeight ?? 2);
  const breaks = opts.angleBreaks ?? DEFAULT_ANGLE_BREAKS;
  const colors = opts.angleColors ?? DEFAULT_ANGLE_COLORS;

  const coords: LngLat[] = [];
  for (let d = 0; d < directions; d += 1) {
    const azimuth = (360 * d) / directions;
    for (let s = 1; s <= steps; s += 1) {
      coords.push(offsetByMeters(origin, azimuth, (maxDistance * s) / steps));
    }
  }
  const elevs = await sampleElevations(sampler, coords);
  const rays: SkylineResult['rays'] = [];
  const features: GeoJsonFeature[] = [];
  let maxAngle = -Infinity, minAngle = Infinity, angleSum = 0;

  for (let d = 0; d < directions; d += 1) {
    const azimuth = round((360 * d) / directions, 2);
    let best = -Infinity;
    let bestIdx = 0;
    for (let s = 0; s < steps; s += 1) {
      const dist = (maxDistance * (s + 1)) / steps;
      const elev = elevs[d * steps + s];
      const angle = (Math.atan2(elev - obsHeight, dist) * 180) / Math.PI;
      if (angle > best) {
        best = angle;
        bestIdx = d * steps + s;
      }
    }
    const dist = (maxDistance * (bestIdx % steps + 1)) / steps;
    const coord = coords[bestIdx];
    const elevation = elevs[bestIdx];
    const { level, color } = gradeValue(best, breaks, colors);
    maxAngle = Math.max(maxAngle, best);
    minAngle = Math.min(minAngle, best);
    angleSum += best;
    rays.push({
      azimuth, maxElevationAngle: round(best, 2),
      distance: round(dist, 1), elevation: round(elevation, 2),
      lng: round(coord[0], 6), lat: round(coord[1], 6),
    });
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [origin, [coord[0], coord[1]]] },
      properties: { kind: 'skyline-ray', azimuth, elevationAngle: round(best, 2), elevation: round(elevation, 2), level, color },
    });
  }
  return {
    type: 'skyline',
    origin,
    observerElevation: round(observerElevation, 2),
    rays,
    maxElevationAngle: round(maxAngle, 2),
    minElevationAngle: round(minAngle, 2),
    avgElevationAngle: round(angleSum / directions, 2),
    features: fc(features),
    legend: buildBreakLegend('仰角', breaks, colors, '°', 'line'),
  };
}
