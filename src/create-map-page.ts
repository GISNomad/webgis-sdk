/**
 * createMapPage / registerTool（OpenLayers 默认入口）
 * 其他引擎通过 webgis-sdk/<engine> 入口并复用 shared/create-page 装配。
 */

import { SdkError, type MapPage, type MapPageConfig } from './types';
import { OlEngine } from './engines/ol/ol-engine';
import { mountMapPage, registerTool } from './shared/create-page';

export { registerTool };

export function createMapPage(container: HTMLElement | string, config: MapPageConfig): MapPage {
  if (config.engine !== 'ol') {
    throw new SdkError(
      'CAPABILITY_UNSUPPORTED',
      `默认入口仅实现 OpenLayers 引擎，收到：${config.engine}；Cesium 请从 webgis-sdk/cesium 导入。`,
    );
  }
  return mountMapPage(container, config, (mapHost, resolved) => new OlEngine(mapHost, {
    center: resolved.view?.center,
    zoom: resolved.view?.zoom,
    minZoom: resolved.view?.minZoom,
    maxZoom: resolved.view?.maxZoom,
    projection: resolved.view?.projection,
    autoFit: resolved.autoFit,
  }));
}
