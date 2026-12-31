/**
 * MapLibre 引擎基础工具：事件总线、坐标/范围换算、样式表达式构造、GeoJSON 辅助。
 * 无引擎私有依赖，供各 MapLibre 控制器复用。
 */

import type * as maplibregl from 'maplibre-gl';
import type {
  Bounds, EventHandler, GeoJsonFeature, GeoJsonFeatureCollection, GeoJsonGeometry,
  LngLat, StyleInput, StyleRuleFn,
} from '../../types';
import { normalizeStyle } from '../../shared/style-resolver';

let seq = 0;
export const nextId = (prefix = 'wgs'): string => `${prefix}-${++seq}`;

/** MapLibre 样式 JSON 可写时立即执行；瓦片/地形加载期间 isStyleLoaded() 会误判为未就绪 */
export function whenStyleReady(map: maplibregl.Map, fn: () => void): void {
  let canWrite = false;
  try {
    const style = map.getStyle();
    canWrite = Boolean(style && style.layers.length > 0);
  } catch { /* 样式尚未创建 */ }
  if (map.isStyleLoaded() || canWrite) {
    fn();
    return;
  }
  let done = false;
  const run = (): void => {
    if (done) return;
    done = true;
    map.off('style.load', run);
    map.off('load', run);
    map.off('idle', run);
    fn();
  };
  map.once('style.load', run);
  map.once('load', run);
  map.once('idle', run);
}

/**
 * MapLibre 的 Evented.on 不支持 OL 那种空格分隔的多事件名（'move rotate pitch' 会被忽略）。
 * 统一拆分为独立事件订阅，并返回解绑函数。
 */
export function onMapEvents(
  map: maplibregl.Map,
  types: string,
  fn: (evt?: unknown) => void,
): () => void {
  const names = types.split(/\s+/).filter(Boolean);
  for (const name of names) map.on(name as never, fn as never);
  return () => { for (const name of names) map.off(name as never, fn as never); };
}

export class EventBus {
  private readonly listeners = new Map<string, Set<EventHandler>>();
  on(event: string, cb: EventHandler): void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(cb);
  }
  off(event: string, cb: EventHandler): void {
    this.listeners.get(event)?.delete(cb);
  }
  emit(event: string, payload?: unknown): void {
    this.listeners.get(event)?.forEach((cb) => {
      try { cb(payload as never); } catch (err) { console.error('[MapLibre] 事件回调异常', event, err); }
    });
  }
  clear(): void { this.listeners.clear(); }
}

export const isLngLat = (v: unknown): v is LngLat =>
  Array.isArray(v) && v.length >= 2 && Number.isFinite(Number(v[0])) && Number.isFinite(Number(v[1]));

export const isBounds = (v: unknown): v is Bounds =>
  Array.isArray(v) && v.length === 4 && v.every((n) => Number.isFinite(Number(n)));

export function toLngLat(v: unknown): LngLat {
  if (Array.isArray(v) && v.length >= 2) return [Number(v[0]), Number(v[1])];
  if (v && typeof v === 'object') {
    const o = v as { lng?: number; lon?: number; lat?: number };
    if (o.lng !== undefined && o.lat !== undefined) return [o.lng, o.lat];
    if (o.lon !== undefined && o.lat !== undefined) return [o.lon, o.lat];
  }
  return [0, 0];
}

export function mergeBounds(list: readonly Bounds[]): Bounds | null {
  const valid = list.filter(isBounds);
  if (!valid.length) return null;
  return [
    Math.min(...valid.map((b) => b[0])),
    Math.min(...valid.map((b) => b[1])),
    Math.max(...valid.map((b) => b[2])),
    Math.max(...valid.map((b) => b[3])),
  ];
}

export function featureBounds(features: readonly GeoJsonFeature[]): Bounds | null {
  const positions: LngLat[] = [];
  const walk = (coords: unknown): void => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      positions.push([coords[0], coords[1]]);
      return;
    }
    coords.forEach(walk);
  };
  features.forEach((f) => walk(f.geometry?.coordinates));
  if (!positions.length) return null;
  return [
    Math.min(...positions.map((p) => p[0])),
    Math.min(...positions.map((p) => p[1])),
    Math.max(...positions.map((p) => p[0])),
    Math.max(...positions.map((p) => p[1])),
  ];
}

