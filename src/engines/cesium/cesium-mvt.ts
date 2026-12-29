import * as Cesium from 'cesium';
import { VectorTile } from '@mapbox/vector-tile';
import type { VectorTileFeatureLike, VectorTileLayerLike, VectorTilePointLike } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { createExpression } from '@maplibre/maplibre-gl-style-spec';
import { PMTiles, TileType } from 'pmtiles';
import type { Bounds } from '../../types/common';
import type { GeoJsonGeometry, LngLat } from '../../types';

export interface MvtPickedFeature {
  /** 瓦片源图层名 */
  sourceLayer: string;
  /** 稳定要素键：z/x/y:sourceLayer:index，可传给 getFeatureById */
  featureId: string;
  properties: Record<string, unknown>;
  /** EPSG:4326 GeoJSON 几何，用于独立样式与高亮 */
  geometry: GeoJsonGeometry | null;
  tile: { z: number; x: number; y: number };
}

export interface MvtVectorProviderExtension {
  pickAtLngLat(lngLat: LngLat, zoom: number, opts?: { pixelTolerance?: number }): Promise<MvtPickedFeature | null>;
  getFeatureById(featureId: string): Promise<MvtPickedFeature | null>;
}

interface StyleSource {
  type?: string;
  tiles?: string[];
  url?: string;
  minzoom?: number;
  maxzoom?: number;
  bounds?: number[];
  attribution?: string;
  scheme?: string;
}

/** RGBA 颜色（0..255 / 0..1） */
interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface StyleLayer {
  id: string;
  type: string;
  source?: string;
  'source-layer'?: string;
  minzoom?: number;
  maxzoom?: number;
  filter?: unknown;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
}

interface StyleDoc {
  version?: number;
  sources?: Record<string, StyleSource>;
  layers?: StyleLayer[];
  glyphs?: string;
  sprite?: string | null;
  attribution?: string;
}

export interface MvtProviderOptions {
  /** MapLibre Style URL 或对象；不传则使用内置默认样式 */
  style?: string | Record<string, unknown>;
  /** Style 中的 vector source 名；默认取第一个 vector source */
  source?: string;
  /** 仅渲染指定 style layer id */
  layers?: string[];
  /** Mapbox 等服务的 access token，替换模板中的 {k} / {token} */
  accessToken?: string;
  /** 不传 style 时直接使用的 MVT 瓦片模板 */
  url?: string;
  headers?: Record<string, string>;
  minimumLevel?: number;
  maximumLevel?: number;
  bounds?: Bounds;
  credit?: string;
  /** true 表示 TMS（Y 向上）瓦片编号 */
  tms?: boolean;
  fetchImpl?: typeof fetch;
}

const DEFAULT_STYLE_LAYERS: StyleLayer[] = [
  {
    id: 'mvt-default-fill', type: 'fill', minzoom: 0, maxzoom: 24,
    paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.18, 'fill-outline-color': '#0284c7' },
  },
  {
    id: 'mvt-default-line', type: 'line', minzoom: 0, maxzoom: 24,
    paint: { 'line-color': '#0284c7', 'line-width': 1.2, 'line-opacity': 0.9 },
  },
  {
    id: 'mvt-default-circle', type: 'circle', minzoom: 0, maxzoom: 24,
    paint: { 'circle-color': '#f97316', 'circle-radius': 4, 'circle-opacity': 0.95, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1 },
  },
];

/** 解析 CSS / MapLibre / 数组颜色，失败返回 undefined */
function toRgba(input: unknown): Rgba | undefined {
  if (input == null) return undefined;
  if (typeof input === 'object') {
    const o = input as Record<string, unknown>;
    if (typeof o.r === 'number' && typeof o.g === 'number' && typeof o.b === 'number') {
      const a = typeof o.a === 'number' ? o.a : 1;
      const norm = o.r <= 1 && o.g <= 1 && o.b <= 1 && a <= 1;
      const k = norm ? 255 : 1;
      return { r: o.r * k, g: o.g * k, b: o.b * k, a };
    }
    return undefined;
  }
  if (Array.isArray(input) && input.length >= 3) {
    return { r: Number(input[0]) || 0, g: Number(input[1]) || 0, b: Number(input[2]) || 0, a: input[3] == null ? 1 : Number(input[3]) };
  }
  if (typeof input !== 'string') return undefined;
  const s = input.trim();
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const n = [0, 1, 2, 3].map((i) => parseInt((hex[i] ?? 'f').repeat(2), 16));
      return { r: n[0], g: n[1], b: n[2], a: (n[3] ?? 255) / 255 };
    }
    if (hex.length === 6 || hex.length === 8) {
      const n = [0, 2, 4, 6].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return { r: n[0], g: n[1], b: n[2], a: hex.length === 8 ? n[3] / 255 : 1 };
    }
    return undefined;
  }
  const rgb = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+%?))?\s*\)$/i);
  if (rgb) {
    return {
      r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]),
      a: rgb[4] == null ? 1 : rgb[4].endsWith('%') ? Number(rgb[4].slice(0, -1)) / 100 : Number(rgb[4]),
    };
  }
  const hsl = s.match(/^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+))?\s*\)$/i);
  if (hsl) {
    const h = Number(hsl[1]) / 360, st = Number(hsl[2]) / 100, l = Number(hsl[3]) / 100;
    const hue2rgb = (p: number, q: number, t: number): number => {
      let x = t;
      if (x < 0) x += 1;
      if (x > 1) x -= 1;
      if (x < 1 / 6) return p + (q - p) * 6 * x;
      if (x < 1 / 2) return q;
      if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + st) : l + st - l * st;
    const p = 2 * l - q;
    return {
      r: hue2rgb(p, q, h + 1 / 3) * 255,
      g: hue2rgb(p, q, h) * 255,
      b: hue2rgb(p, q, h - 1 / 3) * 255,
      a: hsl[4] == null ? 1 : Number(hsl[4]),
    };
  }
  return undefined;
}

