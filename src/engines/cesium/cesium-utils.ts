/** Cesium 引擎公共工具：坐标、颜色、事件总线、GeoJSON → Entity */

import * as Cesium from 'cesium';
import type { Bounds, EventHandler, GeoJsonFeature, GeoJsonGeometry, LngLat } from '../../types';

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function toCartesian3(lngLat: LngLat, height = 0): Cesium.Cartesian3 {
  return Cesium.Cartesian3.fromDegrees(lngLat[0], lngLat[1], height);
}

export function toCartographic(lngLat: LngLat, height = 0): Cesium.Cartographic {
  return Cesium.Cartographic.fromDegrees(lngLat[0], lngLat[1], height);
}

export function fromCartesian3(pos: Cesium.Cartesian3): { lng: number; lat: number; height: number } {
  const c = Cesium.Cartographic.fromCartesian(pos);
  return {
    lng: toDegrees(c.longitude),
    lat: toDegrees(c.latitude),
    height: c.height,
  };
}

export function boundsToRectangle(bounds: Bounds): Cesium.Rectangle {
  return Cesium.Rectangle.fromDegrees(bounds[0], bounds[1], bounds[2], bounds[3]);
}

export function rectangleToBounds(rect: Cesium.Rectangle): Bounds {
  return [
    toDegrees(rect.west),
    toDegrees(rect.south),
    toDegrees(rect.east),
    toDegrees(rect.north),
  ];
}

export function parseColor(input: unknown, fallback: Cesium.Color = Cesium.Color.WHITE): Cesium.Color {
  if (input instanceof Cesium.Color) return input;
  if (typeof input === 'string' && input.trim()) {
    try {
      return Cesium.Color.fromCssColorString(input.trim());
    } catch {
      const named = (Cesium.Color as unknown as Record<string, unknown>)[input.trim().toUpperCase()];
      if (named instanceof Cesium.Color) return named;
    }
  }
  if (Array.isArray(input) && input.length >= 3) {
    const [r, g, b, a] = input;
    return new Cesium.Color(
      Number(r) / 255, Number(g) / 255, Number(b) / 255,
      a === undefined ? 1 : Number(a) > 1 ? Number(a) / 255 : Number(a),
    );
  }
  return fallback;
}

export function toHex(color: Cesium.Color): string {
  return color.toCssColorString();
}

export class EventBus {
  private handlers = new Map<string, Set<EventHandler>>();

  on(event: string, cb: EventHandler): void {
    let set = this.handlers.get(event);
    if (!set) { set = new Set(); this.handlers.set(event, set); }
    set.add(cb);
  }

  off(event: string, cb: EventHandler): void {
    this.handlers.get(event)?.delete(cb);
  }

  emit(event: string, payload?: unknown): void {
    for (const cb of Array.from(this.handlers.get(event) ?? [])) cb(payload);
  }

  clear(): void {
    this.handlers.clear();
  }
}

export interface GeoJsonToEntityOptions {
  idPrefix?: string;
  color?: string;
  opacity?: number;
  width?: number;
  height?: number;
  extrudedHeight?: number;
  clampToGround?: boolean;
  show?: boolean;
  style?: Record<string, unknown>;
}

function degreesArrayToFlat(ring: number[][]): number[] {
  const out: number[] = [];
  for (const c of ring) {
    out.push(Number(c[0]) || 0, Number(c[1]) || 0);
  }
  return out;
}

function polygonToHierarchy(rings: number[][][]): Cesium.PolygonHierarchy {
  const outer = new Cesium.PolygonHierarchy(
    Cesium.Cartesian3.fromDegreesArray(degreesArrayToFlat(rings[0] ?? [])),
  );
  if (rings.length > 1) {
    outer.holes = rings.slice(1).map(
      (hole) => new Cesium.PolygonHierarchy(Cesium.Cartesian3.fromDegreesArray(degreesArrayToFlat(hole))),
    );
  }
  return outer;
}

