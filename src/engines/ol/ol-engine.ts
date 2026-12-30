/**
 * OpenLayers 引擎适配层（engines/ol，样例实现）
 * 实现 ShellCapabilityContract 及数据加载、图层管理、空间分析、编排与导出等核心能力
 * 依赖 shared/* 与 types/*，不依赖 shell/*
 */

import OlMap from 'ol/Map';
import OlView from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import HeatmapLayer from 'ol/layer/Heatmap';
import LayerGroup from 'ol/layer/Group';
import ClusterSource from 'ol/source/Cluster';
import Collection from 'ol/Collection';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import DataTile from 'ol/source/DataTile';
import TileWMS from 'ol/source/TileWMS';
import WMTS, { optionsFromCapabilities } from 'ol/source/WMTS';
import GeoJSONFormat from 'ol/format/GeoJSON';
import KMLFormat from 'ol/format/KML';
import WKTFormat from 'ol/format/WKT';
import WFSFormat from 'ol/format/WFS';
import GML2Format from 'ol/format/GML2';
import GML3Format from 'ol/format/GML3';
import GML32Format from 'ol/format/GML32';
import WMTSCapabilitiesFormat from 'ol/format/WMTSCapabilities';
import Draw from 'ol/interaction/Draw';
import Feature from 'ol/Feature';
import type { FeatureLike } from 'ol/Feature';
import Geometry from 'ol/geom/Geometry';
import Point from 'ol/geom/Point';
import type BaseLayer from 'ol/layer/Base';
import Graticule from 'ol/layer/Graticule';
import type Style from 'ol/style/Style';
import Stroke from 'ol/style/Stroke';
import { createEmpty, extend as extendExtent, isEmpty, type Extent } from 'ol/extent';
import type Projection from 'ol/proj/Projection';
import { defaults as defaultControls } from 'ol/control';
import OverviewMapControl from 'ol/control/OverviewMap';
import { fromLonLat, toLonLat, transformExtent } from 'ol/proj';
import { createXYZ } from 'ol/tilegrid';
import { all as allStrategy, bbox as bboxStrategy, tile as tileStrategy } from 'ol/loadingstrategy';
import { getLength, getArea } from 'ol/sphere';

import {
  SdkError,
  type AutoFitInput,
  type AutoFitOptions,
  type BasemapOption,
  type Bounds,
  type CoordListOptions,
  type CsvOptions,
  type CustomSourceDef,
  type DataLayerOptions,
  type HighlightHandle,
  type HighlightOptions,
  type LabelOptions,
  type PickedFeature,
  type PickOptions,
  type ShapefileOptions,
  type TopoJsonOptions,
  type CallbackOpts,
  type EventHandler,
  type GeoJsonFeature,
  type LngLat,
  type LayerDef,
  type FeatureClickEvent,
  type MapStateSnapshot,
  type PopupHandle,
  type PopupOptions,
  type MapEventName,
  type ServiceStatus,
  type StyleInput,
  type StyleRuleFn,
  type SpriteRegistry,
  type LayerFilterExpr,
  type LayerBlendMode,
  type LayerTimeBinding,
  type LayerGroupHandle,
  type LayerTreeNode,
  type LayerSwitchConfig,
  type LayerSwitchController,
  type LegendItem,
  type AnalysisOptions,
  type BufferOptions,
  type GeoJsonFeatureCollection,
  type GeoJsonGeometry,
  type GeoJsonInput,
  type GeometryOpOptions,
  type NearestPointOptions,
  type NearestPointResult,
  type SpatialQueryOptions,
  type HeatmapOptions,
  type ClusterOptions,
  type ChoroplethOptions,
  type GridStatOptions,
  type HexbinOptions,
  type IsolineGridData,
  type IsolineOptions,
  type ThematicPointInput,
  type SwipeController,
  type SwipeOptions,
  type ExportFramesOptions,
  type MovingFeatureHandle,
  type MovingFeatureOptions,
  type TimeSeriesServiceConfig,
  type TimeSeriesServiceHandle,
  type TimelineController,
  type TimelineOptions,
  type ViewHistoryHandle,
  type LockViewOptions,
  type AnimateAlongOptions,
  type AnimateAlongHandle,
  type ShowLocationOptions,
  type ShowLocationHandle,
  type LocateStyleSpec,
  type TrackLocationOptions,
  type FollowLocationOptions,
  type CurrentPositionOptions,
  type GeocodeOptions,
  type ReverseGeocodeOptions,
  type TrajectoryPlaybackOptions,
  type BlinkController,
  type DifferenceHighlightHandle,
  type DifferenceHighlightOptions,
  type InsetMapHandle,
  type InsetMapOptions,
  type MagnifierHandle,
  type MagnifierOptions,
  type MultiPaneConfig,
  type MultiPaneHandle,
  type ResponsiveLayoutHandle,
  type SyncMapsHandle,
  type SyncMapsOptions,
  type WfsOptions,
  type WfsTransactionOptions,
  type WfsTransactionResult,
  type WmtsCapabilitiesInfo,
  type WmtsLayerInfo,
  type WmtsOptions,
  type ElevationSampler,
  type FloodOptions,
  type FloodResult,
  type LineOfSightOptions,
  type LineOfSightResult,
  type ProfileOptions,
  type ProfileResult,
  type SkylineOptions,
  type SkylineResult,
  type SlopeAspectOptions,
  type SlopeAspectResult,
  type TerrainAnalysisOptions,
} from '../../types';
import { evalNode, styleResolver } from '../../shared/style-resolver';
import {
  analyzeBuffer,
  analyzeGeometryOp,
  buildCircleGeometry,
  collectPositions,
  featureIntersects,
  findNearestFeature,
  toFeatureCollection,
} from '../../shared/geometry-analysis';
import { setSpriteRegistry, toOlStyles } from './ol-style';
import { createSpriteRegistry } from '../../shared/sprite-registry';
import { olFeatureToGeoJson, parseGeometryInput } from './ol-analysis';
import { buildGridStatLayer, buildHexbinLayer, buildIsolineFromGrid } from './ol-thematic';
import { createTerrainApi, terrainFeatureStyle } from './ol-terrain';
import { createSyntheticElevation } from '../../shared/elevation-sampler';
import { jpegToPdf } from '../../shared/pdf-writer';
import { resolveOptionalExtension } from '../../shared/extension-registry';
import { OlEffectsController } from './ol-effects';
import { OlServicesController } from './ol-services';
import { OlInteractionController } from './ol-interaction';
import { OlDrawController } from './ol-draw';
import { OlWktUtils } from './ol-geometry-utils';
import { createOlEcharts } from './ol-echarts';
import type { ThreeGeoExtension } from '../../extensions/three-geo';
import type { DeckLayerExtension } from '../../extensions/deck-layer';
import type {
  ArcgisRestOptions,
  CswQuery,
  CswResult,
  MvtOptions,
  OgcApiOptions,
  PmtilesOptions,
  ServiceBatchItem,
  ServiceBatchOptions,
  ServiceBatchResult,
  ServiceCapabilityInfo,
  ServiceFetchOptions,
  ServiceLayerHandle,
  TerrainOptions,
  TileJsonOptions,
  TmsOptions,
  WcsOptions,
  WpsExecuteOptions,
  WpsHandle,
} from '../../types/service-ext';
import type {
  ClippingPlaneOptions,
  InstancedMeshOptions,
  ParticleEffectType,
  ParticleOptions,
  PickedThreeObject,
  PointCloudOptions,
  PointCloudStyleOptions,
  PostProcessEffect,
  PostProcessOptions,
  ShaderMaterialOptions,
  ThreeModelOptions,
  ThreeObjectHandle,
  ThreePosition,
  ThreePrimitiveOptions,
  ThreeSceneHandle,
  ThreeSceneOptions,
  TubeFlowOptions,
} from '../../types/three-ext';
import type {
  DeckDataInput,
  DeckLayerHandle,
  DeckLayerOptions,
  DeckPickInfo,
  L7LayerOptions,
} from '../../types/deck';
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
} from '../../types/effects';
import {
  addTimeSeriesService as createTimeSeriesService,
  addTrajectory as createTrajectory,
  createTimelineController,
  exportTimelineFrames as   exportFrames,
} from './ol-timeline';
import {
  differenceHighlight as createDifferenceHighlight,
  insetMap as createInsetMap,
  magnifier as createMagnifier,
  multiPaneLayout as createMultiPaneLayout,
  responsiveLayout as createResponsiveLayout,
  syncMaps as createSyncMaps,
} from './ol-composition';
import { OlLocationController } from './ol-location';
import type { GeometryMeasureOptions, WktUtils } from '../../types/geometry-utils';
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
} from '../../types/interaction';
import type { ContextMenuItem } from '../../types/interaction';
import {
  geometryToGeoJson,
  labelAnchor,
  readCoordListFeatures,
  readCsvFeatures,
  readGeoJsonFeatures,
  readGpxFeatures,
  readKmlFeatures,
  readShapefileFeatures,
  readTopoJsonFeatures,
  readWkbFeatures,
} from './ol-data';

type StyleFn = (feature: FeatureLike | undefined, resolution: number) => Style | Style[];
interface RenderClipEvent {
  context: CanvasRenderingContext2D;
  frameState?: { pixelRatio?: number };
}
type RenderableLayer = BaseLayer & {
  on(type: 'prerender' | 'postrender', listener: (e: RenderClipEvent) => void): unknown;
  un(type: 'prerender' | 'postrender', listener: (e: RenderClipEvent) => void): void;
};

const DEFAULT_STYLE: StyleRuleFn = (feature) => {
  const t = feature.geometry?.type;
  const text = {
    textColor: '#1f2937',
    textSize: 12,
    textHaloColor: '#ffffff',
    textHaloWidth: 2,
    textOffset: [0, 12] as [number, number],
  };
  if (t === 'LineString' || t === 'MultiLineString') {
    return { type: 'line', lineColor: '#2563eb', lineWidth: 2, ...text };
  }
  if (t === 'Polygon' || t === 'MultiPolygon') {
    return {
      type: 'fill',
      fillColor: 'rgba(37, 99, 235, 0.25)',
      fillOutlineColor: '#2563eb',
      ...text,
    };
  }
  return {
    type: 'circle',
    circleRadius: 6,
    circleColor: '#2563eb',
    circleStrokeColor: '#ffffff',
    circleStrokeWidth: 2,
    ...text,
  };
};

export interface OlEngineOptions {
  center?: LngLat;
  zoom?: number;
  minZoom?: number;
  maxZoom?: number;
  projection?: string;
  /** 数据/服务加载完成后自动定位的默认策略，默认 true */
  autoFit?: AutoFitInput;
}

export interface LayerHandle {
  readonly id: string;
  remove(): void;
  update(next: Record<string, unknown>): void;
  on(event: string, cb: EventHandler): void;
  off(event: string, cb: EventHandler): void;
}

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

interface WfsConfig {
  url: string;
  typeName: string;
  opts: WfsOptions;
  version: string;
  outputFormat: string;
  format: WFSFormat | null;
}

interface LayerRecord {
  layer: BaseLayer;
  /** autoGroup 模式下的实际子图层 */
  child?: BaseLayer;
  source?: VectorSource;
  style?: StyleInput | StyleRuleFn;
 /** 单要素样式覆盖 */
  featureStyles?: Map<string, StyleInput | StyleRuleFn>;
 /** 属性过滤表达式 */
  filter?: LayerFilterExpr;
 /** 时间轴图层绑定 */
  timeBinding?: LayerTimeBinding;
 /** 图层锁定 */
  locked?: boolean;
 /** 混合模式 */
  blendMode?: LayerBlendMode;
 /** 图例（含专题图自动图例） */
  legend?: LegendItem[];
  def: Record<string, unknown>;
  status: ServiceStatus;
  wfs?: WfsConfig;
  groupId?: string;
  groupHandle?: LayerGroupHandle;
}

interface SwipeState {
  layerAId: string;
  layerBId: string;
  layerA: BaseLayer;
  layerB: BaseLayer;
  position: number;
  orientation: 'vertical' | 'horizontal';
  divider: HTMLElement | null;
  original: Array<{ layer: BaseLayer; visible: boolean; zIndex: number | undefined }>;
  clipA: (e: RenderClipEvent) => void;
  clipB: (e: RenderClipEvent) => void;
  restore: (e: RenderClipEvent) => void;
  cleanup?: () => void;
  listeners: Map<string, Set<EventHandler>>;
  controller: SwipeController;
}

interface BlinkState {
  timer: number;
  controller: BlinkController;
  original: Array<{ layer: BaseLayer; visible: boolean }>;
}

function toGeoJsonFeature(f: FeatureLike): GeoJsonFeature {
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f.getProperties())) {
    if (!(v instanceof Geometry)) props[k] = v;
  }
  const geomType = f.getGeometry()?.getType();
  const gjType = geomType && geomType !== 'Circle' && geomType !== 'LinearRing'
    ? (geomType as NonNullable<GeoJsonFeature['geometry']>['type'])
    : null;
  return {
    type: 'Feature',
    geometry: gjType ? { type: gjType } : null,
    properties: props,
  };
}

export class OlEngine {
  readonly map: OlMap;
  readonly view: OlView;
  /** 命名精灵注册表：样式 `iconImage: 'sprite://名'` 从此解析 */
  readonly sprites: SpriteRegistry = createSpriteRegistry();
  /** 地形/高程分析采样器，业务可通过 setElevationProvider 注入真实 DEM */
  elevation: ElevationSampler = createSyntheticElevation();
  [capability: string]: unknown;

  private records = new Map<string, LayerRecord>();
  private basemapLayerIds: string[] = [];
  private listeners = new Map<string, Set<EventHandler>>();
  private bookmarks = new Map<string, { center: LngLat; zoom: number }>();
  private drawInteraction: Draw | null = null;
  private measureLayer: VectorLayer<VectorSource> | null = null;
  private swipe: SwipeState | null = null;
  private blink: BlinkState | null = null;
  private wmtsCapabilitiesCache = new Map<string, Promise<WmtsCapabilitiesInfo>>();
  private popupSeq = 0;
  private featureSeq = 0;
  private highlightSeq = 0;
  private analysisSeq = 0;
  private groupSeq = 0;
  private layerSwitchCtrl: LayerSwitchController | null = null;
  private highlightLayer: VectorLayer<VectorSource> | null = null;
  private overviewControl: OverviewMapControl | null = null;
  private overviewHost: HTMLElement | null = null;
  private timeline: TimelineController | null = null;
  private location = new OlLocationController(this);
  private readonly terrainApi = createTerrainApi(this);
  private effects: OlEffectsController | null = null;
  private services: OlServicesController | null = null;
  private interaction: OlInteractionController | null = null;
  private drawController: OlDrawController | null = null;
  private readonly wktUtils: WktUtils = new OlWktUtils();
  private threeExt: ThreeGeoExtension | null = null;
  private deckExt: DeckLayerExtension | null = null;
  private autoFitDefault: AutoFitInput;
  private autoFitted = new Set<string>();

  private getEffects(): OlEffectsController {
    if (!this.effects) this.effects = new OlEffectsController(this);
    return this.effects;
  }

  private getServices(): OlServicesController {
    if (!this.services) this.services = new OlServicesController(this);
    return this.services;
  }

  private getInteraction(): OlInteractionController {
    if (!this.interaction) this.interaction = new OlInteractionController(this);
    return this.interaction;
  }

  private getDrawController(): OlDrawController {
    if (!this.drawController) this.drawController = new OlDrawController(this);
    return this.drawController;
  }

  /** 供交互控制器反查图层 id */
  resolveLayerId(layer: BaseLayer): string | undefined {
    if (!layer) return undefined;
    for (const [id, rec] of this.records) {
      if (rec.layer === layer || rec.child === layer) return id;
    }
    return undefined;
  }

  /** 供交互控制器枚举矢量源 */
  getVectorSources(layerIds?: readonly string[]): Array<{ id: string; source: VectorSource }> {
    const allowed = layerIds ? new Set(layerIds.map(String)) : null;
    const out: Array<{ id: string; source: VectorSource }> = [];
    for (const [id, rec] of this.records) {
      if (rec.source && (!allowed || allowed.has(id))) out.push({ id, source: rec.source });
    }
    return out;
  }

  /** 按要素 id 在所有矢量源中查找要素 */
  findFeatureById(id: string, layerId?: string): { feature: Feature<Geometry>; layerId: string } | null {
    const sources = this.getVectorSources(layerId ? [layerId] : undefined);
    for (const { id: lid, source } of sources) {
      const feature = source.getFeatureById(id) as Feature<Geometry> | null;
      if (feature) return { feature, layerId: lid };
    }
    return null;
  }

  private async getThree(): Promise<ThreeGeoExtension> {
    if (!this.threeExt) {
      const Ctor = resolveOptionalExtension<new (host: unknown) => ThreeGeoExtension>('three-geo');
      if (!Ctor) {
        throw new SdkError(
          'CAPABILITY_UNSUPPORTED',
          'Three.js 三维扩展未安装；请先 npm i three 并 import "webgis-sdk/three" 后再调用三维扩展 API。',
          { context: { extension: 'three-geo', entry: 'webgis-sdk/three' } },
        );
      }
      this.threeExt = new Ctor(this);
    }
    return this.threeExt;
  }
  private popups = new Map<string, { el: HTMLElement; position: LngLat; opts: PopupOptions; closeOnClick?: (e: unknown) => void }>();
  private destroyed = false;

  constructor(container: HTMLElement, opts: OlEngineOptions = {}) {
    this.autoFitDefault = opts.autoFit ?? true;
    this.view = new OlView({
      center: fromLonLat(opts.center ?? [116.397, 39.908]),
      zoom: opts.zoom ?? 10,
      minZoom: opts.minZoom ?? 2,
      maxZoom: opts.maxZoom ?? 20,
    });
    this.map = new OlMap({
      target: container,
      view: this.view,
      controls: defaultControls({ zoom: false, rotate: false, attribution: false }),
    });
    setSpriteRegistry(this.sprites);
    this.sprites.onReady(() => this.map.render());

    this.map.on('singleclick', (e) => {
      const lngLat = toLonLat(e.coordinate) as LngLat;
      this.emit('click', {
        lngLat,
        coordinate: e.coordinate,
        pixel: e.pixel,
        originalEvent: e.originalEvent,
      });
      let found: { layerId?: string; properties: Record<string, unknown>; geometryType?: string } | null = null;
      this.map.forEachFeatureAtPixel(e.pixel, (feature, layer) => {
        if (found) return true;
        const olLayer = layer as BaseLayer | undefined;
        let layerId: string | undefined;
        for (const [id, rec] of this.records) {
          if (rec.layer === olLayer || rec.child === olLayer) { layerId = id; break; }
        }
        const props: Record<string, unknown> = {};
        const geomName = feature instanceof Feature ? feature.getGeometryName() : undefined;
        for (const [k, v] of Object.entries(feature.getProperties())) {
          if (k !== geomName && !(v instanceof Geometry)) props[k] = v;
        }
        found = { layerId, properties: props, geometryType: feature.getGeometry()?.getType() };
        return true;
      });
      if (found) {
        const hit = found as { layerId?: string; properties: Record<string, unknown>; geometryType?: string };
        this.emit('featureclick', { lngLat, ...hit } satisfies FeatureClickEvent);
      }
    });
    this.map.on('pointermove', (e) => {
      this.emit('hover', {
        lngLat: toLonLat(e.coordinate) as LngLat,
        coordinate: e.coordinate,
        pixel: e.pixel,
      });
    });
    this.map.on('moveend', () => {
      const center = toLonLat(this.view.getCenter() ?? [0, 0]) as LngLat;
      const zoom = this.view.getZoom() ?? 0;
      this.emit('moveend', { center, zoom });
      this.emit('zoomend', { zoom });
      this.emit('rotateend', { rotation: this.view.getRotation() });
    });
    this.map.on('postrender', () => {
      this.popups.forEach((rec) => this.repositionPopup(rec));
    });
    Object.assign(this, createOlEcharts({ map: this.map, container }));
  }

