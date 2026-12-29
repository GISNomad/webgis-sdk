/**
 * Leaflet 二维引擎实现（engines/leaflet）
 * 实现 ShellCapabilityContract 与核心 MapEngineApi；未覆盖能力经代理统一抛 CAPABILITY_UNSUPPORTED。
 */

import * as L from 'leaflet';
import type {
  AutoFitInput, BasemapOption, Bounds, BufferOptions, EventHandler, GeoJsonFeature,
  GeoJsonFeatureCollection, GeoJsonInput, GeometryOpOptions, LayerDef, LayerGroupHandle,
  LayerSwitchConfig, LayerSwitchController, LayerTreeNode, LegendItem, LngLat,
  MapEventName, MapStateSnapshot, NearestPointOptions, NearestPointResult,
  PopupHandle, PopupOptions, CswResult, SelectModeOptions, SelectModeHandle, SelectModeType,
  ServiceBatchItem, ServiceBatchOptions, ServiceBatchResult, ServiceLayerHandle, ServiceStatus,
  SpatialQueryOptions, StyleInput, StyleRuleFn, SwipeController, SwipeOptions,
  BlinkController, TimelineController, TimelineOptions, WktUtils,
} from '../../types';
import type { CswQuery, WpsHandle } from '../../types/service-ext';
import type { WmtsCapabilitiesInfo } from '../../types/services';
import type { SpriteRegistry } from '../../types/style';
import type { LeafletCapabilityEntry, LeafletCapabilityMatrix, LeafletEngineOptions } from '../../types/leaflet';
import { SdkError } from '../../types/common';
import { resolveBasemapOptionKey, OFFLINE_GRID_ID } from '../../shared/basemap-presets';
import { transformCoord } from '../../shared/coord-transform';
import { createSpriteRegistry } from '../../shared/sprite-registry';
import {
  analyzeBuffer, analyzeGeometryOp, buildCircleGeometry, collectPositions,
  featureIntersects, findNearestFeature, toFeatureCollection,
} from '../../shared/geometry-analysis';
import { jpegToPdf } from '../../shared/pdf-writer';
import { normalizeGeometryInput, parseWkt, stringifyWkt } from '../../shared/wkt-parser';
import { LeafletLayerManager, type LeafletLayerManagerDeps, type LeafletLayerRecord } from './leaflet-layers';
import { LeafletInteractionController } from './leaflet-interaction';
import {
  ensureKvp, executeWps, fetchCsw, fetchOgcApiMapsId, fetchOgcApiTilesTemplate,
  fetchWmtsCapabilities, wmtsTileTemplate,
} from './leaflet-services';
import {
  blobToDataUrl, downloadBlob, EventBus, fromLatLng, fromLatLngBounds, isBounds,
  isLngLat, mergeBounds, toLatLng, toLatLngBounds,
} from './leaflet-utils';
import { createLeafletEcharts, type LeafletEchartsApi } from './leaflet-echarts';
import { createLeafletOverlayExtensions, type LeafletOverlayExtensionApi } from './leaflet-overlay';

/** Leaflet 引擎已实现能力矩阵，供文档与宿主探测 */
export const LEAFLET_CAPABILITY_MATRIX: LeafletCapabilityMatrix = {
  viewer: { supported: true, note: 'L.Map，DOM 瓦片 + SVG 矢量，轻量二维引擎' },
  'basemap:switch': { supported: true, note: '统一底图切换器，默认在线天地图（矢量+注记），无 key 降级离线经纬网' },
  'layer:imagery': { supported: true, note: 'XYZ / TMS / WMTS(KVP 与模板) / WMS / ArcGIS REST / TileJSON 瓦片模板' },
  'layer:vector': { supported: true, note: 'GeoJSON / WKT / KML / GPX / CSV / CoordList / TopoJSON / WFS / OGC API Features' },
  'layer:control': { supported: true, note: '样式规则 / 要素过滤 / 缩放范围 / 图层树与分组 / 独立 pane 排序' },
  'view:flyTo': { supported: true },
  'view:fitBounds': { supported: true },
  'view:rotate': { supported: false, note: 'Leaflet 固定正北，不支持地图旋转' },
  'view:history': { supported: false, note: '暂未提供 viewHistory / lockView / animateAlong' },
  'measure:distance': { supported: true, note: '球面大地线距离' },
  'measure:area': { supported: true, note: '球面多边形面积' },
  'measure:angle': { supported: true, note: '三点夹角' },
  'analysis:geometry': { supported: true, note: 'buffer / clip / intersect / union / difference / nearestPoint / 空间查询复用核心算法' },
  'layer:thematic': { supported: false, note: '专题图（热力/聚合/分级填色/网格统计/等值线）待后续批次' },
  'service:ogc': { supported: true, note: 'WFS 2.0/1.1 GML3、WMTS Capabilities、WMS、OGC API Features/Tiles/Maps、TMS、TileJSON、CSW 与 WPS' },
  'effect:texture': { supported: false, note: '图案填充 / 动效待后续批次' },
  'compare:swipe': { supported: true, note: '独立 pane + clip-path 卷帘，支持任意瓦片与矢量图层' },
  'compare:blink': { supported: true, note: '图层交替显隐闪烁对比' },
  'interaction:draw': { supported: true, note: 'draw / hoverTooltip / addContextMenu / selectMode / 空间量测' },
  'interaction:edit': { supported: false, note: '顶点拖拽编辑与吸附待后续批次' },
  'export:image': { supported: true, note: 'Canvas + SVG 合成导出 PNG / JPEG / PDF，支持高 DPI scale' },
  'composition:overviewMap': { supported: false, note: '鹰眼 / 多窗格 / 放大镜待后续批次' },
  'timeline:basic': { supported: false, note: '时间轴待后续批次' },
  'overlay:three-deck': { supported: true, note: '按需加载 webgis-sdk/three，透明画布叠加并同步 Leaflet 视图' },
  'overlay:echarts': { supported: true, note: 'ECharts 地理坐标系联动，随地图移动/缩放实时重绘' },
  'layer:mvt': { supported: false, note: 'MVT / PMTiles 矢量瓦片待后续批次' },
  'layer:3d-tiles': { supported: false, note: '三维引擎专属能力，Leaflet 不支持' },
  'layer:terrain': { supported: false, note: '三维引擎专属能力，Leaflet 不支持' },
  'view:geocode': { supported: false, note: '地理编码待后续批次' },
  'layer:blend-css': { supported: true, note: 'DOM 图层可通过 CSS mix-blend-mode 实现混合模式' },
  'data:reproject': { supported: false, note: '仅接受 EPSG:4326 数据；投影转换请使用 shared/transformCoord 或 core 入口' },
};

