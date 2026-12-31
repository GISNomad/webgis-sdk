/**
 * 开发/预览服务器上的本地 WMTS 模拟服务（离线验证 GetCapabilities + GetTile）
 * 仅用于 Demo，不进入 SDK 运行时代码
 */

import { deflateSync } from 'node:zlib';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { zxyToTileId } from 'pmtiles';

/** 本机开发预览用的真实 3D Tiles 目录，可用 WEBGIS_LOCAL_3DTILES 覆盖；不进入 SDK 构建产物 */
const LOCAL_3DTILES_DIR = process.env.WEBGIS_LOCAL_3DTILES
  ?? 'D:/webstromspace/cesium-tilesetEffect-main/3dtiles/zhengzhou';
/** 构造最小 MVT 瓦片（矩形面 + 折线 + 点）与 PMTiles v3 归档，供离线验证 addPmtiles */
function pmVarint(n: number): Buffer {
  const out: number[] = [];
  let x = n >>> 0;
  while (x >= 128) { out.push((x & 127) | 128); x = Math.floor(x / 128); }
  out.push(x);
  return Buffer.from(out);
}
function pmTag(field: number, wire: number): Buffer { return pmVarint((field << 3) | wire); }
function pmStr(field: number, s: string): Buffer {
  const b = Buffer.from(s, 'utf8');
  return Buffer.concat([pmTag(field, 2), pmVarint(b.length), b]);
}
function pmUint(field: number, n: number): Buffer { return Buffer.concat([pmTag(field, 0), pmVarint(n)]); }
function pmBytes(field: number, b: Buffer): Buffer { return Buffer.concat([pmTag(field, 2), pmVarint(b.length), b]); }
function pmPacked(field: number, nums: number[]): Buffer { return pmBytes(field, Buffer.concat(nums.map(pmVarint))); }
function pmZigzag(n: number): number { return (n << 1) ^ (n >> 31); }
function pmCmd(id: number, count: number): number { return (count << 3) | id; }
let SAMPLE_MVT_TILE: Buffer = Buffer.alloc(0);
function makeSamplePmtiles(): Buffer {
  const geom = (cmds: number[]) => pmPacked(4, cmds);
  const feature = (type: number, tags: number[], g: Buffer): Buffer =>
    Buffer.concat([pmPacked(2, tags), pmUint(3, type), g]);
  // z=2/x=3/y=1（东半球）瓦片内的北京周边紧凑示例：面 + 线 + 点，均带 name 属性便于表达式高亮
  const layer = Buffer.concat([
    pmUint(15, 2), pmStr(1, 'demo'),
    pmBytes(2, feature(3, [0, 0], geom([
      pmCmd(1, 1), pmZigzag(900), pmZigzag(1874),
      pmCmd(2, 3), pmZigzag(600), pmZigzag(0), pmZigzag(0), pmZigzag(600), pmZigzag(-600), pmZigzag(0),
      pmCmd(7, 1),
    ]))),
    pmBytes(2, feature(2, [0, 0], geom([
      pmCmd(1, 1), pmZigzag(850), pmZigzag(2074), pmCmd(2, 1), pmZigzag(750), pmZigzag(300),
    ]))),
    pmBytes(2, feature(1, [0, 0], geom([pmCmd(1, 1), pmZigzag(1200), pmZigzag(2174)]))),
    pmStr(3, 'name'), pmBytes(4, pmStr(1, 'PMTiles 示例')), pmUint(5, 4096),
  ]);
  const tile = pmBytes(3, layer);
  SAMPLE_MVT_TILE = tile;
  const maxZoom = 2;
  const ids: number[] = [];
  for (let z = 0, id = 0; z <= maxZoom; z++) {
    const n = 1 << z;
    for (let i = 0; i < n * n; i++) ids.push(id++);
  }
  // 仅 z=2/x=3/y=1（东亚）瓦片包含要素，其余为空，避免重复图形铺满全球
  const sampleId = zxyToTileId(2, 3, 1);
  const dir = Buffer.concat([
    pmVarint(ids.length),
    Buffer.concat(ids.map((id, i) => pmVarint(id - (i ? ids[i - 1] : 0)))),
    Buffer.concat(ids.map((id) => pmVarint(id === sampleId ? 1 : 0))),
    Buffer.concat(ids.map((id) => pmVarint(id === sampleId ? tile.length : 0))),
    ...ids.map((id) => pmVarint(id === sampleId ? 1 : 0)),
  ]);
  const meta = Buffer.from(JSON.stringify({ name: 'PMTiles MVT Demo', vector_layers: [{ id: 'demo' }] }));
  const header = Buffer.alloc(127);
  header.write('PMTiles', 0, 'ascii');
  header[7] = 3;
  const w64 = (off: number, val: number): void => {
    header.writeUInt32LE(val % 4294967296, off);
    header.writeUInt32LE(Math.floor(val / 4294967296), off + 4);
  };
  w64(8, 127); w64(16, dir.length);
  w64(24, 127 + dir.length); w64(32, meta.length);
  w64(56, 127 + dir.length + meta.length); w64(64, tile.length);
  w64(72, ids.length); w64(80, ids.length); w64(88, 1);
  header[96] = 1; header[97] = 1; header[98] = 1; header[99] = 1;
  header[100] = 0; header[101] = maxZoom;
  header.writeInt32LE(-1800000000, 102); header.writeInt32LE(-850511300, 106);
  header.writeInt32LE(1800000000, 110); header.writeInt32LE(850511300, 114);
  header[118] = 2; header.writeInt32LE(1163970000, 119); header.writeInt32LE(399080000, 123);
  return Buffer.concat([header, dir, meta, tile]);
}
const SAMPLE_PMTILES = makeSamplePmtiles();

