# WebGIS SDK API · Leaflet 二维引擎

入口 `webgis-sdk/leaflet`，宿主另装 `leaflet@^1.9.4`。这份文档从安装、配置一直写到页面壳、图层、服务、分析、编排和出图，照着往下看就能把二维地图跑起来，不需要先读别的引擎文档。

---

## 1. 结构

```
┌────────────────────────────────────────────────────────────────────┐
│ 业务代码  createLeafletMapPage(container, config, options?)        │
├──────────────────────────────┬──────────────────────────────────────┤
│ shell/*  页面壳              │ MapPage.map（LeafletEngine）         │
│ 工具条/状态栏/图层面板/主题  │ map（L.Map）原生逃生舱               │
├──────────────────────────────┴──────────────────────────────────────┤
│ core/*、shared/*  类型、样式求值、几何/坐标/数据解析纯算法          │
├────────────────────────────────────────────────────────────────────┤
│ engines/leaflet  LeafletEngine（L.Map + 图层 + 交互 + 编排）        │
└────────────────────────────────────────────────────────────────────┘
```

几条设计约定，用之前先知道：

- `leaflet` 是 optional peerDependency。只装 `webgis-sdk` 时不会拉进 Leaflet，只有导入 `webgis-sdk/leaflet` 才加载二维引擎代码。
- 页面壳（`shell/*`）、类型（`types/*`）与纯算法（`core/*`、`shared/*`）不依赖 Leaflet；渲染代码集中在 `engines/leaflet`。
- `createLeafletMapPage` 返回 `MapPage`；需要直接使用 Leaflet API 时取 `page.map.map`（原生 `L.Map`）。
- 每个图层分配独立 `L.Pane`（`wgs-pane-*`），通过 pane 的 `z-index` 控制图层顺序、置顶置底、图层树拖拽排序与卷帘裁剪；`zIndex` 单调映射到 `1–699` 的安全区间，底图默认 `-100`。
- 销毁时调用 `page.destroy()`，会停止卷帘、闪烁、量测与事件监听并 `map.remove()`，避免 DOM 与定时器泄漏。

---

## 2. 快速开始

```bash
npm i webgis-sdk leaflet
```

库产物 `dist-lib/style.css` 内含 Leaflet 官方样式与页面壳样式，导入 `webgis-sdk/leaflet` 时会自动加载引擎样式；纯库接入时请一并引入 `webgis-sdk/dist-lib/style.css`。

### 2.1 一份配置生成完整页面（推荐）

```ts
import { createLeafletMapPage } from 'webgis-sdk/leaflet';

const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
  toolbar: {
    position: 'top-right',
    orientation: 'vertical',
    grouped: true,
    items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'measure-distance', 'measure-area', 'fullscreen'],
  },
  statusbar: {
    position: 'bottom-left',
    items: ['cursor-coord', 'zoom', 'scale', 'crs'],
    cursorCoord: { format: 'dms', precision: 3, crs: 'EPSG:4326' },
  },
  layers: [
    { id: 'spots', name: '监测点', type: 'geojson', data: featureCollection },
  ],
});

page.map.addWkt('LINESTRING(116.35 39.900, 116.45 39.930)', {
  id: 'route', name: '巡检路线', style: { lineColor: '#059669', lineWidth: 3 },
});
```

### 2.2 零配置最小页面

```ts
createLeafletMapPage('#map-root', { engine: 'leaflet', preset: 'blank' });
```

`createLeafletMapPage` 校验 `config.engine === 'leaflet'`，不匹配时抛 `INVALID_CONFIG`，再以 `mountMapPage` 装配页面壳与引擎实例。

### 2.3 运行时改工具条与坐标格式

```ts
page.updateConfig({
  toolbar: { position: 'left', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view'] },
  statusbar: { cursorCoord: { format: 'utm', crs: 'GCJ-02', precision: 2 } },
});
```

`updateConfig` 热更新页面壳配置，不重建 `L.Map`，已加载图层与视图保持不变。

### 2.4 注册自定义工具

```ts
import { registerTool } from 'webgis-sdk/leaflet';

registerTool({
  id: 'back-to-beijing',
  label: '回到北京',
  tooltip: '回到初始视角',
  onActivate: (page) => page.map.flyTo([116.397, 39.908], { zoom: 11 }),
});
// 之后可直接放进 toolbar.items
```

### 2.5 直接用原生 L.Map

```ts
import { createLeafletEngine } from 'webgis-sdk/leaflet';

const engine = createLeafletEngine(document.getElementById('map')!, {
  view: { center: [116.397, 39.908], zoom: 12 },
});
engine.addXyz('https://example.com/{z}/{x}/{y}.png');
const native: L.Map = engine.map;
```

原生 `L.Map` 的 `click` 事件带 `containerPoint` 与 `latlng`，可直接配合 `engine.pickFeature([e.containerPoint.x, e.containerPoint.y])` 做像素拾取。

---

## 3. MapPageConfig 配置参考

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `engine` | `'leaflet'` | 必填 | 选择 Leaflet 二维引擎 |
| `preset` | `'blank' \| 'standard' \| 'analysis' \| 'dashboard'` | `'standard'` | 预设工具条、状态栏和面板 |
| `view` | `ViewConfig` | 北京 `[116.397, 39.908]` / zoom 11 | `center / zoom / bounds / minZoom / maxZoom` |
| `basemap` | `BasemapConfig` | 天地图矢量 + 注记 | 底图选项与左上角切换器；`options[].def` 为 `LayerDef` |
| `layers` | `LayerDef[]` | — | 初始图层，支持瓦片、矢量与离线经纬网 |
| `compare` | `CompareConfig` | — | 卷帘/闪烁默认图层对 `{ layerA, layerB, position }` |
| `toolbar` | `ToolbarConfig \| ToolbarConfig[]` | 按预设 | 支持多条工具条、9 方位、分组、收起 |
| `statusbar` | `StatusbarConfig` | 按预设 | 鼠标经纬度、缩放、比例尺、CRS、图层数、时钟 |
| `panels` | `PanelsConfig` | 按预设 | `layers / legend / attrs` 面板停靠与初始展开；`layerTreeDraggable` 开启拖拽排序 |
| `popup` | `PopupConfig` | — | 点击矢量要素时的属性弹窗 |
| `ui` | `UiConfig` | `{ theme: 'auto' }` | `light / dark / auto`、主题变量覆盖、`slots` / `customCss` 自定义插槽 |
| `callbacks` | `MapPageCallbacks` | — | `onReady / onToolActive / onCoordChange` |

### 3.1 LeafletEngineOptions

作为 `createLeafletMapPage` 的第三个参数传入。

