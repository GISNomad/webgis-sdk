/**
 * OpenLayers 样例 Demo
 * 演示：标准配置 / 零配置 / 运行时更新 / 命令式降级 / 自定义工具 / 样式表达式
 */

import {
  createMapPage,
  registerTool,
  type BasemapConfig,
  type HighlightHandle,
  type LayerDef,
  type MapPage,
  type StyleInput,
  type StyleRuleFn,
  type WmtsCapabilitiesInfo,
} from '../src';
import { installMockOgc } from './mock-ogc';
import { getTiandituKey, saveTiandituKey } from '../src/shared/basemap-presets';

installMockOgc();

const DEMO_GEOJSON = {
  type: 'FeatureCollection' as const,
  features: [
    { type: 'Feature' as const, properties: { name: '示例点 A', pop: 88, kind: 'point' },
      geometry: { type: 'Point' as const, coordinates: [116.397, 39.908] } },
    { type: 'Feature' as const, properties: { name: '示例点 B', pop: 96, kind: 'point' },
      geometry: { type: 'Point' as const, coordinates: [116.397, 39.916] } },
    { type: 'Feature' as const, properties: { name: '示例点 C', pop: 62, kind: 'point' },
      geometry: { type: 'Point' as const, coordinates: [116.390, 40.015] } },
    { type: 'Feature' as const, properties: { name: '示例线', pop: 0 },
      geometry: { type: 'LineString' as const, coordinates: [[116.35, 39.908], [116.45, 39.908]] } },
    { type: 'Feature' as const, properties: { name: '示例面', pop: 42 },
      geometry: { type: 'Polygon' as const, coordinates: [[
        [116.36, 39.89], [116.43, 39.89], [116.43, 39.93], [116.36, 39.93], [116.36, 39.89],
      ]] } },
  ],
};

/** 样式 Schema 演示：规则函数 + 数据驱动表达式 */
const DEMO_STYLE: StyleRuleFn = (feature) => {
  const t = feature.geometry?.type;
  const text = {
    textField: ['get', 'name'] as unknown as string,
    textColor: '#1f2937',
    textSize: 12,
    textHaloColor: '#ffffff',
    textHaloWidth: 2,
    textOffset: [0, 14] as [number, number],
  };
  if (t === 'Point') {
    return {
      type: 'circle',
      circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 0, 6, 100, 15] as unknown as number,
      circleColor: ['case', ['>', ['get', 'pop'], 80], '#dc2626', '#2563eb'] as unknown as string,
      circleStrokeColor: '#ffffff',
      circleStrokeWidth: 2,
      ...text,
    };
  }
  if (t === 'LineString' || t === 'MultiLineString') {
    return { type: 'line', lineColor: '#059669', lineWidth: 3, ...text };
  }
  if (t === 'Polygon' || t === 'MultiPolygon') {
    return {
      type: 'fill',
      fillColor: ['case', ['>', ['get', 'pop'], 40], 'rgba(245, 158, 11, 0.28)', 'rgba(37, 99, 235, 0.25)'] as unknown as string,
      fillOutlineColor: '#d97706',
      ...text,
    };
  }
  return { type: 'circle' };
};

/** 合规要求：源码不内嵌有效密钥；无 key 时返回 undefined，由页面壳降级离线经纬网 */
function buildBasemap(key: string): BasemapConfig | undefined {
  const tk = getTiandituKey(key);
  if (!tk) return undefined;
  const vec: LayerDef = {
    id: 'tdt-vec',
    name: '天地图·矢量',
    type: 'xyz',
    url: `https://t{0-7}.tianditu.gov.cn/DataServer?T=vec_w&x={x}&y={y}&l={z}&tk=${tk}`,
  };
  const img: LayerDef = {
    id: 'tdt-img',
    name: '天地图·影像',
    type: 'xyz',
    url: `https://t{0-7}.tianditu.gov.cn/DataServer?T=img_w&x={x}&y={y}&l={z}&tk=${tk}`,
  };
  return {
    id: 'tdt-vec',
    switcher: true,
    options: [
      { id: 'tdt-vec', name: '天地图·矢量', def: vec },
      { id: 'tdt-img', name: '天地图·影像', def: img },
    ],
  };
}

function buildDemoLayers(): LayerDef[] {
  return [
    { id: 'demo-geojson', name: '本地示意数据（样式表达式）', type: 'geojson', data: DEMO_GEOJSON, style: DEMO_STYLE },
    {
      id: 'demo-overlay',
      name: '对比图层（规划范围示意）',
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: { name: '规划范围' },
          geometry: {
            type: 'Polygon',
            coordinates: [[
              [116.34, 39.87], [116.46, 39.87], [116.46, 39.95], [116.34, 39.95], [116.34, 39.87],
            ]],
          },
        }],
      },
      style: {
        type: 'fill',
        fillColor: 'rgba(245, 158, 11, 0.35)',
        fillOutlineColor: '#d97706',
        textField: '规划范围',
        textColor: '#92400e',
        textSize: 12,
      },
    },
  ];
}

// 注册自定义工具，之后可直接写进 toolbar.items
registerTool({
  id: 'reset-demo-view',
  label: '回到初始视图',
  tooltip: '回到初始视图',
  onActivate: (page) => page.map.flyTo([116.397, 39.908], { zoom: 10 }),
});

