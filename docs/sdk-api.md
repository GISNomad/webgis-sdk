# WebGIS 前端 SDK API 文档（v3 · OpenLayers 样例实现）

> 对应规格：`webgis-sdk-api-spec-v3.md`；类型定义：`src/types/*.ts`；实现引擎：OpenLayers 10.x。
> 本文描述**已落地可运行**的接口。v3 规格中的 196 项为全量能力清单，本实现优先打通「页面壳 + 样式契约 + 服务加载 + 对比编排」核心闭环，未实现项在文末实现矩阵中明确标注。

---

## 1. 架构与边界

```
┌─────────────────────────────────────────────────────────────┐
│ 业务代码  createMapPage(container, config)                   │
├──────────────────────────┬──────────────────────────────────┤
│ shell/*  纯 DOM 应用壳    │ MapPage.map  完整命令式引擎 API    │
│ 工具条/状态栏/面板/主题   │ ↑ 继承 ShellCapabilityContract    │
├──────────────────────────┴──────────────────────────────────┤
│ shared/*  StyleResolver / coord-transform（零引擎依赖）      │
├─────────────────────────────────────────────────────────────┤
│ engines/ol  OlEngine + ol-style（唯一已落地引擎）             │
└─────────────────────────────────────────────────────────────┘
```

- **不做跨引擎统一抽象层**：`ShellCapabilityContract` 只是 `shell/*` 使用的最小能力签名，不封装 OL 对象；业务需要深度定制时直接用 `page.map.xxx` 降级到命令式 API。
- **依赖铁律**：`shared/*`、`shell/*`、`types/*` 零引擎依赖；`engines/ol` 依赖 `shared/*` 与 `types/*`，不依赖 `shell/*`。
- **契约适用范围**：本页仅描述 `engine: 'ol'`（OpenLayers 2D 引擎）；Cesium 3D 引擎 API 独立见 `docs/api/cesium.md` 并通过文档页顶部引擎下拉切换。`leaflet / maplibre` 尚未实现，传入时抛 `CAPABILITY_UNSUPPORTED`。

---

## 2. 快速开始

```bash
npm install
npm run dev        # 启动 Demo（http://127.0.0.1:5173）
npm run build      # tsc --strict --noEmit + vite build
```

### 2.1 一份配置生成完整页面（推荐）

```ts
import { createMapPage } from './src';

const page = createMapPage('#map-root', {
  engine: 'ol',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 10 },
  toolbar: {
    position: 'top-right',
    orientation: 'vertical',
    grouped: true,
    items: ['zoom-in', 'zoom-out', 'locate', '-', 'measure-distance', 'measure-area', 'swipe', 'fullscreen'],
  },
  statusbar: {
    position: 'bottom-left',
    items: ['cursor-coord', 'zoom', 'scale', 'crs'],
    cursorCoord: { format: 'dms', precision: 3, crs: 'EPSG:4326', showLabel: true },
  },
  compare: { layerA: 'layer-a', layerB: 'layer-b', position: 50 },
  layers: [
    { id: 'layer-a', name: '现状', type: 'geojson', data: geojsonA },
    { id: 'layer-b', name: '规划', type: 'geojson', data: geojsonB },
  ],
});

// 需要深度定制时随时降级到完整 API
page.map.addWfs('https://example.com/geoserver/wfs', 'ns:roads', { strategy: 'bbox' });
page.updateConfig({ ui: { theme: 'dark' } });
```

### 2.2 零配置最小页面

```ts
createMapPage('#map-root', { engine: 'ol', preset: 'blank' });
```

### 2.3 运行时改工具条与坐标格式

```ts
page.updateConfig({
  toolbar: { position: 'left', orientation: 'vertical', items: ['zoom-in', 'zoom-out', 'swipe'] },
  statusbar: { cursorCoord: { format: 'utm', crs: 'GCJ-02', precision: 2 } },
});
```

### 2.4 注册自定义工具

```ts
import { registerTool } from './src';

registerTool({
  id: 'back-to-beijing',
  label: '回到北京',
  tooltip: '回到初始视图',
  onActivate: (page) => page.map.flyTo([116.397, 39.908], { zoom: 10 }),
});
// 之后即可在 toolbar.items 中直接写 'back-to-beijing'
```

---

## 3. MapPageConfig 配置参考

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `engine` | `'ol' \| 'cesium' \| 'leaflet' \| 'maplibre'` | 必填 | 显式选择引擎；本页仅覆盖 `'ol'`，`'cesium'` 见独立 Cesium API 文档 |
| `preset` | `'blank' \| 'standard' \| 'analysis' \| 'dashboard'` | `'standard'` | 预设工具条/状态栏/面板 |
| `view` | `ViewConfig` | 北京 `[116.397, 39.908]` / zoom 10 | `center / zoom / bounds / minZoom / maxZoom / projection` |
| `basemap` | `BasemapConfig` | — | 底图选项与切换器；`options[].def` 为 `LayerDef` |
| `layers` | `LayerDef[]` | — | 初始图层，支持 `geojson / wkt / xyz / wms / wmts / wfs` 等 |
| `compare` | `CompareConfig` | — | `swipe / blink` 工具默认图层对：`{ layerA, layerB, orientation?, position? }` |
| `toolbar` | `ToolbarConfig \| ToolbarConfig[]` | 按预设 | 支持多条工具条、9 方位、分组、收起 |
| `statusbar` | `StatusbarConfig` | 按预设 | 鼠标经纬度、缩放、比例尺、中心点、CRS、图层数、时钟 |
| `panels` | `PanelsConfig` | 按预设 | `layers / legend / timeline / attrs` 面板停靠配置；点击面板标题可展开/收起，`opened: true` 时初始展开 |
| `popup` | `PopupConfig` | — | 预留 |
| `ui` | `UiConfig` | `{ theme: 'auto' }` | `light / dark / auto`、主题变量覆盖、插槽 |
| `callbacks` | `MapPageCallbacks` | — | `onReady / onToolActive / onCoordChange / CallbackOpts` |

### 3.1 ToolbarConfig

| 字段 | 类型 | 说明 |
|---|---|---|
| `position` | `'top-left' \| 'top-center' \| 'top-right' \| 'left' \| 'right' \| 'bottom-left' \| 'bottom-center' \| 'bottom-right'` | 停靠方位 |
| `orientation` | `'horizontal' \| 'vertical'` | 排列方向 |
| `grouped` | `boolean` | 按内置工具分组自动插入分隔线 |
| `collapsed` | `boolean` | 收起为汉堡按钮 |
| `items` | `(BuiltinToolId \| CustomToolDef \| '-')[]` | `'-'` 为手动分隔线 |

内置工具：`zoom-in, zoom-out, reset-view, locate, measure-distance, measure-area, measure-angle, query-point, query-box, swipe, blink, draw, edit, layer-switch, bookmark, timeline, export-image, export-pdf, print, fullscreen`。上述工具均已接入对应实现，具体能力范围见 §9。

### 3.2 CursorCoordConfig（鼠标经纬度栏）

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `format` | `'decimal' \| 'dms' \| 'utm'` | `'decimal'` | 十进制度 / 度分秒 / UTM 投影坐标 |
| `precision` | `number` | `6` | 小数位 |
| `crs` | `'EPSG:4326' \| 'GCJ-02' \| 'BD-09' \| 'CGCS2000'` | `'EPSG:4326'` | 展示坐标系（调用 `shared/coord-transform`） |
| `showLabel` | `boolean` | `true` | 是否显示前缀标签 |
| `prefix` | `string` | — | 自定义前缀 |
| `placeholder` | `string` | `'移动鼠标查看经纬度'` | 鼠标移出地图时的提示 |

### 3.3 LayerDef

```ts
interface LayerDef {
  id?: string;
  name?: string;
  type: 'wms' | 'wmts' | 'wfs' | 'xyz' | 'tms' | 'pmtiles' | 'tilejson'
      | 'geojson' | 'wkt' | 'wkb' | 'kml' | 'gpx' | 'csv' | 'topojson'
      | 'mvt' | 'arcgis-rest' | 'ogc-api-features' | 'ogc-api-tiles'
      | '3d-tiles' | 'i3s' | 'terrain' | 'custom';
  url?: string;
  /** 服务专有参数：WMTS 用 layer/style/matrixSet；WFS 用 typeName/version/strategy 等 */
  params?: Record<string, unknown>;
  data?: unknown;
  style?: StyleInput;
  visible?: boolean;
  opacity?: number;
  minZoom?: number;
  maxZoom?: number;
  zIndex?: number;
  metadata?: Record<string, unknown>;
}
```

`type: 'wmts'` 与 `type: 'wfs'` 在 `addLayer` 中自动路由到对应的 `addWmts` / `addWfs`，`params` 中的服务参数透传。

---

## 4. 样式 Schema

两套语法，由 `StyleResolver.normalize()` 统一到 `LayerStyleSpec` 后再映射到 OL 样式，避免各引擎各写一套解析。

### 4.1 简写版 `SimpleStyleSpec`（兼容 v3 示例）

```ts
{
  type: 'circle' | 'line' | 'fill' | 'symbol' | 'heatmap' | 'raster' | 'fill-extrusion',
  circleRadius, circleColor, circleStrokeColor, circleStrokeWidth,
  fillColor, fillOutlineColor, lineColor, lineWidth, lineDasharray,
  textField, textColor, textSize, textHaloColor, textHaloWidth, textOffset,
  iconImage, iconSize, opacity,
}
```

### 4.2 完整版 `LayerStyleSpec` 与表达式

对齐 MapLibre Style Spec 子集，字段可用 `StyleExpression<T>`：

```ts
const style: StyleRuleFn = (feature) => ({
  type: 'circle',
  circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 0, 6, 100, 15],
  circleColor: ['case', ['>', ['get', 'pop'], 80], '#dc2626', '#2563eb'],
  textField: ['get', 'name'],
});
```

支持算子：`get / has / zoom / literal / case / match / interpolate / step / coalesce / concat / to-number / to-string / + - * / / == != > >= < <= / ! / and / or`。

---

## 5. 核心 API 参考

### 5.1 页面级

| API | 返回 | 说明 |
|---|---|---|
| `createMapPage(container, config)` | `MapPage` | 创建页面；`container` 支持选择器或 `HTMLElement` |
| `page.updateConfig(patch)` | `void` | 动态更新工具条、状态栏、面板、主题、视图、追加图层 |
| `page.getTool(toolId)` | `ToolInstance \| undefined` | 获取工具实例，可 `activate / setDisabled / setActive` |
| `page.on(event, cb)` / `page.off(event, cb)` | `void` | 全局事件订阅与退订 |
| `page.destroy()` | `void` | 停止对比/量算，销毁 shell 与 OL 地图实例，防 WebGL 泄漏 |
| `registerTool(toolDef)` | `void` | 全局注册自定义工具 |

