/** Cesium 图层注册表：影像、3D Tiles、I3S、地形、矢量数据源 */

import * as Cesium from 'cesium';
import type {
  Bounds, LayerDef, LayerGroupHandle, LayerTreeNode, LegendItem, StyleInput, StyleRuleFn,
} from '../../types';
import { SdkError } from '../../types/common';
import { EventBus, geoJsonToEntities, parseColor, toCartesian3 } from './cesium-utils';
import { resolveVectorData } from './cesium-data';
import { parseWkt } from '../../shared/wkt-parser';
import { createMvtImageryProvider, createPmtilesImageryProvider } from './cesium-mvt';

export type CesiumLayerKind = 'imagery' | 'data' | 'tileset' | 'terrain' | 'i3s';

export interface CesiumLayerRecord {
  id: string;
  name: string;
  type: string;
  kind: CesiumLayerKind;
  visible: boolean;
  opacity: number;
  zIndex: number;
  basemap?: boolean;
  legend?: LegendItem[];
  bounds?: Bounds;
  style?: StyleInput | StyleRuleFn;
  filter?: import('../../types').LayerFilterExpr;
  minZoom?: number;
  maxZoom?: number;
  extent?: Bounds | null;
  locked?: boolean;
  group?: string;
  children?: string[];
  imagery?: Cesium.ImageryLayer;
  dataSource?: Cesium.DataSource;
  tileset?: Cesium.Cesium3DTileset;
  i3s?: Cesium.I3SDataProvider;
  entities?: Cesium.Entity[];
  status: 'pending' | 'ready' | 'error';
  error?: string;
}

export interface CesiumLayerManagerDeps {
  viewer: Cesium.Viewer;
  bus: EventBus;
  onBounds?: (bounds: Bounds) => void;
}

function toOpacity(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;
}

function toZIndex(v: unknown, index: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : index;
}

/** 将 OL 风格子域模板 {0-7} 转换为 Cesium 的 {s} + subdomains */
export function normalizeUrlTemplate(url: string): { url: string; subdomains?: string[] } {
  const match = url.match(/\{(\d+)-(\d+)\}/);
  if (!match) return { url };
  const start = Number(match[1]);
  const end = Number(match[2]);
  const subdomains = Array.from({ length: Math.max(1, end - start + 1) }, (_, i) => String(start + i));
  return { url: url.replace(match[0], '{s}'), subdomains };
}

export class CesiumLayerManager {
  private records = new Map<string, CesiumLayerRecord>();
  private seq = 0;
  private groups = new Map<string, { name: string; children: string[]; visible: boolean; opacity: number }>();

  constructor(private readonly deps: CesiumLayerManagerDeps) {}

  get(id: string): CesiumLayerRecord | undefined { return this.records.get(id); }
  getAll(): CesiumLayerRecord[] { return Array.from(this.records.values()); }

  add(def: LayerDef): CesiumLayerRecord {
    const id = def.id ?? `layer-${++this.seq}`;
    if (this.records.has(id)) this.remove(id);
    const type = def.type.toLowerCase();
    const kind = this.kindOf(type);
    const record: CesiumLayerRecord = {
      id,
      name: def.name ?? id,
      type,
      kind,
      visible: def.visible !== false,
      opacity: toOpacity(def.opacity),
      zIndex: toZIndex(def.zIndex, this.records.size),
      basemap: def.basemap,
      legend: def.legend,
      bounds: def.bounds,
      status: 'pending',
    };
    this.records.set(id, record);
    this.mount(record, def);
    this.deps.bus.emit('layer:change', { action: 'add', id });
    this.deps.bus.emit('layer:added', { id, def });
    return record;
  }

  /** 直接挂载已构造的影像 Provider（离线经纬网等底图） */
  addImageryProvider(id: string, name: string, provider: Cesium.ImageryProvider, zIndex = -100): CesiumLayerRecord {
    if (this.records.has(id)) this.remove(id);
    const record: CesiumLayerRecord = {
      id, name, type: 'grid', kind: 'imagery', visible: true, opacity: 1,
      zIndex, basemap: true, status: 'ready',
    };
    record.imagery = this.deps.viewer.imageryLayers.addImageryProvider(provider);
    this.records.set(id, record);
    this.applyZOrder();
    this.deps.bus.emit('layer:change', { action: 'add', id });
    return record;
  }

