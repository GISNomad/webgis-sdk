/**
 * 页面壳（shell/*，纯 DOM 应用壳，零引擎依赖）
 * 只通过 ShellCapabilityContract 驱动工具条与状态栏，不接触引擎内部对象
 */

import {
  type BasemapOption,
  type BuiltinToolId,
  type CustomToolDef,
  type CursorCoordConfig,
  type LayerTreeNode,
  type LngLat,
  type MapPage,
  type MapPageConfig,
  type PanelDock,
  type PanelsConfig,
  type PopupConfig,
  type ShellCapabilityContract,
  type StatusbarConfig,
  type ToolbarConfig,
  type ToolInstance,
  type UiConfig,
} from '../types';
import {
  DEFAULT_CURSOR_COORD,
  DEFAULT_PRESETS,
} from '../types/map-page';
import { formatCursorCoord } from '../shared/coord-transform';
import {
  createTiandituBasemapOptions,
  getTiandituKey,
  resolveBasemapOptionKey,
  resolveDefaultBasemap,
  TIANDITU_KEY_EVENT,
} from '../shared/basemap-presets';

const ICONS: Record<string, string> = {
  'zoom-in': '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M11 8v6M8 11h6"/>',
  'zoom-out': '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M8 11h6"/>',
  'reset-view': '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  'measure-distance': '<path d="M4 18L18 4M4 14l4 4M14 4l4 4"/><path d="M6 6l3 3M15 15l3 3"/>',
  'measure-area': '<path d="M4 18l6-12 10 4-4 10z"/>',
  'measure-angle': '<path d="M4 18h14M4 18L12 6"/>',
  'query-point': '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>',
  'query-box': '<rect x="4" y="4" width="16" height="16" rx="2"/>',
  'hover-tooltip': '<path d="M4 4h16v11H9l-5 5z"/>',
  draw: '<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/>',
  edit: '<path d="M11 4H4v16h16v-7"/><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z"/>',
  swipe: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  blink: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  timeline: '<circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18" cy="12" r="2"/><path d="M4 12h16"/>',
  'export-image': '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  'export-pdf': '<path d="M14 2H6v20h12V6z"/><path d="M14 2v4h4M9 13h6M9 17h6"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 15h12v6H6z"/>',
  'layer-switch': '<path d="M12 2L2 8l10 6 10-6z"/><path d="M2 14l10 6 10-6"/>',
  fullscreen: '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
};

const LABELS: Record<string, string> = {
  'zoom-in': '放大', 'zoom-out': '缩小', 'reset-view': '复位视图',
  locate: '定位', 'measure-distance': '测距', 'measure-area': '测面',
  'measure-angle': '测角', 'query-point': '点选查询', 'query-box': '框选查询',
  'hover-tooltip': '悬停提示',
  draw: '绘制', edit: '编辑', swipe: '卷帘对比', blink: '闪烁对比',
  bookmark: '书签', timeline: '时间轴', 'export-image': '导出图片',
  'export-pdf': '导出 PDF', print: '打印', 'layer-switch': '底图切换',
  fullscreen: '全屏',
};

const TOOL_GROUPS: Record<string, string> = {
  'zoom-in': 'view', 'zoom-out': 'view', 'reset-view': 'view', locate: 'view',
  'measure-distance': 'measure', 'measure-area': 'measure', 'measure-angle': 'measure',
  'query-point': 'query', 'query-box': 'query', 'hover-tooltip': 'query',
  draw: 'query', edit: 'query',
  swipe: 'compare', blink: 'compare',
  'export-image': 'export', 'export-pdf': 'export', print: 'export',
  'layer-switch': 'layer', bookmark: 'view', timeline: 'analysis', fullscreen: 'view',
};

export interface PageShellDeps {
  capability: ShellCapabilityContract;
  config: MapPageConfig;
  customTools: Map<string, CustomToolDef>;
  getPage: () => MapPage;
  onToolActive?: (toolId: string, page: MapPage) => void;
  onCoordChange?: (coord: LngLat | null, crs: NonNullable<CursorCoordConfig['crs']>) => void;
}

export class PageShell {
  readonly root: HTMLElement;
  readonly mapHost: HTMLElement;
  get element(): HTMLElement { return this.root; }
  private deps: PageShellDeps;
  private toolInstances = new Map<string, ToolInstance>();
  private toolbarEls: HTMLElement[] = [];
  private statusbarEl: HTMLElement | null = null;
  private panelEls: HTMLElement[] = [];
  private notifyEl: HTMLElement;
  private notifyTimer = 0;
  private coord: LngLat | null = null;
  private crs: NonNullable<CursorCoordConfig['crs']>;
  private cursorOpts: CursorCoordConfig = DEFAULT_CURSOR_COORD;
  private statusItems: StatusbarConfig['items'] = [];
  private swipeActive = false;
  private blinkActive = false;
  private toolHandles = new Map<string, { destroy(): void }>();
  private collapsedGroups = new Set<string>();
  private slotEls: HTMLElement[] = [];
  private slotHosts: HTMLElement[] = [];
  private customStyleEl: HTMLStyleElement | null = null;
  private cssVarKeys: string[] = [];
  private layerChangeHandler?: (e: unknown) => void;
  private basemapEl: HTMLElement | null = null;
  private basemapSelect: HTMLSelectElement | null = null;
  private basemapOptions: readonly BasemapOption[] = [];
  private basemapKeyHandler?: () => void;
  private refreshQueued = false;
  private destroyed = false;

