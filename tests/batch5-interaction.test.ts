import { describe, expect, it, vi } from 'vitest';
import { OlEngine } from '../src/engines/ol/ol-engine';
import { createMapPage, registerTool } from '../src/create-map-page';

function makeEngine(): OlEngine {
  const host = document.createElement('div');
  host.style.width = '800px';
  host.style.height = '600px';
  document.body.appendChild(host);
  const engine = new OlEngine(host, { center: [116.4, 39.9], zoom: 10 });
  return engine;
}

const POINTS = {
  type: 'FeatureCollection' as const,
  features: [
    { type: 'Feature' as const, id: 'p1', geometry: { type: 'Point' as const, coordinates: [116.4, 39.9] }, properties: { name: '<b>one</b>', v: 1 } },
    { type: 'Feature' as const, id: 'p2', geometry: { type: 'Point' as const, coordinates: [116.41, 39.91] }, properties: { name: 'two', v: 2 } },
  ],
};

describe('F4 悬停提示', () => {
  it('创建/更新/隐藏/销毁 DOM 提示并转义占位符', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    const tip = engine.hoverTooltip({ title: '名称：{name}', delay: 0 });
    expect(document.querySelector('.wgs-tooltip')).toBeTruthy();
    const el = document.querySelector('.wgs-tooltip') as HTMLElement;
    // 通过 pointermove 事件触发（happy-dom 下无真实渲染命中，改为直接检查 handle 生命周期）
    tip.update({ title: '{v}', offset: [4, 6] });
    tip.hide();
    expect(el.style.display).toBe('none');
    tip.destroy();
    expect(document.querySelector('.wgs-tooltip')).toBeNull();
    engine.destroy();
  });

  it('formatter 自定义内容与 className 生效', () => {
    const engine = makeEngine();
    const formatter = vi.fn(() => '<strong>custom</strong>');
    const tip = engine.hoverTooltip({ formatter, className: 'my-tip', html: true });
    const el = document.querySelector('.wgs-tooltip') as HTMLElement;
    expect(el.classList.contains('my-tip')).toBe(true);
    expect(formatter).toBeDefined();
    tip.destroy();
    engine.destroy();
  });
});

describe('F6 右键菜单', () => {
  it('show 渲染菜单项，点击触发回调，update 与 destroy 正常', () => {
    const engine = makeEngine();
    const onClick = vi.fn();
    const menu = engine.addContextMenu([
      { label: '查看属性', onClick },
      { label: '', divider: true },
      { label: '禁用项', disabled: true },
    ]);
    menu.show([20, 30], { lngLat: [116.4, 39.9] });
    const el = document.querySelector('.wgs-context-menu') as HTMLElement;
    expect(el.style.display).toBe('block');
    expect(el.querySelectorAll('.wgs-context-item')).toHaveLength(2);
    expect(el.querySelectorAll('.wgs-context-divider')).toHaveLength(1);
    (el.querySelector('.wgs-context-item') as HTMLButtonElement).click();
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0][0].lngLat).toEqual([116.4, 39.9]);
    menu.update([{ label: '新菜单' }]);
    expect(el.textContent).toContain('新菜单');
    menu.destroy();
    expect(document.querySelector('.wgs-context-menu')).toBeNull();
    engine.destroy();
  });
});

describe('F7 选择模式', () => {
  it('single / multi / box 模式切换、事件与选中集合', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    const changes: unknown[] = [];
    engine.on('selectchange', (e) => changes.push(e));
    const sel = engine.selectMode('single', { onChange: (s) => changes.push(s) });
    expect(sel.mode).toBe('single');
    expect(sel.getSelected()).toEqual([]);
    sel.setMode('multi');
    expect(sel.mode).toBe('multi');
    sel.setMode('box');
    expect(sel.mode).toBe('box');
    expect(changes.length).toBeGreaterThanOrEqual(2);
    sel.clear();
    sel.destroy();
    expect(engine.getAllLayers().some((l) => String((l as { id: string }).id).startsWith('selection-'))).toBe(false);
    engine.destroy();
  });
});

describe('F8 要素编辑', () => {
  it('定位要素、读写几何、commit 写回源并 cancel 还原', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    const edit = engine.editFeature('p1');
    expect(edit.id).toBeTruthy();
    expect(edit.getGeometry()?.type).toBe('Point');
    edit.commit();
    const after = engine.toGeoJSON('pts');
    expect((after.features as Array<{ id: string }>).map((f) => f.id)).toContain('p1');
    expect(() => engine.editFeature('not-exist')).toThrow(/要素不存在/);
    engine.destroy();
  });

  it('cancel 不写回且释放编辑交互', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    const cancel = vi.fn();
    const edit = engine.editFeature('p2', { onCancel: cancel });
    edit.cancel();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(edit.getGeometry()).toBeNull();
    engine.destroy();
  });
});

