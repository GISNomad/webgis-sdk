# 视口驱动大数据量时间轴组件实现方案

> 设计参考：`E:/01-chanpindet/at21_ogc_conversion/dailyUpdateMap/examples/js/timelinepluginv8.js`（3874 行）的**视口联动与大数据量时间节点组织思路**
> 定位：**与业务完全解耦的通用组件**——只做「按地图视口检索 → 时间节点渲染 → 播放/选中 → 交出属性」，不落图、不解释业务字段
> 状态：**已实现**（`createViewportTimeline`，示例 `viewport-timeline`）

## 一、结论：抽象边界

旧 `timelinepluginv8.js` 表面是一套影像服务检索控件，但真正值得沉淀的是三件事：**视口变化驱动按需检索、时间节点离散化组织、选中后把一条业务记录交给宿主**。而 `gaojing / rixin`、`FL 弹窗`、`convertTileUrl`、`bboxToWktPolygon`、`分辨率/云量` 全属于具体业务，不应进入通用组件。

因此本方案新增独立组件 `createViewportTimeline(page, options)`，与现有 `createTimeline`（固定帧播放）并存：

| 维度 | 现有 `createTimeline` | 新 `createViewportTimeline` |
|---|---|---|
| 数据模型 | 预先给定的 `frames` 数组 | 按**当前地图视口**实时检索的数据源 |
| 时间节点 | 连续时间戳 + 滑块 | 离散时间桶（可上万条），虚拟滚动 |
| 节点携带内容 | `label` / `data` | `time` + 任意业务属性，SDK 不解释 |
| 选中产物 | 时间数值 / 要素显隐 | `{ time, bucket, datum, candidates, extent, filters }` 全量交回业务 |
| 播放 | 按毫秒 tick | 按**节点序列**步进，避免时间点疏密不均导致长空档 |
| 检索条件 | 无 | 注册式下拉/区间/日期/自定义控件，值透传给数据源 |
| 落图责任 | 绑定图层显隐 | **不落图**，业务在 `onSelect` 中自行处理属性 |

**核心约束**：SDK 只认 `time` 一个字段；其余一切字段都是不透明属性，原样透传。数据源由业务注入，SDK 仓库只提供模拟数据用于演示。

## 二、六条口径的逐条落地

| 你的要求 | 落地设计 |
|---|---|
| 1. 做模拟数据，业务后续实现自己的接口 | `demo/mock-viewport-timeline.ts` 生成 10 万条确定性模拟记录，实现 `ViewportDataProvider` 三个方法；业务只需实现同一接口替换注入，SDK 不改一行 |
| 2. 除时间字段外都是属性值，选中拿属性自行处理 | 数据项类型为 `{ time: TimelineTime; [key: string]: unknown }`；`onSelect` 返回完整属性对象与候选数组，组件**无任何落图/字段解析代码** |
| 3. 尽可能封装，下拉选与检索条件可注册自定义 | `options.filters` 声明式注册 `select / multiSelect / range / dateRange / text / switch / custom`；下拉选项支持静态数组或 `provider.fetchOptions` 动态获取；条件变更自动合并进查询 |
| 4. 播放按钮保留 | 内置播放/暂停/上一个/下一个节点/速度/循环，默认按节点步进（可选按真实时钟），播放中节流触发选中 |
| 5. 面向大数据量 | 两阶段加载（先轻量时间桶、选中才拉候选）+ 时间粒度自适应 + 虚拟滚动 + LRU 缓存 + 请求序号/AbortController 防竞态 |
| 6. 与地图窗口范围结合，只取可视范围数据 | 监听 `moveend` / `change:resolution`，`calculateExtent()` 转 EPSG:4326 后作为 `ViewportQuery.extent` 传给数据源；显著变化判定 + 防抖，绝不拉全量 |

## 三、类型契约

文件：`src/types/viewport-timeline.ts`（全部从 `src/types/index.ts` 导出）

