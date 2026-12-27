/** 示例中心与 API 文档共用的下拉子导航（多引擎按同一模式扩展） */

import './engine-nav.css';
import { ENGINE_OPTIONS, saveEngineId, type EngineOption } from './engines';

export interface NavMenuItem {
  id: string;
  title: string;
  desc: string;
  badge?: string;
  /** 传入则渲染为跨页链接，否则点击触发 onSelect */
  href?: string;
  external?: boolean;
}

export interface NavMenuOptions {
  title: string;
  activeId: string;
  items: readonly NavMenuItem[];
  onSelect?: (id: string) => void;
  /** 面板底部附加入口 */
  links?: readonly { title: string; desc: string; href: string; external?: boolean }[];
  /** 顶栏当前高亮项（底部蓝线） */
  current?: boolean;
}

export interface NavMenuHandle {
  setActive(id: string): void;
  close(): void;
  destroy(): void;
}

const bodyHtml = (item: NavMenuItem | NonNullable<NavMenuOptions['links']>[number]): string => `
  <span class="wgs-nav-item-body">
    <span class="wgs-nav-item-title">${'badge' in item && item.badge ? `<em>${item.badge}</em>` : ''}${item.title}${item.external ? '<i aria-hidden="true">↗</i>' : ''}</span>
    <span class="wgs-nav-item-desc">${item.desc}</span>
  </span>`;

function itemHtml(item: NavMenuItem): string {
  const cls = `wgs-nav-item${item.href ? ' wgs-nav-link' : ''}`;
  return item.href
    ? `<a class="${cls}" href="${item.href}" data-id="${item.id}">${bodyHtml(item)}<span class="wgs-nav-item-check" aria-hidden="true">✓</span></a>`
    : `<button class="${cls}" type="button" role="menuitem" data-id="${item.id}">${bodyHtml(item)}<span class="wgs-nav-item-check" aria-hidden="true">✓</span></button>`;
}

/** 通用下拉子导航：深色面板 + 蓝色高亮当前项 + 勾选标记 + 两行说明 */
export function mountNavMenu(host: HTMLElement, options: NavMenuOptions): NavMenuHandle {
  let active = options.activeId;
  let opened = false;

  host.classList.add('wgs-nav-menu');
  if (options.current) host.classList.add('current');
  host.innerHTML = `
    <button class="wgs-nav-trigger" type="button" aria-haspopup="menu" aria-expanded="false">
      <span>${options.title}</span>
      <span class="wgs-nav-caret" aria-hidden="true"></span>
    </button>
    <div class="wgs-nav-panel" role="menu" hidden>
      ${options.items.map(itemHtml).join('')}
      ${options.links?.length ? `<div class="wgs-nav-links">${options.links.map((l) => `<a class="wgs-nav-item wgs-nav-link" href="${l.href}">${bodyHtml(l)}</a>`).join('')}</div>` : ''}
    </div>`;

  const trigger = host.querySelector<HTMLButtonElement>('.wgs-nav-trigger')!;
  const panel = host.querySelector<HTMLElement>('.wgs-nav-panel')!;

  const syncActive = (): void => {
    for (const el of panel.querySelectorAll<HTMLElement>('.wgs-nav-item[data-id]')) {
      el.classList.toggle('active', el.dataset.id === active);
    }
  };
  syncActive();

  const setOpen = (next: boolean): void => {
    opened = next;
    panel.hidden = !next;
    trigger.setAttribute('aria-expanded', String(next));
    host.classList.toggle('open', next);
  };

  const onTriggerClick = (): void => setOpen(!opened);
  const onPanelClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    const item = target.closest<HTMLElement>('.wgs-nav-item[data-id]');
    if (item?.tagName === 'BUTTON' && item.dataset.id) {
      const id = item.dataset.id;
      saveEngineId(id);
      active = id;
      syncActive();
      setOpen(false);
      options.onSelect?.(id);
    }
  };
  const onDocClick = (event: MouseEvent): void => {
    if (opened && !host.contains(event.target as Node)) setOpen(false);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && opened) {
      setOpen(false);
      trigger.focus();
    }
  };

  trigger.addEventListener('click', onTriggerClick);
  panel.addEventListener('click', onPanelClick);
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKeyDown);

  return {
    setActive(id: string) { active = id; syncActive(); },
    close() { setOpen(false); },
    destroy() {
      trigger.removeEventListener('click', onTriggerClick);
      panel.removeEventListener('click', onPanelClick);
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    },
  };
}

export interface EngineNavOptions {
  active: string;
  onSelect: (id: string) => void;
  meta?: (id: string) => string | undefined;
  title?: string;
  links?: NavMenuOptions['links'];
  current?: boolean;
}

/** 引擎切换下拉子导航（示例中心与 API 文档共用） */
export function mountEngineNav(host: HTMLElement, options: EngineNavOptions): NavMenuHandle {
  const items: NavMenuItem[] = ENGINE_OPTIONS.map((e: EngineOption) => ({
    id: e.id,
    title: e.label,
    desc: `${e.desc}${options.meta?.(e.id) ? ` · ${options.meta(e.id)}` : ''}`,
    badge: e.short,
  }));
  return mountNavMenu(host, {
    title: options.title ?? '功能演示',
    activeId: options.active,
    items,
    onSelect: options.onSelect,
    links: options.links,
    current: options.current ?? true,
  });
}

/** 引擎 API 文档入口下拉子导航 */
export function mountDocsMenu(host: HTMLElement, activeId: string, current = false): NavMenuHandle {
  const items: NavMenuItem[] = ENGINE_OPTIONS.map((e) => ({
    id: `doc-${e.id}`,
    title: `${e.label} API 文档`,
    desc: e.desc,
    badge: e.short,
    href: `/docs.html?engine=${e.id}`,
    external: true,
  }));
  return mountNavMenu(host, { title: '文档中心', activeId: `doc-${activeId}`, items, current });
}

/** 引擎示例入口下拉子导航 */
export function mountExamplesMenu(host: HTMLElement, activeId: string, meta?: (id: string) => string | undefined, current = false): NavMenuHandle {
  const items: NavMenuItem[] = ENGINE_OPTIONS.map((e) => ({
    id: `example-${e.id}`,
    title: `${e.label}功能示例`,
    desc: `${e.desc}${meta?.(e.id) ? ` · ${meta(e.id)}` : ''}`,
    badge: e.short,
    href: `/?engine=${e.id}`,
    external: true,
  }));
  return mountNavMenu(host, { title: '功能演示', activeId: `example-${activeId}`, items, current });
}