export function unsupported(name: string): never {
  throw new SdkError('CAPABILITY_UNSUPPORTED', `Leaflet 引擎暂未实现：${name}`);
}

export interface LeafletEngineOptionsInternal extends LeafletEngineOptions {
  view?: {
    center?: LngLat;
    zoom?: number;
    bounds?: Bounds;
    minZoom?: number;
    maxZoom?: number;
  };
  autoFit?: AutoFitInput;
}

interface SwipeState {
  controller: SwipeController;
  restore(): void;
}

const asDef = (v: Record<string, unknown>): Partial<LayerDef> => v as unknown as Partial<LayerDef>;

let seq = 0;

export interface LeafletEngine extends LeafletOverlayExtensionApi {}

export class LeafletEngine {
  readonly map: L.Map;
  readonly sprites: SpriteRegistry = createSpriteRegistry();
  readonly bus = new EventBus();
  private readonly layers: LeafletLayerManager;
  private readonly interaction: LeafletInteractionController;
  private readonly echartsApi: LeafletEchartsApi;
  private readonly overlayFacade: { api: LeafletOverlayExtensionApi; dispose(): void };
  private readonly bookmarks = new Map<string, { center: LngLat; zoom: number }>();
  private swipeState: SwipeState | null = null;
  private blinkTimer: ReturnType<typeof setInterval> | null = null;
  private timeline: TimelineController | null = null;
  private destroyed = false;

  constructor(private readonly mapHost: HTMLElement, private readonly opts: LeafletEngineOptionsInternal = {}) {
    const view = opts.view;
    const center: LngLat = view?.center ?? [116.397, 39.908];
    const zoom = view?.zoom ?? 12;
    this.map = L.map(mapHost, {
      center: toLatLng(center),
      zoom,
      minZoom: view?.minZoom ?? 0,
      maxZoom: view?.maxZoom ?? 19,
      zoomControl: opts.zoomControl ?? false,
      attributionControl: opts.attributionControl ?? true,
      ...(opts.mapOptions as L.MapOptions | undefined),
    });
    if (opts.scaleControl) L.control.scale().addTo(this.map);
    const deps: LeafletLayerManagerDeps = {
      map: this.map,
      bus: this.bus,
      sprites: this.sprites,
      onBounds: (b) => {
        if (opts.autoFit !== false && !opts.view?.center) this.fitBounds(b);
      },
    };
    this.layers = new LeafletLayerManager(deps);
    this.sprites.onReady(() => { if (!this.destroyed) this.layers.refreshSprites(); });
    this.interaction = new LeafletInteractionController({
      map: this.map,
      mapHost,
      bus: this.bus,
      getLayerRecords: () => this.layers.getAll(),
      addVectorFeatures: (layerId, features) => this.addVectorFeatures(layerId, features),
      setVectorLayer: (layerId, features, opts) => this.setVectorLayer(layerId, features, opts),
    });
    this.overlayFacade = createLeafletOverlayExtensions(
      this.map, mapHost, (event, payload) => this.bus.emit(event, payload),
    );
    Object.assign(this, this.overlayFacade.api);
    this.echartsApi = createLeafletEcharts({ map: this.map, container: mapHost });
    this.bindEvents();
    if (view?.bounds) this.fitBounds(view.bounds, 0);
    requestAnimationFrame(() => { if (!this.destroyed) this.map.invalidateSize(); });
  }

  private bindEvents(): void {
    this.map.on('zoomend', () => {
      if (!this.destroyed) this.layers.applyZoomRange(this.map.getZoom());
    });
    this.map.on('click', (evt: L.LeafletMouseEvent) => {
      this.bus.emit('click', { lngLat: fromLatLng(evt.latlng) });
    });
    this.map.on('dblclick', (evt: L.LeafletMouseEvent) => {
      this.bus.emit('dblclick', { lngLat: fromLatLng(evt.latlng) });
    });
    this.map.on('contextmenu', (evt: L.LeafletMouseEvent) => {
      this.bus.emit('rightclick', { lngLat: fromLatLng(evt.latlng) });
    });
    this.map.on('mousemove', (evt: L.LeafletMouseEvent) => {
      this.bus.emit('hover', { lngLat: fromLatLng(evt.latlng) });
    });
    const emitView = (): void => this.bus.emit('moveend', this.getViewState());
    this.map.on('moveend', emitView);
    this.map.on('zoomend', () => {
      this.bus.emit('zoomend', this.getViewState());
      emitView();
    });
    this.map.on('load', () => this.bus.emit('loadend', {}));
    this.bus.emit('loadstart', {});
  }

  on(event: MapEventName | string, cb: EventHandler): void { this.bus.on(event, cb); }
  off(event: MapEventName | string, cb: EventHandler): void { this.bus.off(event, cb); }
  getCapabilities(): LeafletCapabilityMatrix { return LEAFLET_CAPABILITY_MATRIX; }

  // ---------- 视图 ----------
  getViewState(): { center: LngLat; zoom: number; scale: number; rotation?: number } {
    const c = this.map.getCenter();
    return { center: [c.lng, c.lat], zoom: this.map.getZoom(), scale: this.map.getZoom(), rotation: 0 };
  }
  getBounds(): Bounds { return fromLatLngBounds(this.map.getBounds()); }
  getZoom(): number { return this.map.getZoom(); }

