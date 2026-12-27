/**
 * 借鉴 atglobe 的三维增强能力，按 webgis-sdk 契约重新实现：
 * 3D Tiles 局部压平、地形夸张、4490/TMS 影像瓦片规则、3D Tiles 水平面淹没裁切
 */

import * as Cesium from 'cesium';
import type { Bounds } from '../../types';
import type { CesiumFlattenOptions } from '../../types/cesium';
import { applyClippingPlanes } from './cesium-3d';
import { normalizeUrlTemplate } from './cesium-layers';
import { toCartesian3, fromCartesian3 } from './cesium-utils';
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

export function createCesiumAtglobe(engine: CesiumEngine) {
  const viewer = engine.viewer;
  const getRecord = (layerId?: string): CesiumLayerRecord => {
    const all = (engine as unknown as { layers: { getAll(): CesiumLayerRecord[] } }).layers.getAll();
    const rec = layerId
      ? all.find((r) => r.id === layerId)
      : all.find((r) => r.kind === 'tileset' && r.tileset);
    if (!rec?.tileset) throw new Error(`3D Tiles 图层不存在或尚未就绪：${layerId ?? '(默认)'}`);
    return rec;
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
      const origin = toCartesian3([centerLng, centerLat], opts.height);
      const enu = Cesium.Transforms.eastNorthUpToFixedFrame(origin);
      const invEnu = Cesium.Matrix4.inverseTransformation(enu, new Cesium.Matrix4());
      const local = Cesium.Matrix4.multiply(invEnu, tileset.modelMatrix, new Cesium.Matrix4());
      const scale = Cesium.Matrix4.fromScale(new Cesium.Cartesian3(1, 1, 0.05));
      const flattened = Cesium.Matrix4.multiply(local, scale, new Cesium.Matrix4());
      tileset.modelMatrix = Cesium.Matrix4.multiply(enu, flattened, new Cesium.Matrix4());
      return true;
    },

    /** 地形夸张（Cesium 1.148 scene.verticalExaggeration，借鉴 atglobe 14_terrainExaggeration） */
    terrainExaggeration(factor: number): void {
      viewer.scene.verticalExaggeration = Math.max(0.1, Math.min(20, factor));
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

    /** 3D Tiles 水平面淹没裁切（借鉴 atglobe 63_tiles_flood） */
    tilesetFlood(layerId: string, _height: number, _bounds?: Bounds): number {
      const rec = getRecord(layerId);
      return applyClippingPlanes([rec], {
        layerId: rec.id,
        planes: [{ normal: [0, 0, -1], distance: 0 }],
        edgeVisible: true,
      });
    },
  };
}
