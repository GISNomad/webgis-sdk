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
| 影像 | `addLayer({ type: 'xyz' / 'wmts' / 'wms' / 'tms' / 'arcgis-rest' / 'tilejson' })`、`addXyz`、`addWms`、`addWmts`、`addArcgisRest`、`addTileJson` |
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
| 时间轴与编排 | `createViewportTimeline`（视口大数据量组件）、`setLayerTimeBinding`、`addTimeSeriesService`、`addMovingFeature`、`addTrajectoryPlayback`、`exportTimelineFrames`、`multiPaneLayout`、`syncMaps`、`differenceHighlight`、`insetMap`、`magnifier`、`responsiveLayout` |
| 对比 | `swipeCompare`（`scene.splitPosition`，仅影像层）、`blinkCompare`、`stopSwipe` / `stopBlink` |

> `swipeCompare` 需两个已加载的影像图层；对 3D Tiles 或矢量实体调用会抛 `CAPABILITY_UNSUPPORTED` 并给出 `blinkCompare` 替代提示。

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
| `addMvt` / `addPmtiles` | Cesium 无内置 MVT/PMTiles Provider 与 Mapbox Style 引擎 | 后端转 XYZ / 3D Tiles |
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

示例中心顶部选择「Cesium 3D 引擎」查看全部三维独立示例；未覆盖能力经代理抛带提示的 `CAPABILITY_UNSUPPORTED`，不会静默失败。
