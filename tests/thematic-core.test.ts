import { describe, expect, it } from 'vitest';
import {
  classifyValues,
  computeGridStat,
  computeHexbin,
  computeIsolines,
  parseThematicPoints,
} from '../src/shared/thematic-core';

const BOUNDS: [number, number, number, number] = [116.3, 39.8, 116.5, 40.0];

describe('专题图纯逻辑核心', () => {
  it('解析坐标数组、带权三元组、GeoJSON 与 WKT 点集', () => {
    expect(parseThematicPoints([[116.4, 39.9, 5], [116.41, 39.91, 7]])).toEqual([
      { lng: 116.4, lat: 39.9, value: 5 },
      { lng: 116.41, lat: 39.91, value: 7 },
    ]);
    expect(parseThematicPoints('POINT(116.4 39.9) MULTIPOINT((116.41 39.91),(116.42 39.92))').length).toBe(3);
    const gj = {
      type: 'FeatureCollection' as const,
      features: [{
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [116.4, 39.9] },
        properties: { pop: 42 },
      }],
    };
    expect(parseThematicPoints(gj, 'pop')).toEqual([{ lng: 116.4, lat: 39.9, value: 42 }]);
    expect(parseThematicPoints([{ lng: 116.4, lat: 39.9, weight: 8 }], (p) => Number(p.weight)))
      .toEqual([{ lng: 116.4, lat: 39.9, value: 8 }]);
  });

  it('按显式断点与分位数生成色阶和图例', () => {
    const c = classifyValues([1, 2, 3, 4, 5, 6], { breaks: [3, 5], colors: ['#aaa', '#bbb', '#ccc'], legendTitle: '密度' });
    expect(c.thresholds).toEqual([3, 5]);
    expect(c.legend.length).toBe(3);
    expect(c.legend[0].label).toBe('< 3');
    expect(c.legend[2].label).toBe('≥ 5');
    expect(c.legend[1].note).toBe('密度');
    expect(c.indexOf(2)).toBe(0);
    expect(c.indexOf(3)).toBe(1);
    expect(c.indexOf(6)).toBe(2);
    expect(c.indexOf(NaN)).toBe(-1);
    expect(classifyValues([1, 2, 3, 4], { classes: 3 }).thresholds.length).toBe(2);
  });

  it('网格统计按米聚合落入点数与权重，并保护格网上限', () => {
    const pts = parseThematicPoints([
      [116.35, 39.85, 3],
      [116.351, 39.851, 4],
      [116.45, 39.95, 10],
    ]);
    const res = computeGridStat(BOUNDS, 1000, pts);
    expect(res.cells.length).toBeGreaterThan(10);
    expect(res.total).toBe(17);
    expect(res.cells.reduce((s, c) => s + c.count, 0)).toBe(3);
    expect(res.cells.filter((c) => c.count > 0).length).toBe(2);
    expect(res.cells[0].polygon[0]).toEqual(res.cells[0].polygon[res.cells[0].polygon.length - 1]);
    const counted = computeGridStat(BOUNDS, 1000, parseThematicPoints([[116.35, 39.85], [116.351, 39.851]]));
    expect(counted.total).toBe(2);
    const capped = computeGridStat(BOUNDS, 10, pts, { maxCells: 100 });
    expect(capped.cells.length).toBeLessThanOrEqual(100);
    expect(capped.cellSizeMeters).toBeGreaterThan(10);
  });

  it('六边形聚合生成闭合六顶点并统计点数', () => {
    const pts = parseThematicPoints([
      [116.4, 39.9],
      [116.4001, 39.9001],
      [116.45, 39.95],
    ]);
    const res = computeHexbin(pts, { radius: 500 });
    expect(res.cells.length).toBe(2);
    for (const cell of res.cells) {
      expect(cell.polygon.length).toBe(7);
      expect(cell.polygon[0]).toEqual(cell.polygon[6]);
    }
    expect(res.cells.reduce((s, c) => s + c.count, 0)).toBe(3);
    expect(res.total).toBe(3);
  });

  it('等值线对线性栅格生成正确等值线、色带与标注', () => {
    const width = 5, height = 5;
    const values: number[] = [];
    for (let r = 0; r < height; r += 1) {
      for (let c = 0; c < width; c += 1) values.push(c * 10); // 经度方向 0,10,20,30,40
    }
    const res = computeIsolines({ bounds: [116.3, 39.8, 116.5, 40.0], width, height, values }, {
      levels: [15, 25],
      showLabels: true,
    });
    expect(res.levels).toEqual([15, 25]);
    expect(res.lines.length).toBe(2);
    expect(res.lines[0].coordinates.length).toBeGreaterThan(0);
    // 15 位于第 1、2 列之间，x ≈ 116.3 + 1.5 * 0.05 = 116.375
    expect(res.lines[0].coordinates[0][0]).toBeCloseTo(116.375, 3);
    expect(res.lines[1].coordinates[0][0]).toBeCloseTo(116.425, 3);
    expect(res.labels.map((l) => l.level)).toEqual([15, 25]);
    expect(res.bands.length).toBeGreaterThan(1);
    expect(res.legend.length).toBe(res.bands.length);
    const noBands = computeIsolines({ bounds: [116.3, 39.8, 116.5, 40.0], width, height, values }, { bands: false });
    expect(noBands.bands).toEqual([]);
  });

  it('等值线自动选整刻度并忽略 NaN 无值单元', () => {
    const values = [0, 10, 20, 10, 20, 30, 20, 30, 40];
    const res = computeIsolines({ bounds: [116.3, 39.8, 116.4, 39.9], width: 3, height: 3, values });
    expect(res.levels.length).toBeGreaterThan(1);
    expect(res.lines.some((l) => l.coordinates.length > 0)).toBe(true);
    const withNaN = computeIsolines({ bounds: [116.3, 39.8, 116.4, 39.9], width: 3, height: 3, values: [NaN, ...values.slice(1)] });
    expect(withNaN.levels.length).toBeGreaterThan(1);
  });
});
