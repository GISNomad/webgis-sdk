/**
 * 示例中心目录：每个示例独立成页，点击卡片打开 example.html?demo=<id>
 * 说明：source 为唯一事实来源——默认运行与「运行代码」均直接执行它；每段源码自包含，可独立编辑与复制
 */

import { MOCK_VIEWPORT_BODY } from './mock-viewport-body';
import { CESIUM_EXTRA_CATEGORIES, CESIUM_EXTRA_EXAMPLES } from './cesium-extra';
import { LEAFLET_EXTRA_CATEGORIES, LEAFLET_EXTRA_EXAMPLES } from './leaflet-extra';
import { MAPLIBRE_EXTRA_CATEGORIES, MAPLIBRE_EXTRA_EXAMPLES } from './maplibre-extra';

export interface ExampleCategory {
  id: string;
  engine: string;
  name: string;
  icon: string;
  desc: string;
}

export interface ExampleItem {
  id: string;
  code: string;
  engine: string;
  category: string;
  title: string;
  desc: string;
  tags: string[];
  hint?: string;
  source: string;
}

const EXTRA_CATEGORY_MAP = new Map([...CESIUM_EXTRA_CATEGORIES, ...LEAFLET_EXTRA_CATEGORIES, ...MAPLIBRE_EXTRA_CATEGORIES].map((c) => [c.id, c]));
const extraCat = (id: string): ExampleCategory => EXTRA_CATEGORY_MAP.get(id)!;

export const CATEGORIES: ExampleCategory[] = [
  // OpenLayers 2D 引擎
  { id: 'start', engine: 'ol', name: '快速入门 · 页面壳', icon: '壳', desc: 'createMapPage 配置化创建页面，无需手写 DOM/样式/事件' },
  { id: 'data', engine: 'ol', name: '数据解析与上图', icon: '数', desc: 'GeoJSON / CSV / TopoJSON / KML / GPX / WKB / Shapefile 与样式 Schema' },
  { id: 'analysis', engine: 'ol', name: '空间分析与专题图', icon: '析', desc: '缓冲、布尔运算、空间查询、热力、聚合、分级填色' },
  { id: 'layers', engine: 'ol', name: '图层操作', icon: '层', desc: '图层样式规则、过滤、锁定、混合、图层组与拖拽排序' },
  { id: 'composition', engine: 'ol', name: '地图编排', icon: '编', desc: '卷帘对比、多窗格联动、差异高亮、画中画、鹰眼与响应式' },
  { id: 'time-view', engine: 'ol', name: '时序 · 视图 · 导出', icon: '时', desc: '时间轴、轨迹回放、逐帧导出、定位漫游、状态序列化与 PDF/KML/WKT' },
  { id: 'services', engine: 'ol', name: 'OGC 与公开服务', icon: '服', desc: 'WFS / WMTS / WMS / MVT / OGC API / TMS / CSW / WPS 实测' },
  { id: 'effects', engine: 'ol', name: '纹理与动效', icon: '效', desc: '图案填充、沿线图片、流动线、脉冲点、飞线、雷达与水波' },
  { id: 'extensions', engine: 'ol', name: '交互与扩展', icon: '拓', desc: '悬停提示、右键菜单、选择编辑吸附、Three.js 三维、deck.gl 大数据' },
  { id: 'echarts', engine: 'ol', name: 'ECharts 联动', icon: '图', desc: '自定义地理坐标系：涟漪散点、迁徙流向线与柱状图随地图实时联动' },
  // Cesium 3D 引擎
  { id: 'cesium-start', engine: 'cesium', name: '三维场景与页面壳', icon: '壳', desc: '按需引入 Cesium 引擎、配置化页面壳、天地图底图切换与相机控制' },
  extraCat('cesium-data'),
  { id: 'cesium-analysis', engine: 'cesium', name: '空间分析与专题图', icon: '析', desc: '缓冲、布尔、空间查询、通视、可视域、挖填方与专题图' },
  { id: 'cesium-layers', engine: 'cesium', name: '三维图层与图层操作', icon: '层', desc: '3D Tiles / I3S / Terrain / 专题图 / 图层样式规则与服务' },
  extraCat('cesium-composition'),
  extraCat('cesium-time-view'),
  extraCat('cesium-services'),
  { id: 'cesium-effects', engine: 'cesium', name: '纹理与动效', icon: '效', desc: '飞线、脉冲、雷达、流动线、水波、图案填充与精灵动画' },
  extraCat('cesium-extensions'),
  { id: 'cesium-echarts', engine: 'cesium', name: 'ECharts 三维联动', icon: '图', desc: '经纬度实时投影到三维地球画布：涟漪散点、流向线与三维柱图随相机同步' },
  // Leaflet 2D 引擎（10 大分类）
  extraCat('leaflet-start'),
  extraCat('leaflet-data'),
  extraCat('leaflet-analysis'),
  extraCat('leaflet-layers'),
  extraCat('leaflet-composition'),
  extraCat('leaflet-time-view'),
  extraCat('leaflet-services'),
  extraCat('leaflet-effects'),
  extraCat('leaflet-extensions'),
  extraCat('leaflet-echarts'),
  // MapLibre GPU 引擎（10 大分类）
  ...MAPLIBRE_EXTRA_CATEGORIES.map((c) => extraCat(c.id)),
];

export const CATEGORIES_BY_ENGINE: Record<string, ExampleCategory[]> = {
  ol: CATEGORIES.filter((c) => c.engine === 'ol'),
  cesium: CATEGORIES.filter((c) => c.engine === 'cesium'),
  leaflet: CATEGORIES.filter((c) => c.engine === 'leaflet'),
  maplibre: CATEGORIES.filter((c) => c.engine === 'maplibre'),
};

let serial = 0;
const C = (id: string, category: string, title: string, desc: string, tags: string[], source: string, hint?: string): ExampleItem =>
  ({ id, code: String(++serial).padStart(2, '0'), engine: category.startsWith('cesium-') ? 'cesium' : 'ol', category, title, desc, tags, source, hint });

/** 以下片段直接内联进示例源码，保证每段源码自包含、无隐藏依赖 */
const DEMO_DATA_SRC = `const data = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { name: '示例点 A', pop: 88, time: '2024-01-01' },
      geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
    { type: 'Feature', properties: { name: '示例点 B', pop: 96, time: '2024-01-02' },
      geometry: { type: 'Point', coordinates: [116.397, 39.916] } },
    { type: 'Feature', properties: { name: '示例点 C', pop: 62, time: '2024-01-03' },
      geometry: { type: 'Point', coordinates: [116.390, 40.015] } },
    { type: 'Feature', properties: { name: '示例线', pop: 0, time: '2024-01-04' },
      geometry: { type: 'LineString', coordinates: [[116.35, 39.908], [116.45, 39.908]] } },
    { type: 'Feature', properties: { name: '示例面', pop: 42, time: '2024-01-01' },
      geometry: { type: 'Polygon', coordinates: [[
        [116.36, 39.89], [116.43, 39.89], [116.43, 39.93], [116.36, 39.93], [116.36, 39.89],
      ]] } },
  ],
};`;

const DEMO_STYLE_SRC = `const style = (f) => {
  const t = f.geometry && f.geometry.type;
  const text = { textField: ['get', 'name'], textColor: '#1f2937', textSize: 12,
    textHaloColor: '#ffffff', textHaloWidth: 2, textOffset: [0, 14] };
  if (t === 'Point') return {
    type: 'circle',
    circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 0, 6, 100, 15],
    circleColor: ['case', ['>', ['get', 'pop'], 80], '#dc2626', '#2563eb'],
    circleStrokeColor: '#ffffff', circleStrokeWidth: 2, ...text,
  };
  if (t === 'LineString' || t === 'MultiLineString') return { type: 'line', lineColor: '#059669', lineWidth: 3, ...text };
  if (t === 'Polygon' || t === 'MultiPolygon') return {
    type: 'fill',
    fillColor: ['case', ['>', ['get', 'pop'], 40], 'rgba(245, 158, 11, 0.28)', 'rgba(37, 99, 235, 0.25)'],
    fillOutlineColor: '#d97706', ...text,
  };
  return { type: 'circle' };
};`;

const DEMO_OVERLAY_SRC = `const overlay = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature', properties: { name: '规划范围' },
    geometry: { type: 'Polygon', coordinates: [[
      [116.34, 39.87], [116.46, 39.87], [116.46, 39.95], [116.34, 39.95], [116.34, 39.87],
    ]] },
  }],
};`;

const OL_EXAMPLES: ExampleItem[] = [
  // ---------- 快速入门 ----------
  C('page-standard', 'start', '标准配置页面',
    '一行 createMapPage 生成完整地图页：工具条、状态栏、图层树、弹窗与坐标显示全部配置化。',
    ['preset: standard', '工具条', '状态栏'],
`const page = createMapPage('#map-root', {
  engine: 'ol',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
  toolbar: {
    position: 'top-right', grouped: true,
    items: ['zoom-in', 'zoom-out', 'measure-distance', 'swipe', 'fullscreen'],
  },
  statusbar: {
    position: 'bottom-left',
    items: ['cursor-coord', 'zoom', 'scale', 'crs'],
    cursorCoord: { format: 'decimal', crs: 'EPSG:4326', precision: 6 },
  },
});
console.log('标准页面已就绪；未填 key 时使用内置离线经纬网底图');`, '默认不预置业务图层；未填 key 时使用内置离线经纬网底图，填写天地图 key 后左上角可切换矢量 / 影像底图。'),

  C('page-blank', 'start', '零配置极简页面',
    'preset: blank 只保留地图画布与基础缩放，适合嵌入式轻量场景。',
    ['preset: blank', '极简'],
`const page = createMapPage('#map-root', {
  engine: 'ol',
  preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
});
console.log('preset: blank 已生效，仅保留地图画布与底图');`, '零工具条与面板，仅保留底图与画布，零手写 DOM。'),

  C('page-toolbar', 'start', '工具条 9 方位与分组',
    '切换工具条位置（top-right / left / bottom-center 等）、横向/纵向排列与分组收起。',
    ['toolbar', '9 方位', '分组'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 11 } });
const positions = ['top-right', 'left', 'bottom-center', 'top-left'];
let i = 0;
function apply() {
  const pos = positions[i % positions.length];
  page.updateConfig({
    toolbar: {
      position: pos, orientation: 'vertical', grouped: true,
      items: ['zoom-in', 'zoom-out', 'reset-view', '-',
              'measure-distance', 'measure-area', '-', 'fullscreen'],
    },
  });
  console.log('工具条位置：', pos);
  i++;
}
apply();
const btn = document.createElement('button');
btn.className = 'g-btn';
btn.textContent = '切换工具条方位';
btn.onclick = apply;
controls.appendChild(btn);`, '点击左上角「切换工具条方位」按钮，工具条实时迁移，无需重建地图。'),

  C('page-statusbar', 'start', '鼠标经纬度格式切换',
    '状态栏支持 decimal / dms / utm 三种坐标格式、精度与 CRS 配置，运行时可切换。',
    ['cursor-coord', 'DMS', 'UTM'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 11 } });
const formats = ['decimal', 'dms', 'utm'];
let i = 0;
function apply() {
  const format = formats[i % formats.length];
  page.updateConfig({
    statusbar: {
      position: 'bottom-right',
      items: ['cursor-coord', 'zoom', 'scale', 'crs'],
      cursorCoord: { format, precision: 6, crs: 'EPSG:4326', showLabel: true },
    },
  });
  console.log('鼠标经纬度格式：', format);
  i++;
}
apply();
const btn = document.createElement('button');
btn.className = 'g-btn';
btn.textContent = '切换坐标格式';
btn.onclick = apply;
controls.appendChild(btn);`),

  C('page-theme', 'start', '明暗主题与页面预设',
    '在 standard / analysis / dashboard 预设与 light / dark 主题间一键切换。',
    ['theme', 'preset'],
`let page;
let dark = false;
let pi = 0;
const presets = ['standard', 'analysis', 'dashboard'];
function mount(preset) {
  page = createMapPage('#map-root', {
    engine: 'ol', preset, view: { center: [116.397, 39.908], zoom: 11 },
    ui: { theme: dark ? 'dark' : 'light' },
  });
  const btnTheme = document.createElement('button');
  btnTheme.className = 'g-btn';
  btnTheme.textContent = dark ? '切换浅色主题' : '切换深色主题';
  btnTheme.onclick = () => {
    dark = !dark;
    page.updateConfig({ ui: { theme: dark ? 'dark' : 'light' } });
    btnTheme.textContent = dark ? '切换浅色主题' : '切换深色主题';
    console.log('当前主题：', dark ? 'dark' : 'light');
  };
  const btnPreset = document.createElement('button');
  btnPreset.className = 'g-btn';
  btnPreset.textContent = '切换页面预设';
  btnPreset.onclick = () => {
    pi++;
    mount(presets[pi % presets.length]);
    console.log('当前预设：', presets[pi % presets.length]);
  };
  controls.append(btnTheme, btnPreset);
}
mount('standard');`, '点击左上角「切换深色主题」与「切换页面预设」观察主题和预设变化。'),

  C('page-update', 'start', '运行时配置更新',
    'updateConfig 热更新工具条、状态栏与主题，保持地图视图与图层不重载。',
    ['updateConfig', '热更新'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 11 } });
