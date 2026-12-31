/**
 * MapLibre 服务层：OGC / 瓦片 / 矢量瓦片 / PMTiles / 地形。
 * 与 Leaflet Canvas 栅格化不同，MVT 与 PMTiles 走 MapLibre 原生 vector source + GPU 渲染，
 * 支持要素拾取、独立样式层与 Style Spec 表达式；地形走原生 raster-dem + setTerrain + hillshade + sky。
 */

import * as maplibregl from 'maplibre-gl';
import { PMTiles, Protocol } from 'pmtiles';
import { cogProtocol } from '@geomatico/maplibre-cog-protocol';
import { SdkError } from '../../types/common';
import type {
  Bounds, CswResult, EventHandler, GeoJsonFeatureCollection, ServiceLayerHandle,
  WmtsCapabilitiesInfo, WfsTransactionOptions, WfsTransactionResult,
} from '../../types';
import type {
  CswQuery, MvtOptions, OgcApiOptions, PmtilesOptions, ServiceBatchItem,
  ServiceBatchOptions, ServiceBatchResult, ServiceFetchOptions, ServiceCapabilityInfo,
  TerrainOptions, TileJsonOptions, TmsOptions, WcsOptions, WpsHandle,
} from '../../types/service-ext';
import type { MapLibreCogOptions } from '../../types/maplibre';
import type { WfsOptions } from '../../types/services';
import type { AutoFitInput } from '../../types';
import {
  ensureKvp, executeWps, fetchCsw, fetchJson, fetchOgcApiMapsId,
  fetchOgcApiTilesTemplate, fetchWmtsCapabilities, wmtsTileTemplate,
} from '../../shared/ogc-services';
import { EventBus, nextId, normalizeFeatureCollection, whenStyleReady } from './maplibre-utils';
import type { MapLibreLayerManager, MapLibreLayerRecord } from './maplibre-layers';
import { buildGeoJsonSpec } from './maplibre-layers';

type MLMap = maplibregl.Map;

export interface MapLibreServiceDeps {
  map: MLMap;
  layers: MapLibreLayerManager;
  bus: EventBus;
}

let protocolsReady = false;
const gridTileCache = new Map<string, ArrayBuffer>();

/** 离线经纬网瓦片：按缩放级别自动调整网格密度，零网络零密钥，与 Leaflet 视觉一致 */
async function renderOfflineGridTile(z: number, x: number, y: number): Promise<ArrayBuffer> {
  const key = `${z}/${x}/${y}`;
  const cached = gridTileCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return new ArrayBuffer(0);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new ArrayBuffer(0);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, size, size);
  const n = Math.pow(2, z);
  const step = z <= 3 ? 30 : z <= 5 ? 10 : z <= 7 ? 5 : z <= 9 ? 1 : 0.2;
  const lng0 = (x / n) * 360 - 180;
  const lng1 = ((x + 1) / n) * 360 - 180;
  const latOf = (ty: number): number => {
    const r = Math.PI - (2 * Math.PI * ty) / n;
    return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(r) - Math.exp(-r)));
  };
  const latTop = latOf(y);
  const latBottom = latOf(y + 1);
  const toPxY = (lat: number): number => {
    const r = (lat * Math.PI) / 180;
    const my = Math.log(Math.tan(Math.PI / 4 + r / 2));
    return ((Math.PI - my) / (2 * Math.PI) * n - y) * size;
  };
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.font = '10px sans-serif';
  ctx.fillStyle = '#64748b';
  const firstLng = Math.ceil(lng0 / step) * step;
  for (let lng = firstLng; lng <= lng1 + 1e-9; lng += step) {
    const px = ((lng - lng0) / (lng1 - lng0)) * size;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, size);
    ctx.stroke();
    if (px > 2 && px < size - 44) ctx.fillText(`${Number(lng.toFixed(2))}°`, px + 3, 13);
  }
  const firstLat = Math.ceil(latBottom / step) * step;
  for (let lat = firstLat; lat <= latTop + 1e-9; lat += step) {
    const py = Math.max(0, Math.min(size, toPxY(lat)));
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(size, py);
    ctx.stroke();
    if (py > 12 && py < size - 2) ctx.fillText(`${Number(lat.toFixed(2))}°`, 3, py - 3);
  }
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('离线经纬网瓦片编码失败'))), 'image/png');
  });
  const data = await blob.arrayBuffer();
  if (gridTileCache.size > 400) gridTileCache.clear();
  gridTileCache.set(key, data);
  return data;
}

