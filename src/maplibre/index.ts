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
  MapLibreCameraOptions, MapLibrePaintOptions, MapLibreLocalLabelOptions,
  MapLibreCogOptions,
} from '../types/maplibre';
export type { MapLibreEngineOptionsInternal } from '../engines/maplibre/maplibre-engine';
export {
  DEFAULT_LOCAL_IDEOGRAPH_FONT_FAMILY, DEFAULT_LOCAL_TEXT_FONT,
  buildLocalLabelSpec, addLocalTextLabels,
} from '../engines/maplibre/maplibre-labels';
export { toCogProtocolUrl, addCog } from '../engines/maplibre/maplibre-services';
export {
  createGlPolygonCustomLayer, createTerrainDrapeCustomLayer, createTerrainPointsCustomLayer,
} from '../engines/maplibre/maplibre-custom-layers';
export type {
  MapLibreTerrainCustomLayer, MapLibreTerrainRenderInput, MapLibreTerrainHeightMapTarget,
  GlPolygonCustomLayerOptions, TerrainDrapeCustomLayerOptions, TerrainPointsCustomLayerOptions,
} from '../engines/maplibre/maplibre-custom-layers';
export {
  COLOR_RELIEF_RAMPS, DEFAULT_GLYPHS_URL,
  addContourLines, addMultidirectionalHillshade, addColorRelief, addElevatedSymbols,
} from '../engines/maplibre/maplibre-terrain-advanced';
export type {
  MapLibreContourOptions, MapLibreContourHandle, MapLibreMultidirectionalHillshadeOptions,
  MapLibreColorReliefOptions, MapLibreElevatedSymbolsOptions,
} from '../engines/maplibre/maplibre-terrain-advanced';
export { add3dTilesWithThree } from '../engines/maplibre/maplibre-3d-tiles';
export type {
  MapLibre3dTilesOptions, MapLibre3dTilesHandle, MapLibre3dTilesMarker, MapLibre3dTilesRaycastHit,
} from '../engines/maplibre/maplibre-3d-tiles';
export {
  registerAttributeTransformProtocol, enableAttributeTransformForPrefix, addMltStyle,
} from '../engines/maplibre/maplibre-protocols';
export type {
  MapLibreAttributeTransformOptions, MapLibreAttributeTransformHandle, MapLibreMltStyleOptions,
} from '../engines/maplibre/maplibre-protocols';
export {
  MAPLIBRE_CRS_PRESETS, registerCrsProjection, unregisterCrsProjection, setMapProjection,
  addPolarStereographic, addPolarGeoJson, importProjectionHandlerInWorkers,
  addUtmZone32N, addIdentityImage, projectionLayerDef,
} from '../engines/maplibre/maplibre-projections';
export type {
  MapLibreCrsDefinition, MapLibrePolarOptions, MapLibrePolarGeoJsonOptions,
  MapLibreUtmOptions, MapLibreIdentityOptions,
} from '../engines/maplibre/maplibre-projections';
export {
  setGlobeAtmosphere, setSkyFog, setRenderWorldCopies, addCrossMeridianLine,
  addGlobeTerrainHeatmap, addGlobeExtrusion, splitAntimeridianLine,
} from '../engines/maplibre/maplibre-globe-advanced';
export type {
  MapLibreGlobalDeps, MapLibreAtmosphereOptions, MapLibreSkyFogOptions,
  MapLibreCrossMeridianOptions, MapLibreGlobeHeatmapOptions, MapLibreGlobeExtrusionOptions,
} from '../engines/maplibre/maplibre-globe-advanced';
export {
  addCanvasSource, addVideoSource, addStretchableImage, addFallbackImageSymbols,
  updateGeoJsonFeature, startLiveTrack,
} from '../engines/maplibre/maplibre-dynamic-sources';
export type {
  MapLibreDynamicDeps, CanvasDrawFn, MapLibreCanvasSourceOptions, MapLibreVideoSourceOptions,
  MapLibreStretchableImageOptions, MapLibreFallbackImageOptions, MapLibreLiveTrackOptions,
} from '../engines/maplibre/maplibre-dynamic-sources';
export {
  findFirstSymbolLayerId, insertLayerBelowLabels, setRichTextLabels, setMapLanguage,
  setLabelCase, addVariablePlacementLabels, setSymbolFilter, addGeneratedIcon,
  startGpuIconAnimation,
} from '../engines/maplibre/maplibre-labels-advanced';
export type {
  MapLibreLabelDeps, MapLibreRichTextSegment, MapLibreVariableLabelOptions,
  MapLibreGeneratedIconOptions, MapLibreIconAnimationOptions,
} from '../engines/maplibre/maplibre-labels-advanced';
export {
  addGradientLine, addRoundedExtrusion, setZoomBuildingColor, setSourceTileLod,
  startCameraOrbit, setVanishingPointPadding, addFollowMouseSymbol,
} from '../engines/maplibre/maplibre-expressions-advanced';
export type {
  MapLibreExpressionDeps, MapLibreGradientLineOptions, MapLibreRoundedExtrusionOptions,
  MapLibreOrbitOptions, MapLibreFollowMouseOptions,
} from '../engines/maplibre/maplibre-expressions-advanced';
export {
  setInteractionHandlers, restrictPanningArea, enableBoxSelection, startPerformanceMonitor,
  addNavigationControls, enableHashRouting, isWebGlSupported, enableFirstPersonWalk,
} from '../engines/maplibre/maplibre-interaction-advanced';
export type {
  MapLibreInteractionOptions, MapLibreBoxSelectionOptions, MapLibrePerformanceStats,
  MapLibreNavigationControlsOptions, MapLibreFirstPersonOptions,
} from '../engines/maplibre/maplibre-interaction-advanced';
export {
  addIndoorExtrusion, addHtmlClusters, addPopulationDensity,
} from '../engines/maplibre/maplibre-indoor-cluster';
export type {
  MapLibreIndoorClusterDeps, MapLibreIndoorExtrusionOptions,
  MapLibreHtmlClustersOptions, MapLibreDensityOptions,
} from '../engines/maplibre/maplibre-indoor-cluster';
export {
  buildMapLibreMapOptions, setCenterClampedToGround, getCenterElevation,
  setCooperativeGestures, isCooperativeGesturesEnabled, setAttributionPosition,
} from '../engines/maplibre/maplibre-map-options';
export type { MapLibreMapOptionsExtras } from '../engines/maplibre/maplibre-map-options';
export {
  createRemoteSvgResolver, setMissingStyleImageResolver, addRemoteSvgSymbol,
  addAnimatedIcon, addImageSeries, setFontFaces, useWebFont,
} from '../engines/maplibre/maplibre-symbols-advanced';
export type {
  MapLibreSymbolDeps, MapLibreMissingImageResolver, MapLibreRemoteSvgOptions,
  MapLibreAnimatedIconOptions, MapLibreImageSeriesOptions, MapLibreWebFontOptions,
} from '../engines/maplibre/maplibre-symbols-advanced';
export {
  addGlobeSimpleCustomLayer, addGlobeTileMeshCustomLayer,
  getGlobeZoomAdjustment, flyToGlobeWithConsistentSize,
} from '../engines/maplibre/maplibre-globe-custom';
export type {
  MapLibreGlobeSimpleLayerOptions, MapLibreGlobeTileMeshOptions, MapLibreGlobeConsistentFlyOptions,
} from '../engines/maplibre/maplibre-globe-custom';
export { geocodeWithNominatim } from '../engines/maplibre/maplibre-geocoder';
export type {
  MapLibreNominatimOptions, MapLibreGeocodeResult, MapLibreGeocodeResponse,
} from '../engines/maplibre/maplibre-geocoder';
export { loadQuantizedMeshDataset, addQuantizedMeshTerrain } from '../engines/maplibre/maplibre-terrain-quantized';
export type {
  MapLibreQuantizedBounds, MapLibreQuantizedMeshOptions, MapLibreQuantizedMeshHandle,
  MapLibreQuantizedDeps,
} from '../engines/maplibre/maplibre-terrain-quantized';
export { addBabylonModel } from '../engines/maplibre/maplibre-babylon';
export type { MapLibreBabylonOptions, MapLibreBabylonHandle } from '../engines/maplibre/maplibre-babylon';
export {
  addTerraDrawControl, addMapboxDrawControl, sphericalPolygonArea, DEFAULT_TERRA_DRAW_MODES,
} from '../engines/maplibre/maplibre-third-party-draw';
export type {
  MapLibreTerraDrawOptions, MapLibreTerraDrawHandle,
  MapLibreMapboxDrawOptions, MapLibreMapboxDrawHandle,
} from '../engines/maplibre/maplibre-third-party-draw';
export { MAPBOX_DRAW_MAPLIBRE_STYLES } from '../engines/maplibre/maplibre-draw-styles';
export { addLocalGeoJsonFileLoader, parseGeoJsonText, readFileAsText } from '../engines/maplibre/maplibre-local-files';
export type {
  MapLibreLocalGeoJsonOptions, MapLibreLocalGeoJsonHandle, MapLibreLocalFileDeps,
} from '../engines/maplibre/maplibre-local-files';
export { addPhotosphere } from '../engines/maplibre/maplibre-photosphere';
export type { MapLibrePhotosphereOptions, MapLibrePhotosphereHandle } from '../engines/maplibre/maplibre-photosphere';
export { createScrollStory, isChapterOnScreen } from '../engines/maplibre/maplibre-scroll-story';
export type {
  MapLibreScrollStoryChapter, MapLibreScrollStoryOptions, MapLibreScrollStoryHandle,
} from '../engines/maplibre/maplibre-scroll-story';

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
