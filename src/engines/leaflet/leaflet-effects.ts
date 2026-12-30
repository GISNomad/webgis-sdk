/**
 * Leaflet 纹理贴图与动效：图案填充、WKT 快视图、沿线动图、视频叠加、
 * 流动线、脉冲点、飞线、雷达扫描与水波，统一受 EffectHandle 生命周期管理。
 */

import * as L from 'leaflet';
import type { Bounds, EventHandler, LngLat } from '../../types';
import type {
  EffectHandle, FlowLineOptions, FlyLineOptions, ImageOverlayOptions,
  ImageTrackOptions, MarkerIconOptions, PatternFillOptions, PulsePointOptions,
  RadarScanOptions, SpriteAnimationOptions, VideoOverlayOptions, WaterWaveOptions,
  WktImageHandle, WktImageOptions,
} from '../../types/effects';
import { collectPositions } from '../../shared/geometry-analysis';
import { parseWkt, stringifyWkt } from '../../shared/wkt-parser';
import { styleToPathOptions, toLatLng, toLatLngBounds } from './leaflet-utils';
import type { LeafletLayerRecord } from './leaflet-layers';

export interface LeafletEffectHost {
  readonly map: L.Map;
  addLayer(def: import('../../types').LayerDef): LeafletLayerRecord;
  removeLayer(id: string): boolean;
}

let fxSeq = 0;

interface EffectState extends EffectHandle {
  readonly effectType: string;
  paused: boolean;
  destroyed: boolean;
  pause(): void;
  resume(): void;
  stop(): void;
}

function ensurePane(map: L.Map, name: string, zIndex = 280): string {
  if (!map.getPane(name)) {
    const el = map.createPane(name);
    el.style.zIndex = String(zIndex);
    el.style.pointerEvents = 'none';
  }
  return name;
}

function boundsOfWkt(wkt: string): Bounds {
  const pos = collectPositions(parseWkt(wkt));
  if (!pos.length) return [0, 0, 0, 0];
  return [
    Math.min(...pos.map((p) => p[0])), Math.min(...pos.map((p) => p[1])),
    Math.max(...pos.map((p) => p[0])), Math.max(...pos.map((p) => p[1])),
  ];
}

function wktToLatLngs(wkt: string): L.LatLngExpression[] {
  return collectPositions(parseWkt(wkt)).map((p) => [p[1], p[0]] as L.LatLngExpression);
}

function registerEffect(
  host: LeafletEffectHost,
  effectType: string,
  layers: L.Layer[],
  elements: HTMLElement[],
  opts: { id?: string; timers?: Array<ReturnType<typeof setInterval>>; start?: () => void; stopAnim?: () => void; update?: (next: Record<string, unknown>) => void },
): EffectState {
  const id = opts.id ?? `${effectType}-${++fxSeq}`;
  const listeners = new Map<string, Set<EventHandler>>();
  const emit = (event: string, payload?: unknown): void => listeners.get(event)?.forEach((cb) => cb(payload));
  let timers = [...(opts.timers ?? [])];
  let paused = false;
  let destroyed = false;
  const clearTimers = (): void => {
    for (const t of timers) clearInterval(t);
    timers = [];
    opts.stopAnim?.();
    for (const el of elements) el.style.animationPlayState = 'paused';
  };
  const startTimers = (): void => {
    opts.start?.();
    for (const el of elements) el.style.animationPlayState = 'running';
  };
  const state: EffectState = {
    id, effectType,
    get paused() { return paused; },
    get destroyed() { return destroyed; },
    pause: () => { if (paused || destroyed) return; paused = true; clearTimers(); emit('pause', { id }); },
    resume: () => { if (!paused || destroyed) return; paused = false; startTimers(); emit('resume', { id }); },
    stop: () => {
      if (destroyed) return;
      destroyed = true;
      clearTimers();
      for (const l of layers) l.remove();
      for (const el of elements) el.remove();
      host.removeLayer(id);
      emit('stop', { id });
      listeners.clear();
    },
    remove: () => state.stop(),
    update: (next) => { opts.update?.(next); emit('update', { id, ...next }); },
    on: (event, cb) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
    },
    off: (event, cb) => { listeners.get(event)?.delete(cb); },
  };
  host.addLayer({ id, name: opts.id ?? effectType, type: 'effect', visible: true });
  return trackEffect(state);
}

