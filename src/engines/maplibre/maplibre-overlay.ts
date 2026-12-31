/**
 * MapLibre 的 Three.js / deck.gl 透明叠加宿主适配。
 * 提供 OverlayHost 视图契约；deck.gl MapView 与 MapLibre 相机（zoom/pitch/bearing）原生同尺度。
 */

import type * as maplibregl from 'maplibre-gl';
import { lonLatToMercator } from '../../shared/web-mercator';
import { createOverlayExtensionFacade } from '../../shared/overlay-extension-facade';
import type { OverlayHost } from '../../shared/overlay-host';
import { EventBus, onMapEvents } from './maplibre-utils';

type MLMap = maplibregl.Map;

const EARTH_CIRCUMFERENCE = 2 * Math.PI * 6378137;

function ensureOverlayHost(mapHost: HTMLElement): HTMLElement {
  let host = mapHost.querySelector<HTMLElement>('.wgs-overlay-host');
  if (!host) {
    host = document.createElement('div');
    host.className = 'wgs-overlay-host';
    mapHost.appendChild(host);
  }
  return host;
}

export function createMapLibreOverlayHost(
  map: MLMap,
  mapHost: HTMLElement,
  bus: EventBus,
): OverlayHost & { dispose(): void } {
  const overlayHost = ensureOverlayHost(mapHost);
  const listeners = new Set<() => void>();
  const onMove = (): void => listeners.forEach((l) => l());
  const on = (type: string, listener: (evt?: unknown) => void): void => {
    if (type === 'postrender') {
      if (typeof listener === 'function') listeners.add(listener as () => void);
    } else {
      map.on(type as never, listener as never);
    }
  };
  const off = (type: string, listener: (evt?: unknown) => void): void => {
    if (type === 'postrender') {
      if (typeof listener === 'function') listeners.delete(listener as () => void);
    } else {
      map.off(type as never, listener as never);
    }
  };
  const offMove = onMapEvents(map, 'move rotate pitch', onMove);
  return {
    map: {
      getViewport: () => overlayHost,
      getSize: () => {
        const c = map.getCanvas();
        return [c.clientWidth || mapHost.clientWidth, c.clientHeight || mapHost.clientHeight];
      },
      on,
      off,
      getView: () => {
        const c = map.getCenter();
        const zoom = map.getZoom();
        const resolution = (EARTH_CIRCUMFERENCE * Math.cos((c.lat * Math.PI) / 180)) / (512 * 2 ** zoom);
        return {
          getCenter: () => lonLatToMercator([c.lng, c.lat]),
          getResolution: () => resolution,
          getRotation: () => -map.getBearing() * Math.PI / 180,
        };
      },
      getOverlayView: () => {
        const c = map.getCenter();
        return {
          center: [c.lng, c.lat],
          zoom: map.getZoom(),
          rotation: -map.getBearing() * Math.PI / 180,
          // MapLibre 与 deck.gl 同样以 512px 瓦片为基准，zoom / pitch / bearing 直接对齐
          deck: {
            longitude: c.lng, latitude: c.lat,
            zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(),
          },
        };
      },
    },
    emit: (event, payload) => bus.emit(event, payload),
    dispose: () => {
      offMove();
      listeners.clear();
    },
  };
}

export function createMapLibreOverlayExtensions(
  map: MLMap,
  mapHost: HTMLElement,
  bus: EventBus,
): { api: Record<string, unknown>; dispose(): void } {
  const host = createMapLibreOverlayHost(map, mapHost, bus);
  const facade = createOverlayExtensionFacade({ host, emit: bus.emit.bind(bus) });
  return { api: facade.api as unknown as Record<string, unknown>, dispose: host.dispose };
}
