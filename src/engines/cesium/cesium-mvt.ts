import * as Cesium from 'cesium';
import { VectorTile } from '@mapbox/vector-tile';
import type { VectorTileFeatureLike, VectorTileLayerLike } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { PMTiles, TileType } from 'pmtiles';
import type { Bounds } from '../../types/common';
import type { GeoJsonGeometry, LngLat } from '../../types';

export interface MvtPickedFeature {
  /** 瓦片源图层名 */
  sourceLayer: string;
  /** 稳定要素键：z/x/y:sourceLayer:index，可传给 getFeatureById */
  featureId: string;
  properties: Record<string, unknown>;
  /** EPSG:4326 GeoJSON 几何，用于独立样式与高亮 */
  geometry: GeoJsonGeometry | null;
  tile: { z: number; x: number; y: number };
}

export interface MvtVectorProviderExtension {
  pickAtLngLat(lngLat: LngLat, zoom: number, opts?: { pixelTolerance?: number }): Promise<MvtPickedFeature | null>;
  getFeatureById(featureId: string): Promise<MvtPickedFeature | null>;
}

import {
  DEFAULT_STYLE_LAYERS, drawRing, drawFeature, buildCanvas, vectorSourceFromStyle,
  resolveTileUrl, fetchJson, baseUrlOf, isPmtilesUrl, prepareStyleLayers, evalFilter,
} from '../../shared/mvt-style';
import type { StyleLayer, StyleSource, StyleDoc, MvtProviderOptions } from '../../shared/mvt-style';
export type { StyleSource, Rgba, StyleLayer, StyleDoc, MvtProviderOptions } from '../../shared/mvt-style';


const PICK_PIXEL_RATIO = 2;
const PICK_CACHE_LIMIT = 48;
const MERCATOR_MAX_LAT = 85.05112878;

/** WebMercator 瓦片像素 → EPSG:4326；Y 必须按墨卡托反算，纬度线性插值会偏移数十像素 */
function tilePixelToLngLat(x: number, y: number, z: number, px: number, py: number): LngLat {
  const n = 1 << z;
  const lon = ((x + px / 256) / n) * 360 - 180;
  const mercY = 1 - 2 * ((y + py / 256) / n);
  const lat = Math.atan(Math.sinh(mercY * Math.PI)) * (180 / Math.PI);
  return [lon, lat];
}

/** EPSG:4326 → 瓦片内 PICK_PIXEL_RATIO 倍分辨率像素坐标 */
function lngLatToTilePixel(lngLat: LngLat, x: number, y: number, z: number): [number, number] {
  const n = 1 << z;
  const latRad = Cesium.Math.toRadians(Math.max(-MERCATOR_MAX_LAT, Math.min(MERCATOR_MAX_LAT, lngLat[1])));
  const mercY = Math.log(Math.tan(Math.PI / 4 + latRad / 2)) / Math.PI;
  const u = ((lngLat[0] + 180) / 360) * n - x;
  const v = ((1 - mercY) / 2) * n - y;
  return [u * 256 * PICK_PIXEL_RATIO, v * 256 * PICK_PIXEL_RATIO];
}
/** 避开过低通道值，防止 Canvas 预乘/反预乘导致 8-bit 颜色量化失真 */
const PICK_COLOR_BASE = 0x101010;

/** picking 颜色编码：低字节进 R、中字节进 G、高字节进 B */
export function encodePickColor(colorId: number): string {
  return `rgb(${colorId & 255},${(colorId >> 8) & 255},${(colorId >> 16) & 255})`;
}

/** 与 encodePickColor 严格互逆，返回相对 PICK_COLOR_BASE 的要素序号 */
export function decodePickColorIndex(r: number, g: number, b: number, base = PICK_COLOR_BASE): number {
  return r + (g << 8) + (b << 16) - base;
}

