/**
 * Babylon.js 的轻量类型隔离声明。
 *
 * babylonjs@5 自带的 babylon.module.d.ts 全局声明了 `Element.requestPointerLock(): void`，
 * 与 TypeScript 5.7 DOM lib / Playwright 的 `Promise<void>` 签名冲突。
 * 通过 tsconfig paths 将编译期类型指向本文件，运行期仍由 Vite 解析真实 npm 包。
 */
declare const babylon: any;
export default babylon;
export const Engine: any;
export const Scene: any;
export const Matrix: any;
export const Vector3: any;
export const Quaternion: any;
export const Camera: any;
export const HemisphericLight: any;
export const AxesViewer: any;
export const SceneLoader: any;
export const MeshBuilder: any;
export const StandardMaterial: any;
export const Color3: any;