/** 图片叠加 */
export function addLeafletImageOverlay(
  host: LeafletEffectHost,
  bounds: Bounds,
  imgUrl: string,
  opts: ImageOverlayOptions = {},
): EffectHandle {
  const pane = ensurePane(host.map, 'wgs-effect-pane', 280);
  const layer = L.imageOverlay(imgUrl, [[bounds[1], bounds[0]], [bounds[3], bounds[2]]], {
    pane, opacity: opts.opacity ?? 1,
  }).addTo(host.map);
  return registerEffect(host, 'image-overlay', [layer], [], { id: opts.id });
}

/** 图案填充：SVG <pattern> 裁剪至 WKT */
export function addLeafletPatternFill(
  host: LeafletEffectHost,
  wkt: string,
  imgUrl: string,
  opts: PatternFillOptions = {},
): EffectHandle {
  const bounds = boundsOfWkt(wkt);
  const pane = ensurePane(host.map, 'wgs-effect-pane', 280);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%');
  const defs = document.createElementNS(ns, 'defs');
  const pattern = document.createElementNS(ns, 'pattern');
  const pid = `pat-${++fxSeq}`;
  pattern.setAttribute('id', pid);
  pattern.setAttribute('patternUnits', 'userSpaceOnUse');
  pattern.setAttribute('width', String(opts.tileSize ?? 32));
  pattern.setAttribute('height', String(opts.tileSize ?? 32));
  const img = document.createElementNS(ns, 'image');
  img.setAttribute('href', imgUrl);
  img.setAttribute('width', String(opts.tileSize ?? 32));
  img.setAttribute('height', String(opts.tileSize ?? 32));
  pattern.appendChild(img);
  defs.appendChild(pattern);
  svg.appendChild(defs);
  const clip = document.createElementNS(ns, 'clipPath');
  const cid = `clip-${fxSeq}`;
  clip.setAttribute('id', cid);
  const clipPath = document.createElementNS(ns, 'path');
  clipPath.setAttribute('d', svgPathFromBounds(bounds));
  clip.appendChild(clipPath);
  defs.appendChild(clip);
  const rect = document.createElementNS(ns, 'rect');
  rect.setAttribute('x', '0'); rect.setAttribute('y', '0');
  rect.setAttribute('width', '100%'); rect.setAttribute('height', '100%');
  rect.setAttribute('fill', `url(#${pid})`);
  rect.setAttribute('clip-path', `url(#${cid})`);
  rect.setAttribute('opacity', String(opts.opacity ?? 0.85));
  svg.appendChild(rect);
  const overlay = L.svgOverlay(svg, [[bounds[1], bounds[0]], [bounds[3], bounds[2]]], { pane, opacity: 1 }).addTo(host.map);
  return registerEffect(host, 'pattern-fill', [overlay], [], { id: opts.id });
}

function svgPathFromBounds(bounds: Bounds): string {
  const [w, s, e, n] = bounds;
  return `M ${w} ${s} L ${e} ${s} L ${e} ${n} L ${w} ${n} Z`;
}

