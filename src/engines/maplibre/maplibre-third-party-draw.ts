/**
 * 第三方绘制控件集成。
 *
 * 对齐官方案例：
 * - `draw-geometries-with-terra-draw`（@watergis/maplibre-gl-terradraw）
 * - `draw-polygon-with-mapbox-gl-draw`（@mapbox/mapbox-gl-draw + 面积计算）
 *
 * 两个控件均按需动态加载，不污染不使用的示例与构建产物。
 */

import type * as maplibregl from 'maplibre-gl';
import { MAPBOX_DRAW_MAPLIBRE_STYLES } from './maplibre-draw-styles';

export interface MapLibreTerraDrawOptions {
  /** 启用的绘制模式；默认官方案例全模式 */
  modes?: string[];
  /** 是否展开工具条，默认 true */
  open?: boolean;
  position?: maplibregl.ControlPosition;
  /** 外部注入控件构造类，便于测试 */
  controlClass?: any;
}

export interface MapLibreTerraDrawHandle {
  control: any;
  remove(): void;
}

export const DEFAULT_TERRA_DRAW_MODES = [
  'point', 'linestring', 'polygon', 'rectangle', 'circle', 'freehand',
  'angled-rectangle', 'sensor', 'sector', 'select', 'delete-selection',
  'delete', 'download',
];

/** 挂载 Terra Draw 控件（官方案例 draw-geometries-with-terra-draw） */
export async function addTerraDrawControl(
  map: maplibregl.Map,
  opts: MapLibreTerraDrawOptions = {},
): Promise<MapLibreTerraDrawHandle> {
  let Control = opts.controlClass;
  if (!Control) {
    await import('@watergis/maplibre-gl-terradraw/dist/maplibre-gl-terradraw.css');
    const mod = await import('@watergis/maplibre-gl-terradraw');
    Control = mod.MaplibreTerradrawControl;
  }
  const control = new Control({
    modes: opts.modes ?? DEFAULT_TERRA_DRAW_MODES,
    open: opts.open !== false,
  });
  map.addControl(control, opts.position ?? 'top-left');
  return {
    control,
    remove() {
      if (control?.onRemove) control.onRemove(map);
      else if (control?.remove) control.remove();
    },
  };
}

export interface MapLibreMapboxDrawOptions {
  displayControlsDefault?: boolean;
  controls?: { polygon?: boolean; line_string?: boolean; point?: boolean; trash?: boolean; combine_features?: boolean; uncombine_features?: boolean };
  /** Mapbox Draw 图层样式，默认使用 MapLibre 6 兼容样式 */
  styles?: Array<Record<string, unknown>>;
  position?: maplibregl.ControlPosition;
  /** 外部注入 MapboxDraw 构造函数 */
  drawClass?: any;
}

export interface MapLibreMapboxDrawHandle {
  control: any;
  getAll(): { type: 'FeatureCollection'; features: Array<Record<string, unknown>> };
  getMode(): string;
  changeMode(mode: string): void;
  deleteAll(): void;
  remove(): void;
}

/**
 * 球面多边形面积（平方米），对齐官方案例 turf.area 的量级与语义。
 * 采用球面余量公式：A = R²/2 · |Σ (λ₂ − λ₁)(sin φ₁ + sin φ₂)|
 */
export function sphericalPolygonArea(features: Array<Record<string, unknown>>): number {
  const R = 6371008.8;
  let total = 0;
  for (const feature of features) {
    const geom = feature.geometry as { type?: string; coordinates?: unknown } | undefined;
    if (!geom) continue;
    const polygons: number[][][][] = [];
    if (geom.type === 'Polygon') polygons.push(geom.coordinates as number[][][]);
    else if (geom.type === 'MultiPolygon') polygons.push(...(geom.coordinates as number[][][][]));
    for (const rings of polygons) {
      for (let r = 0; r < rings.length; r++) {
        const ring = rings[r] as number[][];
        if (!ring || ring.length < 3) continue;
        let sum = 0;
        for (let i = 0; i < ring.length - 1; i++) {
          const [lng1, lat1] = ring[i];
          const [lng2, lat2] = ring[i + 1];
          const dLng = ((lng2 - lng1) * Math.PI) / 180;
          sum += dLng * (Math.sin((lat1 * Math.PI) / 180) + Math.sin((lat2 * Math.PI) / 180));
        }
        const area = Math.abs(sum) * R * R / 2;
        total += r === 0 ? area : -area;
      }
    }
  }
  return total;
}

/** 挂载 Mapbox GL Draw 控件并修正 MapLibre CSS 类名（官方案例 draw-polygon-with-mapbox-gl-draw） */
export async function addMapboxDrawControl(
  map: maplibregl.Map,
  opts: MapLibreMapboxDrawOptions = {},
): Promise<MapLibreMapboxDrawHandle> {
  let Draw = opts.drawClass;
  if (!Draw) {
    await import('@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css');
    const mod = await import('@mapbox/mapbox-gl-draw');
    Draw = mod.default;
  }
  // 官方兼容修复：把 Mapbox 的 CSS 类前缀指向 MapLibre 的 DOM 类
  if (Draw.constants?.classes) {
    Object.assign(Draw.constants.classes, {
      CANVAS: 'maplibregl-canvas',
      CONTROL_BASE: 'maplibregl-ctrl',
      CONTROL_PREFIX: 'maplibregl-ctrl-',
      CONTROL_GROUP: 'maplibregl-ctrl-group',
      ATTRIBUTION: 'maplibregl-ctrl-attrib',
    });
  }
  const control = new Draw({
    displayControlsDefault: opts.displayControlsDefault ?? false,
    controls: opts.controls ?? { polygon: true, trash: true },
    styles: opts.styles ?? MAPBOX_DRAW_MAPLIBRE_STYLES,
  });
  map.addControl(control, opts.position ?? 'top-left');
  return {
    control,
    getAll: () => control.getAll(),
    getMode: () => control.getMode(),
    changeMode: (mode: string) => control.changeMode(mode),
    deleteAll: () => control.deleteAll(),
    remove() {
      if (map.hasControl(control)) map.removeControl(control);
      else if (control.onRemove) control.onRemove(map);
    },
  };
}