/** 注册 COG / PMTiles、WMS 1.3.0 轴序与离线经纬网自定义协议（MapLibre 原生 addProtocol 能力） */
export function ensureMapLibreProtocols(): void {
  if (protocolsReady) return;
  protocolsReady = true;
  try {
    maplibregl.addProtocol('cog', cogProtocol);
  } catch (err) {
    console.warn('[MapLibre] COG 协议注册失败', err);
  }
  try {
    const protocol = new Protocol();
    maplibregl.addProtocol('pmtiles', protocol.tile.bind(protocol));
  } catch (err) {
    console.warn('[MapLibre] PMTiles 协议注册失败', err);
  }
  // MapLibre 只会对 http(s) 瓦片模板替换 {bbox-epsg-3857}，自定义协议会原样收到占位符；
  // 因此在 wgs-wms:// 请求中附带 __z/__x/__y，由协议按 EPSG:3857 自行计算 bbox，
  // 并按 WMS 1.3.0 要求交换轴序（minLat,minLon,maxLat,maxLon），1.1.1 保持 minLon,minLat,...。
  maplibregl.addProtocol('wgs-wms', async (params) => {
    const raw = params.url.slice('wgs-wms://'.length);
    const u = new URL(raw, typeof location !== 'undefined' ? location.href : 'http://localhost');
    const version = u.searchParams.get('version') ?? u.searchParams.get('VERSION') ?? '1.3.0';
    const z = Number(u.searchParams.get('__z'));
    const x = Number(u.searchParams.get('__x'));
    const y = Number(u.searchParams.get('__y'));
    u.searchParams.delete('__z');
    u.searchParams.delete('__x');
    u.searchParams.delete('__y');
    if (version.startsWith('1.3')) {
      for (const k of [...u.searchParams.keys()]) if (k.toLowerCase() === 'srs') u.searchParams.delete(k);
    } else {
      for (const k of [...u.searchParams.keys()]) if (k.toLowerCase() === 'crs') u.searchParams.delete(k);
    }
    const bboxKey = [...u.searchParams.keys()].find((k) => k.toLowerCase() === 'bbox');
    if (bboxKey && Number.isFinite(z) && Number.isFinite(x) && Number.isFinite(y)) {
      const n = Math.pow(2, z);
      const half = 20037508.342789244;
      const minX = -half + (x / n) * 2 * half;
      const maxX = -half + ((x + 1) / n) * 2 * half;
      const maxY = half - (y / n) * 2 * half;
      const minY = half - ((y + 1) / n) * 2 * half;
      const bbox = version.startsWith('1.3')
        ? [minY, minX, maxY, maxX]
        : [minX, minY, maxX, maxY];
      u.searchParams.set(bboxKey, bbox.map((v) => v.toFixed(2)).join(','));
    }
    const resp = await fetch(u.toString());
    if (!resp.ok) throw new Error(`WMS 瓦片请求失败：${resp.status}`);
    return { data: await resp.arrayBuffer() };
  });
  maplibregl.addProtocol('wgs-grid', async (params) => {
    const m = /^wgs-grid:\/\/(\d+)\/(\d+)\/(\d+)/.exec(params.url);
    if (!m) return { data: new ArrayBuffer(0) };
    return { data: await renderOfflineGridTile(Number(m[1]), Number(m[2]), Number(m[3])) };
  });
}

/** 离线经纬网底图定义：供引擎构造与底图切换共用 */
export function offlineGridSpec(): {
  def: { id: string; name: string; type: 'xyz'; basemap: boolean; visible: boolean };
  spec: { sources: Array<[string, unknown]>; layers: Array<Record<string, unknown>> };
} {
  return {
    def: { id: 'wgs-offline-grid', name: '离线经纬网', type: 'xyz', basemap: true, visible: true },
    spec: {
      sources: [['wgs-s-offline-grid', {
        type: 'raster', tiles: ['wgs-grid://{z}/{x}/{y}'], tileSize: 256, minzoom: 0, maxzoom: 22,
      }]],
      layers: [
        { id: 'wgs-l-offline-grid-bg', type: 'background', paint: { 'background-color': '#f8fafc' } },
        {
          id: 'wgs-l-offline-grid-tile', type: 'raster', source: 'wgs-s-offline-grid',
          paint: { 'raster-opacity': 1, 'raster-fade-duration': 0 },
        },
      ],
    },
  };
}

export function asServiceHandle(rec: MapLibreLayerRecord, bus: EventBus): ServiceLayerHandle {
  return {
    get id() { return rec.id; },
    remove: () => { bus.emit('service:remove', { id: rec.id }); },
    update: (next) => {
      if (next.visible !== undefined) bus.emit('service:update', { id: rec.id, ...next });
    },
    on: (event: string, cb: EventHandler) => bus.on(`layer:${rec.id}:${event}`, cb),
    off: (event: string, cb: EventHandler) => bus.off(`layer:${rec.id}:${event}`, cb),
  };
}

/** 将 {0-7} / {a-c} 子域模板展开为 MapLibre tiles 数组（天地图等服务的通用写法） */
export function expandTileSubdomains(url: string): string[] {
  const numeric = /\{(\d+)-(\d+)\}/.exec(url);
  if (numeric) {
    const start = Number(numeric[1]);
    const end = Math.min(Number(numeric[2]), start + 15);
    return Array.from({ length: end - start + 1 }, (_, i) => url.replace(numeric[0], String(start + i)));
  }
  const alpha = /\{([a-z])-([a-z])\}/i.exec(url);
  if (alpha) {
    const start = alpha[1].charCodeAt(0);
    const end = Math.min(alpha[2].charCodeAt(0), start + 15);
    return Array.from({ length: end - start + 1 }, (_, i) => url.replace(alpha[0], String.fromCharCode(start + i)));
  }
  return [url];
}

