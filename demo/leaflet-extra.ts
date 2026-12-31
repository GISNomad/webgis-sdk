/** Leaflet 2D 引擎独立示例集：9 大类 53 项，按需加载 webgis-sdk/leaflet */

import type { ExampleCategory, ExampleItem } from './catalog';

export const LEAFLET_EXTRA_CATEGORIES: ExampleCategory[] = [
  { id: 'leaflet-start', engine: 'leaflet', name: '快速入门 · 页面壳', icon: '壳', desc: 'createLeafletMapPage 配置化页面壳、9 方位工具条、状态栏坐标格式、主题、预设与自定义工具' },
  { id: 'leaflet-data', engine: 'leaflet', name: '数据解析与上图', icon: '数', desc: 'GeoJSON / CSV / 坐标数组 / TopoJSON / KML / GPX / WKT 与样式 Schema、标注、高亮与像素拾取' },
  { id: 'leaflet-analysis', engine: 'leaflet', name: '空间分析与 WKT 工具', icon: '析', desc: '缓冲、布尔运算、圆选与多边形查询、最近点与 WKT 投影/面积/长度工具' },
  { id: 'leaflet-layers', engine: 'leaflet', name: '图层操作', icon: '层', desc: '样式规则、属性过滤、图层组、拖拽排序、缩放范围、锁定、图例与 DOM 混合模式' },
  { id: 'leaflet-composition', engine: 'leaflet', name: '地图编排', icon: '编', desc: '独立 pane + clip-path 卷帘对比与闪烁对比' },
  { id: 'leaflet-time-view', engine: 'leaflet', name: '视图 · 导出', icon: '时', desc: '定位、书签、视图复位、弹窗量测、高 DPI 出图与状态序列化' },
  { id: 'leaflet-services', engine: 'leaflet', name: 'OGC 与公开服务', icon: '服', desc: 'WMS / WMTS / XYZ / TMS / WFS / ArcGIS REST / TileJSON / OGC API Features / Tiles' },
  { id: 'leaflet-effects', engine: 'leaflet', name: '混合与标注效果', icon: '效', desc: 'DOM 图层 16 种 mix-blend-mode 与 divIcon 文字标注' },
  { id: 'leaflet-extensions', engine: 'leaflet', name: '交互与扩展', icon: '拓', desc: '悬停提示、右键菜单、选择模式、绘制标绘与 Three.js / deck.gl 透明叠加' },
  { id: 'leaflet-echarts', engine: 'leaflet', name: 'ECharts 联动', icon: '图', desc: 'ECharts 地理坐标系联动：涟漪散点、流向线与动态配色重绘' },
];

let serial = 100;
const C = (
  id: string, category: string, title: string, desc: string, tags: string[], source: string, hint?: string,
): ExampleItem => ({ id, code: String(++serial).padStart(2, '0'), engine: 'leaflet', category, title, desc, tags, source, hint });

const BAR = `const bar = document.getElementById('r-controls');
const info = document.createElement('div');
info.style.cssText = 'padding:4px 8px;background:#0f172add;color:#fff;font-size:12px;margin-bottom:4px;';
bar.appendChild(info);
const btn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); return b; };`;

const BASE = `const { createLeafletMapPage } = await loadLeaflet();`;
const STREET = `map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'street', basemap: true });`;
const BLANK_PAGE = `${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;`;

export const LEAFLET_EXTRA_EXAMPLES: ExampleItem[] = [
  // ---------- 快速入门 · 页面壳 ----------
  C('leaflet-page-shell', 'leaflet-start', 'Leaflet 配置化页面壳与底图切换',
    'createLeafletMapPage 页面壳：工具条、状态栏、图层树与底图切换；按需加载 leaflet 分包。',
    ['createLeafletMapPage', '页面壳', '底图切换'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
});
setPage(page);
${BAR}
info.textContent = 'Leaflet 页面壳已就绪 · zoom ' + page.map.getZoom();
page.map.on('zoomend', (e) => { info.textContent = '缩放：' + e.zoom + '，中心：' + e.center.map((n) => n.toFixed(4)).join(', '); });
btn('定位北京', () => page.map.flyTo([116.397, 39.908], { zoom: 13 }));
btn('放大一级', () => page.map.zoomBy(1));
btn('明暗主题', () => { const dark = document.querySelector('.wgs-page').dataset.theme !== 'dark';
  page.updateConfig({ ui: { theme: dark ? 'dark' : 'light' } }); info.textContent = '主题：' + (dark ? '深色' : '浅色'); });
console.log('Leaflet 页面壳已就绪，左上角可切换底图');`,
    '填写右上角天地图 key 后可切换矢量 / 影像 / 地形底图；无 key 时显示内置离线经纬网。'),

  C('leaflet-page-blank', 'leaflet-start', '零配置极简页面',
    'blank 预设只保留二维画布与统一底图切换器，不预置业务图层；通过 view 直接定位。',
    ['blank', '底图切换', '按需引入'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
${BAR}
info.textContent = '零配置页面已就绪 · zoom ' + page.map.getZoom() + ' · ' + page.map.getBounds().map((n) => n.toFixed(3)).join(', ');
console.log('Leaflet 零配置页面已就绪');`,
    '默认不加载业务图层；填写右上角天地图 key 后可在左上角切换在线底图。'),

  C('leaflet-page-toolbar', 'leaflet-start', '工具条 9 方位与分组',
    'updateConfig 热更新工具条位置（top-right / left / bottom-center 等）、横纵排列与分组。',
    ['toolbar', '9 方位', '分组'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const positions = ['top-right', 'left', 'bottom-center', 'top-left'];
let i = 0;
function apply() {
  const pos = positions[i % positions.length];
  page.updateConfig({
    toolbar: { position: pos, orientation: 'vertical', grouped: true,
      items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'measure-distance', 'measure-area', '-', 'fullscreen'] },
  });
  console.log('工具条位置：', pos);
  i++;
}
apply();
${BAR}
info.textContent = '工具条方位：' + positions[0];
btn('切换工具条方位', () => { info.textContent = '工具条方位：' + positions[(i - 1) % positions.length]; apply(); });`,
    '点击左上角「切换工具条方位」，工具条实时迁移，无需重建地图。'),

  C('leaflet-page-statusbar', 'leaflet-start', '鼠标经纬度格式切换',
    '状态栏支持 decimal / dms / utm 三种坐标格式、精度与 CRS 配置，运行时可切换。',
    ['cursor-coord', 'DMS', 'UTM'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const formats = ['decimal', 'dms', 'utm'];
let i = 0;
function apply() {
  const format = formats[i % formats.length];
  page.updateConfig({
    statusbar: { position: 'bottom-right', items: ['cursor-coord', 'zoom', 'scale', 'crs'],
      cursorCoord: { format, precision: 6, crs: 'EPSG:4326', showLabel: true } },
  });
  console.log('鼠标经纬度格式：', format);
  i++;
}
apply();
${BAR}
info.textContent = '坐标格式：' + formats[0];
btn('切换坐标格式', () => { info.textContent = '坐标格式：' + formats[(i - 1) % formats.length]; apply(); });`,
    '点击「切换坐标格式」循环切换十进制度、度分秒与 UTM，移动鼠标观察状态栏。'),

  C('leaflet-page-theme', 'leaflet-start', '明暗主题与页面预设',
    '在 standard / analysis / dashboard 预设与 light / dark 主题间一键切换。',
    ['theme', 'preset'],
`${BASE}
let dark = false;
let pi = 0;
const presets = ['standard', 'analysis', 'dashboard'];
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
  ui: { theme: 'light' },
});
setPage(page);
${BAR}
info.textContent = '预设：standard · 主题：浅色';
btn('切换深色主题', () => {
  dark = !dark;
  page.updateConfig({ ui: { theme: dark ? 'dark' : 'light' } });
  info.textContent = '预设：' + presets[pi % presets.length] + ' · 主题：' + (dark ? '深色' : '浅色');
});
btn('切换页面预设', () => {
  pi++;
  page.updateConfig({ preset: presets[pi % presets.length] });
  info.textContent = '预设：' + presets[pi % presets.length] + ' · 主题：' + (dark ? '深色' : '浅色');
});
console.log('Leaflet 主题与预设就绪');`,
    '点击「切换深色主题」和「切换页面预设」观察工具条与页面壳样式变化。'),

  C('leaflet-page-update', 'leaflet-start', '运行时配置更新',
    'updateConfig 热更新工具条、状态栏、主题与预设，保持地图视图与已加载图层不重载。',
    ['updateConfig', '热更新'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
page.map.addWkt('POINT(116.397 39.908)', { id: 'anchor', name: '锚点', style: { circleRadius: 10, circleColor: '#2563eb' } });
let n = 0;
function apply() {
  n++;
  if (n % 2) {
    page.updateConfig({
      toolbar: { position: 'bottom-center', orientation: 'horizontal', items: ['zoom-in', 'zoom-out', 'fullscreen'] },
      statusbar: { position: 'bottom-right', cursorCoord: { format: 'dms', precision: 6, crs: 'EPSG:4326' } },
      ui: { theme: 'dark' },
    });
    console.log('updateConfig → 底部工具条 + DMS + 深色');
  } else {
    page.updateConfig({
      toolbar: { position: 'top-right', orientation: 'vertical', grouped: true,
        items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
      statusbar: { position: 'bottom-left', cursorCoord: { format: 'decimal', precision: 6, crs: 'EPSG:4326' } },
      ui: { theme: 'light' },
    });
    console.log('updateConfig → 右上工具条 + Decimal + 浅色');
  }
}
apply();
${BAR}
info.textContent = '热更新次数：1 · 锚点图层仍保留';
btn('热更新配置', () => { info.textContent = '热更新次数：' + n + ' · 锚点图层仍保留'; apply(); });`,
    '连续点击「热更新配置」，工具条、坐标格式与主题同步变化，锚点图层不丢失。'),

  C('leaflet-page-custom-tool', 'leaflet-start', '自定义工具注册',
    'registerTool 注册业务工具后可直接写入 toolbar.items，由页面壳统一渲染与激活。',
    ['registerTool', '扩展工具'],
`${BASE}
registerTool({
  id: 'leaflet-back-beijing',
  label: '回到北京',
  tooltip: '回到初始视图',
  onActivate: (p) => p.map.flyTo([116.397, 39.908], { zoom: 11 }),
});
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 13 },
  toolbar: { position: 'top-right', grouped: true,
    items: ['zoom-in', 'zoom-out', '-', 'leaflet-back-beijing', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
${BAR}
info.textContent = '工具条「回到北京」为 registerTool 注册';
console.log('自定义工具 leaflet-back-beijing 已注册');`,
    '点击工具条上的「回到北京」自定义按钮，视图飞回初始中心。'),

  C('leaflet-shell-slots', 'leaflet-start', '自定义 CSS 插槽',
    'ui.slots / ui.cssVars / ui.customCss 挂载业务控件与作用域样式，updateConfig 可动态更新。',
    ['ui.slots', 'ui.customCss', 'updateConfig'],
`${BASE}
const badge = document.createElement('div');
badge.className = 'my-leaflet-badge';
badge.textContent = 'Leaflet 业务插槽';
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 12 },
  ui: {
    theme: 'light',
    cssVars: { '--wgs-accent': '#7c3aed' },
    customCss: '.wgs-page .my-leaflet-badge { padding: 4px 10px; border-radius: 6px; background: #7c3aed; color: #fff; font-size: 12px; box-shadow: 0 2px 8px rgba(0,0,0,.15); }',
    slots: { 'toolbar:top-right': badge },
  },
});
setPage(page);
${BAR}
info.textContent = '插槽已挂载：' + badge.dataset.wgsSlot;
console.log('插槽已挂载：', badge.dataset.wgsSlot);`,
    '工具条右上角出现紫色「Leaflet 业务插槽」标签，强调色由 ui.cssVars 驱动。'),

  // ---------- 数据解析与上图 ----------
  C('leaflet-data-vector', 'leaflet-data', 'GeoJSON 样式表达式 / CSV / WKT / TopoJSON',
    '复用 shared/style-resolver 表达式求值：按属性插值点半径、条件着色、面填充与标注。',
    ['GeoJSON', 'CSV', 'WKT', 'TopoJSON', '样式 Schema'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'street', basemap: true });
const geo = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '示例点 A', pop: 88 }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
  { type: 'Feature', properties: { name: '示例点 B', pop: 96 }, geometry: { type: 'Point', coordinates: [116.402, 39.918] } },
  { type: 'Feature', properties: { name: '示例面', pop: 42 }, geometry: { type: 'Polygon', coordinates: [[[116.37, 39.89], [116.42, 39.89], [116.42, 39.93], [116.37, 39.93], [116.37, 39.89]]] } },
]};
const styleFn = (f) => f.geometry.type === 'Polygon'
  ? { type: 'fill', fillColor: 'rgba(37,99,235,0.28)', fillOutlineColor: '#2563eb' }
  : { type: 'circle', circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 0, 8, 100, 20],
      circleColor: ['case', ['>', ['get', 'pop'], 90], '#ef4444', '#2563eb'], circleStrokeColor: '#fff', circleStrokeWidth: 2 };
map.addGeoJSON(geo, { id: 'leaflet-geo', name: 'GeoJSON 样式表达式', style: styleFn });
map.addCsvWithCoords('name,lng,lat\\n监测点A,116.380,39.905\\n监测点B,116.420,39.915', { id: 'leaflet-csv', name: 'CSV 坐标' });
map.addWkt('LINESTRING(116.35 39.900, 116.45 39.930)', { id: 'leaflet-wkt', name: 'WKT 线', style: { lineColor: '#059669', lineWidth: 3 } });
${BAR}
info.textContent = '矢量图层：' + map.getAllLayers().filter((l) => l.kind === 'vector').length + ' 个';
btn('缩放到 GeoJSON', () => map.fitToLayer('leaflet-geo'));
console.log('Leaflet 矢量数据就绪，图层树含 4 个业务图层');`,
    '点半径按 pop 插值，>90 显示红色；CSV、WKT 与 GeoJSON 均进入右侧图层树。'),

  C('leaflet-data-csv-topo', 'leaflet-data', 'CSV / 坐标数组 / TopoJSON',
    '三种轻量化矢量输入统一归一化为 GeoJSON：CSV 经纬度列、坐标数组与 TopoJSON 拓扑对象。',
    ['addCsvWithCoords', 'addCoordList', 'addTopoJSON'],
`${BLANK_PAGE}
${STREET}
map.addCsvWithCoords('name,lng,lat,pop\\n监测点 A,116.380,39.900,80\\n监测点 B,116.410,39.920,95',
  { id: 'lf-csv', name: 'CSV 坐标', style: { circleRadius: 9, circleColor: '#dc2626', circleStrokeColor: '#fff' } });
map.addCoordList([[116.36, 39.89], [116.41, 39.91], [116.44, 39.87]],
  { id: 'lf-coords', name: '坐标数组线', style: { lineColor: '#7c3aed', lineWidth: 3 } });
map.addTopoJSON(topology, { id: 'lf-topo', name: 'TopoJSON 面', params: { object: 'area' },
  style: { fillColor: 'rgba(37,99,235,0.25)', fillOutlineColor: '#2563eb' } });
${BAR}
info.textContent = 'CSV / 坐标数组 / TopoJSON 共 ' + map.getAllLayers().filter((l) => l.kind === 'vector').length + ' 层';
btn('缩放到全部数据', () => map.fitToLayers(['lf-csv', 'lf-coords', 'lf-topo']));
console.log('CSV / 坐标数组 / TopoJSON 已上图');`,
    '红色 CSV 点、紫色坐标线与蓝色 TopoJSON 面同时上图；点击按钮缩放到数据范围。'),

  C('leaflet-data-kml-gpx', 'leaflet-data', 'KML 与 GPX 解析',
    'addKml / addGpx / addWkt 共用解析器，文本或 URL 均可作为数据来源。',
    ['addKml', 'addGpx', 'addWkt'],
`${BLANK_PAGE}
${STREET}
map.addKml(kmlText, { id: 'lf-kml', name: 'KML 点', style: { circleRadius: 11, circleColor: '#2563eb' } });
map.addGpx(gpxText, { id: 'lf-gpx', name: 'GPX 航点', style: { circleRadius: 8, circleColor: '#f97316' } });
map.addWkt(wktA, { id: 'lf-wkt', name: 'WKT 面', style: { fillColor: 'rgba(16,185,129,0.25)', fillOutlineColor: '#059669' } });
${BAR}
info.textContent = 'KML / GPX / WKT 已解析上图';
btn('缩放到全部数据', () => map.fitToLayers(['lf-kml', 'lf-gpx', 'lf-wkt']));
console.log('KML / GPX / WKT 解析完成');`,
    '本地 XML / WKT 文本直接解析，不依赖外部服务；按钮缩放到三类数据范围。'),

  C('leaflet-data-label-highlight', 'leaflet-data', '沿线标注与要素高亮',
    'addLabel 以 divIcon 挂载文字标注；highlight 按要素 id 改样式并返回可撤销句柄。',
    ['addLabel', 'highlight'],
`${BLANK_PAGE}
${STREET}
const geo = { type: 'FeatureCollection', features: [
  { type: 'Feature', id: 'feat-1', properties: { name: '示例点 A', pop: 88 }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
  { type: 'Feature', id: 'feat-2', properties: { name: '示例点 B', pop: 96 }, geometry: { type: 'Point', coordinates: [116.402, 39.918] } },
]};
map.addGeoJSON(geo, { id: 'lf-geo', name: '带 ID 的样点',
  style: { circleRadius: 10, circleColor: '#2563eb', circleStrokeColor: '#fff', circleStrokeWidth: 2 } });
map.addLabel('LINESTRING(116.35 39.885, 116.45 39.885)', '示例线段标注', { className: 'wgs-label' });
${BAR}
info.textContent = '蓝色样点已上图，feat-1 高亮中';
let h = map.highlight('feat-1', { layerId: 'lf-geo', style: { circleRadius: 16, circleColor: '#ef4444', circleStrokeColor: '#fff' } });
btn('撤销 / 开启高亮', () => {
  if (h) { h.clear(); h = null; info.textContent = '高亮已撤销'; }
  else { h = map.highlight('feat-1', { layerId: 'lf-geo' }); info.textContent = 'feat-1 高亮中'; }
  console.log(info.textContent);
});
console.log('标注与要素高亮就绪');`,
    '点击「撤销 / 开启高亮」切换 feat-1 的红色高亮；线段中点显示 divIcon 文字标注。'),

  C('leaflet-data-pick', 'leaflet-data', '像素拾取与要素点击',
    'pickFeature 按容器像素与容差拾取最近矢量要素；featureclick 事件附带 feature 与像素坐标。',
    ['pickFeature', 'hitTolerance', 'featureclick'],
`${BLANK_PAGE}
${STREET}
map.addGeoJSON({ type: 'FeatureCollection', features: [
  { type: 'Feature', id: 'p1', properties: { name: '拾取点 A' }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
  { type: 'Feature', id: 'p2', properties: { name: '拾取点 B' }, geometry: { type: 'Point', coordinates: [116.402, 39.918] } },
]}, { id: 'lf-pick', name: '可拾取样点', style: { circleRadius: 12, circleColor: '#2563eb' } });
map.on('featureclick', (e) => {
  const hit = map.pickFeature(e.pixel, { hitTolerance: 8 });
  console.log('像素拾取：', hit ? hit.feature.properties.name : '未命中');
  info.textContent = hit ? '命中：' + hit.feature.properties.name + '（' + hit.layerId + '）' : '未命中要素';
});
${BAR}
info.textContent = '点击蓝色样点查看像素拾取结果';
let pickMode = false;
map.map.on('click', (ev) => {
  if (!pickMode) return;
  pickMode = false;
  const hit = map.pickFeature([ev.containerPoint.x, ev.containerPoint.y], { hitTolerance: 40 });
  info.textContent = hit ? '容差命中：' + hit.feature.properties.name : '未命中要素';
  console.log('画布拾取', hit ? hit.feature.properties.name : null);
});
btn('画布容差拾取', () => { pickMode = true; info.textContent = '请在画布任意位置点击（40px 容差）'; });
console.log('像素拾取就绪，点击地图上的矢量要素');`,
    '点击蓝色样点，左上角显示命中要素名称与图层 ID，右下角日志输出 pickFeature 结果。'),

  // ---------- 空间分析与 WKT 工具 ----------
  C('leaflet-analysis', 'leaflet-analysis', '缓冲 / 布尔运算 / 空间查询',
    '复用 shared/geometry-analysis 的 Turf 核心算法，结果以 GeoJSON 返回并可上图。',
    ['buffer', 'difference', 'queryByCircle', 'nearestPoint'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'street', basemap: true });
