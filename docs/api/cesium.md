# WebGIS SDK · Cesium 3D 引擎 API

> 本页仅介绍 **Cesium 三维引擎**（入口 `webgis-sdk/cesium`）。OpenLayers 2D 引擎请通过顶部引擎下拉切换，两份文档独立维护、不混排。

## 1. 引擎定位与按需安装

Cesium 引擎与 OL 引擎平行，共享 `webgis-sdk/core` 的类型契约、纯算法与 `PageShell` 页面壳，各自对接自己的渲染内核。
`cesium` 是 optional peerDependency：纯 OL 用户不会安装 Cesium；只有导入 `webgis-sdk/cesium` 时才加载三维代码。

```bash
npm i webgis-sdk cesium
```

```ts
window.CESIUM_BASE_URL = '/cesium/'; // 由宿主静态资源或构建插件提供
import { createCesiumMapPage } from 'webgis-sdk/cesium';

const page = createCesiumMapPage('#map', {
  engine: 'cesium',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
});
```

`createCesiumMapPage` 与 OL 的 `createMapPage` 返回同一 `MapPage` 类型；`page.map` 为 `MapEngineApi`，额外提供 `viewer`（`Cesium.Viewer`）与 `cesium`（命名空间）两个逃生舱。

## 2. 底图切换与天地图配置

默认优先**在线天地图矢量**（含中文注记）；左上角内置底图切换下拉支持：矢量、影像、地形、纯净影像、离线经纬网。
key 不写入源码与构建产物，按以下优先级注入：

1. `config.basemap.key`
2. `window.__WEBGIS_TIANDITU_KEY__`
3. URL 参数 `?tk=`
4. 页面右上角输入框（自动保存到 `localStorage['webgis-sdk:tianditu-key']`，保存后立即生效）

无 key 时自动降级为内置离线经纬网底图并提示填写 key。

```ts
createCesiumMapPage('#map', {
  engine: 'cesium',
  basemap: { id: 'tdt-vec', switcher: true, key: userKey },
});
page.map.switchBasemap({
  id: 'tdt-img', name: '天地图·影像',
  def: { id: 'tdt-img', name: '天地图·影像', type: 'xyz', url: tiandituXyzUrl('img_w', userKey) },
});
```

## 3. 三维图层与服务

`addLayer(def)` 统一入口，并保留语义化快捷方法：

| 类别 | API |
|---|---|
| 影像 | `addLayer({ type: 'xyz' / 'wmts' / 'wms' / 'tms' / 'arcgis-rest' / 'tilejson' / 'mvt' / 'pmtiles' })`、`addXyz`、`addWms`、`addWmts`、`addArcgisRest`、`addTileJson` |
| 矢量瓦片 | `addMvt(url, style, opts?)`、`addPmtiles(url, opts?)`（PBF 解码 + MapLibre/Mapbox Style Canvas 栅格化；`addMvt` 亦可直接传 `.pmtiles` / `pmtiles://` 归档地址；PMTiles 支持 MVT 与 PNG/JPEG/WebP 归档） |
| 三维模型 | `add3dTiles(url, opts)`、`addI3s(url, opts)`、`addTerrain(url, opts)`（支持 4490/TMS 瓦片编号规则） |
| 矢量 | `addGeoJSON`、`addWkt`、`addKml`、`addGpx`、`addCsvWithCoords`、`addCoordList`、`addTopoJSON`、`addWfs`、`addOgcApiFeatures` |

图层树、分组、显隐、透明度、zIndex 排序、样式与图例通过统一 `MapEngineApi` 操作。

### 3.1 同步补齐的数据、图层与服务 API

| 类别 | API |
|---|---|
| 数据解析 | `addWkb`、`addShapefile`、`addCustomSource`、`removeFeature`、`clearData` |
| 图层控制 | `setFeatureStyle`、`setStyleByRule`、`setLayerFilter`、`setLayerMinMaxZoom`、`setLayerExtent`（受限）、`lockLayer` / `unlockLayer`、`moveLayerUp/Down/ToTop/ToBottom`、`setLayerZIndex`、`layerGroup`、`layerSwitch` |
| OGC 服务 | `getWmtsCapabilities`、`addWmtsFromCapabilities`、`wfsTransaction`、`addTms`、`addWcs`、`addWps`、`addCsw`、`addOgcApiMaps`、`addOgcApiCoverages`、`addServiceBatch`、`getServiceStatus` |
| 专题图 | `addHeatmap`（Canvas 瓦片热力）、`addCluster`、`addChoropleth`、`addGridStat`、`addHexbin`、`addIsoline`，均输出图例并接入 `getLayerLegend` |
| 纹理动效 | `addPatternFill`、`addWktImageTrack`、`addSpriteAnimation`、`addVideoOverlay`（返回 `EffectHandle`，支持 `pause` / `resume` / `stop`） |
| 视图与定位 | `viewHistory`、`lockView` / `unlockView`、`animateAlong`、`showLocation`、`setLocateStyle`、`trackLocation` / `stopTracking` / `followLocation`、`getCurrentPosition`、`addressToCoord` / `coordToAddress` |
| 时间轴与编排 | `createViewportTimeline`（视口大数据量组件）、`setLayerTimeBinding`、`addTimeSeriesService`、`addMovingFeature`、`addTrajectoryPlayback`、`exportTimelineFrames`、`multiPaneLayout`、`syncMaps`、`differenceHighlight`、`insetMap`、`magnifier`、`overviewMap`、`responsiveLayout` |
| 对比 | `swipeCompare`（`scene.splitPosition`，仅影像层）、`blinkCompare`、`stopSwipe` / `stopBlink` |

