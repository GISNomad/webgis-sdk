/**
 * Globe 自定义 WebGL 层与球体缩放换算。
 *
 * 对齐 MapLibre 官方案例：
 * - add-a-simple-custom-layer-on-a-globe（shaderData.variantName 自适应 globe/mercator 的 projectTile）
 * - add-a-custom-layer-with-tiles-to-a-globe（createTileMesh 细分瓦片网格 + getProjectionData）
 * - zoom-and-planet-size-relation-on-globe（getZoomAdjustment 抵消高纬度球体放大）
 */

import * as maplibregl from 'maplibre-gl';
import { whenStyleReady } from './maplibre-utils';

type MLMap = maplibregl.Map;

interface ShaderDescription {
  variantName: string;
  vertexShaderPrelude: string;
  define: string;
}

interface ProjectionDataLike {
  fallbackMatrix: number[] | Float32Array;
  mainMatrix: number[] | Float32Array;
  tileMercatorCoords: [number, number, number, number];
  clippingPlane: [number, number, number, number];
  projectionTransition: number;
}

interface CustomRenderArgs {
  shaderData: ShaderDescription;
  defaultProjectionData: ProjectionDataLike;
  getProjectionData: (params: { tileID: unknown; applyGlobeMatrix: boolean }) => ProjectionDataLike;
}

function compileProgram(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string): WebGLProgram {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vs || !fs) throw new Error('无法创建 WebGL Shader');
  gl.shaderSource(vs, vertexSource);
  gl.compileShader(vs);
  gl.shaderSource(fs, fragmentSource);
  gl.compileShader(fs);
  const program = gl.createProgram();
  if (!program) throw new Error('无法创建 WebGL Program');
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return program;
}

function setProjectionUniforms(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  data: ProjectionDataLike,
): void {
  gl.uniformMatrix4fv(gl.getUniformLocation(program, 'u_projection_fallback_matrix'), false, data.fallbackMatrix as never);
  gl.uniformMatrix4fv(gl.getUniformLocation(program, 'u_projection_matrix'), false, data.mainMatrix as never);
  gl.uniform4f(gl.getUniformLocation(program, 'u_projection_tile_mercator_coords'), ...data.tileMercatorCoords);
  gl.uniform4f(gl.getUniformLocation(program, 'u_projection_clipping_plane'), ...data.clippingPlane);
  gl.uniform1f(gl.getUniformLocation(program, 'u_projection_transition'), data.projectionTransition);
}

export interface MapLibreGlobeSimpleLayerOptions {
  id?: string;
  /** 三个顶点经纬度，默认赫尔辛基 / 基辅 / 柏林 */
  vertices?: [[number, number], [number, number], [number, number]];
  /** RGBA 颜色，默认半透明品红 */
  color?: [number, number, number, number];
  beforeId?: string;
}

/** Globe（及墨卡托自适应）自定义三角形 WebGL 层 */
export function addGlobeSimpleCustomLayer(
  map: MLMap,
  opts: MapLibreGlobeSimpleLayerOptions = {},
): { id: string; remove(): void } {
  const id = opts.id ?? 'wgs-globe-simple';
  const verts = opts.vertices ?? [[25.004, 60.239], [30.498, 50.541], [13.403, 52.562]];
  const [r, g, b, a] = opts.color ?? [1, 0, 1, 0.75];
  const programs = new Map<string, WebGLProgram>();

  const layer: maplibregl.CustomLayerInterface = {
    id,
    type: 'custom',
    onAdd(_map, gl) {
      const gl2 = gl as WebGL2RenderingContext;
      const coords = verts.map(([lng, lat]) => maplibregl.MercatorCoordinate.fromLngLat({ lng, lat }));
      this.buffer = gl2.createBuffer();
      gl2.bindBuffer(gl2.ARRAY_BUFFER, this.buffer);
      gl2.bufferData(gl2.ARRAY_BUFFER, new Float32Array(coords.flatMap((c) => [c.x, c.y])), gl2.STATIC_DRAW);
    },
    render(gl, args) {
      const gl2 = gl as WebGL2RenderingContext;
      const data = args as unknown as CustomRenderArgs;
      const desc = data.shaderData;
      let program = programs.get(desc.variantName);
      if (!program) {
        const vertexSource = `#version 300 es
${desc.vertexShaderPrelude}
${desc.define}
in vec2 a_pos;
void main() { gl_Position = projectTile(a_pos); }`;
        const fragmentSource = `#version 300 es
out highp vec4 fragColor;
void main() { fragColor = vec4(${r}, ${g}, ${b}, ${a}); }`;
        program = compileProgram(gl2, vertexSource, fragmentSource);
        programs.set(desc.variantName, program);
      }
      gl2.useProgram(program);
      setProjectionUniforms(gl2, program, data.defaultProjectionData);
      gl2.bindBuffer(gl2.ARRAY_BUFFER, this.buffer as WebGLBuffer);
      const loc = gl2.getAttribLocation(program, 'a_pos');
      gl2.enableVertexAttribArray(loc);
      gl2.vertexAttribPointer(loc, 2, gl2.FLOAT, false, 0, 0);
      gl2.enable(gl2.BLEND);
      gl2.blendFunc(gl2.SRC_ALPHA, gl2.ONE_MINUS_SRC_ALPHA);
      gl2.drawArrays(gl2.TRIANGLE_STRIP, 0, 3);
    },
    onRemove(_map, gl) {
      const gl2 = gl as WebGL2RenderingContext;
      if (this.buffer) gl2.deleteBuffer(this.buffer as WebGLBuffer);
      for (const p of programs.values()) gl2.deleteProgram(p);
      programs.clear();
    },
  } as maplibregl.CustomLayerInterface & { buffer?: WebGLBuffer };

  whenStyleReady(map, () => {
    if (map.getLayer(id)) map.removeLayer(id);
    map.addLayer(layer, opts.beforeId && map.getLayer(opts.beforeId) ? opts.beforeId : undefined);
  });
  return { id, remove: () => { if (map.getLayer(id)) map.removeLayer(id); } };
}

