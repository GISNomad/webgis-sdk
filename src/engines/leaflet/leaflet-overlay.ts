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

const SYNC_EVENTS = 'move zoom viewreset resize';
const FLUSH_EVENTS = 'moveend zoomend';
/** 高频平移/缩放时叠加层同步上限约 30fps，避免双 WebGL 画布阻塞地图主交互 */
const SYNC_INTERVAL_MS = 32;

function ensureOverlayHost(mapHost: HTMLElement): HTMLElement {
  let host = mapHost.querySelector<HTMLElement>('.wgs-overlay-host');
  if (!host) {
    host = document.createElement('div');
    host.className = 'wgs-overlay-host';
    mapHost.appendChild(host);
  }
  return host;
}

interface SyncListenerEntry {
  wrapped: () => void;
  flush: () => void;
  timer: ReturnType<typeof setTimeout> | undefined;
  frame: number;
  last: number;
}

/** 将 L.Map 包装为引擎无关的 OverlayHost */
export function createLeafletOverlayHost(map: L.Map, mapHost: HTMLElement): OverlayHost {
  const overlayHost = ensureOverlayHost(mapHost);
  const syncListeners = new WeakMap<(...args: never[]) => void, SyncListenerEntry>();
  return {
    map: {
      getViewport: () => overlayHost,
      getSize: () => {
        const s = map.getSize();
        return [s.x, s.y];
      },
      // Leaflet 没有 postrender；将地图视图变化桥接为 postrender。
      // 高频 move 事件按 30fps 节流合并，moveend/zoomend 立即补最后一帧，
      // 既保证跟随，又避免双 WebGL 画布逐像素重绘阻塞地图交互。
      on: (type, listener) => {
        if (type === 'postrender') {
          if (syncListeners.has(listener)) return;
          const entry: SyncListenerEntry = {
            timer: undefined,
            frame: 0,
            last: 0,
            wrapped: () => {},
            flush: () => {},
          };
          entry.flush = () => {
            if (entry.timer) { clearTimeout(entry.timer); entry.timer = undefined; }
            if (entry.frame) return;
            if (typeof requestAnimationFrame !== 'function') { listener(); return; }
            entry.frame = requestAnimationFrame(() => {
              entry.frame = 0;
              entry.last = performance.now();
              listener();
            });
          };
          entry.wrapped = () => {
            if (entry.frame || entry.timer) return;
            const wait = SYNC_INTERVAL_MS - (performance.now() - entry.last);
            if (wait <= 0) entry.flush();
            else entry.timer = setTimeout(entry.flush, wait);
          };
          map.on(SYNC_EVENTS, entry.wrapped);
          map.on(FLUSH_EVENTS, entry.flush);
          syncListeners.set(listener, entry);
        } else {
          map.on(type, listener as never);
        }
      },
      off: (type, listener) => {
        if (type === 'postrender') {
          const entry = syncListeners.get(listener);
          if (!entry) return;
          if (entry.timer) clearTimeout(entry.timer);
          if (entry.frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(entry.frame);
          map.off(SYNC_EVENTS, entry.wrapped);
          map.off(FLUSH_EVENTS, entry.flush);
          syncListeners.delete(listener);
        } else {
          map.off(type, listener as never);
        }
      },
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
  const api = facade.api as unknown as LeafletOverlayExtensionApi;
  const rawInitDeck = api.initDeckLayer;
  // 二维地图叠加默认按 CSS 像素渲染 deck.gl，避免高分屏 2x/3x 片元开销
  api.initDeckLayer = ((opts?: unknown) => {
    const conf = (opts ?? {}) as Record<string, unknown>;
    return rawInitDeck({ useDevicePixels: false, ...conf });
  }) as LeafletOverlayExtensionApi['initDeckLayer'];
  return { api, dispose: facade.dispose };
}
