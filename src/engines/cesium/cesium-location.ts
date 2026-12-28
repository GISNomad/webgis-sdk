/** Cesium 定位与视图扩展：历史、锁定、沿路径漫游、定位点、跟踪与地理编码 */

import * as Cesium from 'cesium';
import type {
  AnimateAlongHandle, CurrentPositionOptions, EventHandler, FollowLocationOptions,
  LngLat, LockViewOptions, LocateStyleSpec,
  ShowLocationHandle, ShowLocationOptions, TrackLocationOptions, ViewHistoryHandle, ViewSnapshot,
} from '../../types';
import { geocodeAddress, reverseGeocode } from '../../shared/geocode';
import { parseWkt } from '../../shared/wkt-parser';
import { toCartesian3 } from './cesium-utils';
import type { CesiumEngine } from './cesium-engine';

function parsePath(path: unknown): LngLat[] {
  if (Array.isArray(path)) {
    if (path.length && Array.isArray(path[0]) && typeof path[0][0] === 'number') return path as LngLat[];
    const fc = path[0] as { geometry?: { type?: string; coordinates?: unknown } } | undefined;
    if (fc?.geometry) return parsePath(fc.geometry);
    return [];
  }
  if (path && typeof path === 'object') {
    const obj = path as { type?: string; coordinates?: unknown; wkt?: string };
    if (obj.type === 'LineString' && Array.isArray(obj.coordinates)) return obj.coordinates as LngLat[];
    if (obj.type === 'Feature' || obj.type === 'FeatureCollection') return parsePath([obj]);
    if (obj.wkt) return parseWkt(obj.wkt).coordinates as LngLat[];
  }
  if (typeof path === 'string') {
    const g = parseWkt(path);
    return (g.coordinates as unknown as LngLat[]) ?? [];
  }
  return [];
}

