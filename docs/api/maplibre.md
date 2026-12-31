# WebGIS SDK API · MapLibre GPU 引擎

入口 `webgis-sdk/maplibre`，宿主另装 `maplibre-gl@^5.0.0`。这份文档按「安装 → 配置 → 样式 → 分类 API → 原理与排障 → 能力矩阵」组织，给出参数、返回值、行为边界与可复制示例；想直接看效果可在示例中心切换到「MapLibre GPU」（10 个分类、43 个独立示例）。

---

## 1. 结构与设计约定

```
┌──────────────────────────────────────────────────────────────────────────┐
│ 业务代码  createMapLibreMapPage(container, config, options?)             │
├───────────────────────────────┬──────────────────────────────────────────┤
│ shell/*  页面壳               │ MapPage.map（MapLibreEngineImpl）        │
│ 工具条/状态栏/图层面板/主题   │ map.map（maplibregl.Map 原生逃生舱）     │
├───────────────────────────────┴──────────────────────────────────────────┤
│ core/*、shared/*  类型、样式求值、几何/坐标/数据解析纯算法               │
├──────────────────────────────────────────────────────────────────────────┤
│ engines/maplibre  原生 source/layer + 交互 + 编排 + 亮点能力             │
└──────────────────────────────────────────────────────────────────────────┘
```

| 约定 | 说明 |
|---|---|
| 按需依赖 | `maplibre-gl` 是 optional peerDependency；只装 `webgis-sdk` 不会拉进 GPU 引擎，导入 `webgis-sdk/maplibre` 时才加载 |
| 原生逃生舱 | `page.map.map` 即 `maplibregl.Map`；可直接调用 `setPaintProperty`、`setFilter`、`queryRenderedFeatures`、`addProtocol` 等原生 API |
| 图层托管 | 每个 SDK 图层由 `sourceId`（`wgs-s-*`）+ 一个或多个 `layerId`（`wgs-l-*`）组成，统一托管在 `MapLibreLayerManager` |
| 样式异步安全 | 构造阶段 `style` 为空 JSON；所有 `addSource` / `addLayer` / `setFilter` 经 `runOnStyle()` 排队，等待 `style.load` / `load` 后回放，避免 `Style is not done loading` |
| 坐标 | 公开 API 一律使用 EPSG:4326 的 `[lng, lat]` 与 `[west, south, east, north]`；数据带 `crs` / `srsName` 时自动归算 |
| 自定义协议 | 初始化注册 `pmtiles`、`wgs-wms`、`wgs-grid` 三个协议；`wgs-grid` 按缩放动态绘制带经纬度标注的离线经纬网瓦片，零密钥零网络 |
| 子域展开 | 栅格模板中的 `{0-7}` / `{a-c}` 自动展开为 MapLibre `tiles` 数组（天地图等） |
| 多事件注册 | MapLibre 的 `map.on()` 不支持 OL 风格空格分隔事件名，内部统一用 `onMapEvents()` 逐个拆分注册；业务直接调用原生 API 时也请使用单个事件名或数组 |
| 生命周期 | `page.destroy()` 停止卷帘、闪烁、时间轴、动效、编辑控制器与事件监听，最后执行 `map.remove()` |

源码模块划分（`src/engines/maplibre/`）：

| 文件 | 职责 |
|---|---|
| `maplibre-engine.ts` | 引擎主类、能力矩阵、视图/图层/数据/服务/导出编排 |
| `maplibre-layers.ts` | 图层管理器、样式归一化、表达式下沉、排序、锁定、混合模式 |
| `maplibre-services.ts` | OGC/WMS/WMTS/TMS/XYZ/MVT/PMTiles/Terrain 与自定义协议 |
| `maplibre-composition.ts` | 双实例真裁剪卷帘、鹰眼、放大镜、画中画、多窗格、差异高亮 |
| `maplibre-interaction.ts` / `maplibre-edit.ts` | 量测、拾取、绘制、悬停、右键菜单、框选、顶点编辑与吸附 |
| `maplibre-highlights.ts` | 相机姿态、Globe、天空/光照、3D 建筑挤出、Style Spec 直通 |
| `maplibre-timeline.ts` | 时间轴、表达式时间过滤、轨迹回放、逐帧导出 |
| `maplibre-thematic.ts` / `maplibre-effects.ts` | 专题图与 Canvas 投影动效 |
| `maplibre-overlay.ts` / `maplibre-echarts.ts` | Three.js / deck.gl 透明叠加与 ECharts 地理坐标系桥接 |
| `maplibre-location.ts` / `maplibre-utils.ts` | 定位与视图历史、事件总线与通用工具 |

---

## 2. 快速开始

### 2.1 安装

```bash
npm i webgis-sdk maplibre-gl
```

`webgis-sdk/maplibre` 会自动加载 `maplibre-gl/dist/maplibre-gl.css` 与引擎样式；以纯库方式接入构建产物时请一并引入 `webgis-sdk/dist-lib/style.css`。

### 2.2 一份配置生成完整页面

```ts
import { createMapLibreMapPage } from 'webgis-sdk/maplibre';

const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
  toolbar: {
    position: 'top-right',
    orientation: 'vertical',
    items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'measure-distance', 'fullscreen'],
  },
  layers: [{ id: 'spots', name: '监测点', type: 'geojson', data: featureCollection }],
});

const map = page.map;
map.addGeoJSON(featureCollection, {
  id: 'cities',
  name: '城市',
  style: {
    type: 'circle',
    circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 40, 7, 100, 20],
    circleColor: ['case', ['>', ['get', 'pop'], 80], '#dc2626', '#2563eb'],
  },
});
```

`createMapLibreMapPage` 会校验 `config.engine === 'maplibre'`，不匹配抛 `INVALID_CONFIG`；容器不存在抛 `CONTAINER_NOT_FOUND`。

### 2.3 相机初值支持 bearing / pitch / projection

```ts
const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre',
  preset: 'blank',
  view: { center: [116.397, 39.908], zoom: 13, bearing: 35, pitch: 55, projection: 'globe' },
});
```

### 2.4 直接使用引擎类

```ts
import { MapLibreEngine } from 'webgis-sdk/maplibre';

const map = new MapLibreEngine(document.getElementById('map')!, {
  view: { center: [116.397, 39.908], zoom: 11 },
  basemapKey: 'your-tianditu-tk',
});
map.on('featureclick', (e) => console.log(e.properties));
// 卸载时
map.destroy();
```

---

## 3. 配置参考

