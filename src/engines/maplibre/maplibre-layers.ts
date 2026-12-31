/**
 * MapLibre 图层管理器：将 SDK LayerDef 与 MapLibre Style Spec 原生 source/layer 一一映射。
 * 所有样式、过滤、缩放区间直接下沉到 GPU；这是 MapLibre 相对 DOM/SVG 引擎的核心差异。
 */

import * as maplibregl from 'maplibre-gl';
import type {
  AutoFitInput, Bounds, GeoJsonFeature, GeoJsonFeatureCollection, LayerDef,
  LayerFilterExpr, LayerGroupHandle, LayerTreeNode, LegendItem,
  StyleInput, StyleRuleFn,
} from '../../types';
import type { LayerBlendMode } from '../../types/analysis';
import { normalizeStyle } from '../../shared/style-resolver';
import { EventBus, featureBounds, nextId, resolveStyle, whenStyleReady } from './maplibre-utils';

type MLMap = maplibregl.Map;

export interface MapLibreLayerRecord {
  id: string;
  name: string;
  type: LayerDef['type'];
  basemap?: boolean;
  visible: boolean;
  opacity: number;
  zIndex: number;
  minZoom?: number;
  maxZoom?: number;
  locked?: boolean;
  extent?: Bounds | null;
  blendMode?: LayerBlendMode;
  legend?: LegendItem[];
  sourceIds: string[];
  layerIds: string[];
  features?: GeoJsonFeatureCollection;
  def: LayerDef;
  /** 注册时各 MapLibre 图层原始 opacity 值/表达式，供图层面板透明度叠加而不破坏原生表达式 */
  baseOpacity?: Map<string, unknown>;
  group?: string;
  onBounds?: (b: Bounds) => void;
  autoFit?: AutoFitInput;
}

export interface MapLibreLayerManagerDeps {
  map: MLMap;
  bus: EventBus;
  onBounds?: (bounds: Bounds) => void;
}

const toKebab = (key: string): string => key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** 各 MapLibre 图层类型对应的透明度 paint 属性 */
const OPACITY_PROPS: Record<string, string> = {
  fill: 'fill-opacity', line: 'line-opacity', circle: 'circle-opacity',
  raster: 'raster-opacity', heatmap: 'heatmap-opacity', symbol: 'text-opacity',
  'fill-extrusion': 'fill-extrusion-opacity', hillshade: 'hillshade-exaggeration',
  'color-relief': 'color-relief-opacity',
};

function captureBaseOpacity(map: MLMap, layerIds: readonly string[]): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const lid of layerIds) {
    const layer = map.getLayer(lid) as unknown as { type?: string } | undefined;
    const prop = layer?.type ? OPACITY_PROPS[layer.type] : undefined;
    if (!prop) continue;
    try {
      const value = map.getPaintProperty(lid, prop as never);
      if (value !== undefined) out.set(lid, value);
    } catch { /* 部分自定义图层不支持读取 paint 属性 */ }
  }
  return out;
}

/** 将图层面板透明度乘到原始值/表达式上，保留 zoom / data 驱动的插值表达式 */
function scaleOpacity(base: unknown, opacity: number): unknown {
  if (opacity >= 1) return base;
  if (typeof base === 'number') return base * opacity;
  if (Array.isArray(base)) return ['*', base, opacity];
  return opacity;
}

/** 将 SDK LayerStyleSpec 映射为 MapLibre paint 属性（表达式直通，无需引擎求值） */
export function styleToPaint(style: StyleInput | StyleRuleFn | undefined, feature?: GeoJsonFeature): Record<string, unknown> {
  const spec = normalizeStyle(resolveStyle(style, feature) as never);
  const paint: Record<string, unknown> = {};
  const skip = new Set(['type', 'visibility', 'minzoom', 'maxzoom', 'slot', 'metadata']);
  for (const [k, v] of Object.entries(spec as unknown as Record<string, unknown>)) {
    if (v === undefined || skip.has(k)) continue;
    paint[toKebab(k)] = v;
  }
  return paint;
}

/** 将 SDK 过滤表达式转为 MapLibre 原生 filter */
export function toMapLibreFilter(expr: LayerFilterExpr | null): unknown[] | undefined {
  if (!expr) return undefined;
  if (Array.isArray(expr)) return expr as unknown[];
  return ['==', ['literal', true], expr];
}

