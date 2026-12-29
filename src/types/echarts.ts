/**
 * ECharts 与地图引擎联动的共享契约
 * ECharts 为可选 peer 依赖：未调用 addEchartsLayer 时不会引入 echarts 包
 */

/** 地理坐标系名称：option.series[].coordinateSystem 设为 'wgsGeo' 即随地图视图联动 */
export const WGS_GEO_COORDINATE_SYSTEM = 'wgsGeo';

/** 最小 ECharts 命名空间约束，兼容 echarts 全量包与 echarts/core 按需注册实例 */
export interface EchartsLike {
  init(dom: HTMLElement, theme?: string | object | null, opts?: Record<string, unknown>): EchartsInstanceLike;
  registerCoordinateSystem(type: string, creator: unknown): void;
}

export interface EchartsInstanceLike {
  setOption(option: Record<string, unknown>, opts?: Record<string, unknown>): unknown;
  resize(opts?: Record<string, unknown>): unknown;
  isDisposed?(): boolean;
  dispose(): void;
  getDataURL?(opts?: Record<string, unknown>): string;
  getDom?(): HTMLElement;
  on?(eventName: string, handler: (...args: unknown[]) => void): unknown;
  off?(eventName: string, handler: (...args: unknown[]) => void): unknown;
}

/** 引擎提供的经纬度 ↔ 容器像素投影器 */
export interface EchartsGeoConverter {
  lonLatToPixel(lon: number, lat: number, height?: number): [number, number] | undefined;
  pixelToLonLat(x: number, y: number): [number, number] | undefined;
  viewSize(): [number, number];
  /** 可选的视图快照：平移/缩放过程可用 CSS 变换跟随，避免逐帧整图重绘 */
  viewSnapshot?(): { center: [number, number]; zoom: number } | undefined;
}

export interface EchartsLayerOptions {
  /** 图层 id，省略时自动生成 */
  id?: string;
  /** 注入 ECharts 实例（如 echarts 全量包或 echarts/core）；省略时按需动态 import('echarts') */
  echarts?: EchartsLike;
  /** 叠加层 DOM 容器，省略时自动挂到地图视口 */
  container?: HTMLElement;
  /** z-index，默认 10（高于地图画布、低于弹窗/工具条） */
  zIndex?: number;
  /** 是否允许 ECharts 接管鼠标事件（如 tooltip / 点击图元）；默认 false，保证地图可拖动 */
  interactive?: boolean;
  /** 地图视图变化时自动重投影并重绘，默认 true */
  followMap?: boolean;
  /** Cesium 三维贴地高度（米）；与 clampToGround 二选一 */
  height?: number;
  /** Cesium 贴地采样（有地形时贴地，无地形等价于 height=0），默认 true */
  clampToGround?: boolean;
  /** 自定义坐标系名称，默认 'wgsGeo'；同一页面多实例自动分配唯一名称 */
  coordinateSystem?: string;
  /** 初始化后的回调 */
  onReady?: (handle: EchartsGeoOverlay) => void;
}

export interface EchartsGeoOverlay {
  readonly id: string;
  readonly coordinateSystem: string;
  readonly element: HTMLElement;
  readonly chart: EchartsInstanceLike;
  /** 更新 ECharts option（自动将 series.coordinateSystem === 'wgsGeo' 改写为本实例坐标系） */
  setOption(option: Record<string, unknown>, opts?: Record<string, unknown>): void;
  /** 地图视图变化时跟随；force=true 时强制重新投影并重绘（用于 moveend / zoomend） */
  redraw(force?: boolean): void;
  setVisible(visible: boolean): void;
  getDataURL(opts?: Record<string, unknown>): string;
  destroy(): void;
}
