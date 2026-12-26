import { describe, expect, it } from 'vitest';
import {
  PAPER_SIZES_MM,
  computeLegendCard,
  computeMapResolution,
  computePageLayout,
  formatCoordinate,
  graticuleStep,
  graticuleTicks,
  mmToPx,
  niceScaleBar,
  orientationOf,
  pxToMm,
  resolutionFromScale,
  resolvePageSize,
  resolvePaperMm,
  scaleFromResolution,
  type ComposerViewState,
} from '../src/shared/map-composer-core';
import type { ComposerConfig } from '../src/types/map-composer';

const baseConfig: ComposerConfig = {
  paper: 'A4',
  orientation: 'landscape',
  marginMm: 10,
  dpi: 150,
  scaleMode: 'fit',
  legend: true,
  northArrow: true,
  grid: false,
};

const view: ComposerViewState = {
  center: [12958146, 4825906],
  resolution: 120,
  rotation: 0,
  widthPx: 800,
  heightPx: 600,
};

describe('在线制图出图纯逻辑', () => {
  it('毫米与像素按 DPI 互转', () => {
    expect(mmToPx(25.4, 96)).toBeCloseTo(96, 6);
    expect(mmToPx(25.4, 150)).toBeCloseTo(150, 6);
    expect(pxToMm(96, 96)).toBeCloseTo(25.4, 6);
  });

  it('按方向交换纸张宽高，并支持自定义与屏幕幅面', () => {
    expect(resolvePaperMm({ paper: 'A4', orientation: 'landscape' })).toEqual([297, 210]);
    expect(resolvePaperMm({ paper: 'A4', orientation: 'portrait' })).toEqual([210, 297]);
    expect(PAPER_SIZES_MM.A3).toEqual([297, 420]);
    expect(resolvePaperMm({ paper: 'Custom', orientation: 'landscape', customSizeMm: [200, 300] })).toEqual([300, 200]);
    expect(resolvePaperMm({ paper: 'Screen', orientation: 'landscape' }, [960, 640]))
      .toEqual([pxToMm(960, 96), pxToMm(640, 96)]);
  });

  it('页面像素尺寸随 DPI 与边距换算', () => {
    const p = resolvePageSize(baseConfig);
    expect(p.widthPx).toBe(Math.round(mmToPx(297, 150)));
    expect(p.heightPx).toBe(Math.round(mmToPx(210, 150)));
    expect(p.marginPx).toBe(Math.round(mmToPx(10, 150)));
    expect(p.k).toBe(150 / 96);
  });

  it('标题/副标题/署名在图廓内，图例叠加在地图框内部', () => {
    const layout = computePageLayout({ ...baseConfig, title: '标题', subtitle: '副标题', credit: '单位' }, 4);
    expect(layout.titleBox).not.toBeNull();
    expect(layout.subtitleBox).not.toBeNull();
    expect(layout.legendBox).not.toBeNull();
    expect(layout.mapBox.y).toBeGreaterThan(layout.subtitleBox!.y);
    const { mapBox, legendBox } = layout;
    expect(legendBox!.x).toBeGreaterThanOrEqual(mapBox.x);
    expect(legendBox!.y).toBeGreaterThanOrEqual(mapBox.y);
    expect(legendBox!.x + legendBox!.width).toBeLessThanOrEqual(mapBox.x + mapBox.width);
    expect(legendBox!.y + legendBox!.height).toBeLessThanOrEqual(mapBox.y + mapBox.height);
    expect(layout.footerY).toBeGreaterThan(mapBox.y + mapBox.height);
    expect(layout.mapBox.y + layout.mapBox.height).toBeLessThanOrEqual(layout.page.heightPx - layout.page.marginPx);
  });

  it('图例四角锚点均落在地图框内且行数受高度限制', () => {
    const mapBox = { x: 40, y: 60, width: 800, height: 500 };
    for (const anchor of ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const) {
      const card = computeLegendCard(mapBox, 4, 1.5, anchor);
      expect(card).not.toBeNull();
      expect(card!.shown).toBe(4);
      expect(card!.overflow).toBe(0);
      expect(card!.box.x + card!.box.width).toBeLessThanOrEqual(mapBox.x + mapBox.width);
      expect(card!.box.y + card!.box.height).toBeLessThanOrEqual(mapBox.y + mapBox.height);
      if (anchor.endsWith('left')) expect(card!.box.x).toBeLessThan(mapBox.x + mapBox.width / 2);
      else expect(card!.box.x).toBeGreaterThan(mapBox.x + mapBox.width / 2);
      if (anchor.startsWith('top')) expect(card!.box.y).toBeLessThan(mapBox.y + mapBox.height / 2);
      else expect(card!.box.y).toBeGreaterThan(mapBox.y + mapBox.height / 2);
    }
    const dense = computeLegendCard(mapBox, 40, 1.5);
    expect(dense!.shown).toBeLessThan(40);
    expect(dense!.overflow).toBe(1);
    expect(dense!.box.y + dense!.box.height).toBeLessThanOrEqual(mapBox.y + mapBox.height);
  });

  it('比例尺分母与分辨率按 DPI 互逆换算', () => {
    const res = resolutionFromScale(10000, 96);
    expect(res).toBeCloseTo(2.6458, 3);
    expect(scaleFromResolution(res, 96)).toBe(10000);
    expect(resolutionFromScale(10000, 150)).toBeCloseTo(10000 * 0.0254 / 150, 6);
  });

  it('适配模式保证主图可视范围完整落入出图框', () => {
    const layout = computePageLayout(baseConfig, 2);
    const res = computeMapResolution(baseConfig, view, layout.mapBox);
    expect(res * layout.mapBox.width).toBeGreaterThanOrEqual(view.widthPx * view.resolution);
    expect(res * layout.mapBox.height).toBeGreaterThanOrEqual(view.heightPx * view.resolution);
  });

  it('指定比例尺模式直接按分母与 DPI 求分辨率', () => {
    const layout = computePageLayout(baseConfig, 2);
    const res = computeMapResolution({ ...baseConfig, scaleMode: 'scale', scaleDenominator: 25000 }, view, layout.mapBox);
    expect(res).toBeCloseTo(resolutionFromScale(25000, 150), 6);
  });

  it('比例尺条取 1/2/5 整刻度且不超过最大宽度', () => {
    const bar = niceScaleBar(2.6458, 180);
    expect([1, 2, 5, 10]).toContain(bar.meters / 10 ** Math.floor(Math.log10(bar.meters)));
    expect(bar.pixels).toBeLessThanOrEqual(180);
    expect(bar.label).toContain('m');
  });

  it('经纬网刻度与边缘标注格式', () => {
    expect(graticuleStep(0.2, 6)).toBe(0.05);
    expect(graticuleStep(60, 6)).toBe(10);
    expect(formatCoordinate(116.397, false)).toBe('116.4°E');
    expect(formatCoordinate(-39.9, true)).toBe('39.9°S');
    const ticks = graticuleTicks([116.3, 39.8, 116.5, 40.0], 0.1);
    expect(ticks.lngs.length).toBeGreaterThan(1);
    expect(ticks.lats.length).toBeGreaterThan(1);
    expect(ticks.lngs.every((x) => x >= 116.3 && x <= 116.5)).toBe(true);
  });

  it('根据纸张宽高判断方向', () => {
    expect(orientationOf(297, 210)).toBe('landscape');
    expect(orientationOf(210, 297)).toBe('portrait');
  });
});