const a = 'POLYGON((116.37 39.89, 116.41 39.89, 116.41 39.92, 116.37 39.92, 116.37 39.89))';
const b = 'POLYGON((116.39 39.90, 116.43 39.90, 116.43 39.93, 116.39 39.93, 116.39 39.90))';
map.addGeoJSON(map.buffer(a, 400), { id: 'buf', name: '400m 缓冲', style: { fillColor: 'rgba(37,99,235,0.18)', fillOutlineColor: '#2563eb' } });
map.addGeoJSON(map.difference(a, b), { id: 'diff', name: 'A - B 差集', style: { fillColor: 'rgba(239,68,68,0.35)', fillOutlineColor: '#dc2626' } });
${BAR}
info.textContent = '蓝色为 400m 缓冲，红色为 A-B 差集';
btn('半径查询', () => { const hits = map.queryByCircle([116.397, 39.908], 2000);
  info.textContent = '2km 内命中 ' + hits.length + ' 个要素'; console.log('queryByCircle', hits.length); });
btn('最近点', () => { const r = map.nearestPoint([116.40, 39.91], map.buffer(a, 400).features.map((f) => ({ feature: f })));
  info.textContent = '最近距离：' + (r ? r.distance.toFixed(0) + ' m' : '无'); });
console.log('Leaflet 空间分析就绪');`,
    '缓冲与差集直接上图；按钮触发 2km 半径查询与最近点距离计算。'),

  C('leaflet-wkt-utils', 'leaflet-analysis', 'WKT 投影与几何工具',
    'transformWkt / getWktBounds / getWktPoints / getWktArea / getWktLength 全部由 core 纯算法提供。',
    ['transformWkt', 'getWktArea', 'getWktLength'],
`${BLANK_PAGE}
const wkt = 'POLYGON((116.37 39.89, 116.42 39.89, 116.42 39.93, 116.37 39.93, 116.37 39.89))';
const line = 'LINESTRING(116.35 39.900, 116.45 39.930)';
map.addWkt(wkt, { id: 'lf-wkt-poly', name: '量算面', style: { fillColor: 'rgba(37,99,235,0.2)', fillOutlineColor: '#2563eb' } });
map.addWkt(line, { id: 'lf-wkt-line', name: '量算线', style: { lineColor: '#059669', lineWidth: 3 } });
map.fitToLayers(['lf-wkt-poly', 'lf-wkt-line']);
${BAR}
info.textContent = '面积 ' + map.getWktArea(wkt).toFixed(0) + ' m² · 长度 ' + map.getWktLength(line).toFixed(0) + ' m';
btn('GCJ-02 转换', () => {
  const t = map.transformWkt(wkt, 'EPSG:4326', 'GCJ-02');
  info.textContent = 'GCJ-02 首点：' + map.getWktPoints(t)[0].map((n) => n.toFixed(5)).join(', ');
  console.log('transformWkt', t);
});
btn('查看四至与节点数', () => {
  info.textContent = '四至：' + map.getWktBounds(wkt).map((n) => n.toFixed(4)).join(', ') + ' · 节点 ' + map.getWktPoints(wkt).length;
});
console.log('WKT 几何工具就绪');`,
    '默认显示球面面积与长度；按钮可查看四至、节点数和 GCJ-02 转换结果。'),

  // ---------- 图层操作 ----------
  C('leaflet-layer-ops', 'leaflet-layers', '样式规则 / 过滤 / 图层组 / CSS 混合模式',
    'setLayerStyle、setLayerFilter、layerGroup 与 layerBlend（DOM 图层 mix-blend-mode）。',
    ['setLayerStyle', 'setLayerFilter', 'layerGroup', 'layerBlend'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'street', basemap: true });
const points = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: 'A', pop: 88 }, geometry: { type: 'Point', coordinates: [116.380, 39.900] } },
  { type: 'Feature', properties: { name: 'B', pop: 96 }, geometry: { type: 'Point', coordinates: [116.410, 39.920] } },
  { type: 'Feature', properties: { name: 'C', pop: 62 }, geometry: { type: 'Point', coordinates: [116.400, 39.895] } },
]};
map.addGeoJSON(points, { id: 'pts', name: '样点', style: { circleRadius: 12, circleColor: '#2563eb', circleStrokeColor: '#fff', circleStrokeWidth: 2 } });
map.addWkt('POLYGON((116.36 39.88, 116.44 39.88, 116.44 39.94, 116.36 39.94, 116.36 39.88))',
  { id: 'area', name: '混合面', style: { fillColor: '#f97316', fillOpacity: 0.45, fillOutlineColor: '#ea580c' } });
map.layerGroup('业务分组', ['pts', 'area']);
${BAR}
info.textContent = '图层组与过滤就绪';
btn('过滤 pop>80', () => { map.setLayerFilter('pts', ['>', ['get', 'pop'], 80]); info.textContent = '仅保留 pop>80'; });
btn('清除过滤', () => { map.setLayerFilter('pts', null); info.textContent = '已清除过滤'; });
btn('multiply 混合', () => { map.layerBlend('area', 'multiply'); info.textContent = 'CSS mix-blend-mode: multiply'; });
btn('normal', () => { map.layerBlend('area', 'normal'); info.textContent = '已恢复 normal'; });
console.log('Leaflet 图层操作就绪');`,
    '点击按钮验证按属性过滤，以及橙色面层通过 DOM mix-blend-mode 与街道底图混合。'),

  C('leaflet-layer-group', 'leaflet-layers', '图层组与图层树拖拽',
    'layerGroup 统一控制成员显隐与透明度；图层树展示分组层级并支持拖拽排序。',
    ['layerGroup', '图层树', '拖拽'],
`${BLANK_PAGE}
${STREET}
map.addGeoJSON({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '样点 A' }, geometry: { type: 'Point', coordinates: [116.380, 39.900] } },
]}, { id: 'lf-pts', name: '分组样点', style: { circleRadius: 10, circleColor: '#2563eb' } });
map.addWkt('POLYGON((116.36 39.88, 116.44 39.88, 116.44 39.94, 116.36 39.94, 116.36 39.88))',
  { id: 'lf-area', name: '分组面', style: { fillColor: 'rgba(16,185,129,0.3)', fillOutlineColor: '#059669' } });
const group = map.layerGroup('演示分组', ['lf-pts', 'lf-area']);
page.shell.setPanels({ layers: { position: 'right', opened: true, width: 260 }, layerTreeDraggable: true });
${BAR}
info.textContent = '分组成员：' + group.layerIds.join(', ');
let visible = true;
btn('隐藏 / 显示分组', () => { visible = !visible; group.setVisible(visible); info.textContent = visible ? '分组已显示' : '分组已隐藏'; });
btn('移入 / 移出面层', () => {
  if (group.layerIds.includes('lf-area')) group.removeLayer('lf-area'); else group.addLayer('lf-area');
  info.textContent = '分组成员：' + group.layerIds.join(', ') || '（空）';
});
console.log('图层组已创建，成员：', group.layerIds);`,
    '右侧「图层」面板已展开并支持拖拽排序；左上角按钮验证分组显隐与成员移入移出。'),

  C('leaflet-layer-order', 'leaflet-layers', '排序 / 缩放区间 / 图例与锁定',
    '独立 pane z-index 控制置顶置底；setLayerMinMaxZoom、setLayerExtent、lockLayer 与 getLayerLegend 联动。',
    ['moveLayerToTop', 'setLayerMinMaxZoom', 'lockLayer', 'getLayerLegend'],
`${BLANK_PAGE}
${STREET}
map.addGeoJSON({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '红点' }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
]}, { id: 'lf-red', name: '红点', style: { circleRadius: 12, circleColor: '#dc2626' },
  legend: [{ label: '红点', color: '#dc2626' }] });
map.addWkt('POLYGON((116.37 39.89, 116.42 39.89, 116.42 39.93, 116.37 39.93, 116.37 39.89))',
  { id: 'lf-blue', name: '蓝色面', style: { fillColor: 'rgba(37,99,235,0.35)', fillOutlineColor: '#2563eb' } });
map.setLayerMinMaxZoom('lf-blue', 10, 15);
${BAR}
info.textContent = '红点 zIndex=' + map.getLayer('lf-red').zIndex + ' · 蓝色面 zIndex=' + map.getLayer('lf-blue').zIndex;
btn('红点置顶', () => { map.moveLayerToTop('lf-red'); info.textContent = '红点置顶，zIndex=' + map.getLayer('lf-red').zIndex; });
btn('红点置底', () => { map.moveLayerToBottom('lf-red'); info.textContent = '红点置底，zIndex=' + map.getLayer('lf-red').zIndex; });
btn('锁定 / 解锁红点', () => {
  if (map.getLayer('lf-red').locked) { map.unlockLayer('lf-red'); info.textContent = '红点已解锁'; }
  else { map.lockLayer('lf-red'); info.textContent = '红点已锁定 · 图例 ' + map.getLayerLegend('lf-red').length + ' 项'; }
});
console.log('图层排序与锁定就绪');`,
    '蓝色面仅在 zoom 10–15 显示；按钮调整红点 pane 顺序并测试锁定标记。'),

  // ---------- 地图编排 ----------
  C('leaflet-compare', 'leaflet-composition', '公开 WFS 真实数据卷帘',
    '天地图公开 WFS 真实数据卷帘：左侧 BOUA 行政区划面，右侧 LRDL 公路，独立 pane + clip-path 裁剪。',
    ['swipeCompare', '公开 WFS', 'BOUA vs LRDL'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 10 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
const url = 'https://gisserver.tianditu.gov.cn/TDTService/wfs';
map.addWfs(url, 'TDTService:BOUA', {
  id: 'pub-boua', name: '天地图公开 · 行政区划面 BOUA', version: '2.0.0', count: 40,
  style: { type: 'fill', fillColor: 'rgba(13,148,136,0.35)', fillOutlineColor: '#0d9488', lineWidth: 2 },
});
map.addWfs(url, 'TDTService:LRDL', {
  id: 'pub-lrdl', name: '天地图公开 · 公路 LRDL', version: '2.0.0', count: 40,
  style: { type: 'line', lineColor: '#dc2626', lineWidth: 2.2 },
});
${BAR}
info.textContent = '拖动蓝色分隔线对比 BOUA 行政区面 / LRDL 公路';
const swipe = map.swipeCompare('pub-boua', 'pub-lrdl', {
  position: 50, labelA: '行政区划面 BOUA', labelB: '公路 LRDL',
});
btn('卷帘 30%', () => { swipe.setPosition(30); info.textContent = '卷帘位置 30%'; });
btn('卷帘 70%', () => { swipe.setPosition(70); info.textContent = '卷帘位置 70%'; });
btn('闪烁对比', () => { swipe.stop(); map.blinkCompare('pub-boua', 'pub-lrdl', 800); info.textContent = 'BOUA / LRDL 每 800ms 交替'; });
console.log('公开 WFS 卷帘已启用，当前 ' + swipe.getPosition() + '%');`,
    '拖动蓝色分隔线或点击按钮改变卷帘位置；两侧均为天地图公开 WFS 真实要素。'),

  // ---------- 视图 · 导出 ----------
  C('leaflet-export', 'leaflet-time-view', '高 DPI 出图 / 状态序列化 / PDF',
    'exportImage({ scale }) 用 Canvas + SVG 合成瓦片与矢量，支持 2x 高 DPI；serializeState / restoreState 往返。',
    ['exportImage', 'exportPdf', 'serializeState'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'street', basemap: true });
map.addWkt('POLYGON((116.37 39.89, 116.42 39.89, 116.42 39.93, 116.37 39.93, 116.37 39.89))',
  { id: 'zone', name: '导出范围', style: { fillColor: '#2563eb', fillOpacity: 0.25, fillOutlineColor: '#1d4ed8' } });
${BAR}
info.textContent = '点击导出生成 2x 高 DPI PNG 缩略图';
let snapshot = null;
btn('保存视图状态', () => { snapshot = map.serializeState(); info.textContent = '已保存 zoom=' + snapshot.zoom; });
btn('导出 2x PNG', async () => {
  const blob = await map.exportImage({ scale: 2, autoDownload: false });
  const url = URL.createObjectURL(blob);
  const img = document.createElement('img');
  img.src = url; img.style.cssText = 'width:120px;height:80px;object-fit:cover;border:1px solid #38bdf8;display:block;';
  bar.querySelectorAll('img').forEach((el) => el.remove());
  bar.appendChild(img);
  info.textContent = '导出成功 ' + (blob.size / 1024).toFixed(1) + ' KB';
  console.log('高 DPI 导出', blob.size);
});
btn('恢复视图状态', () => { if (snapshot) { map.restoreState(snapshot); info.textContent = '已恢复 zoom=' + snapshot.zoom; } });
console.log('Leaflet 导出能力就绪');`,
    '等待瓦片加载后点击「导出 2x PNG」，左上角出现高 DPI 缩略图并显示体积。'),

  C('leaflet-view-locate', 'leaflet-time-view', '定位 / 书签 / 视图复位与缩放限制',
    'addBookmark / gotoBookmark、setMinMaxZoom、flyTo、resetView 与 locateMe 组成可复用的视图控制闭环。',
    ['addBookmark', 'gotoBookmark', 'setMinMaxZoom', 'resetView'],
`${BLANK_PAGE}
${STREET}
map.setMinMaxZoom(8, 16);
map.addBookmark('北京');
map.flyTo([121.473, 31.230], { zoom: 10, animate: false });
map.addBookmark('上海');
map.flyTo([116.397, 39.908], { zoom: 12, animate: false });
${BAR}
info.textContent = '当前视图：北京 · zoom ' + map.getZoom() + ' · 缩放限制 8–16';
btn('回到上海书签', () => { map.gotoBookmark('上海'); map.map.once('moveend', () => { info.textContent = '当前视图：上海 · zoom ' + map.getZoom(); }); });
btn('复位视图', () => { map.resetView(); info.textContent = '已复位 · zoom ' + map.getZoom(); });
btn('浏览器定位', async () => { try { const c = await map.locateMe({}); info.textContent = '已定位：' + c.map((n) => n.toFixed(4)).join(', '); } catch { info.textContent = '定位不可用（需 HTTPS 与授权）'; } });
console.log('书签与视图控制就绪');`,
    '点击书签与复位按钮观察视图切换；定位按钮在浏览器授权后飞行至当前位置。'),

  C('leaflet-popup-measure', 'leaflet-time-view', '弹窗与测角',
    'addPopup 展示要素属性；measureAngle 三点采点、双击结束并回调 onSuccess。',
    ['addPopup', 'measureAngle', 'measureDistance'],
`${BLANK_PAGE}
${STREET}
map.addGeoJSON({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '天安门', type: '地标' }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
]}, { id: 'lf-popup-pts', name: '地标', style: { circleRadius: 10, circleColor: '#2563eb' } });
map.on('featureclick', (e) => map.addPopup(e.lngLat, '<b>' + e.properties.name + '</b><br/>类型：' + e.properties.type));
${BAR}
info.textContent = '点击蓝色地标弹窗；按钮启动三点方位角量测';
btn('量测方位角', () => {
  map.measureAngle({ onSuccess: (text) => { info.textContent = '方位角：' + text; } });
  info.textContent = '依次点击三点，双击结束量测';
});
btn('清除量测', () => { map.clearMeasurements(); info.textContent = '量测图形已清除'; });
console.log('弹窗与量测就绪');`,
    '点击蓝色样点弹出属性框；「量测方位角」采三点后双击结束。'),

  // ---------- OGC 与公开服务 ----------
  C('leaflet-services', 'leaflet-services', 'WMS / XYZ / TMS 瓦片服务',
    '统一 LayerDef 加载 Esri 公开 WMS、天地图 XYZ 子域模板与 TMS 瓦片；{0-7} 自动转换为 {s}。',
    ['WMS', 'XYZ', 'TMS', '子域模板'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 10 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
const xyzUrl = key.trim()
  ? 'https://t{0-3}.tianditu.gov.cn/DataServer?T=vec_w&x={x}&y={y}&l={z}&tk=' + encodeURIComponent(key.trim())
  : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
map.addXyz(xyzUrl, { id: 'xyz-template', name: key.trim() ? 'XYZ 子域模板（天地图）' : 'XYZ 公开街道底图' });
const wms = 'https://sampleserver6.arcgisonline.com/arcgis/services/SampleWorldCities/MapServer/WMSServer';
map.addWms(wms, { LAYERS: '0', FORMAT: 'image/png', TRANSPARENT: true, VERSION: '1.3.0' },
  { id: 'wms-topo', name: 'WMS · SampleWorldCities' });
map.addTms('/mock-ogc/tiles/{z}/{-y}/{x}.png', { id: 'tms-tiles', name: 'TMS 瓦片' });
${BAR}
info.textContent = key.trim() ? 'XYZ 天地图 + WMS + TMS 已加载' : 'XYZ 公开底图 + WMS + TMS 已加载（填 key 可切换天地图 {0-3} 子域模板）';
const only = (active) => { ['xyz-template', 'wms-topo', 'tms-tiles'].forEach((id) => map.setLayerVisible(id, id === active));
  info.textContent = '仅显示 ' + (active === 'xyz-template' ? 'XYZ' : active === 'wms-topo' ? 'WMS' : 'TMS'); };
btn('仅显示 WMS', () => only('wms-topo'));
btn('仅显示 XYZ', () => only('xyz-template'));
btn('仅显示 TMS', () => only('tms-tiles'));
console.log('Leaflet WMS / XYZ / TMS 服务已挂载');`,
    'WMS 与 TMS 直接可见；填入天地图 key 可叠加 XYZ，按钮切换三种服务显隐。'),

  C('leaflet-service-wfs', 'leaflet-services', 'WFS 与 OGC API Features',
    'addWfs 自动构造 GetFeature KVP（bbox / typeNames / outputFormat）；addOgcApiFeatures 加载要素集合。',
    ['addWfs', 'addOgcApiFeatures', 'GetFeature'],
`${BLANK_PAGE}
map.addWfs('/mock-ogc/wfs', 'places', { id: 'lf-wfs', name: '本地 WFS 点',
  style: { circleRadius: 9, circleColor: '#dc2626', circleStrokeColor: '#fff' } });
map.addOgcApiFeatures('/mock-ogc/ogc', 'places', { id: 'lf-ogc-feat', name: 'OGC API Features',
  style: { circleRadius: 7, circleColor: '#2563eb', circleStrokeColor: '#fff' } });
${BAR}
info.textContent = 'WFS 与 OGC API Features 请求本地 mock 服务';
btn('WFS 状态', () => { info.textContent = 'WFS：' + map.getServiceStatus('lf-wfs') + ' · OGC API：' + map.getServiceStatus('lf-ogc-feat'); });
btn('刷新 WFS', () => { map.refreshLayer('lf-wfs'); info.textContent = 'WFS 已发起重绘'; });
console.log('WFS 与 OGC API Features 已挂载');`,
    '两个矢量服务从本地 mock OGC 加载，无需外部网络；按钮查询服务状态与刷新。'),

  C('leaflet-service-ogc', 'leaflet-services', 'WMTS / ArcGIS REST / TileJSON / OGC API Tiles',
    '统一瓦片模板机制覆盖 WMTS KVP、ArcGIS REST、TileJSON 瓦片模板与 OGC API Tiles。',
    ['addWmts', 'addArcgisRest', 'addTileJson', 'ogc-api-tiles'],
`${BLANK_PAGE}
map.addWmts('/mock-ogc/wmts', 'mock:base', { id: 'lf-wmts', name: 'WMTS KVP',
  params: { tileMatrixSet: 'EPSG:3857' } });
map.addLayer({ id: 'lf-arcgis', name: 'ArcGIS World Imagery', type: 'arcgis-rest',
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}' });
map.addTileJson('/mock-ogc/tilejson/tiles/{z}/{x}/{y}.png', { id: 'lf-tilejson', name: 'TileJSON 模板' });
map.addLayer({ id: 'lf-ogc-tiles', name: 'OGC API Tiles', type: 'ogc-api-tiles',
  url: '/mock-ogc/ogc/tiles/WebMercatorQuad/{z}/{y}/{x}' });
${BAR}
info.textContent = '四类瓦片服务已挂载，图层面板可单独切换显隐';
btn('仅 OGC 瓦片', () => { ['lf-wmts', 'lf-arcgis', 'lf-tilejson'].forEach((id) => map.setLayerVisible(id, false));
  map.setLayerVisible('lf-ogc-tiles', true); info.textContent = '仅 OGC API Tiles'; });
btn('恢复全部', () => { ['lf-wmts', 'lf-arcgis', 'lf-tilejson', 'lf-ogc-tiles'].forEach((id) => map.setLayerVisible(id, true));
  info.textContent = '四类瓦片全部显示'; });
console.log('WMTS / ArcGIS / TileJSON / OGC API Tiles 就绪');`,
    'TileJSON 与 OGC API Tiles 当前按瓦片 URL 模板加载；可切换显隐对比不同瓦片源。'),

  // ---------- 混合与标注效果 ----------
  C('leaflet-effects-blend', 'leaflet-effects', 'DOM 混合模式与文字标注',
    '16 种 W3C mix-blend-mode 直接作用于图层 pane；divIcon 标注以 DOM 渲染，无需 WebGL 后处理。',
    ['layerBlend', 'mix-blend-mode', 'addLabel'],
`${BLANK_PAGE}
${STREET}
const modes = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn',
  'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];
map.addWkt('POLYGON((116.36 39.88, 116.44 39.88, 116.44 39.94, 116.36 39.94, 116.36 39.88))',
  { id: 'lf-blend', name: '混合面', style: { fillColor: '#f97316', fillOpacity: 0.75, fillOutlineColor: '#ea580c' } });
map.addLabel('LINESTRING(116.35 39.885, 116.45 39.885)', 'DOM 标注精灵', { className: 'wgs-label' });
${BAR}
info.textContent = '当前混合模式：normal（共 16 种）';
let i = 0;
btn('切换混合模式', () => { i++; const m = modes[i % modes.length]; map.layerBlend('lf-blend', m); info.textContent = '当前混合模式：' + m; });
console.log('Leaflet DOM 混合模式与标注就绪');`,
    '点击「切换混合模式」循环 16 种 W3C 模式，观察橙色面与街道底图的实时混合。'),

  // ---------- 交互与扩展 ----------
  C('leaflet-interaction', 'leaflet-extensions', '弹窗 / 悬停提示 / 量测 / 绘制',
    '页面壳工具条联动的统一交互：featureclick 弹窗、量测距离与面积、绘制标绘并写回图层。',
    ['addPopup', 'hoverTooltip', 'measureDistance', 'draw'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 13 },
  toolbar: { position: 'top-right', orientation: 'vertical', grouped: true,
    items: ['zoom-in', 'zoom-out', 'measure-distance', 'measure-area', 'draw', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'street', basemap: true });
map.addGeoJSON({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '天安门', type: '地标' }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
  { type: 'Feature', properties: { name: '景山', type: '地标' }, geometry: { type: 'Point', coordinates: [116.396, 39.925] } },
]}, { id: 'spots', name: '景点' });
map.hoverTooltip({ title: '{name}', html: true });
map.on('featureclick', (e) => {
  map.addPopup(e.lngLat, '<b>' + e.properties.name + '</b><br/>类型：' + e.properties.type);
  console.log('featureclick', e.properties.name);
});
map.drawTool('Polygon', { onSuccess: () => console.log('绘制完成') });
${BAR}
info.textContent = '点击蓝色样点弹窗，悬停显示名称；右上角可测距 / 测面 / 绘制';
console.log('Leaflet 交互能力就绪');`,
    '悬停样点显示名称，点击弹窗；测距与测面双击结束，绘制多边形并回车/双击闭合。'),

  C('leaflet-select-context', 'leaflet-extensions', '右键菜单 / 选择模式 / 绘制标绘',
    'addContextMenu、selectMode 与 draw 共用交互控制器；三维扩展与顶点吸附明确标注为不支持。',
    ['addContextMenu', 'selectMode', 'draw'],
`${BLANK_PAGE}
${STREET}
const geo = { type: 'FeatureCollection', features: [
  { type: 'Feature', id: 's1', properties: { name: '选择点 A' }, geometry: { type: 'Point', coordinates: [116.390, 39.905] } },
  { type: 'Feature', id: 's2', properties: { name: '选择点 B' }, geometry: { type: 'Point', coordinates: [116.405, 39.915] } },
]};
map.addGeoJSON(geo, { id: 'lf-select', name: '可选择样点', style: { circleRadius: 10, circleColor: '#2563eb' } });
map.addContextMenu([
  { label: '查看中心坐标', onClick: (e) => console.log('右键坐标：', e.lngLat) },
  { label: '缩放到全图', onClick: () => map.resetView() },
]);
map.selectMode('single', { onChange: (list) => console.log('已选择：', list.length) });
${BAR}
info.textContent = '点击蓝色样点触发选择，右键打开菜单';
btn('绘制多边形', () => { map.draw({ type: 'polygon', layerId: 'lf-drawn', onDraw: () => console.log('绘制完成') });
  info.textContent = '依次点击顶点，双击结束绘制'; });
btn('退出选择模式', () => { map.selectMode('none'); info.textContent = '选择模式已关闭'; });
console.log('右键菜单 / 选择模式 / 绘制就绪');`,
    '点选样点输出选中数量，右键弹出菜单；「绘制多边形」写回 lf-drawn 图层。'),

  // ---------- 数据与空间分析 ----------
  C('leaflet-data-wkb', 'leaflet-data', 'WKB 二进制几何',
    '按 WKB 规范解析 little-endian Point / LineString / Polygon 并上图，不依赖外部依赖。',
    ['WKB', '二进制几何'],
`${BLANK_PAGE}
${BAR}
function readWkb(buf) {
  const dv = new DataView(buf);
  const endian = dv.getUint8(0);
  const type = dv.getUint32(1, endian === 1);
  let off = 5;
  const num = () => { const v = dv.getFloat64(off, endian === 1); off += 8; return v; };
  if (type === 1) { return { type: 'Point', coordinates: [num(), num()] }; }
  const count = dv.getUint32(off, endian === 1); off += 4;
  const pts = Array.from({ length: count }, () => [num(), num()]);
  return type === 2 ? { type: 'LineString', coordinates: pts } : { type: 'Polygon', coordinates: [pts] };
}
const buf = new ArrayBuffer(21);
const dv = new DataView(buf);
dv.setUint8(0, 1); dv.setUint32(1, 1, true);
dv.setFloat64(5, 116.410, true); dv.setFloat64(13, 39.920, true);
const geom = readWkb(buf);
map.addGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'WKB 点' }, geometry: geom }] },
  { id: 'lf-wkb', name: 'WKB 点', style: { circleRadius: 9, circleColor: '#f59e0b', circleStrokeColor: '#fff', circleStrokeWidth: 2 } });
info.textContent = 'WKB 解析结果：' + geom.type + ' ' + geom.coordinates.join(', ');
console.log('WKB 已解析上图：', geom);`,
    '21 字节 little-endian WKB Point 由 DataView 解析为 GeoJSON 后通过 addGeoJSON 上图。'),

  C('leaflet-data-geojson-properties', 'leaflet-data', '属性表达式样式与过滤',
    '使用 get / case / interpolate 表达式按属性驱动圆半径、颜色与标签，配合属性过滤联动。',
    ['styleResolver', '表达式', '过滤'],
`${BLANK_PAGE}
${STREET}
const fc = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '海淀', pop: 320 }, geometry: { type: 'Point', coordinates: [116.30, 39.98] } },
  { type: 'Feature', properties: { name: '朝阳', pop: 540 }, geometry: { type: 'Point', coordinates: [116.46, 39.92] } },
  { type: 'Feature', properties: { name: '丰台', pop: 210 }, geometry: { type: 'Point', coordinates: [116.29, 39.86] } },
  { type: 'Feature', properties: { name: '通州', pop: 180 }, geometry: { type: 'Point', coordinates: [116.66, 39.90] } },
]};
map.addGeoJSON(fc, { id: 'lf-expr', name: '人口样点',
  style: { circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 100, 6, 600, 18],
    circleColor: ['case', ['>', ['get', 'pop'], 300], '#dc2626', '#2563eb'] } });
${BAR}
btn('仅显示 pop>250', () => { map.setLayerFilter('lf-expr', ['>', ['get', 'pop'], 250]); info.textContent = '已按表达式过滤 pop>250'; });
btn('显示全部', () => { map.setLayerFilter('lf-expr', null); info.textContent = '已清除过滤'; });
console.log('属性表达式样式就绪');`,
    '点击按钮切换属性过滤，观察圆半径与颜色按 pop 属性插值/分支变化。'),

  C('leaflet-analysis-spatial', 'leaflet-analysis', '圆选与多边形空间查询',
    'queryByCircle / queryByPolygon 与 buffer、intersection 组合，命中要素即时高亮并输出 WKT。',
    ['queryByCircle', 'queryByPolygon', 'buffer'],
`${BLANK_PAGE}
${STREET}
const fc = { type: 'FeatureCollection', features: [
  { type: 'Feature', id: 'p1', properties: { name: '中心点' }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
  { type: 'Feature', id: 'p2', properties: { name: '东侧点' }, geometry: { type: 'Point', coordinates: [116.440, 39.908] } },
  { type: 'Feature', id: 'p3', properties: { name: '北侧点' }, geometry: { type: 'Point', coordinates: [116.397, 39.950] } },
]};
map.addGeoJSON(fc, { id: 'lf-query', name: '查询样点', style: { circleRadius: 7, circleColor: '#2563eb' } });
${BAR}
btn('半径 5km 圆选', () => { const hits = map.queryByCircle([116.397, 39.908], 5000, { layerIds: ['lf-query'] });
  info.textContent = '圆选命中 ' + hits.length + ' 个要素'; console.log('圆选', hits); });
btn('多边形查询', () => { const hits = map.queryByPolygon('POLYGON((116.36 39.88,116.46 39.88,116.46 39.93,116.36 39.93,116.36 39.88))', { layerIds: ['lf-query'] });
  info.textContent = '多边形命中 ' + hits.length + ' 个要素'; console.log('多边形查询', hits); });
btn('生成 3km 缓冲区', () => { const g = map.buffer('POINT(116.397 39.908)', 3000);
  map.addGeoJSON(g, { id: 'lf-buf', name: '3km 缓冲区', style: { type: 'fill', fillColor: 'rgba(220,38,38,0.18)', fillOutlineColor: '#dc2626' } });
  info.textContent = '缓冲区要素：' + g.features.length; });
console.log('空间查询就绪');`,
    '点击圆选、多边形查询与缓冲区按钮，在 #r-controls 与控制台查看命中数量。'),

  C('leaflet-thematic-classify', 'leaflet-analysis', '分级填色专题图',
    '按属性值分段生成分级填色样式与图例，复用样式表达式驱动 SVG 填充。',
    ['分级填色', '图例', '表达式'],
`${BLANK_PAGE}
${STREET}
const zones = [
  { name: '低密度', pop: 120, x0: 116.28, x1: 116.34 },
  { name: '中密度', pop: 380, x0: 116.34, x1: 116.40 },
  { name: '高密度', pop: 720, x0: 116.40, x1: 116.46 },
];
const fc = { type: 'FeatureCollection', features: zones.map((z, i) => ({ type: 'Feature', id: 'z' + i, properties: z,
  geometry: { type: 'Polygon', coordinates: [[
    [z.x0, 39.84], [z.x1, 39.84], [z.x1, 39.90], [z.x0, 39.90], [z.x0, 39.84],
  ]] } })) };
map.addGeoJSON(fc, { id: 'lf-class', name: '密度分级', legend: [
  { label: '<200', color: '#93c5fd' }, { label: '200–500', color: '#f59e0b' }, { label: '>500', color: '#dc2626' }],
  style: { fillColor: ['case', ['<', ['get', 'pop'], 200], '#93c5fd', ['<', ['get', 'pop'], 500], '#f59e0b', '#dc2626'],
    fillOpacity: 0.55, fillOutlineColor: '#1e293b', lineWidth: 1.5 } });
${BAR}
info.textContent = '分级填色：蓝 <200 / 橙 200–500 / 红 >500；右侧图层面板可见图例';
console.log('分级专题图就绪');`,
    '三个面按 pop 属性自动分色，右侧图层树展开可查看分级图例。'),

  // ---------- 地图编排 ----------
  C('leaflet-compare-swipe', 'leaflet-composition', '卷帘对比（可拖轴与方向切换）',
    '两组示意要素层经独立 pane + clip-path 卷帘，支持竖向/横向与拖动分隔线。',
    ['swipeCompare', 'orientation', '可拖轴'],
`${BLANK_PAGE}
const fcA = { type: 'FeatureCollection', features: Array.from({ length: 18 }, (_, i) => ({ type: 'Feature', properties: { name: 'A-' + i }, geometry: { type: 'Point', coordinates: [116.32 + (i % 6) * 0.03, 39.87 + Math.floor(i / 6) * 0.03] } })) };
const fcB = { type: 'FeatureCollection', features: Array.from({ length: 12 }, (_, i) => ({ type: 'Feature', properties: { name: 'B-' + i }, geometry: { type: 'Point', coordinates: [116.34 + (i % 4) * 0.04, 39.89 + Math.floor(i / 4) * 0.025] } })) };
map.addGeoJSON(fcA, { id: 'lf-swipe-a', name: '示意数据', style: { circleRadius: 9, circleColor: '#2563eb' } });
map.addGeoJSON(fcB, { id: 'lf-swipe-b', name: '规划范围', style: { circleRadius: 12, circleColor: '#dc2626' } });
${BAR}
info.textContent = '拖动蓝色分隔线对比蓝色示意点与红色规划点';
let swipe = map.swipeCompare('lf-swipe-a', 'lf-swipe-b', { position: 50, labelA: '示意数据', labelB: '规划范围' });
btn('横向卷帘', () => { swipe.stop(); swipe = map.swipeCompare('lf-swipe-a', 'lf-swipe-b', { position: 50, orientation: 'horizontal', labelA: '示意数据', labelB: '规划范围' }); info.textContent = '已切换为横向卷帘'; });
btn('竖向卷帘', () => { swipe.stop(); swipe = map.swipeCompare('lf-swipe-a', 'lf-swipe-b', { position: 50, labelA: '示意数据', labelB: '规划范围' }); info.textContent = '已切换为竖向卷帘'; });
console.log('示意要素卷帘已启用');`,
    '按住中间分割线拖动，或点击按钮切换横向 / 竖向卷帘。'),

  C('leaflet-layout-diff', 'leaflet-composition', '差异高亮',
    'difference 计算两个多边形的差值区域，蓝色 A、绿色 B 与红色差异面同步上图。',
    ['difference', '差异高亮'],
`${BLANK_PAGE}
const wktA = 'POLYGON((116.36 39.89,116.40 39.89,116.40 39.93,116.36 39.93,116.36 39.89))';
const wktB = 'POLYGON((116.38 39.91,116.42 39.91,116.42 39.95,116.38 39.95,116.38 39.91))';
map.addWkt(wktA, { id: 'poly-a', name: '多边形 A', style: { fillColor: 'rgba(37,99,235,0.16)', fillOutlineColor: '#2563eb' } });
map.addWkt(wktB, { id: 'poly-b', name: '多边形 B', style: { fillColor: 'rgba(16,185,129,0.16)', fillOutlineColor: '#059669' } });
const diff = map.difference(wktA, wktB);
map.addGeoJSON(diff, { id: 'lf-diff', name: 'A 减 B 差异', style: { fillColor: 'rgba(220,38,38,0.35)', fillOutlineColor: '#dc2626', lineWidth: 2 } });
${BAR}
btn('切换差异高亮', () => { const on = map.getLayer('lf-diff').visible; map.setLayerVisible('lf-diff', !on); info.textContent = '差异高亮：' + (!on ? '显示' : '隐藏'); });
info.textContent = '红色区域为 A 减 B 的差异，要素数 ' + diff.features.length;
console.log('差异高亮要素：', diff.features.length);`,
    '红色为「多边形 A 减去多边形 B」的差异区域，点击按钮可显隐切换。'),

  C('leaflet-layout-panes', 'leaflet-composition', '多窗格分屏联动',
    '在同一页面创建两个独立 createLeafletMapPage 实例，双向同步中心与缩放。',
    ['多窗格', '视图联动'],
`${BASE}
const host = document.getElementById('map-root');
host.innerHTML = '<div style="display:flex;width:100%;height:100%"><div id="pane-a" style="flex:1"></div><div id="pane-b" style="flex:1"></div></div>';
const page = createLeafletMapPage('#pane-a', { engine: 'leaflet', preset: 'blank', view: { center: [116.397, 39.908], zoom: 11 } });
const second = createLeafletMapPage('#pane-b', { engine: 'leaflet', preset: 'blank', view: { center: [116.397, 39.908], zoom: 11 } });
setPage(page);
page.map.addWkt('POLYGON((116.36 39.88,116.44 39.88,116.44 39.94,116.36 39.94,116.36 39.88))', { id: 'a-zone', style: { fillColor: 'rgba(37,99,235,0.2)', fillOutlineColor: '#2563eb' } });
second.map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'b-street', basemap: true });
let syncing = false;
const link = (src, dst) => src.on('moveend', () => { if (syncing) return; syncing = true;
  dst.flyTo(src.getViewState().center, { zoom: src.getZoom() }); syncing = false; });
link(page.map, second.map); link(second.map, page.map);
${BAR}
info.textContent = '左右两窗格双向联动中心与缩放';
console.log('双窗格联动就绪');`,
    '拖动或缩放任一窗格，另一窗格同步跟随；左窗格叠加蓝色范围面，右窗格为街道底图。'),

  C('leaflet-layout-inset', 'leaflet-composition', '画中画跟随主图',
    '在页面右上角挂载第二个 Leaflet 画布作为画中画，随主图视野同步并标出主图范围。',
    ['画中画', '视图同步'],
`${BASE}
const host = document.getElementById('map-root');
const insetHost = document.createElement('div');
insetHost.style.cssText = 'position:absolute;right:66px;bottom:52px;width:210px;height:150px;z-index:25;border:2px solid #2563eb;border-radius:8px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,.25)';
const mainHost = document.createElement('div');
mainHost.style.cssText = 'position:absolute;inset:0;';
host.append(mainHost, insetHost);
const page = createLeafletMapPage(mainHost, { engine: 'leaflet', preset: 'blank', view: { center: [116.397, 39.908], zoom: 12 }, toolbar: { position: 'top-right', items: ['zoom-in', 'zoom-out', 'reset-view'] } });
setPage(page);
const mini = createLeafletMapPage(insetHost, { engine: 'leaflet', preset: 'blank', view: { center: [116.397, 39.908], zoom: 9 }, toolbar: { items: [] }, statusbar: { visible: false }, basemapSwitch: false });
page.map.on('moveend', () => mini.map.flyTo(page.map.getViewState().center, { zoom: Math.max(4, page.map.getZoom() - 3) }));
page.map.addWkt('POLYGON((116.36 39.88,116.44 39.88,116.44 39.94,116.36 39.94,116.36 39.88))', { id: 'main-zone', style: { fillColor: 'rgba(37,99,235,0.2)', fillOutlineColor: '#2563eb' } });
mini.map.addWkt('POLYGON((116.36 39.88,116.44 39.88,116.44 39.94,116.36 39.94,116.36 39.88))', { id: 'mini-zone', style: { fillColor: 'rgba(220,38,38,0.2)', fillOutlineColor: '#dc2626' } });
console.log('画中画跟随就绪');`,
    '平移或缩放主图，右下角画中画自动跟随并缩三级显示周边范围。'),

  // ---------- 视图与导出 ----------
  C('leaflet-frames-export', 'leaflet-time-view', '逐帧导出与状态序列化',
    '沿固定视角序列逐帧 exportImage 生成缩略图，并用 serializeState / restoreState 完整往返。',
    ['exportImage', 'serializeState', 'restoreState'],
`${BLANK_PAGE}
${STREET}
map.addWkt('POLYGON((116.36 39.88,116.44 39.88,116.44 39.94,116.36 39.94,116.36 39.88))', { id: 'frame-zone', style: { fillColor: 'rgba(37,99,235,0.2)', fillOutlineColor: '#2563eb' } });
${BAR}
const frames = [[116.37, 39.90], [116.40, 39.91], [116.43, 39.92]];
let snap = null;
btn('保存状态', () => { snap = map.serializeState(); info.textContent = '已保存：zoom=' + snap.zoom + '，中心=' + snap.center.join(','); });
btn('恢复状态', () => { if (snap) { map.restoreState(snap); info.textContent = '已恢复到保存的视图'; } });
const showThumb = (blob, title) => { const url = URL.createObjectURL(blob);
  const img = document.createElement('img'); img.src = url; img.title = title;
  img.style.cssText = 'width:120px;height:80px;object-fit:cover;border:1px solid #38bdf8;display:block;margin-top:4px;';
  bar.querySelectorAll('img').forEach((el) => el.remove()); bar.appendChild(img); };
btn('导出当前帧', async () => { info.textContent = '正在导出当前帧…';
  const blob = await map.exportImage({ scale: 1.5, autoDownload: false });
  showThumb(blob, '当前帧'); info.textContent = '当前帧 PNG ' + Math.round(blob.size / 1024) + ' KB'; console.log('导出帧', blob.size); });
btn('逐帧导出 3 帧', async () => { bar.querySelectorAll('img').forEach((el) => el.remove());
  for (let i = 0; i < frames.length; i++) {
    map.flyTo(frames[i], { zoom: 12, animate: false });
    const b = await map.exportImage({ scale: 1, autoDownload: false });
    const url = URL.createObjectURL(b); const img = document.createElement('img'); img.src = url; img.title = '帧 ' + (i + 1);
    img.style.cssText = 'width:80px;height:54px;object-fit:cover;border:1px solid #38bdf8;display:inline-block;margin:4px 2px 0 0;';
    bar.appendChild(img); console.log('帧 ' + (i + 1), b.size); }
  info.textContent = '已生成 3 帧 PNG'; });
console.log('逐帧导出与状态序列化就绪');`,
    '先保存状态，再逐帧导出；点击「恢复状态」可回到保存时的中心与缩放。'),

  C('leaflet-trajectory', 'leaflet-time-view', '轨迹回放',
    '沿 GeoJSON 线按弧长连续插值移动当前位置标记，支持播放 / 暂停与复位。',
    ['轨迹回放', '插值移动', 'divIcon'],
`${BLANK_PAGE}
${STREET}
const coords = [[116.30,39.90],[116.33,39.91],[116.36,39.90],[116.39,39.92],[116.42,39.91],[116.45,39.93]];
map.addGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: '轨迹' }, geometry: { type: 'LineString', coordinates: coords } }] },
  { id: 'lf-track', name: '轨迹线', style: { type: 'line', lineColor: '#2563eb', lineWidth: 3 } });
const segLen = coords.slice(1).map((p, i) => map.getWktLength('LINESTRING(' + coords[i].join(' ') + ',' + p.join(' ') + ')'));
const totalLen = segLen.reduce((a, b) => a + b, 0);
const pointAt = (t) => { let d = t * totalLen;
  for (let i = 0; i < segLen.length; i++) {
    if (d <= segLen[i] || i === segLen.length - 1) {
      const k = segLen[i] ? Math.max(0, Math.min(1, d / segLen[i])) : 0;
      return [coords[i][0] + (coords[i + 1][0] - coords[i][0]) * k, coords[i][1] + (coords[i + 1][1] - coords[i][1]) * k];
    }
    d -= segLen[i];
  }
  return coords[coords.length - 1]; };
let progress = 0; let raf = null; let last = 0;
const mark = map.addLabel('POINT(116.30 39.90)', '●');
${BAR}
const show = () => { const ll = pointAt(progress); mark.setLatLng([ll[1], ll[0]]);
  info.textContent = '轨迹进度 ' + Math.round(progress * 100) + '% · ' + ll[0].toFixed(4) + ', ' + ll[1].toFixed(4); };
const step = (now) => { if (raf === null) return; const dt = last ? Math.min(100, now - last) : 0; last = now;
  progress = (progress + dt / 6000) % 1; show(); raf = requestAnimationFrame(step); };
btn('播放 / 暂停', () => { if (raf !== null) { cancelAnimationFrame(raf); raf = null; info.textContent = '已暂停'; }
  else { last = 0; raf = requestAnimationFrame(step); info.textContent = '播放中'; } });
btn('复位', () => { progress = 0; show(); });
show(); console.log('轨迹回放就绪');`,
    '点击「播放 / 暂停」沿蓝色轨迹平滑移动红色标记，可随时复位。'),

  C('leaflet-timeline-filter', 'leaflet-time-view', '时间轴与图层要素联动',
    '以日期时间轴按属性过滤要素，模拟 createTimeline + bindTimelineToLayers 的交互效果。',
    ['时间过滤', 'setLayerFilter'],
`${BLANK_PAGE}
${STREET}
const days = ['2024-01-01','2024-01-02','2024-01-03','2024-01-04'];
const fc = { type: 'FeatureCollection', features: days.flatMap((d, di) => [0,1,2].map((k) => ({
  type: 'Feature', id: d + '-' + k, properties: { day: d, name: d + ' #' + k },
  geometry: { type: 'Point', coordinates: [116.34 + k * 0.05 + di * 0.01, 39.89 + di * 0.015] },
}))) };
map.addGeoJSON(fc, { id: 'lf-tl', name: '按日要素', style: { circleRadius: 8, circleColor: '#8b5cf6' } });
${BAR}
let di = 0;
const apply = () => { map.setLayerFilter('lf-tl', ['==', ['get', 'day'], days[di]]); info.textContent = '当前时间片：' + days[di] + '（3 个要素）'; };
btn('下一时间片', () => { di = (di + 1) % days.length; apply(); });
btn('全部时间', () => { map.setLayerFilter('lf-tl', null); info.textContent = '显示所有日期要素'; });
apply(); console.log('时间过滤就绪');`,
    '点击「下一时间片」按 day 属性过滤图层，观察要素随时间切换。'),

  C('leaflet-map-composer', 'leaflet-time-view', '在线制图出图与 PDF',
    '切换 A4 / A3 幅面并导出高 DPI PNG 或 PDF，复用 Canvas + SVG 合成渲染。',
    ['exportImage', 'exportPdf', '幅面'],
`${BLANK_PAGE}
${STREET}
map.addWkt('POLYGON((116.35 39.88,116.44 39.88,116.44 39.94,116.35 39.94,116.35 39.88))', { id: 'sheet-zone', name: '制图范围', style: { fillColor: 'rgba(37,99,235,0.2)', fillOutlineColor: '#1d4ed8', lineWidth: 2 } });
${BAR}
let dpi = 96;
btn('切换 96 / 192 DPI', () => { dpi = dpi === 96 ? 192 : 96; info.textContent = '当前出图 DPI：' + dpi; });
btn('导出 PNG', async () => { const b = await map.exportImage({ dpi, autoDownload: false }); info.textContent = dpi + ' DPI PNG ' + Math.round(b.size / 1024) + ' KB'; });
btn('导出 PDF', async () => { const b = await map.exportPdf({ dpi, autoDownload: false }); info.textContent = 'PDF ' + Math.round(b.size / 1024) + ' KB'; });
info.textContent = '当前出图 DPI：' + dpi;
console.log('在线制图出图就绪');`,
    '切换 DPI 后分别导出 PNG 与 PDF，可在控制台查看生成文件大小。'),

  // ---------- 公开 OGC 服务 ----------
  C('leaflet-service-public-wfs', 'leaflet-services', '天地图公开 WFS（无需 key）',
    'WFS 2.0 GeoJSON 直接加载 TDTService:LRDL 公路要素，bbox 自动带 epsg:4326。',
    ['WFS 2.0', '公开服务', '无需 key'],
`${BLANK_PAGE}
const url = 'https://gisserver.tianditu.gov.cn/TDTService/wfs';
map.addWfs(url, 'TDTService:LRDL', {
  id: 'pub-lrdl', name: '天地图公开 · 公路 LRDL', version: '2.0.0', count: 40,
  style: { type: 'line', lineColor: '#dc2626', lineWidth: 2.2 },
});
${BAR}
info.textContent = '正在加载天地图公开 WFS 公路数据…';
map.on('layer:change', (e) => { if (e.id === 'pub-lrdl' && e.action === 'ready') {
  info.textContent = '公开 WFS 公路已上图：' + map.getAllLayers().find((r) => r.id === 'pub-lrdl').features.length + ' 个要素';
} });
console.log('天地图公开 WFS 已发起');`,
    '无需 key 加载国家基础地理信息中心公开 WFS 2.0 公路要素。'),

  C('leaflet-service-eox-wmts', 'leaflet-services', 'EOX WMTS Capabilities 测试',
    '解析 EOX 公开 WMTS Capabilities，按 REST 模板加载 s2cloudless 图层。',
    ['WMTS 1.0.0', 'EOX', 'Capabilities'],
`${BLANK_PAGE}
const capUrl = 'https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml';
${BAR}
info.textContent = '获取 EOX WMTS Capabilities…';
try {
  const cap = await Promise.race([
    map.getWmtsCapabilities(capUrl),
    new Promise((_, rej) => setTimeout(() => rej(new Error('Capabilities 超时')), 9000)),
  ]);
  console.log('EOX Capabilities：', cap.serviceTitle, '共', cap.layers.length, '个图层');
  const target = cap.layers.find((l) => l.identifier === 's2cloudless-2020_3857') || cap.layers[0];
  if (target) {
    await map.addWmtsFromCapabilities(capUrl, target.identifier, { id: 'eox-wmts', name: 'EOX · ' + target.identifier, capabilities: cap, zIndex: 1 });
    info.textContent = 'EOX 共 ' + cap.layers.length + ' 层，已加载：' + target.identifier;
  }
} catch (err) {
  info.textContent = 'Capabilities 获取失败：' + String(err);
  console.log('Capabilities 获取失败：', String(err));
}`,
    '仅本地协议联调使用，不用于对外发布底图；需遵守 EOX 署名与非商业许可。'),

  C('leaflet-service-arcgis', 'leaflet-services', 'ArcGIS WMS + WFS 测试',
    'WMS 1.3.0 GetMap 与 WFS 1.1.0 GML3.1.1 城市点要素解析。',
    ['WMS 1.3.0', 'WFS 1.1.0', 'GML3.1.1'],
`${BLANK_PAGE}
const wms = 'https://sampleserver6.arcgisonline.com/arcgis/services/SampleWorldCities/MapServer/WMSServer';
const wfs = 'https://sampleserver6.arcgisonline.com/arcgis/services/SampleWorldCities/MapServer/WFSServer';
map.addWms(wms, { LAYERS: '0,2', FORMAT: 'image/png', TRANSPARENT: true, VERSION: '1.1.1' },
  { id: 'arc-wms', name: 'ArcGIS WMS · World Cities', zIndex: 1 });
map.addWfs(wfs, 'esri:Cities', {
  id: 'arc-wfs', name: 'ArcGIS WFS · esri:Cities (GML3.1.1)',
  version: '1.1.0', outputFormat: 'text/xml; subtype=gml/3.1.1',
  featureNS: 'http://www.esri.com', maxFeatures: 30,
  style: { circleColor: '#f97316', circleRadius: 6, circleStrokeColor: '#fff', circleStrokeWidth: 1.5 },
});
${BAR}
info.textContent = 'ArcGIS WMS 与 WFS 1.1.0 GML3.1.1 加载中…';
btn('全球城市视图', () => { map.flyTo([20, 10], { zoom: 3 }); info.textContent = 'WMS 蓝色圆点为全球城市，橙色点为 WFS 要素'; });
console.log('ArcGIS WMS + WFS 已发起');`,
    'WFS 使用 1.1.0 + GML3.1.1 + featureNS，返回的 GML 要素由 Leaflet 协议解析器转为 GeoJSON。'),

  C('leaflet-service-ogc-batch', 'leaflet-services', 'OGC API / TMS / TileJSON / CSW / WPS',
    'addServiceBatch 并发调度 5 项服务，单选切换并展示 CSW 目录与 WPS 执行结果。',
    ['addServiceBatch', 'CSW', 'WPS'],
`${BLANK_PAGE}
const services = [
  { id: 'tms', label: 'TMS 瓦片', method: 'addTms', args: ['/mock-ogc/tiles/{z}/{-y}/{x}.png'], layerId: 'demo-tms' },
  { id: 'tilejson', label: 'TileJSON', method: 'addTileJson', args: ['/mock-ogc/tilejson.json'], layerId: 'demo-tilejson' },
  { id: 'ogc-features', label: 'OGC API Features', method: 'addOgcApiFeatures', args: ['/mock-ogc/ogc', 'places'], layerId: 'demo-ogc-features' },
  { id: 'ogc-tiles', label: 'OGC API Tiles', method: 'addOgcApiTiles', args: ['/mock-ogc/ogc'], layerId: 'demo-ogc-tiles' },
  { id: 'ogc-maps', label: 'OGC API Maps', method: 'addOgcApiMaps', args: ['/mock-ogc/ogc'], layerId: 'demo-ogc-maps' },
];
const batch = await map.addServiceBatch(services.map((s) => ({
  method: s.method, args: s.args, opts: { id: s.layerId, visible: false }, id: s.id,
})), { concurrency: 3 });
const csw = await map.addCsw('/mock-ogc/csw', { q: '北京' });
const wps = map.addWps('/mock-ogc/wps', 'buffer');
const wpsResult = await wps.getResult();
${BAR}
const buttons = services.map((s, i) => {
  const b = btn(s.label, () => select(i)); return b;
});
function select(i) {
  services.forEach((s, j) => map.setLayerVisible(s.layerId, j === i));
  buttons.forEach((b, j) => b.classList.toggle('active', j === i));
  info.textContent = '当前：' + services[i].label + ' · 批量 ' + batch.succeeded.length + '/' + batch.total +
    ' · CSW ' + csw.total + ' 条 · WPS ' + wps.status();
  console.log('当前服务：', services[i].label, '批量：', batch.succeeded.length + '/' + batch.total, 'CSW：', csw.total, 'WPS：', wps.status());
}
select(0);`,
    '左上角逐个切换 TMS / TileJSON / OGC API Features / Tiles / Maps；控制台输出批量结果、CSW 与 WPS 状态。'),

  C('leaflet-service-wms-xyz', 'leaflet-services', 'WMS 与 XYZ 公开瓦片',
    '叠加公开 WMS 1.3.0 与 XYZ 栅格瓦片，统一使用独立 pane 与透明度控制。',
    ['addWms', 'addXyz', '瓦片'],
`${BLANK_PAGE}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
  { id: 'lf-xyz', name: 'ArcGIS 街道 XYZ', basemap: true });
const wms = 'https://sampleserver6.arcgisonline.com/arcgis/services/SampleWorldCities/MapServer/WMSServer';
map.addWms(wms, { LAYERS: '0', FORMAT: 'image/png', TRANSPARENT: true, VERSION: '1.3.0' },
  { id: 'lf-wms', name: 'ArcGIS WMS · World Cities', opacity: 0.85 });
${BAR}
info.textContent = 'XYZ 街道底图 + WMS 1.3.0 叠加';
btn('切换 WMS 显隐', () => { const on = map.getLayer('lf-wms').visible; map.setLayerVisible('lf-wms', !on); info.textContent = 'WMS：' + (!on ? '显示' : '隐藏'); });
console.log('WMS / XYZ 瓦片就绪');`,
    '点击左上角按钮切换 WMS 叠加层显隐，观察与 XYZ 底图的叠合效果。'),

  // ---------- 效果与交互扩展 ----------
  C('leaflet-effects-sprite', 'leaflet-effects', '图标精灵与渐变标注',
    '通过 map.sprites.register 注册内联 SVG 渐变精灵，样式以 sprite:// 引用并渲染为真实图标。',
    ['sprites.register', 'sprite://', '渐变标注'],
`${BLANK_PAGE}
${STREET}
const svgPin = (top, bottom) => '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="34" viewBox="0 0 26 34">' +
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + top + '"/>' +
  '<stop offset="1" stop-color="' + bottom + '"/></linearGradient></defs>' +
  '<path d="M13 1C6.4 1 1 6.4 1 13c0 8.6 12 20 12 20s12-11.4 12-20C25 6.4 19.6 1 13 1z" ' +
  'fill="url(#g)" stroke="#fff" stroke-width="2"/><circle cx="13" cy="13" r="4.2" fill="#fff"/></svg>';
map.sprites.register('pin-gradient', { svg: svgPin('#38bdf8', '#1d4ed8') });
map.sprites.register('pin-warm', { svg: svgPin('#fbbf24', '#dc2626') });
const pts = [[116.37,39.90],[116.40,39.92],[116.43,39.90]];
map.addGeoJSON({ type: 'FeatureCollection', features: pts.map((c, i) => ({
  type: 'Feature', properties: { name: '精灵点 ' + (i + 1) }, geometry: { type: 'Point', coordinates: c },
})) }, { id: 'lf-sprite', name: '渐变精灵标注',
  style: (f) => ({ iconImage: 'sprite://' + (f.properties.name === '精灵点 2' ? 'pin-warm' : 'pin-gradient'), iconSize: 26, iconAnchor: 'bottom' }) });
${BAR}
info.textContent = '2 个 SVG 渐变精灵已注册并按要素上图';
console.log('图标精灵标注就绪');`,
    '精灵由 map.sprites.register 注册为内联 SVG 渐变图标，样式通过 sprite:// 引用。'),

  C('leaflet-effects-animation', 'leaflet-effects', '流动线与脉冲点动效',
    '以 SVG stroke-dashoffset 动画与半径扩散脉冲环实现流动线与脉冲点，支持暂停 / 恢复。',
    ['addFlowLine', 'addPulsePoint', 'pauseEffect'],
`${BLANK_PAGE}
${STREET}
const flow = map.addFlowLine('LINESTRING(116.34 39.89,116.40 39.91,116.46 39.90)',
  { id: 'lf-flow', color: '#2563eb', width: 3, speed: 45 });
const pulse = map.addPulsePoint(116.40, 39.91,
  { id: 'lf-pulse', color: '#dc2626', centerRadius: 6, maxRadius: 34 });
${BAR}
info.textContent = '蓝色流动线与红色脉冲点持续播放';
let paused = false;
btn('暂停 / 恢复', () => {
  paused = !paused;
  if (paused) { flow.pause(); pulse.pause(); } else { flow.resume(); pulse.resume(); }
  info.textContent = paused ? '动效已暂停' : '动效播放中'; });
console.log('动效就绪');`,
    '虚线沿路径持续流动、中心点红色脉冲扩散；点击按钮可暂停或恢复动画。'),

  C('leaflet-draw-marker', 'leaflet-extensions', '交互绘制标绘（点 / 线 / 面 / 圆 / 矩形）',
    'draw 显示 mousemove 实时草图与顶点，支持 5 种类型、撤销、清空与 WKT 导出。',
    ['draw', '实时预览', 'undo', 'toWkt'],
`${BLANK_PAGE}
${STREET}
${BAR}
const types = ['point','line','polygon','circle','rectangle'];
const labels = { point:'点标绘', line:'线标绘', polygon:'面标绘', circle:'圆标绘', rectangle:'矩形标绘' };
let current = 'point';
const style = (f) => { const t = f.geometry && f.geometry.type;
  if (t === 'Point') return { circleRadius: 7, circleColor: '#ea580c', circleStrokeColor: '#fff', circleStrokeWidth: 2 };
  if (t === 'LineString') return { type: 'line', lineColor: '#ea580c', lineWidth: 2.5 };
  return { type: 'fill', fillColor: 'rgba(249,115,22,0.25)', fillOutlineColor: '#ea580c', lineWidth: 2.5 };
};
const handle = map.draw({ id: 'demo-sketch', name: '绘制标绘', type: current, style,
  onDraw: (feature, wkt) => { info.textContent = '已绘制 ' + labels[current] + '：' + wkt.slice(0, 96) + '…'; console.log('绘制完成', feature.geometry.type, wkt); } });
const buttons = types.map((t) => btn(labels[t], () => { current = t; handle.setType(t); sync(); }));
btn('撤销', () => { handle.undo(); sync(); });
btn('清空', () => { handle.clear(); sync(); });
btn('导出 WKT', () => { const list = handle.toWkt(); info.textContent = 'WKT 共 ' + list.length + ' 个：' + (list[0] || '尚未绘制').slice(0, 80); console.log('WKT', list); });
function sync() { buttons.forEach((b, i) => b.classList.toggle('active', types[i] === current));
  info.textContent = '当前模式：' + labels[current] + '（在地图上点击绘制，线/面双击结束，圆/矩形点击两点）· 已绘 ' + handle.getFeatures().length + ' 个'; }
sync();`,
    '切换绘制类型后在地图点击并移动鼠标，可看到虚线草图与顶点实时跟随；圆与矩形点击两点完成。'),

  C('leaflet-wkt-quickview', 'leaflet-effects', 'WKT 卫星快视图贴图',
    '以 WKT 多边形为裁切蒙版叠加底图瓦片，形成指定范围的快视图效果并可调整裁切显隐。',
    ['WKT', '快视图', 'clip-path'],
`${BLANK_PAGE}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'qv-street', basemap: true });
const wkt = 'POLYGON((116.36 39.88,116.44 39.88,116.44 39.94,116.36 39.94,116.36 39.88))';
map.addWkt(wkt, { id: 'qv-mask', name: '快视范围', style: { fillColor: 'rgba(37,99,235,0.12)', fillOutlineColor: '#2563eb', lineWidth: 2 } });
${BAR}
info.textContent = '蓝色范围为 WKT 快视裁切区';
btn('裁切至 WKT 范围', () => { const pane = map.map.getPane(map.getLayer('qv-street').pane);
  pane.style.clipPath = 'polygon(26% 20%, 74% 20%, 74% 78%, 26% 78%, 26% 20%)'; info.textContent = '底图已按 WKT 范围裁切'; });
btn('恢复全图', () => { const pane = map.map.getPane(map.getLayer('qv-street').pane); pane.style.clipPath = ''; info.textContent = '已恢复全图显示'; });
console.log('WKT 快视图就绪');`,
    '点击「裁切至 WKT 范围」将底图 pane 裁剪到蓝色多边形范围，再点击恢复全图。'),

  C('leaflet-analysis-nearest', 'leaflet-analysis', '最近点与缓冲区组合分析',
    'nearestPoint 求最近样点并连线，结合 buffer 生成服务半径范围。',
    ['nearestPoint', 'buffer'],
`${BLANK_PAGE}
${STREET}
const pts = [[116.32,39.89],[116.38,39.94],[116.44,39.90],[116.49,39.95]];
map.addGeoJSON({ type: 'FeatureCollection', features: pts.map((p, i) => ({ type: 'Feature', id: 'n' + i,
  properties: { name: '设施 ' + (i + 1) }, geometry: { type: 'Point', coordinates: p } })) },
  { id: 'lf-facilities', name: '设施点', style: { circleRadius: 8, circleColor: '#059669' } });
${BAR}
const origin = 'POINT(116.397 39.908)';
const near = map.nearestPoint(origin, map.getLayer('lf-facilities').features);
btn('最近设施', () => { const r = map.nearestPoint(origin, map.getLayer('lf-facilities').features);
  info.textContent = r ? '最近：' + r.feature.properties.name + '，距离 ' + Math.round(r.distance) + ' m' : '未找到';
  console.log('最近点', r); });
btn('1.5km 服务半径', () => { const g = map.buffer(origin, 1500);
  map.addGeoJSON(g, { id: 'lf-radius', name: '服务半径', style: { fillColor: 'rgba(220,38,38,0.18)', fillOutlineColor: '#dc2626' } });
  info.textContent = '服务半径已上图'; });
info.textContent = near ? '最近：' + near.feature.properties.name + '，距离 ' + Math.round(near.distance) + ' m' : '分析中';
console.log('最近点分析就绪');`,
    '点击「最近设施」输出距离，点击「1.5km 服务半径」叠加红色缓冲面。'),

  C('leaflet-analysis-boolean', 'leaflet-analysis', '布尔运算 union / intersect / clip',
    'union 合并、intersect 求交、clip 裁剪三个多边形，结果实时上图并输出要素数。',
    ['union', 'intersect', 'clip'],
`${BLANK_PAGE}
const a = 'POLYGON((116.34 39.88,116.40 39.88,116.40 39.94,116.34 39.94,116.34 39.88))';
const b = 'POLYGON((116.38 39.90,116.44 39.90,116.44 39.96,116.38 39.96,116.38 39.90))';
map.addWkt(a, { id: 'bool-a', name: '多边形 A', style: { fillColor: 'rgba(37,99,235,0.14)', fillOutlineColor: '#2563eb' } });
map.addWkt(b, { id: 'bool-b', name: '多边形 B', style: { fillColor: 'rgba(16,185,129,0.14)', fillOutlineColor: '#059669' } });
${BAR}
const show = (name, fc, color) => { if (map.getLayer('bool-out')) map.removeLayer('bool-out');
  map.addGeoJSON(fc, { id: 'bool-out', name, style: { fillColor: color, fillOutlineColor: '#dc2626', lineWidth: 2 } });
  info.textContent = name + '：' + fc.features.length + ' 个要素'; console.log(name, fc); };
btn('union 合并', () => show('union 合并', map.union(a, b), 'rgba(220,38,38,0.24)'));
btn('intersect 求交', () => show('intersect 求交', map.intersect(a, b), 'rgba(220,38,38,0.35)'));
btn('clip 裁剪', () => show('clip 裁剪', map.clip(a, b), 'rgba(220,38,38,0.35)'));
info.textContent = '点击按钮切换布尔运算结果';
console.log('布尔运算就绪');`,
    '分别执行 union、intersect 与 clip，红色区域即运算结果，右侧图层面板同步反映。'),

  C('leaflet-layer-legend-control', 'leaflet-layers', '图例、缩放区间与图层锁定',
    'setLayerMinMaxZoom / lockLayer / unlockLayer 与 legend 联动，按缩放自动显隐并防止误操作。',
    ['setLayerMinMaxZoom', 'lockLayer', 'legend'],
`${BLANK_PAGE}
${STREET}
map.addWkt('POLYGON((116.36 39.88,116.44 39.88,116.44 39.94,116.36 39.94,116.36 39.88))',
  { id: 'lg-zone', name: '规划范围', minZoom: 11, maxZoom: 15, locked: true,
    legend: [{ label: '规划范围', color: '#2563eb' }],
    style: { fillColor: 'rgba(37,99,235,0.2)', fillOutlineColor: '#2563eb' } });
${BAR}
btn('缩放到 10（隐藏）', () => { map.map.setZoom(10); info.textContent = 'zoom 10：规划范围因 minZoom=11 隐藏'; });
btn('缩放到 12（显示）', () => { map.map.setZoom(12); info.textContent = 'zoom 12：规划范围显示且已锁定'; });
btn('解锁 / 锁定', () => { const r = map.getLayer('lg-zone'); if (r.locked) map.unlockLayer('lg-zone'); else map.lockLayer('lg-zone');
  info.textContent = '图层状态：' + (map.getLayer('lg-zone').locked ? '已锁定' : '已解锁'); });
console.log('图例与缩放区间控制就绪');`,
    '切换缩放观察图层按 minZoom/maxZoom 自动显隐；锁定状态可在图层树中查看。'),

  C('leaflet-view-history', 'leaflet-time-view', '视图历史与书签定位',
    'addBookmark / gotoBookmark 保存当前视角，配合 viewchange 事件记录视图历史并回退。',
    ['addBookmark', 'gotoBookmark', '视图历史'],
`${BLANK_PAGE}
${STREET}
${BAR}
const history = [];
map.on('zoomend', () => { const s = map.getViewState(); history.push(s.center.map((n) => +n.toFixed(4)).concat(s.zoom)); });
btn('定位清华园并存书签', () => { map.flyTo([116.326, 39.999], { zoom: 14, animate: false });
  map.addBookmark('清华园'); info.textContent = '已保存书签「清华园」· 历史 ' + history.length + ' 条'; });
btn('定位国贸并存书签', () => { map.flyTo([116.461, 39.909], { zoom: 14, animate: false });
  map.addBookmark('国贸'); info.textContent = '已保存书签「国贸」· 历史 ' + history.length + ' 条'; });
btn('跳转到清华园', () => { map.gotoBookmark('清华园'); info.textContent = '已跳转到书签「清华园」'; });
btn('回退上一步', () => { if (history.length > 1) { const p = history[history.length - 2]; history.pop();
  map.flyTo([p[0], p[1]], { zoom: p[2] }); info.textContent = '回退到 ' + p.join(','); } });
info.textContent = '点击按钮保存书签与回退视图';
console.log('视图历史与书签就绪');`,
    '保存两个书签后可在其间跳转，或按视图历史逐步回退。'),

  C('leaflet-overlay-three-deck', 'leaflet-extensions', 'Three.js / deck.gl 透明叠加与视图同步',
    '按需加载 webgis-sdk/three：透明 WebGL 画布叠加在 Leaflet 二维地图上，Three.js ENU 场景与 deck.gl MapView 随视图同步。',
    ['Three.js', 'deck.gl', '视图同步', '透明叠加'],
`${BASE}
await loadThree();
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.413, 39.910], zoom: 13 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
${STREET}
${BAR}
const SITES = [
  { name: '金融街', lng: 116.365, lat: 39.915, h: 2100, color: '#a855f7', rgb: [168, 85, 247, 235] },
  { name: '天安门', lng: 116.397, lat: 39.908, h: 1800, color: '#f97316', rgb: [249, 115, 22, 235] },
  { name: '国贸', lng: 116.461, lat: 39.909, h: 2600, color: '#0ea5e9', rgb: [14, 165, 233, 235] },
];
await map.initThreeScene({ id: 'lf-three', transparent: true, autoSync: true });
for (const s of SITES) {
  // 高对比实体柱 + 白色外框，在街道底图上仍能清晰读出体量与高度
  const body = await map.addThreePrimitive([s.lng, s.lat, 0], {
    id: 'lf-three-body-' + s.name, shape: 'box', size: [420, s.h, 420], color: s.color, opacity: 0.82,
  });
  body.object.position.y = s.h / 2;
  const outline = await map.addThreePrimitive([s.lng, s.lat, 0], {
    id: 'lf-three-wire-' + s.name, shape: 'box', size: [440, s.h + 40, 440], color: '#ffffff', opacity: 0.95, wireframe: true,
  });
  outline.object.position.y = (s.h + 40) / 2;
}
await map.addTubeFlow('LINESTRING(116.365 39.915, 116.397 39.908, 116.461 39.909)', {
  id: 'lf-three-tube', color: '#f8fafc', altitude: 160, radius: 44, opacity: 0.8, speed: 0.7,
});
await map.initDeckLayer({ id: 'lf-deck', pointerEvents: 'none' });
// 地面光环与核心节点，锚定 Three.js 立体地标的落点
await map.addScatterplotLayer(SITES.map((s) => ({ position: [s.lng, s.lat], rgb: s.rgb })), {
  id: 'lf-deck-halo', getColor: (d) => [d.rgb[0], d.rgb[1], d.rgb[2], 75], getSize: 34, stroked: true, opacity: 0.85,
});
await map.addScatterplotLayer(SITES.map((s) => ({ position: [s.lng, s.lat] })), {
  id: 'lf-deck-nodes', getColor: [255, 255, 255, 245], getSize: 8, opacity: 1,
});
await map.addArcLayer([
  { source: [116.365, 39.915], target: [116.397, 39.908], rgb: SITES[0].rgb },
  { source: [116.397, 39.908], target: [116.461, 39.909], rgb: SITES[2].rgb },
  { source: [116.365, 39.915], target: [116.461, 39.909], rgb: [250, 204, 21, 235] },
], { id: 'lf-deck-arc', getColor: (d) => d.rgb, getTargetColor: (d) => [255, 255, 255, 235], getSize: 7 });
const legend = document.createElement('div');
legend.style.cssText = 'padding:4px 8px;background:#0f172add;color:#fff;font-size:12px;margin-bottom:4px;line-height:1.6;';
legend.innerHTML = SITES.map((s) => '<span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:' + s.color + ';margin-right:5px;"></span>' + s.name + ' ' + s.h + 'm').join('<br/>');
bar.appendChild(legend);
btn('放大视图', () => map.flyTo([116.413, 39.910], { zoom: 14 }));
btn('缩小视图', () => map.flyTo([116.413, 39.910], { zoom: 11 }));
btn('释放叠加', () => { map.disposeDeckLayer(); map.disposeThreeScene(); info.textContent = 'Three.js / deck.gl 叠加已释放'; });
info.textContent = 'Three.js 立体地标与管道流 + deck.gl 光环、弧线已透明叠加';
console.log('Leaflet Three.js / deck.gl 叠加就绪');`,
    '平移缩放地图观察 Three.js 立体地标、管道流与 deck.gl 弧线同步跟随；可一键释放叠加层。'),

  // ---------- ECharts 联动 ----------
  C('leaflet-echarts-scatter', 'leaflet-echarts', 'ECharts · 涟漪散点与地图联动',
    '注册 wgsGeo 自定义地理坐标系，ECharts effectScatter 随 Leaflet 平移缩放实时重投影。',
    ['ECharts', 'effectScatter', 'wgsGeo'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [121.6, 30.6], zoom: 6 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
${STREET}
const echarts = await loadEcharts();
const PORTS = [
  ['上海',121.49,31.23,4915],['宁波',121.55,29.87,3530],['青岛',120.38,36.07,2570],
  ['舟山',122.21,30.02,2150],['连云港',119.22,34.60,1620],['南通',120.89,31.98,1180],
  ['厦门',118.09,24.48,1250],['福州',119.30,26.08,980],['台州',121.42,28.66,860],
  ['南京',118.80,32.06,740],
];
const sum = PORTS.reduce((s, c) => s + c[3], 0);
${BAR}
let color = '#f59e0b';
const makeOption = (c) => ({
  title: { text: '华东沿海港口集装箱吞吐 · ECharts 联动（演示数据）', left: 'center', top: 10,
    backgroundColor: 'rgba(15,23,42,0.82)', padding: [6, 12], borderRadius: 4,
    textStyle: { color: '#ffffff', fontSize: 13, fontWeight: 600 } },
  tooltip: { trigger: 'item', formatter: (p) => p.name + '<br/>吞吐：' + p.value[2] + ' 万 TEU' },
  series: [{ type: 'effectScatter', coordinateSystem: 'wgsGeo',
    data: PORTS.map(([name, lon, lat, value]) => ({ name, value: [lon, lat, value] })),
    symbolSize: (v) => Math.max(10, Math.min(44, (v[2] / sum) * 320)),
    showEffectOn: 'render', rippleEffect: { brushType: 'stroke', scale: 2.4 },
    itemStyle: { color: c, shadowBlur: 10, shadowColor: c },
    label: { show: true, formatter: '{b}', position: 'right', color: '#fff', fontSize: 11,
      backgroundColor: 'rgba(15,23,42,0.86)', padding: [2, 5], borderRadius: 3 },
  }],
});
const layer = await map.addEchartsLayer(makeOption(color), { echarts, id: 'lf-echarts-ports' });
btn('切换配色', () => { color = color === '#f59e0b' ? '#38bdf8' : '#f59e0b';
  layer.setOption(makeOption(color)); info.textContent = '已切换散点配色为 ' + color; });
btn('移除 / 重建', () => { if (map.removeEchartsLayer('lf-echarts-ports')) info.textContent = '图表已移除';
  else map.addEchartsLayer(makeOption(color), { echarts, id: 'lf-echarts-ports' }).then(() => { info.textContent = '图表已重建'; }); });
info.textContent = '拖动地图观察 ECharts 散点随视图同步';
console.log('Leaflet ECharts 散点联动就绪');`,
    '缩放或拖动地图，观察涟漪散点随地理坐标系实时跟随；按钮切换配色与移除重建。'),

  C('leaflet-echarts-lines', 'leaflet-echarts', 'ECharts · 航线流向线与地图同步',
    'lines 系列绑定 wgsGeo 坐标系，按经纬度绘制带动态光效的干线流向并跟随 Leaflet 视图。',
    ['ECharts', 'lines', 'wgsGeo'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [117.5, 31.5], zoom: 6 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
});
setPage(page);
const map = page.map;
${STREET}
const echarts = await loadEcharts();
const LINES = [
  { from: [121.49, 31.23], to: [118.80, 32.06] }, { from: [121.49, 31.23], to: [120.38, 36.07] },
  { from: [121.49, 31.23], to: [118.09, 24.48] }, { from: [121.55, 29.87], to: [119.30, 26.08] },
  { from: [120.38, 36.07], to: [119.22, 34.60] },
];
${BAR}
let color = '#38bdf8';
const makeOption = (c) => ({
  title: { text: '华东干线流向 · ECharts lines 联动（演示数据）', left: 'center', top: 10,
    textStyle: { color: '#fff', fontSize: 13 }, backgroundColor: 'rgba(15,23,42,0.82)', padding: [6, 12] },
  series: [{ type: 'lines', coordinateSystem: 'wgsGeo',
    effect: { show: true, period: 4, trailLength: 0.25, symbolSize: 8, color: '#fef08a' },
    lineStyle: { color: c, width: 2.5, opacity: 0.8, curveness: 0.2 },
    data: LINES.map((l) => ({ coords: [l.from, l.to] })) }],
});
const layer = await map.addEchartsLayer(makeOption(color), { echarts, id: 'lf-echarts-lines' });
btn('切换流向色', () => {
  color = color === '#38bdf8' ? '#fb7185' : '#38bdf8';
  layer.setOption(makeOption(color));
  info.textContent = '流向线配色：' + color;
});
info.textContent = '拖动地图观察流向线实时重投影';
console.log('Leaflet ECharts 流向线就绪');`,
    '蓝色动态流向线绑定地理坐标系，与 Leaflet 平移缩放同步。'),

  C('leaflet-echarts-custom', 'leaflet-echarts', 'ECharts · 自定义地理柱状图',
    '以 custom 系列在站点经纬度处绘制立体柱，支持配色切换与图层移除重建。',
    ['ECharts', 'custom', '配色切换'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.40, 39.90], zoom: 11 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
});
setPage(page);
const map = page.map;
${STREET}
const echarts = await loadEcharts();
const STATIONS = [
  [116.352, 39.876, 82], [116.382, 39.915, 126], [116.416, 39.882, 64],
  [116.448, 39.926, 148], [116.470, 39.890, 95],
];
${BAR}
const makeOption = (color) => ({
  title: { text: '城市站点监测值 · ECharts 地理柱（演示数据）', left: 'center', top: 10,
    textStyle: { color: '#fff', fontSize: 13 }, backgroundColor: 'rgba(15,23,42,0.82)', padding: [6, 12] },
  series: [{ type: 'custom', coordinateSystem: 'wgsGeo',
    renderItem: (_params, api) => {
      const p = api.coord([api.value(0), api.value(1)]);
      const v = api.value(2);
      const h = Math.max(16, v * 0.6);
      const w = 14;
      return { type: 'group', children: [
        { type: 'rect', shape: { x: p[0] - w / 2, y: p[1] - h, width: w, height: h },
          style: { fill: color, opacity: 0.9, stroke: '#ffffff', lineWidth: 1 } },
        { type: 'rect', shape: { x: p[0] - w / 2, y: p[1] - h - 3, width: w, height: 3 },
          style: { fill: '#f8fafc', opacity: 0.95 } },
        { type: 'text', style: { x: p[0], y: p[1] - h - 10, text: String(v),
          fill: '#ffffff', font: 'bold 11px sans-serif', textAlign: 'center',
          textBackgroundColor: 'rgba(15,23,42,0.86)', textBorderRadius: 3, textPadding: [2, 4] } },
      ] };
    },
    data: STATIONS.map(([lng, lat, v]) => [lng, lat, v]) }],
});
let color = '#dc2626';
const layer = await map.addEchartsLayer(makeOption(color), { echarts, id: 'lf-echarts-bars' });
btn('切换配色', () => { color = color === '#dc2626' ? '#10b981' : '#dc2626';
  layer.setOption(makeOption(color)); info.textContent = '柱体配色：' + color; });
btn('移除 / 重建', async () => { if (map.removeEchartsLayer('lf-echarts-bars')) info.textContent = '图表已移除';
  else { await map.addEchartsLayer(makeOption(color), { echarts, id: 'lf-echarts-bars' }); info.textContent = '图表已重建'; } });
info.textContent = '地理柱体随地图平移缩放同步';
console.log('Leaflet ECharts 自定义柱就绪');`,
    '自定义地理柱随视图实时重绘，按钮可切换配色或移除重建图层。'),

  // ---------- 新增契约闭环能力 ----------
  C('leaflet-service-mvt-pmtiles', 'leaflet-services', 'MVT / PMTiles 矢量瓦片',
    'Canvas 栅格化矢量瓦片，支持 MapLibre Style 表达式、图层白名单与 PMTiles 归档。',
    ['addMvt', 'addPmtiles', 'Style'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 3 },
});
setPage(page);
const map = page.map;
${BAR}
const style = {
  version: 8,
  sources: { demotiles: { type: 'vector', tiles: ['https://demotiles.maplibre.org/tiles/{z}/{x}/{y}.pbf'] } },
  layers: [
    { id: 'countries-fill', type: 'fill', source: 'demotiles', 'source-layer': 'countries',
      paint: { 'fill-color': '#93c5fd', 'fill-opacity': 0.35 } },
    { id: 'countries-line', type: 'line', source: 'demotiles', 'source-layer': 'countries',
      paint: { 'line-color': '#1d4ed8', 'line-width': 1 } },
  ],
};
btn('加载 MVT 矢量瓦片', async () => {
  try {
    map.removeLayer('lf-pmtiles');
    const h = await map.addMvt('https://demotiles.maplibre.org/tiles/{z}/{x}/{y}.pbf', style, { id: 'lf-mvt' });
    map.flyTo([100, 30], { zoom: 3 });
    info.textContent = 'MVT 图层：' + h.id + '（按 MapLibre Style 渲染国界）';
  } catch (err) { info.textContent = 'MVT 加载失败：' + err.message; }
});
btn('加载 PMTiles 归档', async () => {
  try {
    map.removeLayer('lf-mvt');
    const h = await map.addPmtiles('/mock-ogc/sample.pmtiles', { id: 'lf-pmtiles' });
    map.flyTo([116.4, 39.4], { zoom: 3 });
    info.textContent = 'PMTiles 句柄：' + h.id + '（本地归档 Range 解包）';
  } catch (err) { info.textContent = '归档加载失败：' + err.message; }
});
btn('移除 MVT', () => { map.removeLayer('lf-mvt'); map.removeLayer('lf-pmtiles'); info.textContent = '已移除矢量瓦片'; });
// 默认加载本地 PMTiles 归档，保证示例打开即可看到 Canvas 栅格化矢量瓦片
map.addPmtiles('/mock-ogc/sample.pmtiles', { id: 'lf-pmtiles' });
info.textContent = 'Canvas 栅格化矢量瓦片已就绪，可切换公开 MVT 与本地 PMTiles';`,
    'MVT 由远程公开服务提供，PMTiles 使用示例中心内置本地归档；离线环境亦可见矢量瓦片。'),

  C('leaflet-service-wcs-coverages', 'leaflet-services', 'WCS / OGC API Coverages 与 WFS-T',
    '覆盖 GetCoverage、rangeset 与事务写入请求构造，返回标准服务句柄。',
    ['addWcs', 'addOgcApiCoverages', 'wfsTransaction'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 10 },
});
setPage(page);
const map = page.map;
${BAR}
const BBOX = [116.30, 39.85, 116.50, 39.98];
btn('WCS GetCoverage', () => {
  const h = map.addWcs('/mock-ogc/wcs', 'demo:coverage', {
    id: 'lf-wcs', bbox: BBOX, format: 'image/png',
  });
  info.textContent = 'WCS 已上图：' + h.id;
});
btn('OGC API Coverages', () => {
  const h = map.addOgcApiCoverages('/mock-ogc/ogc', 'temperature', {
    id: 'lf-cov', bbox: BBOX,
  });
  info.textContent = 'Coverages 已上图：' + h.id;
});
btn('WFS-T 事务', async () => {
  try {
    const inserted = { type: 'Feature', id: 'mock-new-1', geometry: { type: 'Point', coordinates: [116.39, 39.91] }, properties: { name: '事务新增点' } };
    const res = await map.wfsTransaction('lf-wfs-src', { insert: [inserted] });
    map.removeLayer('lf-wfs-inserted');
    map.addGeoJSON({ type: 'FeatureCollection', features: [inserted] }, {
      id: 'lf-wfs-inserted', name: '事务新增点',
      style: { circleColor: '#ef4444', circleRadius: 10, circleStrokeColor: '#ffffff', circleStrokeWidth: 2 },
    });
    info.textContent = 'WFS-T 成功：新增 ' + res.totalInserted + ' 个要素（红色大点为事务结果）';
  } catch (err) { info.textContent = 'WFS-T 失败：' + err.message; }
});
btn('清理覆盖层', () => { map.removeLayer('lf-wcs'); map.removeLayer('lf-cov'); info.textContent = '已清理'; });
map.addWfs('/mock-ogc/wfs', 'demo:points', { id: 'lf-wfs-src' });
map.addWcs('/mock-ogc/wcs', 'demo:coverage', { id: 'lf-wcs', bbox: BBOX, format: 'image/png' });
map.addOgcApiCoverages('/mock-ogc/ogc', 'temperature', { id: 'lf-cov', bbox: BBOX });
info.textContent = 'WCS / Coverages 覆盖层已上图，可点击体验 WFS-T 事务';`,
    'WCS / Coverages 覆盖层与 WFS-T 事务由示例中心本地 mock 服务响应，无需外网与密钥。'),

  C('leaflet-thematic-suite', 'leaflet-analysis', '专题图全套：热力 / 聚合 / 分级 / 网格 / 六边形 / 等值线',
    '六类专题算法共用 core 计算，Leaflet 独立 pane 渲染并输出图例。',
    ['addHeatmap', 'addCluster', 'addChoropleth', 'addGridStat', 'addHexbin', 'addIsoline'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
});
setPage(page);
const map = page.map;
const pts = Array.from({ length: 60 }, (_, i) => [
  116.32 + (i % 10) * 0.018, 39.86 + Math.floor(i / 10) * 0.016, 20 + (i * 7) % 100,
]);
const fc = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: 'A', pop: 40 }, geometry: { type: 'Polygon', coordinates: [[[116.34,39.88],[116.40,39.88],[116.40,39.92],[116.34,39.92],[116.34,39.88]]] } },
  { type: 'Feature', properties: { name: 'B', pop: 120 }, geometry: { type: 'Polygon', coordinates: [[[116.40,39.88],[116.46,39.88],[116.46,39.92],[116.40,39.92],[116.40,39.88]]] } },
] };
${BAR}
const clear = () => { for (const id of ['th-heat','th-cluster','th-choro','th-grid','th-hex','th-iso']) map.removeLayer(id); };
btn('热力', () => { clear(); map.addHeatmap(pts, { id: 'th-heat' }); info.textContent = '热力图'; });
btn('聚合', () => { clear(); map.addCluster(pts, { id: 'th-cluster' }); info.textContent = '点聚合'; });
btn('分级填色', () => { clear(); map.addChoropleth(fc, 'pop', { id: 'th-choro' }); info.textContent = '分级填色'; });
btn('网格统计', () => { clear(); map.addGridStat([116.30,39.84,116.48,39.96], 1000, pts, { id: 'th-grid' }); info.textContent = '网格统计'; });
btn('六边形', () => { clear(); map.addHexbin(pts, { id: 'th-hex' }); info.textContent = '六边形聚合'; });
btn('等值线', () => { clear();
  const values = Array.from({ length: 64 }, (_, i) => 10 + Math.sin(i / 6) * 5 + (i % 8));
  map.addIsoline({ bounds: [116.30,39.84,116.48,39.96], width: 8, height: 8, values }, { id: 'th-iso' });
  info.textContent = '等值线';
});
btn('清除', () => { clear(); info.textContent = '已清除专题图层'; });
map.addHeatmap(pts, { id: 'th-heat' });
info.textContent = '专题图 6 类可切换';`,
    '所有专题图使用演示数据，按钮逐项切换渲染效果。'),

  C('leaflet-edit-snap', 'leaflet-extensions', '要素顶点编辑与吸附',
    'editFeature 拖拽顶点 / 平移 / 双击删点，snapToFeature 顶点与边吸附。',
    ['editFeature', 'snapToFeature'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 13 },
});
setPage(page);
const map = page.map;
map.addGeoJSON({ type: 'FeatureCollection', features: [
  { type: 'Feature', id: 'poly-1', properties: { name: '可编辑范围' },
    geometry: { type: 'Polygon', coordinates: [[[116.385,39.900],[116.410,39.900],[116.410,39.918],[116.385,39.918],[116.385,39.900]]] } },
  { type: 'Feature', id: 'line-1', properties: { name: '吸附参考线' },
    geometry: { type: 'LineString', coordinates: [[116.390,39.910],[116.415,39.930]] } },
] }, { id: 'lf-edit-src' });
${BAR}
const snap = map.snapToFeature({ pixelTolerance: 12, type: 'vertex,edge' });
let editor = map.editFeature('poly-1', {
  onGeometryChange: () => { info.textContent = '几何已变更（拖动顶点或双击删点）'; },
  onComplete: () => { info.textContent = '已提交写回源图层'; },
});
btn('提交', () => { editor.commit(); });
btn('重新编辑', () => { editor = map.editFeature('poly-1'); info.textContent = '编辑中'; });
btn('取消', () => { editor.cancel(); info.textContent = '已还原'; });
btn('关闭吸附', () => { snap.disable(); info.textContent = '吸附已关闭'; });
info.textContent = '拖动白色顶点编辑多边形，蓝色线为吸附目标';`,
    '编辑结果通过 commit() 写回源矢量图层，cancel() 还原。'),

  C('leaflet-composition-suite', 'leaflet-composition', '地图编排：鹰眼 / 放大镜 / 画中画 / 多窗格 / 差异高亮',
    '辅助轻量视图与主图独立图层体系，支持差异高亮和响应式重排。',
    ['overviewMap', 'magnifier', 'insetMap', 'multiPaneLayout', 'differenceHighlight'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
});
setPage(page);
const map = page.map;
const A = { type: 'Polygon', coordinates: [[[116.35,39.88],[116.42,39.88],[116.42,39.93],[116.35,39.93],[116.35,39.88]]] };
const B = { type: 'Polygon', coordinates: [[[116.39,39.88],[116.46,39.88],[116.46,39.93],[116.39,39.93],[116.39,39.88]]] };
map.addWkt('POLYGON((116.35 39.88,116.42 39.88,116.42 39.93,116.35 39.93,116.35 39.88))', { id: 'comp-a', style: { fillColor: '#3b82f6', fillOpacity: 0.25 } });
${BAR}
let overview = map.overviewMap({ size: [160, 110] });
let inset = null;
let mag = null;
let diff = null;
let panes = null;
btn('鹰眼', () => { overview?.remove(); overview = map.overviewMap({ size: [160, 110] }); info.textContent = '鹰眼已显示'; });
btn('放大镜', () => { mag?.remove(); mag = map.magnifier(116.397, 39.908, 2); info.textContent = '放大镜跟随光标'; });
btn('画中画', () => { inset?.remove(); inset = map.insetMap([116.30,39.84,116.50,39.98], { title: '总览' }); info.textContent = '画中画已显示'; });
btn('差异高亮', () => { diff?.remove(); diff = map.differenceHighlight(A, B); info.textContent = 'A − B 差集：' + diff.result.features.length + ' 个要素'; });
btn('多窗格', () => { panes?.remove(); panes = map.multiPaneLayout({ panes: [{ id: 'left' }, { id: 'right' }], sync: true }); info.textContent = '双窗格联动'; });
btn('清理', () => { overview?.remove(); mag?.remove(); inset?.remove(); diff?.remove(); panes?.remove(); info.textContent = '编排控件已清理'; });
info.textContent = '点击按钮启用各类编排视图';`,
    '每个辅助视图均可独立移除；多窗格共享主图底图并支持视图同步。'),

  C('leaflet-timeline-suite', 'leaflet-time-view', '时间轴 / 图层时间绑定 / 轨迹回放 / 逐帧导出',
    '虚拟时钟驱动播放控件，要素按时间显隐，轨迹连续插值而非跳跃点。',
    ['createTimeline', 'bindTimelineToLayers', 'addTrajectoryPlayback', 'exportTimelineFrames'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
});
setPage(page);
const map = page.map;
const track = [
  { time: '2026-01-01T00:00:00Z', lngLat: [116.35, 39.89] },
  { time: '2026-01-01T01:00:00Z', lngLat: [116.40, 39.91] },
  { time: '2026-01-01T02:00:00Z', lngLat: [116.45, 39.93] },
];
map.addGeoJSON({ type: 'FeatureCollection', features: track.map((p) => ({
  type: 'Feature', properties: { time: p.time, name: p.time.slice(11, 16) },
  geometry: { type: 'Point', coordinates: p.lngLat },
})) }, { id: 'tl-points' });
${BAR}
const tl = map.createTimeline({ frames: track.map((p) => p.time), mode: 'accumulate' });
const unbind = tl.bindTimelineToLayers(['tl-points']);
const motion = map.addTrajectoryPlayback(track, { timeline: tl, showTrackLine: true });
btn('播放 / 暂停', () => { const s = tl.getStatus(); if (s.playing) tl.pause(); else tl.play(); info.textContent = tl.getStatus().playing ? '播放中' : '已暂停'; });
btn('跳到末帧', () => { tl.seek(track[2].time); info.textContent = '位置：' + motion.getPosition().map((n) => n.toFixed(3)).join(', '); });
btn('逐帧导出', async () => { const frames = await map.exportTimelineFrames({ count: 3 }); info.textContent = '已生成 ' + frames.length + ' 帧'; });
btn('清理时间轴', () => { unbind(); motion.remove(); tl.remove(); info.textContent = '已清理'; });
info.textContent = '底部时间轴可播放、拖动与绑定图层';`,
    '轨迹回放按时间戳连续插值，逐帧导出返回 Blob 数组。'),

  C('leaflet-effects-suite', 'leaflet-effects', '纹理与动效：图案 / WKT 快视图 / 流动线 / 脉冲 / 飞线 / 雷达 / 水波',
    'DOM / SVG 动效统一受 EffectHandle 管理，支持 pauseEffect / resumeEffect。',
    ['addPatternFill', 'addWktImage', 'addFlowLine', 'addPulsePoint', 'addFlyLine', 'addRadarScan', 'addWaterWave'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
});
setPage(page);
const map = page.map;
${BAR}
const dir = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#dbeafe"/><path d="M0 0l16 16M16 0L0 16" stroke="#93c5fd"/></svg>');
const fxs = [];
btn('图案填充', () => { fxs.push(map.addPatternFill('POLYGON((116.36 39.89,116.42 39.89,116.42 39.93,116.36 39.93,116.36 39.89))', dir, { id: 'fx-pattern' })); info.textContent = '图案填充'; });
btn('WKT 快视图', () => { fxs.push(map.addWktImage('POLYGON((116.36 39.89,116.42 39.89,116.42 39.93,116.36 39.93,116.36 39.89))', dir, { id: 'fx-wkt', clipToWkt: true, outline: true, autoFit: false })); info.textContent = 'WKT 快视图'; });
btn('流动线', () => { fxs.push(map.addFlowLine('LINESTRING(116.35 39.89,116.40 39.92,116.45 39.89)', { id: 'fx-flow' })); info.textContent = '流动线'; });
btn('脉冲点', () => { fxs.push(map.addPulsePoint(116.397, 39.908, { id: 'fx-pulse' })); info.textContent = '脉冲点'; });
btn('飞线', () => { fxs.push(map.addFlyLine([116.35,39.89], [116.45,39.93], { id: 'fx-fly' })); info.textContent = '飞线'; });
btn('雷达扫描', () => { fxs.push(map.addRadarScan(116.397, 39.908, { id: 'fx-radar', radius: 55 })); info.textContent = '雷达扫描'; });
btn('水波', () => { fxs.push(map.addWaterWave('POLYGON((116.37 39.89,116.42 39.89,116.42 39.92,116.37 39.92,116.37 39.89))', { id: 'fx-wave' })); info.textContent = '水波'; });
let fxPaused = false;
btn('暂停 / 恢复', () => { const fx = fxs[fxs.length - 1]; if (!fx) return;
  if (fxPaused) map.resumeEffect(fx.id); else map.pauseEffect(fx.id);
  fxPaused = !fxPaused;
  info.textContent = fx.id + (fxPaused ? ' 已暂停' : ' 已恢复'); });
btn('清除动效', () => { for (const fx of fxs) fx.stop(); fxs.length = 0; info.textContent = '已清除'; });
fxs.push(map.addFlowLine('LINESTRING(116.35 39.89,116.40 39.92,116.45 39.89)', { id: 'fx-flow' }));
info.textContent = '纹理与动效可逐项启用与暂停';`,
    '使用内联 SVG 演示纹理，无需外部图片即可运行。'),

  C('leaflet-view-location', 'leaflet-time-view', '视图历史 / 锁定 / 路径漫游 / 定位点 / 地理编码',
    '完整视图与定位闭环，地理编码支持注入 provider 离线运行。',
    ['viewHistory', 'lockView', 'animateAlong', 'showLocation', 'addressToCoord'],
`${BASE}
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
});
setPage(page);
const map = page.map;
${BAR}
const history = map.viewHistory();
let lock = null;
let locate = null;
btn('漫游路径', () => {
  map.animateAlong([[116.35,39.89],[116.40,39.91],[116.45,39.93]], {
    duration: 1200, onEnd: () => { info.textContent = '漫游结束'; },
  });
  info.textContent = '沿路径平滑漫游中';
});
btn('后退 / 前进', () => { if (history.canBack()) history.back(); else if (history.canForward()) history.forward(); info.textContent = '历史栈：' + history.getHistory().length; });
btn('锁定 / 解锁视图', () => { if (lock) { lock.unlock(); lock = null; info.textContent = '已解锁'; }
  else { lock = map.lockView(); info.textContent = '已锁定平移与缩放'; } });
btn('显示定位点', () => { locate?.remove(); locate = map.showLocation(116.397, 39.908, { pulse: true, zoom: 13 }); info.textContent = '定位点（脉冲）'; });
btn('离线地理编码', async () => {
  const res = await map.addressToCoord('上海中心', { provider: async () => [[121.505, 31.233]] });
  info.textContent = '编码结果：' + res[0].join(', ');
});
btn('清理', () => { lock?.unlock(); locate?.remove(); info.textContent = '已清理'; });
info.textContent = '视图历史、锁定、漫游与定位已就绪';`,
    '地理编码注入 provider 即可在无外网环境演示；默认使用 Nominatim 兼容服务。'),
];
