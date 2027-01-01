/**
 * MapLibre 引擎主实现（engines/maplibre）
 * 实现 ShellCapabilityContract 与 MapEngineApi，并对齐 Leaflet 全量契约能力；
 * MapLibre 特有亮点：GPU 矢量瓦片与要素拾取、3D 地形/建筑、旋转俯仰与 Globe 投影、
 * Style Spec 表达式直通、自定义 WebGL 图层、原生高 DPI 重渲染导出。
 */

import * as maplibregl from 'maplibre-gl';
import { feature as topoFeature } from 'topojson-client';
import type {
  AutoFitInput, BasemapOption, Bounds, BufferOptions, CswResult, EventHandler,
  GeoJsonFeature, GeoJsonFeatureCollection, GeoJsonGeometry, GeoJsonInput,
  GeometryOpOptions, LayerDef, LayerGroupHandle, LayerSwitchConfig, LayerSwitchController,
  LayerTreeNode, LegendItem, LngLat, MapEventName, MapStateSnapshot, NearestPointOptions,
  NearestPointResult, PopupHandle, PopupOptions, SelectModeHandle, SelectModeOptions,
  SelectModeType, ServiceBatchItem, ServiceBatchOptions, ServiceBatchResult, ServiceLayerHandle,
  ServiceStatus, SpatialQueryOptions, StyleInput, StyleRuleFn, SwipeController, SwipeOptions,
  BlinkController, TimelineController, TimelineOptions, WktUtils,
} from '../../types';
import type { CswQuery, MvtOptions, OgcApiOptions, PmtilesOptions, ServiceCapabilityInfo, TerrainOptions, TileJsonOptions, TmsOptions, WcsOptions, WpsExecuteOptions, WpsHandle } from '../../types/service-ext';
import type { WfsOptions, WfsTransactionOptions, WfsTransactionResult, WmtsCapabilitiesInfo } from '../../types/services';
import type { MapLibreCapabilityEntry, MapLibreCapabilityMatrix, MapLibreEngineOptions, MapLibreTerrainExtras, MapLibreExtrusionOptions, MapLibreCameraOptions, MapLibreLocalLabelOptions, MapLibreCogOptions } from '../../types/maplibre';
import { addLocalTextLabels, DEFAULT_LOCAL_IDEOGRAPH_FONT_FAMILY } from './maplibre-labels';
import {
  addColorRelief, addContourLines, addElevatedSymbols, addMultidirectionalHillshade,
} from './maplibre-terrain-advanced';
import type {
  MapLibreColorReliefOptions, MapLibreContourHandle, MapLibreContourOptions,
  MapLibreElevatedSymbolsOptions, MapLibreMultidirectionalHillshadeOptions,
} from './maplibre-terrain-advanced';
import { add3dTilesWithThree } from './maplibre-3d-tiles';
import type { MapLibre3dTilesOptions } from './maplibre-3d-tiles';
import {
  addMltStyle, enableAttributeTransformForPrefix, registerAttributeTransformProtocol,
} from './maplibre-protocols';
import type { MapLibreAttributeTransformOptions, MapLibreMltStyleOptions } from './maplibre-protocols';
import {
  addIdentityImage, addPolarStereographic, addUtmZone32N, registerCrsProjection,
  setMapProjection, unregisterCrsProjection,
} from './maplibre-projections';
import type {
  MapLibreCrsDefinition, MapLibreIdentityOptions, MapLibrePolarOptions, MapLibreUtmOptions,
} from './maplibre-projections';
import {
  addCrossMeridianLine, addGlobeExtrusion, addGlobeTerrainHeatmap, setGlobeAtmosphere,
  setRenderWorldCopies, setSkyFog,
} from './maplibre-globe-advanced';
import type {
  MapLibreAtmosphereOptions, MapLibreCrossMeridianOptions, MapLibreGlobeExtrusionOptions,
  MapLibreGlobeHeatmapOptions, MapLibreSkyFogOptions,
} from './maplibre-globe-advanced';
import {
  addCanvasSource, addFallbackImageSymbols, addStretchableImage, addVideoSource,
  startLiveTrack, updateGeoJsonFeature,
} from './maplibre-dynamic-sources';
import type {
  MapLibreCanvasSourceOptions, MapLibreFallbackImageOptions, MapLibreLiveTrackOptions,
  MapLibreStretchableImageOptions, MapLibreVideoSourceOptions,
} from './maplibre-dynamic-sources';
import {
  addGeneratedIcon, addVariablePlacementLabels, findFirstSymbolLayerId, insertLayerBelowLabels,
  setLabelCase, setMapLanguage, setRichTextLabels, setSymbolFilter, startGpuIconAnimation,
} from './maplibre-labels-advanced';
import type {
  MapLibreGeneratedIconOptions, MapLibreIconAnimationOptions,
  MapLibreRichTextSegment, MapLibreVariableLabelOptions,
} from './maplibre-labels-advanced';
import {
  addFollowMouseSymbol, addGradientLine, addRoundedExtrusion, setSourceTileLod,
  setVanishingPointPadding, setZoomBuildingColor, startCameraOrbit,
} from './maplibre-expressions-advanced';
import type {
  MapLibreFollowMouseOptions, MapLibreGradientLineOptions,
  MapLibreOrbitOptions, MapLibreRoundedExtrusionOptions,
} from './maplibre-expressions-advanced';
import {
  addNavigationControls, enableBoxSelection, enableFirstPersonWalk, enableHashRouting,
  isWebGlSupported, restrictPanningArea, setInteractionHandlers, startPerformanceMonitor,
} from './maplibre-interaction-advanced';
import type {
  MapLibreBoxSelectionOptions, MapLibreFirstPersonOptions, MapLibreInteractionOptions,
  MapLibreNavigationControlsOptions, MapLibrePerformanceStats,
} from './maplibre-interaction-advanced';
import {
  addHtmlClusters, addIndoorExtrusion, addPopulationDensity,
} from './maplibre-indoor-cluster';
import type {
  MapLibreDensityOptions, MapLibreHtmlClustersOptions, MapLibreIndoorExtrusionOptions,
} from './maplibre-indoor-cluster';
import {
  getCenterElevation, isCooperativeGesturesEnabled,
  setAttributionPosition, setCenterClampedToGround, setCooperativeGestures,
} from './maplibre-map-options';
import {
  addAnimatedIcon, addImageSeries, addRemoteSvgSymbol,
  setFontFaces, setMissingStyleImageResolver, useWebFont,
} from './maplibre-symbols-advanced';
import type {
  MapLibreAnimatedIconOptions, MapLibreImageSeriesOptions, MapLibreMissingImageResolver,
  MapLibreRemoteSvgOptions, MapLibreWebFontOptions,
} from './maplibre-symbols-advanced';
import {
  addGlobeSimpleCustomLayer, addGlobeTileMeshCustomLayer,
  flyToGlobeWithConsistentSize, getGlobeZoomAdjustment,
} from './maplibre-globe-custom';
import type {
  MapLibreGlobeConsistentFlyOptions, MapLibreGlobeSimpleLayerOptions, MapLibreGlobeTileMeshOptions,
} from './maplibre-globe-custom';
import {
  addPolarGeoJson, importProjectionHandlerInWorkers,
} from './maplibre-projections';
import type { MapLibrePolarGeoJsonOptions } from './maplibre-projections';
import { geocodeWithNominatim } from './maplibre-geocoder';
import type { MapLibreNominatimOptions } from './maplibre-geocoder';
import { addQuantizedMeshTerrain } from './maplibre-terrain-quantized';
import type { MapLibreQuantizedMeshOptions, MapLibreQuantizedMeshHandle } from './maplibre-terrain-quantized';
import { addBabylonModel } from './maplibre-babylon';
import type { MapLibreBabylonOptions, MapLibreBabylonHandle } from './maplibre-babylon';
import { addTerraDrawControl, addMapboxDrawControl } from './maplibre-third-party-draw';
import type {
  MapLibreTerraDrawOptions, MapLibreTerraDrawHandle,
  MapLibreMapboxDrawOptions, MapLibreMapboxDrawHandle,
} from './maplibre-third-party-draw';
import { addLocalGeoJsonFileLoader } from './maplibre-local-files';
import type { MapLibreLocalGeoJsonOptions, MapLibreLocalGeoJsonHandle } from './maplibre-local-files';
import { addPhotosphere } from './maplibre-photosphere';
import type { MapLibrePhotosphereOptions, MapLibrePhotosphereHandle } from './maplibre-photosphere';
import { createScrollStory } from './maplibre-scroll-story';
import type { MapLibreScrollStoryOptions, MapLibreScrollStoryHandle } from './maplibre-scroll-story';
import { SdkError } from '../../types/common';
import { OFFLINE_GRID_ID, resolveBasemapOptionKey } from '../../shared/basemap-presets';
import { transformCoord } from '../../shared/coord-transform';
import { parseCsvWithCoords, parseCoordList } from '../../shared/data-parsers';
import { parseKmlGpx, asFeatureCollection } from '../../shared/geojson-parsers';
import { createSpriteRegistry } from '../../shared/sprite-registry';
import {
  analyzeBuffer, analyzeGeometryOp, buildCircleGeometry, collectPositions,
  findNearestFeature,
} from '../../shared/geometry-analysis';
import { jpegToPdf } from '../../shared/pdf-writer';
import { normalizeGeometryInput, parseWkt, stringifyWkt } from '../../shared/wkt-parser';
import { parseWkb } from '../../shared/wkb-parser';
import { MapLibreLayerManager, buildGeoJsonSpec, styleToPaint } from './maplibre-layers';
import type { MapLibreLayerRecord } from './maplibre-layers';
import { MapLibreInteractionController } from './maplibre-interaction';
import { MapLibreEditController } from './maplibre-edit';
import { MapLibreLocationController } from './maplibre-location';
import { createMapLibreEcharts } from './maplibre-echarts';
import type { MapLibreEchartsApi } from './maplibre-echarts';
import { createMapLibreOverlayExtensions } from './maplibre-overlay';
import {
  addArcgisRest, addCog, addCsw, addMvt, addOgcApiCoverages, addOgcApiFeatures,
  addOgcApiMaps, addOgcApiTiles, addPmtiles, addServiceBatch, addTerrain, addTileJson,
  addTms, addWcs, addWfs, addWms, addWmts, addWmtsFromCapabilities, addWps, addXyz,
  asServiceHandle, ensureMapLibreProtocols, executeWfsTransaction, fetchWfsGeoJson,
  getWmtsCapabilities, offlineGridSpec, parseShapefileFeatures, unsupported3d,
} from './maplibre-services';
import {
  addMapLibreTimeSeriesService, addMapLibreTrajectoryPlayback, createMapLibreTimeline,
  exportMapLibreTimelineFrames,
} from './maplibre-timeline';
import type { MapLibreTimelineHost } from './maplibre-timeline';
import {
  addMapLibreCluster, addMapLibreHeatmap, addMapLibreChoropleth,
  addMapLibreGridStat, addMapLibreHexbin, addMapLibreIsoline,
} from './maplibre-thematic';
import {
  addFlyLine, addFlowLine, addImageOverlay, addMarkerIcon, addPatternFill, addPulsePoint,
  addRadarScan, addSpriteAnimation, addVideoOverlay, addWaterWave, addWktImage, addWktImageTrack,
  clearMapLibreEffects, pauseMapLibreEffect, resumeMapLibreEffect,
} from './maplibre-effects';
import type { MapLibreEffectHost } from './maplibre-effects';
import {
  addCustomWebGlLayer, addExtrusion, getStyleSpec, highlightVectorFeature, makeDataStep,
  makeZoomInterpolate, queryVectorFeatures, resetRotation, rotateView, setCamera,
  setLight, setPaintProperty, setPitch, setProjection, setSky,
} from './maplibre-highlights';
import type { MapLibreHighlightDeps } from './maplibre-highlights';
import {
  createMapLibreDifferenceHighlight, createMapLibreInsetMap, createMapLibreMagnifier,
  createMapLibreMultiPaneLayout, createMapLibreOverviewMap, createMapLibreResponsiveLayout,
  createMapLibreSwipeOverlay, syncMapLibreMaps,
} from './maplibre-composition';
import type { MapLibreCompositionHost } from './maplibre-composition';
import { EventBus, blobToDataUrl, downloadBlob, featureBounds, isBounds, mergeBounds, nextId, normalizeFeatureCollection } from './maplibre-utils';
import type { EditFeatureHandle, EditFeatureOptions, SnapHandle, SnapOptions } from '../../types/interaction';
import type { ClusterOptions, ChoroplethOptions, HeatmapOptions } from '../../types/analysis';
import type { GridStatOptions, HexbinOptions, IsolineGridData, IsolineOptions } from '../../types/thematic';
import type {
  EffectHandle, FlowLineOptions, FlyLineOptions, ImageOverlayOptions, ImageTrackOptions,
  MarkerIconOptions, PatternFillOptions, PulsePointOptions, RadarScanOptions,
  SpriteAnimationOptions, VideoOverlayOptions, WaterWaveOptions, WktImageHandle, WktImageOptions,
} from '../../types/effects';
import type {
  DifferenceHighlightHandle, DifferenceHighlightOptions, InsetMapHandle, InsetMapOptions,
  MagnifierHandle, MagnifierOptions, MultiPaneConfig, MultiPaneHandle,
  ResponsiveLayoutHandle, SyncMapsHandle, SyncMapsOptions,
} from '../../types/composition';
import type {
  AnimateAlongHandle, AnimateAlongOptions, CurrentPositionOptions, FollowLocationOptions,
  GeocodeOptions, LocateStyleSpec, LockViewOptions, ReverseGeocodeOptions,
  ShowLocationHandle, ShowLocationOptions, TrackLocationOptions, ViewHistoryHandle,
} from '../../types/location';
import type {
  ExportFramesOptions, LayerTimeBinding, MovingFeatureHandle, MovingFeatureOptions,
  TimeSeriesServiceConfig, TimeSeriesServiceHandle, TrajectoryPlaybackOptions,
} from '../../types/timeline';
import type { EchartsGeoOverlay, EchartsLayerOptions } from '../../types/echarts';
import type { LayerBlendMode, LayerFilterExpr } from '../../types/analysis';
import type { SpriteRegistry } from '../../types/style';

