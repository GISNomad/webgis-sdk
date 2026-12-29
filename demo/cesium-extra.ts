/** Cesium 3D 引擎扩展示例：与 OpenLayers 示例分类逐项对应，按需加载 webgis-sdk/cesium */

import type { ExampleCategory, ExampleItem } from './catalog';
import { MOCK_VIEWPORT_BODY } from './mock-viewport-body';

export const CESIUM_EXTRA_CATEGORIES: ExampleCategory[] = [
  { id: 'cesium-data', engine: 'cesium', name: '数据解析与上图', icon: '数', desc: 'GeoJSON / WKT / WKB / Shapefile / KML / GPX / CSV / TopoJSON 与样式 Schema' },
  { id: 'cesium-composition', engine: 'cesium', name: '地图编排', icon: '编', desc: '影像卷帘、闪烁对比、多窗格联动、差异高亮与画中画' },
  { id: 'cesium-time-view', engine: 'cesium', name: '时序 · 视图 · 导出', icon: '时', desc: '时间轴、轨迹回放、逐帧导出、定位漫游与状态序列化' },
  { id: 'cesium-services', engine: 'cesium', name: 'OGC 与公开服务', icon: '服', desc: 'WMS / XYZ / WFS / WMTS / MVT / PMTiles / ArcGIS REST / TMS / OGC API / CSW / WPS' },
  { id: 'cesium-extensions', engine: 'cesium', name: '交互与三维扩展', icon: '拓', desc: '悬停、右键、弹窗、绘制量测与 Cesium 三维扩展；明确标注不支持项' },
];

let serial = 55;
const C = (
  id: string, category: string, title: string, desc: string, tags: string[], source: string, hint?: string,
): ExampleItem => ({ id, code: String(++serial).padStart(2, '0'), engine: 'cesium', category, title, desc, tags, source, hint });

/** 示例通用控件注入片段，保证每段源码自包含 */
const BAR = `const bar = document.getElementById('r-controls');
const info = document.createElement('div');
info.style.cssText = 'padding:4px 8px;background:#0f172add;color:#fff;font-size:12px;margin-bottom:4px;';
bar.appendChild(info);
const btn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); return b; };`;

