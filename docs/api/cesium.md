# WebGIS SDK API · Cesium 三维引擎

入口 `webgis-sdk/cesium`，宿主另装 `cesium`。这份文档从安装、配置一直写到页面壳、图层、分析、动效和导出，照着往下看就能把三维地图跑起来，不需要先读别的引擎文档。

---

## 1. 结构

```
┌────────────────────────────────────────────────────────────────────┐
│ 业务代码  createCesiumMapPage(container, config, options?)        │
├──────────────────────────────┬──────────────────────────────────────┤
│ shell/*  页面壳              │ MapPage.map（CesiumEngine）         │
│ 工具条/状态栏/图层面板/主题  │ viewer、cesium 原生逃生舱           │
├──────────────────────────────┴──────────────────────────────────────┤
│ core/*、shared/*  类型、样式求值、几何/地形/专题图纯算法          │
├────────────────────────────────────────────────────────────────────┤
│ engines/cesium  CesiumEngine（Viewer + 图层 + 交互 + 动效）       │
└────────────────────────────────────────────────────────────────────┘
```

几个设计上的约定，用之前先知道：

- `cesium` 是 optional peerDependency。只装 `webgis-sdk` 时不会拉进 Cesium，只有导入 `webgis-sdk/cesium` 才加载三维代码。
- 页面壳（`shell/*`）、类型（`types/*`）和纯算法（`core/*`、`shared/*`）不依赖 Cesium；三维渲染代码集中在 `engines/cesium`。
- `createCesiumMapPage` 返回 `MapPage`，`page.map` 是统一的 `MapEngineApi`。需要直接用 Cesium API 时取 `page.map.viewer`（`Cesium.Viewer`）和 `page.map.cesium`（命名空间）。
- 销毁时调用 `page.destroy()`，会停掉对比、动效和定时器并销毁 `Viewer`，避免 WebGL 上下文泄漏。

---

## 2. 快速开始

```bash
npm i webgis-sdk cesium
```

Cesium 需要 `Assets / Widgets / Workers / ThirdParty` 静态资源。两种给法：

```ts
// 方式一：在宿主入口设置全局变量
window.CESIUM_BASE_URL = '/cesium/';

// 方式二：随引擎选项传入，效果相同
const page = createCesiumMapPage('#map', config, { cesiumBaseUrl: '/cesium/' });
```

静态文件可由 `vite-plugin-cesium` 提供，也可像示例工程那样用 `demo/vite-cesium-assets.ts` 的插件从 `node_modules/cesium/Build/Cesium` 映射到 `/cesium/`。用到 Cesium Ion 资源时再传 `ionToken`。

### 2.1 一份配置生成完整页面

```ts
import { createCesiumMapPage } from 'webgis-sdk/cesium';

const page = createCesiumMapPage('#map-root', {
  engine: 'cesium',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
  toolbar: {
    position: 'top-right',
    orientation: 'vertical',
    grouped: true,
    items: ['zoom-in', 'zoom-out', 'locate', '-', 'measure-distance', 'measure-area', 'fullscreen'],
  },
  statusbar: {
    position: 'bottom-left',
    items: ['cursor-coord', 'zoom', 'crs'],
    cursorCoord: { format: 'dms', precision: 3, crs: 'EPSG:4326' },
  },
  layers: [
    { id: 'buildings', name: '三维建筑', type: '3d-tiles', url: '/mock-ogc/3dtiles/tileset.json' },
  ],
});

await page.map.lineOfSight([116.36, 39.89], [116.43, 39.92]);
```

### 2.2 零配置最小页面

```ts
createCesiumMapPage('#map-root', { engine: 'cesium', preset: 'blank' });
```

### 2.3 运行时改工具条与坐标格式

```ts
page.updateConfig({
  toolbar: { position: 'left', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'reset-view'] },
  statusbar: { cursorCoord: { format: 'utm', crs: 'GCJ-02', precision: 2 } },
});
```

### 2.4 注册自定义工具

```ts
import { registerTool } from 'webgis-sdk/cesium';

registerTool({
  id: 'back-to-beijing',
  label: '回到北京',
  tooltip: '回到初始视角',
  onActivate: (page) => page.map.flyTo([116.397, 39.908], { zoom: 11 }),
});
// 之后可直接放进 toolbar.items
```

### 2.5 直接用原生 Viewer

```ts
const { viewer, cesium } = page.map;
viewer.scene.globe.depthTestAgainstTerrain = true;
viewer.scene.postProcessStages.fxaa.enabled = true;
console.log(cesium.VERSION);
```

引擎默认关闭 `globe.depthTestAgainstTerrain`，贴地 `height = 0` 的点线面不会被椭球深度缓冲裁成碎片。需要严格地形遮挡的分析场景，可按上面的方式自行打开。

---

## 3. 配置参考

### 3.1 MapPageConfig

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `engine` | `'cesium'` | 必填 | 选择三维引擎 |
| `preset` | `'blank' \| 'standard' \| 'analysis' \| 'dashboard'` | `'standard'` | 预设工具条、状态栏和面板 |
| `view` | `ViewConfig` | 北京 `[116.397, 39.908]` / zoom 11 | `center / zoom / bounds / minZoom / maxZoom`；相机基于 WGS84 椭球，`zoom` 换算为相机高度 |
| `basemap` | `BasemapConfig` | 天地图矢量 + 注记 | 底图选项与左上角切换器；`options[].def` 为 `LayerDef` |
| `layers` | `LayerDef[]` | — | 初始图层，支持影像、3D Tiles、I3S、地形与各类矢量数据 |
| `autoFit` | `boolean \| AutoFitOptions` | `true` | 矢量与 3D Tiles 加载完成后是否自动定位到数据范围 |
| `compare` | `CompareConfig` | — | 卷帘/闪烁默认图层对 `{ layerA, layerB, position }` |
| `toolbar` | `ToolbarConfig \| ToolbarConfig[]` | 按预设 | 支持多条工具条、9 方位、分组、收起 |
| `statusbar` | `StatusbarConfig` | 按预设 | 鼠标经纬度、缩放、CRS、图层数、时钟 |
| `panels` | `PanelsConfig` | 按预设 | `layers / legend / timeline / attrs` 面板停靠与初始展开 |
| `popup` | `PopupConfig` | — | 点击矢量要素时的属性弹窗 |
| `ui` | `UiConfig` | `{ theme: 'auto' }` | `light / dark / auto`、主题变量覆盖、自定义插槽与样式 |
| `callbacks` | `MapPageCallbacks` | — | `onReady / onToolActive / onCoordChange` |

### 3.2 CesiumEngineOptions

作为 `createCesiumMapPage` 的第三个参数传入。

| 字段 | 类型 | 说明 |
|---|---|---|
| `cesiumBaseUrl` | `string` | Cesium 静态资源根路径，等价于 `window.CESIUM_BASE_URL` |
| `ionToken` | `string` | 写入 `Cesium.Ion.defaultAccessToken` |
| `terrain` | `boolean \| { url, headers }` | 默认椭球地形；传 `url` 时异步加载 `CesiumTerrainProvider`，失败保留椭球 |
| `viewerOptions` | `Record<string, unknown>` | 透传给 `new Cesium.Viewer()`，可覆盖默认关闭的控件 |
| `cameraHeight` | `number` | 初始相机高度（米），优先于 `view.zoom` |

### 3.3 ToolbarConfig

| 字段 | 类型 | 说明 |
|---|---|---|
| `position` | `'top-left' \| 'top-center' \| 'top-right' \| 'left' \| 'right' \| 'bottom-left' \| 'bottom-center' \| 'bottom-right'` | 停靠方位 |
| `orientation` | `'horizontal' \| 'vertical'` | 排列方向 |
| `grouped` | `boolean` | 按内置分组插入分隔线 |
| `collapsed` | `boolean` | 收起为汉堡按钮 |
| `items` | `(BuiltinToolId \| CustomToolDef \| '-')[]` | `'-'` 为手动分隔线 |

可用内置工具：`zoom-in, zoom-out, reset-view, locate, measure-distance, measure-area, measure-angle, query-point, query-box, swipe, blink, draw, layer-switch, bookmark, timeline, export-image, export-pdf, print, fullscreen`。

### 3.4 CursorCoordConfig

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `format` | `'decimal' \| 'dms' \| 'utm'` | `'decimal'` | 十进制度 / 度分秒 / UTM |
| `precision` | `number` | `6` | 小数位 |
| `crs` | `'EPSG:4326' \| 'GCJ-02' \| 'BD-09' \| 'CGCS2000'` | `'EPSG:4326'` | 展示坐标系 |
| `showLabel` / `prefix` / `placeholder` | `boolean` / `string` / `string` | — | 标签与鼠标移出时的提示 |

### 3.5 LayerDef

```ts
interface LayerDef {
  id?: string;
  name?: string;
  type: 'wms' | 'wmts' | 'wfs' | 'xyz' | 'tms' | 'pmtiles' | 'tilejson'
      | 'geojson' | 'wkt' | 'wkb' | 'kml' | 'gpx' | 'csv' | 'topojson'
      | 'mvt' | 'arcgis-rest' | 'ogc-api-features' | 'ogc-api-tiles'
      | 'ogc-api-maps' | 'ogc-api-coverages'
      | '3d-tiles' | 'i3s' | 'terrain' | 'custom';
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
  autoFit?: boolean | AutoFitOptions;
  legend?: LegendItem[];
  metadata?: Record<string, unknown>;
}
```

常用的 `params` 字段：

| 图层类型 | 参数 |
|---|---|
| `3d-tiles` | `maximumScreenSpaceError`（默认 16） |
| `terrain` | `headers`（鉴权请求头） |
| 矢量数据 | `extrudedHeight`（拉伸高度，米）、`clampToGround`（默认 `true`） |
| `wms` / `wmts` | `layers` / `layer`、`style`、`format`、`matrixSet`、`tk`、`headers`；WMS 参数大小写不敏感 |
| `wfs` | `typeName`、`version`、`outputFormat`、`strategy`、`count` / `maxFeatures`、`bbox`、`srsName`、`cqlFilter`、`headers` |
| `mvt` / `pmtiles` | `style`（Style URL 或 Style 对象）、`layers`（图层白名单）、`headers` |

### 3.6 底图切换与天地图 key

默认优先在线天地图矢量（带中文注记），左上角切换器提供：矢量、影像、地形、纯净影像、离线经纬网。key 按以下顺序查找：

1. `config.basemap.key`
2. `window.__WEBGIS_TIANDITU_KEY__`
3. URL 参数 `?tk=`
4. 页面右上角输入框，保存到 `localStorage['webgis-sdk:tianditu-key']`

没填 key 时降级到内置离线经纬网，并在界面提示填写。key 不要写进源码或构建产物。

