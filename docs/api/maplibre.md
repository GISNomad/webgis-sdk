# WebGIS SDK API · MapLibre GPU 引擎

入口 `webgis-sdk/maplibre`，宿主另装 `maplibre-gl@^6.20.0`（高级地形、MLT、3D Tiles 与非墨卡托投影依赖 MapLibre 6 的 `color-relief`、`symbol-height-offset`、`addProjection` 等新 API）。这份文档按「安装 → 配置 → 样式 → 分类 API → 原理与排障 → 能力矩阵」组织，给出参数、返回值、行为边界与可复制示例；想直接看效果可在示例中心切换到「MapLibre GPU」（10 个分类、57 个独立示例）。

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
| `view.projection` | `'mercator' \| 'globe'` | `'mercator'` | MapLibre 原生球体投影 |
| `autoFit` | `AutoFitInput` | `true` | 数据上图自动缩放到范围；传 `false` 关闭 |
| `mapOptions` | `Record<string, unknown>` | `{}` | 透传给 `maplibregl.Map`，不可覆盖 `container` / `center` / `zoom` / `minZoom` / `maxZoom` |
| `navigationControl` | `boolean` | `false` | 是否叠加 MapLibre 原生导航控件（页面壳已有工具条） |
| `scaleControl` | `boolean` | `false` | 是否叠加原生比例尺控件 |
| `attributionControl` | `boolean` | `true` | 是否显示官方署名 |
| `antialias` | `boolean` | `true` | 抗锯齿与高 DPI 渲染 |
| `localIdeographFontFamily` | `string \| false` | 跨平台中文字体栈 | 映射 MapLibre `localIdeographFontFamily`：CJK 字符由本机字形绘制，不请求远程 glyphs PBF；`false` 改用服务端 glyphs |
| `localTextFont` | `string[]` | `DEFAULT_LOCAL_TEXT_FONT` | `addLocalTextLabels()` 默认 `text-font` 栈 |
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
| `setProjectionType(type)` | `'mercator' \| 'globe'` | `void` | MapLibre 原生球体投影 |
| `setSky(opts?)` / `setLight(opts?)` | 原生 Sky / Light 规范 | `void` | 大气与光照，版本不支持时静默忽略 |
| `addBookmark(name)` / `gotoBookmark(name)` | `string` | 书签对象 / `boolean` | 记录 center/zoom/bearing/pitch，`gotoBookmark` 以 900ms 动画恢复 |

```ts
map.setCamera({ center: [116.397, 39.908], zoom: 14, bearing: 35, pitch: 60, duration: 1200 });
map.setProjectionType('globe');
```

### 5.2 MapLibre 原生亮点

| 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|
| `addTerrain(url, opts?)` | DEM 瓦片模板或 TileJSON 地址，`MapLibreTerrainServiceOptions` | `ServiceCapabilityInfo & { id, sourceId, remove }` | 注册 `raster-dem` + `setTerrain`；URL 含 `tilejson` 或 `.json` 时按 `url` 注册 TileJSON，否则按 `tiles: [url]` 注册；`encoding` 默认按 URL 含 `terrarium` 自动识别，可选 `hillshade`、`sky`、`exaggeration`、`maxzoom`；内部等待样式就绪，可在建图后立即调用 |
| `setTerrainExtras(opts?)` | `{ url?, exaggeration?, sky?, hillshade?, encoding?, maxzoom? }` | 状态对象 | 传 `url` 直接加载地形；仅传 `exaggeration` 调整现有地形夸张系数 |
| `addExtrusion(data, opts?)` | GeoJSON / WKT / 点数组，`MapLibreExtrusionOptions` | 图层记录 | 原生 `fill-extrusion`，支持 `heightField`、`baseHeightField`、`height`、`color`（可传表达式）、`verticalGradient`、`opacity`、`duration` |
| `addMvt(url, style, opts?)` | URL、Style JSON/URL/模板、选项 | `Promise<ServiceLayerHandle>` | 原生 `vector` source + GPU 渲染；从 Style 推断 `source-layer`，可传 `layers` 白名单；相对瓦片模板 URL 自动归一化为绝对地址（MapLibre 5 在 Worker 中用 `new Request(url)` 拉取矢量瓦片，相对路径会构造失败），并保留 `{z}/{x}/{y}` 占位符 |
| `addPmtiles(url, opts?)` | `.pmtiles` 地址 | `Promise<ServiceLayerHandle>` | `addProtocol('pmtiles')`，读取归档 `vector_layers` 元数据自动创建 fill/line/circle 图层；归档地址同样自动绝对化 |
| `queryVectorFeatures(layerIds, bounds?)` | 原生或 SDK 图层 id 数组 | `Feature[]` | 底层 `queryRenderedFeatures` |
| `highlightVectorFeature(layerId, keyField, value)` | 图层、属性字段、属性值 | 高亮句柄 | 生成 `['==', ['to-string', ['get', keyField]], value]` 原生过滤层，自动继承源图层的 `source-layer`（适用于 MVT / PMTiles） |
| `addCustomWebGlLayer(layer, beforeId?)` | `CustomLayerInterface`、可选插入位置 | `void` | 与主图共享 WebGL 上下文；`beforeId` 可把自定义层插到指定层之下 |
| `addLocalTextLabels(features, opts?)` | `GeoJsonFeatureCollection`，`MapLibreLocalLabelOptions` | `MapLibreLayerRecord` | 注册离线中文 symbol 标注层，纯中文零远程 glyphs 请求，支持图层树显隐/排序 |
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

#### 5.2.1 离线中文标注与原生 Custom Style Layer

对齐 MapLibre 官方案例 `use-locally-generated-ideographs`、`style-labels-with-local-fonts`、`add-a-custom-style-layer` 与 `add-custom-layers-that-follow-the-terrain`：

