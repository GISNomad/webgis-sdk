import { describe, expect, it } from 'vitest';
import { OlEngine } from '../src/engines/ol/ol-engine';
import { parseCoordList, parseCsvWithCoords } from '../src/shared/data-parsers';

function makeEngine(): OlEngine {
  const host = document.createElement('div');
  host.style.width = '800px';
  host.style.height = '600px';
  document.body.appendChild(host);
  return new OlEngine(host, { center: [116.4, 39.9], zoom: 10 });
}

const KML = `<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Placemark><name>P1</name><Point><coordinates>116.4,39.9</coordinates></Point></Placemark>
</Document></kml>`;

const GPX = `<gpx version="1.1" creator="vitest" xmlns="http://www.topografix.com/GPX/1/1">
  <wpt lat="39.9" lon="116.4"><name>P1</name></wpt>
</gpx>`;

const TOPOJSON = {
  type: 'Topology',
  transform: { scale: [0.001, 0.001], translate: [116, 39] },
  arcs: [[[0, 0], [1000, 0], [0, 1000], [-1000, 0], [0, -1000]]],
  objects: { region: { type: 'Polygon', arcs: [[0]] } },
};

describe('A 类数据解析纯逻辑', () => {
  it('CSV 自动识别中英文经纬度列、引号与数值属性', () => {
    const csv = 'name,经度,纬度,pop\n"天安门,北京",116.397,39.908,88\n无效行,abc,def,0\n故宫,116.397,39.916,96';
    const features = parseCsvWithCoords(csv);
    expect(features).toHaveLength(2);
    expect(features[0].geometry).toEqual({ type: 'Point', coordinates: [116.397, 39.908] });
    expect(features[0].properties).toEqual({ name: '天安门,北京', pop: 88 });
    expect(features[1].properties?.pop).toBe(96);
  });

  it('坐标数组按嵌套深度推断或显式指定几何类型', () => {
    expect(parseCoordList([116.4, 39.9])[0].geometry).toEqual({ type: 'Point', coordinates: [116.4, 39.9] });
    expect(parseCoordList([[116.4, 39.9], [116.5, 39.9]])[0].geometry?.type).toBe('LineString');
    expect(parseCoordList([[[116.4, 39.9], [116.5, 39.9], [116.5, 40.0], [116.4, 39.9]]])[0].geometry?.type).toBe('Polygon');
    expect(parseCoordList([[116.4, 39.9], [116.5, 39.9]], { geometryType: 'MultiPoint' })[0].geometry?.type).toBe('MultiPoint');
  });
});

/** 构造最小合法 point shapefile zip（STORE 无压缩），用于验证 A9 真实解析 */
function makeMinimalShapefileZip(): ArrayBuffer {
  const crc32 = (bytes: Uint8Array): number => {
    let c = 0xffffffff;
    for (const b of bytes) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const shp = new Uint8Array(128);
  const sv = new DataView(shp.buffer);
  sv.setInt32(0, 9994, false);
  sv.setInt32(24, 64, false);
  sv.setInt32(28, 1000, true);
  sv.setInt32(32, 1, true);
  sv.setFloat64(36, 116.4, true); sv.setFloat64(44, 39.9, true);
  sv.setFloat64(52, 116.4, true); sv.setFloat64(60, 39.9, true);
  sv.setInt32(100, 1, false);
  sv.setInt32(104, 10, false);
  sv.setInt32(108, 1, true);
  sv.setFloat64(112, 116.4, true); sv.setFloat64(120, 39.9, true);

  const shx = new Uint8Array(108);
  const hv = new DataView(shx.buffer);
  hv.setInt32(0, 9994, false);
  hv.setInt32(24, 54, false);
  hv.setInt32(28, 1000, true);
  hv.setInt32(32, 1, true);
  hv.setFloat64(36, 116.4, true); hv.setFloat64(44, 39.9, true);
  hv.setFloat64(52, 116.4, true); hv.setFloat64(60, 39.9, true);
  hv.setInt32(100, 50, false);
  hv.setInt32(104, 10, false);

  const dbf = new Uint8Array(66 + 21 + 1);
  const dv = new DataView(dbf.buffer);
  dv.setUint8(0, 3);
  dv.setUint8(1, 26); dv.setUint8(2, 12); dv.setUint8(3, 23);
  dv.setInt32(4, 1, true);
  dv.setInt16(8, 65, true);
  dv.setInt16(10, 21, true);
  dbf.set(new TextEncoder().encode('NAME'), 32);
  dbf[43] = 'C'.charCodeAt(0);
  dv.setUint8(48, 20);
  dbf[64] = 0x0d;
  dbf[66] = 0x20;
  dbf.set(new TextEncoder().encode('P1'), 67);
  dbf[87] = 0x1a;

  const files: Record<string, Uint8Array> = { 'points.shp': shp, 'points.shx': shx, 'points.dbf': dbf };
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    const nb = enc.encode(name);
    const crc = crc32(data);
    const local = new Uint8Array(30 + nb.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true); lv.setUint16(26, nb.length, true);
    local.set(nb, 30);
    localParts.push(local, data);
    const cd = new Uint8Array(46 + nb.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true); cv.setUint16(28, nb.length, true);
    cv.setUint32(42, offset, true); cd.set(nb, 46);
    centralParts.push(cd);
    offset += local.length + data.length;
  }
  const cdSize = centralParts.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 3, true); ev.setUint16(10, 3, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  const all = [...localParts, ...centralParts, eocd];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out.buffer;
}

