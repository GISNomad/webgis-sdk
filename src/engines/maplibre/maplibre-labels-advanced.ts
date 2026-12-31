/**
 * 标注与图标进阶：富文本标注、多语言切换、大小写、可变标注排布、
 * 标注下插层、符号过滤、代码生成图标与 GPU 图标旋转动画。
 *
 * 对齐 MapLibre 官方案例：
 * - display-and-style-rich-text-labels
 * - change-a-maps-language
 * - change-the-case-of-labels
 * - variable-label-placement-with-offset
 * - add-a-new-layer-below-labels
 * - filter-layer-symbols-using-global-state / filter-symbols-by-text-input
 * - generate-and-add-a-missing-icon-to-the-map / add-a-generated-icon-to-the-map
 * - animate-an-icon-on-the-gpu
 */

import * as maplibregl from 'maplibre-gl';
import type { GeoJsonFeatureCollection, LayerDef } from '../../types';
import type { MapLibreLayerManager } from './maplibre-layers';
import { DEFAULT_GLYPHS_URL } from './maplibre-terrain-advanced';
import { nextId, whenStyleReady } from './maplibre-utils';

export interface MapLibreLabelDeps {
  map: maplibregl.Map;
  layers?: MapLibreLayerManager;
}

export interface MapLibreRichTextSegment {
  field: string;
  scale?: number;
  color?: string;
  font?: string[];
  newline?: boolean;
}

export interface MapLibreVariableLabelOptions {
  id?: string;
  name?: string;
  features: GeoJsonFeatureCollection;
  textField?: unknown;
  iconField?: string;
  font?: string[];
  anchors?: Array<[string, [number, number]]>;
  sortKeyField?: string;
  zIndex?: number;
}

export interface MapLibreGeneratedIconOptions {
  id?: string;
  name?: string;
  features: GeoJsonFeatureCollection;
  /** 生成图标的绘制函数，默认绘制圆形徽标 */
  draw?: (ctx: CanvasRenderingContext2D, size: number) => void;
  size?: number;
  pixelRatio?: number;
  textField?: unknown;
  fallbackIcon?: string;
  zIndex?: number;
}

export interface MapLibreIconAnimationOptions {
  layerId: string;
  /** 每秒旋转角度 */
  degreesPerSecond?: number;
  /** 或用 icon-image 序列按帧切换 */
  frames?: string[];
  fps?: number;
}

/** 查找样式中第一个 symbol 图层 ID，作为「标注下方插层」的 beforeId */
export function findFirstSymbolLayerId(map: maplibregl.Map): string | undefined {
  return map.getStyle()?.layers?.find((l) => l.type === 'symbol')?.id;
}

/** 在首个标注层下方插入 source + layer，并交给图层管理器托管 */
export function insertLayerBelowLabels(
  deps: MapLibreLabelDeps,
  def: LayerDef,
  sourceSpec: Record<string, unknown>,
  layerSpec: Record<string, unknown>,
  beforeId?: string,
): void {
  const map = deps.map;
  const sourceId = String(layerSpec.source ?? def.id);
  const anchor = beforeId ?? findFirstSymbolLayerId(map);
  deps.layers?.register(def, { sources: [[sourceId, sourceSpec]], layers: [layerSpec] });
  if (anchor) {
    whenStyleReady(map, () => {
      if (map.getLayer(String(layerSpec.id)) && map.getLayer(anchor)) {
        try { map.moveLayer(String(layerSpec.id), anchor); } catch { /* 图层尚未挂载 */ }
      }
    });
  }
}

