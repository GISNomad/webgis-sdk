/**
 * MapLibre 视图与定位扩展：视图历史、视图锁定、沿路径漫游、定位点、持续跟踪与地理编码。
 */

import type * as maplibregl from 'maplibre-gl';
import { SdkError, type EventHandler, type LngLat } from '../../types';
import type {
  AnimateAlongHandle, AnimateAlongOptions, CurrentPositionOptions, FollowLocationOptions,
  GeocodeOptions, LocateStyleSpec, LockViewOptions, ReverseGeocodeOptions,
  ShowLocationHandle, ShowLocationOptions, TrackLocationOptions,
  ViewHistoryHandle, ViewSnapshot,
} from '../../types/location';
import { geocodeAddress, reverseGeocode } from '../../shared/geocode';
import { collectPositions } from '../../shared/geometry-analysis';
import { normalizeGeometryInput } from '../../shared/wkt-parser';
import { hexToRgb, nextId } from './maplibre-utils';

const DEFAULT_LOCATE_STYLE: LocateStyleSpec = {
  circleColor: '#2563eb', circleRadius: 8, circleStrokeColor: '#ffffff',
  circleStrokeWidth: 2, pulse: false, pulseColor: 'rgba(37, 99, 235, 0.35)',
};

function normalizePath(input: unknown): LngLat[] {
  if (typeof input === 'string' || (typeof input === 'object' && input !== null && 'type' in input)) {
    return collectPositions(normalizeGeometryInput(input as never)) as LngLat[];
  }
  if (!Array.isArray(input)) return [];
  return input
    .map((p) => (Array.isArray(p) && p.length >= 2 ? [Number(p[0]), Number(p[1])] as LngLat : null))
    .filter((x): x is LngLat => x !== null && Number.isFinite(x[0]) && Number.isFinite(x[1]));
}

function pathDistance(a: LngLat, b: LngLat): number {
  const dx = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180);
  return Math.hypot(dx, b[1] - a[1]);
}

type MLMap = maplibregl.Map;

export class MapLibreLocationController {
  private lastLocation: LngLat | null = null;
  private locateStyle: LocateStyleSpec = { ...DEFAULT_LOCATE_STYLE };
  private locateSourceId: string | null = null;
  private locateLayerIds: string[] = [];
  private pulseTimer: ReturnType<typeof setInterval> | null = null;
  private pulsePhase = 0;
  private watchStop: (() => void) | null = null;
  private followEnabled = false;
  private viewUnlock: (() => void) | null = null;
  private animate: AnimateAlongHandle | null = null;
  private history: ViewHistoryHandle | null = null;

  constructor(private readonly map: MLMap) {}

  // ---------- 视图历史 ----------

  viewHistory(): ViewHistoryHandle {
    if (this.history) return this.history;
    const listeners = new Map<string, Set<EventHandler>>();
    const emit = (event: string, payload: unknown) => listeners.get(event)?.forEach((cb) => cb(payload));
    const snapshot = (): ViewSnapshot => {
      const c = this.map.getCenter();
      return { center: [c.lng, c.lat], zoom: this.map.getZoom(), rotation: this.map.getBearing() };
    };
    const stack: ViewSnapshot[] = [snapshot()];
    let index = 0;
    let suppress = false;
    const same = (a: ViewSnapshot, b: ViewSnapshot) =>
      Math.abs(a.center[0] - b.center[0]) < 1e-6
      && Math.abs(a.center[1] - b.center[1]) < 1e-6
      && Math.abs(a.zoom - b.zoom) < 0.01;
    const apply = (s: ViewSnapshot): void => {
      suppress = true;
      try {
        this.map.jumpTo({ center: s.center as never, zoom: s.zoom });
      } finally {
        suppress = false;
      }
      emit('change', { index, history: [...stack], current: s });
    };
    const onMoveEnd = (): void => {
      if (suppress) return;
      const cur = snapshot();
      if (same(stack[index], cur)) return;
      stack.splice(index + 1);
      stack.push(cur);
      if (stack.length > 50) stack.shift();
      index = stack.length - 1;
      emit('change', { index, history: [...stack], current: cur });
    };
    this.map.on('moveend', onMoveEnd);
    const handle: ViewHistoryHandle = {
      canBack: () => index > 0,
      canForward: () => index < stack.length - 1,
      back: () => { if (index > 0) { index--; apply(stack[index]); } },
      forward: () => { if (index < stack.length - 1) { index++; apply(stack[index]); } },
      getHistory: () => [...stack],
      clear: () => {
        stack.length = 0;
        stack.push(snapshot());
        index = 0;
        emit('change', { index, history: [...stack], current: stack[0] });
      },
      on: (event, cb) => {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(cb);
      },
      off: (event, cb) => { listeners.get(event)?.delete(cb); },
    };
    (handle as unknown as { destroy(): void }).destroy = () => {
      this.map.off('moveend', onMoveEnd);
      listeners.clear();
      this.history = null;
    };
    this.history = handle;
    return handle;
  }