```ts
createCesiumMapPage('#map', {
  engine: 'cesium',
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

矢量样式先由 `StyleResolver` 归一化成 `LayerStyleSpec`，再映射到 Cesium Entity 的 `material / outline / pointSize / width / extrudedHeight` 等属性。这样同一份样式配置可以复用在要素上图、图层更新和专题图上。

### 4.1 简写版

```ts
{
  type: 'circle' | 'line' | 'fill' | 'symbol' | 'heatmap' | 'raster' | 'fill-extrusion',
  circleRadius, circleColor, circleStrokeColor, circleStrokeWidth,
  fillColor, fillOutlineColor, lineColor, lineWidth, lineDasharray,
  textField, textColor, textSize, textHaloColor, textHaloWidth, textOffset,
  iconImage, iconSize, opacity,
}
```

### 4.2 完整版与表达式

字段值可以是常量，也可以是表达式或函数：

```ts
const style: StyleRuleFn = (feature) => ({
  type: 'circle',
  circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 0, 6, 100, 15],
  circleColor: ['case', ['>', ['get', 'pop'], 80], '#dc2626', '#2563eb'],
  textField: ['get', 'name'],
});
page.map.setStyleByRule('city-points', style);
```

支持的算子：`get / has / zoom / literal / case / match / interpolate / step / coalesce / concat / to-number / to-string / + - * / / == != > >= < <= / ! / and / or`。

3D Tiles 使用的是 Cesium 自己的 `Cesium3DTileStyle`，通过 `setTilesetStyle` 传入，不走上面的矢量样式通道：

```ts
page.map.setTilesetStyle('buildings', {
  color: {
    conditions: [
      ['${Height} > 100', 'color("#ff6b35")'],
      ['true', 'color("#4ea8de")'],
    ],
  },
});
```

---

## 5. 核心 API 参考

### 5.1 页面级

| API | 返回 | 说明 |
|---|---|---|
| `createCesiumMapPage(container, config, options?)` | `MapPage` | 创建页面；`container` 支持选择器或 `HTMLElement` |
| `page.updateConfig(patch)` | `void` | 动态更新工具条、状态栏、面板、主题、视图、追加图层 |
| `page.getTool(toolId)` | `ToolInstance \| undefined` | 获取工具实例，可 `activate / setDisabled / setActive` |
| `page.on(event, cb)` / `page.off(event, cb)` | `void` | 全局事件订阅与退订 |
| `page.destroy()` | `void` | 停止对比与动效，销毁页面壳和 Cesium `Viewer` |
| `registerTool(toolDef)` | `void` | 注册自定义工具 |
| `page.map.getCapabilities()` | `CesiumCapabilityMatrix` | 查询当前引擎能力矩阵与说明 |

`MapPage` 结构：`{ id, map, shell, updateConfig, getTool, on, off, destroy }`。

### 5.2 服务与图层加载

| API | 返回 | 说明 |
|---|---|---|
| `addLayer(def)` | `CesiumLayerRecord` | 按 `def.type` 路由的统一入口 |
| `addWms(url, params, opts?)` | `CesiumLayerRecord` | WMS 瓦片服务 |
| `addWmts(url, layer, opts?)` | `CesiumLayerRecord` | WMTS，默认拉取 Capabilities 升级瓦片规则 |
| `getWmtsCapabilities(url, opts?)` | `Promise<WmtsCapabilitiesInfo>` | 拉取并解析 Capabilities（按 URL 缓存） |
| `addWmtsFromCapabilities(url, layer, opts?)` | `CesiumLayerRecord` | 基于已解析 Capabilities 同步构建 |
| `addWfs(url, typeName, opts?)` | `CesiumLayerRecord` | WFS GetFeature，见 §6 |
| `wfsTransaction(layerId, changes)` | `Promise<WfsTransactionResult>` | WFS-T 事务写入 |
| `addXyz(url, opts?)` | `CesiumLayerRecord` | 通用 XYZ 瓦片 |
| `addTms(url, opts?)` | `CesiumLayerRecord` | TMS 瓦片，自动翻转 Y 轴编号 |
| `addArcgisRest(url, opts?)` | `CesiumLayerRecord` | ArcGIS REST 影像或要素服务 |
| `addTileJson(url, opts?)` | `CesiumLayerRecord` | 先读 TileJSON 元数据再配置瓦片与缩放范围 |
| `addMvt(url, style, opts?)` | `Promise<CesiumLayerRecord>` | MVT 矢量瓦片或 `.pmtiles` 归档 + Style，Canvas 栅格化显示 |
| `addPmtiles(url, opts?)` | `Promise<CesiumLayerRecord>` | PMTiles 归档（MVT 或 PNG/JPEG/WebP 瓦片） |
| `add3dTiles(url, opts?)` | `CesiumLayerRecord` | `Cesium3DTileset.fromUrl`，支持裁剪、压平、淹没 |
| `addI3s(url, opts?)` | `CesiumLayerRecord` | `I3SDataProvider.fromUrl` |
| `addTerrain(url, opts?)` | `CesiumLayerRecord` | `CesiumTerrainProvider.fromUrl`，替换当前地形 |
| `add4490Imagery(url, opts?)` | `{ id, remove() }` | 4490 地理瓦片 / TMS 编号规则影像，见 §15.5 |
| `addGeoJSON(data, opts?)` | `CesiumLayerRecord` | GeoJSON 矢量图层 |
| `addWkt(wkt, opts?)` | `CesiumLayerRecord` | WKT 单要素 |
| `addOgcApiFeatures(url, collection, opts?)` | `CesiumLayerRecord` | OGC API Features |
| `addServiceBatch(list, opts?)` | `Promise<ServiceBatchResult>` | 批量加载，可设并发与容错 |

`CesiumLayerRecord` 主要字段：`id / name / type / kind / visible / opacity / zIndex / status / error / imagery / tileset / i3s / dataSource / entities / legend / bounds`。`status` 为 `'pending' | 'ready' | 'error'`。

`addMvt` 与 `addPmtiles` 是异步的：等样式和归档头解析完、Provider 就绪后 resolve；失败抛 `SERVICE_LOAD_FAILED`。其余快捷方法同步返回句柄，数据加载通过 `layer:change` 事件通知。

### 5.3 图层管理

| API | 返回 | 说明 |
|---|---|---|
| `removeLayer(id)` | `boolean` | 移除图层，同时清理关联的淹没水位面 |
| `getLayer(id)` | `CesiumLayerRecord \| undefined` | 按 id 取图层记录 |
| `getAllLayers()` | `CesiumLayerRecord[]` | 取全部图层记录 |
| `getLayerTree()` | `LayerTreeNode[]` | 图层树 `{ id, name, visible, opacity, isGroup?, children? }` |
| `getLayerGroup(id)` | `LayerGroupHandle \| undefined` | 按组 id 取图层组句柄 |
| `layerGroup(name, ids)` | `LayerGroupHandle` | 创建图层组，返回 `{ id, name, layerIds, setVisible, setOpacity, addLayer, removeLayer, remove }` |
| `setLayerVisible(id, visible)` | `void` | 显隐 |
| `setLayerOpacity(id, opacity)` | `void` | 透明度 0–1，影像层写入 `ImageryLayer.alpha` |
| `setLayerStyle(id, style)` | `void` | 更新矢量图层样式 |
| `setFeatureStyle(layerId, featureId, style)` | `void` | 单要素样式覆盖，`style = null` 撤销 |
| `setStyleByRule(layerId, ruleFn)` | `void` | 规则化样式 |
| `setLayerFilter(id, filterExpr)` | `void` | 属性过滤，支持表达式或谓词函数，`null` 清除 |
| `setLayerMinMaxZoom(id, min, max)` | `void` | 按相机高度近似限制图层可见级别 |
| `setLayerExtent(id, bounds)` | `void` | 影像层用 `rectangle` 限定范围，矢量按要素可见性过滤，`null` 清除 |
| `setLayerZIndex(id, zIndex)` | `void` | 直接设置层级 |
| `sortLayers(order)` | `void` | 按 id 数组排序 |
| `moveLayerUp(id)` / `moveLayerDown(id)` | `void` | 上移/下移一层 |
| `moveLayerToTop(id)` / `moveLayerToBottom(id)` | `void` | 置顶/置底 |
| `lockLayer(id)` / `unlockLayer(id)` | `void` | 锁定后禁止显隐、透明度、样式、排序和移除变更 |
| `layerSwitch(config)` | `LayerSwitchController` | 底图切换器 `{ active, setActive, getActive, getOptions, destroy }` |
| `switchBasemap(option)` | `void` | 切换底图 |
| `refreshLayer(id)` | `void` | 重新加载 WFS 等按需服务 |
| `getServiceStatus(id)` | `ServiceStatus` | `'idle' \| 'loading' \| 'loaded' \| 'error'` |
| `onLayerEvent(id, event, cb)` | `() => void` | 图层级事件，返回退订函数 |
| `getLayerLegend(id)` | `LegendItem[]` | 图例 `{ label, color, shape, range?, note? }` |

### 5.4 对比编排

| API | 返回 | 说明 |
|---|---|---|
| `swipeCompare(layerA, layerB, opts?)` | `SwipeController` | 影像卷帘，见 §8 |
| `stopSwipe()` | `void` | 退出卷帘并恢复原显隐与分割配置 |
| `blinkCompare(layerA, layerB, interval?)` | `BlinkController` | 闪烁对比，默认 1000ms |
| `stopBlink()` | `void` | 停止闪烁 |
| `overviewMap(opts?)` | `HTMLElement \| null` | 辅助 `Viewer` 鹰眼，蓝框指示当前视野 |
| `insetMap(bounds, opts?)` | `InsetMapHandle` | 画中画 |
| `magnifier(lng, lat, factor, opts?)` | `MagnifierHandle` | 圆形放大镜 |
| `multiPaneLayout(config)` | `MultiPaneHandle` | 多窗格与相机联动 |
| `syncMaps(maps, opts?)` | `SyncMapsHandle` | 多个 `Viewer` 相机同步 |
| `differenceHighlight(geoA, geoB, opts?)` | `DifferenceHighlightHandle` | 计算 A−B 差集并红色高亮上图 |
| `responsiveLayout()` | `{ stop() }` | `ResizeObserver` 驱动 `viewer.resize()` |
| `addBookmark(name)` / `gotoBookmark(name)` | `void` / `boolean` | 保存/跳转相机位姿书签 |
| `fullscreen()` | `void` | 地图容器全屏切换 |

辅助 `Viewer`（鹰眼、画中画、放大镜、多窗格）每个都占一个 WebGL 上下文，浏览器常见上限 8–16 个，别一次开太多。

### 5.5 视图、分析与导出

**相机与量测**

| API | 返回 | 说明 |
|---|---|---|
| `flyTo(target, opts?)` | `Promise<boolean>` | 飞到 `LngLat` 或 `Bounds`，支持 `zoom / height / duration / heading / pitch` |
| `fitBounds(bounds, padding?)` | `void` | 适配经纬度范围 |
| `fitToLayer(id, opts?)` | `boolean` | 缩放到图层数据范围（影像 `rectangle`、矢量实体、3D Tiles boundingSphere） |
| `fitToLayers(ids, opts?)` | `boolean` | 缩放到多个图层的合并范围 |
| `zoomBy(delta)` | `void` | 相对缩放 |
| `setMinMaxZoom(min, max)` | `void` | 缩放范围约束 |
| `rotateView(angle, opts?)` | `void` | 设置航向角（度） |
| `resetRotation(opts?)` | `void` | 航向归零 |
| `getViewState()` | `{ center, zoom, scale, rotation? }` | 状态栏数据源 |
| `getBounds()` | `Bounds` | 当前视锥与地表交区域的外接矩形 |
| `getCameraState()` | `CesiumCameraState` | `{ center, height, heading, pitch, roll }` |
| `locateMe(opts?)` | `Promise<LngLat>` | 浏览器定位并飞行 |
| `measureDistance(opts?)` | `{ destroy() }` | 椭球大地线测距，实时橡皮筋预览 |
| `measureArea(opts?)` | `{ destroy() }` | 球面多边形测面，青色面 + 黄色描边 + 质心标签 |
| `measureAngle(opts?)` | `void` | 方位角量测；传 `{ mode: 'interior' }` 改为三点夹角 |
| `clearMeasurements()` | `void` | 清除全部量测结果 |

**空间与地形分析**

| API | 返回 | 说明 |
|---|---|---|
| `queryByPoint(lng, lat)` / `queryByBox(bounds)` | `unknown[]` | 矢量要素查询 |
| `buffer(wkt, distance, opts?)` | `GeoJsonFeatureCollection` | 缓冲区，`distance` 默认米，`opts.units` 可改单位 |
| `queryByCircle(center, radius, opts?)` | `unknown[]` | 圆选查询 |
| `queryByPolygon(wkt, opts?)` | `unknown[]` | 多边形查询 |
| `clip(a, clipRegion, opts?)` | `GeoJsonFeatureCollection` | 几何裁剪 |
| `intersect(a, b, opts?)` / `union(a, b, opts?)` / `difference(a, b, opts?)` | `GeoJsonFeatureCollection` | 布尔运算 |
| `nearestPoint(point, features, opts?)` | `NearestPointResult \| null` | 最近要素 |
| `setElevationProvider(sampler)` | `void` | 注入业务 DEM，`null` 恢复场景高程采样 |
| `lineOfSight(from, to, opts?)` | `Promise<LineOfSightResult>` | 通视；`opts.observerHeight` 默认 2m、`targetHeight`、`earthCurvature`、`samples` |
| `profile(wkt, opts?)` | `Promise<ProfileResult>` | 地形剖面，返回 `points / lengthMeters / minElevation / maxElevation / totalGain / totalLoss` |
| `floodSimulate(wkt, height, opts?)` | `Promise<FloodResult>` | 淹没模拟，`height` 为水位（米） |
| `slopeAspect(wkt, opts?)` | `Promise<SlopeAspectResult>` | 坡度坡向，Horn 3×3 差分 |
| `skyline(lng, lat, opts?)` | `Promise<SkylineResult>` | 天际线分析，返回各方位最大仰角 |
| `viewshed(origin, opts?)` | `ViewshedResult` | 可视域栅格与最大可视边界，见 §13 |
| `cutFillVolume(bounds, opts)` | `CutFillVolumeResult` | 设计高程面与地形的挖填方积分，见 §13 |
| `addTerrainMesh(id, meshDef)` | `TerrainMeshHandle` | 叠加自定义地形分析网格 |
| `removeAnalysisMesh(id)` | `boolean` | 按 id 移除分析网格 |

**3D Tiles 与地形操作**

| API | 返回 | 说明 |
|---|---|---|
| `setClippingPlanes(opts)` | `number` | ENU 局部裁剪面，返回生效层数 |
| `clearClippingPlanes(layerId?)` | `number` | 清除裁剪面，返回清除层数 |
| `setTilesetStyle(layerId, style)` | `boolean` | 设置 `Cesium3DTileStyle` |
| `flatten3dTiles(opts)` | `boolean` | 在指定区域压平 3D Tiles |
| `resetTilesetGeometry(layerId?)` | `void` | 恢复模型原始几何与地形夸张系数 |
| `tilesetFlood(layerId, height, bounds?)` | `number` | 按高程水平裁切 3D Tiles 并绘制水面 |
| `clearFlood(layerId?)` | `number` | 清除淹没水面 |
| `terrainExaggeration(factor)` | `void` | 地形夸张系数，范围 0.1–20 |

**导出与状态**

| API | 返回 | 说明 |
|---|---|---|
| `exportImage(opts?)` | `Promise<Blob>` | 导出 PNG/JPEG，支持 `scale` / `resolutionScale` / `dpi` 高倍率出图并在取帧后恢复；跨域瓦片需 CORS 或代理 |
| `exportPdf(opts?)` | `Promise<Blob>` | 单页 PDF 1.4，零重型依赖 |
| `printMap(opts?)` | `void` | 打开新窗口打印当前帧 |
| `toGeoJSON(layerId)` | `Record<string, unknown>` | 反导矢量图层为 FeatureCollection |
| `toWkt(id)` | `string \| string[] \| null` | 按要素 id 或图层 id 导出 WKT |
| `toKml(layerId, opts?)` | `string` | 导出 KML |
| `getFeaturesInExtent(bounds, opts?)` | `unknown[]` | 取范围内要素，`opts.layerIds` 可限定图层 |
| `serializeState()` | `MapStateSnapshot` | 导出相机位姿与图层显隐/透明度/层级 |
| `restoreState(state)` | `void` | 恢复快照，忽略已删除图层 |

DEM 注入示例：

```ts
page.map.setElevationProvider({
  async sample(lng, lat) {
    return await fetch(`/api/dem?lng=${lng}&lat=${lat}`).then((r) => r.json());
  },
});
const flood = await page.map.floodSimulate(areaWkt, 360, { addToMap: true, cols: 40, rows: 40 });
console.log(flood.floodedAreaM2, flood.legend);
```

顶层也导出 `createSyntheticElevation`、`createTerrariumElevation`、`createRasterElevation`，以及 `computeProfile / computeLineOfSight / computeFloodSimulate / computeSlopeAspect / computeSkyline` 五个纯函数。

### 5.6 回调与事件

`CallbackOpts<T>`：`onSuccess(result) / onError(SdkError) / onProgress(done, total) / onComplete() / onCancel()`。

全局事件（`page.on` / `page.map.on`）：

| 事件 | payload | 触发时机 |
|---|---|---|
| `click` | `{ lngLat, coordinate, pixel, originalEvent }` | 单击地图 |
| `hover` | `{ lngLat, coordinate, pixel }` | 鼠标移动 |
| `moveend` | `{ center, zoom, camera }` | 相机移动结束 |
| `zoomend` / `rotateend` | `{ zoom }` / `{ rotation }` | 缩放或航向变化结束 |
| `measure` | `{ type, text }` | 量算完成 |
| `swipechange` | `{ layerA, layerB, position?, active }` | 卷帘位置变化或退出 |
| `loadstart` / `loadend` | `{ id, type, ... }` | 服务开始或完成加载 |
| `serviceerror` | `{ id, type, error }` | 服务加载失败 |
| `layer:change` | `{ id?, action, ... }` | 图层增删改、显隐、透明度、样式、排序、锁定、底图切换 |
| `layer:added` / `layer:error` | `{ id, def? / error? }` | 图层加入或加载失败 |
| `layer:lock` / `layer:unlock` | `{ id }` | 图层锁定与解锁 |
| `draw:feature` | `{ feature, wkt }` | 交互绘制完成 |
| `featureclick` / `selectchange` / `featurechange` | 命中要素或选择结果 | 要素交互 |
| `analysis` | `{ type, layerId?, data }` | 几何分析完成 |

### 5.7 数据上图与交互展示

| API | 返回 | 说明 |
|---|---|---|
| `addWkt(wkt, opts?)` | `CesiumLayerRecord` | WKT 字符串上图 |
| `addWkb(buffer, opts?)` | `CesiumLayerRecord` | 二进制 WKB，`ArrayBuffer` / `Uint8Array` / 十六进制字符串 |
| `addGeoJSON(data, opts?)` | `CesiumLayerRecord` | GeoJSON 上图 |
| `addKml(source, opts?)` | `CesiumLayerRecord` | KML XML / `Document` / URL |
| `addGpx(source, opts?)` | `CesiumLayerRecord` | GPX XML / `Document` / URL |
| `addCoordList(coords, opts?)` | `CesiumLayerRecord` | 坐标数组，按嵌套深度推断点线面，也可 `opts.geometryType` 指定 |
| `addCsvWithCoords(csv, opts?)` | `CesiumLayerRecord` | CSV 经纬度列自动探测，`opts.lngField / latField / delimiter` 可覆盖 |
| `addTopoJSON(data, opts?)` | `CesiumLayerRecord` | TopoJSON，`opts.objectName / layerName` |
| `addShapefile(zip, opts?)` | `Promise<CesiumLayerRecord>` | Shapefile zip（`ArrayBuffer` / `Uint8Array` / URL），多部件自动拆分 |
| `addCustomSource(sourceDef, opts?)` | `CesiumLayerRecord` | 自定义数据源，支持 GeoJSON features / URL / loader |
| `removeFeature(id, layerId?)` | `boolean` | 按要素 id 删除 |
| `clearData(kind?)` | `number` | 清空图层、某类型或全部矢量要素，返回清除数 |
| `addLabel(wkt, text, opts?)` | `CesiumLayerRecord` | 按 WKT 生成文字标注 |
| `highlight(id, opts?)` | `HighlightHandle \| null` | 按要素 id 高亮，返回 `{ id, featureId, clear(), remove() }` |
| `pickFeature(pixel, opts?)` | `PickedFeature \| null` | 按像素拾取 Entity，返回 `{ feature, layerId, geometryType, pixel }` |
| `editFeature(id, opts?)` | `EditFeatureHandle` | 顶点编辑，返回 `{ id, getGeometry(), commit(), cancel(), destroy() }` |
| `snapToFeature(opts?)` | `SnapHandle` | 顶点/边吸附，返回 `{ id, enable(), disable(), update(), destroy() }` |
| `pickMvtFeatureAt(pixel, opts?)` | `Promise<PickedFeature \| null>` | 按屏幕像素拾取 MVT/PMTiles 要素，返回含 EPSG:4326 几何的要素 |
| `setMvtFeatureStyle(layerId, featureId, style?)` | `Promise<boolean>` | 给单个 MVT 要素叠加独立样式（描边/填充/点大小） |
| `clearMvtFeatureStyle(layerId?, featureId?)` | `void` | 清除单要素或整个图层的独立样式 |
| `addPopup(lngLat, html, opts?)` | `PopupHandle` | 经纬度位置弹窗，返回 `{ update, setPosition, remove }` |
| `hoverTooltip(opts?)` | `TooltipHandle` | 悬停提示，支持 `title` 模板、`formatter`、`delay`、`layerIds` |
| `addContextMenu(items, opts?)` | `ContextMenuHandle` | 右键菜单，自动携带 `lngLat / pixel / originalEvent / feature` |

通用选项 `DataLayerOptions`：`id / name / visible / opacity / zIndex / style / dataProjection / autoFit / onSuccess / onError`。

矢量数据、WFS 与 3D Tiles 默认按数据范围自动定位；底图不自动缩放。`autoFit` 支持 `{ padding, maxZoom, duration, animate }`，传 `false` 关闭，也可以在 `MapPageConfig.autoFit` 设全局默认值。

### 5.8 专题图

| API | 返回 | 说明 |
|---|---|---|
| `addHeatmap(points, opts?)` | `CesiumLayerRecord` | Canvas 瓦片热力图；`opts.weightField / radius / blur / gradient / opacity` |
| `addCluster(points, opts?)` | `CesiumLayerRecord` | 点聚合；`opts.distance / minDistance / maxZoom / style / radius / color` |
| `addChoropleth(geojson, valueField, opts?)` | `CesiumLayerRecord & { legend }` | 分级填色；`opts.breaks / classes / colors / noDataColor / outlineColor / fillOpacity` |
| `addGridStat(bounds, cellSize, data, opts?)` | `CesiumLayerRecord & { legend }` | 网格统计；`bounds` 经纬度、`cellSize` 米、`opts.extruded` 可拉伸 |
| `addHexbin(points, opts?)` | `CesiumLayerRecord & { legend }` | 六边形聚合；`opts.radius` 默认 500 米 |
| `addIsoline(gridData, opts?)` | `CesiumLayerRecord & { legend }` | 等值线/等值面；`gridData = { bounds, width, height, values }` |

```ts
const choro = page.map.addChoropleth(regions, 'pop', {
  id: 'pop-choro',
  breaks: [30, 60, 100],
  colors: ['#dbeafe', '#93c5fd', '#3b82f6', '#1e3a8a'],
});
console.log(choro.legend);
```

分级图例写入图层的 `legend` 字段，可通过 `getLayerLegend(id)` 读取，图层面板会自动显示。

### 5.9 WKT 投影与几何工具

| API | 返回 | 说明 |
|---|---|---|
| `transformWkt(wkt, fromProjection, toProjection)` | `string` | 支持 `EPSG:4326`、`EPSG:3857` 及已注册投影 |
| `getWktBounds(wkt)` | `Bounds` | 外接矩形 `[west, south, east, north]` |
| `getWktPoints(wkt)` | `LngLat[]` | 顶点坐标；面取首环 |
| `getWktArea(wkt, opts?)` | `number` | 球面测地面积，默认平方米；`opts.units` 支持 `meters / kilometers / hectares / acres / squareMiles` |
| `getWktLength(wkt, opts?)` | `number` | 球面测地长度，默认米；`opts.units` 支持 `meters / kilometers / miles / nauticalmiles / feet` |

### 5.10 交互绘制标绘

| API | 返回 | 说明 |
|---|---|---|
| `draw(opts?)` | `DrawHandle` | `opts.type` 支持 `point / line / polygon / circle / rectangle / none` |

`DrawHandle` 提供 `getType() / setType(type) / getFeatures() / toWkt() / undo() / clear() / destroy()`。绘制时鼠标移动实时预览，双击结束并保留结果上图；引擎已关闭 Viewer 默认双击缩放，避免结束绘制时相机下钻。`onDraw` 与 `onDrawEnd` 都会在完成时回调 `(geojsonFeature, wkt)`，同时派发 `draw:feature` 事件。

```ts
const sketch = page.map.draw({
  id: 'my-sketch',
  type: 'polygon',
  style: { type: 'fill', fillColor: 'rgba(249,115,22,0.25)', fillOutlineColor: '#ea580c' },
  onDrawEnd: (feature, wkt) => console.log('绘制完成：', feature.geometry?.type, wkt),
});
sketch.setType('rectangle');
console.log(sketch.toWkt());
```

### 5.11 WKT 卫星快视图贴图

| API | 返回 | 说明 |
|---|---|---|
| `addWktImage(wkt, imgUrl, opts?)` | `WktImageHandle` | 按任意 WKT 几何外接框非等比拉伸贴图；支持 `clipToWkt` 轮廓裁切、`rotation`、`outline`、`opacity`、`autoFit` |

`WktImageHandle` 提供 `setImage(url)`（多期影像切换）、`setWkt(wkt, opts?)`、`getBounds()`、`getWkt()`、`fit()`、`pause()`、`resume()`、`stop()`、`remove()`。同 `id` 重复调用替换旧贴图。

```ts
const quick = page.map.addWktImage(
  'POLYGON((116.36 39.86,116.45 39.885,116.43 39.94,116.34 39.915,116.36 39.86))',
  '/images/satellite-quickview.png',
  { id: 'sat-quick', name: '卫星快视图', clipToWkt: true, outline: true },
);
quick.setImage('/images/satellite-quickview-2.png');
```

### 5.12 ECharts 三维联动

| API | 返回 | 说明 |
|---|---|---|
| `await map.addEchartsLayer(option, opts?)` | `Promise<EchartsGeoOverlay>` | 叠加透明 ECharts 画布，自动注册 `wgsGeo` 地理坐标系 |
| `map.removeEchartsLayer(id)` | `boolean` | 移除指定图表画布并解绑视图监听 |
| `map.clearEchartsLayers()` | `void` | 销毁当前引擎上的全部图表叠加层 |

详细用法和限制见 §15.6。

---

## 6. WFS 详解

```ts
page.map.addWfs('/mock-ogc/wfs', 'demo:monitor', {
  id: 'demo-wfs',
  name: '监测点',
  version: '1.1.0',                 // 1.0.0 / 1.1.0 / 2.0.0
  outputFormat: 'application/json', // 默认 GeoJSON，也可传 gml
  strategy: 'bbox',                 // bbox（默认）/ all / tile
  maxFeatures: 1000,
  srsName: 'EPSG:4326',
  cqlFilter: "kind = 'primary'",
  headers: { Authorization: 'Bearer ...' },
  style: { type: 'line', lineColor: '#dc2626', lineWidth: 2 },
  onSuccess: (features) => console.log('本批要素', features.length),
  onError: (err) => console.error(err.code, err.message),
});

