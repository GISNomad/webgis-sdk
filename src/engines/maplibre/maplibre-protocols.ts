/**
 * MLT（MapLibre Tiles）与 addProtocol 矢量瓦片属性变换。
 *
 * 对齐 MapLibre 官方案例：
 * - display-a-map-with-mlt（MLT 编码矢量瓦片与 Style JSON）
 * - use-addprotocol-to-transform-feature-properties（pbf + @mapbox/vector-tile + vt-pbf 属性改写）
 */

import * as maplibregl from 'maplibre-gl';
import { PbfReader } from 'pbf';
import { VectorTile } from '@mapbox/vector-tile';
import vtPbf from 'vt-pbf';
import type { MapLibreLayerManager, MapLibreLayerRecord } from './maplibre-layers';
import { nextId, whenStyleReady } from './maplibre-utils';

type MLMap = maplibregl.Map;

const DEFAULT_MLT_STYLE = 'https://demotiles.maplibre.org/tiles-mlt/plain.json';
const DEFAULT_GLYPHS_URL = 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf';

export interface MapLibreAttributeTransformOptions {
  /** 自定义协议名，默认 wgs-transform */
  protocol?: string;
  /** 需要变换的属性字段，默认 ['NAME', 'ABBREV'] */
  fields?: string[];
  /** 自定义属性变换回调；默认按官方案例反转字符串 */
  transform?: (layerId: string, properties: Record<string, unknown>) => Record<string, unknown>;
  /** 匹配的原始瓦片 URL 前缀，设置后自动通过 map.setTransformRequest 改写 */
  urlPrefix?: string;
}

export interface MapLibreAttributeTransformHandle {
  protocol: string;
  /** 卸载协议与请求改写；若 map 未传则不处理 transformRequest */
  uninstall(): void;
}

/** 注册 addProtocol 属性变换协议：解码 MVT → 改写要素属性 → 重编码为 PBF */
export function registerAttributeTransformProtocol(
  opts: MapLibreAttributeTransformOptions = {},
): MapLibreAttributeTransformHandle {
  const protocol = opts.protocol ?? 'wgs-transform';
  const fields = opts.fields ?? ['NAME', 'ABBREV'];
  const transform = opts.transform ?? ((_layerId, properties) => {
    const next = { ...properties };
    for (const field of fields) {
      const val = next[field];
      if (typeof val === 'string') next[field] = val.split('').reverse().join('');
    }
    return next;
  });

  maplibregl.addProtocol(protocol, async (request) => {
    const url = request.url.replace(`${protocol}://`, '');
    const response = await fetch(url);
    if (!response.ok) throw new Error(`属性变换瓦片请求失败：${response.status}`);
    const data = await response.arrayBuffer();
    const tile = new VectorTile(new PbfReader(data));
    const layers = Object.entries(tile.layers).reduce<Record<string, unknown>>((acc, [layerId, layer]) => {
      acc[layerId] = {
        ...layer,
        feature: (index: number) => {
          const feature = layer.feature(index);
          feature.properties = transform(layerId, feature.properties ?? {});
          return feature;
        },
      };
      return acc;
    }, {});
    const encoded = vtPbf({ layers: layers as never });
    return { data: encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength) };
  });

  return {
    protocol,
    uninstall: () => {
      maplibregl.removeProtocol(protocol);
    },
  };
}

/** 对指定瓦片 URL 启用属性变换（setTransformRequest） */
export function enableAttributeTransformForPrefix(
  map: MLMap,
  protocol: string,
  urlPrefix: string,
): void {
  map.setTransformRequest((url: string, resourceType: string) => {
    if (url.startsWith(urlPrefix) && resourceType === 'Tile') {
      return { url: `${protocol}://${url}` };
    }
    return undefined;
  });
}

export interface MapLibreMltStyleOptions {
  id?: string;
  name?: string;
  /** MLT Style JSON 地址 */
  styleUrl?: string;
  /** 只加载指定 source（默认取样式中的 vector/MLT 源） */
  sourceKey?: string;
  glyphs?: string;
}

/** 从 MLT Style JSON 提取矢量源与图层，注册到现有样式（保留离线网格与页面壳） */
export async function addMltStyle(
  deps: { map: MLMap; layers: MapLibreLayerManager },
  opts: MapLibreMltStyleOptions = {},
): Promise<MapLibreLayerRecord> {
  const styleUrl = opts.styleUrl ?? DEFAULT_MLT_STYLE;
  const response = await fetch(styleUrl);
  if (!response.ok) throw new Error(`MLT 样式加载失败：${response.status}`);
  const style = await response.json() as {
    sources?: Record<string, unknown>;
    layers?: Array<Record<string, unknown>>;
    glyphs?: string;
  };
  const id = opts.id ?? nextId('mlt');
  const sourceKey = opts.sourceKey ?? Object.keys(style.sources ?? {})
    .find((key) => (style.sources?.[key] as { type?: string })?.type === 'vector');
  if (!sourceKey) throw new Error('MLT 样式中未找到 vector 源');
  const sources: Array<[string, unknown]> = [[`wgs-s-${id}-${sourceKey}`, style.sources?.[sourceKey]]];
  const layers = (style.layers ?? []).filter((l) => l.source === sourceKey || l.type === 'background')
    .map((l) => {
      const next: Record<string, unknown> = { ...l, id: `wgs-l-${id}-${l.id}` };
      if (l.source) next.source = `wgs-s-${id}-${l.source}`;
      else delete next.source;
      return next;
    });
  whenStyleReady(deps.map, () => {
    if (!deps.map.getStyle().glyphs) deps.map.setGlyphs(opts.glyphs ?? style.glyphs ?? DEFAULT_GLYPHS_URL);
  });
  return deps.layers.register({
    id, name: opts.name ?? 'MLT 矢量瓦片', type: 'mvt',
    metadata: { mltStyleUrl: styleUrl, sourceKey },
  }, { sources, layers });
}