function entityStyle(feature: GeoJsonFeature | undefined, opts: GeoJsonToEntityOptions): {
  color: Cesium.Color;
  outline: Cesium.Color;
  width: number;
  height?: number;
  extrudedHeight?: number;
} {
  const props = (feature?.properties ?? {}) as Record<string, unknown>;
  const rawColor = props.color ?? props.stroke ?? props.fill ?? opts.color;
  const color = parseColor(rawColor, Cesium.Color.fromCssColorString('#3388ff'));
  color.alpha = opts.opacity ?? (typeof props['fill-opacity'] === 'number' ? props['fill-opacity'] : 0.75);
  const outline = parseColor(props.stroke ?? opts.color ?? '#1d4ed8', Cesium.Color.fromCssColorString('#1d4ed8'));
  const width = Number(props['stroke-width'] ?? opts.width ?? 2);
  const height = Number(props.height ?? opts.height ?? 0) || undefined;
  const extrudedHeight = Number(props.extrudedHeight ?? props.extruded_height ?? opts.extrudedHeight ?? 0) || undefined;
  return { color, outline, width, height, extrudedHeight };
}

/** 将 GeoJSON Feature / FeatureCollection / Geometry 转为 Cesium Entity 数组 */
export function geoJsonToEntities(
  input: unknown,
  opts: GeoJsonToEntityOptions = {},
): Cesium.Entity[] {
  let features: GeoJsonFeature[] = [];
  const obj = input as Record<string, unknown> | null;
  if (!obj || typeof obj !== 'object') return [];
  if (obj.type === 'FeatureCollection') {
    features = ((obj.features ?? []) as GeoJsonFeature[]).filter(Boolean);
  } else if (obj.type === 'Feature') {
    features = [obj as unknown as GeoJsonFeature];
  } else if (typeof obj.type === 'string' && 'coordinates' in obj) {
    features = [{ type: 'Feature', geometry: obj as unknown as GeoJsonGeometry, properties: {} }];
  } else if (obj.type === 'GeometryCollection') {
    features = [{ type: 'Feature', geometry: obj as unknown as GeoJsonGeometry, properties: {} }];
  }

  const prefix = opts.idPrefix ?? 'feature';
  let seq = 0;
  const entities: Cesium.Entity[] = [];

  const addGeometry = (geometry: GeoJsonGeometry | null | undefined, feature: GeoJsonFeature): void => {
    if (!geometry) return;
    const st = entityStyle(feature, opts);
    const props = (feature.properties ?? {}) as Record<string, unknown>;
    const gc = geometry as unknown as { coordinates?: unknown; geometries?: GeoJsonGeometry[] };
    const baseId = String(feature.id ?? `${prefix}-${++seq}`);
    const base: Cesium.Entity.ConstructorOptions = {
      id: baseId,
      show: opts.show !== false,
      properties: new Cesium.PropertyBag(props),
    };

    switch (geometry.type) {
      case 'Point': {
        const c = gc.coordinates as number[] | undefined;
        if (!c || c.length < 2) return;
        entities.push(new Cesium.Entity({
          ...base,
          position: toCartesian3([c[0], c[1]], st.height),
          point: {
            pixelSize: Number(props['pointSize'] ?? 10),
            color: st.color,
            outlineColor: st.outline,
            outlineWidth: 1,
          },
          label: props.name || props.label
            ? {
                text: String(props.name ?? props.label),
                font: '12px sans-serif',
                fillColor: st.outline,
                showBackground: true,
                pixelOffset: new Cesium.Cartesian2(0, -14),
              }
            : undefined,
        }));
        break;
      }
      case 'MultiPoint': {
        for (const c of ((gc.coordinates ?? []) as number[][])) {
          if (c.length < 2) continue;
          entities.push(new Cesium.Entity({
            ...base,
            id: `${baseId}-${entities.length}`,
            position: toCartesian3([c[0], c[1]], st.height),
            point: { pixelSize: Number(props['pointSize'] ?? 10), color: st.color },
          }));
        }
        break;
      }
      case 'LineString': {
        const coords = (gc.coordinates ?? []) as number[][];
        if (coords.length < 2) return;
        entities.push(new Cesium.Entity({
          ...base,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArrayHeights(
              coords.flatMap((c) => [c[0], c[1], c[2] ?? st.height ?? 0]),
            ),
            width: st.width,
            material: st.color,
            clampToGround: opts.clampToGround !== false,
          },
        }));
        break;
      }
      case 'MultiLineString': {
        for (const line of ((gc.coordinates ?? []) as number[][][])) {
          if (line.length < 2) continue;
          entities.push(new Cesium.Entity({
            ...base,
            id: `${baseId}-${entities.length}`,
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArrayHeights(
                line.flatMap((c) => [c[0], c[1], c[2] ?? st.height ?? 0]),
              ),
              width: st.width,
              material: st.color,
              clampToGround: opts.clampToGround !== false,
            },
          }));
        }
        break;
      }
      case 'Polygon': {
        const rings = (gc.coordinates ?? []) as number[][][];
        if (!rings.length || !rings[0]?.length) return;
        entities.push(new Cesium.Entity({
          ...base,
          polygon: {
            hierarchy: polygonToHierarchy(rings),
            material: st.color.withAlpha(st.color.alpha),
            outline: Boolean(props.stroke ?? opts.color),
            outlineColor: st.outline,
            outlineWidth: st.width,
            height: st.height,
            extrudedHeight: st.extrudedHeight,
            perPositionHeight: rings[0].some((c) => c.length > 2),
          },
        }));
        break;
      }
      case 'MultiPolygon': {
        for (const poly of ((gc.coordinates ?? []) as number[][][][])) {
          if (!poly?.length || !poly[0]?.length) continue;
          entities.push(new Cesium.Entity({
            ...base,
            id: `${baseId}-${entities.length}`,
            polygon: {
              hierarchy: polygonToHierarchy(poly),
              material: st.color.withAlpha(st.color.alpha),
              outline: true,
              outlineColor: st.outline,
              height: st.height,
              extrudedHeight: st.extrudedHeight,
            },
          }));
        }
        break;
      }
      case 'GeometryCollection': {
        for (const g of gc.geometries ?? []) addGeometry(g, feature);
        break;
      }
    }
  };

  for (const f of features) addGeometry(f.geometry, f);
  return entities;
}

