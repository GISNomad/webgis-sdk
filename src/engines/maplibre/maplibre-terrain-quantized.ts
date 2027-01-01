/**
 * Quantized Mesh（3D Tiles 地形）接入。
 *
 * 对齐官方案例 `add-3d-terrain-from-quantized-mesh-tiles`：
 * 通过 `maplibre-gl-3dtiles-terrain` 将 Cesium 风格 quantized-mesh 地形数据集
 * 注册成普通 `raster-dem` 协议源，重采样为 terrarium 瓦片，从而直接支持
 * `map.setTerrain()`、`queryTerrainElevation()`、hillshade 与 2D 图层贴地。
 *
 * 依赖按需动态加载，避免不使用该能力的宿主安装额外包。
 */

import * as maplibregl from 'maplibre-gl';
import type { LayerDef } from '../../types';
import type { MapLibreLayerManager } from './maplibre-layers';
import { nextId, whenStyleReady } from './maplibre-utils';

export interface MapLibreQuantizedBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface MapLibreQuantizedMeshOptions {
  /** Cesium layer.json 地址，例如 swisstopo 公开地形服务 */
  layerJsonUrl: string;
  /** 覆盖 layer.json 中的范围；同时用于 layer.json 缺少 available 字段时合成可用性 */
  boundsOverride?: MapLibreQuantizedBounds;
  /** 合成可用性的最大缩放级别，默认 14 */
  maxZoom?: number;
  /** 数据集署名（layer.json 未提供时使用） */
  attribution?: string;
  /** 地形夸张系数，默认 1.2 */
  exaggeration?: number;
  /** 是否同时叠加独立 hillshade 源与图层，默认 true */
  hillshade?: boolean;
  /** hillshade 强度，默认 0.4 */
  hillshadeExaggeration?: number;
  /** 额外协议后缀，同一页面多次接入不同数据集时自动区分 */
  protocol?: string;
  /** 外部注入 fetch，便于离线/测试环境替换 */
  fetchImpl?: typeof fetch;
  /** hillshade 图层名 */
  name?: string;
  zIndex?: number;
}

export interface MapLibreQuantizedMeshHandle {
  terrainSourceId: string;
  hillshadeLayerId?: string;
  protocol: string;
  dataset: unknown;
  /** 移除地形、hillshade 与协议注册 */
  remove(): void;
}

interface QuantizedDataset {
  available: Array<Array<{ startX: number; startY: number; endX: number; endY: number }> | undefined>;
  bounds: MapLibreQuantizedBounds;
  minZoom: number;
  maxZoom: number;
  attribution?: string;
  tileUrl: (z: number, x: number, y: number) => string;
}

interface QuantizedRegistration {
  protocol: string;
  sourceSpec: Record<string, unknown>;
  unregister: () => void;
}

export interface MapLibreQuantizedDeps {
  map: maplibregl.Map;
  layers: MapLibreLayerManager;
}

let protocolSeq = 0;

/** 按官方案例加载 quantized-mesh layer.json 并解析瓦片模板 */
export async function loadQuantizedMeshDataset(
  layerJsonUrl: string,
  options: { boundsOverride?: MapLibreQuantizedBounds; maxZoom?: number; attribution?: string; fetchImpl?: typeof fetch } = {},
): Promise<QuantizedDataset> {
  const plugin = await import('maplibre-gl-3dtiles-terrain');
  const originalFetch = globalThis.fetch;
  if (options.fetchImpl) {
    (globalThis as { fetch: typeof fetch }).fetch = options.fetchImpl;
  }
  try {
    return await plugin.loadQuantizedMeshDataset(layerJsonUrl, {
      boundsOverride: options.boundsOverride,
      maxZoom: options.maxZoom,
      attribution: options.attribution,
    }) as unknown as QuantizedDataset;
  } finally {
    if (options.fetchImpl) (globalThis as { fetch: typeof fetch }).fetch = originalFetch;
  }
}

/**
 * 接入 Quantized Mesh 地形；示例：
 * ```ts
 * await engine.addQuantizedMeshTerrain({
 *   layerJsonUrl: 'https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/layer.json',
 *   boundsOverride: { west: 5.6, south: 45.5, east: 11.0, north: 48.2 },
 *   maxZoom: 14,
 *   exaggeration: 1.2,
 * });
 * ```
 */
export async function addQuantizedMeshTerrain(
  deps: MapLibreQuantizedDeps,
  opts: MapLibreQuantizedMeshOptions,
): Promise<MapLibreQuantizedMeshHandle> {
  const plugin = await import('maplibre-gl-3dtiles-terrain');
  const decoder = await import('@here/quantized-mesh-decoder');
  const decode = (decoder.default ?? decoder) as unknown as (buffer: ArrayBuffer) => unknown;

  const dataset = await loadQuantizedMeshDataset(opts.layerJsonUrl, {
    boundsOverride: opts.boundsOverride,
    maxZoom: opts.maxZoom,
    attribution: opts.attribution,
    fetchImpl: opts.fetchImpl,
  });
  const protocol = opts.protocol ?? `quantized-mesh-${++protocolSeq}`;
  const registration = plugin.registerQuantizedMeshTerrain(maplibregl, {
    dataset, decode, protocol,
  }) as unknown as QuantizedRegistration;

  await new Promise<void>((resolve) => whenStyleReady(deps.map, resolve));
  const terrainSourceId = nextId('qm-terrain');
  deps.map.addSource(terrainSourceId, registration.sourceSpec as maplibregl.SourceSpecification);
  deps.map.setTerrain({ source: terrainSourceId, exaggeration: opts.exaggeration ?? 1.2 });

  let hillshadeLayerId: string | undefined;
  if (opts.hillshade !== false) {
    const hillshadeSourceId = nextId('qm-hillshade-source');
    deps.map.addSource(hillshadeSourceId, {
      ...registration.sourceSpec,
    } as maplibregl.SourceSpecification);
    hillshadeLayerId = nextId('qm-hillshade');
    const def: LayerDef = {
      id: hillshadeLayerId,
      name: opts.name ?? 'Quantized Mesh 山体阴影',
      type: 'terrain',
      source: hillshadeSourceId,
      zIndex: opts.zIndex ?? 5,
    };
    deps.layers.register(def, {
      sources: [[hillshadeSourceId, { ...registration.sourceSpec }]],
      layers: [{
        id: hillshadeLayerId,
        type: 'hillshade',
        source: hillshadeSourceId,
        paint: { 'hillshade-exaggeration': opts.hillshadeExaggeration ?? 0.4 },
      }],
    });
  }

  return {
    terrainSourceId,
    hillshadeLayerId,
    protocol,
    dataset,
    remove() {
      if (deps.map.getLayer(hillshadeLayerId ?? '')) deps.map.removeLayer(hillshadeLayerId!);
      if (hillshadeLayerId) deps.layers.remove(hillshadeLayerId);
      if (deps.map.getSource(terrainSourceId)) deps.map.removeSource(terrainSourceId);
      deps.map.setTerrain(null);
      registration.unregister();
    },
  };
}
