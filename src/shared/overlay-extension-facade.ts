/**
 * Three.js / deck.gl 按需扩展通用代理（引擎无关）
 *
 * 通过 webgis-sdk/three 注册的扩展构造器接入任意引擎宿主的 OverlayHost，
 * 未 import 'webgis-sdk/three' 时不加载任何可选依赖。
 */

import { SdkError } from '../types/common';
import { resolveOptionalExtension } from './extension-registry';
import type { OverlayHost } from './overlay-host';

export interface OverlayExtensionFacadeDeps {
  host: OverlayHost;
  emit(event: string, payload?: unknown): void;
}

interface ThreeExtensionLike {
  initThreeScene(opts?: unknown): unknown;
  [method: string]: unknown;
}
interface DeckExtensionLike {
  initDeckLayer(map?: unknown, opts?: unknown): unknown;
  [method: string]: unknown;
}

const THREE_METHODS = [
  'initThreeScene', 'addThreeModel', 'addThreePrimitive', 'syncCameraWithMap',
  'addPointCloud', 'addPointCloudStyle', 'addParticleEffect', 'addTubeFlow',
  'addClippingPlane', 'addModelAnimation', 'addInstancedMesh', 'addShaderMaterial',
  'addPostProcess', 'pickThreeObject', 'disposeThreeScene',
] as const;

const DECK_METHODS = [
  'initDeckLayer', 'addScatterplotLayer', 'addArcLayer', 'addLineLayer', 'addPolygonLayer',
  'addIconLayer', 'addTextLayer', 'addPathLayer', 'addTripLayer', 'addGeoJsonLayer',
  'addTileLayer', 'addL7Layer', 'setLayerPickable', 'onLayerHover', 'onLayerClick',
  'updateLayerData', 'disposeDeckLayer',
] as const;

function resolveCtor<T>(key: string): new (host: OverlayHost) => T {
  const Ctor = resolveOptionalExtension<new (host: OverlayHost) => T>(key);
  if (!Ctor) {
    throw new SdkError(
      'CAPABILITY_UNSUPPORTED',
      `${key === 'three-geo' ? 'Three.js' : 'deck.gl'} 扩展未就绪；请先安装可选依赖并 import "webgis-sdk/three"。`,
      { context: { extension: key, entry: 'webgis-sdk/three' } },
    );
  }
  return Ctor;
}

export function createOverlayExtensionFacade(deps: OverlayExtensionFacadeDeps): {
  api: Record<string, (...args: never[]) => unknown>;
  dispose(): void;
} {
  let threeExt: ThreeExtensionLike | null = null;
  let deckExt: DeckExtensionLike | null = null;

  const getThree = (): ThreeExtensionLike => {
    if (!threeExt) threeExt = new (resolveCtor<ThreeExtensionLike>('three-geo'))(deps.host) as ThreeExtensionLike;
    return threeExt;
  };
  const getDeck = (): DeckExtensionLike => {
    if (!deckExt) deckExt = new (resolveCtor<DeckExtensionLike>('deck-layer'))(deps.host) as DeckExtensionLike;
    return deckExt;
  };

  const api: Record<string, (...args: never[]) => unknown> = {};
  for (const method of THREE_METHODS) {
    api[method] = (...args: never[]) => {
      const fn = getThree()[method] as ((...a: never[]) => unknown) | undefined;
      if (typeof fn !== 'function') throw new SdkError('CAPABILITY_UNSUPPORTED', `Three.js 扩展缺少方法：${method}`);
      const result = fn.apply(getThree(), args);
      if (method === 'disposeThreeScene') threeExt = null;
      return result;
    };
  }
  for (const method of DECK_METHODS) {
    api[method] = (...args: never[]) => {
      const ext = getDeck();
      if (method === 'initDeckLayer') {
        return ext.initDeckLayer(deps.host.map, args[0]);
      }
      const fn = ext[method] as ((...a: never[]) => unknown) | undefined;
      if (typeof fn !== 'function') throw new SdkError('CAPABILITY_UNSUPPORTED', `deck.gl 扩展缺少方法：${method}`);
      const result = fn.apply(ext, args);
      if (method === 'disposeDeckLayer') deckExt = null;
      return result;
    };
  }
  api.getDeckLayer = (id: string) => (deckExt as unknown as {
    getLayer?: (id: string) => unknown;
  } | null)?.getLayer?.(id) ?? null;

  return {
    api,
    dispose() {
      try { (threeExt?.disposeThreeScene as (() => void) | undefined)?.(); } catch { /* 已销毁 */ }
      try { (deckExt?.disposeDeckLayer as (() => void) | undefined)?.(); } catch { /* 已销毁 */ }
      threeExt = null;
      deckExt = null;
    },
  };
}
