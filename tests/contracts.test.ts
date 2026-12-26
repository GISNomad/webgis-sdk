import { describe, expect, it } from 'vitest';
import { OlEngine } from '../src/engines/ol/ol-engine';
import { resolvePresetConfig } from '../src/shell/page-shell';
import { createMapPage } from '../src/create-map-page';
import { SdkError } from '../src/types';
import { DEFAULT_PRESETS, type ShellCapabilityContract } from '../src/types';

/** 契约矩阵：shell/* 依赖的最小能力必须全部由 OL 引擎实现 */
const SHELL_CONTRACT_METHODS: Array<keyof ShellCapabilityContract> = [
  'flyTo', 'fitBounds', 'zoomBy', 'getViewState', 'setMinMaxZoom',
  'overviewMap', 'rotateView', 'resetRotation',
  'locateMe', 'measureDistance', 'measureArea', 'measureAngle',
  'queryByPoint', 'queryByBox', 'swipeCompare', 'stopSwipe',
  'blinkCompare', 'stopBlink', 'addBookmark', 'gotoBookmark',
  'createTimeline', 'exportImage', 'exportPdf', 'printMap', 'fullscreen',
  'addPopup', 'addLayer', 'removeLayer', 'getLayer', 'getAllLayers',
  'setLayerVisible', 'setLayerOpacity', 'setLayerStyle', 'on', 'off', 'destroy',
];

/** v3 本轮已落地的核心 API 契约 */
const ENGINE_CONTRACT_METHODS = [
  'addWms', 'addXyz', 'addGeoJSON', 'addWkt', 'addWmts', 'getWmtsCapabilities',
  'addWmtsFromCapabilities', 'addWfs', 'wfsTransaction', 'refreshLayer',
  'getServiceStatus', 'sortLayers', 'toGeoJSON', 'serializeState', 'restoreState',
  // A 类数据上图
  'addWkb', 'addKml', 'addGpx', 'addCoordList', 'addCsvWithCoords',
  'addTopoJSON', 'addShapefile', 'addCustomSource', 'removeFeature', 'clearData',
  // F2 / F3 / F4 / F5 / F6 / F7 / F8 / F9
  'addLabel', 'highlight', 'hoverTooltip', 'pickFeature',
  'addContextMenu', 'selectMode', 'editFeature', 'snapToFeature',
  // D 类几何分析
  'buffer', 'queryByCircle', 'queryByPolygon', 'clip', 'intersect', 'union', 'difference', 'nearestPoint',
  // D14–D18 地形/高程分析
  'setElevationProvider', 'lineOfSight', 'profile', 'floodSimulate', 'slopeAspect', 'skyline',
  // E 类专题图
  'addHeatmap', 'addCluster', 'addChoropleth', 'addGridStat', 'addHexbin', 'addIsoline',
  // J 类图层操作
  'setLayerZIndex', 'moveLayerUp', 'moveLayerDown', 'moveLayerToTop', 'moveLayerToBottom',
  'setFeatureStyle', 'setStyleByRule', 'setLayerFilter', 'setLayerMinMaxZoom', 'setLayerExtent',
  'lockLayer', 'unlockLayer', 'layerGroup', 'layerSwitch', 'layerBlend', 'onLayerEvent', 'getLayerLegend',
  // G 类导出反导
  'exportPdf', 'toWkt', 'toKml', 'getFeaturesInExtent',
  // K 类时间轴与时空
  'addTimeSeriesService', 'addMovingFeature', 'addTrajectoryPlayback', 'exportTimelineFrames',
  // H 类编排
  'multiPaneLayout', 'syncMaps', 'differenceHighlight', 'insetMap', 'magnifier', 'responsiveLayout',
  // L 类定位与视图
  'viewHistory', 'lockView', 'unlockView', 'animateAlong', 'showLocation', 'setLocateStyle',
  'trackLocation', 'stopTracking', 'followLocation', 'getCurrentPosition', 'addressToCoord', 'coordToAddress',
  // B 纹理贴图 / C 动态效果
  'addPatternFill', 'addWktImageTrack', 'addImageOverlay', 'addWktImage', 'addMarkerIcon', 'addSpriteAnimation', 'addVideoOverlay',
  'addFlowLine', 'addPulsePoint', 'addFlyLine', 'addRadarScan', 'addWaterWave', 'pauseEffect', 'resumeEffect',
  // I 类其余服务
  'addWcs', 'addWps', 'addCsw', 'addMvt', 'addTms', 'addArcgisRest', 'addPmtiles', 'addTileJson',
  'addOgcApiFeatures', 'addOgcApiTiles', 'addOgcApiMaps', 'addOgcApiCoverages',
  'add3dTiles', 'addI3s', 'addTerrain', 'addServiceBatch',
  // M 类三维扩展
  'initThreeScene', 'addThreeModel', 'addThreePrimitive', 'syncCameraWithMap', 'addPointCloud', 'addPointCloudStyle',
  'addParticleEffect', 'addTubeFlow', 'addClippingPlane', 'addModelAnimation', 'addInstancedMesh',
  'addShaderMaterial', 'addPostProcess', 'pickThreeObject', 'disposeThreeScene',
  // N 类大数据可视化
  'initDeckLayer', 'addScatterplotLayer', 'addArcLayer', 'addLineLayer', 'addPolygonLayer', 'addIconLayer',
  'addTextLayer', 'addPathLayer', 'addTripLayer', 'addGeoJsonLayer', 'addTileLayer', 'addL7Layer',
  'setLayerPickable', 'onLayerHover', 'onLayerClick', 'updateLayerData', 'disposeDeckLayer',
];