/** MapLibre 5 在 Worker 内用 new Request(url) 拉取矢量瓦片，相对路径会抛 Failed to parse URL；需归一化为绝对 URL */
function absoluteTileUrl(url: string): string {
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url) || /^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
  // new URL 会把 {z}/{x}/{y} 编码为 %7B...%7D，导致 MapLibre 无法替换瓦片占位符，需还原花括号
  return new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost').toString()
    .replace(/%7B/gi, '{').replace(/%7D/gi, '}');
}

/** 统一注册栅格瓦片源 */
function addRaster(
  deps: MapLibreServiceDeps,
  def: { id?: string; name?: string; type: never; url: string; tiles?: string[]; tileSize?: number; scheme?: 'xyz' | 'tms'; minZoom?: number; maxZoom?: number; opacity?: number; zIndex?: number; visible?: boolean; basemap?: boolean; attribution?: string; autoFit?: AutoFitInput; bounds?: Bounds },
): MapLibreLayerRecord {
  const id = def.id || nextId('raster');
  const sourceId = `wgs-s-${id}`;
  const tiles = (def.tiles?.length ? def.tiles : [def.url]).flatMap(expandTileSubdomains);
  const source: Record<string, unknown> = {
    type: 'raster',
    tiles,
    tileSize: def.tileSize ?? 256,
    minzoom: def.minZoom ?? 0,
    maxzoom: def.maxZoom ?? 22,
    attribution: def.attribution,
  };
  if (def.scheme === 'tms') source.scheme = 'tms';
  return deps.layers.register({
    id, name: def.name ?? id, type: def.type, basemap: def.basemap,
    visible: def.visible, opacity: def.opacity, zIndex: def.zIndex,
    minZoom: def.minZoom, maxZoom: def.maxZoom, bounds: def.bounds,
    autoFit: def.autoFit as never,
  }, {
    sources: [[sourceId, source]],
    layers: [{
      id: `wgs-l-${id}-raster`, type: 'raster', source: sourceId,
      minzoom: def.minZoom ?? 0, maxzoom: def.maxZoom ?? 22,
      paint: { 'raster-opacity': def.opacity ?? 1, 'raster-fade-duration': 0 },
    }],
  });
}

export function addXyz(deps: MapLibreServiceDeps, url: string, opts: Record<string, unknown> = {}): MapLibreLayerRecord {
  return addRaster(deps, { ...opts, type: 'xyz' as never, url });
}

export function addTms(deps: MapLibreServiceDeps, url: string, opts: TmsOptions = {}): MapLibreLayerRecord {
  return addRaster(deps, { ...opts, type: 'tms' as never, url, scheme: 'tms' });
}

export function addWms(deps: MapLibreServiceDeps, url: string, params: Record<string, unknown> = {}, opts: Record<string, unknown> = {}): MapLibreLayerRecord {
  const version = String(params.version ?? opts.version ?? '1.3.0');
  const base = ensureKvp(url, {
    service: 'WMS', request: 'GetMap', version,
    layers: String(params.layers ?? ''),
    styles: String(params.styles ?? ''),
    format: String(params.format ?? 'image/png'),
    transparent: String(params.transparent ?? 'true'),
    width: '256', height: '256',
    ...(version.startsWith('1.3') ? { crs: 'EPSG:3857' } : { srs: 'EPSG:3857' }),
    bbox: '{bbox-epsg-3857}',
    __z: '{z}', __x: '{x}', __y: '{y}',
  }).replace(/%7B(z|x|y)%7D/g, (_m, k: string) => `{${k}}`);
  return addRaster(deps, {
    ...opts, type: 'wms' as never, url: `wgs-wms://${base}`,
    minZoom: opts.minZoom as number | undefined,
    maxZoom: opts.maxZoom as number | undefined,
  });
}

export function addWmts(deps: MapLibreServiceDeps, url: string, layer: string, opts: Record<string, unknown> = {}): MapLibreLayerRecord {
  const template = String(opts.template ?? `${url.replace(/\?.*$/, '')}?service=WMTS&request=GetTile&version=1.0.0&layer=${encodeURIComponent(layer)}&style=default&format=image/png&tilematrixset=EPSG:3857&tilematrix={z}&tilerow={y}&tilecol={x}`);
  return addRaster(deps, { ...opts, type: 'wmts' as never, url: template });
}

export async function addWmtsFromCapabilities(deps: MapLibreServiceDeps, url: string, layer: string, opts: Record<string, unknown> = {}): Promise<MapLibreLayerRecord> {
  // 复用调用方已解析的 capabilities，避免对 EOX 等限流服务重复请求 GetCapabilities
  const cap = (opts.capabilities as WmtsCapabilitiesInfo | undefined)
    ?? await getWmtsCapabilities(String(opts.capabilitiesUrl ?? url), opts);
  const template = wmtsTileTemplate(cap, layer, {
    ...opts,
    style: (opts.wmtsStyle ?? opts.style) as string | undefined,
  } as never);
  return addRaster(deps, { ...opts, type: 'wmts' as never, url: template });
}

export async function getWmtsCapabilities(
  url: string,
  opts: { headers?: Record<string, string>; withCredentials?: boolean; force?: boolean } = {},
): Promise<WmtsCapabilitiesInfo> {
  return fetchWmtsCapabilities(url, opts);
}