- 引擎默认注入 `localIdeographFontFamily`（`"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", ...`），CJK 字符直接由本机字形渲染；`text-font` 使用 `DEFAULT_LOCAL_TEXT_FONT` 跨平台字体栈，离线中文标注不会请求远程 glyphs PBF。
- 原生导出工厂：`createGlPolygonCustomLayer()`（WebGL2 着色器多边形，`u_matrix = args.defaultProjectionData.mainMatrix`）、`createTerrainDrapeCustomLayer()`（经纬网格贴地）、`createTerrainPointsCustomLayer()`（地形高程立点）。三者均实现 `onAdd` / `render` / `onRemove`，离页或移除图层时释放 GL buffer / program / texture。
- 贴地语义：MapLibre 6 走 `renderToTerrainTile` 与 `prerender` + `renderTerrainHeightMap` 自动贴合地形瓦片；MapLibre 5 无该钩子，自动降级为 `map.queryTerrainElevation()` 的 CPU 高程采样，真实页面上同样可见贴地网格与高程立点。

```ts
import {
  DEFAULT_LOCAL_IDEOGRAPH_FONT_FAMILY,
  createGlPolygonCustomLayer, createTerrainDrapeCustomLayer, createTerrainPointsCustomLayer,
} from 'webgis-sdk/maplibre';

const page = createMapLibreMapPage('#map', config, {
  localIdeographFontFamily: DEFAULT_LOCAL_IDEOGRAPH_FONT_FAMILY,
});
const map = page.map;
map.addLocalTextLabels(citiesGeoJson, { id: 'cn-labels', fontSize: 22, haloWidth: 2 });
map.addCustomWebGlLayer(createGlPolygonCustomLayer({
  id: 'gl-triangle', color: [0.95, 0.25, 0.15, 0.45],
}));
map.addCustomWebGlLayer(createTerrainDrapeCustomLayer({ id: 'terrain-grid', bounds: [116.2, 39.6, 116.6, 40.0] }));
map.addCustomWebGlLayer(createTerrainPointsCustomLayer({ id: 'terrain-points', bounds: [116.2, 39.6, 116.6, 40.0] }));
```

#### 5.2.2 高级地形：等高线、多向山体阴影、色彩浮雕与悬浮标注

对齐官方案例 `add-contour-lines`、`add-a-multidirectional-hillshade-layer`、`add-a-color-relief-layer`、`elevate-symbols-above-the-terrain`：

| 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|
| `addContourLines(opts?)` | `MapLibreContourOptions` | `{ id, demSource, remove }` | `maplibre-contour` 的 `DemSource` + `setupMaplibre` 注册 `dem-shared://` 与 `dem-contour://` 协议，按视口动态生成等高线 MVT；`thresholds` 定义各缩放级次/主线间距（米），`label` 控制主线高程标注；默认 `zIndex: 5` |
| `addMultidirectionalHillshade(opts?)` | `MapLibreMultidirectionalHillshadeOptions` | `MapLibreLayerRecord` | `hillshade-method: 'multidirectional'` 多光源彩色阴影，`highlightColors` / `shadowColors` / `illuminationDirection` / `illuminationAltitude` 支持四光源数组；默认 `zIndex: 1` |
| `addColorRelief(opts?)` | `MapLibreColorReliefOptions` | `MapLibreLayerRecord` | MapLibre 6 `type: 'color-relief'` + `['interpolate', ['linear'], ['elevation'], ...]`；`ramp` 支持 `hypsometric` / `terrain` / `thermal` 内置色带或自定义 `[海拔米, 颜色]` 数组；默认 `zIndex: 0` |
| `addElevatedSymbols(features, opts?)` | `GeoJsonFeatureCollection`、`MapLibreElevatedSymbolsOptions` | `MapLibreLayerRecord` | `symbol-height-offset: ['get', heightField]` 数据驱动抬升，让标注悬浮于地形之上；默认 `zIndex: 20` |

> 叠加顺序由 `zIndex` 控制：色彩浮雕（0）→ 多向阴影（1）→ 等高线（5）→ 悬浮标注（20）。等高线默认使用 `https://demotiles.maplibre.org/terrain-tiles/{z}/{x}/{y}.png`（mapbox 编码，实际覆盖阿尔卑斯 N047E011 区域），换用其他 DEM 时传 `url` 与 `encoding: 'terrarium'`。

```ts
map.addTerrain('https://demotiles.maplibre.org/terrain-tiles/{z}/{x}/{y}.png', {
  id: 'dem', encoding: 'mapbox', exaggeration: 1.8, hillshade: false,
});
map.addContourLines({ id: 'contours', label: true });
map.addMultidirectionalHillshade({ id: 'multi-hill', exaggeration: 0.6 });
map.addColorRelief({ id: 'relief', ramp: 'hypsometric', opacity: 0.72 });
map.addElevatedSymbols(peaksGeoJson, { id: 'peaks', heightField: 'height', textField: 'label' });
```

#### 5.2.3 3D Tiles + Three.js 与射线拾取

对齐官方案例 `add-3d-tiles-3d-objects-and-models-using-threejs`、`raycast-3d-tiles-using-threejs`。`add3dTilesWithThree()` 基于 `maplibre-gl-three` 的 `ThreeDManager` 与 `3d-tiles-renderer` 挂载自定义 Three.js 图层，返回可直接做射线求交的句柄：

- `manager.init()` → `createLayer({ id })` → `map.addLayer(layer)` → `layer.load3dTiles({ tilesetUrl, offset })`；`verticalDatum` 默认关闭以避免外部 EGM96 GeoTIFF 依赖。
- `markers` 在 ECEF 空间放置 Three.js 球体，`gltfUrl` 可给最后一个标记挂 glTF 模型。
- `raycast({ clientX, clientY })`：相机射线经 `getAnchorLocalToEcefMatrix()` 转 ECEF，再由 `getAnchorEcefToLocalMatrix()` 转回 LocalSpace 与 `tilesAsset.getObject3D()` 求交，命中点通过 `ecefToLngLatAlt()` 还原 `{ point: [lng, lat], height }` 与 ECEF 坐标、射线长度。
- `showRayArrow(hit)` 在场景中绘制命中射线箭头；`destroy()` 移除自定义层并销毁 ThreeDManager。
- 数据集通常需要 `projection: 'globe'` 与匹配地形（如 Mapterhorn），并用 `offset: { east, up, south }` 校正垂直基准；公开 AGI HQ b3dm 从 S3 下载可能需十几秒，射线拾取应在资源加载完成后调用。

