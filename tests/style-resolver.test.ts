import { describe, expect, it } from 'vitest';
import { evalNode, normalizeStyle, styleResolver } from '../src/shared/style-resolver';
import { toOlStyles } from '../src/engines/ol/ol-style';
import type { GeoJsonFeature } from '../src/types';

const feature: GeoJsonFeature = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [116.4, 39.9] },
  properties: { level: 'high', pop: 1200, name: '测试点' },
};

describe('样式归一化（SimpleStyleSpec → LayerStyleSpec）', () => {
  it('将简写 fill+stroke 归一化为 fill 类型', () => {
    const spec = normalizeStyle({
      fill: { color: '#0d9488', opacity: 0.5 },
      stroke: { color: '#065f46', width: 2 },
      text: { field: 'name', color: '#111111', size: 14 },
    });
    expect(spec.type).toBe('fill');
    expect(spec.fillColor).toBe('#0d9488');
    expect(spec.fillOutlineColor).toBe('#065f46');
    expect(spec.textField).toBe('name');
  });

  it('仅含 stroke 时归一化为 line 类型', () => {
    const spec = normalizeStyle({ stroke: { color: '#dc2626', width: 3 } });
    expect(spec.type).toBe('line');
    expect(spec.lineColor).toBe('#dc2626');
    expect(spec.lineWidth).toBe(3);
  });

  it('仅含 point 时归一化为 circle 类型', () => {
    const spec = normalizeStyle({ point: { radius: 8, color: '#2563eb' } });
    expect(spec.type).toBe('circle');
    expect(spec.circleRadius).toBe(8);
    expect(spec.circleColor).toBe('#2563eb');
  });

  it('完整版 LayerStyleSpec 原样透传', () => {
    const spec = { type: 'line' as const, lineColor: '#ff0000', lineWidth: 4 };
    expect(normalizeStyle(spec)).toEqual(spec);
  });

  it('扁平字段样式保留所有字段并按字段推断类型', () => {
    const spec = normalizeStyle({
      fillColor: ['case', ['<', ['get', 'pop'], 200], '#93c5fd', '#dc2626'],
      fillOpacity: 0.55,
      fillOutlineColor: '#1e293b',
    } as never);
    expect(spec.type).toBe('fill');
    expect(spec.fillColor).toEqual(['case', ['<', ['get', 'pop'], 200], '#93c5fd', '#dc2626']);
    expect(spec.fillOpacity).toBe(0.55);

    const resolved = styleResolver.resolve(spec, { ...feature, properties: { pop: 120 } });
    expect(resolved.fillColor).toBe('#93c5fd');
    expect(styleResolver.resolve(spec, feature).fillColor).toBe('#dc2626');
  });
});

describe('样式表达式求值', () => {
  it('get / case / match / 比较运算', () => {
    expect(evalNode(['get', 'pop'], feature)).toBe(1200);
    expect(evalNode(['case', ['>', ['get', 'pop'], 1000], '大', '小'], feature)).toBe('大');
    expect(evalNode(['match', ['get', 'level'], 'high', '#dc2626', 'low', '#2563eb', '#999999'], feature)).toBe('#dc2626');
    expect(evalNode(['all', ['>', ['get', 'pop'], 100], ['==', ['get', 'level'], 'high']], feature)).toBe(true);
    expect(evalNode(['concat', '值：', ['to-string', ['get', 'pop']]], feature)).toBe('值：1200');
  });

  it('interpolate 支持颜色与数值线性插值', () => {
    expect(evalNode(['interpolate', ['linear'], ['zoom'], 0, 2, 10, 12], feature, 5)).toBe(7);
    expect(evalNode(['interpolate', ['linear'], ['zoom'], 0, '#000000', 10, '#ffffff'], feature, 5)).toBe('rgba(128, 128, 128, 1)');
  });

  it('StyleRuleFn 按要素动态返回样式', () => {
    const resolved = styleResolver.resolve(
      (f) => ({ type: 'circle', circleColor: f?.properties?.level === 'high' ? '#dc2626' : '#2563eb' }),
      feature,
      8,
    );
    expect(resolved.circleColor).toBe('#dc2626');
  });
});

describe('LayerStyleSpec → OL Style 映射', () => {
  it('线样式生成正确描边颜色与宽度', () => {
    const styles = toOlStyles(styleResolver.resolve({ type: 'line', lineColor: '#dc2626', lineWidth: 3 }));
    expect(styles).toHaveLength(1);
    expect(styles[0].getStroke()?.getWidth()).toBe(3);
    expect(styles[0].getStroke()?.getColor()).toContain('220,38,38');
  });

  it('面样式含填充与描边', () => {
    const styles = toOlStyles(styleResolver.resolve({
      type: 'fill', fillColor: '#0d948866', fillOutlineColor: '#0d9488',
    }));
    expect(styles[0].getFill()).toBeDefined();
    expect(styles[0].getStroke()).toBeDefined();
  });

  it('visibility=none 时不生成样式', () => {
    expect(toOlStyles({ type: 'circle', visibility: 'none' })).toHaveLength(0);
  });
});
