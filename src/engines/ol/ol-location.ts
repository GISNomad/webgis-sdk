/** 定位与视图扩展：视图历史、锁定、路径漫游、定位点、持续跟踪、地理编码 */

import Feature from 'ol/Feature';
import Point from 'ol/geom/Point';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import { fromLonLat } from 'ol/proj';
import {
  DragPan, DragRotate, DragZoom, DoubleClickZoom,
  KeyboardPan, KeyboardZoom, MouseWheelZoom,
  PinchRotate, PinchZoom, Interaction,
} from 'ol/interaction';

import { SdkError, type EventHandler, type LngLat } from '../../types';
import type {
  AnimateAlongHandle,
  AnimateAlongOptions,
  GeocodeOptions,
  LocateStyleSpec,
  LockViewOptions,
  ReverseGeocodeOptions,
  ShowLocationHandle,
  ShowLocationOptions,
  TrackLocationOptions,
  ViewHistoryHandle,
  ViewSnapshot,
  FollowLocationOptions,
  CurrentPositionOptions,
} from '../../types/location';
import { parseGeometryInput } from './ol-analysis';
import { collectPositions } from '../../shared/geometry-analysis';
import type { OlEngine } from './ol-engine';

const DEFAULT_LOCATE_STYLE: LocateStyleSpec = {
  circleColor: '#2563eb',
  circleRadius: 8,
  circleStrokeColor: '#ffffff',
  circleStrokeWidth: 2,
  pulse: false,
  pulseColor: 'rgba(37, 99, 235, 0.35)',
};

function normalizePath(input: unknown): LngLat[] {
  if (typeof input === 'string' || (typeof input === 'object' && input !== null && 'type' in input)) {
    return collectPositions(parseGeometryInput(input as never));
  }
  if (!Array.isArray(input)) return [];
  return input
    .map((p) => (Array.isArray(p) && p.length >= 2 ? [Number(p[0]), Number(p[1])] as LngLat : null))
    .filter((x): x is LngLat => x !== null && Number.isFinite(x[0]) && Number.isFinite(x[1]));
}

function distance(a: LngLat, b: LngLat): number {
  const dx = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180);
  const dy = b[1] - a[1];
  return Math.hypot(dx, dy);
}

export class OlLocationController {
  private lastLocation: LngLat | null = null;
  private locateStyle: LocateStyleSpec = { ...DEFAULT_LOCATE_STYLE };
  private locateLayer: VectorLayer<VectorSource> | null = null;
  private locateLayerId = 'locate-point';
  private pulseTimer: ReturnType<typeof setInterval> | null = null;
  private pulsePhase = 0;
  private watchStop: (() => void) | null = null;
  private followEnabled = false;
  private followZoom: number | undefined;
  private viewUnlock: (() => void) | null = null;
  private animate: AnimateAlongHandle | null = null;
  private history: ViewHistoryHandle | null = null;

  constructor(private readonly engine: OlEngine) {}

 // ---------- 视图历史 ----------