| 字段 | 类型 | 说明 |
|---|---|---|
| `mapOptions` | `Record<string, unknown>` | 透传给 `L.map()`，可覆盖 `crs`、`zoomSnap`、`preferCanvas` 等 |
| `zoomControl` | `boolean` | 是否启用 Leaflet 原生缩放控件，默认 `false`（由页面壳工具条接管） |
| `scaleControl` | `boolean` | 是否挂载 `L.control.scale()` |
| `attributionControl` | `boolean` | 是否保留右下角署名控件，默认 `true` |
| `basemapKey` | `string` | 传递给底图选项解析器的默认天地图 key |

### 3.2 ToolbarConfig

| 字段 | 类型 | 说明 |
|---|---|---|
| `position` | `'top-left' \| 'top-center' \| 'top-right' \| 'left' \| 'right' \| 'bottom-left' \| 'bottom-center' \| 'bottom-right'` | 停靠方位 |
| `orientation` | `'horizontal' \| 'vertical'` | 排列方向 |
| `grouped` | `boolean` | 按内置分组插入分隔线 |
| `collapsed` | `boolean` | 收起为汉堡按钮 |
| `items` | `(BuiltinToolId \| CustomToolDef \| '-')[]` | `'-'` 为手动分隔线 |

可用内置工具：`zoom-in, zoom-out, reset-view, locate, measure-distance, measure-area, measure-angle, query-point, query-box, swipe, blink, draw, layer-switch, bookmark, export-image, export-pdf, print, fullscreen`。视图旋转、鹰眼、时间轴与顶点编辑工具在 Leaflet 引擎中不可用。

### 3.3 CursorCoordConfig（鼠标经纬度栏）

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `format` | `'decimal' \| 'dms' \| 'utm'` | `'decimal'` | 十进制度 / 度分秒 / UTM |
| `precision` | `number` | `6` | 小数位 |
| `crs` | `'EPSG:4326' \| 'GCJ-02' \| 'BD-09' \| 'CGCS2000'` | `'EPSG:4326'` | 展示坐标系 |
| `showLabel` / `prefix` / `placeholder` | `boolean` / `string` / `string` | — | 标签与鼠标移出时的提示 |

### 3.4 LayerDef

```ts
interface LayerDef {
  id?: string;
  name?: string;
  type: 'wms' | 'wmts' | 'xyz' | 'tms' | 'arcgis-rest' | 'tilejson'
      | 'ogc-api-tiles' | 'ogc-api-maps'
      | 'geojson' | 'wkt' | 'kml' | 'gpx' | 'csv' | 'coordlist' | 'topojson'
      | 'wfs' | 'ogc-api-features' | 'custom';
  url?: string;
  params?: Record<string, unknown>;
  data?: unknown;
  style?: StyleInput;
  visible?: boolean;
  opacity?: number;
  minZoom?: number;
  maxZoom?: number;
  zIndex?: number;
  bounds?: Bounds;
  basemap?: boolean;
  autoFit?: boolean;
  legend?: LegendItem[];
  metadata?: Record<string, unknown>;
}
```

常用的 `params` 字段：

| 图层类型 | 参数 |
|---|---|
| `wms` | `layers` / `LAYERS`、`format`、`transparent`、`version`、`styles`；大小写不敏感 |
| `wmts` | URL 含 `{z}` / `{y}` 时按瓦片模板；否则组装 KVP `service=WMTS&request=GetTile`，读取 `layer`、`style`、`format`、`tileMatrixSet`、`version` |
| `xyz` / `tms` | `attribution`、`crossOrigin`、`maxNativeZoom`、`tms` |
| 矢量数据 | `object`（TopoJSON 对象名）、`lngField` / `latField`（CSV 坐标列）、`properties`（WKT 属性） |

坐标约定：所有公开 API 的坐标一律为 `[lng, lat]`（EPSG:4326），范围为 `[west, south, east, north]`；引擎内部转换为 Leaflet 的 `[lat, lng]` 与 `L.LatLngBounds`。

### 3.5 底图切换与天地图 key

`switchBasemap(option)` 先移除既有底图，按 `resolveBasemapOptionKey` 注入 key，再挂载底图与其 `overlays` 注记层；无 key 时降级为内置离线经纬网 `L.GridLayer`（零网络、零密钥）。切换发出 `basemap:change` 与 `layer:change` 事件。

key 按以下顺序查找：

1. `config.basemap.key` 或 `options.basemapKey`
2. `window.__WEBGIS_TIANDITU_KEY__`
3. URL 参数 `?tk=`
4. 页面右上角输入框，保存到 `localStorage['webgis-sdk:tianditu-key']`

```ts
createLeafletMapPage('#map', {
  engine: 'leaflet',
  basemap: { id: 'tdt-vec', switcher: true, key: userKey },
});

page.map.switchBasemap({
  id: 'tdt-img',
  name: '天地图·影像',
  def: { id: 'tdt-img', name: '天地图·影像', type: 'xyz', url: tiandituXyzUrl('img_w', userKey) },
});
```

---

## 4. 样式 Schema

矢量样式先由 `core` 的 `StyleResolver.normalize()` 归一化，再在 `L.geoJSON` 的 `style` / `pointToLayer` 回调中按要素与当前缩放求值，映射成 `L.PathOptions` 与 `L.circleMarker` 半径。

### 4.1 简写版 `SimpleStyleSpec`

```ts
{
  type: 'circle' | 'line' | 'fill' | 'symbol' | 'raster',
  circleRadius, circleColor, circleStrokeColor, circleStrokeWidth,
  fillColor, fillOpacity, fillOutlineColor,
  lineColor, lineWidth, lineDasharray, opacity,
}
```

### 4.2 完整版 `LayerStyleSpec` 与表达式

```ts
const style = (feature) => ({
  type: 'circle',
  circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 0, 8, 100, 20],
  circleColor: ['case', ['>', ['get', 'pop'], 90], '#ef4444', '#2563eb'],
  circleStrokeColor: '#fff',
  circleStrokeWidth: 2,
});
page.map.addGeoJSON(data, { id: 'spots', name: '样点', style });
```

支持算子：`get / has / zoom / literal / case / match / interpolate / step / coalesce / concat / to-number / to-string / + - * / / == != > >= < <= / ! / and / or`。点要素渲染为 `L.circleMarker`，半径由 `circleRadius` 决定；线面要素映射至 `color / weight / dashArray / fillColor / fillOpacity`。`layerBlend(id, mode)` 对图层 pane 设置 CSS `mix-blend-mode`，`mode === 'normal'` 时清空该属性。

---

## 5. 核心 API 参考