page.map.setLayerStyle('demo-wfs', { type: 'circle', circleColor: '#2563eb', circleRadius: 6 });
```

WFS 只返回要素数据，样式由客户端决定，走 §4 的 `LayerStyleSpec`。不传 `style` 时默认蓝色圆点 + 半透明面填充 + 2px 线。

### 6.1 请求构造规则

- `addWfs(url, typeName, opts)` 是三参数契约，`opts` 里的 `count / bbox / version / srsName / headers` 会写进 `params`，其余字段作为图层选项。
- WFS `1.0.0 / 1.1.0` 使用 `typeName` 与 `maxFeatures`；`2.0.0` 自动改用 `typeNames` 与 `count`。
- `bbox` 策略按视野请求，附加 `bbox=minx,miny,maxx,maxy,<srsName>`；1.1.0+ 搭配 `EPSG:4326` 时按规范使用 `lat,lon` 轴序。
- `all` 策略一次加载；`tile` 策略按瓦片网格分块加载。
- `params` 中已有的同名键会覆盖自动生成的值，方便对接厂商扩展参数。

### 6.2 失败与重试

请求失败时抛 `SdkError`（`CORS_BLOCKED` / `SERVICE_LOAD_FAILED`），清除失败范围，视野变化时自动重试；图层状态置为 `'error'` 并派发 `serviceerror`。

### 6.3 WFS-T 事务写入

```ts
const result = await page.map.wfsTransaction('demo-wfs', {
  insert: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [116.4, 39.9] }, properties: { name: '新点位' } }],
  update: [{ type: 'Feature', id: 'road.3', geometry: null, properties: { name: '改名' } }],
  delete: [{ type: 'Feature', id: 'road.5', geometry: null, properties: null }],
});
console.log(result.totalInserted, result.insertIds);
```

需要图层 `opts` 提供 `featureNS`；`featurePrefix` 缺省时从 `typeName` 前缀推导，缺失抛 `INVALID_CONFIG`。成功后本地实体同步更新。

---

## 7. WMTS Capabilities 详解

### 7.1 自动发现流程

`addWmts(url, layer, opts)` 分两步：

1. 先按 KVP 或 RESTful 模板建一个兜底影像层，同步返回句柄，页面不阻塞。
2. 后台拉取 `?SERVICE=WMTS&REQUEST=GetCapabilities&VERSION=1.0.0`（或 `opts.capabilitiesUrl`），解析 `tileGrid / matrixSet / style / format / RESTful template / dimensions`，再热替换 Provider。

`opts.useCapabilities: false` 可跳过自动拉取；已有解析结果可直接传 `opts.capabilities` 同步构建。Capabilities 按 URL 缓存，请求失败时清缓存并保留兜底源。

### 7.2 获取 Capabilities 摘要

```ts
const cap = await page.map.getWmtsCapabilities(url, { force: false });
console.log(cap.serviceTitle, cap.version);
cap.layers.forEach((l) => console.log(l.identifier, l.title, l.matrixSets, l.styles, l.formats));
```

`WmtsCapabilitiesInfo.layers[]` 字段：`identifier / title / abstract / matrixSets / defaultMatrixSet / styles[] / formats[] / dimensions / requestEncoding / tileUrlTemplates / wgs84BoundingBox`。原始结果在 `raw`，可传给 `addWmtsFromCapabilities`。

### 7.3 完整选项

| 选项 | 说明 |
|---|---|
| `capabilities` | 已解析的 `WmtsCapabilitiesInfo` 或原始对象，提供时同步构建 |
| `capabilitiesUrl` | 单独指定 Capabilities 地址 |
| `useCapabilities` | `false` 跳过自动拉取 |
| `matrixSet / projection / wmtsStyle / format / requestEncoding / version` | 精确选择能力与瓦片编码 |
| `dimensions / params` | 附加请求参数，如天地图 `tk` |
| `headers` | 请求头，用于后端代理鉴权 |
| `autoGroup` | `true` 或组名，自动收纳同服务图层 |

### 7.4 天地图示例

```ts
// 密钥由业务方运行时注入，不要写进仓库
const url = `https://t0.tianditu.gov.cn/vec_w/wmts?tk=${encodeURIComponent(userKey)}`;
const cap = await page.map.getWmtsCapabilities(url);
const layer = cap.layers.find((l) => l.identifier === 'vec') ?? cap.layers[0];
page.map.addWmtsFromCapabilities(url, layer.identifier, {
  id: 'tdt-wmts',
  name: `天地图 WMTS · ${layer.title ?? layer.identifier}`,
  capabilities: cap,
  params: { tk: userKey },
  autoGroup: '天地图 WMTS',
});
```

影像瓦片由浏览器直接请求，无法附加自定义 Header；需要 token 鉴权时走查询参数或后端代理。

---

## 8. 影像卷帘详解

```ts
const controller = page.map.swipeCompare('wms-a', 'wms-b', {
  position: 50,
  labelA: '现状',
  labelB: '规划',
  divider: true,
  onSuccess: (c) => console.log('卷帘已开启', c.id),
});

