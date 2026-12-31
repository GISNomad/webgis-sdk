/**
 * MapLibre 交互控制器：原生要素拾取 + 相机投影驱动的实时绘制/量测/弹窗/悬停/右键菜单/选择/高亮。
 * 借助 map.project / map.unproject 与 queryRenderedFeatures，交互精度不受瓦片缩放与旋转俯仰影响。
 */

import * as maplibregl from 'maplibre-gl';
import type {
  Bounds, ContextMenuHandle, ContextMenuItem, ContextMenuOptions, DrawHandle, DrawOptions,
  GeoJsonFeature, GeoJsonFeatureCollection, GeoJsonGeometry, HighlightHandle, HighlightOptions,
  LngLat, PickedFeature, PickOptions, PopupHandle, PopupOptions, SelectModeHandle,
  SelectModeOptions, SelectModeType, TooltipHandle, TooltipOptions,
} from '../../types';
import { normalizeGeometryInput, stringifyWkt } from '../../shared/wkt-parser';
import { styleResolver } from '../../shared/style-resolver';
import { buildCircleGeometry, featureIntersects } from '../../shared/geometry-analysis';
import { ensureMapLibreProtocols } from './maplibre-services';
import { EventBus, isBounds, isLngLat, nextId, whenStyleReady } from './maplibre-utils';
import type { MapLibreLayerManager, MapLibreLayerRecord } from './maplibre-layers';

type MLMap = maplibregl.Map;

export interface MapLibreInteractionHost {
  map: MLMap;
  mapHost: HTMLElement;
  bus: EventBus;
  layers: MapLibreLayerManager;
  getLayerRecords(): MapLibreLayerRecord[];
  addVectorFeatures(layerId: string, features: GeoJsonFeature[], opts?: Record<string, unknown>): MapLibreLayerRecord | undefined;
  setVectorLayer(layerId: string, features: GeoJsonFeature[], opts?: Record<string, unknown>): MapLibreLayerRecord | undefined;
}

const escapeHtml = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

const haversine = (a: LngLat, b: LngLat): number => {
  const R = 6371008.8;
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
};

const polygonArea = (ring: LngLat[]): number => {
  if (ring.length < 3) return 0;
  const rad = Math.PI / 180;
  const R = 6371008.8;
  let total = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    total += (ring[i + 1][0] - ring[i][0]) * rad *
      (2 + Math.sin(ring[i][1] * rad) + Math.sin(ring[i + 1][1] * rad));
  }
  return Math.abs(total * R * R / 2);
};

