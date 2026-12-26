/**
 * D14–D18 地形/高程分析 OL 引擎桥接：
 * 将纯逻辑结果转换为引擎可发布的 GeoJSON 与分级样式，高程数据由宿主 Provider 注入
 */

import type { LngLat } from '../../types/common';
import type { GeoJsonFeatureCollection, GeoJsonGeometry, GeoJsonInput, LegendItem } from '../../types/analysis';
import type { StyleRuleFn } from '../../types/style';
import type {
  ElevationSampler,
  FloodOptions,
  FloodResult,
  LineOfSightOptions,
  LineOfSightResult,
  ProfileOptions,
  ProfileResult,
  SkylineOptions,
  SkylineResult,
  SlopeAspectOptions,
  SlopeAspectResult,
  TerrainAnalysisOptions,
} from '../../types/terrain';
import {
  computeFloodSimulate,
  computeLineOfSight,
  computeProfile,
  computeSkyline,
  computeSlopeAspect,
} from '../../shared/terrain-core';
import { createSyntheticElevation } from '../../shared/elevation-sampler';

export interface TerrainHost {
  /** 当前注册的高程采样器 */
  readonly elevation: ElevationSampler;
  /** 将 GeoJSON 输入解析为 EPSG:4326 几何 */
  parseGeometry(input: GeoJsonInput): GeoJsonGeometry;
  /** 发布分析结果（按需上图、发 analysis 事件、写入图例） */
  publishTerrainResult(
    result: { features: GeoJsonFeatureCollection; legend: LegendItem[] },
    opts: TerrainAnalysisOptions,
    type: string,
  ): void;
}

/** 按要素 color / kind 属性着色的默认分级样式 */
export function terrainFeatureStyle(): StyleRuleFn {
  return (f) => {
    const p = f.properties ?? {};
    const color = String(p.color ?? '#2563eb');
    const kind = String(p.kind ?? '');
    if (kind === 'blocker') {
      return { type: 'circle', circleColor: color, circleRadius: 7, circleStrokeColor: '#ffffff', circleStrokeWidth: 2 };
    }
    if (kind === 'sight-line') {
      return { type: 'line', lineColor: color, lineWidth: 3 };
    }
    if (kind === 'skyline-ray') {
      return { type: 'line', lineColor: color, lineWidth: 1.6, opacity: 0.75 };
    }
    if (kind === 'profile') {
      return { type: 'line', lineColor: color, lineWidth: 3 };
    }
    return { type: 'fill', fillColor: color, fillOutlineColor: 'rgba(255,255,255,0.35)', opacity: 0.72 };
  };
}

export function createTerrainApi(host: TerrainHost) {
  const samplerOf = (opts: TerrainAnalysisOptions): ElevationSampler =>
    opts.elevation ?? host.elevation ?? createSyntheticElevation();

  async function wrapError<T extends { features: GeoJsonFeatureCollection; legend: LegendItem[] }>(
    opts: TerrainAnalysisOptions,
    type: string,
    task: () => Promise<T>,
  ): Promise<T> {
    try {
      const result = await task();
      host.publishTerrainResult(result, opts, type);
      return result;
    } catch (err) {
      opts.onError?.(err);
      throw err;
    }
  }

  return {
    /** D14 通视分析 */
    lineOfSight(from: LngLat, to: LngLat, opts: LineOfSightOptions = {}): Promise<LineOfSightResult> {
      return wrapError(opts, 'lineOfSight', () => computeLineOfSight(from, to, samplerOf(opts), opts));
    },
    /** D15 地形剖面 */
    profile(wkt: GeoJsonInput, opts: ProfileOptions = {}): Promise<ProfileResult> {
      return wrapError(opts, 'profile', () => computeProfile(host.parseGeometry(wkt), samplerOf(opts), opts));
    },
    /** D16 淹没模拟 */
    floodSimulate(wkt: GeoJsonInput, height: number, opts: FloodOptions = {}): Promise<FloodResult> {
      return wrapError(opts, 'floodSimulate', () => computeFloodSimulate(host.parseGeometry(wkt), height, samplerOf(opts), opts));
    },
    /** D17 坡度坡向 */
    slopeAspect(wkt: GeoJsonInput, opts: SlopeAspectOptions = {}): Promise<SlopeAspectResult> {
      return wrapError(opts, 'slopeAspect', () => computeSlopeAspect(host.parseGeometry(wkt), samplerOf(opts), opts));
    },
    /** D18 天际线分析 */
    skyline(lng: number, lat: number, opts: SkylineOptions = {}): Promise<SkylineResult> {
      return wrapError(opts, 'skyline', () => computeSkyline([lng, lat], samplerOf(opts), opts));
    },
  };
}