export class MapLibreLayerManager {
  private readonly records = new Map<string, MapLibreLayerRecord>();
  private readonly groups = new Map<string, LayerGroupHandle>();
  private readonly pending: Array<() => void> = [];
  private styleReady = false;
  private order = 0;
  private blendOverlay: {
    ownerId: string; host: HTMLDivElement; map: MLMap; mode: LayerBlendMode; sync: () => void;
  } | null = null;

  constructor(private readonly deps: MapLibreLayerManagerDeps) {
    const flush = (): void => {
      if (this.styleReady || !this.canWriteStyle()) return;
      this.styleReady = true;
      const queue = this.pending.splice(0);
      for (const fn of queue) fn();
    };
    if (this.canWriteStyle()) {
      this.styleReady = true;
    } else {
      this.deps.map.once('style.load', flush);
      this.deps.map.once('load', flush);
      // 地形/大瓦片加载期间 isStyleLoaded() 会持续为 false，用 idle 兜底避免队列挂起
      this.deps.map.once('idle', flush);
    }
  }

  /** 样式 JSON 已具备图层即可安全写入；isStyleLoaded() 会因瓦片未完成而误判为未就绪 */
  private canWriteStyle(): boolean {
    if (this.deps.map.isStyleLoaded()) return true;
    try {
      const style = this.deps.map.getStyle();
      return Boolean(style && style.layers.length > 0);
    } catch {
      return false;
    }
  }

  /** MapLibre 样式异步加载期间排队写入，避免同步注册触发 Style is not done loading */
  private runOnStyle(fn: () => void): void {
    if (this.styleReady || this.canWriteStyle()) {
      this.styleReady = true;
      fn();
      return;
    }
    this.pending.push(fn);
  }

  get(id: string): MapLibreLayerRecord | undefined { return this.records.get(id); }
  getAll(): MapLibreLayerRecord[] { return [...this.records.values()]; }
  getGroup(id: string): LayerGroupHandle | undefined { return this.groups.get(id); }

  /** 订阅图层树变更（供自定义 DOM Marker / 叠加层与图层面板联动），返回取消订阅函数 */
  onLayerChange(cb: (e: { action?: string; id?: string }) => void): () => void {
    const wrapped = (e: unknown): void => cb((e ?? {}) as { action?: string; id?: string });
    this.deps.bus.on('layer:change', wrapped);
    return () => this.deps.bus.off('layer:change', wrapped);
  }

  /** 图层树：分组作为父节点，组内子图层仅出现在 children 中；按 zIndex 升序（自底向顶） */
  getTree(): LayerTreeNode[] {
    const roots: LayerTreeNode[] = [];
    const grouped = new Set<string>();
    const byZ = (a: MapLibreLayerRecord, b: MapLibreLayerRecord): number => a.zIndex - b.zIndex;
    for (const [groupId, handle] of this.groups) {
      const children: LayerTreeNode[] = handle.layerIds
        .map((id) => this.records.get(id))
        .filter((r): r is MapLibreLayerRecord => Boolean(r))
        .sort(byZ)
        .map((r) => ({ id: r.id, name: r.name, visible: r.visible, opacity: r.opacity, locked: r.locked }));
      roots.push({ id: groupId, name: handle.name, visible: children.some((c) => c.visible), opacity: 1, isGroup: true, children });
      handle.layerIds.forEach((id) => grouped.add(id));
    }
    for (const r of [...this.records.values()].sort(byZ)) {
      if (grouped.has(r.id)) continue;
      roots.push({ id: r.id, name: r.name, visible: r.visible, opacity: r.opacity, locked: r.locked });
    }
    return roots;
  }

  /** 锁定图层拒绝显隐/样式/顺序等修改，并发出阻止事件供 UI 提示 */
  private isLocked(id: string): boolean {
    const rec = this.records.get(id);
    if (!rec?.locked) return false;
    this.deps.bus.emit('layer:lock-blocked', { id });
    return true;
  }