### 3.1 `createMapLibreMapPage` 初始化选项

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `engine` | `'maplibre'` | 必填 | 不匹配抛 `INVALID_CONFIG` |
| `preset` | `'blank' \| 'standard' \| ...` | 页面壳预设 | 决定初始工具条/面板布局 |
| `view.center` | `[lng, lat]` | `[116.397, 39.908]` | 中心点 |
| `view.zoom` | `number` | `12` | 初始缩放 |
| `view.bounds` | `Bounds` | — | 提供时自动 `fitBounds` |
| `view.minZoom` / `maxZoom` | `number` | `0` / `22` | 缩放边界 |
| `view.bearing` | `number` | `0` | 初始方位角（度，顺时针） |
| `view.pitch` | `number` | `0` | 初始俯仰角（度，0–85） |
| `view.projection` | `'mercator' \| 'globe'` | `'mercator'` | MapLibre 5 原生球体投影 |
| `autoFit` | `AutoFitInput` | `true` | 数据上图自动缩放到范围；传 `false` 关闭 |
| `mapOptions` | `Record<string, unknown>` | `{}` | 透传给 `maplibregl.Map`，不可覆盖 `container` / `center` / `zoom` / `minZoom` / `maxZoom` |
| `navigationControl` | `boolean` | `false` | 是否叠加 MapLibre 原生导航控件（页面壳已有工具条） |
| `scaleControl` | `boolean` | `false` | 是否叠加原生比例尺控件 |
| `attributionControl` | `boolean` | `true` | 是否显示官方署名 |
| `antialias` | `boolean` | `true` | 抗锯齿与高 DPI 渲染 |
| `basemapKey` | `string` | 全局配置 | 天地图 `tk`，用于底图切换 |

底层 `maplibregl.Map` 还固定设置 `maxPitch: 85`（MapLibre 默认 60°）以匹配能力矩阵声明，并启用 `preserveDrawingBuffer: true`；导出仍按 `render` 事件同步读取当前帧，保证跨版本稳定。

### 3.2 `LayerDef` 图层定义

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `string` | 图层唯一 id，省略时自动分配；内部 source/layer 会加 `wgs-s-` / `wgs-l-` 前缀 |
| `name` | `string` | 图层树显示名 |
| `type` | `string` | `geojson` / `wkt` / `wkb` / `kml` / `gpx` / `csv` / `coordlist` / `topojson` / `xyz` / `tms` / `wms` / `wmts` / `arcgis-rest` / `tilejson` / `ogc-api-tiles` / `ogc-api-maps` / `wfs` / `ogc-api-features` / `mvt` / `pmtiles` / `terrain` / `wcs` / `custom` / 专题类型 |
| `url` / `data` / `source` | `string \| object` | 服务地址或内联数据 |
| `params` | `Record<string, unknown>` | 服务参数（如 `layer`、`coverage`、`object`、`properties`、`style`） |
| `style` | `StyleInput \| StyleRuleFn` | 样式对象或按要素求值的样式函数 |
| `basemap` | `boolean` | 标记为底图；`switchBasemap` 会先移除全部旧底图 |
| `visible` / `opacity` / `zIndex` | `boolean` / `number` / `number` | 初始显隐、透明度与绘制顺序（`zIndex` 升序，越大越靠上） |
| `minZoom` / `maxZoom` | `number` | 缩放区间，下沉为 MapLibre `minzoom` / `maxzoom` |
| `bounds` | `Bounds` | 范围裁剪与自动定位参考 |
| `autoFit` | `AutoFitInput` | 单图层覆盖全局 `autoFit` |
| `legend` | `LegendItem[]` | 图例项，供 `getLayerLegend(id)` 读取 |

### 3.3 底图切换与天地图 key

```ts
import { createMapLibreMapPage, resolveBasemapOptionKey } from 'webgis-sdk/maplibre';

const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre', basemapKey: 'YOUR_TDT_KEY',
  view: { center: [116.397, 39.908], zoom: 10 },
});
page.map.switchBasemap('tianditu-vector');   // 天地图·矢量
page.map.switchBasemap('tianditu-image');    // 天地图·影像
page.map.switchBasemap('offline-grid');      // 离线经纬网（无需 key）
```

内置离线经纬网底图 `wgs-offline-grid` 在引擎构造时注册，`zIndex = -1000`；它按缩放级别自动调整网格密度并绘制经纬度文字，保证无外网、无密钥时也有可辨识底图。

---

## 4. 样式 Schema 与 Style Spec 表达式

### 4.1 简写版 `SimpleStyleSpec`

| 字段 | 类型 | 映射的 MapLibre paint/layout |
|---|---|---|
| `type` | `'point' \| 'line' \| 'fill' \| 'circle' \| 'symbol' \| 'heatmap'` | 决定生成 `circle` / `line` / `fill` / `symbol` / `heatmap` layer |
| `color` / `fillColor` | `string` | `circle-color` / `fill-color` / `line-color` |
| `opacity` / `fillOpacity` | `number` | `circle-opacity` / `fill-opacity` / `line-opacity` |
| `radius` / `circleRadius` | `number` | `circle-radius` |
| `strokeColor` / `lineColor` | `string` | `circle-stroke-color` / `line-color` |
| `width` / `lineWidth` | `number` | `line-width` / `circle-stroke-width` |
| `dashArray` | `number[]` | `line-dasharray` |
| `textField` / `textSize` / `textColor` | `string \| number` | `text-field` / `text-size` / `text-color` |

### 4.2 完整版 `LayerStyleSpec` 与原生表达式

`style` 可直接写 MapLibre Style Spec 表达式（camelCase 键由 `styleToPaint` 转为 kebab-case paint 属性，原生数组表达式原样透传）：

```ts
map.setLayerStyle('cities', {
  type: 'circle',
  circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 40, 7, 100, 20],
  circleColor: ['case', ['>', ['get', 'pop'], 80], '#dc2626', '#2563eb'],
  circleStrokeColor: '#ffffff',
  circleStrokeWidth: 1.5,
});
```

### 4.3 规则函数 `StyleRuleFn`

```ts
map.setStyleByRule('cities', (feature, zoom) => ({
  type: 'circle',
  circleColor: Number(feature.properties.pop) > 70 ? '#dc2626' : '#2563eb',
  circleRadius: zoom > 12 ? 12 : 8,
}));
```

实现上先对前 80 个要素采样，给源数据注入 `_wgs_rule_key`，再生成 `['match', ['to-string', ['get', '_wgs_rule_key']], ...]` 表达式下沉到 GPU；唯一值超过 12 种时回退为首项常量。若样式需随数据实时变化，优先直接传 Style Spec 表达式而非规则函数。

### 4.4 表达式生成工具

| 方法 | 说明 |
|---|---|
| `makeZoomInterpolate(stops)` | `['interpolate', ['linear'], ['zoom'], ...stops]` |
| `makeDataStep(field, stops)` | `['step', ['get', field], ...stops]` |
| `setPaintProperty(layerId, property, value)` | 接受 SDK 图层 id 或原生 layer id，自动匹配对应图层类型并校验 paint 前缀；返回 `boolean` |
| `getStyleSpec()` | 返回当前完整 MapLibre Style JSON |

