/**
 * 借鉴 atglobe 的三维增强能力，按 webgis-sdk 契约重新实现：
 * 3D Tiles 局部压平、地形夸张、4490/TMS 影像瓦片规则、3D Tiles 水平面淹没裁切
 */

import * as Cesium from 'cesium';
import type { Bounds } from '../../types';
import type { CesiumFlattenOptions } from '../../types/cesium';
import { boundsToRectangle, toCartesian3, fromCartesian3 } from './cesium-utils';
import { normalizeUrlTemplate } from './cesium-layers';
import type { CesiumEngine } from './cesium-engine';
import type { CesiumLayerRecord } from './cesium-layers';

export interface Add4490ImageryOptions {
  id?: string;
  name?: string;
  /** TMS 原点在左下（需翻转 Y），默认 false */
  tms?: boolean;
  subdomains?: string[];
  maximumLevel?: number;
  opacity?: number;
  visible?: boolean;
}

/** 保存每个 tileset 的原始 modelMatrix，保证压平/夸张可重复叠加而不累积缩放 */
const BASE_MODEL_MATRIX = new WeakMap<Cesium.Cesium3DTileset, Cesium.Matrix4>();

export function createCesiumAtglobe(engine: CesiumEngine) {
  const viewer = engine.viewer;
  /** 淹没水位面按图层管理，切换/清除裁剪时一并移除 */
  const floodSurfaces = new Map<string, Cesium.Entity>();

  const getRecord = (layerId?: string): CesiumLayerRecord => {
    const all = (engine as unknown as { layers: { getAll(): CesiumLayerRecord[] } }).layers.getAll();
    const rec = layerId
      ? all.find((r) => r.id === layerId)
      : all.find((r) => r.kind === 'tileset' && r.tileset);
    if (!rec?.tileset) throw new Error(`3D Tiles 图层不存在或尚未就绪：${layerId ?? '(默认)'}`);
    return rec;
  };

  const clearFlood = (layerId?: string): number => {
    let n = 0;
    for (const [id, entity] of [...floodSurfaces]) {
      if (layerId && id !== layerId) continue;
      if (!viewer.isDestroyed()) viewer.entities.remove(entity);
      floodSurfaces.delete(id);
      n++;
    }
    return n;
  };

  return {
    /** 3D Tiles 局部压平（借鉴 atglobe 63_tiles_flat），基于 ENU 局部 Z 轴缩放 */
    flatten3dTiles(opts: CesiumFlattenOptions): boolean {
      const rec = getRecord(opts.layerId);
      const tileset = rec.tileset!;
      const sphereCenter = tileset.boundingSphere?.center ?? toCartesian3([116.4, 39.9], 0);
      const geo = fromCartesian3(sphereCenter);
      const centerLng = opts.bounds ? (opts.bounds[0] + opts.bounds[2]) / 2 : geo.lng;
      const centerLat = opts.bounds ? (opts.bounds[1] + opts.bounds[3]) / 2 : geo.lat;
      // 以模型底部高度为缩放基准，避免把负高程模型抬离地表
      const range = readTilesetVerticalRange(tileset);
      const baseHeight = opts.height ?? range?.[0] ?? 0;
      const enu = Cesium.Transforms.eastNorthUpToFixedFrame(toCartesian3([centerLng, centerLat], baseHeight));
      const invEnu = Cesium.Matrix4.inverseTransformation(enu, new Cesium.Matrix4());
      const scale = Cesium.Matrix4.fromScale(new Cesium.Cartesian3(1, 1, 0.05));
      // worldScale = ENU * scaleZ * invENU，在世界坐标下沿椭球法向压缩
      const worldScale = Cesium.Matrix4.multiply(
        Cesium.Matrix4.multiply(enu, scale, new Cesium.Matrix4()), invEnu, new Cesium.Matrix4());
      const base = BASE_MODEL_MATRIX.get(tileset) ?? tileset.modelMatrix.clone();
      BASE_MODEL_MATRIX.set(tileset, base);
      tileset.modelMatrix = Cesium.Matrix4.multiply(worldScale, base, new Cesium.Matrix4());
      return true;
    },

    /** 恢复模型原始几何（撤销压平与地形夸张，不影响裁剪面） */
    resetTilesetGeometry(layerId?: string): void {
      const all = (engine as unknown as { layers: { getAll(): CesiumLayerRecord[] } }).layers.getAll();
      for (const rec of all) {
        if ((!layerId || rec.id === layerId) && rec.tileset) {
          const base = BASE_MODEL_MATRIX.get(rec.tileset);
          if (base) rec.tileset.modelMatrix = base.clone();
        }
      }
      viewer.scene.verticalExaggeration = 1;
    },

    /** 地形夸张（Cesium 1.148 scene.verticalExaggeration，同步作用于地形与 3D Tiles Model） */
    terrainExaggeration(factor: number): void {
      viewer.scene.verticalExaggeration = Math.max(0.1, Math.min(20, factor));
      viewer.scene.verticalExaggerationRelativeHeight = 0;
    },

    /** 4490 / TMS 影像瓦片规则（借鉴 atglobe ATTileImageryProvider） */
    add4490Imagery(url: string, opts: Add4490ImageryOptions = {}): { id: string; remove(): void } {
      const id = opts.id ?? `4490-${Date.now()}`;
      const normalized = normalizeUrlTemplate(url);
      const template = opts.tms && !normalized.url.includes('{reverseY}')
        ? normalized.url.replace('{y}', '{reverseY}')
        : normalized.url;
      const provider = new Cesium.UrlTemplateImageryProvider({
        url: template,
        subdomains: opts.subdomains ?? normalized.subdomains,
        tilingScheme: new Cesium.GeographicTilingScheme(),
        maximumLevel: opts.maximumLevel ?? 18,
      });
      const rec = (engine as unknown as {
        layers: { addImageryProvider(id: string, name: string, p: Cesium.ImageryProvider, z?: number): { imagery?: Cesium.ImageryLayer } };
      }).layers.addImageryProvider(id, opts.name ?? '4490/TMS 影像', provider, -20);
      if (rec.imagery) {
        rec.imagery.show = opts.visible !== false;
        if (typeof opts.opacity === 'number') rec.imagery.alpha = opts.opacity;
      }
      return { id, remove: () => engine.removeLayer(id) };
    },

    /** 3D Tiles 水平面淹没裁切（借鉴 atglobe 63_tiles_flood）：仅保留指定海拔以下部分，并绘制半透明水面 */
    tilesetFlood(layerId: string, height: number, bounds?: Bounds): number {
      const rec = getRecord(layerId);
      const tileset = rec.tileset!;
      const sphere = tileset.boundingSphere;
      const sphereCenter = sphere?.center ?? toCartesian3([116.4, 39.9], 0);
      const geo = fromCartesian3(sphereCenter);
      // 相对 root.transform 原点的局部 ENU 高程；Model 会自动乘 root.transform，
      // 因此 modelMatrix 必须为单位矩阵，避免世界 ENU 被二次变换
      const originHeight = readTilesetOriginHeight(tileset);
      const localWaterZ = height - originHeight;
      tileset.clippingPlanes = new Cesium.ClippingPlaneCollection({
        planes: [new Cesium.ClippingPlane(new Cesium.Cartesian3(0, 0, -1), localWaterZ)],
        modelMatrix: Cesium.Matrix4.IDENTITY,
        edgeWidth: 3,
        edgeColor: Cesium.Color.fromCssColorString('#38bdf8'),
        enabled: true,
      });
      // 绘制可见水位面，使淹没高度与裁切结果一目了然
      clearFlood(layerId);
      const radiusDeg = Math.min(0.6, Math.max(0.002, (sphere?.radius ?? 500) / 111320));
      const rect = bounds
        ? boundsToRectangle(bounds)
        : Cesium.Rectangle.fromDegrees(
          geo.lng - radiusDeg, geo.lat - radiusDeg * 0.75,
          geo.lng + radiusDeg, geo.lat + radiusDeg * 0.75,
        );
      const water = viewer.entities.add({
        id: `wgs-flood-${layerId}-${Date.now()}`,
        name: '淹没水位面',
        rectangle: {
          coordinates: rect,
          height,
          material: Cesium.Color.fromCssColorString('#38bdf8').withAlpha(0.2),
          outline: true,
          outlineColor: Cesium.Color.fromCssColorString('#7dd3fc').withAlpha(0.85),
          outlineWidth: 2,
          heightReference: Cesium.HeightReference.NONE,
        },
      });
      floodSurfaces.set(layerId, water);
      return 1;
    },

    /** 清除淹没水位面（由 clearClippingPlanes / removeLayer / destroy 调用） */
    clearFlood,
    _disposeAtglobe(): void { clearFlood(); },
  };
}