  /** 核心注册入口：由引擎或服务层构造好 MapLibre source/layers 后交给管理器托管 */
  register(
    def: LayerDef,
    spec: {
      sources: Array<[string, unknown]>;
      layers: Array<Record<string, unknown>>;
      features?: GeoJsonFeatureCollection;
      legend?: LegendItem[];
      meta?: Record<string, unknown>;
    },
  ): MapLibreLayerRecord {
    const id = def.id || nextId('layer');
    this.remove(id);
    let features = spec.features;
    if (!features) {
      for (const [, source] of spec.sources) {
        const data = (source as { data?: unknown } | undefined)?.data;
        if (data && typeof data === 'object' && (data as { type?: string }).type === 'FeatureCollection') {
          features = data as GeoJsonFeatureCollection;
          break;
        }
      }
    }
    const rec: MapLibreLayerRecord = {
      id,
      name: def.name ?? id,
      type: def.type,
      basemap: def.basemap,
      visible: def.visible !== false,
      opacity: def.opacity ?? 1,
      zIndex: def.zIndex ?? ++this.order,
      minZoom: def.minZoom,
      maxZoom: def.maxZoom,
      extent: def.bounds ?? null,
      legend: def.legend ?? spec.legend,
      sourceIds: spec.sources.map(([sid]) => sid),
      layerIds: spec.layers.map((l) => String(l.id)),
      features,
      def,
      autoFit: def.autoFit,
    };
    this.records.set(id, rec);
    this.runOnStyle(() => {
      if (this.records.get(id) !== rec) return;
      const map = this.deps.map;
      for (const [sourceId, source] of spec.sources) {
        if (map.getSource(sourceId)) map.removeSource(sourceId);
        map.addSource(sourceId, source as never);
      }
      for (const layer of spec.layers) {
        const layerId = String(layer.id);
        if (map.getLayer(layerId)) map.removeLayer(layerId);
        map.addLayer(layer as never);
      }
      rec.baseOpacity = captureBaseOpacity(map, rec.layerIds);
      this.applyRecord(rec);
      this.syncLayerOrder();
    });
    const bounds = rec.extent ?? featureBounds(rec.features?.features ?? []);
    if (!rec.basemap && bounds && def.autoFit !== false) this.deps.onBounds?.(bounds);
    this.deps.bus.emit('layer:add', { id, def });
    this.deps.bus.emit('layer:change', { action: 'add', id });
    return rec;
  }

  /** 为已有 GeoJSON 图层重建其 MapLibre 图层（样式/过滤/数据更新） */
  replaceGeoJson(
    id: string,
    features: GeoJsonFeatureCollection,
    opts: { style?: StyleInput | StyleRuleFn; type?: 'geojson' | 'heatmap' | 'choropleth' | 'cluster' | 'gridstat' | 'hexbin' | 'isoline'; paint?: Record<string, unknown> } = {},
  ): MapLibreLayerRecord | undefined {
    const rec = this.records.get(id);
    if (!rec) return undefined;
    const sourceId = rec.sourceIds[0] ?? `wgs-s-${id}`;
    const map = this.deps.map;
    const style = opts.style ?? rec.def.style;
    this.runOnStyle(() => {
      const src = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(features as never);
      else map.addSource(sourceId, { type: 'geojson', data: features as never });
      // 新几何类型（如从 Polygon 切到 LineString/Point）必须补齐对应渲染层，否则 setData 后无层可绘；
      // 同时移除不再需要的标准层——MapLibre 的 circle 层会渲染 Polygon 顶点，常驻会出现一圈多余圆点
      const spec = buildGeoJsonSpec(id, features, {
        style,
        heatmap: opts.type === 'heatmap' || rec.def.type === 'heatmap',
      });
      const userFilter = rec.def.metadata?._wgsUserFilter as unknown[] | undefined;
      const standard = new Set(spec.layers.map((l) => String(l.id)));
      const prefix = `wgs-l-${id}-`;
      const isManaged = (lid: string): boolean =>
        lid.startsWith(prefix) && /-(heatmap|fill|line|circle)$/.test(lid);
      for (const lid of [...rec.layerIds]) {
        if (!isManaged(lid) || standard.has(lid)) continue;
        if (map.getLayer(lid)) map.removeLayer(lid);
      }
      const managed = spec.layers.map((l) => String(l.id));
      rec.layerIds = [...managed, ...rec.layerIds.filter((lid) => !isManaged(lid))];
      for (const layer of spec.layers) {
        const lid = String(layer.id);
        const composed = composeLayerFilter(String(layer.type), userFilter);
        if (map.getLayer(lid)) {
          // 已有标准层也同步几何基础过滤，避免旧层把 LineString 填充成面
          if (composed) {
            try { map.setFilter(lid, composed as never); } catch { /* 忽略不兼容过滤 */ }
          }
          continue;
        }
        map.addLayer(layer as never);
        if (composed) {
          try { map.setFilter(lid, composed as never); } catch { /* 忽略不兼容过滤 */ }
        }
      }
      if (rec.minZoom !== undefined || rec.maxZoom !== undefined) {
        for (const lid of rec.layerIds) {
          if (map.getLayer(lid)) map.setLayerZoomRange(lid, rec.minZoom ?? 0, rec.maxZoom ?? 24);
        }
      }
      this.applyRecord(rec);
      this.syncLayerOrder();
    });
    rec.features = features;
    if (opts.style) {
      rec.def = { ...rec.def, style: opts.style as StyleInput };
      this.setStyle(id, opts.style);
    }
    return rec;
  }