`MapPage` 结构：`{ id, map: MapEngineApi, shell: PageShell, updateConfig, getTool, on, off, destroy }`。

### 5.2 服务加载

| API | 返回 | 说明 |
|---|---|---|
| `addWms(url, params, opts?)` | `LayerHandle` | WMS 瓦片服务 |
| `addWmts(url, layer, opts?)` | `LayerHandle` | WMTS，默认自动拉取 Capabilities 升级数据源 |
| `getWmtsCapabilities(url, opts?)` | `Promise<WmtsCapabilitiesInfo>` | 拉取并解析 Capabilities（按 URL 缓存） |
| `addWmtsFromCapabilities(url, layer, opts?)` | `LayerHandle` | 基于已有 Capabilities 同步构建 WMTS 图层 |
| `addWfs(url, typeName, opts?)` | `LayerHandle` | WFS GetFeature，支持 bbox/all/tile 策略与 WFS-T |
| `wfsTransaction(layerId, changes)` | `Promise<WfsTransactionResult>` | WFS-T 事务写入 |
| `addXyz(url, opts?)` | `LayerHandle` | 通用 XYZ 瓦片 |
| `addGeoJSON(data, opts?)` | `LayerHandle` | GeoJSON 矢量图层 |
| `addWkt(wkt, opts?)` | `LayerHandle` | WKT 单要素 |

`LayerHandle`：`{ id, remove(), update(next), on(event, cb), off(event, cb) }`。

### 5.3 图层管理

| API | 返回 | 说明 |
|---|---|---|
| `addLayer(def, opts?)` | `LayerHandle` | 统一图层入口 |
| `removeLayer(id)` | `void` | 移除图层；`autoGroup` 下组空时自动移除组 |
| `getLayer(id)` | `unknown` | 获取图层定义（含 `id/type/name/params/visible/opacity`） |
| `getAllLayers()` | `unknown[]` | 获取所有非分组图层定义 |
| `setLayerVisible(id, visible)` | `void` | 显隐 |
| `setLayerOpacity(id, opacity)` | `void` | 透明度 0–1 |
| `setLayerStyle(id, style)` | `void` | 更新矢量图层样式 |
| `sortLayers(order)` | `void` | 按 id 数组设置 zIndex |
| `refreshLayer(id)` | `void` | 清空矢量缓存并重新加载（WFS 刷新） |
| `getServiceStatus(id)` | `ServiceStatus` | `'idle' \| 'loading' \| 'loaded' \| 'error'` |
| `setLayerZIndex(id, zIndex, opts?)` | `void` | · 直接设置 zIndex |
| `moveLayerUp(id)` / `moveLayerDown(id)` | `void` | · 上移/下移一层 |
| `moveLayerToTop(id)` / `moveLayerToBottom(id)` | `void` | · 置顶/置底 |
| `setFeatureStyle(layerId, featureId, style)` | `void` | · 单要素样式覆盖，`style=null` 撤销 |
| `setStyleByRule(layerId, ruleFn)` | `void` | · 规则化样式（属性映射） |
| `setLayerFilter(id, filterExpr)` | `void` | · 属性过滤，支持 `StyleExpression<boolean>` 或谓词函数，`null` 清除 |
| `setLayerMinMaxZoom(id, min, max)` | `void` | · 图层可见缩放范围 |
| `setLayerExtent(id, bounds)` | `void` | · 图层范围约束（EPSG:4326 bounds），`null` 清除 |
| `lockLayer(id)` / `unlockLayer(id)` | `void` | · 锁定后阻止显隐/透明度/样式/排序/移除/混合模式变更 |
| `layerGroup(name, ids)` | `LayerGroupHandle` | · 图层组，返回 `{ id, name, layerIds, setVisible, setOpacity, addLayer, removeLayer, remove }` |
| `getLayerGroup(id)` | `LayerGroupHandle \| undefined` | · 按组 id 获取图层组句柄，非组返回 `undefined` |
| `getLayerTree()` | `LayerTreeNode[]` | · 含分组层级的图层树 `{ id, name, visible, opacity, isGroup?, children? }`；组内子图层只出现在对应组节点的 `children` 中，组与顶层图层按 zIndex 排序 |
| `layerSwitch(config)` | `LayerSwitchController` | · 底图切换器，返回 `{ active, setActive, getActive, getOptions, destroy }`；`config.container` 可渲染按钮组 |
| `layerBlend(id, mode)` | `void` | · CSS `mix-blend-mode` 混合模式（`multiply/screen/overlay/...`） |
| `onLayerEvent(id, event, cb)` | `() => void` | · 图层级事件，命名空间 `layer:<id>:<event>`，支持 `change:visible` 等 OL 原生事件，返回退订函数 |
| `getLayerLegend(id)` | `LegendItem[]` | · 图例信息 `{ label, color, shape, range?, note? }`，优先返回专题图分级图例 |

### 5.4 对比编排

| API | 返回 | 说明 |
|---|---|---|
| `swipeCompare(layerA, layerB, opts?)` | `SwipeController` | 卷帘对比，见 §8.3 |
| `stopSwipe()` | `void` | 退出卷帘并恢复原显隐/层级 |
| `blinkCompare(layerA, layerB, interval?)` | `BlinkController` | 闪烁对比（默认 1000ms），退出时恢复原显隐 |
| `stopBlink()` | `void` | 停止闪烁 |
| `addBookmark(name)` / `gotoBookmark(name)` | `void` | 保存/跳转视角书签 |
| `fullscreen()` | `void` | 地图容器全屏切换 |

### 5.5 视图、分析与导出

| API | 返回 | 说明 |
|---|---|---|
| `flyTo(target, opts?)` | `void` | 平滑飞到 `LngLat` 或 `Bounds`，`opts.zoom / opts.duration` |
| `fitBounds(bounds, padding?, opts?)` | `boolean` | 适配范围；`opts` 支持 `padding / maxZoom / duration / animate` |
| `fitToLayer(id, opts?)` | `boolean` | 缩放到指定图层的数据范围（矢量源 / 图层范围 / `bounds`） |
| `fitToLayers(ids, opts?)` | `boolean` | 缩放到多个图层的合并范围 |
| `zoomBy(delta)` | `void` | 相对缩放 |
| `setMinMaxZoom(min, max)` | `void` | 缩放范围约束 |
| `locateMe(opts?)` | `Promise<LngLat>` | 浏览器定位并飞行 |
| `getViewState()` | `{ center, zoom, scale, resolution }` | 视图状态（状态栏数据源） |
| `measureDistance(opts?)` / `measureArea(opts?)` | `void` | 交互测距/测面，结果经 `onSuccess` 回调 |
| `queryByPoint(lng, lat)` / `queryByBox(bounds)` | `GeoJsonFeature[]` | 矢量要素查询 |
| `buffer(wkt, distance, opts?)` | `GeoJsonFeatureCollection` | · 缓冲区（`opts.units` 默认 `kilometers`、`opts.steps`、`opts.addToMap`） |
| `queryByCircle(center, radius, opts?)` | `GeoJsonFeature[]` | · 圆选查询（`radius` 默认米，`opts.units` 可改单位） |
| `queryByPolygon(wkt, opts?)` | `GeoJsonFeature[]` | · 多边形查询 |
| `clip(a, clipRegion, opts?)` | `GeoJsonFeatureCollection` | · 几何裁剪（保留交区） |
| `intersect(a, b, opts?)` / `union(a, b, opts?)` / `difference(a, b, opts?)` | `GeoJsonFeatureCollection` | · 布尔求交/求并/求差；输入支持 WKT / GeoJSON / FeatureCollection |
| `nearestPoint(point, features, opts?)` | `NearestPointResult \| null` | · 最近要素，返回 `{ feature, distance, coordinates, layerId }`；`features` 支持要素数组、FeatureCollection 或图层 id 数组 |
| `exportImage(opts?)` | `Promise<Blob>` | 导出 PNG（跨域瓦片会失败，需 CORS/代理） |
| `printMap()` | `void` | 调用浏览器打印 |

**D14–D18 地形/高程分析（异步）**：高程数据通过 `ElevationSampler` 注入，SDK 不耦合任何特定 DEM 服务；结果均包含 `features: GeoJsonFeatureCollection` 与分级 `legend`，可传 `addToMap: true` 上图并自动接入 `getLayerLegend` / 在线制图图例。

| API | 返回 | 说明 |
|---|---|---|
| `setElevationProvider(sampler)` | `void` | 注入业务高程采样器（同步或异步 `sample(lng, lat)`，可选 `sampleBatch`）；传 `null` 恢复内置合成 DEM |
| `lineOfSight(from, to, opts?)` | `Promise<LineOfSightResult>` | · 通视分析；`opts.observerHeight`（默认 2m）/ `targetHeight` / `earthCurvature`（默认 true）/ `samples`；返回 `visible / blockedAt / maxBlockage / samples` |
| `profile(wkt, opts?)` | `Promise<ProfileResult>` | · 地形剖面；支持 WKT/GeoJSON 线或面外环，`opts.samples / stepMeters`；返回 `points / lengthMeters / minElevation / maxElevation / totalGain / totalLoss / maxSlope`，3D 坐标 LineString |
| `floodSimulate(wkt, height, opts?)` | `Promise<FloodResult>` | · 淹没模拟；`height` 为水位（米），`opts.cols / rows / depthBreaks / colors`；返回淹没栅格面、`floodedAreaM2 / maxDepth / floodRatio` 与水深图例 |
| `slopeAspect(wkt, opts?)` | `Promise<SlopeAspectResult>` | · 坡度坡向；Horn 3×3 差分，`opts.cols / rows / slopeBreaks / colors`；返回坡度分级面、`avgSlope / maxSlope / dominantAspect` 与坡度图例 |
| `skyline(lng, lat, opts?)` | `Promise<SkylineResult>` | · 天际线分析；`opts.observerHeight / directions`（默认 72）/ `maxDistance` / `stepMeters / angleBreaks / angleColors`；返回各方位最大仰角 `rays` 与射线要素 |

DEM 接入示例（顶层已导出 `createSyntheticElevation`、`createTerrariumElevation`、`createRasterElevation` 及五项纯逻辑 `computeProfile / computeLineOfSight / computeFloodSimulate / computeSlopeAspect / computeSkyline`）：

```ts
// 1) 业务自定义 DEM 服务
page.map.setElevationProvider({
  async sample(lng, lat) { return await fetch(`/api/dem?lng=${lng}&lat=${lat}`).then((r) => r.json()); },
});
// 2) Terrarium RGB 瓦片（如 AWS Terrain Tiles）
page.map.setElevationProvider(createTerrariumElevation({
  urlTemplate: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', zoom: 12,
}));
const flood = await page.map.floodSimulate(areaWkt, 360, { addToMap: true, cols: 40, rows: 40 });
console.log(flood.floodedAreaM2, flood.legend);
```

