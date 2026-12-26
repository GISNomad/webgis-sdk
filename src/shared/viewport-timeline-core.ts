/** 视口时间轴纯逻辑：门控、显著变化、粒度自适应、桶聚合、虚拟窗口、缓存与播放序列 */

import type { Bounds } from '../types/common';
import type {
  BucketGranularity,
  QueryGranularity,
  TimelineBucket,
  TimelineDatum,
} from '../types/viewport-timeline';
import { normalizeTime } from './timeline-core';

export const GRANULARITY_ORDER: readonly BucketGranularity[] = [
  'minute', 'hour', 'day', 'month', 'year',
];

export const GRANULARITY_MS: Record<BucketGranularity, number> = {
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  month: 30.4375 * 86_400_000,
  year: 365.25 * 86_400_000,
};

export { normalizeTime };

/** 按 UTC 对齐到指定粒度，保证跨时区结果一致 */
export function quantizeTime(time: number, granularity: BucketGranularity): number {
  if (!Number.isFinite(time)) return time;
  const d = new Date(time);
  switch (granularity) {
    case 'minute':
      d.setUTCSeconds(0, 0);
      break;
    case 'hour':
      d.setUTCMinutes(0, 0, 0);
      break;
    case 'day':
      d.setUTCHours(0, 0, 0, 0);
      break;
    case 'month':
      d.setUTCDate(1);
      d.setUTCHours(0, 0, 0, 0);
      break;
    case 'year':
      d.setUTCMonth(0, 1);
      d.setUTCHours(0, 0, 0, 0);
      break;
  }
  return d.getTime();
}

/** 根据时间跨度与节点上限选择粒度，使桶数尽量不超过 maxNodes */
export function chooseGranularity(
  spanMs: number,
  maxNodes = 2000,
  preferred: QueryGranularity = 'auto',
): BucketGranularity {
  if (preferred !== 'auto') return preferred;
  const target = spanMs / Math.max(1, maxNodes);
  for (const g of GRANULARITY_ORDER) {
    if (GRANULARITY_MS[g] >= target) return g;
  }
  return 'year';
}

/** 默认时间标签格式化（UTC） */
export function formatBucketTime(time: number, granularity: BucketGranularity): string {
  const d = new Date(time);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const h = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  switch (granularity) {
    case 'year': return `${y}`;
    case 'month': return `${y}-${m}`;
    case 'day': return `${y}-${m}-${day}`;
    case 'hour': return `${y}-${m}-${day} ${h}:00`;
    case 'minute': return `${y}-${m}-${day} ${h}:${min}`;
  }
}

/** 将明细数据聚合为时间桶，桶内保留首条记录作为代表属性 */
export function bucketizeItems(
  items: readonly TimelineDatum[],
  granularity: BucketGranularity,
): TimelineBucket[] {
  const map = new Map<number, TimelineBucket>();
  for (const item of items) {
    const t = normalizeTime(item.time);
    if (!Number.isFinite(t)) continue;
    const qt = quantizeTime(t, granularity);
    const existing = map.get(qt);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(qt, {
        key: `${granularity}:${qt}`,
        time: qt,
        count: 1,
        representative: item,
      });
    }
  }
  return [...map.values()].sort((a, b) => a.time - b.time);
}

/** 合并分页或重复响应中的桶，按 key 去重并保持时间升序 */
export function mergeBuckets(
  existing: readonly TimelineBucket[],
  incoming: readonly TimelineBucket[],
): TimelineBucket[] {
  const map = new Map<string, TimelineBucket>();
  for (const b of [...existing, ...incoming]) {
    if (!b || typeof b.time !== 'number' || !Number.isFinite(b.time)) continue;
    const key = b.key || `${b.time}`;
    const prev = map.get(key);
    if (prev) {
      map.set(key, { ...prev, ...b, count: b.count ?? prev.count });
    } else {
      map.set(key, { ...b, key });
    }
  }
  return [...map.values()].sort((a, b) => a.time - b.time);
}

/** 合并同粒度桶（桶数超上限时向上合并粒度使用） */
export function coarsenBuckets(
  buckets: readonly TimelineBucket[],
  granularity: BucketGranularity,
): TimelineBucket[] {
  const map = new Map<number, TimelineBucket>();
  for (const b of buckets) {
    const qt = quantizeTime(b.time, granularity);
    const prev = map.get(qt);
    if (prev) {
      prev.count += b.count;
      if (!prev.representative && b.representative) prev.representative = b.representative;
    } else {
      map.set(qt, {
        key: `${granularity}:${qt}`,
        time: qt,
        count: b.count,
        representative: b.representative,
      });
    }
  }
  return [...map.values()].sort((a, b) => a.time - b.time);
}

