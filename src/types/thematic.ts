/** E4/E5/E6 专题图契约：网格统计、六边形聚合、等值线/等值面（零引擎依赖） */

import type { Bounds, GeoJsonFeature, LngLat } from './common';
import type { LegendItem } from './analysis';

/** 专题图点输入：[lng,lat] / [lng,lat,value] / {lng,lat,...} / GeoJSON / WKT 点集 */
export type ThematicPointInput =
  | readonly (readonly [number, number] | readonly [number, number, number])[]
  | readonly LngLat[]
  | readonly GeoJsonFeature[]
  | { type: 'FeatureCollection'; features: GeoJsonFeature[] }
  | string;

export type ThematicValueAccessor = string | ((properties: Record<string, unknown>) => number);

export interface ThematicClassOptions {
  /** 分档数，默认取 colors.length */
  classes?: number;
  /** 显式断点（升序）；不传则按分位数自动计算 */
  breaks?: readonly number[];
  /** 各档填色，默认蓝系 5 档 */
  colors?: readonly string[];
  /** 无值区域颜色，默认 '#e5e7eb' */
  noDataColor?: string;
  /** 网格描边颜色 */
  outlineColor?: string;
  /** 填充透明度，默认 0.75 */
  fillOpacity?: number;
  /** 图例标题 */
  legendTitle?: string;
  /** 2D 引擎中以阴影偏移表达拉伸强度（非真实 3D 柱） */
  extruded?: boolean;
}

export interface ThematicBaseOptions extends ThematicClassOptions {
  id?: string;
  name?: string;
  visible?: boolean;
  opacity?: number;
  zIndex?: number;
  onSuccess?: (result: { id: string; legend: LegendItem[]; count: number; total: number }) => void;
}

export interface GridStatOptions extends ThematicBaseOptions {
  /** 统计字段或取值函数；不传则按落入点数统计 */
  valueField?: ThematicValueAccessor;
  /** 最大格网数量上限，默认 20000；超出时自动放大格网 */
  maxCells?: number;
}

export interface HexbinOptions extends ThematicBaseOptions {
  /** 六边形半径（米），默认 500 */
  radius?: number;
  /** 统计字段或取值函数；不传则按落入点数统计 */
  valueField?: ThematicValueAccessor;
}

/** 规则栅格等值线输入：bounds 为 EPSG:4326，values 行优先（自北向南），NaN 表示无值 */
export interface IsolineGridData {
  bounds: Bounds;
  width: number;
  height: number;
  values: readonly number[];
}

export interface IsolineOptions {
  id?: string;
  name?: string;
  /** 等值距；不传则按数据范围自动选 1/2/5 整刻度 */
  interval?: number;
  /** 显式等值线数值数组；优先级高于 interval */
  levels?: readonly number[];
  /** 是否绘制等值面填色带，默认 true */
  bands?: boolean;
  /** 等值线颜色，默认 '#1e3a8a' */
  lineColor?: string;
  /** 等值线宽度，默认 1.5 */
  lineWidth?: number;
  /** 等值面色带配色，默认蓝系渐变 */
  colors?: readonly string[];
  /** 等值面透明度，默认 0.45 */
  fillOpacity?: number;
  /** 是否在线上绘制数值标注，默认 true */
  showLabels?: boolean;
  legendTitle?: string;
  visible?: boolean;
  opacity?: number;
  zIndex?: number;
  onSuccess?: (result: { id: string; legend: LegendItem[]; count: number; total: number }) => void;
}

export interface ThematicDatum {
  lng: number;
  lat: number;
  value: number;
}

export interface ThematicBreak {
  min: number;
  max: number;
  color: string;
  label: string;
}

export interface ThematicClassification {
  breaks: ThematicBreak[];
  thresholds: number[];
  colors: string[];
  legend: LegendItem[];
  /** 由值取档位索引，-1 表示无值 */
  indexOf(value: number): number;
}

export interface GridCell {
  bounds: Bounds;
  polygon: [number, number][];
  count: number;
  value: number;
  level: number;
}

export interface HexCell {
  center: [number, number];
  polygon: [number, number][];
  count: number;
  value: number;
  level: number;
}

export interface IsolineResult {
  /** 每条等值线的折线坐标数组（经纬度） */
  lines: Array<{ level: number; coordinates: [number, number][] }>;
  /** 等值面填色带：按级别分组的格网多边形 */
  bands: Array<{ level: number; min: number; max: number; color: string; polygons: [number, number][][] }>;
  /** 等值线数值标注点 */
  labels: Array<{ level: number; coordinate: [number, number] }>;
  levels: number[];
  legend: LegendItem[];
}