interface PickTile {
  canvas: HTMLCanvasElement;
  /** 颜色编码 → 要素，供 pickAtLngLat 反查 */
  entries: Map<string, MvtPickedFeature>;
  /** featureId → 要素，供 setMvtFeatureStyle 按 id 查询 */
  byId: Map<string, MvtPickedFeature>;
  rect: Cesium.Rectangle;
}

/** 在 picking canvas 上绘制要素并同时给出 EPSG:4326 几何 */
function drawPickingFeature(
  ctx: CanvasRenderingContext2D,
  feature: VectorTileFeatureLike,
  layer: StyleLayer,
  color: string,
  toLngLat: (px: number, py: number) => LngLat,
): GeoJsonGeometry | null {
  const scale = 256 / Math.max(1, feature.extent || 4096);
  const geometry = feature.loadGeometry();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);

  if (layer.type === 'fill' && feature.type === 3) {
    if (!geometry.length) return null;
    ctx.beginPath();
    for (const ring of geometry) drawRing(ctx, ring, scale, true);
    ctx.fill('evenodd');
    ctx.stroke();
    return {
      type: 'Polygon',
      coordinates: geometry.map((ring) => {
        const pts = ring.map((p) => toLngLat(p.x * scale, p.y * scale));
        if (pts.length > 1) pts.push([...pts[0]]);
        return pts;
      }),
    };
  }
  if (layer.type === 'line' && (feature.type === 2 || feature.type === 3)) {
    if (!geometry.length) return null;
    ctx.beginPath();
    for (const line of geometry) drawRing(ctx, line, scale, feature.type === 3);
    ctx.stroke();
    const coords = geometry.map((line) => line.map((p) => toLngLat(p.x * scale, p.y * scale)));
    return coords.length === 1
      ? { type: 'LineString', coordinates: coords[0] }
      : { type: 'MultiLineString', coordinates: coords };
  }
  if ((layer.type === 'circle' || layer.type === 'symbol') && feature.type === 1) {
    const points: LngLat[] = [];
    for (const group of geometry) {
      for (const p of group) {
        const x = p.x * scale, y = p.y * scale;
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        points.push(toLngLat(x, y));
      }
    }
    return points.length === 1
      ? { type: 'Point', coordinates: points[0] }
      : { type: 'MultiPoint', coordinates: points };
  }
  return null;
}

function buildPickTile(
  z: number,
  x: number,
  y: number,
  bytes: Uint8Array | ArrayBuffer | undefined,
  layers: StyleLayer[],
  sourceName?: string,
): PickTile {
  const canvas = document.createElement('canvas');
  canvas.width = 256 * PICK_PIXEL_RATIO;
  canvas.height = 256 * PICK_PIXEL_RATIO;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const entries = new Map<string, MvtPickedFeature>();
  const byId = new Map<string, MvtPickedFeature>();
  const rect = new Cesium.WebMercatorTilingScheme().tileXYToRectangle(x, y, z);
  const toLngLat = (px: number, py: number): LngLat => tilePixelToLngLat(x, y, z, px, py);
  if (ctx && bytes && bytes.byteLength) {
    ctx.scale(PICK_PIXEL_RATIO, PICK_PIXEL_RATIO);
    const vt = new VectorTile(new PbfReader(bytes));
    let colorId = PICK_COLOR_BASE;
    const drawn = new Set<string>();
    // 面优先于点、点优先于线：同一要素被多个 style layer 引用时保留最易命中的几何
    const pickOrder = { fill: 0, circle: 1, symbol: 1, line: 2 };
    const orderedLayers = [...layers].sort(
      (a, b) => (pickOrder[a.type as keyof typeof pickOrder] ?? 3) - (pickOrder[b.type as keyof typeof pickOrder] ?? 3),
    );
    for (const layer of orderedLayers) {
      if ((layer.minzoom ?? 0) > z || (layer.maxzoom ?? 24) <= z) continue;
      if (layer.type === 'background') continue;
      if (sourceName && layer.source && layer.source !== sourceName) continue;
      const layerName = layer['source-layer'];
      const vtLayers: VectorTileLayerLike[] = layerName
        ? (vt.layers[layerName] ? [vt.layers[layerName]] : [])
        : Object.values(vt.layers);
      for (const vtLayer of vtLayers) {
        for (let i = 0; i < vtLayer.length; i++) {
          const featureId = `${z}/${x}/${y}:${vtLayer.name}:${i}`;
          if (drawn.has(featureId)) continue;
          const feature = vtLayer.feature(i);
          if (!evalFilter(layer.filter, z, feature.properties ?? {})) continue;
          const color = encodePickColor(colorId);
          const geometry = drawPickingFeature(ctx, feature, layer, color, toLngLat);
          if (!geometry) continue;
          drawn.add(featureId);
          const picked: MvtPickedFeature = {
            sourceLayer: vtLayer.name,
            featureId,
            properties: feature.properties ?? {},
            geometry,
            tile: { z, x, y },
          };
          entries.set(String(colorId - PICK_COLOR_BASE), picked);
          byId.set(picked.featureId, picked);
          colorId += 1;
          if (colorId > 0xffffff) break;
        }
      }
    }
  }
  return { canvas, entries, byId, rect };
}

