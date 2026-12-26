import { describe, expect, it } from 'vitest';
import {
  bucketizeItems,
  chooseGranularity,
  coarsenBuckets,
  computeTrackLayout,
  expandExtent,
  findNearestIndex,
  findVisibleRange,
  formatBucketTime,
  formatBucketTimeShort,
  intersects,
  isSignificantExtentChange,
  isVisible,
  layoutPositions,
  LruCache,
  mergeBuckets,
  mergeDensityColumns,
  nextPlaybackIndex,
  normalizeTime,
  playbackDelay,
  quantizeTime,
  queryCacheKey,
  stepIndex,
  timeRangeFromVisible,
  virtualWindow,
} from '../src/shared/viewport-timeline-core';
import type { TimelineDatum } from '../src/types/viewport-timeline';

const DAY = 86_400_000;

const items: TimelineDatum[] = [
  { time: '2024-01-01T08:00:00Z', id: 'a', category: 'A' },
  { time: '2024-01-01T09:30:00Z', id: 'b', category: 'B' },
  { time: '2024-01-02T10:00:00Z', id: 'c', category: 'A' },
  { time: 1704163200000, id: 'd', category: 'C' },
  { time: 'bad-time', id: 'invalid' },
];

describe('时间归一化与粒度', () => {
  it('支持字符串、数字与 Date，非法值返回 NaN', () => {
    expect(normalizeTime('1970-01-01T00:00:00Z')).toBe(0);
    expect(normalizeTime(new Date(1000))).toBe(1000);
    expect(normalizeTime(12345)).toBe(12345);
    expect(Number.isNaN(normalizeTime('bad-time'))).toBe(true);
  });

  it('按 UTC 对齐到各粒度', () => {
    const t = Date.parse('2024-05-17T13:45:32Z');
    expect(new Date(quantizeTime(t, 'minute')).toISOString()).toBe('2024-05-17T13:45:00.000Z');
    expect(new Date(quantizeTime(t, 'hour')).toISOString()).toBe('2024-05-17T13:00:00.000Z');
    expect(new Date(quantizeTime(t, 'day')).toISOString()).toBe('2024-05-17T00:00:00.000Z');
    expect(new Date(quantizeTime(t, 'month')).toISOString()).toBe('2024-05-01T00:00:00.000Z');
    expect(new Date(quantizeTime(t, 'year')).toISOString()).toBe('2024-01-01T00:00:00.000Z');
  });

  it('auto 依据跨度与上限选粒度，固定粒度优先', () => {
    expect(chooseGranularity(10 * DAY, 2000)).toBe('hour');
    expect(chooseGranularity(400 * DAY, 2000)).toBe('day');
    expect(chooseGranularity(4000 * DAY, 2000)).toBe('month');
    expect(chooseGranularity(200_000 * DAY, 2000)).toBe('year');
    expect(chooseGranularity(10 * DAY, 2000, 'hour')).toBe('hour');
    expect(chooseGranularity(0, 2000)).toBe('minute');
  });

  it('默认时间标签按粒度输出', () => {
    const t = Date.parse('2024-05-17T13:45:00Z');
    expect(formatBucketTime(t, 'year')).toBe('2024');
    expect(formatBucketTime(t, 'month')).toBe('2024-05');
    expect(formatBucketTime(t, 'day')).toBe('2024-05-17');
    expect(formatBucketTime(t, 'hour')).toBe('2024-05-17 13:00');
    expect(formatBucketTime(t, 'minute')).toBe('2024-05-17 13:45');
  });
});

describe('桶聚合与合并', () => {
  it('按天聚合保留代表属性并累加 count，跳过非法时间', () => {
    const buckets = bucketizeItems(items, 'day');
    expect(buckets).toHaveLength(2);
    expect(buckets[0].key).toBe('day:1704067200000');
    expect(buckets[0].count).toBe(2);
    expect(buckets[0].representative?.id).toBe('a');
    expect(buckets[1].count).toBe(2);
  });

  it('分页合并按 key 去重并排序', () => {
    const first = [{ key: 'day:1', time: 1, count: 3 }, { key: 'day:3', time: 3, count: 1 }];
    const second = [{ key: 'day:2', time: 2, count: 5 }, { key: 'day:3', time: 3, count: 9 }];
    const merged = mergeBuckets(first, second);
    expect(merged.map((b) => b.time)).toEqual([1, 2, 3]);
    expect(merged[2].count).toBe(9);
  });

  it('超上限时向上合并粒度并累加 count', () => {
    const daily = bucketizeItems(items, 'day');
    const monthly = coarsenBuckets(daily, 'month');
    expect(monthly).toHaveLength(1);
    expect(monthly[0].count).toBe(4);
    expect(monthly[0].key).toBe('month:1704067200000');
  });
});

