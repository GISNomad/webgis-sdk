/** 在线制图出图组件契约：参考 ol-ext PrintDialog 的幅面与整饰能力，不依赖 ol-ext / jsPDF */

import type { LegendItem } from './analysis';

export type ComposerPaper = 'A0' | 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'Letter' | 'Screen' | 'Custom';
export type ComposerOrientation = 'landscape' | 'portrait';
export type ComposerFormat = 'png' | 'jpeg' | 'pdf';
export type ComposerScaleMode = 'fit' | 'scale';
/** 图例在地图框内的锚点位置，默认右下角 */
export type ComposerLegendAnchor = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface ComposerConfig {
  /** 纸张幅面，默认 A4；Screen 按当前地图视口像素尺寸出图 */
  paper: ComposerPaper;
  /** 页面方向，默认 landscape */
  orientation: ComposerOrientation;
  /** 页边距（mm），默认 10 */
  marginMm: number;
  /** 输出分辨率（DPI），默认 150；影响像素尺寸与比例尺换算 */
  dpi: number;
  /** 自定义幅面宽高（mm），paper='Custom' 时生效 */
  customSizeMm?: [number, number];
  /** 'fit' 适配当前地图可视范围；'scale' 按指定比例尺分母出图 */
  scaleMode: ComposerScaleMode;
  /** scaleMode='scale' 时的比例尺分母，如 10000 表示 1:10000 */
  scaleDenominator?: number;
  /** 主标题 */
  title?: string;
  /** 副标题 */
  subtitle?: string;
  /** 制图单位 / 署名，显示在图廓底部 */
  credit?: string;
  /** 是否绘制图例（自动汇总可见图层 getLayerLegend） */
  legend: boolean;
  /** 覆盖自动图例 */
  legendItems?: readonly LegendItem[];
  /** 图例标题，默认「图例」 */
  legendTitle?: string;
  /** 图例在地图框内的位置，默认 'bottom-right' */
  legendAnchor?: ComposerLegendAnchor;
  /** 是否绘制指北针（跟随主图旋转角） */
  northArrow: boolean;
  /** 是否绘制经纬网与边缘坐标标注 */
  grid: boolean;
  /** 经纬网刻度（度）；不传则按幅面自适应 */
  gridInterval?: number;
  /** 水印文字，为空不绘制 */
  watermark?: string;
  /** 水印透明度，默认 0.14 */
  watermarkOpacity?: number;
  /** 仅在出图中包含指定图层 id；不传则取当前所有可见图层 */
  layerIds?: readonly string[];
  /** 输出文件名（不含扩展名），默认 'webgis-map' */
  filename?: string;
}

export interface MapComposerOptions {
  /** DOM 挂载点；不传则挂到地图 viewport 内 */
  container?: HTMLElement;
  /** 面板初始配置 */
  config?: Partial<ComposerConfig>;
  /** 面板初始是否展开，默认 false */
  open?: boolean;
  /** 修改配置或地图变化后自动重绘预览的防抖毫秒，默认 60 */
  previewDebounceMs?: number;
  /** 出图完成回调 */
  onRender?: (canvas: HTMLCanvasElement) => void;
  /** 导出完成回调 */
  onExport?: (blob: Blob, format: ComposerFormat) => void;
  /** 出错回调 */
  onError?: (err: Error) => void;
}

export interface MapComposerHandle {
  readonly id: string;
  readonly element: HTMLElement;
  getConfig(): ComposerConfig;
  setConfig(patch: Partial<ComposerConfig>): void;
  open(): void;
  close(): void;
  isOpen(): boolean;
  /** 按当前配置离屏渲染并合成完整图面；返回合成 canvas */
  render(): Promise<HTMLCanvasElement>;
  /** 生成导出 Blob（不自动下载） */
  exportBlob(format?: ComposerFormat): Promise<Blob>;
  /** 导出并触发下载，返回 Blob */
  exportImage(opts?: { format?: ComposerFormat; filename?: string; autoDownload?: boolean }): Promise<Blob>;
  /** 将当前图面以图片形式在新窗口打印 */
  print(): void;
  destroy(): void;
}
