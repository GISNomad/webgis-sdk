/** MapLibre 二维/准三维引擎专有契约（不影响 OL / Cesium / Leaflet 入口） */

import type { Bounds, LngLat } from './common';

/** MapLibre 引擎初始化选项 */
export interface MapLibreEngineOptions {
  /** 传给 maplibregl.Map 的额外选项（不含 center / zoom / minZoom / maxZoom / container） */
  mapOptions?: Record<string, unknown>;
  /** 是否显示 MapLibre 默认导航控件，默认 false（页面壳工具条统一控制） */
  navigationControl?: boolean;
  /** 是否显示默认比例尺控件，默认 false */
  scaleControl?: boolean;
  /** 是否显示默认属性署名，默认 true */
  attributionControl?: boolean;
  /** 是否启用 MapLibre 抗锯齿与高 DPI 渲染，默认 true */
  antialias?: boolean;
  /**
   * 本机 CJK 字形字体栈（MapLibre localIdeographFontFamily）。
   * 传入 CSS 字体规则时，中日韩字符直接由本机字形渲染，不请求远程 glyphs PBF；
   * 传 false 则改用样式提供的服务端 glyphs。默认使用跨平台中文字体栈。
   */
  localIdeographFontFamily?: string | false;
  /** 离线中文标注 symbol 层默认 text-font 栈，默认跨平台中文字体顺序 */
  localTextFont?: string[];
  /** 底图服务密钥（如天地图 tk）；留空时从全局配置读取 */
  basemapKey?: string;
}

/** 本地中文字形标注图层选项 */
export interface MapLibreLocalLabelOptions {
  /** 图层 id，缺省自动分配 */
  id?: string;
  /** 图层树显示名称 */
  name?: string;
  /** 标签属性字段，默认 name */
  textField?: string;
  /** 字号，默认 16 */
  fontSize?: number;
  /** 文字颜色，默认 #0f172a */
  textColor?: string;
  /** 描边颜色，默认 #ffffff */
  haloColor?: string;
  /** 描边宽度，默认 1.5 */
  haloWidth?: number;
  /** 覆盖本次标注的 text-font 栈 */
  textFont?: string[];
  /** 文字偏移 [x, y]，默认 [0, 0] */
  textOffset?: [number, number];
  minZoom?: number;
  maxZoom?: number;
  zIndex?: number;
}

/** COG（Cloud Optimized GeoTIFF）栅格源选项 */
export interface MapLibreCogOptions {
  /** 图层 id，缺省自动分配 */
  id?: string;
  /** 图层树显示名称 */
  name?: string;
  /** 是否使用 raster-dem + hillshade 渲染高程，默认 false（普通 RGB / 单波段栅格） */
  dem?: boolean;
  /** ColorBrewer / CARTOColors 色带名，单波段渲染 #color:Scheme,min,max,c */
  colorScheme?: string;
  /** 色带最小值 */
  colorMin?: number;
  /** 色带最大值 */
  colorMax?: number;
  /** 是否连续色带，默认 false（离散分级） */
  colorContinuous?: boolean;
  /** 是否反转色带 */
  colorReverse?: boolean;
  /** 高程夸张系数，dem 模式透传给 setTerrain */
  exaggeration?: number;
  /** 叠加 hillshade 图层，dem 模式默认 true */
  hillshade?: boolean;
  /** 瓦片尺寸，默认 256（与 cogProtocol 输出一致） */
  tileSize?: number;
  opacity?: number;
  visible?: boolean;
  minZoom?: number;
  maxZoom?: number;
  zIndex?: number;
}

/** MapLibre 视图状态（含原生 bearing / pitch） */
export interface MapLibreViewState {
  center: LngLat;
  zoom: number;
  bounds: Bounds;
  scale: number;
  bearing: number;
  pitch: number;
}

export interface MapLibreCapabilityEntry {
  supported: boolean;
  note?: string;
}

export type MapLibreCapabilityMatrix = Record<string, MapLibreCapabilityEntry>;

/** 3D 地形选项（MapLibre 原生 raster-dem + setTerrain） */
export interface MapLibreTerrainExtras {
  /** 地形夸张系数，默认 1.5 */
  exaggeration?: number;
  /** 是否叠加山体阴影 hillshade 图层，默认 true */
  hillshade?: boolean;
  /** 是否启用天空大气效果，默认 true */
  sky?: boolean;
  /** 地形高程编码，默认 mapbox（terrarium 自动识别） */
  encoding?: 'mapbox' | 'terrarium';
  /** 地形数据源最大缩放级别，默认 14 */
  maxzoom?: number;
}

/** 3D 建筑挤出选项（fill-extrusion） */
export interface MapLibreExtrusionOptions {
  id?: string;
  name?: string;
  /** 高度属性字段 */
  heightField?: string;
  /** 基础高度字段 */
  baseHeightField?: string;
  /** 默认高度（米） */
  height?: number;
  /** 颜色或数据驱动表达式 */
  color?: string | unknown[];
  /** 垂直渐变 */
  verticalGradient?: boolean;
  /** 不透明度，默认 0.85 */
  opacity?: number;
  /** 旋转/俯仰到位动画时长 */
  duration?: number;
}

/** 相机姿态（MapLibre 特有：bearing / pitch / roll?） */
export interface MapLibreCameraOptions {
  center?: LngLat;
  zoom?: number;
  bearing?: number;
  pitch?: number;
  duration?: number;
  essential?: boolean;
  curve?: number;
  speed?: number;
  screenSpeed?: number;
}

/** 样式表达式控制（MapLibre Style Spec 原生能力） */
export interface MapLibrePaintOptions {
  /** 图层 id 或 SDK 图层 id */
  layerId: string;
  /** MapLibre 原生 paint 属性名，如 circle-radius / fill-color / line-width */
  property: string;
  /** MapLibre Style Spec 表达式或常量 */
  value: unknown;
}