describe('视口门控与显著变化', () => {
  it('缩放与关注范围联合门控', () => {
    const extent: [number, number, number, number] = [116, 39, 117, 40];
    expect(isVisible(5, extent, { minZoom: 6 })).toBe(false);
    expect(isVisible(7, extent, { minZoom: 6, viewBounds: [118, 38, 119, 39] })).toBe(false);
    expect(isVisible(7, extent, { minZoom: 6, viewBounds: [116.5, 39.5, 118, 41] })).toBe(true);
    expect(intersects([0, 0, 1, 1], [1, 0, 2, 1])).toBe(true);
    expect(intersects([0, 0, 1, 1], [1.1, 0, 2, 1])).toBe(false);
  });

  it('外扩缓冲按比例扩展四至', () => {
    expect(expandExtent([0, 0, 10, 20], 0.1)).toEqual([-1, -2, 11, 22]);
    expect(expandExtent([0, 0, 10, 20], 0)).toEqual([0, 0, 10, 20]);
  });

  it('微小移动不重载，中心位移/尺寸变化/跨级缩放触发重载', () => {
    const old: [number, number, number, number] = [0, 0, 10, 10];
    expect(isSignificantExtentChange(old, [0.5, 0, 10.5, 10], 5, 5)).toBe(false);
    expect(isSignificantExtentChange(old, [4, 0, 14, 10], 5, 5)).toBe(true);
    expect(isSignificantExtentChange(old, [0, 0, 15, 10], 5, 5)).toBe(true);
    expect(isSignificantExtentChange(old, [0, 0, 10, 10], 5, 6)).toBe(true);
    expect(isSignificantExtentChange(old, [0, 0, 10, 10], 5.1, 5.4)).toBe(false);
    expect(isSignificantExtentChange(null, old, 5, 5)).toBe(true);
  });
});

describe('虚拟滚动与布局', () => {
  it('只渲染可视窗口加缓冲，并给出偏移与总宽', () => {
    const w = virtualWindow(1000, 5000, 600, 50, 4);
    expect(w.start).toBe(96);
    expect(w.end).toBe(116);
    expect(w.offsetLeft).toBe(4800);
    expect(w.totalWidth).toBe(50000);
  });

  it('uniform 与 proportional 排布均落在轨道范围内', () => {
    const buckets = [
      { key: 'a', time: 0, count: 1 },
      { key: 'b', time: DAY, count: 1 },
      { key: 'c', time: 9 * DAY, count: 1 },
    ];
    const u = layoutPositions(buckets, 'uniform', 600, 60);
    const p = layoutPositions(buckets, 'proportional', 600, 60);
    expect(u).toHaveLength(3);
    expect(u[0]).toBe(0);
    expect(u[2]).toBeGreaterThan(u[1]);
    expect(p[0]).toBe(0);
    expect(p[2]).toBeGreaterThan(p[1]);
    expect(p[1]).toBeLessThan(u[1]); // 时间比例下第二个节点更靠近起点
  });
});

describe('缓存与播放', () => {
  it('LRU 按容量淘汰最久未使用项', () => {
    const cache = new LruCache<string, number>(2);
    cache.set('a', 1);
    cache.set('b', 2);
    expect(cache.get('a')).toBe(1);
    cache.set('c', 3);
    expect(cache.has('b')).toBe(false);
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);
  });

  it('缓存键对视口浮点与过滤键顺序稳定', () => {
    const k1 = queryCacheKey([116.00001, 39, 117.00001, 40], { a: 1, b: 2 }, 'auto');
    const k2 = queryCacheKey([116.00002, 39, 117.00002, 40], { b: 2, a: 1 }, 'auto');
    expect(k1).toBe(k2);
    expect(queryCacheKey([116, 39, 117, 40], { a: 1 }, 'auto')).not.toBe(k1);
  });

  it('播放步进按节点序列推进并支持循环与结束', () => {
    expect(nextPlaybackIndex(0, 3)).toBe(1);
    expect(nextPlaybackIndex(2, 3)).toBe(-1);
    expect(nextPlaybackIndex(2, 3, true)).toBe(0);
    expect(stepIndex(0, -1, 3)).toBe(0);
    expect(stepIndex(0, -1, 3, true)).toBe(2);
    expect(stepIndex(1, 1, 3, true)).toBe(2);
    expect(playbackDelay(300, 2)).toBe(150);
    expect(playbackDelay(300, 0)).toBe(300);
  });
});

