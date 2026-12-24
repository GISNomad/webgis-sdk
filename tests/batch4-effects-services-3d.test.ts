import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Window } from 'happy-dom';
import { OlEngine } from '../src/engines/ol/ol-engine';
import { SdkError } from '../src/types';
import { parseJsonPoints, parseLas, parsePcd, parsePly } from '../src/extensions/three-parsers';
import { colorToRgba, normalizeData } from '../src/extensions/deck-layer';
import { ThreeGeoExtension } from '../src/extensions/three-geo';
import { DeckLayerExtension } from '../src/extensions/deck-layer';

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
    requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 16) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
  });
  if (!globalThis.performance) (globalThis as unknown as { performance: { now(): number } }).performance = { now: () => Date.now() };
});

function newEngine(): OlEngine {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return new OlEngine(el);
}

const POLY_WKT = 'POLYGON((116.3 39.8,116.5 39.8,116.5 40.0,116.3 40.0,116.3 39.8))';
const LINE_WKT = 'LINESTRING(116.35 39.88,116.39 39.9,116.44 39.92)';

describe('B 类纹理贴图（6 项）', () => {
  it('B1 addPatternFill 生成矢量面图层并可直接移除', () => {
    const m = newEngine();
    const h = m.addPatternFill(POLY_WKT, 'https://example.com/p.png', { id: 'p1' });
    expect(h.id).toBe('p1');
    expect(m.getLayer('p1')).toBeTruthy();
    h.remove();
    expect(m.getLayer('p1')).toBeUndefined();
    m.destroy();
  });

  it('B2 addWktImageTrack / B3 addImageOverlay / B4 addMarkerIcon 均创建图层', () => {
    const m = newEngine();
    expect(m.addWktImageTrack(LINE_WKT, 'data:image/png;base64,AA==', { id: 'track' }).id).toBe('track');
    expect(m.addImageOverlay([116.3, 39.8, 116.5, 40.0], 'data:image/png;base64,AA==', { id: 'img', rotation: 15 }).id).toBe('img');
    expect(m.addMarkerIcon(116.4, 39.9, 'data:image/png;base64,AA==', { id: 'marker', anchor: [0.5, 1] }).id).toBe('marker');
    expect(m.getAllLayers().map((l) => (l as { id?: string }).id)).toEqual(expect.arrayContaining(['track', 'img', 'marker']));
    m.destroy();
  });

  it('B5 addSpriteAnimation / B6 addVideoOverlay 支持暂停恢复与释放', () => {
    const m = newEngine();
    const sprite = m.addSpriteAnimation(116.4, 39.9, ['data:image/png;base64,AA=='], { id: 'sprite', fps: 6 });
    expect(sprite.paused).toBe(false);
    expect(m.pauseEffect('sprite')).toBe(true);
    expect(sprite.paused).toBe(true);
    expect(m.resumeEffect('sprite')).toBe(true);
    expect(sprite.paused).toBe(false);
    const video = m.addVideoOverlay([116.3, 39.8, 116.5, 40.0], 'https://example.com/v.mp4', { id: 'vid' });
    expect(video.id).toBe('vid');
    expect(m.pauseEffect('missing')).toBe(false);
    sprite.remove();
    video.remove();
    m.destroy();
  });
});

describe('C 类动态效果（7 项）', () => {
  it('C1–C5 五种动效创建、暂停/恢复、统一移除', () => {
    const m = newEngine();
    const ids = [
      m.addFlowLine(LINE_WKT, { id: 'flow', color: '#38bdf8' }),
      m.addPulsePoint(116.4, 39.9, { id: 'pulse', rings: 4 }),
      m.addFlyLine([116.3, 39.8], [116.5, 40.0], { id: 'fly', arcHeight: 60 }),
      m.addRadarScan(116.4, 39.9, { id: 'radar', mode: '3d' }),
      m.addWaterWave(POLY_WKT, { id: 'wave', spacing: 12 }),
    ];
    expect(ids.map((h) => h.effectType)).toEqual(['flow-line', 'pulse-point', 'fly-line', 'radar-scan', 'water-wave']);
    for (const h of ids) {
      expect(m.pauseEffect(h.id)).toBe(true);
      expect(h.paused).toBe(true);
      expect(m.resumeEffect(h.id)).toBe(true);
      expect(h.paused).toBe(false);
      h.remove();
      expect(m.getLayer(h.id)).toBeUndefined();
    }
    m.destroy();
  });

  it('C1–C5 canvas 动效层必须自带绝对定位容器，避免多个 canvas 在 ol-layers 中错位', async () => {
    const m = newEngine();
    m.addFlowLine(LINE_WKT, { id: 'flow' });
    m.addPulsePoint(116.4, 39.9, { id: 'pulse' });
    m.addFlyLine([116.3, 39.8], [116.5, 40.0], { id: 'fly' });
    m.addRadarScan(116.4, 39.9, { id: 'radar' });
    m.addWaterWave(POLY_WKT, { id: 'wave' });
    m.map.setSize([800, 600]);
    m.map.render();
    await new Promise((r) => setTimeout(r, 60));
    const containers = [...m.map.getTargetElement().querySelectorAll('.ol-layer')]
      .filter((el) => el.querySelector('canvas') && el.getAttribute('style')?.includes('position: absolute'));
    expect(containers.length).toBeGreaterThanOrEqual(5);
    for (const el of containers) {
      const canvas = el.querySelector('canvas') as HTMLCanvasElement;
      expect(canvas.style.width).toBeTruthy();
      expect(canvas.style.transform).toContain('matrix(');
    }
    m.destroy();
  });
});

