/**
 * MapLibre 地图编排：双实例真裁剪卷帘、闪烁对比、鹰眼、画中画、放大镜、多窗格联动、差异高亮与响应式重排。
 * 辅助视图均为独立 maplibregl.Map 实例，克隆离线经纬网与可见矢量，互不影响主图 WebGL 状态。
 */

import * as maplibregl from 'maplibre-gl';
import type { Bounds, GeoJsonFeatureCollection, LngLat } from '../../types';
import type {
  DifferenceHighlightHandle, DifferenceHighlightOptions, InsetMapHandle, InsetMapOptions,
  MagnifierHandle, MagnifierOptions, MultiPaneConfig, MultiPaneHandle,
  ResponsiveLayoutHandle, SyncMapsHandle, SyncMapsOptions,
} from '../../types/composition';
import { analyzeGeometryOp } from '../../shared/geometry-analysis';
import { normalizeGeometryInput } from '../../shared/wkt-parser';
import { buildGeoJsonSpec } from './maplibre-layers';
import type { MapLibreLayerRecord } from './maplibre-layers';
import { expandTileSubdomains } from './maplibre-services';
import { nextId, onMapEvents, whenStyleReady } from './maplibre-utils';

type MLMap = maplibregl.Map;

export interface MapLibreCompositionHost {
  readonly map: MLMap;
  readonly mapHost: HTMLElement;
  getAllLayers(): MapLibreLayerRecord[];
  addLayer(def: import('../../types').LayerDef): MapLibreLayerRecord;
  removeLayer(id: string): boolean;
  setLayerVisible(id: string, visible: boolean): void;
}

/** 辅助视图样式：优先克隆主图实时 Style（保留当前底图、瓦片协议、矢量样式与显隐），否则退回内置离线经纬网 */
export function createAuxiliaryStyle(
  records: readonly MapLibreLayerRecord[],
  hostMap?: MLMap,
  allRecords?: readonly MapLibreLayerRecord[],
): Record<string, unknown> {
  // style.load 触发时 isStyleLoaded() 可能仍为 false，但 Style JSON 已具备完整图层；
  // 以真实图层存在为准克隆，避免退回占位样式导致辅助窗口无底图。
  const hostStyle = hostMap ? hostMap.getStyle() : undefined;
  if (hostStyle && hostStyle.layers.length > 0) {
    const style = hostStyle;
    const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
    const sources = clone<Record<string, unknown>>(style.sources ?? {});
    let layers = clone<Array<Record<string, unknown>>>(style.layers ?? []);
    // 卷帘 A/B 视图：仅保留底图 + 指定图层，避免另一侧图层串入
    if (allRecords && allRecords.length > 0) {
      const allowedLayers = new Set<string>();
      for (const r of allRecords) if (r.basemap && r.visible) r.layerIds.forEach((lid) => allowedLayers.add(lid));
      for (const r of records) if (r.visible) r.layerIds.forEach((lid) => allowedLayers.add(lid));
      layers = layers.filter((l) => allowedLayers.has(String(l.id)));
      const usedSources = new Set<string>();
      for (const l of layers) {
        if (typeof l.source === 'string') usedSources.add(l.source);
      }
      for (const sid of Object.keys(sources)) if (!usedSources.has(sid)) delete sources[sid];
    }
    const out: Record<string, unknown> = { version: 8, sources, layers };
    if (style.glyphs) out.glyphs = style.glyphs;
    if (style.sprite) out.sprite = style.sprite;
    return out;
  }
  const grid: GeoJsonFeatureCollection = { type: 'FeatureCollection', features: [] };
  for (let lon = -180; lon <= 180; lon += 15) {
    grid.features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[lon, -85], [lon, 85]] } });
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    grid.features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[-180, lat], [180, lat]] } });
  }
  const sources: Record<string, unknown> = { 'wgs-aux-grid': { type: 'geojson', data: grid } };
  const layers: Array<Record<string, unknown>> = [
    { id: 'wgs-aux-bg', type: 'background', paint: { 'background-color': '#e8f0f8' } },
    { id: 'wgs-aux-grid-line', type: 'line', source: 'wgs-aux-grid', paint: { 'line-color': '#cbd5e1', 'line-width': 0.6 } },
  ];
  for (const rec of records) {
    if (!rec.visible) continue;
    const url = typeof rec.def.url === 'string' ? rec.def.url : '';
    if (url && url !== 'wgs-grid://' && (/\{z\}/.test(url) || url.startsWith('wgs-wms://'))) {
      const sid = `wgs-aux-raster-${rec.id}`;
      sources[sid] = { type: 'raster', tiles: expandTileSubdomains(url), tileSize: 256 };
      layers.push({ id: `${sid}-layer`, type: 'raster', source: sid, paint: { 'raster-opacity': rec.opacity } });
    }
    if (rec.features?.features.length) {
      const spec = buildGeoJsonSpec(`aux-${rec.id}`, rec.features, { style: rec.def.style as import('../../types').StyleInput | undefined });
      for (const [sid, src] of spec.sources) sources[sid] = src;
      for (const layer of spec.layers) layers.push(layer);
    }
  }
  return { version: 8, sources, layers };
}

