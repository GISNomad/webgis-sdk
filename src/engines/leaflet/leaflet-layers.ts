/**
 * Leaflet 图层注册表：瓦片 / OGC 服务 / 矢量数据 / 图层树 / 分组 / 样式与排序。
 * 底图与所有叠加层均挂在独立 pane，保证 zIndex 与卷帘裁剪可控。
 */

import * as L from 'leaflet';
import { feature as topoFeature } from 'topojson-client';
import type {
  Bounds, GeoJsonFeature, GeoJsonFeatureCollection, GeoJsonGeometry, LayerDef,
  LayerFilterExpr, LayerGroupHandle, LayerTreeNode, LegendItem,
  StyleInput, StyleRuleFn,
} from '../../types';
import type { SpriteRegistry } from '../../types/style';
import { SdkError } from '../../types/common';
import { parseCsvWithCoords, parseCoordList } from '../../shared/data-parsers';
import { parseWkt } from '../../shared/wkt-parser';
import { parseWkb } from '../../shared/wkb-parser';
import { evalNode, styleResolver } from '../../shared/style-resolver';
import {
  EventBus, boundsOfGeoJson, createOfflineGridLayer,
  normalizeUrlTemplate, styleToPathOptions, toLatLng,
} from './leaflet-utils';
import { parseGml3Features } from './leaflet-services';
import { createLeafletMvtLayer } from './leaflet-mvt';
import { reprojectGeoJson } from './leaflet-services-extra';

export type LeafletLayerKind = 'tile' | 'vector' | 'grid';

export interface LeafletLayerRecord {
  id: string;
  name: string;
  type: string;
  url?: string;
  params?: Record<string, unknown>;
  kind: LeafletLayerKind;
  visible: boolean;
  opacity: number;
  zIndex: number;
  basemap?: boolean;
  legend?: LegendItem[];
  bounds?: Bounds;
  style?: StyleInput | StyleRuleFn;
  filter?: LayerFilterExpr | null;
  minZoom?: number;
  maxZoom?: number;
  extent?: Bounds | null;
  locked?: boolean;
  group?: string;
  pane?: string;
  layer?: L.Layer;
  geojson?: L.GeoJSON;
  features?: GeoJsonFeature[];
  status: 'pending' | 'ready' | 'error';
  error?: string;
}

export interface LeafletLayerManagerDeps {
  map: L.Map;
  bus: EventBus;
  sprites?: SpriteRegistry;
  onBounds?: (bounds: Bounds) => void;
}

function toOpacity(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;
}

function toZIndex(v: unknown, index: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : index;
}

/** 单调映射到 Leaflet pane 的安全 z-index 区间 */
export function paneZIndex(z: number): number {
  return Math.max(1, Math.min(699, Math.round(z + 210)));
}

function asFeatureCollection(input: unknown): GeoJsonFeatureCollection {
  if (!input || typeof input !== 'object') return { type: 'FeatureCollection', features: [] };
  const obj = input as Record<string, unknown>;
  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    return { type: 'FeatureCollection', features: obj.features as GeoJsonFeature[] };
  }
  if (obj.type === 'Feature') {
    return { type: 'FeatureCollection', features: [obj as unknown as GeoJsonFeature] };
  }
  if (typeof obj.type === 'string' && 'coordinates' in obj) {
    return {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: obj as unknown as GeoJsonGeometry }],
    };
  }
  return { type: 'FeatureCollection', features: [] };
}

