# 旧 OL2 SDK（ATGis.RSP）→ 新 WebGIS SDK 迁移对照表

> 来源：`Platform/WebRoot/scripts/map`（OpenLayers 2 + jQuery + EventEmitter2，约 7500 行）
> 目标：本仓库 `webgis-sdk@0.1.0`（OpenLayers 10 + TypeScript + 配置化页面壳）
> 适用范围：以旧包中 `ATGis.RSP`、`ATGis.RSP.Map`、`ATGis.RSP.emitter`、`ATGis.RSP.Plugin` 四个公开面为准。

## 一、结论与迁移策略

**通用地图能力覆盖约 8 成：几何/WKT 工具、WKT 快视图贴图、图层与底图、量距量面、卷帘、多窗格、全屏、导出均可直接迁移；强耦合旧业务后端的目录树、专题服务、POI/属性查询、路径分析需要重写后端或改为标准 OGC 服务。**

核心变化是调用范式：**旧包靠「全局 `rsp` 实例 + `emitter.emit/on` 事件总线 + jQuery 插件」驱动；新 SDK 靠「一份 `MapPageConfig` 声明页面 + 直接调用 `page.map.*` 方法 + 句柄式生命周期」驱动。**

| 迁移标记 | 含义 | 工作量 |
|---|---|---|
| **直接替换** | 新 API 语义与旧方法一一对应，改方法名即可 | 低 |
| **参数改写** | 能力存在，但调用形式/坐标系/返回值有差异，需按示例调整 | 中 |
| **后端重写** | 依赖旧业务接口（`.action` / `attileService` / `/atservices/*`），前端可替换但服务端需改造 | 高 |
| **无对应** | 当前 OL 样例未实现，需自定义工具或等待 3D 引擎 | 按需求 |

### 初始化范式对照

```js
// 旧：全局配置常量 + 手动 new Map + 初始化插件 + 事件绑定
ATGis.RSP.THEME = "wbj";
ATGis.RSP.MAPCONFIG = { /* ... */ };
var rsp = new ATGis.RSP.Map({ id: "map", ... });
ATGis.RSP.emitter.emit("addImage2Layer", "imgLayer", { bounds: wkt, url: imgUrl });
```

```ts
// 新：一份配置生成完整页面，随后直接调用引擎方法
import { createMapPage, type MapPageConfig } from 'webgis-sdk';
import 'webgis-sdk/style.css';

const config = {
  engine: 'ol',
  view: { center: [116.397, 39.904], zoom: 13 },
  basemap: { /* options */ },
  toolbar: { position: 'top-right', items: ['zoom-in', 'zoom-out', 'swipe', 'export-image'] },
  statusbar: { items: ['cursor-coord', 'zoom', 'scale', 'crs'] },
} satisfies MapPageConfig;

const page = createMapPage('#map', config);
page.map.addWktImage(wkt, imgUrl, { clipToWkt: true, autoFit: true });
```

---

## 二、`ATGis.RSP` 静态几何 / WKT 工具（12 项）

全部已在 `src/types/geometry-utils.ts` + `src/engines/ol/ol-geometry-utils.ts` 实现，挂到 `page.map` 上。**这是迁移成本最低的一组**。

