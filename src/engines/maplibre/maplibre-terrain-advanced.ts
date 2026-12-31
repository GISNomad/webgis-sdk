/**
 * 高级地形：等高线、多向山体阴影、色彩浮雕与悬浮标注。
 *
 * 对齐 MapLibre 官方案例：
 * - add-contour-lines（maplibre-contour DemSource + setupMaplibre + contourProtocolUrl）
 * - add-a-multidirectional-hillshade-layer（hillshade-method: multidirectional）
 * - add-a-color-relief-layer（type: color-relief + color-relief-color ['elevation'] 插值）
 * - elevate-symbols-above-the-terrain（symbol-height-offset 数据驱动抬升）
 */

import * as maplibregl from 'maplibre-gl';
import mlcontour from 'maplibre-contour';
import type { GeoJsonFeatureCollection } from '../../types';
import type { MapLibreLayerManager, MapLibreLayerRecord } from './maplibre-layers';
import { nextId, whenStyleReady } from './maplibre-utils';

type MLMap = maplibregl.Map;

export interface MapLibreTerrainAdvancedDeps {
  map: MLMap;
  layers: MapLibreLayerManager;
}

const DEFAULT_DEM_TILES = 'https://demotiles.maplibre.org/terrain-tiles/{z}/{x}/{y}.png';
const DEFAULT_TILEJSON = 'https://demotiles.maplibre.org/terrain-tiles/tiles.json';
export const DEFAULT_GLYPHS_URL = 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf';

/** 高程色彩浮雕内置色带（[海拔米, 颜色]） */
export const COLOR_RELIEF_RAMPS: Record<string, Array<[number, string]>> = {
  hypsometric: [
    [400, 'rgb(4, 0, 108)'], [582.35, 'rgb(5, 1, 154)'], [764.71, 'rgb(10, 21, 189)'],
    [947.06, 'rgb(16, 44, 218)'], [1129.41, 'rgb(24, 69, 240)'], [1311.76, 'rgb(20, 112, 193)'],
    [1494.12, 'rgb(39, 144, 116)'], [1676.47, 'rgb(57, 169, 29)'], [1858.82, 'rgb(111, 186, 5)'],
    [2041.18, 'rgb(160, 201, 4)'], [2223.53, 'rgb(205, 216, 2)'], [2405.88, 'rgb(244, 221, 4)'],
    [2588.24, 'rgb(251, 194, 14)'], [2770.59, 'rgb(252, 163, 21)'], [2952.94, 'rgb(253, 128, 20)'],
    [3135.29, 'rgb(254, 85, 14)'], [3317.65, 'rgb(243, 36, 13)'], [3500, 'rgb(215, 5, 13)'],
  ],
  terrain: [
    [0, 'rgb(28, 126, 214)'], [200, 'rgb(74, 176, 96)'], [600, 'rgb(160, 202, 94)'],
    [1200, 'rgb(224, 205, 112)'], [2000, 'rgb(178, 132, 84)'], [3000, 'rgb(238, 240, 244)'],
  ],
  thermal: [
    [0, 'rgb(30, 58, 138)'], [800, 'rgb(59, 130, 246)'], [1600, 'rgb(250, 204, 21)'],
    [2400, 'rgb(249, 115, 22)'], [3200, 'rgb(220, 38, 38)'],
  ],
};

type ContourDemSource = InstanceType<typeof mlcontour.DemSource>;

const demSourceCache = new Map<string, ContourDemSource>();

export interface MapLibreContourOptions {
  id?: string;
  name?: string;
  /** DEM 瓦片模板（mapbox 或 terrarium 编码） */
  url?: string;
  encoding?: 'mapbox' | 'terrarium';
  maxzoom?: number;
  /** 等高线间距阈值 { zoom: [minor, major] }（米） */
  thresholds?: Record<number, [number, number]>;
  /** 高程单位换算，默认 1（米）；英尺传 3.28084 */
  multiplier?: number;
  overzoom?: number;
  lineColor?: string;
  lineOpacity?: number;
  /** 是否显示主线高程标注，默认 true */
  label?: boolean;
  glyphs?: string;
  zIndex?: number;
}

export interface MapLibreContourHandle {
  id: string;
  /** maplibre-contour DemSource 实例（按需可强转复用其协议 URL） */
  demSource: unknown;
  remove(): void;
}