function parseKmlGpx(text: string, kind: 'kml' | 'gpx'): GeoJsonFeatureCollection {
  if (typeof DOMParser === 'undefined') return { type: 'FeatureCollection', features: [] };
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const features: GeoJsonFeature[] = [];
  if (kind === 'kml') {
    for (const pm of Array.from(doc.getElementsByTagName('Placemark'))) {
      const name = pm.getElementsByTagName('name')[0]?.textContent ?? '';
      const pt = pm.getElementsByTagName('Point')[0];
      const line = pm.getElementsByTagName('LineString')[0];
      const poly = pm.getElementsByTagName('Polygon')[0];
      const coordText = (pt ?? line ?? poly)?.getElementsByTagName('coordinates')[0]?.textContent ?? '';
      const coords = coordText.trim().split(/\s+/).filter(Boolean).map((s) => {
        const [x, y] = s.split(',').map(Number);
        return [x, y];
      });
      if (!coords.length) continue;
      const geometry: GeoJsonGeometry = pt
        ? { type: 'Point', coordinates: coords[0] }
        : line
          ? { type: 'LineString', coordinates: coords }
          : { type: 'Polygon', coordinates: [coords] };
      features.push({ type: 'Feature', properties: { name }, geometry });
    }
  } else {
    for (const node of Array.from(doc.getElementsByTagName('wpt'))) {
      const lng = Number(node.getAttribute('lon'));
      const lat = Number(node.getAttribute('lat'));
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
      features.push({
        type: 'Feature',
        properties: { name: node.getElementsByTagName('name')[0]?.textContent ?? '' },
        geometry: { type: 'Point', coordinates: [lng, lat] },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

function matchesFilter(feature: GeoJsonFeature, expr: LayerFilterExpr | null | undefined, zoom = 0): boolean {
  if (!expr) return true;
  if (typeof expr === 'function') {
    try { return Boolean(expr((feature.properties ?? {}) as Record<string, unknown>, feature)); } catch { return true; }
  }
  try { return Boolean(evalNode(expr, feature, zoom)); } catch { return true; }
}

export class LeafletLayerManager {
  private records = new Map<string, LeafletLayerRecord>();
  private seq = 0;
  private groups = new Map<string, { name: string; children: string[]; visible: boolean; opacity: number }>();
  private paneSeq = 0;

  constructor(private readonly deps: LeafletLayerManagerDeps) {}

  get(id: string): LeafletLayerRecord | undefined { return this.records.get(id); }
  getAll(): LeafletLayerRecord[] { return Array.from(this.records.values()); }

  private ensurePane(rec: LeafletLayerRecord): string {
    const name = `wgs-pane-${rec.id.replace(/[^a-zA-Z0-9_-]/g, '_')}-${++this.paneSeq}`;
    const pane = this.deps.map.createPane(name);
    pane.style.zIndex = String(paneZIndex(rec.zIndex));
    // 铺满视口的 pane 只作为裁剪容器，命中测试交给具体图元（由 leaflet.css 控制）
    pane.style.pointerEvents = 'none';
    rec.pane = name;
    return name;
  }

  add(def: LayerDef): LeafletLayerRecord {
    const id = def.id ?? `layer-${++this.seq}`;
    if (this.records.has(id)) this.remove(id);
    const type = def.type.toLowerCase();
    const kind: LeafletLayerKind = this.kindOf(type, def);
    const record: LeafletLayerRecord = {
      id,
      name: def.name ?? id,
      type,
      url: def.url,
      params: def.params,
      kind,
      visible: def.visible !== false,
      opacity: toOpacity(def.opacity),
      zIndex: toZIndex(def.zIndex, this.records.size),
      basemap: def.basemap,
      legend: def.legend,
      bounds: def.bounds,
      style: def.style,
      minZoom: def.minZoom,
      maxZoom: def.maxZoom,
      status: 'pending',
    };
    this.records.set(id, record);
    const pane = this.ensurePane(record);
    try {
      this.mount(record, def, pane);
    } catch (err) {
      record.status = 'error';
      record.error = err instanceof Error ? err.message : String(err);
      this.deps.bus.emit('error', { id, error: record.error });
    }
    this.applyZoomRange(this.deps.map.getZoom());
    this.deps.bus.emit('layer:change', { action: 'add', id });
    this.deps.bus.emit('layer:added', { id, def });
    return record;
  }

  private kindOf(type: string, def: LayerDef): LeafletLayerKind {
    if (def.metadata?.offlineGrid === true || type === 'custom') return 'grid';
    if (['xyz', 'tms', 'wmts', 'wms', 'arcgis-rest', 'tilejson', 'ogc-api-tiles', 'ogc-api-maps', 'mvt', 'pmtiles'].includes(type)) return 'tile';
    return 'vector';
  }

  private mount(rec: LeafletLayerRecord, def: LayerDef, pane: string): void {
    const params = (def.params ?? {}) as Record<string, unknown>;
    const opts: L.TileLayerOptions = {
      pane,
      minZoom: def.minZoom,
      maxZoom: def.maxZoom ?? 19,
      opacity: rec.opacity,
      tms: def.type.toLowerCase() === 'tms' || params.tms === true,
      attribution: typeof params.attribution === 'string' ? params.attribution : undefined,
      crossOrigin: params.crossOrigin === 'anonymous' || params.crossOrigin === 'use-credentials'
        ? params.crossOrigin : true,
    };
    if (rec.basemap) opts.maxNativeZoom = typeof params.maxNativeZoom === 'number' ? params.maxNativeZoom : 18;

    switch (def.type.toLowerCase()) {
      case 'xyz':
      case 'tms':
      case 'arcgis-rest':
      case 'tilejson':
      case 'ogc-api-tiles': {
        if (!def.url) throw new SdkError('INVALID_CONFIG', `图层 ${rec.id} 缺少 url`);
        if (params.ogcMaps === true) {
          rec.layer = L.imageOverlay(def.url, [[-90, -180], [90, 180]], {
            pane, opacity: rec.opacity,
          });
          break;
        }
        const tpl = normalizeUrlTemplate(def.url);
        const tileOpts: L.TileLayerOptions = { ...opts };
        if (tpl.subdomains?.length) tileOpts.subdomains = tpl.subdomains;
        rec.layer = L.tileLayer(tpl.url, tileOpts);
        break;
      }
      case 'wms': {
        if (!def.url) throw new SdkError('INVALID_CONFIG', `WMS 图层 ${rec.id} 缺少 url`);
        const crsParam = params.crs ?? params.CRS;
        const version = String(params.version ?? params.VERSION ?? '1.1.1');
        rec.layer = L.tileLayer.wms(def.url, {
          ...opts,
          layers: String(params.layers ?? params.LAYERS ?? ''),
          format: String(params.format ?? params.FORMAT ?? 'image/png'),
          transparent: Boolean(params.transparent ?? params.TRANSPARENT ?? true),
          version,
          styles: params.styles !== undefined ? String(params.styles) : '',
          ...(typeof crsParam === 'string' ? { crs: /4326/i.test(crsParam) ? L.CRS.EPSG4326 : L.CRS.EPSG3857 } : {}),
        });
        break;
      }
      case 'wmts': {
        if (!def.url) throw new SdkError('INVALID_CONFIG', `WMTS 图层 ${rec.id} 缺少 url`);
        // 直接模板或 KVP GetTile 请求；Capabilities 解析见后续批次
        if (def.url.includes('{z}') || def.url.includes('{y}')) {
          const tpl = normalizeUrlTemplate(def.url);
          const tileOpts: L.TileLayerOptions = { ...opts };
          if (tpl.subdomains?.length) tileOpts.subdomains = tpl.subdomains;
          rec.layer = L.tileLayer(tpl.url, tileOpts);
        } else {
          const kvp = new URL(def.url, typeof location !== 'undefined' ? location.href : 'http://localhost');
          kvp.searchParams.set('service', 'WMTS');
          kvp.searchParams.set('request', 'GetTile');
          kvp.searchParams.set('version', String(params.version ?? '1.0.0'));
          kvp.searchParams.set('layer', String(params.layer ?? rec.name));
          kvp.searchParams.set('style', String(params.style ?? 'default'));
          kvp.searchParams.set('format', String(params.format ?? 'image/png'));
          kvp.searchParams.set('tilematrixset', String(params.tileMatrixSet ?? 'EPSG:3857'));
          kvp.searchParams.set('tilematrix', '{z}');
          kvp.searchParams.set('tilerow', '{y}');
          kvp.searchParams.set('tilecol', '{x}');
          rec.layer = L.tileLayer(kvp.toString(), opts);
        }
        break;
      }
      case 'mvt':
      case 'pmtiles': {
        rec.layer = createLeafletMvtLayer({
          pane,
          url: def.url,
          pmtiles: typeof params.pmtiles === 'string' ? params.pmtiles : undefined,
          style: params.style as string | Record<string, unknown> | undefined,
          source: typeof params.source === 'string' ? params.source : undefined,
          layers: Array.isArray(params.layers) ? params.layers.map(String) : undefined,
          accessToken: typeof params.accessToken === 'string' ? params.accessToken : undefined,
          headers: params.headers as Record<string, string> | undefined,
          tms: params.tms === true,
          minimumLevel: def.minZoom,
          maximumLevel: def.maxZoom,
          opacity: rec.opacity,
          tileSize: typeof params.tileSize === 'number' ? params.tileSize : 256,
        });
        break;
      }
      case 'custom': {
        if (def.metadata?.offlineGrid === true) rec.layer = createOfflineGridLayer();
        else throw new SdkError('CAPABILITY_UNSUPPORTED', `不支持的自定义图层：${rec.id}`);
        // GridLayer 不接收 pane 构造项，挂载后手动移入独立 pane
        if (rec.layer) {
          (rec.layer as unknown as { options: L.GridLayerOptions }).options.pane = pane;
        }
        break;
      }
      default: {
        const fc = this.parseVectorData(def);
        if (fc) {
          const crs = typeof def.params?.crs === 'string' ? def.params.crs
            : typeof def.params?.srsName === 'string' ? def.params.srsName : '';
          const finalFc = crs && !/4326/.test(crs)
            ? reprojectGeoJson(fc, crs) as GeoJsonFeatureCollection : fc;
          this.mountGeoJson(rec, finalFc, opts);
        } else if (def.url) {
          rec.status = 'pending';
          void this.fetchVectorData(rec, def, opts);
        } else {
          throw new SdkError('CAPABILITY_UNSUPPORTED', `Leaflet 暂不支持图层类型：${def.type}`);
        }
      }
    }
    rec.status = rec.status === 'error' ? 'error' : 'ready';
    if (rec.layer && !rec.geojson) this.deps.map.addLayer(rec.layer);
    if (rec.bounds) this.deps.onBounds?.(rec.bounds);
  }

  private parseVectorData(def: LayerDef): GeoJsonFeatureCollection | null {
    const raw = def.data ?? def.source;
    if (raw === undefined || raw === null) return null;
    const type = def.type.toLowerCase();
    switch (type) {
      case 'geojson':
      case 'choropleth':
      case 'wfs':
      case 'ogc-api-features':
        return asFeatureCollection(typeof raw === 'string' ? JSON.parse(raw) : raw);
      case 'wkt':
        return asFeatureCollection({
          type: 'Feature', properties: def.params?.properties ?? {},
          geometry: parseWkt(String(raw)),
        });
      case 'wkb':
        return asFeatureCollection({
          type: 'Feature', properties: def.params?.properties ?? {},
          geometry: parseWkb(raw as ArrayBuffer | Uint8Array | string),
        });
      case 'csv':
        return { type: 'FeatureCollection', features: parseCsvWithCoords(String(raw), def.params as never) };
      case 'coordlist':
        return { type: 'FeatureCollection', features: parseCoordList(raw, def.params as never) };
      case 'kml':
      case 'gpx':
        return parseKmlGpx(String(raw), type);
      case 'topojson': {
        const topo = typeof raw === 'string' ? JSON.parse(raw) : (raw as Record<string, unknown>);
        const objName = String(def.params?.object ?? Object.keys((topo.objects ?? {}) as Record<string, unknown>)[0] ?? '');
        return this.parseTopoJson(topo, objName);
      }
      default:
        return null;
    }
  }

  private parseTopoJson(topo: Record<string, unknown>, objectName: string): GeoJsonFeatureCollection {
    if (!objectName) return { type: 'FeatureCollection', features: [] };
    try {
      return asFeatureCollection(topoFeature(topo as never, (topo.objects as Record<string, unknown>)[objectName] as never));
    } catch {
      return { type: 'FeatureCollection', features: [] };
    }
  }

  private async fetchVectorData(rec: LeafletLayerRecord, def: LayerDef, opts: L.TileLayerOptions): Promise<void> {
    try {
      const resp = await fetch(String(def.url));
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const text = await resp.text();
      const type = def.type.toLowerCase();
      const ct = resp.headers.get('content-type') ?? '';
      const head = text.trimStart().slice(0, 80);
      const looksXml = ct.includes('xml') || head.startsWith('<?xml') || head.startsWith('<');
      const fc = type === 'kml' || type === 'gpx'
        ? parseKmlGpx(text, type)
        : type === 'csv'
          ? { type: 'FeatureCollection' as const, features: parseCsvWithCoords(text, def.params as never) }
          : looksXml
            ? parseGml3Features(text)
            : asFeatureCollection(JSON.parse(text));
      if (this.records.get(rec.id) !== rec) return;
      this.mountGeoJson(rec, fc, opts);
      rec.status = 'ready';
      this.deps.bus.emit('layer:change', { action: 'ready', id: rec.id });
    } catch (err) {
      rec.status = 'error';
      rec.error = err instanceof Error ? err.message : String(err);
      this.deps.bus.emit('error', { id: rec.id, error: rec.error });
    }
  }

  private mountGeoJson(rec: LeafletLayerRecord, fc: GeoJsonFeatureCollection, opts: L.TileLayerOptions): void {
    if (rec.geojson) this.deps.map.removeLayer(rec.geojson);
    rec.features = fc.features;
    rec.bounds = rec.bounds ?? boundsOfGeoJson(fc);
    const resolveFn = (feature?: GeoJsonFeature) =>
      styleResolver.resolve(rec.style ?? {}, feature, this.deps.map.getZoom());
    const styleFn = (feature?: GeoJsonFeature): ReturnType<typeof styleToPathOptions> =>
      styleToPathOptions(resolveFn(feature));
    const geo = L.geoJSON(fc as unknown as GeoJSON.GeoJsonObject, {
      pane: opts.pane,
      style: (feature) => styleFn(feature as unknown as GeoJsonFeature),
      pointToLayer: (feature, latlng) => {
        const resolved = resolveFn(feature as unknown as GeoJsonFeature);
        const resolvedAny = resolved as unknown as Record<string, unknown>;
        const iconRef = typeof resolvedAny.iconImage === 'string' ? resolvedAny.iconImage : '';
        if (iconRef.startsWith('sprite://')) {
          const src = this.deps.sprites?.resolve(iconRef.slice('sprite://'.length));
          if (src) {
            const rawSize = resolvedAny.iconSize;
            const size: [number, number] = typeof rawSize === 'number'
              ? [Math.max(1, rawSize), Math.max(1, rawSize)] : [24, 32];
            const anchor: [number, number] = resolvedAny.iconAnchor === 'bottom'
              ? [size[0] / 2, size[1]] : [size[0] / 2, size[1] / 2];
            return L.marker(latlng, {
              pane: opts.pane,
              icon: L.icon({ iconUrl: src, iconSize: size, iconAnchor: anchor }),
            });
          }
        }
        const s = styleToPathOptions(resolved);
        return L.circleMarker(latlng, {
          pane: opts.pane,
          radius: Number(s.radius ?? 7),
          ...s,
        });
      },
      filter: (feature) => matchesFilter(feature as unknown as GeoJsonFeature, rec.filter, this.deps.map.getZoom()),
      onEachFeature: (feature, layer) => {
        const f = feature as unknown as GeoJsonFeature;
        const hit = (evt: L.LeafletMouseEvent): Record<string, unknown> => ({
          feature: f,
          layerId: rec.id,
          geometryType: f.geometry?.type,
          pixel: [evt.containerPoint.x, evt.containerPoint.y],
          lngLat: [evt.latlng.lng, evt.latlng.lat],
          properties: (f.properties ?? {}) as Record<string, unknown>,
        });
        layer.on('click', (evt: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(evt);
          this.deps.bus.emit('featureclick', hit(evt));
        });
        layer.on('mouseover', (evt: L.LeafletMouseEvent) => {
          this.deps.bus.emit('featurehover', hit(evt));
        });
      },
    });
    rec.geojson = geo;
    rec.layer = geo;
    this.applyOpacity(rec);
    if (rec.visible && this.inZoomRange(rec, this.deps.map.getZoom())) this.deps.map.addLayer(geo);
    if (rec.bounds) this.deps.onBounds?.(rec.bounds);
  }

  /** 重新渲染矢量样式 / 过滤 */
  private remountVector(rec: LeafletLayerRecord): void {
    if (rec.kind !== 'vector' || !rec.features) return;
    if (rec.geojson) {
      this.deps.map.removeLayer(rec.geojson);
      rec.geojson = undefined;
    }
    const pane = rec.pane ?? 'overlayPane';
    this.mountGeoJson(rec, { type: 'FeatureCollection', features: rec.features }, { pane });
  }

  /** 精灵异步就绪后重建矢量图层，使 sprite:// 图标生效 */
  refreshSprites(): void {
    for (const rec of this.records.values()) {
      if (rec.kind === 'vector') this.remountVector(rec);
    }
  }

  clearBasemap(): void {
    for (const r of this.getAll()) if (r.basemap) this.remove(r.id);
  }

  remove(id: string): boolean {
    const rec = this.records.get(id);
    if (!rec) return false;
    (rec as unknown as { _dispose?: () => void })._dispose?.();
    if (rec.layer) this.deps.map.removeLayer(rec.layer);
    const pane = rec.pane ? this.deps.map.getPane(rec.pane) : undefined;
    if (pane) pane.remove();
    this.records.delete(id);
    for (const [gid, g] of this.groups) {
      g.children = g.children.filter((c) => c !== id);
      if (!g.children.length) this.groups.delete(gid);
    }
    this.deps.bus.emit('layer:change', { action: 'remove', id });
    return true;
  }

  private inZoomRange(rec: LeafletLayerRecord, zoom: number): boolean {
    return (rec.minZoom === undefined || zoom >= rec.minZoom)
      && (rec.maxZoom === undefined || zoom <= rec.maxZoom);
  }

  /** 按当前缩放同步图层挂载状态；瓦片与矢量统一受 minZoom / maxZoom 约束 */
  applyZoomRange(zoom: number): void {
    let changed = false;
    for (const rec of this.records.values()) {
      if (!rec.layer) continue;
      const shouldBeOnMap = rec.visible && this.inZoomRange(rec, zoom);
      const onMap = this.deps.map.hasLayer(rec.layer);
      if (shouldBeOnMap && !onMap) {
        this.deps.map.addLayer(rec.layer);
        changed = true;
      } else if (!shouldBeOnMap && onMap) {
        this.deps.map.removeLayer(rec.layer);
        changed = true;
      }
    }
    if (changed) this.deps.bus.emit('layer:change', { action: 'zoom-range', zoom });
  }

  setVisible(id: string, visible: boolean): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.visible = visible;
    this.applyZoomRange(this.deps.map.getZoom());
    this.deps.bus.emit('layer:change', { action: 'visible', id });
  }

  private applyOpacity(rec: LeafletLayerRecord): void {
    const t = rec.layer as unknown as { setOpacity?: (o: number) => unknown; setStyle?: (s: L.PathOptions) => unknown };
    if (typeof t?.setOpacity === 'function') {
      t.setOpacity(rec.opacity);
      return;
    }
    rec.geojson?.eachLayer((child) => {
      const path = child as unknown as { setStyle?: (s: L.PathOptions) => unknown; options?: L.PathOptions & Record<string, unknown> };
      const opts = path.options;
      if (!opts) return;
      // 以首次挂载时的样式透明度为基准等比缩放，避免覆盖要素自定义 fillOpacity 或重复乘算
      const baseOpacity = typeof opts.__wgsBaseOpacity === 'number' ? opts.__wgsBaseOpacity : (opts.opacity ?? 1);
      const baseFillOpacity = typeof opts.__wgsBaseFillOpacity === 'number' ? opts.__wgsBaseFillOpacity : (opts.fillOpacity ?? 0.6);
      opts.__wgsBaseOpacity = baseOpacity;
      opts.__wgsBaseFillOpacity = baseFillOpacity;
      path.setStyle?.({ opacity: baseOpacity * rec.opacity, fillOpacity: baseFillOpacity * rec.opacity });
    });
  }

  setOpacity(id: string, opacity: number): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.opacity = toOpacity(opacity);
    this.applyOpacity(rec);
    this.deps.bus.emit('layer:change', { action: 'opacity', id });
  }

  setStyle(id: string, style: StyleInput | StyleRuleFn): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.style = style;
    this.remountVector(rec);
    this.deps.bus.emit('layer:change', { action: 'style', id });
  }

  setFilter(id: string, filter: LayerFilterExpr | null): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.filter = filter;
    this.remountVector(rec);
    this.deps.bus.emit('layer:change', { action: 'filter', id });
  }

  setZIndex(id: string, zIndex: number): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.zIndex = zIndex;
    const pane = rec.pane ? this.deps.map.getPane(rec.pane) : undefined;
    if (pane) pane.style.zIndex = String(paneZIndex(zIndex));
    this.deps.bus.emit('layer:change', { action: 'zIndex', id });
  }

  sortLayers(order: readonly string[]): void {
    order.forEach((id, i) => {
      const rec = this.records.get(id);
      if (rec) {
        rec.zIndex = i;
        const pane = rec.pane ? this.deps.map.getPane(rec.pane) : undefined;
        if (pane) pane.style.zIndex = String(paneZIndex(i));
      }
    });
    this.deps.bus.emit('layer:change', { action: 'sort' });
  }

  layerGroup(name: string, ids: readonly string[]): LayerGroupHandle {
    const gid = `group-${name}`;
    this.groups.set(gid, { name, children: [...ids], visible: true, opacity: 1 });
    for (const id of ids) {
      const rec = this.records.get(id);
      if (rec) rec.group = gid;
    }
    this.deps.bus.emit('layer:change', { action: 'group' });
    return this.getGroup(gid)!;
  }

  getGroup(id: string): LayerGroupHandle | undefined {
    const g = this.groups.get(id);
    if (!g) return undefined;
    return {
      id,
      name: g.name,
      setVisible: (visible: boolean) => { g.visible = visible; g.children.forEach((cid) => this.setVisible(cid, visible)); },
      setOpacity: (opacity: number) => {
        g.opacity = toOpacity(opacity);
        g.children.forEach((cid) => this.setOpacity(cid, g.opacity));
      },
      get layerIds() { return [...g.children]; },
      addLayer: (cid: string) => {
        g.children.push(cid);
        const rec = this.records.get(cid);
        if (rec) rec.group = id;
        this.deps.bus.emit('layer:change', { action: 'group' });
      },
      removeLayer: (cid: string) => {
        g.children = g.children.filter((c) => c !== cid);
        const rec = this.records.get(cid);
        if (rec) rec.group = undefined;
        this.deps.bus.emit('layer:change', { action: 'group' });
      },
      remove: () => {
        this.groups.delete(id);
        for (const cid of g.children) {
          const rec = this.records.get(cid);
          if (rec) rec.group = undefined;
        }
        this.deps.bus.emit('layer:change', { action: 'group' });
      },
    };
  }

  getTree(): LayerTreeNode[] {
    const groupNodes = new Map<string, LayerTreeNode>();
    for (const [gid, g] of this.groups) {
      groupNodes.set(gid, { id: gid, name: g.name, visible: g.visible, opacity: g.opacity, isGroup: true, children: [] });
    }
    const roots: LayerTreeNode[] = [];
    for (const rec of [...this.records.values()].sort((a, b) => b.zIndex - a.zIndex)) {
      const node: LayerTreeNode = { id: rec.id, name: rec.name, visible: rec.visible, opacity: rec.opacity };
      const parent = rec.group ? groupNodes.get(rec.group) : undefined;
      if (parent) parent.children!.push(node);
      else roots.push(node);
    }
    for (const node of groupNodes.values()) roots.push(node);
    return roots;
  }

  boundsOfLayer(id: string): Bounds | undefined {
    const rec = this.records.get(id);
    if (!rec) return undefined;
    return rec.bounds ?? boundsOfGeoJson(rec.features ? { type: 'FeatureCollection', features: rec.features } : null);
  }

  /** 导出合成用：返回所有可见栅格瓦片 DOM 节点 */
  collectTileImages(): Array<{ img: HTMLImageElement; rect: DOMRect }> {
    const out: Array<{ img: HTMLImageElement; rect: DOMRect }> = [];
    for (const rec of this.records.values()) {
      if (!rec.visible || rec.kind !== 'tile') continue;
      const pane = rec.pane ? this.deps.map.getPane(rec.pane) : undefined;
      if (!pane) continue;
      for (const img of Array.from(pane.querySelectorAll<HTMLImageElement>('img'))) {
        if (!img.complete || img.naturalWidth === 0) continue;
        out.push({ img, rect: img.getBoundingClientRect() });
      }
    }
    return out;
  }

  /** 导出合成用：返回所有可见矢量路径的 SVG 片段与样式 */
  collectVectorPaths(): string[] {
    const out: string[] = [];
    for (const rec of this.records.values()) {
      if (!rec.visible || !rec.geojson || rec.kind !== 'vector') continue;
      rec.geojson.eachLayer((child) => {
        const path = child as unknown as { getLatLngs?: () => unknown; feature?: GeoJsonFeature; options?: L.PathOptions };
        if (!path.feature?.geometry && !path.getLatLngs) return;
        const geom = path.feature?.geometry;
        if (!geom) return;
        const style = styleToPathOptions(styleResolver.resolve(rec.style ?? {}, path.feature, this.deps.map.getZoom()));
        const rings = (g: GeoJsonGeometry): number[][][] => {
          if (g.type === 'Polygon') return g.coordinates as number[][][];
          if (g.type === 'MultiPolygon') return (g.coordinates as number[][][][]).flat();
          if (g.type === 'LineString') return [g.coordinates as number[][]];
          if (g.type === 'MultiLineString') return g.coordinates as number[][][];
          return [];
        };
        const map = this.deps.map;
        const project = (c: number[]): { x: number; y: number } => {
          const p = map.latLngToContainerPoint(toLatLng([c[0], c[1]]));
          return { x: p.x, y: p.y };
        };
        if (geom.type === 'Point') {
          const p = project(geom.coordinates as number[]);
          out.push(`<circle cx="${p.x}" cy="${p.y}" r="${Number(style.radius ?? 7)}" fill="${style.color ?? '#3388ff'}" fill-opacity="${style.opacity ?? 1}" stroke="#fff" stroke-width="1"/>`);
          return;
        }
        for (const ring of rings(geom)) {
          const pts = ring.map(project).map((p) => `${p.x},${p.y}`).join(' ');
          if (!pts) continue;
          const isLine = geom.type.includes('Line');
          out.push(`<${isLine ? 'polyline' : 'polygon'} points="${pts}" fill="${isLine ? 'none' : (style.fillColor ?? style.color ?? '#3388ff')}" fill-opacity="${isLine ? 0 : (style.fillOpacity ?? 0.4)}" stroke="${style.color ?? '#3388ff'}" stroke-opacity="${style.opacity ?? 1}" stroke-width="${style.weight ?? 2}"/>`);
        }
      });
    }
    return out;
  }
}