  remove(id: string): boolean {
    const rec = this.records.get(id);
    if (!rec || this.isLocked(id)) return false;
    const map = this.deps.map;
    for (const lid of rec.layerIds) if (map.getLayer(lid)) map.removeLayer(lid);
    for (const sid of rec.sourceIds) if (map.getSource(sid)) map.removeSource(sid);
    this.records.delete(id);
    for (const [gid, handle] of this.groups) {
      const idx = handle.layerIds.indexOf(id);
      if (idx >= 0) {
        (handle.layerIds as string[]).splice(idx, 1);
        if (!handle.layerIds.length) this.groups.delete(gid);
      }
    }
    this.deps.bus.emit('layer:remove', { id });
    this.deps.bus.emit('layer:change', { action: 'remove', id });
    return true;
  }

  setVisible(id: string, visible: boolean): boolean {
    const rec = this.records.get(id);
    if (!rec || this.isLocked(id)) return false;
    rec.visible = visible;
    this.applyRecord(rec);
    this.deps.bus.emit('layer:visible', { id, visible });
    this.deps.bus.emit('layer:change', { action: 'visible', id });
    return true;
  }

  setOpacity(id: string, opacity: number): boolean {
    const rec = this.records.get(id);
    if (!rec || this.isLocked(id)) return false;
    rec.opacity = Math.max(0, Math.min(1, opacity));
    this.applyRecord(rec);
    this.deps.bus.emit('layer:opacity', { id, opacity: rec.opacity });
    this.deps.bus.emit('layer:change', { action: 'opacity', id });
    return true;
  }

  setStyle(id: string, style: StyleInput | StyleRuleFn): boolean {
    const rec = this.records.get(id);
    if (!rec || this.isLocked(id)) return false;
    const map = this.deps.map;
    const paint = styleToPaint(style, rec.features?.features[0]);
    // 规则函数基于当前要素采样，生成 MapLibre match 表达式，真正下沉到 GPU
    let rulePaint = paint;
    if (typeof style === 'function' && rec.features) {
      const keyed: GeoJsonFeatureCollection = {
        type: 'FeatureCollection',
        features: rec.features.features.map((f, i) => ({
          ...f,
          properties: { ...f.properties, _wgs_rule_key: String(f.id ?? i) },
        })),
      };
      const source = this.deps.map.getSource(rec.sourceIds[0]) as maplibregl.GeoJSONSource | undefined;
      source?.setData(keyed as never);
      rec.features = keyed;
      rulePaint = this.ruleToPaint(style, keyed.features);
    }
    this.runOnStyle(() => {
      for (const lid of rec.layerIds) {
        if (!map.getLayer(lid)) continue;
        const layer = map.getLayer(lid) as unknown as { type?: string };
        const type = layer.type;
        for (const [prop, value] of Object.entries(rulePaint)) {
          if (!isPaintForType(prop, type)) continue;
          try {
            map.setPaintProperty(lid, prop as never, value as never);
            if (type && prop === OPACITY_PROPS[type]) rec.baseOpacity?.set(lid, value);
          } catch { /* 忽略不兼容属性 */ }
        }
      }
    });
    rec.def = { ...rec.def, style: style as StyleInput };
    this.deps.bus.emit('layer:change', { id, style });
    return true;
  }