let n = 0;
function apply() {
  n++;
  if (n % 2) {
    page.updateConfig({
      toolbar: { position: 'bottom-center', orientation: 'horizontal', items: ['zoom-in', 'zoom-out', 'locate', 'fullscreen'] },
      statusbar: { position: 'bottom-right', cursorCoord: { format: 'dms', precision: 6, crs: 'EPSG:4326' } },
      ui: { theme: 'dark' },
    });
    console.log('updateConfig → 底部工具条 + DMS + 深色');
  } else {
    page.updateConfig({
      toolbar: { position: 'top-right', orientation: 'vertical', grouped: true,
        items: ['zoom-in', 'zoom-out', 'reset-view', 'measure-distance', 'fullscreen'] },
      statusbar: { position: 'bottom-left', cursorCoord: { format: 'decimal', precision: 6, crs: 'EPSG:4326' } },
      ui: { theme: 'light' },
    });
    console.log('updateConfig → 右上工具条 + Decimal + 浅色');
  }
}
apply();
const btn = document.createElement('button');
btn.className = 'g-btn';
btn.textContent = '热更新配置';
btn.onclick = apply;
controls.appendChild(btn);`, '连续点击左上角「热更新配置」，观察工具条、状态栏与主题同步变化。'),

  C('page-custom-tool', 'start', '自定义工具注册',
    'registerTool 注册业务工具后，可直接写入 toolbar.items，支持激活态与回调。',
    ['registerTool', '扩展工具'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 10 } });
registerTool({
  id: 'reset-demo-view',
  label: '回到初始视图',
  tooltip: '回到初始视图',
  onActivate: (p) => p.map.flyTo([116.397, 39.908], { zoom: 10 }),
});
page.updateConfig({
  toolbar: { position: 'top-right', grouped: true,
    items: ['zoom-in', 'zoom-out', '-', 'reset-demo-view', 'fullscreen'] },
});
console.log('自定义工具 reset-demo-view 已注册，点击工具条按钮验证');`, '点击工具条上的「回到初始视图」自定义按钮。'),

  // ---------- 数据解析与上图 ----------
  C('data-geojson-style', 'data', 'GeoJSON 与样式 Schema 表达式',
    '点/线/面混合 GeoJSON，使用 get / case / interpolate 数据驱动表达式着色与标注。',
    ['GeoJSON', 'StyleRuleFn', '表达式'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
${DEMO_DATA_SRC}
${DEMO_STYLE_SRC}
page.map.addLayer({ id: 'demo-geojson', type: 'geojson', data, style });
console.log('已加载点/线/面 GeoJSON，按 pop 字段表达式着色');`, '点击任意要素可弹出属性；样式按 pop 字段自动分级。'),

  C('data-csv-topo', 'data', 'CSV / 坐标数组 / TopoJSON',
    '字符串 CSV 带经纬度解析、坐标数组构线、TopoJSON 拓扑弧段转面。',
    ['CSV', 'TopoJSON', '坐标数组'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const csv = 'name,lng,lat,pop\\n监测点A,116.380,39.905,82\\n监测点B,116.420,39.915,64\\n监测点C,116.405,39.935,95';
const topology = {
  type: 'Topology',
  transform: { scale: [0.0002, 0.0002], translate: [116.37, 39.88] },
  arcs: [[[0, 0], [350, 0], [0, 250], [-350, 0], [0, -250]]],
  objects: { area: { type: 'Polygon', arcs: [[0]] } },
};
page.map.addCsvWithCoords(csv, { id: 'demo-csv', name: 'CSV 带经纬度' });
page.map.addCoordList([[116.36, 39.93], [116.40, 39.93], [116.44, 39.92]], {
  id: 'demo-coords', name: '坐标数组（线）', geometryType: 'LineString',
  style: { type: 'line', lineColor: '#7c3aed', lineWidth: 3 },
});
page.map.addTopoJSON(topology, {
  id: 'demo-topo', name: 'TopoJSON 面', objectName: 'area',
  style: { type: 'fill', fillColor: 'rgba(14, 165, 233, 0.25)', fillOutlineColor: '#0ea5e9' },
});
console.log('CSV / 坐标数组 / TopoJSON 已上图');`),

  C('data-kml-gpx', 'data', 'KML 与 GPX 解析',
    '将 KML Placemark 与 GPX 航点解析为矢量图层，并应用统一样式 Schema。',
    ['KML', 'GPX'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const kmlText = '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>KML 点</name><Point><coordinates>116.43,39.91</coordinates></Point></Placemark></Document></kml>';
const gpxText = '<gpx version="1.1" creator="webgis-sdk" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="39.945" lon="116.39"><name>GPX 航点</name></wpt></gpx>';
page.map.addKml(kmlText, { id: 'demo-kml', name: 'KML', style: { type: 'circle', circleColor: '#dc2626', circleRadius: 8, textField: 'KML 点' } });
page.map.addGpx(gpxText, { id: 'demo-gpx', name: 'GPX', style: { type: 'circle', circleColor: '#059669', circleRadius: 8, textField: 'GPX 航点' } });
console.log('KML 与 GPX 已上图');`),

  C('data-wkb', 'data', 'WKB 二进制几何',
    '按 WKB 规范构造 little-endian Point 并直接上图，支持 Point/LineString/Polygon。',
    ['WKB', '二进制'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const buf = new ArrayBuffer(21);
const dv = new DataView(buf);
dv.setUint8(0, 1);            // little endian
dv.setUint32(1, 1, true);     // Point
dv.setFloat64(5, 116.410, true);
dv.setFloat64(13, 39.920, true);
page.map.addWkb(buf, {
  id: 'demo-wkb', name: 'WKB 点',
  style: { type: 'circle', circleColor: '#f59e0b', circleRadius: 9, circleStrokeColor: '#fff', circleStrokeWidth: 2, textField: 'WKB 点' },
});
console.log('WKB Point 已解析上图');`),

  C('data-shapefile', 'data', 'Shapefile(.zip) 导入',
    '选择本地 .zip（含 .shp/.dbf/.shx）解析并上图，纯前端完成投影转换。',
    ['Shapefile', '文件上传'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const box = document.createElement('label');
box.className = 'g-btn';
box.style.cursor = 'pointer';
box.textContent = '选择 Shapefile(.zip)';
const input = document.createElement('input');
input.type = 'file'; input.accept = '.zip'; input.hidden = true;
box.appendChild(input);
input.onchange = async () => {
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    const h = await page.map.addShapefile(await file.arrayBuffer(), { id: 'demo-shp', name: 'Shapefile · ' + file.name });
    console.log('Shapefile 已加载并自动定位到数据范围：', h.id);
  } catch (err) { console.log('失败：', String(err)); }
};
controls.appendChild(box);`, '点击左上角「选择 Shapefile(.zip)」按钮导入本地 Shapefile。'),

  C('data-label-highlight', 'data', '沿线标注与要素高亮',
    'addLabel 创建沿线文字标注；highlight 高亮指定要素并支持撤销。',
    ['addLabel', 'highlight'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
${DEMO_DATA_SRC}
${DEMO_STYLE_SRC}
page.map.addLayer({ id: 'demo-geojson', type: 'geojson', data, style });
page.map.addLabel('LINESTRING(116.35 39.885, 116.45 39.885)', '示例线段（沿线标注）', { textSize: 14 });
const gj = page.map.toGeoJSON('demo-geojson');
const firstId = gj.features && gj.features[0] && gj.features[0].id;
const btn = document.createElement('button');
btn.className = 'g-btn';
let h = null;
function toggle() {
  if (h) { h.remove(); h = null; btn.textContent = '开启高亮'; console.log('高亮已撤销'); }
  else if (firstId !== undefined) {
    h = page.map.highlight(String(firstId), { layerId: 'demo-geojson' });
    btn.textContent = '撤销高亮';
    console.log('已高亮要素：', firstId);
  }
}
btn.onclick = toggle;
toggle();
controls.appendChild(btn);`, '点击左上角「撤销高亮 / 开启高亮」按钮切换示意点 A 的高亮效果。'),

  C('data-pick', 'data', '像素拾取',
    '监听 click 事件获取 pixel，调用 pickFeature 返回命中要素及所属图层。',
    ['pickFeature', 'hitTolerance'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
${DEMO_DATA_SRC}
${DEMO_STYLE_SRC}
page.map.addLayer({ id: 'demo-geojson', type: 'geojson', data, style });
page.map.on('click', (ev) => {
  const hit = page.map.pickFeature(ev.pixel, { hitTolerance: 6 });
  console.log('拾取结果：', hit);
});
console.log('请点击地图上的矢量要素');`, '在地图上点击示意要素，查看右下角日志面板的拾取结果。'),

  // ---------- 空间分析与专题图 ----------
  C('analysis-buffer', 'analysis', '缓冲区与布尔运算',
    'buffer / intersect / union / difference / nearestPoint，结果可直接 addToMap。',
    ['buffer', 'intersect', 'union', 'difference'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const wktA = 'POLYGON((116.36 39.89, 116.40 39.89, 116.40 39.93, 116.36 39.93, 116.36 39.89))';
const wktB = 'POLYGON((116.38 39.91, 116.42 39.91, 116.42 39.95, 116.38 39.95, 116.38 39.91))';
page.map.buffer('POINT(116.397 39.908)', 2, {
  units: 'kilometers', addToMap: true, id: 'demo-buffer', name: '2km 缓冲区',
  style: { type: 'fill', fillColor: 'rgba(16,185,129,0.28)', fillOutlineColor: '#059669' },
});
console.log('交集：', page.map.intersect(wktA, wktB));
console.log('并集：', page.map.union(wktA, wktB));
console.log('差集：', page.map.difference(wktA, wktB));`),

  C('analysis-spatial', 'analysis', '圆选与多边形空间查询',
    '按圆形半径或 WKT 多边形检索图层内命中要素，输出属性名称。',
    ['queryByCircle', 'queryByPolygon'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
${DEMO_DATA_SRC}
${DEMO_STYLE_SRC}
const poly = 'POLYGON((116.36 39.89, 116.40 39.89, 116.40 39.93, 116.36 39.93, 116.36 39.89))';
page.map.addLayer({ id: 'demo-geojson', type: 'geojson', data, style });
console.log('圆选结果：', page.map.queryByCircle([116.397, 39.908], 3000));
console.log('多边形查询：', page.map.queryByPolygon(poly));`),

  C('thematic', 'analysis', '热力图 / 点聚合 / 分级填色',
    '三种专题图一键叠加：热力权重、聚合距离与分级断点图例。',
    ['addHeatmap', 'addCluster', 'addChoropleth'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
${DEMO_DATA_SRC}
const points = data.features
  .filter((f) => f.geometry.type === 'Point')
  .map((f) => [...f.geometry.coordinates, Number(f.properties.pop)]);
page.map.addHeatmap(points, { id: 'demo-heatmap', name: '热力图', weightField: 'weight', radius: 18 });
page.map.addCluster(points, { id: 'demo-cluster', name: '点聚合', distance: 60 });
const choro = page.map.addChoropleth(data, 'pop', {
  id: 'demo-choro', name: '分级填色', breaks: [50, 80], colors: ['#dbeafe', '#60a5fa', '#1d4ed8'],
});
console.log('分级填色图例：', choro.legend);`, '右下角日志面板会打印分级填色图例。'),

  C('thematic-grid-hex', 'analysis', '网格统计 / 六边形聚合',
    'E4/E5 网格统计与六边形聚合，按米制尺度聚合点权重并生成分级图例，支持 2D 伪拉伸阴影。',
    ['addGridStat', 'addHexbin', 'extruded'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 12 } });
const pts = [];
for (let i = 0; i < 60; i += 1) {
  const a = i * 0.7;
  pts.push([
    116.35 + (i % 10) * 0.01 + Math.sin(a) * 0.006,
    39.87 + Math.floor(i / 10) * 0.012 + Math.cos(a) * 0.006,
    10 + (i % 7) * 6,
  ]);
}
const grid = page.map.addGridStat([116.33, 39.85, 116.47, 39.96], 1200, pts, {
  id: 'demo-grid', name: '网格统计', extruded: true,
  colors: ['#fef0d9', '#fdcc8a', '#fc8d59', '#e34a33', '#b30000'],
});
const hex = page.map.addHexbin(pts, {
  id: 'demo-hex', name: '六边形聚合', radius: 800, visible: false,
  colors: ['#edf8fb', '#b3cde3', '#8c96c6', '#8856a7', '#810f7c'],
});
window.__thematic = { grid, hex, page };
console.log('网格图例：', grid.legend, '六边形图例：', hex.legend);`,
    '默认展示网格统计（伪拉伸），日志打印两套图例；控制台可切换 demo-grid / demo-hex 显隐。'),

  C('thematic-isoline', 'analysis', '等值线 / 等值面',
    'E6 规则栅格 Marching Squares 等值线、分级色带与数值标注。',
    ['addIsoline', 'computeIsolines'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 12 } });
const width = 24, height = 20;
const values = [];
for (let r = 0; r < height; r += 1) {
  for (let c = 0; c < width; c += 1) {
    const x = (c - width / 2) / width;
    const y = (r - height / 2) / height;
    values.push(Math.round(100 * Math.exp(-(x * x + y * y) * 8) + 10 * Math.sin(c * 0.5)));
  }
}
const iso = page.map.addIsoline({
  bounds: [116.33, 39.85, 116.47, 39.96], width, height, values,
}, { id: 'demo-iso', interval: 10, legendTitle: '高程等值线' });
window.__thematic = { iso, page };
console.log('等值线图例：', iso.legend);`,
    '等值面按色带填色，等值线按级别加粗并标注数值；日志打印图例。'),

  C('terrain-analysis', 'analysis', '地形高程分析（剖面 / 通视 / 淹没 / 坡度坡向 / 天际线）',
    'D14–D18 地形分析：业务通过 setElevationProvider 注入 DEM，结果按需上图并给出统计、剖面图与分级图例。',
    ['setElevationProvider', 'profile', 'lineOfSight', 'floodSimulate', 'slopeAspect', 'skyline'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.4, 39.92], zoom: 12 } });
