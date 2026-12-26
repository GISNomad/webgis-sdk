import { beforeAll, describe, expect, it } from 'vitest';
import { toOlStyles } from '../src/engines/ol/ol-style';
import { createSpriteRegistry } from '../src/shared/sprite-registry';
import { normalizeStyle } from '../src/shared/style-resolver';
import type { LayerStyleSpec } from '../src/types';

beforeAll(() => {
  const proto = HTMLCanvasElement.prototype;
  const orig = proto.getContext;
  proto.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    const ctx = orig.apply(this, [type, ...rest] as never) as CanvasRenderingContext2D | null;
    if (ctx) return ctx;
    if (type === '2d') {
      return {
        canvas: this,
        createLinearGradient: () => ({ addColorStop() {} }),
        createRadialGradient: () => ({ addColorStop() {} }),
        createPattern: () => ({ setTransform() {} }),
        fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
        fillRect() {}, clearRect() {}, drawImage() {}, save() {}, restore() {},
        scale() {}, translate() {}, rotate() {}, setTransform() {}, beginPath() {},
        rect() {}, clip() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {}, strokeRect() {},
      } as unknown as CanvasRenderingContext2D;
    }
    return null;
  } as never;
});

describe('样式图标精灵与渐变/图案填充', () => {
  it('命名精灵支持 URL、SVG 与增删查', () => {
    const reg = createSpriteRegistry();
    reg.register('pin', { url: 'https://example.com/pin.png' });
    reg.register('star', { svg: '<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>' });
    expect(reg.has('pin')).toBe(true);
    expect(reg.resolve('pin')).toBe('https://example.com/pin.png');
    expect(reg.resolve('star')).toContain('data:image/svg+xml');
    expect(reg.resolve('missing')).toBeUndefined();
    reg.remove('pin');
    expect(reg.has('pin')).toBe(false);
    reg.registerAll({ a: { url: '/a.png' }, b: { url: '/b.png' } });
    expect(reg.resolve('b')).toBe('/b.png');
    reg.clear();
    expect(reg.has('a')).toBe(false);
  });

  it('SimpleStyleSpec 的渐变与图案语法糖归一化到 LayerStyleSpec', () => {
    const fill = normalizeStyle({
      fill: {
        gradient: { type: 'linear', stops: [{ offset: 0, color: '#fff' }, { offset: 1, color: '#00f' }] },
        pattern: { type: 'hatch', color: '#333' },
      },
    });
    expect(fill.type).toBe('fill');
    expect(fill.type === 'fill' && fill.fillGradient?.type).toBe('linear');
    expect(fill.type === 'fill' && typeof fill.fillPattern).toBe('object');
    const line = normalizeStyle({ stroke: { gradient: { type: 'radial', stops: [{ offset: 0, color: '#f00' }] } } });
    expect(line.type).toBe('line');
    expect(line.type === 'line' && line.lineGradient).toBeDefined();
  });

  it('渐变与图案填充映射到非空 OL Style', () => {
    const gradient: LayerStyleSpec = {
      type: 'fill',
      fillGradient: { type: 'linear', stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#2563eb' }] },
      fillOutlineColor: '#1e3a8a',
    };
    expect(toOlStyles(gradient)[0].getFill()).toBeDefined();
    const pattern: LayerStyleSpec = {
      type: 'fill',
      fillPattern: { type: 'dots', color: '#2563eb', backgroundColor: '#eff6ff' },
    };
    expect(toOlStyles(pattern)[0].getFill()).toBeDefined();
    const lineGrad: LayerStyleSpec = {
      type: 'line',
      lineGradient: { type: 'linear', stops: [{ offset: 0, color: '#f00' }, { offset: 1, color: '#00f' }] },
      lineWidth: 4,
    };
    expect(toOlStyles(lineGrad)[0].getStroke()).toBeDefined();
    expect(toOlStyles(lineGrad)[0].getStroke()?.getWidth()).toBe(4);
  });

  it('circle 图标通过 sprite:// 解析注册表并映射锚点/旋转', () => {
    const reg = createSpriteRegistry();
    reg.register('marker', { svg: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
    const spec: LayerStyleSpec = {
      type: 'circle',
      iconImage: 'sprite://marker',
      iconSize: 1.5,
      iconAnchor: 'bottom-left',
      iconRotate: 90,
      iconAllowOverlap: false,
    };
    const style = toOlStyles(spec, { sprites: reg })[0];
    const img = style.getImage() as unknown as {
      getSrc(): string;
      getAnchor(): number[];
      getRotation(): number;
      getScale(): number;
    };
    expect(img.getSrc()).toContain('data:image/svg+xml');
    expect(img.getRotation()).toBeCloseTo(Math.PI / 2, 6);
    expect(img.getScale()).toBe(1.5);
    // 未注册时回退圆点，不抛错
    expect(toOlStyles({ ...spec, iconImage: 'sprite://unknown' }, { sprites: reg })[0].getImage()).toBeDefined();
  });
});
