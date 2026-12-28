/** OpenLayers 引擎的 ECharts 地理坐标系联动适配 */

import type OlMap from 'ol/Map';
import { fromLonLat, toLonLat } from 'ol/proj';
import type { LngLat } from '../../types/common';
import type { EchartsGeoConverter, EchartsGeoOverlay, EchartsLayerOptions, EchartsLike } from '../../types/echarts';
import { createEchartsGeoOverlay, resolveEcharts } from '../../shared/echarts-bridge';

export interface OlEchartsDeps {
  map: OlMap;
  container: HTMLElement;
}

export interface OlEchartsApi {
  addEchartsLayer(option: Record<string, unknown>, opts?: EchartsLayerOptions): Promise<EchartsGeoOverlay>;
  removeEchartsLayer(id: string): boolean;
  clearEchartsLayers(): void;
}

export function createOlEcharts(deps: OlEchartsDeps): OlEchartsApi {
  const overlays = new Map<string, EchartsGeoOverlay>();
  const { map } = deps;
  const viewport = (): HTMLElement => map.getViewport() ?? deps.container;

  const converter: EchartsGeoConverter = {
    lonLatToPixel(lon, lat) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) return undefined;
      const px = map.getPixelFromCoordinate(fromLonLat([lon, lat]));
      return px ? [px[0], px[1]] : undefined;
    },
    pixelToLonLat(x, y) {
      const coord = map.getCoordinateFromPixel([x, y]);
      if (!coord) return undefined;
      return toLonLat(coord) as LngLat;
    },
    viewSize() {
      const size = map.getSize();
      const vp = viewport();
      return [size?.[0] ?? vp.clientWidth ?? 0, size?.[1] ?? vp.clientHeight ?? 0];
    },
  };

  let ro: ResizeObserver | undefined;
  const ensureResizeObserver = (): void => {
    if (ro || typeof ResizeObserver === 'undefined') return;
    ro = new ResizeObserver(() => overlays.forEach((o) => o.redraw()));
    ro.observe(viewport());
  };

  return {
    async addEchartsLayer(option, opts = {}) {
      const echarts: EchartsLike = await resolveEcharts(opts.echarts);
      ensureResizeObserver();
      const overlay = createEchartsGeoOverlay({
        echarts,
        converter,
        option,
        opts,
        host: opts.container ?? viewport(),
      });
      overlays.set(overlay.id, overlay);
      map.on('postrender', overlay.redraw);
      map.on('change:size', overlay.redraw);
      overlay.redraw();
      return overlay;
    },
    removeEchartsLayer(id) {
      const overlay = overlays.get(id);
      if (!overlay) return false;
      map.un('postrender', overlay.redraw);
      map.un('change:size', overlay.redraw);
      overlay.destroy();
      overlays.delete(id);
      return true;
    },
    clearEchartsLayers() {
      for (const id of [...overlays.keys()]) this.removeEchartsLayer(id);
      ro?.disconnect();
      ro = undefined;
    },
  };
}