### 5.6 回调与事件

`CallbackOpts<T>`：`onSuccess(result) / onError(SdkError) / onProgress(done, total) / onComplete() / onCancel()`。

全局事件（`page.on` / `page.map.on`）：

| 事件 | payload | 触发时机 |
|---|---|---|
| `click` | `{ lngLat, coordinate, pixel, originalEvent }` | 单击地图 |
| `hover` | `{ lngLat, coordinate, pixel }` | 鼠标移动（状态栏同源） |
| `moveend` | `{ center, zoom }` | 视图移动结束 |
| `zoomend` / `rotateend` | `{ zoom }` / `{ rotation }` | 缩放/旋转结束 |
| `measure` | `{ type, text }` | 量算完成 |
| `swipechange` | `{ layerA, layerB, position?, orientation?, active }` | 卷帘位置变化或退出 |
| `loadstart` / `loadend` | `{ id, type, ... }` | 服务开始/完成加载 |
| `serviceerror` | `{ id, type, error }` | WFS / WMTS Capabilities 加载失败 |
| `layer:change` | `{ id?, action, ... }` | 图层显隐/透明度/样式/层级/排序/锁定/混合模式/分组/底图切换变化 |
| `layer:<id>:<event>` | 图层事件或 payload | `onLayerEvent(id, event, cb)` 注册的图层级事件（含 `change:visible`、`change:opacity`、OL `prerender` 等） |
| `layer:lock` / `layer:unlock` | `{ id }` | 图层锁定/解锁 |
| `analysis` | `{ type, layerId?, data }` | 缓冲/裁剪/布尔运算完成（`addToMap` 时含新图层 id） |

### 5.7 数据上图与交互展示

| API | 返回 | 说明 |
|---|---|---|
| `addWkt(wkt, opts?)` | `LayerHandle` | · WKT 字符串上图 |
| `addWkb(buffer, opts?)` | `LayerHandle` | · 二进制 WKB（`ArrayBuffer` / `Uint8Array` / 十六进制字符串） |
| `addGeoJSON(data, opts?)` | `LayerHandle` | · GeoJSON 上图 |
| `addKml(source, opts?)` | `LayerHandle` | · KML XML / `Document` / URL；URL 异步加载并返回句柄 |
| `addGpx(source, opts?)` | `LayerHandle` | · GPX XML / `Document` / URL；URL 异步加载并返回句柄 |
| `addCoordList(coords, opts?)` | `LayerHandle` | · 坐标数组，`opts.geometryType` 可指定点/线/面，缺省按嵌套深度推断 |
| `addCsvWithCoords(csv, opts?)` | `LayerHandle` | · CSV 带经纬度列，自动探测 `lng/lon/longitude/x/经度` 与 `lat/latitude/y/纬度`；可用 `opts.lngField/latField/delimiter` 覆盖 |
| `addTopoJSON(data, opts?)` | `LayerHandle` | · TopoJSON，`opts.objectName` 指定对象、`opts.layerName` 写入层名字段 |
| `addShapefile(zip, opts?)` | `Promise<LayerHandle>` | · Shapefile zip（`ArrayBuffer` / `Uint8Array` / URL），按需加载 `shpjs` 解析 |
| `addCustomSource(sourceDef, opts?)` | `LayerHandle` | · 自定义数据源，支持 `kind: vector/xyz/tile-wms/ol-source/ol-layer`，可直接传 OL Source/Layer 实例、GeoJSON `features` 数组或 `loader` |
| `removeFeature(id, layerId?)` | `boolean` | · 按要素 id 删除（注册时自动补齐缺失 id） |
| `clearData(kind?)` | `number` | · 清空某图层 id / 某类型（如 `csv`）/ 全部矢量要素，返回清除数 |
| `addLabel(wkt, text, opts?)` | `LayerHandle` | · 按 WKT 生成文字标注：点取自身、线取中点、面取内部点；支持 `textColor/textSize/textHaloWidth/textOffset` |
| `highlight(id, opts?)` | `HighlightHandle \| null` | · 按要素 id 高亮（独立高亮层，zIndex 9999），默认样式按点/线/面几何类型自动切换，返回 `{ id, featureId, clear(), remove() }`；`opts.append` 可叠加 |
| `pickFeature(pixel, opts?)` | `PickedFeature \| null` | · 按像素拾取，返回 `{ feature（含完整几何）, layerId, geometryType, pixel }`；支持 `layerIds` 过滤与 `hitTolerance` |

通用选项 `DataLayerOptions`：`id / name / visible / opacity / zIndex / style / dataProjection(默认 EPSG:4326) / featureProjection(默认 EPSG:3857) / autoFit / onSuccess / onError`。`addLayer(def)` 已按 `def.type` 自动路由 `wkb / kml / gpx / csv / topojson / coord-list / custom`，并复用 `def.data` 与 `def.params`。

**自动定位（autoFit）**：所有数据上图与 WFS / 扩展服务加载完成后统一按数据范围定位。
- `AutoFitOptions`：`padding`（默认 40px）、`maxZoom`（默认 16）、`duration`（默认 350ms）、`animate`（默认 true）。
- `true` 启用默认定位，`false` 关闭，对象可自定义参数；`MapPageConfig.autoFit` / `new OlEngine(el, { autoFit })` 设置全局默认（默认 `true`）。
- 矢量数据（GeoJSON / WKT / WKB / CSV / TopoJSON / 坐标数组 / KML / GPX / Shapefile）与 WFS 首次加载默认自动定位；底图、全局 WMTS/WMS/XYZ 瓦片服务默认不自动缩放，传入 `autoFit: true` 或 `bounds` 后按已知范围定位。
- `autoFit` 与 `bounds` 也可直接写入 `LayerDef` / `WfsOptions` / `WmtsOptions` / `ServiceFetchOptions`。

> XML 解析在浏览器中由 OL `DOMParser` 完成；若宿主环境的 `DOMParser` 不支持 `application/xml`（如 happy-dom / Node SSR），SDK 自动使用内置轻量命名空间 XML 解析器兜底，保证 KML / GPX 字符串可解析。

### 5.8 专题图

| API | 返回 | 说明 |
|---|---|---|
| `addHeatmap(points, opts?)` | `LayerHandle` | · 热力图；`points` 支持 `[lng,lat,weight][]`、坐标数组、`GeoJSON`、`WKT`；`opts.weightField / radius / blur / gradient / opacity` |
| `addCluster(points, opts?)` | `LayerHandle` | · 点聚合；`opts.distance`（像素）/ `minDistance / maxZoom / style / radius / color / textColor` |
| `addChoropleth(geojson, valueField, opts?)` | `LayerHandle & { legend: LegendItem[] }` | · 分级填色；`opts.breaks / classes / colors / noDataColor / outlineColor / fillOpacity / legendTitle`；按分位数自动生成分级与图例 |
| `addGridStat(bounds, cellSize, data, opts?)` | `LayerHandle & { legend: LegendItem[] }` | · 网格统计；`bounds` 经纬度、`cellSize` 米，`data` 支持 `[lng,lat,value][]` / GeoJSON / WKT；`opts.valueField / classes / breaks / colors / maxCells / extruded`（2D 伪拉伸阴影） |
| `addHexbin(points, opts?)` | `LayerHandle & { legend: LegendItem[] }` | · 六边形聚合；`opts.radius`（米，默认 500）/ `valueField / classes / breaks / colors / extruded` |
| `addIsoline(gridData, opts?)` | `LayerHandle & { legend: LegendItem[] }` | · 等值线/等值面；`gridData = { bounds, width, height, values }`（行优先、自北向南、NaN 无值）；Marching Squares 生成等值线、色带与数值标注，`opts.interval / levels / bands / lineColor / colors / showLabels` |

```ts
const choro = page.map.addChoropleth(regions, 'pop', {
  id: 'pop-choro',
  breaks: [30, 60, 100],
  colors: ['#dbeafe', '#93c5fd', '#3b82f6', '#1e3a8a'],
});
console.log(choro.legend); // [{ label, color, shape: 'fill', range, note }]
```

### 5.9 WKT 投影与几何工具（兼容旧版 OL2 SDK）

| API | 返回 | 说明 |
|---|---|---|
| `transformWkt(wkt, fromProjection, toProjection)` | `string` | WKT 坐标系转换；支持 `EPSG:4326`、`EPSG:3857` 及已注册投影，未注册时抛 `INVALID_CONFIG` |
| `getWktBounds(wkt)` | `Bounds` | 提取 WKT 外接矩形 `[west, south, east, north]`（EPSG:4326） |
| `getWktPoints(wkt)` | `LngLat[]` | 提取 WKT 顶点坐标；点返回单点，面返回首环顶点 |
| `getWktArea(wkt, opts?)` | `number` | 球面测地面积，默认平方米；`opts.units` 支持 `meters / kilometers / hectares / acres / squareMiles`，`opts.precision` 指定小数位 |
| `getWktLength(wkt, opts?)` | `number` | 球面测地长度，默认米；`opts.units` 支持 `meters / kilometers / miles / nauticalmiles / feet` |

与旧版 `ATGis.RSP` 对照：`getWktfromO2T` → `transformWkt`，`getBoundsFromWkt` → `getWktBounds`，`getPointArrayFromWkt` → `getWktPoints`，`getGeoAreaByWKT` → `getWktArea`，`getGeoLengthByWKT` → `getWktLength`。SDK 内部统一以 EPSG:4326 交换坐标，因此不再需要 `getWktfrom4326toOwn` / `getWktfromOwnto4326`。

### 5.10 交互绘制标绘（兼容旧版 Custom*Marker / DrawRect）

| API | 返回 | 说明 |
|---|---|---|
| `draw(opts?)` | `DrawHandle` | 开启交互绘制标绘；`opts.type` 支持 `point / line / polygon / circle / rectangle / none`，`opts.layerId` 指定已有矢量图层（缺省自动创建），`opts.style`、`opts.continuous`、`opts.singleFeature`、`opts.name`、`opts.onDraw`、`opts.onDrawEnd`（与 `onDraw` 等价的别名） |

`DrawHandle` 方法：`getType()` / `setType(type)` / `getFeatures()` / `toWkt()` / `undo()` / `clear()` / `destroy()`。每次绘制完成同步触发 `onDraw(geojsonFeature, wkt)`、`onDrawEnd(geojsonFeature, wkt)` 与 `draw:feature` 事件；自动创建的图层纳入图层树管理，可在右侧图层面板控制显隐与透明度。

```ts
const sketch = page.map.draw({
  id: 'my-sketch',
  type: 'polygon',
  style: { type: 'fill', fillColor: 'rgba(249,115,22,0.25)', fillOutlineColor: '#ea580c' },
  onDraw: (feature, wkt) => console.log('绘制完成：', feature.geometry?.type, wkt),
});
sketch.setType('rectangle');
sketch.undo();
console.log(sketch.toWkt());
```