  /** 按要素采样 StyleRuleFn，生成数据驱动 match 表达式（MapLibre 原生亮点） */
  private ruleToPaint(rule: StyleRuleFn, features: GeoJsonFeature[]): Record<string, unknown> {
    const samples = features.slice(0, 80);
    const keys = new Set<string>();
    const resolved = samples.map((f) => {
      const spec = normalizeStyle(rule(f as never, this.deps.map.getZoom()) as never);
      for (const [k, v] of Object.entries(spec as unknown as Record<string, unknown>)) {
        if (v !== undefined && !['type', 'visibility'].includes(k)) keys.add(toKebab(k));
      }
      return spec as unknown as Record<string, unknown>;
    });
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      // keys 由 toKebab 生成（circle-color），normalizeStyle 返回 camelCase（circleColor）
      const camel = key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
      const values = resolved.map((s) => s[camel] ?? s[key] ?? s[key.replace(/-/g, '')]);
      const fallback = values[0] ?? '#3388ff';
      if (values.every((v) => v === undefined)) continue;
      const unique = [...new Set(values.filter((v) => v !== undefined).map((v) => String(v)))];
      if (unique.length <= 12 && samples.length > 0) {
        const expr: unknown[] = ['match', ['to-string', ['get', '_wgs_rule_key']]];
        values.forEach((v, i) => {
          if (v !== undefined) expr.push(String(samples[i]?.id ?? i), v);
        });
        expr.push(fallback);
        out[key] = expr;
      } else {
        const nums = values.filter((v) => typeof v === 'number') as number[];
        out[key] = nums.length ? nums[0] : fallback;
      }
    }
    return out;
  }

  setFilter(id: string, filter: LayerFilterExpr | null): boolean {
    const rec = this.records.get(id);
    if (!rec || this.isLocked(id)) return false;
    const mlFilter = toMapLibreFilter(filter);
    rec.def.metadata = { ...rec.def.metadata, _wgsUserFilter: mlFilter };
    this.runOnStyle(() => {
      for (const lid of rec.layerIds) {
        const layer = this.deps.map.getLayer(lid) as { type?: string } | undefined;
        if (!layer) continue;
        this.deps.map.setFilter(lid, composeLayerFilter(layer.type, mlFilter) as never);
      }
    });
    this.deps.bus.emit('layer:change', { id, filter });
    return true;
  }

  setZIndex(id: string, zIndex: number): boolean {
    const rec = this.records.get(id);
    if (!rec || this.isLocked(id)) return false;
    rec.zIndex = zIndex;
    this.syncLayerOrder();
    this.deps.bus.emit('layer:change', { id, zIndex });
    return true;
  }

  sortLayers(order: readonly string[]): void {
    order.forEach((id, i) => {
      const rec = this.records.get(id);
      if (rec && !rec.locked) rec.zIndex = i + 1;
    });
    this.syncLayerOrder();
    this.deps.bus.emit('layer:change', { order });
  }

  private syncLayerOrder(): void {
    const map = this.deps.map;
    const sorted = [...this.records.values()].sort((a, b) => a.zIndex - b.zIndex);
    for (const rec of sorted) {
      for (const lid of rec.layerIds) {
        if (map.getLayer(lid)) {
          try { map.moveLayer(lid); } catch { /* 样式未就绪 */ }
        }
      }
    }
  }

  setMinMaxZoom(id: string, min: number, max: number): boolean {
    const rec = this.records.get(id);
    if (!rec || this.isLocked(id)) return false;
    rec.minZoom = min;
    rec.maxZoom = max;
    this.runOnStyle(() => {
      for (const lid of rec.layerIds) {
        if (!this.deps.map.getLayer(lid)) continue;
        this.deps.map.setLayerZoomRange(lid, min, max);
      }
    });
    this.deps.bus.emit('layer:change', { id, minZoom: min, maxZoom: max });
    return true;
  }

  applyZoomRange(zoom: number): void {
    let changed = false;
    for (const rec of this.records.values()) {
      if (rec.minZoom === undefined && rec.maxZoom === undefined) continue;
      const inRange = (rec.minZoom === undefined || zoom >= rec.minZoom) && (rec.maxZoom === undefined || zoom <= rec.maxZoom);
      if (rec.def.metadata?.zoomBound && rec.visible !== inRange) {
        this.setVisible(rec.id, inRange);
        changed = true;
      }
    }
    if (changed) this.deps.bus.emit('layer:change', { action: 'zoom-range', zoom });
  }

  setExtent(id: string, bounds: Bounds | null): boolean {
    const rec = this.records.get(id);
    if (!rec || this.isLocked(id)) return false;
    rec.extent = bounds;
    // MapLibre 原生不支持图层级裁剪，使用 filter 限制几何落在范围内
    if (!rec.layerIds.length) return true;
    if (bounds) {
      const filter = ['within', { type: 'Polygon', coordinates: [[
        [bounds[0], bounds[1]], [bounds[2], bounds[1]], [bounds[2], bounds[3]],
        [bounds[0], bounds[3]], [bounds[0], bounds[1]],
      ]] }];
      rec.def.metadata = { ...rec.def.metadata, _wgsUserFilter: filter };
      this.runOnStyle(() => {
        for (const lid of rec.layerIds) {
          const layer = this.deps.map.getLayer(lid) as { type?: string } | undefined;
          if (layer) this.deps.map.setFilter(lid, composeLayerFilter(layer.type, filter) as never);
        }
      });
    }
    return true;
  }

  layerGroup(name: string, ids: readonly string[]): LayerGroupHandle {
    const id = `group-${nextId('ml')}`;
    const layerIds = [...ids];
    const handle: LayerGroupHandle = {
      id, name, layerIds,
      setVisible: (visible: boolean) => layerIds.forEach((lid) => this.setVisible(lid, visible)),
      setOpacity: (opacity: number) => layerIds.forEach((lid) => this.setOpacity(lid, opacity)),
      addLayer: (lid: string) => {
        if (!layerIds.includes(lid)) layerIds.push(lid);
        const r = this.records.get(lid);
        if (r) r.group = id;
        this.deps.bus.emit('layer:change', { action: 'group' });
      },
      removeLayer: (lid: string) => {
        const i = layerIds.indexOf(lid);
        if (i >= 0) layerIds.splice(i, 1);
        const r = this.records.get(lid);
        if (r?.group === id) delete r.group;
        this.deps.bus.emit('layer:change', { action: 'group' });
      },
      remove: () => { this.groups.delete(id); this.deps.bus.emit('layer:change', { action: 'group' }); },
    };
    this.groups.set(id, handle);
    ids.forEach((lid) => { const r = this.records.get(lid); if (r) r.group = id; });
    return handle;
  }

  private clearBlendOverlay(ownerId?: string): void {
    const b = this.blendOverlay;
    if (!b || (ownerId && b.ownerId !== ownerId)) return;
    const main = this.deps.map;
    main.off('move', b.sync);
    main.off('resize', b.sync);
    b.map.remove();
    b.host.remove();
    this.blendOverlay = null;
  }

  /** MapLibre 仅有一个 WebGL 主画布，直接给主画布设 screen 会让浅色底图一起变白；
   * 因此将目标图层复制到透明的同相机叠加实例，仅对叠加画布施加 CSS 混合模式。 */
  setBlendMode(id: string, mode: LayerBlendMode): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.blendMode = mode;
    if (mode === 'normal') {
      this.clearBlendOverlay(id);
      this.runOnStyle(() => {
        for (const lid of rec.layerIds) {
          if (this.deps.map.getLayer(lid)) this.deps.map.setLayoutProperty(lid, 'visibility', rec.visible ? 'visible' : 'none');
        }
      });
      this.deps.bus.emit('layer:change', { action: 'blend', id, mode });
      return;
    }
    if (this.blendOverlay?.ownerId !== id) this.clearBlendOverlay();
    const main = this.deps.map;
    const style = main.getStyle();
    const layerDefs = (style?.layers ?? []).filter((l) => rec.layerIds.includes(l.id));
    if (!layerDefs.length) return;
    const sourceIds = new Set<string>();
    for (const l of layerDefs) {
      const src = (l as unknown as { source?: string }).source;
      if (src) sourceIds.add(src);
    }
    const sourceDefs = Object.entries(style?.sources ?? {}).filter(([sid]) => sourceIds.has(sid));
    const host = document.createElement('div');
    host.className = 'wgs-ml-blend-host';
    host.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:8;';
    main.getContainer().appendChild(host);
    const c = main.getCenter();
    const overlayMap = new maplibregl.Map({
      container: host,
      style: { version: 8, sources: {}, layers: [] },
      center: [c.lng, c.lat],
      zoom: main.getZoom(),
      bearing: main.getBearing(),
      pitch: main.getPitch(),
      interactive: false,
      attributionControl: false,
    });
    const overlay = { ownerId: id, host, map: overlayMap, mode, sync: () => {} };
    overlay.sync = (): void => {
      if (!overlayMap.isStyleLoaded()) return;
      const cc = main.getCenter();
      overlayMap.jumpTo({ center: [cc.lng, cc.lat], zoom: main.getZoom(), bearing: main.getBearing(), pitch: main.getPitch() });
    };
    main.on('move', overlay.sync);
    main.on('resize', overlay.sync);
    this.blendOverlay = overlay;
    whenStyleReady(overlayMap, () => {
      if (this.blendOverlay !== overlay) return;
      for (const [sid, s] of sourceDefs) overlayMap.addSource(sid, s as never);
      for (const l of layerDefs) overlayMap.addLayer(l as never);
      overlayMap.getCanvas().style.mixBlendMode = overlay.mode;
      overlayMap.resize();
      overlay.sync();
    });
    this.runOnStyle(() => {
      for (const lid of rec.layerIds) if (main.getLayer(lid)) main.setLayoutProperty(lid, 'visibility', 'none');
    });
    this.deps.bus.emit('layer:change', { action: 'blend', id, mode });
  }

  destroy(): void {
    this.clearBlendOverlay();
  }

  applyRecord(rec: MapLibreLayerRecord): void {
    this.runOnStyle(() => {
      const map = this.deps.map;
      for (const lid of rec.layerIds) {
        if (!map.getLayer(lid)) continue;
        const visible = rec.visible && !(rec.blendMode && rec.blendMode !== 'normal');
        map.setLayoutProperty(lid, 'visibility', visible ? 'visible' : 'none');
        const layer = map.getLayer(lid) as unknown as { type?: string };
        const prop = layer.type ? OPACITY_PROPS[layer.type] : undefined;
        if (!prop) continue;
        const base = rec.baseOpacity?.get(lid) ?? Number((rec.def.style as Record<string, unknown> | undefined)?.opacity ?? 1);
        try { map.setPaintProperty(lid, prop as never, scaleOpacity(base, rec.opacity) as never); } catch { /* 部分属性不支持 */ }
      }
    });
  }

  /** 获取某个 SDK 图层下可拾取的 MapLibre layer id 列表 */
  pickableLayerIds(): string[] {
    return [...this.records.values()]
      .filter((r) => r.visible && !r.basemap && !r.type.includes('wms') && !r.type.includes('xyz'))
      .flatMap((r) => r.layerIds);
  }
}