  /** 移除全部底图图层（含关联注记层） */
  clearBasemap(): void {
    for (const r of this.getAll()) if (r.basemap) this.remove(r.id);
  }

  private kindOf(type: string): CesiumLayerKind {
    if (type === '3d-tiles') return 'tileset';
    if (type === 'i3s') return 'i3s';
    if (type === 'terrain') return 'terrain';
    if (['xyz', 'wmts', 'wms', 'tms', 'arcgis-rest', 'tilejson', 'ogc-api-tiles', 'ogc-api-maps', 'wms-wmts', 'mvt', 'pmtiles'].includes(type)) {
      return 'imagery';
    }
    return 'data';
  }

  private fail(record: CesiumLayerRecord, err: unknown): void {
    record.status = 'error';
    record.error = err instanceof Error ? err.message : String(err);
    this.deps.bus.emit('layer:error', { id: record.id, error: record.error });
    this.deps.bus.emit('layer:change', { action: 'error', id: record.id });
  }

  private mount(record: CesiumLayerRecord, def: LayerDef): void {
    const params = (def.params ?? {}) as Record<string, unknown>;
    // 矢量/3D Tiles 数据默认自动定位到数据范围（与 OL 引擎一致），
    // 底图与显式 autoFit:false 的图层除外。
    const shouldFit = def.autoFit !== false && !record.basemap;
    try {
      if (record.kind === 'imagery') {
        this.mountImagery(record, def, params);
        return;
      }
      if (record.kind === 'terrain') {
        void Cesium.CesiumTerrainProvider.fromUrl(def.url ?? '', {
          headers: params.headers as Record<string, string> | undefined,
        } as Cesium.CesiumTerrainProvider.ConstructorOptions).then((provider) => {
          this.deps.viewer.terrainProvider = provider;
          record.status = 'ready';
          this.deps.bus.emit('layer:change', { action: 'ready', id: record.id });
        }).catch((err) => this.fail(record, err));
        return;
      }
      if (record.kind === 'tileset') {
        void Cesium.Cesium3DTileset.fromUrl(def.url ?? '', {
          maximumScreenSpaceError: Number(params.maximumScreenSpaceError ?? 16),
          showCreditsOnScreen: false,
        } as Cesium.Cesium3DTileset.ConstructorOptions).then((tileset) => {
          tileset.show = record.visible;
          this.deps.viewer.scene.primitives.add(tileset);
          record.tileset = tileset;
          record.status = 'ready';
          if (shouldFit) this.autoFitTileset(tileset, def);
          this.deps.bus.emit('layer:change', { action: 'ready', id: record.id });
        }).catch((err) => this.fail(record, err));
        return;
      }
      if (record.kind === 'i3s') {
        void Cesium.I3SDataProvider.fromUrl(def.url ?? '', {}).then((provider) => {
          this.deps.viewer.scene.primitives.add(provider);
          record.i3s = provider;
          record.status = 'ready';
          this.deps.bus.emit('layer:change', { action: 'ready', id: record.id });
        }).catch((err) => this.fail(record, err));
        return;
      }
      // 矢量数据
      void resolveVectorData(def).then((geojson) => {
        const styleObj = def.style && typeof def.style === 'object'
          ? def.style as Record<string, unknown>
          : undefined;
        const entities = geoJsonToEntities(geojson, {
          idPrefix: record.id,
          color: styleObj?.color ? String(styleObj.color) : undefined,
          width: styleObj?.width !== undefined ? Number(styleObj.width) : undefined,
          opacity: styleObj?.opacity !== undefined ? toOpacity(Number(styleObj.opacity)) : record.opacity,
          extrudedHeight: Number(params.extrudedHeight ?? 0) || undefined,
          clampToGround: params.clampToGround !== false,
        });
        const ds = new Cesium.CustomDataSource(record.name);
        for (const entity of entities) ds.entities.add(entity);
        this.deps.viewer.dataSources.add(ds);
        ds.show = record.visible;
        record.dataSource = ds;
        record.entities = entities;
        record.status = 'ready';
        if (shouldFit) {
          const bounds = this.boundsOfEntities(entities) ?? record.bounds;
          if (bounds) {
            record.bounds = bounds;
            this.deps.onBounds?.(bounds);
          }
        }
        this.deps.bus.emit('layer:change', { action: 'ready', id: record.id });
      }).catch((err) => this.fail(record, err));
    } catch (err) {
      this.fail(record, err);
    }
  }