export function intersects(a: Bounds, b: Bounds): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

export function expandExtent(extent: Bounds, ratio: number): Bounds {
  if (!ratio || ratio <= 0) return [...extent] as Bounds;
  const w = extent[2] - extent[0];
  const h = extent[3] - extent[1];
  return [
    extent[0] - w * ratio,
    extent[1] - h * ratio,
    extent[2] + w * ratio,
    extent[3] + h * ratio,
  ];
}

export interface VisibilityOptions {
  minZoom?: number;
  viewBounds?: Bounds;
}

/** 缩放与关注范围显隐门控 */
export function isVisible(
  zoom: number,
  extent: Bounds,
  opts: VisibilityOptions = {},
): boolean {
  if (Number.isFinite(opts.minZoom) && zoom < (opts.minZoom as number)) return false;
  if (opts.viewBounds && !intersects(opts.viewBounds, extent)) return false;
  return true;
}

export interface SignificantChangeOptions {
  centerRatio?: number;
  sizeRatio?: number;
  zoomGranularityStep?: boolean;
}

/** 视口显著变化判定：小幅平移/缩放不触发重载 */
export function isSignificantExtentChange(
  oldExtent: Bounds | null,
  nextExtent: Bounds,
  oldZoom: number,
  zoom: number,
  opts: SignificantChangeOptions = {},
): boolean {
  if (!oldExtent) return true;
  const centerRatio = opts.centerRatio ?? 0.3;
  const sizeRatio = opts.sizeRatio ?? 0.4;
  const ow = Math.max(1e-9, oldExtent[2] - oldExtent[0]);
  const oh = Math.max(1e-9, oldExtent[3] - oldExtent[1]);
  const nw = Math.max(0, nextExtent[2] - nextExtent[0]);
  const nh = Math.max(0, nextExtent[3] - nextExtent[1]);

  const ocx = (oldExtent[0] + oldExtent[2]) / 2;
  const ocy = (oldExtent[1] + oldExtent[3]) / 2;
  const ncx = (nextExtent[0] + nextExtent[2]) / 2;
  const ncy = (nextExtent[1] + nextExtent[3]) / 2;
  if (Math.hypot(ncx - ocx, ncy - ocy) > ow * centerRatio) return true;

  const sizeChange = Math.abs(nw - ow) / ow + Math.abs(nh - oh) / oh;
  if (sizeChange > sizeRatio) return true;

  if (opts.zoomGranularityStep !== false && Math.floor(zoom) !== Math.floor(oldZoom)) return true;
  return false;
}

export interface VirtualWindow {
  start: number;
  end: number;
  offsetLeft: number;
  totalWidth: number;
}

/** 虚拟滚动窗口：只渲染可视区 + 左右缓冲的节点 */
export function virtualWindow(
  total: number,
  scrollLeft: number,
  viewportWidth: number,
  nodeWidth: number,
  buffer = 6,
): VirtualWindow {
  const w = Math.max(1, nodeWidth);
  const left = Math.max(0, scrollLeft);
  const view = Math.max(1, viewportWidth);
  const start = Math.max(0, Math.floor(left / w) - buffer);
  const end = Math.min(total, Math.ceil((left + view) / w) + buffer);
  return { start, end, offsetLeft: start * w, totalWidth: total * w };
}

/** 计算每个节点在轨道中的像素位置 */
export function layoutPositions(
  buckets: readonly TimelineBucket[],
  layout: 'uniform' | 'proportional',
  width: number,
  nodeWidth = 64,
): number[] {
  const n = buckets.length;
  if (!n) return [];
  if (layout === 'uniform') {
    const span = Math.max(width, n * nodeWidth);
    return buckets.map((_, i) => (n === 1 ? span / 2 : (i / (n - 1)) * (span - nodeWidth)));
  }
  const min = buckets[0].time;
  const max = buckets[n - 1].time;
  const span = max - min;
  const track = Math.max(width, n * nodeWidth);
  return buckets.map((b) => (span > 0 ? ((b.time - min) / span) * (track - nodeWidth) : 0));
}

/** 节点显示形态：完整标签 / 紧凑标签 / 密度柱 */
export type NodeDensityMode = 'full' | 'compact' | 'bar';