  constructor(root: HTMLElement, mapHost: HTMLElement, deps: PageShellDeps) {
    this.deps = deps;
    this.crs = deps.config.statusbar?.cursorCoord?.crs ?? DEFAULT_CURSOR_COORD.crs;
    this.root = root;
    this.mapHost = mapHost;

    this.notifyEl = document.createElement('div');
    this.notifyEl.className = 'wgs-notify';
    this.root.appendChild(this.notifyEl);

    this.setupBasemapSwitch();

    this.setTheme(deps.config.ui?.theme ?? 'auto');
    this.setToolbar(deps.config.toolbar ?? []);
    this.setStatusbar(deps.config.statusbar ?? { enabled: false });
    this.setPanels(deps.config.panels ?? {});
    this.setUi(deps.config.ui ?? { theme: 'auto' });

    this.deps.capability.on('hover', (e) => {
      const payload = e as { lngLat?: LngLat };
      if (payload?.lngLat) this.setCursorCoord(payload.lngLat);
    });
    this.deps.capability.on('moveend', () => this.renderStatusbar());
    this.deps.capability.on('featureclick', (e) => this.onFeatureClick(e));
    this.deps.capability.on('swipechange', (e) => {
      if ((e as { active?: boolean }).active === false) {
        this.swipeActive = false;
        this.toolInstances.get('swipe')?.setActive(false);
      }
    });
    this.layerChangeHandler = (e: unknown) => {
      const payload = e as { action?: string; id?: string };
      // 普通图层的显隐/透明度就地同步行内控件，避免重绘打断滑块拖动；分组操作需同步树
      if (payload?.action === 'visible' || payload?.action === 'opacity') {
        if (!payload.id) return;
        if (!this.deps.capability.getLayerGroup?.(payload.id)) {
          const list = this.deps.capability.getAllLayers?.() as
            Array<{ id: string; visible?: boolean; opacity?: number }> | undefined;
          const found = list?.find((l) => l.id === payload.id);
          if (found) {
            for (const row of this.root.querySelectorAll<HTMLElement>('.wgs-layer-row')) {
              if (row.dataset.layerId !== payload.id) continue;
              const cb = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
              const range = row.querySelector<HTMLInputElement>('input[type="range"]');
              if (cb) cb.checked = found.visible !== false;
              if (range) range.value = String(found.opacity ?? 1);
            }
          }
          return;
        }
      }
      this.scheduleLayersRefresh();
    };
    this.deps.capability.on('layer:change', this.layerChangeHandler);
    this.root.addEventListener('mouseleave', () => this.setCursorCoord(null));
  }

  get toolbar(): readonly ToolInstance[] {
    return Array.from(this.toolInstances.values());
  }

