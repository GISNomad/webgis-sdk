/**
 * MapLibre 引擎入口（webgis-sdk/maplibre）
 *
 * 使用方式：
 *   npm i webgis-sdk maplibre-gl
 *   import { createMapLibreMapPage } from 'webgis-sdk/maplibre'
 *
 * maplibre-gl 作为 optional peerDependency，纯 OL / Cesium / Leaflet 用户不会安装到本包。
 */

import 'maplibre-gl/dist/maplibre-gl.css';
import '../engines/maplibre/maplibre.css';

import { SdkError } from '../types/common';
import type { MapPage, MapPageConfig } from '../types/map-page';
import { mountMapPage, registerTool } from '../shared/create-page';
import {
  MAPLIBRE_CAPABILITY_MATRIX, createMapLibreEngine, MapLibreEngine, unsupported,
} from '../engines/maplibre/maplibre-engine';

import type { MapLibreEngineOptions } from '../types/maplibre';

export * from '../core';
export { registerTool, MAPLIBRE_CAPABILITY_MATRIX, createMapLibreEngine, MapLibreEngine, unsupported };
export type {
  MapLibreEngineOptions, MapLibreCapabilityMatrix, MapLibreCapabilityEntry,
  MapLibreViewState, MapLibreTerrainExtras, MapLibreExtrusionOptions,
  MapLibreCameraOptions, MapLibrePaintOptions,
} from '../types/maplibre';
export type { MapLibreEngineOptionsInternal } from '../engines/maplibre/maplibre-engine';

export const MAPLIBRE_ENGINE_ID = 'maplibre' as const;

/** 创建 MapLibre 地图页面，与 createMapPage 同构，复用页面壳 */
export function createMapLibreMapPage(
  container: HTMLElement | string,
  config: MapPageConfig,
  options?: MapLibreEngineOptions,
): MapPage {
  if (config.engine !== 'maplibre') {
    throw new SdkError(
      'INVALID_CONFIG',
      `createMapLibreMapPage 需要 config.engine = 'maplibre'，收到：${config.engine}`,
    );
  }
  return mountMapPage(container, config, (mapHost, resolved) =>
    createMapLibreEngine(mapHost, {
      ...options,
      view: resolved.view,
      autoFit: resolved.autoFit,
    }),
  );
}