  private autoFitTileset(tileset: Cesium.Cesium3DTileset, def: LayerDef): void {
    const bounds = this.tilesetBounds(tileset);
    if (bounds && def.autoFit !== false) this.deps.onBounds?.(bounds);
  }

  tilesetBounds(tileset: Cesium.Cesium3DTileset): Bounds | undefined {
    const sphere = tileset.boundingSphere;
    if (!sphere || sphere.radius <= 0) return undefined;
    const c = Cesium.Cartographic.fromCartesian(sphere.center);
    const degR = (sphere.radius / 6378137) * (180 / Math.PI);
    const lat = (c.latitude * 180) / Math.PI;
    const lng = (c.longitude * 180) / Math.PI;
    const latPad = Math.min(85, Math.abs(degR / Math.max(0.2, Math.cos((lat * Math.PI) / 180))));
    return [
      Math.max(-180, lng - degR),
      Math.max(-85, lat - latPad),
      Math.min(180, lng + degR),
      Math.min(85, lat + latPad),
    ];
  }

  boundsOfEntities(entities: readonly Cesium.Entity[]): Bounds | undefined {
    let minLng = 180, minLat = 90, maxLng = -180, maxLat = -90;
    let found = false;
    const visit = (pos: Cesium.Cartesian3 | undefined): void => {
      if (!pos) return;
      const c = Cesium.Cartographic.fromCartesian(pos);
      const lng = (c.longitude * 180) / Math.PI;
      const lat = (c.latitude * 180) / Math.PI;
      minLng = Math.min(minLng, lng); maxLng = Math.max(maxLng, lng);
      minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
      found = true;
    };
    const now = Cesium.JulianDate.now();
    for (const e of entities) {
      if (e.position) visit(e.position.getValue(now) as Cesium.Cartesian3 | undefined);
      if (e.polyline?.positions) {
        for (const p of (e.polyline.positions.getValue(now) as Cesium.Cartesian3[] | undefined) ?? []) visit(p);
      }
      if (e.polygon?.hierarchy) {
        const h = e.polygon.hierarchy.getValue(now) as Cesium.PolygonHierarchy | undefined;
        for (const p of h?.positions ?? []) visit(p);
      }
    }
    return found ? [minLng, minLat, maxLng, maxLat] : undefined;
  }