let currentDark = false;
let page: MapPage;
declare global {
  interface Window { __page?: MapPage }
}

function mountStandard(key: string): void {
  page?.destroy();
  document.getElementById('map-root')!.innerHTML = '';
  page = createMapPage('#map-root', {
    engine: 'ol',
    preset: 'standard',
    view: { center: [116.397, 39.908], zoom: 10 },
    basemap: buildBasemap(key),
    layers: buildDemoLayers(),
    compare: { layerA: 'demo-geojson', layerB: 'demo-overlay', position: 50, orientation: 'vertical' },
    panels: { layers: { position: 'right', opened: false }, layerTreeDraggable: true },
    popup: { enabled: true, maxWidth: 300, titleField: 'name' },
    toolbar: {
      position: 'top-right',
      orientation: 'vertical',
      grouped: true,
      items: [
        'zoom-in', 'zoom-out', 'reset-view', 'locate', '-',
        'measure-distance', 'measure-area', 'measure-angle', '-',
        'query-point', 'query-box', 'hover-tooltip', 'draw', 'edit', '-',
        'swipe', 'blink', 'layer-switch', 'reset-demo-view', 'export-image', 'fullscreen',
      ],
    },
    statusbar: {
      position: 'bottom-left',
      items: ['cursor-coord', 'zoom', 'scale', 'crs'],
      cursorCoord: {
        format: 'decimal',
        precision: 6,
        crs: 'EPSG:4326',
        showLabel: true,
        placeholder: '移动鼠标查看经纬度',
      },
    },
    ui: { theme: currentDark ? 'dark' : 'light' },
    callbacks: {
      onReady: () => console.log('[SDK] MapPage 已就绪'),
      onToolActive: (id) => console.log('[SDK] 工具激活：', id),
    },
  });
  window.__page = page;
}

function mountMinimal(key: string): void {
  page?.destroy();
  document.getElementById('map-root')!.innerHTML = '';
  page = createMapPage('#map-root', {
    engine: 'ol',
    preset: 'blank',
    view: { center: [116.397, 39.908], zoom: 10 },
    basemap: buildBasemap(key),
    layers: buildDemoLayers(),
    ui: { theme: currentDark ? 'dark' : 'light' },
  });
  window.__page = page;
}

document.getElementById('btn-standard')!.onclick = () => {
  mountStandard((document.getElementById('tianditu-key') as HTMLInputElement).value);
};
document.getElementById('btn-minimal')!.onclick = () => {
  mountMinimal((document.getElementById('tianditu-key') as HTMLInputElement).value);
};
document.getElementById('btn-update')!.onclick = () => {
  page.updateConfig({
    toolbar: {
      position: 'left',
      orientation: 'vertical',
      items: ['zoom-in', 'zoom-out', 'measure-distance', 'reset-demo-view', 'fullscreen'],
    },
    statusbar: {
      position: 'bottom-right',
      items: ['cursor-coord', 'zoom', 'scale', 'crs'],
      cursorCoord: { format: 'dms', precision: 6, crs: 'EPSG:4326', showLabel: true },
    },
  });
};
document.getElementById('btn-dark')!.onclick = () => {
  currentDark = !currentDark;
  page.updateConfig({ ui: { theme: currentDark ? 'dark' : 'light' } });
};
const legacyKeyInput = document.getElementById('tianditu-key') as HTMLInputElement;
legacyKeyInput.value = getTiandituKey();
legacyKeyInput.onchange = (e) => {
  const value = (e.target as HTMLInputElement).value;
  saveTiandituKey(value);
  mountStandard(value);
};

/** I3 WFS：本地模拟服务，按视野 bbox 动态加载 */
document.getElementById('btn-wfs')!.onclick = () => {
  if (page.map.getLayer('demo-wfs')) {
    console.log('[WFS] 图层已存在');
    return;
  }
  page.map.addWfs('/mock-ogc/wfs', 'demo:monitor', {
    id: 'demo-wfs',
    name: 'WFS 监测点（bbox 策略）',
    version: '1.1.0',
    strategy: 'bbox',
    onSuccess: (features) => console.log('[WFS] 本批加载要素数：', features.length),
    onError: (err) => console.error('[WFS] 加载失败：', err),
    style: (f) => ({
      type: 'circle',
      circleRadius: 7,
      circleColor: f.properties?.kind === 'primary' ? '#dc2626' : '#7c3aed',
      circleStrokeColor: '#ffffff',
      circleStrokeWidth: 2,
      textField: ['get', 'name'] as unknown as string,
      textColor: '#1f2937',
      textSize: 11,
      textHaloColor: '#ffffff',
      textHaloWidth: 2,
      textOffset: [0, 12] as [number, number],
    }),
  });
  console.log('[WFS] 句柄已创建，状态：', page.map.getServiceStatus('demo-wfs'));
};