export const CESIUM_EXTRA_EXAMPLES: ExampleItem[] = [

  // ---------- 三维场景与页面壳（对应 OL start） ----------
  C('cesium-page-blank', 'cesium-start', 'Cesium 零配置极简页面',
    'blank 预设只保留三维画布与统一底图切换器，不预置业务图层；通过 view 直接定位。',
    ['blank', '底图切换', '按需引入'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
});
setPage(page);
console.log('零配置页面已就绪，左上角可切换天地图矢量 / 影像 / 地形 / 离线经纬网');`,
    '默认不加载业务图层；填写右上角天地图 key 后，左上角下拉可切换在线底图。'),

  C('cesium-page-config', 'cesium-start', '工具条 / 主题 / 运行时更新 / 自定义工具',
    '与 OL 同构的配置化页面壳：9 方位工具条、状态栏经纬度格式、明暗主题、updateConfig 与 registerTool。',
    ['registerTool', 'updateConfig', '明暗主题'],
`const { createCesiumMapPage } = await loadCesium();
registerTool({
  id: 'cesium-reset-view', label: '回到北京', tooltip: '回到北京',
  onActivate: (p) => p.map.flyTo([116.397, 39.908], { height: 18000 }),
});
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
  toolbar: { position: 'top-right', orientation: 'vertical', grouped: true,
    items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'measure-distance', 'measure-area', 'cesium-reset-view', 'fullscreen'] },
  statusbar: { position: 'bottom-left', items: ['cursor-coord', 'zoom', 'crs'],
    cursorCoord: { format: 'dms', precision: 6, crs: 'EPSG:4326', showLabel: true } },
  panels: { layers: { position: 'right', opened: false } },
  ui: { theme: 'dark' },
});
setPage(page);
${BAR}
let dark = true;
btn('切换明暗主题', () => { dark = !dark; page.updateConfig({ ui: { theme: dark ? 'dark' : 'light' } }); info.textContent = '主题：' + (dark ? '深色' : '浅色'); });
btn('工具条移到左侧', () => page.updateConfig({ toolbar: { position: 'left', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'cesium-reset-view', 'fullscreen'] } }));
console.log('Cesium 页面壳配置化能力就绪');`,
    '点击右上角「回到北京」自定义工具验证 registerTool；按钮可切换主题与工具条位置。'),

  // ---------- 数据解析与上图（对应 OL data） ----------
  C('cesium-data-vector', 'cesium-data', 'GeoJSON 样式 Schema / CSV / 坐标数组 / TopoJSON',
    '与 OL 一致的数据解析入口，样式规则函数与表达式映射为 Cesium Entity 样式。',
    ['GeoJSON', 'CSV', 'TopoJSON', '样式 Schema'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
});
setPage(page);
const map = page.map;
const geo = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '示例点 A', pop: 88 }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
  { type: 'Feature', properties: { name: '示例点 B', pop: 96 }, geometry: { type: 'Point', coordinates: [116.402, 39.918] } },
  { type: 'Feature', properties: { name: '示例面', pop: 42 }, geometry: { type: 'Polygon', coordinates: [[[116.37, 39.89], [116.42, 39.89], [116.42, 39.93], [116.37, 39.93], [116.37, 39.89]]] } },
]};
const styleFn = (f) => f.geometry.type === 'Polygon'
  ? { type: 'fill', fillColor: 'rgba(37,99,235,0.28)', fillOutlineColor: '#2563eb' }
  : { type: 'circle', circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 0, 8, 100, 20],
      circleColor: ['case', ['>', ['get', 'pop'], 90], '#ef4444', '#2563eb'] };
map.addGeoJSON(geo, { id: 'cesium-geo', name: 'GeoJSON 样式表达式', style: styleFn });
const csv = 'name,lng,lat,pop\\n监测点A,116.380,39.905,82\\n监测点B,116.420,39.915,64\\n监测点C,116.405,39.935,95';
map.addCsvWithCoords(csv, { id: 'cesium-csv', name: 'CSV 带经纬度' });
map.addCoordList([[116.36, 39.93], [116.40, 39.93], [116.44, 39.92]], {
  id: 'cesium-coords', name: '坐标数组（线）', geometryType: 'LineString',
  style: { type: 'line', lineColor: '#7c3aed', lineWidth: 3 },
});
const topology = { type: 'Topology',
  transform: { scale: [0.0002, 0.0002], translate: [116.37, 39.88] },
  arcs: [[[0, 0], [350, 0], [0, 250], [-350, 0], [0, -250]]],
  objects: { area: { type: 'Polygon', arcs: [[0]] } } };
map.addTopoJSON(topology, { id: 'cesium-topo', name: 'TopoJSON 面', objectName: 'area',
  style: { type: 'fill', fillColor: 'rgba(14,165,233,0.25)', fillOutlineColor: '#0ea5e9' } });
map.fitBounds([116.35, 39.87, 116.45, 39.95]);
console.log('CSV / 坐标数组 / TopoJSON / GeoJSON 已上图');`),

  C('cesium-data-kml-gpx', 'cesium-data', 'KML / GPX / WKT 解析与定位',
    'KML 地标、GPX 轨迹与 WKT 几何统一解析并自动定位到数据范围。',
    ['KML', 'GPX', 'WKT'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', { engine: 'cesium', preset: 'blank', view: { center: [116.397, 39.908], zoom: 11 } });
setPage(page);
const map = page.map;
const kml = '<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>KML 地标</name><Point><coordinates>116.397,39.908</coordinates></Point></Placemark></Document></kml>';
const gpx = '<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>GPX 轨迹</name><trkseg><trkpt lat="39.900" lon="116.370"/><trkpt lat="39.910" lon="116.400"/><trkpt lat="39.920" lon="116.430"/></trkseg></trk></gpx>';
map.addKml(kml, { id: 'cesium-kml', name: 'KML 地标' });
map.addGpx(gpx, { id: 'cesium-gpx', name: 'GPX 轨迹' });
map.addWkt('POLYGON((116.38 39.90, 116.41 39.90, 116.41 39.92, 116.38 39.92, 116.38 39.90))', {
  id: 'cesium-wkt', name: 'WKT 面',
});
map.fitToLayer('cesium-wkt');
${BAR}
btn('定位 WKT', () => map.fitWktBounds([116.38, 39.90, 116.41, 39.92]));
info.textContent = 'KML / GPX / WKT 已加载';
console.log('KML / GPX / WKT 示例就绪');`),

  C('cesium-data-wkb-shp', 'cesium-data', 'WKB 二进制几何 / Shapefile(.zip) 导入',
    '零依赖 WKB 解析支持 2D/3D 几何；选择本地 .zip 导入 Shapefile 并自动定位到数据范围。',
    ['WKB', 'Shapefile', '文件上传'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', { engine: 'cesium', preset: 'blank', view: { center: [116.397, 39.908], zoom: 12 } });
setPage(page);
const map = page.map;
// WKB: 小端 Point(116.397 39.908 50) = 01 + 01000000 + 3D 点坐标
const bytes = new Uint8Array(29);
const dv = new DataView(bytes.buffer);
dv.setUint8(0, 1); dv.setUint32(1, 1, true);
dv.setFloat64(5, 116.397, true); dv.setFloat64(13, 39.908, true); dv.setFloat64(21, 50, true);
map.addWkb(bytes, { id: 'cesium-wkb', name: 'WKB 3D 点' });
${BAR}
const label = document.createElement('label');
label.className = 'g-btn'; label.style.cursor = 'pointer'; label.textContent = '选择 Shapefile(.zip)';
const file = document.createElement('input');
file.type = 'file'; file.accept = '.zip'; file.hidden = true;
label.appendChild(file); bar.appendChild(label);
file.onchange = async () => {
  const f = file.files && file.files[0]; if (!f) return;
  try {
    const h = await map.addShapefile(await f.arrayBuffer(), { id: 'cesium-shp', name: 'Shapefile · ' + f.name });
    info.textContent = 'Shapefile 已导入并定位：' + h.id;
    log('Shapefile 导入成功', h.id);
  } catch (e) { info.textContent = '解析失败：' + String(e); }
};
map.fitBounds([116.35, 39.87, 116.45, 39.95]);
console.log('WKB 已加载；选择本地 .zip 可导入 Shapefile');`,
    '点击「选择 Shapefile(.zip)」导入本地压缩包，纯前端解析并自动定位。'),

  C('cesium-data-pick', 'cesium-data', '像素拾取 / 要素高亮 / 沿线标注与弹窗',
    '点击三维要素拾取属性并高亮，支持沿线标注、图标标注与弹窗展示。',
    ['拾取', '高亮', '沿线标注', '弹窗'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  popup: { enabled: true, maxWidth: 300, titleField: 'name' },
});
setPage(page);
const map = page.map;
const geo = { type: 'FeatureCollection', features: [
  { type: 'Feature', id: 'cesium-pick-0', properties: { name: '天安门', type: '地标' }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
  { type: 'Feature', properties: { name: '示例建筑', type: '建筑' }, geometry: { type: 'Polygon', coordinates: [[[116.402, 39.912], [116.408, 39.912], [116.408, 39.916], [116.402, 39.916], [116.402, 39.912]]] } },
]};
map.addGeoJSON(geo, { id: 'cesium-pick', name: '可拾取要素' });
map.addLabel('POINT(116.397 39.908)', '北京 · 天安门', { height: 120, color: '#fef08a' });
let hl = null;
map.on('map:click', (e) => {
  const hit = map.pickFeature(e.lngLat);
  if (hit) { map.addPopup(e.lngLat, '<b>' + (hit.properties?.name ?? '要素') + '</b><br>类型：' + (hit.properties?.type ?? '-')); log('拾取要素', hit.properties); }
});
${BAR}
btn('高亮 / 取消高亮', () => {
  if (hl) { hl.clear(); hl = null; info.textContent = '已取消高亮'; }
  else { hl = map.highlight('cesium-pick-0', { layerId: 'cesium-pick' }); info.textContent = '高亮示例要素'; }
});
console.log('拾取与高亮就绪');`),

  // ---------- 空间分析与专题图（对应 OL analysis） ----------
  C('cesium-analysis-vector', 'cesium-analysis', '缓冲 / 布尔运算 / 空间查询 / 等值线',
    '与 OL 复用同一套 Turf 核心算法：缓冲、并差交、圆选与多边形查询，并叠加规则栅格等值线。',
    ['缓冲', '布尔运算', '空间查询', '等值线'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
});
setPage(page);
const map = page.map;
const polyA = { type: 'Polygon', coordinates: [[[116.38, 39.90], [116.40, 39.90], [116.40, 39.92], [116.38, 39.92], [116.38, 39.90]]] };
const polyB = { type: 'Polygon', coordinates: [[[116.395, 39.91], [116.415, 39.91], [116.415, 39.93], [116.395, 39.93], [116.395, 39.91]]] };
map.addGeoJSON(polyA, { id: 'poly-a', name: '面 A', style: { type: 'fill', fillColor: 'rgba(37,99,235,0.25)', fillOutlineColor: '#2563eb' } });
map.addGeoJSON(polyB, { id: 'poly-b', name: '面 B', style: { type: 'fill', fillColor: 'rgba(239,68,68,0.25)', fillOutlineColor: '#ef4444' } });
const buf = map.buffer('POINT(116.397 39.908)', 1200);
map.addGeoJSON(buf, { id: 'cesium-buffer', name: '1200m 缓冲区', style: { type: 'fill', fillColor: 'rgba(16,185,129,0.22)', fillOutlineColor: '#10b981' } });
const diff = map.difference(polyA, polyB);
map.addGeoJSON(diff, { id: 'cesium-diff', name: 'A - B 差集', style: { type: 'fill', fillColor: 'rgba(245,158,11,0.45)', fillOutlineColor: '#f59e0b' } });
${BAR}
btn('圆选要素', () => {
  const pts = map.queryByCircle([116.397, 39.908], 1500, { layerId: 'cesium-points' });
  info.textContent = '圆选命中 ' + pts.length + ' 个要素';
});
btn('多边形查询', () => {
  const pts = map.queryByPolygon(polyA, { layerId: 'cesium-points' });
  info.textContent = '面查询命中 ' + pts.length + ' 个要素';
});
btn('等值线', () => {
  const w = 20, h = 16, values = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - 10, dy = y - 8;
    values.push(Math.round(100 + 60 * Math.exp(-(dx * dx + dy * dy) / 28)));
  }
  const hIso = map.addIsoline({ bounds: [116.36, 39.88, 116.44, 39.94], width: w, height: h, values }, { interval: 10, name: '模拟高程等值线' });
  info.textContent = '等值线已上图，图例 ' + hIso.legend.length + ' 项';
});
map.addGeoJSON({ type: 'FeatureCollection', features: [[116.388,39.905],[116.397,39.908],[116.405,39.915],[116.412,39.903]].map((c, i) => ({
  type: 'Feature', id: 'p' + i, properties: { name: '点 ' + i }, geometry: { type: 'Point', coordinates: c },
})) }, { id: 'cesium-points', name: '查询点集' });
map.fitBounds([116.36, 39.87, 116.45, 39.95]);
console.log('缓冲 / 差集 / 空间查询 / 等值线就绪');`),

  C('cesium-analysis-atglobe', 'cesium-analysis', '3D Tiles 裁剪 / 压平 / 地形夸张 / 淹没（借鉴 atglobe）',
    '默认加载本机郑州 3D Tiles（缺失时自动回退本地模拟盒体），演示 ENU 裁剪面、压平、地形夸张与水平面淹没裁切。',
    ['3D Tiles', '裁剪压平', '地形夸张', '淹没'],
`const { createCesiumMapPage, readTilesetVerticalRange } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [113.62, 34.75], zoom: 11 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
});
setPage(page);
const map = page.map;
const REAL_URL = '/local-3dtiles/tileset.json';
const MOCK_URL = '/mock-ogc/3dtiles/tileset.json';
const activeId = 'cesium-tiles';
let activeUrl = REAL_URL;
let desiredHeight = 6000;
let activeLabel = '郑州真实 3D Tiles';
let exaggeration = 1;
const verticalRange = () => readTilesetVerticalRange(map.getLayer(activeId)?.tileset);
${BAR}
map.on('layer:change', (e) => {
  if (e.action === 'ready' && e.id === activeId) {
    if (activeUrl === REAL_URL) map.setTilesetStyle(activeId, { color: '#dbeafe' });
    const c = map.getViewState().center;
    map.flyTo(c, { height: desiredHeight, pitch: -42, heading: 25 });
    info.textContent = activeLabel + ' 已加载并定位';
  }
});
map.on('layer:error', (e) => {
  if (e.id === activeId && activeUrl === REAL_URL) loadTiles(MOCK_URL, '本地模拟盒体', 1100);
});
function loadTiles(url, label, height) {
  activeUrl = url; activeLabel = label; desiredHeight = height;
  exaggeration = 1;
  map.terrainExaggeration(1);
  map.removeLayer(activeId);
  map.clearClippingPlanes();
  info.textContent = label + ' 加载中…';
  map.add3dTiles(url, { id: activeId, name: label, autoFit: true });
}
loadTiles(REAL_URL, '郑州真实 3D Tiles', 6000);
btn('加载郑州真实模型', () => loadTiles(REAL_URL, '郑州真实 3D Tiles', 6000));
btn('切回模拟盒体', () => loadTiles(MOCK_URL, '本地模拟盒体', 1100));
btn('设置裁剪面', () => {
  const n = map.setClippingPlanes({ layerId: activeId, planes: [{ normal: [1, 0, 0], distance: 0 }], edgeVisible: true, color: '#ff4d4f' });
  info.textContent = '裁剪面数量：' + n + '（红色为剖切边）';
});
btn('清除裁剪', () => { map.clearClippingPlanes(); info.textContent = '裁剪面与水位面已清除'; });
btn('压平 3D Tiles', () => {
  map.resetTilesetGeometry(activeId);
  exaggeration = 1;
  const range = verticalRange();
  const ok = map.flatten3dTiles({ layerId: activeId, height: range ? range[0] : 0 });
  info.textContent = '压平结果：' + ok + '（以模型底部 ' + Math.round(range?.[0] ?? 0) + ' m 为基准，Z 压缩至 5%）';
});
btn('地形夸张 ×2', () => {
  exaggeration = exaggeration === 1 ? 2 : 1;
  if (exaggeration === 2) map.resetTilesetGeometry(activeId);
  map.terrainExaggeration(exaggeration);
  info.textContent = '地形夸张 ×' + exaggeration + '（再次点击恢复 ×1）';
});
btn('水平面淹没裁切', () => {
  map.resetTilesetGeometry(activeId);
  exaggeration = 1;
  const range = verticalRange();
  // 水位取模型实际高差的 80%，保留建筑主体、淹没顶部楼层
  const water = range ? range[0] + (range[1] - range[0]) * 0.8 : 0;
  const n = map.tilesetFlood(activeId, water);
  info.textContent = '淹没裁切面：' + n + '，水位 ' + Math.round(water) + ' m（蓝色水面）';
});
btn('恢复模型原状', () => {
  map.resetTilesetGeometry(activeId);
  map.clearClippingPlanes();
  exaggeration = 1;
  info.textContent = '模型几何、裁剪面与夸张系数已恢复';
});
btn('4490 影像瓦片', () => { const h = map.add4490Imagery('/mock-ogc/tiles/{z}/{x}/{y}.png', { id: 'cesium-4490', name: 'CGCS2000 模拟影像' }); info.textContent = '4490 影像已加载：' + h.id; });
console.log('3D Tiles 裁剪 / 压平 / 淹没与 atglobe 借鉴能力就绪');`,
    '默认加载本机郑州 3D Tiles（/local-3dtiles，可用 WEBGIS_LOCAL_3DTILES 覆盖），缺失时回退离线模拟盒体；验证 ENU 裁剪、压平与淹没。'),

  // ---------- 三维图层与服务 / 图层操作（对应 OL layers） ----------
  C('cesium-layer-ops', 'cesium-layers', '样式规则 / 过滤 / 锁定 / 图例 / 图层组与排序',
    '与 OL 同构的图层树操作：样式规则、属性过滤、锁定、图例、分组、排序、级别限制与范围控制。',
    ['样式规则', '图层过滤', '图层组', '图例'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  panels: { layers: { position: 'right', opened: true }, layerTreeDraggable: true },
});
setPage(page);
const map = page.map;
const features = Array.from({ length: 24 }, (_, i) => ({
  type: 'Feature', id: 'f' + i,
  properties: { name: '点 ' + i, value: 20 + (i * 13) % 80 },
  geometry: { type: 'Point', coordinates: [116.36 + (i % 8) * 0.01, 39.89 + Math.floor(i / 8) * 0.012] },
}));
map.addGeoJSON({ type: 'FeatureCollection', features }, { id: 'cesium-ops', name: '规则样式点集' });
map.setStyleByRule('cesium-ops', (f) => ({
  type: 'circle',
  circleRadius: Number(f.properties.value) > 60 ? 14 : 8,
  circleColor: Number(f.properties.value) > 60 ? '#ef4444' : '#2563eb',
  circleStrokeColor: '#ffffff', circleStrokeWidth: 2,
}));
map.layerGroup('业务图层组', ['cesium-ops']);
${BAR}
btn('按高值过滤', () => { map.setLayerFilter('cesium-ops', ['>', ['get', 'value'], 60]); info.textContent = '仅显示 value > 60 的点'; });
btn('清除过滤', () => { map.setLayerFilter('cesium-ops', null); info.textContent = '过滤已清除'; });
btn('锁定图层', () => { map.lockLayer('cesium-ops'); info.textContent = '图层已锁定，不可删除'; });
btn('解锁图层', () => { map.unlockLayer('cesium-ops'); info.textContent = '图层已解锁'; });
btn('级别与范围限制', () => { map.setLayerMinMaxZoom('cesium-ops', 10, 16); map.setLayerExtent('cesium-ops', [116.36, 39.88, 116.45, 39.94]); info.textContent = 'LOD 10–16 / 范围已设置'; });
btn('排序与图例', () => { map.sortLayers(['cesium-ops']); info.textContent = '图例：' + JSON.stringify(map.getLayerLegend('cesium-ops')); });
map.fitBounds([116.35, 39.87, 116.45, 39.95]);
console.log('图层控制能力就绪，图层树节点数：' + map.getLayerTree().length);`),

  C('cesium-layer-3d', 'cesium-layers', '3D Tiles / I3S / Terrain / WKT 快视图',
    '加载 3D Tiles（模拟盒体 + 本机郑州真实模型）、地形夸张与按任意 WKT 多边形裁切的卫星快视图；I3S / Terrain 可通过 URL 接入。',
    ['3D Tiles', 'Terrain', 'WKT 快视图', '原生扩展'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 15 },
  panels: { layers: { position: 'right', opened: true } },
});
setPage(page);
const map = page.map;
await map.add3dTiles('/mock-ogc/3dtiles/tileset.json', { id: 'cesium-model', name: '本地模拟 3D Tiles', autoFit: false });
// 卫星快视图：非等比拉伸铺满 WKT 范围，并按斜四边形外环裁切
const satellite = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#2f6b4f"/><rect x="0" y="0" width="140" height="140" fill="#3f7d52"/><rect x="140" y="120" width="116" height="136" fill="#8a7a4e"/><path d="M0 80 Q90 60 256 110 M0 180 Q130 150 256 200 M80 0 Q60 120 110 256 M190 0 Q170 130 215 256" stroke="#cbd5e1" stroke-width="3" fill="none" opacity="0.8"/><path d="M0 130 L256 155 M135 0 L145 256" stroke="#fbbf24" stroke-width="2" fill="none"/></svg>');
map.addWktImage(
  'POLYGON((116.405 39.900, 116.422 39.902, 116.424 39.914, 116.407 39.916, 116.405 39.900))',
  satellite,
  { name: '斜四边形 WKT 快视图', clipToWkt: true, outlineColor: '#fbbf24', outlineWidth: 3 },
);
map.flyTo([116.408, 39.908], { height: 3800, pitch: -42 });
${BAR}
btn('定位模拟模型', () => map.fitToLayer('cesium-model'));
btn('加载郑州真实 3D Tiles', () => {
  const h = map.add3dTiles('/local-3dtiles/tileset.json', { id: 'cesium-zhengzhou', name: '郑州真实 3D Tiles', autoFit: true });
  info.textContent = '郑州真实 3D Tiles 加载中：' + h.id;
});
btn('定位 WKT 快视图', () => map.flyTo([116.414, 39.908], { height: 1800, pitch: -45 }));
btn('地形夸张 ×3', () => { map.terrainExaggeration(3); info.textContent = '地形夸张系数 3'; });
btn('I3S / Terrain 接入', () => { info.textContent = 'map.addI3s(url) / map.addTerrain(url) 已就绪'; log('I3S / Terrain URL 示例：map.addI3s("https://.../SceneServer") / map.addTerrain("https://.../tiles")'); });
btn('查看原生对象', () => log({ viewer: Boolean(map.viewer), cesium: Boolean(map.cesium), layers: map.getAllLayers().map((l) => l.id) }));
info.textContent = '模拟 3D Tiles 与斜四边形 WKT 快视图已加载';
console.log('Cesium 三维图层就绪');`),

  // ---------- 地图编排（对应 OL composition） ----------
  C('cesium-compare', 'cesium-composition', '影像卷帘 / 闪烁对比',
    'Cesium 原生 splitPosition 影像卷帘（可拖轴）与 blinkCompare 闪烁对比，明确说明仅影像层参与。',
    ['卷帘', '闪烁对比', 'splitPosition'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
});
setPage(page);
const map = page.map;
map.addLayer({ id: 'cmp-a', name: '模拟影像 A', type: 'xyz', url: '/mock-ogc/tiles/{z}/{x}/{y}.png' });
map.addLayer({ id: 'cmp-b', name: '模拟影像 B', type: 'xyz', url: '/mock-ogc/ogc/tiles/{z}/{x}/{y}.png' });
${BAR}
btn('开启影像卷帘', () => {
  const sw = map.swipeCompare('cmp-a', 'cmp-b', { position: 50, labelA: '影像 A', labelB: '影像 B' });
  sw.on('change', (p) => { info.textContent = '卷帘位置 ' + p.position.toFixed(0) + '%'; });
  info.textContent = '拖动蓝色分割线；仅影像层参与分屏';
});
btn('停止卷帘', () => { map.stopSwipe(); info.textContent = '已恢复原图层状态'; });
btn('闪烁对比', () => { map.blinkCompare('cmp-a', 'cmp-b', 900); info.textContent = '每 900ms 交替显示影像 A / B'; });
btn('停止闪烁', () => { map.stopBlink(); info.textContent = '闪烁对比已停止'; });
console.log('卷帘与闪烁对比就绪');`,
    'Cesium 卷帘基于 scene.splitPosition，仅对影像层生效；3D Tiles 与 Entity 不参与左右分屏。'),

  C('cesium-layout', 'cesium-composition', '多窗格联动 / 差异高亮 / 画中画 / 放大镜 / 鹰眼',
    '与 OL 对应的编排能力：多 Viewer 分屏同步、几何差异高亮、画中画、放大镜与全局鹰眼。',
    ['多窗格', '差异高亮', '画中画', '鹰眼'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
});
setPage(page);
const map = page.map;
const polyA = { type: 'Polygon', coordinates: [[[116.38, 39.90], [116.41, 39.90], [116.41, 39.93], [116.38, 39.93], [116.38, 39.90]]] };
const polyB = { type: 'Polygon', coordinates: [[[116.395, 39.91], [116.425, 39.91], [116.425, 39.94], [116.395, 39.94], [116.395, 39.91]]] };
${BAR}
let panes, inset, mag, overview;
btn('创建两窗格联动', () => {
  panes = map.multiPaneLayout({ panes: [{ id: 'p1' }, { id: 'p2' }], sync: true });
  info.textContent = '已创建 ' + panes.panes.length + ' 个联动窗格';
});
btn('差异高亮', () => {
  const h = map.differenceHighlight(polyA, polyB, { style: { type: 'fill', fillColor: 'rgba(239,68,68,0.55)', fillOutlineColor: '#ef4444' } });
  info.textContent = '差异要素数：' + h.result.features.length;
});
btn('画中画', () => { inset = map.insetMap([116.36, 39.88, 116.44, 39.95], { title: '全城总览' }); info.textContent = '画中画已创建，随主图联动'; });
btn('放大镜', () => { mag = map.magnifier(116.397, 39.908, 2); info.textContent = '放大镜已创建，跟随鼠标'; });
btn('鹰眼', () => { overview = map.overviewMap(); info.textContent = overview ? '鹰眼已创建，蓝框表示当前视野' : '鹰眼未启用'; });
btn('清理编排图层', () => { panes?.remove(); inset?.remove(); mag?.remove(); info.textContent = '已清理编排辅助视图'; });
console.log('编排能力就绪（注意浏览器 WebGL 上下文数量限制）');`,
    '每个辅助视图使用独立 Cesium Viewer，受浏览器 WebGL 上下文上限约束，不宜一次性创建过多。'),

  // ---------- 时序 · 视图 · 导出（对应 OL time-view） ----------
  C('cesium-timeline', 'cesium-time-view', '时间轴 / 图层时间绑定 / 视口大数据时间轴',
    '简易时间轴与 viewer.clock 同步，图层按时间字段累积显隐；视口时间轴按相机范围检索 10 万条模拟数据。',
    ['createTimeline', 'setLayerTimeBinding', 'createViewportTimeline'],
`const { createCesiumMapPage, createViewportTimeline: createCesiumTimeline } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
});
setPage(page);
const map = page.map;
${MOCK_VIEWPORT_BODY}
${BAR}
const t0 = Date.now();
map.addGeoJSON({ type: 'FeatureCollection', features: [0, 1, 2, 3, 4].map((i) => ({
  type: 'Feature', id: 't' + i, properties: { name: '时相 ' + i, time: t0 + i * 1000 },
  geometry: { type: 'Point', coordinates: [116.37 + i * 0.012, 39.90 + (i % 2) * 0.01] },
})) }, { id: 'cesium-time-points', name: '时序点集' });
map.setLayerTimeBinding('cesium-time-points', { timeField: 'time', mode: 'accumulate', frameDuration: 1000 });
const tl = map.createTimeline({ frames: [0, 1, 2, 3, 4].map((i) => ({ time: t0 + i * 1000 })) });
btn('播放 / 暂停时间轴', () => { tl.playing ? tl.pause() : tl.play(); info.textContent = tl.playing ? '时间轴播放中' : '时间轴已暂停'; });
let vTimeline = null;
btn('视口大数据时间轴', () => {
  if (vTimeline) vTimeline.destroy();
  vTimeline = map.createViewportTimeline({
    provider: createMockViewportProvider(100000),
    maxNodes: 1500,
    playback: { enabled: true, intervalMs: 260 },
    onSelect: (e) => { info.textContent = '选中 ' + new Date(e.time).toISOString().slice(0, 10) + ' · ' + e.bucket.count + ' 条'; },
  });
  info.textContent = '视口时间轴已加载，仅检索当前相机范围数据';
});
btn('销毁视口时间轴', () => { vTimeline?.destroy(); vTimeline = null; info.textContent = '已销毁'; });
console.log('时间轴绑定与视口时间轴就绪');`,
    '视口时间轴与 OL 共用同一核心组件，按 Cesium 相机视锥与地表交区域检索数据。'),

  C('cesium-trajectory', 'cesium-time-view', '轨迹回放 / 移动要素 / 沿线动画',
    '时间轴插值移动 Entity、轨迹回放与相机沿路径漫游，全部由内置时间戳点集驱动。',
    ['轨迹回放', '移动要素', 'animateAlong'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.39, 39.91], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
});
setPage(page);
const map = page.map;
const t0 = Date.now();
const track = [
  { time: t0, lngLat: [116.36, 39.89], name: '起点' },
  { time: t0 + 3000, lngLat: [116.385, 39.905], name: '中点 A' },
  { time: t0 + 6000, lngLat: [116.41, 39.915], name: '中点 B' },
  { time: t0 + 9000, lngLat: [116.44, 39.93], name: '终点' },
];
map.addGeoJSON({ type: 'FeatureCollection', features: track.map((p) => ({ type: 'Feature', properties: { name: p.name }, geometry: { type: 'Point', coordinates: p.lngLat } })) }, { id: 'cesium-track-pts', name: '轨迹节点' });
const moving = map.addMovingFeature(track, { autoPlay: false, onTick: (pos) => { info.textContent = '移动要素：' + pos.map((n) => n.toFixed(4)).join(', '); } });
${BAR}
btn('播放 / 暂停移动要素', () => {
  if (moving.timeline.getCurrentTime() >= t0 + 9000) moving.timeline.seek(t0);
  moving.timeline.playing ? moving.timeline.pause() : moving.timeline.play();
});
btn('轨迹回放', () => {
  const replay = map.addTrajectoryPlayback(track, { autoPlay: false });
  replay.timeline.play();
  info.textContent = '轨迹回放已启动';
});
btn('相机沿线漫游', () => { map.animateAlong('LINESTRING(116.36 39.89, 116.385 39.905, 116.41 39.915, 116.44 39.93)', { duration: 5000, height: 3000 }); info.textContent = '相机沿轨迹漫游 5 秒'; });
console.log('轨迹与移动要素就绪');`),

  C('cesium-view-export', 'cesium-time-view', '定位 / 视图历史 / 锁定 / 高 DPI 导出 / 状态序列化',
    '定位样式、视图回退与锁定、高分辨率 PNG、逐帧导出、序列化恢复、PDF 与 WKT/KML/GeoJSON 导出。',
    ['视图历史', '高 DPI 导出', '逐帧导出', 'serializeState', 'PDF'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'locate', 'fullscreen'] },
});
setPage(page);
const map = page.map;
map.addGeoJSON({
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { name: '示例面', fill: '#f59e0b', 'fill-opacity': 0.9, stroke: '#fff' },
      geometry: { type: 'Polygon', coordinates: [[[116.388, 39.900], [116.406, 39.900], [116.406, 39.916], [116.388, 39.916], [116.388, 39.900]]] } },
    { type: 'Feature', properties: { name: '导出示例点', color: '#38bdf8', pointSize: 14 },
      geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
  ],
}, { id: 'cesium-export-data', name: '导出示例', autoFit: false });
const history = map.viewHistory();
let snapshot = null;
let locked = false;
${BAR}
const out = document.createElement('div');
out.style.cssText = 'background:#0f172add;color:#fff;font-size:11px;padding:6px;max-height:210px;overflow:auto;width:132px;';
const linkFor = (blob, name, text) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.textContent = text;
  a.style.cssText = 'display:block;color:#7dd3fc;margin:3px 0;';
  return a;
};
btn('显示定位点', () => { map.setLocateStyle({ color: '#ef4444', pulse: true }); map.showLocation(116.397, 39.908, { zoom: 13 }); info.textContent = '定位点已显示'; });
btn('视图回退', () => { if (history.canBack()) { history.back(); info.textContent = '已回退视图'; } else info.textContent = '暂无历史'; });
btn('锁定 / 解锁视图', () => {
  locked = !locked;
  if (locked) map.lockView();
  else map.unlockView();
  info.textContent = locked ? '视图已锁定（拖动与缩放失效）' : '视图已解锁（可自由拖动与缩放）';
});
btn('快照 → 半透明', () => {
  snapshot = map.serializeState();
  map.setLayerOpacity('cesium-export-data', 0.15);
  info.textContent = '已保存快照，示例图层变为半透明';
  out.textContent = '快照：中心 ' + snapshot.center.map((n) => n.toFixed(4)).join(', ') + ' · 图层 ' + snapshot.layers.length + ' 个 · ' + JSON.stringify(snapshot).length + ' 字节';
});
btn('恢复快照', () => {
  if (!snapshot) { info.textContent = '请先点击「快照 → 半透明」'; return; }
  map.restoreState(snapshot);
  info.textContent = '状态已恢复，示例图层恢复不透明';
});
btn('逐帧导出 3 帧', async () => {
  out.textContent = '正在逐帧导出…';
  const frames = await map.exportTimelineFrames({ count: 3 });
  out.innerHTML = '';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;';
  frames.forEach((blob, i) => {
    const box = document.createElement('div');
    const img = document.createElement('img');
    img.src = URL.createObjectURL(blob);
    img.style.cssText = 'width:56px;height:38px;object-fit:cover;border:1px solid #38bdf8;display:block;';
    box.appendChild(img);
    box.appendChild(linkFor(blob, 'cesium-frame-' + (i + 1) + '.png', '帧 ' + (i + 1) + ' · ' + Math.round(blob.size / 1024) + 'KB'));
    row.appendChild(box);
  });
  out.appendChild(row);
  info.textContent = '已生成 ' + frames.length + ' 帧，可点缩略图下方链接下载';
});
btn('高 DPI 导出 1x / 2x', async () => {
  out.innerHTML = '正在生成高分辨率图…';
  const readSize = (blob) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth + '×' + img.naturalHeight);
    img.src = URL.createObjectURL(blob);
  });
  const normal = await map.exportImage({ format: 'image/png', autoDownload: false });
  const hidpi = await map.exportImage({ format: 'image/png', scale: 2, autoDownload: false });
  const nSize = await readSize(normal);
  const hSize = await readSize(hidpi);
  out.innerHTML = '';
  out.appendChild(linkFor(normal, 'cesium-map-1x.png', '默认 ' + nSize + ' · ' + (normal.size / 1024).toFixed(1) + ' KB'));
  out.appendChild(linkFor(hidpi, 'cesium-map-2x.png', '高 DPI 2x ' + hSize + ' · ' + (hidpi.size / 1024).toFixed(1) + ' KB'));
  info.textContent = '2x 出图 ' + hSize + '，导出后 resolutionScale 已恢复为 ' + map.viewer.resolutionScale;
});
btn('导出 PDF', async () => {
  out.innerHTML = '';
  const blob = await map.exportPdf({ autoDownload: false, title: 'WebGIS SDK Cesium' });
  out.appendChild(linkFor(blob, 'cesium-map.pdf', 'PDF 已生成（' + (blob.size / 1024).toFixed(1) + ' KB），点击下载'));
  info.textContent = 'PDF 已就绪，见左侧下载链接';
});
btn('导出 KML / WKT', () => {
  const kml = String(map.toKml('cesium-export-data'));
  const wkt = String(map.toWkt('cesium-export-data'));
  out.innerHTML = '';
  out.appendChild(linkFor(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' }), 'cesium-export.kml', 'KML ' + kml.length + ' 字符，点击下载'));
  out.appendChild(linkFor(new Blob([wkt], { type: 'text/plain' }), 'cesium-export.wkt', 'WKT ' + wkt.length + ' 字符，点击下载'));
  info.textContent = 'KML / WKT 已生成';
});
bar.appendChild(out);
console.log('视图与导出能力就绪');`),

  // ---------- OGC 与公开服务（对应 OL services） ----------
  C('cesium-service-ogc', 'cesium-services', 'WMTS Capabilities / WFS-T / TMS / WCS / WPS / CSW / 批量服务',
    '基于本地模拟 OGC 端点完整跑通 Cesium 侧服务能力，含 WMTS 解析、事务、元数据与批量加载。',
    ['WMTS Capabilities', 'WFS-T', 'CSW / WPS', 'addServiceBatch'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
  panels: { layers: { position: 'right', opened: true } },
});
setPage(page);
const map = page.map;
${BAR}
btn('WMTS Capabilities', async () => {
  const cap = await map.getWmtsCapabilities('/mock-ogc/wmts');
  const h = await map.addWmtsFromCapabilities('/mock-ogc/wmts', 'mock:base', { id: 'cesium-wmts' });
  info.textContent = 'WMTS 图层 ' + cap.layers.length + ' 个，已加载 ' + h.id;
});
btn('TMS / WCS / OGC API Maps', () => {
  map.addTms('/mock-ogc/tiles/{z}/{-y}/{x}.png', { id: 'cesium-tms' });
  map.addOgcApiMaps('/mock-ogc/ogc/maps', { id: 'cesium-ogc-maps' });
  info.textContent = 'TMS 与 OGC API Maps 已加载';
});
btn('CSW 元数据查询', async () => {
  const r = await map.addCsw('/mock-ogc/csw', { q: '北京' });
  info.textContent = 'CSW 命中 ' + r.total + ' 条：' + r.records.map((x) => x.title).join(' / ');
});
btn('WPS 执行', () => {
  const h = map.addWps('/mock-ogc/wps', 'buffer');
  log('WPS 结果', h.status());
  info.textContent = 'WPS 状态：' + h.status();
});
btn('批量服务加载', async () => {
  const r = await map.addServiceBatch([
    { id: 'batch-tilejson', label: 'TileJSON', method: 'addTileJson', args: ['/mock-ogc/tilejson.json'] },
    { id: 'batch-ogc', label: 'OGC API Features', method: 'addOgcApiFeatures', args: ['/mock-ogc/ogc', 'places'] },
  ]);
  info.textContent = '批量服务：成功 ' + r.succeeded.length + ' / 失败 ' + r.failed.length;
});
console.log('Cesium 本地模拟 OGC 服务就绪');`),

  C('cesium-service-public', 'cesium-services', '公开 WFS 真实数据 / TileJSON / OGC API Features',
    '天地图公开 WFS（无需 key）与本地模拟 TileJSON / OGC API / 影像卷帘，与 OL 服务实测一一对应。',
    ['公开 WFS', 'TileJSON', 'OGC API Features'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 10 },
  panels: { layers: { position: 'right', opened: true } },
});
setPage(page);
const map = page.map;
const WFS_URL = 'https://gisserver.tianditu.gov.cn/TDTService/wfs';
function solo(id) {
  for (const l of map.getAllLayers()) {
    if (l.id !== 'offline-grid' && l.id !== id) map.setLayerVisible(l.id, false);
  }
}
${BAR}
btn('加载省界 BOUA', async () => {
  try {
    solo('cesium-boua');
    await map.addWfs(WFS_URL, 'TDTService:BOUA', {
      id: 'cesium-boua', name: '天地图公开 · 行政区划 BOUA',
      version: '2.0.0', count: 10, bbox: '73,18,135,54,EPSG:4326',
      style: { color: '#14b8a6', opacity: 0.5, width: 2 },
    });
    info.textContent = 'BOUA 已加载并定位';
  } catch (e) { info.textContent = '外部 WFS 不可用：' + String(e).slice(0, 80); }
});
btn('加载公路 LRDL', async () => {
  try {
    solo('cesium-lrdl');
    await map.addWfs(WFS_URL, 'TDTService:LRDL', {
      id: 'cesium-lrdl', name: '天地图公开 · 公路 LRDL',
      version: '2.0.0', count: 50, bbox: '116.2,39.7,116.6,40.0,EPSG:4326',
      style: { color: '#ef4444', opacity: 0.9, width: 2.5 },
    });
    info.textContent = 'LRDL 已加载并定位';
  } catch (e) { info.textContent = '外部 WFS 不可用：' + String(e).slice(0, 80); }
});
btn('TileJSON', () => {
  solo('cesium-tilejson');
  map.addTileJson('/mock-ogc/tilejson.json', { id: 'cesium-tilejson', name: 'TileJSON 模拟栅格' });
  info.textContent = 'TileJSON 已加载';
});
btn('OGC API Features', async () => {
  solo('cesium-ogc-feat');
  await map.addOgcApiFeatures('/mock-ogc/ogc', 'places', { id: 'cesium-ogc-feat', name: 'OGC API Features 示例点' });
  info.textContent = 'OGC API Features 已加载并定位';
});
console.log('公开服务与模拟服务示例就绪');`,
    '天地图公开 WFS 无需 key；若网络受限可改用下方本地模拟服务按钮验证。'),

  C('cesium-service-wms', 'cesium-services', 'WMS 公开服务加载',
    '通过 addWms(url, params, opts) 加载 Esri 公开 WMS 1.1.1 GetMap，大写 WMS 参数原样透传，图层面板可切换显隐。',
    ['WMS', 'GetMap', '公开服务'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [100, 30], zoom: 2 },
  panels: { layers: { position: 'right', opened: true } },
});
setPage(page);
const map = page.map;
const WMS = 'https://sampleserver6.arcgisonline.com/arcgis/services/SampleWorldCities/MapServer/WMSServer';
function solo(id) {
  for (const l of map.getAllLayers()) if (l.id !== 'offline-grid' && l.id !== id) map.setLayerVisible(l.id, false);
}
${BAR}
btn('WMS · 全球城市 (Cities)', () => {
  solo('cesium-wms-cities');
  map.addWms(WMS, { LAYERS: '2', FORMAT: 'image/png', TRANSPARENT: true }, {
    id: 'cesium-wms-cities', name: 'ArcGIS WMS · World Cities',
  });
  map.flyTo([100, 30], { height: 22000000, pitch: -90 });
  info.textContent = 'WMS GetMap 已加载（SampleWorldCities / Cities）';
});
btn('WMS · 全球与洲界 (World/Continent)', () => {
  solo('cesium-wms-world');
  map.addWms(WMS, { LAYERS: '0,1', FORMAT: 'image/png', TRANSPARENT: true }, {
    id: 'cesium-wms-world', name: 'ArcGIS WMS · World / Continent',
  });
  map.flyTo([100, 30], { height: 22000000, pitch: -90 });
  info.textContent = 'WMS 多图层已加载（LAYERS=0,1）';
});
console.log('Cesium WMS 示例就绪');`,
    '公开 WMS 无需 key；受网络环境影响时可在控制台查看 GetMap 请求状态。'),

  C('cesium-service-xyz', 'cesium-services', 'XYZ 瓦片服务加载',
    '通过 addXyz(url, opts) 加载公开 XYZ 瓦片服务，支持 {z}/{x}/{y} 与 ArcGIS {z}/{y}/{x} 编号模板。',
    ['XYZ', '底图', '公开服务'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
  panels: { layers: { position: 'right', opened: true } },
});
setPage(page);
const map = page.map;
function solo(id) {
  for (const l of map.getAllLayers()) if (l.id !== 'offline-grid' && l.id !== id) map.setLayerVisible(l.id, false);
}
${BAR}
btn('XYZ · Esri World Street Map', () => {
  solo('cesium-xyz-street');
  map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
    id: 'cesium-xyz-street', name: 'Esri World Street Map (XYZ)',
  });
  map.flyTo([116.397, 39.908], { height: 18000, pitch: -90 });
  info.textContent = 'XYZ 街道底图已加载（Esri World Street Map）';
});
btn('XYZ · ArcGIS World Imagery', () => {
  solo('cesium-xyz-imagery');
  map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    id: 'cesium-xyz-imagery', name: 'ArcGIS World Imagery (XYZ)',
  });
  map.flyTo([116.397, 39.908], { height: 18000, pitch: -90 });
  info.textContent = 'XYZ 影像底图已加载（{z}/{y}/{x} 编号）';
});
btn('XYZ · OSM HOT', () => {
  solo('cesium-xyz-hot');
  map.addXyz('https://a.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
    id: 'cesium-xyz-hot', name: 'OSM Humanitarian (XYZ)',
  });
  map.flyTo([116.397, 39.908], { height: 18000, pitch: -90 });
  info.textContent = 'XYZ 人道主义底图已加载（OSM HOT）';
});
console.log('Cesium XYZ 示例就绪');`,
    '公开 XYZ 无需 key；三个按钮间单选显隐，避免多底图叠加。'),

  C('cesium-service-mvt', 'cesium-services', 'MVT 矢量瓦片、PMTiles 与要素拾取',
    '通过 PBF 解码 + MapLibre Style Canvas 栅格化加载 MVT 与 PMTiles；支持要素像素拾取、featureclick 与单要素独立样式高亮。',
    ['MVT', 'MapLibre Style', 'PMTiles', '要素拾取'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [100, 30], zoom: 2 },
  panels: { layers: { position: 'right', opened: true } },
});
setPage(page);
const map = page.map;
const STYLE = 'https://demotiles.maplibre.org/style.json';
const TILES = 'https://demotiles.maplibre.org/tiles/{z}/{x}/{y}.pbf';
function solo(id) {
  for (const l of map.getAllLayers()) if (l.id !== 'offline-grid' && l.id !== id) map.setLayerVisible(l.id, false);
}
${BAR}
btn('MapLibre demotiles (MVT)', async () => {
  try {
    solo('cesium-mvt');
    await map.addMvt(TILES, STYLE, { id: 'cesium-mvt', name: 'MapLibre demotiles (MVT)' });
    map.flyTo([100, 30], { height: 22000000, pitch: -90 });
    info.textContent = 'MapLibre MVT 已加载（国界 / 经纬线 / 标注）';
  } catch (e) { info.textContent = 'MVT 加载失败：' + String(e).slice(0, 90); }
});
btn('仅渲染国界线', async () => {
  try {
    solo('cesium-mvt-line');
    await map.addMvt(TILES, STYLE, {
      id: 'cesium-mvt-line', name: '仅国界与海岸线',
      layers: ['coastline', 'countries-boundary'],
    });
    map.flyTo([100, 30], { height: 22000000, pitch: -90 });
    info.textContent = '仅渲染 coastline 与 countries-boundary 两个图层';
  } catch (e) { info.textContent = 'MVT 加载失败：' + String(e).slice(0, 90); }
});
btn('默认配色（无 Style）', async () => {
  try {
    solo('cesium-mvt-default');
    await map.addMvt(TILES, null, { id: 'cesium-mvt-default', name: 'MVT 默认蓝橙配色' });
    map.flyTo([100, 30], { height: 22000000, pitch: -90 });
    info.textContent = '使用内置默认样式渲染 MVT 面 / 线 / 点';
  } catch (e) { info.textContent = 'MVT 加载失败：' + String(e).slice(0, 90); }
});
btn('PMTiles 矢量归档', async () => {
  try {
    solo('cesium-pmtiles');
    await map.addPmtiles('/mock-ogc/sample.pmtiles', { id: 'cesium-pmtiles', name: '本地 PMTiles (MVT)' });
    map.flyTo([116.4, 39.4], { height: 6000000, pitch: -90 });
    info.textContent = 'PMTiles Range 解包 + MVT 栅格化完成（矩形面 / 折线 / 点）';
  } catch (e) { info.textContent = 'PMTiles 加载失败：' + String(e).slice(0, 90); }
});
const PM_STYLE = {
  version: 8,
  sources: { archive: { type: 'vector', url: '/mock-ogc/sample.pmtiles' } },
  layers: [
    { id: 'demo-area', type: 'fill', source: 'archive', 'source-layer': 'demo',
      paint: { 'fill-color': '#22c55e', 'fill-opacity': 0.5 } },
    { id: 'demo-border', type: 'line', source: 'archive', 'source-layer': 'demo',
      paint: { 'line-color': '#7c3aed', 'line-width': 4 } },
    { id: 'demo-point', type: 'circle', source: 'archive', 'source-layer': 'demo',
      paint: { 'circle-color': '#f97316', 'circle-radius': 9, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } },
    { id: 'demo-label', type: 'symbol', source: 'archive', 'source-layer': 'demo',
      layout: { 'text-field': '{name}', 'text-size': 15 },
      paint: { 'text-color': '#0f172a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 } },
  ],
};
btn('PMTiles + Style (addMvt)', async () => {
  try {
    solo('cesium-pmtiles-style');
    await map.addMvt('/mock-ogc/sample.pmtiles', PM_STYLE, {
      id: 'cesium-pmtiles-style', name: 'PMTiles + MapLibre Style',
    });
    map.flyTo([116.4, 39.4], { height: 6000000, pitch: -90 });
    info.textContent = 'addMvt 直连 PMTiles 归档 + MapLibre Style 栅格化完成';
  } catch (e) { info.textContent = 'PMTiles Style 加载失败：' + String(e).slice(0, 90); }
});
const HIGHLIGHT_STYLE = { color: '#ef4444', fill: '#f97316', fillOpacity: 0.5, width: 5 };
map.on('featureclick', async (e) => {
  if (!e.featureId) return;
  log('MVT featureclick', e);
  const ok = await map.setMvtFeatureStyle(String(e.layerId), String(e.featureId), HIGHLIGHT_STYLE);
  info.textContent = '点击拾取 ' + e.featureId + ' · 高亮 ' + (ok ? '成功' : '失败');
});
btn('拾取要素并高亮', async () => {
  const canvas = document.querySelector('#map-root canvas');
  const cx = canvas.clientWidth / 2, cy = canvas.clientHeight / 2;
  // 线 / 小面要素不一定压在画布正中心，先密扫中心再按距中心由近到远扩展
  const offsets = [];
  const seen = new Set();
  for (const step of [40, 80]) {
    const range = step === 40 ? 40 : 160;
    for (let dy = -range; dy <= range; dy += step) {
      for (let dx = -range; dx <= range; dx += step) {
        const key = dx + ',' + dy;
        if (seen.has(key)) continue;
        seen.add(key);
        offsets.push([dx, dy]);
      }
    }
  }
  offsets.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
  let found = null;
  for (const [dx, dy] of offsets) {
    found = await map.pickMvtFeatureAt([cx + dx, cy + dy], { pixelTolerance: 8 });
    if (found) break;
  }
  if (!found) { info.textContent = '未拾取到 MVT 要素，请先加载 MVT / PMTiles 图层'; return; }
  const ok = await map.setMvtFeatureStyle(String(found.layerId), String(found.feature.id), HIGHLIGHT_STYLE);
  info.textContent = '拾取要素 ' + found.feature.id + ' · 高亮 ' + (ok ? '成功' : '失败');
  log('MVT 拾取', { id: found.feature.id, layerId: found.layerId, properties: found.feature.properties, geometryType: found.geometryType });
});
btn('清除要素高亮', () => {
  map.clearMvtFeatureStyle();
  info.textContent = '已清除 MVT 单要素独立样式';
});
console.log('MVT / PMTiles 示例就绪');`,
    'MVT 采用 Canvas 栅格化输出，支持 Mapbox/MapLibre 表达式与旧式 stops；picking canvas 支持像素拾取与单要素独立样式，不做 3D 拉伸。'),

  // ---------- 纹理与动效（对应 OL effects） ----------
  C('cesium-effects-anim', 'cesium-effects', '流动线 / 脉冲 / 飞线 / 雷达 / 水波',
    '与 OL 同名的五种基础动效在三维场景中一一对应，支持统一暂停 / 恢复。',
    ['流动线', '脉冲点', '飞线', '雷达', '水波'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
});
setPage(page);
const map = page.map;
const line = 'LINESTRING(116.35 39.90, 116.39 39.91, 116.44 39.90)';
const builders = {
  flow: () => map.addFlowLine(line, { color: '#38bdf8', speed: 120 }),
  pulse: () => map.addPulsePoint(116.397, 39.908, { color: '#ef4444' }),
  fly: () => map.addFlyLine([116.34, 39.86], [116.45, 39.94], { arcHeight: 900, color: '#f97316' }),
  radar: () => map.addRadarScan(116.39, 39.90, { radius: 1500, color: '#22c55e' }),
  wave: () => map.addWaterWave('POLYGON((116.36 39.88,116.40 39.88,116.40 39.91,116.36 39.91,116.36 39.88))'),
};
const labels = { flow: '流动线', pulse: '脉冲点', fly: '飞线', radar: '雷达扫描', wave: '水波纹' };
let handles = Object.fromEntries(Object.entries(builders).map(([k, fn]) => [k, fn()]));
${BAR}
let paused = false;
btn('暂停 / 恢复全部动效', () => {
  paused = !paused;
  for (const h of Object.values(handles)) h && (paused ? h.pause() : h.resume());
  info.textContent = paused ? '动效已暂停（相位冻结，恢复后继续）' : '动效已恢复';
});
btn('停止全部动效', () => {
  for (const h of Object.values(handles)) h?.stop();
  handles = Object.fromEntries(Object.keys(builders).map((k) => [k, null]));
  paused = false;
  info.textContent = '动效已移除，点「重建全部动效」恢复';
});
btn('重建全部动效', () => {
  for (const h of Object.values(handles)) h?.stop();
  handles = Object.fromEntries(Object.entries(builders).map(([k, fn]) => [k, fn()]));
  paused = false;
  info.textContent = '五种动效已重新创建并播放';
});
for (const [key, label] of Object.entries(labels)) {
  btn(label + '：移除 / 恢复', () => {
    if (handles[key]) { handles[key].stop(); handles[key] = null; info.textContent = label + '已移除'; }
    else { handles[key] = builders[key](); info.textContent = label + '已恢复'; }
  });
}
console.log('五种基础动效已启动');`),

  // ---------- 交互与三维扩展（对应 OL extensions） ----------
  C('cesium-interaction', 'cesium-extensions', '悬停提示 / 右键菜单 / 绘制 / 编辑吸附 / 量测',
    '悬停提示、右键菜单、交互绘制、顶点编辑与吸附、空间量测，以及仍不支持项说明。',
    ['悬停', '右键菜单', '绘制', '编辑吸附', '量测'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'draw', 'measure-distance', 'measure-area', 'measure-angle', 'fullscreen'] },
});
setPage(page);
const map = page.map;
${BAR}
map.addGeoJSON({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '悬停示例点', pop: 88 }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
  { type: 'Feature', properties: { name: '示例建筑', height: 80 }, geometry: { type: 'Polygon', coordinates: [[[116.402, 39.912], [116.408, 39.912], [116.408, 39.916], [116.402, 39.916], [116.402, 39.912]]] } },
  { type: 'Feature', id: 'edit-poly', properties: { name: '可编辑多边形' }, geometry: { type: 'Polygon', coordinates: [[[116.386, 39.900], [116.394, 39.900], [116.394, 39.906], [116.386, 39.906], [116.386, 39.900]]] } },
] }, { id: 'cesium-hover', name: '交互要素' });
map.hoverTooltip({ field: 'name' });
map.addContextMenu([
  { label: '复制经纬度', onClick: ({ lngLat }) => { info.textContent = '经纬度：' + lngLat.map((n) => n.toFixed(5)).join(', '); } },
  { label: '飞到这里', onClick: ({ lngLat }) => map.flyTo(lngLat, { height: 8000 }) },
]);
let drawHandle = null;
btn('开始绘制', () => {
  drawHandle?.destroy();
  drawHandle = map.draw({ type: 'polygon', onDrawEnd: (g) => { info.textContent = '绘制完成：' + g.geometry.type; log('绘制几何', g); } });
  info.textContent = '在地球上依次点击顶点，双击结束并继续绘制';
});
btn('清空绘制', () => { drawHandle?.clear(); info.textContent = '已清空绘制结果'; });
btn('量测距离', () => { drawHandle?.destroy(); map.measureDistance(); info.textContent = '依次点击两点，双击结束'; });
btn('量测面积', () => { drawHandle?.destroy(); map.measureArea(); info.textContent = '依次点击顶点，双击结束测面'; });
btn('量测方位角', () => { drawHandle?.destroy(); map.measureAngle(); info.textContent = '依次点击起点与终点，自动显示方位角与距离'; });
btn('清除量测', () => { map.clearMeasurements(); info.textContent = '已清除全部量测结果'; });
let editHandle = null;
btn('编辑要素 + 吸附', () => {
  editHandle?.destroy();
  const snap = map.snapToFeature({ pixelTolerance: 12, type: 'vertex,edge', layerIds: ['cesium-hover'] });
  editHandle = map.editFeature('edit-poly', {
    vertexRadius: 7,
    onGeometryChange: (g) => { info.textContent = '编辑中：' + g.type + '（吸附已启用）'; },
    onComplete: () => { snap.destroy(); info.textContent = '编辑已提交并写回原要素'; },
    onCancel: () => { snap.destroy(); info.textContent = '编辑已取消，几何还原'; },
  });
  window.__wgsSnap = snap;
  window.__wgsEdit = editHandle;
  window.__wgsVertexPixels = () => {
    const layer = map.getAllLayers().find((l) => l.id === 'cesium-hover');
    const e = layer.dataSource.entities.getById('edit-poly');
    const h = e.polygon.hierarchy.getValue(map.cesium.JulianDate.now());
    return h.positions.slice(0, 4).map((p) => {
      const w = map.cesium.SceneTransforms.worldToWindowCoordinates(map.viewer.scene, p);
      return [w.x, w.y];
    });
  };
  info.textContent = '拖动橙色顶点编辑，按住 Shift 拖动平移，双击顶点删除；松开前自动吸附到相邻要素';
});
btn('提交编辑', () => {
  if (!editHandle) { info.textContent = '请先点击「编辑要素 + 吸附」'; return; }
  const out = editHandle.commit();
  info.textContent = out ? '已提交：' + out.geometry.type + '（' + JSON.stringify(out.geometry.coordinates).length + ' 字符）' : '编辑会话已结束';
});
btn('取消编辑', () => { editHandle?.cancel(); info.textContent = '已取消编辑'; });
btn('能力边界', () => {
  for (const name of ['selectMode', 'layerBlend']) {
    try { map[name](); } catch (e) { log('不支持 ' + name + '：', e.message); }
  }
  info.textContent = '不支持项与原因已打印到运行日志';
});
console.log('Cesium 交互、编辑吸附与能力边界示例就绪');`,
    '顶点编辑支持顶点/边吸附、Shift 平移与双击删点；selectMode 与 mix-blend-mode 不支持的原因见 API 文档。'),

  // ---------- ECharts 三维联动（对应 OL echarts） ----------
  C('cesium-echarts-scatter', 'cesium-echarts', 'ECharts · 三维涟漪散点（清洁能源装机）',
    '经纬度由 Cesium 世界坐标实时投影到三维画布，ECharts effectScatter 随相机旋转、缩放、倾斜同步。',
    ['ECharts', 'effectScatter', '三维贴地'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [102.8, 29.0], zoom: 6.4 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'fullscreen'] },
  statusbar: { position: 'bottom-left', items: ['cursor-coord', 'zoom'] },
});
setPage(page);
const map = page.map;
map.flyTo([102.8, 29.0], { height: 1050000, pitch: -55 });
const echarts = await loadEcharts();
const SITES = [
  ['成都',104.0665,30.5723,860],['宜宾',104.6306,28.7519,690],['乐山',103.7658,29.5522,735],
  ['西昌',102.2581,27.8863,710],['康定',101.9637,30.0507,620],['攀枝花',101.7181,26.5823,580],
  ['绵阳',104.6793,31.4674,520],['马尔康',102.2244,31.9028,495],['广元',105.8434,32.4359,410],
  ['达州',107.4993,31.2095,365],['泸州',105.4392,28.8728,310],['南充',106.0826,30.8378,260],
];
const sum = SITES.reduce((s, c) => s + c[3], 0);
${BAR}
let color = '#facc15', shown = true, elevation = 0;
const makeOption = (c) => ({
  title: { text: '川西清洁能源装机 · ECharts 三维联动（演示数据）', left: 'center', top: 10,
    backgroundColor: 'rgba(15,23,42,0.82)', padding: [6, 12], borderRadius: 4,
    textStyle: { color: '#ffffff', fontSize: 13, fontWeight: 600 } },
  tooltip: { trigger: 'item', formatter: (p) => p.name + '<br/>装机：' + p.value[2] + ' 万千瓦' +
    '<br/>坐标：' + p.value[0].toFixed(3) + ', ' + p.value[1].toFixed(3) },
  series: [{
    type: 'effectScatter', coordinateSystem: 'wgsGeo',
    data: SITES.map(([name, lon, lat, value]) => ({ name, value: [lon, lat, value] })),
    symbolSize: (val) => Math.max(10, Math.min(46, (val[2] / sum) * 280)),
    showEffectOn: 'render', rippleEffect: { brushType: 'stroke', scale: 2.6 },
    itemStyle: { color: c, shadowBlur: 10, shadowColor: c },
    label: { show: true, formatter: '{b}', position: 'right', color: '#ffffff',
      fontSize: 12, fontWeight: 600, backgroundColor: 'rgba(15,23,42,0.86)',
      padding: [2, 5], borderRadius: 3 },
    zlevel: 2,
  }],
});
const chart = await map.addEchartsLayer(makeOption(color), {
  id: 'cesium-echarts-scatter', echarts, height: elevation, clampToGround: elevation === 0,
});
const renderInfo = () => {
  info.textContent = '涟漪散点 ' + SITES.length + ' 个站点 · ' + color + ' · ' +
    (elevation ? '抬升 ' + (elevation / 1000).toFixed(0) + ' km' : '贴地') + ' · ' + (shown ? '显示中' : '已隐藏');
};
btn('切换配色', () => {
  color = color === '#facc15' ? '#0ea5e9' : color === '#0ea5e9' ? '#f43f5e' : '#facc15';
  chart.setOption(makeOption(color)); renderInfo();
});
btn('贴地 / 抬升 50km', async () => {
  elevation = elevation ? 0 : 50000;
  map.removeEchartsLayer(chart.id);
  const next = await map.addEchartsLayer(makeOption(color), {
    id: 'cesium-echarts-scatter', echarts, height: elevation, clampToGround: elevation === 0,
  });
  shown = true; renderInfo(); return next;
});
btn('显隐图层', () => { shown = !shown; chart.setVisible(shown); renderInfo(); });
btn('斜俯视川西', () => map.flyTo([102.8, 29.0], { height: 850000, pitch: -55 }));
renderInfo();
console.log('Cesium + ECharts 坐标系：' + chart.coordinateSystem);`,
    '拖动或倾斜三维地球时，SDK 通过 SceneTransforms.worldToWindowCoordinates 将经纬度投影到画布像素，ECharts 自动重绘；可切换贴地与抬升高度。'),

  C('cesium-echarts-lines', 'cesium-echarts', 'ECharts · 三维绿电外送通道',
    'lines 动态箭头与枢纽涟漪叠加在三维地球上，相机移动时随屏幕投影实时跟随。',
    ['ECharts', 'lines', '三维联动'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [110, 29], zoom: 5 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'fullscreen'] },
  statusbar: { position: 'bottom-left', items: ['cursor-coord', 'zoom'] },
});
setPage(page);
const map = page.map;
map.flyTo([110, 29], { height: 4600000, pitch: -80 });
const echarts = await loadEcharts();
const HUBS = {
  成都:[104.0665,30.5723], 宜宾:[104.6306,28.7519], 西昌:[102.2581,27.8863],
  重庆:[106.5516,29.5630], 昆明:[102.8329,24.8801], 武汉:[114.3054,30.5928],
  杭州:[120.1551,30.2741], 上海:[121.4737,31.2304], 广州:[113.2644,23.1291],
};
const FLOWS = [
  ['power', '成都', '上海', 86], ['power', '宜宾', '广州', 74],
  ['power', '西昌', '武汉', 58], ['power', '成都', '杭州', 62],
  ['power', '宜宾', '重庆', 45], ['power', '西昌', '上海', 52],
  ['freight', '成都', '昆明', 95], ['freight', '重庆', '广州', 120],
  ['freight', '宜宾', '重庆', 68], ['freight', '西昌', '昆明', 54],
  ['freight', '成都', '武汉', 82],
];
${BAR}
let mode = 'power';
const makeOption = (kind) => {
  const rows = FLOWS.filter((f) => f[0] === kind);
  const lineColor = kind === 'power' ? '#38bdf8' : '#f59e0b';
  const arrowColor = kind === 'power' ? '#f43f5e' : '#22c55e';
  const ends = [...new Set(rows.map((r) => r[1]).concat(rows.map((r) => r[2])))];
  return {
    title: { text: kind === 'power' ? '西南绿电外送通道 · 三维 ECharts' : '西部陆海新通道货运 · 三维 ECharts',
      left: 'center', top: 10, backgroundColor: 'rgba(15,23,42,0.82)', padding: [6, 12], borderRadius: 4,
      textStyle: { color: '#ffffff', fontSize: 13, fontWeight: 600 } },
    tooltip: { trigger: 'item' },
    series: [
      { type: 'lines', coordinateSystem: 'wgsGeo',
        data: rows.map(([, a, b, v]) => ({ name: a + ' → ' + b, value: v, coords: [HUBS[a], HUBS[b]] })),
        lineStyle: { color: lineColor, width: 2, opacity: 0.75, curveness: 0.22 },
        effect: { show: true, period: 4.5, trailLength: 0.3, symbol: 'arrow', symbolSize: 9, color: arrowColor } },
      { type: 'effectScatter', coordinateSystem: 'wgsGeo',
        data: ends.map((n) => ({ name: n, value: [...HUBS[n], 1] })),
        symbolSize: 9, rippleEffect: { scale: 3 }, itemStyle: { color: arrowColor },
        label: { show: true, formatter: '{b}', position: 'right', color: '#ffffff',
          fontSize: 12, fontWeight: 600, backgroundColor: 'rgba(15,23,42,0.86)',
          padding: [2, 5], borderRadius: 3 } },
    ],
  };
};
const chart = await map.addEchartsLayer(makeOption(mode), { id: 'cesium-echarts-lines', echarts, clampToGround: false, height: 8000 });
const renderInfo = () => {
  info.textContent = (mode === 'power' ? '绿电外送' : '陆海货运') + '：' +
    FLOWS.filter((f) => f[0] === mode).length + ' 条流向线 · 抬升 8 km';
};
btn('切换绿电 / 货运', () => { mode = mode === 'power' ? 'freight' : 'power'; chart.setOption(makeOption(mode)); renderInfo(); });
btn('显隐图层', () => { chart.setVisible(chart.element.style.display === 'none'); });
btn('斜俯视西南→华东', () => map.flyTo([110, 29], { height: 4200000, pitch: -55 }));
renderInfo();
console.log('Cesium ECharts lines 已就绪');`,
    '流向线坐标先投影到屏幕再绘制 ECharts 动态箭头，三维相机旋转/缩放时保持与地球表面同步。'),

  C('cesium-echarts-custom', 'cesium-echarts', 'ECharts · 三维指标柱图叠加',
    'custom 系列按投影后的屏幕位置绘制柱形与高对比度标注，与 Cesium 相机联动；支持指标切换。',
    ['ECharts', 'custom', '三维柱图'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [102.8, 29.0], zoom: 6.4 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'fullscreen'] },
  statusbar: { position: 'bottom-left', items: ['cursor-coord', 'zoom'] },
});
setPage(page);
const map = page.map;
map.flyTo([102.8, 29.0], { height: 1050000, pitch: -55 });
const echarts = await loadEcharts();
const DATA = [
  ['成都',104.0665,30.5723,860,310],['广元',105.8434,32.4359,410,158],
  ['达州',107.4993,31.2095,365,142],['宜宾',104.6306,28.7519,690,268],
  ['乐山',103.7658,29.5522,735,292],['攀枝花',101.7181,26.5823,580,236],
  ['康定',101.9637,30.0507,620,248],['西昌',102.2581,27.8863,710,285],
  ['马尔康',102.2244,31.9028,495,190],
];
${BAR}
let field = 3, factor = 0.16;
const tag = (x, y, text, bold) => ({
  type: 'text',
  style: {
    x, y, text, textAlign: 'center', textVerticalAlign: 'middle',
    fill: '#ffffff', font: (bold ? 'bold ' : '') + '12px sans-serif',
    padding: [2, 6], backgroundColor: 'rgba(15, 23, 42, 0.9)', borderRadius: 3,
  },
});
const makeOption = () => ({
  title: { text: (field === 3 ? '清洁能源装机（万千瓦）' : '年发电量（亿千瓦时）') + ' · Cesium + ECharts',
    left: 'center', top: 10, backgroundColor: 'rgba(15,23,42,0.82)', padding: [6, 12], borderRadius: 4,
    textStyle: { color: '#ffffff', fontSize: 13, fontWeight: 600 } },
  tooltip: { trigger: 'item', formatter: (p) => p.name + '：' + p.value[2] + (field === 3 ? ' 万千瓦' : ' 亿千瓦时') },
  series: [{
    type: 'custom', coordinateSystem: 'wgsGeo',
    data: DATA.map(([name, lon, lat, cap, gen]) => ({ name, value: [lon, lat, field === 3 ? cap : gen] })),
    encode: { x: 0, y: 1 },
    renderItem: (params, api) => {
      const pt = api.coord([api.value(0), api.value(1)]);
      if (!pt || !isFinite(pt[0])) return;
      const h = Math.max(14, api.value(2) * factor);
      const w = 16;
      return { type: 'group', children: [
        { type: 'ellipse', shape: { cx: pt[0], cy: pt[1], rx: w * 0.9, ry: 5 },
          style: { fill: 'rgba(15, 23, 42, 0.28)' } },
        { type: 'rect', shape: { x: pt[0] - w / 2, y: pt[1] - h, width: w, height: h },
          style: { fill: api.visual('color'), opacity: 0.95, stroke: '#0f172a', lineWidth: 1,
            shadowBlur: 6, shadowColor: 'rgba(15,23,42,0.45)' } },
        tag(pt[0], pt[1] - h - 12, api.value(2), true),
        tag(pt[0], pt[1] + 15, DATA[params.dataIndex][0], false),
      ] };
    },
    itemStyle: { color: '#6366f1' },
    zlevel: 3,
  }],
});
const chart = await map.addEchartsLayer(makeOption(), { id: 'cesium-echarts-custom', echarts, clampToGround: true });
const renderInfo = () => { info.textContent = (field === 3 ? '装机' : '发电量') + ' · 柱高系数 ' + factor; };
btn('切换装机 / 发电量', () => { field = field === 3 ? 4 : 3; chart.setOption(makeOption()); renderInfo(); });
btn('柱高 ×1.6', () => { factor = factor === 0.16 ? 0.26 : 0.16; chart.setOption(makeOption()); renderInfo(); });
btn('显隐图层', () => { chart.setVisible(chart.element.style.display === 'none'); });
btn('斜俯视川西', () => map.flyTo([102.8, 29.0], { height: 850000, pitch: -55 }));
renderInfo();
console.log('Cesium ECharts custom 柱图已就绪');`,
    'custom 系列的 api.coord 直接调用 SDK 的经纬度投影器；旋转或倾斜视角时柱体随地面锚点同步移动。'),

  // ---------- Three.js / deck.gl 透明叠加、混合着色器与数据重投影 ----------
  C('cesium-overlay-three-deck', 'cesium-extensions', 'Three.js / deck.gl 透明叠加与相机同步',
    '按需加载 webgis-sdk/three：透明 WebGL 画布叠加在三维地球上，Three.js ENU 相机与 deck.gl MapView 随 Cesium 相机实时同步。',
    ['Three.js', 'deck.gl', '相机同步', '透明叠加'],
`const { createCesiumMapPage } = await loadCesium();
await loadThree();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
});
setPage(page);
const map = page.map;
${BAR}
await map.initThreeScene({ id: 'cesium-three', transparent: true, autoSync: true });
const origin = [116.397, 39.908, 0];
const box = await map.addThreePrimitive(origin, { id: 'cesium-three-box', shape: 'box', size: 260, color: '#38bdf8', opacity: 0.75 });
box.object.position.y = 320;
const sphere = await map.addThreePrimitive([116.401, 39.908, 0], { id: 'cesium-three-sphere', shape: 'sphere', size: 190, color: '#f97316', opacity: 0.85 });
sphere.object.position.y = 220;
await map.initDeckLayer({ id: 'cesium-deck', pointerEvents: 'none' });
await map.addScatterplotLayer([
  { position: [116.387, 39.902] }, { position: [116.410, 39.915] }, { position: [116.395, 39.922] },
], { id: 'cesium-deck-points', getColor: [34, 197, 94, 225], getSize: 260 });
await map.addArcLayer([
  { source: [116.387, 39.902], target: [116.410, 39.915] },
], { id: 'cesium-deck-arc', getColor: [250, 204, 21, 235], getTargetColor: [244, 63, 94, 235], getWidth: 5, getHeight: 0.25 });
let tilted = true;
const applyView = () => map.flyTo([116.397, 39.908], { height: tilted ? 4200 : 12000, pitch: tilted ? -55 : -90 });
applyView();
btn('斜俯视 / 垂直俯视', () => { tilted = !tilted; applyView(); info.textContent = tilted ? '斜俯视 -55°（检查透视同步）' : '垂直俯视 -90°'; });
btn('旋转航向 45°', () => { map.flyTo([116.397, 39.908], { height: 4200, pitch: -55, heading: 45 }); info.textContent = '航向 45°，Three / deck 同步旋转'; });
btn('显隐 Three.js', () => { box.setVisible(!box.object.visible); sphere.setVisible(!sphere.object.visible); info.textContent = 'Three.js 几何体已' + (box.object.visible ? '显示' : '隐藏'); });
info.textContent = 'Three.js 蓝色方体 / 橙色球体 + deck.gl 绿色散点 / 弧线已叠加';
console.log('Cesium Three.js / deck.gl 透明叠加已就绪');`,
    '拖动或旋转三维地球，Three.js 几何体与 deck.gl 图层按相机位姿同步；两层画布均透明且不拦截地图交互。'),

  C('cesium-blend-shader', 'cesium-composition', '混合模式后处理着色器',
    '用 Cesium PostProcessStage GLSL 实现 16 种 W3C 混合模式；按相机合成单影像层透明纹理，与底图按着色器混合。',
    ['layerBlend', 'PostProcessStage', 'GLSL'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
  panels: { layers: { position: 'right', opened: true } },
});
setPage(page);
const map = page.map;
${BAR}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
  { id: 'blend-base', name: '街道底图', zIndex: 10 });
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  { id: 'blend-top', name: '影像叠层（参与混合）', zIndex: 20 });
map.flyTo([116.397, 39.908], { height: 18000, pitch: -90 });
const apply = (mode) => {
  map.layerBlend('blend-top', mode);
  info.textContent = '后处理混合模式：' + mode + (mode === 'normal' ? '（已恢复常规叠加）' : ' · GLSL PostProcessStage');
};
for (const mode of ['multiply', 'screen', 'difference', 'hue', 'normal']) {
  btn(mode, () => apply(mode));
}
apply('multiply');
console.log('Cesium 混合模式后处理着色器已就绪');`,
    '点击 multiply / screen / difference / hue 观察影像叠层与街道底图的着色器混合结果；normal 清除后处理。'),

  C('cesium-reproject-data', 'cesium-data', '数据重投影（EPSG:3857 / GCJ-02 → WGS84）',
    'Cesium 不做任意 2D 投影平面视图，只补数据重投影：投影坐标与国内偏移坐标上图前统一归算到 EPSG:4326。',
    ['reprojectData', 'EPSG:3857', 'GCJ-02', 'CGCS2000'],
`const { createCesiumMapPage, wgs84ToWebMercator, wgs84ToGcj02 } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
});
setPage(page);
const map = page.map;
${BAR}
const pt = [116.397, 39.908];
const m = wgs84ToWebMercator(pt);
const gcj = wgs84ToGcj02(pt);
const point = (c, name) => ({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: c } },
] });
map.addGeoJSON(point(pt, 'WGS84 基准点'), { id: 'crs-wgs84', name: 'WGS84 基准点',
  style: { type: 'circle', circleRadius: 10, circleColor: '#ef4444', circleStrokeColor: '#ffffff', circleStrokeWidth: 2 } });
