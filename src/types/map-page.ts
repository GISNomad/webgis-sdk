/**
 * MapPageConfig 与页面壳契约（零引擎依赖）
 * shell/* 仅依赖本文件与 ShellCapabilityContract，不 import 任何引擎包。
 */

import type {
  AutoFitInput,
  Bounds,
  CallbackOpts,
  EventHandler,
  LngLat,
  MapEventName,
} from './common';
import type { StyleInput, StyleRuleFn } from './style';
import type { GridStatOptions, HexbinOptions, IsolineGridData, IsolineOptions } from './thematic';
import type {
  ElevationSampler,
  FloodOptions,
  FloodResult,
  LineOfSightOptions,
  LineOfSightResult,
  ProfileOptions,
  ProfileResult,
  SkylineOptions,
  SkylineResult,
  SlopeAspectOptions,
  SlopeAspectResult,
} from './terrain';
import type {
  BlinkController,
  CompareConfig,
  ServiceStatus,
  SwipeController,
  SwipeOptions,
  WfsOptions,
  WfsTransactionOptions,
  WfsTransactionResult,
  WmtsCapabilitiesInfo,
  WmtsOptions,
} from './services';
import type {
  EffectHandle,
  FlowLineOptions,
  FlyLineOptions,
  ImageOverlayOptions,
  ImageTrackOptions,
  MarkerIconOptions,
  PatternFillOptions,
  PulsePointOptions,
  RadarScanOptions,
  SpriteAnimationOptions,
  VideoOverlayOptions,
  WaterWaveOptions,
  WktImageHandle,
  WktImageOptions,
} from './effects';
import type {
  ArcgisRestOptions,
  CswQuery,
  CswResult,
  OgcApiOptions,
  PmtilesOptions,
  ServiceBatchItem,
  ServiceBatchOptions,
  ServiceBatchResult,
  ServiceCapabilityInfo,
  ServiceFetchOptions,
  ServiceLayerHandle,
  MvtOptions,
  TerrainOptions,
  TileJsonOptions,
  TmsOptions,
  WcsOptions,
  WpsExecuteOptions,
  WpsHandle,
} from './service-ext';
import type {
  CoordListOptions,
  CsvOptions,
  CustomSourceDef,
  DataLayerOptions,
  HighlightHandle,
  HighlightOptions,
  LabelOptions,
  PickedFeature,
  PickOptions,
  ShapefileOptions,
  TopoJsonOptions,
} from './data';
import type {
  ContextMenuHandle,
  ContextMenuOptions,
  DrawHandle,
  DrawOptions,
  EditFeatureHandle,
  EditFeatureOptions,
  SelectModeHandle,
  SelectModeOptions,
  SelectModeType,
  SnapHandle,
  SnapOptions,
  TooltipHandle,
  TooltipOptions,
} from './interaction';
import type { WktUtils } from './geometry-utils';
import type { EchartsGeoOverlay, EchartsLayerOptions } from './echarts';
import type { ContextMenuItem } from './interaction';
import type {
  LayerTimeBinding,
  TimelineOptions,
  TimelineController,
  TimeSeriesServiceConfig,
  TimeSeriesServiceHandle,
  MovingFeatureOptions,
  TrajectoryPlaybackOptions,
  MovingFeatureHandle,
  ExportFramesOptions,
} from './timeline';
import type {
  MultiPaneConfig,
  MultiPaneHandle,
  SyncMapsOptions,
  SyncMapsHandle,
  DifferenceHighlightOptions,
  DifferenceHighlightHandle,
  InsetMapOptions,
  InsetMapHandle,
  MagnifierOptions,
  MagnifierHandle,
} from './composition';
import type {
  ViewHistoryHandle,
  LockViewOptions,
  AnimateAlongOptions,
  AnimateAlongHandle,
  ShowLocationOptions,
  ShowLocationHandle,
  LocateStyleSpec,
  TrackLocationOptions,
  FollowLocationOptions,
  CurrentPositionOptions,
  GeocodeOptions,
  ReverseGeocodeOptions,
} from './location';
import type {
  BufferOptions,
  ChoroplethOptions,
  ClusterOptions,
  GeoJsonFeatureCollection,
  GeoJsonInput,
  GeometryOpOptions,
  HeatmapOptions,
  LayerBlendMode,
  LayerGroupHandle,
  LayerSwitchConfig,
  LayerSwitchController,
  LegendItem,
  NearestPointOptions,
  NearestPointResult,
  SpatialQueryOptions,
  LayerFilterExpr,
} from './analysis';

