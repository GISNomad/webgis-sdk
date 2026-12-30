/**
 * Leaflet 时间轴与时空能力：播放控件、图层时间绑定、时序服务、轨迹回放与逐帧导出。
 * 复用 shared/timeline-core 的虚拟时钟和轨迹插值算法。
 */

import * as L from 'leaflet';
import type { EventHandler, GeoJsonFeature, LngLat } from '../../types';
import type {
  ExportFramesOptions, MovingFeatureHandle, TimeSeriesServiceConfig,
  TimeSeriesServiceHandle, TimelineController, TimelineFrame, TimelineOptions, TimelineStatus,
  TimelineTime, TrajectoryPlaybackOptions,
} from '../../types/timeline';
import {
  TimelineClock, extractTrackFromFeatures, formatTimelineTime, interpolateTrack,
  normalizeFrames, normalizeTime,
} from '../../shared/timeline-core';
import { styleToPathOptions, toLatLng } from './leaflet-utils';
import type { LeafletLayerRecord } from './leaflet-layers';

export interface LeafletTimelineHost {
  readonly map: L.Map;
  readonly mapHost: HTMLElement;
  getAllLayers(): LeafletLayerRecord[];
  addLayer(def: import('../../types').LayerDef): LeafletLayerRecord;
  removeLayer(id: string): boolean;
  setLayerFilter(id: string, filter: import('../../types').LayerFilterExpr | null): void;
  setLayerVisible(id: string, visible: boolean): void;
  exportImage(opts?: Record<string, unknown>): Promise<Blob>;
}

let tlSeq = 0;

function readFeatureTime(f: GeoJsonFeature, field: string): number | null {
  const p = f.properties ?? {};
  const raw = p[field] ?? p.time ?? p.timestamp ?? p.datetime ?? p.date;
  if (raw === undefined || raw === null) return null;
  const ms = normalizeTime(raw as TimelineTime);
  return Number.isFinite(ms) ? ms : null;
}

function buildTimelineElement(host: LeafletTimelineHost, clock: TimelineClock): {
  element: HTMLElement; slider: HTMLInputElement; label: HTMLElement; playBtn: HTMLButtonElement;
} {
  const element = document.createElement('div');
  element.className = 'wgs-leaflet-timeline';
  element.style.cssText = 'position:absolute;left:12px;right:12px;bottom:12px;z-index:940;display:flex;align-items:center;gap:8px;padding:6px 10px;background:#0f172ae6;color:#f8fafc;border-radius:6px;font-size:12px;';
  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.textContent = '▶';
  playBtn.style.cssText = 'background:#2563eb;border:0;color:#fff;border-radius:4px;padding:3px 10px;cursor:pointer;';
  const stopBtn = document.createElement('button');
  stopBtn.type = 'button';
  stopBtn.textContent = '■';
  stopBtn.style.cssText = 'background:#334155;border:0;color:#fff;border-radius:4px;padding:3px 8px;cursor:pointer;';
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = String(clock.range[0]);
  slider.max = String(Math.max(clock.range[0] + 1, clock.range[1]));
  slider.step = '1';
  slider.value = String(clock.time);
  slider.style.cssText = 'flex:1;min-width:60px;';
  const label = document.createElement('span');
  label.style.cssText = 'min-width:140px;text-align:right;font-variant-numeric:tabular-nums;';
  label.textContent = formatTimelineTime(clock.time);
  element.append(playBtn, stopBtn, slider, label);
  host.mapHost.appendChild(element);
  return { element, slider, label, playBtn };
}

