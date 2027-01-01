/**
 * Babylon.js 3D 模型自定义图层。
 *
 * 对齐官方案例 `add-a-3d-model-with-babylonjs`：
 * 通过 CustomLayerInterface 与 MapLibre 共享 WebGL 上下文，按 MercatorCoordinate
 * 计算 worldMatrix，并在 render 中用 defaultProjectionData.mainMatrix 驱动
 * Babylon 相机投影矩阵，使 glTF 模型随底图缩放、旋转、俯仰同步。
 *
 * 依赖 babylonjs / babylonjs-loaders 按需动态加载。
 */

import * as maplibregl from 'maplibre-gl';
import { nextId, whenStyleReady } from './maplibre-utils';

export interface MapLibreBabylonOptions {
  layerId?: string;
  /** 模型锚点经纬度 */
  lngLat: [number, number];
  /** 锚点海拔（米），默认 0 */
  altitude?: number;
  /** glTF / glb 模型地址；留空则只显示坐标轴与占位模型 */
  modelUrl?: string | null;
  /** 世界旋转欧拉角（弧度），Babylon 默认坐标系 [Math.PI/2, 0, 0] */
  worldRotate?: [number, number, number];
  /** 世界缩放倍率，默认 1 */
  scale?: number;
  /** 光源强度，默认 0.7 */
  lightIntensity?: number;
  /** 是否显示 10 米调试坐标轴，默认 true */
  showAxes?: boolean;
  /** 附加克隆体在 Babylon 坐标系中的偏移（米），如 [{ x: 25, z: 25 }] */
  cloneOffsets?: Array<{ x?: number; y?: number; z?: number }>;
  /** 外部注入 Babylon 命名空间，便于测试或自定义版本 */
  babylon?: any;
  /** 模型加载完成回调 */
  onModelLoaded?: (info: { cloned: number; url: string }) => void;
  /** 模型加载失败回调 */
  onModelError?: (error: unknown) => void;
  beforeId?: string;
}

export interface MapLibreBabylonHandle {
  layerId: string;
  /** 运行时 Babylon 命名空间 */
  babylon: any;
  /** 场景与引擎句柄（onAdd 完成后可用） */
  getState(): { engine: any; scene: any; camera: any; container: any } | null;
  /** 动态替换 glTF 模型 */
  loadModel(url: string): Promise<void>;
  remove(): void;
}

interface CustomRenderArgs {
  defaultProjectionData: { mainMatrix: ArrayLike<number> };
}

/** 解析 Babylon 命名空间（ESM / CJS / 全局 UMD 兼容） */
async function resolveBabylon(provided?: any): Promise<any> {
  if (provided) return provided;
  const g = globalThis as unknown as { BABYLON?: any };
  if (g.BABYLON?.Engine) return g.BABYLON;
  const mod: any = await import('babylonjs');
  const ns = mod.Engine ? mod : mod.default?.Engine ? mod.default : g.BABYLON;
  if (!ns?.Engine) throw new Error('babylonjs 加载失败：未找到 BABYLON.Engine');
  return ns;
}

/** 加载 Babylon 官方 loaders 插件（glTF / glb 支持） */
async function ensureBabylonLoaders(): Promise<void> {
  const g = globalThis as unknown as { BABYLON?: any };
  if (g.BABYLON?.SceneLoader?.IsPluginRegistered?.('gltf')) return;
  await import('babylonjs-loaders');
}

/**
 * 挂载 Babylon.js 3D 模型图层；返回的句柄可用于替换模型或移除图层。
 */
