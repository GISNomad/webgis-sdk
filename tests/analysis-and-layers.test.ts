import { beforeAll, describe, expect, it, vi } from 'vitest';
import { OlEngine } from '../src/engines/ol/ol-engine';
import { SdkError } from '../src/types';

// happy-dom 不提供 Canvas2D 上下文；为 OL Heatmap 的渐变纹理补齐最小 stub
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype;
  const orig = proto.getContext;
  proto.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    const ctx = orig.apply(this, [type, ...rest] as never) as CanvasRenderingContext2D | null;
    if (ctx) return ctx;
    if (type === '2d') {
      return {
        canvas: this,
        createLinearGradient: () => ({ addColorStop() {} }),
        fillStyle: '', globalAlpha: 1,
        fillRect() {}, clearRect() {}, drawImage() {}, save() {}, restore() {},
        scale() {}, translate() {}, setTransform() {}, beginPath() {}, rect() {}, clip() {},
      } as unknown as CanvasRenderingContext2D;
    }
    return null;
  } as never;
});

function makeEngine(): OlEngine {
  const host = document.createElement('div');
  host.style.width = '800px';
  host.style.height = '600px';
  document.body.appendChild(host);
  return new OlEngine(host, { center: [116.4, 39.9], zoom: 10 });
}

const SQ_A = 'POLYGON((116.40 39.90, 116.42 39.90, 116.42 39.92, 116.40 39.92, 116.40 39.90))';
const SQ_B = 'POLYGON((116.41 39.91, 116.43 39.91, 116.43 39.93, 116.41 39.93, 116.41 39.91))';

const POINTS = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 'p1', geometry: { type: 'Point', coordinates: [116.40, 39.90] }, properties: { name: 'A', value: 10 } },
    { type: 'Feature', id: 'p2', geometry: { type: 'Point', coordinates: [116.42, 39.92] }, properties: { name: 'B', value: 80 } },
    { type: 'Feature', id: 'p3', geometry: { type: 'Point', coordinates: [117.40, 39.90] }, properties: { name: 'C', value: 45 } },
  ],
};

const REGIONS = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 'r1', geometry: { type: 'Polygon', coordinates: [[[116.40, 39.90], [116.41, 39.90], [116.41, 39.91], [116.40, 39.91], [116.40, 39.90]]] }, properties: { value: 10 } },
    { type: 'Feature', id: 'r2', geometry: { type: 'Polygon', coordinates: [[[116.41, 39.91], [116.42, 39.91], [116.42, 39.92], [116.41, 39.92], [116.41, 39.91]]] }, properties: { value: 50 } },
    { type: 'Feature', id: 'r3', geometry: { type: 'Polygon', coordinates: [[[116.42, 39.92], [116.43, 39.92], [116.43, 39.93], [116.42, 39.93], [116.42, 39.92]]] }, properties: { value: 120 } },
  ],
};

