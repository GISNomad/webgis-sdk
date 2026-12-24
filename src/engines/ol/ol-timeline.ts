/** 时间轴与时空能力：OL 引擎实现（DOM 控制器 + 图层绑定 + 轨迹回放） */

import Feature from 'ol/Feature';
import Point from 'ol/geom/Point';
import LineString from 'ol/geom/LineString';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import { fromLonLat } from 'ol/proj';

import type { EventHandler, GeoJsonFeature, LngLat } from '../../types';
import type {
  ExportFramesOptions,
  MovingFeatureHandle,
  MovingFeatureOptions,
  TimeSeriesServiceConfig,
  TimeSeriesServiceHandle,
  TimelineController,
  TimelineFrame,
  TimelineOptions,
  TimelineStatus,
  TimelineTime,
  TrackPoint,
  TrajectoryPlaybackOptions,
} from '../../types/timeline';
import {
  extractTrackFromFeatures,
  formatTimelineTime,
  interpolateTrack,
  normalizeFrames,
  normalizeTime,
  TimelineClock,
} from '../../shared/timeline-core';
import type { OlEngine } from './ol-engine';

let timelineSeq = 0;
let seriesSeq = 0;
let trackSeq = 0;

function asTrackPoints(input: unknown): TrackPoint[] {
  const arr = Array.isArray(input)
    ? input
    : (input as { type?: string; features?: unknown[] })?.features
      ?? (input as { features?: unknown[] })?.features
      ?? [];
  if (!Array.isArray(arr)) return [];
  const features: GeoJsonFeature[] = arr.filter((x): x is GeoJsonFeature =>
    typeof x === 'object' && x !== null && (x as GeoJsonFeature).type === 'Feature');
  if (features.length) {
    return extractTrackFromFeatures(features).map((p) => ({
      time: p.time,
      lngLat: p.lngLat,
      properties: p.properties,
    }));
  }
  const out: TrackPoint[] = [];
  for (const item of arr) {
    const rec = item as Partial<TrackPoint> & { coord?: LngLat; coordinates?: LngLat; time?: TimelineTime };
    const lngLat = rec.lngLat ?? rec.coord ?? rec.coordinates;
    if (!Array.isArray(lngLat) || lngLat.length < 2) continue;
    const t = normalizeTime(rec.time as TimelineTime);
    if (!Number.isFinite(t)) continue;
    out.push({
      time: t,
      lngLat: [Number(lngLat[0]), Number(lngLat[1])],
      properties: rec.properties,
    });
  }
  return out.sort((a, b) => a.time - b.time);
}