  flyTo(target: LngLat | Bounds, opts: Record<string, unknown> = {}): void {
    if (isBounds(target)) { this.fitBounds(target, Number(opts.padding ?? 0)); return; }
    if (!isLngLat(target)) return;
    const ll = toLatLng(target);
    if (opts.animate === false) {
      this.map.setView(ll, opts.zoom !== undefined ? Number(opts.zoom) : this.map.getZoom(), { animate: false });
      return;
    }
    if (opts.zoom !== undefined) this.map.flyTo(ll, Number(opts.zoom), { duration: Number(opts.duration ?? 0.6) });
    else this.map.panTo(ll, { animate: true, duration: Number(opts.duration ?? 0.6) });
  }
  fitBounds(bounds: Bounds, padding = 0): void {
    if (!isBounds(bounds)) return;
    this.map.fitBounds(toLatLngBounds(bounds), { padding: [padding, padding], animate: true });
  }
  fitToLayer(id: string, _opts?: AutoFitInput): boolean {
    const b = this.layers.boundsOfLayer(id);
    if (!b) return false;
    this.fitBounds(b);
    return true;
  }
  fitToLayers(ids: readonly string[], _opts?: AutoFitInput): boolean {
    const b = mergeBounds(ids.map((id) => this.layers.boundsOfLayer(id)).filter((x): x is Bounds => Boolean(x)));
    if (!b) return false;
    this.fitBounds(b);
    return true;
  }
  fitWktBounds(bounds: Bounds, _autoFit?: AutoFitInput): void { this.fitBounds(bounds); }
  zoomBy(delta: number): void { this.map.setZoom(this.map.getZoom() + delta); }
  resetView(): void {
    const center: LngLat = this.opts.view?.center ?? [116.397, 39.908];
    this.map.setView(toLatLng(center), this.opts.view?.zoom ?? 12);
    this.bus.emit('moveend', this.getViewState());
  }
  setMinMaxZoom(min: number, max: number): void {
    this.map.setMinZoom(min);
    this.map.setMaxZoom(max);
  }
  rotateView(): void { unsupported('rotateView'); }
  resetRotation(): void { unsupported('resetRotation'); }
  locateMe(opts: Record<string, unknown> = {}): unknown {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return Promise.reject(new SdkError('CAPABILITY_UNSUPPORTED', '当前环境不支持浏览器定位'));
    }
    return new Promise<LngLat>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const ll: LngLat = [pos.coords.longitude, pos.coords.latitude];
          this.flyTo(ll, { zoom: 16 });
          (opts.onSuccess as ((c: LngLat) => void) | undefined)?.(ll);
          resolve(ll);
        },
        (err) => { (opts.onError as ((e: unknown) => void) | undefined)?.(err); reject(err); },
      );
    });
  }
  overviewMap(): HTMLElement | null { return unsupported('overviewMap'); }

  // ---------- 交互 ----------
  measureDistance = (opts?: Record<string, unknown>) => this.interaction.measureDistance(opts);
  measureArea = (opts?: Record<string, unknown>) => this.interaction.measureArea(opts);
  measureAngle = (opts?: Record<string, unknown>) => this.interaction.measureAngle(opts);
  clearMeasurements = () => this.interaction.clearMeasurements();
  queryByPoint = (lng: number, lat: number, opts?: Record<string, unknown>) => this.interaction.queryByPoint(lng, lat, opts);
  queryByBox = (bounds: Bounds, opts?: Record<string, unknown>) => this.interaction.queryByBox(bounds, opts);
  hoverTooltip = (opts?: Parameters<LeafletInteractionController['hoverTooltip']>[0]) => this.interaction.hoverTooltip(opts);
  addContextMenu = (...args: Parameters<LeafletInteractionController['addContextMenu']>) => this.interaction.addContextMenu(...args);
  addPopup = (lngLat: LngLat, html: string, opts?: PopupOptions): PopupHandle => this.interaction.addPopup(lngLat, html, opts);
  pickFeature = (pixel: number[], opts?: Parameters<LeafletInteractionController['pickFeature']>[1]) => this.interaction.pickFeature(pixel, opts);
  draw = (opts?: Parameters<LeafletInteractionController['draw']>[0]) => this.interaction.draw(opts);
  highlight = (id: string, opts?: Parameters<LeafletInteractionController['highlight']>[1]) => this.interaction.highlight(id, opts);
  selectMode = (mode: SelectModeType, opts?: SelectModeOptions): SelectModeHandle => this.interaction.selectMode(mode, opts);
  drawTool(type?: 'Point' | 'LineString' | 'Polygon', opts: Record<string, unknown> = {}): void {
    const map: Record<string, 'point' | 'line' | 'polygon'> = { Point: 'point', LineString: 'line', Polygon: 'polygon' };
    this.interaction.draw({ ...opts, type: map[type ?? 'Polygon'] ?? 'polygon' } as import('../../types').DrawOptions);
  }
  editFeature(): never { return unsupported('editFeature'); }
  snapToFeature(): never { return unsupported('snapToFeature'); }

  // ---------- 图层 ----------
  switchBasemap(option: BasemapOption): void {
    this.layers.clearBasemap();
    const resolved = resolveBasemapOptionKey(option, this.opts.basemapKey);
    const def = resolved.def;
    if (def.metadata?.offlineGrid === true || resolved.id === OFFLINE_GRID_ID) {
      this.layers.add({ id: OFFLINE_GRID_ID, name: '离线经纬网', type: 'custom', basemap: true, zIndex: -100, metadata: { offlineGrid: true }, autoFit: false });
    } else {
      this.layers.add({ ...def, id: def.id ?? resolved.id, basemap: true, autoFit: false, zIndex: def.zIndex ?? -100 });
      for (const ov of resolved.overlays ?? []) {
        this.layers.add({ ...ov, basemap: true, autoFit: false, zIndex: ov.zIndex ?? -90 });
      }
    }
    this.bus.emit('basemap:change', { id: resolved.id, name: resolved.name });
    this.bus.emit('layer:change', { action: 'basemap' });
  }
  addLayer(def: LayerDef): LeafletLayerRecord { return this.layers.add(def); }
  removeLayer(id: string): boolean { return this.layers.remove(id); }
  getLayer(id: string): LeafletLayerRecord | undefined { return this.layers.get(id); }
  getAllLayers(): LeafletLayerRecord[] { return this.layers.getAll(); }
  getLayerTree(): LayerTreeNode[] { return this.layers.getTree(); }
  getLayerGroup(id: string): LayerGroupHandle | undefined { return this.layers.getGroup(id); }
  setLayerVisible = (id: string, visible: boolean) => this.layers.setVisible(id, visible);
  setLayerOpacity = (id: string, opacity: number) => this.layers.setOpacity(id, opacity);
  setLayerStyle = (id: string, style: StyleInput | StyleRuleFn) => this.layers.setStyle(id, style);
  setLayerFilter = (id: string, filter: import('../../types').LayerFilterExpr | null) => this.layers.setFilter(id, filter);
  setLayerZIndex = (id: string, zIndex: number) => this.layers.setZIndex(id, zIndex);
  sortLayers = (order: readonly string[]) => this.layers.sortLayers(order);
  layerGroup = (name: string, ids: readonly string[]) => this.layers.layerGroup(name, ids);
  getLayerLegend(id: string): LegendItem[] { return this.layers.get(id)?.legend ?? []; }
  setLayerMinMaxZoom(id: string, min: number, max: number): void {
    const rec = this.layers.get(id);
    if (!rec?.layer) return;
    const t = rec.layer as unknown as { setMinZoom?: (z: number) => unknown; setMaxZoom?: (z: number) => unknown };
    t.setMinZoom?.(min); t.setMaxZoom?.(max);
    rec.minZoom = min; rec.maxZoom = max;
    this.layers.applyZoomRange(this.map.getZoom());
  }
  setLayerExtent(id: string, bounds: Bounds | null): void {
    const rec = this.layers.get(id);
    if (!rec) return;
    rec.extent = bounds;
    const t = rec.layer as unknown as { setBounds?: (b: L.LatLngBoundsExpression) => unknown };
    t.setBounds?.(bounds ? toLatLngBounds(bounds) : this.map.getBounds());
  }
  lockLayer(id: string): void { const r = this.layers.get(id); if (r) r.locked = true; }
  unlockLayer(id: string): void { const r = this.layers.get(id); if (r) r.locked = false; }
  moveLayerUp(id: string): void { const r = this.layers.get(id); if (r) this.layers.setZIndex(id, r.zIndex + 1); }
  moveLayerDown(id: string): void { const r = this.layers.get(id); if (r) this.layers.setZIndex(id, Math.max(0, r.zIndex - 1)); }
  moveLayerToTop(id: string): void { this.layers.setZIndex(id, Math.max(0, ...this.layers.getAll().map((r) => r.zIndex)) + 1); }
  moveLayerToBottom(id: string): void { this.layers.setZIndex(id, Math.min(0, ...this.layers.getAll().map((r) => r.zIndex)) - 1); }
  layerSwitch(config: LayerSwitchConfig): LayerSwitchController {
    let active = config.active;
    return {
      setActive: (id: string) => {
        active = id;
        for (const opt of config.options ?? []) this.layers.setVisible(opt.id, opt.id === active);
      },
      getActive: () => active,
      addOption: (opt: { id: string; name: string; def?: LayerDef }) => {
        if (opt.def) this.layers.add({ ...opt.def, id: opt.id, name: opt.name, basemap: true });
      },
      remove: () => {},
    } as unknown as LayerSwitchController;
  }
  onLayerEvent(id: string, event: string, cb: EventHandler): () => void {
    const wrapped: EventHandler = (e) => {
      if ((e as { id?: string })?.id === id || event === 'layer:change') cb(e);
    };
    this.bus.on(event, wrapped);
    return () => this.bus.off(event, wrapped);
  }
  refreshLayer(id: string): void {
    const rec = this.layers.get(id);
    if (!rec) return;
    const t = rec.layer as unknown as { redraw?: () => unknown };
    t.redraw?.();
    this.bus.emit('layer:refresh', { id, status: rec.status });
  }
  getServiceStatus(id: string): ServiceStatus {
    const rec = this.layers.get(id);
    if (!rec) return 'idle';
    if (rec.status === 'error') return 'error';
    if (rec.status === 'pending') return 'loading';
    return 'loaded';
  }

  /** 整体重建矢量图层（供 draw 的撤销 / 清空 / 样式切换） */
  private setVectorLayer(
    layerId: string,
    features: GeoJsonFeature[],
    opts?: { name?: string; style?: StyleInput | StyleRuleFn },
  ): LeafletLayerRecord {
    const prev = this.layers.get(layerId);
    this.layers.remove(layerId);
    return this.layers.add({
      id: layerId,
      name: opts?.name ?? prev?.name ?? layerId,
      type: 'geojson',
      data: { type: 'FeatureCollection', features },
      ...(prev?.zIndex !== undefined ? { zIndex: prev.zIndex } : {}),
      ...(prev?.opacity !== undefined ? { opacity: prev.opacity } : {}),
      ...(opts?.style ?? prev?.style ? { style: opts?.style ?? prev?.style } : {}),
    });
  }

  /** 向已有或新建矢量图层追加要素（供 draw / 编辑写回） */
  addVectorFeatures(layerId: string, features: GeoJsonFeature[]): LeafletLayerRecord {
    let rec = this.layers.get(layerId);
    if (!rec) {
      rec = this.layers.add({ id: layerId, name: layerId, type: 'geojson', data: { type: 'FeatureCollection', features } });
      return rec;
    }
    const merged: GeoJsonFeatureCollection = {
      type: 'FeatureCollection',
      features: [...(rec.features ?? []), ...features],
    };
    this.layers.remove(layerId);
    return this.layers.add({ id: layerId, name: rec.name, type: 'geojson', data: merged, zIndex: rec.zIndex });
  }
  removeFeature(id: string, layerId?: string): boolean {
    const targets = layerId ? [this.layers.get(layerId)].filter(Boolean) : this.layers.getAll();
    for (const rec of targets as LeafletLayerRecord[]) {
      if (rec.kind !== 'vector' || !rec.features) continue;
      const next = rec.features.filter((f) => String(f.id) !== id && String(f.properties?.id) !== id);
      if (next.length === rec.features.length) continue;
      const zIndex = rec.zIndex; const name = rec.name;
      this.layers.remove(rec.id);
      this.layers.add({ id: rec.id, name, type: 'geojson', data: { type: 'FeatureCollection', features: next }, zIndex });
      return true;
    }
    return false;
  }
  clearData(kind?: string): number {
    let count = 0;
    for (const rec of this.layers.getAll()) {
      if (rec.basemap || (kind && rec.type !== kind)) continue;
      if (rec.kind === 'vector') { this.layers.remove(rec.id); count++; }
    }
    return count;
  }

  // ---------- 服务与数据上图 ----------
  addWms(url: string, params: Record<string, unknown>, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'wms', url, params, ...asDef(opts) });
  }
  addWmts(url: string, layer: string, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'wmts', url, params: { layer, ...(opts.params as Record<string, unknown> | undefined) }, ...asDef(opts) });
  }
  addXyz(url: string, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'xyz', url, ...asDef(opts) });
  }
  addTms(url: string, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'tms', url, ...asDef(opts) });
  }
  addArcgisRest(url: string, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'arcgis-rest', url, ...asDef(opts) });
  }
  addTileJson(url: string, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'tilejson', url, ...asDef(opts) });
  }
  addWfs(url: string, typeName: string, opts: Record<string, unknown> = {}): unknown {
    const bbox = opts.bbox ?? this.getBounds();
    const version = String(opts.version ?? '2.0.0');
    const outputFormat = String(opts.outputFormat ?? 'application/json');
    const query = new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost');
    query.searchParams.set('service', 'WFS');
    query.searchParams.set('request', 'GetFeature');
    query.searchParams.set('version', version);
    if (version.startsWith('1.')) query.searchParams.set('typeName', typeName);
    else query.searchParams.set('typeNames', typeName);
    query.searchParams.set('outputFormat', outputFormat);
    if (bbox) {
      const parts = Array.isArray(bbox) ? bbox.join(',') : String(bbox);
      // 天地图 WFS 2.0 需要显式 epsg:4326 后缀，否则按 lat,lng 解释 bbox 返回空集
      const crs = opts.crs ?? (url.includes('tianditu.gov.cn') ? 'epsg:4326' : undefined);
      query.searchParams.set('bbox', crs ? `${parts},${crs}` : parts);
    }
    if (opts.count !== undefined) query.searchParams.set('count', String(opts.count));
    if (opts.maxFeatures !== undefined) query.searchParams.set('maxFeatures', String(opts.maxFeatures));
    if (opts.featureNS !== undefined) query.searchParams.set('featureNS', String(opts.featureNS));
    if (opts.srsName !== undefined) query.searchParams.set('srsName', String(opts.srsName));
    return this.layers.add({ type: 'wfs', url: query.toString(), ...asDef(opts) });
  }
  addGeoJSON(data: unknown, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'geojson', data, ...asDef(opts) });
  }
  addWkt(wkt: string, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'wkt', data: wkt, ...asDef(opts) });
  }
  addKml(source: string, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'kml', data: source, ...asDef(opts) });
  }
  addGpx(source: string, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'gpx', data: source, ...asDef(opts) });
  }
  addCsvWithCoords(csv: string, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'csv', data: csv, params: opts, ...asDef(opts) });
  }
  addCoordList(coords: unknown, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'coordlist', data: coords, params: opts, ...asDef(opts) });
  }
  addTopoJSON(data: unknown, opts: Record<string, unknown> = {}): unknown {
    return this.layers.add({ type: 'topojson', data, params: opts, ...asDef(opts) });
  }
  addOgcApiFeatures(url: string, collection: string, opts: Record<string, unknown> = {}): unknown {
    const sep = url.includes('?') ? '&' : '?';
    return this.layers.add({ type: 'ogc-api-features', url: `${url}/${collection}/items${sep}f=json`, ...asDef(opts) });
  }
  async addOgcApiTiles(url: string, opts: Record<string, unknown> = {}): Promise<unknown> {
    const template = await fetchOgcApiTilesTemplate(String(url));
    return this.layers.add({ type: 'xyz', url: template, ...asDef(opts) });
  }
  async getWmtsCapabilities(
    url: string,
    opts: { headers?: Record<string, string>; withCredentials?: boolean } = {},
  ): Promise<WmtsCapabilitiesInfo> {
    return fetchWmtsCapabilities(url, opts);
  }
  async addWmtsFromCapabilities(url: string, layer: string, opts: Record<string, unknown> = {}): Promise<unknown> {
    const cap = (opts.capabilities as WmtsCapabilitiesInfo | undefined)
      ?? await this.getWmtsCapabilities(String(opts.capabilitiesUrl ?? url));
    const template = wmtsTileTemplate(cap, layer, {
      matrixSet: opts.matrixSet as string | undefined,
      style: opts.wmtsStyle as string | undefined,
      format: opts.format as string | undefined,
    });
    const { capabilities: _cap, ...rest } = opts;
    return this.layers.add({ type: 'wmts', url: template, ...asDef(rest) });
  }
  addOgcApiMaps(url: string, opts: Record<string, unknown> = {}): unknown {
    const base = String(url).replace(/\/+$/, '');
    const render = (id: string): string => ensureKvp(`${base}/maps/${encodeURIComponent(id)}/render`, {
      f: 'image/png', bbox: '-180,-90,180,90', width: '1024', height: '1024',
    });
    const rec = this.layers.add({
      type: 'ogc-api-tiles', url: render('default'), params: { ogcMaps: true }, ...asDef(opts),
    });
    void fetchOgcApiMapsId(base).then((id) => {
      const overlay = rec.layer as L.ImageOverlay | undefined;
      if (id !== 'default' && overlay?.setUrl) overlay.setUrl(render(id));
    }).catch(() => undefined);
    return rec;
  }
  addWps(url: string, processId: string, opts: { headers?: Record<string, string>; withCredentials?: boolean } = {}): WpsHandle {
    return executeWps(url, processId, opts);
  }
  async addCsw(
    url: string, query: CswQuery, opts: { headers?: Record<string, string>; withCredentials?: boolean } = {},
  ): Promise<CswResult> {
    return fetchCsw(url, query, opts);
  }
  async addServiceBatch(
    list: readonly ServiceBatchItem[],
    opts: ServiceBatchOptions = {},
  ): Promise<ServiceBatchResult> {
    const concurrency = Math.max(1, Math.min(8, Number(opts.concurrency ?? 4)));
    const result: ServiceBatchResult = { total: list.length, succeeded: [], failed: [] };
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < list.length) {
        const item = list[cursor++];
        try {
          const fn = (this as unknown as Record<string, (...a: unknown[]) => unknown>)[item.method];
          if (typeof fn !== 'function') {
            throw new SdkError('CAPABILITY_UNSUPPORTED', `Leaflet 不支持批量方法：${item.method}`);
          }
          const mergedOpts = { ...(item.opts ?? {}), id: item.opts?.id ?? item.id };
          const handle = await fn.call(this, ...(item.args ?? []), mergedOpts);
          result.succeeded.push({ id: mergedOpts.id as string | undefined, handle: handle as ServiceLayerHandle });
          opts.onSuccess?.(handle as ServiceLayerHandle);
        } catch (err) {
          const e = err instanceof SdkError ? err : new SdkError('SERVICE_LOAD_FAILED', String(err));
          result.failed.push({ id: item.id, error: e });
          opts.onError?.(e);
          if (opts.continueOnError === false) break;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, () => worker()));
    return result;
  }
  wfsTransaction(): never { return unsupported('wfsTransaction'); }
  add3dTiles(): never { return unsupported('add3dTiles'); }
  addI3s(): never { return unsupported('addI3s'); }
  addTerrain(): never { return unsupported('addTerrain'); }
  addMvt(): never { return unsupported('addMvt'); }
  addPmtiles(): never { return unsupported('addPmtiles'); }
  addWcs(): never { return unsupported('addWcs'); }
  addOgcApiCoverages(): never { return unsupported('addOgcApiCoverages'); }
  addLabel(wkt: string, text: string, opts: Record<string, unknown> = {}): unknown {
    const geom = parseWkt(wkt);
    const pos = collectPositions(geom)[0] ?? [0, 0];
    return L.marker(toLatLng(pos), {
      icon: L.divIcon({ html: `<span>${String(text).replace(/[&<>]/g, '')}</span>`, className: 'wgs-label' }),
      ...(opts as unknown as L.MarkerOptions),
    }).addTo(this.map);
  }

  // ---------- 混合模式（DOM 图层 CSS mix-blend-mode） ----------
  layerBlend(id: string, mode: import('../../types').LayerBlendMode): void {
    const rec = this.layers.get(id);
    if (!rec?.pane) return;
    const pane = this.map.getPane(rec.pane);
    if (!pane) return;
    pane.style.mixBlendMode = mode === 'normal' ? '' : mode;
    this.bus.emit('layer:change', { action: 'blend', id, mode });
  }

  // ---------- 卷帘 / 闪烁 / 书签 ----------
  swipeCompare(a: string, b: string, opts: SwipeOptions = {}): SwipeController {
    this.stopSwipe();
    const recA = this.layers.get(a);
    const recB = this.layers.get(b);
    const paneA = recA?.pane ? this.map.getPane(recA.pane) : undefined;
    const paneB = recB?.pane ? this.map.getPane(recB.pane) : undefined;
    let position = Math.max(0, Math.min(100, Number(opts.position ?? 50)));
    const horizontal = opts.orientation === 'horizontal';
    const apply = (): void => {
      // 与分隔线同侧：A 只显示左/上 position%，B 只显示右/下 (100 - position)%
      const pct = `${position}%`;
      const rest = `${100 - position}%`;
      if (paneA) paneA.style.clipPath = horizontal ? `inset(0 0 ${rest} 0)` : `inset(0 ${rest} 0 0)`;
      if (paneB) paneB.style.clipPath = horizontal ? `inset(${pct} 0 0 0)` : `inset(0 0 0 ${pct})`;
      if (paneA && opts.bringToFront !== false && paneB) paneA.style.zIndex = String(Number(paneB.style.zIndex) - 1);
      this.bus.emit('swipechange', { position, orientation: opts.orientation ?? 'vertical' });
    };
    apply();
    let divider: HTMLElement | undefined;
    let labels: HTMLElement[] = [];
    if (opts.divider !== false) {
      divider = document.createElement('div');
      divider.className = `wgs-swipe-divider wgs-swipe-${horizontal ? 'horizontal' : 'vertical'}`;
      divider.style.zIndex = '690';
      if (horizontal) divider.style.top = `${position}%`;
      else divider.style.left = `${position}%`;
      divider.innerHTML = '<div class="wgs-swipe-handle"></div>';
      this.mapHost.appendChild(divider);
      const placeLabels = (): void => {
        for (const l of labels) l.remove();
        labels = [];
        const make = (text: string, side: 'left' | 'right', bottom: boolean): HTMLElement => {
          const el = document.createElement('div');
          el.className = 'wgs-swipe-label';
          el.textContent = text;
          el.style.zIndex = '690';
          el.style.cssText += bottom
            ? `bottom:12px;${side}:12px;`
            : `top:12px;${side}:12px;`;
          this.mapHost.appendChild(el);
          return el;
        };
        if (opts.labelA) labels.push(make(opts.labelA, 'left', false));
        if (opts.labelB) labels.push(make(opts.labelB, horizontal ? 'left' : 'right', horizontal));
      };
      placeLabels();
      const onMove = (ev: PointerEvent): void => {
        const rect = this.mapHost.getBoundingClientRect();
        position = Math.max(0, Math.min(100, horizontal
          ? ((ev.clientY - rect.top) / rect.height) * 100
          : ((ev.clientX - rect.left) / rect.width) * 100));
        apply();
        if (divider) {
          if (horizontal) divider.style.top = `${position}%`;
          else divider.style.left = `${position}%`;
        }
      };
      const onUp = (): void => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      divider.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
    }
    const handlers = new Map<string, Set<EventHandler>>();
    const controller: SwipeController = {
      id: `swipe-${++seq}`,
      setPosition: (p) => { position = Math.max(0, Math.min(100, p)); apply(); if (divider) { if (horizontal) divider.style.top = `${position}%`; else divider.style.left = `${position}%`; } },
      getPosition: () => position,
      stop: () => this.stopSwipe(),
      remove: () => this.stopSwipe(),
      on: (event, cb) => { if (!handlers.has(event)) handlers.set(event, new Set()); handlers.get(event)!.add(cb); },
      off: (event, cb) => { handlers.get(event)?.delete(cb); },
    };
    this.bus.on('swipechange', (e) => {
      for (const cb of handlers.get('change') ?? []) cb(e);
    });
    this.swipeState = {
      controller,
      restore: () => {
        if (paneA) paneA.style.clipPath = '';
        if (paneB) paneB.style.clipPath = '';
        divider?.remove();
        for (const l of labels) l.remove();
        labels = [];
      },
    };
    opts.onSuccess?.(controller);
    return controller;
  }
  stopSwipe(): void {
    this.swipeState?.restore();
    this.swipeState = null;
    this.stopBlink();
  }
  blinkCompare(a: string, b: string, interval = 1000): BlinkController {
    let active = true;
    let toggle = false;
    this.layers.setVisible(b, false);
    this.blinkTimer = setInterval(() => {
      if (!active) return;
      toggle = !toggle;
      this.layers.setVisible(a, toggle);
      this.layers.setVisible(b, !toggle);
      this.bus.emit('blinkchange', { active: true, a, b });
    }, Math.max(100, interval));
    return {
      id: `blink-${++seq}`,
      stop: () => { active = false; this.stopBlink(); this.layers.setVisible(a, true); this.layers.setVisible(b, true); },
      remove: () => { active = false; this.stopBlink(); },
    };
  }
  stopBlink(): void {
    if (this.blinkTimer) { clearInterval(this.blinkTimer); this.blinkTimer = null; }
    this.bus.emit('blinkchange', { active: false });
  }
  addBookmark(name: string): unknown {
    // 停止进行中的飞行动画，避免把半途插值坐标存为书签
    this.map.stop();
    const c = this.map.getCenter();
    this.bookmarks.set(name, { center: [c.lng, c.lat], zoom: this.map.getZoom() });
    return { name, count: this.bookmarks.size };
  }
  gotoBookmark(name: string): unknown {
    const b = this.bookmarks.get(name);
    if (!b) return false;
    this.flyTo(b.center, { zoom: b.zoom });
    return true;
  }
  createTimeline(_opts?: TimelineOptions): TimelineController { return unsupported('createTimeline'); }
  getTimeline(): TimelineController | null { return this.timeline; }
  setTimeline(tl: TimelineController | null): void { this.timeline = tl; }

  // ---------- 导出 ----------
  async exportImage(opts: Record<string, unknown> = {}): Promise<Blob> {
    const scale = Math.max(1, Math.min(4,
      opts.scale !== undefined
        ? Number(opts.scale) * (opts.dpi !== undefined ? Number(opts.dpi) / 96 : 1)
        : opts.dpi !== undefined ? Number(opts.dpi) / 96 : 1,
    ));
    const size = this.map.getSize();
    const containerRect = this.map.getContainer().getBoundingClientRect();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(size.x * scale);
    canvas.height = Math.round(size.y * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new SdkError('UNKNOWN', '无法创建导出画布');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, size.x, size.y);
    for (const { img, rect } of this.layers.collectTileImages()) {
      try {
        ctx.drawImage(img, rect.left - containerRect.left, rect.top - containerRect.top, rect.width, rect.height);
      } catch {
        // 外部瓦片未开启 CORS 时跳过，不影响矢量与其余瓦片导出
      }
    }
    const paths = this.layers.collectVectorPaths();
    if (paths.length) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.x}" height="${size.y}" viewBox="0 0 ${size.x} ${size.y}">${paths.join('')}</svg>`;
      await new Promise<void>((resolve) => {
        const image = new Image();
        image.onload = () => { ctx.drawImage(image, 0, 0, size.x, size.y); resolve(); };
        image.onerror = () => resolve();
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      });
    }
    const format = String(opts.format ?? 'image/png');
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob?.((b) => b ? resolve(b) : reject(new SdkError('UNKNOWN', '画布导出失败')), format, Number(opts.quality ?? 0.92));
    });
    if (opts.autoDownload !== false) downloadBlob(blob, String(opts.filename ?? 'webgis-map.png'));
    return blob;
  }
  async exportPdf(opts: Record<string, unknown> = {}): Promise<Blob> {
    const jpeg = await this.exportImage({ ...opts, format: 'image/jpeg', autoDownload: false });
    const dataUrl = await blobToDataUrl(jpeg);
    const pdf = jpegToPdf(dataUrl, { width: Number(opts.width ?? 1200), height: Number(opts.height ?? 800) });
    if (opts.autoDownload !== false) downloadBlob(pdf, String(opts.filename ?? 'webgis-map.pdf'));
    return pdf;
  }
  printMap(opts: Record<string, unknown> = {}): void {
    void this.exportImage({ ...opts, autoDownload: false }).then((blob) => {
      const url = URL.createObjectURL(blob);
      const win = window.open('', '_blank');
      if (win) win.document.write(`<html><head><title>打印地图</title></head><body style="margin:0"><img src="${url}" style="width:100%" onload="window.print()"/></body></html>`);
    });
  }
  fullscreen(): void {
    const el = this.mapHost.querySelector<HTMLElement>('.wgs-page') ?? this.mapHost;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  }

  // ---------- 状态与转换 ----------
  serializeState(): MapStateSnapshot {
    const vs = this.getViewState();
    return {
      center: vs.center, zoom: vs.zoom, rotation: 0,
      layers: this.layers.getAll().map((l) => ({ id: l.id, visible: l.visible, opacity: l.opacity, zIndex: l.zIndex })),
    };
  }
  restoreState(state: MapStateSnapshot): void {
    this.flyTo(state.center, { zoom: state.zoom });
    for (const l of state.layers ?? []) {
      this.layers.setZIndex(l.id, l.zIndex);
      this.layers.setOpacity(l.id, l.opacity);
      this.layers.setVisible(l.id, l.visible);
    }
  }
  toGeoJSON(layerId: string): Record<string, unknown> {
    return toFeatureCollection(this.layers.get(layerId)?.features ?? []) as unknown as Record<string, unknown>;
  }
  toWkt(id: string): string | string[] | null {
    const rec = this.layers.get(id);
    if (!rec?.features?.length) return null;
    const list = rec.features.map((f) => stringifyWkt(f.geometry)).filter((s): s is string => Boolean(s));
    return list.length === 1 ? list[0] : list.length ? list : null;
  }
  toKml(layerId: string, opts: Record<string, unknown> = {}): string {
    const rec = this.layers.get(layerId);
    const placemarks = (rec?.features ?? []).map((f) => {
      const wkt = stringifyWkt(f.geometry);
      return `<Placemark><name>${String(f.properties?.name ?? f.id ?? '').replace(/[&<>]/g, '')}</name>${wkt ? `<description>${wkt}</description>` : ''}</Placemark>`;
    }).join('');
    const kml = `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${placemarks}</Document></kml>`;
    if (opts.autoDownload) downloadBlob(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' }), String(opts.filename ?? 'webgis-map.kml'));
    return kml;
  }
  getFeaturesInExtent(bounds: Bounds, opts: { layerIds?: readonly string[] } = {}): unknown[] {
    const out: unknown[] = [];
    for (const rec of this.layers.getAll()) {
      if (opts.layerIds && !opts.layerIds.includes(rec.id)) continue;
      if (rec.kind !== 'vector' || !rec.features) continue;
      for (const f of rec.features) {
        const pts = collectPositions(f.geometry);
        if (pts.some(([x, y]) => x >= bounds[0] && x <= bounds[2] && y >= bounds[1] && y <= bounds[3])) {
          out.push({ ...f, layerId: rec.id });
        }
      }
    }
    return out;
  }

  // ---------- 几何分析 ----------
  buffer(wkt: string, distance: number, opts: BufferOptions = {}): GeoJsonFeatureCollection {
    return analyzeBuffer(normalizeGeometryInput(wkt), distance, opts);
  }
  clip(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('clip', normalizeGeometryInput(a), normalizeGeometryInput(b), opts as Record<string, unknown>);
  }
  intersect(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('intersect', normalizeGeometryInput(a), normalizeGeometryInput(b), opts as Record<string, unknown>);
  }
  union(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('union', normalizeGeometryInput(a), normalizeGeometryInput(b), opts as Record<string, unknown>);
  }
  difference(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('difference', normalizeGeometryInput(a), normalizeGeometryInput(b), opts as Record<string, unknown>);
  }
  queryByCircle(center: LngLat, radius: number, opts: SpatialQueryOptions = {}): unknown[] {
    return this.queryByGeometry(buildCircleGeometry(center, radius, opts), opts);
  }
  queryByPolygon(wkt: GeoJsonInput, opts: SpatialQueryOptions = {}): unknown[] {
    return this.queryByGeometry(normalizeGeometryInput(wkt), opts);
  }
  private queryByGeometry(geom: import('../../types').GeoJsonGeometry, opts: SpatialQueryOptions = {}): unknown[] {
    const out: unknown[] = [];
    for (const rec of this.layers.getAll()) {
      if (opts.layerIds && !opts.layerIds.includes(rec.id)) continue;
      if (rec.kind !== 'vector' || !rec.features) continue;
      for (const f of rec.features) {
        // 用完整几何与查询圆/多边形求交，避免面、线要素只用首个顶点判断而漏检
        if (!featureIntersects(f, geom)) continue;
        const pts = collectPositions(f.geometry);
        out.push({ id: f.id, layerId: rec.id, lngLat: pts[0] ?? [0, 0], properties: f.properties });
      }
    }
    return out;
  }
  nearestPoint(point: LngLat | string, features: unknown, opts: NearestPointOptions = {}): NearestPointResult | null {
    const p: LngLat = typeof point === 'string' ? (collectPositions(parseWkt(point))[0] ?? [0, 0]) : point;
    const arr = Array.isArray(features) ? features : (features as { features?: unknown[] })?.features ?? [];
    const items = arr
      .filter((x): x is { feature: { type: string; geometry?: unknown; properties?: unknown }; layerId?: string } =>
        Boolean(x) && typeof x === 'object' && (x as { feature?: unknown }).feature !== undefined)
      .map((x) => ({ feature: x.feature as never, layerId: x.layerId }));
    return findNearestFeature(p, items, opts);
  }

  // ---------- WKT 工具 ----------
  readonly wkt: WktUtils = {
    transformWkt: (wkt, from, to) => {
      void to;
      const geom = parseWkt(wkt);
      const mapCrs = (crs: string): 'EPSG:4326' | 'GCJ-02' | 'BD-09' | 'CGCS2000' => {
        const k = crs.toUpperCase();
        if (k.includes('GCJ')) return 'GCJ-02';
        if (k.includes('BD')) return 'BD-09';
        if (k.includes('CGCS')) return 'CGCS2000';
        return 'EPSG:4326';
      };
      const walk = (c: unknown): unknown => {
        if (!Array.isArray(c)) return c;
        if (typeof c[0] === 'number' && typeof c[1] === 'number') {
          const t = transformCoord([Number(c[0]), Number(c[1])], mapCrs(from));
          return [t[0], t[1], ...c.slice(2)];
        }
        return c.map(walk);
      };
      const g = geom as unknown as Record<string, unknown>;
      if ('coordinates' in g) g.coordinates = walk(g.coordinates);
      return stringifyWkt(geom);
    },
    getWktBounds: (wkt) => {
      const pos = collectPositions(parseWkt(wkt));
      if (!pos.length) return [0, 0, 0, 0];
      return [Math.min(...pos.map((p) => p[0])), Math.min(...pos.map((p) => p[1])),
        Math.max(...pos.map((p) => p[0])), Math.max(...pos.map((p) => p[1]))];
    },
    getWktPoints: (wkt) => collectPositions(parseWkt(wkt)),
    getWktArea: (wkt) => {
      const g = parseWkt(wkt);
      const rings = (g as unknown as { coordinates?: number[][][] }).coordinates ?? [];
      const ring: LngLat[] = (rings[0] ?? []).map((c) => [c[0], c[1]]);
      if (ring.length < 4) return 0;
      let sum = 0;
      for (let i = 0; i < ring.length - 1; i++) {
        const a = ring[i]; const b = ring[i + 1];
        sum += ((b[0] - a[0]) * Math.PI) / 180 * (2 + Math.sin((a[1] * Math.PI) / 180) + Math.sin((b[1] * Math.PI) / 180));
      }
      return Math.abs((sum * 6371008.8 ** 2) / 2);
    },
    getWktLength: (wkt) => {
      const pos = collectPositions(parseWkt(wkt));
      let len = 0;
      for (let i = 1; i < pos.length; i++) {
        const a = pos[i - 1]; const b = pos[i];
        const rad = Math.PI / 180;
        const s = Math.sin(((b[1] - a[1]) * rad) / 2) ** 2
          + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
        len += 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(s)));
      }
      return len;
    },
  };
  transformWkt = (wkt: string, from: string, to: string) => this.wkt.transformWkt(wkt, from, to);
  getWktBounds = (wkt: string) => this.wkt.getWktBounds(wkt);
  getWktPoints = (wkt: string) => this.wkt.getWktPoints(wkt);
  getWktArea = (wkt: string) => this.wkt.getWktArea(wkt);
  getWktLength = (wkt: string) => this.wkt.getWktLength(wkt);

  /** 诊断用：导出能力矩阵中已实现的条目 */
  getCapabilityEntry(key: string): LeafletCapabilityEntry | undefined { return LEAFLET_CAPABILITY_MATRIX[key]; }

  // ---------- ECharts 地理联动 ----------
  addEchartsLayer = (option: Record<string, unknown>, opts?: Parameters<LeafletEchartsApi['addEchartsLayer']>[1]) =>
    this.echartsApi.addEchartsLayer(option, opts);
  removeEchartsLayer = (id: string): boolean => this.echartsApi.removeEchartsLayer(id);
  clearEchartsLayers = (): void => this.echartsApi.clearEchartsLayers();

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopSwipe();
    this.stopBlink();
    this.echartsApi.clearEchartsLayers();
    this.overlayFacade.dispose();
    this.bus.clear();
    this.map.remove();
  }
}

export function createLeafletEngine(
  mapHost: HTMLElement,
  opts: LeafletEngineOptionsInternal = {},
): LeafletEngine {
  return new LeafletEngine(mapHost, opts);
}
