/** Cesium 引擎数据解析：GeoJSON / WKT / KML / GPX / CSV / TopoJSON / 坐标串 / WFS / OGC API Features */

import { feature as topoToFeature } from 'topojson-client';
import type { GeoJsonFeature, GeoJsonFeatureCollection, LayerDef } from '../../types';
import { parseCoordList, parseCsvWithCoords } from '../../shared/data-parsers';
import { parseWkt } from '../../shared/wkt-parser';
import { parseWkb } from '../../shared/wkb-parser';
import { SdkError } from '../../types/common';
import { detectFeatureCrs, detectParamCrs, reprojectGeoJson } from './cesium-reproject';

function toFeatureCollection(
  features: GeoJsonFeature[],
): GeoJsonFeatureCollection {
  return { type: 'FeatureCollection', features };
}

function parseXmlFeatures(xml: string, tagNames: string[]): GeoJsonFeatureCollection {
  const doc = typeof DOMParser !== 'undefined'
    ? new DOMParser().parseFromString(xml, 'application/xml')
    : null;
  if (!doc) throw new SdkError('INVALID_CONFIG', '当前环境不支持 XML 解析');
  const features: GeoJsonFeature[] = [];
  const nodes = Array.from(doc.getElementsByTagName('*'));
  for (const el of nodes) {
    const local = el.localName.toLowerCase();
    if (!tagNames.includes(local)) continue;
    const props: Record<string, unknown> = {};
    const nameEl = el.getElementsByTagName('name')[0];
    const descEl = el.getElementsByTagName('description')[0];
    if (nameEl?.textContent) props.name = nameEl.textContent.trim();
    if (descEl?.textContent) props.description = descEl.textContent.trim();
    for (const attr of Array.from(el.attributes)) {
      if (attr.name !== 'xmlns') props[attr.name] = attr.value;
    }
    if (local === 'placemark' || local === 'wpt' || local === 'rtept') {
      const pt = el.getElementsByTagName('Point')[0] ?? el.getElementsByTagName('coordinates')[0];
      const coords = pt?.textContent?.trim().split(/[\s,]+/).filter(Boolean).map(Number);
      if (coords && coords.length >= 2) {
        features.push({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: coords } });
      } else {
        const line = el.getElementsByTagName('LineString')[0] ?? el.getElementsByTagName('rte')[0];
        const lineText = line?.getElementsByTagName('coordinates')[0]?.textContent;
        if (lineText) {
          const positions = lineText.trim().split(/[\s,]+/).filter(Boolean).map(Number);
          const pairs: number[][] = [];
          for (let i = 0; i + 1 < positions.length; i += 2) pairs.push([positions[i], positions[i + 1]]);
          if (pairs.length >= 2) {
            features.push({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: pairs } });
          }
        }
      }
    }
  }
  return toFeatureCollection(features);
}

/** 异步解析图层数据定义 → GeoJSON FeatureCollection，并按声明/source crs 重投影到 WGS84 */
export async function resolveVectorData(
  def: LayerDef,
  fetchImpl: typeof fetch = fetch,
): Promise<GeoJsonFeatureCollection> {
  const fc = await parseVectorData(def, fetchImpl);
  const crs = detectParamCrs(def.params as Record<string, unknown> | undefined)
    ?? detectFeatureCrs(fc)
    ?? detectFeatureCrs(def.data);
  return crs ? reprojectGeoJson(fc, crs) : fc;
}