### 5.1 页面级

| API | 返回 | 说明 |
|---|---|---|
| `createLeafletMapPage(container, config, options?)` | `MapPage` | 创建页面；`container` 支持选择器或 `HTMLElement` |
| `page.updateConfig(patch)` | `void` | 动态更新工具条、状态栏、面板、主题、预设与视图 |
| `page.getTool(toolId)` | `ToolInstance \| undefined` | 获取工具实例，可 `activate / setDisabled / setActive` |
| `page.on(event, cb)` / `page.off(event, cb)` | `void` | 全局事件订阅与退订 |
| `page.destroy()` | `void` | 停止卷帘/闪烁，销毁页面壳与 `L.Map` |
| `registerTool(toolDef)` | `void` | 全局注册自定义工具 |

`MapPage` 结构：`{ id, map: MapEngineApi, shell: PageShell, updateConfig, getTool, on, off, destroy }`。`page.map` 即 `LeafletEngine` 实例，实现 `ShellCapabilityContract` 与核心 `MapEngineApi`。

### 5.2 服务加载

| API | 说明 |
|---|---|
| `addWms(url, params, opts?)` | `L.tileLayer.wms`，`params` 含 `layers / format / transparent / version / styles` |
| `addWmts(url, layer, opts?)` | URL 模板或 KVP `GetTile` 组装 |
| `addXyz(url, opts?)` / `addTms(url, opts?)` | `{0-7}` / `{a-c}` 子域模板自动转换为 `{s}` + `subdomains`；TMS 设置 `tms: true` |
| `addArcgisRest(url, opts?)` / `addTileJson(url, opts?)` | 瓦片 URL 模板（TileJSON / OGC API Tiles 目前按模板加载，端点自动发现见 §9） |
| `addWfs(url, typeName, opts?)` | 组装 `GetFeature` KVP；按 `version` 自动选 `typeNames`（2.0）或 `typeName`（1.1），支持 `outputFormat`（GeoJSON / GML3.1.1）、`count`、`maxFeatures`、`featureNS`、`srsName`、`crs` |
| `addOgcApiFeatures(url, collection, opts?)` | 请求 `${url}/${collection}/items?f=json` 并解析 GeoJSON |
| `getWmtsCapabilities(url, opts?)` / `addWmtsFromCapabilities(url, layer, opts?)` | 解析 WMTS 1.0.0 Capabilities XML，自动选择 REST `ResourceURL` 或 KVP 模板并上图 |
| `addOgcApiTiles(url, opts?)` / `addOgcApiMaps(url, opts?)` | 自动发现 `${url}/tiles` 与 `${url}/maps` 元数据，分别加载 XYZ 瓦片与 Render 图像 |
| `addCsw(url, query, opts?)` / `addWps(url, processId, opts?)` | CSW 2.0.2 目录检索与 WPS 1.0.0 Execute，返回契约句柄 |
| `wfsTransaction(layerId, changes)` | WFS-T `Insert / Update / Delete` XML 事务写入，返回 `WfsTransactionResult` |
| `addMvt(url, style, opts?)` / `addPmtiles(url, opts?)` | MVT / PMTiles 矢量瓦片 Canvas 栅格化；复用 `shared/mvt-style.ts` 的 MapLibre Style 表达式求值，`opts.layers` 白名单、`opts.styleUrl` 或 `opts.style` 指定样式，PMTiles 亦支持栅格瓦片转 Blob 图片；返回 `refreshStyle()` / `getState()` |
| `addWcs(url, coverage, opts?)` / `addOgcApiCoverages(url, coverage, opts?)` | WCS GetCoverage（GeoTIFF 首波段灰度 Canvas 渲染或 PNG/JPEG imageOverlay）与 OGC API Coverages rangeset |
| `addShapefile(zip, opts?)` / `addWkb(buffer, opts?)` | 动态加载 `shpjs` 解析 Shapefile zip；WKB 二进制解析；按 `params.crs` / `srsName` 自动归算到 EPSG:4326 |
| `addCustomSource(sourceDef, opts?)` | 自定义数据源路由 |
| `addServiceBatch(list, opts?)` | 按 `concurrency` 并发调度多项服务，返回 `succeeded / failed / total` |
| `addLayer(def)` | 按 `LayerDef.type` 统一路由，支持上述全部服务与 `ogc-api-tiles` / `ogc-api-maps` / `mvt` / `pmtiles` / `wcs` / `ogc-api-coverages` |
| `getServiceStatus(id)` | 返回 `'idle' \| 'loading' \| 'loaded' \| 'error'` |
| `refreshLayer(id)` | 触发瓦片 `redraw()` 或矢量重建，并发 `layer:refresh` |

### 5.3 图层管理

| API | 说明 |
|---|---|
| `getLayer(id)` / `getAllLayers()` / `getLayerTree()` | 查询图层记录与分组层级树 |
| `setLayerVisible(id, visible)` / `setLayerOpacity(id, opacity)` | 显隐与透明度（0–1） |
| `setLayerStyle(id, style)` / `setStyleByRule(id, ruleFn)` / `setLayerFilter(id, filter)` | 样式规则或表达式、`StyleRuleFn` 按要素动态求值；过滤接受函数或 `LayerFilterExpr`，过滤后重建 `L.geoJSON` |
| `setLayerZIndex(id, z)` / `sortLayers(order)` | 调整独立 pane 的 `z-index` 与排序 |
| `moveLayerUp` / `moveLayerDown` / `moveLayerToTop` / `moveLayerToBottom` | 单图层顺序操作 |
| `setLayerMinMaxZoom(id, min, max)` / `setLayerExtent(id, bounds)` | 缩放区间与范围限制；`minZoom/maxZoom` 对瓦片与矢量图层均生效，随 `zoomend` 自动挂载/卸载 |
| `lockLayer(id)` / `unlockLayer(id)` | 锁定标记，阻止通过页面壳变更样式 |
| `layerGroup(name, ids)` / `getLayerGroup(id)` | 图层编组；句柄支持 `setVisible / setOpacity / addLayer / removeLayer / layerIds` |
| `layerSwitch(config)` / `onLayerEvent(id, event, cb)` / `getLayerLegend(id)` | 互斥切换、图层事件订阅与图例读取 |
| `addVectorFeatures(layerId, features)` / `removeFeature(id, layerId?)` / `clearData(kind?)` | 要素增删改与批量清理 |
| `layerBlend(id, mode)` | 图层 pane 的 CSS `mix-blend-mode`，支持 16 种 W3C 模式 |
| `sprites.register(name, spec)` / `sprites.registerAll(map)` | 命名图标精灵注册表，支持内联 SVG / URL / 雪碧图切片；矢量样式通过 `iconImage: 'sprite://名称'` 引用，渲染为真实图标图层 |