/** MapLibre 引擎能力矩阵：对齐 Leaflet 全部能力，并体现 MapLibre 原生 GPU / 3D / 相机亮点 */
export const MAPLIBRE_CAPABILITY_MATRIX: MapLibreCapabilityMatrix = {
  viewer: { supported: true, note: 'maplibregl.Map，WebGL/GPU 矢量与栅格渲染' },
  'basemap:switch': { supported: true, note: '统一底图切换，默认离线经纬网，支持天地图/XYZ/WMTS' },
  'layer:imagery': { supported: true, note: 'XYZ / TMS / WMTS / WMS / ArcGIS REST / TileJSON 原生 raster source' },
  'layer:vector': { supported: true, note: 'GeoJSON / WKT / WKB / KML / GPX / CSV / CoordList / TopoJSON / WFS / OGC API Features' },
  'layer:control': { supported: true, note: 'Style Spec 数据驱动表达式、属性过滤、缩放范围、图层树与分组' },
  'view:flyTo': { supported: true, note: '原生 flyTo / easeTo 曲线相机动画，支持 bearing 与 pitch' },
  'view:fitBounds': { supported: true },
  'view:rotate': { supported: true, note: 'MapLibre 原生 bearing 自由旋转与回正' },
  'view:pitch': { supported: true, note: '原生 0–85° 俯仰倾斜视角' },
  'view:history': { supported: true, note: 'viewHistory / lockView / animateAlong / showLocation / 持续定位' },
  'view:geocode': { supported: true, note: 'addressToCoord / coordToAddress，可注入 provider' },
  'view:globe': { supported: true, note: 'MapLibre 原生 Globe 球体投影、墨卡托与自定义 CRS 自由切换' },
  'measure:distance': { supported: true, note: '球面大地线距离，实时绘制预览' },
  'measure:area': { supported: true, note: '球面多边形面积' },
  'measure:angle': { supported: true, note: '三点夹角' },
  'analysis:geometry': { supported: true, note: 'buffer / clip / intersect / union / difference / nearestPoint / 空间查询' },
  'layer:thematic': { supported: true, note: '原生 GPU heatmap、原生 cluster 聚合、分级填色 step 表达式、网格/六边形/等值线' },
  'service:ogc': { supported: true, note: 'WFS/WFS-T、WMTS Capabilities、WMS 1.3.0 自定义协议轴序、WCS、OGC API、TMS、TileJSON、CSW、WPS' },
  'effect:texture': { supported: true, note: 'image source 覆盖图 + Canvas 投影动效，兼容旋转俯仰' },
  'compare:swipe': { supported: true, note: '双 MapLibre 实例真裁剪卷帘，支持瓦片/矢量/3D 地形' },
  'compare:blink': { supported: true, note: '图层交替显隐闪烁对比' },
  'interaction:draw': { supported: true, note: 'draw / hoverTooltip / addContextMenu / selectMode / 空间量测' },
  'interaction:edit': { supported: true, note: 'editFeature 顶点拖拽/平移/删点，snapToFeature 顶点与边吸附' },
  'export:image': { supported: true, note: 'setPixelRatio 原生高 DPI WebGL 重渲染，PNG / JPEG / PDF' },
  'composition:overviewMap': { supported: true, note: '鹰眼 / 画中画 / 放大镜 / 多窗格联动 / 差异高亮 / 响应式重排' },
  'timeline:basic': { supported: true, note: '时间轴与原生表达式时间过滤、时序服务、插值轨迹回放与逐帧导出' },
  'overlay:three-deck': { supported: true, note: 'Three.js / deck.gl 叠加；deck.gl MapView 与 MapLibre 相机原生同尺度' },
  'overlay:echarts': { supported: true, note: 'ECharts 地理坐标系联动，map.project 实时投影' },
  'layer:mvt': { supported: true, note: '原生 vector source + GPU 矢量瓦片渲染，queryRenderedFeatures 要素拾取与高亮' },
  'layer:terrain': { supported: true, note: 'MapLibre 原生 raster-dem + setTerrain + hillshade + sky 三维地形' },
  'terrain:contours': { supported: true, note: 'maplibre-contour 从 DEM 动态切分等高线矢量瓦片并标注高程' },
  'terrain:multidirectional-hillshade': { supported: true, note: 'hillshade-method: multidirectional 多光源彩色山体阴影' },
  'terrain:color-relief': { supported: true, note: 'color-relief 图层 + ["elevation"] 插值色带，支持内置与自定义高程色带' },
  'terrain:elevated-symbols': { supported: true, note: 'symbol-height-offset 数据驱动标注随地形悬浮抬升' },
  'layer:3d-extrusion': { supported: true, note: 'fill-extrusion 3D 建筑挤出与垂直渐变' },
  'layer:vector-tile-pick': { supported: true, note: 'MVT / PMTiles GPU 要素拾取与表达式高亮' },
  'style:expressions': { supported: true, note: 'MapLibre Style Spec 表达式直通（setPaintProperty / setFilter）' },
  'layer:custom-webgl': { supported: true, note: 'CustomLayerInterface 原生 WebGL2 图层与贴地网格/高程立点，共享 GL 上下文' },
  'layer:cog': { supported: true, note: 'COG 云优化 GeoTIFF：cog:// 协议 + HTTP Range 按需读取，支持 RGB / 色带 / DEM' },
  'style:local-labels': { supported: true, note: 'localIdeographFontFamily 本机 CJK 字形，离线中文标注不依赖远程 glyphs' },
  'layer:3d-tiles': { supported: true, note: 'maplibre-gl-three + 3d-tiles-renderer 挂载 3D Tiles，THREE.Raycaster 在 LocalSpace/ECEF 间射线拾取' },
  'layer:mlt': { supported: true, note: 'MLT 矢量瓦片样式接入，支持 addProtocol 解码 MVT 并改写要素属性' },
  'protocol:attribute-transform': { supported: true, note: 'addProtocol + pbf / @mapbox/vector-tile / vt-pbf 属性变换管线' },
  'projection:non-mercator': { supported: true, note: 'proj4 + addProjection 非墨卡托投影：EPSG:3413 极方位、EPSG:25832 UTM、内置 identity 与自定义 CRS' },
  'view:globe-advanced': { supported: true, note: '大气光照、世界副本、跨 180° 经线折返、球体地形热力图与天空雾效' },
  'source:dynamic-canvas': { supported: true, note: 'Canvas / Video 逐帧纹理源、可拉伸九宫格图标、coalesce 降级图标与实时 GeoJSON 数据流' },
  'style:labels-advanced': { supported: true, note: 'format 富文本、多语言切换、大小写、可变锚点偏移、标注下插层、符号过滤与生成图标动画' },
  'style:expressions-advanced': { supported: true, note: 'line-gradient / line-dasharray、圆角挤出、缩放着色、高俯仰 LOD、环绕相机与跟随鼠标符号' },
  'interaction:advanced': { supported: true, note: '交互 handler 开关、协同手势、区域约束、Shift 框选、性能监视、URL hash 路由与第一人称漫游' },
  'layer:indoor-3d': { supported: true, note: '室内楼层平面 3D 挤出（height / base_height / level 过滤）' },
  'layer:html-clusters': { supported: true, note: 'clusterProperties 分级统计 + HTML SVG 环形图聚类 Marker' },
  'camera:above-ground': { supported: true, note: 'centerClampedToGround: false + elevation + maxPitch > 90，相机中心高于地面' },
  'interaction:cooperative-gestures': { supported: true, note: 'cooperativeGestures 协作手势与 cooperativegestureprevented 提示' },
  'ui:attribution-control': { supported: true, note: 'AttributionControl 自定义位置与开关' },
  'style:image-symbols-advanced': { supported: true, note: 'setMissingStyleImageResolver 远程 SVG、StyleImageInterface 动画图标、image source 帧序列' },
  'style:web-fonts': { supported: true, note: 'document.fonts.load Web Font 标注与 style font-faces 字体文件/unicode-range' },
  'layer:globe-custom': { supported: true, note: 'Globe 自适应 projectTile 自定义 WebGL 层、createTileMesh 细分瓦片网格与高纬度缩放补偿' },
  'projection:worker-geojson': { supported: true, note: 'importScriptInWorkers 注入 proj4 投影处理器，GeoJSON 在非墨卡托投影下正确切片' },
  'service:geocoding': { supported: true, note: 'Nominatim 正向地理编码纯 fetch 封装，支持自定义 endpoint 与 fetchImpl' },
  'terrain:quantized-mesh': { supported: true, note: 'quantized-mesh 3D Tiles 地形 as raster-dem，支持 setTerrain、hillshade 与贴地 draping' },
  'overlay:babylonjs': { supported: true, note: 'Babylon.js Custom Style Layer 共享 GL 上下文渲染 glTF 模型，随相机同步' },
  'interaction:third-party-draw': { supported: true, note: 'Terra Draw / Mapbox GL Draw 第三方绘制控件与 MapLibre 类名兼容及球面面积计算' },
  'data:local-geojson': { supported: true, note: 'File System Access API 选本地 GeoJSON，回退 input[type=file]，按几何类型自动分层' },
  'overlay:photosphere': { supported: true, note: '360° 全景球与实时底图混合、拖拽环视与平滑进出' },
  'story:scroll': { supported: true, note: '滚动叙事：章节可见性检测驱动 flyTo 相机与章节高亮' },
  'layer:i3s': { supported: false, note: '引擎模型限制：I3S 为三维引擎专属能力' },
  'layer:blend-css': { supported: true, note: 'WebGL 画布 CSS mix-blend-mode 合成' },
  'data:reproject': { supported: true, note: 'crs / srsName 自动归算到 EPSG:4326' },
};