async function parseVectorData(
  def: LayerDef,
  fetchImpl: typeof fetch,
): Promise<GeoJsonFeatureCollection> {
  const type = def.type.toLowerCase();
  const params = (def.params ?? {}) as Record<string, unknown>;
  let raw: unknown = def.data ?? def.source;

  if (raw === undefined && def.url) {
    if (type === 'wfs') {
      const url = new URL(def.url, typeof location !== 'undefined' ? location.href : 'http://localhost');
      url.searchParams.set('service', 'WFS');
      url.searchParams.set('request', 'GetFeature');
      url.searchParams.set('outputFormat', 'application/json');
      const wfsVersion = String(params.version ?? '2.0.0');
      url.searchParams.set('version', wfsVersion);
      if (params.typeName ?? params.typename) url.searchParams.set('typeName', String(params.typeName ?? params.typename));
      if (params.count ?? params.maxFeatures) {
        url.searchParams.set(wfsVersion === '1.1.0' ? 'maxFeatures' : 'count', String(params.count ?? params.maxFeatures));
      }
      if (params.bbox) {
        const parts = (Array.isArray(params.bbox) ? params.bbox : String(params.bbox).split(','))
          .map((v) => String(v).trim());
        // WFS 1.1.0 对 EPSG:4326 使用 lat,lon 轴序；WFS 2.0 bbox 可带第 5 段 CRS
        const swap = wfsVersion.startsWith('1.1') && parts.length >= 4 && !/3857/i.test(parts[4] ?? '');
        const ordered = swap ? [parts[1], parts[0], parts[3], parts[2], ...parts.slice(4)] : parts;
        url.searchParams.set('bbox', ordered.join(','));
      }
      if (params.srsName) url.searchParams.set('srsName', String(params.srsName));
      const resp = await fetchImpl(url.toString(), { headers: params.headers as HeadersInit | undefined });
      if (!resp.ok) throw new SdkError('SERVICE_LOAD_FAILED', `WFS 请求失败：${resp.status}`);
      raw = await resp.json();
    } else if (type === 'ogc-api-features') {
      const base = def.url.replace(/\/$/, '');
      const url = `${base}/${def.url.includes('collections/') ? 'items' : `collections/${params.collection ?? def.url.split('/').pop()}/items`}?f=json`;
      const resp = await fetchImpl(url, { headers: params.headers as HeadersInit | undefined });
      if (!resp.ok) throw new SdkError('SERVICE_LOAD_FAILED', `OGC API Features 请求失败：${resp.status}`);
      raw = await resp.json();
    } else {
      const resp = await fetchImpl(def.url, { headers: params.headers as HeadersInit | undefined });
      if (!resp.ok) throw new SdkError('SERVICE_LOAD_FAILED', `数据加载失败：${resp.status}`);
      raw = type === 'kml' || type === 'gpx' ? await resp.text() : type === 'csv' ? await resp.text() : await resp.json();
    }
  }

  switch (type) {
    case 'geojson':
    case 'wfs':
    case 'ogc-api-features': {
      const obj = raw as Record<string, unknown> | undefined;
      if (obj?.type === 'FeatureCollection') return obj as unknown as GeoJsonFeatureCollection;
      if (obj?.type === 'Feature') return toFeatureCollection([obj as unknown as GeoJsonFeature]);
      if (obj?.type === 'GeometryCollection') {
        const geoms = (obj.geometries ?? []) as Array<Record<string, unknown>>;
        return toFeatureCollection(geoms.map((g) => ({ type: 'Feature', properties: {}, geometry: g as never })));
      }
      if (obj && typeof obj.type === 'string' && 'coordinates' in obj) {
        return toFeatureCollection([{ type: 'Feature', properties: {}, geometry: obj as never }]);
      }
      return toFeatureCollection([]);
    }
    case 'wkt': {
      if (typeof raw !== 'string') throw new SdkError('INVALID_COORD', 'wkt 图层需要字符串');
      return toFeatureCollection([{ type: 'Feature', properties: {}, geometry: parseWkt(raw) }]);
    }
    case 'wkb': {
      if (raw === undefined) throw new SdkError('INVALID_CONFIG', 'wkb 图层需要二进制数据');
      return toFeatureCollection([{ type: 'Feature', properties: {}, geometry: parseWkb(raw as ArrayBuffer | Uint8Array | string) }]);
    }
    case 'shapefile': {
      const payload = raw ?? (typeof def.url === 'string' ? await (await fetchImpl(def.url)).arrayBuffer() : undefined);
      if (payload === undefined) throw new SdkError('INVALID_CONFIG', 'shapefile 图层需要 zip 数据或 url');
      const { default: shpjs } = await import('shpjs');
      const parsed = await shpjs(payload as never,
        params.whiteList ? [...(params.whiteList as string[])] : undefined) as unknown;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const features: GeoJsonFeature[] = [];
      for (const fc of list) {
        const obj = fc as GeoJsonFeatureCollection | undefined;
        if (obj?.type === 'FeatureCollection') features.push(...(obj.features ?? []));
        else if (obj?.type === 'Feature') features.push(obj as unknown as GeoJsonFeature);
      }
      return toFeatureCollection(features);
    }
    case 'kml': {
      if (typeof raw !== 'string') throw new SdkError('INVALID_CONFIG', 'KML 需要文本');
      return parseXmlFeatures(raw, ['placemark']);
    }
    case 'gpx': {
      if (typeof raw !== 'string') throw new SdkError('INVALID_CONFIG', 'GPX 需要文本');
      return parseXmlFeatures(raw, ['wpt', 'rtept', 'trkpt', 'rte', 'trkseg']);
    }
    case 'csv': {
      if (typeof raw !== 'string') throw new SdkError('INVALID_CONFIG', 'CSV 需要文本');
      return toFeatureCollection(parseCsvWithCoords(raw, params as never));
    }
    case 'coordlist': {
      return toFeatureCollection(parseCoordList(raw, params as never));
    }
    case 'topojson': {
      const topo = raw as Parameters<typeof topoToFeature>[0];
      const objectKey = String(params.object ?? Object.keys((topo?.objects ?? {}) as Record<string, unknown>)[0] ?? '');
      if (!objectKey) return toFeatureCollection([]);
      const fc = topoToFeature(topo, (topo as { objects: Record<string, unknown> }).objects[objectKey] as never);
      return fc as unknown as GeoJsonFeatureCollection;
    }
    default:
      throw new SdkError('CAPABILITY_UNSUPPORTED', `Cesium 引擎暂不支持矢量数据类型：${def.type}`);
  }
}