/** 从实体集合导出 GeoJSON FeatureCollection */
export function entitiesToGeoJson(
  entities: readonly Cesium.Entity[],
): { type: 'FeatureCollection'; features: Array<Record<string, unknown>> } {
  const features: Array<Record<string, unknown>> = [];
  for (const e of entities) {
    const properties: Record<string, unknown> = {};
    if (e.properties instanceof Cesium.PropertyBag) {
      const raw = e.properties.getValue(Cesium.JulianDate.now()) as Record<string, unknown> | undefined;
      if (raw && typeof raw === 'object') Object.assign(properties, raw);
    }
    const base = { id: e.id, properties };
    if (e.position) {
      const c = e.position.getValue(Cesium.JulianDate.now());
      if (c) {
        const ll = fromCartesian3(c);
        features.push({ ...base, geometry: { type: 'Point', coordinates: [ll.lng, ll.lat, ll.height] } });
      }
    } else if (e.polyline?.positions) {
      const pos = e.polyline.positions.getValue(Cesium.JulianDate.now()) as Cesium.Cartesian3[] | undefined;
      if (pos?.length) {
        features.push({
          ...base,
          geometry: { type: 'LineString', coordinates: pos.map((p) => {
            const ll = fromCartesian3(p);
            return [ll.lng, ll.lat, ll.height];
          }) },
        });
      }
    } else if (e.polygon?.hierarchy) {
      const h = e.polygon.hierarchy.getValue(Cesium.JulianDate.now()) as Cesium.PolygonHierarchy | undefined;
      const outer = h?.positions?.map((p) => {
        const ll = fromCartesian3(p);
        return [ll.lng, ll.lat];
      });
      if (outer?.length) features.push({ ...base, geometry: { type: 'Polygon', coordinates: [outer] } });
    }
  }
  return { type: 'FeatureCollection', features };
}
