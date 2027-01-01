/**
 * 非墨卡托投影：极方位（EPSG:3413）、UTM（EPSG:25832）、Identity 与自定义 CRS。
 *
 * 对齐 MapLibre 官方案例：
 * - display-a-map-in-a-polar-stereographic-projection（proj4 + addProjection + {bbox} WMS）
 * - display-a-map-in-utm-zone-32n（EPSG:25832 + 原生 WMTS 瓦片矩阵）
 * - display-an-image-in-the-identity-projection（内置 identity + image source 四角定位）
 */

import * as maplibregl from 'maplibre-gl';
import proj4 from 'proj4';
import proj4Umd from 'proj4/dist/proj4.js?raw';
import type { GeoJsonFeatureCollection, LayerDef } from '../../types';
import { offlineGridSpec } from './maplibre-services';
import type { MapLibreLayerManager, MapLibreLayerRecord } from './maplibre-layers';
import { whenStyleReady } from './maplibre-utils';

type MLMap = maplibregl.Map;

export interface MapLibreCrsDefinition {
  /** CRS 名称，必须含冒号（如 EPSG:3413 / EPSG:25832 / custom:floor-plan） */
  name: string;
  /** proj4 定义字符串 */
  proj4Def: string;
  /** 0 级瓦片左上角坐标 [x, y]（CRS 单位，通常米） */
  origin: [number, number];
  /** 0 级瓦片宽度（CRS 单位，通常米） */
  extentAtZoom0: number;
  /** 传给 worker 的 CRS 定义（WKT / PROJ 字符串），GeoJSON 源需要 */
  definition?: string;
}

/** 内置预设：NASA GIBS 北极立体投影与 Kartverket UTM 32N */
export const MAPLIBRE_CRS_PRESETS: Record<'EPSG:3413' | 'EPSG:25832', MapLibreCrsDefinition> = {
  'EPSG:3413': {
    name: 'EPSG:3413',
    proj4Def: '+proj=stere +lat_0=90 +lat_ts=70 +lon_0=-45 +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs',
    origin: [-4194304, 4194304],
    extentAtZoom0: 8388608,
  },
  'EPSG:25832': {
    name: 'EPSG:25832',
    proj4Def: '+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
    origin: [-2000000, 9045984],
    extentAtZoom0: 5545984,
  },
};

/** 已由 SDK 注册的 CRS 名称，避免重复 addProjection 抛错 */
const registeredCrs = new Set<string>();
// blob URL 与创建它的 document 绑定，不能跨页面复用；按 window 作用域缓存同页并发调用
let cachedPage: unknown = null;
let projectionHandlerPromise: Promise<void> | null = null;

/**
 * 向 MapLibre Worker 注入 proj4 投影处理器，使 GeoJSON 源在自定义 CRS 下正确切片。
 * 对齐官方案例 display-geojson-in-a-polar-stereographic-projection（importScriptInWorkers）。
 * 默认内联本地 proj4 UMD 构建，零外部 CDN；如传入自定义脚本 URL 则按 MapLibre importScriptInWorkers 加载。
 */
export function importProjectionHandlerInWorkers(workerScriptUrl?: string): Promise<void> {
  const page = typeof window !== 'undefined' ? window : globalThis;
  if (cachedPage === page && projectionHandlerPromise) return projectionHandlerPromise;
  cachedPage = page;
  const importIntoWorkers = (url: string): Promise<void> =>
    // 先确保全局 Worker 池已创建，避免广播时无 actor 导致 Promise 提前 resolve
    maplibregl.getGlobalDispatcher().ensureWorkers().then(() => maplibregl.importScriptInWorkers(url));
  const fail = (e: unknown): never => {
    projectionHandlerPromise = null;
    throw e;
  };
  if (workerScriptUrl) {
    projectionHandlerPromise = importIntoWorkers(workerScriptUrl).catch(fail);
    return projectionHandlerPromise;
  }
  const script = [
    proj4Umd,
    'const __wgsProjectionHandler = (definition) => self.proj4(definition);',
    // MapLibre 6.23 Worker 通过 setProjectionHandler 函数设置模块级 handler，需调用而非仅赋值
    'if (typeof self.setProjectionHandler === "function") { try { self.setProjectionHandler(__wgsProjectionHandler); } catch (e) {} }',
    'self.setProjectionHandler = __wgsProjectionHandler;',
  ].join('\n');
  const blobUrl = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
  projectionHandlerPromise = importIntoWorkers(blobUrl).catch(fail);
  return projectionHandlerPromise;
}