map.addGeoJSON(point(m, 'EPSG:3857 点'), { id: 'crs-3857', name: 'EPSG:3857 → WGS84', params: { crs: 'EPSG:3857' },
  style: { type: 'circle', circleRadius: 14, circleColor: '#38bdf8', circleStrokeColor: '#ffffff', circleStrokeWidth: 2 } });
map.addGeoJSON(point(gcj, 'GCJ-02 点'), { id: 'crs-gcj02', name: 'GCJ-02 → WGS84', params: { crs: 'GCJ-02' },
  style: { type: 'circle', circleRadius: 18, circleColor: '#22c55e', circleStrokeColor: '#ffffff', circleStrokeWidth: 2 } });
btn('查看重投影前后坐标', () => {
  const wgs = map.reprojectCoord(m, 'EPSG:3857');
  const back = map.reprojectCoord(gcj, 'GCJ-02');
  info.textContent = '3857 ' + wgs[0].toFixed(5) + ',' + wgs[1].toFixed(5)
    + ' ｜ GCJ-02 ' + back[0].toFixed(5) + ',' + back[1].toFixed(5);
});
btn('隐藏投影源图层', () => {
  const hidden = map.getAllLayers().find((l) => l.id === 'crs-3857')?.visible === false;
  map.setLayerVisible('crs-3857', hidden);
  map.setLayerVisible('crs-gcj02', hidden);
  info.textContent = hidden ? '已显示重投影图层' : '已隐藏重投影图层，保留 WGS84 基准点';
});
map.flyTo([116.397, 39.908], { height: 12000, pitch: -90 });
info.textContent = '红=WGS84 基准，蓝=EPSG:3857 重投影，绿=GCJ-02 重投影（同心重合）';
console.log('Cesium 数据重投影已就绪');`,
    '三个不同坐标系的北京坐标经重投影后落在同一位置；点击按钮可查看转换前后数值。'),
];
