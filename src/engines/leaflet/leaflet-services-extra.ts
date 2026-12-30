/**
 * Leaflet 扩展服务：WFS-T 事务写入、WCS / OGC API Coverages、Shapefile / WKB 数据解析与坐标重投影。
 */

import * as L from 'leaflet';
import { SdkError } from '../../types/common';
import type { Bounds, EventHandler, GeoJsonFeature, GeoJsonFeatureCollection, LngLat } from '../../types';
import type { OgcApiOptions, ServiceLayerHandle, WcsOptions } from '../../types/service-ext';
import type { WfsTransactionOptions, WfsTransactionResult } from '../../types/services';
import { transformCoord } from '../../shared/coord-transform';
import { lonLatToMercator, mercatorToLonLat } from '../../shared/web-mercator';
import { ensureKvp, parseXml } from './leaflet-services';
import type { LeafletEngineLike, LeafletLayerRecord } from './leaflet-service-types';

let extraSeq = 0;

/** 将引擎内部图层记录包装为契约 ServiceLayerHandle */
export function asServiceHandle(rec: LeafletLayerRecord, engine: LeafletEngineLike): ServiceLayerHandle {
  const bus = engine.bus;
  return {
    get id() { return rec.id; },
    remove: () => { engine.removeLayer(rec.id); },
    update: (next) => {
      if (next.visible !== undefined) engine.setLayerVisible(rec.id, Boolean(next.visible));
      if (next.opacity !== undefined) engine.setLayerOpacity(rec.id, Number(next.opacity));
      if (next.style !== undefined) engine.setLayerStyle(rec.id, next.style as never);
    },
    on: (event: string, cb: EventHandler) => {
      const wrapped: EventHandler = (e) => {
        if ((e as { id?: string })?.id === rec.id || event === 'layer:change') cb(e);
      };
      bus.on(event, wrapped);
    },
    off: (event: string, cb: EventHandler) => bus.off(event, cb),
  };
}