---

## 5. 核心 API 参考

### 5.1 视图与相机

| 方法 | 参数 | 返回 | 行为 |
|---|---|---|---|
| `getViewState()` | — | `{ center, zoom, scale, rotation }` | `scale` 统一为米/像素，按 `78271.51696 * cos(lat) / 2^zoom` 计算；`rotation` 为 `bearing` |
| `getMapLibreViewState()` | — | `{ center, zoom, bounds, scale, bearing, pitch }` | 完整相机状态 |
| `getBounds()` / `getZoom()` / `getBearing()` / `getPitch()` | — | 对应原生值 | 直接代理 `maplibregl.Map` |
| `flyTo(target, opts?)` | `LngLat \| Bounds`，`{ zoom, bearing, pitch, duration, padding }` | `void` | `Bounds` 走 `fitBounds`，坐标走 `setCamera`（`flyTo`/`easeTo`） |
| `fitBounds(bounds, padding?)` | `Bounds`, `number = 20` | `void` | `duration: 600` |
| `fitToLayer(id, opts?)` / `fitToLayers(ids, opts?)` | 图层 id | `boolean` | 优先 `rec.extent`，否则按要素范围；无范围返回 `false` |
| `zoomBy(delta)` | `number` | `void` | `setZoom(zoom + delta)` |
| `resetView()` | — | `void` | `easeTo` 回到初始 center/zoom 且 bearing/pitch 归 0 |
| `setMinMaxZoom(min, max)` | `number, number` | `void` | 地图级缩放边界 |
| `setCamera(opts)` | `MapLibreCameraOptions` | `void` | `center/zoom/bearing/pitch/duration/essential/curve/speed/screenSpeed` |
| `rotateView(angle, opts?)` / `resetRotation(opts?)` | `number`, `{ duration?, onComplete? }` | `void` | 相对旋转与回正到 0° |
| `setPitchValue(pitch, duration?)` | `0–85`, `number = 600` | `void` | 原生俯仰 |
| `setProjectionType(type)` | `'mercator' \| 'globe'` | `void` | MapLibre 5 球体投影 |
| `setSky(opts?)` / `setLight(opts?)` | 原生 Sky / Light 规范 | `void` | 大气与光照，版本不支持时静默忽略 |
| `addBookmark(name)` / `gotoBookmark(name)` | `string` | 书签对象 / `boolean` | 记录 center/zoom/bearing/pitch，`gotoBookmark` 以 900ms 动画恢复 |

```ts
map.setCamera({ center: [116.397, 39.908], zoom: 14, bearing: 35, pitch: 60, duration: 1200 });
map.setProjectionType('globe');
```

### 5.2 MapLibre 原生亮点

| 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|
| `addTerrain(url, opts?)` | DEM 瓦片模板，`MapLibreTerrainServiceOptions` | `ServiceCapabilityInfo & { id, sourceId, remove }` | 注册 `raster-dem` + `setTerrain`；`encoding` 默认按 URL 含 `terrarium` 自动识别，可选 `hillshade`、`sky`、`exaggeration`、`maxzoom` |
| `setTerrainExtras(opts?)` | `{ url?, exaggeration?, sky?, hillshade?, encoding?, maxzoom? }` | 状态对象 | 传 `url` 直接加载地形；仅传 `exaggeration` 调整现有地形夸张系数 |
| `addExtrusion(data, opts?)` | GeoJSON / WKT / 点数组，`MapLibreExtrusionOptions` | 图层记录 | 原生 `fill-extrusion`，支持 `heightField`、`baseHeightField`、`height`、`color`（可传表达式）、`verticalGradient`、`opacity`、`duration` |
| `addMvt(url, style, opts?)` | URL、Style JSON/URL/模板、选项 | `Promise<ServiceLayerHandle>` | 原生 `vector` source + GPU 渲染；从 Style 推断 `source-layer`，可传 `layers` 白名单；相对瓦片模板 URL 自动归一化为绝对地址（MapLibre 5 在 Worker 中用 `new Request(url)` 拉取矢量瓦片，相对路径会构造失败），并保留 `{z}/{x}/{y}` 占位符 |
| `addPmtiles(url, opts?)` | `.pmtiles` 地址 | `Promise<ServiceLayerHandle>` | `addProtocol('pmtiles')`，读取归档 `vector_layers` 元数据自动创建 fill/line/circle 图层；归档地址同样自动绝对化 |
| `queryVectorFeatures(layerIds, bounds?)` | 原生或 SDK 图层 id 数组 | `Feature[]` | 底层 `queryRenderedFeatures` |
| `highlightVectorFeature(layerId, keyField, value)` | 图层、属性字段、属性值 | 高亮句柄 | 生成 `['==', ['to-string', ['get', keyField]], value]` 原生过滤层，自动继承源图层的 `source-layer`（适用于 MVT / PMTiles） |
| `addCustomWebGlLayer(layer)` | `maplibregl.CustomLayerInterface` | `void` | 与主图共享 WebGL 上下文 |
| `setPaintProperty` / `setFilter` | 图层 id、属性/表达式 | `boolean` | 直接下沉 Style Spec，无逐帧重绘 |

```ts
map.addTerrain('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', {
  id: 'dem', encoding: 'terrarium', exaggeration: 2.2, hillshade: true, sky: true,
});
map.addExtrusion(buildingsGeoJson, {
  id: 'buildings-3d', heightField: 'height', verticalGradient: true,
  color: ['interpolate', ['linear'], ['get', 'height'], 0, '#38bdf8', 100, '#f97316'],
});
const hits = map.queryVectorFeatures(['pm-demo']);
map.highlightVectorFeature('pm-demo', 'name', '示例要素');
// MVT 源仅提供有限层级瓦片时，需声明 maxzoom 让 MapLibre 以低层级瓦片过缩放
await map.addMvt('/mock-ogc/mvt/{z}/{x}/{y}.pbf', {
  sources: { mvt: { type: 'vector', tiles: ['/mock-ogc/mvt/{z}/{x}/{y}.pbf'], maxzoom: 2 } },
  layers: [{ id: 'mvt-fill', type: 'fill', 'source-layer': 'demo', paint: { 'fill-color': '#f59e0b' } }],
}, { id: 'mvt-demo', sourceLayer: 'demo' });
```

### 5.3 图层管理与样式控制

