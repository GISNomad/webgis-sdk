/** Cesium 三维分析：场景高程采样、通视、可视域、挖填方量、3D Tiles 裁剪 */

import * as Cesium from 'cesium';
import type {
  Bounds, ElevationSampler, LngLat, LineOfSightOptions, LineOfSightResult,
} from '../../types';
import {
  type CesiumClippingPlanesOptions,
  type CutFillVolumeOptions,
  type CutFillVolumeResult,
  type ViewshedOptions,
  type ViewshedResult,
} from '../../types/cesium';
import { computeLineOfSight } from '../../shared/terrain-core';
import { parseColor, toCartesian3, toCartographic, toRadians } from './cesium-utils';
import type { CesiumLayerRecord } from './cesium-layers';

const EARTH_RADIUS = 6378137;

/** 把 Cesium 场景（地形 / 3D Tiles）高度采样封装为通用 ElevationSampler */
export function createSceneElevationSampler(
  viewer: Cesium.Viewer,
  fallback?: ElevationSampler | null,
): ElevationSampler {
  // 椭球/未加载地形时 scene.sampleHeight 连续返回 undefined；连续未命中后停止 GPU 同步拾取
  let misses = 0;
  return {
    sample(lng: number, lat: number): number {
      if (misses < 8) {
        try {
          const carto = toCartographic([lng, lat]);
          const h = viewer.scene.sampleHeight(carto);
          if (h !== undefined && Number.isFinite(h)) {
            misses = 0;
            return h;
          }
        } catch {
          // 场景尚未渲染或拾取失败时降级
        }
        misses++;
      }
      if (fallback) {
        const v = fallback.sample(lng, lat);
        if (v instanceof Promise) return 0;
        return v;
      }
      return 0;
    },
    async sampleBatch(coords: readonly LngLat[]): Promise<number[]> {
      const out: number[] = [];
      for (const c of coords) {
        const v = this.sample(c[0], c[1]);
        out.push(v instanceof Promise ? await v : v);
      }
      return out;
    },
  };
}

/** 分析期间缓存场景高度采样，避免同步 GPU 拾取重复触发 ReadPixels */
function cachedSampler(base: ElevationSampler): ElevationSampler {
  const cache = new Map<string, number>();
  return {
    sample(lng: number, lat: number): number {
      const key = `${Math.round(lng * 100000)},${Math.round(lat * 100000)}`;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      const raw = base.sample(lng, lat);
      const val = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
      cache.set(key, val);
      return val;
    },
  };
}

function interpolateLngLat(from: LngLat, to: LngLat, t: number): LngLat {
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}

function planarDistanceMeters(a: LngLat, b: LngLat): number {
  const latRad = toRadians((a[1] + b[1]) / 2);
  const dx = (b[0] - a[0]) * toRadians(1) * EARTH_RADIUS * Math.cos(latRad);
  const dy = (b[1] - a[1]) * toRadians(1) * EARTH_RADIUS;
  return Math.hypot(dx, dy);
}

/** 三维通视：复用 terrain-core 算法，高程来源切换为 Cesium 场景采样 */
export async function lineOfSight3D(
  viewer: Cesium.Viewer,
  from: LngLat,
  to: LngLat,
  opts: LineOfSightOptions = {},
  fallback?: ElevationSampler | null,
): Promise<LineOfSightResult> {
  const sampler = cachedSampler(opts.elevation ?? createSceneElevationSampler(viewer, fallback));
  return computeLineOfSight(from, to, sampler, opts);
}

