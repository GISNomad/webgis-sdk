/**
 * 在线制图出图组件：参考 ol-ext PrintDialog 的幅面/比例尺/整饰能力，
 * 基于离屏 OpenLayers 重渲染 + Canvas 图面合成，不依赖 ol-ext 或 jsPDF。
 */

import '../../shell/map-composer.css';

import OlMap from 'ol/Map';
import OlView from 'ol/View';
import LayerGroup from 'ol/layer/Group';
import Graticule from 'ol/layer/Graticule';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import VectorTileLayer from 'ol/layer/VectorTile';
import ImageLayer from 'ol/layer/Image';
import HeatmapLayer from 'ol/layer/Heatmap';
import type BaseLayer from 'ol/layer/Base';
import Stroke from 'ol/style/Stroke';
import Collection from 'ol/Collection';
import { fromLonLat, toLonLat } from 'ol/proj';

import type { Bounds, EventHandler } from '../../types';
import type { LegendItem } from '../../types/analysis';
import type { MapPage } from '../../types/map-page';
import type {
  ComposerConfig,
  ComposerFormat,
  ComposerLegendAnchor,
  ComposerPaper,
  MapComposerHandle,
  MapComposerOptions,
} from '../../types/map-composer';
import {
  computeLegendCard,
  computeMapResolution,
  computePageLayout,
  formatCoordinate,
  graticuleStep,
  graticuleTicks,
  mmToPx,
  niceScaleBar,
  scaleFromResolution,
  type PageBox,
  type PageLayout,
} from '../../shared/map-composer-core';
import { jpegToPdf } from '../../shared/pdf-writer';

const DEFAULT_CONFIG: ComposerConfig = {
  paper: 'A4',
  orientation: 'landscape',
  marginMm: 10,
  dpi: 150,
  scaleMode: 'fit',
  title: '',
  subtitle: '',
  credit: '',
  legend: true,
  legendTitle: '图例',
  legendAnchor: 'bottom-right',
  northArrow: true,
  grid: false,
  watermark: '',
  watermarkOpacity: 0.14,
  filename: 'webgis-map',
};

const PAPER_OPTIONS: Array<[ComposerPaper, string]> = [
  ['A4', 'A4 (210×297mm)'],
  ['A3', 'A3 (297×420mm)'],
  ['A2', 'A2 (420×594mm)'],
  ['A1', 'A1 (594×841mm)'],
  ['A0', 'A0 (841×1189mm)'],
  ['Letter', 'US Letter'],
  ['Screen', '当前屏幕'],
  ['Custom', '自定义'],
];

let composerSeq = 0;

function cssVar(el: HTMLElement, name: string, fallback: string): string {
  return getComputedStyle(el).getPropertyValue(name).trim() || fallback;
}

function baseLayerOptions(layer: BaseLayer) {
  return {
    opacity: layer.getOpacity(),
    visible: layer.getVisible(),
    zIndex: layer.getZIndex(),
    extent: layer.getExtent(),
    minResolution: layer.getMinResolution(),
    maxResolution: layer.getMaxResolution(),
    minZoom: layer.getMinZoom(),
    maxZoom: layer.getMaxZoom(),
    className: layer.getClassName(),
  };
}

/** 构造共享 source 的离屏图层副本（OL 图层无 clone 方法，且不得改动主图） */
function cloneLayer(layer: BaseLayer, layerIds?: readonly string[]): BaseLayer | null {
  const opts = baseLayerOptions(layer);
  if (layer instanceof LayerGroup) {
    return new LayerGroup({ ...opts, layers: cloneVisibleLayers(layer.getLayers(), layerIds) });
  }
  if (layer instanceof TileLayer) {
    return new TileLayer({ ...opts, source: layer.getSource(), preload: layer.getPreload(), useInterimTilesOnError: layer.getUseInterimTilesOnError() });
  }
  if (layer instanceof VectorLayer) {
    return new VectorLayer({ ...opts, source: layer.getSource(), style: layer.getStyle(), renderBuffer: layer.getRenderBuffer(), declutter: layer.getDeclutter() });
  }
  if (layer instanceof VectorTileLayer) {
    return new VectorTileLayer({ ...opts, source: layer.getSource(), style: layer.getStyle(), renderBuffer: layer.getRenderBuffer(), declutter: layer.getDeclutter() });
  }
  if (layer instanceof HeatmapLayer) {
    return new HeatmapLayer({ ...opts, source: layer.getSource(), blur: layer.getBlur(), radius: layer.getRadius(), gradient: layer.getGradient() });
  }
  if (layer instanceof ImageLayer) {
    return new ImageLayer({ ...opts, source: layer.getSource() });
  }
  return null;
}