| 方法 | 参数 | 返回 / 行为 |
|---|---|---|
| `addLayer(def)` / `removeLayer(id)` | `LayerDef` / `string` | `MapLibreLayerRecord` / `boolean` |
| `getLayer(id)` / `getAllLayers()` | — | 图层记录 / 数组 |
| `getLayerTree()` | — | `LayerTreeNode[]`，分组作父节点，**按 `zIndex` 升序**（自底向顶），节点带 `locked` |
| `setLayerVisible(id, visible)` | `string, boolean` | `boolean`；锁定图层拒绝并发 `layer:lock-blocked` |
| `setLayerOpacity(id, opacity)` | `string, 0–1` | `boolean`；锁定拒绝 |
| `setLayerStyle(id, style)` | `StyleInput \| StyleRuleFn` | `boolean`；锁定拒绝 |
| `setStyleByRule(id, ruleFn)` | `StyleRuleFn` | `boolean`；采样生成 `match` 表达式 |
| `setLayerFilter(id, filter)` | 数组表达式 / 对象 / `null` | `boolean`；数组直接作为 MapLibre `setFilter`，对象按纯逻辑谓词转换，`null` 清除过滤 |
| `setLayerZIndex(id, z)` / `sortLayers(order)` | `number` / `string[]` | 按 `zIndex` 升序调用 `moveLayer` 重排原生绘制顺序；锁定图层不参与重排 |
| `moveLayerUp/Down/ToTop/ToBottom(id)` | `string` | 便捷排序，等价于修改 `zIndex` |
| `setLayerMinMaxZoom(id, min, max)` | `number, number` | 调用原生 `setLayerZoomRange`；`zoomend` 时同步图层树显隐 |
| `setLayerExtent(id, bounds \| null)` | `Bounds \| null` | 使用 `['within', polygon]` 表达式裁剪几何（MapLibre 无图层级原生裁剪） |
| `lockLayer(id)` / `unlockLayer(id)` | `string` | 设置 `rec.locked`，锁定后拒绝显隐/透明度/样式/过滤/排序/范围/移除，发 `layer:lock-blocked` |
| `layerGroup(name, ids)` / `getLayerGroup(id)` | `string, string[]` | 图层组句柄，`setVisible` / `setOpacity` / `addLayer` / `removeLayer` / `remove` |
| `layerSwitch(config)` | `LayerSwitchConfig` | `LayerSwitchController`，互斥显隐切换 |
| `layerBlend(id, mode)` | `LayerBlendMode` | 非 `normal` 时复制目标图层到透明同相机叠加实例并只对叠加画布施加 CSS `mix-blend-mode`，避免 `screen` 把浅色底图洗白 |
| `getLayerLegend(id)` | `string` | `LegendItem[]` |
| `onLayerEvent(id, event, cb)` | `string, string, EventHandler` | 返回取消订阅函数 |
| `refreshLayer(id)` | `string` | GeoJSON `setData` 或栅格 `setTiles` 刷新 |
| `getServiceStatus(id)` | `string` | `'idle' \| 'loading' \| 'loaded' \| 'error'` |

```ts
map.setLayerFilter('cities', ['>=', ['get', 'pop'], 70]);
map.lockLayer('cities');
map.setLayerVisible('cities', false); // 返回 false，触发 layer:lock-blocked
map.unlockLayer('cities');
map.sortLayers(['base', 'roads', 'cities']); // 由底到顶顺序
```

### 5.4 数据上图

| 方法 | 输入 | 说明 |
|---|---|---|
| `addGeoJSON(data, opts?)` | GeoJSON 对象或 JSON 字符串 | 解析为 FeatureCollection 并注册 GeoJSON source |
| `addWkt(wkt, opts?)` / `addWkb(buffer, opts?)` | WKT 字符串 / WKB 二进制或 hex | 支持 `params.properties` 附加属性 |
| `addKml(text, opts?)` / `addGpx(text, opts?)` | XML 文本 | 解析点/线/面要素 |
| `addCsvWithCoords(csv, opts?)` | CSV 文本 | 通过 `params.lngField` / `latField` 指定经纬度列 |
| `addCoordList(coords, opts?)` | 坐标数组 | 按 `params.geometryType` 组装 |
| `addTopoJSON(data, opts?)` | TopoJSON | `params.object` 指定对象名，默认取第一个 |
| `addShapefile(zip, opts?)` | zip 二进制 | 经 `shpjs` 解析，返回 `{ id, remove }` |
| `addVectorFeatures(layerId, features, opts?)` | 要素数组 | 追加；图层不存在时新建 |
| `setVectorLayer(layerId, features, opts?)` | 要素数组 | 整层替换（`GeoJSONSource.setData`）；按当前几何类型自动补齐/移除 `fill` / `line` / `circle` 渲染层，保留已有显隐、透明度、过滤与缩放区间。`fill` 层带 `geometry-type` 基础过滤（仅 Polygon/MultiPolygon），避免 LineString 被填充成闭合面；`circle` 层仅 Point/MultiPoint；`line` 层同时承载 LineString 与 Polygon 轮廓描边；`setFilter` / `setExtent` 与基础过滤合并 |
| `addLabel(wkt, text, opts?)` | WKT、文本 | 生成 `symbol` 图层，`textSize` / `textColor` / `textHaloColor` 可配 |
| `removeFeature(id, layerId?)` | 要素 id | 按 `f.id` 或 `f.properties.id` 匹配并删除 |
| `clearData(kind?)` | 可选图层类型 | 移除所有非底图图层，返回移除数量 |

---

## 6. 服务与 OGC 详解

### 6.1 服务方法一览

