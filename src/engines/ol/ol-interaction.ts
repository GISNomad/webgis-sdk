import type OlMap from 'ol/Map';
import type OlView from 'ol/View';
import type BaseLayer from 'ol/layer/Base';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import Feature from 'ol/Feature';
import type Geometry from 'ol/geom/Geometry';
import Point from 'ol/geom/Point';
import MultiPoint from 'ol/geom/MultiPoint';
import { Circle as CircleStyle, Fill, Stroke, Style } from 'ol/style';
import Modify from 'ol/interaction/Modify';
import Translate from 'ol/interaction/Translate';
import Snap from 'ol/interaction/Snap';
import DragBox from 'ol/interaction/DragBox';
import Collection from 'ol/Collection';
import { toLonLat } from 'ol/proj';
import type { FeatureLike } from 'ol/Feature';

import { SdkError, type GeoJsonFeature, type LngLat } from '../../types';
import type {
  ContextMenuEvent,
  ContextMenuHandle,
  ContextMenuItem,
  ContextMenuOptions,
  EditFeatureHandle,
  EditFeatureOptions,
  SelectModeHandle,
  SelectModeOptions,
  SelectModeType,
  SelectedFeature,
  SnapHandle,
  SnapOptions,
  TooltipHandle,
  TooltipOptions,
} from '../../types/interaction';
import type { PickedFeature } from '../../types/data';
import type { StyleInput } from '../../types/style';
import { geoJsonToOlGeometry, olFeatureToGeoJson, olGeometryToGeoJson } from './ol-analysis';

/** 控制器所需的最小引擎宿主接口 */
export interface InteractionHost {
  readonly map: OlMap;
  readonly view: OlView;
  emit(event: string, payload?: unknown): void;
  styleForSpec(spec?: StyleInput): (feature: FeatureLike | undefined, resolution: number) => Style | Style[];
  resolveLayerId(layer: BaseLayer): string | undefined;
  getVectorSources(layerIds?: readonly string[]): Array<{ id: string; source: VectorSource<Feature<Geometry>> }>;
  findFeatureById(id: string, layerId?: string): { feature: Feature<Geometry>; layerId: string } | null;
  registerRawLayer(id: string, layer: BaseLayer): void;
  getRawLayer(id: string): BaseLayer | undefined;
}

let seq = 0;
const nextId = (prefix: string, custom?: string) => custom ?? `${prefix}-${++seq}`;

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c] ?? c));
}

function viewportOf(host: InteractionHost): HTMLElement {
  return host.map.getViewport() ?? host.map.getTargetElement() ?? document.body;
}

function pickAtPixel(host: InteractionHost, pixel: [number, number], opts: {
  layerIds?: readonly string[];
  hitTolerance?: number;
} = {}): PickedFeature | null {
  const allowed = opts.layerIds ? new Set(opts.layerIds.map(String)) : null;
  return host.map.forEachFeatureAtPixel<PickedFeature | undefined>(
    pixel,
    (feature, layer) => {
      const layerId = host.resolveLayerId(layer as BaseLayer);
      if (allowed && (!layerId || !allowed.has(layerId))) return undefined;
      const geom = feature.getGeometry();
      return {
        feature: olFeatureToGeoJson(feature),
        layerId,
        geometryType: geom?.getType(),
        pixel: [pixel[0], pixel[1]],
      };
    },
    { hitTolerance: opts.hitTolerance ?? 0 },
  ) ?? null;
}

function geomCoordinates(geom: Geometry): number[][][] {
  const gj = olGeometryToGeoJson(geom);
  const out: number[][][] = [];
  const collect = (coords: unknown, depth: number) => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      out.push([coords as number[]]);
      return;
    }
    if (depth >= 3) return;
    for (const item of coords) collect(item, depth + 1);
  };
  if (gj.coordinates) collect(gj.coordinates, 0);
  return out.filter((g) => g.length > 0);
}

