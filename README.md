# WebGIS SDK

WebGIS 前端 SDK：一份配置生成完整地图页面，OpenLayers、Cesium、Leaflet、MapLibre 四套引擎各自独立、按需引入。页面壳、类型契约、样式 Schema、数据解析与几何分析算法为四引擎共用；渲染实现互不依赖，各引擎配有独立成册的 API 文档与示例分类。

## 导航

| 资料 | 说明 |
|---|---|
| [`webgis-sdk-api-spec-v3.md`](./webgis-sdk-api-spec-v3.md) | 196 项能力规格（去重合并版） |
| [`docs/sdk-api.md`](./docs/sdk-api.md) | OpenLayers 2D 引擎 API 手册 |
| [`docs/api/cesium.md`](./docs/api/cesium.md) | Cesium 3D 引擎 API 手册（独立成册，无需先读 2D 文档） |
| [`docs/api/leaflet.md`](./docs/api/leaflet.md) | Leaflet 2D 引擎 API 手册（独立成册，含能力矩阵与公开服务清单） |
| [`docs/api/maplibre.md`](./docs/api/maplibre.md) | MapLibre GPU 引擎 API 手册（独立成册，含 GPU 矢量、3D 地形与相机亮点） |
| [`docs/viewport-timeline-plan.md`](./docs/viewport-timeline-plan.md) | 视口驱动大数据量时间轴设计（`createViewportTimeline`） |

## 四套引擎

| 引擎 | 按需入口 | 宿主另装 | 定位 | 示例 | 手册 |
|---|---|---|---|---|---|
| OpenLayers 2D | `webgis-sdk`（等价 `webgis-sdk/ol`） | 无额外引擎包 | 全量二维 GIS：矢量/瓦片、OGC 服务、MVT/PMTiles、地形高程分析、在线制图、时间轴 | 53 项 | [`docs/sdk-api.md`](./docs/sdk-api.md) |
| Cesium 3D | `webgis-sdk/cesium` | `cesium` | 三维地球：影像、3D Tiles / I3S、地形、通视与可视域、挖填方、节点编辑、三维动效 | 33 项 | [`docs/api/cesium.md`](./docs/api/cesium.md) |
| Leaflet 2D | `webgis-sdk/leaflet` | `leaflet` | 轻量二维全量契约：DOM 瓦片 + SVG 矢量、独立 pane 分层、裁剪卷帘、MVT/PMTiles、WFS-T/WCS、要素编辑吸附、时间轴与专题动效、Three.js / deck.gl / ECharts 叠加 | 65 项 | [`docs/api/leaflet.md`](./docs/api/leaflet.md) |
| MapLibre GPU | `webgis-sdk/maplibre` | `maplibre-gl` | GPU 矢量与三维：原生 MVT/PMTiles 要素拾取、3D 地形与建筑挤出、bearing/pitch/Globe 相机、Style Spec 表达式直通、自定义 WebGL 图层与原生高 DPI 出图 | 68 项 | [`docs/api/maplibre.md`](./docs/api/maplibre.md) |

示例中心共 201 项独立示例，按引擎分组。

## 安装与运行

```bash
npm install
npm run dev        # 启动示例中心：http://127.0.0.1:5173
npm run build      # 类型检查 + 示例中心构建 + 库产物构建
npm run build:lib  # 仅构建库产物（dist-lib/）
npm run build:demo # 仅构建示例中心（dist/）
npm run typecheck  # TypeScript 类型检查
npm test           # 单元与契约测试（Vitest）
npm run test:e2e   # 浏览器端到端回归（Playwright，首次需 npx playwright install chromium）
```

## 作为库引入

```bash
npm i webgis-sdk leaflet          # Leaflet 2D 引擎
npm i webgis-sdk maplibre-gl      # MapLibre GPU 引擎
npm i webgis-sdk cesium           # Cesium 3D 引擎
npm i webgis-sdk three @deck.gl/core @deck.gl/layers @deck.gl/geo-layers @deck.gl/aggregation-layers echarts  # 叠加扩展
```

库产物位于 `dist-lib/`（ESM + TypeScript 声明 + `style.css`），按入口分层：