export interface TrackLayout {
  /** 轨道总宽（像素） */
  trackWidth: number;
  /** 单个节点宽度（像素） */
  nodeWidth: number;
  /** 单个桶占用的槽宽（像素） */
  slotWidth: number;
  /** 每个桶左上角 x 坐标，升序 */
  positions: number[];
  /** 根据槽宽自动选择的显示形态 */
  mode: NodeDensityMode;
  /** 归一化密度高度 0.18~1，按 count 的平方根缩放 */
  heights: number[];
}

export interface TrackLayoutOptions {
  /** 完整节点宽度上限，默认 64 */
  fullNodeWidth?: number;
  /** 全 / 紧凑 / 密度柱的槽宽阈值，默认 56 / 26 */
  fullThreshold?: number;
  compactThreshold?: number;
}

/**
 * 自适应轨道布局：轨道宽度由视口宽与缩放倍率决定，不再随节点数线性拉长。
 * 节点过多时自动压缩槽宽并切换到密度柱模式，保证一屏可见全局分布。
 */
export function computeTrackLayout(
  buckets: readonly TimelineBucket[],
  layout: 'uniform' | 'proportional',
  viewportWidth: number,
  zoom = 1,
  opts: TrackLayoutOptions = {},
): TrackLayout {
  const n = buckets.length;
  const vw = Math.max(1, viewportWidth);
  const fullW = opts.fullNodeWidth ?? 64;
  if (!n) {
    return { trackWidth: vw, nodeWidth: fullW, slotWidth: fullW, positions: [], mode: 'full', heights: [] };
  }
  const maxTrack = Math.max(vw, n * fullW);
  const trackWidth = Math.min(maxTrack, Math.max(vw, vw * Math.max(1, zoom)));
  const slotWidth = trackWidth / n;
  const nodeWidth = Math.min(fullW, slotWidth);
  const mode: NodeDensityMode = slotWidth >= (opts.fullThreshold ?? 56)
    ? 'full'
    : slotWidth >= (opts.compactThreshold ?? 26) ? 'compact' : 'bar';

  let positions: number[];
  if (layout === 'proportional' && n > 1) {
    const min = buckets[0].time;
    const max = buckets[n - 1].time;
    const span = max - min;
    positions = buckets.map((b) => (span > 0 ? ((b.time - min) / span) * (trackWidth - nodeWidth) : 0));
  } else {
    positions = buckets.map((_, i) => i * slotWidth + (slotWidth - nodeWidth) / 2);
  }

  let maxCount = 0;
  for (const b of buckets) if (b.count > maxCount) maxCount = b.count;
  const heights = buckets.map((b) => (maxCount > 0 ? Math.max(0.18, Math.sqrt(b.count / maxCount)) : 0.5));
  return { trackWidth, nodeWidth, slotWidth, positions, mode, heights };
}