// 业务可注入真实 DEM（createTerrariumElevation / createRasterElevation / 自定义采样接口）
page.map.setElevationProvider(sdk.createSyntheticElevation({ center: [116.4, 39.92], amplitude: 650, seed: 3 }));
const AREA = 'POLYGON((116.34 39.86, 116.46 39.86, 116.46 39.98, 116.34 39.98, 116.34 39.86))';
const PROFILE_LINE = 'LINESTRING(116.34 39.89, 116.46 39.95)';
if (!document.getElementById('g-terrain-style')) {
  const st = document.createElement('style');
  st.id = 'g-terrain-style';
  st.textContent = '.g-terrain-bar{display:flex;gap:5px;flex-wrap:wrap}' +
    '.g-terrain-bar button{background:rgba(255,255,255,.94);color:#1e293b;border:1px solid rgba(15,23,42,.14);border-radius:6px;padding:6px 10px;font-size:12px;cursor:pointer;font-family:inherit;box-shadow:0 2px 10px rgba(15,23,42,.14)}' +
    '.g-terrain-bar button.active{background:#2563eb;border-color:#2563eb;color:#fff}' +
    '.g-terrain-card{position:absolute;right:56px;top:14px;z-index:410;width:292px;background:rgba(255,255,255,.96);border:1px solid rgba(15,23,42,.14);border-radius:8px;padding:12px;box-shadow:0 6px 24px rgba(15,23,42,.16);font-size:12px;color:#1e293b}' +
    '.g-terrain-title{font-weight:600;font-size:13px;margin-bottom:6px;color:#0f172a}' +
    '.g-terrain-stat{line-height:1.6;color:#475569;margin-bottom:8px}' +
    '.g-terrain-svg{display:block;width:100%;height:96px;background:#f8fafc;border-radius:5px;margin-bottom:8px}' +
    '.g-terrain-legend{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:11px;color:#475569}' +
    '.g-terrain-legend span{display:inline-flex;align-items:center;gap:4px}' +
    '.g-terrain-legend i{display:inline-block;width:11px;height:11px;border-radius:2px;border:1px solid rgba(15,23,42,.15)}';
  document.head.appendChild(st);
}
const card = document.createElement('div');
card.className = 'g-terrain-card';
document.querySelector('.g-stage').appendChild(card);
const bar = document.createElement('div');
bar.className = 'g-terrain-bar';
controls.appendChild(bar);
let layerIds = [];
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
function legendHtml(legend) {
  return '<div class="g-terrain-legend">' + legend.map(function (i) {
    return '<span><i style="background:' + i.color + '"></i>' + esc(i.label) + '</span>';
  }).join('') + '</div>';
}
function profileSvg(r) {
  const min = r.minElevation, max = r.maxElevation, w = 260, h = 96;
  const xy = function (p) { return [(10 + (p.distance / r.lengthMeters) * (w - 20)).toFixed(1), (h - 12 - ((p.elevation - min) / Math.max(1, max - min)) * (h - 24)).toFixed(1)]; };
  const line = r.points.map(function (p, i) { const c = xy(p); return (i ? 'L' : 'M') + c[0] + ',' + c[1]; }).join(' ');
  return '<svg class="g-terrain-svg" viewBox="0 0 ' + w + ' ' + h + '">' +
    '<path d="' + line + ' L' + (w - 10) + ',' + (h - 12) + ' L10,' + (h - 12) + ' Z" fill="rgba(37,99,235,.16)"/>' +
    '<path d="' + line + '" fill="none" stroke="#2563eb" stroke-width="2"/>' +
    '<text x="10" y="12" font-size="9" fill="#64748b">' + max.toFixed(0) + 'm</text>' +
    '<text x="10" y="' + (h - 3) + '" font-size="9" fill="#64748b">' + min.toFixed(0) + 'm</text></svg>';
}
function losSvg(r) {
  let min = Infinity, max = -Infinity;
  r.samples.forEach(function (p) { min = Math.min(min, p.terrain, p.los); max = Math.max(max, p.terrain, p.los); });
  const w = 260, h = 96, span = Math.max(1, max - min);
  const toY = function (v) { return h - 12 - ((v - min) / span) * (h - 24); };
  const path = function (key) { return r.samples.map(function (p, i) { return (i ? 'L' : 'M') + (10 + (p.distance / r.distanceMeters) * (w - 20)).toFixed(1) + ',' + toY(p[key]).toFixed(1); }).join(' '); };
  return '<svg class="g-terrain-svg" viewBox="0 0 ' + w + ' ' + h + '">' +
    '<path d="' + path('terrain') + ' L' + (w - 10) + ',' + (h - 12) + ' L10,' + (h - 12) + ' Z" fill="#94a3b8" opacity=".45"/>' +
    '<path d="' + path('terrain') + '" fill="none" stroke="#475569" stroke-width="1.5"/>' +
    '<path d="' + path('los') + '" fill="none" stroke="' + (r.visible ? '#16a34a' : '#dc2626') + '" stroke-width="2" stroke-dasharray="4 3"/></svg>';
}
function skylineSvg(r) {
  const w = 260, h = 100, cx = 130, cy = 84, maxA = Math.max(25, r.maxElevationAngle);
  const lines = r.rays.map(function (ray) {
    const a = (ray.azimuth * Math.PI) / 180;
    const len = 8 + (Math.max(0, ray.maxElevationAngle) / maxA) * 64;
    return '<line x1="' + cx + '" y1="' + cy + '" x2="' + (cx + Math.sin(a) * len).toFixed(1) + '" y2="' + (cy - Math.cos(a) * len).toFixed(1) + '" stroke="#2563eb" stroke-width="1.6"/>';
  }).join('');
  return '<svg class="g-terrain-svg" viewBox="0 0 ' + w + ' ' + h + '">' + lines +
    '<circle cx="' + cx + '" cy="' + cy + '" r="3" fill="#dc2626"/>' +
    '<text x="126" y="11" font-size="9" fill="#64748b">北</text></svg>';
}
function render(title, stat, legend, svg) {
  card.innerHTML = '<div class="g-terrain-title">' + title + '</div><div class="g-terrain-stat">' + stat + '</div>' + (svg || '') + legendHtml(legend);
}
async function run(kind) {
  for (const id of layerIds) page.map.removeLayer(id);
  layerIds = [];
  bar.querySelectorAll('button').forEach(function (b) { b.classList.toggle('active', b.dataset.terrain === kind); });
  const id = 'demo-terrain-' + kind;
  layerIds.push(id);
  let result;
  if (kind === 'profile') {
    result = await page.map.profile(PROFILE_LINE, { id, addToMap: true, samples: 96 });
    render('地形剖面 D15', '全长 ' + (result.lengthMeters / 1000).toFixed(2) + ' km · 高程 ' + result.minElevation.toFixed(0) + '–' + result.maxElevation.toFixed(0) + ' m · 爬升 ' + result.totalGain.toFixed(0) + ' m', result.legend, profileSvg(result));
  } else if (kind === 'lineOfSight') {
    result = await page.map.lineOfSight([116.35, 39.90], [116.45, 39.94], { id, addToMap: true, observerHeight: 5 });
    render('通视分析 D14', (result.visible ? '两点通视' : '被山体遮挡 · 最大遮挡 ' + result.maxBlockage.toFixed(0) + ' m · 首遮挡 ' + (result.blockedAt ? result.blockedAt.distance.toFixed(0) + ' m' : '—')) + ' · 距离 ' + (result.distanceMeters / 1000).toFixed(2) + ' km', result.legend, losSvg(result));
  } else if (kind === 'flood') {
    result = await page.map.floodSimulate(AREA, 520, { id, addToMap: true, cols: 36, rows: 36 });
    render('淹没模拟 D16', '水位 520 m · 淹没 ' + result.floodedCells + '/' + result.totalCells + ' 格 · 面积 ' + (result.floodedAreaM2 / 1e6).toFixed(2) + ' km² · 最大水深 ' + result.maxDepth.toFixed(1) + ' m', result.legend, '');
  } else if (kind === 'slope') {
    result = await page.map.slopeAspect(AREA, { id, addToMap: true, cols: 36, rows: 36 });
    render('坡度坡向 D17', '平均坡度 ' + result.avgSlope.toFixed(1) + '° · 最大 ' + result.maxSlope.toFixed(1) + '° · 主导坡向 ' + result.dominantAspect + '°', result.legend, '');
  } else {
    result = await page.map.skyline(116.36, 39.90, { id, addToMap: true, directions: 72, maxDistance: 4000, stepMeters: 100 });
    render('天际线分析 D18', '72 方位 · 最大仰角 ' + result.maxElevationAngle.toFixed(1) + '° · 最小 ' + result.minElevationAngle.toFixed(1) + '° · 平均 ' + result.avgElevationAngle.toFixed(1) + '°', result.legend, skylineSvg(result));
  }
  console.log('地形分析结果：', result.type, result);
}
[['flood', '淹没'], ['slope', '坡度坡向'], ['profile', '剖面'], ['lineOfSight', '通视'], ['skyline', '天际线']].forEach(function (item) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = item[1];
  b.dataset.terrain = item[0];
  b.onclick = function () { void run(item[0]); };
  bar.appendChild(b);
});
void run('flood');
window.__terrain = { page, run };`,
    '默认展示淹没模拟分级面；点击左上角按钮切换剖面/通视/淹没/坡度坡向/天际线，右侧卡片同步显示统计与图表。'),

  C('style-sprite-gradient', 'effects', '图标精灵 / 渐变与图案填充',
    '注册命名 SVG 精灵，样式通过 sprite:// 引用；支持线性/径向渐变与斜线/点阵图案填充。',
    ['createSpriteRegistry', 'fillGradient', 'fillPattern'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const sprites = page.map.sprites;
sprites.register('pin-red', { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="32" viewBox="0 0 24 32"><path d="M12 1C6 1 1 6 1 12c0 8 11 19 11 19s11-11 11-19C23 6 18 1 12 1z" fill="#dc2626"/><circle cx="12" cy="12" r="4" fill="#fff"/></svg>' });
sprites.register('pin-blue', { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="32" viewBox="0 0 24 32"><path d="M12 1C6 1 1 6 1 12c0 8 11 19 11 19s11-11 11-19C23 6 18 1 12 1z" fill="#2563eb"/><circle cx="12" cy="12" r="4" fill="#fff"/></svg>' });
const points = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '精灵点 A' }, geometry: { type: 'Point', coordinates: [116.385, 39.905] } },
  { type: 'Feature', properties: { name: '精灵点 B' }, geometry: { type: 'Point', coordinates: [116.410, 39.905] } },
] };
page.map.addLayer({ id: 'demo-sprite', type: 'geojson', data: points, style: {
  type: 'circle', iconImage: 'sprite://pin-red', iconSize: 0.8, iconAnchor: 'bottom',
  textField: ['get', 'name'], textColor: '#1f2937', textOffset: [0, 18],
} });
const areas = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '渐变面' }, geometry: { type: 'Polygon', coordinates: [[[116.36, 39.88], [116.40, 39.88], [116.40, 39.92], [116.36, 39.92], [116.36, 39.88]]] } },
  { type: 'Feature', properties: { name: '斜线面' }, geometry: { type: 'Polygon', coordinates: [[[116.40, 39.88], [116.44, 39.88], [116.44, 39.92], [116.40, 39.92], [116.40, 39.88]]] } },
] };
page.map.addLayer({ id: 'demo-grad', type: 'geojson', data: areas, style: (f) => f.properties && f.properties.name === '渐变面'
  ? { type: 'fill', fillGradient: { type: 'linear', stops: [{ offset: 0, color: '#60a5fa' }, { offset: 1, color: '#1e3a8a' }] }, fillOutlineColor: '#1e3a8a' }
  : { type: 'fill', fillPattern: { type: 'hatch', color: '#dc2626', backgroundColor: '#fef2f2', size: 12 }, fillOutlineColor: '#dc2626' } });
window.__sprites = sprites;`,
    '左右两块面分别为线性渐变填充与斜线图案填充；两个点位使用注册式 SVG 精灵图标。'),

  C('shell-slots', 'start', '自定义 CSS 插槽',
    'ui.slots / ui.cssVars / ui.customCss 挂载业务控件与作用域样式，updateConfig 可动态更新。',
    ['ui.slots', 'ui.customCss', 'updateConfig'],
`const badge = document.createElement('div');
badge.className = 'my-badge';
badge.textContent = '业务插槽';
const page = createMapPage('#map-root', {
  engine: 'ol', preset: 'standard', view: { center: [116.397, 39.908], zoom: 12 },
  ui: {
    theme: 'light',
    cssVars: { '--wgs-accent': '#7c3aed' },
    customCss: '.wgs-page .my-badge { padding: 4px 10px; border-radius: 6px; background: #7c3aed; color: #fff; font-size: 12px; box-shadow: 0 2px 8px rgba(0,0,0,.15); }',
    slots: { 'toolbar:top-right': badge, 'map:bottom-right': document.createElement('div') },
  },
});
console.log('插槽已挂载：', badge.dataset.wgsSlot);`,
    '工具条右上角出现紫色「业务插槽」标签；强调色由 ui.cssVars 驱动。'),

  // ---------- 图层操作 ----------
  C('layer-ops', 'layers', '样式规则 / 过滤 / 锁定 / 图例',
    '按要素改样式、全局规则、属性过滤、缩放区间、混合模式与图层锁定。',
    ['setStyleByRule', 'setLayerFilter', 'lockLayer'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
${DEMO_DATA_SRC}
${DEMO_STYLE_SRC}
page.map.addLayer({ id: 'demo-geojson', type: 'geojson', data, style });
page.map.setStyleByRule('demo-geojson', (f) => ({
  type: 'circle', circleColor: Number(f.properties && f.properties.pop) > 80 ? '#dc2626' : '#2563eb', circleRadius: 10,
}));
page.map.setLayerFilter('demo-geojson', ['>=', ['get', 'pop'], 40]);
page.map.setLayerMinMaxZoom('demo-geojson', 3, 18);
page.map.layerBlend('demo-geojson', 'normal');
page.map.lockLayer('demo-geojson');
try { page.map.layerBlend('demo-geojson', 'multiply'); } catch { console.log('锁定生效，已阻止样式变更'); }
page.map.unlockLayer('demo-geojson');
console.log('图例：', page.map.getLayerLegend('demo-geojson'));`),

  C('layer-group', 'layers', '图层组与图层树拖拽',
    'layerGroup 将多图层编组统一控制；图层树展示分组层级，支持折叠、组显隐/透明度与拖拽排序入组。',
    ['layerGroup', '图层树', '拖拽'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
page.shell.setPanels({ layers: { position: 'right', opened: true, width: 260 }, layerTreeDraggable: true });
${DEMO_DATA_SRC}
${DEMO_STYLE_SRC}
page.map.addLayer({ id: 'demo-geojson', type: 'geojson', data, style });
page.map.addLabel('LINESTRING(116.35 39.885, 116.45 39.885)', '分组内标注', { id: 'demo-label' });
const group = page.map.layerGroup('演示分组', ['demo-geojson', 'demo-label']);
console.log('图层组已创建，成员：', group.layerIds);

let groupVisible = true;
const btnVisible = document.createElement('button');
btnVisible.className = 'g-btn';
btnVisible.textContent = '隐藏分组';
btnVisible.onclick = () => {
  groupVisible = !groupVisible;
  group.setVisible(groupVisible);
  btnVisible.textContent = groupVisible ? '隐藏分组' : '显示分组';
  console.log(groupVisible ? '分组已显示' : '分组已隐藏');
};
const btnMember = document.createElement('button');
btnMember.className = 'g-btn';
btnMember.textContent = '移出标注';
btnMember.onclick = () => {
  if (group.layerIds.includes('demo-label')) group.removeLayer('demo-label');
  else group.addLayer('demo-label');
  btnMember.textContent = group.layerIds.includes('demo-label') ? '移出标注' : '移入标注';
  console.log('当前分组图层：', group.layerIds);
};
controls.append(btnVisible, btnMember);`, '右侧「图层」面板已展开：可见「演示分组(2)」及组内子图层，支持折叠、组显隐/透明度、同组排序与拖入/拖出分组；左上角按钮可验证分组统一控制。'),

  // ---------- 地图编排 ----------
  C('compare-swipe', 'composition', '卷帘对比（可拖轴）',
    '图层级 prerender/postrender 像素裁剪，卷帘分割线支持鼠标拖动与方向切换。',
    ['swipeCompare', '可拖轴'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 14 } });
${DEMO_DATA_SRC}
${DEMO_STYLE_SRC}
${DEMO_OVERLAY_SRC}
page.map.addLayer({ id: 'demo-geojson', type: 'geojson', data, style });
page.map.addLayer({
  id: 'demo-overlay', type: 'geojson', data: overlay,
  style: { type: 'fill', fillColor: 'rgba(99, 102, 241, 0.32)', fillOutlineColor: '#4f46e5', textField: '规划范围' },
});
page.map.swipeCompare('demo-geojson', 'demo-overlay', {
  position: 50, orientation: 'vertical',
  labelA: '示意数据', labelB: '规划范围',
});
console.log('卷帘已启用，按住中间分割线左右拖动');`, '按住中间竖向分割线左右拖动，对比示意数据图层与规划范围图层。'),

  C('compare-public-wfs', 'composition', '公开 WFS 真实数据卷帘',
    '左侧天地图公开行政区划面 BOUA，右侧公路 LRDL，两图层均来自公开 WFS 服务。',
    ['公开 WFS', 'BOUA vs LRDL', '无需 key'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 10 } });
const url = 'https://gisserver.tianditu.gov.cn/TDTService/wfs';
const polygonTypes = new Set(['TDTService:HYDA', 'TDTService:RESA', 'TDTService:BOUA', 'TDTService:AGNP']);
function load(typeName, id, color) {
  page.map.addWfs(url, typeName, {
    id, name: '天地图公开 · ' + typeName.split(':')[1],
    version: '2.0.0', strategy: 'bbox', count: 40,
    style: polygonTypes.has(typeName)
      ? { type: 'fill', fillColor: color + '66', fillOutlineColor: color }
      : { type: 'line', lineColor: color, lineWidth: 2.2 },
    onSuccess: (features) => console.log('[公开 WFS]', typeName, '本批', features.length, '个要素'),
    onError: (err) => console.log('[公开 WFS]', typeName, '失败：', String(err)),
  });
}
load('TDTService:BOUA', 'pub-boua', '#0d9488');
load('TDTService:LRDL', 'pub-lrdl', '#dc2626');
page.map.swipeCompare('pub-boua', 'pub-lrdl', {
  position: 50, orientation: 'vertical', labelA: '行政区划面 BOUA', labelB: '公路 LRDL',
});`, '数据加载依赖公网响应速度，稍等数秒后拖动卷帘轴对比。'),

  C('layout-panes', 'composition', '多窗格分屏联动',
    'multiPaneLayout 创建两个独立视口窗格，主图与窗格支持实时视图同步，也可随时关闭联动各自缩放。',
    ['multiPaneLayout', 'sync'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 11 } });
