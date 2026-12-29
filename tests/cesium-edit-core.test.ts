/** Cesium 顶点编辑与吸附纯逻辑单测（无需 WebGL） */

import { describe, expect, it } from 'vitest';
import {
  findNearestVertexIndex, findSnapPoint, getEditableVertices,
  moveVertex, removeVertex, setEditableVertices, translateGeometry,
} from '../src/engines/cesium/cesium-edit-core';
import type { LngLat } from '../src/types';

const polygon = {
  type: 'Polygon' as const,
  coordinates: [[[116, 39], [117, 39], [117, 40], [116, 40], [116, 39]]],
};
const line = { type: 'LineString' as const, coordinates: [[116, 39], [117, 39], [117, 40]] };

/** 简单局部投影：1 度 ≈ 100 px，用于纯逻辑测试 */
const toPixel = (p: LngLat): [number, number] => [(p[0] - 116) * 100, (40 - p[1]) * 100];

describe('Cesium 顶点编辑纯逻辑', () => {
  it('提取顶点时去掉 Polygon 闭合末点，写回时自动闭合', () => {
    expect(getEditableVertices(polygon)).toEqual([[116, 39], [117, 39], [117, 40], [116, 40]]);
    expect(setEditableVertices(polygon, [[116, 39], [117, 39], [117, 40]])).toEqual({
      type: 'Polygon',
      coordinates: [[[116, 39], [117, 39], [117, 40], [116, 39]]],
    });
    expect(getEditableVertices({ type: 'Point', coordinates: [116.4, 39.9] })).toEqual([[116.4, 39.9]]);
  });

  it('移动顶点与整体平移均保持几何闭合', () => {
    const moved = moveVertex(polygon, 1, [0.1, 0.2]);
    expect(getEditableVertices(moved)[1]).toEqual([117.1, 39.2]);
    expect((moved.coordinates as number[][][])[0].at(-1)).toEqual([116, 39]);

    const shifted = translateGeometry(line, [-0.2, 0.1]);
    expect(shifted.coordinates).toEqual([[115.8, 39.1], [116.8, 39.1], [116.8, 40.1]]);
  });

  it('删点受最小顶点数保护', () => {
    expect(removeVertex(polygon, 0)?.coordinates).toEqual([[[117, 39], [117, 40], [116, 40], [117, 39]]]);
    expect(removeVertex(polygon, 5)).toBeNull();
    expect(removeVertex({ type: 'Polygon', coordinates: [[[116, 39], [117, 39], [117, 40], [116, 39]]] }, 0)).toBeNull();
    expect(removeVertex(line, 1)).toEqual({ type: 'LineString', coordinates: [[116, 39], [117, 40]] });
    expect(removeVertex({ type: 'LineString', coordinates: [[116, 39], [117, 40]] }, 0)).toBeNull();
  });

  it('按像素容差命中最近可编辑顶点', () => {
    const pts = getEditableVertices(polygon);
    expect(findNearestVertexIndex([103, 102], pts, toPixel, 8)).toBe(1);
    expect(findNearestVertexIndex([50, 50], pts, toPixel, 8)).toBe(-1);
  });
});

describe('Cesium 顶点/边吸附纯逻辑', () => {
  const candidates = [
    { featureId: 'f1', vertices: getEditableVertices(polygon) as LngLat[], closed: true },
  ];

  it('顶点吸附优先于边插值并返回精确坐标', () => {
    const hit = findSnapPoint([102, 99], candidates, toPixel, { pixelTolerance: 10 });
    expect(hit?.type).toBe('vertex');
    expect(hit?.featureId).toBe('f1');
    expect(hit?.lngLat).toEqual([117, 39]);
  });

  it('边上任意点按投影比例插值经纬度', () => {
    const hit = findSnapPoint([50, 3], candidates, toPixel, { pixelTolerance: 8, type: 'edge' });
    expect(hit?.type).toBe('edge');
    expect(hit?.lngLat[0]).toBeCloseTo(116.5, 5);
    expect(hit?.lngLat[1]).toBeCloseTo(40, 5);
  });

  it('受 type 与容差限制，无命中返回 null', () => {
    expect(findSnapPoint([50, 3], candidates, toPixel, { pixelTolerance: 8, type: 'vertex' })).toBeNull();
    expect(findSnapPoint([300, 300], candidates, toPixel, { pixelTolerance: 8 })).toBeNull();
  });
});
