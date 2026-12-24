import { beforeAll, describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { createMapPage } from '../src/create-map-page';
import OlMap from 'ol/Map';
import OlView from 'ol/View';
import { fromLonLat } from 'ol/proj';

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

function newPage() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const page = createMapPage(host, { engine: 'ol', view: { center: [116.4, 39.9], zoom: 12 } });
  return { host, page, olMap: (page.map as unknown as { map: OlMap }).map };
}

describe('编排视野实时联动', () => {
  it('syncMaps 在视图变化当帧同步，无需等待 moveend', () => {
    const { page, olMap } = newPage();
    const el = document.createElement('div');
    document.body.appendChild(el);
    const other = new OlMap({ target: el, view: new OlView({ center: fromLonLat([116.4, 39.9]), zoom: 10 }) });
    const handle = page.map.syncMaps([olMap, other]);
    const next = fromLonLat([120.5, 30.5]);
    olMap.getView().setCenter(next);
    expect(other.getView().getCenter()?.[0]).toBeCloseTo(next[0], 4);
    expect(other.getView().getCenter()?.[1]).toBeCloseTo(next[1], 4);
    olMap.getView().setZoom(14);
    expect(other.getView().getZoom()).toBeCloseTo(14, 4);
    handle.stop();
    olMap.getView().setCenter(fromLonLat([118, 32]));
    expect(other.getView().getCenter()?.[0]).toBeCloseTo(next[0], 4);
    other.setTarget(undefined);
    page.destroy();
  });

  it('insetMap 默认跟随主图并在关闭跟随保持固定总览', () => {
    const { host, page, olMap } = newPage();
    const inset = page.map.insetMap([116.36, 39.87, 116.44, 39.95], { title: '画中画', size: [200, 140] });
    expect(host.querySelector('.wgs-inset-title')?.textContent).toBe('画中画');
    const insetMap = inset.map as OlMap;
    expect(inset.syncEnabled).toBe(true);
    const next = fromLonLat([120.5, 30.5]);
    olMap.getView().setCenter(next);
    expect(insetMap.getView().getCenter()?.[0]).toBeCloseTo(next[0], 4);
    expect(insetMap.getView().getResolution()!).toBeGreaterThan(olMap.getView().getResolution()!);
    // 视野框图层存在
    expect(insetMap.getLayers().getArray().some((l) => l.getZIndex() === 2000)).toBe(true);
    inset.setSync(false);
    const frozen = insetMap.getView().getCenter()?.[0];
    olMap.getView().setCenter(fromLonLat([118, 32]));
    expect(insetMap.getView().getCenter()?.[0]).toBeCloseTo(frozen!, 4);
    inset.remove();
    page.destroy();
  });

  it('magnifier 默认随主图平移与缩放，setPosition 保持相对偏移', () => {
    const { host, page, olMap } = newPage();
    const mag = page.map.magnifier(116.4, 39.9, 3, { size: 140 });
    expect(host.querySelector('.wgs-magnifier')).not.toBeNull();
    const magMap = mag.map as OlMap;
    const mainRes = olMap.getView().getResolution()!;
    expect(magMap.getView().getResolution()!).toBeCloseTo(mainRes / 3, 4);
    const next = fromLonLat([120.5, 30.5]);
    olMap.getView().setCenter(next);
    expect(magMap.getView().getCenter()?.[0]).toBeCloseTo(next[0], 4);
    mag.setPosition(120.6, 30.6);
    olMap.getView().setCenter(fromLonLat([119, 31]));
    expect(magMap.getView().getCenter()?.[0]).toBeCloseTo(fromLonLat([119.1, 31.1])[0], 3);
    mag.setFactor(4);
    expect(magMap.getView().getResolution()!).toBeCloseTo(olMap.getView().getResolution()! / 4, 4);
    mag.remove();
    page.destroy();
  });

  it('differenceHighlight 差异结果进入图层记录表', () => {
    const { page } = newPage();
    const wktA = 'POLYGON((116.36 39.89, 116.40 39.89, 116.40 39.93, 116.36 39.93, 116.36 39.89))';
    const wktB = 'POLYGON((116.38 39.91, 116.42 39.91, 116.42 39.95, 116.38 39.95, 116.38 39.91))';
    const h = page.map.differenceHighlight(wktA, wktB, { id: 'diff-test' });
    expect(h.result.features.length).toBe(1);
    const rec = (page.map as unknown as { records: Map<string, { source?: { getFeatures(): unknown[] } }> }).records.get('diff-test');
    expect(rec?.source?.getFeatures().length).toBe(1);
    h.remove();
    expect((page.map as unknown as { records: Map<string, unknown> }).records.has('diff-test')).toBe(false);
    page.destroy();
  });
});
