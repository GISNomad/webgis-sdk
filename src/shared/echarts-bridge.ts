/**
 * ECharts 地理坐标系桥接层（不依赖 OL / Cesium）
 *
 * 思路：为每个叠加层注册一个独立的 ECharts 自定义坐标系（dimensions = ['lng', 'lat']），
 * 由地图引擎提供经纬度 ↔ 容器像素的实时投影。地图移动/缩放/旋转时调用 resize({ silent: true })，
 * ECharts 重新执行 series 布局，散点、涟漪、流向线、自定义柱状等随地图同步跟随。
 */

import { WGS_GEO_COORDINATE_SYSTEM } from '../types/echarts';
import type {
  EchartsGeoConverter,
  EchartsGeoOverlay,
  EchartsInstanceLike,
  EchartsLayerOptions,
  EchartsLike,
} from '../types/echarts';

let seq = 0;

/** 运行时按需加载 echarts；打包后可被宿主替换为 tree-shaken 的 echarts/core */
let defaultEchartsLoader: () => Promise<EchartsLike> = () => import('echarts') as unknown as Promise<EchartsLike>;

export function setEchartsLoader(loader: () => Promise<EchartsLike>): void {
  defaultEchartsLoader = loader;
}

/** 将 option 中地理坐标系别名改写为当前实例的唯一坐标系名 */
export function rewriteEchartsCoordinateSystem(
  option: Record<string, unknown>,
  coordinateSystem: string,
): Record<string, unknown> {
  const series = option.series;
  if (!series) return option;
  const items = Array.isArray(series) ? series : [series];
  const rewritten = items.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const s = item as Record<string, unknown>;
    if (s.coordinateSystem === WGS_GEO_COORDINATE_SYSTEM) {
      return { ...s, coordinateSystem };
    }
    return s;
  });
  return { ...option, series: Array.isArray(series) ? rewritten : rewritten[0] };
}

export interface CreateEchartsGeoOverlayInput {
  echarts: EchartsLike;
  converter: EchartsGeoConverter;
  option: Record<string, unknown>;
  opts: EchartsLayerOptions;
  host: HTMLElement;
}

