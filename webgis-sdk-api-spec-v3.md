# WebGIS 前端 SDK 能力 API 规格清单（v3 · 去重合并 + 页面快速创建版）

> 基于 `webgis-sdk-api-spec-v2.md` 合并去重、重切分类、规范编号，并增补 **O 类「地图页面快速创建」**。
> **不做跨引擎统一抽象层**：以「规格书 + TypeScript 类型契约 + 契约测试」保证一致性，仅抽「无引擎依赖的纯逻辑」跨包复用；页面壳（`shell/*`）是纯 DOM 应用壳，不属于引擎抽象层。
> v3 契约适用范围收紧为 **4 个主力引擎：OpenLayers（OL） / Leaflet（LF） / MapLibre（ML） / Cesium（CS）**；maptalks、three-geo 及商业/信创 SDK 按适配壳处理，实现能力子集，不承诺全量。

---

## 一、v2 → v3 变更摘要

| 指标 | v2 | v3 | 说明 |
|---|---|---|---|
| 标称条目数 | 201 | **192** | 编号一条一 API |
| 实际方法数 | 215 | **192** | v2 有 13 个编号塞了 2–3 个方法 |
| 净减重复方法 | — | **23** | 全部为跨类/同类重复，无能力丢失 |
| 分类数 | 14（A–N） | 15（A–O） | H/J/L 边界重切，E/N 分工明确，新增 O 页面快速创建 |
| 独立 API 数 | — | **196** | 192 项能力 API + 4 项页面壳 API |
| 引擎契约范围 | 名义 6 个 | 明确 4 个 | 消除「预判表零出现」的空头承诺 |

### 1.1 合并映射表（23 组）

| # | v2 来源 | v3 归属 | 合并方式 |
|---|---|---|---|
| 1 | B4 `addGroundOverlay` | B3 `addImageOverlay` | `opts.mode = 'image' \| 'ground'`，含旋转/透明度/高程贴合 |
| 2 | B8 `setFillPattern` | J13 `setLayerStyle` | 纹理作为样式属性，不再单列 API |
| 3 | B9 `addTexturedModel` | M2 `addThreeModel` | 带纹理模型统一由 Three 层加载 |
| 4 | C3 `addTrackPlayback` | K14 `addTrajectoryPlayback` | 轨迹回放统一由时间轴驱动 |
| 5 | M8 `addRadarWave` | C4 `addRadarScan` | `opts.mode = '2d' \| '3d'` |
| 6 | C7 `addRainSnow` | M7 `addParticleEffect` | `type = 'rain' \| 'snow' \| ...` |
| 7 | E6 `addODLine` | N3 `addArcLayer` | `opts.odMode` + 按流量映射宽度，业务 OD 与底层弧线合二为一 |
| 8 | E8 `addSymbolMap` | N6 / N7 / J15 | 由图标层、文字层、规则化样式组合实现 |
| 9 | N6 `addHeatmapLayer` | E1 `addHeatmap` | 专题语义为唯一入口，底层可选 GPU 渲染器 |
| 10 | N7 `addHexagonLayer` | E5 `addHexbin` | `opts.extruded` 支持 3D 柱 |
| 11 | N8 `addGridLayer` | E4 `addGridStat` | 同上，网格统计唯一入口 |
| 12 | N9 `addContourLayer` | E6 `addIsoline` | 等值线/等值面唯一入口 |
| 13 | F5 `on/off` | 全局约定 | 事件注册收敛为唯一全局入口 |
| 14 | H2 `splitScreen` + H19 `multiPaneLayout` | H2 `multiPaneLayout` | 一份配置支持 2 屏及以上，`opts.sync` 联动 |
| 15 | H20 `layerGroup` | J22 `layerGroup` | 图层管理归 J |
| 16 | H21 `layerSwitch` | J23 `layerSwitch` | 同上 |
| 17 | H22 `layerBlend` | J24 `layerBlend` | 同上 |
| 18 | H23 `layerOrder` | J12 `sortLayers` | `opts.draggable` 支持拖拽排序 |
| 19 | H24 `timeSeriesLayers` | K15 `bindTimelineToLayers` | 时序图层切换归时间轴 |
| 20 | L5 `flyToLocation` | L1 `flyTo` | 定位后复用通用飞行 |
| 21 | I20 `addWmtsFromCapabilities` | I2 `addWmts` | `opts.autoGroup` 自动建图层组 |
| 22 | I22 `reloadService` | J19 `refreshLayer` | 服务重载即图层刷新 |
| 23 | I22 `removeService` | J2 `removeLayer` | 服务移除即图层移除 |

### 1.2 重分类与拆号（能力不减）

- **H 类收缩**：原 H「地图级编排」混入图层管理与视图控制。图层管理（H20–H23）移入 **J**，视图控制（H10 `viewHistory`、H11 `flyTo`、H12 `fitBounds`、H13 `lockView`、H14 `rotateView/resetRotation`、H15 `setMinMaxZoom`、H16 `animateAlong`）移入 **L（定位与视图）**。
- **E / N 分工**：**E = 业务级专题图唯一入口**（自带图例、分级配色、统计语义）；**N = deck.gl / L7 的 GPU 渲染原语**（散点、弧线、路径、图标、文字、Tile、拾取等），不再与 E 重复定义热力/六边形/网格/等值线。
- **拆号**：v2 中 `C8`、`D10`、`G8`、`H9`、`H14`、`I22`、`J3`、`J7`、`J8`、`J17`、`K3`、`N18` 均拆为独立 API，一条一 API。

---

## 二、全局约定（v3 收紧）