export function unsupported(name: string): never {
  throw new SdkError('CAPABILITY_UNSUPPORTED', `MapLibre 引擎暂未实现：${name}`);
}

export interface MapLibreEngineOptionsInternal extends MapLibreEngineOptions {
  view?: {
    center?: LngLat;
    zoom?: number;
    bounds?: Bounds;
    minZoom?: number;
    maxZoom?: number;
    bearing?: number;
    pitch?: number;
    projection?: string;
  };
  autoFit?: AutoFitInput;
}

export interface MapLibreEngine
  extends MapLibreHighlightDeps, MapLibreTimelineHost, MapLibreEffectHost, MapLibreCompositionHost, WktUtils {
  readonly map: maplibregl.Map;
  readonly mapHost: HTMLElement;
  readonly sprites: SpriteRegistry;
  readonly bus: EventBus;
}

export class MapLibreEngineImpl implements MapLibreEngine {
  readonly map: maplibregl.Map;
  /** 本机 CJK 字形字体栈（MapLibre localIdeographFontFamily） */
  readonly localIdeographFontFamily: string | false;
  readonly sprites: SpriteRegistry = createSpriteRegistry();
  readonly bus = new EventBus();
  readonly layers: MapLibreLayerManager;
  readonly interaction: MapLibreInteractionController;
  readonly editController: MapLibreEditController;
  readonly locationController: MapLibreLocationController;
  private readonly echartsApi: MapLibreEchartsApi;
  private readonly overlayFacade: { api: Record<string, unknown>; dispose(): void };
  private readonly bookmarks = new Map<string, { center: LngLat; zoom: number; bearing: number; pitch: number }>();
  private readonly activeEffects = new Set<string>();
  private readonly ownedCleanups: Array<() => void> = [];
  private readonly serviceStatus = new Map<string, ServiceStatus>();
  private swipeState: SwipeController | null = null;
  private blinkTimer: ReturnType<typeof setInterval> | null = null;
  private timeline: TimelineController | null = null;
  private destroyed = false;
  private blinkPair: [string, string] | null = null;
  private resizeObserver: ResizeObserver | null = null;

