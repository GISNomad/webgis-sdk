/** Cesium 服务补齐：WMTS Capabilities、WFS-T、WCS / WPS / CSW、TMS、OGC API、批量加载 */

import type {
  CswQuery, CswRecord, CswResult, ServiceBatchItem, ServiceBatchOptions, ServiceBatchResult,
  ServiceFetchOptions, ServiceLayerHandle, WcsOptions, WfsTransactionOptions, WfsTransactionResult,
  WmtsCapabilitiesInfo, WmtsLayerInfo, WmtsOptions, WpsExecuteOptions, WpsHandle,
} from '../../types';
import { SdkError } from '../../types/common';
import type { CesiumEngine } from './cesium-engine';

function appendKvp(url: string, params: Record<string, string>): string {
  const out = new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost');
  for (const [k, v] of Object.entries(params)) out.searchParams.set(k, v);
  return out.toString();
}

async function fetchText(url: string, opts: ServiceFetchOptions = {}): Promise<string> {
  const resp = await fetch(url, {
    headers: opts.headers,
    credentials: opts.withCredentials ? 'include' : 'same-origin',
    signal: opts.signal,
  });
  if (!resp.ok) throw new SdkError('SERVICE_LOAD_FAILED', `服务请求失败：${resp.status} ${url.slice(0, 120)}`);
  return resp.text();
}

function descendants(el: Element | undefined, tag: string): Element[] {
  if (!el) return [];
  return Array.from(el.getElementsByTagName('*')).filter((e) => e.localName.toLowerCase() === tag.toLowerCase());
}

function xmlNodes(xml: string, tag: string): Element[] {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  return descendants(doc.documentElement, tag);
}

function xmlText(el: Element | undefined, tag: string): string {
  return descendants(el, tag)[0]?.textContent?.trim() ?? '';
}

function handleFromLayer(engine: CesiumEngine, id: string): ServiceLayerHandle {
  return {
    id,
    remove: () => { engine.removeLayer(id); },
    update: (next) => {
      if (typeof next.visible === 'boolean') engine.setLayerVisible(id, next.visible);
      if (typeof next.opacity === 'number') engine.setLayerOpacity(id, next.opacity);
    },
    on: (event, cb) => engine.on(event, cb),
    off: (event, cb) => engine.off(event, cb),
  };
}

