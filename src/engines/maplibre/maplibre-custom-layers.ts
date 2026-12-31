/**
 * 原生 Custom Style Layer / 贴地自定义层。
 *
 * 对齐 MapLibre 官方案例：
 * - add-a-custom-style-layer：WebGL2 着色器 + MercatorCoordinate + defaultProjectionData.mainMatrix
 * - add-custom-layers-that-follow-the-terrain：renderToTerrainTile 贴地网格 + renderTerrainHeightMap 高程立点
 *
 * 兼容说明：renderToTerrainTile / renderTerrainHeightMap 为 MapLibre 6 新增接口；
 * 在 MapLibre 5 下自动降级为基于 map.queryTerrainElevation 的 CPU 高程采样，保证真实页面可见。
 */

import * as maplibregl from 'maplibre-gl';
import type { Bounds, LngLat } from '../../types';

type GL = WebGLRenderingContext | WebGL2RenderingContext;

/** MapLibre 6 贴地瓦片渲染入参 */
export type MapLibreTerrainRenderInput = Parameters<NonNullable<maplibregl.CustomLayerInterface['renderToTerrainTile']>>[1];

/** MapLibre 6 地形高程贴图目标 */
export type MapLibreTerrainHeightMapTarget = Parameters<
  NonNullable<Parameters<NonNullable<maplibregl.CustomLayerInterface['prerender']>>[1]['renderTerrainHeightMap']>
>[0];

/** 支持地形贴地钩子的 CustomLayerInterface（MapLibre 6 原生） */
export type MapLibreTerrainCustomLayer = maplibregl.CustomLayerInterface;

export interface GlPolygonCustomLayerOptions {
  id?: string;
  /** 三角形或凸多边形顶点（经纬度），默认京津冀三角 */
  vertices?: LngLat[];
  /** RGBA 归一化颜色，默认半透明红色 */
  color?: [number, number, number, number];
}

export interface TerrainDrapeCustomLayerOptions {
  id?: string;
  /** 经纬度网格间距（度），默认 0.01 */
  spacingDeg?: number;
  /** 网格颜色，默认红色 */
  color?: [number, number, number, number];
  /** MapLibre 5 降级渲染的地理范围 [west, south, east, north] */
  bounds?: Bounds;
  /** MapLibre 5 降级线段密度（每度数，默认 20） */
  fallbackDensity?: number;
}

export interface TerrainPointsCustomLayerOptions {
  id?: string;
  /** 点阵范围 [west, south, east, north] */
  bounds?: Bounds;
  /** 列数，默认 15 */
  cols?: number;
  /** 行数，默认 12 */
  rows?: number;
  /** 点颜色，默认蓝色 */
  color?: [number, number, number, number];
  /** 点直径（px），默认 12 */
  pointSize?: number;
}

