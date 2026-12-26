/** 视口驱动大数据量时间轴组件：密度概览 + 自适应缩放轨道，宿主为 MapPage，业务通过 ViewportDataProvider 注入 */

import '../../shell/viewport-timeline.css';

import type { EventHandler } from '../../types';
import type { Bounds } from '../../types/common';
import type { MapPage } from '../../types/map-page';
import type {
  BucketGranularity,
  FilterControlApi,
  FilterControlSpec,
  SelectOption,
  TimelineBucket,
  TimelineDatum,
  ViewportQuery,
  ViewportQueryResult,
  ViewportSelectEvent,
  ViewportTimelineEvent,
  ViewportTimelineHandle,
  ViewportTimelineOptions,
} from '../../types/viewport-timeline';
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
  isSignificantExtentChange,
  isVisible,
  LruCache,
  mergeBuckets,
  mergeDensityColumns,
  nextPlaybackIndex,
  normalizeTime,
  playbackDelay,
  queryCacheKey,
  stepIndex,
  timeRangeFromVisible,
  type TrackLayout,
} from '../../shared/viewport-timeline-core';

const FULL_NODE_WIDTH = 64;
const DEFAULT_ZOOM_LEVELS = [1, 2, 4, 8, 16, 32, 64, 128, 256];
let componentSeq = 0;

function formatTime(time: number, granularity: BucketGranularity, opts: ViewportTimelineOptions): string {
  return opts.timeFormat ? opts.timeFormat(time, granularity) : formatBucketTime(time, granularity);
}

function summarize(datum: TimelineDatum | null, maxKeys = 7): string {
  if (!datum) return '';
  const entries = Object.entries(datum).filter(([k]) => k !== 'time');
  const render = (kv: [string, unknown]) => {
    const text = typeof kv[1] === 'object' && kv[1] !== null ? JSON.stringify(kv[1]) : String(kv[1]);
    return `${kv[0]}: ${text.length > 200 ? `${text.slice(0, 200)}…` : text}`;
  };
  return entries.slice(0, maxKeys).map(render).join('  ·  ');
}

function cssVar(el: HTMLElement, name: string, fallback: string): string {
  const value = getComputedStyle(el).getPropertyValue(name).trim();
  return value || fallback;
}

