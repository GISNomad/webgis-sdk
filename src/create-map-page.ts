/**
 * createMapPage / updateConfig / registerTool / destroy
 * 样例引擎：OpenLayers；其他引擎按契约预留，未实现时抛 CAPABILITY_UNSUPPORTED
 */

import './shell/shell.css';

import {
  SdkError,
  type CustomToolDef,
  type EventHandler,
  type MapEngineApi,
  type MapEventName,
  type MapPage,
  type MapPageConfig,
} from './types';
import { OlEngine } from './engines/ol/ol-engine';
import { PageShell, resolvePresetConfig } from './shell/page-shell';

const customToolRegistry = new Map<string, CustomToolDef>();

export function registerTool(toolDef: CustomToolDef): void {
  customToolRegistry.set(toolDef.id, toolDef);
}

let pageSeq = 0;

export function createMapPage(container: HTMLElement | string, config: MapPageConfig): MapPage {
  const host = typeof container === 'string'
    ? document.querySelector<HTMLElement>(container)
    : container;
  if (!host) {
    throw new SdkError('CONTAINER_NOT_FOUND', `找不到地图容器：${String(container)}`);
  }
  if (config.engine !== 'ol') {
    throw new SdkError('CAPABILITY_UNSUPPORTED', `当前样例仅实现 OpenLayers 引擎，收到：${config.engine}`);
  }

  const resolved = resolvePresetConfig(config);
  const root = document.createElement('div');
  root.className = 'wgs-page';
  host.appendChild(root);
  const mapHost = document.createElement('div');
  mapHost.className = 'wgs-map';
  root.appendChild(mapHost);

  let engine: OlEngine;
  try {
    engine = new OlEngine(mapHost, {
      center: resolved.view?.center,
      zoom: resolved.view?.zoom,
      minZoom: resolved.view?.minZoom,
      maxZoom: resolved.view?.maxZoom,
      projection: resolved.view?.projection,
      autoFit: resolved.autoFit,
    });
  } catch (err) {
    root.remove();
    throw new SdkError('ENGINE_UNSUPPORTED', 'OL 引擎初始化失败', { cause: err });
  }

  let page!: MapPage;
  const shell = new PageShell(root, mapHost, {
    capability: engine,
    config: resolved,
    customTools: customToolRegistry,
    getPage: () => page,
    onToolActive: resolved.callbacks?.onToolActive,
    onCoordChange: resolved.callbacks?.onCoordChange,
  });

  // 初始底图与图层
  const basemap = resolved.basemap?.options?.find((b) => b.id === resolved.basemap?.id);
  if (basemap) engine.addLayer({ ...basemap.def, id: basemap.id, name: basemap.name, basemap: true, autoFit: false });
  const initialAutoFit = resolved.autoFit ?? (resolved.view?.center ? false : undefined);
  resolved.layers?.forEach((def) => engine.addLayer({ ...def, autoFit: def.autoFit ?? initialAutoFit }));
  shell.setPanels(resolved.panels ?? {});

  page = {
    id: `page-${++pageSeq}`,
    map: engine as unknown as MapEngineApi,
    shell,
    updateConfig(patch: Partial<MapPageConfig>): void {
      if (patch.toolbar !== undefined) shell.setToolbar(patch.toolbar);
      if (patch.statusbar !== undefined) shell.setStatusbar(patch.statusbar);
      if (patch.panels !== undefined) shell.setPanels(patch.panels);
      if (patch.popup !== undefined) shell.setPopup(patch.popup);
      if (patch.ui) {
        if (patch.ui.theme) shell.setTheme(patch.ui.theme);
        if (patch.ui.cssVars !== undefined) shell.setCssVars(patch.ui.cssVars);
        if (patch.ui.customCss !== undefined) shell.setCustomCss(patch.ui.customCss);
        if (patch.ui.slots !== undefined) shell.setSlots(patch.ui.slots);
      }
      if (patch.view?.center) engine.flyTo(patch.view.center, { zoom: patch.view?.zoom });
      patch.layers?.forEach((def) => engine.addLayer({ ...def }));
    },
    getTool(toolId: string) {
      return shell.toolbar.find((t) => t.id === toolId);
    },
    on(event: MapEventName | string, cb: EventHandler): void {
      engine.on(event, cb);
    },
    off(event: MapEventName | string, cb: EventHandler): void {
      engine.off(event, cb);
    },
    destroy(): void {
      shell.destroy();
      engine.destroy();
    },
  };

  resolved.callbacks?.onReady?.(page);
  return page;
}
