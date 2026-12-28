/**
 * 地形/高程分析契约（D14–D18）：零引擎依赖
 *
 * 高程数据由业务通过 ElevationSampler 注入，SDK 仅定义采样接口与内置可演示实现；
 * 所有分析结果均携带 GeoJSON features 与分级图例，可直接上图或由业务自行消费。
 */

import type { Bounds, LngLat } from './common';
import type { GeoJsonFeatureCollection, LegendItem } from './analysis';
import type { StyleInput, StyleRuleFn } from './style';

/** 高程采样器：业务可实现自己的 DEM 服务（同步或异步） */
export interface ElevationSampler {
  /** 返回 [lng, lat] 处海拔（米） */
  sample(lng: number, lat: number): number | Promise<number>;
  /** 可选：批量采样优化，默认逐点调用 sample */
  sampleBatch?(coords: readonly LngLat[]): Promise<number[]>;
}

/** 内置合成 DEM 参数 */
export interface SyntheticElevationOptions {
  /** 基准海拔（米），默认 0 */
  baseElevation?: number;
  /** 起伏幅度（米），默认 420 */
  amplitude?: number;
  /** 地形中心 [lng, lat]，用于局部山体；不传则纯周期起伏 */
  center?: LngLat;
  /** 局部山体半径（度），默认 0.06 */
  peakRadius?: number;
  /** 噪声缩放（度），默认 0.012 */
  frequency?: number;
  /** 随机种子，默认 1 */
  seed?: number;
}

/** Terrarium RGB 编码瓦片 DEM（如 AWS Terrain Tiles） */
export interface TerrariumElevationOptions {
  /** 瓦片模板，支持 {z}/{x}/{y}，如 https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png */
  urlTemplate: string;
  /** 瓦片缩放级别，默认 12 */
  zoom?: number;
  /** 瓦片缓存容量，默认 64 */
  cacheSize?: number;
  /** 请求失败时的兜底海拔，默认 0；不传则抛错 */
  fallbackElevation?: number;
}

/** 规则 DEM 栅格（行优先，north → south） */
export interface RasterElevationOptions {
  bounds: Bounds;
  /** 列数（经度方向） */
  width: number;
  /** 行数（纬度方向） */
  height: number;
  /** 长度为 width * height 的高程数组（米） */
  values: readonly number[];
  /** 边缘之外返回的兜底海拔，默认取最近边缘值 */
  noData?: number;
}

/** 地形分析公共选项（区别于服务层 addTerrain 的 TerrainOptions） */
export interface TerrainAnalysisOptions {
  /** 高程采样器；缺省使用 page.map 注册的 Provider，再缺省内置合成 DEM */
  elevation?: ElevationSampler;
  /** 结果是否直接上图，默认 false（与 D 类其它分析一致） */
  addToMap?: boolean;
  /** addToMap 时的图层 id */
  id?: string;
  /** addToMap 时的图层名称 */
  name?: string;
  /** addToMap 时的图层样式 */
  style?: StyleInput | StyleRuleFn;
  onError?: (err: unknown) => void;
}

export interface ProfilePoint {
  /** 沿线累计距离（米） */
  distance: number;
  lng: number;
  lat: number;
  elevation: number;
  /** 与前一点的坡度（度，上坡为正） */
  slope: number;
}

export interface ProfileResult {
  type: 'profile';
  points: ProfilePoint[];
  lengthMeters: number;
  minElevation: number;
  maxElevation: number;
  avgElevation: number;
  totalGain: number;
  totalLoss: number;
  maxSlope: number;
  /** 3D 坐标 [lng, lat, elevation] 的 LineString 要素 */
  features: GeoJsonFeatureCollection;
  legend: LegendItem[];
  /** 叠加到地图后的结果标识 */
  layerId?: string;
}

export interface ProfileOptions extends TerrainAnalysisOptions {
  /** 重采样间距（米），默认 50；与 samples 二选一，samples 优先 */
  stepMeters?: number;
  /** 固定采样点数，默认 128 */
  samples?: number;
}

export interface LineOfSightSample {
  distance: number;
  lng: number;
  lat: number;
  /** 地面高程（米） */
  terrain: number;
  /** 视线高程（米，含观测/目标高度与地球曲率校正） */
  los: number;
  /** los - terrain，负值表示被遮挡 */
  clearance: number;
  visible: boolean;
}