describe('I 类其余服务（I4–I20）', () => {
  it('I4 addWcs 支持 GeoTIFF / PNG 两种格式', () => {
    const m = newEngine();
    const tiff = m.addWcs('https://example.com/wcs', 'dem', { id: 'wcs-tiff' });
    const png = m.addWcs('https://example.com/wcs', 'dem', { id: 'wcs-png', format: 'image/png', bbox: [116, 39, 117, 40] });
    expect(tiff.id).toBe('wcs-tiff');
    expect(png.id).toBe('wcs-png');
    m.destroy();
  });

  it('I5 addWps 执行并拿到结果', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<wps:ExecuteResponse><wps:Status>Succeeded</wps:Status></wps:ExecuteResponse>', { status: 200 })));
    const m = newEngine();
    const h = m.addWps('https://example.com/wps', 'buffer', { dataInputs: { distance: 100 } });
    const result = await h.getResult();
    expect(h.status()).toBe('succeeded');
    expect(String(result)).toContain('Succeeded');
    h.remove();
    vi.unstubAllGlobals();
    m.destroy();
  });

  it('I6 addCsw 解析目录记录', async () => {
    const xml = `<csw:GetRecordsResponse xmlns:csw="http://www.opengis.net/cat/csw/2.0.2"><csw:SearchResults numberOfMatched="1"><csw:Record><dc:identifier xmlns:dc="http://purl.org/dc/elements/1.1/">md-1</dc:identifier><dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">北京影像</dc:title><ows:BoundingBox xmlns:ows="http://www.opengis.net/ows">116 39 117 40</ows:BoundingBox></csw:Record></csw:SearchResults></csw:GetRecordsResponse>`;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(xml, { status: 200 })));
    const m = newEngine();
    const res = await m.addCsw('https://example.com/csw', { q: '影像' });
    expect(res.total).toBe(1);
    expect(res.records[0].title).toBe('北京影像');
    expect(res.records[0].id).toBe('md-1');
    vi.unstubAllGlobals();
    m.destroy();
  });

  it('I9 addTms 自动翻转 Y 轴', () => {
    const m = newEngine();
    m.addTms('https://example.com/{z}/{y}/{x}.png', { id: 'tms' });
    const src = (m.getRawLayer('tms') as { getSource(): { getUrls(): string[] } }).getSource();
    expect(src.getUrls()[0]).toContain('{-y}');
    m.destroy();
  });

  it('I10 addArcgisRest 三种模式', () => {
    const m = newEngine();
    m.addArcgisRest('https://example.com/MapServer/0', { id: 'ag-cached', mode: 'cached' });
    m.addArcgisRest('https://example.com/FeatureServer/0', { id: 'ag-feature', mode: 'feature' });
    m.addArcgisRest('https://example.com/MapServer', { id: 'ag-image', mode: 'image' });
    expect(['ag-cached', 'ag-feature', 'ag-image'].every((id) => Boolean(m.getLayer(id)))).toBe(true);
    m.destroy();
  });

  it('I12 addTileJson / I13 addOgcApiFeatures / I14 addOgcApiTiles / I15 / I16', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).includes('tilejson')) return new Response(JSON.stringify({ tiles: ['https://t.example/{z}/{x}/{y}.png'], minzoom: 2, maxzoom: 14 }), { status: 200 });
      if (String(url).includes('/items')) return new Response(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [116.4, 39.9] }, properties: { name: 'P' } }] }), { status: 200 });
      if (String(url).includes('/tiles')) return new Response(JSON.stringify({ tileMatrixSets: ['WebMercatorQuad'] }), { status: 200 });
      if (String(url).includes('/maps')) return new Response(JSON.stringify({ maps: [{ id: 'base' }] }), { status: 200 });
      if (String(url).includes('/rangeset')) return new Promise<Response>(() => { /* 测试中保持挂起，避免 GeoTIFF 解析噪声 */ });
      return new Response('{}', { status: 200 });
    }));
    const m = newEngine();
    m.addTileJson('https://example.com/tilejson.json', { id: 'tj' });
    m.addOgcApiFeatures('https://example.com/ogc', 'places', { id: 'of' });
    m.addOgcApiTiles('https://example.com/ogc', { id: 'ot' });
    m.addOgcApiMaps('https://example.com/ogc', { id: 'om' });
    m.addOgcApiCoverages('https://example.com/ogc', 'dem', { id: 'oc' });
    await new Promise((r) => setTimeout(r, 30));
    const source = (m.getRawLayer('of') as { getSource(): { getFeatures(): unknown[]; loadFeatures(e: number[], r: number, p: unknown): void } }).getSource();
    source.loadFeatures([-20037508, -20037508, 20037508, 20037508], 156543, m.view.getProjection());
    await new Promise((r) => setTimeout(r, 60));
    expect(source.getFeatures().length).toBe(1);
    expect(['tj', 'of', 'ot', 'om', 'oc'].every((id) => Boolean(m.getLayer(id)))).toBe(true);
    vi.unstubAllGlobals();
    m.destroy();
  });

  it('I17/I18/I19 在 OL 2D 引擎上明确降级为 CAPABILITY_UNSUPPORTED', () => {
    const m = newEngine();
    expect(() => m.add3dTiles('https://example.com/tileset.json')).toThrowError(SdkError);
    expect(() => m.addI3s('https://example.com/i3s')).toThrowError(SdkError);
    expect(() => m.addTerrain('https://example.com/terrain')).toThrowError(SdkError);
    try { m.add3dTiles('https://example.com/tileset.json'); } catch (e) { expect((e as SdkError).code).toBe('CAPABILITY_UNSUPPORTED'); }
    m.destroy();
  });

  it('I20 addServiceBatch 支持并发、逐项回调与失败隔离', async () => {
    const m = newEngine();
    const onProgress = vi.fn();
    const res = await m.addServiceBatch([
      { method: 'addXyz', args: ['https://example.com/{z}/{x}/{y}.png'], opts: { id: 'b1' }, id: 'b1' },
      { method: 'addTms', args: ['https://example.com/{z}/{y}/{x}.png'], opts: { id: 'b2' }, id: 'b2' },
      { method: 'notExist', args: [], id: 'b3' },
    ], { concurrency: 2, onProgress });
    expect(res.total).toBe(3);
    expect(res.succeeded.length).toBe(2);
    expect(res.failed.length).toBe(1);
    expect(res.failed[0].error.code).toBe('INVALID_CONFIG');
    expect(onProgress).toHaveBeenCalledTimes(3);
    m.destroy();
  });
});

