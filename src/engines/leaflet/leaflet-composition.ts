/**
 * Leaflet 地图级编排：鹰眼、画中画、放大镜、多窗格联动、差异高亮与响应式重排。
 * 辅助视图均使用轻量 L.Map 实例，独立于主图 pane 体系。
 */

import * as L from 'leaflet';
import type { Bounds, EventHandler, GeoJsonFeatureCollection, GeoJsonInput, LngLat } from '../../types';
import type {
  DifferenceHighlightHandle, DifferenceHighlightOptions, InsetMapHandle, InsetMapOptions,
  MagnifierHandle, MagnifierOptions, MultiPaneConfig, MultiPaneHandle,
  ResponsiveLayoutHandle, SyncMapsHandle, SyncMapsOptions,
} from '../../types/composition';
import { analyzeGeometryOp } from '../../shared/geometry-analysis';
import { normalizeGeometryInput } from '../../shared/wkt-parser';
import { createOfflineGridLayer, fromLatLngBounds, toLatLng, toLatLngBounds } from './leaflet-utils';
import type { LeafletLayerRecord } from './leaflet-layers';

export interface LeafletCompositionHost {
  readonly map: L.Map;
  readonly mapHost: HTMLElement;
  getAllLayers(): LeafletLayerRecord[];
  addLayer(def: import('../../types').LayerDef): LeafletLayerRecord;
  removeLayer(id: string): boolean;
}

let compSeq = 0;

/** 关闭辅助地图的交互能力 */
function staticMap(container: HTMLElement, center: L.LatLngExpression, zoom: number): L.Map {
  const m = L.map(container, {
    center, zoom, zoomControl: false, attributionControl: false,
    dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
    touchZoom: false, boxZoom: false, keyboard: false,
  });
  return m;
}

/** 克隆主图的底图/瓦片/经纬网与可见矢量要素到辅助视图 */
function cloneBaseLayers(host: LeafletCompositionHost, target: L.Map, layerIds?: readonly string[]): L.Layer[] {
  const out: L.Layer[] = [];
  for (const rec of host.getAllLayers()) {
    if (!rec.visible) continue;
    if (layerIds?.length && !layerIds.includes(rec.id)) continue;
    // 离线经纬网 / 自定义网格底图：辅助视图同样需要参考底图，否则一片空白
    if (rec.kind === 'grid') {
      const grid = createOfflineGridLayer();
      grid.setOpacity(rec.opacity);
      grid.addTo(target);
      out.push(grid);
      continue;
    }
    // 主图可见矢量要素（如对比多边形）同步到辅助视图，便于鹰眼/画中画/多窗格辨识
    if (rec.kind === 'vector' && rec.features?.length) {
      const geo = L.geoJSON({ type: 'FeatureCollection', features: rec.features } as unknown as GeoJSON.GeoJsonObject, {
        style: { color: '#2563eb', weight: 1.5, fillColor: '#3b82f6', fillOpacity: 0.2 },
      });
      geo.addTo(target);
      out.push(geo);
      continue;
    }
    const url = rec.type === 'wms' ? String(rec.params?.url ?? '')
      : typeof rec.url === 'string' ? rec.url : '';
    if (!url || url.includes('{z}') === false && rec.type !== 'wms') continue;
    let layer: L.Layer | undefined;
    if (rec.type === 'wms') {
      layer = L.tileLayer.wms(url, {
        layers: String(rec.params?.layers ?? ''), format: 'image/png', transparent: true,
        opacity: rec.opacity,
      });
    } else {
      layer = L.tileLayer(url, { opacity: rec.opacity, maxZoom: rec.maxZoom ?? 19 });
    }
    layer.addTo(target);
    out.push(layer);
  }
  return out;
}

/** 双向或多地图视图同步 */
export function syncLeafletMaps(
  maps: readonly L.Map[],
  opts: SyncMapsOptions = {},
): SyncMapsHandle {
  const syncCenter = opts.center !== false;
  const syncZoom = opts.zoom !== false;
  const bidirectional = opts.bidirectional !== false;
  const unbinds: Array<() => void> = [];
  const guard = new WeakSet<L.Map>();

  for (let i = 1; i < maps.length; i++) {
    const a = maps[0];
    const b = maps[i];
    const bind = (src: L.Map, dst: L.Map): void => {
      const onMove = (): void => {
        if (guard.has(src)) return;
        guard.add(dst);
        try {
          if (syncCenter) dst.panTo(src.getCenter(), { animate: false });
          if (syncZoom && Math.abs(dst.getZoom() - src.getZoom()) > 0.001) {
            dst.setZoom(src.getZoom(), { animate: false });
          }
        } finally {
          guard.delete(dst);
        }
      };
      src.on('move', onMove);
      unbinds.push(() => src.off('move', onMove));
    };
    bind(a, b);
    if (bidirectional) bind(b, a);
  }
  const id = `sync-${++compSeq}`;
  return {
    id,
    stop: () => { while (unbinds.length) unbinds.pop()?.(); },
    remove: () => { while (unbinds.length) unbinds.pop()?.(); },
  };
}

