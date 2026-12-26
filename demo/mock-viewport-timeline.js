/**
 * 视口时间轴演示数据源：10 万条确定性模拟记录。
 * 本文件为纯 JS 兼容写法，供示例源码内联展示（示例源码需自包含、可直接编辑重跑）。
 * 业务接入时实现同样的 query / fetchCandidates / fetchOptions 即可替换，SDK 不依赖本文件。
 */

let CACHE = null;

function randomSeed() {
  let s = 20261226;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function generateRecords(total) {
  const rand = randomSeed();
  const categories = ['A', 'B', 'C', 'D'];
  const sources = ['S1', 'S2', 'S3', 'S4', 'S5'];
  const start = Date.UTC(2016, 0, 1);
  const span = Date.UTC(2026, 11, 31) - start;
  const list = new Array(total);
  for (let i = 0; i < total; i += 1) {
    const lng = 73 + rand() * 62;
    const lat = 18 + rand() * 36;
    const time = start + Math.floor(rand() * span);
    list[i] = {
      time,
      id: 'REC-' + String(i).padStart(6, '0'),
      lng,
      lat,
      category: categories[Math.floor(rand() * categories.length)],
      source: sources[Math.floor(rand() * sources.length)],
      resolution: Math.round(rand() * 30 * 10) / 10,
      cloud: Math.round(rand() * 100),
      score: Math.round(rand() * 1000) / 10,
    };
  }
  return list;
}

function quantize(time, granularity) {
  const d = new Date(time);
  if (granularity === 'minute') d.setUTCSeconds(0, 0);
  else if (granularity === 'hour') d.setUTCMinutes(0, 0, 0);
  else if (granularity === 'day') d.setUTCHours(0, 0, 0, 0);
  else if (granularity === 'month') { d.setUTCDate(1); d.setUTCHours(0, 0, 0, 0); }
  else if (granularity === 'year') { d.setUTCMonth(0, 1); d.setUTCHours(0, 0, 0, 0); }
  return d.getTime();
}

const GRAIN_MS = {
  minute: 60000, hour: 3600000, day: 86400000,
  month: 30.4375 * 86400000, year: 365.25 * 86400000,
};

function pickGranularity(span, maxNodes) {
  const target = span / Math.max(1, maxNodes);
  for (const g of ['minute', 'hour', 'day', 'month', 'year']) {
    if (GRAIN_MS[g] >= target) return g;
  }
  return 'year';
}

function matchFilters(r, filters) {
  if (!filters) return true;
  if (filters.category && r.category !== filters.category) return false;
  if (filters.source && r.source !== filters.source) return false;
  if (Array.isArray(filters.resolution)) {
    const [lo, hi] = filters.resolution;
    if (r.resolution < lo || r.resolution > hi) return false;
  }
  if (Array.isArray(filters.date) && (filters.date[0] || filters.date[1])) {
    const day = new Date(r.time).toISOString().slice(0, 10);
    if (filters.date[0] && day < filters.date[0]) return false;
    if (filters.date[1] && day > filters.date[1]) return false;
  }
  if (filters.keyword && !r.id.includes(String(filters.keyword))) return false;
  return true;
}

function matchViewport(r, q) {
  const e = q.extent;
  if (r.lng < e[0] || r.lng > e[2] || r.lat < e[1] || r.lat > e[3]) return false;
  if (Array.isArray(q.timeRange) && (r.time < q.timeRange[0] || r.time > q.timeRange[1])) return false;
  return matchFilters(r, q.filters);
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
    const t = setTimeout(resolve, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
  });
}

export function createMockViewportProvider(total = 100000) {
  if (!CACHE) CACHE = generateRecords(100000);
  const records = total === 100000 ? CACHE : CACHE.slice(0, Math.min(total, CACHE.length));

  return {
    async query(q) {
      await delay(80, q.signal);
      const visible = records.filter((r) => matchViewport(r, q));
      if (!visible.length) return { buckets: [], total: 0, hasMore: false };
      let min = Infinity; let max = -Infinity;
      for (const r of visible) { if (r.time < min) min = r.time; if (r.time > max) max = r.time; }
      const gran = q.granularity === 'auto' ? pickGranularity(max - min, 2000) : q.granularity;
      const map = new Map();
      for (const r of visible) {
        const t = quantize(r.time, gran);
        const b = map.get(t);
        if (b) b.count += 1;
        else map.set(t, { key: gran + ':' + t, time: t, count: 1, representative: r });
      }
      const buckets = [...map.values()].sort((a, b) => a.time - b.time);
      const size = q.pageSize || 1000;
      const start = (Math.max(1, q.page) - 1) * size;
      return {
        buckets: buckets.slice(start, start + size),
        total: buckets.length,
        hasMore: start + size < buckets.length,
        minTime: min,
        maxTime: max,
      };
    },
    async fetchCandidates(bucketKey, q) {
      await delay(60, q.signal);
      const parts = String(bucketKey).split(':');
      const gran = parts[0];
      const t = Number(parts[1]);
      if (!GRAIN_MS[gran] || !Number.isFinite(t)) return [];
      const matched = records.filter((r) => quantize(r.time, gran) === t && matchViewport(r, q));
      return matched.slice(0, 8);
    },
    async fetchOptions(controlKey, q) {
      await delay(30, q.signal);
      if (controlKey !== 'source') return [];
      const seen = new Set();
      for (const r of records) {
        if (matchViewport(r, q)) seen.add(r.source);
      }
      return [...seen].sort().map((v) => ({ value: v, label: '来源 ' + v }));
    },
  };
}
