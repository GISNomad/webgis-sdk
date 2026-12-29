/**
 * Leaflet 引擎的 Three.js / deck.gl 透明叠加宿主适配
 * 不直接依赖可选扩展；仅提供 OverlayHost 视图契约与按需代理。
 */

import type * as L from 'leaflet';
import { lonLatToMercator } from '../../shared/web-mercator';
import { createOverlayExtensionFacade } from '../../shared/overlay-extension-facade';
import { applyViewFollow, clearViewFollow, createLeafletViewFollow } from './leaflet-view-follow';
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

function ensureOverlayHost(mapHost: HTMLElement): HTMLElement {
  let host = mapHost.querySelector<HTMLElement>('.wgs-overlay-host');
  if (!host) {
    host = document.createElement('div');
    host.className = 'wgs-overlay-host';
    mapHost.appendChild(host);
  }
  return host;
}

/** 将 L.Map 包装为引擎无关的 OverlayHost */
export function createLeafletOverlayHost(map: L.Map, mapHost: HTMLElement): OverlayHost & { dispose(): void } {
  const overlayHost = ensureOverlayHost(mapHost);
  const listeners = new Set<() => void>();
  let pendingSettle = 0;

  const syncWebGL = (): void => {
    follow.capture();
    listeners.forEach((l) => l());
  };
  // 平移/缩放过程中只变换已渲染的 WebGL 画布，避免双上下文每帧全屏重绘；
  // moveend / zoomend 后复位变换并做一次精确重投影。
  const follow = createLeafletViewFollow(map, {
    apply: (state) => {
      if (listeners.size > 0) applyViewFollow(overlayHost, state);
    },
    settle: () => {
      if (listeners.size === 0) return;
      if (pendingSettle) cancelAnimationFrame(pendingSettle);
      pendingSettle = requestAnimationFrame(() => {
        pendingSettle = 0;
        clearViewFollow(overlayHost);
        syncWebGL();
      });
    },
  });
  const dispose = (): void => {
    follow.dispose();
    if (pendingSettle) cancelAnimationFrame(pendingSettle);
    clearViewFollow(overlayHost);
    listeners.clear();
  };

  return {
    map: {
      getViewport: () => overlayHost,
      getSize: () => {
        const s = map.getSize();
        return [s.x, s.y];
      },
      // Leaflet 没有 postrender；将地图视图变化桥接为 postrender，
      // 用锚点 CSS 变换实现 60fps 跟随，结束时一次 WebGL 重绘校正。
      on: (type, listener) => {
        if (type === 'postrender') {
          if (typeof listener !== 'function' || listeners.has(listener as () => void)) return;
          const fn = listener as () => void;
          if (listeners.size === 0) {
            follow.capture();
            listeners.add(fn);
          } else {
            // 新增扩展时先把已有 WebGL 画布齐到当前视图，再统一以该帧为锚点
            clearViewFollow(overlayHost);
            listeners.add(fn);
            syncWebGL();
          }
        } else {
          map.on(type, listener as never);
        }
      },
      off: (type, listener) => {
        if (type === 'postrender') {
          if (typeof listener !== 'function') return;
          listeners.delete(listener as () => void);
          if (listeners.size === 0) dispose();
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
          // deck.gl MapView 以 512px 瓦片为基准，Leaflet 为 256px；-1 才能与地图像素尺度一致
          deck: { longitude: c.lng, latitude: c.lat, zoom: zoom - 1, pitch: 0, bearing: 0 },
        };
      },
    },
    emit: (event, payload) => map.fire(event, payload as never),
    dispose,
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
  let deckHandle: { setProps?: (p: Record<string, unknown>) => void; props?: Record<string, unknown> } | undefined;
  let deckAnimate: unknown;
  let deckPauseBound = false;
  // 与 @deck.gl-community/leaflet 一致：交互期间关闭 deck.gl 属性过渡动画，
  // 否则拖动/缩放时逐帧重建属性缓冲会显著拖慢跟随
  const pauseDeckAnimation = (): void => {
    if (deckAnimate === undefined && deckHandle?.props?._animate !== undefined) deckAnimate = deckHandle.props._animate;
    deckHandle?.setProps?.({ _animate: false });
  };
  const resumeDeckAnimation = (): void => {
    if (deckAnimate === undefined) return;
    deckHandle?.setProps?.({ _animate: deckAnimate });
    deckAnimate = undefined;
  };
  const onInteractionStart = (): void => pauseDeckAnimation();
  const onInteractionEnd = (): void => resumeDeckAnimation();
  const bindDeckPause = (): void => {
    if (deckPauseBound) return;
    map.on('movestart zoomstart', onInteractionStart);
    map.on('moveend zoomend', onInteractionEnd);
    deckPauseBound = true;
  };
  const unbindDeckPause = (): void => {
    if (!deckPauseBound) return;
    map.off('movestart zoomstart', onInteractionStart);
    map.off('moveend zoomend', onInteractionEnd);
    deckPauseBound = false;
  };
  // 二维地图叠加默认按 CSS 像素渲染 deck.gl，避免高分屏 2x/3x 片元开销
  api.initDeckLayer = ((opts?: unknown) => {
    const conf = (opts ?? {}) as Record<string, unknown>;
    const handle = rawInitDeck({ useDevicePixels: false, ...conf }) as typeof deckHandle;
    deckHandle = handle;
    bindDeckPause();
    return handle;
  }) as LeafletOverlayExtensionApi['initDeckLayer'];
  const rawDisposeDeck = api.disposeDeckLayer;
  api.disposeDeckLayer = ((...args: unknown[]) => {
    unbindDeckPause();
    deckHandle = undefined;
    return (rawDisposeDeck as (...a: unknown[]) => unknown)(...args);
  }) as LeafletOverlayExtensionApi['disposeDeckLayer'];
  return {
    api,
    dispose: () => {
      unbindDeckPause();
      deckHandle = undefined;
      facade.dispose();
      host.dispose();
    },
  };
}