/** 富文本标注：format 表达式分段设置字号/字体/颜色，官方案例 display-and-style-rich-text-labels */
export function setRichTextLabels(
  map: maplibregl.Map,
  layerId: string,
  segments: MapLibreRichTextSegment[],
): void {
  const expr: unknown[] = ['format'];
  for (const seg of segments) {
    if (seg.newline) expr.push('\n', {});
    expr.push(['get', seg.field], {
      ...(seg.scale !== undefined ? { 'font-scale': seg.scale } : {}),
      ...(seg.color ? { 'text-color': seg.color } : {}),
      ...(seg.font ? { 'text-font': ['literal', seg.font] } : {}),
    });
  }
  whenStyleReady(map, () => {
    // 空白样式默认无 glyphs URL，富文本拉丁字符无法取字形；CJK 仍走 localIdeographFontFamily 本机字形
    if (!map.getStyle()?.glyphs) map.setGlyphs(DEFAULT_GLYPHS_URL);
    map.setLayoutProperty(layerId, 'text-field', expr as never);
  });
}

/** 将 text-field 表达式中的 name 字段替换为多语言取值，保留 format 富文本分段样式 */
function localizeTextField(tf: unknown, language: string, fieldTemplate?: string): unknown {
  const localized = fieldTemplate
    ? ['get', fieldTemplate.replace('{lang}', language)]
    : ['coalesce', ['get', `name:${language}`], ['get', `name_${language}`], ['get', 'name']];
  if (typeof tf === 'string') {
    return tf === 'name' || tf === 'name:en' || tf === '{name}' ? localized : tf;
  }
  if (!Array.isArray(tf)) return tf;
  if (tf.length === 2 && tf[0] === 'get' && (tf[1] === 'name' || tf[1] === 'name:en')) return localized;
  return tf.map((item) => localizeTextField(item, language, fieldTemplate));
}

/**
 * 多语言标注切换：把所有基于 name 的 text-field 改为 name:<lang>（并兼容 name_<lang>），
 * 支持 format 富文本分段内替换；可选 fieldTemplate 指定自定义字段模板如 'label_{lang}'。
 * 官方案例 change-a-maps-language
 */
export function setMapLanguage(
  map: maplibregl.Map,
  language: string,
  layerIds?: readonly string[],
  fieldTemplate?: string,
): string[] {
  const changed: string[] = [];
  whenStyleReady(map, () => {
    const layers = map.getStyle()?.layers ?? [];
    for (const layer of layers) {
      if (layer.type !== 'symbol') continue;
      if (layerIds && !layerIds.includes(layer.id)) continue;
      const tf = (layer.layout as Record<string, unknown> | undefined)?.['text-field'];
      const serialized = JSON.stringify(tf ?? '');
      if (!/"name(?::[^"]*)?"|"\{name\}"/.test(serialized)) continue;
      map.setLayoutProperty(layer.id, 'text-field', localizeTextField(tf, language, fieldTemplate) as never);
      changed.push(layer.id);
    }
  });
  return changed;
}

/** 标注大小写：text-transform，官方案例 change-the-case-of-labels */
export function setLabelCase(
  map: maplibregl.Map,
  layerId: string,
  mode: 'none' | 'uppercase' | 'lowercase',
): void {
  whenStyleReady(map, () => map.setLayoutProperty(layerId, 'text-transform', mode as never));
}

/** 可变锚点偏移标注：text-variable-anchor-offset + symbol-sort-key */
export function addVariablePlacementLabels(
  deps: MapLibreLabelDeps,
  opts: MapLibreVariableLabelOptions,
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-var-label');
  const sourceId = `${id}-src`;
  const anchors = opts.anchors ?? [
    ['top', [0, 1]], ['bottom', [0, -2]], ['left', [1, 0]], ['right', [-2, 0]],
  ];
  const srcSpec = { type: 'geojson', data: opts.features as never };
  const lyrSpec = {
    id, type: 'symbol', source: sourceId,
    layout: {
      'text-field': opts.textField ?? ['get', 'description'],
      'text-font': opts.font ?? ['Noto Sans Regular'],
      'text-variable-anchor-offset': anchors,
      'text-justify': 'auto',
      ...(opts.iconField ? { 'icon-image': ['get', opts.iconField] } : {}),
      ...(opts.sortKeyField ? { 'symbol-sort-key': ['get', opts.sortKeyField] } : {}),
    },
  };
  whenStyleReady(map, () => {
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    deps.layers?.register(
      { id, name: opts.name ?? '可变锚点标注', type: 'geojson' },
      { sources: [[sourceId, srcSpec]], layers: [lyrSpec], features: opts.features },
    );
    if (opts.zIndex !== undefined) deps.layers?.setZIndex(id, opts.zIndex);
  });
  return {
    id,
    remove() {
      whenStyleReady(map, () => {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      });
    },
  };
}