export function createLeafletTimeline(host: LeafletTimelineHost, opts: TimelineOptions = {}): TimelineController {
  const listeners = new Map<string, Set<EventHandler>>();
  const emit = (event: string, payload: unknown): void => listeners.get(event)?.forEach((cb) => cb(payload));
  const clock = new TimelineClock({
    frames: opts.frames, range: opts.range, initialTime: opts.initialTime,
    speed: opts.speed, loop: opts.loop,
    events: {
      timechange: (t) => opts.onTimeChange?.(t),
      tick: (t) => emit('tick', t),
      play: () => opts.onPlay?.(),
      pause: () => opts.onPause?.(),
      stop: () => opts.onStop?.(),
    },
  });
  const isContainerOwned = !opts.container;
  const target = opts.container ?? ((): HTMLElement => {
    const el = document.createElement('div');
    host.mapHost.appendChild(el);
    return el;
  })();
  proxyHost.host = host;
  const { element, slider, label, playBtn } = buildTimelineElement({ ...host, mapHost: target }, clock);
  if (isContainerOwned) target.style.display = 'contents';
  const onTick = (time: number): void => {
    slider.value = String(time);
    label.textContent = formatTimelineTime(time);
    emit('timechange', { time, frameIndex: clock.frameIndex });
  };
  const offClock = clock.onTick(onTick);
  playBtn.onclick = () => { if (clock.isPlaying) clock.pause(); else clock.play(); playBtn.textContent = clock.isPlaying ? '❚❚' : '▶'; };
  const stopBtn = element.querySelectorAll('button')[1];
  stopBtn.onclick = () => { clock.stop(); playBtn.textContent = '▶'; };
  slider.oninput = () => clock.seek(Number(slider.value));
  clock.onTick(() => { playBtn.textContent = clock.isPlaying ? '❚❚' : '▶'; });
  slider.min = String(clock.range[0]);
  slider.max = String(Math.max(clock.range[0] + 1, clock.range[1]));

  const defaultMode = opts.mode ?? 'accumulate';
  const defaultField = opts.timeField ?? 'time';
  const unbinds: Array<() => void> = [];
  const controller: TimelineController = {
    id: `timeline-${++tlSeq}`,
    element,
    addFrames: (frames, cb) => {
      clock.addFrames(frames);
      slider.min = String(clock.range[0]);
      slider.max = String(Math.max(clock.range[0] + 1, clock.range[1]));
      cb?.onSuccess?.(controller);
    },
    play: (speed) => { if (speed !== undefined) clock.setSpeed(speed); clock.play(); },
    pause: () => clock.pause(),
    stop: () => clock.stop(),
    seek: (time) => clock.seek(time),
    setSpeed: (n) => clock.setSpeed(n),
    setLoop: (loop) => clock.setLoop(loop),
    setRange: (start, end) => {
      clock.setRange(start, end);
      slider.min = String(clock.range[0]);
      slider.max = String(Math.max(clock.range[0] + 1, clock.range[1]));
    },
    onTick: (cb) => clock.onTick(cb),
    getCurrentTime: () => clock.time,
    getFrames: () => clock.getFrames(),
    getStatus: (): TimelineStatus => ({
      playing: clock.isPlaying, speed: clock.playSpeed, loop: clock.isLoop,
      range: [...clock.range] as [number, number], time: clock.time, frameIndex: clock.frameIndex,
    }),
    bindTimelineToLayers: (layerIds, bindOpts = {}) => {
      const field = bindOpts.timeField ?? defaultField;
      const mode = bindOpts.mode ?? defaultMode;
      const duration = clock.frameDuration;
      const unbind = (): void => {
        for (const id of layerIds) host.setLayerFilter(id, null);
      };
      const apply = (t: number): void => {
        for (const id of layerIds) {
          if (!host.getAllLayers().some((r) => r.id === id)) continue;
          host.setLayerFilter(id, (f) => {
            const ft = readFeatureTime(f as unknown as GeoJsonFeature, field);
            if (ft === null) return false;
            return mode === 'frame' ? ft >= t && ft < t + duration : ft <= t;
          });
        }
      };
      apply(clock.time);
      const off = clock.onTick(apply);
      const dispose = (): void => { off(); unbind(); };
      unbinds.push(dispose);
      return dispose;
    },
    sync: (other, syncOpts = {}) => {
      const a = clock.onTick((t) => other.seek(t));
      const b = syncOpts.bidirectional !== false ? (() => {
        const cb: EventHandler = (e) => {
          const t = typeof e === 'number' ? e : (e as { time?: number })?.time;
          if (typeof t === 'number') clock.seek(t);
        };
        other.on('timechange', cb);
        return () => other.off('timechange', cb);
      })() : () => {};
      const dispose = (): void => { a(); b(); };
      unbinds.push(dispose);
      return dispose;
    },
    update: (patch) => {
      if (patch.speed !== undefined) clock.setSpeed(patch.speed);
      if (patch.loop !== undefined) clock.setLoop(patch.loop);
      if (patch.range) clock.setRange(patch.range[0], patch.range[1]);
      if (patch.frames) controller.addFrames(patch.frames);
    },
    on: (event, cb) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
    },
    off: (event, cb) => { listeners.get(event)?.delete(cb); },
    remove: () => {
      while (unbinds.length) unbinds.pop()?.();
      offClock();
      clock.dispose();
      element.remove();
      if (!isContainerOwned) target.remove();
      listeners.clear();
    },
  };
  opts.onReady?.(controller);
  if (opts.autoPlay) controller.play();
  return controller;
}