### 5.4 对比编排

| API | 说明 |
|---|---|
| `swipeCompare(a, b, opts?)` | 对独立 pane 施加 `clip-path: inset(...)`，支持 `position` / `orientation: 'vertical' \| 'horizontal'` / `divider: false`；返回可拖动分隔线的 `SwipeController` |
| `stopSwipe()` | 停止卷帘并恢复裁剪 |
| `blinkCompare(a, b, interval?)` | 交替显隐两个图层，默认间隔 1000ms |
| `stopBlink()` | 停止闪烁并恢复可见性 |
| `addBookmark(name)` / `gotoBookmark(name)` | 视图书签保存与跳转 |
| `fullscreen()` / `printMap(opts?)` | 全屏与打印 |

### 5.5 视图、分析与导出

| API | 说明 |
|---|---|
| `getViewState()` / `getBounds()` / `getZoom()` | 返回 `{ center, zoom, scale, rotation: 0 }`、四至、整数缩放 |
| `flyTo(target, opts?)` / `fitBounds(bounds, padding?)` | 飞行定位与范围缩放 |
| `fitToLayer(id, opts?)` / `fitToLayers(ids, opts?)` | 按矢量数据范围或 `def.bounds` 定位 |
| `zoomBy(delta)` / `resetView()` / `setMinMaxZoom(min, max)` | 缩放与视图约束 |
| `locateMe(opts?)` | 浏览器定位并飞行到当前位置；不支持定位的环境抛 `CAPABILITY_UNSUPPORTED` |
| `measureDistance` / `measureArea` / `measureAngle` / `clearMeasurements()` | 点击采点、双击结束，回调 `onSuccess(text)` |
| `queryByPoint(lng, lat, opts?)` / `queryByBox(bounds, opts?)` | 点选与框选，发出 `selectchange` |
| `pickFeature(pixel, opts?)` | 按容器像素拾取最近矢量要素，`opts.hitTolerance` 控制容差 |
| `buffer(wkt, distance, opts?)` / `clip` / `intersect` / `union` / `difference` | 缓冲与布尔运算返回 GeoJSON；`distance` 默认米（`opts.units` 可改单位） |
| `queryByCircle(center, radius, opts?)` / `queryByPolygon(wkt, opts?)` / `nearestPoint(point, features, opts?)` | 空间查询与最近要素；半径与返回距离均默认米 |
| `exportImage(opts?)` / `exportPdf(opts?)` | Canvas + SVG 合成高 DPI PNG/JPEG/PDF |
| `serializeState()` / `restoreState(state)` | 视图状态快照与恢复 |
| `toGeoJSON(id)` / `toWkt(id)` / `toKml(id, opts?)` / `getFeaturesInExtent(bounds, opts?)` | 要素反导与范围检索 |

### 5.6 回调与事件

`on(event, cb)` / `off(event, cb)` 支持：`click`、`dblclick`、`rightclick`、`hover`、`moveend`、`zoomend`、`loadstart`、`loadend`、`error`、`featureclick`、`featurehover`、`popupclose`、`selectchange`、`swipechange`、`blinkchange`、`basemap:change`、`layer:change`、`layer:refresh`。

`featureclick` / `featurehover` 的载荷包含 `feature`、`layerId`、`geometryType`、`pixel`、`properties`。地图 `click` / `hover` 事件载荷为 `{ lngLat }`；如需容器像素，监听原生 `page.map.map.on('click', ev => ev.containerPoint)`。

### 5.7 数据上图与交互展示

| API | 说明 |
|---|---|
| `addGeoJSON(data, opts?)` / `addWkt(wkt, opts?)` | GeoJSON 对象/字符串与 WKT 文本 |
| `addKml(source, opts?)` / `addGpx(source, opts?)` | KML / GPX 文本或 URL |
| `addCsvWithCoords(csv, opts?)` / `addCoordList(coords, opts?)` / `addTopoJSON(data, opts?)` | 轻量化矢量输入 |
| `addLabel(wkt, text, opts?)` | 取几何首个坐标创建 `L.divIcon` 文字标注 |
| `addPopup(lngLat, html, opts?)` | Leaflet Popup，返回 `PopupHandle` |
| `hoverTooltip(opts?)` | 订阅 `featurehover`，支持 `{字段名}` 模板与 `formatter` |
| `addContextMenu(items, opts?)` | 右键菜单，菜单项使用 `{ label, onClick }` |
| `selectMode(mode, opts?)` | `none / single / multi / box`，`onChange` 返回 `SelectedFeature[]` |
| `draw(opts?)` / `drawTool(type?, opts?)` | 点/线/面/矩形/圆绘制，写回图层并触发 `onDraw` |
| `highlight(id, opts?)` | 按要素 `id` 或 `properties.id` 高亮，返回 `{ id, featureId, clear, remove }` |

### 5.8 WKT 投影与几何工具

`transformWkt(wkt, from, to)` 支持 EPSG:4326 / GCJ-02 / BD-09 / CGCS2000 的数据归算；`getWktBounds`、`getWktPoints`、`getWktArea`（球面面积，平方米）、`getWktLength`（球面长度，米）均为纯算法，直接由 `LeafletEngine` 暴露。

### 5.9 能力探测

`getCapabilities()` 返回 `LEAFLET_CAPABILITY_MATRIX`；`getCapabilityEntry(key)` 查询单项说明。仅 `rotateView` / `resetRotation`（Leaflet 固定正北）与 `add3dTiles` / `addI3s` / `addTerrain`（三维引擎专属）抛出 `CAPABILITY_UNSUPPORTED`。

### 5.10 要素编辑与吸附

| API | 说明 |
|---|---|
| `editFeature(id, opts?)` | 在独立 `wgs-edit-pane`（`z-index: 710`）拖拽顶点、整体平移、双击删点；`onGeometryChange` / `onComplete` 回调，`commit()` 经 `commitFeature()` 写回源图层，`cancel()` 还原 |
| `snapToFeature(opts?)` | 对矢量目标启用像素容差内的顶点与边吸附（`type: 'vertex,edge'`、`pixelTolerance`）；返回 `enable()` / `disable()` / `enabled()` / `remove()` |

### 5.11 专题图与大数据瓦片