export function addArcgisRest(deps: MapLibreServiceDeps, url: string, opts: Record<string, unknown> = {}): MapLibreLayerRecord {
  const base = url.replace(/\/+$/, '');
  const tile = /\/tile\//i.test(base) ? base : `${base}/tile/{z}/{y}/{x}`;
  return addRaster(deps, { ...opts, type: 'arcgis-rest' as never, url: tile });
}

export async function addTileJson(deps: MapLibreServiceDeps, url: string, opts: TileJsonOptions = {}): Promise<MapLibreLayerRecord> {
  const meta = await fetchJson<{ tiles?: string[]; minzoom?: number; maxzoom?: number; bounds?: number[] }>(url, opts);
  const idx = opts.tileIndex ?? 0;
  const tiles = meta.tiles ?? [url];
  const tile = tiles[idx] ?? tiles[0];
  const bounds = meta.bounds?.length === 4 ? meta.bounds as Bounds : undefined;
  return addRaster(deps, {
    id: opts.id, name: opts.name, type: 'tilejson' as never,
    url: tile, tiles: [tile], minZoom: meta.minzoom, maxZoom: meta.maxzoom,
    opacity: opts.opacity, zIndex: opts.zIndex, visible: opts.visible, bounds,
  });
}

export async function addOgcApiTiles(deps: MapLibreServiceDeps, url: string, opts: OgcApiOptions = {}): Promise<MapLibreLayerRecord> {
  const template = await fetchOgcApiTilesTemplate(url, opts);
  return addRaster(deps, { ...opts, type: 'ogc-api-tiles' as never, url: template });
}

export function addOgcApiMaps(deps: MapLibreServiceDeps, url: string, opts: OgcApiOptions = {}): Promise<MapLibreLayerRecord> {
  return fetchOgcApiMapsId(url, opts).then((id) => {
    const base = url.replace(/\/+$/, '');
    return addRaster(deps, { ...opts, type: 'ogc-api-tiles' as never, url: `${base}/maps/${encodeURIComponent(id)}/tiles/{z}/{y}/{x}` });
  });
}

/** 将 WFS / OGC API Features 的 GeoJSON 数据注册为 MapLibre 矢量图层 */
export function addGeoJsonResult(
  deps: MapLibreServiceDeps,
  id: string,
  name: string,
  type: MapLibreLayerRecord['type'],
  collection: GeoJsonFeatureCollection,
  opts: { style?: unknown; opacity?: number; zIndex?: number; visible?: boolean; basemap?: boolean; autoFit?: never; bounds?: Bounds } = {},
): MapLibreLayerRecord {
  const spec = buildGeoJsonSpec(id, collection, { style: opts.style as never });
  return deps.layers.register({
    id, name, type, basemap: opts.basemap,
    opacity: opts.opacity, zIndex: opts.zIndex, visible: opts.visible,
    bounds: opts.bounds, autoFit: opts.autoFit,
  }, spec);
}

/** WFS GetFeature（1.1.0 / 2.0.0，自动处理 EPSG:4326 bbox 轴序） */
export async function fetchWfsGeoJson(
  url: string,
  typeName: string,
  opts: WfsOptions & { bbox?: Bounds } = {},
): Promise<GeoJsonFeatureCollection> {
  const version = String(opts.version ?? '2.0.0');
  const extra: Record<string, string> = {};
  for (const [k, v] of Object.entries(opts.params ?? {})) {
    if (v !== undefined && v !== null) extra[k] = String(v);
  }
  const params: Record<string, string> = {
    service: 'WFS', request: 'GetFeature', version,
    typeName: typeName.split(',')[0], outputFormat: 'application/json',
    ...extra,
  };
  if (opts.bbox) {
    const b = opts.bbox.map(String);
    // WFS 1.1.0 对 EPSG:4326 使用 axis order lat,lon
    params.bbox = version === '1.1.0' ? [b[1], b[0], b[3], b[2]].join(',') : b.join(',');
    params.srsName = 'EPSG:4326';
  }
  if (opts.count !== undefined) params.count = String(opts.count);
  if (opts.maxFeatures !== undefined) params.maxFeatures = String(opts.maxFeatures);
  if (opts.cqlFilter) params.CQL_FILTER = String(opts.cqlFilter);
  const req = ensureKvp(url, params);
  const json = await fetchJson<unknown>(req, opts);
  return normalizeFeatureCollection(json);
}

export async function addWfs(deps: MapLibreServiceDeps, url: string, typeName: string, opts: WfsOptions = {}): Promise<MapLibreLayerRecord> {
  const id = opts.id || nextId('wfs');
  const collection = await fetchWfsGeoJson(url, typeName, opts);
  return addGeoJsonResult(deps, id, opts.name ?? typeName, 'wfs', collection, opts as never);
}

export async function addOgcApiFeatures(deps: MapLibreServiceDeps, url: string, collection: string, opts: OgcApiOptions = {}): Promise<MapLibreLayerRecord> {
  const base = url.replace(/\/+$/, '');
  const req = ensureKvp(`${base}/collections/${encodeURIComponent(collection)}/items`, { f: 'json', limit: String(opts.limit ?? 1000) });
  const json = await fetchJson<unknown>(req, opts);
  const id = opts.id || nextId('ogc-features');
  return addGeoJsonResult(deps, id, opts.name ?? collection, 'ogc-api-features', normalizeFeatureCollection(json), opts as never);
}