export type EngineId = 'ol' | 'leaflet' | 'maplibre' | 'cesium';
export type PresetId = 'blank' | 'standard' | 'analysis' | 'dashboard';

export type ToolbarPosition =
  | 'top-left' | 'top-center' | 'top-right'
  | 'left' | 'right'
  | 'bottom-left' | 'bottom-center' | 'bottom-right';

export type StatusbarPosition = 'bottom-left' | 'bottom-center' | 'bottom-right';
export type PanelDockPosition = 'left' | 'right' | 'bottom';

/** 内置工具 id，与工具注册表一一对应 */
export type BuiltinToolId =
  | 'zoom-in' | 'zoom-out' | 'reset-view'
  | 'locate'
  | 'measure-distance' | 'measure-area' | 'measure-angle'
  | 'query-point' | 'query-box'
  | 'hover-tooltip'
  | 'swipe' | 'blink'
  | 'draw' | 'edit'
  | 'layer-switch'
  | 'bookmark'
  | 'timeline'
  | 'export-image' | 'export-pdf' | 'print'
  | 'fullscreen';

export interface CustomToolDef {
  /** 自定义工具唯一 id，注册后可在 toolbar.items 中直接引用 */
  id: string;
  label: string;
  icon?: string;
  tooltip?: string;
  group?: string;
  disabled?: boolean;
  onActivate: (page: MapPage) => unknown;
}

/** '-' 表示工具分组分隔符；string & {} 保留内置工具补全，同时允许已注册的自定义工具 id */
export type ToolDef = BuiltinToolId | CustomToolDef | '-' | (string & {});

export interface ToolInstance {
  readonly id: string;
  activate(): void;
  setDisabled(disabled: boolean): void;
  setActive(active: boolean): void;
}

export interface ToolbarConfig {
  id?: string;
  position?: ToolbarPosition;
  orientation?: 'horizontal' | 'vertical';
  /** 按工具分组加分隔线 */
  grouped?: boolean;
  /** 收起为汉堡按钮 */
  collapsed?: boolean;
  items?: readonly ToolDef[];
}

export type StatusbarItem =
  | 'cursor-coord'
  | 'zoom'
  | 'scale'
  | 'center'
  | 'elevation'
  | 'crs'
  | 'feature-count'
  | 'clock';

export interface CursorCoordConfig {
  /** 十进制度 / 度分秒 / 投影坐标 */
  format?: 'decimal' | 'dms' | 'utm';
  /** 小数位，默认 6 */
  precision?: number;
  /** 依赖坐标转换能力 */
  crs?: 'EPSG:4326' | 'GCJ-02' | 'BD-09' | 'CGCS2000';
  showLabel?: boolean;
  prefix?: string;
  /** 鼠标移出地图时的提示文案 */
  placeholder?: string;
}

export interface ScaleConfig {
  unit?: 'metric' | 'imperial';
  maxWidth?: number;
}

export interface StatusbarConfig {
  enabled?: boolean;
  position?: StatusbarPosition;
  items?: readonly StatusbarItem[];
  cursorCoord?: CursorCoordConfig;
  scale?: ScaleConfig;
}

export interface PanelDock {
  position: PanelDockPosition;
  opened?: boolean;
  width?: number;
  title?: string;
}

export interface PanelsConfig {
  layers?: PanelDock | false;
  legend?: PanelDock | false;
  timeline?: PanelDock | false;
  attrs?: PanelDock | false;
 /** sortLayers(opts.draggable)：图层树支持拖拽排序 */
  layerTreeDraggable?: boolean;
}

export interface PopupConfig {
  enabled?: boolean;
  anchor?: 'auto' | 'top' | 'bottom';
  maxWidth?: number;
  closeOnMapClick?: boolean;
  /** 弹窗标题取哪个属性字段 */
  titleField?: string;
  /** 仅展示指定属性字段，缺省展示全部 */
  fields?: readonly string[];
}

export interface PopupOptions extends PopupConfig {
  offset?: [number, number];
  className?: string;
  /** 允许同时存在多个弹窗，默认关闭（新弹窗替换旧弹窗） */
  multiple?: boolean;
}