| 旧 API | 新 API | 标记 | 差异说明 |
|---|---|---|---|
| `ATGis.RSP.getWktfromO2T(wkt, original, target)` | `map.transformWkt(wkt, fromProjection, toProjection)` | 直接替换 | 旧 `original/target` 是 `OpenLayers.Projection` 对象；新为字符串 `'EPSG:4326'` / `'EPSG:3857'`。旧 `equals` 短路逻辑已内置 |
| `ATGis.RSP.getWktfrom4326toOwn(wkt)` | `map.transformWkt(wkt, 'EPSG:4326', mapProjection)` | 参数改写 | 新 SDK 不再隐式依赖当前地图投影，显式传入目标 CRS；默认视图为 `EPSG:4326` |
| `ATGis.RSP.getWktfromOwnto4326(wkt)` | `map.transformWkt(wkt, 'EPSG:3857', 'EPSG:4326')` | 参数改写 | 同上，需显式指定源 CRS |
| `ATGis.RSP.getGeomfromO2T(geom, original, target)` | `map.transformWkt(toWkt(geom), from, to)` | 参数改写 | 新 SDK 契约以 WKT / GeoJSON 字符串交换，不暴露 OL2 `OpenLayers.Geometry` 对象 |
| `ATGis.RSP.getGeomfrom4326toOwn(geom)` / `getGeomfromOwnto4326(geom)` | 同上 | 参数改写 | 需先序列化为 WKT，再转换；如需渲染直接 `map.addWkt(wkt)` |
| `ATGis.RSP.getBoundsFromWkt(wkt)` | `map.getWktBounds(wkt)` | 直接替换 | 旧返回 `bounds.toBBOX()` 字符串，新返回 `[west, south, east, north]` 数值数组（EPSG:4326） |
| `ATGis.RSP.getPointArrayFromWkt(wkt)` | `map.getWktPoints(wkt)` | 直接替换 | 返回 `number[][]`（`[x, y][]`），点/线/面首环语义与旧版一致 |
| `ATGis.RSP.getGeoAreaByWKT(wkt)` | `map.getWktArea(wkt, { units: 'meters' })` | 直接替换 | 旧内部先转 4326 再求测地面积；新直接按 WKT 经纬度求测地面积，默认平方米；支持 `kilometers/hectares/acres/squareMiles` 与 `precision` |
| `ATGis.RSP.getGeoLengthByWKT(wkt)` | `map.getWktLength(wkt, { units: 'meters' })` | 直接替换 | 旧依赖 `Measure` 控件，新为零控件依赖的测地计算；支持 `kilometers/miles/nauticalmiles/feet` |
| `ATGis.RSP.hasCssString(id)` / `importCssString(css, id)` | 无对应（主题由 `ui.theme` 与 `import 'webgis-sdk/style.css'` 管理） | 无对应 | 不再需要运行时注入 `<style>`；明暗主题用 `config.ui.theme = 'light' \| 'dark'` |
| `ATGis.RSP.loadTheme(theme)` | `page.updateConfig({ ui: { theme } })` | 参数改写 | 内置明暗两套主题，不再同步 AJAX 拉取 `style_*.css` |

> 坐标系约定：新 SDK 的 WKT 工具输入/输出**统一按 EPSG:4326 经纬度**，避免旧包「地图投影与 4326 混用」导致的面积/长度偏差。

---

## 三、`ATGis.RSP.Map` 方法（28 项）