function rawLayersFirst(styleDoc: Record<string, unknown> | null): Record<string, unknown> | undefined {
  const layers = Array.isArray(styleDoc?.layers) ? styleDoc!.layers as Array<Record<string, unknown>> : [];
  return layers.find((l) => Boolean(l['source-layer']));
}

/** MVT / MapLibre Style JSON：原生 vector source + GPU 矢量图层 */
export async function addMvt(deps: MapLibreServiceDeps, url: string, style: string | Record<string, unknown>, opts: MvtOptions = {}): Promise<MapLibreLayerRecord> {
  ensureMapLibreProtocols();
  let styleDoc: Record<string, unknown> | null = null;
  if (typeof style === 'string' && /^\s*\{/.test(style)) {
    styleDoc = JSON.parse(style) as Record<string, unknown>;
  } else if (typeof style === 'string' && /^https?:|^\//.test(style)) {
    styleDoc = await fetchJson<Record<string, unknown>>(style, opts);
  } else if (style && typeof style === 'object') {
    styleDoc = style;
  }
  const id = opts.id || nextId('mvt');
  const sourceId = `wgs-s-${id}`;
  const srcEntries = Object.entries((styleDoc?.sources ?? {}) as Record<string, unknown>);
  const vectorEntry = opts.source
    ? [opts.source, (styleDoc?.sources as Record<string, unknown>)?.[opts.source]]
    : srcEntries.find(([, s]) => (s as { type?: string })?.type === 'vector') ?? srcEntries[0];
  const srcSpec = (vectorEntry?.[1] ?? {}) as Record<string, unknown>;
  const sourceLayer = (opts as { sourceLayer?: string }).sourceLayer
    ?? String((rawLayersFirst(styleDoc)?.['source-layer']) ?? '');
  const vectorSource: Record<string, unknown> = {
    type: 'vector',
    minzoom: Number(srcSpec.minzoom ?? 0),
    maxzoom: Number(srcSpec.maxzoom ?? 22),
  };
  if (Array.isArray(srcSpec.tiles)) vectorSource.tiles = srcSpec.tiles.map((t: unknown) => absoluteTileUrl(String(t)));
  else if (srcSpec.type === 'vector' && srcSpec.url) vectorSource.url = absoluteTileUrl(String(srcSpec.url));
  else if (String(url).startsWith('pmtiles://') || String(url).endsWith('.pmtiles')) vectorSource.url = String(url).startsWith('pmtiles://') ? url : `pmtiles://${absoluteTileUrl(String(url))}`;
  else if (String(url).startsWith('http') || String(url).startsWith('/')) vectorSource.tiles = [absoluteTileUrl(String(url))];
  else vectorSource.url = absoluteTileUrl(String(url));
  const rawLayers = (styleDoc?.layers ?? []) as Array<Record<string, unknown>>;
  const filtered = opts.layers?.length
    ? rawLayers.filter((l) => opts.layers!.includes(String(l.id)))
    : rawLayers;
  const fallback: Array<Record<string, unknown>> = sourceLayer ? [
    { id: `wgs-l-${id}-fill`, type: 'fill', source: sourceId, 'source-layer': sourceLayer, paint: { 'fill-color': '#3b82f6', 'fill-opacity': 0.35 } },
    { id: `wgs-l-${id}-line`, type: 'line', source: sourceId, 'source-layer': sourceLayer, paint: { 'line-color': '#1d4ed8', 'line-width': 1.5 } },
  ] : [
    { id: `wgs-l-${id}-circle`, type: 'circle', source: sourceId, paint: { 'circle-radius': 6, 'circle-color': '#2563eb' } },
  ];
  const mlLayers = (filtered.length ? filtered : fallback).map((l) => ({
    ...l,
    id: String(l.id).startsWith('wgs-l-') ? String(l.id) : `wgs-l-${id}-${String(l.id)}`,
    source: sourceId,
    ...(sourceLayer && !l['source-layer'] ? { 'source-layer': sourceLayer } : {}),
    minzoom: l.minzoom ?? 0,
    maxzoom: l.maxzoom ?? 22,
  }));
  return deps.layers.register({
    id, name: opts.name ?? id, type: 'mvt', opacity: opts.opacity, zIndex: opts.zIndex, visible: opts.visible,
  }, { sources: [[sourceId, vectorSource]], layers: mlLayers });
}

/** PMTiles：MapLibre addProtocol('pmtiles') 原生矢量瓦片，GPU 渲染 + 要素拾取 */
export async function addPmtiles(deps: MapLibreServiceDeps, url: string, opts: PmtilesOptions = {}): Promise<MapLibreLayerRecord> {
  ensureMapLibreProtocols();
  const id = opts.id || nextId('pmtiles');
  const sourceId = `wgs-s-${id}`;
  const rawUrl = url.startsWith('pmtiles://') ? url.slice('pmtiles://'.length) : url;
  const pmtilesUrl = `pmtiles://${absoluteTileUrl(rawUrl)}`;
  const source: Record<string, unknown> = { type: 'vector', url: pmtilesUrl };
  let sourceLayers: string[] = [];
  try {
    const archive = new PMTiles(absoluteTileUrl(rawUrl));
    const meta = await archive.getMetadata() as { vector_layers?: Array<{ id?: string }> } | null;
    sourceLayers = (meta?.vector_layers ?? []).map((l) => String(l.id ?? '')).filter(Boolean);
  } catch { /* 元数据不可用时回退到默认层名 */ }
  if (!sourceLayers.length) sourceLayers = [String((opts as { sourceLayer?: string }).sourceLayer ?? 'default')];
  const defLayers: Array<Record<string, unknown>> = [];
  for (const sl of sourceLayers) {
    defLayers.push(
      { id: `wgs-l-${id}-${sl}-fill`, type: 'fill', source: sourceId, 'source-layer': sl,
        paint: { 'fill-color': '#0ea5e9', 'fill-opacity': 0.32 } },
      { id: `wgs-l-${id}-${sl}-line`, type: 'line', source: sourceId, 'source-layer': sl,
        paint: { 'line-color': '#0284c7', 'line-width': 1.2 } },
      { id: `wgs-l-${id}-${sl}-circle`, type: 'circle', source: sourceId, 'source-layer': sl,
        paint: { 'circle-radius': 5, 'circle-color': '#0284c7', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1 } },
    );
  }
  return deps.layers.register({
    id, name: opts.name ?? id, type: 'pmtiles', opacity: opts.opacity, zIndex: opts.zIndex, visible: opts.visible,
  }, { sources: [[sourceId, source]], layers: defLayers });
}

/** 原生 raster-dem 地形 + hillshade + sky（MapLibre 特有亮点） */
export interface MapLibreTerrainServiceOptions extends TerrainOptions {
  encoding?: 'mapbox' | 'terrarium';
  maxzoom?: number;
  hillshade?: boolean;
  sky?: boolean;
  id?: string;
  name?: string;
  visible?: boolean;
  opacity?: number;
  zIndex?: number;
}

/**
 * 将 COG 地址归一化为 MapLibre `cog://` 协议 URL。
 * 支持 #dem（高程）与 #color:Scheme,min,max,modifiers（单波段色带）片段，
 * 与 @geomatico/maplibre-cog-protocol 的 URL 约定一致。
 */
export function toCogProtocolUrl(url: string, opts: MapLibreCogOptions = {}): string {
  let raw = url.trim();
  if (raw.startsWith('cog://')) raw = raw.slice('cog://'.length);
  if (raw.includes('#')) raw = raw.split('#')[0];
  const abs = /^(https?:|blob:|data:)/i.test(raw)
    ? raw
    : typeof location !== 'undefined' ? new URL(raw, location.href).toString() : raw;
  let fragment = '';
  if (opts.dem) {
    fragment = '#dem';
  } else if (opts.colorScheme) {
    const min = opts.colorMin ?? 0;
    const max = opts.colorMax ?? 1;
    const mods = `${opts.colorContinuous ? 'c' : ''}${opts.colorReverse ? '-' : ''}`;
    fragment = `#color:${opts.colorScheme},${min},${max}${mods ? `,${mods}` : ''}`;
  }
  return `cog://${abs}${fragment}`;
}

/** COG（Cloud Optimized GeoTIFF）栅格源：HTTP Range 按需读取内嵌瓦片，无需瓦片服务器 */
export function addCog(
  deps: MapLibreServiceDeps,
  url: string,
  opts: MapLibreCogOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? nextId('cog');
  const sourceId = `wgs-s-${id}`;
  const cogUrl = toCogProtocolUrl(url, opts);
  const source: Record<string, unknown> = {
    type: opts.dem ? 'raster-dem' : 'raster',
    url: cogUrl,
    tileSize: opts.tileSize ?? 256,
  };
  const layerId = `wgs-l-${id}-${opts.dem ? 'hillshade' : 'raster'}`;
  const layer: Record<string, unknown> = opts.dem
    ? {
      id: layerId, type: 'hillshade', source: sourceId,
      paint: { 'hillshade-exaggeration': 0.35 },
    }
    : {
      id: layerId, type: 'raster', source: sourceId,
      paint: { 'raster-opacity': opts.opacity ?? 1, 'raster-fade-duration': 0 },
    };
  const rec = deps.layers.register({
    id, name: opts.name ?? id, type: 'cog',
    visible: opts.visible, opacity: opts.opacity,
    minZoom: opts.minZoom, maxZoom: opts.maxZoom, zIndex: opts.zIndex,
    metadata: { cogUrl, dem: Boolean(opts.dem) },
  }, {
    sources: [[sourceId, source]],
    layers: opts.dem && opts.hillshade === false ? [] : [layer],
  });
  if (opts.dem) {
    whenStyleReady(deps.map, () => {
      if (deps.map.getSource(sourceId)) {
        deps.map.setTerrain({ source: sourceId, exaggeration: opts.exaggeration ?? 1.5 });
      }
    });
  }
  return rec;
}

export function addTerrain(
  deps: MapLibreServiceDeps,
  url: string,
  opts: MapLibreTerrainServiceOptions = {},
): ServiceCapabilityInfo & { id: string; sourceId: string; remove(): void } {
  const id = opts.id || nextId('terrain');
  const sourceId = `wgs-s-${id}`;
  const encoding = String(opts.encoding ?? (/terrarium/i.test(url) ? 'terrarium' : 'mapbox')) as 'mapbox' | 'terrarium';
  const exaggeration = Number(opts.exaggeration ?? 1.5);
  const map = deps.map;
  whenStyleReady(map, () => {
    if (!map.getSource(sourceId)) {
      map.addSource(sourceId, {
        type: 'raster-dem',
        ...(/tilejson|\.json(\?|$)/i.test(url) ? { url } : { tiles: [url] }),
        tileSize: 256,
        encoding,
        maxzoom: Number(opts.maxzoom ?? 14),
      } as never);
    }
    map.setTerrain({ source: sourceId, exaggeration });
    if (opts.sky !== false) {
      try { map.setSky({ 'sky-color': '#87ceeb', 'horizon-color': '#e0f2fe', 'sky-horizon-blend': 0.5 }); } catch { /* 版本兼容 */ }
    }
  });
  const layerIds: string[] = [];
  const hlLayer: Record<string, unknown> = {
    id: `wgs-l-${id}-hillshade`, type: 'hillshade', source: sourceId,
    paint: {
      'hillshade-exaggeration': 0.45,
      'hillshade-shadow-color': '#1e293b',
      'hillshade-highlight-color': '#ffffff',
    },
  };
  if (opts.hillshade !== false) layerIds.push(String(hlLayer.id));
  // 直接传 Style Specification 给 register；map.getLayer() 返回的是内部 StyleLayer 实例，不能直接用于 addLayer
  const rec = deps.layers.register({
    id, name: opts.name ?? id, type: 'terrain', visible: opts.visible, opacity: opts.opacity, zIndex: opts.zIndex,
  }, { sources: [], layers: opts.hillshade !== false ? [hlLayer] : [] });
  rec.sourceIds.push(sourceId);
  return {
    supported: true, requiredEngine: 'cesium', reason: 'MapLibre 原生 raster-dem 地形',
    id, sourceId,
    remove: () => {
      map.setTerrain(null);
      deps.layers.remove(id);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    },
  };
}

/** 覆盖图 / WCS / OGC API Coverages：公开 PNG/JPEG 瓦片或图片源 */
export function addCoverageRaster(deps: MapLibreServiceDeps, id: string, name: string, type: MapLibreLayerRecord['type'], url: string, bounds?: Bounds): MapLibreLayerRecord {
  if (/\.(png|jpe?g|webp)(\?|$)/i.test(url) && bounds) {
    const sourceId = `wgs-s-${id}`;
    return deps.layers.register({
      id, name, type, bounds,
    }, {
      sources: [[sourceId, { type: 'image', url, coordinates: [
        [bounds[0], bounds[3]], [bounds[2], bounds[3]], [bounds[2], bounds[1]], [bounds[0], bounds[1]],
      ] }]],
      layers: [{ id: `wgs-l-${id}-image`, type: 'raster', source: sourceId, paint: { 'raster-opacity': 0.9, 'raster-fade-duration': 0 } }],
    });
  }
  return addRaster(deps, { id, name, type: type as never, url });
}

export function addWcs(deps: MapLibreServiceDeps, url: string, coverage: string, opts: WcsOptions = {}): ServiceLayerHandle {
  const id = opts.id || nextId('wcs');
  const req = ensureKvp(url, {
    service: 'WCS', version: '2.0.1', request: 'GetCoverage',
    coverageId: coverage, format: 'image/png',
  });
  const rec = addCoverageRaster(deps, id, opts.name ?? coverage, 'wcs', req, opts.bbox);
  return asServiceHandle(rec, deps.bus);
}

export function addOgcApiCoverages(deps: MapLibreServiceDeps, url: string, coverage: string, opts: OgcApiOptions = {}): ServiceLayerHandle {
  const id = opts.id || nextId('ogc-coverage');
  const base = url.replace(/\/+$/, '');
  const req = `${base}/coverages/${encodeURIComponent(coverage)}?f=image/png`;
  const rec = addCoverageRaster(deps, id, opts.name ?? coverage, 'ogc-api-coverages', req, opts.bbox);
  return asServiceHandle(rec, deps.bus);
}

export async function executeWfsTransaction(
  layerId: string,
  changes: WfsTransactionOptions,
  opts: { headers?: Record<string, string>; withCredentials?: boolean } = {},
): Promise<WfsTransactionResult> {
  const base = layerId.split('?')[0];
  const u = new URL(base, typeof location !== 'undefined' ? location.href : 'http://localhost');
  u.searchParams.set('service', 'WFS');
  u.searchParams.set('request', 'Transaction');
  u.searchParams.set('version', '2.0.0');
  const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const posList = (geom: Record<string, unknown> | undefined): string => {
    const flat = (arr: unknown): string => {
      if (!Array.isArray(arr)) return '';
      if (typeof arr[0] === 'number' && typeof arr[1] === 'number') return `${arr[0]} ${arr[1]}`;
      return arr.map(flat).filter(Boolean).join(' ');
    };
    return flat(geom?.coordinates);
  };
  const parts: string[] = [];
  const insertIds: string[] = [];
  for (const f of changes.insert ?? []) {
    const fid = String(f.id ?? `new-${nextId('fid')}`);
    insertIds.push(fid);
    parts.push(`<wfs:Insert><wfs:FeatureCollection><gml:Point srsName="EPSG:4326"><gml:pos>${posList(f.geometry as never) || '0 0'}</gml:pos></gml:Point></wfs:FeatureCollection></wfs:Insert>`);
  }
  for (const f of changes.update ?? []) {
    const fid = String(f.id ?? '');
    parts.push(`<wfs:Update typeName="${esc(fid.split('.')[0])}"><wfs:Property><wfs:ValueReference>the_geom</wfs:ValueReference><gml:Point srsName="EPSG:4326"><gml:pos>${posList(f.geometry as never) || '0 0'}</gml:pos></gml:Point></wfs:Property><ogc:Filter><ogc:FeatureId fid="${esc(fid)}"/></ogc:Filter></wfs:Update>`);
  }
  for (const f of changes.delete ?? []) {
    const fid = String(f.id ?? '');
    parts.push(`<wfs:Delete typeName="${esc(fid.split('.')[0])}"><ogc:Filter><ogc:FeatureId fid="${esc(fid)}"/></ogc:Filter></wfs:Delete>`);
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?><wfs:Transaction xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:ogc="http://www.opengis.net/ogc" service="WFS" version="2.0.0">${parts.join('')}</wfs:Transaction>`;
  const resp = await fetch(u.toString(), {
    method: 'POST', body: xml,
    headers: { 'Content-Type': 'text/xml; charset=utf-8', ...(opts.headers ?? {}) },
    credentials: opts.withCredentials ? 'include' : 'same-origin',
  });
  if (!resp.ok) throw new SdkError('SERVICE_LOAD_FAILED', `WFS-T 事务请求失败：${resp.status}`);
  const text = await resp.text();
  const count = (name: string): number => {
    const m = text.match(new RegExp(`<wfs:${name}[^>]*>([^<]*)</wfs:${name}>`, 'i'));
    return m ? Number(m[1]) || 0 : 0;
  };
  return {
    totalInserted: count('totalInserted') || (changes.insert?.length ?? 0),
    totalUpdated: count('totalUpdated') || (changes.update?.length ?? 0),
    totalDeleted: count('totalDeleted') || (changes.delete?.length ?? 0),
    insertIds,
  };
}

export async function parseShapefileFeatures(zip: ArrayBuffer | Uint8Array | string): Promise<GeoJsonFeatureCollection> {
  const mod = await import('shpjs');
  const shp = (mod.default ?? mod) as (data: unknown) => Promise<unknown>;
  const raw = await shp(zip as never);
  const lists = Array.isArray(raw) ? raw : [raw];
  return normalizeFeatureCollection(lists[0]);
}

export function addCsw(_deps: MapLibreServiceDeps, url: string, query: CswQuery, opts: ServiceFetchOptions = {}): Promise<CswResult> {
  return fetchCsw(url, query, opts);
}

export function addWps(url: string, processId: string, opts: ServiceFetchOptions = {}): WpsHandle {
  return executeWps(url, processId, opts);
}

export async function addServiceBatch(
  engine: Record<string, unknown>,
  list: readonly ServiceBatchItem[],
  opts: ServiceBatchOptions = {},
): Promise<ServiceBatchResult> {
  const succeeded: ServiceBatchResult['succeeded'] = [];
  const failed: ServiceBatchResult['failed'] = [];
  const bus = engine.bus as EventBus | undefined;
  const toHandle = (result: unknown, id: string | undefined): ServiceLayerHandle => {
    if (result && typeof result === 'object') {
      const r = result as Record<string, unknown>;
      if (typeof r.remove === 'function' && typeof r.update === 'function' && typeof r.on === 'function') {
        return r as unknown as ServiceLayerHandle;
      }
      if (bus && Array.isArray(r.layerIds)) {
        return asServiceHandle(result as MapLibreLayerRecord, bus);
      }
    }
    return {
      id: id ?? 'service',
      remove: () => undefined,
      update: () => undefined,
      on: () => undefined,
      off: () => undefined,
    };
  };
  for (const item of list) {
    const fn = engine[item.method];
    try {
      if (typeof fn !== 'function') throw new Error(`未知服务方法：${item.method}`);
      const result = await (fn as (...a: unknown[]) => unknown).apply(engine, [...(item.args ?? []), item.opts ?? {}]);
      const handle = toHandle(result, item.id);
      succeeded.push({ id: item.id ?? handle.id, handle });
      opts.onSuccess?.(handle);
    } catch (err) {
      const error = err instanceof SdkError ? err : new SdkError('SERVICE_LOAD_FAILED', String(err instanceof Error ? err.message : err));
      failed.push({ id: item.id, error });
      opts.onError?.(error);
      if (opts.continueOnError === false) break;
    }
  }
  return { total: list.length, succeeded, failed };
}

export const unsupported3d = (name: 'add3dTiles' | 'addI3s'): ServiceCapabilityInfo => ({
  supported: false, requiredEngine: 'cesium',
  reason: `引擎模型限制：${name} 为三维引擎专属能力，MapLibre 不支持`,
});
