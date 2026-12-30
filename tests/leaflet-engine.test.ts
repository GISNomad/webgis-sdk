/** Leaflet 引擎契约、图层与纯逻辑单测 */

import { describe, expect, it } from 'vitest';
import {
  LEAFLET_CAPABILITY_MATRIX, LEAFLET_ENGINE_ID, createLeafletEngine, createLeafletMapPage,
} from '../src/leaflet';
import { SdkError } from '../src/types/common';
import {
  fromLatLng, fromLatLngBounds, isBounds, isLngLat, mergeBounds,
  normalizeUrlTemplate, styleToPathOptions, toLatLng, toLatLngBounds,
} from '../src/engines/leaflet/leaflet-utils';
import { paneZIndex } from '../src/engines/leaflet/leaflet-layers';

function host(): HTMLElement {
  const el = document.createElement('div');
  el.style.width = '800px';
  el.style.height = '600px';
  document.body.appendChild(el);
  return el;
}

const GEO = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { name: 'A', pop: 88 }, geometry: { type: 'Point', coordinates: [116.38, 39.90] } },
    { type: 'Feature', properties: { name: 'B', pop: 96 }, geometry: { type: 'Point', coordinates: [116.42, 39.92] } },
  ],
};

describe('Leaflet 工具函数', () => {
  it('坐标与范围按 [lng, lat] ↔ [lat, lng] 转换', () => {
    expect(toLatLng([116.4, 39.9])).toEqual([39.9, 116.4]);
    expect(fromLatLng({ lng: 116.4, lat: 39.9 })).toEqual([116.4, 39.9]);
    expect(toLatLngBounds([116, 39, 117, 40])).toEqual([[39, 116], [40, 117]]);
    expect(fromLatLngBounds({ getWest: () => 116, getSouth: () => 39, getEast: () => 117, getNorth: () => 40 } as never))
      .toEqual([116, 39, 117, 40]);
    expect(mergeBounds([[116, 39, 117, 40], [115, 38, 118, 41]])).toEqual([115, 38, 118, 41]);
    expect(isBounds([1, 2, 3, 4])).toBe(true);
    expect(isLngLat([116.4, 39.9])).toBe(true);
    expect(isBounds([116.4, 39.9])).toBe(false);
  });

  it('瓦片子域模板转换为 Leaflet {s}', () => {
    expect(normalizeUrlTemplate('https://t{0-7}.tianditu.gov.cn/{z}/{x}/{y}'))
      .toEqual({ url: 'https://t{s}.tianditu.gov.cn/{z}/{x}/{y}', subdomains: ['0', '1', '2', '3', '4', '5', '6', '7'] });
    expect(normalizeUrlTemplate('https://{a-c}.example.com/{z}/{x}/{y}').subdomains).toEqual(['a', 'b', 'c']);
    expect(normalizeUrlTemplate('https://example.com/{z}/{x}/{y}').subdomains).toBeUndefined();
  });

  it('样式表达式与 pane z-index 映射', () => {
    const s = styleToPathOptions({ circleRadius: 12, circleColor: '#2563eb', fillColor: 'rgba(37,99,235,0.4)', lineWidth: 3 });
    expect(s.radius).toBe(12);
    expect(s.color).toBe('#2563eb');
    expect(s.weight).toBe(3);
    expect(s.fillOpacity).toBeCloseTo(0.4);
    expect(paneZIndex(-100)).toBe(110);
    expect(paneZIndex(0)).toBe(210);
    expect(paneZIndex(10000)).toBe(699);
  });
});

describe('LeafletEngine 能力契约', () => {
  it('入口标识与能力矩阵', () => {
    expect(LEAFLET_ENGINE_ID).toBe('leaflet');
    expect(LEAFLET_CAPABILITY_MATRIX['layer:imagery'].supported).toBe(true);
    expect(LEAFLET_CAPABILITY_MATRIX['layer:vector'].supported).toBe(true);
    expect(LEAFLET_CAPABILITY_MATRIX['compare:swipe'].supported).toBe(true);
    expect(LEAFLET_CAPABILITY_MATRIX['export:image'].supported).toBe(true);
    expect(LEAFLET_CAPABILITY_MATRIX['layer:3d-tiles'].supported).toBe(false);
  });

  it('createLeafletMapPage 校验 engine', () => {
    expect(() => createLeafletMapPage(host(), { engine: 'ol' })).toThrowError(SdkError);
  });

  it('引擎模型不支持的能力统一抛 CAPABILITY_UNSUPPORTED', () => {
    const engine = createLeafletEngine(host());
    for (const fn of [
      () => engine.rotateView(45), () => engine.resetRotation(),
      () => engine.add3dTiles('https://example.com/tileset.json'),
      () => engine.addI3s('https://example.com/i3s'),
      () => engine.addTerrain('https://example.com/terrain'),
    ]) {
      try { fn(); expect.fail('应抛 CAPABILITY_UNSUPPORTED'); } catch (e) {
        expect((e as SdkError).code).toBe('CAPABILITY_UNSUPPORTED');
      }
    }
    expect(LEAFLET_CAPABILITY_MATRIX['layer:mvt'].supported).toBe(true);
    expect(LEAFLET_CAPABILITY_MATRIX['layer:thematic'].supported).toBe(true);
    expect(LEAFLET_CAPABILITY_MATRIX['interaction:edit'].supported).toBe(true);
    expect(LEAFLET_CAPABILITY_MATRIX['timeline:basic'].supported).toBe(true);
    expect(LEAFLET_CAPABILITY_MATRIX['composition:overviewMap'].supported).toBe(true);
    engine.destroy();
  });
});