function cssColor(rgba: Rgba | undefined, fallback = ''): string {
  if (!rgba) return fallback;
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const a = Number.isFinite(rgba.a) ? Math.max(0, Math.min(1, rgba.a)) : 1;
  return `rgba(${c(rgba.r)},${c(rgba.g)},${c(rgba.b)},${a})`;
}

function lerpColor(a: Rgba, b: Rgba, t: number): Rgba {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: a.a + (b.a - a.a) * t };
}

type CompiledExpression = {
  evaluate: (globals: { zoom: number }, feature: { properties: Record<string, unknown> }) => unknown;
};

const expressionCache = new Map<string, CompiledExpression | null>();

function compileExpression(input: unknown, kind: 'color' | 'number' | 'string' | 'boolean' | 'any'): CompiledExpression | null {
  const key = kind + ':' + JSON.stringify(input);
  if (expressionCache.has(key)) return expressionCache.get(key) ?? null;
  let compiled: CompiledExpression | null = null;
  try {
    const spec = kind === 'any'
      ? undefined
      : { type: kind, ...(kind === 'color' ? { 'property-type': 'data-driven', expression: { interpolated: true, parameters: ['zoom', 'feature'] } } : {}) };
    const res = createExpression(input, `layers[0].paint.${kind}`, spec as never);
    if (res.result === 'success') compiled = res.value as unknown as CompiledExpression;
  } catch {
    compiled = null;
  }
  expressionCache.set(key, compiled);
  return compiled;
}

function isExpression(input: unknown): boolean {
  return Array.isArray(input) && input.length > 0 && typeof input[0] === 'string'
    && /^(literal|get|has|at|in|case|match|coalesce|let|var|step|interpolate|interpolate-hcl|interpolate-lab|concat|format|number|string|boolean|to-|all|any|none|!|==|!=|<|>|<=|>=|\+|-|\*|\/|%|\^|abs|ceil|floor|round|min|max|clamp|length|index-of|slice|downcase|upcase|zoom|feature-state|rgb|rgba|hsl|hsla|array|object|to-boolean)$/.test(input[0]);
}

/** 求值 paint/layout 属性：支持 MapLibre 表达式、旧式 stops 与字符串模板 */
function evalProp(input: unknown, zoom: number, props: Record<string, unknown>, kind: 'color' | 'number' | 'string' | 'boolean' | 'any'): unknown {
  if (input == null) return undefined;
  if (Array.isArray(input) && isExpression(input)) {
    const compiled = compileExpression(input, kind);
    if (compiled) {
      try {
        return compiled.evaluate({ zoom }, { properties: props });
      } catch {
        return undefined;
      }
    }
  }
  if (typeof input === 'object' && !Array.isArray(input)) {
    const stops = (input as { stops?: Array<[number, unknown]> }).stops;
    if (Array.isArray(stops) && stops.length) {
      let prev = stops[0];
      let next = stops[stops.length - 1];
      for (let i = 0; i < stops.length; i++) {
        if (Number(stops[i][0]) <= zoom) prev = stops[i];
        if (Number(stops[i][0]) >= zoom) { next = stops[i]; break; }
      }
      const z0 = Number(prev[0]), z1 = Number(next[0]);
      const t = z1 > z0 ? Math.max(0, Math.min(1, (zoom - z0) / (z1 - z0))) : 0;
      if (kind === 'color') {
        const c0 = toRgba(prev[1]), c1 = toRgba(next[1]);
        return c0 && c1 ? cssColor(lerpColor(c0, c1, t)) : (t < 0.5 ? prev[1] : next[1]);
      }
      if (typeof prev[1] === 'number' && typeof next[1] === 'number') return prev[1] + (next[1] - prev[1]) * t;
      return t < 0.5 ? prev[1] : next[1];
    }
  }
  return input;
}

/** 替换 Mapbox text-field 中的 {属性名} 占位符 */
function interpolateTemplate(text: string, props: Record<string, unknown>): string {
  return text.replace(/\{([^}]+)\}/g, (_, k: string) => {
    const v = props[k.trim()];
    return v == null ? '' : String(v);
  });
}

