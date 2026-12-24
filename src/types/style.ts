/**
 * 样式 Schema
 * - 完整版 LayerStyleSpec 对齐 MapLibre Style Spec 子集，支持数据驱动表达式
 * - 简写版 SimpleStyleSpec 兼容 v3 文档示例，是完整版的语法糖
 * - 引擎适配层统一先归一化到 LayerStyleSpec，再映射到 OL / Leaflet / MapLibre / Cesium
 * 零引擎依赖，可放在 shared/* 或 shell/* 中使用
 */

import type { GeoJsonFeature } from './common';

/** 样式表达式：['get', 'area'] / ['case', ...] / ['interpolate', ['linear'], ['zoom'], ...] */
export type StyleExpression<T> =
  | readonly ['get', string]
  | readonly ['has', string]
  | readonly ['zoom']
  | readonly ['literal', T]
  | readonly ['case', ...unknown[]]
  | readonly ['match', ...unknown[]]
  | readonly ['interpolate', ...unknown[]]
  | readonly ['step', ...unknown[]]
  | readonly ['coalesce', ...unknown[]]
  | readonly ['concat', ...unknown[]]
  | readonly ['to-number', unknown]
  | readonly ['to-string', unknown]
  | readonly ['>', unknown, unknown]
  | readonly ['>=', unknown, unknown]
  | readonly ['<', unknown, unknown]
  | readonly ['<=', unknown, unknown]
  | readonly ['==', unknown, unknown]
  | readonly ['!=', unknown, unknown]
  | readonly ['all', ...unknown[]]
  | readonly ['any', ...unknown[]]
  | readonly ['!', unknown];

export type StyleValue<T> = T | StyleExpression<T>;
export type ColorValue = StyleValue<string>;
export type NumberValue = StyleValue<number>;
export type StringValue = StyleValue<string>;
export type BooleanValue = StyleValue<boolean>;

export type LineCap = 'butt' | 'round' | 'square';
export type LineJoin = 'miter' | 'bevel' | 'round';
export type SymbolPlacement = 'point' | 'line' | 'line-center';
export type TextAnchor =
  | 'center' | 'left' | 'right' | 'top' | 'bottom'
  | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type IconRotationAlignment = 'auto' | 'map' | 'viewport';

export interface BaseStyle {
  /** 图层可见性，默认 visible */
  visibility?: 'visible' | 'none';
  /** 图层整体不透明度 0~1 */
  opacity?: NumberValue;
}

/** 点：圆点或图标 */
export interface CircleStyle extends BaseStyle {
  circleRadius?: NumberValue;
  circleColor?: ColorValue;
  circleOpacity?: NumberValue;
  circleBlur?: NumberValue;
  circleStrokeWidth?: NumberValue;
  circleStrokeColor?: ColorValue;
  circleStrokeOpacity?: NumberValue;
  circleTranslate?: readonly [NumberValue, NumberValue];
  iconImage?: StringValue;
  iconSize?: NumberValue;
  iconAnchor?: TextAnchor;
  iconRotate?: NumberValue;
  iconOffset?: readonly [NumberValue, NumberValue];
  iconAllowOverlap?: BooleanValue;
  iconRotationAlignment?: IconRotationAlignment;
}

/** 文字标注（可与点/线/面组合） */
export interface SymbolStyle extends BaseStyle {
  textField?: StringValue;
  textFont?: readonly string[];
  textSize?: NumberValue;
  textColor?: ColorValue;
  textOpacity?: NumberValue;
  textHaloColor?: ColorValue;
  textHaloWidth?: NumberValue;
  textAnchor?: TextAnchor;
  textOffset?: readonly [NumberValue, NumberValue];
  textRotation?: NumberValue;
  textAllowOverlap?: BooleanValue;
  textPlacement?: SymbolPlacement;
  textMaxWidth?: NumberValue;
}

/** 线 */
export interface LineStyle extends BaseStyle {
  lineColor?: ColorValue;
  lineWidth?: NumberValue;
  lineOpacity?: NumberValue;
  lineDasharray?: readonly number[];
  lineCap?: LineCap;
  lineJoin?: LineJoin;
  lineBlur?: NumberValue;
  lineOffset?: NumberValue;
  linePattern?: StringValue;
  lineGradient?: ColorValue;
}