### 5.11 WKT 卫星快视图贴图（兼容旧版 addImage2Layer）

| API | 返回 | 说明 |
|---|---|---|
| `addWktImage(wkt, imgUrl, opts?)` | `WktImageHandle` | 根据任意 WKT 几何贴卫星快视图，图片**非等比拉伸自适应**到 WKT 范围，不限四至矩形；支持旋转、轮廓裁切、自动定位与图层面板控制 |

`WktImageOptions`：`id`、`name`、`dataProjection`（默认 `EPSG:4326`）、`clipToWkt`（默认 `false`，按 WKT 外包框铺满；`true` 时按多边形轮廓裁切，斜四边形/不规则多边形不溢出）、`rotation`（度）、`outline` / `outlineColor`、`placeholderColor`、`autoFit`（默认 `true`）、`opacity`、`zIndex`、`visible`。

`WktImageHandle` 在 `EffectHandle` 基础上提供：`setImage(url)`（多期快视图轮播）、`setWkt(wkt, opts?)`、`getBounds()`、`getWkt()`、`fit()`。同 `id` 重复调用会替换旧贴图，不会重复叠加图层。

```ts
// 旧版 addImage2Layer(id, { bounds: extentwkt, url: browserimg }) 的等价写法
const quick = page.map.addWktImage(
  'POLYGON((116.36 39.86,116.45 39.885,116.43 39.94,116.34 39.915,116.36 39.86))',
  '/images/satellite-quickview.png',
  { id: 'sat-quick', name: '卫星快视图', clipToWkt: true, outline: true },
);
quick.setImage('/images/satellite-quickview-2.png'); // 换一期影像
quick.setWkt('POLYGON((116.34 39.86,116.44 39.86,116.44 39.93,116.34 39.93,116.34 39.86))');
```

图片按 WKT 外包框做 extent→pixel 精确映射，因此不受原图宽高比或当前视口尺寸影响；加载完成前显示占位框，加载失败也不影响其它图层。

---

## 6. WFS 详解

```ts
page.map.addWfs('/mock-ogc/wfs', 'demo:monitor', {
  id: 'demo-wfs',
  name: '监测点',
  version: '1.1.0',                 // 1.0.0 | 1.1.0 | 2.0.0
  outputFormat: 'application/json', // 默认 GeoJSON；也可传 gml / application/gml+xml
  strategy: 'bbox',                 // bbox（默认）| all | tile
  maxFeatures: 1000,
  srsName: 'EPSG:3857',
  dataProjection: 'EPSG:4326',
  cqlFilter: "kind = 'primary'",
  headers: { Authorization: 'Bearer ...' },
  style: { type: 'line', lineColor: '#dc2626', lineWidth: 2 }, // 客户端样式（见下）
  onSuccess: (features) => console.log('本批要素', features.length),
  onError: (err) => console.error(err.code, err.message),
});

// 运行时换样式
page.map.setLayerStyle('demo-wfs', { type: 'circle', circleColor: '#2563eb', circleRadius: 6 });
```

> **WFS 与样式的关系**：OGC WFS 只提供要素数据（GeoJSON / GML），**服务端不返回也不执行样式**（SLD/SE 属于 WMS/SE 规范）。渲染样式完全在客户端由 SDK 的 `opts.style` / `setLayerStyle()` 决定，走统一的 `LayerStyleSpec` 与表达式求值，支持按属性分级设色。不传 `style` 时使用 `DEFAULT_STYLE`（蓝色圆点 + 蓝色描边 + 半透明面填充 + 2px 线）。

### 6.1 请求构造规则

- WFS `1.0.0` / `1.1.0` 使用 `typeName`，`2.0.0` 使用 `typeNames`；`maxFeatures` 在 2.0.0 自动改为 `count`。
- `bbox` 策略按当前视野 extent 请求，附加 `bbox=minx,miny,maxx,maxy,<srsName>`；WFS 1.1.0+ 且 `srsName=EPSG:4326` 时按规范调整为 `lat,lon` 轴序。
- `all` 策略一次性加载；`tile` 策略按 `tileZoom`（默认 4）瓦片网格分块加载。
- `params` 中的键值会覆盖同名自动生成参数，便于接入厂商扩展。

### 6.2 失败与重试

请求失败时抛出/回调 `SdkError`（`CORS_BLOCKED` / `SERVICE_LOAD_FAILED`），同时调用 `source.removeLoadedExtent(extent)` 清除失败范围，下次视野变化会自动重试；服务状态置为 `'error'`，并派发 `serviceerror` 事件。

### 6.3 WFS-T 事务写入

```ts
const result = await page.map.wfsTransaction('demo-wfs', {
  insert: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [116.4, 39.9] }, properties: { name: '新点位' } }],
  update: [{ type: 'Feature', id: 'road.3', geometry: null, properties: { name: '改名' } }],
  delete: [{ type: 'Feature', id: 'road.5', geometry: null, properties: null }],
});
console.log(result.totalInserted, result.insertIds);
```

前置条件：图层 `opts` 需提供 `featureNS`，`featurePrefix` 缺省时从 `typeName` 的命名空间前缀推导；缺失时抛 `INVALID_CONFIG`。事务成功后自动把插入/更新/删除同步到本地 `VectorSource`。

---

## 7. WMTS Capabilities 详解

### 7.1 自动发现流程

`addWmts(url, layer, opts)` 默认执行两阶段构建：

1. **同步返回句柄**：先用 KVP 或 RESTful 模板创建一个兜底 `XYZ` 源，保证调用方拿到句柄后页面不阻塞。
2. **异步升级**：拉取 `?SERVICE=WMTS&REQUEST=GetCapabilities&VERSION=1.0.0`（或 `opts.capabilitiesUrl`），用 OL `WMTSCapabilities` 解析，再通过 `optionsFromCapabilities` 生成精确 `WMTS` 源（`tileGrid / matrixSet / style / format / RESTful template / dimensions` 全部按服务能力生成），调用 `tileLayer.setSource()` 热替换。

可通过 `opts.useCapabilities: false` 关闭自动拉取，或直接传入 `opts.capabilities` 同步构建。Capabilities 按 URL 缓存；请求失败时清理缓存并保留兜底源，不阻塞页面。

### 7.2 获取 Capabilities 摘要

```ts
const cap = await page.map.getWmtsCapabilities(url, { force: false });
console.log(cap.serviceTitle, cap.version);
cap.layers.forEach((l) => {
  console.log(l.identifier, l.title, l.matrixSets, l.styles, l.formats, l.requestEncoding);
});
```

`WmtsCapabilitiesInfo.layers[]` 字段：`identifier / title / abstract / matrixSets / defaultMatrixSet / styles[] / formats[] / dimensions / requestEncoding / tileUrlTemplates / wgs84BoundingBox`。`raw` 为 OL 原始 capabilities 对象，可传给 `addWmtsFromCapabilities`。

### 7.3 完整选项

| 选项 | 说明 |
|---|---|
| `capabilities` | 已解析的 `WmtsCapabilitiesInfo` 或 OL 原始对象，提供时同步构建 |
| `capabilitiesUrl` | 单独指定 Capabilities 文档地址 |
| `useCapabilities` | `false` 跳过自动拉取 |
| `matrixSet` / `projection` / `wmtsStyle` / `format` / `requestEncoding` / `version` | 传给 `optionsFromCapabilities` 精确选择能力与瓦片编码（KVP/REST） |
| `dimensions` / `params` | 附加请求参数，如天地图 `tk`；KVP 下追加查询参数，REST 下替换模板变量 |
| `autoGroup` | `true` 或组名/id，自动创建或复用 `LayerGroup` 收纳同服务图层 |
| `crossOrigin` | 默认 `'anonymous'` |

### 7.4 天地图示例（合规底图）

```ts
// 密钥由使用者自行申请并在运行时填入，禁止内嵌到代码仓库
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

> 注意：WMTS 瓦片由 `<img>` 加载，无法附加自定义 HTTP Header；需要 token 鉴权时通过 `params`/`dimensions` 以查询参数传递，或走后端代理。

---

## 8. 卷帘对比详解

```ts
const controller = page.map.swipeCompare('demo-geojson', 'demo-overlay', {
  position: 50,
  orientation: 'vertical',   // 'vertical' 左右拖动 | 'horizontal' 上下拖动
  labelA: '现状',
  labelB: '规划',
  divider: true,             // 显示可拖拽分割线，默认 true
  bringToFront: true,        // 提到最上层，默认 true
  onSuccess: (c) => console.log('卷帘已开启', c.id),
});

