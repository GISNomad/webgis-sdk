/**
 * Leaflet 二维引擎入口（webgis-sdk/leaflet）
 *
 * 使用方式：
 *   npm i webgis-sdk leaflet
 *   import { createLeafletMapPage } from 'webgis-sdk/leaflet'
 *
 * Leaflet 作为 optional peerDependency，纯 OL / Cesium 用户不会安装到本包。
 */

import '../engines/leaflet/leaflet.css';

import { SdkError } from '../types/common';
import type { MapPage, MapPageConfig } from '../types/map-page';
import { mountMapPage, registerTool } from '../shared/create-page';
import {
  LEAFLET_CAPABILITY_MATRIX, createLeafletEngine, LeafletEngine, unsupported,
} from '../engines/leaflet/leaflet-engine';
import type { LeafletEngineOptions } from '../types/leaflet';

export * from '../core';
export { registerTool, LEAFLET_CAPABILITY_MATRIX, createLeafletEngine, LeafletEngine, unsupported };
export type { LeafletEngineOptions, LeafletViewState, LeafletCapabilityMatrix, LeafletCapabilityEntry } from '../types/leaflet';
export type { LeafletEngineOptionsInternal } from '../engines/leaflet/leaflet-engine';

/** 引擎标识，用于能力矩阵与诊断 */
export const LEAFLET_ENGINE_ID = 'leaflet' as const;

/** 创建 Leaflet 二维地图页面，与 createMapPage 同构，复用页面壳 */
export function createLeafletMapPage(
  container: HTMLElement | string,
  config: MapPageConfig,
  options?: LeafletEngineOptions,
): MapPage {
  if (config.engine !== 'leaflet') {
    throw new SdkError(
      'INVALID_CONFIG',
      `createLeafletMapPage 需要 config.engine = 'leaflet'，收到：${config.engine}`,
    );
  }
  return mountMapPage(container, config, (mapHost, resolved) =>
    createLeafletEngine(mapHost, {
      ...options,
      view: resolved.view,
      autoFit: resolved.autoFit,
    }),
  );
}
