/**
 * 跨引擎页面装配：一份配置生成页面壳 + 引擎实例
 * 仅依赖 types/* 与 shell/*，具体引擎由调用方注入，OL / Cesium 共用此装配流程。
 */

import '../shell/shell.css';

import {
  SdkError,
  type CustomToolDef,
  type EventHandler,
  type MapEventName,
  type MapPage,
  type MapPageConfig,
  type ShellCapabilityContract,
} from '../types';
import { PageShell, resolvePresetConfig } from '../shell/page-shell';

const customToolRegistry = new Map<string, CustomToolDef>();

export function registerTool(toolDef: CustomToolDef): void {
  customToolRegistry.set(toolDef.id, toolDef);
}

let pageSeq = 0;

/** 引擎工厂：返回实现 ShellCapabilityContract 的引擎实例 */
export type EngineFactory = (
  mapHost: HTMLElement,
  resolved: MapPageConfig,
) => ShellCapabilityContract;

export function mountMapPage(
  container: HTMLElement | string,
  config: MapPageConfig,
  createEngine: EngineFactory,
): MapPage {
  const host = typeof container === 'string'
    ? document.querySelector<HTMLElement>(container)
    : container;
  if (!host) {
    throw new SdkError('CONTAINER_NOT_FOUND', `找不到地图容器：${String(container)}`);
  }

  const resolved = resolvePresetConfig(config);
  const root = document.createElement('div');
  root.className = 'wgs-page';
  host.appendChild(root);
  const mapHost = document.createElement('div');
  mapHost.className = 'wgs-map';
  root.appendChild(mapHost);

  let engine: ShellCapabilityContract;
  try {
    engine = createEngine(mapHost, resolved);
  } catch (err) {
    root.remove();
    if (err instanceof SdkError) throw err;
    throw new SdkError('ENGINE_UNSUPPORTED', '地图引擎初始化失败', { cause: err });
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

  // 初始底图与图层（引擎提供 switchBasemap 时统一走底图切换入口）
  const basemap = resolved.basemap?.options?.find((b) => b.id === resolved.basemap?.id);
  if (basemap) {
    if (engine.switchBasemap) engine.switchBasemap(basemap);
    else engine.addLayer({ ...basemap.def, id: basemap.id, name: basemap.name, basemap: true, autoFit: false });
  }
  const initialAutoFit = resolved.autoFit ?? (resolved.view?.center ? false : undefined);
  resolved.layers?.forEach((def) => engine.addLayer({ ...def, autoFit: def.autoFit ?? initialAutoFit }));
  shell.setPanels(resolved.panels ?? {});

  page = {
    id: `page-${++pageSeq}`,
    map: engine as MapPage['map'],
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