/** I2 WMTS Capabilities：无 key 时用本地模拟服务，填入 key 后切天地图真实服务 */
document.getElementById('btn-wmts-cap')!.onclick = async () => {
  const key = getTiandituKey((document.getElementById('tianditu-key') as HTMLInputElement).value);
  const isTdt = Boolean(key);
  const url = isTdt
    ? `https://t0.tianditu.gov.cn/vec_w/wmts?tk=${encodeURIComponent(key)}`
    : '/mock-ogc/wmts';
  try {
    const cap: WmtsCapabilitiesInfo = await page.map.getWmtsCapabilities(url);
    console.log('[WMTS] capabilities 解析结果：', cap.serviceTitle, cap.layers.map((l) => l.identifier));
    const target = isTdt
      ? (cap.layers.find((l) => l.identifier === 'vec') ?? cap.layers[0])
      : cap.layers[0];
    if (!target) {
      console.warn('[WMTS] capabilities 中未包含任何图层');
      return;
    }
    const groupName = isTdt ? '天地图 WMTS' : '本地模拟 WMTS';
    page.map.addWmtsFromCapabilities(url, target.identifier, {
      id: 'demo-wmts',
      name: `${groupName} · ${target.title ?? target.identifier}`,
      capabilities: cap,
      params: isTdt ? { tk: key } : undefined,
      autoGroup: groupName,
      zIndex: 1,
      onError: (err) => console.error('[WMTS] 图层加载失败：', err),
    });
    console.log('[WMTS] 已按 capabilities 加载图层：', target.identifier, '状态：', page.map.getServiceStatus('demo-wmts'));
  } catch (err) {
    console.error('[WMTS] capabilities 获取失败：', err);
  }
};

/** 卷帘对比：通过工具条实例切换，保持按钮激活态一致 */
document.getElementById('btn-swipe')!.onclick = () => {
  page.getTool('swipe')?.activate();
};

/** 测角 */
document.getElementById('btn-angle')!.onclick = () => {
  page.getTool('measure-angle')?.activate();
};

/** 弹窗：https://... 点击矢量要素也会按 popup 配置自动弹出属性 */
document.getElementById('btn-popup')!.onclick = () => {
  const h = page.map.addPopup([116.397, 39.908], '<div class="wgs-popup-title">示例位置</div><div>点击任意矢量要素可自动弹出属性表，HTML 已转义。</div>', {
    anchor: 'bottom', maxWidth: 300,
  });
  console.log('弹窗已创建：', h.id);
};

/** 鹰眼开关 */
let overviewOn = false;
document.getElementById('btn-overview')!.onclick = () => {
  overviewOn = !overviewOn;
  const el = page.map.overviewMap({ enabled: overviewOn, collapsed: false, size: [180, 120] });
  console.log('鹰眼：', overviewOn ? '开启' : '关闭', el);
};

/** 旋转与复位 */
document.getElementById('btn-rotate')!.onclick = () => {
  const state = page.map.getViewState();
  if ((state.rotation ?? 0) !== 0) {
    page.map.resetRotation();
    console.log('视图旋转已复位');
  } else {
    page.map.rotateView(30);
    console.log('视图旋转 30°');
  }
};

/** 反导与状态序列化 */
document.getElementById('btn-state')!.onclick = () => {
  const gj = page.map.toGeoJSON('demo-geojson');
  const snapshot = page.map.serializeState();
  console.log('GeoJSON 要素数：', (gj.features as unknown[])?.length ?? 0);
  console.log('状态快照：', snapshot);
  page.map.setLayerOpacity('demo-geojson', 0.2);
  page.map.restoreState(snapshot);
  console.log('状态已恢复，透明度：', page.map.getLayer('demo-geojson'));
};

// ---------- 国家基础地理信息中心（天地图）公开 WFS，无需 key、CORS 开放 ----------
const PUBLIC_WFS_URL = 'https://gisserver.tianditu.gov.cn/TDTService/wfs';
const PUBLIC_LAYER_NAMES: Record<string, string> = {
  'TDTService:LRDL': '公路',
  'TDTService:LRRL': '铁路',
  'TDTService:HYDL': '水系线',
  'TDTService:HYDA': '水系面',
  'TDTService:RESA': '居民地',
  'TDTService:BOUA': '行政区划面',
};
const POLYGON_TYPES = new Set(['TDTService:HYDA', 'TDTService:RESA', 'TDTService:BOUA', 'TDTService:AGNP']);

function publicWfsStyle(typeName: string, color: string): StyleInput {
  if (POLYGON_TYPES.has(typeName)) {
    return {
      type: 'fill',
      fillColor: `${color}66`,
      fillOutlineColor: color,
    };
  }
  return { type: 'line', lineColor: color, lineWidth: 2.2 };
}

function loadPublicWfs(typeName: string, id: string, color: string): void {
  if (page.map.getLayer(id)) {
    console.log(`[公开 WFS] ${id} 已加载`);
    return;
  }
  const label = PUBLIC_LAYER_NAMES[typeName] ?? typeName;
  page.map.addWfs(PUBLIC_WFS_URL, typeName, {
    id,
    name: `天地图公开 · ${label}`,
    version: '2.0.0',
    strategy: 'bbox',
    count: 40,
    style: publicWfsStyle(typeName, color),
    onSuccess: (features) => console.log(`[公开 WFS] ${label} 本批加载 ${features.length} 个要素`),
    onError: (err) => console.error(`[公开 WFS] ${label} 加载失败：`, err),
  });
  console.log('[公开 WFS] 句柄已创建：', id, '状态：', page.map.getServiceStatus(id));
}