### 2.1 坐标与返回值
- 坐标入参/出参统一 `[lng, lat]`（EPSG:4326），引擎内部自行转投影；坐标转换与纠偏 API 待补。
- 返回值按三类明确定义，不再用「除非另有说明」：
  - **句柄**（`add*` / `create*`）：`{ id, remove(), update(opts), on(event, cb) }`
  - **Promise**：所有异步 API 同时提供 `*Async` 变体（与回调版共享同一编号，不重复计数），resolve 对应句柄或结果对象，reject `SdkError`
  - **同步值**（`get*` / `to*` / 几何分析）：直接返回数据

### 2.2 回调与事件（唯一入口，消除 v2 三处并存）
```ts
interface CallbackOpts<T> {
  onSuccess?:  (result: T) => void
  onError?:    (err: SdkError) => void
  onProgress?: (done: number, total: number) => void
  onComplete?: () => void
  onCancel?:   () => void
}
```
- 事件注册统一为 `map.on(event, cb)` / `map.off(event, cb)`；图层级事件通过 `onLayerEvent(id, event, cb)` 并带命名空间 `layer:<id>:<event>`。
- 全局事件名：`click / dblclick / rightclick / hover / moveend / zoomend / rotateend / loadstart / loadend / error / selectchange / timechange`。
- 批量与时间轴扩展回调（`onItemDone / onTick` 等）作为 `CallbackOpts` 的具名扩展独立定义，不再散落在各类别里。
- **待定**：`onCancel` 对应的取消句柄与触发机制；样式 Schema（v2 示例中的 `{ fill, stroke }` 自定义格式需正式定稿，建议对齐 MapLibre Style Spec 子集）。

### 2.3 引擎支持标记
`全 4` = OL/LF/ML/CS 均可；`CS` = 仅 Cesium；`自绘` = 需自行实现；`议` = 能力边界或成本待评估。标注「议」的 API 不进入首期契约承诺。

---

## 三、分类总览（196 项）

| 类 | 名称 | v2 | v3 | 净变化 |
|---|---|---|---|---|
| A | 数据上图 | 12 | 12 | 0 |
| B | 纹理贴图 | 9 | 6 | -3 |
| C | 动态效果 | 8 | 7 | -1 |
| D | 分析量算 | 16 | 18 | +2（拆号） |
| E | 专题图 | 8 | 6 | -2 |
| F | 交互展示 | 10 | 9 | -1 |
| G | 导出工具 | 8 | 9 | +1（拆号） |
| H | 地图级编排 | 24 | 12 | -12（合并+移出） |
| I | 服务加载 | 23 | 21 | -2 |
| J | 图层管理 | 22 | 26 | +4（移入+拆号） |
| K | 时间轴与时空 | 15 | 17 | +2（拆号+移入） |
| L | 定位与视图 | 10 | 17 | +7（移入+拆号） |
| M | 三维扩展 | 16 | 15 | -1 |
| N | 大数据可视化 | 20 | 17 | -3 |
| O | 页面快速创建 | — | 4 | 新增（页面壳） |
| **合计** | | **201（215 方法）** | **196** | **-23 重复方法 + 新增 4 项** |

---

## 四、能力清单

### A. 数据上图（12）

| # | API | 说明 | 支持预判 |
|---|---|---|---|
| A1 | `addWkt(wkt, opts?)` | WKT 字符串上图，自动投影转换 | 全 4 |
| A2 | `addWkb(buffer, opts?)` | 二进制 WKB 上图 | 全 4 |
| A3 | `addGeoJSON(data, opts?)` | GeoJSON 上图，属性→样式映射 | 全 4 |
| A4 | `addKml(source, opts?)` | KML 上图 | OL/LF/CS 好，ML 需转换 |
| A5 | `addGpx(source, opts?)` | GPX 上图 | 同上 |
| A6 | `addCoordList(coords, opts?)` | 坐标数组上图（点/线/面） | 全 4 |
| A7 | `addCsvWithCoords(csv, opts?)` | CSV 带经纬度列上图 | 全 4（解析层） |
| A8 | `addTopoJSON(data, opts?)` | TopoJSON 上图 | 全 4（需 topojson） |
| A9 | `addShapefile(zipBuffer, opts?)` | Shapefile 压缩包上图 | 全 4（shpjs） |
| A10 | `addCustomSource(sourceDef)` | 自定义数据源注册 | 全 4 |
| A11 | `removeFeature(id)` | 按 ID 移除要素（原 A11 `removeById`） | 全 4 |
| A12 | `clearData(kind?)` | 清空某类/全部要素（原 A12 `clearAll`） | 全 4 |

### B. 纹理贴图（6）

| # | API | 说明 | 支持预判 |
|---|---|---|---|
| B1 | `addPatternFill(wkt, imgUrl, opts?)` | 面填充纹理，随缩放自适应 | OL/LF 好，ML 用 fill-pattern，CS 用材质 |
| B2 | `addWktImageTrack(wkt, imgUrl, opts?)` | 沿 WKT 线路径贴图片 | OL/LF 自绘，ML line-pattern，CS 纹理带 |
| B3 | `addImageOverlay(bounds, imgUrl, opts?)` | 图片/地面贴图（合并原 B3+B4，`opts.mode='image'\|'ground'`，含旋转/透明度） | 全 4 |
| B4 | `addMarkerIcon(lng, lat, iconUrl, opts?)` | 图标点（锚点/缩放） | 全 4 |
| B5 | `addSpriteAnimation(lng, lat, frames, opts?)` | 序列帧精灵动画 | OL/LF/CS 好，ML 需 symbol 动画 |
| B6 | `addVideoOverlay(bounds, videoUrl, opts?)` | 视频贴图 | OL/LF/CS 好，ML 不支持（议） |

