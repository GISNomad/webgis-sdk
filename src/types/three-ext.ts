/**
 * 三维扩展契约
 * 地理贴合的 Three.js 渲染增强层；独立于底图引擎，通过 map 实例接入。
 */

import type { LngLat } from './common';

export interface ThreeSceneOptions {
  id?: string;
  /** 场景容器；不传则在 map 视口上叠加透明 canvas */
  container?: HTMLElement;
  /** 相机类型：透视（贴合 2D 地图）或自由 */
  mode?: 'overlay' | 'free';
  /** 背景是否透明 */
  transparent?: boolean;
  /** 初始相机高度（米） */
  cameraHeight?: number;
  /** 是否自动随地图视图同步 */
  autoSync?: boolean;
}

export interface ThreeSceneHandle {
  readonly id: string;
  readonly scene: unknown;
  readonly camera: unknown;
  readonly renderer: unknown;
  syncCameraWithMap(): void;
  render(): void;
  setVisible(visible: boolean): void;
  remove(): void;
}

export interface ThreePosition extends LngLat {
  /** 离地高度（米） */
  altitude?: number;
}

export interface ThreeModelOptions {
  id?: string;
  scale?: number;
  rotation?: [number, number, number];
  /** glTF/OBJ/FBX 支持 */
  format?: 'gltf' | 'glb' | 'obj' | 'fbx';
  color?: string;
  opacity?: number;
  onLoad?: (handle: ThreeObjectHandle) => void;
}

export interface ThreePrimitiveOptions {
  id?: string;
  /** box | sphere | cylinder | cone | plane | torus | ring */
  shape?: 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'ring';
  size?: number | [number, number, number];
  color?: string;
  opacity?: number;
  wireframe?: boolean;
  /** 是否贴地旋转（沿经纬度切平面） */
  groundAligned?: boolean;
}

export interface ThreeObjectHandle {
  readonly id: string;
  readonly object: unknown;
  setPosition(pos: ThreePosition): void;
  setScale(scale: number): void;
  setVisible(visible: boolean): void;
  remove(): void;
}

export interface PointCloudOptions {
  id?: string;
  /** las | laz | ply | pcd | potree | json */
  format?: 'las' | 'laz' | 'ply' | 'pcd' | 'potree' | 'json';
  pointSize?: number;
  color?: string;
  /** 最大加载点数 */
  maxPoints?: number;
  /** 坐标偏移（经纬度） */
  origin?: LngLat;
  /** 高度缩放 */
  elevationScale?: number;
}

export interface PointCloudStyleOptions {
  id?: string;
  /** rgb | elevation | intensity | classification */
  mode?: 'rgb' | 'elevation' | 'intensity' | 'classification';
  palette?: readonly string[];
  min?: number;
  max?: number;
  pointSize?: number;
}

export type ParticleEffectType = 'rain' | 'snow' | 'fireworks' | 'fire' | 'smoke';

export interface ParticleOptions {
  id?: string;
  center?: ThreePosition;
  count?: number;
  color?: string;
  size?: number;
  speed?: number;
  /** 覆盖区域（米） */
  spread?: number;
  duration?: number;
}

export interface TubeFlowOptions {
  id?: string;
  color?: string;
  radius?: number;
  altitude?: number;
  speed?: number;
  opacity?: number;
  segments?: number;
}

export interface ClippingPlaneOptions {
  id?: string;
  /** 法向量 */
  normal?: [number, number, number];
  /** 到原点距离 */
  constant?: number;
  /** 是否启用 */
  enabled?: boolean;
}

export interface ModelAnimationOptions {
  id?: string;
  clip?: string | number;
  loop?: boolean;
  speed?: number;
  play?: boolean;
}

export interface InstancedMeshOptions {
  id?: string;
  shape?: 'box' | 'sphere' | 'cylinder' | 'cone';
  size?: number | [number, number, number];
  color?: string;
  opacity?: number;
}

export interface ShaderMaterialOptions {
  id?: string;
  vertexShader?: string;
  fragmentShader?: string;
  uniforms?: Record<string, unknown>;
  transparent?: boolean;
}

export type PostProcessEffect = 'bloom' | 'dof' | 'outline' | 'ssao';

export interface PostProcessOptions {
  id?: string;
  strength?: number;
  radius?: number;
  threshold?: number;
  color?: string;
}

export interface PickedThreeObject {
  id: string | null;
  name: string | null;
  distance: number;
  point: { x: number; y: number; z: number };
  object: unknown;
}