function auxiliaryMap(
  container: HTMLElement,
  records: readonly MapLibreLayerRecord[],
  center: LngLat,
  zoom: number,
  hostMap?: MLMap,
): MLMap {
  const m = new maplibregl.Map({
    container,
    style: createAuxiliaryStyle(records, hostMap) as never,
    center: center as never,
    zoom,
    interactive: false,
    attributionControl: false,
  });
  // 主图样式尚未就绪时先用内置经纬网占位，待样式加载后同步为真实底图与图层
  if (hostMap && !hostMap.isStyleLoaded()) {
    let stopped = false;
    m.once('remove', () => { stopped = true; });
    whenStyleReady(hostMap, () => {
      if (stopped) return;
      whenStyleReady(m, () => {
        if (!stopped) m.setStyle(createAuxiliaryStyle(records, hostMap) as never);
      });
    });
  }
  return m;
}

export function syncMapLibreMaps(maps: readonly MLMap[], opts: SyncMapsOptions = {}): SyncMapsHandle {
  const syncCenter = opts.center !== false;
  const syncZoom = opts.zoom !== false;
  const syncBearing = opts.rotation !== false;
  const syncPitch = opts.rotation !== false;
  const bidirectional = opts.bidirectional !== false;
  const unbinds: Array<() => void> = [];
  const guard = new WeakSet<MLMap>();

  // 任一源地图移动都广播给其余全部地图；guard 只拦截被 jumpTo 的目标，避免递归循环。
  // 若只做 primary→secondary 双向绑定，从 secondary 发起的同步会被 primary 的重入守卫挡住，
  // 导致其余窗格无法跟随（多窗格场景尤其明显）。
  const sources = bidirectional ? maps : maps.slice(0, 1);
  for (const src of sources) {
    const onMove = (): void => {
      if (guard.has(src)) return;
      const camera = {
        ...(syncCenter ? { center: src.getCenter() } : {}),
        ...(syncZoom ? { zoom: src.getZoom() } : {}),
        ...(syncBearing ? { bearing: src.getBearing() } : {}),
        ...(syncPitch ? { pitch: src.getPitch() } : {}),
      };
      for (const dst of maps) {
        if (dst === src) continue;
        guard.add(dst);
        dst.jumpTo(camera);
        queueMicrotask(() => guard.delete(dst));
      }
    };
    src.on('move', onMove);
    unbinds.push(() => src.off('move', onMove));
  }
  const stop = (): void => { unbinds.forEach((fn) => fn()); unbinds.length = 0; };
  return { id: nextId('ml-sync'), stop, remove: stop };
}

