/** 样式图标精灵注册表（零引擎依赖）：按名称注册 URL / 内联 SVG / 雪碧图切片 */

import type { SpriteRegistry, SpriteSpec } from '../types/style';
export type { SpriteRegistry, SpriteSpec };

export type SpriteReadyHandler = (name: string, src: string) => void;

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

/** 创建命名精灵注册中心；`iconImage: 'sprite://名称'` 按名解析 */
export function createSpriteRegistry(): SpriteRegistry {
  const specs = new Map<string, SpriteSpec>();
  const resolved = new Map<string, string>();
  const listeners = new Set<SpriteReadyHandler>();

  const emitReady = (name: string, src: string) => {
    listeners.forEach((cb) => cb(name, src));
  };

  const sliceSprite = (name: string, spec: SpriteSpec) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (specs.get(name) !== spec || !spec.size) return;
      const canvas = document.createElement('canvas');
      canvas.width = spec.size[0];
      canvas.height = spec.size[1];
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const [ox, oy] = spec.offset ?? [0, 0];
      ctx.drawImage(img, ox, oy, spec.size[0], spec.size[1], 0, 0, spec.size[0], spec.size[1]);
      try {
        const src = canvas.toDataURL('image/png');
        resolved.set(name, src);
        emitReady(name, src);
      } catch {
        // 跨域雪碧图无法裁剪时静默忽略
      }
    };
    img.src = spec.spriteUrl as string;
  };

  return {
    register(name, spec) {
      specs.set(name, spec);
      resolved.delete(name);
      if (spec.svg) resolved.set(name, svgToDataUrl(spec.svg));
      else if (spec.url) resolved.set(name, spec.url);
      else if (spec.spriteUrl && spec.size) sliceSprite(name, spec);
    },
    registerAll(map) {
      for (const [name, spec] of Object.entries(map)) this.register(name, spec);
    },
    get: (name) => specs.get(name),
    resolve: (name) => resolved.get(name),
    has: (name) => specs.has(name),
    remove: (name) => { specs.delete(name); resolved.delete(name); },
    clear: () => { specs.clear(); resolved.clear(); },
    onReady(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}

export const defaultSpriteRegistry = createSpriteRegistry();
