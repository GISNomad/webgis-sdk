/**
 * 服务加载与对比编排的类型契约（零引擎依赖）
 * 覆盖：WFS（+ WFS-T）、WMTS Capabilities、卷帘对比、服务状态
 */

import type { AutoFitInput, Bounds, CallbackOpts, EventHandler, GeoJsonFeature, SdkError } from './common';
import type { LayerDef } from './map-page';

/** 服务状态 */
export type ServiceStatus = 'idle' | 'loading' | 'loaded' | 'error';

// ---------- WFS ----------

export type WfsVersion = '1.0.0' | '1.1.0' | '2.0.0';
export type WfsStrategy = 'bbox' | 'all' | 'tile';
export type WfsOutputFormat =
  | 'application/json'
  | 'gml'
  | 'application/gml+xml'
  | 'text/xml; subtype=gml/3.1.1'
  | 'text/xml; subtype=gml/3.2'
  | (string & {});

export interface WfsOptions extends CallbackOpts<GeoJsonFeature[]> {
  /** WFS 版本，默认 1.1.0；2.0.0 时 typeName 自动改用 typeNames */
  version?: WfsVersion;
  /** 默认 application/json（GeoJSON）；gml 走 WFS/GML 解析 */
  outputFormat?: WfsOutputFormat;
  /** 加载策略：bbox（默认，按视野分块）/ all（一次性）/ tile（按瓦片网格） */
  strategy?: WfsStrategy;
  /** strategy='tile' 时的瓦片网格缩放级别，默认 4 */
  tileZoom?: number;
  /** WFS 要素命名空间，GML / WFS-T 必填 */
  featureNS?: string;
  /** WFS 要素命名空间前缀，WFS-T 必填 */
  featurePrefix?: string;
  /** BBOX 过滤所用几何字段名，GML 时通常需指定 */
  geometryName?: string;
  /** 请求坐标系，如 EPSG:4326 / EPSG:3857 */
  srsName?: string;
  /** 服务端数据坐标系，默认 EPSG:4326 */
  dataProjection?: string;
  /** WFS 1.x 最大要素数 */
  maxFeatures?: number;
  /** WFS 2.0 分页条数 */
  count?: number;
  startIndex?: number;
  propertyNames?: string[];
  /** GeoServer CQL_FILTER 等厂商参数 */
  cqlFilter?: string;
  /** 附加查询参数（覆盖同名自动生成参数） */
  params?: Record<string, unknown>;
  headers?: Record<string, string>;
  withCredentials?: boolean;
  /** 图层属性 */
  id?: string;
  name?: string;
  visible?: boolean;
  opacity?: number;
  zIndex?: number;
  style?: LayerDef['style'];
  /** 显式地理范围，用于自动定位 */
  bounds?: Bounds;
  /** 首次加载完成后自动定位到数据范围，默认 true */
  autoFit?: AutoFitInput;
}

export interface WfsTransactionOptions {
  insert?: GeoJsonFeature[];
  update?: GeoJsonFeature[];
  delete?: GeoJsonFeature[];
  headers?: Record<string, string>;
  withCredentials?: boolean;
}

export interface WfsTransactionResult {
  totalInserted: number;
  totalUpdated: number;
  totalDeleted: number;
  insertIds: string[];
}

// ---------- WMTS Capabilities ----------

export interface WmtsStyleInfo {
  identifier: string;
  title?: string;
  isDefault: boolean;
}

export interface WmtsDimensionInfo {
  default?: string;
  values: string[];
}

export interface WmtsLayerInfo {
  identifier: string;
  title?: string;
  abstract?: string;
  matrixSets: string[];
  defaultMatrixSet?: string;
  styles: WmtsStyleInfo[];
  formats: string[];
  dimensions?: Record<string, WmtsDimensionInfo>;
  requestEncoding?: 'KVP' | 'REST';
  tileUrlTemplates?: string[];
  wgs84BoundingBox?: Bounds;
}

export interface WmtsCapabilitiesInfo {
  url: string;
  version?: string;
  serviceTitle?: string;
  layers: WmtsLayerInfo[];
  /** OL 原始 capabilities 对象，用于 optionsFromCapabilities */
  raw: Record<string, any>;
}

export interface WmtsOptions extends CallbackOpts<unknown> {
  /** 已解析的 capabilities（可传 WmtsCapabilitiesInfo 或 OL 原对象），提供时同步构建，不发请求 */
  capabilities?: WmtsCapabilitiesInfo | Record<string, any>;
  /** 单独指定 capabilities 文档地址，默认使用 url 拼 ?service=WMTS&request=GetCapabilities */
  capabilitiesUrl?: string;
  /** false = 跳过 capabilities，直接按 KVP/RESTful 模板构建；默认 true */
  useCapabilities?: boolean;
  matrixSet?: string;
  projection?: string;
  /** WMTS 服务样式标识（如 default）；注意与矢量图层 style 区分 */
  wmtsStyle?: string;
  /** 图片格式，如 image/png */
  format?: string;
  requestEncoding?: 'KVP' | 'REST';
  version?: string;
  dimensions?: Record<string, string>;
  crossOrigin?: string;
  /** true 或组名/组 id：自动将该图层归入 WMTS 图层组 */
  autoGroup?: boolean | string;
  params?: Record<string, unknown>;
  headers?: Record<string, string>;
  withCredentials?: boolean;
  /** 图层属性 */
  id?: string;
  name?: string;
  visible?: boolean;
  opacity?: number;
  zIndex?: number;
  style?: LayerDef['style'];
  /** 显式地理范围，用于自动定位 */
  bounds?: Bounds;
  /** 存在已知地理范围时自动定位，默认 false（全局瓦片服务不自动缩放） */
  autoFit?: AutoFitInput;
}

// ---------- 卷帘对比 ----------

export interface SwipeOptions {
  /** 分割位置（0–100），默认 50 */
  position?: number;
  /** vertical：竖向分割线左右拖动；horizontal：横向分割线上下拖动 */
  orientation?: 'vertical' | 'horizontal';
  labelA?: string;
  labelB?: string;
  /** 是否显示可拖拽分割线，默认 true */
  divider?: boolean;
  /** 是否把对比图层提到最上层，默认 true */
  bringToFront?: boolean;
  onSuccess?: (controller: SwipeController) => void;
  onError?: (err: SdkError) => void;
}

export interface SwipeController {
  readonly id: string;
  setPosition(position: number): void;
  getPosition(): number;
  stop(): void;
  remove(): void;
  on(event: string, cb: EventHandler): void;
  off(event: string, cb: EventHandler): void;
}

export interface BlinkController {
  readonly id: string;
  stop(): void;
  remove(): void;
}

/** 页面级对比配置：供 shell 的 swipe / blink 工具一键启用 */
export interface CompareConfig {
  layerA: string;
  layerB: string;
  orientation?: SwipeOptions['orientation'];
  position?: number;
}
