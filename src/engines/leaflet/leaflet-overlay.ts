/**
 * Leaflet 引擎的 Three.js / deck.gl 透明叠加宿主适配
 * 不直接依赖可选扩展；仅提供 OverlayHost 视图契约与按需代理。
 */

import type * as L from 'leaflet';
import { lonLatToMercator } from '../../shared/web-mercator';
import { createOverlayExtensionFacade } from '../../shared/overlay-extension-facade';
import type { OverlayHost } from '../../shared/overlay-host';

const EARTH_CIRCUMFERENCE = 2 * Math.PI * 6378137;

export interface LeafletOverlayExtensionApi {
  initThreeScene(opts?: unknown): unknown;
  addThreeModel(opts?: unknown): unknown;
  addThreePrimitive(opts?: unknown): unknown;
  syncCameraWithMap(): unknown;
  addPointCloud(opts?: unknown): unknown;
  addPointCloudStyle(opts?: unknown): unknown;
  addParticleEffect(opts?: unknown): unknown;
  addTubeFlow(opts?: unknown): unknown;
  addClippingPlane(opts?: unknown): unknown;
  addModelAnimation(opts?: unknown): unknown;
  addInstancedMesh(opts?: unknown): unknown;
  addShaderMaterial(opts?: unknown): unknown;
  addPostProcess(opts?: unknown): unknown;
  pickThreeObject(pixel?: unknown): unknown;
  disposeThreeScene(): unknown;
  initDeckLayer(opts?: unknown): unknown;
  addScatterplotLayer(opts?: unknown): unknown;
  addArcLayer(opts?: unknown): unknown;
  addLineLayer(opts?: unknown): unknown;
  addPolygonLayer(opts?: unknown): unknown;
  addIconLayer(opts?: unknown): unknown;
  addTextLayer(opts?: unknown): unknown;
  addPathLayer(opts?: unknown): unknown;
  addTripLayer(opts?: unknown): unknown;
  addGeoJsonLayer(opts?: unknown): unknown;
  addTileLayer(opts?: unknown): unknown;
  addL7Layer(opts?: unknown): unknown;
  setLayerPickable(...args: unknown[]): unknown;
  onLayerHover(...args: unknown[]): unknown;
  onLayerClick(...args: unknown[]): unknown;
  updateLayerData(...args: unknown[]): unknown;
  disposeDeckLayer(): unknown;
  getDeckLayer(id: string): unknown;
}

/** 将 L.Map 包装为引擎无关的 OverlayHost */
export function createLeafletOverlayHost(map: L.Map, mapHost: HTMLElement): OverlayHost {
  return {
    map: {
      getViewport: () => mapHost,
      getSize: () => {
        const s = map.getSize();
        return [s.x, s.y];
      },
      on: (type, listener) => map.on(type, listener as never),
      off: (type, listener) => map.off(type, listener as never),
      getView: () => {
        const c = map.getCenter();
        const zoom = map.getZoom();
        const resolution = (EARTH_CIRCUMFERENCE * Math.cos((c.lat * Math.PI) / 180)) / (256 * 2 ** zoom);
        return {
          getCenter: () => lonLatToMercator([c.lng, c.lat]),
          getResolution: () => resolution,
          getRotation: () => 0,
        };
      },
      getOverlayView: () => {
        const c = map.getCenter();
        const zoom = map.getZoom();
        return {
          center: [c.lng, c.lat],
          zoom,
          rotation: 0,
          deck: { longitude: c.lng, latitude: c.lat, zoom, pitch: 0, bearing: 0 },
        };
      },
    },
    emit: (event, payload) => map.fire(event, payload as never),
  };
}

export function createLeafletOverlayExtensions(
  map: L.Map,
  mapHost: HTMLElement,
  emit: (event: string, payload?: unknown) => void,
): { api: LeafletOverlayExtensionApi; dispose(): void } {
  const host = createLeafletOverlayHost(map, mapHost);
  const facade = createOverlayExtensionFacade({ host, emit });
  return {
    api: facade.api as unknown as LeafletOverlayExtensionApi,
    dispose: facade.dispose,
  };
}