/** 创建 MVT/PBF Buffer → 样式 Canvas 的通用 ImageryProvider */
function createRasterizedVectorProvider(config: {
  getTileBytes: (z: number, x: number, y: number, signal?: AbortSignal) => Promise<Uint8Array | ArrayBuffer | undefined>;
  layers: StyleLayer[];
  minimumLevel: number;
  maximumLevel: number;
  rectangle?: Cesium.Rectangle;
  credit?: string;
  sourceName?: string;
}): Cesium.ImageryProvider {
  const { getTileBytes, layers, minimumLevel, maximumLevel, rectangle, credit } = config;
  const tilingScheme = new Cesium.WebMercatorTilingScheme();
  // TileJSON/PMTiles 的 bounds 常四舍五入到 85.051129，略超 WebMercator 上限，需与投影范围求交
  const safeRectangle = rectangle
    ? Cesium.Rectangle.intersection(rectangle, tilingScheme.rectangle) ?? tilingScheme.rectangle
    : tilingScheme.rectangle;
  const pickCache = new Map<string, PickTile>();
  const pickPending = new Map<string, Promise<PickTile>>();
  const cachePickTile = (z: number, x: number, y: number, tile: PickTile) => {
    const key = `${z}/${x}/${y}`;
    pickCache.delete(key);
    pickCache.set(key, tile);
    while (pickCache.size > PICK_CACHE_LIMIT) {
      const oldest = pickCache.keys().next().value;
      if (oldest === undefined) break;
      pickCache.delete(oldest);
    }
  };
  const ensurePickTile = async (z: number, x: number, y: number): Promise<PickTile> => {
    const key = `${z}/${x}/${y}`;
    const existing = pickCache.get(key);
    if (existing) {
      pickCache.delete(key);
      pickCache.set(key, existing);
      return existing;
    }
    const pending = pickPending.get(key);
    if (pending) return pending;
    const task = (async () => {
      try {
        const bytes = await getTileBytes(z, x, y);
        const tile = buildPickTile(z, x, y, bytes, layers, config.sourceName);
        cachePickTile(z, x, y, tile);
        return tile;
      } catch {
        // 归档 Range 请求失败时返回空瓦片，不中断其它层级与其它图层的拾取
        const empty = buildPickTile(z, x, y, undefined, layers, config.sourceName);
        cachePickTile(z, x, y, empty);
        return empty;
      } finally {
        pickPending.delete(key);
      }
    })();
    pickPending.set(key, task);
    return task;
  };

  const provider = {
    tilingScheme,
    tileWidth: 256,
    tileHeight: 256,
    minimumLevel,
    maximumLevel,
    rectangle: safeRectangle,
    credit: typeof credit === 'string' && credit.trim() ? new Cesium.Credit(credit) : undefined,
    hasAlphaChannel: true,
    ready: true,
    async requestImage(x: number, y: number, level: number, request?: { cancellationSignal?: AbortSignal }): Promise<HTMLCanvasElement | undefined> {
      try {
        const signal = request?.cancellationSignal;
        const bytes = await getTileBytes(level, x, y, signal);
        if (!bytes || (bytes.byteLength ?? 0) === 0) {
          return buildCanvas(level, layers, () => undefined);
        }
        cachePickTile(level, x, y, buildPickTile(level, x, y, bytes, layers, config.sourceName));
        const vt = new VectorTile(new PbfReader(bytes));
        return buildCanvas(level, layers, (ctx, pixelRatio) => {
          for (const layer of layers) {
            if ((layer.minzoom ?? 0) > level || (layer.maxzoom ?? 24) <= level) continue;
            if (layer.type === 'background') continue;
            if (config.sourceName && layer.source && layer.source !== config.sourceName) continue;
            const layerName = layer['source-layer'];
            // 未指定 source-layer 时渲染瓦片内全部图层（默认样式 / 单源 PMTiles 归档）
            const vtLayers: VectorTileLayerLike[] = layerName
              ? (vt.layers[layerName] ? [vt.layers[layerName]] : [])
              : Object.values(vt.layers);
            for (const vtLayer of vtLayers) {
              for (let i = 0; i < vtLayer.length; i++) {
                drawFeature(ctx, vtLayer.feature(i), layer, level, pixelRatio);
              }
            }
          }
        });
      } catch {
        return undefined;
      }
    },
    async pickAtLngLat(lngLat: LngLat, zoom: number, opts?: { pixelTolerance?: number }): Promise<MvtPickedFeature | null> {
      // 相机高度反推的 zoom 与 Cesium 实际渲染瓦片级别常有 1~2 级偏差，逐级尝试直到命中
      const base = Math.round(zoom);
      const levels = [base, base + 1, base - 1, base + 2, maximumLevel];
      const tried = new Set<number>();
      const tol = Math.max(0, Math.min(16, Math.round((opts?.pixelTolerance ?? 4) * PICK_PIXEL_RATIO)));
      const size = tol * 2 + 1;
      const carto = Cesium.Cartographic.fromDegrees(lngLat[0], lngLat[1]);
      for (const rawZ of levels) {
        const z = Math.max(minimumLevel, Math.min(maximumLevel, rawZ));
        if (tried.has(z)) continue;
        tried.add(z);
        const xy = tilingScheme.positionToTileXY(carto, z);
        if (!xy) continue;
        const tile = await ensurePickTile(z, xy.x, xy.y);
        const ctx = tile.canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) continue;
        const [cxF, cyF] = lngLatToTilePixel(lngLat, xy.x, xy.y, z);
        const cx = Math.round(cxF), cy = Math.round(cyF);
        const x0 = cx - tol, y0 = cy - tol;
        if (x0 < 0 || y0 < 0 || x0 + size > tile.canvas.width || y0 + size > tile.canvas.height) continue;
        const img = ctx.getImageData(x0, y0, size, size).data;
        let best: MvtPickedFeature | null = null;
        let bestDist = Infinity;
        for (let py = 0; py < size; py++) {
          for (let px = 0; px < size; px++) {
            const o = (py * size + px) * 4;
            if (img[o + 3] < 128) continue;
            const entry = tile.entries.get(String(decodePickColorIndex(img[o], img[o + 1], img[o + 2])));
            if (!entry) continue;
            const dist = Math.hypot(px - tol, py - tol);
            if (dist < bestDist) { bestDist = dist; best = entry; }
          }
        }
        if (best) return best;
      }
      return null;
    },
    async getFeatureById(featureId: string): Promise<MvtPickedFeature | null> {
      const m = /^(\d+)\/(\d+)\/(\d+):(.+):(\d+)$/.exec(featureId);
      if (!m) return null;
      const tile = await ensurePickTile(Number(m[1]), Number(m[2]), Number(m[3]));
      return tile.byId.get(featureId) ?? null;
    },
  } as unknown as Cesium.ImageryProvider & MvtVectorProviderExtension;
  return provider;
}

