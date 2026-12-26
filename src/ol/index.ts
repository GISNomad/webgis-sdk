/**
 * OpenLayers 2D 引擎入口（webgis-sdk 默认入口）
 *
 * 依赖 ol 与 2D 服务依赖；Three.js / deck.gl 扩展通过动态 import 按需加载，
 * 未安装可选依赖时不会影响纯 OL 建图。
 */

export * from '../types';
export { createMapPage, registerTool } from '../create-map-page';
export { styleResolver, normalizeStyle, evalNode } from '../shared/style-resolver';
export { createSpriteRegistry, defaultSpriteRegistry } from '../shared/sprite-registry';
export { computeGridStat, computeHexbin, computeIsolines, classifyValues, parseThematicPoints } from '../shared/thematic-core';
export {
  createSyntheticElevation, createTerrariumElevation, createRasterElevation,
  decodeTerrarium, metersPerDegLat, metersPerDegLng, planarDistance, offsetByMeters,
} from '../shared/elevation-sampler';
export {
  computeProfile, computeLineOfSight, computeFloodSimulate, computeSlopeAspect, computeSkyline,
  gradeValue, buildBreakLegend,
} from '../shared/terrain-core';
export { formatCursorCoord, transformCoord, toDms, toUtm } from '../shared/coord-transform';
export { OlEngine } from '../engines/ol/ol-engine';
export { PageShell } from '../shell/page-shell';
export { createViewportTimeline } from '../engines/ol/ol-viewport-timeline';
export { createMapComposer } from '../engines/ol/ol-map-composer';