/** 从 raster-dem 动态计算等高线矢量瓦片并叠加线/标注层 */
export function addContourLines(
  deps: MapLibreTerrainAdvancedDeps,
  opts: MapLibreContourOptions = {},
): MapLibreContourHandle {
  const id = opts.id ?? nextId('contours');
  const url = opts.url ?? DEFAULT_DEM_TILES;
  const encoding = opts.encoding ?? 'mapbox';
  const maxzoom = opts.maxzoom ?? 12;
  const cacheKey = `${url}|${encoding}|${maxzoom}`;
  let demSource = demSourceCache.get(cacheKey);
  if (!demSource) {
    demSource = new mlcontour.DemSource({ url, encoding, maxzoom, worker: false });
    demSource.setupMaplibre(maplibregl);
    demSourceCache.set(cacheKey, demSource);
  }
  const thresholds = opts.thresholds ?? {
    9: [500, 2000], 10: [200, 1000], 11: [200, 1000],
    12: [100, 500], 13: [100, 500], 14: [50, 200], 15: [20, 100],
  };
  const contourUrl = demSource.contourProtocolUrl({
    multiplier: opts.multiplier ?? 1,
    overzoom: opts.overzoom ?? 1,
    thresholds,
    elevationKey: 'ele',
    levelKey: 'level',
    contourLayer: 'contours',
  });
  const demLayerId = `wgs-l-${id}-dem`;
  const lineLayerId = `wgs-l-${id}-line`;
  const labelLayerId = `wgs-l-${id}-label`;
  const layers: Array<Record<string, unknown>> = [
    {
      id: demLayerId, type: 'hillshade', source: `wgs-s-${id}-dem`,
      paint: { 'hillshade-exaggeration': 0.25 },
    },
    {
      id: lineLayerId, type: 'line', source: `wgs-s-${id}-contour`, 'source-layer': 'contours',
      paint: {
        'line-color': opts.lineColor ?? '#b45309',
        'line-opacity': opts.lineOpacity ?? 0.7,
        'line-width': ['match', ['get', 'level'], 1, 1.6, 0.7],
      },
    },
  ];
  if (opts.label !== false) {
    whenStyleReady(deps.map, () => {
      if (!deps.map.getStyle().glyphs) deps.map.setGlyphs(opts.glyphs ?? DEFAULT_GLYPHS_URL);
    });
    layers.push({
      id: labelLayerId, type: 'symbol', source: `wgs-s-${id}-contour`, 'source-layer': 'contours',
      filter: ['>', ['get', 'level'], 0],
      layout: {
        'symbol-placement': 'line',
        'text-size': 10,
        'text-field': ['concat', ['number-format', ['get', 'ele'], {}], 'm'],
        'text-font': ['Noto Sans Bold'],
      },
      paint: { 'text-color': '#78350f', 'text-halo-color': '#ffffff', 'text-halo-width': 1 },
    });
  }
  deps.layers.register({
    id, name: opts.name ?? '等高线', type: 'custom', zIndex: opts.zIndex ?? 5,
  }, {
    sources: [
      [`wgs-s-${id}-dem`, { type: 'raster-dem', tiles: [demSource.sharedDemProtocolUrl], tileSize: 512, maxzoom }],
      [`wgs-s-${id}-contour`, { type: 'vector', tiles: [contourUrl], maxzoom: 15 }],
    ],
    layers,
  });
  return {
    id, demSource,
    remove: () => deps.layers.remove(id),
  };
}

export interface MapLibreMultidirectionalHillshadeOptions {
  id?: string;
  name?: string;
  /** raster-dem TileJSON 或瓦片模板 */
  url?: string;
  /** 多光源高光色数组 */
  highlightColors?: string[];
  /** 多光源阴影色数组 */
  shadowColors?: string[];
  /** 各光源方位角（度） */
  illuminationDirection?: number[];
  /** 各光源高度角（度） */
  illuminationAltitude?: number[];
  exaggeration?: number;
  zIndex?: number;
}

