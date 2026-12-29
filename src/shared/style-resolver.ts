/**
 * 样式归一化与表达式求值（shared/* 纯逻辑，零引擎依赖）
 * 对应 src/types/style.ts 的 StyleResolver 契约
 */

import type {
  GeoJsonFeature,
  LayerStyleSpec,
  ResolvedStyle,
  SimpleStyleSpec,
  StyleExpression,
  StyleInput,
  StyleRuleFn,
  StyleValue,
} from '../types';

const EXPRESSION_OPS = new Set([
  'get', 'has', 'zoom', 'literal', 'case', 'match',
  'interpolate', 'step', 'coalesce', 'concat', 'to-number', 'to-string',
  '>', '>=', '<', '<=', '==', '!=', 'all', 'any', '!',
]);

/** 扁平样式字段：无需嵌套 fill/stroke/point 即可直接书写并参与表达式求值 */
const FLAT_STYLE_FIELDS = [
  'fillColor', 'fillOpacity', 'fillOutlineColor', 'fillPattern', 'fillGradient',
  'lineColor', 'lineWidth', 'lineOpacity', 'lineDasharray', 'lineDash', 'lineCap', 'lineJoin', 'linePattern', 'lineGradient',
  'circleRadius', 'circleColor', 'circleStrokeColor', 'circleStrokeWidth',
  'iconImage', 'iconSize', 'textField', 'textColor', 'textSize', 'textFont', 'textHaloColor', 'textHaloWidth', 'textAnchor',
  'heatmapWeight', 'heatmapIntensity', 'heatmapRadius', 'heatmapColor',
  'fillExtrusionColor', 'fillExtrusionHeight', 'fillExtrusionBase', 'fillExtrusionOpacity',
  'color', 'weight', 'radius',
];

function isExpression(node: unknown): node is StyleExpression<unknown> {
  return (
    Array.isArray(node) &&
    node.length > 0 &&
    typeof node[0] === 'string' &&
    EXPRESSION_OPS.has(node[0])
  );
}

