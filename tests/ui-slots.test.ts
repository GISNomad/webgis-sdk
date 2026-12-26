import { describe, expect, it } from 'vitest';
import { createMapPage } from '../src/create-map-page';

function makeHost(): HTMLElement {
  const host = document.createElement('div');
  host.style.width = '800px';
  host.style.height = '600px';
  document.body.appendChild(host);
  return host;
}

describe('页面壳自定义 CSS 插槽', () => {
  it('初始挂载插槽、主题变量与作用域样式', () => {
    const host = makeHost();
    const custom = document.createElement('div');
    custom.id = 'my-widget';
    custom.textContent = '自定义控件';
    const page = createMapPage(host, {
      engine: 'ol',
      preset: 'standard',
      view: { center: [116.4, 39.9], zoom: 10 },
      ui: {
        theme: 'light',
        cssVars: { '--wgs-accent': '#dc2626' },
        customCss: '.wgs-page .my-widget { color: red; }',
        slots: {
          'toolbar:top-right': custom,
          'map:bottom-right': document.createElement('button'),
        },
      },
    });
    const root = page.shell.element;
    expect(root.querySelector('#my-widget')?.closest('.wgs-toolbar')).toBeTruthy();
    expect(custom.dataset.wgsSlot).toBe('toolbar:top-right');
    expect(root.querySelector('.wgs-slot.wgs-pos-bottom-right')).toBeTruthy();
    expect(root.style.getPropertyValue('--wgs-accent')).toBe('#dc2626');
    expect(root.querySelector('style[data-wgs-custom-css]')?.textContent).toContain('color: red');
    page.destroy();
    expect(host.querySelector('.wgs-page')).toBeNull();
  });

  it('updateConfig 动态替换插槽与样式，简写位置键落到四角容器', () => {
    const host = makeHost();
    const page = createMapPage(host, { engine: 'ol', preset: 'standard' });
    const badge = document.createElement('div');
    badge.id = 'badge';
    page.updateConfig({
      ui: {
        cssVars: { '--wgs-accent': '#059669' },
        customCss: '.wgs-page #badge { font-weight: 700; }',
        slots: { 'top-left': badge },
      },
    });
    const root = page.shell.element;
    expect(root.querySelector('.wgs-slot.wgs-pos-top-left #badge')).toBeTruthy();
    expect(root.style.getPropertyValue('--wgs-accent')).toBe('#059669');
    page.updateConfig({ ui: { customCss: '', slots: {} } });
    expect(root.querySelector('style[data-wgs-custom-css]')).toBeNull();
    expect(root.querySelector('#badge')).toBeNull();
    expect(root.style.getPropertyValue('--wgs-accent')).toBe('#059669');
    page.destroy();
  });
});