${DEMO_DATA_SRC}
${DEMO_STYLE_SRC}
${DEMO_OVERLAY_SRC}
page.map.addLayer({ id: 'demo-geojson', type: 'geojson', data, style });
page.map.addLayer({
  id: 'demo-overlay', type: 'geojson', data: overlay,
  style: { type: 'fill', fillColor: 'rgba(99, 102, 241, 0.32)', fillOutlineColor: '#4f46e5', textField: '规划范围' },
});
const panes = page.map.multiPaneLayout({
  panes: [
    { id: 'pane-a', title: '窗格 A · 示意点位 / 线 / 面', center: [116.397, 39.908], zoom: 9, layers: ['demo-geojson'] },
    { id: 'pane-b', title: '窗格 B · 规划范围', center: [116.397, 39.908], zoom: 12, layers: ['demo-overlay'] },
  ],
  sync: true,
});
const btn = document.createElement('button');
btn.className = 'g-btn';
btn.textContent = panes.syncEnabled ? '关闭视图联动' : '开启视图联动';
btn.onclick = () => {
  panes.setSync(!panes.syncEnabled);
  btn.textContent = panes.syncEnabled ? '关闭视图联动' : '开启视图联动';
  console.log(panes.syncEnabled ? '视图联动已开启：拖动任一窗格同步全部视图' : '视图联动已关闭：各窗格可独立缩放');
};
controls.appendChild(btn);
console.log('多窗格已创建，拖动任一窗格可联动主图与另一窗格');`, '拖动任一窗格或主图可实时联动其它视图；点击左上角「关闭视图联动」后可分别缩放两窗格。'),

  C('layout-diff', 'composition', '差异高亮',
    'differenceHighlight 计算两个多边形的差异区域并以红色高亮；蓝/绿为参与对比的原始多边形。',
    ['differenceHighlight'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const wktA = 'POLYGON((116.36 39.89, 116.40 39.89, 116.40 39.93, 116.36 39.93, 116.36 39.89))';
const wktB = 'POLYGON((116.38 39.91, 116.42 39.91, 116.42 39.95, 116.38 39.95, 116.38 39.91))';
page.map.addWkt(wktA, { id: 'poly-a', autoFit: false, style: { type: 'fill', fillColor: 'rgba(37, 99, 235, 0.14)', fillOutlineColor: '#2563eb', textField: '多边形 A' } });
page.map.addWkt(wktB, { id: 'poly-b', autoFit: false, style: { type: 'fill', fillColor: 'rgba(16, 185, 129, 0.14)', fillOutlineColor: '#059669', textField: '多边形 B' } });
let h = page.map.differenceHighlight(wktA, wktB, { id: 'demo-diff' });
console.log('A 减 B 的差异图层：', h.layerId, '要素数：', h.result.features.length);
let shown = true;
const btn = document.createElement('button');
btn.className = 'g-btn';
btn.textContent = '关闭差异高亮';
btn.onclick = () => {
  shown = !shown;
  btn.textContent = shown ? '关闭差异高亮' : '显示差异高亮';
  if (shown) h = page.map.differenceHighlight(wktA, wktB, { id: 'demo-diff' });
  else h.remove();
};
controls.appendChild(btn);`, '红色区域为「多边形 A 减去多边形 B」的差异部分，点击左上角按钮可切换显示。'),

  C('layout-inset', 'composition', '画中画与放大镜',
    'insetMap 画中画跟随主图视野并用红框标出主图范围；magnifier 提供 3x 实时跟随放大透镜。',
    ['insetMap', 'magnifier'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
${DEMO_OVERLAY_SRC}
page.map.addLayer({
  id: 'demo-overlay', type: 'geojson', data: overlay,
  style: { type: 'fill', fillColor: 'rgba(99, 102, 241, 0.32)', fillOutlineColor: '#4f46e5', textField: '规划范围' },
});
const inset = page.map.insetMap([116.36, 39.87, 116.44, 39.95], { title: '画中画（跟随主图）', size: [200, 140] });
const mag = page.map.magnifier(116.397, 39.908, 3, { size: 140 });
const btn = document.createElement('button');
btn.className = 'g-btn';
btn.textContent = '关闭画中画跟随';
btn.onclick = () => {
  inset.setSync(!inset.syncEnabled);
  btn.textContent = inset.syncEnabled ? '关闭画中画跟随' : '开启画中画跟随';
};
controls.appendChild(btn);`, '拖动或缩放主图，画中画与放大镜实时跟随；点击左上角按钮可对比关闭跟随的效果。'),

  C('layout-overview', 'composition', '鹰眼与响应式布局',
    'overviewMap 创建鹰眼控件；responsiveLayout 根据容器尺寸自适应。',
    ['overviewMap', 'responsiveLayout'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
${DEMO_OVERLAY_SRC}
page.map.addLayer({
  id: 'demo-overlay', type: 'geojson', data: overlay,
  style: { type: 'fill', fillColor: 'rgba(99, 102, 241, 0.32)', fillOutlineColor: '#4f46e5', textField: '规划范围' },
});
let on = true;
page.map.overviewMap({ enabled: true, collapsed: false, size: [180, 120] });
page.map.responsiveLayout();
const btn = document.createElement('button');
btn.className = 'g-btn';
btn.textContent = '开关鹰眼';
btn.onclick = () => {
  on = !on;
  page.map.overviewMap({ enabled: on, collapsed: false, size: [180, 120] });
  console.log('鹰眼：', on ? '开启' : '关闭');
};
controls.appendChild(btn);`, '点击左上角「开关鹰眼」可切换右下角鹰眼控件。'),

  // ---------- 时序、视图与导出 ----------
  C('timeline', 'time-view', '时间轴与图层绑定',
    'createTimeline 挂载时间轴 UI，bindTimelineToLayers 按时间过滤图层要素。',
    ['createTimeline', 'bindTimelineToLayers'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
${DEMO_DATA_SRC}
${DEMO_STYLE_SRC}
page.map.addLayer({ id: 'demo-geojson', type: 'geojson', data, style });
const tl = page.map.createTimeline({
  frames: ['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04'],
  initialTime: '2024-01-01',
});
tl.bindTimelineToLayers(['demo-geojson']);
console.log('时间轴已挂载并绑定 demo-geojson');`, '拖动时间轴滑块或点播放键，观察图层要素随时间变化。'),

  C('viewport-timeline', 'time-view', '视口驱动大数据量时间轴',
    'createViewportTimeline 按地图可视范围检索模拟数据（10 万条），注册式下拉与过滤条件、播放与选中属性透传；业务只需实现 ViewportDataProvider。',
    ['createViewportTimeline', 'ViewportDataProvider', 'filters'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 10 } });
${MOCK_VIEWPORT_BODY}

const info = document.createElement('div');
info.className = 'g-basemap-switch';
info.style.cssText = 'display:block;max-width:300px;font-size:11px;line-height:1.5;';
info.textContent = '等待选中节点…';
const denseBtn = document.createElement('button');
denseBtn.type = 'button';
denseBtn.textContent = '高密度压力（2000 节点）';
denseBtn.style.cssText = 'margin-left:6px;';
controls.append(info, denseBtn);
hint('');

const provider = createMockViewportProvider(100000);
const baseFilters = [
  { kind: 'select', key: 'category', label: '类别', options: [
    { value: 'A', label: 'A 类' }, { value: 'B', label: 'B 类' },
    { value: 'C', label: 'C 类' }, { value: 'D', label: 'D 类' },
  ] },
  { kind: 'select', key: 'source', label: '来源', dynamic: true },
  { kind: 'range', key: 'resolution', label: '分辨率', min: 0, max: 30, suffix: 'm' },
  { kind: 'dateRange', key: 'date', label: '日期' },
];
let tl = null;
function mountTimeline(p, dense) {
  if (tl) tl.destroy();
  tl = sdk.createViewportTimeline(page, {
    provider: p,
    minZoom: 3,
    maxNodes: dense ? 4000 : 2000,
    filters: dense ? [
      ...baseFilters,
      { kind: 'select', key: 'f5', label: '传感器', options: [{ value: 'X', label: 'X' }] },
      { kind: 'select', key: 'f6', label: '级别', options: [{ value: 'L1', label: 'L1' }] },
      { kind: 'range', key: 'f7', label: '云量', min: 0, max: 100, suffix: '%' },
      { kind: 'range', key: 'f8', label: '评分', min: 0, max: 100 },
      { kind: 'dateRange', key: 'f9', label: '归档' },
      { kind: 'text', key: 'f10', label: '关键字', placeholder: '输入' },
    ] : baseFilters,
    playback: { enabled: true, intervalMs: 260 },
    onSelect(e) {
      const d = e.datum || {};
      info.innerHTML = '<b>选中节点</b> ' + new Date(e.time).toISOString().slice(0, 10) +
        ' · ' + e.bucket.count + ' 条<br>视口：[' + e.extent.map((v) => v.toFixed(2)).join(', ') + ']<br>属性：' + JSON.stringify(d);
    },
    onCandidates(e) {
      console.log('候选属性：', e.candidates.length, '条', e.candidates.slice(0, 3));
    },
  });
  window.__viewportTimeline = tl;
}
mountTimeline(provider, false);

denseBtn.addEventListener('click', () => {
  const n = 2000;
  const start = Date.UTC(2020, 0, 1);
  const denseProvider = {
    async query(q) {
      window.__lastQueryTimeRange = q.timeRange || null;
      const buckets = [];
      for (let i = 0; i < n; i++) {
        const t = start + i * 86400000;
        buckets.push({ key: 'day:' + t, time: t, count: 1 + (i * 37) % 120,
          representative: { time: t, id: 'DENSE-' + i, source: 'S' + (i % 12) } });
      }
      return { buckets, hasMore: false, total: n };
    },
    async fetchCandidates() { return []; },
  };
  mountTimeline(denseProvider, true);
  console.log('高密度压力：2000 个时间节点 + 10 个注册筛选条件');
});
console.log('视口时间轴已就绪，模拟数据 100000 条，仅检索当前地图窗口');`,
    '缩放或拖动地图观察时间节点随可视范围变化；点「高密度压力」查看 2000 节点、密度概览条、缩放聚焦与筛选折叠。'),

  C('map-composer', 'time-view', '在线制图出图',
    '参考 ol-ext PrintDialog：幅面/方向/边距/DPI/比例尺、标题、图例、指北针、经纬网、水印与 PNG/JPEG/PDF/打印。',
    ['createMapComposer', 'ComposerConfig', 'exportBlob'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 12 } });
${DEMO_DATA_SRC}
${DEMO_STYLE_SRC}
page.map.addLayer({
  id: 'composer-demo', type: 'geojson', data, style,
  legend: [
    { label: '重点点位', color: '#dc2626', shape: 'circle' },
    { label: '一般点位', color: '#2563eb', shape: 'circle' },
    { label: '示例线', color: '#059669', shape: 'line' },
    { label: '示例面', color: 'rgba(245, 158, 11, 0.45)', shape: 'fill' },
  ],
});
const composer = sdk.createMapComposer(page, {
  open: true,
  config: {
    title: '在线制图出图示例',
    subtitle: '幅面 · 比例尺 · 图例 · 指北针 · 经纬网',
    credit: 'WebGIS SDK',
    watermark: '内部资料',
    grid: true,
    legend: true,
    legendAnchor: 'bottom-right',
    northArrow: true,
    dpi: 150,
  },
  onExport(blob, format) { console.log('已导出', format, blob.size, 'bytes'); },
});
window.__mapComposer = composer;
console.log('制图面板已打开，修改参数即时预览，点击 PNG / JPEG / PDF 出图');`,
    '右上角修改幅面、方向、比例尺、标题与整饰项，预览即时刷新；点击 PNG / JPEG / PDF 导出或打印。'),

  C('trajectory', 'time-view', '轨迹回放',
    'addTrajectoryPlayback 按时间节点插值播放移动点与轨迹线。',
    ['addTrajectoryPlayback'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const track = page.map.addTrajectoryPlayback([
  { time: '2024-01-01', lngLat: [116.36, 39.89] },
  { time: '2024-01-02', lngLat: [116.39, 39.91] },
  { time: '2024-01-03', lngLat: [116.42, 39.93] },
  { time: '2024-01-04', lngLat: [116.45, 39.90] },
], { autoPlay: true, speed: 1 });
console.log('轨迹回放已启动：', track.id, track.layerId);`),

  C('frames-export', 'time-view', '逐帧导出与状态序列化',
    'exportTimelineFrames / exportPdf / toKml / serializeState / restoreState，导出结果与状态变化直接可见。',
    ['exportPdf', 'toKml', 'serializeState'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const data = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { name: '示例点 A', pop: 88 }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
    { type: 'Feature', properties: { name: '示例点 B', pop: 96 }, geometry: { type: 'Point', coordinates: [116.397, 39.916] } },
    { type: 'Feature', properties: { name: '示例点 C', pop: 62 }, geometry: { type: 'Point', coordinates: [116.390, 40.015] } },
    { type: 'Feature', properties: { name: '示例线', pop: 70 }, geometry: { type: 'LineString', coordinates: [[116.37, 39.895], [116.43, 39.895]] } },
    { type: 'Feature', properties: { name: '示例面', pop: 55 }, geometry: { type: 'Polygon', coordinates: [[[116.38, 39.90], [116.41, 39.90], [116.41, 39.92], [116.38, 39.92], [116.38, 39.90]]] } },
  ],
};
const style = (f) => {
  const t = f.geometry && f.geometry.type;
  const text = { textField: ['get', 'name'], textColor: '#1f2937', textSize: 12, textHaloColor: '#ffffff', textHaloWidth: 2, textOffset: [0, 14] };
  if (t === 'Point') return { type: 'circle', circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 0, 6, 100, 15], circleColor: ['case', ['>', ['get', 'pop'], 80], '#dc2626', '#2563eb'], circleStrokeColor: '#ffffff', circleStrokeWidth: 2, ...text };
  if (t === 'LineString') return { type: 'line', lineColor: '#f59e0b', lineWidth: 3, ...text };
  return { type: 'fill', fillColor: 'rgba(37,99,235,0.15)', fillOutlineColor: '#2563eb', ...text };
};
page.map.addLayer({ id: 'demo-geojson', type: 'geojson', data, style, autoFit: false });

// 三个时相各带一个高亮标记：切换时间轴时画面变化，导出帧才各不相同
const frames = ['2024-01-01', '2024-01-02', '2024-01-03'];
const phases = [
  { coord: [116.397, 39.908], color: '#dc2626', label: '01-01' },
  { coord: [116.397, 39.916], color: '#2563eb', label: '01-02' },
  { coord: [116.390, 40.015], color: '#059669', label: '01-03' },
];
phases.forEach((p, i) => {
  page.map.addWkt('POINT(' + p.coord[0] + ' ' + p.coord[1] + ')', {
    id: 'frame-' + i, autoFit: false, visible: i === 0,
    style: { type: 'circle', circleRadius: 18, circleColor: p.color, circleStrokeColor: '#ffffff', circleStrokeWidth: 3,
      textField: '第 ' + (i + 1) + ' 帧 ' + p.label, textColor: '#111827', textSize: 12, textOffset: [0, 28] },
  });
});
page.map.createTimeline({
  frames, initialTime: frames[0],
  onTimeChange: (t) => {
    const idx = frames.reduce((best, f, i) => Math.abs(Date.parse(f) - t) < Math.abs(Date.parse(frames[best]) - t) ? i : best, 0);
    phases.forEach((_, i) => page.map.setLayerVisible('frame-' + i, i === idx));
  },
});