export interface PopupHandle {
  readonly id: string;
  remove(): void;
  update(html: string): void;
  setPosition(lngLat: LngLat): void;
}

export interface FeatureClickEvent {
  lngLat: LngLat;
  layerId?: string;
  properties: Record<string, unknown>;
  geometryType?: string;
}

export interface UiConfig {
  theme?: 'light' | 'dark' | 'auto';
  locale?: 'zh-CN' | 'en-US';
  iconSet?: string;
  /** 少量主题变量覆盖，不开放全量 CSS */
  cssVars?: Record<string, string>;
  /** 追加到页面壳 root 内的作用域 CSS 文本（建议选择器以 .wgs-page 开头） */
  customCss?: string;
  /** 自定义插槽：如 'toolbar:top-right'、'statusbar:left'、'map:bottom-right' 或简写 'top-left' */
  slots?: Record<string, HTMLElement>;
}

export interface ViewConfig {
  center?: LngLat;
  zoom?: number;
  bounds?: Bounds;
  minZoom?: number;
  maxZoom?: number;
  projection?: string;
}

export interface BasemapOption {
  id: string;
  name: string;
  def: LayerDef;
  /** 与底图联动的叠加层（如天地图注记），切换底图时自动同步显隐 */
  overlays?: readonly LayerDef[];
  thumbnail?: string;
}

export interface BasemapConfig {
  id: string;
  switcher?: boolean;
  options?: readonly BasemapOption[];
  /** 底图服务密钥（如天地图 tk）；留空时从宿主全局配置或本地输入读取 */
  key?: string;
}

/** 图层定义，供页面创建时作为初始图层 */
export interface LayerDef {
  id?: string;
  name?: string;
  type:
    | 'wms' | 'wmts' | 'wfs' | 'mvt' | 'xyz' | 'tms'
    | 'arcgis-rest' | 'pmtiles' | 'tilejson' | 'cog'
    | 'ogc-api-features' | 'ogc-api-tiles' | 'ogc-api-coverages' | 'wcs'
    | '3d-tiles' | 'i3s' | 'terrain'
    | 'geojson' | 'wkt' | 'wkb' | 'kml' | 'gpx' | 'csv' | 'coordlist' | 'topojson'
    | 'heatmap' | 'cluster' | 'choropleth' | 'gridstat' | 'hexbin' | 'isoline' | 'effect'
    | 'symbol' | 'raster' | 'custom';
  url?: string;
  params?: Record<string, unknown>;
  source?: unknown;
  data?: unknown;
  style?: StyleInput;
  visible?: boolean;
  opacity?: number;
  minZoom?: number;
  maxZoom?: number;
  zIndex?: number;
  metadata?: Record<string, unknown>;
  /** 加载完成后自动定位到图层范围，默认按图层类型决定 */
  autoFit?: AutoFitInput;
  /** 显式地理范围，可在无几何/瓦片服务上指定自动定位范围 */
  bounds?: Bounds;
  /** 标记为底图，不参与自动定位 */
  basemap?: boolean;
  /** 图层图例，供图层面板与在线制图出图使用 */
  legend?: LegendItem[];
}

export interface MapPageCallbacks extends CallbackOpts<MapPage> {
  onReady?: (page: MapPage) => void;
  /** 工具被激活时触发，便于埋点或业务联动 */
  onToolActive?: (toolId: string, page: MapPage) => void;
  /** 鼠标位置坐标变化时触发（与 statusbar.cursor-coord 同源） */
  onCoordChange?: (coord: LngLat | null, crs: NonNullable<CursorCoordConfig['crs']>) => void;
}

/** 一份配置生成完整页面 */
export interface MapPageConfig {
  /** 必填，显式选择引擎，不自动猜测 */
  engine: EngineId;
  preset?: PresetId;
  view?: ViewConfig;
  basemap?: BasemapConfig;
  layers?: readonly LayerDef[];
  /** 卷帘/闪烁对比的默认图层对，供工具条 swipe / blink 一键启用 */
  compare?: CompareConfig;
  /** 支持多条工具条 */
  toolbar?: ToolbarConfig | readonly ToolbarConfig[];
  statusbar?: StatusbarConfig;
  panels?: PanelsConfig;
  popup?: PopupConfig;
  ui?: UiConfig;
  /** 数据/服务加载完成后自动定位的默认策略，默认 true；底图不受影响 */
  autoFit?: AutoFitInput;
  callbacks?: MapPageCallbacks;
}

