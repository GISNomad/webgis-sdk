/** 地图级编排：多窗格 / 多图联动 / 差异高亮 / 画中画 / 放大镜 / 响应式自适应 */

import OlMap from 'ol/Map';
import OlView from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import HeatmapLayer from 'ol/layer/Heatmap';
import LayerGroup from 'ol/layer/Group';
import Graticule from 'ol/layer/Graticule';
import Stroke from 'ol/style/Stroke';
import Fill from 'ol/style/Fill';
import Style from 'ol/style/Style';
import Polygon from 'ol/geom/Polygon';
import { defaults as defaultInteractions } from 'ol/interaction/defaults';
import Feature from 'ol/Feature';
import VectorSource from 'ol/source/Vector';
import { fromLonLat, transformExtent } from 'ol/proj';
import type BaseLayer from 'ol/layer/Base';

import type { Bounds, EventHandler, GeoJsonFeature } from '../../types';
import type { GeoJsonInput } from '../../types/analysis';
import type {
  DifferenceHighlightHandle,
  DifferenceHighlightOptions,
  InsetMapHandle,
  InsetMapOptions,
  MagnifierHandle,
  MagnifierOptions,
  MultiPaneConfig,
  MultiPaneHandle,
  ResponsiveLayoutHandle,
  SyncMapsHandle,
  SyncMapsOptions,
} from '../../types/composition';
import { analyzeGeometryOp } from '../../shared/geometry-analysis';
import type { OlEngine } from './ol-engine';
import { geoJsonToOlGeometry, parseGeometryInput } from './ol-analysis';

let compSeq = 0;

/** 复制图层壳并共享 source，避免多视图重复请求瓦片/数据 */
function cloneLayer(layer: BaseLayer): BaseLayer | null {
  const common = {
    opacity: layer.getOpacity(),
    visible: layer.getVisible(),
    zIndex: layer.getZIndex(),
    minZoom: layer.getMinZoom(),
    maxZoom: layer.getMaxZoom(),
    extent: layer.getExtent(),
  };
  if (layer instanceof LayerGroup) {
    const children = layer.getLayers().getArray().map(cloneLayer).filter((x): x is BaseLayer => x !== null);
    return new LayerGroup({ ...common, layers: children });
  }
  if (layer instanceof TileLayer) {
    return new TileLayer({ ...common, source: layer.getSource() });
  }
  if (layer instanceof HeatmapLayer) {
    return new HeatmapLayer({ ...common, source: layer.getSource() });
  }
  if (layer instanceof VectorLayer) {
    return new VectorLayer({ ...common, source: layer.getSource(), style: layer.getStyle() });
  }
  if (layer instanceof Graticule) {
    return new Graticule({
      ...common,
      strokeStyle: new Stroke({ color: 'rgba(100, 116, 139, 0.28)', width: 1 }),
      showLabels: true,
      targetSize: 130,
    });
  }
  return null;
}

/** 克隆主图图层到辅助视图；底图（含离线经纬网）始终保留，避免辅助视图空白 */
function collectClones(engine: OlEngine, layerIds?: readonly string[]): BaseLayer[] {
  const out: BaseLayer[] = [];
  const allowed = layerIds ? new Set(layerIds) : null;
  const records = (engine as unknown as {
    records: Map<string, { layer: BaseLayer; child?: BaseLayer; def?: Record<string, unknown> }>;
  }).records;
  const byInstance = new Map<BaseLayer, { id: string; def?: Record<string, unknown> }>();
  for (const [id, rec] of records) {
    byInstance.set(rec.layer, { id, def: rec.def });
    if (rec.child) byInstance.set(rec.child, { id, def: rec.def });
  }
  for (const top of engine.map.getLayers().getArray()) {
    const meta = byInstance.get(top);
    const isBasemap = Boolean(meta?.def?.basemap) || top instanceof Graticule || (top.getZIndex() ?? 0) < 0;
    if (allowed && !allowed.has(meta?.id ?? '') && !isBasemap) continue;
    const cloned = cloneLayer(top);
    if (cloned) out.push(cloned);
  }
  return out;
}

function extractMap(target: unknown): OlMap | null {
  if (target instanceof OlMap) return target;
  if (target && typeof target === 'object' && 'map' in target && (target as { map: unknown }).map instanceof OlMap) {
    return (target as { map: OlMap }).map;
  }
  return null;
}

function createAuxMap(engine: OlEngine, element: HTMLElement, layerIds?: readonly string[]): OlMap {
  const state = engine.getViewState();
  const map = new OlMap({
    target: element,
    view: new OlView({
      center: fromLonLat(state.center),
      zoom: state.zoom,
      minZoom: engine.view.getMinZoom(),
      maxZoom: engine.view.getMaxZoom(),
    }),
    controls: [],
    interactions: defaultInteractions(),
    layers: collectClones(engine, layerIds),
  });
  return map;
}

