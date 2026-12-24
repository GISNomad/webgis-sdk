/** 独立示例共享数据与助手（纯演示代码，不属于 SDK 运行时） */

import Graticule from 'ol/layer/Graticule';
import Stroke from 'ol/style/Stroke';
import type OlMap from 'ol/Map';
import { registerTool, type BasemapConfig, type LayerDef, type StyleRuleFn } from '../../src';
import type { MapPage } from '../../src/types/map-page';

/** 页面壳示例：展示完整工具条与图层面板 */
export const SHELL_TOOLBAR_ITEMS = [
  'zoom-in', 'zoom-out', 'reset-view', 'locate', '-',
  'measure-distance', 'measure-area', 'measure-angle', '-',
  'query-point', 'query-box', 'hover-tooltip', 'draw', 'edit', '-',
  'swipe', 'blink', 'layer-switch', 'export-image', 'fullscreen',
];

/** 其余示例：仅保留缩放、复位与全屏等基础工具 */
export const BASIC_TOOLBAR_ITEMS = ['zoom-in', 'zoom-out', 'reset-view', 'fullscreen'];

/** 合规要求：禁止内嵌有效密钥，请到天地图开放平台自行申请并替换此占位符 */
export const TIANDITU_KEY_PLACEHOLDER = 'Please apply for your own key at the Tianditu Open Platform and replace this placeholder';

export const DEMO_GEOJSON = {
  type: 'FeatureCollection' as const,
  features: [
    { type: 'Feature' as const, properties: { name: '示例点 A', pop: 88, kind: 'point', time: '2024-01-01' },
      geometry: { type: 'Point' as const, coordinates: [116.397, 39.908] } },
    { type: 'Feature' as const, properties: { name: '示例点 B', pop: 96, kind: 'point', time: '2024-01-02' },
      geometry: { type: 'Point' as const, coordinates: [116.397, 39.916] } },
    { type: 'Feature' as const, properties: { name: '示例点 C', pop: 62, kind: 'point', time: '2024-01-03' },
      geometry: { type: 'Point' as const, coordinates: [116.390, 40.015] } },
    { type: 'Feature' as const, properties: { name: '示例线', pop: 0, time: '2024-01-04' },
      geometry: { type: 'LineString' as const, coordinates: [[116.35, 39.908], [116.45, 39.908]] } },
    { type: 'Feature' as const, properties: { name: '示例面', pop: 42, time: '2024-01-01' },
      geometry: { type: 'Polygon' as const, coordinates: [[
        [116.36, 39.89], [116.43, 39.89], [116.43, 39.93], [116.36, 39.93], [116.36, 39.89],
      ]] } },
  ],
};

export const DEMO_STYLE: StyleRuleFn = (feature) => {
  const t = feature.geometry?.type;
  const text = {
    textField: ['get', 'name'] as unknown as string,
    textColor: '#1f2937',
    textSize: 12,
    textHaloColor: '#ffffff',
    textHaloWidth: 2,
    textOffset: [0, 14] as [number, number],
  };
  if (t === 'Point') {
    return {
      type: 'circle',
      circleRadius: ['interpolate', ['linear'], ['get', 'pop'], 0, 6, 100, 15] as unknown as number,
      circleColor: ['case', ['>', ['get', 'pop'], 80], '#dc2626', '#2563eb'] as unknown as string,
      circleStrokeColor: '#ffffff',
      circleStrokeWidth: 2,
      ...text,
    };
  }
  if (t === 'LineString' || t === 'MultiLineString') {
    return { type: 'line', lineColor: '#059669', lineWidth: 3, ...text };
  }
  if (t === 'Polygon' || t === 'MultiPolygon') {
    return {
      type: 'fill',
      fillColor: ['case', ['>', ['get', 'pop'], 40], 'rgba(245, 158, 11, 0.28)', 'rgba(37, 99, 235, 0.25)'] as unknown as string,
      fillOutlineColor: '#d97706',
      ...text,
    };
  }
  return { type: 'circle' };
};