/**
 * shell/* 所需的最小能力契约：只依赖引擎公开方法签名，不接触引擎内部对象。
 * 这是「不做跨引擎统一抽象层」与「页面壳跨引擎一致」能同时成立的关键。
 */
/** 图层树节点，支持分组层级 */
export interface LayerTreeNode {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  isGroup?: boolean;
  locked?: boolean;
  children?: LayerTreeNode[];
}

export interface ShellCapabilityContract {
  flyTo(target: LngLat | Bounds, opts?: Record<string, unknown>): unknown;
  fitBounds(bounds: Bounds, padding?: number): unknown;
  /** 缩放到指定图层的数据范围，返回是否成功定位 */
  fitToLayer(id: string, opts?: AutoFitInput): boolean;
  /** 缩放到多个图层的合并范围，返回是否成功定位 */
  fitToLayers(ids: readonly string[], opts?: AutoFitInput): boolean;
  zoomBy(delta: number): void;
  getViewState(): { center: LngLat; zoom: number; scale: number; rotation?: number };
  /** 当前地图可视范围（EPSG:4326） */
  getBounds(): Bounds;
  setMinMaxZoom(min: number, max: number): void;
  overviewMap(opts?: { enabled?: boolean; collapsed?: boolean; collapsible?: boolean; size?: [number, number] }): HTMLElement | null;
  rotateView(angle: number, opts?: { duration?: number; onComplete?: () => void }): void;
  resetRotation(opts?: { duration?: number; onComplete?: () => void }): void;
  locateMe(opts?: Record<string, unknown>): unknown;
  measureDistance(opts?: Record<string, unknown>): unknown;
  measureArea(opts?: Record<string, unknown>): unknown;
  measureAngle(opts?: Record<string, unknown>): void;
  queryByPoint(lng: number, lat: number, opts?: Record<string, unknown>): unknown;
  queryByBox(bounds: Bounds, opts?: Record<string, unknown>): unknown;
  hoverTooltip(opts?: TooltipOptions): TooltipHandle;
  addContextMenu(items: ContextMenuItem[], opts?: ContextMenuOptions): ContextMenuHandle;
  selectMode(mode: SelectModeType, opts?: SelectModeOptions): SelectModeHandle;
  editFeature(id: string, opts?: EditFeatureOptions): EditFeatureHandle;
  snapToFeature(opts?: SnapOptions): SnapHandle;
  sortLayers(order: readonly string[]): void;
  drawTool?(type?: 'Point' | 'LineString' | 'Polygon', opts?: Record<string, unknown>): void;
  swipeCompare(layerA: string, layerB: string, opts?: SwipeOptions): SwipeController;
  stopSwipe(): void;
  blinkCompare(layerA: string, layerB: string, interval?: number): BlinkController;
  stopBlink(): void;
  addBookmark(name: string): unknown;
  gotoBookmark(name: string): unknown;
  createTimeline(opts?: Record<string, unknown>): unknown;
  exportImage(opts?: Record<string, unknown>): Promise<Blob>;
  exportPdf(opts?: Record<string, unknown>): Promise<Blob>;
  printMap(opts?: Record<string, unknown>): void;
  fullscreen(): void;
  addPopup(lngLat: LngLat, html: string, opts?: PopupOptions): PopupHandle;
  addLayer(def: LayerDef, opts?: Record<string, unknown>): unknown;
  removeLayer(id: string, opts?: Record<string, unknown>): unknown;
  getLayer(id: string): unknown;
  getAllLayers(): unknown[];
  /** 返回含分组层级的图层树；组内子图层以 children 嵌套，不重复出现在顶层 */
  getLayerTree(): LayerTreeNode[];
  /** 按 id 获取图层组操作句柄（非组返回 undefined） */
  getLayerGroup?(id: string): LayerGroupHandle | undefined;
  setLayerVisible(id: string, visible: boolean, opts?: Record<string, unknown>): unknown;
  setLayerOpacity(id: string, opacity: number, opts?: Record<string, unknown>): unknown;
  setLayerStyle(id: string, style: StyleInput | StyleRuleFn, opts?: Record<string, unknown>): unknown;
  /** 引擎级底图切换（含注记叠加层）；未实现时页面壳使用通用图层开关降级 */
  switchBasemap?(option: BasemapOption): void;
  on(event: MapEventName | string, cb: EventHandler): void;
  off(event: MapEventName | string, cb: EventHandler): void;
  destroy(): void;
}

