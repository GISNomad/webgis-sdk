/**
 * Cesium 三维引擎入口（webgis-sdk/cesium）· 骨架预留
 *
 * 使用方式：
 *   npm i webgis-sdk cesium
 *   import { createCesiumMapPage } from 'webgis-sdk/cesium'
 *
 * 本入口不静态引用 cesium 运行时，Cesium 由宿主按需安装并配置 CESIUM_BASE_URL。
 * 当前为三维引擎接入前的契约骨架，具体建图与服务能力将在后续版本填充。
 */

export * from '../core';

import { SdkError } from '../types/common';
import type { MapPage, MapPageConfig } from '../types/map-page';

/** 引擎标识，用于能力矩阵与诊断 */
export const CESIUM_ENGINE_ID = 'cesium' as const;

/** Cesium 引擎初始化选项 */
export interface CesiumEngineOptions {
  /** Cesium 静态资源根路径（Assets / Widgets / Workers / ThirdParty 所在目录） */
  cesiumBaseUrl?: string;
  /** Cesium Ion access token；不传则使用宿主全局配置 */
  ionToken?: string;
  /** 是否开启默认地形（后续版本生效） */
  terrain?: boolean;
}

/**
 * 创建 Cesium 三维地图页面（占位API）。
 * 三维引擎接入完成后，本函数将返回与 createMapPage 同构的 MapPage 句柄，
 * 页壳、工具条、图层树、视口时间轴与在线制图组件可直接复用。
 */
export function createCesiumMapPage(
  _container: HTMLElement,
  _config: MapPageConfig,
  _options?: CesiumEngineOptions,
): MapPage {
  throw new SdkError(
    'CAPABILITY_UNSUPPORTED',
    'Cesium 三维引擎尚在接入中；当前请使用默认 OL 入口 createMapPage。',
    { context: { engine: CESIUM_ENGINE_ID, requiredEngine: CESIUM_ENGINE_ID } },
  );
}