export async function addBabylonModel(
  map: maplibregl.Map,
  opts: MapLibreBabylonOptions,
): Promise<MapLibreBabylonHandle> {
  const BABYLON = await resolveBabylon(opts.babylon);
  if (opts.modelUrl !== null) {
    try { await ensureBabylonLoaders(); } catch { /* 加载器不可用时仍保留基础场景 */ }
  }
  await new Promise<void>((resolve) => whenStyleReady(map, resolve));

  const layerId = opts.layerId ?? nextId('babylon-model');
  const origin = maplibregl.MercatorCoordinate.fromLngLat(opts.lngLat, opts.altitude ?? 0);
  // 米 → Mercator 单位换算（官方案例 worldScale），opts.scale 作为额外模型倍率
  const scale = origin.meterInMercatorCoordinateUnits() * (opts.scale ?? 1);
  const worldMatrix = BABYLON.Matrix.Compose(
    new BABYLON.Vector3(scale, scale, scale),
    BABYLON.Quaternion.FromEulerAngles(...(opts.worldRotate ?? [Math.PI / 2, 0, 0])),
    new BABYLON.Vector3(origin.x, origin.y, origin.z),
  );

  let state: { engine: any; scene: any; camera: any; container: any } | null = null;
  let modelContainer: any = null;
  let disposed = false;

  const loadModel = async (url: string): Promise<void> => {
    if (!state || !BABYLON.SceneLoader?.LoadAssetContainerAsync) return;
    if (modelContainer) {
      modelContainer.removeAllFromScene();
      modelContainer.dispose();
      modelContainer = null;
    }
    try {
      modelContainer = await BABYLON.SceneLoader.LoadAssetContainerAsync(url, '', state.scene);
      if (disposed) { modelContainer.dispose(); modelContainer = null; return; }
      modelContainer.addAllToScene();
      const root = modelContainer.createRootMesh();
      for (const offset of opts.cloneOffsets ?? []) {
        const clone = root.clone();
        clone.position.x += offset.x ?? 0;
        clone.position.y += offset.y ?? 0;
        clone.position.z += offset.z ?? 0;
      }
      opts.onModelLoaded?.({ cloned: (opts.cloneOffsets ?? []).length, url });
    } catch (error) {
      opts.onModelError?.(error);
      // 模型不可达时给出可见占位几何，避免空白图层
      if (!state.scene.getMeshByName('babylon-fallback-box')) {
        const box = BABYLON.MeshBuilder.CreateBox('babylon-fallback-box', { size: 30 }, state.scene);
        const mat = new BABYLON.StandardMaterial('babylon-fallback-mat', state.scene);
        mat.diffuseColor = new BABYLON.Color3(0.95, 0.45, 0.2);
        box.material = mat;
      }
    }
    state.scene.render(false);
    map.triggerRepaint();
  };

  const layer: maplibregl.CustomLayerInterface = {
    id: layerId,
    type: 'custom',
    renderingMode: '3d',
    onAdd(mlMap, gl) {
      // MapLibre 6 共享 WebGL2 上下文使用 UBO；Babylon 5 在构造后关闭 UBO 避免
      // "uniform buffer too small" 的 GL_INVALID_OPERATION 与共享上下文状态污染
      const engine = new BABYLON.Engine(gl, true, { useHighPrecisionMatrix: true }, true);
      engine.disableUniformBuffers = true;
      const scene = new BABYLON.Scene(engine);
      scene.autoClear = false;
      scene.detachControl();
      scene.beforeRender = () => engine.wipeCaches(true);
      const camera = new BABYLON.Camera('Camera', new BABYLON.Vector3(0, 0, 0), scene);
      const light = new BABYLON.HemisphericLight('light1', new BABYLON.Vector3(0, 0, 100), scene);
      light.intensity = opts.lightIntensity ?? 1.3;
      if (opts.showAxes !== false) new BABYLON.AxesViewer(scene, 10);
      state = { engine, scene, camera, container: null };
      if (opts.modelUrl) void loadModel(opts.modelUrl);
      else map.triggerRepaint();
      void mlMap;
    },
    render(_gl, args) {
      if (!state) return;
      const cameraMatrix = BABYLON.Matrix.FromArray(
        Array.from((args as unknown as CustomRenderArgs).defaultProjectionData.mainMatrix),
      );
      const wvpMatrix = worldMatrix.multiply(cameraMatrix);
      state.camera.freezeProjectionMatrix(wvpMatrix);
      state.scene.render(false);
      map.triggerRepaint();
    },
    onRemove() {
      disposed = true;
      if (modelContainer) { try { modelContainer.dispose(); } catch { /* ignore */ } modelContainer = null; }
      if (state) {
        try { state.scene.dispose(); } catch { /* ignore */ }
        try { state.engine.dispose(); } catch { /* ignore */ }
      }
      state = null;
    },
  };

  map.addLayer(layer, opts.beforeId);
  return {
    layerId,
    babylon: BABYLON,
    getState: () => state,
    loadModel,
    remove() {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
    },
  };
}
