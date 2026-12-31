/**
 * MapLibre + Three.js 3D Tiles 与射线拾取。
 *
 * 对齐 MapLibre 官方案例：
 * - add-3d-tiles-3d-objects-and-models-using-threejs（ThreeDManager / createLayer / load3dTiles / getEcefMatrix）
 * - raycast-3d-tiles-using-threejs（THREE.Raycaster + LocalSpace ↔ ECEF 矩阵转换）
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ThreeDManager } from 'maplibre-gl-three';
import type { ThreeDTilesAsset, ThreeLayer } from 'maplibre-gl-three';
import type * as maplibregl from 'maplibre-gl';
import type { LngLat } from '../../types';
import { nextId, whenStyleReady } from './maplibre-utils';

type MLMap = maplibregl.Map;

export interface MapLibre3dTilesDeps {
  map: MLMap;
}

export interface MapLibre3dTilesMarker {
  lngLat: LngLat;
  /** 相对地表高度（米） */
  height?: number;
  color?: number;
  radius?: number;
}

export interface MapLibre3dTilesOptions {
  id?: string;
  /** 3D Tiles tileset.json 地址，默认 AGI HQ 公开样例 */
  tilesetUrl?: string;
  /** 东/上/南偏移（米），用于纠正数据集高程误差 */
  offset?: { east: number; up: number; south: number };
  /** 插入位置（MapLibre beforeId） */
  beforeId?: string;
  /** 是否加载 EGM96 垂直基准 GeoTIFF，默认 false 避免外部大地水准面依赖 */
  verticalDatum?: boolean;
  /** 附加 Three.js 球体标记（ECEF 定位） */
  markers?: MapLibre3dTilesMarker[];
  /** 可选 glTF 模型地址（挂到最后一个 marker 上） */
  gltfUrl?: string;
}

export interface MapLibre3dTilesRaycastHit {
  /** WGS84 命中点与正高（米） */
  lngLatAlt: { point: LngLat; height: number };
  /** ECEF 命中点（EPSG:4978） */
  ecef: [number, number, number];
  /** 射线长度（米） */
  rayLength: number;
}

export interface MapLibre3dTilesHandle {
  id: string;
  manager: ThreeDManager;
  layer: ThreeLayer;
  tilesAsset: ThreeDTilesAsset | null;
  /** 按浏览器点击坐标对 3D Tiles 做射线拾取 */
  raycast(event: { clientX: number; clientY: number }): MapLibre3dTilesRaycastHit | null;
  /** 在场景中显示上一次命中的射线箭头 */
  showRayArrow(hit: MapLibre3dTilesRaycastHit): void;
  destroy(): void;
}

const DEFAULT_TILESET = 'https://pelican-public.s3.amazonaws.com/3dtiles/agi-hq/tileset.json';

/** 创建 3D Tiles + Three.js 图层并返回射线拾取句柄 */
export async function add3dTilesWithThree(
  deps: MapLibre3dTilesDeps,
  opts: MapLibre3dTilesOptions = {},
): Promise<MapLibre3dTilesHandle> {
  const id = opts.id ?? nextId('3d-tiles');
  const manager = new ThreeDManager({
    verticalDatum: { enabled: opts.verticalDatum ?? false },
  });
  await manager.init();
  const layer = manager.createLayer({ id });
  await whenStyleReadyAsync(deps.map);
  if (deps.map.getLayer(id)) deps.map.removeLayer(id);
  const before = opts.beforeId && deps.map.getLayer(opts.beforeId) ? opts.beforeId : undefined;
  deps.map.addLayer(layer, before);

  let tilesAsset: ThreeDTilesAsset | null = null;
  if (opts.tilesetUrl !== '') {
    tilesAsset = await layer.load3dTiles({
      tilesetUrl: opts.tilesetUrl ?? DEFAULT_TILESET,
      offset: opts.offset ?? { east: 0, up: -234, south: 0 },
    });
  }

  const scene = layer.three.getScene();
  let lastMarker: THREE.Object3D | null = null;
  for (const marker of opts.markers ?? []) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(marker.radius ?? 10, 32, 16),
      new THREE.MeshStandardMaterial({ color: marker.color ?? 0xff00ff }),
    );
    mesh.applyMatrix4(manager.getEcefMatrix({ point: marker.lngLat, height: marker.height ?? 130 }));
    scene.add(mesh);
    lastMarker = mesh;
  }
  if (opts.gltfUrl && lastMarker) {
    const model = await new GLTFLoader().loadAsync(opts.gltfUrl);
    lastMarker.add(model.scene);
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const rayArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 1, 0xffcc33);
  rayArrow.visible = false;
  scene.add(rayArrow);

  const raycast = (event: { clientX: number; clientY: number }): MapLibre3dTilesRaycastHit | null => {
    const renderer = layer.three.getRenderer();
    const camera = layer.three.getCamera();
    if (!renderer || !tilesAsset) return null;
    const bounds = renderer.domElement.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return null;
    pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    // 相机射线处于 LocalSpace，转到 ECEF 后与官方案例一致地做相交检测
    raycaster.ray.applyMatrix4(manager.getAnchorLocalToEcefMatrix());
    const origin = raycaster.ray.origin.clone();
    const direction = raycaster.ray.direction.clone();
    if (direction.lengthSq() === 0) return null;
    direction.normalize();
    raycaster.set(origin, direction);
    raycaster.ray.applyMatrix4(manager.getAnchorEcefToLocalMatrix());
    const intersections = raycaster.intersectObject(tilesAsset.getObject3D(), true);
    if (intersections.length === 0) return null;
    const impactEcef = intersections[0].point.clone().applyMatrix4(manager.getAnchorLocalToEcefMatrix());
    return {
      lngLatAlt: manager.ecefToLngLatAlt(impactEcef),
      ecef: [impactEcef.x, impactEcef.y, impactEcef.z],
      rayLength: impactEcef.distanceTo(origin),
    };
  };

  const showRayArrow = (hit: MapLibre3dTilesRaycastHit): void => {
    const renderer = layer.three.getRenderer();
    const camera = layer.three.getCamera();
    if (!renderer) return;
    const from = camera.position.clone().applyMatrix4(manager.getAnchorLocalToEcefMatrix());
    const to = new THREE.Vector3(...hit.ecef);
    const dir = to.clone().sub(from);
    const length = dir.length();
    if (length <= 0) return;
    rayArrow.position.copy(from);
    rayArrow.setDirection(dir.normalize());
    rayArrow.setLength(length, length * 0.1, length * 0.03);
    rayArrow.visible = true;
    layer.requestRepaint();
  };

  return {
    id, manager, layer, tilesAsset, raycast, showRayArrow,
    destroy: () => {
      if (deps.map.getLayer(id)) deps.map.removeLayer(id);
      manager.destroy();
    },
  };
}

function whenStyleReadyAsync(map: MLMap): Promise<void> {
  return new Promise((resolve) => whenStyleReady(map, resolve));
}