describe('M 类三维扩展（15 项）', () => {
  it('点云解析支持 JSON / PLY / PCD / LAS', () => {
    expect(parseJsonPoints('[[1,2,3,255,0,0]]').positions[0]).toEqual([1, 2, 3]);
    const ply = 'ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n10 20 30 255 128 0\n';
    expect(parsePly(new TextEncoder().encode(ply).buffer).positions[0]).toEqual([10, 20, 30]);
    const pcd = 'VERSION .7\nFIELDS x y z\nSIZE 4 4 4\nPOINTS 1\nDATA ascii\n1 2 3\n';
    expect(parsePcd(new TextEncoder().encode(pcd).buffer).positions[0]).toEqual([1, 2, 3]);
    const las = new ArrayBuffer(227 + 20);
    const dv = new DataView(las);
    new TextEncoder().encode('LASF').forEach((b, i) => dv.setUint8(i, b));
    dv.setUint16(94, 227, true);
    dv.setUint32(96, 227, true);
    dv.setUint8(104, 0);
    dv.setUint16(105, 20, true);
    dv.setUint32(107, 1, true);
    dv.setFloat64(131, 0.01, true); dv.setFloat64(139, 0.01, true); dv.setFloat64(147, 0.01, true);
    dv.setInt32(227, 100, true); dv.setInt32(231, 200, true); dv.setInt32(235, 300, true);
    expect(parseLas(las).positions[0]).toEqual([1, 2, 3]);
  });

  it('ThreeGeoExtension 在注入场景后可创建贴地几何体/粒子/管道流/裁剪面/实例化/Shader/拾取', async () => {
    const m = newEngine();
    const ext = new ThreeGeoExtension(m);
    // 注入轻量场景替身以避开 happy-dom 无 WebGL 的限制
    const THREE = await import('three');
    const stub = {
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(45, 1, 0.1, 1e6),
      renderer: { domElement: document.createElement('canvas'), setSize() {}, render() {}, dispose() {}, clippingPlanes: [] },
      container: document.createElement('div'),
      origin: [116.397, 39.908],
    };
    Object.assign(ext, stub);
    const prim = ext.addThreePrimitive([116.397, 39.908, 10], { id: 'prim', shape: 'box', size: 5 });
    expect(prim.id).toBe('prim');
    const particles = ext.addParticleEffect('rain', { id: 'rain', count: 20 });
    expect(particles.id).toBe('rain');
    const tube = ext.addTubeFlow('LINESTRING(116.39 39.90,116.40 39.91)', { id: 'tube' });
    expect(tube.id).toBe('tube');
    const clip = ext.addClippingPlane({ id: 'clip', enabled: true });
    expect(clip.id).toBe('clip');
    const inst = ext.addInstancedMesh([[116.397, 39.908, 0], [116.398, 39.909, 0]], { id: 'inst' });
    expect(inst.id).toBe('inst');
    ext.addShaderMaterial('prim', { id: 'sh', fragmentShader: 'void main(){gl_FragColor=vec4(1.0);}' });
    ext.addPointCloudStyle({ mode: 'elevation' });
    expect(ext.pickThreeObject([100, 100])).toBeNull();
    ext.disposeThreeScene();
    m.destroy();
  });
});

