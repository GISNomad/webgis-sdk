/** Cesium 数据与图层能力补齐：WKB / Shapefile / 自定义源 / 要素清理 / 样式规则 / 过滤 / 锁定 */

import * as Cesium from 'cesium';
import type {
  Bounds, CustomSourceDef, DataLayerOptions, GeoJsonFeature, LayerFilterExpr,
  ShapefileOptions, SimpleStyleSpec, StyleInput, StyleRuleFn,
} from '../../types';
import { SdkError } from '../../types/common';
import { evalNode } from '../../shared/style-resolver';
import { featureIntersects } from '../../shared/geometry-analysis';
import { entitiesToGeoJson, parseColor } from './cesium-utils';
import { resolveVectorData } from './cesium-data';
import type { CesiumEngine } from './cesium-engine';

function styleToColor(style: Record<string, unknown> | null | undefined): Cesium.Color | null {
  if (!style || typeof style !== 'object') return null;
  const raw = style.color ?? style.fill ?? style.circleColor ?? style.lineColor;
  if (raw === undefined || raw === null) return null;
  return parseColor(raw, Cesium.Color.fromCssColorString('#2563eb'));
}

function applyEntityStyle(entity: Cesium.Entity, style: Record<string, unknown> | null): void {
  const color = styleToColor(style);
  const width = Number(style?.lineWidth ?? style?.circleStrokeWidth ?? 0) || undefined;
  const radius = Number(style?.circleRadius ?? style?.pointSize ?? 0) || undefined;
  if (color) {
    if (entity.point) {
      entity.point.color = new Cesium.ConstantProperty(color);
      if (radius) entity.point.pixelSize = new Cesium.ConstantProperty(radius);
    }
    if (entity.polygon) entity.polygon.material = new Cesium.ColorMaterialProperty(color.withAlpha(0.6));
    if (entity.polyline) {
      entity.polyline.material = new Cesium.ColorMaterialProperty(color);
      if (width) entity.polyline.width = new Cesium.ConstantProperty(width);
    }
    if (entity.billboard?.color) entity.billboard.color = new Cesium.ConstantProperty(color);
  }
}