| 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|
| `addXyz(url, opts?)` | XYZ 模板 | `MapLibreLayerRecord` | 支持 `{0-7}` / `{a-c}` 子域展开 |
| `addTms(url, opts?)` | TMS 模板 | `MapLibreLayerRecord` | 自动设置 `scheme: 'tms'` 反转 Y |
| `addWms(url, params, opts?)` | 服务地址、WMS 参数 | `MapLibreLayerRecord` | 走 `wgs-wms://` 自定义协议，自动按版本处理 bbox 轴序 |
| `addWmts(url, layer, opts?)` | WMTS 地址、图层 | `MapLibreLayerRecord` | 直接按 KVP/REST 模板构建 |
| `getWmtsCapabilities(url, opts?)` | Capabilities 地址 | `Promise<WmtsCapabilitiesInfo>` | 带缓存；支持 `capabilities.xml` 结尾 URL；同域 `http` ResourceURL 升级 `https` |
| `addWmtsFromCapabilities(url, layer, opts?)` | 地址、图层、`{ capabilities?, capabilitiesUrl?, matrixSet?, wmtsStyle?, format? }` | `Promise<MapLibreLayerRecord>` | **传入已解析的 `capabilities` 可避免重复请求**（EOX 等限流服务强烈建议） |
| `addArcgisRest(url, opts?)` | MapServer/TileServer 地址 | `MapLibreLayerRecord` | 自动补全 `/tile/{z}/{y}/{x}` |
| `addTileJson(url, opts?)` | TileJSON 地址 | `Promise<MapLibreLayerRecord>` | 解析 `tiles[0]`、`minzoom`、`maxzoom`、`bounds` |
| `addOgcApiTiles(url, opts?)` / `addOgcApiMaps(url, opts?)` | OGC API 地址 | `Promise<MapLibreLayerRecord>` | 从 landing page / tileset 元数据解析模板 |
| `addWfs(url, typeName, opts?)` | WFS 地址、类型名 | `Promise<MapLibreLayerRecord>` | 请求 GeoJSON 并注册矢量图层 |
| `fetchWfsGeoJson(url, typeName, opts?)` | 同上 | `Promise<GeoJsonFeatureCollection>` | 返回原始要素集合；自动处理 1.1.0 EPSG:4326 轴序 |
| `addOgcApiFeatures(url, collection, opts?)` | 地址、集合名 | `Promise<MapLibreLayerRecord>` | 请求 `/collections/{id}/items?f=json` |
| `wfsTransaction(layerId, changes)` | `{ insert?, update?, delete? }` | `Promise<WfsTransactionResult>` | 发送 WFS 2.0 Transaction XML |
| `addWcs(url, coverage, opts?)` / `addOgcApiCoverages(...)` | 覆盖图地址 | `ServiceLayerHandle` | PNG/JPEG + bounds 时走 `image` source，否则走栅格瓦片 |
| `addCsw(url, query, opts?)` / `addWps(url, processId, opts?)` | 目录/处理服务 | `Promise<CswResult>` / `WpsHandle` | 共享 OGC 工具层实现 |
| `addServiceBatch(list, opts?)` | `ServiceBatchItem[]` | `Promise<{ total, succeeded, failed }>` | 逐项调用引擎方法，`continueOnError` 默认 `true` |
| `add3dTiles()` / `addI3s()` | — | `ServiceCapabilityInfo` | 返回 `supported: false`，引擎模型限制 |

所有栅格源均设置 `'raster-fade-duration': 0`，避免远程瓦片首次加载时的淡入空白。

### 6.2 WMS 1.3.0 自定义协议

MapLibre 只对 `http(s)` 瓦片模板替换 `{bbox-epsg-3857}`；自定义协议会原样收到占位符。因此 `addWms()` 在 KVP 参数中追加 `__z={z}&__x={x}&__y={y}`，`wgs-wms://` 协议据此按 EPSG:3857 自行计算 bbox：

- WMS 1.3.0 轴序为 `minLat,minLon,maxLat,maxLon`（`crs=EPSG:3857`），并移除 `srs`；
- WMS 1.1.1 轴序为 `minLon,minLat,maxLon,maxLat`（`srs=EPSG:3857`），并移除 `crs`；
- 请求发出前删除 `__z` / `__x` / `__y`，不污染 WMS 请求。

```ts
await map.addWms('https://ows.terrestris.de/osm/service', {
  version: '1.3.0', layers: 'TOPO-WMS', format: 'image/png', transparent: 'true',
}, { id: 'wms-topo', name: 'terrestris TOPO-WMS', opacity: 0.8 });
```

### 6.3 WMTS Capabilities 与 EOX 3857 对齐

EOX 同时发布 WGS84 与 Web Mercator 两套图层。叠加到 Web Mercator 底图时：

1. 选择带 `_3857` 后缀的图层，如 `s2cloudless-2024_3857`，矩阵集选 `GoogleMapsCompatible`；
2. `wmtsTileTemplate()` 在未显式指定 `matrixSet` 时优先匹配 `/3857|GoogleMapsCompatible/i`，避免默认 `WGS84` 矩阵集导致瓦片错位；
3. `fetchWmtsCapabilities()` 识别 `WMTSCapabilities.xml` 结尾的 URL，不再重复追加 query；
4. EOX Capabilities 中的 ResourceURL 若写成 `http`，同域自动升级为 `https`，避免 307 跳转导致空白；
5. 复用已解析的 `capabilities`，避免重复 `GetCapabilities` 请求。

```ts
const cap = await map.getWmtsCapabilities('https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml');
await map.addWmtsFromCapabilities(
  'https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml',
  's2cloudless-2024_3857',
  { id: 'eox-wmts', name: 'EOX 影像', matrixSet: 'GoogleMapsCompatible', opacity: 0.95, capabilities: cap },
);
```

> 注意：EOX 为公开限流服务，并发瓦片请求可能需数秒陆续返回；示例中心提供「3857 影像对齐校验」按钮，用 ArcGIS 3857 影像在同等矩阵集下即时验证对齐。

---

## 7. 专题图与动效

### 7.1 专题图（原生 GPU 图层）

| 方法 | 参数 | 渲染方式 |
|---|---|---|
| `addHeatmap(points, opts?)` | 点数组，`{ radius, intensity, gradient, weightField, opacity }` | MapLibre `heatmap` layer |
| `addCluster(points, opts?)` | 点数组，`{ clusterRadius, maxZoom, color, textColor }` | GeoJSON `cluster: true` + 聚合圆与数量 `symbol` |
| `addChoropleth(geojson, valueField, opts?)` | 面数据、字段、`{ breaks, colors, opacity }` | `step` 表达式分级填色与图例 |
| `addGridStat(bounds, cellSize, data, opts?)` | 范围、格网尺寸、点数据 | NetTopologySuite/JTS 纯逻辑网格统计 + GeoJSON |
| `addHexbin(points, opts?)` | 点数组 | 六边形分箱 + GeoJSON |
| `addIsoline(gridData, opts?)` | 规则格网数据 | Marching Squares 等值线/等值面 |

### 7.2 纹理贴图与动效

`addFlowLine(wkt, opts)`、`addPulsePoint(lng, lat, opts)`、`addFlyLine(from, to, opts)`、`addRadarScan(lng, lat, opts)`、`addWaterWave(wkt, opts)`、`addPatternFill(wkt, imgUrl, opts)`、`addWktImageTrack(wkt, imgUrl, opts)`、`addImageOverlay(bounds, imgUrl, opts)`、`addWktImage(wkt, imgUrl, opts)`、`addMarkerIcon(lng, lat, iconUrl, opts)`、`addSpriteAnimation(lng, lat, frames, opts)`、`addVideoOverlay(bounds, videoUrl, opts)`。

- 统一使用 Canvas 投影覆盖层，监听 `move` / `render` / `rotate` / `pitch` / `resize` 事件同步重绘（内部经 `onMapEvents()` 拆分注册，兼容旋转俯仰）。
- 返回 `EffectHandle`（或 `WktImageHandle`），提供 `id` / `paused` / `destroyed` / `pause()` / `resume()` / `stop()`；另可调用 `pauseEffect(id)` / `resumeEffect(id)`。`pause()` 仅冻结当前帧，`resume()` 从原帧继续；`stop()` 会销毁句柄并从动画中枢移除，之后需重新调用 `addXxx()` 才能再次播放。
- `page.destroy()` 自动暂停并清理全部动效。

