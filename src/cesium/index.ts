/**
 * Cesium 三维引擎入口（webgis-sdk/cesium）
 *
 * 使用方式：
 *   npm i webgis-sdk cesium
 *   window.CESIUM_BASE_URL = '/cesium/'  // 或 createCesiumMapPage 的 cesiumBaseUrl 选项
 *   import { createCesiumMapPage } from 'webgis-sdk/cesium'
 *
 * Cesium 作为 optional peerDependency，纯 OL 用户不会安装到本包。
 */

import '../engines/cesium/cesium.css';

import { SdkError } from '../types/common';
import type { MapPage, MapPageConfig } from '../types/map-page';
import { mountMapPage, registerTool } from '../shared/create-page';
import {
  CESIUM_CAPABILITY_MATRIX, createCesiumEngine, CesiumEngine,
} from '../engines/cesium/cesium-engine';
import { readTilesetVerticalRange } from '../engines/cesium/cesium-atglobe';
import type { CesiumEngineOptions } from '../types/cesium';

export * from '../core';
export { registerTool, CESIUM_CAPABILITY_MATRIX, createCesiumEngine, CesiumEngine, readTilesetVerticalRange };
export {
  normalizeCrs, reprojectCoord, reprojectGeometry, reprojectGeoJson,
  toWgs84FeatureCollection, webMercatorToWgs84, wgs84ToWebMercator,
} from '../engines/cesium/cesium-reproject';
export type { CesiumEngineOptions, CesiumCameraState, CesiumCapabilityMatrix } from '../types/cesium';
export type { CesiumEngineOptionsInternal } from '../engines/cesium/cesium-engine';

/** 引擎标识，用于能力矩阵与诊断 */
export const CESIUM_ENGINE_ID = 'cesium' as const;

/** 创建 Cesium 三维地图页面，与 createMapPage 同构，复用页面壳 */
export function createCesiumMapPage(
  container: HTMLElement | string,
  config: MapPageConfig,
  options?: CesiumEngineOptions,
): MapPage {
  if (config.engine !== 'cesium') {
    throw new SdkError(
      'INVALID_CONFIG',
      `createCesiumMapPage 需要 config.engine = 'cesium'，收到：${config.engine}`,
    );
  }
  return mountMapPage(container, config, (mapHost, resolved) =>
    createCesiumEngine(mapHost, {
      ...options,
      view: resolved.view,
      autoFit: resolved.autoFit,
    }),
  );
}
