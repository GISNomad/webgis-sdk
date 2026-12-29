/**
 * Cesium 混合模式后处理着色器（W3C Compositing and Blending Level 1 等价公式）
 *
 * 与 OpenLayers 的 CSS mix-blend-mode 保持同一套 16 种模式语义；
 * 在 WebGL 后处理阶段合成底图场景 colorTexture 与独立渲染的图层纹理 uOverlay。
 * 纯函数与 GLSL 生成逻辑零引擎依赖，可直接单测。
 */

import type { LayerBlendMode } from '../../types';

export const LAYER_BLEND_MODES: readonly LayerBlendMode[] = [
  'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten',
  'color-dodge', 'color-burn', 'hard-light', 'soft-light',
  'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity',
];

export function isLayerBlendMode(value: unknown): value is LayerBlendMode {
  return typeof value === 'string' && (LAYER_BLEND_MODES as readonly string[]).includes(value);
}

type Rgb = [number, number, number];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const isZero = (v: number): boolean => Math.abs(v) < 1e-9;

function lum(c: Rgb): number {
  return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
}

function clipColor(c: Rgb): Rgb {
  const l = lum(c);
  const min = Math.min(...c);
  const max = Math.max(...c);
  if (min < 0) return c.map((v) => l + ((v - l) * l) / (l - min)) as Rgb;
  if (max > 1) return c.map((v) => l + ((v - l) * (1 - l)) / (max - l)) as Rgb;
  return c;
}

function setLum(c: Rgb, l: number): Rgb {
  const d = l - lum(c);
  return clipColor(c.map((v) => v + d) as Rgb);
}

function sat(c: Rgb): number {
  return Math.max(...c) - Math.min(...c);
}

function setSat(c: Rgb, s: number): Rgb {
  const min = Math.min(...c);
  const max = Math.max(...c);
  const span = max - min;
  if (isZero(span)) return [0, 0, 0];
  return c.map((v) => ((v - min) * s) / span) as Rgb;
}

/** W3C B(Cb, Cs) 可分离混合函数（输入 0~1） */
export function blendChannel(b: number, s: number, mode: LayerBlendMode): number {
  switch (mode) {
    case 'normal': return s;
    case 'multiply': return b * s;
    case 'screen': return 1 - (1 - b) * (1 - s);
    case 'overlay': return b <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
    case 'darken': return Math.min(b, s);
    case 'lighten': return Math.max(b, s);
    case 'color-dodge': return isZero(s) ? 0 : isZero(1 - b) ? 1 : Math.min(1, b / (1 - s));
    case 'color-burn': return isZero(1 - s) ? 0 : isZero(b) ? 1 : 1 - Math.min(1, (1 - b) / s);
    case 'hard-light': return s <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
    case 'soft-light': {
      if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b);
      const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
      return b + (2 * s - 1) * (d - b);
    }
    case 'difference': return Math.abs(b - s);
    case 'exclusion': return b + s - 2 * b * s;
    default: return s; // 非可分离模式单独处理
  }
}

/** W3C 非可分离混合函数（hue / saturation / color / luminosity） */
export function blendNonSeparable(backdrop: Rgb, source: Rgb, mode: LayerBlendMode): Rgb {
  if (mode === 'hue') return setLum(setSat(source, sat(backdrop)), lum(backdrop));
  if (mode === 'saturation') return setLum(setSat(backdrop, sat(source)), lum(backdrop));
  if (mode === 'color') return setLum(source, lum(backdrop));
  if (mode === 'luminosity') return setLum(backdrop, lum(source));
  return source;
}

/** CPU 参考实现：等价于着色器的 CSS 合成结果，用于单测校验 */
export function blendRgba(
  backdrop: [number, number, number, number],
  source: [number, number, number, number],
  mode: LayerBlendMode,
): [number, number, number, number] {
  const [br, bg, bb, ba] = backdrop.map(clamp01) as [number, number, number, number];
  const [sr, sg, sb, sa] = source.map(clamp01) as [number, number, number, number];
  const b: Rgb = [br, bg, bb];
  const s: Rgb = [sr, sg, sb];
  const blended: Rgb = isLayerBlendMode(mode) && ['hue', 'saturation', 'color', 'luminosity'].includes(mode)
    ? blendNonSeparable(b, s, mode)
    : [
      blendChannel(br, sr, mode),
      blendChannel(bg, sg, mode),
      blendChannel(bb, sb, mode),
    ];
  // W3C source-over: Co = (1 - αs)αb Cb + (1 - αb)αs Cs + αs αb B(Cb,Cs)
  const outA = sa + ba * (1 - sa);
  if (isZero(outA)) return [0, 0, 0, 0];
  const out = [0, 1, 2].map((i) => (
    (1 - sa) * ba * b[i] + (1 - ba) * sa * s[i] + sa * ba * blended[i]
  ) / outA);
  return [clamp01(out[0]), clamp01(out[1]), clamp01(out[2]), outA];
}