---

## 8. 交互、编辑与要素拾取

| 方法 | 参数 | 返回 / 行为 |
|---|---|---|
| `pickFeature(pixel, opts?)` | `[x, y]`, `{ layerIds? }` | 命中要素与 `layerId`；底层 `queryRenderedFeatures` |
| `highlight(id, opts?)` | 图层或要素 id | 高亮覆盖；配合 `featureclick` 事件使用 |
| `addPopup(lngLat, html, opts?)` | 坐标、HTML | `PopupHandle`，支持 `close()` / `remove()` |
| `hoverTooltip(opts?)` | `{ layerIds?, template?, formatter?, html? }` | 悬停提示句柄；模板支持 `{字段名}` 占位 |
| `addContextMenu(items, opts?)` | 菜单项数组 | 右键菜单句柄；项支持 `divider` / `disabled` / `onClick(ctx)` |
| `selectMode(mode, opts?)` | `'none' \| 'single' \| 'multi' \| 'box'` | `SelectModeHandle`，`onChange` 回调选中要素 |
| `draw(opts?)` | `{ type, layerId, style, singleFeature?, continuous?, onDraw?, onDrawEnd? }` | 绘制控制器：`getType` / `setType` / `getFeatures` / `toWkt` / `undo` / `clear` / `destroy`；点/圆/矩形单击或两击完成，线/面双击结束并写入 `layerId` 图层（默认 `wgs-draw`）。`LineString` 坐标会独立拷贝，避免提交后清空临时点数组导致已存要素坐标变空；混合几何类型时渲染层随数据动态补齐，`circle` 层带 `geometry-type` 过滤避免面顶点出现圆点；`undo` 从源图层真正移除最后一笔；`clear` 清空整个 `layerId` 绘制图层（包括切换绘制句柄前已写入的要素），清空后可继续绘制；切换类型推荐复用 `setType()` 而非重建句柄 |
| `drawTool(type?, opts?)` | `'Point' \| 'LineString' \| 'Polygon'` | 快速切换绘制类型 |
| `editFeature(id, opts?)` | 要素 id，`{ layerId?, allowTranslate?, onGeometryChange?, onComplete?, onCancel? }` | `EditFeatureHandle`：橙色虚线预览 + 白色顶点手柄，支持点/线/面（含 Point / MultiPoint）顶点拖拽、整体平移、双击删点，`commit()` 调用 `commitFeature()` 写回源图层并刷新渲染；悬停顶点时提前禁用 `dragPan` 防止变成平移地图；直接引用原始坐标环，拖拽实时更新预览几何 |
| `commitFeature(layerId, feature)` | 图层 id、要素 | 按 `feature.id` 精确替换同图层要素；仅当双方 `properties.id` 均非空时回退按属性 id 匹配，避免无 `properties.id` 的要素误命中首个要素 |
| `snapToFeature(opts?)` | `{ pixelTolerance?, layerIds?, enabled? }` | `SnapHandle`：顶点优先、其次参考边的像素吸附（默认 12px），命中时显示橙色吸附圈；排除集只取编辑开始时的原始自身顶点，因此吸附到参考点后不会被下一帧误排除；所有图层（含参考点/线/面）均可作为编辑目标 |
| `measureDistance` / `measureArea` / `measureAngle` / `clearMeasurements` | `{ onSuccess?, onError? }` | 球面大地线距离、球面面积、三点夹角；点击落点、双击结束，实时虚线预览并在结束后持久写入 `wgs-measure-{type}-{seq}` SDK 图层（含几何、顶点、数值标签），`clearMeasurements()` 一次清除全部量测图层与标签 |

事件通过 `map.on(event, cb)` / `map.off(event, cb)` 订阅：

| 事件 | 载荷 |
|---|---|
| `click` / `dblclick` / `rightclick` / `hover` | `{ lngLat: [lng, lat] }` |
| `featureclick` | `{ lngLat, layerId, properties, geometryType, feature }` |
| `moveend` / `zoomend` / `rotateend` / `pitchend` | 当前 `ViewState` |
| `layer:add` / `layer:remove` / `layer:visible` / `layer:opacity` / `layer:change` | 图层变更信息 |
| `layer:lock-blocked` | `{ id }`，锁定图层被尝试修改时触发 |
| `basemap:change` | `{ id, name }` |
| `loadstart` / `loadend` / `error` | 加载状态与原生错误 |

---

## 9. 地图编排与辅助视图

### 9.1 双实例真裁剪卷帘

`swipeCompare(a, b, opts?)` 使用两个独立 `maplibregl.Map` 实例 + CSS `clip-path` 做真实裁剪（MapLibre 单 WebGL 画布无法逐层裁剪），兼容瓦片、矢量与 3D 地形。

| 选项 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `position` | `number` | `50` | 分隔轴百分比 0–100 |
| `orientation` | `'vertical' \| 'horizontal'` | `'vertical'` | 竖向或横向卷帘 |
| `labelA` / `labelB` | `string` | 图层 id | 两侧标签 |
| `container` | `HTMLElement` | `mapHost` | 挂载容器 |

返回 `SwipeController`：`setPosition(p)`、`getPosition()`、`setOrientation(o)`、`on('change', cb)`、`off('change', cb)`、`stop()` / `remove()`。调用 `stopSwipe()` 停止并释放两个辅助实例。

实现要点：
- 等待主图 `style.load` / `load` 就绪后再创建辅助实例，并以主图实时 `getStyle()` 为蓝本克隆底图与指定图层，避免辅助窗口无底图或样式 diff 竞态；
- 通过 `onMapEvents(host.map, 'move rotate pitch zoom', sync)` 用 `jumpTo` 双向同步相机，平移/旋转/俯仰/缩放后两侧始终对齐；
- `blinkCompare(a, b, interval)` 则是单实例图层交替显隐，适合快速闪烁比对；`stopBlink()` 恢复两侧显隐。

### 9.2 辅助视图套件

