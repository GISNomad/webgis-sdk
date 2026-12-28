/**
 * Cesium 地形分析与三维体渲染：
 * - createTerrainMesh：将 DEM 采样渲染为高程分带彩色地形面，让合成 DEM / 业务高程在椭球地球上可见
 * - createCutFillMesh：将挖/填方量渲染为红(挖)/绿(填)立体柱格，直观展示设计面与地形差
 */

import * as Cesium from 'cesium';
import type { Bounds, ElevationSampler } from '../../types';
import { toCartesian3 } from './cesium-utils';

export interface TerrainMeshHandle {
  primitive: Cesium.Primitive;
  remove(): void;
}

const ELEVATION_COLORS = [
  '#1e3a8a', '#1d4ed8', '#0ea5e9', '#14b8a6',
  '#22c55e', '#eab308', '#f97316', '#ef4444',
];

interface MeshBucket {
  positions: number[];
  indices: number[];
  color: Cesium.Color;
}

function buildPrimitive(
  viewer: Cesium.Viewer,
  buckets: MeshBucket[],
  opts: { translucent?: boolean; color?: Cesium.Color } = {},
): Cesium.Primitive {
  const instances = buckets.filter((b) => b.indices.length).map((b) => {
    const positions = new Float64Array(b.positions);
    const geometry = new Cesium.Geometry({
      attributes: {
        position: new Cesium.GeometryAttribute({
          componentDatatype: Cesium.ComponentDatatype.DOUBLE,
          componentsPerAttribute: 3,
          values: positions,
        }),
        normal: new Cesium.GeometryAttribute({
          componentDatatype: Cesium.ComponentDatatype.FLOAT,
          componentsPerAttribute: 3,
          values: Float32Array.from({ length: b.positions.length }, (_, i) => (i % 3 === 2 ? 1 : 0)),
        }),
      } as Cesium.GeometryAttributes,
      indices: new Uint32Array(b.indices),
      primitiveType: Cesium.PrimitiveType.TRIANGLES,
      boundingSphere: Cesium.BoundingSphere.fromVertices(positions),
    });
    return new Cesium.GeometryInstance({
      geometry,
      attributes: { color: Cesium.ColorGeometryInstanceAttribute.fromColor(b.color) },
    });
  });
  return viewer.scene.primitives.add(new Cesium.Primitive({
    geometryInstances: instances,
    appearance: new Cesium.PerInstanceColorAppearance({
      flat: true,
      translucent: opts.translucent ?? false,
    }),
    asynchronous: false,
  }));
}