```ts
map.setMapProjection('globe');
map.addTerrain('https://tiles.mapterhorn.com/tilejson.json', { encoding: 'terrarium', hillshade: false });
const handle = await map.add3dTilesWithThree({
  id: 'hq-3d',
  tilesetUrl: 'https://pelican-public.s3.amazonaws.com/3dtiles/agi-hq/tileset.json',
  offset: { east: 0, up: -234, south: 0 },
  markers: [{ lngLat: [-75.598, 40.040], height: 130, color: 0xff00ff, radius: 10 }],
});
const hit = handle.raycast({ clientX: 640, clientY: 400 });
if (hit) handle.showRayArrow(hit);
```

### 5.2.4 球体与全球进阶

| 方法 | 参数 | 返回 / 行为 |
|---|---|---|
| `setGlobeAtmosphere(opts?)` | `{ stops?, anchor?, position?, globe? }` | 切 `globe` 并设 `sky.atmosphere-blend` 缩放插值与 `light`；返回 `remove()` |
| `setSkyFog(opts?)` | `{ skyColor, horizonColor, fogColor, skyHorizonBlend, horizonFogBlend, fogGroundBlend, atmosphereBlend, enabled }` | `setSky` 全参数天空雾效；未传 `atmosphereBlend` 时保留既有大气混合 |
| `setRenderWorldCopies(enabled)` | `boolean` | `setRenderWorldCopies` + `jumpTo(center)` 无动画重绘，开关世界副本；**仅 `mercator` 投影有视觉差异**，`globe` 下 MapLibre 不绘制平铺副本，需先 `map.setProjection({ type: 'mercator' })` 并定位 180° 经线附近 |
| `addCrossMeridianLine(coords, opts?)` | `LngLat[]`, `{ id?, color?, width?, label?, zIndex? }` | 相邻经度差 >180° 自动 ±360° 折返，注册折线与沿线标注（`splitAntimeridianLine` 可单独调用） |
| `addGlobeTerrainHeatmap(opts?)` | `{ id?, features?, demUrl?, weightField?, maxzoom?, exaggeration? }` | Globe + Mapterhorn DEM + hillshade + 热力/圆点分层；返回 `remove()` |
| `addGlobeExtrusion(opts?)` | `{ id?, source?, sourceLayer?, color?, heightField?, baseField?, opacity? }` | 自动探测 building source-layer 并插到首个 symbol 下方 |

### 5.2.5 动态源与实时数据

| 方法 | 参数 | 返回 / 行为 |
|---|---|---|
| `addCanvasSource(opts)` | `{ id?, coordinates, draw(ctx, frame, w, h), width?, height?, animate?, fps?, opacity? }` | 创建隐藏 canvas 逐帧绘制并注册 `canvas` 源；返回 `{ id, canvas, remove() }` |
| `addVideoSource(opts)` | `{ id?, urls, coordinates, muted?, loop?, autoplay? }` | 注册 `video` 纹理源；返回 `{ id, video, remove() }` |
| `addStretchableImage(opts)` | `{ id?, url, stretchX?, stretchY?, content?, pixelRatio?, features, textField? }` | `loadImage` + `addImage` 九宫格拉伸 + `icon-text-fit: 'both'` |
| `addFallbackImageSymbols(opts)` | `{ id?, features, iconField?, suffix?, fallbackIcon?, textField? }` | `coalesce(['image', concat(icon, suffix)], ['image', fallback])` 降级图标 |
| `updateGeoJsonFeature(sourceId, feature)` | 源 ID 与 Point/FeatureCollection | 直接 `GeoJSONSource.setData`，不重建图层 |
| `startLiveTrack(opts)` | `{ id?, sourceId?, features, intervalMs?, follow?, flySpeed?, showLayer?, layerColor?, layerRadius? }` | 默认自动注册实时圆点渲染层（纳入图层树），定时 `setData` 推送并可选跟随；返回 `{ stop(), update(), remove() }`，已有渲染层时传 `showLayer: false` |

### 5.2.6 标注与图标进阶

| 方法 | 参数 | 返回 / 行为 |
|---|---|---|
| `findFirstSymbolLayerId()` | — | 返回样式中首个 `symbol` 图层 ID，用于 `beforeId` |
| `insertLayerBelowLabels(def, sourceSpec, layerSpec, beforeId?)` | 图层定义 + source/layer 规范 | 在标注层下方插入图层并纳入图层树托管 |
| `setRichTextLabels(layerId, segments)` | `Array<{ field, scale?, color?, font?, newline? }>` | 构造 `format` 表达式分段设置字号/字体/颜色；空白样式缺 `glyphs` 时自动补 `DEFAULT_GLYPHS_URL`（CJK 仍走本机字形） |
| `setMapLanguage(language, layerIds?, fieldTemplate?)` | 语言码（如 `'zh'`）、可选图层 ID 与字段模板如 `'label_{lang}'` | 递归替换 `text-field` 中的 `name` 为 `coalesce(['get', 'name:<lang>'], ['get', 'name_<lang>'], ['get', 'name'])`，保留 `format` 富文本分段；返回受影响图层 ID |
| `setLabelCase(layerId, mode)` | `'none' \| 'uppercase' \| 'lowercase'` | `text-transform` |
| `addVariablePlacementLabels(opts)` | `{ features, textField?, iconField?, anchors?, sortKeyField? }` | `text-variable-anchor-offset` + `symbol-sort-key` |
| `setSymbolFilter(layerId, opts)` | `{ keyword?, field?, ids?, idField? }` | 按文本关键字或 ID 列表设置图层过滤；`{}` 时调用 `setFilter(layerId, null)` **真正清除过滤** |
| `addGeneratedIcon(opts)` | `{ features, draw?(ctx, size), size?, pixelRatio?, textField? }` | Canvas 生成图标注册到 sprite，配合 `coalesce` 降级 |
| `startGpuIconAnimation(opts)` | `{ layerId, degreesPerSecond?, frames?, fps? }` | `icon-rotate` 逐帧旋转或 `icon-image` 序列切换，返回 `stop()` |

