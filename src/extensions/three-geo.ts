/**
 * 三维扩展 · Three.js 地理贴合渲染层
 * 通过 map 实例接入，不 import engines；场景原点取地图初始中心，
 * 本地坐标系为 ENU（东 +X、天 +Y、北 -Z，单位米），随地图视图实时同步相机。
 */

import * as THREE from 'three';
import { lonLatToMercator, mercatorToLonLat } from '../shared/web-mercator';

import { SdkError, type Bounds, type EventHandler, type LngLat } from '../types';
import { computeEnuCameraPose } from '../engines/cesium/cesium-overlay-core';
import { removeOverlayListener, type OverlayHost } from '../shared/overlay-host';
import type {
  ClippingPlaneOptions,
  InstancedMeshOptions,
  ParticleEffectType,
  ParticleOptions,
  PickedThreeObject,
  PointCloudOptions,
  PointCloudStyleOptions,
  PostProcessEffect,
  PostProcessOptions,
  ShaderMaterialOptions,
  ThreeModelOptions,
  ThreeObjectHandle,
  ThreePosition,
  ThreePrimitiveOptions,
  ThreeSceneHandle,
  ThreeSceneOptions,
  TubeFlowOptions,
} from '../types/three-ext';
import { parseJsonPoints, parseLas, parsePcd, parsePly, type ParsedPointCloud } from './three-parsers';
import { wktToGeoJson } from '../engines/ol/ol-analysis';

export interface ThreeGeoHost extends OverlayHost {}

interface ObjectEntry {
  id: string;
  kind: string;
  object: THREE.Object3D;
  mixer?: THREE.AnimationMixer;
  clips?: THREE.AnimationClip[];
  pointCloud?: ParsedPointCloud;
  animate?: (dt: number) => void;
}

let seq = 0;
const nextId = (prefix: string, id?: string) => id ?? `${prefix}-${++seq}`;
const METERS_PER_DEG = 111319.49;

function colorOf(value?: string, fallback: string | number = '#38bdf8'): THREE.Color {
  try { return new THREE.Color(value ?? fallback); } catch { return new THREE.Color(fallback); }
}

export class ThreeGeoExtension {
  private host: ThreeGeoHost;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private container: HTMLElement | null = null;
  private origin: LngLat = [116.397, 39.908];
  private objects = new Map<string, ObjectEntry>();
  private clipping = new Map<string, THREE.Plane>();
  private animations: Array<(dt: number) => void> = [];
  private composer: { render(): void; setSize(w: number, h: number): void; dispose(): void } | null = null;
  private rafId: number | null = null;
  private lastTime = 0;
  private autoSync = true;
  private destroyed = false;
  private sceneId = '';
  private lastSize: [number, number] = [0, 0];
  private postrender = () => {
    // syncCameraWithMap 内部已包含 render；避免每次 postrender 重复渲染两次
    if (this.autoSync) this.syncCameraWithMap();
    else if (this.scene && this.camera && this.renderer && this.animations.length === 0) this.render();
  };
  private sceneListeners = new Map<string, Set<EventHandler>>();

  constructor(host: ThreeGeoHost) {
    this.host = host;
    host.map.on('postrender', this.postrender);
  }

