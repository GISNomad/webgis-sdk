/**
 * Nominatim 地理编码（纯 fetch 封装，不依赖 maplibre-gl-geocoder 插件）。
 *
 * 对齐 MapLibre 官方案例：geocode-with-nominatim
 * 注意：Nominatim 公开服务有速率限制（≤1 req/s）与 User-Agent 要求；
 * 生产环境建议部署自有实例并通过 endpoint 指向，或走后端代理。
 */

export interface MapLibreGeocodeResult {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  place_name: string;
  text: string;
  place_type: ['place'];
  center: [number, number];
  bbox?: [number, number, number, number];
  properties: Record<string, unknown>;
}

export interface MapLibreNominatimOptions {
  /** Nominatim 服务地址，默认 https://nominatim.openstreetmap.org */
  endpoint?: string;
  /** 最大结果数，默认 5 */
  limit?: number;
  /** 结果语言，默认 zh-CN */
  acceptLanguage?: string;
  /** 限制国家码，如 cn */
  countryCodes?: string;
  /** 请求超时毫秒，默认 8000 */
  timeoutMs?: number;
  /** 自定义 fetch（便于代理或测试注入） */
  fetchImpl?: typeof fetch;
}

export interface MapLibreGeocodeResponse {
  features: MapLibreGeocodeResult[];
}

const DEFAULT_ENDPOINT = 'https://nominatim.openstreetmap.org';

/** 正向地理编码：把地址文本转换为带 bbox 中心的点要素集合 */
export async function geocodeWithNominatim(
  query: string,
  opts: MapLibreNominatimOptions = {},
): Promise<MapLibreGeocodeResponse> {
  const endpoint = (opts.endpoint ?? DEFAULT_ENDPOINT).replace(/\/$/, '');
  const params = new URLSearchParams({
    q: query,
    format: 'geojson',
    addressdetails: '1',
    limit: String(opts.limit ?? 5),
  });
  if (opts.countryCodes) params.set('countrycodes', opts.countryCodes);
  const url = `${endpoint}/search?${params.toString()}`;
  const doFetch = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 8000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  let response: Response;
  try {
    response = await doFetch(url, {
      headers: { Accept: 'application/geo+json', 'Accept-Language': opts.acceptLanguage ?? 'zh-CN' },
      ...(controller ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
  if (!response.ok) throw new Error(`地理编码请求失败：${response.status} ${url}`);
  const geojson = await response.json() as {
    features?: Array<{
      bbox?: [number, number, number, number];
      properties?: { display_name?: string; [key: string]: unknown };
      geometry?: { type?: string; coordinates?: unknown };
    }>;
  };
  const features: MapLibreGeocodeResult[] = [];
  for (const f of geojson.features ?? []) {
    let center: [number, number] | undefined;
    if (f.bbox && f.bbox.length === 4) {
      center = [(f.bbox[0] + f.bbox[2]) / 2, (f.bbox[1] + f.bbox[3]) / 2];
    } else if (f.geometry?.type === 'Point' && Array.isArray(f.geometry.coordinates)) {
      center = f.geometry.coordinates as [number, number];
    }
    if (!center) continue;
    const name = f.properties?.display_name ?? query;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: center },
      place_name: name,
      text: name,
      place_type: ['place'],
      center,
      ...(f.bbox ? { bbox: f.bbox } : {}),
      properties: f.properties ?? {},
    });
  }
  return { features };
}
