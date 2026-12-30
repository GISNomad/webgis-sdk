/**
 * 本地 OGC WFS 模拟服务（仅用于 Demo 离线验证 bbox 加载策略与 WFS-T 调用链）
 * 拦截 /mock-ogc/wfs 请求，不依赖外部网络与任何密钥
 */

import type { GeoJsonFeature } from '../src';

const MOCK_FEATURES: GeoJsonFeature[] = Array.from({ length: 24 }, (_, i) => ({
  type: 'Feature' as const,
  id: `wfs-point-${i + 1}`,
  properties: {
    name: `WFS 监测点 ${i + 1}`,
    value: (i * 13) % 100,
    kind: i % 3 === 0 ? 'primary' : 'secondary',
  },
  geometry: {
    type: 'Point' as const,
    coordinates: [116.20 + (i % 6) * 0.06, 39.82 + Math.floor(i / 6) * 0.055],
  },
}));

function mercatorToLonLat(x: number, y: number): [number, number] {
  const lng = (x / 20037508.342789244) * 180;
  const lat = (Math.atan(Math.exp(y / 6378137)) * 2 - Math.PI / 2) * 180 / Math.PI;
  return [lng, lat];
}

function parseBbox(raw: string, version: string | null): [number, number, number, number] | null {
  const tokens = raw.split(',');
  const parts = tokens.slice(0, 4).map(Number);
  if (parts.length < 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const srs = (tokens[4] ?? 'EPSG:4326').toLowerCase();
  if (srs.includes('3857')) {
    const sw = mercatorToLonLat(parts[0], parts[1]);
    const ne = mercatorToLonLat(parts[2], parts[3]);
    return [sw[0], sw[1], ne[0], ne[1]];
  }
  if (srs.includes('4326') || srs.includes('crs:84')) {
    // WFS 1.1.0 的 EPSG:4326 轴序为 lat,lon；WFS 2.0.0 与 SDK getBounds() 为 lon,lat
    return version?.startsWith('1.1') ? [parts[1], parts[0], parts[3], parts[2]]
      : [parts[0], parts[1], parts[2], parts[3]];
  }
  return null;
}

export function installMockOgc(): void {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string'
      ? input
      : input instanceof Request ? input.url : input.toString();
    const parsed = new URL(url, window.location.origin);
    const path = parsed.pathname;

    // OGC API Features：/mock-ogc/ogc/<collection>/items 或 /collections/<collection>/items
    if (path.startsWith('/mock-ogc/ogc/') && path.endsWith('/items')) {
      const payload = {
        type: 'FeatureCollection',
        features: MOCK_FEATURES.slice(0, 6).map((f) => ({
          ...f,
          properties: { name: f.properties?.name, pop: Number(f.properties?.value) },
        })),
      };
      return Promise.resolve(new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/geo+json' },
      }));
    }

    if (!path.startsWith('/mock-ogc/wfs')) return nativeFetch(input, init);

    if (init?.method === 'POST') {
      const body = typeof init.body === 'string' ? init.body : '';
      const inserted = (body.match(/<(?:wfs:)?Insert(?:\s[^>]*)?>/g) ?? []).length;
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<wfs:TransactionResponse xmlns:wfs="http://www.opengis.net/wfs" xmlns:gml="http://www.opengis.net/gml" version="1.1.0">
  <wfs:TransactionSummary>
    <wfs:totalInserted>${inserted}</wfs:totalInserted>
    <wfs:totalUpdated>0</wfs:totalUpdated>
    <wfs:totalDeleted>0</wfs:totalDeleted>
  </wfs:TransactionSummary>
  <wfs:InsertResults>${inserted > 0 ? '<wfs:Feature><ogc:FeatureId xmlns:ogc="http://www.opengis.net/ogc" fid="mock-new-1"/></wfs:Feature>' : ''}</wfs:InsertResults>
</wfs:TransactionResponse>`;
      return Promise.resolve(new Response(xml, { status: 200, headers: { 'Content-Type': 'application/xml' } }));
    }

    const bbox = parsed.searchParams.get('bbox');
    const bounds = bbox ? parseBbox(bbox, parsed.searchParams.get('version')) : null;
    const features = bounds
      ? MOCK_FEATURES.filter((f) => {
          const coord = f.geometry?.coordinates as [number, number] | undefined;
          return coord && coord[0] >= bounds[0] && coord[0] <= bounds[2]
            && coord[1] >= bounds[1] && coord[1] <= bounds[3];
        })
      : MOCK_FEATURES;
    const payload = { type: 'FeatureCollection', features };
    return Promise.resolve(new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
  };
}