/**
 * 读取 3D Tiles 1.0/1.1 root.boundingVolume.box 的绝对高程区间 [minHeight, maxHeight]。
 * box 为列主序：[cx, cy, cz, hx,0,0, 0,hy,0, 0,0,hz]，cz/hz 相对 root.transform 原点的 ENU Z。
 */
/** 读取 3D Tiles root.transform 原点的椭球高程（root 局部 ENU 的 Z=0 基准） */
function readTilesetOriginHeight(tileset: Cesium.Cesium3DTileset): number {
  const root = (tileset as unknown as {
    root?: { transform?: number[] | Cesium.Matrix4 };
  }).root;
  if (!root?.transform) return 0;
  const m = Array.isArray(root.transform)
    ? Cesium.Matrix4.fromArray(root.transform)
    : root.transform;
  const translation = Cesium.Matrix4.getTranslation(m, new Cesium.Cartesian3());
  return Cesium.Cartographic.fromCartesian(translation).height;
}

/**
 * 读取 3D Tiles root 及子瓦片 box 包围盒的实际绝对高程区间 [minHeight, maxHeight]。
 * root.boundingVolume 有时比子瓦片更保守（如郑州模型 root z∈[-128,-68]，子瓦片 z∈[-108,58]），
 * 因此需合并子树 box 才能得到真实高差。
 */
export function readTilesetVerticalRange(tileset: Cesium.Cesium3DTileset): [number, number] | undefined {
  const originHeight = readTilesetOriginHeight(tileset);
  let minZ = Infinity;
  let maxZ = -Infinity;
  let visited = 0;
  const visit = (node: unknown): void => {
    if (!node || visited++ > 400) return;
    const n = node as {
      boundingVolume?: { box?: number[] };
      _header?: { boundingVolume?: { box?: number[] } };
      _children?: unknown[];
      children?: unknown[];
    };
    const box = n._header?.boundingVolume?.box ?? n.boundingVolume?.box;
    if (box && box.length >= 12) {
      minZ = Math.min(minZ, box[2] - box[11]);
      maxZ = Math.max(maxZ, box[2] + box[11]);
    }
    for (const child of n._children ?? n.children ?? []) visit(child);
  };
  visit((tileset as unknown as { root?: unknown }).root);
  if (!Number.isFinite(minZ) || !Number.isFinite(maxZ)) return undefined;
  return [originHeight + minZ, originHeight + maxZ];
}
