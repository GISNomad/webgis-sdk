/**
 * Three.js / deck.gl 三维大数据扩展入口（webgis-sdk/three）
 *
 * 可选依赖：three、@deck.gl/core、@deck.gl/layers、@deck.gl/geo-layers、@deck.gl/aggregation-layers。
 * 导入本入口即自动把扩展构造器注册到引擎，随后 page.map.initThreeScene / initDeckLayer 等 API 可用；
 * 纯 OL 用户不导入本入口时不会加载任何可选依赖。
 */

import { registerOptionalExtension } from '../shared/extension-registry';
import { ThreeGeoExtension } from '../extensions/three-geo';
import { DeckLayerExtension } from '../extensions/deck-layer';

registerOptionalExtension('three-geo', ThreeGeoExtension);
registerOptionalExtension('deck-layer', DeckLayerExtension);

export { ThreeGeoExtension } from '../extensions/three-geo';
export { DeckLayerExtension, colorToRgba, normalizeData, normalizeDeckColor, normalizeDeckData } from '../extensions/deck-layer';
export { parseJsonPoints, parsePly, parsePcd, parseLas } from '../extensions/three-parsers';
export type { ThreeGeoHost } from '../extensions/three-geo';
export type { DeckHost } from '../extensions/deck-layer';
export type { ParsedPointCloud } from '../extensions/three-parsers';