| 方法 | 参数 | 返回 / 说明 |
|---|---|---|
| `overviewMap(opts?)` | `{ enabled?, collapsed?, collapsible?, size? }` | 鹰眼 DOM，红框标示主图视野；`enabled: false` 移除 |
| `insetMap(bounds, opts?)` | `Bounds`, `{ id, size, sync?, zoomDelta?, layerIds? }` | `InsetMapHandle`：`setBounds` / `setSync` / `remove` |
| `magnifier(lng, lat, factor, opts?)` | 坐标、倍率、`{ id, size, followCursor?, followView?, layerIds? }` | `MagnifierHandle`：`setPosition` / `setFactor` / `on('move')` / `remove` |
| `multiPaneLayout(config)` | `{ panes: PaneConfig[], orientation?, sync?, syncOptions? }` | `MultiPaneHandle`：`setLayout` / `setSync` / `panes` / `remove`；`PaneConfig` 支持 `id` / `title` / `layers` / `center` / `zoom` / `bounds`。`sync !== false` 时所有窗格初始化为主图视角并双向广播同步，拖动任一窗格主图与其余窗格均跟随 |
| `differenceHighlight(geoA, geoB, opts?)` | WKT/GeoJSON，`{ id, style, zIndex }` | `DifferenceHighlightHandle`：`result` 为 difference 分析 GeoJSON，`remove()` 移除高亮图层 |
| `responsiveLayout()` | — | 监听窗口 resize，小屏隐藏鹰眼/画中画 |
| `syncMaps(maps, opts?)` | `maplibregl.Map[]`, `{ center?, zoom?, rotation?, bidirectional? }` | `SyncMapsHandle`，通过 `jumpTo` + 目标重入守卫同步相机；`bidirectional !== false` 时任一地图移动都广播给其余全部地图，避免从子视图发起的同步被主图守卫拦截 |

所有辅助视图均克隆主图实时 Style（保留底图、瓦片协议、矢量样式与显隐），并通过 `onMapEvents()` 订阅主图相机事件；主图样式尚未就绪时会等待就绪后再同步。

---

## 10. 时间轴、轨迹回放与逐帧导出

| 方法 | 参数 | 返回 |
|---|---|---|
| `createTimeline(opts?)` | `TimelineOptions` | `TimelineController`，同时注册为引擎当前时间轴 |
| `getTimeline()` | — | 当前 `TimelineController \| null` |
| `setLayerTimeBinding(id, binding)` | `LayerTimeBinding \| null` | `void`；`accumulate` 生成 `['<=', ['to-number', ['get', field]], now]`，`frame` 生成窗口区间，并订阅 `onTick` |
| `addTimeSeriesService(config)` | `{ url, type?, layer?, times, timeParam?, ... }` | `TimeSeriesServiceHandle`，随时间切换 WMS/WMTS/XYZ 图层 |
| `addTrajectoryPlayback(track, opts?)` | 轨迹点数组，`TrajectoryPlaybackOptions` | `MovingFeatureHandle`；**复用当前时间轴**（`opts.timeline ?? getTimeline()`），保证导出帧与回放共享时钟 |
| `addMovingFeature(track, opts?)` | 同上 | 同上别名 |
| `exportTimelineFrames(opts?)` | `ExportFramesOptions`（如 `{ count: 3 }`） | `Promise<Blob[]>`，按当前共享时间轴逐帧 seek 并导出 PNG |

```ts
const tl = map.createTimeline({ frames: [1700000000000, 1700003600000, 1700007200000], mode: 'accumulate' });
map.setLayerTimeBinding('events', {
  timeField: 'time', mode: 'accumulate', frameDuration: 3600000,
  getCurrentTime: () => tl.getCurrentTime(),
});
map.addTrajectoryPlayback(track, { timeline: tl });
const frames = await map.exportTimelineFrames({ count: 3 });
```

> 若 `addTrajectoryPlayback` 与 `exportTimelineFrames` 各自创建独立时钟，导出的多帧会完全相同；SDK 内部通过共享 `TimelineController` 避免该问题。

---

## 11. 导出、状态序列化与数据反导

| 方法 | 参数 | 返回 / 说明 |
|---|---|---|
| `exportImage(opts?)` | `{ scale?, dpi?, format?, quality?, filename?, autoDownload? }` | `Promise<Blob>`；`scale` 限制 1–4，临时 `setPixelRatio(scale)` + `resize()` + `triggerRepaint()`，在 `render` 事件内同步 `toDataURL`，再还原像素比；`application/pdf` 自动转调 `exportPdf` |
| `exportPdf(opts?)` | `{ scale?, width?, height?, title?, filename?, autoDownload? }` | `Promise<Blob>`；先导出 JPEG 再经 `jpegToPdf` 生成 PDF |
| `printMap(opts?)` | 同 `exportImage` | 打开新窗口打印导出图 |
| `toGeoJSON(layerId)` | `string` | FeatureCollection |
| `toWkt(id)` | `string` | WKT 字符串或数组 |
| `toKml(layerId, opts?)` | `{ autoDownload?, filename? }` | KML 文本 |
| `getFeaturesInExtent(bounds, opts?)` | `Bounds`, `{ layerIds? }` | 范围内要素数组 |
| `serializeState()` | — | `MapStateSnapshot`，含 center/zoom/rotation 与各图层显隐/透明度/顺序 |
| `restoreState(state)` | `MapStateSnapshot` | 以 `duration: 0` 恢复相机与图层状态 |

`autoDownload` 默认 `true`，示例和自动化测试中通常传 `false` 以直接消费 `Blob`。

---

## 12. 定位、视图历史与漫游

| 方法 | 返回 | 说明 |
|---|---|---|
| `locateMe(opts?)` | `Promise<LngLat>` | 获取当前位置并 `flyTo` + `showLocation` 脉冲标注 |
| `getCurrentPosition(opts?)` | `Promise<LngLat>` | 浏览器定位或可注入 provider |
| `viewHistory()` | `ViewHistoryHandle` | 前进/后退视图栈 |
| `lockView(opts?)` / `unlockView()` | `{ locked, unlock }` / `void` | 禁止交互拖拽 |
| `animateAlong(path, opts?)` | `AnimateAlongHandle` | 沿路径漫游相机 |
| `showLocation(lng, lat, opts?)` | `ShowLocationHandle` | 定位标注与精度圈 |
| `setLocateStyle(style)` | `void` | 自定义定位样式 |
| `trackLocation(opts?)` / `stopTracking()` | `{ stop }` / `void` | 持续定位 |
| `followLocation(enabled, opts?)` | `void` | 相机跟随位置 |
| `addressToCoord(address, opts?)` / `coordToAddress(lng, lat, opts?)` | `Promise<LngLat[]>` / `Promise<string>` | 地理编码与逆编码，可注入 provider |

---

## 13. ECharts / Three.js / deck.gl 叠加

### 13.1 ECharts 地理坐标系联动

```ts
const overlay = await map.addEchartsLayer({
  series: [{ type: 'effectScatter', coordinateSystem: 'wgsGeo', data: [[116.397, 39.908, 88]] }],
}, { id: 'echarts-scatter' });
map.removeEchartsLayer('echarts-scatter');
map.clearEchartsLayers();
```