| 导入路径 | 内容 | 宿主需额外安装 |
|---|---|---|
| `webgis-sdk` / `webgis-sdk/ol` | OpenLayers 2D 引擎、页面壳、时间轴、在线制图 | 无（仅随包带上 `ol` 与 `@turf/*` 等 2D 依赖） |
| `webgis-sdk/core` | 零引擎依赖契约、样式解析、地形/专题图纯算法、页面壳 | 无 |
| `webgis-sdk/leaflet` | Leaflet 2D 引擎与统一页面壳 | `npm i leaflet` |
| `webgis-sdk/maplibre` | MapLibre GPU 引擎与统一页面壳 | `npm i maplibre-gl` |
| `webgis-sdk/cesium` | Cesium 3D 引擎与统一页面壳 | `npm i cesium` |
| `webgis-sdk/three` | `ThreeGeoExtension` / `DeckLayerExtension` 与点云解析；导入即注册到引擎 | `npm i three @deck.gl/core @deck.gl/layers @deck.gl/geo-layers @deck.gl/aggregation-layers` |
| `webgis-sdk/style.css` | 页面壳样式与各引擎画布样式 | — |

`three`、`@deck.gl/*`、`cesium`、`leaflet`、`maplibre-gl`、`echarts` 均声明为 **optional peerDependency**，只安装 `webgis-sdk` 时不会进入宿主 `node_modules`；纯库接入请一并引入 `webgis-sdk/style.css`。

---

## Leaflet 2D 引擎

Leaflet 引擎基于 Leaflet 1.9.4 构建，采用 DOM 瓦片与 SVG 矢量渲染，适合需要轻量部署、快速加载、直接操作 DOM 图层与混合模式的二维 WebGIS 场景。它有独立的实现、文档与示例树，页面壳、图层排序、卷帘、出图与扩展联动均为本引擎自有设计。

### 快速开始

```bash
npm i webgis-sdk leaflet
```

```ts
import 'webgis-sdk/style.css';
import { createLeafletMapPage } from 'webgis-sdk/leaflet';

// 宿主页面需为 #map-root 设置宽高
const featureCollection = { type: 'FeatureCollection', features: [] };
const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
  layers: [{ id: 'spots', name: '监测点', type: 'geojson', data: featureCollection }],
});

const map = page.map;
map.addWkt('LINESTRING(116.35 39.900, 116.45 39.930)', {
  id: 'route', name: '巡检路线', style: { lineColor: '#059669', lineWidth: 3 },
});
map.on('featureclick', (e) => {
  map.addPopup(e.lngLat, `<b>${e.properties.name}</b>`);
});

const png: Blob = await map.exportImage({ scale: 2, autoDownload: false });
page.destroy();
```

`createLeafletMapPage` 返回 `MapPage`；需要直接调用 Leaflet 原生能力时取 `page.map.map`（`L.Map`）。`preset: 'blank'` 提供零业务图层的极简画布。

### 设计要点与特色能力

**独立 pane 分层**：每个图层分配独立 `L.Pane`（`wgs-pane-*`），`z-index` 单调映射到 `1–699` 安全区间；空 pane 设 `pointer-events: none`，图元单独设 `auto`，既保证层序可控，又不让空白图层挡住地图拖拽。图层树显隐、透明度、置顶置底与拖拽排序都基于 pane 完成。独立层级预留给叠加画布（Three.js / deck.gl 450、ECharts 452）、弹窗（700）与控件（1000）。

**真实裁剪卷帘**：`swipeCompare(layerA, layerB, { position, orientation })` 对 A/B 两侧 pane 施加互补的 `clip-path`，支持竖向与横向、可拖动分隔轴与方向切换；瓦片、矢量与点图层均参与裁剪，而非半透明覆盖。

```ts
const swipe = map.swipeCompare('pub-boua', 'pub-lrdl', { position: 50, labelA: '行政区', labelB: '公路' });
swipe.setPosition(65);
swipe.stop();
```

**实时交互与标绘**：`draw()` / `drawTool()` 在预览 pane 上随 `mousemove` 实时呈现顶点与草图（线/面虚线跟随、圆与矩形由起点到光标实时预览），支持点、线、面、圆、矩形提交、`undo()`、`clear()` 与 `toWkt()`；圆与矩形以闭合环 GeoJSON Polygon 保存。量测提供距离、面积与三点夹角，单一 sticky tooltip 实时更新；另有 `addPopup`、`hoverTooltip`、`addContextMenu`、`pickFeature`、`selectMode` 与 `highlight`。

