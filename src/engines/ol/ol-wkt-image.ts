/**
 * WKT 快视图贴图 · OpenLayers 实现
 * - 任意 WKT 几何（矩形 / 斜四边形 / 不规则多边形 / 线 / 点）解析为外包框
 * - 图片按 extent→pixel 精确映射拉伸铺满 WKT 范围，不受原图宽高比或视口尺寸影响
 * - 可选按 WKT 轮廓裁切、旋转、轮廓线与自动定位
 */

import type Geometry from 'ol/geom/Geometry';
import WKT from 'ol/format/WKT';
import { SdkError, type Bounds } from '../../types';

export interface ParsedWkt {
  /** EPSG:4326 几何 */
  geometry: Geometry;
  /** EPSG:3857 几何（视图投影） */
  geometry3857: Geometry;
  /** EPSG:4326 外包框 */
  bounds: Bounds;
  /** EPSG:3857 外包框 */
  extent3857: [number, number, number, number];
}

/** 为退化几何（点 / 水平线 / 垂直线）补足最小范围，避免除零 */
function expandDegenerate(extent: [number, number, number, number]): [number, number, number, number] {
  let [minX, minY, maxX, maxY] = extent;
  const pad = 0.0005;
  if (maxX - minX < 1e-9) { minX -= pad; maxX += pad; }
  if (maxY - minY < 1e-9) { minY -= pad; maxY += pad; }
  return [minX, minY, maxX, maxY];
}

/** 解析 WKT 字符串，返回 4326 与 3857 几何及外包框 */
export function parseWktGeometry(wkt: string, dataProjection = 'EPSG:4326'): ParsedWkt {
  if (!wkt || typeof wkt !== 'string' || !wkt.trim()) {
    throw new SdkError('INVALID_CONFIG', 'WKT 字符串不能为空');
  }
  let geometry: Geometry;
  try {
    geometry = new WKT().readGeometry(wkt.trim(), { dataProjection, featureProjection: dataProjection });
  } catch (err) {
    throw new SdkError('INVALID_CONFIG', `WKT 解析失败：${(err as Error)?.message ?? String(err)}`, { cause: err });
  }
  const geom4326 = geometry.clone();
  if (dataProjection.toUpperCase() !== 'EPSG:4326') geom4326.transform(dataProjection, 'EPSG:4326');
  const raw = geom4326.getExtent();
  if (!raw || raw.length !== 4 || !raw.every(Number.isFinite)) {
    throw new SdkError('INVALID_CONFIG', 'WKT 几何为空或无法计算范围');
  }
  const bounds = expandDegenerate([raw[0], raw[1], raw[2], raw[3]]);
  const geometry3857 = geom4326.clone().transform('EPSG:4326', 'EPSG:3857');
  const raw3857 = geometry3857.getExtent();
  const extent3857 = expandDegenerate([raw3857[0], raw3857[1], raw3857[2], raw3857[3]]);
  return { geometry: geom4326, geometry3857, bounds, extent3857 };
}

/** 视图 extent 中的坐标映射到 canvas 像素坐标（左上角原点） */
export function extentToPixel(
  extent: readonly [number, number, number, number],
  size: readonly [number, number],
  pixelRatio: number,
  coord: readonly [number, number],
): [number, number] {
  const w = extent[2] - extent[0] || 1;
  const h = extent[3] - extent[1] || 1;
  return [
    ((coord[0] - extent[0]) / w) * size[0] * pixelRatio,
    ((extent[3] - coord[1]) / h) * size[1] * pixelRatio,
  ];
}

/** 目标地理范围映射到 canvas 像素矩形 */
export function extentRectToPixel(
  extent: readonly [number, number, number, number],
  size: readonly [number, number],
  pixelRatio: number,
  target: readonly [number, number, number, number],
): { x: number; y: number; w: number; h: number } {
  const [x1, y1] = extentToPixel(extent, size, pixelRatio, [target[0], target[3]]);
  const [x2, y2] = extentToPixel(extent, size, pixelRatio, [target[2], target[1]]);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** 在 canvas 上描出 WKT 几何路径（供 clip / outline 使用） */
export function traceGeometryPath(
  ctx: CanvasRenderingContext2D,
  geometry: Geometry,
  extent: readonly [number, number, number, number],
  size: readonly [number, number],
  pixelRatio: number,
): void {
  const type = geometry.getType();
  if (type === 'GeometryCollection') {
    const parts = (geometry as unknown as { getGeometries(): Geometry[] }).getGeometries();
    for (const part of parts) traceGeometryPath(ctx, part, extent, size, pixelRatio);
    return;
  }
  if (type === 'Polygon' || type === 'MultiPolygon') {
    const polygons = type === 'Polygon'
      ? [(geometry as unknown as { getCoordinates(): number[][][] }).getCoordinates()]
      : (geometry as unknown as { getCoordinates(): number[][][][] }).getCoordinates();
    for (const rings of polygons) {
      for (const ring of rings) {
        ring.forEach((coord, i) => {
          const [x, y] = extentToPixel(extent, size, pixelRatio, coord as [number, number]);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      }
    }
    return;
  }
  if (type === 'LineString' || type === 'MultiLineString') {
    const lines = type === 'LineString'
      ? [(geometry as unknown as { getCoordinates(): number[][] }).getCoordinates()]
      : (geometry as unknown as { getCoordinates(): number[][][] }).getCoordinates();
    for (const line of lines) {
      line.forEach((coord, i) => {
        const [x, y] = extentToPixel(extent, size, pixelRatio, coord as [number, number]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
    }
    return;
  }
  if (type === 'Point' || type === 'MultiPoint') {
    const points = type === 'Point'
      ? [(geometry as unknown as { getCoordinates(): number[] }).getCoordinates()]
      : (geometry as unknown as { getCoordinates(): number[][] }).getCoordinates();
    for (const coord of points) {
      const [x, y] = extentToPixel(extent, size, pixelRatio, coord as [number, number]);
      ctx.moveTo(x + 1, y);
      ctx.arc(x, y, 1, 0, Math.PI * 2);
    }
  }
}

/** 可裁切的几何类型（面 / 多点 / 集合） */
export function isClipCapable(type: string): boolean {
  return type === 'Polygon' || type === 'MultiPolygon' || type === 'GeometryCollection';
}