### 5.2.7 表达式与相机动效进阶

| 方法 | 参数 | 返回 / 行为 |
|---|---|---|
| `addGradientLine(opts)` | `{ features, stops?, width?, dasharray?, opacity? }` | GeoJSON 源开启 `lineMetrics` 并用 `['line-progress']` 插值；`dasharray` 可叠加渐变虚线 |
| `addRoundedExtrusion(opts?)` | `{ source?, sourceLayer?, cornerRadius?, heightField?, baseField?, color?, opacity? }` | `fill-extrusion-rounded-corner-distance`，返回 `setCornerRadius` / `setHeightMultiplier` / `setOpacity` / `remove` |
| `setZoomBuildingColor(layerId, opts?)` | `{ startZoom?, endZoom?, startColor?, endColor?, fadeIn? }` | `interpolate(['exponential', 0.5], ['zoom'])` 平滑着色与淡入 |
| `setSourceTileLod(maxZoomLevelsOnScreen, tileCountMaxMinRatio, sourceId?)` | 数值 | 高俯仰角瓦片 LOD 控制 |
| `startCameraOrbit(opts?)` | `{ degreesPerSecond?, pitch?, bearing? }` | RAF 驱动 `rotateTo` 绕点环绕，返回 `stop()` |
| `setVanishingPointPadding(padding, duration?)` | `{ top?, bottom?, left?, right? }` | `easeTo({ padding })` 偏移灭点，适配浮动侧栏 |
| `addFollowMouseSymbol(opts?)` | `{ id?, radius?, color?, wrap? }` | `mousemove` 更新点源，返回 `remove()` |

### 5.2.8 交互与导航进阶

| 方法 | 参数 | 返回 / 行为 |
|---|---|---|
| `setInteractionHandlers(opts)` | 7 个 handler 布尔开关 + `cooperativeGestures` | 运行时 `enable()` / `disable()` |
| `restrictPanningArea(bounds)` | `Bounds` | `setMaxBounds` 限制平移范围 |
| `enableBoxSelection(opts?)` | `{ layerIds?, onSelect(ids, features) }` | Shift 拖框选，恢复相机避免默认缩放，返回 `stop()` |
| `startPerformanceMonitor(onUpdate?)` | 回调接收 `{ loadMs, idleMs, fps, frames }` | 监听 `load` / `idle` / `render`，返回 `getStats()` / `stop()` |
| `addNavigationControls(opts?)` | `{ navigation?, scale?, fullscreen?, globe?, terrain?, visualizePitch? }` | 批量挂载官方控件，返回 `remove()` |
| `enableHashRouting()` | — | `#zoom/lng/lat/bearing/pitch` 与相机双向同步，返回 `stop()` |
| `isWebGlSupported()` | — | 检测 WebGL2 / WebGL 可用性 |
| `enableFirstPersonWalk(opts)` | `{ origin, eyeHeight?, walkSpeed?, turnSpeed?, lookAhead?, zoom?, target? }` | `MercatorCoordinate` + `calculateCameraOptionsFromTo` 眼高漫游（WASD），返回 `stop()` / `getPose()` |

### 5.2.9 室内 3D 与 HTML 聚类

| 方法 | 参数 | 返回 / 行为 |
|---|---|---|
| `addIndoorExtrusion(opts)` | `{ data, floor?, floorField?, colorField?, heightField?, baseField?, opacity? }` | 室内楼层平面 `fill-extrusion`，支持 `setFloor(floor?)` 与 `remove()`；`floor` 必须匹配数据 `level` 值域（官方案例 `indoor-3d-map.geojson` 仅 `level: 1`） |
| `addHtmlClusters(opts)` | `{ data, clusterRadius?, bins?, valueField?, onClusterClick? }` | `clusterProperties` 分级统计 + 缓存 HTML SVG 环形图 Marker；Marker 显隐/透明度与图层树记录同步，返回 `remove()` |
| `addPopulationDensity(opts)` | `{ features, valueField?, radius? }` | 加权热力 + 高值圆点分层；默认权重/半径/低缩放圆点针对国家级视角优化，`radius` 支持 zoom 插值表达式，返回 `remove()` |

### 5.2.10 地图级选项、图标字体与 Globe 自定义层

