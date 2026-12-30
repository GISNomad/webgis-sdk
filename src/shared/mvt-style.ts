/**
 * MVT / MapLibre Style 求值与 Canvas 栅格化共享纯逻辑（零引擎依赖）
 * Cesium 与 Leaflet 的矢量瓦片渲染共用，保证样式表达式行为一致。
 */

import { createExpression } from '@maplibre/maplibre-gl-style-spec';
import type { VectorTileFeatureLike, VectorTilePointLike } from '@mapbox/vector-tile';
import type { Bounds } from '../types/common';
export interface StyleSource {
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
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface StyleLayer {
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

export interface StyleDoc {
  version?: number;
  sources?: Record<string, StyleSource>;
  layers?: StyleLayer[];
  glyphs?: string;
  sprite?: string | null;
  attribution?: string;
}

/** MVT / PMTiles 瓦片渲染通用选项 */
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
export const DEFAULT_STYLE_LAYERS: StyleLayer[] = [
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
export function toRgba(input: unknown): Rgba | undefined {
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

export function cssColor(rgba: Rgba | undefined, fallback = ''): string {
  if (!rgba) return fallback;
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const a = Number.isFinite(rgba.a) ? Math.max(0, Math.min(1, rgba.a)) : 1;
  return `rgba(${c(rgba.r)},${c(rgba.g)},${c(rgba.b)},${a})`;
}

export function lerpColor(a: Rgba, b: Rgba, t: number): Rgba {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: a.a + (b.a - a.a) * t };
}

export type CompiledExpression = {
  evaluate: (globals: { zoom: number }, feature: { properties: Record<string, unknown> }) => unknown;
};

export const expressionCache = new Map<string, CompiledExpression | null>();

export function compileExpression(input: unknown, kind: 'color' | 'number' | 'string' | 'boolean' | 'any'): CompiledExpression | null {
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

export function isExpression(input: unknown): boolean {
  return Array.isArray(input) && input.length > 0 && typeof input[0] === 'string'
    && /^(literal|get|has|at|in|case|match|coalesce|let|var|step|interpolate|interpolate-hcl|interpolate-lab|concat|format|number|string|boolean|to-|all|any|none|!|==|!=|<|>|<=|>=|\+|-|\*|\/|%|\^|abs|ceil|floor|round|min|max|clamp|length|index-of|slice|downcase|upcase|zoom|feature-state|rgb|rgba|hsl|hsla|array|object|to-boolean)$/.test(input[0]);
}

/** 求值 paint/layout 属性：支持 MapLibre 表达式、旧式 stops 与字符串模板 */
export function evalProp(input: unknown, zoom: number, props: Record<string, unknown>, kind: 'color' | 'number' | 'string' | 'boolean' | 'any'): unknown {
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
export function interpolateTemplate(text: string, props: Record<string, unknown>): string {
  return text.replace(/\{([^}]+)\}/g, (_, k: string) => {
    const v = props[k.trim()];
    return v == null ? '' : String(v);
  });
}

export function evalFilter(filter: unknown, zoom: number, props: Record<string, unknown>): boolean {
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

export function toNumber(v: unknown, def: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : def;
}

export function drawRing(ctx: CanvasRenderingContext2D, ring: VectorTilePointLike[], scale: number, close: boolean): void {
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const x = p.x * scale, y = p.y * scale;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  if (close) ctx.closePath();
}

export function drawFeature(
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

export function buildCanvas(zoom: number, layers: StyleLayer[], draw: (ctx: CanvasRenderingContext2D, scale: number) => void): HTMLCanvasElement {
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

export function vectorSourceFromStyle(style: StyleDoc, sourceName?: string): StyleSource | undefined {
  const sources = style.sources ?? {};
  const key = sourceName
    ?? Object.keys(sources).find((k) => sources[k].type === 'vector')
    ?? Object.keys(sources)[0];
  return key ? sources[key] : undefined;
}

export function resolveTileUrl(template: string, z: number, x: number, y: number, opts: MvtProviderOptions): string {
  const subdomains = ['a', 'b', 'c', 'd'];
  const s = subdomains[(x + y + z) % subdomains.length];
  return template
    .replace(/\{s\}/g, s)
    .replace(/\{z\}/g, String(z))
    .replace(/\{x\}/g, String(x))
    .replace(/\{y\}/g, String(y))
    .replace(/\{k\}|\{token\}/g, opts.accessToken ?? '');
}

export async function fetchJson(url: string, opts: MvtProviderOptions): Promise<unknown> {
  const f = opts.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!f) throw new Error('MVT 样式解析需要 fetch 支持');
  const resp = await f(url, { headers: opts.headers as HeadersInit | undefined });
  if (!resp.ok) throw new Error(`MVT 样式请求失败：${resp.status} ${url}`);
  return resp.json();
}

export function baseUrlOf(url: string): string {
  try {
    // URL.toString() 会把 {z}/{x}/{y} 编码为 %7Bz%7D 等，需还原占位符
    return new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost')
      .toString().replace(/%7B/gi, '{').replace(/%7D/gi, '}');
  } catch {
    return url;
  }
}

/** 判断是否为 PMTiles 归档地址（含 pmtiles:// 协议或 .pmtiles 扩展名） */
export function isPmtilesUrl(url: string): boolean {
  return /^pmtiles:\/\//i.test(url) || /\.pmtiles(?:[?#].*)?$/i.test(url);
}

export function prepareStyleLayers(style: StyleDoc, onlySource?: string, onlyIds?: string[]): StyleLayer[] {
  const layers = (style.layers ?? []).filter((l) => {
    if (onlyIds?.length && !onlyIds.includes(l.id)) return false;
    if (onlySource && l.source && l.source !== onlySource) return false;
    if (l.layout?.visibility === 'none') return false;
    return ['background', 'fill', 'line', 'circle', 'symbol'].includes(l.type);
  });
  return layers.length ? layers : DEFAULT_STYLE_LAYERS;
}
