/**
 * 离线中文标注 / 本地字形（对齐 MapLibre 官方案例
 * use-locally-generated-ideographs 与 style-labels-with-local-fonts）。
 *
 * CJK 字符由 localIdeographFontFamily 使用本机字形直接绘制，不依赖远程 glyphs PBF；
 * text-font 使用跨平台本地字体栈，避免离线页面出现「方块字」或 glyphs 404 噪声。
 */

import type * as maplibregl from 'maplibre-gl';
import type { GeoJsonFeatureCollection } from '../../types';
import type { MapLibreLocalLabelOptions } from '../../types/maplibre';
import type { MapLibreLayerManager, MapLibreLayerRecord } from './maplibre-layers';
import { nextId } from './maplibre-utils';

/** 跨平台 CJK 本机字体栈，传给 maplibregl.Map({ localIdeographFontFamily }) */
export const DEFAULT_LOCAL_IDEOGRAPH_FONT_FAMILY =
  '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Source Han Sans SC", "Hiragino Sans GB", "Heiti SC", sans-serif';

/** 跨平台本地 text-font 栈，传给 symbol 层 layout.text-font */
export const DEFAULT_LOCAL_TEXT_FONT = [
  'Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', 'Hiragino Sans GB', 'sans-serif',
];

export interface MapLibreLocalLabelDeps {
  map: maplibregl.Map;
  layers: MapLibreLayerManager;
}

/** 生成不依赖远程 glyphs 的中文 symbol 标注样式规范 */
export function buildLocalLabelSpec(
  id: string,
  opts: MapLibreLocalLabelOptions = {},
): { sources: Array<[string, unknown]>; layers: Array<Record<string, unknown>> } {
  const sourceId = `wgs-s-${id}`;
  const layerId = `wgs-l-${id}-symbol`;
  return {
    sources: [[sourceId, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }]],
    layers: [{
      id: layerId,
      type: 'symbol',
      source: sourceId,
      layout: {
        'text-font': opts.textFont ?? DEFAULT_LOCAL_TEXT_FONT,
        'text-field': ['get', opts.textField ?? 'name'],
        'text-size': opts.fontSize ?? 16,
        'text-offset': opts.textOffset ?? [0, 0],
        'text-anchor': 'top',
        'text-allow-overlap': true,
        'text-optional': false,
      },
      paint: {
        'text-color': opts.textColor ?? '#0f172a',
        'text-halo-color': opts.haloColor ?? '#ffffff',
        'text-halo-width': opts.haloWidth ?? 1.5,
      },
    }],
  };
}

/** 注册离线中文标注图层：纯中文标签零 glyphs 请求，可随图层树统一显隐与排序 */
export function addLocalTextLabels(
  deps: MapLibreLocalLabelDeps,
  features: GeoJsonFeatureCollection,
  opts: MapLibreLocalLabelOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? nextId('local-labels');
  const spec = buildLocalLabelSpec(id, opts);
  const [, source] = spec.sources[0];
  (source as { data: GeoJsonFeatureCollection }).data = features;
  return deps.layers.register({
    id,
    name: opts.name ?? '离线中文标注',
    type: 'geojson',
    visible: true,
    minZoom: opts.minZoom,
    maxZoom: opts.maxZoom,
    zIndex: opts.zIndex,
    metadata: { localIdeograph: true, textFont: opts.textFont ?? DEFAULT_LOCAL_TEXT_FONT },
  }, spec);
}