  /** 点击矢量要素后按 popup 配置展示属性，HTML 全部转义 */
  private onFeatureClick(event: unknown): void {
    const cfg = this.deps.config.popup;
    if (cfg?.enabled === false) return;
    const e = event as import('../types').FeatureClickEvent;
    if (!e?.lngLat || !e.properties || Object.keys(e.properties).length === 0) return;
    const fields = cfg?.fields?.length
      ? cfg.fields.filter((k) => k in e.properties)
      : Object.keys(e.properties);
    if (!fields.length) return;
    const esc = (v: unknown): string => String(v ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const titleKey = cfg?.titleField && e.properties[cfg.titleField] != null
      ? cfg.titleField
      : fields[0];
    const title = esc(e.properties[titleKey]);
    const rows = fields.map((k) =>
      `<tr><th>${esc(k)}</th><td>${esc(e.properties[k])}</td></tr>`).join('');
    const html = `<div class="wgs-popup-title">${title}</div><table class="wgs-popup-table">${rows}</table>`;
    this.deps.capability.addPopup(e.lngLat, html, {
      anchor: cfg?.anchor ?? 'bottom',
      maxWidth: cfg?.maxWidth ?? 280,
      closeOnMapClick: cfg?.closeOnMapClick ?? true,
    });
  }

  /** 左上角底图切换器：由 basemap.options 驱动，跨引擎一致 */
  private setupBasemapSwitch(): void {
    const cfg = this.deps.config.basemap;
    if (!cfg || cfg.switcher === false || !cfg.options?.length) return;
    this.basemapOptions = cfg.options;
    const box = document.createElement('div');
    box.className = 'wgs-basemap-switch';
    const label = document.createElement('span');
    label.className = 'wgs-basemap-label';
    label.textContent = '底图';
    const select = document.createElement('select');
    select.className = 'wgs-basemap-select';
    select.setAttribute('aria-label', '切换底图');
    for (const opt of cfg.options) {
      const item = document.createElement('option');
      item.value = opt.id;
      item.textContent = opt.name;
      select.appendChild(item);
    }
    select.value = cfg.id;
    select.addEventListener('change', () => this.applyBasemap(select.value));
    box.append(label, select);
    this.root.appendChild(box);
    this.basemapEl = box;
    this.basemapSelect = select;

    this.basemapKeyHandler = () => {
      const key = getTiandituKey();
      if (!key) return;
      const isDefault = this.basemapOptions.some((o) => o.def.url?.includes('__TIANDITU_KEY__'));
      if (isDefault) {
        this.basemapOptions = createTiandituBasemapOptions(key);
        if (this.basemapSelect) {
          this.basemapSelect.innerHTML = '';
          for (const opt of this.basemapOptions) {
            const item = document.createElement('option');
            item.value = opt.id;
            item.textContent = opt.name;
            this.basemapSelect.appendChild(item);
          }
        }
        this.applyBasemap('tdt-vec');
      }
    };
    window.addEventListener(TIANDITU_KEY_EVENT, this.basemapKeyHandler);
  }

  private applyBasemap(id: string): void {
    const raw = this.basemapOptions.find((o) => o.id === id);
    if (!raw) return;
    const option = resolveBasemapOptionKey(raw, this.deps.config.basemap?.key);
    if (option.def.url?.includes('__TIANDITU_KEY__')) {
      this.notify('请先填写天地图 Key（页面右上角）以加载在线底图');
      if (this.basemapSelect) this.basemapSelect.value = this.deps.config.basemap?.id ?? option.id;
      return;
    }
    if (this.deps.capability.switchBasemap) {
      this.deps.capability.switchBasemap(option);
    } else {
      this.deps.capability.addLayer({ ...option.def, basemap: true, autoFit: false });
      option.overlays?.forEach((overlay) =>
        this.deps.capability.addLayer({ ...overlay, basemap: true, autoFit: false }));
    }
    (this.deps.capability as ShellCapabilityContract & { emit?: (e: string, p?: unknown) => void })
      .emit?.('basemap:change', { id: option.id });
    this.notify(`已切换底图：${option.name}`);
  }

  setTheme(theme: NonNullable<UiConfig['theme']>): void {
    if (theme === 'auto') {
      this.root.dataset.theme = window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } else {
      this.root.dataset.theme = theme;
    }
  }

  /** 统一更新主题变量、自定义 CSS 与插槽 */
  setUi(ui: UiConfig): void {
    if (ui.theme) this.setTheme(ui.theme);
    this.setCssVars(ui.cssVars);
    this.setCustomCss(ui.customCss);
    this.setSlots(ui.slots);
  }

  setCssVars(vars?: Record<string, string>): void {
    for (const key of this.cssVarKeys) this.root.style.removeProperty(key);
    this.cssVarKeys = [];
    if (!vars) return;
    for (const [k, v] of Object.entries(vars)) {
      if (!k.startsWith('--')) continue;
      this.root.style.setProperty(k, v);
      this.cssVarKeys.push(k);
    }
    // 仅覆盖强调色时同步派生柔和色，避免 hover / 选中态仍停留在旧色
    if (vars['--wgs-accent'] && vars['--wgs-accent-soft'] === undefined) {
      const hex = vars['--wgs-accent'].trim();
      const m = /^#([0-9a-f]{6})$/i.exec(hex);
      const soft = m
        ? `rgba(${parseInt(m[1].slice(0, 2), 16)}, ${parseInt(m[1].slice(2, 4), 16)}, ${parseInt(m[1].slice(4, 6), 16)}, 0.14)`
        : hex;
      this.root.style.setProperty('--wgs-accent-soft', soft);
      this.cssVarKeys.push('--wgs-accent-soft');
    }
  }

  setCustomCss(css?: string): void {
    if (!css?.trim()) {
      this.customStyleEl?.remove();
      this.customStyleEl = null;
      return;
    }
    if (!this.customStyleEl) {
      this.customStyleEl = document.createElement('style');
      this.customStyleEl.dataset.wgsCustomCss = '1';
      this.root.appendChild(this.customStyleEl);
    }
    this.customStyleEl.textContent = css;
  }

  /** 插槽键：'toolbar:top-right' / 'statusbar:left' / 'map:bottom-right' / 简写 'top-left' */
  setSlots(slots?: Record<string, HTMLElement>): void {
    this.slotEls.forEach((el) => el.remove());
    this.slotHosts.forEach((el) => el.remove());
    this.slotEls = [];
    this.slotHosts = [];
    if (!slots) return;
    const positions = new Set([
      'top-left', 'top-center', 'top-right', 'left', 'right',
      'bottom-left', 'bottom-center', 'bottom-right',
    ]);
    for (const [key, el] of Object.entries(slots)) {
      if (!(el instanceof HTMLElement)) continue;
      const [scope, rawPos] = key.includes(':') ? key.split(':') : ['map', key];
      const pos = positions.has(rawPos) ? rawPos : 'top-left';
      let host: HTMLElement | undefined;
      if (scope === 'toolbar' || scope === 'statusbar') {
        const selector = scope === 'toolbar' ? `.wgs-toolbar.wgs-pos-${pos}` : '.wgs-statusbar';
        const found = this.root.querySelector<HTMLElement>(selector);
        if (found) host = found;
      }
      if (!host) {
        host = document.createElement('div');
        host.className = `wgs-slot wgs-pos-${pos}`;
        host.dataset.wgsSlotHost = key;
        this.root.appendChild(host);
        this.slotHosts.push(host);
      }
      el.dataset.wgsSlot = key;
      host.appendChild(el);
      this.slotEls.push(el);
    }
  }

  setToolbar(input: ToolbarConfig | readonly ToolbarConfig[]): void {
    this.deps.capability.stopSwipe();
    this.deps.capability.stopBlink();
    this.swipeActive = false;
    this.blinkActive = false;
    this.toolbarEls.forEach((el) => el.remove());
    this.toolbarEls = [];
    this.toolInstances.clear();
    const configs = Array.isArray(input) ? input : [input];
    for (const cfg of configs) {
      if (!cfg?.items?.length) continue;
      const el = this.createToolbarEl(cfg);
      this.root.appendChild(el);
      this.toolbarEls.push(el);
    }
  }

  private createToolbarEl(cfg: ToolbarConfig): HTMLElement {
    const el = document.createElement('div');
    el.className = 'wgs-toolbar';
    el.dataset.orientation = cfg.orientation ?? 'horizontal';
    el.classList.add(`wgs-pos-${cfg.position ?? 'top-right'}`);

    const listEl = document.createElement('div');
    listEl.style.display = 'flex';
    listEl.style.gap = '4px';
    listEl.style.flexDirection = cfg.orientation === 'vertical' ? 'column' : 'row';
    el.appendChild(listEl);

    let lastGroup: string | undefined;
    for (const item of cfg.items ?? []) {
      if (item === '-') {
        listEl.appendChild(this.makeSeparator(cfg.orientation));
        continue;
      }
      const id = typeof item === 'string' ? item : item.id;
      if (!id) continue;
      const custom = typeof item === 'string' ? this.deps.customTools.get(id) : item;
      if (cfg.grouped) {
        const group = custom?.group ?? (typeof item === 'string' ? TOOL_GROUPS[id] : undefined);
        if (lastGroup && group && group !== lastGroup) listEl.appendChild(this.makeSeparator(cfg.orientation));
        lastGroup = group;
      }
      listEl.appendChild(this.makeToolButton(id, custom));
    }

    if (cfg.collapsed) {
      const toggle = document.createElement('button');
      toggle.className = 'wgs-btn';
      toggle.title = '展开/收起工具条';
      toggle.innerHTML = `<svg viewBox="0 0 24 24">${ICONS.menu}</svg>`;
      listEl.style.display = 'none';
      toggle.onclick = () => {
        listEl.style.display = listEl.style.display === 'none' ? 'flex' : 'none';
      };
      el.insertBefore(toggle, listEl);
    }
    return el;
  }

  private makeSeparator(orientation?: ToolbarConfig['orientation']): HTMLElement {
    const sep = document.createElement('span');
    sep.className = 'wgs-sep';
    if (orientation === 'vertical') sep.style.width = 'auto';
    return sep;
  }

  private makeToolButton(id: string, custom?: CustomToolDef): HTMLButtonElement {
    const def = custom ?? this.deps.customTools.get(id);
    const btn = document.createElement('button');
    btn.className = 'wgs-btn';
    btn.dataset.tool = id;
    btn.title = def?.tooltip ?? def?.label ?? LABELS[id] ?? id;
    const icon = (def?.icon ?? ICONS[id]) || '<circle cx="12" cy="12" r="6"/>';
    btn.innerHTML = icon.trimStart().startsWith('<svg')
      ? icon
      : `<svg viewBox="0 0 24 24">${icon}</svg>`;
    if (def?.disabled) btn.disabled = true;

    const instance: ToolInstance = {
      id,
      activate: () => btn.click(),
      setDisabled: (d) => { btn.disabled = d; },
      setActive: (a) => { btn.dataset.active = String(a); },
    };
    this.toolInstances.set(id, instance);
    btn.onclick = () => {
      try {
        this.runTool(id, custom);
        this.deps.onToolActive?.(id, this.deps.getPage());
      } catch (err) {
        this.notify(err instanceof Error ? err.message : String(err));
      }
    };
    return btn;
  }

  private runTool(id: string, custom?: CustomToolDef): void {
    const cap = this.deps.capability;
    const def = custom ?? this.deps.customTools.get(id);
    if (def) {
      void def.onActivate(this.deps.getPage());
      return;
    }
    switch (id as BuiltinToolId) {
      case 'zoom-in': cap.zoomBy(1); break;
      case 'zoom-out': cap.zoomBy(-1); break;
      case 'reset-view': cap.flyTo(this.deps.config.view?.center ?? [116.397, 39.908], { zoom: this.deps.config.view?.zoom ?? 10 }); break;
      case 'locate': void cap.locateMe({
        onSuccess: (c: LngLat) => this.notify(`定位成功：${formatCursorCoord(c)}`),
        onError: (e: Error) => this.notify(e.message),
      }); break;
      case 'measure-distance': cap.measureDistance({
        onSuccess: (text: string) => this.notify(`距离：${text}`),
        onError: (e: Error) => this.notify(e.message),
      }); this.notify('在地图上点击绘制测距线，双击结束'); break;
      case 'measure-area': cap.measureArea({
        onSuccess: (text: string) => this.notify(`面积：${text}`),
        onError: (e: Error) => this.notify(e.message),
      }); this.notify('在地图上点击绘制多边形，双击结束'); break;
      case 'measure-angle': cap.measureAngle({
        onSuccess: (text: string) => this.notify(`角度：${text}`),
        onError: (e: Error) => this.notify(e.message),
      }); this.notify('在地图上点击测量角度（Cesium 两点方位角 / OL 三点夹角，双击结束）'); break;
      case 'query-box': {
        this.toolHandles.get('select')?.destroy();
        const handle = cap.selectMode('box', {
          onChange: (selected) => this.notify(`框选查询命中 ${selected.length} 个要素`),
        });
        this.toolHandles.set('select', handle);
        this.notify('框选查询：在地图上拖拽选框');
        break;
      }
      case 'query-point': {
        this.toolHandles.get('select')?.destroy();
        const handle = cap.selectMode('single', {
          onChange: (selected) => {
            const first = selected[0];
            if (!first) { this.notify('点选查询：未命中要素'); return; }
            const props = first.feature.properties ?? {};
            const summary = Object.entries(props).slice(0, 3)
              .map(([k, v]) => `${k}=${String(v)}`).join('，');
            this.notify(`点选命中：${summary || '（无属性）'}`);
          },
        });
        this.toolHandles.set('select', handle);
        this.notify('点选查询：点击地图要素查看属性');
        break;
      }
      case 'draw': {
        if (cap.drawTool) {
          cap.drawTool('Polygon', {
            onSuccess: () => this.notify('绘制完成，要素已加入「绘制图层」'),
          });
        } else this.notify('绘制工具已激活');
        break;
      }
      case 'edit': {
        this.toolHandles.get('select')?.destroy();
        const handle = cap.selectMode('single', {
          onChange: (selected) => {
            const first = selected[0];
            if (!first) return;
            const fid = first.feature.id;
            if (fid === undefined) { this.notify('该要素缺少 id，无法编辑'); return; }
            this.toolHandles.get('edit')?.destroy();
            const editor = cap.editFeature(String(fid), {
              onGeometryChange: () => this.notify('几何已变化：拖动顶点调整，双击顶点删除'),
              onComplete: () => this.notify('要素编辑已保存'),
              onCancel: () => this.notify('要素编辑已取消'),
            });
            this.toolHandles.set('edit', editor);
          },
        });
        this.toolHandles.set('select', handle);
        this.notify('编辑工具：点击要素后拖拽顶点，双击顶点删除');
        break;
      }
      case 'hover-tooltip': {
        this.toolHandles.get('tooltip')?.destroy();
        const handle = cap.hoverTooltip({ delay: 60 });
        this.toolHandles.set('tooltip', handle);
        this.notify('悬停提示已开启：将鼠标移到要素上');
        break;
      }
      case 'swipe': this.toggleSwipe(); break;
      case 'blink': this.toggleBlink(); break;
      case 'bookmark': cap.addBookmark('default'); this.notify('已保存当前视角书签'); break;
      case 'timeline': cap.createTimeline(); break;
      case 'layer-switch': this.openLayersPanel(); break;
      case 'export-image': void cap.exportImage({ filename: 'webgis-map.png' }).then(() => this.notify('图片已导出')); break;
      case 'export-pdf': void cap.exportPdf().then(() => this.notify('PDF 已导出')); break;
      case 'print': cap.printMap(); break;
      case 'fullscreen': cap.fullscreen(); break;
      default: throw new Error(`未注册工具：${id}`);
    }
  }

  private openLayersPanel(): void {
    const panel = this.panelEls.find((p) => p.dataset.panel === 'layers');
    if (panel) panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
  }

  /** 优先使用 config.compare，否则取图层列表中的最后两个图层 */
  private resolveComparePair(): [string, string] | null {
    const cap = this.deps.capability;
    const cfg = this.deps.config.compare;
    if (cfg?.layerA && cfg?.layerB && cap.getLayer(cfg.layerA) && cap.getLayer(cfg.layerB)) {
      return [cfg.layerA, cfg.layerB];
    }
    const layers = cap.getAllLayers() as Array<{ id: string }>;
    if (layers.length < 2) return null;
    return [layers[layers.length - 2].id, layers[layers.length - 1].id];
  }

  private toggleSwipe(): void {
    const cap = this.deps.capability;
    if (this.swipeActive) {
      cap.stopSwipe();
      this.swipeActive = false;
      this.toolInstances.get('swipe')?.setActive(false);
      this.notify('已退出卷帘对比');
      return;
    }
    const pair = this.resolveComparePair();
    if (!pair) {
      this.notify('卷帘对比需要至少两个图层，请在 compare 中指定 layerA / layerB');
      return;
    }
    const cfg = this.deps.config.compare;
    cap.swipeCompare(pair[0], pair[1], {
      position: cfg?.position ?? 50,
      orientation: cfg?.orientation ?? 'vertical',
      labelA: (cap.getLayer(pair[0]) as { name?: string } | undefined)?.name,
      labelB: (cap.getLayer(pair[1]) as { name?: string } | undefined)?.name,
    });
    this.swipeActive = true;
    this.toolInstances.get('swipe')?.setActive(true);
    this.notify('卷帘对比已开启，拖动分割线调整位置；再次点击退出');
  }

  private toggleBlink(): void {
    const cap = this.deps.capability;
    if (this.blinkActive) {
      cap.stopBlink();
      this.blinkActive = false;
      this.toolInstances.get('blink')?.setActive(false);
      this.notify('已退出闪烁对比');
      return;
    }
    const pair = this.resolveComparePair();
    if (!pair) {
      this.notify('闪烁对比需要至少两个图层，请在 compare 中指定 layerA / layerB');
      return;
    }
    cap.blinkCompare(pair[0], pair[1], 1000);
    this.blinkActive = true;
    this.toolInstances.get('blink')?.setActive(true);
    this.notify('闪烁对比已开启；再次点击退出');
  }

  setStatusbar(cfg: StatusbarConfig): void {
    this.statusbarEl?.remove();
    this.statusbarEl = null;
    if (cfg.enabled === false || (!cfg.items?.length && !cfg.cursorCoord)) return;
    this.statusItems = cfg.items ?? ['cursor-coord', 'zoom', 'scale'];
    this.cursorOpts = { ...DEFAULT_CURSOR_COORD, ...cfg.cursorCoord };
    this.crs = this.cursorOpts.crs ?? 'EPSG:4326';
    const el = document.createElement('div');
    el.className = 'wgs-statusbar';
    el.classList.add(`wgs-pos-${cfg.position ?? 'bottom-left'}`);
    this.root.appendChild(el);
    this.statusbarEl = el;
    this.renderStatusbar();
  }

  setCursorCoord(coord: LngLat | null): void {
    this.coord = coord;
    this.deps.onCoordChange?.(coord, this.crs);
    this.renderStatusbar();
  }

  private renderStatusbar(): void {
    if (!this.statusbarEl) return;
    const cap = this.deps.capability;
    const state = cap.getViewState();
    const parts: string[] = [];
    for (const item of this.statusItems ?? []) {
      switch (item) {
        case 'cursor-coord': {
          const text = this.coord
            ? (this.cursorOpts.prefix ?? '') + formatCursorCoord(this.coord, this.cursorOpts)
            : (this.cursorOpts.placeholder ?? '移动鼠标查看经纬度');
          parts.push(`<span class="wgs-coord">${text}</span>`);
          break;
        }
        case 'zoom': parts.push(`<span>缩放 ${state.zoom.toFixed(1)}</span>`); break;
        case 'scale': {
          const mpp = Math.max(0.01, state.scale);
          const meters = this.niceScaleMeters(mpp);
          const px = Math.max(30, Math.min(150, meters / mpp));
          parts.push(`<span class="wgs-scale-bar"><span class="wgs-scale-line" style="width:${px.toFixed(0)}px"></span>${meters >= 1000 ? `${meters / 1000} km` : `${meters} m`}</span>`);
          break;
        }
        case 'center': parts.push(`<span>中心 ${state.center.map((v) => v.toFixed(4)).join(', ')}</span>`); break;
        case 'crs': parts.push(`<span>${this.crs}</span>`); break;
        case 'feature-count': parts.push(`<span>图层 ${cap.getAllLayers().length}</span>`); break;
        case 'elevation': parts.push('<span>高程 --</span>'); break;
        case 'clock': parts.push(`<span>${new Date().toLocaleTimeString('zh-CN')}</span>`); break;
      }
    }
    this.statusbarEl.innerHTML = parts.join('');
  }

  /** state.scale 统一为「米/像素」，按约 65px 的标尺长度挑选整齐刻度 */
  private niceScaleMeters(mpp: number): number {
    const targets = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000];
    const ideal = mpp * 65;
    return targets.find((t) => t >= ideal) ?? targets[targets.length - 1];
  }