const GEOMETRY_PAINT = new Set([
  'fill-color', 'fill-opacity', 'fill-outline-color', 'fill-pattern', 'fill-antialias',
  'line-color', 'line-width', 'line-opacity', 'line-dasharray', 'line-cap', 'line-join',
  'circle-radius', 'circle-color', 'circle-opacity', 'circle-stroke-color', 'circle-stroke-width',
  'text-field', 'text-color', 'text-size', 'text-halo-color', 'text-halo-width', 'text-font',
  'icon-image', 'icon-size', 'heatmap-weight', 'heatmap-radius', 'heatmap-intensity', 'heatmap-color',
  'fill-extrusion-color', 'fill-extrusion-height', 'fill-extrusion-base', 'fill-extrusion-opacity',
]);

function isPaintForType(prop: string, type?: string): boolean {
  if (type === 'fill') return prop.startsWith('fill-') && !prop.startsWith('fill-extrusion');
  if (type === 'line') return prop.startsWith('line-');
  if (type === 'circle') return prop.startsWith('circle-');
  if (type === 'symbol') return prop.startsWith('text-') || prop.startsWith('icon-');
  if (type === 'heatmap') return prop.startsWith('heatmap-');
  if (type === 'fill-extrusion') return prop.startsWith('fill-extrusion-');
  return GEOMETRY_PAINT.has(prop);
}