/** 鹰眼：独立轻量 L.Map + 主图视野矩形 */
export function createLeafletOverviewMap(
  host: LeafletCompositionHost,
  opts: { enabled?: boolean; collapsed?: boolean; collapsible?: boolean; size?: [number, number] } = {},
): HTMLElement | null {
  host.mapHost.querySelectorAll('.wgs-overview').forEach((el) => el.remove());
  if (opts.enabled === false) return null;
  const container = document.createElement('div');
  container.className = 'wgs-overview';
  container.style.cssText = 'position:absolute;right:12px;bottom:12px;z-index:960;background:#fff;border:1px solid #cbd5e1;border-radius:6px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,.18);';
  if (opts.size) {
    container.style.width = `${opts.size[0]}px`;
    container.style.height = `${opts.size[1]}px`;
  } else {
    container.style.width = '180px';
    container.style.height = '130px';
  }
  host.mapHost.appendChild(container);
  const center = host.map.getCenter();
  const zoom = Math.max(0, host.map.getZoom() - 3);
  const mini = staticMap(container, center, zoom);
  let base: L.Layer[] = [];
  const refreshBase = (): void => {
    for (const l of base) mini.removeLayer(l);
    base = cloneBaseLayers(host, mini);
  };
  refreshBase();
  host.map.on('layer:change', refreshBase);
  const rect = L.rectangle(toLatLngBounds(fromLatLngBounds(host.map.getBounds())), {
    color: '#2563eb', weight: 1.5, fillColor: '#3b82f6', fillOpacity: 0.12,
  }).addTo(mini);
  const onMainMove = (): void => {
    const b = host.map.getBounds();
    rect.setBounds(toLatLngBounds(fromLatLngBounds(b)));
    mini.panTo(host.map.getCenter(), { animate: false });
  };
  host.map.on('move', onMainMove);
  const onMiniClick = (ev: L.LeafletMouseEvent): void => {
    host.map.panTo(ev.latlng, { animate: true });
  };
  mini.on('click', onMiniClick);
  if (opts.collapsible) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = '鹰眼';
    toggle.style.cssText = 'position:absolute;top:4px;right:4px;z-index:10;font-size:11px;padding:2px 6px;';
    const body = document.createElement('div');
    body.style.cssText = 'width:100%;height:100%;';
    while (container.firstChild) body.appendChild(container.firstChild);
    container.appendChild(body);
    container.appendChild(toggle);
    mini.invalidateSize();
    toggle.onclick = () => { body.style.display = body.style.display === 'none' ? '' : 'none'; mini.invalidateSize(); };
    if (opts.collapsed) { body.style.display = 'none'; toggle.click(); }
  }
  (container as unknown as { destroy?: () => void }).destroy = () => {
    host.map.off('move', onMainMove);
    host.map.off('layer:change', refreshBase);
    mini.off('click', onMiniClick);
    mini.remove();
    container.remove();
  };
  return container;
}

