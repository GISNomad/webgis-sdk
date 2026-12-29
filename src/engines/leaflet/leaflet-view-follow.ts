/**
 * Leaflet 叠加层视图跟随器
 *
 * 参考 Leaflet L.Renderer._updateTransform 与 @deck.gl-community/leaflet 的做法：
 * - 平移期间用地理锚点计算 CSS 位移，零 WebGL / ECharts 重绘；
 * - 缩放动画期间沿用瓦片层的变换公式（origin * scale - newPixelOrigin）与
 *   Leaflet 原生 0.25s 缓动，使叠加画布与底图同步缩放；
 * - moveend / zoomend 后复位变换并做一次精确重投影。
 */

import type * as L from 'leaflet';

const ZOOM_EASING = 'transform 0.25s cubic-bezier(0,0,0.25,1)';

export interface ViewFollowState {
  /** 应用的 CSS transform */
  transform: string;
  /** transform-origin */
  origin: string;
  /** 过渡：缩放动画沿用 Leaflet 原生缓动，平移时无过渡以紧跟指针 */
  transition: string;
}

export interface ViewFollowHandlers {
  apply(state: ViewFollowState): void;
  settle(): void;
}

interface Anchor {
  center: [number, number];
  zoom: number;
  pixel: [number, number];
  origin: [number, number];
}

/** 将跟随状态写入叠加层容器 */
export function applyViewFollow(el: HTMLElement, state: ViewFollowState): void {
  el.style.transition = state.transition;
  el.style.transformOrigin = state.origin;
  el.style.transform = state.transform;
}

export function clearViewFollow(el: HTMLElement): void {
  el.style.transition = 'none';
  el.style.transform = '';
  el.style.transformOrigin = '';
}

export function createLeafletViewFollow(map: L.Map, handlers: ViewFollowHandlers): {
  capture(): void;
  sync(): void;
  dispose(): void;
} {
  let anchor: Anchor | undefined;
  let zooming = false;

  const capture = (): void => {
    const c = map.getCenter();
    const zoom = map.getZoom();
    const p = map.latLngToContainerPoint([c.lat, c.lng]);
    const origin = map.getPixelOrigin();
    anchor = { center: [c.lng, c.lat], zoom, pixel: [p.x, p.y], origin: [origin.x, origin.y] };
  };

  const onMove = (): void => {
    if (zooming || !anchor) return;
    const p = map.latLngToContainerPoint([anchor.center[1], anchor.center[0]]);
    handlers.apply({
      transform: `translate3d(${p.x - anchor.pixel[0]}px, ${p.y - anchor.pixel[1]}px, 0)`,
      origin: '0 0',
      transition: 'none',
    });
  };

  const onZoomStart = (): void => {
    capture();
    zooming = true;
  };

  /** 与 Leaflet TileLayer._setZoomTransform 同公式，保证缩放动画期间与底图逐帧对齐 */
  const onZoomanim = (e: { center: L.LatLng; zoom: number }): void => {
    if (!anchor) { capture(); }
    if (!anchor) return;
    const scale = map.getZoomScale(e.zoom, anchor.zoom);
    const internal = map as unknown as {
      _getNewPixelOrigin?: (center: L.LatLng, zoom: number) => { x: number; y: number };
      _getMapPanePos?: () => { x: number; y: number };
    };
    const size = map.getSize();
    const panePos = internal._getMapPanePos?.() ?? { x: 0, y: 0 };
    const proj = map.project(e.center, e.zoom);
    const newOrigin = internal._getNewPixelOrigin
      ? internal._getNewPixelOrigin(e.center, e.zoom)
      : { x: proj.x - size.x / 2 + panePos.x, y: proj.y - size.y / 2 + panePos.y };
    const tx = anchor.origin[0] * scale - newOrigin.x;
    const ty = anchor.origin[1] * scale - newOrigin.y;
    handlers.apply({
      transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`,
      origin: '0 0',
      transition: ZOOM_EASING,
    });
  };

  const onSettle = (): void => {
    zooming = false;
    capture();
    handlers.settle();
  };

  map.on('move', onMove);
  map.on('zoomstart', onZoomStart);
  map.on('zoomanim', onZoomanim);
  map.on('moveend zoomend resize viewreset', onSettle);
  capture();

  return {
    capture,
    sync: onSettle,
    dispose: () => {
      map.off('move', onMove);
      map.off('zoomstart', onZoomStart);
      map.off('zoomanim', onZoomanim);
      map.off('moveend zoomend resize viewreset', onSettle);
    },
  };
}