/** 双实例真裁剪卷帘（支持任意瓦片 / 矢量 / 3D 地形，拖动分隔轴与方向切换） */
export function createMapLibreSwipeOverlay(
  host: MapLibreCompositionHost,
  layerA: string,
  layerB: string,
  opts: {
    position?: number; orientation?: 'vertical' | 'horizontal';
    labelA?: string; labelB?: string; container?: HTMLElement;
  } = {},
): { controller: import('../../types').SwipeController; stop(): void; remove(): void } {
  const wrap = document.createElement('div');
  wrap.className = 'wgs-ml-swipe';
  wrap.style.cssText = 'position:absolute;inset:0;z-index:15;pointer-events:none;';
  const paneA = document.createElement('div');
  paneA.className = 'wgs-ml-swipe-a';
  paneA.style.cssText = 'position:absolute;inset:0;';
  const paneB = document.createElement('div');
  paneB.className = 'wgs-ml-swipe-b';
  paneB.style.cssText = 'position:absolute;inset:0;';
  const divider = document.createElement('div');
  divider.className = 'wgs-swipe-divider';
  divider.style.cssText = 'position:absolute;z-index:5;background:#38bdf8;pointer-events:auto;cursor:ew-resize;';
  const labelAEl = document.createElement('div');
  const labelBEl = document.createElement('div');
  labelAEl.className = 'wgs-swipe-label';
  labelBEl.className = 'wgs-swipe-label';
  labelAEl.style.cssText = labelBEl.style.cssText = 'position:absolute;z-index:6;padding:3px 8px;background:#0f172add;color:#fff;font-size:11px;border-radius:3px;pointer-events:none;';
  labelAEl.textContent = opts.labelA ?? layerA;
  labelBEl.textContent = opts.labelB ?? layerB;
  wrap.append(paneA, paneB, divider, labelAEl, labelBEl);
  (opts.container ?? host.mapHost).appendChild(wrap);

  let mapA: MLMap | null = null;
  let mapB: MLMap | null = null;
  let stopped = false;
  const createAuxiliaryMaps = (): void => {
    if (stopped || mapA || mapB) return;
    const all = host.getAllLayers();
    const a = all.find((r) => r.id === layerA || r.id === `wgs-source-${layerA}`);
    const b = all.find((r) => r.id === layerB || r.id === `wgs-source-${layerB}`);
    const c = host.map.getCenter();
    const cam = { center: [c.lng, c.lat] as never, zoom: host.map.getZoom(), bearing: host.map.getBearing(), pitch: host.map.getPitch() };
    mapA = new maplibregl.Map({
      container: paneA, style: createAuxiliaryStyle(a ? [a] : [], host.map, all) as never,
      ...cam, interactive: false, attributionControl: false,
    });
    mapB = new maplibregl.Map({
      container: paneB, style: createAuxiliaryStyle(b ? [b] : [], host.map, all) as never,
      ...cam, interactive: false, attributionControl: false,
    });
  };
  // 等待主图真实样式就绪后再建两个辅助实例，避免占位样式与 style diff 竞态导致底图丢失
  whenStyleReady(host.map, createAuxiliaryMaps);
  const sync = (): void => {
    if (!mapA || !mapB) return;
    const c = host.map.getCenter();
    const cam = { center: [c.lng, c.lat] as never, zoom: host.map.getZoom(), bearing: host.map.getBearing(), pitch: host.map.getPitch() };
    mapA.jumpTo(cam);
    mapB.jumpTo(cam);
  };
  const offSync = onMapEvents(host.map, 'move rotate pitch zoom', sync);

  let position = opts.position ?? 50;
  let orientation = opts.orientation ?? 'vertical';
  const apply = (): void => {
    const pct = Math.max(0, Math.min(100, position));
    if (orientation === 'vertical') {
      paneA.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
      paneB.style.clipPath = `inset(0 0 0 ${pct}%)`;
      divider.style.left = `${pct}%`;
      divider.style.top = '0';
      divider.style.bottom = '0';
      divider.style.width = '3px';
      divider.style.height = '';
      divider.style.cursor = 'ew-resize';
      labelAEl.style.left = '10px';
      labelAEl.style.top = '10px';
      labelBEl.style.right = '10px';
      labelBEl.style.top = '10px';
    } else {
      paneA.style.clipPath = `inset(0 0 ${100 - pct}% 0)`;
      paneB.style.clipPath = `inset(${pct}% 0 0 0)`;
      divider.style.top = `${pct}%`;
      divider.style.left = '0';
      divider.style.height = '3px';
      divider.style.width = '';
      divider.style.cursor = 'ns-resize';
      labelAEl.style.left = '10px';
      labelAEl.style.top = '10px';
      labelBEl.style.left = '10px';
      labelBEl.style.bottom = '10px';
    }
  };
  apply();

  const listeners = new Map<string, Set<import('../../types').EventHandler>>();
  const emit = (event: string, payload?: unknown): void => listeners.get(event)?.forEach((cb) => cb(payload as never));
  let dragging = false;
  const onMove = (e: MouseEvent): void => {
    if (!dragging) return;
    const rect = wrap.getBoundingClientRect();
    position = orientation === 'vertical'
      ? ((e.clientX - rect.left) / rect.width) * 100
      : ((e.clientY - rect.top) / rect.height) * 100;
    apply();
    emit('change', { position });
  };
  const onUp = (): void => { dragging = false; };
  divider.addEventListener('mousedown', (e) => { dragging = true; e.preventDefault(); });
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);

  const stop = (): void => {
    stopped = true;
    offSync();
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
    mapA?.remove();
    mapB?.remove();
    wrap.remove();
  };
  const controller = {
    id: nextId('ml-swipe'),
    setPosition: (p: number) => { position = p; apply(); emit('change', { position }); },
    getPosition: () => position,
    setOrientation: (o: 'vertical' | 'horizontal') => { orientation = o; apply(); },
    on: (event: string, cb: import('../../types').EventHandler) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
    },
    off: (event: string, cb: import('../../types').EventHandler) => listeners.get(event)?.delete(cb),
    stop,
    remove: stop,
  };
  return { controller, stop, remove: stop };
}