const LOCAL_MIME: Record<string, string> = {
  '.json': 'application/json', '.b3dm': 'application/octet-stream',
  '.cmpt': 'application/octet-stream', '.i3dm': 'application/octet-stream',
  '.pnts': 'application/octet-stream', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.png': 'image/png', '.jpg': 'image/jpeg',
};

/** 本地模拟 3D Tiles 1.1：郑州 [113.62, 34.75] 的 600×600×240m 盒体，与本机郑州 tileset 同位，供裁剪/压平/淹没离线验证 */
const MOCK_TILESET_JSON = JSON.stringify({
  asset: { version: '1.1' },
  geometricError: 2000,
  root: {
    // 局部 ENU box + transform，避免 region 与世界坐标 transform 混用导致裁剪剔除
    boundingVolume: { box: [0, 0, 120, 300, 0, 0, 0, 300, 0, 0, 0, 120] },
    geometricError: 0,
    refine: 'REPLACE',
    // eastNorthUpToFixedFrame([113.62, 34.75, 0])
    transform: [-0.9162229256, -0.4006688791, 0, 0, 0.228379964, -0.5222441014, 0.8216469379, 0,
      -0.3292083576, 0.7528117613, 0.5699967626, 0, -2102023.1793776797, 4806766.703110931, 3615113.444737039, 1],
    content: { uri: 'tiledata.gltf' },
  },
});

function mockGltfJson(): string {
  const pos = new Float32Array([
    -300, -300, 0, 300, -300, 0, 300, 300, 0, -300, 300, 0,
    -300, -300, 240, 300, -300, 240, 300, 300, 240, -300, 300, 240,
  ]);
  const idx = new Uint16Array([
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6,
    0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2,
    2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0,
  ]);
  const bin = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(idx.buffer)]);
  return JSON.stringify({
    asset: { version: '2.0' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.22, 0.62, 1, 1], metallicFactor: 0, roughnessFactor: 0.85 }, doubleSided: true }],
    buffers: [{ uri: 'data:application/octet-stream;base64,' + bin.toString('base64'), byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.byteLength, target: 34962 },
      { buffer: 0, byteOffset: pos.byteLength, byteLength: idx.byteLength, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [-300, -300, 0], max: [300, 300, 240] },
      { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' },
    ],
  });
}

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
  const coveragePng = makeTilePng([127, 29, 29], [251, 146, 60], 256, 32);
  const ogcMapsPng = makeTilePng([253, 186, 116], [255, 247, 237], 1024, 64);
  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const rawUrl = req.url ?? '';
    if (rawUrl.startsWith('/local-3dtiles/')) {
      const rel = decodeURIComponent(rawUrl.slice('/local-3dtiles/'.length).split('?')[0]);
      const base = resolve(LOCAL_3DTILES_DIR);
      const file = resolve(base, rel);
      if (file !== base && !file.startsWith(base + sep)) {
        res.statusCode = 403; res.end('Forbidden'); return;
      }
      if (!existsSync(file) || !statSync(file).isFile()) {
        res.statusCode = 404; res.end('Local 3D Tiles not found'); return;
      }
      res.setHeader('Content-Type', LOCAL_MIME[extname(file).toLowerCase()] ?? 'application/octet-stream');
      res.setHeader('Access-Control-Allow-Origin', '*');
      createReadStream(file).pipe(res);
      return;
    }
    if (!rawUrl.startsWith('/mock-ogc')) return next();
    const parsed = new URL(rawUrl, 'http://127.0.0.1');
    const path = parsed.pathname;
    if (path === '/mock-ogc/sample.pmtiles' || path === '/mock-ogc/tiles.pmtiles') {
      // PMTiles 客户端使用 HTTP Range 请求，需返回 206 与 Content-Range
      const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
      const start = range ? Number(range[1]) : 0;
      const end = range && range[2] ? Math.min(Number(range[2]), SAMPLE_PMTILES.length - 1) : SAMPLE_PMTILES.length - 1;
      res.statusCode = range ? 206 : 200;
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Length', String(end - start + 1));
      if (range) res.setHeader('Content-Range', `bytes ${start}-${end}/${SAMPLE_PMTILES.length}`);
      res.end(SAMPLE_PMTILES.subarray(start, end + 1));
      return;
    }
    if (/^\/mock-ogc\/mvt\/\d+\/\d+\/\d+\.pbf$/.test(path)) {
      const [, , , z, x, yFile] = path.split('/');
      const y = yFile.replace(/\.pbf$/, '');
      // 与 PMTiles 归档一致：仅 z=2/x=3/y=1（东亚）包含示例要素，其余瓦片为空
      const tile = Number(z) === 2 && Number(x) === 3 && Number(y) === 1 ? SAMPLE_MVT_TILE : Buffer.alloc(0);
      res.setHeader('Content-Type', 'application/vnd.mapbox-vector-tile');
      res.setHeader('Content-Length', String(tile.length));
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.end(tile);
      return;
    }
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
    if (path === '/mock-ogc/wcs' || path.endsWith('/rangeset')) {
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.end(coveragePng);
      return;
    }
    if (path === '/mock-ogc/3dtiles/tileset.json') {
      res.setHeader('Content-Type', 'application/json');
      res.end(MOCK_TILESET_JSON);
      return;
    }
    if (path === '/mock-ogc/3dtiles/tiledata.gltf') {
      res.setHeader('Content-Type', 'model/gltf+json');
      res.end(mockGltfJson());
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
