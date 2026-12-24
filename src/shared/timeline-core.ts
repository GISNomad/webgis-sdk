/** 纯逻辑时钟：与引擎/DOM 解耦，可在 Node 环境单测 */

import type { TimelineFrame, TimelineTime } from '../types/timeline';
import type { GeoJsonFeature } from '../types/common';

export function normalizeTime(value: TimelineTime): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? Number(value) : parsed;
}

export function normalizeFrames(
  input: readonly (TimelineTime | TimelineFrame)[] = [],
): TimelineFrame[] {
  const mapped = input.map((item) => {
    if (typeof item === 'object' && item !== null && !(item instanceof Date) && 'time' in item) {
      return { ...item, time: normalizeTime(item.time) };
    }
    return { time: normalizeTime(item as TimelineTime) };
  });
  const seen = new Set<number>();
  return mapped
    .filter((f) => Number.isFinite(f.time) && !seen.has(f.time) && seen.add(f.time))
    .sort((a, b) => a.time - b.time);
}

export function formatTimelineTime(ms: number): string {
  if (!Number.isFinite(ms)) return '--';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return String(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0 ? date : `${date} ${time}`;
}

export interface ClockEvents {
  timechange?: (time: number) => void;
  tick?: (time: number) => void;
  play?: () => void;
  pause?: () => void;
  stop?: () => void;
}

/** 虚拟时钟：1x 速度下每 1000ms 真实时间推进一个帧间隔（或整个范围的 1/20） */
export class TimelineClock {
  private frames: TimelineFrame[];
  private start: number;
  private end: number;
  private current: number;
  private speed = 1;
  private loop = false;
  private playing = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastReal = 0;
  private tickListeners = new Set<(time: number) => void>();
  private events: ClockEvents;

  constructor(opts: {
    frames?: readonly (TimelineTime | TimelineFrame)[];
    range?: readonly [TimelineTime, TimelineTime];
    initialTime?: TimelineTime;
    speed?: number;
    loop?: boolean;
    events?: ClockEvents;
  } = {}) {
    this.frames = normalizeFrames(opts.frames);
    const rangeStart = opts.range ? normalizeTime(opts.range[0]) : (this.frames[0]?.time ?? 0);
    const rangeEnd = opts.range ? normalizeTime(opts.range[1]) : (this.frames[this.frames.length - 1]?.time ?? rangeStart + 1000);
    this.start = Math.min(rangeStart, rangeEnd);
    this.end = Math.max(rangeStart, rangeEnd);
    this.current = opts.initialTime !== undefined
      ? Math.max(this.start, Math.min(this.end, normalizeTime(opts.initialTime)))
      : this.start;
    this.speed = opts.speed ?? 1;
    this.loop = opts.loop ?? false;
    this.events = opts.events ?? {};
  }

  get range(): [number, number] { return [this.start, this.end]; }
  get time(): number { return this.current; }
  get isPlaying(): boolean { return this.playing; }
  get playSpeed(): number { return this.speed; }
  get isLoop(): boolean { return this.loop; }
  getFrames(): readonly TimelineFrame[] { return this.frames; }

  /** 每帧虚拟时长（ms）：无帧时按范围的 1/20 */
  get frameDuration(): number {
    if (this.frames.length >= 2) {
      const gaps: number[] = [];
      for (let i = 1; i < this.frames.length; i++) gaps.push(this.frames[i].time - this.frames[i - 1].time);
      const positive = gaps.filter((g) => g > 0);
      if (positive.length) return positive.reduce((a, b) => a + b, 0) / positive.length;
    }
    return Math.max(1, (this.end - this.start) / 20);
  }

  get frameIndex(): number {
    if (!this.frames.length) return -1;
    let idx = 0;
    for (let i = 0; i < this.frames.length; i++) {
      if (this.frames[i].time <= this.current + 0.5) idx = i;
      else break;
    }
    return idx;
  }

  addFrames(frames: readonly (TimelineTime | TimelineFrame)[]): void {
    this.frames = normalizeFrames([...this.frames, ...frames]);
    if (!frames.length) return;
    const last = this.frames[this.frames.length - 1].time;
    const first = this.frames[0].time;
    if (this.end < last || this.frames.length === frames.length) this.end = Math.max(this.end, last);
    if (this.start > first) this.start = Math.min(this.start, first);
  }

  onTick(cb: (time: number) => void): () => void {
    this.tickListeners.add(cb);
    return () => this.tickListeners.delete(cb);
  }

  seek(time: TimelineTime): void {
    const next = Math.max(this.start, Math.min(this.end, normalizeTime(time)));
    this.current = next;
    this.events.timechange?.(next);
    this.tickListeners.forEach((cb) => cb(next));
    this.events.tick?.(next);
  }

  setSpeed(n: number): void {
    this.speed = Math.max(0.1, Number(n) || 1);
  }

  setLoop(loop: boolean): void {
    this.loop = Boolean(loop);
  }

  setRange(start: TimelineTime, end: TimelineTime): void {
    const a = normalizeTime(start);
    const b = normalizeTime(end);
    this.start = Math.min(a, b);
    this.end = Math.max(a, b);
    if (this.current < this.start || this.current > this.end) this.seek(this.start);
  }

  play(speed?: number): void {
    if (speed !== undefined) this.setSpeed(speed);
    if (this.playing) return;
    if (this.current >= this.end) this.seek(this.start);
    this.playing = true;
    this.lastReal = Date.now();
    this.timer = setInterval(() => this.advance(), 16);
    this.events.play?.();
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.events.pause?.();
  }

  stop(): void {
    this.pause();
    this.seek(this.start);
    this.events.stop?.();
  }

  /** 供测试/外部驱动推进指定真实毫秒数 */
  advance(realMs?: number): void {
    if (!this.playing) return;
    const now = Date.now();
    const delta = realMs ?? Math.max(0, now - this.lastReal);
    this.lastReal = now;
    if (delta <= 0) return;
    const virtualDelta = (delta / 1000) * this.speed * this.frameDuration;
    let next = this.current + virtualDelta;
    if (next >= this.end) {
      if (this.loop) {
        next = this.start + ((next - this.start) % Math.max(1, this.end - this.start));
      } else {
        this.current = this.end;
        this.pause();
        this.events.timechange?.(this.current);
        this.tickListeners.forEach((cb) => cb(this.current));
        this.events.tick?.(this.current);
        return;
      }
    }
    this.current = next;
    this.events.timechange?.(next);
    this.tickListeners.forEach((cb) => cb(next));
    this.events.tick?.(next);
  }

  dispose(): void {
    this.pause();
    this.tickListeners.clear();
  }
}

/** 按时间插值返回轨迹位置 */
export function interpolateTrack<T extends { time: number; lngLat: [number, number] }>(
  points: readonly T[],
  time: number,
): [number, number] | null {
  if (!points.length) return null;
  if (time <= points[0].time) return [...points[0].lngLat];
  const last = points[points.length - 1];
  if (time >= last.time) return [...last.lngLat];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (time <= b.time) {
      const span = b.time - a.time;
      const t = span <= 0 ? 1 : (time - a.time) / span;
      return [
        a.lngLat[0] + (b.lngLat[0] - a.lngLat[0]) * t,
        a.lngLat[1] + (b.lngLat[1] - a.lngLat[1]) * t,
      ];
    }
  }
  return [...last.lngLat];
}

/** 从 GeoJSON 要素集合提取时间戳与坐标 */
export function extractTrackFromFeatures(
  features: readonly GeoJsonFeature[],
  timeField = 'time',
): Array<{ time: number; lngLat: [number, number]; properties: Record<string, unknown> }> {
  const out: Array<{ time: number; lngLat: [number, number]; properties: Record<string, unknown> }> = [];
  for (const f of features) {
    const props = f.properties ?? {};
    const raw = props[timeField] ?? props.time ?? props.timestamp ?? props.datetime ?? props.date;
    const coords = f.geometry?.coordinates;
    if (raw === undefined || !Array.isArray(coords)) continue;
  const lngLat: [number, number] | null = coords.length >= 2 && typeof coords[0] === 'number'
    ? [coords[0] as number, coords[1] as number]
    : null;
    if (!lngLat) continue;
    out.push({ time: normalizeTime(raw as TimelineTime), lngLat, properties: props });
  }
  return out.sort((a, b) => a.time - b.time);
}