export function createMapLibreOverviewMap(
  host: MapLibreCompositionHost,
  opts: { enabled?: boolean; collapsed?: boolean; collapsible?: boolean; size?: [number, number] } = {},
): HTMLElement | null {
  let box = host.mapHost.querySelector<HTMLElement>('.wgs-ml-overview');
  if (opts.enabled === false) { box?.remove(); return null; }
  if (box) return box;
  const [w, h] = opts.size ?? [168, 112];
  box = document.createElement('div');
  box.className = 'wgs-ml-overview';
  box.style.cssText = `position:absolute;left:12px;bottom:36px;width:${w}px;height:${h}px;z-index:35;background:#fff;border:1px solid #cbd5e1;border-radius:6px;overflow:hidden;box-shadow:0 2px 10px #0002;`;
  host.mapHost.appendChild(box);
  const mini = auxiliaryMap(box, host.getAllLayers(), [116.397, 39.908], 4, host.map);
  const rect = document.createElement('div');
  rect.className = 'wgs-ml-overview-rect';
  rect.style.cssText = 'position:absolute;border:2px solid #ef4444;background:rgba(239,68,68,0.12);pointer-events:none;';
  host.mapHost.appendChild(rect);
  const sync = (): void => {
    const c = host.map.getCenter();
    mini.jumpTo({ center: [c.lng, c.lat] as never, zoom: Math.max(2, host.map.getZoom() - 4) });
    const b = host.map.getBounds();
    const sw = mini.project([b.getWest(), b.getSouth()] as never);
    const ne = mini.project([b.getEast(), b.getNorth()] as never);
    rect.style.left = `${sw.x}px`;
    rect.style.top = `${ne.y}px`;
    rect.style.width = `${Math.max(8, ne.x - sw.x)}px`;
    rect.style.height = `${Math.max(8, sw.y - ne.y)}px`;
  };
  const offSync = onMapEvents(host.map, 'move zoom', sync);
  requestAnimationFrame(sync);
  (box as HTMLElement & { _cleanup?: () => void })._cleanup = () => {
    offSync();
    rect.remove();
    mini.remove();
  };
  return box;
}

export function createMapLibreInsetMap(
  host: MapLibreCompositionHost,
  bounds: Bounds,
  opts: InsetMapOptions = {},
): InsetMapHandle {
  const id = opts.id ?? nextId('inset');
  const [w, h] = opts.size ?? [220, 150];
  const box = document.createElement('div');
  box.className = 'wgs-ml-inset';
  box.style.cssText = `position:absolute;right:12px;bottom:36px;width:${w}px;height:${h}px;z-index:35;background:#fff;border:1px solid #cbd5e1;border-radius:6px;overflow:hidden;box-shadow:0 2px 10px #0002;`;
  host.mapHost.appendChild(box);
  const center: LngLat = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
  const mini = auxiliaryMap(box, host.getAllLayers(), center, 7 - (opts.zoomDelta ?? 0), host.map);
  let syncEnabled = opts.sync !== false;
  let offSync: (() => void) | null = null;
  const setSync = (enabled: boolean): void => {
    syncEnabled = enabled;
    offSync?.();
    offSync = null;
    if (enabled) {
      const onMove = (): void => {
        const c = host.map.getCenter();
        mini.jumpTo({ center: [c.lng, c.lat] as never, zoom: Math.max(1, host.map.getZoom() - (opts.zoomDelta ?? 3)) });
      };
      offSync = onMapEvents(host.map, 'move zoom', onMove);
    }
  };
  setSync(syncEnabled);
  const remove = (): void => { offSync?.(); mini.remove(); box.remove(); };
  return {
    id, element: box, map: mini,
    get syncEnabled() { return syncEnabled; },
    setBounds: (b) => mini.fitBounds(b as never, { padding: 10 }),
    setSync, remove,
  };
}

