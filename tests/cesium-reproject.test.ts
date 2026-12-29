import { describe, expect, it } from 'vitest';
import {
  detectFeatureCrs, detectParamCrs, normalizeCrs, reprojectCoord,
  reprojectGeoJson, toWgs84FeatureCollection, webMercatorToWgs84, wgs84ToWebMercator,
} from '../src/engines/cesium/cesium-reproject';
import { resolveVectorData } from '../src/engines/cesium/cesium-data';
import { bd09ToWgs84, gcj02ToWgs84, gcj02ToBd09, wgs84ToGcj02 } from '../src/shared/coord-transform';

const BEIJING: [number, number] = [116.397, 39.908];

describe('Cesium 数据重投影', () => {
  it('归一化 EPSG / URN / HTTP / 数字 CRS 标识', () => {
    expect(normalizeCrs('EPSG:3857')).toBe('EPSG:3857');
    expect(normalizeCrs('urn:ogc:def:crs:EPSG::3857')).toBe('EPSG:3857');
    expect(normalizeCrs('http://www.opengis.net/def/crs/EPSG/0/4490')).toBe('EPSG:4490');
    expect(normalizeCrs(4326)).toBe('EPSG:4326');
    expect(normalizeCrs('CGCS2000')).toBe('EPSG:4490');
    expect(normalizeCrs('EPSG:9999')).toBeUndefined();
  });

  it('WebMercator 正反算往返精度与 3857 → 4326 正确', () => {
    const m = wgs84ToWebMercator(BEIJING);
    expect(m[0]).toBeCloseTo(12957254.77, 1);
    expect(m[1]).toBeCloseTo(4852582.08, 1);
    const back = webMercatorToWgs84(m);
    expect(back[0]).toBeCloseTo(BEIJING[0], 6);
    expect(back[1]).toBeCloseTo(BEIJING[1], 6);
    expect(reprojectCoord([m[0], m[1], 120], 'EPSG:3857')).toEqual([
      expect.closeTo(BEIJING[0], 6), expect.closeTo(BEIJING[1], 6), 120,
    ]);
  });

  it('GCJ-02 / BD-09 反解回 WGS84 收敛', () => {
    const gcj = wgs84ToGcj02(BEIJING);
    expect(gcj[0]).not.toBeCloseTo(BEIJING[0], 4);
    const wgs = gcj02ToWgs84(gcj);
    expect(wgs[0]).toBeCloseTo(BEIJING[0], 5);
    expect(wgs[1]).toBeCloseTo(BEIJING[1], 5);

    const bd = gcj02ToBd09(gcj);
    const wgsBd = bd09ToWgs84(bd);
    expect(wgsBd[0]).toBeCloseTo(BEIJING[0], 5);
    expect(wgsBd[1]).toBeCloseTo(BEIJING[1], 5);
  });

  it('GeoJSON 特征集合按 crs 重投影并移除旧 crs 标记', () => {
    const m = wgs84ToWebMercator(BEIJING);
    const fc = {
      type: 'FeatureCollection',
      crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::3857' } },
      features: [{
        type: 'Feature',
        properties: { name: '北京' },
        geometry: { type: 'Point', coordinates: [m[0], m[1], 50] },
      }],
    };
    expect(detectFeatureCrs(fc)).toBe('EPSG:3857');
    const out = reprojectGeoJson(fc, 'EPSG:3857') as typeof fc;
    expect(out.crs).toBeUndefined();
    expect((out.features[0].geometry.coordinates as number[])[0]).toBeCloseTo(BEIJING[0], 6);
    expect((out.features[0].geometry.coordinates as number[])[2]).toBe(50);
    expect(toWgs84FeatureCollection(fc).features).toHaveLength(1);
  });

  it('resolveVectorData 按 params.crs / srsName 自动重投影', async () => {
    const m = wgs84ToWebMercator(BEIJING);
    const fc = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: m } }],
    };
    const viaParam = await resolveVectorData({ id: 'p', type: 'geojson', data: fc, params: { crs: 'EPSG:3857' } });
    expect((viaParam.features[0].geometry.coordinates as number[])[0]).toBeCloseTo(BEIJING[0], 6);
    const viaSrs = await resolveVectorData({ id: 's', type: 'geojson', data: fc, params: { srsName: 'EPSG:3857' } });
    expect((viaSrs.features[0].geometry.coordinates as number[])[1]).toBeCloseTo(BEIJING[1], 6);
    expect(detectParamCrs({ sourceCrs: 'BD-09' })).toBe('BD-09');
    expect(() => reprojectCoord([1, 2], 'EPSG:9999')).toThrow();
  });
});