describe('N 类大数据可视化（17 项）', () => {
  it('纯工具函数：颜色归一化与数据归一化', () => {
    expect(colorToRgba('#ff8800')).toEqual([255, 136, 0, 255]);
    expect(colorToRgba('rgba(1, 2, 3, 0.5)')).toEqual([1, 2, 3, 128]);
    expect(colorToRgba('invalid')).toEqual([56, 189, 248, 220]);
    expect(normalizeData([{ position: [116, 39] }])).toHaveLength(1);
    expect(normalizeData('https://example.com/data.json')).toBe('https://example.com/data.json');
  });

  it('DeckLayerExtension 在注入 Deck 后可创建全部图层并支持交互/更新/销毁', () => {
    const m = newEngine();
    const ext = new DeckLayerExtension(m);
    const setProps = vi.fn();
    Object.assign(ext, { deck: { setProps, finalize: vi.fn(), redraw: vi.fn() } });
    const ids = [
      ext.addScatterplotLayer([{ position: [116.4, 39.9] }], { id: 'n2' }),
      ext.addArcLayer([{ source: [116.3, 39.8], target: [116.5, 40] }], { id: 'n3' }),
      ext.addLineLayer([{ source: [116.3, 39.8], target: [116.5, 40] }], { id: 'n4' }),
      ext.addPolygonLayer([{ polygon: [[[116.3, 39.8], [116.5, 39.8], [116.5, 40], [116.3, 39.8]]] }], { id: 'n5', extruded: true }),
      ext.addIconLayer([{ position: [116.4, 39.9] }], { id: 'n6' }),
      ext.addTextLayer([{ position: [116.4, 39.9], text: '北京' }], { id: 'n7' }),
      ext.addPathLayer([{ path: [[116.3, 39.8], [116.5, 40]] }], { id: 'n8' }),
      ext.addTripLayer([{ path: [[116.3, 39.8], [116.5, 40]], timestamp: 100 }], { id: 'n9' }),
      ext.addGeoJsonLayer({ type: 'FeatureCollection', features: [] }, { id: 'n10' }),
      ext.addTileLayer('https://example.com/{z}/{x}/{y}.pbf', { id: 'n11' }),
      ...(['point', 'line', 'polygon', 'heatmap', 'grid', 'hexbin', 'arc'] as const)
        .map((t, i) => ext.addL7Layer(t, [{ position: [116.4, 39.9] }], { id: `l7-${i}` })),
    ];
    expect(ids.length).toBe(17);
    expect(() => ext.addL7Layer('unknown', [])).toThrowError(SdkError);
    ext.setLayerPickable('n2', false);
    const offHover = ext.onLayerHover('n2', vi.fn());
    const offClick = ext.onLayerClick('n2', vi.fn());
    ext.updateLayerData('n2', [{ position: [116.41, 39.91] }]);
    expect(setProps).toHaveBeenCalled();
    offHover(); offClick();
    ext.disposeDeckLayer();
    m.destroy();
  });
});
