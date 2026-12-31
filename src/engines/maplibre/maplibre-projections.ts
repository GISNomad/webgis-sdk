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
import type { LayerDef } from '../../types';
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

/** 通过 proj4 注册平面 CRS 到 MapLibre（幂等） */
export function registerCrsProjection(def: MapLibreCrsDefinition): void {
  if (!def.name.includes(':')) {
    throw new Error(`自定义 CRS 名称必须包含冒号，例如 EPSG:3413，收到：${def.name}`);
  }
  if (registeredCrs.has(def.name)) return;
  proj4.defs(def.name, def.proj4Def);
  const converter = proj4('EPSG:4326', def.name);
  maplibregl.addProjection({
    name: def.name,
    projection: {
      forward: (position: number[]) => converter.forward(position) as number[],
      inverse: (position: number[]) => converter.inverse(position) as number[] | null,
    },
    tileMatrixSet: { origin: def.origin, extentAtZoom0: def.extentAtZoom0 },
    ...(def.definition ? { definition: def.definition } : {}),
  });
  registeredCrs.add(def.name);
}

/** 卸载 SDK 注册的 CRS（已使用中的地图保持原有投影直到切换） */
export function unregisterCrsProjection(name: string): void {
  if (!registeredCrs.has(name)) return;
  maplibregl.removeProjection(name);
  registeredCrs.delete(name);
}

/** 切换地图投影：内置 mercator / globe / identity 或已注册的 CRS 名称 */
export function setMapProjection(map: MLMap, name: string, layers?: MapLibreLayerManager): void {
  if (name.includes(':') && !registeredCrs.has(name)) {
    const preset = MAPLIBRE_CRS_PRESETS[name as keyof typeof MAPLIBRE_CRS_PRESETS];
    if (preset) registerCrsProjection(preset);
    else throw new Error(`未注册的自定义投影：${name}，请先调用 registerCrsProjection`);
  }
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
  });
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