document.getElementById('btn-public-wfs')!.onclick = () => {
  const typeName = (document.getElementById('public-wfs-layer') as HTMLSelectElement).value;
  const color = POLYGON_TYPES.has(typeName) ? '#0d9488' : typeName === 'TDTService:HYDL' ? '#2563eb' : '#dc2626';
  loadPublicWfs(typeName, `pub-${typeName.split(':')[1].toLowerCase()}`, color);
};

/** 用两份真实公开 WFS 数据做卷帘对比：左侧行政区划面 BOUA，右侧公路 LRDL */
document.getElementById('btn-public-swipe')!.onclick = () => {
  loadPublicWfs('TDTService:BOUA', 'pub-boua', '#0d9488');
  loadPublicWfs('TDTService:LRDL', 'pub-lrdl', '#dc2626');
  page.map.swipeCompare('pub-boua', 'pub-lrdl', {
    position: 50,
    orientation: 'vertical',
    labelA: '行政区划面 BOUA（公开 WFS）',
    labelB: '公路 LRDL（公开 WFS）',
    onSuccess: (c) => console.log('[公开数据卷帘] 已开启，控制器：', c.id),
  });
  page.getTool('swipe')?.setActive(true);
};

// ---------- 数据上图：CSV / 坐标数组 / TopoJSON / KML / GPX / WKB / Shapefile ----------
const IMPORT_IDS = ['demo-csv', 'demo-coords', 'demo-topo', 'demo-kml', 'demo-gpx', 'demo-wkb', 'demo-shp', 'demo-label'];

function clearImported(): void {
  for (const id of IMPORT_IDS) {
    if (page.map.getLayer(id)) page.map.removeLayer(id);
  }
  highlightHandle?.remove();
  highlightHandle = null;
}

document.getElementById('btn-data-import')!.onclick = () => {
  clearImported();
  page.map.addCsvWithCoords(
    'name,lng,lat,pop\n监测点A,116.380,39.905,82\n监测点B,116.420,39.915,64\n监测点C,116.405,39.935,95',
    { id: 'demo-csv', name: 'CSV 带经纬度', onSuccess: (f) => console.log('CSV 要素数：', f.length) },
  );
  page.map.addCoordList([[116.36, 39.93], [116.40, 39.93], [116.44, 39.92]], {
    id: 'demo-coords', name: '坐标数组（线）', geometryType: 'LineString',
    style: { type: 'line', lineColor: '#7c3aed', lineWidth: 3 },
  });
  page.map.addTopoJSON({
    type: 'Topology',
    transform: { scale: [0.0002, 0.0002], translate: [116.37, 39.88] },
    arcs: [[[0, 0], [350, 0], [0, 250], [-350, 0], [0, -250]]],
    objects: { area: { type: 'Polygon', arcs: [[0]] } },
  }, {
    id: 'demo-topo', name: 'TopoJSON 面', objectName: 'area',
    style: { type: 'fill', fillColor: 'rgba(14, 165, 233, 0.25)', fillOutlineColor: '#0ea5e9' },
  });
  page.map.addKml(
    '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>KML 点</name><Point><coordinates>116.43,39.91</coordinates></Point></Placemark></Document></kml>',
    { id: 'demo-kml', name: 'KML', style: { type: 'circle', circleColor: '#dc2626', circleRadius: 8, textField: 'KML 点', textColor: '#1f2937' } },
  );
  page.map.addGpx(
    '<gpx version="1.1" creator="webgis-sdk" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="39.945" lon="116.39"><name>GPX 航点</name></wpt></gpx>',
    { id: 'demo-gpx', name: 'GPX', style: { type: 'circle', circleColor: '#059669', circleRadius: 8, textField: 'GPX 航点', textColor: '#1f2937' } },
  );
  console.log('已加载 CSV / 坐标数组 / TopoJSON / KML / GPX');
};

document.getElementById('btn-wkb')!.onclick = () => {
  if (page.map.getLayer('demo-wkb')) page.map.removeLayer('demo-wkb');
  const buf = new ArrayBuffer(21);
  const dv = new DataView(buf);
  dv.setUint8(0, 1);                 // little endian
  dv.setUint32(1, 1, true);          // wkbType = Point
  dv.setFloat64(5, 116.410, true);   // X = lng
  dv.setFloat64(13, 39.920, true);   // Y = lat
  page.map.addWkb(buf, {
    id: 'demo-wkb', name: 'WKB 点',
    style: { type: 'circle', circleColor: '#f59e0b', circleRadius: 9, circleStrokeColor: '#ffffff', circleStrokeWidth: 2, textField: 'WKB 点', textColor: '#92400e' },
  });
  console.log('WKB 点已加载');
};

(document.getElementById('shp-file') as HTMLInputElement).onchange = async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  if (page.map.getLayer('demo-shp')) page.map.removeLayer('demo-shp');
  try {
    const h = await page.map.addShapefile(await file.arrayBuffer(), { id: 'demo-shp', name: `Shapefile · ${file.name}` });
    console.log('Shapefile 已加载：', h.id);
  } catch (err) {
    console.error(' Shapefile 加载失败：', err);
  }
};

// ---------- 标注 / 高亮 / 像素拾取 ----------
document.getElementById('btn-label')!.onclick = () => {
  if (page.map.getLayer('demo-label')) page.map.removeLayer('demo-label');
  page.map.addLabel('LINESTRING(116.35 39.885, 116.45 39.885)', '示例线段（沿线标注）', {
    id: 'demo-label', name: '标注', textColor: '#92400e', textSize: 14, textHaloWidth: 3,
  });
  console.log('沿线标注已创建');
};