  constructor(readonly mapHost: HTMLElement, private readonly opts: MapLibreEngineOptionsInternal = {}) {
    ensureMapLibreProtocols();
    const view = opts.view;
    const center: LngLat = view?.center ?? [116.397, 39.908];
    const zoom = view?.zoom ?? 12;
    this.localIdeographFontFamily = opts.localIdeographFontFamily ?? DEFAULT_LOCAL_IDEOGRAPH_FONT_FAMILY;
    this.map = new maplibregl.Map({
      container: mapHost,
      style: { version: 8, sources: {}, layers: [] },
      center: center as never,
      zoom,
      minZoom: view?.minZoom ?? 0,
      maxZoom: view?.maxZoom ?? 22,
      bearing: view?.bearing ?? 0,
      pitch: view?.pitch ?? 0,
      maxPitch: 85, // MapLibre 默认 60°，放开到能力矩阵声明的 85°
      attributionControl: opts.attributionControl ?? true,
      antialias: opts.antialias ?? true,
      preserveDrawingBuffer: true,
      localIdeographFontFamily: this.localIdeographFontFamily,
      ...(opts.mapOptions ?? {}),
    } as maplibregl.MapOptions);
    if (opts.navigationControl) this.map.addControl(new maplibregl.NavigationControl(), 'top-right');
    if (opts.scaleControl) this.map.addControl(new maplibregl.ScaleControl(), 'bottom-right');
    this.layers = new MapLibreLayerManager({ map: this.map, bus: this.bus, onBounds: (b) => {
      if (opts.autoFit !== false && !opts.view?.center) this.fitBounds(b);
    } });
    this.interaction = new MapLibreInteractionController({
      map: this.map, mapHost, bus: this.bus, layers: this.layers,
      getLayerRecords: () => this.layers.getAll(),
      addVectorFeatures: (id, features, o) => this.addVectorFeatures(id, features, o),
      setVectorLayer: (id, features, o) => this.setVectorLayer(id, features, o),
    });
    this.editController = new MapLibreEditController({
      map: this.map, mapHost, layers: this.layers,
      commitFeature: (layerId, feature) => this.commitFeature(layerId, feature),
    });
    this.locationController = new MapLibreLocationController(this.map);
    this.echartsApi = createMapLibreEcharts({ map: this.map, container: mapHost });
    this.overlayFacade = createMapLibreOverlayExtensions(this.map, mapHost, this.bus);
    Object.assign(this, this.overlayFacade.api);
    this.bindEvents();
    this.addOfflineGrid();
    if (view?.projection === 'globe') this.setProjectionType('globe');
    if (view?.bounds) this.fitBounds(view.bounds, 0);
    requestAnimationFrame(() => { if (!this.destroyed) this.map.resize(); });
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed) this.map.resize();
      });
      this.resizeObserver.observe(mapHost);
    }
  }

  /** 内置离线经纬网底图：无令牌、零网络，随缩放自动调整密度并标注经纬度 */
  private addOfflineGrid(): void {
    const { def, spec } = offlineGridSpec();
    this.layers.register(def, spec);
    this.layers.setZIndex(def.id, -1000);
  }

  private bindEvents(): void {
    const emitView = (type: string): void => this.bus.emit(type, this.getViewState());
    this.map.on('click', (e) => {
      const ll: LngLat = [e.lngLat.lng, e.lngLat.lat];
      this.bus.emit('click', { lngLat: ll });
      const hit = this.interaction.pickFeature([e.point.x, e.point.y]);
      if (hit) this.bus.emit('featureclick', {
        lngLat: ll, layerId: hit.layerId, properties: hit.feature.properties ?? {},
        geometryType: hit.geometryType, feature: hit.feature,
      });
    });
    this.map.on('dblclick', (e) => this.bus.emit('dblclick', { lngLat: [e.lngLat.lng, e.lngLat.lat] }));
    this.map.on('contextmenu', (e) => this.bus.emit('rightclick', { lngLat: [e.lngLat.lng, e.lngLat.lat] }));
    this.map.on('mousemove', (e) => this.bus.emit('hover', { lngLat: [e.lngLat.lng, e.lngLat.lat] }));
    this.map.on('moveend', () => emitView('moveend'));
    this.map.on('zoomend', () => {
      this.layers.applyZoomRange(this.map.getZoom());
      emitView('zoomend');
    });
    this.map.on('rotateend', () => emitView('rotateend'));
    this.map.on('pitchend', () => emitView('pitchend'));
    this.map.on('error', (e) => this.bus.emit('error', e));
    this.bus.emit('loadstart', {});
    this.map.once('load', () => this.bus.emit('loadend', {}));
  }

  on(event: MapEventName | string, cb: EventHandler): void { this.bus.on(event, cb); }
  off(event: MapEventName | string, cb: EventHandler): void { this.bus.off(event, cb); }
  getCapabilities(): MapLibreCapabilityMatrix { return MAPLIBRE_CAPABILITY_MATRIX; }
  getCapabilityEntry(key: string): MapLibreCapabilityEntry | undefined { return MAPLIBRE_CAPABILITY_MATRIX[key]; }

  // ---------- 视图与相机 ----------
  getViewState(): { center: LngLat; zoom: number; scale: number; rotation?: number } {
    const c = this.map.getCenter();
    const zoom = this.map.getZoom();
    // MapLibre 使用 512px 瓦片，scale 统一为「米/像素」
    const scale = (78271.51696 * Math.cos((c.lat * Math.PI) / 180)) / Math.pow(2, zoom);
    return { center: [c.lng, c.lat], zoom, scale, rotation: this.map.getBearing() };
  }
  getMapLibreViewState(): { center: LngLat; zoom: number; bounds: Bounds; scale: number; bearing: number; pitch: number } {
    const c = this.map.getCenter();
    const b = this.map.getBounds();
    const zoom = this.map.getZoom();
    const scale = (78271.51696 * Math.cos((c.lat * Math.PI) / 180)) / Math.pow(2, zoom);
    return {
      center: [c.lng, c.lat], zoom,
      bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
      scale, bearing: this.map.getBearing(), pitch: this.map.getPitch(),
    };
  }
  getBounds(): Bounds {
    const b = this.map.getBounds();
    return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  }
  getZoom(): number { return this.map.getZoom(); }
  getBearing(): number { return this.map.getBearing(); }
  getPitch(): number { return this.map.getPitch(); }

  flyTo(target: LngLat | Bounds, opts: Record<string, unknown> = {}): void {
    if (isBounds(target)) {
      this.map.fitBounds(target as never, { padding: Number(opts.padding ?? 20), duration: Number(opts.duration ?? 1000) });
      return;
    }
    setCamera(this, {
      center: target as LngLat, zoom: opts.zoom as number | undefined,
      bearing: opts.bearing as number | undefined, pitch: opts.pitch as number | undefined,
      duration: opts.duration as number | undefined,
    });
  }
  fitBounds(bounds: Bounds, padding = 20): void {
    if (isBounds(bounds)) this.map.fitBounds(bounds as never, { padding, duration: 600 });
  }
  fitToLayer(id: string, _opts?: AutoFitInput): boolean {
    const rec = this.layers.get(id);
    const b = rec?.extent ?? featureBounds(rec?.features?.features ?? []);
    if (!b) return false;
    this.fitBounds(b);
    return true;
  }
  fitToLayers(ids: readonly string[], _opts?: AutoFitInput): boolean {
    const list = ids.map((id) => {
      const r = this.layers.get(id);
      return r?.extent ?? featureBounds(r?.features?.features ?? []);
    }).filter(isBounds);
    const merged = mergeBounds(list);
    if (!merged) return false;
    this.fitBounds(merged);
    return true;
  }
  fitWktBounds(bounds: Bounds, _autoFit?: AutoFitInput): void { this.fitBounds(bounds); }
  zoomBy(delta: number): void { this.map.setZoom(this.map.getZoom() + delta); }
  resetView(): void {
    const start = this.getInitialView();
    this.map.easeTo({ center: start.center as never, zoom: start.zoom, bearing: 0, pitch: 0, duration: 600 });
  }
  private getInitialView(): { center: LngLat; zoom: number } {
    return { center: this.opts.view?.center ?? [116.397, 39.908], zoom: this.opts.view?.zoom ?? 12 };
  }
  setMinMaxZoom(min: number, max: number): void { this.map.setMinZoom(min); this.map.setMaxZoom(max); }
  rotateView(angle: number, opts: { duration?: number; onComplete?: () => void } = {}): void { rotateView(this, angle, opts); }
  resetRotation(opts: { duration?: number; onComplete?: () => void } = {}): void { resetRotation(this, opts); }
  setPitchValue(pitch: number, duration = 600): void { setPitch(this, pitch, duration); }
  setProjectionType(type: 'mercator' | 'globe'): void { setProjection(this, type); }
  setCamera(opts: MapLibreCameraOptions): void { setCamera(this, opts); }
  setSky(opts: Parameters<typeof setSky>[1] = {}): void { setSky(this, opts); }
  setLight(opts: Parameters<typeof setLight>[1] = {}): void { setLight(this, opts); }
  locateMe(opts: Record<string, unknown> = {}): unknown {
    return this.locationController.getCurrentPosition(opts).then((ll) => {
      this.flyTo(ll, { zoom: Number(opts.zoom ?? 14) });
      this.showLocation(ll[0], ll[1], { pulse: true });
      return ll;
    });
  }
  overviewMap(opts: { enabled?: boolean; collapsed?: boolean; collapsible?: boolean; size?: [number, number] } = {}): HTMLElement | null {
    return createMapLibreOverviewMap(this, opts);
  }

  // ---------- MapLibre 特有亮点 API ----------
  setTerrainExtras(opts: MapLibreTerrainExtras & { url?: string } = {}): unknown {
    if (opts.url) return this.addTerrain(opts.url, opts as TerrainOptions);
    if (opts.exaggeration !== undefined) {
      const terrain = this.map.getTerrain();
      if (terrain) this.map.setTerrain({ ...terrain, exaggeration: opts.exaggeration });
    }
    if (opts.sky !== false) setSky(this);
    return { supported: true, exaggeration: opts.exaggeration ?? 1.5 };
  }
  addExtrusion(data: GeoJsonFeatureCollection | LngLat[] | string, opts?: MapLibreExtrusionOptions) {
    return addExtrusion(this, data, opts);
  }
  setPaintProperty(layerId: string, property: string, value: unknown): boolean {
    return setPaintProperty(this, layerId, property, value);
  }
  getStyleSpec(): Record<string, unknown> { return getStyleSpec(this); }
  queryVectorFeatures(layerIds: readonly string[], bounds?: Bounds): Array<Record<string, unknown>> {
    return queryVectorFeatures(this, layerIds, bounds);
  }
  highlightVectorFeature(layerId: string, keyField: string, value: string | number) {
    return highlightVectorFeature(this, layerId, keyField, value);
  }
  addCustomWebGlLayer(layer: maplibregl.CustomLayerInterface, beforeId?: string): void { addCustomWebGlLayer(this, layer, beforeId); }
  /** 离线中文标注：本机 CJK 字形渲染，无需远程 glyphs PBF */
  addLocalTextLabels(features: GeoJsonFeatureCollection, opts?: MapLibreLocalLabelOptions) {
    return addLocalTextLabels(this, features, opts);
  }
  /** 等高线：DEM 动态计算等高线矢量瓦片 + 主线高程标注 */
  addContourLines(opts?: MapLibreContourOptions): MapLibreContourHandle { return addContourLines(this, opts); }
  /** 多向山体阴影：hillshade-method = multidirectional */
  addMultidirectionalHillshade(opts?: MapLibreMultidirectionalHillshadeOptions) {
    return addMultidirectionalHillshade(this, opts);
  }
  /** 高程色彩浮雕：color-relief 图层 + 高程插值色带 */
  addColorRelief(opts?: MapLibreColorReliefOptions) { return addColorRelief(this, opts); }
  /** 随地形悬浮抬升的 3D 标注（symbol-height-offset） */
  addElevatedSymbols(features: GeoJsonFeatureCollection, opts?: MapLibreElevatedSymbolsOptions) {
    return addElevatedSymbols(this, features, opts);
  }
  /** 3D Tiles + Three.js 图层，返回 THREE.Raycaster 射线拾取句柄 */
  add3dTilesWithThree(opts?: MapLibre3dTilesOptions) { return add3dTilesWithThree(this, opts); }
  /** 注册 addProtocol 属性变换协议：解码 MVT → 改写要素属性 → 重编码 */
  registerAttributeTransformProtocol(opts?: MapLibreAttributeTransformOptions) {
    return registerAttributeTransformProtocol(opts);
  }
  /** 为指定瓦片 URL 前缀启用属性变换 */
  enableAttributeTransformForPrefix(protocol: string, urlPrefix: string): void {
    enableAttributeTransformForPrefix(this.map, protocol, urlPrefix);
  }
  /** 从 MLT Style JSON 提取矢量源与图层叠加到当前样式 */
  addMltStyle(opts?: MapLibreMltStyleOptions) { return addMltStyle(this, opts); }
  /** 注册自定义平面 CRS（proj4 + addProjection） */
  registerCrsProjection(def: MapLibreCrsDefinition): void { registerCrsProjection(def); }
  /** 卸载已注册的自定义 CRS */
  unregisterCrsProjection = unregisterCrsProjection;
  /** 切换地图投影（mercator / globe / identity / EPSG:xxxx） */
  setMapProjection(name: string): void { setMapProjection(this.map, name, this.layers); }
  /** 北极极方位立体投影（EPSG:3413）+ NASA GIBS {bbox} WMS */
  addPolarStereographic(opts?: MapLibrePolarOptions) { return addPolarStereographic(this, opts); }
  /** UTM 32N 投影（EPSG:25832）+ Kartverket WMTS */
  addUtmZone32N(opts?: MapLibreUtmOptions) { return addUtmZone32N(this, opts); }
  /** Identity 平面投影 + 四角定位图片 */
  addIdentityImage(opts?: MapLibreIdentityOptions) { return addIdentityImage(this, opts); }

  // ---------- 球体与全球进阶 ----------
  setGlobeAtmosphere(opts?: MapLibreAtmosphereOptions) { return setGlobeAtmosphere(this, opts); }
  setSkyFog(opts?: MapLibreSkyFogOptions) { return setSkyFog(this.map, opts); }
  setRenderWorldCopies(enabled: boolean): void { setRenderWorldCopies(this.map, enabled); }
  addCrossMeridianLine(coords: LngLat[], opts?: MapLibreCrossMeridianOptions) { return addCrossMeridianLine(this, coords, opts); }
  addGlobeTerrainHeatmap(opts?: MapLibreGlobeHeatmapOptions) { return addGlobeTerrainHeatmap(this, opts); }
  addGlobeExtrusion(opts?: MapLibreGlobeExtrusionOptions) { return addGlobeExtrusion(this, opts); }

  // ---------- 动态源与实时数据 ----------
  addCanvasSource(opts: MapLibreCanvasSourceOptions) { return addCanvasSource(this, opts); }
  addVideoSource(opts: MapLibreVideoSourceOptions) { return addVideoSource(this, opts); }
  addStretchableImage(opts: MapLibreStretchableImageOptions) { return addStretchableImage(this, opts); }
  addFallbackImageSymbols(opts: MapLibreFallbackImageOptions) { return addFallbackImageSymbols(this, opts); }
  updateGeoJsonFeature(sourceId: string, feature: GeoJsonFeature | GeoJsonFeatureCollection) {
    return updateGeoJsonFeature(this.map, sourceId, feature);
  }
  startLiveTrack(opts: MapLibreLiveTrackOptions) { return startLiveTrack(this, opts); }

  // ---------- 标注与图标进阶 ----------
  findFirstSymbolLayerId(): string | undefined { return findFirstSymbolLayerId(this.map); }
  insertLayerBelowLabels(def: LayerDef, sourceSpec: Record<string, unknown>, layerSpec: Record<string, unknown>, beforeId?: string) {
    insertLayerBelowLabels(this, def, sourceSpec, layerSpec, beforeId);
  }
  setRichTextLabels(layerId: string, segments: MapLibreRichTextSegment[]) { setRichTextLabels(this.map, layerId, segments); }
  setMapLanguage(language: string, layerIds?: readonly string[], fieldTemplate?: string) {
    return setMapLanguage(this.map, language, layerIds, fieldTemplate);
  }
  setLabelCase(layerId: string, mode: 'none' | 'uppercase' | 'lowercase') { setLabelCase(this.map, layerId, mode); }
  addVariablePlacementLabels(opts: MapLibreVariableLabelOptions) { return addVariablePlacementLabels(this, opts); }
  setSymbolFilter(layerId: string, opts: { keyword?: string; field?: string; ids?: Array<string | number>; idField?: string }) {
    setSymbolFilter(this.map, layerId, opts);
  }
  addGeneratedIcon(opts: MapLibreGeneratedIconOptions) { return addGeneratedIcon(this, opts); }
  startGpuIconAnimation(opts: MapLibreIconAnimationOptions) { return startGpuIconAnimation(this.map, opts); }

  // ---------- 表达式与相机动效进阶 ----------
  addGradientLine(opts: MapLibreGradientLineOptions) { return addGradientLine(this, opts); }
  addRoundedExtrusion(opts?: MapLibreRoundedExtrusionOptions) { return addRoundedExtrusion(this, opts); }
  setZoomBuildingColor(layerId: string, opts?: Parameters<typeof setZoomBuildingColor>[2]) {
    setZoomBuildingColor(this.map, layerId, opts);
  }
  setSourceTileLod(maxZoomLevelsOnScreen: number, tileCountMaxMinRatio: number, sourceId?: string) {
    setSourceTileLod(this.map, maxZoomLevelsOnScreen, tileCountMaxMinRatio, sourceId);
  }
  startCameraOrbit(opts?: MapLibreOrbitOptions) { return startCameraOrbit(this.map, opts); }
  setVanishingPointPadding(padding: { top?: number; bottom?: number; left?: number; right?: number }, duration?: number) {
    setVanishingPointPadding(this.map, padding, duration);
  }
  addFollowMouseSymbol(opts?: MapLibreFollowMouseOptions) { return addFollowMouseSymbol(this, opts); }

  // ---------- 交互与导航进阶 ----------
  setInteractionHandlers(opts: MapLibreInteractionOptions) { setInteractionHandlers(this.map, opts); }
  restrictPanningArea(bounds: Bounds) { restrictPanningArea(this.map, bounds); }
  enableBoxSelection(opts?: MapLibreBoxSelectionOptions) { return enableBoxSelection(this.map, opts); }
  startPerformanceMonitor(onUpdate?: (stats: MapLibrePerformanceStats) => void) {
    return startPerformanceMonitor(this.map, onUpdate);
  }
  addNavigationControls(opts?: MapLibreNavigationControlsOptions) { return addNavigationControls(this.map, opts); }
  enableHashRouting() { return enableHashRouting(this.map); }
  isWebGlSupported(): boolean { return isWebGlSupported(); }
  enableFirstPersonWalk(opts: MapLibreFirstPersonOptions) { return enableFirstPersonWalk(this.map, opts); }

  // ---------- 室内 3D 与聚类 ----------
  addIndoorExtrusion(opts: MapLibreIndoorExtrusionOptions) { return addIndoorExtrusion(this, opts); }
  addHtmlClusters(opts: MapLibreHtmlClustersOptions) { return addHtmlClusters(this, opts); }
  addPopulationDensity(opts: MapLibreDensityOptions) { return addPopulationDensity(this, opts); }

  // ---------- 地图级选项、图标字体、Globe 自定义层与地理编码 ----------
  setCenterClampedToGround(enabled: boolean, elevation?: number) { return setCenterClampedToGround(this.map, enabled, elevation); }
  getCenterElevation(): number | undefined { return getCenterElevation(this.map); }
  setCooperativeGestures(enabled: boolean) { return setCooperativeGestures(this.map, enabled); }
  isCooperativeGesturesEnabled(): boolean { return isCooperativeGesturesEnabled(this.map); }
  setAttributionPosition(position: maplibregl.ControlPosition) { return setAttributionPosition(this.map, position); }
  setMissingStyleImageResolver(resolver?: MapLibreMissingImageResolver) { return setMissingStyleImageResolver(this.map, resolver); }
  addRemoteSvgSymbol(opts: MapLibreRemoteSvgOptions) { return addRemoteSvgSymbol(this, opts); }
  addAnimatedIcon(opts: MapLibreAnimatedIconOptions) { return addAnimatedIcon(this, opts); }
  addImageSeries(opts: MapLibreImageSeriesOptions) { return addImageSeries(this, opts); }
  setFontFaces(faces: Record<string, unknown> | null) { return setFontFaces(this.map, faces); }
  useWebFont(opts: MapLibreWebFontOptions) { return useWebFont(this.map, opts); }
  addGlobeSimpleCustomLayer(opts?: MapLibreGlobeSimpleLayerOptions) { return addGlobeSimpleCustomLayer(this.map, opts); }
  addGlobeTileMeshCustomLayer(opts?: MapLibreGlobeTileMeshOptions) { return addGlobeTileMeshCustomLayer(this.map, opts); }
  getGlobeZoomAdjustment(oldLat: number, newLat: number): number { return getGlobeZoomAdjustment(oldLat, newLat); }
  flyToGlobeWithConsistentSize(opts: MapLibreGlobeConsistentFlyOptions) { return flyToGlobeWithConsistentSize(this.map, opts); }
  importProjectionHandlerInWorkers(proj4Url?: string) { return importProjectionHandlerInWorkers(proj4Url); }
  addPolarGeoJson(opts?: MapLibrePolarGeoJsonOptions) { return addPolarGeoJson(this, opts); }
  geocodeWithNominatim(query: string, opts?: MapLibreNominatimOptions) { return geocodeWithNominatim(query, opts); }

  // ---------- B/C 档：官方案例第三方集成与垂直场景 ----------
  addQuantizedMeshTerrain(opts: MapLibreQuantizedMeshOptions): Promise<MapLibreQuantizedMeshHandle> {
    return addQuantizedMeshTerrain(this, opts);
  }
  addBabylonModel(opts: MapLibreBabylonOptions): Promise<MapLibreBabylonHandle> {
    return addBabylonModel(this.map, opts);
  }
  addTerraDrawControl(opts?: MapLibreTerraDrawOptions): Promise<MapLibreTerraDrawHandle> {
    return addTerraDrawControl(this.map, opts);
  }
  addMapboxDrawControl(opts?: MapLibreMapboxDrawOptions): Promise<MapLibreMapboxDrawHandle> {
    return addMapboxDrawControl(this.map, opts);
  }
  addLocalGeoJsonFileLoader(opts?: MapLibreLocalGeoJsonOptions): MapLibreLocalGeoJsonHandle {
    return addLocalGeoJsonFileLoader(this, opts);
  }
  addPhotosphere(opts: MapLibrePhotosphereOptions): Promise<MapLibrePhotosphereHandle> {
    return addPhotosphere(this.map, opts);
  }
  createScrollStory(opts: MapLibreScrollStoryOptions): MapLibreScrollStoryHandle {
    return createScrollStory(this.map, opts);
  }

  makeZoomInterpolate(stops: readonly [number, string][]): unknown[] { return makeZoomInterpolate(stops); }
  makeDataStep(field: string, stops: readonly [number, string][]): unknown[] { return makeDataStep(field, stops); }

  // ---------- 交互代理 ----------
  measureDistance = (opts?: Record<string, unknown>) => this.interaction.measureDistance(opts);
  measureArea = (opts?: Record<string, unknown>) => this.interaction.measureArea(opts);
  measureAngle = (opts?: Record<string, unknown>) => this.interaction.measureAngle(opts);
  clearMeasurements = () => this.interaction.clearMeasurements();
  queryByPoint = (lng: number, lat: number, opts?: Record<string, unknown>) => this.interaction.queryByPoint(lng, lat, opts);
  queryByBox = (bounds: Bounds, opts?: Record<string, unknown>) => this.interaction.queryByBox(bounds, opts);
  hoverTooltip = (opts?: Parameters<MapLibreInteractionController['hoverTooltip']>[0]) => this.interaction.hoverTooltip(opts);
  addContextMenu = (...args: Parameters<MapLibreInteractionController['addContextMenu']>) => this.interaction.addContextMenu(...args);
  addPopup = (lngLat: LngLat, html: string, opts?: PopupOptions): PopupHandle => this.interaction.addPopup(lngLat, html, opts);
  pickFeature = (pixel: number[], opts?: Parameters<MapLibreInteractionController['pickFeature']>[1]) => this.interaction.pickFeature(pixel, opts);
  draw = (opts?: Parameters<MapLibreInteractionController['draw']>[0]) => this.interaction.draw(opts);
  highlight = (id: string, opts?: Parameters<MapLibreInteractionController['highlight']>[1]) => this.interaction.highlight(id, opts);
  selectMode = (mode: SelectModeType, opts?: SelectModeOptions): SelectModeHandle => this.interaction.selectMode(mode, opts);
  drawTool(type?: 'Point' | 'LineString' | 'Polygon', opts: Record<string, unknown> = {}): void {
    this.interaction.drawTool(type ?? 'Polygon', opts);
  }
  editFeature = (id: string, opts?: EditFeatureOptions): EditFeatureHandle => this.editController.editFeature(id, opts);
  snapToFeature = (opts?: SnapOptions): SnapHandle => this.editController.snapToFeature(opts);

  // ---------- 图层管理 ----------
  switchBasemap(option: BasemapOption): void {
    // 与其他引擎一致：切换底图时先移除全部旧底图（含内置离线经纬网与注记层）
    for (const rec of [...this.layers.getAll()]) {
      if (rec.basemap) this.layers.remove(rec.id);
    }
    const resolved = resolveBasemapOptionKey(option, this.opts.basemapKey);
    if (resolved.def.metadata?.offlineGrid === true || resolved.id === OFFLINE_GRID_ID) {
      this.addOfflineGrid();
    } else {
      const def = { ...resolved.def, id: resolved.id, name: resolved.name, basemap: true, zIndex: -900 };
      this.addLayer(def);
      resolved.overlays?.forEach((o, i) => this.addLayer({ ...o, basemap: true, zIndex: -899 + i }));
    }
    this.bus.emit('basemap:change', { id: resolved.id, name: resolved.name });
  }
  addLayer(def: LayerDef): MapLibreLayerRecord {
    const id = def.id || nextId('layer');
    const type = def.type.toLowerCase();
    const status = (s: ServiceStatus): void => { this.serviceStatus.set(id, s); };
    status('loading');
    try {
      const rasterTypes = ['xyz', 'tms', 'wms', 'wmts', 'arcgis-rest', 'tilejson', 'ogc-api-tiles', 'ogc-api-maps'];
      const vectorTypes = ['geojson', 'wkt', 'wkb', 'kml', 'gpx', 'csv', 'coordlist', 'topojson', 'wfs', 'ogc-api-features', 'choropleth', 'gridstat', 'hexbin', 'isoline', 'heatmap', 'cluster'];
      let rec: MapLibreLayerRecord;
      if (rasterTypes.includes(type) && def.url) {
        rec = this.dispatchRaster(id, type, def);
      } else if (vectorTypes.includes(type)) {
        const fc = this.parseVectorData(def);
        rec = this.registerVector(id, type, def, fc ?? { type: 'FeatureCollection', features: [] });
      } else if (type === 'mvt' || type === 'pmtiles') {
        const p = type === 'mvt'
          ? addMvt(this, String(def.url), ((typeof def.style === 'object' && def.style ? def.style : def.params?.style) ?? {}) as Record<string, unknown>, { ...def, id } as unknown as MvtOptions)
          : addPmtiles(this, String(def.url), { ...def, id });
        void p.then(() => status('loaded')).catch(() => status('error'));
        rec = this.layerProxy(id, def);
      } else if (type === 'wcs' || type === 'ogc-api-coverages') {
        const handle = type === 'wcs'
          ? addWcs(this, String(def.url), String(def.params?.coverage ?? ''), { ...def, id })
          : addOgcApiCoverages(this, String(def.url), String(def.params?.coverage ?? ''), { ...def, id } as unknown as OgcApiOptions);
        handle.remove = () => this.layers.remove(id);
        rec = this.layerProxy(id, def);
      } else if (type === 'terrain') {
        addTerrain(this, String(def.url ?? ''), { ...(def.params ?? {}), id });
        rec = this.layerProxy(id, def);
      } else if (type === 'custom' && def.source) {
        rec = this.layers.register({ ...def, id }, def.source as never);
      } else {
        rec = this.layers.register({ ...def, id }, { sources: [], layers: [] });
      }
      status('loaded');
      return rec;
    } catch (err) {
      status('error');
      throw err;
    }
  }
  private dispatchRaster(id: string, type: string, def: LayerDef): MapLibreLayerRecord {
    const opts = { ...def, id, ...(def.params ?? {}) };
    switch (type) {
      case 'xyz': return addXyz(this, String(def.url), opts);
      case 'tms': return addTms(this, String(def.url), opts as never);
      case 'wms': return addWms(this, String(def.url), def.params ?? {}, opts);
      case 'wmts': return addWmts(this, String(def.url), String(def.params?.layer ?? def.params?.identifier ?? ''), opts);
      case 'arcgis-rest': return addArcgisRest(this, String(def.url), opts);
      case 'tilejson': {
        void addTileJson(this, String(def.url), { ...def, id })
          .then(() => this.serviceStatus.set(id, 'loaded'))
          .catch(() => this.serviceStatus.set(id, 'error'));
        return this.layerProxy(id, def);
      }
      default: {
        void (type === 'ogc-api-tiles'
          ? addOgcApiTiles(this, String(def.url), { ...def, id } as unknown as OgcApiOptions)
          : addOgcApiMaps(this, String(def.url), { ...def, id } as unknown as OgcApiOptions))
          .catch(() => this.serviceStatus.set(id, 'error'));
        return this.layerProxy(id, def);
      }
    }
  }
  /** 异步图层返回的动态代理：注册完成后自动指向真实记录 */
  private layerProxy(id: string, def: LayerDef): MapLibreLayerRecord {
    const placeholder = {
      id, name: def.name ?? id, type: def.type, visible: def.visible !== false,
      opacity: def.opacity ?? 1, zIndex: def.zIndex ?? 0, sourceIds: [], layerIds: [], def,
    } as MapLibreLayerRecord;
    return new Proxy(placeholder, {
      get: (t, key) => Reflect.get(this.layers.get(id) ?? t, key),
      set: (t, key, value) => Reflect.set(this.layers.get(id) ?? t, key, value),
    });
  }
  private parseVectorData(def: LayerDef): GeoJsonFeatureCollection | null {
    const raw = def.data ?? def.source;
    if (raw === undefined || raw === null) return null;
    const type = def.type.toLowerCase();
    switch (type) {
      case 'geojson':
      case 'choropleth':
      case 'wfs':
      case 'ogc-api-features':
        return asFeatureCollection(typeof raw === 'string' ? JSON.parse(raw) : raw);
      case 'wkt':
        return asFeatureCollection({ type: 'Feature', properties: (def.params?.properties as never) ?? {}, geometry: parseWkt(String(raw)) });
      case 'wkb':
        return asFeatureCollection({ type: 'Feature', properties: (def.params?.properties as never) ?? {}, geometry: parseWkb(raw as ArrayBuffer | Uint8Array | string) });
      case 'csv':
        return { type: 'FeatureCollection', features: parseCsvWithCoords(String(raw), def.params as never) };
      case 'coordlist':
        return { type: 'FeatureCollection', features: parseCoordList(raw, def.params as never) };
      case 'kml':
      case 'gpx':
        return parseKmlGpx(String(raw), type);
      case 'topojson': {
        const topo = typeof raw === 'string' ? JSON.parse(raw) : (raw as Record<string, unknown>);
        const objName = String(def.params?.object ?? Object.keys((topo.objects ?? {}) as Record<string, unknown>)[0] ?? '');
        if (!objName) return { type: 'FeatureCollection', features: [] };
        try { return asFeatureCollection(topoFeature(topo as never, (topo.objects as Record<string, unknown>)[objName] as never)); }
        catch { return { type: 'FeatureCollection', features: [] }; }
      }
      default: return null;
    }
  }
  private registerVector(id: string, type: string, def: LayerDef, fc: GeoJsonFeatureCollection): MapLibreLayerRecord {
    const style = def.style ?? (def.params?.style as StyleInput | undefined);
    const spec = buildGeoJsonSpec(id, fc, { style });
    const rec = this.layers.register({ ...def, id, type: type as LayerDef['type'] }, spec);
    // 规则函数样式下沉为 MapLibre match 表达式
    if (typeof style === 'function') this.layers.setStyle(id, style);
    return rec;
  }
  removeLayer(id: string): boolean { this.serviceStatus.delete(id); return this.layers.remove(id); }
  getLayer(id: string): MapLibreLayerRecord | undefined { return this.layers.get(id); }
  getAllLayers(): MapLibreLayerRecord[] { return this.layers.getAll(); }
  getLayerTree(): LayerTreeNode[] { return this.layers.getTree(); }
  getLayerGroup(id: string): LayerGroupHandle | undefined { return this.layers.getGroup(id); }
  setLayerVisible = (id: string, visible: boolean) => this.layers.setVisible(id, visible);
  setLayerOpacity = (id: string, opacity: number) => this.layers.setOpacity(id, opacity);
  setLayerStyle = (id: string, style: StyleInput | StyleRuleFn) => this.layers.setStyle(id, style);
  setStyleByRule = (layerId: string, ruleFn: StyleRuleFn) => this.layers.setStyle(layerId, ruleFn);
  setLayerFilter = (id: string, filter: LayerFilterExpr | null) => this.layers.setFilter(id, filter);
  setLayerZIndex = (id: string, zIndex: number) => this.layers.setZIndex(id, zIndex);
  sortLayers = (order: readonly string[]) => this.layers.sortLayers(order);
  layerGroup = (name: string, ids: readonly string[]) => this.layers.layerGroup(name, ids);
  getLayerLegend(id: string): LegendItem[] { return this.layers.get(id)?.legend ?? []; }
  setLayerMinMaxZoom(id: string, min: number, max: number): void { this.layers.setMinMaxZoom(id, min, max); }
  setLayerExtent(id: string, bounds: Bounds | null): void { this.layers.setExtent(id, bounds); }
  lockLayer(id: string): void {
    const r = this.layers.get(id);
    if (!r) return;
    r.locked = true;
    this.bus.emit('layer:change', { action: 'lock', id, locked: true });
  }
  unlockLayer(id: string): void {
    const r = this.layers.get(id);
    if (!r) return;
    r.locked = false;
    this.bus.emit('layer:change', { action: 'unlock', id, locked: false });
  }
  moveLayerUp(id: string): void { const r = this.layers.get(id); if (r) this.layers.setZIndex(id, r.zIndex + 1); }
  moveLayerDown(id: string): void { const r = this.layers.get(id); if (r) this.layers.setZIndex(id, Math.max(-999, r.zIndex - 1)); }
  moveLayerToTop(id: string): void { this.layers.setZIndex(id, Math.max(0, ...this.layers.getAll().map((r) => r.zIndex)) + 1); }
  moveLayerToBottom(id: string): void { this.layers.setZIndex(id, Math.min(-100, ...this.layers.getAll().map((r) => r.zIndex)) - 1); }
  layerBlend(id: string, mode: LayerBlendMode): void { this.layers.setBlendMode(id, mode); }
  setFeatureStyle(layerId: string, featureId: string, style: unknown): void {
    const rec = this.layers.get(layerId);
    if (!rec) return;
    const paint = styleToPaint(style as StyleInput);
    for (const [k, v] of Object.entries(paint)) this.setPaintProperty(layerId, k, v);
    void featureId;
  }
  layerSwitch(config: LayerSwitchConfig): LayerSwitchController {
    const container = config.container ?? document.createElement('div');
    const choices = config.options ?? [];
    let active = config.active ?? choices[0]?.id ?? '';
    const select = document.createElement('div');
    select.className = 'wgs-layer-switch';
    choices.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `g-btn wgs-layer-switch-item ${opt.id === active ? 'active' : ''}`;
      btn.textContent = opt.name;
      btn.onclick = () => controller.setActive(opt.id);
      select.appendChild(btn);
    });
    container.appendChild(select);
    const controller: LayerSwitchController = {
      get active() { return active; },
      getActive: () => active,
      getOptions: () => choices,
      setActive: (id) => {
        if (active) this.setLayerVisible(active, false);
        this.setLayerVisible(id, true);
        active = id;
        select.querySelectorAll('.wgs-layer-switch-item').forEach((b, i) => b.classList.toggle('active', choices[i]?.id === id));
        config.onChange?.(id);
      },
      destroy: () => select.remove(),
    };
    return controller;
  }
  onLayerEvent(id: string, event: string, cb: EventHandler): () => void {
    const wrapped: EventHandler = (e) => {
      if ((e as { id?: string })?.id === id || event === 'layer:change') cb(e);
    };
    this.bus.on(event, wrapped);
    return () => this.bus.off(event, wrapped);
  }
  refreshLayer(id: string): void {
    const rec = this.layers.get(id);
    if (!rec) return;
    if (rec.features) {
      const src = this.map.getSource(rec.sourceIds[0]) as maplibregl.GeoJSONSource | undefined;
      src?.setData(rec.features as never);
    } else if (typeof rec.def.url === 'string') {
      const src = this.map.getSource(rec.sourceIds[0]);
      if (src && 'setTiles' in src) (src as maplibregl.RasterTileSource).setTiles([rec.def.url]);
    }
    this.bus.emit('layer:change', { id, action: 'refresh' });
  }
  getServiceStatus(id: string): ServiceStatus {
    return this.serviceStatus.get(id) ?? (this.layers.get(id) ? 'loaded' : 'idle');
  }

  // ---------- 数据上图 ----------
  addVectorFeatures(layerId: string, features: GeoJsonFeature[], opts: Record<string, unknown> = {}): MapLibreLayerRecord {
    const rec = this.layers.get(layerId);
    if (rec?.features) {
      const merged = { type: 'FeatureCollection' as const, features: [...rec.features.features, ...features] };
      return this.layers.replaceGeoJson(layerId, merged, {
        style: opts.style as StyleInput | StyleRuleFn | undefined,
      }) ?? rec;
    }
    return this.layers.register({ id: layerId, name: String(opts.name ?? layerId), type: 'geojson', ...opts },
      buildGeoJsonSpec(layerId, { type: 'FeatureCollection', features }, { style: opts.style as StyleInput | undefined }));
  }
  setVectorLayer(layerId: string, features: GeoJsonFeature[], opts: Record<string, unknown> = {}): MapLibreLayerRecord {
    const rec = this.layers.get(layerId);
    const fc: GeoJsonFeatureCollection = { type: 'FeatureCollection', features };
    if (rec && rec.layerIds.length) {
      const updated = this.layers.replaceGeoJson(layerId, fc, {
        style: opts.style as StyleInput | StyleRuleFn | undefined,
      });
      if (updated) return updated;
    }
    return this.layers.register({ id: layerId, name: String(opts.name ?? layerId), type: 'geojson', ...opts },
      buildGeoJsonSpec(layerId, fc, { style: opts.style as StyleInput | undefined }));
  }
  commitFeature(layerId: string, feature: GeoJsonFeature): boolean {
    const rec = this.layers.get(layerId);
    if (!rec?.features) return false;
    // 优先按要素 id 匹配；仅当双方 properties.id 都存在时才回退匹配，
    // 否则两个要素都没有 properties.id 时 undefined === undefined 会误命中第一个要素
    let idx = rec.features.features.findIndex((f) => String(f.id) === String(feature.id));
    if (idx < 0 && feature.properties?.id != null) {
      const propId = String(feature.properties.id);
      idx = rec.features.features.findIndex((f) => f.properties?.id != null && String(f.properties.id) === propId);
    }
    if (idx < 0) return false;
    const features = [...rec.features.features];
    features[idx] = feature;
    this.setVectorLayer(layerId, features);
    this.bus.emit('featureclick', { layerId, feature, properties: feature.properties, lngLat: [0, 0] });
    return true;
  }
  addGeoJSON(data: unknown, opts: Record<string, unknown> = {}): unknown {
    const id = String(opts.id ?? nextId('geojson'));
    const fc = asFeatureCollection(typeof data === 'string' ? JSON.parse(data) : data);
    return this.registerVector(id, 'geojson', { id, name: String(opts.name ?? id), type: 'geojson', ...opts }, fc);
  }
  addWkt(wkt: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...opts, id: String(opts.id ?? nextId('wkt')), type: 'wkt', data: wkt });
  }
  addWkb(buffer: ArrayBuffer | Uint8Array | string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...opts, id: String(opts.id ?? nextId('wkb')), type: 'wkb', data: buffer });
  }
  addKml(source: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...opts, id: String(opts.id ?? nextId('kml')), type: 'kml', data: source });
  }
  addGpx(source: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...opts, id: String(opts.id ?? nextId('gpx')), type: 'gpx', data: source });
  }
  addCsvWithCoords(csv: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...opts, id: String(opts.id ?? nextId('csv')), type: 'csv', data: csv, params: opts });
  }
  addCoordList(coords: unknown, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...opts, id: String(opts.id ?? nextId('coords')), type: 'coordlist', data: coords, params: opts });
  }
  addTopoJSON(data: unknown, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...opts, id: String(opts.id ?? nextId('topo')), type: 'topojson', data, params: opts });
  }
  async addShapefile(zip: ArrayBuffer | Uint8Array | string, opts: Record<string, unknown> = {}): Promise<{ id: string; remove(): void }> {
    const fc = await parseShapefileFeatures(zip);
    const id = String(opts.id ?? nextId('shp'));
    this.registerVector(id, 'geojson', { id, name: String(opts.name ?? id), type: 'geojson', ...opts }, fc);
    return { id, remove: () => this.removeLayer(id) };
  }
  addCustomSource(sourceDef: Record<string, unknown>, opts: Record<string, unknown> = {}): unknown {
    const id = String(opts.id ?? nextId('custom-source'));
    if (sourceDef.features) return this.registerVector(id, 'geojson', { id, name: id, type: 'geojson', ...opts }, normalizeFeatureCollection(sourceDef.features));
    if (sourceDef.url) return this.addLayer({ ...opts, id, type: 'xyz', url: String(sourceDef.url) });
    return this.layers.register({ ...opts, id, type: 'custom' }, { sources: [], layers: [] });
  }
  addLabel(wkt: string, text: string, opts: Record<string, unknown> = {}): unknown {
    const id = String(opts.id ?? nextId('label'));
    const geom = parseWkt(wkt);
    const center = collectPositions(geom).reduce((a, p) => [a[0] + p[0] / Math.max(1, collectPositions(geom).length), a[1] + p[1] / Math.max(1, collectPositions(geom).length)] as LngLat, [0, 0] as LngLat);
    const fc: GeoJsonFeatureCollection = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { label: text }, geometry: { type: 'Point', coordinates: center } }] };
    this.layers.register({ id, name: String(opts.name ?? text), type: 'geojson' }, {
      sources: [[`wgs-s-${id}`, { type: 'geojson', data: fc }]],
      layers: [{
        id: `wgs-l-${id}-symbol`, type: 'symbol', source: `wgs-s-${id}`,
        layout: { 'text-field': text, 'text-size': Number(opts.textSize ?? 14), 'text-allow-overlap': true },
        paint: { 'text-color': String(opts.textColor ?? '#0f172a'), 'text-halo-color': String(opts.textHaloColor ?? '#ffffff'), 'text-halo-width': 1.6 },
      }],
    });
    return this.layers.get(id);
  }
  removeFeature(id: string, layerId?: string): boolean {
    for (const rec of this.layers.getAll()) {
      if (layerId && rec.id !== layerId) continue;
      if (!rec.features) continue;
      const idx = rec.features.features.findIndex((f) => String(f.id) === id || f.properties?.id === id);
      if (idx >= 0) {
        const features = [...rec.features.features];
        features.splice(idx, 1);
        this.setVectorLayer(rec.id, features);
        return true;
      }
    }
    return false;
  }
  clearData(kind?: string): number {
    let count = 0;
    for (const rec of [...this.layers.getAll()]) {
      if (rec.basemap) continue;
      if (kind && rec.type !== kind) continue;
      count++;
      this.removeLayer(rec.id);
    }
    return count;
  }

  // ---------- 服务 ----------
  addWms = (url: string, params: Record<string, unknown>, opts: Record<string, unknown> = {}): unknown => addWms(this, url, params, opts);
  addWmts = (url: string, layer: string, opts: Record<string, unknown> = {}): unknown => addWmts(this, url, layer, opts);
  addWmtsFromCapabilities = (url: string, layer: string, opts: Record<string, unknown> = {}): Promise<unknown> => addWmtsFromCapabilities(this, url, layer, opts);
  getWmtsCapabilities = (url: string, opts: { headers?: Record<string, string>; withCredentials?: boolean; force?: boolean } = {}): Promise<WmtsCapabilitiesInfo> => getWmtsCapabilities(url, opts);
  addXyz = (url: string, opts: Record<string, unknown> = {}): unknown => addXyz(this, url, opts);
  addTms = (url: string, opts: TmsOptions = {}): unknown => addTms(this, url, opts);
  addArcgisRest = (url: string, opts: Record<string, unknown> = {}): unknown => addArcgisRest(this, url, opts);
  addTileJson = (url: string, opts: TileJsonOptions = {}): Promise<unknown> => addTileJson(this, url, opts);
  addOgcApiTiles = (url: string, opts: OgcApiOptions = {}): Promise<unknown> => addOgcApiTiles(this, url, opts);
  addOgcApiMaps = (url: string, opts: OgcApiOptions = {}): Promise<unknown> => addOgcApiMaps(this, url, opts);
  addWfs = (url: string, typeName: string, opts: WfsOptions = {}): Promise<unknown> => addWfs(this, url, typeName, opts);
  addOgcApiFeatures = (url: string, collection: string, opts: OgcApiOptions = {}): Promise<unknown> => addOgcApiFeatures(this, url, collection, opts);
  addMvt = (url: string, style: string | Record<string, unknown>, opts: MvtOptions = {}): Promise<ServiceLayerHandle> =>
    addMvt(this, url, style, opts).then((rec) => asServiceHandle(rec, this.bus));
  addPmtiles = (url: string, opts: PmtilesOptions = {}): Promise<ServiceLayerHandle> =>
    addPmtiles(this, url, opts).then((rec) => asServiceHandle(rec, this.bus));
  addWcs = (url: string, coverage: string, opts: WcsOptions = {}): ServiceLayerHandle => addWcs(this, url, coverage, opts);
  addOgcApiCoverages = (url: string, coverage: string, opts: OgcApiOptions = {}): ServiceLayerHandle => addOgcApiCoverages(this, url, coverage, opts);
  addCsw = (url: string, query: CswQuery, opts: Record<string, unknown> = {}): Promise<CswResult> => addCsw(this, url, query, opts);
  addWps = (url: string, processId: string, opts: WpsExecuteOptions = {}): WpsHandle => addWps(url, processId, opts);
  addServiceBatch = (list: readonly ServiceBatchItem[], opts: ServiceBatchOptions = {}): Promise<ServiceBatchResult> => addServiceBatch(this as unknown as Record<string, unknown>, list, opts);
  wfsTransaction = (layerId: string, changes: WfsTransactionOptions): Promise<WfsTransactionResult> => executeWfsTransaction(layerId, changes);
  fetchWfsGeoJson = fetchWfsGeoJson;
  add3dTiles(): ServiceCapabilityInfo { return unsupported3d('add3dTiles'); }
  addI3s(): ServiceCapabilityInfo { return unsupported3d('addI3s'); }
  addTerrain = (url: string, opts: TerrainOptions = {}): ServiceCapabilityInfo & { id: string; remove(): void } => addTerrain(this, url, opts);
  /** COG 云优化 GeoTIFF：HTTP Range 按需读取，支持 RGB / 单波段色带 / DEM */
  addCog = (url: string, opts: MapLibreCogOptions = {}): MapLibreLayerRecord => addCog(this, url, opts);

  // ---------- 专题与动效 ----------
  addHeatmap = (points: unknown, opts?: HeatmapOptions): unknown => addMapLibreHeatmap(this.layers, points, opts);
  addCluster = (points: unknown, opts?: ClusterOptions): unknown => addMapLibreCluster(this.layers, points, opts);
  addChoropleth = (geojson: unknown, valueField: string, opts?: ChoroplethOptions): unknown => addMapLibreChoropleth(this.layers, geojson, valueField, opts);
  addGridStat = (bounds: Bounds, cellSize: number, data: unknown, opts?: GridStatOptions): unknown => addMapLibreGridStat(this.layers, bounds, cellSize, data, opts);
  addHexbin = (points: unknown, opts?: HexbinOptions): unknown => addMapLibreHexbin(this.layers, points, opts);
  addIsoline = (gridData: IsolineGridData, opts?: IsolineOptions): unknown => addMapLibreIsoline(this.layers, gridData, opts);

  private trackEffect(fx: EffectHandle): EffectHandle {
    this.activeEffects.add(fx.id);
    const orig = fx.stop.bind(fx);
    fx.stop = () => { orig(); this.activeEffects.delete(fx.id); };
    return fx;
  }
  addPatternFill = (wkt: string, imgUrl: string, opts?: PatternFillOptions): EffectHandle => this.trackEffect(addPatternFill(this, wkt, imgUrl, opts));
  addWktImageTrack = (wkt: string, imgUrl: string, opts?: ImageTrackOptions): EffectHandle => this.trackEffect(addWktImageTrack(this, wkt, imgUrl, opts));
  addImageOverlay = (bounds: Bounds, imgUrl: string, opts?: ImageOverlayOptions): EffectHandle => this.trackEffect(addImageOverlay(this, bounds, imgUrl, opts));
  addWktImage = (wkt: string, imgUrl: string, opts?: WktImageOptions): WktImageHandle => this.trackEffect(addWktImage(this, wkt, imgUrl, opts)) as WktImageHandle;
  addMarkerIcon = (lng: number, lat: number, iconUrl: string, opts?: MarkerIconOptions): EffectHandle => this.trackEffect(addMarkerIcon(this, lng, lat, iconUrl, opts));
  addSpriteAnimation = (lng: number, lat: number, frames: string[], opts?: SpriteAnimationOptions): EffectHandle => this.trackEffect(addSpriteAnimation(this, lng, lat, frames, opts));
  addVideoOverlay = (bounds: Bounds, videoUrl: string, opts?: VideoOverlayOptions): EffectHandle => this.trackEffect(addVideoOverlay(this, bounds, videoUrl, opts));
  addFlowLine = (wkt: string, opts?: FlowLineOptions): EffectHandle => this.trackEffect(addFlowLine(this, wkt, opts));
  addPulsePoint = (lng: number, lat: number, opts?: PulsePointOptions): EffectHandle => this.trackEffect(addPulsePoint(this, lng, lat, opts));
  addFlyLine = (from: LngLat, to: LngLat, opts?: FlyLineOptions): EffectHandle => this.trackEffect(addFlyLine(this, from, to, opts));
  addRadarScan = (lng: number, lat: number, opts?: RadarScanOptions): EffectHandle => this.trackEffect(addRadarScan(this, lng, lat, opts));
  addWaterWave = (wkt: string, opts?: WaterWaveOptions): EffectHandle => this.trackEffect(addWaterWave(this, wkt, opts));
  pauseEffect = (id: string): boolean => pauseMapLibreEffect(id);
  resumeEffect = (id: string): boolean => resumeMapLibreEffect(id);

  // ---------- 卷帘与闪烁 ----------
  swipeCompare(a: string, b: string, opts: SwipeOptions = {}): SwipeController {
    this.stopSwipe();
    const overlay = createMapLibreSwipeOverlay(this, a, b, opts);
    this.swipeState = overlay.controller;
    return overlay.controller;
  }
  stopSwipe(): void { this.swipeState?.stop(); this.swipeState = null; }
  blinkCompare(a: string, b: string, interval = 1000): BlinkController {
    this.stopBlink();
    this.blinkPair = [a, b];
    let showA = true;
    const apply = (): void => {
      this.setLayerVisible(a, showA);
      this.setLayerVisible(b, !showA);
      showA = !showA;
    };
    apply();
    this.blinkTimer = setInterval(apply, interval);
    return { id: nextId('blink'), stop: () => this.stopBlink(), remove: () => this.stopBlink() };
  }
  stopBlink(): void {
    if (this.blinkTimer) clearInterval(this.blinkTimer);
    this.blinkTimer = null;
    if (this.blinkPair) {
      this.setLayerVisible(this.blinkPair[0], true);
      this.setLayerVisible(this.blinkPair[1], true);
      this.blinkPair = null;
    }
  }

  // ---------- 书签、时间轴、导出 ----------
  addBookmark(name: string): unknown {
    const c = this.map.getCenter();
    this.bookmarks.set(name, { center: [c.lng, c.lat], zoom: this.map.getZoom(), bearing: this.map.getBearing(), pitch: this.map.getPitch() });
    return { name, ...this.bookmarks.get(name) };
  }
  gotoBookmark(name: string): unknown {
    const b = this.bookmarks.get(name);
    if (!b) return false;
    setCamera(this, { center: b.center, zoom: b.zoom, bearing: b.bearing, pitch: b.pitch, duration: 900 });
    return true;
  }
  createTimeline(opts?: TimelineOptions): TimelineController { this.timeline?.remove(); this.timeline = createMapLibreTimeline(this, opts); return this.timeline; }
  getTimeline(): TimelineController | null { return this.timeline; }
  setTimeline(tl: TimelineController | null): void { this.timeline = tl; }
  setLayerTimeBinding(id: string, binding: LayerTimeBinding | null): void {
    if (!binding) { this.setLayerFilter(id, null); return; }
    const rec = this.layers.get(id);
    if (!rec) return;
    const value = ['to-number', ['get', binding.timeField]];
    const apply = (now: number): void => {
      const expr = binding.mode === 'frame'
        ? ['all', ['>=', value, now], ['<', value, now + binding.frameDuration]]
        : ['<=', value, now];
      for (const lid of rec.layerIds) {
        if (this.map.getLayer(lid)) this.map.setFilter(lid, expr as never);
      }
    };
    apply(binding.getCurrentTime());
    const off = this.timeline?.onTick(apply);
    if (off) this.ownedCleanups.push(off);
  }
  addTimeSeriesService = (config: TimeSeriesServiceConfig): TimeSeriesServiceHandle => addMapLibreTimeSeriesService(this, config);
  addMovingFeature = (track: unknown, opts?: MovingFeatureOptions): MovingFeatureHandle => addMapLibreTrajectoryPlayback(this, track, opts as TrajectoryPlaybackOptions);
  addTrajectoryPlayback = (track: unknown, opts?: TrajectoryPlaybackOptions): MovingFeatureHandle => addMapLibreTrajectoryPlayback(this, track, opts);
  exportTimelineFrames = (opts?: ExportFramesOptions): Promise<Blob[]> => exportMapLibreTimelineFrames(this, this.timeline ?? this.createTimeline(), opts);

  async exportImage(opts: Record<string, unknown> = {}): Promise<Blob> {
    const format = String(opts.format ?? 'image/png');
    // canvas.toBlob 不支持 application/pdf，统一走 PDF 生成器
    if (format === 'application/pdf') return this.exportPdf(opts);
    const mime = format === 'image/jpeg' || format === 'image/webp' ? format : 'image/png';
    const quality = Number(opts.quality ?? 0.92);
    const scale = Math.min(4, Math.max(1, Number(opts.scale ?? opts.dpi ?? 1)));
    const oldRatio = this.map.getPixelRatio();
    // MapLibre GL 关闭 preserveDrawingBuffer，必须在 render 事件内同步读取当前帧，否则导出空白
    const dataUrl = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const finish = (): void => {
        if (settled) return;
        settled = true;
        this.map.off('render', onRender);
        window.clearTimeout(timer);
        try {
          resolve(this.map.getCanvas().toDataURL(mime, quality));
        } catch (err) {
          reject(err);
        } finally {
          if (scale > 1) { this.map.setPixelRatio(oldRatio); this.map.resize(); }
        }
      };
      const onRender = (): void => {
        if (scale > 1 && Math.abs(this.map.getPixelRatio() - scale) > 0.01) return;
        finish();
      };
      const timer = window.setTimeout(finish, 2000);
      this.map.on('render', onRender);
      if (scale > 1) this.map.setPixelRatio(scale);
      this.map.resize();
      this.map.triggerRepaint();
    });
    const blob = await (await fetch(dataUrl)).blob();
    if (opts.autoDownload !== false) downloadBlob(blob, String(opts.filename ?? `maplibre-map.${mime === 'image/jpeg' ? 'jpg' : 'png'}`));
    return blob;
  }
  async exportPdf(opts: Record<string, unknown> = {}): Promise<Blob> {
    const jpeg = await this.exportImage({ ...opts, format: 'image/jpeg', autoDownload: false });
    const dataUrl = await blobToDataUrl(jpeg);
    const blob = jpegToPdf(dataUrl, {
      width: Number(opts.width ?? 1200), height: Number(opts.height ?? 800),
      title: String(opts.title ?? 'MapLibre 地图导出'),
    });
    if (opts.autoDownload !== false) downloadBlob(blob, String(opts.filename ?? 'maplibre-map.pdf'));
    return blob;
  }
  printMap(opts: Record<string, unknown> = {}): void {
    void this.exportImage({ ...opts, autoDownload: false }).then((blob) => {
      const url = URL.createObjectURL(blob);
      const w = window.open(url, '_blank');
      if (w) w.addEventListener('load', () => w.print());
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    });
  }
  fullscreen(): void {
    const el = this.mapHost.parentElement ?? this.mapHost;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  }
  serializeState(): MapStateSnapshot {
    const c = this.map.getCenter();
    return {
      center: [c.lng, c.lat], zoom: this.map.getZoom(), rotation: this.map.getBearing(),
      layers: this.layers.getAll().map((r) => ({ id: r.id, visible: r.visible, opacity: r.opacity, zIndex: r.zIndex })),
    };
  }
  restoreState(state: MapStateSnapshot): void {
    setCamera(this, { center: state.center, zoom: state.zoom, bearing: state.rotation ?? 0, duration: 0 });
    state.layers.forEach((l) => {
      this.setLayerVisible(l.id, l.visible);
      this.setLayerOpacity(l.id, l.opacity);
      this.setLayerZIndex(l.id, l.zIndex);
    });
  }
  toGeoJSON(layerId: string): Record<string, unknown> {
    return (this.layers.get(layerId)?.features ?? { type: 'FeatureCollection', features: [] }) as unknown as Record<string, unknown>;
  }
  toWkt(id: string): string | string[] | null {
    const rec = this.layers.get(id);
    if (!rec?.features) return null;
    const wkts = rec.features.features.map((f) => stringifyWkt(f.geometry)).filter(Boolean) as string[];
    return id.includes('::') ? wkts : wkts.join('\n') || null;
  }
  toKml(layerId: string, opts: Record<string, unknown> = {}): string {
    const fc = this.toGeoJSON(layerId) as unknown as GeoJsonFeatureCollection;
    const placemarks = fc.features.map((f) => `<Placemark><name>${String(f.properties?.name ?? f.id ?? '')}</name></Placemark>`).join('');
    const kml = `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${placemarks}</Document></kml>`;
    if (opts.autoDownload) downloadBlob(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' }), String(opts.filename ?? 'maplibre-export.kml'));
    return kml;
  }
  getFeaturesInExtent(bounds: Bounds, opts: { layerIds?: readonly string[] } = {}): unknown[] {
    const ids = opts.layerIds ?? this.layers.getAll().map((r) => r.id);
    const out: unknown[] = [];
    for (const id of ids) {
      const rec = this.layers.get(id);
      if (!rec?.features) continue;
      for (const f of rec.features.features) {
        const pts = collectPositions(f.geometry);
        if (pts.some((p) => p[0] >= bounds[0] && p[0] <= bounds[2] && p[1] >= bounds[1] && p[1] <= bounds[3])) out.push(f);
      }
    }
    return out;
  }

  // ---------- 几何分析 ----------
  buffer(wkt: string, distance: number, opts: BufferOptions = {}): GeoJsonFeatureCollection {
    return analyzeBuffer(normalizeGeometryInput(wkt), distance, opts);
  }
  clip(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('clip', normalizeGeometryInput(a), normalizeGeometryInput(b), { ...opts });
  }
  intersect(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('intersect', normalizeGeometryInput(a), normalizeGeometryInput(b), { ...opts });
  }
  union(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('union', normalizeGeometryInput(a), normalizeGeometryInput(b), { ...opts });
  }
  difference(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('difference', normalizeGeometryInput(a), normalizeGeometryInput(b), { ...opts });
  }
  queryByCircle(center: LngLat, radius: number, opts: SpatialQueryOptions = {}): unknown[] {
    return this.interaction.queryByGeometry(buildCircleGeometry(center, radius, opts), { ...opts });
  }
  queryByPolygon(geom: GeoJsonInput, opts: SpatialQueryOptions = {}): unknown[] {
    return this.interaction.queryByGeometry(normalizeGeometryInput(geom), { ...opts });
  }
  nearestPoint(point: LngLat | string, features: unknown, opts: NearestPointOptions = {}): NearestPointResult | null {
    const start: LngLat = typeof point === 'string'
      ? (parseWkt(point).coordinates as LngLat[])[0] ?? [0, 0]
      : point;
    const list: GeoJsonFeature[] = [];
    if (Array.isArray(features)) {
      features.forEach((f) => {
        if (f && typeof f === 'object' && 'geometry' in f) list.push(f as GeoJsonFeature);
        else if (Array.isArray(f) && f.length >= 2) list.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: f as LngLat } });
      });
    } else {
      const fc = asFeatureCollection(features);
      list.push(...fc.features);
    }
    return findNearestFeature(start, list.map((feature) => ({ feature })), opts);
  }

  // ---------- WKT 工具 ----------
  parseWkt = parseWkt;
  stringifyWkt = stringifyWkt;
  transformWkt(wkt: string, from: string, to: string): string {
    void to;
    const mapCrs = (crs: string): 'EPSG:4326' | 'GCJ-02' | 'BD-09' | 'CGCS2000' => {
      const k = crs.toUpperCase();
      if (k.includes('GCJ')) return 'GCJ-02';
      if (k.includes('BD')) return 'BD-09';
      if (k.includes('CGCS')) return 'CGCS2000';
      return 'EPSG:4326';
    };
    const walk = (c: unknown): unknown => {
      if (!Array.isArray(c)) return c;
      if (typeof c[0] === 'number' && typeof c[1] === 'number') {
        const t = transformCoord([Number(c[0]), Number(c[1])], mapCrs(from));
        return [t[0], t[1], ...c.slice(2)];
      }
      return c.map(walk);
    };
    const g = parseWkt(wkt) as unknown as Record<string, unknown>;
    return stringifyWkt({ ...g, coordinates: walk(g.coordinates) } as GeoJsonGeometry);
  }
  getWktBounds(wkt: string): Bounds {
    return featureBounds([{ type: 'Feature', properties: {}, geometry: parseWkt(wkt) }]) ?? [0, 0, 0, 0];
  }
  getWktPoints(wkt: string): LngLat[] { return collectPositions(parseWkt(wkt)); }
  getWktArea = (wkt: string) => {
    const geom = parseWkt(wkt);
    const pts = collectPositions(geom);
    if (pts.length < 3) return 0;
    const rad = Math.PI / 180, R = 6371008.8;
    let sum = 0;
    for (let i = 0; i < pts.length - 1; i++) sum += (pts[i + 1][0] - pts[i][0]) * rad * (2 + Math.sin(pts[i][1] * rad) + Math.sin(pts[i + 1][1] * rad));
    return Math.abs(sum * R * R / 2);
  };
  getWktLength = (wkt: string) => {
    const pts = collectPositions(parseWkt(wkt));
    let m = 0;
    for (let i = 1; i < pts.length; i++) {
      const R = 6371008.8, rad = Math.PI / 180;
      const dLat = (pts[i][1] - pts[i - 1][1]) * rad, dLng = (pts[i][0] - pts[i - 1][0]) * rad;
      const s = Math.sin(dLat / 2) ** 2 + Math.cos(pts[i - 1][1] * rad) * Math.cos(pts[i][1] * rad) * Math.sin(dLng / 2) ** 2;
      m += 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
    }
    return m;
  };

  // ---------- 定位 / 编排 / 扩展代理 ----------
  viewHistory = (): ViewHistoryHandle => this.locationController.viewHistory();
  lockView = (opts?: LockViewOptions): { locked: boolean; unlock(): void } => this.locationController.lockView(opts);
  unlockView = (): void => this.locationController.unlockView();
  animateAlong = (path: unknown, opts?: AnimateAlongOptions): AnimateAlongHandle => this.locationController.animateAlong(path, opts);
  showLocation = (lng: number, lat: number, opts?: ShowLocationOptions): ShowLocationHandle => this.locationController.showLocation(lng, lat, opts);
  setLocateStyle = (style: LocateStyleSpec): void => this.locationController.setLocateStyle(style);
  trackLocation = (opts?: TrackLocationOptions): { stop(): void } => this.locationController.trackLocation(opts);
  stopTracking = (): void => this.locationController.stopTracking();
  followLocation = (enabled: boolean, opts?: FollowLocationOptions): void => this.locationController.followLocation(enabled, opts);
  getCurrentPosition = (opts?: CurrentPositionOptions): Promise<LngLat> => this.locationController.getCurrentPosition(opts);
  addressToCoord = (address: string, opts?: GeocodeOptions): Promise<LngLat[]> => this.locationController.addressToCoord(address, opts);
  coordToAddress = (lng: number, lat: number, opts?: ReverseGeocodeOptions): Promise<string> => this.locationController.coordToAddress(lng, lat, opts);

  multiPaneLayout = (config: MultiPaneConfig): MultiPaneHandle => createMapLibreMultiPaneLayout(this, config);
  syncMaps = (maps: unknown[], opts?: SyncMapsOptions): SyncMapsHandle => syncMapLibreMaps(maps as maplibregl.Map[], opts);
  differenceHighlight = (geoA: unknown, geoB: unknown, opts?: DifferenceHighlightOptions): DifferenceHighlightHandle => createMapLibreDifferenceHighlight(this, geoA, geoB, opts);
  insetMap = (bounds: Bounds, opts?: InsetMapOptions): InsetMapHandle => createMapLibreInsetMap(this, bounds, opts);
  magnifier = (lng: number, lat: number, factor: number, opts?: MagnifierOptions): MagnifierHandle => createMapLibreMagnifier(this, lng, lat, factor, opts);
  responsiveLayout = (): ResponsiveLayoutHandle => createMapLibreResponsiveLayout(this);

  addEchartsLayer = (option: Record<string, unknown>, opts?: EchartsLayerOptions): Promise<EchartsGeoOverlay> => this.echartsApi.addEchartsLayer(option, opts);
  removeEchartsLayer = (id: string): boolean => this.echartsApi.removeEchartsLayer(id);
  clearEchartsLayers = (): void => this.echartsApi.clearEchartsLayers();

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopSwipe();
    this.stopBlink();
    this.timeline?.remove();
    this.timeline = null;
    this.editController.destroy();
    this.locationController.destroy();
    this.interaction.destroy();
    this.layers.destroy();
    for (const id of [...this.activeEffects]) this.pauseEffect(id);
    clearMapLibreEffects();
    for (const fn of this.ownedCleanups) fn();
    this.ownedCleanups.length = 0;
    this.echartsApi.clearEchartsLayers();
    this.overlayFacade.dispose();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.bus.clear();
    this.map.remove();
  }
}

export function createMapLibreEngine(
  mapHost: HTMLElement,
  opts: MapLibreEngineOptionsInternal = {},
): MapLibreEngineImpl {
  return new MapLibreEngineImpl(mapHost, opts);
}

export const MapLibreEngine = MapLibreEngineImpl;
