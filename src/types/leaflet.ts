/** Leaflet 二维引擎专有契约（不影响 OL / Cesium / core 入口） */

import type { Bounds, LngLat } from './common';

/** Leaflet 引擎初始化选项 */
export interface LeafletEngineOptions {
  /** 传给 L.map 的额外选项（不含 center / zoom / minZoom / maxZoom） */
  mapOptions?: Record<string, unknown>;
  /** 是否显示 Leaflet 默认缩放控件，默认 false（由页面壳工具条统一控制） */
  zoomControl?: boolean;
  /** 是否显示 Leaflet 默认比例尺控件，默认 false */
  scaleControl?: boolean;
  /** 是否显示 Leaflet 默认属性署名，默认 true */
  attributionControl?: boolean;
  /** 底图服务密钥（如天地图 tk）；留空时从全局配置读取 */
  basemapKey?: string;
}

/** Leaflet 视图状态 */
export interface LeafletViewState {
  center: LngLat;
  zoom: number;
  bounds: Bounds;
  scale: number;
}

export interface LeafletCapabilityEntry {
  supported: boolean;
  note?: string;
}

export type LeafletCapabilityMatrix = Record<string, LeafletCapabilityEntry>;