| 方法 / 导出 | 参数 | 返回 / 行为 |
|---|---|---|
| `buildMapLibreMapOptions(opts)` | `{ centerClampedToGround?, elevation?, cooperativeGestures?, attributionPosition?, maxPitch? }` | 生成可合并进 `createMapLibreMapPage(..., config, { mapOptions })` 的 MapOptions；抬高视角需 `centerClampedToGround: false` + `maxPitch: 105` |
| `setCenterClampedToGround(enabled, elevation?)` | `boolean`, `number?` | 运行时切换相机中心地面钳制并设定高程（米）；`getCenterElevation()` 读取 |
| `setCooperativeGestures(enabled)` / `isCooperativeGesturesEnabled()` | `boolean` | 运行时开关协作手势；构造时 `cooperativeGestures: true` 为官方推荐方式 |
| `setAttributionPosition(position)` | `ControlPosition` | 移动 `AttributionControl` 到指定角，返回恢复函数 |
| `setMissingStyleImageResolver(resolver?)` | `(id) => Promise<HTMLImageElement \| ImageBitmap \| void>` | 注册缺失图标解析器；默认 `createRemoteSvgResolver()` 把远程 SVG 转 data URL 后 `addImage` |
| `addRemoteSvgSymbol(opts)` | `{ url, features, iconSize?, name? }` | 以远程 SVG URL 作为 `icon-image` 的符号图层，返回 `remove()` |
| `addAnimatedIcon(opts)` | `{ features, size?, durationMs?, color?, draw?, pixelRatio? }` | `StyleImageInterface` 逐帧 Canvas 绘制脉冲图标并 `triggerRepaint`，返回 `remove()` |
| `addImageSeries(opts)` | `{ urls, coordinates, intervalMs?, opacity? }` | 多帧 `image` source 轮播（雷达/云图时序），返回 `stop()` / `remove()` |
| `setFontFaces(faces)` | `Record<string, unknown> \| null` | MapLibre 6 `style.font-faces`：按字体栈声明字体文件与 `unicode-range` |
| `useWebFont(opts)` | `{ family, fontSpec?, layerIds?, textFont? }` | `document.fonts.load` 加载 Web Font 后更新 symbol 图层 `text-font`，返回布尔值 |
| `addGlobeSimpleCustomLayer(opts?)` | `{ vertices?, color?, beforeId? }` | `shaderData.variantName` 自适应 globe/mercator 的 `projectTile` 自定义 WebGL 三角面 |
| `addGlobeTileMeshCustomLayer(opts?)` | `{ wraps?, alpha?, beforeId? }` | `createTileMesh` 细分瓦片网格 + `getProjectionData` 自定义球面瓦片层 |
| `getGlobeZoomAdjustment(oldLat, newLat)` / `flyToGlobeWithConsistentSize(opts)` | `number, number` / `{ center, zoomDelta?, duration? }` | 抵消球体在高纬度自动放大的缩放补偿量并据此飞行 |
| `importProjectionHandlerInWorkers(workerScriptUrl?)` | `string?` | `maplibregl.importScriptInWorkers` 注入 proj4 投影处理器（默认内联本地 UMD 构建，零 CDN），使 GeoJSON 在非墨卡托投影下正确切片 |
| `addPolarGeoJson(opts?)` | `{ features?, basemap?, center?, zoom? }` | EPSG:3413 极方位投影 + NASA GIBS 底图 + 原生经纬度 GeoJSON 叠加与点击弹窗 |
| `geocodeWithNominatim(query, opts?)` | `{ endpoint?, limit?, acceptLanguage?, countryCodes?, timeoutMs?, fetchImpl? }` | 纯 `fetch` 正向地理编码（默认 8s 超时），返回带 `bbox` 中心的 `MapLibreGeocodeResult[]` |

> `registerCrsProjection()` 会自动触发 `importProjectionHandlerInWorkers()`；底层 `setMapProjection()` 返回投影应用完成的 `Promise<void>`，内部先等待 Worker 处理器注入再切换投影，`addPolarGeoJson()` 则在该 Promise 完成后才注册 GeoJSON 源，避免 Worker 侧 `createWorkerCRSHelper` 在 handler 就绪前缓存空投影。MapLibre 6.23 Worker 的 `setProjectionHandler` 为模块函数，注入脚本会先调用再赋值以兼容不同小版本。
> 默认内联 UMD 脚本在 Worker 中通过 `globalThis.eval` 执行，若生产 CSP 禁止 `unsafe-eval`，请把自定义 Worker 脚本部署到自有静态资源并通过 `importProjectionHandlerInWorkers(workerScriptUrl)` 传入。
> Nominatim 公开服务有速率限制（≤1 req/s）且要求合规 User-Agent；当前网络不可达时应通过 `endpoint` 指向自有代理实例，或用 `fetchImpl` 注入 mock 响应。

> 图层树透明度通过 `MapLibreLayerManager.onLayerChange()` 与原始 paint 值/表达式相乘，不会覆盖 `heatmap-opacity`、`fill-extrusion-opacity` 等原生插值表达式；DOM Marker 叠加层通过订阅同一事件同步显隐与透明度。
> COG 色带示例 `kriging.tif` 的实际范围为 `0.500°E–0.505°E / 41.652°N–41.661°N`（约 0.6km × 1.2km），需定位到 `[0.5026, 41.6565]`、zoom 15.5 附近才能看到 `BrewerSpectral9` 色带。

```ts
map.setGlobeAtmosphere();
map.setSkyFog({ skyColor: '#0b3d91', horizonColor: '#93c5fd' });
map.addCrossMeridianLine([[-72.42, -16.59], [140.27, 35.68]], { label: 'Crosses 180th meridian' });
map.addCanvasSource({
  coordinates: [[91.44, 21.50], [100.35, 21.50], [100.35, 13.97], [91.44, 13.97]],
  draw: (ctx, frame, w, h) => { /* 逐帧绘制 */ },
});
```

### 5.2.11 官方案例第三方集成与垂直场景（B / C 档）

以下能力按 MapLibre 官方案例逐条封装，第三方依赖均为 **optional peerDependency + 按需动态 import**，不使用该能力的宿主无需安装。