function parseColor(input: unknown): [number, number, number, number] | null {
  if (typeof input !== 'string') return null;
  const s = input.trim();
  const hex = s.startsWith('#') ? s.slice(1) : '';
  if (/^([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) {
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    const a = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
    return [r, g, b, a];
  }
  const m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  return null;
}

function interpolateValue(a: unknown, b: unknown, t: number): unknown {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (ca && cb) {
    const mix = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
    return `rgba(${mix[0]}, ${mix[1]}, ${mix[2]}, ${Number(mix[3].toFixed(3))})`;
  }
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na + (nb - na) * t;
  return t < 0.5 ? a : b;
}

/** 对单个表达式或字面量求值 */
export function evalNode<T>(
  node: StyleValue<T> | unknown,
  feature?: GeoJsonFeature,
  zoom = 0,
): T | undefined {
  if (!isExpression(node)) return node as T | undefined;
  const [op, ...args] = node as readonly [string, ...unknown[]];
  const props = (feature?.properties ?? {}) as Record<string, unknown>;
  const ev = (v: unknown) => evalNode(v, feature, zoom);

  switch (op) {
    case 'get': {
      const key = args[0];
      return typeof key === 'string' ? (props[key] as T | undefined) : undefined;
    }
    case 'has': {
      const key = args[0];
      return (typeof key === 'string' ? key in props : false) as unknown as T;
    }
    case 'zoom':
      return zoom as unknown as T;
    case 'literal':
      return args[0] as T | undefined;
    case 'case': {
      for (let i = 0; i + 1 < args.length; i += 2) {
        if (ev(args[i])) return ev(args[i + 1]) as T | undefined;
      }
      return args.length % 2 === 1 ? (ev(args[args.length - 1]) as T | undefined) : undefined;
    }
    case 'match': {
      const input = ev(args[0]);
      for (let i = 1; i + 1 < args.length; i += 2) {
        const labels = (Array.isArray(args[i]) ? args[i] : [args[i]]) as unknown[];
        if (labels.includes(input)) return ev(args[i + 1]) as T | undefined;
      }
      return args.length % 2 === 0 ? (ev(args[args.length - 1]) as T | undefined) : undefined;
    }
    case 'interpolate': {
      // ['interpolate', ['linear'], ['zoom'], z1, v1, z2, v2, ...]
      const stops = args.slice(2);
      const input = Number(ev(args[1]) ?? zoom);
      const pairs: Array<[number, unknown]> = [];
      for (let i = 0; i + 1 < stops.length; i += 2) {
        pairs.push([Number(ev(stops[i])), ev(stops[i + 1])]);
      }
      if (!pairs.length) return undefined;
      if (input <= pairs[0][0]) return pairs[0][1] as T;
      if (input >= pairs[pairs.length - 1][0]) return pairs[pairs.length - 1][1] as T;
      for (let i = 0; i < pairs.length - 1; i++) {
        const [z0, v0] = pairs[i];
        const [z1, v1] = pairs[i + 1];
        if (input >= z0 && input <= z1) {
          const t = z1 === z0 ? 0 : (input - z0) / (z1 - z0);
          return interpolateValue(v0, v1, t) as T;
        }
      }
      return undefined;
    }
    case 'step': {
      // ['step', input, default, stop1, out1, ...]
      const input = Number(ev(args[0]) ?? 0);
      let out = ev(args[1]);
      for (let i = 2; i + 1 < args.length; i += 2) {
        if (input >= Number(ev(args[i]))) out = ev(args[i + 1]);
      }
      return out as T | undefined;
    }
    case 'coalesce': {
      for (const arg of args) {
        const v = ev(arg);
        if (v !== undefined && v !== null) return v as T;
      }
      return undefined;
    }
    case 'concat':
      return args.map((a) => String(ev(a) ?? '')).join('') as unknown as T;
    case 'to-number': {
      const v = Number(ev(args[0]));
      return (Number.isNaN(v) ? undefined : v) as unknown as T;
    }
    case 'to-string': {
      const v = ev(args[0]);
      return (v === undefined || v === null ? undefined : String(v)) as unknown as T;
    }
    case '>': return (Number(ev(args[0])) > Number(ev(args[1]))) as unknown as T;
    case '>=': return (Number(ev(args[0])) >= Number(ev(args[1]))) as unknown as T;
    case '<': return (Number(ev(args[0])) < Number(ev(args[1]))) as unknown as T;
    case '<=': return (Number(ev(args[0])) <= Number(ev(args[1]))) as unknown as T;
    case '==': return (ev(args[0]) === ev(args[1])) as unknown as T;
    case '!=': return (ev(args[0]) !== ev(args[1])) as unknown as T;
    case 'all': return args.every((a) => Boolean(ev(a))) as unknown as T;
    case 'any': return args.some((a) => Boolean(ev(a))) as unknown as T;
    case '!': return (!ev(args[0])) as unknown as T;
    default:
      return undefined;
  }
}

/** SimpleStyleSpec → LayerStyleSpec（语法糖归一化，不求值） */
export function normalizeStyle(input: LayerStyleSpec | SimpleStyleSpec): LayerStyleSpec {
  if ('type' in input && typeof input.type === 'string') {
    return input as LayerStyleSpec;
  }
  const s = input as SimpleStyleSpec;
  if (s.heatmap) {
    return {
      type: 'heatmap',
      opacity: s.opacity,
      visibility: s.visibility,
      heatmapWeight: s.heatmap.weight,
      heatmapIntensity: s.heatmap.intensity,
      heatmapRadius: s.heatmap.radius,
      heatmapColor: s.heatmap.color,
    };
  }
  if (s.extrusion) {
    return {
      type: 'fill-extrusion',
      opacity: s.opacity,
      visibility: s.visibility,
      fillExtrusionColor: s.extrusion.color,
      fillExtrusionHeight: s.extrusion.height,
      fillExtrusionBase: s.extrusion.base,
      fillExtrusionOpacity: s.extrusion.opacity,
    };
  }
  // 按提供的字段推断主类型，优先级：fill > line > circle
  if (s.fill || s.text) {
    return {
      type: 'fill',
      opacity: s.opacity,
      visibility: s.visibility,
      fillColor: s.fill?.color,
      fillOpacity: s.fill?.opacity,
      fillPattern: s.fill?.pattern,
      fillGradient: s.fill?.gradient,
      fillOutlineColor: s.fill?.outlineColor ?? s.stroke?.color,
      textField: s.text?.field,
      textColor: s.text?.color,
      textSize: s.text?.size,
      textFont: s.text?.font,
      textHaloColor: s.text?.haloColor,
      textHaloWidth: s.text?.haloWidth,
      textAnchor: s.text?.anchor,
    };
  }
  if (s.stroke) {
    return {
      type: 'line',
      opacity: s.opacity,
      visibility: s.visibility,
      lineColor: s.stroke.color,
      lineWidth: s.stroke.width,
      lineOpacity: s.stroke.opacity,
      lineDasharray: s.stroke.dasharray,
      lineCap: s.stroke.cap,
      lineJoin: s.stroke.join,
      linePattern: s.stroke.pattern,
      lineGradient: s.stroke.gradient,
    };
  }
  if (s.point) {
    return {
      type: 'circle',
      opacity: s.opacity,
      visibility: s.visibility,
      circleColor: s.point.color,
      circleRadius: s.point.radius,
      circleStrokeColor: s.point.strokeColor,
      circleStrokeWidth: s.point.strokeWidth,
      iconImage: s.point.icon,
      iconSize: s.point.iconSize,
    };
  }
  // 扁平字段样式（如 { fillColor: ['case', ...], fillOpacity: 0.55 }）：
  // 按字段推断 type 并完整保留，避免数据驱动表达式被兜底分支丢弃。
  const flat = input as Record<string, unknown>;
  if (FLAT_STYLE_FIELDS.some((key) => key in flat)) {
    const type = flat.heatmapWeight !== undefined || flat.heatmapColor !== undefined || flat.heatmapRadius !== undefined
      ? 'heatmap'
      : flat.fillExtrusionHeight !== undefined || flat.fillExtrusionColor !== undefined
        ? 'fill-extrusion'
        : flat.fillColor !== undefined || flat.fillOpacity !== undefined || flat.fillOutlineColor !== undefined
          ? 'fill'
          : flat.lineColor !== undefined || flat.lineWidth !== undefined || flat.lineDasharray !== undefined || flat.lineDash !== undefined
            ? 'line'
            : 'circle';
    return { type, ...flat } as unknown as LayerStyleSpec;
  }
  return { type: 'circle', opacity: s.opacity, visibility: s.visibility };
}

/** 对样式对象中所有字段求值 */
function resolveFields<T extends object>(style: T, feature?: GeoJsonFeature, zoom?: number): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined) continue;
    if (Array.isArray(value) && !isExpression(value)) {
      out[key] = value.map((item) => evalNode(item, feature, zoom));
    } else {
      out[key] = evalNode(value, feature, zoom);
    }
  }
  return out as T;
}

export const styleResolver: import('../types').StyleResolver = {
  normalize: normalizeStyle,
  resolve(input: StyleInput, feature?: GeoJsonFeature, zoom?: number): ResolvedStyle {
    if (typeof input === 'function') {
      const spec = (input as StyleRuleFn)(
        feature ?? { type: 'Feature', geometry: null, properties: {} },
        zoom,
      );
      return styleResolver.resolve(spec, feature, zoom);
    }
    return resolveFields(normalizeStyle(input), feature, zoom);
  },
};
