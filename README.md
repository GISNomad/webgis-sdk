# webgis-sdk

WebGIS 前端 SDK 能力 API（规格 + TypeScript 契约 + OpenLayers 样例实现）

- 能力规格：[`webgis-sdk-api-spec-v3.md`](./webgis-sdk-api-spec-v3.md)（196 项，去重合并版）
- 已落地 API 文档：[`docs/sdk-api.md`](./docs/sdk-api.md)（页面壳、样式 Schema 与全量 196 项 API，OL 引擎实际落地）
- 旧版 OL2 SDK（`ATGis.RSP`）迁移：[`docs/migration-from-ol2.md`](./docs/migration-from-ol2.md)（静态 WKT 工具、Map 方法、事件总线、控件与插件逐项对照，含 WKT 快视图贴图与绘制标绘迁移示例）
- 视口驱动大数据量时间轴设计：[`docs/viewport-timeline-plan.md`](./docs/viewport-timeline-plan.md)（`createViewportTimeline` 契约、注册式过滤、两阶段加载与业务接入方式）
- 在线制图出图：`createMapComposer`（参考 ol-ext PrintDialog 的幅面/比例尺/图例/指北针/经纬网/水印，实时预览与 PNG/JPEG/PDF 导出，示例 `example.html?demo=map-composer`）
- OL 2D 剩余能力：网格统计 `addGridStat` / 六边形聚合 `addHexbin` / 等值线与等值面 `addIsoline`、命名图标精灵（`sprite://`）、渐变与图案填充、页面壳 `ui.slots` / `ui.cssVars` / `ui.customCss` 自定义插槽
- 地形高程分析 D14–D18：`lineOfSight` / `profile` / `floodSimulate` / `slopeAspect` / `skyline`，业务通过 `setElevationProvider` 注入 DEM（示例 `example.html?demo=terrain-analysis`）
- 当前范围：OL 引擎全量能力完成；多入口骨架已就绪（`core` / `ol` / `three` / `cesium`，Cesium 三维引擎为契约占位、后续填充），Leaflet / MapLibre 预留同构扩展位
- 按需引用：`three` / `@deck.gl/*` / `cesium` 均为 optional peerDependency，纯 OL 用户不会安装到这些包；`shpjs`、`ol-mapbox-style`、`pmtiles` 由 OL 入口动态 import 拆包

```bash
npm install
npm run dev      # 启动示例中心：http://127.0.0.1:5173
npm run build    # 类型检查 + 示例中心构建 + 库产物构建
npm run build:lib    # 仅构建库产物（dist-lib/）
npm run build:demo   # 仅构建示例中心（dist/）
npm test         # 契约与能力测试矩阵（Vitest，381 项）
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
| `webgis-sdk/cesium` | Cesium 三维引擎契约骨架（当前调用抛明确 `CAPABILITY_UNSUPPORTED`） | `npm i cesium`（后续引擎实现生效时需要） |

`three`、`@deck.gl/*`、`cesium` 均声明为 **optional peerDependency**，仅装 `webgis-sdk` 时不会进入宿主 `node_modules`；使用三维扩展时先 `import 'webgis-sdk/three'` 注册，再调用 `page.map.initThreeScene` 等 API。

## 持续集成

`.github/workflows/ci.yml` 在 push / PR 时依次执行类型检查、381 项单元与契约测试、示例中心与库构建、Playwright Chromium 端到端回归，并上传 E2E 报告。本地若使用系统浏览器，可设置 `PLAYWRIGHT_CHANNEL=msedge`（或 `chrome`）。

## 示例中心与配置

- 示例中心 `http://127.0.0.1:5173/` 按功能分类展示独立示例；每个示例独立成页，仅加载自身所需图层与基础工具条，页面壳示例展示完整配置化外壳。
- 示例运行页的「编辑源码」抽屉支持**直接修改代码并点击「运行代码」重新执行**（支持 `await`），可用变量包括 `page`、`map`、`log`、`remount`、`createMapPage`、`helpers` 等；「恢复默认」可回到初始示例。
- **天地图 key 配置**：在示例中心**右上角**或示例运行页**顶栏**的「天地图 Key」输入框填入，自动保存在本地浏览器（localStorage），两处同步；留空时默认使用内置离线经纬网底图。key 请自行到天地图开放平台申请，源码与构建产物不含有效密钥。
- 无需 key 即可体验真实公开数据：例如「天地图公开 WFS」「公开 WFS 真实数据卷帘」。详见 [`docs/sdk-api.md`](./docs/sdk-api.md)。