**米制空间分析**：`buffer` 与 `nearestPoint` 默认单位为米（`units: 'meters'`），`queryByCircle` / `queryByPolygon` 使用完整几何求交，配套 `clip` / `intersect` / `union` / `difference` 与 WKT 投影、面积、长度工具。

**数据与公开服务**：内置 GeoJSON、WKT/WKB、Shapefile、CSV、坐标数组、TopoJSON、KML、GPX 解析与 `SimpleStyleSpec` / `LayerStyleSpec` 样式表达式，按 `crs` / `srsName` 自动将 EPSG:3857 与国内纠偏坐标归算到 EPSG:4326；服务支持 WMS、WMTS（含 Capabilities 自动发现）、XYZ、TMS、WFS 与 WFS-T、WCS、MVT / PMTiles（`shared/mvt-style.ts` 共享 MapLibre Style 表达式与 Canvas 栅格化）、ArcGIS REST、TileJSON、OGC API Features / Tiles / Maps / Coverages、CSW、WPS。无需 key 即可调用国家基础地理信息中心天地图公开 WFS、EOX WMTS、Esri SampleWorldCities 等真实服务，示例中心内置本地 mock OGC 服务供离线联调。

**编辑、编排与时空闭环**：`editFeature` 在独立 `wgs-edit-pane` 上拖拽顶点、整体平移、双击删点并由 `commit()` 写回源图层；`snapToFeature` 提供顶点与边像素吸附。编排含鹰眼、画中画、放大镜、多窗格联动、差异高亮与响应式重排；`viewHistory` / `lockView` / `animateAlong` / `showLocation` 与地理编码构成视图定位闭环。虚拟时间轴驱动图层时间绑定、连续插值轨迹回放与逐帧导出；6 类专题图（热力、聚合、分级填色、网格统计、六边形、等值线）与 12 类纹理动效共用 `EffectHandle` 生命周期（`pauseEffect` / `resumeEffect`）。

**标注、混合与出图**：`sprites` 图标精灵注册表与 `sprite://` 引用渲染为真实 `img.leaflet-marker-icon`；`addLabel` 用 `divIcon` 渲染文字标注；DOM 图层支持 16 种 `mix-blend-mode`。`exportImage` 将可见瓦片 DOM 与 SVG 矢量路径合成到 Canvas，支持 `scale` / `dpi`（上限 4x）高 DPI 出图，`exportPdf` 封装 PDF，另有 `serializeState` / `restoreState` 与 `toGeoJSON` / `toWkt` / `toKml` 数据反导。

**Three.js / deck.gl 与 ECharts 联动**：按需安装 `three`、`@deck.gl/*` 与 `echarts`，导入一次 `webgis-sdk/three` 注册扩展。透明 WebGL 画布通过 `OverlayHost` 适配层挂载在地图内容之上（`z-index: 450`），平移期间按地理锚点做 CSS 位移跟随、缩放动画沿用 Leaflet 瓦片变换公式，全程零 WebGL 重绘，仅在 `moveend / zoomend` 后做一次精确重投影；deck.gl `MapView` 缩放换算为 `map.getZoom() - 1`（512px 瓦片基准，与 256px 的 Leaflet 像素尺度对齐），交互期间暂停属性过渡动画。ECharts 通过共享 `wgsGeo` 坐标系桥接（`z-index: 452`），同样以 CSS 变换跟随，结束时单次重绘；默认 `pointer-events: none` 保证地图可拖拽。

```ts
import 'webgis-sdk/three';
import * as echarts from 'echarts';

await map.initThreeScene({ transparent: true, autoSync: true });
await map.addThreePrimitive([116.397, 39.908, 0], { shape: 'box', size: 220, color: '#38bdf8' });
await map.initDeckLayer({ pointerEvents: 'none' });
await map.addScatterplotLayer([{ position: [116.397, 39.908] }], { getSize: 12 });

const layer = await map.addEchartsLayer(option, { echarts }); // option 为 ECharts 配置对象
layer.setOption(nextOption);
page.destroy(); // 一并释放 Three.js 场景、deck.gl 实例与 ECharts 图层
```

### 示例与能力边界

Leaflet 示例共 **10 类 65 项**，示例中心选择「Leaflet 2D 引擎」即可逐项运行与查看源码：