export function createViewportTimeline(
  page: MapPage,
  opts: ViewportTimelineOptions,
): ViewportTimelineHandle {
  const id = `wgs-vtl-${++componentSeq}`;
  const listeners = new Map<ViewportTimelineEvent, Set<EventHandler>>();
  const emit = (event: ViewportTimelineEvent, payload?: unknown) => {
    listeners.get(event)?.forEach((cb) => cb(payload));
  };

  const domAbort = new AbortController();
  const signal = domAbort.signal;
  const playbackCfg = {
    enabled: opts.playback?.enabled ?? true,
    intervalMs: opts.playback?.intervalMs ?? 300,
    speed: opts.playback?.speed ?? 1,
    loop: opts.playback?.loop ?? false,
    mode: opts.playback?.mode ?? 'node',
  };
  const changeCfg = {
    centerRatio: opts.significantChange?.centerRatio ?? 0.3,
    sizeRatio: opts.significantChange?.sizeRatio ?? 0.4,
    debounceMs: opts.significantChange?.debounceMs ?? 300,
    zoomGranularityStep: opts.significantChange?.zoomGranularityStep ?? true,
  };
  const maxNodes = opts.maxNodes ?? 2000;
  const pageSize = opts.pageSize ?? 1000;
  const layout = opts.layout ?? 'uniform';
  const zoomLevels = [...(opts.zoomLevels ?? DEFAULT_ZOOM_LEVELS)].sort((a, b) => a - b);
  const minColumnWidth = opts.minColumnWidth ?? 6;
  const cache = new LruCache<string, TimelineBucket[]>(32);
  const optionCache = new Map<string, readonly SelectOption[]>();

  const state = {
    buckets: [] as TimelineBucket[],
    overviewBuckets: [] as TimelineBucket[],
    currentIndex: -1,
    currentEvent: null as ViewportSelectEvent | null,
    filters: {} as Record<string, unknown>,
    granularity: opts.bucketGranularity ?? 'auto',
    extent: null as Bounds | null,
    zoom: 0,
    pageNo: 1,
    hasMore: false,
    visible: true,
    playing: false,
    destroyed: false,
    loading: false,
    timelineZoom: 1,
    focusRange: null as [number, number] | null,
    filtersCollapsed: opts.filtersCollapsed ?? true,
    infoExpanded: false,
  };

  let reqAbort: AbortController | null = null;
  let moreAbort: AbortController | null = null;
  let loadSeq = 0;
  let moreSeq = 0;
  let activeLoad = 0;
  let activeMore = 0;
  let candSeq = 0;
  let playTimer = 0;
  let debounceTimer = 0;
  let nodesRaf = 0;
  let resizeObserver: ResizeObserver | null = null;
  let trackInfo: TrackLayout = computeTrackLayout([], layout, 800, 1);

  for (const spec of opts.filters ?? []) {
    if (spec.kind !== 'custom' && 'defaultValue' in spec && spec.defaultValue !== undefined) {
      state.filters[spec.key] = spec.defaultValue;
    }
  }

  // ---------- DOM 结构 ----------
  const root = document.createElement('div');
  root.className = 'wgs-vtl';
  root.dataset.vtlId = id;

  const filterBar = document.createElement('div');
  filterBar.className = 'wgs-vtl-filters';
  const filterFields = document.createElement('div');
  filterFields.className = 'wgs-vtl-fields';
  const filterToggle = document.createElement('button');
  filterToggle.type = 'button';
  filterToggle.className = 'wgs-vtl-toggle';
  filterToggle.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h12l-4.5 5.2V13l-3 1.5V8.2L2 3z"/></svg><span class="wgs-vtl-toggle-badge" hidden></span>';
  const filterBadge = filterToggle.querySelector<HTMLElement>('.wgs-vtl-toggle-badge')!;
  filterBar.append(filterToggle, filterFields);

  const actionBar = document.createElement('div');
  actionBar.className = 'wgs-vtl-bar';

  const stage = document.createElement('div');
  stage.className = 'wgs-vtl-stage';
  const densityCanvas = document.createElement('canvas');
  densityCanvas.className = 'wgs-vtl-density';
  const viewport = document.createElement('div');
  viewport.className = 'wgs-vtl-viewport';
  const track = document.createElement('div');
  track.className = 'wgs-vtl-track';
  const nodesLayer = document.createElement('div');
  nodesLayer.className = 'wgs-vtl-nodes';
  const cursor = document.createElement('div');
  cursor.className = 'wgs-vtl-cursor';
  cursor.dataset.role = 'cursor';
  const emptyEl = document.createElement('div');
  emptyEl.className = 'wgs-vtl-empty';
  emptyEl.textContent = '当前地图可视范围内暂无数据';
  track.append(nodesLayer, cursor, emptyEl);
  viewport.appendChild(track);
  const tipEl = document.createElement('div');
  tipEl.className = 'wgs-vtl-tip';
  tipEl.hidden = true;
  stage.append(densityCanvas, viewport, tipEl);

  const overview = document.createElement('div');
  overview.className = 'wgs-vtl-overview';
  const overviewCanvas = document.createElement('canvas');
  overviewCanvas.className = 'wgs-vtl-overview-canvas';
  const overviewWindow = document.createElement('div');
  overviewWindow.className = 'wgs-vtl-overview-window';
  const overviewLabel = document.createElement('span');
  overviewLabel.className = 'wgs-vtl-overview-label';
  overviewLabel.textContent = '全量分布 · 框选聚焦';
  overview.append(overviewCanvas, overviewWindow, overviewLabel);

  const infoEl = document.createElement('div');
  infoEl.className = 'wgs-vtl-info';
  infoEl.title = '点击展开/收起完整属性';

  root.append(actionBar, filterBar, stage, overview, infoEl);
  (opts.container ?? page.shell.element).appendChild(root);

  function makeButton(text: string, title: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wgs-vtl-btn';
    btn.textContent = text;
    btn.title = title;
    btn.addEventListener('click', onClick, { signal });
    return btn;
  }

  const prevBtn = makeButton('◀', '上一个节点', () => step(-1));
  const playBtn = makeButton(playbackCfg.enabled ? '▶' : '▶', '播放 / 暂停', () => {
    if (state.playing) pause(); else play();
  });
  const nextBtn = makeButton('▶', '下一个节点', () => step(1));
  const zoomOutBtn = makeButton('－', '缩小时间轴', () => setZoom(state.timelineZoom / 2));
  const zoomInBtn = makeButton('＋', '放大时间轴', () => setZoom(state.timelineZoom * 2));
  const fitBtn = makeButton('适配', '适配全量时间范围', () => {
    state.focusRange = null;
    setZoom(1);
    void load(true);
  });
  const moreBtn = makeButton('加载更多', '追加下一页数据', () => { void loadMore(); });
  moreBtn.hidden = true;
  const spinner = document.createElement('span');
  spinner.className = 'wgs-vtl-spin';
  spinner.hidden = true;
  const statEl = document.createElement('span');
  statEl.className = 'wgs-vtl-stat';
  actionBar.append(prevBtn, playBtn, nextBtn, zoomOutBtn, zoomInBtn, fitBtn, moreBtn, spinner, statEl);
  if (!playbackCfg.enabled) playBtn.disabled = true;

  function setLoading(loading: boolean): void {
    state.loading = loading;
    spinner.hidden = !loading;
  }

  function syncLoading(): void {
    setLoading(activeLoad > 0 || activeMore > 0);
  }

  function updateStat(): void {
    const gran = state.granularity === 'auto' ? '自适应' : state.granularity;
    const count = state.buckets.length;
    const active = state.currentIndex >= 0 ? ` · 选中 ${state.currentIndex + 1}/${count}` : '';
    const zoomText = state.timelineZoom > 1 ? ` · ${state.timelineZoom}×` : '';
    const focusText = state.focusRange ? ' · 已聚焦' : '';
    statEl.textContent = `${count} 个时间节点 · ${gran}${zoomText}${focusText}${active}`;
    moreBtn.hidden = !state.hasMore;
    prevBtn.disabled = state.currentIndex <= 0;
    nextBtn.disabled = state.currentIndex < 0 || state.currentIndex >= state.buckets.length - 1;
    playBtn.dataset.on = state.playing ? '1' : '';
    zoomOutBtn.disabled = state.timelineZoom <= zoomLevels[0];
    zoomInBtn.disabled = state.timelineZoom >= zoomLevels[zoomLevels.length - 1];
    fitBtn.disabled = state.timelineZoom === 1 && !state.focusRange;
  }

  // ---------- 注册式检索控件 ----------
  function makeFilterApi(spec: FilterControlSpec, host: HTMLElement): FilterControlApi {
    return {
      getValue: () => state.filters[spec.key],
      setValue: (v: unknown) => {
        if (v === undefined || v === null || v === '') delete state.filters[spec.key];
        else state.filters[spec.key] = v;
        void host;
        syncFilterCollapse();
      },
      notify: () => { void load(true); },
    };
  }

  function syncFilterCollapse(): void {
    const n = (opts.filters ?? []).length;
    filterBar.hidden = n === 0;
    filterToggle.hidden = n === 0;
    filterToggle.title = `检索条件 (${n})`;
    filterToggle.setAttribute('aria-label', `检索条件 (${n})`);
    filterToggle.dataset.open = state.filtersCollapsed ? '' : '1';
    filterBar.dataset.open = state.filtersCollapsed ? '' : '1';
    const active = Object.keys(state.filters).length;
    filterBadge.hidden = active === 0;
    filterBadge.textContent = String(active);
    filterFields.hidden = state.filtersCollapsed;
  }

  function buildFilterControls(): void {
    filterToggle.addEventListener('click', () => {
      state.filtersCollapsed = !state.filtersCollapsed;
      syncFilterCollapse();
    }, { signal });
    for (const spec of opts.filters ?? []) {
      const field = document.createElement('div');
      field.className = 'wgs-vtl-field';
      const label = document.createElement('label');
      label.textContent = spec.label;
      field.appendChild(label);
      const api = makeFilterApi(spec, field);

      if (spec.kind === 'select' || spec.kind === 'multiSelect') {
        const sel = document.createElement('select');
        if (spec.kind === 'multiSelect') sel.multiple = true;
        sel.size = spec.kind === 'multiSelect' ? 2 : 1;
        const initial = spec.kind === 'select' ? '' : null;
        const current = state.filters[spec.key];
        const renderOptions = (list: readonly SelectOption[]) => {
          sel.innerHTML = '';
          if (spec.kind === 'select') sel.append(new Option('全部', ''));
          for (const item of list) {
            const o = new Option(item.label, String(item.value));
            o.disabled = Boolean(item.disabled);
            sel.append(o);
          }
          if (current !== undefined) sel.value = String(current);
        };
        if (spec.dynamic || !spec.options) {
          void loadDynamicOptions(spec.key, renderOptions);
        } else {
          renderOptions(spec.options);
        }
        sel.addEventListener('change', () => {
          const values = spec.kind === 'select'
            ? sel.value
            : [...sel.selectedOptions].map((o) => o.value);
          api.setValue(values || initial || undefined);
          api.notify();
        }, { signal });
        field.appendChild(sel);
      } else if (spec.kind === 'range') {
        const min = document.createElement('input');
        min.type = 'number'; min.min = String(spec.min); min.max = String(spec.max);
        min.step = String(spec.step ?? 1); min.value = String(spec.min); min.title = '最小值';
        const max = document.createElement('input');
        max.type = 'number'; max.min = String(spec.min); max.max = String(spec.max);
        max.step = String(spec.step ?? 1); max.value = String(spec.max); max.title = '最大值';
        const val = document.createElement('span');
        val.className = 'wgs-vtl-range-val';
        const sync = () => {
          const lo = Number(min.value); const hi = Number(max.value);
          val.textContent = `${lo}~${hi}${spec.suffix ?? ''}`;
          api.setValue([lo, hi]);
        };
        const onInput = () => { sync(); api.notify(); };
        min.addEventListener('change', onInput, { signal });
        max.addEventListener('change', onInput, { signal });
        if (Array.isArray(state.filters[spec.key])) {
          const [lo, hi] = state.filters[spec.key] as [number, number];
          min.value = String(lo); max.value = String(hi);
        }
        sync();
        field.append(min, max, val);
      } else if (spec.kind === 'dateRange') {
        const from = document.createElement('input'); from.type = 'date';
        const to = document.createElement('input'); to.type = 'date';
        const onInput = () => {
          if (from.value || to.value) api.setValue([from.value, to.value]);
          else api.setValue(undefined);
          api.notify();
        };
        from.addEventListener('change', onInput, { signal });
        to.addEventListener('change', onInput, { signal });
        if (Array.isArray(state.filters[spec.key])) {
          const [a, b] = state.filters[spec.key] as [string, string];
          from.value = a ?? ''; to.value = b ?? '';
        }
        field.append(from, to);
      } else if (spec.kind === 'text') {
        const input = document.createElement('input');
        input.type = 'text';
        input.placeholder = spec.placeholder ?? '';
        let timer = 0;
        input.addEventListener('input', () => {
          clearTimeout(timer);
          timer = window.setTimeout(() => { api.setValue(input.value || undefined); api.notify(); }, 300);
        }, { signal });
        field.appendChild(input);
      } else if (spec.kind === 'switch') {
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = Boolean(state.filters[spec.key]);
        input.addEventListener('change', () => { api.setValue(input.checked); api.notify(); }, { signal });
        field.appendChild(input);
      } else if (spec.kind === 'custom') {
        spec.mount(field, api);
      }
      filterFields.appendChild(field);
    }
    syncFilterCollapse();
  }

  async function loadDynamicOptions(
    controlKey: string,
    onLoad: (options: readonly SelectOption[]) => void,
  ): Promise<void> {
    if (!opts.provider.fetchOptions) { onLoad([]); return; }
    const key = `${controlKey}|${queryCacheKey(state.extent ?? page.map.getBounds(), state.filters, state.granularity)}`;
    const cached = optionCache.get(key);
    if (cached) { onLoad(cached); return; }
    const c = new AbortController();
    try {
      const q = buildQuery(1, c.signal);
      const list = await opts.provider.fetchOptions(controlKey, q);
      if (state.destroyed) return;
      optionCache.set(key, list);
      onLoad(list);
    } catch {
      if (!state.destroyed) onLoad([]);
    }
  }

  buildFilterControls();

  // ---------- 画布绘制 ----------
  function setupCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D | null {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return ctx;
  }

  function drawDensity(): void {
    const vw = viewport.clientWidth || 800;
    const vh = stage.clientHeight || 54;
    if (trackInfo.mode !== 'bar' || !state.buckets.length) {
      densityCanvas.style.display = 'none';
      return;
    }
    densityCanvas.style.display = 'block';
    const ctx = setupCanvas(densityCanvas, vw, vh);
    if (!ctx) return;
    const accent = cssVar(root, '--wgs-accent', '#2563eb');
    const cols = mergeDensityColumns(state.buckets, trackInfo, viewport.scrollLeft, vw, minColumnWidth);
    const barMax = vh - 12;
    ctx.fillStyle = accent;
    for (const col of cols) {
      const x = col.left - viewport.scrollLeft;
      const w = Math.max(1, col.width - 0.5);
      const h = col.height * barMax;
      const active = state.currentIndex >= col.start && state.currentIndex < col.end;
      ctx.globalAlpha = active ? 1 : 0.42;
      ctx.fillRect(x, vh - 3 - h, w, h);
    }
    ctx.globalAlpha = 1;
  }

  function drawOverview(): void {
    const w = overview.clientWidth || 800;
    const h = overview.clientHeight || 30;
    const ctx = setupCanvas(overviewCanvas, w, h);
    if (!ctx) return;
    const buckets = state.overviewBuckets.length ? state.overviewBuckets : state.buckets;
    const accent = cssVar(root, '--wgs-accent', '#2563eb');
    if (!buckets.length) {
      overviewWindow.style.display = 'none';
      return;
    }
    const min = buckets[0].time;
    const max = buckets[buckets.length - 1].time;
    const span = Math.max(1, max - min);
    const colW = Math.max(1, w / Math.min(buckets.length, w));
    let maxCount = 1;
    for (const b of buckets) if (b.count > maxCount) maxCount = b.count;
    const barMax = h - 8;
    const groups = new Map<number, number>();
    for (const b of buckets) {
      const x = Math.min(w - 1, Math.floor(((b.time - min) / span) * w));
      const col = Math.floor(x / colW);
      groups.set(col, Math.max(groups.get(col) ?? 0, b.count));
    }
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.28;
    for (const [col, count] of groups) {
      const barH = Math.max(2, Math.sqrt(count / maxCount) * barMax);
      ctx.fillRect(col * colW, h - barH, Math.max(1, colW - 0.5), barH);
    }
    ctx.globalAlpha = 1;
    // 当前可视/聚焦窗口高亮；适配全量时不显示全宽框，避免盖住密度分布
    const vw = viewport.clientWidth || 800;
    let windowRange: [number, number] | null = state.focusRange;
    if (!windowRange && state.timelineZoom > 1) {
      windowRange = timeRangeFromVisible(state.buckets, trackInfo, viewport.scrollLeft, viewport.scrollLeft + vw);
    }
    if (windowRange) {
      const src = state.overviewBuckets.length ? state.overviewBuckets : state.buckets;
      const srcMin = src[0]?.time ?? min;
      const srcMax = src[src.length - 1]?.time ?? max;
      const srcSpan = Math.max(1, srcMax - srcMin);
      const left = Math.max(0, Math.min(w, ((windowRange[0] - srcMin) / srcSpan) * w));
      const right = Math.max(left, Math.min(w, ((windowRange[1] - srcMin) / srcSpan) * w));
      overviewWindow.style.display = 'block';
      overviewWindow.style.left = `${left}px`;
      overviewWindow.style.width = `${Math.max(4, right - left)}px`;
      overviewWindow.style.borderColor = accent;
    } else {
      overviewWindow.style.display = 'none';
    }
    overviewLabel.textContent = state.focusRange
      ? `聚焦 ${formatBucketTime(state.focusRange[0], 'day')} ~ ${formatBucketTime(state.focusRange[1], 'day')}`
      : `全量分布 · ${buckets.length} 个时间节点`;
  }

  // ---------- 渲染 ----------
  function renderNodes(): void {
    const vw = viewport.clientWidth || 800;
    trackInfo = computeTrackLayout(state.buckets, layout, vw, state.timelineZoom, { fullNodeWidth: FULL_NODE_WIDTH });
    track.style.width = `${trackInfo.trackWidth}px`;
    nodesLayer.replaceChildren();
    emptyEl.hidden = state.buckets.length > 0;
    const gran = state.granularity === 'auto' ? 'day' : state.granularity;

    if (trackInfo.mode === 'bar') {
      const cols = mergeDensityColumns(state.buckets, trackInfo, viewport.scrollLeft, vw, minColumnWidth);
      for (const col of cols) {
        const b = state.buckets[col.peakIndex];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wgs-vtl-node';
        btn.dataset.index = String(col.peakIndex);
        btn.dataset.bar = '1';
        btn.style.left = `${col.left}px`;
        btn.style.width = `${col.width}px`;
        btn.title = `${formatTime(b.time, gran, opts)} · ${col.total} 条（含 ${col.end - col.start} 个时间桶）`;
        if (state.currentIndex >= col.start && state.currentIndex < col.end) btn.dataset.active = '1';
        nodesLayer.appendChild(btn);
      }
    } else {
      const range = findVisibleRange(trackInfo.positions, viewport.scrollLeft, viewport.scrollLeft + vw, FULL_NODE_WIDTH * 3);
      for (let i = range.start; i < range.end; i += 1) {
        const b = state.buckets[i];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wgs-vtl-node';
        btn.style.left = `${trackInfo.positions[i]}px`;
        btn.style.width = `${trackInfo.nodeWidth}px`;
        btn.dataset.index = String(i);
        if (i === state.currentIndex) btn.dataset.active = '1';
        const labelText = b.label ?? (trackInfo.mode === 'full'
          ? formatTime(b.time, gran, opts)
          : formatBucketTimeShort(b.time, gran));
        btn.title = `${b.label ?? formatTime(b.time, gran, opts)} · ${b.count} 条`;
        const tick = document.createElement('span');
        tick.className = 'wgs-vtl-tick';
        const label = document.createElement('span');
        label.className = 'wgs-vtl-label';
        label.textContent = labelText;
        const count = document.createElement('span');
        count.className = 'wgs-vtl-count';
        count.textContent = String(b.count);
        btn.append(tick, label, count);
        nodesLayer.appendChild(btn);
      }
    }

    if (state.currentIndex >= 0 && trackInfo.positions[state.currentIndex] !== undefined) {
      cursor.hidden = false;
      cursor.style.left = `${trackInfo.positions[state.currentIndex] + trackInfo.nodeWidth / 2}px`;
    } else {
      cursor.hidden = true;
    }
    drawDensity();
    drawOverview();
    updateStat();
  }

  function renderInfo(): void {
    const e = state.currentEvent;
    if (!e) { infoEl.textContent = ''; infoEl.dataset.expanded = ''; return; }
    const label = e.bucket?.label ?? formatTime(e.time, state.granularity === 'auto' ? 'day' : state.granularity, opts);
    const cand = e.candidates.length ? ` · 候选 ${e.candidates.length} 条` : '';
    const head = `${label} · ${e.bucket?.count ?? 0} 条${cand}`;
    const entries = Object.entries(e.datum ?? {}).filter(([k]) => k !== 'time');
    const summary = state.infoExpanded
      ? entries.map(([k, v]) => {
        const text = typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v);
        return `${k}: ${text.length > 200 ? `${text.slice(0, 200)}…` : text}`;
      }).join('  ·  ')
      : summarize(e.datum);
    infoEl.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = head;
    infoEl.append(b);
    if (summary) infoEl.appendChild(document.createTextNode(`\n${summary}`));
    infoEl.dataset.expanded = state.infoExpanded ? '1' : '';
  }

  function ensureVisible(index: number): void {
    const pos = trackInfo.positions[index];
    if (pos === undefined) return;
    const left = viewport.scrollLeft;
    const width = viewport.clientWidth || 800;
    if (pos < left + 8 || pos + trackInfo.nodeWidth > left + width - 8) {
      viewport.scrollLeft = Math.max(0, pos - width / 2 + trackInfo.nodeWidth / 2);
    }
  }

  function scheduleRenderNodes(): void {
    if (nodesRaf) return;
    nodesRaf = window.requestAnimationFrame(() => {
      nodesRaf = 0;
      if (!state.destroyed) renderNodes();
    });
  }

  viewport.addEventListener('scroll', scheduleRenderNodes, { signal });
  viewport.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      viewport.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, { signal, passive: false });
  nodesLayer.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('.wgs-vtl-node');
    if (!btn) return;
    const idx = Number(btn.dataset.index);
    if (Number.isInteger(idx)) selectNode(idx);
  }, { signal });
  nodesLayer.addEventListener('mousemove', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('.wgs-vtl-node');
    if (!btn || btn.dataset.bar !== '1') { tipEl.hidden = true; return; }
    const idx = Number(btn.dataset.index);
    const b = state.buckets[idx];
    if (!b) return;
    const gran = state.granularity === 'auto' ? 'day' : state.granularity;
    tipEl.textContent = `${formatTime(b.time, gran, opts)} · ${b.count} 条`;
    tipEl.hidden = false;
    const rect = stage.getBoundingClientRect();
    tipEl.style.left = `${Math.min(rect.width - 140, Math.max(4, e.clientX - rect.left + 10))}px`;
  }, { signal });
  nodesLayer.addEventListener('mouseleave', () => { tipEl.hidden = true; }, { signal });
  infoEl.addEventListener('click', () => {
    state.infoExpanded = !state.infoExpanded;
    renderInfo();
  }, { signal });

  // ---------- 缩放与概览框选 ----------
  function snapZoom(value: number): number {
    let best = zoomLevels[0];
    let dist = Infinity;
    for (const z of zoomLevels) {
      const d = Math.abs(z - value);
      if (d < dist) { dist = d; best = z; }
    }
    return best;
  }

  function setZoom(value: number): void {
    const next = snapZoom(value);
    if (next === state.timelineZoom) return;
    const prev = state.currentIndex >= 0 ? state.buckets[state.currentIndex]?.time : null;
    state.timelineZoom = next;
    // 先按旧布局定位选中索引，再重算新布局
    renderNodes();
    if (prev !== null) {
      const idx = state.buckets.findIndex((b) => b.time === prev);
      if (idx >= 0) {
        state.currentIndex = idx;
        ensureVisible(idx);
      }
    }
    renderNodes();
  }

  function setTimeRange(range: readonly [number, number] | null): void {
    state.focusRange = range ? [range[0], range[1]] : null;
    if (state.focusRange) {
      const buckets = state.overviewBuckets.length ? state.overviewBuckets : state.buckets;
      const count = buckets.filter((b) => b.time >= state.focusRange![0] && b.time <= state.focusRange![1]).length;
      const vw = viewport.clientWidth || 800;
      const needed = (count * FULL_NODE_WIDTH) / vw;
      setZoom(snapZoom(Math.max(1, needed)));
    } else {
      setZoom(1);
    }
    void load(true);
  }

  let overviewDrag: { startX: number; currentX: number } | null = null;
  function overviewTimeAt(x: number): number {
    const buckets = state.overviewBuckets.length ? state.overviewBuckets : state.buckets;
    if (!buckets.length) return 0;
    const w = overview.clientWidth || 800;
    const min = buckets[0].time;
    const max = buckets[buckets.length - 1].time;
    return min + ((max - min) * Math.max(0, Math.min(w, x))) / w;
  }
  overview.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const rect = overview.getBoundingClientRect();
    overviewDrag = { startX: e.clientX - rect.left, currentX: e.clientX - rect.left };
    overview.dataset.dragging = '1';
  }, { signal });
  window.addEventListener('mousemove', (e) => {
    if (!overviewDrag) return;
    const rect = overview.getBoundingClientRect();
    overviewDrag.currentX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const lo = Math.min(overviewDrag.startX, overviewDrag.currentX);
    const hi = Math.max(overviewDrag.startX, overviewDrag.currentX);
    overviewWindow.style.display = 'block';
    overviewWindow.style.left = `${lo}px`;
    overviewWindow.style.width = `${Math.max(4, hi - lo)}px`;
  }, { signal });
  window.addEventListener('mouseup', () => {
    if (!overviewDrag) return;
    const d = overviewDrag;
    overviewDrag = null;
    delete overview.dataset.dragging;
    if (Math.abs(d.currentX - d.startX) > 6) {
      const t0 = overviewTimeAt(Math.min(d.startX, d.currentX));
      const t1 = overviewTimeAt(Math.max(d.startX, d.currentX));
      if (t1 > t0) setTimeRange([t0, t1]);
    } else {
      const t = overviewTimeAt(d.currentX);
      const idx = findNearestIndex(state.buckets.map((b) => b.time), t);
      if (idx >= 0) {
        selectNode(idx);
        ensureVisible(idx);
        renderNodes();
      }
    }
  }, { signal });
  overview.addEventListener('dblclick', () => setTimeRange(null), { signal });

  // ---------- 轨道拖拽 ----------
  let drag: { mode: 'cursor' | 'scroll'; startX: number; startScroll: number; moved: boolean; index: number } | null = null;
  viewport.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const onNode = Boolean((e.target as HTMLElement).closest('.wgs-vtl-node, .wgs-vtl-cursor'));
    drag = {
      mode: onNode ? 'cursor' : 'scroll',
      startX: e.clientX,
      startScroll: viewport.scrollLeft,
      moved: false,
      index: state.currentIndex,
    };
    viewport.dataset.dragging = '1';
  }, { signal });

  const onDragMove = (e: MouseEvent) => {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 3) drag.moved = true;
    if (drag.mode === 'scroll') {
      viewport.scrollLeft = drag.startScroll - dx;
      return;
    }
    const rect = viewport.getBoundingClientRect();
    const x = e.clientX - rect.left + viewport.scrollLeft - trackInfo.nodeWidth / 2;
    const best = findNearestIndex(trackInfo.positions, x);
    if (best < 0) return;
    drag.index = best;
    state.currentIndex = best;
    const b = state.buckets[best];
    if (b) {
      cursor.hidden = false;
      cursor.style.left = `${trackInfo.positions[best] + trackInfo.nodeWidth / 2}px`;
      nodesLayer.querySelectorAll<HTMLElement>('.wgs-vtl-node').forEach((el) => {
        el.dataset.active = Number(el.dataset.index) === best ? '1' : '';
      });
      statEl.textContent = `${state.buckets.length} 个时间节点 · 预览 ${b.label ?? formatTime(b.time, 'day', opts)}`;
    }
  };
  const onDragEnd = () => {
    if (!drag) return;
    const finished = drag;
    drag = null;
    delete viewport.dataset.dragging;
    if (finished.moved && finished.mode === 'cursor') selectNode(finished.index);
  };
  window.addEventListener('mousemove', onDragMove, { signal });
  window.addEventListener('mouseup', onDragEnd, { signal });

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => scheduleRenderNodes());
    resizeObserver.observe(viewport);
    resizeObserver.observe(overview);
  }

  // ---------- 数据加载 ----------
  function buildQuery(pageNo: number, abortSignal: AbortSignal): ViewportQuery {
    const extent = state.extent ?? page.map.getBounds();
    return {
      extent: expandExtent(extent, opts.paddingRatio ?? 0.1),
      zoom: state.zoom,
      granularity: state.granularity,
      filters: { ...state.filters },
      timeRange: state.focusRange ? [...state.focusRange] : undefined,
      page: pageNo,
      pageSize,
      signal: abortSignal,
    };
  }

  function resolveGranularity(result: ViewportQueryResult): BucketGranularity {
    if (state.granularity !== 'auto') return state.granularity;
    const items = result.items ?? [];
    const buckets = result.buckets ?? [];
    const min = result.minTime ?? (items.length ? normalizeTime(items[0].time) : buckets.length ? buckets[0].time : NaN);
    const max = result.maxTime ?? (items.length ? normalizeTime(items[items.length - 1].time) : buckets.length ? buckets[buckets.length - 1].time : NaN);
    return chooseGranularity(Number.isFinite(min) && Number.isFinite(max) ? max - min : 0, maxNodes);
  }

  function applyBuckets(result: ViewportQueryResult, hasTimeRange: boolean): void {
    let gran = resolveGranularity(result);
    let buckets: TimelineBucket[];
    if (result.buckets?.length) {
      buckets = mergeBuckets([], result.buckets);
    } else {
      buckets = bucketizeItems(result.items ?? [], gran);
    }
    if (buckets.length > maxNodes && buckets.length > 1) {
      const span = buckets[buckets.length - 1].time - buckets[0].time;
      gran = chooseGranularity(span, maxNodes, 'auto');
      buckets = coarsenBuckets(buckets, gran);
    }
    state.granularity = gran;
    state.buckets = buckets;
    if (!hasTimeRange) state.overviewBuckets = buckets;
    state.hasMore = Boolean(result.hasMore);
    emit('data', { buckets, extent: state.extent, filters: { ...state.filters } });
    opts.onDataChange?.({ buckets, extent: state.extent ?? page.map.getBounds(), filters: { ...state.filters } });
  }

  async function loadCandidates(bucketKey: string, event: ViewportSelectEvent): Promise<void> {
    if (!opts.provider.fetchCandidates || state.destroyed) return;
    const seq = ++candSeq;
    const c = new AbortController();
    try {
      const list = await opts.provider.fetchCandidates(bucketKey, buildQuery(1, c.signal));
      if (state.destroyed || seq !== candSeq || state.currentEvent !== event) return;
      event.candidates = list;
      emit('candidates', event);
      opts.onCandidates?.(event);
      renderInfo();
    } catch {
      // 候选详情加载失败不影响时间轴主流程
    }
  }

  function selectNode(index: number, fetchCandidates = true): boolean {
    if (index < 0 || index >= state.buckets.length) return false;
    state.currentIndex = index;
    const b = state.buckets[index];
    const datum = b.representative ?? null;
    const event: ViewportSelectEvent = {
      time: b.time,
      rawTime: datum?.time ?? b.time,
      bucket: b,
      datum,
      candidates: [],
      extent: state.extent ?? page.map.getBounds(),
      filters: { ...state.filters },
    };
    state.currentEvent = event;
    ensureVisible(index);
    renderNodes();
    renderInfo();
    emit('select', event);
    opts.onSelect?.(event);
    if (fetchCandidates && !state.playing) void loadCandidates(b.key, event);
    return true;
  }

  function restoreOrSelect(prevTime: number | null): void {
    if (!state.buckets.length) {
      state.currentIndex = -1;
      state.currentEvent = null;
      return;
    }
    const idx = prevTime !== null ? state.buckets.findIndex((b) => b.time === prevTime) : -1;
    selectNode(idx >= 0 ? idx : state.buckets.length - 1);
  }

  async function load(force = false): Promise<void> {
    if (state.destroyed) return;
    const extent = page.map.getBounds();
    const zoom = page.map.getViewState().zoom;
    const visible = isVisible(zoom, extent, { minZoom: opts.minZoom, viewBounds: opts.viewBounds });
    if (!visible) {
      moreAbort?.abort();
      moreAbort = null;
      moreSeq += 1;
      reqAbort?.abort();
      state.visible = false;
      state.buckets = [];
      state.currentIndex = -1;
      state.currentEvent = null;
      root.hidden = true;
      emit('visibility', false);
      renderNodes();
      renderInfo();
      return;
    }
    if (!state.visible) {
      state.visible = true;
      root.hidden = false;
      emit('visibility', true);
    }
    const previousExtent = state.extent;
    const previousZoom = state.zoom;
    state.extent = extent;
    state.zoom = zoom;
    if (!force && !isSignificantExtentChange(
      previousExtent, extent, previousZoom, zoom, changeCfg,
    )) return;

    const key = queryCacheKey(extent, state.filters, state.granularity, state.focusRange);
    const prevTime = state.currentIndex >= 0 ? state.buckets[state.currentIndex]?.time ?? null : null;
    // 视口重载会作废旧的分页请求，并释放其 loading 标记
    moreAbort?.abort();
    moreAbort = null;
    moreSeq += 1;
    const cached = cache.get(key);
    if (cached) {
      reqAbort?.abort();
      state.buckets = cached;
      if (!state.focusRange) state.overviewBuckets = cached;
      state.hasMore = false;
      state.pageNo = 1;
      restoreOrSelect(prevTime);
      renderNodes();
      return;
    }

    const seq = ++loadSeq;
    reqAbort?.abort();
    const c = new AbortController();
    reqAbort = c;
    activeLoad += 1;
    syncLoading();
    try {
      const q = buildQuery(1, c.signal);
      const result = await opts.provider.query(q);
      if (state.destroyed || seq !== loadSeq) return;
      applyBuckets(result, Boolean(q.timeRange));
      cache.set(key, state.buckets);
      state.pageNo = 1;
      restoreOrSelect(prevTime);
      renderNodes();
    } catch (err) {
      if (state.destroyed || seq !== loadSeq || c.signal.aborted) return;
      const error = err instanceof Error ? err : new Error(String(err));
      emit('error', error);
      opts.onError?.(error);
    } finally {
      activeLoad -= 1;
      syncLoading();
    }
  }

  async function loadMore(): Promise<void> {
    if (state.destroyed || !state.hasMore || state.loading) return;
    const seq = ++moreSeq;
    const pageNo = state.pageNo + 1;
    const c = new AbortController();
    moreAbort = c;
    activeMore += 1;
    syncLoading();
    try {
      const q = buildQuery(pageNo, c.signal);
      const result = await opts.provider.query(q);
      if (state.destroyed || seq !== moreSeq) return;
      state.buckets = mergeBuckets(state.buckets, result.buckets ?? bucketizeItems(result.items ?? [], state.granularity === 'auto' ? 'day' : state.granularity));
      if (!q.timeRange) state.overviewBuckets = state.buckets;
      state.hasMore = Boolean(result.hasMore);
      state.pageNo = pageNo;
      cache.set(queryCacheKey(state.extent ?? page.map.getBounds(), state.filters, state.granularity, state.focusRange), state.buckets);
      renderNodes();
    } catch (err) {
      if (state.destroyed || seq !== moreSeq || c.signal.aborted) return;
      const error = err instanceof Error ? err : new Error(String(err));
      emit('error', error);
      opts.onError?.(error);
    } finally {
      activeMore -= 1;
      syncLoading();
    }
  }

  function onMapMove(): void {
    if (state.destroyed) return;
    clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => { void load(false); }, changeCfg.debounceMs);
  }

  page.on('moveend', onMapMove);

  // ---------- 播放 ----------
  function tickPlay(): void {
    if (!state.playing || state.destroyed) return;
    const next = nextPlaybackIndex(state.currentIndex, state.buckets.length, playbackCfg.loop);
    if (next < 0) { pause(); return; }
    selectNode(next, false);
    playTimer = window.setTimeout(tickPlay, playbackDelay(playbackCfg.intervalMs, playbackCfg.speed));
  }

  function play(): void {
    if (!playbackCfg.enabled || state.destroyed || state.playing || !state.buckets.length) return;
    if (state.currentIndex >= state.buckets.length - 1 && !playbackCfg.loop) state.currentIndex = -1;
    state.playing = true;
    updateStat();
    emit('play', true);
    tickPlay();
  }

  function pause(): void {
    if (!state.playing) return;
    state.playing = false;
    clearTimeout(playTimer);
    updateStat();
    emit('play', false);
    if (state.currentEvent) void loadCandidates(state.buckets[state.currentIndex]?.key ?? '', state.currentEvent);
  }

  function stop(): void {
    pause();
    state.currentIndex = -1;
    state.currentEvent = null;
    renderNodes();
    renderInfo();
  }

  function step(delta: number): boolean {
    if (!state.buckets.length) return false;
    const next = stepIndex(state.currentIndex, delta, state.buckets.length, playbackCfg.loop);
    return selectNode(next);
  }

  // 首次加载
  void load(true);

  return {
    id,
    element: root,
    getBuckets: () => state.buckets.slice(),
    getFilters: () => ({ ...state.filters }),
    setFilter(key: string, value: unknown): void {
      if (value === undefined || value === null || value === '') delete state.filters[key];
      else state.filters[key] = value;
      syncFilterCollapse();
      void load(true);
    },
    setFilters(values: Record<string, unknown>): void {
      state.filters = { ...values };
      syncFilterCollapse();
      void load(true);
    },
    getCurrent: () => state.currentEvent,
    getZoom: () => state.timelineZoom,
    setZoom,
    setTimeRange,
    getTimeRange: () => state.focusRange ? [...state.focusRange] : null,
    select: (time: number) => {
      const t = normalizeTime(time);
      let best = -1;
      let bestDist = Infinity;
      state.buckets.forEach((b, i) => {
        const d = Math.abs(b.time - t);
        if (d < bestDist) { bestDist = d; best = i; }
      });
      return selectNode(best);
    },
    step,
    play,
    pause,
    stop,
    refresh: () => load(true),
    loadMore,
    show(): void {
      if (state.destroyed) return;
      state.visible = true;
      root.hidden = false;
      emit('visibility', true);
      renderNodes();
    },
    hide(): void {
      if (state.destroyed) return;
      state.visible = false;
      root.hidden = true;
      emit('visibility', false);
    },
    on(event: ViewportTimelineEvent, cb: EventHandler): () => void {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
      return () => listeners.get(event)?.delete(cb);
    },
    destroy(): void {
      if (state.destroyed) return;
      state.destroyed = true;
      pause();
      clearTimeout(debounceTimer);
      if (nodesRaf) cancelAnimationFrame(nodesRaf);
      reqAbort?.abort();
      moreAbort?.abort();
      page.off('moveend', onMapMove);
      domAbort.abort();
      resizeObserver?.disconnect();
      root.remove();
    },
  };
}
