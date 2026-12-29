/**
 * 叠加层宿主视图契约（Three.js / deck.gl 扩展共享）
 *
 * OpenLayers 宿主直接提供 getView()；Cesium 宿主额外提供 getOverlayView()
 * 返回三维相机位姿，让叠加层按真实地球相机同步，而非退化为平面近似。
 */

import type { LngLat } from '../types';
import type { CesiumCameraPose } from '../engines/cesium/cesium-overlay-core';

export interface OverlayViewState {
  center: LngLat;
  zoom: number;
  /** 旋转角（弧度） */
  rotation: number;
  /** deck.gl MapView 视图状态（有三维相机时由位姿推导） */
  deck?: { longitude: number; latitude: number; zoom: number; pitch: number; bearing: number };
  /** Three.js 相机同步用的世界位姿（Cesium 宿主提供） */
  camera?: CesiumCameraPose;
}

export interface OverlayHostMap {
  getViewport(): HTMLElement | undefined;
  getSize(): number[] | undefined;
  on(type: string, listener: (evt?: unknown) => void): unknown;
  un?(type: string, listener: (evt?: unknown) => void): unknown;
  off?(type: string, listener: (evt?: unknown) => void): unknown;
  getView?(): {
    getCenter?(): number[] | undefined;
    getResolution?(): number | undefined;
    getRotation?(): number;
  };
  getOverlayView?(): OverlayViewState;
}

export interface OverlayHost {
  map: OverlayHostMap;
  emit(event: string, payload?: unknown): void;
}

/** 统一移除监听：OL 用 un，Cesium 适配层用 off/un 均可 */
export function removeOverlayListener(map: OverlayHostMap, type: string, listener: (evt?: unknown) => void): void {
  if (typeof map.un === 'function') map.un(type, listener);
  else if (typeof map.off === 'function') map.off(type, listener);
}