| API | 说明 |
|---|---|
| `addHeatmap(points, opts?)` / `addCluster(points, opts?)` | 热力与点聚合，纯计算复用 `shared/thematic-core.ts` |
| `addChoropleth(geojson, valueField, opts?)` | 分级填色，图例 `shape` 为 `'fill'` / `'circle'` |
| `addGridStat(bounds, cellSize, data, opts?)` / `addHexbin(points, opts?)` | 网格统计与六边形聚合 |
| `addIsoline(gridData, opts?)` | 等值线，`opts.lineColor` / `opts.lineWidth` 控制样式 |
| `addMvt(url, style, opts?)` / `addPmtiles(url, opts?)` | 见 §5.2；MVT / MapLibre Style 表达式与 PMTiles 栅格瓦片统一 Canvas 栅格化 |

### 5.12 时间轴与时空

| API | 说明 |
|---|---|
| `createTimeline(opts?)` / `getTimeline()` / `setTimeline(tl)` | 创建虚拟时钟与底部播放控件（播放/暂停/滑杆/时间标签），支持帧数组与时间绑定 |
| `setLayerTimeBinding(id, binding)` / `bindTimelineToLayers(ids)` | 图层按时间显隐；时间轴句柄上的 `bindTimelineToLayers` 返回解绑函数 |
| `addTimeSeriesService(config)` / `addMovingFeature(track, opts?)` | 时序服务与移动要素 |
| `addTrajectoryPlayback(track, opts?)` | 按时间戳连续插值移动，轨迹线可选 `showTrackLine`，返回 `MovingFeatureHandle` |
| `exportTimelineFrames(opts?)` | 逐帧导出为 `Blob[]` |

### 5.13 视图历史、锁定、漫游与定位

| API | 说明 |
|---|---|
| `viewHistory()` | `back()` / `forward()` / `canBack()` / `canForward()` / `getHistory()`，栈上限 50 |
| `lockView(opts?)` / `unlockView()` | 禁用 dragging / keyboard / scrollWheelZoom / doubleClickZoom / touchZoom / boxZoom |
| `animateAlong(path, opts?)` | 16ms 插值沿路径平滑漫游，`duration` / `onEnd` |
| `showLocation(lng, lat, opts?)` / `setLocateStyle(style)` | 独立 `wgs-locate-pane`（`z-index: 720`）定位点与脉冲样式 |
| `getCurrentPosition(opts?)` / `trackLocation(opts?)` / `stopTracking()` / `followLocation(enabled, opts?)` | 浏览器定位、持续追踪与跟随 |
| `addressToCoord(address, opts?)` / `coordToAddress(lng, lat, opts?)` | 地理编码与逆地理编码，默认 Nominatim 兼容服务，可注入 `provider` 离线运行 |

### 5.14 地图编排与响应式

| API | 说明 |
|---|---|
| `overviewMap(opts?)` | 鹰眼（轻量 `L.Map` 克隆主图底图与瓦片定义），返回可 `destroy()` 的控件 |
| `insetMap(bounds, opts?)` / `magnifier(lng, lat, factor, opts?)` | 画中画与跟随光标的放大镜 |
| `multiPaneLayout(config)` / `syncMaps(maps, opts?)` | 多窗格布局与视图同步 |
| `differenceHighlight(geoA, geoB, opts?)` | 复用 `analyzeGeometryOp('difference', ...)` 高亮 A − B 差集，`result` 返回 GeoJSON |
| `responsiveLayout()` | 基于 `ResizeObserver` 的容器响应式重排 |

### 5.15 纹理贴图与动效

统一由 `EffectHandle` 管理生命周期，所有句柄支持 `stop()`，引擎提供 `pauseEffect(id)` / `resumeEffect(id)`：

`addImageOverlay` · `addPatternFill` · `addWktImage`（`WktImageHandle`）· `addWktImageTrack` · `addMarkerIcon` · `addSpriteAnimation` · `addVideoOverlay` · `addFlowLine` · `addPulsePoint` · `addFlyLine` · `addRadarScan` · `addWaterWave`。

---

## 6. WFS 详解

### 6.1 请求构造规则

`addWfs(url, typeName, opts)` 在浏览器端构造 `GetFeature` 请求，默认以当前视野 `getBounds()` 作为 `bbox`：

```ts
page.map.addWfs('https://gisserver.tianditu.gov.cn/TDTService/wfs', 'TDTService:LRDL', {
  id: 'pub-lrdl',
  name: '公开 WFS · 公路',
  version: '2.0.0',
  count: 40,
  bbox: [116.3, 39.8, 116.5, 40.0],
  style: { type: 'line', lineColor: '#dc2626', lineWidth: 2 },
});
```

天地图 WFS 2.0 的 `bbox` 需显式携带 `epsg:4326` 后缀，引擎对 `tianditu.gov.cn` 自动追加，也可通过 `opts.crs` 手动指定。`version: '1.1.0'` 时自动改用 `typeName`，响应 XML 由内置 GML3 解析器转为 GeoJSON（如 ArcGIS `SampleWorldCities` 的 `esri:Cities`）。返回图层记录，异步拉取失败时 `status = 'error'` 并发 `error` 事件，可通过 `getServiceStatus(id)` 查询。

### 6.2 失败与重试

WFS 请求受服务端 CORS 与限流策略约束。失败不抛出未捕获异常，需监听 `error` 事件或检查 `getServiceStatus`，确认服务可用后调用 `refreshLayer(id)` 重试。大范围数据请务必传 `bbox` 缩小请求范围。

### 6.3 事务写入

`wfsTransaction()` 暂未实现，调用抛 `CAPABILITY_UNSUPPORTED`；需要写入业务数据时建议走后端代理完成 WFS-T 事务。

---

## 7. WMTS Capabilities 详解

### 7.1 模板与 KVP 两种模式

`addWmts(url, layer, opts)` 按 URL 是否含 `{z}` / `{y}` 自动分流：

- 含占位符时按 `L.tileLayer` 模板加载，同时转换 `{0-7}` / `{a-c}` 子域。
- 不含占位符时组装 KVP `GetTile`：`service=WMTS&request=GetTile&version=1.0.0&layer=...&style=default&format=image/png&tilematrixset=EPSG:3857&tilematrix={z}&tilerow={y}&tilecol={x}`。

```ts
page.map.addWmts('/mock-ogc/wmts', 'mock:base', {
  id: 'wmts-base',
  params: { tileMatrixSet: 'EPSG:3857', format: 'image/png' },
});
```

### 7.2 Capabilities 自动发现

`getWmtsCapabilities(url)` 解析 WMTS 1.0.0 Capabilities XML，返回 `WmtsCapabilitiesInfo`（图层清单、样式、矩阵集、`WGS84BoundingBox` 与 `TileMatrix` 标识符映射）。`addWmtsFromCapabilities(url, layer, opts)` 优先使用 REST `ResourceURL` 模板，否则按矩阵集标识符生成 KVP `GetTile` URL：

