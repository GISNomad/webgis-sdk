/**
 * 地图级选项与控件：抬高中心点、协同手势、署名位置。
 *
 * 对齐 MapLibre 官方案例：
 * - set-center-point-above-ground（centerClampedToGround: false + elevation + maxPitch > 90）
 * - cooperative-gestures（cooperativeGestures: true + cooperativegestureprevented 事件）
 * - change-the-default-position-for-attribution（attributionControl: false + AttributionControl 自定义位置）
 */

import * as maplibregl from 'maplibre-gl';

type MLMap = maplibregl.Map;

export interface MapLibreMapOptionsExtras {
  /** 是否将相机中心钳制在地面；设为 false 配合 elevation 可让中心高于地面（俯仰 > 90° 时需 false） */
  centerClampedToGround?: boolean;
  /** 相机中心相对海平面的高程（米），需 centerClampedToGround: false */
  elevation?: number;
  /** 协作手势：滚动/双指缩放需先按住 Ctrl（Meta），避免劫持页面滚动 */
  cooperativeGestures?: boolean;
  /** 署名控件位置；传 false 则禁用署名控件 */
  attributionPosition?: maplibregl.ControlPosition | false;
  /** 最大俯仰角，默认 85；官方案例抬高视角使用 105 */
  maxPitch?: number;
}

/** 生成可合并进 MapOptions 的配置对象（通过 createMapLibreMapPage / MapLibreEngineOptions.mapOptions 注入） */
export function buildMapLibreMapOptions(opts: MapLibreMapOptionsExtras = {}): Partial<maplibregl.MapOptions> {
  const out: Partial<maplibregl.MapOptions> = {};
  if (opts.centerClampedToGround !== undefined) out.centerClampedToGround = opts.centerClampedToGround;
  if (opts.elevation !== undefined) out.elevation = opts.elevation;
  if (opts.cooperativeGestures !== undefined) out.cooperativeGestures = opts.cooperativeGestures;
  if (opts.attributionPosition === false) out.attributionControl = false;
  if (opts.maxPitch !== undefined) out.maxPitch = opts.maxPitch;
  return out;
}

/** 运行时设置相机中心地面钳制与高程；构造时传入 centerClampedToGround: false 更稳妥 */
export function setCenterClampedToGround(map: MLMap, enabled: boolean, elevation?: number): void {
  map.setCenterClampedToGround(enabled);
  if (elevation !== undefined) map.setCenterElevation(elevation);
  map.triggerRepaint();
}

/** 读取当前相机中心高程（米） */
export function getCenterElevation(map: MLMap): number {
  return map.getCenterElevation();
}

/** 运行时开关协作手势（构造时注入 cooperativeGestures 为官方推荐方式） */
export function setCooperativeGestures(map: MLMap, enabled: boolean): void {
  const handler = (map as unknown as {
    cooperativeGestures?: { enable(): void; disable(): void; isEnabled(): boolean };
  }).cooperativeGestures;
  if (!handler) return;
  if (enabled) handler.enable();
  else handler.disable();
}

/** 读取协作手势是否启用 */
export function isCooperativeGesturesEnabled(map: MLMap): boolean {
  const handler = (map as unknown as { cooperativeGestures?: { isEnabled(): boolean } }).cooperativeGestures;
  return handler?.isEnabled() ?? false;
}

function getMapControls(map: MLMap): maplibregl.IControl[] {
  return (map as unknown as { _controls?: maplibregl.IControl[] })._controls ?? [];
}

/** 把署名控件移动到指定角；返回恢复原位置的函数 */
export function setAttributionPosition(map: MLMap, position: maplibregl.ControlPosition): () => void {
  const existing = getMapControls(map).find((c) => c instanceof maplibregl.AttributionControl);
  if (!existing) {
    map.addControl(new maplibregl.AttributionControl(), position);
    return () => {
      const added = getMapControls(map).find((c) => c instanceof maplibregl.AttributionControl);
      if (added) map.removeControl(added);
    };
  }
  const previous = (existing as unknown as { _position?: maplibregl.ControlPosition })._position ?? 'bottom-right';
  map.removeControl(existing);
  map.addControl(existing, position);
  return () => {
    const current = getMapControls(map).find((c) => c === existing);
    if (current) map.removeControl(current);
    map.addControl(existing, previous);
  };
}
