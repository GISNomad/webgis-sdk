/** Cesium MVT / PMTiles 像素拾取与单要素独立样式叠加 */

import * as Cesium from 'cesium';
import type { GeoJsonGeometry, LngLat, PickedFeature } from '../../types';
import { parseColor, toCartesian3 } from './cesium-utils';
import type { MvtVectorProviderExtension } from './cesium-mvt';

export interface MvtFeatureStyle {
  /** 描边 / 点色，默认 #ef4444 */
  color?: string;
  /** 面填充色，默认同 color */
  fill?: string;
  /** 面填充透明度，默认 0.3 */
  fillOpacity?: number;
  /** 线宽，默认 4 */
  width?: number;
  /** 点像素半径，默认 12 */
  pixelSize?: number;
}

export interface CesiumMvtPickDeps {
  viewer: Cesium.Viewer;
  getLayerRecords: () => readonly { id: string; visible: boolean; imagery?: Cesium.ImageryLayer | null }[];
  pickLngLat: (position: Cesium.Cartesian2) => LngLat | null;
  heightToZoom: (height: number) => number;
}

type ProviderWithPick = Cesium.ImageryProvider & Partial<MvtVectorProviderExtension>;

function toCartesians(coords: unknown): Cesium.Cartesian3[] {
  if (!Array.isArray(coords)) return [];
  const out: Cesium.Cartesian3[] = [];
  for (const c of coords) {
    if (Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number') {
      out.push(toCartesian3([c[0], c[1]], 0));
    }
  }
  return out;
}

export class CesiumMvtPickController {
  private styles = new Map<string, Cesium.Entity>();
  private seq = 0;

  constructor(private readonly deps: CesiumMvtPickDeps) {}

  private providerOf(layerId: string): MvtVectorProviderExtension | null {
    const rec = this.deps.getLayerRecords().find((r) => r.id === layerId);
    const provider = rec?.imagery?.imageryProvider as ProviderWithPick | undefined;
    return provider && typeof provider.pickAtLngLat === 'function' && typeof provider.getFeatureById === 'function'
      ? provider as MvtVectorProviderExtension
      : null;
  }

  /** 按屏幕像素拾取 MVT / PMTiles 要素，返回带 EPSG:4326 几何的 PickedFeature */
  async pickAt(
    pixel: number[],
    opts: { pixelTolerance?: number; layerIds?: readonly string[] } = {},
  ): Promise<PickedFeature | null> {
    if (pixel.length < 2) return null;
    const ll = this.deps.pickLngLat(new Cesium.Cartesian2(pixel[0], pixel[1]));
    if (!ll) return null;
    const height = this.deps.viewer.camera.positionCartographic?.height ?? 0;
    const zoom = this.deps.heightToZoom(Math.max(20, height));
    const allowed = opts.layerIds ? new Set(opts.layerIds.map(String)) : null;
    for (const rec of this.deps.getLayerRecords()) {
      if (rec.visible === false) continue;
      if (allowed && !allowed.has(rec.id)) continue;
      const provider = this.providerOf(rec.id);
      if (!provider) continue;
      try {
        const hit = await provider.pickAtLngLat(ll, zoom, { pixelTolerance: opts.pixelTolerance ?? 4 });
        if (!hit) continue;
        return {
          feature: {
            type: 'Feature',
            id: `${rec.id}:${hit.featureId}`,
            geometry: hit.geometry,
            properties: { ...hit.properties, sourceLayer: hit.sourceLayer },
          },
          layerId: rec.id,
          geometryType: hit.geometry?.type ?? 'Unknown',
          pixel: [pixel[0], pixel[1]],
        };
      } catch {
        // 单个图层取瓦片失败时继续检查其余图层
      }
    }
    return null;
  }

  /** 给单个 MVT 要素叠加独立样式；featureId 可带 layerId 前缀 */
  async setStyle(layerId: string, featureId: string, style: MvtFeatureStyle = {}): Promise<boolean> {
    const provider = this.providerOf(layerId);
    if (!provider) return false;
    const plainId = featureId.startsWith(`${layerId}:`) ? featureId.slice(layerId.length + 1) : featureId;
    const hit = await provider.getFeatureById(plainId);
    if (!hit?.geometry) return false;
    const key = `${layerId}::${plainId}`;
    this.removeEntity(key);
    const entity = this.buildStyleEntity(key, hit.geometry, style);
    this.styles.set(key, entity);
    return true;
  }

  clearStyle(layerId?: string, featureId?: string): void {
    for (const key of [...this.styles.keys()]) {
      const [l, f] = key.split('::');
      if (layerId && l !== layerId) continue;
      if (featureId) {
        const plain = featureId.startsWith(`${l}:`) ? featureId.slice(l.length + 1) : featureId;
        if (f !== plain) continue;
      }
      this.removeEntity(key);
    }
  }

  private removeEntity(key: string): void {
    const existing = this.styles.get(key);
    if (existing && !this.deps.viewer.isDestroyed()) this.deps.viewer.entities.remove(existing);
    this.styles.delete(key);
  }

  private buildStyleEntity(key: string, geometry: GeoJsonGeometry, style: MvtFeatureStyle): Cesium.Entity {
    const color = parseColor(style.color ?? '#ef4444');
    const fill = parseColor(style.fill ?? style.color ?? '#ef4444', color).withAlpha(style.fillOpacity ?? 0.3);
    const width = style.width ?? 4;
    const entity = this.deps.viewer.entities.add({ id: `wgs-mvt-style-${key}-${++this.seq}` });
    (entity as Cesium.Entity & { _wgsInternal?: boolean })._wgsInternal = true;

    if (geometry.type === 'Point' || geometry.type === 'MultiPoint') {
      const pts = toCartesians(geometry.type === 'Point' ? [geometry.coordinates] : geometry.coordinates);
      if (pts[0]) {
        entity.position = new Cesium.ConstantPositionProperty(pts[0]);
        entity.point = new Cesium.PointGraphics({
          pixelSize: style.pixelSize ?? 12,
          color,
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        });
      }
    } else if (geometry.type === 'LineString' || geometry.type === 'MultiLineString') {
      const groups: unknown[] = geometry.type === 'LineString'
        ? [geometry.coordinates]
        : Array.isArray(geometry.coordinates) ? geometry.coordinates : [];
      for (const group of groups) {
        const positions = toCartesians(group);
        if (positions.length >= 2) {
          entity.polyline = new Cesium.PolylineGraphics({
            positions,
            width,
            material: color,
          });
          break;
        }
      }
    } else if (geometry.type === 'Polygon') {
      const rings = Array.isArray(geometry.coordinates) ? geometry.coordinates : [];
      const outer = toCartesians(rings[0]);
      if (outer.length >= 3) {
        entity.polygon = new Cesium.PolygonGraphics({
          hierarchy: new Cesium.PolygonHierarchy(outer),
          material: fill,
          outline: true,
          outlineColor: color,
          outlineWidth: width,
        });
        const closed = [...outer, outer[0]];
        entity.polyline = new Cesium.PolylineGraphics({
          positions: closed,
          width,
          material: color,
          clampToGround: true,
        });
      }
    }
    return entity;
  }

  destroy(): void {
    for (const key of [...this.styles.keys()]) this.removeEntity(key);
  }
}
