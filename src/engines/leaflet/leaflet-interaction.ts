/**
 * Leaflet 交互控制器：弹窗、悬停提示、右键菜单、量测、查询、绘制与要素拾取。
 */

import * as L from 'leaflet';
import type {
  Bounds, ContextMenuHandle, ContextMenuItem, ContextMenuOptions, DrawHandle, DrawOptions,
  DrawType, EventHandler, GeoJsonFeature, GeoJsonGeometry, HighlightHandle, HighlightOptions,
  LngLat, PickedFeature, PickOptions, PopupHandle, PopupOptions,
  SelectModeHandle, SelectModeOptions, SelectModeType, SelectedFeature, StyleInput, StyleRuleFn,
  TooltipHandle, TooltipOptions,
} from '../../types';
import { stringifyWkt } from '../../shared/wkt-parser';
import { styleResolver } from '../../shared/style-resolver';
import type { LeafletLayerRecord } from './leaflet-layers';
import { EventBus, fromLatLng, fromLatLngBounds, styleToPathOptions, toLatLng, toLatLngBounds } from './leaflet-utils';

export interface LeafletInteractionDeps {
  map: L.Map;
  mapHost: HTMLElement;
  bus: EventBus;
  getLayerRecords: () => LeafletLayerRecord[];
  addVectorFeatures: (layerId: string, features: GeoJsonFeature[]) => void;
  setVectorLayer?: (layerId: string, features: GeoJsonFeature[], opts?: { name?: string; style?: StyleInput | StyleRuleFn }) => void;
}

const R = 6371008.8;

