import { beforeAll, describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { createMapPage } from '../src/create-map-page';
import OlMap from 'ol/Map';
import Graticule from 'ol/layer/Graticule';
import MapEvent from 'ol/MapEvent';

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

const POINTS = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { name: 'A' }, geometry: { type: 'Point', coordinates: [116.4, 39.9] } },
  ],
};

function newPage(config: Record<string, unknown> = {}) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const page = createMapPage(host, {
    engine: 'ol',
    view: { center: [116.4, 39.9], zoom: 10 },
    ...config,
  });
  return { host, page };
}

describe('图层挂载与面板可见性', () => {
  it('registerRawLayer 自动挂到地图且重复注册不抛错', () => {
    const { page } = newPage();
    const olMap = (page.map as unknown as { map: OlMap }).map;
    const before = olMap.getLayers().getArray().length;
    page.map.addFlowLine('LINESTRING(116.39 39.89, 116.41 39.91)', { id: 'flow-1' });
    expect(olMap.getLayers().getArray().map((l) => l.get('id'))).toContain('flow-1');
    expect(olMap.getLayers().getArray().length).toBe(before + 1);
    const layer = (page.map as unknown as { records: Map<string, { layer: unknown }> }).records.get('flow-1')?.layer;
    expect(() => (page.map as unknown as { registerRawLayer(id: string, l: unknown): void }).registerRawLayer('flow-1', layer)).not.toThrow();
    expect(olMap.getLayers().getArray().length).toBe(before + 1);
    page.destroy();
  });

  it('默认收起的图层面板标题可见，点击后展开与收起', () => {
    const { host, page } = newPage({ panels: { layers: { position: 'right', opened: false } } });
    const panel = host.querySelector<HTMLElement>('.wgs-panel[data-panel="layers"]')!;
    const head = panel.querySelector<HTMLButtonElement>('.wgs-panel-head')!;
    const body = panel.querySelector<HTMLElement>('.wgs-panel-body')!;
    expect(panel.dataset.open).toBe('false');
    expect(panel.style.display).toBe('');
    head.click();
    expect(panel.dataset.open).toBe('true');
    expect(body.textContent).toContain('离线经纬网');
    head.click();
    expect(panel.dataset.open).toBe('false');
    page.destroy();
  });
});

describe('多窗格分屏联动', () => {
  it('窗格继承底图、具备交互，主图与窗格双向联动，setSync 可开关', () => {
    const { host, page } = newPage({
      layers: [{ id: 'pts', type: 'geojson', data: POINTS }],
    });
    const olMap = (page.map as unknown as { map: OlMap }).map;
    // 离线经纬网底图（不进入 records，验证窗格继承）
    const graticuleHostLayer = new Graticule({ zIndex: -100 });
    olMap.getLayers().insertAt(0, graticuleHostLayer);
    const handle = page.map.multiPaneLayout({
      panes: [
        { id: 'a', center: [116.4, 39.9], zoom: 9, layers: ['pts'] },
        { id: 'b', center: [116.4, 39.9], zoom: 12, layers: ['pts'] },
      ],
      sync: true,
    });
    expect(host.querySelectorAll('.wgs-pane').length).toBe(2);
    expect(handle.syncEnabled).toBe(true);
    for (const p of handle.panes) {
      const m = p.map as OlMap;
      expect(m.getInteractions().getArray().length).toBeGreaterThan(0);
      expect(m.getLayers().getArray().length).toBe(3); // 离线经纬网 + 注入底图 + 指定图层
      expect(m.getLayers().getArray()[0].getZIndex()).toBe(graticuleHostLayer.getZIndex());
    }
    const [a, b] = handle.panes.map((p) => p.map as OlMap);
    a.getView().setZoom(8);
    a.dispatchEvent(new MapEvent('moveend', a));
    expect(b.getView().getZoom()).toBeCloseTo(8, 5);
    expect(olMap.getView().getZoom()).toBeCloseTo(8, 5);
    handle.setSync(false);
    expect(handle.syncEnabled).toBe(false);
    a.getView().setZoom(14);
    a.dispatchEvent(new MapEvent('moveend', a));
    expect(b.getView().getZoom()).toBeCloseTo(8, 5);
    handle.setSync(true);
    a.getView().setZoom(11);
    a.dispatchEvent(new MapEvent('moveend', a));
    expect(b.getView().getZoom()).toBeCloseTo(11, 5);
    handle.remove();
    expect(host.querySelectorAll('.wgs-pane').length).toBe(0);
    page.destroy();
  });
});
