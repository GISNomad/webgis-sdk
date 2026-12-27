import { beforeAll, describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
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

const POINTS = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { name: 'A' }, geometry: { type: 'Point', coordinates: [116.4, 39.9] } },
  ],
};

function newPage() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const page = createMapPage(host, {
    engine: 'ol',
    view: { center: [116.4, 39.9], zoom: 10 },
    layers: [
      { id: 'l1', type: 'geojson', data: POINTS },
      { id: 'l2', type: 'geojson', data: POINTS },
      { id: 'l3', type: 'geojson', data: POINTS },
    ],
    panels: { layers: { position: 'right', opened: true }, layerTreeDraggable: true },
  });
  return { host, page };
}

describe('图层组与图层树', () => {
  it('getLayerTree 返回分组层级，组内子图层不重复出现在顶层', () => {
    const { page } = newPage();
    const group = page.map.layerGroup('演示分组', ['l1', 'l2']);
    const tree = page.map.getLayerTree();
    const groupNode = tree.find((n) => n.id === group.id);
    expect(groupNode?.isGroup).toBe(true);
    expect(groupNode?.name).toBe('演示分组');
    expect(groupNode?.children?.map((c) => c.id).sort()).toEqual(['l1', 'l2']);
    expect(tree.filter((n) => !n.isGroup).map((n) => n.id).sort()).toEqual(['l3', 'offline-grid']);
    expect(page.map.getLayerGroup(group.id)).toBe(group);
    page.destroy();
  });

  it('图层组创建后图层面板自动刷新出分组行、子图层行与折叠控件', async () => {
    const { host, page } = newPage();
    const group = page.map.layerGroup('演示分组', ['l1', 'l2']);
    await Promise.resolve();
    const rows = [...host.querySelectorAll<HTMLElement>('.wgs-layer-row')];
    const groupRow = rows.find((r) => r.dataset.layerId === group.id);
    expect(groupRow?.classList.contains('wgs-layer-group')).toBe(true);
    expect(groupRow?.querySelector('.wgs-group-toggle')).toBeTruthy();
    expect(groupRow?.querySelector('.wgs-group-count')?.textContent).toBe('2');
    expect(host.querySelector('.wgs-layer-row[data-parent-id="' + group.id + '"]')).toBeTruthy();

    const groupToggle = () => host.querySelector<HTMLButtonElement>(
      `.wgs-layer-row[data-layer-id="${group.id}"] .wgs-group-toggle`)!;
    groupToggle().click();
    expect(host.querySelector('.wgs-layer-row[data-parent-id="' + group.id + '"]')).toBeNull();
    groupToggle().click();
    expect(host.querySelectorAll('.wgs-layer-row[data-parent-id="' + group.id + '"]').length).toBe(2);

    group.setVisible(false);
    await Promise.resolve();
    const updated = host.querySelector<HTMLInputElement>(`.wgs-layer-row[data-layer-id="${group.id}"] input[type="checkbox"]`);
    expect(updated?.checked).toBe(false);
    page.destroy();
  });

  it('运行时 setPanels 开启 layerTreeDraggable 后行可拖拽', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const page = createMapPage(host, {
      engine: 'ol',
      view: { center: [116.4, 39.9], zoom: 10 },
      layers: [{ id: 'l1', type: 'geojson', data: POINTS }],
      panels: { layers: { position: 'right', opened: true }, layerTreeDraggable: false },
    });
    expect(typeof host.querySelector<HTMLElement>('.wgs-layer-row')?.ondrop).not.toBe('function');
    page.shell.setPanels({ layers: { position: 'right', opened: true }, layerTreeDraggable: true });
    expect(typeof host.querySelector<HTMLElement>('.wgs-layer-row')?.ondrop).toBe('function');
    page.destroy();
  });

  it('拖拽顶层图层到分组行加入分组，拖拽组内图层到顶层行移出分组', async () => {
    const { host, page } = newPage();
    const group = page.map.layerGroup('演示分组', ['l1']);
    await Promise.resolve();
    const row = (id: string) => host.querySelector<HTMLElement>(`.wgs-layer-row[data-layer-id="${id}"]`)!;

    row('l3').dispatchEvent(new Event('dragstart', { bubbles: true }));
    row(group.id).dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
    row(group.id).dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    await Promise.resolve();
    expect(group.layerIds).toContain('l3');
    expect(host.querySelector(`.wgs-layer-row[data-layer-id="l3"][data-parent-id="${group.id}"]`)).toBeTruthy();

    row('l3').dispatchEvent(new Event('dragstart', { bubbles: true }));
    row('l2').dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
    row('l2').dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    await Promise.resolve();
    expect(group.layerIds).not.toContain('l3');
    expect(host.querySelector('.wgs-layer-row[data-layer-id="l3"][data-parent-id=""]')).toBeTruthy();
    page.destroy();
  });
});