### C. 动态效果（7）

| # | API | 说明 | 支持预判 |
|---|---|---|---|
| C1 | `addFlowLine(wkt, opts?)` | 沿线流动光效 | OL/LF 自绘，ML 动画 line，CS 材质 |
| C2 | `addPulsePoint(lng, lat, opts?)` | 脉冲扩散点 | 全 4（自绘） |
| C3 | `addFlyLine(from, to, opts?)` | 两点间飞线弧线（少量特效；海量弧线用 N3） | OL/LF/CS 好，ML 需 arc |
| C4 | `addRadarScan(lng, lat, opts?)` | 雷达扫描（合并原 C5+M8，`opts.mode='2d'\|'3d'`） | OL/LF 自绘，CS 好，ML 需 shader（议） |
| C5 | `addWaterWave(wkt, opts?)` | 水面波纹动效 | OL/LF 自绘，CS 材质，ML 需 shader（议） |
| C6 | `pauseEffect(id)` | 暂停动效（原 C8 拆出） | 全 4 |
| C7 | `resumeEffect(id)` | 恢复动效（原 C8 拆出） | 全 4 |

### D. 分析量算（18）

| # | API | 说明 | 支持预判 |
|---|---|---|---|
| D1 | `measureDistance(opts?)` | 交互测距 | 全 4 |
| D2 | `measureArea(opts?)` | 交互测面 | 全 4 |
| D3 | `measureAngle(opts?)` | 交互测角 | 全 4 |
| D4 | `buffer(wkt, distance, opts?)` | 缓冲区分析 | 全 4（turf） |
| D5 | `queryByPoint(lng, lat, opts?)` | 点选查询（需 opts.source 明确数据源） | 全 4 |
| D6 | `queryByBox(bounds, opts?)` | 框选查询 | 全 4 |
| D7 | `queryByCircle(center, radius, opts?)` | 圆选查询 | 全 4 |
| D8 | `queryByPolygon(wkt, opts?)` | 多边形查询 | 全 4 |
| D9 | `clip(wkt, clipRegion)` | 几何裁剪（保留交区） | 全 4（turf） |
| D10 | `intersect(a, b)` | 布尔求交（原 D10 拆出） | 全 4（turf） |
| D11 | `union(a, b)` | 布尔求并（原 D10 拆出） | 全 4（turf） |
| D12 | `difference(a, b)` | 布尔求差（原 D10 拆出） | 全 4（turf） |
| D13 | `nearestPoint(point, features)` | 最近要素 | 全 4（turf） |
| D14 | `lineOfSight(from, to)` | 通视分析 | CS |
| D15 | `profile(wkt)` | 地形剖面 | CS |
| D16 | `floodSimulate(wkt, height)` | 淹没模拟 | CS |
| D17 | `slopeAspect(wkt)` | 坡度坡向 | CS |
| D18 | `skyline(lng, lat)` | 天际线分析 | CS |

### E. 专题图（6）

> 专题图业务语义的唯一入口，含分级配色与图例；底层按数据量自动选择渲染器（含 deck.gl/L7 GPU 渲染）。

| # | API | 说明 | 支持预判 |
|---|---|---|---|
| E1 | `addHeatmap(points, opts?)` | 热力图（合并原 N6，支持权重/聚合） | 全 4；CS 需自绘 |
| E2 | `addCluster(points, opts?)` | 点聚合 | 全 4 |
| E3 | `addChoropleth(geojson, valueField, opts?)` | 分级填色 | 全 4 |
| E4 | `addGridStat(bounds, cellSize, data, opts?)` | 网格统计（合并原 N8，`opts.extruded`） | 全 4 |
| E5 | `addHexbin(points, opts?)` | 六边形聚合（合并原 N7，`opts.extruded`） | OL/LF 好，ML/CS 需自绘 |
| E6 | `addIsoline(gridData, opts?)` | 等值线/等值面（合并原 N9） | OL/LF 好，ML 需自绘（议） |

### F. 交互展示（9）

| # | API | 说明 | 支持预判 |
|---|---|---|---|
| F1 | `addPopup(lng, lat, html, opts?)` | 弹窗 | 全 4 |
| F2 | `addLabel(wkt, text, opts?)` | 标注（沿线/面中心） | 全 4 |
| F3 | `highlight(id, opts?)` | 要素高亮 | 全 4 |
| F4 | `hoverTooltip(opts?)` | 悬停提示 | 全 4 |
| F5 | `pickFeature(pixel)` | 像素拾取要素 | 全 4 |
| F6 | `addContextMenu(items)` | 右键菜单 | 全 4 |
| F7 | `selectMode(mode)` | 选择模式（单选/多选/框选） | 全 4 |
| F8 | `editFeature(id)` | 要素编辑（顶点拖拽） | OL/LF 好，ML 需 terra-draw，CS 自绘 |
| F9 | `snapToFeature(opts?)` | 捕捉吸附 | OL 原生好，其余自绘（议） |

### G. 导出工具（9）

