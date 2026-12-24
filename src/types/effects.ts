/**
 * 纹理贴图与动态效果契约类型
 * 零引擎依赖；动效统一通过 EffectController 控制暂停/恢复。
 */

import type { AutoFitInput, Bounds, EventHandler } from './common';

export interface PatternFillOptions {
  id?: string;
  name?: string;
  /** 纹理单元在屏幕上的像素尺寸 */
  tileSize?: number;
  /** 纹理缩放（基于分辨率自适应时生效） */
  scale?: number;
  /** 是否随缩放自适应，默认 true */
  adaptive?: boolean;
  opacity?: number;
  strokeColor?: string;
  strokeWidth?: number;
  /** 加载失败或未提供 imgUrl 时的兜底底纹颜色 */
  fallbackColor?: string;
  zIndex?: number;
  visible?: boolean;
}

export interface ImageTrackOptions {
  id?: string;
  name?: string;
  /** 相邻贴图中心间距（像素） */
  spacing?: number;
  /** 图标宽度（像素） */
  width?: number;
  height?: number;
  /** 是否跟随线段方向旋转，默认 true */
  followLine?: boolean;
  opacity?: number;
  offset?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface ImageOverlayOptions {
  id?: string;
  name?: string;
  /** 'image' 普通图片贴图；'ground' 地面贴合（随视角/旋转） */
  mode?: 'image' | 'ground';
  /** 旋转角度（度） */
  rotation?: number;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface MarkerIconOptions {
  id?: string;
  name?: string;
  /** 锚点 0~1，默认 [0.5, 1]（底部居中） */
  anchor?: [number, number];
  /** 图标宽高（像素），不传则使用图片原尺寸 */
  size?: [number, number];
  scale?: number;
  rotation?: number;
  opacity?: number;
  /** 像素偏移 */
  offset?: [number, number];
  /** 点击弹窗 HTML */
  popup?: string;
  zIndex?: number;
  visible?: boolean;
}

export interface SpriteAnimationOptions {
  id?: string;
  name?: string;
  /** 每秒帧数，默认 8 */
  fps?: number;
  /** 单帧宽高（像素） */
  frameSize?: [number, number];
  /** 是否循环，默认 true */
  loop?: boolean;
  /** 播放速度倍率，默认 1 */
  speed?: number;
  /** 是否自动播放，默认 true */
  autoPlay?: boolean;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface VideoOverlayOptions {
  id?: string;
  name?: string;
  rotation?: number;
  opacity?: number;
  /** 是否静音，默认 true（浏览器自动播放要求） */
  muted?: boolean;
  loop?: boolean;
  autoPlay?: boolean;
  zIndex?: number;
  visible?: boolean;
}

export interface FlowLineOptions {
  id?: string;
  name?: string;
  color?: string;
  /** 线宽（像素） */
  width?: number;
  /** 流动速度，像素/秒，默认 80 */
  speed?: number;
  /** 拖尾长度（像素），默认 60 */
  trailLength?: number;
  /** 同时运行的流光数量，默认 3 */
  count?: number;
  /** 发光半径 */
  glow?: number;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface PulsePointOptions {
  id?: string;
  name?: string;
  color?: string;
  /** 最大扩散半径（像素） */
  maxRadius?: number;
  /** 一圈扩散耗时（毫秒） */
  duration?: number;
  /** 同时扩散的圈数 */
  rings?: number;
  /** 中心点半径 */
  centerRadius?: number;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface FlyLineOptions {
  id?: string;
  name?: string;
  color?: string;
  /** 弧线最大抬升（像素），默认 80 */
  arcHeight?: number;
  width?: number;
  /** 单次飞行时长（毫秒） */
  duration?: number;
  /** 拖尾占比 0~1 */
  trailRatio?: number;
  /** 是否循环，默认 true */
  loop?: boolean;
  glow?: number;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface RadarScanOptions {
  id?: string;
  name?: string;
  /** '2d' 平面雷达；'3d' 透视雷达 */
  mode?: '2d' | '3d';
  color?: string;
  /** 最大半径（像素） */
  radius?: number;
  /** 扫描一圈耗时（毫秒） */
  duration?: number;
  /** 圈数 */
  rings?: number;
  /** 起始角度（度，0 为正北） */
  startAngle?: number;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface WaterWaveOptions {
  id?: string;
  name?: string;
  color?: string;
  /** 波纹间距（像素） */
  spacing?: number;
  /** 波速（像素/秒） */
  speed?: number;
  /** 振幅（像素） */
  amplitude?: number;
  /** 填充底色 */
  fillColor?: string;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

export interface EffectHandle {
  readonly id: string;
  remove(): void;
  update(opts: Record<string, unknown>): void;
  on(event: string, cb: EventHandler): void;
  off(event: string, cb: EventHandler): void;
  /** 动效类型 */
  effectType: string;
  /** 是否暂停 */
  paused: boolean;
  /** 暂停动效 */
  pause(): void;
  /** 恢复动效 */
  resume(): void;
  /** 是否已销毁 */
  destroyed: boolean;
  /** 销毁动效与图层 */
  stop(): void;
}

export interface EffectController {
  pauseEffect(id: string): boolean;
  resumeEffect(id: string): boolean;
}

/** 根据 WKT 几何贴卫星快视图（图片拉伸自适应到 WKT 范围） */
export interface WktImageOptions {
  id?: string;
  name?: string;
  /** WKT 坐标参考，默认 EPSG:4326 */
  dataProjection?: string;
  /** 是否按 WKT 几何轮廓裁切图片，避免非矩形/旋转 WKT 溢出；默认 false（按外包框拉伸铺满） */
  clipToWkt?: boolean;
  /** 绕 WKT 范围中心旋转角度（度） */
  rotation?: number;
  /** 是否显示 WKT 轮廓线，默认 false */
  outline?: boolean;
  /** 轮廓线颜色，配合 outline 使用 */
  outlineColor?: string;
  /** 图片未就绪或加载失败时的占位底色 */
  placeholderColor?: string;
  /** 贴图后自动缩放到 WKT 范围，默认 true */
  autoFit?: AutoFitInput;
  opacity?: number;
  zIndex?: number;
  visible?: boolean;
}

/** WKT 快视图贴图句柄，支持动态换图、换 WKT 与重新定位 */
export interface WktImageHandle extends EffectHandle {
  /** 更换图片地址（可用于轮播多期快视图） */
  setImage(url: string): void;
  /** 更换 WKT 几何范围与裁切方式 */
  setWkt(wkt: string, opts?: { dataProjection?: string; clipToWkt?: boolean; autoFit?: AutoFitInput }): void;
  /** 当前 WKT 外包框 [west, south, east, north]（EPSG:4326） */
  getBounds(): Bounds;
  /** 当前 WKT 字符串 */
  getWkt(): string;
  /** 缩放到当前 WKT 范围 */
  fit(): void;
}