/** 画中画：按 zoomDelta 跟随（或固定范围总览） */
export function createLeafletInsetMap(
  host: LeafletCompositionHost,
  bounds: Bounds,
  opts: InsetMapOptions = {},
): InsetMapHandle {
  const id = opts.id ?? `inset-${++compSeq}`;
  const container = document.createElement('div');
  container.className = 'wgs-inset-map';
  const pos = opts.position ?? 'bottom-left';
  const [w, h] = opts.size ?? [200, 140];
  container.style.cssText = `position:absolute;${pos.includes('bottom') ? 'bottom' : 'top'}:12px;${pos.includes('right') ? 'right' : 'left'}:12px;width:${w}px;height:${h}px;z-index:960;background:#fff;border:1px solid #cbd5e1;border-radius:6px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,.18);`;
  if (opts.title) {
    const title = document.createElement('div');
    title.textContent = opts.title;
    title.style.cssText = 'position:absolute;top:0;left:0;right:0;z-index:5;padding:3px 8px;background:#0f172acc;color:#fff;font-size:11px;';
    container.appendChild(title);
  }
  const mapDiv = document.createElement('div');
  mapDiv.style.cssText = `width:100%;height:${opts.title ? h - 22 : h}px;`;
  container.appendChild(mapDiv);
  host.mapHost.appendChild(container);
  const delta = opts.zoomDelta ?? Math.max(1, host.map.getZoom() - Math.round(Math.log2(360 / Math.max(0.01, bounds[2] - bounds[0]))));
  const center = L.latLngBounds([[bounds[1], bounds[0]], [bounds[3], bounds[2]]]).getCenter();
  const mini = staticMap(mapDiv, center, Math.max(0, host.map.getZoom() - delta));
  cloneBaseLayers(host, mini, opts.layerIds);
  let syncEnabled = opts.sync !== false;
  const onMove = (): void => {
    if (!syncEnabled) return;
    mini.setView(host.map.getCenter(), Math.max(0, host.map.getZoom() - delta), { animate: false });
  };
  host.map.on('move', onMove);
  host.map.on('zoomend', onMove);
  return {
    id, element: container, map: mini,
    get syncEnabled() { return syncEnabled; },
    setBounds: (b) => mini.fitBounds(toLatLngBounds(b), { animate: false }),
    setSync: (enabled) => { syncEnabled = enabled; if (enabled) onMove(); },
    remove: () => {
      host.map.off('move', onMove);
      host.map.off('zoomend', onMove);
      mini.remove();
      container.remove();
    },
  };
}

/** 放大镜：按 factor 提升缩放级数，跟随光标与主图 */
export function createLeafletMagnifier(
  host: LeafletCompositionHost,
  lng: number,
  lat: number,
  factor: number,
  opts: MagnifierOptions = {},
): MagnifierHandle {
  const id = opts.id ?? `magnifier-${++compSeq}`;
  const size = Math.max(80, opts.size ?? 180);
  const container = document.createElement('div');
  container.className = 'wgs-magnifier';
  container.style.cssText = `position:absolute;width:${size}px;height:${size}px;border:2px solid #2563eb;border-radius:50%;z-index:965;overflow:hidden;pointer-events:none;box-shadow:0 6px 20px rgba(15,23,42,.3);`;
  host.mapHost.appendChild(container);
  let currentFactor = Math.max(1, factor);
  const zoomDelta = Math.ceil(Math.log2(currentFactor));
  const mini = staticMap(container, [lat, lng], Math.min(21, host.map.getZoom() + zoomDelta));
  cloneBaseLayers(host, mini, opts.layerIds);
  const listeners = new Map<string, Set<EventHandler>>();
  const place = (ll: L.LatLngExpression): void => {
    const p = host.map.latLngToContainerPoint(ll);
    container.style.left = `${p.x - size / 2}px`;
    container.style.top = `${p.y - size / 2}px`;
    mini.setView(ll, Math.min(21, host.map.getZoom() + Math.ceil(Math.log2(currentFactor))), { animate: false });
    const resolved = L.latLng(ll);
    listeners.get('change')?.forEach((cb) => cb({ lngLat: [resolved.lng, resolved.lat] as LngLat }));
  };
  const onMove = (): void => {
    if (opts.followView !== false) {
      const c = host.map.getCenter();
      mini.setView(c, Math.min(21, host.map.getZoom() + zoomDelta), { animate: false });
    }
  };
  host.map.on('move', onMove);
  const onMouse = (ev: L.LeafletMouseEvent): void => { if (opts.followCursor !== false) place(ev.latlng); };
  host.map.on('mousemove', onMouse);
  place(toLatLng([lng, lat]));
  return {
    id, element: container, map: mini,
    setPosition: (x, y) => place(toLatLng([x, y])),
    setFactor: (f) => {
      currentFactor = Math.max(1, f);
      place(mini.getCenter());
    },
    on: (event, cb) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
    },
    off: (event, cb) => { listeners.get(event)?.delete(cb); },
    remove: () => {
      host.map.off('move', onMove);
      host.map.off('mousemove', onMouse);
      mini.remove();
      container.remove();
    },
  };
}