| 分类 | 代表示例 |
|---|---|
| 快速入门 · 页面壳（8） | `leaflet-page-shell`、`leaflet-page-toolbar`、`leaflet-shell-slots` |
| 数据解析与上图（7） | `leaflet-data-vector`、`leaflet-data-kml-gpx`、`leaflet-data-pick` |
| 空间分析与 WKT 工具（7） | `leaflet-analysis`、`leaflet-thematic-classify`、`leaflet-thematic-suite` |
| 图层操作（4） | `leaflet-layer-ops`、`leaflet-layer-order`、`leaflet-layer-legend-control` |
| 地图编排（6） | `leaflet-compare`、`leaflet-compare-swipe`、`leaflet-composition-suite` |
| 视图 · 导出（10） | `leaflet-export`、`leaflet-frames-export`、`leaflet-timeline-suite`、`leaflet-view-location` |
| OGC 与公开服务（10） | `leaflet-services`、`leaflet-service-public-wfs`、`leaflet-service-mvt-pmtiles`、`leaflet-service-wcs-coverages` |
| 混合与标注效果（5） | `leaflet-effects-blend`、`leaflet-effects-sprite`、`leaflet-effects-suite` |
| 交互与扩展（5） | `leaflet-draw-marker`、`leaflet-overlay-three-deck`、`leaflet-edit-snap` |
| ECharts 联动（3） | `leaflet-echarts-scatter`、`leaflet-echarts-lines`、`leaflet-echarts-custom` |

完整示例 ID 见 [`docs/api/leaflet.md` §15](./docs/api/leaflet.md)。能力边界以源码 `LEAFLET_CAPABILITY_MATRIX` 为准，可通过 `engine.getCapabilities()` 在运行时查询；矩阵 31 项中仅 `rotateView` / `resetRotation`（Leaflet 固定正北）与 `add3dTiles` / `addI3s` / `addTerrain`（三维引擎专属）为引擎模型限制不支持，调用抛 `CAPABILITY_UNSUPPORTED`，明细见 [`docs/api/leaflet.md` §9.2](./docs/api/leaflet.md)。

---

## MapLibre GPU 引擎

MapLibre 引擎基于 `maplibre-gl` 6.x 构建，使用 WebGL 渲染管线承载原生 `vector` / `raster` / `raster-dem` / `image` source 与 Style Spec 表达式。它有独立的实现、API 手册与示例树，页面壳、服务协议、图层树和扩展联动均为本引擎自有设计。

### 快速开始

```bash
npm i webgis-sdk maplibre-gl
```

```ts
import 'webgis-sdk/style.css';
import { createMapLibreMapPage } from 'webgis-sdk/maplibre';

const page = createMapLibreMapPage('#map-root', {
  engine: 'maplibre',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11, bearing: 25, pitch: 45 },
});

const map = page.map;
map.addGeoJSON(featureCollection, {
  id: 'cities', name: '城市',
  style: {
    type: 'circle',
    circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 40, 7, 100, 20],
    circleColor: ['case', ['>', ['get', 'pop'], 80], '#dc2626', '#2563eb'],
  },
});
map.setPaintProperty('cities', 'circle-color', ['step', ['get', 'pop'], '#93c5fd', 70, '#dc2626']);
const png: Blob = await map.exportImage({ scale: 2, autoDownload: false });
page.destroy();
```

`createMapLibreMapPage` 返回 `MapPage`；需要直接调用 MapLibre 原生能力时取 `page.map.map`（`maplibregl.Map`）。

### 引擎亮点

**GPU 矢量瓦片与原生拾取**：`addMvt` / `addPmtiles` 走 MapLibre 原生 `vector` source；PMTiles 通过 `addProtocol('pmtiles')` 加载，并读取归档元数据自动为每个 `source-layer` 建立 fill / line / circle 图层。`pickFeature`、`queryVectorFeatures`、`highlightVectorFeature` 基于 `queryRenderedFeatures`，支持表达式高亮，不需要把瓦片栅格化成图片再按像素猜。

**三维地形与建筑**：`addTerrain` 使用 `raster-dem` + `setTerrain` + `hillshade` + `setSky` + `setLight`；`addExtrusion` 使用 `fill-extrusion` 挤出建筑体块并支持高度字段与垂直渐变。进阶地形提供 `addContourLines`（DEM 动态等高线）、`addMultidirectionalHillshade`（多向山体阴影）、`addColorRelief`（高程色彩浮雕）与 `addElevatedSymbols`（`symbol-height-offset` 悬浮标注）；`add3dTilesWithThree` 挂载 3D Tiles 并提供 `THREE.Raycaster` 射线拾取。

