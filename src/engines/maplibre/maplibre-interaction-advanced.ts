/**
 * 交互与导航进阶：交互开关、协同手势、区域约束、框选要素、性能监视、
 * 导航控件、URL hash 路由、全屏与 WebGL 检测、第一人称漫游。
 *
 * 对齐 MapLibre 官方案例：
 * - toggle-interactions / disable-map-rotation / disable-scroll-zoom
 * - cooperative-gestures / restrict-map-panning-to-an-area
 * - select-features-with-boxzoomend-callback
 * - display-performance-metrics
 * - display-map-navigation-controls / view-a-fullscreen-map / check-if-webgl-is-supported
 * - hash-routing
 * - walk-around-a-map-in-first-person
 */

import * as maplibregl from 'maplibre-gl';
import type { Bounds, LngLat } from '../../types';

export interface MapLibreInteractionOptions {
  scrollZoom?: boolean;
  boxZoom?: boolean;
  dragRotate?: boolean;
  dragPan?: boolean;
  keyboard?: boolean;
  doubleClickZoom?: boolean;
  touchZoomRotate?: boolean;
  cooperativeGestures?: boolean;
}

export interface MapLibreBoxSelectionOptions {
  layerIds?: string[];
  onSelect?: (ids: Array<string | number>, features: maplibregl.MapGeoJSONFeature[]) => void;
}

export interface MapLibrePerformanceStats {
  loadMs: number | null;
  idleMs: number | null;
  fps: number;
  frames: number;
}

export interface MapLibreNavigationControlsOptions {
  navigation?: boolean;
  scale?: boolean;
  fullscreen?: boolean;
  globe?: boolean;
  terrain?: { source: string; exaggeration?: number };
  visualizePitch?: boolean;
}

export interface MapLibreFirstPersonOptions {
  origin: LngLat;
  eyeHeight?: number;
  walkSpeed?: number;
  turnSpeed?: number;
  lookAhead?: number;
  zoom?: number;
  /** 键盘事件目标，默认 window */
  target?: Window | HTMLElement;
}

/** 运行时启停 7 个 MapLibre 交互 handler，官方案例 toggle-interactions */
export function setInteractionHandlers(map: maplibregl.Map, opts: MapLibreInteractionOptions): void {
  const entries: Array<[keyof MapLibreInteractionOptions, { enable(): void; disable(): void } | undefined]> = [
    ['scrollZoom', map.scrollZoom],
    ['boxZoom', map.boxZoom],
    ['dragRotate', map.dragRotate],
    ['dragPan', map.dragPan],
    ['keyboard', map.keyboard],
    ['doubleClickZoom', map.doubleClickZoom],
    ['touchZoomRotate', map.touchZoomRotate],
  ];
  for (const [key, handler] of entries) {
    const enabled = opts[key];
    if (enabled === undefined || !handler) continue;
    if (enabled) handler.enable(); else handler.disable();
  }
  if (opts.cooperativeGestures !== undefined) {
    const cg = (map as unknown as { _cooperativeGestures?: { enable(): void; disable(): void } })._cooperativeGestures;
    if (cg) { if (opts.cooperativeGestures) cg.enable(); else cg.disable(); }
  }
}

/** 平移范围约束：maxBounds + fitBounds，官方案例 restrict-map-panning-to-an-area */
export function restrictPanningArea(map: maplibregl.Map, bounds: Bounds): void {
  map.setMaxBounds(bounds as never);
}

/** Shift+拖框选要素：阻止默认缩放并回调选中要素 ID，官方案例 select-features-with-boxzoomend-callback */
export function enableBoxSelection(
  map: maplibregl.Map,
  opts: MapLibreBoxSelectionOptions = {},
): { stop(): void } {
  let start: { x: number; y: number } | null = null;
  let camera: { center: maplibregl.LngLat; zoom: number; bearing: number; pitch: number } | null = null;
  const canvas = map.getCanvas();

  const onDown = (e: MouseEvent) => {
    if (!e.shiftKey) return;
    const rect = canvas.getBoundingClientRect();
    start = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    camera = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
  };
  const onBoxStart = () => {
    if (camera) map.jumpTo({ center: camera.center, zoom: camera.zoom, bearing: camera.bearing, pitch: camera.pitch });
  };
  const onUp = (e: MouseEvent) => {
    if (!start || !e.shiftKey) { start = null; return; }
    const rect = canvas.getBoundingClientRect();
    const end = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const box: [[number, number], [number, number]] = [
      [Math.min(start.x, end.x), Math.min(start.y, end.y)],
      [Math.max(start.x, end.x), Math.max(start.y, end.y)],
    ];
    start = null;
    if (camera) {
      map.jumpTo({ center: camera.center, zoom: camera.zoom, bearing: camera.bearing, pitch: camera.pitch });
      camera = null;
    }
    const features = map.queryRenderedFeatures(box, opts.layerIds ? { layers: opts.layerIds } : undefined);
    const ids = [...new Set(features.map((f) => f.id).filter((id): id is string | number => id != null))];
    opts.onSelect?.(ids, features);
  };
  canvas.addEventListener('mousedown', onDown);
  window.addEventListener('mouseup', onUp);
  map.on('boxzoomstart', onBoxStart);
  return {
    stop() {
      canvas.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      map.off('boxzoomstart', onBoxStart);
    },
  };
}