export function createMapLibreMagnifier(
  host: MapLibreCompositionHost,
  lng: number,
  lat: number,
  factor: number,
  opts: MagnifierOptions = {},
): MagnifierHandle {
  const id = opts.id ?? nextId('mag');
  const size = opts.size ?? 150;
  const box = document.createElement('div');
  box.className = 'wgs-ml-magnifier';
  box.style.cssText = `position:absolute;left:0;top:0;width:${size}px;height:${size}px;border:2px solid #38bdf8;border-radius:50%;overflow:hidden;z-index:36;pointer-events:none;visibility:hidden;background:#fff;box-shadow:0 4px 14px #0003;`;
  host.mapHost.appendChild(box);
  const mini = auxiliaryMap(box, host.getAllLayers(), [lng, lat], host.map.getZoom() + Math.max(1, Math.round(Math.log2(Math.max(1, factor)))), host.map);
  const listeners = new Map<string, Set<import('../../types').EventHandler>>();
  const emit = (event: string, payload?: unknown): void => listeners.get(event)?.forEach((cb) => cb(payload as never));
  const onMove = (e: maplibregl.MapMouseEvent): void => {
    box.style.visibility = 'visible';
    box.style.left = `${Math.max(0, Math.min(host.mapHost.clientWidth - size, e.point.x - size / 2))}px`;
    box.style.top = `${Math.max(0, Math.min(host.mapHost.clientHeight - size, e.point.y - size / 2))}px`;
    mini.resize();
    mini.jumpTo({ center: [e.lngLat.lng, e.lngLat.lat] as never });
    emit('move', { lngLat: [e.lngLat.lng, e.lngLat.lat] });
  };
  const onLeave = (): void => { box.style.visibility = 'hidden'; };
  host.map.on('mousemove', onMove);
  host.map.on('mouseout', onLeave);
  return {
    id, element: box, map: mini,
    setPosition: (x, y) => { mini.jumpTo({ center: [x, y] as never }); emit('move', { lngLat: [x, y] }); },
    setFactor: (f) => mini.setZoom(host.map.getZoom() + Math.max(1, Math.round(Math.log2(Math.max(1, f))))),
    on: (event, cb) => { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event)!.add(cb); },
    off: (event, cb) => listeners.get(event)?.delete(cb),
    remove: () => {
      host.map.off('mousemove', onMove);
      host.map.off('mouseout', onLeave);
      listeners.clear();
      mini.remove();
      box.remove();
    },
  };
}