/** 符号过滤：按文本关键字或 ID 列表过滤指定 symbol 图层 */
export function setSymbolFilter(
  map: maplibregl.Map,
  layerId: string,
  opts: { keyword?: string; field?: string; ids?: Array<string | number>; idField?: string },
): void {
  const filter = opts.ids?.length
    ? ['in', ['get', opts.idField ?? 'id'], ['literal', opts.ids]]
    : opts.keyword
      ? ['in', opts.keyword.toLowerCase(), ['downcase', ['to-string', ['get', opts.field ?? 'name']]]]
      : null;
  whenStyleReady(map, () => map.setFilter(layerId, filter as never));
}

/** 代码生成图标并注册到 sprite：coalesce 降级到默认图标，官方案例 generate-and-add-a-missing-icon */
export function addGeneratedIcon(
  deps: MapLibreLabelDeps,
  opts: MapLibreGeneratedIconOptions,
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-gen-icon');
  const sourceId = `${id}-src`;
  const size = opts.size ?? 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (opts.draw) opts.draw(ctx, size);
    else {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = '#2563eb';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.round(size * 0.36)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', size / 2, size / 2 + 1);
    }
  }
  const srcSpec = { type: 'geojson', data: opts.features as never };
  const lyrSpec = {
    id, type: 'symbol', source: sourceId,
    layout: {
      'icon-image': ['coalesce', ['image', ['concat', ['get', 'icon'], '_11']], ['image', id]],
      'icon-size': 0.7,
      'text-field': opts.textField ?? ['get', 'title'],
      'text-offset': [0, 0.8],
      'text-anchor': 'top',
    },
  };
  whenStyleReady(map, () => {
    if (map.hasImage(id)) map.removeImage(id);
    map.addImage(id, { width: canvas.width, height: canvas.height, data: ctx?.getImageData(0, 0, size, size).data ?? new Uint8Array(size * size * 4) }, { pixelRatio: opts.pixelRatio ?? 1 } as never);
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    deps.layers?.register(
      { id, name: opts.name ?? '生成图标', type: 'geojson' },
      { sources: [[sourceId, srcSpec]], layers: [lyrSpec], features: opts.features },
    );
    if (opts.zIndex !== undefined) deps.layers?.setZIndex(id, opts.zIndex);
  });
  return {
    id,
    remove() {
      whenStyleReady(map, () => {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
        if (map.hasImage(id)) map.removeImage(id);
      });
    },
  };
}

/** GPU 图标动画：icon-rotate 逐帧旋转或 icon-image 序列切换，返回 stop */
export function startGpuIconAnimation(
  map: maplibregl.Map,
  opts: MapLibreIconAnimationOptions,
): { stop(): void } {
  let raf = 0;
  let timer: number | undefined;
  let angle = 0;
  let last = performance.now();
  let frame = 0;
  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    angle = (angle + (opts.degreesPerSecond ?? 60) * dt) % 360;
    if (map.getLayer(opts.layerId)) {
      map.setLayoutProperty(opts.layerId, 'icon-rotate', angle as never);
    }
    raf = requestAnimationFrame(tick);
  };
  if (opts.frames?.length) {
    timer = window.setInterval(() => {
      if (!map.getLayer(opts.layerId)) return;
      map.setLayoutProperty(opts.layerId, 'icon-image', opts.frames![frame++ % opts.frames!.length] as never);
    }, 1000 / Math.max(1, opts.fps ?? 8));
  } else {
    raf = requestAnimationFrame(tick);
  }
  return {
    stop() {
      if (raf) cancelAnimationFrame(raf);
      if (timer !== undefined) window.clearInterval(timer);
    },
  };
}
