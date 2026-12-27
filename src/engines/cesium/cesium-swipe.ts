/** Cesium 单场景影像卷帘：基于 scene.splitPosition + ImagerySplitDirection */

import * as Cesium from 'cesium';
import type { EventHandler, SwipeController, SwipeOptions } from '../../types';
import { SdkError } from '../../types/common';
import type { CesiumLayerManager } from './cesium-layers';

export interface CesiumSwipeState {
  controller: SwipeController;
  restore(): void;
}

export function createCesiumSwipe(
  viewer: Cesium.Viewer,
  layers: CesiumLayerManager,
  layerA: string,
  layerB: string,
  opts: SwipeOptions = {},
): CesiumSwipeState {
  const recA = layers.get(layerA);
  const recB = layers.get(layerB);
  if (!recA || !recB) {
    const err = new SdkError('INVALID_CONFIG', `卷帘对比图层不存在：${layerA} / ${layerB}`);
    opts.onError?.(err);
    throw err;
  }
  if (layerA === layerB) {
    const err = new SdkError('INVALID_CONFIG', '卷帘对比需要两个不同的图层');
    opts.onError?.(err);
    throw err;
  }
  if (!recA.imagery || !recB.imagery) {
    const err = new SdkError(
      'CAPABILITY_UNSUPPORTED',
      'Cesium 卷帘仅支持影像图层；3D Tiles / 实体不参与 splitPosition 分屏，可改用 blinkCompare',
    );
    opts.onError?.(err);
    throw err;
  }

  const originalA = { visible: recA.visible, split: recA.imagery.splitDirection };
  const originalB = { visible: recB.visible, split: recB.imagery.splitDirection };
  const originalPos = viewer.scene.splitPosition;

  layers.setVisible(layerA, true);
  layers.setVisible(layerB, true);
  recA.imagery.splitDirection = Cesium.SplitDirection.LEFT;
  recB.imagery.splitDirection = Cesium.SplitDirection.RIGHT;

  let position = Math.max(0, Math.min(100, opts.position ?? 50));
  let restored = false;
  const listeners = new Map<string, Set<EventHandler>>();
  const emit = (event: string, payload: unknown) => {
    for (const cb of listeners.get(event) ?? []) cb(payload);
  };
  const apply = (p: number) => {
    position = Math.max(0, Math.min(100, p));
    viewer.scene.splitPosition = position / 100;
    if (divider) divider.style.left = `${position}%`;
    emit('change', { position });
  };

  let divider: HTMLDivElement | null = null;
  let onDown: ((e: PointerEvent) => void) | null = null;
  let onMove: ((e: PointerEvent) => void) | null = null;
  let onUp: (() => void) | null = null;

  if (opts.divider !== false) {
    divider = document.createElement('div');
    divider.className = 'wgs-swipe-divider';
    divider.style.cssText = 'position:absolute;top:0;bottom:0;width:2px;background:#38bdf8;cursor:ew-resize;z-index:20;box-shadow:0 0 8px rgba(56,189,248,.7);';
    const knob = document.createElement('div');
    knob.textContent = '⇔';
    knob.style.cssText = 'position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:28px;height:28px;border-radius:50%;background:#0ea5e9;color:#fff;display:flex;align-items:center;justify-content:center;font-size:14px;user-select:none;pointer-events:none;';
    divider.appendChild(knob);
    for (const [text, align] of [[opts.labelA ?? 'A', 'left'], [opts.labelB ?? 'B', 'right']] as const) {
      const badge = document.createElement('span');
      badge.textContent = text;
      const side = align === 'left' ? 'right:14px' : 'left:14px';
      badge.style.cssText = `position:absolute;top:10px;${side};padding:2px 8px;border-radius:4px;background:rgba(15,23,42,.75);color:#e2e8f0;font-size:11px;pointer-events:none;white-space:nowrap;`;
      divider.appendChild(badge);
    }
    viewer.container.appendChild(divider);

    let dragging = false;
    onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const rect = viewer.container.getBoundingClientRect();
      apply(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100);
    };
    onUp = () => { dragging = false; };
    onDown = (e: PointerEvent) => {
      dragging = true;
      onMove?.(e);
      e.preventDefault();
    };
    divider.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  apply(position);

  const restore = () => {
    if (restored) return;
    restored = true;
    if (divider && onDown && onMove && onUp) {
      divider.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      divider.remove();
    }
    recA.imagery!.splitDirection = originalA.split;
    recB.imagery!.splitDirection = originalB.split;
    layers.setVisible(layerA, originalA.visible);
    layers.setVisible(layerB, originalB.visible);
    viewer.scene.splitPosition = originalPos;
    emit('stop', { position });
    listeners.clear();
  };

  const controller: SwipeController = {
    id: `cesium-swipe-${layerA}-${layerB}`,
    setPosition: apply,
    getPosition: () => position,
    stop: restore,
    remove: restore,
    on: (event, cb) => {
      let set = listeners.get(event);
      if (!set) { set = new Set(); listeners.set(event, set); }
      set.add(cb);
    },
    off: (event, cb) => { listeners.get(event)?.delete(cb); },
  };
  opts.onSuccess?.(controller);
  return { controller, restore };
}