const GLSL_COMMON = `
uniform sampler2D colorTexture;
uniform sampler2D uOverlay;
uniform float uOpacity;
IN_VEC2

const float EPS = 1e-5;

float lum(vec3 c) { return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; }

vec3 clipColor(vec3 c) {
  float l = lum(c);
  float mn = min(c.r, min(c.g, c.b));
  float mx = max(c.r, max(c.g, c.b));
  if (mn < 0.0) return l + ((c - l) * l) / max(EPS, l - mn);
  if (mx > 1.0) return l + ((c - l) * (1.0 - l)) / max(EPS, mx - l);
  return c;
}

vec3 setLum(vec3 c, float l) { return clipColor(c + (l - lum(c))); }

vec3 setSat(vec3 c, float s) {
  float mn = min(c.r, min(c.g, c.b));
  float mx = max(c.r, max(c.g, c.b));
  float span = mx - mn;
  if (span < EPS) return vec3(0.0);
  return (c - mn) * s / span;
}

float blendChannel(float b, float s) {
  return BLEND_BODY
}

vec3 blendColors(vec3 b, vec3 s) {
  return BLEND_SEPARABLE
}

void main() {
  vec4 backdrop = SAMPLE(colorTexture, v_textureCoordinates);
  vec4 top = SAMPLE(uOverlay, v_textureCoordinates);
  top.a = clamp(top.a * uOpacity, 0.0, 1.0);
  if (top.a < 0.001) {
    FRAG_OUT = backdrop;
    return;
  }
  float ba = backdrop.a;
  float sa = top.a;
  float outA = sa + ba * (1.0 - sa);
  vec3 blended = blendColors(backdrop.rgb, top.rgb);
  vec3 outRgb = ((1.0 - sa) * ba * backdrop.rgb + (1.0 - ba) * sa * top.rgb + sa * ba * blended) / max(EPS, outA);
  FRAG_OUT = vec4(clamp(outRgb, 0.0, 1.0), clamp(outA, 0.0, 1.0));
}
`;

const SEPARABLE_BODIES: Record<string, string> = {
  normal: 's;',
  multiply: 'b * s;',
  screen: '1.0 - (1.0 - b) * (1.0 - s);',
  overlay: 'b <= 0.5 ? 2.0 * b * s : 1.0 - 2.0 * (1.0 - b) * (1.0 - s);',
  darken: 'min(b, s);',
  lighten: 'max(b, s);',
  'color-dodge': 's < EPS ? 0.0 : (b > 1.0 - EPS ? 1.0 : min(1.0, b / max(EPS, 1.0 - s)));',
  'color-burn': 's > 1.0 - EPS ? 0.0 : (b < EPS ? 1.0 : 1.0 - min(1.0, (1.0 - b) / max(EPS, s)));',
  'hard-light': 's <= 0.5 ? 2.0 * b * s : 1.0 - 2.0 * (1.0 - b) * (1.0 - s);',
  'soft-light': `
    if (s <= 0.5) return b - (1.0 - 2.0 * s) * b * (1.0 - b);
    float d = b <= 0.25 ? ((16.0 * b - 12.0) * b + 4.0) * b : sqrt(b);
    return b + (2.0 * s - 1.0) * (d - b);`,
  difference: 'abs(b - s);',
  exclusion: 'b + s - 2.0 * b * s;',
};

const NON_SEPARABLE_BODIES: Record<string, string> = {
  hue: 'return setLum(setSat(s, max(max(b.r, b.g), b.b) - min(min(b.r, b.g), b.b)), lum(b));',
  saturation: 'return setLum(setSat(b, max(max(s.r, s.g), s.b) - min(min(s.r, s.g), s.b)), lum(b));',
  color: 'return setLum(s, lum(b));',
  luminosity: 'return setLum(b, lum(s));',
};

/**
 * 生成指定混合模式的 Cesium PostProcessStage 片元着色器。
 * Cesium 1.148 使用 GLSL ES 3.00（in / texture / out_FragColor），
 * 旧版本可传 glslVersion='100' 生成 varying / texture2D / gl_FragColor。
 */
export function buildBlendFragmentShader(mode: LayerBlendMode, glslVersion: '300' | '100' = '300'): string {
  if (!isLayerBlendMode(mode)) throw new Error(`不支持的混合模式：${mode}`);
  const header = glslVersion === '300'
    ? { IN_VEC2: 'in vec2 v_textureCoordinates;', SAMPLE: 'texture', FRAG_OUT: 'out_FragColor' }
    : { IN_VEC2: 'varying vec2 v_textureCoordinates;', SAMPLE: 'texture2D', FRAG_OUT: 'gl_FragColor' };
  const source = GLSL_COMMON
    .replace('IN_VEC2', header.IN_VEC2)
    .split('SAMPLE(').join(`${header.SAMPLE}(`)
    .split('FRAG_OUT').join(header.FRAG_OUT);
  if (NON_SEPARABLE_BODIES[mode]) {
    return source
      .replace('float blendChannel(float b, float s) {\n  return BLEND_BODY\n}', 'float blendChannel(float b, float s) { return s; }')
      .replace('return BLEND_SEPARABLE', NON_SEPARABLE_BODIES[mode]);
  }
  const body = SEPARABLE_BODIES[mode];
  return source
    .replace('  return BLEND_BODY', body.startsWith('if (') || body.includes('return') ? body : `  return ${body}`)
    .replace('return BLEND_SEPARABLE', 'return vec3(blendChannel(b.r, s.r), blendChannel(b.g, s.g), blendChannel(b.b, s.b));');
}
