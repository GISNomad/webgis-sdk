/** 服务实测 / 纹理动效 / 交互与扩展独立示例 */

import type { ExampleRunner } from './basic';
import { PUBLIC_WFS_URL, ensureDemoData, removeIfExists } from './common';
import type { MapPage } from '../../src/types/map-page';

type LooseMap = Record<string, (...args: unknown[]) => unknown>;
const M = (page: MapPage): LooseMap => page.map as unknown as LooseMap;

const EOX_CAP = 'https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml';
const ARCGIS_WMS = 'https://sampleserver6.arcgisonline.com/arcgis/services/SampleWorldCities/MapServer/WMSServer';
const ARCGIS_WFS = 'https://sampleserver6.arcgisonline.com/arcgis/services/SampleWorldCities/MapServer/WFSServer';
const DEMO_MVT_STYLE = 'https://demotiles.maplibre.org/style.json';

export const SERVICE_EXT_RUNNERS: Record<string, ExampleRunner> = {
  // ---------- OGC 与公开服务 ----------
  'service-public-wfs': ({ page, log }) => {
    page.map.flyTo([116.397, 39.908], { zoom: 10 });
    page.map.addWfs(PUBLIC_WFS_URL, 'TDTService:LRDL', {
      id: 'pub-lrdl', name: '天地图公开 · 公路 LRDL',
      version: '2.0.0', strategy: 'bbox', count: 40,
      style: { type: 'line', lineColor: '#dc2626', lineWidth: 2.2, textField: ['get', 'NAME'] as unknown as string, textSize: 10 },
      onSuccess: (f: unknown[]) => log('[公开 WFS] 公路本批要素数：', f.length),
      onError: (e: unknown) => log('[公开 WFS] 失败：', String(e)),
    });
    log('天地图公开 WFS 2.0（GeoJSON / CORS 开放），无需 key');
  },

  'service-eox-wmts': async ({ page, log }) => {
    page.map.flyTo([116.397, 39.908], { zoom: 6 });
    try {
      const cap = await page.map.getWmtsCapabilities(EOX_CAP);
      log(`EOX Capabilities：${cap.serviceTitle ?? 'EOX::Maps'}，共 ${cap.layers.length} 个图层`);
      const target = cap.layers.find((l) => l.identifier === 's2cloudless-2020_3857') ?? cap.layers[0];
      if (!target) { log('Capabilities 中未找到图层'); return; }
      page.map.addWmtsFromCapabilities(EOX_CAP, target.identifier, {
        id: 'eox-wmts',
        name: `EOX · ${target.title ?? target.identifier}`,
        capabilities: cap,
        zIndex: 1,
        onError: (err: unknown) => log('瓦片加载失败：', String(err)),
      });
      log('已按 Capabilities 加载图层：', target.identifier);
    } catch (err) {
      log('Capabilities 获取失败：', String(err));
    }
  },

  'service-arcgis': ({ page, log }) => {
    page.map.flyTo([15, 30], { zoom: 2 });
    // WMS 1.3.0
    page.map.addWms(ARCGIS_WMS,
      { LAYERS: '0', FORMAT: 'image/png', TRANSPARENT: true },
      { id: 'arc-wms', name: 'ArcGIS WMS · World Cities', zIndex: 2,
        onError: (e: unknown) => log('[WMS] 失败：', String(e)) });
    // WFS 1.1.0 + GML3.1.1（该服务不支持 GeoJSON，且 WFS 2.0 的 GML3.2 输出会报 InvalidParameterValue）
    page.map.addWfs(ARCGIS_WFS, 'esri:Cities', {
      id: 'arc-wfs', name: 'ArcGIS WFS · esri:Cities (GML3.1.1)',
      version: '1.1.0', outputFormat: 'text/xml; subtype=gml/3.1.1',
      featureNS: 'http://www.esri.com',
      strategy: 'bbox', maxFeatures: 30,
      style: { type: 'circle', circleColor: '#f97316', circleRadius: 6, circleStrokeColor: '#fff', circleStrokeWidth: 1.5 },
      onSuccess: (f: unknown[]) => log('[WFS 1.1.0 GML3.1.1] 本批要素数：', f.length),
      onError: (e: unknown) => log('[WFS] 失败：', String(e)),
    });
    log('已同时叠加 WMS 1.3.0 与 WFS 1.1.0 GML3.1.1；可在右侧图层面板单独开关对比');
  },

  'service-mvt': async ({ page, log }) => {
    page.map.flyTo([17.65, 32.95], { zoom: 3 });
    try {
      await M(page).addMvt('https://demotiles.maplibre.org/tiles/{z}/{x}/{y}.pbf', DEMO_MVT_STYLE, {
        id: 'demo-mvt', name: 'MapLibre demotiles (MVT)', zIndex: 1,
      });
      log('MVT 矢量瓦片已加载（style.json + tiles/{z}/{x}/{y}.pbf，CORS *）');
    } catch (err) {
      log('MVT 加载失败：', String(err));
    }
  },

  'service-ogc-batch': async ({ page, log }) => {
    const map = M(page);
    const batch = await map.addServiceBatch([
      { method: 'addTms', args: ['/mock-ogc/tiles/{z}/{-y}/{x}.png'], opts: { id: 'demo-tms' }, id: 'tms' },
      { method: 'addTileJson', args: ['/mock-ogc/tilejson.json'], opts: { id: 'demo-tilejson' }, id: 'tilejson' },
      { method: 'addOgcApiFeatures', args: ['/mock-ogc/ogc', 'places'], opts: { id: 'demo-ogc-features' }, id: 'ogc-features' },
      { method: 'addOgcApiTiles', args: ['/mock-ogc/ogc'], opts: { id: 'demo-ogc-tiles' }, id: 'ogc-tiles' },
      { method: 'addOgcApiMaps', args: ['/mock-ogc/ogc'], opts: { id: 'demo-ogc-maps' }, id: 'ogc-maps' },
    ], { concurrency: 3 }) as { total: number; succeeded: unknown[]; failed: unknown[] };
    const csw = await map.addCsw('/mock-ogc/csw', { q: '北京' }) as { total: number; records: unknown[] };
    const wps = map.addWps('/mock-ogc/wps', 'buffer') as { status(): string; getResult(): Promise<unknown> };
    await wps.getResult?.();
    log('批量服务成功：', `${batch.succeeded.length}/${batch.total}`, 'CSW 记录：', csw.total, 'WPS：', wps.status());
  },

  // ---------- 纹理与动效 ----------
  'effects-pattern': ({ page, log }) => {
    const map = M(page);
    const line = 'LINESTRING(116.35 39.88,116.39 39.90,116.44 39.92)';
    const poly = 'POLYGON((116.34 39.86,116.42 39.86,116.42 39.92,116.34 39.92,116.34 39.86))';
    const svg = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIzMCI+PHBhdGggZD0iTTEyIDAgQzUgMCAwIDUgMCAxMiAwIDIxIDEyIDMwIDEyIDMwIEMxMiAzMCAyNCAyMSAyNCAxMiAyNCA1IDE5IDAgMTIgMFoiIGZpbGw9IiNmOTczMTYiLz48L3N2Zz4=';
    const handles = [
      map.addPatternFill(poly, 'data:image/png;base64,AA==', { id: 'demo-pattern', fallbackColor: '#0ea5e9' }),
      map.addWktImageTrack(line, 'data:image/png;base64,AA==', { id: 'demo-track', spacing: 36 }),
      map.addImageOverlay([116.35, 39.87, 116.43, 39.93], 'data:image/png;base64,AA==', { id: 'demo-img', opacity: 0.3 }),
      map.addMarkerIcon(116.397, 39.908, svg, { id: 'demo-marker', size: [24, 30] }),
      map.addSpriteAnimation(116.41, 39.90, ['data:image/png;base64,AA=='], { id: 'demo-sprite' }),
    ];
    log('纹理填充/沿线图片/图标/精灵动画已创建：', handles.length);
    return () => {
      ['demo-pattern', 'demo-track', 'demo-img', 'demo-marker', 'demo-sprite'].forEach((id) => removeIfExists(page, id));
    };
  },

  'effects-animation': ({ page, log }) => {
    const map = M(page);
    const line = 'LINESTRING(116.35 39.88,116.39 39.90,116.44 39.92)';
    map.addFlowLine(line, { id: 'demo-flow', color: '#38bdf8', speed: 120 });
    map.addPulsePoint(116.397, 39.908, { id: 'demo-pulse', color: '#ef4444' });
    map.addFlyLine([116.34, 39.86], [116.45, 39.94], { id: 'demo-fly', color: '#f97316' });
    map.addRadarScan(116.39, 39.90, { id: 'demo-radar', color: '#22c55e' });
    map.addWaterWave('POLYGON((116.36 39.88,116.40 39.88,116.40 39.91,116.36 39.91,116.36 39.88))', { id: 'demo-wave' });
    const paused = map.pauseEffect('demo-flow');
    map.resumeEffect('demo-flow');
    log('流动线/脉冲/飞线/雷达/水波已创建，暂停恢复：', paused);
    return () => {
      ['demo-flow', 'demo-pulse', 'demo-fly', 'demo-radar', 'demo-wave'].forEach((id) => removeIfExists(page, id));
    };
  },

  // ---------- 交互与三维扩展 ----------
  'interaction': ({ page, log }) => {
    ensureDemoData(page);
    const map = M(page);
    const tip = map.hoverTooltip({ title: '{name}', delay: 40 }) as { destroy(): void };
    const menu = map.addContextMenu([
      { label: '放大到此点', onClick: (ctx: { lngLat: [number, number] }) => map.flyTo(ctx.lngLat, { zoom: 13 }) },
      { label: '查看要素', onClick: (ctx: { feature?: unknown }) => log('要素：', ctx.feature) },
      { label: '', divider: true },
      { label: '退出选择模式', onClick: () => sel.destroy() },
    ]) as { destroy(): void };
    const sel = map.selectMode('multi', { onChange: (items: unknown[]) => log('当前选中：', items.length) }) as { destroy(): void };
    const snap = map.snapToFeature({ pixelTolerance: 12, type: 'vertex,edge' }) as { destroy(): void };
    const handles = [tip, menu, sel, snap];
    const first = (map.toGeoJSON('demo-geojson') as { features?: Array<{ id?: string }> }).features?.[0];
    if (first?.id !== undefined) {
      const edit = map.editFeature(String(first.id), { onGeometryChange: (g: unknown) => log('几何变化：', g) }) as { destroy(): void };
      handles.push(edit);
    }
    log('悬停提示、右键菜单、多选、编辑、吸附已启用');
    return () => handles.forEach((h) => h.destroy());
  },

  'extension-three': async ({ page, log }) => {
    const map = M(page);
    try {
      await map.initThreeScene({ id: 'demo-three' });
      const pos = [116.397, 39.908, 0];
      await map.addThreePrimitive(pos, { id: 'demo-three-box', shape: 'box', size: 30, color: '#38bdf8' });
      await map.addParticleEffect('snow', { id: 'demo-three-snow', center: pos, count: 120, spread: 120 });
      await map.addTubeFlow('LINESTRING(116.38 39.90,116.41 39.92)', { id: 'demo-three-tube', altitude: 40 });
      await map.addClippingPlane({ id: 'demo-three-clip', enabled: false });
      await map.addInstancedMesh([pos, [116.40, 39.91, 0]], { id: 'demo-three-inst', shape: 'cone', size: 6 });
      log('Three.js 场景与贴地几何/粒子/管道流/实例化网格已创建');
    } catch (err) {
      log('当前环境 WebGL 不可用，已按能力降级：', String(err));
    }
  },

  'extension-deck': async ({ page, log }) => {
    const map = M(page);
    try {
      await map.initDeckLayer({ id: 'demo-deck' });
      const a = await map.addScatterplotLayer([
        { position: [116.397, 39.908], name: '中心', pop: 90 },
        { position: [116.43, 39.92], name: '东', pop: 65 },
        { position: [116.36, 39.88], name: '西', pop: 78 },
      ], { id: 'demo-deck-points', getSize: 120, getColor: [56, 189, 248, 210] });
      await map.addArcLayer([{ source: [116.36, 39.88], target: [116.44, 39.94] }], { id: 'demo-deck-arc', getColor: [249, 115, 22, 220] });
      await map.addL7Layer('heatmap', [{ position: [116.397, 39.908] }, { position: [116.43, 39.92] }], { id: 'demo-deck-heat' });
      await map.setLayerPickable(a, true);
      await map.onLayerHover(a, (info: unknown) => log('deck hover:', info));
      log('deck.gl 大数据图层已挂载：散点 / 弧线 / 热力');
    } catch (err) {
      log('当前环境 WebGL 不可用，已按能力降级：', String(err));
    }
  },
};