/** 面填充 */
export interface FillStyle extends BaseStyle {
  fillColor?: ColorValue;
  fillOpacity?: NumberValue;
  fillOutlineColor?: ColorValue;
  fillPattern?: StringValue;
  fillAntialias?: BooleanValue;
}

/** 3D 拉伸面 */
export interface FillExtrusionStyle extends BaseStyle {
  fillExtrusionColor?: ColorValue;
  fillExtrusionOpacity?: NumberValue;
  fillExtrusionHeight?: NumberValue;
  fillExtrusionBase?: NumberValue;
  fillExtrusionVerticalGradient?: BooleanValue;
}

/** 栅格 / 影像瓦片 */
export interface RasterStyle extends BaseStyle {
  rasterOpacity?: NumberValue;
  rasterBrightnessMin?: NumberValue;
  rasterBrightnessMax?: NumberValue;
  rasterContrast?: NumberValue;
  rasterSaturation?: NumberValue;
  rasterHueRotation?: NumberValue;
  rasterFadeDuration?: NumberValue;
}

/** 热力图 */
export interface HeatmapStyle extends BaseStyle {
  heatmapWeight?: NumberValue;
  heatmapIntensity?: NumberValue;
  heatmapRadius?: NumberValue;
  heatmapColor?: ColorValue;
  heatmapOpacity?: NumberValue;
}

/** 完整样式 Schema：判别联合，供引擎适配层统一消费 */
export type LayerStyleSpec =
  | ({ type: 'circle' } & CircleStyle & SymbolStyle)
  | ({ type: 'symbol' } & SymbolStyle)
  | ({ type: 'line' } & LineStyle & SymbolStyle)
  | ({ type: 'fill' } & FillStyle & SymbolStyle)
  | ({ type: 'fill-extrusion' } & FillExtrusionStyle)
  | ({ type: 'raster' } & RasterStyle)
  | ({ type: 'heatmap' } & HeatmapStyle);

export type LayerStyleType = LayerStyleSpec['type'];

/**
 * 简写样式：v3 文档示例语法糖，等价于对应 LayerStyleSpec
 * 例：{ fill: { color: '#3388ff', opacity: 0.4, pattern: '/img/hatch.png' },
 *       stroke: { color: '#0033aa', width: 2 } }
 */
export interface SimpleStyleSpec {
  fill?: {
    color?: ColorValue;
    opacity?: NumberValue;
    pattern?: StringValue;
    outlineColor?: ColorValue;
  };
  stroke?: {
    color?: ColorValue;
    width?: NumberValue;
    opacity?: NumberValue;
    dasharray?: readonly number[];
    cap?: LineCap;
    join?: LineJoin;
    pattern?: StringValue;
  };
  point?: {
    color?: ColorValue;
    radius?: NumberValue;
    strokeColor?: ColorValue;
    strokeWidth?: NumberValue;
    icon?: StringValue;
    iconSize?: NumberValue;
  };
  text?: {
    field?: StringValue;
    color?: ColorValue;
    size?: NumberValue;
    font?: readonly string[];
    haloColor?: ColorValue;
    haloWidth?: NumberValue;
    anchor?: TextAnchor;
  };
  heatmap?: {
    weight?: NumberValue;
    intensity?: NumberValue;
    radius?: NumberValue;
    color?: ColorValue;
  };
  extrusion?: {
    color?: ColorValue;
    height?: NumberValue;
    base?: NumberValue;
    opacity?: NumberValue;
  };
  opacity?: NumberValue;
  visibility?: 'visible' | 'none';
}

/** 规则化样式函数（setStyleByRule / 属性→样式映射） */
export type StyleRuleFn<F extends GeoJsonFeature = GeoJsonFeature> = (
  feature: F,
  zoom?: number,
) => StyleInput;

/** 所有样式入口的联合类型 */
export type StyleInput = LayerStyleSpec | SimpleStyleSpec | StyleRuleFn;

/** 归一化后的具体样式值（表达式已按 feature/zoom 求值） */
export type ResolvedStyle = LayerStyleSpec;

/** shared 层提供的纯函数契约，引擎适配层统一调用 */
export interface StyleResolver {
  /** SimpleStyleSpec → LayerStyleSpec，不做表达式求值 */
  normalize(input: LayerStyleSpec | SimpleStyleSpec): LayerStyleSpec;
  /** 对表达式按要素与缩放级别求值，得到可直接渲染的样式 */
  resolve(input: StyleInput, feature?: GeoJsonFeature, zoom?: number): ResolvedStyle;
}