function escapeXml(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function geometryToGml(geom: GeoJsonFeature['geometry'] | undefined): string {
  if (!geom) return '';
  const coords = (geom as { coordinates?: unknown }).coordinates;
  const flat = (arr: unknown): string => {
    if (!Array.isArray(arr)) return '';
    if (typeof arr[0] === 'number' && typeof arr[1] === 'number') return `${arr[0]} ${arr[1]}`;
    return arr.map(flat).filter(Boolean).join(' ');
  };
  const posList = flat(coords);
  const gmlType: Record<string, string> = {
    Point: 'Point', LineString: 'LineString', Polygon: 'Polygon', MultiPoint: 'MultiPoint',
    MultiLineString: 'MultiLineString', MultiPolygon: 'MultiPolygon',
  };
  const type = gmlType[geom.type] ?? 'Geometry';
  if (type === 'Point') {
    const c = coords as number[] | undefined;
    return `<gml:Point srsName="EPSG:4326"><gml:pos>${c?.[0] ?? 0} ${c?.[1] ?? 0}</gml:pos></gml:Point>`;
  }
  const member = type === 'Polygon' || type === 'MultiPolygon' ? 'gml:LinearRing' : 'gml:LineString';
  return `<gml:${type} srsName="EPSG:4326"><gml:${type === 'Polygon' || type === 'MultiPolygon' ? 'exterior' : ''}><${member}><gml:posList>${posList}</gml:posList></${member}>${type === 'Polygon' || type === 'MultiPolygon' ? '</gml:' + type + '>' : ''}`;
}

/** WFS-T Transaction（Insert / Update / Delete），返回事务统计 */
export async function executeWfsTransaction(
  layerId: string,
  changes: WfsTransactionOptions,
  opts: { headers?: Record<string, string>; withCredentials?: boolean } = {},
): Promise<WfsTransactionResult> {
  const base = layerId.split('?')[0];
  const u = new URL(base, typeof location !== 'undefined' ? location.href : 'http://localhost');
  u.searchParams.set('service', 'WFS');
  u.searchParams.set('request', 'Transaction');
  u.searchParams.set('version', '2.0.0');
  const parts: string[] = [];
  const insertIds: string[] = [];
  for (const f of changes.insert ?? []) {
    const fid = String(f.id ?? `new-${++extraSeq}`);
    insertIds.push(fid);
    parts.push(`<wfs:Insert><wfs:FeatureCollection>${geometryToGml(f.geometry)}</wfs:FeatureCollection></wfs:Insert>`);
  }
  for (const f of changes.update ?? []) {
    const fid = String(f.id ?? '');
    parts.push(`<wfs:Update typeName="${escapeXml(fid.split('.')[0])}"><wfs:Property><wfs:ValueReference>the_geom</wfs:ValueReference>${geometryToGml(f.geometry)}</wfs:Property><ogc:Filter><ogc:FeatureId fid="${escapeXml(fid)}"/></ogc:Filter></wfs:Update>`);
  }
  for (const f of changes.delete ?? []) {
    const fid = String(f.id ?? '');
    parts.push(`<wfs:Delete typeName="${escapeXml(fid.split('.')[0])}"><ogc:Filter><ogc:FeatureId fid="${escapeXml(fid)}"/></ogc:Filter></wfs:Delete>`);
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?><wfs:Transaction xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:ogc="http://www.opengis.net/ogc" service="WFS" version="2.0.0">${parts.join('')}</wfs:Transaction>`;
  const resp = await fetch(u.toString(), {
    method: 'POST',
    body: xml,
    headers: { 'Content-Type': 'text/xml; charset=utf-8', ...(opts.headers ?? {}) },
    credentials: opts.withCredentials ? 'include' : 'same-origin',
  });
  if (!resp.ok) throw new SdkError('SERVICE_LOAD_FAILED', `WFS-T 事务请求失败：${resp.status}`);
  const text = await resp.text();
  const doc = parseXml(text, u.toString());
  const summary = doc.getElementsByTagNameNS('*', 'TransactionSummary')[0];
  const count = (name: string): number => {
    const el = summary?.getElementsByTagNameNS('*', name)[0];
    return el ? Number(el.textContent?.trim() ?? 0) || 0 : 0;
  };
  return {
    totalInserted: count('totalInserted') || (changes.insert?.length ?? 0),
    totalUpdated: count('totalUpdated') || (changes.update?.length ?? 0),
    totalDeleted: count('totalDeleted') || (changes.delete?.length ?? 0),
    insertIds,
  };
}

/** 将 GeoTIFF ArrayBuffer 的首波段渲染为 Canvas dataURL（灰度拉伸） */
async function geoTiffToDataUrl(buf: ArrayBuffer): Promise<string> {
  const mod = await import('geotiff');
  const tiff = await mod.fromArrayBuffer(buf);
  const image = await tiff.getImage();
  const raster = await image.readRasters();
  const band = raster[0] as ArrayLike<number>;
  const width = image.getWidth();
  const height = image.getHeight();
  let min = Infinity; let max = -Infinity;
  for (let i = 0; i < band.length; i++) {
    const v = Number(band[i]);
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new SdkError('UNKNOWN', '无法创建 GeoTIFF 渲染画布');
  const img = ctx.createImageData(width, height);
  const span = max - min || 1;
  for (let i = 0; i < band.length; i++) {
    const v = Number.isFinite(Number(band[i])) ? Math.round(((Number(band[i]) - min) / span) * 255) : 0;
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

/** WCS GetCoverage → Leaflet 影像图层（PNG/JPEG 直接叠加，GeoTIFF 解析为灰度 Canvas） */
export function createWcsLayer(
  engine: LeafletEngineLike,
  url: string,
  coverage: string,
  opts: WcsOptions = {},
): ServiceLayerHandle {
  const bbox: Bounds = opts.bbox ?? [-180, -90, 180, 90];
  const format = opts.format ?? 'image/png';
  const coverageUrl = ensureKvp(url, {
    service: 'WCS', version: '2.0.1', request: 'GetCoverage', coverageId: coverage, format,
    subset: `Long(${bbox[0]},${bbox[2]}),Lat(${bbox[1]},${bbox[3]})`,
    ...(opts.width ? { width: String(opts.width) } : {}),
    ...(opts.height ? { height: String(opts.height) } : {}),
  });
  const rec = engine.addLayer({
    id: opts.id ?? `wcs-${++extraSeq}`, name: opts.name ?? coverage, type: 'wcs',
    url: coverageUrl, bounds: bbox, ...(opts.opacity !== undefined ? { opacity: opts.opacity } : {}),
    ...(opts.zIndex !== undefined ? { zIndex: opts.zIndex } : {}),
    ...(opts.visible !== undefined ? { visible: opts.visible } : {}),
    params: { wcs: true },
  });
  const pane = rec.pane;
  if (pane) {
    const overlay = L.imageOverlay('', [[bbox[1], bbox[0]], [bbox[3], bbox[2]]], { pane, opacity: rec.opacity });
    rec.layer = overlay;
    engine.attachLayer(rec, overlay);
    void (async () => {
      try {
        const resp = await fetch(coverageUrl, { headers: opts.headers as HeadersInit | undefined });
        if (!resp.ok) throw new Error(`WCS ${resp.status}`);
        let imgUrl: string;
        if (format.includes('geotiff') || format.includes('tiff')) {
          imgUrl = await geoTiffToDataUrl(await resp.arrayBuffer());
        } else {
          imgUrl = URL.createObjectURL(await resp.blob());
        }
        overlay.setUrl(imgUrl);
        rec.status = 'ready';
        engine.emitLayer(rec.id, 'layer:change', { action: 'wcs-ready', id: rec.id });
      } catch (err) {
        rec.status = 'error';
        rec.error = err instanceof Error ? err.message : String(err);
        engine.emitLayer(rec.id, 'error', { id: rec.id, error: rec.error });
      }
    })();
  }
  return asServiceHandle(rec, engine);
}

/** OGC API Coverages rangeset → 影像图层 */
export function createOgcApiCoverageLayer(
  engine: LeafletEngineLike,
  url: string,
  coverage: string,
  opts: OgcApiOptions & { bbox?: Bounds } = {},
): ServiceLayerHandle {
  const base = String(url).replace(/\/+$/, '');
  const bbox: Bounds = opts.bbox ?? [-180, -90, 180, 90];
  const rangeset = ensureKvp(`${base}/coverages/${encodeURIComponent(coverage)}/rangeset`, {
    f: 'image/png', bbox: bbox.join(','),
  });
  const rec = engine.addLayer({
    id: opts.id ?? `ogcapi-coverage-${++extraSeq}`, name: opts.name ?? coverage,
    type: 'ogc-api-coverages', url: rangeset, bounds: bbox,
    ...(opts.opacity !== undefined ? { opacity: opts.opacity } : {}),
    ...(opts.zIndex !== undefined ? { zIndex: opts.zIndex } : {}),
  });
  const pane = rec.pane;
  if (pane) {
    const overlay = L.imageOverlay(rangeset, [[bbox[1], bbox[0]], [bbox[3], bbox[2]]], { pane, opacity: rec.opacity });
    rec.layer = overlay;
    engine.attachLayer(rec, overlay);
  }
  return asServiceHandle(rec, engine);
}

/** 动态解析 Shapefile ZIP → GeoJSON FeatureCollection（按需加载 shpjs） */
export async function parseShapefileFeatures(zip: ArrayBuffer | Uint8Array | string): Promise<GeoJsonFeatureCollection> {
  const mod = await import('shpjs');
  const convert = (mod.default ?? mod) as unknown as (input: unknown) => Promise<unknown>;
  const parsed = await convert(zip);
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const features: GeoJsonFeature[] = [];
  for (const item of items) {
    const obj = item as { type?: string; features?: GeoJsonFeature[]; geometry?: unknown } | null;
    if (!obj) continue;
    if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) features.push(...obj.features);
    else if (obj.type === 'Feature') features.push(obj as GeoJsonFeature);
    else if (obj.geometry) features.push({ type: 'Feature', geometry: obj.geometry as GeoJsonFeature['geometry'], properties: {} });
  }
  return { type: 'FeatureCollection', features };
}

/** GeoJSON 坐标递归重投影（如 EPSG:3857 → EPSG:4326） */
export function reprojectGeoJson(
  input: GeoJsonFeatureCollection | GeoJsonFeature,
  from: string,
  to = 'EPSG:4326',
): GeoJsonFeatureCollection | GeoJsonFeature {
  const walk = (c: unknown): unknown => {
    if (!Array.isArray(c)) return c;
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      const src: LngLat = [Number(c[0]), Number(c[1])];
      const fk = from.toUpperCase();
      const tk = to.toUpperCase();
      const isMerc = (k: string) => k.includes('3857') || k.includes('900913') || k.includes('3785');
      let t: LngLat = src;
      if (isMerc(fk) && !isMerc(tk)) t = mercatorToLonLat(src);
      else if (!isMerc(fk) && isMerc(tk)) t = lonLatToMercator(src);
      else if (!isMerc(fk) && !isMerc(tk)) {
        const crs = /GCJ/.test(fk) ? 'GCJ-02' : /BD/.test(fk) ? 'BD-09' : /CGCS/.test(fk) ? 'CGCS2000' : 'EPSG:4326';
        t = transformCoord(src, crs);
      }
      return [t[0], t[1], ...c.slice(2)];
    }
    return c.map(walk);
  };
  const clone = JSON.parse(JSON.stringify(input)) as Record<string, unknown>;
  const transformGeom = (g: unknown): void => {
    const obj = g as { coordinates?: unknown; geometries?: unknown[] } | undefined;
    if (!obj) return;
    if (obj.coordinates) obj.coordinates = walk(obj.coordinates);
    if (Array.isArray(obj.geometries)) obj.geometries.forEach(transformGeom);
  };
  if (clone.type === 'FeatureCollection' && Array.isArray(clone.features)) {
    for (const f of clone.features as Array<{ geometry?: unknown }>) transformGeom(f.geometry);
  } else if (clone.type === 'Feature') {
    transformGeom(clone.geometry);
  } else {
    transformGeom(clone);
  }
  return clone as unknown as GeoJsonFeatureCollection | GeoJsonFeature;
}