let highlightHandle: HighlightHandle | null = null;
document.getElementById('btn-highlight')!.onclick = () => {
  if (highlightHandle) {
    highlightHandle.remove();
    highlightHandle = null;
    console.log('高亮已撤销');
    return;
  }
  const gj = page.map.toGeoJSON('demo-geojson') as { features?: Array<{ id?: string | number; properties?: { name?: string } }> };
  const first = gj.features?.[0];
  if (!first?.id) return;
  highlightHandle = page.map.highlight(String(first.id), { layerId: 'demo-geojson' });
  console.log('已高亮要素：', first.properties?.name ?? first.id);
};

document.getElementById('btn-pick')!.onclick = () => {
  const handler = (ev: unknown) => {
    page.map.off('click', handler);
    const pixel = (ev as { pixel?: number[] }).pixel;
    if (!pixel) return;
    const hit = page.map.pickFeature(pixel, { hitTolerance: 6 });
    console.log('像素拾取结果：', hit);
  };
  page.map.on('click', handler);
  console.log('请在地图上点击一个要素');
};

document.getElementById('btn-clear-data')!.onclick = () => {
  const n = page.map.clearData('csv');
  clearImported();
  console.log('已清空导入数据（CSV 清理要素数：', n, '）');
};

// ---------- 空间分析 / 专题图 / 图层操作 ----------
function removeIfExists(id: string): void {
  try {
    if (page.map.getLayer(id)) page.map.removeLayer(id);
  } catch { /* 锁定图层跳过 */ }
}

const SQ_A = 'POLYGON((116.36 39.89, 116.40 39.89, 116.40 39.93, 116.36 39.93, 116.36 39.89))';
const SQ_B = 'POLYGON((116.38 39.91, 116.42 39.91, 116.42 39.95, 116.38 39.95, 116.38 39.91))';

document.getElementById('btn-analysis')!.onclick = () => {
  removeIfExists('demo-buffer');
  const buf = (page.map as unknown as {
    buffer: (wkt: string, d: number, o: Record<string, unknown>) => unknown;
    intersect: (a: string, b: string) => { features: unknown[] };
    union: (a: string, b: string) => { features: unknown[] };
    difference: (a: string, b: string) => { features: unknown[] };
    nearestPoint: (p: [number, number], fs: unknown) => { feature: { id?: string | number }; distance: number } | null;
  });
  const buffered = buf.buffer('POINT(116.397 39.908)', 2, {
    units: 'kilometers', addToMap: true, id: 'demo-buffer', name: '2km 缓冲区',
    style: { type: 'fill', fillColor: 'rgba(16,185,129,0.28)', fillOutlineColor: '#059669' },
  });
  const inter = buf.intersect(SQ_A, SQ_B);
  const uni = buf.union(SQ_A, SQ_B);
  const diff = buf.difference(SQ_A, SQ_B);
  const near = buf.nearestPoint([116.398, 39.909], DEMO_GEOJSON.features);
  console.log('缓冲/求交/求并/求差/最近要素：', {
    buffered, inter: inter.features.length, union: uni.features.length, difference: diff.features.length, nearest: near,
  });
};

document.getElementById('btn-spatial')!.onclick = () => {
  const map = page.map as unknown as {
    queryByCircle: (c: [number, number], r: number) => Array<{ properties?: { name?: string } }>;
    queryByPolygon: (wkt: string) => Array<{ properties?: { name?: string } }>;
  };
  const circle = map.queryByCircle([116.397, 39.908], 3000);
  const poly = map.queryByPolygon(SQ_A);
  console.log('圆选/多边形命中：', circle.map((f) => f.properties?.name), poly.map((f) => f.properties?.name));
};

document.getElementById('btn-thematic')!.onclick = () => {
  const map = page.map as unknown as {
    addHeatmap: (points: unknown, opts?: Record<string, unknown>) => { id: string };
    addCluster: (points: unknown, opts?: Record<string, unknown>) => { id: string };
    addChoropleth: (gj: unknown, field: string, opts?: Record<string, unknown>) => { id: string; legend: unknown[] };
  };
  const pts = DEMO_GEOJSON.features.filter((f) => f.geometry.type === 'Point')
    .map((f) => [...(f.geometry.coordinates as number[]), Number(f.properties.pop)]);
  removeIfExists('demo-heatmap'); removeIfExists('demo-cluster'); removeIfExists('demo-choro');
  map.addHeatmap(pts, { id: 'demo-heatmap', name: '热力图', weightField: 'weight', radius: 18 });
  map.addCluster(pts, { id: 'demo-cluster', name: '点聚合', distance: 60 });
  const choro = map.addChoropleth(DEMO_GEOJSON, 'pop', {
    id: 'demo-choro', name: '分级填色', breaks: [50, 80], colors: ['#dbeafe', '#60a5fa', '#1d4ed8'],
  });
  console.log('热力/聚合/分级填色已上图，图例：', choro.legend);
};