// 左上角结果面板：导出缩略图预览、下载链接与状态恢复对比
const box = document.createElement('div');
box.style.cssText = 'background:rgba(255,255,255,.96);border:1px solid rgba(15,23,42,.14);border-radius:8px;padding:10px;box-shadow:0 2px 10px rgba(15,23,42,.14);font-size:12px;color:#1e293b;max-width:316px;';
const bar = document.createElement('div');
bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
const out = document.createElement('div');
out.style.cssText = 'margin-top:8px;line-height:1.5;';
out.textContent = '当前时间轴第 1 帧；拖动下方时间轴或点击按钮查看导出结果与状态恢复效果。';
box.append(bar, out);
controls.appendChild(box);
function addBtn(text, fn) {
  const b = document.createElement('button');
  b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b);
  return b;
}
function linkFor(blob, filename, label) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.textContent = label;
  a.style.cssText = 'display:block;margin-top:6px;color:#2468F2;text-decoration:none;';
  return a;
}
addBtn('导出 3 帧 PNG', async () => {
  out.textContent = '正在逐帧导出…';
  const blobs = await page.map.exportTimelineFrames();
  out.innerHTML = '';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:6px;';
  blobs.forEach((blob, i) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'frame-' + (i + 1) + '.png';
    a.title = '下载第 ' + (i + 1) + ' 帧（' + Math.round(blob.size / 1024) + ' KB）';
    a.innerHTML = '<img src="' + url + '" style="width:94px;height:60px;object-fit:cover;border:1px solid #cbd5e1;border-radius:4px;display:block"><span style="font-size:11px;color:#475569">第 ' + (i + 1) + ' 帧</span>';
    row.appendChild(a);
  });
  out.appendChild(row);
  console.log('逐帧导出完成：', blobs.length, '帧');
});
addBtn('导出 PDF', async () => {
  const pdf = await page.map.exportPdf({ autoDownload: false, title: 'WebGIS SDK Demo' });
  out.textContent = '';
  out.appendChild(linkFor(pdf, 'webgis-map.pdf', 'PDF 已生成（' + Math.round(pdf.size / 1024) + ' KB），点击下载'));
  console.log('PDF 字节数：', pdf.size);
});
addBtn('导出 KML', () => {
  const kml = page.map.toKml('demo-geojson');
  const blob = new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' });
  out.textContent = '';
  out.appendChild(linkFor(blob, 'demo-geojson.kml', 'KML 已生成（' + kml.length + ' 字符），点击下载'));
});
let snap = null;
addBtn('快照 → 半透明', () => {
  snap = page.map.serializeState();
  page.map.setLayerOpacity('demo-geojson', 0.15);
  out.textContent = '已 serializeState 保存快照，并将 demo-geojson 透明度设为 0.15（地图已变淡）。';
  console.log('状态快照：', snap.center, 'zoom', snap.zoom, '图层数', snap.layers.length);
});
addBtn('恢复快照', () => {
  if (!snap) { out.textContent = '请先点击「快照 → 半透明」。'; return; }
  page.map.restoreState(snap);
  const op = (page.map.getLayer('demo-geojson') || {}).opacity;
  out.textContent = '已 restoreState 恢复快照：透明度 ' + op + '，视图中心 ' + JSON.stringify(snap.center) + '，缩放 ' + snap.zoom + '。';
  console.log('恢复后的透明度：', op);
});`, '点击左上角按钮导出 3 帧 PNG 缩略图 / PDF / KML，并用「快照 → 半透明」「恢复快照」观察状态序列化效果；拖动时间轴可切换时相标记。'),

  C('view-locate', 'time-view', '定位 / 视图历史 / 旋转 / 漫游',
    'flyTo、viewHistory、lockView、rotateView、animateAlong、showLocation 组合演示。',
    ['flyTo', 'viewHistory', 'showLocation'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 11 } });
const history = page.map.viewHistory();
page.map.flyTo([116.42, 39.92], { zoom: 12 });
setTimeout(() => { if (history.canBack()) history.back(); }, 600);
const lock = page.map.lockView({ allowZoom: true });
lock.unlock();
const along = page.map.animateAlong([[116.37, 39.89], [116.42, 39.93]], { duration: 1200, followBearing: true });
setTimeout(() => along.stop(), 1400);
const loc = page.map.showLocation(116.397, 39.908, { pulse: true });
page.map.setLocateStyle({ circleColor: '#059669', pulse: true });
setTimeout(() => page.map.rotateView(30), 900);
console.log('视图历史 / 锁定 / 漫游 / 定位 / 旋转已依次触发', loc.layerId);`),

  C('popup-measure', 'time-view', '弹窗与测角',
    'addPopup 创建 HTML 弹窗（自动转义）；measure-angle 工具条测角。',
    ['addPopup', 'measure-angle'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
page.updateConfig({
  toolbar: { position: 'top-right', orientation: 'vertical',
    items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen', '-', 'measure-angle'] },
});
page.map.addPopup([116.397, 39.908], '<div class="wgs-popup-title">示例位置</div><div>addPopup 创建的 HTML 弹窗，内容已做安全转义。</div>', {
  anchor: 'bottom', maxWidth: 300,
});
page.getTool('measure-angle').activate();
console.log('弹窗已创建，测角工具已激活（连续点击三点）');`, '激活测角后在地图上连续点击三点。'),

  // ---------- OGC 与公开服务 ----------
  C('service-public-wfs', 'services', '天地图公开 WFS（无需 key）',
    '国家基础地理信息中心公开 WFS 2.0 / GeoJSON，支持公路、铁路、水系、行政区等图层。',
    ['WFS 2.0', '公开服务', '无需 key'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 10 } });
const url = 'https://gisserver.tianditu.gov.cn/TDTService/wfs';
page.map.addWfs(url, 'TDTService:LRDL', {
  id: 'pub-lrdl', name: '天地图公开 · 公路 LRDL',
  version: '2.0.0', strategy: 'bbox', count: 40,
  style: { type: 'line', lineColor: '#dc2626', lineWidth: 2.2 },
  onSuccess: (features) => console.log('[公开 WFS] 公路本批要素数：', features.length),
  onError: (err) => console.log('[公开 WFS] 失败：', String(err)),
});`),

  C('service-eox-wmts', 'services', 'EOX WMTS Capabilities 测试',
    '实测 https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml（56 图层，CORS 开放）。',
    ['WMTS 1.0.0', 'EOX', '外部实测'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 6 } });
const capUrl = 'https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml';
try {
  const cap = await page.map.getWmtsCapabilities(capUrl);
  console.log('EOX Capabilities：', cap.serviceTitle, '共', cap.layers.length, '个图层');
  const target = cap.layers.find((l) => l.identifier === 's2cloudless-2020_3857') || cap.layers[0];
  if (target) {
    page.map.addWmtsFromCapabilities(capUrl, target.identifier, {
      id: 'eox-wmts', name: 'EOX · ' + (target.title || target.identifier),
      capabilities: cap, zIndex: 1,
      onError: (err) => console.log('瓦片加载失败：', String(err)),
    });
    console.log('已按 Capabilities 加载图层：', target.identifier);
  }
} catch (err) {
  console.log('Capabilities 获取失败：', String(err));
}`, '仅本地协议联调使用，不用于对外发布底图；需遵守 EOX 署名与非商业许可。'),

  C('service-arcgis', 'services', 'ArcGIS WMS + WFS 测试',
    '实测 SampleWorldCities MapServer：WMS 1.3.0 GetMap 与 WFS 1.1.0 GML3.1.1。',
    ['WMS 1.3.0', 'WFS 1.1.0', '外部实测'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [15, 30], zoom: 2 } });
const wms = 'https://sampleserver6.arcgisonline.com/arcgis/services/SampleWorldCities/MapServer/WMSServer';
const wfs = 'https://sampleserver6.arcgisonline.com/arcgis/services/SampleWorldCities/MapServer/WFSServer';
page.map.addWms(wms, { LAYERS: '0,2', FORMAT: 'image/png', TRANSPARENT: true },
  { id: 'arc-wms', name: 'ArcGIS WMS · World Cities', zIndex: 2,
    onError: (e) => console.log('[WMS] 失败：', String(e)) });
page.map.addWfs(wfs, 'esri:Cities', {
  id: 'arc-wfs', name: 'ArcGIS WFS · esri:Cities (GML3.1.1)',
  version: '1.1.0', outputFormat: 'text/xml; subtype=gml/3.1.1',
  featureNS: 'http://www.esri.com', strategy: 'bbox', maxFeatures: 30,
  style: { type: 'circle', circleColor: '#f97316', circleRadius: 6, circleStrokeColor: '#fff', circleStrokeWidth: 1.5 },
  onSuccess: (f) => console.log('[WFS 1.1.0 GML3.1.1] 本批要素数：', f.length),
  onError: (e) => console.log('[WFS] 失败：', String(e)),
});`, '该服务不支持 GeoJSON 与 GML3.2；WFS 用 1.1.0 + GML3.1.1 + featureNS 可正常返回城市点要素。'),

  C('service-mvt', 'services', 'MapLibre demotiles MVT 测试',
    '实测 https://demotiles.maplibre.org/tiles/{z}/{x}/{y}.pbf（CORS *，含 style.json）。',
    ['MVT', 'Vector Tiles', '外部实测'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [17.65, 32.95], zoom: 3 } });