describe('几何分析', () => {
  it('buffer 生成点缓冲区多边形', () => {
    const engine = makeEngine();
    const result = engine.buffer('POINT(116.4 39.9)', 1, { units: 'kilometers', steps: 16 });
    expect(result.type).toBe('FeatureCollection');
    expect(result.features).toHaveLength(1);
    expect(result.features[0].geometry?.type).toBe('Polygon');
    const coords = (result.features[0].geometry?.coordinates as number[][][])[0];
    expect(coords.length).toBeGreaterThan(12);
    expect(result.features[0].properties?.analysis).toBe('buffer');
  });

  it('buffer 与 nearestPoint 默认使用米制，400m 缓冲不会放大成 400km', () => {
    const engine = makeEngine();
    const buf = engine.buffer('POINT(116.4 39.9)', 400);
    const ring = (buf.features[0].geometry?.coordinates as number[][][])[0];
    const lats = ring.map((p) => p[1]);
    const latSpan = Math.max(...lats) - Math.min(...lats);
    // 400m 对应纬度跨度约 0.0072°；若按 400km 计算会超过 7°
    expect(latSpan).toBeGreaterThan(0.005);
    expect(latSpan).toBeLessThan(0.01);
    expect(buf.features[0].properties?.units).toBe('meters');

    const near = engine.nearestPoint([116.4005, 39.9005], POINTS.features);
    expect(near?.feature.id).toBe('p1');
    expect(near?.distance).toBeGreaterThan(60);
    expect(near?.distance).toBeLessThan(90);
  });

  it('queryByCircle 按半径筛选要素', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    const near = engine.queryByCircle([116.4, 39.9], 1000);
    expect(near.map((f) => f.id)).toEqual(['p1']);
    const wide = engine.queryByCircle([116.4, 39.9], 50000);
    expect(wide).toHaveLength(2);
  });

  it('queryByPolygon 按范围筛选要素', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    const result = engine.queryByPolygon('POLYGON((116.39 39.89, 116.41 39.89, 116.41 39.91, 116.39 39.91, 116.39 39.89))');
    expect(result.map((f) => f.id)).toEqual(['p1']);
  });

  it('布尔运算：clip / intersect / union / difference', () => {
    const engine = makeEngine();
    const clip = engine.clip(SQ_A, SQ_B);
    const inter = engine.intersect(SQ_A, SQ_B);
    const uni = engine.union(SQ_A, SQ_B);
    const diff = engine.difference(SQ_A, SQ_B);
    expect(clip.features[0].geometry?.type).toBe('Polygon');
    expect(inter.features[0].geometry?.type).toBe('Polygon');
    expect(uni.features[0].geometry?.type).toBe('Polygon');
    expect(diff.features[0].geometry?.type).toBe('Polygon');
    // 交集与差集面积不同，证明不是简单原样返回
    const area = (g: unknown) => JSON.stringify(g).length;
    expect(area(inter.features[0].geometry)).not.toBe(area(uni.features[0].geometry));
    expect(area(diff.features[0].geometry)).not.toBe(area(inter.features[0].geometry));
  });

  it('nearestPoint 返回最近要素与距离', () => {
    const engine = makeEngine();
    const nearest = engine.nearestPoint([116.405, 39.905], POINTS.features);
    expect(nearest?.feature.id).toBe('p1');
    expect(nearest?.distance).toBeGreaterThan(0);
    expect(nearest?.coordinates).toEqual([116.40, 39.90]);
    engine.addGeoJSON(POINTS, { id: 'pts' });
    expect(engine.nearestPoint([116.419, 39.919], ['pts'])?.feature.id).toBe('p2');
  });
});

describe('专题图', () => {
  it('addHeatmap 按权重创建热力图层与图例', () => {
    const engine = makeEngine();
    const handle = engine.addHeatmap([[116.40, 39.90, 10], [116.41, 39.91, 60]], { id: 'hm', weightField: 'weight' });
    expect(handle.id).toBe('hm');
    expect(engine.getLayerLegend('hm')[0].shape).toBe('gradient');
    expect((engine.getLayer('hm') as { type: string }).type).toBe('heatmap');
  });

  it('addCluster 创建聚合图层', () => {
    const engine = makeEngine();
    const handle = engine.addCluster([[116.40, 39.90], [116.4001, 39.9001]], { id: 'cl', distance: 50 });
    expect(handle.id).toBe('cl');
    expect(engine.getLayerLegend('cl')[0].shape).toBe('circle');
    expect((engine.getLayer('cl') as { type: string }).type).toBe('cluster');
  });

  it('addChoropleth 按数值分级填色并生成图例', () => {
    const engine = makeEngine();
    const handle = engine.addChoropleth(REGIONS, 'value', {
      id: 'choro',
      breaks: [30, 100],
      colors: ['#a', '#b', '#c'],
    });
    expect(handle.id).toBe('choro');
    expect(handle.legend.length).toBe(3);
    expect(handle.legend.map((l) => l.color)).toEqual(['#a', '#b', '#c']);
    // 规则化样式对不同数值映射不同颜色
    const choroLayer = (engine as unknown as {
      records: Map<string, { layer: { getStyle: () => (f: unknown, r: number) => unknown[] } }>;
    }).records.get('choro')!.layer;
    const styleFn = choroLayer.getStyle();
    const mk = (v: number) => ({ get: () => null, getProperties: () => ({ value: v }), getId: () => v, getGeometry: () => null });
    const low = (styleFn(mk(10), 1)[0] as { getFill: () => { getColor: () => string } }).getFill().getColor();
    const high = (styleFn(mk(120), 1)[0] as { getFill: () => { getColor: () => string } }).getFill().getColor();
    expect(low).not.toBe(high);
  });
});