```ts
const cap = await page.map.getWmtsCapabilities('https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml');
await page.map.addWmtsFromCapabilities(cap.url, 's2cloudless-2020_3857', { id: 'eox-wmts', capabilities: cap });
```

---

## 8. 卷帘对比详解

### 8.1 实现原理

Leaflet 的瓦片与矢量（含 `circleMarker` 点要素）都在 DOM 中按独立 pane 分层渲染，卷帘对 A 层施加 `inset(0 (100-position)% 0 0)`、对 B 层施加 `inset(0 0 0 position%)`（横向时上下对应），即 A 占左/上、B 占右/下，与可拖动分隔线同侧；容器叠加蓝色分隔线与 `labelA / labelB` 标签。Leaflet 默认 pane 尺寸为 0，引擎样式表将 `.leaflet-map-pane` 与自定义 pane 铺满视口，保证裁剪百分比按画布计算；与 WebGL 引擎不同，DOM 图层不共享深度缓冲，瓦片与 SVG 矢量都能直接参与卷帘。

### 8.2 控制器与事件

```ts
const ctrl = page.map.swipeCompare('pub-boua', 'pub-lrdl', {
  position: 50, orientation: 'vertical', labelA: '行政区划面 BOUA', labelB: '公路 LRDL',
});
ctrl.setPosition(30);
console.log(ctrl.getPosition());
page.map.on('swipechange', (e) => console.log('卷帘位置', e.position));
ctrl.stop(); // 或 page.map.stopSwipe()
```

拖动分隔线时实时更新裁剪区并发 `swipechange`；`divider: false` 可关闭分隔线。`blinkCompare(a, b, interval)` 则按固定周期交替切换两图层显隐，并发出 `blinkchange`。

### 8.3 工具条一键启用

页面壳内置 `swipe` / `blink` 工具，配合 `config.compare = { layerA: 'street', layerB: 'imagery', position: 50 }` 可直接从工具条启动卷帘。

---

## 9. 错误码与能力矩阵

### 9.1 错误码（`SdkError`）

| code | 含义 |
|---|---|
| `CONTAINER_NOT_FOUND` | 地图容器选择器或元素不存在 |
| `INVALID_CONFIG` | `config.engine` 不匹配、图层缺少 `url` 或参数非法 |
| `CAPABILITY_UNSUPPORTED` | 当前引擎未实现该能力 |
| `SERVICE_LOAD_FAILED` / `CORS_BLOCKED` | 服务请求失败或跨域拦截 |
| `TIMEOUT / INVALID_COORD / INVALID_STYLE / TOOL_NOT_REGISTERED / DISPOSED / UNKNOWN` | 预留标准错误码 |

`SdkError` 携带 `code / message / cause / context`。

### 9.2 Leaflet 引擎实现矩阵

完整矩阵见源码 `LEAFLET_CAPABILITY_MATRIX`，同时通过 `engine.getCapabilities()` 暴露。

矩阵共 31 项，除 3 项引擎模型限制外全部为 `supported: true`；`getCapabilities()` 可在运行时查询。

| 类别 | 已实现 | 未实现（调用抛 `CAPABILITY_UNSUPPORTED`） |
|---|---|---|
| 页面壳 | `createLeafletMapPage`、`updateConfig`、`registerTool`、`destroy`、9 方位工具条、鼠标经纬度、比例尺、图层面板、明暗主题、预设、自定义插槽 | — |
| 数据上图 | `addGeoJSON`、`addWkt`、`addKml`、`addGpx`、`addCsvWithCoords`、`addCoordList`、`addTopoJSON`、`addShapefile`、`addWkb`、`addVectorFeatures`、`removeFeature`、`clearData`、`addLabel` | — |
| 服务 | `addWms`、`addWmts`、`addWmtsFromCapabilities`、`getWmtsCapabilities`、`addXyz`、`addTms`、`addArcgisRest`、`addTileJson`、`addWfs`、`wfsTransaction`、`addOgcApiFeatures`、`addOgcApiTiles`、`addOgcApiMaps`、`addWcs`、`addOgcApiCoverages`、`addCsw`、`addWps`、`addServiceBatch`、`addLayer`、`getServiceStatus`、`refreshLayer`、`addCustomSource` | — |
| 图层 | `addLayer`、`removeLayer`、`getLayer`、`getAllLayers`、`getLayerTree`、显隐/透明度/样式/排序、`setStyleByRule`、`setLayerMinMaxZoom`、`setLayerExtent`、`lockLayer/unlockLayer`、`layerGroup`、`layerSwitch`、`layerBlend`、`onLayerEvent`、`getLayerLegend`、图层树嵌套与拖拽排序 | — |
| 编排 | `swipeCompare`、`stopSwipe`、`blinkCompare`、`stopBlink`、`overviewMap`、`insetMap`、`magnifier`、`multiPaneLayout`、`syncMaps`、`differenceHighlight`、`responsiveLayout`、`addBookmark`、`gotoBookmark`、`fullscreen`、`printMap` | — |
| 视图与定位 | `flyTo`、`fitBounds`、`fitToLayer(s)`、`zoomBy`、`resetView`、`setMinMaxZoom`、`locateMe`、`getViewState`、`getBounds`、`getZoom`、`viewHistory`、`lockView`/`unlockView`、`animateAlong`、`showLocation`、`setLocateStyle`、`trackLocation`、`followLocation`、`getCurrentPosition`、`addressToCoord`、`coordToAddress` | `rotateView`、`resetRotation`（引擎模型限制：固定正北） |
| 分析 | `measureDistance`、`measureArea`、`measureAngle`、`queryByPoint`、`queryByBox`、`buffer`、`clip`、`intersect`、`union`、`difference`、`queryByCircle`、`queryByPolygon`、`nearestPoint` | — |
| 交互 | `addPopup`、`hoverTooltip`、`addContextMenu`、`pickFeature`、`selectMode`、`draw`、`drawTool`、`highlight`、`editFeature`、`snapToFeature`、`featureclick` / `featurehover` / `selectchange` 事件 | — |
| WKT 工具 | `transformWkt`、`getWktBounds`、`getWktPoints`、`getWktArea`、`getWktLength` | — |
| 导出 | `exportImage`、`exportPdf`、`toGeoJSON`、`toWkt`、`toKml`、`getFeaturesInExtent`、`serializeState`、`restoreState`、`exportTimelineFrames` | — |
| 样式与效果 | `SimpleStyleSpec`、`LayerStyleSpec` 子集、表达式求值、16 种 CSS `mix-blend-mode`、`sprites` 图标精灵注册表与 `sprite://` 引用、`divIcon` 文字标注、12 类纹理与动效（`pauseEffect` / `resumeEffect`） | — |
| 专题图与大数据 | `addHeatmap`、`addCluster`、`addChoropleth`、`addGridStat`、`addHexbin`、`addIsoline`、`addMvt`、`addPmtiles` | — |
| 时间轴 | `createTimeline`、`setLayerTimeBinding`、`bindTimelineToLayers`、`addTimeSeriesService`、`addMovingFeature`、`addTrajectoryPlayback` | — |
| 三维与扩展 | `overlay:three-deck`（按需 `webgis-sdk/three`）、`overlay:echarts`（`addEchartsLayer` 地理坐标系联动）、`data:reproject`（按 `crs` / `srsName` 自动重投影） | `add3dTiles`、`addI3s`、`addTerrain`（引擎模型限制：三维引擎专属） |

