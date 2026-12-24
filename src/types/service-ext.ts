/**
 * 扩展服务契约，零引擎依赖
 */

import type { AutoFitInput, Bounds, CallbackOpts, EventHandler, SdkError } from './common';

/** 服务加载统一返回句柄（与引擎 LayerHandle 结构一致，零引擎依赖） */
export interface ServiceLayerHandle {
  readonly id: string;
  remove(): void;
  update(next: Record<string, unknown>): void;
  on(event: string, cb: EventHandler): void;
  off(event: string, cb: EventHandler): void;
}

export interface ServiceFetchOptions {
  headers?: Record<string, string>;
  withCredentials?: boolean;
  timeout?: number;
  signal?: AbortSignal;
  /** 加载完成后自动定位到服务范围（有明确范围时生效），默认 false */
  autoFit?: AutoFitInput;
}

export interface WcsOptions extends ServiceFetchOptions {
  id?: string;
  name?: string;
  /** 默认 image/geotiff，可选 image/png、image/jpeg */
  format?: string;
  bbox?: Bounds;
  crs?: string;
  width?: number;
  height?: number;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface WpsExecuteOptions extends ServiceFetchOptions {
  id?: string;
  /** WPS 1.0 datainputs 或 2.0 inputs JSON */
  dataInputs?: Record<string, unknown> | string;
  version?: '1.0.0' | '2.0.0';
  /** 轮询间隔（毫秒），默认 800 */
  pollInterval?: number;
  /** 最大等待时长（毫秒），默认 60000 */
  timeout?: number;
}

export interface WpsHandle {
  readonly id: string;
  readonly url: string;
  readonly processId: string;
  status(): 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  getResult(): Promise<string | Record<string, unknown> | null>;
  cancel(): void;
  remove(): void;
}

export interface CswQuery {
  q?: string;
  keywords?: string[];
  bbox?: Bounds;
  anyText?: string;
  maxRecords?: number;
  startIndex?: number;
}

export interface CswRecord {
  id: string;
  title: string;
  abstract?: string;
  type?: string;
  bbox?: Bounds;
  links?: string[];
  raw?: Record<string, unknown>;
}

export interface CswResult {
  total: number;
  returned: number;
  records: CswRecord[];
}

export interface MvtOptions extends ServiceFetchOptions {
  id?: string;
  name?: string;
  /** MapLibre Style JSON 的 source 名；不传则自动取第一个 vector source */
  source?: string;
  /** 仅渲染指定 style layer ids */
  layers?: string[];
  accessToken?: string;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface TmsOptions extends ServiceFetchOptions {
  id?: string;
  name?: string;
  /** 默认 XYZ 的正常 Y 轴；传 true 时强制 TMS (-y) */
  tms?: boolean;
  minZoom?: number;
  maxZoom?: number;
  attribution?: string;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface ArcgisRestOptions extends ServiceFetchOptions {
  id?: string;
  name?: string;
  /** 'auto' 根据元数据判定 cached / feature / image */
  mode?: 'auto' | 'cached' | 'feature' | 'image';
  /** FeatureServer 图层序号 */
  layerId?: number;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface PmtilesOptions extends ServiceFetchOptions {
  id?: string;
  name?: string;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface TileJsonOptions extends ServiceFetchOptions {
  id?: string;
  name?: string;
  /** TileJSON 中多套 tiles 时选定索引 */
  tileIndex?: number;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface OgcApiOptions extends ServiceFetchOptions {
  id?: string;
  name?: string;
  /** 限制返回要素数，默认 1000 */
  limit?: number;
  /** 矢量样式 */
  style?: Record<string, unknown>;
  /** 范围子集（WCS/Coverages） */
  bbox?: Bounds;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface TerrainOptions extends ServiceFetchOptions {
  id?: string;
  name?: string;
  /** Cesium/MapLibre 地形 provider */
  provider?: 'cesium' | 'maplibre';
  exaggeration?: number;
}

export interface ServiceBatchItem {
  /** 对应引擎方法名，如 'addWms' / 'addXyz' / 'addWfs' */
  method: string;
  args?: unknown[];
  opts?: Record<string, unknown>;
  id?: string;
}

export interface ServiceBatchOptions extends CallbackOpts<ServiceLayerHandle> {
  /** 并发数，默认 4 */
  concurrency?: number;
  /** 出错是否继续加载后续服务，默认 true */
  continueOnError?: boolean;
}

export interface ServiceBatchResult {
  total: number;
  succeeded: Array<{ id?: string; handle: ServiceLayerHandle }>;
  failed: Array<{ id?: string; error: SdkError }>;
}

/** 在 2D 引擎上的能力声明 */
export interface ServiceCapabilityInfo {
  supported: boolean;
  requiredEngine: 'cesium';
  reason: string;
}
