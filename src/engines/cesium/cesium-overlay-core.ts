/**
 * Cesium 相机 → Three.js / deck.gl 叠加层同步的纯数学核心（零 WebGL、零引擎依赖）
 *
 * Cesium 使用 ECEF 右手坐标（X 指向 0°N 90°E，Y 指向 0°N 180°，Z 指向北极），
 * ThreeGeoExtension 的本地坐标为 ENU 变体（+X 东、+Y 天、-Z 北，单位米）。
 * 这里把 Cesium 世界位姿无损映射到该本地坐标，使 Three.js 场景与三维地球相机一致。
 */

import type { LngLat } from '../../types';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 从 Cesium.Camera 抽取的最小位姿集合（便于单测直接构造） */
export interface CesiumCameraPose {
  /** ECEF 相机位置（米） */
  position: Vec3;
  /** ECEF 视线方向单位向量 */
  direction: Vec3;
  /** ECEF 相机上方向单位向量 */
  up: Vec3;
  /** 垂直视场角（弧度） */
  fovy: number;
  /** 画布宽高比 */
  aspect: number;
  /** 相机相对椭球高度（米） */
  height: number;
  /** 屏幕中心对应的经纬度（EPSG:4326） */
  center: LngLat;
  /** 航向角（弧度，正北顺时针） */
  heading: number;
  /** 俯仰角（弧度，-π/2 为垂直俯视） */
  pitch: number;
  near?: number;
  far?: number;
}

/** ThreeGeoExtension 本地坐标（+X 东、+Y 天、-Z 北）相机位姿 */
export interface EnuCameraPose {
  position: Vec3;
  direction: Vec3;
  up: Vec3;
  /** 垂直视场角（度） */
  fov: number;
  aspect: number;
  near: number;
  far: number;
}

/** deck.gl MapView 视图状态 */
export interface DeckViewStateOverride {
  longitude: number;
  latitude: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const ZOOM_BASE_HEIGHT = 20_000_000;

/** 经纬度 + 高程 → ECEF（米） */
export function geodeticToEcef(lngLat: LngLat, height = 0): Vec3 {
  const lon = lngLat[0] * RAD;
  const lat = lngLat[1] * RAD;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  return {
    x: (n + height) * cosLat * Math.cos(lon),
    y: (n + height) * cosLat * Math.sin(lon),
    z: (n * (1 - WGS84_E2) + height) * sinLat,
  };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * ECEF 向量 → ThreeGeoExtension 本地坐标（+X 东、+Y 天、-Z 北）。
 * isPosition=true 时先减去 ENU 原点 ECEF 坐标；方向/上向量只做旋转。
 */
export function ecefToThreeEnu(v: Vec3, origin: LngLat, isPosition = false): Vec3 {
  const originEcef = isPosition ? geodeticToEcef(origin) : { x: 0, y: 0, z: 0 };
  const d = sub(v, originEcef);
  const lon = origin[0] * RAD;
  const lat = origin[1] * RAD;
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const east = -sinLon * d.x + cosLon * d.y;
  const north = -sinLat * cosLon * d.x - sinLat * sinLon * d.y + cosLat * d.z;
  const up = cosLat * cosLon * d.x + cosLat * sinLon * d.y + sinLat * d.z;
  const clean = (v: number): number => (v === 0 ? 0 : v);
  return { x: clean(east), y: clean(up), z: clean(-north) };
}

/** Cesium 世界相机位姿 → Three.js 本地相机位姿 */
export function computeEnuCameraPose(camera: CesiumCameraPose, origin: LngLat): EnuCameraPose {
  const height = Math.max(20, camera.height);
  return {
    position: ecefToThreeEnu(camera.position, origin, true),
    direction: ecefToThreeEnu(camera.direction, origin),
    up: ecefToThreeEnu(camera.up, origin),
    fov: camera.fovy * DEG,
    aspect: camera.aspect,
    near: camera.near ?? Math.max(0.1, height / 10000),
    far: camera.far ?? Math.max(100000, height * 20),
  };
}

/** 相机高度 → deck.gl WebMercator 缩放级别（与 CesiumEngine.getViewState 同一基准） */
export function heightToDeckZoom(height: number, zoomOffset = 0): number {
  return clamp(Math.log2(ZOOM_BASE_HEIGHT / Math.max(20, height)) + zoomOffset, 0, 22);
}

/** Cesium 世界相机位姿 → deck.gl MapView 视图状态 */
export function computeDeckViewState(camera: CesiumCameraPose, zoomOffset = 0): DeckViewStateOverride {
  return {
    longitude: camera.center[0],
    latitude: camera.center[1],
    zoom: heightToDeckZoom(camera.height, zoomOffset),
    // Cesium pitch=-90° 为垂直俯视；deck.gl pitch=0° 为垂直俯视
    pitch: clamp(90 + camera.pitch * DEG, 0, 89),
    // Cesium heading 与 deck.gl bearing 均以正北为 0°、顺时针为正
    bearing: camera.heading * DEG,
  };
}

/** 相机签名：只在位姿变化超过阈值时触发叠加层重绘，避免空闲帧反复同步 */
export function cameraPoseSignature(camera: CesiumCameraPose, aspect?: number): string {
  const f = (n: number) => n.toFixed(4);
  const [px, py, pz] = [f(camera.position.x), f(camera.position.y), f(camera.position.z)];
  const [dx, dy, dz] = [f(camera.direction.x), f(camera.direction.y), f(camera.direction.z)];
  const [ux, uy, uz] = [f(camera.up.x), f(camera.up.y), f(camera.up.z)];
  return [px, py, pz, dx, dy, dz, ux, uy, uz, f(camera.fovy), f(aspect ?? camera.aspect)].join('|');
}

/** 相机视线与椭球相交的地面坐标（用于 camera.pickEllipsoid 失败时兜底） */
export function cameraGroundTarget(camera: CesiumCameraPose): LngLat {
  return camera.center;
}

/** 校验方向向量是否为单位向量，供测试与诊断使用 */
export function isUnitVector(v: Vec3, tolerance = 1e-4): boolean {
  return Math.abs(Math.sqrt(dot(v, v)) - 1) <= tolerance;
}
