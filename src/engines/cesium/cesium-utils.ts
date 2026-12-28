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

/** 环的有向面积（平面近似），用于区分外环与内洞 */
function signedRingArea(ring: number[][]): number {
  let sum = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    sum += (a[0] ?? 0) * (b[1] ?? 0) - (b[0] ?? 0) * (a[1] ?? 0);
  }
  return sum / 2;
}

/**
 * 拆分 Polygon 的多个环：按绕向识别独立外环与内洞。
 * Shapefile 经 shpjs 解析后，多部件面常被表达为多个同向 ring 的单个 Polygon；
 * 若简单地把后续环全部当成 hole，会导致「多面变单面」。
 */
function splitPolygonParts(rings: number[][][]): Array<{ outer: number[][]; holes: number[][][] }> {
  const valid = rings.filter((r) => r && r.length >= 3);
  if (!valid.length) return [];
  const firstSign = Math.sign(signedRingArea(valid[0])) || 1;
  const parts: Array<{ outer: number[][]; holes: number[][][] }> = [{ outer: valid[0], holes: [] }];
  for (const ring of valid.slice(1)) {
    const sign = Math.sign(signedRingArea(ring)) || 1;
    if (sign === firstSign) parts.push({ outer: ring, holes: [] });
    else parts[parts.length - 1].holes.push(ring);
  }
  return parts;
}

function polygonToHierarchy(outer: number[][], holes: number[][][]): Cesium.PolygonHierarchy {
  const hierarchy = new Cesium.PolygonHierarchy(
    Cesium.Cartesian3.fromDegreesArray(degreesArrayToFlat(outer)),
  );
  if (holes.length) {
    hierarchy.holes = holes.map(
      (hole) => new Cesium.PolygonHierarchy(Cesium.Cartesian3.fromDegreesArray(degreesArrayToFlat(hole))),
    );
  }
  return hierarchy;
}

function entityStyle(feature: GeoJsonFeature | undefined, opts: GeoJsonToEntityOptions): {
  color: Cesium.Color;
  outline: Cesium.Color;
  width: number;
  height?: number;
  extrudedHeight?: number;
} {
  const props = (feature?.properties ?? {}) as Record<string, unknown>;
  const rawColor = props.color ?? props.fill ?? props.stroke ?? opts.color;
  const color = parseColor(rawColor, Cesium.Color.fromCssColorString('#3388ff'));
  const featureAlpha = typeof props['fill-opacity'] === 'number'
    ? Number(props['fill-opacity'])
    : typeof props.opacity === 'number' ? Number(props.opacity) : undefined;
  color.alpha = opts.opacity !== undefined
    ? Math.max(0, Math.min(1, (featureAlpha ?? 1) * opts.opacity))
    : featureAlpha ?? 0.75;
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
      case 'Polygon':
      case 'MultiPolygon': {
        const polygons: number[][][][] = geometry.type === 'Polygon'
          ? [(gc.coordinates ?? []) as number[][][]]
          : ((gc.coordinates ?? []) as number[][][][]);
        const partsPerPolygon = polygons.map(splitPolygonParts);
        const multiPart = partsPerPolygon.length > 1 || partsPerPolygon.some((p) => p.length > 1);
        partsPerPolygon.forEach((parts) => {
          for (const part of parts) {
            entities.push(new Cesium.Entity({
              ...base,
              id: multiPart ? `${baseId}-${entities.length}` : baseId,
              polygon: {
                hierarchy: polygonToHierarchy(part.outer, part.holes),
                material: st.color.withAlpha(st.color.alpha),
                outline: true,
                outlineColor: st.outline,
                outlineWidth: st.width,
                height: st.height,
                extrudedHeight: st.extrudedHeight,
                perPositionHeight: part.outer.some((c) => c.length > 2),
              },
            }));
          }
        });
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
