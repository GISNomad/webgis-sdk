import { describe, expect, it, vi } from 'vitest';
import { OlEngine } from '../src/engines/ol/ol-engine';
import type { ElevationSampler } from '../src/types/terrain';

function makeEngine(): OlEngine {
  const host = document.createElement('div');
  host.style.width = '800px';
  host.style.height = '600px';
  document.body.appendChild(host);
  return new OlEngine(host, { center: [116.4, 39.9], zoom: 10 });
}

function featuresOf(engine: OlEngine, id: string): Array<{ get(k: string): unknown }> {
  const layer = engine.map.getLayers().getArray().find((l) => l.get('id') === id) as unknown as {
    getSource(): { getFeatures(): Array<{ get(k: string): unknown }> };
  };
  return layer.getSource().getFeatures();
}

const LINE = 'LINESTRING(116.36 39.88, 116.44 39.96)';
const POLY = 'POLYGON((116.35 39.87, 116.45 39.87, 116.45 39.97, 116.35 39.97, 116.35 39.87))';

const SLOPE_DEM: ElevationSampler = { sample: (_lng, lat) => (lat - 39.87) * 10000 };

describe('OL D14–D18 地形/高程分析 API', () => {
  it('setElevationProvider 注入自定义 DEM 并影响分析结果', async () => {
    const engine = makeEngine();
    engine.setElevationProvider(SLOPE_DEM);
    const res = await engine.profile(LINE, { samples: 16 });
    expect(res.points.length).toBe(16);
    expect(res.maxElevation).toBeGreaterThan(res.minElevation);
    expect(res.minElevation).toBeCloseTo(100, 0);
    expect(res.maxElevation).toBeCloseTo(900, 0);
    engine.setElevationProvider(null);
    const again = await engine.profile(LINE, { samples: 8 });
    expect(again.points.length).toBe(8);
  });

  it('lineOfSight 通视/遮挡结果上图且写入图例', async () => {
    const engine = makeEngine();
    engine.setElevationProvider({
      sample: (lng) => (Math.abs(lng - 116.4) < 0.01 ? 500 : 0),
    });
    const onAnalysis = vi.fn();
    engine.on('analysis', onAnalysis);
    const res = await engine.lineOfSight([116.35, 39.9], [116.45, 39.9], {
      id: 'los', addToMap: true, samples: 100,
    });
    expect(res.visible).toBe(false);
    expect(res.blockedAt).not.toBeNull();
    expect(featuresOf(engine, 'los').length).toBe(2);
    expect(engine.getLayerLegend('los').length).toBeGreaterThan(0);
    expect(onAnalysis).toHaveBeenCalledWith(expect.objectContaining({ type: 'lineOfSight', layerId: 'los' }));
  });

  it('floodSimulate / slopeAspect 按需上图并生成分级图例', async () => {
    const engine = makeEngine();
    engine.setElevationProvider(SLOPE_DEM);
    const flood = await engine.floodSimulate(POLY, 500, { id: 'flood', addToMap: true, cols: 20, rows: 20 });
    expect(flood.floodedCells).toBeGreaterThan(0);
    expect(featuresOf(engine, 'flood').length).toBe(flood.floodedCells);
    expect(engine.getLayerLegend('flood').length).toBe(5);

    const slope = await engine.slopeAspect(POLY, { id: 'slope', addToMap: true, cols: 16, rows: 16 });
    expect(slope.dominantAspect).toBe(180);
    expect(featuresOf(engine, 'slope').length).toBe(256);
    expect(engine.getLayerLegend('slope').length).toBe(6);
  });

  it('skyline 返回射线要素并支持 addToMap', async () => {
    const engine = makeEngine();
    const res = await engine.skyline(116.4, 39.92, {
      id: 'sky', addToMap: true, directions: 24, maxDistance: 3000, stepMeters: 100,
    });
    expect(res.rays.length).toBe(24);
    expect(featuresOf(engine, 'sky').length).toBe(24);
    expect(engine.getLayerLegend('sky').length).toBeGreaterThan(1);
  });

  it('非法几何与异常高程回调 onError', async () => {
    const engine = makeEngine();
    const onError = vi.fn();
    await expect(engine.profile('NOT_WKT', { onError })).rejects.toThrow();
    expect(onError).toHaveBeenCalled();
  });
});