document.getElementById('btn-layer-ops')!.onclick = () => {
  const map = page.map as unknown as {
    setFeatureStyle: (layerId: string, fid: string, style: StyleInput | null) => void;
    setStyleByRule: (layerId: string, fn: StyleRuleFn) => void;
    setLayerFilter: (layerId: string, expr: unknown) => void;
    setLayerMinMaxZoom: (layerId: string, min: number, max: number) => void;
    lockLayer: (id: string) => void;
    unlockLayer: (id: string) => void;
    layerBlend: (id: string, mode: string) => void;
    getLayerLegend: (id: string) => unknown;
    onLayerEvent: (id: string, event: string, cb: (e: unknown) => void) => () => void;
  };
  const off = map.onLayerEvent('demo-geojson', 'change:visible', (e) => console.log('图层事件：', e));
  const firstId = (page.map.toGeoJSON('demo-geojson') as { features?: Array<{ id?: string | number }> }).features?.[0]?.id;
  if (firstId !== undefined) {
    map.setFeatureStyle('demo-geojson', String(firstId), { type: 'circle', circleColor: '#dc2626', circleRadius: 12 });
  }
  map.setStyleByRule('demo-geojson', (f) => ({ type: 'circle', circleColor: Number(f.properties?.pop) > 80 ? '#dc2626' : '#2563eb', circleRadius: 8 }));
  map.setLayerFilter('demo-geojson', ['>=', ['get', 'pop'], 40]);
  map.setLayerMinMaxZoom('demo-geojson', 3, 18);
  map.layerBlend('demo-geojson', 'normal');
  map.lockLayer('demo-geojson');
  try { map.layerBlend('demo-geojson', 'multiply'); } catch (e) { console.log('锁定生效，已阻止样式变更'); }
  map.unlockLayer('demo-geojson');
  console.log('图例：', map.getLayerLegend('demo-geojson'));
  setTimeout(off, 30000);
};

let demoGroup: { remove(): void; layerIds: readonly string[] } | null = null;
document.getElementById('btn-layer-group')!.onclick = () => {
  if (demoGroup) {
    demoGroup.remove();
    demoGroup = null;
    console.log('图层组已解散');
    return;
  }
  const map = page.map as unknown as { layerGroup: (name: string, ids: readonly string[]) => typeof demoGroup };
  demoGroup = map.layerGroup('演示分组', ['demo-geojson', 'demo-label']);
  console.log('图层组已创建：', demoGroup?.layerIds);
};

// ---------- 数据反导 / 时间轴 / 地图编排 / 定位视图 ----------

document.getElementById('btn-export-g')!.onclick = async () => {
  const map = page.map;
  const gj = map.toGeoJSON('demo-geojson') as { features?: Array<{ id?: string | number }> };
  const firstId = gj.features?.[0]?.id;
  const pdf = await map.exportPdf({ autoDownload: false, title: 'WebGIS SDK Demo' });
  console.log('', {
    pdfBytes: pdf.size,
    wkt: firstId !== undefined ? map.toWkt(String(firstId)) : null,
    kmlLength: map.toKml('demo-geojson').length,
    inExtent: map.getFeaturesInExtent([116.3, 39.8, 116.5, 40.0]).length,
  });
};

let demoTimeline: ReturnType<typeof page.map.createTimeline> | null = null;
document.getElementById('btn-timeline')!.onclick = () => {
  if (demoTimeline) {
    demoTimeline.remove();
    demoTimeline = null;
    console.log('时间轴已关闭');
    return;
  }
  demoTimeline = page.map.createTimeline({
    frames: ['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04'],
    initialTime: '2024-01-01',
  });
  demoTimeline.bindTimelineToLayers(['demo-geojson']);
  console.log('时间轴已挂载，绑定 demo-geojson');
};

let demoTrack: ReturnType<typeof page.map.addTrajectoryPlayback> | null = null;
document.getElementById('btn-trajectory')!.onclick = () => {
  if (demoTrack) {
    demoTrack.remove();
    demoTrack = null;
    console.log('轨迹回放已移除');
    return;
  }
  const track = [
    { time: '2024-01-01', lngLat: [116.36, 39.89] as [number, number] },
    { time: '2024-01-02', lngLat: [116.39, 39.91] as [number, number] },
    { time: '2024-01-03', lngLat: [116.42, 39.93] as [number, number] },
    { time: '2024-01-04', lngLat: [116.45, 39.90] as [number, number] },
  ];
  demoTrack = page.map.addTrajectoryPlayback(track, { autoPlay: true, speed: 1 });
  console.log('轨迹回放已启动：', demoTrack.id, '图层：', demoTrack.layerId);
};

document.getElementById('btn-frames')!.onclick = async () => {
  const frames = await page.map.exportTimelineFrames();
  console.log('导出的帧序列：', frames.length, '帧，首帧大小', frames[0]?.size ?? 0);
};

let demoPanes: ReturnType<typeof page.map.multiPaneLayout> | null = null;
document.getElementById('btn-panes')!.onclick = () => {
  if (demoPanes) {
    demoPanes.remove();
    demoPanes = null;
    console.log('多窗格已关闭');
    return;
  }
  demoPanes = page.map.multiPaneLayout({
    panes: [
      { id: 'pane-a', title: '窗格 A（zoom 9）', center: [116.397, 39.908], zoom: 9, layers: ['demo-geojson'] },
      { id: 'pane-b', title: '窗格 B（zoom 12）', center: [116.397, 39.908], zoom: 12, layers: ['demo-geojson'] },
    ],
    sync: true,
  });
  console.log('双窗格联动已创建：', demoPanes.panes.map((p) => p.id));
};

