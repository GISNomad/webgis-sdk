/** Cesium 顶点编辑与吸附纯几何逻辑（EPSG:4326 + 屏幕像素，零 WebGL 依赖） */

import type { GeoJsonFeature, GeoJsonGeometry, LngLat } from '../../types';

export type EditableGeometry = NonNullable<GeoJsonGeometry>;
export type ScreenProjector = (lngLat: LngLat) => [number, number] | null;

function asPairs(value: unknown): LngLat[] {
  if (!Array.isArray(value)) return [];
  const out: LngLat[] = [];
  for (const item of value) {
    if (Array.isArray(item) && typeof item[0] === 'number' && typeof item[1] === 'number') {
      out.push([item[0], item[1]]);
    }
  }
  return out;
}

function samePoint(a: LngLat, b: LngLat): boolean {
  return Math.abs(a[0] - b[0]) < 1e-10 && Math.abs(a[1] - b[1]) < 1e-10;
}

/** 提取可拖拽顶点；Polygon 取外环并去掉闭合重复末点 */
export function getEditableVertices(geometry: EditableGeometry | null | undefined): LngLat[] {
  if (!geometry) return [];
  if (geometry.type === 'Point') return asPairs([geometry.coordinates]);
  if (geometry.type === 'LineString' || geometry.type === 'MultiPoint') return asPairs(geometry.coordinates);
  if (geometry.type === 'Polygon') {
    const rings = Array.isArray(geometry.coordinates) ? geometry.coordinates : [];
    const pts = asPairs(rings[0]);
    if (pts.length > 1 && samePoint(pts[0], pts[pts.length - 1])) pts.pop();
    return pts;
  }
  if (geometry.type === 'MultiLineString') return (Array.isArray(geometry.coordinates) ? geometry.coordinates : []).flatMap(asPairs);
  return [];
}

/** 按顶点重组几何，Polygon 自动闭合外环 */
export function setEditableVertices(geometry: EditableGeometry, vertices: readonly LngLat[]): EditableGeometry {
  const pts = vertices.map((v) => [v[0], v[1]]);
  if (geometry.type === 'Point') {
    return { type: 'Point', coordinates: pts[0] ?? [0, 0] };
  }
  if (geometry.type === 'LineString' || geometry.type === 'MultiPoint') {
    return { ...geometry, coordinates: pts };
  }
  if (geometry.type === 'Polygon') {
    const ring = pts.length ? [...pts, [pts[0][0], pts[0][1]]] : [];
    return { ...geometry, coordinates: [ring] };
  }
  if (geometry.type === 'MultiLineString') {
    return { ...geometry, coordinates: pts.length ? [pts] : [] };
  }
  return geometry;
}

/** 拖动单个顶点 */
export function moveVertex(geometry: EditableGeometry, index: number, delta: LngLat): EditableGeometry {
  const pts = getEditableVertices(geometry);
  if (index < 0 || index >= pts.length) return geometry;
  pts[index] = [pts[index][0] + delta[0], pts[index][1] + delta[1]];
  return setEditableVertices(geometry, pts);
}

/** 整体平移几何 */
export function translateGeometry(geometry: EditableGeometry, delta: LngLat): EditableGeometry {
  return setEditableVertices(geometry, getEditableVertices(geometry).map((p) => [p[0] + delta[0], p[1] + delta[1]]));
}

/** 双击删除顶点；点最少 1 个、线最少 2 个、面最少 3 个，不足时返回 null */
export function removeVertex(geometry: EditableGeometry, index: number): EditableGeometry | null {
  const pts = getEditableVertices(geometry);
  if (index < 0 || index >= pts.length) return null;
  const min = geometry.type === 'Polygon' ? 3 : geometry.type === 'Point' ? 1 : 2;
  if (pts.length <= min) return null;
  pts.splice(index, 1);
  return setEditableVertices(geometry, pts);
}

