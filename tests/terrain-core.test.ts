import { describe, expect, it } from 'vitest';
import {
  createRasterElevation,
  createSyntheticElevation,
  decodeTerrarium,
  metersPerDegLat,
  metersPerDegLng,
  offsetByMeters,
  planarDistance,
  sampleElevations,
} from '../src/shared/elevation-sampler';
import {
  buildBreakLegend,
  computeFloodSimulate,
  computeLineOfSight,
  computeProfile,
  computeSkyline,
  computeSlopeAspect,
  gradeValue,
} from '../src/shared/terrain-core';
import type { ElevationSampler } from '../src/types/terrain';

const LINE = 'LINESTRING(116.36 39.88, 116.44 39.96)';
const POLY = 'POLYGON((116.35 39.87, 116.45 39.87, 116.45 39.97, 116.35 39.97, 116.35 39.87))';
const CENTER: [number, number] = [116.4, 39.92];
const dem = createSyntheticElevation({ center: CENTER, amplitude: 600, seed: 3 });

describe('高程采样器', () => {
  it('Terrarium RGB 解码正确', () => {
    expect(decodeTerrarium(0, 0, 0)).toBe(-32768);
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(128, 100, 128)).toBeCloseTo(100.5, 4);
  });

  it('合成 DEM 确定性且在中心形成明显山峰', () => {
    const a = dem.sample(CENTER[0], CENTER[1]);
    const b = dem.sample(CENTER[0], CENTER[1]);
    expect(a).toBe(b);
    const edge = dem.sample(CENTER[0] + 0.08, CENTER[1]);
    expect(a).toBeGreaterThan(edge);
  });

  it('规则栅格 DEM 双线性插值与越界 noData', () => {
    const grid = createRasterElevation({
      bounds: [0, 0, 2, 2], width: 3, height: 3,
      values: [0, 10, 20, 0, 10, 20, 0, 10, 20], noData: -999,
    });
    expect(grid.sample(1, 1)).toBe(10);
    expect(grid.sample(0.5, 0.5)).toBe(5);
    expect(grid.sample(10, 10)).toBe(-999);
  });

  it('米制换算与方位偏移自洽', () => {
    expect(metersPerDegLat(40)).toBeGreaterThan(110000);
    expect(metersPerDegLng(40)).toBeLessThan(metersPerDegLat(40));
    const origin: [number, number] = [116.4, 39.9];
    const east = offsetByMeters(origin, 90, 1000);
    expect(planarDistance(origin, east)).toBeCloseTo(1000, 0);
    expect(east[0]).toBeGreaterThan(origin[0]);
  });

  it('批量采样优先走 sampleBatch', async () => {
    let batchCalls = 0;
    const custom: ElevationSampler = {
      sample: () => 1,
      sampleBatch: async (coords) => { batchCalls += 1; return coords.map(() => 7); },
    };
    expect(await sampleElevations(custom, [[1, 1], [2, 2]])).toEqual([7, 7]);
    expect(batchCalls).toBe(1);
  });
});

describe('地形分析纯逻辑', () => {
  it('剖面按等距采样并统计累计爬升/下降', async () => {
    const res = await computeProfile(LINE, dem, { samples: 64 });
    expect(res.points.length).toBe(64);
    expect(res.lengthMeters).toBeGreaterThan(9000);
    expect(res.maxElevation).toBeGreaterThan(res.minElevation);
    expect(res.totalGain).toBeGreaterThanOrEqual(0);
    expect(res.totalLoss).toBeGreaterThanOrEqual(0);
    expect(res.points[0].distance).toBe(0);
    expect(res.points[res.points.length - 1].distance).toBe(res.lengthMeters);
    expect(res.features.features[0].geometry.type).toBe('LineString');
    expect((res.features.features[0].geometry.coordinates as number[][])[0].length).toBe(3);
  });

  it('通视分析能识别山体遮挡并给出首个遮挡点', async () => {
    const flat: ElevationSampler = { sample: () => 0 };
    const clear = await computeLineOfSight([116.35, 39.9], [116.45, 39.9], flat);
    expect(clear.visible).toBe(true);
    expect(clear.blockedAt).toBeNull();
    expect(clear.maxBlockage).toBe(0);

    // 中间隆起 500m 的山脊
    const ridge: ElevationSampler = {
      sample: (lng) => (Math.abs(lng - 116.4) < 0.01 ? 500 : 0),
    };
    const blocked = await computeLineOfSight([116.35, 39.9], [116.45, 39.9], ridge, { samples: 100 });
    expect(blocked.visible).toBe(false);
    expect(blocked.maxBlockage).toBeGreaterThan(100);
    expect(blocked.blockedAt).not.toBeNull();
    expect(blocked.blockedAt!.blockage).toBeGreaterThan(0);
    expect(blocked.features.features.some((f) => f.properties?.kind === 'blocker')).toBe(true);
  });

  it('淹没模拟按水位输出淹没单元与水深统计', async () => {
    const slope: ElevationSampler = { sample: (lng, lat) => (lat - 39.87) * 10000 };
    const res = await computeFloodSimulate(POLY, 500, slope, { cols: 20, rows: 20 });
    expect(res.totalCells).toBe(400);
    expect(res.floodedCells).toBeGreaterThan(0);
    expect(res.floodedCells).toBeLessThan(400);
    expect(res.maxDepth).toBeGreaterThan(0);
    expect(res.floodRatio).toBeCloseTo(res.floodedCells / 400, 3);
    expect(res.features.features.every((f) => (f.properties?.depth as number) > 0)).toBe(true);
    expect(res.legend.length).toBe(5);
  });

  it('坡度坡向对均匀斜坡给出合理坡度与下坡方位', async () => {
    // 北高南低 → 坡向朝南（180°）
    const northHigh: ElevationSampler = { sample: (_lng, lat) => (lat - 39.87) * 10000 };
    const res = await computeSlopeAspect(POLY, northHigh, { cols: 16, rows: 16 });
    expect(res.totalCells).toBe(256);
    expect(res.avgSlope).toBeGreaterThan(0);
    expect(res.avgSlope).toBeLessThan(90);
    expect(res.dominantAspect).toBe(180);
    expect(res.features.features[0].properties?.aspectDir).toBe('南');
    expect(res.legend.length).toBe(6);
  });

  it('天际线返回各方位最大仰角与射线要素', async () => {
    const cone: ElevationSampler = {
      sample: (lng, lat) => 200 * Math.exp(-(((lng - CENTER[0]) ** 2 + (lat - CENTER[1]) ** 2) / 0.0004)),
    };
    const origin: [number, number] = [116.4, 39.92];
    const res = await computeSkyline(origin, cone, { directions: 36, maxDistance: 4000, stepMeters: 100 });
    expect(res.rays.length).toBe(36);
    expect(res.features.features.length).toBe(36);
    expect(res.maxElevationAngle).toBeGreaterThan(res.minElevationAngle);
    expect(res.rays.every((r) => r.maxElevationAngle >= -90 && r.maxElevationAngle <= 90)).toBe(true);
  });

  it('分级与图例工具输出正确区间', () => {
    expect(gradeValue(2, [1, 3], ['a', 'b', 'c'])).toEqual({ level: 1, color: 'b' });
    expect(gradeValue(9, [1, 3], ['a', 'b', 'c'])).toEqual({ level: 2, color: 'c' });
    const legend = buildBreakLegend('坡度', [5, 15], ['#0f0', '#ff0', '#f00'], '°');
    expect(legend.map((x) => x.label)).toEqual(['< 5°', '5–15°', '≥ 15°']);
  });
});