/** 创建 MVT 矢量瓦片 ImageryProvider（Canvas 栅格化；URL 为 PMTiles 归档时复用同一渲染管道） */
export async function createMvtImageryProvider(options: MvtProviderOptions): Promise<Cesium.ImageryProvider> {
  const rawUrl = options.url?.trim();
  if (rawUrl && isPmtilesUrl(rawUrl)) {
    return createPmtilesImageryProvider(rawUrl.replace(/^pmtiles:\/\//i, ''), options);
  }
  const fetchImpl = options.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchImpl) throw new Error('MVT 图层需要 fetch 支持');

  let layers: StyleLayer[] = DEFAULT_STYLE_LAYERS;
  let vectorSource: StyleSource | undefined;
  let sourceName = options.source;
  let template = options.url;
  let minZoom = options.minimumLevel ?? 0;
  let maxZoom = options.maximumLevel ?? 18;
  let bounds = options.bounds;
  let credit = options.credit;
  const tms = Boolean(options.tms);

  if (typeof options.style === 'string' || (options.style && typeof options.style === 'object' && 'layers' in options.style)) {
    const style: StyleDoc = typeof options.style === 'string'
      ? await fetchJson(baseUrlOf(options.style), options) as StyleDoc
      : options.style as StyleDoc;
    vectorSource = vectorSourceFromStyle(style, sourceName);
    sourceName = sourceName ?? (vectorSource ? Object.keys(style.sources ?? {}).find((k) => style.sources?.[k] === vectorSource) : undefined);
    layers = prepareStyleLayers(style, sourceName, options.layers);
    credit = credit ?? (typeof style.attribution === 'string' ? style.attribution : vectorSource?.attribution);
    if (vectorSource?.url) {
      const tileJson = await fetchJson(baseUrlOf(vectorSource.url), options) as {
        tiles?: string[]; minzoom?: number; maxzoom?: number; bounds?: number[]; attribution?: string;
      };
      template = template ?? tileJson.tiles?.[0];
      minZoom = Math.max(minZoom, tileJson.minzoom ?? vectorSource.minzoom ?? 0);
      maxZoom = Math.min(maxZoom, tileJson.maxzoom ?? vectorSource.maxzoom ?? 18);
      bounds = bounds ?? (tileJson.bounds?.length === 4 ? tileJson.bounds as Bounds : undefined);
      credit = credit ?? tileJson.attribution;
    }
    template = template ?? vectorSource?.tiles?.[0];
    minZoom = Math.max(minZoom, vectorSource?.minzoom ?? 0);
    if (!options.maximumLevel && vectorSource?.maxzoom != null) maxZoom = Math.min(maxZoom, vectorSource.maxzoom);
  } else if (!template) {
    throw new Error('MVT 图层需要提供 style（Style URL / 对象）或 url（瓦片模板）');
  }

  if (!template) throw new Error('MVT 样式未找到可用的 vector tiles 模板');
  template = baseUrlOf(template);
  const tileScheme = vectorSource?.scheme;
  const useTms = tms || tileScheme === 'tms';
  const rectangle = bounds?.length === 4
    ? Cesium.Rectangle.fromDegrees(bounds[0], bounds[1], bounds[2], bounds[3])
    : undefined;

  return createRasterizedVectorProvider({
    layers,
    sourceName,
    minimumLevel: minZoom,
    maximumLevel: maxZoom,
    rectangle,
    credit,
    async getTileBytes(z, x, y, signal) {
      // Cesium 统一使用 XYZ（y 向下）瓦片编号；TMS 源需在请求时翻转 y
      const ty = useTms ? (1 << z) - 1 - y : y;
      const resp = await fetchImpl(resolveTileUrl(template!, z, x, ty, options), {
        signal: signal as RequestInit['signal'],
        headers: options.headers as HeadersInit | undefined,
      });
      if (!resp.ok) return undefined;
      return new Uint8Array(await resp.arrayBuffer());
    },
  });
}

/** 创建 PMTiles 归档 ImageryProvider（MVT 走 Canvas 栅格化，栅格瓦片直出） */
export async function createPmtilesImageryProvider(url: string, options: MvtProviderOptions = {}): Promise<Cesium.ImageryProvider> {
  const archive = new PMTiles(baseUrlOf(url));
  const header = await archive.getHeader();
  const bounds: Bounds | undefined = Number.isFinite(header.minLon) && Number.isFinite(header.minLat)
    && Number.isFinite(header.maxLon) && Number.isFinite(header.maxLat)
    ? [header.minLon, header.minLat, header.maxLon, header.maxLat]
    : undefined;
  const rectangle = options.bounds?.length === 4
    ? Cesium.Rectangle.fromDegrees(options.bounds[0], options.bounds[1], options.bounds[2], options.bounds[3])
    : bounds?.length === 4
      ? Cesium.Rectangle.fromDegrees(bounds[0], bounds[1], bounds[2], bounds[3])
      : undefined;
  const minimumLevel = options.minimumLevel ?? header.minZoom;
  const maximumLevel = options.maximumLevel ?? header.maxZoom;

  if (header.tileType !== TileType.Mvt) {
    const mime = header.tileType === TileType.Png ? 'image/png'
      : header.tileType === TileType.Jpeg ? 'image/jpeg'
      : header.tileType === TileType.Webp ? 'image/webp'
      : header.tileType === TileType.Avif ? 'image/avif'
      : '';
    const scheme = new Cesium.WebMercatorTilingScheme();
    return {
      tilingScheme: scheme,
      tileWidth: 256,
      tileHeight: 256,
      minimumLevel,
      maximumLevel,
      rectangle: rectangle ? Cesium.Rectangle.intersection(rectangle, scheme.rectangle) ?? scheme.rectangle : scheme.rectangle,
      credit: options.credit ? new Cesium.Credit(options.credit) : undefined,
      hasAlphaChannel: true,
      async requestImage(x: number, y: number, level: number, request?: { cancellationSignal?: AbortSignal }): Promise<HTMLImageElement | undefined> {
        try {
          const resp = await archive.getZxy(level, x, y, request?.cancellationSignal ?? new AbortController().signal);
          if (!resp) return undefined;
          const blob = new Blob([resp.data], { type: mime });
          const objUrl = URL.createObjectURL(blob);
          return await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => { URL.revokeObjectURL(objUrl); resolve(img); };
            img.onerror = (e) => { URL.revokeObjectURL(objUrl); reject(e); };
            img.src = objUrl;
          });
        } catch {
          return undefined;
        }
      },
    } as unknown as Cesium.ImageryProvider;
  }

  let layers: StyleLayer[] = DEFAULT_STYLE_LAYERS;
  let credit = options.credit;
  let sourceName: string | undefined;
  if (typeof options.style === 'string' || (options.style && typeof options.style === 'object' && 'layers' in options.style)) {
    const style = typeof options.style === 'string'
      ? await fetchJson(baseUrlOf(options.style), options) as StyleDoc
      : options.style as StyleDoc;
    // PMTiles 归档只有一个隐式矢量源：仅当 style.sources 中确实声明了同名源时才按 source 过滤
    sourceName = options.source && style.sources && options.source in style.sources ? options.source : undefined;
    layers = prepareStyleLayers(style, sourceName, options.layers);
    credit = credit ?? (typeof style.attribution === 'string' ? style.attribution : undefined);
  }
  return createRasterizedVectorProvider({
    layers,
    sourceName,
    minimumLevel,
    maximumLevel,
    rectangle,
    credit,
    async getTileBytes(z, x, y, signal) {
      const resp = await archive.getZxy(z, x, y, signal ?? new AbortController().signal);
      return resp ? new Uint8Array(resp.data) : undefined;
    },
  });
}