数据坐标转换可在上图前调用 `webgis-sdk/core` 的 `transformCoord` 或在 WKT 工具中使用 `transformWkt`；EPSG:3857 与国内纠偏坐标在上述数据入口会按 `crs` / `srsName` 自动归算到 EPSG:4326。

---

## 10. 合规与生产提示

1. **密钥隔离**：天地图等服务的 key 由业务方运行时注入，禁止写入代码与仓库；建议配置 Referer 白名单，商用场景走后端代理。
2. **底图合规**：境内项目使用天地图等具备审图资质的合规底图，不得直连境外瓦片作为正式底图。
3. **坐标系**：Leaflet 视图基于 EPSG:3857 的 Web Mercator 瓦片方案，公开 API 一律接受 EPSG:4326 的 `[lng, lat]`；状态栏展示层支持 GCJ-02 / BD-09 / CGCS2000 转换。
4. **跨域与导出**：`exportImage` 绘制可见瓦片 DOM 到 Canvas，外域瓦片未开启 CORS 时会跳过该瓦片，不影响矢量与其余瓦片导出；矢量路径由 SVG 叠加合成。
5. **生命周期**：页面卸载务必调用 `page.destroy()`，停止卷帘与闪烁定时器并移除 DOM 监听。

---

## 11. 公开可调用服务清单（无需 key）

| 服务 | 地址 | 协议 | 说明 |
|---|---|---|---|
| 国家基础地理信息中心 · 天地图公开要素服务 | `https://gisserver.tianditu.gov.cn/TDTService/wfs` | OGC WFS 2.0.0 / GeoJSON | 无需 tk，浏览器可直接调用；含公路（LRDL）、行政区（BOUA）等 10 个图层；`bbox` 自动附 `epsg:4326` |
| EOX Satellite Mapping | `https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml` | OGC WMTS 1.0.0 | CORS 开放，Capabilities 自动发现与 REST 模板加载；仅本地联调，需遵守署名与非商业许可 |
| Esri SampleWorldCities | `https://sampleserver6.arcgisonline.com/arcgis/services/SampleWorldCities/MapServer/WMSServer` / `WFSServer` | WMS 1.3.0 + WFS 1.1.0 GML3.1.1 | 无需 key，演示 WMS 与 GML3 要素解析 |
| Esri World Street Map / World Imagery | `https://server.arcgisonline.com/ArcGIS/rest/services/World_*_Map/MapServer/tile/{z}/{y}/{x}` | XYZ 瓦片 | 无需 key，常用于底图与导出示例 |
| DEMO MapLibre Tiles | `https://demotiles.maplibre.org/tiles/{z}/{x}/{y}.pbf` | MVT | 可通过 `addMvt` 以 Canvas 栅格瓦片方式加载；按 MapLibre Style 表达式求值，无矢量要素拾取与独立要素样式 |
| 示例工程本地 mock OGC | `/mock-ogc/wfs`、`/mock-ogc/ogc`、`/mock-ogc/wmts`、`/mock-ogc/ogc/tiles/WebMercatorQuad/{z}/{y}/{x}` | WFS / OGC API / WMTS | 示例中心内置，零外部网络依赖 |

WFS 服务端有 WAF，调用务必带 `bbox` 控制范围；WMTS 底图（天地图 `vec_w` / `img_w`）全部需要 `tk`，不能内嵌有效密钥到前端代码。署名建议标注「数据来源：国家基础地理信息中心」。

---

## 12. 补充交互与能力说明

### 12.1 量测

`measureDistance` / `measureArea` / `measureAngle` 点击地图采点、双击结束，结果通过 `onSuccess(text)` 回调；`clearMeasurements()` 清除临时图形。距离与面积按球面大地线计算，角度为三点夹角。

### 12.2 弹窗与要素点击

监听 `featureclick` 可直接拿到 `e.lngLat`、`e.properties` 与 `e.pixel`：

```ts
page.map.on('featureclick', (e) => {
  page.map.addPopup(e.lngLat, '<b>' + e.properties.name + '</b>');
});
```

也可在 `MapPageConfig.popup` 中配置点击要素自动弹窗。

### 12.3 数据反导与状态序列化

`toGeoJSON(id)` 返回图层原始要素集合；`toWkt(id)` 将要素几何转为 WKT；`toKml(id)` 生成 KML 文本；`serializeState()` / `restoreState(state)` 往返保存中心点、缩放与范围。

### 12.4 混合模式与标注

DOM 图层通过 pane 的 `style.mixBlendMode` 支持 16 种 W3C Compositing and Blending Level 1 模式；`addLabel(wkt, text)` 以 `L.divIcon` 渲染文字，不依赖 WebGL 后处理。

### 12.5 交互绘制过程

`draw()` 在独立预览 pane（`z-index: 705`，`pointer-events: none`）上响应 `mousemove` 实时绘制草图与顶点：线与面随光标更新虚线 / 半透明填充，圆与矩形从起点到光标实时预览，第二次点击提交；线、面双击结束。`undo()` / `clear()` 同步重建结果图层，`toWkt()` 导出已绘要素 WKT。

### 12.6 测试覆盖

单元测试：`tests/leaflet-engine.test.ts`（工具、能力矩阵、图层、视图、事件、绘制与分析）、`tests/leaflet-catalog.test.ts`（示例中心与文档注册，校验 10 类 65 项完整注册）。端到端：`e2e/leaflet-engine.spec.ts` 覆盖全部 65 个 Leaflet 示例默认运行、页面壳层级与图层树、矢量表达式、属性过滤与混合模式、弹窗与测角、绘制实时过程、公开 WFS 卷帘、高 DPI 导出、空间分析、图标精灵与 ECharts 联动，以及 PMTiles Canvas 栅格瓦片、WCS/Coverages 覆盖层与 WFS-T 事务、专题图切换、顶点编辑提交、鹰眼/差异高亮、时间轴播放、定位与动效暂停清除等闭环断言。