/** WKT 卫星快视图贴图（支持 clipToWkt / 旋转 / 轮廓） */
export function addLeafletWktImage(
  host: LeafletEffectHost,
  wkt: string,
  imgUrl: string,
  opts: WktImageOptions = {},
): WktImageHandle {
  const pane = ensurePane(host.map, 'wgs-effect-pane', 280);
  const ns = 'http://www.w3.org/2000/svg';
  let currentWkt = wkt;
  let currentUrl = imgUrl;
  let bounds = boundsOfWkt(wkt);
  let overlay: L.SVGOverlay | null = null;
  let clipId = '';
  const rebuild = (): void => {
    overlay?.remove();
    bounds = boundsOfWkt(currentWkt);
    clipId = `wkt-clip-${++fxSeq}`;
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%');
    svg.setAttribute('viewBox', `${bounds[0]} ${bounds[1]} ${Math.max(1e-6, bounds[2] - bounds[0])} ${Math.max(1e-6, bounds[3] - bounds[1])}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    const defs = document.createElementNS(ns, 'defs');
    const clip = document.createElementNS(ns, 'clipPath');
    clip.setAttribute('id', clipId);
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', wktSvgPath(currentWkt));
    clip.appendChild(path);
    defs.appendChild(clip);
    svg.appendChild(defs);
    const img = document.createElementNS(ns, 'image');
    img.setAttribute('href', currentUrl);
    img.setAttribute('x', String(bounds[0]));
    img.setAttribute('y', String(bounds[1]));
    img.setAttribute('width', String(Math.max(1e-6, bounds[2] - bounds[0])));
    img.setAttribute('height', String(Math.max(1e-6, bounds[3] - bounds[1])));
    img.setAttribute('preserveAspectRatio', 'none');
    if (opts.clipToWkt) img.setAttribute('clip-path', `url(#${clipId})`);
    if (opts.rotation) {
      const cx = (bounds[0] + bounds[2]) / 2; const cy = (bounds[1] + bounds[3]) / 2;
      img.setAttribute('transform', `rotate(${opts.rotation} ${cx} ${cy})`);
    }
    svg.appendChild(img);
    if (opts.outline) {
      const outline = document.createElementNS(ns, 'path');
      outline.setAttribute('d', wktSvgPath(currentWkt));
      outline.setAttribute('fill', 'none');
      outline.setAttribute('stroke', String(opts.outlineColor ?? '#2563eb'));
      outline.setAttribute('stroke-width', String((bounds[2] - bounds[0]) / 400 || 0.0001));
      svg.appendChild(outline);
    }
    overlay = L.svgOverlay(svg, [[bounds[1], bounds[0]], [bounds[3], bounds[2]]], { pane, opacity: opts.opacity ?? 1 });
    overlay.addTo(host.map);
  };
  rebuild();
  const base = registerEffect(host, 'wkt-image', [], [], { id: opts.id });
  Object.assign(base, {
    layers: [overlay],
    setImage: (url: string) => { currentUrl = url; rebuild(); },
    setWkt: (nextWkt: string) => { currentWkt = nextWkt; rebuild(); },
    getBounds: () => [...bounds] as Bounds,
    getWkt: () => currentWkt,
    fit: () => host.map.fitBounds(toLatLngBounds(bounds)),
  });
  if (opts.autoFit !== false) host.map.fitBounds(toLatLngBounds(bounds));
  return base as unknown as WktImageHandle;
}

function wktSvgPath(wkt: string): string {
  const rings: string[] = [];
  const geom = parseWkt(wkt);
  const walk = (coords: unknown): void => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      rings.push(`${rings.length ? 'L' : 'M'} ${coords[0]} ${coords[1]}`);
      return;
    }
    coords.forEach(walk);
  };
  walk((geom as unknown as { coordinates?: unknown }).coordinates);
  return `${rings.join(' ')} Z`;
}

/** 沿 WKT 移动的图片轨迹动效 */
export function addLeafletWktImageTrack(
  host: LeafletEffectHost,
  wkt: string,
  imgUrl: string,
  opts: ImageTrackOptions = {},
): EffectHandle {
  const pane = ensurePane(host.map, 'wgs-effect-pane', 282);
  const pts = collectPositions(parseWkt(wkt));
  let idx = 0;
  const marker = L.marker(toLatLng(pts[0] ?? [0, 0]), {
    pane, icon: L.icon({ iconUrl: imgUrl, iconSize: [Number(opts.width ?? 28), Number(opts.height ?? 28)] }),
  }).addTo(host.map);
  const timer = setInterval(() => {
    if (!pts.length) return;
    idx = (idx + 1) % pts.length;
    marker.setLatLng(toLatLng(pts[idx]));
  }, 120);
  return registerEffect(host, 'wkt-image-track', [marker], [], { id: opts.id, timers: [timer] });
}

/** 图标标注 */
export function addLeafletMarkerIcon(
  host: LeafletEffectHost,
  lng: number,
  lat: number,
  iconUrl: string,
  opts: MarkerIconOptions = {},
): EffectHandle {
  const pane = ensurePane(host.map, 'wgs-effect-pane', 285);
  const size: [number, number] = opts.size ?? [32, 32];
  const marker = L.marker([lat, lng], {
    pane, icon: L.icon({ iconUrl: iconUrl, iconSize: size, iconAnchor: [(opts.anchor?.[0] ?? 0.5) * size[0], (opts.anchor?.[1] ?? 1) * size[1]] }),
  }).addTo(host.map);
  return registerEffect(host, 'marker-icon', [marker], [], { id: opts.id });
}

/** 精灵帧动画 */
export function addLeafletSpriteAnimation(
  host: LeafletEffectHost,
  lng: number,
  lat: number,
  frames: string[],
  opts: SpriteAnimationOptions = {},
): EffectHandle {
  const pane = ensurePane(host.map, 'wgs-effect-pane', 285);
  const frameSize = opts.frameSize ?? [32, 32];
  const frameInterval = 1000 / Math.max(1, Number(opts.fps ?? 8));
  let i = 0;
  const marker = L.marker([lat, lng], {
    pane, icon: L.icon({ iconUrl: frames[0] ?? '', iconSize: frameSize }),
  }).addTo(host.map);
  const timer = frames.length > 1 ? setInterval(() => {
    i = (i + 1) % frames.length;
    marker.setIcon(L.icon({ iconUrl: frames[i], iconSize: frameSize }));
  }, Math.max(30, frameInterval / Math.max(0.1, Number(opts.speed ?? 1)))) : undefined;
  return registerEffect(host, 'sprite-animation', [marker], [], {
    id: opts.id, timers: timer ? [timer] : [],
    update: (next) => { if (typeof next.x === 'number' && typeof next.y === 'number') marker.setLatLng([Number(next.y), Number(next.x)]); },
  });
}

