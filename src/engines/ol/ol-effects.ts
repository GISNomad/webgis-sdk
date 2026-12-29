/**
 * 纹理贴图与动态效果 · OpenLayers 实现
 * - 静态贴图走 OL ImageLayer / VectorLayer（参与统一图层管理）
 * - 动态效果走自定义 Layer.render(canvas)，由共享 RAF 驱动重绘
 * - 所有效果统一纳入 EffectEntry 注册表，支持 pauseEffect / resumeEffect / removeLayer
 */

import type { FrameState } from 'ol/Map';
import type BaseLayer from 'ol/layer/Base';
import Layer from 'ol/layer/Layer';
import VectorLayer from 'ol/layer/Vector';
import ImageLayer from 'ol/layer/Image';
import VectorSource from 'ol/source/Vector';
import ImageCanvasSource from 'ol/source/ImageCanvas';
import Feature from 'ol/Feature';
import Point from 'ol/geom/Point';
import LineString from 'ol/geom/LineString';
import MultiPoint from 'ol/geom/MultiPoint';
import Style from 'ol/style/Style';
import Fill from 'ol/style/Fill';
import Stroke from 'ol/style/Stroke';
import Icon from 'ol/style/Icon';
import CircleStyle from 'ol/style/Circle';
import { apply as applyTransform } from 'ol/transform';
import { fromLonLat, transformExtent } from 'ol/proj';

import { SdkError, type AutoFitInput, type EventHandler, type Bounds, type LngLat } from '../../types';
import type {
  EffectHandle,
  EffectController,
  FlowLineOptions,
  FlyLineOptions,
  ImageOverlayOptions,
  ImageTrackOptions,
  MarkerIconOptions,
  PatternFillOptions,
  PulsePointOptions,
  RadarScanOptions,
  SpriteAnimationOptions,
  VideoOverlayOptions,
  WaterWaveOptions,
  WktImageHandle,
  WktImageOptions,
} from '../../types/effects';
import { parseGeometryInput, geoJsonToOlGeometry } from './ol-analysis';
import {
  extentRectToPixel,
  isClipCapable,
  parseWktGeometry,
  traceGeometryPath,
} from './ol-wkt-image';

export interface EffectEngineHost {
  map: import('ol/Map').default;
  registerRawLayer(id: string, layer: BaseLayer): void;
  removeLayer(id: string): void;
  emit(event: string, payload?: unknown): void;
  fitWktBounds?(bounds: Bounds, autoFit?: AutoFitInput): void;
  getLayer?(id: string): unknown;
}

interface EffectEntry {
  id: string;
  type: string;
  layer: BaseLayer;
  paused: boolean;
  destroyed: boolean;
  opts: Record<string, unknown>;
  draw?: (ctx: CanvasRenderingContext2D, frame: FrameState, time: number) => void;
  tick?: (time: number) => void;
  cleanup?: () => void;
  listeners: Map<string, Set<EventHandler>>;
}

