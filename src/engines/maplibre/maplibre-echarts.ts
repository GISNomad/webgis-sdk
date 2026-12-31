/** MapLibre 引擎的 ECharts 地理坐标系联动适配（原生 map.project 投影） */

import type * as maplibregl from 'maplibre-gl';
import type { LngLat } from '../../types/common';
import type { EchartsGeoConverter, EchartsGeoOverlay, EchartsLayerOptions, EchartsLike } from '../../types/echarts';
import { createEchartsGeoOverlay, resolveEcharts } from '../../shared/echarts-bridge';
import { onMapEvents } from './maplibre-utils';

type MLMap = maplibregl.Map;

export interface MapLibreEchartsApi {
  addEchartsLayer(option: Record<string, unknown>, opts?: EchartsLayerOptions): Promise<EchartsGeoOverlay>;
  removeEchartsLayer(id: string): boolean;
  clearEchartsLayers(): void;
}

export function createMapLibreEcharts(deps: { map: MLMap; container: HTMLElement }): MapLibreEchartsApi {
  const overlays = new Map<string, EchartsGeoOverlay>();
  const { map } = deps;
  let pending = 0;

  const converter: EchartsGeoConverter = {
    lonLatToPixel(lon, lat) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) return undefined;
      const p = map.project([lon, lat] as never);
      return [p.x, p.y];
    },
    pixelToLonLat(x, y) {
      const ll = map.unproject([x, y] as never);
      return [ll.lng, ll.lat] as LngLat;
    },
    viewSize() {
      const c = map.getCanvas();
      return [c.clientWidth || deps.container.clientWidth || 0, c.clientHeight || deps.container.clientHeight || 0];
    },
    viewSnapshot() {
      const c = map.getCenter();
      return { center: [c.lng, c.lat], zoom: map.getZoom() };
    },
  };

  const onMove = (): void => {
    // 交给 echarts-bridge 的地理锚点变换跟随，避免以画布中心为基准计算恒为 0 的位移
    overlays.forEach((o) => o.redraw());
  };
  const onSettle = (): void => {
    if (pending) cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => {
      pending = 0;
      overlays.forEach((o) => o.redraw(true));
    });
  };
  map.on('move', onMove);
  const offSettle = onMapEvents(map, 'moveend zoomend rotate pitch', onSettle);

  let ro: ResizeObserver | undefined;
  const ensureResizeObserver = (): void => {
    if (ro || typeof ResizeObserver === 'undefined') return;
    ro = new ResizeObserver(() => overlays.forEach((o) => o.redraw(true)));
    ro.observe(map.getCanvas());
  };

  return {
    async addEchartsLayer(option, opts = {}) {
      const echarts: EchartsLike = await resolveEcharts(opts.echarts);
      ensureResizeObserver();
      const overlay = createEchartsGeoOverlay({
        echarts, converter, option,
        opts: { ...opts, zIndex: opts.zIndex ?? 452 },
        host: opts.container ?? deps.container,
      });
      overlays.set(overlay.id, overlay);
      return overlay;
    },
    removeEchartsLayer(id) {
      const overlay = overlays.get(id);
      if (!overlay) return false;
      overlay.destroy();
      overlays.delete(id);
      return true;
    },
    clearEchartsLayers() {
      for (const id of [...overlays.keys()]) this.removeEchartsLayer(id);
      if (pending) cancelAnimationFrame(pending);
      ro?.disconnect();
      ro = undefined;
      map.off('move', onMove);
      offSettle();
    },
  };
}