  // ---------- 锁定视图 ----------

  lockView(opts: LockViewOptions = {}): { locked: boolean; unlock(): void } {
    if (opts.enabled === false) { this.unlockView(); opts.onComplete?.(); return { locked: false, unlock: () => {} }; }
    this.unlockView();
    const allowPan = Boolean(opts.allowPan);
    const allowZoom = Boolean(opts.allowZoom);
    const saved: Array<{ key: string; enabled: boolean }> = [];
    const handlers: Record<string, { enable(): void; disable(): void; isEnabled(): boolean } | undefined> = {
      dragPan: this.map.dragPan,
      keyboard: this.map.keyboard,
      scrollZoom: this.map.scrollZoom,
      doubleClickZoom: this.map.doubleClickZoom,
      touchZoomRotate: this.map.touchZoomRotate,
      boxZoom: this.map.boxZoom,
    };
    for (const [key, handler] of Object.entries(handlers)) {
      if (!handler) continue;
      const enabled = handler.isEnabled();
      const isPan = key === 'dragPan' || key === 'keyboard';
      if ((isPan && allowPan) || (!isPan && allowZoom)) continue;
      saved.push({ key, enabled });
      handler.disable();
    }
    this.viewUnlock = () => {
      for (const { key, enabled } of saved) {
        if (enabled) handlers[key]?.enable();
      }
      this.viewUnlock = null;
    };
    opts.onComplete?.();
    return { locked: true, unlock: () => this.unlockView() };
  }

  unlockView(): void { this.viewUnlock?.(); }

  // ---------- 沿路径漫游 ----------