function evalFilter(filter: unknown, zoom: number, props: Record<string, unknown>): boolean {
  if (!filter) return true;
  if (!Array.isArray(filter)) return Boolean(filter);
  const op = filter[0];
  if (typeof op !== 'string') return true;
  if (isExpression(filter)) {
    const compiled = compileExpression(filter, 'boolean');
    if (compiled) {
      try { return Boolean(compiled.evaluate({ zoom }, { properties: props })); } catch { return true; }
    }
  }
  const legacyOps = ['all', 'any', 'none', '!', '==', '!=', '>', '>=', '<', '<=', 'in', '!in', 'has', '!has'];
  if (!legacyOps.includes(op)) return true;
  switch (op) {
    case 'all': return filter.slice(1).every((f) => evalFilter(f, zoom, props));
    case 'any': return filter.slice(1).some((f) => evalFilter(f, zoom, props));
    case 'none': return !filter.slice(1).some((f) => evalFilter(f, zoom, props));
    case '!': return !evalFilter(filter[1], zoom, props);
    case '==': return String(props[String(filter[1])]) === String(filter[2]);
    case '!=': return String(props[String(filter[1])]) !== String(filter[2]);
    case '>': return Number(props[String(filter[1])]) > Number(filter[2]);
    case '>=': return Number(props[String(filter[1])]) >= Number(filter[2]);
    case '<': return Number(props[String(filter[1])]) < Number(filter[2]);
    case '<=': return Number(props[String(filter[1])]) <= Number(filter[2]);
    case 'in': {
      const key = String(filter[1]);
      const vals = filter.slice(2).map(String);
      return vals.includes(key) || vals.includes(String(props[key]));
    }
    case '!in': {
      const key = String(filter[1]);
      const vals = filter.slice(2).map(String);
      return !vals.includes(key) && !vals.includes(String(props[key]));
    }
    case 'has': return props[String(filter[1])] !== undefined;
    case '!has': return props[String(filter[1])] === undefined;
    default: return true;
  }
}

function toNumber(v: unknown, def: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : def;
}

function drawRing(ctx: CanvasRenderingContext2D, ring: VectorTilePointLike[], scale: number, close: boolean): void {
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const x = p.x * scale, y = p.y * scale;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  if (close) ctx.closePath();
}