| 旧方法 | 新 API | 标记 | 差异说明 |
|---|---|---|---|
| `readWktToFeature(id, wkt, zoomTo, isAdd, clearLast, featurestyle, featureId, data)` | `map.addWkt(wkt, { id, style })` + `map.setLayerVisible` / `map.highlight` + `autoFit` | 参数改写 | 旧方法一个函数承担「清旧、加要素、设样式、定位」4 件事；新拆为 `addWkt`（加载并自动定位）、`removeFeature`、`highlight`；`zoomTo:'stay'` 对应 `autoFit: false`，`true` 对应 `autoFit: true` |
| `readMultiToAdd(id, multiWkt, zoomTo, isAdd, clearLast, featurestyle, reback)` | `map.addWkt(multiWkt, { id, style, autoFit })` | 参数改写 | 多 geometry 字符串可用 `map.addGeoJSON()` 或多次 `addWkt`；旧 SHP 解析回调改为 `await map.addShapefile(zip)` |
| `readXMLToFeatures(text, xmlType, cabk)` | `map.addKml(source)` / `map.addGpx(source)` / `map.addWfs(url, typeName)` | 参数改写 | 按 `xmlType` 分流到 KML、GPX、WFS/GML；不再传回调函数，改由图层加载后的事件与 `autoFit` 驱动 |
| `move2center(wkt)` | `map.getWktBounds(wkt)` → `page.updateConfig({ view: { center } })` 或 `map.flyTo(center)` | 参数改写 | 旧为缩放到 WKT 外接框；若只移动中心不缩放，取 bounds 中点后 `flyTo` |
| `autoToZoom(e)` / `zoomToExtent` 事件 | `autoFit: true` 或 `autoFit: { padding, maxZoom, duration }` | 直接替换 | 新 SDK 在数据加载后自动定位，无需手写 `zoomToExtent` 事件；`autoFit` 也支持 `false` 关闭 |
| `addFeatureOnMap(id, feature)` | `map.addGeoJSON(feature, { id })` | 参数改写 | 传 GeoJSON Feature / FeatureCollection，不再构造 `OpenLayers.Feature.Vector` |
| `removeFeatureOnMap(id, featureId)` | `map.removeFeature(featureId, layerId)` | 直接替换 | 第二参数语义由「要素对象」变为「图层 id」 |
| `addVectorLayer(id, option)` | `map.addGeoJSON(data, { id, style })` / `map.addWkt(...)` / `createMapPage({ layers: [...] })` | 参数改写 | 旧按 `option` 内类型分发；新按数据格式选择明确方法，或在 `layers` 中声明 |
| `addWMSLayers(e, t)` / `addOrinWMSLayers(id, attrs)` / `combineWMSLayers(e)` | `map.addWms(url, params, opts)` / `addLayer({ type:'wms', ... })` | 直接替换 | `params` 直接传 `{ LAYERS, FORMAT, TRANSPARENT }`，旧 `combineWMSLayers` 的图层合并用 `LAYERS` 逗号拼接即可 |
| `addWMTSLayers(e, t)` / `readWMTSLayers(e, url, servicename)` | `map.addWmts(url, layer, opts)` 或 `map.getWmtsCapabilities(url)` → `map.addWmtsFromCapabilities(url, layer)` | 参数改写 | 旧硬编码 20 级 `matrixIds`；新可从 capabilities 自动解析 |
| `addTMSLayers(id, attr)` / `addOrinTileLayers(e, t)` / `addTileLayers(e, t)` | `map.addTms(url, opts)` / `map.addXyz(url, opts)` / `addLayer({ type:'tms'\|'xyz' })` | 参数改写 | 旧 `_creatATTMSLayer` 是公司私有瓦片协议，若后端已改造为标准 TMS/XYZ 可直接替换，否则需后端适配 |
| `setLayerOpcity(id, opacity)` | `map.setLayerOpacity(id, opacity)` | 直接替换 | 注意新 API 拼写为 `Opacity`，且 `opacity` 取值 `0..1` |
| `removeLayers(e, t)` / `removeWMSLayer(e)` | `map.removeLayer(id)` | 直接替换 | 传入图层 id；图层组先 `getLayerGroup(id)` 再解组 |
| `setZindex` 事件 / `addFeatureOnMap` 顺序 | `map.setLayerZIndex(id, zIndex)` / `moveLayerUp/Down/ToTop/ToBottom` | 直接替换 | 显式 zIndex 与排序 API，不再依赖图层添加顺序 |
| `bufferAnalysisControl(type)` | `map.buffer(wkt, distance, opts)` | 参数改写 | 旧弹控件再由后端算缓冲；新为前端 `@turf/buffer` 直接计算，返回 GeoJSON |
| `_spetialquery(type, geometry)` / `spetialquery` 事件 | `map.queryByCircle(center, radius)` / `map.queryByPolygon(wkt)` | 参数改写 | 旧调用 `ATGis.DS.SpecialQuery`（后端 WFS 服务）；新为本地要素空间查询，远端 WFS 用 `map.addWfs` |
| `click_regist(e, t)` | `map.pickFeature(pixel)` / `page.on('click', cb)` / `map.hoverTooltip()` | 参数改写 | 旧为分幅查询注册单击回调；新统一走 `page.on` 事件或 `popup` 配置 |
| `activeControl(e)` / `deactiveControl(e)` / `showControl(e)` / `hideControl(e)` | `page.getTool(toolId)` / `config.toolbar.items` / `page.updateConfig({ toolbar })` | 参数改写 | 工具条由配置声明，不再通过字符串激活控件；自定义工具用 `registerTool()` 注册 |
| `addCtrl_PointQuery` / `addCtrl_RectQuery` / `addCtrl_PolygonQuery` | 工具条 `query-point` / `query-box` / `registerTool` 自定义面查询 | 参数改写 | 面查询可用 `map.draw({ type:'polygon', onDraw })` + `map.queryByPolygon` 组合实现 |
| `addCtrl_CustomPointMarker` / `CustomLineMarker` / `CustomPolygonMarker` | `map.draw({ type: 'point'\|'line'\|'polygon', onDraw })` | 参数改写 | 详见第五节「绘制标绘」完整迁移示例 |
| `addCtrl_BufferPointAnalysis` / `BufferLineAnalysis` / `BufferPolygonAnalysis` | `map.draw({ type, onDraw: (f, wkt) => map.buffer(wkt, distance) })` | 参数改写 | 前端计算缓冲，无需后端 `SPETIALCACULATESERVICE` |
| `addCtrl_ImageOverView()` | `config.panels` / 鹰眼控件（页面壳内置） | 参数改写 | 旧依赖 `OVERVIEWURL` 图片鹰眼；新壳层提供标准 OverviewMap，样式由 `style.css` 管理 |
| `removeArrayItems` / `removeArrayItem` | 原生 `Array.prototype.filter` / `splice` | 直接替换 | 旧为内部数组工具，无需迁移 |

