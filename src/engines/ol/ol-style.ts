/**
 * LayerStyleSpec → OpenLayers Style 映射（engines/ol 内部）
 * 只依赖 shared/style-resolver 的归一化结果，不反向影响 shared/*
 */

import { Circle as CircleStyle, Fill, Icon, Stroke, Style, Text } from 'ol/style';
import { asArray, asString } from 'ol/color';
import type { ColorLike } from 'ol/colorlike';
import type { LayerStyleSpec, ResolvedStyle, SymbolStyle } from '../../types';

function withAlpha(color: unknown, alpha: number): ColorLike {
  const c = typeof color === 'string' ? color : '#3388ff';
  try {
    const arr = asArray(c);
    return asString([arr[0], arr[1], arr[2], Math.max(0, Math.min(1, alpha * (arr.length > 3 ? arr[3] : 1)))]);
  } catch {
    return c;
  }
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
export function toOlStyles(spec: LayerStyleSpec): Style[] {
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
      const image = s.iconImage
        ? new Icon({
            src: String(s.iconImage),
            scale: typeof s.iconSize === 'number' ? s.iconSize : 1,
            anchor: [0.5, 1],
          })
        : new CircleStyle({ radius, fill, stroke });
      return [new Style({ image, text })];
    }
    case 'line': {
      const stroke = new Stroke({
        color: withAlpha(s.lineColor ?? '#3388ff', (typeof s.lineOpacity === 'number' ? s.lineOpacity : 1) * globalOpacity),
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
      const fill = new Fill({ color: withAlpha(color ?? '#3388ff', fillOpacity * globalOpacity) });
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
