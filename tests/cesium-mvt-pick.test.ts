/** Cesium MVT 要素拾取与单要素样式控制器单测（无需 WebGL） */

import { describe, expect, it } from 'vitest';
import { CesiumMvtPickController } from '../src/engines/cesium/cesium-mvt-pick';
import { decodePickColorIndex, encodePickColor, type MvtPickedFeature } from '../src/engines/cesium/cesium-mvt';

const hit: MvtPickedFeature = {
  sourceLayer: 'demo',
  featureId: '2/3/1:demo:0',
  properties: { name: '示例面' },
  geometry: {
    type: 'Polygon',
    coordinates: [[[116.39, 39.90], [116.41, 39.90], [116.41, 39.92], [116.39, 39.90]]],
  },
  tile: { z: 2, x: 3, y: 1 },
};

function makeDeps() {
  const entities: Array<Record<string, unknown>> = [];
  const viewer = {
    entities: {
      values: entities,
      add: (opts: Record<string, unknown>) => {
        const e = { ...opts };
        entities.push(e);
        return e;
      },
      remove: (e: Record<string, unknown>) => {
        const i = entities.indexOf(e);
        if (i >= 0) entities.splice(i, 1);
      },
    },
    camera: { positionCartographic: { height: 6_000_000 } },
    isDestroyed: () => false,
  };
  const provider = {
    pickAtLngLat: async () => hit,
    getFeatureById: async (id: string) => id === hit.featureId ? hit : null,
  };
  const records = [{ id: 'mvt1', visible: true, imagery: { imageryProvider: provider } }];
  const ctrl = new CesiumMvtPickController({
    viewer: viewer as never,
    getLayerRecords: () => records as never,
    pickLngLat: () => [116.397, 39.908],
    heightToZoom: (h) => Math.log2(20_000_000 / h),
  });
  return { ctrl, viewer, entities, records, provider };
}

describe('Cesium MVT 像素拾取与单要素样式', () => {
  it('pickAt 返回带图层前缀的要素与 EPSG:4326 几何', async () => {
    const { ctrl } = makeDeps();
    const res = await ctrl.pickAt([120, 80]);
    expect(res?.layerId).toBe('mvt1');
    expect(res?.feature.id).toBe('mvt1:2/3/1:demo:0');
    expect(res?.geometryType).toBe('Polygon');
    expect(res?.feature.properties).toMatchObject({ name: '示例面', sourceLayer: 'demo' });
    expect(res?.feature.geometry).toEqual(hit.geometry);
    expect(await ctrl.pickAt([120, 80], { layerIds: ['other'] })).toBeNull();
  });

  it('隐藏图层不参与像素拾取', async () => {
    const { ctrl, records } = makeDeps();
    records[0].visible = false;
    expect(await ctrl.pickAt([120, 80])).toBeNull();
  });

  it('picking 颜色编解码严格互逆，覆盖跨字节进位', () => {
    const base = 0x101010;
    for (let k = 0; k < 1200; k++) {
      const m = /^rgb\((\d+),(\d+),(\d+)\)$/.exec(encodePickColor(base + k))!;
      expect(decodePickColorIndex(Number(m[1]), Number(m[2]), Number(m[3]))).toBe(k);
    }
  });

  it('setStyle 按要素 id 叠加独立样式并支持精确清除', async () => {
    const { ctrl, entities } = makeDeps();
    expect(await ctrl.setStyle('mvt1', 'mvt1:2/3/1:demo:0', { color: '#ef4444' })).toBe(true);
    expect(entities).toHaveLength(1);
    const e = entities[0];
    expect(e.polygon).toBeTruthy();
    expect((e as { _wgsInternal?: boolean })._wgsInternal).toBe(true);

    expect(await ctrl.setStyle('mvt1', '2/3/1:demo:99')).toBe(false);
    expect(entities).toHaveLength(1);

    ctrl.clearStyle('mvt1', 'mvt1:2/3/1:demo:99');
    expect(entities).toHaveLength(1);
    ctrl.clearStyle('mvt1', 'mvt1:2/3/1:demo:0');
    expect(entities).toHaveLength(0);
  });
});
