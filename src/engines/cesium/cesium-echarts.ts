/** Cesium 三维引擎的 ECharts 地理坐标系联动适配 */

import * as Cesium from 'cesium';
import type { EchartsGeoConverter, EchartsGeoOverlay, EchartsLayerOptions, EchartsLike } from '../../types/echarts';
import { createEchartsGeoOverlay, resolveEcharts } from '../../shared/echarts-bridge';

export interface CesiumEchartsDeps {
  viewer: Cesium.Viewer;
  mapHost: HTMLElement;
}

export interface CesiumEchartsApi {
  addEchartsLayer(option: Record<string, unknown>, opts?: EchartsLayerOptions): Promise<EchartsGeoOverlay>;
  removeEchartsLayer(id: string): boolean;
  clearEchartsLayers(): void;
  _disposeEcharts?: () => void;
}

function worldToWindow(scene: Cesium.Scene, cartesian: Cesium.Cartesian3): Cesium.Cartesian2 | undefined {
  const transforms = Cesium.SceneTransforms as unknown as {
    worldToWindowCoordinates?: (s: Cesium.Scene, p: Cesium.Cartesian3) => Cesium.Cartesian2 | undefined;
    wgs84ToWindowCoordinates?: (s: Cesium.Scene, p: Cesium.Cartesian3) => Cesium.Cartesian2 | undefined;
  };
  return transforms.worldToWindowCoordinates?.(scene, cartesian)
    ?? transforms.wgs84ToWindowCoordinates?.(scene, cartesian);
}

/** 相机位姿签名：只在相机真正变化时触发 ECharts 重绘，避免空闲帧开销 */
function cameraSignature(camera: Cesium.Camera): string {
  const v = (n: number): string => n.toFixed(4);
  return [
    v(camera.positionWC.x), v(camera.positionWC.y), v(camera.positionWC.z),
    v(camera.directionWC.x), v(camera.directionWC.y), v(camera.directionWC.z),
    v(camera.upWC.x), v(camera.upWC.y), v(camera.upWC.z),
  ].join(',');
}

export function createCesiumEcharts(deps: CesiumEchartsDeps): CesiumEchartsApi {
  const { viewer, mapHost } = deps;
  const overlays = new Map<string, EchartsGeoOverlay>();
  let lastSignature = cameraSignature(viewer.camera);

  function makeConverter(opts: EchartsLayerOptions): EchartsGeoConverter {
    return {
      lonLatToPixel(lon, lat, height) {
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) return undefined;
        let h = height ?? opts.height ?? 0;
        if (height === undefined && opts.height === undefined && opts.clampToGround !== false) {
          try {
            const carto = Cesium.Cartographic.fromDegrees(lon, lat);
            const sampled = viewer.scene.sampleHeight?.(carto);
            if (sampled !== undefined && Number.isFinite(sampled)) h = sampled;
          } catch {
            // 地形未就绪或 2D 视图时回退到椭球面高度
          }
        }
        const cartesian = Cesium.Cartesian3.fromDegrees(lon, lat, h);
        const win = worldToWindow(viewer.scene, cartesian);
        return win ? [win.x, win.y] : undefined;
      },
      pixelToLonLat(x, y) {
        const cartesian = viewer.camera.pickEllipsoid(
          new Cesium.Cartesian2(x, y), viewer.scene.globe.ellipsoid,
        );
        if (!cartesian) return undefined;
        const carto = Cesium.Cartographic.fromCartesian(cartesian);
        return [Cesium.Math.toDegrees(carto.longitude), Cesium.Math.toDegrees(carto.latitude)];
      },
      viewSize() {
        const canvas = viewer.scene.canvas;
        return [canvas?.clientWidth || mapHost.clientWidth, canvas?.clientHeight || mapHost.clientHeight];
      },
    };
  }

  const onPostRender = (): void => {
    if (overlays.size === 0) return;
    const sig = cameraSignature(viewer.camera);
    if (sig === lastSignature) return;
    lastSignature = sig;
    overlays.forEach((o) => o.redraw());
  };
  viewer.scene.postRender.addEventListener(onPostRender);

  let ro: ResizeObserver | undefined;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      lastSignature = '';
      overlays.forEach((o) => o.redraw());
    });
    ro.observe(mapHost);
  }

  return {
    async addEchartsLayer(option, opts = {}) {
      const echarts: EchartsLike = await resolveEcharts(opts.echarts);
      const overlay = createEchartsGeoOverlay({
        echarts,
        converter: makeConverter(opts),
        option,
        opts,
        host: opts.container ?? mapHost,
      });
      overlays.set(overlay.id, overlay);
      lastSignature = '';
      overlay.redraw();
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
    },
    _disposeEcharts() {
      this.clearEchartsLayers();
      viewer.scene.postRender.removeEventListener(onPostRender);
      ro?.disconnect();
      ro = undefined;
    },
  };
}
