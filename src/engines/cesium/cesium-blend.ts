/**
 * Cesium 图层混合模式后处理控制器
 *
 * Cesium 的影像层在 WebGL 管线中合成，CSS mix-blend-mode 无法作用于单图层；
 * 而辅助 Viewer 的 globe 会把透明区域写成不透明 alpha=1，无法直接提取单图层透明度。
 * 因此这里直接按当前相机把目标影像 Provider 的可见瓦片投影绘制到透明 2D 画布，
 * 作为后处理着色器的叠加纹理 uOverlay；主场景隐藏原图层作为底图 colorTexture，
 * 由 Cesium.PostProcessStage 按 W3C 混合公式合成。同一时刻仅一个图层参与混合。
 */

import * as Cesium from 'cesium';
import type { LayerBlendMode } from '../../types';
import { SdkError } from '../../types/common';
import { buildBlendFragmentShader, isLayerBlendMode } from './cesium-blend-shader';
import type { CesiumLayerRecord } from './cesium-layers';

export interface CesiumBlendDeps {
  viewer: Cesium.Viewer;
  mapHost: HTMLElement;
  getLayerRecords: () => CesiumLayerRecord[];
  onLayerChange?: (id: string, mode: LayerBlendMode | 'normal') => void;
}

type BlendImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap | OffscreenCanvas;

interface TextureLike {
  destroy(): void;
}

const cesiumTextureApi = Cesium as unknown as {
  Texture: new (options: {
    context: unknown;
    source: HTMLCanvasElement;
    pixelFormat?: unknown;
    pixelDatatype?: unknown;
    flipY?: boolean;
  }) => TextureLike;
  PixelFormat: { RGBA: unknown };
  PixelDatatype: { UNSIGNED_BYTE: unknown };
};

interface ActiveBlend {
  layerId: string;
  mode: LayerBlendMode;
  opacity: number;
  layer: Cesium.ImageryLayer;
  originalShow: boolean;
  stage: Cesium.PostProcessStage;
  overlayCanvas: HTMLCanvasElement;
  overlayTexture: TextureLike;
  tileCache: Map<string, BlendImage>;
  signature: string;
  lastUpdate: number;
  generation: number;
  refreshing: boolean;
  disposed: boolean;
}

const EARTH_RADIUS = 6378137.0;
const WARP_GRID = 2;

function worldToWindow(scene: Cesium.Scene, cartesian: Cesium.Cartesian3): Cesium.Cartesian2 | undefined {
  const transforms = Cesium.SceneTransforms as unknown as {
    worldToWindowCoordinates?: (s: Cesium.Scene, p: Cesium.Cartesian3) => Cesium.Cartesian2 | undefined;
    wgs84ToWindowCoordinates?: (s: Cesium.Scene, p: Cesium.Cartesian3) => Cesium.Cartesian2 | undefined;
  };
  return transforms.worldToWindowCoordinates?.(scene, cartesian)
    ?? transforms.wgs84ToWindowCoordinates?.(scene, cartesian);
}

function projectLngLat(viewer: Cesium.Viewer, lng: number, lat: number): [number, number] | undefined {
  const win = worldToWindow(viewer.scene, Cesium.Cartesian3.fromDegrees(lng, lat, 0));
  return win && Number.isFinite(win.x) && Number.isFinite(win.y) ? [win.x, win.y] : undefined;
}

/**
 * 解 2D 仿射矩阵 [a, b, c, d, e, f]，使 (sx, sy) → (a*sx + c*sy + e, b*sx + d*sy + f)。
 * 使用 det(M) 而非 -det(M)，确保系数 a/b 与 c/d/e/f 的符号一致。
 */
export function solveAffineTransform(
  src: [[number, number], [number, number], [number, number]],
  dst: [[number, number], [number, number], [number, number]],
): [number, number, number, number, number, number] | null {
  const [[sx0, sy0], [sx1, sy1], [sx2, sy2]] = src;
  const [[dx0, dy0], [dx1, dy1], [dx2, dy2]] = dst;
  const det = sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1);
  if (Math.abs(det) < 1e-6) return null;
  const a = (dx0 * (sy1 - sy2) + dx1 * (sy2 - sy0) + dx2 * (sy0 - sy1)) / det;
  const b = (dy0 * (sy1 - sy2) + dy1 * (sy2 - sy0) + dy2 * (sy0 - sy1)) / det;
  const c = (dx0 * (sx2 - sx1) + dx1 * (sx0 - sx2) + dx2 * (sx1 - sx0)) / det;
  const d = (dy0 * (sx2 - sx1) + dy1 * (sx0 - sx2) + dy2 * (sx1 - sx0)) / det;
  const e = (dx0 * (sx1 * sy2 - sx2 * sy1) + dx1 * (sx2 * sy0 - sx0 * sy2) + dx2 * (sx0 * sy1 - sx1 * sy0)) / det;
  const f = (dy0 * (sx1 * sy2 - sx2 * sy1) + dy1 * (sx2 * sy0 - sx0 * sy2) + dy2 * (sx0 * sy1 - sx1 * sy0)) / det;
  return [a, b, c, d, e, f];
}

