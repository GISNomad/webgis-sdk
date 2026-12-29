# Cesium 引擎与 OL 引擎能力对照清单

本清单以 **OL 引擎已实现能力为基准**，逐项标注 Cesium 引擎当前状态、处理方式与原因。
原则：能同步实现的按同一契约同步；引擎模型决定无法等价实现的明确给出原因与替代方案；Cesium 特色能力单独列出。

## 一、判定口径

| 标记 | 含义 |
|---|---|
| 已同步 | 当前 Cesium 引擎已实现且与 OL 契约一致 |
| 本轮补齐 | 与渲染内核无关或可用 Cesium 原生机制等价实现，本轮同步实现 |
| 受限实现 | 可用 Cesium 实现但存在上下文数量/性能/效果差异，需注明限制 |
| 不支持 | 引擎模型决定无法等价实现，给出原因与替代方案 |
| 特色 | Cesium 三维专属能力（含借鉴 `atglobe` 的算法与规则） |

## 二、OL 支持且 Cesium 不支持（明确反馈）

| 能力 | 原因 | 替代方案 |
|---|---|---|
| `createMapComposer`（OL 离屏高 DPI 重渲染制图） | OL 可在离屏 Map 按幅面/比例尺重渲染后合成图例；Cesium 全局场景为单 WebGL 上下文，瓦片/3D Tiles/地形异步加载，离屏重渲染须新建 Viewer 并等待全部资源就绪，难以保证与屏幕视图一致 | 使用 `exportImage` / `exportPdf`（屏幕帧 + 标题图例合成）；`exportImage` 支持 `scale` / `dpi` 高 DPI 重渲染并在取帧后恢复 |
| 任意投影坐标系的 2D 平面视图（`EPSG:3857` / `EPSG:4490` 平面 / 自定义投影切换） | Cesium 全球场景固定 WGS84 大地坐标（EPSG:4979），相机基于椭球球面；不支持把平面投影当作地图画布 | 只补数据重投影：`reprojectCoord` / `reprojectData` 与 `crs` / `srsName` 自动转换到 EPSG:4326；需要投影平面画布时用 OL 引擎 |
| `selectMode` | Cesium 实体编辑走专门的顶点拖拽与吸附控制器，交互模型与 ol-ext 2D 多选不同 | 使用已实现的 `editFeature` / `snapToFeature` 或 `draw` |

## 三、受限实现（能做，但有明确差异）

| 能力 | 限制说明 |
|---|---|
| `swipeCompare` | 使用 `scene.splitPosition` + `imageryLayer.splitDirection` 单场景卷帘，可拖拽分割线；但仅对**影像层**生效，3D Tiles / 实体不参与左右分屏；`orientation: 'horizontal'` 无原生等价，按竖向分割处理 |
| `overviewMap` / `insetMap` | 需创建第二个轻量 `Cesium.Viewer`，额外占用一个 WebGL 上下文；仅做范围指示，不复制全部图层样式 |
| `multiPaneLayout` / `syncMaps` | 每窗格一个 Viewer；浏览器 WebGL 上下文数量有限（常见 8–16），超过会丢失上下文；不建议大批量分屏 |
| `magnifier` | 需局部二次渲染（额外 Viewer 或后处理），性能开销高；本轮提供基于第二 Viewer 的简化实现 |
| `setLayerExtent` | 仅能以影像 `rectangle` 限定瓦片覆盖区，矢量实体通过要素可见性过滤近似，不等价于 OL 的任意图层级 Canvas 裁剪 |
| `setLayerMinMaxZoom` | Cesium 使用相机高度与 LOD 近似，与 OL 的整数字号非严格一一对应 |
| `setLayerStyle` / `setFeatureStyle` / `setStyleByRule` | Cesium Entity 样式字段（fill/outline/material/pointSize 等）与 OL Canvas 样式不完全等价；表达式以 `StyleResolver` 求值后映射 |
| `createViewportTimeline` | 视口时间轴核心引擎无关，可同步；但「视口范围」取 Cesium `getBounds()` 相机视锥与地表的交区域，精度与 OL 平面矩形不同 |
| `layerBlend` | 不经过 DOM CSS `mix-blend-mode`，改由 `Cesium.PostProcessStage` GLSL 着色器实现 16 种 W3C 混合模式；按相机将目标影像 Provider 可见瓦片投影合成为透明叠加纹理，同一时刻仅一个图层参与混合，矢量与 3D Tiles 不参与 |
| `addMvt` / `addPmtiles` | 以 PBF 解码 + Canvas 栅格化 `ImageryProvider` 等价显示底图，支持 Mapbox/MapLibre 表达式、旧式 `stops` 与 `layers` 白名单；PMTiles 中的 MVT 与 `addMvt(url, style)` 共用同一栅格化管道（可按 `.pmtiles` 直连）；已补像素拾取（picking canvas + 墨卡托正反算 + 可见图层过滤）、`featureclick` 与单要素独立样式；仍不支持 3D 建筑拉伸，复杂 icon/sprite 排版简化 |

## 四、按 OL 基准同步补齐（本轮）