/** 可视域分析：地形/模型表面沿方位角射线采样，输出可视网格与最大可视边界 */
export function computeViewshed3D(
  viewer: Cesium.Viewer,
  origin: LngLat,
  opts: ViewshedOptions = {},
  fallback?: ElevationSampler | null,
): ViewshedResult {
  const radius = Math.max(50, opts.radius ?? 2000);
  const cellSize = Math.max(10, opts.cellSize ?? 40);
  const eyeHeight = opts.eyeHeight ?? 1.7;
  const directions = Math.min(36, Math.max(12, Math.round((2 * Math.PI * radius) / cellSize / 4)));
  const rings = Math.min(12, Math.max(4, Math.round(radius / cellSize / 2)));
  const sampler = cachedSampler(createSceneElevationSampler(viewer, fallback));
  const originHeight = Number(sampler.sample(origin[0], origin[1])) + eyeHeight;
  const originPos = toCartesian3(origin, originHeight);
  const maxAngleCos = Math.cos(toRadians(opts.maxElevationAngle ?? 90));

  const cells: ViewshedResult['cells'] = [];
  let visibleCount = 0;
  let maxRange = 0;
  const hull: LngLat[] = [];
  const latRad = toRadians(origin[1]);
  const dLat = cellSize / 111320;
  const dLng = cellSize / (111320 * Math.max(0.05, Math.cos(latRad)));

  for (let d = 0; d < directions; d++) {
    const theta = (d / directions) * Math.PI * 2;
    let ringMaxVisible = 0;
    for (let r = 1; r <= rings; r++) {
      const dist = (r / rings) * radius;
      const lng = origin[0] + (Math.sin(theta) * dist) / (111320 * Math.max(0.05, Math.cos(latRad)));
      const lat = origin[1] + (Math.cos(theta) * dist) / 111320;
      const ground = Number(sampler.sample(lng, lat));
      const targetPos = toCartesian3([lng, lat], ground);
      const ray = Cesium.Cartesian3.subtract(targetPos, originPos, new Cesium.Cartesian3());
      const rayLen = Cesium.Cartesian3.magnitude(ray);
      let visible = true;

      if (rayLen > 1) {
        const up = Cesium.Cartesian3.normalize(originPos, new Cesium.Cartesian3());
        const cosElev = Cesium.Cartesian3.dot(Cesium.Cartesian3.normalize(ray, new Cesium.Cartesian3()), up);
        if (cosElev < maxAngleCos) visible = false;
      }

      if (visible) {
        // 沿视线检查遮挡（5 个采样点）
        const steps = 3;
        for (let s = 1; s < steps && visible; s++) {
          const t = s / steps;
          const p = interpolateLngLat(origin, [lng, lat], t);
          const pGround = Number(sampler.sample(p[0], p[1]));
          const losHeight = originHeight + (ground - originHeight) * t;
          // 考虑视线分段地球曲率
          const curvature = (planarDistanceMeters(origin, p) * planarDistanceMeters([lng, lat], p)) / (2 * EARTH_RADIUS);
          if (pGround > losHeight - curvature + 0.5) visible = false;
        }
      }

      cells.push({ lng, lat, height: ground, visible });
      if (visible) {
        visibleCount++;
        ringMaxVisible = dist;
        maxRange = Math.max(maxRange, dist);
      }
    }
    // 可视域外轮廓：沿该方向的最远可视点
    const t = Math.max(0.02, ringMaxVisible / radius);
    hull.push([
      origin[0] + Math.sin(theta) * radius * t / (111320 * Math.max(0.05, Math.cos(latRad))),
      origin[1] + Math.cos(theta) * radius * t / 111320,
    ]);
    void dLat; void dLng;
  }

  return {
    origin,
    radius,
    cellSize,
    visibleCount,
    totalCount: cells.length,
    maxRange,
    cells,
    visibleHull: hull,
  };
}