/** 仿射三角形贴图：把瓦片局部三角映射到屏幕三角，分片后近似透视投影 */
function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  img: BlendImage,
  src: [[number, number], [number, number], [number, number]],
  dst: [[number, number], [number, number], [number, number]],
): void {
  const matrix = solveAffineTransform(src, dst);
  if (!matrix) return;
  const [a, b, c, d, e, f] = matrix;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(dst[0][0], dst[0][1]);
  ctx.lineTo(dst[1][0], dst[1][1]);
  ctx.lineTo(dst[2][0], dst[2][1]);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

const mercY = (latDeg: number): number => {
  const lat = Math.max(-85.05112878, Math.min(85.05112878, latDeg)) * Math.PI / 180;
  return Math.log(Math.tan(Math.PI / 4 + lat / 2));
};
const mercLat = (y: number): number => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI;

export class CesiumBlendController {
  private active: ActiveBlend | null = null;
  private onPostRender = (): void => {
    const active = this.active;
    if (!active || active.disposed || active.refreshing) return;
    const sig = this.cameraSignature();
    if (sig === active.signature) return;
    const now = performance.now();
    if (now - active.lastUpdate < 150) return;
    active.signature = sig;
    active.lastUpdate = now;
    void this.refreshOverlayTexture(active);
  };

  constructor(private readonly deps: CesiumBlendDeps) {
    deps.viewer.scene.postRender.addEventListener(this.onPostRender);
  }

  getMode(id: string): LayerBlendMode {
    return this.active?.layerId === id ? this.active.mode : 'normal';
  }

  /** 对影像图层启用混合模式；mode='normal' 表示清除混合 */
  layerBlend(id: string, mode: LayerBlendMode, opts: { opacity?: number } = {}): void {
    if (!isLayerBlendMode(mode)) throw new SdkError('INVALID_CONFIG', `不支持的混合模式：${mode}`);
    if (mode === 'normal') {
      this.clearBlend(id);
      return;
    }
    const rec = this.deps.getLayerRecords().find((r) => r.id === id);
    if (!rec?.imagery) {
      throw new SdkError('INVALID_CONFIG', `混合模式后处理仅支持影像图层：${id}`);
    }
    const layer = rec.imagery;
    if (this.active && this.active.layerId !== id) this.clearBlend();

    const opacity = opts.opacity ?? layer.alpha;
    if (this.active && this.active.layerId === id) {
      const state = this.active;
      this.deps.viewer.scene.postProcessStages.remove(state.stage);
      state.overlayTexture = this.createOverlayTexture(state.overlayCanvas);
      state.stage = this.createStage(id, mode, state.overlayTexture, () => state.opacity);
      this.deps.viewer.scene.postProcessStages.add(state.stage);
      state.mode = mode;
      state.opacity = opacity;
      this.deps.onLayerChange?.(id, mode);
      return;
    }

    const originalShow = layer.show;
    layer.show = false;
    const overlayCanvas = document.createElement('canvas');
    overlayCanvas.width = 1;
    overlayCanvas.height = 1;
    const overlayTexture = this.createOverlayTexture(overlayCanvas);
    const state: ActiveBlend = {
      layerId: id,
      mode,
      opacity,
      layer,
      originalShow,
      stage: this.createStage(id, mode, overlayTexture, () => state.opacity),
      overlayCanvas,
      overlayTexture,
      tileCache: new Map(),
      signature: '',
      lastUpdate: 0,
      generation: 0,
      refreshing: false,
      disposed: false,
    };
    this.active = state;
    this.deps.viewer.scene.postProcessStages.add(state.stage);
    state.signature = this.cameraSignature();
    state.lastUpdate = performance.now();
    void this.refreshOverlayTexture(state);
    this.deps.onLayerChange?.(id, mode);
  }

  clearBlend(id?: string): boolean {
    const active = this.active;
    if (!active || (id !== undefined && active.layerId !== id)) return false;
    active.disposed = true;
    active.generation++;
    this.deps.viewer.scene.postProcessStages.remove(active.stage);
    active.layer.show = active.originalShow;
    active.overlayTexture.destroy();
    active.tileCache.clear();
    this.active = null;
    this.deps.onLayerChange?.(active.layerId, 'normal');
    return true;
  }

  dispose(): void {
    this.deps.viewer.scene.postRender.removeEventListener(this.onPostRender);
    this.clearBlend();
  }

  private cameraSignature(): string {
    const c = this.deps.viewer.camera;
    const canvas = this.deps.viewer.scene.canvas;
    const f = (n: number) => n.toFixed(3);
    return [
      f(c.positionWC.x), f(c.positionWC.y), f(c.positionWC.z),
      f(c.directionWC.x), f(c.directionWC.y), f(c.directionWC.z),
      canvas?.clientWidth ?? 0, canvas?.clientHeight ?? 0,
    ].join('|');
  }

  private createOverlayTexture(source: HTMLCanvasElement): TextureLike {
    const context = (this.deps.viewer.scene as unknown as { context: unknown }).context;
    return new cesiumTextureApi.Texture({
      context,
      source,
      pixelFormat: cesiumTextureApi.PixelFormat.RGBA,
      pixelDatatype: cesiumTextureApi.PixelDatatype.UNSIGNED_BYTE,
      flipY: true,
    });
  }

  private createStage(
    id: string,
    mode: LayerBlendMode,
    initialTexture: TextureLike,
    getOpacity: () => number,
  ): Cesium.PostProcessStage {
    const version = (Cesium as unknown as { VERSION?: string }).VERSION ?? '1.148';
    const [major, minor] = version.split('.').map(Number);
    const glslVersion: '300' | '100' = major > 1 || (major === 1 && (minor ?? 0) >= 120) ? '300' : '100';
    return new Cesium.PostProcessStage({
      name: `wgs-blend-${id}-${mode}`,
      fragmentShader: buildBlendFragmentShader(mode, glslVersion),
      uniforms: {
        // 直接传 Texture 实例：同步替换 sampler2D，避免 data URL 异步 decode 或 Canvas setter 的一帧竞态
        uOverlay: initialTexture,
        uOpacity: getOpacity,
      },
    });
  }

  private async refreshOverlayTexture(state: ActiveBlend): Promise<void> {
    if (state.refreshing) return;
    state.refreshing = true;
    try {
      await this.buildOverlayTexture(state);
    } finally {
      state.refreshing = false;
      // 刷新期间相机可能已变化，清空签名以在下一次 postRender 立即追赶最新视角
      state.signature = '';
    }
  }

  private async buildOverlayTexture(state: ActiveBlend): Promise<void> {
    const provider = state.layer.imageryProvider;
    const viewer = this.deps.viewer;
    const canvas = state.overlayCanvas;
    const w = viewer.scene.canvas?.clientWidth || this.deps.mapHost.clientWidth || 800;
    const h = viewer.scene.canvas?.clientHeight || this.deps.mapHost.clientHeight || 600;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx || !provider || (provider as unknown as { ready?: boolean }).ready === false) return;
    ctx.clearRect(0, 0, w, h);
    if (state.opacity <= 0) {
      this.publishTexture(state);
      return;
    }

    const tilingScheme = provider.tilingScheme;
    const rect = viewer.camera.computeViewRectangle(viewer.scene.globe.ellipsoid)
      ?? Cesium.Rectangle.fromDegrees(-180, -85, 180, 85);
    const carto = viewer.camera.positionCartographic;
    const frustum = viewer.camera.frustum as Cesium.PerspectiveFrustum | undefined;
    const fovy = frustum?.fovy ?? Math.PI / 3;
    const metersPerPixel = (2 * Math.max(50, carto.height) * Math.tan(fovy / 2)) / Math.max(1, h);
    const cosLat = Math.max(0.15, Math.cos(carto.latitude));
    const maxLevel = provider.maximumLevel ?? 18;
    const level0Width = (2 * Math.PI * EARTH_RADIUS * cosLat) / tilingScheme.getNumberOfXTilesAtLevel(0);
    const level = Math.max(0, Math.min(maxLevel, Math.round(
      Math.log2(level0Width / (Math.max(1, provider.tileWidth) * metersPerPixel)),
    )));

    const xCount = tilingScheme.getNumberOfXTilesAtLevel(level);
    const yCount = tilingScheme.getNumberOfYTilesAtLevel(level);
    const cornerCartos = [
      Cesium.Cartographic.fromRadians(rect.west, rect.south),
      Cesium.Cartographic.fromRadians(rect.west, rect.north),
      Cesium.Cartographic.fromRadians(rect.east, rect.south),
      Cesium.Cartographic.fromRadians(rect.east, rect.north),
    ];
    const indices = cornerCartos.map((c) => tilingScheme.positionToTileXY(c, level));
    const valid = indices.filter((p): p is Cesium.Cartesian2 => Boolean(p));
    if (!valid.length) { this.publishTexture(state); return; }
    const xs = valid.map((p) => p.x);
    const ys = valid.map((p) => p.y);
    const xMin = Math.max(0, Math.min(...xs));
    const xMax = Math.min(xCount - 1, Math.max(...xs));
    const yMin = Math.max(0, Math.min(...ys));
    const yMax = Math.min(yCount - 1, Math.max(...ys));
    if (xMax - xMin > 24 || yMax - yMin > 24) { this.publishTexture(state); return; }

    const generation = state.generation;
    const tasks: Array<Promise<void>> = [];
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        const key = `${level}/${x}/${y}`;
        let img = state.tileCache.get(key);
        if (!img) {
          tasks.push(Promise.resolve(provider.requestImage(x, y, level))
            .then((loaded) => {
              if (loaded) {
                if (state.tileCache.size >= 256) {
                  const oldest = state.tileCache.keys().next().value;
                  if (oldest !== undefined) state.tileCache.delete(oldest);
                }
                state.tileCache.set(key, loaded);
              }
              return loaded;
            })
            .catch(() => undefined)
            .then((loaded) => {
              if (loaded && !state.disposed && generation === state.generation) {
                this.drawTile(viewer, ctx, loaded, tilingScheme, x, y, level);
              }
            }));
        } else {
          this.drawTile(viewer, ctx, img, tilingScheme, x, y, level);
        }
      }
    }
    await Promise.all(tasks);
    if (!state.disposed && generation === state.generation) this.publishTexture(state);
  }

  private drawTile(
    viewer: Cesium.Viewer,
    ctx: CanvasRenderingContext2D,
    img: BlendImage,
    tilingScheme: Cesium.TilingScheme,
    x: number,
    y: number,
    level: number,
  ): void {
    const rect = tilingScheme.tileXYToRectangle(x, y, level);
    const isWebMercator = tilingScheme instanceof Cesium.WebMercatorTilingScheme;
    const west = Cesium.Math.toDegrees(rect.west);
    const east = Cesium.Math.toDegrees(rect.east);
    const south = Cesium.Math.toDegrees(rect.south);
    const north = Cesium.Math.toDegrees(rect.north);
    const yBottom = mercY(south);
    const yTop = mercY(north);
    const latAt = (v: number): number => isWebMercator
      ? mercLat(yBottom + (yTop - yBottom) * (1 - v))
      : south + (north - south) * (1 - v);

    const iw = 'width' in img ? img.width : 256;
    const ih = 'height' in img ? img.height : 256;
    if (iw <= 0 || ih <= 0) return;
    const grid: Array<Array<[number, number] | undefined>> = [];
    for (let j = 0; j <= WARP_GRID; j++) {
      const row: Array<[number, number] | undefined> = [];
      const v = j / WARP_GRID;
      const lat = latAt(v);
      for (let i = 0; i <= WARP_GRID; i++) {
        const u = i / WARP_GRID;
        row.push(projectLngLat(viewer, west + (east - west) * u, lat));
      }
      grid.push(row);
    }
    for (let j = 0; j < WARP_GRID; j++) {
      for (let i = 0; i < WARP_GRID; i++) {
        const p00 = grid[j][i];
        const p10 = grid[j][i + 1];
        const p01 = grid[j + 1][i];
        const p11 = grid[j + 1][i + 1];
        if (!p00 || !p10 || !p01 || !p11) continue;
        const s00: [number, number] = [(i / WARP_GRID) * iw, (j / WARP_GRID) * ih];
        const s10: [number, number] = [((i + 1) / WARP_GRID) * iw, (j / WARP_GRID) * ih];
        const s01: [number, number] = [(i / WARP_GRID) * iw, ((j + 1) / WARP_GRID) * ih];
        const s11: [number, number] = [((i + 1) / WARP_GRID) * iw, ((j + 1) / WARP_GRID) * ih];
        drawTexturedTriangle(ctx, img, [s00, s10, s11], [p00, p10, p11]);
        drawTexturedTriangle(ctx, img, [s00, s11, s01], [p00, p11, p01]);
      }
    }
  }

  private publishTexture(state: ActiveBlend): void {
    if (state.disposed) return;
    const old = state.overlayTexture;
    state.overlayTexture = this.createOverlayTexture(state.overlayCanvas);
    // uniforms setter 会将旧 Texture 加入 Cesium 的释放队列，此处无需重复 destroy
    state.stage.uniforms.uOverlay = state.overlayTexture;
    if (old === state.overlayTexture) old.destroy();
  }
}
