/**
 * MapLibre 纹理与动效：Canvas 动画中枢（按 map.project 实时投影，兼容旋转/俯仰）+ 原生 image source 覆盖。
 * 每种动效返回统一 EffectHandle（pause / resume / stop），并由引擎统一登记生命周期。
 */

import type * as maplibregl from 'maplibre-gl';
import type {
  Bounds, EffectHandle, EventHandler, FlowLineOptions, FlyLineOptions, GeoJsonGeometry, ImageOverlayOptions,
  ImageTrackOptions, LngLat, MarkerIconOptions, PatternFillOptions, PulsePointOptions,
  RadarScanOptions, SpriteAnimationOptions, VideoOverlayOptions, WaterWaveOptions,
  WktImageHandle, WktImageOptions,
} from '../../types';
import { parseWkt } from '../../shared/wkt-parser';
import { nextId, onMapEvents, whenStyleReady } from './maplibre-utils';
import type { MapLibreLayerManager } from './maplibre-layers';

type MLMap = maplibregl.Map;

export interface MapLibreEffectHost {
  readonly map: MLMap;
  readonly mapHost: HTMLElement;
  readonly layers: MapLibreLayerManager;
}

interface FxEntry {
  id: string;
  paused: boolean;
  stopped: boolean;
  handle: EffectHandle;
  draw(ctx: CanvasRenderingContext2D, now: number, project: (ll: LngLat) => [number, number]): void;
}

const FX = new Map<string, FxEntry>();

/** 构造完整 EffectHandle 契约（pause / resume / stop / update / on / off / destroyed） */
function makeEffectHandle(
  id: string,
  effectType: string,
  pause: () => void,
  resume: () => void,
  stop: () => void,
): EffectHandle {
  const listeners = new Map<string, Set<EventHandler>>();
  const emit = (event: string, payload?: unknown): void => listeners.get(event)?.forEach((cb) => cb(payload as never));
  const handle: EffectHandle = {
    id, effectType,
    paused: false,
    destroyed: false,
    pause: () => { handle.paused = true; pause(); emit('pause'); },
    resume: () => { handle.paused = false; resume(); emit('resume'); },
    update: (opts) => emit('update', opts),
    on: (event, cb) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
    },
    off: (event, cb) => listeners.get(event)?.delete(cb),
    stop: () => {
      if (handle.destroyed) return;
      handle.destroyed = true;
      handle.paused = true;
      stop();
      emit('stop');
      listeners.clear();
    },
    remove: () => handle.stop(),
  };
  return handle;
}
let canvas: HTMLCanvasElement | null = null;
let raf = 0;

function ensureCanvas(host: MapLibreEffectHost): HTMLCanvasElement {
  if (canvas && canvas.isConnected) return canvas;
  canvas = document.createElement('canvas');
  canvas.className = 'wgs-ml-effects-canvas';
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:22;';
  host.mapHost.appendChild(canvas);
  const render = (): void => {
    raf = requestAnimationFrame(render);
    if (!canvas || !canvas.isConnected) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = host.mapHost.clientWidth || 1;
    const h = host.mapHost.clientHeight || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const project = (ll: LngLat): [number, number] => {
      const p = host.map.project(ll as never);
      return [p.x, p.y];
    };
    const now = performance.now();
    for (const fx of FX.values()) {
      if (!fx.paused && !fx.stopped) fx.draw(ctx, now, project);
    }
  };
  raf = requestAnimationFrame(render);
  return canvas;
}

function collectLine(geom: GeoJsonGeometry): LngLat[] {
  if (geom.type === 'LineString') return geom.coordinates as LngLat[];
  if (geom.type === 'MultiLineString') return (geom.coordinates as LngLat[][])[0] ?? [];
  if (geom.type === 'Polygon') return (geom.coordinates as LngLat[][])[0] ?? [];
  return [];
}

function collectRings(geom: GeoJsonGeometry): LngLat[][] {
  if (geom.type === 'Polygon') return geom.coordinates as LngLat[][];
  if (geom.type === 'MultiPolygon') return (geom.coordinates as LngLat[][][])[0] ?? [];
  return [];
}