  setPopup(popup: PopupConfig): void {
    this.deps.config.popup = popup;
  }

  setPanels(panels: PanelsConfig): void {
    this.deps.config.panels = panels;
    this.panelEls.forEach((el) => el.remove());
    this.panelEls = [];
    const defs: Array<[keyof PanelsConfig, string, PanelDock | false | undefined]> = [
      ['layers', '图层', panels.layers],
      ['legend', '图例', panels.legend],
      ['timeline', '时间轴', panels.timeline],
      ['attrs', '属性', panels.attrs],
    ];
    for (const [key, title, dock] of defs) {
      if (!dock || typeof dock === 'boolean') continue;
      const el = document.createElement('div');
      el.className = 'wgs-panel';
      el.dataset.panel = String(key);
      el.dataset.dock = dock.position;
      const opened = dock.opened === true;
      el.dataset.open = String(opened);
      // 面板标题始终可见，通过 data-open 控制内容折叠，避免默认收起后无法再次展开
      if (dock.width) el.style.width = `${dock.width}px`;
      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'wgs-panel-head';
      head.setAttribute('aria-expanded', String(opened));
      head.title = '展开/收起面板';
      head.innerHTML = `<span>${dock.title ?? title}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>`;
      const body = document.createElement('div');
      body.className = 'wgs-panel-body';
      head.onclick = () => {
        const next = el.dataset.open !== 'true';
        el.dataset.open = String(next);
        head.setAttribute('aria-expanded', String(next));
      };
      el.append(head, body);
      if (key === 'layers') this.renderLayersPanel(body);
      this.root.appendChild(el);
      this.panelEls.push(el);
    }
  }

