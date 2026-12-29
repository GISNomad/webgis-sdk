/** Leaflet OGC 协议解析器契约测试 */

import { describe, expect, it } from 'vitest';
import {
  ensureKvp, parseGml3Features, parseXml, wmtsTileTemplate,
} from '../src/engines/leaflet/leaflet-services';
import type { WmtsCapabilitiesInfo } from '../src/types';

describe('Leaflet OGC 服务协议解析', () => {
  it('ensureKvp 合并查询参数', () => {
    const url = ensureKvp('https://example.org/wfs?service=WFS', { request: 'GetFeature', service: 'WFS' });
    const u = new URL(url);
    expect(u.searchParams.get('service')).toBe('WFS');
    expect(u.searchParams.get('request')).toBe('GetFeature');
  });

  it('parseGml3Features 解析 GML3.1.1 点、线与面要素', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs" xmlns:gml="http://www.opengis.net/gml">
  <gml:featureMember>
    <esri:Cities xmlns:esri="http://www.esri.com">
      <esri:CITY_NAME>Beijing</esri:CITY_NAME>
      <esri:geometry><gml:Point><gml:pos>116.397 39.908</gml:pos></gml:Point></esri:geometry>
    </esri:Cities>
  </gml:featureMember>
  <gml:featureMember>
    <esri:Roads xmlns:esri="http://www.esri.com">
      <esri:NAME>Ring Road</esri:NAME>
      <esri:geometry><gml:LineString><gml:posList>116.30 39.90 116.40 39.92</gml:posList></gml:LineString></esri:geometry>
    </esri:Roads>
  </gml:featureMember>
  <gml:featureMember>
    <esri:Zones xmlns:esri="http://www.esri.com">
      <esri:NAME>Zone A</esri:NAME>
      <esri:geometry><gml:Polygon><gml:exterior><gml:LinearRing>
        <gml:posList>116.3 39.8 116.4 39.8 116.4 39.9 116.3 39.9 116.3 39.8</gml:posList>
      </gml:LinearRing></gml:exterior></gml:Polygon></esri:geometry>
    </esri:Zones>
  </gml:featureMember>
</wfs:FeatureCollection>`;
    const fc = parseGml3Features(xml);
    expect(fc.features).toHaveLength(3);
    expect(fc.features[0].geometry).toEqual({ type: 'Point', coordinates: [116.397, 39.908] });
    expect(fc.features[0].properties.CITY_NAME).toBe('Beijing');
    expect(fc.features[1].geometry).toEqual({ type: 'LineString', coordinates: [[116.30, 39.90], [116.40, 39.92]] });
    expect(fc.features[2].geometry.type).toBe('Polygon');
    expect((fc.features[2].geometry.coordinates as number[][][])[0]).toHaveLength(5);
  });

  it('wmtsTileTemplate 优先使用 REST ResourceURL 并替换占位符', () => {
    const cap: WmtsCapabilitiesInfo = {
      url: 'https://tiles.example.org/wmts?SERVICE=WMTS&REQUEST=GetCapabilities',
      version: '1.0.0',
      layers: [{
        identifier: 's2cloudless',
        matrixSets: ['EPSG:3857'],
        defaultMatrixSet: 'EPSG:3857',
        styles: [{ identifier: 'default', isDefault: true }],
        formats: ['image/jpg'],
        requestEncoding: 'REST',
        tileUrlTemplates: ['https://tiles.example.org/wmts/{layer}/{style}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.jpg'],
      }],
      raw: { matrixSets: {} },
    };
    const tpl = wmtsTileTemplate(cap, 's2cloudless');
    expect(tpl).toBe('https://tiles.example.org/wmts/s2cloudless/default/EPSG:3857/{z}/{y}/{x}.jpg');
  });

  it('wmtsTileTemplate 在 KVP 模式下按矩阵集标识符生成模板', () => {
    const cap: WmtsCapabilitiesInfo = {
      url: '/mock-ogc/wmts?SERVICE=WMTS&REQUEST=GetCapabilities',
      version: '1.0.0',
      layers: [{
        identifier: 'mock:base',
        matrixSets: ['EPSG:3857'],
        defaultMatrixSet: 'EPSG:3857',
        styles: [{ identifier: 'default', isDefault: true }],
        formats: ['image/png'],
        requestEncoding: 'KVP',
      }],
      raw: { matrixSets: { 'EPSG:3857': ['EPSG:3857:0', 'EPSG:3857:1'] } },
    };
    const tpl = wmtsTileTemplate(cap, 'mock:base');
    expect(tpl).toContain('tilematrix=EPSG%3A3857%3A{z}');
    expect(tpl).toContain('tilerow={y}');
    expect(tpl).toContain('tilecol={x}');
  });

  it('parseXml 解析合法 XML 并返回根节点', () => {
    const doc = parseXml('<root><item>ok</item></root>');
    expect(doc.getElementsByTagName('item')[0]?.textContent).toBe('ok');
  });
});