/** 从 LineString / Polygon 环中删除距离像素最近的顶点，返回是否删除成功 */
function removeNearestVertex(geom: Geometry, pixel: [number, number], map: OlMap): boolean {
  const gj = olGeometryToGeoJson(geom);
  const toPixel = (coord: number[]) => {
    const p = map.getPixelFromCoordinate(coord);
    return p ? ([p[0], p[1]] as [number, number]) : null;
  };
  const dist = (a: [number, number]) => Math.hypot(a[0] - pixel[0], a[1] - pixel[1]);
  const walk = (coords: unknown): boolean => {
    if (!Array.isArray(coords) || typeof coords[0] !== 'object' || !coords[0]) return false;
    let best: { ringIdx: number; ptIdx: number; d: number } | null = null;
    for (let r = 0; r < coords.length; r++) {
      const ring = coords[r];
      if (!Array.isArray(ring)) continue;
      const minLen = gj.type === 'Polygon' || gj.type === 'MultiPolygon' ? 4 : 2;
      if (ring.length <= minLen) continue;
      for (let i = 0; i < ring.length; i++) {
        const p = toPixel(ring[i] as number[]);
        if (!p) continue;
        const d = dist(p);
        if (d <= 12 && (!best || d < best.d)) best = { ringIdx: r, ptIdx: i, d };
      }
    }
    if (!best) return false;
    (coords[best.ringIdx] as number[][]).splice(best.ptIdx, 1);
    return true;
  };
  let changed = false;
  if (gj.type === 'LineString' || gj.type === 'Polygon') changed = walk(gj.coordinates);
  else if (gj.type === 'MultiLineString' || gj.type === 'MultiPolygon') {
    for (const part of gj.coordinates as unknown[]) changed = walk(part) || changed;
  }
  if (changed) (geom as unknown as { setCoordinates(c: unknown): void }).setCoordinates(gj.coordinates);
  return changed;
}

export class OlInteractionController {
  private host: InteractionHost;
  private tooltip: TooltipHandle | null = null;
  private contextMenu: ContextMenuHandle | null = null;
  private select: SelectModeHandle | null = null;
  private edits = new Map<string, EditFeatureHandle>();
  private snap: SnapHandle | null = null;
  private destroyed = false;

  constructor(host: InteractionHost) {
    this.host = host;
  }

  private onMap(type: string, cb: (e: unknown) => void): void {
    (this.host.map as unknown as { on: (t: string, fn: (e: unknown) => void) => void }).on(type, cb);
  }

  private offMap(type: string, cb: (e: unknown) => void): void {
    (this.host.map as unknown as { un: (t: string, fn: (e: unknown) => void) => void }).un(type, cb);
  }