export function createCesiumServices(engine: CesiumEngine) {
  const getWmtsCapabilities = async (
    url: string,
    opts: { headers?: Record<string, string>; force?: boolean } = {},
  ): Promise<WmtsCapabilitiesInfo> => {
    void opts.force;
    const capUrl = appendKvp(url, { service: 'WMTS', request: 'GetCapabilities' });
    const xml = await fetchText(capUrl, opts);
    const root = xmlNodes(xml, 'Capabilities')[0];
    const layers: WmtsLayerInfo[] = xmlNodes(xml, 'Layer').map((el) => {
      const id = xmlText(el, 'Identifier');
      const formats = descendants(el, 'Format').map((n) => n.textContent?.trim() ?? '').filter(Boolean);
      const styles = descendants(el, 'Style').map((s) => ({
        identifier: xmlText(s, 'Identifier'),
        title: xmlText(s, 'Title') || undefined,
        isDefault: s.getAttribute('isDefault') === 'true',
      }));
      const matrixSets = descendants(el, 'TileMatrixSetLink')
        .map((m) => xmlText(m, 'TileMatrixSet')).filter(Boolean);
      const dims: WmtsLayerInfo['dimensions'] = {};
      for (const d of descendants(el, 'Dimension')) {
        const key = d.getAttribute('identifier') ?? xmlText(d, 'Identifier');
        if (!key) continue;
        dims[key] = { default: d.getAttribute('default') ?? undefined, values: (d.textContent ?? '').split(',').map((v) => v.trim()).filter(Boolean) };
      }
      const bboxEl = descendants(el, 'WGS84BoundingBox')[0];
      const lower = bboxEl ? xmlText(bboxEl, 'LowerCorner').split(/\s+/).map(Number) : [];
      const upper = bboxEl ? xmlText(bboxEl, 'UpperCorner').split(/\s+/).map(Number) : [];
      return {
        identifier: id, title: xmlText(el, 'Title') || undefined, abstract: xmlText(el, 'Abstract') || undefined,
        matrixSets, defaultMatrixSet: matrixSets[0], styles, formats, dimensions: dims,
        wgs84BoundingBox: lower.length >= 2 && upper.length >= 2
          ? [lower[0], lower[1], upper[0], upper[1]] : undefined,
      };
    });
    return {
      url, version: root?.getAttribute('version') ?? undefined, serviceTitle: xmlText(root, 'Title') || undefined,
      layers, raw: { xml, url },
    };
  };

  return {
    getWmtsCapabilities,

    async addWmtsFromCapabilities(url: string, layer: string, opts: WmtsOptions = {}): Promise<ServiceLayerHandle> {
      const cap = await getWmtsCapabilities(url, opts);
      const info = cap.layers.find((l) => l.identifier === layer || l.title === layer);
      if (!info) throw new SdkError('SERVICE_LOAD_FAILED', `WMTS Capabilities 中未找到图层：${layer}`);
      const id = String(opts.id ?? `wmts-${layer}`);
      const capUrl = appendKvp(url, { service: 'WMTS', request: 'GetTile', layer: info.identifier });
      engine.addLayer({
        id, name: opts.name ?? info.title ?? layer, type: 'wmts', url: capUrl,
        params: {
          layer: info.identifier,
          matrixSet: opts.matrixSet ?? info.defaultMatrixSet ?? 'EPSG:3857',
          style: opts.wmtsStyle ?? info.styles.find((s) => s.isDefault)?.identifier ?? 'default',
          format: info.formats[0] ?? 'image/png',
          ...(opts.params ?? {}),
        },
        visible: opts.visible, opacity: opts.opacity, zIndex: opts.zIndex,
      });
      return handleFromLayer(engine, id);
    },

    async wfsTransaction(layerId: string, changes: WfsTransactionOptions): Promise<WfsTransactionResult> {
      const rec = (engine as unknown as {
        layers: { get(id: string): { def?: { url?: string; params?: Record<string, unknown> } } | undefined };
      }).layers.get(layerId);
      const url = rec?.def?.url ?? '';
      if (!url) throw new SdkError('INVALID_CONFIG', `WFS 图层不存在或无服务地址：${layerId}`);
      const typeName = String(rec?.def?.params?.typeName ?? rec?.def?.params?.typename ?? layerId);
      const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const geomXml = (geom: { type: string; coordinates?: unknown } | null | undefined): string => {
        if (!geom) return '';
        if (geom.type === 'Point') {
          const c = geom.coordinates as number[];
          return `<gml:Point><gml:pos>${c[1]} ${c[0]}</gml:pos></gml:Point>`;
        }
        if (geom.type === 'Polygon') {
          const ring = ((geom.coordinates as number[][][])[0] ?? []).map((c) => `${c[1]} ${c[0]}`).join(' ');
          return `<gml:Polygon><gml:exterior><gml:LinearRing><gml:posList>${ring}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon>`;
        }
        return '';
      };
      const inserts = (changes.insert ?? []).map((f) =>
        `<wfs:Insert><wfs:FeatureCollection><wfs:featureMember><${esc(typeName)}>${geomXml(f.geometry)}</${esc(typeName)}></wfs:featureMember></wfs:FeatureCollection></wfs:Insert>`).join('');
      const updates = (changes.update ?? []).map((f) =>
        `<wfs:Update typeName="${esc(typeName)}"><wfs:Property><wfs:Name>the_geom</wfs:Name><wfs:Value>${geomXml(f.geometry)}</wfs:Value></wfs:Property><wfs:Filter><ogc:FeatureId fid="${esc(String(f.id ?? ''))}"/></wfs:Filter></wfs:Update>`).join('');
      const deletes = (changes.delete ?? []).map((f) =>
        `<wfs:Delete typeName="${esc(typeName)}"><ogc:Filter><ogc:FeatureId fid="${esc(String(f.id ?? ''))}"/></ogc:Filter></wfs:Delete>`).join('');
      const xml = `<?xml version="1.0" encoding="UTF-8"?><wfs:Transaction service="WFS" version="1.1.0" xmlns:wfs="http://www.opengis.net/wfs" xmlns:gml="http://www.opengis.net/gml" xmlns:ogc="http://www.opengis.net/ogc">${inserts}${updates}${deletes}</wfs:Transaction>`;
      const resp = await fetch(appendKvp(url, { service: 'WFS', request: 'Transaction' }), {
        method: 'POST', headers: { 'Content-Type': 'text/xml', ...changes.headers }, body: xml,
      });
      if (!resp.ok) throw new SdkError('SERVICE_LOAD_FAILED', `WFS-T 事务失败：${resp.status}`);
      const text = await resp.text();
      return {
        totalInserted: Number(xmlNodes(text, 'totalInserted')[0]?.textContent ?? changes.insert?.length ?? 0),
        totalUpdated: Number(xmlNodes(text, 'totalUpdated')[0]?.textContent ?? changes.update?.length ?? 0),
        totalDeleted: Number(xmlNodes(text, 'totalDeleted')[0]?.textContent ?? changes.delete?.length ?? 0),
        insertIds: xmlNodes(text, 'FeatureId').map((n) => n.getAttribute('fid') ?? '').filter(Boolean),
      };
    },

    addTms(url: string, opts: Record<string, unknown> = {}): ServiceLayerHandle {
      const id = String(opts.id ?? `tms-${Date.now()}`);
      engine.addLayer({ ...(opts as Record<string, unknown>), id, type: 'tms', url } as never);
      return handleFromLayer(engine, id);
    },

    addWcs(url: string, coverage: string, opts: WcsOptions = {}): ServiceLayerHandle {
      const id = String(opts.id ?? `wcs-${coverage}`);
      const kvp: Record<string, string> = {
        service: 'WCS', request: 'GetCoverage', version: '2.0.1', coverageId: coverage, format: opts.format ?? 'image/geotiff',
      };
      if (opts.bbox) kvp.subsetting = `http://www.opengis.net/def/crs/EPSG/0/4326(${opts.bbox[1]},${opts.bbox[3]})`;
      engine.addLayer({ id, name: opts.name ?? coverage, type: 'wms', url: appendKvp(url, kvp), basemap: true, visible: opts.visible, opacity: opts.opacity });
      return handleFromLayer(engine, id);
    },

    addWps(url: string, processId: string, opts: WpsExecuteOptions = {}): WpsHandle {
      const id = String(opts.id ?? `wps-${processId}`);
      let state: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled' = 'running';
      let result: string | Record<string, unknown> | null = null;
      const controller = new AbortController();
      const task = (async () => {
        try {
          const body = `<wps:Execute service="WPS" version="${opts.version ?? '1.0.0'}" xmlns:wps="http://www.opengis.net/wps/1.0.0"><ows:Identifier xmlns:ows="http://www.opengis.net/ows/1.1">${processId}</ows:Identifier></wps:Execute>`;
          const resp = await fetch(appendKvp(url, { service: 'WPS', request: 'Execute', identifier: processId }), {
            method: 'POST', headers: { 'Content-Type': 'text/xml', ...opts.headers }, body, signal: opts.signal ?? controller.signal,
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          result = await resp.text();
          state = 'succeeded';
          return result;
        } catch {
          state = 'failed';
          return null;
        }
      })();
      return {
        id, url, processId,
        status: () => state,
        getResult: async () => (state === 'pending' || state === 'running' ? await task : result),
        cancel: () => { controller.abort(); state = 'cancelled'; },
        remove: () => { controller.abort(); },
      };
    },

    async addCsw(url: string, query: CswQuery, opts: ServiceFetchOptions = {}): Promise<CswResult> {
      const kvp: Record<string, string> = {
        service: 'CSW', version: '2.0.2', request: 'GetRecords', resultType: 'results', outputFormat: 'application/json',
      };
      if (query.q || query.anyText) kvp.q = query.q ?? query.anyText ?? '';
      if (query.maxRecords) kvp.maxRecords = String(query.maxRecords);
      if (query.startIndex) kvp.startIndex = String(query.startIndex);
      const text = await fetchText(appendKvp(url, kvp), opts);
      try {
        const json = JSON.parse(text) as Record<string, unknown>;
        const records = ((json.records ?? []) as Array<Record<string, unknown>>).map((r, i): CswRecord => ({
          id: String(r.id ?? r.identifier ?? `csw-${i}`),
          title: String(r.title ?? r.dc_title ?? ''),
          abstract: String(r.abstract ?? ''),
          bbox: r.bbox as CswRecord['bbox'],
          links: (r.links as Array<{ url?: string; href?: string }> | undefined)?.map((l) => l.url ?? l.href ?? '').filter(Boolean),
          raw: r,
        }));
        return { total: Number(json.numberMatched ?? json.total ?? records.length), returned: records.length, records };
      } catch {
        const records = xmlNodes(text, 'MD_Metadata').map((el, i): CswRecord => ({
          id: xmlText(el, 'fileIdentifier') || `csw-${i}`, title: xmlText(el, 'title'), abstract: xmlText(el, 'abstract') || undefined,
        }));
        return { total: records.length, returned: records.length, records };
      }
    },

    addOgcApiMaps(url: string, opts: Record<string, unknown> = {}): ServiceLayerHandle {
      const id = String(opts.id ?? `ogc-maps-${Date.now()}`);
      engine.addLayer({ ...(opts as Record<string, unknown>), id, type: 'ogc-api-maps', url } as never);
      return handleFromLayer(engine, id);
    },

    addOgcApiCoverages(url: string, coverage: string, opts: Record<string, unknown> = {}): ServiceLayerHandle {
      const id = String(opts.id ?? `ogc-cov-${coverage}`);
      engine.addLayer({ ...(opts as Record<string, unknown>), id, name: String(opts.name ?? coverage), type: 'ogc-api-tiles', url: `${url.replace(/\/$/, '')}/coverages/${coverage}` } as never);
      return handleFromLayer(engine, id);
    },

    async addServiceBatch(list: readonly ServiceBatchItem[], opts: ServiceBatchOptions = {}): Promise<ServiceBatchResult> {
      const result: ServiceBatchResult = { total: list.length, succeeded: [], failed: [] };
      const concurrency = Math.max(1, opts.concurrency ?? 4);
      let cursor = 0;
      const worker = async () => {
        while (cursor < list.length) {
          const item = list[cursor++];
          try {
            const fn = (engine as unknown as Record<string, (...args: unknown[]) => unknown>)[item.method];
            if (typeof fn !== 'function') throw new SdkError('CAPABILITY_UNSUPPORTED', `Cesium 引擎不支持服务方法：${item.method}`);
            const handle = await fn.call(engine, ...(item.args ?? [])) as ServiceLayerHandle;
            result.succeeded.push({ id: item.id ?? handle?.id, handle });
            opts.onSuccess?.(handle);
          } catch (err) {
            const error = err instanceof SdkError ? err : new SdkError('SERVICE_LOAD_FAILED', String(err));
            result.failed.push({ id: item.id, error });
            opts.onError?.(error);
            if (!opts.continueOnError && opts.continueOnError !== undefined) break;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
      opts.onComplete?.();
      return result;
    },
  };
}
