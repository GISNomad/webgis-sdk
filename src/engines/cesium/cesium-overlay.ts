/**
 * Cesium 宿主 → Three.js / deck.gl 扩展的透明叠加与相机同步桥接
 *
 * 叠加层使用独立透明 WebGL 画布，覆盖在 Cesium canvas 之上；
 * 每帧按相机位姿签名判断是否变化，变化时向扩展派发 postrender，
 * 扩展据此同步 Three.js ENU 相机与 deck.gl MapView 视图状态。
 */

import * as Cesium from 'cesium';
import type { LngLat } from '../../types';
import type { OverlayHost, OverlayHostMap, OverlayViewState } from '../../shared/overlay-host';
import {
  cameraPoseSignature, computeDeckViewState,
  heightToDeckZoom, type CesiumCameraPose,
} from './cesium-overlay-core';

export interface CesiumOverlayBridgeDeps {
  viewer: Cesium.Viewer;
  mapHost: HTMLElement;
  emit(event: string, payload?: unknown): void;
  pickLngLat(pixel: Cesium.Cartesian2): LngLat | undefined;
  zoomOffset?: number;
}

export interface CesiumOverlayBridge {
  host: OverlayHost;
  dispose(): void;
}

function vec3(v: Cesium.Cartesian3): { x: number; y: number; z: number } {
  return { x: v.x, y: v.y, z: v.z };
}

/** 从 Cesium 相机抽取 Three.js / deck.gl 同步所需的位姿 */
export function readCesiumCameraPose(
  camera: Cesium.Camera,
  center: LngLat,
  aspect: number,
): CesiumCameraPose {
  const frustum = camera.frustum as Cesium.PerspectiveFrustum | undefined;
  const carto = camera.positionCartographic;
  return {
    position: vec3(camera.positionWC),
    direction: vec3(camera.directionWC),
    up: vec3(camera.upWC),
    fovy: frustum?.fovy ?? Cesium.Math.toRadians(60),
    aspect: Math.max(0.01, aspect),
    height: carto?.height ?? 5_000_000,
    center,
    heading: camera.heading,
    pitch: camera.pitch,
    near: frustum?.near,
    far: frustum?.far,
  };
}

export function createCesiumOverlayBridge(deps: CesiumOverlayBridgeDeps): CesiumOverlayBridge {
  const { viewer, mapHost, pickLngLat, zoomOffset = 0 } = deps;
  const listeners = new Map<string, Set<(evt?: unknown) => void>>();
  let lastSignature = '';
  let disposed = false;

  const canvasSize = (): [number, number] => {
    const canvas = viewer.scene.canvas;
    return [
      canvas?.clientWidth || mapHost.clientWidth || 800,
      canvas?.clientHeight || mapHost.clientHeight || 600,
    ];
  };

  const readPose = (): CesiumCameraPose => {
    const [w, h] = canvasSize();
    const center = pickLngLat(new Cesium.Cartesian2(w / 2, h / 2))
      ?? ([
        Cesium.Math.toDegrees(viewer.camera.positionCartographic.longitude),
        Cesium.Math.toDegrees(viewer.camera.positionCartographic.latitude),
      ] as LngLat);
    return readCesiumCameraPose(viewer.camera, center, w / Math.max(1, h));
  };

  const getOverlayView = (): OverlayViewState => {
    const pose = readPose();
    const deck = computeDeckViewState(pose, zoomOffset);
    return {
      center: pose.center,
      zoom: heightToDeckZoom(pose.height, zoomOffset),
      rotation: pose.heading,
      deck,
      camera: pose,
    };
  };

  const map: OverlayHostMap = {
    getViewport: () => mapHost,
    getSize: canvasSize,
    on(type, listener) {
      let set = listeners.get(type);
      if (!set) { set = new Set(); listeners.set(type, set); }
      set.add(listener);
    },
    un(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    off(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    // 兼容以 OL View 为输入的辅助逻辑（叠加扩展优先使用 getOverlayView）
    getView: () => {
      const view = getOverlayView();
      const mercator = (lngLat: LngLat): [number, number] => [
        (lngLat[0] * 20037508.34) / 180,
        Math.log(Math.tan(((90 + lngLat[1]) * Math.PI) / 360)) / (Math.PI / 180) * 20037508.34 / 180,
      ];
      return {
        getCenter: () => mercator(view.center),
        getResolution: () => view.camera?.height ? view.camera.height / Math.max(1, canvasSize()[1]) : 1,
        getRotation: () => -view.rotation,
      };
    },
    getOverlayView,
  };

  const dispatch = (type: string): void => {
    const set = listeners.get(type);
    if (!set) return;
    for (const listener of [...set]) listener();
  };

  const onPostRender = (): void => {
    if (disposed || listeners.size === 0) return;
    const [w, h] = canvasSize();
    const sig = `${cameraPoseSignature(readPose(), w / Math.max(1, h))}|${w}x${h}`;
    if (sig === lastSignature) return;
    lastSignature = sig;
    dispatch('postrender');
  };
  viewer.scene.postRender.addEventListener(onPostRender);

  let ro: ResizeObserver | undefined;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      lastSignature = '';
      onPostRender();
    });
    ro.observe(mapHost);
  }

  return {
    host: { map, emit: deps.emit },
    dispose() {
      if (disposed) return;
      disposed = true;
      viewer.scene.postRender.removeEventListener(onPostRender);
      ro?.disconnect();
      listeners.clear();
    },
  };
}