describe('A 类数据上图 API（OL 引擎）', () => {
  it('A7 addCsvWithCoords 与 A6 addCoordList 生成可查询图层', () => {
    const engine = makeEngine();
    const csvHandle = engine.addCsvWithCoords('name,lng,lat\nP1,116.4,39.9\nP2,116.41,39.91', { id: 'csv-layer' });
    expect(csvHandle.id).toBe('csv-layer');
    expect(engine.getServiceStatus('csv-layer')).toBe('loaded');
    expect(engine.queryByPoint(116.4, 39.9).some((f) => f.properties?.name === 'P1')).toBe(true);

    const lineHandle = engine.addCoordList([[116.4, 39.9], [116.5, 39.9]], { id: 'line-layer', geometryType: 'LineString' });
    expect(lineHandle.id).toBe('line-layer');
    const gj = engine.toGeoJSON('line-layer') as { features: Array<{ geometry: { type: string } }> };
    expect(gj.features[0].geometry.type).toBe('LineString');
    engine.destroy();
  });

  it('A2 WKB、A4 KML、A5 GPX、A8 TopoJSON 均可解析上图', () => {
    const engine = makeEngine();
    const wkb = engine.addWkb('0101000000000000000000F03F0000000000000040', { id: 'wkb-layer' });
    expect(wkb.id).toBe('wkb-layer');
    expect((engine.toGeoJSON('wkb-layer') as { features: unknown[] }).features).toHaveLength(1);

    expect(engine.addKml(KML, { id: 'kml-layer' }).id).toBe('kml-layer');
    expect((engine.toGeoJSON('kml-layer') as { features: Array<{ properties: { name?: string } }> }).features[0].properties.name).toBe('P1');

    expect(engine.addGpx(GPX, { id: 'gpx-layer' }).id).toBe('gpx-layer');
    expect((engine.toGeoJSON('gpx-layer') as { features: unknown[] }).features.length).toBeGreaterThan(0);

    expect(engine.addTopoJSON(TOPOJSON, { id: 'topo-layer', objectName: 'region' }).id).toBe('topo-layer');
    expect((engine.toGeoJSON('topo-layer') as { features: Array<{ geometry: { type: string } }> }).features[0].geometry.type).toBe('Polygon');
    engine.destroy();
  });

  it('A9 addShapefile 解析最小 zip 并生成矢量图层', async () => {
    const engine = makeEngine();
    const h = await engine.addShapefile(makeMinimalShapefileZip(), { id: 'shp-layer' });
    expect(h.id).toBe('shp-layer');
    const gj = engine.toGeoJSON('shp-layer') as { features: Array<{ geometry: { type: string; coordinates: number[] }; properties: { NAME?: string } }> };
    expect(gj.features).toHaveLength(1);
    expect(gj.features[0].geometry.type).toBe('Point');
    expect(gj.features[0].geometry.coordinates[0]).toBeCloseTo(116.4, 4);
    expect(gj.features[0].properties.NAME?.trim()).toBe('P1');
    engine.destroy();
  });

  it('A10 addCustomSource 支持自定义 features 与声明式 XYZ', () => {
    const engine = makeEngine();
    const h = engine.addCustomSource({
      kind: 'vector',
      features: [{ type: 'Feature', properties: { name: 'C1' }, geometry: { type: 'Point', coordinates: [116.4, 39.9] } }],
    }, { id: 'custom-vector' });
    expect(h.id).toBe('custom-vector');
    expect(engine.queryByPoint(116.4, 39.9).some((f) => f.properties?.name === 'C1')).toBe(true);
    expect(engine.addCustomSource({ kind: 'xyz', url: 'https://example.com/{z}/{x}/{y}.png' }, { id: 'custom-xyz' }).id).toBe('custom-xyz');
    engine.destroy();
  });

  it('A11 removeFeature 与 A12 clearData 按 id / 类型清理要素', () => {
    const engine = makeEngine();
    engine.addCsvWithCoords('name,lng,lat\nP1,116.4,39.9\nP2,116.41,39.91', { id: 'c1' });
    engine.addCoordList([116.42, 39.92], { id: 'p1' });
    const gj = engine.toGeoJSON('c1') as { features: Array<{ id: string }> };
    expect(engine.removeFeature(gj.features[0].id)).toBe(true);
    expect(engine.removeFeature('not-exist')).toBe(false);
    expect((engine.toGeoJSON('c1') as { features: unknown[] }).features).toHaveLength(1);
    expect(engine.clearData('csv')).toBe(1);
    expect(engine.clearData()).toBe(1);
    engine.destroy();
  });
});