```ts
/** 唯一被 SDK 识别的字段；其余全部为业务属性 */
export interface TimelineDatum {
  time: TimelineTime;                 // number | string | Date，内部归一化毫秒时间戳
  [key: string]: unknown;
}

export interface SelectOption {
  value: unknown;
  label: string;
  disabled?: boolean;
}

/** 时间轴上的一个可视节点（桶） */
export interface TimelineBucket {
  key: string;                        // 稳定标识，供 fetchCandidates 使用
  time: number;                       // 归一化毫秒时间戳，排序与定位依据
  count: number;                      // 该时间点的数据量
  label?: string;                     // 覆盖默认时间格式化
  representative?: TimelineDatum;     // 代表属性，选中即可直接交业务
}

/** 注册式检索控件 */
export type FilterControlSpec =
  | { kind: 'select' | 'multiSelect'; key: string; label: string;
      options?: readonly SelectOption[]; dynamic?: boolean; defaultValue?: unknown }
  | { kind: 'range'; key: string; label: string; min: number; max: number;
      step?: number; suffix?: string; defaultValue?: [number, number] }
  | { kind: 'dateRange'; key: string; label: string; defaultValue?: [string, string] }
  | { kind: 'text'; key: string; label: string; placeholder?: string }
  | { kind: 'switch'; key: string; label: string; defaultValue?: boolean }
  | { kind: 'custom'; key: string; label: string;
      mount(host: HTMLElement, api: FilterControlApi): void };

export interface FilterControlApi {
  getValue(): unknown;
  setValue(v: unknown): void;
  notify(): void;                     // 触发查询重载
}

export interface ViewportQuery {
  extent: Bounds;                     // EPSG:4326，始终为当前地图可视范围
  zoom: number;
  granularity: 'year' | 'month' | 'day' | 'hour' | 'minute' | 'auto';
  filters: Record<string, unknown>;
  timeRange?: [number, number];
  page: number;
  pageSize: number;
  signal: AbortSignal;
}

export interface ViewportQueryResult {
  buckets?: readonly TimelineBucket[];      // 大数据量主通道
  items?: readonly TimelineDatum[];         // 中小数据量直接给明细，前端聚合成桶
  total?: number;
  hasMore?: boolean;
  minTime?: number;
  maxTime?: number;
}

/** 业务唯一需要实现的接口 */
export interface ViewportDataProvider {
  query(q: ViewportQuery): Promise<ViewportQueryResult>;
  fetchCandidates?(bucketKey: string, q: ViewportQuery): Promise<readonly TimelineDatum[]>;
  fetchOptions?(controlKey: string, q: ViewportQuery): Promise<readonly SelectOption[]>;
}

export interface ViewportTimelineOptions {
  provider: ViewportDataProvider;
  container?: HTMLElement;
  minZoom?: number;                   // 默认 0
  viewBounds?: Bounds;                // 业务关注范围，空则不限
  paddingRatio?: number;              // 视口外扩缓冲，默认 0.1
  significantChange?: {
    centerRatio?: number;             // 默认 0.3（中心位移 / 旧视口宽度）
    sizeRatio?: number;               // 默认 0.4（宽高相对变化之和）
    debounceMs?: number;              // 默认 300
    zoomGranularityStep?: boolean;    // 跨粒度阈值时强制重载，默认 true
  };
  layout?: 'uniform' | 'proportional';// 默认 uniform（节点等距），proportional 按真实时间比例
  maxNodes?: number;                  // 默认 2000，超出自动按粒度合并
  bucketGranularity?: 'auto' | 'year' | 'month' | 'day' | 'hour' | 'minute';
  timeFormat?: (time: number) => string;
  playback?: {
    enabled?: boolean;                // 默认 true
    intervalMs?: number;              // 默认 300
    speed?: number;                   // 默认 1
    loop?: boolean;                   // 默认 false
    mode?: 'node' | 'clock';          // 默认 node
  };
  filters?: readonly FilterControlSpec[];
  onSelect?: (e: ViewportSelectEvent) => void;
  onCandidates?: (e: ViewportSelectEvent) => void;
  onDataChange?: (e: { buckets: readonly TimelineBucket[]; extent: Bounds }) => void;
  onError?: (err: Error) => void;
}

export interface ViewportSelectEvent {
  time: number;
  rawTime: TimelineTime;
  bucket: TimelineBucket | null;
  datum: TimelineDatum | null;
  candidates: readonly TimelineDatum[];
  extent: Bounds;
  filters: Record<string, unknown>;
}

export interface ViewportTimelineHandle {
  readonly id: string;
  readonly element: HTMLElement;
  getBuckets(): readonly TimelineBucket[];
  getFilters(): Record<string, unknown>;
  setFilter(key: string, value: unknown): void;
  setFilters(values: Record<string, unknown>): void;
  getCurrent(): ViewportSelectEvent | null;
  select(time: number): boolean;
  step(delta: number): boolean;
  play(): void;
  pause(): void;
  stop(): void;
  refresh(): Promise<void>;
  loadMore(): Promise<void>;
  show(): void;
  hide(): void;
  on(event: 'select' | 'candidates' | 'data' | 'error' | 'visibility' | 'play',
     cb: EventHandler): () => void;
  destroy(): void;
}

export function createViewportTimeline(
  page: MapPage,
  options: ViewportTimelineOptions,
): ViewportTimelineHandle;
```