- 内部注册 `wgsGeo` 自定义坐标系，以 `map.project()` 实时投影经纬度，ECharts 画布覆盖在地图之上；
- 主图 `move` 触发完整重绘；`moveend` / `zoomend` / `rotate` / `pitch` 事件经 `onMapEvents()` 分别订阅；
- 跨级别大幅缩放（`|Δzoom| > 1`）强制完整重绘而非 CSS transform 缩放，避免线宽与符号失真。

### 13.2 Three.js / deck.gl 透明叠加

`createThreeOverlay` / `createDeckOverlay`（位于 `webgis-sdk/three` 与 `webgis-sdk/maplibre` 的叠加扩展）通过 `OverlayHost` 共享相机视口：

- `onMapEvents(map, 'move rotate pitch', onMove)` 保证平移、缩放、旋转、俯仰时 Three.js 相机与 deck.gl `MapView` 跟随底图；
- deck.gl `MapView` 的 `zoom` / `pitch` / `bearing` 与 MapLibre 同尺度对齐；
- 叠加容器透明且 `pointer-events` 按配置透传，停止时调用 `offMove()` 解绑。

---

## 14. 几何分析与 WKT 工具

| 方法 | 参数 | 返回 |
|---|---|---|
| `buffer(wkt, distance, opts?)` | WKT、米、缓冲选项 | `GeoJsonFeatureCollection` |
| `clip` / `intersect` / `union` / `difference` | `(a, b, opts?)`，支持 WKT / GeoJSON | `GeoJsonFeatureCollection` |
| `queryByPoint(lng, lat, opts?)` / `queryByBox(bounds, opts?)` / `queryByCircle(center, radius, opts?)` / `queryByPolygon(geom, opts?)` | 空间条件 | 命中要素数组 |
| `nearestPoint(point, features, opts?)` | 点、要素集合 | `NearestPointResult \| null` |
| `parseWkt` / `stringifyWkt` | WKT / GeoJSON 几何 | 互转 |
| `transformWkt(wkt, from, to)` | WKT、源/目标 CRS | 转换后的 WKT（支持 EPSG:4326 / GCJ-02 / BD-09 / CGCS2000） |
| `getWktBounds` / `getWktPoints` / `getWktArea` / `getWktLength` | WKT | 范围 / 坐标点 / 球面面积(m²) / 球面长度(m) |

---

## 15. 错误码与能力矩阵

### 15.1 `SdkError`

| code | 含义 |
|---|---|
| `CONTAINER_NOT_FOUND` | 地图容器选择器或元素不存在 |
| `INVALID_CONFIG` | `config.engine` 不匹配、图层缺少 `url` 或参数非法 |
| `CAPABILITY_UNSUPPORTED` | 当前引擎未实现该能力 |
| `SERVICE_LOAD_FAILED` / `CORS_BLOCKED` | 服务请求失败或跨域拦截 |
| `TIMEOUT` / `INVALID_COORD` / `INVALID_STYLE` / `TOOL_NOT_REGISTERED` / `DISPOSED` / `ENGINE_UNSUPPORTED` / `UNKNOWN` | 标准错误码 |

`SdkError` 携带 `code` / `message` / `cause` / `context`。

### 15.2 `MAPLIBRE_CAPABILITY_MATRIX`

共 38 项，通过 `map.getCapabilities()` / `map.getCapabilityEntry(key)` 运行时查询。仅两项为引擎模型限制：

| 能力键 | 状态 | 说明 |
|---|---|---|
| `layer:3d-tiles` | `false` | `add3dTiles()` 返回 `{ supported: false, requiredEngine: 'cesium' }` |
| `layer:i3s` | `false` | `addI3s()` 返回 `{ supported: false, requiredEngine: 'cesium' }` |

MapLibre 原生亮点能力：`layer:mvt`、`layer:terrain`、`layer:3d-extrusion`、`layer:vector-tile-pick`、`style:expressions`、`layer:custom-webgl`、`view:globe`、`view:rotate`、`view:pitch`、`compare:swipe`（双实例真裁剪）、`export:image`（原生高 DPI）、`overlay:three-deck`、`overlay:echarts`。

---

## 16. 公开可调用服务清单（无需 key）

| 类别 | 地址 | 用途 |
|---|---|---|
| 离线经纬网 | `wgs-grid://{z}/{x}/{y}` | 零网络默认底图 |
| 天地图公开 WFS | `https://gisserver.tianditu.gov.cn/TDTService/wfs` | `TDTService:LRDL` / `BOUA` |
| EOX WMTS | `https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml` | `s2cloudless-2024_3857` + `GoogleMapsCompatible`（限流） |
| terrestris WMS | `https://ows.terrestris.de/osm/service` | `TOPO-WMS` |
| MapLibre DEM | `https://demotiles.maplibre.org/terrain-tiles/{z}/{x}/{y}.png` | 三维地形 |
| ArcGIS World Imagery | `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer` | 3857 影像对齐校验 |
| 本地 mock OGC | `/mock-ogc/wmts`、`/mock-ogc/wfs`、`/mock-ogc/tiles/{z}/{x}/{y}.png`、`/mock-ogc/tiles.pmtiles` | 示例中心离线服务 |

---

## 17. 合规、排障与生产提示

1. **密钥隔离**：天地图 `tk` 由业务方运行时注入，禁止写入代码与仓库；建议配置 Referer 白名单，商用场景走后端代理。
2. **底图合规**：境内项目使用具备审图资质的合规底图，不得直连境外瓦片作为正式底图。
3. **坐标系**：视图与公开 API 使用 EPSG:4326；WMS 1.3.0 与 WMTS 矩阵集必须匹配 Web Mercator 底图（`EPSG:3857` / `GoogleMapsCompatible`）。
4. **事件名**：MapLibre 原生 `map.on()` 不支持空格分隔多事件名；SDK 内部已用 `onMapEvents()` 处理，业务侧请逐个注册或使用事件数组。
5. **样式就绪**：初始化后样式异步加载，所有 SDK 图层写入会自动排队；若在外部直接调用 `map.map.addSource`，请先等待 `map.map.once('load', ...)`。
6. **导出跨域**：外域瓦片未开启 CORS 时无法进入 WebGL 画布与导出图；`exportImage` 通过 `render` 事件同步读取，不依赖 `preserveDrawingBuffer`。
7. **生命周期**：页面卸载务必调用 `page.destroy()`，停止卷帘、闪烁、时间轴、动效与事件监听。

---

## 18. 示例入口与测试覆盖

- 示例中心切换「MapLibre GPU」可浏览 10 个分类的 43 个独立示例；示例源码支持在线编辑重跑。
- E2E 回归位于 `e2e/maplibre-engine.spec.ts`，覆盖页面壳、绘制保留、过滤/锁定/排序、卷帘与辅助视图、高 DPI PNG/PDF、时间轴逐帧、WMS/TMS/WMTS、ECharts、Three.js / deck.gl 跟随等能力。