controller.setPosition(35);
console.log(controller.getPosition());
controller.stop(); // 或 page.map.stopSwipe()
```

### 8.1 实现原理

在同一个 `Viewer` 中把 `scene.splitPosition` 设为百分比位置（0–1），两张影像的 `ImageryLayer.splitDirection` 分别设为 `Cesium.SplitDirection.LEFT` 与 `RIGHT`。相机只有一份，视图天然同步，不需要第二个渲染器。分割线是挂在 `viewer.container` 上的拖拽 DOM，`pointermove / pointerup` 绑在 `window` 上，退出时统一解绑。

### 8.2 边界与替代

卷帘只作用于影像图层。3D Tiles 和矢量实体不参与 `splitPosition`，对它们调用会抛 `CAPABILITY_UNSUPPORTED`，可改用 `blinkCompare`。`orientation` 仅支持左右分割，上下分割没有原生等价。对相机高度比较的图层做卷帘，视觉上仍受同一相机影响。

### 8.3 控制器与工具条

`SwipeController`：`{ id, setPosition(pct), getPosition(), stop(), remove(), on(event, cb), off(event, cb) }`。位置变化派发 `swipechange`，退出时恢复两图层原显隐与 `splitDirection`。重复调用会先停掉上一次对比。

配置 `compare` 并把 `'swipe'` 放进工具条，可一键切换：

```ts
createCesiumMapPage('#map-root', {
  engine: 'cesium',
  compare: { layerA: 'wms-a', layerB: 'wms-b', position: 50 },
  toolbar: { position: 'top-right', items: ['swipe', 'blink'] },
  layers: [/* ... */],
});
```

---

## 9. 错误码与能力矩阵

### 9.1 错误码（`SdkError`）

| code | 含义 |
|---|---|
| `CONTAINER_NOT_FOUND` | 地图容器选择器或元素不存在 |
| `ENGINE_UNSUPPORTED` | Cesium 初始化失败（如缺少静态资源或 WebGL 不可用） |
| `CAPABILITY_UNSUPPORTED` | 当前操作三维引擎不支持，message 中给出原因与替代方式 |
| `SERVICE_LOAD_FAILED` | 服务请求或解析失败（含 HTTP 非 2xx） |
| `CORS_BLOCKED` | 跨域拦截 |
| `INVALID_CONFIG` | 参数缺失或非法（重复 id、缺 `featureNS`、卷帘传入同一图层等） |
| `TIMEOUT / INVALID_COORD / INVALID_STYLE / TOOL_NOT_REGISTERED / DISPOSED / UNKNOWN` | 标准预留码 |

`SdkError` 带 `code / message / cause / context`。

### 9.2 Cesium 引擎实现矩阵

| 类别 | 已实现 | 说明与边界 |
|---|---|---|
| 页面壳 | `createCesiumMapPage`、`updateConfig`、`registerTool`、`destroy`、9 方位工具条、鼠标经纬度、图层面板、明暗主题、4 套预设、`popup`、`ui.slots / cssVars / customCss` | — |
| 三维图层 | `add3dTiles`、`addI3s`、`addTerrain`、`add4490Imagery`、`setClippingPlanes`、`clearClippingPlanes`、`setTilesetStyle`、`flatten3dTiles`、`tilesetFlood`、`resetTilesetGeometry`、`terrainExaggeration` | 引擎原生 3D Tiles / I3S / 地形 |
| 影像服务 | `addWms`、`addXyz`、`addWmts`、`addWmtsFromCapabilities`、`getWmtsCapabilities`、`addTms`、`addArcgisRest`、`addTileJson`、`addMvt`、`addPmtiles` | MVT/PMTiles 为 Canvas 栅格化底图，支持像素拾取与单要素独立样式，不提供 3D 拉伸 |
| 数据上图 | `addWkt`、`addWkb`、`addGeoJSON`、`addKml`、`addGpx`、`addCoordList`、`addCsvWithCoords`、`addTopoJSON`、`addShapefile`、`addCustomSource`、`removeFeature`、`clearData` | 底层为 Cesium Entity / CustomDataSource |
| 服务扩展 | `addWfs`、`wfsTransaction`、`addOgcApiFeatures`、`addOgcApiTiles`、`addOgcApiMaps`、`addOgcApiCoverages`、`addWcs`、`addWps`、`addCsw`、`addServiceBatch`、`getServiceStatus` | — |
| 图层操作 | `addLayer`、`removeLayer`、`getLayer`、`getAllLayers`、`getLayerTree`、`layerGroup`、`layerSwitch`、`switchBasemap`、`layerBlend`、显隐/透明度/样式/排序/锁定/过滤/缩放与范围限制/`onLayerEvent`/`getLayerLegend` | `setLayerExtent` 用影像 `rectangle` 或要素可见性近似；`setLayerMinMaxZoom` 按相机高度近似；`layerBlend` 用 GLSL 后处理实现混合模式，不走 CSS `mix-blend-mode` |
| 专题图 | `addHeatmap`、`addCluster`、`addChoropleth`、`addGridStat`、`addHexbin`、`addIsoline` | 热力图用 Canvas 瓦片；均输出图例 |
| 纹理贴图 | `addPatternFill`、`addWktImageTrack`、`addImageOverlay`、`addWktImage`、`addMarkerIcon`、`addSpriteAnimation`、`addVideoOverlay` | — |
| 动效 | `addFlowLine`、`addPulsePoint`、`addFlyLine`、`addRadarScan`、`addWaterWave`、`pauseEffect`、`resumeEffect` | Entity + `CallbackProperty` 驱动 |
| 地形分析 | `setElevationProvider`、`lineOfSight`、`profile`、`floodSimulate`、`slopeAspect`、`skyline`、`viewshed`、`cutFillVolume`、`addTerrainMesh`、`removeAnalysisMesh` | 高程源缺省取场景高程，可注入业务 DEM |
| 空间分析 | `measureDistance`、`measureArea`、`measureAngle`、`queryByPoint`、`queryByBox`、`buffer`、`queryByCircle`、`queryByPolygon`、`clip`、`intersect`、`union`、`difference`、`nearestPoint` | 距离按椭球大地线、面积按球面公式计算 |
| 对比编排 | `swipeCompare`、`stopSwipe`、`blinkCompare`、`stopBlink`、`overviewMap`、`insetMap`、`magnifier`、`multiPaneLayout`、`syncMaps`、`differenceHighlight`、`responsiveLayout` | 卷帘仅影像层；辅助 Viewer 受 WebGL 上下文数量限制 |
| 时间轴 | `createTimeline`、`createViewportTimeline`、`setLayerTimeBinding`、`addTimeSeriesService`、`addMovingFeature`、`addTrajectoryPlayback`、`exportTimelineFrames` | 简易时间轴与 `viewer.clock` 同步 |
| 视图定位 | `flyTo`、`fitBounds`、`fitToLayer`、`fitToLayers`、`zoomBy`、`setMinMaxZoom`、`rotateView`、`resetRotation`、`getViewState`、`getBounds`、`getCameraState`、`viewHistory`、`lockView`、`unlockView`、`animateAlong`、`showLocation`、`setLocateStyle`、`trackLocation`、`stopTracking`、`followLocation`、`getCurrentPosition`、`addressToCoord`、`coordToAddress` | 坐标系固定 WGS84 大地坐标；`reprojectCoord` / `reprojectData` 仅做数据重投影，不做任意 2D 投影平面视图 |
| 交互 | `draw`、`hoverTooltip`、`addContextMenu`、`addPopup`、`highlight`、`pickFeature`、`editFeature`、`snapToFeature`、`clearMeasurements`、`featureclick` / `selectchange` / `draw:feature` / `featurechange` 事件 | 顶点编辑支持点/线/面与 Shift 平移、双击删点；吸附支持顶点/边 |
| 图表联动 | `addEchartsLayer`、`removeEchartsLayer`、`clearEchartsLayers` | 屏幕像素叠加，不参与 3D Tiles 深度遮挡 |
| 三维叠加 | `initThreeScene`、`addThreeModel`、`addThreePrimitive`、`addPointCloud`、`addParticleEffect`、`addTubeFlow`、`initDeckLayer`、`addScatterplotLayer`、`addArcLayer`、`addPolygonLayer`、`addGeoJsonLayer`、`getDeckLayer` 等 | 按需 `import 'webgis-sdk/three'` 后可用；独立透明 WebGL 画布叠加，相机按 ECEF→ENU 位姿与 MapView 状态同步，不共享 Cesium 深度缓冲 |
| 导出 | `exportImage`、`exportPdf`、`printMap`、`toGeoJSON`、`toWkt`、`toKml`、`getFeaturesInExtent`、`serializeState`、`restoreState` | 出图取当前屏幕帧，`exportImage` 支持 `scale` / `dpi` 高 DPI 并在取帧后恢复；不做离屏多图层重排合成 |

离屏多图层重排合成（`export:map-composer`）、DOM CSS 混合模式（`layer:blend-css`）和任意 2D 投影平面视图（`view:projection-2d`）仍不支持；需要混合效果用 `layerBlend` 后处理着色器，需要投影坐标用 `reprojectCoord` / `reprojectData` 转换后上图。

---

## 10. 合规与生产提示

1. **密钥隔离**：天地图等服务的 key 在业务运行时注入，配置 Referer 白名单；商用场景走后端代理，不把 key 提交到仓库。
2. **底图合规**：境内项目使用天地图等具备审图资质的底图。示例中心出现的 Esri、OSM HOT 等公开 XYZ 仅用于技术验证，不要直接用于生产底图。
3. **坐标系**：相机与数据交换统一用 EPSG:4326（WGS84）；展示层支持 GCJ-02 / BD-09 / CGCS2000 转换。三维场景不支持把 Web 墨卡托等平面投影当作地图画布。
4. **静态资源**：部署时必须提供 `/cesium/Assets`、`Widgets`、`Workers`、`ThirdParty`，否则地形、3D Tiles 与部分控件会静默失败。
5. **跨域**：影像瓦片、WFS、PMTiles 与 Terrain 请求需要 CORS 或代理；`exportImage` 遇到未开启 CORS 的瓦片会因为画布污染失败。
6. **WebGL 预算**：主 `Viewer` 之外每开一个鹰眼、画中画、放大镜或多窗格就多占一个上下文，页面卸载调用 `page.destroy()`。

---

## 11. 公开可调用服务清单（无需 key）

| 服务 | 地址 | 协议 | 用途 |
|---|---|---|---|
| 国家基础地理信息中心 · 天地图公开要素服务 | `https://gisserver.tianditu.gov.cn/TDTService/wfs` | OGC WFS 2.0.0 / GeoJSON | 无需 tk，浏览器可直接调用，1:100 万地形数据 |
| Esri World Street Map | `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}` | XYZ | 街道底图 |
| Esri World Imagery | `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` | XYZ | 影像底图 |
| OSM HOT | `https://a.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png` | XYZ | 在线验证用底图 |