- **数据解析**：`addWkb`、`addShapefile`、`addCustomSource`、`removeFeature`、`clearData`、`addMvt`、`addPmtiles`
- **服务**：`getWmtsCapabilities`、`addWmtsFromCapabilities`、`wfsTransaction`、`addWcs`、`addWps`、`addCsw`、`addTms`、`addOgcApiMaps`、`addOgcApiCoverages`、`addServiceBatch`
- **图层管理**：`setLayerVisible`/`setLayerOpacity`（已同步）、`setFeatureStyle`、`setStyleByRule`、`setLayerFilter`、`setLayerMinMaxZoom`、`setLayerExtent`（受限）、`lockLayer`/`unlockLayer`、`layerBlend`（后处理着色器等价实现）、`moveLayerUp`/`moveLayerDown`/`moveLayerToTop`/`moveLayerToBottom`
- **交互与绘制**：`measureDistance`/`measureArea`/`measureAngle`、`queryByPoint`/`queryByBox`、`hoverTooltip`、`addContextMenu`、`highlight`、`pickFeature`、`draw`
- **几何与 WKT 工具**：`transformWkt`、`getWktBounds`、`getWktPoints`、`getWktArea`、`getWktLength`、`queryByCircle`/`queryByPolygon`、`clip`/`intersect`/`union`/`difference`、`nearestPoint`
- **专题图**：`addHeatmap`、`addCluster`、`addChoropleth`、`addGridStat`、`addHexbin`、`addIsoline`（均输出图例）
- **纹理与动效**：`addPatternFill`、`addWktImageTrack`、`addSpriteAnimation`、`addVideoOverlay`、`pauseEffect`/`resumeEffect`、`addWktImage`/`addImageOverlay`/`addMarkerIcon`（已同步）
- **时间轴与时空**：`createViewportTimeline`、`addTimeSeriesService`、`addMovingFeature`、`addTrajectoryPlayback`、`exportTimelineFrames`、`createTimeline`（已同步）、`setLayerTimeBinding`
- **视图与编排**：`viewHistory`、`lockView`/`unlockView`、`animateAlong`、`showLocation`、`setLocateStyle`、`trackLocation`/`stopTracking`/`followLocation`、`addressToCoord`/`coordToAddress`、`blinkCompare`/`swipeCompare`、`overviewMap`/`insetMap`/`magnifier`、`multiPaneLayout`/`syncMaps`、`responsiveLayout`、`differenceHighlight`
- **图表联动**：`addEchartsLayer`、`removeEchartsLayer`、`clearEchartsLayers`（与 OL 共用 `wgsGeo` 地理坐标系桥接，ECharts 为可选 peer 依赖；屏幕像素叠加，不参与 3D Tiles 深度遮挡）
- **导出与反导**：`exportImage`/`exportPdf`/`printMap`/`toGeoJSON`/`toWkt`/`toKml`/`getFeaturesInExtent`/`serializeState`/`restoreState`（已同步）
- **底图切换**：OL / Cesium 统一左上角 `basemapSwitch` 控件与引擎级 `switchBasemap`，默认优先在线天地图（矢量 + 中文注记 / 影像 + 注记 / 地形 / 无注记影像），未注入 key 时自动降级离线经纬网；key 由 `config.basemap.key`、`window.__WEBGIS_TIANDITU_KEY__`、URL `?tk=` 或页面输入框注入，源码与构建产物不内嵌密钥
- **本轮补齐**：编辑与吸附（`editFeature` / `snapToFeature`）、MVT/PMTiles 要素拾取与单要素样式、高 DPI `exportImage({ scale / dpi })`、Three.js / deck.gl 透明叠加与相机同步（`webgis-sdk/three` 按需加载）、混合模式后处理着色器（`layerBlend`）、数据重投影（`reprojectCoord` / `reprojectData` 与 `crs` / `srsName` 自动识别）

## 五、Cesium 特色能力

| 能力 | 来源 | 说明 |
|---|---|---|
| `layer:3d-tiles` + `setClippingPlanes` / `clearClippingPlanes` | Cesium 原生 | 3D Tiles 加载与 ENU 局部裁剪面 |
| `setTilesetStyle` | Cesium 原生 | `Cesium3DTileStyle` 颜色/显隐表达式 |
| `flatten3dTiles` | 借鉴 `atglobe` `63_tiles_flat` | 指定经纬度/高度范围内压平 3D Tiles |
| `terrainExaggeration` | 借鉴 `atglobe` `14_terrainExaggeration` | 地形夸张系数（`globe.terrainExaggeration`） |
| `lineOfSight` / `viewshed` / `cutFillVolume` | Cesium + 借鉴 `atglobe` `61_sightline` / `62_measure_volume` | 基于场景高程或注入 DEM 的三维通视、可视域栅格、挖填方量积分 |
| `profile` / `floodSimulate` / `slopeAspect` / `skyline` | 复用 `core` 地形算法 | 高程采样源替换为 Cesium 场景高程 |
| `add4490Imagery` / TMS 瓦片规则 | 借鉴 `atglobe` `ATTileImageryProvider` | 支持 4490/TMS 瓦片编号与原点约定 |
| 飞线 / 脉冲 / 雷达 / 流动线 / 水波 | Cesium Entity + CallbackProperty | 三维空间动态效果 |
| `CESIUM_BASE_URL` 静态资源插件 | 工程化 | dev/preview/build 自动提供 Assets/Widgets/Workers/ThirdParty |