> `swipeCompare` 需两个已加载的影像图层；对 3D Tiles 或矢量实体调用会抛 `CAPABILITY_UNSUPPORTED` 并给出 `blinkCompare` 替代提示。

> `addMvt` / `addPmtiles` 通过 `ImageryProvider` 输出栅格化瓦片，支持 Mapbox/MapLibre 表达式、旧式 `stops`、图层过滤与 `layers` 白名单；两者共用同一套 PMTiles MVT 栅格化管道，`addMvt` 可直接传 `.pmtiles` 归档并带 Style，`addPmtiles` 可通过 `opts.style` 指定 Style。属像素底图语义，不提供要素级拾取、样式实时切换或 3D 拉伸，需要这些能力时请使用 OL 引擎。

### 3.2 ECharts 三维联动

与 OL 引擎同契约（ECharts 为可选 peerDependency，未调用时不加载）：

```js
import * as echarts from 'echarts';
const overlay = await map.addEchartsLayer({
  series: [{ type: 'effectScatter', coordinateSystem: 'wgsGeo',
    data: [{ name: '合肥', value: [117.29, 32.0581, 232] }] }],
}, { echarts, height: 0, clampToGround: true });
overlay.setOption({ /* 增量更新 */ });
map.removeEchartsLayer(overlay.id);
```

- 投影：`SceneTransforms.worldToWindowCoordinates` 将 WGS84（`height` 或 `clampToGround` 采样地形）投影到 Cesium 画布 CSS 像素；反投影用 `camera.pickEllipsoid`。
- 相机同步：`scene.postRender` 比较相机位姿签名，仅在相机变化时以 rAF 合并触发 `chart.resize({ silent: true })`，空闲帧零开销。
- 支持 `scatter` / `effectScatter` / `lines` / `custom` / `heatmap` 等任意声明 `coordinateSystem: 'wgsGeo'` 的系列；示例 `cesium-echarts-scatter`、`cesium-echarts-lines`、`cesium-echarts-custom`。
- 限制：屏幕像素叠加，不参与 3D Tiles 深度遮挡；默认 `pointer-events: none` 以保证地球拖动，需要 ECharts tooltip 时设 `interactive: true`。

## 4. 三维特色分析

| API | 说明 |
|---|---|
| `lineOfSight(from, to, opts)` | 基于场景高程或注入 DEM 的三维通视 |
| `viewshed(origin, opts)` | 可视域栅格与最大可视边界 |
| `cutFillVolume(bounds, opts)` | 设计高程面与地形差的挖填方量积分 |
| `setClippingPlanes(opts)` / `clearClippingPlanes(layerId?)` | 3D Tiles ENU 局部裁剪面 |
| `setTilesetStyle(layerId, style)` | `Cesium3DTileStyle` 颜色与显隐表达式 |
| `flatten3dTiles(opts)` | 指定经纬度/高度范围内压平 3D Tiles（借鉴 `atglobe`） |
| `tilesetFlood(layerId, height, bounds?)` | 指定高程淹没 3D Tiles，返回受影响要素数 |
| `add4490Imagery(url, opts)` | 4490/TMS 瓦片编号规则影像服务（借鉴 `atglobe ATTileImageryProvider`） |
| `terrainExaggeration(factor)` | 地形夸张系数 |
| `setElevationProvider(sampler)` | 注入业务 DEM（`ElevationSampler`） |
| `profile` / `floodSimulate` / `slopeAspect` / `skyline` | 复用 `core` 地形算法，高程源替换为场景高程 |

## 5. 动效、视图与导出

- 动效：`addFlyLine`、`addPulsePoint`、`addRadarScan`、`addFlowLine`、`addWaterWave`、`pauseEffect`、`resumeEffect`
- 视图：`flyTo`、`fitBounds`、`fitToLayer`、`fitToLayers`、`getViewState`、`getBounds`、`getCameraState`、`rotateView`、`resetRotation`、`zoomBy`、`setMinMaxZoom`
- 导出：`exportImage`、`exportPdf`、`printMap`、`toGeoJSON`、`toWkt`、`toKml`、`serializeState`、`restoreState`

## 6. 与 OL 引擎的能力差异及原因