 // ---------- 场景与相机 ----------
  initThreeScene(opts: ThreeSceneOptions = {}): ThreeSceneHandle {
    const id = nextId('three-scene', opts.id);
    this.destroySceneObjects();
    const overlay = this.host.map.getOverlayView?.();
    const view = this.host.map.getView?.();
    const center = overlay?.center
      ?? (view?.getCenter ? mercatorToLonLat(view.getCenter() ?? lonLatToMercator([116.397, 39.908])) : [116.397, 39.908] as LngLat);
    this.origin = center;
    this.autoSync = opts.autoSync !== false;
    this.sceneId = id;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 5000000);
    camera.up.set(0, 0, -1);
    scene.add(new THREE.AmbientLight(0xffffff, 1.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(100, 300, 100);
    scene.add(sun);

    const container = opts.container ?? this.createOverlay();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: opts.transparent !== false, antialias: true, preserveDrawingBuffer: true });
    } catch (err) {
      throw new SdkError('CAPABILITY_UNSUPPORTED', '当前环境不支持 WebGL 三维渲染', { cause: err });
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.localClippingEnabled = true;
    container.appendChild(renderer.domElement);
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.container = container;
    this.syncCameraWithMap();

    const handle: ThreeSceneHandle = {
      id,
      scene,
      camera,
      renderer,
      syncCameraWithMap: () => this.syncCameraWithMap(),
      render: () => this.render(),
      setVisible: (visible) => { container.style.display = visible ? '' : 'none'; },
      remove: () => this.disposeThreeScene(id),
    };
    return handle;
  }

  private createOverlay(): HTMLElement {
    const viewport = this.host.map.getViewport();
    let overlay = viewport?.querySelector<HTMLElement>('.wgs-three-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'wgs-three-overlay';
      Object.assign(overlay.style, {
        position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '5',
      });
      viewport?.appendChild(overlay);
    }
    return overlay;
  }

  private ensureScene(): void {
    if (!this.scene) this.initThreeScene();
  }

  syncCameraWithMap(): void {
    if (!this.camera || !this.renderer || !this.scene) return;
    const size = this.host.map.getSize() ?? [800, 600];
    const overlay = this.host.map.getOverlayView?.();
    if (overlay?.camera) {
      // Cesium 三维相机：按真实 ECEF 位姿映射到 ENU 本地坐标，保留俯仰、航向与滚转
      const pose = computeEnuCameraPose(overlay.camera, this.origin);
      this.camera.fov = pose.fov;
      this.camera.aspect = pose.aspect || size[0] / Math.max(1, size[1]);
      this.camera.near = pose.near;
      this.camera.far = pose.far;
      this.camera.up.set(pose.up.x, pose.up.y, pose.up.z);
      this.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      this.camera.lookAt(
        pose.position.x + pose.direction.x,
        pose.position.y + pose.direction.y,
        pose.position.z + pose.direction.z,
      );
    } else {
      const view = this.host.map.getView?.();
      const resolution = view?.getResolution?.() ?? 1;
      const fov = 45;
      const height = Math.max(10, (resolution * Math.max(1, size[1])) / (2 * Math.tan((fov * Math.PI) / 360)));
      const center = overlay?.center
        ?? (view?.getCenter ? mercatorToLonLat(view.getCenter() ?? lonLatToMercator(this.origin)) : this.origin);
      const c = this.toLocal({ ...center, altitude: 0 });
      this.camera.fov = fov;
      this.camera.aspect = size[0] / Math.max(1, size[1]);
      this.camera.near = Math.max(0.1, height / 10000);
      this.camera.far = Math.max(100000, height * 20);
      this.camera.up.set(0, 0, -1);
      this.camera.position.set(c.x, height, c.z);
      this.camera.lookAt(c.x, 0, c.z);
      this.camera.rotateZ(view?.getRotation?.() ?? 0);
    }
    this.camera.updateProjectionMatrix();
    // 仅在尺寸真正变化时重设 WebGL 画布：setSize 会重置绘图缓冲，逐帧调用代价极高
    if (this.lastSize[0] !== size[0] || this.lastSize[1] !== size[1]) {
      this.lastSize = [size[0], size[1]];
      this.renderer.setSize(size[0], size[1], false);
      this.composer?.setSize(size[0], size[1]);
    }
    this.render();
  }

  render(): void {
    if (!this.scene || !this.camera || !this.renderer) return;
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private toLocal(pos: ThreePosition): THREE.Vector3 {
    const cos = Math.cos((this.origin[1] * Math.PI) / 180);
    return new THREE.Vector3(
      (pos[0] - this.origin[0]) * METERS_PER_DEG * cos,
      pos.altitude ?? 0,
      -(pos[1] - this.origin[1]) * METERS_PER_DEG,
    );
  }

  private register(entry: ObjectEntry): ThreeObjectHandle {
    this.ensureScene();
    this.scene!.add(entry.object);
    this.objects.set(entry.id, entry);
    // 新增图元后立即渲染，无需等待下一次地图 postrender
    this.render();
    if (entry.animate) this.startAnimation();
    const handle: ThreeObjectHandle = {
      id: entry.id,
      object: entry.object,
      setPosition: (pos) => entry.object.position.copy(this.toLocal(pos)),
      setScale: (scale) => entry.object.scale.setScalar(scale),
      setVisible: (visible) => { entry.object.visible = visible; },
      remove: () => {
        this.scene?.remove(entry.object);
        this.objects.delete(entry.id);
        this.animations = this.animations.filter((fn) => fn !== entry.animate);
      },
    };
    return handle;
  }

  private startAnimation(): void {
    if (this.rafId !== null || typeof requestAnimationFrame !== 'function') return;
    this.lastTime = performance.now();
    const loop = () => {
      if (this.destroyed || !this.animations.length) { this.rafId = null; return; }
      const t = performance.now();
      const dt = Math.min(0.1, (t - this.lastTime) / 1000);
      this.lastTime = t;
      this.animations.forEach((fn) => fn(dt));
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

 // ---------- glTF / OBJ / FBX 模型 ----------
  async addThreeModel(url: string, pos: ThreePosition, opts: ThreeModelOptions = {}): Promise<ThreeObjectHandle> {
    const id = nextId('three-model', opts.id);
    const holder = new THREE.Group();
    holder.position.copy(this.toLocal(pos));
    if (opts.scale) holder.scale.setScalar(opts.scale);
    const fmt = opts.format ?? (/\.glb?($|\?)/i.test(url) ? 'gltf' : /\.obj($|\?)/i.test(url) ? 'obj' : /\.fbx($|\?)/i.test(url) ? 'fbx' : 'gltf');
    const handle = this.register({ id, kind: 'model', object: holder });
    try {
      let root: THREE.Object3D;
      let clips: THREE.AnimationClip[] = [];
      if (fmt === 'obj') {
        const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
        root = await new OBJLoader().loadAsync(url);
      } else if (fmt === 'fbx') {
        const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
        const fbx = await new FBXLoader().loadAsync(url);
        root = fbx;
        clips = fbx.animations ?? [];
      } else {
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
        const gltf = await new GLTFLoader().loadAsync(url);
        root = gltf.scene;
        clips = gltf.animations ?? [];
      }
      if (opts.color || opts.opacity !== undefined) {
        root.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
            if (mat?.clone) {
              const cloned = mat.clone();
              if (opts.color) cloned.color = colorOf(opts.color);
              if (opts.opacity !== undefined) { cloned.opacity = opts.opacity; cloned.transparent = opts.opacity < 1; }
              (child as THREE.Mesh).material = cloned;
            }
          }
        });
      }
      holder.add(root);
      const entry = this.objects.get(id);
      if (entry) { entry.clips = clips; entry.mixer = clips.length ? new THREE.AnimationMixer(root) : undefined; }
      opts.onLoad?.(handle);
      this.render();
    } catch (err) {
      this.host.emit('error', { api: 'addThreeModel', url, error: err });
    }
    return handle;
  }

 // ---------- 贴地几何体 ----------
  addThreePrimitive(pos: ThreePosition, opts: ThreePrimitiveOptions = {}): ThreeObjectHandle {
    const id = nextId('three-primitive', opts.id);
    const size = opts.size ?? 10;
    const [sx, sy, sz] = Array.isArray(size) ? size : [size, size, size];
    let geometry: THREE.BufferGeometry;
    switch (opts.shape) {
      case 'sphere': geometry = new THREE.SphereGeometry(sx, 20, 16); break;
      case 'cylinder': geometry = new THREE.CylinderGeometry(sx, sx, sy || sx, 20); break;
      case 'cone': geometry = new THREE.ConeGeometry(sx, sy || sx * 2, 20); break;
      case 'plane': geometry = new THREE.PlaneGeometry(sx, sy || sx); break;
      case 'torus': geometry = new THREE.TorusGeometry(sx, Math.max(0.1, sy / 4 || sx / 5), 12, 32); break;
      case 'ring': geometry = new THREE.RingGeometry(sx * 0.6, sx, 32); break;
      default: geometry = new THREE.BoxGeometry(sx, sy, sz || sx);
    }
    const material = new THREE.MeshStandardMaterial({
      color: colorOf(opts.color),
      transparent: (opts.opacity ?? 1) < 1,
      opacity: opts.opacity ?? 1,
      wireframe: opts.wireframe ?? false,
      side: THREE.DoubleSide,
      clippingPlanes: [...this.clipping.values()],
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(this.toLocal(pos));
    if (opts.groundAligned === false) mesh.rotation.x = -Math.PI / 2;
    else if (opts.shape === 'plane' || opts.shape === 'ring') mesh.rotation.x = -Math.PI / 2;
    return this.register({ id, kind: 'primitive', object: mesh });
  }

 // ---------- 点云 ----------
  async addPointCloud(url: string, opts: PointCloudOptions = {}): Promise<ThreeObjectHandle> {
    const id = nextId('point-cloud', opts.id);
    const format = opts.format ?? (/\.laz?($|\?)/i.test(url) ? 'las' : /\.ply($|\?)/i.test(url) ? 'ply' : /\.pcd($|\?)/i.test(url) ? 'pcd' : 'json');
    const res = await fetch(url);
    if (!res.ok) throw new SdkError('SERVICE_LOAD_FAILED', `点云加载失败：${url} (${res.status})`);
    const buffer = await res.arrayBuffer();
    let parsed: ParsedPointCloud;
    if (format === 'ply') parsed = parsePly(buffer, opts.maxPoints);
    else if (format === 'pcd') parsed = parsePcd(buffer, opts.maxPoints);
    else if (format === 'las') parsed = parseLas(buffer, opts.maxPoints);
    else parsed = parseJsonPoints(new TextDecoder().decode(buffer), opts.maxPoints);

    const scale = opts.elevationScale ?? 1;
    const origin = opts.origin ?? this.origin;
    const cos = Math.cos((origin[1] * Math.PI) / 180);
    const positions = new Float32Array(parsed.positions.length * 3);
    parsed.positions.forEach(([x, y, z], i) => {
      positions[i * 3] = (origin[0] - this.origin[0]) * METERS_PER_DEG * cos + x;
      positions[i * 3 + 1] = z * scale;
      positions[i * 3 + 2] = -((origin[1] - this.origin[1]) * METERS_PER_DEG + y);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    if (parsed.colors?.length) {
      const colors = new Float32Array(parsed.positions.length * 3);
      parsed.colors.forEach(([r, g, b], i) => {
        colors[i * 3] = Math.min(1, r > 1 ? r / 255 : r);
        colors[i * 3 + 1] = Math.min(1, g > 1 ? g / 255 : g);
        colors[i * 3 + 2] = Math.min(1, b > 1 ? b / 255 : b);
      });
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    const material = new THREE.PointsMaterial({
      color: parsed.colors?.length ? 0xffffff : colorOf(opts.color, 0x22c55e),
      vertexColors: Boolean(parsed.colors?.length),
      size: opts.pointSize ?? 2,
      sizeAttenuation: false,
    });
    const points = new THREE.Points(geometry, material);
    return this.register({ id, kind: 'point-cloud', object: points, pointCloud: parsed });
  }

  addPointCloudStyle(opts: PointCloudStyleOptions = {}): void {
    const targets = opts.id
      ? [this.objects.get(opts.id)].filter(Boolean) as ObjectEntry[]
      : Array.from(this.objects.values()).filter((e) => e.kind === 'point-cloud');
    const palette = (opts.palette ?? ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725']).map((c) => colorOf(c));
    for (const entry of targets) {
      if (!entry.pointCloud) continue;
      const points = entry.object as THREE.Points;
      const material = points.material as THREE.PointsMaterial;
      if (opts.pointSize !== undefined) material.size = opts.pointSize;
      const n = entry.pointCloud.positions.length;
      const values = opts.mode === 'intensity' ? entry.pointCloud.intensity
        : opts.mode === 'classification' ? entry.pointCloud.classification
          : entry.pointCloud.positions.map((p) => p[2]);
      if (!values?.length) { material.vertexColors = false; material.color = colorOf(opts.palette?.[0]); continue; }
      const min = opts.min ?? Math.min(...values);
      const max = opts.max ?? Math.max(...values);
      const span = Math.max(1e-6, max - min);
      const colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const raw = opts.mode === 'rgb' && entry.pointCloud.colors?.[i]
          ? colorOf(`rgb(${entry.pointCloud.colors[i].map((v) => Math.round(v > 1 ? v : v * 255)).join(',')})`)
          : palette[Math.min(palette.length - 1, Math.floor(((values[Math.min(i, values.length - 1)] - min) / span) * (palette.length - 1)))];
        colors[i * 3] = raw.r; colors[i * 3 + 1] = raw.g; colors[i * 3 + 2] = raw.b;
      }
      points.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      material.vertexColors = true;
      material.needsUpdate = true;
    }
    this.render();
  }

 // ---------- 粒子特效 ----------
  addParticleEffect(type: ParticleEffectType, opts: ParticleOptions = {}): ThreeObjectHandle {
    const id = nextId(`particle-${type}`, opts.id);
    const count = Math.min(5000, opts.count ?? 300);
    const spread = opts.spread ?? 60;
    const speed = opts.speed ?? 12;
    const base = this.toLocal(opts.center ?? { ...this.origin, altitude: 20 });
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = base.x + (Math.random() - 0.5) * spread;
      positions[i * 3 + 1] = base.y + (type === 'fire' || type === 'smoke' ? Math.random() * spread * 0.4 : Math.random() * spread);
      positions[i * 3 + 2] = base.z + (Math.random() - 0.5) * spread;
      velocities[i * 3] = (Math.random() - 0.5) * speed * 0.3;
      velocities[i * 3 + 1] = type === 'rain' ? -speed * (0.8 + Math.random() * 0.4)
        : type === 'snow' ? -speed * (0.2 + Math.random() * 0.2)
          : type === 'fire' || type === 'smoke' ? speed * (0.5 + Math.random() * 0.8)
            : (Math.random() - 0.5) * speed;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * speed * 0.3;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const color = opts.color ?? ({
      rain: '#60a5fa', snow: '#f8fafc', fireworks: '#fbbf24', fire: '#f97316', smoke: '#94a3b8',
    }[type]);
    const material = new THREE.PointsMaterial({
      color: colorOf(color), size: opts.size ?? 2, transparent: true, opacity: 0.85, sizeAttenuation: false,
    });
    const points = new THREE.Points(geometry, material);
    const animate = (dt: number) => {
      const arr = geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < count; i++) {
        let y = arr.getY(i) + velocities[i * 3 + 1] * dt;
        let x = arr.getX(i) + velocities[i * 3] * dt;
        let z = arr.getZ(i) + velocities[i * 3 + 2] * dt;
        if (type === 'rain' || type === 'snow') {
          if (y < base.y - spread / 2) y = base.y + spread / 2;
          if (type === 'snow') x += Math.sin(performance.now() / 600 + i) * dt * 2;
        } else if (type === 'fire' || type === 'smoke') {
          if (y > base.y + spread) { y = base.y; x = base.x + (Math.random() - 0.5) * spread * 0.3; z = base.z + (Math.random() - 0.5) * spread * 0.3; }
        } else {
          if (y < base.y - spread / 2 || y > base.y + spread) {
            x = base.x; y = base.y; z = base.z;
            velocities[i * 3] = (Math.random() - 0.5) * speed;
            velocities[i * 3 + 1] = speed * (0.5 + Math.random());
            velocities[i * 3 + 2] = (Math.random() - 0.5) * speed;
          }
        }
        arr.setXYZ(i, x, y, z);
      }
      arr.needsUpdate = true;
    };
    return this.register({ id, kind: `particle-${type}`, object: points, animate });
  }

 // ---------- 三维管道流 ----------
  addTubeFlow(wkt: string, opts: TubeFlowOptions = {}): ThreeObjectHandle {
    const id = nextId('tube-flow', opts.id);
    const gj = wktToGeoJson(wkt);
    const rawCoords = (gj.coordinates ?? []) as unknown;
    const flat: number[][] = [];
    const walk = (c: unknown) => {
      if (!Array.isArray(c)) return;
      if (typeof c[0] === 'number') { flat.push(c as number[]); return; }
      for (const child of c) walk(child);
    };
    walk(rawCoords);
    const points = flat.map(([lng, lat]) => {
      const v = this.toLocal([lng, lat]);
      v.y = opts.altitude ?? 10;
      return v;
    });
    if (points.length < 2) throw new SdkError('INVALID_CONFIG', '管道流需要至少两个坐标点');
    const curve = new THREE.CatmullRomCurve3(points);
    const geometry = new THREE.TubeGeometry(curve, opts.segments ?? Math.max(24, points.length * 8), opts.radius ?? 1.5, 10, false);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: colorOf(opts.color, '#38bdf8') },
        uSpeed: { value: opts.speed ?? 0.4 },
        uOpacity: { value: opts.opacity ?? 0.9 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform float uTime; uniform vec3 uColor; uniform float uSpeed; uniform float uOpacity;
        varying vec2 vUv;
        void main(){
          float pulse = fract(vUv.x * 6.0 - uTime * uSpeed);
          float glow = smoothstep(0.0, 0.25, pulse) * (1.0 - smoothstep(0.25, 0.7, pulse));
          float alpha = uOpacity * (0.25 + 0.75 * glow);
          gl_FragColor = vec4(uColor * (0.6 + glow), alpha);
        }`,
    });
    const mesh = new THREE.Mesh(geometry, material);
    const animate = (dt: number) => { material.uniforms.uTime.value += dt; };
    return this.register({ id, kind: 'tube-flow', object: mesh, animate });
  }

 // ---------- 裁剪面 ----------
  addClippingPlane(opts: ClippingPlaneOptions = {}): { id: string; setEnabled(enabled: boolean): void; remove(): void } {
    const id = nextId('clip-plane', opts.id);
    const normal = new THREE.Vector3(...(opts.normal ?? [0, -1, 0])).normalize();
    const plane = new THREE.Plane(normal, opts.constant ?? 0);
    if (opts.enabled !== false) this.clipping.set(id, plane);
    this.applyClippingPlanes();
    return {
      id,
      setEnabled: (enabled) => {
        if (enabled) this.clipping.set(id, plane); else this.clipping.delete(id);
        this.applyClippingPlanes();
      },
      remove: () => { this.clipping.delete(id); this.applyClippingPlanes(); },
    };
  }

  private applyClippingPlanes(): void {
    const planes = [...this.clipping.values()];
    if (this.renderer) this.renderer.clippingPlanes = planes;
    for (const entry of this.objects.values()) {
      const mat = (entry.object as THREE.Mesh).material;
      const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
      list.forEach((m) => { (m as THREE.Material).clippingPlanes = planes; });
    }
    this.render();
  }

 // ---------- 模型动画 ----------
  addModelAnimation(modelId: string, opts: { clip?: string | number; loop?: boolean; speed?: number; play?: boolean } = {}): { id: string; play(): void; pause(): void; stop(): void } {
    const entry = this.objects.get(modelId);
    if (!entry?.mixer || !entry.clips?.length) {
      throw new SdkError('INVALID_CONFIG', `模型 ${modelId} 无可用动画片段`);
    }
    const clip = typeof opts.clip === 'number'
      ? entry.clips[opts.clip]
      : opts.clip ? entry.clips.find((c) => c.name === opts.clip) ?? entry.clips[0] : entry.clips[0];
    const action = entry.mixer.clipAction(clip);
    action.setLoop(opts.loop === false ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    action.timeScale = opts.speed ?? 1;
    if (opts.play !== false) action.play();
    if (!entry.animate) {
      entry.animate = (dt) => entry.mixer?.update(dt);
      this.animations.push(entry.animate);
      this.startAnimation();
    }
    return {
      id: `${modelId}-anim`,
      play: () => action.play(),
      pause: () => { action.paused = true; },
      stop: () => action.stop(),
    };
  }

 // ---------- 实例化网格 ----------
  addInstancedMesh(positions: ThreePosition[], opts: InstancedMeshOptions = {}): ThreeObjectHandle {
    const id = nextId('instanced-mesh', opts.id);
    const size = opts.size ?? 2;
    const [sx, sy, sz] = Array.isArray(size) ? size : [size, size, size];
    let geom: THREE.BufferGeometry = new THREE.BoxGeometry(sx, sy, sz || sx);
    if (opts.shape === 'sphere') geom = new THREE.SphereGeometry(sx, 10, 8);
    else if (opts.shape === 'cylinder') geom = new THREE.CylinderGeometry(sx, sx, sy || sx, 10);
    else if (opts.shape === 'cone') geom = new THREE.ConeGeometry(sx, sy || sx * 2, 10);
    const material = new THREE.MeshStandardMaterial({
      color: colorOf(opts.color), transparent: (opts.opacity ?? 1) < 1, opacity: opts.opacity ?? 1,
    });
    const mesh = new THREE.InstancedMesh(geom, material, Math.max(0, positions.length));
    const dummy = new THREE.Object3D();
    positions.forEach((p, i) => {
      dummy.position.copy(this.toLocal(p));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    return this.register({ id, kind: 'instanced-mesh', object: mesh });
  }

 // ---------- 自定义 Shader ----------
  addShaderMaterial(targetId: string, shader: ShaderMaterialOptions): void {
    const entry = this.objects.get(targetId);
    if (!entry) throw new SdkError('INVALID_CONFIG', `目标对象不存在：${targetId}`);
    const mesh = entry.object as THREE.Mesh;
    if (!mesh.material) throw new SdkError('INVALID_CONFIG', `目标对象没有材质：${targetId}`);
    const uniforms: Record<string, THREE.IUniform> = {};
    Object.entries(shader.uniforms ?? {}).forEach(([k, v]) => {
      uniforms[k] = { value: v instanceof THREE.Color ? v : v };
    });
    const defaultVertex = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const defaultFragment = 'uniform vec3 uColor; varying vec2 vUv; void main(){ gl_FragColor = vec4(uColor, 1.0); }';
    if (!uniforms.uColor) uniforms.uColor = { value: new THREE.Color('#38bdf8') };
    mesh.material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: shader.vertexShader ?? defaultVertex,
      fragmentShader: shader.fragmentShader ?? defaultFragment,
      transparent: shader.transparent !== false,
    });
    this.render();
  }

 // ---------- 后处理 ----------
  async addPostProcess(effect: PostProcessEffect, opts: PostProcessOptions = {}): Promise<{ id: string; remove(): void }> {
    this.ensureScene();
    const size = this.host.map.getSize() ?? [800, 600];
    const { EffectComposer } = await import('three/examples/jsm/postprocessing/EffectComposer.js');
    const { RenderPass } = await import('three/examples/jsm/postprocessing/RenderPass.js');
    const { OutputPass } = await import('three/examples/jsm/postprocessing/OutputPass.js');
    const composer = new EffectComposer(this.renderer!);
    composer.addPass(new RenderPass(this.scene!, this.camera!));
    if (effect === 'bloom') {
      const { UnrealBloomPass } = await import('three/examples/jsm/postprocessing/UnrealBloomPass.js');
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(size[0], size[1]), opts.strength ?? 0.8, opts.radius ?? 0.4, opts.threshold ?? 0.85));
    } else if (effect === 'outline') {
      const { OutlinePass } = await import('three/examples/jsm/postprocessing/OutlinePass.js');
      const pass = new OutlinePass(new THREE.Vector2(size[0], size[1]), this.scene!, this.camera!);
      pass.edgeStrength = opts.strength ?? 3;
      pass.visibleEdgeColor.set(opts.color ?? '#f97316');
      composer.addPass(pass);
    } else if (effect === 'dof') {
      const { BokehPass } = await import('three/examples/jsm/postprocessing/BokehPass.js');
      composer.addPass(new BokehPass(this.scene!, this.camera!, { focus: opts.radius ?? 500, aperture: (opts.strength ?? 0.5) * 0.0001, maxblur: 0.01 }));
    } else if (effect === 'ssao') {
      const { SSAARenderPass } = await import('three/examples/jsm/postprocessing/SSAARenderPass.js');
      const pass = new SSAARenderPass(this.scene!, this.camera!, opts.color ?? '#ffffff', opts.strength ?? 0.5);
      composer.addPass(pass);
    }
    composer.addPass(new OutputPass());
    this.composer = composer as unknown as typeof this.composer;
    this.render();
    const id = nextId('postprocess', opts.id);
    return {
      id,
      remove: () => { this.composer = null; composer.dispose(); this.render(); },
    };
  }

 // ---------- 对象拾取 ----------
  pickThreeObject(pixel: [number, number]): PickedThreeObject | null {
    if (!this.scene || !this.camera || !this.renderer) return null;
    const size = this.host.map.getSize() ?? [800, 600];
    const ndc = new THREE.Vector2((pixel[0] / size[0]) * 2 - 1, -(pixel[1] / size[1]) * 2 + 1);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.camera);
    const hits = raycaster.intersectObjects(Array.from(this.objects.values()).map((e) => e.object), true);
    if (!hits.length) return null;
    const hit = hits[0];
    let root: THREE.Object3D | null = hit.object;
    let foundId: string | null = null;
    while (root) {
      const match = Array.from(this.objects.entries()).find(([, e]) => e.object === root);
      if (match) { foundId = match[0]; break; }
      root = root.parent;
    }
    return {
      id: foundId,
      name: hit.object.name || null,
      distance: hit.distance,
      point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
      object: hit.object,
    };
  }

 // ---------- 资源释放 ----------
  disposeThreeScene(id?: string): void {
    if (id && id !== this.sceneId) {
      const entry = this.objects.get(id);
      if (entry) {
        this.scene?.remove(entry.object);
        disposeObject(entry.object);
        this.objects.delete(id);
        this.render();
      }
      return;
    }
    this.destroySceneObjects();
    removeOverlayListener(this.host.map, 'postrender', this.postrender);
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
    this.composer = null;
    this.container?.remove();
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.container = null;
    this.lastSize = [0, 0];
    this.sceneListeners.clear();
    this.destroyed = true;
  }

  private destroySceneObjects(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.animations = [];
    this.objects.forEach((e) => disposeObject(e.object));
    this.objects.clear();
    this.clipping.clear();
  }
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry?.dispose) mesh.geometry.dispose();
    const mat = mesh.material;
    (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((m) => m.dispose?.());
  });
}

export type { Bounds };