describe('LeafletEngine 图层与视图', () => {
  it('增删图层、显隐、透明度、排序与图层树分组', () => {
    const engine = createLeafletEngine(host(), { view: { center: [116.397, 39.908], zoom: 12 } });
    expect(engine.getViewState().center[0]).toBeCloseTo(116.397, 3);
    expect(engine.getViewState().zoom).toBe(12);

    const xyz = engine.addLayer({ id: 'xyz', name: '街道', type: 'xyz', url: 'https://example.com/{z}/{x}/{y}.png', zIndex: -10 });
    const geo = engine.addLayer({ id: 'geo', name: '样点', type: 'geojson', data: GEO, zIndex: 5 });
    const wkt = engine.addWkt('LINESTRING(116.35 39.90, 116.45 39.90)', { id: 'wkt', name: '线' });
    const csv = engine.addCsvWithCoords('name,lng,lat\nP1,116.39,39.91', { id: 'csv', name: 'CSV' });

    expect(xyz.kind).toBe('tile');
    expect(geo.kind).toBe('vector');
    expect(wkt.status).toBe('ready');
    expect(csv.status).toBe('ready');
    expect(engine.getAllLayers().length).toBe(4);
    expect(engine.getLayerTree().length).toBe(4);

    engine.setLayerVisible('geo', false);
    expect(engine.getLayer('geo')?.visible).toBe(false);
    engine.setLayerOpacity('geo', 0.4);
    expect(engine.getLayer('geo')?.opacity).toBe(0.4);
    engine.setLayerZIndex('geo', 20);
    expect(engine.getLayer('geo')?.zIndex).toBe(20);
    expect(engine.getLayerTree()[0].id).toBe('geo');

    const group = engine.layerGroup('业务组', ['geo', 'wkt']);
    expect(group.layerIds).toEqual(['geo', 'wkt']);
    const tree = engine.getLayerTree();
    expect(tree.some((n) => n.isGroup && n.name === '业务组' && n.children?.length === 2)).toBe(true);
    group.setVisible(false);
    expect(engine.getLayer('wkt')?.visible).toBe(false);

    engine.sortLayers(['csv', 'xyz', 'wkt', 'geo']);
    expect(engine.getLayer('csv')?.zIndex).toBe(0);
    engine.removeLayer('csv');
    expect(engine.getLayer('csv')).toBeUndefined();
    engine.destroy();
  });

  it('离线经纬网底图切换与混合模式', () => {
    const engine = createLeafletEngine(host());
    engine.switchBasemap({ id: 'offline-grid', name: '离线经纬网', def: { id: 'offline-grid', type: 'custom', metadata: { offlineGrid: true } } });
    expect(engine.getLayer('offline-grid')?.status).toBe('ready');
    expect(engine.getServiceStatus('offline-grid')).toBe('loaded');
    expect(engine.getServiceStatus('missing')).toBe('idle');
    engine.layerBlend('offline-grid', 'multiply');
    engine.layerBlend('offline-grid', 'normal');
    engine.destroy();
  });

  it('视图定位、状态序列化与数据反导', () => {
    const engine = createLeafletEngine(host(), { view: { center: [116.397, 39.908], zoom: 12 } });
    engine.zoomBy(1);
    expect(engine.getZoom()).toBe(13);
    engine.addGeoJSON(GEO, { id: 'geo', name: '样点' });
    expect(engine.fitToLayer('geo')).toBe(true);
    expect(engine.fitToLayers(['geo', 'missing'])).toBe(true);
    expect(engine.fitToLayer('missing')).toBe(false);
    const b = engine.getBounds();
    expect(isBounds(b)).toBe(true);

    const state = engine.serializeState();
    expect(state.layers.some((l) => l.id === 'geo')).toBe(true);
    engine.restoreState(state);
    expect(engine.toGeoJSON('geo')).toMatchObject({ type: 'FeatureCollection' });
    expect(String(engine.toWkt('geo'))).toContain('POINT');
    expect(engine.toKml('geo')).toContain('<Placemark>');
    expect(engine.getFeaturesInExtent([116, 39, 117, 40]).length).toBeGreaterThan(0);
    engine.destroy();
  });

  it('事件总线、弹窗、绘制与分析复用核心算法', () => {
    const engine = createLeafletEngine(host(), { view: { center: [116.397, 39.908], zoom: 12 } });
    const seen: string[] = [];
    engine.on('layer:change', (e) => seen.push((e as { action?: string }).action ?? ''));
    engine.addGeoJSON(GEO, { id: 'geo' });
    expect(seen).toContain('add');

    const popup = engine.addPopup([116.397, 39.908], '<b>测试</b>');
    expect(popup.id).toBeTruthy();
    popup.update('<i>更新</i>');
    popup.remove();

    expect(() => engine.drawTool('Polygon')).not.toThrow();
    const draw = engine.draw({ type: 'point' });
    expect(draw.type).toBe('point');
    draw.destroy();
    const buf = engine.buffer('POINT(116.397 39.908)', 500);
    expect(buf.features.length).toBe(1);
    expect(engine.difference(
      'POLYGON((116 39, 117 39, 117 40, 116 40, 116 39))',
      'POLYGON((116.5 39, 117.5 39, 117.5 40, 116.5 40, 116.5 39))',
    ).features.length).toBeGreaterThan(0);
    expect(engine.queryByCircle([116.397, 39.908], 3000)).toBeInstanceOf(Array);
    expect(engine.getWktBounds('POINT(116.4 39.9)')).toEqual([116.4, 39.9, 116.4, 39.9]);
    expect(engine.getWktPoints('POINT(116.4 39.9)')).toEqual([[116.4, 39.9]]);
    engine.destroy();
  });
});