let demoDiff: ReturnType<typeof page.map.differenceHighlight> | null = null;
document.getElementById('btn-diff')!.onclick = () => {
  if (demoDiff) {
    demoDiff.remove();
    demoDiff = null;
    console.log('差异高亮已移除');
    return;
  }
  demoDiff = page.map.differenceHighlight(
    'POLYGON((116.36 39.89, 116.40 39.89, 116.40 39.93, 116.36 39.93, 116.36 39.89))',
    'POLYGON((116.38 39.91, 116.42 39.91, 116.42 39.95, 116.38 39.95, 116.38 39.91))',
  );
  console.log('差异高亮已上图：', demoDiff.layerId, demoDiff.result.features.length, '个要素');
};

let demoAux: Array<{ remove(): void }> = [];
document.getElementById('btn-inset')!.onclick = () => {
  if (demoAux.length) {
    demoAux.forEach((h) => h.remove());
    demoAux = [];
    console.log('画中画与放大镜已关闭');
    return;
  }
  const inset = page.map.insetMap([116.36, 39.87, 116.44, 39.95], { title: '画中画', size: [200, 140] });
  const mag = page.map.magnifier(116.397, 39.908, 3, { size: 140 });
  demoAux = [inset, mag];
  console.log('画中画与 3x 放大镜已创建');
};

let demoLocate: ReturnType<typeof page.map.showLocation> | null = null;
document.getElementById('btn-location')!.onclick = () => {
  const map = page.map;
  const history = map.viewHistory();
  map.flyTo([116.42, 39.92], { zoom: 12 });
  setTimeout(() => {
    if (history.canBack()) history.back();
  }, 600);
  const lock = map.lockView({ allowZoom: true });
  lock.unlock();
  const along = map.animateAlong([[116.37, 39.89], [116.42, 39.93]], { duration: 1200, followBearing: true });
  setTimeout(() => along.stop(), 1400);
  if (demoLocate) demoLocate.remove();
  demoLocate = map.showLocation(116.397, 39.908, { pulse: true });
  map.setLocateStyle({ circleColor: '#059669', pulse: true });
  console.log('视图历史/锁定/漫游/定位点已触发，当前位置：', demoLocate.layerId);
  console.log('地理编码采用 provider 注入或默认 Nominatim，可在控制台单独调用 addressToCoord / coordToAddress');
};

let demoResponsive: { remove(): void } | null = null;
document.getElementById('btn-responsive')!.onclick = () => {
  if (demoResponsive) {
    demoResponsive.remove();
    demoResponsive = null;
    console.log('响应式自适应已停止');
    return;
  }
  demoResponsive = page.map.responsiveLayout();
  console.log('响应式自适应已启用');
};

// ---------- 纹理动效 / 扩展服务 / 三维与大数据 ----------
const EXTENDED_LAYER_PREFIXES = /^demo-(pattern|track|img|marker|sprite|video|flow|pulse|fly|radar|wave|tms|tilejson|ogc|wcs|ag-)/;
document.getElementById('btn-clear-bc')!.onclick = () => {
  const map = page.map as unknown as { getAllLayers(): Array<{ id?: string }>; removeLayer(id: string): void };
  const ids = map.getAllLayers().map((l) => l.id).filter((id): id is string => Boolean(id && EXTENDED_LAYER_PREFIXES.test(id)));
  ids.forEach((id) => map.removeLayer(id));
  console.log('已清空图层：', ids.length);
};

