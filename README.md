# webgis-sdk

WebGIS 前端 SDK 能力 API（规格 + TypeScript 契约 + OpenLayers / Cesium / Leaflet 多引擎实现）

- 能力规格：[`webgis-sdk-api-spec-v3.md`](./webgis-sdk-api-spec-v3.md)（196 项，去重合并版）
- API 文档：[`docs/sdk-api.md`](./docs/sdk-api.md)（OpenLayers 2D 引擎）、[`docs/api/cesium.md`](./docs/api/cesium.md)（Cesium 3D 引擎）与 [`docs/api/leaflet.md`](./docs/api/leaflet.md)（Leaflet 2D 引擎），各引擎独立成册
- 旧版 OL2 SDK（`ATGis.RSP`）迁移：[`docs/migration-from-ol2.md`](./docs/migration-from-ol2.md)（静态 WKT 工具、Map 方法、事件总线、控件与插件逐项对照，含 WKT 快视图贴图与绘制标绘迁移示例）
- 视口驱动大数据量时间轴设计：[`docs/viewport-timeline-plan.md`](./docs/viewport-timeline-plan.md)（`createViewportTimeline` 契约、注册式过滤、两阶段加载与业务接入方式）
- 在线制图出图：`createMapComposer`（参考 ol-ext PrintDialog 的幅面/比例尺/图例/指北针/经纬网/水印，实时预览与 PNG/JPEG/PDF 导出，示例 `example.html?demo=map-composer`）
- OL 2D 剩余能力：网格统计 `addGridStat` / 六边形聚合 `addHexbin` / 等值线与等值面 `addIsoline`、命名图标精灵（`sprite://`）、渐变与图案填充、页面壳 `ui.slots` / `ui.cssVars` / `ui.customCss` 自定义插槽
- 地形高程分析 D14–D18：`lineOfSight` / `profile` / `floodSimulate` / `slopeAspect` / `skyline`，业务通过 `setElevationProvider` 注入 DEM（示例 `example.html?demo=terrain-analysis`）
- 当前范围：OL 引擎全量能力完成；Cesium 三维引擎已实现（按需入口 `webgis-sdk/cesium`，支持 3D Tiles / I3S / 地形、三维通视、可视域、挖填方与三维动效）；Leaflet 2D 引擎已实现，提供 10 类 57 项独立示例与完整 API 文档（按需入口 `webgis-sdk/leaflet`，含瓦片/矢量/公开 OGC 服务、命名图标精灵、绘制实时过程、图层操作、真实裁剪卷帘、高 DPI 出图与 Three.js / deck.gl / ECharts 联动扩展）；MapLibre 预留扩展位
- 按需引用：`three` / `@deck.gl/*` / `cesium` / `leaflet` / `echarts` 均为 optional peerDependency，纯 OL 用户不会安装到这些包；`shpjs`、`ol-mapbox-style`、`pmtiles` 由 OL 入口动态 import 拆包；ECharts 联动仅在调用 `addEchartsLayer` 时按需加载

```bash
npm install
npm run dev      # 启动示例中心：http://127.0.0.1:5173
npm run build    # 类型检查 + 示例中心构建 + 库产物构建
npm run build:lib    # 仅构建库产物（dist-lib/）
npm run build:demo   # 仅构建示例中心（dist/）
npm test         # 契约与能力测试矩阵（Vitest，447 项）
npm run test:e2e # 浏览器端到端回归（Playwright，首次需 npx playwright install chromium）
```

## 作为库引入

```bash
npm install <GitHub 仓库地址或本地路径>
```

```ts
import { createMapPage, type MapPageConfig } from 'webgis-sdk';
import 'webgis-sdk/style.css';

// 先把配置单独声明时，建议用 satisfies 保留字面量类型并提前校验字段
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
  statusbar: { position: 'bottom-left', items: ['cursor-coord', 'zoom', 'crs'] },
} satisfies MapPageConfig;

const page = createMapPage('#map', config);
const map = page.map;

// 按 WKT 几何贴快视图（支持非矩形/旋转多边形，图片拉伸自适应到 WKT 框）
map.addWktImage(
  'POLYGON((116.384 39.900, 116.402 39.894, 116.408 39.909, 116.390 39.915, 116.384 39.900))',
  '/quickview.png',
  { clipToWkt: true, outline: true, autoFit: true },
);

// 切换底图、导出当前地图（返回 Blob，可自行上传或下载）
map.layerSwitch({ options: config.basemap.options, active: 'base-dark' });
const png: Blob = await map.exportImage({ autoDownload: false });
```

库产物位于 `dist-lib/`（ESM + TypeScript 声明 + 样式表），按入口分层按需引用：

