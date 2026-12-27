/** Cesium 动态效果：飞线、脉冲点、雷达扫描、流动线、水波纹 */

import * as Cesium from 'cesium';
import type { EffectHandle, EventHandler, LngLat } from '../../types';
import type { FlowLineOptions, FlyLineOptions, PulsePointOptions, RadarScanOptions, WaterWaveOptions } from '../../types/effects';
import { parseWkt, normalizeGeometryInput } from '../../shared/wkt-parser';
import { parseColor, toCartesian3, toCartographic, toDegrees, toRadians } from './cesium-utils';

type PositionCallback = Cesium.CallbackPositionProperty;

interface EffectRecord {
  id: string;
  entities: Cesium.Entity[];
  paused: boolean;
  originMs: number;
  effectType: string;
  listeners: Map<string, Set<EventHandler>>;
  destroyed: boolean;
}

export class CesiumEffectsController {
  private effects = new Map<string, EffectRecord>();
  private seq = 0;

  constructor(private readonly viewer: Cesium.Viewer) {}

  private makeEffect(prefix: string, entities: Cesium.Entity[], effectType: string): EffectHandle {
    const id = `${prefix}-${++this.seq}`;
    const listeners = new Map<string, Set<EventHandler>>();
    const rec: EffectRecord = { id, entities, paused: false, originMs: performance.now(), effectType, listeners, destroyed: false };
    this.effects.set(id, rec);
    const handle: EffectHandle = {
      id,
      effectType,
      get paused() { return rec.paused; },
      get destroyed() { return rec.destroyed; },
      remove: () => { this.remove(id); },
      stop: () => { this.remove(id); },
      pause: () => { rec.paused = true; for (const cb of listeners.get('pause') ?? []) cb({}); },
      resume: () => { rec.paused = false; for (const cb of listeners.get('resume') ?? []) cb({}); },
      update: () => {},
      on: (event, cb) => {
        let set = listeners.get(event);
        if (!set) { set = new Set(); listeners.set(event, set); }
        set.add(cb);
      },
      off: (event, cb) => { listeners.get(event)?.delete(cb); },
    };
    return handle;
  }

  private elapsed(rec: EffectRecord): number {
    if (rec.paused) return 0;
    return (performance.now() - rec.originMs) / 1000;
  }

  remove(id: string): boolean {
    const rec = this.effects.get(id);
    if (!rec || rec.destroyed) return false;
    rec.destroyed = true;
    for (const e of rec.entities) this.viewer.entities.remove(e);
    this.effects.delete(id);
    return true;
  }

  pauseEffect(id: string): boolean {
    const rec = this.effects.get(id);
    if (!rec || rec.destroyed) return false;
    rec.paused = true;
    return true;
  }

  resumeEffect(id: string): boolean {
    const rec = this.effects.get(id);
    if (!rec || rec.destroyed) return false;
    rec.paused = false;
    return true;
  }