/** 性能监视：load / idle / FPS，官方案例 display-performance-metrics */
export function startPerformanceMonitor(
  map: maplibregl.Map,
  onUpdate?: (stats: MapLibrePerformanceStats) => void,
): { getStats(): MapLibrePerformanceStats; stop(): void } {
  const createdAt = performance.now();
  const stats: MapLibrePerformanceStats = { loadMs: null, idleMs: null, fps: 0, frames: 0 };
  let frameCount = 0;
  let fpsStart = performance.now();
  const onLoad = () => { stats.loadMs = performance.now() - createdAt; onUpdate?.({ ...stats }); };
  const onIdle = () => { stats.idleMs = performance.now() - createdAt; onUpdate?.({ ...stats }); };
  const onRender = () => {
    stats.frames++;
    frameCount++;
    const elapsed = performance.now() - fpsStart;
    if (elapsed >= 1000) {
      stats.fps = Math.round((frameCount * 1000) / elapsed);
      frameCount = 0;
      fpsStart = performance.now();
      onUpdate?.({ ...stats });
    }
  };
  map.on('load', onLoad);
  map.once('idle', onIdle);
  map.on('render', onRender);
  return {
    getStats: () => ({ ...stats }),
    stop() {
      map.off('load', onLoad);
      map.off('idle', onIdle);
      map.off('render', onRender);
    },
  };
}

/** 导航控件集合：Navigation / Scale / Fullscreen / Globe / Terrain */
export function addNavigationControls(
  map: maplibregl.Map,
  opts: MapLibreNavigationControlsOptions = {},
): { controls: maplibregl.IControl[]; remove(): void } {
  const controls: maplibregl.IControl[] = [];
  if (opts.navigation !== false) {
    controls.push(new maplibregl.NavigationControl({ visualizePitch: opts.visualizePitch !== false }));
  }
  if (opts.scale) controls.push(new maplibregl.ScaleControl({ maxWidth: 100, unit: 'metric' }));
  if (opts.fullscreen) controls.push(new maplibregl.FullscreenControl());
  if (opts.globe) controls.push(new maplibregl.GlobeControl());
  if (opts.terrain) {
    controls.push(new maplibregl.TerrainControl({
      source: opts.terrain.source,
      exaggeration: opts.terrain.exaggeration ?? 1,
    } as never));
  }
  for (const c of controls) map.addControl(c);
  return {
    controls,
    remove() { for (const c of controls) map.removeControl(c); },
  };
}

/** URL hash 视角双向同步：读取 #z/lng/lat/bearing/pitch 并监听 moveend 回写 */
export function enableHashRouting(map: maplibregl.Map): { stop(): void } {
  const parse = () => {
    const m = /^#(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/.exec(location.hash);
    if (!m) return;
    map.jumpTo({
      zoom: Number(m[1]), center: [Number(m[2]), Number(m[3])],
      bearing: Number(m[4]), pitch: Number(m[5]),
    });
  };
  const onMoveEnd = () => {
    const c = map.getCenter();
    const hash = `#${map.getZoom().toFixed(2)}/${c.lng.toFixed(5)}/${c.lat.toFixed(5)}/${map.getBearing().toFixed(1)}/${map.getPitch().toFixed(1)}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
  };
  parse();
  onMoveEnd();
  map.on('moveend', onMoveEnd);
  window.addEventListener('hashchange', parse);
  return {
    stop() {
      map.off('moveend', onMoveEnd);
      window.removeEventListener('hashchange', parse);
    },
  };
}

/** WebGL 可用性检测，官方案例 check-if-webgl-is-supported */
export function isWebGlSupported(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch { return false; }
}

/** 第一人称行走：WASD 控制 + MercatorCoordinate + calculateCameraOptionsFromTo，官方案例 walk-around-a-map-in-first-person */
export function enableFirstPersonWalk(
  map: maplibregl.Map,
  opts: MapLibreFirstPersonOptions,
): { stop(): void; getPose(): { x: number; y: number; heading: number } } {
  const origin = maplibregl.MercatorCoordinate.fromLngLat(opts.origin);
  const metersToMercator = origin.meterInMercatorCoordinateUnits();
  const eyeHeight = opts.eyeHeight ?? 1.6;
  const walkSpeed = opts.walkSpeed ?? 4;
  const turnSpeed = opts.turnSpeed ?? 2;
  const lookAhead = opts.lookAhead ?? 20;
  const player = { x: 0, y: 0, heading: Math.PI / 2 };
  const keys = new Set<string>();
  const target = opts.target ?? window;

  const toLngLat = (x: number, y: number): maplibregl.LngLat =>
    new maplibregl.MercatorCoordinate(
      origin.x + x * metersToMercator,
      origin.y - y * metersToMercator,
    ).toLngLat();
  const updateCamera = () => {
    const eye = toLngLat(player.x, player.y);
    const ahead = toLngLat(
      player.x + Math.cos(player.heading) * lookAhead,
      player.y + Math.sin(player.heading) * lookAhead,
    );
    map.jumpTo(map.calculateCameraOptionsFromTo(eye, eyeHeight, ahead, eyeHeight));
  };
  const onKeyDown = (e: Event) => keys.add((e as KeyboardEvent).code);
  const onKeyUp = (e: Event) => keys.delete((e as KeyboardEvent).code);
  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  map.jumpTo({ center: opts.origin, zoom: opts.zoom ?? 18, pitch: 90, maxPitch: 95 } as never);
  updateCamera();

  let raf = 0;
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) player.heading += turnSpeed * dt;
    if (keys.has('KeyD') || keys.has('ArrowRight')) player.heading -= turnSpeed * dt;
    let step = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) step += walkSpeed * dt;
    if (keys.has('KeyS') || keys.has('ArrowDown')) step -= walkSpeed * dt;
    player.x += Math.cos(player.heading) * step;
    player.y += Math.sin(player.heading) * step;
    updateCamera();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return {
    stop() {
      if (raf) cancelAnimationFrame(raf);
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
    },
    getPose: () => ({ ...player }),
  };
}
