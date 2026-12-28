/** 时间轴与时空能力契约 */

import type { Bounds, CallbackOpts, EventHandler, LngLat } from './common';
import type { StyleInput } from './style';

export type TimelineTime = number | string | Date;

export interface TimelineFrame {
  time: number;
  label?: string;
  data?: Record<string, unknown>;
}

export interface TimelineOptions {
  /** 时间轴 DOM 挂载点；不传则挂到地图 viewport 右下角 */
  container?: HTMLElement;
  frames?: readonly (TimelineTime | TimelineFrame)[];
  range?: readonly [TimelineTime, TimelineTime];
  initialTime?: TimelineTime;
  speed?: number;
  loop?: boolean;
  autoPlay?: boolean;
  /** accumulate：显示 time <= 当前时刻的要素；frame：仅显示当前帧窗口 */
  mode?: 'accumulate' | 'frame';
  /** 默认读取要素的时间字段名（time / timestamp / datetime / date） */
  timeField?: string;
  onReady?: (tl: TimelineController) => void;
  onTimeChange?: (time: number) => void;
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onTick?: (time: number) => void;
}

/** 图层按时间显隐的渲染期绑定（由 注入引擎） */
export interface LayerTimeBinding {
  timeField: string;
  mode: 'accumulate' | 'frame';
  frameDuration: number;
  getCurrentTime: () => number;
}

export interface TimelineStatus {
  playing: boolean;
  speed: number;
  loop: boolean;
  range: [number, number];
  time: number;
  frameIndex: number;
}

export interface SyncableTimeline {
  seek(time: TimelineTime): void;
  getCurrentTime(): number;
  on(event: string, cb: EventHandler): void;
  off(event: string, cb: EventHandler): void;
}

export interface TimelineController {
  readonly id: string;
  readonly element: HTMLElement;
 /** 添加时间帧 */
  addFrames(frames: readonly (TimelineTime | TimelineFrame)[], opts?: CallbackOpts<TimelineController>): void;
 /** 播放 */
  play(speed?: number): void;
 /** 暂停 */
  pause(): void;
 /** 停止并回到起点 */
  stop(): void;
 /** 跳转时刻 */
  seek(time: TimelineTime): void;
 /** 播放速度（1 = 每秒 1 帧） */
  setSpeed(n: number): void;
 /** 循环播放 */
  setLoop(loop: boolean): void;
 /** 时间范围 */
  setRange(start: TimelineTime, end: TimelineTime): void;
 /** 每帧回调，返回取消订阅函数 */
  onTick(cb: (time: number) => void): () => void;
 /** 当前时刻（毫秒时间戳） */
  getCurrentTime(): number;
  getFrames(): readonly TimelineFrame[];
  getStatus(): TimelineStatus;
 /** 绑定矢量图层按时间显示 */
  bindTimelineToLayers(layerIds: readonly string[], opts?: { timeField?: string; mode?: 'accumulate' | 'frame' }): () => void;
 /** 与另一个时间轴联动 */
  sync(other: SyncableTimeline, opts?: { bidirectional?: boolean }): () => void;
  update(opts: Partial<TimelineOptions>): void;
  on(event: string, cb: EventHandler): void;
  off(event: string, cb: EventHandler): void;
  remove(): void;
}

export interface TimeSeriesServiceConfig {
  id?: string;
  name?: string;
  type?: 'wms' | 'wmts' | 'xyz';
  url: string;
  layer?: string;
  params?: Record<string, unknown>;
  times: readonly TimelineTime[];
  timeParam?: string;
  bounds?: Bounds;
  onTimeChange?: (time: number, layerId: string) => void;
}

export interface TimeSeriesServiceHandle {
  readonly id: string;
  readonly layerIds: readonly string[];
  readonly timeline: TimelineController;
  seek(time: TimelineTime): void;
  remove(): void;
}

export type TrackPointInput = {
  time: TimelineTime;
  lngLat: LngLat;
  properties?: Record<string, unknown>;
};

export interface TrackPoint {
  time: number;
  lngLat: LngLat;
  properties?: Record<string, unknown>;
}

export interface MovingFeatureOptions {
  id?: string;
  style?: StyleInput;
  timeline?: TimelineController;
  autoPlay?: boolean;
  speed?: number;
  onTick?: (lngLat: LngLat, time: number) => void;
  onEnd?: () => void;
}

export interface TrajectoryPlaybackOptions extends MovingFeatureOptions {
  lineStyle?: StyleInput;
  showTrackLine?: boolean;
  bounds?: Bounds;
}

export interface MovingFeatureHandle {
  readonly id: string;
  readonly layerId: string;
  readonly timeline: TimelineController;
  play(): void;
  pause(): void;
  stop(): void;
  seek(time: TimelineTime): void;
  getPosition(): LngLat;
  remove(): void;
}

export interface ExportFramesOptions {
  format?: 'image/png' | 'image/jpeg';
  quality?: number;
  /** 导出帧数；不传则按时间轴帧列表或时间跨度自动决定 */
  count?: number;
  onProgress?: (done: number, total: number) => void;
}