export function createTimelineController(engine: OlEngine, opts: TimelineOptions = {}): TimelineController {
  const id = `timeline-${++timelineSeq}`;
  const listeners = new Map<string, Set<EventHandler>>();
  const emit = (event: string, payload?: unknown) => {
    listeners.get(event)?.forEach((cb) => cb(payload));
  };

  const clock = new TimelineClock({
    frames: opts.frames,
    range: opts.range,
    initialTime: opts.initialTime,
    speed: opts.speed,
    loop: opts.loop,
    events: {
      timechange: (time) => {
        syncSlider();
        emit('timechange', time);
        opts.onTimeChange?.(time);
        engine.map.render();
      },
      tick: (time) => {
        emit('tick', time);
        opts.onTick?.(time);
      },
      play: () => { syncButtons(); emit('play'); opts.onPlay?.(); },
      pause: () => { syncButtons(); emit('pause'); opts.onPause?.(); },
      stop: () => { syncButtons(); emit('stop'); opts.onStop?.(); },
    },
  });

  const el = document.createElement('div');
  el.className = 'wgs-timeline';
  el.dataset.timelineId = id;
  el.innerHTML = `
    <button type="button" class="wgs-tl-play" title="播放/暂停">▶</button>
    <button type="button" class="wgs-tl-stop" title="停止">■</button>
    <input type="range" class="wgs-tl-slider" min="0" max="1000" step="1" value="0" aria-label="时间轴" />
    <span class="wgs-tl-label"></span>
    <select class="wgs-tl-speed" title="播放速度">
      <option value="0.5">0.5x</option>
      <option value="1" selected>1x</option>
      <option value="2">2x</option>
      <option value="4">4x</option>
      <option value="8">8x</option>
    </select>
    <label class="wgs-tl-loop"><input type="checkbox" /> 循环</label>
  `;
  const playBtn = el.querySelector<HTMLButtonElement>('.wgs-tl-play')!;
  const stopBtn = el.querySelector<HTMLButtonElement>('.wgs-tl-stop')!;
  const slider = el.querySelector<HTMLInputElement>('.wgs-tl-slider')!;
  const label = el.querySelector<HTMLSpanElement>('.wgs-tl-label')!;
  const speedSel = el.querySelector<HTMLSelectElement>('.wgs-tl-speed')!;
  const loopChk = el.querySelector<HTMLInputElement>('.wgs-tl-loop input')!;

  const syncSlider = () => {
    const [start, end] = clock.range;
    const ratio = end <= start ? 0 : (clock.time - start) / (end - start);
    slider.value = String(Math.round(Math.max(0, Math.min(1, ratio)) * 1000));
    const idx = clock.frameIndex;
    label.textContent = `${formatTimelineTime(clock.time)}${idx >= 0 ? ` · ${idx + 1}/${clock.getFrames().length}` : ''}`;
  };
  const syncButtons = () => {
    playBtn.textContent = clock.isPlaying ? '⏸' : '▶';
  };
  syncSlider();
  syncButtons();
  speedSel.value = String(clock.playSpeed);
  loopChk.checked = clock.isLoop;

  playBtn.addEventListener('click', () => (clock.isPlaying ? controller.pause() : controller.play()));
  stopBtn.addEventListener('click', () => controller.stop());
  slider.addEventListener('input', () => {
    const [start, end] = clock.range;
    controller.seek(start + (Number(slider.value) / 1000) * (end - start));
  });
  speedSel.addEventListener('change', () => controller.setSpeed(Number(speedSel.value)));
  loopChk.addEventListener('change', () => controller.setLoop(loopChk.checked));

  const host = opts.container ?? engine.map.getViewport();
  host?.appendChild(el);

  const controller: TimelineController = {
    id,
    element: el,
    addFrames(frames, cb) {
      clock.addFrames(frames);
      syncSlider();
      cb?.onComplete?.();
      cb?.onSuccess?.(controller);
    },
    play(speed) {
      if (speed !== undefined) speedSel.value = String(Math.max(0.5, speed));
      clock.play(speed);
    },
    pause: () => clock.pause(),
    stop: () => clock.stop(),
    seek: (time) => clock.seek(time),
    setSpeed(n) {
      clock.setSpeed(n);
      speedSel.value = String(clock.playSpeed);
    },
    setLoop(loop) {
      clock.setLoop(loop);
      loopChk.checked = clock.isLoop;
    },
    setRange(start, end) {
      clock.setRange(start, end);
      syncSlider();
    },
    onTick: (cb) => clock.onTick(cb),
    getCurrentTime: () => clock.time,
    getFrames: () => clock.getFrames(),
    getStatus: (): TimelineStatus => ({
      playing: clock.isPlaying,
      speed: clock.playSpeed,
      loop: clock.isLoop,
      range: clock.range,
      time: clock.time,
      frameIndex: clock.frameIndex,
    }),
    bindTimelineToLayers(layerIds, bindOpts = {}) {
      const timeField = bindOpts.timeField ?? opts.timeField ?? 'time';
      const mode = bindOpts.mode ?? opts.mode ?? 'accumulate';
      const unbinds = layerIds.map((lid) => {
        engine.setLayerTimeBinding(lid, {
          timeField,
          mode,
          frameDuration: clock.frameDuration,
          getCurrentTime: () => clock.time,
        });
        return () => engine.setLayerTimeBinding(lid, null);
      });
      return () => unbinds.forEach((fn) => fn());
    },
    sync(other, syncOpts = {}) {
      const bidirectional = syncOpts.bidirectional !== false;
      let guard = false;
      const aToB = (ev: unknown) => {
        const t = Number(ev);
        if (guard || Math.abs(other.getCurrentTime() - t) < 1) return;
        guard = true;
        try { other.seek(t); } finally { guard = false; }
      };
      const bToA = (ev: unknown) => {
        const num = Number(ev);
        if (guard || Math.abs(clock.time - num) < 1) return;
        guard = true;
        try { clock.seek(num); } finally { guard = false; }
      };
      controller.on('timechange', aToB);
      if (bidirectional) other.on('timechange', bToA);
      return () => {
        controller.off('timechange', aToB);
        if (bidirectional) other.off('timechange', bToA);
      };
    },
    update(next) {
      if (next.frames) controller.addFrames(next.frames);
      if (next.range) controller.setRange(next.range[0], next.range[1]);
      if (next.speed !== undefined) controller.setSpeed(next.speed);
      if (next.loop !== undefined) controller.setLoop(next.loop);
      if (next.initialTime !== undefined) controller.seek(next.initialTime);
    },
    on(event, cb) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
    },
    off(event, cb) { listeners.get(event)?.delete(cb); },
    remove() {
      clock.dispose();
      el.remove();
      listeners.clear();
      if (engine.getTimeline() === controller) engine.setTimeline(null);
    },
  };
  engine.setTimeline(controller);
  clock.seek(clock.time);
  opts.onReady?.(controller);
  emit('ready', controller);
  return controller;
}