| # | API | 说明 | 支持预判 |
|---|---|---|---|
| G1 | `exportImage(opts?)` | 导出地图截图 | 全 4（WebGL 需特殊处理） |
| G2 | `exportPdf(opts?)` | 导出 PDF | 全 4（前端库） |
| G3 | `toGeoJSON(layerId)` | 图层反导 GeoJSON | 全 4 |
| G4 | `toWkt(id)` | 要素转 WKT | 全 4 |
| G5 | `toKml(layerId)` | 导出 KML | 全 4 |
| G6 | `printMap(opts?)` | 打印（含图例/比例尺） | 全 4 |
| G7 | `getFeaturesInExtent(bounds)` | 范围取要素 | 全 4 |
| G8 | `serializeState()` | 地图状态序列化（原 G8 拆出） | 全 4 |
| G9 | `restoreState(json)` | 地图状态恢复（原 G8 拆出） | 全 4 |

### H. 地图级编排（12）

> 仅保留「多图/多视图/容器级」编排；图层管理归 J，视图控制归 L。

| # | API | 说明 | 支持预判 |
|---|---|---|---|
| H1 | `swipeCompare(layerA, layerB, opts?)` | 卷帘对比 | OL precompose，LF/ML CSS clip，CS 裁剪面 |
| H2 | `multiPaneLayout(config)` | 分屏/多窗格布局（合并原 H2+H19，`opts.sync` 联动） | 全 4 |
| H3 | `syncMaps(maps, opts?)` | 多图视图联动 | 全 4 |
| H4 | `blinkCompare(layerA, layerB, interval)` | 闪烁对比 | 全 4 |
| H5 | `differenceHighlight(geoA, geoB)` | 差异高亮 | 全 4（turf diff） |
| H6 | `overviewMap(opts?)` | 鹰眼图 | 全 4 |
| H7 | `insetMap(bounds, opts?)` | 画中画 | 全 4 |
| H8 | `magnifier(lng, lat, factor)` | 放大镜 | OL/LF 好，ML canvas 截取，CS 多视口 |
| H9 | `addBookmark(name)` | 保存视角书签（原 H9 拆出） | 全 4 |
| H10 | `gotoBookmark(name)` | 跳转视角书签（原 H9 拆出） | 全 4 |
| H11 | `responsiveLayout()` | 响应式自适应（原 H17） | 全 4 |
| H12 | `fullscreen()` | 全屏切换（原 H18） | 全 4 |

### I. 服务加载（21）

> 统一形态 `addXxx(url, <serviceKey>, opts)`：第二参数按服务类型命名（`params / layer / typeName / coverage / style / collection`），opts 含 `CallbackOpts` + 图层属性（见 J 类）；鉴权/代理/重试策略待补。

| # | API | 说明 | 支持预判 |
|---|---|---|---|
| I1 | `addWms(url, params, opts)` | WMS（tile/image）+ GetFeatureInfo | 全 4 |
| I2 | `addWmts(url, layer, opts)` | WMTS（KVP/RESTful）+ `opts.autoGroup` 自动建组（合并原 I20） | 全 4 |
| I3 | `addWfs(url, typeName, opts)` | WFS（bbox 策略，WFS-T） | OL 原生强，其余 fetch 转 |
| I4 | `addWcs(url, coverage, opts)` | WCS 元信息/栅格 | OL 壳，其余议 |
| I5 | `addWps(url, processId, opts)` | WPS 任务提交/轮询 | 壳 |
| I6 | `addCsw(url, query, opts)` | CSW 目录查询（不渲染） | 壳 |
| I7 | `addMvt(url, style, opts)` | MVT 矢量瓦片（.pbf + style） | OL/ML 强，LF 弱 |
| I8 | `addXyz(url, opts)` | 通用 XYZ 瓦片 | 全 4 |
| I9 | `addTms(url, opts)` | TMS（Y 轴翻转） | 全 4 |
| I10 | `addArcgisRest(url, opts)` | ArcGIS REST（自动判 cached/feature/image） | 全 4 |
| I11 | `addPmtiles(url, opts)` | PMTiles 单文件归档 | OL/ML 好 |
| I12 | `addTileJson(url, opts)` | TileJSON 自描述瓦片 | 全 4 |
| I13 | `addOgcApiFeatures(url, collection, opts)` | OGC API Features | OL 示例级，其余 fetch |
| I14 | `addOgcApiTiles(url, opts)` | OGC API Tiles | OL 示例级 |
| I15 | `addOgcApiMaps(url, opts)` | OGC API Maps | 议 |
| I16 | `addOgcApiCoverages(url, opts)` | OGC API Coverages | 议 |
| I17 | `add3dTiles(url, opts)` | 3D Tiles | CS |
| I18 | `addI3s(url, opts)` | I3S | CS |
| I19 | `addTerrain(url, opts)` | 地形服务 | CS |
| I20 | `addServiceBatch(list, opts)` | 批量加载（并发控制+逐个回调） | 全 4（调度层纯逻辑） |
| I21 | `getServiceStatus(id)` | 服务状态（loading/loaded/error） | 全 4 |

### J. 图层管理（26）