完整逐项对照见 [`docs/cesium-capability-gap.md`](./cesium-capability-gap.md)。不支持项摘要：

| 能力 | 原因 | 替代方案 |
|---|---|---|
| Three.js / deck.gl 扩展 | 各自独占 WebGL 上下文与场景图，叠加需同步相机与深度，冲突风险高 | Cesium 原生 glTF / 3D Tiles / Entity / PostProcess |
| `createMapComposer` 离屏高 DPI 重渲染 | 单 WebGL 上下文 + 异步瓦片/3D Tiles，离屏重渲染须新建 Viewer 并等待全部资源就绪 | `exportImage` / `exportPdf`（配合 `viewer.resolutionScale`） |
| `layerBlend`（CSS mix-blend-mode） | WebGL 合成不经 DOM CSS 混合模式 | ImageryLayer 亮度/对比度/色相或 PostProcessStage |
| 任意投影 2D 平面视图 | Cesium 全球场景固定 WGS84 椭球球面 | 需要平面投影时用 OL 引擎 |
| `selectMode` / `editFeature` / `snapToFeature` | 3D 场景下的平面节点拖拽与吸附交互模型与 ol-ext 2D 编辑不一致 | 通过 `draw` + 属性表单，或改用 OL 引擎 |
| `setLayerExtent`（受限实现） | 影像仅支持 `rectangle` 范围，矢量通过要素显隐过滤近似，不等价于任意 Canvas 裁剪 | `rectangle` 或裁剪面近似 |

## 7. 能力矩阵与示例

```ts
import { CESIUM_CAPABILITY_MATRIX } from 'webgis-sdk/cesium';
console.log(CESIUM_CAPABILITY_MATRIX);
```

### 示例分类与 OL 一一对应

Cesium 示例按与 OpenLayers 相同的 9 个能力分类独立组织，顶部下拉切换引擎后仅展示三维示例：

| OL 分类 | Cesium 分类 | 覆盖要点 |
|---|---|---|
| 快速入门 · 页面壳 | 三维场景与页面壳 | 按需分包、标准/blank 预设、工具条、状态栏、主题、自定义工具、底图切换 |
| 数据解析与上图 | 数据解析与上图 | GeoJSON 样式 Schema、CSV、坐标数组、TopoJSON、KML/GPX/WKT、WKB、Shapefile(.zip)、拾取高亮 |
| 空间分析与专题图 | 空间分析与专题图 | 缓冲、布尔、空间查询、等值线、热力/聚合/网格/六边形/分级填色、通视/可视域/挖填方、3D Tiles 裁剪压平与淹没 |
| 图层操作 | 三维图层与图层操作 | 样式规则、过滤、锁定、图例、图层组、排序、LOD/范围限制、3D Tiles / I3S / Terrain / WKT 快视图 |
| 地图编排 | 地图编排 | 影像卷帘、闪烁对比、多窗格联动、差异高亮、画中画、放大镜、鹰眼 |
| 时序 · 视图 · 导出 | 时序 · 视图 · 导出 | 时间轴与图层绑定、视口大数据时间轴、轨迹回放、移动要素、视图历史/锁定、逐帧导出、状态序列化、PDF/KML/WKT |
| OGC 与公开服务 | OGC 与公开服务 | WMTS Capabilities、WFS-T、TMS、WCS、WPS、CSW、OGC API、批量服务、公开 WFS |
| 纹理与动效 | 纹理与动效 | 流动线、脉冲、飞线、雷达、水波、图案填充、沿线图片、精灵动画、视频贴合 |
| 交互与扩展 | 交互与三维扩展 | 悬停、右键、绘制、量测、不支持项边界说明 |

`draw` 与量测交互支持鼠标移动实时预览（橡皮筋线/面）、双击结束并保留结果上图；引擎已关闭 Cesium Viewer 默认双击缩放，避免结束绘制时相机意外下钻。完成回调同时支持 `onDraw` 与 `onDrawEnd`。

量测效果参考 Mars3D：`measureArea` 采用青色半透明面 + 黄色描边 + 质心面积标签（球面面积公式）；`measureAngle` 默认测两点方位角（箭头线 + 正北红色虚线 + 角度/距离标签），传 `{ mode: 'interior' }` 可切回 OL 同构的三点夹角；量测结果可持续共存，调用 `map.clearMeasurements()` 统一清除。引擎默认关闭 `globe.depthTestAgainstTerrain`，避免贴地 height=0 点/线/面与椭球深度缓冲冲突导致的「显示不全」；量测标签始终禁用深度测试，不被地形或模型遮挡。

示例中的 `/mock-ogc/3dtiles/tileset.json` 与 `/mock-ogc/*` 均由 Demo 本地模拟服务提供，离线即可验证 3D Tiles 裁剪、压平、淹没与 OGC 服务；业务中替换为真实服务地址即可。

未覆盖能力经代理抛带提示的 `CAPABILITY_UNSUPPORTED`，不会静默失败。