/** 地图状态快照 */
export interface MapStateSnapshot {
  center: LngLat;
  zoom: number;
  rotation: number;
  layers: Array<{ id: string; visible: boolean; opacity: number; zIndex: number }>;
}

/** 页面创建后暴露的完整引擎 API（核心方法示例，完整定义见 sdk-api.ts） */
export interface MapEngineApi extends ShellCapabilityContract, WktUtils {
  draw(opts?: DrawOptions): DrawHandle;
  fitWktBounds(bounds: Bounds, autoFit?: AutoFitInput): void;
  addWms(url: string, params: Record<string, unknown>, opts?: Record<string, unknown>): unknown;
  addMvt(url: string, style: string | Record<string, unknown>, opts?: MvtOptions): Promise<ServiceLayerHandle>;
  addWmts(url: string, layer: string, opts?: WmtsOptions): unknown;
  getWmtsCapabilities(url: string, opts?: { headers?: Record<string, string>; withCredentials?: boolean; force?: boolean }): Promise<WmtsCapabilitiesInfo>;
  addWmtsFromCapabilities(url: string, layer: string, opts?: WmtsOptions): unknown;
  addWfs(url: string, typeName: string, opts?: WfsOptions): unknown;
  wfsTransaction(layerId: string, changes: WfsTransactionOptions): Promise<WfsTransactionResult>;
  refreshLayer(id: string): void;
  getServiceStatus(id: string): ServiceStatus;
  addXyz(url: string, opts?: Record<string, unknown>): unknown;
  // 纹理贴图与动态效果
  addPatternFill(wkt: string, imgUrl: string, opts?: PatternFillOptions): EffectHandle;
  addWktImageTrack(wkt: string, imgUrl: string, opts?: ImageTrackOptions): EffectHandle;
  addImageOverlay(bounds: Bounds, imgUrl: string, opts?: ImageOverlayOptions): EffectHandle;
  /** 根据 WKT 几何贴卫星快视图，图片拉伸自适应到 WKT 框（支持非矩形几何） */
  addWktImage(wkt: string, imgUrl: string, opts?: WktImageOptions): WktImageHandle;
  addMarkerIcon(lng: number, lat: number, iconUrl: string, opts?: MarkerIconOptions): EffectHandle;
  addSpriteAnimation(lng: number, lat: number, frames: string[], opts?: SpriteAnimationOptions): EffectHandle;
  addVideoOverlay(bounds: Bounds, videoUrl: string, opts?: VideoOverlayOptions): EffectHandle;
  addFlowLine(wkt: string, opts?: FlowLineOptions): EffectHandle;
  addPulsePoint(lng: number, lat: number, opts?: PulsePointOptions): EffectHandle;
  addFlyLine(from: LngLat, to: LngLat, opts?: FlyLineOptions): EffectHandle;
  addRadarScan(lng: number, lat: number, opts?: RadarScanOptions): EffectHandle;
  addWaterWave(wkt: string, opts?: WaterWaveOptions): EffectHandle;
  pauseEffect(id: string): boolean;
  resumeEffect(id: string): boolean;
 // 其余服务
  addWcs(url: string, coverage: string, opts?: WcsOptions): ServiceLayerHandle;
  addWps(url: string, processId: string, opts?: WpsExecuteOptions): WpsHandle;
  addCsw(url: string, query: CswQuery, opts?: ServiceFetchOptions): Promise<CswResult>;
  addTms(url: string, opts?: TmsOptions): ServiceLayerHandle;
  addArcgisRest(url: string, opts?: ArcgisRestOptions): ServiceLayerHandle;
  addPmtiles(url: string, opts?: PmtilesOptions): Promise<ServiceLayerHandle>;
  addTileJson(url: string, opts?: TileJsonOptions): ServiceLayerHandle;
  addOgcApiFeatures(url: string, collection: string, opts?: OgcApiOptions): ServiceLayerHandle;
  addOgcApiTiles(url: string, opts?: OgcApiOptions): ServiceLayerHandle;
  addOgcApiMaps(url: string, opts?: OgcApiOptions): ServiceLayerHandle;
  addOgcApiCoverages(url: string, coverage: string, opts?: OgcApiOptions): ServiceLayerHandle;
  add3dTiles(url: string, opts?: Record<string, unknown>): ServiceCapabilityInfo;
  addI3s(url: string, opts?: Record<string, unknown>): ServiceCapabilityInfo;
  addTerrain(url: string, opts?: TerrainOptions): ServiceCapabilityInfo;
  addServiceBatch(list: readonly ServiceBatchItem[], opts?: ServiceBatchOptions): Promise<ServiceBatchResult>;
  addGeoJSON(data: unknown, opts?: Record<string, unknown>): unknown;
  addWkt(wkt: string, opts?: Record<string, unknown>): unknown;
 // 数据上图
  addWkb(buffer: ArrayBuffer | Uint8Array | string, opts?: DataLayerOptions): unknown;
  addKml(source: string | Document, opts?: DataLayerOptions): unknown;
  addGpx(source: string | Document, opts?: DataLayerOptions): unknown;
  addCoordList(coords: unknown, opts?: CoordListOptions): unknown;
  addCsvWithCoords(csv: string, opts?: CsvOptions): unknown;
  addTopoJSON(data: unknown, opts?: TopoJsonOptions): unknown;
  addShapefile(zip: ArrayBuffer | Uint8Array | string, opts?: ShapefileOptions): Promise<{ id: string; remove(): void }>;
  addCustomSource(sourceDef: CustomSourceDef, opts?: DataLayerOptions): unknown;
  removeFeature(id: string, layerId?: string): boolean;
  clearData(kind?: string): number;
 // 
  addLabel(wkt: string, text: string, opts?: LabelOptions): unknown;
  highlight(id: string, opts?: HighlightOptions): HighlightHandle | null;
  hoverTooltip(opts?: TooltipOptions): TooltipHandle;
  pickFeature(pixel: number[], opts?: PickOptions): PickedFeature | null;
  addContextMenu(items: ContextMenuItem[], opts?: ContextMenuOptions): ContextMenuHandle;
  selectMode(mode: SelectModeType, opts?: SelectModeOptions): SelectModeHandle;
  editFeature(id: string, opts?: EditFeatureOptions): EditFeatureHandle;
  snapToFeature(opts?: SnapOptions): SnapHandle;
 // 几何分析
  buffer(wkt: string, distance: number, opts?: BufferOptions): GeoJsonFeatureCollection;
  queryByCircle(center: LngLat, radius: number, opts?: SpatialQueryOptions): unknown[];
  queryByPolygon(wkt: GeoJsonInput, opts?: SpatialQueryOptions): unknown[];
  clip(a: GeoJsonInput, clipRegion: GeoJsonInput, opts?: GeometryOpOptions): GeoJsonFeatureCollection;
  intersect(a: GeoJsonInput, b: GeoJsonInput, opts?: GeometryOpOptions): GeoJsonFeatureCollection;
  union(a: GeoJsonInput, b: GeoJsonInput, opts?: GeometryOpOptions): GeoJsonFeatureCollection;
  difference(a: GeoJsonInput, b: GeoJsonInput, opts?: GeometryOpOptions): GeoJsonFeatureCollection;
  nearestPoint(point: LngLat | string, features: unknown, opts?: NearestPointOptions): NearestPointResult | null;
// 地形/高程分析（D14–D18）
  setElevationProvider(sampler: ElevationSampler | null): void;
  lineOfSight(from: LngLat, to: LngLat, opts?: LineOfSightOptions): Promise<LineOfSightResult>;
  profile(wkt: GeoJsonInput, opts?: ProfileOptions): Promise<ProfileResult>;
  floodSimulate(wkt: GeoJsonInput, height: number, opts?: FloodOptions): Promise<FloodResult>;
  slopeAspect(wkt: GeoJsonInput, opts?: SlopeAspectOptions): Promise<SlopeAspectResult>;
  skyline(lng: number, lat: number, opts?: SkylineOptions): Promise<SkylineResult>;
// 专题图
  addHeatmap(points: unknown, opts?: HeatmapOptions): unknown;
  addCluster(points: unknown, opts?: ClusterOptions): unknown;
  addChoropleth(geojson: unknown, valueField: string, opts?: ChoroplethOptions): unknown;
  addGridStat(bounds: Bounds, cellSize: number, data: unknown, opts?: GridStatOptions): unknown;
  addHexbin(points: unknown, opts?: HexbinOptions): unknown;
  addIsoline(gridData: IsolineGridData, opts?: IsolineOptions): unknown;
 // 图层操作
  setLayerZIndex(id: string, zIndex: number, opts?: Record<string, unknown>): void;
  moveLayerUp(id: string): void;
  moveLayerDown(id: string): void;
  moveLayerToTop(id: string): void;
  moveLayerToBottom(id: string): void;
  setFeatureStyle(layerId: string, featureId: string, style: unknown): void;
  setStyleByRule(layerId: string, ruleFn: StyleRuleFn): void;
  setLayerFilter(id: string, filterExpr: LayerFilterExpr | null): void;
  setLayerMinMaxZoom(id: string, min: number, max: number): void;
  setLayerExtent(id: string, bounds: Bounds | null): void;
  lockLayer(id: string): void;
  unlockLayer(id: string): void;
  layerGroup(name: string, ids: readonly string[]): LayerGroupHandle;
  layerSwitch(config: LayerSwitchConfig): LayerSwitchController;
  layerBlend(id: string, mode: LayerBlendMode): void;
  onLayerEvent(id: string, event: string, cb: EventHandler): () => void;
  getLayerLegend(id: string): LegendItem[];
  setLayerVisible(id: string, visible: boolean, opts?: Record<string, unknown>): unknown;
  setLayerOpacity(id: string, opacity: number, opts?: Record<string, unknown>): unknown;
  sortLayers(order: readonly string[], opts?: Record<string, unknown>): unknown;
  getLayer(id: string): unknown;
  getAllLayers(): unknown[];
  getLayerTree(): LayerTreeNode[];
  getLayerGroup(id: string): LayerGroupHandle | undefined;
  toGeoJSON(layerId: string): Record<string, unknown>;
  serializeState(): MapStateSnapshot;
  restoreState(state: MapStateSnapshot): void;
 // 导出反导
  exportPdf(opts?: { filename?: string; title?: string; width?: number; height?: number; quality?: number; autoDownload?: boolean }): Promise<Blob>;
  toWkt(id: string): string | string[] | null;
  toKml(layerId: string, opts?: { filename?: string; autoDownload?: boolean }): string;
  getFeaturesInExtent(bounds: Bounds, opts?: { layerIds?: readonly string[] }): unknown[];
 // 时间轴与时空
  createTimeline(opts?: TimelineOptions): TimelineController;
  getTimeline(): TimelineController | null;
  setTimeline(tl: TimelineController | null): void;
  setLayerTimeBinding(id: string, binding: LayerTimeBinding | null): void;
  addTimeSeriesService(config: TimeSeriesServiceConfig): TimeSeriesServiceHandle;
  addMovingFeature(track: unknown, opts?: MovingFeatureOptions): MovingFeatureHandle;
  addTrajectoryPlayback(track: unknown, opts?: TrajectoryPlaybackOptions): MovingFeatureHandle;
  exportTimelineFrames(opts?: ExportFramesOptions): Promise<Blob[]>;
 // 编排
  multiPaneLayout(config: MultiPaneConfig): MultiPaneHandle;
  syncMaps(maps: unknown[], opts?: SyncMapsOptions): SyncMapsHandle;
  differenceHighlight(geoA: unknown, geoB: unknown, opts?: DifferenceHighlightOptions): DifferenceHighlightHandle;
  insetMap(bounds: Bounds, opts?: InsetMapOptions): InsetMapHandle;
  magnifier(lng: number, lat: number, factor: number, opts?: MagnifierOptions): MagnifierHandle;
  responsiveLayout(): { stop(): void; remove(): void };
 // 定位与视图
  viewHistory(): ViewHistoryHandle;
  lockView(opts?: LockViewOptions): { locked: boolean; unlock(): void };
  unlockView(): void;
  animateAlong(path: unknown, opts?: AnimateAlongOptions): AnimateAlongHandle;
  showLocation(lng: number, lat: number, opts?: ShowLocationOptions): ShowLocationHandle;
  setLocateStyle(style: LocateStyleSpec): void;
  trackLocation(opts?: TrackLocationOptions): { stop(): void };
  stopTracking(): void;
  followLocation(enabled: boolean, opts?: FollowLocationOptions): void;
  getCurrentPosition(opts?: CurrentPositionOptions): Promise<LngLat>;
  addressToCoord(address: string, opts?: GeocodeOptions): Promise<LngLat[]>;
  coordToAddress(lng: number, lat: number, opts?: ReverseGeocodeOptions): Promise<string>;
  // ECharts 联动（按需引入 echarts，OL / Cesium 双引擎同契约）
  addEchartsLayer?(option: Record<string, unknown>, opts?: EchartsLayerOptions): Promise<EchartsGeoOverlay>;
  removeEchartsLayer?(id: string): boolean;
  clearEchartsLayers?(): void;
  [capability: string]: unknown;
}