| # | API | 说明 | 回调 |
|---|---|---|---|
| J1 | `addLayer(def, opts)` | 加图层（服务/矢量/自定义） | onSuccess/onError |
| J2 | `removeLayer(id, opts)` | 移除图层（含原 I22 `removeService`） | onComplete |
| J3 | `getLayer(id)` | 获取单个图层（原 J3 拆出） | — |
| J4 | `getAllLayers()` | 获取图层列表（原 J3 拆出） | — |
| J5 | `setLayerVisible(id, visible, opts)` | 显隐 | onComplete |
| J6 | `setLayerOpacity(id, opacity, opts)` | 透明度（0~1） | onComplete |
| J7 | `setLayerZIndex(id, zIndex, opts)` | 层级调整 | onComplete |
| J8 | `moveLayerUp(id)` | 上移一层（原 J7 拆出） | onComplete |
| J9 | `moveLayerDown(id)` | 下移一层（原 J7 拆出） | onComplete |
| J10 | `moveLayerToTop(id)` | 置顶（原 J8 拆出） | onComplete |
| J11 | `moveLayerToBottom(id)` | 置底（原 J8 拆出） | onComplete |
| J12 | `sortLayers(orderArray, opts)` | 批量排序，`opts.draggable` 支持拖拽（合并原 H23） | onComplete |
| J13 | `setLayerStyle(id, style, opts)` | 调样式，含纹理（合并原 B8） | onSuccess/onError |
| J14 | `setFeatureStyle(layerId, featureId, style)` | 单要素样式 | onComplete |
| J15 | `setStyleByRule(layerId, ruleFn)` | 规则化样式（按属性映射） | onComplete |
| J16 | `setLayerFilter(id, filterExpr)` | 属性过滤 | onComplete |
| J17 | `setLayerMinMaxZoom(id, min, max)` | 图层可见层级范围 | onComplete |
| J18 | `setLayerExtent(id, bounds)` | 图层范围约束 | onComplete |
| J19 | `refreshLayer(id, opts)` | 刷新/重载（合并原 I22 `reloadService`） | onSuccess/onProgress |
| J20 | `lockLayer(id)` | 锁定（原 J17 拆出） | onComplete |
| J21 | `unlockLayer(id)` | 解锁（原 J17 拆出） | onComplete |
| J22 | `layerGroup(name, ids)` | 图层组（合并原 H20） | onComplete |
| J23 | `layerSwitch(config)` | 底图切换器（合并原 H21） | onSuccess |
| J24 | `layerBlend(id, mode)` | 混合模式（合并原 H22） | onComplete |
| J25 | `onLayerEvent(id, event, cb)` | 图层级事件（命名空间 `layer:<id>:<event>`） | — |
| J26 | `getLayerLegend(id)` | 获取图例信息 | onSuccess |

### K. 时间轴与时空（17）

| # | API | 说明 | 回调 |
|---|---|---|---|
| K1 | `createTimeline(opts)` | 创建时间轴组件（DOM+控制器） | onReady |
| K2 | `timeline.addFrames(frames)` | 添加时间帧 | onComplete |
| K3 | `timeline.play(speed)` | 播放（原 K3 拆出） | onPlay |
| K4 | `timeline.pause()` | 暂停（原 K3 拆出） | onPause |
| K5 | `timeline.stop()` | 停止（原 K3 拆出） | onStop |
| K6 | `timeline.seek(time)` | 跳转时刻 | onTimeChange |
| K7 | `timeline.setSpeed(n)` | 播放速度 | onComplete |
| K8 | `timeline.setLoop(bool)` | 循环播放 | onComplete |
| K9 | `timeline.setRange(start, end)` | 时间范围 | onComplete |
| K10 | `timeline.onTick(cb)` | 每帧回调 | — |
| K11 | `timeline.getCurrentTime()` | 当前时刻 | — |
| K12 | `addTimeSeriesService(config)` | 时序服务（多期影像/多时相） | onTimeChange |
| K13 | `addMovingFeature(track, opts)` | 移动要素 | onTick |
| K14 | `addTrajectoryPlayback(track, opts)` | 轨迹回放（合并原 C3） | onTick/onEnd |
| K15 | `timeline.bindTimelineToLayers(layerIds)` | 时间轴绑定图层（合并原 H24） | onTimeChange |
| K16 | `timeline.sync(otherTimeline)` | 多时间轴联动 | onTimeChange |
| K17 | `exportTimelineFrames()` | 导出帧序列 | onSuccess |

### L. 定位与视图（17）

> 收纳原 L 全部能力 + 原 H 的视图控制，视图相关 API 不再跨类分散。

| # | API | 说明 | 回调 |
|---|---|---|---|
| L1 | `flyTo(target, opts)` | 平滑飞行定位（合并原 H11 + L5） | onEnd |
| L2 | `fitBounds(bounds, padding?)` | 缩放到范围（原 H12） | onEnd |
| L3 | `viewHistory()` | 视图历史前进/后退（原 H10） | — |
| L4 | `lockView(opts)` | 锁定视图（原 H13） | onComplete |
| L5 | `rotateView(angle)` | 旋转视图（原 H14 拆出） | onComplete |
| L6 | `resetRotation()` | 重置旋转（原 H14 拆出） | onComplete |
| L7 | `setMinMaxZoom(min, max)` | 缩放约束（原 H15） | onComplete |
| L8 | `animateAlong(path, opts)` | 沿路径漫游（原 H16） | onEnd |
| L9 | `locateMe(opts)` | 浏览器定位（GPS/IP） | onSuccess/onError |
| L10 | `showLocation(lng, lat, opts)` | 显示定位点 | onComplete |
| L11 | `trackLocation(opts)` | 持续跟踪定位 | onUpdate/onError |
| L12 | `stopTracking()` | 停止跟踪 | onComplete |
| L13 | `followLocation(bool)` | 视图跟随定位 | onComplete |
| L14 | `setLocateStyle(style)` | 定位点样式 | onComplete |
| L15 | `getCurrentPosition()` | 获取当前位置（Promise） | — |
| L16 | `addressToCoord(address, opts)` | 地理编码 | onSuccess/onError |
| L17 | `coordToAddress(lng, lat, opts)` | 逆地理编码 | onSuccess/onError |

### M. 三维扩展（15）