export function createCesiumDataFill(engine: CesiumEngine) {
  const layers = (engine as unknown as {
    layers: {
      get(id: string): import('./cesium-layers').CesiumLayerRecord | undefined;
      getAll(): import('./cesium-layers').CesiumLayerRecord[];
      remove(id: string): boolean;
      setVisible(id: string, v: boolean): void;
    };
    bus: { emit(e: string, p?: unknown): void };
  }).layers;
  const bus = (engine as unknown as { bus: { emit(e: string, p?: unknown): void } }).bus;

  const refreshLayer = (id: string): void => {
    const rec = layers.get(id);
    if (!rec?.dataSource) return;
    const ds = rec.dataSource;
    const zoom = (engine.getViewState().zoom ?? 0);
    for (const entity of ds.entities.values) {
      const props = (entity.properties?.getValue(Cesium.JulianDate.now()) ?? {}) as Record<string, unknown>;
      const feature: GeoJsonFeature = {
        type: 'Feature',
        id: entity.id,
        properties: props,
        geometry: { type: 'Point', coordinates: [0, 0] },
      };
      let visible = rec.visible !== false;
      if (rec.filter) {
        visible = typeof rec.filter === 'function'
          ? rec.filter(props, feature)
          : Boolean(evalNode<boolean>(rec.filter as never, feature, zoom));
      }
      if (visible && rec.extent) {
        const geo = entitiesToGeoJson([entity]);
        visible = geo.features.some((f) => f.geometry && featureIntersects(f as unknown as GeoJsonFeature, {
          type: 'Polygon', coordinates: [[
            [rec.extent![0], rec.extent![1]], [rec.extent![2], rec.extent![1]],
            [rec.extent![2], rec.extent![3]], [rec.extent![0], rec.extent![3]],
            [rec.extent![0], rec.extent![1]],
          ]],
        }));
      }
      if (typeof rec.minZoom === 'number' && zoom < rec.minZoom) visible = false;
      if (typeof rec.maxZoom === 'number' && zoom > rec.maxZoom) visible = false;
      entity.show = visible;
      if (typeof rec.style === 'function') {
        applyEntityStyle(entity, (rec.style as StyleRuleFn)(feature) as Record<string, unknown>);
      } else if (rec.style) {
        applyEntityStyle(entity, rec.style as Record<string, unknown>);
      }
    }
  };

  return {
    addWkb(buffer: ArrayBuffer | Uint8Array | string, opts: DataLayerOptions = {}) {
      return engine.addLayer({ ...(opts as unknown as Record<string, unknown>), type: 'wkb', data: buffer } as never);
    },
    async addShapefile(zip: ArrayBuffer | Uint8Array | string, opts: ShapefileOptions = {}) {
      const handle = engine.addLayer({ ...(opts as unknown as Record<string, unknown>), type: 'shapefile', data: zip } as never);
      return Promise.resolve(handle);
    },
    async addCustomSource(sourceDef: CustomSourceDef, opts: DataLayerOptions = {}) {
      const def: Parameters<CesiumEngine['addLayer']>[0] = {
        ...(opts as unknown as Record<string, unknown>),
        type: 'custom',
        url: sourceDef.url,
        params: sourceDef.params,
        source: sourceDef.source,
      } as never;
      if (sourceDef.url || sourceDef.source) {
        try {
          const fc = await resolveVectorData(def);
          return engine.addGeoJSON(fc, { ...(opts as unknown as Record<string, unknown>) });
        } catch {
          // 非 GeoJSON 自定义源按原始 def 交给图层管理器处理
        }
      }
      return engine.addLayer(def);
    },
    removeFeature(id: string, layerId?: string): boolean {
      let removed = false;
      for (const rec of layers.getAll()) {
        if (layerId && rec.id !== layerId) continue;
        if (!rec.dataSource) continue;
        const entity = rec.dataSource.entities.getById(id);
        if (entity) {
          rec.dataSource.entities.remove(entity);
          removed = true;
        }
      }
      if (removed) bus.emit('feature:remove', { id, layerId });
      return removed;
    },
    clearData(kind?: string): number {
      let count = 0;
      for (const rec of [...layers.getAll()]) {
        if (rec.basemap || rec.kind === 'imagery' || rec.kind === 'terrain' || rec.kind === 'tileset' || rec.kind === 'i3s') continue;
        if (kind && rec.type !== kind) continue;
        if (layers.remove(rec.id)) count++;
      }
      bus.emit('layer:change', { action: 'clear', count });
      return count;
    },
    setFeatureStyle(layerId: string, featureId: string, style: StyleInput | StyleRuleFn | null): void {
      const rec = layers.get(layerId);
      if (!rec?.dataSource) throw new SdkError('INVALID_CONFIG', `矢量图层不存在：${layerId}`);
      const entity = rec.dataSource.entities.getById(featureId);
      if (!entity) return;
      const resolved = typeof style === 'function'
        ? style({ type: 'Feature', id: featureId, properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } })
        : style as SimpleStyleSpec | null;
      applyEntityStyle(entity, resolved as Record<string, unknown> | null);
      bus.emit('layer:change', { id: layerId, action: 'featureStyle', featureId });
    },
    setStyleByRule(layerId: string, ruleFn: StyleRuleFn): void {
      const rec = layers.get(layerId);
      if (!rec) throw new SdkError('INVALID_CONFIG', `图层不存在：${layerId}`);
      rec.style = ruleFn;
      refreshLayer(layerId);
      bus.emit('layer:change', { id: layerId, action: 'styleRule' });
    },
    setLayerFilter(id: string, filterExpr: LayerFilterExpr | null): void {
      const rec = layers.get(id);
      if (!rec) throw new SdkError('INVALID_CONFIG', `图层不存在：${id}`);
      rec.filter = filterExpr ?? undefined;
      refreshLayer(id);
      bus.emit('layer:change', { id, action: 'filter' });
    },
    setLayerMinMaxZoom(id: string, min: number, max: number): void {
      const rec = layers.get(id);
      if (!rec) throw new SdkError('INVALID_CONFIG', `图层不存在：${id}`);
      rec.minZoom = min;
      rec.maxZoom = max;
      // Cesium ImageryLayer 无整数字号上下限属性，通过相机缩放过滤控制
      refreshLayer(id);
      bus.emit('layer:change', { id, action: 'minMaxZoom', min, max });
    },
    setLayerExtent(id: string, bounds: Bounds | null): void {
      const rec = layers.get(id);
      if (!rec) throw new SdkError('INVALID_CONFIG', `图层不存在：${id}`);
      rec.extent = bounds;
      refreshLayer(id);
      bus.emit('layer:change', { id, action: 'extent', bounds });
    },
    lockLayer(id: string): void {
      const rec = layers.get(id);
      if (!rec) throw new SdkError('INVALID_CONFIG', `图层不存在：${id}`);
      rec.locked = true;
      bus.emit('layer:lock', { id });
      bus.emit('layer:change', { id, action: 'lock' });
    },
    unlockLayer(id: string): void {
      const rec = layers.get(id);
      if (!rec) throw new SdkError('INVALID_CONFIG', `图层不存在：${id}`);
      rec.locked = false;
      bus.emit('layer:unlock', { id });
      bus.emit('layer:change', { id, action: 'unlock' });
    },
  };
}