controller.setPosition(35);          // 编程设置分割比例 0–100
console.log(controller.getPosition());
controller.stop();                   // 或 page.map.stopSwipe()
```

### 8.1 实现原理

在**同一张地图**上，对两个对比图层分别注册 OL 图层级 `prerender` / `postrender` 处理函数（`precompose` / `postcompose` 在 OL 10 中是地图级事件，挂在图层上不会触发）：在图层自身画布上 `save() → rect().clip()`，`postrender` 时 `restore()`。图层 A 只保留分割线左侧（或上侧）的绘制区域，图层 B 只保留右侧（或下侧），裁剪坐标按 `frameState.pixelRatio` 换算为设备像素。两者区域互补，因此不需要克隆地图或第二渲染器，视图天然同步。

分割线是插入地图 viewport 的可拖拽 DOM 元素：命中区宽 14px（视觉细线 2px，由 `::before` 绘制），中部为 32px 圆形手柄；`pointerdown` 阻止冒泡以免触发 OL 拖拽平移，拖拽期间在 `window` 上监听 `pointermove / pointerup / pointercancel`（不单纯依赖 `setPointerCapture`），退出对比时统一清理监听器，支持鼠标与触摸。

### 8.2 控制器与事件

`SwipeController`：`{ id, setPosition(pct), getPosition(), stop(), remove(), on(event, cb), off(event, cb) }`。位置变化时派发 `swipechange`，退出时派发 `{ active: false }` 并恢复两图层原有显隐与 `zIndex`。重复调用 `swipeCompare` 会先停止上一次对比。

### 8.3 工具条一键启用

在 `MapPageConfig` 中配置 `compare`，工具条加入 `'swipe'` / `'blink'` 即可切换开关，无需手写调用：

```ts
createMapPage('#map-root', {
  engine: 'ol',
  compare: { layerA: 'demo-geojson', layerB: 'demo-overlay', position: 50 },
  toolbar: { position: 'top-right', items: ['swipe', 'blink'] },
  layers: [/* ... */],
});
```

未配置 `compare` 时，工具自动取图层列表最后两个图层；不足两个图层时给出提示。切换工具条（`updateConfig({ toolbar })`）或销毁页面时会自动退出对比。

---

## 9. 错误码与实现矩阵

### 9.1 错误码（`SdkError`）

| code | 含义 |
|---|---|
| `CONTAINER_NOT_FOUND` | 地图容器选择器或元素不存在 |
| `ENGINE_UNSUPPORTED` | 引擎初始化失败 |
| `CAPABILITY_UNSUPPORTED` | 当前引擎/样例未实现该能力 |
| `SERVICE_LOAD_FAILED` | 服务请求或解析失败（含 HTTP 非 2xx） |
| `CORS_BLOCKED` | 跨域拦截（fetch 抛 `TypeError`） |
| `INVALID_CONFIG` | 参数缺失或非法（如重复 id、缺 `featureNS`、capabilities 无该图层） |
| `TIMEOUT / INVALID_COORD / INVALID_STYLE / TOOL_NOT_REGISTERED / DISPOSED / UNKNOWN` | 预留标准错误码 |

`SdkError` 携带 `code / message / cause / context`，便于埋点与自动降级。

### 9.2 OL 样例实现矩阵

| 类别 | 已实现 | 预留/未实现 |
|---|---|---|
| 页面壳 | `createMapPage`、`updateConfig`、`registerTool`、`destroy`、9 方位工具条、鼠标经纬度、比例尺、图层面板、明暗主题、4 套预设、要素点击弹窗（`popup` 配置）、`ui.slots` / `ui.cssVars` / `ui.customCss` 自定义插槽与作用域样式 | — |
| 数据上图 | `addWkt`、`addWkb`、`addGeoJSON`、`addKml`、`addGpx`、`addCoordList`、`addCsvWithCoords`、`addTopoJSON`、`addShapefile`、`addCustomSource`、`removeFeature`、`clearData` | — |
| 服务 | `addWms`、`addXyz`、`addGeoJSON`、`addWkt`、`addWmts` + Capabilities、`addWmtsFromCapabilities`、`getWmtsCapabilities`、`addWfs`（bbox/all/tile + GeoJSON/GML）、`wfsTransaction`、`addWcs`、`addWps`、`addCsw`、`addMvt`、`addTms`、`addArcgisRest`、`addPmtiles`、`addTileJson`、`addOgcApiFeatures/Tiles/Maps/Coverages`、`addServiceBatch`、`getServiceStatus` | `add3dTiles`/`addI3s`/`addTerrain` 属三维引擎能力，OL 2D 抛 `CAPABILITY_UNSUPPORTED`（见 Cesium API 文档） |
| 纹理 | `addPatternFill`、`addWktImageTrack`、`addImageOverlay`、`addWktImage`、`addMarkerIcon`、`addSpriteAnimation`、`addVideoOverlay` | — |
| 动效 | `addFlowLine`、`addPulsePoint`、`addFlyLine`、`addRadarScan`、`addWaterWave`、`pauseEffect`、`resumeEffect` | — |
| 三维 | `initThreeScene`、`addThreeModel`、`addThreePrimitive`、`syncCameraWithMap`、`addPointCloud`、`addPointCloudStyle`、`addParticleEffect`、`addTubeFlow`、`addClippingPlane`、`addModelAnimation`、`addInstancedMesh`、`addShaderMaterial`、`addPostProcess`、`pickThreeObject`、`disposeThreeScene`（独立 Three.js 按需包） | — |
| 大数据 | `initDeckLayer`、`addScatterplotLayer`、`addArcLayer`、`addLineLayer`、`addPolygonLayer`、`addIconLayer`、`addTextLayer`、`addPathLayer`、`addTripLayer`、`addGeoJsonLayer`、`addTileLayer`、`addL7Layer`、`setLayerPickable`、`onLayerHover`、`onLayerClick`、`updateLayerData`、`disposeDeckLayer`（独立 deck.gl 按需包） | — |
| 图层 | `addLayer`、`removeLayer`、`getLayer`、`getAllLayers`、显隐/透明度/样式/排序、`refreshLayer`、`getServiceStatus`、`autoGroup`、`setLayerZIndex`、`moveLayerUp/Down/ToTop/ToBottom`、`setFeatureStyle`、`setStyleByRule`、`setLayerFilter`、`setLayerMinMaxZoom`、`setLayerExtent`、`lockLayer/unlockLayer`、`layerGroup`、`layerSwitch`、`layerBlend`、`onLayerEvent`、`getLayerLegend`、图层树嵌套拖拽与 `opts.draggable` | — |
| 编排 | `swipeCompare`、`stopSwipe`、`blinkCompare`、`stopBlink`、`overviewMap`、`addBookmark`/`gotoBookmark`、`fullscreen`、`multiPaneLayout`、`syncMaps`、`differenceHighlight`、`insetMap`、`magnifier`、`responsiveLayout` | — |
| 时间轴 | `createTimeline`（含 `addFrames`/`play`/`pause`/`stop`/`seek`/`setSpeed`/`setLoop`/`setRange`/`onTick`/`getCurrentTime`/`bindTimelineToLayers`/`sync`）、`createViewportTimeline`（视口驱动大数据量通用组件）、`addTimeSeriesService`、`addMovingFeature`、`addTrajectoryPlayback`、`exportTimelineFrames` | — |
| 视图 | `flyTo`、`fitBounds`、`zoomBy`、`setMinMaxZoom`、`rotateView`、`resetRotation`、`locateMe`、`getViewState`、`getBounds`、`viewHistory`、`lockView`/`unlockView`、`animateAlong`、`showLocation`、`setLocateStyle`、`trackLocation`/`stopTracking`/`followLocation`、`getCurrentPosition`、`addressToCoord`、`coordToAddress` | 俯仰控制 |
| 分析 | `measureDistance`、`measureArea`、`measureAngle`、`queryByPoint`、`queryByBox`、`buffer`、`queryByCircle`、`queryByPolygon`、`clip`、`intersect`、`union`、`difference`、`nearestPoint`、`lineOfSight`、`profile`、`floodSimulate`、`slopeAspect`、`skyline`（D14–D18 高程分析，`ElevationSampler` 注入 DEM） | — |
| 专题图 | `addHeatmap`、`addCluster`、`addChoropleth`、`addGridStat`、`addHexbin`、`addIsoline`（均含图例） | — |
| 交互 | `addPopup`、`addLabel`、`highlight`、`hoverTooltip`、`pickFeature`、`addContextMenu`、`selectMode`、`editFeature`、`snapToFeature`、`draw`（点/线/面/圆/矩形标绘）、`featureclick` / `selectchange` / `featurechange` / `draw:feature` 事件 | — |
| WKT 工具 | `transformWkt`、`getWktBounds`、`getWktPoints`、`getWktArea`、`getWktLength` | — |
| 导出 | `exportImage`、`exportPdf`、`printMap`、`toGeoJSON`、`toWkt`、`toKml`、`getFeaturesInExtent`、`serializeState`、`restoreState` | — |
| 样式 | `SimpleStyleSpec`、`LayerStyleSpec` 子集、表达式求值、OL 样式映射、命名图标精灵（`sprite://`）、线性/径向渐变填充、程序化与图片图案填充 | — |
| 引擎划分 | 本页仅覆盖 `webgis-sdk/ol`（默认入口）与 OL 上的 `webgis-sdk/three` 扩展；Cesium 3D 引擎独立见 `docs/api/cesium.md` | Leaflet / MapLibre 引擎按契约后续接入 |

---

## 10. 合规与生产提示

1. **密钥隔离**：天地图等服务的 key 必须由业务方运行时注入，禁止写入代码与仓库；建议配置 Referer 白名单，商用场景走后端代理。
2. **底图合规**：境内项目使用天地图等具备审图资质的合规底图，不得直连 OSM 等境外瓦片。
3. **坐标系**：当前视图为 EPSG:3857，基础经纬度为 EPSG:4326；展示层已支持 GCJ-02 / BD-09 / CGCS2000 转换，服务端数据投影通过 `dataProjection` 指定。CGCS2000 等自定义投影接入 OL 时需先注册 proj4 定义。
4. **跨域与重试**：瓦片与 WFS 请求需服务端开启 CORS 或经代理转发；WFS 失败范围会自动清除以便重试。
5. **生命周期**：页面卸载务必调用 `page.destroy()`，避免 WebGL 上下文、定时器与 DOM 监听器泄漏。

---

## 11. 公开可调用服务清单（无需 key，已实测）

| 服务 | 地址 | 协议 | 说明 |
|---|---|---|---|
| 国家基础地理信息中心 · 天地图公开要素服务 | `https://gisserver.tianditu.gov.cn/TDTService/wfs` | OGC WFS 2.0.0 / GeoJSON | **无需 tk、`Access-Control-Allow-Origin: *`**，浏览器可直接调用；数据来源为 1:100 万地形数据（2017 版），EPSG:4326 / EPSG:3857 均可 |

可用图层（GetCapabilities 实测 10 个）：

| typeNames | 内容 | 几何类型 |
|---|---|---|
| `TDTService:LRDL` | 公路（北京视野约 499 条） | MultiLineString |
| `TDTService:LRRL` | 铁路 | MultiLineString |
| `TDTService:HYDL` | 水系线（北京视野约 207 条） | MultiLineString |
| `TDTService:HYDA` | 水系面 | MultiPolygon |
| `TDTService:RESA` | 居民地及设施面 | MultiPolygon |
| `TDTService:RESP` | 居民地及设施点 | MultiPoint |
| `TDTService:BOUA` / `BOUL` | 行政区面 / 线 | Polygon / LineString |
| `TDTService:AANP` / `AGNP` | 地名点 / 地名面 | Point / Polygon |

调用示例（Demo 顶部已接好下拉选择与「加载公开 WFS」「公开数据卷帘」按钮）：

```ts
page.map.addWfs('https://gisserver.tianditu.gov.cn/TDTService/wfs', 'TDTService:LRDL', {
  id: 'pub-lrdl',
  name: '天地图公开 · 公路',
  version: '2.0.0',
  strategy: 'bbox',
  count: 40,                      // 必须限流：HYDL 全量 22.5 万条
  style: { type: 'line', lineColor: '#dc2626', lineWidth: 2 },
  onSuccess: (features) => console.log('本批要素：', features.length),
  onError: (err) => console.error(err),
});

// 用两份公开数据做卷帘（左：行政区划面，右：公路），拖动分割线即可验证
page.map.addWfs('https://gisserver.tianditu.gov.cn/TDTService/wfs', 'TDTService:BOUA', {
  id: 'pub-boua',
  name: '天地图公开 · 行政区划面',
  version: '2.0.0',
  strategy: 'bbox',
  count: 40,
  style: { type: 'fill', fillColor: '#0d948866', fillOutlineColor: '#0d9488' },
});
page.map.swipeCompare('pub-boua', 'pub-lrdl', {
  labelA: '行政区划面 BOUA（公开 WFS）',
  labelB: '公路 LRDL（公开 WFS）',
});
```