const GEOMETRY_BASE_FILTER: Record<string, unknown[]> = {
  // MapLibre 的 fill bucket 会把 LineString 也填充成闭合面，必须限定为面几何
  fill: ['any', ['==', ['geometry-type'], 'Polygon'], ['==', ['geometry-type'], 'MultiPolygon']],
  // line 层同时承载 LineString 与 Polygon 轮廓描边，不做几何类型排他过滤
  circle: ['any', ['==', ['geometry-type'], 'Point'], ['==', ['geometry-type'], 'MultiPoint']],
};

/** 将用户过滤与几何类型基础过滤合并，防止 setFilter/setExtent 覆盖后 fill/circle 层渲染越界几何 */
function composeLayerFilter(type: string | undefined, userFilter: unknown[] | undefined): unknown[] | undefined {
  const base = type ? GEOMETRY_BASE_FILTER[type] : undefined;
  if (base && userFilter) return ['all', base, userFilter];
  return base ?? userFilter;
}

/** 为 GeoJSON 数据构造标准点/线/面三层（共享 source），保留 MapLibre 原生表达式能力 */
export function buildGeoJsonSpec(
  id: string,
  data: GeoJsonFeatureCollection,
  opts: { style?: StyleInput | StyleRuleFn; heatmap?: boolean; label?: string; minZoom?: number; maxZoom?: number; layout?: Record<string, unknown> } = {},
): { sources: Array<[string, unknown]>; layers: Array<Record<string, unknown>>; features: GeoJsonFeatureCollection; legend?: LegendItem[] } {
  const sourceId = `wgs-s-${id}`;
  const layers: Array<Record<string, unknown>> = [];
  const paint = styleToPaint(opts.style);
  const geomTypes = new Set(data.features.map((f) => f.geometry?.type));
  /** 空数据（如绘制图层的初始占位）预建通用渲染层，后续 setData 写入任意几何即可显示 */
  const hasGeom = (match: (t: string | undefined) => boolean | undefined): boolean =>
    data.features.length === 0 || Boolean([...geomTypes].some(match));
  const common = { source: sourceId, minzoom: opts.minZoom ?? 0, maxzoom: opts.maxZoom ?? 24 };

  const pick = (prefix: string, defaults: Record<string, unknown>): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(paint)) if (k.startsWith(prefix)) out[k] = v;
    return { ...defaults, ...out };
  };

  if (opts.heatmap) {
    layers.push({
      id: `wgs-l-${id}-heatmap`, type: 'heatmap', ...common,
      paint: pick('heatmap-', {
        'heatmap-radius': 22, 'heatmap-intensity': 1.2, 'heatmap-opacity': 0.85,
        'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'],
          0, 'rgba(0,0,0,0)', 0.2, '#38bdf8', 0.45, '#22c55e', 0.7, '#f59e0b', 1, '#ef4444'],
      }),
    });
  } else {
    if (hasGeom((t) => t === 'Polygon' || t === 'MultiPolygon')) {
      layers.push({
        id: `wgs-l-${id}-fill`, type: 'fill', ...common,
        // 必须限定几何类型，否则 LineString 也会被 fill 层填充为闭合面
        filter: GEOMETRY_BASE_FILTER.fill,
        paint: pick('fill-', { 'fill-color': '#3b82f6', 'fill-opacity': 0.35 }),
      });
    }
    if (hasGeom((t) => t?.includes('LineString'))) {
      layers.push({
        id: `wgs-l-${id}-line`, type: 'line', ...common,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: pick('line-', { 'line-color': '#2563eb', 'line-width': 3, 'line-opacity': 0.95 }),
      });
    }
    if (hasGeom((t) => t === 'Point' || t === 'MultiPoint')) {
      layers.push({
        id: `wgs-l-${id}-circle`, type: 'circle', ...common,
        // MapLibre 的 circle bucket 会为 Polygon 顶点生成点，必须限定几何类型，避免面边界出现多余圆点
        filter: GEOMETRY_BASE_FILTER.circle,
        paint: pick('circle-', {
          'circle-radius': 7, 'circle-color': '#2563eb', 'circle-opacity': 0.95,
          'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5,
        }),
      });
    }
    if (opts.label || paint['text-field']) {
      layers.push({
        id: `wgs-l-${id}-symbol`, type: 'symbol', ...common,
        layout: { 'text-field': opts.label ?? String(paint['text-field'] ?? ''), 'text-size': Number(paint['text-size'] ?? 12), ...(opts.layout ?? {}) },
        paint: pick('text-', { 'text-color': '#0f172a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 }),
      });
    }
  }
  return { sources: [[sourceId, { type: 'geojson', data: data as never }]], layers, features: data };
}
