/**
 * Cesium 三维引擎实现（engines/cesium）
 * 实现 ShellCapabilityContract 与核心 MapEngineApi；未覆盖能力经代理统一抛 CAPABILITY_UNSUPPORTED。
 */

import * as Cesium from 'cesium';
import type {
  AutoFitInput, BasemapOption, Bounds, BufferOptions, ElevationSampler, EventHandler,
  FloodOptions, FloodResult, GeoJsonFeatureCollection, GeoJsonGeometry, GeoJsonInput,
  GeometryOpOptions, LayerDef, LayerGroupHandle, LayerSwitchConfig,
  LayerSwitchController, LayerTreeNode, LegendItem, LineOfSightOptions, LineOfSightResult,
  LngLat, MapEngineApi, MapEventName, MapStateSnapshot, NearestPointOptions, NearestPointResult,
  PopupHandle, PopupOptions, ProfileOptions, ProfileResult, SelectModeOptions, SelectModeHandle, ServiceStatus, SkylineOptions,
  SkylineResult, SlopeAspectOptions, SlopeAspectResult, SpatialQueryOptions,
  StyleInput, StyleRuleFn, SwipeController, SwipeOptions, BlinkController, SelectModeType, EditFeatureOptions, EditFeatureHandle, SnapOptions, SnapHandle,
  TimelineController, TimelineOptions, WktUtils,
} from '../../types';
import { CesiumEngineOptions, CesiumCapabilityMatrix, CutFillVolumeOptions, CutFillVolumeResult,
  CesiumCameraState, CesiumClippingPlanesOptions, ViewshedOptions, ViewshedResult } from '../../types/cesium';
import { SdkError } from '../../types/common';
import {
  computeFloodSimulate, computeProfile, computeSkyline, computeSlopeAspect,
} from '../../shared/terrain-core';
import {
  analyzeBuffer, analyzeGeometryOp, buildCircleGeometry, collectPositions,
  featureIntersects, findNearestFeature,
} from '../../shared/geometry-analysis';
import { jpegToPdf } from '../../shared/pdf-writer';
import { normalizeGeometryInput, parseWkt, stringifyWkt } from '../../shared/wkt-parser';
import { transformCoord } from '../../shared/coord-transform';
import {
  EventBus, boundsToRectangle, entitiesToGeoJson, fromCartesian3,
  toCartesian3, toCartographic, toDegrees,
} from './cesium-utils';
import { CesiumLayerManager, type CesiumLayerRecord } from './cesium-layers';
import { CesiumEffectsController } from './cesium-effects';
import { CesiumInteractionController, unsupported } from './cesium-interaction';
import {
  applyClippingPlanes, clearClippingPlanes, computeCutFillVolume3D,
  computeViewshed3D, createSceneElevationSampler, lineOfSight3D,
} from './cesium-3d';
import { createCesiumTimeline } from './cesium-timeline';
import { createOfflineGridProvider } from './cesium-grid';
import { withExportResolution, type CesiumExportImageOptions } from './cesium-export';
import { CesiumMvtPickController, type MvtFeatureStyle } from './cesium-mvt-pick';
import { createCesiumThematic } from './cesium-thematic';
import { createCesiumServices } from './cesium-services';
import { createCesiumDataFill } from './cesium-data-fill';
import { createCesiumComposition } from './cesium-composition';
import { createCesiumLocation } from './cesium-location';
import { createCesiumTimelineFill } from './cesium-timeline-fill';
import { createCesiumTexture } from './cesium-texture';
import { createCesiumAtglobe } from './cesium-atglobe';
import { createCesiumSwipe, type CesiumSwipeState } from './cesium-swipe';
import { createCutFillMesh, createTerrainMesh, createViewshedMesh, type TerrainMeshHandle } from './cesium-terrain-mesh';
import { createCesiumEcharts } from './cesium-echarts';
import { createCesiumOverlayBridge, type CesiumOverlayBridge } from './cesium-overlay';
import { createCesiumOverlayExtensions } from './cesium-overlay-extensions';
import { CesiumBlendController } from './cesium-blend';
import { reprojectCoord, toWgs84FeatureCollection } from './cesium-reproject';

/** Cesium 引擎已实现能力矩阵，供文档与宿主探测 */
export const CESIUM_CAPABILITY_MATRIX: CesiumCapabilityMatrix = {
  viewer: { supported: true, note: 'Cesium.Viewer，支持 3D Tiles / I3S / 地形 / 影像 / 实体' },
  'basemap:switch': { supported: true, note: '统一底图切换器，默认在线天地图（矢量+注记），无 key 降级离线经纬网' },
  'layer:imagery': { supported: true, note: 'XYZ / TMS / WMTS / WMS / ArcGIS REST / TileJSON / 4490 TMS' },
  'layer:3d-tiles': { supported: true, note: 'Cesium3DTileset.fromUrl + 裁剪面 / 压平 / 淹没' },
  'layer:i3s': { supported: true, note: 'I3SDataProvider.fromUrl' },
  'layer:terrain': { supported: true, note: 'CesiumTerrainProvider + 地形夸张' },
  'layer:vector': { supported: true, note: 'GeoJSON / WKT / WKB / Shapefile / KML / GPX / CSV / TopoJSON / WFS / OGC API Features' },
  'layer:thematic': { supported: true, note: '热力 / 聚合 / 分级填色 / 网格统计 / 六边形聚合 / 等值线，均输出图例' },
  'service:ogc': { supported: true, note: 'WMTS Capabilities / WFS-T / WCS / WPS / CSW / TMS / OGC API Maps & Coverages / 批量加载' },
  'layer:control': { supported: true, note: '样式规则 / 要素过滤 / 缩放与范围限制 / 图层锁定' },
  'effect:texture': { supported: true, note: '图案填充 / 沿线图片 / 精灵动画 / 视频贴合' },
  'view:flyTo': { supported: true },
  'view:fitBounds': { supported: true },
  'view:rotate': { supported: true },
  'view:history': { supported: true, note: 'viewHistory / lockView / animateAlong / 定位与跟踪' },
  'measure:distance': { supported: true, note: '椭球大地线距离' },
  'measure:area': { supported: true, note: '球面多边形面积' },
  'measure:angle': { supported: true },
  'analysis:lineOfSight': { supported: true, note: '基于场景高程采样' },
  'analysis:viewshed': { supported: true, note: '可视域栅格与最大可视边界' },
  'analysis:cutFillVolume': { supported: true, note: '设计高程面与地形差积分' },
  'analysis:3d-tiles-clipping': { supported: true, note: 'ENU 局部裁剪面' },
  'layer:3d-tiles-style': { supported: true, note: 'Cesium3DTileStyle 颜色与显隐表达式' },
  'analysis:terrain': { supported: true, note: 'profile / floodSimulate / slopeAspect / skyline 复用核心算法' },
  'effects:flyline': { supported: true },
  'effects:pulse': { supported: true },
  'effects:radar': { supported: true },
  'effects:flowline': { supported: true },
  'effects:waterwave': { supported: true },
  'export:image': { supported: true, note: 'PNG / JPEG / PDF' },
  'timeline:basic': { supported: true, note: '简易时间轴，与 viewer.clock 同步' },
  'timeline:viewport': { supported: true, note: '视口时间轴 / 时序服务 / 运动要素 / 轨迹回放 / 逐帧导出' },
  'compare:swipe': { supported: true, note: '单场景影像卷帘（scene.splitPosition），仅对影像层生效' },
  'composition:multiPane': { supported: true, note: '多窗格 / 联动 / 画中画 / 放大镜，受 WebGL 上下文数量限制' },
  'composition:overviewMap': { supported: true, note: '独立辅助 Viewer 全局鹰眼，蓝框实时指示当前视野' },
  'composition:differenceHighlight': { supported: true, note: '复用核心几何分析算法，差集结果上图' },
  'interaction:draw': { supported: true, note: 'draw / hoverTooltip / addContextMenu / 空间量测' },
  'view:geocode': { supported: true, note: 'addressToCoord / coordToAddress 可注入业务地理编码服务' },
  'interaction:edit': { supported: true, note: '顶点拖拽 / Shift 整体平移 / 双击删点 / 顶点与边吸附 / commit 写回 Entity' },
  'layer:mvt': { supported: true, note: 'PBF 解码 + MapLibre/Mapbox Style Canvas 栅格化 ImageryProvider；支持像素拾取、featureclick 与单要素独立样式；addMvt 亦支持直接传 PMTiles 归档' },
  'layer:pmtiles': { supported: true, note: 'PMTiles Range 解包，MVT 走 Canvas 栅格化并支持要素拾取与单要素样式，栅格归档直出' },
  'overlay:three-deck': { supported: true, note: '通过 webgis-sdk/three 按需加载；透明 WebGL 画布叠加，Three.js 相机按真实 ECEF→ENU 位姿同步，deck.gl 同步 longitude/latitude/zoom/pitch/bearing；勿与 Cesium 深度缓冲混排' },
  'export:map-composer': { supported: false, note: '单 WebGL 上下文无法离屏重排多图层；高 DPI 出图请用 exportImage({ scale / dpi })' },
  'layer:blend-shader': { supported: true, note: 'PostProcessStage GLSL 后处理实现 16 种 W3C 混合模式；可见影像瓦片合成为透明 Canvas 并同步为 Cesium.Texture 叠加纹理，同一时刻仅一个图层参与混合' },
  'layer:blend-css': { supported: false, note: 'WebGL 合成不走 DOM CSS mix-blend-mode；layerBlend 改用后处理着色器等价实现' },
  'view:projection-2d': { supported: false, note: 'Cesium 固定 WGS84 大地坐标，不做任意 2D 投影平面视图；仅补数据重投影（EPSG:3857 / 4490 / CGCS2000 / GCJ-02 / BD-09 → EPSG:4326）' },
  'data:reproject': { supported: true, note: 'reprojectCoord / reprojectData 与图层 crs / srsName 自动重投影到 WGS84' },
  'overlay:wkt-image': { supported: true, note: '图片拉伸自适应到 WKT 外接矩形' },
  'overlay:echarts': { supported: true, note: '自定义 wgsGeo 坐标系将经纬度实时投影到三维画布；支持散点/涟漪/流向线/自定义柱图，随相机同步；ECharts 为可选 peer 依赖' },
};

