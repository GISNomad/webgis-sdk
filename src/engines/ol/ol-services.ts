/**
 * 其余服务 · OpenLayers 实现
 * - 尽量使用 OL 原生源 / 在线元数据自描述，异步解析通过懒加载 tileUrlFunction / source loader 完成
 * - Cesium 专属服务（3D Tiles / I3S / Terrain）给出明确能力降级错误
 */

import type BaseLayer from 'ol/layer/Base';
import ImageLayer from 'ol/layer/Image';
import VectorLayer from 'ol/layer/Vector';
import TileLayer from 'ol/layer/Tile';
import VectorTileLayer from 'ol/layer/VectorTile';
import WebGLTileLayer from 'ol/layer/WebGLTile';
import VectorSource from 'ol/source/Vector';
import XYZ from 'ol/source/XYZ';
import ImageStatic from 'ol/source/ImageStatic';
import ImageArcGISRest from 'ol/source/ImageArcGISRest';
import GeoTIFF from 'ol/source/GeoTIFF';
import DataTile from 'ol/source/DataTile';
import MVTFormat from 'ol/format/MVT';
import GeoJSONFormat from 'ol/format/GeoJSON';
import { transformExtent } from 'ol/proj';

import {
  SdkError,
  type AutoFitInput,
  type AutoFitOptions,
  type Bounds,
  type EventHandler,
  type ServiceStatus,
} from '../../types';
import type {
  ArcgisRestOptions,
  CswQuery,
  CswRecord,
  CswResult,
  ServiceLayerHandle as LayerHandle,
  MvtOptions,
  OgcApiOptions,
  PmtilesOptions,
  ServiceBatchItem,
  ServiceBatchOptions,
  ServiceBatchResult,
  ServiceCapabilityInfo,
  ServiceFetchOptions,
  TerrainOptions,
  TileJsonOptions,
  TmsOptions,
  WcsOptions,
  WpsExecuteOptions,
  WpsHandle,
} from '../../types/service-ext';
import { xmlDocument, findAll, findText } from './xml-fallback';

export interface ServicesEngineHost {
  registerRawLayer(id: string, layer: BaseLayer): void;
  removeLayer(id: string): void;
  setServiceStatus?(id: string, status: ServiceStatus): void;
  emit(event: string, payload?: unknown): void;
  addXyz(url: string, opts?: Record<string, unknown>): unknown;
  addGeoJSON(data: unknown, opts?: Record<string, unknown>): unknown;
  fitBounds(bounds: Bounds, padding?: number, opts?: AutoFitOptions): boolean;
  fitToLayer(id: string, opts?: AutoFitInput): boolean;
  [key: string]: unknown;
}

interface FitHandleOpts {
  autoFit?: AutoFitInput;
  bounds?: Bounds;
}

let serviceSeq = 0;
const nextId = (prefix: string, id?: string) => id ?? `${prefix}-${++serviceSeq}`;