/** 多窗格布局：每个窗格一个独立 L.Map，可选与主图联动 */
export function createLeafletMultiPaneLayout(
  host: LeafletCompositionHost,
  config: MultiPaneConfig,
): MultiPaneHandle {
  const container = config.container ?? document.createElement('div');
  container.className = 'wgs-multipane';
  const vertical = config.orientation === 'vertical';
  // 多窗格覆盖主图内容（Leaflet map-pane z-index 为 400），但低于工具条与状态栏（z-index ≥ 1000）
  const positionCss = config.container ? '' : 'position:absolute;inset:0;z-index:940;';
  container.style.cssText = `${positionCss}display:flex;flex-direction:${vertical ? 'column' : 'row'};width:100%;height:100%;gap:2px;background:#cbd5e1;`;
  if (!config.container) host.mapHost.appendChild(container);
  const panes: Array<{ id: string; map: L.Map; element: HTMLElement }> = [];
  for (const p of config.panes) {
    const el = document.createElement('div');
    el.className = 'wgs-multipane-pane';
    el.style.cssText = 'flex:1;position:relative;min-width:0;min-height:0;';
    if (p.title) {
      const title = document.createElement('div');
      title.textContent = p.title;
      title.style.cssText = 'position:absolute;top:4px;left:6px;z-index:500;padding:2px 6px;background:#0f172acc;color:#fff;font-size:11px;border-radius:3px;';
      el.appendChild(title);
    }
    const mapDiv = document.createElement('div');
    mapDiv.style.cssText = 'width:100%;height:100%;';
    el.appendChild(mapDiv);
    container.appendChild(el);
    const hostCenter = host.map.getCenter();
    const c = p.center ?? ([hostCenter.lng, hostCenter.lat] as LngLat);
    const z = p.zoom ?? host.map.getZoom();
    const m = staticMap(mapDiv, toLatLng(c), z);
    if (p.bounds) m.fitBounds(toLatLngBounds(p.bounds), { animate: false });
    cloneBaseLayers(host, m, p.layers);
    panes.push({ id: p.id, map: m, element: el });
  }
  let syncHandle = config.sync === false ? null
    : syncLeafletMaps([host.map, ...panes.map((p) => p.map)], config.syncOptions);
  let syncEnabled = syncHandle !== null;
  return {
    id: `multipane-${++compSeq}`,
    element: container,
    panes,
    get syncEnabled() { return syncEnabled; },
    setLayout: (orientation) => {
      container.style.flexDirection = orientation === 'vertical' ? 'column' : 'row';
      for (const p of panes) p.map.invalidateSize();
    },
    setSync: (enabled) => {
      if (enabled && !syncHandle) {
        syncHandle = syncLeafletMaps([host.map, ...panes.map((p) => p.map)], config.syncOptions);
        syncEnabled = true;
      } else if (!enabled && syncHandle) {
        syncHandle.stop();
        syncHandle = null;
        syncEnabled = false;
      }
    },
    remove: () => {
      syncHandle?.stop();
      for (const p of panes) p.map.remove();
      container.remove();
    },
  };
}

/** 差异高亮：A 减 B 的几何差集以独立图层高亮显示 */
export function createLeafletDifferenceHighlight(
  host: LeafletCompositionHost,
  geoA: GeoJsonInput,
  geoB: GeoJsonInput,
  opts: DifferenceHighlightOptions = {},
): DifferenceHighlightHandle {
  const result = analyzeGeometryOp('difference', normalizeGeometryInput(geoA), normalizeGeometryInput(geoB));
  const id = opts.id ?? `diff-${++compSeq}`;
  const layerId = `diff-layer-${++compSeq}`;
  host.addLayer({
    id: layerId, name: '差异高亮', type: 'geojson', data: result as unknown as GeoJsonFeatureCollection,
    style: opts.style ?? { fill: { color: '#ef4444', opacity: 0.35 }, stroke: { color: '#dc2626', width: 2 } },
    ...(opts.zIndex !== undefined ? { zIndex: opts.zIndex } : {}),
  });
  return {
    id, layerId, result,
    remove: () => { host.removeLayer(layerId); },
  };
}

/** 响应式布局：监听容器尺寸变化并重算地图视口 */
export function createLeafletResponsiveLayout(host: LeafletCompositionHost): ResponsiveLayoutHandle {
  const target = host.mapHost;
  let observer: ResizeObserver | null = null;
  const onResize = (): void => { host.map.invalidateSize(); };
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(onResize);
    observer.observe(target);
  } else if (typeof window !== 'undefined') {
    window.addEventListener('resize', onResize);
  }
  return {
    stop: () => {
      observer?.disconnect();
      observer = null;
      if (typeof window !== 'undefined') window.removeEventListener('resize', onResize);
    },
    remove: () => {
      observer?.disconnect();
      observer = null;
      if (typeof window !== 'undefined') window.removeEventListener('resize', onResize);
    },
  };
}
