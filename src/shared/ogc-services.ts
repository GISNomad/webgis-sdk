/**
 * 引擎无关的 OGC 服务协议工具：WMTS Capabilities、GML3 要素、CSW、WPS、OGC API Tiles/Maps。
 * 仅使用浏览器原生 fetch / DOMParser，不依赖任何地图引擎类型。
 */

import { SdkError } from '../types/common';
import type {
  Bounds, CswQuery, CswRecord, CswResult, GeoJsonFeature, GeoJsonFeatureCollection,
  GeoJsonGeometry, WmtsCapabilitiesInfo, WmtsLayerInfo, WpsHandle,
} from '../types';

export interface ServiceFetchOpts {
  headers?: Record<string, string>;
  withCredentials?: boolean;
}

function serviceError(url: string, err: unknown): SdkError {
  return new SdkError('SERVICE_LOAD_FAILED', `服务请求失败：${err instanceof Error ? err.message : String(err)}`, {
    context: { url },
  });
}

export async function fetchText(url: string, opts: ServiceFetchOpts = {}): Promise<string> {
  try {
    const resp = await fetch(url, {
      headers: opts.headers,
      credentials: opts.withCredentials ? 'include' : 'same-origin',
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.text();
  } catch (err) {
    throw serviceError(url, err);
  }
}

export async function fetchJson<T>(url: string, opts: ServiceFetchOpts = {}): Promise<T> {
  const text = await fetchText(url, opts);
  try {
    return JSON.parse(text) as T;
  } catch (err) {
    throw serviceError(url, err);
  }
}

export function ensureKvp(url: string, params: Record<string, string>): string {
  const u = new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost');
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

export function parseXml(text: string, url = ''): Document {
  if (typeof DOMParser === 'undefined') throw serviceError(url, new Error('当前环境不支持 DOMParser'));
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    throw serviceError(url, new Error('XML 解析失败'));
  }
  return doc;
}

function local(node: Element): string {
  const name = node.localName || node.nodeName || '';
  const idx = name.lastIndexOf(':');
  return idx >= 0 ? name.slice(idx + 1) : name;
}

function childText(node: Element | Document, names: readonly string[]): string | undefined {
  const want = new Set(names.map((n) => n.toLowerCase()));
  const all = node.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    if (want.has(local(all[i]).toLowerCase())) {
      const text = all[i].textContent?.trim();
      if (text) return text;
    }
  }
  return undefined;
}

function childrenNamed(node: Element | Document, name: string): Element[] {
  const target = name.toLowerCase();
  return Array.from(node.getElementsByTagName('*')).filter((el) => local(el).toLowerCase() === target);
}

/** 解析 WMTS 1.0.0 GetCapabilities，返回与 SDK 契约一致的结构 */
export async function fetchWmtsCapabilities(
  url: string,
  opts: ServiceFetchOpts = {},
): Promise<WmtsCapabilitiesInfo> {
  const capUrl = /[?&]request=getcapabilities/i.test(url) || /capabilities\.xml$/i.test(url)
    ? url
    : ensureKvp(url, { SERVICE: 'WMTS', REQUEST: 'GetCapabilities', VERSION: '1.0.0' });
  const doc = parseXml(await fetchText(capUrl, opts), capUrl);
  const contents = childrenNamed(doc, 'Contents')[0];
  const matrixSets: Record<string, string[]> = {};
  for (const ms of childrenNamed(contents ?? doc, 'TileMatrixSet')) {
    const id = childText(ms, ['Identifier', 'ows:Identifier']);
    if (!id) continue;
    matrixSets[id] = childrenNamed(ms, 'TileMatrix')
      .map((tm) => childText(tm, ['Identifier', 'ows:Identifier']) ?? '')
      .filter(Boolean);
  }
  const layers: WmtsLayerInfo[] = childrenNamed(contents ?? doc, 'Layer').map((l) => {
    const identifier = childText(l, ['Identifier', 'ows:Identifier']) ?? '';
    const styles = childrenNamed(l, 'Style').map((s) => ({
      identifier: childText(s, ['Identifier', 'ows:Identifier']) ?? 'default',
      title: childText(s, ['Title', 'ows:Title']),
      isDefault: s.getAttribute('isDefault') === 'true',
    }));
    const matrixLinks = childrenNamed(l, 'TileMatrixSetLink')
      .map((m) => childText(m, ['TileMatrixSet', 'ows:TileMatrixSet']) ?? '')
      .filter(Boolean);
    const rest = childrenNamed(l, 'ResourceURL')
      .find((r) => (r.getAttribute('resourceType') ?? '').toLowerCase() === 'tile' && r.getAttribute('template'));
    const formats = childrenNamed(l, 'Format').map((f) => f.textContent?.trim() ?? '').filter(Boolean);
    const wgs = childText(l, ['WGS84BoundingBox', 'ows:WGS84BoundingBox']);
    const nums = wgs ? wgs.split(/[\s,]+/).map(Number).filter(Number.isFinite) : [];
    return {
      identifier,
      title: childText(l, ['Title', 'ows:Title']),
      abstract: childText(l, ['Abstract', 'ows:Abstract']),
      matrixSets: matrixLinks,
      defaultMatrixSet: matrixLinks[0],
      styles: styles.length ? styles : [{ identifier: 'default', isDefault: true }],
      formats: formats.length ? formats : ['image/png'],
      requestEncoding: (rest ? 'REST' : 'KVP') as 'REST' | 'KVP',
      tileUrlTemplates: rest ? [rest.getAttribute('template')!] : undefined,
      wgs84BoundingBox: nums.length >= 4 ? [nums[0], nums[1], nums[2], nums[3]] as Bounds : undefined,
    };
  }).filter((l) => l.identifier);
  return {
    url: capUrl,
    version: doc.documentElement.getAttribute('version') ?? undefined,
    serviceTitle: childText(doc, ['Title', 'ows:Title']),
    layers,
    raw: { matrixSets },
  };
}

/** 根据 Capabilities 生成 Leaflet 可直接使用的 {z}/{y}/{x} 瓦片模板 */
export function wmtsTileTemplate(
  cap: WmtsCapabilitiesInfo,
  layerId: string,
  opts: { matrixSet?: string; style?: string; format?: string } = {},
): string {
  const layer = cap.layers.find((l) => l.identifier === layerId);
  if (!layer) throw new SdkError('INVALID_CONFIG', `WMTS Capabilities 中未找到图层：${layerId}`);
  // Web Mercator 底图叠加时优先选择 EPSG:3857 / GoogleMapsCompatible 矩阵集，
  // 否则服务默认 WGS84 矩阵集会导致瓦片与底图错位。
  const matrixSet = opts.matrixSet
    ?? layer.matrixSets.find((m) => /3857|GoogleMapsCompatible/i.test(m))
    ?? layer.defaultMatrixSet
    ?? 'EPSG:3857';
  const style = opts.style ?? layer.styles.find((s) => s.isDefault)?.identifier ?? 'default';
  const format = opts.format ?? layer.formats[0] ?? 'image/png';
  const rest = layer.tileUrlTemplates?.[0];
  if (rest) {
    // EOX 等服务的 Capabilities 使用 https 发布，但 ResourceURL 仍写 http，
    // 浏览器直连会触发 307 跳转导致瓦片长期空白；同域升级为 https 避免跳转
    const upgraded = /^http:\/\//i.test(rest) && /^https:\/\//i.test(cap.url)
      ? rest.replace(/^http:\/\//i, 'https://') : rest;
    return upgraded
      .replace(/\{layer\}/gi, layerId)
      .replace(/\{style\}/gi, style)
      .replace(/\{TileMatrixSet\}/gi, matrixSet)
      .replace(/\{Style\}/gi, style)
      .replace(/\{Format\}/gi, encodeURIComponent(format))
      .replace(/\{TileMatrix\}/gi, '{z}')
      .replace(/\{TileRow\}/gi, '{y}')
      .replace(/\{TileCol\}/gi, '{x}');
  }
  const matrixSets = (cap.raw?.matrixSets ?? {}) as Record<string, string[]>;
  const ids = matrixSets[matrixSet] ?? [];
  const first = ids[0] ?? '0';
  const prefix = first.replace(/0+$/, '');
  const matrixPattern = prefix ? `${prefix}{z}` : '{z}';
  const base = cap.url.replace(/[?&]request=getcapabilities/i, '').replace(/\?$/, '');
  return ensureKvp(base, {
    service: 'WMTS', request: 'GetTile', version: cap.version ?? '1.0.0',
    layer: layerId, style, format, tilematrixset: matrixSet,
    tilematrix: matrixPattern, tilerow: '{y}', tilecol: '{x}',
  }).replace(/%7B(z|y|x)%7D/g, (_m, key: string) => `{${key}}`);
}

function parseGmlCoords(text: string | undefined): number[][] {
  if (!text) return [];
  const nums = text.trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
  const out: number[][] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) out.push([nums[i], nums[i + 1]]);
  return out;
}

/** 解析 WFS 1.1.0 GML3.1.1 GetFeature 响应（ArcGIS SampleWorldCities 等） */
export function parseGml3Features(text: string): GeoJsonFeatureCollection {
  const doc = parseXml(text);
  const members = childrenNamed(doc, 'featureMember');
  const features: GeoJsonFeature[] = [];
  for (const member of members) {
    const geomNodes = childrenNamed(member, 'Point')
      .concat(childrenNamed(member, 'LineString'))
      .concat(childrenNamed(member, 'Polygon'))
      .concat(childrenNamed(member, 'MultiPolygon'));
    const props: Record<string, unknown> = {};
    for (const child of Array.from(member.firstElementChild?.children ?? [])) {
      if (local(child).toLowerCase() === 'geometry' || child.getElementsByTagName('*').length > 1) continue;
      const value = child.textContent?.trim();
      if (value) props[(child.nodeName || local(child)).split(':').pop() ?? local(child)] = value;
    }
    for (let gi = 0; gi < geomNodes.length; gi++) {
      const node = geomNodes[gi];
      const kind = local(node).toLowerCase();
      let geometry: GeoJsonGeometry | null = null;
      if (kind === 'point') {
        const c = parseGmlCoords(childText(node, ['pos', 'coordinates']));
        if (c[0]) geometry = { type: 'Point', coordinates: c[0] };
      } else if (kind === 'linestring') {
        const c = parseGmlCoords(childText(node, ['posList', 'coordinates']));
        if (c.length >= 2) geometry = { type: 'LineString', coordinates: c };
      } else if (kind === 'polygon') {
        const rings = childrenNamed(node, 'LinearRing')
          .map((r) => parseGmlCoords(childText(r, ['posList', 'coordinates'])))
          .filter((r) => r.length >= 3);
        if (rings.length) geometry = { type: 'Polygon', coordinates: rings };
      } else if (kind === 'multipolygon') {
        const polys = childrenNamed(node, 'Polygon').map((p) =>
          childrenNamed(p, 'LinearRing')
            .map((r) => parseGmlCoords(childText(r, ['posList', 'coordinates'])))
            .filter((r) => r.length >= 3),
        ).filter((rings) => rings.length);
        if (polys.length) geometry = { type: 'MultiPolygon', coordinates: polys };
      }
      if (!geometry) continue;
      features.push({
        type: 'Feature',
        id: `${member.getAttribute('fid') ?? `gml-${features.length}`}-${gi}`,
        properties: props,
        geometry,
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

/** CSW 2.0.2 GetRecords 目录检索 */
export async function fetchCsw(url: string, query: CswQuery, opts: ServiceFetchOpts = {}): Promise<CswResult> {
  const params: Record<string, string> = {
    service: 'CSW', version: '2.0.2', request: 'GetRecords', resultType: 'results',
    outputFormat: 'application/xml', outputSchema: 'http://www.opengis.net/cat/csw/2.0.2',
    maxRecords: String(query.maxRecords ?? 20), startIndex: String(query.startIndex ?? 1),
  };
  const q = [query.q, query.anyText, ...(query.keywords ?? [])].filter(Boolean).join(' ');
  if (q) params.q = q;
  if (query.bbox) params.bbox = query.bbox.join(',');
  const requestUrl = ensureKvp(url, params);
  const doc = parseXml(await fetchText(requestUrl, opts), requestUrl);
  const matched = childrenNamed(doc, 'Record').concat(childrenNamed(doc, 'MD_Metadata'));
  const records: CswRecord[] = matched.map((node, i) => {
    const get = (names: string[]) => childText(node, names);
    const bboxRaw = get(['BoundingBox', 'EX_GeographicBoundingBox']);
    const nums = bboxRaw ? bboxRaw.split(/[\s,]+/).map(Number).filter(Number.isFinite) : [];
    return {
      id: get(['identifier', 'fileIdentifier', 'ID']) ?? `csw-${i + 1}`,
      title: get(['title', 'Title']) ?? '未命名记录',
      abstract: get(['abstract', 'Abstract']),
      type: get(['type', 'hierarchyLevel']),
      bbox: nums.length >= 4 ? [nums[0], nums[1], nums[2], nums[3]] as Bounds : undefined,
      links: childrenNamed(node, 'reference').concat(childrenNamed(node, 'onlineResource'))
        .map((n) => n.getAttribute('href') ?? n.textContent?.trim() ?? '')
        .filter(Boolean),
    };
  });
  return {
    total: Number(childText(doc, ['numberMatched', 'totalResults']) ?? records.length),
    returned: records.length,
    records,
  };
}

/** WPS 1.0.0 Execute */
export function executeWps(url: string, processId: string, opts: ServiceFetchOpts = {}): WpsHandle {
  let seq = 0;
  const id = `wps-${++seq}`;
  let state: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled' = 'pending';
  let result: string | Record<string, unknown> | null = null;
  let cancelled = false;
  const listeners = new Map<string, Set<(payload?: unknown) => void>>();
  const emit = (event: string, payload?: unknown): void => {
    listeners.get(event)?.forEach((cb) => cb(payload));
  };
  const executeUrl = ensureKvp(url, {
    service: 'WPS', version: '1.0.0', request: 'Execute', identifier: processId, responseDocument: 'ExecuteResponse',
  });
  void (async () => {
    try {
      state = 'running';
      emit('running', { id });
      const text = await fetchText(executeUrl, opts);
      if (cancelled) { state = 'cancelled'; emit('done'); return; }
      const doc = parseXml(text, executeUrl);
      const statusText = childText(doc, ['Status', 'statusInfo', 'ProcessStatus']) ?? '';
      const succeeded = /succeeded|success/i.test(statusText) || !/failed|error/i.test(statusText);
      result = text;
      state = succeeded ? 'succeeded' : 'failed';
      emit(state, { id, result });
      emit('done');
    } catch (err) {
      if (cancelled) { state = 'cancelled'; emit('done'); return; }
      state = 'failed';
      emit('failed', { id, error: serviceError(executeUrl, err) });
      emit('done');
    }
  })();
  return {
    id, url: executeUrl, processId,
    status: () => state,
    getResult: async () => {
      if (state === 'pending' || state === 'running') {
        await new Promise<void>((resolve) => {
          const done = (): void => { listeners.get('done')?.delete(done); resolve(); };
          if (!listeners.has('done')) listeners.set('done', new Set());
          listeners.get('done')!.add(done);
        });
      }
      return result;
    },
    cancel: () => { cancelled = true; state = 'cancelled'; emit('cancelled', { id }); emit('done'); },
    remove: () => { cancelled = true; listeners.clear(); },
  };
}

export async function fetchOgcApiTilesTemplate(url: string, opts: ServiceFetchOpts = {}): Promise<string> {
  const base = url.replace(/\/+$/, '');
  const meta = await fetchJson<{ tilesets?: Array<{ data?: string }>; tileMatrixSets?: string[] }>(
    ensureKvp(`${base}/tiles`, { f: 'json' }), opts,
  );
  const set = meta.tilesets?.[0]?.data ?? meta.tileMatrixSets?.[0] ?? 'WebMercatorQuad';
  return `${base}/tiles/${encodeURIComponent(set)}/{z}/{y}/{x}`;
}

export async function fetchOgcApiMapsId(url: string, opts: ServiceFetchOpts = {}): Promise<string> {
  const base = url.replace(/\/+$/, '');
  const info = await fetchJson<{ maps?: Array<{ id: string }> }>(ensureKvp(`${base}/maps`, { f: 'json' }), opts);
  return info.maps?.[0]?.id ?? 'default';
}