export function createCesiumLocation(engine: CesiumEngine) {
  const viewer = engine.viewer;
  let locateStyle: LocateStyleSpec = {};
  let watchStop: (() => void) | null = null;
  let follow = false;
  let animate: { stop(): void; pause(): void; resume(): void } | null = null;

  const removeEntity = (id: string) => {
    const e = viewer.entities.getById(id);
    if (e) viewer.entities.remove(e);
  };

  const showLoc = (lng: number, lat: number, o: ShowLocationOptions = {}): ShowLocationHandle => {
    const layerId = `locate-${Date.now()}`;
    const st = { ...locateStyle, ...o.style };
    removeEntity(layerId);
    viewer.entities.add({
      id: layerId,
      position: toCartesian3([lng, lat], 0),
      point: {
        pixelSize: st.circleRadius ?? 10,
        color: Cesium.Color.fromCssColorString(st.circleColor ?? '#2563eb'),
        outlineColor: Cesium.Color.fromCssColorString(st.circleStrokeColor ?? '#ffffff'),
        outlineWidth: st.circleStrokeWidth ?? 2,
      },
    });
    if (o.pulse ?? st.pulse) engine.addPulsePoint(lng, lat, { color: st.pulseColor ?? st.circleColor ?? '#2563eb' });
    if (typeof o.zoom === 'number') engine.flyTo([lng, lat], { zoom: o.zoom });
    return { layerId, setPosition: (x, y) => showLoc(x, y, o), remove: () => removeEntity(layerId) };
  };
  const stopTracking = (): void => {
    watchStop?.();
    watchStop = null;
    follow = false;
  };

  return {
    viewHistory(): ViewHistoryHandle {
      const listeners = new Map<string, Set<EventHandler>>();
      const emit = (event: string, payload: unknown) => {
        for (const cb of listeners.get(event) ?? []) cb(payload);
      };
      let stack: ViewSnapshot[] = [];
      let index = -1;
      let silent = false;
      const snapshot = (): ViewSnapshot => {
        const vs = engine.getViewState();
        return { center: vs.center, zoom: vs.zoom ?? 0, rotation: vs.rotation ?? 0 };
      };
      const push = () => {
        if (silent) return;
        const s = snapshot();
        const prev = stack[index];
        if (prev && Math.abs(prev.zoom - s.zoom) < 0.05 && Math.abs(prev.center[0] - s.center[0]) < 1e-5) return;
        stack = stack.slice(0, index + 1);
        stack.push(s);
        index = stack.length - 1;
        if (stack.length > 60) { stack.shift(); index--; }
        emit('change', { index, length: stack.length });
      };
      push();
      const removeListener = viewer.camera.changed.addEventListener(push);
      const apply = (s: ViewSnapshot) => {
        silent = true;
        engine.flyTo(s.center, { zoom: s.zoom });
        window.setTimeout(() => { silent = false; }, 100);
        emit('change', { index, length: stack.length });
      };
      return {
        canBack: () => index > 0,
        canForward: () => index >= 0 && index < stack.length - 1,
        back: () => { if (index > 0) apply(stack[--index]); },
        forward: () => { if (index < stack.length - 1) apply(stack[++index]); },
        getHistory: () => [...stack],
        clear: () => { stack = [snapshot()]; index = 0; emit('change', { index, length: 1 }); },
        on: (event, cb) => {
          let set = listeners.get(event);
          if (!set) { set = new Set(); listeners.set(event, set); }
          set.add(cb);
        },
        off: (event, cb) => { listeners.get(event)?.delete(cb); },
        // 供 destroy 时解绑
        ...({ _dispose: () => viewer.camera.changed.removeEventListener(removeListener) } as Record<string, unknown>),
      };
    },

    lockView(opts: LockViewOptions = {}): { locked: boolean; unlock(): void } {
      const ctrl = viewer.scene.screenSpaceCameraController;
      const restore = () => {
        ctrl.enableInputs = true;
        ctrl.enableTranslate = true;
        ctrl.enableZoom = true;
        ctrl.enableRotate = true;
        ctrl.enableTilt = true;
        ctrl.enableLook = true;
      };
      if (opts.enabled === false) {
        restore();
        opts.onComplete?.();
        return { locked: false, unlock: restore };
      }
      // 与 OL 契约一致：默认锁定全部交互，只有显式 allow* 为 true 的操作保留
      const allowPan = Boolean(opts.allowPan);
      const allowZoom = Boolean(opts.allowZoom);
      const allowRotate = Boolean(opts.allowRotate);
      ctrl.enableInputs = true;
      ctrl.enableTranslate = allowPan;
      ctrl.enableZoom = allowZoom;
      ctrl.enableRotate = allowRotate;
      ctrl.enableTilt = allowRotate;
      ctrl.enableLook = allowRotate;
      opts.onComplete?.();
      return { locked: true, unlock: restore };
    },
    unlockView(): void {
      const ctrl = viewer.scene.screenSpaceCameraController;
      ctrl.enableInputs = true;
      ctrl.enableTranslate = true;
      ctrl.enableZoom = true;
      ctrl.enableRotate = true;
      ctrl.enableTilt = true;
      ctrl.enableLook = true;
    },

    animateAlong(path: unknown, opts: { duration?: number; onComplete?: () => void; height?: number; heading?: number } = {}): AnimateAlongHandle {
      const points = parsePath(path);
      let paused = false;
      let stopped = false;
      let raf = 0;
      const duration = Math.max(100, opts.duration ?? 6000);
      const t0 = performance.now();
      let elapsed = 0;
      let last = t0;
      const step = (now: number) => {
        if (stopped) return;
        if (!paused) elapsed = Math.max(0, elapsed + Math.max(0, now - last));
        last = now;
        const t = Math.min(1, elapsed / duration);
        if (points.length >= 2) {
          const f = t * (points.length - 1);
          const i = Math.max(0, Math.min(points.length - 2, Math.floor(f)));
          const k = Math.max(0, Math.min(1, f - i));
          const lng = points[i][0] + (points[i + 1][0] - points[i][0]) * k;
          const lat = points[i][1] + (points[i + 1][1] - points[i][1]) * k;
          viewer.camera.setView({
            destination: toCartesian3([lng, lat], Number(opts.height ?? 15000)),
            orientation: { heading: Cesium.Math.toRadians(Number(opts.heading ?? 0)), pitch: Cesium.Math.toRadians(-60) },
          });
        }
        if (t >= 1) { opts.onComplete?.(); return; }
        raf = requestAnimationFrame(step);
      };
      if (points.length >= 2) raf = requestAnimationFrame(step);
      else opts.onComplete?.();
      const handle: AnimateAlongHandle = {
        stop: () => { stopped = true; cancelAnimationFrame(raf); },
        pause: () => { paused = true; },
        resume: () => { paused = false; last = performance.now(); },
      };
      animate = handle;
      return handle;
    },

    setLocateStyle(style: LocateStyleSpec): void { locateStyle = { ...style }; },

    showLocation: showLoc,

    async getCurrentPosition(opts: CurrentPositionOptions = {}): Promise<LngLat> {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        throw new Error('当前环境不支持浏览器定位');
      }
      return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (p) => resolve([p.coords.longitude, p.coords.latitude]),
          reject,
          { enableHighAccuracy: opts.enableHighAccuracy, timeout: opts.timeout, maximumAge: opts.maximumAge },
        );
      });
    },

    followLocation(enabled: boolean, opts: FollowLocationOptions = {}): void {
      follow = enabled;
      if (enabled) {
        const pos = viewer.camera.positionCartographic;
        engine.flyTo([
          (pos.longitude * 180) / Math.PI, (pos.latitude * 180) / Math.PI,
        ], { zoom: opts.zoom, duration: 0 });
      }
      opts.onComplete?.();
    },

    trackLocation(opts: TrackLocationOptions = {}): { stop(): void } {
      stopTracking();
      const onUpdate = (pos: LngLat) => {
        opts.onUpdate?.(pos);
        showLoc(pos[0], pos[1], { zoom: opts.zoom });
        if (opts.follow !== false || follow) engine.flyTo(pos, { zoom: opts.zoom, duration: 0.4 });
      };
      const onError = (err: Error) => opts.onError?.(err);
      if (opts.watchProvider) watchStop = opts.watchProvider(onUpdate, onError);
      else if (typeof navigator !== 'undefined' && navigator.geolocation) {
        const id = navigator.geolocation.watchPosition(
          (p) => onUpdate([p.coords.longitude, p.coords.latitude]),
          (e) => onError(new Error(e.message)),
          { enableHighAccuracy: opts.enableHighAccuracy, maximumAge: opts.maximumAge, timeout: opts.timeout },
        );
        watchStop = () => navigator.geolocation.clearWatch(id);
      } else {
        void opts.provider?.({ enableHighAccuracy: opts.enableHighAccuracy, maximumAge: opts.maximumAge, timeout: opts.timeout })
          .then(onUpdate).catch(onError);
        watchStop = () => { /* 单次 provider 无需取消 */ };
      }
      return { stop: () => stopTracking() };
    },

    addressToCoord: geocodeAddress,
    coordToAddress: reverseGeocode,
    stopTracking,
    _disposeLocation: () => {
      stopTracking();
      animate?.stop();
    },
  };
}