**注意事项**：

- 服务端有 WAF，避免高频并发；演示务必带 `bbox` + `count`，不要整层拉取。
- WFS 要素服务不含底图瓦片；无 key 时可直接叠加这些公开矢量要素查看效果，需要合规底图时填入自行申请的天地图 key（`console.tianditu.gov.cn`）。
- WMTS 底图（天地图 `vec_w` / `img_w` 等）全部需要 `tk`，无 key 会被 WAF 拦截（HTTP 418），不能内嵌有效密钥到前端代码。
- 署名建议标注「数据来源：国家基础地理信息中心」，遵守天地图服务条款。

---

## 12. 补充交互与能力说明

### 12.1 交互测角

```ts
page.map.measureAngle({
  onSuccess: (text) => console.log('夹角', text), // 如 "90.0°"
  onError: (err) => console.error(err.code, err.message),
});
```

依次点击三个点，以第二点为顶点计算夹角（`maxPoints: 3`）。点数不足或相邻点重合时回调 `INVALID_CONFIG`，同时派发 `measure` 事件 `{ type: 'LineString', text }`。

### 12.2 弹窗与要素点击（`popup` 配置）

```ts
const handle = page.map.addPopup([116.397, 39.908], '<b>天安门</b>', {
  anchor: 'bottom', maxWidth: 300, closeOnMapClick: true,
});
handle.update('<b>已更新</b>');
handle.setPosition([116.4, 39.91]);
handle.remove();
```

`MapPageConfig.popup` 控制点击矢量要素时自动弹出属性表：`{ enabled, anchor, maxWidth, closeOnMapClick, titleField, fields }`；属性 HTML 全部转义，避免 XSS。引擎在 `singleclick` 命中要素时派发 `featureclick` 事件 `{ lngLat, layerId, properties, geometryType }`，页面壳据此渲染弹窗。关闭弹窗派发 `popupclose`，`page.destroy()` 会清理全部弹窗。

### 12.3 鹰眼与视图旋转

```ts
const el = page.map.overviewMap({ enabled: true, collapsed: false, size: [180, 120] });
page.map.overviewMap({ enabled: false }); // 关闭并移除容器

page.map.rotateView(30);                  // 角度制，默认 300ms 动画
page.map.resetRotation();                 // 归零
console.log(page.map.getViewState().rotation);
```

鹰眼复用主图瓦片源的图层副本（共享瓦片缓存，不额外请求境外瓦片）；`getViewState()` 现在返回 `rotation`（度）。

### 12.4 数据反导与状态序列化

```ts
const fc = page.map.toGeoJSON('demo-geojson'); // FeatureCollection（EPSG:4326）
const snapshot = page.map.serializeState();    // { center, zoom, rotation, layers: [...] }
page.map.restoreState(snapshot);               // 恢复视图与图层显隐/透明度/zIndex
```

`toGeoJSON` 对非矢量图层抛 `INVALID_CONFIG`；`restoreState` 仅应用快照中存在的图层，忽略已删除图层。

### 12.5 契约测试矩阵

新增 `tests/` 与 `npm test`（Vitest + happy-dom），共 **329 项测试**：

| 测试文件 | 覆盖内容 |
|---|---|
| `tests/contracts.test.ts` | `ShellCapabilityContract` 35 项 + 核心 API 152 项在 OL 引擎上的实现契约、预设合并、入口错误码 |
| `tests/style-resolver.test.ts` | 简写归一化、表达式求值（`get/case/match/interpolate` 等）、OL 样式映射 |
| `tests/coord-transform.test.ts` | WGS84/GCJ-02/BD-09 转换、DMS/UTM 与状态栏格式化 |
| `tests/data-and-interaction.test.ts` | 10 项数据解析（含最小合法 shapefile zip）与交互 |
| `tests/analysis-and-layers.test.ts` | 8 项几何分析、3 项专题图、17 项图层操作行为验证 |
| `tests/timeline-export-composition.test.ts` | 4 项导出反导、17 项时间轴与时空、6 项编排、11 项定位与视图行为验证 |
| `tests/effects-services-extensions.test.ts` | 纹理贴图 6 项、动态效果 7 项、扩展服务 16 项、三维扩展 15 项（含点云解析）、大数据可视化 17 项行为验证 |
| `tests/interaction-and-shell.test.ts` | 悬停提示、右键菜单、选择模式、顶点编辑、捕捉吸附、绘制工具与图层树拖拽排序 |
| `tests/viewport-timeline.test.ts` | 视口时间轴纯逻辑 20 项（归一化、粒度自适应、桶聚合、显著变化、虚拟窗口、LRU、缓存键、播放序列与高密度自适应布局） |

测试不仅防止回归，也是 v3「通过测试才允许宣称支持」的契约锁：第二引擎接入时复用 `contracts.test.ts` 的能力矩阵即可验证一致性。

---

## 13. 数据解析、空间分析与图层能力

按「数据进得来 → 点得中标得出 → 可查询可分析可着色」的依赖顺序推进：

- **数据解析与上图**：见 §5.7，新增 `src/types/data.ts`、`src/shared/data-parsers.ts`、`src/engines/ol/ol-data.ts`、`src/engines/ol/xml-fallback.ts`。
- **空间分析、专题图与图层操作**：
 - 纯逻辑：`src/shared/geometry-analysis.ts`（基于 `@turf/*` 按需包的缓冲、布尔运算、相交判定、最近要素）；
 - 引擎桥接：`src/engines/ol/ol-analysis.ts`（WKT/GeoJSON/EPSG:4326↔3857 转换）；
 - 类型契约：`src/types/analysis.ts`；
 - OL 引擎：`src/engines/ol/ol-engine.ts` 新增 28 个方法，并修补 OL `VectorSource.forEachFeature` 回调返回 truthy 会提前中断遍历的隐患。
- **Demo 入口**：`index.html` / `demo/main.ts` 新增「D 几何分析 / E 专题图 / J 图层操作」按钮行，一键查看缓冲上图、空间查询、热力/聚合/分级填色、单要素样式/过滤/锁定/图层组效果。

---

## 14. 导出、时间轴、编排与视图能力

按「时间维 → 多视图编排 → 导出闭环与定位视图」推进，完成后相关能力全部落地。

### 14.1 导出与反导

| API | 签名 | 说明 |
|---|---|---|
| `exportPdf(opts?)` | `Promise<Blob>` | 零重型依赖，将当前地图 JPEG 画布封装为单页 PDF 1.4（`src/shared/pdf-writer.ts`）；`autoDownload: false` 仅返回 Blob |
| `toWkt(id)` | `string \| string[] \| null` | 传要素 ID 返回 WKT 字符串，传图层 ID 返回该层全部要素的 WKT 数组；坐标保留 8 位小数 |
| `toKml(layerId, opts?)` | `string` | 导出 KML 字符串，`autoDownload: true` 时触发下载 |
| `getFeaturesInExtent(bounds, opts?)` | `GeoJsonFeature[]` | 取范围内要素（EPSG:4326），`properties.layerId` 标明来源图层；`opts.layerIds` 可限定图层 |

`exportImage` 同时支持 `format: 'image/png' | 'image/jpeg'`、`quality`、`autoDownload`，无 Canvas 宿主环境（SSR/单测）降级为空白画布避免挂起。

### 14.2 时间轴与时空

新增 `src/types/timeline.ts`、`src/shared/timeline-core.ts`（纯逻辑时钟 `TimelineClock`）、`src/engines/ol/ol-timeline.ts`：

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
// 多时间轴联动
tl.sync(otherTimeline);
// 逐帧导出 PNG/JPEG 序列
const frames = await map.exportTimelineFrames({ format: 'image/png' });
```

- `createTimeline` 返回 DOM 控制器（`wgs-timeline` 组件：播放/暂停/停止/滑块/时间标签/倍速/循环），含 `addFrames`、`play`、`pause`、`stop`、`seek`、`setSpeed`、`setLoop`、`setRange`、`onTick`、`getCurrentTime`、`getFrames`、`getStatus`、`bindTimelineToLayers`、`sync`、`update`、`on/off`、`remove`。
- 1x 速度下每 1000ms 真实时间推进一个帧间隔；`mode: 'accumulate'` 显示 `t <= 当前时刻` 的要素，`mode: 'frame'` 仅显示当前帧窗口（通过图层渲染期时间绑定 `setLayerTimeBinding` 实现）。
- `addTimeSeriesService(config)` 按时相自动切换 WMS/WMTS/XYZ 图层；`addMovingFeature(track, opts)` 按时间插值移动点；`addTrajectoryPlayback(track, opts)` 额外绘制轨迹线并触发 `onEnd`。

#### 14.2.1 视口驱动大数据量时间轴（独立通用组件）

`createViewportTimeline(page, options)` 与 `createTimeline` 并存，面向「按地图可视范围检索 + 时间节点可能上万」的场景。SDK 只识别 `time` 字段，其余全部为不透明业务属性；组件不落图、不解释业务字段，选中后通过 `onSelect` 交出 `{ time, bucket, datum, candidates, extent, filters }`，由业务自行处理。设计详见 [`docs/viewport-timeline-plan.md`](./viewport-timeline-plan.md)。

```ts
import { createViewportTimeline } from 'webgis-sdk';