function compileProgram(gl: GL, vertexSource: string, fragmentSource: string): WebGLProgram {
  const gl2 = gl as WebGL2RenderingContext;
  const program = gl.createProgram();
  if (!program) throw new Error('WebGL program 创建失败');
  const sources: Array<[number, string]> = [
    [gl.VERTEX_SHADER, `#version 300 es\nprecision highp float;\n${vertexSource}`],
    [gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float;\n${fragmentSource}`],
  ];
  for (const [type, source] of sources) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('WebGL shader 创建失败');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Custom Style Layer 着色器编译失败：${gl.getShaderInfoLog(shader)}`);
    }
    gl.attachShader(program, shader);
    gl2.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Custom Style Layer 程序链接失败：${gl.getProgramInfoLog(program)}`);
  }
  return program;
}

/** 原生 WebGL2 自定义样式层：与 MapLibre 共享 GL 上下文和相机矩阵 */
export function createGlPolygonCustomLayer(opts: GlPolygonCustomLayerOptions = {}): maplibregl.CustomLayerInterface {
  const id = opts.id ?? 'wgs-custom-webgl';
  const vertices = opts.vertices ?? [[116.397, 39.908], [117.200, 39.134], [114.515, 38.042]];
  const color = opts.color ?? [1, 0, 0, 0.5];
  return {
    id,
    type: 'custom',
    renderingMode: '2d',
    onAdd(_map, gl) {
      const prog = compileProgram(gl, `
        uniform mat4 u_matrix;
        in vec2 a_pos;
        void main() { gl_Position = u_matrix * vec4(a_pos, 0.0, 1.0); }
      `, `
        uniform vec4 u_color;
        out vec4 fragColor;
        void main() { fragColor = u_color; }
      `);
      const coords = vertices.flatMap((ll) => {
        const m = maplibregl.MercatorCoordinate.fromLngLat(ll);
        return [m.x, m.y];
      });
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(coords), gl.STATIC_DRAW);
      Object.assign(this, { prog, buffer, aPos: gl.getAttribLocation(prog, 'a_pos'), count: vertices.length });
    },
    render(gl, args) {
      const state = this as unknown as { prog: WebGLProgram; buffer: WebGLBuffer; aPos: number; count: number };
      gl.useProgram(state.prog);
      gl.uniformMatrix4fv(gl.getUniformLocation(state.prog, 'u_matrix'), false, args.defaultProjectionData.mainMatrix);
      gl.uniform4fv(gl.getUniformLocation(state.prog, 'u_color'), color);
      gl.bindBuffer(gl.ARRAY_BUFFER, state.buffer);
      gl.enableVertexAttribArray(state.aPos);
      gl.vertexAttribPointer(state.aPos, 2, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, state.count);
    },
    onRemove(_map, gl) {
      const state = this as unknown as { prog?: WebGLProgram; buffer?: WebGLBuffer };
      if (state.buffer) gl.deleteBuffer(state.buffer);
      if (state.prog) gl.deleteProgram(state.prog);
    },
  };
}

/** 贴地网格自定义层：MapLibre 6 走 renderToTerrainTile，5 走高程采样降级 */
export function createTerrainDrapeCustomLayer(opts: TerrainDrapeCustomLayerOptions = {}): MapLibreTerrainCustomLayer {
  const id = opts.id ?? 'wgs-custom-terrain-grid';
  const spacing = opts.spacingDeg ?? 0.01;
  const color = opts.color ?? [0.85, 0.1, 0.1, 1];
  const bounds = opts.bounds ?? [116.2, 39.6, 116.6, 40.0];
  const density = opts.fallbackDensity ?? 20;
  return {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      const drapeProgram = compileProgram(gl, `
        uniform vec4 u_tile;
        out vec2 v_mercator;
        void main() {
          vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
          v_mercator = mix(u_tile.xw, u_tile.zy, corner);
          gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
        }
      `, `
        in vec2 v_mercator;
        uniform float u_spacing;
        uniform vec4 u_color;
        out vec4 fragColor;
        void main() {
          vec2 lngLat = vec2(v_mercator.x * 360.0 - 180.0, degrees(atan(sinh(3.14159265 * (1.0 - 2.0 * v_mercator.y)))));
          vec2 pixels = abs(fract(lngLat / u_spacing - 0.5) - 0.5) / fwidth(lngLat / u_spacing);
          float line = 1.0 - clamp(min(pixels.x, pixels.y) - 1.0, 0.0, 1.0);
          if (line == 0.0) discard;
          fragColor = vec4(u_color.rgb * line, u_color.a * line);
        }
      `);
      const fallbackProgram = compileProgram(gl, `
        uniform mat4 u_matrix;
        uniform float u_meterInMercator;
        in vec2 a_position;
        in float a_elevation;
        void main() {
          gl_Position = u_matrix * vec4(a_position, a_elevation * u_meterInMercator, 1.0);
        }
      `, `
        uniform vec4 u_color;
        out vec4 fragColor;
        void main() { fragColor = u_color; }
      `);
      const buffer = gl.createBuffer();
      Object.assign(this, { map, drapeProgram, fallbackProgram, buffer, count: 0, draped: false });
    },
    // MapLibre 6：直接绘制到每个地形瓦片，自动随地形起伏贴合
    renderToTerrainTile(gl, { tileID }) {
      const state = this as unknown as { drapeProgram: WebGLProgram; draped: boolean };
      state.draped = true;
      const tiles = 2 ** tileID.canonical.z;
      const x = tileID.canonical.x + (tileID.wrap ?? 0) * tiles;
      const y = tileID.canonical.y;
      const gl2 = gl as WebGL2RenderingContext;
      gl2.useProgram(state.drapeProgram);
      gl2.uniform4f(gl2.getUniformLocation(state.drapeProgram, 'u_tile'), x / tiles, y / tiles, (x + 1) / tiles, (y + 1) / tiles);
      gl2.uniform1f(gl2.getUniformLocation(state.drapeProgram, 'u_spacing'), spacing);
      gl2.uniform4fv(gl2.getUniformLocation(state.drapeProgram, 'u_color'), color);
      gl2.drawArrays(gl2.TRIANGLE_STRIP, 0, 4);
    },
    // MapLibre 5：没有 renderToTerrainTile，按 queryTerrainElevation 采样高程绘制线段网格
    render(gl, args) {
      const state = this as unknown as {
        map: maplibregl.Map; drapeProgram: WebGLProgram; fallbackProgram: WebGLProgram;
        buffer: WebGLBuffer; count: number; draped: boolean;
      };
      if (state.draped) return;
      const map = state.map;
      const meterInMercator = maplibregl.MercatorCoordinate.fromLngLat([bounds[0] + bounds[2] / 2, bounds[1] + bounds[3] / 2]).meterInMercatorCoordinateUnits();
      const positions: number[] = [];
      const pushSeg = (a: LngLat, b: LngLat): void => {
        const ma = maplibregl.MercatorCoordinate.fromLngLat(a);
        const mb = maplibregl.MercatorCoordinate.fromLngLat(b);
        const ea = map ? (map.queryTerrainElevation(a) ?? 0) : 0;
        const eb = map ? (map.queryTerrainElevation(b) ?? 0) : 0;
        positions.push(ma.x, ma.y, ea, mb.x, mb.y, eb);
      };
      const step = 1 / density;
      for (let lng = Math.ceil(bounds[0] / step) * step; lng <= bounds[2]; lng += step) {
        for (let lat = bounds[1]; lat < bounds[3]; lat += step * 0.5) {
          pushSeg([lng, lat], [lng, Math.min(bounds[3], lat + step * 0.5)]);
        }
      }
      for (let lat = Math.ceil(bounds[1] / step) * step; lat <= bounds[3]; lat += step) {
        for (let lng = bounds[0]; lng < bounds[2]; lng += step * 0.5) {
          pushSeg([lng, lat], [Math.min(bounds[2], lng + step * 0.5), lat]);
        }
      }
      state.count = positions.length / 3;
      gl.useProgram(state.fallbackProgram);
      gl.uniformMatrix4fv(gl.getUniformLocation(state.fallbackProgram, 'u_matrix'), false, args.defaultProjectionData.mainMatrix);
      gl.uniform1f(gl.getUniformLocation(state.fallbackProgram, 'u_meterInMercator'), meterInMercator);
      gl.uniform4fv(gl.getUniformLocation(state.fallbackProgram, 'u_color'), color);
      gl.bindBuffer(gl.ARRAY_BUFFER, state.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.DYNAMIC_DRAW);
      const posLoc = gl.getAttribLocation(state.fallbackProgram, 'a_position');
      const elevLoc = gl.getAttribLocation(state.fallbackProgram, 'a_elevation');
      gl.enableVertexAttribArray(posLoc);
      gl.enableVertexAttribArray(elevLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 12, 0);
      gl.vertexAttribPointer(elevLoc, 1, gl.FLOAT, false, 12, 8);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.LINES, 0, state.count);
    },
    onRemove(_map, gl) {
      const state = this as unknown as { drapeProgram?: WebGLProgram; fallbackProgram?: WebGLProgram; buffer?: WebGLBuffer };
      if (state.buffer) gl.deleteBuffer(state.buffer);
      if (state.drapeProgram) gl.deleteProgram(state.drapeProgram);
      if (state.fallbackProgram) gl.deleteProgram(state.fallbackProgram);
    },
  };
}

/** 地形高程立点自定义层：MapLibre 6 用高度图贴图抬升，5 用 queryTerrainElevation 抬升 */
export function createTerrainPointsCustomLayer(opts: TerrainPointsCustomLayerOptions = {}): MapLibreTerrainCustomLayer {
  const id = opts.id ?? 'wgs-custom-terrain-points';
  const bounds = opts.bounds ?? [116.2, 39.6, 116.6, 40.0];
  const cols = opts.cols ?? 15;
  const rows = opts.rows ?? 12;
  const color = opts.color ?? [0.1, 0.3, 0.9, 1];
  const pointSize = opts.pointSize ?? 12;
  const mercNW = maplibregl.MercatorCoordinate.fromLngLat([bounds[0], bounds[3]]);
  const mercSE = maplibregl.MercatorCoordinate.fromLngLat([bounds[2], bounds[1]]);
  const mercBounds: [number, number, number, number] = [mercNW.x, mercNW.y, mercSE.x, mercSE.y];
  const meterInMercator = maplibregl.MercatorCoordinate.fromLngLat([(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2])
    .meterInMercatorCoordinateUnits();
  return {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      const gl2 = gl as WebGL2RenderingContext;
      const prog = compileProgram(gl, `
        uniform mat4 u_matrix;
        uniform vec4 u_bounds;
        uniform float u_meterInMercator;
        uniform float u_pixelHeight;
        uniform float u_pointSize;
        uniform float u_useHeightMap;
        uniform sampler2D u_heightMap;
        in vec2 a_position;
        in float a_elevation;
        void main() {
          float elevation = a_elevation;
          if (u_useHeightMap > 0.5) {
            vec2 uv = (a_position - u_bounds.xy) / (u_bounds.zw - u_bounds.xy);
            elevation = texture(u_heightMap, vec2(uv.x, 1.0 - uv.y)).r;
          }
          gl_Position = u_matrix * vec4(a_position, elevation * u_meterInMercator, 1.0);
          gl_Position.y += u_pointSize * 0.5 * u_pixelHeight * gl_Position.w;
          gl_PointSize = u_pointSize;
        }
      `, `
        uniform vec4 u_color;
        out vec4 fragColor;
        void main() {
          if (length(gl_PointCoord - 0.5) > 0.5) discard;
          fragColor = u_color;
        }
      `);
      const positions: number[] = [];
      const lngLats: LngLat[] = [];
      for (let i = 0; i <= cols; i++) {
        for (let j = 0; j <= rows; j++) {
          const ll: LngLat = [bounds[0] + (i / cols) * (bounds[2] - bounds[0]), bounds[1] + (j / rows) * (bounds[3] - bounds[1])];
          const m = maplibregl.MercatorCoordinate.fromLngLat(ll);
          lngLats.push(ll);
          positions.push(m.x, m.y, 0);
        }
      }
      gl2.getExtension('EXT_color_buffer_float');
      const heightMap = gl2.createTexture();
      gl2.bindTexture(gl2.TEXTURE_2D, heightMap);
      gl2.texStorage2D(gl2.TEXTURE_2D, 1, gl2.RGBA32F, 512, 512);
      gl2.texParameteri(gl2.TEXTURE_2D, gl2.TEXTURE_MIN_FILTER, gl2.NEAREST);
      gl2.texParameteri(gl2.TEXTURE_2D, gl2.TEXTURE_MAG_FILTER, gl2.NEAREST);
      gl2.texParameteri(gl2.TEXTURE_2D, gl2.TEXTURE_WRAP_S, gl2.CLAMP_TO_EDGE);
      gl2.texParameteri(gl2.TEXTURE_2D, gl2.TEXTURE_WRAP_T, gl2.CLAMP_TO_EDGE);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.DYNAMIC_DRAW);
      Object.assign(this, { map, prog, buffer, heightMap, lngLats, count: lngLats.length, useHeightMap: 0 });
    },
    prerender(_gl, options) {
      const state = this as unknown as { heightMap: WebGLTexture; useHeightMap: number };
      if (typeof options.renderTerrainHeightMap !== 'function') {
        state.useHeightMap = 0;
        return;
      }
      state.useHeightMap = 1;
      options.renderTerrainHeightMap({ texture: state.heightMap, width: 512, height: 512, bounds: mercBounds });
    },
    render(gl, options) {
      const state = this as unknown as {
        map: maplibregl.Map; prog: WebGLProgram; buffer: WebGLBuffer; heightMap: WebGLTexture;
        lngLats: LngLat[]; count: number; useHeightMap: number;
      };
      const map = state.map;
      const vertices = new Float32Array(state.count * 3);
      if (!state.useHeightMap && map) {
        // MapLibre 5：CPU 采样地形高程写入 z 分量
        for (let i = 0; i < state.lngLats.length; i++) {
          const m = maplibregl.MercatorCoordinate.fromLngLat(state.lngLats[i]);
          vertices[i * 3] = m.x;
          vertices[i * 3 + 1] = m.y;
          vertices[i * 3 + 2] = map.queryTerrainElevation(state.lngLats[i]) ?? 0;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, state.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
      }
      gl.useProgram(state.prog);
      gl.uniformMatrix4fv(gl.getUniformLocation(state.prog, 'u_matrix'), false, options.defaultProjectionData.mainMatrix);
      gl.uniform4fv(gl.getUniformLocation(state.prog, 'u_bounds'), mercBounds);
      gl.uniform1f(gl.getUniformLocation(state.prog, 'u_meterInMercator'), meterInMercator);
      gl.uniform1f(gl.getUniformLocation(state.prog, 'u_pixelHeight'), 2 / gl.drawingBufferHeight);
      gl.uniform1f(gl.getUniformLocation(state.prog, 'u_pointSize'), pointSize);
      gl.uniform1f(gl.getUniformLocation(state.prog, 'u_useHeightMap'), state.useHeightMap);
      gl.uniform4fv(gl.getUniformLocation(state.prog, 'u_color'), color);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, state.heightMap);
      gl.uniform1i(gl.getUniformLocation(state.prog, 'u_heightMap'), 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, state.buffer);
      const posLoc = gl.getAttribLocation(state.prog, 'a_position');
      const elevLoc = gl.getAttribLocation(state.prog, 'a_elevation');
      gl.enableVertexAttribArray(posLoc);
      gl.enableVertexAttribArray(elevLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 12, 0);
      gl.vertexAttribPointer(elevLoc, 1, gl.FLOAT, false, 12, 8);
      gl.drawArrays(gl.POINTS, 0, state.count);
    },
    onRemove(_map, gl) {
      const state = this as unknown as { prog?: WebGLProgram; buffer?: WebGLBuffer; heightMap?: WebGLTexture };
      if (state.buffer) gl.deleteBuffer(state.buffer);
      if (state.heightMap) gl.deleteTexture(state.heightMap);
      if (state.prog) gl.deleteProgram(state.prog);
    },
  };
}