/** 多时相服务：按时刻自动切换可见图层 */
export function addTimeSeriesService(
  engine: OlEngine,
  config: TimeSeriesServiceConfig,
): TimeSeriesServiceHandle {
  const times = normalizeFrames(config.times).map((f) => f.time);
  if (!times.length) {
    throw new Error('addTimeSeriesService 需要至少一个时相');
  }
  const id = config.id ?? `timeseries-${++seriesSeq}`;
  const timeParam = config.timeParam ?? 'TIME';
  const layerIds: string[] = [];
  times.forEach((time, index) => {
    const iso = new Date(time).toISOString();
    const layerId = `${id}-${index}`;
    const def: Record<string, unknown> = {
      id: layerId,
      name: `${config.name ?? id} · ${formatTimelineTime(time)}`,
      type: config.type ?? 'wms',
      url: config.url.replace(/\{time\}/gi, iso),
      params: { ...(config.params ?? {}), [timeParam]: iso },
      visible: index === 0,
    };
    engine.addLayer(def as never);
    layerIds.push(layerId);
  });

  const container = document.createElement('div');
  const timeline = createTimelineController(engine, {
    frames: times,
    container,
    initialTime: times[0],
    onTimeChange: (t) => {
      let idx = 0;
      for (let i = 0; i < times.length; i++) if (times[i] <= t + 0.5) idx = i;
      layerIds.forEach((lid, i) => engine.setLayerVisible(lid, i === idx));
      config.onTimeChange?.(times[idx], layerIds[idx]);
    },
  });
  return {
    id,
    layerIds,
    timeline,
    seek: (time) => timeline.seek(time),
    remove: () => {
      timeline.remove();
      layerIds.forEach((lid) => engine.removeLayer(lid));
    },
  };
}