**安全性**：`ViewportDataProvider` 由业务实现，令牌、私有接口地址、参数签名全部留在业务侧；SDK 示例与源码不出现任何凭据或内网地址。

## 四、数据流与大数据量策略

```
地图 moveend / resolution change
        │  防抖 300ms + 显著变化门控
        ▼
ViewportQuery { extent, zoom, granularity, filters, page, signal }
        │  provider.query()  ← 业务只按 extent 检索，绝不返回全量
        ▼
TimelineBucket[]（轻量节点，可数千～上万）
        │  自适应粒度合并 + 虚拟滚动（DOM ≤ 60）
        ▼
用户点击 / 拖动游标 / 播放步进 → select(time)
        │  onSelect({ time, bucket, datum, extent, filters })
        ▼
业务自行处理属性；若注册 fetchCandidates → 按需拉候选 → onCandidates
```

| 机制 | 实现要点 |
|---|---|
| **视口门控** | `zoom >= minZoom` 且（`viewBounds` 为空或与当前 `extent` 相交）才显示；否则隐藏并中止在途请求、清空节点（不主动清业务图层） |
| **显著变化判定** | 中心位移 > `oldExtent.width * centerRatio`，或宽高变化率之和 > `sizeRatio`，或 zoom 跨越时间粒度阈值，才重载；微小拖动不触发 |
| **自适应粒度** | `auto` 按 `maxTime - minTime` 与 `maxNodes` 选 `year/month/day/hour/minute`；桶数超 `maxNodes` 时向上合并粒度并累加 `count` |
| **两阶段加载** | 节点只带 `key/time/count/representative`；候选属性列表用 `fetchCandidates` 在选中时按需请求，避免一次性拉几十万条明细 |
| **虚拟滚动** | 轨道按可视宽度计算渲染窗口（可视区 + 左右缓冲），只创建约 40–60 个节点 DOM；节点总数上万无压力 |
| **请求竞态** | 单调递增 `requestSeq` + `AbortController`；过期响应直接丢弃，旧请求 abort |
| **LRU 缓存** | key = 量化 extent + filters + granularity，容量 32；视口来回切换秒开，过滤条件变更自动失效 |
| **分页** | `hasMore` 为真时提供「加载更多」按钮，可选触底自动加载；`loadMore()` 追加并去重 |
| **播放** | 默认 `node` 模式按节点序列推进，间隔 `intervalMs / speed`；`clock` 模式按真实时间差推进；拖动中暂停候选详情请求，松手后一次性触发 |

## 五、注册式控件与模拟数据

### 5.1 控件注册示例

```ts
const tl = createViewportTimeline(page, {
  provider: myBusinessProvider,          // 业务实现 ViewportDataProvider
  filters: [
    { kind: 'select', key: 'category', label: '数据类型',
      options: [{ value: 'A', label: 'A 类' }, { value: 'B', label: 'B 类' }] },
    { kind: 'select', key: 'source', label: '数据来源', dynamic: true }, // 走 provider.fetchOptions
    { kind: 'range', key: 'resolution', label: '分辨率', min: 0, max: 30, suffix: 'm' },
    { kind: 'dateRange', key: 'date', label: '时间范围' },
    { kind: 'custom', key: 'keyword', label: '自定义',
      mount(host, api) { /* 业务自己渲染控件，调用 api.setValue / api.notify */ } },
  ],
  onSelect(e) {
    // SDK 不解释任何业务字段，属性原样交回
    console.log(e.time, e.bucket?.count, e.datum, e.candidates, e.extent, e.filters);
  },
});
```

所有控件的当前值统一汇入 `ViewportQuery.filters`，业务在 `provider.query` 中按自己的字段约定解释；`setFilter / setFilters` 支持程序化联动。

### 5.2 模拟数据（仅示例使用）

`demo/mock-viewport-timeline.ts` 实现 `ViewportDataProvider`：

- 确定性伪随机生成 **100,000 条**记录，时间跨度 2016–2026，坐标覆盖全国，字段含 `id / category / source / resolution / cloud / score / tags`（全部为纯属性，SDK 不解释）
- `query()`：按 `extent` 空间裁剪 + `filters` 过滤 + 按 `granularity` 聚合成桶，模拟 80ms 延迟；`hasMore` 演示分页
- `fetchCandidates()`：随机返回同桶 1–8 条属性记录
- `fetchOptions()`：按当前视口返回动态下拉选项
- 示例中心新增 `viewport-timeline`：打开即用模拟数据，地图缩放/平移时能看到节点随视口变化，播放、下拉过滤、选中属性面板均可用