export function buildBasemap(key: string): BasemapConfig {
  // 未填自建 key 时不发起无效底图请求，避免控制台噪音与密钥占位符外发
  if (!key.trim()) return { id: 'none', switcher: false, options: [] };
  const tk = key.trim();
  const vec: LayerDef = {
    id: 'tdt-vec',
    name: '天地图·矢量',
    type: 'xyz',
    url: `https://t{0-7}.tianditu.gov.cn/DataServer?T=vec_w&x={x}&y={y}&l={z}&tk=${tk}`,
  };
  const img: LayerDef = {
    id: 'tdt-img',
    name: '天地图·影像',
    type: 'xyz',
    url: `https://t{0-7}.tianditu.gov.cn/DataServer?T=img_w&x={x}&y={y}&l={z}&tk=${tk}`,
  };
  return {
    id: 'tdt-vec',
    switcher: true,
    options: [
      { id: 'tdt-vec', name: '天地图·矢量', def: vec },
      { id: 'tdt-img', name: '天地图·影像', def: img },
    ],
  };
}

export function demoGeoJsonLayer(): LayerDef {
  return { id: 'demo-geojson', name: '本地示意数据（样式表达式）', type: 'geojson', data: DEMO_GEOJSON, style: DEMO_STYLE };
}

export function demoOverlayLayer(): LayerDef {
  return {
    id: 'demo-overlay',
    name: '对比图层（规划范围示意）',
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        properties: { name: '规划范围' },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [116.34, 39.87], [116.46, 39.87], [116.46, 39.95], [116.34, 39.95], [116.34, 39.87],
          ]],
        },
      }],
    },
    style: {
      type: 'fill',
      fillColor: 'rgba(99, 102, 241, 0.32)',
      fillOutlineColor: '#4f46e5',
      textField: '规划范围',
      textColor: '#3730a3',
      textSize: 12,
    },
  };
}

export function buildDemoLayers(): LayerDef[] {
  return [demoGeoJsonLayer(), demoOverlayLayer()];
}

/** 免 key 的离线经纬网底图：随缩放自动调整网格密度，不依赖任何外部瓦片或国界数据 */
export function installOfflineBasemap(page: MapPage): void {
  const olMap = (page.map as unknown as { map?: OlMap }).map;
  if (!olMap) return;
  if (olMap.getLayers().getArray().some((l) => l.get('id') === 'offline-graticule')) return;
  const graticule = new Graticule({
    strokeStyle: new Stroke({ color: 'rgba(100, 116, 139, 0.28)', width: 1 }),
    showLabels: true,
    targetSize: 130,
    zIndex: -100,
  });
  graticule.set('id', 'offline-graticule');
  olMap.getLayers().insertAt(0, graticule);
}

/** 示例按需加载示意矢量数据，避免所有示例预置同一批图层 */
export function ensureDemoData(page: MapPage): void {
  removeIfExists(page, 'demo-geojson');
  page.map.addLayer(demoGeoJsonLayer());
}

export function ensureOverlay(page: MapPage): void {
  removeIfExists(page, 'demo-overlay');
  page.map.addLayer(demoOverlayLayer());
}

export const PUBLIC_WFS_URL = 'https://gisserver.tianditu.gov.cn/TDTService/wfs';
export const POLYGON_TYPES = new Set(['TDTService:HYDA', 'TDTService:RESA', 'TDTService:BOUA', 'TDTService:AGNP']);
export const SQ_A = 'POLYGON((116.36 39.89, 116.40 39.89, 116.40 39.93, 116.36 39.93, 116.36 39.89))';
export const SQ_B = 'POLYGON((116.38 39.91, 116.42 39.91, 116.42 39.95, 116.38 39.95, 116.38 39.91))';

export function removeIfExists(page: MapPage, id: string): void {
  try {
    if (page.map.getLayer(id)) page.map.removeLayer(id);
  } catch { /* 锁定图层跳过 */ }
}

let customToolRegistered = false;
export function ensureCustomTool(): void {
  if (customToolRegistered) return;
  customToolRegistered = true;
  registerTool({
    id: 'reset-demo-view',
    label: '回到初始视图',
    tooltip: '回到初始视图',
    onActivate: (page) => page.map.flyTo([116.397, 39.908], { zoom: 10 }),
  });
}