/** 多图视图联动：逐帧监听视图属性变化，避免 moveend 造成的跟随滞后 */
export function syncMaps(maps: unknown[], opts: SyncMapsOptions = {}): SyncMapsHandle {
  const targets = maps.map(extractMap).filter((m): m is OlMap => m !== null);
  const syncCenter = opts.center !== false;
  const syncZoom = opts.zoom !== false;
  const syncRotation = opts.rotation !== false;
  const bidirectional = opts.bidirectional !== false;
  let guard = false;
  const viewHandlers: Array<{ view: OlView; event: 'change:center' | 'change:resolution' | 'change:rotation'; cb: () => void }> = [];
  const mapHandlers: Array<{ map: OlMap; cb: () => void }> = [];
  const id = `sync-${++compSeq}`;

  const apply = (source: OlMap) => {
    if (guard) return;
    if (!bidirectional && source !== targets[0]) return;
    const sv = source.getView();
    const sc = syncCenter ? sv.getCenter() : null;
    const sr = syncZoom ? sv.getResolution() : undefined;
    const st = syncRotation ? sv.getRotation() : undefined;
    guard = true;
    try {
      for (const other of targets) {
        if (other === source) continue;
        const ov = other.getView();
        if (sc) {
          const oc = ov.getCenter();
          if (!oc || Math.abs(oc[0] - sc[0]) > 0.01 || Math.abs(oc[1] - sc[1]) > 0.01) ov.setCenter([...sc]);
        }
        if (sr !== undefined && Math.abs((ov.getResolution() ?? -1) - sr) > 0.001) ov.setResolution(sr);
        if (st !== undefined && Math.abs((ov.getRotation() ?? 0) - st) > 0.0001) ov.setRotation(st);
      }
    } finally {
      guard = false;
    }
  };

  for (const source of targets) {
    const view = source.getView();
    const cb = () => apply(source);
    for (const event of ['change:center', 'change:resolution', 'change:rotation'] as const) {
      view.on(event, cb);
      viewHandlers.push({ view, event, cb });
    }
    source.on('moveend', cb);
    mapHandlers.push({ map: source, cb });
  }
  const stop = () => {
    for (const { view, event, cb } of viewHandlers) view.un(event, cb);
    for (const { map, cb } of mapHandlers) map.un('moveend', cb);
    viewHandlers.length = 0;
    mapHandlers.length = 0;
  };
  return { id, stop, remove: stop };
}

/** 分屏 / 多窗格布局 */
export function multiPaneLayout(engine: OlEngine, config: MultiPaneConfig): MultiPaneHandle {
  if (!config.panes?.length) throw new Error('multiPaneLayout 需要至少一个 pane');
  const id = `panes-${++compSeq}`;
  const host = document.createElement('div');
  host.className = 'wgs-multipane';
  host.dataset.paneLayoutId = id;
  const setOrientation = (o: 'horizontal' | 'vertical') => {
    host.style.flexDirection = o === 'vertical' ? 'column' : 'row';
  };
  setOrientation(config.orientation ?? 'horizontal');
  (config.container ?? engine.map.getViewport())?.appendChild(host);

  const panes: Array<{ id: string; map: OlMap; element: HTMLElement }> = [];
  for (const pane of config.panes) {
    const box = document.createElement('div');
    box.className = 'wgs-pane';
    box.dataset.paneId = pane.id;
    if (pane.title) {
      const header = document.createElement('div');
      header.className = 'wgs-pane-title';
      header.textContent = pane.title;
      box.appendChild(header);
    }
    const mapEl = document.createElement('div');
    mapEl.className = 'wgs-pane-map';
    box.appendChild(mapEl);
    host.appendChild(box);
    const map = createAuxMap(engine, mapEl, pane.layers);
    if (pane.bounds) {
      map.getView().fit(transformExtent(pane.bounds, 'EPSG:4326', 'EPSG:3857'), { size: map.getSize() });
    } else {
      if (pane.center) map.getView().setCenter(fromLonLat(pane.center));
      if (pane.zoom !== undefined) map.getView().setZoom(pane.zoom);
    }
    panes.push({ id: pane.id, map, element: box });
  }
  // 先完成各窗格初始视图渲染，避免初始 moveend 在绑定联动时把不同缩放级别覆盖成同一视图
  for (const p of panes) p.map.renderSync();

  const allMaps = [engine.map, ...panes.map((p) => p.map)];
  let syncEnabled = config.sync !== false;
  let syncHandle: SyncMapsHandle | null = syncEnabled ? syncMaps(allMaps, config.syncOptions) : null;
  return {
    id,
    element: host,
    panes,
    get syncEnabled() { return syncEnabled; },
    setLayout: setOrientation,
    setSync: (enabled: boolean) => {
      if (enabled === syncEnabled) return;
      syncHandle?.stop();
      syncHandle = null;
      syncEnabled = enabled;
      if (enabled) syncHandle = syncMaps(allMaps, config.syncOptions);
    },
    remove: () => {
      syncHandle?.stop();
      syncHandle = null;
      syncEnabled = false;
      panes.forEach((p) => p.map.setTarget(undefined));
      host.remove();
    },
  };
}

