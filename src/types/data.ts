/**
 * 「数据上图」与 「交互展示」的类型契约（零引擎依赖）
 */

import type { AutoFitInput, Bounds, CallbackOpts, GeoJsonFeature } from './common';
import type { StyleInput, StyleRuleFn } from './style';

/** 数据上图通用选项 */
export interface DataLayerOptions extends CallbackOpts<GeoJsonFeature[]> {
  id?: string;
  name?: string;
  visible?: boolean;
  opacity?: number;
  zIndex?: number;
  style?: StyleInput | StyleRuleFn;
  /** 数据坐标系，默认 EPSG:4326 */
  dataProjection?: string;
  /** 目标视图坐标系，默认 EPSG:3857 */
  featureProjection?: string;
  /** 加载完成后自动定位到数据范围，默认 true；传 false 关闭 */
  autoFit?: AutoFitInput;
}

/** CSV 带经纬度列上图 */
export interface CsvOptions extends DataLayerOptions {
  lngField?: string;
  latField?: string;
  /** 缺省自动探测 , ; \t */
  delimiter?: string;
  hasHeader?: boolean;
}

/** 坐标数组上图 */
export interface CoordListOptions extends DataLayerOptions {
  /** 缺省按数组嵌套深度自动推断 Point / LineString / Polygon */
  geometryType?: 'Point' | 'MultiPoint' | 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon';
  properties?: Record<string, unknown>;
}

/** TopoJSON 上图 */
export interface TopoJsonOptions extends DataLayerOptions {
  /** topology.objects 下的对象名，缺省读取全部 */
  objectName?: string;
  /** 将对象名写入要素属性的字段名 */
  layerName?: string;
}

/** Shapefile 压缩包上图 */
export interface ShapefileOptions extends DataLayerOptions {
  /** zip 内多个 shapefile 时按文件名白名单过滤 */
  whiteList?: readonly string[];
}

/** 自定义数据源定义 */
export interface CustomSourceDef {
  /**
   * vector：矢量源（可给 features 或 loader）
   * xyz：XYZ 瓦片源
   * tile-wms：WMS 瓦片源
   * ol-source：直接传入 OL Source 实例
   * ol-layer：直接传入 OL Layer 实例
   */
  kind?: 'vector' | 'xyz' | 'tile-wms' | 'ol-source' | 'ol-layer';
  /** 直接传入引擎 Source 或 Layer 实例 */
  source?: unknown;
  layer?: unknown;
  url?: string;
  params?: Record<string, unknown>;
  features?: unknown[];
  /** (extent, resolution, projection) => Feature[] | Promise<Feature[]> */
  loader?: (extent: Bounds, resolution: number, projection: string) => unknown;
}

/** 标注（沿线/面中心/点） */
export interface LabelOptions extends DataLayerOptions {
  /** 覆盖 WKT 关联的标注文本 */
  text?: string;
  placement?: 'auto' | 'point' | 'line' | 'center';
  textField?: string | unknown[];
  textColor?: string;
  textSize?: number;
  textHaloColor?: string;
  textHaloWidth?: number;
  textOffset?: [number, number];
}

/** 要素高亮 */
export interface HighlightOptions {
  /** 限定在指定图层中查找要素 id */
  layerId?: string;
  /** true 时保留已有高亮，默认先清除上一次高亮 */
  append?: boolean;
  style?: StyleInput | StyleRuleFn;
}

export interface HighlightHandle {
  readonly id: string;
  readonly featureId: string;
  clear(): void;
  remove(): void;
}

/** 像素拾取 */
export interface PickOptions {
  /** 仅拾取指定图层，缺省拾取全部矢量图层 */
  layerIds?: readonly string[];
  /** 拾取容差（像素），默认 0 */
  hitTolerance?: number;
}

export interface PickedFeature {
  feature: GeoJsonFeature;
  layerId?: string;
  geometryType?: string;
  pixel: [number, number];
}