| 方法 / 导出 | 参数 | 返回 / 行为 |
|---|---|---|
| `addQuantizedMeshTerrain(opts)` | `{ layerJsonUrl, boundsOverride?, maxZoom?, attribution?, exaggeration?, hillshade?, hillshadeExaggeration?, protocol?, fetchImpl?, name?, zIndex? }` | `Promise<MapLibreQuantizedMeshHandle>`：`{ terrainSourceId, hillshadeLayerId?, protocol, dataset, remove() }`；加载 Cesium `layer.json`，用 `maplibre-gl-3dtiles-terrain` 注册 `quantized-mesh` 协议与 `@here/quantized-mesh-decoder` 解码，将不规则 TIN 重采样为 terrarium `raster-dem` 瓦片后调用 `setTerrain()`；可选独立 hillshade 源（避免与地形争抢瓦片缓存）并纳入图层树。另导出 `loadQuantizedMeshDataset()` |
| `addBabylonModel(opts)` | `{ lngLat, altitude?, modelUrl?, worldRotate?, scale?, lightIntensity?, showAxes?, cloneOffsets?, babylon?, onModelLoaded?, onModelError?, beforeId?, layerId? }` | `Promise<MapLibreBabylonHandle>`：`{ layerId, babylon, getState(), loadModel(url), remove() }`；以 `CustomLayerInterface` 与 MapLibre 共享 GL 上下文，Mercator `worldMatrix` × `defaultProjectionData.mainMatrix` 驱动 Babylon 投影矩阵，`scene.autoClear=false` + `engine.wipeCaches(true)` 保证与底图混合；模型不可达时生成可见占位盒 |
| `addTerraDrawControl(opts?)` | `{ modes?, open?, position?, controlClass? }` | `Promise<MapLibreTerraDrawHandle>`：`{ control, remove() }`；挂载 `@watergis/maplibre-gl-terradraw` 控件并自动加载其 CSS，默认开启官方案例 13 种模式（`DEFAULT_TERRA_DRAW_MODES`），可通过 `control.getFeatures()` 读取绘制结果 |
| `addMapboxDrawControl(opts?)` | `{ displayControlsDefault?, controls?, styles?, position?, drawClass? }` | `Promise<MapLibreMapboxDrawHandle>`：`{ control, getAll(), getMode(), changeMode(), deleteAll(), remove() }`；自动把 `MapboxDraw.constants.classes` 映射到 `maplibregl-*`，注入 17 层 MapLibre 兼容样式 `MAPBOX_DRAW_MAPLIBRE_STYLES`，监听 `draw.create / draw.update / draw.delete` |
| `sphericalPolygonArea(features)` | GeoJSON 要素数组 | 球面多边形面积（平方米，对齐 `turf.area` 量级），支持 Polygon / MultiPolygon 与内环扣除 |
| `addLocalGeoJsonFileLoader(opts?)` | `{ sourceId?, layerId?, name?, fillColor?, outlineColor?, fillOpacity?, lineColor?, circleColor?, autoFit?, preferFileSystemAccess?, onLoaded?, onError? }` | `MapLibreLocalGeoJsonHandle`：`{ sourceId, layerId, pickFile(), loadFile(file), loadText(text), remove() }`；优先 `window.showOpenFilePicker`（File System Access API），不支持或拒绝时回退动态 `<input type=file>` + `FileReader`；解析后按点 / 线 / 面三层注册进图层树。另导出 `parseGeoJsonText()`、`readFileAsText()` |
| `addPhotosphere(opts)` | `{ lngLat, imageUrl, zoom?, eyeHeight?, exitView?, showMarker?, autoPrepareCamera?, maxPitch?, onEnter?, onExit? }` | `Promise<MapLibrePhotosphereHandle>`：`{ photosphere, marker?, enter(), exit(), getMode(), remove() }`；基于 `maplibre-gl-photosphere` 的 360° 全景球，点击蓝色标记平滑进入、拖拽环视、退出恢复视角；默认自动设置 `centerClampedToGround: false`、`minPitch: 5`、`maxPitch: 175` |
| `createScrollStory(opts)` | `{ chapters: MapLibreScrollStoryChapter[], scrollContainer?, activeClass?, initialChapter?, onChange?, throttleMs? }` | `MapLibreScrollStoryHandle`：`{ goTo(id), refresh(), getActiveChapter(), destroy() }`；按 `isChapterOnScreen()` 检测当前可见章节，调用 `map.flyTo()` 并切换章节高亮类；`scrollContainer` 默认 `window`，也可传右侧滚动面板元素。另导出 `isChapterOnScreen()` |

**对应官方案例**：`add-3d-terrain-from-quantized-mesh-tiles`、`add-a-3d-model-with-babylonjs`、`draw-geometries-with-terra-draw`、`draw-polygon-with-mapbox-gl-draw`、`view-local-geojson-experimental`、`view-local-geojson`、`enter-a-360-photosphere`、`fly-to-a-location-based-on-scroll-position`。

**依赖与边界**：

- Quantized Mesh 需要数据集 `layer.json` 的 `format === 'quantized-mesh-1.0'`；swisstopo 公开服务省略 `available` 字段，须传 `boundsOverride` 与 `maxZoom` 合成瓦片可用性。示例中心使用 `https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/layer.json`（瑞士范围 `5.6°E–11.0°E / 45.5°N–48.2°N`）。
- Babylon.js 官方案例使用 `babylonjs@5.42.2` + `babylonjs-loaders@5.42.2`；其 `babylon.module.d.ts` 全局声明 `Element.requestPointerLock(): void` 与 TS 5.7 DOM lib 冲突，编译期通过 `tsconfig.json` `paths` 指向轻量隔离声明 `src/types/vendor-babylon.d.ts`，运行期仍解析真实 npm 包。
- Mapbox Draw 与 MapLibre 6 的 DOM 类名不同，必须通过 `constants.classes` 映射并传入兼容样式（官方案例兼容修复）；`@watergis/maplibre-gl-terradraw` 与 `@mapbox/mapbox-gl-draw` 的 CSS 由封装模块按需注入。
- File System Access API 仅在 Chromium 系浏览器安全上下文可用；`showOpenFilePicker` 抛 `AbortError`（用户取消）时 `pickFile()` 返回 `null`，不视为错误。
- 360° 全景图需为 equirectangular 等距柱状投影且允许 CORS；`maxPitch > 90` 与 `centerClampedToGround: false` 是相机进入全景的必要条件。
- 滚动叙事在 `destroy()` 时解绑 scroll 监听；`goTo(id)` 对当前激活章节幂等，避免重复触发 `flyTo`。

