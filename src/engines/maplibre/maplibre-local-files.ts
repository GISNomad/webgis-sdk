/**
 * 本地 GeoJSON 文件加载（无服务端上传）。
 *
 * 对齐官方案例：
 * - `view-local-geojson-experimental`（File System Access API: window.showOpenFilePicker）
 * - `view-local-geojson`（经典 <input type="file"> + FileReader 回退）
 *
 * 读取后自动解析并按几何类型分层（面 / 线 / 点）注册进图层树。
 */

import type { GeoJsonFeatureCollection } from '../../types';
import type { MapLibreLayerManager } from './maplibre-layers';
import { nextId } from './maplibre-utils';

export interface MapLibreLocalGeoJsonOptions {
  sourceId?: string;
  layerId?: string;
  name?: string;
  /** 面填充色，默认 #888888 */
  fillColor?: string;
  /** 面描边色，默认 red */
  outlineColor?: string;
  /** 面透明度，默认 0.4 */
  fillOpacity?: number;
  /** 线颜色 */
  lineColor?: string;
  /** 点颜色 */
  circleColor?: string;
  /** 加载后是否自动缩放到要素范围，默认 true */
  autoFit?: boolean;
  /** 优先使用 File System Access API；不支持时自动回退 input[type=file]，默认 true */
  preferFileSystemAccess?: boolean;
  /** 文件读取完成回调 */
  onLoaded?: (data: GeoJsonFeatureCollection, sourceId: string) => void;
  /** 读取或解析错误回调 */
  onError?: (error: unknown) => void;
}

export interface MapLibreLocalGeoJsonHandle {
  sourceId: string;
  layerId: string;
  /** 使用系统文件选择器（优先 File System Access API，回退 input） */
  pickFile(): Promise<GeoJsonFeatureCollection | null>;
  /** 直接加载 File / Blob 对象，便于测试与外部集成 */
  loadFile(file: File | Blob): Promise<GeoJsonFeatureCollection>;
  /** 直接加载 GeoJSON 文本 */
  loadText(text: string): Promise<GeoJsonFeatureCollection>;
  remove(): void;
}

export interface MapLibreLocalFileDeps {
  layers: MapLibreLayerManager;
}

type FilePickerWindow = Window & {
  showOpenFilePicker?: (options?: Record<string, unknown>) => Promise<Array<{ getFile(): Promise<File> }>>;
};

/** 规范化并校验 GeoJSON 文本 */
export function parseGeoJsonText(text: string): GeoJsonFeatureCollection {
  const parsed = JSON.parse(text) as Record<string, unknown>;
  if (parsed?.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
    return parsed as unknown as GeoJsonFeatureCollection;
  }
  if (parsed?.type === 'Feature') {
    return { type: 'FeatureCollection', features: [parsed as never] };
  }
  if (typeof parsed?.type === 'string' && 'coordinates' in parsed) {
    return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: parsed as never }] };
  }
  throw new Error('不是有效的 GeoJSON（需为 FeatureCollection / Feature / Geometry）');
}

/** 通过 FileReader 读取 File/Blob 文本（经典浏览器 API） */
export function readFileAsText(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('文件读取失败'));
    reader.readAsText(file, 'UTF-8');
  });
}

/** 创建本地 GeoJSON 加载器；不主动弹窗，由调用方触发 pickFile / loadFile */
export function addLocalGeoJsonFileLoader(
  deps: MapLibreLocalFileDeps,
  opts: MapLibreLocalGeoJsonOptions = {},
): MapLibreLocalGeoJsonHandle {
  const sourceId = opts.sourceId ?? nextId('local-geojson');
  const layerId = opts.layerId ?? nextId('local-geojson-layer');
  const fillColor = opts.fillColor ?? '#888888';
  const outlineColor = opts.outlineColor ?? 'red';
  const fillOpacity = opts.fillOpacity ?? 0.4;
  const lineColor = opts.lineColor ?? '#f59e0b';
  const circleColor = opts.circleColor ?? '#2563eb';

  const register = (data: GeoJsonFeatureCollection) => {
    deps.layers.register(
      {
        id: layerId,
        name: opts.name ?? '本地 GeoJSON',
        type: 'geojson',
        source: sourceId,
        autoFit: opts.autoFit !== false,
      },
      {
        sources: [[sourceId, { type: 'geojson', data }]],
        layers: [
          {
            id: `${layerId}-polygons`,
            type: 'fill',
            source: sourceId,
            filter: ['==', ['geometry-type'], 'Polygon'],
            paint: {
              'fill-color': fillColor,
              'fill-outline-color': outlineColor,
              'fill-opacity': fillOpacity,
            },
          },
          {
            id: `${layerId}-lines`,
            type: 'line',
            source: sourceId,
            filter: ['any', ['==', ['geometry-type'], 'LineString'], ['==', ['geometry-type'], 'MultiLineString']],
            paint: { 'line-color': lineColor, 'line-width': 3 },
          },
          {
            id: `${layerId}-points`,
            type: 'circle',
            source: sourceId,
            filter: ['==', ['geometry-type'], 'Point'],
            paint: {
              'circle-radius': 6,
              'circle-color': circleColor,
              'circle-stroke-color': '#ffffff',
              'circle-stroke-width': 2,
            },
          },
        ],
        features: data,
      },
    );
    opts.onLoaded?.(data, sourceId);
    return data;
  };

  const loadText = async (text: string): Promise<GeoJsonFeatureCollection> => {
    try {
      return register(parseGeoJsonText(text));
    } catch (error) {
      opts.onError?.(error);
      throw error;
    }
  };

  const loadFile = async (file: File | Blob): Promise<GeoJsonFeatureCollection> =>
    loadText(await readFileAsText(file));

  const pickFile = async (): Promise<GeoJsonFeatureCollection | null> => {
    const win = globalThis as unknown as FilePickerWindow;
    if (opts.preferFileSystemAccess !== false && typeof win.showOpenFilePicker === 'function') {
      try {
        const [handle] = await win.showOpenFilePicker({
          multiple: false,
          types: [{ description: 'GeoJSON', accept: { 'application/geo+json': ['.geojson', '.json'] } }],
          startIn: 'downloads',
        });
        return handle ? loadFile(await handle.getFile()) : null;
      } catch (error) {
        if ((error as { name?: string })?.name === 'AbortError') return null;
        opts.onError?.(error);
        throw error;
      }
    }
    // 回退：动态创建 <input type="file">，与官方案例 view-local-geojson 等价
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/geo+json,application/vnd.geo+json,.geojson,.json';
      input.style.display = 'none';
      document.body.appendChild(input);
      const cleanup = () => input.remove();
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        cleanup();
        if (!file) { resolve(null); return; }
        loadFile(file).then(resolve, reject);
      }, { once: true });
      input.click();
    });
  };

  return {
    sourceId,
    layerId,
    pickFile,
    loadFile,
    loadText,
    remove() {
      deps.layers.remove(layerId);
    },
  };
}