function pushQuad(bucket: MeshBucket, a: Cesium.Cartesian3, b: Cesium.Cartesian3, c: Cesium.Cartesian3, d: Cesium.Cartesian3): void {
  const base = bucket.positions.length / 3;
  for (const p of [a, b, c, d]) bucket.positions.push(p.x, p.y, p.z);
  bucket.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** 将 DEM 采样渲染为高程分带彩色三维地形 */
export function createTerrainMesh(
  viewer: Cesium.Viewer,
  sampler: ElevationSampler,
  bounds: Bounds,
  opts: { cols?: number; rows?: number; opacity?: number; minHeight?: number; maxHeight?: number } = {},
): TerrainMeshHandle {
  const cols = Math.max(4, Math.min(80, opts.cols ?? 40));
  const rows = Math.max(4, Math.min(80, opts.rows ?? 30));
  const [west, south, east, north] = bounds;
  const grid: number[][] = [];
  let minH = Infinity;
  let maxH = -Infinity;
  for (let r = 0; r <= rows; r++) {
    const lat = south + ((north - south) * r) / rows;
    const row: number[] = [];
    for (let c = 0; c <= cols; c++) {
      const lng = west + ((east - west) * c) / cols;
      const raw = sampler.sample(lng, lat);
      const h = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
      row.push(h);
      minH = Math.min(minH, h);
      maxH = Math.max(maxH, h);
    }
    grid.push(row);
  }
  const lo = opts.minHeight ?? minH;
  const hi = opts.maxHeight ?? Math.max(lo + 1, maxH);
  const buckets: MeshBucket[] = ELEVATION_COLORS.map((hex) => ({
    positions: [], indices: [],
    color: Cesium.Color.fromCssColorString(hex).withAlpha(opts.opacity ?? 0.92),
  }));
  const colorOf = (h: number): MeshBucket => {
    const t = (h - lo) / (hi - lo);
    const idx = Math.max(0, Math.min(buckets.length - 1, Math.floor(t * buckets.length)));
    return buckets[idx];
  };
  for (let r = 0; r < rows; r++) {
    const lat0 = south + ((north - south) * r) / rows;
    const lat1 = south + ((north - south) * (r + 1)) / rows;
    for (let c = 0; c < cols; c++) {
      const lng0 = west + ((east - west) * c) / cols;
      const lng1 = west + ((east - west) * (c + 1)) / cols;
      const h00 = grid[r][c], h10 = grid[r][c + 1], h01 = grid[r + 1][c], h11 = grid[r + 1][c + 1];
      const bucket = colorOf((h00 + h10 + h01 + h11) / 4);
      pushQuad(
        bucket,
        toCartesian3([lng0, lat0], h00),
        toCartesian3([lng1, lat0], h10),
        toCartesian3([lng1, lat1], h11),
        toCartesian3([lng0, lat1], h01),
      );
    }
  }
  const primitive = buildPrimitive(viewer, buckets, { translucent: (opts.opacity ?? 0.92) < 1 });
  return { primitive, remove: () => { if (!viewer.isDestroyed()) viewer.scene.primitives.remove(primitive); } };
}

/** 将挖填方网格渲染为红(挖)/绿(填)的立体柱格 */
export function createCutFillMesh(
  viewer: Cesium.Viewer,
  bounds: Bounds,
  designHeight: number | ((lngRatio: number) => number),
  sampler: ElevationSampler,
  opts: { cols?: number; rows?: number; opacity?: number; minDiff?: number } = {},
): TerrainMeshHandle {
  const cols = Math.max(2, Math.min(32, opts.cols ?? 20));
  const rows = Math.max(2, Math.min(32, opts.rows ?? 16));
  const minDiff = opts.minDiff ?? 5;
  const [west, south, east, north] = bounds;
  const cut = { positions: [], indices: [], color: Cesium.Color.fromCssColorString('#ef4444').withAlpha(opts.opacity ?? 0.62) };
  const fill = { positions: [], indices: [], color: Cesium.Color.fromCssColorString('#22c55e').withAlpha(opts.opacity ?? 0.62) };
  for (let r = 0; r < rows; r++) {
    const lat0 = south + ((north - south) * r) / rows;
    const lat1 = south + ((north - south) * (r + 1)) / rows;
    for (let c = 0; c < cols; c++) {
      const lng0 = west + ((east - west) * c) / cols;
      const lng1 = west + ((east - west) * (c + 1)) / cols;
      const samples = [
        [lng0, lat0], [lng1, lat0], [lng1, lat1], [lng0, lat1],
      ] as const;
      const heights = samples.map(([lng, lat]) => {
        const raw = sampler.sample(lng, lat);
        return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
      });
      const avgTerrain = heights.reduce((a, b) => a + b, 0) / 4;
      const design = typeof designHeight === 'function'
        ? designHeight((c + 0.5) / cols)
        : designHeight;
      const diff = avgTerrain - design;
      if (Math.abs(diff) < minDiff) continue;
      const bucket = diff > 0 ? cut : fill;
      const top = samples.map((p) => toCartesian3([p[0], p[1]], design + 2));
      const bottom = samples.map((p, i) => toCartesian3([p[0], p[1]], heights[i] + 2));
      // 设计高程顶面
      pushQuad(bucket, top[0], top[1], top[2], top[3]);
      // 四个立面（地形 ↔ 设计面）
      for (let k = 0; k < 4; k++) {
        const n = (k + 1) % 4;
        pushQuad(bucket, bottom[k], bottom[n], top[n], top[k]);
      }
    }
  }
  const primitive = buildPrimitive(viewer, [cut, fill], { translucent: true });
  return { primitive, remove: () => { if (!viewer.isDestroyed()) viewer.scene.primitives.remove(primitive); } };
}

/** 将可视域可见网格渲染为高亮小面片 */
export function createViewshedMesh(
  viewer: Cesium.Viewer,
  cells: ReadonlyArray<{ lng: number; lat: number; height: number; visible: boolean }>,
  cellSize: number,
  color = '#2ed573',
): TerrainMeshHandle {
  const bucket: MeshBucket = {
    positions: [], indices: [],
    color: Cesium.Color.fromCssColorString(color).withAlpha(0.45),
  };
  const d = Math.max(5, cellSize) / 2;
  const dLat = d / 111320;
  for (const cell of cells) {
    if (!cell.visible) continue;
    const dLng = d / (111320 * Math.max(0.05, Math.cos((cell.lat * Math.PI) / 180)));
    const h = cell.height + 2;
    pushQuad(
      bucket,
      toCartesian3([cell.lng - dLng, cell.lat - dLat], h),
      toCartesian3([cell.lng + dLng, cell.lat - dLat], h),
      toCartesian3([cell.lng + dLng, cell.lat + dLat], h),
      toCartesian3([cell.lng - dLng, cell.lat + dLat], h),
    );
  }
  const primitive = buildPrimitive(viewer, [bucket], { translucent: true });
  return { primitive, remove: () => { if (!viewer.isDestroyed()) viewer.scene.primitives.remove(primitive); } };
}