function drawFeature(
  ctx: CanvasRenderingContext2D,
  feature: VectorTileFeatureLike,
  layer: StyleLayer,
  zoom: number,
  pixelRatio: number,
): void {
  const props = feature.properties ?? {};
  const paint = layer.paint ?? {};
  const layout = layer.layout ?? {};
  if (!evalFilter(layer.filter, zoom, props)) return;
  const scale = 256 / Math.max(1, feature.extent || 4096);
  const geometry = feature.loadGeometry();

  const num = (key: string, def: number): number =>
    toNumber(evalProp(paint[key], zoom, props, 'number'), def);
  const color = (key: string, def: string): string => {
    const raw = evalProp(paint[key], zoom, props, 'color');
    return cssColor(toRgba(raw), def);
  };

  if (layer.type === 'fill' && feature.type === 3) {
    const opacity = Math.max(0, Math.min(1, num('fill-opacity', 1)));
    const fill = color('fill-color', '#38bdf8');
    const fRgba = toRgba(fill);
    if (fRgba) fRgba.a *= opacity;
    ctx.fillStyle = cssColor(fRgba, fill);
    ctx.beginPath();
    for (const ring of geometry) drawRing(ctx, ring, scale, true);
    ctx.fill('evenodd');
    const outline = paint['fill-outline-color'] ? color('fill-outline-color', '') : '';
    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1 / pixelRatio;
      ctx.stroke();
    }
    return;
  }

  // MVT 常把边界线编码为 Polygon（如 Natural Earth 的 coastline / countries-boundary），需描出环线
  if (layer.type === 'line' && (feature.type === 2 || feature.type === 3)) {
    const opacity = Math.max(0, Math.min(1, num('line-opacity', 1)));
    const stroke = color('line-color', '#0284c7');
    const sRgba = toRgba(stroke);
    if (sRgba) sRgba.a *= opacity;
    ctx.strokeStyle = cssColor(sRgba, stroke);
    ctx.lineWidth = Math.max(0.3, num('line-width', 1));
    ctx.lineCap = (layout['line-cap'] === 'round' ? 'round' : layout['line-cap'] === 'square' ? 'square' : 'butt');
    ctx.lineJoin = (layout['line-join'] === 'round' ? 'round' : layout['line-join'] === 'bevel' ? 'bevel' : 'miter');
    const dash = paint['line-dasharray'];
    ctx.setLineDash(Array.isArray(dash) ? dash.map((n) => toNumber(evalProp(n, zoom, props, 'number'), 1) * ctx.lineWidth) : []);
    ctx.beginPath();
    for (const line of geometry) drawRing(ctx, line, scale, feature.type === 3);
    ctx.stroke();
    ctx.setLineDash([]);
    return;
  }

  if (layer.type === 'circle' && feature.type === 1) {
    const opacity = Math.max(0, Math.min(1, num('circle-opacity', 1)));
    const fill = color('circle-color', '#f97316');
    const fRgba = toRgba(fill);
    if (fRgba) fRgba.a *= opacity;
    const radius = Math.max(0.5, num('circle-radius', 5));
    const strokeWidth = num('circle-stroke-width', 0);
    for (const group of geometry) {
      for (const p of group) {
        const x = p.x * scale, y = p.y * scale;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = cssColor(fRgba, fill);
        ctx.fill();
        if (strokeWidth > 0) {
          ctx.strokeStyle = color('circle-stroke-color', '#ffffff');
          ctx.lineWidth = strokeWidth;
          ctx.stroke();
        }
      }
    }
    return;
  }

  if (layer.type === 'symbol') {
    let text = evalProp(layout['text-field'], zoom, props, 'string');
    if (text == null || text === '') return;
    text = interpolateTemplate(String(text), props);
    if (text === '') return;
    const transform = evalProp(layout['text-transform'], zoom, props, 'string');
    if (transform === 'uppercase') text = String(text).toUpperCase();
    else if (transform === 'lowercase') text = String(text).toLowerCase();
    const size = Math.max(6, toNumber(evalProp(layout['text-size'], zoom, props, 'number'), 12));
    const font = layout['text-font'];
    const bold = Array.isArray(font) && /bold|semibold/i.test(String(font[0] ?? ''));
    ctx.font = `${bold ? '600' : '400'} ${size}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fill = color('text-color', '#0f172a');
    const haloWidth = num('text-halo-width', 0);
    const haloColor = color('text-halo-color', 'rgba(255,255,255,0.9)');
    const placement = layout['symbol-placement'] ?? 'point';
    for (const group of geometry) {
      if (group.length === 0) continue;
      // 线状标注取中部；点标注取首点
      const p = placement === 'line' ? group[Math.floor(group.length / 2)] : group[0];
      const x = p.x * scale, y = p.y * scale;
      if (haloWidth > 0) {
        ctx.strokeStyle = haloColor;
        ctx.lineWidth = haloWidth * 2;
        ctx.lineJoin = 'round';
        ctx.strokeText(String(text), x, y);
      }
      ctx.fillStyle = fill;
      ctx.fillText(String(text), x, y);
    }
  }
}

function buildCanvas(zoom: number, layers: StyleLayer[], draw: (ctx: CanvasRenderingContext2D, scale: number) => void): HTMLCanvasElement {
  const pixelRatio = 2;
  const canvas = document.createElement('canvas');
  canvas.width = 256 * pixelRatio;
  canvas.height = 256 * pixelRatio;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(pixelRatio, pixelRatio);
  // 背景色（若 style 含 background 图层）
  for (const layer of layers) {
    if (layer.type !== 'background') continue;
    if ((layer.minzoom ?? 0) > zoom || (layer.maxzoom ?? 24) <= zoom) continue;
    const bg = cssColor(toRgba(evalProp(layer.paint?.['background-color'], zoom, {}, 'color')));
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 256, 256);
    }
  }
  draw(ctx, pixelRatio);
  return canvas;
}

function vectorSourceFromStyle(style: StyleDoc, sourceName?: string): StyleSource | undefined {
  const sources = style.sources ?? {};
  const key = sourceName
    ?? Object.keys(sources).find((k) => sources[k].type === 'vector')
    ?? Object.keys(sources)[0];
  return key ? sources[key] : undefined;
}

function resolveTileUrl(template: string, z: number, x: number, y: number, opts: MvtProviderOptions): string {
  const subdomains = ['a', 'b', 'c', 'd'];
  const s = subdomains[(x + y + z) % subdomains.length];
  return template
    .replace(/\{s\}/g, s)
    .replace(/\{z\}/g, String(z))
    .replace(/\{x\}/g, String(x))
    .replace(/\{y\}/g, String(y))
    .replace(/\{k\}|\{token\}/g, opts.accessToken ?? '');
}

async function fetchJson(url: string, opts: MvtProviderOptions): Promise<unknown> {
  const f = opts.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!f) throw new Error('MVT 样式解析需要 fetch 支持');
  const resp = await f(url, { headers: opts.headers as HeadersInit | undefined });
  if (!resp.ok) throw new Error(`MVT 样式请求失败：${resp.status} ${url}`);
  return resp.json();
}

function baseUrlOf(url: string): string {
  try {
    // URL.toString() 会把 {z}/{x}/{y} 编码为 %7Bz%7D 等，需还原占位符
    return new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost')
      .toString().replace(/%7B/gi, '{').replace(/%7D/gi, '}');
  } catch {
    return url;
  }
}

/** 判断是否为 PMTiles 归档地址（含 pmtiles:// 协议或 .pmtiles 扩展名） */
function isPmtilesUrl(url: string): boolean {
  return /^pmtiles:\/\//i.test(url) || /\.pmtiles(?:[?#].*)?$/i.test(url);
}

const PICK_PIXEL_RATIO = 2;
const PICK_CACHE_LIMIT = 48;
const MERCATOR_MAX_LAT = 85.05112878;

/** WebMercator 瓦片像素 → EPSG:4326；Y 必须按墨卡托反算，纬度线性插值会偏移数十像素 */
function tilePixelToLngLat(x: number, y: number, z: number, px: number, py: number): LngLat {
  const n = 1 << z;
  const lon = ((x + px / 256) / n) * 360 - 180;
  const mercY = 1 - 2 * ((y + py / 256) / n);
  const lat = Math.atan(Math.sinh(mercY * Math.PI)) * (180 / Math.PI);
  return [lon, lat];
}

/** EPSG:4326 → 瓦片内 PICK_PIXEL_RATIO 倍分辨率像素坐标 */
function lngLatToTilePixel(lngLat: LngLat, x: number, y: number, z: number): [number, number] {
  const n = 1 << z;
  const latRad = Cesium.Math.toRadians(Math.max(-MERCATOR_MAX_LAT, Math.min(MERCATOR_MAX_LAT, lngLat[1])));
  const mercY = Math.log(Math.tan(Math.PI / 4 + latRad / 2)) / Math.PI;
  const u = ((lngLat[0] + 180) / 360) * n - x;
  const v = ((1 - mercY) / 2) * n - y;
  return [u * 256 * PICK_PIXEL_RATIO, v * 256 * PICK_PIXEL_RATIO];
}
/** 避开过低通道值，防止 Canvas 预乘/反预乘导致 8-bit 颜色量化失真 */
const PICK_COLOR_BASE = 0x101010;

/** picking 颜色编码：低字节进 R、中字节进 G、高字节进 B */
export function encodePickColor(colorId: number): string {
  return `rgb(${colorId & 255},${(colorId >> 8) & 255},${(colorId >> 16) & 255})`;
}

/** 与 encodePickColor 严格互逆，返回相对 PICK_COLOR_BASE 的要素序号 */
export function decodePickColorIndex(r: number, g: number, b: number, base = PICK_COLOR_BASE): number {
  return r + (g << 8) + (b << 16) - base;
}

interface PickTile {
  canvas: HTMLCanvasElement;
  /** 颜色编码 → 要素，供 pickAtLngLat 反查 */
  entries: Map<string, MvtPickedFeature>;
  /** featureId → 要素，供 setMvtFeatureStyle 按 id 查询 */
  byId: Map<string, MvtPickedFeature>;
  rect: Cesium.Rectangle;
}

/** 在 picking canvas 上绘制要素并同时给出 EPSG:4326 几何 */
function drawPickingFeature(
  ctx: CanvasRenderingContext2D,
  feature: VectorTileFeatureLike,
  layer: StyleLayer,
  color: string,
  toLngLat: (px: number, py: number) => LngLat,
): GeoJsonGeometry | null {
  const scale = 256 / Math.max(1, feature.extent || 4096);
  const geometry = feature.loadGeometry();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);

  if (layer.type === 'fill' && feature.type === 3) {
    if (!geometry.length) return null;
    ctx.beginPath();
    for (const ring of geometry) drawRing(ctx, ring, scale, true);
    ctx.fill('evenodd');
    ctx.stroke();
    return {
      type: 'Polygon',
      coordinates: geometry.map((ring) => {
        const pts = ring.map((p) => toLngLat(p.x * scale, p.y * scale));
        if (pts.length > 1) pts.push([...pts[0]]);
        return pts;
      }),
    };
  }
  if (layer.type === 'line' && (feature.type === 2 || feature.type === 3)) {
    if (!geometry.length) return null;
    ctx.beginPath();
    for (const line of geometry) drawRing(ctx, line, scale, feature.type === 3);
    ctx.stroke();
    const coords = geometry.map((line) => line.map((p) => toLngLat(p.x * scale, p.y * scale)));
    return coords.length === 1
      ? { type: 'LineString', coordinates: coords[0] }
      : { type: 'MultiLineString', coordinates: coords };
  }
  if ((layer.type === 'circle' || layer.type === 'symbol') && feature.type === 1) {
    const points: LngLat[] = [];
    for (const group of geometry) {
      for (const p of group) {
        const x = p.x * scale, y = p.y * scale;
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        points.push(toLngLat(x, y));
      }
    }
    return points.length === 1
      ? { type: 'Point', coordinates: points[0] }
      : { type: 'MultiPoint', coordinates: points };
  }
  return null;
}

function buildPickTile(
  z: number,
  x: number,
  y: number,
  bytes: Uint8Array | ArrayBuffer | undefined,
  layers: StyleLayer[],
  sourceName?: string,
): PickTile {
  const canvas = document.createElement('canvas');
  canvas.width = 256 * PICK_PIXEL_RATIO;
  canvas.height = 256 * PICK_PIXEL_RATIO;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const entries = new Map<string, MvtPickedFeature>();
  const byId = new Map<string, MvtPickedFeature>();
  const rect = new Cesium.WebMercatorTilingScheme().tileXYToRectangle(x, y, z);
  const toLngLat = (px: number, py: number): LngLat => tilePixelToLngLat(x, y, z, px, py);
  if (ctx && bytes && bytes.byteLength) {
    ctx.scale(PICK_PIXEL_RATIO, PICK_PIXEL_RATIO);
    const vt = new VectorTile(new PbfReader(bytes));
    let colorId = PICK_COLOR_BASE;
    const drawn = new Set<string>();
    // 面优先于点、点优先于线：同一要素被多个 style layer 引用时保留最易命中的几何
    const pickOrder = { fill: 0, circle: 1, symbol: 1, line: 2 };
    const orderedLayers = [...layers].sort(
      (a, b) => (pickOrder[a.type as keyof typeof pickOrder] ?? 3) - (pickOrder[b.type as keyof typeof pickOrder] ?? 3),
    );
    for (const layer of orderedLayers) {
      if ((layer.minzoom ?? 0) > z || (layer.maxzoom ?? 24) <= z) continue;
      if (layer.type === 'background') continue;
      if (sourceName && layer.source && layer.source !== sourceName) continue;
      const layerName = layer['source-layer'];
      const vtLayers: VectorTileLayerLike[] = layerName
        ? (vt.layers[layerName] ? [vt.layers[layerName]] : [])
        : Object.values(vt.layers);
      for (const vtLayer of vtLayers) {
        for (let i = 0; i < vtLayer.length; i++) {
          const featureId = `${z}/${x}/${y}:${vtLayer.name}:${i}`;
          if (drawn.has(featureId)) continue;
          const feature = vtLayer.feature(i);
          if (!evalFilter(layer.filter, z, feature.properties ?? {})) continue;
          const color = encodePickColor(colorId);
          const geometry = drawPickingFeature(ctx, feature, layer, color, toLngLat);
          if (!geometry) continue;
          drawn.add(featureId);
          const picked: MvtPickedFeature = {
            sourceLayer: vtLayer.name,
            featureId,
            properties: feature.properties ?? {},
            geometry,
            tile: { z, x, y },
          };
          entries.set(String(colorId - PICK_COLOR_BASE), picked);
          byId.set(picked.featureId, picked);
          colorId += 1;
          if (colorId > 0xffffff) break;
        }
      }
    }
  }
  return { canvas, entries, byId, rect };
}

/** 创建 MVT/PBF Buffer → 样式 Canvas 的通用 ImageryProvider */
function createRasterizedVectorProvider(config: {
  getTileBytes: (z: number, x: number, y: number, signal?: AbortSignal) => Promise<Uint8Array | ArrayBuffer | undefined>;
  layers: StyleLayer[];
  minimumLevel: number;
  maximumLevel: number;
  rectangle?: Cesium.Rectangle;
  credit?: string;
  sourceName?: string;
}): Cesium.ImageryProvider {
  const { getTileBytes, layers, minimumLevel, maximumLevel, rectangle, credit } = config;
  const tilingScheme = new Cesium.WebMercatorTilingScheme();
  // TileJSON/PMTiles 的 bounds 常四舍五入到 85.051129，略超 WebMercator 上限，需与投影范围求交
  const safeRectangle = rectangle
    ? Cesium.Rectangle.intersection(rectangle, tilingScheme.rectangle) ?? tilingScheme.rectangle
    : tilingScheme.rectangle;
  const pickCache = new Map<string, PickTile>();
  const pickPending = new Map<string, Promise<PickTile>>();
  const cachePickTile = (z: number, x: number, y: number, tile: PickTile) => {
    const key = `${z}/${x}/${y}`;
    pickCache.delete(key);
    pickCache.set(key, tile);
    while (pickCache.size > PICK_CACHE_LIMIT) {
      const oldest = pickCache.keys().next().value;
      if (oldest === undefined) break;
      pickCache.delete(oldest);
    }
  };
  const ensurePickTile = async (z: number, x: number, y: number): Promise<PickTile> => {
    const key = `${z}/${x}/${y}`;
    const existing = pickCache.get(key);
    if (existing) {
      pickCache.delete(key);
      pickCache.set(key, existing);
      return existing;
    }
    const pending = pickPending.get(key);
    if (pending) return pending;
    const task = (async () => {
      try {
        const bytes = await getTileBytes(z, x, y);
        const tile = buildPickTile(z, x, y, bytes, layers, config.sourceName);
        cachePickTile(z, x, y, tile);
        return tile;
      } catch {
        // 归档 Range 请求失败时返回空瓦片，不中断其它层级与其它图层的拾取
        const empty = buildPickTile(z, x, y, undefined, layers, config.sourceName);
        cachePickTile(z, x, y, empty);
        return empty;
      } finally {
        pickPending.delete(key);
      }
    })();
    pickPending.set(key, task);
    return task;
  };

  const provider = {
    tilingScheme,
    tileWidth: 256,
    tileHeight: 256,
    minimumLevel,
    maximumLevel,
    rectangle: safeRectangle,
    credit: typeof credit === 'string' && credit.trim() ? new Cesium.Credit(credit) : undefined,
    hasAlphaChannel: true,
    ready: true,
    async requestImage(x: number, y: number, level: number, request?: { cancellationSignal?: AbortSignal }): Promise<HTMLCanvasElement | undefined> {
      try {
        const signal = request?.cancellationSignal;
        const bytes = await getTileBytes(level, x, y, signal);
        if (!bytes || (bytes.byteLength ?? 0) === 0) {
          return buildCanvas(level, layers, () => undefined);
        }
        cachePickTile(level, x, y, buildPickTile(level, x, y, bytes, layers, config.sourceName));
        const vt = new VectorTile(new PbfReader(bytes));
        return buildCanvas(level, layers, (ctx, pixelRatio) => {
          for (const layer of layers) {
            if ((layer.minzoom ?? 0) > level || (layer.maxzoom ?? 24) <= level) continue;
            if (layer.type === 'background') continue;
            if (config.sourceName && layer.source && layer.source !== config.sourceName) continue;
            const layerName = layer['source-layer'];
            // 未指定 source-layer 时渲染瓦片内全部图层（默认样式 / 单源 PMTiles 归档）
            const vtLayers: VectorTileLayerLike[] = layerName
              ? (vt.layers[layerName] ? [vt.layers[layerName]] : [])
              : Object.values(vt.layers);
            for (const vtLayer of vtLayers) {
              for (let i = 0; i < vtLayer.length; i++) {
                drawFeature(ctx, vtLayer.feature(i), layer, level, pixelRatio);
              }
            }
          }
        });
      } catch {
        return undefined;
      }
    },
    async pickAtLngLat(lngLat: LngLat, zoom: number, opts?: { pixelTolerance?: number }): Promise<MvtPickedFeature | null> {
      // 相机高度反推的 zoom 与 Cesium 实际渲染瓦片级别常有 1~2 级偏差，逐级尝试直到命中
      const base = Math.round(zoom);
      const levels = [base, base + 1, base - 1, base + 2, maximumLevel];
      const tried = new Set<number>();
      const tol = Math.max(0, Math.min(16, Math.round((opts?.pixelTolerance ?? 4) * PICK_PIXEL_RATIO)));
      const size = tol * 2 + 1;
      const carto = Cesium.Cartographic.fromDegrees(lngLat[0], lngLat[1]);
      for (const rawZ of levels) {
        const z = Math.max(minimumLevel, Math.min(maximumLevel, rawZ));
        if (tried.has(z)) continue;
        tried.add(z);
        const xy = tilingScheme.positionToTileXY(carto, z);
        if (!xy) continue;
        const tile = await ensurePickTile(z, xy.x, xy.y);
        const ctx = tile.canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) continue;
        const [cxF, cyF] = lngLatToTilePixel(lngLat, xy.x, xy.y, z);
        const cx = Math.round(cxF), cy = Math.round(cyF);
        const x0 = cx - tol, y0 = cy - tol;
        if (x0 < 0 || y0 < 0 || x0 + size > tile.canvas.width || y0 + size > tile.canvas.height) continue;
        const img = ctx.getImageData(x0, y0, size, size).data;
        let best: MvtPickedFeature | null = null;
        let bestDist = Infinity;
        for (let py = 0; py < size; py++) {
          for (let px = 0; px < size; px++) {
            const o = (py * size + px) * 4;
            if (img[o + 3] < 128) continue;
            const entry = tile.entries.get(String(decodePickColorIndex(img[o], img[o + 1], img[o + 2])));
            if (!entry) continue;
            const dist = Math.hypot(px - tol, py - tol);
            if (dist < bestDist) { bestDist = dist; best = entry; }
          }
        }
        if (best) return best;
      }
      return null;
    },
    async getFeatureById(featureId: string): Promise<MvtPickedFeature | null> {
      const m = /^(\d+)\/(\d+)\/(\d+):(.+):(\d+)$/.exec(featureId);
      if (!m) return null;
      const tile = await ensurePickTile(Number(m[1]), Number(m[2]), Number(m[3]));
      return tile.byId.get(featureId) ?? null;
    },
  } as unknown as Cesium.ImageryProvider & MvtVectorProviderExtension;
  return provider;
}

/** 构建 MapLibre/Mapbox Style 图层列表，过滤不支持的图层类型与不可见图层 */
function prepareStyleLayers(style: StyleDoc, onlySource?: string, onlyIds?: string[]): StyleLayer[] {
  const layers = (style.layers ?? []).filter((l) => {
    if (onlyIds?.length && !onlyIds.includes(l.id)) return false;
    if (onlySource && l.source && l.source !== onlySource) return false;
    if (l.layout?.visibility === 'none') return false;
    return ['background', 'fill', 'line', 'circle', 'symbol'].includes(l.type);
  });
  return layers.length ? layers : DEFAULT_STYLE_LAYERS;
}

/** 创建 MVT 矢量瓦片 ImageryProvider（Canvas 栅格化；URL 为 PMTiles 归档时复用同一渲染管道） */
export async function createMvtImageryProvider(options: MvtProviderOptions): Promise<Cesium.ImageryProvider> {
  const rawUrl = options.url?.trim();
  if (rawUrl && isPmtilesUrl(rawUrl)) {
    return createPmtilesImageryProvider(rawUrl.replace(/^pmtiles:\/\//i, ''), options);
  }
  const fetchImpl = options.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchImpl) throw new Error('MVT 图层需要 fetch 支持');

  let layers: StyleLayer[] = DEFAULT_STYLE_LAYERS;
  let vectorSource: StyleSource | undefined;
  let sourceName = options.source;
  let template = options.url;
  let minZoom = options.minimumLevel ?? 0;
  let maxZoom = options.maximumLevel ?? 18;
  let bounds = options.bounds;
  let credit = options.credit;
  const tms = Boolean(options.tms);

  if (typeof options.style === 'string' || (options.style && typeof options.style === 'object' && 'layers' in options.style)) {
    const style: StyleDoc = typeof options.style === 'string'
      ? await fetchJson(baseUrlOf(options.style), options) as StyleDoc
      : options.style as StyleDoc;
    vectorSource = vectorSourceFromStyle(style, sourceName);
    sourceName = sourceName ?? (vectorSource ? Object.keys(style.sources ?? {}).find((k) => style.sources?.[k] === vectorSource) : undefined);
    layers = prepareStyleLayers(style, sourceName, options.layers);
    credit = credit ?? (typeof style.attribution === 'string' ? style.attribution : vectorSource?.attribution);
    if (vectorSource?.url) {
      const tileJson = await fetchJson(baseUrlOf(vectorSource.url), options) as {
        tiles?: string[]; minzoom?: number; maxzoom?: number; bounds?: number[]; attribution?: string;
      };
      template = template ?? tileJson.tiles?.[0];
      minZoom = Math.max(minZoom, tileJson.minzoom ?? vectorSource.minzoom ?? 0);
      maxZoom = Math.min(maxZoom, tileJson.maxzoom ?? vectorSource.maxzoom ?? 18);
      bounds = bounds ?? (tileJson.bounds?.length === 4 ? tileJson.bounds as Bounds : undefined);
      credit = credit ?? tileJson.attribution;
    }
    template = template ?? vectorSource?.tiles?.[0];
    minZoom = Math.max(minZoom, vectorSource?.minzoom ?? 0);
    if (!options.maximumLevel && vectorSource?.maxzoom != null) maxZoom = Math.min(maxZoom, vectorSource.maxzoom);
  } else if (!template) {
    throw new Error('MVT 图层需要提供 style（Style URL / 对象）或 url（瓦片模板）');
  }

  if (!template) throw new Error('MVT 样式未找到可用的 vector tiles 模板');
  template = baseUrlOf(template);
  const tileScheme = vectorSource?.scheme;
  const useTms = tms || tileScheme === 'tms';
  const rectangle = bounds?.length === 4
    ? Cesium.Rectangle.fromDegrees(bounds[0], bounds[1], bounds[2], bounds[3])
    : undefined;

  return createRasterizedVectorProvider({
    layers,
    sourceName,
    minimumLevel: minZoom,
    maximumLevel: maxZoom,
    rectangle,
    credit,
    async getTileBytes(z, x, y, signal) {
      // Cesium 统一使用 XYZ（y 向下）瓦片编号；TMS 源需在请求时翻转 y
      const ty = useTms ? (1 << z) - 1 - y : y;
      const resp = await fetchImpl(resolveTileUrl(template!, z, x, ty, options), {
        signal: signal as RequestInit['signal'],
        headers: options.headers as HeadersInit | undefined,
      });
      if (!resp.ok) return undefined;
      return new Uint8Array(await resp.arrayBuffer());
    },
  });
}

/** 创建 PMTiles 归档 ImageryProvider（MVT 走 Canvas 栅格化，栅格瓦片直出） */
export async function createPmtilesImageryProvider(url: string, options: MvtProviderOptions = {}): Promise<Cesium.ImageryProvider> {
  const archive = new PMTiles(baseUrlOf(url));
  const header = await archive.getHeader();
  const bounds: Bounds | undefined = Number.isFinite(header.minLon) && Number.isFinite(header.minLat)
    && Number.isFinite(header.maxLon) && Number.isFinite(header.maxLat)
    ? [header.minLon, header.minLat, header.maxLon, header.maxLat]
    : undefined;
  const rectangle = options.bounds?.length === 4
    ? Cesium.Rectangle.fromDegrees(options.bounds[0], options.bounds[1], options.bounds[2], options.bounds[3])
    : bounds?.length === 4
      ? Cesium.Rectangle.fromDegrees(bounds[0], bounds[1], bounds[2], bounds[3])
      : undefined;
  const minimumLevel = options.minimumLevel ?? header.minZoom;
  const maximumLevel = options.maximumLevel ?? header.maxZoom;

  if (header.tileType !== TileType.Mvt) {
    const mime = header.tileType === TileType.Png ? 'image/png'
      : header.tileType === TileType.Jpeg ? 'image/jpeg'
      : header.tileType === TileType.Webp ? 'image/webp'
      : header.tileType === TileType.Avif ? 'image/avif'
      : '';
    const scheme = new Cesium.WebMercatorTilingScheme();
    return {
      tilingScheme: scheme,
      tileWidth: 256,
      tileHeight: 256,
      minimumLevel,
      maximumLevel,
      rectangle: rectangle ? Cesium.Rectangle.intersection(rectangle, scheme.rectangle) ?? scheme.rectangle : scheme.rectangle,
      credit: options.credit ? new Cesium.Credit(options.credit) : undefined,
      hasAlphaChannel: true,
      async requestImage(x: number, y: number, level: number, request?: { cancellationSignal?: AbortSignal }): Promise<HTMLImageElement | undefined> {
        try {
          const resp = await archive.getZxy(level, x, y, request?.cancellationSignal ?? new AbortController().signal);
          if (!resp) return undefined;
          const blob = new Blob([resp.data], { type: mime });
          const objUrl = URL.createObjectURL(blob);
          return await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => { URL.revokeObjectURL(objUrl); resolve(img); };
            img.onerror = (e) => { URL.revokeObjectURL(objUrl); reject(e); };
            img.src = objUrl;
          });
        } catch {
          return undefined;
        }
      },
    } as unknown as Cesium.ImageryProvider;
  }

  let layers: StyleLayer[] = DEFAULT_STYLE_LAYERS;
  let credit = options.credit;
  let sourceName: string | undefined;
  if (typeof options.style === 'string' || (options.style && typeof options.style === 'object' && 'layers' in options.style)) {
    const style = typeof options.style === 'string'
      ? await fetchJson(baseUrlOf(options.style), options) as StyleDoc
      : options.style as StyleDoc;
    // PMTiles 归档只有一个隐式矢量源：仅当 style.sources 中确实声明了同名源时才按 source 过滤
    sourceName = options.source && style.sources && options.source in style.sources ? options.source : undefined;
    layers = prepareStyleLayers(style, sourceName, options.layers);
    credit = credit ?? (typeof style.attribution === 'string' ? style.attribution : undefined);
  }
  return createRasterizedVectorProvider({
    layers,
    sourceName,
    minimumLevel,
    maximumLevel,
    rectangle,
    credit,
    async getTileBytes(z, x, y, signal) {
      const resp = await archive.getZxy(z, x, y, signal ?? new AbortController().signal);
      return resp ? new Uint8Array(resp.data) : undefined;
    },
  });
}
