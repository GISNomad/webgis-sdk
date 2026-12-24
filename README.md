# webgis-sdk

WebGIS 前端 SDK 能力 API（规格 + TypeScript 契约 + OpenLayers 样例实现）

- 能力规格：[`webgis-sdk-api-spec-v3.md`](./webgis-sdk-api-spec-v3.md)（196 项，去重合并版）
- 已落地 API 文档：[`docs/sdk-api.md`](./docs/sdk-api.md)（页面壳、样式 Schema 与全量 196 项 API，OL 引擎实际落地）
- 当前范围：OL 引擎全量能力完成；Leaflet / MapLibre / Cesium 引擎按契约接入暂不推进
- 扩展包按需加载：`three-geo`（三维）、`deck-layer`（大数据）、`shpjs`（Shapefile）、`ol-mapbox-style`（Mapbox 样式）、`pmtiles`（PMTiles）均通过动态 import 拆包

```bash
npm install
npm run dev      # 启动示例中心：http://127.0.0.1:5173
npm run build    # 类型检查 + 示例中心构建 + 库产物构建
npm run build:lib    # 仅构建库产物（dist-lib/）
npm run build:demo   # 仅构建示例中心（dist/）
npm test         # 契约与能力测试矩阵（Vitest，309 项）
npm run test:e2e # 浏览器端到端回归（Playwright，首次需 npx playwright install chromium）
```

## 作为库引入

```bash
npm install <GitHub 仓库地址或本地路径>
```

```ts
import { createMapPage } from 'webgis-sdk';
import 'webgis-sdk/style.css';

const page = createMapPage('#map', {
  /* MapPageConfig */
});
```

库产物位于 `dist-lib/`（ESM + TypeScript 声明 + 样式表），`ol`、`three`、`@deck.gl/*`、`@turf/*`、`shpjs`、`pmtiles` 等运行时依赖由宿主工程自行安装；三维与大数据扩展通过动态 import 按需加载，不进入主包。

## 持续集成

`.github/workflows/ci.yml` 在 push / PR 时依次执行类型检查、309 项单元与契约测试、示例中心与库构建、Playwright Chromium 端到端回归，并上传 E2E 报告。本地若使用系统浏览器，可设置 `PLAYWRIGHT_CHANNEL=msedge`（或 `chrome`）。

## 示例中心与配置

- 示例中心 `http://127.0.0.1:5173/` 按功能分类展示独立示例；每个示例独立成页，仅加载自身所需图层与基础工具条，页面壳示例展示完整配置化外壳。
- 示例运行页的「编辑源码」抽屉支持**直接修改代码并点击「运行代码」重新执行**（支持 `await`），可用变量包括 `page`、`map`、`log`、`remount`、`createMapPage`、`helpers` 等；「恢复默认」可回到初始示例。
- **天地图 key 配置**：在示例中心**右上角**或示例运行页**顶栏**的「天地图 Key」输入框填入，自动保存在本地浏览器（localStorage），两处同步；留空时默认使用内置离线经纬网底图。key 请自行到天地图开放平台申请，源码与构建产物不含有效密钥。
- 无需 key 即可体验真实公开数据：例如「天地图公开 WFS」「公开 WFS 真实数据卷帘」。详见 [`docs/sdk-api.md`](./docs/sdk-api.md)。