> 地理贴合的 3D 渲染增强层，归 `three-geo-ext` + `cesium-ext` 引用；点云走 Potree，粒子/后处理走 Three。

| # | API | 说明 | 支持预判 |
|---|---|---|---|
| M1 | `initThreeScene(opts)` | 创建与地图坐标系贴合的 Three.js 场景 | CS/ML 好，OL/LF 需自同步相机 |
| M2 | `addThreeModel(url, pos, opts)` | 加载 glTF/OBJ/FBX 模型（合并原 B9 带纹理模型） | 全 4（Three 层） |
| M3 | `addThreePrimitive(geom, opts)` | Three 几何体贴地 | 全 4 |
| M4 | `syncCameraWithMap()` | Three 相机与地图视口实时同步 | CS 原生好，2D 需投影矩阵换算 |
| M5 | `addPointCloud(url, opts)` | 点云加载（Potree/LAS/LAZ/PLY/PCD） | CS/Three 好，2D 降级散点 |
| M6 | `addPointCloudStyle(opts)` | 点云着色（高程/强度/RGB/分类） | Potree/Three 好 |
| M7 | `addParticleEffect(type, opts)` | 粒子特效（合并原 C7，含雨雪/烟花/火焰/烟雾） | Three/CS 好，2D 需 canvas 自绘 |
| M8 | `addTubeFlow(wkt, opts)` | 三维管道流动 | CS/Three 好，2D 降级为 C1 |
| M9 | `addClippingPlane(opts)` | 裁剪面/剖切 | CS/Three 原生好 |
| M10 | `addModelAnimation(modelId, clip)` | 模型骨骼/关键帧动画 | Three/CS 好 |
| M11 | `addInstancedMesh(positions, geom, opts)` | 海量实例化模型（十万级） | Three 好，CS 用 Primitive |
| M12 | `addShaderMaterial(targetId, shader)` | 自定义 Shader 材质 | Three/CS 好 |
| M13 | `addPostProcess(effect, opts)` | 后处理（泛光/景深/描边/SSAO） | Three 好，CS 有限 |
| M14 | `pickThreeObject(pixel)` | Three 场景对象拾取 | 全 4（Three 层） |
| M15 | `disposeThreeScene(id)` | 释放 Three 场景/纹理/几何 | 全 4 |

### N. 大数据可视化图层（17）

> 非底图引擎，是叠加在任意底图上的 WebGL 渲染层（deck.gl / L7），通过入参 `map` 实例接入，不 import engines。与 E 类不重复定义。

| # | API | 说明 | 支持预判 |
|---|---|---|---|
| N1 | `initDeckLayer(map, opts)` | 挂载 deck.gl 图层容器 | 全 4 |
| N2 | `addScatterplotLayer(data, opts)` | 海量散点（百万级 GPU） | 全 4（deck） |
| N3 | `addArcLayer(data, opts)` | 弧线（合并原 E6 OD 线，`opts.odMode` + 流量映射） | 全 4（deck/L7） |
| N4 | `addLineLayer(data, opts)` | 折线/路径（宽线/渐变） | 全 4 |
| N5 | `addPolygonLayer(data, opts)` | 多边形（含拉伸 3D 柱） | 全 4 |
| N6 | `addIconLayer(data, opts)` | GPU 图标层（吸收原 E8 图标部分） | 全 4 |
| N7 | `addTextLayer(data, opts)` | 海量文字标注（吸收原 E8 文字部分） | 全 4 |
| N8 | `addPathLayer(data, opts)` | 路径层（含流动动画） | 全 4 |
| N9 | `addTripLayer(data, opts)` | 轨迹动画层（时序路径） | deck 好 |
| N10 | `addGeoJsonLayer(data, opts)` | deck 版 GeoJSON 渲染 | 全 4 |
| N11 | `addTileLayer(url, opts)` | deck 瓦片层（可叠 MVT） | 全 4 |
| N12 | `addL7Layer(type, data, opts)` | L7 通用入口 | 全 4（L7） |
| N13 | `setLayerPickable(id, bool)` | 开启图层拾取 | 全 4 |
| N14 | `onLayerHover(id, cb)` | 图层悬停回调（原 N18 拆出） | 全 4 |
| N15 | `onLayerClick(id, cb)` | 图层点击回调（原 N18 拆出） | 全 4 |
| N16 | `updateLayerData(id, data)` | 增量更新数据（不重建图层） | 全 4 |
| N17 | `disposeDeckLayer()` | 销毁图层容器 | 全 4 |

### O. 地图页面快速创建（PageShell · 新增）

> **设计目标**：业务方用一份配置生成完整地图页面，工具条位置/内容、鼠标经纬度展示、比例尺、图层面板等均为**创建选项**，不需要自己写 DOM、调 CSS 或逐个调用 A–N 类 API 拼装。
> **分层定位**：`shell/*` 是纯 DOM 应用壳，只依赖 A–N 的能力契约，**不 import 任何引擎**；同一份 `MapPageConfig` 在 4 个引擎上 UI 表现一致。创建后 `page.map` 暴露完整引擎 API，随时可降级到命令式深度定制。

| # | API | 说明 | 回调 |
|---|---|---|---|
| O1 | `createMapPage(container, config)` | 按配置创建完整地图页面，返回 `MapPage` 实例 | onReady/onError |
| O2 | `page.updateConfig(partial)` | 运行时动态改工具条位置/内容、状态栏项与主题 | onComplete |
| O3 | `registerTool(toolDef)` | 注册自定义工具项（全局工具注册表） | — |
| O4 | `page.destroy()` | 一并销毁 shell 与 map，回收图层/监听/WebGL 上下文 | onComplete |