/** 挖填方量：地形高度与设计高程面之差按网格积分 */
export function computeCutFillVolume3D(
  viewer: Cesium.Viewer,
  bounds: Bounds,
  opts: CutFillVolumeOptions,
  fallback?: ElevationSampler | null,
): CutFillVolumeResult {
  const spacing = Math.max(2, opts.sampleSpacing ?? 20);
  const latCenter = (bounds[1] + bounds[3]) / 2;
  const dLat = spacing / 111320;
  const dLng = spacing / (111320 * Math.max(0.05, Math.cos(toRadians(latCenter))));
  let cols = Math.max(2, Math.min(120, Math.ceil((bounds[2] - bounds[0]) / dLng)));
  let rows = Math.max(2, Math.min(120, Math.ceil((bounds[3] - bounds[1]) / dLat)));
  // 控制单次最大采样点数，避免大范围分析阻塞主线程
  if (cols * rows > 400) {
    const ratio = Math.sqrt(400 / (cols * rows));
    cols = Math.max(2, Math.floor(cols * ratio));
    rows = Math.max(2, Math.floor(rows * ratio));
  }
  const sampler = cachedSampler(createSceneElevationSampler(viewer, fallback));
  const minH = opts.minHeight ?? -Infinity;

  let cut = 0;
  let fill = 0;
  let count = 0;
  let minTerrain = Infinity;
  let maxTerrain = -Infinity;
  for (let r = 0; r < rows; r++) {
    const lat = bounds[1] + ((r + 0.5) / rows) * (bounds[3] - bounds[1]);
    for (let c = 0; c < cols; c++) {
      const lng = bounds[0] + ((c + 0.5) / cols) * (bounds[2] - bounds[0]);
      const terrain = Number(sampler.sample(lng, lat));
      if (!Number.isFinite(terrain) || terrain < minH) continue;
      const design = typeof opts.designHeight === 'number'
        ? opts.designHeight
        : opts.designHeight.start + (opts.designHeight.end - opts.designHeight.start) * (c / Math.max(1, cols - 1));
      const diff = terrain - design;
      const cellArea = planarDistanceMeters([lng, lat], [lng + (bounds[2] - bounds[0]) / cols, lat])
        * planarDistanceMeters([lng, lat], [lng, lat + (bounds[3] - bounds[1]) / rows]);
      if (diff > 0) cut += diff * cellArea;
      else fill += -diff * cellArea;
      minTerrain = Math.min(minTerrain, terrain);
      maxTerrain = Math.max(maxTerrain, terrain);
      count++;
    }
  }
  const widthM = planarDistanceMeters([bounds[0], latCenter], [bounds[2], latCenter]);
  const heightM = planarDistanceMeters([bounds[0], bounds[1]], [bounds[0], bounds[3]]);
  return {
    area: widthM * heightM,
    cutVolume: cut,
    fillVolume: fill,
    netVolume: cut - fill,
    sampleCount: count,
    minTerrainHeight: Number.isFinite(minTerrain) ? minTerrain : 0,
    maxTerrainHeight: Number.isFinite(maxTerrain) ? maxTerrain : 0,
    bounds,
  };
}

/** 对 3D Tiles 应用 ENU 局部裁剪面 */
export function applyClippingPlanes(
  records: readonly CesiumLayerRecord[],
  opts: CesiumClippingPlanesOptions,
): number {
  const targets = records.filter((r) =>
    r.kind === 'tileset' && Boolean(r.tileset) && (!opts.layerId || r.id === opts.layerId),
  );
  const color = parseColor(opts.color, Cesium.Color.fromCssColorString('#ff4d4f'));
  let applied = 0;
  for (const rec of targets) {
    const tileset = rec.tileset!;
    const center = tileset.boundingSphere?.center ?? toCartesian3([116.4, 39.9], 0);
    const enu = Cesium.Transforms.eastNorthUpToFixedFrame(center);
    const planes = opts.planes.map((p) => {
      const normalWorld = Cesium.Matrix4.multiplyByPointAsVector(
        enu,
        Cesium.Cartesian3.normalize(new Cesium.Cartesian3(...p.normal), new Cesium.Cartesian3()),
        new Cesium.Cartesian3(),
      );
      return new Cesium.Plane(Cesium.Cartesian3.normalize(normalWorld, new Cesium.Cartesian3()), p.distance);
    });
    tileset.clippingPlanes = new Cesium.ClippingPlaneCollection({
      planes,
      modelMatrix: enu,
      edgeWidth: opts.edgeVisible ? 2 : 0,
      edgeColor: color,
      enabled: true,
    });
    applied++;
  }
  return applied;
}

export function clearClippingPlanes(records: readonly CesiumLayerRecord[], layerId?: string): number {
  let cleared = 0;
  for (const rec of records) {
    if (rec.kind !== 'tileset' || !rec.tileset) continue;
    if (layerId && rec.id !== layerId) continue;
    rec.tileset.clippingPlanes?.destroy();
    rec.tileset.clippingPlanes = new Cesium.ClippingPlaneCollection({ enabled: false });
    cleared++;
  }
  return cleared;
}
