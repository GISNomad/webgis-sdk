/**
 * 能力类型契约：几何分析、专题图、图层操作
 * 零引擎依赖，纯类型定义
 */

import type { GeoJsonFeature, LngLat } from './common';
import type { StyleInput, StyleRuleFn } from './style';

export type GeoJsonGeometry = NonNullable<GeoJsonFeature['geometry']>;
export type GeoJsonInput = string | GeoJsonGeometry | GeoJsonFeature | Record<string, unknown>;
export type GeoJsonFeatureCollection = {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
};

/** 分析 opts 公共项 */
export interface AnalysisOptions {
  /** 参与分析的图层 id 列表；缺省为全部含矢量源的已注册图层 */
  layerIds?: readonly string[];
  /** 分析结果是否直接上图，默认 false */
  addToMap?: boolean;
  /** addToMap 时的图层 id */
  id?: string;
  /** addToMap 时的图层名称 */
  name?: string;
  /** addToMap 时的图层样式 */
  style?: StyleInput | StyleRuleFn;
}

export interface BufferOptions extends AnalysisOptions {
  /** 默认 kilometers，支持 turf 距离单位 */
  units?: 'meters' | 'kilometers' | 'miles' | 'nauticalmiles' | 'degrees' | 'radians' | 'inches' | 'yards' | 'feet';
  /** 缓冲圆弧分段数，默认 16 */
  steps?: number;
  onSuccess?: (result: GeoJsonFeatureCollection) => void;
  onError?: (err: unknown) => void;
}

export interface SpatialQueryOptions {
  /** 参与查询的图层 id 列表；缺省为全部矢量图层 */
  layerIds?: readonly string[];
  /** 圆选半径单位，默认 meters */
  units?: 'meters' | 'kilometers' | 'miles' | 'nauticalmiles' | 'degrees';
  /** 圆选分段数，默认 64 */
  steps?: number;
}

export interface NearestPointResult {
  feature: GeoJsonFeature;
  /** 距离，单位与 opts.units 一致（默认 kilometers） */
  distance: number;
  /** 最近点坐标 [lng, lat] */
  coordinates: LngLat;
  layerId?: string;
}

export interface NearestPointOptions {
  units?: 'meters' | 'kilometers' | 'miles' | 'nauticalmiles' | 'degrees';
  /** features 为图层 id 数组时，用于读取要素的引擎图层集合 */
  layerIds?: readonly string[];
}

export interface GeometryOpOptions extends AnalysisOptions {
  onSuccess?: (result: GeoJsonFeatureCollection) => void;
  onError?: (err: unknown) => void;
}

// ---------- 专题图 ----------

export interface HeatmapOptions {
  id?: string;
  name?: string;
  /** 权重属性名或取值函数，缺省等权 */
  weightField?: string | ((properties: Record<string, unknown>) => number);
  radius?: number;
  blur?: number;
  gradient?: readonly string[];
  intensity?: number;
  opacity?: number;
  visible?: boolean;
  zIndex?: number;
  minZoom?: number;
  maxZoom?: number;
}

export interface ClusterOptions {
  id?: string;
  name?: string;
  /** 聚合像素距离，默认 50 */
  distance?: number;
  /** 最小聚合间距 */
  minDistance?: number;
  /** 最大缩放级别（超过后不聚合），默认 16 */
  maxZoom?: number;
  /** 聚合点样式（覆盖默认） */
  style?: StyleInput | StyleRuleFn;
  /** 聚合数量文本颜色/半径 */
  radius?: number;
  color?: string;
  textColor?: string;
  opacity?: number;
  visible?: boolean;
  zIndex?: number;
}

export interface ChoroplethOptions {
  id?: string;
  name?: string;
  /** 分级断点数组（升序），如 [10, 50, 100]；缺省按分位数自动分 5 级 */
  breaks?: readonly number[];
  /** 分级数（breaks 缺省时生效），默认 5 */
  classes?: number;
  /** 分级配色，默认 5 级蓝渐变 */
  colors?: readonly string[];
  /** 无值/空值区域填充色 */
  noDataColor?: string;
  /** 描边色 */
  outlineColor?: string;
  /** 面填充透明度，默认 0.75 */
  fillOpacity?: number;
  /** 生成图例标题 */
  legendTitle?: string;
  opacity?: number;
  visible?: boolean;
  zIndex?: number;
  onSuccess?: (result: { id: string; legend: LegendItem[] }) => void;
}

export interface LegendItem {
  label: string;
  color: string;
  /** 图例图形类型 */
  shape: 'circle' | 'line' | 'fill' | 'gradient';
  /** 分级区间 [min, max]（可选） */
  range?: readonly [number, number];
  /** 图例备注 */
  note?: string;
}

// ---------- 图层操作 ----------

export type LayerBlendMode =
  | 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten'
  | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light'
  | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity';

export interface LayerSwitchOption {
  id: string;
  name: string;
  def: import('./map-page').LayerDef;
}

export interface LayerSwitchConfig {
  /** 初始激活的底图 id */
  active?: string;
  options: readonly LayerSwitchOption[];
  /** 可选：挂载切换器 DOM 按钮组；不传则只返回控制器 */
  container?: HTMLElement;
  onChange?: (id: string) => void;
}

export interface LayerSwitchController {
  readonly active: string;
  setActive(id: string): void;
  getActive(): string;
  getOptions(): readonly LayerSwitchOption[];
  destroy(): void;
}

export interface LayerGroupHandle {
  readonly id: string;
  readonly name: string;
  readonly layerIds: readonly string[];
  setVisible(visible: boolean): void;
  setOpacity(opacity: number): void;
  addLayer(id: string): void;
  removeLayer(id: string): void;
  remove(): void;
}

export type LayerFilterExpr =
  | ((properties: Record<string, unknown>, feature: GeoJsonFeature) => boolean)
  | import('./style').StyleExpression<boolean>;
