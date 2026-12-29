import { describe, expect, it } from 'vitest';
import {
  LAYER_BLEND_MODES, blendChannel, blendRgba, buildBlendFragmentShader,
  isLayerBlendMode,
} from '../src/engines/cesium/cesium-blend-shader';
import { solveAffineTransform } from '../src/engines/cesium/cesium-blend';

describe('Cesium 混合模式后处理着色器', () => {
  it('16 种模式均生成完整 GLSL 且无占位符残留', () => {
    expect(LAYER_BLEND_MODES).toHaveLength(16);
    for (const mode of LAYER_BLEND_MODES) {
      expect(isLayerBlendMode(mode)).toBe(true);
      const glsl = buildBlendFragmentShader(mode);
      expect(glsl).toContain('uniform sampler2D colorTexture;');
      expect(glsl).toContain('uniform sampler2D uOverlay;');
      expect(glsl).toContain('in vec2 v_textureCoordinates;');
      expect(glsl).toContain('texture(colorTexture, v_textureCoordinates)');
      expect(glsl).toContain('out_FragColor');
      expect(glsl).not.toContain('BLEND_');
      expect((glsl.match(/\{/g) ?? []).length).toBe((glsl.match(/\}/g) ?? []).length);
      const legacy = buildBlendFragmentShader(mode, '100');
      expect(legacy).toContain('varying vec2 v_textureCoordinates;');
      expect(legacy).toContain('texture2D(colorTexture, v_textureCoordinates)');
      expect(legacy).toContain('gl_FragColor');
    }
    expect(() => buildBlendFragmentShader('unknown' as never)).toThrow();
  });

  it('可分离混合公式与 W3C 规范一致', () => {
    expect(blendChannel(0.5, 0.5, 'multiply')).toBeCloseTo(0.25);
    expect(blendChannel(0.5, 0.5, 'screen')).toBeCloseTo(0.75);
    expect(blendChannel(0.5, 0.5, 'overlay')).toBeCloseTo(0.5);
    expect(blendChannel(0.2, 0.8, 'darken')).toBeCloseTo(0.2);
    expect(blendChannel(0.2, 0.8, 'lighten')).toBeCloseTo(0.8);
    expect(blendChannel(0.5, 0.5, 'color-dodge')).toBeCloseTo(1);
    expect(blendChannel(0.5, 0.5, 'color-burn')).toBeCloseTo(0);
    expect(blendChannel(0.4, 0.7, 'hard-light')).toBeCloseTo(1 - 2 * 0.6 * 0.3);
    expect(blendChannel(0.5, 0.5, 'difference')).toBeCloseTo(0);
    expect(blendChannel(0.5, 0.5, 'exclusion')).toBeCloseTo(0.5);
    expect(blendChannel(0.5, 0.3, 'soft-light')).toBeGreaterThan(0);
    expect(blendChannel(0.5, 0.3, 'soft-light')).toBeLessThan(0.5);
  });

  it('source-over 合成按图层透明度正确衰减', () => {
    const backdrop: [number, number, number, number] = [0.8, 0.4, 0.2, 1];
    const source: [number, number, number, number] = [0.2, 0.6, 0.8, 0];
    expect(blendRgba(backdrop, source, 'difference')).toEqual(backdrop);
    const half = blendRgba(backdrop, [0.2, 0.6, 0.8, 0.5], 'multiply');
    expect(half[0]).toBeCloseTo(0.5 * 0.8 + 0.5 * (0.8 * 0.2));
    expect(half[3]).toBeCloseTo(1);
  });

  it('非可分离模式保持目标亮度或色度语义', () => {
    const backdrop: [number, number, number, number] = [0.6, 0.3, 0.1, 1];
    const source: [number, number, number, number] = [0.2, 0.8, 0.4, 1];
    const color = blendRgba(backdrop, source, 'color');
    expect(0.3 * color[0] + 0.59 * color[1] + 0.11 * color[2])
      .toBeCloseTo(0.3 * backdrop[0] + 0.59 * backdrop[1] + 0.11 * backdrop[2], 5);
    const luminosity = blendRgba(backdrop, source, 'luminosity');
    expect(0.3 * luminosity[0] + 0.59 * luminosity[1] + 0.11 * luminosity[2])
      .toBeCloseTo(0.3 * source[0] + 0.59 * source[1] + 0.11 * source[2], 5);
  });
});

describe('Cesium 混合瓦片仿射贴图', () => {
  it('仿射矩阵将三个源顶点精确映射到目标顶点（含平移与旋转）', () => {
    const src: [[number, number], [number, number], [number, number]] = [[0, 0], [64, 0], [64, 64]];
    const dst: [[number, number], [number, number], [number, number]] = [[251, 194], [367, 194], [367, 309]];
    const m = solveAffineTransform(src, dst);
    expect(m).not.toBeNull();
    const [a, b, c, d, e, f] = m!;
    const map = ([x, y]: [number, number]): [number, number] => [a * x + c * y + e, b * x + d * y + f];
    src.forEach((p, i) => {
      const [x, y] = map(p);
      expect(x).toBeCloseTo(dst[i][0], 6);
      expect(y).toBeCloseTo(dst[i][1], 6);
    });
    expect(e).toBeCloseTo(251, 6);
    expect(f).toBeCloseTo(194, 6);
  });

  it('退化三角形返回 null', () => {
    expect(solveAffineTransform([[0, 0], [1, 1], [2, 2]], [[0, 0], [10, 10], [20, 20]])).toBeNull();
  });
});
