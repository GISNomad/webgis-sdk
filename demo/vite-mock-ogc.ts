/**
 * 开发/预览服务器上的本地 WMTS 模拟服务（离线验证 GetCapabilities + GetTile）
 * 仅用于 Demo，不进入 SDK 运行时代码
 */

import { deflateSync } from 'node:zlib';
import type { Plugin } from 'vite';

const WMTS_CAPABILITIES_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Capabilities xmlns="http://www.opengis.net/wmts/1.0" xmlns:ows="http://www.opengis.net/ows/1.1" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.0.0">
  <ows:ServiceIdentification><ows:Title>SDK 本地模拟 WMTS 服务</ows:Title></ows:ServiceIdentification>
  <ows:OperationsMetadata>
    <ows:Operation name="GetTile"><ows:DCP><ows:HTTP><ows:Get xlink:href="/mock-ogc/wmts?">
      <ows:Constraint name="GetEncoding"><ows:AllowedValues><ows:Value>KVP</ows:Value></ows:AllowedValues></ows:Constraint>
    </ows:Get></ows:HTTP></ows:DCP></ows:Operation>
  </ows:OperationsMetadata>
  <Contents>
    <Layer>
      <ows:Title>本地模拟栅格底图</ows:Title><ows:Identifier>mock:base</ows:Identifier>
      <Style isDefault="true"><ows:Identifier>default</ows:Identifier></Style>
      <Format>image/png</Format>
      <TileMatrixSetLink><TileMatrixSet>EPSG:3857</TileMatrixSet></TileMatrixSetLink>
      <ows:WGS84BoundingBox><ows:LowerCorner>-180 -85</ows:LowerCorner><ows:UpperCorner>180 85</ows:UpperCorner></ows:WGS84BoundingBox>
    </Layer>
    <TileMatrixSet>
      <ows:Identifier>EPSG:3857</ows:Identifier>
      <ows:SupportedCRS>urn:ogc:def:crs:EPSG::3857</ows:SupportedCRS>
      ${Array.from({ length: 20 }, (_, z) => {
        const sd = 559082264.0287177 / Math.pow(2, z);
        const size = Math.pow(2, z);
        return `<TileMatrix><ows:Identifier>${z}</ows:Identifier><ScaleDenominator>${sd}</ScaleDenominator><TopLeftCorner>-20037508.342789244 20037508.342789244</TopLeftCorner><TileWidth>256</TileWidth><TileHeight>256</TileHeight><MatrixWidth>${size}</MatrixWidth><MatrixHeight>${size}</MatrixHeight></TileMatrix>`;
      }).join('')}
    </TileMatrixSet>
  </Contents>
</Capabilities>`;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function makeTilePng(
  gridColor: [number, number, number] = [147, 197, 253],
  bgColor: [number, number, number] = [248, 250, 252],
  size = 256,
  step = 32,
): Buffer {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    raw[row] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      const grid = x % step === 0 || y % step === 0 || x === size - 1 || y === size - 1;
      const c = grid ? gridColor : bgColor;
      const p = row + 1 + x * 3;
      raw[p] = c[0];
      raw[p + 1] = c[1];
      raw[p + 2] = c[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function mockOgcPlugin(): Plugin {
  const tilePng = makeTilePng();
  const tileJsonPng = makeTilePng([110, 231, 183], [236, 253, 245]);
  const ogcTilesPng = makeTilePng([196, 181, 253], [245, 243, 255]);
  const ogcMapsPng = makeTilePng([253, 186, 116], [255, 247, 237], 1024, 64);
  const middleware = (
    req: { url?: string },
    res: { setHeader(name: string, value: string): void; end(body?: string | Buffer): void },
    next: () => void,
  ) => {
    const rawUrl = req.url ?? '';
    if (!rawUrl.startsWith('/mock-ogc')) return next();
    const parsed = new URL(rawUrl, 'http://127.0.0.1');
    const path = parsed.pathname;
    if (path === '/mock-ogc/tilejson.json') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        tilejson: '3.0.0', name: '本地模拟栅格', minzoom: 2, maxzoom: 16,
        tiles: ['/mock-ogc/tilejson/tiles/{z}/{x}/{y}.png'], attribution: 'WebGIS SDK Mock',
      }));
      return;
    }
    if (path.startsWith('/mock-ogc/tilejson/tiles/')) {
      res.setHeader('Content-Type', 'image/png');
      res.end(tileJsonPng);
      return;
    }
    if (path.startsWith('/mock-ogc/tiles/')) {
      res.setHeader('Content-Type', 'image/png');
      res.end(tilePng);
      return;
    }
    if (path.startsWith('/mock-ogc/ogc/tiles/') && path !== '/mock-ogc/ogc/tiles') {
      res.setHeader('Content-Type', 'image/png');
      res.end(ogcTilesPng);
      return;
    }
    if (path.startsWith('/mock-ogc/ogc/maps/') && path.endsWith('/render')) {
      res.setHeader('Content-Type', 'image/png');
      res.end(ogcMapsPng);
      return;
    }
    if (path.includes('/collections/places/items')) {
      res.setHeader('Content-Type', 'application/geo+json');
      res.end(JSON.stringify({
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', id: 'mock-1', geometry: { type: 'Point', coordinates: [116.397, 39.908] }, properties: { name: '示例点 A', pop: 90 } },
          { type: 'Feature', id: 'mock-2', geometry: { type: 'Point', coordinates: [116.43, 39.92] }, properties: { name: '东城', pop: 65 } },
          { type: 'Feature', id: 'mock-3', geometry: { type: 'Point', coordinates: [116.36, 39.88] }, properties: { name: '西城', pop: 78 } },
        ],
      }));
      return;
    }
    if (path === '/mock-ogc/ogc/tiles') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ tileMatrixSets: ['WebMercatorQuad'] }));
      return;
    }
    if (path === '/mock-ogc/ogc/maps') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ maps: [{ id: 'base' }] }));
      return;
    }
    if (path === '/mock-ogc/csw') {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.end('<csw:GetRecordsResponse xmlns:csw="http://www.opengis.net/cat/csw/2.0.2"><csw:SearchResults numberOfMatched="2"><csw:Record><dc:identifier xmlns:dc="http://purl.org/dc/elements/1.1/">md-1</dc:identifier><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">北京基础地理数据</dc:title></csw:Record><csw:Record><dc:identifier xmlns:dc="http://purl.org/dc/elements/1.1/">md-2</dc:identifier><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">全国行政区划</dc:title></csw:Record></csw:SearchResults></csw:GetRecordsResponse>');
      return;
    }
    if (path === '/mock-ogc/wps') {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.end('<wps:ExecuteResponse xmlns:wps="http://www.opengis.net/wps/1.0.0"><wps:ProcessStatus>Succeeded</wps:ProcessStatus></wps:ExecuteResponse>');
      return;
    }
    if (!path.startsWith('/mock-ogc/wmts')) return next();
    const request = Array.from(parsed.searchParams.entries())
      .find(([key]) => key.toLowerCase() === 'request')?.[1] ?? '';
    if (/getcapabilities/i.test(request)) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.end(WMTS_CAPABILITIES_XML);
    } else {
      res.setHeader('Content-Type', 'image/png');
      res.end(tilePng);
    }
  };
  return {
    name: 'mock-ogc-wmts',
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}