天地图公开 WFS 的常见图层：

| typeNames | 内容 | 几何类型 |
|---|---|---|
| `TDTService:LRDL` | 公路 | MultiLineString |
| `TDTService:LRRL` | 铁路 | MultiLineString |
| `TDTService:HYDL` | 水系线 | MultiLineString |
| `TDTService:HYDA` | 水系面 | MultiPolygon |
| `TDTService:RESA` | 居民地及设施面 | MultiPolygon |
| `TDTService:RESP` | 居民地及设施点 | MultiPoint |
| `TDTService:BOUA` / `BOUL` | 行政区面 / 线 | Polygon / LineString |
| `TDTService:AANP` / `AGNP` | 地名点 / 地名面 | Point / Polygon |

```ts
page.map.addWfs('https://gisserver.tianditu.gov.cn/TDTService/wfs', 'TDTService:LRDL', {
  id: 'pub-lrdl',
  name: '天地图公开 · 公路',
  version: '2.0.0',
  strategy: 'bbox',
  count: 40,
  style: { type: 'line', lineColor: '#dc2626', lineWidth: 2 },
});

page.map.addWfs('https://gisserver.tianditu.gov.cn/TDTService/wfs', 'TDTService:BOUA', {
  id: 'pub-boua',
  name: '天地图公开 · 行政区划面',
  version: '2.0.0',
  strategy: 'bbox',
  count: 40,
  style: { type: 'fill', fillColor: '#0d948866', fillOutlineColor: '#0d9488' },
});
page.map.blinkCompare('pub-boua', 'pub-lrdl');
```

