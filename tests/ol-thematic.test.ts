import { describe, expect, it } from 'vitest';
import { OlEngine } from '../src/engines/ol/ol-engine';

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

const POINTS = [
  [116.35, 39.85, 3], [116.351, 39.851, 4],
  [116.45, 39.95, 10], [116.452, 39.952, 12],
];

describe('OL E4/E5/E6 专题图 API', () => {
  it('addGridStat 创建网格图层、图例与伪拉伸阴影', () => {
    const engine = makeEngine();
    const handle = engine.addGridStat([116.3, 39.8, 116.5, 40.0], 1000, POINTS, {
      id: 'grid', extruded: true, legendTitle: '网格密度',
    });
    expect(handle.id).toBe('grid');
    expect(handle.legend.length).toBeGreaterThan(1);
    expect(engine.getLayerLegend('grid').length).toBe(handle.legend.length);
    const features = featuresOf(engine, 'grid');
    expect(features.length).toBeGreaterThan(20);
    expect(features.some((f) => f.get('kind') === 'shadow')).toBe(true);
    engine.destroy();
  });

  it('addHexbin 创建六边形聚合图层并挂接图例', () => {
    const engine = makeEngine();
    const handle = engine.addHexbin(POINTS, { id: 'hex', radius: 500, extruded: true });
    expect(handle.id).toBe('hex');
    expect(handle.legend.length).toBeGreaterThan(1);
    expect(engine.getLayerLegend('hex')).toEqual(handle.legend);
    expect(featuresOf(engine, 'hex').length).toBeGreaterThan(2);
    engine.destroy();
  });

  it('addIsoline 生成等值面、等值线与标注要素', () => {
    const engine = makeEngine();
    const width = 5, height = 5;
    const values = Array.from({ length: width * height }, (_, i) => (i % width) * 10);
    const handle = engine.addIsoline({ bounds: [116.3, 39.8, 116.5, 40.0], width, height, values }, {
      id: 'iso', levels: [15, 25],
    });
    expect(handle.id).toBe('iso');
    expect(handle.legend.length).toBeGreaterThan(1);
    expect(engine.getLayerLegend('iso')).toEqual(handle.legend);
    const kinds = new Set(featuresOf(engine, 'iso').map((f) => f.get('kind')));
    expect(kinds.has('band')).toBe(true);
    expect(kinds.has('line')).toBe(true);
    expect(kinds.has('label')).toBe(true);
    engine.destroy();
  });

  it('重复 id 抛出 INVALID_CONFIG', () => {
    const engine = makeEngine();
    engine.addHexbin(POINTS, { id: 'dup' });
    expect(() => engine.addHexbin(POINTS, { id: 'dup' })).toThrow(/图层 id 已存在/);
    engine.destroy();
  });
});