  /** 抛物线飞线（arcHeight 像素按 60 米/像素折算为世界高度） */
  addFlyLine(from: LngLat, to: LngLat, opts: FlyLineOptions = {}): EffectHandle {
    const height = Number(opts.arcHeight ?? 80) * 60;
    const durationSec = Math.max(0.3, Number(opts.duration ?? 3000) / 1000);
    const color = parseColor(opts.color, Cesium.Color.fromCssColorString('#22d3ee'));
    color.alpha = opts.opacity ?? 0.85;
    const width = Number(opts.width ?? 3);
    const arcPositions = (): Cesium.Cartesian3[] => {
      const out: Cesium.Cartesian3[] = [];
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const lng = from[0] + (to[0] - from[0]) * t;
        const lat = from[1] + (to[1] - from[1]) * t;
        out.push(toCartesian3([lng, lat], Math.sin(Math.PI * t) * height));
      }
      return out;
    };
    const line = this.viewer.entities.add({
      polyline: {
        positions: new Cesium.CallbackProperty(() => arcPositions(), false),
        width,
        material: new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.25, color }),
      },
    });
    const head = this.viewer.entities.add({
      point: { pixelSize: 10, color: Cesium.Color.WHITE, outlineColor: color, outlineWidth: 2 },
    });
    const rec: EffectRecord = {
      id: '', entities: [line, head], paused: false, originMs: performance.now(),
      effectType: 'flyline', listeners: new Map(), destroyed: false,
    };
    head.position = new Cesium.CallbackProperty(() => {
      const t = (this.elapsed(rec) % durationSec) / durationSec;
      const lng = from[0] + (to[0] - from[0]) * t;
      const lat = from[1] + (to[1] - from[1]) * t;
      return toCartesian3([lng, lat], Math.sin(Math.PI * t) * height);
    }, false) as unknown as PositionCallback;
    const handle = this.makeEffect('flyline', [line, head], 'flyline');
    rec.id = handle.id;
    return handle;
  }

  /** 脉冲波纹点 */
  addPulsePoint(lng: number, lat: number, opts: PulsePointOptions = {}): EffectHandle {
    const color = parseColor(opts.color, Cesium.Color.fromCssColorString('#22d3ee'));
    const radius = Math.max(20, Number(opts.maxRadius ?? 80) * 20);
    const durationSec = Math.max(0.3, Number(opts.duration ?? 2200) / 1000);
    const rings = Math.max(1, Math.min(5, Number(opts.rings ?? 3)));
    const entities: Cesium.Entity[] = [];
    const rec: EffectRecord = {
      id: '', entities, paused: false, originMs: performance.now(),
      effectType: 'pulse', listeners: new Map(), destroyed: false,
    };
    entities.push(this.viewer.entities.add({
      position: toCartesian3([lng, lat], 0),
      point: {
        pixelSize: Number(opts.centerRadius ?? 10),
        color: Cesium.Color.WHITE,
        outlineColor: color,
        outlineWidth: 3,
      },
    }));
    for (let i = 0; i < rings; i++) {
      const phase = i / rings;
      // 长短半轴共用同一个 CallbackProperty，避免两帧求值不一致触发 Cesium DeveloperError
      const axis = new Cesium.CallbackProperty(() => {
        // 量化到 100ms 时间片，避免同一帧内长短半轴分别求值时跨周期导致 semiMinorAxis > semiMajorAxis
        const quantized = Math.floor(this.elapsed(rec) * 10) / 10;
        const t = ((quantized / durationSec) + phase) % 1;
        return Math.max(1, t * radius);
      }, false);
      entities.push(this.viewer.entities.add({
        position: toCartesian3([lng, lat], 0),
        ellipse: {
          semiMajorAxis: axis,
          semiMinorAxis: axis,
          material: new Cesium.ColorMaterialProperty(
            new Cesium.CallbackProperty(() => {
              const t = ((this.elapsed(rec) / durationSec) + phase) % 1;
              return color.withAlpha(Math.max(0.02, (opts.opacity ?? 0.7) * (1 - t)));
            }, false),
          ),
          outline: true,
          outlineColor: color.withAlpha(0.6),
          height: 0,
        },
      }));
    }
    const handle = this.makeEffect('pulse', entities, 'pulse');
    rec.id = handle.id;
    return handle;
  }

  /** 雷达扫描（旋转扇形 + 同心圆） */
  addRadarScan(lng: number, lat: number, opts: RadarScanOptions = {}): EffectHandle {
    const radius = Math.max(50, Number(opts.radius ?? 80) * 20);
    const durationSec = Math.max(0.5, Number(opts.duration ?? 4000) / 1000);
    const color = parseColor(opts.color, Cesium.Color.fromCssColorString('#22c55e'));
    const rings = Math.max(1, Math.min(6, Number(opts.rings ?? 3)));
    const center = toCartesian3([lng, lat], 0);
    const rec: EffectRecord = {
      id: '', entities: [], paused: false, originMs: performance.now(),
      effectType: 'radar', listeners: new Map(), destroyed: false,
    };
    const sector = this.viewer.entities.add({
      polygon: {
        hierarchy: new Cesium.CallbackProperty(() => {
          const angle = (this.elapsed(rec) / durationSec) * Math.PI * 2 + toRadians(Number(opts.startAngle ?? 0));
          const c = toCartographic([lng, lat]);
          const pts: Cesium.Cartesian3[] = [center];
          for (let i = 0; i <= 16; i++) {
            const a = angle + (i / 16) * (Math.PI / 4);
            const dLat = (Math.cos(a) * radius) / 111320;
            const dLng = (Math.sin(a) * radius) / (111320 * Math.max(0.05, Math.cos(c.latitude)));
            pts.push(toCartesian3([lng + toDegrees(dLng), lat + toDegrees(dLat)], 0));
          }
          return new Cesium.PolygonHierarchy(pts);
        }, false),
        material: color.withAlpha(Number(opts.opacity ?? 0.28)),
        outline: true,
        outlineColor: color.withAlpha(0.8),
      },
    });
    const circles = Array.from({ length: rings }, (_, i) => i + 1).map((i) => this.viewer.entities.add({
      position: center,
      ellipse: {
        semiMajorAxis: (radius * i) / rings,
        semiMinorAxis: (radius * i) / rings,
        material: color.withAlpha(0.02),
        outline: true,
        outlineColor: color.withAlpha(0.45),
        height: 0,
      },
    }));
    const entities = [sector, ...circles];
    const handle = this.makeEffect('radar', entities, 'radar');
    rec.id = handle.id;
    return handle;
  }

  /** 流动虚线 + 沿线流光点 */
  addFlowLine(wkt: string, opts: FlowLineOptions = {}): EffectHandle {
    const geom = normalizeGeometryInput(wkt);
    const coords = (geom as unknown as { coordinates?: number[][] }).coordinates ?? [];
    if (coords.length < 2) throw new Error('流动线需要至少两个坐标点');
    const color = parseColor(opts.color, Cesium.Color.fromCssColorString('#38bdf8'));
    const linePositions = Cesium.Cartesian3.fromDegreesArrayHeights(
      coords.flatMap((c) => [c[0], c[1], c[2] ?? 10]),
    );
    const speed = Math.max(0.05, Number(opts.speed ?? 80) / 100);
    const rec: EffectRecord = {
      id: '', entities: [], paused: false, originMs: performance.now(),
      effectType: 'flowline', listeners: new Map(), destroyed: false,
    };
    const line = this.viewer.entities.add({
      polyline: {
        positions: linePositions,
        width: Number(opts.width ?? 4),
        material: new Cesium.PolylineDashMaterialProperty({
          color: color.withAlpha(opts.opacity ?? 0.85),
          dashLength: Number(opts.trailLength ?? 60),
        }),
      },
    });
    const heads = Array.from({ length: Math.max(1, Math.min(6, Number(opts.count ?? 3))) }, () =>
      this.viewer.entities.add({
        point: { pixelSize: Number(opts.glow ?? 8), color: Cesium.Color.WHITE, outlineColor: color, outlineWidth: 2 },
      }),
    );
    heads.forEach((head, idx) => {
      head.position = new Cesium.CallbackProperty(() => {
        const t = ((this.elapsed(rec) * speed / Math.max(1, coords.length)) + idx / heads.length) % 1;
        const f = t * (coords.length - 1);
        const i = Math.min(coords.length - 2, Math.floor(f));
        const k = f - i;
        const a = coords[i];
        const b = coords[i + 1];
        return toCartesian3([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], 10);
      }, false) as unknown as PositionCallback;
    });
    const entities = [line, ...heads];
    const handle = this.makeEffect('flowline', entities, 'flowline');
    rec.id = handle.id;
    return handle;
  }

  /** 水波纹（面几何呼吸透明度） */
  addWaterWave(wkt: string, opts: WaterWaveOptions = {}): EffectHandle {
    const geom = typeof wkt === 'string' ? parseWkt(wkt) : normalizeGeometryInput(wkt);
    const ring = (geom as unknown as { coordinates?: number[][][] }).coordinates?.[0] ?? [];
    if (ring.length < 3) throw new Error('水波纹需要面几何');
    const color = parseColor(opts.fillColor ?? opts.color, Cesium.Color.fromCssColorString('#0ea5e9'));
    const speed = toRadians(Number(opts.speed ?? 40) * 3);
    const rec: EffectRecord = {
      id: '', entities: [], paused: false, originMs: performance.now(),
      effectType: 'waterwave', listeners: new Map(), destroyed: false,
    };
    const poly = this.viewer.entities.add({
      polygon: {
        hierarchy: new Cesium.PolygonHierarchy(
          Cesium.Cartesian3.fromDegreesArray(ring.flatMap((c) => [c[0], c[1]])),
        ),
        material: new Cesium.ColorMaterialProperty(
          new Cesium.CallbackProperty(() => {
            const a = (opts.opacity ?? 0.35) + 0.2 * Math.sin(this.elapsed(rec) * speed);
            return color.withAlpha(Math.max(0.05, Math.min(0.9, a)));
          }, false),
        ),
        outline: true,
        outlineColor: color,
        height: 5,
      },
    });
    const handle = this.makeEffect('waterwave', [poly], 'waterwave');
    rec.id = handle.id;
    return handle;
  }

  destroy(): void {
    for (const id of Array.from(this.effects.keys())) this.remove(id);
  }
}
