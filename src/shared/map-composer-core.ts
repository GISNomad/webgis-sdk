/** 在线制图出图纯逻辑：幅面换算、版式、比例尺、经纬网刻度与图面标注格式 */

import type { Bounds } from '../types/common';
import type {
  ComposerConfig,
  ComposerLegendAnchor,
  ComposerOrientation,
  ComposerPaper,
} from '../types/map-composer';

export const PAPER_SIZES_MM: Record<Exclude<ComposerPaper, 'Custom' | 'Screen'>, readonly [number, number]> = {
  A0: [841, 1189],
  A1: [594, 841],
  A2: [420, 594],
  A3: [297, 420],
  A4: [210, 297],
  A5: [148, 210],
  Letter: [215.9, 279.4],
};

export interface ComposerViewState {
  /** 主图中心（EPSG:3857，米） */
  center: [number, number];
  /** 主图分辨率（米/像素） */
  resolution: number;
  /** 主图旋转角（弧度） */
  rotation: number;
  /** 主图像素宽高 */
  widthPx: number;
  heightPx: number;
}

export interface PageSize {
  widthMm: number;
  heightMm: number;
  widthPx: number;
  heightPx: number;
  marginPx: number;
  k: number;
}

export interface PageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageLayout {
  page: PageSize;
  mapBox: PageBox;
  titleBox: PageBox | null;
  subtitleBox: PageBox | null;
  legendBox: PageBox | null;
  footerY: number;
}

export function mmToPx(mm: number, dpi: number): number {
  return (mm / 25.4) * dpi;
}

export function pxToMm(px: number, dpi: number): number {
  return (px / dpi) * 25.4;
}

/** 解析纸张毫米尺寸，已按方向交换宽高 */
export function resolvePaperMm(
  config: Pick<ComposerConfig, 'paper' | 'orientation' | 'customSizeMm'>,
  screenPx?: [number, number],
): [number, number] {
  let w: number;
  let h: number;
  if (config.paper === 'Custom') {
    [w, h] = config.customSizeMm ?? PAPER_SIZES_MM.A4;
  } else if (config.paper === 'Screen') {
    const [sw, sh] = screenPx ?? [960, 640];
    [w, h] = [pxToMm(sw, 96), pxToMm(sh, 96)];
  } else {
    [w, h] = PAPER_SIZES_MM[config.paper] ?? PAPER_SIZES_MM.A4;
  }
  return config.orientation === 'portrait' ? [Math.min(w, h), Math.max(w, h)] : [Math.max(w, h), Math.min(w, h)];
}

export function resolvePageSize(
  config: Pick<ComposerConfig, 'paper' | 'orientation' | 'customSizeMm' | 'marginMm' | 'dpi'>,
  screenPx?: [number, number],
): PageSize {
  const dpi = Math.max(36, Math.min(600, config.dpi || 150));
  const [widthMm, heightMm] = resolvePaperMm(config, screenPx);
  const k = dpi / 96;
  return {
    widthMm,
    heightMm,
    widthPx: Math.max(120, Math.round(mmToPx(widthMm, dpi))),
    heightPx: Math.max(120, Math.round(mmToPx(heightMm, dpi))),
    marginPx: Math.round(mmToPx(Math.max(0, config.marginMm ?? 10), dpi)),
    k,
  };
}

export interface LegendCard {
  box: PageBox;
  /** 实际绘制的图例项数（受地图框高度限制） */
  shown: number;
  /** 被省略的项数 */
  overflow: number;
}

/** 计算地图框内部的图例卡片位置与可容纳行数 */
export function computeLegendCard(
  mapBox: PageBox,
  legendCount: number,
  k: number,
  anchor: ComposerLegendAnchor = 'bottom-right',
): LegendCard | null {
  if (legendCount <= 0) return null;
  const pad = 8 * k;
  const rowH = 15 * k;
  const titleH = 18 * k;
  const inset = 10 * k;
  const width = Math.min(260 * k, Math.max(110 * k, mapBox.width * 0.45));
  const maxH = mapBox.height - 2 * inset;
  const maxRows = Math.max(0, Math.min(12, Math.floor((maxH - titleH - pad) / rowH)));
  if (maxRows <= 0) return null;
  const shown = Math.min(legendCount, maxRows);
  const overflow = legendCount > shown ? 1 : 0;
  const height = titleH + (shown + overflow) * rowH + pad;
  const x = anchor.endsWith('left')
    ? mapBox.x + inset
    : mapBox.x + mapBox.width - inset - width;
  const y = anchor.startsWith('top')
    ? mapBox.y + inset
    : mapBox.y + mapBox.height - inset - height;
  return { box: { x, y, width, height }, shown, overflow };
}

