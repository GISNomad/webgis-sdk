/** MapLibre 引擎独立示例集：10 大类，按需加载 webgis-sdk/maplibre，体现 GPU 矢量 / 3D / 相机亮点 */

import type { ExampleCategory, ExampleItem } from './catalog';

export const MAPLIBRE_EXTRA_CATEGORIES: ExampleCategory[] = [
  { id: 'maplibre-start', engine: 'maplibre', name: '快速入门 · GPU 页面壳', icon: '壳', desc: 'createMapLibreMapPage 页面壳、bearing/pitch 相机动画、Globe 球体投影与底图切换' },
  { id: 'maplibre-data', engine: 'maplibre', name: '数据解析与上图', icon: '数', desc: 'GeoJSON / CSV / TopoJSON / KML / GPX / WKT / WKB 与 Style Spec 表达式拾取' },
  { id: 'maplibre-analysis', engine: 'maplibre', name: '空间分析与专题图', icon: '析', desc: '缓冲、布尔、空间查询；GPU 热力、原生 cluster 聚合、分级填色、网格、六边形、等值线与 3D 建筑' },
  { id: 'maplibre-layers', engine: 'maplibre', name: '图层操作', icon: '层', desc: '表达式样式、属性过滤、图层组、排序、缩放区间、图例、锁定与混合模式' },
  { id: 'maplibre-composition', engine: 'maplibre', name: '地图编排', icon: '编', desc: '双实例真裁剪卷帘、闪烁对比、鹰眼、放大镜、画中画、多窗格与差异高亮' },
  { id: 'maplibre-time-view', engine: 'maplibre', name: '视图 · 时间轴 · 导出', icon: '时', desc: '原生表达式时间过滤、插值轨迹回放、逐帧导出、高 DPI 出图、书签与状态序列化' },
  { id: 'maplibre-services', engine: 'maplibre', name: 'OGC 与公开服务', icon: '服', desc: 'WMS / WMTS / XYZ / TMS / WFS / MVT / PMTiles / Terrain / TileJSON / CSW / WPS' },
  { id: 'maplibre-effects', engine: 'maplibre', name: '纹理与动效', icon: '效', desc: '流动线、脉冲点、飞线、雷达、水波、图案填充、精灵动画与影像覆盖' },
  { id: 'maplibre-extensions', engine: 'maplibre', name: '交互与扩展', icon: '拓', desc: '悬停提示、右键菜单、选择、绘制标绘、顶点编辑吸附、Three.js / deck.gl 与自定义 WebGL' },
  { id: 'maplibre-echarts', engine: 'maplibre', name: 'ECharts 联动', icon: '图', desc: 'ECharts 地理坐标系联动：涟漪散点、迁徙流向线与动态配色重绘' },
];

let serial = 200;
const C = (
  id: string, category: string, title: string, desc: string, tags: string[], source: string, hint?: string,
): ExampleItem => ({ id, code: String(++serial).padStart(2, '0'), engine: 'maplibre', category, title, desc, tags, source, hint });

const BASE = `const { createMapLibreMapPage } = await loadMapLibre();`;
const BAR = `const bar = document.getElementById('r-controls');
const info = document.createElement('div');
info.style.cssText = 'padding:4px 8px;background:#0f172add;color:#fff;font-size:12px;margin-bottom:4px;';
bar.appendChild(info);
const btn = (text, fn) => { const b = document.createElement('button'); b.className = 'g-btn'; b.textContent = text; b.onclick = fn; bar.appendChild(b); return b; };`;
const BLANK_PAGE = `${BASE}
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
${BAR}`;
const POINTS = `const points = [
  { name: '北京', pop: 88, lng: 116.397, lat: 39.908 },
  { name: '天津', pop: 62, lng: 117.200, lat: 39.134 },
  { name: '石家庄', pop: 48, lng: 114.515, lat: 38.042 },
  { name: '济南', pop: 71, lng: 117.120, lat: 36.651 },
  { name: '青岛', pop: 55, lng: 120.383, lat: 36.067 },
  { name: '郑州', pop: 93, lng: 113.625, lat: 34.747 },
  { name: '太原', pop: 42, lng: 112.549, lat: 37.857 },
  { name: '沈阳', pop: 68, lng: 123.431, lat: 41.805 },
];`;
const ICON = `const img = (color, text) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="' + color + '" opacity="0.75"/><text x="32" y="38" text-anchor="middle" fill="#fff" font-size="18">' + text + '</text></svg>');`;

