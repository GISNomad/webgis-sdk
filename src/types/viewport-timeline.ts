/** 视口驱动大数据量时间轴组件契约：与业务完全解耦，SDK 只识别 time 字段 */

import type { Bounds, EventHandler } from './common';
import type { TimelineTime } from './timeline';

/** 唯一被 SDK 识别的字段；其余全部为不透明业务属性 */
export interface TimelineDatum {
  time: TimelineTime;
  [key: string]: unknown;
}

export interface SelectOption {
  value: unknown;
  label: string;
  disabled?: boolean;
}

export type BucketGranularity = 'year' | 'month' | 'day' | 'hour' | 'minute';
export type QueryGranularity = BucketGranularity | 'auto';

/** 时间轴上的一个可视节点（桶） */
export interface TimelineBucket {
  /** 稳定标识，供 fetchCandidates 使用 */
  key: string;
  /** 归一化毫秒时间戳，排序与定位依据 */
  time: number;
  /** 该时间点的数据量 */
  count: number;
  /** 覆盖默认时间格式化 */
  label?: string;
  /** 代表属性，选中时可直接交业务 */
  representative?: TimelineDatum;
}

export interface FilterControlApi {
  getValue(): unknown;
  setValue(v: unknown): void;
  /** 通知组件条件已变更并触发重载 */
  notify(): void;
}

/** 注册式检索控件 */
export type FilterControlSpec =
  | {
      kind: 'select' | 'multiSelect';
      key: string;
      label: string;
      options?: readonly SelectOption[];
      /** 为 true 时通过 provider.fetchOptions(key, query) 动态获取选项 */
      dynamic?: boolean;
      defaultValue?: unknown;
    }
  | {
      kind: 'range';
      key: string;
      label: string;
      min: number;
      max: number;
      step?: number;
      suffix?: string;
      defaultValue?: [number, number];
    }
  | {
      kind: 'dateRange';
      key: string;
      label: string;
      defaultValue?: [string, string];
    }
  | {
      kind: 'text';
      key: string;
      label: string;
      placeholder?: string;
    }
  | {
      kind: 'switch';
      key: string;
      label: string;
      defaultValue?: boolean;
    }
  | {
      kind: 'custom';
      key: string;
      label: string;
      mount(host: HTMLElement, api: FilterControlApi): void;
    };

export interface ViewportQuery {
  /** EPSG:4326，始终为当前地图可视范围 */
  extent: Bounds;
  zoom: number;
  granularity: QueryGranularity;
  filters: Record<string, unknown>;
  timeRange?: [number, number];
  page: number;
  pageSize: number;
  signal: AbortSignal;
}

export interface ViewportQueryResult {
  /** 大数据量主通道：服务端/数据源直接给时间桶 */
  buckets?: readonly TimelineBucket[];
  /** 中小数据量：直接给明细，由组件聚合成桶 */
  items?: readonly TimelineDatum[];
  total?: number;
  hasMore?: boolean;
  minTime?: number;
  maxTime?: number;
}

/** 业务唯一需要实现的接口；令牌、私有接口与参数约定全部留在业务侧 */
export interface ViewportDataProvider {
  query(q: ViewportQuery): Promise<ViewportQueryResult>;
  fetchCandidates?(bucketKey: string, q: ViewportQuery): Promise<readonly TimelineDatum[]>;
  fetchOptions?(controlKey: string, q: ViewportQuery): Promise<readonly SelectOption[]>;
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

export interface ViewportTimelineOptions {
  provider: ViewportDataProvider;
  /** DOM 挂载点；不传则挂到地图 viewport 内 */
  container?: HTMLElement;
  minZoom?: number;
  /** 业务关注范围（EPSG:4326），为空则不限 */
  viewBounds?: Bounds;
  /** 视口外扩缓冲比例，默认 0.1 */
  paddingRatio?: number;
  pageSize?: number;
  significantChange?: {
    /** 中心位移 / 旧视口宽度阈值，默认 0.3 */
    centerRatio?: number;
    /** 宽高相对变化之和阈值，默认 0.4 */
    sizeRatio?: number;
    /** 视口防抖毫秒，默认 300 */
    debounceMs?: number;
    /** 跨越整级缩放时强制重载，默认 true */
    zoomGranularityStep?: boolean;
  };
  /** 节点排布方式：uniform 等距 / proportional 按真实时间比例，默认 uniform */
  layout?: 'uniform' | 'proportional';
  /** 节点数量上限，默认 2000；超出自动合并粒度 */
  maxNodes?: number;
  /** 缩放倍率档位，默认 [1, 2, 4, 8, 16, 32, 64] */
  zoomLevels?: readonly number[];
  /** 兼容旧配置；检索区默认折叠，仅以图标入口呈现 */
  filtersCollapseThreshold?: number;
  /** 检索区初始是否折叠，默认 true（仅显示图标，点击后展开检索区域） */
  filtersCollapsed?: boolean;
  /** 密度柱模式下单个热区最小宽度，默认 6px */
  minColumnWidth?: number;
  bucketGranularity?: QueryGranularity;
  timeFormat?: (time: number, granularity: BucketGranularity) => string;
  playback?: {
    enabled?: boolean;
    intervalMs?: number;
    speed?: number;
    loop?: boolean;
    mode?: 'node' | 'clock';
  };
  filters?: readonly FilterControlSpec[];
  onSelect?: (e: ViewportSelectEvent) => void;
  onCandidates?: (e: ViewportSelectEvent) => void;
  onDataChange?: (e: { buckets: readonly TimelineBucket[]; extent: Bounds; filters: Record<string, unknown> }) => void;
  onError?: (err: Error) => void;
}

export type ViewportTimelineEvent =
  | 'select'
  | 'candidates'
  | 'data'
  | 'error'
  | 'visibility'
  | 'play';

export interface ViewportTimelineHandle {
  readonly id: string;
  readonly element: HTMLElement;
  getBuckets(): readonly TimelineBucket[];
  getFilters(): Record<string, unknown>;
  setFilter(key: string, value: unknown): void;
  setFilters(values: Record<string, unknown>): void;
  getCurrent(): ViewportSelectEvent | null;
  /** 当前缩放倍率（1 为适配全量） */
  getZoom(): number;
  /** 设置缩放倍率，自动吸附到 zoomLevels */
  setZoom(zoom: number): void;
  /** 聚焦时间范围（毫秒时间戳），null 表示全量 */
  setTimeRange(range: readonly [number, number] | null): void;
  getTimeRange(): readonly [number, number] | null;
  select(time: number): boolean;
  step(delta: number): boolean;
  play(): void;
  pause(): void;
  stop(): void;
  refresh(): Promise<void>;
  loadMore(): Promise<void>;
  show(): void;
  hide(): void;
  on(event: ViewportTimelineEvent, cb: EventHandler): () => void;
  destroy(): void;
}