---

## 四、事件总线与插件迁移

### 4.1 高频事件对照（66 个事件按场景归并）

旧包的业务代码大量通过 `ATGis.RSP.emitter.emit(eventName, ...)` 调用地图能力。迁移时**把 emit 改为直接调用对应方法**，回调改为 `page.on(...)` 或 `addLayer` 的 `onLoad` / `draw` 的 `onDraw`。

| 旧事件 | 新写法 | 标记 |
|---|---|---|
| `readWktToFeature` | `map.addWkt(wkt, { id, style, autoFit })` | 参数改写 |
| `readMultiToAdd` | `map.addWkt` / `map.addGeoJSON` / `await map.addShapefile` | 参数改写 |
| `addFeatureOnMap` / `removeFeatureOnMap` | `map.addGeoJSON` / `map.removeFeature` | 参数改写 |
| `addImageLayers` / `addImage2Layer` / `removeImage2Layer` | `map.addWktImage(wkt, url, opts)` / `handle.setImage` / `map.removeLayer(id)` | 直接替换（详见第五节） |
| `zoomToExtent` / `zoom2center` / `move2center` / `maplocate` | `autoFit` / `map.flyTo` / `map.showLocation` | 参数改写 |
| `setLayerOpcity` / `setZindex` | `map.setLayerOpacity` / `map.setLayerZIndex` | 直接替换 |
| `addOrinWMSLayers` / `addWMSLayers` / `combineWMSLayers` | `map.addWms` / `addLayer` | 直接替换 |
| `addWMTSLayers` / `readWMTSLayers` | `map.addWmts` / `getWmtsCapabilities` | 参数改写 |
| `addTMSLayers` / `addTileLayers` / `addOrinTileLayers` | `map.addTms` / `map.addXyz` | 参数改写 |
| `activeControl` / `deactiveControl` / `showControl` / `hideControl` | `config.toolbar.items` / `page.getTool` / `registerTool` | 参数改写 |
| `addPopup` / `removePopup` / `removePopupHL` | `config.popup` / `map.hoverTooltip` / `map.highlight` | 参数改写 |
| `spetialquery` / `bufferquery` / `bufferToolControl` | `map.buffer` / `queryByCircle` / `queryByPolygon` | 参数改写 |
| `refreshCurtain` / `releaseCurtainControl` | 工具条 `swipe` / `blink` / `config.compare` 或 `map.registerRawLayer` 配合卷帘 | 参数改写 |
| `addVectorHLCtrl` / `addMarkerLayer` / `addMarkerHLLayer` / `addMarker` / `removeMarker` | `map.addGeoJSON` / `map.addMarkerIcon` / `map.highlight` / `map.removeFeature` | 参数改写 |
| `gohome` | 工具条 `reset-view` / `map.flyTo(initialCenter)` | 直接替换 |
| `redrawSlideBarCss` / `enable_*_bt` / `delLyOpacityById` / `addLyOpacityById` | `page.updateConfig({ toolbar, panels })` | 参数改写 |
| `addLegend` / `removeLegend` / `addPOILegend` / `addBussLegend` | `map.getLayerLegend(id)` + 面板配置 | 参数改写 |
| `MultiMapActive` / `MultiMapDeactive` / `addMultiMapMap` / `delMultiMapMap` / `addMultiMapMapLayer` | `map.multiPaneLayout` / `map.syncMaps` / `map.insetMap` / `map.magnifier` | 参数改写 |
| `TopicMapActive` / `TopicMapDeactive` / `FeatureQueryActive` / `FeatureQueryDeactive` / `CustomDrawActive` / `CustomDrawDeactive` / `AttributeQueryActive` / `AttributeQueryDeactive` | 工具条按需装配 + `draw()` / `selectMode()` 句柄的 `destroy()` | 参数改写 |
| `click_regist` | `page.on('click', cb)` / `map.pickFeature` | 参数改写 |

