import { beforeAll, describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import ImageLayer from 'ol/layer/Image';
import type ImageCanvasSource from 'ol/source/ImageCanvas';
import { OlEngine } from '../src/engines/ol/ol-engine';
import { SdkError } from '../src/types';
import {
  extentRectToPixel,
  extentToPixel,
  parseWktGeometry,
  traceGeometryPath,
} from '../src/engines/ol/ol-wkt-image';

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

const RECT_WKT = 'POLYGON((116.34 39.86,116.44 39.86,116.44 39.93,116.34 39.93,116.34 39.86))';
const SKEW_WKT = 'POLYGON((116.35 39.87,116.45 39.885,116.43 39.93,116.33 39.915,116.35 39.87))';
const IRREGULAR_WKT = 'POLYGON((116.32 39.88,116.37 39.86,116.44 39.87,116.46 39.91,116.41 39.94,116.34 39.92,116.32 39.88))';

describe('WKT 快视图贴图', () => {
  it('parseWktGeometry 支持矩形 / 斜四边形 / 不规则多边形 / 线 / 点并给出外包框', () => {
    const rect = parseWktGeometry(RECT_WKT);
    expect(rect.bounds).toEqual([116.34, 39.86, 116.44, 39.93]);
    expect(rect.extent3857[2]).toBeGreaterThan(rect.extent3857[0]);

    const skew = parseWktGeometry(SKEW_WKT);
    expect(skew.bounds).toEqual([116.33, 39.87, 116.45, 39.93]);
    expect(skew.geometry3857.getType()).toBe('Polygon');

    const irregular = parseWktGeometry(IRREGULAR_WKT);
    expect(irregular.bounds).toEqual([116.32, 39.86, 116.46, 39.94]);

    const line = parseWktGeometry('LINESTRING(116.35 39.88,116.44 39.92)');
    expect(line.bounds).toEqual([116.35, 39.88, 116.44, 39.92]);

    const point = parseWktGeometry('POINT(116.397 39.908)');
    expect(point.bounds[0]).toBeLessThan(116.397);
    expect(point.bounds[2]).toBeGreaterThan(116.397);
  });

  it('parseWktGeometry 支持指定 WKT 坐标系并拒绝非法输入', () => {
    const meters = parseWktGeometry('POINT(12957254.769864665 4852582.082864691)', 'EPSG:3857');
    expect(meters.bounds[0]).toBeCloseTo(116.397, 2);
    expect(meters.bounds[1]).toBeCloseTo(39.908, 2);
    expect(() => parseWktGeometry('NOT_A_WKT')).toThrow(SdkError);
    expect(() => parseWktGeometry('')).toThrow(SdkError);
  });

  it('图片像素矩形按 WKT 外包框精确拉伸，不受视口范围与画布尺寸影响', () => {
    const parsed = parseWktGeometry(RECT_WKT);
    const target = parsed.extent3857;
    // 目标与视口一致时图片铺满整个画布
    const full = extentRectToPixel(target, [800, 600], 1, target);
    expect(full.x).toBeCloseTo(0);
    expect(full.y).toBeCloseTo(0);
    expect(full.w).toBeCloseTo(800);
    expect(full.h).toBeCloseTo(600);

    // 视口较大时按地理比例缩小，但宽高比由 WKT 范围决定，而非原图比例
    const wideView: [number, number, number, number] = [target[0] - 10000, target[1] - 10000, target[2] + 10000, target[3] + 10000];
    const smaller = extentRectToPixel(wideView, [800, 600], 2, target);
    expect(smaller.w).toBeCloseTo(((target[2] - target[0]) / (wideView[2] - wideView[0])) * 1600);
    expect(smaller.h).toBeCloseTo(((target[3] - target[1]) / (wideView[3] - wideView[1])) * 1200);
    expect(smaller.x).toBeGreaterThan(0);
    expect(smaller.y).toBeGreaterThan(0);

    const [x, y] = extentToPixel(target, [800, 600], 1, [(target[0] + target[2]) / 2, (target[1] + target[3]) / 2]);
    expect(x).toBeCloseTo(400);
    expect(y).toBeCloseTo(300);
  });

  it('traceGeometryPath 对非矩形 WKT 描出闭合多边形路径供裁切使用', () => {
    const parsed = parseWktGeometry(SKEW_WKT);
    const calls: string[] = [];
    const ctx = {
      moveTo: () => calls.push('moveTo'),
      lineTo: () => calls.push('lineTo'),
      closePath: () => calls.push('closePath'),
    } as unknown as CanvasRenderingContext2D;
    traceGeometryPath(ctx, parsed.geometry3857, parsed.extent3857, [800, 600], 1);
    expect(calls.filter((c) => c === 'moveTo').length).toBe(1);
    expect(calls.filter((c) => c === 'lineTo').length).toBe(4);
    expect(calls.filter((c) => c === 'closePath').length).toBe(1);
  });

  it('addWktImage 创建图层、纳入图层树、自动定位并支持换图 / 换 WKT / 销毁', () => {
    const m = newEngine();
    const url = 'data:image/png;base64,AA==';
    const handle = m.addWktImage(SKEW_WKT, url, { id: 'sat-quick', name: '卫星快视图', clipToWkt: true });
    expect(handle.id).toBe('sat-quick');
    expect(handle.effectType).toBe('wkt-image');
    expect(handle.getBounds()).toEqual([116.33, 39.87, 116.45, 39.93]);
    expect(handle.getWkt()).toBe(SKEW_WKT);
    expect(m.getLayer('sat-quick')?.visible).toBe(true);
    expect(m.getRawLayer('sat-quick')).toBeInstanceOf(ImageLayer);
    expect(m.getAllLayers().some((l) => l.id === 'sat-quick')).toBe(true);

    // autoFit 默认生效：视图中心落在 WKT 范围中心附近
    const center = m.map.getView().getCenter()!;
    expect(center[0] / 20037508.34 * 180).toBeCloseTo((116.33 + 116.45) / 2, 0);

    handle.setImage('data:image/png;base64,BB==');
    handle.setWkt(IRREGULAR_WKT, { clipToWkt: false, autoFit: false });
    expect(handle.getBounds()).toEqual([116.32, 39.86, 116.46, 39.94]);
    expect(handle.getWkt()).toBe(IRREGULAR_WKT);
    handle.update({ opacity: 0.6, visible: false });
    expect(m.getLayer('sat-quick')?.opacity).toBe(0.6);
    expect(m.getLayer('sat-quick')?.visible).toBe(false);

    // 同 id 重复调用替换旧贴图，不重复追加图层
    const replaced = m.addWktImage(RECT_WKT, url, { id: 'sat-quick' });
    expect(replaced.getBounds()).toEqual([116.34, 39.86, 116.44, 39.93]);
    expect(m.getAllLayers().filter((l) => l.id === 'sat-quick').length).toBe(1);

    replaced.remove();
    expect(replaced.destroyed).toBe(true);
    expect(m.getLayer('sat-quick')).toBeUndefined();
    m.destroy();
  });

  it('addImageOverlay 也参与图层管理并支持旋转', () => {
    const m = newEngine();
    const h = m.addImageOverlay([116.34, 39.86, 116.44, 39.93], 'data:image/png;base64,AA==', { id: 'img', rotation: 15 });
    expect(m.getLayer('img')?.id).toBe('img');
    const layer = m.getRawLayer('img') as ImageLayer<ImageCanvasSource>;
    expect(layer.getSource()).toBeDefined();
    h.remove();
    expect(m.getLayer('img')).toBeUndefined();
    m.destroy();
  });
});