/** 二分查找距离 x 最近的节点下标；positions 需升序 */
export function findNearestIndex(positions: readonly number[], x: number): number {
  const n = positions.length;
  if (!n) return -1;
  if (x <= positions[0]) return 0;
  if (x >= positions[n - 1]) return n - 1;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (positions[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return Math.abs(x - positions[lo]) < Math.abs(x - positions[lo - 1]) ? lo : lo - 1;
}

/** 二分查找落在可视区间 [left, right] 内的节点下标范围 */
export function findVisibleRange(
  positions: readonly number[],
  left: number,
  right: number,
  padding = 0,
): { start: number; end: number } {
  const n = positions.length;
  if (!n) return { start: 0, end: 0 };
  const lo = left - padding;
  const hi = right + padding;
  let start = 0;
  let end = n;
  while (start < end) {
    const mid = (start + end) >> 1;
    if (positions[mid] < lo) start = mid + 1;
    else end = mid;
  }
  const first = start;
  start = first;
  end = n;
  while (start < end) {
    const mid = (start + end) >> 1;
    if (positions[mid] <= hi) start = mid + 1;
    else end = mid;
  }
  return { start: first, end: start };
}

export interface DensityColumn {
  /** 列左边界（轨道坐标） */
  left: number;
  /** 列宽（像素） */
  width: number;
  /** 列覆盖的桶下标起点（含） */
  start: number;
  /** 列覆盖的桶下标终点（不含） */
  end: number;
  /** 列内数据量最大的桶下标 */
  peakIndex: number;
  /** 列内数据量合计 */
  total: number;
  /** 列内最大密度高度 */
  height: number;
}

/**
 * 密度柱模式下把相邻桶合并成像素列，限制热区 DOM 数量与视口宽度同阶。
 * 返回仅包含可视区（含缓冲）的列，点击列时选中 peakIndex。
 */
export function mergeDensityColumns(
  buckets: readonly TimelineBucket[],
  info: TrackLayout,
  scrollLeft: number,
  viewportWidth: number,
  minColumnWidth = 6,
  bufferColumns = 4,
): DensityColumn[] {
  const n = buckets.length;
  if (!n || info.slotWidth <= 0) return [];
  const colsPerColumn = Math.max(1, Math.ceil(minColumnWidth / info.slotWidth));
  const colWidth = colsPerColumn * info.slotWidth;
  const firstCol = Math.max(0, Math.floor(scrollLeft / colWidth) - bufferColumns);
  const lastCol = Math.ceil((scrollLeft + viewportWidth) / colWidth) + bufferColumns;
  const out: DensityColumn[] = [];
  for (let col = firstCol; col <= lastCol; col += 1) {
    const start = col * colsPerColumn;
    if (start >= n) break;
    const end = Math.min(n, start + colsPerColumn);
    let peakIndex = start;
    let total = 0;
    let height = 0;
    for (let i = start; i < end; i += 1) {
      const c = buckets[i].count;
      total += c;
      if (c >= buckets[peakIndex].count) peakIndex = i;
      if (info.heights[i] > height) height = info.heights[i];
    }
    out.push({ left: col * colWidth, width: colWidth, start, end, peakIndex, total, height });
  }
  return out;
}

/** 紧凑模式短标签 */
export function formatBucketTimeShort(time: number, granularity: BucketGranularity): string {
  const d = new Date(time);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const h = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  switch (granularity) {
    case 'year': return `${y}`;
    case 'month': return `${y % 100}-${m}`;
    case 'day': return `${m}-${day}`;
    case 'hour': return `${m}-${day} ${h}`;
    case 'minute': return `${h}:${min}`;
  }
}

/** 由可视窗口推算时间范围，供 ViewportQuery.timeRange 下推 */
export function timeRangeFromVisible(
  buckets: readonly TimelineBucket[],
  info: TrackLayout,
  left: number,
  right: number,
): [number, number] | null {
  const n = buckets.length;
  if (!n) return null;
  const visible = findVisibleRange(info.positions, left, right, info.slotWidth);
  const first = Math.min(visible.start, n - 1);
  const last = Math.max(first, Math.min(visible.end - 1, n - 1));
  const t0 = buckets[first].time;
  const t1 = buckets[last].time;
  if (t1 <= t0) return [t0, t0 + Math.max(1, info.slotWidth)];
  return [t0, t1];
}

/** 稳定缓存键：量化视口与过滤条件，避免浮点抖动击穿缓存 */
export function queryCacheKey(
  extent: Bounds,
  filters: Record<string, unknown>,
  granularity: QueryGranularity,
  timeRange?: readonly [number, number] | null,
): string {
  const q = extent.map((v) => Math.round(v * 1e4) / 1e4);
  const keys = Object.keys(filters).sort();
  const stableFilters = keys.map((k) => [k, filters[k]]);
  const range = timeRange ? `|${Math.round(timeRange[0])}..${Math.round(timeRange[1])}` : '';
  return `${granularity}|${q.join(',')}|${JSON.stringify(stableFilters)}${range}`;
}

/** 容量受限的 LRU 缓存 */
export class LruCache<K, V> {
  private readonly map = new Map<K, V>();
  constructor(private readonly capacity = 32) {}

  get(key: K): V | undefined {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key) as V;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, value);
    while (this.map.size > this.capacity) {
      const first = this.map.keys().next().value;
      if (first === undefined) break;
      this.map.delete(first);
    }
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  delete(key: K): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  get size(): number {
    return this.map.size;
  }
}

/** 播放下一节点索引；返回 -1 表示到达末尾 */
export function nextPlaybackIndex(current: number, length: number, loop = false): number {
  if (length <= 0) return -1;
  const next = current + 1;
  if (next < length) return next;
  return loop ? 0 : -1;
}

/** 上/下一个节点步进，支持循环 */
export function stepIndex(current: number, delta: number, length: number, loop = false): number {
  if (length <= 0) return -1;
  const next = current + (delta >= 0 ? 1 : -1);
  if (next < 0) return loop ? length - 1 : 0;
  if (next >= length) return loop ? 0 : length - 1;
  return next;
}

export function playbackDelay(intervalMs: number, speed: number): number {
  return Math.max(30, intervalMs / Math.max(0.1, speed || 1));
}
