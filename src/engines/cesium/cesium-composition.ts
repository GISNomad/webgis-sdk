/** Cesium 编排与视图同步：多窗格、联动、差异高亮、画中画、放大镜、响应式 */

import * as Cesium from 'cesium';
import type {
  Bounds, DifferenceHighlightHandle, DifferenceHighlightOptions, EventHandler,
  GeoJsonInput, LngLat, InsetMapHandle, InsetMapOptions, MagnifierHandle, MagnifierOptions,
  MultiPaneConfig, MultiPaneHandle, ResponsiveLayoutHandle, SyncMapsHandle, SyncMapsOptions,
} from '../../types';
import { analyzeGeometryOp } from '../../shared/geometry-analysis';
import { normalizeGeometryInput } from '../../shared/wkt-parser';
import { boundsToRectangle, fromCartesian3, toCartesian3 } from './cesium-utils';
import { createOfflineGridProvider } from './cesium-grid';
import type { CesiumEngine } from './cesium-engine';

let seq = 0;

function makeAuxViewer(host: HTMLElement): Cesium.Viewer {
  const credit = document.createElement('div');
  credit.style.cssText = 'display:none';
  host.appendChild(credit);
  const viewer = new Cesium.Viewer(host, {
    baseLayer: false, animation: false, timeline: false, baseLayerPicker: false,
    geocoder: false, homeButton: false, sceneModePicker: false, navigationHelpButton: false,
    fullscreenButton: false, infoBox: false, selectionIndicator: false,
    creditContainer: credit, terrainProvider: new Cesium.EllipsoidTerrainProvider(),
  });
  viewer.imageryLayers.addImageryProvider(createOfflineGridProvider());
  return viewer;
}

function cameraKey(v: Cesium.Viewer): string {
  const c = v.camera.positionCartographic;
  return [c.longitude, c.latitude, c.height, v.camera.heading, v.camera.pitch].map((n) => Number(n).toFixed(6)).join('|');
}

function syncViewers(main: Cesium.Viewer, others: readonly Cesium.Viewer[], opts: SyncMapsOptions = {}): () => void {
  let locked = false;
  let last = cameraKey(main);
  const apply = (from: Cesium.Viewer, to: Cesium.Viewer) => {
    if (locked) return;
    locked = true;
    try {
      const c = from.camera;
      const carto = c.positionCartographic;
      const destination = toCartesian3([
        (carto.longitude * 180) / Math.PI, (carto.latitude * 180) / Math.PI,
      ], carto.height);
      if (opts.center === false) {
        to.camera.setView({ destination: to.camera.positionWC, orientation: {
          heading: opts.rotation === false ? to.camera.heading : c.heading,
          pitch: opts.rotation === false ? to.camera.pitch : c.pitch,
          roll: to.camera.roll,
        } });
      } else {
        to.camera.setView({ destination, orientation: {
          heading: opts.rotation === false ? to.camera.heading : c.heading,
          pitch: opts.rotation === false ? to.camera.pitch : c.pitch,
          roll: c.roll,
        } });
      }
    } finally { locked = false; }
  };
  const listeners: Array<() => void> = [];
  listeners.push(main.camera.changed.addEventListener(() => {
    const key = cameraKey(main);
    if (key === last) return;
    last = key;
    for (const other of others) apply(main, other);
  }));
  if (opts.bidirectional !== false) {
    for (const other of others) {
      listeners.push(other.camera.changed.addEventListener(() => {
        if (locked) return;
        apply(other, main);
        for (const peer of others) if (peer !== other) apply(other, peer);
      }));
    }
  }
  return () => listeners.forEach((r) => r());
}

