/** Cesium 本轮补齐能力单测：服务、卷帘与视图历史（无需 WebGL） */

import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Cesium from 'cesium';
import { createCesiumServices } from '../src/engines/cesium/cesium-services';
import { createCesiumSwipe } from '../src/engines/cesium/cesium-swipe';
import type { CesiumEngine } from '../src/engines/cesium/cesium-engine';
import type { CesiumLayerManager, CesiumLayerRecord } from '../src/engines/cesium/cesium-layers';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

function mockEngine() {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const engine = {
    addLayer: (...args: unknown[]) => calls.push({ method: 'addLayer', args }),
    removeLayer: (...args: unknown[]) => calls.push({ method: 'removeLayer', args }),
    setLayerVisible: (...args: unknown[]) => calls.push({ method: 'setLayerVisible', args }),
    setLayerOpacity: (...args: unknown[]) => calls.push({ method: 'setLayerOpacity', args }),
    on: vi.fn(),
    off: vi.fn(),
  } as unknown as CesiumEngine;
  Object.assign(engine, createCesiumServices(engine));
  return { engine, calls };
}

describe('Cesium 服务补齐', () => {
  it('解析 WMTS Capabilities 并按图层构建调用', async () => {
    const xml = `<?xml version="1.0"?>
      <Capabilities version="1.0.0">
        <Contents>
          <Layer>
            <Title>天地图影像</Title>
            <Identifier>img</Identifier>
            <Format>image/jpeg</Format>
            <Style isDefault="true"><Identifier>default</Identifier></Style>
            <TileMatrixSetLink><TileMatrixSet>EPSG:3857</TileMatrixSet></TileMatrixSetLink>
            <WGS84BoundingBox><LowerCorner>-180 -90</LowerCorner><UpperCorner>180 90</UpperCorner></WGS84BoundingBox>
          </Layer>
        </Contents>
      </Capabilities>`;
    globalThis.fetch = vi.fn(async () => new Response(xml, { status: 200 })) as unknown as typeof fetch;
    const { engine, calls } = mockEngine();
    const services = createCesiumServices(engine);

    const cap = await services.getWmtsCapabilities('https://example.com/wmts');
    expect(cap.version).toBe('1.0.0');
    expect(cap.layers).toHaveLength(1);
    expect(cap.layers[0].identifier).toBe('img');
    expect(cap.layers[0].wgs84BoundingBox).toEqual([-180, -90, 180, 90]);

    const handle = await services.addWmtsFromCapabilities('https://example.com/wmts', 'img', { id: 'wmts-img' });
    expect(handle.id).toBe('wmts-img');
    const layerCall = calls.find((c) => c.method === 'addLayer');
    expect(layerCall?.args[0]).toMatchObject({ id: 'wmts-img', type: 'wmts', name: '天地图影像' });
    handle.update({ visible: false, opacity: 0.5 });
    expect(calls.filter((c) => c.method === 'setLayerVisible')).toHaveLength(1);
    expect(calls.filter((c) => c.method === 'setLayerOpacity')).toHaveLength(1);
  });

  it('CSW JSON 结果补齐 returned 字段', async () => {
    const json = JSON.stringify({ numberMatched: 3, records: [{ id: 'r1', title: '一' }, { id: 'r2', title: '二' }] });
    globalThis.fetch = vi.fn(async () => new Response(json, { status: 200 })) as unknown as typeof fetch;
    const { engine } = mockEngine();
    const result = await createCesiumServices(engine).addCsw('https://example.com/csw', { q: 'demo' });
    expect(result.total).toBe(3);
    expect(result.returned).toBe(2);
    expect(result.records[1].title).toBe('二');
  });

  it('批量加载汇总成功与失败并触发 onComplete', async () => {
    const { engine } = mockEngine();
    const services = createCesiumServices(engine);
    let completed = false;
    const result = await services.addServiceBatch([
      { method: 'addTms', args: ['https://example.com/tms/{z}/{x}/{y}.png', { id: 'tms-1' }] },
      { method: 'unknownMethod', args: [], id: 'bad' },
    ], { concurrency: 2, onComplete: () => { completed = true; } });
    expect(result.succeeded).toHaveLength(1);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].error.code).toBe('CAPABILITY_UNSUPPORTED');
    expect(completed).toBe(true);
  });
});

describe('Cesium 单场景影像卷帘', () => {
  function setup() {
    const recA = { id: 'a', visible: true, imagery: { splitDirection: Cesium.SplitDirection.NONE } } as unknown as CesiumLayerRecord;
    const recB = { id: 'b', visible: true, imagery: { splitDirection: Cesium.SplitDirection.NONE } } as unknown as CesiumLayerRecord;
    const records = new Map([['a', recA], ['b', recB]]);
    const layers = {
      get: (id: string) => records.get(id),
      setVisible: (id: string, visible: boolean) => { records.get(id)!.visible = visible; },
    } as unknown as CesiumLayerManager;
    const container = document.createElement('div');
    Object.defineProperty(container, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 400, height: 300 }),
    });
    const viewer = {
      container,
      scene: { splitPosition: 0.5 },
    } as unknown as Cesium.Viewer;
    return { viewer, layers, recA, recB, container };
  }

  it('设置 splitDirection 与 splitPosition，拖动后可恢复', () => {
    const { viewer, layers, recA, recB, container } = setup();
    const changes: number[] = [];
    const state = createCesiumSwipe(viewer, layers, 'a', 'b', {
      position: 30, labelA: '矢量', labelB: '影像',
    });
    state.controller.on('change', (p: unknown) => changes.push((p as { position: number }).position));
    expect(recA.imagery?.splitDirection).toBe(Cesium.SplitDirection.LEFT);
    expect(recB.imagery?.splitDirection).toBe(Cesium.SplitDirection.RIGHT);
    expect(viewer.scene.splitPosition).toBeCloseTo(0.3);
    expect(container.querySelector('.wgs-swipe-divider')).toBeTruthy();

    state.controller.setPosition(75);
    expect(viewer.scene.splitPosition).toBeCloseTo(0.75);
    expect(changes).toEqual([75]);

    state.restore();
    expect(recA.imagery?.splitDirection).toBe(Cesium.SplitDirection.NONE);
    expect(recB.imagery?.splitDirection).toBe(Cesium.SplitDirection.NONE);
    expect(container.querySelector('.wgs-swipe-divider')).toBeNull();
  });

  it('非影像图层明确抛出 CAPABILITY_UNSUPPORTED', () => {
    const { viewer, layers, recA } = setup();
    const bad = { id: 'tiles', visible: true, kind: 'tileset' } as unknown as CesiumLayerRecord;
    const map = new Map([['a', recA], ['tiles', bad]]);
    (layers as unknown as { get: (id: string) => CesiumLayerRecord | undefined }).get = (id) => map.get(id);
    expect(() => createCesiumSwipe(viewer, layers, 'a', 'tiles'))
      .toThrowError(/卷帘仅支持影像图层/);
  });
});