function haversine(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function ringArea(ring: readonly LngLat[]): number {
  if (ring.length < 4) return 0;
  let sum = 0;
  const rad = Math.PI / 180;
  for (let i = 0; i < ring.length - 1; i++) {
    const p = ring[i];
    const q = ring[i + 1];
    sum += (q[0] - p[0]) * rad * (2 + Math.sin(p[1] * rad) + Math.sin(q[1] * rad));
  }
  return Math.abs((sum * R * R) / 2);
}

function polygonArea(geom: GeoJsonGeometry): number {
  if (geom.type === 'Polygon') {
    const rings = geom.coordinates as number[][][];
    return (ringArea(rings[0] as LngLat[]) - rings.slice(1).reduce((acc, r) => acc + ringArea(r as LngLat[]), 0));
  }
  if (geom.type === 'MultiPolygon') {
    return (geom.coordinates as number[][][][]).reduce((acc, poly) => acc + polygonArea({ type: 'Polygon', coordinates: poly }), 0);
  }
  return 0;
}

function formatDistance(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m.toFixed(1)} m`;
}

function formatArea(m2: number): string {
  return m2 >= 1e6 ? `${(m2 / 1e6).toFixed(3)} km²` : `${m2.toFixed(1)} m²`;
}

function bearing(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180;
  const y = Math.sin((b[0] - a[0]) * rad) * Math.cos(b[1] * rad);
  const x = Math.cos(a[1] * rad) * Math.sin(b[1] * rad)
    - Math.sin(a[1] * rad) * Math.cos(b[1] * rad) * Math.cos((b[0] - a[0]) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

function escapeHtml(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c] ?? c);
}

export class LeafletInteractionController {
  private popup?: L.Popup;
  private tooltipEl?: HTMLElement;
  private contextEl?: HTMLElement;
  private measureLayer?: L.LayerGroup;
  private measureCleanup?: () => void;
  private seq = 0;

  constructor(private readonly deps: LeafletInteractionDeps) {}

  // ---------- 弹窗 ----------
  addPopup(lngLat: LngLat, html: string, opts: PopupOptions = {}): PopupHandle {
    this.popup?.remove();
    const popupOptions: L.PopupOptions = {
      maxWidth: opts.maxWidth ?? 300,
      closeButton: true,
      autoPan: true,
    };
    // 仅在显式配置时写入，避免 undefined 覆盖 Leaflet 默认 offset / className
    if (opts.className) popupOptions.className = opts.className;
    if (opts.offset) popupOptions.offset = L.point(opts.offset[0], opts.offset[1]);
    const popup = L.popup(popupOptions).setLatLng(toLatLng(lngLat)).setContent(html);
    popup.on('remove', () => this.deps.bus.emit('popupclose', { lngLat }));
    let mounted = false;
    try {
      popup.openOn(this.deps.map);
      mounted = true;
    } catch (err) {
      // 无完整 DOM 布局的测试环境忽略弹窗挂载，但必须移除半初始化的隐藏节点
      popup.remove();
      console.warn('[wgs] addPopup 挂载失败', err);
    }
    this.popup = popup;
    return {
      id: `popup-${++this.seq}`,
      remove: () => { if (mounted) { mounted = false; popup.remove(); } },
      update: (next) => { if (mounted) popup.setContent(next); },
      setPosition: (pos) => { if (mounted) popup.setLatLng(toLatLng(pos)); },
    };
  }

  // ---------- 悬停提示 ----------
  hoverTooltip(opts: TooltipOptions = {}): TooltipHandle {
    let current = { ...opts };
    let visible = false;
    const el = document.createElement('div');
    el.className = `wgs-tooltip ${current.className ?? ''}`.trim();
    this.tooltipEl?.remove();
    this.tooltipEl = el;
    this.deps.mapHost.appendChild(el);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const onHover: EventHandler = (raw) => {
      const hit = raw as PickedFeature;
      const props = (hit.feature?.properties ?? {}) as Record<string, unknown>;
      if (current.layerIds && hit.layerId && !current.layerIds.includes(hit.layerId)) { hide(); return; }
      let text = '';
      if (current.formatter) text = current.formatter(hit);
      else if (typeof current.title === 'function') text = current.title(props);
      else if (typeof current.title === 'string') {
        text = current.title.replace(/\{([^}]+)\}/g, (_, k: string) => String(props[k] ?? ''));
      } else {
        text = Object.entries(props).slice(0, 5)
          .map(([k, v]) => `${k}: ${String(v)}`).join('<br/>');
      }
      el.innerHTML = current.html ? text : escapeHtml(text).replace(/&lt;br\/&gt;/g, '<br/>');
      el.style.display = 'block';
      visible = true;
      if (timer) clearTimeout(timer);
      timer = setTimeout(hide, 4000);
    };
    const onMouseMove: L.LeafletMouseEventHandlerFn = (evt) => {
      if (!visible) return;
      const hostRect = this.deps.mapHost.getBoundingClientRect();
      const [ox, oy] = current.offset ?? [12, 12];
      el.style.left = `${evt.containerPoint.x + ox}px`;
      el.style.top = `${evt.containerPoint.y + oy}px`;
      void hostRect;
    };
    const hide = (): void => {
      visible = false;
      el.style.display = 'none';
      if (timer) { clearTimeout(timer); timer = undefined; }
    };
    el.style.display = 'none';
    this.deps.bus.on('featurehover', onHover);
    this.deps.map.on('mousemove', onMouseMove);
    this.deps.map.on('click', hide);
    return {
      id: current.id ?? `tooltip-${++this.seq}`,
      update: (patch) => { current = { ...current, ...patch }; el.className = `wgs-tooltip ${current.className ?? ''}`.trim(); },
      hide,
      destroy: () => {
        hide();
        this.deps.bus.off('featurehover', onHover);
        this.deps.map.off('mousemove', onMouseMove);
        this.deps.map.off('click', hide);
        el.remove();
        if (this.tooltipEl === el) this.tooltipEl = undefined;
      },
    };
  }

  // ---------- 右键菜单 ----------
  addContextMenu(items: ContextMenuItem[], opts: ContextMenuOptions = {}): ContextMenuHandle {
    let currentItems = items;
    let currentOpts = opts;
    const el = document.createElement('div');
    el.className = `wgs-context-menu ${opts.className ?? ''}`.trim();
    if (opts.width) el.style.width = `${opts.width}px`;
    el.style.display = 'none';
    this.contextEl?.remove();
    this.contextEl = el;
    this.deps.mapHost.appendChild(el);
    const render = (): void => {
      el.innerHTML = currentItems.map((item, i) => item.divider
        ? '<div class="wgs-context-divider"></div>'
        : `<button type="button" class="wgs-context-item" data-index="${i}" ${item.disabled ? 'disabled' : ''}>${escapeHtml(item.icon ?? '')} ${escapeHtml(item.label)}</button>`
      ).join('');
    };
    render();
    const hide = (): void => { el.style.display = 'none'; };
    const onContext: L.LeafletMouseEventHandlerFn = (evt) => {
      evt.originalEvent?.preventDefault();
      el.style.display = 'block';
      el.style.left = `${Math.min(evt.containerPoint.x, this.deps.mapHost.clientWidth - 180)}px`;
      el.style.top = `${Math.min(evt.containerPoint.y, this.deps.mapHost.clientHeight - 200)}px`;
      const ctx = {
        lngLat: fromLatLng(evt.latlng),
        pixel: [evt.containerPoint.x, evt.containerPoint.y] as [number, number],
        originalEvent: evt.originalEvent,
      };
      el.onclick = (ev) => {
        const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('.wgs-context-item');
        if (!btn) return;
        const item = currentItems[Number(btn.dataset.index)];
        item?.onClick?.({ ...ctx, feature: this.pickFeature(ctx.pixel) });
        hide();
      };
    };
    this.deps.map.on('contextmenu', onContext);
    document.addEventListener('click', hide);
    return {
      id: currentOpts.id ?? `menu-${++this.seq}`,
      show: (pixel, ctx) => {
        el.style.display = 'block';
        el.style.left = `${pixel[0]}px`;
        el.style.top = `${pixel[1]}px`;
        if (ctx?.lngLat) {
          el.onclick = (ev) => {
            const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('.wgs-context-item');
            if (!btn) return;
            currentItems[Number(btn.dataset.index)]?.onClick?.({ ...ctx, lngLat: ctx.lngLat, pixel } as never);
            hide();
          };
        }
      },
      hide,
      update: (nextItems, nextOpts) => { currentItems = nextItems; currentOpts = nextOpts ?? currentOpts; render(); },
      destroy: () => {
        hide();
        this.deps.map.off('contextmenu', onContext);
        document.removeEventListener('click', hide);
        el.remove();
        if (this.contextEl === el) this.contextEl = undefined;
      },
    };
  }

  // ---------- 量测 ----------
  private startMeasure(mode: 'distance' | 'area' | 'angle', opts: Record<string, unknown> = {}): { destroy(): void } {
    this.clearMeasurements();
    const layer = L.layerGroup().addTo(this.deps.map);
    this.measureLayer = layer;
    const points: LngLat[] = [];
    const markers: L.Marker[] = [];
    let confirmed: L.Polyline | L.Polygon | undefined;
    let preview: L.Polyline | L.Polygon | undefined;
    let label: L.Tooltip | undefined;
    let finished = false;

    const angleText = (pts: LngLat[]): string => {
      const a = bearing(pts[1], pts[0]);
      const b = bearing(pts[1], pts[2]);
      const diff = Math.abs(a - b) % 360;
      return `${Math.min(diff, 360 - diff).toFixed(1)}°`;
    };
    const measureText = (pts: LngLat[], cursor?: LngLat): string => {
      if (mode === 'angle') {
        if (pts.length >= 3) return angleText(pts);
        if (pts.length === 2 && cursor) return angleText([pts[0], pts[1], cursor]);
        return '依次点击三点';
      }
      const all = cursor ? [...pts, cursor] : pts;
      if (mode === 'area') {
        return formatArea(all.length >= 3 ? polygonArea({ type: 'Polygon', coordinates: [[...all, all[0]]] }) : 0);
      }
      return formatDistance(all.slice(1).reduce((acc, p, i) => acc + haversine(all[i], p), 0));
    };
    const render = (cursor?: LngLat): void => {
      confirmed?.remove();
      preview?.remove();
      confirmed = undefined;
      preview = undefined;
      if (points.length >= 2) {
        confirmed = mode === 'area' && points.length >= 3
          ? L.polygon(points.map(toLatLng), { color: '#2563eb', weight: 2, fillOpacity: 0.15 }).addTo(layer)
          : L.polyline(points.map(toLatLng), { color: '#2563eb', weight: 2 }).addTo(layer);
      }
      if (!finished && cursor && points.length >= 1) {
        const draft = [...points, cursor];
        preview = mode === 'area' && points.length >= 2
          ? L.polygon([...draft, points[0]].map(toLatLng), {
            color: '#2563eb', weight: 2, dashArray: '6,4', fillOpacity: 0.08,
          }).addTo(layer)
          : L.polyline(draft.map(toLatLng), { color: '#2563eb', weight: 2, dashArray: '6,4' }).addTo(layer);
      }
      // 单一 sticky tooltip：跟随光标实时显示距离 / 面积 / 夹角，不残留旧 DOM
      const anchor = cursor ?? points[points.length - 1];
      if (anchor) {
        if (!label) {
          label = L.tooltip({ sticky: true, permanent: true, direction: 'top', offset: [0, -12] })
            .setLatLng(toLatLng(anchor)).addTo(this.deps.map);
        } else {
          label.setLatLng(toLatLng(anchor));
        }
        label.setContent(measureText(points, cursor));
      }
    };
    const finish = (): void => {
      if (finished) return;
      finished = true;
      this.deps.map.off('click', onClick);
      this.deps.map.off('dblclick', finish);
      this.deps.map.off('mousemove', onMove);
      render();
      const text = mode === 'angle' && points.length < 3 ? '' : measureText(points);
      (opts.onSuccess as ((t: string) => void) | undefined)?.(text);
    };
    const onClick: L.LeafletMouseEventHandlerFn = (evt) => {
      if (finished) return;
      L.DomEvent.stopPropagation(evt);
      if (points.length) {
        const prev = this.deps.map.latLngToContainerPoint(toLatLng(points[points.length - 1]));
        if (prev.distanceTo(evt.containerPoint) < 3) return;
      }
      const ll = fromLatLng(evt.latlng);
      points.push(ll);
      markers.push(L.marker(toLatLng(ll), { icon: L.divIcon({ className: 'wgs-measure-dot', html: '' }) }).addTo(layer));
      render();
    };
    const onMove: L.LeafletMouseEventHandlerFn = (evt) => {
      if (!finished) render(fromLatLng(evt.latlng));
    };
    this.deps.map.on('click', onClick);
    this.deps.map.on('dblclick', finish);
    this.deps.map.on('mousemove', onMove);
    const handle = {
      destroy: () => {
        finished = true;
        this.deps.map.off('click', onClick);
        this.deps.map.off('dblclick', finish);
        this.deps.map.off('mousemove', onMove);
        label?.remove();
        layer.remove();
        if (this.measureLayer === layer) this.measureLayer = undefined;
        if (this.measureCleanup === handle.destroy) this.measureCleanup = undefined;
      },
    };
    this.measureCleanup = handle.destroy;
    return handle;
  }

  measureDistance(opts?: Record<string, unknown>): { destroy(): void } { return this.startMeasure('distance', opts); }
  measureArea(opts?: Record<string, unknown>): { destroy(): void } { return this.startMeasure('area', opts); }
  measureAngle(opts?: Record<string, unknown>): { destroy(): void } { return this.startMeasure('angle', opts); }
  clearMeasurements(): void { this.measureCleanup?.(); }

  // ---------- 查询与拾取 ----------
  queryByPoint(lng: number, lat: number, opts: Record<string, unknown> = {}): unknown[] {
    const hits = this.pickAtLatLng([lng, lat], opts.layerIds as readonly string[] | undefined, 12);
    const out = hits.map((h) => ({ ...h.feature, properties: h.feature.properties, layerId: h.layerId }));
    this.deps.bus.emit('selectchange', { features: out, count: out.length });
    return out;
  }

  queryByBox(bounds: Bounds, opts: Record<string, unknown> = {}): unknown[] {
    const [w, s, e, n] = bounds;
    const out: unknown[] = [];
    for (const rec of this.deps.getLayerRecords()) {
      if (rec.kind !== 'vector' || !rec.features || !rec.visible) continue;
      if (opts.layerIds && !(opts.layerIds as readonly string[]).includes(rec.id)) continue;
      for (const f of rec.features) {
        const c = this.collectCoords(f.geometry);
        if (c.some(([x, y]) => x >= w && x <= e && y >= s && y <= n)) out.push(f);
      }
    }
    this.deps.bus.emit('selectchange', { features: out, count: out.length });
    return out;
  }

  private collectCoords(geom?: GeoJsonGeometry | null): number[][] {
    if (!geom) return [];
    const out: number[][] = [];
    const walk = (v: unknown): void => {
      if (!Array.isArray(v)) return;
      if (typeof v[0] === 'number' && typeof v[1] === 'number') { out.push([v[0], v[1]]); return; }
      for (const x of v) walk(x);
    };
    walk(geom.coordinates);
    return out;
  }

  private pickAtLatLng(ll: LngLat, layerIds?: readonly string[], tolerancePx = 10): Array<PickedFeature & { lngLat: LngLat }> {
    const p = this.deps.map.latLngToContainerPoint(toLatLng(ll));
    const hits: Array<PickedFeature & { lngLat: LngLat }> = [];
    for (const rec of this.deps.getLayerRecords()) {
      if (rec.kind !== 'vector' || !rec.features || !rec.visible) continue;
      if (layerIds && !layerIds.includes(rec.id)) continue;
      for (const f of rec.features) {
        const coords = this.collectCoords(f.geometry);
        for (const c of coords) {
          const cp = this.deps.map.latLngToContainerPoint(toLatLng([c[0], c[1]]));
          const dist = Math.hypot(cp.x - p.x, cp.y - p.y);
          if (dist <= tolerancePx) {
            hits.push({
              feature: f,
              lngLat: [c[0], c[1]],
              layerId: rec.id,
              geometryType: f.geometry?.type,
              pixel: [cp.x, cp.y],
            });
            break;
          }
        }
      }
    }
    return hits;
  }

  pickFeature(pixel: number[], opts: PickOptions = {}): PickedFeature | null {
    const ll = fromLatLng(this.deps.map.containerPointToLatLng(L.point(pixel[0], pixel[1])));
    const hits = this.pickAtLatLng(ll, opts.layerIds, Number(opts.hitTolerance ?? 10));
    return hits.sort((a, b) => {
      const pa = this.deps.map.latLngToContainerPoint(toLatLng(a.lngLat));
      const pb = this.deps.map.latLngToContainerPoint(toLatLng(b.lngLat));
      const center = L.point(pixel[0], pixel[1]);
      return pa.distanceTo(center) - pb.distanceTo(center);
    })[0] ?? null;
  }

  selectMode(mode: SelectModeType, opts: SelectModeOptions = {}): SelectModeHandle {
    const selected: SelectedFeature[] = [];
    let currentMode = mode;
    let boxOrigin: L.LatLng | undefined;
    let rubber: L.Rectangle | undefined;
    const emit = (): void => opts.onChange?.(selected.map((s) => ({ ...s, feature: { ...s.feature } })));
    const add = (hits: Array<PickedFeature & { lngLat: LngLat }>): void => {
      for (const h of hits) {
        if (selected.some((s) => s.layerId === h.layerId && s.feature === h.feature)) continue;
        selected.push({ feature: h.feature, layerId: h.layerId, geometryType: h.geometryType });
      }
      emit();
    };
    const onClick: L.LeafletMouseEventHandlerFn = (evt) => {
      if (currentMode === 'none' || currentMode === 'box') return;
      const ll = fromLatLng(evt.latlng);
      if (currentMode === 'single') selected.length = 0;
      add(this.pickAtLatLng(ll, opts.layerIds, Number(opts.hitTolerance ?? 12)));
    };
    const onMouseDown: L.LeafletMouseEventHandlerFn = (evt) => {
      if (currentMode !== 'box') return;
      boxOrigin = evt.latlng;
      rubber = L.rectangle(L.latLngBounds(boxOrigin, boxOrigin), { color: '#2563eb', weight: 1, dashArray: '4' }).addTo(this.deps.map);
    };
    const onMouseMove: L.LeafletMouseEventHandlerFn = (evt) => {
      if (currentMode !== 'box' || !boxOrigin || !rubber) return;
      rubber.setBounds(L.latLngBounds(boxOrigin, evt.latlng));
    };
    const onMouseUp: L.LeafletMouseEventHandlerFn = (evt) => {
      if (currentMode !== 'box' || !boxOrigin) return;
      const b = fromLatLngBounds(L.latLngBounds(boxOrigin, evt.latlng));
      rubber?.remove(); rubber = undefined; boxOrigin = undefined;
      selected.length = 0;
      for (const rec of this.deps.getLayerRecords()) {
        if (rec.kind !== 'vector' || !rec.features || !rec.visible) continue;
        if (opts.layerIds && !opts.layerIds.includes(rec.id)) continue;
        for (const f of rec.features) {
          if (this.collectCoords(f.geometry).some(([x, y]) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3])) {
            selected.push({ feature: f, layerId: rec.id, geometryType: f.geometry?.type });
          }
        }
      }
      emit();
    };
    this.deps.map.on('click', onClick);
    this.deps.map.on('mousedown', onMouseDown);
    this.deps.map.on('mousemove', onMouseMove);
    this.deps.map.on('mouseup', onMouseUp);
    return {
      get mode() { return currentMode; },
      getSelected: () => [...selected],
      clear: () => { selected.length = 0; emit(); },
      setMode: (m) => { currentMode = m; },
      destroy: () => {
        this.deps.map.off('click', onClick);
        this.deps.map.off('mousedown', onMouseDown);
        this.deps.map.off('mousemove', onMouseMove);
        this.deps.map.off('mouseup', onMouseUp);
        rubber?.remove();
      },
    };
  }

  // ---------- 绘制 ----------
  private drawPane(): string {
    const name = 'wgsDrawPreview';
    if (!this.deps.map.getPane(name)) {
      const pane = this.deps.map.createPane(name);
      pane.style.zIndex = '705';
      pane.style.pointerEvents = 'none';
    }
    return name;
  }

  draw(opts: DrawOptions = {}): DrawHandle {
    const pane = this.drawPane();
    const features: GeoJsonFeature[] = [];
    const targetId = opts.layerId ?? `draw-${++this.seq}`;
    const layerOpts = { name: opts.name ?? '绘制标绘', style: opts.style };
    if (!this.deps.getLayerRecords().some((r) => r.id === targetId)) {
      if (this.deps.setVectorLayer) this.deps.setVectorLayer(targetId, [], layerOpts);
      else this.deps.addVectorFeatures(targetId, []);
    }
    let activeType: DrawType = opts.type ?? 'point';
    const points: LngLat[] = [];
    let cursor: LngLat | null = null;
    let preview: L.Layer | null = null;
    let vertices: L.Layer[] = [];
    const lineStyle: L.PathOptions = { color: '#2563eb', weight: 2, dashArray: '5 4', pane };
    const fillStyle: L.PathOptions = { color: '#2563eb', weight: 2, fillColor: '#2563eb', fillOpacity: 0.2, pane };

    const clearPreview = (): void => {
      preview?.remove();
      preview = null;
      for (const v of vertices) v.remove();
      vertices = [];
    };
    const reset = (): void => {
      points.length = 0;
      cursor = null;
      clearPreview();
    };
    const renderPreview = (): void => {
      clearPreview();
      if (activeType === 'none') return;
      vertices = points.map((p) => L.circleMarker(toLatLng(p), {
        radius: 4, color: '#2563eb', weight: 2, fillColor: '#fff', fillOpacity: 1, pane,
      }).addTo(this.deps.map));
      const tail: LngLat[] = cursor ? [...points, cursor] : [...points];
      if (tail.length < 2) return;
      if (activeType === 'line' || (activeType === 'polygon' && tail.length < 3)) {
        preview = L.polyline(tail.map(toLatLng), lineStyle).addTo(this.deps.map);
      } else if (activeType === 'polygon') {
        preview = L.polygon(tail.map(toLatLng), fillStyle).addTo(this.deps.map);
      } else if (activeType === 'rectangle') {
        const a = points[0]; const b = cursor ?? tail[tail.length - 1];
        preview = L.rectangle(toLatLngBounds([
          Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]),
        ]), fillStyle).addTo(this.deps.map);
      } else if (activeType === 'circle') {
        const a = points[0]; const b = cursor ?? tail[tail.length - 1];
        // 圆心为首个点击点，半径由第二点决定，与提交的面几何一致
        preview = L.circle(toLatLng(a), { ...fillStyle, radius: haversine(a, b) }).addTo(this.deps.map);
      }
    };
    const persist = (next: GeoJsonFeature[]): void => {
      features.length = 0;
      features.push(...next);
      if (this.deps.setVectorLayer) this.deps.setVectorLayer(targetId, features, layerOpts);
      else for (const f of next) this.deps.addVectorFeatures(targetId, [f]);
    };
    const commit = (geometry: GeoJsonGeometry): void => {
      const feature: GeoJsonFeature = {
        type: 'Feature', id: `draw-${++this.seq}`, properties: {}, geometry,
      };
      persist(opts.singleFeature ? [feature] : [...features, feature]);
      const wkt = stringifyWkt(geometry);
      opts.onDraw?.(feature, wkt);
      opts.onDrawEnd?.(feature, wkt);
      this.deps.bus.emit('draw:feature', { id: opts.id ?? targetId, layerId: targetId, feature, wkt });
      reset();
      if (opts.continuous === false) destroy();
    };
    const samePoint = (a: LngLat, b: LngLat): boolean =>
      Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
    const closedGeometry = (type: 'rectangle' | 'circle', a: LngLat, b: LngLat): GeoJsonGeometry => {
      if (type === 'rectangle') {
        return { type: 'Polygon', coordinates: [[
          [a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]], [a[0], a[1]],
        ]] };
      }
      const radius = haversine(a, b);
      const ring = Array.from({ length: 64 }, (_, i): LngLat => {
        const bearingRad = (i / 64) * 2 * Math.PI;
        const dLat = (radius * Math.cos(bearingRad)) / 111320;
        const dLng = (radius * Math.sin(bearingRad)) / (111320 * Math.max(0.1, Math.cos((a[1] * Math.PI) / 180)));
        return [a[0] + dLng, a[1] + dLat];
      });
      // GeoJSON 面外环必须闭合：首点 == 末点；coordinates 为 ring 的数组
      ring.push([...ring[0]]);
      return { type: 'Polygon', coordinates: [ring] };
    };
    const onClick: L.LeafletMouseEventHandlerFn = (evt) => {
      if (activeType === 'none') return;
      L.DomEvent.stopPropagation(evt);
      const ll = fromLatLng(evt.latlng);
      if (activeType === 'point') {
        commit({ type: 'Point', coordinates: ll });
        return;
      }
      if (activeType === 'rectangle' || activeType === 'circle') {
        if (!points.length) {
          points.push(ll); cursor = ll; renderPreview(); return;
        }
        commit(closedGeometry(activeType, points[0], cursor ?? ll));
        return;
      }
      if (points.length && samePoint(points[points.length - 1], ll)) return;
      points.push(ll);
      cursor = ll;
      renderPreview();
    };
    const onMouseMove: L.LeafletMouseEventHandlerFn = (evt) => {
      if (activeType === 'none' || !points.length) return;
      cursor = fromLatLng(evt.latlng);
      renderPreview();
    };
    const onDblClick: L.LeafletMouseEventHandlerFn = (evt) => {
      L.DomEvent.stopPropagation(evt);
      const arr = [...points];
      while (arr.length > 1 && samePoint(arr[arr.length - 1], arr[arr.length - 2])) arr.pop();
      if (activeType === 'line' && arr.length >= 2) commit({ type: 'LineString', coordinates: arr });
      else if (activeType === 'polygon' && arr.length >= 3) commit({ type: 'Polygon', coordinates: [[...arr, arr[0]]] });
      else reset();
    };
    const destroy = (): void => {
      this.deps.map.off('click', onClick);
      this.deps.map.off('dblclick', onDblClick);
      this.deps.map.off('mousemove', onMouseMove);
      reset();
    };
    this.deps.map.on('click', onClick);
    this.deps.map.on('dblclick', onDblClick);
    this.deps.map.on('mousemove', onMouseMove);
    return {
      id: opts.id ?? `draw-${this.seq}`,
      get type() { return activeType; },
      getType: () => activeType,
      setType: (t) => { activeType = t; reset(); },
      getFeatures: () => [...features],
      toWkt: () => features.map((f) => stringifyWkt(f.geometry)).filter((s): s is string => Boolean(s)),
      undo: () => { features.pop(); persist(features); },
      clear: () => { features.length = 0; persist(features); },
      destroy,
    };
  }

  highlight(id: string, opts: HighlightOptions = {}): HighlightHandle | null {
    const target = this.deps.getLayerRecords()
      .filter((r) => !opts.layerId || r.id === opts.layerId)
      .map((r) => ({ rec: r, feature: r.features?.find((f) => String(f.id) === id || String(f.properties?.id) === id) }))
      .find((x) => x.feature);
    if (!target?.rec?.geojson || !target.feature) return null;
    const matched: Array<{ path: L.Path; prev: L.PathOptions }> = [];
    const color = '#ff4d4f';
    const highlightStyle: L.PathOptions = opts.style
      ? styleToPathOptions(styleResolver.resolve(opts.style, target.feature, this.deps.map.getZoom()))
      : { color, weight: 4, fillColor: color, fillOpacity: 0.35 };
    target.rec.geojson.eachLayer((child) => {
      const p = child as L.Path & { feature?: GeoJsonFeature };
      if (!p.setStyle) return;
      const fid = String(p.feature?.id ?? p.feature?.properties?.id);
      if (fid === id || p.feature === target.feature) {
        matched.push({ path: p, prev: { ...p.options } });
        p.setStyle(highlightStyle);
      }
    });
    const restore = (): void => { for (const { path, prev } of matched) path.setStyle(prev); };
    return {
      id: `highlight-${++this.seq}`,
      featureId: id,
      clear: restore,
      remove: restore,
    };
  }
}