export interface PageShell {
  /** 页面壳根元素，供扩展组件挂载 */
  readonly element: HTMLElement;
  readonly toolbar: readonly ToolInstance[];
  setToolbar(toolbar: ToolbarConfig | readonly ToolbarConfig[]): void;
  setStatusbar(statusbar: StatusbarConfig): void;
  setCursorCoord(coord: LngLat | null): void;
  setPanels(panels: PanelsConfig): void;
  setPopup(popup: PopupConfig): void;
  setTheme(theme: NonNullable<UiConfig['theme']>): void;
}

export interface MapPage {
  readonly id: string;
  /** 完整引擎 API，配置未覆盖的能力随时降级到命令式调用 */
  readonly map: MapEngineApi;
  /** 工具条/状态栏/面板 DOM 控制器 */
  readonly shell: PageShell;
  updateConfig(patch: Partial<MapPageConfig>): void;
  getTool(toolId: string): ToolInstance | undefined;
  on(event: MapEventName | string, cb: EventHandler): void;
  off(event: MapEventName | string, cb: EventHandler): void;
  destroy(): void;
}

/** 入口签名 */
export type CreateMapPage = (container: HTMLElement | string, config: MapPageConfig) => MapPage;
export type RegisterTool = (toolDef: CustomToolDef) => void;