/** 计算标题、地图框与底部署名的像素版式；图例叠加在地图框内部，不额外占用图廓高度 */
export function computePageLayout(
  config: Pick<ComposerConfig, 'title' | 'subtitle' | 'credit' | 'legend' | 'legendAnchor' | 'marginMm' | 'dpi' | 'paper' | 'orientation' | 'customSizeMm'>,
  legendCount = 0,
  screenPx?: [number, number],
): PageLayout {
  const page = resolvePageSize(config, screenPx);
  const k = page.k;
  const m = page.marginPx;
  const gap = Math.round(6 * k);
  let y = m;
  let titleBox: PageBox | null = null;
  let subtitleBox: PageBox | null = null;

  if (config.title) {
    const h = Math.round(26 * k);
    titleBox = { x: m, y, width: page.widthPx - 2 * m, height: h };
    y += h + Math.round(2 * k);
  }
  if (config.subtitle) {
    const h = Math.round(16 * k);
    subtitleBox = { x: m, y, width: page.widthPx - 2 * m, height: h };
    y += h + gap;
  } else if (config.title) {
    y += gap;
  }

  const footerH = config.credit ? Math.round(16 * k) + gap : 0;
  const mapBottom = page.heightPx - m - footerH;

  const mapBox: PageBox = {
    x: m,
    y,
    width: Math.max(80, page.widthPx - 2 * m),
    height: Math.max(80, mapBottom - y),
  };

  const legendBox = config.legend
    ? computeLegendCard(mapBox, legendCount, k, config.legendAnchor)?.box ?? null
    : null;
  return { page, mapBox, titleBox, subtitleBox, legendBox, footerY: mapBottom + gap };
}

/** 由比例尺分母与 DPI 求地面分辨率（米/像素） */
export function resolutionFromScale(denominator: number, dpi: number): number {
  return (Math.max(1, denominator) * 0.0254) / Math.max(36, dpi);
}

/** 由分辨率反推比例尺分母（取整到 1:100 步长） */
export function scaleFromResolution(resolution: number, dpi: number): number {
  const raw = (resolution * Math.max(36, dpi)) / 0.0254;
  return Math.max(1, Math.round(raw / 100) * 100);
}

/** 计算离屏出图使用的地面分辨率（米/像素） */
export function computeMapResolution(
  config: Pick<ComposerConfig, 'scaleMode' | 'scaleDenominator' | 'dpi'>,
  view: ComposerViewState,
  mapBox: PageBox,
): number {
  if (config.scaleMode === 'scale' && config.scaleDenominator && config.scaleDenominator > 0) {
    return resolutionFromScale(config.scaleDenominator, config.dpi || 150);
  }
  const mainW = Math.max(1, view.widthPx);
  const mainH = Math.max(1, view.heightPx);
  const baseRes = Math.max(1e-6, view.resolution);
  // 取主图当前可视地面范围完全落入出图地图框所需的分辨率
  return Math.max((mainW * baseRes) / Math.max(1, mapBox.width), (mainH * baseRes) / Math.max(1, mapBox.height));
}

export interface ScaleBar {
  meters: number;
  pixels: number;
  label: string;
}

/** 计算比例尺条的整刻度（1 / 2 / 5 × 10^n） */
export function niceScaleBar(resolution: number, maxWidthPx: number): ScaleBar {
  const maxMeters = Math.max(1e-6, resolution * Math.max(10, maxWidthPx));
  const exp = Math.floor(Math.log10(maxMeters));
  const base = 10 ** exp;
  const step = [1, 2, 5, 10].find((m) => m * base <= maxMeters) ?? 10;
  const meters = step * base;
  const label = meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
  return { meters, pixels: meters / Math.max(1e-6, resolution), label };
}

const GRID_STEPS = [
  0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05,
  0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 45, 60, 90, 180,
];

/** 按经纬度跨度选择不超过目标刻度数的整刻度 */
export function graticuleStep(spanDeg: number, maxTicks = 6): number {
  const target = Math.max(1e-6, spanDeg) / Math.max(1, maxTicks);
  return GRID_STEPS.find((s) => s >= target) ?? 180;
}

/** 经纬度边缘标注（保留合适精度） */
export function formatCoordinate(deg: number, lat: boolean): string {
  const step = Math.abs(deg) < 1 ? 3 : Math.abs(deg) < 10 ? 2 : 1;
  const suffix = lat ? (deg >= 0 ? 'N' : 'S') : (deg >= 0 ? 'E' : 'W');
  return `${Math.abs(deg).toFixed(step)}°${suffix}`;
}

/** 给定经纬范围与刻度，生成格网坐标序列 */
export function graticuleTicks(bounds: Bounds, step: number): { lngs: number[]; lats: number[] } {
  const lngs: number[] = [];
  const lats: number[] = [];
  for (let x = Math.ceil(bounds[0] / step) * step; x <= bounds[2]; x += step) {
    lngs.push(Math.round(x * 1e7) / 1e7);
    if (lngs.length > 64) break;
  }
  for (let y = Math.ceil(bounds[1] / step) * step; y <= bounds[3]; y += step) {
    lats.push(Math.round(y * 1e7) / 1e7);
    if (lats.length > 64) break;
  }
  return { lngs, lats };
}

/** 页面方向辅助：根据纸张宽高推测方向 */
export function orientationOf(widthMm: number, heightMm: number): ComposerOrientation {
  return widthMm >= heightMm ? 'landscape' : 'portrait';
}
