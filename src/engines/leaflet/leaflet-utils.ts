/**
 * Leaflet 引擎公共工具：事件总线、经纬度顺序转换、瓦片 URL 归一化、样式映射与离线经纬网。
 * 仅依赖 leaflet 与 shared/* 纯逻辑，不涉及页面壳。
 */

import * as L from 'leaflet';
import type { Bounds, EventHandler, LngLat, ResolvedStyle } from '../../types';

export class EventBus {
  private handlers = new Map<string, Set<EventHandler>>();

  on(event: string, cb: EventHandler): void {
    let set = this.handlers.get(event);
    if (!set) { set = new Set(); this.handlers.set(event, set); }
    set.add(cb);
  }

  off(event: string, cb: EventHandler): void {
    this.handlers.get(event)?.delete(cb);
  }

  emit(event: string, payload?: unknown): void {
    for (const cb of Array.from(this.handlers.get(event) ?? [])) cb(payload);
  }

  clear(): void { this.handlers.clear(); }
}

/** SDK 统一 [lng, lat] → Leaflet [lat, lng] */
export function toLatLng(v: LngLat): L.LatLngExpression {
  return [v[1], v[0]];
}

/** Leaflet LatLng → SDK [lng, lat] */
export function fromLatLng(v: L.LatLng | { lat: number; lng: number }): LngLat {
  return [v.lng, v.lat];
}

/** SDK [west, south, east, north] → Leaflet LatLngBounds */
export function toLatLngBounds(b: Bounds): L.LatLngBoundsExpression {
  return [[b[1], b[0]], [b[3], b[2]]];
}

/** Leaflet LatLngBounds → SDK [west, south, east, north] */
export function fromLatLngBounds(b: L.LatLngBounds): Bounds {
  return [
    Math.max(-180, b.getWest()),
    Math.max(-85, b.getSouth()),
    Math.min(180, b.getEast()),
    Math.min(85, b.getNorth()),
  ];
}

/** 合并多个范围 */
export function mergeBounds(list: readonly Bounds[]): Bounds | undefined {
  if (!list.length) return undefined;
  return [
    Math.min(...list.map((b) => b[0])), Math.min(...list.map((b) => b[1])),
    Math.max(...list.map((b) => b[2])), Math.max(...list.map((b) => b[3])),
  ];
}

export function isBounds(v: unknown): v is Bounds {
  return Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number');
}

export function isLngLat(v: unknown): v is LngLat {
  return Array.isArray(v) && v.length >= 2 && typeof v[0] === 'number' && typeof v[1] === 'number';
}

/** 将 OL 风格 {0-7} / {a-c} 子域模板转为 Leaflet 的 {s} + subdomains */
export function normalizeUrlTemplate(url: string): { url: string; subdomains?: string[] } {
  const num = url.match(/\{(\d+)-(\d+)\}/);
  if (num) {
    const start = Number(num[1]);
    const end = Number(num[2]);
    const subdomains = Array.from({ length: Math.max(1, end - start + 1) }, (_, i) => String(start + i));
    return { url: url.replace(num[0], '{s}'), subdomains };
  }
  const alpha = url.match(/\{([a-z])-([a-z])\}/i);
  if (alpha) {
    const start = alpha[1].charCodeAt(0);
    const end = alpha[2].charCodeAt(0);
    const subdomains = Array.from({ length: Math.max(1, end - start + 1) }, (_, i) => String.fromCharCode(start + i));
    return { url: url.replace(alpha[0], '{s}'), subdomains };
  }
  return { url };
}

/** SDK 样式 → Leaflet 路径样式（含点圆半径） */
export function styleToPathOptions(style?: Partial<ResolvedStyle> | Record<string, unknown>): L.PathOptions & { radius?: number } {
  const s = (style ?? {}) as Record<string, unknown>;
  const out: L.PathOptions & { radius?: number } = {};
  if (s.circleRadius !== undefined) out.radius = Number(s.circleRadius);
  if (typeof s.circleColor === 'string') out.color = s.circleColor;
  else if (typeof s.lineColor === 'string') out.color = s.lineColor;
  else if (typeof s.fillOutlineColor === 'string') out.color = s.fillOutlineColor;
  else if (typeof s.color === 'string') out.color = s.color;
  if (s.circleRadius !== undefined || s.lineWidth !== undefined) {
    out.weight = Number(s.lineWidth ?? s.circleRadius ?? 2);
  } else if (s.weight !== undefined) out.weight = Number(s.weight);
  if (typeof s.circleStrokeColor === 'string' && s.circleColor === undefined) out.color = s.circleStrokeColor;
  if (s.circleStrokeWidth !== undefined && s.lineWidth === undefined) out.weight = Number(s.circleStrokeWidth);
  if (typeof s.fillColor === 'string') out.fillColor = s.fillColor;
  if (typeof s.fillOpacity === 'number') out.fillOpacity = s.fillOpacity;
  else if (typeof s.fillColor === 'string' && s.fillColor.startsWith('rgba(')) {
    const m = s.fillColor.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/);
    if (m) out.fillOpacity = Number(m[1]);
  }
  if (typeof s.opacity === 'number') out.opacity = s.opacity;
  if (s.lineDash) out.dashArray = String(s.lineDash);
  if (s.fill === false) out.fill = false;
  return out;
}

