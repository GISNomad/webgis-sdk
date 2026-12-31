/** 独立示例运行页：按 ?demo=<id> 挂载单个示例，自带可编辑源码与运行日志 */

import * as sdk from '../src';
import { createMapPage, registerTool, type MapPage, type MapPageConfig } from '../src';
import '../src/three';
import { installMockOgc } from './mock-ogc';
import { EXAMPLE_MAP } from './catalog';
import {
  BASIC_TOOLBAR_ITEMS, SHELL_TOOLBAR_ITEMS,
  DEMO_GEOJSON, DEMO_STYLE, PUBLIC_WFS_URL, POLYGON_TYPES, SQ_A, SQ_B,
  buildBasemap, buildDemoLayers, demoGeoJsonLayer, demoOverlayLayer,
  ensureCustomTool, ensureDemoData, ensureOverlay, installOfflineBasemap, removeIfExists,
} from './examples/common';

installMockOgc();
ensureCustomTool();

const KEY_STORAGE = 'webgis-sdk:tianditu-key';
const id = new URLSearchParams(location.search).get('demo') ?? '';
const item = EXAMPLE_MAP.get(id);
if (!item) {
  location.replace('/');
  throw new Error(`未找到示例：${id}`);
}

let key = localStorage.getItem(KEY_STORAGE) ?? '';
// 兼容旧版本以 32 位十六进制串作为存储键保存的 key，自动迁移到统一键名
if (!key) {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && /^[0-9a-f]{32}$/.test(k)) {
      key = localStorage.getItem(k) ?? '';
      if (key) localStorage.setItem(KEY_STORAGE, key);
      break;
    }
  }
}
const isShellDemo = id.startsWith('page-');
let dark = false;
let page: MapPage | undefined;
let cleanup: void | (() => void);

document.title = `${item.code} ${item.title} - WebGIS SDK 示例`;
(document.getElementById('r-code')!).textContent = item.code;
(document.getElementById('r-title')!).textContent = item.title;
const hintEl = document.getElementById('r-hint')!;
const sourceEditor = document.getElementById('r-source-code') as HTMLTextAreaElement;
sourceEditor.value = item!.source;
const badgeEl = document.getElementById('r-basemap')!;
function updateBasemapBadge(): void {
  badgeEl.textContent = key.trim() ? '底图：天地图矢量 / 影像' : '底图：内置离线经纬网';
}
updateBasemapBadge();

const keyInput = document.getElementById('r-key') as HTMLInputElement;
keyInput.value = key;
keyInput.addEventListener('input', () => {
  key = keyInput.value.trim();
  localStorage.setItem(KEY_STORAGE, key);
  updateBasemapBadge();
});
keyInput.addEventListener('change', () => { void runCurrent(); });

// ---------- 日志捕获 ----------
const logList = document.getElementById('r-log-list')!;
const logCount = document.getElementById('r-log-count')!;
let count = 0;
const raw = { log: console.log.bind(console), warn: console.warn.bind(console), error: console.error.bind(console) };
function appendLog(level: 'info' | 'warn' | 'error', args: unknown[]): void {
  count++;
  logCount.textContent = `(${count})`;
  const line = document.createElement('div');
  line.className = `g-log ${level}`;
  line.textContent = args.map((a) => {
    if (typeof a === 'string') return a;
    try { return JSON.stringify(a); } catch { return String(a); }
  }).join(' ');
  logList.appendChild(line);
  while (logList.children.length > 250) logList.removeChild(logList.firstChild!);
  logList.scrollTop = logList.scrollHeight;
}
function clearLogs(): void {
  logList.innerHTML = '';
  count = 0;
  logCount.textContent = '(0)';
}
console.log = (...args: unknown[]) => { raw.log(...args); appendLog('info', args); };
console.warn = (...args: unknown[]) => { raw.warn(...args); appendLog('warn', args); };
console.error = (...args: unknown[]) => { raw.error(...args); appendLog('error', args); };

// ---------- 页面挂载 ----------
const stage = document.querySelector('.g-stage')!;
const controlsEl = document.getElementById('r-controls')!;
const fixedStageNodes = new Set([...stage.children].filter((el) =>
  el.id === 'map-root' || el.id === 'r-controls' || el.id === 'r-hint' || el.classList.contains('g-drawer')));
function clearStageExtras(): void {
  for (const el of [...stage.children]) {
    if (!fixedStageNodes.has(el)) el.remove();
  }
  controlsEl.innerHTML = '';
}