/** 避免未使用变量告警的宿主引用（供后续扩展读取） */
const proxyHost: { host: LeafletTimelineHost | null } = { host: null };
export function getTimelineHost(): LeafletTimelineHost | null { return proxyHost.host; }

/** 时序瓦片服务：每个时刻一个图层，随时间轴切换显隐 */
export function addLeafletTimeSeriesService(
  host: LeafletTimelineHost,
  config: TimeSeriesServiceConfig,
): TimeSeriesServiceHandle {
  const id = config.id ?? `ts-service-${++tlSeq}`;
  const frames = normalizeFrames(config.times.map((t) => ({ time: normalizeTime(t) })));
  const timeline = createLeafletTimeline(host, { frames, initialTime: frames[0]?.time });
  const timeParam = config.timeParam ?? 'TIME';
  const layerMap = new Map<number, string>();
  for (const f of frames) {
    let url = config.url;
    if (config.type === 'wms' || !url.includes('{z}')) {
      const u = new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost');
      u.searchParams.set(timeParam, new Date(f.time).toISOString());
      url = u.toString();
    } else {
      url = url.replace('{time}', new Date(f.time).toISOString());
    }
    const rec = host.addLayer({
      id: `${id}-${f.time}`, name: `${config.name ?? id} @ ${formatTimelineTime(f.time)}`,
      type: config.type === 'wms' ? 'wms' : 'xyz', url,
      params: config.type === 'wms' ? { layers: config.layer ?? '', ...(config.params ?? {}) } : (config.params ?? {}),
      bounds: config.bounds, visible: false,
    });
    layerMap.set(f.time, rec.id);
  }
  const apply = (t: number): void => {
    let nearest = frames[0]?.time ?? t;
    for (const f of frames) if (f.time <= t + 0.5) nearest = f.time;
    for (const [ft, lid] of layerMap) host.setLayerVisible(lid, ft === nearest);
    config.onTimeChange?.(nearest, layerMap.get(nearest) ?? id);
  };
  const off = timeline.onTick(apply);
  apply(timeline.getCurrentTime());
  return {
    id, layerIds: [...layerMap.values()], timeline,
    seek: (time) => timeline.seek(time),
    remove: () => {
      off();
      timeline.remove();
      for (const lid of layerMap.values()) host.removeLayer(lid);
    },
  };
}

function normalizeTrack(host: LeafletTimelineHost, track: unknown): Array<{ time: number; lngLat: LngLat }> {
  if (Array.isArray(track)) {
    if (track.length && typeof track[0] === 'object' && track[0] !== null && 'lngLat' in track[0]) {
      return track
        .map((p) => ({
          time: normalizeTime((p as { time: TimelineTime }).time),
          lngLat: (p as { lngLat: LngLat }).lngLat,
        }))
        .filter((p) => Number.isFinite(p.time) && Array.isArray(p.lngLat))
        .sort((a, b) => a.time - b.time);
    }
    if (track.length && Array.isArray(track[0])) {
      return track.map((p, i) => ({ time: i * 1000, lngLat: [Number(p[0]), Number(p[1])] as LngLat }));
    }
    if (track.length && typeof track[0] === 'object' && track[0] !== null && 'geometry' in track[0]) {
      return extractTrackFromFeatures(track as GeoJsonFeature[]).map((p) => ({ time: p.time, lngLat: p.lngLat as LngLat }));
    }
  }
  const obj = track as { features?: GeoJsonFeature[]; type?: string } | null;
  if (obj?.features) return extractTrackFromFeatures(obj.features).map((p) => ({ time: p.time, lngLat: p.lngLat as LngLat }));
  if (obj?.type === 'FeatureCollection' || obj?.type === 'Feature') {
    return extractTrackFromFeatures([obj as unknown as GeoJsonFeature]).map((p) => ({ time: p.time, lngLat: p.lngLat as LngLat }));
  }
  void host;
  return [];
}