/** 通过 proj4 注册平面 CRS 到 MapLibre（幂等） */
export function registerCrsProjection(def: MapLibreCrsDefinition): void {
  if (!def.name.includes(':')) {
    throw new Error(`自定义 CRS 名称必须包含冒号，例如 EPSG:3413，收到：${def.name}`);
  }
  if (registeredCrs.has(def.name)) return;
  // Worker 侧 GeoJSON 切片依赖 setProjectionHandler；失败不阻塞底图投影注册
  void importProjectionHandlerInWorkers().catch(() => undefined);

  proj4.defs(def.name, def.proj4Def);
  const converter = proj4('EPSG:4326', def.name);
  maplibregl.addProjection({
    name: def.name,
    projection: {
      forward: (position: number[]) => converter.forward(position) as number[],
      inverse: (position: number[]) => converter.inverse(position) as number[] | null,
    },
    tileMatrixSet: { origin: def.origin, extentAtZoom0: def.extentAtZoom0 },
    // Worker 侧按 definition 构造 CRS 投影处理器；缺省时退回 proj4Def
    definition: def.definition ?? def.proj4Def,
  });
  registeredCrs.add(def.name);
}

/** 卸载 SDK 注册的 CRS（已使用中的地图保持原有投影直到切换） */
export function unregisterCrsProjection(name: string): void {
  if (!registeredCrs.has(name)) return;
  maplibregl.removeProjection(name);
  registeredCrs.delete(name);
}

/** 切换地图投影：内置 mercator / globe / identity 或已注册的 CRS 名称；返回投影应用完成的 Promise */
export function setMapProjection(map: MLMap, name: string, layers?: MapLibreLayerManager): Promise<void> {
  if (name.includes(':') && !registeredCrs.has(name)) {
    const preset = MAPLIBRE_CRS_PRESETS[name as keyof typeof MAPLIBRE_CRS_PRESETS];
    if (preset) registerCrsProjection(preset);
    else throw new Error(`未注册的自定义投影：${name}，请先调用 registerCrsProjection`);
  }
  const apply = (): Promise<void> => new Promise<void>((resolve) => {
    whenStyleReady(map, () => {
      // 内置离线经纬网瓦片只在墨卡托下有效，切到非墨卡托投影先移除，切回时恢复
      const { def, spec } = offlineGridSpec();
      if (name !== 'mercator' && name !== 'globe') {
        layers?.remove(def.id);
        for (const l of spec.layers) {
          if (map.getLayer(String(l.id))) map.removeLayer(String(l.id));
        }
      } else if (layers && !layers.get(def.id)) {
        layers.register(def, spec);
        layers.setZIndex(def.id, -1000);
      }
      map.setProjection({ type: name } as never);
      resolve();
    });
  });
  // Worker 必须先设置 setProjectionHandler，否则带 definition 的 CRS 只会按恒等投影切片
  if (name.includes(':') && name !== 'identity') {
    return importProjectionHandlerInWorkers().then(apply, apply);
  }
  return apply();
}

export interface MapLibrePolarOptions {
  id?: string;
  name?: string;
  /** NASA GIBS 图层名，默认 BlueMarble_ShadedRelief_Bathymetry */
  layer?: string;
  /** 叠加海岸线 raster 层，默认 true */
  coastlines?: boolean;
  center?: [number, number];
  zoom?: number;
  opacity?: number;
}

const GIBS_WMS = 'https://gibs.earthdata.nasa.gov/wms/epsg3413/best/wms.cgi';

/** 北极极方位立体投影（EPSG:3413）+ NASA GIBS {bbox} WMS 影像 */
export function addPolarStereographic(
  deps: { map: MLMap; layers: MapLibreLayerManager },
  opts: MapLibrePolarOptions = {},
): MapLibreLayerRecord {
  registerCrsProjection(MAPLIBRE_CRS_PRESETS['EPSG:3413']);
  setMapProjection(deps.map, 'EPSG:3413', deps.layers);
  const center = opts.center ?? [-40, 78];
  deps.map.jumpTo({ center: center as never, zoom: opts.zoom ?? 1.2 });
  const id = opts.id ?? 'wgs-polar-3413';
  const gibs = (layer: string): string =>
    `${GIBS_WMS}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&SRS=EPSG:3413&BBOX={bbox}` +
    `&WIDTH=512&HEIGHT=512&FORMAT=image/png&TRANSPARENT=TRUE&LAYERS=${layer}`;
  const sources: Array<[string, unknown]> = [
    [`wgs-s-${id}-base`, { type: 'raster', tiles: [gibs(opts.layer ?? 'BlueMarble_ShadedRelief_Bathymetry')], tileSize: 512, maxzoom: 6, attribution: 'Imagery: NASA GIBS' }],
  ];
  const layers: Array<Record<string, unknown>> = [{
    id: `wgs-l-${id}-base`, type: 'raster', source: `wgs-s-${id}-base`,
    paint: { 'raster-opacity': opts.opacity ?? 1 },
  }];
  if (opts.coastlines !== false) {
    sources.push([`wgs-s-${id}-coast`, { type: 'raster', tiles: [gibs('Coastlines')], tileSize: 512, maxzoom: 6 }]);
    layers.push({ id: `wgs-l-${id}-coast`, type: 'raster', source: `wgs-s-${id}-coast` });
  }
  return deps.layers.register({ id, name: opts.name ?? '北极极方位投影 · EPSG:3413', type: 'wms', basemap: true, zIndex: -850 }, { sources, layers });
}