服务端有 WAF，演示务必带 `bbox` + `count`（`HYDL` 全量 22.5 万条）；天地图 WMTS 底图 `vec_w / img_w` 则需要 `tk`，无 key 会被拦截。建议标注「数据来源：国家基础地理信息中心」。

---

## 12. 补充交互与能力说明

### 12.1 量测

```ts
page.map.measureAngle({
  mode: 'interior',                       // 不传则测两点方位角
  onSuccess: (text) => console.log('夹角', text),
});
page.map.measureDistance({ onSuccess: (text) => console.log('距离', text) });
page.map.measureArea({ onSuccess: (text) => console.log('面积', text) });
page.map.clearMeasurements();
```

量测效果参考 Mars3D：`measureArea` 用青色半透明面 + 黄色描边 + 质心面积标签（球面面积公式）；`measureAngle` 默认是两点方位角（箭头线 + 正北红色虚线 + 角度与距离标签），传 `{ mode: 'interior' }` 改为三点夹角。量测结果可共存，`clearMeasurements()` 一次清完。标签禁用深度测试，不会被地形或模型挡住。完成后派发 `measure` 事件 `{ type, text }`。

### 12.2 弹窗与要素点击

```ts
const handle = page.map.addPopup([116.397, 39.908], '<b>天安门</b>', {
  anchor: 'bottom', maxWidth: 300, closeOnMapClick: true,
});
handle.update('<b>已更新</b>');
handle.setPosition([116.4, 39.91]);
handle.remove();
```

`MapPageConfig.popup` 控制点击矢量要素时自动弹出属性表：`{ enabled, anchor, maxWidth, closeOnMapClick, titleField, fields }`。属性 HTML 做转义防注入。命中要素派发 `featureclick`，事件 payload 为 `{ lngLat, layerId, properties, geometryType }`；命中 MVT/PMTiles 要素时额外带 `featureId` 与 `geometry`；关闭弹窗派发 `popupclose`。

### 12.3 要素编辑与吸附

```ts
const snap = page.map.snapToFeature({
  layerIds: ['buildings'], pixelTolerance: 12, type: 'vertex,edge',
});
const edit = page.map.editFeature('building-12', {
  vertexRadius: 7,
  allowTranslate: true,
  onGeometryChange: (geom) => console.log('编辑中', geom),
  onComplete: (feature) => console.log('已写回', feature),
});
// 拖动橙色控制点改顶点；按住 Shift 拖动整体平移；双击顶点删除
edit.commit(); // 写回源 Entity，派发 featurechange
// edit.cancel(); // 放弃修改
snap.destroy();
```

`editFeature(id, opts)` 支持点、线、面 Entity（含 `CustomDataSource`），`opts.layerId` 可限定所属图层；`allowRemoveVertex: false` 关闭双击删点，`allowTranslate: false` 关闭平移。`snapToFeature(opts)` 对指定图层的顶点与边建立屏幕像素捕捉，顶点优先于边插值，命中时显示绿色指示点；两者可独立使用。 拖拽顶点或整体平移时始终按地表射线反算经纬度，写回时保留原 Entity 样式与高度。

### 12.4 鹰眼与相机姿态

```ts
const el = page.map.overviewMap({ enabled: true, collapsed: false, size: [180, 120] });
page.map.overviewMap({ enabled: false });

page.map.rotateView(30);
console.log(page.map.getCameraState()); // { center, height, heading, pitch, roll }
page.map.resetRotation();
```

鹰眼是第二个轻量 `Viewer`，蓝框实时指示主图视野。`flyTo` 支持同时给 `heading` 与 `pitch`，调整俯仰后相机会同步后移以免视锥贴地。

### 12.5 数据反导与状态序列化

```ts
const fc = page.map.toGeoJSON('demo-geojson');
const snapshot = page.map.serializeState();
page.map.restoreState(snapshot);
```

`toGeoJSON` 对非矢量图层抛 `INVALID_CONFIG`；`restoreState` 只恢复快照里仍存在的图层。

### 12.6 测试覆盖

| 测试文件 | 覆盖内容 |
|---|---|
| `tests/cesium-engine.test.ts` | 能力矩阵、三维图层、分析算法、MVT/PMTiles、WFS/WMS/XYZ、高 DPI 导出、ECharts |
| `tests/cesium-edit-core.test.ts` | 顶点提取/重组、移动/平移/删点、顶点与边吸附 |
| `tests/cesium-mvt-pick.test.ts` | MVT 要素拾取、隐藏图层过滤、picking 颜色编解码与单要素样式叠加/清除 |
| `tests/cesium-overlay-core.test.ts` | ECEF→ENU 相机映射、Three.js 位姿与 deck.gl `MapView` 视图状态推导、相机签名 |
| `tests/cesium-blend-shader.test.ts` | 16 种后处理 GLSL 生成、W3C 混合公式、透明度合成与瓦片仿射贴图矩阵 |
| `tests/cesium-reproject.test.ts` | EPSG:3857 / 4490 / GCJ-02 / BD-09 正反算、GeoJSON 自动重投影 |
| `tests/contracts.test.ts` | `MapEngineApi` 在 Cesium 引擎上的契约断言 |
| `e2e/cesium-engine.spec.ts` | 示例画布与底图切换、按钮交互、高 DPI 导出、顶点编辑与吸附、MVT 要素拾取、Three/deck 透明叠加与相机同步、后处理混合着色器、数据重投影、文档切换、无 `pageerror` |
| `e2e/echarts.spec.ts` | ECharts 叠加层像素与相机联动 |

---

## 13. 数据解析、空间分析与图层能力

数据解析集中在 `src/shared/data-parsers.ts` 和 `src/engines/cesium/cesium-data.ts`，XML 解析在无 `DOMParser` 环境下有内置轻量兜底；Shapefile 的 `.zip` 由 `shpjs` 按需加载，多部件几何自动拆分。矢量数据转成 `Cesium.Entity` 放入 `CustomDataSource`，统一纳入图层树。

空间分析的纯几何算法在 `src/shared/geometry-analysis.ts`（基于 `@turf/*`），引擎桥接在 `src/engines/cesium/cesium-engine.ts`；WKT 工具在 `src/engines/cesium/cesium-utils.ts`。

三维地形分析的实现位置：

- `src/engines/cesium/cesium-3d.ts`：`viewshed` 的可视域栅格与 `cutFillVolume` 的挖填方积分；
- `src/engines/cesium/cesium-terrain-mesh.ts`：分析结果网格的三维几何构造；
- `src/engines/cesium/cesium-atglobe.ts`：3D Tiles 压平、地形夸张、4490/TMS 影像与水平面淹没。

```ts
const vs = page.map.viewshed([116.39, 39.90], {
  radius: 3000, cellSize: 40, eyeHeight: 1.7, addToMap: true,
});
console.log(vs.visibleCount, vs.totalCount, vs.maxRange, vs.visibleHull);

const volume = page.map.cutFillVolume([116.37, 39.88, 116.42, 39.92], {
  designHeight: { start: 320, end: 350 },
  sampleSpacing: 20,
  addToMap: true,
});
console.log(volume.cutVolume, volume.fillVolume, volume.netVolume);
```

`viewshed` 默认上图，传 `addToMap: false` 只取计算结果；`cutFillVolume` 需要 `addToMap: true` 才生成彩色地形网格。两者都优先使用 `setElevationProvider` 注入的 DEM，没注入时从 Cesium 场景高程采样。叠加网格可用 `removeAnalysisMesh(layerId)` 清除。

示例：`example.html?demo=cesium-data`、`cesium-analysis`、`cesium-buffer`、`cesium-ops`、`cesium-pick`、`cesium-model`。

---

## 14. 导出、时间轴、编排与视图能力

### 14.1 导出与反导

`exportImage` 从 WebGL 画布取当前帧，支持 `format: 'image/png' | 'image/jpeg'`、`quality`、`autoDownload`、`filename`，以及三个等价的高分辨率参数：

| 参数 | 说明 |
|---|---|
| `scale` | 相对默认画布的倍率，如 `2` 表示宽高各 2 倍；优先级最高 |
| `resolutionScale` | `scale` 的别名，与 Cesium `viewer.resolutionScale` 同名 |
| `dpi` | 以 96 CSS DPI 为基准，`192` 等价于 `scale: 2` |