async function fetchWithOptions(url: string, opts: ServiceFetchOptions = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = opts.timeout ? setTimeout(() => controller.abort(), opts.timeout) : null;
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: opts.headers,
      credentials: opts.withCredentials ? 'include' : 'same-origin',
      signal: controller.signal,
    });
    if (!res.ok) throw new SdkError('SERVICE_LOAD_FAILED', `服务请求失败（${res.status}）：${url}`);
    return res;
  } catch (err) {
    if (err instanceof SdkError) throw err;
    const msg = (err as Error)?.message ?? String(err);
    const code = /abort/i.test(msg) ? 'TIMEOUT' : 'SERVICE_LOAD_FAILED';
    throw new SdkError(code, `服务请求异常：${msg}`, { cause: err });
  } finally {
    if (timer) clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

async function fetchJson<T = Record<string, unknown>>(url: string, opts?: ServiceFetchOptions): Promise<T> {
  const res = await fetchWithOptions(url, opts);
  return res.json() as Promise<T>;
}

async function fetchText(url: string, opts?: ServiceFetchOptions): Promise<string> {
  const res = await fetchWithOptions(url, opts);
  return res.text();
}

function ensureKvp(url: string, params: Record<string, string>): string {
  const sep = url.includes('?')
    ? (url.endsWith('?') || url.endsWith('&') ? '' : '&')
    : '?';
  const qs = Object.entries(params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `${url}${sep}${qs}`;
}

function bboxToExtent(bounds: Bounds): [number, number, number, number] {
  return transformExtent(bounds, 'EPSG:4326', 'EPSG:3857') as [number, number, number, number];
}

function makeHandle(host: ServicesEngineHost, id: string, layer: BaseLayer, fit?: FitHandleOpts): LayerHandle {
  host.registerRawLayer(id, layer);
  if (fit?.autoFit && fit.bounds) {
    host.fitBounds(fit.bounds, 40, typeof fit.autoFit === 'object' ? fit.autoFit : undefined);
  }
  return {
    id,
    remove: () => host.removeLayer(id),
    update: (next: Record<string, unknown>) => {
      if (typeof next.visible === 'boolean') layer.setVisible(next.visible);
      if (typeof next.opacity === 'number') layer.setOpacity(next.opacity);
      if (typeof next.zIndex === 'number') layer.setZIndex(next.zIndex);
      layer.changed();
    },
    on: (_event: string, _cb: EventHandler) => { /* 图层事件由 onLayerEvent 统一派发 */ },
    off: () => { /* no-op */ },
  };
}

export class OlServicesController {
  private host: ServicesEngineHost;
  private metadataCache = new Map<string, Promise<unknown>>();
  private active = new Map<string, WpsHandle>();

  constructor(host: ServicesEngineHost) {
    this.host = host;
  }

  private cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
    if (!this.metadataCache.has(key)) {
      const p = loader().catch((err) => {
        this.metadataCache.delete(key);
        throw err;
      });
      this.metadataCache.set(key, p);
    }
    return this.metadataCache.get(key) as Promise<T>;
  }

  private fail(id: string, err: unknown): SdkError {
    const sdkErr = err instanceof SdkError ? err : new SdkError('SERVICE_LOAD_FAILED', String(err), { cause: err });
    this.host.setServiceStatus?.(id, 'error');
    this.host.emit('serviceerror', { id, error: sdkErr });
    return sdkErr;
  }

 // ---------- WCS ----------
  addWcs(url: string, coverage: string, opts: WcsOptions = {}): LayerHandle {
    const id = nextId('wcs', opts.id);
    const bbox = opts.bbox ?? [-180, -90, 180, 90];
    const format = opts.format ?? 'image/geotiff';
    const coverageUrl = ensureKvp(url, {
      service: 'WCS',
      version: '2.0.1',
      request: 'GetCoverage',
      coverageId: coverage,
      format,
      subset: `Long(${bbox[0]},${bbox[2]}),Lat(${bbox[1]},${bbox[3]})`,
      ...(opts.width ? { width: String(opts.width) } : {}),
      ...(opts.height ? { height: String(opts.height) } : {}),
    });
    let layer: BaseLayer;
    if (format.includes('geotiff') || format.includes('tiff')) {
      const source = new GeoTIFF({
        sources: [{ url: coverageUrl, ...(opts.headers ? { headers: opts.headers } : {}) }],
        normalize: true,
      });
      layer = new WebGLTileLayer({
        source,
        opacity: opts.opacity ?? 1,
        visible: opts.visible !== false,
        zIndex: opts.zIndex,
      });
    } else {
      const source = new ImageStatic({
        url: coverageUrl,
        imageExtent: bboxToExtent(bbox),
        projection: 'EPSG:3857',
      });
      layer = new ImageLayer({
        source,
        opacity: opts.opacity ?? 1,
        visible: opts.visible !== false,
        zIndex: opts.zIndex,
      });
    }
    layer.set('id', id);
    return makeHandle(this.host, id, layer, { autoFit: opts.autoFit, bounds: opts.bbox });
  }

 // ---------- WPS ----------
  addWps(url: string, processId: string, opts: WpsExecuteOptions = {}): WpsHandle {
    const id = nextId('wps', opts.id);
    type WpsStatus = ReturnType<WpsHandle['status']>;
    let state: WpsStatus = 'pending';
    let result: string | Record<string, unknown> | null = null;
    let cancelled = false;
    const listeners = new Map<string, Set<EventHandler>>();
    const emit = (event: string, payload: unknown) => listeners.get(event)?.forEach((cb) => cb(payload));

    const inputs = typeof opts.dataInputs === 'string'
      ? opts.dataInputs
      : opts.dataInputs
        ? Object.entries(opts.dataInputs).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join(';')
        : '';

    const executeUrl = ensureKvp(url, {
      service: 'WPS',
      version: opts.version ?? '1.0.0',
      request: 'Execute',
      identifier: processId,
      ...(inputs ? { datainputs: inputs } : {}),
      responseDocument: 'ExecuteResponse',
    });

    const run = async () => {
      try {
        state = 'running';
        emit('running', { id, url: executeUrl });
        const text = await fetchText(executeUrl, opts);
        if (cancelled) { state = 'cancelled'; emit('done', {}); return; }
        const doc = xmlDocument(text);
        const statusText = findText(doc, ['Status', 'statusInfo']) ?? '';
        const succeeded = /succeeded|ProcessSucceeded|success/i.test(statusText) || !/failed|error/i.test(statusText);
        result = text;
        state = succeeded ? 'succeeded' : 'failed';
        emit(state, { id, result });
        if (!succeeded) this.host.emit('serviceerror', { id, error: new SdkError('SERVICE_LOAD_FAILED', 'WPS 执行失败') });
        emit('done', {});
      } catch (err) {
        if (cancelled) { state = 'cancelled'; emit('done', {}); return; }
        state = 'failed';
        emit('failed', { id, error: this.fail(id, err) });
        emit('done', {});
      }
    };
    void run();

    const handle: WpsHandle = {
      id, url: executeUrl, processId,
      status: () => state,
      getResult: async () => {
        if (state === 'pending' || state === 'running') {
          await new Promise<void>((resolve) => {
            const done = () => { listeners.get('done')?.delete(done); resolve(); };
            if (!listeners.has('done')) listeners.set('done', new Set());
            listeners.get('done')!.add(done);
          });
        }
        return result;
      },
      cancel: () => {
        cancelled = true;
        state = 'cancelled';
        emit('cancelled', { id });
        emit('done', {});
      },
      remove: () => { cancelled = true; this.active.delete(id); listeners.clear(); },
    };
    this.active.set(id, handle);
    return handle;
  }

 // ---------- CSW ----------
  async addCsw(url: string, query: CswQuery, opts: ServiceFetchOptions = {}): Promise<CswResult> {
    const params: Record<string, string> = {
      service: 'CSW',
      version: '2.0.2',
      request: 'GetRecords',
      resultType: 'results',
      outputFormat: 'application/xml',
      outputSchema: 'http://www.opengis.net/cat/csw/2.0.2',
      maxRecords: String(query.maxRecords ?? 20),
      startIndex: String(query.startIndex ?? 1),
    };
    const constraints = [query.q, query.anyText, ...(query.keywords ?? [])].filter(Boolean).join(' ');
    if (constraints) params.q = constraints;
    if (query.bbox) params.bbox = query.bbox.join(',');
    try {
      const text = await fetchText(ensureKvp(url, params), opts);
      const doc = xmlDocument(text);
      const matched = findAll(doc, ['Record', 'MD_Metadata']);
      const records: CswRecord[] = matched.map((node, i) => {
        const get = (names: string[]) => findText(node, names);
        const bboxRaw = get(['BoundingBox', 'EX_GeographicBoundingBox']);
        let bbox: Bounds | undefined;
        if (bboxRaw) {
          const nums = bboxRaw.split(/[\s,]+/).map(Number).filter(Number.isFinite);
          if (nums.length >= 4) bbox = [nums[0], nums[1], nums[2], nums[3]];
        }
        return {
          id: get(['identifier', 'fileIdentifier', 'ID']) ?? `csw-${i + 1}`,
          title: get(['title', 'Title']) ?? '未命名记录',
          abstract: get(['abstract', 'Abstract']) ?? undefined,
          type: get(['type', 'hierarchyLevel']) ?? undefined,
          bbox,
          links: findAll(node, ['reference', 'URL', 'onlineResource'])
            .map((n) => n.getAttribute('href') ?? n.textContent?.trim() ?? '')
            .filter(Boolean),
        };
      });
      return { total: Number(findText(doc, ['numberMatched', 'totalResults']) ?? records.length), returned: records.length, records };
    } catch (err) {
      throw this.fail('csw', err);
    }
  }

 // ---------- MVT ----------
  async addMvt(url: string, style: string | Record<string, unknown>, opts: MvtOptions = {}): Promise<LayerHandle> {
    const id = nextId('mvt', opts.id);
    try {
      if (typeof style === 'string' || (style && typeof style === 'object' && 'sources' in style && 'layers' in style)) {
        const { MapboxVectorLayer } = await import('ol-mapbox-style');
        const layer = new MapboxVectorLayer({
          styleUrl: typeof style === 'string' ? style : undefined,
          styleObject: typeof style === 'string' ? undefined : style as never,
          source: opts.source,
          layers: opts.layers,
          accessToken: opts.accessToken,
          opacity: opts.opacity ?? 1,
          visible: opts.visible !== false,
          zIndex: opts.zIndex,
        } as never);
        layer.set('id', id);
        return makeHandle(this.host, id, layer);
      }
      const { default: VectorTile } = await import('ol/source/VectorTile');
      const layer = new VectorTileLayer({
        source: new VectorTile({ url, format: new MVTFormat() }),
        opacity: opts.opacity ?? 1,
        visible: opts.visible !== false,
        zIndex: opts.zIndex,
      });
      layer.set('id', id);
      return makeHandle(this.host, id, layer);
    } catch (err) {
      throw this.fail(id, err);
    }
  }

 // ---------- TMS ----------
  addTms(url: string, opts: TmsOptions = {}): LayerHandle {
    const id = nextId('tms', opts.id);
    const tmsUrl = /\{-y\}/.test(url) || !/\{y\}/.test(url)
      ? url
      : url.replace(/\{y\}/g, '{-y}');
    const layer = new TileLayer({
      source: new XYZ({
        url: tmsUrl,
        minZoom: opts.minZoom,
        maxZoom: opts.maxZoom,
        attributions: opts.attribution,
      }),
      opacity: opts.opacity ?? 1,
      visible: opts.visible !== false,
      zIndex: opts.zIndex,
    });
    layer.set('id', id);
    return makeHandle(this.host, id, layer);
  }

 // ---------- ArcGIS REST ----------
  addArcgisRest(url: string, opts: ArcgisRestOptions = {}): LayerHandle {
    const id = nextId('arcgis', opts.id);
    const base = url.replace(/\/+$/, '');
    const mode = opts.mode ?? (/\/FeatureServer/i.test(base) ? 'feature' : /\/MapServer/i.test(base) ? 'cached' : 'image');
    let layer: BaseLayer;
    if (mode === 'feature') {
      const layerNum = opts.layerId ?? 0;
      const queryUrl = `${base}/${layerNum}/query?where=1%3D1&outFields=*&f=geojson`;
      let fitted = false;
      const source = new VectorSource({
        loader: async () => {
          try {
            const gj = await fetchJson(queryUrl, opts);
            const features = new GeoJSONFormat().readFeatures(gj as never, {
              dataProjection: 'EPSG:4326',
              featureProjection: 'EPSG:3857',
            });
            if (opts.autoFit && !fitted && features.length) {
              fitted = true;
              setTimeout(() => this.host.fitToLayer(id, opts.autoFit), 0);
            }
            return features;
          } catch (err) {
            this.fail(id, err);
            return [];
          }
        },
      });
      layer = new VectorLayer({ source, opacity: opts.opacity ?? 1, visible: opts.visible !== false, zIndex: opts.zIndex });
    } else if (mode === 'image') {
      layer = new ImageLayer({
        source: new ImageArcGISRest({ url: base, params: { TRANSPARENT: true, FORMAT: 'png32' } }),
        opacity: opts.opacity ?? 1,
        visible: opts.visible !== false,
        zIndex: opts.zIndex,
      });
    } else {
      layer = new TileLayer({
        source: new XYZ({ url: `${base}/tile/{z}/{y}/{x}` }),
        opacity: opts.opacity ?? 1,
        visible: opts.visible !== false,
        zIndex: opts.zIndex,
      });
    }
    layer.set('id', id);
    return makeHandle(this.host, id, layer);
  }

 // ---------- PMTiles ----------
  async addPmtiles(url: string, opts: PmtilesOptions = {}): Promise<LayerHandle> {
    const id = nextId('pmtiles', opts.id);
    try {
      const { PMTiles } = await import('pmtiles');
      const archive = new PMTiles(url);
      const header = await archive.getHeader();
      const h = header as unknown as Record<string, unknown>;
      const pmBounds: Bounds | undefined = Number.isFinite(h.minLon) && Number.isFinite(h.minLat)
        && Number.isFinite(h.maxLon) && Number.isFinite(h.maxLat)
        ? [Number(h.minLon), Number(h.minLat), Number(h.maxLon), Number(h.maxLat)]
        : undefined;
      const isVector = header.tileType === 1; // MVT
      let layer: BaseLayer;
      if (isVector) {
        const { default: VectorTile } = await import('ol/source/VectorTile');
        const format = new MVTFormat();
        const source = new VectorTile({
          format,
          minZoom: header.minZoom,
          maxZoom: header.maxZoom,
          tileLoadFunction: (tile) => {
            const vt = tile as unknown as {
              tileCoord: [number, number, number];
              setLoader: (fn: (extent: number[], resolution: number, projection: unknown) => void) => void;
              setFeatures: (features: unknown[]) => void;
            };
            const [z, x, y] = vt.tileCoord;
            vt.setLoader((extent, _resolution, projection) => {
              void archive.getZxy(z, x, y).then((resp) => {
                if (!resp) { vt.setFeatures([]); return; }
                const features = format.readFeatures(resp.data, { extent, featureProjection: projection as never });
                vt.setFeatures(features);
              }).catch((err) => this.fail(id, err));
            });
          },
        });
        layer = new VectorTileLayer({ source, opacity: opts.opacity ?? 1, visible: opts.visible !== false, zIndex: opts.zIndex });
      } else {
        const mime = header.tileType === 2 ? 'image/png' : 'image/jpeg';
        const source = new DataTile({
          minZoom: header.minZoom,
          maxZoom: header.maxZoom,
          loader: async (z, x, y) => {
            const tileData = await archive.getZxy(z, x, y);
            if (!tileData) return new DataView(new ArrayBuffer(0));
            if (typeof createImageBitmap === 'function') {
              return createImageBitmap(new Blob([tileData.data], { type: mime }));
            }
            return document.createElement('canvas');
          },
        });
        layer = new WebGLTileLayer({ source, opacity: opts.opacity ?? 1, visible: opts.visible !== false, zIndex: opts.zIndex });
      }
      layer.set('id', id);
      return makeHandle(this.host, id, layer, { autoFit: opts.autoFit, bounds: pmBounds });
    } catch (err) {
      throw this.fail(id, err);
    }
  }

 // ---------- TileJSON ----------
  addTileJson(url: string, opts: TileJsonOptions = {}): LayerHandle {
    const id = nextId('tilejson', opts.id);
    const meta = this.cached(`tilejson:${url}`, () => fetchJson<{
      tiles: string[];
      minzoom?: number;
      maxzoom?: number;
      bounds?: Bounds;
      attribution?: string;
    }>(url, opts));
    const source = new XYZ({});
    void meta.then((m) => {
      const template = m.tiles?.[opts.tileIndex ?? 0];
      if (!template) throw new SdkError('SERVICE_LOAD_FAILED', `TileJSON 未提供 tiles：${url}`);
      source.setUrl(template);
      if (m.minzoom !== undefined) (source as unknown as { minZoom_: number }).minZoom_ = m.minzoom;
      if (m.maxzoom !== undefined) (source as unknown as { maxZoom_: number }).maxZoom_ = m.maxzoom;
      if (m.attribution) source.setAttributions(m.attribution);
      source.changed();
      if (opts.autoFit && m.bounds) {
        this.host.fitBounds(m.bounds, 40, typeof opts.autoFit === 'object' ? opts.autoFit : undefined);
      }
    }).catch((err) => this.fail(id, err));
    const layer = new TileLayer({
      source,
      opacity: opts.opacity ?? 1,
      visible: opts.visible !== false,
      zIndex: opts.zIndex,
    });
    layer.set('id', id);
    return makeHandle(this.host, id, layer);
  }

 // ---------- OGC API Features ----------
  addOgcApiFeatures(url: string, collection: string, opts: OgcApiOptions = {}): LayerHandle {
    const id = nextId('ogcapi-features', opts.id);
    const base = url.replace(/\/+$/, '');
    let fitted = false;
    const source = new VectorSource({
      loader: async () => {
        try {
          const itemsUrl = ensureKvp(`${base}/collections/${encodeURIComponent(collection)}/items`, {
            f: 'json', limit: String(opts.limit ?? 1000),
          });
          const gj = await fetchJson(itemsUrl, opts);
          const features = new GeoJSONFormat().readFeatures(gj as never, {
            dataProjection: 'EPSG:4326',
            featureProjection: 'EPSG:3857',
          });
          source.clear();
          if (opts.autoFit && !fitted && features.length) {
            fitted = true;
            setTimeout(() => this.host.fitToLayer(id, opts.autoFit), 0);
          }
          return features;
        } catch (err) {
          this.fail(id, err);
          return [];
        }
      },
    });
    const layer = new VectorLayer({ source, opacity: opts.opacity ?? 1, visible: opts.visible !== false, zIndex: opts.zIndex });
    layer.set('id', id);
    return makeHandle(this.host, id, layer);
  }

 // ---------- OGC API Tiles ----------
  addOgcApiTiles(url: string, opts: OgcApiOptions = {}): LayerHandle {
    const id = nextId('ogcapi-tiles', opts.id);
    const base = url.replace(/\/+$/, '');
    const meta = this.cached(`ogcapi-tiles:${base}`, () => fetchJson<{
      tilesets?: Array<{ tileMatrixSetURI?: string; data?: string; title?: string }>;
      tileMatrixSets?: string[];
    }>(ensureKvp(`${base}/tiles`, { f: 'json' }), opts));
    let template: string | null = null;
    const source = new XYZ({
      tileUrlFunction: (coord) => {
        if (!coord || !template) return undefined;
        return template
          .replace(/\{tileMatrix\}/g, String(coord[0]))
          .replace(/\{tileRow\}/g, String(coord[1]))
          .replace(/\{tileCol\}/g, String(coord[2]))
          .replace(/\{z\}/g, String(coord[0]))
          .replace(/\{y\}/g, String(coord[1]))
          .replace(/\{x\}/g, String(coord[2]));
      },
    });
    void meta.then((m) => {
      const set = m.tilesets?.[0]?.data ?? m.tileMatrixSets?.[0] ?? 'WebMercatorQuad';
      template = `${base}/tiles/${encodeURIComponent(set)}/{z}/{y}/{x}`;
      source.changed();
    }).catch((err) => this.fail(id, err));
    const layer = new TileLayer({ source, opacity: opts.opacity ?? 1, visible: opts.visible !== false, zIndex: opts.zIndex });
    layer.set('id', id);
    return makeHandle(this.host, id, layer);
  }

 // ---------- OGC API Maps ----------
  addOgcApiMaps(url: string, opts: OgcApiOptions = {}): LayerHandle {
    const id = nextId('ogcapi-maps', opts.id);
    const base = url.replace(/\/+$/, '');
    const meta = this.cached(`ogcapi-maps:${base}`, async () => {
      const info = await fetchJson<{ maps?: Array<{ id: string }> }>(ensureKvp(`${base}/maps`, { f: 'json' }), opts);
      return info.maps?.[0]?.id ?? 'default';
    });
    let mapId = 'default';
    const source = new ImageStatic({
      url: '',
      imageExtent: [-20037508.34, -20037508.34, 20037508.34, 20037508.34],
      projection: 'EPSG:3857',
      imageLoadFunction: (image, _src) => {
        const renderUrl = ensureKvp(`${base}/maps/${encodeURIComponent(mapId)}/render`, {
          f: 'image/png', bbox: '-180,-90,180,90', width: '1024', height: '1024',
        });
        (image.getImage() as HTMLImageElement).src = renderUrl;
      },
    });
    void meta.then((m) => { mapId = String(m); source.changed(); }).catch((err) => this.fail(id, err));
    const layer = new ImageLayer({ source, opacity: opts.opacity ?? 1, visible: opts.visible !== false, zIndex: opts.zIndex });
    layer.set('id', id);
    return makeHandle(this.host, id, layer);
  }

 // ---------- OGC API Coverages ----------
  addOgcApiCoverages(url: string, coverage: string, opts: OgcApiOptions = {}): LayerHandle {
    const id = nextId('ogcapi-coverages', opts.id);
    const base = url.replace(/\/+$/, '');
    const coverageUrl = ensureKvp(`${base}/coverages/${encodeURIComponent(coverage)}/rangeset`, {
      f: 'image/tiff',
      ...(opts.bbox ? { bbox: opts.bbox.join(',') } : {}),
    });
    const source = new GeoTIFF({ sources: [{ url: coverageUrl }], normalize: true });
    const layer = new WebGLTileLayer({ source, opacity: opts.opacity ?? 1, visible: opts.visible !== false, zIndex: opts.zIndex });
    layer.set('id', id);
    return makeHandle(this.host, id, layer, { autoFit: opts.autoFit, bounds: opts.bbox });
  }

 // ---------- Cesium 专属能力声明 ----------
  add3dTiles(_url: string, _opts: Record<string, unknown> = {}): ServiceCapabilityInfo {
    throw new SdkError('CAPABILITY_UNSUPPORTED', '3D Tiles 需要 Cesium 引擎；OL 2D 引擎不支持三维瓦片渲染', {
      context: { requiredEngine: 'cesium', api: 'add3dTiles' },
    });
  }

  addI3s(_url: string, _opts: Record<string, unknown> = {}): ServiceCapabilityInfo {
    throw new SdkError('CAPABILITY_UNSUPPORTED', 'I3S 需要 Cesium 引擎；OL 2D 引擎不支持 I3S 渲染', {
      context: { requiredEngine: 'cesium', api: 'addI3s' },
    });
  }

  addTerrain(url: string, opts: TerrainOptions = {}): ServiceCapabilityInfo {
    void this.cached(`terrain:${url}`, () => fetchJson(`${url.replace(/\/+$/, '')}/layer.json`, opts))
      .catch(() => { /* 探测失败不影响能力声明 */ });
    throw new SdkError('CAPABILITY_UNSUPPORTED', '地形服务需要 Cesium / MapLibre 3D 引擎；OL 2D 引擎不支持地形起伏', {
      context: { requiredEngine: 'cesium', api: 'addTerrain' },
    });
  }

 // ---------- 批量加载 ----------
  async addServiceBatch(list: readonly ServiceBatchItem[], opts: ServiceBatchOptions = {}): Promise<ServiceBatchResult> {
    const result: ServiceBatchResult = { total: list.length, succeeded: [], failed: [] };
    const concurrency = Math.max(1, opts.concurrency ?? 4);
    let cursor = 0;
    let done = 0;
    const worker = async () => {
      while (cursor < list.length) {
        const item = list[cursor++];
        try {
          const fn = this.host[item.method];
          if (typeof fn !== 'function') throw new SdkError('INVALID_CONFIG', `未知服务加载方法：${item.method}`);
          const handle = await (fn as (...a: unknown[]) => unknown).apply(this.host, [...(item.args ?? []), item.opts ?? {}]) as LayerHandle;
          result.succeeded.push({ id: item.id ?? handle?.id, handle });
          opts.onSuccess?.(handle);
        } catch (err) {
          const sdkErr = err instanceof SdkError ? err : new SdkError('SERVICE_LOAD_FAILED', String(err), { cause: err });
          result.failed.push({ id: item.id, error: sdkErr });
          opts.onError?.(sdkErr);
          if (opts.continueOnError === false) break;
        }
        done++;
        opts.onProgress?.(done, list.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
    opts.onComplete?.();
    return result;
  }

  destroy(): void {
    this.active.forEach((h) => h.remove());
    this.active.clear();
    this.metadataCache.clear();
  }
}