export interface MapLibreUtmOptions {
  id?: string;
  name?: string;
  /** 瓦片模板，默认 Kartverket utm32n WMTS */
  tiles?: string[];
  tileSize?: number;
  maxzoom?: number;
  center?: [number, number];
  zoom?: number;
  opacity?: number;
}

/** UTM 32N 投影（EPSG:25832）+ Kartverket 原生 WMTS 瓦片 */
export function addUtmZone32N(
  deps: { map: MLMap; layers: MapLibreLayerManager },
  opts: MapLibreUtmOptions = {},
): MapLibreLayerRecord {
  registerCrsProjection(MAPLIBRE_CRS_PRESETS['EPSG:25832']);
  setMapProjection(deps.map, 'EPSG:25832', deps.layers);
  const center = opts.center ?? [10.75, 59.91];
  deps.map.jumpTo({ center: center as never, zoom: opts.zoom ?? 6 });
  const id = opts.id ?? 'wgs-utm-25832';
  const sourceId = `wgs-s-${id}`;
  return deps.layers.register({
    id, name: opts.name ?? 'UTM 32N 投影 · EPSG:25832', type: 'wmts', basemap: true, zIndex: -850,
  }, {
    sources: [[sourceId, {
      type: 'raster',
      tiles: opts.tiles ?? ['https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/utm32n/{z}/{y}/{x}.png'],
      tileSize: opts.tileSize ?? 256,
      maxzoom: opts.maxzoom ?? 18,
      attribution: '&copy; Kartverket',
    }]],
    layers: [{
      id: `wgs-l-${id}`, type: 'raster', source: sourceId,
      paint: { 'raster-opacity': opts.opacity ?? 1 },
    }],
  });
}

export interface MapLibreIdentityOptions {
  id?: string;
  name?: string;
  /** 图片地址；缺省时生成带经纬角标与网格的 512×512 示例画布 */
  imageUrl?: string;
  /** 图片四角坐标（左上、右上、右下、左下） */
  coordinates?: [[number, number], [number, number], [number, number], [number, number]];
  center?: [number, number];
  zoom?: number;
}

/** 内置 identity 平面投影：按四角坐标放置图片（无纬度拉伸） */
export function addIdentityImage(
  deps: { map: MLMap; layers: MapLibreLayerManager },
  opts: MapLibreIdentityOptions = {},
): MapLibreLayerRecord {
  setMapProjection(deps.map, 'identity', deps.layers);
  deps.map.jumpTo({ center: opts.center ?? [0, 0], zoom: opts.zoom ?? 0 });
  const id = opts.id ?? 'wgs-identity-image';
  const sourceId = `wgs-s-${id}`;
  const imageUrl = opts.imageUrl ?? createIdentityGridDataUrl();
  const coordinates = opts.coordinates ?? [[-60, 30], [60, 30], [60, -30], [-60, -30]];
  return deps.layers.register({
    id, name: opts.name ?? 'Identity 平面投影 · 四角定位', type: 'xyz', basemap: true, zIndex: -850,
  }, {
    sources: [[sourceId, { type: 'image', url: imageUrl, coordinates }]],
    layers: [
      { id: `wgs-l-${id}-bg`, type: 'background', paint: { 'background-color': '#e9ecef' } },
      { id: `wgs-l-${id}-img`, type: 'raster', source: sourceId },
    ],
  });
}

function createIdentityGridDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const gradient = ctx.createLinearGradient(0, 0, 512, 512);
  gradient.addColorStop(0, '#f5b041');
  gradient.addColorStop(1, '#5dade2');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0); ctx.lineTo(i, 512);
    ctx.moveTo(0, i); ctx.lineTo(512, i);
    ctx.stroke();
  }
  ctx.fillStyle = '#222';
  ctx.font = 'bold 28px sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText('[-60, 30]', 12, 12);
  ctx.textAlign = 'right';
  ctx.fillText('[60, 30]', 500, 12);
  ctx.textBaseline = 'bottom';
  ctx.fillText('[60, -30]', 500, 500);
  ctx.textAlign = 'left';
  ctx.fillText('[-60, -30]', 12, 500);
  return canvas.toDataURL();
}

/** 极方位投影下叠加原生经纬度 GeoJSON（Worker 内 proj4 自动重投影切片） */
export interface MapLibrePolarGeoJsonOptions {
  id?: string;
  name?: string;
  features?: GeoJsonFeatureCollection;
  /** 是否同时加载 NASA GIBS 极方位影像底图，默认 true */
  basemap?: boolean;
  center?: [number, number];
  zoom?: number;
}

const POLAR_PLACES: GeoJsonFeatureCollection = {
  type: 'FeatureCollection',
  features: [
    ['Longyearbyen', 15.63, 78.22], ['Nuuk', -51.72, 64.18], ['Resolute', -94.83, 74.7],
    ['Alert', -62.35, 82.5], ['Murmansk', 33.08, 68.97], ['Reykjavik', -21.94, 64.15],
    ['Kiruna', 20.23, 67.86],
  ].map(([name, lng, lat]) => ({
    type: 'Feature' as const,
    properties: { name: String(name) },
    geometry: { type: 'Point' as const, coordinates: [Number(lng), Number(lat)] as [number, number] },
  })),
};

export function addPolarGeoJson(
  deps: { map: MLMap; layers: MapLibreLayerManager },
  opts: MapLibrePolarGeoJsonOptions = {},
): { id: string; remove(): void } {
  const id = opts.id ?? 'wgs-polar-geojson';
  const sourceId = `wgs-s-${id}`;
  const circleId = `wgs-l-${id}`;
  registerCrsProjection(MAPLIBRE_CRS_PRESETS['EPSG:3413']);
  const projectionReady = setMapProjection(deps.map, 'EPSG:3413', deps.layers);
  deps.map.jumpTo({ center: (opts.center ?? [-40, 78]) as never, zoom: opts.zoom ?? 1.2 });
  const sources: Array<[string, unknown]> = [[sourceId, { type: 'geojson', data: opts.features ?? POLAR_PLACES }]];
  const layers: Array<Record<string, unknown>> = [{
    id: circleId, type: 'circle', source: sourceId,
    paint: {
      'circle-radius': 7, 'circle-color': '#e8590c',
      'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff',
    },
  }];
  if (opts.basemap !== false) {
    const gibs = `${GIBS_WMS}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&SRS=EPSG:3413&BBOX={bbox}` +
      '&WIDTH=512&HEIGHT=512&FORMAT=image/png&TRANSPARENT=TRUE&LAYERS=BlueMarble_ShadedRelief_Bathymetry';
    sources.push([`wgs-s-${id}-base`, { type: 'raster', tiles: [gibs], tileSize: 512, maxzoom: 6, attribution: 'Imagery: NASA GIBS' }]);
    layers.unshift({ id: `wgs-l-${id}-base`, type: 'raster', source: `wgs-s-${id}-base` });
  }
  // Worker handler 与 setProjection 必须都就绪后再注册 GeoJSON 源，否则 createWorkerCRSHelper 会缓存空投影
  let registered = false;
  const register = (): void => {
    if (registered) return;
    registered = true;
    void projectionReady.then(() => {
      deps.layers.register({ id, name: opts.name ?? '极方位 GeoJSON 叠加', type: 'geojson' }, { sources, layers });
      deps.map.on('click', circleId, (e) => {
        const f = e.features?.[0];
        if (f) new maplibregl.Popup().setLngLat(e.lngLat).setText(String(f.properties?.name ?? '')).addTo(deps.map);
      });
    });
  };
  deps.map.once('idle', register);
  setTimeout(register, 8000);
  return { id, remove: () => deps.layers.remove(id) };
}

/** 供 addLayer({ type: 'projection', ... }) 使用的图层描述辅助 */
export function projectionLayerDef(preset: keyof typeof MAPLIBRE_CRS_PRESETS | 'identity', extra: Partial<LayerDef> = {}): LayerDef {
  return {
    id: extra.id ?? `wgs-projection-${preset.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
    name: extra.name ?? `投影 · ${preset}`,
    type: 'custom',
    ...extra,
    params: { projection: preset, ...(extra.params ?? {}) },
  };
}
