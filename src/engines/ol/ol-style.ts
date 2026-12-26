/**
 * LayerStyleSpec → OpenLayers Style 映射（engines/ol 内部）
 * 支持命名精灵图标、Canvas 渐变填充与程序化/图片图案填充。
 * 只依赖 shared/style-resolver 的归一化结果，不反向影响 shared/*
 */

import { Circle as CircleStyle, Fill, Icon, Stroke, Style, Text } from 'ol/style';
import { asArray, asString } from 'ol/color';
import { asColorLike } from 'ol/colorlike';
import type { ColorLike } from 'ol/colorlike';
import type {
  GradientSpec,
  LayerStyleSpec,
  PatternSpec,
  ResolvedStyle,
  SpriteRegistry,
  SymbolStyle,
  TextAnchor,
} from '../../types';
import { defaultSpriteRegistry } from '../../shared/sprite-registry';

const ANCHOR_MAP: Record<TextAnchor, [number, number]> = {
  center: [0.5, 0.5],
  left: [0, 0.5],
  right: [1, 0.5],
  top: [0.5, 0],
  bottom: [0.5, 1],
  'top-left': [0, 0],
  'top-right': [1, 0],
  'bottom-left': [0, 1],
  'bottom-right': [1, 1],
};

let activeSprites: SpriteRegistry = defaultSpriteRegistry;

/** 替换默认精灵注册表；OlEngine 初始化时会注入自身实例 */
export function setSpriteRegistry(registry: SpriteRegistry): void {
  activeSprites = registry;
}

export function getSpriteRegistry(): SpriteRegistry {
  return activeSprites;
}

function withAlpha(color: unknown, alpha: number): string {
  const c = typeof color === 'string' ? color : '#3388ff';
  try {
    const arr = asArray(c);
    return asString([arr[0], arr[1], arr[2], Math.max(0, Math.min(1, alpha * (arr.length > 3 ? arr[3] : 1)))]);
  } catch {
    return c;
  }
}

function canvasContext(size = 128): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas.getContext('2d');
}

function gradientColor(spec: GradientSpec, opacity: number): CanvasGradient | null {
  const ctx = canvasContext();
  if (!ctx) return null;
  let g: CanvasGradient;
  if (spec.type === 'linear') {
    const [[x0, y0], [x1, y1]] = spec.coordinates ?? [[0, 0], [1, 1]];
    g = ctx.createLinearGradient(x0 * 128, y0 * 128, x1 * 128, y1 * 128);
  } else {
    const [cx, cy] = spec.center ?? [0.5, 0.5];
    const r = spec.radius ?? 0.5;
    g = ctx.createRadialGradient(cx * 128, cy * 128, 0, cx * 128, cy * 128, r * 128);
  }
  for (const stop of spec.stops) {
    g.addColorStop(Math.max(0, Math.min(1, stop.offset)), withAlpha(stop.color, opacity));
  }
  return g;
}

function patternColor(spec: PatternSpec, opacity: number): ColorLike | null {
  if (spec.type === 'image') {
    if (!spec.url) return null;
    return (asColorLike({ src: spec.url, color: spec.color ?? undefined }) as ColorLike | null) ?? null;
  }
  const ctx = canvasContext();
  if (!ctx) return null;
  const size = Math.max(4, Math.min(128, spec.size ?? 16));
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  if (spec.backgroundColor) {
    tctx.fillStyle = withAlpha(spec.backgroundColor, opacity);
    tctx.fillRect(0, 0, size, size);
  }
  const color = withAlpha(spec.color ?? '#3388ff', opacity);
  tctx.strokeStyle = color;
  tctx.fillStyle = color;
  if (spec.type === 'hatch') {
    tctx.lineWidth = Math.max(1, size / 12);
    const rad = ((spec.angle ?? 45) * Math.PI) / 180;
    tctx.save();
    tctx.translate(size / 2, size / 2);
    tctx.rotate(rad);
    for (let i = -size * 2; i <= size * 2; i += Math.max(2, size / 2)) {
      tctx.beginPath();
      tctx.moveTo(i, -size * 2);
      tctx.lineTo(i, size * 2);
      tctx.stroke();
    }
    tctx.restore();
  } else if (spec.type === 'dots') {
    tctx.beginPath();
    tctx.arc(size / 2, size / 2, Math.max(1, size / 8), 0, Math.PI * 2);
    tctx.fill();
  } else if (spec.type === 'grid') {
    tctx.lineWidth = 1;
    tctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  }
  return ctx.createPattern(tile, 'repeat');
}