function registerFx(host: MapLibreEffectHost, id: string, effectType: string, draw: FxEntry['draw']): EffectHandle {
  ensureCanvas(host);
  const entry: FxEntry = { id, paused: false, stopped: false, handle: null as unknown as EffectHandle, draw };
  const handle = makeEffectHandle(id, effectType,
    () => { entry.paused = true; },
    () => { entry.paused = false; },
    () => { entry.stopped = true; FX.delete(id); });
  entry.handle = handle;
  FX.set(id, entry);
  return handle;
}

export function pauseMapLibreEffect(id: string): boolean {
  const fx = FX.get(id);
  if (!fx) return false;
  fx.handle.pause();
  return true;
}
export function resumeMapLibreEffect(id: string): boolean {
  const fx = FX.get(id);
  if (!fx) return false;
  fx.handle.resume();
  return true;
}
export function clearMapLibreEffects(): void {
  FX.clear();
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  canvas?.remove();
  canvas = null;
}

/** 流动线：沿 WKT 线绘制流动光带（Canvas 动画） */
export function addFlowLine(host: MapLibreEffectHost, wkt: string, opts: FlowLineOptions = {}): EffectHandle {
  const pts = collectLine(parseWkt(wkt));
  const color = opts.color ?? '#38bdf8';
  const width = opts.width ?? 3;
  return registerFx(host, opts.id ?? nextId('flow'), 'flowLine', (ctx, now, project) => {
    const px = pts.map(project);
    if (px.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash([16, 12]);
    ctx.lineDashOffset = -(now / 28) % 28;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    px.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
    ctx.restore();
  });
}

/** 脉冲点：同心扩散圈 */
export function addPulsePoint(host: MapLibreEffectHost, lng: number, lat: number, opts: PulsePointOptions = {}): EffectHandle {
  const color = opts.color ?? '#f97316';
  const radius = opts.maxRadius ?? 28;
  const duration = opts.duration ?? 1600;
  const rings = opts.rings ?? 2;
  const centerRadius = opts.centerRadius ?? 5;
  return registerFx(host, opts.id ?? nextId('pulse'), 'pulsePoint', (ctx, now, project) => {
    const [x, y] = project([lng, lat]);
    const t = (now % duration) / duration;
    ctx.save();
    for (let i = 0; i < rings; i++) {
      const p = (t + i / rings) % 1;
      ctx.beginPath();
      ctx.arc(x, y, centerRadius + p * radius, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(x, y, centerRadius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  });
}

/** 飞线：二次贝塞尔弧线 + 沿线飞点 */
export function addFlyLine(host: MapLibreEffectHost, from: LngLat, to: LngLat, opts: FlyLineOptions = {}): EffectHandle {
  const color = opts.color ?? '#f59e0b';
  return registerFx(host, opts.id ?? nextId('fly'), 'flyLine', (ctx, now, project) => {
    const a = project(from), b = project(to);
    const cx = (a[0] + b[0]) / 2;
    const cy = (a[1] + b[1]) / 2 - Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.28;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.quadraticCurveTo(cx, cy, b[0], b[1]);
    ctx.stroke();
    const t = (now % 2200) / 2200;
    const x = (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * cx + t ** 2 * b[0];
    const y = (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * cy + t ** 2 * b[1];
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });
}

/** 雷达扫描：旋转扇形 + 扫描圈 */
export function addRadarScan(host: MapLibreEffectHost, lng: number, lat: number, opts: RadarScanOptions = {}): EffectHandle {
  const color = opts.color ?? '#22c55e';
  const radius = opts.radius ?? 55;
  return registerFx(host, opts.id ?? nextId('radar'), 'radarScan', (ctx, now, project) => {
    const [x, y] = project([lng, lat]);
    const angle = (now / 1400) * Math.PI * 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, radius, angle - Math.PI / 4, angle);
    ctx.closePath();
    const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, color + 'aa');
    grad.addColorStop(1, color + '00');
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.restore();
  });
}

/** 水波：面边界呼吸波纹 */
export function addWaterWave(host: MapLibreEffectHost, wkt: string, opts: WaterWaveOptions = {}): EffectHandle {
  const rings = collectRings(parseWkt(wkt));
  const color = opts.color ?? '#0ea5e9';
  return registerFx(host, opts.id ?? nextId('wave'), 'waterWave', (ctx, now, project) => {
    const t = (now % 1800) / 1800;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 1 - t;
    ctx.lineWidth = 2.5;
    for (const ring of rings) {
      const center = ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length] as LngLat, [0, 0] as LngLat);
      const [cx, cy] = project(center);
      ctx.beginPath();
      ring.forEach((p, i) => {
        const [x, y] = project(p);
        const nx = x + (x - cx) * t * 0.08;
        const ny = y + (y - cy) * t * 0.08;
        if (i) ctx.lineTo(nx, ny); else ctx.moveTo(nx, ny);
      });
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  });
}

/** 图案填充：Canvas 裁剪 + 重复 SVG 图案 */
export function addPatternFill(host: MapLibreEffectHost, wkt: string, imgUrl: string, opts: PatternFillOptions = {}): EffectHandle {
  const rings = collectRings(parseWkt(wkt));
  const size = opts.tileSize ?? 48;
  let pattern: CanvasPattern | null = null;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const tile = document.createElement('canvas');
    tile.width = size; tile.height = size;
    const tctx = tile.getContext('2d');
    if (tctx) tctx.drawImage(img, 0, 0, size, size);
    pattern = canvas?.getContext('2d')?.createPattern(tile, 'repeat') ?? null;
  };
  img.src = imgUrl;
  return registerFx(host, opts.id ?? nextId('pattern'), 'patternFill', (ctx, _now, project) => {
    if (!pattern) return;
    ctx.save();
    for (const ring of rings) {
      ctx.beginPath();
      ring.forEach((p, i) => {
        const [x, y] = project(p);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = pattern;
      ctx.globalAlpha = opts.opacity ?? 0.85;
      ctx.fill();
    }
    ctx.restore();
  });
}

/** 图标点：真实图片绘制（替代 span 标签） */
export function addMarkerIcon(host: MapLibreEffectHost, lng: number, lat: number, iconUrl: string, opts: MarkerIconOptions = {}): EffectHandle {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = iconUrl;
  const [width, height] = opts.size ?? [28, 28];
  const [ax, ay] = opts.anchor ?? [0.5, 1];
  return registerFx(host, opts.id ?? nextId('icon'), 'markerIcon', (ctx, _now, project) => {
    if (!img.complete || !img.naturalWidth) return;
    const [x, y] = project([lng, lat]);
    ctx.save();
    ctx.globalAlpha = opts.opacity ?? 1;
    ctx.drawImage(img, x - width * ax, y - height * ay, width, height);
    ctx.restore();
  });
}

/** 序列帧精灵动画 */
export function addSpriteAnimation(host: MapLibreEffectHost, lng: number, lat: number, frames: string[], opts: SpriteAnimationOptions = {}): EffectHandle {
  const imgs = frames.map((src) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    return img;
  });
  const fps = opts.fps ?? 2;
  const [w, h] = opts.frameSize ?? [32, 32];
  return registerFx(host, opts.id ?? nextId('sprite'), 'spriteAnimation', (ctx, now, project) => {
    const img = imgs[Math.floor(now / (1000 / fps)) % imgs.length];
    if (!img?.complete || !img.naturalWidth) return;
    const [x, y] = project([lng, lat]);
    ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  });
}

/** 沿线贴图片 */
export function addWktImageTrack(host: MapLibreEffectHost, wkt: string, imgUrl: string, opts: ImageTrackOptions = {}): EffectHandle {
  const pts = collectLine(parseWkt(wkt));
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = imgUrl;
  const width = opts.width ?? 28;
  const height = opts.height ?? width;
  const spacing = opts.spacing ?? 56;
  return registerFx(host, opts.id ?? nextId('track'), 'wktImageTrack', (ctx, _now, project) => {
    if (!img.complete || !img.naturalWidth) return;
    const px = pts.map(project);
    let acc = 0;
    for (let i = 1; i < px.length; i++) {
      const seg = Math.hypot(px[i][0] - px[i - 1][0], px[i][1] - px[i - 1][1]);
      for (let d = spacing - (acc % spacing); d < seg; d += spacing) {
        const t = d / (seg || 1);
        const x = px[i - 1][0] + (px[i][0] - px[i - 1][0]) * t;
        const y = px[i - 1][1] + (px[i][1] - px[i - 1][1]) * t;
        ctx.drawImage(img, x - width / 2, y - height / 2, width, height);
      }
      acc += seg;
    }
  });
}

/** 原生 image source 图片/地面贴图（MapLibre 支持旋转与高程贴合） */
export function addImageOverlay(host: MapLibreEffectHost, bounds: Bounds, imgUrl: string, opts: ImageOverlayOptions & { id?: string } = {}): EffectHandle {
  const id = opts.id ?? nextId('img');
  const sourceId = `wgs-s-${id}`;
  whenStyleReady(host.map, () => {
    if (host.map.getSource(sourceId)) host.map.removeSource(sourceId);
    host.map.addSource(sourceId, {
      type: 'image', url: imgUrl,
      coordinates: [
        [bounds[0], bounds[3]], [bounds[2], bounds[3]], [bounds[2], bounds[1]], [bounds[0], bounds[1]],
      ],
    } as never);
    host.map.addLayer({
      id: `wgs-l-${id}`, type: 'raster', source: sourceId,
      paint: { 'raster-opacity': opts.opacity ?? 1, 'raster-fade-duration': 0 },
    } as never);
  });
  const stop = (): void => {
    if (host.map.getLayer(`wgs-l-${id}`)) host.map.removeLayer(`wgs-l-${id}`);
    if (host.map.getSource(sourceId)) host.map.removeSource(sourceId);
  };
  return makeEffectHandle(id, 'imageOverlay',
    () => { host.map.setLayoutProperty(`wgs-l-${id}`, 'visibility', 'none'); },
    () => { host.map.setLayoutProperty(`wgs-l-${id}`, 'visibility', 'visible'); },
    stop);
}

export function addWktImage(host: MapLibreEffectHost, wkt: string, imgUrl: string, opts: WktImageOptions = {}): WktImageHandle {
  const geom = parseWkt(wkt);
  const all = geom.type === 'Polygon'
    ? (geom.coordinates as LngLat[][])[0]
    : geom.type === 'LineString'
      ? geom.coordinates as LngLat[]
      : [];
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  let bounds: Bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  let currentWkt = wkt;
  let base = addImageOverlay(host, bounds, imgUrl, { ...opts, id: opts.id });
  const recalc = (nextWkt: string): void => {
    const g = parseWkt(nextWkt);
    const pts = g.type === 'Polygon' ? (g.coordinates as LngLat[][])[0] : g.type === 'LineString' ? (g.coordinates as LngLat[]) : [];
    bounds = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
    currentWkt = nextWkt;
  };
  const handle = {
    ...base,
    setImage: (url: string) => {
      base.stop();
      base = addImageOverlay(host, bounds, url, { ...opts, id: base.id });
      Object.assign(handle, base);
    },
    setWkt: (nextWkt: string) => {
      recalc(nextWkt);
      base.stop();
      base = addImageOverlay(host, bounds, imgUrl, { ...opts, id: base.id });
      Object.assign(handle, base);
    },
    getBounds: () => bounds,
    getWkt: () => currentWkt,
    fit: () => host.map.fitBounds(bounds as never, { padding: 30 }),
  } as WktImageHandle;
  return handle;
}

/** 视频贴图：DOM video 跟随四角投影（俯仰/旋转时以中心锚点缩放近似贴合） */
export function addVideoOverlay(host: MapLibreEffectHost, bounds: Bounds, videoUrl: string, opts: VideoOverlayOptions = {}): EffectHandle {
  const id = opts.id ?? nextId('video');
  const video = document.createElement('video');
  video.src = videoUrl;
  video.loop = true;
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.style.cssText = 'position:absolute;pointer-events:none;z-index:23;object-fit:fill;';
  host.mapHost.appendChild(video);
  const sync = (): void => {
    const a = host.map.project([bounds[0], bounds[3]] as never);
    const b = host.map.project([bounds[2], bounds[1]] as never);
    video.style.left = `${Math.min(a.x, b.x)}px`;
    video.style.top = `${Math.min(a.y, b.y)}px`;
    video.style.width = `${Math.abs(b.x - a.x)}px`;
    video.style.height = `${Math.abs(b.y - a.y)}px`;
    video.style.opacity = String(opts.opacity ?? 1);
  };
  const offSync = onMapEvents(host.map, 'move render', sync);
  sync();
  void video.play().catch(() => { /* 自动播放限制 */ });
  const stop = (): void => { offSync(); video.remove(); };
  return makeEffectHandle(id, 'videoOverlay',
    () => video.pause(),
    () => { void video.play().catch(() => {}); },
    stop);
}