  viewHistory(): ViewHistoryHandle {
    if (this.history) return this.history;
    const listeners = new Map<string, Set<EventHandler>>();
    const emit = (event: string, payload: unknown) => listeners.get(event)?.forEach((cb) => cb(payload));
    const snapshot = (): ViewSnapshot => {
      const s = this.engine.getViewState();
      return { center: [...s.center] as LngLat, zoom: s.zoom, rotation: s.rotation };
    };
    const stack: ViewSnapshot[] = [snapshot()];
    let index = 0;
    let suppress = false;

    const same = (a: ViewSnapshot, b: ViewSnapshot) =>
      Math.abs(a.center[0] - b.center[0]) < 1e-6
      && Math.abs(a.center[1] - b.center[1]) < 1e-6
      && Math.abs(a.zoom - b.zoom) < 0.01
      && Math.abs(a.rotation - b.rotation) < 0.001;
    const apply = (s: ViewSnapshot) => {
      suppress = true;
      try {
        this.engine.view.setCenter(fromLonLat(s.center));
        this.engine.view.setZoom(s.zoom);
        this.engine.view.setRotation((s.rotation * Math.PI) / 180);
        this.engine.map.render();
      } finally {
        suppress = false;
      }
      emit('change', { index, history: [...stack], current: s });
    };

    const onMoveEnd = () => {
      if (suppress) return;
      const cur = snapshot();
      if (same(stack[index], cur)) return;
      stack.splice(index + 1);
      stack.push(cur);
      if (stack.length > 50) stack.shift();
      index = stack.length - 1;
      emit('change', { index, history: [...stack], current: cur });
    };
    this.engine.map.on('moveend', onMoveEnd);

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
      on(event, cb) {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(cb);
      },
      off(event, cb) { listeners.get(event)?.delete(cb); },
    };
    (handle as unknown as { destroy: () => void }).destroy = () => {
      this.engine.map.un('moveend', onMoveEnd);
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
    const allowRotate = Boolean(opts.allowRotate);
    const saved: Array<{ interaction: Interaction; active: boolean }> = [];
    this.engine.map.getInteractions().forEach((interaction) => {
      const pan = interaction instanceof DragPan || interaction instanceof KeyboardPan;
      const zoom = interaction instanceof MouseWheelZoom || interaction instanceof DoubleClickZoom
        || interaction instanceof PinchZoom || interaction instanceof DragZoom || interaction instanceof KeyboardZoom;
      const rotate = interaction instanceof DragRotate || interaction instanceof PinchRotate;
      if (!pan && !zoom && !rotate) return;
      if ((pan && allowPan) || (zoom && allowZoom) || (rotate && allowRotate)) return;
      saved.push({ interaction, active: interaction.getActive() });
      interaction.setActive(false);
    });
    this.viewUnlock = () => {
      saved.forEach(({ interaction, active }) => interaction.setActive(active));
      this.viewUnlock = null;
    };
    opts.onComplete?.();
    return { locked: true, unlock: () => this.unlockView() };
  }

  unlockView(): void {
    this.viewUnlock?.();
  }

 // ---------- 沿路径漫游 ----------

  animateAlong(path: unknown, opts: AnimateAlongOptions = {}): AnimateAlongHandle {
    this.animate?.stop();
    const points = normalizePath(path);
    if (points.length < 2) throw new SdkError('INVALID_CONFIG', 'animateAlong 需要至少两个坐标点');
    const cum = [0];
    for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + distance(points[i - 1], points[i]));
    const total = cum[cum.length - 1] || 1;
    const duration = Math.max(100, opts.duration ?? 4000);
    const start = opts.zoom !== undefined ? this.engine.view.getZoom() : undefined;
    let elapsed = 0;
    let lastReal = Date.now();
    let paused = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;

