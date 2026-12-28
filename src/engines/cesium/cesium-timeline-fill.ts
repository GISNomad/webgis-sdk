/** Cesium 时间轴补齐：视口时间轴、图层时间绑定、时序服务、运动要素、轨迹回放、逐帧导出 */

import * as Cesium from 'cesium';
import type {
  ExportFramesOptions, GeoJsonFeature, LayerTimeBinding, LngLat,
  MovingFeatureHandle, MovingFeatureOptions, TimelineController, TimelineTime,
  TimeSeriesServiceConfig, TimeSeriesServiceHandle, TrajectoryPlaybackOptions,
  ViewportTimelineHandle, ViewportTimelineOptions,
} from '../../types';
import { createCesiumTimeline } from './cesium-timeline';
import { extractTrackFromFeatures, interpolateTrack, normalizeTime } from '../../shared/timeline-core';
import { toCartesian3 } from './cesium-utils';
import { createViewportTimeline as createSharedViewportTimeline } from '../../shared/viewport-timeline-widget';
import type { CesiumEngine } from './cesium-engine';

let seq = 0;

type TrackPoint = { time: number; lngLat: [number, number]; properties?: Record<string, unknown> };

function toTrackPoints(track: unknown): TrackPoint[] {
  if (Array.isArray(track)) {
    if (track.length && typeof track[0] === 'object' && track[0] && 'time' in track[0]) {
      return track.map((p) => {
        const o = p as { time: unknown; lngLat?: [number, number]; coordinates?: [number, number] };
        return { time: normalizeTime(o.time as TimelineTime), lngLat: o.lngLat ?? o.coordinates ?? [0, 0] };
      }).sort((a, b) => a.time - b.time);
    }
    return extractTrackFromFeatures(track as GeoJsonFeature[]);
  }
  if (track && typeof track === 'object') {
    return extractTrackFromFeatures([track as GeoJsonFeature]);
  }
  return [];
}