**相机与投影**：`setCamera` 支持 `center` / `zoom` / `bearing` / `pitch` / `curve` / `speed` 组合飞行；`rotateView` / `resetRotation` / `setPitchValue` 直接驱动原生相机；`setProjectionType('globe')` 启用球体投影，`addPolarStereographic` / `addUtmZone32N` / `addIdentityImage` / `registerCrsProjection` 支持极方位、UTM、Identity 与自定义 CRS。

**Style Spec 表达式直通**：`setPaintProperty`、`setLayerFilter`、`setLayerStyle`、`makeZoomInterpolate`、`makeDataStep` 将表达式下沉到 MapLibre 图层，缩放与属性变化由 GPU 求值；`addCustomWebGlLayer` 接受 `CustomLayerInterface`，与地图共享 WebGL 上下文。

**官方案例进阶能力**：`setGlobeAtmosphere` / `setSkyFog` / `addCrossMeridianLine` / `addGlobeTerrainHeatmap` 覆盖球体大气、世界副本与跨 180° 经线；`addCanvasSource` / `addVideoSource` / `addStretchableImage` / `addFallbackImageSymbols` / `startLiveTrack` 提供动态纹理源与实时数据流；`setRichTextLabels` / `setMapLanguage` / `addVariablePlacementLabels` / `addGeneratedIcon` 覆盖富文本、多语言、可变锚点与代码生成图标；`addGradientLine` / `addRoundedExtrusion` / `startCameraOrbit` / `setSourceTileLod` / `addFollowMouseSymbol` 提供渐变虚线、圆角挤出与相机动效；`enableBoxSelection` / `startPerformanceMonitor` / `enableHashRouting` / `enableFirstPersonWalk` 补齐交互导航；`addIndoorExtrusion` / `addHtmlClusters` / `addPopulationDensity` 覆盖室内 3D 与 HTML 聚类。

**原生高 DPI 出图与全量契约**：`exportImage` 通过 `setPixelRatio(scale)` 触发原生 WebGL 重渲染输出 PNG / JPEG / PDF；WMS 1.3.0 轴序由 `wgs-wms://` 自定义协议修正；数据、服务、专题、动效、交互编辑吸附、卷帘编排、时间轴与 Three.js / deck.gl / ECharts 扩展均按统一契约实现。

**官方案例第三方集成与垂直场景**：`addQuantizedMeshTerrain` 把 Cesium quantized-mesh 地形注册为 `raster-dem` 协议源；`addBabylonModel` 以 Custom Layer 共享 GL 上下文渲染 Babylon.js glTF 模型；`addTerraDrawControl` / `addMapboxDrawControl` 集成第三方绘制并兼容 MapLibre 6 类名与样式；`addLocalGeoJsonFileLoader` 通过 File System Access API（或 `input[type=file]` 回退）零上传加载本地 GeoJSON；`addPhotosphere` 实现 360° 全景与实时底图混合；`createScrollStory` 以章节滚动驱动 `flyTo`。上述第三方包均为 optional peerDependency，按需动态加载。

示例共 **10 类 68 项**，示例中心选择「MapLibre GPU」即可逐项运行与查看源码；能力矩阵见 `MAPLIBRE_CAPABILITY_MATRIX`（67 项，仅 `layer:i3s` 为引擎模型限制不支持），详细 API 见 [`docs/api/maplibre.md`](./docs/api/maplibre.md)。

---

## OpenLayers 2D 引擎

默认入口 `webgis-sdk/ol`，实现依赖 OpenLayers 10.x。全量覆盖二维 GIS 场景：数据解析与样式 Schema、OGC 服务、MVT / PMTiles、网格统计与六边形聚合、等值线与等值面、地形高程分析（`lineOfSight` / `profile` / `floodSimulate` / `slopeAspect` / `skyline`，通过 `setElevationProvider` 注入 DEM）、视口驱动时间轴与在线制图出图（`createMapComposer`，支持幅面/比例尺/图例/指北针/经纬网/水印与 PNG/JPEG/PDF 导出）。共 53 项示例，详细 API 见 [`docs/sdk-api.md`](./docs/sdk-api.md)。

