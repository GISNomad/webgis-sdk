/**
 * 跨引擎底图预设：默认在线天地图（矢量 / 影像 / 地形 + 注记），无 key 时降级离线经纬网。
 * 合规约束：源码与构建产物不内嵌有效密钥，key 由宿主配置或用户输入注入。
 */

import type { BasemapConfig, BasemapOption, LayerDef, MapPageConfig } from '../types/map-page';

export const TIANDITU_KEY_STORAGE = 'webgis-sdk:tianditu-key';
export const TIANDITU_KEY_EVENT = 'webgis:tianditu-key-change';
export const OFFLINE_GRID_ID = 'offline-grid';

declare global {
  interface Window {
    __WEBGIS_TIANDITU_KEY__?: string;
  }
}

/** 按优先级读取天地图 key：显式配置 > 全局注入 > URL 参数 > 本地保存 */
export function getTiandituKey(explicit?: string): string {
  if (explicit?.trim()) return explicit.trim();
  if (typeof window === 'undefined') return '';
  const globalKey = window.__WEBGIS_TIANDITU_KEY__?.trim();
  if (globalKey) return globalKey;
  try {
    const urlKey = new URLSearchParams(location.search).get('tk')?.trim();
    if (urlKey) return urlKey;
    return (localStorage.getItem(TIANDITU_KEY_STORAGE) ?? '').trim();
  } catch {
    return '';
  }
}

export function saveTiandituKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(TIANDITU_KEY_STORAGE, key.trim());
    window.dispatchEvent(new CustomEvent(TIANDITU_KEY_EVENT, { detail: { key: key.trim() } }));
  } catch {
    // 隐私模式下 localStorage 不可写，忽略即可
  }
}

export type TiandituLayerType = 'vec_w' | 'cva_w' | 'img_w' | 'cia_w' | 'ter_w';

export function tiandituXyzUrl(type: TiandituLayerType, key: string): string {
  return `https://t{0-7}.tianditu.gov.cn/DataServer?T=${type}&x={x}&y={y}&l={z}&tk=${encodeURIComponent(key.trim())}`;
}

function tdtOption(id: string, name: string, type: TiandituLayerType, key?: string, overlay?: TiandituLayerType): BasemapOption {
  const def: LayerDef = {
    id,
    name,
    type: 'xyz',
    url: tiandituXyzUrl(type, key ?? '__TIANDITU_KEY__'),
    maxZoom: 18,
    metadata: { basemap: true, tianditu: true },
  };
  const overlays: LayerDef[] = overlay ? [{
    id: `${id}-anno`,
    name: '天地图·注记',
    type: 'xyz',
    url: tiandituXyzUrl(overlay, key ?? '__TIANDITU_KEY__'),
    maxZoom: 18,
    metadata: { basemap: true, tianditu: true, basemapOverlay: true },
  }] : [];
  return { id, name, def, overlays };
}

/** 内置离线经纬网底图，无需网络与 key */
export function createOfflineGridOption(): BasemapOption {
  return {
    id: OFFLINE_GRID_ID,
    name: '离线经纬网（无需 key）',
    def: {
      id: OFFLINE_GRID_ID,
      name: '离线经纬网',
      type: 'custom',
      metadata: { basemap: true, offlineGrid: true },
    },
  };
}

/** 生成天地图底图选项（矢量 / 影像 / 地形 / 纯净影像） */
export function createTiandituBasemapOptions(key?: string): BasemapOption[] {
  const tk = key?.trim();
  return [
    tdtOption('tdt-vec', '天地图·矢量', 'vec_w', tk, 'cva_w'),
    tdtOption('tdt-img', '天地图·影像', 'img_w', tk, 'cia_w'),
    tdtOption('tdt-ter', '天地图·地形', 'ter_w', tk, 'cva_w'),
    tdtOption('tdt-img-clean', '天地图·影像（无注记）', 'img_w', tk),
    createOfflineGridOption(),
  ];
}

/** 把底图选项中的密钥占位符替换为当前有效 key */
export function resolveBasemapOptionKey(option: BasemapOption, explicitKey?: string): BasemapOption {
  const key = getTiandituKey(explicitKey);
  if (!key) return option;
  const inject = (def: LayerDef): LayerDef =>
    def.url?.includes('__TIANDITU_KEY__')
      ? { ...def, url: def.url.replace(/__TIANDITU_KEY__/g, encodeURIComponent(key)) }
      : def;
  return {
    ...option,
    def: inject(option.def),
    overlays: option.overlays?.map(inject),
  };
}

/** 解析页面的默认底图配置：未配置时默认天地图矢量，无 key 时降级离线经纬网 */
export function resolveDefaultBasemap(config: MapPageConfig): BasemapConfig {
  const key = getTiandituKey(config.basemap?.key);
  if (config.basemap?.options?.length) {
    return {
      ...config.basemap,
      key,
      id: config.basemap.id || config.basemap.options[0].id,
      switcher: config.basemap.switcher !== false,
    };
  }
  const options = createTiandituBasemapOptions(key || undefined);
  return {
    id: key ? 'tdt-vec' : OFFLINE_GRID_ID,
    key,
    switcher: config.basemap?.switcher !== false,
    options,
  };
}
