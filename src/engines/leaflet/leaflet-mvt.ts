/**
 * Leaflet MVT / PMTiles 矢量瓦片图层（Canvas 栅格化）。
 * 复用 shared/mvt-style 的 MapLibre Style 表达式求值与绘制逻辑，输出标准 L.GridLayer。
 */

import * as L from 'leaflet';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { PMTiles, TileType } from 'pmtiles';
import {
  DEFAULT_STYLE_LAYERS, buildCanvas, drawFeature, fetchJson, prepareStyleLayers,
  resolveTileUrl, vectorSourceFromStyle,
} from '../../shared/mvt-style';
import type { MvtProviderOptions, StyleDoc, StyleLayer, StyleSource } from '../../shared/mvt-style';

export interface LeafletMvtOptions extends MvtProviderOptions {
  pane?: string;
  opacity?: number;
  tileSize?: number;
  /** PMTiles 归档地址（也可直接作为 url 传入） */
  pmtiles?: string;
}

interface ReadyState {
  layers: StyleLayer[];
  template?: string;
  pmtiles?: PMTiles;
  pmtilesMvt: boolean;
  pmtilesMinZoom: number;
  pmtilesMaxZoom: number;
  tileSize: number;
  tms: boolean;
}

/** 将 MVT 二进制瓦片按样式图层绘制到 Canvas */
export function renderMvtTile(
  buffer: ArrayBuffer | Uint8Array,
  zoom: number,
  layers: StyleLayer[],
): HTMLCanvasElement {
  const vectorTile = new VectorTile(new PbfReader(buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : buffer));
  return buildCanvas(zoom, layers, (ctx, pixelRatio) => {
    for (const layer of layers) {
      if (layer.type === 'background') continue;
      if ((layer.minzoom ?? 0) > zoom || (layer.maxzoom ?? 24) <= zoom) continue;
      const sourceLayer = layer['source-layer'];
      // 未指定 source-layer 时渲染瓦片内全部图层（默认样式 / 单源 PMTiles 归档）
      const vtLayers = sourceLayer
        ? (vectorTile.layers[sourceLayer] ? [vectorTile.layers[sourceLayer]] : [])
        : Object.values(vectorTile.layers);
      for (const vtLayer of vtLayers) {
        for (let i = 0; i < vtLayer.length; i++) {
          drawFeature(ctx, vtLayer.feature(i), layer, zoom, pixelRatio);
        }
      }
    }
  });
}

function isJsonObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/** 解析 Style URL / 对象 / TileJSON，得到 template 与渲染图层列表 */
export async function resolveMvtStyle(opts: LeafletMvtOptions): Promise<ReadyState> {
  const fetchImpl = opts.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  let styleDoc: StyleDoc | null = null;
  const rawStyle = opts.style;
  if (isJsonObject(rawStyle)) {
    styleDoc = rawStyle as unknown as StyleDoc;
  } else if (typeof rawStyle === 'string' && rawStyle.trim()) {
    const text = rawStyle.trim();
    if (text.startsWith('{')) {
      try { styleDoc = JSON.parse(text) as StyleDoc; } catch { /* fall through */ }
    }
    if (!styleDoc && fetchImpl) {
      styleDoc = (await fetchJson(text, opts)) as StyleDoc;
    }
  }
  let source: StyleSource | undefined = styleDoc ? vectorSourceFromStyle(styleDoc, opts.source) : undefined;
  let template = opts.url;
  if (source?.tiles?.length) template = source.tiles[0];
  if (!template && source?.url && fetchImpl) {
    const tileJson = (await fetchJson(source.url, opts)) as { tiles?: string[] };
    template = tileJson.tiles?.[0];
  }
  const layers = styleDoc ? prepareStyleLayers(styleDoc, opts.source, opts.layers) : DEFAULT_STYLE_LAYERS;
  const archive = opts.pmtiles ?? (template && /^pmtiles:\/\//i.test(template)
    ? template.replace(/^pmtiles:\/\//i, '') : undefined);
  let pmtiles: PMTiles | undefined;
  let pmtilesMvt = false;
  let pmtilesMinZoom = 0;
  let pmtilesMaxZoom = 22;
  if (archive && typeof fetchImpl === 'function') {
    const sourceUrl = archive.replace(/^pmtiles:\/\//i, '');
    pmtiles = new PMTiles(sourceUrl);
    try {
      const header = await pmtiles.getHeader();
      pmtilesMvt = header.tileType === TileType.Mvt;
      pmtilesMinZoom = header.minZoom;
      pmtilesMaxZoom = header.maxZoom;
    } catch {
      pmtiles = undefined;
    }
  }
  return {
    layers,
    template,
    pmtiles,
    pmtilesMvt,
    pmtilesMinZoom,
    pmtilesMaxZoom,
    tileSize: opts.tileSize ?? 256,
    tms: opts.tms ?? source?.scheme === 'tms',
  };
}

/** 创建按独立 pane 挂载的 MVT / PMTiles GridLayer */
export function createLeafletMvtLayer(options: LeafletMvtOptions): L.GridLayer {
  let ready: Promise<ReadyState> | null = null;
  let cached: ReadyState | null = null;
  let layer: MvtGridLayer;
  const getReady = (): Promise<ReadyState> => {
    if (!ready) {
      ready = resolveMvtStyle(options).then((s) => {
        cached = s;
        if (s.pmtiles && layer) {
          // 归档最高级别以下由 Leaflet 自动放大显示，避免直接请求不存在的 z > maxZoom 瓦片
          const gOpts = layer.options as L.GridLayerOptions;
          gOpts.minNativeZoom = s.pmtilesMinZoom;
          gOpts.maxNativeZoom = s.pmtilesMaxZoom;
          if ((layer as unknown as { _map?: L.Map })._map) layer.redraw();
        }
        return s;
      });
    }
    return ready;
  };

  class MvtGridLayer extends L.GridLayer {
    constructor() {
      super({ tileSize: options.tileSize ?? 256, minZoom: options.minimumLevel ?? 0, maxZoom: options.maximumLevel ?? 19, opacity: options.opacity ?? 1 });
    }

    createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
      const tile = document.createElement('canvas');
      const size = options.tileSize ?? 256;
      tile.width = size;
      tile.height = size;
      tile.style.width = `${size}px`;
      tile.style.height = `${size}px`;
      tile.className = 'wgs-mvt-tile';

      void getReady().then(async (state) => {
        const z = Math.max(0, Math.min(22, coords.z));
        // 归档仅含低级别瓦片时，取祖先级别并放大绘制，保证放大后仍有内容
        const nativeZ = state.pmtiles ? Math.min(z, state.pmtilesMaxZoom) : z;
        const k = z - nativeZ;
        const x = coords.x >> k;
        const rawY = coords.y >> k;
        const y = state.tms ? (1 << nativeZ) - 1 - rawY : rawY;
        const scale = 1 << k;
        const dx = (coords.x - (x << k)) * size;
        const dy = (coords.y - (rawY << k)) * size;
        const draw = (source: HTMLCanvasElement | HTMLImageElement): void => {
          const ctx = tile.getContext('2d');
          if (!ctx) return;
          ctx.clearRect(0, 0, size, size);
          ctx.drawImage(source, -dx, -dy, size * scale, size * scale);
        };
        if (state.pmtiles) {
          const data = await state.pmtiles.getZxy(nativeZ, x, y);
          if (!data) { done(undefined, tile); return; }
          if (state.pmtilesMvt) {
            draw(renderMvtTile(data.data, nativeZ, state.layers));
          } else {
            const blob = new Blob([data.data]);
            const url = URL.createObjectURL(blob);
            await new Promise<void>((resolve) => {
              const img = new Image();
              img.onload = () => { draw(img); URL.revokeObjectURL(url); resolve(); };
              img.onerror = () => { URL.revokeObjectURL(url); resolve(); };
              img.src = url;
            });
          }
          done(undefined, tile);
          return;
        }
        if (!state.template) { done(undefined, tile); return; }
        const url = resolveTileUrl(state.template, z, coords.x, y, options);
        const resp = await (options.fetchImpl ?? fetch)(url, { headers: options.headers as HeadersInit | undefined });
        if (!resp.ok) { done(new Error(`MVT 瓦片请求失败：${resp.status}`), tile); return; }
        const buf = await resp.arrayBuffer();
        if (!buf.byteLength) { done(undefined, tile); return; }
        draw(renderMvtTile(buf, z, state.layers));
        done(undefined, tile);
      }).catch((err) => done(err as Error, tile));
      return tile;
    }

    /** 供图层树刷新使用 */
    refreshStyle(): Promise<ReadyState> {
      ready = null;
      cached = null;
      return getReady().then((s) => { this.redraw(); return s; });
    }

    getState(): ReadyState | null { return cached; }
  }

  layer = new MvtGridLayer();
  // GridLayer 构造不接受 pane，与离线经纬网一致，挂载后写回 pane
  if (options.pane) {
    (layer as unknown as { options: L.GridLayerOptions }).options.pane = options.pane;
  }
  return layer;
}