  private mountImagery(record: CesiumLayerRecord, def: LayerDef, params: Record<string, unknown>): void {
    const url = def.url ?? '';
    if (!url && !def.source) {
      // 空白底图占位（如离线经纬网时用于图层树显示）
      record.status = 'ready';
      return;
    }
    let provider: Cesium.ImageryProvider;
    switch (record.type) {
      case 'tilejson': {
        // TileJSON URL 是元数据文档，需先解析 tiles 模板、缩放级别与范围，
        // 不能直接把 .json 地址当作瓦片模板传给 UrlTemplateImageryProvider
        const fetchImpl = (params.fetch as typeof fetch | undefined)
          ?? (typeof fetch !== 'undefined' ? fetch : undefined);
        if (!fetchImpl) throw new SdkError('CAPABILITY_UNSUPPORTED', 'TileJSON 需要 fetch 支持');
        void fetchImpl(url, { headers: params.headers as HeadersInit | undefined }).then(async (resp) => {
          if (!resp.ok) throw new SdkError('SERVICE_LOAD_FAILED', `TileJSON 请求失败：${resp.status}`);
          const meta = await resp.json() as {
            tiles?: string[];
            minzoom?: number;
            maxzoom?: number;
            bounds?: number[];
            attribution?: string;
            scheme?: string;
          };
          const template = typeof def.source === 'string'
            ? def.source
            : meta.tiles?.[Number(params.tileIndex ?? 0)];
          if (!template) throw new SdkError('SERVICE_LOAD_FAILED', `TileJSON 未提供 tiles：${url}`);
          const resolved = new URL(template, new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost')).toString();
          const normalized = normalizeUrlTemplate(resolved);
          const p = new Cesium.UrlTemplateImageryProvider({
            url: normalized.url,
            subdomains: (params.subdomains as string[] | undefined) ?? normalized.subdomains,
            minimumLevel: Number(params.minimumLevel ?? meta.minzoom ?? 0),
            maximumLevel: Number(params.maximumLevel ?? def.maxZoom ?? meta.maxzoom ?? 18),
            rectangle: meta.bounds?.length === 4
              ? Cesium.Rectangle.fromDegrees(meta.bounds[0], meta.bounds[1], meta.bounds[2], meta.bounds[3])
              : undefined,
            credit: typeof params.credit === 'string' ? params.credit : meta.attribution,
          });
          this.attachImagery(record, p);
        }).catch((err) => this.fail(record, err));
        return;
      }
      case 'xyz':
      case 'ogc-api-tiles':
      case 'ogc-api-maps': {
        const normalized = normalizeUrlTemplate(typeof def.source === 'string' ? def.source : url);
        provider = new Cesium.UrlTemplateImageryProvider({
          url: normalized.url,
          subdomains: (params.subdomains as string[] | undefined) ?? normalized.subdomains,
          maximumLevel: Number(params.maximumLevel ?? def.maxZoom ?? 18),
          credit: typeof params.credit === 'string' ? params.credit : undefined,
        });
        break;
      }
      case 'tms': {
        provider = new Cesium.UrlTemplateImageryProvider({
          url,
          maximumLevel: Number(params.maximumLevel ?? def.maxZoom ?? 18),
          tilingScheme: new Cesium.GeographicTilingScheme(),
        });
        break;
      }
      case 'wmts': {
        provider = new Cesium.WebMapTileServiceImageryProvider({
          url,
          layer: String(params.layer ?? params.layerId ?? def.id ?? ''),
          style: String(params.style ?? 'default'),
          format: String(params.format ?? 'image/png'),
          tileMatrixSetID: String(params.tileMatrixSetID ?? params.tileMatrixSet ?? 'EPSG:3857'),
          maximumLevel: Number(params.maximumLevel ?? def.maxZoom ?? 18),
        });
        break;
      }
      case 'wms': {
        const layers = String(params.LAYERS ?? params.layers ?? params.layer ?? '');
        // 对齐 OL addWms 参数约定：大写 WMS 参数（VERSION/CRS/SRS/STYLES/FORMAT/TRANSPARENT 等）一并透传
        const extra: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(params)) {
          if (/^[A-Z_]+$/.test(key) && value !== undefined && key !== 'LAYERS') {
            extra[key.toLowerCase()] = value;
          }
        }
        provider = new Cesium.WebMapServiceImageryProvider({
          url,
          layers,
          parameters: {
            format: 'image/png',
            transparent: true,
            ...extra,
            ...(params.parameters as Record<string, unknown> | undefined),
          } as Cesium.WebMapServiceImageryProvider.ConstructorOptions['parameters'],
          maximumLevel: Number(params.maximumLevel ?? def.maxZoom ?? 18),
        });
        break;
      }
      case 'arcgis-rest': {
        void Cesium.ArcGisMapServerImageryProvider.fromUrl(url).then((p) => {
          this.attachImagery(record, p);
        }).catch((err) => this.fail(record, err));
        return;
      }
      case 'mvt':
      case 'pmtiles': {
        const mvtOpts = {
          style: params.style as string | Record<string, unknown> | undefined,
          source: typeof params.source === 'string' ? params.source : undefined,
          layers: Array.isArray(params.layers) ? params.layers.map(String) : undefined,
          accessToken: typeof params.accessToken === 'string' ? params.accessToken : undefined,
          // def.source 是 style 中的 source 名称，不能覆盖 addMvt / PMTiles 归档的 url
          url: record.type === 'mvt' ? url : undefined,
          headers: params.headers as Record<string, string> | undefined,
          minimumLevel: def.minZoom,
          maximumLevel: def.maxZoom,
          bounds: def.bounds,
          credit: typeof params.credit === 'string' ? params.credit : undefined,
          tms: params.tms === true,
          fetchImpl: params.fetch as typeof fetch | undefined,
        };
        const task = record.type === 'mvt'
          ? createMvtImageryProvider(mvtOpts)
          : createPmtilesImageryProvider(url, mvtOpts);
        void task.then((p) => this.attachImagery(record, p)).catch((err) => this.fail(record, err));
        return;
      }
      default:
        throw new SdkError('CAPABILITY_UNSUPPORTED', `Cesium 引擎暂不支持影像类型：${def.type}`);
    }

    this.attachImagery(record, provider);
  }