```ts
import { createMapPage, type MapPageConfig } from 'webgis-sdk';
import 'webgis-sdk/style.css';

const config = {
  engine: 'ol',
  view: { center: [116.397, 39.904], zoom: 13 },
  basemap: {
    id: 'base-light',
    options: [
      { id: 'base-light', name: '浅色底图', def: { type: 'xyz', url: '/tiles/light/{z}/{x}/{y}.png' } },
      { id: 'base-dark', name: '深色底图', def: { type: 'xyz', url: '/tiles/dark/{z}/{x}/{y}.png' } },
    ],
  },
} satisfies MapPageConfig;

const page = createMapPage('#map', config);
const png: Blob = await page.map.exportImage({ autoDownload: false });
```

---

## Cesium 3D 引擎

按需入口 `webgis-sdk/cesium`，宿主另装 `cesium` 并配置 `CESIUM_BASE_URL`。提供三维场景与统一页面壳、3D Tiles / I3S / 地形、三维通视、可视域、挖填方、节点拖拽编辑与吸附、离屏高 DPI 导出、CSS 混合与自定义着色器、数据重投影、Three.js / deck.gl 透明叠加和三维 ECharts 联动。共 33 项示例，`page.map.viewer` 与 `page.map.cesium` 暴露原生逃生舱，`CESIUM_CAPABILITY_MATRIX` 列出实现边界；详细 API 见 [`docs/api/cesium.md`](./docs/api/cesium.md)。

```ts
import 'webgis-sdk/style.css';
import { createCesiumMapPage } from 'webgis-sdk/cesium';

const page = createCesiumMapPage('#map-root', {
  engine: 'cesium',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
  layers: [{ id: 'tiles', name: '3D Tiles', type: '3d-tiles', url: 'https://example.com/tileset.json' }],
});
const los = await page.map.lineOfSight([116.36, 39.89], [116.43, 39.92]);
```

---

## 共享约定

- **页面壳**：`createMapPage` / `createCesiumMapPage` / `createLeafletMapPage` / `createMapLibreMapPage` 提供配置化的工具条（9 方位与分组、自定义工具）、状态栏（经纬度格式与坐标系）、图层树、底图切换、明暗主题、预设、自定义 CSS 插槽 `ui.slots` / `ui.cssVars` / `ui.customCss`；页面卸载调用 `page.destroy()` 释放定时器、监听与 WebGL 上下文。
- **样式与分析**：`SimpleStyleSpec` / `LayerStyleSpec` 表达式求值由零引擎依赖的 `shared/*` 提供；缓冲、最近点、布尔运算与空间查询统一按米制计算。
- **坐标系**：公开 API 统一接受 EPSG:4326 的 `[lng, lat]`；状态栏展示层支持 GCJ-02 / BD-09 / CGCS2000 转换，跨坐标转换可用 `webgis-sdk/core` 的 `transformCoord` 与 WKT 工具的 `transformWkt`。
- **密钥与底图合规**：天地图等服务 key 由业务方运行时注入，禁止写入代码与仓库，建议配置 Referer 白名单或走后端代理；境内正式项目请使用具备审图资质的合规底图。

## 示例中心

`npm run dev` 后访问 `http://127.0.0.1:5173/`，按引擎与功能分类展示独立示例；每个示例独立成页，仅加载自身所需图层与基础工具条，页面壳示例展示完整配置化外壳。

- 运行页「编辑源码」抽屉可直接修改代码并点击「运行代码」重新执行（支持 `await`），可用变量含 `page`、`map`、`log`、`remount`、`createMapPage`、`helpers` 等；「恢复默认」回到初始示例。
- 「天地图 Key」输入框位于示例中心右上角与运行页顶栏，两处同步并保存在浏览器 `localStorage`；留空时使用内置离线经纬网底图。key 请自行到天地图开放平台申请，源码与构建产物不含有效密钥。

## 测试与持续集成

`.github/workflows/ci.yml` 在 push / PR 时依次执行 TypeScript 类型检查、单元与契约测试（Vitest，447 项）、示例中心与库产物构建、Playwright Chromium 端到端回归（166 项，含 65 个 Leaflet 示例逐项验证与 MVT/PMTiles、WCS/Coverages/WFS-T、编辑吸附、编排时间轴与动效闭环断言）并上传 E2E 报告。本地使用系统浏览器时可设置 `PLAYWRIGHT_CHANNEL=msedge`（或 `chrome`）。