export function createCesiumComposition(engine: CesiumEngine) {
  const viewer = engine.viewer;
  const disposers: Array<() => void> = [];

  return {
    multiPaneLayout(config: MultiPaneConfig): MultiPaneHandle {
      const id = `cesium-panes-${++seq}`;
      const host = config.container ?? viewer.container.parentElement ?? document.body;
      const el = document.createElement('div');
      el.className = 'wgs-multipane';
      el.style.cssText = `display:flex;${config.orientation === 'vertical' ? 'flex-direction:column' : 'flex-direction:row'};width:100%;height:100%;gap:2px;`;
      host.appendChild(el);
      const panes: Array<{ id: string; map: Cesium.Viewer; element: HTMLElement }> = [];
      for (const p of config.panes) {
        const box = document.createElement('div');
        box.className = 'wgs-pane';
        box.style.cssText = 'position:relative;flex:1;min-width:0;min-height:0;overflow:hidden;';
        el.appendChild(box);
        const v = makeAuxViewer(box);
        if (p.center) {
          v.camera.setView({ destination: toCartesian3(p.center, 8_000_000) });
        }
        panes.push({ id: p.id, map: v, element: box });
      }
      let syncEnabled = config.sync !== false;
      let unbind = syncEnabled ? syncViewers(viewer, panes.map((p) => p.map), config.syncOptions) : () => {};
      return {
        id, element: el, panes,
        get syncEnabled() { return syncEnabled; },
        setLayout: (orientation) => {
          el.style.flexDirection = orientation === 'vertical' ? 'column' : 'row';
        },
        setSync: (enabled) => {
          if (enabled === syncEnabled) return;
          unbind();
          syncEnabled = enabled;
          unbind = enabled ? syncViewers(viewer, panes.map((p) => p.map), config.syncOptions) : () => {};
        },
        remove: () => {
          unbind();
          panes.forEach((p) => { if (!p.map.isDestroyed()) p.map.destroy(); });
          el.remove();
        },
      };
    },

    syncMaps(maps: unknown[], opts: SyncMapsOptions = {}): SyncMapsHandle {
      const id = `cesium-sync-${++seq}`;
      const all = [viewer, ...maps.filter((m): m is Cesium.Viewer => Boolean(m) && m !== viewer)];
      const unbind = syncViewers(all[0], all.slice(1), opts);
      disposers.push(unbind);
      return {
        id,
        stop: unbind,
        remove: unbind,
      };
    },

    differenceHighlight(geoA: GeoJsonInput, geoB: GeoJsonInput, opts: DifferenceHighlightOptions = {}): DifferenceHighlightHandle {
      const id = opts.id ?? `diff-${++seq}`;
      const result = analyzeGeometryOp('difference', normalizeGeometryInput(geoA), normalizeGeometryInput(geoB), {});
      engine.addGeoJSON(result, {
        id, name: '差异高亮', ...(opts.style ? { style: opts.style } : {}), zIndex: opts.zIndex ?? 100,
      });
      return {
        id, layerId: id, result,
        remove: () => engine.removeLayer(id),
      };
    },

    insetMap(bounds: Bounds, opts: InsetMapOptions = {}): InsetMapHandle {
      const id = opts.id ?? `inset-${++seq}`;
      const el = document.createElement('div');
      el.className = 'wgs-inset-map';
      const pos = opts.position ?? 'bottom-right';
      el.style.cssText = `position:absolute;z-index:30;${pos.includes('bottom') ? 'bottom:14px' : 'top:48px'};${pos.includes('right') ? 'right:14px' : 'left:14px'};width:${(opts.size?.[0] ?? 200)}px;height:${(opts.size?.[1] ?? 150)}px;border:1px solid #94a3b8;border-radius:8px;overflow:hidden;background:#0b1b2f;`;
      viewer.container.appendChild(el);
      const aux = makeAuxViewer(el);
      aux.camera.setView({ destination: boundsToRectangle(bounds) });
      let syncEnabled = opts.sync !== false;
      let unbind = syncEnabled ? syncViewers(viewer, [aux], { zoom: false }) : () => {};
      return {
        id, element: el, map: aux,
        get syncEnabled() { return syncEnabled; },
        setBounds: (b) => aux.camera.setView({ destination: boundsToRectangle(b) }),
        setSync: (enabled) => {
          if (enabled === syncEnabled) return;
          unbind(); syncEnabled = enabled;
          unbind = enabled ? syncViewers(viewer, [aux], { zoom: false }) : () => {};
        },
        remove: () => { unbind(); if (!aux.isDestroyed()) aux.destroy(); el.remove(); },
      };
    },

    magnifier(lng: number, lat: number, factor: number, opts: MagnifierOptions = {}): MagnifierHandle {
      const id = opts.id ?? `magnifier-${++seq}`;
      const size = opts.size ?? 180;
      const el = document.createElement('div');
      el.className = 'wgs-magnifier';
      el.style.cssText = `position:absolute;z-index:32;left:50%;top:50%;transform:translate(-50%,-50%);width:${size}px;height:${size}px;border:2px solid #38bdf8;border-radius:50%;overflow:hidden;pointer-events:none;background:#0b1b2f;`;
      viewer.container.appendChild(el);
      const aux = makeAuxViewer(el);
      let currentFactor = Math.max(1, factor);
      let pos: LngLat = [lng, lat];
      const listeners = new Map<string, Set<EventHandler>>();
      const apply = () => {
        const c = viewer.camera.positionCartographic;
        aux.camera.setView({
          destination: toCartesian3(pos, Math.max(1000, c.height / currentFactor)),
          orientation: { heading: viewer.camera.heading, pitch: viewer.camera.pitch },
        });
      };
      apply();
      const unbind = syncViewers(viewer, [aux]);
      const onMouse = (evt: Event) => {
        const e = evt as MouseEvent;
        const rect = viewer.container.getBoundingClientRect();
        const cart = fromCartesian3(viewer.scene.pickPosition(new Cesium.Cartesian2(e.clientX - rect.left, e.clientY - rect.top)) ?? toCartesian3([lng, lat], 0));
        if (cart) { pos = [cart.lng, cart.lat]; apply(); for (const cb of listeners.get('move') ?? []) cb({ lngLat: pos }); }
      };
      if (opts.followCursor !== false) viewer.container.addEventListener('mousemove', onMouse);
      return {
        id, element: el, map: aux,
        setPosition: (x, y) => { pos = [x, y]; apply(); },
        setFactor: (f) => { currentFactor = Math.max(1, f); apply(); },
        on: (event, cb) => {
          let set = listeners.get(event);
          if (!set) { set = new Set(); listeners.set(event, set); }
          set.add(cb);
        },
        off: (event, cb) => { listeners.get(event)?.delete(cb); },
        remove: () => {
          unbind();
          viewer.container.removeEventListener('mousemove', onMouse);
          if (!aux.isDestroyed()) aux.destroy();
          el.remove();
        },
      };
    },

    overviewMap(opts: { enabled?: boolean; collapsed?: boolean; collapsible?: boolean; size?: [number, number] } = {}): HTMLElement | null {
      if (opts.enabled === false) return null;
      const el = document.createElement('div');
      el.className = 'wgs-overview-map';
      const w = opts.size?.[0] ?? 180;
      const h = opts.size?.[1] ?? 130;
      el.style.cssText = `position:absolute;z-index:28;bottom:14px;right:14px;width:${w}px;height:${h}px;border:1px solid #94a3b8;border-radius:8px;overflow:hidden;background:#0b1b2f;`;
      viewer.container.appendChild(el);
      const aux = makeAuxViewer(el);
      // 鹰眼以主图当前中心为焦点，范围略大于主图视野，蓝框方能清晰可见并随拖动联动
      const safeBounds = (): Bounds => {
        const b = engine.getBounds();
        if (b.length < 4 || !b.every(Number.isFinite) || b[2] <= b[0] || b[3] <= b[1]) {
          return [116.3, 39.8, 116.5, 40.0];
        }
        return b;
      };
      const overviewExtent = (b: Bounds): Bounds => {
        const cx = (b[0] + b[2]) / 2;
        const cy = (b[1] + b[3]) / 2;
        const span = Math.max(b[2] - b[0], b[3] - b[1] * 1.4, 0.03) * 1.6;
        return [cx - span, Math.max(-85, cy - span * 0.7), cx + span, Math.min(85, cy + span * 0.7)];
      };
      const start = safeBounds();
      aux.camera.setView({ destination: boundsToRectangle(overviewExtent(start)) });
      const indicator = aux.entities.add({
        name: '当前视野',
        rectangle: {
          coordinates: boundsToRectangle(start),
          material: Cesium.Color.fromCssColorString('#38bdf8').withAlpha(0.22),
          outline: true,
          outlineColor: Cesium.Color.fromCssColorString('#fbbf24'),
          outlineWidth: 3,
          height: 100,
        },
      });
      let focus = overviewExtent(start);
      const unbind = viewer.camera.changed.addEventListener(() => {
        if (aux.isDestroyed() || !indicator.rectangle) return;
        const b = safeBounds();
        indicator.rectangle.coordinates = new Cesium.ConstantProperty(boundsToRectangle(b));
        // 主图视野中心移出鹰眼焦点一半以上时，鹰眼视野自动跟随
        const centerLng = (b[0] + b[2]) / 2;
        const centerLat = (b[1] + b[3]) / 2;
        const fx = (focus[0] + focus[2]) / 2;
        const fy = (focus[1] + focus[3]) / 2;
        const halfX = (focus[2] - focus[0]) / 2;
        const halfY = (focus[3] - focus[1]) / 2;
        if (Math.abs(centerLng - fx) > halfX * 0.12 || Math.abs(centerLat - fy) > halfY * 0.12) {
          focus = overviewExtent(b);
          aux.camera.setView({ destination: boundsToRectangle(focus) });
        }
      });
      disposers.push(() => {
        unbind();
        if (!aux.isDestroyed()) aux.destroy();
        el.remove();
      });
      return el;
    },

    responsiveLayout(): ResponsiveLayoutHandle {
      const onResize = () => { if (!viewer.isDestroyed()) viewer.resize(); };
      window.addEventListener('resize', onResize);
      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
      ro?.observe(viewer.container);
      const stop = () => { window.removeEventListener('resize', onResize); ro?.disconnect(); };
      disposers.push(stop);
      return { stop, remove: stop };
    },

    _disposeComposition: () => { disposers.forEach((d) => d()); disposers.length = 0; },
  };
}
