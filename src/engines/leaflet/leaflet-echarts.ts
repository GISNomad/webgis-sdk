/** Leaflet 引擎的 ECharts 地理坐标系联动适配 */

import type * as L from 'leaflet';
import type { LngLat } from '../../types/common';
import type { EchartsGeoConverter, EchartsGeoOverlay, EchartsLayerOptions, EchartsLike } from '../../types/echarts';
import { createEchartsGeoOverlay, resolveEcharts } from '../../shared/echarts-bridge';

export interface LeafletEchartsDeps {
  map: L.Map;
  container: HTMLElement;
}

export interface LeafletEchartsApi {
  addEchartsLayer(option: Record<string, unknown>, opts?: EchartsLayerOptions): Promise<EchartsGeoOverlay>;
  removeEchartsLayer(id: string): boolean;
  clearEchartsLayers(): void;
}

export function createLeafletEcharts(deps: LeafletEchartsDeps): LeafletEchartsApi {
  const overlays = new Map<string, EchartsGeoOverlay>();
  const { map } = deps;
  const viewport = (): HTMLElement => map.getContainer() ?? deps.container;

  const converter: EchartsGeoConverter = {
    lonLatToPixel(lon, lat) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) return undefined;
      const p = map.latLngToContainerPoint([lat, lon]);
      return [p.x, p.y];
    },
    pixelToLonLat(x, y) {
      const ll = map.containerPointToLatLng([x, y]);
      return [ll.lng, ll.lat] as LngLat;
    },
    viewSize() {
      const s = map.getSize();
      const vp = viewport();
      return [s.x || vp.clientWidth || 0, s.y || vp.clientHeight || 0];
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
        host: opts.container ?? deps.container,
      });
      overlays.set(overlay.id, overlay);
      map.on('move zoom resize', overlay.redraw);
      overlay.redraw();
      return overlay;
    },
    removeEchartsLayer(id) {
      const overlay = overlays.get(id);
      if (!overlay) return false;
      map.off('move zoom resize', overlay.redraw);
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