/** 移动要素 / 轨迹回放（连续插值，非跳跃点） */
export function addLeafletTrajectoryPlayback(
  host: LeafletTimelineHost,
  track: unknown,
  opts: TrajectoryPlaybackOptions = {},
): MovingFeatureHandle {
  const points = normalizeTrack(host, track);
  if (!points.length) throw new Error('轨迹回放缺少有效时间点');
  const id = opts.id ?? `trajectory-${++tlSeq}`;
  const layerId = `trajectory-layer-${++tlSeq}`;
  const timeline = opts.timeline ?? createLeafletTimeline(host, {
    frames: points.map((p) => ({ time: p.time })),
    speed: opts.speed,
    initialTime: points[0].time,
  });
  timeline.setRange(points[0].time, points[points.length - 1].time);
  const pane = 'wgs-timeline-pane';
  if (!host.map.getPane(pane)) {
    const el = host.map.createPane(pane);
    el.style.zIndex = '715';
    el.style.pointerEvents = 'none';
  }
  let trackLine: L.Polyline | null = null;
  if (opts.showTrackLine !== false) {
    const pathStyle = styleToPathOptions(opts.lineStyle as never);
    trackLine = L.polyline(points.map((p) => toLatLng(p.lngLat)), { pane, ...pathStyle }).addTo(host.map);
  }
  const markerStyle = styleToPathOptions(opts.style as never);
  const marker = L.circleMarker(toLatLng(points[0].lngLat), {
    pane, radius: Number(markerStyle.radius ?? 8),
    color: String(markerStyle.color ?? '#ffffff'),
    fillColor: String(markerStyle.fillColor ?? '#2563eb'),
    fillOpacity: 1, weight: 2,
  }).addTo(host.map);
  const update = (t: number): void => {
    const pos = interpolateTrack(points, t);
    if (!pos) return;
    marker.setLatLng(toLatLng(pos));
    opts.onTick?.(pos, t);
  };
  const off = timeline.onTick(update);
  update(timeline.getCurrentTime());
  if (opts.autoPlay) timeline.play();
  return {
    id, layerId, timeline,
    play: () => timeline.play(),
    pause: () => timeline.pause(),
    stop: () => timeline.stop(),
    seek: (time) => timeline.seek(time),
    getPosition: () => {
      const ll = marker.getLatLng();
      return [ll.lng, ll.lat] as LngLat;
    },
    remove: () => {
      off();
      marker.remove();
      trackLine?.remove();
      if (!opts.timeline) timeline.remove();
      void host.removeLayer(layerId);
    },
  };
}

/** 逐帧导出：按时间轴帧列表或 count 采样导出 PNG/JPEG Blob */
export async function exportLeafletTimelineFrames(
  host: LeafletTimelineHost,
  timeline: TimelineController,
  opts: ExportFramesOptions = {},
): Promise<Blob[]> {
  const frames = timeline.getFrames();
  const times: number[] = frames.length
    ? frames.map((f: TimelineFrame) => f.time)
    : (() => {
      const [start, end] = timeline.getStatus().range;
      const count = Math.max(1, opts.count ?? 5);
      return Array.from({ length: count }, (_, i) => start + ((end - start) * i) / Math.max(1, count - 1));
    })();
  const limited = opts.count && opts.count > 0 ? times.slice(0, opts.count) : times;
  const out: Blob[] = [];
  for (let i = 0; i < limited.length; i++) {
    timeline.seek(limited[i]);
    const blob = await host.exportImage({
      format: opts.format ?? 'image/png', quality: opts.quality ?? 0.92, autoDownload: false,
    });
    out.push(blob);
    opts.onProgress?.(i + 1, limited.length);
  }
  return out;
}