```ts
// Quantized Mesh 地形
await map.addQuantizedMeshTerrain({
  layerJsonUrl: 'https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/layer.json',
  boundsOverride: { west: 5.6, south: 45.5, east: 11.0, north: 48.2 },
  maxZoom: 14, exaggeration: 1.2,
});
// Babylon.js glTF 模型
await map.addBabylonModel({
  lngLat: [148.9819, -35.39847],
  modelUrl: 'https://maplibre.org/maplibre-gl-js/docs/assets/34M_17/34M_17.gltf',
  cloneOffsets: [{ x: 25, z: 25 }],
});
// 第三方绘制 + 本地 GeoJSON + 360° 全景 + 滚动叙事
const draw = await map.addMapboxDrawControl();
map.map.on('draw.create', () => console.log(sphericalPolygonArea(draw.getAll().features)));
const loader = map.addLocalGeoJsonFileLoader({ name: '本地 GeoJSON' });
await loader.pickFile();
await map.addPhotosphere({ lngLat: [2.286828, 48.856625], imageUrl: '...' });
const story = map.createScrollStory({ chapters: [{ id: 'baker', center: [-0.1559, 51.5183], zoom: 15.5 }] });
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
| `addCog(url, opts?)` | COG `.tif` 地址，`MapLibreCogOptions` | `MapLibreLayerRecord` | `cog://` 协议 + HTTP Range 按需读取内嵌瓦片，支持 RGB、单波段色带与 `#dem` 高程 |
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

### 6.4 COG 云优化 GeoTIFF 栅格源

对齐官方案例 `add-a-cog-raster-source`，通过 `@geomatico/maplibre-cog-protocol` 注册 `maplibregl.addProtocol('cog', cogProtocol)`；`toCogProtocolUrl()` 负责把地址绝对化并追加协议片段：

| 模式 | 选项 | 协议 URL | 渲染层 |
|---|---|---|---|
| RGB / 灰度影像 | 默认 | `cog://https://.../image.tif` | `raster` |
| 单波段色带 | `colorScheme`、`colorMin`、`colorMax`、`colorContinuous`、`colorReverse` | `cog://...#color:BrewerSpectral9,1.7,1.8,c-` | `raster` |
| DEM 高程 | `dem: true`、`exaggeration`、`hillshade` | `cog://...#dem` | `raster-dem` + `hillshade` + `setTerrain` |

COG 必须为 EPSG:3857（Web Mercator）且服务器支持 HTTP Range 与 CORS；浏览器仅按视口请求需要的字节范围，无需瓦片预处理或瓦片服务器。

```ts
map.addCog('https://maplibre.org/maplibre-gl-js/docs/assets/cog.tif', { id: 'cog-rgb', name: 'RGB COG' });
map.addCog('https://labs.geomatico.es/maplibre-cog-protocol/data/kriging.tif', {
  id: 'cog-ramp', colorScheme: 'BrewerSpectral9', colorMin: 1.7, colorMax: 1.8, colorContinuous: true,
});
map.addCog('https://cdn.geomatico.es/pirineo_dem_cog_256.tif', { id: 'cog-dem', dem: true, exaggeration: 1.5 });
```

### 6.5 MLT 矢量瓦片与 addProtocol 属性变换

对齐官方案例 `display-a-map-with-mlt` 与 `use-addprotocol-to-transform-feature-properties`：

| 方法 | 参数 | 返回 | 说明 |
|---|---|---|---|
| `addMltStyle(opts?)` | `MapLibreMltStyleOptions`（`styleUrl`、`sourceKey`、`glyphs`） | `Promise<MapLibreLayerRecord>` | 拉取 MLT Style JSON，提取 `vector` 源与同源代码图层，前缀化 id 后注册到当前样式，保留页面壳与离线网格；默认样式 `https://demotiles.maplibre.org/tiles-mlt/plain.json`（`encoding: 'mlt'`） |
| `registerAttributeTransformProtocol(opts?)` | `MapLibreAttributeTransformOptions`（`protocol`、`fields`、`transform`） | `{ protocol, uninstall() }` | `addProtocol` 在瓦片请求阶段解码 MVT（`pbf` + `@mapbox/vector-tile`），调用 `transform(layerId, properties)` 改写要素属性后用 `vt-pbf` 重编码为 PBF；默认将 `NAME` / `ABBREV` 字符串反转 |
| `enableAttributeTransformForPrefix(protocol, urlPrefix)` | 协议名、原始瓦片 URL 前缀 | `void` | 通过 `map.setTransformRequest` 将匹配 `resourceType === 'Tile'` 的请求改写为 `protocol://<原URL>` |

```ts
await map.addMltStyle({ id: 'mlt-world', name: 'MLT 世界矢量' });
const transform = map.registerAttributeTransformProtocol({ protocol: 'wgs-transform', fields: ['name'] });
map.enableAttributeTransformForPrefix('wgs-transform', new URL('/mock-ogc/mvt/', location.href).toString());
await map.addMvt('/mock-ogc/mvt/{z}/{x}/{y}.pbf', mvtStyle, { id: 'mvt-transform', sourceLayer: 'demo' });
// transform.uninstall() 卸载协议（内部调用 maplibregl.removeProtocol）
```

> 属性变换协议只适用于 MVT（PBF）瓦片；MLT 编码瓦片由 MapLibre 6 原生解析，不能直接用 `@mapbox/vector-tile` 解码。

### 6.6 非墨卡托投影：极方位 / UTM / Identity / 自定义 CRS

对齐官方案例 `display-a-map-in-a-polar-stereographic-projection`、`display-a-map-in-utm-zone-32n`、`display-an-image-in-the-identity-projection`。通过 `proj4` 提供 `forward` / `inverse`，`maplibregl.addProjection()` 注册平面 CRS 与 `tileMatrixSet`（0 级瓦片左上角 `origin` 与宽度 `extentAtZoom0`）：

| 方法 | 参数 | 说明 |
|---|---|---|
| `registerCrsProjection(def)` | `MapLibreCrsDefinition` | 注册幂等，CRS 名称必须含冒号（如 `EPSG:3413`、`custom:floor-plan`）；可选 `definition` 传给 worker 以正确裁切 GeoJSON |
| `unregisterCrsProjection(name)` | CRS 名称 | `removeProjection`，使用中的地图保持原投影直到切换 |
| `setMapProjection(name)` | `mercator` / `globe` / `identity` / 已注册 CRS | 切换投影；切离墨卡托自动移除内置离线经纬网，切回归墨卡托自动恢复 |
| `addPolarStereographic(opts?)` | `MapLibrePolarOptions` | 注册 `EPSG:3413`（`origin: [-4194304, 4194304]`、`extentAtZoom0: 8388608`）+ NASA GIBS `{bbox}` WMS 影像与海岸线 |
| `addUtmZone32N(opts?)` | `MapLibreUtmOptions` | 注册 `EPSG:25832`（`origin: [-2000000, 9045984]`、`extentAtZoom0: 5545984`）+ Kartverket `utm32n/{z}/{y}/{x}.png` 原生 WMTS 瓦片 |
| `addIdentityImage(opts?)` | `MapLibreIdentityOptions` | 内置 `identity` 平面投影，按四角坐标放置图片（缺省生成带网格与角标的 512×512 示例画布），无纬度拉伸 |