const ZOOM_BASE_HEIGHT = 20_000_000;

function zoomToHeight(zoom: number): number {
  return Math.max(20, ZOOM_BASE_HEIGHT / Math.pow(2, Math.max(0, Math.min(22, zoom))));
}

function heightToZoom(height: number): number {
  return Math.log2(ZOOM_BASE_HEIGHT / Math.max(20, height));
}

function isBounds(v: unknown): v is Bounds {
  return Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number');
}

function isLngLat(v: unknown): v is LngLat {
  return Array.isArray(v) && v.length >= 2 && typeof v[0] === 'number' && typeof v[1] === 'number';
}

function downloadBlob(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface CesiumEngineOptionsInternal extends CesiumEngineOptions {
  view?: {
    center?: LngLat;
    zoom?: number;
    bounds?: Bounds;
    minZoom?: number;
    maxZoom?: number;
  };
  autoFit?: AutoFitInput;
}

export class CesiumEngine {
  // 同步补齐的契约方法（由各能力模块在构造函数注入）
  declare addWkb: MapEngineApi['addWkb'];
  declare addShapefile: MapEngineApi['addShapefile'];
  declare addCustomSource: MapEngineApi['addCustomSource'];
  declare removeFeature: MapEngineApi['removeFeature'];
  declare clearData: MapEngineApi['clearData'];
  declare setFeatureStyle: MapEngineApi['setFeatureStyle'];
  declare setStyleByRule: MapEngineApi['setStyleByRule'];
  declare setLayerFilter: MapEngineApi['setLayerFilter'];
  declare setLayerMinMaxZoom: MapEngineApi['setLayerMinMaxZoom'];
  declare setLayerExtent: MapEngineApi['setLayerExtent'];
  declare lockLayer: MapEngineApi['lockLayer'];
  declare unlockLayer: MapEngineApi['unlockLayer'];
  declare addHeatmap: MapEngineApi['addHeatmap'];
  declare addCluster: MapEngineApi['addCluster'];
  declare addChoropleth: MapEngineApi['addChoropleth'];
  declare addGridStat: MapEngineApi['addGridStat'];
  declare addHexbin: MapEngineApi['addHexbin'];
  declare addIsoline: MapEngineApi['addIsoline'];
  declare getWmtsCapabilities: MapEngineApi['getWmtsCapabilities'];
  declare addWmtsFromCapabilities: MapEngineApi['addWmtsFromCapabilities'];
  declare wfsTransaction: MapEngineApi['wfsTransaction'];
  declare addTms: MapEngineApi['addTms'];
  declare addWcs: MapEngineApi['addWcs'];
  declare addWps: MapEngineApi['addWps'];
  declare addCsw: MapEngineApi['addCsw'];
  declare addOgcApiMaps: MapEngineApi['addOgcApiMaps'];
  declare addOgcApiCoverages: MapEngineApi['addOgcApiCoverages'];
  declare addServiceBatch: MapEngineApi['addServiceBatch'];
  declare multiPaneLayout: MapEngineApi['multiPaneLayout'];
  declare syncMaps: MapEngineApi['syncMaps'];
  declare differenceHighlight: MapEngineApi['differenceHighlight'];
  declare insetMap: MapEngineApi['insetMap'];
  declare magnifier: MapEngineApi['magnifier'];
  declare responsiveLayout: MapEngineApi['responsiveLayout'];
  declare viewHistory: MapEngineApi['viewHistory'];
  declare lockView: MapEngineApi['lockView'];
  declare unlockView: MapEngineApi['unlockView'];
  declare animateAlong: MapEngineApi['animateAlong'];
  declare showLocation: MapEngineApi['showLocation'];
  declare setLocateStyle: MapEngineApi['setLocateStyle'];
  declare trackLocation: MapEngineApi['trackLocation'];
  declare stopTracking: MapEngineApi['stopTracking'];
  declare followLocation: MapEngineApi['followLocation'];
  declare getCurrentPosition: MapEngineApi['getCurrentPosition'];
  declare addressToCoord: MapEngineApi['addressToCoord'];
  declare coordToAddress: MapEngineApi['coordToAddress'];
  declare createViewportTimeline: MapEngineApi['createViewportTimeline'];
  declare setLayerTimeBinding: MapEngineApi['setLayerTimeBinding'];
  declare addTimeSeriesService: MapEngineApi['addTimeSeriesService'];
  declare addMovingFeature: MapEngineApi['addMovingFeature'];
  declare addTrajectoryPlayback: MapEngineApi['addTrajectoryPlayback'];
  declare exportTimelineFrames: MapEngineApi['exportTimelineFrames'];
  declare addPatternFill: MapEngineApi['addPatternFill'];
  declare addWktImageTrack: MapEngineApi['addWktImageTrack'];
  declare addSpriteAnimation: MapEngineApi['addSpriteAnimation'];
  declare addVideoOverlay: MapEngineApi['addVideoOverlay'];
  // Cesium 特色与 atglobe 借鉴能力
  declare flatten3dTiles: (opts: import('../../types/cesium').CesiumFlattenOptions) => boolean;
  declare terrainExaggeration: (factor: number) => void;
  declare add4490Imagery: (url: string, opts?: Record<string, unknown>) => { id: string; remove(): void };
  declare tilesetFlood: (layerId: string, height: number, bounds?: Bounds) => number;
  declare resetTilesetGeometry: (layerId?: string) => void;
  declare clearFlood: (layerId?: string) => number;
  declare destroyExtras: () => void;
  // Three.js / deck.gl 透明叠加（按需 import 'webgis-sdk/three' 后可用）
  declare initThreeScene: (opts?: import('../../types/three-ext').ThreeSceneOptions) => Promise<import('../../types/three-ext').ThreeSceneHandle>;
  declare addThreeModel: (url: string, pos: import('../../types/three-ext').ThreePosition, opts?: import('../../types/three-ext').ThreeModelOptions) => Promise<import('../../types/three-ext').ThreeObjectHandle>;
  declare addThreePrimitive: (pos: import('../../types/three-ext').ThreePosition, opts?: import('../../types/three-ext').ThreePrimitiveOptions) => Promise<import('../../types/three-ext').ThreeObjectHandle>;
  declare syncCameraWithMap: () => Promise<void>;
  declare pickThreeObject: (pixel: [number, number]) => Promise<import('../../types/three-ext').PickedThreeObject | null>;
  declare disposeThreeScene: (id?: string) => Promise<void>;
  declare initDeckLayer: (opts?: import('../../types/deck').DeckLayerOptions) => Promise<import('../../types/deck').DeckLayerHandle>;
  declare addScatterplotLayer: (data: import('../../types/deck').DeckDataInput, opts?: Record<string, unknown>) => Promise<string>;
  declare addArcLayer: (data: import('../../types/deck').DeckDataInput, opts?: Record<string, unknown>) => Promise<string>;
  declare addPolygonLayer: (data: import('../../types/deck').DeckDataInput, opts?: Record<string, unknown>) => Promise<string>;
  declare disposeDeckLayer: () => Promise<void>;
  declare getDeckLayer: (id: string) => unknown | null;

  readonly viewer: Cesium.Viewer;
  readonly cesium = Cesium;
  private bus = new EventBus();
  private layers: CesiumLayerManager;
  private effects: CesiumEffectsController;
  private interaction: CesiumInteractionController;
  private elevation: ElevationSampler | null = null;
  private bookmarks = new Map<string, { position: Cesium.Cartesian3; heading: number; pitch: number; roll: number }>();
  private timeline: TimelineController | null = null;
  private swipeState: CesiumSwipeState | null = null;
  private blinkTimer: ReturnType<typeof setInterval> | null = null;
  private moveEndTimer: ReturnType<typeof setTimeout> | null = null;
  private resizeObserver?: ResizeObserver;
  private destroyed = false;
  private seq = 0;
  private creditEl: HTMLDivElement;
  /** 地形分析结果（彩色地形面 / 挖填方体 / 可视域网格），可按 id 清除 */
  private analysisMeshes = new Map<string, TerrainMeshHandle>();
  private mvtPick: CesiumMvtPickController;
  private overlayBridge: CesiumOverlayBridge;
  private disposeOverlayExtensions: () => void = () => {};
  private blend: CesiumBlendController;

  constructor(private readonly mapHost: HTMLElement, private readonly opts: CesiumEngineOptionsInternal = {}) {
    if (typeof window !== 'undefined' && opts.cesiumBaseUrl) {
      (window as unknown as Record<string, unknown>).CESIUM_BASE_URL = opts.cesiumBaseUrl;
    }
    if (opts.ionToken) Cesium.Ion.defaultAccessToken = opts.ionToken;

    this.creditEl = document.createElement('div');
    this.creditEl.style.cssText = 'position:absolute;right:0;bottom:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;';
    mapHost.appendChild(this.creditEl);

    const terrainProvider: Cesium.TerrainProvider = new Cesium.EllipsoidTerrainProvider();

    this.viewer = new Cesium.Viewer(mapHost, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      baseLayer: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      shouldAnimate: true,
      creditContainer: this.creditEl,
      terrainProvider,
      contextOptions: { webgl: { preserveDrawingBuffer: true } },
      ...(opts.viewerOptions as Cesium.Viewer.ConstructorOptions | undefined),
    });
    if (typeof opts.terrain === 'object' && opts.terrain?.url) {
      void Cesium.CesiumTerrainProvider.fromUrl(opts.terrain.url, {
        headers: opts.terrain.headers,
      } as Cesium.CesiumTerrainProvider.ConstructorOptions).then((p) => {
        if (!this.destroyed) this.viewer.terrainProvider = p;
      }).catch(() => { /* 地形服务不可用时保留椭球地形 */ });
    }

    this.viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#0b1b2f');
    this.viewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#07111f');
    // 贴地矢量默认不参与地形深度测试：开启时 height=0 的点/线/面会与椭球深度缓冲
    // 产生 z-fighting，表现为「显示不全」（面被裁成碎片、线消失、点成月牙）。
    // 与 Cesium/Mars3D 默认一致保持关闭；需要地形遮挡的高级场景可在具体分析中按需开启。
    this.viewer.scene.globe.depthTestAgainstTerrain = false;
    this.viewer.scene.screenSpaceCameraController.minimumZoomDistance = 50;
    this.viewer.scene.screenSpaceCameraController.maximumZoomDistance = 50_000_000;

    this.layers = new CesiumLayerManager({
      viewer: this.viewer,
      bus: this.bus,
      onBounds: (bounds) => this.fitBounds(bounds),
    });
    this.effects = new CesiumEffectsController(this.viewer);
    this.interaction = new CesiumInteractionController({
      viewer: this.viewer,
      mapHost,
      getLayerIdOfEntity: (entity) => this.findEntityLayerId(entity),
      onEvent: (event, payload) => this.bus.emit(event, payload),
    });
    this.mvtPick = new CesiumMvtPickController({
      viewer: this.viewer,
      getLayerRecords: () => this.layers.getAll(),
      pickLngLat: (position) => this.interaction.pickLngLat(position),
      heightToZoom,
    });
    this.blend = new CesiumBlendController({
      viewer: this.viewer,
      mapHost,
      getLayerRecords: () => this.layers.getAll(),
      onLayerChange: (id, mode) => this.bus.emit('layer:change', { id, action: 'blend', mode }),
    });

    this.overlayBridge = createCesiumOverlayBridge({
      viewer: this.viewer,
      mapHost,
      emit: (event, payload) => this.bus.emit(event, payload),
      pickLngLat: (pixel) => this.interaction.pickLngLat(pixel) ?? undefined,
    });
    const overlayExt = createCesiumOverlayExtensions({ host: this.overlayBridge.host, emit: (e, p) => this.bus.emit(e, p) });
    Object.assign(this, overlayExt.api);
    this.disposeOverlayExtensions = overlayExt.dispose;

    Object.assign(this,
      createCesiumDataFill(this),
      createCesiumThematic(this),
      createCesiumServices(this),
      createCesiumComposition(this),
      createCesiumLocation(this),
      createCesiumTimelineFill(this),
      createCesiumTexture(this),
      createCesiumAtglobe(this),
      createCesiumEcharts({ viewer: this.viewer, mapHost: this.mapHost }),
    );
    this.destroyExtras = () => {
      const extras = this as unknown as {
        _disposeLocation?: () => void;
        _disposeComposition?: () => void;
        _disposeAtglobe?: () => void;
        _disposeEcharts?: () => void;
      };
      extras._disposeLocation?.();
      extras._disposeComposition?.();
      extras._disposeAtglobe?.();
      extras._disposeEcharts?.();
    };

    this.initCamera();
    this.bindEvents();

    // 同步 Cesium 画布尺寸：容器布局完成后与后续尺寸变化时刷新
    requestAnimationFrame(() => {
      if (!this.destroyed && !this.viewer.isDestroyed()) this.viewer.resize();
    });
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed && !this.viewer.isDestroyed()) this.viewer.resize();
      });
      this.resizeObserver.observe(mapHost);
    }
  }

  private initCamera(): void {
    const view = this.opts.view;
    if (view?.bounds) {
      this.fitBounds(view.bounds, 0);
    } else if (view?.center) {
      const h = this.opts.cameraHeight ?? zoomToHeight(view.zoom ?? 12);
      this.viewer.camera.setView({
        destination: toCartesian3(view.center, h),
        orientation: { heading: 0, pitch: Cesium.Math.toRadians(-90), roll: 0 },
      });
    } else {
      this.viewer.camera.setView({
        destination: toCartesian3([116.4, 39.9], 5_000_000),
        orientation: { heading: 0, pitch: Cesium.Math.toRadians(-90), roll: 0 },
      });
    }
    if (view?.minZoom !== undefined || view?.maxZoom !== undefined) {
      this.setMinMaxZoom(view.minZoom ?? 0, view.maxZoom ?? 22);
    }
  }

  private bindEvents(): void {
    const handler = new Cesium.ScreenSpaceEventHandler(this.viewer.scene.canvas);
    handler.setInputAction((movement: { endPosition: Cesium.Cartesian2 }) => {
      const ll = this.interaction.pickLngLat(movement.endPosition);
      this.bus.emit('hover', { lngLat: ll });
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    handler.setInputAction((click: { position: Cesium.Cartesian2 }) => {
      const ll = this.interaction.pickLngLat(click.position);
      const picked = this.viewer.scene.pick(click.position);
      if (picked?.id instanceof Cesium.Entity && !this.interaction.isInternalEntity(picked.id)) {
        const entity = picked.id as Cesium.Entity;
        const properties = entity.properties instanceof Cesium.PropertyBag
          ? ((entity.properties.getValue(Cesium.JulianDate.now()) as Record<string, unknown>) ?? {})
          : {};
        this.bus.emit('featureclick', {
          lngLat: ll ?? [0, 0],
          layerId: this.findEntityLayerId(entity),
          properties: { ...properties, name: properties.name ?? entity.name ?? entity.id },
        });
      } else {
        void this.pickMvtFeatureAt([click.position.x, click.position.y]).then((hit) => {
          if (hit) {
            this.bus.emit('featureclick', {
              lngLat: ll ?? [0, 0],
              layerId: hit.layerId,
              featureId: hit.feature.id,
              geometry: hit.feature.geometry,
              properties: hit.feature.properties,
              geometryType: hit.geometryType,
            });
          }
        });
      }
      this.bus.emit('click', { lngLat: ll });
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    this.viewer.camera.changed.addEventListener(() => {
      if (this.moveEndTimer) clearTimeout(this.moveEndTimer);
      this.moveEndTimer = setTimeout(() => {
        this.bus.emit('moveend', this.getViewState());
      }, 120);
    });
  }

  private findEntityLayerId(entity: Cesium.Entity): string | undefined {
    for (const rec of this.layers.getAll()) {
      if (rec.entities?.includes(entity)) return rec.id;
      if (rec.dataSource?.entities.getById(String(entity.id)) === entity) return rec.id;
    }
    return undefined;
  }

  // ---------- 事件 ----------
  on(event: MapEventName | string, cb: EventHandler): void { this.bus.on(event, cb); }
  off(event: MapEventName | string, cb: EventHandler): void { this.bus.off(event, cb); }

  // ---------- 视图 ----------
  getCameraState(): CesiumCameraState {
    const c = this.viewer.camera;
    const carto = toCartographic([0, 0]);
    const pos = c.positionCartographic;
    const center = this.getCenterFromView();
    void carto;
    return {
      center,
      height: pos?.height ?? 0,
      heading: toDegrees(c.heading),
      pitch: toDegrees(c.pitch),
      roll: toDegrees(c.roll),
    };
  }

  private getCenterFromView(): LngLat {
    const canvas = this.viewer.scene.canvas;
    const w = canvas?.clientWidth || 800;
    const h = canvas?.clientHeight || 600;
    const ll = this.interaction.pickLngLat(new Cesium.Cartesian2(w / 2, h / 2));
    if (ll) return ll;
    const c = this.viewer.camera.positionCartographic;
    return [toDegrees(c.longitude), toDegrees(c.latitude)];
  }

  getViewState(): { center: LngLat; zoom: number; scale: number; rotation?: number } {
    const center = this.getCenterFromView();
    const height = this.viewer.camera.positionCartographic?.height ?? zoomToHeight(12);
    const zoom = heightToZoom(height);
    const scale = (156543.03392 * Math.cos((center[1] * Math.PI) / 180)) / Math.pow(2, zoom);
    return {
      center,
      zoom,
      scale,
      rotation: toDegrees(this.viewer.camera.heading),
    };
  }

  getBounds(): Bounds {
    const canvas = this.viewer.scene.canvas;
    const w = canvas?.clientWidth || 800;
    const h = canvas?.clientHeight || 600;
    const pts = [
      this.interaction.pickLngLat(new Cesium.Cartesian2(0, 0)),
      this.interaction.pickLngLat(new Cesium.Cartesian2(w, 0)),
      this.interaction.pickLngLat(new Cesium.Cartesian2(w, h)),
      this.interaction.pickLngLat(new Cesium.Cartesian2(0, h)),
      this.getCenterFromView(),
    ].filter((p): p is LngLat => Boolean(p));
    if (!pts.length) return [115.0, 38.5, 117.8, 41.2];
    const lngs = pts.map((p) => p[0]);
    const lats = pts.map((p) => p[1]);
    return [
      Math.max(-180, Math.min(...lngs)),
      Math.max(-85, Math.min(...lats)),
      Math.min(180, Math.max(...lngs)),
      Math.min(85, Math.max(...lats)),
    ];
  }

  flyTo(target: LngLat | Bounds, opts: Record<string, unknown> = {}): Promise<boolean> {
    const duration = Number(opts.duration ?? 0.6);
    if (isBounds(target)) {
      this.viewer.camera.flyTo({ destination: boundsToRectangle(target), duration });
      return Promise.resolve(true);
    }
    if (!isLngLat(target)) return Promise.resolve(false);
    const height = Number(opts.height ?? (opts.zoom !== undefined ? zoomToHeight(Number(opts.zoom)) : this.viewer.camera.positionCartographic.height));
    const heading = opts.heading !== undefined ? Cesium.Math.toRadians(Number(opts.heading)) : this.viewer.camera.heading;
    const pitch = opts.pitch !== undefined ? Cesium.Math.toRadians(Number(opts.pitch)) : Cesium.Math.toRadians(-90);
    // destination 是相机位置而非注视点：带俯角时须沿 heading 反方向后移，
    // 否则目标会落到屏幕下缘甚至视野之外（3D Tiles / 地形分析因此「看不到效果」）。
    const absPitch = Math.min(Math.abs(pitch), Math.PI / 2 - 0.01);
    const horiz = Math.abs(pitch) < 0.01 ? 0 : height / Math.tan(absPitch);
    const latRad = (target[1] * Math.PI) / 180;
    const dLat = -(Math.cos(heading) * horiz) / 111320;
    const dLng = -(Math.sin(heading) * horiz) / (111320 * Math.max(0.05, Math.cos(latRad)));
    this.viewer.camera.flyTo({
      destination: toCartesian3([target[0] + dLng, target[1] + dLat], height),
      orientation: {
        heading,
        pitch,
        roll: opts.roll !== undefined ? Cesium.Math.toRadians(Number(opts.roll)) : 0,
      },
      duration,
    });
    return Promise.resolve(true);
  }

  fitBounds(bounds: Bounds, _padding?: number): void {
    const rect = boundsToRectangle(bounds);
    this.viewer.camera.flyTo({ destination: rect, duration: 0.4 });
  }

  fitToLayer(id: string, _opts?: AutoFitInput): boolean {
    const rec = this.layers.get(id);
    if (!rec) return false;
    const bounds = rec.bounds
      ?? (rec.entities ? this.layers.boundsOfEntities(rec.entities) : undefined)
      ?? (rec.tileset ? this.layers.tilesetBounds(rec.tileset) : undefined);
    if (!bounds) return false;
    this.fitBounds(bounds);
    return true;
  }

  fitToLayers(ids: readonly string[], _opts?: AutoFitInput): boolean {
    const all: Bounds[] = [];
    for (const id of ids) {
      const rec = this.layers.get(id);
      if (!rec) continue;
      const b = rec.bounds
        ?? (rec.entities ? this.layers.boundsOfEntities(rec.entities) : undefined)
        ?? (rec.tileset ? this.layers.tilesetBounds(rec.tileset) : undefined);
      if (b) all.push(b);
    }
    if (!all.length) return false;
    this.fitBounds([
      Math.min(...all.map((b) => b[0])), Math.min(...all.map((b) => b[1])),
      Math.max(...all.map((b) => b[2])), Math.max(...all.map((b) => b[3])),
    ]);
    return true;
  }

  zoomBy(delta: number): void {
    const h = this.viewer.camera.positionCartographic.height;
    const next = Math.max(50, Math.min(50_000_000, h / Math.pow(2, delta)));
    const center = this.getCenterFromView();
    this.viewer.camera.setView({
      destination: toCartesian3(center, next),
      orientation: { heading: this.viewer.camera.heading, pitch: this.viewer.camera.pitch, roll: 0 },
    });
  }

  resetView(): void {
    this.initCamera();
    this.bus.emit('moveend', this.getViewState());
  }

  setMinMaxZoom(min: number, max: number): void {
    this.viewer.scene.screenSpaceCameraController.minimumZoomDistance = Math.max(10, zoomToHeight(max));
    this.viewer.scene.screenSpaceCameraController.maximumZoomDistance = Math.max(100, zoomToHeight(min));
  }

  declare overviewMap: MapEngineApi['overviewMap'];

  rotateView(angle: number, opts: { duration?: number; onComplete?: () => void } = {}): void {
    const center = this.getCenterFromView();
    const carto = toCartographic(center);
    const transform = Cesium.Transforms.eastNorthUpToFixedFrame(this.viewer.camera.positionWC);
    void transform; void carto;
    this.viewer.camera.flyTo({
      destination: this.viewer.camera.positionWC,
      orientation: {
        heading: Cesium.Math.toRadians(angle),
        pitch: this.viewer.camera.pitch,
        roll: 0,
      },
      duration: opts.duration ?? 0.4,
      complete: opts.onComplete,
    });
  }

  resetRotation(opts?: { duration?: number; onComplete?: () => void }): void {
    this.rotateView(0, opts);
  }

  locateMe(opts: Record<string, unknown> = {}): unknown {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return Promise.reject(new SdkError('CAPABILITY_UNSUPPORTED', '当前环境不支持浏览器定位'));
    }
    return new Promise<LngLat>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const ll: LngLat = [pos.coords.longitude, pos.coords.latitude];
          void this.flyTo(ll, { zoom: 16 });
          (opts.onSuccess as ((c: LngLat) => void) | undefined)?.(ll);
          resolve(ll);
        },
        (err) => {
          (opts.onError as ((e: unknown) => void) | undefined)?.(err);
          reject(err);
        },
      );
    });
  }

  // ---------- 交互 ----------
  measureDistance = (opts?: Record<string, unknown>) => this.interaction.measureDistance(opts);
  measureArea = (opts?: Record<string, unknown>) => this.interaction.measureArea(opts);
  measureAngle = (opts?: Record<string, unknown>) => this.interaction.measureAngle(opts);
  /** 清除全部已完成的量测图形与标签 */
  clearMeasurements = () => this.interaction.clearMeasurements();
  queryByPoint = (lng: number, lat: number, opts?: Record<string, unknown>) => this.interaction.queryByPoint(lng, lat, opts);
  queryByBox = (bounds: Bounds, opts?: Record<string, unknown>) => this.interaction.queryByBox(bounds, opts);
  hoverTooltip = (opts?: Parameters<CesiumInteractionController['hoverTooltip']>[0]) => this.interaction.hoverTooltip(opts);
  addContextMenu = (...args: Parameters<CesiumInteractionController['addContextMenu']>) => this.interaction.addContextMenu(...args);
  addPopup = (lngLat: LngLat, html: string, opts?: PopupOptions): PopupHandle => this.interaction.addPopup(lngLat, html, opts);
  pickFeature = (pixel: number[], opts?: Parameters<CesiumInteractionController['pickFeature']>[1]) => this.interaction.pickFeature(pixel, opts);
  /** 按屏幕像素拾取 MVT / PMTiles 要素，返回含 EPSG:4326 几何的要素 */
  pickMvtFeatureAt = (pixel: number[], opts?: { pixelTolerance?: number; layerIds?: readonly string[] }) => this.mvtPick.pickAt(pixel, opts);
  /** 给单个 MVT / PMTiles 要素叠加独立样式（featureId 可带 layerId 前缀） */
  setMvtFeatureStyle = (layerId: string, featureId: string, style?: MvtFeatureStyle) => this.mvtPick.setStyle(layerId, featureId, style);
  /** 清除单要素或整个图层的 MVT 独立样式 */
  clearMvtFeatureStyle = (layerId?: string, featureId?: string) => this.mvtPick.clearStyle(layerId, featureId);
  draw = (opts?: Parameters<CesiumInteractionController['draw']>[0]) => this.interaction.draw(opts);
  highlight = (id: string, opts?: Parameters<CesiumInteractionController['highlight']>[1]) => this.interaction.highlight(id, opts);

  // ---------- 图层 ----------
  /** 跨引擎统一底图切换（含注记叠加与离线经纬网降级） */
  switchBasemap(option: BasemapOption): void {
    this.layers.clearBasemap();
    const def = option.def;
    if (def.metadata?.offlineGrid === true) {
      this.layers.addImageryProvider('offline-grid', '离线经纬网', createOfflineGridProvider(), -100);
    } else {
      this.layers.add({ ...def, basemap: true, autoFit: false, zIndex: def.zIndex ?? -100 });
      for (const ov of option.overlays ?? []) {
        this.layers.add({ ...ov, basemap: true, autoFit: false, zIndex: ov.zIndex ?? -90 });
      }
    }
    this.bus.emit('basemap:change', { id: option.id, name: option.name });
    this.bus.emit('layer:change', { action: 'basemap' });
  }

  addLayer(def: LayerDef): CesiumLayerRecord { return this.layers.add(def); }
  removeLayer(id: string): boolean {
    const ok = this.layers.remove(id);
    if (ok) this.clearFlood?.(id);
    return ok;
  }
  getLayer(id: string): CesiumLayerRecord | undefined { return this.layers.get(id); }
  getAllLayers(): CesiumLayerRecord[] { return this.layers.getAll(); }
  getLayerTree(): LayerTreeNode[] { return this.layers.getTree(); }
  getLayerGroup(id: string): LayerGroupHandle | undefined { return this.layers.getGroup(id); }
  setLayerVisible = (id: string, visible: boolean) => this.layers.setVisible(id, visible);
  setLayerOpacity = (id: string, opacity: number) => this.layers.setOpacity(id, opacity);
  setLayerStyle = (id: string, style: StyleInput | StyleRuleFn) => this.layers.setStyle(id, style);
  setLayerZIndex = (id: string, zIndex: number) => this.layers.setZIndex(id, zIndex);
  sortLayers = (order: readonly string[]) => this.layers.sortLayers(order);
  layerGroup = (name: string, ids: readonly string[]) => this.layers.layerGroup(name, ids);
  getLayerLegend(id: string): LegendItem[] { return this.layers.get(id)?.legend ?? []; }

  moveLayerUp(id: string): void {
    const rec = this.layers.get(id);
    if (rec) this.layers.setZIndex(id, rec.zIndex + 1);
  }
  moveLayerDown(id: string): void {
    const rec = this.layers.get(id);
    if (rec) this.layers.setZIndex(id, Math.max(0, rec.zIndex - 1));
  }
  moveLayerToTop(id: string): void {
    const max = Math.max(0, ...this.layers.getAll().map((r) => r.zIndex));
    this.layers.setZIndex(id, max + 1);
  }
  moveLayerToBottom(id: string): void {
    const min = Math.min(0, ...this.layers.getAll().map((r) => r.zIndex));
    this.layers.setZIndex(id, min - 1);
  }

  layerSwitch(config: LayerSwitchConfig): LayerSwitchController {
    let active = config.active;
    return {
      setActive: (id: string) => {
        active = id;
        for (const opt of config.options ?? []) {
          this.layers.setVisible(opt.id, opt.id === active);
        }
      },
      getActive: () => active,
      addOption: (opt: { id: string; name: string; def?: LayerDef }) => {
        if (opt.def) this.layers.add({ ...opt.def, id: opt.id, name: opt.name, basemap: true });
      },
      remove: () => {},
    } as unknown as LayerSwitchController;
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
    this.bus.emit('layer:refresh', { id, status: rec.status });
  }

  getServiceStatus(id: string): ServiceStatus {
    const rec = this.layers.get(id);
    return {
      id,
      status: rec?.status === 'error' ? 'error' : rec?.status === 'ready' ? 'ready' : 'loading',
      error: rec?.error,
    } as unknown as ServiceStatus;
  }

  // ---------- 服务快捷方法 ----------
  addWms(url: string, params: Record<string, unknown>, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'wms', url, params });
  }
  addWmts(url: string, layer: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'wmts', url, params: { ...((opts.params ?? {}) as object), layer } });
  }
  addXyz(url: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'xyz', url });
  }
  addWfs(url: string, typeName: string, opts: Record<string, unknown> = {}): unknown {
    const { count, bbox, version, srsName, headers, ...rest } = opts;
    return this.addLayer({
      ...(rest as unknown as LayerDef),
      type: 'wfs',
      url,
      params: {
        ...((opts.params ?? {}) as object),
        typeName,
        ...(count !== undefined ? { count } : {}),
        ...(bbox !== undefined ? { bbox } : {}),
        ...(version !== undefined ? { version } : {}),
        ...(srsName !== undefined ? { srsName } : {}),
        ...(headers !== undefined ? { headers } : {}),
      },
    });
  }
  addArcgisRest(url: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'arcgis-rest', url });
  }
  addTileJson(url: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'tilejson', url });
  }
  /** MVT 矢量瓦片：解析 Style JSON 后在 Canvas 栅格化输出；url 为 .pmtiles 归档时自动 Range 解包，契约与 OL addMvt 一致 */
  addMvt(url: string, style: string | Record<string, unknown>, opts: Record<string, unknown> = {}): Promise<CesiumLayerRecord> {
    const { id = `mvt-${++this.seq}`, params: extraParams, ...rest } = opts;
    const def: LayerDef = {
      ...(rest as unknown as LayerDef),
      id: String(id),
      type: 'mvt',
      url,
      params: { ...(extraParams as object | undefined), ...rest, style },
    };
    return this.addAsyncImagery(def);
  }
  /** PMTiles 归档：支持 MVT 与 PNG/JPEG/WebP 栅格瓦片 */
  addPmtiles(url: string, opts: Record<string, unknown> = {}): Promise<CesiumLayerRecord> {
    const { id = `pmtiles-${++this.seq}`, params: extraParams, ...rest } = opts;
    const def: LayerDef = {
      ...(rest as unknown as LayerDef),
      id: String(id),
      type: 'pmtiles',
      url,
      params: { ...(extraParams as object | undefined), ...rest },
    };
    return this.addAsyncImagery(def);
  }
  private addAsyncImagery(def: LayerDef): Promise<CesiumLayerRecord> {
    const id = def.id;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        this.bus.off('layer:change', onChange);
        this.bus.off('layer:error', onError);
      };
      const onChange = (payload: unknown) => {
        const e = payload as Record<string, unknown>;
        if (e.id !== id) return;
        if (e.action === 'ready') { cleanup(); const rec = this.layers.get(id!); if (rec) resolve(rec); }
        else if (e.action === 'error') { cleanup(); reject(new SdkError('SERVICE_LOAD_FAILED', this.layers.get(id!)?.error ?? `图层加载失败：${id}`)); }
      };
      const onError = (payload: unknown) => {
        const e = payload as Record<string, unknown>;
        if (e.id !== id) return;
        cleanup();
        reject(new SdkError('SERVICE_LOAD_FAILED', String(e.error ?? `图层加载失败：${id}`)));
      };
      this.bus.on('layer:change', onChange);
      this.bus.on('layer:error', onError);
      const rec = this.addLayer(def);
      if (rec.status === 'ready') { cleanup(); resolve(rec); }
      else if (rec.status === 'error') { cleanup(); reject(new SdkError('SERVICE_LOAD_FAILED', rec.error ?? `图层加载失败：${id}`)); }
    });
  }
  add3dTiles(url: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: '3d-tiles', url, params: opts });
  }
  addI3s(url: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'i3s', url, params: opts });
  }
  addTerrain(url: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'terrain', url, params: opts });
  }
  addGeoJSON(data: unknown, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'geojson', data });
  }
  addWkt(wkt: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'wkt', data: wkt });
  }
  addKml(source: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'kml', data: source });
  }
  addGpx(source: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'gpx', data: source });
  }
  addCsvWithCoords(csv: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'csv', data: csv, params: opts });
  }
  addCoordList(coords: unknown, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'coordlist', data: coords, params: opts });
  }
  addTopoJSON(data: unknown, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'topojson', data, params: opts });
  }
  addOgcApiFeatures(url: string, collection: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'ogc-api-features', url, params: { ...((opts.params ?? {}) as object), collection } });
  }
  addOgcApiTiles(url: string, opts: Record<string, unknown> = {}): unknown {
    return this.addLayer({ ...(opts as unknown as LayerDef), type: 'ogc-api-tiles', url, params: opts });
  }

  // ---------- 图片贴地与三维标注 ----------
  addWktImage(wkt: string, imgUrl: string, opts: Record<string, unknown> = {}) {
    const entity = this.layers.addWktImage(wkt, imgUrl, opts);
    return {
      id: entity.id ?? '',
      remove: () => { this.viewer.entities.remove(entity); },
      setOpacity: (opacity: number) => {
        if (entity.rectangle?.material instanceof Cesium.ImageMaterialProperty) {
          entity.rectangle.material.color = new Cesium.ConstantProperty(Cesium.Color.WHITE.withAlpha(opacity));
        }
      },
    };
  }
  addImageOverlay(bounds: Bounds, imgUrl: string, opts: Record<string, unknown> = {}) {
    return this.addWktImage(`POLYGON ((${bounds[0]} ${bounds[1]}, ${bounds[2]} ${bounds[1]}, ${bounds[2]} ${bounds[3]}, ${bounds[0]} ${bounds[3]}, ${bounds[0]} ${bounds[1]}))`, imgUrl, opts);
  }
  addMarkerIcon(lng: number, lat: number, iconUrl: string, opts: Record<string, unknown> = {}) {
    const entity = this.viewer.entities.add({
      position: toCartesian3([lng, lat], Number(opts.height ?? 0)),
      billboard: {
        image: iconUrl,
        width: opts.width ? Number(opts.width) : undefined,
        height: opts.height ? Number(opts.height) : undefined,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      },
      label: opts.label ? { text: String(opts.label), pixelOffset: new Cesium.Cartesian2(0, -30), showBackground: true } : undefined,
    });
    return { id: String(entity.id), remove: () => { this.viewer.entities.remove(entity); } };
  }
  addLabel(wkt: string, text: string, opts: Record<string, unknown> = {}) {
    const geom = normalizeGeometryInput(wkt);
    const pos = collectPositions(geom)[0] ?? [116.4, 39.9];
    const entity = this.viewer.entities.add({
      position: toCartesian3([pos[0], pos[1]], Number(opts.height ?? 0)),
      label: {
        text,
        font: String(opts.font ?? '14px sans-serif'),
        fillColor: Cesium.Color.fromCssColorString(String(opts.color ?? '#ffffff')),
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString('#0f172acc'),
        pixelOffset: new Cesium.Cartesian2(0, -12),
      },
    });
    return { id: String(entity.id), remove: () => { this.viewer.entities.remove(entity); } };
  }

  // ---------- 动效 ----------
  addFlyLine = (from: LngLat, to: LngLat, opts?: Parameters<CesiumEffectsController['addFlyLine']>[2]) => this.effects.addFlyLine(from, to, opts);
  addPulsePoint = (lng: number, lat: number, opts?: Parameters<CesiumEffectsController['addPulsePoint']>[2]) => this.effects.addPulsePoint(lng, lat, opts);
  addRadarScan = (lng: number, lat: number, opts?: Parameters<CesiumEffectsController['addRadarScan']>[2]) => this.effects.addRadarScan(lng, lat, opts);
  addFlowLine = (wkt: string, opts?: Parameters<CesiumEffectsController['addFlowLine']>[1]) => this.effects.addFlowLine(wkt, opts);
  addWaterWave = (wkt: string, opts?: Parameters<CesiumEffectsController['addWaterWave']>[1]) => this.effects.addWaterWave(wkt, opts);
  pauseEffect = (id: string) => this.effects.pauseEffect(id);
  resumeEffect = (id: string) => this.effects.resumeEffect(id);

  selectMode(_mode: SelectModeType, _opts?: SelectModeOptions): SelectModeHandle {
    return unsupported('selectMode');
  }
  editFeature = (id: string, opts?: EditFeatureOptions): EditFeatureHandle => this.interaction.editFeature(id, opts);
  snapToFeature = (opts?: SnapOptions): SnapHandle => this.interaction.snapToFeature(opts);

  // ---------- 对比、书签、时间轴 ----------
  swipeCompare(a: string, b: string, opts: SwipeOptions = {}): SwipeController {
    this.stopSwipe();
    this.swipeState = createCesiumSwipe(this.viewer, this.layers, a, b, opts);
    return this.swipeState.controller;
  }
  stopSwipe(): void {
    this.swipeState?.restore();
    this.swipeState = null;
    this.stopBlink();
  }

  blinkCompare(a: string, b: string, interval = 1000): BlinkController {
    let active = true;
    let toggle = false;
    this.layers.setVisible(b, false);
    this.blinkTimer = setInterval(() => {
      if (!active) return;
      toggle = !toggle;
      this.layers.setVisible(a, toggle);
      this.layers.setVisible(b, !toggle);
      this.bus.emit('blinkchange', { active: true, a, b });
    }, Math.max(100, interval));
    return {
      stop: () => { active = false; this.stopBlink(); this.layers.setVisible(a, true); this.layers.setVisible(b, true); },
      destroy: () => { active = false; this.stopBlink(); },
      setInterval: (ms: number) => { this.stopBlink(); this.blinkTimer = setInterval(() => {
        toggle = !toggle;
        this.layers.setVisible(a, toggle);
        this.layers.setVisible(b, !toggle);
      }, ms); },
    } as unknown as BlinkController;
  }
  stopBlink(): void {
    if (this.blinkTimer) { clearInterval(this.blinkTimer); this.blinkTimer = null; }
    this.bus.emit('blinkchange', { active: false });
  }

  addBookmark(name: string): unknown {
    const c = this.viewer.camera;
    this.bookmarks.set(name, { position: c.positionWC.clone(new Cesium.Cartesian3()), heading: c.heading, pitch: c.pitch, roll: c.roll });
    return { name, count: this.bookmarks.size };
  }
  gotoBookmark(name: string): unknown {
    const cam = this.bookmarks.get(name);
    if (!cam) return false;
    this.viewer.camera.flyTo({
      destination: cam.position,
      orientation: { heading: cam.heading, pitch: cam.pitch, roll: cam.roll },
      duration: 0.5,
    });
    return true;
  }

  createTimeline(opts?: TimelineOptions): TimelineController {
    this.timeline?.remove();
    this.timeline = createCesiumTimeline(this.viewer, opts);
    const host = this.mapHost.querySelector<HTMLElement>('.wgs-page') ?? this.mapHost;
    host.appendChild(this.timeline.element);
    return this.timeline;
  }
  getTimeline(): TimelineController | null { return this.timeline; }
  setTimeline(tl: TimelineController | null): void {
    this.timeline?.remove();
    this.timeline = tl;
    if (tl?.element && !tl.element.parentElement) {
      (this.mapHost.querySelector<HTMLElement>('.wgs-page') ?? this.mapHost).appendChild(tl.element);
    }
  }

  // ---------- 导出与状态 ----------
  async exportImage(opts: CesiumExportImageOptions = {}): Promise<Blob> {
    const blob = await withExportResolution(this.viewer, opts, () => new Promise<Blob>((resolve, reject) => {
      this.viewer.scene.render();
      const canvas = this.viewer.scene.canvas;
      const type = String(opts.format ?? 'image/png');
      canvas.toBlob?.((b) => b ? resolve(b) : reject(new SdkError('UNKNOWN', '画布导出失败')), type, Number(opts.quality ?? 0.92));
    }));
    if (opts.autoDownload !== false) downloadBlob(blob, String(opts.filename ?? 'webgis-map.png'));
    return blob;
  }

  async exportPdf(opts: Record<string, unknown> = {}): Promise<Blob> {
    const jpeg = await this.exportImage({ ...opts, format: 'image/jpeg', autoDownload: false });
    const dataUrl = await blobToDataUrl(jpeg);
    const pdf = jpegToPdf(dataUrl, { width: Number(opts.width ?? 1200), height: Number(opts.height ?? 800) });
    if (opts.autoDownload !== false) downloadBlob(pdf, String(opts.filename ?? 'webgis-map.pdf'));
    return pdf;
  }

  printMap(opts: Record<string, unknown> = {}): void {
    void this.exportImage({ ...opts, autoDownload: false }).then((blob) => {
      const url = URL.createObjectURL(blob);
      const win = window.open('', '_blank');
      if (win) {
        win.document.write(`<html><head><title>打印地图</title></head><body style="margin:0"><img src="${url}" style="width:100%" onload="window.print()"/></body></html>`);
      }
    });
  }

  fullscreen(): void {
    const el = this.mapHost.querySelector<HTMLElement>('.wgs-page') ?? this.mapHost;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  }

  serializeState(): MapStateSnapshot {
    const vs = this.getViewState();
    return {
      center: vs.center,
      zoom: vs.zoom,
      rotation: vs.rotation ?? 0,
      layers: this.layers.getAll().map((l) => ({ id: l.id, visible: l.visible, opacity: l.opacity, zIndex: l.zIndex })),
    };
  }

  restoreState(state: MapStateSnapshot): void {
    void this.flyTo(state.center, { zoom: state.zoom, heading: state.rotation });
    for (const l of state.layers ?? []) {
      this.layers.setZIndex(l.id, l.zIndex);
      this.layers.setOpacity(l.id, l.opacity);
      this.layers.setVisible(l.id, l.visible);
    }
  }

  toGeoJSON(layerId: string): Record<string, unknown> {
    const rec = this.layers.get(layerId);
    return entitiesToGeoJson(rec?.entities ?? []) as unknown as Record<string, unknown>;
  }

  toWkt(id: string): string | string[] | null {
    const rec = this.layers.get(id);
    if (!rec?.entities?.length) return null;
    const fc = entitiesToGeoJson(rec.entities);
    const wkts = fc.features
      .map((f) => stringifyWkt((f.geometry ?? null) as never))
      .filter(Boolean);
    return wkts.length <= 1 ? (wkts[0] ?? null) : wkts;
  }

  toKml(layerId: string, opts: Record<string, unknown> = {}): string {
    const fc = this.toGeoJSON(layerId) as unknown as { features: Array<{ geometry?: Record<string, unknown>; properties?: Record<string, unknown> }> };
    const placemarks = (fc.features ?? []).map((f) => {
      const name = String(f.properties?.name ?? '');
      const type = String(f.geometry?.type ?? 'Point');
      const coords = JSON.stringify(f.geometry?.coordinates ?? []);
      return `<Placemark><name>${name}</name><ExtendedData>${Object.entries(f.properties ?? {}).map(([k, v]) => `<Data name="${k}"><value>${String(v)}</value></Data>`).join('')}</ExtendedData><description>${type} ${coords}</description></Placemark>`;
    }).join('');
    const kml = `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${placemarks}</Document></kml>`;
    if (opts.autoDownload !== false) downloadBlob(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' }), String(opts.filename ?? 'export.kml'));
    return kml;
  }

  getFeaturesInExtent(bounds: Bounds, opts: { layerIds?: readonly string[] } = {}): unknown[] {
    const out: unknown[] = [];
    for (const rec of this.layers.getAll()) {
      if (opts.layerIds && !opts.layerIds.includes(rec.id)) continue;
      for (const f of (entitiesToGeoJson(rec.entities ?? []).features ?? [])) {
        const pos = collectPositions((f.geometry ?? null) as never);
        if (pos.some((p) => p[0] >= bounds[0] && p[0] <= bounds[2] && p[1] >= bounds[1] && p[1] <= bounds[3])) {
          out.push(f);
        }
      }
    }
    return out;
  }

  // ---------- WKT 工具 ----------
  readonly wkt: WktUtils = {
    transformWkt: (wkt: string, from: string, to: string) => {
      void to;
      const geom = parseWkt(wkt);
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
      const g = geom as unknown as Record<string, unknown>;
      if ('coordinates' in g) g.coordinates = walk(g.coordinates);
      if (Array.isArray(g.geometries)) g.geometries = g.geometries.map((child) => {
        const cg = child as Record<string, unknown>;
        cg.coordinates = walk(cg.coordinates);
        return child;
      });
      return stringifyWkt(geom);
    },
    getWktBounds: (wkt: string) => {
      const pos = collectPositions(parseWkt(wkt));
      if (!pos.length) return [0, 0, 0, 0];
      return [Math.min(...pos.map((p) => p[0])), Math.min(...pos.map((p) => p[1])),
        Math.max(...pos.map((p) => p[0])), Math.max(...pos.map((p) => p[1]))];
    },
    getWktPoints: (wkt: string) => collectPositions(parseWkt(wkt)),
    getWktArea: (wkt: string) => {
      const g = parseWkt(wkt);
      const rings = (g as unknown as { coordinates?: number[][][] }).coordinates ?? [];
      const ring: LngLat[] = (rings[0] ?? []).map((c) => [c[0], c[1]]);
      return sphericalArea(ring);
    },
    getWktLength: (wkt: string) => {
      const pos = collectPositions(parseWkt(wkt));
      let len = 0;
      for (let i = 1; i < pos.length; i++) len += geodesicMeters(pos[i - 1], pos[i]);
      return len;
    },
  };
  transformWkt = (wkt: string, from: string, to: string) => this.wkt.transformWkt(wkt, from, to);
  getWktBounds = (wkt: string) => this.wkt.getWktBounds(wkt);
  getWktPoints = (wkt: string) => this.wkt.getWktPoints(wkt);
  getWktArea = (wkt: string) => this.wkt.getWktArea(wkt);
  getWktLength = (wkt: string) => this.wkt.getWktLength(wkt);

  fitWktBounds(bounds: Bounds, _autoFit?: AutoFitInput): void { this.fitBounds(bounds); }

  // ---------- 几何分析 ----------
  buffer(wkt: string, distance: number, opts: BufferOptions = {}): GeoJsonFeatureCollection {
    return analyzeBuffer(normalizeGeometryInput(wkt), distance, opts);
  }
  clip(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('clip', normalizeGeometryInput(a), normalizeGeometryInput(b), opts as Record<string, unknown>);
  }
  intersect(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('intersect', normalizeGeometryInput(a), normalizeGeometryInput(b), opts as Record<string, unknown>);
  }
  union(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('union', normalizeGeometryInput(a), normalizeGeometryInput(b), opts as Record<string, unknown>);
  }
  difference(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return analyzeGeometryOp('difference', normalizeGeometryInput(a), normalizeGeometryInput(b), opts as Record<string, unknown>);
  }
  queryByCircle(center: LngLat, radius: number, opts: SpatialQueryOptions = {}): unknown[] {
    const circle = buildCircleGeometry(center, radius, opts);
    return this.queryByGeometry(circle, opts);
  }
  queryByPolygon(wkt: GeoJsonInput, opts: SpatialQueryOptions = {}): unknown[] {
    return this.queryByGeometry(normalizeGeometryInput(wkt), opts);
  }
  private queryByGeometry(geom: GeoJsonGeometry, opts: SpatialQueryOptions = {}): unknown[] {
    const now = Cesium.JulianDate.now();
    const out: unknown[] = [];
    for (const rec of this.layers.getAll()) {
      if (opts.layerIds && !opts.layerIds.includes(rec.id)) continue;
      if (!rec.entities) continue;
      for (const e of rec.entities) {
        const pos = e.position?.getValue(now) as Cesium.Cartesian3 | undefined;
        if (!pos) continue;
        const c = fromCartesian3(pos);
        const feature = { type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [c.lng, c.lat] }, properties: {} };
        if (featureIntersects(feature, geom)) out.push({ id: e.id, layerId: rec.id, lngLat: [c.lng, c.lat], properties: feature.properties });
      }
    }
    return out;
  }
  nearestPoint(point: LngLat | string, features: unknown, opts: NearestPointOptions = {}): NearestPointResult | null {
    const p: LngLat = typeof point === 'string'
      ? (collectPositions(parseWkt(point))[0] ?? [0, 0])
      : point;
    const arr = Array.isArray(features)
      ? features
      : (features as { features?: unknown[] })?.features ?? [];
    const items = arr
      .filter((x): x is { feature: { type: string; geometry?: unknown; properties?: unknown }; layerId?: string } =>
        Boolean(x) && typeof x === 'object' && (x as { feature?: unknown }).feature !== undefined)
      .map((x) => ({ feature: x.feature as never, layerId: x.layerId }));
    return findNearestFeature(p, items, opts);
  }

  // ---------- 地形/高程分析 ----------
  setElevationProvider(sampler: ElevationSampler | null): void { this.elevation = sampler; }

  async lineOfSight(from: LngLat, to: LngLat, opts: LineOfSightOptions = {}): Promise<LineOfSightResult> {
    const result = await lineOfSight3D(this.viewer, from, to, opts, this.elevation);
    if (opts.addToMap) {
      const id = String(opts.id ?? `cesium-los-${Date.now()}`);
      const color = Cesium.Color.fromCssColorString(result.visible ? '#22c55e' : '#ef4444');
      const sight = Cesium.Cartesian3.fromDegreesArrayHeights(
        result.samples.flatMap((s) => [s.lng, s.lat, s.los + 2]),
      );
      const ground = Cesium.Cartesian3.fromDegreesArrayHeights(
        result.samples.flatMap((s) => [s.lng, s.lat, s.terrain + 2]),
      );
      this.viewer.entities.add({
        id: `${id}-sight`, name: '通视视线',
        polyline: { positions: sight, width: 5, material: new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.2, color }) },
      });
      this.viewer.entities.add({
        id: `${id}-ground`, name: '地形起伏线',
        polyline: { positions: ground, width: 3, material: Cesium.Color.fromCssColorString('#fbbf24') },
      });
      for (const [p, label, c] of [
        [from, '观测点', '#38bdf8'],
        [to, '目标点', '#a855f7'],
        ...(result.blockedAt ? [[[result.blockedAt.lng, result.blockedAt.lat], '遮挡点', '#ef4444']] : []),
      ] as Array<[LngLat, string, string]>) {
        this.viewer.entities.add({
          id: `${id}-${label}`, name: label,
          position: toCartesian3(p, 4),
          point: { pixelSize: 12, color: Cesium.Color.fromCssColorString(c), outlineColor: Cesium.Color.WHITE, outlineWidth: 2 },
          label: { text: label, font: '12px sans-serif', fillColor: Cesium.Color.WHITE, showBackground: true, pixelOffset: new Cesium.Cartesian2(0, -16) },
        });
      }
      return { ...result, layerId: id };
    }
    return result;
  }
  async profile(wkt: GeoJsonInput, opts: ProfileOptions = {}): Promise<ProfileResult> {
    const sampler = opts.elevation ?? this.elevation ?? createSceneElevationSampler(this.viewer);
    const result = await computeProfile(normalizeGeometryInput(wkt), sampler, opts);
    if (opts.addToMap) {
      const id = String(opts.id ?? `cesium-profile-${Date.now()}`);
      this.viewer.entities.add({
        id: `${id}-line`, name: '地形剖面线',
        polyline: {
          positions: Cesium.Cartesian3.fromDegreesArrayHeights(
            result.points.flatMap((p) => [p.lng, p.lat, p.elevation + 3]),
          ),
          width: 6,
          material: new Cesium.PolylineGlowMaterialProperty({
            glowPower: 0.25, color: Cesium.Color.fromCssColorString('#22d3ee'),
          }),
        },
      });
      const first = result.points[0];
      const last = result.points[result.points.length - 1];
      if (first) {
        this.viewer.entities.add({
          id: `${id}-start`, name: '剖面起点', position: toCartesian3([first.lng, first.lat], first.elevation + 3),
          point: { pixelSize: 10, color: Cesium.Color.fromCssColorString('#22c55e'), outlineColor: Cesium.Color.WHITE, outlineWidth: 2 },
          label: { text: `起点 ${first.elevation.toFixed(0)}m`, font: '12px sans-serif', showBackground: true, fillColor: Cesium.Color.WHITE, pixelOffset: new Cesium.Cartesian2(0, -16) },
        });
      }
      if (last) {
        this.viewer.entities.add({
          id: `${id}-end`, name: '剖面终点', position: toCartesian3([last.lng, last.lat], last.elevation + 3),
          point: { pixelSize: 10, color: Cesium.Color.fromCssColorString('#f97316'), outlineColor: Cesium.Color.WHITE, outlineWidth: 2 },
          label: { text: `终点 ${last.elevation.toFixed(0)}m`, font: '12px sans-serif', showBackground: true, fillColor: Cesium.Color.WHITE, pixelOffset: new Cesium.Cartesian2(0, -16) },
        });
      }
      return { ...result, layerId: id };
    }
    return result;
  }
  async floodSimulate(wkt: GeoJsonInput, height: number, opts: FloodOptions = {}): Promise<FloodResult> {
    const sampler = opts.elevation ?? this.elevation ?? createSceneElevationSampler(this.viewer);
    const result = await computeFloodSimulate(normalizeGeometryInput(wkt), height, sampler, opts);
    if (opts.addToMap) this.addGeoJSON(result.features, { id: opts.id ?? 'cesium-flood', name: opts.name ?? '淹没模拟' });
    return result;
  }
  async slopeAspect(wkt: GeoJsonInput, opts: SlopeAspectOptions = {}): Promise<SlopeAspectResult> {
    const sampler = opts.elevation ?? this.elevation ?? createSceneElevationSampler(this.viewer);
    const result = await computeSlopeAspect(normalizeGeometryInput(wkt), sampler, opts);
    if (opts.addToMap) this.addGeoJSON(result.features, { id: opts.id ?? 'cesium-slope', name: opts.name ?? '坡度坡向' });
    return result;
  }
  async skyline(lng: number, lat: number, opts: SkylineOptions = {}): Promise<SkylineResult> {
    const sampler = opts.elevation ?? this.elevation ?? createSceneElevationSampler(this.viewer);
    const result = await computeSkyline([lng, lat], sampler, opts);
    if (opts.addToMap) this.addGeoJSON(result.features, { id: opts.id ?? 'cesium-skyline', name: opts.name ?? '天际线' });
    return result;
  }

  // ---------- 三维特色能力 ----------
  /** 渲染 DEM 高程分带地形面，便于在椭球地球上直观看到地形起伏 */
  addTerrainMesh(
    sampler: ElevationSampler,
    bounds: Bounds,
    opts: { id?: string; cols?: number; rows?: number; opacity?: number; minHeight?: number; maxHeight?: number } = {},
  ): { id: string; remove(): void } {
    const id = String(opts.id ?? `terrain-mesh-${Date.now()}`);
    this.analysisMeshes.get(id)?.remove();
    const handle = createTerrainMesh(this.viewer, sampler, bounds, opts);
    this.analysisMeshes.set(id, handle);
    return { id, remove: () => this.removeAnalysisMesh(id) };
  }

  removeAnalysisMesh(id: string): boolean {
    const handle = this.analysisMeshes.get(id);
    if (!handle) return false;
    handle.remove();
    this.analysisMeshes.delete(id);
    return true;
  }

  viewshed(origin: LngLat, opts: ViewshedOptions = {}): ViewshedResult {
    const result = computeViewshed3D(this.viewer, origin, opts, this.elevation);
    if (opts.addToMap !== false) {
      const id = String(opts.id ?? `cesium-viewshed-${Date.now()}`);
      const color = opts.color ?? '#2ed573';
      this.analysisMeshes.get(id)?.remove();
      this.analysisMeshes.set(id, createViewshedMesh(this.viewer, result.cells, result.cellSize, color));
      const oldHull = this.viewer.entities.getById(`${id}-hull`);
      if (oldHull) this.viewer.entities.remove(oldHull);
      if (result.visibleHull.length >= 3) {
        const ring = [...result.visibleHull, result.visibleHull[0]].map((p) => [p[0], p[1]]);
        this.viewer.entities.add({
          id: `${id}-hull`,
          name: '可视域边界',
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(ring.flat()),
            width: 2,
            material: Cesium.Color.fromCssColorString(color).withAlpha(0.9),
          },
        });
      }
      return { ...result, layerId: id };
    }
    return result;
  }

  cutFillVolume(bounds: Bounds, opts: CutFillVolumeOptions): CutFillVolumeResult {
    const result = computeCutFillVolume3D(this.viewer, bounds, opts, this.elevation);
    if (opts.addToMap) {
      const id = String(opts.id ?? `cesium-cutfill-${Date.now()}`);
      const sampler = opts.elevation ?? this.elevation ?? createSceneElevationSampler(this.viewer);
      const designOpt = opts.designHeight;
      const design = typeof designOpt === 'number'
        ? designOpt
        : (r: number) => designOpt.start + (designOpt.end - designOpt.start) * r;
      this.analysisMeshes.get(id)?.remove();
      this.analysisMeshes.set(id, createCutFillMesh(this.viewer, bounds, design, sampler, {
        opacity: 0.65,
      }));
      return { ...result, layerId: id };
    }
    return result;
  }

  setClippingPlanes(opts: CesiumClippingPlanesOptions): number {
    this.clearFlood?.(opts.layerId);
    return applyClippingPlanes(this.layers.getAll(), opts);
  }

  clearClippingPlanes(layerId?: string): number {
    this.clearFlood?.(layerId);
    return clearClippingPlanes(this.layers.getAll(), layerId);
  }

  setTilesetStyle(layerId: string, style: Record<string, unknown>): boolean {
    return this.layers.setTilesetStyle(layerId, style);
  }

  /** 影像图层混合模式（GLSL 后处理着色器，mode='normal' 清除） */
  layerBlend(id: string, mode: import('../../types').LayerBlendMode): void {
    this.blend.layerBlend(id, mode);
  }

  /** 单坐标重投影到 EPSG:4326（或指定目标坐标系），保留高程等附加维度 */
  reprojectCoord(coord: number[], sourceCrs: string, targetCrs = 'EPSG:4326'): number[] {
    return reprojectCoord(coord, sourceCrs, targetCrs);
  }

  /** GeoJSON 数据重投影到 EPSG:4326；未传 sourceCrs 时从 crs 成员自动识别 */
  reprojectData(data: import('../../types').GeoJsonInput, sourceCrs?: string): import('../../types').GeoJsonFeatureCollection {
    return toWgs84FeatureCollection(data, sourceCrs);
  }

  /** 能力矩阵查询 */
  getCapabilities(): CesiumCapabilityMatrix { return CESIUM_CAPABILITY_MATRIX; }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stopSwipe();
    this.resizeObserver?.disconnect();
    if (this.moveEndTimer) clearTimeout(this.moveEndTimer);
    this.timeline?.remove();
    this.destroyExtras();
    for (const handle of this.analysisMeshes.values()) handle.remove();
    this.analysisMeshes.clear();
    this.effects.destroy();
    this.mvtPick.destroy();
    this.blend.dispose();
    this.disposeOverlayExtensions();
    this.overlayBridge.dispose();
    this.interaction.destroy();
    this.bus.clear();
    if (!this.viewer.isDestroyed()) this.viewer.destroy();
    this.creditEl.remove();
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function sphericalArea(ring: LngLat[]): number {
  if (ring.length < 3) return 0;
  const rad = Math.PI / 180;
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    sum += (q[0] - p[0]) * rad * (Math.sin(p[1] * rad) + Math.sin(q[1] * rad)) / 2;
  }
  return Math.abs(sum) * 6378137 * 6378137;
}

function geodesicMeters(a: LngLat, b: LngLat): number {
  return new Cesium.EllipsoidGeodesic(
    Cesium.Cartographic.fromDegrees(a[0], a[1]),
    Cesium.Cartographic.fromDegrees(b[0], b[1]),
  ).surfaceDistance;
}

/** 创建带能力降级的引擎实例（供 createCesiumMapPage 使用） */
export function createCesiumEngine(
  mapHost: HTMLElement,
  opts: CesiumEngineOptionsInternal = {},
): CesiumEngine {
  const engine = new CesiumEngine(mapHost, opts);
  return new Proxy(engine, {
    get(target, prop, receiver) {
      if (prop in target) return Reflect.get(target, prop, receiver);
      if (typeof prop === 'string') {
        return (...args: unknown[]) => {
          void args;
          return unsupported(prop);
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}
