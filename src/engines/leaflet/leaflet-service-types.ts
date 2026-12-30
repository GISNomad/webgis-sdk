/** Leaflet 引擎扩展模块与引擎主体之间的最小契约（避免运行时循环依赖） */

import type * as L from 'leaflet';
import type { LayerDef, StyleInput } from '../../types';
import type { EventBus } from './leaflet-utils';
import type { LeafletLayerRecord } from './leaflet-layers';

export type { LeafletLayerRecord };

export interface LeafletEngineLike {
  readonly bus: EventBus;
  addLayer(def: LayerDef): LeafletLayerRecord;
  removeLayer(id: string): boolean;
  setLayerVisible(id: string, visible: boolean): void;
  setLayerOpacity(id: string, opacity: number): void;
  setLayerStyle(id: string, style: StyleInput): void;
  /** 将外部构造的 L.Layer 挂入已有记录的独立 pane */
  attachLayer(rec: LeafletLayerRecord, layer: L.Layer): void;
  emitLayer(id: string, event: string, payload?: unknown): void;
}
