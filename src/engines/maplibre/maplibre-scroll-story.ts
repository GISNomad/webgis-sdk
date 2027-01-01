/**
 * 滚动叙事（Scrollytelling）。
 *
 * 对齐官方案例 `fly-to-a-location-based-on-scroll-position`：
 * 滚动文本章节时检测当前可见章节，并驱动地图 flyTo 到章节对应的相机视角。
 */

import type * as maplibregl from 'maplibre-gl';

export interface MapLibreScrollStoryChapter {
  /** 章节 id，同时用于查找 DOM 元素（id 或 data-chapter-id） */
  id: string;
  center: [number, number];
  zoom: number;
  bearing?: number;
  pitch?: number;
  speed?: number;
  duration?: number;
  /** 显式传入章节 DOM 元素，优先于按 id 查找 */
  element?: HTMLElement;
}

export interface MapLibreScrollStoryOptions {
  chapters: MapLibreScrollStoryChapter[];
  /** 滚动容器；默认 window（官方案例形态） */
  scrollContainer?: HTMLElement | Window;
  /** 当前章节的 CSS 类名，默认 'active' */
  activeClass?: string;
  /** 初始章节 id，默认第一个 */
  initialChapter?: string;
  onChange?: (chapterId: string, index: number) => void;
  /** scroll 事件节流毫秒，默认 60 */
  throttleMs?: number;
}

export interface MapLibreScrollStoryHandle {
  goTo(chapterId: string): void;
  refresh(): void;
  getActiveChapter(): string;
  destroy(): void;
}

/** 判断章节元素是否与滚动视口相交（官方案例 isElementOnScreen 的通用化） */
export function isChapterOnScreen(element: HTMLElement, container: HTMLElement | Window): boolean {
  const bounds = element.getBoundingClientRect();
  const viewport = container === window
    ? { top: 0, bottom: window.innerHeight }
    : (container as HTMLElement).getBoundingClientRect();
  return bounds.top < viewport.bottom && bounds.bottom > viewport.top;
}

/**
 * 创建滚动叙事控制器；自动绑定 scroll 监听，destroy 时解绑。
 */
export function createScrollStory(
  map: maplibregl.Map,
  opts: MapLibreScrollStoryOptions,
): MapLibreScrollStoryHandle {
  const container = opts.scrollContainer ?? window;
  const activeClass = opts.activeClass ?? 'active';
  const root = container === window ? document : (container as HTMLElement);
  const chapters = opts.chapters.map((chapter) => ({
    ...chapter,
    element: chapter.element ?? root.querySelector<HTMLElement>(
      `[data-chapter-id="${chapter.id}"], #${CSS.escape(chapter.id)}`,
    ) ?? undefined,
  }));

  let activeChapter = opts.initialChapter ?? chapters[0]?.id ?? '';
  // 初始化高亮但不强制飞相机，保留调用方初始视角
  for (const chapter of chapters) {
    if (chapter.element) chapter.element.classList.toggle(activeClass, chapter.id === activeChapter);
  }

  const goTo = (chapterId: string, fly = true) => {
    const index = chapters.findIndex((c) => c.id === chapterId);
    if (index < 0 || chapterId === activeChapter) return;
    const chapter = chapters[index];
    if (fly) {
      // 只传已定义字段：MapLibre 的相机选项检查 `'speed' in options`，显式 undefined 会导致 NaN
      const camera: Record<string, unknown> = {
        center: chapter.center,
        zoom: chapter.zoom,
        essential: true,
      };
      if (chapter.bearing !== undefined) camera.bearing = chapter.bearing;
      if (chapter.pitch !== undefined) camera.pitch = chapter.pitch;
      if (chapter.speed !== undefined) camera.speed = chapter.speed;
      if (chapter.duration !== undefined) camera.duration = chapter.duration;
      map.flyTo(camera as never);
    }
    for (const c of chapters) c.element?.classList.toggle(activeClass, c.id === chapterId);
    activeChapter = chapterId;
    opts.onChange?.(chapterId, index);
  };

  const refresh = () => {
    for (const chapter of chapters) {
      if (chapter.element && isChapterOnScreen(chapter.element, container)) {
        goTo(chapter.id);
        break;
      }
    }
  };

  let timer: number | undefined;
  const onScroll = () => {
    if (timer !== undefined) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      refresh();
    }, opts.throttleMs ?? 60);
  };
  container.addEventListener('scroll', onScroll, { passive: true });

  return {
    goTo: (id) => goTo(id, true),
    refresh,
    getActiveChapter: () => activeChapter,
    destroy() {
      container.removeEventListener('scroll', onScroll);
      if (timer !== undefined) window.clearTimeout(timer);
    },
  };
}