const EXTENT = 8192;
const TILE_UNIFORMS = [
  'u_matrix',
  'u_projection_fallback_matrix',
  'u_projection_matrix',
  'u_projection_clipping_plane',
  'u_projection_transition',
  'u_projection_tile_mercator_coords',
];

function generateTileList(list: Array<{ x: number; y: number; z: number; wrap: number }>, cur: {
  x: number; y: number; z: number; wrap: number;
}): void {
  list.push(cur);
  const subdivide = cur.z < 2 || (cur.x === cur.y && cur.z < 3) || (cur.x === 0 && cur.y === 0 && cur.z < 7);
  if (subdivide) {
    for (let x = 0; x < 2; x++) {
      for (let y = 0; y < 2; y++) {
        generateTileList(list, { x: cur.x * 2 + x, y: cur.y * 2 + y, z: cur.z + 1, wrap: cur.wrap });
      }
    }
  }
}

export interface MapLibreGlobeTileMeshOptions {
  id?: string;
  /** 覆盖的 wrap 范围，默认 [-1, 1] */
  wraps?: number[];
  /** 网格透明度，默认 0.5 */
  alpha?: number;
  beforeId?: string;
}

/** Globe 自定义瓦片网格层：使用 createTileMesh 细分瓦片，使平面着色器在球面上弯曲 */
export function addGlobeTileMeshCustomLayer(
  map: MLMap,
  opts: MapLibreGlobeTileMeshOptions = {},
): { id: string; remove(): void } {
  const id = opts.id ?? 'wgs-globe-tiles';
  const alpha = opts.alpha ?? 0.5;
  const tiles: Array<{ x: number; y: number; z: number; wrap: number }> = [];
  for (const wrap of opts.wraps ?? [-1, 0, 1]) generateTileList(tiles, { x: 0, y: 0, z: 0, wrap });
  const programs = new Map<string, { program: WebGLProgram; locations: Record<string, WebGLUniformLocation | null> }>();
  const meshes = new Map<string, { vbo: WebGLBuffer; ibo: WebGLBuffer; indexCount: number }>();

  const layer: maplibregl.CustomLayerInterface = {
    id,
    type: 'custom',
    render(gl, args) {
      const gl2 = gl as WebGL2RenderingContext;
      const data = args as unknown as CustomRenderArgs;
      const desc = data.shaderData;
      let compiled = programs.get(desc.variantName);
      if (!compiled) {
        const vertexSource = `#version 300 es
${desc.vertexShaderPrelude}
${desc.define}
in vec2 a_pos;
out mediump vec2 v_pos;
void main() {
  gl_Position = projectTile(a_pos);
  v_pos = a_pos / float(${EXTENT});
}`;
        const fragmentSource = `#version 300 es
precision mediump float;
in vec2 v_pos;
out highp vec4 fragColor;
void main() { fragColor = vec4(v_pos, 0.0, 1.0) * ${alpha}; }`;
        const program = compileProgram(gl2, vertexSource, fragmentSource);
        const locations: Record<string, WebGLUniformLocation | null> = {};
        for (const name of TILE_UNIFORMS) locations[name] = gl2.getUniformLocation(program, name);
        compiled = { program, locations };
        programs.set(desc.variantName, compiled);
      }
      const aPos = gl2.getAttribLocation(compiled.program, 'a_pos');
      gl2.disable(gl2.DEPTH_TEST);
      gl2.disable(gl2.STENCIL_TEST);
      gl2.disable(gl2.CULL_FACE);
      gl2.enable(gl2.BLEND);
      gl2.blendFunc(gl2.SRC_ALPHA, gl2.ONE_MINUS_SRC_ALPHA);
      gl2.useProgram(compiled.program);
      const isGlobe = desc.variantName === 'globe';
      for (const tile of tiles) {
        if (isGlobe && tile.wrap !== 0) continue;
        const projectionData = data.getProjectionData({
          tileID: { wrap: tile.wrap, canonical: { x: tile.x, y: tile.y, z: tile.z } },
          applyGlobeMatrix: true,
        });
        gl2.uniform4f(compiled.locations['u_projection_clipping_plane'], ...projectionData.clippingPlane);
        gl2.uniform1f(compiled.locations['u_projection_transition'], projectionData.projectionTransition);
        gl2.uniform4f(compiled.locations['u_projection_tile_mercator_coords'], ...projectionData.tileMercatorCoords);
        gl2.uniformMatrix4fv(compiled.locations['u_projection_matrix'], false, projectionData.mainMatrix as never);
        gl2.uniformMatrix4fv(compiled.locations['u_projection_fallback_matrix'], false, projectionData.fallbackMatrix as never);
        const granularity = (map as unknown as {
          style?: { projection?: { subdivisionGranularity?: { tile?: { getGranularityForZoomLevel(z: number): number } } } };
        }).style?.projection?.subdivisionGranularity?.tile?.getGranularityForZoomLevel(tile.z) ?? 5;
        const north = tile.y === 0;
        const south = tile.y === (1 << tile.z) - 1;
        const key = `${granularity}_${north}_${south}`;
        let mesh = meshes.get(key);
        if (!mesh) {
          const buf = maplibregl.createTileMesh({
            granularity,
            generateBorders: false,
            extendToNorthPole: north,
            extendToSouthPole: south,
          }, '16bit');
          const vbo = gl2.createBuffer();
          const ibo = gl2.createBuffer();
          if (!vbo || !ibo) continue;
          gl2.bindBuffer(gl2.ARRAY_BUFFER, vbo);
          gl2.bufferData(gl2.ARRAY_BUFFER, buf.vertices, gl2.STATIC_DRAW);
          gl2.bindBuffer(gl2.ELEMENT_ARRAY_BUFFER, ibo);
          gl2.bufferData(gl2.ELEMENT_ARRAY_BUFFER, buf.indices, gl2.STATIC_DRAW);
          mesh = { vbo, ibo, indexCount: buf.indices.byteLength / 2 };
          meshes.set(key, mesh);
        }
        gl2.bindBuffer(gl2.ARRAY_BUFFER, mesh.vbo);
        gl2.bindBuffer(gl2.ELEMENT_ARRAY_BUFFER, mesh.ibo);
        gl2.enableVertexAttribArray(aPos);
        gl2.vertexAttribPointer(aPos, 2, gl2.SHORT, false, 0, 0);
        gl2.drawElements(gl2.TRIANGLES, mesh.indexCount, gl2.UNSIGNED_SHORT, 0);
      }
    },
    onRemove(_map, gl) {
      const gl2 = gl as WebGL2RenderingContext;
      for (const m of meshes.values()) { gl2.deleteBuffer(m.vbo); gl2.deleteBuffer(m.ibo); }
      for (const p of programs.values()) gl2.deleteProgram(p.program);
      meshes.clear();
      programs.clear();
    },
  };

  whenStyleReady(map, () => {
    if (map.getLayer(id)) map.removeLayer(id);
    map.addLayer(layer, opts.beforeId && map.getLayer(opts.beforeId) ? opts.beforeId : undefined);
  });
  return { id, remove: () => { if (map.getLayer(id)) map.removeLayer(id); } };
}

/** 抵消球体在高纬度自动放大的缩放补偿量：oldLat -> newLat 时 zoom 应增加的数值 */
export function getGlobeZoomAdjustment(oldLatitude: number, newLatitude: number): number {
  const rad = Math.PI / 180;
  return Math.log2(Math.cos(newLatitude * rad) / Math.cos(oldLatitude * rad));
}

export interface MapLibreGlobeConsistentFlyOptions {
  center: [number, number];
  /** 期望的球面视觉缩放变化量，默认 0（保持星球视觉大小不变） */
  zoomDelta?: number;
  duration?: number;
}

/** 球体下改变纬度时保持星球视觉大小一致的 flyTo */
export function flyToGlobeWithConsistentSize(map: MLMap, opts: MapLibreGlobeConsistentFlyOptions): void {
  const adjustment = getGlobeZoomAdjustment(map.getCenter().lat, opts.center[1]);
  map.flyTo({
    center: opts.center,
    zoom: map.getZoom() + (opts.zoomDelta ?? 0) + adjustment,
    duration: opts.duration ?? 1500,
    essential: true,
  });
}