describe('F2 / F3 / F5 交互 API（OL 引擎）', () => {
  it('F2 addLabel 为点/线/面生成标注要素', () => {
    const engine = makeEngine();
    const lineLabel = engine.addLabel('LINESTRING(116.3 39.9, 116.5 39.9)', '长安街', { id: 'label-line' });
    expect(lineLabel.id).toBe('label-line');
    const f = (engine.toGeoJSON('label-line') as { features: Array<{ geometry: { coordinates: number[] } }> }).features[0];
    expect(f.geometry.type).toBe('Point');
    expect(f.geometry.coordinates[0]).toBeCloseTo(116.4, 5);

    const polyLabel = engine.addLabel('POLYGON((116.3 39.8,116.5 39.8,116.5 40.0,116.3 40.0,116.3 39.8))', '区域', { id: 'label-poly' });
    expect(polyLabel.id).toBe('label-poly');
    engine.destroy();
  });

  it('F3 highlight 按要素 id 高亮并可撤销', () => {
    const engine = makeEngine();
    engine.addCsvWithCoords('name,lng,lat\nP1,116.4,39.9', { id: 'points' });
    const fid = (engine.toGeoJSON('points') as { features: Array<{ id: string }> }).features[0].id;
    const handle = engine.highlight(fid, { layerId: 'points' });
    expect(handle).not.toBeNull();
    expect(handle?.featureId).toBe(fid);
    expect(engine.highlight('not-exist')).toBeNull();
    handle?.remove();
    engine.destroy();
  });

  it('F5 pickFeature 契约存在并按像素返回要素', () => {
    const engine = makeEngine();
    engine.addCsvWithCoords('name,lng,lat\nP1,116.4,39.9', { id: 'pick-layer' });
    engine.map.updateSize();
    engine.map.renderSync();
    const px = engine.map.getPixelFromCoordinate([116.4 * 20037508.34 / 180, 39.9 * 20037508.34 / 180]);
    if (px) {
      const hit = engine.pickFeature(px, { layerIds: ['pick-layer'], hitTolerance: 6 });
      expect(hit?.layerId).toBe('pick-layer');
      expect(hit?.feature.properties?.name).toBe('P1');
      expect(hit?.feature.geometry?.type).toBe('Point');
    }
    expect(engine.pickFeature([-999, -999])).toBeNull();
    engine.destroy();
  });
});
