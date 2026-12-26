/**
 * 高程采样器实现（零引擎依赖）：
 * 1. 合成 DEM：确定性多频起伏 + 局部山体，用于离线演示与单测
 * 2. Terrarium RGB 瓦片 DEM：按 XYZ 拉取并解码高程，带 LRU 缓存
 * 3. 规则 DEM 栅格：业务直接注入高程数组，双线性插值
 */

import { SdkError } from '../types/common';
import type {
  ElevationSampler,
  RasterElevationOptions,
  SyntheticElevationOptions,
  TerrariumElevationOptions,
} from '../types/terrain';
import type { LngLat } from '../types/common';

/** 地球平均半径（米） */
export const EARTH_RADIUS_M = 6371008.8;

/** 纬度每度米数（WGS84 近似） */
export function metersPerDegLat(lat: number): number {
  const phi = (lat * Math.PI) / 180;
  return 111132.92 - 559.82 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
}

/** 经度每度米数（WGS84 近似） */
export function metersPerDegLng(lat: number): number {
  const phi = (lat * Math.PI) / 180;
  return 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi);
}

/** 两经纬度点间的平面距离（米，局部切平面近似） */
export function planarDistance(a: LngLat, b: LngLat): number {
  const midLat = (a[1] + b[1]) / 2;
  const dx = (b[0] - a[0]) * metersPerDegLng(midLat);
  const dy = (b[1] - a[1]) * metersPerDegLat(midLat);
  return Math.hypot(dx, dy);
}

/** 沿方位角从起点推进 distance 米（局部平面近似） */
export function offsetByMeters(origin: LngLat, azimuthDeg: number, distanceMeters: number): LngLat {
  const rad = (azimuthDeg * Math.PI) / 180;
  const dx = Math.sin(rad) * distanceMeters;
  const dy = Math.cos(rad) * distanceMeters;
  return [
    origin[0] + dx / Math.max(1, metersPerDegLng(origin[1])),
    origin[1] + dy / metersPerDegLat(origin[1]),
  ];
}

/** 批量采样：优先使用 Provider 的 sampleBatch，否则串行调用 sample */
export async function sampleElevations(
  sampler: ElevationSampler,
  coords: readonly LngLat[],
): Promise<number[]> {
  if (sampler.sampleBatch) return sampler.sampleBatch(coords);
  const out: number[] = [];
  for (const [lng, lat] of coords) out.push(await sampler.sample(lng, lat));
  return out;
}

/** 内置合成 DEM：零外部依赖、确定性起伏，业务可替换为真实 DEM */
export function createSyntheticElevation(opts: SyntheticElevationOptions = {}): ElevationSampler {
  const base = opts.baseElevation ?? 0;
  const amp = opts.amplitude ?? 420;
  const center = opts.center;
  const peakRadius = opts.peakRadius ?? 0.06;
  const freq = opts.frequency ?? 0.012;
  const seed = opts.seed ?? 1;

  return {
    sample(lng: number, lat: number): number {
      const dx = center ? lng - center[0] : lng;
      const dy = center ? lat - center[1] : lat;
      const wave =
        0.42 * Math.sin(dx / freq + seed) * Math.cos((dy / freq) * 0.9 - seed * 0.7) +
        0.24 * Math.sin((dx + dy) / (freq * 2.3) + seed * 1.3) +
        0.14 * Math.cos(dx / (freq * 0.55) - dy / (freq * 0.7) + seed * 2.1);
      let peak = 0;
      if (center) {
        const r2 = (dx * dx + dy * dy) / (peakRadius * peakRadius);
        peak = 1.15 * Math.exp(-r2 * 1.8);
      }
      return base + amp * (0.5 + 0.5 * wave + peak);
    },
  };
}

/** Terrarium 编码解码：(R * 256 + G + B / 256) - 32768 */
export function decodeTerrarium(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

function lonLatToTile(lng: number, lat: number, z: number): { x: number; y: number; px: number; py: number } {
  const n = 2 ** z;
  const fx = ((lng + 180) / 360) * n;
  const latRad = Math.max(-85.05112878, Math.min(85.05112878, lat)) * (Math.PI / 180);
  const fy = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const x = Math.max(0, Math.min(n - 1, Math.floor(fx)));
  const y = Math.max(0, Math.min(n - 1, Math.floor(fy)));
  return {
    x,
    y,
    px: Math.max(0, Math.min(255, Math.floor((fx - x) * 256))),
    py: Math.max(0, Math.min(255, Math.floor((fy - y) * 256))),
  };
}

/** Terrarium XYZ 瓦片高程：urlTemplate 支持 {z}/{x}/{y} */
export function createTerrariumElevation(opts: TerrariumElevationOptions): ElevationSampler {
  const z = opts.zoom ?? 12;
  const cacheSize = opts.cacheSize ?? 64;
  const cache = new Map<string, Promise<Uint8ClampedArray>>();

  async function loadTile(x: number, y: number): Promise<Uint8ClampedArray> {
    const key = `${z}/${x}/${y}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const url = opts.urlTemplate.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
    const p = (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new SdkError('SERVICE_LOAD_FAILED', `DEM 瓦片加载失败 (${res.status})：${url}`);
      const blob = await res.blob();
      const bmp = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new SdkError('CAPABILITY_UNSUPPORTED', '当前环境不支持 Canvas 2D，无法解码 DEM 瓦片');
      ctx.drawImage(bmp, 0, 0, 256, 256);
      bmp.close?.();
      return ctx.getImageData(0, 0, 256, 256).data;
    })().catch((err: unknown) => {
      cache.delete(key);
      throw err;
    });
    cache.set(key, p);
    if (cache.size > cacheSize) cache.delete(cache.keys().next().value!);
    return p;
  }

  return {
    async sample(lng: number, lat: number): Promise<number> {
      const { x, y, px, py } = lonLatToTile(lng, lat, z);
      try {
        const data = await loadTile(x, y);
        const i = (py * 256 + px) * 4;
        return decodeTerrarium(data[i], data[i + 1], data[i + 2]);
      } catch (err) {
        if (typeof opts.fallbackElevation === 'number') return opts.fallbackElevation;
        throw err;
      }
    },
  };
}

/** 规则 DEM 栅格：行优先（north → south），双线性插值 */
export function createRasterElevation(opts: RasterElevationOptions): ElevationSampler {
  const [west, south, east, north] = opts.bounds;
  const { width, height, values } = opts;
  if (width < 2 || height < 2 || values.length < width * height) {
    throw new SdkError('INVALID_CONFIG', '栅格 DEM 尺寸与 values 长度不匹配');
  }
  const at = (c: number, r: number): number => values[r * width + c];

  return {
    sample(lng: number, lat: number): number {
      if (lng < west || lng > east || lat < south || lat > north) {
        if (typeof opts.noData === 'number') return opts.noData;
      }
      const fx = Math.max(0, Math.min(width - 1, ((lng - west) / (east - west)) * (width - 1)));
      const fy = Math.max(0, Math.min(height - 1, ((north - lat) / (north - south)) * (height - 1)));
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(width - 1, x0 + 1);
      const y1 = Math.min(height - 1, y0 + 1);
      const tx = fx - x0;
      const ty = fy - y0;
      const top = at(x0, y0) * (1 - tx) + at(x1, y0) * tx;
      const bottom = at(x0, y1) * (1 - tx) + at(x1, y1) * tx;
      return top * (1 - ty) + bottom * ty;
    },
  };
}
