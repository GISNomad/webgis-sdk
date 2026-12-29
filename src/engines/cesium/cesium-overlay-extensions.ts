/**
 * Cesium 引擎的 Three.js / deck.gl 按需扩展注入
 *
 * 复用引擎无关的 OverlayHost 代理，与 OL / Leaflet 共享 webgis-sdk/three 注册的扩展类。
 */

export {
  createOverlayExtensionFacade as createCesiumOverlayExtensions,
  type OverlayExtensionFacadeDeps as CesiumOverlayExtensionDeps,
} from '../../shared/overlay-extension-facade';