/** 差异高亮（图层 A 与图层 B） */
export function differenceHighlight(
  engine: OlEngine,
  geoA: unknown,
  geoB: unknown,
  opts: DifferenceHighlightOptions = {},
): DifferenceHighlightHandle {
  const a = parseGeometryInput(geoA as GeoJsonInput);
  const b = parseGeometryInput(geoB as GeoJsonInput);
  const result = analyzeGeometryOp('difference', a, b, { analysis: 'differenceHighlight' });
  const layerId = opts.id ?? `diff-${++compSeq}`;
  const features = (result.features ?? []).map((f: GeoJsonFeature) => {
    const olF = new Feature(f.geometry ? { geometry: geoJsonToOlGeometry(f.geometry) } : {});
    olF.setProperties(f.properties ?? {});
    return olF;
  });
  const source = new VectorSource({ features });
  const layer = new VectorLayer({
    source,
    style: engine.styleForSpec(opts.style ?? {
      type: 'fill',
      fillColor: 'rgba(220, 38, 38, 0.45)',
      fillOutlineColor: '#dc2626',
    }),
  });
  layer.setZIndex(opts.zIndex ?? 960);
  engine.registerRawLayer(layerId, layer);
  engine.map.render();
  return {
    id: layerId,
    layerId,
    result,
    remove: () => {
      engine.map.removeLayer(layer);
      engine.removeLayer(layerId);
      engine.map.render();
    },
  };
}

/** 监听主图视图的实时变化（拖动/缩放动画逐帧触发） */
function watchMainView(engine: OlEngine, cb: () => void): () => void {
  const events = ['change:center', 'change:resolution', 'change:rotation'] as const;
  for (const ev of events) engine.view.on(ev, cb);
  engine.map.on('moveend', cb);
  return () => {
    for (const ev of events) engine.view.un(ev, cb);
    engine.map.un('moveend', cb);
  };
}

/** 画中画：默认跟随主图视野并标出主图当前范围 */
export function insetMap(
  engine: OlEngine,
  bounds: Bounds,
  opts: InsetMapOptions = {},
): InsetMapHandle {
  const id = opts.id ?? `inset-${++compSeq}`;
  const host = document.createElement('div');
  host.className = `wgs-inset wgs-inset-${opts.position ?? 'bottom-right'}`;
  host.dataset.insetId = id;
  const size = opts.size ?? [200, 140];
  host.style.width = `${size[0]}px`;
  host.style.height = `${size[1]}px`;
  if (opts.title) {
    const title = document.createElement('div');
    title.className = 'wgs-inset-title';
    title.textContent = opts.title;
    host.appendChild(title);
  }
  const target = document.createElement('div');
  target.className = 'wgs-inset-map';
  host.appendChild(target);
  (engine.map.getViewport())?.appendChild(host);
  const map = createAuxMap(engine, target, opts.layerIds);

  // 主图视野范围指示框
  const indicatorFeature = new Feature(new Polygon([[[0, 0]]]));
  const indicator = new VectorLayer({
    source: new VectorSource({ features: [indicatorFeature] }),
    style: new Style({
      stroke: new Stroke({ color: '#dc2626', width: 2 }),
      fill: new Fill({ color: 'rgba(220, 38, 38, 0.08)' }),
    }),
    zIndex: 2000,
  });
  map.addLayer(indicator);

  let zoomRatio = 2;
  let syncEnabled = opts.sync !== false;
  let guard = false;

  const fit = (b: Bounds) => {
    map.getView().fit(transformExtent(b, 'EPSG:4326', 'EPSG:3857'), {
      size: map.getSize() ?? size, padding: [8, 8, 8, 8],
    });
    const mainRes = engine.view.getResolution() ?? 1;
    const insetRes = map.getView().getResolution() ?? mainRes * 2;
    zoomRatio = opts.zoomDelta !== undefined
      ? Math.pow(2, Math.max(0, opts.zoomDelta))
      : Math.min(64, Math.max(1.8, insetRes / mainRes));
    update();
  };

  const update = () => {
    if (guard) return;
    const mainView = engine.view;
    const mainCenter = mainView.getCenter();
    const mainRes = mainView.getResolution();
    const mainSize = engine.map.getSize() ?? [800, 600];
    if (!mainCenter || !mainRes) return;
    const [minX, minY, maxX, maxY] = mainView.calculateExtent(mainSize);
    indicatorFeature.setGeometry(new Polygon([[
      [minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY],
    ]]));
    if (!syncEnabled) return;
    guard = true;
    try {
      map.getView().setCenter([...mainCenter]);
      map.getView().setResolution(mainRes * zoomRatio);
    } finally {
      guard = false;
    }
  };

  fit(bounds);
  const stopWatch = watchMainView(engine, update);
  return {
    id,
    element: host,
    map,
    get syncEnabled() { return syncEnabled; },
    setBounds: fit,
    setSync: (enabled: boolean) => {
      syncEnabled = enabled;
      update();
    },
    remove: () => {
      stopWatch();
      map.setTarget(undefined);
      host.remove();
    },
  };
}