export function createMapLibreMultiPaneLayout(
  host: MapLibreCompositionHost,
  config: MultiPaneConfig,
): MultiPaneHandle {
  const id = nextId('panes');
  const paneConfigs = config.panes ?? [];
  const count = Math.max(2, paneConfigs.length);
  const syncEnabled = config.sync !== false;
  const wrap = document.createElement('div');
  wrap.className = 'wgs-ml-multipane';
  const setOrientation = (orientation: 'horizontal' | 'vertical'): void => {
    wrap.style.cssText = `position:absolute;inset:0;z-index:14;display:grid;grid-template-${orientation === 'horizontal' ? 'rows' : 'columns'}:repeat(${count},1fr);background:#0f172a;`;
  };
  setOrientation(config.orientation ?? 'horizontal');
  const panes: MLMap[] = [];
  const cells: HTMLElement[] = [];
  for (let i = 0; i < count; i++) {
    const pc = paneConfigs[i];
    const cell = document.createElement('div');
    cell.style.cssText = 'position:relative;border:1px solid #334155;';
    if (pc?.title) {
      const title = document.createElement('div');
      title.className = 'wgs-ml-swipe-label';
      title.style.cssText = 'position:absolute;top:8px;left:8px;z-index:5;';
      title.textContent = pc.title;
      cell.appendChild(title);
    }
    wrap.appendChild(cell);
    cells.push(cell);
  }
  // 先挂载容器再创建 MapLibre 实例，避免默认 400×300 画布尺寸
  (config.container ?? host.mapHost).appendChild(wrap);
  const paneStyle = (i: number): Record<string, unknown> => {
    const all = host.getAllLayers();
    const wanted = paneConfigs[i]?.layers;
    const recs = wanted?.length ? all.filter((r) => wanted.includes(r.id)) : all;
    return createAuxiliaryStyle(recs, host.map, wanted?.length ? all : undefined);
  };
  for (let i = 0; i < cells.length; i++) {
    const pc = paneConfigs[i];
    const c = host.map.getCenter();
    panes.push(new maplibregl.Map({
      container: cells[i],
      style: paneStyle(i) as never,
      center: (!syncEnabled && pc?.center ? pc.center : [c.lng, c.lat]) as never,
      zoom: !syncEnabled && pc?.zoom !== undefined ? pc.zoom : host.map.getZoom(),
      interactive: syncEnabled,
      attributionControl: false,
    }));
  }
  if (!host.map.isStyleLoaded()) {
    let stopped = false;
    panes[0]?.once('remove', () => { stopped = true; });
    whenStyleReady(host.map, () => {
      if (stopped) return;
      panes.forEach((m, i) => whenStyleReady(m, () => {
        if (!stopped) m.setStyle(paneStyle(i) as never);
      }));
    });
  }
  requestAnimationFrame(() => panes.forEach((m) => m.resize()));
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => panes.forEach((m) => m.resize())) : null;
  ro?.observe(wrap);
  let sync = syncEnabled ? syncMapLibreMaps([host.map, ...panes], config.syncOptions) : null;
  const remove = (): void => { ro?.disconnect(); sync?.stop(); panes.forEach((m) => m.remove()); wrap.remove(); };
  return {
    id, element: wrap,
    panes: panes.map((m, i) => ({ id: `${id}-pane-${i}`, map: m, element: cells[i] })),
    get syncEnabled() { return Boolean(sync); },
    setLayout: setOrientation,
    setSync: (enabled: boolean) => {
      sync?.stop();
      sync = enabled ? syncMapLibreMaps([host.map, ...panes], config.syncOptions) : null;
    },
    remove,
  };
}

export function createMapLibreDifferenceHighlight(
  host: MapLibreCompositionHost,
  geoA: unknown,
  geoB: unknown,
  opts: DifferenceHighlightOptions = {},
): DifferenceHighlightHandle {
  const id = opts.id ?? nextId('diff');
  const a = normalizeGeometryInput(geoA);
  const b = normalizeGeometryInput(geoB);
  const result = analyzeGeometryOp('difference', a, b);
  const style = (opts.style ?? {}) as Record<string, unknown>;
  const rec = host.addLayer({
    id, name: '差异高亮', type: 'geojson', data: result, zIndex: opts.zIndex,
    style: {
      fill: {
        color: String(style.fillColor ?? style.fill ?? '#ef4444'),
        opacity: Number(style.fillOpacity ?? 0.55),
      },
      stroke: {
        color: String(style.lineColor ?? style.strokeColor ?? '#b91c1c'),
        width: Number(style.lineWidth ?? style.strokeWidth ?? 2),
      },
    },
  });
  return { id, layerId: rec.id, result, remove: () => { host.removeLayer(rec.id); } };
}

export function createMapLibreResponsiveLayout(host: MapLibreCompositionHost): ResponsiveLayoutHandle {
  const onResize = (): void => {
    host.map.resize();
    host.mapHost.querySelectorAll<HTMLElement>('.wgs-ml-overview, .wgs-ml-inset').forEach((el) => {
      if (host.mapHost.clientWidth < 560) el.style.display = 'none';
      else el.style.display = '';
    });
  };
  window.addEventListener('resize', onResize);
  return { stop: () => window.removeEventListener('resize', onResize), remove: () => window.removeEventListener('resize', onResize) };
}
