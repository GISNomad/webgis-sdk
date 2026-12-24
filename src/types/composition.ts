/** 地图级编排能力契约（多窗格 / 联动 / 差异高亮 / 画中画 / 放大镜 / 自适应） */

import type { Bounds, EventHandler, LngLat } from './common';
import type { GeoJsonFeatureCollection } from './analysis';
import type { StyleInput } from './style';

export interface PaneConfig {
  id: string;
  title?: string;
  /** 要显示的图层 ID 列表；不传则克隆当前主图全部图层 */
  layers?: readonly string[];
  center?: LngLat;
  zoom?: number;
  bounds?: Bounds;
}

export interface MultiPaneConfig {
  container?: HTMLElement;
  panes: readonly PaneConfig[];
  orientation?: 'horizontal' | 'vertical';
  /** 各窗格视图联动 */
  sync?: boolean;
  syncOptions?: SyncMapsOptions;
}

export interface MultiPaneHandle {
  readonly id: string;
  readonly element: HTMLElement;
  readonly panes: ReadonlyArray<{ id: string; map: unknown; element: HTMLElement }>;
  readonly syncEnabled: boolean;
  setLayout(orientation: 'horizontal' | 'vertical'): void;
  /** 运行时开启/关闭主图与各窗格之间的视图联动 */
  setSync(enabled: boolean): void;
  remove(): void;
}

export interface SyncMapsOptions {
  center?: boolean;
  zoom?: boolean;
  rotation?: boolean;
  bidirectional?: boolean;
}

export interface SyncMapsHandle {
  readonly id: string;
  stop(): void;
  remove(): void;
}

export interface DifferenceHighlightOptions {
  id?: string;
  style?: StyleInput;
  zIndex?: number;
}

export interface DifferenceHighlightHandle {
  readonly id: string;
  readonly layerId: string;
  readonly result: GeoJsonFeatureCollection;
  remove(): void;
}

export interface InsetMapOptions {
  id?: string;
  title?: string;
  size?: [number, number];
  layerIds?: readonly string[];
  position?: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';
  /** 画中画视野跟随主图实时平移/缩放，默认 true；关闭后固定显示 bounds 总览 */
  sync?: boolean;
  /** 画中画相对主图的缩放级数差（正数表示显示更大范围）；不传则按初始 bounds 自动计算 */
  zoomDelta?: number;
}

export interface InsetMapHandle {
  readonly id: string;
  readonly element: HTMLElement;
  readonly map: unknown;
  readonly syncEnabled: boolean;
  setBounds(bounds: Bounds): void;
  setSync(enabled: boolean): void;
  remove(): void;
}

export interface MagnifierOptions {
  id?: string;
  size?: number;
  /** 鼠标在地图上移动时自动跟随 */
  followCursor?: boolean;
  /** 主图平移/缩放时实时跟随，默认 true */
  followView?: boolean;
  layerIds?: readonly string[];
}

export interface MagnifierHandle {
  readonly id: string;
  readonly element: HTMLElement;
  readonly map: unknown;
  setPosition(lng: number, lat: number): void;
  setFactor(factor: number): void;
  remove(): void;
  on(event: string, cb: EventHandler): void;
  off(event: string, cb: EventHandler): void;
}

export interface ResponsiveLayoutHandle {
  stop(): void;
  remove(): void;
}