  private scheduleLayersRefresh(): void {
    if (this.destroyed || this.refreshQueued) return;
    this.refreshQueued = true;
    queueMicrotask(() => {
      this.refreshQueued = false;
      this.refreshLayersPanel();
    });
  }

  private refreshLayersPanel(): void {
    for (const panel of this.panelEls) {
      if (panel.dataset.panel !== 'layers') continue;
      const body = panel.querySelector<HTMLElement>('.wgs-panel-body');
      if (!body) continue;
      body.innerHTML = '';
      this.renderLayersPanel(body);
    }
  }

  private renderLayersPanel(el: HTMLElement): void {
    const cap = this.deps.capability;
    const draggable = Boolean(this.deps.config.panels?.layerTreeDraggable);
    const tree: LayerTreeNode[] = typeof cap.getLayerTree === 'function'
      ? cap.getLayerTree()
      : (cap.getAllLayers() as LayerTreeNode[]);
    if (tree.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'wgs-panel-empty';
      empty.textContent = '暂无图层';
      el.appendChild(empty);
      return;
    }
    let dragState: { id: string; parentId: string } | undefined;

    const findNode = (id: string, nodes: LayerTreeNode[] = tree): { node: LayerTreeNode; parentId: string } | null => {
      for (const n of nodes) {
        if (n.id === id) return { node: n, parentId: '' };
        if (n.children) {
          const hit = findNode(id, n.children);
          if (hit) return { node: hit.node, parentId: n.id };
        }
      }
      return null;
    };
    const siblingsOf = (parentId: string): string[] => {
      if (!parentId) return tree.map((n) => n.id);
      return findNode(parentId)?.node.children?.map((n) => n.id) ?? [];
    };
    const containsDescendant = (groupId: string, id: string): boolean => {
      const group = findNode(groupId)?.node;
      return Boolean(group?.children?.some((c) => c.id === id || containsDescendant(c.id, id)));
    };
    const clearDragStyles = () => {
      el.querySelectorAll('.wgs-layer-row.drag-over').forEach((r) => r.classList.remove('drag-over'));
      el.querySelectorAll('.wgs-layer-row.dragging').forEach((r) => r.classList.remove('dragging'));
    };

    const renderNode = (node: LayerTreeNode, parentId: string, depth: number): void => {
      const row = document.createElement('div');
      row.className = `wgs-layer-row${node.isGroup ? ' wgs-layer-group' : ''}${parentId ? ' wgs-layer-child' : ''}${node.locked ? ' wgs-layer-locked' : ''}`;
      row.dataset.layerId = node.id;
      row.dataset.parentId = parentId;
      row.style.paddingLeft = `${depth * 14}px`;

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = node.visible !== false;
      cb.disabled = Boolean(node.locked);
      cb.title = node.locked ? '图层已锁定' : '';
      cb.onchange = () => cap.setLayerVisible(node.id, cb.checked);
      row.appendChild(cb);

      const name = document.createElement('span');
      name.className = 'wgs-layer-name';
      name.title = node.name;
      if (node.isGroup) {
        const collapsed = this.collapsedGroups.has(node.id);
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'wgs-group-toggle';
        toggle.textContent = collapsed ? '▸' : '▾';
        toggle.title = collapsed ? '展开分组' : '收起分组';
        toggle.onclick = () => {
          if (collapsed) this.collapsedGroups.delete(node.id);
          else this.collapsedGroups.add(node.id);
          this.refreshLayersPanel();
        };
        const count = document.createElement('em');
        count.className = 'wgs-group-count';
        count.textContent = String(node.children?.length ?? 0);
        name.textContent = `📁 ${node.name}`;
        row.append(toggle, name, count);
      } else {
        name.textContent = `${node.locked ? '🔒 ' : ''}${draggable ? '⋮⋮ ' : ''}${node.name}`;
        row.appendChild(name);
      }

      const range = document.createElement('input');
      range.type = 'range';
      range.min = '0';
      range.max = '1';
      range.step = '0.05';
      range.value = String(node.opacity ?? 1);
      range.disabled = Boolean(node.locked);
      range.oninput = () => cap.setLayerOpacity(node.id, Number(range.value));
      row.appendChild(range);

      if (draggable) {
        row.draggable = true;
        row.ondragstart = (ev) => {
          dragState = { id: node.id, parentId };
          ev.dataTransfer?.setData('text/plain', node.id);
          row.classList.add('dragging');
          ev.stopPropagation();
        };
        row.ondragover = (ev) => { ev.preventDefault(); ev.stopPropagation(); row.classList.add('drag-over'); };
        row.ondragleave = () => row.classList.remove('drag-over');
        row.ondrop = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const from = dragState?.id ?? ev.dataTransfer?.getData('text/plain');
          clearDragStyles();
          dragState = undefined;
          if (!from || from === node.id) return;
          const info = findNode(from);
          if (!info || info.node.locked) return;
          if (node.isGroup) {
            if (info.parentId === node.id || containsDescendant(from, node.id)) return;
            if (info.parentId) cap.getLayerGroup?.(info.parentId)?.removeLayer(from);
            cap.getLayerGroup?.(node.id)?.addLayer(from);
            this.notify(`已将「${info.node.name}」加入分组「${node.name}」`);
            this.scheduleLayersRefresh();
            return;
          }
          if (info.parentId) cap.getLayerGroup?.(info.parentId)?.removeLayer(from);
          if (parentId && info.parentId !== parentId) cap.getLayerGroup?.(parentId)?.addLayer(from);
          const order = siblingsOf(parentId).filter((x) => x !== from);
          const at = order.indexOf(node.id);
          order.splice(at < 0 ? order.length : at, 0, from);
          cap.sortLayers(order);
          this.notify('图层顺序已更新');
          this.scheduleLayersRefresh();
        };
        row.ondragend = () => { dragState = undefined; clearDragStyles(); };
      }
      el.appendChild(row);
      if (node.isGroup && !this.collapsedGroups.has(node.id)) {
        node.children?.forEach((child) => renderNode(child, node.id, depth + 1));
      }
    };

