/** 示例中心与 API 文档共用的引擎注册清单（后续引擎在此追加即可） */

export interface EngineOption {
  id: string;
  label: string;
  short: string;
  docFile: string;
  desc: string;
}

export const ENGINE_OPTIONS: readonly EngineOption[] = [
  {
    id: 'ol',
    label: 'OpenLayers 2D 引擎',
    short: 'OL 2D',
    docFile: 'sdk-api.md',
    desc: '二维地图全量能力：页面壳、数据解析、OGC 服务、空间分析、专题图、编排、时间轴与在线制图。',
  },
  {
    id: 'cesium',
    label: 'Cesium 3D 引擎',
    short: 'Cesium 3D',
    docFile: 'api/cesium.md',
    desc: '三维地球引擎：影像 / 3D Tiles / I3S / 地形、通视可视域、挖填方、裁剪压平与三维动效。',
  },
  {
    id: 'leaflet',
    label: 'Leaflet 2D 引擎',
    short: 'Leaflet 2D',
    docFile: 'api/leaflet.md',
    desc: '轻量二维引擎：DOM 瓦片与 SVG 矢量、统一页面壳、OGC 服务、空间分析、卷帘与高 DPI 出图。',
  },
  {
    id: 'maplibre',
    label: 'MapLibre GPU 引擎',
    short: 'MapLibre GPU',
    docFile: 'api/maplibre.md',
    desc: 'GPU 矢量与三维引擎：MVT/PMTiles 原生要素拾取、3D 地形与建筑挤出、bearing/pitch/Globe、表达式与自定义 WebGL。',
  },
];

export const ENGINE_MAP = new Map(ENGINE_OPTIONS.map((e) => [e.id, e]));
export const ENGINE_STORAGE = 'webgis-sdk:engine';

export function resolveEngineId(raw?: string | null): string {
  if (raw && ENGINE_MAP.has(raw)) return raw;
  try {
    const saved = localStorage.getItem(ENGINE_STORAGE);
    if (saved && ENGINE_MAP.has(saved)) return saved;
  } catch {
    // 忽略存储不可用
  }
  return 'ol';
}

export function saveEngineId(id: string): void {
  try { localStorage.setItem(ENGINE_STORAGE, id); } catch { /* ignore */ }
}