### 12.7 Three.js / deck.gl 与 ECharts 联动

按需安装 `three` 与 `@deck.gl/*`，在入口引入一次 `webgis-sdk/three` 注册扩展类；Leaflet 引擎通过 `OverlayHost` 适配层提供视口尺寸、ENU 平面视图与 deck.gl `MapView` 视图状态，透明 WebGL 画布叠在 Leaflet 地图内容之上（z-index 450，低于弹窗 700 与控件 1000）。平移过程以地理锚点计算 CSS 位移跟随，缩放动画沿用 Leaflet 瓦片层同一套变换公式与缓动，全程零 WebGL / ECharts 重绘，在 `moveend / zoomend` 后各做一次精确重投影；交互期间自动暂停 deck.gl 属性过渡动画，deck.gl `MapView` 缩放换算为 `map.getZoom() - 1`（512px 瓦片基准，与 256px 的 Leaflet 像素尺度精确对齐），并默认按 CSS 像素渲染：

```ts
import 'webgis-sdk/three';
await map.initThreeScene({ transparent: true, autoSync: true });
await map.addThreePrimitive([116.397, 39.908, 0], { shape: 'box', size: 220, color: '#38bdf8' });
await map.initDeckLayer({ pointerEvents: 'none' });
// getSize 为像素半径，按需取值避免遮挡底图
await map.addScatterplotLayer([{ position: [116.397, 39.908] }], { getColor: [34, 197, 94, 225], getSize: 12 });
```

ECharts 联动由共享 `wgsGeo` 坐标系桥接实现（z-index 452），平移/缩放过程同样以 CSS 变换跟随、结束时单次重投影重绘；默认 `pointer-events: none` 保证地图可拖拽，仅在需要图表悬停提示时显式开启 `interactive: true`：

```ts
import * as echarts from 'echarts';
const layer = await map.addEchartsLayer(option, { echarts });
layer.setOption(nextOption);
map.removeEchartsLayer(layer.id);
```

`page.destroy()` 会一并释放 Three.js 场景、deck.gl 实例与 ECharts 图层。

---

## 13. 数据解析、空间分析与图层能力

`shared/data-parsers` 与 `shared/wkt-parser` 统一解析 CSV、坐标数组、TopoJSON、KML、GPX 与 WKT；`shared/geometry-analysis` 提供缓冲、裁剪、交集、并集、差集、圆选、多边形查询与最近要素。每个图层独立 pane 挂载，`z-index` 安全映射到 `1–699`：

```ts
page.map.addGeoJSON(fc, { id: 'spots', name: '监测点', style: styleFn });
page.map.setLayerFilter('spots', ['>', ['get', 'pop'], 80]);
page.map.layerGroup('业务分组', ['spots', 'route']);
page.map.layerBlend('zone', 'multiply');
const buf = page.map.buffer('POINT(116.397 39.908)', 500);
```

---

## 14. 导出、编排与视图能力

`exportImage` 将可见瓦片 DOM 绘制到 Canvas，再把可见矢量路径生成 SVG 叠加，支持 `scale` 与 `dpi` 倍率（上限 4x），输出 PNG / JPEG；`exportPdf` 基于 JPEG 封装 PDF。卷帘与闪烁基于独立 pane 的 `clip-path` 与显隐切换；视图控制提供 `flyTo`、`fitBounds`、`fitToLayer(s)`、`zoomBy`、`resetView`、`setMinMaxZoom`、`locateMe` 与书签。

---

## 15. Demo 入口与示例清单

示例中心选择「Leaflet 2D 引擎」，共 65 项，按页面壳、数据、分析、图层、编排、视图导出、服务、效果、扩展与 ECharts 联动 10 类组织，运行页通过 `loadLeaflet()` 按需加载引擎分包：

| 分类 | 示例 ID |
|---|---|
| 快速入门 · 页面壳 | `leaflet-page-shell`、`leaflet-page-blank`、`leaflet-page-toolbar`、`leaflet-page-statusbar`、`leaflet-page-theme`、`leaflet-page-update`、`leaflet-page-custom-tool`、`leaflet-shell-slots` |
| 数据解析与上图 | `leaflet-data-vector`、`leaflet-data-csv-topo`、`leaflet-data-kml-gpx`、`leaflet-data-label-highlight`、`leaflet-data-pick`、`leaflet-data-wkb`、`leaflet-data-geojson-properties` |
| 空间分析与 WKT 工具 | `leaflet-analysis`、`leaflet-wkt-utils`、`leaflet-analysis-spatial`、`leaflet-thematic-classify`、`leaflet-analysis-nearest`、`leaflet-analysis-boolean`、`leaflet-thematic-suite` |
| 图层操作 | `leaflet-layer-ops`、`leaflet-layer-group`、`leaflet-layer-order`、`leaflet-layer-legend-control` |
| 地图编排 | `leaflet-compare`、`leaflet-compare-swipe`、`leaflet-layout-diff`、`leaflet-layout-panes`、`leaflet-layout-inset`、`leaflet-composition-suite` |
| 视图 · 导出 | `leaflet-export`、`leaflet-view-locate`、`leaflet-popup-measure`、`leaflet-frames-export`、`leaflet-trajectory`、`leaflet-timeline-filter`、`leaflet-map-composer`、`leaflet-view-history`、`leaflet-timeline-suite`、`leaflet-view-location` |
| OGC 与公开服务 | `leaflet-services`、`leaflet-service-wfs`、`leaflet-service-ogc`、`leaflet-service-public-wfs`、`leaflet-service-eox-wmts`、`leaflet-service-arcgis`、`leaflet-service-ogc-batch`、`leaflet-service-wms-xyz`、`leaflet-service-mvt-pmtiles`、`leaflet-service-wcs-coverages` |
| 混合与标注效果 | `leaflet-effects-blend`、`leaflet-effects-sprite`、`leaflet-effects-animation`、`leaflet-wkt-quickview`、`leaflet-effects-suite` |
| 交互与扩展 | `leaflet-interaction`、`leaflet-select-context`、`leaflet-draw-marker`、`leaflet-overlay-three-deck`、`leaflet-edit-snap` |
| ECharts 联动 | `leaflet-echarts-scatter`、`leaflet-echarts-lines`、`leaflet-echarts-custom` |

入口示例：`example.html?engine=leaflet&demo=leaflet-page-shell`、`example.html?engine=leaflet&demo=leaflet-compare`、`example.html?engine=leaflet&demo=leaflet-draw-marker`。