#### O.1 `MapPage` 实例与三档用法

```ts
interface MapPage {
  id: string
  map: MapInstance                       // 完整引擎 API，命令式兜底入口
  shell: PageShell                       // 工具条/状态栏/面板 DOM 控制器
  updateConfig(patch: Partial<MapPageConfig>): void
  getTool(toolId: string): ToolInstance | undefined
  destroy(): void
  on(event, cb) / off(event, cb)
}
```

- **零配置**：`createMapPage(el, { engine: 'ol' })` → 默认工具条 + 鼠标经纬度状态栏 + 底图。
- **配置式**：通过 `toolbar` / `statusbar` 指定位置、内容、坐标格式。
- **命令式兜底**：`page.map.addWms(...)`，配置未覆盖的能力直接调 A–N 类 API。

#### O.2 `MapPageConfig` 配置结构

```ts
interface MapPageConfig {
  engine: 'ol' | 'leaflet' | 'maplibre' | 'cesium'   // 必填，显式选择，不自动猜测
  preset?: 'blank' | 'standard' | 'analysis' | 'dashboard'
  view?: {
    center?: [number, number]; zoom?: number; bounds?: Bounds
    minZoom?: number; maxZoom?: number; projection?: string
  }
  basemap?: { id: string; switcher?: boolean; options?: BasemapOption[] }
  layers?: LayerDef[]                               // 直接复用 I/J 类图层定义
  toolbar?: ToolbarConfig | ToolbarConfig[]         // 支持多条工具条
  statusbar?: StatusbarConfig
  panels?: {
    layers?:   PanelDock | false                    // 图层树
    legend?:   PanelDock | false                    // 图例
    timeline?: PanelDock | false                    // 时间轴
    attrs?:    PanelDock | false                    // 属性表
  }
  popup?: { enabled?: boolean; anchor?: 'auto'|'top'|'bottom'; maxWidth?: number; closeOnMapClick?: boolean }
  ui?: {
    theme?: 'light' | 'dark' | 'auto'
    locale?: 'zh-CN' | 'en-US'
    iconSet?: string
    cssVars?: Record<string, string>                // 少量主题变量覆盖，不开放全量 CSS
    slots?: Record<string, HTMLElement>             // 自定义插槽
  }
  callbacks?: CallbackOpts<MapPage>
}

interface ToolbarConfig {
  id?: string
  position?: 'top-left' | 'top-center' | 'top-right'
           | 'left' | 'right'
           | 'bottom-left' | 'bottom-center' | 'bottom-right'
  orientation?: 'horizontal' | 'vertical'
  grouped?: boolean                                 // 按工具分组加分隔线
  collapsed?: boolean                               // 收起为汉堡按钮
  items?: Array<BuiltinToolId | CustomToolDef | '-'> // '-' 为分隔符
}

interface StatusbarConfig {
  enabled?: boolean
  position?: 'bottom-left' | 'bottom-center' | 'bottom-right'
  items?: Array<'cursor-coord' | 'zoom' | 'scale' | 'center'
              | 'elevation' | 'crs' | 'feature-count' | 'clock'>
  cursorCoord?: {
    format?: 'decimal' | 'dms' | 'utm'              // 十进制度 / 度分秒 / 投影坐标
    precision?: number                              // 默认 6
    crs?: 'EPSG:4326' | 'GCJ-02' | 'BD-09' | 'CGCS2000'
    showLabel?: boolean                             // 显示「经度 / 纬度」标签
    prefix?: string                                 // 如「坐标：」
    placeholder?: string                            // 鼠标移出地图时的提示
  }
  scale?: { unit?: 'metric' | 'imperial'; maxWidth?: number }
}

interface PanelDock { position: 'left' | 'right' | 'bottom'; opened?: boolean; width?: number }
```

#### O.3 内置工具注册表（工具项声明式绑定 A–N 能力）

| 工具 id | 显示 | 绑定 API | 说明 |
|---|---|---|---|
| `zoom-in` / `zoom-out` / `reset-view` | 放大/缩小/复位 | L7 / L1 / L2 | 视图缩放 |
| `locate` | 定位 | L9 → L1 | 定位后平滑飞行 |
| `measure-distance` / `measure-area` / `measure-angle` | 测距/测面/测角 | D1 / D2 / D3 | 交互量算 |
| `query-point` / `query-box` | 点选/框选查询 | D5 / D6 | 结果默认进属性表面板 |
| `swipe` / `blink` | 卷帘/闪烁对比 | H1 / H4 | 需配置两个图层 |
| `draw` / `edit` | 绘制/编辑 | A3 / F8 | 绘制结果可作为查询范围 |
| `layer-switch` | 底图切换 | J23 | 读取 `basemap.options` |
| `bookmark` | 书签 | H9 / H10 | 视图书签 |
| `timeline` | 时间轴 | K1 | 打开时间轴面板 |
| `export-image` / `export-pdf` / `print` | 导出/打印 | G1 / G2 / G6 | 导出当前视图 |
| `fullscreen` | 全屏 | H12 | 容器全屏 |
| `'-'` | 分隔线 | — | 工具分组 |

自定义工具通过 O3 `registerTool({ id, icon, label, tooltip, onActivate(page) })` 注册，之后即可在 `toolbar.items` 中直接写 id。

#### O.4 预设默认值