> 旧 `ATGis.RSP.emitter` 是 `EventEmitter2` 实例；新 `page.on(event, cb)` / `page.off(event, cb)` 覆盖 `click`、`moveend`、`layer:change`、`draw:end` 等事件，不再支持任意字符串事件名的全局广播。

### 4.2 旧插件 → 新 SDK 能力（10 个）

| 旧插件 | 新对应 | 标记 |
|---|---|---|
| `MapControls`（34 个控件按钮） | `MapPageConfig.toolbar` + `statusbar` + `panels`（详见 4.3） | 参数改写 |
| `ExtendPlugins`（扩展工具菜单） | `registerTool()` 注册 `CustomToolDef`，`toolbar.grouped / items` 分组 | 参数改写 |
| `FullScreen` | 工具条 `'fullscreen'` | 直接替换 |
| `LayerOpacity`（滑块） | `config.panels.layers` + `map.setLayerOpacity` | 直接替换 |
| `LayerPlay`（图层轮播） | `map.createTimeline` / `config.toolbar` 中 `'timeline'` | 参数改写 |
| `Legend`（图例） | `map.getLayerLegend(id)` | 参数改写 |
| `SideBar`（侧边栏） | `config.panels`（`position: 'left' \| 'right'`，`opened`） | 参数改写 |
| `SwipeControl`（卷帘） | 工具条 `'swipe'` / `config.compare` | 直接替换 |
| `MultiMap`（多图对比） | `map.multiPaneLayout` / `map.syncMaps` / `map.insetMap` / `map.magnifier` | 参数改写 |
| `AttributeQuery` / `POISearch` / `RegionNav` / `BufferAnalysis` | `queryBy*`、`buffer`、业务接口自行接入 | 后端重写 |

`ATGis.RSP.Plugins.add/get/remove/active/deactive` 的插件生命周期已被「句柄」模式取代：`draw()`、`highlight()`、`editFeature()`、`layerSwitch()`、`multiPaneLayout()` 等均返回带 `destroy()` / `stop()` 的句柄。

### 4.3 旧控件（34 个）→ 新配置

| 旧控件 | 新配置 / API | 标记 |
|---|---|---|
| `MousePosition` | `statusbar.items: ['cursor-coord']` + `cursorCoord` 格式配置 | 直接替换 |
| `ScaleLine` | `statusbar.items: ['scale']` | 直接替换 |
| `Lengend` | `map.getLayerLegend(id)` | 参数改写 |
| `ImageOverView` | 页面壳内置鹰眼控件 | 参数改写 |
| `SwitchMap` | `basemap.options` + `map.layerSwitch` + 工具条 `'layer-switch'` | 直接替换 |
| `SlideBar` / `RegionNav` / `POISearch` | 无对应（业务导航） | 无对应 |
| `ZoomToMaxExtent` / `ZoomToBestExtent` | 工具条 `'reset-view'`、`autoFit` | 直接替换 |
| `DragPanControl` / `RectZoomIn` / `RectZoomOut` | 工具条 `'zoom-in'` / `'zoom-out'`（平移默认开启） | 直接替换 |
| `MeasureDistance` / `MeasureArea` | 工具条 `'measure-distance'` / `'measure-area'`（另新增 `'measure-angle'`） | 直接替换 |
| `CurtainControl` | 工具条 `'swipe'` / `'blink'` | 直接替换 |
| `SaveMap` | 工具条 `'export-image'` / `'export-pdf'` / `'print'` | 直接替换 |
| `PointQuery` / `RectQuery` | 工具条 `'query-point'` / `'query-box'` | 直接替换 |
| `PolygonQuery` / `GeomeryAnalysis` / `BufferAnalysis` | `draw({ type: 'polygon' })` + `queryByPolygon` / `buffer` | 参数改写 |
| `BufferPolygonAnalysis` / `BufferLineAnalysis` / `BufferPointAnalysis` | `draw({ type })` + `map.buffer(wkt, distance)` | 参数改写 |
| `DrawRect` / `DrawPolygon` / `CustomPointMarker` / `CustomLineMarker` / `CustomPolygonMarker` | `map.draw({ type: 'point'\|'line'\|'polygon' })` | 参数改写 |
| `ClearSelection` / `LayerOpcity` | `config.panels.layers` + `drawHandle.clear()` / `setLayerOpacity` | 参数改写 |
| `MultiMap` | `map.multiPaneLayout` / `map.syncMaps` | 参数改写 |
| `LayerPlay` | 工具条 `'timeline'` / `map.createTimeline` | 参数改写 |
| `FullScreen` | 工具条 `'fullscreen'` | 直接替换 |