/** 视频叠加：随地图平移缩放重定位 */
export function addLeafletVideoOverlay(
  host: LeafletEffectHost,
  bounds: Bounds,
  videoUrl: string,
  opts: VideoOverlayOptions = {},
): EffectHandle {
  const pane = ensurePane(host.map, 'wgs-effect-pane', 280);
  const el = document.createElement('video');
  el.src = videoUrl;
  el.loop = true; el.muted = true; el.autoplay = true; el.playsInline = true;
  el.style.cssText = `position:absolute;opacity:${opts.opacity ?? 1};pointer-events:none;`;
  const container = host.map.getPane(pane)!;
  container.appendChild(el);
  const topLeft = L.latLng(bounds[3], bounds[0]);
  const bottomRight = L.latLng(bounds[1], bounds[2]);
  const reposition = (): void => {
    const a = host.map.latLngToContainerPoint(topLeft);
    const b = host.map.latLngToContainerPoint(bottomRight);
    el.style.left = `${a.x}px`;
    el.style.top = `${a.y}px`;
    el.style.width = `${Math.max(1, b.x - a.x)}px`;
    el.style.height = `${Math.max(1, b.y - a.y)}px`;
  };
  host.map.on('move zoom resize', reposition);
  reposition();
  void el.play?.().catch(() => undefined);
  const handle = registerEffect(host, 'video-overlay', [], [el], {
    id: opts.id,
    stopAnim: () => { host.map.off('move zoom resize', reposition); el.pause(); },
    start: () => { void el.play?.().catch(() => undefined); },
  });
  return handle;
}

/** 流动线：SVG dashOffset 逐帧推进 */
export function addLeafletFlowLine(
  host: LeafletEffectHost,
  wkt: string,
  opts: FlowLineOptions = {},
): EffectHandle {
  const pane = ensurePane(host.map, 'wgs-effect-pane', 275);
  const color = String(opts.color ?? '#38bdf8');
  const weight = Number(opts.width ?? 3);
  const line = L.polyline(wktToLatLngs(wkt), {
    pane, color, weight, opacity: Number(opts.opacity ?? 0.9), dashArray: '10 8',
  }).addTo(host.map);
  let offset = 0;
  const timer = setInterval(() => {
    offset = (offset + 2) % 18;
    (line.getElement() as SVGPathElement | undefined)?.style.setProperty('stroke-dashoffset', String(-offset));
  }, Math.max(20, opts.speed ?? 60));
  return registerEffect(host, 'flow-line', [line], [], { id: opts.id, timers: [timer] });
}

/** 脉冲点 */
export function addLeafletPulsePoint(
  host: LeafletEffectHost,
  lng: number,
  lat: number,
  opts: PulsePointOptions = {},
): EffectHandle {
  const pane = ensurePane(host.map, 'wgs-effect-pane', 282);
  const color = String(opts.color ?? '#2563eb');
  const radius = Number(opts.centerRadius ?? 8);
  const maxRadius = Number(opts.maxRadius ?? 36);
  const dot = L.circleMarker([lat, lng], { pane, radius, color: '#ffffff', weight: 2, fillColor: color, fillOpacity: 1 }).addTo(host.map);
  const halo = L.circleMarker([lat, lng], { pane, radius, color: 'transparent', weight: 0, fillColor: color, fillOpacity: 0.4 }).addTo(host.map);
  let phase = 0;
  const timer = setInterval(() => {
    phase = (phase + 1) % 30;
    halo.setRadius(radius + ((maxRadius - radius) * phase) / 30);
    halo.setStyle({ fillOpacity: Math.max(0, 0.45 * (1 - phase / 30)) });
  }, 50);
  return registerEffect(host, 'pulse-point', [dot, halo], [], {
    id: opts.id, timers: [timer],
    update: (next) => {
      if (typeof next.x === 'number' && typeof next.y === 'number') {
        dot.setLatLng([Number(next.y), Number(next.x)]);
        halo.setLatLng([Number(next.y), Number(next.x)]);
      }
    },
  });
}