function nearestVertexPixel(
  pixel: [number, number],
  vertices: readonly LngLat[],
  toPixel: ScreenProjector,
): { index: number; distance: number } | null {
  let best: { index: number; distance: number } | null = null;
  for (let i = 0; i < vertices.length; i++) {
    const p = toPixel(vertices[i]);
    if (!p) continue;
    const d = Math.hypot(p[0] - pixel[0], p[1] - pixel[1]);
    if (!best || d < best.distance) best = { index: i, distance: d };
  }
  return best;
}

/** 屏幕像素命中最近的可编辑顶点，超出容差返回 -1 */
export function findNearestVertexIndex(
  pixel: [number, number],
  vertices: readonly LngLat[],
  toPixel: ScreenProjector,
  tolerance = 14,
): number {
  const hit = nearestVertexPixel(pixel, vertices, toPixel);
  return hit && hit.distance <= tolerance ? hit.index : -1;
}

export interface SnapCandidate {
  featureId: string;
  vertices: LngLat[];
  closed?: boolean;
}

export interface SnapResult {
  lngLat: LngLat;
  type: 'vertex' | 'edge';
  featureId: string;
  pixel: [number, number];
}

/** 在候选要素的顶点/边上寻找屏幕容差内最近捕捉点，返回 EPSG:4326 坐标 */
export function findSnapPoint(
  pixel: [number, number],
  candidates: readonly SnapCandidate[],
  toPixel: ScreenProjector,
  opts: { pixelTolerance?: number; type?: 'vertex' | 'edge' | 'vertex,edge' } = {},
): SnapResult | null {
  const tolerance = opts.pixelTolerance ?? 10;
  const snapType = opts.type ?? 'vertex,edge';
  const useVertex = snapType !== 'edge';
  const useEdge = snapType !== 'vertex';
  let best: SnapResult | null = null;
  let bestDist = tolerance;
  let vertexHit: SnapResult | null = null;
  let vertexDist = tolerance;

  for (const cand of candidates) {
    const pts = cand.vertices;
    const projected = pts.map(toPixel);
    const count = cand.closed && pts.length > 2 ? pts.length : pts.length - 1;
    if (useVertex) {
      const hitVertex = nearestVertexPixel(pixel, pts, toPixel);
      if (hitVertex && hitVertex.distance <= vertexDist && projected[hitVertex.index]) {
        vertexDist = hitVertex.distance;
        vertexHit = {
          lngLat: pts[hitVertex.index],
          type: 'vertex',
          featureId: cand.featureId,
          pixel: projected[hitVertex.index]!,
        };
      }
    }
    if (!useEdge) continue;
    for (let i = 0; i < count; i++) {
      const a = projected[i];
      const b = projected[(i + 1) % projected.length];
      if (!a || !b) continue;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((pixel[0] - a[0]) * dx + (pixel[1] - a[1]) * dy) / len2)) : 0;
      const q: [number, number] = [a[0] + dx * t, a[1] + dy * t];
      const dist = Math.hypot(q[0] - pixel[0], q[1] - pixel[1]);
      // 顶点优先：同等距离下不覆盖 vertex 结果
      if (dist < bestDist) {
        bestDist = dist;
        best = {
          lngLat: [pts[i][0] + (pts[(i + 1) % pts.length][0] - pts[i][0]) * t,
            pts[i][1] + (pts[(i + 1) % pts.length][1] - pts[i][1]) * t],
          type: 'edge',
          featureId: cand.featureId,
          pixel: q,
        };
      }
    }
  }
  // 顶点吸附优先于边插值
  return vertexHit ?? best;
}

/** 从 Entity 反导出的 GeoJSON Feature 中提取可编辑要素 */
export function editableFeatureFromGeoJson(feature: GeoJsonFeature | null | undefined): GeoJsonFeature | null {
  if (!feature?.geometry || !['Point', 'LineString', 'Polygon', 'MultiPoint', 'MultiLineString'].includes(feature.geometry.type)) {
    return null;
  }
  return feature;
}