    tree.forEach((node) => renderNode(node, '', 0));

    if (draggable) {
      el.ondrop = (ev) => {
        ev.preventDefault();
        const from = dragState?.id ?? ev.dataTransfer?.getData('text/plain');
        const info = from ? findNode(from) : null;
        clearDragStyles();
        dragState = undefined;
        if (!info?.parentId || !from) return;
        cap.getLayerGroup?.(info.parentId)?.removeLayer(from);
        this.notify(`已将「${info.node.name}」移出分组`);
        this.scheduleLayersRefresh();
      };
    }
  }

  notify(message: string): void {
    this.notifyEl.textContent = message;
    this.notifyEl.dataset.show = 'true';
    window.clearTimeout(this.notifyTimer);
    this.notifyTimer = window.setTimeout(() => {
      this.notifyEl.dataset.show = 'false';
    }, 3200);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.layerChangeHandler) this.deps.capability.off('layer:change', this.layerChangeHandler);
    if (this.basemapKeyHandler) window.removeEventListener(TIANDITU_KEY_EVENT, this.basemapKeyHandler);
    this.basemapEl?.remove();
    this.deps.capability.stopSwipe();
    this.deps.capability.stopBlink();
    this.toolHandles.forEach((h) => h.destroy());
    this.toolHandles.clear();
    this.slotEls = [];
    this.slotHosts = [];
    this.customStyleEl = null;
    this.cssVarKeys = [];
    window.clearTimeout(this.notifyTimer);
    this.root.remove();
  }
}

export function resolvePresetConfig(config: MapPageConfig): MapPageConfig {
  const preset = DEFAULT_PRESETS[config.preset ?? 'standard'];
  return {
    ...config,
    basemap: resolveDefaultBasemap(config),
    toolbar: config.toolbar ?? preset.toolbar,
    statusbar: config.statusbar ?? preset.statusbar,
    panels: config.panels ?? preset.panels,
    ui: config.ui ?? { theme: 'auto' },
  };
}
