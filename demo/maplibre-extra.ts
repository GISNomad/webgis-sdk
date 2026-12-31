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
];