---

## 五、后端接口依赖清单（必须重写或替换）

旧 `config.js` 中的私有服务地址无法直接沿用，新 SDK 只对接标准 OGC / 通用 Web 服务。

| 旧配置项 | 旧用途 | 新方案 | 标记 |
|---|---|---|---|
| `MMTREEURL = "MMTree/getMMTreeData_v_3.action"` | 目录树 / 图层树数据 | 用 `MapPageConfig.layers` 或后端改造为返回标准图层清单 JSON | 后端重写 |
| `TMSURL = ctx + "attileService?request=gettile"` | 公司私有瓦片服务 | 后端改为标准 TMS/XYZ 切片，再 `map.addTms` / `map.addXyz` | 后端重写 |
| `SPETIALCACULATESERVICE = ctx + "/atservices/geometry?service=buffer"` | 服务端缓冲分析 | 前端 `map.buffer()`（`@turf/buffer`），大数据量再保留服务端 | 直接替换 |
| `SPETIALQUERYSERVICE = ctx + "/atservices/wbj/wfs?service=wfs&request=getFeature"` | 空间查询 | 若服务兼容 WFS，直接 `map.addWfs`；否则改造为标准 WFS/OGC API Features | 后端重写 |
| `OVERVIEWURL` | 鹰眼底图图片 | 新壳内置鹰眼，无需单独图片服务 | 直接替换 |
| `config.js` 中 `MAPTYPES`（矢量/影像/本地矢量） | 底图切换 | `basemap.options` + `map.layerSwitch` | 参数改写 |

---

## 六、三个高频场景完整迁移示例

### 6.1 WKT 投影与几何计算

```js
// 旧：隐式依赖当前地图投影，且需构造 OpenLayers.Projection / Geometry
var wkt4326 = ATGis.RSP.getWktfromOwnto4326(wkt);
var area = ATGis.RSP.getGeoAreaByWKT(wkt);
var len = ATGis.RSP.getGeoLengthByWKT(wkt);
var bbox = ATGis.RSP.getBoundsFromWkt(wkt);
var pts = ATGis.RSP.getPointArrayFromWkt(wkt);
```

```ts
// 新：WKT 工具统一在 EPSG:4326 上工作，投影显式传入
const wkt3857 = map.transformWkt(wkt4326, 'EPSG:4326', 'EPSG:3857');
const back = map.transformWkt(wkt3857, 'EPSG:3857', 'EPSG:4326');
const area = map.getWktArea(wkt4326, { units: 'kilometers', precision: 2 });
const len = map.getWktLength(wkt4326, { units: 'meters' });
const [west, south, east, north] = map.getWktBounds(wkt4326);
const points = map.getWktPoints(wkt4326); // [x, y][]，与旧版一致
```

### 6.2 绘制标绘（点 / 线 / 面 + 缓冲）

```js
// 旧：事件总线 + 控件激活 + 几何样式对象
ATGis.RSP.emitter.emit("activeControl", "CustomPolygonMarker");
ATGis.RSP.emitter.on("addVectorHLCtrl", function (layerName, cbk) {
    // cbk 中拿到绘制要素的 wkt，再自行 emit readWktToFeature 上图
});
```

```ts
// 新：一次 draw() 完成交互、样式、回调与生命周期管理
const handle = map.draw({
  type: 'polygon',
  layerId: 'biz-draw',
  style: { type: 'fill', fillColor: 'rgba(37,99,235,0.25)', strokeColor: '#2563eb', strokeWidth: 2 },
  onDraw: (feature, wkt) => {
    console.log('绘制完成 WKT:', wkt);
    const buffered = map.buffer(wkt, 500, { units: 'meters' });
    map.addGeoJSON(buffered, { id: 'biz-buffer' });
  },
});

// 切换为线绘制 / 撤销 / 清空 / 结束
handle.setType('line');
handle.undo();
handle.clear();
handle.destroy(); // 移除交互与自动创建的图层
```