    const sample = (d: number) => {
      const target = Math.min(total, Math.max(0, d));
      let i = 1;
      while (i < cum.length - 1 && cum[i] < target) i++;
      const span = cum[i] - cum[i - 1] || 1;
      const t = (target - cum[i - 1]) / span;
      const a = points[i - 1];
      const b = points[i];
      const center: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const bearing = opts.followBearing ? Math.atan2(b[0] - a[0], b[1] - a[1]) : undefined;
      return { center, bearing };
    };
    const apply = (ratio: number) => {
      const { center, bearing } = sample(ratio * total);
      this.engine.view.setCenter(fromLonLat(center));
      if (opts.zoom !== undefined && start !== undefined) {
        this.engine.view.setZoom(start + (opts.zoom - start) * ratio);
      }
      if (bearing !== undefined) this.engine.view.setRotation(-bearing);
      this.engine.map.render();
      opts.onProgress?.(Math.round(ratio * 100), 100);
    };
    const stopTimer = () => { if (timer) clearInterval(timer); timer = null; };
    const finish = () => {
      stopTimer();
      this.animate = null;
      opts.onEnd?.();
    };
    const tick = () => {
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

  private locateStyleToSpec(style: LocateStyleSpec) {
    return {
      type: 'circle' as const,
      circleRadius: style.circleRadius ?? 8,
      circleColor: style.circleColor ?? '#2563eb',
      circleStrokeColor: style.circleStrokeColor ?? '#ffffff',
      circleStrokeWidth: style.circleStrokeWidth ?? 2,
    };
  }

  private stopPulse(): void {
    if (this.pulseTimer) clearInterval(this.pulseTimer);
    this.pulseTimer = null;
    this.pulsePhase = 0;
  }

  private startPulse(): void {
    this.stopPulse();
    this.pulseTimer = setInterval(() => {
      this.pulsePhase = (this.pulsePhase + 1) % 24;
      this.refreshLocateStyle();
    }, 60);
  }

  private refreshLocateStyle(): void {
    if (!this.locateLayer) return;
    const source = this.locateLayer.getSource();
    const dot = source?.getFeatureById('locate-dot');
    const halo = source?.getFeatureById('locate-halo');
    const style = this.locateStyle;
    if (dot) dot.setStyle(this.engine.styleForSpec(this.locateStyleToSpec(style)) as never);
    if (halo) {
      const t = this.pulsePhase / 24;
      halo.setStyle(this.engine.styleForSpec({
        type: 'circle',
        circleRadius: (style.circleRadius ?? 8) * (1 + t * 2.5),
        circleColor: style.pulseColor ?? 'rgba(37, 99, 235, 0.28)',
      }) as never);
    }
    this.engine.map.render();
  }

  showLocation(lng: number, lat: number, opts: ShowLocationOptions = {}): ShowLocationHandle {
    this.stopPulse();
    this.locateStyle = { ...this.locateStyle, ...opts.style };
    if (opts.pulse !== undefined) this.locateStyle.pulse = opts.pulse;
    if (!this.locateLayer) {
      const source = new VectorSource();
      const layer = new VectorLayer({ source });
      layer.set('id', this.locateLayerId);
      layer.setZIndex(970);
      this.engine.registerRawLayer(this.locateLayerId, layer);
      this.locateLayer = layer;
    }
    const source = this.locateLayer.getSource()!;
    source.clear();
    const pos = fromLonLat([lng, lat]);
    const halo = new Feature({ geometry: new Point(pos) });
    halo.setId('locate-halo');
    const dot = new Feature({ geometry: new Point(pos) });
    dot.setId('locate-dot');
    source.addFeatures([halo, dot]);
    this.refreshLocateStyle();
    if (this.locateStyle.pulse) this.startPulse();
    if (opts.zoom !== undefined) {
      this.engine.view.setCenter(pos);
      this.engine.view.setZoom(opts.zoom);
    }
    this.lastLocation = [lng, lat];
    return {
      layerId: this.locateLayerId,
      setPosition: (nextLng, nextLat) => {
        const next = fromLonLat([nextLng, nextLat]);
        source.getFeatures().forEach((f) => {
          const g = f.getGeometry();
          if (g instanceof Point) g.setCoordinates(next);
        });
        this.lastLocation = [nextLng, nextLat];
        this.engine.map.render();
      },
      remove: () => this.removeLocateLayer(),
    };
  }

  private removeLocateLayer(): void {
    this.stopPulse();
    if (this.locateLayer) {
      this.engine.map.removeLayer(this.locateLayer);
      this.engine.removeLayer(this.locateLayerId);
      this.locateLayer = null;
    }
  }

  setLocateStyle(style: LocateStyleSpec): void {
    const wasPulsing = this.locateStyle.pulse;
    this.locateStyle = { ...this.locateStyle, ...style };
    this.refreshLocateStyle();
    if (this.locateLayer && this.locateStyle.pulse && !wasPulsing) this.startPulse();
    if (this.locateStyle.pulse === false) this.stopPulse();
  }

 // ---------- 定位 ----------

  getCurrentPosition(opts: CurrentPositionOptions = {}): Promise<LngLat> {
    const provider = opts.provider;
    if (provider) return provider(opts).then((p) => { this.lastLocation = p; return p; });
    if (typeof navigator !== 'undefined' && navigator.geolocation?.getCurrentPosition) {
      return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const p: LngLat = [pos.coords.longitude, pos.coords.latitude];
            this.lastLocation = p;
            resolve(p);
          },
          (err) => reject(new SdkError('SERVICE_LOAD_FAILED', `浏览器定位失败：${err.message}`, { cause: err })),
          { enableHighAccuracy: opts.enableHighAccuracy, timeout: opts.timeout, maximumAge: opts.maximumAge },
        );
      });
    }
    if (this.lastLocation) return Promise.resolve(this.lastLocation);
    return Promise.reject(new SdkError('CAPABILITY_UNSUPPORTED', '当前环境无定位能力，请传入 provider'));
  }

  trackLocation(opts: TrackLocationOptions = {}): { stop(): void } {
    this.stopTracking();
    const apply = (pos: LngLat) => {
      this.lastLocation = pos;
      if (!this.locateLayer) this.showLocation(pos[0], pos[1], { style: this.locateStyle });
      else {
        const source = this.locateLayer.getSource();
        source?.getFeatures().forEach((f) => {
          const g = f.getGeometry();
          if (g instanceof Point) (g as Point).setCoordinates(fromLonLat(pos));
        });
        this.engine.map.render();
      }
      if (this.followEnabled || opts.follow) {
        this.engine.view.setCenter(fromLonLat(pos));
        if (opts.zoom ?? this.followZoom) this.engine.view.setZoom((opts.zoom ?? this.followZoom)!);
      }
      opts.onUpdate?.(pos);
      this.engine.emit('locationupdate', pos);
    };
    const fail = (err: Error) => {
      opts.onError?.(err);
      this.engine.emit('error', err);
    };
    if (opts.watchProvider) {
      this.watchStop = opts.watchProvider(apply, fail);
    } else if (typeof navigator !== 'undefined' && navigator.geolocation?.watchPosition) {
      const wid = navigator.geolocation.watchPosition(
        (pos) => apply([pos.coords.longitude, pos.coords.latitude]),
        (err) => fail(new Error(err.message)),
        { enableHighAccuracy: opts.enableHighAccuracy, maximumAge: opts.maximumAge, timeout: opts.timeout },
      );
      this.watchStop = () => navigator.geolocation.clearWatch(wid);
    } else {
      fail(new SdkError('CAPABILITY_UNSUPPORTED', '当前环境无持续定位能力，请传入 watchProvider'));
    }
    return { stop: () => this.stopTracking() };
  }

  stopTracking(): void {
    this.watchStop?.();
    this.watchStop = null;
    this.engine.emit('trackingstop', {});
  }

  followLocation(enabled: boolean, opts: FollowLocationOptions = {}): void {
    this.followEnabled = Boolean(enabled);
    this.followZoom = opts.zoom;
    if (this.followEnabled && this.lastLocation) {
      this.engine.view.setCenter(fromLonLat(this.lastLocation));
      if (opts.zoom !== undefined) this.engine.view.setZoom(opts.zoom);
      this.engine.map.render();
    }
    opts.onComplete?.();
  }

 // ---------- 地理编码 ----------

  async addressToCoord(address: string, opts: GeocodeOptions = {}): Promise<LngLat[]> {
    const run = async (): Promise<LngLat[]> => {
      if (opts.provider) return opts.provider(address, opts);
      const endpoint = opts.endpoint ?? 'https://nominatim.openstreetmap.org/search';
      const params = new URLSearchParams({
        format: 'json',
        q: address,
        limit: String(opts.limit ?? 5),
        'accept-language': opts.lang ?? 'zh-CN',
      });
      const resp = await fetch(`${endpoint}?${params.toString()}`);
      if (!resp.ok) throw new Error(`地理编码服务失败：HTTP ${resp.status}`);
      const data = await resp.json() as Array<{ lon?: string; lat?: string }>;
      return data
        .map((r) => [Number(r.lon), Number(r.lat)] as LngLat)
        .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    };
    try {
      const result = await run();
      opts.onSuccess?.(result);
      return result;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      opts.onError?.(error);
      throw error;
    }
  }

  async coordToAddress(lng: number, lat: number, opts: ReverseGeocodeOptions = {}): Promise<string> {
    const run = async (): Promise<string> => {
      if (opts.provider) return opts.provider(lng, lat, opts);
      const endpoint = opts.endpoint ?? 'https://nominatim.openstreetmap.org/reverse';
      const params = new URLSearchParams({
        format: 'json',
        lon: String(lng),
        lat: String(lat),
        'accept-language': opts.lang ?? 'zh-CN',
      });
      const resp = await fetch(`${endpoint}?${params.toString()}`);
      if (!resp.ok) throw new Error(`逆地理编码服务失败：HTTP ${resp.status}`);
      const data = await resp.json() as { display_name?: string };
      return data.display_name ?? '';
    };
    try {
      const result = await run();
      opts.onSuccess?.(result);
      return result;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      opts.onError?.(error);
      throw error;
    }
  }

  getPosition(): LngLat | null {
    return this.lastLocation ? [...this.lastLocation] as LngLat : null;
  }

  destroy(): void {
    this.animate?.stop();
    this.stopPulse();
    this.watchStop?.();
    this.watchStop = null;
    this.unlockView();
    (this.history as unknown as { destroy?: () => void } | null)?.destroy?.();
    this.history = null;
    this.removeLocateLayer();
  }
}