| preset | 工具条 | 状态栏 | 面板 | 适用场景 |
|---|---|---|---|---|
| `blank` | 无 | 仅 `cursor-coord` | 无 | 极简嵌入 |
| `standard`（默认） | 右上：`zoom-in, zoom-out, locate, measure-distance, measure-area, '-', layer-switch, fullscreen` | 左下：`cursor-coord, zoom, scale` | 右上图层树 | 通用业务页面 |
| `analysis` | 右上标准 + 左侧：`query-box, draw, swipe, bookmark, export-image` | 左下全部常用项 | 图层树 + 图例 + 时间轴 | 分析/研判页面 |
| `dashboard` | 无 | 无 | 无 | 大屏集成，外部自绘 UI |

---

## 五、v3 代码示例（对齐新编号）

```ts
// 【推荐入口】一份配置生成完整地图页面（O1），无需手写 DOM / 样式 / 事件绑定
const page = createMapPage('#map-root', {
  engine: 'maplibre',
  preset: 'standard',
  view: { center: [116.4, 39.9], zoom: 11 },
  basemap: { id: 'vec', switcher: true },
  toolbar: {
    position: 'top-right',
    orientation: 'vertical',
    items: ['zoom-in', 'zoom-out', 'locate', '-',
            'measure-distance', 'measure-area', '-', 'layer-switch', 'fullscreen'],
  },
  statusbar: {
    position: 'bottom-left',
    items: ['cursor-coord', 'zoom', 'scale'],
    cursorCoord: {
      format: 'decimal', precision: 6, crs: 'EPSG:4326',
      showLabel: true, prefix: '坐标：', placeholder: '移动鼠标查看经纬度',
    },
  },
  callbacks: { onReady: (p) => console.log('页面就绪', p.id) },
})

// 运行时改工具条位置与状态栏（O2）
page.updateConfig({
  toolbar: { position: 'left', items: ['zoom-in', 'zoom-out', 'query-box', 'export-image'] },
  statusbar: { cursorCoord: { format: 'dms', precision: 3 } },
})

// 需要深度定制时，随时降级到完整 API
page.map.addWms('https://.../wms', { layers: 'parcels' })

// 图层样式（含纹理，J13 吸收原 B8）
map.setLayerStyle('wfs-parcels', {
  fill:   { color: '#3388ff', opacity: 0.4, pattern: '/img/hatch.png' },
  stroke: { color: '#0033aa', width: 2 },
}, { onSuccess: () => {}, onError: (e) => {} })

// 批量加载服务（I20）
map.addServiceBatch([
  { type: 'wms',  url: '...', name: '影像' },
  { type: 'wmts', url: '...', name: '矢量' },
  { type: 'mvt',  url: '...', name: '路网' },
], { concurrency: 3, onProgress: (done, total) => {} })

// 时间轴绑定时序服务（K1 / K12 / K15）
const tl = map.createTimeline({ range: ['2020-01', '2021-12'] })
map.addTimeSeriesService({ type: 'wms', url: '...', times: ['2020-01', '2020-06'] })
tl.bindTimelineToLayers(['layer-a', 'layer-b'])
tl.onTick((t) => {})
tl.play(1)

// 视图与图层（L1 / J6 / J12）
map.flyTo([116.4, 39.9], { zoom: 12 })
map.setLayerOpacity('layer-a', 0.5)
map.sortLayers(['base', 'road', 'label', 'poi'], { draggable: true })

// 全局事件唯一入口（替代原 F5 + 1.3 重复约定）
map.on('click', (e) => {})
```

---

## 六、v3 仍待补齐（下一轮定稿）

1. **样式 Schema 已定稿**：见 `src/types/style.ts`——`LayerStyleSpec` 对齐 MapLibre Style Spec 子集并支持数据驱动表达式，`SimpleStyleSpec` 为 v3 示例的语法糖，适配层统一归一化。
2. **坐标系与纠偏**：CGCS2000 / GCJ-02 / BD-09 / 地方坐标转换，既是 D 类能力，也是 `cursorCoord.crs` 的前置依赖，国内政企刚需。
3. **鉴权、代理与错误码**：`SdkError` 错误码表、token/header、瓦片失败重试与跨域代理。
4. **契约测试矩阵**：以主力引擎的 API 行为固化契约，通过测试才允许宣称「支持」；页面壳另做跨引擎 UI 快照测试。
5. **落地切片**：**先做 O1 + 1 个主力引擎 × 1 个业务闭环**（`O1 → I1/I2/I8 → J5/J6/J12/J13 → A3/A6 → F1/F5 → G1 → O4`），一上来就能交付可用页面，再横向复制到第二引擎。
6. **类型契约已落地**：`src/types/common.ts`（基础类型）、`src/types/style.ts`（样式 Schema）、`src/types/map-page.ts`（MapPageConfig + 预设 + ShellCapabilityContract）、`src/types/index.ts`（统一导出）。

## 七、铁律（沿用 v2 并收紧）

- `shared/*` 与 `shell/*` 永远不 import 任何引擎；engines 之间零依赖。
- **engines（OL / Leaflet / MapLibre / Cesium）为契约底座**；maptalks、three-geo 及商业/信创 SDK（超图/MapGIS/ArcGIS/GeoScene/高德百度）只做适配壳，实现能力子集，不承诺 196 项全量。
- `layers/*`（deckgl-kit / l7-kit）与 `three-geo-ext` 不依赖 engines，通过入参 `map` 实例接入。
- `shell/*` 通过 `MapPage` 契约驱动工具条与状态栏，不直接操作引擎内部对象；工具条项一律声明式绑定到 A–N 能力，不另起渲染逻辑。
- 护城河 = 功能点完善度 + **开箱即用的页面创建体验** + 中文文档 + 可运行 Demo。