describe('高密度自适应布局', () => {
  const makeBuckets = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      key: `day:${i * DAY}`,
      time: i * DAY,
      count: (i % 17) + 1,
    }));

  it('轨道宽度受视口与缩放控制，不随节点数线性爆炸', () => {
    const buckets = makeBuckets(2000);
    const fit = computeTrackLayout(buckets, 'uniform', 900, 1);
    expect(fit.trackWidth).toBe(900);
    expect(fit.positions).toHaveLength(2000);
    expect(fit.mode).toBe('bar');
    expect(fit.heights.every((h) => h >= 0.18 && h <= 1)).toBe(true);

    const zoom4 = computeTrackLayout(buckets, 'uniform', 900, 4);
    expect(zoom4.trackWidth).toBe(3600);
    expect(zoom4.slotWidth).toBeCloseTo(1.8, 6);

    expect(computeTrackLayout(buckets, 'uniform', 900, 64).trackWidth).toBe(57600);
    const max = computeTrackLayout(buckets, 'uniform', 900, 200);
    expect(max.trackWidth).toBe(2000 * 64);
    expect(max.mode).toBe('full');
  });

  it('槽宽足够时切换到紧凑与完整标签形态', () => {
    const buckets = makeBuckets(10);
    expect(computeTrackLayout(buckets, 'uniform', 900, 1).mode).toBe('full');
    expect(computeTrackLayout(buckets, 'uniform', 300, 1).mode).toBe('compact');
    expect(computeTrackLayout(buckets, 'uniform', 100, 1).mode).toBe('bar');
  });

  it('二分查找最近节点与可视范围适用于非线性 proportional 布局', () => {
    const buckets = [
      { key: 'a', time: 0, count: 1 },
      { key: 'b', time: DAY, count: 1 },
      { key: 'c', time: 9 * DAY, count: 1 },
    ];
    const info = computeTrackLayout(buckets, 'proportional', 600, 1);
    expect(findNearestIndex(info.positions, info.positions[2] - 1)).toBe(2);
    expect(findNearestIndex(info.positions, info.positions[1] + 1)).toBe(1);
    expect(findVisibleRange(info.positions, info.positions[1], info.positions[2])).toEqual({ start: 1, end: 3 });
  });

  it('密度列合并将 2000 桶压缩为视口宽度同阶热区', () => {
    const buckets = makeBuckets(2000);
    const info = computeTrackLayout(buckets, 'uniform', 900, 1);
    const cols = mergeDensityColumns(buckets, info, 0, 900, 6);
    expect(cols.length).toBeLessThanOrEqual(160);
    expect(cols[0].start).toBe(0);
    expect(cols[cols.length - 1].end).toBe(2000);
    expect(cols.every((c) => c.peakIndex >= c.start && c.peakIndex < c.end)).toBe(true);
    expect(cols.every((c) => c.total > 0)).toBe(true);
  });

  it('可视时间范围与短标签支持时间窗下推', () => {
    const buckets = makeBuckets(100);
    const info = computeTrackLayout(buckets, 'uniform', 900, 1);
    const range = timeRangeFromVisible(buckets, info, 0, 900);
    expect(range).toEqual([0, 99 * DAY]);
    const half = timeRangeFromVisible(buckets, info, 0, 450);
    expect(half![0]).toBe(0);
    expect(half![1]).toBeLessThan(range![1]);
    expect(queryCacheKey([0, 0, 1, 1], {}, 'auto', half)).not.toBe(queryCacheKey([0, 0, 1, 1], {}, 'auto'));
    expect(formatBucketTimeShort(Date.UTC(2024, 4, 6), 'day')).toBe('05-06');
    expect(formatBucketTimeShort(Date.UTC(2024, 4, 6), 'year')).toBe('2024');
  });
});