/** 仅页面壳示例展示完整配置化外壳；其余示例只给基础工具条与空白画布，由示例自身按需加载数据 */
function createPage(config: Record<string, unknown> = {}): MapPage {
  const defaultConfig: Record<string, unknown> = {
    engine: 'ol',
    preset: 'standard',
    view: {
      center: [116.397, 39.908],
      zoom: isShellDemo ? 11 : (id.startsWith('service-') ? 10 : 13),
    },
    // 壳页面由 layerSwitch 创建可切换底图，其余示例直接加载默认底图
    basemap: isShellDemo ? { id: 'none', switcher: false, options: [] } : buildBasemap(key),
    layers: [],
    panels: {
      layers: { position: 'right', opened: true, width: 240 },
      ...(isShellDemo ? { layerTreeDraggable: true } : {}),
    },
    popup: isShellDemo ? { enabled: true, maxWidth: 300, titleField: 'name' } : { enabled: false },
    toolbar: {
      position: 'top-right',
      orientation: 'vertical',
      grouped: false,
      items: BASIC_TOOLBAR_ITEMS,
    },
    statusbar: {
      position: 'bottom-left',
      items: ['cursor-coord', 'zoom', 'scale', 'crs'],
      cursorCoord: { format: 'decimal', precision: 6, crs: 'EPSG:4326', showLabel: true, placeholder: '移动鼠标查看经纬度' },
    },
    ui: { theme: dark ? 'dark' : 'light' },
    callbacks: {
      onReady: () => raw.log(`[SDK] ${item!.code} ${item!.title} 已就绪`),
      onToolActive: (toolId: string) => raw.log('[SDK] 工具激活：', toolId),
    },
  };
  if (config.preset === 'blank' && config.toolbar === undefined) delete defaultConfig.toolbar;
  const merged = { ...defaultConfig, ...config } as unknown as MapPageConfig;
  const created = createMapPage('#map-root', merged) as MapPage;
  if (key.trim()) {
    if (isShellDemo) {
      document.querySelector('.g-basemap-switch')?.remove();
      const box = document.createElement('div');
      box.className = 'g-basemap-switch';
      controlsEl.appendChild(box);
      created.map.layerSwitch({
        options: buildBasemap(key).options ?? [],
        active: 'tdt-vec',
        container: box,
      });
    }
  } else {
    installOfflineBasemap(created);
  }
  (window as unknown as { __page?: MapPage }).__page = created;
  return created;
}

// page / map 通过动态 getter 暴露，用户编辑代码中调用 createMapPage 或 remount 后仍指向当前实例
Object.defineProperty(window, 'page', { configurable: true, get: () => page });
Object.defineProperty(window, 'map', { configurable: true, get: () => page?.map });