export function createEchartsGeoOverlay(input: CreateEchartsGeoOverlayInput): EchartsGeoOverlay {
  const { echarts, converter, option, opts, host } = input;
  const id = String(opts.id ?? `echarts-${++seq}`);
  const coordinateSystem = opts.coordinateSystem ?? `${WGS_GEO_COORDINATE_SYSTEM}_${++seq}`;

  const el = document.createElement('div');
  el.className = 'wgs-echarts-overlay';
  el.dataset.wgsEchartsId = id;
  el.style.cssText = [
    'position:absolute', 'left:0', 'top:0', 'right:0', 'bottom:0',
    `z-index:${opts.zIndex ?? 10}`,
    `pointer-events:${opts.interactive ? 'auto' : 'none'}`,
    'background:transparent',
  ].join(';');
  host.appendChild(el);

  const clipArea = {
    contain(x: number, y: number): boolean {
      const [w, h] = converter.viewSize();
      return x >= 0 && y >= 0 && x <= w && y <= h;
    },
  };

  const coordSys = {
    type: coordinateSystem,
    dimensions: ['lng', 'lat'],
    model: undefined as unknown,
    dataToPoint(data: unknown, _reserved?: unknown, out?: number[]): number[] {
      const d = Array.isArray(data) ? data : [];
      const pt = converter.lonLatToPixel(Number(d[0]), Number(d[1]), d.length > 3 ? Number(d[3]) : undefined);
      const result = pt ?? [NaN, NaN];
      if (out) { out[0] = result[0]; out[1] = result[1]; return out; }
      return result;
    },
    pointToData(point: number[]): number[] {
      return converter.pixelToLonLat(point[0], point[1]) ?? [NaN, NaN];
    },
    containPoint(point: number[]): boolean {
      return clipArea.contain(point[0], point[1]);
    },
    getArea(): typeof clipArea { return clipArea; },
    getRect(): { x: number; y: number; width: number; height: number } {
      const [w, h] = converter.viewSize();
      return { x: 0, y: 0, width: w, height: h };
    },
    getBoundingRect(): { x: number; y: number; width: number; height: number } {
      return coordSys.getRect();
    },
    getZoom(): number { return 1; },
    /** ECharts 通过 update 把坐标系绑定到 coordinateSystem 名称匹配的 series */
    update(ecModel: { eachSeries: (cb: (model: { get: (k: string) => unknown; coordinateSystem?: unknown }) => void) => void }): void {
      ecModel.eachSeries((seriesModel) => {
        if (seriesModel.get('coordinateSystem') === coordinateSystem) {
          seriesModel.coordinateSystem = coordSys;
        }
      });
    },
    /** custom 系列需要 coord / size API */
    prepareCustoms(): { coordSys: unknown; api: { coord: (data: unknown) => number[]; size: (dataSize: number[], dataItem?: number[]) => number[] } } {
      return {
        coordSys: { type: coordinateSystem, ...coordSys.getRect(), zoom: 1 },
        api: {
          coord: (data) => coordSys.dataToPoint(data),
          size: (dataSize, dataItem = [0, 0]) => [0, 1].map((dim) => {
            const half = dataSize[dim] / 2;
            const p1 = [...dataItem];
            const p2 = [...dataItem];
            p1[dim] = Number(dataItem[dim]) - half;
            p2[dim] = Number(dataItem[dim]) + half;
            return Math.abs(coordSys.dataToPoint(p1)[dim] - coordSys.dataToPoint(p2)[dim]);
          }),
        },
      };
    },
    convertToPixel(_ecModel: unknown, _finder: unknown, value: unknown): number[] {
      return coordSys.dataToPoint(value);
    },
    convertFromPixel(_ecModel: unknown, _finder: unknown, pixelValue: number[]): number[] {
      return coordSys.pointToData(pixelValue);
    },
  };

  echarts.registerCoordinateSystem(coordinateSystem, {
    dimensions: ['lng', 'lat'],
    create: () => [coordSys],
  });

  const chart: EchartsInstanceLike = echarts.init(el, undefined, { renderer: 'canvas' });
  let destroyed = false;
  let pendingFrame = 0;
  let anchor: { center: [number, number]; zoom: number; pixel: [number, number] } | undefined;

  /** 以最近一次全量重绘的地理锚点为基准，仅用 CSS 变换跟随平移/缩放，动画期间零 ECharts 重排 */
  const followByTransform = (): boolean => {
    const snap = converter.viewSnapshot?.();
    if (!anchor || !snap) return false;
    const p = converter.lonLatToPixel(anchor.center[0], anchor.center[1]);
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return false;
    const dx = p[0] - anchor.pixel[0];
    const dy = p[1] - anchor.pixel[1];
    const zDiff = snap.zoom - anchor.zoom;
    // 跨级别大幅缩放时 CSS 缩放会让线宽/符号严重失真，改为触发一次完整重绘
    if (Math.abs(zDiff) > 1) return false;
    if (Math.abs(zDiff) > 1e-6) {
      const scale = Math.pow(2, zDiff);
      el.style.transformOrigin = `${anchor.pixel[0]}px ${anchor.pixel[1]}px`;
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
    } else {
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }
    return true;
  };

  const captureAnchor = (): void => {
    const snap = converter.viewSnapshot?.();
    if (!snap) return;
    const p = converter.lonLatToPixel(snap.center[0], snap.center[1]);
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return;
    anchor = { center: snap.center, zoom: snap.zoom, pixel: p };
  };

  const handle: EchartsGeoOverlay = {
    id,
    coordinateSystem,
    element: el,
    chart,
    setOption(next, opts2) {
      if (destroyed) return;
      chart.setOption(rewriteEchartsCoordinateSystem(next, coordinateSystem), opts2);
      captureAnchor();
    },
    redraw(force = false) {
      if (destroyed) return;
      if (!force && followByTransform()) return;
      if (pendingFrame) return;
      pendingFrame = requestAnimationFrame(() => {
        pendingFrame = 0;
        if (destroyed || chart.isDisposed?.()) return;
        el.style.transform = '';
        el.style.transformOrigin = '';
        try {
          chart.resize({ silent: true, animation: { duration: 0 } });
          captureAnchor();
        } catch {
          // 地图容器已卸载时忽略重绘异常
        }
      });
    },
    setVisible(visible) {
      el.style.display = visible ? '' : 'none';
      if (visible) handle.redraw();
    },
    getDataURL(opts2) {
      return chart.getDataURL?.(opts2) ?? '';
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (pendingFrame) cancelAnimationFrame(pendingFrame);
      try { if (!chart.isDisposed?.()) chart.dispose(); } catch { /* 已释放 */ }
      el.remove();
    },
  };

  handle.setOption(option);
  opts.onReady?.(handle);
  return handle;
}

/** 统一的异步解析：优先使用用户注入的 echarts，否则按需动态 import */
export async function resolveEcharts(provided?: EchartsLike): Promise<EchartsLike> {
  if (provided) return provided;
  return defaultEchartsLoader();
}