  private attachImagery(record: CesiumLayerRecord, provider: Cesium.ImageryProvider): void {
    const layer = this.deps.viewer.imageryLayers.addImageryProvider(provider);
    layer.show = record.visible;
    layer.alpha = record.opacity;
    record.imagery = layer;
    record.status = 'ready';
    this.applyZOrder();
    this.deps.bus.emit('layer:change', { action: 'ready', id: record.id });
  }

  private applyZOrder(): void {
    const imagery = this.getAll()
      .filter((r) => r.kind === 'imagery' && r.imagery)
      .sort((a, b) => a.zIndex - b.zIndex);
    imagery.forEach((r, i) => {
      // 底图居中，叠加层高于底图
      this.deps.viewer.imageryLayers.raiseToTop(r.imagery!);
      void i;
    });
  }

  remove(id: string): boolean {
    const rec = this.records.get(id);
    if (!rec) return false;
    if (rec.imagery) this.deps.viewer.imageryLayers.remove(rec.imagery, true);
    if (rec.dataSource) this.deps.viewer.dataSources.remove(rec.dataSource, true);
    if (rec.tileset && !rec.tileset.isDestroyed()) this.deps.viewer.scene.primitives.remove(rec.tileset);
    if (rec.i3s && !rec.i3s.isDestroyed()) this.deps.viewer.scene.primitives.remove(rec.i3s);
    this.records.delete(id);
    for (const [gid, g] of this.groups) {
      g.children = g.children.filter((c) => c !== id);
      if (!g.children.length) this.groups.delete(gid);
    }
    this.deps.bus.emit('layer:change', { action: 'remove', id });
    return true;
  }

