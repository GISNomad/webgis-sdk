/** Cesium 高分辨率出图：临时提升 resolutionScale，取帧后恢复 */

export const MIN_EXPORT_RESOLUTION_SCALE = 0.5;
export const MAX_EXPORT_RESOLUTION_SCALE = 4;
export const EXPORT_BASE_DPI = 96;

export interface CesiumExportResolutionOptions {
  /** 相对默认画布的倍率，2 表示宽高各 2 倍；优先于 resolutionScale 与 dpi */
  scale?: number;
  /** scale 的别名，与 Cesium viewer.resolutionScale 语义一致 */
  resolutionScale?: number;
  /** 目标 DPI，以 96 CSS DPI 为基准，如 192 等价于 scale=2 */
  dpi?: number;
}

export interface CesiumExportImageOptions extends CesiumExportResolutionOptions {
  filename?: string;
  format?: 'image/png' | 'image/jpeg';
  quality?: number;
  autoDownload?: boolean;
}

/** 供高分辨率取帧使用的最小 Viewer 视图 */
export interface CesiumExportViewport {
  resolutionScale: number;
  resize(): void;
  scene: { render(): void };
}

/** 解析导出倍率，非法值回退 1，并钳制在安全范围 */
export function resolveExportResolutionScale(opts: CesiumExportResolutionOptions = {}): number {
  const raw = opts.scale ?? opts.resolutionScale ?? (opts.dpi != null ? Number(opts.dpi) / EXPORT_BASE_DPI : 1);
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return 1;
  return Math.min(MAX_EXPORT_RESOLUTION_SCALE, Math.max(MIN_EXPORT_RESOLUTION_SCALE, value));
}

/** 是否显式指定了导出倍率；未指定时保持 Viewer 当前分辨率不变 */
export function hasExplicitExportResolution(opts: CesiumExportResolutionOptions = {}): boolean {
  return opts.scale !== undefined || opts.resolutionScale !== undefined || opts.dpi !== undefined;
}

/** 在临时分辨率下取帧，无论成功或异常都恢复 Viewer 原分辨率并重绘 */
export async function withExportResolution<T>(
  viewer: CesiumExportViewport,
  opts: CesiumExportResolutionOptions,
  capture: () => Promise<T>,
): Promise<T> {
  if (!hasExplicitExportResolution(opts)) return capture();
  const scale = resolveExportResolutionScale(opts);
  const previous = viewer.resolutionScale;
  const changed = Math.abs(scale - previous) > 1e-6;

  if (changed) {
    viewer.resolutionScale = scale;
    viewer.resize();
    viewer.scene.render();
  }
  try {
    return await capture();
  } finally {
    if (changed) {
      viewer.resolutionScale = previous;
      viewer.resize();
      viewer.scene.render();
    }
  }
}