export function createCesiumTimelineFill(engine: CesiumEngine) {
  const viewer = engine.viewer;
  const layers = (engine as unknown as {
    layers: {
      get(id: string): { filter?: import('../../types').LayerFilterExpr; dataSource?: Cesium.DataSource } | undefined;
    };
  }).layers;
  const bindings = new Map<string, LayerTimeBinding>();
  const bus = (engine as unknown as { bus: { emit(e: string, p?: unknown): void } }).bus;

  const applyBinding = (id: string, time: number): void => {
    const binding = bindings.get(id);
    const rec = layers.get(id);
    if (!binding || !rec?.dataSource) return;
    for (const entity of rec.dataSource.entities.values) {
      const props = (entity.properties?.getValue(Cesium.JulianDate.now()) ?? {}) as Record<string, unknown>;
      const t = normalizeTime(props[binding.timeField] as TimelineTime);
      entity.show = binding.mode === 'accumulate' ? t <= time : Math.abs(t - time) <= binding.frameDuration;
    }
  };

  return {
    createViewportTimeline(opts: ViewportTimelineOptions): ViewportTimelineHandle {
      const container = opts.container ?? (viewer.container.parentElement as HTMLElement | undefined);
      const page = {
        id: 'cesium-page',
        map: engine,
        shell: { element: container ?? viewer.container, get toolbar() { return []; } },
        on: (e: string, cb: (p?: unknown) => void) => engine.on(e, cb),
        off: (e: string, cb: (p?: unknown) => void) => engine.off(e, cb),
        updateConfig: () => {},
        getTool: () => undefined,
        destroy: () => {},
      } as unknown as import('../../types').MapPage;
      return createSharedViewportTimeline(page, opts);
    },

    setLayerTimeBinding(id: string, binding: LayerTimeBinding | null): void {
      if (binding) bindings.set(id, binding);
      else bindings.delete(id);
      bus.emit('layer:change', { id, action: 'timeBinding' });
    },

    addTimeSeriesService(config: TimeSeriesServiceConfig): TimeSeriesServiceHandle {
      const id = config.id ?? `ts-${++seq}`;
      const times = config.times.map(normalizeTime).sort((a, b) => a - b);
      const layerIds: string[] = [];
      for (const t of times) {
        const lid = `${id}-${t}`;
        const url = config.url.includes('{time}') ? config.url.replace('{time}', String(t))
          : `${config.url}${config.url.includes('?') ? '&' : '?'}${config.timeParam ?? 'time'}=${encodeURIComponent(String(t))}`;
        engine.addLayer({
          id: lid, name: `${config.name ?? id} @ ${t}`,
          type: config.type ?? 'wms', url, visible: false, autoFit: false,
          params: { ...(config.params ?? {}), ...(config.layer ? { layers: config.layer } : {}), ...(config.type === 'wmts' ? { layer: config.layer } : {}) },
        });
        layerIds.push(lid);
      }
      const timeline = createCesiumTimeline(viewer, { frames: times.map((time) => ({ time })) });
      const show = (t: number) => {
        const idx = times.reduce((best, cur, i) => Math.abs(cur - t) < Math.abs(times[best] - t) ? i : best, 0);
        layerIds.forEach((lid, i) => engine.setLayerVisible(lid, i === idx));
        config.onTimeChange?.(times[idx], layerIds[idx]);
      };
      show(times[0] ?? 0);
      timeline.onTick((t) => show(t));
      return {
        id, layerIds, timeline,
        setTime: (t: TimelineTime) => { timeline.seek(normalizeTime(t)); show(normalizeTime(t)); },
        remove: () => { layerIds.forEach((lid) => engine.removeLayer(lid)); timeline.pause(); },
      } as unknown as TimeSeriesServiceHandle;
    },

    addMovingFeature(track: unknown, opts: MovingFeatureOptions = {}): MovingFeatureHandle {
      const id = opts.id ?? `moving-${++seq}`;
      const points = toTrackPoints(track);
      const times = points.map((p) => p.time);
      const timeline = opts.timeline ?? createCesiumTimeline(viewer, { frames: times.map((time) => ({ time })) });
      const entity = viewer.entities.add({
        id,
        position: toCartesian3(points[0]?.lngLat ?? [0, 0], 0),
        point: { pixelSize: 12, color: Cesium.Color.fromCssColorString('#f97316') },
      });
      let current: LngLat = points[0]?.lngLat ?? [0, 0];
      const update = (t: number) => {
        const pos = interpolateTrack(points, t);
        if (!pos) return;
        current = pos;
        entity.position = new Cesium.ConstantPositionProperty(toCartesian3(pos, 0));
        opts.onTick?.(pos, t);
      };
      timeline.onTick(update);
      if (opts.autoPlay !== false) timeline.play();
      return {
        id, layerId: id, timeline,
        play: () => timeline.play(),
        pause: () => timeline.pause(),
        stop: () => timeline.stop(),
        seek: (t: TimelineTime) => { timeline.seek(normalizeTime(t)); update(normalizeTime(t)); },
        getPosition: () => [...current] as LngLat,
        remove: () => { viewer.entities.remove(entity); timeline.pause(); },
      };
    },

    addTrajectoryPlayback(track: unknown, opts: TrajectoryPlaybackOptions = {}): MovingFeatureHandle {
      const id = opts.id ?? `traj-${++seq}`;
      const points = toTrackPoints(track);
      if (opts.showTrackLine !== false && points.length >= 2) {
        engine.addGeoJSON({
          type: 'Feature', properties: { name: `${id}-line` },
          geometry: { type: 'LineString', coordinates: points.map((p) => p.lngLat) },
        }, { id: `${id}-line`, name: '轨迹线' });
      }
      const handle = engine.addMovingFeature(points, opts);
      return { ...handle, id, layerId: `${id}-line` };
    },

    async exportTimelineFrames(opts: ExportFramesOptions = {}): Promise<Blob[]> {
      const timeline: TimelineController | null = engine.getTimeline();
      const frames = timeline?.getStatus?.().range ?? [0, 0];
      const autoCount = Math.round((frames[1] - frames[0]) / 1000) || 1;
      const count = Math.min(60, Math.max(1, Math.round(opts.count ?? autoCount)));
      const blobs: Blob[] = [];
      for (let i = 0; i < count; i++) {
        timeline?.seek(frames[0] + ((frames[1] - frames[0]) * i) / Math.max(1, count - 1));
        const blob = await engine.exportImage({ format: opts.format ?? 'image/png', quality: opts.quality, autoDownload: false });
        blobs.push(blob);
        opts.onProgress?.(i + 1, count);
        void engine;
      }
      return blobs;
    },

    getTimelineStatus(): { bindings: number } { return { bindings: bindings.size }; },
    applyBindings(time: number): void {
      bindings.forEach((_, id) => applyBinding(id, time));
    },
  };
}