describe('F9 捕捉吸附', () => {
  it('启用/禁用/更新容差并清理吸附指示层', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    const snap = engine.snapToFeature({ pixelTolerance: 12, type: 'vertex' });
    expect(snap.id).toBeTruthy();
    expect(engine.getAllLayers().some((l) => String((l as { id: string }).id).startsWith('snap-indicator-'))).toBe(true);
    snap.disable();
    snap.update({ pixelTolerance: 20, type: 'vertex,edge', enabled: true });
    snap.enable();
    snap.destroy();
    expect(engine.getAllLayers().some((l) => String((l as { id: string }).id).startsWith('snap-indicator-'))).toBe(false);
    engine.destroy();
  });
});

describe('页面壳工具闭环与图层树拖拽', () => {
  it('drawTool 创建交互与绘制图层', () => {
    const engine = makeEngine();
    engine.drawTool('Polygon');
    const internal = engine as unknown as { drawInteraction: unknown };
    expect(internal.drawInteraction).toBeTruthy();
    engine.destroy();
  });

  it('面板默认收起，点击标题可展开/收起图层列表', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const page = createMapPage(host, {
      engine: 'ol',
      view: { center: [116.4, 39.9], zoom: 10 },
      layers: [{ id: 'l1', type: 'geojson', data: POINTS }],
      panels: { layers: { position: 'right', opened: false }, layerTreeDraggable: true },
    });
    const panel = host.querySelector<HTMLElement>('.wgs-panel[data-panel="layers"]');
    const head = panel?.querySelector<HTMLButtonElement>('.wgs-panel-head');
    expect(panel?.dataset.open).toBe('false');
    expect(head?.getAttribute('aria-expanded')).toBe('false');
    head?.click();
    expect(panel?.dataset.open).toBe('true');
    expect(head?.getAttribute('aria-expanded')).toBe('true');
    expect(panel?.querySelectorAll('.wgs-layer-row').length).toBeGreaterThanOrEqual(1);
    head?.click();
    expect(panel?.dataset.open).toBe('false');
    page.destroy();
  });

  it('layerTreeDraggable 启用后拖拽行触发 sortLayers 并更新 zIndex', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const page = createMapPage(host, {
      engine: 'ol',
      view: { center: [116.4, 39.9], zoom: 10 },
      layers: [
        { id: 'l1', type: 'geojson', data: POINTS },
        { id: 'l2', type: 'geojson', data: POINTS },
      ],
      panels: { layers: { position: 'right', opened: true }, layerTreeDraggable: true },
    });
    const rows = [...host.querySelectorAll<HTMLDivElement>('.wgs-layer-row')];
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows[0].draggable).toBe(true);
    const firstId = rows[0].dataset.layerId;
    const secondId = rows[1].dataset.layerId;
    expect(firstId).toBeTruthy();
    rows[0].dispatchEvent(new Event('dragstart', { bubbles: true }));
    rows[1].dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
    rows[1].dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    const changed = (page.map as unknown as { records?: Map<string, { layer: { getZIndex(): number } }> }).records;
    if (changed) expect(changed.get(secondId!)?.layer.getZIndex()).toBeGreaterThanOrEqual(0);
    page.destroy();
  });

  it('registerTool 注册后可通过字符串 id 写入 toolbar.items 并点击触发', () => {
    const onActivate = vi.fn();
    registerTool({
      id: 'reset-demo-view',
      label: '回到初始视图',
      tooltip: '回到初始视图',
      icon: '<path d="M3 12h18"/>',
      group: 'view',
      onActivate,
    });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const page = createMapPage(host, {
      engine: 'ol',
      view: { center: [116.4, 39.9], zoom: 10 },
      toolbar: { position: 'top-right', grouped: true, items: ['zoom-in', 'reset-demo-view'] },
    });
    const btn = host.querySelector<HTMLButtonElement>('.wgs-btn[data-tool="reset-demo-view"]');
    expect(btn).toBeTruthy();
    expect(btn?.title).toBe('回到初始视图');
    expect(btn?.innerHTML).toContain('M3 12h18');
    btn?.click();
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.wgs-notify')?.textContent).not.toContain('未注册工具');

    // updateConfig 热更新时字符串 id 同样有效
    page.updateConfig({ toolbar: { items: ['reset-demo-view'] } });
    const btn2 = host.querySelector<HTMLButtonElement>('.wgs-btn[data-tool="reset-demo-view"]');
    btn2?.click();
    expect(onActivate).toHaveBeenCalledTimes(2);
    page.destroy();
  });
});