  setVisible(id: string, visible: boolean): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.visible = visible;
    if (rec.imagery) rec.imagery.show = visible;
    if (rec.dataSource) rec.dataSource.show = visible;
    if (rec.tileset) rec.tileset.show = visible;
    if (rec.entities) for (const e of rec.entities) e.show = visible;
    this.deps.bus.emit('layer:change', { action: 'visible', id });
  }

  setOpacity(id: string, opacity: number): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.opacity = toOpacity(opacity);
    if (rec.imagery) rec.imagery.alpha = rec.opacity;
    if (rec.entities) {
      for (const e of rec.entities) {
        if (e.point?.color) (e.point.color as Cesium.ConstantProperty).setValue(parseColor('#3388ff').withAlpha(rec.opacity));
        if (e.polygon?.material instanceof Cesium.ColorMaterialProperty) {
          const colorProp = e.polygon.material.color;
          const c = colorProp?.getValue(Cesium.JulianDate.now());
          if (c && colorProp) e.polygon.material = new Cesium.ColorMaterialProperty(c.withAlpha(rec.opacity));
        }
      }
    }
    this.deps.bus.emit('layer:change', { action: 'opacity', id });
  }

  setStyle(id: string, style: StyleInput | StyleRuleFn): void {
    const rec = this.records.get(id);
    if (!rec || !rec.entities) return;
    const spec = typeof style === 'function' ? {} : (style as Record<string, unknown>);
    const color = parseColor(spec.color ?? spec.fill ?? spec.stroke, Cesium.Color.fromCssColorString('#3388ff'));
    const width = Number(spec.width ?? spec['stroke-width'] ?? 2);
    for (const e of rec.entities) {
      if (e.point) e.point.color = new Cesium.ConstantProperty(color);
      if (e.polyline) {
        e.polyline.width = new Cesium.ConstantProperty(width);
        e.polyline.material = new Cesium.ColorMaterialProperty(color);
      }
      if (e.polygon) {
        e.polygon.material = new Cesium.ColorMaterialProperty(color.withAlpha(rec.opacity));
        e.polygon.outlineColor = new Cesium.ConstantProperty(color);
      }
    }
    this.deps.bus.emit('layer:change', { action: 'style', id });
  }

  setTilesetStyle(id: string, style: Record<string, unknown>): boolean {
    const rec = this.records.get(id);
    if (!rec?.tileset) return false;
    const css = style.color ? parseColor(style.color, Cesium.Color.WHITE) : undefined;
    rec.tileset.style = new Cesium.Cesium3DTileStyle({
      color: css ? css.toCssColorString() : undefined,
      show: typeof style.show === 'boolean' ? style.show : undefined,
    });
    this.deps.bus.emit('layer:change', { action: 'style', id });
    return true;
  }

  setZIndex(id: string, zIndex: number): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.zIndex = zIndex;
    this.applyZOrder();
    this.deps.bus.emit('layer:change', { action: 'zIndex', id });
  }

  sortLayers(order: readonly string[]): void {
    order.forEach((id, i) => {
      const rec = this.records.get(id);
      if (rec) rec.zIndex = i;
    });
    this.applyZOrder();
    this.deps.bus.emit('layer:change', { action: 'sort' });
  }

  layerGroup(name: string, ids: readonly string[]): LayerGroupHandle {
    const groupRef = this;
    const gid = `group-${name}`;
    this.groups.set(gid, { name, children: [...ids], visible: true, opacity: 1 });
    for (const id of ids) {
      const rec = this.records.get(id);
      if (rec) rec.group = gid;
    }
    this.deps.bus.emit('layer:change', { action: 'group' });
    return {
      id: gid,
      name,
      setVisible: (visible: boolean) => {
        const g = this.groups.get(gid);
        if (!g) return;
        g.visible = visible;
        g.children.forEach((id) => this.setVisible(id, visible));
      },
      setOpacity: (opacity: number) => {
        const g = this.groups.get(gid);
        if (!g) return;
        g.opacity = toOpacity(opacity);
        g.children.forEach((id) => this.setOpacity(id, g.opacity));
      },
      get layerIds() { return [...(groupRef.groups.get(gid)?.children ?? [])]; },
      addLayer: (id: string) => {
        const g = this.groups.get(gid);
        if (!g) return;
        g.children.push(id);
        const rec = this.records.get(id);
        if (rec) rec.group = gid;
        this.deps.bus.emit('layer:change', { action: 'group' });
      },
      removeLayer: (id: string) => {
        const g = this.groups.get(gid);
        if (!g) return;
        g.children = g.children.filter((c) => c !== id);
        const rec = this.records.get(id);
        if (rec) rec.group = undefined;
        this.deps.bus.emit('layer:change', { action: 'group' });
      },
      remove: () => {
        this.groups.delete(gid);
        for (const id of ids) {
          const rec = this.records.get(id);
          if (rec) rec.group = undefined;
        }
        this.deps.bus.emit('layer:change', { action: 'group' });
      },
    };
  }

  getGroup(id: string): LayerGroupHandle | undefined {
    const g = this.groups.get(id);
    if (!g) return undefined;
    const group = this;
    return {
      id,
      name: g.name,
      setVisible: (visible: boolean) => { g.visible = visible; g.children.forEach((cid) => this.setVisible(cid, visible)); },
      setOpacity: (opacity: number) => {
        g.opacity = toOpacity(opacity);
        g.children.forEach((cid) => this.setOpacity(cid, g.opacity));
      },
      get layerIds() { return [...group.getGroup(id)?.layerIds ?? []]; },
      addLayer: (cid: string) => { g.children.push(cid); this.deps.bus.emit('layer:change', { action: 'group' }); },
      removeLayer: (cid: string) => {
        g.children = g.children.filter((c) => c !== cid);
        this.deps.bus.emit('layer:change', { action: 'group' });
      },
      remove: () => { this.groups.delete(id); this.deps.bus.emit('layer:change', { action: 'group' }); },
    };
  }

  getTree(): LayerTreeNode[] {
    const groupNodes = new Map<string, LayerTreeNode>();
    for (const [gid, g] of this.groups) {
      groupNodes.set(gid, { id: gid, name: g.name, visible: g.visible, opacity: g.opacity, isGroup: true, children: [] });
    }
    const roots: LayerTreeNode[] = [];
    for (const rec of [...this.records.values()].sort((a, b) => b.zIndex - a.zIndex)) {
      const node: LayerTreeNode = {
        id: rec.id, name: rec.name, visible: rec.visible, opacity: rec.opacity,
      };
      const parent = rec.group ? groupNodes.get(rec.group) : undefined;
      if (parent) parent.children!.push(node);
      else roots.push(node);
    }
    for (const node of groupNodes.values()) roots.push(node);
    return roots;
  }

  /**
   * 贴 WKT 几何的快视图：图片按 WKT 外接框非等比拉伸铺满，
   * 并可选按 WKT 外环裁切与描边，使斜四边形 / 不规则多边形同样贴合。
   */
  addWktImage(wkt: string, imgUrl: string, opts: Record<string, unknown> = {}): Cesium.Entity {
    const g = parseWkt(wkt);
    const positions: number[][] = [];
    const walk = (c: unknown): void => {
      if (!Array.isArray(c)) return;
      if (typeof c[0] === 'number' && typeof c[1] === 'number') {
        positions.push([Number(c[0]), Number(c[1])]);
        return;
      }
      for (const item of c) walk(item);
    };
    walk((g as unknown as Record<string, unknown>).coordinates ?? (g as unknown as Record<string, unknown>).geometries);
    if (positions.length < 2) throw new SdkError('INVALID_COORD', 'WKT 中没有可用于定位的坐标');
    const lngs = positions.map((p) => p[0]);
    const lats = positions.map((p) => p[1]);
    const bounds: Bounds = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
    const height = Number(opts.height ?? 0);
    const color = parseColor(opts.color, Cesium.Color.WHITE);
    const outerRing = (g.type === 'Polygon' ? (g.coordinates as number[][][])[0]
      : g.type === 'MultiPolygon' ? (g.coordinates as number[][][][])[0]?.[0] : undefined);
    const material = new Cesium.ImageMaterialProperty({ image: imgUrl, transparent: true, color });
    const entityOptions: Cesium.Entity.ConstructorOptions = {
      id: String(opts.id ?? `wkt-image-${++this.seq}`),
      name: String(opts.name ?? 'WKT 快视图'),
      rectangle: {
        coordinates: Cesium.Rectangle.fromDegrees(bounds[0], bounds[1], bounds[2], bounds[3]),
        height,
        material,
      },
    };
    if (opts.outline !== false && outerRing && outerRing.length >= 3) {
      entityOptions.polyline = {
        positions: Cesium.Cartesian3.fromDegreesArrayHeights(
          [...outerRing, outerRing[0]].flatMap((p) => [p[0], p[1], height + 1]),
        ),
        width: Number(opts.outlineWidth ?? 2),
        material: parseColor(opts.outlineColor, Cesium.Color.fromCssColorString('#38bdf8')),
        clampToGround: false,
      };
    }
    const entity = this.deps.viewer.entities.add(entityOptions);

    // 按 WKT 外环裁切图片并拉伸到外接框，保证非矩形 WKT 也能精确贴合
    if (opts.clipToWkt !== false && outerRing && outerRing.length >= 3 && typeof document !== 'undefined') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (this.deps.viewer.isDestroyed() || this.deps.viewer.entities.getById(String(entity.id)) !== entity) return;
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.save();
        if (opts.clip !== false) {
          ctx.beginPath();
          const w = bounds[2] - bounds[0] || 1;
          const h = bounds[3] - bounds[1] || 1;
          outerRing.forEach((p, i) => {
            const x = ((p[0] - bounds[0]) / w) * size;
            const y = ((bounds[3] - p[1]) / h) * size;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          });
          ctx.closePath();
          ctx.clip();
        }
        ctx.drawImage(img, 0, 0, size, size);
        ctx.restore();
        entity.rectangle!.material = new Cesium.ImageMaterialProperty({
          image: canvas.toDataURL(), transparent: true, color,
        });
      };
      img.src = imgUrl;
    }
    return entity;
  }

  /** 按 WKT 几何定位 */
  featurePosition(wkt: string): Cesium.Cartesian3 | undefined {
    const g = parseWkt(wkt);
    const coord = (g as unknown as { coordinates?: unknown }).coordinates;
    const first = Array.isArray(coord) ? (typeof coord[0] === 'number' ? coord : (coord[0] as unknown[])) : undefined;
    if (!Array.isArray(first) || first.length < 2) return undefined;
    return toCartesian3([Number(first[0]), Number(first[1])], Number(first[2] ?? 0));
  }
}