try {
  await page.map.addMvt(
    'https://demotiles.maplibre.org/tiles/{z}/{x}/{y}.pbf',
    'https://demotiles.maplibre.org/style.json',
    { id: 'demo-mvt', name: 'MapLibre demotiles (MVT)', zIndex: 1 }
  );
  console.log('MVT 矢量瓦片已加载');
} catch (err) {
  console.log('MVT 加载失败：', String(err));
}`, '仅本地协议联调使用；涉及全球矢量数据，不用于对外发布底图。'),

  C('service-ogc-batch', 'services', 'OGC API / TMS / TileJSON / CSW / WPS',
    '本地模拟服务批量并发调度、逐层单选切换、目录检索与 WPS 执行结果解析；右侧图层面板可自由勾选显隐。',
    ['addServiceBatch', 'CSW', 'WPS'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 11 } });
const services = [
  { id: 'tms', label: 'TMS 瓦片', method: 'addTms', args: ['/mock-ogc/tiles/{z}/{-y}/{x}.png'], layerId: 'demo-tms' },
  { id: 'tilejson', label: 'TileJSON', method: 'addTileJson', args: ['/mock-ogc/tilejson.json'], layerId: 'demo-tilejson' },
  { id: 'ogc-features', label: 'OGC API Features', method: 'addOgcApiFeatures', args: ['/mock-ogc/ogc', 'places'], layerId: 'demo-ogc-features' },
  { id: 'ogc-tiles', label: 'OGC API Tiles', method: 'addOgcApiTiles', args: ['/mock-ogc/ogc'], layerId: 'demo-ogc-tiles' },
  { id: 'ogc-maps', label: 'OGC API Maps', method: 'addOgcApiMaps', args: ['/mock-ogc/ogc'], layerId: 'demo-ogc-maps' },
];
const batch = await page.map.addServiceBatch(services.map((s) => ({
  method: s.method, args: s.args, opts: { id: s.layerId, visible: false }, id: s.id,
})), { concurrency: 3 });
services.forEach((s) => { const def = page.map.getLayer(s.layerId); if (def) def.name = s.label; });
page.shell.setPanels({ layers: { position: 'right', opened: true, width: 250 } });

const csw = await page.map.addCsw('/mock-ogc/csw', { q: '北京' });
const wps = page.map.addWps('/mock-ogc/wps', 'buffer');
const wpsResult = await wps.getResult();

const box = document.createElement('div');
box.style.cssText = 'background:rgba(255,255,255,.96);border:1px solid rgba(15,23,42,.14);border-radius:8px;padding:10px;box-shadow:0 2px 10px rgba(15,23,42,.14);font-size:12px;color:#1e293b;max-width:316px;';
const bar = document.createElement('div');
bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
const info = document.createElement('div');
info.style.cssText = 'margin-top:8px;line-height:1.55;';
box.append(bar, info);
controls.appendChild(box);
const buttons = services.map((s, i) => {
  const b = document.createElement('button');
  b.className = 'g-btn'; b.textContent = s.label;
  b.onclick = () => select(i);
  bar.appendChild(b);
  return b;
});
function select(i) {
  services.forEach((s, j) => page.map.setLayerVisible(s.layerId, j === i));
  buttons.forEach((b, j) => b.classList.toggle('active', j === i));
  const s = services[i];
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  info.innerHTML = '<b>当前显示：' + s.label + '</b><br>批量并发调度：' + batch.succeeded.length + '/' + batch.total + ' 成功（并发 3）<br>' +
    'CSW 目录检索（q=北京）：' + csw.total + ' 条 — ' + csw.records.map((r) => esc(r.title)).join('、') + '<br>' +
    'WPS buffer 状态：' + wps.status() + (wpsResult ? '，结果：' + esc(String(wpsResult).slice(0, 76)) + '…' : '（本地模拟服务无输出要素）');
  console.log('当前服务：', s.label, '批次成功：', batch.succeeded.length + '/' + batch.total, 'CSW：', csw.total, 'WPS：', wps.status());
}
select(0);`,
    '左上角逐个切换 TMS / TileJSON / OGC API Features / Tiles / Maps，一次只显示一个服务层避免叠加；右侧图层面板可自由勾选显隐与透明度，面板同时展示 CSW 与 WPS 结果。'),

  // ---------- 纹理与动效 ----------
  C('effects-pattern', 'effects', '纹理填充与图标叠加',
    'addPatternFill / addWktImageTrack / addImageOverlay / addMarkerIcon / addSpriteAnimation。',
    ['addPatternFill', 'addMarkerIcon'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const line = 'LINESTRING(116.35 39.88,116.39 39.90,116.44 39.92)';
const poly = 'POLYGON((116.34 39.86,116.42 39.86,116.42 39.92,116.34 39.92,116.34 39.86))';
const tileSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="rgba(14,165,233,0.28)"/><path d="M0 0l24 24M24 0L0 24" stroke="#0284c7" stroke-width="2"/></svg>';
const tileUrl = 'data:image/svg+xml;base64,' + btoa(tileSvg);
const svgIcon = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIzMCI+PHBhdGggZD0iTTEyIDAgQzUgMCAwIDUgMCAxMiAwIDIxIDEyIDMwIDEyIDMwIEMxMiAzMCAyNCAyMSAyNCAxMiAyNCA1IDE5IDAgMTIgMFoiIGZpbGw9IiNmOTczMTYiLz48L3N2Zz4=';
page.map.addPatternFill(poly, tileUrl, { id: 'demo-pattern', fallbackColor: '#0ea5e9' });
page.map.addWktImageTrack(line, tileUrl, { id: 'demo-track', spacing: 36 });
page.map.addImageOverlay([116.35, 39.87, 116.43, 39.93], tileUrl, { id: 'demo-img', opacity: 0.3 });
page.map.addMarkerIcon(116.397, 39.908, svgIcon, { id: 'demo-marker', size: [24, 30] });
page.map.addSpriteAnimation(116.41, 39.90, [tileUrl], { id: 'demo-sprite' });
console.log('纹理填充 / 沿线图片 / 图标 / 精灵动画已创建');`),

  C('effects-animation', 'effects', '流动线 / 脉冲 / 飞线 / 雷达 / 水波',
    '实时动效图层与 pause / resume 控制，支持单项查看避免多种动效叠加。',
    ['addFlowLine', 'addFlyLine', 'addRadarScan'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const line = 'LINESTRING(116.35 39.88,116.39 39.90,116.44 39.92)';
const effects = [
  { id: 'demo-flow', label: '流动线', create: () => page.map.addFlowLine(line, { id: 'demo-flow', color: '#38bdf8', speed: 120 }) },
  { id: 'demo-pulse', label: '脉冲点', create: () => page.map.addPulsePoint(116.397, 39.908, { id: 'demo-pulse', color: '#ef4444' }) },
  { id: 'demo-fly', label: '飞线', create: () => page.map.addFlyLine([116.34, 39.86], [116.45, 39.94], { id: 'demo-fly', color: '#f97316' }) },
  { id: 'demo-radar', label: '雷达扫描', create: () => page.map.addRadarScan(116.39, 39.90, { id: 'demo-radar', color: '#22c55e' }) },
  { id: 'demo-wave', label: '水波', create: () => page.map.addWaterWave('POLYGON((116.36 39.88,116.40 39.88,116.40 39.91,116.36 39.91,116.36 39.88))', { id: 'demo-wave' }) },
];
const handles = effects.map((e) => e.create());

const box = document.createElement('div');
box.style.cssText = 'background:rgba(255,255,255,.96);border:1px solid rgba(15,23,42,.14);border-radius:8px;padding:10px;box-shadow:0 2px 10px rgba(15,23,42,.14);font-size:12px;color:#1e293b;max-width:316px;';
const bar = document.createElement('div');
bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
const status = document.createElement('div');
status.style.cssText = 'margin-top:8px;line-height:1.5;';
box.append(bar, status);
controls.appendChild(box);
let solo = null;
let paused = false;
const buttons = effects.map((e, i) => {
  const b = document.createElement('button');
  b.className = 'g-btn'; b.textContent = e.label;
  b.onclick = () => { solo = solo === i ? null : i; sync(); };
  bar.appendChild(b); return b;
});
const addCtrl = (text, fn) => {
  const b = document.createElement('button');
  b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); return b;
};
addCtrl('全部', () => { solo = null; sync(); });
const pauseBtn = addCtrl('暂停全部', () => {
  paused = !paused;
  handles.forEach((h) => (paused ? h.pause() : h.resume()));
  sync();
});
function sync() {
  effects.forEach((e, i) => page.map.setLayerVisible(e.id, solo === null || solo === i));
  buttons.forEach((b, i) => b.classList.toggle('active', solo === null || solo === i));
  pauseBtn.textContent = paused ? '恢复全部' : '暂停全部';
  status.textContent = solo === null
    ? '当前显示全部 5 种实时动效；点击单项可单独查看，「暂停全部 / 恢复全部」控制动画。'
    : '当前仅显示：' + effects[solo].label + '（再点一次或点「全部」恢复）';
}
sync();
console.log('流动线 / 脉冲 / 飞线 / 雷达 / 水波已创建，支持单项查看与暂停恢复');`,
    '5 种动效实时循环播放；点击左上角单项按钮可只看一种，或点「暂停全部 / 恢复全部」控制动画。'),

  // ---------- 交互与三维扩展 ----------
  C('interaction', 'extensions', '悬停 / 右键 / 选择 / 编辑 / 吸附',
    'hoverTooltip、addContextMenu、selectMode(multi)、editFeature、snapToFeature 组合；编辑结果可提交写回原图层。',
    ['hoverTooltip', 'selectMode', 'editFeature', 'snapToFeature'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
${DEMO_DATA_SRC}
${DEMO_STYLE_SRC}
page.map.addLayer({ id: 'demo-geojson', type: 'geojson', data, style, autoFit: false });

const tip = page.map.hoverTooltip({ title: '{name}', delay: 40 });
const snap = page.map.snapToFeature({ pixelTolerance: 12, type: 'vertex,edge' });

const box = document.createElement('div');
box.style.cssText = 'background:rgba(255,255,255,.96);border:1px solid rgba(15,23,42,.14);border-radius:8px;padding:10px;box-shadow:0 2px 10px rgba(15,23,42,.14);font-size:12px;color:#1e293b;max-width:316px;';
const bar = document.createElement('div');
bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
const status = document.createElement('div');
status.style.cssText = 'margin-top:8px;line-height:1.5;';
box.append(bar, status);
controls.appendChild(box);
function addBtn(text, fn) {
  const b = document.createElement('button');
  b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b);
  return b;
}

let sel = null;
function toggleSelect() {
  if (sel) { sel.destroy(); sel = null; status.textContent = '多选模式已关闭，当前可编辑顶点。'; }
  else {
    sel = page.map.selectMode('multi', { onChange: (items) => {
      status.textContent = '当前选中 ' + items.length + ' 个要素（Shift / Ctrl 可多选）。';
      console.log('当前选中：', items.length);
    } });
    status.textContent = '多选模式已开启：点击要素选中，Shift / Ctrl 多选。';
  }
}
const menu = page.map.addContextMenu([
  { label: '放大到此点', onClick: (ctx) => page.map.flyTo(ctx.lngLat, { zoom: 13 }) },
  { label: '查看要素', onClick: (ctx) => console.log('要素：', ctx.feature) },
  { label: '', divider: true },
  { label: '切换多选模式', onClick: () => toggleSelect() },
]);

const gj = page.map.toGeoJSON('demo-geojson');
const poly = gj.features.find((f) => f.geometry.type === 'Polygon') || gj.features[0];
let edit = null;
function startEdit() {
  if (edit) edit.cancel();
  edit = page.map.editFeature(String(poly.id), {
    vertexRadius: 8,
    style: { type: 'fill', fillColor: 'rgba(245,158,11,0.22)', fillOutlineColor: '#ea580c',
      textField: '编辑中 · 拖白色顶点 / 双击删点', textColor: '#9a3412', textSize: 12 },
    onGeometryChange: (g) => {
      status.textContent = '几何已变化：' + g.type + '，坐标 ' + JSON.stringify(g.coordinates).slice(0, 90) + '…（点击「提交修改」写回原图层）';
      console.log('几何变化：', g);
    },
    onComplete: (f) => { status.textContent = '已提交修改，原图层要素已更新。'; console.log('已提交：', f); },
  });
  status.textContent = '编辑已开启：拖动白色顶点改形状、按住 Shift 拖动整体平移、双击顶点删除；靠近其它要素自动吸附。';
  console.log('编辑目标：', poly.id, poly.geometry.type);
}
addBtn('重新编辑', startEdit);
addBtn('提交修改', () => {
  if (!edit) { status.textContent = '请先点击「重新编辑」。'; return; }
  edit.commit(); edit = null;
  console.log('修改已提交到原图层');
});
addBtn('取消编辑', () => {
  if (!edit) { status.textContent = '当前没有进行中的编辑。'; return; }
  edit.cancel(); edit = null; status.textContent = '已取消编辑，恢复原始几何。';
});
addBtn('多选模式', toggleSelect);
startEdit();`, '默认进入橙色多边形顶点编辑态：直接拖动白色顶点改形状，按住 Shift 拖动整体平移，双击顶点删除，靠近其它要素自动吸附；点「提交修改」写回原图层，左上角按钮可切换多选。'),

  C('extension-three', 'extensions', 'Three.js 三维场景',
    '按需加载扩展包：initThreeScene、贴地几何体、粒子、管道流、裁剪面与实例化网格。',
    ['Three.js', '按需扩展'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
try {
  await page.map.initThreeScene({ id: 'demo-three' });
  const pos = [116.397, 39.908, 0];
  await page.map.addThreePrimitive(pos, { id: 'demo-three-box', shape: 'box', size: 260, color: '#38bdf8' });
  await page.map.addParticleEffect('snow', { id: 'demo-three-snow', center: pos, count: 600, spread: 400 });
  await page.map.addTubeFlow('LINESTRING(116.38 39.90,116.41 39.92)', { id: 'demo-three-tube', altitude: 40 });
  await page.map.addClippingPlane({ id: 'demo-three-clip', enabled: false });
  await page.map.addInstancedMesh([pos, [116.40, 39.91, 0]], { id: 'demo-three-inst', shape: 'cone', size: 80 });
  console.log('Three.js 场景与贴地几何 / 粒子 / 管道流 / 实例化网格已创建');
} catch (err) {
  console.log('当前环境 WebGL 不可用，已按能力降级：', String(err));
}`),

  C('extension-deck', 'extensions', 'deck.gl 大数据图层',
    '按需加载扩展包：散点、弧线、热力，支持 pickable 与 hover 事件。',
    ['deck.gl', 'L7', '按需扩展'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
try {
  await page.map.initDeckLayer({ id: 'demo-deck' });
  const points = [
    { position: [116.397, 39.908], name: '中心', pop: 90 },
    { position: [116.43, 39.92], name: '东', pop: 65 },
    { position: [116.36, 39.88], name: '西', pop: 78 },
  ];
  const arcs = [{ source: [116.36, 39.88], target: [116.44, 39.94] }];
  const a = await page.map.addScatterplotLayer(points, { id: 'demo-deck-points', getSize: 120, getColor: [56, 189, 248, 210] });
  await page.map.addArcLayer(arcs, { id: 'demo-deck-arc', getColor: [249, 115, 22, 220] });
  await page.map.addL7Layer('heatmap', [{ position: [116.397, 39.908] }, { position: [116.43, 39.92] }], { id: 'demo-deck-heat' });
  await page.map.setLayerPickable(a, true);
  await page.map.onLayerHover(a, (info) => console.log('deck hover:', info));
  console.log('deck.gl 大数据图层已挂载：散点 / 弧线 / 热力');
} catch (err) {
  console.log('当前环境 WebGL 不可用，已按能力降级：', String(err));
}`),

  // ---------- 旧 OL2 迁移补齐：WKT 工具与绘制标绘 ----------
  C('wkt-utils', 'analysis', 'WKT 投影与几何工具',
    'transformWkt / getWktBounds / getWktPoints / getWktArea / getWktLength，兼容旧 OL2 SDK 工具集。',
    ['transformWkt', 'getWktBounds', 'getWktArea', 'getWktLength'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 12 } });
const line = 'LINESTRING(116.35 39.88,116.39 39.90,116.44 39.92)';
const poly = 'POLYGON((116.36 39.88,116.44 39.88,116.44 39.93,116.36 39.93,116.36 39.88))';
page.map.addWkt(line, { id: 'demo-wkt-line', name: '示例线', style: { type: 'line', lineColor: '#059669', lineWidth: 3 } });
page.map.addWkt(poly, { id: 'demo-wkt-poly', name: '示例面', style: { type: 'fill', fillColor: 'rgba(37, 99, 235, 0.18)', fillOutlineColor: '#2563eb', lineWidth: 2 } });

const box = document.createElement('div');
box.style.cssText = 'background:rgba(255,255,255,.96);border:1px solid rgba(15,23,42,.14);border-radius:8px;padding:10px;box-shadow:0 2px 10px rgba(15,23,42,.14);font-size:12px;color:#1e293b;max-width:340px;line-height:1.6;';
const btn = document.createElement('button');
btn.className = 'g-btn'; btn.textContent = '切换 4326 / 3857 投影';
const info = document.createElement('div');
box.append(btn, info); controls.appendChild(box);
let to3857 = true;
const p3857 = page.map.transformWkt('POINT(116.397 39.908)', 'EPSG:4326', 'EPSG:3857');
function render() {
  const projected = to3857 ? p3857 : page.map.transformWkt(p3857, 'EPSG:3857', 'EPSG:4326');
  const from = to3857 ? 'EPSG:4326 → EPSG:3857' : 'EPSG:3857 → EPSG:4326';
  info.innerHTML = '<b>WKT 投影转换（' + from + '）</b><br>' + projected.slice(0, 72) + '<br>' +
    '线外接范围：[' + page.map.getWktBounds(line).join(', ') + ']<br>' +
    '线顶点：' + page.map.getWktPoints(line).length + ' 个，长度 ' + page.map.getWktLength(line, { units: 'kilometers', precision: 2 }) + ' km<br>' +
    '面面积：' + page.map.getWktArea(poly, { units: 'kilometers', precision: 2 }) + ' km²，顶点 ' + page.map.getWktPoints(poly).length + ' 个';
}
btn.onclick = () => { to3857 = !to3857; render(); };
render();
console.log('WKT 投影转换、范围、顶点、面积与长度计算完成');`,
    '左上角按钮切换 4326 / 3857 投影，面板实时显示范围、顶点数、面积与长度。'),

  C('draw-marker', 'extensions', '交互绘制标绘（点 / 线 / 面 / 圆 / 矩形）',
    'draw 创建可连续绘制的标绘图层，支持撤销、清空、WKT 导出与样式配置；兼容旧版 Custom*Marker / DrawRect。',
    ['draw', 'CustomPointMarker', 'DrawRect'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.397, 39.908], zoom: 13 } });
const box = document.createElement('div');
box.style.cssText = 'background:rgba(255,255,255,.96);border:1px solid rgba(15,23,42,.14);border-radius:8px;padding:10px;box-shadow:0 2px 10px rgba(15,23,42,.14);font-size:12px;color:#1e293b;max-width:340px;';
const bar = document.createElement('div');
bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
const status = document.createElement('div');
status.style.cssText = 'margin-top:8px;line-height:1.6;';
box.append(bar, status); controls.appendChild(box);