/** 放大镜：默认随主图平移与缩放实时跟随 */
export function magnifier(
  engine: OlEngine,
  lng: number,
  lat: number,
  factor: number,
  opts: MagnifierOptions = {},
): MagnifierHandle {
  const id = opts.id ?? `magnifier-${++compSeq}`;
  const size = opts.size ?? 160;
  const listeners = new Map<string, Set<EventHandler>>();
  const emit = (event: string, payload: unknown) => listeners.get(event)?.forEach((cb) => cb(payload));

  const host = document.createElement('div');
  host.className = 'wgs-magnifier';
  host.dataset.magnifierId = id;
  host.style.width = `${size}px`;
  host.style.height = `${size}px`;
  const target = document.createElement('div');
  target.className = 'wgs-magnifier-map';
  host.appendChild(target);
  (engine.map.getViewport())?.appendChild(host);

  const map = createAuxMap(engine, target, opts.layerIds);
  let currentFactor = Math.max(1, Number(factor) || 2);
  let focusLng = lng;
  let focusLat = lat;
  const mainCenter0 = engine.getViewState().center;
  let offsetLng = lng - mainCenter0[0];
  let offsetLat = lat - mainCenter0[1];

  const syncView = () => {
    const state = engine.getViewState();
    if (opts.followCursor) {
      focusLng = lng; focusLat = lat;
    } else {
      focusLng = state.center[0] + offsetLng;
      focusLat = state.center[1] + offsetLat;
    }
    const view = map.getView();
    view.setCenter(fromLonLat([focusLng, focusLat]));
    const mainRes = engine.view.getResolution();
    if (mainRes) {
      view.setResolution(Math.max(0.1, mainRes / currentFactor));
    } else {
      view.setZoom(Math.min(engine.view.getMaxZoom() ?? 22, state.zoom + Math.log2(currentFactor)));
    }
    emit('change', { lng: focusLng, lat: focusLat, factor: currentFactor });
  };
  syncView();

  const stopWatch = opts.followView === false ? null : watchMainView(engine, syncView);
  let cleanupFollow: (() => void) | null = null;
  if (opts.followCursor) {
    const handler = (ev: unknown) => {
      const hover = ev as { lngLat?: [number, number] };
      if (!hover.lngLat) return;
      mag.setPosition(hover.lngLat[0], hover.lngLat[1]);
    };
    engine.on('hover', handler);
    cleanupFollow = () => engine.off('hover', handler);
  }

  const mag: MagnifierHandle = {
    id,
    element: host,
    map,
    setPosition(nextLng, nextLat) {
      lng = nextLng; lat = nextLat;
      const state = engine.getViewState();
      offsetLng = nextLng - state.center[0];
      offsetLat = nextLat - state.center[1];
      syncView();
    },
    setFactor(next) {
      currentFactor = Math.max(1, Number(next) || 2);
      syncView();
    },
    remove: () => {
      stopWatch?.();
      cleanupFollow?.();
      map.setTarget(undefined);
      host.remove();
      listeners.clear();
    },
    on(event, cb) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
    },
    off(event, cb) { listeners.get(event)?.delete(cb); },
  };
  return mag;
}

/** 响应式自适应 */
export function responsiveLayout(engine: OlEngine): ResponsiveLayoutHandle {
  const target = engine.map.getTargetElement();
  const update = () => {
    if (!engine.map.getTargetElement()) return;
    engine.map.updateSize();
  };
  let observer: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined' && target) {
    observer = new ResizeObserver(update);
    observer.observe(target);
  } else if (typeof window !== 'undefined') {
    window.addEventListener('resize', update);
  }
  const stop = () => {
    observer?.disconnect();
    observer = null;
    if (typeof window !== 'undefined') window.removeEventListener('resize', update);
  };
  return { stop, remove: stop };
}