倍率钳制在 `0.5–4`，非法值回退 `1`。三个参数都不传时按 Viewer 当前 `resolutionScale` 直接取帧；显式传入后才会临时设置分辨率、强制 `resize()` 并重绘，取帧后在 `finally` 中恢复原值并重绘，取帧失败也不会把画面留在高分辨率状态。`exportPdf` / `printMap` 内部复用 `exportImage`，传入相同参数即可输出高清 PDF 或打印帧。

```ts
const png1x = await page.map.exportImage({ autoDownload: false });
const png2x = await page.map.exportImage({ scale: 2, autoDownload: false });
const print300 = await page.map.exportPdf({ dpi: 300, autoDownload: false });
```

`exportPdf` 用 `src/shared/pdf-writer.ts` 把 JPEG 帧封装成单页 PDF 1.4。高倍率受 GPU 最大帧缓冲限制，超出时浏览器会降低实际画布尺寸；这种用法是提升当前帧的渲染分辨率，不会在离屏画布里重新排布多个图层。

`toWkt(id)` 传要素 id 返回字符串，传图层 id 返回该层全部要素的 WKT 数组（保留 8 位小数）；`toKml(layerId, opts)` 导出 KML；`getFeaturesInExtent(bounds, opts)` 取范围内要素，`properties.layerId` 标明来源。

### 14.2 时间轴与时空

```ts
const tl = map.createTimeline({
  frames: ['2024-01-01', '2024-01-02', '2024-01-03'],
  initialTime: '2024-01-01',
  speed: 1,
  loop: true,
});
tl.bindTimelineToLayers(['wfs-layer'], { timeField: 'time', mode: 'accumulate' });
tl.play(2);
tl.seek('2024-01-02');
tl.sync(otherTimeline);
const frames = await map.exportTimelineFrames({ format: 'image/png' });
```

`createTimeline` 返回 `wgs-timeline` 组件，含 `addFrames / play / pause / stop / seek / setSpeed / setLoop / setRange / onTick / getCurrentTime / getFrames / getStatus / bindTimelineToLayers / sync / update / on/off / remove`，与 `viewer.clock` 同步。`mode: 'accumulate'` 显示 `t <= 当前时刻` 的要素，`mode: 'frame'` 只显示当前帧窗口。

`addTimeSeriesService` 按时相切换 WMS/WMTS/XYZ 图层；`addMovingFeature(track, opts)` 按时间插值移动点；`addTrajectoryPlayback(track, opts)` 额外绘制轨迹并在结束时触发 `onEnd`。

### 14.2.1 视口驱动大数据量时间轴

`createViewportTimeline(page, options)` 面向按可视范围检索、时间节点可能上万的场景。SDK 只识别 `time` 字段，其余业务属性原样透传；选中后通过 `onSelect` 交出 `{ time, bucket, datum, candidates, extent, filters }`。设计细节见 `docs/viewport-timeline-plan.md`。

```ts
import { createViewportTimeline } from 'webgis-sdk';

const tl = createViewportTimeline(page, {
  provider: myProvider, // ViewportDataProvider：query / fetchCandidates? / fetchOptions?
  filters: [
    { kind: 'select', key: 'category', label: '类别', options: [{ value: 'A', label: 'A 类' }] },
    { kind: 'dateRange', key: 'date', label: '日期' },
  ],
  onSelect(e) { /* 业务自行处理 */ },
});
```

视口来自 `page.map.getBounds()`（Cesium 取相机视锥与地表交区域），`moveend` 防抖后下推给 `provider.query`。支持时间桶或明细聚合、两阶段加载、虚拟窗口、LRU 缓存、`AbortController` 防竞态，以及密度概览条、聚焦放大与时间窗下推。句柄提供 `getZoom / setZoom / setTimeRange / getTimeRange / destroy`。

### 14.3 编排

- `multiPaneLayout(config)`：每窗格一个 `Viewer`，`sync: true` 时主图与窗格双向相机联动，`setLayout / setSync / remove` 可控。
- `syncMaps(maps, opts)`：把传入的 `Viewer` 与主图相机同步，`bidirectional: false` 时只由主图广播。
- `insetMap(bounds, opts)`：画中画，默认跟随主图视野并用红框标出主图范围。
- `magnifier(lng, lat, factor, opts)`：圆形放大镜，支持 `followView / followCursor`。
- `overviewMap(opts)`：辅助 `Viewer` 鹰眼，复用离线经纬网底图，无 key 时也可用。
- `differenceHighlight(geoA, geoB, opts)`：差集结果以红色半透明覆盖层上图。

### 14.4 定位与视图扩展

- `viewHistory()`：相机位姿栈（最多 50 条），前进/后退/清空。
- `lockView(opts)` / `unlockView()`：按 `allowPan / allowZoom / allowRotate` 放行输入。
- `animateAlong(path, opts)`：沿 LineString、WKT 或坐标数组插值漫游，支持 `duration / zoom / followBearing` 与 `stop / pause / resume`。
- `showLocation / setLocateStyle / trackLocation / stopTracking / followLocation / getCurrentPosition`：定位点与持续跟踪，可通过 `provider / watchProvider` 注入业务定位源。
- `addressToCoord / coordToAddress`：默认 Nominatim，同样可注入业务地理编码端点。

### 14.5 Demo 入口

`example.html?engine=cesium&demo=cesium-time-view`、`cesium-track-pts`、`cesium-composition`、`cesium-diff`、`cesium-export-data`、`cesium-reset-view`。

---

## 15. 三维图层、MVT、动效与 ECharts

### 15.1 3D Tiles、裁剪、压平与淹没

```ts
page.map.add3dTiles('/mock-ogc/3dtiles/tileset.json', {
  id: 'buildings',
  maximumScreenSpaceError: 16,
});

// ENU 局部裁剪面（法线朝外，裁剪掉正半空间）
page.map.setClippingPlanes({
  layerId: 'buildings',
  planes: [{ normal: [1, 0, 0], distance: 0 }],
  edgeVisible: true,
  color: '#ff4d4f',
});
page.map.clearClippingPlanes('buildings');

// 压平与恢复
page.map.flatten3dTiles({ layerId: 'buildings', height: 60 });
page.map.resetTilesetGeometry('buildings');

// 水平面淹没裁切（只保留指定海拔以下部分，并绘制半透明水面）
page.map.tilesetFlood('buildings', 80);
page.map.clearFlood('buildings');

// 地形夸张（同时作用于地形与 3D Tiles Model）
page.map.terrainExaggeration(1.5);
```

几个容易踩的坑：

- 裁剪面和淹没裁切使用 `ClippingPlaneCollection.modelMatrix = Matrix4.IDENTITY`，避免与 `tileset.root.transform` 叠加造成二次变换；高程换算会递归读取 `root.transform` 的垂直范围。
- 压平记录每个 `tileset` 的原始 `modelMatrix`，重复调用不会累积缩放；`resetTilesetGeometry` 恢复原始几何并把 `verticalExaggeration` 置回 1。
- `add3dTiles` 默认按 `boundingSphere` 自动定位，传 `autoFit: false` 可保持当前视角。
- `setTilesetStyle` 接受 `Cesium3DTileStyle` 对象，不吃 §4 的矢量样式 Schema。

示例：`example.html?demo=cesium-start`、`cesium-layers`、`cesium-zhengzhou`、`cesium-model`。

### 15.2 MVT 与 PMTiles

```ts
// MVT 瓦片 + MapLibre/Mapbox Style
await page.map.addMvt('https://example.com/tiles/{z}/{x}/{y}.pbf', styleJson, {
  id: 'vector-basemap',
  layers: ['water', 'roads', 'boundary'], // 可选：只渲染这些图层
});

// addMvt 也可以直接传 .pmtiles 归档并配 Style
await page.map.addMvt('/mock-ogc/sample.pmtiles', styleJson, { id: 'pm-via-mvt' });

// 单源 PMTiles（MVT 或 PNG/JPEG/WebP 瓦片）
await page.map.addPmtiles('/mock-ogc/sample.pmtiles', { id: 'pm-archive' });
```

实现位于 `src/engines/cesium/cesium-mvt.ts`：PBF 用 `@mapbox/vector-tile` 解码，样式由 `@maplibre/maplibre-gl-style-spec` 求值，再在 Canvas 上绘制为 `Cesium.ImageryProvider`；PMTiles 通过 HTTP Range 解包归档头与目录。支持表达式、旧式 `stops`、`filter` 与 `layers` 白名单，PNG/JPEG/WebP 归档直接输出。

两个方法都返回 `Promise`，等待样式与归档头就绪。渲染时同步维护一张颜色编码的 picking canvas 与每瓦片要素索引，因此像素底图也能做要素拾取与独立样式：

```ts
const hit = await page.map.pickMvtFeatureAt([640, 400], { pixelTolerance: 6 });
if (hit) {
  // hit.feature.id 形如 "<layerId>:2/3/1:demo:0"，hit.feature.geometry 为 EPSG:4326
  await page.map.setMvtFeatureStyle(String(hit.layerId), String(hit.feature.id), {
    color: '#ef4444', fill: '#f97316', fillOpacity: 0.5, width: 5,
  });
}
page.map.clearMvtFeatureStyle('vector-basemap');
```

点击 MVT/PMTiles 要素时 `featureclick` 会带出 `featureId` 与 `geometry`。独立样式以屏幕叠加 Entity 实现，不重绘瓦片、不参与 3D 建筑拉伸；复杂 icon / sprite 排版仍做了简化。示例：`cesium-service-mvt`。

### 15.3 纹理贴图

| API | 实现要点 |
|---|---|
| `addPatternFill(wkt, imgUrl, opts?)` | 程序化斜线即时兜底，图片就绪后升级为真实贴图；`tileSize / adaptive` |
| `addWktImageTrack(wkt, imgUrl, opts?)` | 沿 LineString 按像素间距采样并旋转贴合；`spacing / followLine / offset` |
| `addImageOverlay(bounds, imgUrl, opts?)` | 经纬度矩形贴 ground overlay，支持 `rotation` |
| `addMarkerIcon(lng, lat, iconUrl, opts?)` | Billboard 图标，支持 `anchor / size / scale / rotation / offset` |
| `addSpriteAnimation(lng, lat, frames, opts?)` | 序列帧轮播，`fps / loop / speed` |
| `addVideoOverlay(bounds, videoUrl, opts?)` | `<video>` 帧驱动贴图更新，静音自动播放，销毁时释放资源 |

### 15.4 动态效果

所有动效由 `Cesium.Entity` + `CallbackProperty` 驱动，返回 `EffectHandle`（`pause / resume / stop / remove`）：

- `addFlyLine(from, to, opts?)`：抛物线飞线，`arcHeight / duration / trailRatio / loop`
- `addPulsePoint(lng, lat, opts?)`：多圈脉冲扩散，`maxRadius / duration / rings`
- `addRadarScan(lng, lat, opts?)`：雷达扇形扫描，`radius / duration`
- `addFlowLine(wkt, opts?)`：沿线拖尾光流，`speed / trailLength / count`
- `addWaterWave(wkt, opts?)`：多边形内水波纹
- `pauseEffect(id)` / `resumeEffect(id)`：按 id 暂停或恢复，返回是否命中