/** 由 GeoJSON 几何收集范围 */
export function boundsOfGeoJson(data: unknown): Bounds | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const coords: number[][] = [];
  const walk = (node: unknown): void => {
    if (!Array.isArray(node)) return;
    if (node.length >= 2 && typeof node[0] === 'number' && typeof node[1] === 'number') {
      coords.push([node[0], node[1]]);
      return;
    }
    for (const item of node) walk(item);
  };
  const obj = data as {
    type?: string; geometry?: { coordinates?: unknown; geometries?: unknown };
    features?: unknown[]; coordinates?: unknown; geometries?: unknown;
  };
  const walkGeometry = (g: unknown): void => {
    if (!g || typeof g !== 'object') return;
    const geom = g as { coordinates?: unknown; geometries?: unknown };
    walk(geom.coordinates);
    if (Array.isArray(geom.geometries)) for (const child of geom.geometries) walkGeometry(child);
  };
  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    for (const f of obj.features) walkGeometry((f as { geometry?: unknown })?.geometry);
  } else if (obj.type === 'Feature') {
    walkGeometry(obj.geometry);
  } else {
    walkGeometry(obj);
  }
  if (!coords.length) return undefined;
  return mergeBounds(coords.map(([lng, lat]) => [lng, lat, lng, lat]));
}

/** 内置离线经纬网瓦片层，零网络零密钥 */
export function createOfflineGridLayer(): L.GridLayer {
  const Grid = L.GridLayer.extend({
    createTile(coords: L.Coords): HTMLElement {
      const tile = document.createElement('canvas');
      const size = this.getTileSize();
      tile.width = size.x;
      tile.height = size.y;
      const ctx = tile.getContext('2d');
      if (!ctx) return tile;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, size.x, size.y);
      const z = coords.z;
      const n = Math.pow(2, z);
      const step = z <= 3 ? 30 : z <= 5 ? 10 : z <= 7 ? 5 : z <= 9 ? 1 : 0.2;
      const lng0 = (coords.x / n) * 360 - 180;
      const lng1 = ((coords.x + 1) / n) * 360 - 180;
      const latOf = (y: number): number => {
        const r = Math.PI - (2 * Math.PI * y) / n;
        return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(r) - Math.exp(-r)));
      };
      const latTop = latOf(coords.y);
      const latBottom = latOf(coords.y + 1);
      const toPxY = (lat: number): number => {
        const r = (lat * Math.PI) / 180;
        const my = Math.log(Math.tan(Math.PI / 4 + r / 2));
        const f = (Math.PI - my) / (2 * Math.PI);
        return (f * n - coords.y) * size.y;
      };
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.font = '10px sans-serif';
      ctx.fillStyle = '#64748b';
      const firstLng = Math.ceil(lng0 / step) * step;
      for (let lng = firstLng; lng <= lng1; lng += step) {
        const x = ((lng - lng0) / (lng1 - lng0)) * size.x;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, size.y);
        ctx.stroke();
        if (x > 2 && x < size.x - 44) ctx.fillText(`${Number(lng.toFixed(2))}°`, x + 3, 13);
      }
      const firstLat = Math.ceil(latBottom / step) * step;
      for (let lat = firstLat; lat <= latTop; lat += step) {
        const y = Math.max(0, Math.min(size.y, toPxY(lat)));
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size.x, y);
        ctx.stroke();
        if (y > 12 && y < size.y - 2) ctx.fillText(`${Number(lat.toFixed(2))}°`, 3, y - 3);
      }
      return tile;
    },
  });
  return new (Grid as unknown as new () => L.GridLayer)();
}

export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(blob);
  });
}