/** 飞线：二次贝塞尔弧线 + 沿线运动光点 */
export function addLeafletFlyLine(
  host: LeafletEffectHost,
  from: LngLat,
  to: LngLat,
  opts: FlyLineOptions = {},
): EffectHandle {
  const pane = ensurePane(host.map, 'wgs-effect-pane', 278);
  const mx = (from[0] + to[0]) / 2;
  const my = (from[1] + to[1]) / 2 + Math.abs(from[0] - to[0]) * 0.14 + Number(opts.arcHeight ?? 80) / 111320;
  const curve: LngLat[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    curve.push([
      (1 - t) ** 2 * from[0] + 2 * (1 - t) * t * mx + t ** 2 * to[0],
      (1 - t) ** 2 * from[1] + 2 * (1 - t) * t * my + t ** 2 * to[1],
    ]);
  }
  const line = L.polyline(curve.map((p) => [p[1], p[0]] as L.LatLngExpression), {
    pane, color: String(opts.color ?? '#0ea5e9'), weight: Number(opts.width ?? 2), opacity: Number(opts.opacity ?? 0.7),
  }).addTo(host.map);
  const dot = L.circleMarker([from[1], from[0]], {
    pane, radius: 5, color: '#ffffff', weight: 1,
    fillColor: String(opts.color ?? '#38bdf8'), fillOpacity: 1,
  }).addTo(host.map);
  let i = 0;
  const timer = setInterval(() => {
    i = (i + 1) % curve.length;
    dot.setLatLng([curve[i][1], curve[i][0]]);
  }, Math.max(15, Number(opts.duration ?? 1800) / curve.length));
  return registerEffect(host, 'fly-line', [line, dot], [], { id: opts.id, timers: [timer] });
}

/** 雷达扫描：CSS 旋转扇形 */
export function addLeafletRadarScan(
  host: LeafletEffectHost,
  lng: number,
  lat: number,
  opts: RadarScanOptions = {},
): EffectHandle {
  const pane = ensurePane(host.map, 'wgs-effect-pane', 283);
  const size = Number(opts.radius ?? 60) * 2;
  const color = String(opts.color ?? '#22c55e');
  const marker = L.marker([lat, lng], {
    pane, icon: L.divIcon({
      className: 'wgs-radar-icon',
      html: `<div style="width:${size}px;height:${size}px;border-radius:50%;border:1px solid ${color};background:conic-gradient(from 0deg,${color}66 0deg,transparent 70deg,transparent 360deg);animation:wgs-radar-spin 3s linear infinite;"></div>`,
      iconSize: [size, size], iconAnchor: [size / 2, size / 2],
    }),
  }).addTo(host.map);
  return registerEffect(host, 'radar-scan', [marker], [], { id: opts.id });
}

/** 水波：面轮廓 + 中心波纹圈 */
export function addLeafletWaterWave(
  host: LeafletEffectHost,
  wkt: string,
  opts: WaterWaveOptions = {},
): EffectHandle {
  const pane = ensurePane(host.map, 'wgs-effect-pane', 276);
  const color = String(opts.color ?? '#0ea5e9');
  const poly = L.polygon(wktToLatLngs(wkt), {
    pane, color, weight: 2, fillColor: color, fillOpacity: 0.15,
  }).addTo(host.map);
  const c = poly.getBounds().getCenter();
  const wave = L.circleMarker([c.lat, c.lng], {
    pane, radius: 8, color, weight: 2, fillOpacity: 0,
  }).addTo(host.map);
  let phase = 0;
  const timer = setInterval(() => {
    phase = (phase + 1) % 24;
    wave.setRadius(8 + phase * 3);
    wave.setStyle({ opacity: Math.max(0.05, 0.8 - phase / 30) });
  }, 70);
  return registerEffect(host, 'water-wave', [poly, wave], [], { id: opts.id, timers: [timer] });
}

export function pauseLeafletEffect(_host: LeafletEffectHost, id: string): boolean {
  const fx = effects.get(id);
  if (!fx || fx.destroyed) return false;
  fx.pause();
  return true;
}

export function resumeLeafletEffect(_host: LeafletEffectHost, id: string): boolean {
  const fx = effects.get(id);
  if (!fx || fx.destroyed) return false;
  fx.resume();
  return true;
}

/** 效果句柄注册表（供 pauseEffect / resumeEffect 查询） */
export const effects = new Map<string, EffectState>();

export function trackEffect(fx: EffectState): EffectState {
  effects.set(fx.id, fx);
  const origStop = fx.stop;
  fx.stop = () => { origStop(); effects.delete(fx.id); };
  return fx;
}

export function clearLeafletEffects(): void {
  for (const fx of [...effects.values()]) fx.stop();
  effects.clear();
}

void stringifyWkt;
void styleToPathOptions;