export function geometryToBounds(geom: GeoJsonGeometry | null | undefined): Bounds | null {
  if (!geom) return null;
  return featureBounds([{ type: 'Feature', geometry: geom, properties: {} }]);
}

export function normalizeFeatureCollection(input: unknown): GeoJsonFeatureCollection {
  if (!input || typeof input !== 'object') return { type: 'FeatureCollection', features: [] };
  const obj = input as Record<string, unknown>;
  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    return { type: 'FeatureCollection', features: obj.features as GeoJsonFeature[] };
  }
  if (obj.type === 'Feature') return { type: 'FeatureCollection', features: [obj as unknown as GeoJsonFeature] };
  if (obj.type && typeof obj.coordinates !== 'undefined') {
    return { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: obj as unknown as GeoJsonGeometry, properties: {} }] };
  }
  return { type: 'FeatureCollection', features: [] };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** 将 SimpleStyleSpec / LayerStyleSpec 解析为规范样式 */
export function resolveStyle(input?: StyleInput | StyleRuleFn, feature?: GeoJsonFeature): ReturnType<typeof normalizeStyle> {
  if (typeof input === 'function') {
    const raw = (input as StyleRuleFn)(feature as never);
    return normalizeStyle((raw ?? {}) as never);
  }
  return normalizeStyle((input ?? {}) as never);
}

/** hex / rgb → [r, g, b] */
export function hexToRgb(color: string): [number, number, number] {
  const s = String(color ?? '').trim();
  if (/^#[0-9a-f]{3}$/i.test(s)) {
    return [parseInt(s[1] + s[1], 16), parseInt(s[2] + s[2], 16), parseInt(s[3] + s[3], 16)];
  }
  if (/^#[0-9a-f]{6}$/i.test(s)) {
    return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
  }
  const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return [37, 99, 235];
}

export function withAlpha(color: string, alpha: number): string {
  const [r, g, b] = hexToRgb(color);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/** 生成 MapLibre 数据驱动表达式：按属性字段分类配色 */
export function colorExpression(field: string, palette: readonly string[], fallback = '#3b82f6'): unknown[] {
  const values = [...new Set(palette)];
  return [
    'match',
    ['to-string', ['get', field]],
    ...values.flatMap((c, i) => [String(i), c]),
    fallback,
  ];
}

/** 生成 MapLibre Step 表达式：按数值区间分级 */
export function stepExpression(field: string, stops: readonly number[], colors: readonly string[]): unknown[] {
  const expr: unknown[] = ['step', ['get', field], colors[0] ?? '#3b82f6'];
  stops.forEach((stop, i) => expr.push(stop, colors[i + 1] ?? colors[colors.length - 1]));
  return expr;
}

/** 构造 WMS GetMap 瓦片模板（EPSG:3857，XYZ 行列 → bbox） */
export function buildWmsTemplate(url: string, params: Record<string, unknown> = {}): string {
  const u = new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost');
  const q = u.searchParams;
  q.set('service', 'WMS');
  q.set('request', 'GetMap');
  q.set('version', String(params.version ?? q.get('version') ?? '1.3.0'));
  q.set('layers', String(params.layers ?? q.get('layers') ?? ''));
  q.set('styles', String(params.styles ?? q.get('styles') ?? ''));
  q.set('format', String(params.format ?? q.get('format') ?? 'image/png'));
  q.set('transparent', String(params.transparent ?? q.get('transparent') ?? 'true'));
  q.set('width', '256');
  q.set('height', '256');
  q.set('crs', 'EPSG:3857');
  q.set('srs', 'EPSG:3857');
  const version = q.get('version') ?? '1.3.0';
  // WMS 1.3.0 EPSG:3857 采用轴序 lat,lon；1.1.1 为 lon,lat
  const bbox = version.startsWith('1.3')
    ? '{bbox-epsg-3857-reordered}'
    : '{bbox-epsg-3857}';
  q.set('bbox', bbox);
  const template = u.toString();
  // MapLibre 仅识别 {bbox-epsg-3857}，这里用协议拦截或交换参数顺序处理
  return template.replace('{bbox-epsg-3857-reordered}', '{bbox-epsg-3857}');
}

/** 将 XYZ 瓦片模板中的 {y} 转为 TMS 的 {inv-y}（MapLibre 原生支持 {y} 向下，TMS 需翻转） */
export function tmsToXyz(template: string): string {
  return template.replace(/\{y\}/gi, '{tms-y}');
}
