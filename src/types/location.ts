/** 定位与视图扩展能力契约 */

import type { Bounds, EventHandler, LngLat } from './common';
import type { StyleInput } from './style';
import type { GeoJsonInput } from './analysis';

export interface ViewSnapshot {
  center: LngLat;
  zoom: number;
  rotation: number;
}

export interface ViewHistoryHandle {
  canBack(): boolean;
  canForward(): boolean;
  back(): void;
  forward(): void;
  getHistory(): readonly ViewSnapshot[];
  clear(): void;
  on(event: string, cb: EventHandler): void;
  off(event: string, cb: EventHandler): void;
}

export interface LockViewOptions {
  /** false 表示解锁 */
  enabled?: boolean;
  allowPan?: boolean;
  allowZoom?: boolean;
  allowRotate?: boolean;
  onComplete?: () => void;
}

export interface AnimateAlongOptions {
  /** 总时长（ms），默认 4000 */
  duration?: number;
  zoom?: number;
  /** 沿路径切线方向自动旋转视图 */
  followBearing?: boolean;
  onEnd?: () => void;
  onProgress?: (done: number, total: number) => void;
}

export interface AnimateAlongHandle {
  stop(): void;
  pause(): void;
  resume(): void;
}

export interface LocateStyleSpec {
  circleColor?: string;
  circleRadius?: number;
  circleStrokeColor?: string;
  circleStrokeWidth?: number;
  pulse?: boolean;
  pulseColor?: string;
}

export interface ShowLocationOptions {
  style?: LocateStyleSpec;
  zoom?: number;
  pulse?: boolean;
}

export interface ShowLocationHandle {
  readonly layerId: string;
  setPosition(lng: number, lat: number): void;
  remove(): void;
}

export interface TrackLocationOptions {
  /** 自定义单次定位源，便于离线测试与私有定位服务 */
  provider?: (opts?: PositionOptions) => Promise<LngLat>;
  /** 自定义持续定位源，返回取消订阅函数 */
  watchProvider?: (onUpdate: (pos: LngLat) => void, onError: (err: Error) => void) => () => void;
  enableHighAccuracy?: boolean;
  maximumAge?: number;
  timeout?: number;
  /** 定位后自动居中 */
  follow?: boolean;
  zoom?: number;
  onUpdate?: (pos: LngLat) => void;
  onError?: (err: Error) => void;
}

export interface FollowLocationOptions {
  zoom?: number;
  onComplete?: () => void;
}

export interface GeocodeOptions {
  provider?: (address: string, opts: GeocodeOptions) => Promise<LngLat[]>;
  /** 默认 Nominatim 端点，可替换为合规自建服务 */
  endpoint?: string;
  limit?: number;
  lang?: string;
  onSuccess?: (result: LngLat[]) => void;
  onError?: (err: Error) => void;
}

export interface ReverseGeocodeOptions {
  provider?: (lng: number, lat: number, opts: ReverseGeocodeOptions) => Promise<string>;
  endpoint?: string;
  lang?: string;
  onSuccess?: (address: string) => void;
  onError?: (err: Error) => void;
}

export interface AnimateAlongInput {
  path: GeoJsonInput | readonly LngLat[];
  opts?: AnimateAlongOptions;
}

export interface ShowLocationInput {
  lng: number;
  lat: number;
  opts?: ShowLocationOptions;
}

export interface TrackLocationInput {
  opts?: TrackLocationOptions;
}

export interface CurrentPositionOptions {
  provider?: (opts?: PositionOptions) => Promise<LngLat>;
  enableHighAccuracy?: boolean;
  timeout?: number;
  maximumAge?: number;
}

export interface StyleSpecInput {
  style: LocateStyleSpec;
}

export type { Bounds, LngLat, StyleInput };