  /** 事件总线：与 types/common.ts 的 MapEventName 对齐 */
  on(event: MapEventName | string, cb: EventHandler): void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(cb);
  }

  off(event: MapEventName | string, cb: EventHandler): void {
    this.listeners.get(event)?.delete(cb);
  }

  emit(event: string, payload?: unknown): void {
    this.listeners.get(event)?.forEach((cb) => cb(payload));
  }

  private styleFunction(
    input?: StyleInput,
    extras?: {
      featureStyles?: Map<string, StyleInput | StyleRuleFn>;
      filter?: LayerFilterExpr;
      featureOverride?: StyleInput | StyleRuleFn;
      timeBinding?: LayerTimeBinding;
    },
  ): StyleFn {
    const style = input ?? DEFAULT_STYLE;
    return (feature, resolution) => {
      const zoom = this.view.getZoomForResolution(resolution) ?? 0;
      const gj = feature ? olFeatureToGeoJson(feature) : undefined;
      if (extras?.filter && gj && !this.evalLayerFilter(extras.filter, gj, zoom)) return [];
      if (extras?.timeBinding && gj && !this.evalTimeBinding(extras.timeBinding, gj)) return [];
      const fid = feature?.getId();
      const override = (fid !== undefined ? extras?.featureStyles?.get(String(fid)) : undefined)
        ?? extras?.featureOverride;
      const resolved = styleResolver.resolve(override ?? style, gj, zoom);
      return toOlStyles(resolved, { sprites: this.sprites });
    };
  }

  private evalLayerFilter(filter: LayerFilterExpr, gj: GeoJsonFeature, zoom: number): boolean {
    if (typeof filter === 'function') return Boolean(filter(gj.properties ?? {}, gj));
    return Boolean(evalNode<boolean>(filter, gj, zoom));
  }

  private evalTimeBinding(binding: LayerTimeBinding, gj: GeoJsonFeature): boolean {
    const props = gj.properties ?? {};
    const candidates = [binding.timeField, 'time', 'timestamp', 'datetime', 'date'];
    let raw: unknown;
    for (const key of candidates) {
      if (props[key] !== undefined) { raw = props[key]; break; }
    }
    if (raw === undefined) return true;
    const t = raw instanceof Date ? raw.getTime() : typeof raw === 'number' ? raw : Date.parse(String(raw));
    if (!Number.isFinite(t)) return true;
    const current = binding.getCurrentTime();
    if (binding.mode === 'frame') {
      return Math.abs(t - current) <= Math.max(1, binding.frameDuration * 0.6);
    }
    return t <= current + 0.5;
  }

 /** 供 等内部构造的图层复用样式函数 */
  styleForSpec(spec?: StyleInput | StyleRuleFn): StyleFn {
    return this.styleFunction(spec);
  }

  /** 注册引擎内部创建的 OL 图层到统一记录表，并挂载到地图（去重） */
  registerRawLayer(id: string, layer: BaseLayer): void {
    layer.set('id', id);
    if (!this.map.getLayers().getArray().includes(layer)) this.map.addLayer(layer);
    const source = (layer as { getSource?: () => unknown }).getSource?.();
    this.records.set(id, {
      layer,
      source: source as VectorSource | undefined,
      def: {
        id,
        name: layer.get('name') ?? id,
        type: 'custom',
        visible: layer.getVisible(),
        opacity: layer.getOpacity(),
      },
      status: 'loaded',
    });
  }

  getRawLayer(id: string): BaseLayer | undefined {
    return this.records.get(id)?.layer;
  }

  getTimeline(): TimelineController | null { return this.timeline; }
  setTimeline(tl: TimelineController | null): void { this.timeline = tl; }

 /** 供 时间轴绑定图层按时刻显隐 */
  setLayerTimeBinding(id: string, binding: LayerTimeBinding | null): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.timeBinding = binding ?? undefined;
    rec.def.hasTimeBinding = Boolean(binding);
    this.refreshLayerStyle(id);
    this.map.render();
  }

  private refreshLayerStyle(id: string): void {
    const rec = this.records.get(id);
    if (!rec) return;
    const actual = rec.child ?? rec.layer;
    if (actual instanceof VectorLayer) {
      actual.setStyle(this.styleFunction(rec.style, {
        featureStyles: rec.featureStyles,
        filter: rec.filter,
        timeBinding: rec.timeBinding,
      }));
    }
  }

  // ---------- 服务请求与解析辅助 ----------

  private async fetchText(
    url: string,
    opts: { headers?: Record<string, string>; withCredentials?: boolean } = {},
  ): Promise<string> {
    try {
      const resp = await fetch(url, {
        headers: opts.headers,
        credentials: opts.withCredentials ? 'include' : 'same-origin',
      });
      if (!resp.ok) {
        throw new SdkError('SERVICE_LOAD_FAILED', `服务请求失败：HTTP ${resp.status}`, {
          context: { url, status: resp.status },
        });
      }
      return await resp.text();
    } catch (err) {
      if (err instanceof SdkError) throw err;
      const corsLike = err instanceof TypeError;
      throw new SdkError(
        corsLike ? 'CORS_BLOCKED' : 'SERVICE_LOAD_FAILED',
        corsLike ? '服务请求被跨域策略拦截，请配置 CORS 或代理' : `服务请求失败：${err instanceof Error ? err.message : String(err)}`,
        { cause: err, context: { url } },
      );
    }
  }

 // ---------- WFS ----------

  private makeWfsConfig(url: string, typeName: string, opts: WfsOptions): WfsConfig {
    const version = opts.version ?? '1.1.0';
    const outputFormat = opts.outputFormat ?? 'application/json';
    const gmlFormat = version === '1.0.0' ? new GML2Format()
      : version === '2.0.0' ? new GML32Format()
      : new GML3Format();
    // GML 解析按元素 localName 匹配，需剥离 typeName 的命名空间前缀；请求 URL 仍使用完整前缀
    const localFeatureType = typeName.includes(':') ? typeName.slice(typeName.indexOf(':') + 1) : typeName;
    const format = outputFormat.includes('json') ? null : new WFSFormat({
      version,
      featureType: localFeatureType,
      featureNS: opts.featureNS,
      gmlFormat,
    });
    return { url, typeName, opts, version, outputFormat, format };
  }

  private buildWfsUrl(extent: Extent, projection: Projection, cfg: WfsConfig, useBbox: boolean): string {
    const { opts, version, typeName, outputFormat } = cfg;
    const srsName = opts.srsName ?? projection.getCode();
    const q = new URLSearchParams();
    q.set('service', 'WFS');
    q.set('version', version);
    q.set('request', 'GetFeature');
    q.set(version === '2.0.0' ? 'typeNames' : 'typeName', typeName);
    q.set('outputFormat', outputFormat);
    q.set('srsName', srsName);
    if (useBbox && extent.every(Number.isFinite)) {
      // WFS 1.1.0+ 对 EPSG:4326 使用轴序 lat,lon
      const bbox = version !== '1.0.0' && srsName === 'EPSG:4326'
        ? [extent[1], extent[0], extent[3], extent[2]]
        : extent;
      q.set('bbox', `${bbox.join(',')},${srsName}`);
    }
    if (version === '2.0.0') {
      if (opts.count !== undefined) q.set('count', String(opts.count));
    } else if (opts.maxFeatures !== undefined) {
      q.set('maxFeatures', String(opts.maxFeatures));
    }
    if (opts.startIndex !== undefined) q.set('startIndex', String(opts.startIndex));
    if (opts.propertyNames?.length) q.set('propertyName', opts.propertyNames.join(','));
    if (opts.cqlFilter) q.set('CQL_FILTER', opts.cqlFilter);
    for (const [k, v] of Object.entries(opts.params ?? {})) {
      if (v !== undefined && v !== null) q.set(k, String(v));
    }
    return `${cfg.url}${cfg.url.includes('?') ? '&' : '?'}${q.toString()}`;
  }

  private parseWfsFeatures(text: string, cfg: WfsConfig, projection: Projection): Feature<Geometry>[] {
    const readOpts = {
      // WFS 返回的 GeoJSON/GML 坐标系由 srsName 决定，默认与请求视图投影一致
      dataProjection: cfg.opts.dataProjection ?? cfg.opts.srsName ?? projection.getCode(),
      featureProjection: projection,
    };
    if (cfg.format) {
      return cfg.format.readFeatures(text, readOpts) as Feature<Geometry>[];
    }
    return new GeoJSONFormat().readFeatures(JSON.parse(text) as object, readOpts) as Feature<Geometry>[];
  }

  private createWfsSource(cfg: WfsConfig, id: string): VectorSource {
    const strategy = cfg.opts.strategy ?? 'bbox';
    const loadingStrategy = strategy === 'all'
      ? allStrategy
      : strategy === 'tile'
        ? tileStrategy(createXYZ({ maxZoom: cfg.opts.tileZoom ?? 4 }))
        : bboxStrategy;
    const useBbox = strategy !== 'all';
    const source = new VectorSource({ strategy: loadingStrategy });
    // OL 10 的 FeatureLoader 推荐返回 Promise<Feature[]>，由 source 自行 addFeatures；
    // 旧版 success 回调只派发事件，不再负责把要素写入 source。
    source.setLoader((extent, _resolution, projection) => {
      const url = this.buildWfsUrl(extent, projection, cfg, useBbox);
      const rec = this.records.get(id);
      if (rec) rec.status = 'loading';
      this.emit('loadstart', { id, type: 'wfs', url });
      return this.fetchText(url, cfg.opts).then((text) => {
        const features = this.parseWfsFeatures(text, cfg, projection);
        if (rec) rec.status = 'loaded';
        if (!this.autoFitted.has(id) && features.length > 0) {
          const fit = this.resolveAutoFit(cfg.opts.autoFit, true);
          if (fit) {
            const extent = createEmpty();
            for (const f of features) {
              const g = f.getGeometry();
              if (g) extendExtent(extent, g.getExtent());
            }
            if (this.fitExtent(extent, fit)) this.autoFitted.add(id);
          }
        }
        cfg.opts.onSuccess?.(features.map((f) => toGeoJsonFeature(f)));
        cfg.opts.onComplete?.();
        this.emit('loadend', { id, type: 'wfs', count: features.length });
        return features;
      }).catch((err) => {
        const sdkErr = err instanceof SdkError
          ? err
          : new SdkError('SERVICE_LOAD_FAILED', `WFS 加载失败：${String(err)}`, { cause: err, context: { id, url } });
        // 清除失败范围，允许下次视野变化时重试
        source.removeLoadedExtent(extent);
        if (rec) rec.status = 'error';
        cfg.opts.onError?.(sdkErr);
        cfg.opts.onComplete?.();
        this.emit('serviceerror', { id, type: 'wfs', error: sdkErr });
        throw sdkErr;
      });
    });
    return source;
  }

  addWfs(url: string, typeName: string, opts: WfsOptions = {}): LayerHandle {
    const id = opts.id ?? `wfs-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
    if (this.records.has(id)) throw new SdkError('INVALID_CONFIG', `图层 id 已存在：${id}`);
    const cfg = this.makeWfsConfig(url, typeName, opts);
    const source = this.createWfsSource(cfg, id);
    const layer = new VectorLayer({
      source,
      visible: opts.visible !== false,
      opacity: opts.opacity ?? 1,
      style: this.styleFunction(opts.style),
    });
    if (typeof opts.zIndex === 'number') layer.setZIndex(opts.zIndex);
    this.map.addLayer(layer);
    this.records.set(id, {
      layer,
      source,
      style: opts.style,
      wfs: cfg,
      status: 'idle',
      def: { id, type: 'wfs', url, params: { typeName, ...opts }, name: opts.name ?? typeName, visible: layer.getVisible(), opacity: layer.getOpacity() },
    });
    this.emit('loadstart', { id, type: 'wfs' });
    return this.handleFor(id);
  }

  /** WFS-T 事务写入（insert / update / delete） */
  async wfsTransaction(layerId: string, changes: WfsTransactionOptions): Promise<WfsTransactionResult> {
    const rec = this.records.get(layerId);
    if (!rec?.wfs) throw new SdkError('INVALID_CONFIG', `图层不是 WFS 图层：${layerId}`);
    const cfg = rec.wfs;
    const prefix = cfg.opts.featurePrefix ?? (cfg.typeName.includes(':') ? cfg.typeName.split(':')[0] : undefined);
    const featureNS = cfg.opts.featureNS;
    if (!featureNS || !prefix) {
      throw new SdkError('INVALID_CONFIG', 'WFS-T 需要配置 featureNS 与 featurePrefix');
    }
    const format = cfg.format ?? new WFSFormat({ version: cfg.version, featureType: cfg.typeName, featureNS });
    const toOl = (features: GeoJsonFeature[] = []): Feature<Geometry>[] => new GeoJSONFormat().readFeatures(
      { type: 'FeatureCollection', features } as unknown as object,
      {
        dataProjection: cfg.opts.dataProjection ?? 'EPSG:4326',
        featureProjection: this.view.getProjection(),
      },
    ) as Feature<Geometry>[];
    const inserts = toOl(changes.insert);
    const updates = toOl(changes.update);
    const deletes = toOl(changes.delete);
    const localType = cfg.typeName.includes(':') ? cfg.typeName.split(':')[1] : cfg.typeName;
    const node = format.writeTransaction(inserts, updates, deletes, {
      featureNS,
      featurePrefix: prefix,
      featureType: localType,
      srsName: cfg.opts.srsName ?? this.view.getProjection().getCode(),
      version: cfg.version,
      nativeElements: [],
    });
    const body = new XMLSerializer().serializeToString(node);
    let text: string;
    try {
      const resp = await fetch(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/xml', ...changes.headers },
        body,
        credentials: changes.withCredentials ? 'include' : 'same-origin',
      });
      if (!resp.ok) throw new SdkError('SERVICE_LOAD_FAILED', `WFS-T 事务失败：HTTP ${resp.status}`);
      text = await resp.text();
    } catch (err) {
      throw err instanceof SdkError
        ? err
        : new SdkError('SERVICE_LOAD_FAILED', `WFS-T 事务失败：${String(err)}`, { cause: err });
    }
    const responseDoc = new DOMParser().parseFromString(text, 'application/xml');
    const parsed = format.readTransactionResponse(responseDoc.documentElement);
    const source = rec.source;
    if (source) {
      const delIds = new Set(deletes.map((f) => f.getId()).filter(Boolean));
      const updMap = new Map<string | number, Feature<Geometry>>();
      for (const f of updates) {
        const fid = f.getId();
        if (fid !== undefined && fid !== null) updMap.set(fid, f);
      }
      source.getFeatures().forEach((f) => {
        const fid = f.getId();
        if (fid !== undefined && fid !== null && delIds.has(fid)) source.removeFeature(f);
        else if (fid !== undefined && fid !== null && updMap.has(fid)) {
          const next = updMap.get(fid)!;
          f.setGeometry(next.getGeometry());
          f.setProperties(next.getProperties());
        }
      });
      const insertIds = parsed?.insertIds ?? [];
      inserts.forEach((f, i) => {
        if (insertIds[i]) f.setId(insertIds[i]);
        source.addFeature(f);
      });
      source.changed();
    }
    return {
      totalInserted: parsed?.insertIds?.length ?? inserts.length,
      totalUpdated: parsed?.transactionSummary?.totalUpdated ?? updates.length,
      totalDeleted: parsed?.transactionSummary?.totalDeleted ?? deletes.length,
      insertIds: parsed?.insertIds ?? [],
    };
  }

 // ---------- WMTS + Capabilities ----------

  private capabilitiesUrlFor(
    url: string,
    opts: {
      capabilitiesUrl?: string;
      version?: string;
      headers?: Record<string, string>;
      withCredentials?: boolean;
      force?: boolean;
    } = {},
  ): string {
    if (opts.capabilitiesUrl) return opts.capabilitiesUrl;
    if (/[?&]request=getcapabilities/i.test(url)) return url;
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}SERVICE=WMTS&REQUEST=GetCapabilities&VERSION=${opts.version ?? '1.0.0'}`;
  }

  async getWmtsCapabilities(
    url: string,
    opts: { headers?: Record<string, string>; withCredentials?: boolean; force?: boolean } = {},
  ): Promise<WmtsCapabilitiesInfo> {
    const capUrl = this.capabilitiesUrlFor(url, opts);
    if (!opts.force) {
      const cached = this.wmtsCapabilitiesCache.get(capUrl);
      if (cached) return cached;
    }
    const promise = this.fetchText(capUrl, opts).then((xml) => {
      const raw = new WMTSCapabilitiesFormat().read(xml) as Record<string, any> | undefined;
      if (!raw) throw new SdkError('SERVICE_LOAD_FAILED', 'WMTS Capabilities 解析失败', { context: { url: capUrl } });
      return this.parseWmtsCapabilities(capUrl, raw);
    }).catch((err) => {
      this.wmtsCapabilitiesCache.delete(capUrl);
      throw err;
    });
    this.wmtsCapabilitiesCache.set(capUrl, promise);
    return promise;
  }

  private parseWmtsCapabilities(url: string, raw: Record<string, any>): WmtsCapabilitiesInfo {
    const contents = raw.Contents ?? {};
    const layers: WmtsLayerInfo[] = asArray<any>(contents.Layer).map((l) => {
      const styles = asArray<any>(l.Style).map((s) => ({
        identifier: String(s.Identifier ?? 'default'),
        title: typeof s.Title === 'string' ? s.Title : undefined,
        isDefault: s.isDefault === true || s.isDefault === 'true',
      }));
      const matrixSets = asArray<any>(l.TileMatrixSetLink)
        .map((m) => String(m.TileMatrixSet ?? ''))
        .filter(Boolean);
      const resourceUrls = asArray<any>(l.ResourceURL);
      const rest = resourceUrls.find((r) => String(r.resourceType ?? '').toLowerCase() === 'tile' && r.template);
      const dimensions: Record<string, { default?: string; values: string[] }> = {};
      for (const d of asArray<any>(l.Dimension)) {
        const identifier = String(d.Identifier ?? '');
        if (identifier) {
          dimensions[identifier] = {
            default: d.Default !== undefined ? String(d.Default) : undefined,
            values: asArray<any>(d.Value).map(String),
          };
        }
      }
      const bbox = l.WGS84BoundingBox;
      const wgs84BoundingBox: Bounds | undefined = Array.isArray(bbox) && bbox.length === 4
        ? [Number(bbox[0]), Number(bbox[1]), Number(bbox[2]), Number(bbox[3])]
        : undefined;
      return {
        identifier: String(l.Identifier ?? ''),
        title: typeof l.Title === 'string' ? l.Title : undefined,
        abstract: typeof l.Abstract === 'string' ? l.Abstract : undefined,
        matrixSets,
        defaultMatrixSet: matrixSets[0],
        styles,
        formats: asArray<any>(l.Format).map(String),
        dimensions: Object.keys(dimensions).length ? dimensions : undefined,
        requestEncoding: (rest ? 'REST' : 'KVP') as 'REST' | 'KVP',
        tileUrlTemplates: rest ? [String(rest.template)] : undefined,
        wgs84BoundingBox,
      };
    }).filter((l) => l.identifier);
    return {
      url,
      version: raw.version ? String(raw.version) : undefined,
      serviceTitle: raw.ServiceIdentification?.Title ? String(raw.ServiceIdentification.Title) : undefined,
      layers,
      raw,
    };
  }

  private buildWmtsSource(capabilitiesRaw: Record<string, any>, layer: string, opts: WmtsOptions): WMTS {
    const config: Record<string, unknown> = { layer };
    if (opts.matrixSet) config.matrixSet = opts.matrixSet;
    if (opts.projection) config.projection = opts.projection;
    if (opts.wmtsStyle) config.style = opts.wmtsStyle;
    if (opts.format) config.format = opts.format;
    if (opts.requestEncoding) config.requestEncoding = opts.requestEncoding;
    const sourceOpts = optionsFromCapabilities(capabilitiesRaw, config);
    if (!sourceOpts) {
      throw new SdkError('INVALID_CONFIG', `WMTS Capabilities 中未找到图层或矩阵集：${layer}`, {
        context: { layer, matrixSet: opts.matrixSet, projection: opts.projection },
      });
    }
    // EOX 等服务的 Capabilities 以 https 发布，但 ResourceURL 模板仍写 http，
    // 浏览器逐瓦片 307 跳转会导致加载极慢甚至空白；同域升级为 https 直连
    if (sourceOpts.urls && /^https:\/\//i.test(String(opts.capabilities?.url ?? ''))) {
      sourceOpts.urls = sourceOpts.urls.map((u) => /^http:\/\//i.test(u) ? u.replace(/^http:\/\//i, 'https://') : u);
    }
    const dimensions: Record<string, string> = {
      ...(sourceOpts.dimensions ?? {}),
      ...(opts.dimensions ?? {}),
    };
    for (const [k, v] of Object.entries(opts.params ?? {})) {
      if (v !== undefined && v !== null) dimensions[k] = String(v);
    }
    return new WMTS({
      ...sourceOpts,
      dimensions,
      crossOrigin: opts.crossOrigin ?? 'anonymous',
    });
  }

  /** 无 capabilities 时的 KVP / RESTful 直连兜底源 */
  private buildFallbackWmtsSource(url: string, layer: string, opts: WmtsOptions): XYZ {
    const matrixSet = opts.matrixSet ?? 'EPSG:3857';
    const style = opts.wmtsStyle ?? 'default';
    const format = opts.format ?? 'image/png';
    const isRest = opts.requestEncoding === 'REST' || /\{TileMatrix\}|\{TileCol\}|\{TileRow\}/.test(url);
    let template: string;
    if (isRest) {
      template = url
        .replace(/\{TileMatrixSet\}/g, matrixSet)
        .replace(/\{Style\}/g, style)
        .replace(/\{TileMatrix\}/g, '{z}')
        .replace(/\{TileCol\}/g, '{x}')
        .replace(/\{TileRow\}/g, '{y}');
    } else {
      const parts = [
        'SERVICE=WMTS',
        'REQUEST=GetTile',
        `VERSION=${opts.version ?? '1.0.0'}`,
        `LAYER=${encodeURIComponent(layer)}`,
        `STYLE=${encodeURIComponent(style)}`,
        `TILEMATRIXSET=${encodeURIComponent(matrixSet)}`,
        `FORMAT=${encodeURIComponent(format)}`,
        'TILEMATRIX={z}',
        'TILECOL={x}',
        'TILEROW={y}',
      ];
      for (const [k, v] of Object.entries(opts.dimensions ?? {})) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
      template = `${url}${url.includes('?') ? '&' : '?'}${parts.join('&')}`;
    }
    return new XYZ({ url: template, crossOrigin: opts.crossOrigin ?? 'anonymous' });
  }

  private attachToGroup(layer: BaseLayer, name: string, autoGroup: boolean | string): string | undefined {
    if (!autoGroup) return undefined;
    const groupId = typeof autoGroup === 'string' ? autoGroup : `wmts-group:${name || 'WMTS'}`;
    let groupRec = this.records.get(groupId);
    if (!groupRec || !(groupRec.layer instanceof LayerGroup)) {
      const group = new LayerGroup({ layers: new Collection<BaseLayer>(), visible: true });
      group.setZIndex(90);
      this.map.addLayer(group);
      const displayName = groupId.startsWith('wmts-group:') ? groupId.slice('wmts-group:'.length) : groupId;
      groupRec = {
        layer: group,
        status: 'loaded',
        def: { id: groupId, name: displayName, type: 'group', metadata: { isGroup: true } },
      };
      this.records.set(groupId, groupRec);
    }
    (groupRec.layer as LayerGroup).getLayers().push(layer);
    return groupId;
  }

  addWmts(url: string, layer: string, opts: WmtsOptions = {}): LayerHandle {
    const id = opts.id ?? `wmts-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
    if (this.records.has(id)) throw new SdkError('INVALID_CONFIG', `图层 id 已存在：${id}`);
    const displayName = opts.name ?? layer;
    const capabilityObject = opts.capabilities
      ? ('raw' in opts.capabilities && opts.capabilities.raw ? opts.capabilities.raw : opts.capabilities)
      : undefined;
    let source: WMTS | XYZ;
    try {
      source = capabilityObject
        ? this.buildWmtsSource(capabilityObject, layer, opts)
        : this.buildFallbackWmtsSource(url, layer, opts);
    } catch (err) {
      throw err instanceof SdkError
        ? err
        : new SdkError('INVALID_CONFIG', `WMTS 图层构建失败：${String(err)}`, { cause: err, context: { id, layer } });
    }
    const tileLayer = new TileLayer({
      source,
      visible: opts.visible !== false,
      opacity: opts.opacity ?? 1,
    });
    if (typeof opts.zIndex === 'number') tileLayer.setZIndex(opts.zIndex);
    const groupId = this.attachToGroup(tileLayer, displayName, opts.autoGroup ?? false);
    if (!groupId) this.map.addLayer(tileLayer);
    const rec: LayerRecord = {
      layer: tileLayer,
      child: groupId ? tileLayer : undefined,
      status: capabilityObject ? 'loaded' : 'idle',
      groupId,
      def: {
        id, type: 'wmts', url, name: displayName,
        params: { layer, matrixSet: opts.matrixSet, style: opts.wmtsStyle, ...opts.params },
        visible: tileLayer.getVisible(), opacity: tileLayer.getOpacity(),
        bounds: opts.bounds, autoFit: opts.autoFit,
      },
    };
    this.records.set(id, rec);
    if (opts.autoFit !== undefined || opts.bounds) this.autoFitRecord(id, opts.autoFit, false);

    // 无 capabilities 且未关闭时，异步拉取 capabilities 并升级数据源（KVP/RESTful/矩阵集/维度）
    if (!capabilityObject && opts.useCapabilities !== false) {
      rec.status = 'loading';
      this.getWmtsCapabilities(url, opts).then((cap) => {
        if (!this.records.has(id)) return;
        tileLayer.setSource(this.buildWmtsSource(cap.raw, layer, opts));
        rec.status = 'loaded';
        if (opts.autoFit && !this.autoFitted.has(id)) {
          const capBounds = cap.layers.find((l) => l.identifier === layer)?.wgs84BoundingBox;
          if (capBounds && this.fitBounds(capBounds, 40, this.resolveAutoFit(opts.autoFit, false) ?? undefined)) {
            this.autoFitted.add(id);
          }
        }
        opts.onSuccess?.(cap);
        opts.onComplete?.();
        this.emit('loadend', { id, type: 'wmts', layer });
      }).catch((err) => {
        if (!this.records.has(id)) return;
        const sdkErr = err instanceof SdkError
          ? err
          : new SdkError('SERVICE_LOAD_FAILED', `WMTS Capabilities 加载失败：${String(err)}`, { cause: err, context: { id, url } });
        rec.status = 'error';
        opts.onError?.(sdkErr);
        opts.onComplete?.();
        this.emit('serviceerror', { id, type: 'wmts', error: sdkErr });
      });
    } else if (capabilityObject) {
      if (opts.autoFit && !this.autoFitted.has(id)) {
        const capInfo = opts.capabilities as WmtsCapabilitiesInfo | undefined;
        const capBounds = capInfo?.layers?.find((l) => l.identifier === layer)?.wgs84BoundingBox;
        if (capBounds && this.fitBounds(capBounds, 40, this.resolveAutoFit(opts.autoFit, false) ?? undefined)) {
          this.autoFitted.add(id);
        }
      }
      opts.onSuccess?.(opts.capabilities);
      opts.onComplete?.();
    }
    return this.handleFor(id);
  }

  /** 显式基于 capabilities 构建 WMTS 图层（同步返回句柄） */
  addWmtsFromCapabilities(url: string, layer: string, opts: WmtsOptions = {}): LayerHandle {
    return this.addWmts(url, layer, { ...opts, useCapabilities: false });
  }

  // ---------- 服务与图层管理 ----------

  private handleFor(id: string): LayerHandle {
    return {
      id,
      remove: () => this.removeLayer(id),
      update: (next) => {
        const rec = this.records.get(id);
        if (!rec) return;
        rec.def = { ...rec.def, ...next };
        if (typeof next.opacity === 'number') rec.layer.setOpacity(next.opacity);
        if (typeof next.visible === 'boolean') rec.layer.setVisible(next.visible);
        if ('style' in next) {
          rec.style = next.style as StyleInput | StyleRuleFn;
          this.refreshLayerStyle(id);
        }
      },
      on: (event, cb) => this.on(event, cb),
      off: (event, cb) => this.off(event, cb),
    };
  }

  /** 跨引擎统一底图切换：自动替换旧底图与注记层，支持离线经纬网降级 */
  switchBasemap(option: BasemapOption): void {
    for (const id of this.basemapLayerIds) this.removeLayer(id);
    this.basemapLayerIds = [];
    const def = option.def;
    if (def.metadata?.offlineGrid === true) {
      const id = 'offline-grid';
      const grid = new TileLayer({
        source: new DataTile({
          tileGrid: createXYZ({ maxZoom: 22 }),
          loader: () => {
            const canvas = document.createElement('canvas');
            canvas.width = 256;
            canvas.height = 256;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.fillStyle = '#0b1b2f';
              ctx.fillRect(0, 0, 256, 256);
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
              ctx.lineWidth = 1;
              ctx.strokeRect(0.5, 0.5, 255, 255);
              ctx.beginPath();
              ctx.moveTo(128, 0); ctx.lineTo(128, 256);
              ctx.moveTo(0, 128); ctx.lineTo(256, 128);
              ctx.stroke();
            }
            return canvas;
          },
        }),
      });
      grid.setZIndex(-100);
      this.map.addLayer(grid);
      this.records.set(id, { layer: grid, status: 'loaded', def: { ...def, id } });
      this.basemapLayerIds.push(id);
    } else {
      const base = this.addLayer({ ...def, basemap: true, autoFit: false, zIndex: def.zIndex ?? -100 });
      this.basemapLayerIds.push(base.id);
      for (const ov of option.overlays ?? []) {
        const handle = this.addLayer({ ...ov, basemap: true, autoFit: false, zIndex: ov.zIndex ?? -90 });
        this.basemapLayerIds.push(handle.id);
      }
    }
    this.emit('basemap:change', { id: option.id, name: option.name });
    this.emit('layer:change', { action: 'basemap' });
  }

  addLayer(def: LayerDef, _opts?: Record<string, unknown>): LayerHandle {
    const raw = def as unknown as Record<string, unknown>;
    const type = String(def.type ?? 'xyz');
    const params = (def.params ?? {}) as Record<string, unknown>;
    const baseOpts: Record<string, unknown> = {};
    for (const [k, v] of Object.entries({
      id: def.id, name: def.name, visible: def.visible,
      opacity: def.opacity, zIndex: def.zIndex, style: def.style,
      autoFit: def.autoFit, bounds: def.bounds, basemap: def.basemap, legend: def.legend,
    })) {
      if (v !== undefined) baseOpts[k] = v;
    }
    if (type === 'wmts') {
      return this.addWmts(String(def.url ?? ''), String(params.layer ?? params.layerId ?? def.name ?? ''), {
        ...(params as WmtsOptions),
        wmtsStyle: (params.wmtsStyle ?? params.style) as string | undefined,
        ...baseOpts,
      });
    }
    if (type === 'wfs') {
      return this.addWfs(String(def.url ?? ''), String(params.typeName ?? params.typename ?? def.name ?? ''), {
        ...(params as WfsOptions),
        ...baseOpts,
      });
    }

    const id = String(def.id ?? `layer-${Date.now()}-${Math.floor(Math.random() * 1e4)}`);
    const opacity = typeof def.opacity === 'number' ? def.opacity : 1;
    const visible = def.visible !== false;
    const style = def.style;
    let layer: BaseLayer;
    let source: VectorSource | undefined;

    const dataOpts = baseOpts as DataLayerOptions;
    if (type === 'geojson' && def.data !== undefined) {
      return this.registerFeaturesLayer(readGeoJsonFeatures(def.data, dataOpts), dataOpts, 'geojson');
    }
    if (type === 'wkt' && typeof def.data === 'string') {
      const feats = new WKTFormat().readFeatures(def.data, {
        dataProjection: dataOpts.dataProjection ?? 'EPSG:4326',
        featureProjection: dataOpts.featureProjection ?? 'EPSG:3857',
      });
      return this.registerFeaturesLayer(feats, dataOpts, 'wkt');
    }
    if (type === 'wkb' && def.data !== undefined) {
      return this.addWkb(def.data as ArrayBuffer | Uint8Array | string, dataOpts);
    }
    if (type === 'kml' && def.data !== undefined) {
      return this.addKml(def.data as string | Document, dataOpts);
    }
    if (type === 'gpx' && def.data !== undefined) {
      return this.addGpx(def.data as string | Document, dataOpts);
    }
    if (type === 'csv' && def.data !== undefined) {
      return this.addCsvWithCoords(String(def.data), { ...(def.params as CsvOptions), ...dataOpts });
    }
    if (type === 'topojson' && def.data !== undefined) {
      return this.addTopoJSON(def.data, { ...(def.params as TopoJsonOptions), ...dataOpts });
    }
    if (type === 'coord-list' && def.data !== undefined) {
      return this.addCoordList(def.data, { ...(def.params as CoordListOptions), ...dataOpts });
    }
    if (type === 'custom') {
      return this.addCustomSource({ url: def.url, params: def.params, source: def.source, ...(def.params as CustomSourceDef) }, dataOpts);
    }
    if (['geojson', 'wkt', 'wkb', 'kml', 'gpx', 'csv', 'topojson', 'custom'].includes(type)) {
      source = new VectorSource();
      layer = new VectorLayer({ source, visible, opacity, style: this.styleFunction(style) });
    } else if (type === 'xyz' || type === 'tms' || type === 'tilejson' || type === 'pmtiles') {
      const url = String(def.url ?? '');
      layer = new TileLayer({
        source: new XYZ({
          url,
          crossOrigin: 'anonymous',
          attributions: typeof def.name === 'string' ? def.name : undefined,
        }),
        visible,
        opacity,
      });
    } else if (type === 'wms' && typeof def.url === 'string') {
      layer = new TileLayer({
        source: new TileWMS({
          url: def.url,
          params: (def.params as Record<string, unknown>) ?? {},
          crossOrigin: 'anonymous',
        }),
        visible,
        opacity,
      });
    } else {
      throw new SdkError('CAPABILITY_UNSUPPORTED', `OL 样例暂不支持图层类型：${type}`, { context: { id, type } });
    }

    if (typeof def.zIndex === 'number') layer.setZIndex(def.zIndex);
    this.map.addLayer(layer);
    this.records.set(id, { layer, source, style, status: 'loaded', def: { ...raw, id } });
    if (def.basemap !== true) this.autoFitRecord(id, def.autoFit, false);
    return this.handleFor(id);
  }

  addXyz(url: string, opts: Record<string, unknown> = {}): LayerHandle {
    return this.addLayer({ ...opts, type: 'xyz', url });
  }

  addWms(url: string, params: Record<string, unknown>, opts: Record<string, unknown> = {}): LayerHandle {
    return this.addLayer({ ...opts, type: 'wms', url, params });
  }

  addGeoJSON(data: unknown, opts: Record<string, unknown> = {}): LayerHandle {
    return this.addLayer({ ...opts, type: 'geojson', data });
  }

  addWkt(wkt: string, opts: Record<string, unknown> = {}): LayerHandle {
    return this.addLayer({ ...opts, type: 'wkt', data: wkt });
  }

 // ---------- 数据上图 ----------

  private allocateLayerId(prefix = 'layer'): string {
    return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
  }

  private toGeoJsonFeatures(features: readonly Feature<Geometry>[]): GeoJsonFeature[] {
    return features.map((f) => ({
      type: 'Feature',
      id: f.getId(),
      geometry: f.getGeometry() ? geometryToGeoJson(f.getGeometry()!) : null,
      properties: toGeoJsonFeature(f).properties,
    }));
  }

  /** 统一的矢量要素图层注册入口：补齐要素 id、样式归一化、成功回调与自动定位 */
  private registerFeaturesLayer(
    features: Feature<Geometry>[],
    opts: DataLayerOptions = {},
    type = 'geojson',
    defaultAutoFit = true,
  ): LayerHandle {
    const id = String(opts.id ?? this.allocateLayerId());
    if (this.records.has(id)) throw new SdkError('INVALID_CONFIG', `图层 id 已存在：${id}`);
    for (const f of features) {
      if (f.getId() === undefined || f.getId() === null) f.setId(`${id}-f${++this.featureSeq}`);
    }
    const source = new VectorSource({ features });
    const layer = new VectorLayer({
      source,
      visible: opts.visible !== false,
      opacity: opts.opacity ?? 1,
      style: this.styleFunction(opts.style),
    });
    if (typeof opts.zIndex === 'number') layer.setZIndex(opts.zIndex);
    layer.set('id', id);
    this.map.addLayer(layer);
    this.records.set(id, {
      layer, source, style: opts.style, status: 'loaded',
      def: { ...opts, id, type },
    });
    if (features.length > 0) this.autoFitRecord(id, opts.autoFit, defaultAutoFit);
    opts.onSuccess?.(this.toGeoJsonFeatures(features));
    return this.handleFor(id);
  }

  /** 异步 URL 源：先同步返回图层句柄，加载完成后填充要素 */
  private registerAsyncFeaturesLayer(opts: DataLayerOptions, type: string, load: () => Promise<Feature<Geometry>[]>): LayerHandle {
    const id = String(opts.id ?? this.allocateLayerId());
    if (this.records.has(id)) throw new SdkError('INVALID_CONFIG', `图层 id 已存在：${id}`);
    const source = new VectorSource();
    const layer = new VectorLayer({
      source,
      visible: opts.visible !== false,
      opacity: opts.opacity ?? 1,
      style: this.styleFunction(opts.style),
    });
    if (typeof opts.zIndex === 'number') layer.setZIndex(opts.zIndex);
    layer.set('id', id);
    this.map.addLayer(layer);
    const rec: LayerRecord = { layer, source, style: opts.style, status: 'loading', def: { ...opts, id, type } };
    this.records.set(id, rec);
    void load().then((features) => {
      if (!this.records.has(id)) return;
      for (const f of features) {
        if (f.getId() === undefined || f.getId() === null) f.setId(`${id}-f${++this.featureSeq}`);
      }
      source.addFeatures(features);
      rec.status = 'loaded';
      if (features.length > 0) this.autoFitRecord(id, opts.autoFit, true);
      opts.onSuccess?.(this.toGeoJsonFeatures(features));
    }).catch((err: unknown) => {
      if (!this.records.has(id)) return;
      rec.status = 'error';
      const sdkErr = err instanceof SdkError ? err : new SdkError('SERVICE_LOAD_FAILED', String(err), { cause: err });
      this.emit('serviceerror', { id, type, error: sdkErr });
      opts.onError?.(sdkErr);
    });
    return this.handleFor(id);
  }

 /** 二进制 WKB（ArrayBuffer / Uint8Array / 十六进制字符串）上图 */
  addWkb(buffer: ArrayBuffer | Uint8Array | string, opts: DataLayerOptions = {}): LayerHandle {
    return this.registerFeaturesLayer(readWkbFeatures(buffer, opts), opts, 'wkb');
  }

 /** KML 上图；source 可为 KML XML 字符串、Document 或 URL */
  addKml(source: string | Document, opts: DataLayerOptions = {}): LayerHandle {
    if (source instanceof Document || /^\s*</.test(source)) {
      return this.registerFeaturesLayer(readKmlFeatures(source, opts), opts, 'kml');
    }
    return this.registerAsyncFeaturesLayer(opts, 'kml', async () => {
      const resp = await fetch(source);
      if (!resp.ok) throw new SdkError('SERVICE_LOAD_FAILED', `KML 加载失败：HTTP ${resp.status}`, { context: { url: source } });
      return readKmlFeatures(await resp.text(), opts);
    });
  }

 /** GPX 上图；source 可为 GPX XML 字符串、Document 或 URL */
  addGpx(source: string | Document, opts: DataLayerOptions = {}): LayerHandle {
    if (source instanceof Document || /^\s*</.test(source)) {
      return this.registerFeaturesLayer(readGpxFeatures(source, opts), opts, 'gpx');
    }
    return this.registerAsyncFeaturesLayer(opts, 'gpx', async () => {
      const resp = await fetch(source);
      if (!resp.ok) throw new SdkError('SERVICE_LOAD_FAILED', `GPX 加载失败：HTTP ${resp.status}`, { context: { url: source } });
      return readGpxFeatures(await resp.text(), opts);
    });
  }

 /** 坐标数组上图（点/线/面，可按 geometryType 指定或自动推断） */
  addCoordList(coords: unknown, opts: CoordListOptions = {}): LayerHandle {
    return this.registerFeaturesLayer(readCoordListFeatures(coords, opts), opts, 'coord-list');
  }

 /** CSV 带经纬度列上图（自动探测 lng/lon/longitude/x/经度 与 lat/latitude/y/纬度） */
  addCsvWithCoords(csv: string, opts: CsvOptions = {}): LayerHandle {
    return this.registerFeaturesLayer(readCsvFeatures(csv, opts), opts, 'csv');
  }

 /** TopoJSON 上图 */
  addTopoJSON(data: unknown, opts: TopoJsonOptions = {}): LayerHandle {
    return this.registerFeaturesLayer(readTopoJsonFeatures(data, opts), opts, 'topojson');
  }

 /** Shapefile zip 上图（ArrayBuffer / Uint8Array / URL），返回 Promise<LayerHandle> */
  async addShapefile(zip: ArrayBuffer | Uint8Array | string, opts: ShapefileOptions = {}): Promise<LayerHandle> {
    const features = await readShapefileFeatures(zip, opts);
    return this.registerFeaturesLayer(features, opts, 'shapefile');
  }

 /** 自定义数据源注册（支持直接给 OL Source/Layer 实例，或声明式定义） */
  addCustomSource(sourceDef: CustomSourceDef, opts: DataLayerOptions = {}): LayerHandle {
    const id = String(opts.id ?? this.allocateLayerId('custom'));
    if (this.records.has(id)) throw new SdkError('INVALID_CONFIG', `图层 id 已存在：${id}`);
    const def = sourceDef ?? {};
    let layer: BaseLayer;
    let source: VectorSource | undefined;

    if (def.layer) {
      layer = def.layer as BaseLayer;
    } else if (def.source) {
      const s = def.source as VectorSource;
      source = typeof s.getFeatures === 'function' ? s : undefined;
      layer = source
        ? new VectorLayer({ source, visible: opts.visible !== false, opacity: opts.opacity ?? 1, style: this.styleFunction(opts.style) })
        : new TileLayer({ source: s as never, visible: opts.visible !== false, opacity: opts.opacity ?? 1 });
    } else if (def.kind === 'vector' || def.loader || def.features) {
      const loader = def.loader
        ? (extent: Extent, resolution: number, projection: Projection) =>
            def.loader!(extent as unknown as Bounds, resolution, projection.getCode())
        : undefined;
      const geoJsonFormat = new GeoJSONFormat();
      const features: Feature<Geometry>[] = (def.features ?? []).map((item) => {
        if (item instanceof Feature) return item as Feature<Geometry>;
        const parsed = geoJsonFormat.readFeature(item as object, {
          dataProjection: opts.dataProjection ?? 'EPSG:4326',
          featureProjection: opts.featureProjection ?? 'EPSG:3857',
        });
        return parsed as Feature<Geometry>;
      }).filter(Boolean);
      source = new VectorSource({ features, loader: loader as never });
      layer = new VectorLayer({ source, visible: opts.visible !== false, opacity: opts.opacity ?? 1, style: this.styleFunction(opts.style) });
    } else if (def.kind === 'tile-wms') {
      layer = new TileLayer({
        source: new TileWMS({ url: String(def.url ?? ''), params: def.params ?? {} }),
        visible: opts.visible !== false,
        opacity: opts.opacity ?? 1,
      });
    } else {
      layer = new TileLayer({
        source: new XYZ({ url: String(def.url ?? ''), crossOrigin: 'anonymous' }),
        visible: opts.visible !== false,
        opacity: opts.opacity ?? 1,
      });
    }

    if (typeof opts.zIndex === 'number') layer.setZIndex(opts.zIndex);
    this.map.addLayer(layer);
    this.records.set(id, { layer, source, style: opts.style, status: 'loaded', def: { ...opts, ...def, id, type: 'custom' } as Record<string, unknown> });
    this.autoFitRecord(id, opts.autoFit, def.kind === 'vector' || Boolean(def.features));
    return this.handleFor(id);
  }

 /** 按要素 id 移除要素（可选限定图层） */
  removeFeature(id: string, layerId?: string): boolean {
    const target = String(id);
    for (const [key, rec] of this.records) {
      if (layerId && key !== layerId) continue;
      const f = rec.source?.getFeatureById(target);
      if (f) {
        rec.source!.removeFeature(f);
        return true;
      }
    }
    return false;
  }

 /** 清空某类/某图层的要素；不传参清空全部矢量图层要素 */
  clearData(kind?: string): number {
    let count = 0;
    for (const [id, rec] of this.records) {
      if (kind && id !== kind && rec.def.type !== kind) continue;
      if (!rec.source) continue;
      count += rec.source.getFeatures().length;
      rec.source.clear();
    }
    return count;
  }

 // ---------- 标注、高亮、像素拾取 ----------

 /** 按 WKT 几何生成标注（点取自身、线取中点、面取内部点） */
  addLabel(wkt: string, text: string, opts: LabelOptions = {}): LayerHandle {
    const format = new WKTFormat();
    const src = format.readFeatures(wkt, {
      dataProjection: opts.dataProjection ?? 'EPSG:4326',
      featureProjection: opts.featureProjection ?? 'EPSG:3857',
    });
    const labelText = text ?? opts.text ?? '';
    const labelFeatures: Feature<Geometry>[] = [];
    for (const f of src) {
      const geom = f.getGeometry();
      if (!geom) continue;
      const anchor = labelAnchor(geom);
      if (!anchor) continue;
      const props = { ...f.getProperties() };
      delete props.geometry;
      const out = new Feature({ ...props, geometry: new Point(anchor) });
      labelFeatures.push(out);
    }
    const defaultStyle = {
      type: 'symbol' as const,
      textField: labelText,
      textColor: opts.textColor ?? '#1f2937',
      textSize: opts.textSize ?? 13,
      textHaloColor: opts.textHaloColor ?? '#ffffff',
      textHaloWidth: opts.textHaloWidth ?? 2,
      textOffset: opts.textOffset ?? ([0, -8] as [number, number]),
    };
    const custom = typeof opts.style === 'object' && opts.style !== null && !Array.isArray(opts.style)
      ? opts.style as Record<string, unknown>
      : {};
    const style = {
      ...defaultStyle,
      ...custom,
      textField: custom.textField ?? opts.textField ?? labelText,
    } as unknown as StyleInput;
    return this.registerFeaturesLayer(labelFeatures, { ...opts, style }, 'label', false);
  }

  /** 按要素 id 高亮，返回可撤销句柄 */
  highlight(id: string, opts: HighlightOptions = {}): HighlightHandle | null {
    const defaultHighlightStyle: StyleRuleFn = (f) => {
      const t = f.geometry?.type ?? '';
      if (t === 'Point' || t === 'MultiPoint') {
        return {
          type: 'circle',
          circleRadius: 14,
          circleColor: 'rgba(250, 204, 21, 0.85)',
          circleStrokeColor: '#f59e0b',
          circleStrokeWidth: 4,
        };
      }
      if (t.includes('Line')) {
        return { type: 'line', lineColor: '#f59e0b', lineWidth: 7 };
      }
      return {
        type: 'fill',
        fillColor: 'rgba(250, 204, 21, 0.5)',
        fillOutlineColor: '#f59e0b',
      };
    };
    const highlightStyle = opts.style ?? defaultHighlightStyle;
    if (!this.highlightLayer) {
      this.highlightLayer = new VectorLayer({ source: new VectorSource(), zIndex: 9999 });
      this.map.addLayer(this.highlightLayer);
    }
    const hlSource = this.highlightLayer.getSource()!;
    this.highlightLayer.setStyle(this.styleFunction(highlightStyle));
    if (!opts.append) hlSource.clear();

    const target = String(id);
    let found: Feature<Geometry> | undefined;
    for (const [key, rec] of this.records) {
      if (opts.layerId && key !== opts.layerId) continue;
      found = rec.source?.getFeatureById(target) ?? rec.source?.getFeatures().find((f) => String(f.getId()) === target);
      if (found) break;
    }
    if (!found?.getGeometry()) return null;

    const clone = new Feature({ geometry: found.getGeometry()!.clone(), ...found.getProperties() });
    hlSource.addFeature(clone);
    const handleId = `highlight-${++this.highlightSeq}`;
    return {
      id: handleId,
      featureId: target,
      clear: () => hlSource.clear(),
      remove: () => hlSource.removeFeature(clone),
    };
  }

 /** 按像素拾取要素，返回完整 GeoJSON 几何、属性与所属图层 id */
  pickFeature(pixel: number[], opts: PickOptions = {}): PickedFeature | null {
    if (!Array.isArray(pixel) || pixel.length < 2) return null;
    const allowed = opts.layerIds ? new Set(opts.layerIds.map(String)) : null;
    const result = this.map.forEachFeatureAtPixel<PickedFeature | undefined>(
      [pixel[0], pixel[1]],
      (feature, layer) => {
        const olLayer = layer as BaseLayer | undefined;
        let layerId: string | undefined;
        for (const [id, rec] of this.records) {
          if (rec.layer === olLayer || rec.child === olLayer) { layerId = id; break; }
        }
        if (allowed && (!layerId || !allowed.has(layerId))) return undefined;
        const geom = feature.getGeometry();
        return {
          feature: {
            type: 'Feature' as const,
            id: feature.getId(),
            geometry: geom instanceof Geometry ? geometryToGeoJson(geom) : null,
            properties: toGeoJsonFeature(feature).properties,
          },
          layerId,
          geometryType: geom?.getType(),
          pixel: [pixel[0], pixel[1]] as [number, number],
        };
      },
      { hitTolerance: opts.hitTolerance ?? 0 },
    );
    return result ?? null;
  }

 // ---------- 交互展示 ----------

  hoverTooltip(opts?: TooltipOptions): TooltipHandle {
    return this.getInteraction().hoverTooltip(opts);
  }

  addContextMenu(items: ContextMenuItem[], opts?: ContextMenuOptions): ContextMenuHandle {
    return this.getInteraction().addContextMenu(items, opts);
  }

  selectMode(mode: SelectModeType, opts?: SelectModeOptions): SelectModeHandle {
    return this.getInteraction().selectMode(mode, opts);
  }

  editFeature(id: string, opts?: EditFeatureOptions): EditFeatureHandle {
    return this.getInteraction().editFeature(id, opts);
  }

  snapToFeature(opts?: SnapOptions): SnapHandle {
    return this.getInteraction().snapToFeature(opts);
  }

  /** 交互绘制标绘（点/线/面/圆/矩形），结果可写入指定或自动创建的图层 */
  draw(opts?: DrawOptions): DrawHandle {
    return this.getDrawController().draw(opts);
  }

  /** WKT 投影转换（EPSG:4326 ↔ EPSG:3857 及已注册投影） */
  transformWkt(wkt: string, fromProjection: string, toProjection: string): string {
    return this.wktUtils.transformWkt(wkt, fromProjection, toProjection);
  }

  /** 提取 WKT 外接矩形 [west, south, east, north]（EPSG:4326） */
  getWktBounds(wkt: string): Bounds {
    return this.wktUtils.getWktBounds(wkt);
  }

  /** 提取 WKT 顶点坐标数组（EPSG:4326） */
  getWktPoints(wkt: string): LngLat[] {
    return this.wktUtils.getWktPoints(wkt);
  }

  /** 计算 WKT 球面测地面积（默认平方米） */
  getWktArea(wkt: string, opts?: GeometryMeasureOptions): number {
    return this.wktUtils.getWktArea(wkt, opts);
  }

  /** 计算 WKT 球面测地长度（默认米） */
  getWktLength(wkt: string, opts?: GeometryMeasureOptions): number {
    return this.wktUtils.getWktLength(wkt, opts);
  }

  /** 刷新 WFS / 其它矢量图层（清空缓存范围并重新请求） */
  refreshLayer(id: string): void {
    const rec = this.records.get(id);
    if (!rec?.source) return;
    rec.source.clear();
    rec.source.refresh();
  }

  getServiceStatus(id: string): ServiceStatus {
    return this.records.get(id)?.status ?? 'idle';
  }

  removeLayer(id: string): void {
    const rec = this.records.get(id);
    if (!rec) return;
    if (rec.locked) throw new SdkError('INVALID_CONFIG', `图层已锁定，请先解锁：${id}`);
    if (this.swipe && (this.swipe.layerAId === id || this.swipe.layerBId === id)) this.stopSwipe();
    if (rec.groupId) {
      const groupRec = this.records.get(rec.groupId);
      if (groupRec?.layer instanceof LayerGroup) {
        groupRec.layer.getLayers().remove(rec.layer);
        if (groupRec.layer.getLayers().getLength() === 0) {
          this.map.removeLayer(groupRec.layer);
          this.records.delete(rec.groupId);
        }
      }
    } else {
      this.map.removeLayer(rec.layer);
    }
    this.records.delete(id);
    this.autoFitted.delete(id);
  }

  getLayer(id: string): unknown {
    return this.records.get(id)?.def;
  }

  getAllLayers(): unknown[] {
    return Array.from(this.records.values())
      .filter((r) => (r.def.metadata as Record<string, unknown> | undefined)?.isGroup !== true)
      .map((r) => r.def);
  }

  /** 含分组层级的图层树；组内子图层只出现在对应组节点的 children 中 */
  getLayerTree(): LayerTreeNode[] {
    const toNode = (id: string, rec: LayerRecord): LayerTreeNode => {
      const isGroup = (rec.def.metadata as Record<string, unknown> | undefined)?.isGroup === true;
      const node: LayerTreeNode = {
        id,
        name: String(rec.def.name ?? rec.def.id ?? id),
        visible: rec.layer.getVisible(),
        opacity: rec.layer.getOpacity(),
        isGroup,
      };
      if (isGroup) {
        node.children = Array.from(this.records.entries())
          .filter(([, r]) => r.groupId === id)
          .sort(([, a], [, b]) => ((a.child ?? a.layer).getZIndex() ?? 0) - ((b.child ?? b.layer).getZIndex() ?? 0))
          .map(([cid, r]) => toNode(cid, r));
      }
      return node;
    };
    return this.orderedTopLayerIds().map((id) => toNode(id, this.records.get(id)!));
  }

  getLayerGroup(id: string): LayerGroupHandle | undefined {
    return this.records.get(id)?.groupHandle;
  }

  setLayerVisible(id: string, visible: boolean): void {
    const rec = this.requireUnlocked(id);
    rec.layer.setVisible(visible);
    rec.def.visible = visible;
    this.emit(`layer:${id}:change:visible`, { id, visible });
    this.emit('layer:change', { id, action: 'visible', visible });
  }

  setLayerOpacity(id: string, opacity: number): void {
    const rec = this.requireUnlocked(id);
    rec.layer.setOpacity(opacity);
    rec.def.opacity = opacity;
    this.emit(`layer:${id}:change:opacity`, { id, opacity });
    this.emit('layer:change', { id, action: 'opacity', opacity });
  }

  setLayerStyle(id: string, style: StyleInput | StyleRuleFn): void {
    const rec = this.requireUnlocked(id);
    rec.style = style;
    this.refreshLayerStyle(id);
    this.emit(`layer:${id}:change:style`, { id, style });
    this.emit('layer:change', { id, action: 'style' });
  }

  sortLayers(order: readonly string[]): void {
    order.forEach((id, idx) => {
      const rec = this.records.get(id);
      if (rec) (rec.child ?? rec.layer).setZIndex(idx);
    });
    this.emit('layer:change', { action: 'sort', order: [...order] });
  }

 // ---------- 图层操作 ----------

  private requireUnlocked(id: string): LayerRecord {
    const rec = this.records.get(id);
    if (!rec) throw new SdkError('INVALID_CONFIG', `图层不存在：${id}`);
    if (rec.locked) throw new SdkError('INVALID_CONFIG', `图层已锁定，请先解锁：${id}`);
    return rec;
  }

  /** 按 zIndex + 插入顺序返回顶层图层 id 列表（从底到顶） */
  private orderedTopLayerIds(): string[] {
    return Array.from(this.records.entries())
      .filter(([, r]) => !r.groupId)
      .sort(([, a], [, b]) => {
        const za = (a.child ?? a.layer).getZIndex() ?? 0;
        const zb = (b.child ?? b.layer).getZIndex() ?? 0;
        return za - zb;
      })
      .map(([id]) => id);
  }

  private reorderLayer(id: string, targetIndex: number): void {
    const order = this.orderedTopLayerIds();
    const from = order.indexOf(id);
    if (from < 0) return;
    order.splice(from, 1);
    const to = Math.max(0, Math.min(order.length, targetIndex));
    order.splice(to, 0, id);
    this.sortLayers(order);
    this.emit('layer:change', { id, action: 'reorder', order });
  }

  setLayerZIndex(id: string, zIndex: number, opts: CallbackOpts<void> = {}): void {
    const rec = this.requireUnlocked(id);
    (rec.child ?? rec.layer).setZIndex(zIndex);
    rec.def.zIndex = zIndex;
    this.emit('layer:change', { id, action: 'zIndex', zIndex });
    opts.onComplete?.();
  }

  moveLayerUp(id: string, opts: CallbackOpts<void> = {}): void {
    this.requireUnlocked(id);
    const order = this.orderedTopLayerIds();
    const idx = order.indexOf(id);
    if (idx >= 0 && idx < order.length - 1) this.reorderLayer(id, idx + 1);
    opts.onComplete?.();
  }

  moveLayerDown(id: string, opts: CallbackOpts<void> = {}): void {
    this.requireUnlocked(id);
    const order = this.orderedTopLayerIds();
    const idx = order.indexOf(id);
    if (idx > 0) this.reorderLayer(id, idx - 1);
    opts.onComplete?.();
  }

  moveLayerToTop(id: string, opts: CallbackOpts<void> = {}): void {
    this.requireUnlocked(id);
    this.reorderLayer(id, Number.MAX_SAFE_INTEGER);
    opts.onComplete?.();
  }

  moveLayerToBottom(id: string, opts: CallbackOpts<void> = {}): void {
    this.requireUnlocked(id);
    this.reorderLayer(id, 0);
    opts.onComplete?.();
  }

 /** 单要素样式（style 传 null/undefined 可撤销覆盖） */
  setFeatureStyle(layerId: string, featureId: string, style: StyleInput | StyleRuleFn | null): void {
    const rec = this.requireUnlocked(layerId);
    if (!rec.featureStyles) rec.featureStyles = new Map();
    const key = String(featureId);
    if (style === null || style === undefined) rec.featureStyles.delete(key);
    else rec.featureStyles.set(key, style);
    this.refreshLayerStyle(layerId);
    this.emit('layer:change', { id: layerId, action: 'featureStyle', featureId });
  }

 /** 规则化样式 */
  setStyleByRule(layerId: string, ruleFn: StyleRuleFn, opts: CallbackOpts<void> = {}): void {
    this.setLayerStyle(layerId, ruleFn);
    this.emit('layer:change', { id: layerId, action: 'styleRule' });
    opts.onComplete?.();
  }

 /** 属性过滤（表达式或谓词函数，null 清除） */
  setLayerFilter(id: string, filterExpr: LayerFilterExpr | null): void {
    const rec = this.requireUnlocked(id);
    rec.filter = filterExpr ?? undefined;
    this.refreshLayerStyle(id);
    this.emit('layer:change', { id, action: 'filter' });
  }

 /** 可见层级范围 */
  setLayerMinMaxZoom(id: string, min: number, max: number): void {
    const rec = this.requireUnlocked(id);
    rec.layer.setMinZoom(min ?? 0);
    rec.layer.setMaxZoom(max ?? 24);
    rec.def.minZoom = min;
    rec.def.maxZoom = max;
    this.emit('layer:change', { id, action: 'minMaxZoom', min, max });
  }

 /** 图层范围约束（EPSG:4326 bounds） */
  setLayerExtent(id: string, bounds: Bounds | null): void {
    const rec = this.requireUnlocked(id);
    rec.layer.setExtent(bounds ? transformExtent(bounds, 'EPSG:4326', this.view.getProjection()) : undefined);
    rec.def.extent = bounds ?? undefined;
    this.emit('layer:change', { id, action: 'extent', bounds });
  }

 /** 锁定图层 */
  lockLayer(id: string): void {
    const rec = this.records.get(id);
    if (!rec) throw new SdkError('INVALID_CONFIG', `图层不存在：${id}`);
    rec.locked = true;
    const meta = (rec.def.metadata ?? {}) as Record<string, unknown>;
    meta.locked = true;
    rec.def.metadata = meta;
    this.emit('layer:lock', { id });
    this.emit('layer:change', { id, action: 'lock' });
  }

 /** 解锁图层 */
  unlockLayer(id: string): void {
    const rec = this.records.get(id);
    if (!rec) throw new SdkError('INVALID_CONFIG', `图层不存在：${id}`);
    rec.locked = false;
    const meta = (rec.def.metadata ?? {}) as Record<string, unknown>;
    meta.locked = false;
    rec.def.metadata = meta;
    this.emit('layer:unlock', { id });
    this.emit('layer:change', { id, action: 'unlock' });
  }

 /** 图层组 */
  layerGroup(name: string, ids: readonly string[]): LayerGroupHandle {
    const groupId = `group-${++this.groupSeq}`;
    const recordsRef = this.records;
    const collection = new Collection<BaseLayer>();
    for (const id of ids) {
      const rec = this.records.get(id);
      if (!rec || rec.groupId) continue;
      const actual = rec.child ?? rec.layer;
      if (this.map.getLayers().getArray().includes(actual)) this.map.removeLayer(actual);
      collection.push(actual);
      rec.groupId = groupId;
    }
    const group = new LayerGroup({ layers: collection });
    this.map.addLayer(group);
    const def: Record<string, unknown> = {
      id: groupId, name, type: 'custom', visible: true, opacity: 1,
      metadata: { isGroup: true, layerIds: [...ids] },
    };
    const rec: LayerRecord = { layer: group, def, status: 'loaded' };
    this.records.set(groupId, rec);
    this.emit('layer:change', { id: groupId, action: 'group', layerIds: [...ids] });

    const handle: LayerGroupHandle = {
      id: groupId,
      name,
      get layerIds(): readonly string[] {
        return Array.from(recordsRef.entries())
          .filter(([, r]) => r.groupId === groupId)
          .map(([rid]) => rid);
      },
      setVisible: (visible: boolean) => {
        group.setVisible(visible); def.visible = visible;
        this.emit('layer:change', { id: groupId, action: 'visible', visible });
      },
      setOpacity: (opacity: number) => {
        group.setOpacity(opacity); def.opacity = opacity;
        this.emit('layer:change', { id: groupId, action: 'opacity', opacity });
      },
      addLayer: (id: string) => {
        const target = this.records.get(id);
        if (!target || target.groupId || target === rec) return;
        const parentGroup = target.groupId ? this.records.get(target.groupId)?.groupHandle : undefined;
        parentGroup?.removeLayer(id);
        const actual = target.child ?? target.layer;
        if (this.map.getLayers().getArray().includes(actual)) this.map.removeLayer(actual);
        collection.push(actual);
        target.groupId = groupId;
        (def.metadata as Record<string, unknown>).layerIds = [...handle.layerIds];
        this.emit('layer:change', { id: groupId, action: 'group', layerIds: [...handle.layerIds] });
      },
      removeLayer: (id: string) => {
        const target = this.records.get(id);
        if (!target || target.groupId !== groupId) return;
        collection.remove(target.child ?? target.layer);
        target.groupId = undefined;
        this.map.addLayer(target.child ?? target.layer);
        (def.metadata as Record<string, unknown>).layerIds = [...handle.layerIds];
        this.emit('layer:change', { id: groupId, action: 'ungroup', layerIds: [...handle.layerIds] });
      },
      remove: () => {
        for (const l of collection.getArray().slice()) {
          collection.remove(l);
          for (const r of this.records.values()) {
            if ((r.child ?? r.layer) === l) { r.groupId = undefined; this.map.addLayer(l); break; }
          }
        }
        this.map.removeLayer(group);
        this.records.delete(groupId);
        this.emit('layer:change', { id: groupId, action: 'ungroup' });
      },
    };
    rec.groupHandle = handle;
    return handle;
  }

 /** 底图切换器 */
  layerSwitch(config: LayerSwitchConfig): LayerSwitchController {
    this.layerSwitchCtrl?.destroy();
    const created: string[] = [];
    const buttons = new Map<string, HTMLButtonElement>();
    config.options.forEach((opt, idx) => {
      const id = opt.id || `basemap-${idx}`;
      const layerDef = { ...opt.def, id, visible: false };
      this.addLayer(layerDef);
      created.push(id);
      if (config.container) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = opt.name;
        btn.dataset.basemapId = id;
        btn.style.cssText = 'padding:4px 10px;border:1px solid #cbd5e1;border-radius:4px;background:#fff;cursor:pointer;font-size:12px';
        btn.addEventListener('click', () => ctrl.setActive(id));
        config.container.appendChild(btn);
        buttons.set(id, btn);
      }
    });
    let active = '';
    const ctrl: LayerSwitchController = {
      get active() { return active; },
      getActive: () => active,
      getOptions: () => config.options,
      setActive: (id: string) => {
        if (!created.includes(id)) throw new SdkError('INVALID_CONFIG', `底图不存在：${id}`);
        active = id;
        for (const cid of created) this.setLayerVisible(cid, cid === id);
        buttons.forEach((btn, bid) => {
          btn.style.background = bid === id ? '#2563eb' : '#fff';
          btn.style.color = bid === id ? '#fff' : '#1f2937';
        });
        config.onChange?.(id);
        this.emit('layer:change', { action: 'basemap', active: id });
      },
      destroy: () => {
        for (const id of created) this.removeLayer(id);
        buttons.forEach((b) => b.remove());
        if (this.layerSwitchCtrl === ctrl) this.layerSwitchCtrl = null;
      },
    };
    this.layerSwitchCtrl = ctrl;
    ctrl.setActive(config.active ?? created[0]);
    return ctrl;
  }

 /** 混合模式（OL10 无 setBlendMode，使用 CSS mix-blend-mode 作用于图层容器 canvas） */
  layerBlend(id: string, mode: LayerBlendMode): void {
    const rec = this.requireUnlocked(id);
    const allowed: readonly LayerBlendMode[] = [
      'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten',
      'color-dodge', 'color-burn', 'hard-light', 'soft-light',
      'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity',
    ];
    if (!allowed.includes(mode)) throw new SdkError('INVALID_CONFIG', `不支持的混合模式：${mode}`);
    rec.blendMode = mode;
    rec.def.blendMode = mode;
    if (mode !== 'normal') this.ensureBlendStyles(mode);
    // OL10 BaseLayer 的 className_ 决定渲染容器 class（见 ol/layer/Base.js）
    const inner = rec.layer as unknown as { className_?: string };
    inner.className_ = mode === 'normal' ? 'ol-layer' : `ol-layer sdk-blend-${mode}`;
    this.map.render();
    this.emit('layer:change', { id, action: 'blend', mode });
  }

  private ensureBlendStyles(mode: LayerBlendMode): void {
    if (typeof document === 'undefined') return;
    const styleId = 'sdk-blend-mode-styles';
    let style = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement('style');
      style.id = styleId;
      document.head.appendChild(style);
    }
    const rule = `.sdk-blend-${mode} canvas { mix-blend-mode: ${mode} !important; }`;
    if (!style.textContent?.includes(rule)) style.textContent += `${rule}\n`;
  }

 /** 图层级事件（命名空间 layer:<id>:<event>） */
  onLayerEvent(id: string, event: string, cb: EventHandler): () => void {
    const rec = this.records.get(id);
    if (!rec) throw new SdkError('INVALID_CONFIG', `图层不存在：${id}`);
    const ns = `layer:${id}:${event}`;
    this.on(ns, cb);
    const actual = rec.child ?? rec.layer;
    const olEvent = event.startsWith('change:') || event === 'prerender' || event === 'postrender' ? event : null;
    const olHandler = olEvent ? (e: unknown) => this.emit(ns, e) : null;
    if (olEvent && olHandler) actual.on(olEvent as never, olHandler as never);
    return () => {
      this.off(ns, cb);
      if (olEvent && olHandler) actual.un(olEvent as never, olHandler as never);
    };
  }

 /** 图例信息 */
  getLayerLegend(id: string): LegendItem[] {
    const rec = this.records.get(id);
    if (!rec) return [];
    if (rec.legend?.length) return rec.legend.map((x) => ({ ...x }));
    const defLegend = rec.def.legend as LegendItem[] | undefined;
    if (defLegend?.length) return defLegend.map((x) => ({ ...x }));
    const style = rec.style;
    const name = String(rec.def.name ?? id);
    let shape: LegendItem['shape'] = 'fill';
    if (style && typeof style === 'object' && !Array.isArray(style)) {
      const spec = style as Record<string, unknown>;
      const color = String(spec.lineColor ?? spec.fillColor ?? spec.circleColor ?? '#2563eb');
      shape = spec.type === 'line' ? 'line' : spec.type === 'circle' ? 'circle' : 'fill';
      return [{ label: name, color, shape }];
    }
    return [{ label: name, color: '#2563eb', shape }];
  }

  // ---------- 定位与视图 ----------

  flyTo(target: LngLat | Bounds, opts: Record<string, unknown> = {}): void {
    if (Array.isArray(target) && target.length === 2 && typeof target[0] === 'number') {
      this.view.animate({
        center: fromLonLat(target as LngLat),
        zoom: typeof opts.zoom === 'number' ? opts.zoom : this.view.getZoom() ?? 10,
        duration: typeof opts.duration === 'number' ? opts.duration : 600,
      });
    } else {
      this.fitBounds(target as Bounds);
    }
  }

  fitBounds(bounds: Bounds, padding = 32, opts?: AutoFitOptions): boolean {
    const extent = transformExtent(bounds, 'EPSG:4326', this.view.getProjection());
    return this.fitExtent(extent, { padding, duration: 500, ...opts });
  }

  /** 供 WKT 快视图贴图等需要按 AutoFitInput 定位的效果层调用 */
  fitWktBounds(bounds: Bounds, autoFit?: AutoFitInput): void {
    const fit = this.resolveAutoFit(autoFit, true);
    if (fit) this.fitExtent(transformExtent(bounds, 'EPSG:4326', this.view.getProjection()), fit);
  }

  /** 合并自动定位默认策略与单次配置，返回 null 表示本次不定位 */
  private resolveAutoFit(input?: AutoFitInput, defaultEnabled = true): AutoFitOptions | null {
    if (input === false) return null;
    const base = this.autoFitDefault;
    if (base === false && input === undefined) return null;
    if (input === undefined && !defaultEnabled) return null;
    const merged: AutoFitOptions = {
      padding: 40,
      maxZoom: 16,
      duration: 350,
      animate: true,
      ...(typeof base === 'object' ? base : {}),
      ...(typeof input === 'object' ? input : {}),
    };
    return merged;
  }

  /** 将视图投影下的 extent 适配到当前视口；无效/空范围返回 false */
  private fitExtent(extent: Extent | null | undefined, opts?: AutoFitOptions | null): boolean {
    if (!opts || !extent || extent.length < 4) return false;
    if (!extent.every(Number.isFinite) || isEmpty(extent)) return false;
    const size = this.map.getSize();
    if (!size || size[0] <= 0 || size[1] <= 0) return false;
    const padding = opts.padding ?? 40;
    this.view.fit(extent, {
      size,
      padding: [padding, padding, padding, padding],
      maxZoom: opts.maxZoom ?? 16,
      duration: opts.animate === false ? 0 : (opts.duration ?? 350),
    });
    return true;
  }

  /** 缩放至指定图层的数据范围 */
  fitToLayer(id: string, opts?: AutoFitInput): boolean {
    const rec = this.records.get(id);
    if (!rec) return false;
    const fit = this.resolveAutoFit(opts, true);
    if (!fit) return false;
    const ext = this.layerExtentInView(rec);
    return this.fitExtent(ext, fit);
  }

  /** 缩放至多个图层的合并范围 */
  fitToLayers(ids: readonly string[], opts?: AutoFitInput): boolean {
    const fit = this.resolveAutoFit(opts, true);
    if (!fit) return false;
    const combined = createEmpty();
    let has = false;
    for (const id of ids) {
      const rec = this.records.get(id);
      if (!rec) continue;
      const ext = this.layerExtentInView(rec);
      if (ext && ext.every(Number.isFinite) && !isEmpty(ext)) {
        extendExtent(combined, ext);
        has = true;
      }
    }
    return has ? this.fitExtent(combined, fit) : false;
  }

  private layerExtentInView(rec: LayerRecord): Extent | null {
    const sourceExtent = rec.source?.getExtent();
    if (sourceExtent && sourceExtent.every(Number.isFinite) && !isEmpty(sourceExtent)) return sourceExtent;
    const layerExtent = rec.layer.getExtent();
    if (layerExtent && layerExtent.every(Number.isFinite) && !isEmpty(layerExtent)) return layerExtent;
    const bounds = rec.def.bounds as Bounds | undefined;
    if (Array.isArray(bounds) && bounds.length === 4 && bounds.every(Number.isFinite)) {
      return transformExtent(bounds, 'EPSG:4326', this.view.getProjection());
    }
    return null;
  }

  private autoFitRecord(id: string, input?: AutoFitInput, defaultEnabled = true): boolean {
    const rec = this.records.get(id);
    if (!rec || rec.def.basemap === true) return false;
    const fit = this.resolveAutoFit(input, defaultEnabled);
    if (!fit) return false;
    return this.fitExtent(this.layerExtentInView(rec), fit);
  }

  zoomBy(delta: number): void {
    this.view.animate({ zoom: (this.view.getZoom() ?? 10) + delta, duration: 200 });
  }

  setMinMaxZoom(min: number, max: number): void {
    this.view.setMinZoom(min);
    this.view.setMaxZoom(max);
  }

  locateMe(opts: CallbackOpts<LngLat> = {}): Promise<LngLat> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        const err = new SdkError('CAPABILITY_UNSUPPORTED', '当前浏览器不支持地理定位');
        opts.onError?.(err);
        reject(err);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lngLat: LngLat = [pos.coords.longitude, pos.coords.latitude];
          this.flyTo(lngLat, { zoom: 14 });
          opts.onSuccess?.(lngLat);
          opts.onComplete?.();
          resolve(lngLat);
        },
        (e) => {
          const err = new SdkError('SERVICE_LOAD_FAILED', `定位失败：${e.message}`, { cause: e });
          opts.onError?.(err);
          opts.onComplete?.();
          reject(err);
        },
        { enableHighAccuracy: true, timeout: 10000 },
      );
    });
  }

  // ---------- 分析与量算 ----------

  private startDraw(
    geometryType: 'LineString' | 'Polygon',
    calc: (geom: Geometry) => string,
    opts: CallbackOpts<string>,
    maxPoints?: number,
  ): void {
    this.clearDraw();
    if (!this.measureLayer) {
      const src = new VectorSource();
      this.measureLayer = new VectorLayer({
        source: src,
        style: this.styleFunction({
          type: 'line',
          lineColor: '#dc2626',
          lineWidth: 3,
          lineDasharray: [8, 5],
          fillColor: 'rgba(220, 38, 38, 0.15)',
          fillOutlineColor: '#dc2626',
        } as StyleInput),
      });
      this.map.addLayer(this.measureLayer);
    }
    const source = this.measureLayer.getSource()!;
    source.clear();
    this.drawInteraction = new Draw({ source, type: geometryType, maxPoints });
    this.map.addInteraction(this.drawInteraction);
    this.drawInteraction.on('drawend', (e) => {
      try {
        const text = calc(e.feature.getGeometry()!);
        opts.onSuccess?.(text);
        opts.onComplete?.();
        this.emit('measure', { type: geometryType, text });
      } catch (err) {
        const sdkErr = err instanceof SdkError
          ? err
          : new SdkError('INVALID_CONFIG', `量算失败：${String(err)}`, { cause: err });
        opts.onError?.(sdkErr);
        opts.onComplete?.();
      }
    });
  }

  /** 页面壳「绘制」工具：在独立矢量图层上交互绘制点/线/面 */
  drawTool(type: 'Point' | 'LineString' | 'Polygon' = 'Polygon', opts: {
    layerId?: string;
    onSuccess?: (feature: GeoJsonFeature) => void;
  } = {}): void {
    this.clearDraw();
    const id = opts.layerId ?? `draw-layer-${++this.analysisSeq}`;
    if (!this.records.has(id)) this.registerFeaturesLayer([], { id, name: '绘制图层' }, 'geojson');
    const source = this.records.get(id)?.source;
    if (!source) return;
    this.drawInteraction = new Draw({ source, type });
    this.map.addInteraction(this.drawInteraction);
    this.drawInteraction.once('drawend', (e) => {
      const gj = olFeatureToGeoJson(e.feature);
      opts.onSuccess?.(gj);
      this.emit('drawend', { layerId: id, feature: gj });
      this.clearDraw();
    });
  }

  measureDistance(opts: CallbackOpts<string> = {}): void {
    this.startDraw('LineString', (geom) => `${(getLength(geom, { projection: 'EPSG:3857' }) / 1000).toFixed(2)} km`, opts);
  }

  measureArea(opts: CallbackOpts<string> = {}): void {
    this.startDraw('Polygon', (geom) => `${getArea(geom, { projection: 'EPSG:3857' }).toFixed(0)} m²`, opts);
  }

  measureAngle(opts: CallbackOpts<string> = {}): void {
    this.startDraw('LineString', (geom) => {
      const coords = (geom as import('ol/geom/LineString').default).getCoordinates();
      if (coords.length < 3) {
        throw new SdkError('INVALID_CONFIG', '测角需要依次点击三个点');
      }
      const [p0, p1, p2] = coords;
      const v1x = p0[0] - p1[0], v1y = p0[1] - p1[1];
      const v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
      const len1 = Math.hypot(v1x, v1y), len2 = Math.hypot(v2x, v2y);
      if (len1 === 0 || len2 === 0) {
        throw new SdkError('INVALID_CONFIG', '测角无效：相邻点重合');
      }
      const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (len1 * len2)));
      return `${(Math.acos(cos) * 180 / Math.PI).toFixed(1)}°`;
    }, opts, 3);
  }

  queryByPoint(lng: number, lat: number): GeoJsonFeature[] {
    const coord = fromLonLat([lng, lat]);
    const result: GeoJsonFeature[] = [];
    for (const rec of this.records.values()) {
      rec.source?.forEachFeatureAtCoordinateDirect(coord, (f) => {
        const gj = toGeoJsonFeature(f);
        result.push({ ...gj, geometry: new GeoJSONFormat().writeGeometryObject(f.getGeometry()!) as GeoJsonFeature['geometry'] });
      });
    }
    return result;
  }

  queryByBox(bounds: Bounds): GeoJsonFeature[] {
    const extent = transformExtent(bounds, 'EPSG:4326', 'EPSG:3857');
    const result: GeoJsonFeature[] = [];
    for (const rec of this.records.values()) {
      rec.source?.forEachFeatureInExtent(extent, (f) => {
        result.push({ ...toGeoJsonFeature(f), geometry: new GeoJSONFormat().writeGeometryObject(f.getGeometry()!) as GeoJsonFeature['geometry'] });
      });
    }
    return result;
  }

 // ---------- –几何分析 ----------

  /** 收集已注册矢量图层的完整 GeoJSON 要素（4326） */
  private collectGeoJsonFeatures(layerIds?: readonly string[]): Array<{ feature: GeoJsonFeature; layerId: string }> {
    const out: Array<{ feature: GeoJsonFeature; layerId: string }> = [];
    for (const [id, rec] of this.records) {
      if (layerIds && !layerIds.includes(id)) continue;
      if (!rec.source) continue;
      rec.source.forEachFeature((f) => {
        out.push({ feature: olFeatureToGeoJson(f), layerId: id });
      });
    }
    return out;
  }

  private publishAnalysisResult(result: GeoJsonFeatureCollection, opts: AnalysisOptions, type: string): void {
    const id = opts.id ?? `analysis-${type}-${++this.analysisSeq}`;
    if (opts.addToMap) {
      this.addGeoJSON(result, { id, name: opts.name ?? `分析·${type}`, style: opts.style });
    }
    this.emit('analysis', { type, layerId: opts.addToMap ? id : undefined, data: result });
  }

 /** 缓冲区分析 */
  buffer(wkt: string, distance: number, opts: BufferOptions = {}): GeoJsonFeatureCollection {
    const geometry = parseGeometryInput(wkt);
    const result = analyzeBuffer(geometry, distance, opts);
    this.publishAnalysisResult(result, opts, 'buffer');
    opts.onSuccess?.(result);
    return result;
  }

 /** 圆选查询（radius 默认米） */
  queryByCircle(center: LngLat, radius: number, opts: SpatialQueryOptions = {}): GeoJsonFeature[] {
    const queryGeom = buildCircleGeometry(center, radius, opts);
    return this.collectGeoJsonFeatures(opts.layerIds)
      .filter(({ feature }) => featureIntersects(feature, queryGeom))
      .map(({ feature }) => feature);
  }

 /** 多边形查询（WKT 或 GeoJSON） */
  queryByPolygon(wkt: GeoJsonInput, opts: SpatialQueryOptions = {}): GeoJsonFeature[] {
    const queryGeom = parseGeometryInput(wkt);
    return this.collectGeoJsonFeatures(opts.layerIds)
      .filter(({ feature }) => featureIntersects(feature, queryGeom))
      .map(({ feature }) => feature);
  }

  private geometryOperation(
    op: 'clip' | 'intersect' | 'union' | 'difference',
    a: GeoJsonInput,
    b: GeoJsonInput,
    opts: GeometryOpOptions = {},
  ): GeoJsonFeatureCollection {
    const result = analyzeGeometryOp(op, parseGeometryInput(a), parseGeometryInput(b), { analysis: op });
    this.publishAnalysisResult(result, opts, op);
    opts.onSuccess?.(result);
    return result;
  }

 /** 几何裁剪（保留交区） */
  clip(a: GeoJsonInput, clipRegion: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return this.geometryOperation('clip', a, clipRegion, opts);
  }

 /** 布尔求交 */
  intersect(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return this.geometryOperation('intersect', a, b, opts);
  }

 /** 布尔求并 */
  union(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return this.geometryOperation('union', a, b, opts);
  }

 /** 布尔求差（a - b） */
  difference(a: GeoJsonInput, b: GeoJsonInput, opts: GeometryOpOptions = {}): GeoJsonFeatureCollection {
    return this.geometryOperation('difference', a, b, opts);
  }

 /** 最近要素 */
  nearestPoint(
    point: LngLat | string,
    features: GeoJsonFeatureCollection | readonly GeoJsonFeature[] | readonly string[],
    opts: NearestPointOptions = {},
  ): NearestPointResult | null {
    let center: LngLat;
    if (typeof point === 'string') {
      center = collectPositions(parseGeometryInput(point))[0] ?? [0, 0];
    } else {
      center = point;
    }
    let items: Array<{ feature: GeoJsonFeature; layerId?: string }> = [];
    if (Array.isArray(features) && features.length > 0 && typeof features[0] === 'string') {
      items = this.collectGeoJsonFeatures(features as readonly string[]);
    } else if (features && !Array.isArray(features) && (features as GeoJsonFeatureCollection).type === 'FeatureCollection') {
      items = (features as GeoJsonFeatureCollection).features.map((feature) => ({ feature }));
    } else if (Array.isArray(features)) {
      items = (features as readonly GeoJsonFeature[]).map((feature) => ({ feature }));
    }
    return findNearestFeature(center, items, opts);
  }

 // ---------- 地形/高程分析（D14–D18） ----------

  /** 注入业务高程数据源；传 null 恢复内置合成 DEM */
  setElevationProvider(sampler: ElevationSampler | null): void {
    this.elevation = sampler ?? createSyntheticElevation();
  }

  /** TerrainHost：解析 WKT / GeoJSON 几何（EPSG:4326） */
  parseGeometry(input: GeoJsonInput): GeoJsonGeometry {
    return parseGeometryInput(input);
  }

  /** TerrainHost：发布分析结果（按需上图、发 analysis 事件并写入图例） */
  publishTerrainResult(
    result: { features: GeoJsonFeatureCollection; legend: LegendItem[] },
    opts: TerrainAnalysisOptions,
    type: string,
  ): void {
    const id = opts.id ?? `analysis-${type}-${++this.analysisSeq}`;
    if (opts.addToMap) {
      this.addGeoJSON(result.features, {
        id,
        name: opts.name ?? `分析·${type}`,
        style: opts.style ?? terrainFeatureStyle(),
        autoFit: false,
      });
      const rec = this.records.get(id);
      if (rec) {
        rec.legend = result.legend;
        rec.def.legend = result.legend;
      }
    }
    this.emit('analysis', { type, layerId: opts.addToMap ? id : undefined, data: result.features });
  }

  /** D14 通视分析 */
  lineOfSight(from: LngLat, to: LngLat, opts: LineOfSightOptions = {}): Promise<LineOfSightResult> {
    return this.terrainApi.lineOfSight(from, to, opts);
  }

  /** D15 地形剖面 */
  profile(wkt: GeoJsonInput, opts: ProfileOptions = {}): Promise<ProfileResult> {
    return this.terrainApi.profile(wkt, opts);
  }

  /** D16 淹没模拟 */
  floodSimulate(wkt: GeoJsonInput, height: number, opts: FloodOptions = {}): Promise<FloodResult> {
    return this.terrainApi.floodSimulate(wkt, height, opts);
  }

  /** D17 坡度坡向 */
  slopeAspect(wkt: GeoJsonInput, opts: SlopeAspectOptions = {}): Promise<SlopeAspectResult> {
    return this.terrainApi.slopeAspect(wkt, opts);
  }

  /** D18 天际线分析 */
  skyline(lng: number, lat: number, opts: SkylineOptions = {}): Promise<SkylineResult> {
    return this.terrainApi.skyline(lng, lat, opts);
  }

 // ---------- 专题图 ----------

  /** 将热力/聚合/分级填色支持的多种点集转换为 OL 要素（EPSG:3857） */
  private pointsToOlFeatures(points: unknown, weightField?: string | ((p: Record<string, unknown>) => number)): Feature<Geometry>[] {
    let raw: unknown = points;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      raw = trimmed.startsWith('{') ? JSON.parse(trimmed) : trimmed;
    }
    const out: Feature<Geometry>[] = [];
    const pushPoint = (lng: number, lat: number, props: Record<string, unknown> = {}) => {
      const weight = typeof weightField === 'function'
        ? weightField(props)
        : weightField ? Number(props[weightField] ?? 1) : 1;
      const f = new Feature({ geometry: new Point(fromLonLat([lng, lat])), ...props });
      f.set('weight', Number.isFinite(weight) ? weight : 1);
      out.push(f);
    };
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (Array.isArray(item) && typeof item[0] === 'number' && typeof item[1] === 'number') {
          pushPoint(item[0], item[1], item.length > 2 ? { weight: Number(item[2]) } : {});
        } else if (item && typeof item === 'object' && (item as GeoJsonFeature).type === 'Feature') {
          const gj = item as GeoJsonFeature;
          if (gj.geometry?.type === 'Point' && Array.isArray(gj.geometry.coordinates)) {
            const c = gj.geometry.coordinates as number[];
            pushPoint(c[0], c[1], (gj.properties ?? {}) as Record<string, unknown>);
          }
        }
      }
    } else if (raw && typeof raw === 'object' && (raw as GeoJsonFeatureCollection).type === 'FeatureCollection') {
      return this.pointsToOlFeatures((raw as GeoJsonFeatureCollection).features, weightField);
    } else if (typeof raw === 'string') {
      // WKT 点集
      const g = parseGeometryInput(raw);
      return this.pointsToOlFeatures(toFeatureCollection([{ type: 'Feature', geometry: g, properties: {} }]), weightField);
    }
    return out;
  }

 /** 热力图 */
  addHeatmap(points: unknown, opts: HeatmapOptions = {}): LayerHandle {
    const id = String(opts.id ?? this.allocateLayerId('heatmap'));
    if (this.records.has(id)) throw new SdkError('INVALID_CONFIG', `图层 id 已存在：${id}`);
    const weight = (p: Record<string, unknown>) =>
      typeof opts.weightField === 'function' ? opts.weightField(p) : opts.weightField ? Number(p[opts.weightField] ?? 1) : 1;
    const features = this.pointsToOlFeatures(points, weight);
    const source = new VectorSource({ features });
    const layer = new HeatmapLayer({
      source,
      visible: opts.visible !== false,
      opacity: opts.opacity ?? 0.85,
      blur: opts.blur ?? 15,
      radius: opts.radius ?? 12,
      gradient: opts.gradient ? [...opts.gradient] : undefined,
      weight: 'weight',
      // OL10 HeatmapLayer 无 intensity 选项；通过 weight 权重与 radius/blur 近似表达
    });
    if (typeof opts.zIndex === 'number') layer.setZIndex(opts.zIndex);
    this.map.addLayer(layer);
    this.records.set(id, {
      layer, source, status: 'loaded',
      def: { id, name: opts.name ?? '热力图', type: 'heatmap', ...opts },
      legend: [{ label: opts.name ?? '热力密度', color: '#ef4444', shape: 'gradient', note: '低 → 高' }],
    });
    return this.handleFor(id);
  }

 /** 点聚合 */
  addCluster(points: unknown, opts: ClusterOptions = {}): LayerHandle {
    const id = String(opts.id ?? this.allocateLayerId('cluster'));
    if (this.records.has(id)) throw new SdkError('INVALID_CONFIG', `图层 id 已存在：${id}`);
    const source = this.pointsToOlFeatures(points);
    const clusterSource = new ClusterSource({
      distance: opts.distance ?? 50,
      minDistance: opts.minDistance,
      source: new VectorSource({ features: source }),
    });
    const baseRadius = opts.radius ?? 14;
    const clusterStyle = opts.style
      ? this.styleFunction(opts.style)
      : (feature: import('ol/Feature').FeatureLike) => {
          const members = feature.get('features') as Feature<Geometry>[] | undefined;
          const count = members?.length ?? 1;
          if (count > 1) {
            return toOlStyles({
              type: 'circle',
              circleRadius: Math.min(baseRadius + Math.floor(Math.log2(count)) * 2, 32),
              circleColor: opts.color ?? '#2563eb',
              circleStrokeColor: '#ffffff',
              circleStrokeWidth: 2,
              textField: String(count),
              textColor: opts.textColor ?? '#ffffff',
              textSize: 12,
              opacity: opts.opacity ?? 1,
            });
          }
          return toOlStyles({
            type: 'circle',
            circleRadius: 6,
            circleColor: opts.color ?? '#2563eb',
            circleStrokeColor: '#ffffff',
            circleStrokeWidth: 2,
            opacity: opts.opacity ?? 1,
          });
        };
    const layer = new VectorLayer({
      source: clusterSource as unknown as VectorSource,
      visible: opts.visible !== false,
      opacity: opts.opacity ?? 1,
      style: clusterStyle as StyleFn,
    });
    if (typeof opts.zIndex === 'number') layer.setZIndex(opts.zIndex);
    if (typeof opts.maxZoom === 'number') layer.setMaxZoom(opts.maxZoom);
    this.map.addLayer(layer);
    this.records.set(id, {
      layer, source: undefined, style: opts.style, status: 'loaded',
      def: { id, name: opts.name ?? '点聚合', type: 'cluster', ...opts },
      legend: [{ label: opts.name ?? '聚合点', color: opts.color ?? '#2563eb', shape: 'circle', note: `聚合半径 ${opts.distance ?? 50}px` }],
    });
    return this.handleFor(id);
  }

 /** 分级填色 */
  addChoropleth(geojson: unknown, valueField: string, opts: ChoroplethOptions = {}): LayerHandle & { legend: LegendItem[] } {
    const id = String(opts.id ?? this.allocateLayerId('choropleth'));
    if (this.records.has(id)) throw new SdkError('INVALID_CONFIG', `图层 id 已存在：${id}`);
    const features = readGeoJsonFeatures(geojson);
    const values = features
      .map((f) => Number(f.get(valueField)))
      .filter((v) => Number.isFinite(v))
      .sort((a, b) => a - b);
    const colors = opts.colors?.length ? [...opts.colors] : ['#eff3ff', '#bdd7e7', '#6baed6', '#3182bd', '#08519c'];
    const breaks = opts.breaks?.length
      ? [...opts.breaks].sort((a, b) => a - b)
      : (() => {
          const n = Math.max(1, opts.classes ?? colors.length);
          if (!values.length) return [];
          return Array.from({ length: n - 1 }, (_, i) => values[Math.min(values.length - 1, Math.floor((values.length * (i + 1)) / n))]);
        })();
    const thresholds = [...new Set(breaks.filter((v) => Number.isFinite(v)))];
    const legend: LegendItem[] = [];
    const boundaries = [Number.NEGATIVE_INFINITY, ...thresholds, Number.POSITIVE_INFINITY];
    for (let i = 0; i < boundaries.length - 1; i++) {
      const lo = boundaries[i], hi = boundaries[i + 1];
      legend.push({
        label: lo === Number.NEGATIVE_INFINITY ? `< ${hi}` : hi === Number.POSITIVE_INFINITY ? `≥ ${lo}` : `${lo} – ${hi}`,
        color: colors[Math.min(i, colors.length - 1)],
        shape: 'fill',
        range: [Number.isFinite(lo) ? lo : Number.NEGATIVE_INFINITY, Number.isFinite(hi) ? hi : Number.POSITIVE_INFINITY],
        note: opts.legendTitle,
      });
    }
    const ruleFn: StyleRuleFn = (feature) => {
      const raw = feature.properties?.[valueField];
      const v = Number(raw);
      let level = -1;
      if (Number.isFinite(v)) {
        level = thresholds.findIndex((t) => v < t);
        if (level === -1) level = thresholds.length;
      }
      const color = level < 0 ? (opts.noDataColor ?? '#e5e7eb') : colors[Math.min(level, colors.length - 1)];
      return {
        type: 'fill',
        fillColor: color,
        fillOutlineColor: opts.outlineColor ?? '#334155',
        opacity: opts.fillOpacity ?? 0.75,
      };
    };
    const handle = this.registerFeaturesLayer(features, {
      id: opts.id,
      name: opts.name ?? `分级填色·${valueField}`,
      visible: opts.visible,
      opacity: opts.opacity,
      zIndex: opts.zIndex,
      style: ruleFn,
    }, 'choropleth');
    const rec = this.records.get(handle.id);
    if (rec) { rec.legend = legend; rec.def.legend = legend; }
    opts.onSuccess?.({ id: handle.id, legend });
    return Object.assign(handle, { legend });
  }

  /** E4 网格统计：按米制 cellSize 在 bounds 内划分网格并聚合点 */
  addGridStat(bounds: Bounds, cellSize: number, data: ThematicPointInput, opts: GridStatOptions = {}): LayerHandle & { legend: LegendItem[] } {
    const id = String(opts.id ?? this.allocateLayerId('gridstat'));
    if (this.records.has(id)) throw new SdkError('INVALID_CONFIG', `图层 id 已存在：${id}`);
    const build = buildGridStatLayer([bounds[0], bounds[1], bounds[2], bounds[3]], cellSize, data, opts);
    const handle = this.registerFeaturesLayer(build.features, {
      id, name: opts.name ?? '网格统计', visible: opts.visible, opacity: opts.opacity,
      zIndex: opts.zIndex, style: build.style, autoFit: false,
    }, 'gridstat', false);
    const rec = this.records.get(handle.id);
    if (rec) { rec.legend = build.legend; rec.def.legend = build.legend; }
    opts.onSuccess?.({ id: handle.id, legend: build.legend, count: build.count, total: build.total });
    return Object.assign(handle, { legend: build.legend });
  }

  /** E5 六边形聚合：按米制 radius 聚合点并分级填色 */
  addHexbin(data: ThematicPointInput, opts: HexbinOptions = {}): LayerHandle & { legend: LegendItem[] } {
    const id = String(opts.id ?? this.allocateLayerId('hexbin'));
    if (this.records.has(id)) throw new SdkError('INVALID_CONFIG', `图层 id 已存在：${id}`);
    const build = buildHexbinLayer(data, opts);
    const handle = this.registerFeaturesLayer(build.features, {
      id, name: opts.name ?? '六边形聚合', visible: opts.visible, opacity: opts.opacity,
      zIndex: opts.zIndex, style: build.style, autoFit: false,
    }, 'hexbin', false);
    const rec = this.records.get(handle.id);
    if (rec) { rec.legend = build.legend; rec.def.legend = build.legend; }
    opts.onSuccess?.({ id: handle.id, legend: build.legend, count: build.count, total: build.total });
    return Object.assign(handle, { legend: build.legend });
  }

  /** E6 等值线/等值面：规则栅格 Marching Squares，生成色带、等值线与标注 */
  addIsoline(gridData: IsolineGridData, opts: IsolineOptions = {}): LayerHandle & { legend: LegendItem[] } {
    const id = String(opts.id ?? this.allocateLayerId('isoline'));
    if (this.records.has(id)) throw new SdkError('INVALID_CONFIG', `图层 id 已存在：${id}`);
    const build = buildIsolineFromGrid(gridData, opts);
    const handle = this.registerFeaturesLayer(build.features, {
      id, name: opts.name ?? '等值线', visible: opts.visible, opacity: opts.opacity,
      zIndex: opts.zIndex, style: build.style, autoFit: false,
    }, 'isoline', false);
    const rec = this.records.get(handle.id);
    if (rec) { rec.legend = build.legend; rec.def.legend = build.legend; }
    opts.onSuccess?.({ id: handle.id, legend: build.legend, count: build.count, total: build.total });
    return Object.assign(handle, { legend: build.legend });
  }

 // ---------- 弹窗 ----------

  private repositionPopup(rec: { el: HTMLElement; position: LngLat; opts: PopupOptions }): void {
    const px = this.map.getPixelFromCoordinate(fromLonLat(rec.position));
    if (!px) return;
    const [dx, dy] = rec.opts.offset ?? [0, -12];
    rec.el.style.left = `${px[0] + dx}px`;
    rec.el.style.top = `${px[1] + dy}px`;
  }

  private removePopup(id: string): void {
    const rec = this.popups.get(id);
    if (!rec) return;
    if (rec.closeOnClick) this.map.un('singleclick', rec.closeOnClick);
    rec.el.remove();
    this.popups.delete(id);
    this.emit('popupclose', { id });
  }

  addPopup(lngLat: LngLat, html: string, opts: PopupOptions = {}): PopupHandle {
    if (!opts.multiple) {
      for (const id of [...this.popups.keys()]) this.removePopup(id);
    }
    const id = `popup-${++this.popupSeq}`;
    const el = document.createElement('div');
    el.className = `wgs-popup ${opts.className ?? ''}`.trim();
    el.dataset.popupId = id;
    el.dataset.anchor = opts.anchor ?? 'bottom';
    el.style.maxWidth = `${opts.maxWidth ?? 280}px`;
    const body = document.createElement('div');
    body.className = 'wgs-popup-body';
    body.innerHTML = html;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'wgs-popup-close';
    close.setAttribute('aria-label', '关闭');
    close.innerHTML = '&times;';
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      this.removePopup(id);
    });
    el.append(close, body);
    (this.map.getOverlayContainerStopEvent() ?? this.map.getViewport())?.appendChild(el);

    const rec = { el, position: [...lngLat] as LngLat, opts, closeOnClick: undefined as ((e: unknown) => void) | undefined };
    this.popups.set(id, rec);
    this.repositionPopup(rec);
    if (opts.closeOnMapClick !== false) {
      rec.closeOnClick = (ev: unknown) => {
        const pixel = (ev as { pixel?: number[] }).pixel;
        if (pixel && el.contains(document.elementFromPoint(pixel[0], pixel[1]))) return;
        this.removePopup(id);
      };
      this.map.on('singleclick', rec.closeOnClick);
    }
    return {
      id,
      remove: () => this.removePopup(id),
      update: (nextHtml: string) => { body.innerHTML = nextHtml; },
      setPosition: (next: LngLat) => {
        rec.position = [...next] as LngLat;
        this.repositionPopup(rec);
      },
    };
  }

 // ---------- 鹰眼 / 旋转 ----------

  overviewMap(opts: { enabled?: boolean; collapsed?: boolean; collapsible?: boolean; size?: [number, number] } = {}): HTMLElement | null {
    if (this.overviewControl) {
      this.map.removeControl(this.overviewControl);
      this.overviewControl = null;
    }
    this.overviewHost?.remove();
    this.overviewHost = null;
    if (opts.enabled === false) return null;
    const layers: BaseLayer[] = [];
    this.map.getLayers().forEach((l) => {
      if (l instanceof TileLayer && l.getSource()) {
        layers.push(new TileLayer({
          source: l.getSource(),
          opacity: l.getOpacity(),
          visible: l.getVisible(),
        }));
      } else if (l instanceof Graticule) {
        layers.push(new Graticule({
          strokeStyle: new Stroke({ color: 'rgba(100, 116, 139, 0.28)', width: 1 }),
          showLabels: false,
          targetSize: 130,
        }));
      }
    });
    const container = document.createElement('div');
    container.className = 'wgs-overview';
    if (opts.size) {
      container.style.width = `${opts.size[0]}px`;
      container.style.height = `${opts.size[1]}px`;
    }
    const control = new OverviewMapControl({
      target: container,
      collapsed: opts.collapsed ?? false,
      collapsible: opts.collapsible ?? true,
      layers,
      rotateWithView: true,
      tipLabel: '鹰眼图',
    });
    this.overviewControl = control;
    this.overviewHost = container;
    this.map.addControl(control);
    this.map.getViewport()?.appendChild(container);
    return container;
  }

 // ---------- 视图历史 / 锁定 / 漫游 / 定位增强 ----------

  viewHistory(): ViewHistoryHandle { return this.location.viewHistory(); }
  lockView(opts: LockViewOptions = {}): { locked: boolean; unlock(): void } { return this.location.lockView(opts); }
  unlockView(): void { this.location.unlockView(); }
  animateAlong(path: unknown, opts: AnimateAlongOptions = {}): AnimateAlongHandle {
    return this.location.animateAlong(path, opts);
  }
  showLocation(lng: number, lat: number, opts?: ShowLocationOptions): ShowLocationHandle {
    return this.location.showLocation(lng, lat, opts);
  }
  setLocateStyle(style: LocateStyleSpec): void { this.location.setLocateStyle(style); }
  trackLocation(opts?: TrackLocationOptions): { stop(): void } { return this.location.trackLocation(opts); }
  stopTracking(): void { this.location.stopTracking(); }
  followLocation(enabled: boolean, opts?: FollowLocationOptions): void {
    this.location.followLocation(enabled, opts);
  }
  getCurrentPosition(opts?: CurrentPositionOptions): Promise<LngLat> {
    return this.location.getCurrentPosition(opts);
  }
  addressToCoord(address: string, opts?: GeocodeOptions): Promise<LngLat[]> {
    return this.location.addressToCoord(address, opts);
  }
  coordToAddress(lng: number, lat: number, opts?: ReverseGeocodeOptions): Promise<string> {
    return this.location.coordToAddress(lng, lat, opts);
  }

  /** 视图旋转，angle 单位为度 */
  rotateView(angle: number, opts: { duration?: number; onComplete?: () => void } = {}): void {
    this.view.animate(
      { rotation: (Number(angle) * Math.PI) / 180, duration: opts.duration ?? 300 },
      () => opts.onComplete?.(),
    );
  }

  resetRotation(opts: { duration?: number; onComplete?: () => void } = {}): void {
    this.rotateView(0, opts);
  }

 // ---------- 数据反导与状态序列化 ----------

  toGeoJSON(layerId: string): Record<string, unknown> {
    const rec = this.records.get(layerId);
    if (!rec?.source) {
      throw new SdkError('INVALID_CONFIG', `图层不存在或不是矢量图层：${layerId}`);
    }
    const features = rec.source.getFeatures();
    return new GeoJSONFormat().writeFeaturesObject(features, {
      featureProjection: this.view.getProjection(),
      dataProjection: 'EPSG:4326',
    }) as unknown as Record<string, unknown>;
  }

 /** 要素转 WKT：传要素 ID 返回字符串，传图层 ID 返回该层全部要素的 WKT 数组 */
  toWkt(id: string): string | string[] | null {
    const format = new WKTFormat();
    const writeOpts = { featureProjection: this.view.getProjection(), dataProjection: 'EPSG:4326' };
    for (const [layerId, rec] of this.records) {
      if (!rec.source) continue;
      const clean = (wkt: string) => wkt.replace(/-?\d+\.\d{8,}/g, (m) => String(Number(Number(m).toFixed(8))));
      if (layerId === id) {
        return rec.source.getFeatures()
          .map((f) => f.getGeometry() ? clean(format.writeGeometry(f.getGeometry()!, writeOpts)) : '')
          .filter(Boolean);
      }
      const feature = rec.source.getFeatureById(id);
      if (feature?.getGeometry()) return clean(format.writeGeometry(feature.getGeometry()!, writeOpts));
    }
    return null;
  }

 /** 图层导出 KML 字符串 */
  toKml(layerId: string, opts: { filename?: string; autoDownload?: boolean } = {}): string {
    const rec = this.records.get(layerId);
    if (!rec?.source) {
      throw new SdkError('INVALID_CONFIG', `图层不存在或不是矢量图层：${layerId}`);
    }
    const features = rec.source.getFeatures();
    const kml = new KMLFormat().writeFeatures(features, {
      featureProjection: this.view.getProjection(),
      dataProjection: 'EPSG:4326',
    });
    if (opts.autoDownload && typeof document !== 'undefined') {
      const blob = new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' });
      this.downloadBlob(blob, opts.filename ?? `${layerId}.kml`);
    }
    return kml;
  }

 /** 按地理范围取要素（properties 中附带 layerId 便于溯源） */
  getFeaturesInExtent(
    bounds: Bounds,
    opts: { layerIds?: readonly string[] } = {},
  ): GeoJsonFeature<Record<string, unknown> & { layerId?: string }>[] {
    const extent = transformExtent(bounds, 'EPSG:4326', 'EPSG:3857');
    const allowed = opts.layerIds ? new Set(opts.layerIds) : null;
    const out: GeoJsonFeature<Record<string, unknown> & { layerId?: string }>[] = [];
    for (const [id, rec] of this.records) {
      if (!rec.source || (allowed && !allowed.has(id))) continue;
      rec.source.forEachFeatureInExtent(extent, (f) => {
        const gj = olFeatureToGeoJson(f);
        out.push({ ...gj, properties: { ...(gj.properties ?? {}), layerId: id } });
      });
    }
    return out;
  }

  serializeState(): MapStateSnapshot {
    return {
      ...this.getViewState(),
      layers: Array.from(this.records.entries()).map(([id, rec]) => ({
        id,
        visible: rec.layer.getVisible(),
        opacity: rec.layer.getOpacity(),
        zIndex: rec.layer.getZIndex() ?? 0,
      })),
    };
  }

  restoreState(state: MapStateSnapshot): void {
    if (!state) throw new SdkError('INVALID_CONFIG', 'restoreState 需要状态快照对象');
    if (Array.isArray(state.center) && state.center.length === 2) {
      this.view.setCenter(fromLonLat(state.center));
    }
    if (typeof state.zoom === 'number') this.view.setZoom(state.zoom);
    if (typeof state.rotation === 'number') this.view.setRotation(state.rotation);
    for (const item of state.layers ?? []) {
      const rec = this.records.get(item.id);
      if (!rec) continue;
      if (typeof item.visible === 'boolean') {
        rec.layer.setVisible(item.visible);
        rec.def.visible = item.visible;
      }
      if (typeof item.opacity === 'number') {
        rec.layer.setOpacity(item.opacity);
        rec.def.opacity = item.opacity;
      }
      if (typeof item.zIndex === 'number') {
        rec.layer.setZIndex(item.zIndex);
        rec.def.zIndex = item.zIndex;
      }
    }
    this.emit('layer:change', { action: 'restore' });
    this.map.render();
  }

  // ---------- 编排与导出 ----------

  addBookmark(name: string): void {
    this.bookmarks.set(name, {
      center: toLonLat(this.view.getCenter() ?? [0, 0]) as LngLat,
      zoom: this.view.getZoom() ?? 10,
    });
  }

  gotoBookmark(name: string): void {
    const b = this.bookmarks.get(name);
    if (b) this.flyTo(b.center, { zoom: b.zoom });
  }

  blinkCompare(layerA: string, layerB: string, interval = 1000): BlinkController {
    this.stopBlink();
    const recA = this.records.get(layerA);
    const recB = this.records.get(layerB);
    if (!recA || !recB) {
      throw new SdkError('INVALID_CONFIG', `闪烁对比图层不存在：${layerA} / ${layerB}`);
    }
    const original = [recA, recB].map((r) => ({ layer: r.layer, visible: r.layer.getVisible() }));
    let showA = true;
    const timer = window.setInterval(() => {
      showA = !showA;
      recA.layer.setVisible(showA);
      recB.layer.setVisible(!showA);
    }, interval);
    const controller: BlinkController = {
      id: `blink-${layerA}-${layerB}`,
      stop: () => this.stopBlink(),
      remove: () => this.stopBlink(),
    };
    this.blink = { timer, controller, original };
    return controller;
  }

  stopBlink(): void {
    if (!this.blink) return;
    window.clearInterval(this.blink.timer);
    this.blink.original.forEach(({ layer, visible }) => layer.setVisible(visible));
    this.blink = null;
  }

 /** 卷帘对比：通过图层级 prerender/postrender 裁剪两个图层，附带可拖拽分割线 */
  swipeCompare(layerA: string, layerB: string, opts: SwipeOptions = {}): SwipeController {
    this.stopSwipe();
    const recA = this.records.get(layerA);
    const recB = this.records.get(layerB);
    if (!recA || !recB) {
      const err = new SdkError('INVALID_CONFIG', `卷帘对比图层不存在：${layerA} / ${layerB}`);
      opts.onError?.(err);
      throw err;
    }
    if (layerA === layerB) {
      const err = new SdkError('INVALID_CONFIG', '卷帘对比需要两个不同的图层');
      opts.onError?.(err);
      throw err;
    }
    const orientation = opts.orientation ?? 'vertical';
    const position = Math.max(0, Math.min(100, opts.position ?? 50));
    const original = [recA, recB].map((r) => ({
      layer: r.layer,
      visible: r.layer.getVisible(),
      zIndex: r.layer.getZIndex(),
    }));
    recA.layer.setVisible(true);
    recB.layer.setVisible(true);
    if (opts.bringToFront !== false) {
      recA.layer.setZIndex(900);
      recB.layer.setZIndex(901);
    }

    const state: SwipeState = {
      layerAId: layerA,
      layerBId: layerB,
      layerA: recA.layer,
      layerB: recB.layer,
      position,
      orientation,
      divider: null,
      original,
      clipA: () => {},
      clipB: () => {},
      restore: () => {},
      listeners: new Map(),
      controller: undefined as unknown as SwipeController,
    };

    // OL 10 的 precompose/postcompose 是地图级事件（由 Composite 渲染器派发），
    // 图层级裁剪必须使用 prerender/postrender，其 context 为图层自身画布（设备像素坐标）。
    const makeClip = (side: 'A' | 'B') => (e: RenderClipEvent) => {
      const ctx = e.context;
      const size = this.map.getSize() ?? [0, 0];
      const pixelRatio = e.frameState?.pixelRatio ?? 1;
      const width = size[0] * pixelRatio;
      const height = size[1] * pixelRatio;
      const ratio = state.position / 100;
      const splitX = width * ratio;
      const splitY = height * ratio;
      ctx.save();
      ctx.beginPath();
      if (state.orientation === 'vertical') {
        if (side === 'A') ctx.rect(0, 0, splitX, height);
        else ctx.rect(splitX, 0, Math.max(0, width - splitX), height);
      } else {
        if (side === 'A') ctx.rect(0, 0, width, splitY);
        else ctx.rect(0, splitY, width, Math.max(0, height - splitY));
      }
      ctx.clip();
    };
    state.clipA = makeClip('A');
    state.clipB = makeClip('B');
    state.restore = (e) => e.context.restore();
    const renderA = state.layerA as unknown as RenderableLayer;
    const renderB = state.layerB as unknown as RenderableLayer;
    renderA.on('prerender', state.clipA);
    renderA.on('postrender', state.restore);
    renderB.on('prerender', state.clipB);
    renderB.on('postrender', state.restore);

    const emitState = (payload: Record<string, unknown>) => {
      state.listeners.forEach((cbs) => cbs.forEach((cb) => cb(payload)));
      this.emit('swipechange', { layerA, layerB, ...payload });
    };

    const controller: SwipeController = {
      id: `swipe-${layerA}-${layerB}`,
      setPosition: (next) => {
        state.position = Math.max(0, Math.min(100, Number(next) || 0));
        this.layoutSwipeDivider(state);
        this.map.render();
        emitState({ position: state.position, orientation: state.orientation, active: true });
      },
      getPosition: () => state.position,
      stop: () => this.stopSwipe(),
      remove: () => this.stopSwipe(),
      on: (event, cb) => {
        if (!state.listeners.has(event)) state.listeners.set(event, new Set());
        state.listeners.get(event)!.add(cb);
      },
      off: (event, cb) => state.listeners.get(event)?.delete(cb),
    };
    state.controller = controller;
    this.swipe = state;

    if (opts.divider !== false) {
      const viewport = this.map.getViewport();
      if (viewport) {
        const divider = document.createElement('div');
        divider.className = `wgs-swipe-divider wgs-swipe-${orientation}`;
        divider.dataset.role = 'swipe-divider';
        divider.innerHTML = '<span class="wgs-swipe-handle"></span>'
          + (opts.labelA ? `<span class="wgs-swipe-label wgs-swipe-label-a">${opts.labelA}</span>` : '')
          + (opts.labelB ? `<span class="wgs-swipe-label wgs-swipe-label-b">${opts.labelB}</span>` : '');
        let dragging = false;
        const onMove = (ev: PointerEvent) => {
          if (!dragging) return;
          ev.preventDefault();
          const rect = viewport.getBoundingClientRect();
          const pct = orientation === 'vertical'
            ? ((ev.clientX - rect.left) / rect.width) * 100
            : ((ev.clientY - rect.top) / rect.height) * 100;
          controller.setPosition(pct);
        };
        const endDrag = () => {
          if (!dragging) return;
          dragging = false;
          divider.classList.remove('is-dragging');
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', endDrag);
          window.removeEventListener('pointercancel', endDrag);
        };
        divider.addEventListener('pointerdown', (e) => {
          dragging = true;
          divider.classList.add('is-dragging');
          e.preventDefault();
          e.stopPropagation();
          try { divider.setPointerCapture(e.pointerId); } catch { /* 捕获失败时依赖 window 监听 */ }
          window.addEventListener('pointermove', onMove, { passive: false });
          window.addEventListener('pointerup', endDrag);
          window.addEventListener('pointercancel', endDrag);
        });
        state.cleanup = endDrag;
        viewport.appendChild(divider);
        state.divider = divider;
        this.layoutSwipeDivider(state);
      }
    }
    this.map.render();
    emitState({ position: state.position, orientation, active: true });
    opts.onSuccess?.(controller);
    return controller;
  }

  private layoutSwipeDivider(state: SwipeState): void {
    if (!state.divider) return;
    if (state.orientation === 'vertical') state.divider.style.left = `${state.position}%`;
    else state.divider.style.top = `${state.position}%`;
  }

 // ---------- 容器级编排 ----------

 /** 分屏 / 多窗格布局 */
  multiPaneLayout(config: MultiPaneConfig): MultiPaneHandle {
    return createMultiPaneLayout(this, config);
  }

 /** 多图视图联动 */
  syncMaps(maps: unknown[], opts?: SyncMapsOptions): SyncMapsHandle {
    return createSyncMaps(maps, opts);
  }

 /** 差异高亮（图层 A 与图层 B） */
  differenceHighlight(
    geoA: unknown,
    geoB: unknown,
    opts?: DifferenceHighlightOptions,
  ): DifferenceHighlightHandle {
    return createDifferenceHighlight(this, geoA, geoB, opts);
  }

 /** 画中画 */
  insetMap(bounds: Bounds, opts: InsetMapOptions = {}): InsetMapHandle {
    return createInsetMap(this, bounds, opts);
  }

 /** 放大镜 */
  magnifier(lng: number, lat: number, factor: number, opts: MagnifierOptions = {}): MagnifierHandle {
    return createMagnifier(this, lng, lat, factor, opts);
  }

 /** 响应式自适应 */
  responsiveLayout(): ResponsiveLayoutHandle {
    return createResponsiveLayout(this);
  }

  stopSwipe(): void {
    const state = this.swipe;
    if (!state) return;
    this.swipe = null;
    state.cleanup?.();
    const renderA = state.layerA as unknown as RenderableLayer;
    const renderB = state.layerB as unknown as RenderableLayer;
    renderA.un('prerender', state.clipA);
    renderA.un('postrender', state.restore);
    renderB.un('prerender', state.clipB);
    renderB.un('postrender', state.restore);
    state.divider?.remove();
    state.original.forEach(({ layer, visible, zIndex }) => {
      layer.setVisible(visible);
      layer.setZIndex(zIndex ?? 0);
    });
    state.listeners.forEach((cbs) => cbs.forEach((cb) => cb({ active: false })));
    this.emit('swipechange', { layerA: state.layerAId, layerB: state.layerBId, active: false });
    this.map.render();
  }

 // ---------- 时间轴与时空 ----------

 /** 创建时间轴组件（DOM + 控制器），含帧管理、播放控制与图层绑定 */
  createTimeline(opts: TimelineOptions = {}): TimelineController {
    return createTimelineController(this, opts);
  }

 /** 多时相服务 */
  addTimeSeriesService(config: TimeSeriesServiceConfig): TimeSeriesServiceHandle {
    return createTimeSeriesService(this, config);
  }

 /** 移动要素 */
  addMovingFeature(track: unknown, opts: MovingFeatureOptions = {}): MovingFeatureHandle {
    return createTrajectory(this, track, opts, false);
  }

 /** 轨迹回放（轨迹线 + 移动点 + 时间轴控制） */
  addTrajectoryPlayback(track: unknown, opts: TrajectoryPlaybackOptions = {}): MovingFeatureHandle {
    return createTrajectory(this, track, opts, true);
  }

 /** 导出时间轴帧序列 */
  exportTimelineFrames(opts: ExportFramesOptions = {}): Promise<Blob[]> {
    return exportFrames(this, opts);
  }

  fullscreen(): void {
    const target = this.map.getTargetElement();
    if (!target) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else target.requestFullscreen?.();
  }

 /** 将地图画布导出为 Blob，opts.autoDownload=false 可仅取 Blob */
  exportImage(opts: {
    filename?: string;
    format?: 'image/png' | 'image/jpeg';
    quality?: number;
    autoDownload?: boolean;
  } = {}): Promise<Blob> {
    return this.renderCanvasBlob(opts.format ?? 'image/png', opts.quality ?? 0.92).then((blob) => {
      if (opts.autoDownload !== false) this.downloadBlob(blob, opts.filename ?? `map.${opts.format === 'image/jpeg' ? 'jpg' : 'png'}`);
      return blob;
    });
  }

 /** 导出 PDF：零重依赖，将当前地图画布封装为单页 PDF */
  async exportPdf(opts: {
    filename?: string;
    title?: string;
    width?: number;
    height?: number;
    quality?: number;
    autoDownload?: boolean;
  } = {}): Promise<Blob> {
    const jpegBlob = await this.renderCanvasBlob('image/jpeg', opts.quality ?? 0.9);
    const dataUrl = await this.blobToDataUrl(jpegBlob);
    const pdf = jpegToPdf(dataUrl, { title: opts.title, width: opts.width, height: opts.height });
    if (opts.autoDownload !== false) this.downloadBlob(pdf, opts.filename ?? 'map.pdf');
    return pdf;
  }

  private renderCanvasBlob(type: 'image/png' | 'image/jpeg', quality?: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const grab = () => {
        if (settled) return;
        settled = true;
        let canvas = this.map.getViewport()?.querySelector<HTMLCanvasElement>('canvas');
        if (!canvas && typeof document !== 'undefined') {
          // 无 Canvas 的宿主环境（SSR / happy-dom）降级为空白画布，避免导出挂起
          const [w, h] = this.map.getSize() ?? [800, 600];
          canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) { ctx.fillStyle = '#f1f5f9'; ctx.fillRect(0, 0, w, h); }
        }
        if (!canvas || typeof canvas.toBlob !== 'function') {
          reject(new SdkError('SERVICE_LOAD_FAILED', '无法获取地图画布'));
          return;
        }
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new SdkError('SERVICE_LOAD_FAILED', '画布导出失败，可能存在跨域瓦片'));
        }, type, quality);
      };
      this.map.once('rendercomplete', grab);
      try { this.map.renderSync(); } catch { /* 无 Canvas 环境下由兜底定时器接管 */ }
      // 无 Canvas/无头环境下 rendercomplete 可能永不触发，短超时兜底
      setTimeout(grab, 60);
    });
  }

  private blobToDataUrl(blob: Blob): Promise<string> {
    if (typeof FileReader !== 'undefined') {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new SdkError('SERVICE_LOAD_FAILED', '画布转换失败'));
        reader.readAsDataURL(blob);
      });
    }
    return blob.arrayBuffer().then((buf) => {
      let binary = '';
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      return `data:${blob.type || 'image/jpeg'};base64,${btoa(binary)}`;
    });
  }

  private downloadBlob(blob: Blob, filename: string): void {
    if (typeof URL.createObjectURL !== 'function' || typeof document.createElement !== 'function') return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  printMap(): void {
    window.print();
  }

  /** 视图辅助：当前中心点与缩放（供状态栏） */
  getViewState(): { center: LngLat; zoom: number; scale: number; resolution: number; rotation: number } {
    const center = toLonLat(this.view.getCenter() ?? [0, 0]) as LngLat;
    const zoom = this.view.getZoom() ?? 0;
    const resolution = this.view.getResolution() ?? 1;
    const mpp = resolution * Math.cos((center[1] * Math.PI) / 180) * 0.28; // 近似米/像素（3857 投影）
    return { center, zoom, scale: mpp * 96, resolution, rotation: (this.view.getRotation() * 180) / Math.PI };
  }

  /** 当前地图可视范围（EPSG:4326），取四角投影后的最小外包框 */
  getBounds(): Bounds {
    const ext = this.view.calculateExtent(this.map.getSize());
    const corners = [
      toLonLat([ext[0], ext[1]]),
      toLonLat([ext[2], ext[1]]),
      toLonLat([ext[2], ext[3]]),
      toLonLat([ext[0], ext[3]]),
    ];
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  private clearDraw(): void {
    if (this.drawInteraction) {
      this.map.removeInteraction(this.drawInteraction);
      this.drawInteraction = null;
    }
  }

 // ---------- 三维扩展（按需加载 Three.js 独立包） ----------
  async initThreeScene(opts?: ThreeSceneOptions): Promise<ThreeSceneHandle> {
    return (await this.getThree()).initThreeScene(opts);
  }

  async addThreeModel(url: string, pos: ThreePosition, opts?: ThreeModelOptions): Promise<ThreeObjectHandle> {
    return (await this.getThree()).addThreeModel(url, pos, opts);
  }

  async addThreePrimitive(pos: ThreePosition, opts?: ThreePrimitiveOptions): Promise<ThreeObjectHandle> {
    return (await this.getThree()).addThreePrimitive(pos, opts);
  }

  async syncCameraWithMap(): Promise<void> {
    await (await this.getThree()).syncCameraWithMap();
  }

  async addPointCloud(url: string, opts?: PointCloudOptions): Promise<ThreeObjectHandle> {
    return (await this.getThree()).addPointCloud(url, opts);
  }

  async addPointCloudStyle(opts?: PointCloudStyleOptions): Promise<void> {
    (await this.getThree()).addPointCloudStyle(opts);
  }

  async addParticleEffect(type: ParticleEffectType, opts?: ParticleOptions): Promise<ThreeObjectHandle> {
    return (await this.getThree()).addParticleEffect(type, opts);
  }

  async addTubeFlow(wkt: string, opts?: TubeFlowOptions): Promise<ThreeObjectHandle> {
    return (await this.getThree()).addTubeFlow(wkt, opts);
  }

  async addClippingPlane(opts?: ClippingPlaneOptions): Promise<{ id: string; setEnabled(enabled: boolean): void; remove(): void }> {
    return (await this.getThree()).addClippingPlane(opts);
  }

  async addModelAnimation(
    modelId: string,
    clip?: string | number | { clip?: string | number; loop?: boolean; speed?: number; play?: boolean },
  ): Promise<{ id: string; play(): void; pause(): void; stop(): void }> {
    const opts = typeof clip === 'object' && clip !== null ? clip : { clip };
    return (await this.getThree()).addModelAnimation(modelId, opts);
  }

  async addInstancedMesh(
    positions: ThreePosition[],
    geom?: ThreePrimitiveOptions | InstancedMeshOptions,
    opts?: InstancedMeshOptions,
  ): Promise<ThreeObjectHandle> {
    const merged = geom && 'shape' in geom
      ? { shape: geom.shape, size: geom.size, color: geom.color, opacity: geom.opacity, ...opts }
      : opts;
    return (await this.getThree()).addInstancedMesh(positions, merged as InstancedMeshOptions);
  }

  async addShaderMaterial(targetId: string, shader: ShaderMaterialOptions): Promise<void> {
    (await this.getThree()).addShaderMaterial(targetId, shader);
  }

  async addPostProcess(effect: PostProcessEffect, opts?: PostProcessOptions): Promise<{ id: string; remove(): void }> {
    return (await this.getThree()).addPostProcess(effect, opts);
  }

  async pickThreeObject(pixel: [number, number]): Promise<PickedThreeObject | null> {
    return (await this.getThree()).pickThreeObject(pixel);
  }

  async disposeThreeScene(id?: string): Promise<void> {
    if (!this.threeExt) return;
    (await this.getThree()).disposeThreeScene(id);
    if (!id) { this.threeExt = null; }
  }

 // ---------- 大数据可视化（按需加载 deck.gl 独立包） ----------
  private async getDeck(): Promise<DeckLayerExtension> {
    if (!this.deckExt) {
      const Ctor = resolveOptionalExtension<new (host: unknown) => DeckLayerExtension>('deck-layer');
      if (!Ctor) {
        throw new SdkError(
          'CAPABILITY_UNSUPPORTED',
          'deck.gl 大数据扩展未安装；请先 npm i @deck.gl/core @deck.gl/layers @deck.gl/geo-layers @deck.gl/aggregation-layers 并 import "webgis-sdk/three"。',
          { context: { extension: 'deck-layer', entry: 'webgis-sdk/three' } },
        );
      }
      this.deckExt = new Ctor(this);
    }
    return this.deckExt;
  }

  async initDeckLayer(opts?: DeckLayerOptions): Promise<DeckLayerHandle> {
    return (await this.getDeck()).initDeckLayer(this.map, opts);
  }

  async addScatterplotLayer(data: DeckDataInput, opts?: Record<string, unknown>): Promise<string> {
    return (await this.getDeck()).addScatterplotLayer(data, opts);
  }

  async addArcLayer(data: DeckDataInput, opts?: Record<string, unknown>): Promise<string> {
    return (await this.getDeck()).addArcLayer(data, opts);
  }

  async addLineLayer(data: DeckDataInput, opts?: Record<string, unknown>): Promise<string> {
    return (await this.getDeck()).addLineLayer(data, opts);
  }

  async addPolygonLayer(data: DeckDataInput, opts?: Record<string, unknown>): Promise<string> {
    return (await this.getDeck()).addPolygonLayer(data, opts);
  }

  async addIconLayer(data: DeckDataInput, opts?: Record<string, unknown>): Promise<string> {
    return (await this.getDeck()).addIconLayer(data, opts);
  }

  async addTextLayer(data: DeckDataInput, opts?: Record<string, unknown>): Promise<string> {
    return (await this.getDeck()).addTextLayer(data, opts);
  }

  async addPathLayer(data: DeckDataInput, opts?: Record<string, unknown>): Promise<string> {
    return (await this.getDeck()).addPathLayer(data, opts);
  }

  async addTripLayer(data: DeckDataInput, opts?: Record<string, unknown>): Promise<string> {
    return (await this.getDeck()).addTripLayer(data, opts);
  }

  async addGeoJsonLayer(data: DeckDataInput, opts?: Record<string, unknown>): Promise<string> {
    return (await this.getDeck()).addGeoJsonLayer(data, opts);
  }

  async addTileLayer(url: string, opts?: Record<string, unknown>): Promise<string> {
    return (await this.getDeck()).addTileLayer(url, opts);
  }

  async addL7Layer(type: L7LayerOptions['type'], data: DeckDataInput, opts?: Record<string, unknown>): Promise<string> {
    return (await this.getDeck()).addL7Layer(type, data, opts);
  }

  async setLayerPickable(id: string, pickable: boolean): Promise<void> {
    (await this.getDeck()).setLayerPickable(id, pickable);
  }

  async onLayerHover(id: string, cb: (info: DeckPickInfo) => void): Promise<() => void> {
    return (await this.getDeck()).onLayerHover(id, cb as never);
  }

  async onLayerClick(id: string, cb: (info: DeckPickInfo) => void): Promise<() => void> {
    return (await this.getDeck()).onLayerClick(id, cb as never);
  }

  async updateLayerData(id: string, data: DeckDataInput): Promise<void> {
    (await this.getDeck()).updateLayerData(id, data);
  }

  async disposeDeckLayer(): Promise<void> {
    if (!this.deckExt) return;
    (await this.getDeck()).disposeDeckLayer();
    this.deckExt = null;
  }

 // ---------- 其余服务 ----------
  addWcs(url: string, coverage: string, opts?: WcsOptions): ServiceLayerHandle {
    return this.getServices().addWcs(url, coverage, opts);
  }

  addWps(url: string, processId: string, opts?: WpsExecuteOptions): WpsHandle {
    return this.getServices().addWps(url, processId, opts);
  }

  addCsw(url: string, query: CswQuery, opts?: ServiceFetchOptions): Promise<CswResult> {
    return this.getServices().addCsw(url, query, opts);
  }

  addMvt(url: string, style: string | Record<string, unknown>, opts?: MvtOptions): Promise<ServiceLayerHandle> {
    return this.getServices().addMvt(url, style, opts);
  }

  addTms(url: string, opts?: TmsOptions): ServiceLayerHandle {
    return this.getServices().addTms(url, opts);
  }

  addArcgisRest(url: string, opts?: ArcgisRestOptions): ServiceLayerHandle {
    return this.getServices().addArcgisRest(url, opts);
  }

  addPmtiles(url: string, opts?: PmtilesOptions): Promise<ServiceLayerHandle> {
    return this.getServices().addPmtiles(url, opts);
  }

  addTileJson(url: string, opts?: TileJsonOptions): ServiceLayerHandle {
    return this.getServices().addTileJson(url, opts);
  }

  addOgcApiFeatures(url: string, collection: string, opts?: OgcApiOptions): ServiceLayerHandle {
    return this.getServices().addOgcApiFeatures(url, collection, opts);
  }

  addOgcApiTiles(url: string, opts?: OgcApiOptions): ServiceLayerHandle {
    return this.getServices().addOgcApiTiles(url, opts);
  }

  addOgcApiMaps(url: string, opts?: OgcApiOptions): ServiceLayerHandle {
    return this.getServices().addOgcApiMaps(url, opts);
  }

  addOgcApiCoverages(url: string, coverage: string, opts?: OgcApiOptions): ServiceLayerHandle {
    return this.getServices().addOgcApiCoverages(url, coverage, opts);
  }

  add3dTiles(url: string, opts?: Record<string, unknown>): ServiceCapabilityInfo {
    return this.getServices().add3dTiles(url, opts);
  }

  addI3s(url: string, opts?: Record<string, unknown>): ServiceCapabilityInfo {
    return this.getServices().addI3s(url, opts);
  }

  addTerrain(url: string, opts?: TerrainOptions): ServiceCapabilityInfo {
    return this.getServices().addTerrain(url, opts);
  }

  addServiceBatch(list: readonly ServiceBatchItem[], opts?: ServiceBatchOptions): Promise<ServiceBatchResult> {
    return this.getServices().addServiceBatch(list, opts);
  }

  // ---------- 纹理贴图与动态效果 ----------
  addPatternFill(wkt: string, imgUrl: string, opts?: PatternFillOptions): EffectHandle {
    return this.getEffects().addPatternFill(wkt, imgUrl, opts);
  }

  addWktImageTrack(wkt: string, imgUrl: string, opts?: ImageTrackOptions): EffectHandle {
    return this.getEffects().addWktImageTrack(wkt, imgUrl, opts);
  }

  addImageOverlay(bounds: Bounds, imgUrl: string, opts?: ImageOverlayOptions): EffectHandle {
    return this.getEffects().addImageOverlay(bounds, imgUrl, opts);
  }

  addWktImage(wkt: string, imgUrl: string, opts?: WktImageOptions): WktImageHandle {
    return this.getEffects().addWktImage(wkt, imgUrl, opts);
  }

  addMarkerIcon(lng: number, lat: number, iconUrl: string, opts?: MarkerIconOptions): EffectHandle {
    return this.getEffects().addMarkerIcon(lng, lat, iconUrl, opts);
  }

  addSpriteAnimation(lng: number, lat: number, frames: string[], opts?: SpriteAnimationOptions): EffectHandle {
    return this.getEffects().addSpriteAnimation(lng, lat, frames, opts);
  }

  addVideoOverlay(bounds: Bounds, videoUrl: string, opts?: VideoOverlayOptions): EffectHandle {
    return this.getEffects().addVideoOverlay(bounds, videoUrl, opts);
  }

  addFlowLine(wkt: string, opts?: FlowLineOptions): EffectHandle {
    return this.getEffects().addFlowLine(wkt, opts);
  }

  addPulsePoint(lng: number, lat: number, opts?: PulsePointOptions): EffectHandle {
    return this.getEffects().addPulsePoint(lng, lat, opts);
  }

  addFlyLine(from: LngLat, to: LngLat, opts?: FlyLineOptions): EffectHandle {
    return this.getEffects().addFlyLine(from, to, opts);
  }

  addRadarScan(lng: number, lat: number, opts?: RadarScanOptions): EffectHandle {
    return this.getEffects().addRadarScan(lng, lat, opts);
  }

  addWaterWave(wkt: string, opts?: WaterWaveOptions): EffectHandle {
    return this.getEffects().addWaterWave(wkt, opts);
  }

  pauseEffect(id: string): boolean {
    return this.effects?.pauseEffect(id) ?? false;
  }

  resumeEffect(id: string): boolean {
    return this.effects?.resumeEffect(id) ?? false;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    (this as unknown as { clearEchartsLayers?: () => void }).clearEchartsLayers?.();
    this.stopSwipe();
    this.stopBlink();
    this.timeline?.remove();
    this.effects?.destroy();
    this.effects = null;
    this.interaction?.destroy();
    this.interaction = null;
    this.services?.destroy();
    this.services = null;
    this.deckExt?.disposeDeckLayer();
    this.deckExt = null;
    this.location.destroy();
    this.overviewMap({ enabled: false });
    this.clearDraw();
    this.highlightLayer?.getSource()?.clear();
    for (const id of [...this.popups.keys()]) this.removePopup(id);
    this.records.clear();
    this.listeners.clear();
    this.bookmarks.clear();
    this.wmtsCapabilitiesCache.clear();
    this.map.setTarget(undefined);
    this.map.dispose();
  }
}
