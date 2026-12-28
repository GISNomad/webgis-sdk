/** Cesium 三维引擎专有契约（不影响 OL / core 入口） */

import type { Bounds, LngLat } from './common';
import type { ElevationSampler } from './terrain';

/** Cesium 引擎初始化选项 */
export interface CesiumEngineOptions {
  /** Cesium 静态资源根路径（Assets / Widgets / Workers / ThirdParty 所在目录） */
  cesiumBaseUrl?: string;
  /** Cesium Ion access token；不传则使用宿主全局配置 */
  ionToken?: string;
  /** 是否开启默认椭球地形或 URL 地形，默认椭球 */
  terrain?: boolean | { url: string; headers?: Record<string, string> };
  /** 传给 Cesium.Viewer 的额外选项 */
  viewerOptions?: Record<string, unknown>;
  /** 初始相机高度（米），与 view.zoom 互斥时优先使用 height */
  cameraHeight?: number;
}

/** 相机状态快照 */
export interface CesiumCameraState {
  center: LngLat;
  height: number;
  heading: number;
  pitch: number;
  roll: number;
}

/** 可视域分析选项 */
export interface ViewshedOptions {
  /** 高程采样半径（米），默认 2000 */
  radius?: number;
  /** 网格分辨率（米），默认 40 */
  cellSize?: number;
  /** 观察者眼高（米），默认 1.7 */
  eyeHeight?: number;
  /** 最大可视仰角（度），默认 90 */
  maxElevationAngle?: number;
  /** 命中地形/模型时是否把可视区域绘制到地图，默认 true */
  addToMap?: boolean;
  /** 可视区域填充色（CSS 颜色），默认 rgba(46, 213, 115, 0.45) */
  color?: string;
  /** 叠加结果图层标识，便于后续清除 */
  id?: string;
}

export interface ViewshedCell {
  lng: number;
  lat: number;
  height: number;
  visible: boolean;
}

export interface ViewshedResult {
  origin: LngLat;
  radius: number;
  cellSize: number;
  visibleCount: number;
  totalCount: number;
  maxRange: number;
  cells: ViewshedCell[];
  /** 可视边界轮廓（经纬度环） */
  visibleHull: LngLat[];
  /** 已上图图层 id */
  layerId?: string;
}

/** 挖填方量计算选项 */
export interface CutFillVolumeOptions {
  /** 设计高程面（米）或按起止高程线性坡面 */
  designHeight: number | { start: number; end: number };
  /** 采样间距（米），默认 20 */
  sampleSpacing?: number;
  /** 下限高程（米），低于该值不参与统计 */
  minHeight?: number;
  addToMap?: boolean;
  /** 高程采样器，缺省使用引擎注入的 DEM 或场景高程 */
  elevation?: ElevationSampler;
  /** 叠加结果图层标识，便于后续清除 */
  id?: string;
}

export interface CutFillVolumeResult {
  area: number;
  cutVolume: number;
  fillVolume: number;
  netVolume: number;
  sampleCount: number;
  minTerrainHeight: number;
  maxTerrainHeight: number;
  bounds: Bounds;
  /** 叠加到地图后的结果标识 */
  layerId?: string;
}

/** 3D Tiles 裁剪面选项（法线朝外，裁剪掉正半空间） */
export interface CesiumClippingPlanesOptions {
  /** 裁剪面集合：[{ normal: [x, y, z], distance: number }]，法线为 ENU 局部坐标 */
  planes: Array<{ normal: [number, number, number]; distance: number }>;
  /** 是否显示裁剪面边框，默认 false */
  edgeVisible?: boolean;
  /** 裁剪面颜色，默认 '#ff4d4f' */
  color?: string;
  /** 应用到的图层 id；不传则应用于全部 3D Tiles */
  layerId?: string;
}

/** 3D Tiles 压平选项 */
export interface CesiumFlattenOptions {
  /** 压平目标高程（米） */
  height: number;
  /** 压平区域（EPSG:4326 四至） */
  bounds?: Bounds;
  layerId?: string;
}

/** Cesium 引擎能力矩阵 */
export interface CesiumCapabilityEntry {
  supported: boolean;
  note?: string;
}

export type CesiumCapabilityMatrix = Record<string, CesiumCapabilityEntry>;