| 导入路径 | 内容 | 宿主需额外安装 |
|---|---|---|
| `webgis-sdk`（等价 `webgis-sdk/ol`） | OL 2D 引擎、页面壳、时间轴、在线制图 | 无（仅自动带上 `ol` 与 `@turf/*` 等 2D 依赖） |
| `webgis-sdk/core` | 零引擎依赖契约、样式解析、地形/专题图纯算法、页面壳 | 无 |
| `webgis-sdk/three` | `ThreeGeoExtension` / `DeckLayerExtension` 与点云解析；导入即自动注册到引擎 | `npm i three @deck.gl/core @deck.gl/layers @deck.gl/geo-layers @deck.gl/aggregation-layers` |
| `webgis-sdk/cesium` | Cesium 三维引擎，提供统一页面壳（工具条/状态栏/图层树/底图切换）；含三维通视、可视域、挖填方、3D Tiles 裁剪面与三维动效 | `npm i cesium` |
| `webgis-sdk/leaflet` | Leaflet 2D 引擎，提供统一页面壳（工具条/状态栏/图层树/底图切换）；独立 pane 图层排序、瓦片/矢量、公开 OGC 服务（WFS/WMTS/WMS/OGC API/CSW/WPS）、命名图标精灵、交互量测与实时绘制、真实裁剪卷帘、高 DPI 出图与 Three.js / deck.gl / ECharts 联动 | `npm i leaflet` |

`three`、`@deck.gl/*`、`cesium`、`leaflet`、`echarts` 均声明为 **optional peerDependency**，仅装 `webgis-sdk` 时不会进入宿主 `node_modules`；使用三维扩展时先 `import 'webgis-sdk/three'` 注册，再调用 `page.map.initThreeScene` 等 API。ECharts 联动安装 `npm i echarts` 后调用 `await page.map.addEchartsLayer(option)` 即可（2D 用法见 `docs/sdk-api.md` 第 15.8 节，三维用法见 `docs/api/cesium.md` 第 15.6 节）。

Cesium 三维引擎按需用法（静态资源由宿主配置 `CESIUM_BASE_URL`）：

```ts
import 'webgis-sdk/style.css'; // 页面壳与 Cesium 画布最小布局样式
import { createCesiumMapPage } from 'webgis-sdk/cesium';

const page = createCesiumMapPage('#map-root', {
  engine: 'cesium',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
  layers: [{ id: 'tiles', name: '3D Tiles', type: '3d-tiles', url: 'https://example.com/tileset.json' }],
});
const los = await page.map.lineOfSight([116.36, 39.89], [116.43, 39.92]);
const viewshed = page.map.viewshed([116.39, 39.90], { radius: 3000 });
const volume = page.map.cutFillVolume([116.37, 39.88, 116.42, 39.92], { designHeight: 320 });
```

`page.map.cesium` / `page.map.viewer` 暴露原生命名空间与 Viewer 供高级扩展；`CESIUM_CAPABILITY_MATRIX` 列出已支持与待实现能力，未实现方法统一抛带安装/替代提示的 `CAPABILITY_UNSUPPORTED`。示例：`example.html?demo=cesium-basic`、`example.html?demo=cesium-3d-analysis`。

Leaflet 二维引擎按需用法：

```ts
import 'webgis-sdk/style.css'; // 页面壳与 Leaflet 画布样式
import { createLeafletMapPage } from 'webgis-sdk/leaflet';

const page = createLeafletMapPage('#map-root', {
  engine: 'leaflet',
  preset: 'standard',
  view: { center: [116.397, 39.908], zoom: 11 },
});
const png = await page.map.exportImage({ scale: 2, autoDownload: false });
const ctrl = page.map.swipeCompare('base-a', 'base-b', { position: 50 });
```

`page.map.map`（或 `createLeafletEngine(...).map`）暴露原生 `L.Map`；`LEAFLET_CAPABILITY_MATRIX` 列出当前实现边界，未实现方法统一抛 `CAPABILITY_UNSUPPORTED`。示例：`example.html?demo=leaflet-page-shell`、`example.html?demo=leaflet-compare`、`example.html?demo=leaflet-draw-marker`。

## 持续集成

`.github/workflows/ci.yml` 在 push / PR 时依次执行类型检查、447 项单元与契约测试、示例中心与库构建、154 项 Playwright Chromium 端到端回归，并上传 E2E 报告。本地若使用系统浏览器，可设置 `PLAYWRIGHT_CHANNEL=msedge`（或 `chrome`）。

## 示例中心与配置

- 示例中心 `http://127.0.0.1:5173/` 按功能分类展示独立示例；每个示例独立成页，仅加载自身所需图层与基础工具条，页面壳示例展示完整配置化外壳。
- 示例运行页的「编辑源码」抽屉支持**直接修改代码并点击「运行代码」重新执行**（支持 `await`），可用变量包括 `page`、`map`、`log`、`remount`、`createMapPage`、`helpers` 等；「恢复默认」可回到初始示例。
- **天地图 key 配置**：在示例中心**右上角**或示例运行页**顶栏**的「天地图 Key」输入框填入，自动保存在本地浏览器（localStorage），两处同步；留空时默认使用内置离线经纬网底图。key 请自行到天地图开放平台申请，源码与构建产物不含有效密钥。
- 无需 key 即可体验真实公开数据：例如「天地图公开 WFS」「公开 WFS 真实数据卷帘」。详见 [`docs/sdk-api.md`](./docs/sdk-api.md)。
