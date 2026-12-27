/** 跨引擎地理编码：支持注入 provider/endpoint，默认使用可配置的 Nominatim 兼容接口 */

import type { GeocodeOptions, LngLat, ReverseGeocodeOptions } from '../types';

export async function geocodeAddress(address: string, opts: GeocodeOptions = {}): Promise<LngLat[]> {
  const run = async (): Promise<LngLat[]> => {
    if (opts.provider) return opts.provider(address, opts);
    const endpoint = opts.endpoint ?? 'https://nominatim.openstreetmap.org/search';
    const params = new URLSearchParams({
      format: 'json', q: address, limit: String(opts.limit ?? 5), 'accept-language': opts.lang ?? 'zh-CN',
    });
    const resp = await fetch(`${endpoint}?${params.toString()}`);
    if (!resp.ok) throw new Error(`地理编码服务失败：HTTP ${resp.status}`);
    const data = await resp.json() as Array<{ lon?: string; lat?: string }>;
    return data
      .map((r) => [Number(r.lon), Number(r.lat)] as LngLat)
      .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  };
  try {
    const result = await run();
    opts.onSuccess?.(result);
    return result;
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    opts.onError?.(error);
    throw error;
  }
}

export async function reverseGeocode(lng: number, lat: number, opts: ReverseGeocodeOptions = {}): Promise<string> {
  const run = async (): Promise<string> => {
    if (opts.provider) return opts.provider(lng, lat, opts);
    const endpoint = opts.endpoint ?? 'https://nominatim.openstreetmap.org/reverse';
    const params = new URLSearchParams({
      format: 'json', lon: String(lng), lat: String(lat), 'accept-language': opts.lang ?? 'zh-CN',
    });
    const resp = await fetch(`${endpoint}?${params.toString()}`);
    if (!resp.ok) throw new Error(`逆地理编码服务失败：HTTP ${resp.status}`);
    const data = await resp.json() as { display_name?: string };
    return data.display_name ?? '';
  };
  try {
    const result = await run();
    opts.onSuccess?.(result);
    return result;
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    opts.onError?.(error);
    throw error;
  }
}
