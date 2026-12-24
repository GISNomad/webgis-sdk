import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Window } from 'happy-dom';
import Feature from 'ol/Feature';
import Point from 'ol/geom/Point';
import Polygon from 'ol/geom/Polygon';
import Draw, { DrawEvent } from 'ol/interaction/Draw';
import type VectorLayer from 'ol/layer/Vector';
import type VectorSource from 'ol/source/Vector';
import { OlEngine } from '../src/engines/ol/ol-engine';
import { SdkError } from '../src/types';

beforeAll(() => {
  const w = new Window();
  Object.assign(globalThis, {
    window: w,
    document: w.document,
    DOMParser: w.DOMParser,
    Node: w.Node,
    Element: w.Element,
    HTMLCanvasElement: w.HTMLCanvasElement,
    HTMLImageElement: w.HTMLImageElement,
    HTMLVideoElement: w.HTMLVideoElement,
    requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 16) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
  });
  if (!globalThis.performance) (globalThis as unknown as { performance: { now(): number } }).performance = { now: () => Date.now() };
});

function newEngine(): OlEngine {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return new OlEngine(el);
}

function sourceOf(m: OlEngine, id: string): VectorSource {
  return (m.getRawLayer(id) as VectorLayer<VectorSource>).getSource()!;
}

const LINE_WKT = 'LINESTRING(116.35 39.88,116.39 39.90,116.44 39.92)';
const POLY_WKT = 'POLYGON((116.35 39.88,116.45 39.88,116.45 39.92,116.35 39.92,116.35 39.88))';

describe('WKT 投影与几何工具', () => {
  it('transformWkt 支持 4326 ↔ 3857 往返且保持几何一致', () => {
    const m = newEngine();
    const projected = m.transformWkt('POINT(116.397 39.908)', 'EPSG:4326', 'EPSG:3857');
    expect(projected).toMatch(/^POINT\(/);
    expect(projected).toContain('12957254');
    const back = m.transformWkt(projected, 'EPSG:3857', 'EPSG:4326');
    expect(back).toMatch(/^POINT\(116\.397/);
    expect(back).toMatch(/39\.908/);
    m.destroy();
  });

  it('transformWkt 对未注册投影抛出 INVALID_CONFIG', () => {
    const m = newEngine();
    expect(() => m.transformWkt('POINT(1 2)', 'EPSG:4326', 'EPSG:999999'))
      .toThrow(SdkError);
    m.destroy();
  });

  it('getWktBounds / getWktPoints 与旧 OL2 语义一致', () => {
    const m = newEngine();
    expect(m.getWktBounds(LINE_WKT)).toEqual([116.35, 39.88, 116.44, 39.92]);
    expect(m.getWktPoints('POINT(116.397 39.908)')).toEqual([[116.397, 39.908]]);
    expect(m.getWktPoints(LINE_WKT)).toEqual([[116.35, 39.88], [116.39, 39.9], [116.44, 39.92]]);
    expect(m.getWktPoints(POLY_WKT).length).toBe(5);
    m.destroy();
  });

  it('getWktArea / getWktLength 返回合理的球面测地值并支持单位与精度', () => {
    const m = newEngine();
    const area = m.getWktArea(POLY_WKT);
    expect(area).toBeGreaterThan(3.7e7);
    expect(area).toBeLessThan(4.0e7);
    expect(m.getWktArea(POLY_WKT, { units: 'kilometers', precision: 2 })).toBeCloseTo(area / 1e6, 2);
    const length = m.getWktLength(LINE_WKT);
    expect(length).toBeGreaterThan(8000);
    expect(length).toBeLessThan(10000);
    expect(m.getWktLength(LINE_WKT, { units: 'kilometers', precision: 2 })).toBeCloseTo(length / 1000, 2);
    m.destroy();
  });
});

describe('交互绘制标绘 draw', () => {
  it('创建独立标绘图层并支持类型切换、绘制回调、撤销、清空与销毁', () => {
    const m = newEngine();
    const onDraw = vi.fn();
    const onEvent = vi.fn();
    m.on('draw:feature', onEvent);

    const handle = m.draw({ id: 'sketch', type: 'point', onDraw });
    expect(handle.id).toBe('sketch');
    expect(handle.getType()).toBe('point');
    expect(m.getLayer('sketch')).toBeTruthy();
    expect(m.map.getInteractions().getArray().filter((i) => i instanceof Draw).length).toBe(1);

    const drawInteraction = m.map.getInteractions().getArray().find((i) => i instanceof Draw) as Draw;
    const source = sourceOf(m, 'sketch');
    const point = new Feature(new Point([12957254.77, 4852582.08]));
    source.addFeature(point);
    drawInteraction.dispatchEvent(new DrawEvent('drawend', point));
    expect(onDraw).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onDraw.mock.calls[0][0].geometry.type).toBe('Point');
    expect(onDraw.mock.calls[0][1]).toMatch(/^POINT\(/);
    expect(handle.getFeatures().length).toBe(1);
    expect(handle.toWkt().length).toBe(1);

    handle.setType('polygon');
    expect(handle.getType()).toBe('polygon');
    expect(m.map.getInteractions().getArray().filter((i) => i instanceof Draw).length).toBe(1);
    expect(m.map.getInteractions().getArray().some((i) => (i as Draw).type_ === 'Polygon')).toBe(true);

    const poly = new Feature(new Polygon([[[0, 0], [1, 0], [1, 1], [0, 0]]]));
    source.addFeature(poly);
    handle.undo();
    expect(handle.getFeatures().length).toBe(1);
    handle.clear();
    expect(handle.getFeatures().length).toBe(0);

    handle.destroy();
    expect(m.getLayer('sketch')).toBeUndefined();
    expect(m.map.getInteractions().getArray().filter((i) => i instanceof Draw).length).toBe(0);
    m.destroy();
  });

  it('可写入已有矢量图层，singleFeature 仅保留最新要素，连续绘制开关生效', () => {
    const m = newEngine();
    m.addWkt(LINE_WKT, { id: 'target' });
    const handle = m.draw({
      id: 'sketch2',
      type: 'point',
      layerId: 'target',
      singleFeature: true,
      continuous: false,
    });
    expect(m.getLayer('sketch2')).toBeUndefined();
    expect(handle.getFeatures().length).toBe(1);

    const drawInteraction = m.map.getInteractions().getArray().find((i) => i instanceof Draw) as Draw;
    const source = sourceOf(m, 'target');
    const f = new Feature(new Point([12957254.77, 4852582.08]));
    source.addFeature(f);
    drawInteraction.dispatchEvent(new DrawEvent('drawend', f));
    expect(handle.getFeatures().length).toBe(1);
    expect(handle.getFeatures()[0].geometry?.type).toBe('Point');
    expect(drawInteraction.getActive()).toBe(false);
    handle.destroy();
    expect(m.getLayer('target')).toBeTruthy();
    m.destroy();
  });
});