function isGradientSpec(v: unknown): v is GradientSpec {
  return Boolean(v && typeof v === 'object' && 'type' in v && ((v as GradientSpec).type === 'linear' || (v as GradientSpec).type === 'radial'));
}

function isPatternSpec(v: unknown): v is PatternSpec {
  return Boolean(v && typeof v === 'object' && 'type' in v && ['hatch', 'dots', 'grid', 'image'].includes(String((v as PatternSpec).type)));
}

function gradientOrColor(spec: GradientSpec | string | undefined, fallback: unknown, opacity: number): ColorLike {
  if (isGradientSpec(spec)) return gradientColor(spec, opacity) ?? withAlpha(fallback, opacity);
  return withAlpha(spec ?? fallback, opacity);
}

function patternOrColor(spec: PatternSpec | string | undefined, fallback: unknown, opacity: number): ColorLike {
  if (isPatternSpec(spec)) return patternColor(spec, opacity) ?? withAlpha(fallback, opacity);
  if (typeof spec === 'string' && spec) {
    try {
      return (asColorLike({ src: spec }) as ColorLike | null) ?? withAlpha(fallback, opacity);
    } catch {
      return withAlpha(fallback, opacity);
    }
  }
  return withAlpha(fallback, opacity);
}

function buildText(spec: Partial<SymbolStyle>, opacity: number): Text | undefined {
  const field = spec.textField;
  if (field === undefined || field === null || field === '') return undefined;
  return new Text({
    text: String(field),
    font: `${spec.textSize ?? 12}px ${(spec.textFont ?? ['sans-serif']).join(', ')}`,
    fill: new Fill({ color: withAlpha(spec.textColor ?? '#222222', Number(spec.textOpacity ?? 1) * opacity) }),
    stroke: spec.textHaloWidth
      ? new Stroke({ color: withAlpha(spec.textHaloColor ?? '#ffffff', opacity), width: Number(spec.textHaloWidth) * 2 })
      : undefined,
    textAlign: spec.textAnchor?.includes('left') ? 'left' : spec.textAnchor?.includes('right') ? 'right' : 'center',
    textBaseline: spec.textAnchor?.includes('top')
      ? 'top'
      : spec.textAnchor?.includes('bottom')
        ? 'bottom'
        : 'middle',
    offsetX: spec.textOffset ? Number(spec.textOffset[0]) : 0,
    offsetY: spec.textOffset ? Number(spec.textOffset[1]) : 12,
    overflow: Boolean(spec.textAllowOverlap ?? true),
  });
}