/** 递归克隆可见图层（共享 source，不改动主图）；layerIds 指定时按 SDK id 过滤 */
function cloneVisibleLayers(collection: Collection<BaseLayer>, layerIds?: readonly string[]): BaseLayer[] {
  const filter = layerIds ? new Set(layerIds) : null;
  const out: BaseLayer[] = [];
  collection.forEach((layer) => {
    if (!layer.getVisible()) return;
    if (filter) {
      const id = layer.get('id');
      if (id && filter.has(String(id))) {
        const cloned = cloneLayer(layer, layerIds);
        if (cloned) out.push(cloned);
        return;
      }
      if (layer instanceof LayerGroup) {
        const children = cloneVisibleLayers(layer.getLayers(), layerIds);
        if (children.length) {
          out.push(new LayerGroup({ ...baseLayerOptions(layer), layers: children }));
        }
      }
      return;
    }
    const cloned = cloneLayer(layer);
    if (cloned) out.push(cloned);
  });
  return out;
}

function overlaps(a: PageBox, b: PageBox): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function ellipsis(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
  return `${out}…`;
}

/** 在地图框内部绘制带底板的图例卡片，返回实际占用区域供指北针/比例尺避让 */
function drawLegend(
  ctx: CanvasRenderingContext2D,
  items: readonly LegendItem[],
  mapBox: PageBox,
  title: string,
  k: number,
  accent: string,
  anchor: ComposerLegendAnchor,
): PageBox | null {
  const card = computeLegendCard(mapBox, items.length, k, anchor);
  if (!card) return null;
  const { box, shown, overflow } = card;
  const pad = 8 * k;
  const rowH = 15 * k;
  const startY = box.y + 18 * k;
  const sw = 18 * k;
  const textX = box.x + pad + sw + 6 * k;
  const maxTextW = Math.max(20, box.width - (textX - box.x) - pad);

  ctx.save();
  roundedRect(ctx, box.x, box.y, box.width, box.height, 4 * k);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(100,116,139,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = `600 ${Math.round(10 * k)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.textBaseline = 'top';
  ctx.fillText(ellipsis(ctx, title, box.width - 2 * pad), box.x + pad, box.y + pad - 1 * k);

  const fontSize = Math.round(9 * k);
  ctx.font = `${fontSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  items.slice(0, shown).forEach((item, i) => {
    const y = startY + i * rowH;
    const x = box.x + pad;
    if (item.shape === 'gradient') {
      const g = ctx.createLinearGradient(x, y, x + sw, y);
      g.addColorStop(0, '#38bdf8');
      g.addColorStop(1, item.color || '#ef4444');
      ctx.fillStyle = g;
      ctx.fillRect(x, y + 2 * k, sw, 8 * k);
    } else if (item.shape === 'line') {
      ctx.strokeStyle = item.color || accent;
      ctx.lineWidth = Math.max(1.5, 2 * k);
      ctx.beginPath();
      ctx.moveTo(x, y + 6 * k);
      ctx.lineTo(x + sw, y + 6 * k);
      ctx.stroke();
    } else if (item.shape === 'circle') {
      ctx.fillStyle = item.color || accent;
      ctx.beginPath();
      ctx.arc(x + sw / 2, y + 6 * k, 3.5 * k, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = item.color || accent;
      ctx.fillRect(x, y + 2 * k, sw, 8 * k);
    }
    ctx.strokeStyle = 'rgba(100,116,139,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y + 2 * k, sw, 8 * k);
    ctx.fillStyle = '#334155';
    ctx.fillText(ellipsis(ctx, `${item.label}${item.note ? ` (${item.note})` : ''}`, maxTextW), textX, y + 2 * k);
  });
  if (overflow) {
    ctx.fillStyle = '#6b7280';
    ctx.fillText(`… 等 ${items.length} 项`, box.x + pad, startY + shown * rowH + 2 * k);
  }
  ctx.restore();
  return box;
}

function drawNorthArrow(ctx: CanvasRenderingContext2D, box: PageBox, rotation: number, k: number, avoid?: PageBox | null): void {
  const r = 18 * k;
  const zoneW = 2 * r + 24 * k;
  const zoneH = 2 * r + 24 * k;
  const rightZone: PageBox = { x: box.x + box.width - zoneW, y: box.y, width: zoneW, height: zoneH };
  const leftZone: PageBox = { x: box.x, y: box.y, width: zoneW, height: zoneH };
  const left = Boolean(avoid && overlaps(rightZone, avoid) && !overlaps(leftZone, avoid));
  const cx = left ? box.x + r + 12 * k : box.x + box.width - r - 12 * k;
  const cy = box.y + r + 12 * k;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.strokeStyle = 'rgba(100,116,139,0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.rotate(-rotation);
  ctx.beginPath();
  ctx.moveTo(0, -r + 3 * k);
  ctx.lineTo(5 * k, 5 * k);
  ctx.lineTo(0, 2 * k);
  ctx.closePath();
  ctx.fillStyle = '#dc2626';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -r + 3 * k);
  ctx.lineTo(-5 * k, 5 * k);
  ctx.lineTo(0, 2 * k);
  ctx.closePath();
  ctx.fillStyle = '#1f2937';
  ctx.fill();
  ctx.fillStyle = '#1f2937';
  ctx.font = `700 ${Math.round(9 * k)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -r - 2 * k);
  ctx.restore();
}

function drawScaleBar(
  ctx: CanvasRenderingContext2D,
  box: PageBox,
  resolution: number,
  denominator: number,
  k: number,
  avoid?: PageBox | null,
): void {
  const maxW = Math.min(180 * k, box.width * 0.4);
  const bar = niceScaleBar(resolution, maxW);
  const cardW = Math.max(bar.pixels + 12 * k, 92 * k);
  const cardH = 28 * k;
  const leftX = box.x + 12 * k;
  const rightX = box.x + box.width - cardW - 6 * k;
  const y = box.y + box.height - 28 * k;
  const h = 5 * k;
  const leftZone: PageBox = { x: leftX - 6 * k, y: y - 14 * k, width: cardW, height: cardH };
  const rightZone: PageBox = { x: rightX, y: y - 14 * k, width: cardW, height: cardH };
  const right = Boolean(avoid && overlaps(leftZone, avoid) && !overlaps(rightZone, avoid));
  const x = right ? rightX + 6 * k : leftX;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillRect(right ? rightX : x - 6 * k, y - 14 * k, cardW, cardH);
  ctx.font = `${Math.round(9 * k)}px "PingFang SC", sans-serif`;
  ctx.fillStyle = '#1f2937';
  ctx.textBaseline = 'top';
  ctx.fillText(`1:${denominator.toLocaleString('en-US')}`, x, y - 12 * k);
  const segs = 2;
  const segW = bar.pixels / segs;
  for (let i = 0; i < segs; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#1f2937' : '#ffffff';
    ctx.fillRect(x + i * segW, y, segW, h);
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + i * segW, y, segW, h);
  }
  ctx.fillStyle = '#1f2937';
  ctx.textAlign = 'center';
  ctx.fillText(bar.label, x + bar.pixels / 2, y + h + 2 * k);
  ctx.restore();
}

function drawWatermark(
  ctx: CanvasRenderingContext2D,
  box: PageBox,
  text: string,
  opacity: number,
  k: number,
): void {
  if (!text.trim()) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.width, box.height);
  ctx.clip();
  ctx.translate(box.x + box.width / 2, box.y + box.height / 2);
  ctx.rotate(-Math.PI / 6);
  ctx.font = `700 ${Math.round(26 * k)}px "PingFang SC", sans-serif`;
  ctx.fillStyle = `rgba(100,116,139,${Math.max(0.02, Math.min(0.6, opacity))})`;
  ctx.textAlign = 'center';
  const stepY = 90 * k;
  for (let row = -2; row <= 2; row += 1) {
    for (let col = -1; col <= 1; col += 1) {
      ctx.fillText(text, col * 340 * k + (row % 2 ? 120 * k : 0), row * stepY);
    }
  }
  ctx.restore();
}

export function createMapComposer(page: MapPage, opts: MapComposerOptions = {}): MapComposerHandle {
  const id = `wgs-mc-${++composerSeq}`;
  const domAbort = new AbortController();
  const signal = domAbort.signal;
  const events = new Map<string, Set<EventHandler>>();
  const emit = (name: string, payload?: unknown) => events.get(name)?.forEach((cb) => cb(payload));

  const engine = page.map as unknown as {
    map: OlMap;
    getLayerLegend?(layerId: string): LegendItem[];
  };
  const mainMap = engine.map;
  const config: ComposerConfig = { ...DEFAULT_CONFIG, ...opts.config };
  let previewTimer = 0;
  let previewSeq = 0;
  let opened = Boolean(opts.open);
  let destroyed = false;
  let lastCanvas: HTMLCanvasElement | null = null;

  // ---------- DOM ----------
  const root = document.createElement('div');
  root.className = 'wgs-mc';
  root.dataset.composerId = id;

  const launchBtn = document.createElement('button');
  launchBtn.type = 'button';
  launchBtn.className = 'wgs-mc-launch';
  launchBtn.title = '在线制图出图';
  launchBtn.setAttribute('aria-label', '在线制图出图');
  launchBtn.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h8l3 3v11H4V3z"/><path d="M7 3v5h6V3"/><circle cx="10" cy="12" r="2.2"/><path d="M7 17h6"/></svg>';

  const panel = document.createElement('div');
  panel.className = 'wgs-mc-panel';
  const head = document.createElement('div');
  head.className = 'wgs-mc-head';
  const headText = document.createElement('span');
  headText.textContent = '在线制图出图';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'wgs-mc-close';
  closeBtn.textContent = '×';
  closeBtn.title = '关闭';
  head.append(headText, closeBtn);

  const body = document.createElement('div');
  body.className = 'wgs-mc-body';
  const grid = document.createElement('div');
  grid.className = 'wgs-mc-grid';

  interface FieldSpec {
    key: keyof ComposerConfig;
    label: string;
    type: 'select' | 'number' | 'text';
    options?: Array<[string, string]>;
  }
  const fields: FieldSpec[] = [
    { key: 'paper', label: '幅面', type: 'select', options: PAPER_OPTIONS.map(([v, l]) => [String(v), l]) },
    { key: 'orientation', label: '方向', type: 'select', options: [['landscape', '横向'], ['portrait', '纵向']] },
    { key: 'marginMm', label: '边距 (mm)', type: 'number' },
    { key: 'dpi', label: '分辨率 (DPI)', type: 'select', options: [['96', '96'], ['150', '150'], ['300', '300']] },
    { key: 'scaleMode', label: '比例尺', type: 'select', options: [['fit', '适配当前视口'], ['scale', '指定比例尺']] },
    { key: 'scaleDenominator', label: '分母 1:N', type: 'number' },
    { key: 'title', label: '主标题', type: 'text' },
    { key: 'subtitle', label: '副标题', type: 'text' },
    { key: 'credit', label: '制图单位 / 署名', type: 'text' },
    { key: 'legendAnchor', label: '图例位置', type: 'select', options: [
      ['bottom-right', '地图右下'],
      ['bottom-left', '地图左下'],
      ['top-right', '地图右上'],
      ['top-left', '地图左上'],
    ] },
    { key: 'watermark', label: '水印', type: 'text' },
  ];

  const controls = new Map<keyof ComposerConfig, HTMLInputElement | HTMLSelectElement>();
  for (const spec of fields) {
    const wrap = document.createElement('div');
    wrap.className = 'wgs-mc-field';
    const label = document.createElement('label');
    label.textContent = spec.label;
    let input: HTMLInputElement | HTMLSelectElement;
    if (spec.type === 'select') {
      const sel = document.createElement('select');
      for (const [value, text] of spec.options ?? []) sel.append(new Option(text, value));
      input = sel;
    } else {
      const inp = document.createElement('input');
      inp.type = spec.type;
      if (spec.type === 'number') { inp.min = '0'; inp.step = spec.key === 'dpi' ? '1' : '1'; }
      input = inp;
    }
    input.dataset.key = String(spec.key);
    controls.set(spec.key, input);
    wrap.append(label, input);
    grid.appendChild(wrap);
  }

  const checks = document.createElement('div');
  checks.className = 'wgs-mc-checks';
  const checkKeys: Array<[keyof ComposerConfig, string]> = [
    ['legend', '图例'],
    ['northArrow', '指北针'],
    ['grid', '经纬网'],
  ];
  for (const [key, text] of checkKeys) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.dataset.key = String(key);
    input.checked = Boolean(config[key]);
    controls.set(key, input);
    label.append(input, document.createTextNode(text));
    checks.appendChild(label);
  }

  const preview = document.createElement('div');
  preview.className = 'wgs-mc-preview';
  const previewCanvas = document.createElement('canvas');
  preview.appendChild(previewCanvas);
  const status = document.createElement('div');
  status.className = 'wgs-mc-status';
  const actions = document.createElement('div');
  actions.className = 'wgs-mc-actions';
  const makeBtn = (text: string, title: string, onClick: () => void, primary = false) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wgs-mc-btn';
    btn.textContent = text;
    btn.title = title;
    btn.dataset.primary = primary ? '1' : '';
    btn.addEventListener('click', onClick, { signal });
    return btn;
  };
  const pngBtn = makeBtn('PNG', '导出 PNG 图片', () => { void download('png'); }, true);
  const jpgBtn = makeBtn('JPEG', '导出 JPEG 图片', () => { void download('jpeg'); });
  const pdfBtn = makeBtn('PDF', '导出 PDF 文档', () => { void download('pdf'); });
  const printBtn = makeBtn('打印', '新窗口打印当前图面', () => print());
  actions.append(pngBtn, jpgBtn, pdfBtn, printBtn);

  body.append(grid, checks, preview, status, actions);
  panel.append(head, body);
  root.append(launchBtn, panel);
  (opts.container ?? page.shell.element).appendChild(root);

  function syncControls(): void {
    for (const [key, input] of controls) {
      if (input instanceof HTMLInputElement && input.type === 'checkbox') {
        input.checked = Boolean(config[key]);
      } else {
        input.value = config[key] === undefined || config[key] === null ? '' : String(config[key]);
      }
    }
    const scaleInput = controls.get('scaleDenominator');
    const scaleWrap = scaleInput?.closest('.wgs-mc-field') as HTMLElement | null;
    if (scaleWrap) scaleWrap.hidden = config.scaleMode !== 'scale';
    const anchorInput = controls.get('legendAnchor');
    const anchorWrap = anchorInput?.closest('.wgs-mc-field') as HTMLElement | null;
    if (anchorWrap) anchorWrap.hidden = !config.legend;
    launchBtn.dataset.open = opened ? '1' : '';
    panel.hidden = !opened;
  }

  function schedulePreview(): void {
    if (!opened || destroyed) return;
    clearTimeout(previewTimer);
    previewTimer = window.setTimeout(() => {
      void render().then((canvas) => {
        if (!opened || destroyed) return;
        const availW = Math.max(160, (preview.clientWidth || 560) - 12);
        const availH = Math.max(160, Math.min(window.innerHeight * 0.5, 520));
        const ratio = canvas.height / Math.max(1, canvas.width);
        let dw = availW;
        let dh = dw * ratio;
        if (dh > availH) { dh = availH; dw = dh / ratio; }
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        previewCanvas.width = Math.max(1, Math.round(dw * dpr));
        previewCanvas.height = Math.max(1, Math.round(dh * dpr));
        previewCanvas.style.width = `${Math.round(dw)}px`;
        previewCanvas.style.height = `${Math.round(dh)}px`;
        const ctx = previewCanvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, dw, dh);
        ctx.drawImage(canvas, 0, 0, dw, dh);
        const scale = scaleFromResolution(
          computeMapResolution(config, readViewState(), computePageLayout(config, legendItems().length).mapBox),
          config.dpi,
        );
        status.textContent = `${canvas.width} × ${canvas.height} px · 约 1:${scale.toLocaleString('en-US')} · 实时预览`;
      }).catch((err: unknown) => {
        status.textContent = err instanceof Error ? err.message : '预览渲染失败';
      });
    }, opts.previewDebounceMs ?? 60);
  }

  function readViewState() {
    const view = mainMap.getView();
    const [w, h] = mainMap.getSize() ?? [800, 600];
    return {
      center: (view.getCenter() ?? fromLonLat([116.397, 39.908])) as [number, number],
      resolution: view.getResolution() ?? 1000,
      rotation: view.getRotation() ?? 0,
      widthPx: w,
      heightPx: h,
    };
  }

  function legendItems(): LegendItem[] {
    if (config.legendItems?.length) return config.legendItems.slice();
    const list: LegendItem[] = [];
    const ids = config.layerIds;
    mainMap.getLayers().forEach((layer) => {
      const id = layer.get('id');
      if (!layer.getVisible()) return;
      if (ids && id && !ids.includes(String(id))) return;
      if (ids && !id) return;
      if (engine.getLayerLegend && id) list.push(...engine.getLayerLegend(String(id)));
    });
    return list;
  }

  function drawGridAnnotations(
    ctx: CanvasRenderingContext2D,
    box: PageBox,
    off: OlMap,
    step: number,
    k: number,
  ): void {
    const corners = [
      off.getCoordinateFromPixel([0, 0]),
      off.getCoordinateFromPixel([box.width, 0]),
      off.getCoordinateFromPixel([0, box.height]),
      off.getCoordinateFromPixel([box.width, box.height]),
    ].filter(Boolean).map((c) => toLonLat(c as number[]) as [number, number]);
    if (!corners.length) return;
    const bounds: Bounds = [
      Math.min(...corners.map((c) => c[0])),
      Math.min(...corners.map((c) => c[1])),
      Math.max(...corners.map((c) => c[0])),
      Math.max(...corners.map((c) => c[1])),
    ];
    const { lngs, lats } = graticuleTicks(bounds, step);
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    ctx.clip();
    ctx.strokeStyle = 'rgba(100,116,139,0.45)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.font = `${Math.round(8 * k)}px sans-serif`;
    ctx.fillStyle = '#475569';
    ctx.textBaseline = 'top';
    for (const lng of lngs) {
      const p = off.getPixelFromCoordinate(fromLonLat([lng, (bounds[1] + bounds[3]) / 2]));
      if (!p) continue;
      const x = box.x + p[0];
      ctx.beginPath();
      ctx.moveTo(x, box.y);
      ctx.lineTo(x, box.y + box.height);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(x + 2, box.y + 2, 46 * k, 12 * k);
      ctx.fillStyle = '#475569';
      ctx.fillText(formatCoordinate(lng, false), x + 3, box.y + 3);
      ctx.setLineDash([4, 4]);
    }
    for (const lat of lats) {
      const p = off.getPixelFromCoordinate(fromLonLat([(bounds[0] + bounds[2]) / 2, lat]));
      if (!p) continue;
      const y = box.y + p[1];
      ctx.beginPath();
      ctx.moveTo(box.x, y);
      ctx.lineTo(box.x + box.width, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(box.x + 2, y + 2, 44 * k, 12 * k);
      ctx.fillStyle = '#475569';
      ctx.fillText(formatCoordinate(lat, true), box.x + 3, y + 3);
      ctx.setLineDash([4, 4]);
    }
    ctx.restore();
  }

  function compose(layout: PageLayout, mapCanvas: HTMLCanvasElement, offMap: OlMap | null, resolution: number, rotation: number): HTMLCanvasElement {
    const { page, mapBox, titleBox, subtitleBox, footerY } = layout;
    const k = page.k;
    const accent = cssVar(root, '--wgs-accent', '#2563eb');
    const out = document.createElement('canvas');
    out.width = page.widthPx;
    out.height = page.heightPx;
    const ctx = out.getContext('2d');
    if (!ctx) throw new Error('无法创建出图画布');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'top';
    if (titleBox && config.title) {
      ctx.font = `700 ${Math.round(18 * k)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.fillText(config.title, titleBox.x, titleBox.y);
    }
    if (subtitleBox && config.subtitle) {
      ctx.font = `${Math.round(11 * k)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.fillStyle = '#64748b';
      ctx.fillText(config.subtitle, subtitleBox.x, subtitleBox.y);
    }

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(mapBox.x, mapBox.y, mapBox.width, mapBox.height);
    ctx.drawImage(mapCanvas, mapBox.x, mapBox.y, mapBox.width, mapBox.height);

    if (config.grid && offMap) {
      const [w, h] = [mapBox.width, mapBox.height];
      const corners = [
        offMap.getCoordinateFromPixel([0, 0]),
        offMap.getCoordinateFromPixel([w, 0]),
        offMap.getCoordinateFromPixel([0, h]),
        offMap.getCoordinateFromPixel([w, h]),
      ].filter(Boolean).map((c) => toLonLat(c as number[]) as [number, number]);
      if (corners.length) {
        const spanX = Math.max(...corners.map((c) => c[0])) - Math.min(...corners.map((c) => c[0]));
        const spanY = Math.max(...corners.map((c) => c[1])) - Math.min(...corners.map((c) => c[1]));
        const step = config.gridInterval ?? graticuleStep(Math.max(spanX, spanY));
        drawGridAnnotations(ctx, mapBox, offMap, step, k);
      }
    }

    drawWatermark(ctx, mapBox, config.watermark ?? '', config.watermarkOpacity ?? 0.14, k);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = Math.max(1, 1.2 * k);
    ctx.strokeRect(mapBox.x, mapBox.y, mapBox.width, mapBox.height);

    const legendCardBox = config.legend
      ? drawLegend(ctx, legendItems(), mapBox, config.legendTitle ?? '图例', k, accent, config.legendAnchor ?? 'bottom-right')
      : null;
    if (config.northArrow) drawNorthArrow(ctx, mapBox, rotation, k, legendCardBox);
    drawScaleBar(ctx, mapBox, resolution, scaleFromResolution(resolution, config.dpi), k, legendCardBox);
    if (config.credit) {
      ctx.fillStyle = '#64748b';
      ctx.font = `${Math.round(9 * k)}px "PingFang SC", sans-serif`;
      ctx.fillText(config.credit, page.marginPx, footerY);
    }
    return out;
  }

  /** 离屏克隆图层重渲染并按当前配置合成完整图面 */
  async function render(): Promise<HTMLCanvasElement> {
    if (destroyed) throw new Error('制图组件已销毁');
    const seq = ++previewSeq;
    const view = readViewState();
    const items = legendItems();
    const layout = computePageLayout(config, items.length, [view.widthPx, view.heightPx]);
    const resolution = computeMapResolution(config, view, layout.mapBox);
    const layers = cloneVisibleLayers(mainMap.getLayers(), config.layerIds);
    if (config.grid) {
      layers.push(new Graticule({
        strokeStyle: new Stroke({ color: 'rgba(100,116,139,0.55)', width: 1, lineDash: [4, 4] }),
        showLabels: false,
      }));
    }
    // OL 10 仅在实际挂载 target 时才创建 CompositeMapRenderer，因此使用视口外的隐藏容器
    const offTarget = document.createElement('div');
    offTarget.style.cssText = `position:fixed;left:-10000px;top:0;width:${layout.mapBox.width}px;height:${layout.mapBox.height}px;pointer-events:none;opacity:0;`;
    document.body.appendChild(offTarget);
    const off = new OlMap({
      target: offTarget,
      layers,
      controls: [],
      interactions: [],
      view: new OlView({
        projection: mainMap.getView().getProjection(),
        center: view.center,
        resolution,
        rotation: view.rotation,
      }),
    });
    off.setSize([layout.mapBox.width, layout.mapBox.height]);
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      off.once('rendercomplete', finish);
      try { off.renderSync(); } catch { /* 无 Canvas 环境由兜底定时器接管 */ }
      window.setTimeout(finish, 400);
    });
    const srcCanvas = off.getViewport()?.querySelector<HTMLCanvasElement>('canvas');
    const mapCanvas = document.createElement('canvas');
    mapCanvas.width = layout.mapBox.width;
    mapCanvas.height = layout.mapBox.height;
    const mctx = mapCanvas.getContext('2d');
    if (mctx) {
      if (srcCanvas) mctx.drawImage(srcCanvas, 0, 0, mapCanvas.width, mapCanvas.height);
      else { mctx.fillStyle = '#f1f5f9'; mctx.fillRect(0, 0, mapCanvas.width, mapCanvas.height); }
    }
    const out = compose(layout, mapCanvas, config.grid ? off : null, resolution, view.rotation);
    off.setTarget(undefined);
    off.dispose();
    offTarget.remove();
    if (destroyed) throw new Error('制图组件已销毁');
    if (seq === previewSeq) {
      lastCanvas = out;
      emit('render', out);
      opts.onRender?.(out);
    }
    return out;
  }

  function toBlob(canvas: HTMLCanvasElement, format: 'png' | 'jpeg', quality = 0.92): Promise<Blob> {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('画布导出失败，可能存在跨域瓦片'));
        }, format === 'png' ? 'image/png' : 'image/jpeg', quality);
      } catch {
        reject(new Error('画布被跨域资源污染，无法导出'));
      }
    });
  }

  async function exportBlob(format: ComposerFormat = 'png'): Promise<Blob> {
    const canvas = await render();
    if (format === 'pdf') {
      const jpeg = await toBlob(canvas, 'jpeg', 0.92);
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('PDF 编码失败'));
        reader.readAsDataURL(jpeg);
      });
      const ptW = mmToPx(canvas.width / config.dpi, 72);
      const ptH = mmToPx(canvas.height / config.dpi, 72);
      return jpegToPdf(dataUrl, { title: config.title || 'WebGIS Map', width: ptW, height: ptH });
    }
    return toBlob(canvas, format);
  }

  async function download(format: ComposerFormat, filename?: string, autoDownload = true): Promise<Blob> {
    try {
      const blob = await exportBlob(format);
      const name = `${filename ?? config.filename ?? 'webgis-map'}.${format === 'jpeg' ? 'jpg' : format}`;
      if (autoDownload && typeof URL.createObjectURL === 'function') {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        URL.revokeObjectURL(url);
      }
      status.textContent = `已生成 ${name} · ${Math.round(blob.size / 1024)} KB`;
      emit('export', { blob, format });
      opts.onExport?.(blob, format);
      return blob;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      status.textContent = error.message;
      emit('error', error);
      opts.onError?.(error);
      throw error;
    }
  }

  function print(): void {
    if (!lastCanvas) {
      void render().then(() => print()).catch((err: unknown) => {
        const error = err instanceof Error ? err : new Error(String(err));
        opts.onError?.(error);
      });
      return;
    }
    const win = window.open('', '_blank');
    if (!win) { opts.onError?.(new Error('打印窗口被浏览器拦截')); return; }
    win.document.write(`<!doctype html><html><head><title>${config.title || '制图出图'}</title></head><body style="margin:0;display:flex;align-items:center;justify-content:center;"><img src="${lastCanvas.toDataURL('image/png')}" style="max-width:100%;max-height:100vh;"></body></html>`);
    win.document.close();
    win.focus();
    win.addEventListener('load', () => win.print(), { once: true });
  }

  function setConfig(patch: Partial<ComposerConfig>): void {
    Object.assign(config, patch);
    syncControls();
    schedulePreview();
  }

  function open(): void {
    if (destroyed) return;
    opened = true;
    syncControls();
    schedulePreview();
  }

  function close(): void {
    opened = false;
    syncControls();
  }

  launchBtn.addEventListener('click', () => { if (opened) close(); else open(); }, { signal });
  closeBtn.addEventListener('click', () => close(), { signal });
  body.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    const key = el.dataset.key as keyof ComposerConfig | undefined;
    if (!key) return;
    let value: unknown;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') value = el.checked;
    else if (el instanceof HTMLInputElement && el.type === 'number') value = Number(el.value);
    else value = el.value;
    setConfig({ [key]: value } as Partial<ComposerConfig>);
  }, { signal });
  body.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    const key = el.dataset.key as keyof ComposerConfig | undefined;
    if (!key || !(el instanceof HTMLInputElement)) return;
    if (el.type === 'text') setConfig({ [key]: el.value } as Partial<ComposerConfig>);
    else if (el.type === 'number') setConfig({ [key]: el.value === '' ? 0 : Number(el.value) } as Partial<ComposerConfig>);
  }, { signal });

  // 地图范围/旋转变化时同步刷新预览，实现实时出图
  function onMapMove(): void { if (opened) schedulePreview(); }
  page.on('moveend', onMapMove);

  syncControls();
  if (opened) schedulePreview();

  return {
    id,
    element: root,
    getConfig: () => ({ ...config }),
    setConfig,
    open,
    close,
    isOpen: () => opened,
    render,
    exportBlob,
    exportImage: (exportOpts = {}) => download(exportOpts.format ?? 'png', exportOpts.filename, exportOpts.autoDownload !== false),
    print,
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      clearTimeout(previewTimer);
      page.off('moveend', onMapMove);
      domAbort.abort();
      root.remove();
    },
  };
}