/** 量测文本：距离 / 面积 / 三点夹角，预览与双击结束回调共用 */
const formatMeasureText = (type: 'distance' | 'area' | 'angle', pts: LngLat[]): string => {
  if (type === 'distance') {
    let m = 0;
    for (let i = 1; i < pts.length; i++) m += haversine(pts[i - 1], pts[i]);
    return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m.toFixed(1)} m`;
  }
  if (type === 'area') {
    const area = polygonArea(pts);
    return area >= 1e6 ? `${(area / 1e6).toFixed(2)} km²` : `${area.toFixed(0)} m²`;
  }
  if (pts.length < 3) return '';
  const a = pts[pts.length - 3], b = pts[pts.length - 2], c = pts[pts.length - 1];
  const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
  const dot = v1[0] * v2[0] + v1[1] * v2[1];
  const mag = Math.hypot(...v1) * Math.hypot(...v2);
  return `${(Math.acos(Math.max(-1, Math.min(1, dot / (mag || 1)))) * 180 / Math.PI).toFixed(1)}°`;
};

export class MapLibreInteractionController {
  private readonly overlay: HTMLDivElement;
  private readonly svg: SVGSVGElement;
  private readonly cleanups: Array<() => void> = [];
  private measureState: { type: 'distance' | 'area' | 'angle'; points: LngLat[]; cursor?: LngLat; stop(): void } | null = null;
  private drawState: { type: string; points: LngLat[]; cursor?: LngLat; opts: DrawOptions; finish(): void; cancel(): void } | null = null;
  private activeTooltip: TooltipHandle | null = null;
  private activePopup: maplibregl.Popup | null = null;
  private activeHighlights: Array<{ clear(): void }> = [];
  /** 双击结束后持久保留的量测图层与数值标签 */
  private readonly measureLayerIds: string[] = [];
  private readonly measureLabels: Array<{ el: HTMLDivElement; lngLat: LngLat }> = [];

  constructor(private readonly host: MapLibreInteractionHost) {
    ensureMapLibreProtocols();
    this.overlay = document.createElement('div');
    this.overlay.className = 'wgs-ml-interaction-overlay';
    this.overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:25;overflow:hidden;';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('width', '100%');
    this.svg.setAttribute('height', '100%');
    this.svg.style.cssText = 'display:block;width:100%;height:100%;';
    this.overlay.appendChild(this.svg);
    host.mapHost.appendChild(this.overlay);
    this.bindRender();
  }

  private bindRender(): void {
    const render = (): void => {
      this.drawOverlay();
      this.syncMeasureLabels();
    };
    this.host.map.on('render', render);
    this.host.map.on('move', render);
    this.host.map.on('rotate', render);
    this.host.map.on('pitch', render);
    this.host.map.on('resize', render);
    this.cleanups.push(() => {
      this.host.map.off('render', render);
      this.host.map.off('move', render);
      this.host.map.off('rotate', render);
      this.host.map.off('pitch', render);
      this.host.map.off('resize', render);
    });
  }

  private project(ll: LngLat): [number, number] {
    const p = this.host.map.project(ll as never);
    return [p.x, p.y];
  }
  private unproject(x: number, y: number): LngLat {
    const ll = this.host.map.unproject([x, y] as never);
    return [ll.lng, ll.lat];
  }
  private eventLngLat(e: maplibregl.MapMouseEvent): LngLat { return [e.lngLat.lng, e.lngLat.lat]; }
  /** 相邻两次点击在屏幕像素上过近（双击的第二击）时视为同一点 */
  private samePixel(a: LngLat, b: LngLat): boolean {
    const pa = this.project(a), pb = this.project(b);
    return Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) < 3;
  }

  private drawOverlay(): void {
    const svg = this.svg;
    svg.innerHTML = '';
    const state = this.measureState ?? this.drawState;
    if (!state || !state.points.length) return;
    const pts = [...state.points, ...(state.cursor ? [state.cursor] : [])];
    const px = pts.map((p) => this.project(p));
    const NS = 'http://www.w3.org/2000/svg';
    const el = (tag: string, attrs: Record<string, string | number>): Element => {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      svg.appendChild(n);
      return n;
    };
    if (px.length >= 2) {
      el('polyline', {
        points: px.map((p) => p.join(',')).join(' '),
        fill: 'none', stroke: '#0ea5e9', 'stroke-width': 2.5,
        'stroke-dasharray': this.measureState ? '6 4' : 'none',
      });
    }
    if (this.measureState?.type === 'area' && px.length >= 3) {
      el('polygon', { points: px.map((p) => p.join(',')).join(' '), fill: 'rgba(14,165,233,0.22)', stroke: 'none' });
    }
    px.forEach((p, i) => el('circle', { cx: p[0], cy: p[1], r: i === 0 ? 5 : 4, fill: '#fff', stroke: '#0284c7', 'stroke-width': 2 }));

    // 数值标签
    const text = this.measureState && px.length >= 2 ? formatMeasureText(this.measureState.type, pts) : '';
    if (text && px.length) {
      const p = px[px.length - 1];
      const label = el('text', { x: p[0] + 10, y: p[1] - 10, fill: '#0f172a', 'font-size': 12, 'font-weight': 600 });
      const bg = el('rect', { x: p[0] + 5, y: p[1] - 24, width: Math.max(52, text.length * 8), height: 18, rx: 3, fill: 'rgba(255,255,255,0.92)' });
      bg.setAttribute('y', String(p[1] - 24));
      svg.appendChild(bg);
      svg.appendChild(label);
      label.textContent = text;
    }
  }

  /** 原生 queryRenderedFeatures 拾取（支持 MVT / PMTiles 矢量瓦片要素） */
  pickFeature(pixel: number[], opts: PickOptions = {}): PickedFeature | null {
    const layerIds = opts.layerIds?.length
      ? opts.layerIds.flatMap((id) => this.host.layers.get(id)?.layerIds ?? [])
      : this.host.layers.pickableLayerIds();
    if (!layerIds.length) return null;
    const tol = opts.hitTolerance ?? 4;
    const box: [[number, number], [number, number]] = [
      [pixel[0] - tol, pixel[1] - tol], [pixel[0] + tol, pixel[1] + tol],
    ];
    const hits = this.host.map.queryRenderedFeatures(box, { layers: layerIds });
    if (!hits.length) return null;
    const hit = hits[0];
    const sdkLayer = this.host.layers.getAll().find((r) => r.layerIds.includes(hit.layer.id));
    // MapLibre 对 GeoJSON source 的字符串 id 会退化为内部索引，回查 SDK 图层记录还原真实要素 id
    const sourceFeatures = sdkLayer?.features?.features ?? [];
    let matched: GeoJsonFeature | undefined = sourceFeatures.find((f) => hit.id !== undefined && String(f.id) === String(hit.id));
    if (!matched && sourceFeatures.length) {
      const props = (hit.properties ?? {}) as Record<string, unknown>;
      matched = sourceFeatures.find((f) => {
        const keys = Object.keys(f.properties ?? {});
        return keys.length > 0 && keys.every((k) => String(f.properties?.[k]) === String(props[k]));
      });
      if (!matched && hit.geometry?.type === 'Point') {
        const c = (hit.geometry.coordinates as number[]) ?? [];
        matched = sourceFeatures.find((f) => {
          const g = f.geometry;
          if (g?.type !== 'Point' || !Array.isArray(g.coordinates)) return false;
          return Math.abs(Number(g.coordinates[0]) - c[0]) < 1e-6
            && Math.abs(Number(g.coordinates[1]) - c[1]) < 1e-6;
        });
      }
    }
    const feature: GeoJsonFeature = matched ?? {
      type: 'Feature',
      id: hit.id,
      geometry: hit.geometry as GeoJsonGeometry,
      properties: (hit.properties ?? {}) as Record<string, unknown>,
    };
    return {
      feature,
      layerId: sdkLayer?.id ?? hit.source,
      geometryType: hit.geometry?.type,
      pixel: [pixel[0], pixel[1]],
    };
  }

  addPopup(lngLat: LngLat, html: string, opts: PopupOptions = {}): PopupHandle {
    this.activePopup?.remove();
    const popup = new maplibregl.Popup({
      offset: opts.offset ?? 12,
      closeButton: opts.closeOnMapClick !== false,
      closeOnClick: opts.closeOnMapClick !== false,
      maxWidth: String(opts.maxWidth ?? 300),
      className: `wgs-popup ${opts.className ?? ''}`.trim(),
    }).setLngLat(lngLat as never).setHTML(html).addTo(this.host.map);
    this.activePopup = popup;
    return {
      id: nextId('popup'),
      remove: () => { popup.remove(); if (this.activePopup === popup) this.activePopup = null; },
      update: (next) => popup.setHTML(next),
      setPosition: (ll) => popup.setLngLat(ll as never),
    };
  }

  hoverTooltip(opts: TooltipOptions = {}): TooltipHandle {
    this.activeTooltip?.destroy();
    let current = { ...opts };
    const el = document.createElement('div');
    el.className = `wgs-tooltip ${current.className ?? ''}`.trim();
    el.style.display = 'none';
    this.host.mapHost.appendChild(el);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const hide = (): void => {
      el.style.display = 'none';
      if (timer) { clearTimeout(timer); timer = undefined; }
    };
    const onMove = (e: maplibregl.MapMouseEvent): void => {
      const p: [number, number] = [e.point.x, e.point.y];
      const hit = this.pickFeature(p, { layerIds: current.layerIds, hitTolerance: current.hitTolerance });
      if (!hit) { hide(); return; }
      const props = (hit.feature.properties ?? {}) as Record<string, unknown>;
      let text: string;
      if (current.formatter) text = current.formatter(hit);
      else if (typeof current.title === 'function') text = current.title(props);
      else if (typeof current.title === 'string') text = current.title.replace(/\{([^}]+)\}/g, (_, k: string) => String(props[k] ?? ''));
      else text = Object.entries(props).slice(0, 6).map(([k, v]) => `${k}: ${String(v)}`).join('<br/>');
      el.innerHTML = current.html ? text : escapeHtml(text).replace(/&lt;br\s*\/?&gt;/g, '<br/>');
      const [ox, oy] = current.offset ?? [12, 12];
      el.style.left = `${p[0] + ox}px`;
      el.style.top = `${p[1] + oy}px`;
      el.style.display = 'block';
      if (timer) clearTimeout(timer);
      timer = setTimeout(hide, 4000);
      this.host.bus.emit('hover', { lngLat: this.eventLngLat(e), feature: hit.feature, layerId: hit.layerId });
    };
    this.host.map.on('mousemove', onMove);
    this.host.map.on('click', hide);
    const handle: TooltipHandle = {
      id: current.id ?? nextId('tooltip'),
      update: (patch) => {
        current = { ...current, ...patch };
        el.className = `wgs-tooltip ${current.className ?? ''}`.trim();
      },
      hide,
      destroy: () => {
        hide();
        this.host.map.off('mousemove', onMove);
        this.host.map.off('click', hide);
        el.remove();
        if (this.activeTooltip === handle) this.activeTooltip = null;
      },
    };
    this.activeTooltip = handle;
    return handle;
  }

  addContextMenu(items: ContextMenuItem[], opts: ContextMenuOptions = {}): ContextMenuHandle {
    let currentItems = items;
    const menu = document.createElement('div');
    menu.className = `wgs-context-menu ${opts.className ?? ''}`.trim();
    if (opts.width) menu.style.width = `${opts.width}px`;
    menu.style.cssText += 'position:absolute;display:none;z-index:60;';
    this.host.mapHost.appendChild(menu);
    const render = (): void => {
      menu.innerHTML = currentItems.map((it, i) => it.divider
        ? '<div class="wgs-context-divider"></div>'
        : `<button type="button" class="wgs-context-item" data-index="${i}" ${it.disabled ? 'disabled' : ''}>${escapeHtml(it.icon ?? '')} ${escapeHtml(it.label)}</button>`).join('');
    };
    render();
    const hide = (): void => { menu.style.display = 'none'; };
    let ctx: { lngLat: LngLat; pixel: [number, number]; originalEvent?: MouseEvent; feature?: PickedFeature | null } | null = null;
    const onContext = (e: maplibregl.MapMouseEvent): void => {
      e.preventDefault();
      const p: [number, number] = [e.point.x, e.point.y];
      ctx = { lngLat: this.eventLngLat(e), pixel: p, originalEvent: e.originalEvent, feature: this.pickFeature(p) };
      menu.style.left = `${Math.min(p[0], this.host.mapHost.clientWidth - 180)}px`;
      menu.style.top = `${Math.min(p[1], this.host.mapHost.clientHeight - Math.max(120, currentItems.length * 30))}px`;
      menu.style.display = 'block';
      this.host.bus.emit('rightclick', { lngLat: ctx.lngLat });
    };
    menu.addEventListener('click', (ev) => {
      const target = (ev.target as HTMLElement).closest<HTMLButtonElement>('.wgs-context-item');
      if (!target) return;
      const item = currentItems[Number(target.dataset.index)];
      item?.onClick?.({ lngLat: [0, 0], pixel: [0, 0], ...(ctx ?? {}) } as never);
      hide();
    });
    this.host.map.on('contextmenu', onContext);
    this.host.map.on('click', hide);
    return {
      id: opts.id ?? nextId('context'),
      show: (pixel, partial) => {
        ctx = { lngLat: [0, 0], pixel, ...(partial ?? {}) } as never;
        menu.style.display = 'block';
        menu.style.left = `${pixel[0]}px`;
        menu.style.top = `${pixel[1]}px`;
      },
      hide,
      update: (next) => { currentItems = next; render(); },
      destroy: () => {
        hide();
        this.host.map.off('contextmenu', onContext);
        this.host.map.off('click', hide);
        menu.remove();
      },
    };
  }

  selectMode(mode: SelectModeType, opts: SelectModeOptions = {}): SelectModeHandle {
    const selected: Array<{ feature: GeoJsonFeature; layerId?: string; geometryType?: string }> = [];
    let currentMode = mode;
    const emit = (): void => opts.onChange?.(selected.map((s) => ({ ...s, feature: { ...s.feature } })));
    const onClick = (e: maplibregl.MapMouseEvent): void => {
      if (currentMode === 'none' || currentMode === 'box') return;
      const p: [number, number] = [e.point.x, e.point.y];
      const hit = this.pickFeature(p, { layerIds: opts.layerIds, hitTolerance: opts.hitTolerance });
      if (currentMode === 'single') selected.length = 0;
      if (hit) {
        if (!selected.some((s) => s.feature === hit.feature || s.feature.id === hit.feature.id)) {
          selected.push({ feature: hit.feature, layerId: hit.layerId, geometryType: hit.geometryType });
        }
      }
      emit();
    };
    this.host.map.on('click', onClick);
    return {
      get mode() { return currentMode; },
      getSelected: () => [...selected],
      clear: () => { selected.length = 0; emit(); },
      setMode: (m) => { currentMode = m; },
      destroy: () => {
        this.host.map.off('click', onClick);
        selected.length = 0;
      },
    };
  }

  private clearHighlights(): void {
    for (const h of [...this.activeHighlights]) h.clear();
    this.activeHighlights = [];
  }

  highlight(id: string, opts: HighlightOptions = {}): HighlightHandle | null {
    if (!opts.append) this.clearHighlights();
    const target = String(id);
    const rec = opts.layerId
      ? this.host.layers.get(opts.layerId) ?? this.host.layers.getAll().find((r) => r.layerIds.includes(opts.layerId!))
      : this.host.layers.get(id) ?? this.host.layers.getAll().find((r) =>
        r.features?.features.some((f) => String(f.id) === target || String(f.properties?.id ?? '') === target));
    if (!rec?.features) return null;
    const selected = rec.features.features.filter((f) => String(f.id) === target || String(f.properties?.id ?? '') === target);
    if (!selected.length) return null;
    const sourceId = nextId('wgs-hl-source');
    const fc: GeoJsonFeatureCollection = { type: 'FeatureCollection', features: selected };
    const map = this.host.map;
    const r = (opts.style ? (styleResolver.resolve(opts.style, selected[0], map.getZoom()) as unknown as Record<string, unknown>) : {}) ?? {};
    const fill = r.fill as Record<string, unknown> | undefined;
    const stroke = r.stroke as Record<string, unknown> | undefined;
    const str = (...vals: unknown[]): string | undefined => vals.find((v): v is string => typeof v === 'string');
    const num = (...vals: unknown[]): number | undefined => vals.find((v): v is number => typeof v === 'number');
    const color = str(r.circleColor, r.strokeColor, r.fillColor, stroke?.color, fill?.color) ?? '#f59e0b';
    const fillOpacity = num(r.fillOpacity, fill?.opacity) ?? 0.4;
    const lineWidth = num(r.strokeWidth, stroke?.width) ?? 3;
    const radius = num(r.circleRadius, (r.circle as Record<string, unknown> | undefined)?.radius) ?? 10;
    const lids = [`${sourceId}-fill`, `${sourceId}-line`, `${sourceId}-circle`];
    let handle: HighlightHandle;
    const clear = (): void => {
      lids.forEach((lid) => { if (map.getLayer(lid)) map.removeLayer(lid); });
      if (map.getSource(sourceId)) map.removeSource(sourceId);
      this.activeHighlights = this.activeHighlights.filter((h) => h !== handle);
    };
    handle = { id: sourceId, featureId: target, clear, remove: clear };
    this.activeHighlights.push(handle);
    whenStyleReady(map, () => {
      if (!this.activeHighlights.includes(handle) || map.getSource(sourceId)) return;
      map.addSource(sourceId, { type: 'geojson', data: fc as never });
      map.addLayer({ id: lids[0], type: 'fill', source: sourceId, paint: { 'fill-color': color, 'fill-opacity': fillOpacity } } as never);
      map.addLayer({ id: lids[1], type: 'line', source: sourceId, paint: { 'line-color': color, 'line-width': lineWidth } } as never);
      map.addLayer({ id: lids[2], type: 'circle', source: sourceId, paint: { 'circle-radius': radius, 'circle-color': color, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } } as never);
    });
    return handle;
  }

  measureDistance(opts: Record<string, unknown> = {}): { stop(): void; remove(): void } {
    return this.startMeasure('distance', opts);
  }
  measureArea(opts: Record<string, unknown> = {}): { stop(): void; remove(): void } {
    return this.startMeasure('area', opts);
  }
  measureAngle(opts: Record<string, unknown> = {}): void {
    this.startMeasure('angle', opts);
  }
  clearMeasurements(): void {
    this.measureState?.stop();
    for (const id of this.measureLayerIds.splice(0)) this.host.layers.remove(id);
    for (const l of this.measureLabels.splice(0)) l.el.remove();
  }

  /** 数值标签随相机投影同步，避免依赖离线样式缺失的 glyphs */
  private syncMeasureLabels(): void {
    for (const l of this.measureLabels) {
      const [x, y] = this.project(l.lngLat);
      l.el.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  /** 双击结束后将测量结果持久写为 SDK 图层（线 / 面 + 顶点 + 数值标签） */
  private persistMeasure(type: 'distance' | 'area' | 'angle', pts: LngLat[], text: string): void {
    if (!text || pts.length < 2) return;
    const seq = this.measureLayerIds.length + 1;
    const layerId = `wgs-measure-${type}-${seq}`;
    const label = type === 'distance' ? '测距' : type === 'area' ? '测面' : '测角';
    const ring = [...pts, pts[0]];
    const geometry: GeoJsonGeometry = type === 'area'
      ? { type: 'Polygon', coordinates: [ring] }
      : { type: 'LineString', coordinates: pts };
    const features: GeoJsonFeature[] = [
      {
        type: 'Feature', id: `${layerId}-geometry`, geometry,
        properties: { label: text, measureType: type, value: text },
      },
      // 面测量追加闭合轮廓线，保证边界清晰可见
      ...(type === 'area' ? [{
        type: 'Feature' as const, id: `${layerId}-outline`,
        geometry: { type: 'LineString' as const, coordinates: ring },
        properties: { label: '' },
      }] : []),
      ...pts.map((p, i) => ({
        type: 'Feature' as const, id: `${layerId}-pt-${i}`,
        geometry: { type: 'Point' as const, coordinates: p },
        properties: { label: '' },
      })),
    ];
    this.host.setVectorLayer(layerId, features, {
      name: `${label} ${seq} · ${text}`,
      style: {
        lineColor: '#2563eb', lineWidth: 3, lineOpacity: 0.95,
        fillColor: '#3b82f6', fillOpacity: 0.18,
        circleRadius: 4, circleColor: '#2563eb', circleStrokeColor: '#ffffff', circleStrokeWidth: 1.5,
      },
    });
    this.measureLayerIds.push(layerId);
    const anchor: LngLat = type === 'area'
      ? [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]
      : pts[pts.length - 1];
    const el = document.createElement('div');
    el.className = 'wgs-measure-label';
    el.textContent = text;
    this.overlay.appendChild(el);
    const item = { el, lngLat: anchor };
    this.measureLabels.push(item);
    this.syncMeasureLabels();
  }

  private startMeasure(type: 'distance' | 'area' | 'angle', opts: Record<string, unknown>): { stop(): void; remove(): void } {
    this.measureState?.stop();
    const state = { type, points: [] as LngLat[], cursor: undefined as LngLat | undefined, stop: () => {} };
    this.measureState = state;
    const onMove = (e: maplibregl.MapMouseEvent): void => {
      if (!state.points.length) return;
      state.cursor = this.eventLngLat(e);
      this.drawOverlay();
    };
    const onClick = (e: maplibregl.MapMouseEvent): void => {
      const ll = this.eventLngLat(e);
      if (state.points.length && this.samePixel(state.points[state.points.length - 1], ll)) return;
      state.points.push(ll);
      if (type === 'angle' && state.points.length > 3) state.points.shift();
      this.drawOverlay();
    };
    const onDbl = (e: maplibregl.MapMouseEvent): void => {
      e.preventDefault();
      const text = formatMeasureText(type, state.points);
      this.persistMeasure(type, state.points, text);
      if (text || type !== 'angle') (opts.onSuccess as ((t: string) => void) | undefined)?.(text);
      stop();
    };
    const stop = (): void => {
      this.host.map.off('mousemove', onMove);
      this.host.map.off('click', onClick);
      this.host.map.off('dblclick', onDbl);
      if (this.measureState === state) this.measureState = null;
      this.svg.innerHTML = '';
    };
    state.stop = stop;
    this.host.map.on('mousemove', onMove);
    this.host.map.on('click', onClick);
    this.host.map.on('dblclick', onDbl);
    return { stop, remove: stop };
  }

  /** 实时绘制：点 / 线 / 面 / 圆 / 矩形，随光标预览并支持撤销、清空与 WKT 提交 */
  draw(opts: DrawOptions = {}): DrawHandle {
    const map = this.host.map;
    let type: DrawHandle['type'] = opts.type ?? 'point';
    const targetId = opts.layerId ?? 'wgs-draw';
    const layerOpts = { name: opts.name ?? '绘制标绘', style: opts.style };
    const features: GeoJsonFeature[] = [];
    /** 本绘制句柄写入的要素 id；更新图层时保留同一图层中已有/外部追加的要素 */
    const drawnIds = new Set<string>();
    /** 已撤销/清空的要素 id；否则 persist 会从源图层把它们重新带回 */
    const removedIds = new Set<string>();
    const points: LngLat[] = [];
    let cursor: LngLat | undefined;
    let active = true;
    const persist = (): void => {
      if (opts.singleFeature && features.length > 1) features.splice(0, features.length - 1);
      const existing = this.host.layers.get(targetId)?.features?.features ?? [];
      const kept = existing.filter((f) => !drawnIds.has(String(f.id)) && !removedIds.has(String(f.id)));
      const next = opts.singleFeature ? [...features.slice(-1)] : [...kept, ...features];
      this.host.setVectorLayer(targetId, next, layerOpts);
    };
    const onSave = (feature: GeoJsonFeature): void => {
      features.push(feature);
      drawnIds.add(String(feature.id));
      removedIds.delete(String(feature.id));
      persist();
      const wkt = stringifyWkt(feature.geometry);
      opts.onDraw?.(feature, wkt);
      opts.onDrawEnd?.(feature, wkt);
      this.host.bus.emit('draw:end', { feature, type, wkt });
      this.host.bus.emit('draw:feature', { id: opts.id ?? targetId, layerId: targetId, feature, wkt });
    };
    const geomFromPoints = (pts: LngLat[], activeType: DrawHandle['type'], c?: LngLat): GeoJsonGeometry | null => {
      if (activeType === 'point') return pts.length ? { type: 'Point', coordinates: [...pts[0]] as LngLat } : null;
      const all = c ? [...pts, c] : pts;
      if (activeType === 'circle' && pts.length && c) {
        return buildCircleGeometry(pts[0], haversine(pts[0], c), { units: 'meters' });
      }
      if (activeType === 'rectangle' && pts.length && c) {
        return { type: 'Polygon', coordinates: [[
          [pts[0][0], pts[0][1]], [c[0], pts[0][1]], [c[0], c[1]], [pts[0][0], c[1]], [pts[0][0], pts[0][1]],
        ]] };
      }
      // 必须拷贝坐标数组：submit() 在 onSave 后会清空 points，直接引用会把已保存要素坐标清空
      if (activeType === 'line' && all.length >= 2) return { type: 'LineString', coordinates: [...all] };
      if (activeType === 'polygon' && all.length >= 3) {
        return { type: 'Polygon', coordinates: [[...all, all[0]]] };
      }
      return null;
    };
    /** 剔除双击第二击造成的连续重复落点，保留原始顺序 */
    const dedupe = (pts: LngLat[]): LngLat[] => {
      const out: LngLat[] = [];
      for (const p of pts) {
        if (!out.length || !this.samePixel(out[out.length - 1], p)) out.push(p);
      }
      return out;
    };
    const submit = (): GeoJsonFeature | null => {
      const clean = dedupe(points);
      points.length = 0;
      points.push(...clean);
      if (cursor && points.length && this.samePixel(points[points.length - 1], cursor)) cursor = undefined;
      const geom = geomFromPoints(points, type, cursor);
      cursor = undefined;
      this.drawState = null;
      this.svg.innerHTML = '';
      if (!geom) return null;
      const feature: GeoJsonFeature = { type: 'Feature', id: nextId('draw'), geometry: geom, properties: { drawType: type } };
      onSave(feature);
      points.length = 0;
      if (opts.continuous === false) stop();
      return feature;
    };
    const onMove = (e: maplibregl.MapMouseEvent): void => {
      if (!points.length) return;
      cursor = this.eventLngLat(e);
      this.drawState = { type, points, cursor, opts, finish: submit, cancel };
      this.drawOverlay();
    };
    const onClick = (e: maplibregl.MapMouseEvent): void => {
      const ll = this.eventLngLat(e);
      if (type === 'none') return;
      if (type === 'point') {
        points.push(ll);
        submit();
        return;
      }
      if (type === 'circle' || type === 'rectangle') {
        if (!points.length) points.push(ll);
        else { cursor = ll; submit(); }
        return;
      }
      if (points.length && this.samePixel(points[points.length - 1], ll)) return;
      points.push(ll);
      cursor = this.eventLngLat(e);
      this.drawState = { type, points, cursor, opts, finish: submit, cancel };
      this.drawOverlay();
    };
    const onDbl = (e: maplibregl.MapMouseEvent): void => {
      e.preventDefault();
      submit();
    };
    const cancel = (): void => {
      points.length = 0;
      cursor = undefined;
      this.drawState = null;
      stop();
    };
    const stop = (): void => {
      if (!active) return;
      active = false;
      map.off('mousemove', onMove);
      map.off('click', onClick);
      map.off('dblclick', onDbl);
      if (this.drawState?.finish === submit) this.drawState = null;
      this.svg.innerHTML = '';
    };
    if (!this.host.layers.get(targetId)) this.host.setVectorLayer(targetId, [], layerOpts);
    map.on('mousemove', onMove);
    map.on('click', onClick);
    map.on('dblclick', onDbl);
    return {
      id: opts.id ?? nextId('draw'),
      get type() { return type; },
      getType: () => type,
      setType: (next) => { type = next; points.length = 0; cursor = undefined; this.drawState = null; this.svg.innerHTML = ''; },
      getFeatures: () => [...features],
      toWkt: () => features.map((f) => stringifyWkt(f.geometry)).filter(Boolean),
      undo: () => {
        const removed = features.pop();
        if (removed) { drawnIds.delete(String(removed.id)); removedIds.add(String(removed.id)); }
        persist();
      },
      clear: () => {
        // 清空语义：清空整个目标绘制图层，包括切换绘制句柄前已写入的要素
        const existing = this.host.layers.get(targetId)?.features?.features ?? [];
        for (const f of existing) { drawnIds.delete(String(f.id)); removedIds.add(String(f.id)); }
        for (const f of features) { drawnIds.delete(String(f.id)); removedIds.add(String(f.id)); }
        features.length = 0; points.length = 0; cursor = undefined; this.drawState = null;
        persist(); this.svg.innerHTML = '';
      },
      destroy: () => { stop(); },
    };
  }

  drawTool(type: 'Point' | 'LineString' | 'Polygon', opts: Record<string, unknown> = {}): void {
    const map: Record<string, DrawHandle['type']> = { Point: 'point', LineString: 'line', Polygon: 'polygon' };
    this.draw({ ...opts, type: map[type] ?? 'point' });
  }

  queryByPoint(lng: number, lat: number, opts: Record<string, unknown> = {}): unknown[] {
    return this.queryByGeometry({ type: 'Point', coordinates: [lng, lat] }, opts);
  }
  queryByBox(bounds: Bounds, opts: Record<string, unknown> = {}): unknown[] {
    const geom: GeoJsonGeometry = {
      type: 'Polygon',
      coordinates: [[[bounds[0], bounds[1]], [bounds[2], bounds[1]], [bounds[2], bounds[3]], [bounds[0], bounds[3]], [bounds[0], bounds[1]]]],
    };
    return this.queryByGeometry(geom, opts);
  }
  queryByGeometry(geom: GeoJsonGeometry, opts: Record<string, unknown>): unknown[] {
    const ids = opts.layerIds as readonly string[] | undefined;
    const out: unknown[] = [];
    for (const rec of this.host.layers.getAll()) {
      if (!rec.features || (ids && !ids.includes(rec.id))) continue;
      for (const f of rec.features.features) {
        if (featureIntersects(f, geom)) out.push({ ...f, properties: { ...f.properties, _layerId: rec.id } });
      }
    }
    return out;
  }

  /** 将屏幕像素点转换为经纬度（供编辑/吸附控制器使用） */
  pixelToLngLat(x: number, y: number): LngLat { return this.unproject(x, y); }
  lngLatToPixel(ll: LngLat): [number, number] { return this.project(ll); }

  normalizeGeometry(input: unknown): GeoJsonGeometry { return normalizeGeometryInput(input); }

  destroy(): void {
    this.clearMeasurements();
    this.drawState?.cancel();
    this.clearHighlights();
    this.activeTooltip?.destroy();
    this.activePopup?.remove();
    this.cleanups.forEach((fn) => fn());
    this.cleanups.length = 0;
    this.overlay.remove();
  }
}

export const boundsFromLngLats = (pts: readonly LngLat[]): Bounds | null =>
  pts.length && pts.every(isLngLat) ? [
    Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])),
    Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1])),
  ] : null;

export const validBounds = isBounds;