const tl = createViewportTimeline(page, {
  provider: myProvider, // 业务实现 ViewportDataProvider：query / fetchCandidates? / fetchOptions?
  filters: [
    { kind: 'select', key: 'category', label: '类别', options: [{ value: 'A', label: 'A 类' }] },
    { kind: 'select', key: 'source', label: '来源', dynamic: true },
    { kind: 'range', key: 'resolution', label: '分辨率', min: 0, max: 30, suffix: 'm' },
    { kind: 'dateRange', key: 'date', label: '日期' },
    { kind: 'custom', key: 'keyword', label: '自定义', mount(host, api) { /* ... */ } },
  ],
  onSelect(e) { /* 拿到属性自行处理，SDK 不落图 */ },
});
```

- 视口联动：`page.map.getBounds()` 提供当前可视范围（EPSG:4326），`moveend` 防抖 + 显著变化门控后作为 `ViewportQuery.extent` 传给数据源；`minZoom`、`viewBounds`、`paddingRatio` 可配。
- 高密度展示：底部**密度概览条**以固定宽度 canvas 绘制全量时间分布，点击定位、拖框聚焦；主轨道宽度由视口宽与缩放倍率决定（不再随节点数线性拉长），节点过密时自动切换为密度柱并将相邻桶合并为视口宽度同阶的像素热区；提供「适配 / 放大 / 缩小」与 `zoomLevels`、`minColumnWidth` 选项，句柄新增 `getZoom/setZoom/setTimeRange/getTimeRange`。聚焦后把可视时间窗写入 `ViewportQuery.timeRange` 下推给数据源，实现视口 + 时间窗双重裁剪。
- 大数据量：支持服务端直接给时间桶（`buckets`）或明细（`items` 由组件聚合），自适应时间粒度、两阶段加载（选中才拉 `fetchCandidates`）、虚拟窗口二分定位、LRU 缓存、请求序号 + `AbortController` 防竞态。
- 交互：播放/暂停/上下节点/速度/循环（默认按节点序列步进）、游标拖动、轨道横向拖拽、注册式过滤控件（默认折叠，操作栏下一行仅显示筛选图标，点击图标展开检索区域；支持 `filtersCollapsed` 覆盖）、属性摘要点击展开、分页「加载更多」（无更多数据时隐藏，加载中独立计数复位，避免视口重载打断后持续转圈）；`destroy()` 统一解绑所有监听。

### 14.2.2 在线制图出图（参考 ol-ext PrintDialog）

新增 `src/types/map-composer.ts`、`src/shared/map-composer-core.ts`、`src/engines/ol/ol-map-composer.ts`、`src/shell/map-composer.css`，示例 `example.html?demo=map-composer`：

```ts
const composer = sdk.createMapComposer(page, {
  open: true,
  config: {
    paper: 'A4', orientation: 'landscape', marginMm: 10, dpi: 150,
    scaleMode: 'fit', // 或 'scale' + scaleDenominator: 10000
    title: '在线制图出图示例', subtitle: '幅面 · 比例尺 · 图例 · 指北针 · 经纬网',
    credit: 'WebGIS SDK', watermark: '内部资料',
    legend: true, legendAnchor: 'bottom-right', northArrow: true, grid: true,
  },
  onExport(blob, format) { console.log(format, blob.size); },
});
await composer.exportBlob('pdf'); // 'png' | 'jpeg' | 'pdf'
```

- 幅面：A0/A1/A2/A3/A4/A5/Letter/屏幕/自定义，横纵方向、边距（mm）、DPI（96/150/300）；适配当前视口或指定 1:N 比例尺，按 `denominator × 0.0254 / dpi` 换算地面分辨率。
- 离屏重渲染：克隆主图可见图层（共享 source，不改主图状态）挂到视口外隐藏容器，按出图尺寸与比例尺渲染后合成图面；`LayerDef.legend` 与专题图自动图例统一由 `getLayerLegend(id)` 汇总。
- 图面整饰：主/副标题、图例（fill/line/circle/gradient，叠绘在地图框内部，支持 `legendAnchor` 四角定位，自动按高度截断并与指北针/比例尺避让）、随主图旋转的指北针、整刻度比例尺条、经纬网与边缘坐标标注、斜向水印、署名与图廓。
- 实时预览：面板宽 620px，参数输入或地图平移/缩放后 60ms 防抖自动刷新大预览；支持导出 PNG / JPEG / PDF（零依赖 `jpegToPdf`，按纸张毫米输出 pt 页面）与新窗口打印。句柄提供 `getConfig/setConfig/open/close/isOpen/render/exportBlob/exportImage/print/destroy`。

### 14.2.3 OL 2D 剩余能力补齐

新增 `src/types/thematic.ts`、`src/shared/thematic-core.ts`、`src/engines/ol/ol-thematic.ts`、`src/shared/sprite-registry.ts`，示例 `thematic-grid-hex` / `thematic-isoline` / `style-sprite-gradient` / `shell-slots`：

- 专题图 E4/E5/E6：`addGridStat` / `addHexbin` / `addIsoline` 均返回 `LayerHandle & { legend }` 并接入 `getLayerLegend` 与制图图例；纯逻辑 `computeGridStat` / `computeHexbin` / `computeIsolines` / `classifyValues` 可直接由业务复用；`extruded` 在 2D 引擎中以东南向阴影面表达拉伸强度（真实三维柱属 Cesium 引擎能力）。
- 图标精灵：通过 `page.map.sprites.register(name, { url | svg | spriteUrl + offset/size })` 或 `sdk.createSpriteRegistry()` 注册，样式中 `iconImage: 'sprite://name'` 解析，支持 `iconAnchor / iconRotate / iconOffset / iconAllowOverlap / iconRotationAlignment`；雪碧图切片异步就绪后自动触发重绘。
- 渐变与图案填充：`fillGradient` / `lineGradient` 支持线性与径向渐变（归一化 0~1 坐标 + stops），`fillPattern` / `linePattern` 支持 `hatch / dots / grid` 程序化图案与图片 URL；基于 CanvasGradient / CanvasPattern / OL PatternDescriptor 实现。
- 页面壳自定义 CSS 插槽：`ui.slots` 支持 `toolbar:top-right`、`statusbar:left`、`map:bottom-right` 或四角简写；`ui.cssVars` 注入作用域主题变量，`ui.customCss` 注入页面壳 root 内的 `<style>`；`updateConfig({ ui })` 可按需动态更新。

### 14.3 编排补齐

新增 `src/types/composition.ts`、`src/engines/ol/ol-composition.ts`：

- `multiPaneLayout(config)`：2 屏及以上 CSS Flex 多窗格，每窗格独立 OL `Map` 并共享源（避免重复请求），默认继承底图并启用缩放/拖拽交互；`sync: true` 时主图与所有窗格双向联动，返回 `panes` / `syncEnabled` / `setLayout` / `setSync(enabled)` / `remove`。
- `syncMaps(maps, opts)`：逐帧监听 `change:center` / `change:resolution` / `change:rotation`（并辅以 `moveend` 兜底）实时同步中心点/缩放/旋转，带重入保护；`bidirectional: false` 时仅首图作为同步源。
- `differenceHighlight(geoA, geoB, opts)`：基于 `@turf/difference` 计算 A−B 并以红色半透明覆盖层上图，返回 `result` 与 `remove()`。
- `insetMap(bounds, opts)`：画中画，默认 `sync: true` 跟随主图视野平移/缩放并用红框标出主图当前范围；`setSync(false)` 可固定显示 `bounds` 总览，`zoomDelta` 控制相对缩放级数差。
- `magnifier(lng, lat, factor, opts)`：圆形放大镜，默认 `followView: true` 实时跟随主图平移/缩放并保持 `setPosition` 设定的相对偏移，`followCursor: true` 时跟随鼠标。
- `overviewMap(opts)`：鹰眼控件实时跟随并复用离线经纬网底图（无 key 时也可见）。
- `responsiveLayout()`：`ResizeObserver` 触发 `map.updateSize()`，返回可停止句柄。

### 14.4 定位与视图扩展

新增 `src/types/location.ts`、`src/engines/ol/ol-location.ts`（`OlLocationController`）：

- `viewHistory()`：视图栈（最多 50 条）前进/后退/清空；`lockView(opts)` / `unlockView()` 禁用或按 `allowPan/allowZoom/allowRotate` 放行地图交互。
- `animateAlong(path, opts)`：沿 LineString/WKT/坐标数组插值漫游，支持 `duration`、`zoom`、`followBearing` 与 `stop/pause/resume`。
- `showLocation` / `setLocateStyle` / `trackLocation` / `stopTracking` / `followLocation` / `getCurrentPosition`：定位点（可脉冲动画）与持续定位；无浏览器定位能力时可通过 `provider` / `watchProvider` 注入。
- `addressToCoord` / `coordToAddress`：默认走公开 Nominatim（可替换为合规自建端点），同样支持 `provider` 注入，回调 `onSuccess` / `onError`。

### 14.5 Demo 入口

示例页涵盖 PDF/WKT/KML/范围要素、时间轴、轨迹回放、逐帧导出、分屏联动、差异高亮、画中画与放大镜、定位与视图、响应式自适应。

---

## 15. 纹理动效、扩展服务与三维大数据能力

### 15.1 纹理贴图

| API | 实现要点 |
|---|---|
| `addPatternFill(wkt, imgUrl, opts?)` | 程序化斜线纹理即时兜底，图片加载完成后升级为 OL `CanvasPattern`；`tileSize` / `adaptive` 随分辨率自适应 |
| `addWktImageTrack(wkt, imgUrl, opts?)` | 沿 LineString 按像素间距采样，逐点旋转贴合线方向；`spacing` / `followLine` / `offset` |
| `addImageOverlay(bounds, imgUrl, opts?)` | `ImageLayer` + `ImageCanvasSource`，支持 `rotation` 与 `mode='ground'`，图片未就绪时绘制占位框 |
| `addMarkerIcon(lng, lat, iconUrl, opts?)` | OL `Icon` 样式，支持 `anchor` / `size` / `scale` / `rotation` / `offset` |
| `addSpriteAnimation(lng, lat, frames, opts?)` | 序列帧轮播，`fps` / `frameSize` / `loop` / `speed` |
| `addVideoOverlay(bounds, videoUrl, opts?)` | `<video>` 帧驱动 `ImageCanvasSource.changed()`，静音自动播放，销毁时释放视频资源 |

### 15.2 动态效果

所有动态效果通过自定义 `Layer.render` 返回 Canvas 元素，由共享 RAF 驱动，纳入统一图层管理（显隐/透明度/层级/移除）：

- `addFlowLine(wkt, opts?)`：沿线分段拖尾光流 + 发光头点（`speed` / `trailLength` / `count` / `glow`）
- `addPulsePoint(lng, lat, opts?)`：多圈脉冲扩散（`maxRadius` / `duration` / `rings`）
- `addFlyLine(from, to, opts?)`：二次贝塞尔弧线飞行（`arcHeight` / `duration` / `trailRatio` / `loop`）
- `addRadarScan(lng, lat, opts?)`：扇形渐变扫描，`mode='2d' | '3d'`（3D 透视压扁）
- `addWaterWave(wkt, opts?)`：多边形裁剪内的动态正弦水波纹
- `pauseEffect(id)` / `resumeEffect(id)`：统一暂停/恢复，返回值表示是否命中；动效句柄同时提供 `pause()` / `resume()` / `stop()`

### 15.3 服务补齐

| API | 实现要点 |
|---|---|
| `addWcs(url, coverage, opts?)` | WCS 2.0.1 `GetCoverage`，GeoTIFF 走 `ol/source/GeoTIFF` + `WebGLTile`，PNG/JPEG 走 `ImageStatic` |
| `addWps(url, processId, opts?)` | WPS `Execute` 请求与状态轮询，返回 `status()` / `getResult()` / `cancel()` / `remove()` |
| `addCsw(url, query, opts?)` | CSW 2.0.2 `GetRecords`，解析 `Record` / `MD_Metadata` 返回 `CswResult`（不渲染） |
| `addMvt(url, style, opts?)` | MapLibre Style JSON 经 `ol-mapbox-style` 的 `MapboxVectorLayer` 渲染；无样式时直连 `MVT` 矢量瓦片 |
| `addTms(url, opts?)` | 自动把 `{y}` 转为 `{-y}` 实现 TMS Y 轴翻转 |
| `addArcgisRest(url, opts?)` | 按 URL 判定 `FeatureServer` / `MapServer` cached / image，分别走 GeoJSON loader、XYZ、`ImageArcGISRest` |
| `addPmtiles(url, opts?)` | `pmtiles` 归档头解析，矢量走 `VectorTile` + `getZxy`，栅格走 `DataTile`（`ImageBitmap`） |
| `addTileJson(url, opts?)` | 懒加载 TileJSON 元数据后配置 `XYZ` 源、zoom 范围与署名 |
| `addOgcApiFeatures(url, collection, opts?)` | `/collections/{id}/items?f=json` → OL `VectorSource` 异步 loader |
| `addOgcApiTiles(url, opts?)` | `/tiles` 元数据发现 tileMatrixSet，动态拼装瓦片模板 |
| `addOgcApiMaps(url, opts?)` | `/maps` 元数据发现 mapId，`/maps/{id}/render` 出图 |
| `addOgcApiCoverages(url, coverage, opts?)` | `/coverages/{id}/rangeset` GeoTIFF 渲染 |
| `add3dTiles` / `addI3s` / `addTerrain` | 三维引擎专属能力，OL 2D 明确抛 `CAPABILITY_UNSUPPORTED`（附 `requiredEngine: 'cesium'`）；Cesium 实现见独立文档 |
| `addServiceBatch(list, opts?)` | 纯调度逻辑，支持 `concurrency` / `continueOnError` / `onSuccess` / `onError` / `onProgress` / `onComplete` |

### 15.4 三维扩展

独立按需入口 `webgis-sdk/three`（`src/three/index.ts`），宿主需额外安装 `three` 并 `import 'webgis-sdk/three'` 完成扩展注册；未安装时默认 OL 入口不会引用任何 Three.js 代码，调用相关 API 会抛出带安装提示的 `CAPABILITY_UNSUPPORTED`。以地图初始中心为 ENU 原点（东 +X、天 +Y、北 -Z，单位米），通过 `map.on('postrender')` 同步透视相机高度、中心与旋转。

- 场景与模型：`initThreeScene`、`addThreeModel`（glTF/GLB/OBJ/FBX 动态 loader）、`addThreePrimitive`、`syncCameraWithMap`
- 点云与粒子：`addPointCloud`（内置 PLY/PCD/LAS/JSON 轻量解析 `three-parsers.ts`）、`addPointCloudStyle`（高程/强度/RGB/分类着色）、`addParticleEffect`（rain/snow/fireworks/fire/smoke）
- 增强：`addTubeFlow`（WKT 管道 + ShaderMaterial 流动）、`addClippingPlane`、`addModelAnimation`、`addInstancedMesh`、`addShaderMaterial`、`addPostProcess`（bloom/outline/dof/ssao）、`pickThreeObject`（Raycaster）、`disposeThreeScene`

> 方法均为异步（按需加载扩展包）；无 WebGL 环境抛出 `CAPABILITY_UNSUPPORTED`，Demo 中已做能力降级提示。

### 15.5 大数据可视化

独立按需入口 `webgis-sdk/three`（`src/extensions/deck-layer.ts`），宿主需额外安装 `@deck.gl/core` / `@deck.gl/layers` / `@deck.gl/geo-layers` / `@deck.gl/aggregation-layers` 并 `import 'webgis-sdk/three'` 完成注册；单 `Deck` 实例 + `MapView` 与 OL 视图状态同步，所有图层共享渲染循环。

- 图层：`addScatterplotLayer`、`addArcLayer`（含 `odMode`）、`addLineLayer`、`addPolygonLayer`（含 `extruded`）、`addIconLayer`、`addTextLayer`、`addPathLayer`、`addTripLayer`（时序轨迹动画）、`addGeoJsonLayer`、`addTileLayer`、`addL7Layer`
- `addL7Layer` 按 `point/line/polygon/arc/heatmap/grid/hexbin` 映射到等价 deck.gl 图层与聚合层，避免引入第二套 WebGL 运行时
- 交互与生命周期：`setLayerPickable`、`onLayerHover`、`onLayerClick`、`updateLayerData`（`layer.clone` 增量更新，不重建 Deck）、`disposeDeckLayer`

### 15.6 引擎 API 分离说明

本页仅描述 **OpenLayers 2D 引擎**（`engine: 'ol'`）。Cesium 3D 引擎的独立 API 见 [`docs/api/cesium.md`](api/cesium.md)，示例中心与 API 文档页顶部横向标头均提供引擎下拉切换，其它引擎后续按同一模式独立成册。

### 15.7 Demo 与验证

- 示例页与本地模拟 OGC 扩展（`demo/vite-mock-ogc.ts` 提供 TileJSON / OGC API / CSW / WPS 离线端点；`demo/vite-cesium-assets.ts` 提供 Cesium 静态资源），OL 示例可一键查看纹理动效、批量服务、Three.js 场景与 deck.gl 图层；Cesium 示例见顶部引擎下拉切换
- `npm test`：**398 / 398 通过**（含 WKT 解析、Cesium 补齐能力、三维算法与 OL 全量测试）
- `npm run build`：通过；Three.js、deck.gl 与 Cesium 均按需拆包，主包不含 WebGL 扩展代码

### 15.8 ECharts 联动（OL / Cesium 共用契约）

`echarts` 为 **optional peerDependency**，不计入 OL / Cesium 包体；仅在调用 `addEchartsLayer` 时按需动态导入，也可通过 `opts.echarts` 注入 tree-shaken 的 `echarts/core` 实例。

| API | 说明 |
|---|---|
| `await map.addEchartsLayer(option, opts?)` | 在地图视口上叠加透明 ECharts 画布，自动注册地理坐标系 `wgsGeo`（serie 使用 `coordinateSystem: 'wgsGeo'`，`data` 用 `[lon, lat, value]`），返回 `EchartsGeoOverlay` 句柄 |
| `map.removeEchartsLayer(id)` | 移除指定图表画布并解绑视图监听 |
| `map.clearEchartsLayers()` | 销毁当前引擎实例上的全部 ECharts 叠加层 |

`EchartsGeoOverlay` 句柄：`id`、`coordinateSystem`、`element`、`chart`、`setOption(option, opts?)`、`redraw()`、`setVisible(visible)`、`getDataURL(opts?)`、`destroy()`。

`EchartsLayerOptions`：`id`、`echarts`、`container`、`zIndex`（默认 10）、`interactive`（默认 false，保留地图拖动）、`followMap`（默认 true）、`height`（Cesium 抬升米数）、`clampToGround`（Cesium 默认 true）、`coordinateSystem`、`onReady`。

实现位于 `src/shared/echarts-bridge.ts`（引擎无关的自定义坐标系桥接）+ `src/engines/ol/ol-echarts.ts` + `src/engines/cesium/cesium-echarts.ts`。地理坐标系声明 `dimensions = ['lng', 'lat']` 并实现 `update` / `prepareCustoms`，因此 `scatter`、`effectScatter`、`lines`、`custom`、`heatmap` 等系列均可直接使用。示例：`example.html?demo=ol-echarts-scatter`、`ol-echarts-lines`、`ol-echarts-custom`，以及 Cesium 对应 `cesium-echarts-*`。

> 该方案为屏幕像素叠加：地图平移/缩放/旋转时按当前投影实时重绘；默认 `pointer-events: none` 不拦截地图操作，如需 ECharts tooltip / 图元点击可设 `interactive: true`。Cesium 侧为二维叠加层，不参与 3D Tiles 的深度遮挡。

---

## 16. 交互闭环与页面壳工具打通

> 以下交互 API 与页面壳的内置工具入口均已打通，v3 的 **196 项 API 与 20 个内置工具全部有真实实现**。

### 16.1 交互 API

| API | 实现要点 |
|---|---|
| `hoverTooltip(opts?)` | 在地图视口挂载 `.wgs-tooltip`，`pointermove` 命中矢量要素后按 `title` 模板 `{字段}` / `formatter` / 属性表渲染；默认转义防注入，`delay` / `offset` / `layerIds` / `html` 可控，返回 `update/hide/destroy` 句柄 |
| `addContextMenu(items, opts?)` | 拦截视口 `contextmenu`，自动携带 `lngLat` / `pixel` / `originalEvent` / 命中要素；支持 `divider` / `disabled` / `icon`，菜单位置按视口边界收敛 |
| `selectMode(mode, opts?)` | `none \| single \| multi \| box`；单选/多选基于 `singleclick`（Shift/Ctrl 追加），框选基于 OL `DragBox`；选中要素同步到 zIndex 9998 覆盖层，触发 `selectchange` 与 `onChange` |
| `editFeature(id, opts?)` | 在源图层定位要素并克隆到 zIndex 10000 编辑层，挂载 OL `Modify` + `Translate` 实现顶点拖拽与整体平移，双击删除最近顶点；`commit()` 写回源要素并触发 `featurechange`，`cancel()` 还原，支持 `onGeometryChange` / `onComplete` / `onCancel` |
| `snapToFeature(opts?)` | 将目标图层要素汇入 `Snap` 交互源，支持 `pixelTolerance` / `vertex \| edge \| vertex,edge`，命中时以 zIndex 10001 指示层高亮捕捉点；`enable/disable/update/destroy` |

实现位于 `src/engines/ol/ol-interaction.ts`，类型契约位于 `src/types/interaction.ts`。

### 16.2 页面壳工具闭环与图层树拖拽排序

- `query-box` / `query-point` → 激活 `selectMode('box' | 'single')`，结果通过 `selectchange` 与状态栏提示输出
- `draw` → 调用 `drawTool('Polygon')` 在独立「绘制图层」交互绘制并触发 `drawend`
- `edit` → 点选要素后自动进入 `editFeature` 顶点编辑态
- `hover-tooltip` → 新增内置工具 id，激活 `hoverTooltip`
- `PanelsConfig.layerTreeDraggable = true` → 图层树按 `getLayerTree()` 渲染分组层级：组行可折叠、统一显隐/透明度并显示子图层计数；同父级内拖拽落点后调用 `sortLayers(order)` 更新 zIndex，拖到组行调用 `addLayer`，拖到顶层行或空白区调用 `removeLayer` 移出分组
- 图层面板监听 `layer:change` 自动刷新分组结构；普通图层的显隐/透明度由行内控件直接处理，不重绘以免打断滑块拖动
- 配套样式：`.wgs-tooltip` / `.wgs-context-menu` / `.wgs-layer-row.drag-over` / `.wgs-layer-group` / `.wgs-group-toggle` 已加入 `src/shell/shell.css`