## 六、分层与文件清单

沿 SDK 既有分层（纯逻辑进 `shared`、DOM 与 OL 交互进 `engines/ol`、样式作用域化、mock 不进发布包）：

| 文件 | 职责 |
|---|---|
| `src/types/viewport-timeline.ts` | 数据模型、Provider 接口、控件注册、组件契约 |
| `src/shared/viewport-timeline-core.ts` | 纯逻辑：显隐门控、显著变化、粒度自适应、桶聚合、虚拟窗口、LRU 缓存、请求序号（无 DOM 依赖，可单测） |
| `src/engines/ol/ol-viewport-timeline.ts` | DOM 渲染、视口监听、游标拖动、播放、注册式控件挂载、Provider 调度 |
| `src/shell/viewport-timeline.css` | 作用域样式 `.wgs-vtl-*`，由 `style.css` 汇总 |
| `demo/mock-viewport-timeline.js` | 10 万条模拟数据 Provider（纯 JS，不进 npm 发布包） |
| `demo/catalog.ts` | 新增 `viewport-timeline` 独立示例（自包含源码，含高密度压力开关） |
| `tests/viewport-timeline.test.ts` | 纯逻辑单测（20 项，含高密度自适应布局） |
| `e2e/viewport-timeline.spec.ts` | 浏览器交互回归（视口联动、控件、播放、选中属性、2000 节点密度展示与聚焦下推） |
| `docs/sdk-api.md` / `README.md` | 补新组件 API 与示例入口 |

**明确不做**：影像业务字段解析、服务落图、WKT 范围绘制、FL 候选弹窗、私有接口/令牌、多引擎分支（组件 DOM 化，宿主为 OL，后续接其它引擎无需重写 UI）。

## 七、实施分档

| 档位 | 阶段 | 内容 | 验收 |
|---|---|---|---|
| **低** | 1. 契约与纯逻辑 | `viewport-timeline.ts` + `viewport-timeline-core.ts` + 单测（门控、显著变化、粒度合并、桶聚合、虚拟窗口、缓存、播放序列） | Vitest 覆盖全部状态迁移，无 DOM 依赖 |
| **中** | 2. 组件与样式 | `ol-viewport-timeline.ts` + `viewport-timeline.css`：视口监听、虚拟轨道、游标拖动、播放、注册式控件、两阶段加载 | 本地 mock Provider 浏览器可完整交互 |
| **中** | 3. 示例与 E2E | 10 万条模拟数据 + 独立示例 + Playwright 用例 | `npm run test:e2e` 新增用例通过，`npm test` 全绿 |
| **低（业务侧）** | 4. 真实业务接入 | 业务实现 `ViewportDataProvider`（`query` / `fetchCandidates` / `fetchOptions`）并在 `onSelect` 中处理属性 | SDK 零改动 |

现有 `createTimeline`、`addTimeSeriesService`、`addMovingFeature` 与 `addTrajectoryPlayback` 全部保持不变，新组件独立导出，不影响任何既有示例与测试。

## 八、高密度展示策略（已落地）

初始版本采用固定 64px 节点线性铺开，`maxNodes = 2000` 时轨道长达 128,000px（约 139 屏），一屏仅 14 个节点，节点一多就无法纵览全局分布。已改为「一屏看全 + 缩放聚焦」：

| 机制 | 做法 |
|---|---|
| 密度概览条 | 固定视口宽 canvas 绘制全量桶密度柱，点击定位、拖框聚焦；无论 2000 还是 20000 桶，绘制成本恒定 |
| 自适应轨道 | 轨道宽度 = `min(视口宽 × zoom, max(视口宽, n × 64))`，不再随节点数线性增长 |
| 节点形态分级 | 槽宽 ≥56px 显示完整日期 + count；26–56px 显示紧凑标签；<26px 切换 canvas 密度柱，相邻桶合并为最小 6px 像素热区，DOM 数与视口宽同阶（2000 桶约 150 个热区） |
| 时间窗下推 | 聚焦或框选后把可视时间区间写入 `ViewportQuery.timeRange`，配合 `extent` 做视口 + 时间双重裁剪；概览条始终保留最近一次全量结果作为背景 |
| 交互补充 | 「适配 / 放大 / 缩小」按钮、`getZoom/setZoom/setTimeRange/getTimeRange` 句柄方法、二分查找最近节点与可视窗口、筛选栏超 5 项默认折叠、属性摘要点击展开 |

示例提供「高密度压力（2000 节点）」开关，E2E 断言热区数量上限、适配态轨道宽度、概览条与密度柱可见、筛选折叠、缩放及 `timeRange` 下推。