let effectSeq = 0;
const nextId = (prefix: string, id?: string) => id ?? `${prefix}-${++effectSeq}`;

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function hexToRgba(color: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  if (color.startsWith('#')) {
    const hex = color.slice(1);
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    const n = parseInt(full, 16);
    if (Number.isFinite(n) && full.length === 6) {
      return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
    }
  }
  const m = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  if (m) return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${a})`;
  return color;
}

/** 加载图片；测试环境无 Image 时立即 reject，由调用方使用兜底纹理 */
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new SdkError('SERVICE_LOAD_FAILED', '当前环境不支持 Image 加载'));
      return;
    }
    const img = new Image();
    if (!/^data:|^blob:/i.test(url)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new SdkError('SERVICE_LOAD_FAILED', `纹理图片加载失败：${url}`));
    img.src = url;
  });
}

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return { canvas, ctx: canvas.getContext('2d') };
}

/** 制作程序化斜线纹理，作为网络图片未就绪时的即时兜底 */
function proceduralPattern(size: number, color: string): CanvasPattern | null {
  const { canvas, ctx } = makeCanvas(size, size);
  if (!ctx) return null;
  ctx.fillStyle = hexToRgba(color, 0.14);
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = hexToRgba(color, 0.55);
  ctx.lineWidth = Math.max(1, size / 12);
  ctx.beginPath();
  ctx.moveTo(-size, size);
  ctx.lineTo(size, -size);
  ctx.moveTo(0, size * 2);
  ctx.lineTo(size * 2, 0);
  ctx.stroke();
  return ctx.createPattern(canvas, 'repeat');
}

function pixelOf(frame: FrameState, x: number, y: number): [number, number] {
  const p = applyTransform(frame.coordinateToPixelTransform, [x, y]);
  return [Number(p[0]), Number(p[1])];
}

function coordinateToPixel(frame: FrameState, lngLat: LngLat): [number, number] {
  const c = fromLonLat(lngLat);
  return pixelOf(frame, c[0], c[1]);
}

/** 将 GeoJSON 几何（WGS84）转成屏幕像素环数组 */
function geometryToPixels(frame: FrameState, geom: ReturnType<typeof parseGeometryInput>): number[][][] {
  const olGeom = geoJsonToOlGeometry(geom);
  const rings: number[][][] = [];
  const pushLine = (coords: number[][]) => {
    const pts = coords.map(([x, y]) => pixelOf(frame, x, y));
    if (pts.length) rings.push(pts);
  };
  const walk = (coords: unknown, depth: number) => {
    if (!Array.isArray(coords) || !coords.length) return;
    if (typeof coords[0] === 'number') {
      if (depth >= 2 && coords.length >= 2) pushLine([coords as unknown as number[]]);
      return;
    }
    if (typeof (coords[0] as unknown[])[0] === 'number') {
      pushLine(coords as number[][]);
      return;
    }
    for (const child of coords) walk(child, depth + 1);
  };
  walk((olGeom as unknown as { getCoordinates(): unknown }).getCoordinates(), 0);
  return rings;
}

function drawPath(ctx: CanvasRenderingContext2D, points: number[][]): void {
  if (points.length < 2) return;
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
}

function samplePolyline(points: number[][], spacing: number, offset = 0): Array<{ x: number; y: number; angle: number }> {
  if (points.length < 2 || spacing <= 0) return [];
  const out: Array<{ x: number; y: number; angle: number }> = [];
  let carry = offset % spacing;
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 0.001) continue;
    const angle = Math.atan2(dy, dx);
    for (let d = carry; d <= len; d += spacing) {
      const t = d / len;
      out.push({ x: x1 + dx * t, y: y1 + dy * t, angle });
    }
    carry = carry - len + spacing * Math.ceil((len - carry) / spacing);
    while (carry >= spacing) carry -= spacing;
  }
  return out;
}

export class OlEffectsController implements EffectController {
  private host: EffectEngineHost;
  private entries = new Map<string, EffectEntry>();
  private rafId: number | null = null;
  private destroyed = false;

  constructor(host: EffectEngineHost) {
    this.host = host;
  }

  private makeHandle(entry: EffectEntry): EffectHandle {
    const controller = this;
    return {
      get id() { return entry.id; },
      get effectType() { return entry.type; },
      get paused() { return entry.paused; },
      get destroyed() { return entry.destroyed; },
      remove: () => this.remove(entry.id),
      update: (next) => this.update(entry.id, next),
      on: (event, cb) => {
        if (!entry.listeners.has(event)) entry.listeners.set(event, new Set());
        entry.listeners.get(event)!.add(cb);
      },
      off: (event, cb) => { entry.listeners.get(event)?.delete(cb); },
      pause: () => { controller.pauseEffect(entry.id); },
      resume: () => { controller.resumeEffect(entry.id); },
      stop: () => this.remove(entry.id),
    };
  }

  private register(
    id: string,
    type: string,
    layer: BaseLayer,
    opts: Record<string, unknown>,
    extra: Pick<EffectEntry, 'draw' | 'tick' | 'cleanup'> = {},
  ): EffectHandle {
    if (this.entries.has(id)) throw new SdkError('INVALID_CONFIG', `效果 ID 已存在：${id}`);
    const entry: EffectEntry = {
      id, type, layer, opts, paused: Boolean(opts.paused), destroyed: false,
      listeners: new Map(), ...extra,
    };
    this.entries.set(id, entry);
    this.host.registerRawLayer(id, layer);
    this.syncAnimation();
    return this.makeHandle(entry);
  }

  private syncAnimation(): void {
    if (this.destroyed) return;
    const active = Array.from(this.entries.values()).some((e) => !e.paused && !e.destroyed && (e.draw || e.tick));
    if (active && this.rafId === null && typeof requestAnimationFrame === 'function') {
      const loop = () => {
        if (this.destroyed) return;
        this.redraw();
        const still = Array.from(this.entries.values()).some((e) => !e.paused && !e.destroyed && (e.draw || e.tick));
        this.rafId = still ? requestAnimationFrame(loop) : null;
      };
      this.rafId = requestAnimationFrame(loop);
    } else if (!active && this.rafId !== null) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private redraw(): void {
    const time = nowMs();
    let needRender = false;
    for (const entry of this.entries.values()) {
      if (entry.destroyed || entry.paused || !entry.layer.getVisible()) continue;
      if (entry.tick) entry.tick(time);
      // draw 型 canvas 效果需要每帧随时间戳重绘，不能只在 tick 存在时请求地图渲染
      if (entry.tick || entry.draw) needRender = true;
    }
    if (needRender) this.host.map.render();
  }

  pauseEffect(id: string): boolean {
    const e = this.entries.get(id);
    if (!e || e.destroyed) return false;
    e.paused = true;
    e.listeners.get('pause')?.forEach((cb) => cb({ id }));
    this.syncAnimation();
    this.host.map.render();
    return true;
  }

  resumeEffect(id: string): boolean {
    const e = this.entries.get(id);
    if (!e || e.destroyed) return false;
    e.paused = false;
    e.listeners.get('resume')?.forEach((cb) => cb({ id }));
    this.syncAnimation();
    this.host.map.render();
    return true;
  }

  private update(id: string, next: Record<string, unknown>): void {
    const e = this.entries.get(id);
    if (!e || e.destroyed) return;
    Object.assign(e.opts, next);
    if (typeof next.visible === 'boolean') e.layer.setVisible(next.visible);
    if (typeof next.opacity === 'number') e.layer.setOpacity(next.opacity);
    if (typeof next.zIndex === 'number') e.layer.setZIndex(next.zIndex);
    // 同步 getLayer() 元数据，保证图层面板与 handle.update 读数一致
    const rec = this.host.getLayer?.(id) as { opacity?: number; visible?: boolean; name?: string } | undefined;
    if (rec) {
      if (typeof next.visible === 'boolean') rec.visible = next.visible;
      if (typeof next.opacity === 'number') rec.opacity = next.opacity;
      if (typeof next.name === 'string') rec.name = next.name;
    }
    if (typeof next.paused === 'boolean') (next.paused ? this.pauseEffect : this.resumeEffect).call(this, id);
    e.layer.changed();
    this.host.map.render();
  }

  private remove(id: string): void {
    const e = this.entries.get(id);
    if (!e || e.destroyed) return;
    e.destroyed = true;
    e.cleanup?.();
    this.entries.delete(id);
    this.host.removeLayer(id);
    this.syncAnimation();
  }

  private canvasLayer(
    opts: Record<string, unknown>,
    id: string,
    draw: EffectEntry['draw'],
    tick?: EffectEntry['tick'],
  ): EffectHandle {
    // OL 的 CompositeMapRenderer 只按 DOM 顺序堆叠 layer.render() 返回的元素，
    // 不会为返回元素补绝对定位；必须自带 .ol-layer 容器与像素比变换，
    // 否则多个 canvas 会按行内流排布、互相错开到视口外。
    const container = document.createElement('div');
    container.className = 'ol-layer';
    container.style.position = 'absolute';
    container.style.width = '100%';
    container.style.height = '100%';
    container.style.pointerEvents = 'none';
    const canvas = document.createElement('canvas');
    canvas.dataset.effectId = id;
    canvas.style.position = 'absolute';
    canvas.style.left = '0';
    canvas.style.top = '0';
    canvas.style.transformOrigin = 'top left';
    container.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const layer = new Layer({
      render: (frame) => {
        const size = frame.size ?? [1, 1];
        const ratio = frame.pixelRatio || 1;
        const w = Math.max(1, Math.round(size[0] * ratio));
        const h = Math.max(1, Math.round(size[1] * ratio));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        canvas.style.width = `${size[0]}px`;
        canvas.style.height = `${size[1]}px`;
        canvas.style.transform = `matrix(${ratio}, 0, 0, ${ratio}, 0, 0)`;
        container.style.opacity = String(layer.getOpacity());
        const zIndex = layer.getZIndex();
        container.style.zIndex = zIndex === undefined ? '' : String(zIndex);
        if (ctx) {
          const entry = this.entries.get(id);
          // 暂停时冻结最后一帧：不清空、不重绘，避免 pause 之后 OL 追加的 map.render()
          // 把画布擦成空白或产生额外一帧像素变化。
          if (entry && !entry.paused) {
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            ctx.clearRect(0, 0, size[0], size[1]);
            if (draw) draw(ctx, frame, nowMs());
          }
        }
        return container;
      },
    });
    layer.set('id', id);
    layer.setOpacity(typeof opts.opacity === 'number' ? opts.opacity : 1);
    if (typeof opts.zIndex === 'number') layer.setZIndex(opts.zIndex);
    if (opts.visible === false) layer.setVisible(false);
    return this.register(id, opts.__type as string ?? 'effect', layer, opts, { draw, tick });
  }

 // ---------- 面填充纹理 ----------
  addPatternFill(wkt: string, imgUrl: string, opts: PatternFillOptions = {}): EffectHandle {
    const id = nextId('pattern-fill', opts.id);
    const geom = parseGeometryInput(wkt);
    const color = opts.fallbackColor ?? '#2563eb';
    const tileSize = opts.tileSize ?? 32;
    const source = new VectorSource({ features: [new Feature({ geometry: geoJsonToOlGeometry(geom) })] });
    const layer = new VectorLayer({
      source,
      style: () => {
        const scale = opts.adaptive === false ? 1 : Math.max(0.5, Math.min(3, 1 / ((this.host.map.getView().getResolution() ?? 1) / 1000)));
        const pattern = proceduralPattern(Math.round(tileSize * scale), color);
        return new Style({
          fill: new Fill({ color: pattern ?? hexToRgba(color, 0.2) }),
          stroke: new Stroke({
            color: opts.strokeColor ?? color,
            width: opts.strokeWidth ?? 1.5,
          }),
        });
      },
    });
    layer.set('id', id);
    const handle = this.register(id, 'pattern-fill', layer, { ...opts, __type: 'pattern-fill' });
    if (imgUrl) {
      loadImage(imgUrl).then((img) => {
        if (handle.destroyed) return;
        layer.setStyle(() => {
          const { canvas, ctx } = makeCanvas(tileSize, tileSize);
          if (ctx) ctx.drawImage(img, 0, 0, tileSize, tileSize);
          const pattern = ctx?.createPattern(canvas, 'repeat');
          return new Style({
            fill: new Fill({ color: pattern ?? hexToRgba(color, 0.2) }),
            stroke: new Stroke({ color: opts.strokeColor ?? color, width: opts.strokeWidth ?? 1.5 }),
          });
        });
        this.host.map.render();
      }).catch(() => {
        // 网络图片失败时保留程序化兜底纹理
      });
    }
    return handle;
  }

 // ---------- 沿线贴图 ----------
  addWktImageTrack(wkt: string, imgUrl: string, opts: ImageTrackOptions = {}): EffectHandle {
    const id = nextId('image-track', opts.id);
    const geom = parseGeometryInput(wkt);
    const spacing = opts.spacing ?? 40;
    const width = opts.width ?? 24;
    const height = opts.height ?? 24;
    let image: HTMLImageElement | null = null;
    // 使用 canvas 层直接沿线绘制，避免地理坐标反复换算造成的漂移
    const handle = this.canvasLayer({ ...opts, __type: 'image-track' }, id, (ctx, frame) => {
      const line = geom instanceof LineString ? geom : null;
      if (!line) return;
      const points = geometryToPixels(frame, line)[0] ?? [];
      const samples = samplePolyline(points, spacing, opts.offset ?? 0);
      for (const s of samples) {
        ctx.save();
        ctx.translate(s.x, s.y);
        if (opts.followLine !== false) ctx.rotate(s.angle);
        if (image) ctx.drawImage(image, -width / 2, -height / 2, width, height);
        else {
          ctx.fillStyle = '#2563eb';
          ctx.beginPath();
          ctx.arc(0, 0, Math.min(width, height) / 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    });
    if (imgUrl) {
      loadImage(imgUrl).then((img) => {
        image = img;
        handle.update({ __imageLoaded: true });
      }).catch(() => { /* 保留圆点兜底 */ });
    }
    return handle;
  }

 // ---------- 图片 / 地面贴图 ----------
  addImageOverlay(bounds: Bounds, imgUrl: string, opts: ImageOverlayOptions = {}): EffectHandle {
    const id = nextId('image-overlay', opts.id);
    const rotation = (opts.rotation ?? 0) * Math.PI / 180;
    const extent3857 = transformExtent(bounds, 'EPSG:4326', 'EPSG:3857') as [number, number, number, number];
    let image: HTMLImageElement | null = null;
    const source = new ImageCanvasSource({
      canvasFunction: (extent, _resolution, pixelRatio, size) => {
        const { canvas, ctx } = makeCanvas(size[0] * pixelRatio, size[1] * pixelRatio);
        if (!ctx) return canvas;
        // 将图片精确拉伸到 bounds 对应的像素矩形，而不是铺满整个视口
        const rect = extentRectToPixel(extent as [number, number, number, number], size as [number, number], pixelRatio, extent3857);
        ctx.save();
        ctx.beginPath();
        ctx.rect(rect.x, rect.y, rect.w, rect.h);
        ctx.clip();
        ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
        ctx.rotate(rotation);
        if (image) ctx.drawImage(image, -rect.w / 2, -rect.h / 2, rect.w, rect.h);
        else {
          ctx.fillStyle = 'rgba(37, 99, 235, 0.22)';
          ctx.fillRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h);
          ctx.strokeStyle = '#2563eb';
          ctx.lineWidth = 2 * pixelRatio;
          ctx.strokeRect(-rect.w / 2, -rect.h / 2, rect.w, rect.h);
        }
        ctx.restore();
        return canvas;
      },
    });
    const layer = new ImageLayer({
      source,
      opacity: opts.opacity ?? 1,
      visible: opts.visible !== false,
      zIndex: opts.zIndex,
    });
    layer.set('id', id);
    const handle = this.register(id, 'image-overlay', layer, { ...opts, __type: 'image-overlay' });
    loadImage(imgUrl).then((img) => {
      image = img;
      source.changed();
      this.host.map.render();
    }).catch(() => { /* 保留占位框 */ });
    return handle;
  }

  // ---------- WKT 卫星快视图贴图 ----------
  addWktImage(wkt: string, imgUrl: string, opts: WktImageOptions = {}): WktImageHandle {
    let parsed = parseWktGeometry(wkt, opts.dataProjection);
    let clipToWkt = Boolean(opts.clipToWkt);
    let rotation = (opts.rotation ?? 0) * Math.PI / 180;
    let outline = Boolean(opts.outline);
    let outlineColor = opts.outlineColor ?? '#22c55e';
    let image: HTMLImageElement | null = null;
    const id = nextId('wkt-image', opts.id);

    const source = new ImageCanvasSource({
      canvasFunction: (extent, _resolution, pixelRatio, size) => {
        const { canvas, ctx } = makeCanvas(size[0] * pixelRatio, size[1] * pixelRatio);
        if (!ctx) return canvas;
        const viewExtent = extent as [number, number, number, number];
        const viewSize = size as [number, number];
        const rect = extentRectToPixel(viewExtent, viewSize, pixelRatio, parsed.extent3857);
        if (rect.w <= 0 || rect.h <= 0) return canvas;

        if (rect.x < canvas.width && rect.x + rect.w > 0 && rect.y < canvas.height && rect.y + rect.h > 0) {
          ctx.save();
          ctx.beginPath();
          if (clipToWkt && isClipCapable(parsed.geometry3857.getType())) {
            traceGeometryPath(ctx, parsed.geometry3857, viewExtent, viewSize, pixelRatio);
            ctx.clip('evenodd');
          } else {
            ctx.rect(rect.x, rect.y, rect.w, rect.h);
            ctx.clip();
          }
          if (rotation) {
            const cx = rect.x + rect.w / 2;
            const cy = rect.y + rect.h / 2;
            ctx.translate(cx, cy);
            ctx.rotate(rotation);
            ctx.translate(-cx, -cy);
          }
          if (image) {
            ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h);
          } else {
            ctx.fillStyle = opts.placeholderColor ?? 'rgba(37, 99, 235, 0.24)';
            ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
            ctx.strokeStyle = outlineColor;
            ctx.lineWidth = 2 * pixelRatio;
            ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
            ctx.beginPath();
            ctx.moveTo(rect.x, rect.y);
            ctx.lineTo(rect.x + rect.w, rect.y + rect.h);
            ctx.moveTo(rect.x + rect.w, rect.y);
            ctx.lineTo(rect.x, rect.y + rect.h);
            ctx.stroke();
          }
          ctx.restore();
        }

        if (outline) {
          ctx.save();
          ctx.beginPath();
          traceGeometryPath(ctx, parsed.geometry3857, viewExtent, viewSize, pixelRatio);
          ctx.strokeStyle = outlineColor;
          ctx.lineWidth = 2 * pixelRatio;
          ctx.stroke();
          ctx.restore();
        }
        return canvas;
      },
    });

    const layer = new ImageLayer({
      source,
      opacity: opts.opacity ?? 1,
      visible: opts.visible !== false,
      zIndex: opts.zIndex,
    });
    layer.set('id', id);
    layer.set('name', opts.name ?? '卫星快视图');
    // 与旧包 addImage2Layer 一致：同 id 重复调用直接替换旧贴图
    if (this.entries.has(id)) this.remove(id);
    const base = this.register(id, 'wkt-image', layer, { ...opts, wkt, __type: 'wkt-image' });
    const entry = this.entries.get(id)!;
    const refresh = () => { source.changed(); this.host.map.render(); };
    loadImage(imgUrl).then((img) => {
      if (!entry.destroyed) { image = img; refresh(); }
    }).catch(() => { /* 保留占位框 */ });
    if (opts.autoFit !== false) this.host.fitWktBounds?.(parsed.bounds, opts.autoFit ?? true);

    const setImage = (nextUrl: string) => {
      image = null;
      refresh();
      loadImage(nextUrl).then((img) => {
        if (!entry.destroyed) { image = img; refresh(); }
      }).catch(() => { /* 保留占位框 */ });
    };
    const setWkt = (nextWkt: string, nextOpts?: { dataProjection?: string; clipToWkt?: boolean; autoFit?: AutoFitInput }) => {
      parsed = parseWktGeometry(nextWkt, nextOpts?.dataProjection ?? opts.dataProjection);
      if (typeof nextOpts?.clipToWkt === 'boolean') clipToWkt = nextOpts.clipToWkt;
      entry.opts.wkt = nextWkt;
      refresh();
      if (nextOpts?.autoFit !== false) this.host.fitWktBounds?.(parsed.bounds, nextOpts?.autoFit ?? true);
    };
    const baseUpdate = base.update;
    Object.assign(base, {
      update: (next: Record<string, unknown>) => {
        baseUpdate(next);
        if (typeof next.wkt === 'string') setWkt(next.wkt, { autoFit: false });
        if (typeof next.clipToWkt === 'boolean') { clipToWkt = next.clipToWkt; refresh(); }
        if (typeof next.rotation === 'number') { rotation = next.rotation * Math.PI / 180; refresh(); }
        if (typeof next.outline === 'boolean') { outline = next.outline; refresh(); }
        if (typeof next.outlineColor === 'string') { outlineColor = next.outlineColor; refresh(); }
        if (typeof next.imgUrl === 'string') setImage(next.imgUrl);
      },
      setImage,
      setWkt,
      getBounds: () => [...parsed.bounds] as Bounds,
      getWkt: () => String(entry.opts.wkt ?? wkt),
      fit: () => this.host.fitWktBounds?.(parsed.bounds, true),
    });
    return base as WktImageHandle;
  }

 // ---------- 图标点 ----------
  addMarkerIcon(lng: number, lat: number, iconUrl: string, opts: MarkerIconOptions = {}): EffectHandle {
    const id = nextId('marker-icon', opts.id);
    const feature = new Feature({ geometry: new Point(fromLonLat([lng, lat])) });
    feature.setId(id);
    const source = new VectorSource({ features: [feature] });
    const anchor = opts.anchor ?? [0.5, 1];
    const scale = opts.scale ?? 1;
    const style = new Style({
      image: new Icon({
        src: iconUrl,
        anchor,
        // OL10 Icon 不允许同时传 width/height 与 scale
        ...(opts.size ? { width: opts.size[0], height: opts.size[1] } : { scale }),
        rotation: ((opts.rotation ?? 0) * Math.PI) / 180,
        rotateWithView: false,
        opacity: opts.opacity ?? 1,
        ...(opts.offset ? { offset: opts.offset, offsetX: opts.offset[0], offsetY: opts.offset[1] } : {}),
      }),
    });
    const layer = new VectorLayer({
      source,
      style,
      opacity: opts.opacity ?? 1,
      visible: opts.visible !== false,
      zIndex: opts.zIndex,
    });
    layer.set('id', id);
    return this.register(id, 'marker-icon', layer, { ...opts, __type: 'marker-icon' });
  }

 // ---------- 序列帧精灵动画 ----------
  addSpriteAnimation(lng: number, lat: number, frames: string[], opts: SpriteAnimationOptions = {}): EffectHandle {
    const id = nextId('sprite', opts.id);
    const fps = opts.fps ?? 8;
    const speed = opts.speed ?? 1;
    const [fw, fh] = opts.frameSize ?? [32, 32];
    const images: Array<HTMLImageElement | null> = frames.map(() => null);
    const handle = this.canvasLayer({ ...opts, __type: 'sprite-animation' }, id, (ctx, frame, time) => {
      if (!frames.length) return;
      const [x, y] = coordinateToPixel(frame, [lng, lat]);
      const idx = Math.floor((time / 1000) * fps * speed) % frames.length;
      const img = images[idx];
      if (img) ctx.drawImage(img, x - fw / 2, y - fh / 2, fw, fh);
      else {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(x, y, (Math.min(fw, fh) / 2) * (0.75 + 0.25 * Math.sin(time / 120)), 0, Math.PI * 2);
        ctx.fill();
      }
    });
    frames.forEach((url, i) => {
      loadImage(url).then((img) => {
        images[i] = img;
        handle.update({ __frameLoaded: i });
      }).catch(() => { /* 保留兜底圆形 */ });
    });
    return handle;
  }

 // ---------- 视频贴图 ----------
  addVideoOverlay(bounds: Bounds, videoUrl: string, opts: VideoOverlayOptions = {}): EffectHandle {
    const id = nextId('video-overlay', opts.id);
    const rotation = ((opts.rotation ?? 0) * Math.PI) / 180;
    let video: HTMLVideoElement | null = null;
    if (typeof document !== 'undefined') {
      const el = document.createElement('video');
      el.src = videoUrl;
      el.crossOrigin = 'anonymous';
      el.muted = opts.muted !== false;
      el.loop = opts.loop !== false;
      el.autoplay = opts.autoPlay !== false;
      el.playsInline = true;
      video = el;
      if (opts.autoPlay !== false && typeof el.play === 'function') el.play().catch(() => { /* 自动播放可能被策略阻止 */ });
    }
    const source = new ImageCanvasSource({
      canvasFunction: (_extent, _resolution, pixelRatio, size) => {
        const { canvas, ctx } = makeCanvas(size[0] * pixelRatio, size[1] * pixelRatio);
        if (!ctx) return canvas;
        ctx.save();
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(rotation);
        if (video && video.readyState >= 2) ctx.drawImage(video, -canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
        else {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
          ctx.fillRect(-canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
          ctx.fillStyle = '#f8fafc';
          ctx.font = `${16 * pixelRatio}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('VIDEO', 0, 0);
        }
        ctx.restore();
        return canvas;
      },
    });
    const layer = new ImageLayer({
      source,
      extent: transformExtent(bounds, 'EPSG:4326', 'EPSG:3857'),
      opacity: opts.opacity ?? 1,
      visible: opts.visible !== false,
      zIndex: opts.zIndex,
    });
    layer.set('id', id);
    return this.register(id, 'video-overlay', layer, { ...opts, __type: 'video-overlay' }, {
      tick: () => { source.changed(); },
      cleanup: () => {
        if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
      },
    });
  }

 // ---------- 流动光效线 ----------
  addFlowLine(wkt: string, opts: FlowLineOptions = {}): EffectHandle {
    const id = nextId('flow-line', opts.id);
    const geom = parseGeometryInput(wkt);
    const color = opts.color ?? '#38bdf8';
    const width = opts.width ?? 3;
    const speed = opts.speed ?? 80;
    const trail = opts.trailLength ?? 60;
    const count = Math.max(1, opts.count ?? 3);
    const glow = opts.glow ?? 8;
    return this.canvasLayer({ ...opts, __type: 'flow-line' }, id, (ctx, frame, time) => {
      const rings = geometryToPixels(frame, geom);
      for (const pts of rings) {
        if (pts.length < 2) continue;
        ctx.save();
        ctx.strokeStyle = hexToRgba(color, 0.35);
        ctx.lineWidth = Math.max(1, width * 0.6);
        ctx.beginPath(); drawPath(ctx, pts); ctx.stroke();
        let total = 0;
        const segLen: number[] = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
          segLen.push(l); total += l;
        }
        if (total < 1) { ctx.restore(); continue; }
        const headDist = ((time / 1000) * speed) % (total + trail);
        for (let k = 0; k < count; k++) {
          const head = ((headDist + (total / count) * k) % (total + trail)) - trail;
          const start = Math.max(0, head - trail);
          const end = Math.min(total, head);
          if (end <= start) continue;
          const sample = (d: number): [number, number] => {
            let acc = 0;
            for (let i = 0; i < segLen.length; i++) {
              if (acc + segLen[i] >= d) {
                const t = segLen[i] > 0 ? (d - acc) / segLen[i] : 0;
            return [
              pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
              pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t,
            ] as [number, number];
              }
              acc += segLen[i];
            }
            return pts[pts.length - 1] as [number, number];
          };
          const steps = 12;
          ctx.lineCap = 'round';
          ctx.shadowColor = color;
          ctx.shadowBlur = glow;
          for (let s = 0; s < steps; s++) {
            const d1 = start + (end - start) * (s / steps);
            const d2 = start + (end - start) * ((s + 1) / steps);
            const p1 = sample(d1); const p2 = sample(d2);
            ctx.strokeStyle = hexToRgba(color, 0.08 + 0.92 * (s / steps));
            ctx.lineWidth = width * (0.4 + 0.6 * (s / steps));
            ctx.beginPath();
            ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]);
            ctx.stroke();
          }
          const hp = sample(end);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(hp[0], hp[1], width, 0, Math.PI * 2); ctx.fill();
          ctx.shadowBlur = 0;
        }
        ctx.restore();
      }
    });
  }

 // ---------- 脉冲扩散点 ----------
  addPulsePoint(lng: number, lat: number, opts: PulsePointOptions = {}): EffectHandle {
    const id = nextId('pulse-point', opts.id);
    const color = opts.color ?? '#ef4444';
    const maxRadius = opts.maxRadius ?? 60;
    const duration = opts.duration ?? 1800;
    const rings = Math.max(1, opts.rings ?? 3);
    const centerRadius = opts.centerRadius ?? 5;
    return this.canvasLayer({ ...opts, __type: 'pulse-point' }, id, (ctx, frame, time) => {
      const [x, y] = coordinateToPixel(frame, [lng, lat]);
      ctx.save();
      for (let i = 0; i < rings; i++) {
        const phase = ((time / duration) + i / rings) % 1;
        const r = maxRadius * phase;
        ctx.strokeStyle = hexToRgba(color, (1 - phase) * 0.85);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, centerRadius, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  }

 // ---------- 飞线 ----------
  addFlyLine(from: LngLat, to: LngLat, opts: FlyLineOptions = {}): EffectHandle {
    const id = nextId('fly-line', opts.id);
    const color = opts.color ?? '#f97316';
    const arcHeight = opts.arcHeight ?? 80;
    const duration = opts.duration ?? 2500;
    const trailRatio = opts.trailRatio ?? 0.28;
    const loop = opts.loop !== false;
    const width = opts.width ?? 2.5;
    const glow = opts.glow ?? 10;
    return this.canvasLayer({ ...opts, __type: 'fly-line' }, id, (ctx, frame, time) => {
      const p0 = coordinateToPixel(frame, from);
      const p1 = coordinateToPixel(frame, to);
      const dist = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const lift = Math.min(arcHeight, Math.max(24, dist * 0.35));
      const cx = (p0[0] + p1[0]) / 2;
      const cy = (p0[1] + p1[1]) / 2 - lift;
      const at = (t: number): [number, number] => [
        (1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * cx + t * t * p1[0],
        (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * cy + t * t * p1[1],
      ];
      ctx.save();
      ctx.strokeStyle = hexToRgba(color, 0.35);
      ctx.lineWidth = Math.max(1, width * 0.6);
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]); ctx.quadraticCurveTo(cx, cy, p1[0], p1[1]); ctx.stroke();
      const phase = (time % duration) / duration;
      const headT = loop ? phase : Math.min(1, phase);
      const tailT = Math.max(0, headT - trailRatio);
      ctx.shadowColor = color;
      ctx.shadowBlur = glow;
      const steps = 20;
      for (let i = 0; i < steps; i++) {
        const t1 = tailT + (headT - tailT) * (i / steps);
        const t2 = tailT + (headT - tailT) * ((i + 1) / steps);
        const a = at(t1); const b = at(t2);
        ctx.strokeStyle = hexToRgba(color, 0.05 + 0.95 * (i / steps));
        ctx.lineWidth = width * (0.4 + 0.8 * (i / steps));
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      const hp = at(headT);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(hp[0], hp[1], width * 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  }

 // ---------- 雷达扫描 ----------
  addRadarScan(lng: number, lat: number, opts: RadarScanOptions = {}): EffectHandle {
    const id = nextId('radar-scan', opts.id);
    const color = opts.color ?? '#22c55e';
    const radius = opts.radius ?? 90;
    const duration = opts.duration ?? 3000;
    const rings = Math.max(1, opts.rings ?? 3);
    const startAngle = ((opts.startAngle ?? 0) * Math.PI) / 180;
    const mode = opts.mode ?? '2d';
    return this.canvasLayer({ ...opts, __type: 'radar-scan' }, id, (ctx, frame, time) => {
      const [x, y] = coordinateToPixel(frame, [lng, lat]);
      const scaleY = mode === '3d' ? 0.55 : 1;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, scaleY);
      for (let i = 1; i <= rings; i++) {
        ctx.strokeStyle = hexToRgba(color, 0.32);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(0, 0, (radius * i) / rings, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(-radius, 0); ctx.lineTo(radius, 0);
      ctx.moveTo(0, -radius); ctx.lineTo(0, radius); ctx.stroke();
      const angle = startAngle + ((time % duration) / duration) * Math.PI * 2 - Math.PI / 2;
      const sweep = Math.PI / 4;
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      grad.addColorStop(0, hexToRgba(color, 0.55));
      grad.addColorStop(1, hexToRgba(color, 0.02));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius, angle - sweep, angle);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = hexToRgba(color, 0.95);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius); ctx.stroke();
      ctx.restore();
    });
  }

 // ---------- 水面波纹 ----------
  addWaterWave(wkt: string, opts: WaterWaveOptions = {}): EffectHandle {
    const id = nextId('water-wave', opts.id);
    const geom = parseGeometryInput(wkt);
    const color = opts.color ?? '#0ea5e9';
    const spacing = opts.spacing ?? 18;
    const speed = opts.speed ?? 30;
    const amplitude = opts.amplitude ?? 4;
    const fillColor = opts.fillColor ?? hexToRgba(color, 0.22);
    return this.canvasLayer({ ...opts, __type: 'water-wave' }, id, (ctx, frame, time) => {
      const rings = geometryToPixels(frame, geom);
      if (!rings.length) return;
      ctx.save();
      ctx.beginPath();
      for (const pts of rings) {
        if (pts.length < 3) continue;
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
      }
      ctx.fillStyle = fillColor;
      ctx.fill();
      ctx.clip();
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const pts of rings) for (const [px, py] of pts) {
        minX = Math.min(minX, px); minY = Math.min(minY, py);
        maxX = Math.max(maxX, px); maxY = Math.max(maxY, py);
      }
      const phase = ((time / 1000) * speed) % spacing;
      ctx.strokeStyle = hexToRgba(color, 0.7);
      ctx.lineWidth = 1.5;
      for (let y = minY - spacing + phase; y <= maxY + spacing; y += spacing) {
        ctx.beginPath();
        for (let x = minX; x <= maxX + 8; x += 8) {
          const wy = y + Math.sin((x + time / 30) / 18) * amplitude;
          if (x === minX) ctx.moveTo(x, wy); else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.rafId);
    this.rafId = null;
    for (const id of [...this.entries.keys()]) this.remove(id);
  }
}

export type { CircleStyle, Icon, MultiPoint, Style };
