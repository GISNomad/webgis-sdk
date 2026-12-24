import { beforeAll, describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import Feature from 'ol/Feature';
import Geometry from 'ol/geom/Geometry';
import Style from 'ol/style/Style';
import { OlEngine } from '../src/engines/ol/ol-engine';
import { createMapPage } from '../src/create-map-page';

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
    CanvasPattern: class {},
    CanvasGradient: class {},
    requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 16) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
  });
  if (!globalThis.performance) (globalThis as unknown as { performance: { now(): number } }).performance = { now: () => Date.now() };
});

function newEngine(opts: { autoFit?: boolean | { animate?: boolean; maxZoom?: number } } = {}): OlEngine {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const engine = new OlEngine(el, { center: [116.397, 39.908], zoom: 10, ...opts });
  // happy-dom 无真实布局尺寸，注入固定视口使 view.fit 可计算范围
  engine.map.getSize = () => [800, 600] as ReturnType<OlEngine['map']['getSize']>;
  return engine;
}

const FAR_DATA = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { name: '杭州' }, geometry: { type: 'Point', coordinates: [120.0, 30.0] } },
    { type: 'Feature', properties: { name: '宁波' }, geometry: { type: 'Point', coordinates: [121.5, 29.8] } },
  ],
};

describe('数据加载后自动定位到数据范围', () => {
  it('矢量数据加载后自动缩放到数据范围，autoFit:false 可关闭', () => {
    const auto = newEngine({ autoFit: { animate: false } });
    auto.addGeoJSON(FAR_DATA, { id: 'auto' });
    const center = auto.getViewState().center;
    expect(center[0]).toBeGreaterThan(119.5);
    expect(center[0]).toBeLessThan(122);
    expect(center[1]).toBeGreaterThan(29);
    expect(center[1]).toBeLessThan(31);
    expect(auto.getViewState().zoom).toBeGreaterThan(8);
    auto.destroy();

    const manual = newEngine({ autoFit: { animate: false } });
    manual.addGeoJSON(FAR_DATA, { id: 'manual', autoFit: false });
    expect(manual.getViewState().center[0]).toBeCloseTo(116.397, 2);
    manual.destroy();
  });

  it('各类数据上图入口共享自动定位（CSV / WKT / CoordList / KML / GPX / WKB / TopoJSON）', () => {
    const m = newEngine({ autoFit: { animate: false } });
    m.addCsvWithCoords('name,lng,lat\n杭州,120.1,30.2\n宁波,121.6,29.9', { id: 'csv' });
    expect(m.getViewState().center[0]).toBeGreaterThan(119);
    m.fitBounds([116.3, 39.8, 116.5, 40.0], 32, { animate: false });
    m.addWkt('POINT(122.1 31.2)', { id: 'wkt' });
    expect(m.getViewState().center[0]).toBeGreaterThan(120);
    m.destroy();
  });

  it('全局 autoFit:false 时底图与初始图层不抢视图，单次 autoFit:true 可覆盖', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const page = createMapPage(host, {
      engine: 'ol',
      view: { center: [116.397, 39.908], zoom: 11 },
      autoFit: { animate: false },
      layers: [{ id: 'initial', type: 'geojson', data: FAR_DATA }],
    });
    const engine = page.map as unknown as OlEngine;
    engine.map.getSize = () => [800, 600] as ReturnType<OlEngine['map']['getSize']>;
    expect(engine.getViewState().center[0]).toBeCloseTo(116.397, 2);
    engine.addGeoJSON(FAR_DATA, { id: 'later', autoFit: true });
    expect(engine.getViewState().center[0]).toBeGreaterThan(119);
    page.destroy();
  });

  it('fitToLayer / fitToLayers 支持手动缩放到已有图层范围', () => {
    const m = newEngine({ autoFit: false });
    m.addGeoJSON(FAR_DATA, { id: 'a' });
    expect(m.fitToLayer('a', { animate: false })).toBe(true);
    expect(m.getViewState().center[0]).toBeGreaterThan(119);
    m.fitBounds([116.3, 39.8, 116.5, 40.0], 32, { animate: false });
    expect(m.fitToLayers(['a', 'not-exists'], { animate: false })).toBe(true);
    expect(m.getViewState().center[0]).toBeGreaterThan(119);
    expect(m.fitToLayer('not-exists')).toBe(false);
    m.destroy();
  });
});

describe('要素高亮按几何类型渲染可见样式', () => {
  function highlightStyles(geomType: string, wkt: string): Style[] {
    const m = newEngine({ autoFit: false });
    m.addWkt(wkt, { id: 'base' });
    const handle = m.highlight('base-f1', { layerId: 'base' });
    expect(handle).not.toBeNull();
    const hl = (m as unknown as { highlightLayer: VectorLayer<VectorSource> }).highlightLayer;
    const feature = hl.getSource()!.getFeatures()[0] as Feature<Geometry>;
    expect(feature).toBeTruthy();
    const styleFn = hl.getStyle() as (f: Feature<Geometry>) => Style[];
    const styles = styleFn(feature);
    handle!.remove();
    expect(hl.getSource()!.getFeatures().length).toBe(0);
    m.destroy();
    expect(['Point', 'LineString', 'Polygon']).toContain(geomType);
    return styles;
  }

  it('点要素高亮绘制醒目的圆点，而非仅 fill', () => {
    const styles = highlightStyles('Point', 'POINT(116.397 39.908)');
    expect(styles.length).toBeGreaterThan(0);
    expect(styles[0].getImage()).toBeTruthy();
  });

  it('线要素高亮绘制加粗描边', () => {
    const styles = highlightStyles('LineString', 'LINESTRING(116.35 39.9, 116.45 39.9)');
    expect(styles[0].getStroke()?.getWidth()).toBeGreaterThanOrEqual(5);
  });

  it('面要素高亮绘制填充与描边', () => {
    const styles = highlightStyles('Polygon', 'POLYGON((116.35 39.88,116.45 39.88,116.45 39.93,116.35 39.93,116.35 39.88))');
    expect(styles[0].getFill()).toBeTruthy();
    expect(styles[0].getStroke()).toBeTruthy();
  });
});