/** 多向光源山体阴影（hillshade-method: multidirectional） */
export function addMultidirectionalHillshade(
  deps: MapLibreTerrainAdvancedDeps,
  opts: MapLibreMultidirectionalHillshadeOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? nextId('multi-hillshade');
  const sourceId = `wgs-s-${id}`;
  const url = opts.url ?? DEFAULT_TILEJSON;
  return deps.layers.register({
    id, name: opts.name ?? '多向山体阴影', type: 'terrain', zIndex: opts.zIndex ?? 1,
  }, {
    sources: [[sourceId, /\{z\}/.test(url)
      ? { type: 'raster-dem', tiles: [url], tileSize: 256 }
      : { type: 'raster-dem', url, tileSize: 256 }]],
    layers: [{
      id: `wgs-l-${id}-hillshade`,
      type: 'hillshade', source: sourceId,
      paint: {
        'hillshade-method': 'multidirectional',
        'hillshade-highlight-color': opts.highlightColors ?? ['#FF4000', '#FFFF00', '#40ff00', '#00FF80'],
        'hillshade-shadow-color': opts.shadowColors ?? ['#00bfff', '#0000ff', '#bf00ff', '#FF0080'],
        'hillshade-illumination-direction': opts.illuminationDirection ?? [270, 315, 0, 45],
        'hillshade-illumination-altitude': opts.illuminationAltitude ?? [30, 30, 30, 30],
        'hillshade-exaggeration': opts.exaggeration ?? 0.5,
      },
    }],
  });
}

export interface MapLibreColorReliefOptions {
  id?: string;
  name?: string;
  url?: string;
  /** 内置色带名（hypsometric / terrain / thermal）或自定义 [海拔, 颜色] */
  ramp?: keyof typeof COLOR_RELIEF_RAMPS | Array<[number, string]>;
  opacity?: number;
  zIndex?: number;
}

/** 高程色彩浮雕（type: color-relief + ['elevation'] 插值表达式） */
export function addColorRelief(
  deps: MapLibreTerrainAdvancedDeps,
  opts: MapLibreColorReliefOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? nextId('color-relief');
  const sourceId = `wgs-s-${id}`;
  const url = opts.url ?? DEFAULT_TILEJSON;
  const stops = Array.isArray(opts.ramp)
    ? opts.ramp
    : COLOR_RELIEF_RAMPS[opts.ramp ?? 'hypsometric'] ?? COLOR_RELIEF_RAMPS.hypsometric;
  const colorExpression: unknown[] = ['interpolate', ['linear'], ['elevation'], ...stops.flat()];
  return deps.layers.register({
    id, name: opts.name ?? '高程色彩浮雕', type: 'terrain', zIndex: opts.zIndex ?? 0,
  }, {
    sources: [[sourceId, /\{z\}/.test(url)
      ? { type: 'raster-dem', tiles: [url], tileSize: 256 }
      : { type: 'raster-dem', url, tileSize: 256 }]],
    layers: [{
      id: `wgs-l-${id}-relief`,
      type: 'color-relief', source: sourceId,
      paint: {
        'color-relief-color': colorExpression,
        'color-relief-opacity': opts.opacity ?? 0.85,
      },
    }],
  });
}

export interface MapLibreElevatedSymbolsOptions {
  id?: string;
  name?: string;
  /** 高程属性字段名（米），默认 height */
  heightField?: string;
  /** 文本属性字段名，默认 label */
  textField?: string;
  textColor?: string;
  fontSize?: number;
  glyphs?: string;
  zIndex?: number;
}

/** 悬浮于地形之上的 3D 标注（symbol-height-offset 数据驱动，MapLibre 6） */
export function addElevatedSymbols(
  deps: MapLibreTerrainAdvancedDeps,
  features: GeoJsonFeatureCollection,
  opts: MapLibreElevatedSymbolsOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? nextId('elevated-symbols');
  const sourceId = `wgs-s-${id}`;
  whenStyleReady(deps.map, () => {
    if (!deps.map.getStyle().glyphs) deps.map.setGlyphs(opts.glyphs ?? DEFAULT_GLYPHS_URL);
  });
  return deps.layers.register({
    id, name: opts.name ?? '地形悬浮标注', type: 'geojson', zIndex: opts.zIndex ?? 20,
    metadata: { symbolHeightOffset: ['get', opts.heightField ?? 'height'] },
  }, {
    sources: [[sourceId, { type: 'geojson', data: features }]],
    layers: [{
      id: `wgs-l-${id}-symbol`,
      type: 'symbol', source: sourceId,
      layout: {
        'symbol-placement': 'point',
        'symbol-height-offset': ['get', opts.heightField ?? 'height'],
        'text-field': ['get', opts.textField ?? 'label'],
        'text-font': ['Noto Sans Bold'],
        'text-size': opts.fontSize ?? 16,
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': opts.textColor ?? '#16a34a',
        'text-halo-color': '#ffffff',
        'text-halo-width': 2,
      },
    }],
  });
}