```ts
map.addPolarStereographic({ id: 'polar-3413' });              // EPSG:3413 北极
map.addUtmZone32N({ id: 'utm-25832' });                       // EPSG:25832 UTM 32N
map.addIdentityImage({ id: 'identity-img', coordinates: [[-60, 30], [60, 30], [60, -30], [-60, -30]] });
map.setMapProjection('mercator');                             // 切回并恢复离线经纬网
```

> 自定义投影下所有瓦片源均按 `tileMatrixSet` 原样使用（不重投影瓦片内容），因此底图瓦片必须与目标 CRS 的矩阵集一致；Marker / Popup 仍接收经纬度并由 `projection.forward/inverse` 自动换算。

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

共 67 项，通过 `map.getCapabilities()` / `map.getCapabilityEntry(key)` 运行时查询。仅一项为引擎模型限制：

| 能力键 | 状态 | 说明 |
|---|---|---|
| `layer:i3s` | `false` | `addI3s()` 返回 `{ supported: false, requiredEngine: 'cesium' }` |

MapLibre 原生亮点能力：`layer:mvt`、`layer:terrain`、`terrain:contours`、`terrain:multidirectional-hillshade`、`terrain:color-relief`、`terrain:elevated-symbols`、`layer:3d-extrusion`、`layer:3d-tiles`（maplibre-gl-three + Raycast；通用 `add3dTiles()` 服务契约仍返回不支持提示）、`layer:vector-tile-pick`、`style:expressions`、`layer:custom-webgl`（含贴地自定义层）、`layer:cog`（COG Range 栅格源）、`style:local-labels`（本机 CJK 字形）、`layer:mlt`、`protocol:attribute-transform`、`projection:non-mercator`、`view:globe-advanced`、`source:dynamic-canvas`、`style:labels-advanced`、`style:expressions-advanced`、`interaction:advanced`、`layer:indoor-3d`、`layer:html-clusters`、`view:globe`、`view:rotate`、`view:pitch`、`compare:swipe`（双实例真裁剪）、`export:image`（原生高 DPI）、`overlay:three-deck`、`overlay:echarts`、`terrain:quantized-mesh`、`overlay:babylonjs`、`interaction:third-party-draw`、`data:local-geojson`、`overlay:photosphere`、`story:scroll`。

---

## 16. 公开可调用服务清单（无需 key）

| 类别 | 地址 | 用途 |
|---|---|---|
| 离线经纬网 | `wgs-grid://{z}/{x}/{y}` | 零网络默认底图 |
| 天地图公开 WFS | `https://gisserver.tianditu.gov.cn/TDTService/wfs` | `TDTService:LRDL` / `BOUA` |
| EOX WMTS | `https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml` | `s2cloudless-2024_3857` + `GoogleMapsCompatible`（限流） |
| terrestris WMS | `https://ows.terrestris.de/osm/service` | `TOPO-WMS` |
| MapLibre DEM | `https://demotiles.maplibre.org/terrain-tiles/{z}/{x}/{y}.png` | 三维地形 |
| COG RGB 样例 | `https://maplibre.org/maplibre-gl-js/docs/assets/cog.tif` | `addCog` 影像 |
| COG 单波段样例 | `https://labs.geomatico.es/maplibre-cog-protocol/data/kriging.tif` | `addCog` 色带 |
| COG DEM 样例 | `https://cdn.geomatico.es/pirineo_dem_cog_256.tif` | `addCog({ dem: true })` 高程 |
| ArcGIS World Imagery | `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer` | 3857 影像对齐校验 |
| swisstopo quantized-mesh | `https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/layer.json` | `addQuantizedMeshTerrain` 地形瓦片 |
| MapLibre glTF 样例 | `https://maplibre.org/maplibre-gl-js/docs/assets/34M_17/34M_17.gltf` | `addBabylonModel` 模型 |
| MapLibre 360° 全景样例 | `https://maplibre.org/maplibre-gl-js/docs/assets/enter-a-360-photosphere-panorama.jpg` | `addPhotosphere` 全景图 |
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

- 示例中心切换「MapLibre GPU」可浏览 10 个分类的 68 个独立示例；示例源码支持在线编辑重跑。
- E2E 回归位于 `e2e/maplibre-engine.spec.ts`，覆盖页面壳、绘制保留、过滤/锁定/排序、卷帘与辅助视图、高 DPI PNG/PDF、时间轴逐帧、WMS/TMS/WMTS、COG、离线中文标注、原生 Custom Style Layer / 贴地自定义层、高级地形（等高线/多向阴影/色彩浮雕/悬浮标注）、3D Tiles + Three.js 射线拾取、MLT + addProtocol 属性变换、非墨卡托投影切换、球体与全球进阶、动态源与实时数据、标注与图标进阶、表达式与相机动效进阶、交互与导航进阶、室内 3D 与 HTML 聚类、地图级选项（抬高中心/协作手势/署名位置）、图标与字体进阶（远程 SVG/动画图标/图像序列/Web Font 与 font-faces）、Globe 自定义 WebGL 层与缩放换算、Worker 投影处理器与非墨卡托 GeoJSON、Nominatim 地理编码、ECharts、Three.js / deck.gl 跟随、Quantized Mesh 地形、Babylon.js glTF 模型、Terra Draw / Mapbox GL Draw 第三方绘制与面积、本地 GeoJSON 文件、360° 全景与滚动叙事等能力。