示例：`example.html?demo=cesium-effects`。

### 15.5 扩展服务

| API | 说明 |
|---|---|
| `addWcs(url, coverage, opts?)` | WCS 2.0.1 `GetCoverage`，GeoTIFF 或 PNG/JPEG 覆盖层 |
| `addWps(url, processId, opts?)` | WPS `Execute` 与状态轮询，返回 `status / getResult / cancel` |
| `addCsw(url, query, opts?)` | CSW 2.0.2 `GetRecords`，解析 Record / MD_Metadata，不渲染 |
| `addOgcApiFeatures(url, collection, opts?)` | `/collections/{id}/items?f=json` |
| `addOgcApiTiles(url, opts?)` | `/tiles` 元数据发现瓦片模板 |
| `addOgcApiMaps(url, opts?)` | `/maps` 元数据发现 mapId 与出图地址 |
| `addOgcApiCoverages(url, coverage, opts?)` | `/coverages/{id}/rangeset` |
| `add4490Imagery(url, opts?)` | 4490 `GeographicTilingScheme`；`tms: true` 自动把 `{y}` 换成 `{reverseY}`，支持 `subdomains / maximumLevel / headers` |
| `addServiceBatch(list, opts?)` | 并发调度，`concurrency / continueOnError / onProgress / onComplete` |

### 15.6 ECharts 三维联动

`echarts` 是 optional peerDependency，不计入三维包体。安装 `npm i echarts` 后即可调用；也可通过 `opts.echarts` 传入 tree-shaken 的 `echarts/core` 实例。

```js
import * as echarts from 'echarts';

const overlay = await map.addEchartsLayer({
  tooltip: { trigger: 'item' },
  series: [{ type: 'effectScatter', coordinateSystem: 'wgsGeo',
    data: [{ name: '合肥', value: [117.29, 32.0581, 232] }] }],
}, { echarts, height: 0, clampToGround: true });

overlay.setOption({ /* 增量更新 */ });
map.removeEchartsLayer(overlay.id);
```

它怎么工作：桥接层在 `src/shared/echarts-bridge.ts` 注册自定义地理坐标系 `wgsGeo_<n>`（`dimensions = ['lng', 'lat']`，实现 `update` 与 `prepareCustoms`），`src/engines/cesium/cesium-echarts.ts` 用 `SceneTransforms.worldToWindowCoordinates` 把 `[lon, lat, value]` 投影到画布 CSS 像素，反投影用 `camera.pickEllipsoid`。`scene.postRender` 比较相机位姿签名，只有相机变化时以 rAF 合并触发 `chart.resize({ silent: true })`，空闲帧没有额外开销。`scatter / effectScatter / lines / custom / heatmap` 等系列都可直接用，写 `coordinateSystem: 'wgsGeo'` 即可绑定当前实例。

`EchartsGeoOverlay` 句柄：`id`、`coordinateSystem`、`element`、`chart`、`setOption(option, opts?)`、`redraw()`、`setVisible(visible)`、`getDataURL(opts?)`、`destroy()`。

`EchartsLayerOptions`：`id`、`echarts`、`container`、`zIndex`（默认 10）、`interactive`（默认 false）、`followMap`（默认 true）、`height`（抬升米数）、`clampToGround`（默认 true）、`coordinateSystem`、`onReady`。

这是屏幕像素叠加层，不参与 3D Tiles 深度遮挡；默认 `pointer-events: none` 保证地球可以继续拖动，需要 tooltip 或图元点击时设 `interactive: true`。示例：`cesium-echarts-scatter`、`cesium-echarts-lines`、`cesium-echarts-custom`。

### 15.7 Demo 与验证

示例中心顶部切到「Cesium 3D」即可看到按三维能力组织的示例；`/mock-ogc/3dtiles/tileset.json` 与 `/mock-ogc/*` 由 `demo/vite-mock-ogc.ts` 本地提供，离线就能验证裁剪、压平、淹没和 OGC 服务。常用示例：

- 页面壳与图层：`cesium-start`、`cesium-layers`、`cesium-wms-world`、`cesium-wms-cities`、`cesium-xyz-street`、`cesium-xyz-imagery`、`cesium-xyz-hot`、`cesium-tilejson`
- 矢量瓦片与归档：`cesium-mvt`、`cesium-pmtiles`、`cesium-pmtiles-style`
- 公开服务与 OGC：`cesium-wmts`、`cesium-ogc-feat`、`cesium-ogc-maps`、`cesium-tms`、`cesium-4490`、`cesium-services`、`cesium-lrdl`、`cesium-boua`
- 分析与 ECharts：`cesium-analysis`、`cesium-echarts-scatter`、`cesium-echarts-lines`、`cesium-echarts-custom`

`npm test` 与 `PLAYWRIGHT_CHANNEL=msedge npx playwright test --workers=1` 覆盖三维引擎的契约、服务、交互和示例巡检。

---

## 16. 交互闭环与页面壳工具打通

工具条里的按钮直接调 `page.map` 上的对应 API，不需要自己绑事件：

| 工具 id | 调用 |
|---|---|
| `query-box` / `query-point` | `queryByBox` / `queryByPoint`，结果写入状态栏与 `selectchange` |
| `draw` | `draw({ type: 'polygon' })`，完成后派发 `draw:feature` |
| `measure-distance` / `measure-area` / `measure-angle` | 对应量测方法，完成后派发 `measure` |
| `swipe` / `blink` | `swipeCompare` / `blinkCompare`，按 `compare` 配置取图层对 |
| `timeline` | 挂载 `createTimeline` 组件 |
| `export-image` / `export-pdf` / `print` | `exportImage` / `exportPdf` / `printMap` |
| `locate` | `locateMe` |
| `layer-switch` | 打开图层面板，图层树按 `getLayerTree()` 渲染分组与显隐/透明度控件 |

`PanelsConfig.layerTreeDraggable = true` 时，图层树支持同父级内拖拽排序（调 `sortLayers`）和拖入/拖出分组（调 `layerGroup` / `removeLayer`）；面板监听 `layer:change` 自动刷新，普通显隐与透明度滑块则直接更新，不重绘整棵树。

---

## 17. Three.js / deck.gl 叠加、混合着色器与数据重投影

### 17.1 Three.js / deck.gl 透明叠加与相机同步

按需安装 `three` 与 `@deck.gl/*`，在入口处引入一次扩展包，Cesium 引擎即获得三维扩展 API：

```ts
import { createCesiumMapPage } from 'webgis-sdk/cesium';
import 'webgis-sdk/three'; // 注册 ThreeGeoExtension 与 DeckLayerExtension

const page = createCesiumMapPage('#map-root', { engine: 'cesium', preset: 'blank' });
await page.map.initThreeScene({ transparent: true, autoSync: true });
const box = await page.map.addThreePrimitive([116.397, 39.908, 0], {
  shape: 'box', size: 260, color: '#38bdf8', opacity: 0.75,
});
await page.map.initDeckLayer({ pointerEvents: 'none' });
await page.map.addScatterplotLayer([{ position: [116.397, 39.908] }], {
  getColor: [34, 197, 94, 225], getSize: 240,
});
```

实现要点：

- 两层叠加各自使用独立透明 WebGL 画布，默认 `pointer-events: none`，不拦截 Cesium 的拖动、缩放和要素点击；deck.gl 需要自身拾取时可传 `initDeckLayer({ pointerEvents: 'auto' })`。
- 场景原点取 `initThreeScene` 时的视图中心，本地坐标为 ENU 变体（`+X` 东、`+Y` 天、`-Z` 北，单位米）。
- `viewer.scene.postRender` 按相机位姿签名触发同步：Three.js 相机由 Cesium ECEF 位置/视线/上向量与 `fovy` 直接换算，保留俯仰、航向与滚转；deck.gl 同步 `longitude / latitude / zoom / pitch / bearing`。
- 叠加层在独立画布上绘制，不参与 Cesium 3D Tiles 或地形深度遮挡；同一页面叠加多层时受浏览器 WebGL 上下文数量限制。

示例：`cesium-overlay-three-deck`。

### 17.2 混合模式后处理着色器

`layerBlend(id, mode)` 接受 16 种 W3C Compositing and Blending Level 1 模式：`normal`、`multiply`、`screen`、`overlay`、`darken`、`lighten`、`color-dodge`、`color-burn`、`hard-light`、`soft-light`、`difference`、`exclusion`、`hue`、`saturation`、`color`、`luminosity`。

```ts
map.layerBlend('blend-top', 'multiply'); // 启用后处理混合
map.layerBlend('blend-top', 'normal');   // 移除后处理，恢复常规叠加
```

实现路径：主场景隐藏目标影像层作为底图 `colorTexture`；按当前相机读取该影像 Provider 的可见瓦片，经仿射三角分片投影绘制到透明 2D 画布，再同步上传为 `Cesium.Texture` 叠加纹理 `uOverlay`；`Cesium.PostProcessStage` 用 GLSL 按 W3C Compositing and Blending Level 1 公式合成。相机位姿签名变化时节流重绘，同一时刻只允许一个图层参与混合，切换模式复用叠加画布；`normal` 或引擎 `destroy()` 会释放叠加纹理与后处理阶段。矢量图层与 3D Tiles 不参与此通道。

示例：`cesium-blend-shader`。

### 17.3 数据重投影（不做 2D 投影平面视图）

Cesium 场景固定 WGS84 大地坐标，不提供任意 2D 投影平面画布；数据进入引擎前统一重投影到 `EPSG:4326`：

| 源标识 | 处理 |
|---|---|
| `EPSG:3857` / `EPSG:900913` / `EPSG:102100` | WebMercator 米精确反算到经纬度（纬度钳制 ±85.05112878°） |
| `EPSG:4490` / `CGCS2000` | 地理坐标，在 Web 展示精度下与 WGS84 等价 |
| `GCJ-02` / `BD-09` | 迭代反解到 WGS84，保留第三维高程 |
| OGC URN / HTTP CRS | 自动提取末段 EPSG 代码 |

```ts
const [lng, lat] = map.reprojectCoord([12957254.77, 4852582.08], 'EPSG:3857');
const fc = map.reprojectData(projectedFeatureCollection, 'EPSG:3857');
map.addGeoJSON(fc, { id: 'reprojected', name: '重投影数据' });
```

`addGeoJSON` / `addLayer` 等数据入口会从 `params.crs`、`params.srsName`、`params.sourceCrs` 或 GeoJSON 旧版 `crs` 成员自动识别并转换；也可直接通过 `webgis-sdk/cesium` 导出的 `reprojectCoord`、`reprojectData`、`toWgs84FeatureCollection` 在业务侧处理。示例：`cesium-reproject-data`。
