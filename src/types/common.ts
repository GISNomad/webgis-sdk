/** 全包共享的基础类型，零引擎依赖 */

/** 统一坐标 [lng, lat]，EPSG:4326 */
export type LngLat = [lng: number, lat: number];

/** 地理范围，与 GeoJSON bbox 顺序一致：[west, south, east, north] */
export type Bounds = [west: number, south: number, east: number, north: number];

/** 数据/服务加载完成后自动缩放到数据范围的配置 */
export interface AutoFitOptions {
  /** 四周留白（像素），默认 40 */
  padding?: number;
  /** 最大缩放级别，避免单点数据过度放大，默认 16 */
  maxZoom?: number;
  /** 动画时长（毫秒），默认 350；0 表示立即跳转 */
  duration?: number;
  /** 是否启用动画，默认 true */
  animate?: boolean;
}

/** true = 使用默认自动定位；false = 关闭；对象 = 自定义定位参数 */
export type AutoFitInput = boolean | AutoFitOptions;

/** 最小 GeoJSON 要素结构，避免引入 @types/geojson 依赖 */
export interface GeoJsonFeature<P = Record<string, unknown>> {
  type: 'Feature';
  id?: string | number;
  geometry: {
    type: 'Point' | 'MultiPoint' | 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon' | 'GeometryCollection';
    coordinates?: unknown;
    geometries?: unknown[];
  } | null;
  properties: P | null;
}

export type SdkErrorCode =
  | 'CONTAINER_NOT_FOUND'
  | 'ENGINE_UNSUPPORTED'
  | 'CAPABILITY_UNSUPPORTED'
  | 'SERVICE_LOAD_FAILED'
  | 'TIMEOUT'
  | 'CORS_BLOCKED'
  | 'INVALID_COORD'
  | 'INVALID_STYLE'
  | 'INVALID_CONFIG'
  | 'TOOL_NOT_REGISTERED'
  | 'DISPOSED'
  | 'UNKNOWN';

export class SdkError extends Error {
  readonly code: SdkErrorCode;
  readonly cause?: unknown;
  readonly context?: Record<string, unknown>;

  constructor(code: SdkErrorCode, message: string, options?: { cause?: unknown; context?: Record<string, unknown> }) {
    super(message);
    this.name = 'SdkError';
    this.code = code;
    this.cause = options?.cause;
    this.context = options?.context;
  }
}

/** v3 全局统一回调集合（唯一定义，各类别扩展回调另起具名接口） */
export interface CallbackOpts<T = void> {
  onSuccess?: (result: T) => void;
  onError?: (err: SdkError) => void;
  onProgress?: (done: number, total: number) => void;
  onComplete?: () => void;
  onCancel?: () => void;
}

/** 全局事件名 */
export type MapEventName =
  | 'click'
  | 'dblclick'
  | 'rightclick'
  | 'hover'
  | 'moveend'
  | 'zoomend'
  | 'rotateend'
  | 'loadstart'
  | 'loadend'
  | 'error'
  | 'selectchange'
  | 'timechange'
  | 'swipechange'
  | 'serviceerror'
  | 'featureclick'
  | 'popupclose';

export type EventHandler<E = unknown> = (event: E) => void;

/** 统一返回句柄 */
export interface Handle<O = Record<string, unknown>> {
  readonly id: string;
  remove(): void;
  update(opts: Partial<O>): void;
  on(event: string, cb: EventHandler): void;
  off(event: string, cb: EventHandler): void;
}