document.getElementById('btn-bc')!.onclick = async () => {
  const map = page.map as unknown as Record<string, (...a: unknown[]) => unknown>;
  const line = 'LINESTRING(116.35 39.88,116.39 39.90,116.44 39.92)';
  const poly = 'POLYGON((116.34 39.86,116.42 39.86,116.42 39.92,116.34 39.92,116.34 39.86))';
  const handles = [
    map.addPatternFill(poly, 'data:image/png;base64,AA==', { id: 'demo-pattern', fallbackColor: '#0ea5e9' }),
    map.addWktImageTrack(line, 'data:image/png;base64,AA==', { id: 'demo-track', spacing: 36 }),
    map.addImageOverlay([116.35, 39.87, 116.43, 39.93], 'data:image/png;base64,AA==', { id: 'demo-img', opacity: 0.3 }),
    map.addMarkerIcon(116.397, 39.908, 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIzMCI+PHBhdGggZD0iTTEyIDAgQzUgMCAwIDUgMCAxMiAwIDIxIDEyIDMwIDEyIDMwIEMxMiAzMCAyNCAyMSAyNCAxMiAyNCA1IDE5IDAgMTIgMFoiIGZpbGw9IiNmOTczMTYiLz48L3N2Zz4=', { id: 'demo-marker', size: [24, 30] }),
    map.addSpriteAnimation(116.41, 39.90, ['data:image/png;base64,AA=='], { id: 'demo-sprite' }),
    map.addFlowLine(line, { id: 'demo-flow', color: '#38bdf8', speed: 120 }),
    map.addPulsePoint(116.397, 39.908, { id: 'demo-pulse', color: '#ef4444' }),
    map.addFlyLine([116.34, 39.86], [116.45, 39.94], { id: 'demo-fly', color: '#f97316' }),
    map.addRadarScan(116.39, 39.90, { id: 'demo-radar', color: '#22c55e' }),
    map.addWaterWave('POLYGON((116.36 39.88,116.40 39.88,116.40 39.91,116.36 39.91,116.36 39.88))', { id: 'demo-wave' }),
  ] as Array<{ id: string; pause(): void; resume(): void }>;
  const paused = map.pauseEffect('demo-flow');
  map.resumeEffect('demo-flow');
  console.log('[B/C] 纹理/动效图层已创建：', handles.length, '暂停恢复：', paused);
};

document.getElementById('btn-i-services')!.onclick = async () => {
  const map = page.map as unknown as Record<string, (...a: unknown[]) => unknown>;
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
  console.log('批量服务：', batch.succeeded.length, '/', batch.total, 'CSW 记录：', csw.total, 'WPS：', wps.status());
};

document.getElementById('btn-three')!.onclick = async () => {
  const map = page.map as unknown as Record<string, (...a: unknown[]) => unknown>;
  try {
    const scene = await map.initThreeScene({ id: 'demo-three' }) as { remove(): void };
    const pos = [116.397, 39.908, 0];
    await map.addThreePrimitive(pos, { id: 'demo-three-box', shape: 'box', size: 30, color: '#38bdf8' });
    await map.addParticleEffect('snow', { id: 'demo-three-snow', center: pos, count: 120, spread: 120 });
    await map.addTubeFlow('LINESTRING(116.38 39.90,116.41 39.92)', { id: 'demo-three-tube', altitude: 40 });
    await map.addClippingPlane({ id: 'demo-three-clip', enabled: false });
    await map.addInstancedMesh([pos, [116.40, 39.91, 0]], { id: 'demo-three-inst', shape: 'cone', size: 6 });
    (window as unknown as { __demoThree?: unknown }).__demoThree = scene;
    console.log('Three.js 场景已创建，贴地几何体/粒子/管道流/实例化网格已加载');
  } catch (err) {
    console.warn(' 当前环境无 WebGL，已按能力降级：', (err as Error).message);
  }
};

document.getElementById('btn-deck')!.onclick = async () => {
  const map = page.map as unknown as Record<string, (...a: unknown[]) => unknown>;
  try {
    const deck = await map.initDeckLayer({ id: 'demo-deck' }) as { remove(): void };
    const a = await map.addScatterplotLayer([
      { position: [116.397, 39.908], name: '中心', pop: 90 },
      { position: [116.43, 39.92], name: '东', pop: 65 },
      { position: [116.36, 39.88], name: '西', pop: 78 },
    ], { id: 'demo-deck-points', getSize: 120, getColor: [56, 189, 248, 210] });
    await map.addArcLayer([{ source: [116.36, 39.88], target: [116.44, 39.94] }], { id: 'demo-deck-arc', getColor: [249, 115, 22, 220] });
    await map.addL7Layer('heatmap', [{ position: [116.397, 39.908] }, { position: [116.43, 39.92] }], { id: 'demo-deck-heat' });
    await map.setLayerPickable(a, true);
    await map.onLayerHover(a, (info: unknown) => console.log('deck hover:', info));
    (window as unknown as { __demoDeck?: unknown }).__demoDeck = deck;
    console.log('deck.gl 大数据图层已挂载：散点 / 弧线 / 热力');
  } catch (err) {
    console.warn(' 当前环境无 WebGL，已按能力降级：', (err as Error).message);
  }
};

let demoInteractions: Array<{ destroy(): void }> = [];
document.getElementById('btn-f-interact')!.onclick = () => {
  demoInteractions.forEach((h) => h.destroy());
  demoInteractions = [];
  const map = page.map as unknown as Record<string, (...a: unknown[]) => unknown>;
  const tip = map.hoverTooltip({ title: '{name}', delay: 40 }) as { destroy(): void };
  const menu = map.addContextMenu([
    { label: '放大到此点', onClick: (ctx: { lngLat: [number, number] }) => map.flyTo(ctx.lngLat, { zoom: 13 }) },
    { label: '查看要素', onClick: (ctx: { feature?: unknown }) => console.log('要素：', ctx.feature) },
    { label: '', divider: true },
    { label: '退出选择模式', onClick: () => sel.destroy() },
  ]) as { destroy(): void };
  const sel = map.selectMode('multi', {
    onChange: (items: unknown[]) => console.log('当前选中：', items.length),
  }) as { destroy(): void };
  const snap = map.snapToFeature({ pixelTolerance: 12, type: 'vertex,edge' }) as { destroy(): void };
  demoInteractions = [tip, menu, sel, snap];
  const first = (map.toGeoJSON('demo-geojson') as { features?: Array<{ id?: string }> }).features?.[0];
  if (first?.id) {
    const edit = map.editFeature(String(first.id), {
      onGeometryChange: (g: unknown) => console.log('几何已变化：', g),
    }) as { destroy(): void };
    demoInteractions.push(edit);
  }
  console.log('悬停提示、右键菜单、多选、要素编辑、捕捉吸附已启用');
};
document.getElementById('btn-f-clear')!.onclick = () => {
  demoInteractions.forEach((h) => h.destroy());
  demoInteractions = [];
  console.log('已关闭交互与编辑态');
};

mountStandard('');