const helpers = {
  log: (...args: unknown[]) => appendLog('info', args),
  hint: (text: string) => { hintEl.textContent = text; hintEl.style.display = text ? '' : 'none'; },
  /** 左上角统一控制条：示例自定义按钮请挂载到此处，避免与底图切换重叠 */
  controls: controlsEl,
  get key() { return key; },
  /** 与 SDK 顶层 createMapPage 同签名；示例页内自动补齐免 key 底图与基础工具条 */
  /** 供 Cesium 示例注册当前页面实例，接入主题切换与运行器状态 */
  setPage: (created: MapPage): MapPage => {
    page = created;
    (window as unknown as { __page?: MapPage }).__page = created;
    return created;
  },
  /** 按需加载 Cesium 入口（仅运行三维示例时下载 Cesium 分包） */
  loadCesium: () => import('../src/cesium'),
  /** 按需加载 Leaflet 入口（仅运行 Leaflet 示例时下载 Leaflet 分包） */
  loadLeaflet: () => import('../src/leaflet'),
  /** 按需加载 MapLibre 入口（仅运行 MapLibre 示例时下载 GPU 分包） */
  loadMapLibre: () => import('../src/maplibre'),
  /** 按需加载 ECharts（可选 peer 依赖，未使用图表时不会下载） */
  loadEcharts: () => import('echarts'),
  /** 按需加载 Three.js / deck.gl 扩展入口（仅三维叠加示例时下载） */
  loadThree: () => import('../src/three'),
  createMapPage: (_container: HTMLElement | string, config: MapPageConfig): MapPage => {
    page?.destroy();
    page = undefined;
    clearStageExtras();
    (document.getElementById('map-root')!).innerHTML = '';
    page = createPage(config as unknown as Record<string, unknown>);
    return page;
  },
  remount: (config: Record<string, unknown> = {}): MapPage => {
    page?.destroy();
    page = undefined;
    clearStageExtras();
    (document.getElementById('map-root')!).innerHTML = '';
    page = createPage(config);
    return page;
  },
  sdk, registerTool, BASIC_TOOLBAR_ITEMS, SHELL_TOOLBAR_ITEMS,
  buildBasemap, buildDemoLayers, demoGeoJsonLayer, demoOverlayLayer,
  ensureDemoData, ensureOverlay, installOfflineBasemap, removeIfExists,
  DEMO_GEOJSON, DEMO_STYLE, PUBLIC_WFS_URL, POLYGON_TYPES, SQ_A, SQ_B,
  points: DEMO_GEOJSON.features.filter((f) => f.geometry.type === 'Point'),
  arcs: [
    { source: [116.36, 39.89], target: [116.44, 39.94] },
    { source: [116.39, 39.91], target: [116.43, 39.90] },
  ],
  wktA: SQ_A,
  wktB: SQ_B,
  poly: 'POLYGON((116.36 39.89, 116.43 39.89, 116.43 39.93, 116.36 39.93, 116.36 39.89))',
  line: 'LINESTRING(116.35 39.908, 116.45 39.908)',
  topology: {
    type: 'Topology',
    objects: { area: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', arcs: [[0]] }] } },
    arcs: [[[116.36, 39.89], [116.43, 39.89], [116.43, 39.93], [116.36, 39.93], [116.36, 39.89]]],
  },
  kmlText: '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>示例点 A</name><Point><coordinates>116.397,39.908</coordinates></Point></Placemark></Document></kml>',
  gpxText: '<gpx version="1.1"><wpt lat="39.908" lon="116.397"><name>示例点 A</name></wpt></gpx>',
  patternUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><path d="M0 0l12 12M12 0L0 12" stroke="%2360a5fa" stroke-width="1.5"/></svg>',
  iconUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="9" fill="%232568f2"/></svg>',
  svgIcon: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="30"><path d="M12 2C7 2 3 6 3 11c0 7 9 17 9 17s9-10 9-17c0-5-4-9-9-9Z" fill="%23f97316"/></svg>',
};

// 将运行器入口挂到全局，示例代码可直接声明同名 const（如 const page / const log），不会与函数参数重名
for (const [name, desc] of Object.entries(Object.getOwnPropertyDescriptors(helpers))) {
  if (name === 'page' || name === 'map') continue;
  if (desc.get) Object.defineProperty(window, name, { configurable: true, get: desc.get });
  else Object.defineProperty(window, name, { configurable: true, writable: true, value: desc.value });
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as
  new (...args: string[]) => (...args: unknown[]) => Promise<unknown>;

async function executeEditorCode(code: string): Promise<void> {
  const fn = new AsyncFunction('"use strict";\n' + code);
  await fn();
}

/** 默认运行与「运行代码」统一执行展示的源码，保证所见即运行 */
async function runCurrent(): Promise<void> {
  try { if (typeof cleanup === 'function') cleanup(); } catch (e) { raw.warn('清理失败', e); }
  cleanup = undefined;
  page?.destroy();
  page = undefined;
  clearStageExtras();
  (document.getElementById('map-root')!).innerHTML = '';
  clearLogs();
  hintEl.textContent = item!.hint ?? '';
  hintEl.style.display = item!.hint ? '' : 'none';
  try {
    await executeEditorCode(sourceEditor.value);
  } catch (err) {
    appendLog('error', ['[运行异常]', err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err)]);
  }
  // 若用户删掉了创建代码，兜底挂一个带底图的空页面，避免白屏
  if (!page) page = createPage();
}

// ---------- 抽屉与按钮 ----------
function toggleDrawer(drawerId: string, btn: HTMLElement): void {
  const el = document.getElementById(drawerId)!;
  const open = el.classList.toggle('open');
  btn.classList.toggle('active', open);
}
document.querySelectorAll<HTMLElement>('[data-close]').forEach((btn) => {
  btn.onclick = () => {
    btn.closest('.g-drawer')?.classList.remove('open');
    document.querySelectorAll('.g-btn.active').forEach((b) => b.classList.remove('active'));
  };
});
document.getElementById('r-source')!.onclick = (e) => toggleDrawer('r-source-drawer', e.currentTarget as HTMLElement);
document.getElementById('r-logs')!.onclick = (e) => toggleDrawer('r-log-drawer', e.currentTarget as HTMLElement);
document.getElementById('r-log-clear')!.onclick = clearLogs;
document.getElementById('r-rerun')!.onclick = () => { void runCurrent(); };
document.getElementById('r-source-run')!.onclick = (e) => {
  const btn = e.currentTarget as HTMLElement;
  btn.textContent = '运行中…';
  void runCurrent().finally(() => {
    btn.textContent = '运行代码';
    if (!document.getElementById('r-log-drawer')!.classList.contains('open')) {
      document.getElementById('r-logs')!.click();
    }
  });
};
document.getElementById('r-source-reset')!.onclick = () => {
  sourceEditor.value = item!.source;
  void runCurrent();
};
document.getElementById('r-theme')!.onclick = (e) => {
  dark = !dark;
  (e.currentTarget as HTMLElement).textContent = dark ? '浅色' : '深色';
  page?.updateConfig({ ui: { theme: dark ? 'dark' : 'light' } });
};

void runCurrent();
