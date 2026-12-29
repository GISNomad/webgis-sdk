/**
 * 大数据可视化图层契约
 * 非底图引擎，叠加在任意底图上的 WebGL 渲染层（deck.gl / ），通过入参 map 实例接入。
 */

import type { Bounds, EventHandler, LngLat } from './common';

export interface DeckLayerOptions {
  id?: string;
  /** 图层容器，默认覆盖在 map 视口上 */
  container?: HTMLElement;
  /** 是否使用设备像素比 */
  useDevicePixels?: boolean;
  /** 叠加层指针事件：默认 none，保证底图交互不被遮挡；开启后可接收 deck.gl 拾取 */
  pointerEvents?: 'auto' | 'none';
  /** 图层不透明度 0~1 */
  opacity?: number;
  /** 是否可拾取 */
  pickable?: boolean;
  /** z-index（DOM 层叠） */
  zIndex?: number;
  /** 同底图视图同步（缩放/平移/旋转） */
  syncView?: boolean;
}

export interface DeckLayerHandle {
  readonly id: string;
  readonly deck: unknown;
  getLayer(id: string): unknown;
  setProps(props: Record<string, unknown>): void;
  redraw(): void;
  remove(): void;
}

export interface DeckDataRecord {
  position?: LngLat | [number, number, number];
  source?: LngLat | [number, number, number];
  target?: LngLat | [number, number, number];
  path?: Array<LngLat | [number, number, number]>;
  polygon?: Array<LngLat | [number, number, number]> | Array<Array<LngLat | [number, number, number]>>;
  coordinates?: unknown;
  geometry?: unknown;
  timestamp?: number;
  [key: string]: unknown;
}

export type DeckDataInput = DeckDataRecord[] | string | { type: string; features?: unknown[]; [key: string]: unknown };

export interface DeckCommonLayerOptions {
  id?: string;
  opacity?: number;
  pickable?: boolean;
  visible?: boolean;
  /** 颜色访问器或静态色 */
  getColor?: unknown;
  /** 半径/宽度访问器或数值 */
  getSize?: unknown;
  /** 高度（米） */
  getElevation?: unknown;
  /** 文本访问器 */
  getText?: unknown;
  /** 图标 URL */
  iconUrl?: string;
  /** 高亮色 */
  highlightColor?: [number, number, number, number] | string;
 /** 鼠标悬停回调 */
  onHover?: EventHandler;
 /** 点击回调 */
  onClick?: EventHandler;
 /** OD 弧线模式 */
  odMode?: boolean;
 /** 流动动画时长（毫秒，） */
  animationDuration?: number;
 /** 轨迹时间戳字段 */
  getTimestamp?: unknown;
 /** 拉伸 3D 柱 */
  extruded?: boolean;
 /** 网格/六边形聚合 */
  gridSize?: number;
 /** 形状类型映射 */
  shape?: string;
  [key: string]: unknown;
}

export interface L7LayerOptions extends DeckCommonLayerOptions {
 /** 图层类型：point / line / polygon / heatmap / grid / hexbin / arc */
  type: 'point' | 'line' | 'polygon' | 'heatmap' | 'grid' | 'hexbin' | 'arc' | string;
}

export interface DeckPickInfo {
  object: unknown;
  index?: number;
  layerId?: string;
  coordinate?: LngLat;
  pixel?: [number, number];
  lngLat?: LngLat;
}

export interface DeckTileLayerOptions extends DeckCommonLayerOptions {
  /** MVT / GeoJSON / raster */
  dataType?: 'mvt' | 'geojson' | 'raster';
  minZoom?: number;
  maxZoom?: number;
  bounds?: Bounds;
}