export interface LineOfSightResult {
  type: 'lineOfSight';
  visible: boolean;
  distanceMeters: number;
  /** 最大遮挡量（米），通视时为 0 */
  maxBlockage: number;
  /** 首个遮挡点（若有） */
  blockedAt: {
    lng: number;
    lat: number;
    distance: number;
    elevation: number;
    los: number;
    blockage: number;
  } | null;
  samples: LineOfSightSample[];
  features: GeoJsonFeatureCollection;
  legend: LegendItem[];
  /** 叠加到地图后的结果标识 */
  layerId?: string;
}

export interface LineOfSightOptions extends TerrainAnalysisOptions {
  /** 观测点天线/站高（米），默认 2 */
  observerHeight?: number;
  /** 目标点高度（米），默认 0 */
  targetHeight?: number;
  /** 是否考虑地球曲率（等效地球半径系数），默认 true */
  earthCurvature?: boolean;
  /** 采样点数，默认 128 */
  samples?: number;
}

export interface FloodResult {
  type: 'floodSimulate';
  /** 水位（米） */
  waterLevel: number;
  totalCells: number;
  floodedCells: number;
  floodedAreaM2: number;
  maxDepth: number;
  avgDepth: number;
  floodRatio: number;
  /** 淹没栅格面要素，含 depth / elevation 属性 */
  features: GeoJsonFeatureCollection;
  legend: LegendItem[];
}

export interface FloodOptions extends TerrainAnalysisOptions {
  /** 网格列数，默认 40（上限 80） */
  cols?: number;
  /** 网格行数，默认 40（上限 80） */
  rows?: number;
  /** 水深分级断点（米），默认 [0.5, 1.5, 3, 5] */
  depthBreaks?: readonly number[];
  /** 分级配色，默认浅蓝→深蓝 */
  colors?: readonly string[];
}

export interface SlopeAspectResult {
  type: 'slopeAspect';
  totalCells: number;
  avgSlope: number;
  maxSlope: number;
  /** 主导坡向方位角（0=北，顺时针；无有效坡度时为 -1） */
  dominantAspect: number;
  /** 坡度分级面要素，含 slope / aspect / aspectDir / level 属性 */
  features: GeoJsonFeatureCollection;
  legend: LegendItem[];
}

export interface SlopeAspectOptions extends TerrainAnalysisOptions {
  /** 网格列数，默认 40（上限 80） */
  cols?: number;
  /** 网格行数，默认 40（上限 80） */
  rows?: number;
  /** 坡度分级断点（度），默认 [5, 15, 25, 35, 45] */
  slopeBreaks?: readonly number[];
  /** 分级配色，默认绿→黄→红 */
  colors?: readonly string[];
}

export interface SkylineRay {
  /** 方位角（0=北，顺时针，度） */
  azimuth: number;
  /** 该方向最大仰角（度） */
  maxElevationAngle: number;
  /** 达到最大仰角处的距离（米） */
  distance: number;
  /** 该点地面高程（米） */
  elevation: number;
  lng: number;
  lat: number;
}

export interface SkylineResult {
  type: 'skyline';
  origin: LngLat;
  observerElevation: number;
  rays: SkylineRay[];
  maxElevationAngle: number;
  minElevationAngle: number;
  avgElevationAngle: number;
  /** 从观测点射向各方位最高点的 LineString 要素，含 azimuth / elevationAngle 属性 */
  features: GeoJsonFeatureCollection;
  legend: LegendItem[];
}

export interface SkylineOptions extends TerrainAnalysisOptions {
  /** 观测者站高（米），默认 2 */
  observerHeight?: number;
  /** 方位角数量，默认 72（每 5°） */
  directions?: number;
  /** 最大视距（米），默认 5000 */
  maxDistance?: number;
  /** 沿射线采样间距（米），默认 100 */
  stepMeters?: number;
  /** 仰角分级颜色断点（度），默认 [0, 5, 12, 20] */
  angleBreaks?: readonly number[];
  /** 仰角分级配色 */
  angleColors?: readonly string[];
}