 /** 悬停提示 */
  hoverTooltip(opts: TooltipOptions = {}): TooltipHandle {
    this.tooltip?.destroy();
    const el = document.createElement('div');
    el.className = 'wgs-tooltip';
    if (opts.className) el.classList.add(opts.className);
    el.style.display = 'none';
    viewportOf(this.host).appendChild(el);
    let cfg: TooltipOptions = { delay: 80, offset: [12, 12], ...opts };
    let timer: ReturnType<typeof setTimeout> | null = null;
    let visible = false;

    const show = (hit: PickedFeature, pixel: [number, number]) => {
      const props = (hit.feature.properties ?? {}) as Record<string, unknown>;
      let html: string;
      if (cfg.formatter) {
        html = cfg.formatter(hit);
      } else if (cfg.title) {
        html = typeof cfg.title === 'function'
          ? cfg.title(props)
          : cfg.title.replace(/\{([^}]+)\}/g, (_, key: string) => {
            const v = String(props[key.trim()] ?? '');
            return cfg.html ? v : escapeHtml(v);
          });
      } else {
        html = Object.entries(props)
          .map(([k, v]) => `<div><b>${escapeHtml(k)}</b>: ${escapeHtml(String(v ?? ''))}</div>`)
          .join('');
      }
      el.innerHTML = html;
      const [ox, oy] = cfg.offset ?? [12, 12];
      el.style.left = `${pixel[0] + ox}px`;
      el.style.top = `${pixel[1] + oy}px`;
      el.style.display = 'block';
      visible = true;
    };
    const hide = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      el.style.display = 'none';
      visible = false;
    };
    const onMove = (e: unknown) => {
      const ev = e as { pixel?: number[]; coordinate?: number[] };
      if (!ev.pixel) return;
      const pixel: [number, number] = [ev.pixel[0], ev.pixel[1]];
      const hit = pickAtPixel(this.host, pixel, { layerIds: cfg.layerIds, hitTolerance: cfg.hitTolerance });
      if (!hit) { hide(); return; }
      if (timer) clearTimeout(timer);
      const delay = Math.max(0, cfg.delay ?? 80);
      if (delay === 0) show(hit, pixel);
      else timer = setTimeout(() => { if (!this.destroyed) show(hit, pixel); }, delay);
    };
    this.onMap('pointermove', onMove);
    this.onMap('pointerleave', hide);

    const id = nextId('tooltip', opts.id);
    const handle: TooltipHandle = {
      id,
      update(next) {
        cfg = { ...cfg, ...next };
        if (next.className) el.className = `wgs-tooltip ${next.className}`;
        if (!visible) return;
      },
      hide,
      destroy: () => {
        if (timer) clearTimeout(timer);
        this.offMap('pointermove', onMove);
        this.offMap('pointerleave', hide);
        el.remove();
        if (this.tooltip === handle) this.tooltip = null;
      },
    };
    this.tooltip = handle;
    return handle;
  }

 /** 右键菜单 */
  addContextMenu(items: ContextMenuItem[], opts: ContextMenuOptions = {}): ContextMenuHandle {
    this.contextMenu?.destroy();
    const el = document.createElement('div');
    el.className = `wgs-context-menu${opts.className ? ` ${opts.className}` : ''}`;
    if (opts.width) el.style.width = `${opts.width}px`;
    el.style.display = 'none';
    viewportOf(this.host).appendChild(el);
    let currentItems = [...items];
    let lastCtx: ContextMenuEvent | null = null;

    const hide = () => { el.style.display = 'none'; };
    const render = (ctx: ContextMenuEvent) => {
      lastCtx = ctx;
      el.innerHTML = '';
      for (const item of currentItems) {
        if (item.divider) {
          const hr = document.createElement('div');
          hr.className = 'wgs-context-divider';
          el.appendChild(hr);
          continue;
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wgs-context-item';
        btn.textContent = `${item.icon ? `${item.icon} ` : ''}${item.label}`;
        btn.disabled = Boolean(item.disabled);
        if (!btn.disabled) {
          btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            hide();
            item.onClick?.(ctx);
          });
        }
        el.appendChild(btn);
      }
      const vp = viewportOf(this.host);
      const rect = vp.getBoundingClientRect();
      const maxX = Math.max(0, rect.width - (el.offsetWidth || 180) - 4);
      const maxY = Math.max(0, rect.height - (el.offsetHeight || 140) - 4);
      el.style.left = `${Math.min(ctx.pixel[0], maxX)}px`;
      el.style.top = `${Math.min(ctx.pixel[1], maxY)}px`;
      el.style.display = 'block';
    };
    const onContext = (ev: MouseEvent) => {
      ev.preventDefault();
      const pixel = this.host.map.getEventPixel(ev) as [number, number];
      const coord = this.host.map.getCoordinateFromPixel(pixel);
      const lngLat = (coord ? toLonLat(coord) : [0, 0]) as LngLat;
      const hit = pickAtPixel(this.host, pixel, { hitTolerance: 4 });
      render({ lngLat, pixel, originalEvent: ev, feature: hit });
    };
    const onDown = (ev: MouseEvent) => {
      if (!el.contains(ev.target as Node)) hide();
    };
    const vp = viewportOf(this.host);
    vp.addEventListener('contextmenu', onContext);
    document.addEventListener('pointerdown', onDown);

    const id = nextId('contextmenu', opts.id);
    const handle: ContextMenuHandle = {
      id,
      show(pixel, ctx) {
        const event: ContextMenuEvent = {
          lngLat: ctx?.lngLat ?? [0, 0],
          pixel,
          originalEvent: ctx?.originalEvent,
          feature: ctx?.feature ?? null,
        };
        render(event);
      },
      hide,
      update(nextItems, nextOpts) {
        currentItems = [...nextItems];
        if (nextOpts?.className) el.className = `wgs-context-menu ${nextOpts.className}`;
        if (nextOpts?.width) el.style.width = `${nextOpts.width}px`;
        if (lastCtx) render(lastCtx);
      },
      destroy: () => {
        vp.removeEventListener('contextmenu', onContext);
        document.removeEventListener('pointerdown', onDown);
        el.remove();
        if (this.contextMenu === handle) this.contextMenu = null;
      },
    };
    this.contextMenu = handle;
    return handle;
  }

 /** 选择模式 */
  selectMode(mode: SelectModeType, opts: SelectModeOptions = {}): SelectModeHandle {
    if (this.select) {
      this.select.destroy();
      this.select = null;
    }
    const layerId = nextId('selection');
    const source = new VectorSource<Feature<Geometry>>();
    const style = this.host.styleForSpec(opts.style ?? {
      fill: { color: 'rgba(59, 130, 246, 0.25)', outlineColor: '#2563eb' },
      stroke: { color: '#2563eb', width: 3 },
      point: { color: '#2563eb', radius: 8, strokeColor: '#ffffff', strokeWidth: 2 },
    });
    const layer = new VectorLayer({ source, style: style as never, zIndex: 9998 });
    layer.set('id', layerId);
    this.host.registerRawLayer(layerId, layer);

    let currentMode: SelectModeType = mode;
    let selected: SelectedFeature[] = [];
    const allowed = opts.layerIds ? new Set(opts.layerIds.map(String)) : null;
    const listeners: Array<() => void> = [];

    const notify = () => {
      const payload = [...selected];
      this.host.emit('selectchange', { mode: currentMode, selected: payload });
      opts.onChange?.(payload);
    };
    const syncLayer = () => {
      source.clear();
      for (const item of selected) {
        if (!item.feature.geometry) continue;
        const g = geoJsonToOlGeometry(item.feature.geometry);
        const f = new Feature({ geometry: g });
        if (item.feature.id !== undefined) f.setId(item.feature.id);
        source.addFeature(f);
      }
      this.host.map.render();
    };
    const setSelected = (next: SelectedFeature[]) => {
      selected = next;
      syncLayer();
      notify();
    };
    const addHit = (hit: PickedFeature | null, append: boolean) => {
      if (!hit) { if (!append && selected.length) setSelected([]); return; }
      const entry: SelectedFeature = {
        feature: hit.feature,
        layerId: hit.layerId,
        geometryType: hit.geometryType,
      };
      const exists = selected.some((s) =>
        String(s.feature.id ?? '') === String(entry.feature.id ?? '') &&
        s.layerId === entry.layerId);
      if (currentMode === 'single' || !append) {
        setSelected([entry]);
      } else if (exists) {
        setSelected(selected.filter((s) =>
          !(String(s.feature.id ?? '') === String(entry.feature.id ?? '') && s.layerId === entry.layerId)));
      } else {
        setSelected([...selected, entry]);
      }
    };

    let box: DragBox | null = null;
    const clearModeListeners = () => {
      listeners.forEach((off) => off());
      listeners.length = 0;
      if (box) { this.host.map.removeInteraction(box); box = null; }
    };
    const bindMode = (m: SelectModeType) => {
      clearModeListeners();
      currentMode = m;
      if (m === 'single' || m === 'multi') {
        const onClick = (e: unknown) => {
          const ev = e as { pixel?: number[]; originalEvent?: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean } };
          if (!ev.pixel) return;
          const hit = pickAtPixel(this.host, [ev.pixel[0], ev.pixel[1]], {
            layerIds: opts.layerIds,
            hitTolerance: opts.hitTolerance ?? 4,
          });
          const append = m === 'multi' && Boolean(ev.originalEvent?.shiftKey || ev.originalEvent?.ctrlKey || ev.originalEvent?.metaKey);
          if (allowed && hit?.layerId && !allowed.has(hit.layerId)) return;
          addHit(hit, append);
        };
        this.onMap('singleclick', onClick);
        listeners.push(() => this.offMap('singleclick', onClick));
      } else if (m === 'box') {
        box = new DragBox({ condition: (e) => !e.originalEvent?.altKey });
        box.on('boxend', () => {
          if (!box) return;
          const extent = box.getGeometry().getExtent();
          const results: SelectedFeature[] = [];
          for (const { id, source: src } of this.host.getVectorSources(opts.layerIds)) {
            if (id === layerId) continue;
            src.forEachFeatureInExtent(extent, (f) => {
              const geom = f.getGeometry();
              results.push({
                feature: olFeatureToGeoJson(f),
                layerId: id,
                geometryType: geom?.getType(),
              });
            });
          }
          setSelected(results);
        });
        this.host.map.addInteraction(box);
      }
    };
    bindMode(mode);

    const handle: SelectModeHandle = {
      get mode() { return currentMode; },
      getSelected: () => [...selected],
      clear: () => setSelected([]),
      setMode: (m) => {
        if (m === currentMode) return;
        bindMode(m);
        this.host.emit('selectchange', { mode: currentMode, selected: [...selected] });
      },
      destroy: () => {
        clearModeListeners();
        this.host.map.removeLayer(layer);
        const rec = (this.host as unknown as { records?: Map<string, unknown> }).records;
        rec?.delete(layerId);
        this.host.emit('selectchange', { mode: 'none', selected: [] });
        if (this.select === handle) this.select = null;
      },
    };
    this.select = handle;
    return handle;
  }

 /** 要素编辑（顶点拖拽 / 平移 / 双击删点） */
  editFeature(id: string, opts: EditFeatureOptions = {}): EditFeatureHandle {
    const target = this.host.findFeatureById(id, opts.layerId);
    if (!target) throw new SdkError('INVALID_CONFIG', `要素不存在：${id}`);
    const originalGeom = target.feature.getGeometry();
    if (!originalGeom) throw new SdkError('INVALID_CONFIG', `要素几何为空：${id}`);

    const editLayerId = nextId('edit');
    const editSource = new VectorSource<Feature<Geometry>>();
    const clone = new Feature({ geometry: originalGeom.clone() });
    clone.setId(target.feature.getId());
    editSource.addFeature(clone);

    const vertexRadius = opts.vertexRadius ?? 6;
    const editStyle = this.host.styleForSpec(opts.style ?? {
      type: 'line',
      lineColor: '#f59e0b',
      lineWidth: 3,
    }) as (f: unknown, r: number) => unknown[];
    const overlay = new VectorLayer({
      source: editSource,
      zIndex: 10000,
      style: (feature, resolution) => {
        const base = editStyle(feature, resolution) as Style[];
        const g = (feature as Feature<Geometry>).getGeometry();
        if (!g) return base;
        const pts = geomCoordinates(g);
        const vertices = pts.flat();
        if (!vertices.length) return base;
        const vertexStyle = new Style({
          image: new CircleStyle({
            radius: vertexRadius,
            fill: new Fill({ color: '#ffffff' }),
            stroke: new Stroke({ color: '#ea580c', width: 2 }),
          }),
          geometry: new MultiPoint(vertices.map((c) => this.host.view.getProjection().getUnits() === 'm' ? c : c)),
        });
        return [...(Array.isArray(base) ? base : [base]), vertexStyle];
      },
    });
    overlay.set('id', editLayerId);
    this.host.registerRawLayer(editLayerId, overlay);

    // Modify 与 Translate 默认都会响应普通左键拖动；拆分按键条件避免互相抢占：
    // 直接拖动 = 编辑顶点，按住 Shift 拖动 = 整体平移
    const isShift = (e: { originalEvent?: Event | null }) =>
      Boolean((e.originalEvent as MouseEvent | undefined)?.shiftKey);
    const allowTranslate = opts.allowTranslate !== false;
    const modify = new Modify({
      source: editSource,
      pixelTolerance: 10,
      condition: allowTranslate ? (e) => !isShift(e) : undefined,
    });
    const features = new Collection<Feature<Geometry>>([clone]);
    const translate = allowTranslate ? new Translate({ features, condition: isShift }) : null;
    this.host.map.addInteraction(modify);
    if (translate) this.host.map.addInteraction(translate);

    let active = true;
    const emitGeometry = () => {
      const g = clone.getGeometry();
      if (g) opts.onGeometryChange?.(olGeometryToGeoJson(g));
    };
    const onModifyEnd = () => emitGeometry();
    const onTranslateEnd = () => emitGeometry();
    modify.on('modifyend', onModifyEnd);
    translate?.on('translateend', onTranslateEnd);
    const onDblClick = (e: unknown) => {
      if (opts.allowRemoveVertex === false) return;
      const ev = e as { pixel?: number[] };
      const g = clone.getGeometry();
      if (!ev.pixel || !g) return;
      if (removeNearestVertex(g, [ev.pixel[0], ev.pixel[1]], this.host.map)) emitGeometry();
    };
    if (opts.allowRemoveVertex !== false) this.onMap('dblclick', onDblClick);

    const cleanup = () => {
      clone.setGeometry(undefined);
      this.host.map.removeInteraction(modify);
      if (translate) this.host.map.removeInteraction(translate);
      if (opts.allowRemoveVertex !== false) this.offMap('dblclick', onDblClick);
      this.host.map.removeLayer(overlay);
      const rec = (this.host as unknown as { records?: Map<string, unknown> }).records;
      rec?.delete(editLayerId);
      active = false;
    };
    const resultFeature = (): GeoJsonFeature | null => {
      const g = clone.getGeometry();
      if (!g) return null;
      return { ...olFeatureToGeoJson(clone), geometry: olGeometryToGeoJson(g) };
    };

    const handle: EditFeatureHandle = {
      id: nextId('edit-handle', opts.id),
      getGeometry: () => {
        const g = clone.getGeometry();
        return g ? olGeometryToGeoJson(g) : null;
      },
      commit: () => {
        if (!active) return null;
        const g = clone.getGeometry();
        let out: GeoJsonFeature | null = null;
        if (g) {
          target.feature.setGeometry(g.clone());
          out = resultFeature();
          opts.onComplete?.(out!);
          this.host.emit('featurechange', { id, layerId: target.layerId, feature: out });
        }
        cleanup();
        this.edits.delete(id);
        return out;
      },
      cancel: () => {
        if (!active) return;
        cleanup();
        opts.onCancel?.();
        this.edits.delete(id);
      },
      destroy: () => handle.cancel(),
    };
    this.edits.delete(id);
    this.edits.set(id, handle);
    return handle;
  }

 /** 捕捉吸附 */
  snapToFeature(opts: SnapOptions = {}): SnapHandle {
    this.snap?.destroy();
    const source = new VectorSource<Feature<Geometry>>();
    const allowed = opts.layerIds ? new Set(opts.layerIds.map(String)) : null;
    for (const { id, source: src } of this.host.getVectorSources()) {
      if (allowed && !allowed.has(id)) continue;
      src.getFeatures().forEach((f) => { if (f.getGeometry()) source.addFeature(f); });
    }
    let snapCfg: SnapOptions = { pixelTolerance: 10, type: 'vertex,edge', ...opts };
    const makeSnap = (cfg: SnapOptions) => new Snap({
      source,
      pixelTolerance: cfg.pixelTolerance ?? 10,
      vertex: cfg.type !== 'edge',
      edge: cfg.type !== 'vertex',
    });
    const snap = makeSnap(snapCfg);
    const indicatorId = nextId('snap-indicator');
    const indicatorSource = new VectorSource<Feature<Geometry>>();
    const indicator = new VectorLayer({
      source: indicatorSource,
      zIndex: 10001,
      style: this.host.styleForSpec(opts.style ?? {
        type: 'circle',
        circleRadius: 7,
        circleColor: 'rgba(16, 185, 129, 0.35)',
        circleStrokeColor: '#059669',
        circleStrokeWidth: 2,
      }) as never,
    });
    indicator.set('id', indicatorId);
    this.host.registerRawLayer(indicatorId, indicator);
    this.host.map.addInteraction(snap);

    const onSnap = (e: unknown) => {
      const coord = (e as { coordinate?: number[] }).coordinate;
      indicatorSource.clear();
      if (coord) indicatorSource.addFeature(new Feature({ geometry: new Point(coord) }));
      this.host.map.render();
    };
    snap.on('snap', onSnap);

    let enabled = opts.enabled !== false;
    let activeSnap: Snap = snap;
    snap.setActive(enabled);
    const id = nextId('snap', opts.id);
    const handle: SnapHandle = {
      id,
      enable: () => { enabled = true; activeSnap.setActive(true); },
      disable: () => { enabled = false; activeSnap.setActive(false); indicatorSource.clear(); },
      update: (next) => {
        if (next.pixelTolerance !== undefined || next.type !== undefined) {
          this.host.map.removeInteraction(activeSnap);
          snapCfg = { ...snapCfg, ...next };
          activeSnap = makeSnap(snapCfg);
          activeSnap.setActive(enabled);
          activeSnap.on('snap', onSnap);
          this.host.map.addInteraction(activeSnap);
        }
        if (next.enabled !== undefined) {
          enabled = next.enabled;
          activeSnap.setActive(enabled);
        }
      },
      destroy: () => {
        this.host.map.removeInteraction(activeSnap);
        this.host.map.removeLayer(indicator);
        const rec = (this.host as unknown as { records?: Map<string, unknown> }).records;
        rec?.delete(indicatorId);
        source.clear();
        indicatorSource.clear();
        if (this.snap === handle) this.snap = null;
      },
    };
    return handle;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.tooltip?.destroy();
    this.contextMenu?.destroy();
    this.select?.destroy();
    for (const h of [...this.edits.values()]) h.destroy();
    this.snap?.destroy();
  }
}