const types = ['point', 'line', 'polygon', 'circle', 'rectangle'];
const labels = { point: '点标绘', line: '线标绘', polygon: '面标绘', circle: '圆标绘', rectangle: '矩形标绘' };
const buttons = [];
let current = 'point';
const handle = page.map.draw({
  id: 'demo-sketch',
  type: current,
  name: '绘制标绘',
  style: (f) => {
    const t = f.geometry && f.geometry.type;
    if (t === 'Point') return { type: 'circle', circleRadius: 7, circleColor: '#ea580c', circleStrokeColor: '#ffffff', circleStrokeWidth: 2 };
    if (t === 'LineString') return { type: 'line', lineColor: '#ea580c', lineWidth: 2.5 };
    return { type: 'fill', fillColor: 'rgba(249, 115, 22, 0.25)', fillOutlineColor: '#ea580c', lineWidth: 2.5 };
  },
  onDraw: (feature, wkt) => {
    status.innerHTML = '<b>已绘制：' + labels[current] + '</b><br>' + wkt.slice(0, 110) + '…';
    console.log('绘制完成：', feature.geometry.type, wkt);
  },
});
function sync() {
  buttons.forEach((b) => b.classList.toggle('active', b.textContent === labels[current]));
  status.innerHTML = '<b>当前模式：' + labels[current] + '</b>（在地图上点击绘制）<br>已绘要素：' + handle.getFeatures().length + ' 个';
}
for (const t of types) {
  const b = document.createElement('button');
  b.className = 'g-btn'; b.textContent = labels[t];
  b.onclick = () => { current = t; handle.setType(t); sync(); };
  bar.appendChild(b); buttons.push(b);
}
const addBtn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); };
addBtn('撤销', () => { handle.undo(); sync(); });
addBtn('清空', () => { handle.clear(); sync(); });
addBtn('导出 WKT', () => { const list = handle.toWkt(); console.log('已绘 WKT：', list); status.innerHTML = '<b>WKT 导出（' + list.length + ' 个要素）</b><br>' + (list[0] || '尚未绘制').slice(0, 120); });
sync();`,
    '点击左上角切换绘制类型，在地图上点击/拖拽完成标绘；撤销、清空与 WKT 导出即时生效。'),

  C('wkt-quickview', 'effects', 'WKT 卫星快视图贴图',
    'addWktImage 根据任意 WKT 几何贴卫星快视图，图片拉伸自适应到 WKT 框；兼容旧版 addImage2Layer。',
    ['addWktImage', 'addImage2Layer'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [116.39, 39.90], zoom: 12 } });
const box = document.createElement('div');
box.style.cssText = 'background:rgba(255,255,255,.96);border:1px solid rgba(15,23,42,.14);border-radius:8px;padding:10px;box-shadow:0 2px 10px rgba(15,23,42,.14);font-size:12px;color:#1e293b;max-width:380px;line-height:1.6;';
const bar = document.createElement('div');
bar.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
const info = document.createElement('div');
info.style.cssText = 'margin-top:8px;';
box.append(bar, info); controls.appendChild(box);

function makeSatelliteUrl(label, color, w, h) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' +
    '<defs><pattern id="g" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(255,255,255,.32)" stroke-width="1"/></pattern></defs>' +
    '<rect width="' + w + '" height="' + h + '" fill="' + color + '"/>' +
    '<rect width="' + w + '" height="' + h + '" fill="url(#g)"/>' +
    '<circle cx="' + (w * 0.28) + '" cy="' + (h * 0.42) + '" r="' + (Math.min(w, h) * 0.16) + '" fill="rgba(0,0,0,.14)"/>' +
    '<circle cx="' + (w * 0.72) + '" cy="' + (h * 0.66) + '" r="' + (Math.min(w, h) * 0.11) + '" fill="rgba(255,255,255,.16)"/>' +
    '<text x="50%" y="50%" text-anchor="middle" fill="#fff" font-size="22" font-family="sans-serif" style="paint-order:stroke;stroke:rgba(0,0,0,.45);stroke-width:3px">' + label + '</text></svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
const imgs = [
  { label: '快视图 A（320×200）', url: makeSatelliteUrl('SATELLITE A', '#1d6f5c', 320, 200) },
  { label: '快视图 B（200×320）', url: makeSatelliteUrl('SATELLITE B', '#3b5b8c', 200, 320) },
];
const wkts = [
  { label: '四至矩形', wkt: 'POLYGON((116.34 39.86,116.44 39.86,116.44 39.93,116.34 39.93,116.34 39.86))' },
  { label: '旋转斜四边形', wkt: 'POLYGON((116.36 39.86,116.45 39.885,116.43 39.94,116.34 39.915,116.36 39.86))' },
  { label: '不规则多边形', wkt: 'POLYGON((116.32 39.88,116.37 39.855,116.44 39.87,116.46 39.915,116.41 39.945,116.34 39.92,116.32 39.88))' },
];
let wi = 1, ii = 0, clip = true, outline = true;
const handle = page.map.addWktImage(wkts[wi].wkt, imgs[ii].url, {
  id: 'sat-quick', name: '卫星快视图', clipToWkt: clip, outline: true, outlineColor: '#facc15',
});
function render() {
  const b = handle.getBounds();
  info.innerHTML = '<b>当前：' + wkts[wi].label + ' · ' + imgs[ii].label + '</b><br>' +
    'WKT 外包框：[' + b.map((v) => v.toFixed(3)).join(', ') + ']<br>' +
    '贴图形态：' + (clip ? '按 WKT 轮廓裁切（非矩形不溢出）' : '拉伸铺满 WKT 外包框') + '<br>' +
    '图片按 WKT 范围非等比拉伸自适应，并自动缩放到范围';
  bar.querySelectorAll('button').forEach((btn) => { delete btn.dataset.on; });
  wktBtns[wi].dataset.on = '1';
  clipBtn.dataset.on = '1'; outlineBtn.dataset.on = '1';
}
const addBtn = (text, fn) => {
  const b = document.createElement('button');
  b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); return b;
};
const wktBtns = wkts.map((w, k) => addBtn(w.label, () => {
  wi = k; handle.setWkt(wkts[wi].wkt, { clipToWkt: clip, autoFit: true }); render();
}));
addBtn('换一张快视图', () => { ii = (ii + 1) % imgs.length; handle.setImage(imgs[ii].url); render(); });
const clipBtn = addBtn('裁切：开', () => { clip = !clip; handle.update({ clipToWkt: clip }); clipBtn.textContent = '裁切：' + (clip ? '开' : '关'); render(); });
const outlineBtn = addBtn('轮廓：开', () => { outline = !outline; handle.update({ outline }); outlineBtn.textContent = '轮廓：' + (outline ? '开' : '关'); render(); });
render();
console.log('WKT 快视图贴图已加载：', wkts[wi].label, imgs[ii].label);`,
    '左上角切换四至矩形 / 旋转斜四边形 / 不规则多边形，图片非等比拉伸自适应到 WKT 范围；可切换裁切、轮廓与不同宽高比快视图，支持右侧图层面板控制。'),

  C('ol-echarts-scatter', 'echarts', 'ECharts · 涟漪散点（清洁能源装机）',
    '通过 SDK 的 addEchartsLayer 注册 wgsGeo 自定义地理坐标系，ECharts effectScatter 随 OL 平移缩放实时重投影。',
    ['ECharts', 'effectScatter', 'wgsGeo'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [103.8, 30.0], zoom: 6.6 } });