export const MAPLIBRE_EXTRA_EXAMPLES: ExampleItem[] = [
  // ---------- 快速入门 · GPU 页面壳 ----------
  C('maplibre-page-shell', 'maplibre-start', 'MapLibre 配置化页面壳与 GPU 渲染',
    'createMapLibreMapPage 页面壳、工具条、状态栏、图层树与内置离线经纬网底图。',
    ['createMapLibreMapPage', '页面壳', 'WebGL'],
`${BASE}
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 10 },
});
setPage(page);
${BAR}
info.textContent = 'MapLibre GPU 页面壳已就绪 · zoom ' + page.map.getZoom();
page.map.on('zoomend', () => { info.textContent = '缩放：' + page.map.getZoom().toFixed(2) + '，bearing：' + page.map.getBearing().toFixed(1) + '°'; });
btn('定位北京', () => page.map.flyTo([116.397, 39.908], { zoom: 13 }));
btn('放大一级', () => page.map.zoomBy(1));
btn('明暗主题', () => { const dark = document.querySelector('.wgs-page').dataset.theme !== 'dark';
  page.updateConfig({ ui: { theme: dark ? 'dark' : 'light' } }); info.textContent = '主题：' + (dark ? '深色' : '浅色'); });
console.log('MapLibre 页面壳已就绪，左上角可切换底图');`,
    '无令牌时显示内置离线经纬网；填写天地图 key 后可切换在线矢量 / 影像底图。'),

  C('maplibre-page-blank', 'maplibre-start', '空白画布与自定义初值',
    'preset=blank 下自定义中心、缩放、bearing、pitch 与最小最大缩放级别。',
    ['preset', 'bearing', 'pitch'],
`${BASE}
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 12, bearing: 25, pitch: 45, minZoom: 3, maxZoom: 18 },
});
setPage(page);
const map = page.map;
${BAR}
info.textContent = 'bearing 25° / pitch 45° / zoom 12';
btn('俯瞰 60°', () => { map.setPitchValue(60); info.textContent = 'pitch ' + map.getPitch(); });
btn('旋转 30°', () => { map.rotateView(30); info.textContent = 'bearing ' + map.getBearing().toFixed(1); });
btn('回到正北', () => { map.resetRotation(); info.textContent = 'bearing 已归零'; });`,
    'MapLibre 原生支持相机 bearing 与 pitch，无需额外插件。'),

  C('maplibre-camera-orbit', 'maplibre-start', '原生相机动画：旋转 · 俯仰 · flyTo',
    'setCamera 组合 center / zoom / bearing / pitch 与曲线飞行，真实 3D 视角动画。',
    ['setCamera', 'flyTo', 'bearing', 'pitch'],
`${BLANK_PAGE}
btn('高空俯瞰 55°', () => { map.setCamera({ center: [116.397, 39.908], zoom: 13, bearing: 35, pitch: 55, duration: 1400 });
  info.textContent = '飞往高空倾斜视角'; });
btn('旋转一周', () => { map.rotateView(90); info.textContent = 'bearing ' + map.getBearing().toFixed(0) + '°'; });
btn('回正俯仰', () => { map.setPitchValue(0, 800); info.textContent = 'pitch 归零'; });
btn('复位', () => { map.resetView(); info.textContent = '复位完成'; });
info.textContent = '点击按钮体验 GPU 相机曲线动画';`,
    'bearing / pitch 通过 maplibregl.Map.easeTo 原生执行，画布与叠加层同步跟随。'),

  C('maplibre-globe', 'maplibre-start', 'Globe 球体投影与墨卡托切换',
    'MapLibre 5 原生 setProjection({type:"globe"})，地球视角与平面视角自由切换。',
    ['Globe', 'setProjectionType', 'MapLibre 5'],
`${BLANK_PAGE}
map.setProjectionType('globe');
map.setCamera({ center: [110, 32], zoom: 2.6, pitch: 20, duration: 900 });
btn('Globe 球体', () => { map.setProjectionType('globe'); info.textContent = '当前投影：globe'; });
btn('Mercator 平面', () => { map.setProjectionType('mercator'); info.textContent = '当前投影：mercator'; });
btn('全球视角', () => { map.flyTo([105, 30], { zoom: 2 }); info.textContent = '已缩放到全球'; });
info.textContent = '当前投影：globe（MapLibre 原生球体渲染）';`,
    'Globe 为 MapLibre 5 原生能力，需要 WebGL2 环境。'),

  C('maplibre-page-toolbar', 'maplibre-start', '工具条与状态栏联动',
    '通过 preset 与 toolbar/statusbar 配置控制组件位置和内容。',
    ['toolbar', 'statusbar', '页面壳'],
`${BASE}
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
  toolbar: { position: 'top-right', orientation: 'horizontal', items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'fullscreen'] },
  statusbar: { position: 'bottom-left', items: ['cursor-coord', 'zoom', 'scale', 'crs'] },
});
setPage(page);
${BAR}
info.textContent = '水平工具条 + 左下角状态栏（移动鼠标 / 缩放查看状态栏联动）';
btn('缩放状态', () => { info.textContent = 'zoom ' + page.map.getZoom().toFixed(2) + ' · ' + page.map.getViewState().scale.toFixed(1) + ' m/px'; });
let horizontal = true;
btn('切换工具条方向', () => { horizontal = !horizontal;
  page.updateConfig({ toolbar: { position: 'top-right', orientation: horizontal ? 'horizontal' : 'vertical',
    items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'fullscreen'] } });
  info.textContent = '工具条：' + (horizontal ? '水平' : '垂直'); });
let withScale = true;
btn('切换状态栏项', () => { withScale = !withScale;
  page.updateConfig({ statusbar: { position: 'bottom-left',
    items: withScale ? ['cursor-coord', 'zoom', 'scale', 'crs'] : ['cursor-coord', 'center', 'zoom'] } });
  info.textContent = '状态栏：' + (withScale ? '坐标 + 缩放 + 比例尺 + CRS' : '坐标 + 中心 + 缩放'); });`,
    '工具条浮于 WebGL 画布之上，不受地图瓦片遮挡。'),

  C('maplibre-page-theme', 'maplibre-start', '深浅主题与自定义 CSS 插槽',
    'updateConfig 切换主题并注入自定义 CSS 变量，无需重建地图实例。',
    ['theme', 'cssVars', 'slots'],
`${BASE}
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'standard', view: { center: [116.397, 39.908], zoom: 11 },
  ui: { theme: 'dark' },
});
setPage(page);
${BAR}
let dark = true;
btn('切换主题', () => { dark = !dark; page.updateConfig({ ui: { theme: dark ? 'dark' : 'light' } });
  info.textContent = '当前主题：' + (dark ? '深色' : '浅色'); });
btn('强调色', () => { page.updateConfig({ ui: { cssVars: { '--wgs-accent': '#f97316' } } });
  info.textContent = '已应用自定义强调色 #f97316'; });
info.textContent = '初始深色主题 · 点击按钮动态切换';`,
    'CSS 变量实时生效，画布无需重新初始化。'),

  // ---------- 数据解析与上图 ----------
  C('maplibre-data-vector', 'maplibre-data', 'GeoJSON 矢量上图与默认样式',
    'addGeoJSON 将点线面注册为共享 source + 原生 fill/line/circle 三层。',
    ['addGeoJSON', 'GeoJSON', '图层树'],
`${BLANK_PAGE}
map.addGeoJSON({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '北京' }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
  { type: 'Feature', properties: { name: '津京线' }, geometry: { type: 'LineString', coordinates: [[116.397, 39.908], [117.200, 39.134]] } },
  { type: 'Feature', properties: { name: '规划区' }, geometry: { type: 'Polygon', coordinates: [[[116.32, 39.86], [116.46, 39.86], [116.46, 39.95], [116.32, 39.95], [116.32, 39.86]]] } },
] }, { id: 'demo-vector', name: '示例矢量' });
info.textContent = '点 / 线 / 面已注册为原生 MapLibre 图层';
btn('定位图层', () => { map.fitToLayer('demo-vector'); info.textContent = '已定位到示例矢量'; });`,
    '右侧图层树可直接控制显隐，点线面共享同一 GeoJSON source。'),

  C('maplibre-data-expressions', 'maplibre-data', 'Style Spec 表达式直通与数据驱动着色',
    'circleRadius / circleColor 表达式直接下沉到 GPU，调用 setPaintProperty 实时变色。',
    ['setPaintProperty', '表达式', 'makeZoomInterpolate'],
`${BLANK_PAGE}
${POINTS}
map.addGeoJSON({ type: 'FeatureCollection', features: points.map((p) => ({
  type: 'Feature', properties: { name: p.name, pop: p.pop },
  geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
})) }, {
  id: 'cities', name: '城市人口',
  style: { type: 'circle', circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 40, 7, 100, 20],
    circleColor: ['case', ['>', ['get', 'pop'], 80], '#dc2626', '#2563eb'],
    circleStrokeColor: '#ffffff', circleStrokeWidth: 2 },
});
info.textContent = '半径与颜色由 pop 字段的数据表达式驱动';
btn('改为绿色分级', () => { map.setPaintProperty('cities', 'circle-color', map.makeDataStep('pop', [[50, '#86efac'], [70, '#22c55e'], [90, '#15803d']]));
  info.textContent = '已通过 setPaintProperty 下沉 step 表达式'; });
btn('恢复红色高值', () => { map.setPaintProperty('cities', 'circle-color', ['case', ['>', ['get', 'pop'], 80], '#dc2626', '#2563eb']);
  info.textContent = '已恢复 case 表达式'; });
btn('查看 Style Spec', () => { const s = map.getStyleSpec(); info.textContent = 'Style layers: ' + s.layers.length + '，sources: ' + Object.keys(s.sources).length; });`,
    'setPaintProperty 直接调用 MapLibre 原生 API，无需重绘数据。'),

  C('maplibre-data-csv-topo', 'maplibre-data', 'CSV 坐标表与 TopoJSON 解析',
    'addCsvWithCoords / addTopoJSON 统一解析为 EPSG:4326 矢量图层。',
    ['addCsvWithCoords', 'addTopoJSON'],
`${BLANK_PAGE}
map.addCsvWithCoords('name,lng,lat,value\\nA,116.38,39.90,12\\nB,116.42,39.92,28\\nC,116.40,39.95,45',
  { id: 'csv-points', name: 'CSV 点位', lngField: 'lng', latField: 'lat' });
const topology = { type: 'Topology',
  objects: { area: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', arcs: [[0]] }] } },
  arcs: [[[116.35, 39.88], [116.45, 39.88], [116.45, 39.96], [116.35, 39.96], [116.35, 39.88]]] };
map.addTopoJSON(topology, { id: 'topo-area', name: 'TopoJSON 区域' });
info.textContent = 'CSV 3 点 + TopoJSON 1 面已上图';
btn('定位全部', () => { map.fitToLayers(['csv-points', 'topo-area']); });`,
    'CSV 的经纬度列名可通过 lngField / latField 指定。'),

  C('maplibre-data-kml-gpx', 'maplibre-data', 'KML 与 GPX 轨迹解析',
    'addKml / addGpx 解析地标与航点，统一写入 MapLibre 图层。',
    ['addKml', 'addGpx'],
`${BLANK_PAGE}
map.addKml('<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>KML 地标</name><Point><coordinates>116.397,39.908</coordinates></Point></Placemark></Document></kml>', { id: 'kml-demo', name: 'KML 地标' });
map.addGpx('<gpx version="1.1"><wpt lat="39.920" lon="116.430"><name>GPX 航点</name></wpt></gpx>', { id: 'gpx-demo', name: 'GPX 航点' });
info.textContent = 'KML 与 GPX 已解析为原生 circle 图层';
btn('定位', () => map.fitToLayers(['kml-demo', 'gpx-demo']));`,
    'KML / GPX 文本直接传入，无需外部转换服务。'),

  C('maplibre-data-wkt-wkb', 'maplibre-data', 'WKT / WKB 与 WKT 工具',
    'addWkt / addWkb 上图，getWktArea / getWktLength / transformWkt 提供几何计算。',
    ['addWkt', 'addWkb', 'WKT'],
`${BLANK_PAGE}
const poly = 'POLYGON((116.36 39.89, 116.43 39.89, 116.43 39.93, 116.36 39.93, 116.36 39.89))';
map.addWkt(poly, { id: 'wkt-poly', name: 'WKT 面' });
map.addWkt('LINESTRING(116.35 39.908, 116.45 39.908)', { id: 'wkt-line', name: 'WKT 线' });
info.textContent = '面面积 ' + (map.getWktArea(poly) / 1e6).toFixed(1) + ' km² · 线长 ' + (map.getWktLength('LINESTRING(116.35 39.908, 116.45 39.908)') / 1000).toFixed(1) + ' km';
btn('坐标转换', () => { const w = map.transformWkt('POINT(116.397 39.908)', 'EPSG:4326', 'GCJ-02');
  info.textContent = '4326 → GCJ-02：' + w; });
btn('定位', () => map.fitToLayer('wkt-poly'));`,
    'WKT 工具基于共享纯逻辑核心，与引擎渲染解耦。'),

  C('maplibre-data-pick', 'maplibre-data', '原生要素拾取与高亮',
    'pickFeature 基于 queryRenderedFeatures，点击画布拾取矢量瓦片与 GeoJSON 要素。',
    ['pickFeature', 'highlight', 'queryRenderedFeatures'],
`${BLANK_PAGE}
${POINTS}
map.addGeoJSON({ type: 'FeatureCollection', features: points.map((p, i) => ({
  type: 'Feature', id: 'city-' + i, properties: { name: p.name, pop: p.pop },
  geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
})) }, { id: 'pick-cities', name: '可拾取城市' });
let hl = null;
const pickAt = (pixel) => {
  const hit = map.pickFeature(pixel, { hitTolerance: 14 });
  if (!hit) { hl?.clear(); hl = null; info.textContent = '未拾取到要素'; return; }
  hl = map.highlight(hit.feature.id, { style: { type: 'circle', circleRadius: 14, circleColor: '#f97316' } });
  info.textContent = '拾取：' + hit.feature.properties.name + '（图层 ' + hit.layerId + '）' + (hl ? ' · 已高亮' : ' · 高亮未命中');
};
map.on('click', (e) => { const p = map.map.project(e.lngLat); pickAt([p.x, p.y]); });
btn('拾取北京', () => { const p = map.map.project([116.397, 39.908]); pickAt([p.x, p.y]); });
btn('清除高亮', () => { hl?.clear(); hl = null; info.textContent = '高亮已清除'; });
info.textContent = '点击城市点或按「拾取北京」查看原生拾取与高亮';`,
    '原生拾取同时适用于 MVT / PMTiles 矢量瓦片与 GeoJSON 图层。'),

  // ---------- 空间分析与专题图 ----------
  C('maplibre-analysis', 'maplibre-analysis', '缓冲 · 布尔运算 · 空间查询',
    'buffer / intersect / union / difference / queryByCircle / nearestPoint 共享纯逻辑核心。',
    ['buffer', 'intersect', 'nearestPoint'],
`${BLANK_PAGE}
const a = 'POLYGON((116.36 39.89, 116.41 39.89, 116.41 39.93, 116.36 39.93, 116.36 39.89))';
const b = 'POLYGON((116.39 39.91, 116.44 39.91, 116.44 39.95, 116.39 39.95, 116.39 39.89))';
map.addWkt(a, { id: 'shape-a', name: '区域 A' });
map.addWkt(b, { id: 'shape-b', name: '区域 B' });
const inter = map.intersect(a, b);
map.addGeoJSON(inter, { id: 'shape-inter', name: '交集高亮',
  style: { type: 'fill', fillColor: '#f97316', fillOpacity: 0.6, lineColor: '#ea580c', lineWidth: 2 } });
info.textContent = '交集 ' + inter.features.length + ' 个要素 · 最近点 ' + JSON.stringify(map.nearestPoint([116.397, 39.908], a)?.position ?? []);
btn('缓冲 A 1km', () => { map.removeLayer('buf-a');
  map.addGeoJSON(map.buffer(a, 1000), { id: 'buf-a', name: 'A 缓冲区 1km',
    style: { type: 'fill', fillColor: '#38bdf8', fillOpacity: 0.3, lineColor: '#0284c7', lineWidth: 1.5 } });
  info.textContent = '已生成 1km 缓冲面'; });
btn('删除缓冲', () => { map.removeLayer('buf-a'); info.textContent = '缓冲已移除'; });`,
    '空间分析基于 Turf 纯逻辑核心，结果直接作为 GeoJSON 图层上图。'),

  C('maplibre-heatmap-cluster', 'maplibre-analysis', '原生 GPU 热力图与点聚合',
    'MapLibre heatmap layer 与 GeoJSON cluster source 由 GPU 计算，支持表达式色带。',
    ['addHeatmap', 'addCluster', 'GPU'],
`${BLANK_PAGE}
${POINTS}
const dense = [];
for (let i = 0; i < 120; i++) {
  const c = points[i % points.length];
  dense.push({ name: c.name, lng: c.lng + (Math.random() - 0.5) * 0.08, lat: c.lat + (Math.random() - 0.5) * 0.06, pop: c.pop });
}
btn('GPU 热力图', () => { map.removeLayer('demo-cluster');
  map.addHeatmap(dense, { id: 'demo-heat', name: 'GPU 热力图', radius: 26, intensity: 1.4 });
  info.textContent = '原生 heatmap layer 已渲染 120 个权重点'; });
btn('原生点聚合', () => { map.removeLayer('demo-heat');
  map.addCluster(dense, { id: 'demo-cluster', name: '点聚合', radius: 45, color: '#2563eb' });
  info.textContent = 'GeoJSON cluster 聚合圆与数量标注已启用'; });
btn('热力图', () => { map.removeLayer('demo-cluster'); map.addHeatmap(dense, { id: 'demo-heat', name: 'GPU 热力图' }); });
map.addHeatmap(dense, { id: 'demo-heat', name: 'GPU 热力图', radius: 26, intensity: 1.4 });
info.textContent = '初始：原生 GPU 热力图（120 点）';`,
    '缩放地图可观察 cluster 聚合圆动态拆分，完全由 MapLibre 原生 source 完成。'),

  C('maplibre-choropleth', 'maplibre-analysis', '数据驱动分级填色与图例',
    'classifyValues 计算分级断点，step 表达式下沉到 GPU 生成 fill-color。',
    ['addChoropleth', 'step 表达式', 'legend'],
`${BLANK_PAGE}
const geo = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: 'A', pop: 22 }, geometry: { type: 'Polygon', coordinates: [[[116.34,39.88],[116.38,39.88],[116.38,39.92],[116.34,39.92],[116.34,39.88]]] } },
  { type: 'Feature', properties: { name: 'B', pop: 48 }, geometry: { type: 'Polygon', coordinates: [[[116.38,39.88],[116.42,39.88],[116.42,39.92],[116.38,39.92],[116.38,39.88]]] } },
  { type: 'Feature', properties: { name: 'C', pop: 76 }, geometry: { type: 'Polygon', coordinates: [[[116.42,39.88],[116.46,39.88],[116.46,39.92],[116.42,39.92],[116.42,39.88]]] } },
  { type: 'Feature', properties: { name: 'D', pop: 95 }, geometry: { type: 'Polygon', coordinates: [[[116.38,39.92],[116.42,39.92],[116.42,39.96],[116.38,39.96],[116.38,39.92]]] } },
] };
map.addChoropleth(geo, 'pop', { id: 'choropleth', name: '人口分级', classes: 4 });
info.textContent = '分级图例 ' + map.getLayerLegend('choropleth').length + ' 档 · step 表达式已下沉';
btn('定位', () => map.fitToLayer('choropleth'));`,
    '右侧图例由 classifyValues 自动生成，颜色与 GPU 渲染表达式一致。'),

  C('maplibre-thematic-suite', 'maplibre-analysis', '网格统计 · 六边形 · 等值线',
    'computeGridStat / computeHexbin / computeIsolines 共享核心 + MapLibre 数据驱动填色。',
    ['addGridStat', 'addHexbin', 'addIsoline'],
`${BLANK_PAGE}
${POINTS}
const pts = points.map((p) => ({ lng: p.lng, lat: p.lat, value: p.pop }));
btn('网格统计', () => { map.removeLayer('demo-hex'); map.removeLayer('demo-iso');
  map.addGridStat([116.30, 39.80, 116.55, 40.05], 5000, pts, { id: 'demo-grid', name: '网格统计' });
  info.textContent = '网格统计已生成'; });
btn('六边形聚合', () => { map.removeLayer('demo-grid'); map.removeLayer('demo-iso');
  map.addHexbin(pts, { id: 'demo-hex', name: '六边形聚合', radius: 6000 });
  info.textContent = '六边形聚合已生成'; });
btn('等值线', () => { map.removeLayer('demo-grid'); map.removeLayer('demo-hex');
  const width = 20, height = 20, values = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    values.push(Math.round(20 + 70 * Math.exp(-(((x - 10) ** 2 + (y - 10) ** 2) / 45))));
  }
  map.addIsoline({ bounds: [116.30, 39.80, 116.50, 40.00], width, height, values }, { id: 'demo-iso', name: '等值线', interval: 10 });
  info.textContent = '等值线 / 等值面已生成'; });
map.addGridStat([116.30, 39.80, 116.55, 40.05], 5000, pts, { id: 'demo-grid', name: '网格统计' });
info.textContent = '初始：网格统计 · 点击按钮切换专题类型';`,
    '三个专题图共用同一套分类与图例核心，渲染层使用 MapLibre 原生 fill / line / symbol。'),

  C('maplibre-extrusion', 'maplibre-analysis', '3D 建筑挤出与倾斜视角',
    'fill-extrusion 原生 3D 建筑体块 + 垂直渐变 + 相机俯仰。',
    ['addExtrusion', 'fill-extrusion', '3D'],
`${BLANK_PAGE}
const buildings = [
  { lon: 116.390, lat: 39.905, h: 120 },
  { lon: 116.396, lat: 39.908, h: 180 },
  { lon: 116.402, lat: 39.910, h: 90 },
  { lon: 116.395, lat: 39.914, h: 240 },
  { lon: 116.404, lat: 39.902, h: 150 },
];
const data = { type: 'FeatureCollection', features: buildings.map((b, i) => ({
  type: 'Feature', properties: { id: i, height: b.h },
  geometry: { type: 'Polygon', coordinates: [[
    [b.lon - 0.0015, b.lat - 0.0012], [b.lon + 0.0015, b.lat - 0.0012],
    [b.lon + 0.0015, b.lat + 0.0012], [b.lon - 0.0015, b.lat + 0.0012], [b.lon - 0.0015, b.lat - 0.0012],
  ]] },
})) };
map.addExtrusion(data, { id: 'buildings-3d', name: '3D 建筑', heightField: 'height', color: '#38bdf8', verticalGradient: true });
map.setCamera({ center: [116.397, 39.908], zoom: 15.2, bearing: -35, pitch: 60, duration: 1200 });
info.textContent = '5 栋 fill-extrusion 建筑已挤出（最高 240m）';
btn('环绕旋转', () => { map.rotateView(45); map.map.once('moveend', () => { info.textContent = 'bearing ' + map.getBearing().toFixed(0) + '°'; }); });
btn('抬高视角', () => { map.setPitchValue(75); map.map.once('moveend', () => { info.textContent = 'pitch ' + map.getPitch() + '°'; }); });`,
    'MapLibre 原生 fill-extrusion 图层，无需三维地球引擎即可呈现城市体块。'),

  // ---------- 图层操作 ----------
  C('maplibre-layer-ops', 'maplibre-layers', '样式规则 · 过滤 · 显隐 · 锁定',
    'setLayerStyle / setLayerFilter 直接生成 MapLibre match 表达式与原生 filter。',
    ['setLayerStyle', 'setLayerFilter', 'lockLayer'],
`${BLANK_PAGE}
${POINTS}
map.addGeoJSON({ type: 'FeatureCollection', features: points.map((p, i) => ({
  type: 'Feature', id: 'c' + i, properties: { name: p.name, pop: p.pop },
  geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
})) }, { id: 'ops', name: '操作图层' });
map.fitBounds([112.2, 33.6, 124.0, 42.4], 36);
const highCount = () => points.filter((p) => p.pop >= 70).length;
btn('仅显示高人口', () => { map.setLayerFilter('ops', ['>=', ['get', 'pop'], 70]);
  info.textContent = '原生 filter：pop >= 70（命中 ' + highCount() + ' / ' + points.length + ' 个城市）'; });
btn('清除过滤', () => { map.setLayerFilter('ops', null); info.textContent = '过滤已清除（显示 ' + points.length + ' 个城市）'; });
btn('规则着色', () => { map.setLayerStyle('ops', (f) => ({ type: 'circle',
  circleRadius: Number(f.properties.pop) > 70 ? 14 : 8,
  circleColor: Number(f.properties.pop) > 70 ? '#dc2626' : '#2563eb' }));
  info.textContent = 'StyleRuleFn 已下沉为 match 表达式（红=高人口，蓝=低人口）'; });
let locked = false;
map.on('layer:lock-blocked', () => { info.textContent = '图层已锁定，请先解锁后再操作'; });
btn('锁定 / 解锁', () => { locked = !locked; if (locked) map.lockLayer('ops'); else map.unlockLayer('ops');
  info.textContent = locked ? '图层已锁定（图层树显示 🔒，显隐/样式/排序均被阻止）' : '图层已解锁'; });
btn('隐藏 / 显示', () => { const r = map.getLayer('ops'); map.setLayerVisible('ops', !r.visible);
  info.textContent = '显隐：' + map.getLayer('ops').visible; });
info.textContent = '已显示 ' + points.length + ' 个城市：点击「仅显示高人口」按 pop 过滤';`,
    '右侧图层树同步反映显隐与分组状态。'),

  C('maplibre-layer-group', 'maplibre-layers', '图层组与批量显隐',
    'layerGroup 将多个 MapLibre 图层归入一个逻辑分组统一控制。',
    ['layerGroup', 'getLayerTree'],
`${BLANK_PAGE}
map.addGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [116.38, 39.90] } }] }, { id: 'g1', name: '子层 1' });
map.addGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [116.42, 39.92] } }] }, { id: 'g2', name: '子层 2' });
const group = map.layerGroup('城市分组', ['g1', 'g2']);
info.textContent = '图层树节点数 ' + map.getLayerTree().length + ' · 分组含 ' + group.layerIds.length + ' 层';
btn('隐藏整组', () => { group.setVisible(false); info.textContent = '整组已隐藏'; });
btn('显示整组', () => { group.setVisible(true); info.textContent = '整组已显示'; });
btn('整体透明度', () => { group.setOpacity(0.4); info.textContent = '整组透明度 0.4'; });`,
    '图层树中分组作为父节点，子图层嵌套在 children 下。'),

  C('maplibre-layer-order', 'maplibre-layers', '图层排序与缩放区间',
    'setLayerZIndex / sortLayers / setLayerMinMaxZoom 控制图层叠放与缩放可见区间，图层树支持拖拽排序。',
    ['setLayerZIndex', 'sortLayers', 'setLayerMinMaxZoom'],
`${BLANK_PAGE}
page.updateConfig({ panels: { layers: { position: 'right', opened: true, width: 240 }, layerTreeDraggable: true } });
map.addGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [116.402, 39.901] } }] },
  { id: 'low', name: '下层蓝点（全缩放可见）', style: { type: 'circle', circleRadius: 22, circleColor: '#2563eb', circleOpacity: 0.9 } });
map.addGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [116.40, 39.90] } }] },
  { id: 'top', name: '上层红点（zoom 11–14）', style: { type: 'circle', circleRadius: 28, circleColor: '#ef4444', circleOpacity: 0.85 } });
map.setLayerMinMaxZoom('top', 11, 14);
const orderText = () => (map.map.getStyle?.()?.layers ?? [])
  .filter((l) => l.id === 'wgs-l-top-circle' || l.id === 'wgs-l-low-circle')
  .reverse().map((l) => (l.id.includes('-top-') ? '红点' : '蓝点')).join(' 在 ');
const status = () => {
  const z = map.getZoom();
  const inRange = z >= 11 && z <= 14;
  info.textContent = 'zoom ' + z.toFixed(1) + ' · 上层红点 ' + (inRange ? '可见' : '超出 11–14 已隐藏')
    + ' · 画布叠放（自顶向底）：' + orderText() + ' · 图层树可拖拽排序';
};
map.on('zoomend', status);
btn('调整顺序', () => { map.setLayerZIndex('low', 99); status(); });
btn('上移红点', () => { map.moveLayerUp('top'); status(); });
btn('下移红点', () => { map.moveLayerDown('top'); status(); });
btn('置顶红点', () => { map.moveLayerToTop('top'); status(); });
btn('置底红点', () => { map.moveLayerToBottom('top'); status(); });
btn('放大到 15', () => { map.flyTo([116.40, 39.90], { zoom: 15 }); });
btn('回到 12', () => { map.flyTo([116.40, 39.90], { zoom: 12 }); });
status();`,
    '缩放区间调用 MapLibre setLayerZoomRange；排序调用原生 moveLayer，图层树拖拽同步生效。'),

  C('maplibre-layer-legend-blend', 'maplibre-layers', '图例与画布混合模式',
    'layerBlend 设置 WebGL 画布 CSS mix-blend-mode，图例由图层记录自动输出。',
    ['layerBlend', 'getLayerLegend'],
`${BLANK_PAGE}
map.addChoropleth({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { v: 20 }, geometry: { type: 'Polygon', coordinates: [[[116.36,39.89],[116.40,39.89],[116.40,39.93],[116.36,39.93],[116.36,39.89]]] } },
  { type: 'Feature', properties: { v: 80 }, geometry: { type: 'Polygon', coordinates: [[[116.40,39.89],[116.44,39.89],[116.44,39.93],[116.40,39.93],[116.40,39.89]]] } },
] }, 'v', { id: 'legend-layer', name: '图例图层' });
info.textContent = '图例 ' + map.getLayerLegend('legend-layer').length + ' 项';
btn('multiply 混合', () => { map.layerBlend('legend-layer', 'multiply'); info.textContent = '画布 mix-blend-mode: multiply'; });
btn('screen 混合', () => { map.layerBlend('legend-layer', 'screen'); info.textContent = '画布 mix-blend-mode: screen'; });
btn('恢复 normal', () => { map.layerBlend('legend-layer', 'normal'); info.textContent = '画布混合模式已恢复'; });`,
    '混合模式作用于同相机透明叠加画布，底图不会被 screen 洗白。'),

  C('maplibre-local-labels', 'maplibre-layers', '离线中文标注 · 本地字形',
    'localIdeographFontFamily 使用本机 CJK 字形绘制中文标注，无需远程 glyphs PBF。',
    ['localIdeographFontFamily', 'addLocalTextLabels', 'text-font'],
`const { createMapLibreMapPage, DEFAULT_LOCAL_IDEOGRAPH_FONT_FAMILY, DEFAULT_LOCAL_TEXT_FONT } = await loadMapLibre();
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 7 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
}, { localIdeographFontFamily: DEFAULT_LOCAL_IDEOGRAPH_FONT_FAMILY });
setPage(page);
const map = page.map;
${BAR}
const cities = [
  { name: '北京', lng: 116.397, lat: 39.908 },
  { name: '天津', lng: 117.200, lat: 39.134 },
  { name: '石家庄', lng: 114.515, lat: 38.042 },
  { name: '济南', lng: 117.120, lat: 36.651 },
  { name: '青岛', lng: 120.383, lat: 36.067 },
  { name: '郑州', lng: 113.625, lat: 34.747 },
  { name: '太原', lng: 112.549, lat: 37.857 },
  { name: '沈阳', lng: 123.431, lat: 41.805 },
];
const labelFeatures = { type: 'FeatureCollection', features: cities.map((c) => ({
  type: 'Feature', properties: { name: c.name }, geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
})) };
map.addLocalTextLabels(labelFeatures, { id: 'cn-labels', name: '离线中文标注', fontSize: 22, textColor: '#0f172a', haloColor: '#ffffff', haloWidth: 2 });
btn('切换本机字体栈', () => {
  map.addLocalTextLabels(labelFeatures, { id: 'cn-labels', name: '离线中文标注', fontSize: 24,
    textColor: '#1d4ed8', haloColor: '#ffffff', haloWidth: 2,
    textFont: ['PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', 'sans-serif'] });
  info.textContent = '已切换 text-font：PingFang SC → Microsoft YaHei → Noto Sans CJK SC';
});
info.textContent = '本机 CJK 字形：' + DEFAULT_LOCAL_IDEOGRAPH_FONT_FAMILY.split(',')[0].trim() + ' · 零远程 glyphs 请求';
`,
    '纯中文 symbol 标注由 localIdeographFontFamily 本机渲染，离线可用且不会出现方块字。'),

  // ---------- 地图编排 ----------
  C('maplibre-compare-swipe', 'maplibre-composition', '双实例真裁剪卷帘对比',
    'swap / swipeCompare 使用两个 MapLibre 实例与 clip-path 真实裁剪，支持地形与矢量。',
    ['swipeCompare', 'clip-path'],
`${BLANK_PAGE}
map.addGeoJSON({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: '对照面' }, geometry: { type: 'Polygon', coordinates: [[[116.32,39.87],[116.47,39.87],[116.47,39.95],[116.32,39.95],[116.32,39.87]]] } },
] }, { id: 'swipe-layer', name: '对照面',
  style: { type: 'fill', fillColor: '#f97316', fillOpacity: 0.55, lineColor: '#ea580c', lineWidth: 2 } });
const swipe = map.swipeCompare('wgs-offline-grid', 'swipe-layer', { position: 50 });
info.textContent = '拖动中间分割轴对比两个 MapLibre 画布';
btn('卷帘 30%', () => { swipe.setPosition(30); info.textContent = '卷帘位置 30%'; });
btn('卷帘 70%', () => { swipe.setPosition(70); info.textContent = '卷帘位置 70%'; });
btn('停止卷帘', () => { swipe.stop(); info.textContent = '卷帘已停止'; });`,
    '卷帘为两个独立 WebGL 画布的真裁剪，不是半透明叠加。'),

  C('maplibre-layout-suite', 'maplibre-composition', '鹰眼 · 放大镜 · 画中画 · 多窗格 · 差异高亮',
    '编排组件套件一键挂载，所有视图共享相机状态。',
    ['overviewMap', 'magnifier', 'insetMap', 'differenceHighlight'],
`${BLANK_PAGE}
const a = 'POLYGON((116.36 39.89, 116.42 39.89, 116.42 39.94, 116.36 39.94, 116.36 39.89))';
const b = 'POLYGON((116.39 39.91, 116.45 39.91, 116.45 39.96, 116.39 39.96, 116.39 39.89))';
let ov = null, mag = null, inset = null, diff = null;
btn('鹰眼', () => { ov?.remove(); ov = map.overviewMap(); info.textContent = '鹰眼已挂载'; });
btn('放大镜', () => { mag?.remove(); mag = map.magnifier(116.397, 39.908, 2); info.textContent = '放大镜已挂载'; });
btn('画中画', () => { inset?.remove(); inset = map.insetMap([116.36, 39.89, 116.45, 39.96]); info.textContent = '画中画已挂载'; });
btn('差异高亮', () => { diff?.remove(); diff = map.differenceHighlight(a, b); info.textContent = '差异区域已高亮 (' + diff.result.features.length + ')'; });
btn('多窗格', () => { map.multiPaneLayout({ panes: [{ id: 'p1', title: '视图一', center: [116.397, 39.908], zoom: 12 }, { id: 'p2', title: '视图二', center: [116.42, 39.92], zoom: 12 }] }); info.textContent = '多窗格已挂载'; });
info.textContent = '点击按钮逐项启用编排能力';`,
    '所有编排视图均为 MapLibre 原生实例并实时同步相机。'),

  // ---------- 视图 · 时间轴 · 导出 ----------
  C('maplibre-export', 'maplibre-time-view', '高 DPI 原生重渲染导出 PNG / PDF',
    'exportImage 临时提升 setPixelRatio 后重新渲染 WebGL 画布，输出 2x/3x 高清图。',
    ['exportImage', 'setPixelRatio', '高 DPI'],
`${BLANK_PAGE}
map.addGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: '北京' },
  geometry: { type: 'Point', coordinates: [116.397, 39.908] } }] }, { id: 'export-pt', name: '导出标注点' });
const out = document.createElement('div');
out.style.cssText = 'background:#0f172add;color:#fff;font-size:11px;padding:6px;max-height:170px;overflow:auto;width:140px;';
bar.appendChild(out);
btn('导出 2x PNG', async () => { const blob = await map.exportImage({ format: 'image/png', scale: 2, autoDownload: false });
  const url = URL.createObjectURL(blob);
  out.innerHTML = '';
  const im = document.createElement('img'); im.src = url;
  im.style.cssText = 'width:120px;height:80px;object-fit:cover;border:1px solid #38bdf8;display:block;';
  const a = document.createElement('a'); a.href = url; a.download = 'maplibre-2x.png'; a.textContent = 'PNG ' + (blob.size / 1024).toFixed(1) + ' KB';
  a.style.cssText = 'display:block;color:#7dd3fc;margin-top:4px;';
  out.appendChild(im); out.appendChild(a);
  info.textContent = '2x 高 DPI PNG 已导出 ' + blob.size + ' 字节'; });
btn('导出 PDF', async () => { const blob = await map.exportPdf({ scale: 2, autoDownload: false });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'maplibre-map.pdf';
  a.textContent = 'PDF ' + (blob.size / 1024).toFixed(1) + ' KB';
  a.style.cssText = 'display:block;color:#7dd3fc;margin-top:6px;';
  out.appendChild(a);
  info.textContent = 'PDF 已生成 ' + blob.size + ' 字节，点击链接下载'; });
info.textContent = '导出使用原生高像素比重渲染，不依赖 DOM 截图';`,
    'exportImage 会临时提升 MapLibre pixelRatio，渲染完成后自动还原。'),

  C('maplibre-timeline', 'maplibre-time-view', '原生表达式时间过滤与轨迹回放',
    'setLayerTimeBinding 将时间条件转为 MapLibre filter 表达式，随 tick 实时更新。',
    ['createTimeline', 'setLayerTimeBinding', 'addTrajectoryPlayback'],
`${BLANK_PAGE}
const t0 = Date.now();
const track = [
  { time: t0, lngLat: [116.36, 39.89] },
  { time: t0 + 2000, lngLat: [116.39, 39.91] },
  { time: t0 + 4000, lngLat: [116.42, 39.93] },
  { time: t0 + 6000, lngLat: [116.45, 39.90] },
];
const moving = map.addTrajectoryPlayback(track, { autoPlay: false });
btn('播放 / 暂停', () => { const tl = moving.timeline;
  tl.getCurrentTime() >= t0 + 6000 ? tl.seek(t0) : (tl.getCurrentTime() === t0 ? tl.play() : (tl.getStatus().playing ? tl.pause() : tl.play()));
  info.textContent = '轨迹位置 ' + moving.getPosition().map((n) => n.toFixed(4)).join(', '); });
btn('导出逐帧', async () => {
  const frames = await map.exportTimelineFrames({ count: 3 });
  let gallery = document.getElementById('r-frame-gallery');
  if (!gallery) { gallery = document.createElement('div'); gallery.id = 'r-frame-gallery'; gallery.style.cssText = 'display:flex;flex-direction:column;gap:6px;margin-top:6px;'; bar.appendChild(gallery); }
  gallery.innerHTML = '';
  frames.forEach((blob, i) => {
    const url = URL.createObjectURL(blob);
    const im = document.createElement('img'); im.src = url;
    im.style.cssText = 'width:150px;height:86px;object-fit:cover;border:1px solid #38bdf8;display:block;';
    const a = document.createElement('a'); a.href = url; a.download = 'timeline-frame-' + i + '.png';
    a.textContent = '帧 ' + (i + 1) + ' · ' + (blob.size / 1024).toFixed(1) + ' KB';
    a.style.cssText = 'display:block;color:#7dd3fc;font-size:11px;';
    const box = document.createElement('div'); box.append(im, a); gallery.appendChild(box);
  });
  info.textContent = '已导出 ' + frames.length + ' 帧（缩略图与下载链接见下方）';
});
info.textContent = '轨迹回放包含插值移动点与轨迹线';`,
    '播放基于时间轴插值，移动点连续平滑而非跳跃。'),

  C('maplibre-view-location', 'maplibre-time-view', '视图历史 · 锁定 · 漫游 · 书签',
    'viewHistory / lockView / animateAlong / addBookmark / serializeState 完整视图能力。',
    ['viewHistory', 'lockView', 'animateAlong', 'serializeState'],
`${BLANK_PAGE}
const history = map.viewHistory();
let lock = null;
btn('漫游路径', () => { map.animateAlong([[116.35,39.89],[116.40,39.91],[116.45,39.93]], { duration: 1200,
  onEnd: () => { info.textContent = '漫游结束'; } }); info.textContent = '路径漫游中'; });
btn('回退 / 前进', () => { if (history.canBack()) history.back(); else if (history.canForward()) history.forward();
  info.textContent = '历史栈 ' + history.getHistory().length; });
btn('锁定 / 解锁', () => { if (lock) { lock.unlock(); lock = null; info.textContent = '已解锁'; }
  else { lock = map.lockView(); info.textContent = '已锁定'; } });
btn('书签', () => { map.addBookmark('北京'); map.flyTo([121.473, 31.230], { zoom: 13 });
  info.textContent = '书签「北京」已保存；点击恢复'; });
btn('恢复书签', () => { map.gotoBookmark('北京'); info.textContent = '已恢复书签'; });
btn('状态序列化', () => { const s = map.serializeState(); info.textContent = 'center ' + s.center.join(',') + ' zoom ' + s.zoom; });
info.textContent = '视图历史与书签就绪';`,
    '书签保存完整 center / zoom / bearing / pitch 姿态。'),

  // ---------- OGC 与公开服务 ----------
  C('maplibre-service-wms-xyz', 'maplibre-services', 'WMS 1.3.0 · XYZ · TMS 公开瓦片服务',
    'wgs-wms 自定义协议修正 EPSG:3857 bbox 轴序；XYZ / TMS 走原生 raster source。',
    ['addWms', 'addXyz', 'addTms', 'wgs-wms'],
`${BLANK_PAGE}
const clearTiles = () => { ['xyz-demo', 'wms-demo', 'tms-demo'].forEach((id) => map.removeLayer(id)); };
btn('XYZ 街道底图', () => { clearTiles();
  map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'xyz-demo', name: 'XYZ 街道' });
  info.textContent = 'XYZ 瓦片已加载'; });
btn('WMS 1.3.0', () => { clearTiles();
  map.addWms('https://ows.terrestris.de/osm/service', { layers: 'TOPO-WMS' }, { id: 'wms-demo', name: 'WMS 地形' });
  info.textContent = 'WMS 1.3.0 自定义协议（bbox 轴序已修正）'; });
btn('TMS', () => { clearTiles();
  map.addTms('/mock-ogc/tiles/{z}/{x}/{y}.png', { id: 'tms-demo', name: '本地 TMS' });
  info.textContent = 'TMS 瓦片已添加（scheme=tms 反转 Y）'; });
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'xyz-demo', name: 'XYZ 街道' });
info.textContent = '初始：XYZ 街道底图 · 点击按钮切换服务';`,
    'WMS 1.3.0 在 EPSG:3857 下由 addProtocol 自动交换 bbox 轴序，避免瓦片空白。'),

  C('maplibre-service-wmts', 'maplibre-services', 'WMTS Capabilities 与 EOX 服务',
    'getWmtsCapabilities 解析 Capabilities 并对同域 http ResourceURL 升级 https。',
    ['getWmtsCapabilities', 'addWmtsFromCapabilities'],
`${BLANK_PAGE}
const cap = await map.getWmtsCapabilities('/mock-ogc/wmts');
await map.addWmtsFromCapabilities('/mock-ogc/wmts', 'mock:base', { id: 'mock-wmts', name: '本地 WMTS', capabilities: cap });
info.textContent = 'Capabilities 解析出 ' + cap.layers.length + ' 个图层 · 本地 WMTS 已叠加';
btn('EOX WMTS Capabilities', async () => { try {
  map.removeLayer('eox-wmts');
  const eox = await map.getWmtsCapabilities('https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml');
  info.textContent = 'EOX Capabilities 解析出 ' + eox.layers.length + ' 个图层';
  // EOX 同时提供 WGS84 与 GoogleMapsCompatible 两套图层；3857 底图必须选 _3857 图层，否则瓦片错位
  // 将本地模拟 WMTS 调淡并降低缩放级别，减少并发瓦片数，避免 EOX 限流导致首屏长时间空白
  map.setLayerOpacity('mock-wmts', 0.18);
  map.map.jumpTo({ center: [116.397, 39.908], zoom: 11 });
  await map.addWmtsFromCapabilities('https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml', 's2cloudless-2024_3857',
    { id: 'eox-wmts', name: 'EOX 影像', matrixSet: 'GoogleMapsCompatible', opacity: 0.95, capabilities: eox });
  info.textContent += ' · 影像图层已加载（EOX 公开服务限流，瓦片需数秒陆续到达）';
} catch (e) { info.textContent = 'EOX 服务不可达（离线环境可用本地 WMTS）：' + String(e).slice(0, 80); } });
btn('3857 影像对齐校验', () => {
  map.removeLayer('eox-wmts');
  map.setLayerOpacity('mock-wmts', 0.18);
  map.map.jumpTo({ center: [116.397, 39.908], zoom: 11 });
  map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { id: 'eox-wmts', name: '3857 影像对齐校验', opacity: 0.95 });
  info.textContent = '同域 3857 影像叠加：用于校验 EOX GoogleMapsCompatible 矩阵集与底图对齐';
});
btn('切换透明度', () => { const r = map.getLayer('mock-wmts');
  if (r) map.setLayerOpacity('mock-wmts', r.opacity > 0.5 ? 0.35 : 1);
  info.textContent = 'WMTS 透明度：' + map.getLayer('mock-wmts')?.opacity; });`,
    'Capabilities 解析与 URL 升级逻辑在共享 OGC 工具层完成；EOX 公开服务限流时可用 3857 影像对齐校验按钮验证矩阵集对齐。'),

  C('maplibre-service-wfs', 'maplibre-services', 'WFS 与 OGC API Features',
    'fetchWfsGeoJson 自动处理 WFS 1.1.0 EPSG:4326 bbox 轴序并注册为 GPU 矢量图层。',
    ['addWfs', 'addOgcApiFeatures', 'fetchWfsGeoJson'],
`${BLANK_PAGE}
btn('本地 WFS 点', async () => { try {
  await map.addWfs('/mock-ogc/wfs', 'demo:cities', { id: 'local-wfs', name: '本地 WFS 点', version: '1.1.0' });
  const rec = map.getLayer('local-wfs'); info.textContent = '本地 WFS 已加载 ' + (rec?.features?.features.length ?? 0) + ' 个要素';
  map.fitToLayer('local-wfs');
} catch (e) { info.textContent = 'WFS 失败：' + String(e); } });
btn('OGC API Features', async () => { try {
  await map.addOgcApiFeatures('/mock-ogc/ogc', 'places', { id: 'ogc-feat', name: 'OGC API 要素' });
  info.textContent = 'OGC API Features 已加载';
} catch (e) { info.textContent = 'OGC API 失败：' + String(e); } });
info.textContent = '点击按钮加载 WFS / OGC API Features';`,
    'mock OGC 服务无需外网即可验证 WFS 1.1.0 / 2.0.0 与轴序处理。'),

  C('maplibre-service-public-wfs', 'maplibre-services', '天地图公开 WFS（无需 key）',
    'WFS 2.0 GeoJSON 直接加载国家基础地理信息中心公开公路与行政区划要素，bbox 过滤后由 GPU 矢量图层渲染。',
    ['天地图 WFS', '公开服务', 'bbox'],
`${BLANK_PAGE}
const WFS = 'https://gisserver.tianditu.gov.cn/TDTService/wfs';
btn('公路 LRDL', async () => { try {
  await map.addWfs(WFS, 'TDTService:LRDL', { id: 'tdt-lrdl', name: '天地图 · 公路 LRDL',
    version: '2.0.0', count: 60, params: { bbox: '116.2,39.7,116.6,40.0,EPSG:4326' },
    style: { lineColor: '#dc2626', lineWidth: 2.2 } });
  const rec = map.getLayer('tdt-lrdl');
  info.textContent = 'LRDL 已加载 ' + (rec?.features?.features.length ?? 0) + ' 个要素';
  map.fitToLayer('tdt-lrdl');
} catch (e) { info.textContent = 'WFS 失败：' + String(e); } });
btn('行政区划 BOUA', async () => { try {
  await map.addWfs(WFS, 'TDTService:BOUA', { id: 'tdt-boua', name: '天地图 · 行政区划 BOUA',
    version: '2.0.0', count: 30, params: { bbox: '116.0,39.5,117.0,40.3,EPSG:4326' },
    style: { fillColor: 'rgba(20, 184, 166, 0.25)', lineColor: '#0d9488', lineWidth: 1.5 } });
  const rec = map.getLayer('tdt-boua');
  info.textContent = 'BOUA 已加载 ' + (rec?.features?.features.length ?? 0) + ' 个要素';
  map.fitToLayer('tdt-boua');
} catch (e) { info.textContent = 'WFS 失败：' + String(e); } });
info.textContent = '天地图公开 WFS 2.0（无需 key），点击按钮加载北京范围内真实要素';`,
    'bbox 作为 WFS GetFeature 参数透传，返回 GeoJSON 后直接注册为 MapLibre 原生矢量图层。'),

  C('maplibre-service-tilejson-arcgis', 'maplibre-services', 'TileJSON · ArcGIS REST · OGC API Tiles',
    '从 TileJSON 元数据解析 tiles[0]，ArcGIS 瓦片模板自动补全。',
    ['addTileJson', 'addArcgisRest', 'addOgcApiTiles'],
`${BLANK_PAGE}
btn('ArcGIS REST', () => { map.addArcgisRest('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer', { id: 'arc-demo', name: 'ArcGIS 影像' });
  info.textContent = 'ArcGIS REST 影像瓦片已加载'; });
btn('本地 TileJSON', async () => { try {
  await map.addTileJson('/mock-ogc/tilejson.json', { id: 'tj-demo', name: 'TileJSON 底图' });
  info.textContent = 'TileJSON 元数据已解析并加载';
} catch (e) { info.textContent = 'TileJSON 失败：' + String(e); } });
btn('OGC API Tiles', async () => { try {
  await map.addOgcApiTiles('/mock-ogc/ogc', { id: 'ogc-tiles', name: 'OGC API Tiles' });
  info.textContent = 'OGC API Tiles 已加载';
} catch (e) { info.textContent = 'OGC API Tiles 失败：' + String(e); } });
info.textContent = '点击按钮切换瓦片服务';`,
    'TileJSON 会从元数据 tiles 数组自动选取可用模板。'),

  C('maplibre-service-mvt-pmtiles', 'maplibre-services', 'MVT / PMTiles GPU 矢量瓦片与要素拾取',
    'MapLibre 原生 vector source + addProtocol("pmtiles")，GPU 渲染并支持 queryRenderedFeatures 拾取。',
    ['addMvt', 'addPmtiles', 'queryVectorFeatures', 'highlightVectorFeature'],
`${BLANK_PAGE}
map.map.jumpTo({ center: [116.397, 39.908], zoom: 4 });
await map.addPmtiles('/mock-ogc/tiles.pmtiles', { id: 'pm-demo', name: 'PMTiles 矢量' });
btn('矢量要素查询', () => { const hits = map.queryVectorFeatures(['pm-demo', 'mvt-demo']);
  info.textContent = 'queryRenderedFeatures 命中 ' + hits.length + ' 个要素' + (hits[0] ? ' · 首要素属性 ' + JSON.stringify(hits[0].properties) : ''); });
btn('表达式高亮', () => { const h = map.highlightVectorFeature('pm-demo', 'name', 'PMTiles 示例');
  info.textContent = h ? '已按 name = "PMTiles 示例" 表达式高亮' : '暂无可高亮要素'; });
btn('加载 MVT 瓦片', async () => { try {
  await map.addMvt('/mock-ogc/mvt/{z}/{x}/{y}.pbf', {
    sources: { mvt: { type: 'vector', tiles: ['/mock-ogc/mvt/{z}/{x}/{y}.pbf'], maxzoom: 2 } },
    layers: [
      { id: 'mvt-fill', type: 'fill', 'source-layer': 'demo', paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.22 } },
      { id: 'mvt-line', type: 'line', 'source-layer': 'demo', paint: { 'line-color': '#d97706', 'line-width': 2 } },
      { id: 'mvt-circle', type: 'circle', 'source-layer': 'demo', paint: { 'circle-radius': 5, 'circle-color': '#d97706' } },
    ],
  }, { id: 'mvt-demo', name: 'MVT 矢量', sourceLayer: 'demo' });
  info.textContent = 'MVT vector source + source-layer=demo 已上图（相对瓦片 URL 已自动绝对化）';
} catch (e) { info.textContent = 'MVT 失败：' + String(e); } });
info.textContent = 'PMTiles 原生协议已加载（demo 源层）· 矢量要素可拾取与表达式高亮';`,
    'PMTiles 归档通过 getMetadata() 自动发现 vector_layers 并建立 fill / line / circle 三层。'),

  C('maplibre-terrain', 'maplibre-services', '原生 3D 地形 · hillshade · 天空大气',
    'raster-dem + setTerrain + hillshade + setSky + setLight，原生三维地形视角。',
    ['addTerrain', 'setTerrainExtras', 'setSky', 'hillshade'],
`${BLANK_PAGE}
btn('加载 DEM 地形', () => { try {
  map.addTerrain('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
    { id: 'dem', name: '地形 DEM', encoding: 'terrarium', exaggeration: 2.2 });
  map.map.setPaintProperty('wgs-l-dem-hillshade', 'hillshade-exaggeration', 0.9);
  map.setSky({ skyColor: '#38bdf8', horizonColor: '#e0f2fe', blend: 0.25, fogColor: '#bae6fd', fogGroundBlend: 0.15 });
  map.setCamera({ center: [-119.6, 37.75], zoom: 10, bearing: -25, pitch: 65, duration: 1200 });
  info.textContent = 'raster-dem(Terrarium) + hillshade + sky 已启用';
} catch (e) { info.textContent = '地形加载失败：' + String(e); } });
btn('地形夸张 2.5x', () => { map.setTerrainExtras({ exaggeration: 2.5 }); info.textContent = '地形夸张系数 2.5'; });
btn('天空大气', () => { map.setSky({ 'sky-color': '#1d4ed8', 'horizon-color': '#93c5fd' }); info.textContent = '天空颜色已更新'; });
btn('光照角度', () => { map.setLight({ anchor: 'viewport', color: '#fff7ed', intensity: 0.6, position: [1.5, 210, 40] });
  info.textContent = '光照角度已更新'; });
info.textContent = '点击「加载 DEM 地形」体验 MapLibre 原生三维地形';`,
    'raster-dem 地形与 hillshade 均为 MapLibre 原生图层，无需外部 3D 引擎。'),

  C('maplibre-terrain-advanced', 'maplibre-services', '高级地形 · 等高线 / 多向阴影 / 色彩浮雕 / 悬浮标注',
    'maplibre-contour 从 DEM 动态生成等高线瓦片，叠加多向山体阴影、高程色带与 symbol-height-offset 悬浮标注。',
    ['addContourLines', 'addMultidirectionalHillshade', 'addColorRelief', 'addElevatedSymbols'],
`${BLANK_PAGE}
map.map.jumpTo({ center: [11.39831, 47.26244], zoom: 9.2, pitch: 55, bearing: -20 });
map.addTerrain('https://demotiles.maplibre.org/terrain-tiles/{z}/{x}/{y}.png',
  { id: 'adv-dem', name: 'DEM 地形', encoding: 'mapbox', exaggeration: 1.8, hillshade: false });
map.addContourLines({ id: 'adv-contour', name: '等高线（DEM 动态切片）' });
map.addMultidirectionalHillshade({ id: 'adv-hill', name: '多向山体阴影', exaggeration: 0.6 });
const peaks = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { label: 'Zugspitze 2962m', height: 2962 }, geometry: { type: 'Point', coordinates: [10.9848, 47.4211] } },
  { type: 'Feature', properties: { label: 'Watzmann 2713m', height: 2713 }, geometry: { type: 'Point', coordinates: [12.9210, 47.5500] } },
  { type: 'Feature', properties: { label: 'Grossglockner 3798m', height: 3798 }, geometry: { type: 'Point', coordinates: [12.6880, 47.0740] } },
] };
map.addElevatedSymbols(peaks, { id: 'adv-peaks', name: '地形悬浮标注', heightField: 'height', textField: 'label' });
const hasRelief = () => Boolean(map.getLayer('adv-relief'));
btn('高程色彩浮雕', () => { if (hasRelief()) { map.removeLayer('adv-relief'); info.textContent = '色彩浮雕已移除'; }
  else { map.addColorRelief({ id: 'adv-relief', name: '高程色彩浮雕', ramp: 'hypsometric', opacity: 0.72 });
    info.textContent = 'color-relief 图层已叠加（hypsometric 高程色带）'; } });
btn('切换色带', () => { map.removeLayer('adv-relief');
  map.addColorRelief({ id: 'adv-relief', name: '高程色彩浮雕', ramp: 'thermal', opacity: 0.72 });
  info.textContent = '色彩浮雕已切换为 thermal 色带'; });
btn('等高线开关', () => { const r = map.getLayer('adv-contour');
  map.setLayerVisible('adv-contour', !r.visible);
  info.textContent = '等高线：' + (!r.visible ? '显示' : '隐藏'); });
btn('多向阴影开关', () => { const r = map.getLayer('adv-hill');
  map.setLayerVisible('adv-hill', !r.visible);
  info.textContent = '多向山体阴影：' + (!r.visible ? '显示' : '隐藏'); });
info.textContent = '等高线 + 多向山体阴影 + 地形悬浮标注已生效 · 点击叠加色彩浮雕';
`,
    '等高线由 DemSource 按视口实时计算；symbol-height-offset 读取要素 height 字段让标注悬浮于地表之上。'),

  C('maplibre-mlt-protocol', 'maplibre-services', 'MLT 矢量瓦片与 addProtocol 属性变换',
    '加载 MLT 编码世界矢量瓦片；通过 pbf / @mapbox/vector-tile / vt-pbf 在瓦片解码阶段改写要素属性。',
    ['addMltStyle', 'registerAttributeTransformProtocol', 'addProtocol'],
`${BLANK_PAGE}
map.map.jumpTo({ center: [17.6, 32.9], zoom: 2 });
btn('加载 MLT 世界矢量', async () => { try {
  const rec = await map.addMltStyle({ id: 'mlt-world', name: 'MLT 世界矢量' });
  info.textContent = 'MLT 样式已叠加：' + rec.layerIds.length + ' 个原生图层（encoding=mlt）';
} catch (e) { info.textContent = 'MLT 加载失败：' + String(e).slice(0, 120); } });
btn('启用属性变换', () => { try {
  map.removeLayer('mvt-transform');
  map.registerAttributeTransformProtocol({ protocol: 'wgs-transform', fields: ['name'] });
  const prefix = new URL('/mock-ogc/mvt/', location.href).toString();
  map.enableAttributeTransformForPrefix('wgs-transform', prefix);
  map.map.jumpTo({ center: [116.397, 39.908], zoom: 4 });
  map.addMvt('/mock-ogc/mvt/{z}/{x}/{y}.pbf', {
    sources: { mvt: { type: 'vector', tiles: ['/mock-ogc/mvt/{z}/{x}/{y}.pbf'], maxzoom: 2 } },
    layers: [
      { id: 'mvt-fill', type: 'fill', 'source-layer': 'demo', paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.25 } },
      { id: 'mvt-line', type: 'line', 'source-layer': 'demo', paint: { 'line-color': '#d97706', 'line-width': 2 } },
      { id: 'mvt-circle', type: 'circle', 'source-layer': 'demo', paint: { 'circle-radius': 6, 'circle-color': '#d97706' } },
    ],
  }, { id: 'mvt-transform', name: 'addProtocol 属性变换 MVT', sourceLayer: 'demo' });
  info.textContent = 'wgs-transform 协议已接管 /mock-ogc/mvt/ 瓦片（name 属性将由协议反转）';
} catch (e) { info.textContent = '属性变换失败：' + String(e).slice(0, 120); } });
btn('查询变换后属性', () => { const hits = map.queryVectorFeatures(['mvt-transform']);
  info.textContent = '变换后首个要素属性：' + JSON.stringify(hits[0]?.properties ?? {}) + '（命中 ' + hits.length + ' 个）'; });
map.addMltStyle({ id: 'mlt-world', name: 'MLT 世界矢量' });
info.textContent = 'MLT 世界矢量瓦片加载中 · 可点击「启用属性变换」体验 addProtocol 管线';
`,
    'MLT 使用 MapLibre 6 原生矢量解析；属性变换协议在 Worker 请求阶段解码 MVT、改写 properties 后重编码为 PBF。'),

  C('maplibre-non-mercator', 'maplibre-services', '非墨卡托投影 · 极方位 / UTM / Identity',
    'proj4 + addProjection 注册 EPSG:3413 与 EPSG:25832 平面 CRS，使用 {bbox} WMS 与原生 WMTS 瓦片矩阵。',
    ['addPolarStereographic', 'addUtmZone32N', 'addIdentityImage', 'addProjection'],
`${BLANK_PAGE}
const clearProj = () => { ['polar-3413', 'utm-25832', 'identity-img'].forEach((id) => map.removeLayer(id)); };
btn('北极极方位 EPSG:3413', () => { clearProj();
  map.addPolarStereographic({ id: 'polar-3413', name: '北极极方位 · EPSG:3413' });
  info.textContent = 'EPSG:3413 · NASA GIBS {bbox} WMS（投影中心北极）';
});
btn('UTM 32N EPSG:25832', () => { clearProj();
  map.addUtmZone32N({ id: 'utm-25832', name: 'UTM 32N · EPSG:25832' });
  info.textContent = 'EPSG:25832 · Kartverket utm32n WMTS 原生瓦片矩阵';
});
btn('Identity 平面图片', () => { clearProj();
  map.addIdentityImage({ id: 'identity-img', name: 'Identity 平面投影' });
  info.textContent = '内置 identity 投影 · 图片按四角坐标 [-60,30]…[60,-30] 无拉伸放置';
});
btn('回到墨卡托', () => { clearProj(); map.setMapProjection('mercator');
  map.map.jumpTo({ center: [116.397, 39.908], zoom: 10 });
  info.textContent = '已切回 mercator 并恢复内置离线经纬网';
});
map.addPolarStereographic({ id: 'polar-3413', name: '北极极方位 · EPSG:3413' });
info.textContent = 'EPSG:3413 · NASA GIBS {bbox} WMS 已加载 · 可切换 UTM / Identity';
`,
    '自定义 CRS 名称须含冒号；proj4 提供 forward/inverse，tileMatrixSet 定义 0 级瓦片原点与宽度，切回墨卡托自动恢复离线经纬网。'),

  C('maplibre-service-csw-wps', 'maplibre-services', 'WCS · WFS-T · CSW · WPS · 服务批处理',
    '覆盖图、事务、目录检索、地理处理与 addServiceBatch 批量装配。',
    ['addWcs', 'wfsTransaction', 'addCsw', 'addServiceBatch'],
`${BLANK_PAGE}
btn('WCS GetCoverage', () => { try {
  map.addWcs('/mock-ogc/wcs', 'mock:coverage', { id: 'wcs-demo', name: 'WCS 覆盖图' });
  info.textContent = 'WCS 覆盖图已加载';
} catch (e) { info.textContent = 'WCS：' + String(e); } });
btn('WFS-T 事务', async () => { try {
  const r = await map.wfsTransaction('/mock-ogc/wfs', { insert: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [116.397, 39.908] } }] });
  info.textContent = '事务成功插入 ' + r.totalInserted + ' 个要素';
} catch (e) { info.textContent = 'WFS-T：' + String(e); } });
btn('CSW 检索', async () => { try {
  const r = await map.addCsw('/mock-ogc/csw', { q: 'demo' });
  info.textContent = 'CSW 命中 ' + r.returned + ' / ' + r.total + ' 条记录';
} catch (e) { info.textContent = 'CSW：' + String(e); } });
btn('服务批处理', async () => { const r = await map.addServiceBatch([
  { method: 'addXyz', args: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'], opts: { id: 'batch-1' } },
]);
  info.textContent = '批处理成功 ' + r.succeeded.length + ' / ' + r.total; });
info.textContent = '点击按钮逐项验证 OGC 扩展服务';`,
    'mock OGC 服务在 demo/vite-mock-ogc.ts 中实现，无需外网。'),

  C('maplibre-cog-raster', 'maplibre-services', 'COG 云优化 GeoTIFF 栅格源',
    'cog:// 协议 + HTTP Range 按需读取远端 GeoTIFF，支持 RGB、单波段色带与 DEM 高程。',
    ['addCog', 'cogProtocol', 'HTTP Range'],
`${BLANK_PAGE}
const RGB_COG = 'https://maplibre.org/maplibre-gl-js/docs/assets/cog.tif';
const RAMP_COG = 'https://labs.geomatico.es/maplibre-cog-protocol/data/kriging.tif';
const DEM_COG = 'https://cdn.geomatico.es/pirineo_dem_cog_256.tif';
const loadRgb = () => { try {
  map.addCog(RGB_COG, { id: 'cog-rgb', name: 'RGB COG' });
  map.setLayerVisible('cog-rgb', true);
  map.map.jumpTo({ center: [11.39831, 47.26244], zoom: 14 });
  info.textContent = 'cog:// RGB GeoTIFF 已叠加（HTTP Range 按需读取）';
} catch (e) { info.textContent = 'RGB COG 失败：' + String(e); } };
btn('RGB COG', loadRgb);
btn('色带 COG', () => { try {
  map.setLayerVisible('cog-rgb', false);
  map.addCog(RAMP_COG, { id: 'cog-ramp', name: '插值色带 COG', colorScheme: 'BrewerSpectral9', colorMin: 1.7, colorMax: 1.8, colorContinuous: true });
  // kriging.tif 是约 0.6km × 1.2km 的单波段小图，中心 0.5026°E / 41.6565°N（巴塞罗那近郊）
  map.map.jumpTo({ center: [0.5026, 41.6565], zoom: 15.5 });
  info.textContent = '单波段 COG 已应用 BrewerSpectral9 连续色带（0.50°E, 41.66°N）';
} catch (e) { info.textContent = '色带 COG 失败：' + String(e); } });
btn('DEM COG', () => { try {
  map.addCog(DEM_COG, { id: 'cog-dem', name: 'DEM COG', dem: true, exaggeration: 1.5 });
  map.map.jumpTo({ center: [0.5, 42.6], zoom: 9, pitch: 60 });
  info.textContent = 'cog://...#dem 已作为 raster-dem 地形 + hillshade';
} catch (e) { info.textContent = 'DEM COG 失败：' + String(e); } });
loadRgb();
`,
    'COG 文件自带 overview 与瓦片索引，浏览器按视口 Range 请求，无需瓦片服务器。'),

  // ---------- 纹理与动效 ----------
  C('maplibre-effects-suite', 'maplibre-effects', '流动线 · 脉冲点 · 飞线 · 雷达 · 水波',
    'Canvas 投影动效跟随 MapLibre 相机 render / move / rotate / pitch 实时重绘。',
    ['addFlowLine', 'addPulsePoint', 'addFlyLine', 'addRadarScan', 'addWaterWave'],
`${BLANK_PAGE}
${ICON}
let fx = [];
const startAll = () => {
  if (fx.length) fx.forEach((h) => h.stop());
  fx = [
    map.addFlowLine('LINESTRING(116.36 39.89, 116.40 39.91, 116.44 39.90)', { color: '#38bdf8' }),
    map.addPulsePoint(116.397, 39.908, { color: '#f97316' }),
    map.addFlyLine([116.36, 39.89], [116.44, 39.94], { color: '#22c55e' }),
    map.addRadarScan(116.42, 39.92, { color: '#a855f7' }),
    map.addWaterWave('POLYGON((116.38 39.90, 116.41 39.90, 116.41 39.92, 116.38 39.92, 116.38 39.90))'),
  ];
};
startAll();
info.textContent = '5 类动效已启动，句柄统一支持 pause / resume / stop';
btn('暂停 / 恢复', () => {
  if (!fx.length || fx[0].destroyed) { startAll(); info.textContent = '动效已重新创建并恢复运行'; return; }
  const paused = !fx[0].paused;
  fx.forEach((h) => paused ? h.pause() : h.resume());
  info.textContent = paused ? '全部动效已暂停' : '全部动效已恢复'; });
btn('停止全部', () => { fx.forEach((h) => h.stop()); fx = []; info.textContent = '动效已停止，点击「暂停 / 恢复」可重新加载'; });
btn('重新加载动效', () => { startAll(); info.textContent = '5 类动效已重新加载'; });`,
    '动效叠加层随 map.project 投影，旋转与俯仰时同步跟随。'),

  C('maplibre-effects-texture', 'maplibre-effects', '图案填充 · 精灵动画 · 影像覆盖',
    'image source 覆盖图与 Canvas 纹理贴图组合使用。',
    ['addPatternFill', 'addSpriteAnimation', 'addImageOverlay'],
`${BLANK_PAGE}
${ICON}
const pattern = map.addPatternFill('POLYGON((116.37 39.89, 116.41 39.89, 116.41 39.92, 116.37 39.92, 116.37 39.89))', img('#0ea5e9', '纹'), { tileSize: 64 });
const track = map.addWktImageTrack('LINESTRING(116.36 39.895, 116.40 39.905, 116.44 39.90)', img('#f59e0b', '沿'), { spacing: 60 });
const sprite = map.addSpriteAnimation(116.42, 39.92, [img('#22c55e', '1'), img('#ef4444', '2')], { fps: 2, frameSize: [36, 36] });
const overlay = map.addImageOverlay([116.40, 39.90, 116.45, 39.94], img('#a855f7', '图'), { opacity: 0.6 });
info.textContent = '图案填充 / 沿线图片 / 精灵动画 / 影像覆盖已加载';
btn('暂停精灵', () => { sprite.pause(); info.textContent = '精灵已暂停'; });
btn('恢复精灵', () => { sprite.resume(); info.textContent = '精灵已恢复'; });
btn('停止全部', () => { [pattern, track, sprite, overlay].forEach((fx) => fx.stop()); info.textContent = '纹理效果已清理'; });`,
    'image source 与 Canvas 纹理均跟随地图投影变换。'),

  // ---------- 交互与扩展 ----------
  C('maplibre-interaction', 'maplibre-extensions', '悬停提示 · 右键菜单 · 选择模式',
    'hoverTooltip / addContextMenu / selectMode 基于原生 queryRenderedFeatures。',
    ['hoverTooltip', 'addContextMenu', 'selectMode'],
`${BLANK_PAGE}
${POINTS}
map.addGeoJSON({ type: 'FeatureCollection', features: points.map((p, i) => ({
  type: 'Feature', id: 'i-' + i, properties: { name: p.name, pop: p.pop },
  geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
})) }, { id: 'inter-cities', name: '交互城市' });
const tip = map.hoverTooltip({ title: '{name} · 人口 {pop}', hitTolerance: 12 });
const menu = map.addContextMenu([
  { label: '定位北京', onClick: () => { map.flyTo([116.397, 39.908], { zoom: 14 }); info.textContent = '已定位北京'; } },
  { divider: true },
  { label: '清空提示', onClick: () => { tip.hide(); info.textContent = '悬停提示已隐藏'; } },
]);
const sel = map.selectMode('single', { onChange: (items) => { info.textContent = '选中 ' + items.length + ' 个要素'; } });
btn('选择模式', () => { sel.setMode(sel.mode === 'single' ? 'none' : 'single');
  info.textContent = '选择模式：' + sel.mode; });
btn('菜单示例', () => { menu.show(80, 80); info.textContent = '右键菜单已显示在 (80, 80)'; });
btn('弹窗', () => { map.addPopup([116.397, 39.908], '<b>北京</b><br/>原生 MapLibre Popup'); info.textContent = '弹窗已打开'; });
info.textContent = '悬停城市点显示提示，右键打开菜单';`,
    '悬停提示通过 featurehover 拾取，弹窗使用 maplibregl.Popup。'),

  C('maplibre-draw-edit', 'maplibre-extensions', '绘制标绘',
    'draw 支持点/线/面/圆/矩形并保存为真实图层，支持撤销与清空。',
    ['draw', '绘制标绘'],
`${BLANK_PAGE}
let drawer = null;
const types = ['point', 'line', 'polygon', 'circle', 'rectangle'];
let ti = 2;
btn('切换绘制类型', () => { ti = (ti + 1) % types.length;
  drawer?.setType(types[ti]);
  info.textContent = '当前绘制：' + types[ti] + '（点击地图开始绘制）'; });
btn('撤销', () => { drawer?.undo(); info.textContent = '已撤销最后一笔'; });
btn('清空绘制', () => { drawer?.clear(); info.textContent = '已清空绘制图层'; });
drawer = map.draw({ type: 'polygon', layerId: 'draw-layer', name: '绘制标绘',
  onDraw: (f, wkt) => { info.textContent = '已绘制 ' + f.geometry.type + '：' + wkt.slice(0, 42) + '…'; } });
info.textContent = '当前绘制：polygon（点击地图连续落点，双击完成）';`,
    '绘制结果写入真实图层并显示在右侧图层树，支持撤销与清空。'),

  C('maplibre-vertex-edit-snap', 'maplibre-extensions', '顶点编辑与吸附',
    'editFeature + snapToFeature：编辑多边形与参考点/线/面，拖拽顶点、吸附、双击删点、整体平移与提交写回。',
    ['editFeature', 'snapToFeature', 'commit'],
`${BLANK_PAGE}
let editor = null, snap = null, snapped = true, targetIdx = 0;
const INIT = [[[116.384, 39.898], [116.404, 39.898], [116.404, 39.914], [116.384, 39.914], [116.384, 39.898]]];
const targets = [
  { id: 'edit-poly', layerId: 'edit-poly', name: '可编辑多边形' },
  { id: 'snap-point', layerId: 'snap-refs', name: '吸附参考点' },
  { id: 'snap-line', layerId: 'snap-refs', name: '吸附参考线' },
  { id: 'snap-poly', layerId: 'snap-refs', name: '吸附参考面' },
];
const initialPolygon = () => ({ type: 'Feature', id: 'edit-poly', properties: { name: '可编辑多边形' },
  geometry: { type: 'Polygon', coordinates: INIT.map((r) => r.map((p) => [...p])) } });
const refFeatures = () => ([
  { type: 'Feature', id: 'snap-point', properties: { name: '吸附点 A' },
    geometry: { type: 'Point', coordinates: [116.376, 39.900] } },
  { type: 'Feature', id: 'snap-line', properties: { name: '吸附线 B' },
    geometry: { type: 'LineString', coordinates: [[116.372, 39.912], [116.390, 39.922]] } },
  { type: 'Feature', id: 'snap-poly', properties: { name: '吸附面 C' },
    geometry: { type: 'Polygon', coordinates: [[[116.412, 39.902], [116.422, 39.902], [116.422, 39.910], [116.412, 39.910], [116.412, 39.902]]] } },
]);
const resetData = () => {
  map.setVectorLayer('snap-refs', refFeatures(), { id: 'snap-refs', name: '吸附参考要素',
    style: { fillColor: '#a855f7', fillOpacity: 0.16, lineColor: '#9333ea', lineWidth: 2.5,
      circleRadius: 7, circleColor: '#a855f7', circleStrokeColor: '#ffffff', circleStrokeWidth: 2 } });
  map.setVectorLayer('edit-poly', [initialPolygon()], { id: 'edit-poly', name: '可编辑多边形',
    style: { fillColor: '#3b82f6', fillOpacity: 0.18, lineColor: '#2563eb', lineWidth: 2 } });
};
const startEdit = (reset = false) => {
  editor?.cancel(); snap?.destroy();
  if (reset) resetData();
  const target = targets[targetIdx];
  snap = map.snapToFeature({ pixelTolerance: 14, layerIds: ['snap-refs', 'edit-poly'] });
  if (!snapped) snap.disable();
  editor = map.editFeature(target.id, { layerId: target.layerId, onGeometryChange: (g) => {
    info.textContent = '正在编辑 ' + target.name + '（' + g.type + '）· 几何已变更';
  } });
  info.textContent = '当前编辑：' + target.name + ' · 橙色虚线为预览，拖拽白色顶点可吸附其他要素；双击顶点删点，拖动内部整体平移';
};
btn('切换编辑目标', () => { targetIdx = (targetIdx + 1) % targets.length; startEdit(false); });
btn('重置并编辑', () => { snapped = true; startEdit(true); });
btn('吸附：开 / 关', () => { snapped = !snapped; snapped ? snap?.enable() : snap?.disable();
  info.textContent = '吸附已' + (snapped ? '开启（14px 顶点与边）' : '关闭'); });
btn('提交编辑', () => { const f = editor?.commit();
  info.textContent = f ? '「' + targets[targetIdx].name + '」编辑已写回数据源' : '当前无编辑会话'; });
btn('取消编辑', () => { editor?.cancel(); info.textContent = '已取消编辑，源数据未改动'; });
startEdit(true);`,
    '可切换编辑多边形或参考点/线/面；顶点悬停时自动禁用底图拖拽，优先吸附参考顶点、其次吸附参考边，橙色圆环标示吸附命中位置。'),

  C('maplibre-expressions-webgl', 'maplibre-extensions', 'Style Spec 表达式 · 自定义 WebGL 图层',
    'makeZoomInterpolate / makeDataStep 与 CustomLayerInterface 共享 MapLibre GL 上下文。',
    ['addCustomWebGlLayer', 'makeZoomInterpolate', 'CustomLayerInterface'],
`${BLANK_PAGE}
${POINTS}
map.addGeoJSON({ type: 'FeatureCollection', features: points.map((p) => ({
  type: 'Feature', properties: { name: p.name, pop: p.pop },
  geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
})) }, { id: 'expr-cities', name: '表达式城市',
  style: { type: 'circle', circleRadius: map.makeZoomInterpolate([[8, 5], [12, 10], [16, 18]]),
    circleColor: map.makeDataStep('pop', [[50, '#93c5fd'], [70, '#3b82f6'], [90, '#dc2626']]) } });
map.addCustomWebGlLayer({
  id: 'wgs-custom-grid',
  type: 'custom',
  renderingMode: '2d',
  onAdd: () => {},
  render: (gl) => { gl.disable(gl.DEPTH_TEST); },
});
info.textContent = '缩放插值表达式 + 自定义 WebGL 图层已挂载（共享 GL 上下文）';
btn('更新表达式', () => { map.setPaintProperty('expr-cities', 'circle-color', map.makeDataStep('pop', [[60, '#fde68a'], [85, '#f59e0b']]));
  info.textContent = '已更新数据驱动 step 表达式'; });
btn('查看自定义层', () => { const l = map.map.getLayer('wgs-custom-grid');
  info.textContent = '自定义层类型：' + (l?.type ?? '未找到'); });`,
    'CustomLayerInterface 与 MapLibre 共享同一 WebGL 上下文，可直接编写着色器。'),

  C('maplibre-custom-webgl', 'maplibre-extensions', '原生 Custom Style Layer · 贴地自定义层',
    'WebGL2 着色器直挂 MapLibre 渲染管线，支持贴地网格与地形高程立点。',
    ['createGlPolygonCustomLayer', 'createTerrainDrapeCustomLayer', 'createTerrainPointsCustomLayer'],
`const { createMapLibreMapPage, createGlPolygonCustomLayer, createTerrainDrapeCustomLayer, createTerrainPointsCustomLayer } = await loadMapLibre();
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 11, pitch: 25 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
${BAR}
map.addCustomWebGlLayer(createGlPolygonCustomLayer({ id: 'wgs-gl-triangle', color: [0.95, 0.25, 0.15, 0.45] }));
const bounds = [116.2, 39.6, 116.6, 40.0];
btn('贴地网格 + 高程立点', () => {
  try {
    map.addTerrain('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
      { id: 'custom-dem', name: '地形 DEM', encoding: 'terrarium', exaggeration: 2 });
    map.addCustomWebGlLayer(createTerrainDrapeCustomLayer({ id: 'wgs-terrain-grid', bounds, spacingDeg: 0.01 }));
    map.addCustomWebGlLayer(createTerrainPointsCustomLayer({ id: 'wgs-terrain-points', bounds }));
    map.map.setPitch(60);
    info.textContent = '贴地网格 + 地形高程立点已挂载（MapLibre 6 走 renderToTerrainTile，5 自动降级高程采样）';
  } catch (e) { info.textContent = '贴地自定义层失败：' + String(e); }
});
btn('移除自定义层', () => {
  ['wgs-gl-triangle', 'wgs-terrain-grid', 'wgs-terrain-points'].forEach((id) => {
    if (map.map.getLayer(id)) map.map.removeLayer(id);
  });
  info.textContent = '自定义 WebGL 图层已移除，onRemove 释放 GL 资源';
});
info.textContent = '原生 WebGL2 三角形已挂入 MapLibre 渲染管线（共享 GL 上下文与相机矩阵）';
`,
    'onAdd / render / prerender / renderToTerrainTile / onRemove 生命周期齐备，离页自动清理 GL 资源。'),

  C('maplibre-3d-tiles-raycast', 'maplibre-extensions', '3D Tiles + Three.js 与射线拾取',
    'maplibre-gl-three + 3d-tiles-renderer 挂载 3D Tiles，THREE.Raycaster 在 LocalSpace / ECEF 间做真实射线相交。',
    ['add3dTilesWithThree', 'raycast', 'showRayArrow', 'ECEF'],
`${BLANK_PAGE}
map.setMapProjection('globe');
map.addTerrain('https://tiles.mapterhorn.com/tilejson.json',
  { id: 'tiles-dem', name: '全球 DEM', encoding: 'terrarium', exaggeration: 1, hillshade: false });
map.map.jumpTo({ center: [-75.596, 40.038], zoom: 16, pitch: 55, bearing: -20 });
let handle = null;
const TILESET = 'https://pelican-public.s3.amazonaws.com/3dtiles/agi-hq/tileset.json';
btn('加载 AGI HQ 3D Tiles', async () => { try {
  handle?.destroy();
  handle = await map.add3dTilesWithThree({
    id: 'wgs-3d-tiles',
    tilesetUrl: TILESET,
    offset: { east: 0, up: -234, south: 0 },
    markers: [{ lngLat: [-75.598, 40.040], height: 130, color: 0xff00ff, radius: 10 }],
  });
  info.textContent = '3D Tiles 已挂载 · ' + (handle.tilesAsset ? 'tileset 资源就绪' : '仅图层就绪');
} catch (e) { info.textContent = '3D Tiles 加载失败：' + String(e).slice(0, 120); } });
btn('中心射线拾取', () => { if (!handle) { info.textContent = '请先加载 3D Tiles'; return; }
  const canvas = map.map.getCanvas(); const rect = canvas.getBoundingClientRect();
  const hit = handle.raycast({ clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 });
  if (!hit) { info.textContent = '中心射线未命中 3D Tiles，可平移或调整 pitch 后重试'; return; }
  handle.showRayArrow(hit);
  info.textContent = '命中 WGS84 ' + hit.lngLatAlt.point.map((n) => n.toFixed(5)).join(', ')
    + ' · 正高 ' + hit.lngLatAlt.height.toFixed(1) + 'm · 射线 ' + hit.rayLength.toFixed(1) + 'm';
});
btn('销毁 3D Tiles', () => { handle?.destroy(); handle = null; info.textContent = '3D Tiles 与 Three.js 图层已销毁'; });
map.add3dTilesWithThree({ id: 'wgs-3d-tiles',
  tilesetUrl: TILESET,
  offset: { east: 0, up: -234, south: 0 },
  markers: [{ lngLat: [-75.598, 40.040], height: 130, color: 0xff00ff, radius: 10 }] })
  .then((h) => { handle = h; info.textContent = '3D Tiles 已加载 · 点击「中心射线拾取」测试 Raycaster'; })
  .catch((e) => { info.textContent = '3D Tiles 加载失败：' + String(e).slice(0, 120); });
`,
    '射线先转 ECEF 再转回 LocalSpace 与 tileset 场景求交，命中点经 ecefToLngLatAlt 还原为经纬度与正高。'),

  C('maplibre-overlay-three-deck', 'maplibre-extensions', 'Three.js / deck.gl 透明叠加与相机同步',
    'deck.gl MapView 与 MapLibre zoom / pitch / bearing 同尺度直接对齐，Three.js 同步矩阵。',
    ['createThreeOverlay', 'createDeckOverlay', '相机同步'],
`${BLANK_PAGE}
await loadThree();
await map.initThreeScene({ id: 'ml-three', transparent: true, autoSync: true });
await map.addThreePrimitive([116.397, 39.908, 0], { id: 'ml-three-box', shape: 'box', size: [420, 1800, 420], color: '#38bdf8', opacity: 0.85 });
await map.initDeckLayer({ id: 'ml-deck', pointerEvents: 'none' });
await map.addScatterplotLayer([{ position: [116.397, 39.908] }, { position: [116.430, 39.920] }], {
  id: 'ml-deck-halo', getColor: [56, 189, 248, 120], getSize: 32, stroked: true, opacity: 0.9,
});
btn('切换俯仰', () => { map.setPitchValue(map.getPitch() > 20 ? 0 : 55);
  info.textContent = 'pitch ' + map.getPitch() + '° · deck.gl 同步'; });
btn('旋转视角', () => { map.rotateView(35); info.textContent = 'bearing ' + map.getBearing().toFixed(0) + '°'; });
btn('移除叠加', () => { map.disposeDeckLayer(); map.disposeThreeScene(); info.textContent = '叠加层已移除'; });
info.textContent = 'Three.js 立体柱 + deck.gl 光环已透明叠加并与相机同步';`,
    'deck.gl MapView 与 MapLibre 共用 zoom / pitch / bearing，平移缩放无延迟。'),

  // ---------- ECharts 联动 ----------
  C('maplibre-echarts-scatter', 'maplibre-echarts', 'ECharts 涟漪散点与地图联动',
    'addEchartsLayer 基于 map.project 投影，平移缩放时实时重绘。',
    ['addEchartsLayer', 'ECharts', '散点'],
`${BLANK_PAGE}
const echarts = await loadEcharts();
${POINTS}
map.map.fitBounds([112.3, 34.4, 124.0, 41.9], { padding: 20, duration: 0 });
const option = {
  tooltip: {},
  series: [{ type: 'effectScatter', coordinateSystem: 'wgsGeo', rippleEffect: { brushType: 'stroke' },
    symbolSize: (val) => val[2] / 6,
    data: points.map((p) => ({ name: p.name, value: [p.lng, p.lat, p.pop] })) }],
};
await map.addEchartsLayer(option, { echarts });
info.textContent = '涟漪散点已与 MapLibre 相机联动';
btn('动态配色', () => { option.series[0].itemStyle = { color: '#f97316' };
  map.addEchartsLayer(option, { echarts }).then(() => { info.textContent = '散点配色已更新'; }); });`,
    'ECharts 覆盖层通过 map.project 实时投影，缩放平移后一次 redraw。'),

  C('maplibre-echarts-lines', 'maplibre-echarts', 'ECharts 迁徙流向线',
    'lines 系列随地图缩放与旋转实时投影，展示城市间流向。',
    ['addEchartsLayer', 'lines'],
`${BLANK_PAGE}
const echarts = await loadEcharts();
map.map.fitBounds([113.3, 34.4, 120.7, 40.2], { padding: 20, duration: 0 });
const option = {
  series: [{ type: 'lines', coordinateSystem: 'wgsGeo', effect: { show: true, period: 4, trailLength: 0.4, symbol: 'arrow', symbolSize: 6 },
    lineStyle: { color: '#38bdf8', width: 2, opacity: 0.8, curveness: 0.2 },
    data: [
      { coords: [[116.397, 39.908], [117.200, 39.134]] },
      { coords: [[116.397, 39.908], [113.625, 34.747]] },
      { coords: [[117.200, 39.134], [120.383, 36.067]] },
    ] }],
};
await map.addEchartsLayer(option, { echarts });
info.textContent = '3 条迁徙流向线已与地图联动';
btn('旋转视角', () => { map.rotateView(30); info.textContent = '旋转后流向线同步跟随'; });`,
    '流向线动效由 ECharts 渲染，坐标投影由 MapLibre 相机驱动。'),

  C('maplibre-echarts-custom', 'maplibre-echarts', 'ECharts 自定义地理散点与动态重绘',
    '调用 removeEchartsLayer / clearEchartsLayers 管理多个图表覆盖层。',
    ['addEchartsLayer', 'clearEchartsLayers'],
`${BLANK_PAGE}
const echarts = await loadEcharts();
map.map.fitBounds([113.3, 34.4, 120.7, 40.2], { padding: 20, duration: 0 });
const option = {
  series: [{ type: 'scatter', coordinateSystem: 'wgsGeo', symbolSize: 18,
    itemStyle: { color: '#a855f7', opacity: 0.85, borderColor: '#fff', borderWidth: 2 },
    data: [[116.397, 39.908], [117.200, 39.134], [113.625, 34.747], [120.383, 36.067]] }],
};
const overlay = await map.addEchartsLayer(option, { echarts });
info.textContent = 'ECharts 图层 id：' + overlay.id;
btn('切换颜色', () => { option.series[0].itemStyle.color = '#22c55e';
  map.addEchartsLayer(option, { echarts }).then(() => { info.textContent = '已切换为绿色散点'; }); });
btn('清空图层', () => { map.clearEchartsLayers(); info.textContent = 'ECharts 覆盖层已清空'; });`,
    'overlay 返回 id / redraw / destroy 句柄，可按需更新或清理。'),

  // ---------- 球体与全球进阶 ----------
  C('maplibre-globe-advanced', 'maplibre-start', '球体与全球进阶 · 大气 / 世界副本 / 跨 180° 经线',
    'setSky 大气与光照、setRenderWorldCopies、跨 180° 经线折返、球体地形热力图与天空雾效。',
    ['setGlobeAtmosphere', 'setSkyFog', 'addCrossMeridianLine', 'addGlobeTerrainHeatmap'],
`${BLANK_PAGE}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'globe-osm', name: '街道底图' });
map.map.jumpTo({ center: [137.915, 36.259], zoom: 1.6, pitch: 0 });
map.setGlobeAtmosphere();
map.setSkyFog({ skyColor: '#0b3d91', horizonColor: '#93c5fd', fogColor: '#bfdbfe', skyHorizonBlend: 0.5 });
map.addCrossMeridianLine([[-72.42187, -16.59408], [140.27343, 35.67514]],
  { id: 'globe-route', label: 'Crosses 180th meridian', color: '#f97316' });
let copies = true;
btn('切换世界副本', () => { copies = !copies;
  // globe 投影不绘制平铺世界副本，切到墨卡托并定位 180° 经线让差异可见
  map.map.setProjection({ type: 'mercator' });
  map.setRenderWorldCopies(copies);
  map.map.jumpTo({ center: [179, 0], zoom: 2.2 });
  info.textContent = '墨卡托世界副本 renderWorldCopies = ' + copies + (copies ? '（180° 两侧可见重复世界）' : '（中心被限制在单幅世界内，不再重复）'); });
let heat = null;
btn('球体地形热力图', () => { if (heat) { heat.remove(); heat = null; info.textContent = '球体地形热力图已移除'; }
  else { heat = map.addGlobeTerrainHeatmap({ id: 'globe-heat' });
    map.map.jumpTo({ center: [-120, 37.42], zoom: 6.8, pitch: 65, bearing: 45 });
    info.textContent = 'Globe + Mapterhorn 地形 + 地震热力图已加载'; } });
btn('重置全球视角', () => { map.map.setProjection({ type: 'globe' });
  map.setGlobeAtmosphere();
  map.setSkyFog({ skyColor: '#0b3d91', horizonColor: '#93c5fd', fogColor: '#bfdbfe', skyHorizonBlend: 0.5 });
  map.map.jumpTo({ center: [137.915, 36.259], zoom: 1.6, pitch: 0 });
  info.textContent = '已回到球体全球视角'; });
info.textContent = '大气光照 + 天空雾效 + 跨 180° 经线折返已生效';`,
    'splitAntimeridianLine 将相邻经度差 >180° 的线段做 ±360° 折返，避免横跨整幅世界。'),

  // ---------- 动态源与实时数据 ----------
  C('maplibre-dynamic-sources', 'maplibre-services', '动态源与实时数据 · Canvas / 降级图标 / 数据流',
    'Canvas 逐帧纹理源、coalesce 降级图标、可拉伸九宫格图标与实时 GeoJSON 数据流。',
    ['addCanvasSource', 'addFallbackImageSymbols', 'addStretchableImage', 'startLiveTrack'],
`${BLANK_PAGE}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'dyn-osm', name: '街道底图' });
map.map.jumpTo({ center: [95.899, 18.088], zoom: 5 });
map.addCanvasSource({
  id: 'dyn-canvas', name: 'Canvas 动态源',
  coordinates: [[91.4461, 21.5006], [100.3541, 21.5006], [100.3541, 13.9706], [91.4461, 13.9706]],
  draw(ctx, frame, w, h) {
    ctx.fillStyle = 'rgba(14,165,233,0.12)'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) {
      const a = frame * 0.02 + i * 1.256;
      ctx.beginPath(); ctx.arc(w / 2 + Math.cos(a) * 120, h / 2 + Math.sin(a) * 120, 18, 0, Math.PI * 2);
      ctx.strokeStyle = ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#a855f7'][i];
      ctx.lineWidth = 4; ctx.stroke();
    }
  },
});
const dot = document.createElement('canvas'); dot.width = 24; dot.height = 24;
const dctx = dot.getContext('2d'); dctx.fillStyle = '#ef4444';
dctx.beginPath(); dctx.arc(12, 12, 9, 0, Math.PI * 2); dctx.fill();
map.map.addImage('marker_11', { width: 24, height: 24, data: dctx.getImageData(0, 0, 24, 24).data });
const fallbackFc = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { title: 'Washington DC', icon: 'monument' }, geometry: { type: 'Point', coordinates: [-77.032, 38.913] } },
  { type: 'Feature', properties: { title: 'Pittsburgh', icon: 'bridges' }, geometry: { type: 'Point', coordinates: [-79.995, 40.440] } },
  { type: 'Feature', properties: { title: 'Norfolk', icon: 'harbor' }, geometry: { type: 'Point', coordinates: [-76.285, 36.850] } },
] };
map.addFallbackImageSymbols({ id: 'dyn-fallback', features: fallbackFc, suffix: '_11', fallbackIcon: 'marker_11' });
btn('降级图标', () => { map.map.jumpTo({ center: [-77.6, 39.2], zoom: 5 });
  info.textContent = 'coalesce 降级图标：missing icon 自动回退 marker_11（美国东部视口）'; });
let stretch = null;
btn('可拉伸九宫格图标', () => { if (stretch) { stretch.remove(); stretch = null; info.textContent = '可拉伸图标已移除'; }
  else { stretch = map.addStretchableImage({
    id: 'dyn-stretch', url: 'https://maplibre.org/maplibre-gl-js/docs/assets/popup.png',
    features: { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: { name: 'Line 1\\nLine 2\\nLine 3' }, geometry: { type: 'Point', coordinates: [20, 25] } },
      { type: 'Feature', properties: { name: 'One longer line' }, geometry: { type: 'Point', coordinates: [-20, 25] } },
    ] },
  }); map.map.jumpTo({ center: [0, 25], zoom: 1.6 });
  info.textContent = '九宫格拉伸气泡已加载（0°E, 25°N 视口）'; } });
let live = null;
btn('实时数据流开关', () => { if (live) { live.remove(); live = null; info.textContent = '实时数据流已停止'; }
  else { let step = 0;
    live = map.startLiveTrack({ id: 'dyn-live', intervalMs: 1200, layerColor: '#ef4444',
      features: () => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { step: step++ },
        geometry: { type: 'Point', coordinates: [95.9 + Math.sin(step / 3) * 4, 18.1 + Math.cos(step / 3) * 3] } }] }),
    });
    map.map.jumpTo({ center: [95.9, 18.1], zoom: 5 });
    info.textContent = '实时数据流运行中（setData 每 1.2s 更新，红点可见）'; } });
info.textContent = 'Canvas 动画源 + coalesce 降级图标已生效';`,
    'Canvas 源设置 animate: true 后 MapLibre 每帧读取画布；实时流通过 GeoJSONSource.setData 无重建更新。'),

  // ---------- 标注与图标进阶 ----------
  C('maplibre-labels-advanced', 'maplibre-layers', '标注与图标进阶 · 富文本 / 多语言 / 可变锚点 / 生成图标',
    'format 富文本、name:<lang> 语言切换、text-variable-anchor-offset、符号过滤与代码生成图标动画。',
    ['setRichTextLabels', 'setMapLanguage', 'addVariablePlacementLabels', 'addGeneratedIcon'],
`${BLANK_PAGE}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'lbl-osm', name: '街道底图' });
map.map.jumpTo({ center: [16.05, 48], zoom: 3.2 });
const labelFc = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { name: 'Austria', name_zh: '奥地利', desc: 'Vienna' }, geometry: { type: 'Point', coordinates: [14.55, 47.52] } },
  { type: 'Feature', properties: { name: 'France', name_zh: '法国', desc: 'Paris' }, geometry: { type: 'Point', coordinates: [2.35, 46.60] } },
  { type: 'Feature', properties: { name: 'Italy', name_zh: '意大利', desc: 'Rome' }, geometry: { type: 'Point', coordinates: [12.57, 41.87] } },
  { type: 'Feature', properties: { name: 'Germany', name_zh: '德国', desc: 'Berlin' }, geometry: { type: 'Point', coordinates: [10.45, 51.16] } },
] };
map.insertLayerBelowLabels({ id: 'lbl-cities', name: '多语言城市', type: 'geojson' },
  { type: 'geojson', data: labelFc },
  { id: 'lbl-cities', type: 'symbol', source: 'lbl-cities', layout: {
    'text-field': ['get', 'name'],
    'text-font': ['Noto Sans Regular'],
    'text-allow-overlap': true, 'text-size': 14,
    'text-anchor': 'top', 'text-offset': [0, 1.3],
  } });
map.setRichTextLabels('lbl-cities', [
  { field: 'name', scale: 1.2, color: '#1d4ed8' },
  { newline: true, field: 'desc', scale: 0.85, color: '#475569' },
]);
// 生成图标只画 ★ 徽标，文字交给 lbl-cities 富文本层，避免同坐标符号碰撞遮挡多语言与过滤效果
map.addGeneratedIcon({ id: 'lbl-icon', features: labelFc, textField: '', zIndex: 20 });
let anim = null;
btn('图标旋转动画', () => { if (anim) { anim.stop(); anim = null; info.textContent = '图标旋转已停止'; }
  else { anim = map.startGpuIconAnimation({ layerId: 'lbl-icon', degreesPerSecond: 90 });
    info.textContent = 'icon-rotate GPU 图标旋转运行中'; } });
btn('切换语言', () => { const ids = map.setMapLanguage('zh', ['lbl-cities']);
  info.textContent = '已切换 name:zh / name_zh，影响图层：' + ids.join(','); });
btn('过滤 Austria', () => { map.setSymbolFilter('lbl-cities', { keyword: 'Austria', field: 'name' });
  info.textContent = '符号过滤：仅保留 Austria'; });
btn('清除过滤', () => { map.setSymbolFilter('lbl-cities', {}); info.textContent = '符号过滤已清除'; });
info.textContent = 'format 富文本 + 生成图标 + 标注下插层已生效';`,
    'insertLayerBelowLabels 自动定位首个 symbol 图层作为 beforeId；setMapLanguage 使用 coalesce 回退到默认 name 字段。'),

  // ---------- 表达式与相机动效进阶 ----------
  C('maplibre-expressions-advanced', 'maplibre-effects', '表达式与相机动效进阶 · 渐变虚线 / 圆角挤出 / 环绕相机',
    'lineMetrics + line-gradient 渐变虚线、圆角 3D 挤出、高俯仰 LOD、环绕相机与跟随鼠标符号。',
    ['addGradientLine', 'addRoundedExtrusion', 'startCameraOrbit', 'setSourceTileLod'],
`${BLANK_PAGE}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'expr-osm', name: '街道底图' });
map.map.jumpTo({ center: [-77.035, 38.875], zoom: 12 });
const route = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {},
  geometry: { type: 'LineString', coordinates: [
    [-77.0442, 38.8529], [-77.0456, 38.8601], [-77.0442, 38.8623], [-77.0408, 38.8654],
    [-77.0399, 38.8676], [-77.0403, 38.8694], [-77.0426, 38.8725], [-77.0369, 38.8784],
    [-77.0323, 38.8793], [-77.0300, 38.8809], [-77.0276, 38.8817], [-77.0280, 38.8920],
    [-77.0336, 38.8921], [-77.0336, 38.8999],
  ] } }] };
map.addGradientLine({ id: 'expr-route', features: route, width: 14, dasharray: [10, 2.4] });
let orbit = null;
btn('环绕相机开关', () => { if (orbit) { orbit.stop(); orbit = null; info.textContent = '环绕相机已停止'; }
  else { orbit = map.startCameraOrbit({ degreesPerSecond: 18, pitch: 55 });
    info.textContent = '相机绕点环绕中'; } });
btn('灭点 padding 偏移', () => { map.setVanishingPointPadding({ left: 260 }, 500);
  info.textContent = 'padding.left = 260，灭点已向右偏移'; });
btn('复位 padding', () => { map.setVanishingPointPadding({ left: 0 }, 500); info.textContent = 'padding 已复位'; });
let follow = null;
btn('跟随鼠标符号', () => { if (follow) { follow.remove(); follow = null; info.textContent = '跟随符号已移除'; }
  else { follow = map.addFollowMouseSymbol({ id: 'expr-follow', color: '#f43f5e' });
    info.textContent = '移动鼠标，蓝色圆点实时跟随'; } });
btn('高俯仰 LOD 调整', () => { map.setSourceTileLod(5, 2.5);
  map.map.setPitch(77); info.textContent = 'setSourceTileLodParams(5, 2.5) + pitch 77°'; });
info.textContent = 'line-gradient + line-dasharray 渐变虚线已生效';`,
    'line-gradient 仅支持 GeoJSON 源且须开启 lineMetrics；LOD 参数控制高俯仰角下屏幕可见瓦片层级。'),

  // ---------- 交互与导航进阶 ----------
  C('maplibre-interaction-advanced', 'maplibre-extensions', '交互与导航进阶 · 框选 / 性能监视 / hash 路由 / 第一人称',
    '交互 handler 开关、区域约束、Shift 框选、FPS 监视、导航控件、URL hash 与第一人称漫游。',
    ['setInteractionHandlers', 'enableBoxSelection', 'startPerformanceMonitor', 'enableFirstPersonWalk'],
`${BLANK_PAGE}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'int-osm', name: '街道底图' });
map.map.jumpTo({ center: [116.397, 39.908], zoom: 11 });
const nav = map.addNavigationControls({ navigation: true, scale: true, fullscreen: true });
const monitor = map.startPerformanceMonitor((s) => { info.textContent =
  'FPS ' + s.fps + ' · load ' + (s.loadMs ? Math.round(s.loadMs) + 'ms' : '—') +
  ' · idle ' + (s.idleMs ? Math.round(s.idleMs) + 'ms' : '—') + ' · WebGL ' + map.isWebGlSupported(); });
const sel = map.enableBoxSelection({ onSelect(ids, features) {
  info.textContent = 'Shift 框选命中 ' + ids.length + ' 个要素／' + features.length + ' 条渲染要素';
} });
let hashHandle = null;
btn('URL hash 路由', () => { if (hashHandle) { hashHandle.stop(); hashHandle = null; info.textContent = 'hash 路由已停止'; }
  else { hashHandle = map.enableHashRouting(); info.textContent = 'URL hash 视角双向同步已开启：' + location.hash; } });
let walk = null;
btn('第一人称漫游', () => { if (walk) { walk.stop(); walk = null; info.textContent = '第一人称漫游已停止'; }
  else { walk = map.enableFirstPersonWalk({ origin: [-87.629252, 41.876706], zoom: 18 });
    info.textContent = 'WASD 行走 / A D 转向 · eyeHeight 1.6m'; } });
btn('关闭旋转与双击缩放', () => { map.setInteractionHandlers({ dragRotate: false, doubleClickZoom: false });
  info.textContent = 'dragRotate / doubleClickZoom 已禁用'; });
btn('恢复全部交互', () => { map.setInteractionHandlers({ dragRotate: true, doubleClickZoom: true, scrollZoom: true, boxZoom: true });
  info.textContent = '交互 handler 已恢复'; });
btn('限制平移范围', () => { map.restrictPanningArea([116.2, 39.7, 116.6, 40.0]);
  info.textContent = 'maxBounds 已限制在北京范围'; });
info.textContent = 'FPS 采样中 · Shift 框选 + 导航控件已就绪';`,
    'enableBoxSelection 在 boxzoomstart 恢复相机，避免默认缩放；第一人称相机基于 calculateCameraOptionsFromTo 计算眼高与视线。'),

  // ---------- 室内 3D 与聚类 ----------
  C('maplibre-indoor-cluster', 'maplibre-analysis', '室内 3D 与 HTML 聚类 · 楼层挤出 / 环形图聚类 / 人口密度',
    '室内楼层平面按 level/height/base_height 挤出，clusterProperties 分级统计绘制 SVG 环形图 Marker。',
    ['addIndoorExtrusion', 'addHtmlClusters', 'addPopulationDensity'],
`${BLANK_PAGE}
${POINTS}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'ind-osm', name: '街道底图' });
map.map.jumpTo({ center: [-87.61694, 41.86625], zoom: 16, pitch: 45, bearing: 20 });
const indoor = map.addIndoorExtrusion({
  id: 'ind-floor', name: '室内 3D 楼层',
  data: 'https://maplibre.org/maplibre-gl-js/docs/assets/indoor-3d-map.geojson',
  opacity: 0.55,
});
let clusters = null;
btn('HTML 环形图聚类', () => { if (clusters) { clusters.remove(); clusters = null; info.textContent = 'HTML 聚类已移除'; }
  else { clusters = map.addHtmlClusters({ id: 'ind-cluster',
    data: 'https://maplibre.org/maplibre-gl-js/docs/assets/earthquakes.geojson',
    onClusterClick(props) { info.textContent = '聚类总数：' + props.point_count; } });
    map.map.jumpTo({ center: [-100, 40], zoom: 2.2, pitch: 0, bearing: 0 });
    info.textContent = 'HTML SVG 环形图聚类 Marker 已加载'; } });
btn('室内楼层切换', () => { indoor.setFloor(1); info.textContent = '仅显示 level=1 楼层（数据源 level 值域为 1）'; });
btn('显示全楼层', () => { indoor.setFloor(undefined); info.textContent = '显示全部楼层'; });
btn('人口密度热力', () => {
  // 城市中心 + 周边加权采样点，保证国家级缩放下热力图可辨识
  const densityFeatures = { type: 'FeatureCollection', features: points.flatMap((p, idx) => [
    { type: 'Feature', properties: { name: p.name, pop: p.pop }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } },
    ...Array.from({ length: 6 }, (_, k) => ({
      type: 'Feature', properties: { name: p.name, pop: Math.max(12, p.pop - 8 * (k + 1)) },
      geometry: { type: 'Point', coordinates: [p.lng + Math.sin(idx + k * 1.7) * 0.45, p.lat + Math.cos(idx * 2 + k) * 0.35] },
    })),
  ]) };
  map.addPopulationDensity({ id: 'ind-density', features: densityFeatures });
  map.map.jumpTo({ center: [116.4, 37.5], zoom: 4.5, pitch: 0, bearing: 0 });
  info.textContent = '人口密度热力 + 圆点分层已叠加（56 个加权采样点）'; });
  info.textContent = '室内 3D 楼层挤出已生效';`,
    'addIndoorExtrusion 支持按 level 字段切换楼层；addHtmlClusters 使用 clusterProperties 表达式统计各震级分段并缓存 Marker。'),

  // ---------- 地图级选项进阶 ----------
  C('maplibre-map-options-advanced', 'maplibre-start', '地图级选项进阶 · 抬高视角 / 协作手势 / 署名位置',
    'centerClampedToGround=false + elevation 抬高相机中心，cooperativeGestures 协作手势，AttributionControl 自定义角。',
    ['centerClampedToGround', 'cooperativeGestures', 'AttributionControl'],
`const { createMapLibreMapPage, buildMapLibreMapOptions } = await loadMapLibre();
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [-74.01318, 40.713], zoom: 15.5, pitch: 85, bearing: -17.6 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
}, { mapOptions: buildMapLibreMapOptions({
  centerClampedToGround: false, elevation: 541,
  cooperativeGestures: true, attributionPosition: 'top-left', maxPitch: 105,
}) });
setPage(page);
const map = page.map;
${BAR}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'mo-osm', name: '街道底图' });
// 对齐官方案例 3D 建筑体块，抬头至 pitch 100 时能从 541m 高空俯瞰真实建筑
void map.addMvt('https://tiles.openfreemap.org/planet', {
  sources: { openfreemap: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  layers: [{
    id: 'mo-3d', type: 'fill-extrusion', 'source-layer': 'building', minzoom: 13,
    filter: ['!=', ['get', 'hide_3d'], true],
    paint: {
      'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 0],
        0, '#dfe6ee', 120, '#5b8def', 300, '#93c5fd', 541, '#f59e0b'],
      'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, ['coalesce', ['get', 'render_height'], 90]],
      'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, ['coalesce', ['get', 'render_min_height'], 0]],
      'fill-extrusion-opacity': 0.85,
    },
  }],
}, { id: 'mo-buildings', name: '3D 建筑', sourceLayer: 'building' });
map.setAttributionPosition('top-left');
info.textContent = 'centerClampedToGround=false · elevation=541m · maxPitch=105 · 协作手势已开启';
btn('中心抬高 541m + pitch 100', () => {
  map.setCenterClampedToGround(false, 541);
  map.map.setPitch(100);
  info.textContent = '中心高程 ' + map.getCenterElevation() + 'm · pitch ' + map.map.getPitch() + '°';
});
btn('中心贴地 + pitch 70', () => {
  map.setCenterClampedToGround(true, 0);
  map.map.setPitch(70);
  info.textContent = '中心贴地 · pitch ' + map.map.getPitch() + '°';
});
btn('协作手势开关', () => {
  const next = !map.isCooperativeGesturesEnabled();
  map.setCooperativeGestures(next);
  info.textContent = 'cooperativeGestures = ' + map.isCooperativeGesturesEnabled() + '（需按住 Ctrl 滚轮缩放）';
});
let attrTop = true;
btn('署名位置切换', () => {
  attrTop = !attrTop;
  map.setAttributionPosition(attrTop ? 'top-left' : 'bottom-right');
  info.textContent = '署名控件已移至 ' + (attrTop ? '左上角' : '右下角');
});`,
    '官方案例 set-center-point-above-ground / cooperative-gestures / change-the-default-position-for-attribution 的 SDK 封装。'),

  // ---------- 图标与字体进阶 ----------
  C('maplibre-symbols-fonts', 'maplibre-data', '图标与字体进阶 · 远程 SVG / 动画图标 / 帧序列 / Web Font',
    'setMissingStyleImageResolver 解析远程 SVG，StyleImageInterface 生成脉冲动画图标，image source 轮播雷达帧，font-faces 与 Web Font 标注。',
    ['setMissingStyleImageResolver', 'font-faces', 'Web Font'],
`const { createMapLibreMapPage, DEFAULT_GLYPHS_URL } = await loadMapLibre();
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 10 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
${BAR}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'sf-osm', name: '街道底图' });
map.map.once('style.load', () => { if (!map.map.getStyle()?.glyphs) map.map.setGlyphs(DEFAULT_GLYPHS_URL); });
const pt = (lng, lat, props) => ({ type: 'Feature', properties: props || {}, geometry: { type: 'Point', coordinates: [lng, lat] } });
let svgSym = null;
btn('远程 SVG 符号', () => {
  if (svgSym) { svgSym.remove(); svgSym = null; }
  svgSym = map.addRemoteSvgSymbol({
    id: 'sf-svg', url: 'https://maplibre.org/maplibre-gl-js/docs/assets/logo.svg',
    features: { type: 'FeatureCollection', features: [pt(0, 0, { name: 'MapLibre SVG' })] },
    iconSize: 1.5,
  });
  map.map.jumpTo({ center: [0, 0], zoom: 2 });
  info.textContent = '远程 SVG 已通过 setMissingStyleImageResolver 注册为 icon-image';
});
let animIcon = null;
btn('Canvas 动画图标', () => {
  if (animIcon) { animIcon.remove(); animIcon = null; }
  animIcon = map.addAnimatedIcon({
    id: 'sf-pulse', durationMs: 1000,
    features: { type: 'FeatureCollection', features: [pt(116.397, 39.908, { name: '北京' }), pt(121.473, 31.230, { name: '上海' })] },
  });
  map.map.jumpTo({ center: [116.397, 39.908], zoom: 4 });
  info.textContent = 'StyleImageInterface 逐帧绘制脉冲图标并 triggerRepaint';
});
let radar = null;
btn('雷达帧序列', () => {
  if (radar) { radar.remove(); radar = null; }
  const urls = [0, 1, 2, 3, 4].map((i) => 'https://maplibre.org/maplibre-gl-js/docs/assets/radar' + i + '.gif');
  radar = map.addImageSeries({
    id: 'sf-radar', urls, intervalMs: 250, opacity: 0.85,
    coordinates: [[-80.425, 46.437], [-71.516, 46.437], [-71.516, 37.936], [-80.425, 37.936]],
  });
  map.map.jumpTo({ center: [-75.789, 41.874], zoom: 5 });
  info.textContent = '5 帧 image source 每 250ms updateImage 轮播';
});
const fontFaces = {
  'Noto Sans Regular': [
    { url: 'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io/fonts/NotoSansGeorgian/hinted/ttf/NotoSansGeorgian-Regular.ttf', 'unicode-range': ['U+10A0-10FF', 'U+1C90-1CBF'] },
    { url: 'https://cdn.jsdelivr.net/gh/notofonts/notofonts.github.io/fonts/NotoSansArmenian/hinted/ttf/NotoSansArmenian-Regular.ttf', 'unicode-range': ['U+0530-058F'] },
  ],
};
const fontData = [
  ['თბილისი', 44.8271, 41.7151], ['ბათუმი', 41.6367, 41.6168],
  ['Երևան', 44.5152, 40.1872], ['Գյումրի', 43.8453, 40.7894],
  ['Trabzon', 39.7168, 41.0027], ['Erzurum', 41.2769, 39.9043],
];
btn('Font Faces 小语种', () => {
  map.setFontFaces(fontFaces);
  const src = map.map.getSource('sf-font-src');
  const fc = { type: 'FeatureCollection', features: fontData.map(([name, lng, lat]) => pt(lng, lat, { name })) };
  if (src) src.setData(fc);
  else {
    map.map.addSource('sf-font-src', { type: 'geojson', data: fc });
    map.map.addLayer({ id: 'sf-font-layer', type: 'symbol', source: 'sf-font-src',
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 20 },
      paint: { 'text-color': '#ffffff', 'text-halo-color': '#000000', 'text-halo-width': 1 } });
  }
  map.map.jumpTo({ center: [42.3, 40.95], zoom: 5.8 });
  info.textContent = 'style font-faces 按 unicode-range 渲染格鲁吉亚语 / 亚美尼亚语 / 拉丁标注';
});
btn('Web Font 标注', async () => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Rampart+One&display=swap';
  document.head.appendChild(link);
  const ok = await map.useWebFont({ family: 'Rampart One', fontSpec: "24px 'Rampart One'", layerIds: ['sf-font-layer'] });
  map.map.getSource('sf-font-src')?.setData({ type: 'FeatureCollection', features: [
    pt(137.9054972, 36.3044083, { name: 'Azumino' }), pt(137.9687141, 36.2382047, { name: 'Matsumoto' }),
  ] });
  map.map.jumpTo({ center: [137.915, 36.259], zoom: 9 });
  info.textContent = 'Web Font Rampart One 已加载：' + ok;
});
info.textContent = '点击按钮逐项体验图标与字体进阶能力';`,
    '远程 SVG 通过 setMissingStyleImageResolver 按需加载；font-faces 使用 MapLibre 6 原生字体文件声明。'),

  // ---------- Globe 自定义 WebGL 层 ----------
  C('maplibre-globe-custom-advanced', 'maplibre-start', 'Globe 自定义 WebGL 层 · 三角面 / 细分瓦片 / 缩放换算',
    'shaderData.variantName 自适应 globe/mercator 的 projectTile 着色器；createTileMesh 细分瓦片；高纬度缩放补偿。',
    ['CustomLayerInterface', 'createTileMesh', 'getGlobeZoomAdjustment'],
`${BLANK_PAGE}
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'gc-osm', name: '街道底图' });
map.setMapProjection('globe');
map.map.jumpTo({ center: [7.5, 58], zoom: 2.5, pitch: 0 });
let simple = null;
btn('Globe 三角面', () => {
  if (simple) simple.remove();
  simple = map.addGlobeSimpleCustomLayer({ id: 'gc-tri', color: [1, 0, 1, 0.75] });
  info.textContent = '自定义 WebGL 三角面已随 globe/mercator 自动切换 projectTile 着色器';
});
let tiles = null;
btn('细分瓦片网格', () => {
  if (tiles) tiles.remove();
  tiles = map.addGlobeTileMeshCustomLayer({ id: 'gc-mesh', alpha: 0.45 });
  info.textContent = 'createTileMesh 细分瓦片网格已贴合球面渲染';
});
btn('保持星球大小飞行', () => {
  const adj = map.getGlobeZoomAdjustment(map.map.getCenter().lat, 80);
  map.flyToGlobeWithConsistentSize({ center: [0, 80], zoomDelta: 1.5 });
  info.textContent = '高纬度缩放补偿量 ' + adj.toFixed(2) + '，抵消球体自动放大';
});
btn('移除自定义层', () => { simple?.remove(); tiles?.remove(); simple = null; tiles = null;
  info.textContent = 'Globe 自定义层已移除'; });
info.textContent = 'Globe 投影已启用 · 点击叠加自定义 WebGL 层';`,
    '官方案例 add-a-simple-custom-layer-on-a-globe / add-a-custom-layer-with-tiles-to-a-globe / zoom-and-planet-size-relation-on-globe。'),

  // ---------- 极方位 GeoJSON 与地理编码 ----------
  C('maplibre-polar-geojson-geocode', 'maplibre-services', '非墨卡托 GeoJSON 与 Nominatim 地理编码',
    'importScriptInWorkers 注入 proj4 处理器使 GeoJSON 在 EPSG:3413 下正确切片；Nominatim 正向地理编码纯 fetch 封装。',
    ['importScriptInWorkers', 'EPSG:3413', 'Nominatim'],
`${BLANK_PAGE}
map.addPolarGeoJson({ id: 'pg-polar' });
info.textContent = 'EPSG:3413 极方位投影 + NASA GIBS 影像 + 北极城市 GeoJSON 已叠加';
btn('Worker 投影处理器', async () => {
  try { await map.importProjectionHandlerInWorkers(); info.textContent = 'Worker setProjectionHandler(proj4) 已注入，GeoJSON 按 CRS 切片'; }
  catch (e) { info.textContent = 'Worker 投影脚本注入失败：' + String(e); }
});
btn('Nominatim 地理编码', async () => {
  const geoPromise = (async () => {
    try { return { res: await map.geocodeWithNominatim('Beijing', { limit: 3 }), source: 'Nominatim 在线' }; }
    catch {
      const mockFetch = async () => new Response(JSON.stringify({ features: [
        { bbox: [116.20, 39.70, 116.60, 40.10], properties: { display_name: '北京市, 中国' } },
        { bbox: [121.30, 31.10, 121.70, 31.50], properties: { display_name: '上海市, 中国' } },
        { bbox: [113.95, 22.45, 114.35, 22.85], properties: { display_name: '深圳市, 中国' } },
      ] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      return { res: await map.geocodeWithNominatim('中国城市', { limit: 3, fetchImpl: mockFetch }),
        source: '离线样例（线上 Nominatim 不可达）' };
    }
  })();
  map.setMapProjection('mercator');
  await new Promise((resolve) => { let done = false; const finish = () => { if (!done) { done = true; resolve(); } };
    map.map.once('idle', finish); setTimeout(finish, 2000); });
  if (!map.layers.get('pg-osm')) map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'pg-osm', name: '街道底图' });
  const { res, source } = await geoPromise;
  const src = map.map.getSource('pg-geocode-src');
  const fc = { type: 'FeatureCollection', features: res.features };
  if (src) src.setData(fc);
  else {
    map.map.addSource('pg-geocode-src', { type: 'geojson', data: fc });
    map.map.addLayer({ id: 'pg-geocode-layer', type: 'circle', source: 'pg-geocode-src',
      paint: { 'circle-radius': 10, 'circle-color': '#ef4444', 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' } });
  }
  const first = res.features[0]?.center;
  if (first) map.map.jumpTo({ center: first, zoom: 8 });
  info.textContent = source + ' · 命中 ' + res.features.length + ' 条：' + res.features.map((f) => f.text).join(' / ');
});`,
    'Worker 注入 proj4 与 maplibregl.importScriptInWorkers 是 MapLibre 6 非墨卡托 GeoJSON 正确切片的关键。'),

  // ---------- B/C 档：官方案例第三方集成与垂直场景 ----------
  C('maplibre-quantized-mesh', 'maplibre-services', 'Quantized Mesh 3D Tiles 地形 · swisstopo',
    '把 quantized-mesh 地形数据集注册为 raster-dem 协议源，驱动 setTerrain、hillshade 与 2D 底图贴地。',
    ['quantized-mesh', 'setTerrain', 'swisstopo'],
`${BASE}
const { buildMapLibreMapOptions } = await loadMapLibre();
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [7.74, 45.96], zoom: 10.6, pitch: 60, bearing: -15 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
}, { mapOptions: buildMapLibreMapOptions({ maxPitch: 85 }) });
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'qm-basemap', name: '街道底图' });
${BAR}
let qmHandle = null;
info.textContent = '正在加载 swisstopo quantized-mesh layer.json ...';
try {
  qmHandle = await map.addQuantizedMeshTerrain({
    layerJsonUrl: 'https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/layer.json',
    boundsOverride: { west: 5.6, south: 45.5, east: 11.0, north: 48.2 },
    maxZoom: 14, attribution: 'Terrain: swisstopo', exaggeration: 1.2, hillshade: true,
  });
  window.__quantized = qmHandle;
  info.textContent = 'Quantized Mesh 地形已接入 · 协议 ' + qmHandle.protocol + ' · 最大缩放 ' + qmHandle.dataset.maxZoom;
} catch (e) {
  info.textContent = '地形加载失败：' + String(e);
}
btn('查看中心高程', () => {
  const c = map.map.getCenter();
  const h = map.map.queryTerrainElevation(c);
  info.textContent = '中心 [' + c.lng.toFixed(3) + ', ' + c.lat.toFixed(3) + '] 高程 ' + (h == null ? '无数据' : h.toFixed(1) + ' m');
});
btn('放大地形夸张', () => {
  map.map.setTerrain({ source: qmHandle?.terrainSourceId, exaggeration: 2.4 });
  info.textContent = '地形夸张系数 2.4';
});
btn('移除地形', () => { if (qmHandle) { qmHandle.remove(); qmHandle = null; info.textContent = 'Quantized Mesh 地形与 hillshade 已移除'; } });`,
    '官方案例 add-3d-terrain-from-quantized-mesh-tiles 的 SDK 封装；地形瓦片按需重采样为 terrarium raster-dem。'),

  C('maplibre-babylon-model', 'maplibre-extensions', 'Babylon.js 3D 模型 · glTF 与相机同步',
    'Custom Style Layer 共享 WebGL 上下文，Mercator worldMatrix 驱动 Babylon 场景，随底图缩放旋转俯仰。',
    ['babylonjs', 'glTF', 'CustomLayerInterface'],
`${BASE}
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [148.9819, -35.3981], zoom: 18, pitch: 60 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'bb-base', name: '街道底图' });
${BAR}
info.textContent = '正在加载 Babylon.js 与 glTF 模型 ...';
// 本地轻量 glTF 与官方案例 34M_17.gltf 同走 SceneLoader.LoadAssetContainerAsync 链路
const MODEL = '/assets/babylon-tower.gltf';
const OFFICIAL_MODEL = 'https://maplibre.org/maplibre-gl-js/docs/assets/34M_17/34M_17.gltf';
const handle = await map.addBabylonModel({
  layerId: 'bb-model', lngLat: [148.9819, -35.39847], modelUrl: MODEL,
  cloneOffsets: [{ x: 25, z: 25 }], showAxes: true,
  onModelLoaded: ({ cloned }) => { info.textContent = 'Babylon.js glTF 模型就绪 · 克隆 ' + cloned + ' 个 · 拖拽底图验证相机同步'; },
  onModelError: (e) => { info.textContent = '模型加载失败，显示占位几何：' + String(e); },
});
window.__babylon = handle;
btn('切换模型显隐', () => {
  if (map.map.getLayer(handle.layerId)) { map.map.removeLayer(handle.layerId); info.textContent = 'Babylon 图层已移除'; }
  else { void map.addBabylonModel({ layerId: handle.layerId, lngLat: [148.9819, -35.39847], modelUrl: MODEL, cloneOffsets: [{ x: 25, z: 25 }] }); info.textContent = 'Babylon 图层已重新挂载'; }
});
btn('加载官方案例大模型', () => {
  info.textContent = '正在加载官方案例 34M_17.gltf（约 5.7MB，受网络带宽影响）...';
  void handle.loadModel(OFFICIAL_MODEL);
});
btn('强调俯视视角', () => { map.map.easeTo({ pitch: 72, bearing: -28, zoom: 18.4 }); info.textContent = '相机已俯视旋转，模型随视角同步'; });`,
    '官方案例 add-a-3d-model-with-babylonjs 的 SDK 封装；按官方案例设置 useHighPrecisionMatrix 与 scene.autoClear=false。'),

  C('maplibre-terra-draw', 'maplibre-extensions', 'Terra Draw 第三方绘制控件',
    '通过 @watergis/maplibre-gl-terradraw 挂载点/线/面/矩形/圆/自由手绘/扇形等绘制模式。',
    ['terra-draw', '第三方绘制', 'IControl'],
`${BASE}
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [-91.874, 42.76], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'td-base', name: '街道底图' });
${BAR}
const draw = await map.addTerraDrawControl({ open: true });
window.__terraDraw = draw;
info.textContent = 'Terra Draw 已挂载 · 左上角选择绘制模式（点 / 线 / 面 / 矩形 / 圆 / 自由手绘）';
btn('查看已绘制要素', () => {
  const fc = draw.control?.getFeatures?.();
  info.textContent = 'Terra Draw 已绘制要素：' + (fc?.features?.length ?? 0) + ' 个（左上角可切换绘制模式）';
});`,
    '官方案例 draw-geometries-with-terra-draw 的 SDK 封装；控件与样式按需加载。'),

  C('maplibre-mapbox-draw', 'maplibre-extensions', 'Mapbox GL Draw 多边形与球面面积',
    '修正 Mapbox Draw 的 MapLibre CSS 类名并注入兼容样式，绘制/修改/删除多边形时实时计算面积。',
    ['mapbox-gl-draw', '面积', 'draw.create'],
`${BASE}
const { sphericalPolygonArea } = await loadMapLibre();
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [-91.874, 42.76], zoom: 12 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'md-base', name: '街道底图' });
${BAR}
const draw = await map.addMapboxDrawControl();
window.__mapboxDraw = draw;
const box = document.createElement('div');
box.setAttribute('data-testid', 'mapbox-draw-area');
box.style.cssText = 'position:absolute;left:12px;bottom:42px;z-index:5;padding:10px 14px;background:rgba(15,23,42,.88);color:#fff;font:13px/1.5 system-ui;border-radius:6px;';
box.textContent = '点击左上角多边形工具开始绘制';
document.querySelector('.g-stage').appendChild(box);
const updateArea = () => {
  const data = draw.getAll();
  const area = sphericalPolygonArea(data.features);
  box.textContent = data.features.length
    ? '要素 ' + data.features.length + ' 个 · 面积 ' + Math.round(area * 100) / 100 + ' 平方米'
    : '点击左上角多边形工具开始绘制';
};
map.map.on('draw.create', updateArea);
map.map.on('draw.update', updateArea);
map.map.on('draw.delete', updateArea);
info.textContent = 'Mapbox GL Draw 已挂载（MapLibre 类名兼容已开启）';
btn('进入多边形绘制', () => draw.changeMode('draw_polygon'));
btn('清空绘制', () => { draw.deleteAll(); updateArea(); });`,
    '官方案例 draw-polygon-with-mapbox-gl-draw 的 SDK 封装；sphericalPolygonArea 对齐 turf.area 量级。'),

  C('maplibre-local-geojson', 'maplibre-data', '本地 GeoJSON · File System Access 与回退上传',
    '优先 window.showOpenFilePicker 直接读取磁盘 GeoJSON，不支持时回退 input[type=file]，按点/线/面自动分层。',
    ['showOpenFilePicker', 'FileReader', '本地文件'],
`${BASE}
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 10 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
});
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'lf-base', name: '街道底图' });
${BAR}
const loader = map.addLocalGeoJsonFileLoader({
  name: '本地 GeoJSON',
  onLoaded: (data) => { info.textContent = '本地 GeoJSON 已加载 · ' + data.features.length + ' 个要素（自动分点/线/面三层）'; },
  onError: (e) => { info.textContent = '解析失败：' + String(e); },
});
window.__localGeoJson = loader;
info.textContent = '支持 ' + ('showOpenFilePicker' in window ? 'File System Access API' : 'input[type=file] 回退') + '，无需服务端上传';
btn('选择本地 GeoJSON 文件', () => { void loader.pickFile(); });
btn('加载内置点线面样例', () => {
  const fc = { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { name: '北京' }, geometry: { type: 'Point', coordinates: [116.397, 39.908] } },
    { type: 'Feature', properties: { name: '天津' }, geometry: { type: 'Point', coordinates: [117.200, 39.134] } },
    { type: 'Feature', properties: { name: '京沪线' }, geometry: { type: 'LineString', coordinates: [[116.397, 39.908], [117.200, 39.134]] } },
    { type: 'Feature', properties: { name: '京津冀示意面' }, geometry: { type: 'Polygon', coordinates: [[[115.6, 39.2], [117.6, 39.2], [117.6, 40.2], [115.6, 40.2], [115.6, 39.2]]] } },
  ] };
  void loader.loadText(JSON.stringify(fc));
});
btn('移除本地图层', () => { loader.remove(); info.textContent = '本地 GeoJSON 图层已移除'; });`,
    '官方案例 view-local-geojson-experimental / view-local-geojson 的 SDK 统一封装。'),

  C('maplibre-photosphere', 'maplibre-start', '360° 全景 · 与实时底图混合',
    '点击蓝色标记平滑进入巴黎塞纳河 360° 全景球，拖拽环视，退出后恢复原相机视角。',
    ['photosphere', '360°', 'CustomLayerInterface'],
`${BASE}
const { buildMapLibreMapOptions } = await loadMapLibre();
const OUTSIDE = { center: [2.286828, 48.856625], zoom: 17, pitch: 60, bearing: -30 };
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank', view: OUTSIDE,
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
  panels: { layers: { position: 'right', opened: true, width: 240 } },
}, { mapOptions: buildMapLibreMapOptions({ centerClampedToGround: false, maxPitch: 175 }) });
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'ps-base', name: '街道底图' });
${BAR}
const exitBtn = document.createElement('button');
exitBtn.className = 'g-btn';
exitBtn.textContent = '退出 360° 全景';
exitBtn.style.display = 'none';
exitBtn.setAttribute('data-testid', 'photosphere-exit');
bar.appendChild(exitBtn);
const p = await map.addPhotosphere({
  lngLat: [2.286828, 48.856625],
  imageUrl: '/assets/photosphere-panorama.jpg',
  exitView: OUTSIDE,
  onEnter: () => { info.textContent = '已进入全景 · 按住拖拽环视'; exitBtn.style.display = ''; },
  onExit: () => { info.textContent = '已退出全景 · 点击蓝色标记可再次进入'; exitBtn.style.display = 'none'; },
});
window.__photosphere = p;
info.textContent = '点击蓝色标记进入 360° 全景 · 当前模式：' + p.getMode();
exitBtn.onclick = () => p.exit();
btn('直接进入全景', () => p.enter());`,
    '官方案例 enter-a-360-photosphere 的 SDK 封装；需 centerClampedToGround=false 与 maxPitch > 90。'),

  C('maplibre-scroll-story', 'maplibre-start', '滚动叙事 · 章节驱动相机飞行',
    '右侧滚动文本章节，检测当前可见章节并 flyTo 到对应地点与相机视角，同步高亮章节。',
    ['scrollytelling', 'flyTo', 'isElementOnScreen'],
`${BASE}
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', preset: 'blank',
  view: { center: [-0.15591514, 51.51830379], zoom: 15.5, bearing: 27, pitch: 20 },
  toolbar: { position: 'top-right', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'] },
});
setPage(page);
const map = page.map;
map.addXyz('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { id: 'ss-base', name: '伦敦街道底图' });
${BAR}
const root = document.getElementById('map-root');
root.style.cssText = 'position:absolute;left:0;top:0;width:50%;height:100%;';
const story = document.createElement('div');
story.id = 'wgs-scroll-story';
story.setAttribute('data-testid', 'scroll-story');
story.style.cssText = 'position:absolute;right:0;top:0;width:50%;height:100%;overflow-y:auto;background:#f8fafc;color:#0f172a;font:14px/1.6 system-ui;z-index:4;';
const chapters = [
  { id: 'baker', title: '221B Baker St.', center: [-0.15591514, 51.51830379], zoom: 15.5, bearing: 27, pitch: 20, text: '1895 年 11 月，伦敦雾气弥漫，福尔摩斯与华生收到迈克罗夫特的电报。' },
  { id: 'aldgate', title: 'Aldgate Station', center: [-0.07571203, 51.51424049], zoom: 15, bearing: 150, pitch: 0, text: '韦斯特的尸体在奥尔德盖特车站铁轨上被发现，潜艇图纸失窃。' },
  { id: 'london-bridge', title: 'London Bridge', center: [-0.08533793, 51.50438536], zoom: 13, bearing: 90, pitch: 40, text: '福尔摩斯在伦敦桥发电报，请迈克罗夫特列出所有在英外国间谍名单。' },
  { id: 'woolwich', title: 'Woolwich Arsenal', center: [0.05991101, 51.48752939], zoom: 12.3, bearing: 90, pitch: 0, text: '伍尔维奇兵工厂：韦斯特并不掌握盗窃所需的三把钥匙。' },
  { id: 'gloucester', title: 'Gloucester Road', center: [-0.18335806, 51.49439521], zoom: 15.3, bearing: 45, pitch: 20, text: '线索指向格洛斯特路附近的考菲尔德花园 13 号。' },
  { id: 'caulfield-gardens', title: '13 Caulfield Gardens', center: [-0.19684993, 51.5033856], zoom: 12.3, bearing: 180, pitch: 0, text: '凶手把尸体置于停靠列车顶，列车驶向奥尔德盖特后尸体坠落。' },
  { id: 'telegraph', title: 'The Daily Telegraph', center: [-0.10669358, 51.51433123], zoom: 17.3, bearing: 90, pitch: 40, text: '福尔摩斯刊登广告引出真凶：瓦尔特上校。' },
  { id: 'charing-cross', title: 'Charing Cross Hotel', center: [-0.12416858, 51.50779757], zoom: 14.3, bearing: 90, pitch: 20, text: '查令十字饭店吸烟室，福尔摩斯与华生抓获全部罪犯。' },
];
for (const ch of chapters) {
  const sec = document.createElement('section');
  sec.id = ch.id;
  sec.setAttribute('data-chapter-id', ch.id);
  sec.style.cssText = 'padding:22px 26px;border-bottom:1px solid #e2e8f0;opacity:.3;transition:opacity .25s;min-height:160px;';
  sec.innerHTML = '<h3 style="margin:0 0 8px;font-size:16px;">' + ch.title + '</h3><p style="margin:0;">' + ch.text + '</p>';
  story.appendChild(sec);
}
document.querySelector('.g-stage').appendChild(story);
const syncOpacity = () => {
  story.querySelectorAll('section').forEach((s) => { s.style.opacity = s.classList.contains('active') ? '1' : '.3'; });
};
const scroller = map.createScrollStory({ chapters, scrollContainer: story, activeClass: 'active',
  onChange: (id, index) => { info.textContent = '章节 ' + (index + 1) + '/' + chapters.length + '：' + id; syncOpacity(); } });
syncOpacity();
window.__scrollStory = scroller;
info.textContent = '向下滚动右侧章节，地图按章节坐标飞行';
btn('下一章', () => {
  const list = chapters.map((c) => c.id);
  const next = list[(list.indexOf(scroller.getActiveChapter()) + 1) % list.length];
  story.querySelector('#' + next)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  scroller.goTo(next);
  info.textContent = '当前章节：' + next;
});`,
    '官方案例 fly-to-a-location-based-on-scroll-position 的 SDK 封装。'),
];