describe('ShellCapabilityContract 契约矩阵', () => {
  it.each(SHELL_CONTRACT_METHODS)('OL 引擎实现 shell 能力 %s', (method) => {
    expect(typeof (OlEngine.prototype as unknown as Record<string, unknown>)[method]).toBe('function');
  });

  it.each(ENGINE_CONTRACT_METHODS)('OL 引擎实现核心 API %s', (method) => {
    expect(typeof (OlEngine.prototype as unknown as Record<string, unknown>)[method]).toBe('function');
  });
});

describe('MapPageConfig 预设与入口契约', () => {
  it('四套预设结构完整', () => {
    for (const preset of ['blank', 'standard', 'analysis', 'dashboard'] as const) {
      expect(DEFAULT_PRESETS[preset]).toBeDefined();
      expect('toolbar' in DEFAULT_PRESETS[preset]).toBe(true);
      expect('statusbar' in DEFAULT_PRESETS[preset]).toBe(true);
    }
  });

  it('resolvePresetConfig 仅填充未显式指定的字段', () => {
    const resolved = resolvePresetConfig({
      engine: 'ol',
      statusbar: { items: ['cursor-coord'] },
      popup: { enabled: true, maxWidth: 320 },
    });
    expect(resolved.toolbar).toBeDefined();
    expect(resolved.statusbar?.items).toEqual(['cursor-coord']);
    expect(resolved.panels).toBeDefined();
    expect(resolved.popup?.maxWidth).toBe(320);
    expect(resolved.ui?.theme).toBe('auto');
  });

  it('缺失容器与非 OL 引擎抛出规范错误码', () => {
    try {
      createMapPage('#not-exist', { engine: 'ol' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(SdkError);
      expect((err as SdkError).code).toBe('CONTAINER_NOT_FOUND');
    }
    const host = { querySelector: () => ({}) } as unknown as HTMLElement;
    try {
      createMapPage(host, { engine: 'maplibre' });
      expect.unreachable();
    } catch (err) {
      expect((err as SdkError).code).toBe('CAPABILITY_UNSUPPORTED');
    }
  });
});