  animateAlong(path: unknown, opts: AnimateAlongOptions = {}): AnimateAlongHandle {
    this.animate?.stop();
    const points = normalizePath(path);
    if (points.length < 2) throw new SdkError('INVALID_CONFIG', 'animateAlong 需要至少两个坐标点');
    const cum = [0];
    for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + pathDistance(points[i - 1], points[i]));
    const total = cum[cum.length - 1] || 1;
    const duration = Math.max(100, opts.duration ?? 4000);
    const startZoom = opts.zoom !== undefined ? this.map.getZoom() : undefined;
    let elapsed = 0;
    let lastReal = Date.now();
    let paused = false;
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const sample = (d: number): { center: LngLat; segment: number } => {
      const target = Math.min(total, Math.max(0, d));
      let i = 1;
      while (i < cum.length - 1 && cum[i] < target) i++;
      return { center: points[Math.min(i, points.length - 1)], segment: i };
    };
    const apply = (ratio: number): void => {
      const { center } = sample(ratio * total);
      const zoom = startZoom !== undefined && opts.zoom !== undefined
        ? startZoom + (opts.zoom - startZoom) * ratio : this.map.getZoom();
      this.map.jumpTo({ center: center as never, zoom });
      opts.onProgress?.(Math.round(ratio * 100), 100);
    };
    const stopTimer = (): void => { if (timer) clearInterval(timer); timer = null; };
    const finish = (): void => { stopTimer(); this.animate = null; opts.onEnd?.(); };
    const tick = (): void => {
      if (paused || stopped) return;
      const now = Date.now();
      elapsed += Math.max(0, now - lastReal);
      lastReal = now;
      const ratio = Math.min(1, elapsed / duration);
      apply(ratio);
      if (ratio >= 1) finish();
    };
    timer = setInterval(tick, 16);
    const handle: AnimateAlongHandle = {
      stop: () => { stopped = true; stopTimer(); this.animate = null; },
      pause: () => { paused = true; },
      resume: () => { paused = false; lastReal = Date.now(); },
    };
    this.animate = handle;
    return handle;
  }

  // ---------- 定位点与样式 ----------

  private stopPulse(): void {
    if (this.pulseTimer) clearInterval(this.pulseTimer);
    this.pulseTimer = null;
    this.pulsePhase = 0;
  }

  private redrawLocate(): void {
    if (!this.locateSourceId) return;
    const s = this.locateStyle;
    const [r, g, b] = hexToRgb(s.pulseColor ?? '#2563eb');
    const haloId = `${this.locateSourceId}-halo`;
    const dotId = `${this.locateSourceId}-dot`;
    if (this.map.getLayer(haloId)) {
      this.map.setPaintProperty(haloId, 'circle-radius', (s.circleRadius ?? 8) * (1 + (this.pulsePhase / 24) * 2.5));
      this.map.setPaintProperty(haloId, 'circle-color', `rgba(${r}, ${g}, ${b}, ${s.pulse ? Math.max(0.05, 0.45 - (this.pulsePhase / 24) * 0.4) : 0})`);
    }
    if (this.map.getLayer(dotId)) {
      this.map.setPaintProperty(dotId, 'circle-radius', s.circleRadius ?? 8);
      this.map.setPaintProperty(dotId, 'circle-color', s.circleColor ?? '#2563eb');
      this.map.setPaintProperty(dotId, 'circle-stroke-color', s.circleStrokeColor ?? '#ffffff');
      this.map.setPaintProperty(dotId, 'circle-stroke-width', s.circleStrokeWidth ?? 2);
    }
  }

  private startPulse(): void {
    this.stopPulse();
    this.pulseTimer = setInterval(() => {
      this.pulsePhase = (this.pulsePhase + 1) % 24;
      this.redrawLocate();
    }, 60);
  }

  showLocation(lng: number, lat: number, opts: ShowLocationOptions = {}): ShowLocationHandle {
    this.stopPulse();
    this.locateStyle = { ...this.locateStyle, ...opts.style };
    if (opts.pulse !== undefined) this.locateStyle.pulse = opts.pulse;
    if (!this.locateSourceId) {
      const sourceId = nextId('wgs-locate');
      this.locateSourceId = sourceId;
      this.locateLayerIds = [`${sourceId}-halo`, `${sourceId}-dot`];
      this.map.addSource(sourceId, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties: {} }] },
      } as never);
      this.map.addLayer({ id: this.locateLayerIds[0], type: 'circle', source: sourceId, paint: { 'circle-radius': 12, 'circle-color': 'rgba(37,99,235,0.3)' } } as never);
      this.map.addLayer({ id: this.locateLayerIds[1], type: 'circle', source: sourceId, paint: { 'circle-radius': 8, 'circle-color': '#2563eb', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } } as never);
    }
    this.setLocatePosition(lng, lat);
    this.redrawLocate();
    if (this.locateStyle.pulse) this.startPulse();
    if (opts.zoom !== undefined) this.map.easeTo({ center: [lng, lat] as never, zoom: opts.zoom, duration: 400 });
    return {
      layerId: this.locateSourceId,
      setPosition: (nextLng, nextLat) => this.setLocatePosition(nextLng, nextLat),
      remove: () => this.removeLocate(),
    };
  }

  private setLocatePosition(lng: number, lat: number): void {
    if (this.locateSourceId) {
      const src = this.map.getSource(this.locateSourceId) as maplibregl.GeoJSONSource | undefined;
      src?.setData({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties: {} }] } as never);
    }
    this.lastLocation = [lng, lat];
  }

  private removeLocate(): void {
    this.stopPulse();
    this.locateLayerIds.forEach((lid) => { if (this.map.getLayer(lid)) this.map.removeLayer(lid); });
    if (this.locateSourceId && this.map.getSource(this.locateSourceId)) this.map.removeSource(this.locateSourceId);
    this.locateLayerIds = [];
    this.locateSourceId = null;
  }

  setLocateStyle(style: LocateStyleSpec): void {
    const wasPulsing = Boolean(this.locateStyle.pulse);
    this.locateStyle = { ...this.locateStyle, ...style };
    this.redrawLocate();
    if (this.locateStyle.pulse && !wasPulsing && this.locateSourceId) this.startPulse();
    if (!this.locateStyle.pulse && wasPulsing) this.stopPulse();
  }

  // ---------- 持续定位与地理编码 ----------

  getCurrentPosition(opts: CurrentPositionOptions = {}): Promise<LngLat> {
    if (opts.provider) return opts.provider({ enableHighAccuracy: opts.enableHighAccuracy, timeout: opts.timeout, maximumAge: opts.maximumAge });
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return Promise.reject(new SdkError('CAPABILITY_UNSUPPORTED', '当前环境不支持浏览器地理定位'));
    }
    return new Promise<LngLat>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve([pos.coords.longitude, pos.coords.latitude]),
        (err) => reject(err instanceof Error ? err : new Error(String(err))),
        { enableHighAccuracy: opts.enableHighAccuracy, timeout: opts.timeout, maximumAge: opts.maximumAge },
      );
    });
  }

  trackLocation(opts: TrackLocationOptions = {}): { stop(): void } {
    this.stopTracking();
    const onPos = (pos: LngLat): void => {
      this.lastLocation = pos;
      opts.onUpdate?.(pos);
      if (this.followEnabled) {
        this.map.easeTo({ center: pos as never, duration: 300 });
        if (opts.zoom !== undefined) this.map.setZoom(opts.zoom);
        if (this.locateSourceId) this.setLocatePosition(pos[0], pos[1]);
      }
    };
    const onErr = (err: Error): void => opts.onError?.(err);
    if (opts.watchProvider) {
      const cancel = opts.watchProvider(onPos, onErr);
      this.watchStop = () => { cancel(); this.watchStop = null; };
    } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
      const id = navigator.geolocation.watchPosition(
        (pos) => onPos([pos.coords.longitude, pos.coords.latitude]),
        (err) => onErr(err instanceof Error ? err : new Error(String(err))),
        { enableHighAccuracy: opts.enableHighAccuracy, maximumAge: opts.maximumAge, timeout: opts.timeout },
      );
      this.watchStop = () => { navigator.geolocation.clearWatch(id); this.watchStop = null; };
    } else {
      throw new SdkError('CAPABILITY_UNSUPPORTED', '当前环境不支持浏览器定位监听');
    }
    this.followEnabled = opts.follow !== false;
    return { stop: () => this.stopTracking() };
  }

  stopTracking(): void {
    this.watchStop?.();
    this.watchStop = null;
    this.followEnabled = false;
  }

  followLocation(enabled: boolean, opts: FollowLocationOptions = {}): void {
    this.followEnabled = enabled;
    if (enabled && this.lastLocation) {
      this.map.jumpTo({ center: this.lastLocation as never, zoom: opts.zoom ?? this.map.getZoom() });
      opts.onComplete?.();
    }
  }

  addressToCoord(address: string, opts: GeocodeOptions = {}): Promise<LngLat[]> {
    return geocodeAddress(address, opts);
  }

  coordToAddress(lng: number, lat: number, opts: ReverseGeocodeOptions = {}): Promise<string> {
    return reverseGeocode(lng, lat, opts);
  }

  destroy(): void {
    this.animate?.stop();
    this.history && (this.history as unknown as { destroy?: () => void }).destroy?.();
    this.history = null;
    this.unlockView();
    this.stopTracking();
    this.removeLocate();
  }
}