/** 移动要素与轨迹回放（共用实现，额外绘制轨迹线） */
export function addTrajectory(
  engine: OlEngine,
  track: unknown,
  opts: MovingFeatureOptions & TrajectoryPlaybackOptions = {},
  includeLine = false,
): MovingFeatureHandle {
  const points = asTrackPoints(track);
  if (!points.length) throw new Error('轨迹数据为空或格式无效');
  const id = opts.id ?? `track-${++trackSeq}`;
  const layerId = `${id}-point`;
  const times = points.map((p) => p.time);
  const end = times[times.length - 1];

  let lineLayerId: string | null = null;
  if (includeLine && opts.showTrackLine !== false) {
    lineLayerId = `${id}-line`;
    const coords = points.map((p) => fromLonLat(p.lngLat));
    const line = new Feature({ geometry: new LineString(coords) });
    line.setId(`${lineLayerId}-f1`);
    const source = new VectorSource({ features: [line] });
    const layer = new VectorLayer({ source, style: engine.styleForSpec(opts.lineStyle ?? {
      type: 'line', lineColor: '#f59e0b', lineWidth: 3,
    }) });
    engine.registerRawLayer(lineLayerId, layer);
  }

  const marker = new Feature({ geometry: new Point(fromLonLat(points[0].lngLat)) });
  marker.setId(`${layerId}-f1`);
  const markerSource = new VectorSource({ features: [marker] });
  const markerLayer = new VectorLayer({
    source: markerSource,
    style: engine.styleForSpec(opts.style ?? {
      type: 'circle', circleRadius: 8, circleColor: '#dc2626', circleStrokeColor: '#ffffff', circleStrokeWidth: 2,
    }),
  });
  markerLayer.setZIndex(950);
  engine.registerRawLayer(layerId, markerLayer);

  const clockOrNew = opts.timeline
    ? null
    : createTimelineController(engine, { frames: times, speed: opts.speed, container: document.createElement('div') });
  const timeline = opts.timeline ?? clockOrNew!;
  let ended = false;

  const updateAt = (t: number) => {
    const pos = interpolateTrack(points, t) ?? points[0].lngLat;
    const geom = marker.getGeometry();
    if (geom instanceof Point) geom.setCoordinates(fromLonLat(pos));
    engine.map.render();
    opts.onTick?.(pos, t);
    if (includeLine && t >= end && !timeline.getStatus().loop && !ended) {
      ended = true;
      opts.onEnd?.();
    }
  };
  const offTick = timeline.onTick(updateAt);
  updateAt(timeline.getCurrentTime());
  if (opts.autoPlay) timeline.play(opts.speed);

  const handle: MovingFeatureHandle = {
    id,
    layerId,
    timeline,
    play: () => { ended = false; timeline.play(opts.speed); },
    pause: () => timeline.pause(),
    stop: () => timeline.stop(),
    seek: (time) => { ended = false; timeline.seek(time); },
    getPosition: () => interpolateTrack(points, timeline.getCurrentTime()) ?? points[0].lngLat,
    remove: () => {
      offTick();
      engine.map.removeLayer(markerLayer);
      engine.removeLayer(layerId);
      if (lineLayerId) { engine.map.removeLayer(engine.getRawLayer(lineLayerId)!); engine.removeLayer(lineLayerId); }
      if (clockOrNew) clockOrNew.remove();
    },
  };
  return handle;
}

/** 逐帧导出 PNG/JPEG 序列 */
export async function exportTimelineFrames(
  engine: OlEngine,
  opts: ExportFramesOptions = {},
): Promise<Blob[]> {
  const timeline = engine.getTimeline();
  if (!timeline) throw new Error('请先调用 createTimeline 创建时间轴');
  const frames: readonly TimelineFrame[] = timeline.getFrames();
  const targets = frames.length ? frames.map((f) => f.time) : [timeline.getCurrentTime()];
  const previous = timeline.getCurrentTime();
  const wasPlaying = timeline.getStatus().playing;
  if (wasPlaying) timeline.pause();
  const out: Blob[] = [];
  try {
    for (let i = 0; i < targets.length; i++) {
      timeline.seek(targets[i]);
      await new Promise((r) => setTimeout(r, 0));
      const blob = await engine.exportImage({
        format: opts.format ?? 'image/png',
        quality: opts.quality,
        autoDownload: false,
      });
      out.push(blob);
      opts.onProgress?.(i + 1, targets.length);
    }
  } finally {
    timeline.seek(previous);
    if (wasPlaying) timeline.play();
  }
  return out;
}