describe('图层操作', () => {
  it('层级调整与上下移动', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'a', zIndex: 0 });
    engine.addGeoJSON(POINTS, { id: 'b', zIndex: 1 });
    engine.addGeoJSON(POINTS, { id: 'c', zIndex: 2 });
    engine.setLayerZIndex('a', 10);
    expect((engine.getLayer('a') as { zIndex: number }).zIndex).toBe(10);
    engine.moveLayerToBottom('a');
    engine.moveLayerUp('a');
    engine.moveLayerDown('c');
    engine.moveLayerToTop('b');
    const order = engine.orderedTopLayerIds();
    expect(order).toHaveLength(3);
    expect(order.indexOf('b')).toBeGreaterThan(order.indexOf('a'));
  });

  it('单要素样式、规则样式、属性过滤、缩放与范围约束', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    engine.setFeatureStyle('pts', 'p1', { type: 'circle', circleColor: '#ff0000', circleRadius: 12 });
    engine.setStyleByRule('pts', (f) => ({
      type: 'circle',
      circleColor: Number(f.properties?.value) > 50 ? '#dc2626' : '#2563eb',
      circleRadius: 8,
    }));
    engine.setLayerFilter('pts', ['>', ['get', 'value'], 20]);
    engine.setLayerMinMaxZoom('pts', 4, 14);
    engine.setLayerExtent('pts', [116, 39, 118, 41]);
    const rec = (engine as unknown as { records: Map<string, { featureStyles?: Map<string, unknown>; filter?: unknown; layer: { getMinZoom: () => number; getMaxZoom: () => number; getExtent: () => number[] } }> }).records.get('pts')!;
    expect(rec.featureStyles?.has('p1')).toBe(true);
    expect(rec.filter).toBeTruthy();
    expect(rec.layer.getMinZoom()).toBe(4);
    expect(rec.layer.getMaxZoom()).toBe(14);
    expect(rec.layer.getExtent()).toHaveLength(4);
  });

  it('锁定与解锁阻止变更', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    engine.lockLayer('pts');
    expect(() => engine.setLayerVisible('pts', false)).toThrow(SdkError);
    expect(() => engine.setLayerOpacity('pts', 0.5)).toThrow(SdkError);
    expect(() => engine.removeLayer('pts')).toThrow(SdkError);
    engine.unlockLayer('pts');
    expect(() => engine.setLayerVisible('pts', false)).not.toThrow();
    expect((engine.getLayer('pts') as { visible: boolean }).visible).toBe(false);
  });

  it('layerGroup 分组与解组', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'a' });
    engine.addGeoJSON(POINTS, { id: 'b' });
    const group = engine.layerGroup('my-group', ['a', 'b']);
    expect(group.layerIds).toEqual(['a', 'b']);
    group.removeLayer('a');
    expect(group.layerIds).toEqual(['b']);
    group.remove();
    expect(engine.getLayer('a')).toBeTruthy();
    expect(engine.getLayer('b')).toBeTruthy();
  });

  it('layerSwitch 底图切换', () => {
    const engine = makeEngine();
    const onChange = vi.fn();
    const ctrl = engine.layerSwitch({
      active: 'base-a',
      onChange,
      options: [
        { id: 'base-a', name: '底图A', def: { type: 'xyz', url: 'https://example.com/{z}/{x}/{y}.png' } },
        { id: 'base-b', name: '底图B', def: { type: 'xyz', url: 'https://example.org/{z}/{x}/{y}.png' } },
      ],
    });
    expect(ctrl.getActive()).toBe('base-a');
    ctrl.setActive('base-b');
    expect(ctrl.getActive()).toBe('base-b');
    expect((engine.getLayer('base-a') as { visible: boolean }).visible).toBe(false);
    expect((engine.getLayer('base-b') as { visible: boolean }).visible).toBe(true);
    expect(onChange).toHaveBeenCalledWith('base-b');
    ctrl.destroy();
  });

  it('layerBlend 混合模式、图层事件与图例', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts', style: { type: 'circle', circleColor: '#0ea5e9', circleRadius: 6 } });
    engine.layerBlend('pts', 'multiply');
    expect((engine.getLayer('pts') as { blendMode: string }).blendMode).toBe('multiply');
    expect(document.getElementById('sdk-blend-mode-styles')?.textContent).toContain('mix-blend-mode: multiply');
    const cb = vi.fn();
    engine.onLayerEvent('pts', 'change:visible', cb);
    engine.setLayerVisible('pts', false);
    expect(cb).toHaveBeenCalledWith(expect.objectContaining({ visible: false }));
    expect(engine.getLayerLegend('pts')[0].color).toBe('#0ea5e9');
  });
});