> 旧 `DrawRect`、`CustomPointMarker/LineMarker/PolygonMarker` 均由 `draw({ type })` 统一覆盖；点样式需带 `image`（如 `{ type:'circle', circleRadius: 8, circleColor:'#f97316' }`）以确保点可见。

### 6.3 WKT 卫星快视图贴图（用户最高频能力）

旧包里这块逻辑位于 `bussfuncs.js` 的 `addImageLayers` / `addImage2Layer` / `removeImage2Layer`，用 `OpenLayers.Layer.Image` + `targetPolygon: geom` 做非矩形裁切，且需要手动创建 `ImageLayer` 容器、监听 `loadend` 再挂卷帘。

```js
// 旧：容器层 + 图片层 + WKT 取 bounds + targetPolygon 裁切 + 卷帘刷新
ATGis.RSP.emitter.emit("addImageLayers", "imgLayer");
ATGis.RSP.emitter.emit("addImage2Layer", "imgLayer", {
    bounds: wkt,          // 非四至框 WKT
    url: quickviewUrl,
    rotate: true,
    id: "quickview-1"
});
// 移除：ATGis.RSP.emitter.emit("removeImage2Layer", "imgLayer", { id: "quickview-1" });
```

```ts
// 新：一行完成容器创建、非等比拉伸、非矩形裁切、自动定位
const quickview = map.addWktImage(wkt, quickviewUrl, {
  id: 'quickview-1',
  name: '地块卫星快视图',
  clipToWkt: true,     // 等价于旧 targetPolygon: geom
  rotation: 0,         // 绕 WKT 范围中心旋转（度），替代旧 rotate/deg
  outline: true,       // 显示 WKT 轮廓线
  autoFit: true,       // 贴图后自动缩放到 WKT 范围
});

// 换图 / 换 WKT / 重新定位（旧包需移除再重建）
quickview.setImage(anotherQuickviewUrl);
quickview.setWkt(anotherWkt, { clipToWkt: true });
quickview.getBounds(); // [west, south, east, north]
quickview.fit();

// 移除贴图
map.removeLayer('quickview-1');
```

关键差异：
- 旧 `bounds` 参数实际传的是 WKT，新 API 第一个参数直接是 WKT 字符串，不再需要区分「四至框」与「多边形」；
- 新实现按 WKT 外包框做**非等比拉伸**铺满整个 WKT 框，配合 `clipToWkt: true` 可精确裁到旋转/凹多边形边界；
- 旧 `ImageLayer` 容器与卷帘挂接已封装，新贴图图层直接参与图层树、透明度与卷帘。

---

## 七、迁移实施建议

1. **先迁页面壳，再迁业务**：用 `createMapPage` 一份配置替换 `config.js` + `page.js` + `plugins/mapcontrols.js` 的 DOM 拼装，先把底图切换、坐标状态栏、工具条跑起来。
2. **把 `emitter.emit` 按第四节逐条替换为直接方法调用**：建议先用静态扫描列出所有 `ATGis.RSP.emitter.emit("...")` 与 `on("...")`，按事件名分批替换，每批跑 `npm run typecheck` 与 `npm test`。
3. **WKT 工具与快视图贴图优先迁**：这两组 1:1 对应、收益最高，且强依赖旧地图投影的隐患可在迁移时一并消除。
4. **后端接口单独排期**：`MMTree` 目录树、私有 `attileService`、`/atservices/wbj/wfs` 需要服务端改造；过渡期可用标准 WMS/WMTS/WFS 或 GeoJSON 静态数据替代。
5. **注意三个行为差异**：
   - 新 SDK 默认在数据加载后 `autoFit`，不需要再手写 `zoomToExtent`；若旧页面有固定初始视图，显式设置 `view: { center, zoom }` 并对单个图层设 `autoFit: false`。
   - 新 SDK 统一 `EPSG:4326` WKT 工具，旧包中混用地图投影的 WKT 需先 `transformWkt` 归到 4326。
   - 天地图 key 由宿主自行申请并配置，源码与构建产物不含有效密钥；无 key 时可使用内置离线经纬网或自有 XYZ 底图。