const map = page.map;
const echarts = await loadEcharts();
const SITES = [
  ['成都',104.0665,30.5723,860],['宜宾',104.6306,28.7519,690],['乐山',103.7658,29.5522,735],
  ['西昌',102.2581,27.8863,710],['康定',101.9637,30.0507,620],['攀枝花',101.7181,26.5823,580],
  ['绵阳',104.6793,31.4674,520],['马尔康',102.2244,31.9028,495],['广元',105.8434,32.4359,410],
  ['达州',107.4993,31.2095,365],['泸州',105.4392,28.8728,310],['南充',106.0826,30.8378,260],
];
const sum = SITES.reduce((s, c) => s + c[3], 0);
const bar = document.getElementById('r-controls');
const info = document.createElement('div');
info.style.cssText = 'padding:4px 8px;background:#0f172add;color:#fff;font-size:12px;margin-bottom:4px;';
bar.appendChild(info);
const btn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); return b; };
let color = '#facc15', shown = true;
const makeOption = (c) => ({
  title: { text: '川西清洁能源装机 · ECharts 联动（演示数据）', left: 'center', top: 10,
    backgroundColor: 'rgba(15,23,42,0.82)', padding: [6, 12], borderRadius: 4,
    textStyle: { color: '#ffffff', fontSize: 13, fontWeight: 600 } },
  tooltip: { trigger: 'item', formatter: (p) => p.name + '<br/>装机：' + p.value[2] + ' 万千瓦' +
    '<br/>坐标：' + p.value[0].toFixed(3) + ', ' + p.value[1].toFixed(3) },
  series: [{
    type: 'effectScatter',
    coordinateSystem: 'wgsGeo',
    data: SITES.map(([name, lon, lat, value]) => ({ name, value: [lon, lat, value] })),
    symbolSize: (val) => Math.max(10, Math.min(46, (val[2] / sum) * 280)),
    showEffectOn: 'render',
    rippleEffect: { brushType: 'stroke', scale: 2.6 },
    itemStyle: { color: c, shadowBlur: 10, shadowColor: c },
    label: { show: true, formatter: '{b}', position: 'right', color: '#ffffff',
      fontSize: 12, fontWeight: 600, backgroundColor: 'rgba(15,23,42,0.86)',
      padding: [2, 5], borderRadius: 3 },
    zlevel: 2,
  }],
});
const chart = await map.addEchartsLayer(makeOption(color), { id: 'ol-echarts-scatter', echarts });
const renderInfo = () => { info.textContent = '涟漪散点：' + SITES.length + ' 个站点 · 颜色 ' + color + ' · ' + (shown ? '显示中' : '已隐藏'); };
btn('切换配色', () => {
  color = color === '#facc15' ? '#0ea5e9' : color === '#0ea5e9' ? '#f43f5e' : '#facc15';
  chart.setOption(makeOption(color)); renderInfo();
});
btn('显隐图层', () => { shown = !shown; chart.setVisible(shown); renderInfo(); });
btn('移除图层', () => { map.removeEchartsLayer(chart.id); shown = false; renderInfo(); });
btn('重建图层', async () => {
  const h = await map.addEchartsLayer(makeOption(color), { id: 'ol-echarts-scatter', echarts });
  shown = true; renderInfo(); return h;
});
renderInfo();
console.log('OL + ECharts 坐标系：' + chart.coordinateSystem);`,
    '拖动或缩放地图时，ECharts 通过 wgsGeo 自定义坐标系实时重投影；点击「切换配色」调用 setOption 增量更新，无需重建地图图层。'),

  C('ol-echarts-lines', 'echarts', 'ECharts · 绿电外送与陆海通道',
    'ECharts lines 系列绑定 wgsGeo 坐标系，带动态箭头轨迹与枢纽涟漪，随 OL 视图同步。',
    ['ECharts', 'lines', '动态流向'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [110, 29], zoom: 5 } });
const map = page.map;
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
const bar = document.getElementById('r-controls');
const info = document.createElement('div');
info.style.cssText = 'padding:4px 8px;background:#0f172add;color:#fff;font-size:12px;margin-bottom:4px;';
bar.appendChild(info);
const btn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); return b; };
let mode = 'power';
const makeOption = (kind) => {
  const rows = FLOWS.filter((f) => f[0] === kind);
  const lineColor = kind === 'power' ? '#38bdf8' : '#f59e0b';
  const arrowColor = kind === 'power' ? '#f43f5e' : '#22c55e';
  const ends = [...new Set(rows.map((r) => r[1]).concat(rows.map((r) => r[2])))];
  return {
    title: { text: kind === 'power' ? '西南绿电外送通道（ECharts）' : '西部陆海新通道货运（ECharts）',
      left: 'center', top: 10, backgroundColor: 'rgba(15,23,42,0.82)', padding: [6, 12], borderRadius: 4,
      textStyle: { color: '#ffffff', fontSize: 13, fontWeight: 600 } },
    tooltip: { trigger: 'item' },
    series: [
      { type: 'lines', coordinateSystem: 'wgsGeo', polyline: false,
        data: rows.map(([, a, b, v]) => ({ name: a + ' → ' + b, value: v, coords: [HUBS[a], HUBS[b]] })),
        lineStyle: { color: lineColor, width: 2, opacity: 0.7, curveness: 0.24 },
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
const chart = await map.addEchartsLayer(makeOption(mode), { id: 'ol-echarts-lines', echarts });
const renderInfo = () => {
  const n = FLOWS.filter((f) => f[0] === mode).length;
  info.textContent = (mode === 'power' ? '绿电外送' : '陆海货运') + '：' + n + ' 条流向线 · 动态箭头开启';
};
btn('切换绿电 / 货运', () => { mode = mode === 'power' ? 'freight' : 'power'; chart.setOption(makeOption(mode)); renderInfo(); });
btn('显隐图层', () => { chart.setVisible(chart.element.style.display === 'none'); renderInfo(); });
renderInfo();
console.log('ECharts lines + wgsGeo 已就绪');`,
    'lines 与 effectScatter 共用自定义地理坐标系；箭头沿两点球面投影后的屏幕轨迹运动，拖动地图时自动跟随。'),

  C('ol-echarts-custom', 'echarts', 'ECharts · 自定义立体柱图叠加',
    '用 ECharts custom 系列在地理坐标系上绘制柱形与高对比度标注，与地图缩放实时联动。',
    ['ECharts', 'custom', '柱状图'],
`const page = createMapPage('#map-root', { engine: 'ol', view: { center: [103.8, 30.0], zoom: 6.6 } });
const map = page.map;
const echarts = await loadEcharts();
const DATA = [
  ['成都',104.0665,30.5723,860,310],['广元',105.8434,32.4359,410,158],
  ['达州',107.4993,31.2095,365,142],['宜宾',104.6306,28.7519,690,268],
  ['乐山',103.7658,29.5522,735,292],['攀枝花',101.7181,26.5823,580,236],
  ['康定',101.9637,30.0507,620,248],['西昌',102.2581,27.8863,710,285],
  ['马尔康',102.2244,31.9028,495,190],
];
const bar = document.getElementById('r-controls');
const info = document.createElement('div');
info.style.cssText = 'padding:4px 8px;background:#0f172add;color:#fff;font-size:12px;margin-bottom:4px;';
bar.appendChild(info);
const btn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); return b; };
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
  title: { text: (field === 3 ? '清洁能源装机（万千瓦）' : '年发电量（亿千瓦时）') + ' · ECharts custom',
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
    itemStyle: { color: '#2563eb' },
    zlevel: 3,
  }],
});
const chart = await map.addEchartsLayer(makeOption(), { id: 'ol-echarts-custom', echarts });
const renderInfo = () => { info.textContent = (field === 3 ? '装机' : '发电量') + ' · ' + DATA.length + ' 根柱 · 柱高系数 ' + factor; };
btn('切换装机 / 发电量', () => { field = field === 3 ? 4 : 3; chart.setOption(makeOption()); renderInfo(); });
btn('柱高 ×1.6', () => { factor = factor === 0.16 ? 0.26 : 0.16; chart.setOption(makeOption()); renderInfo(); });
btn('显隐图层', () => { chart.setVisible(chart.element.style.display === 'none'); });
renderInfo();
console.log('ECharts custom 柱图已叠加到 OL');`,
    'renderItem 通过 api.coord 将经纬度转换到屏幕位置；柱高按指标值映射，数值与地名均带深色底标，缩放地图时随坐标系自动重算。'),

  C('cesium-basic', 'cesium-start', 'Cesium 三维场景与图层',
    '按需加载 webgis-sdk/cesium，创建可复用页面壳的三维地球，叠加影像、矢量、WKT 快视图、标注与三维动效。',
    ['webgis-sdk/cesium', 'XYZ', 'GeoJSON', '飞线'],
`const { createCesiumMapPage, CESIUM_CAPABILITY_MATRIX } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
  toolbar: {
    position: 'top-right', orientation: 'vertical', grouped: true,
    items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'measure-distance', 'measure-area', 'measure-angle', '-', 'fullscreen'],
  },
  statusbar: {
    position: 'bottom-left', items: ['cursor-coord', 'zoom', 'crs'],
    cursorCoord: { format: 'decimal', precision: 6, crs: 'EPSG:4326' },
  },
  panels: { layers: { position: 'right', opened: true } },
});
setPage(page);
const map = page.map;
// 底图由页面壳默认加载在线天地图（右上角填 key 即用），左上角下拉可切换矢量 / 影像 / 地形 / 离线经纬网
map.addGeoJSON({
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { name: '天安门', height: 45 }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
    { type: 'Feature', properties: { name: '示例建筑', height: 120, extrudedHeight: 120, color: '#f59e0b' },
      geometry: { type: 'Polygon', coordinates: [[[116.402, 39.912], [116.408, 39.912], [116.408, 39.916], [116.402, 39.916], [116.402, 39.912]]] } },
  ],
}, { id: 'cesium-vector', name: '三维矢量要素' });
map.addLabel('POINT(116.397 39.908)', '北京 · 天安门', { height: 120, color: '#fef08a' });
map.addFlyLine([116.397, 39.908], [116.43, 39.94], { arcHeight: 90, color: '#22d3ee', duration: 3200 });
map.addPulsePoint(116.397, 39.908, { maxRadius: 60, color: '#f97316' });
map.addWktImage(
  'POLYGON((116.37 39.89, 116.42 39.89, 116.42 39.92, 116.37 39.92, 116.37 39.89))',
  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="160"><rect width="200" height="160" fill="#134e4a" opacity="0.7"/><text x="100" y="85" text-anchor="middle" fill="#fff" font-size="18">WKT 快视图</text></svg>'),
  { name: 'WKT 快视图' },
);
const bar = document.getElementById('r-controls');
const btn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); };
btn('飞到北京', () => map.flyTo([116.397, 39.908], { height: 12000 }));
btn('俯瞰城市', () => map.flyTo([116.42, 39.93], { height: 35000, pitch: -55, heading: 25 }));
btn('查看能力矩阵', () => log(CESIUM_CAPABILITY_MATRIX));
console.log('Cesium 引擎就绪，已实现能力项：', Object.values(CESIUM_CAPABILITY_MATRIX).filter((v) => v.supported).length);`,
    '仅运行本示例时按需加载 Cesium 分包；三维地球、影像底图、拉伸矢量、WKT 快视图、飞线与脉冲点均由 MapPageConfig 与引擎 API 驱动。'),

  C('cesium-analysis', 'cesium-analysis', 'Cesium 通视 · 可视域 · 挖填方',
    '基于场景高程 / 业务 DEM 做三维通视、可视域、挖填方与 3D Tiles 裁剪，不依赖外部高程服务即可演示。',
    ['三维通视', '可视域', '挖填方', '裁剪面'],
`const { createCesiumMapPage, createSyntheticElevation } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.39, 39.90], zoom: 13 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'measure-distance', 'fullscreen'] },
  statusbar: { position: 'bottom-left', items: ['cursor-coord', 'zoom'] },
});
setPage(page);
const map = page.map;
// 底图由页面壳默认加载在线天地图，左上角下拉可切换
const dem = createSyntheticElevation({ baseElevation: 120, amplitude: 420, center: [116.39, 39.90], peakRadius: 0.045 });
map.setElevationProvider(dem);
// 把 DEM 渲染为高程分带三维地形面，山体起伏在地球上直接可见
map.addTerrainMesh(dem, [116.34, 39.86, 116.46, 39.96], { id: 'synthetic-dem', cols: 44, rows: 32 });
map.flyTo([116.395, 39.90], { height: 13000, pitch: -45 });
const bar = document.getElementById('r-controls');
const info = document.createElement('div');
info.style.cssText = 'padding:4px 8px;background:#0f172add;color:#fff;font-size:12px;margin-bottom:4px;'; bar.appendChild(info);
const chart = document.createElement('canvas');
chart.width = 300; chart.height = 110;
chart.style.cssText = 'background:#0f172add;border:1px solid #334155;border-radius:6px;margin-bottom:4px;display:none;';
bar.appendChild(chart);
const btn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); };
btn('三维通视', async () => {
  const r = await map.lineOfSight([116.36, 39.89], [116.43, 39.92], { observerHeight: 20, targetHeight: 10, addToMap: true });
  info.textContent = '通视：' + (r.visible ? '可见' : '遮挡 ' + r.maxBlockage.toFixed(1) + ' m') + '，距离 ' + (r.distanceMeters / 1000).toFixed(2) + ' km';
  log('通视结果', r.visible, r.maxBlockage);
});
btn('可视域', () => {
  const r = map.viewshed([116.39, 39.90], { radius: 3200, cellSize: 60, eyeHeight: 60, addToMap: true });
  info.textContent = '可视域：' + r.visibleCount + '/' + r.totalCount + ' 网格可见，最远 ' + r.maxRange.toFixed(0) + ' m';
  log('可视域', r.visibleCount, r.totalCount);
});
btn('挖填方量', () => {
  const r = map.cutFillVolume([116.37, 39.88, 116.42, 39.92], { designHeight: 650, sampleSpacing: 40, addToMap: true });
  info.textContent = '红=挖方 ' + r.cutVolume.toFixed(0) + ' m³ / 绿=填方 ' + r.fillVolume.toFixed(0) + ' m³';
  log('方量结果', r);
});
btn('地形剖面', async () => {
  const r = await map.profile('LINESTRING(116.35 39.90, 116.44 39.90)', { addToMap: true });
  info.textContent = '剖面：最高 ' + r.maxElevation.toFixed(0) + ' m，最低 ' + r.minElevation.toFixed(0) + ' m';
  const ctx = chart.getContext('2d');
  if (ctx) {
    const w = chart.width, h = chart.height, pad = 18;
    const lo = r.minElevation - 20, hi = r.maxElevation + 20;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad, h - pad); ctx.lineTo(w - pad, h - pad); ctx.stroke();
    ctx.fillStyle = '#94a3b8'; ctx.font = '10px sans-serif';
    ctx.fillText('剖面高程 ' + r.minElevation.toFixed(0) + '–' + r.maxElevation.toFixed(0) + ' m', pad, 12);
    ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2; ctx.beginPath();
    r.points.forEach((p, i) => {
      const x = pad + (i / Math.max(1, r.points.length - 1)) * (w - 2 * pad);
      const y = h - pad - ((p.elevation - lo) / (hi - lo)) * (h - 2 * pad - 14);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    chart.style.display = 'block';
  }
  log('剖面结果', r.lengthMeters, r.maxElevation);
});
btn('雷达扫描', () => { map.addRadarScan(116.39, 39.90, { radius: 70, color: '#22c55e' }); info.textContent = '雷达扫描已启动'; });
console.log('三维分析就绪，已注入合成 DEM 并渲染高程地形面');`,
    '内置合成 DEM 可直接跑通三维通视、可视域、挖填方与剖面；业务中通过 setElevationProvider 注入真实地形或 3D Tiles 场景高程。'),

  C('cesium-thematic', 'cesium-layers', 'Cesium 专题图与图层控制',
    '热力、点聚合、网格统计、六边形聚合与分级填色，图例、图层过滤与锁定统一接入页面壳。',
    ['专题图', '图例', '图层过滤'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'fullscreen'] },
  statusbar: { position: 'bottom-left', items: ['cursor-coord', 'zoom'] },
  panels: { layers: { position: 'right', opened: true } },
});
setPage(page);
const map = page.map;
const pts = [];
for (let i = 0; i < 120; i++) {
  const a = i * 2.39996;
  const r = 0.006 + (i % 20) * 0.0016;
  pts.push([116.397 + Math.cos(a) * r, 39.908 + Math.sin(a) * r * 0.75, 10 + (i % 10) * 9]);
}
const heat = map.addHeatmap(pts, { name: '热力密度', radius: 28, blur: 16, intensity: 1.15 });
const cluster = map.addCluster(pts, { name: '点聚合', distance: 45, radius: 7 });
const grid = map.addGridStat([116.33, 39.85, 116.47, 39.96], 1600, pts, { name: '网格统计' });
const hex = map.addHexbin(pts, { name: '六边形聚合', radius: 900 });
const regions = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { value: 82 }, geometry: { type: 'Polygon', coordinates: [[[116.37, 39.89], [116.40, 39.89], [116.40, 39.92], [116.37, 39.92], [116.37, 39.89]]] } },
  { type: 'Feature', properties: { value: 35 }, geometry: { type: 'Polygon', coordinates: [[[116.40, 39.89], [116.43, 39.89], [116.43, 39.92], [116.40, 39.92], [116.40, 39.89]]] } },
]};
const choro = map.addChoropleth(regions, 'value', { name: '分级填色' });
map.fitBounds([116.36, 39.87, 116.45, 39.95]);
const bar = document.getElementById('r-controls');
const info = document.createElement('div');
info.style.cssText = 'padding:4px 8px;background:#0f172add;color:#fff;font-size:12px;margin-bottom:4px;'; bar.appendChild(info);
const btn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); };
// 多个专题同屏会互相遮挡，默认单选切换，点「全部叠加」再看组合效果
const themes = { 热力图: heat, 点聚合: cluster, 网格统计: grid, 六边形: hex, 分级填色: choro };
function showTheme(key) {
  for (const [label, h] of Object.entries(themes)) map.setLayerVisible(String(h.id), key === 'all' || label === key);
  info.textContent = key === 'all' ? '全部专题已叠加' : (key + '：' + themes[key].legend.map((x) => x.label).join(' / '));
}
for (const label of Object.keys(themes)) btn(label, () => showTheme(label));
btn('全部叠加', () => showTheme('all'));
showTheme('热力图');
btn('过滤聚合图层', () => { map.setLayerFilter(String(cluster.id), (props) => Number(props.value ?? 1) > 40); showTheme('点聚合'); info.textContent = '已按高值过滤点聚合：' + info.textContent; });
btn('锁定热力层', () => { map.lockLayer(String(heat.id)); info.textContent = '热力层已锁定，图层面板不可删除'; });
console.log('专题图就绪，图例项：', [heat, cluster, grid, hex, choro].map((h) => h.legend.length).join(','));`,
    '全部数据为内置模拟点集，不依赖外部服务；每个专题图返回 legend 并写入图层记录，右侧图层面板可直接控制显隐。'),

  C('cesium-services', 'cesium-layers', 'Cesium OGC 服务与影像卷帘',
    '加载本地模拟 WMTS Capabilities、CSW 元数据与 WPS 执行，并演示基于 splitPosition 的影像卷帘。',
    ['WMTS', 'CSW / WPS', '卷帘'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'fullscreen'] },
  statusbar: { position: 'bottom-left', items: ['cursor-coord', 'zoom'] },
  panels: { layers: { position: 'right', opened: true } },
});
setPage(page);
const map = page.map;
const bar = document.getElementById('r-controls');
const info = document.createElement('div');
info.style.cssText = 'padding:4px 8px;background:#0f172add;color:#fff;font-size:12px;margin-bottom:4px;'; bar.appendChild(info);
const btn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); };
btn('WMTS Capabilities', async () => {
  const h = await map.addWmtsFromCapabilities('/mock-ogc/wmts', 'mock:base', { id: 'cesium-wmts', name: '本地模拟 WMTS' });
  map.fitBounds([116.36, 39.87, 116.45, 39.95]);
  info.textContent = 'WMTS 已加载并定位：' + h.id;
  log('WMTS 图层', h.id);
});
btn('CSW 元数据', async () => {
  const r = await map.addCsw('/mock-ogc/csw', { q: '北京' });
  info.textContent = 'CSW 命中 ' + r.total + ' 条，返回 ' + r.returned + ' 条';
  log('CSW 结果', r.records.map((x) => x.title));
});
btn('WPS 执行', async () => {
  const h = map.addWps('/mock-ogc/wps', 'buffer');
  const res = await h.getResult();
  info.textContent = 'WPS 状态：' + h.status() + '，返回 ' + String(res ?? '').length + ' 字符';
});
btn('影像卷帘对比', () => {
  if (!map.getLayer('swipe-a')) map.addLayer({ id: 'swipe-a', name: '模拟影像 A', type: 'xyz', url: '/mock-ogc/tiles/{z}/{x}/{y}.png' });
  if (!map.getLayer('swipe-b')) map.addLayer({ id: 'swipe-b', name: '模拟影像 B', type: 'xyz', url: '/mock-ogc/ogc/tiles/{z}/{x}/{y}.png' });
  const sw = map.swipeCompare('swipe-a', 'swipe-b', { position: 50, labelA: '影像 A', labelB: '影像 B' });
  sw.on('change', (p) => { info.textContent = '卷帘位置 ' + p.position.toFixed(0) + '%'; });
  info.textContent = '拖动蓝色分割线查看卷帘';
});
btn('停止卷帘', () => { map.stopSwipe(); info.textContent = '卷帘已停止并恢复图层'; });
console.log('服务示例就绪（离线模拟 OGC 端点）');`,
    '使用本地模拟 OGC 端点，不依赖外部网络；卷帘通过 Cesium scene.splitPosition 实现，仅作用于影像层。'),

  C('cesium-effects', 'cesium-effects', 'Cesium 纹理动效 · 时间轴 · 视图',
    '图案填充、沿线图片、精灵动画与移动要素，配合视图历史、锁定和动效暂停恢复。',
    ['纹理动效', '移动要素', '视图历史'],
`const { createCesiumMapPage } = await loadCesium();
const page = createCesiumMapPage('#map-root', {
  engine: 'cesium', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'fullscreen'] },
  statusbar: { position: 'bottom-left', items: ['cursor-coord', 'zoom'] },
});
setPage(page);
const map = page.map;
const img = (color, text) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="' + color + '" opacity="0.7"/><text x="32" y="38" text-anchor="middle" fill="#fff" font-size="18">' + text + '</text></svg>');
const pattern = map.addPatternFill('POLYGON((116.38 39.90, 116.41 39.90, 116.41 39.915, 116.38 39.915, 116.38 39.90))', img('#0ea5e9', '纹'), { name: '图案填充', tileSize: 64 });
const track = map.addWktImageTrack('LINESTRING(116.37 39.895, 116.40 39.905, 116.43 39.90)', img('#f59e0b', '沿'), { spacing: 60, name: '沿线图片' });
const sprite = map.addSpriteAnimation(116.397, 39.908, [img('#22c55e', '1'), img('#ef4444', '2')], { fps: 2, frameSize: [36, 36] });
const t0 = Date.now();
const moving = map.addMovingFeature([
  { time: t0, lngLat: [116.37, 39.895] },
  { time: t0 + 3000, lngLat: [116.40, 39.905] },
  { time: t0 + 6000, lngLat: [116.43, 39.90] },
], { autoPlay: false });
const history = map.viewHistory();
const bar = document.getElementById('r-controls');
const info = document.createElement('div');
info.style.cssText = 'padding:4px 8px;background:#0f172add;color:#fff;font-size:12px;margin-bottom:4px;'; bar.appendChild(info);
const btn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); };
btn('播放 / 暂停移动要素', () => { moving.timeline.getCurrentTime() >= t0 + 6000 ? moving.timeline.seek(t0) : moving.timeline.play(); info.textContent = '当前位置 ' + moving.getPosition().map((n) => n.toFixed(4)).join(', '); });
btn('暂停 / 恢复精灵', () => { sprite.paused ? sprite.resume() : sprite.pause(); info.textContent = '精灵动画：' + (sprite.paused ? '暂停' : '播放'); });
btn('暂停 / 恢复纹理', () => { pattern.paused ? pattern.resume() : pattern.pause(); track.paused ? track.resume() : track.pause(); info.textContent = '纹理动效已切换'; });
let viewLocked = false;
btn('锁定 / 解锁视图', () => { viewLocked = !viewLocked; if (viewLocked) map.lockView(); else map.unlockView(); info.textContent = viewLocked ? '视图已锁定' : '视图已解锁'; });
btn('视图回退', () => { if (history.canBack()) { history.back(); info.textContent = '已回退到上一视图'; } else info.textContent = '暂无可回退视图'; });
const out = document.createElement('div');
out.style.cssText = 'background:#0f172add;color:#fff;font-size:11px;padding:6px;max-height:150px;overflow:auto;width:132px;';
bar.appendChild(out);
btn('导出当前帧', async () => {
  const blob = await map.exportImage({ format: 'image/png', autoDownload: false });
  const url = URL.createObjectURL(blob);
  out.innerHTML = '';
  const img = document.createElement('img');
  img.src = url;
  img.style.cssText = 'width:120px;height:80px;object-fit:cover;border:1px solid #38bdf8;display:block;';
  const a = document.createElement('a');
  a.href = url; a.download = 'cesium-current-frame.png'; a.textContent = '当前帧 ' + (blob.size / 1024).toFixed(1) + ' KB，点击下载';
  a.style.cssText = 'display:block;color:#7dd3fc;margin-top:4px;';
  out.appendChild(img); out.appendChild(a);
  info.textContent = '当前帧已导出，左侧可见缩略图';
});
console.log('纹理动效与时间轴就绪');`,
    '动效句柄统一实现 pause / resume / stop；移动要素通过时间轴插值更新 Entity 位置，导出当前帧不触发自动下载。'),
];

const CATEGORY_ORDER = new Map(CATEGORIES.map((c, i) => [c.id, i]));
export const EXAMPLES: ExampleItem[] = [
  ...OL_EXAMPLES.filter((e) => e.engine === 'ol'),
  ...[...OL_EXAMPLES.filter((e) => e.engine === 'cesium'), ...CESIUM_EXTRA_EXAMPLES]
    .sort((a, b) => (CATEGORY_ORDER.get(a.category) ?? 0) - (CATEGORY_ORDER.get(b.category) ?? 0)),
  ...LEAFLET_EXTRA_EXAMPLES
    .sort((a, b) => (CATEGORY_ORDER.get(a.category) ?? 0) - (CATEGORY_ORDER.get(b.category) ?? 0)),
  ...MAPLIBRE_EXTRA_EXAMPLES
    .sort((a, b) => (CATEGORY_ORDER.get(a.category) ?? 0) - (CATEGORY_ORDER.get(b.category) ?? 0)),
];

export const EXAMPLE_MAP = new Map(EXAMPLES.map((e) => [e.id, e]));