/** 将已求值的 LayerStyleSpec 映射为 OL Style 数组 */
export function toOlStyles(spec: LayerStyleSpec, opts: { sprites?: SpriteRegistry } = {}): Style[] {
  const s = spec as ResolvedStyle;
  const globalOpacity = typeof s.opacity === 'number' ? s.opacity : 1;
  if (s.visibility === 'none') return [];
  const text = buildText(s, globalOpacity);

  switch (s.type) {
    case 'circle': {
      const radius = typeof s.circleRadius === 'number' ? s.circleRadius : 6;
      const fill = s.circleColor
        ? new Fill({ color: withAlpha(s.circleColor, (typeof s.circleOpacity === 'number' ? s.circleOpacity : 1) * globalOpacity) })
        : undefined;
      const stroke = typeof s.circleStrokeWidth === 'number' && s.circleStrokeWidth > 0
        ? new Stroke({
            color: withAlpha(s.circleStrokeColor ?? '#ffffff', typeof s.circleStrokeOpacity === 'number' ? s.circleStrokeOpacity : 1),
            width: s.circleStrokeWidth,
          })
        : undefined;
      const iconValue = s.iconImage !== undefined && s.iconImage !== null ? String(s.iconImage) : undefined;
      const sprites = opts.sprites ?? activeSprites;
      const src = iconValue?.startsWith('sprite://')
        ? sprites.resolve(iconValue.slice('sprite://'.length))
        : iconValue;
      const image = src
        ? new Icon({
            src,
            scale: typeof s.iconSize === 'number' ? s.iconSize : 1,
            anchor: s.iconAnchor ? ANCHOR_MAP[s.iconAnchor] : [0.5, 1],
            rotation: typeof s.iconRotate === 'number' ? (s.iconRotate * Math.PI) / 180 : 0,
            rotateWithView: s.iconRotationAlignment === 'map',
            offset: s.iconOffset ? [Number(s.iconOffset[0]), Number(s.iconOffset[1])] : undefined,
            declutterMode: s.iconAllowOverlap === false ? 'declutter' : 'none',
          })
        : new CircleStyle({ radius, fill, stroke });
      return [new Style({ image, text })];
    }
    case 'line': {
      const opacity = (typeof s.lineOpacity === 'number' ? s.lineOpacity : 1) * globalOpacity;
      const color = s.lineGradient !== undefined
        ? gradientOrColor(s.lineGradient as GradientSpec | string | undefined, s.lineColor ?? '#3388ff', opacity)
        : s.linePattern !== undefined
          ? patternOrColor(s.linePattern as PatternSpec | string | undefined, s.lineColor ?? '#3388ff', opacity)
          : withAlpha(s.lineColor ?? '#3388ff', opacity);
      const stroke = new Stroke({
        color,
        width: typeof s.lineWidth === 'number' ? s.lineWidth : 2,
        lineDash: s.lineDasharray ? [...s.lineDasharray] : undefined,
        lineCap: s.lineCap,
        lineJoin: s.lineJoin,
      });
      return [new Style({ stroke, text })];
    }
    case 'fill':
    case 'fill-extrusion': {
      const color = s.type === 'fill' ? s.fillColor : s.fillExtrusionColor;
      const fillOpacity = s.type === 'fill'
        ? (typeof s.fillOpacity === 'number' ? s.fillOpacity : 0.4)
        : (typeof s.fillExtrusionOpacity === 'number' ? s.fillExtrusionOpacity : 0.6);
      const alpha = fillOpacity * globalOpacity;
      const fillColor = s.type === 'fill' && s.fillGradient
        ? gradientOrColor(s.fillGradient, color ?? '#3388ff', alpha)
        : s.type === 'fill' && s.fillPattern !== undefined
          ? patternOrColor(s.fillPattern as PatternSpec | string | undefined, color ?? '#3388ff', alpha)
          : withAlpha(color ?? '#3388ff', alpha);
      const fill = new Fill({ color: fillColor });
      const outlineColor = 'fillOutlineColor' in s ? s.fillOutlineColor : undefined;
      const outline = outlineColor
        ? new Stroke({ color: withAlpha(outlineColor, globalOpacity), width: 1.5 })
        : undefined;
      return [new Style({ fill, stroke: outline, text })];
    }
    case 'heatmap': {
      const radius = typeof s.heatmapRadius === 'number' ? s.heatmapRadius : 10;
      return [new Style({
        image: new CircleStyle({
          radius,
          fill: new Fill({ color: withAlpha(s.heatmapColor ?? 'rgba(255,80,0,0.5)', globalOpacity) }),
        }),
      })];
    }
    case 'raster':
    case 'symbol':
    default:
      return text ? [new Style({ text })] : [];
  }
}