/** 页面预设默认值（standard 为默认） */
export const DEFAULT_PRESETS: Record<PresetId, Pick<MapPageConfig, 'toolbar' | 'statusbar' | 'panels'>> = {
  blank: {
    toolbar: undefined,
    statusbar: { enabled: true, items: ['cursor-coord'] },
    panels: undefined,
  },
  standard: {
    toolbar: {
      position: 'top-right',
      orientation: 'vertical',
      items: [
        'zoom-in', 'zoom-out', 'locate', '-',
        'measure-distance', 'measure-area', '-',
        'layer-switch', 'fullscreen',
      ],
    },
    statusbar: {
      position: 'bottom-left',
      items: ['cursor-coord', 'zoom', 'scale'],
      cursorCoord: {
        format: 'decimal',
        precision: 6,
        crs: 'EPSG:4326',
        showLabel: true,
        placeholder: '移动鼠标查看经纬度',
      },
    },
    panels: { layers: { position: 'right', opened: true, width: 260 } },
  },
  analysis: {
    toolbar: [
      {
        position: 'top-right',
        orientation: 'vertical',
        items: ['zoom-in', 'zoom-out', 'locate', 'layer-switch', 'fullscreen'],
      },
      {
        position: 'left',
        orientation: 'vertical',
        grouped: true,
        items: ['query-box', 'draw', 'swipe', 'bookmark', 'export-image'],
      },
    ],
    statusbar: {
      position: 'bottom-left',
      items: ['cursor-coord', 'zoom', 'scale', 'center', 'crs', 'feature-count'],
      cursorCoord: { format: 'decimal', precision: 6, crs: 'EPSG:4326', showLabel: true },
    },
    panels: {
      layers: { position: 'right', opened: true },
      legend: { position: 'right', opened: false },
      timeline: { position: 'bottom', opened: false },
    },
  },
  dashboard: {
    toolbar: undefined,
    statusbar: { enabled: false },
    panels: { layers: false, legend: false, timeline: false, attrs: false },
  },
};

/** CursorCoordConfig 的默认占位，供 shell 实现合并 */
export const DEFAULT_CURSOR_COORD: Required<
  Pick<CursorCoordConfig, 'format' | 'precision' | 'crs' | 'showLabel' | 'placeholder'>
> = {
  format: 'decimal',
  precision: 6,
  crs: 'EPSG:4326',
  showLabel: true,
  placeholder: '移动鼠标查看经纬度',
};

