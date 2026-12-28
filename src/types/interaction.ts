/** 交互展示类型契约（零引擎依赖） */

import type { GeoJsonFeature, LngLat } from './common';
import type { PickedFeature } from './data';
import type { StyleInput, StyleRuleFn } from './style';

/** 悬停提示 */
export interface TooltipOptions {
  /** 句柄 id */
  id?: string;
  /** 标题模板，支持 `{字段名}` 占位或函数 */
  title?: string | ((properties: Record<string, unknown>) => string);
  /** 自定义内容渲染，优先于 title */
  formatter?: (hit: PickedFeature) => string;
  /** 是否允许 formatter / title 输出 HTML；默认 false（转义防注入） */
  html?: boolean;
  /** 仅对指定图层显示 */
  layerIds?: readonly string[];
  /** 拾取容差（像素） */
  hitTolerance?: number;
  /** 显示延迟（毫秒），默认 80 */
  delay?: number;
  /** 相对鼠标的偏移 [x, y] */
  offset?: [number, number];
  /** 自定义 CSS 类名（追加到 wgs-tooltip） */
  className?: string;
}

export interface TooltipHandle {
  readonly id: string;
  update(opts: Partial<TooltipOptions>): void;
  hide(): void;
  destroy(): void;
}

/** 右键菜单 */
export interface ContextMenuItem {
  label: string;
  icon?: string;
  disabled?: boolean;
  divider?: boolean;
  onClick?: (ctx: ContextMenuEvent) => void;
}

export interface ContextMenuEvent {
  lngLat: LngLat;
  pixel: [number, number];
  originalEvent?: MouseEvent;
  feature?: PickedFeature | null;
}

export interface ContextMenuOptions {
  id?: string;
  className?: string;
  width?: number;
}

export interface ContextMenuHandle {
  readonly id: string;
  show(pixel: [number, number], ctx?: Partial<ContextMenuEvent>): void;
  hide(): void;
  update(items: ContextMenuItem[], opts?: ContextMenuOptions): void;
  destroy(): void;
}

/** 选择模式 */
export type SelectModeType = 'none' | 'single' | 'multi' | 'box';

export interface SelectModeOptions {
  /** 句柄 id */
  id?: string;
  /** 限制可选图层 */
  layerIds?: readonly string[];
  /** 选中项显示样式 */
  style?: StyleInput;
  /** box 模式拾取容差 */
  hitTolerance?: number;
  onChange?: (selected: SelectedFeature[]) => void;
}

export interface SelectedFeature {
  feature: GeoJsonFeature;
  layerId?: string;
  geometryType?: string;
}

export interface SelectModeHandle {
  readonly mode: SelectModeType;
  getSelected(): SelectedFeature[];
  clear(): void;
  setMode(mode: SelectModeType): void;
  destroy(): void;
}

/** 要素编辑（顶点拖拽） */
export interface EditFeatureOptions {
  /** 句柄 id */
  id?: string;
  /** 编辑态几何样式 */
  style?: StyleInput;
  /** 顶点视觉半径，默认 6 */
  vertexRadius?: number;
  /** 是否允许整体平移，默认 true */
  allowTranslate?: boolean;
  /** 是否允许双击删除顶点，默认 true */
  allowRemoveVertex?: boolean;
  /** 限定要素所属图层 */
  layerId?: string;
  onGeometryChange?: (geometry: GeoJsonFeature['geometry']) => void;
  onComplete?: (feature: GeoJsonFeature) => void;
  onCancel?: () => void;
}

export interface EditFeatureHandle {
  readonly id: string;
  /** 获取当前编辑中的几何（GeoJSON EPSG:4326） */
  getGeometry(): GeoJsonFeature['geometry'] | null;
  /** 写回源要素并返回最新 GeoJSON 要素 */
  commit(): GeoJsonFeature | null;
  /** 放弃修改并还原 */
  cancel(): void;
  destroy(): void;
}

/** 捕捉吸附 */
export interface SnapOptions {
  /** 句柄 id */
  id?: string;
  /** 参与捕捉的图层；缺省为全部矢量图层 */
  layerIds?: readonly string[];
  /** 捕捉像素容差，默认 10 */
  pixelTolerance?: number;
  /** 捕捉目标：顶点 / 边 / 两者，默认 'vertex,edge' */
  type?: 'vertex' | 'edge' | 'vertex,edge';
  /** 捕捉点高亮样式 */
  style?: StyleInput;
  /** 是否启用 */
  enabled?: boolean;
}

export interface SnapHandle {
  readonly id: string;
  enable(): void;
  disable(): void;
  update(opts: Partial<SnapOptions>): void;
  destroy(): void;
}

/** 交互绘制标绘类型 */
export type DrawType = 'point' | 'line' | 'polygon' | 'circle' | 'rectangle' | 'none';

/** 绘制标绘选项（兼容旧版 CustomPointMarker / CustomLineMarker / CustomPolygonMarker / DrawRect） */
export interface DrawOptions {
  /** 句柄 id */
  id?: string;
  /** 绘制几何类型；默认 'point' */
  type?: DrawType;
  /** 绘制结果写入的图层 id；若不存在则自动创建 */
  layerId?: string;
  /** 自动创建图层时的名称，默认 '绘制标绘' */
  name?: string;
  /** 绘制要素样式，支持 SimpleStyleSpec / LayerStyleSpec 或按要素返回样式的函数 */
  style?: StyleInput | StyleRuleFn;
  /** 是否可连续绘制，默认 true */
  continuous?: boolean;
  /** 每次绘制完成仅保留最后一个要素，默认 false */
  singleFeature?: boolean;
  /** 是否将已绘图层加入图层树，默认 true */
  addToLayerTree?: boolean;
  /** 每次绘制完成回调，返回 EPSG:4326 要素与 WKT */
  onDraw?: (feature: GeoJsonFeature, wkt: string) => void;
  /** 与 onDraw 等价的语义化别名，便于按「绘制结束」习惯接入 */
  onDrawEnd?: (feature: GeoJsonFeature, wkt: string) => void;
}

export interface DrawHandle {
  readonly id: string;
  readonly type: DrawType;
  /** 当前绘制类型 */
  getType(): DrawType;
  /** 切换绘制类型（'none' 为暂停绘制） */
  setType(type: DrawType): void;
  /** 已绘要素列表（EPSG:4326） */
  getFeatures(): GeoJsonFeature[];
  /** 已绘要素的 WKT 列表（EPSG:4326） */
  toWkt(): string[];
  /** 撤销最后一次绘制 */
  undo(): void;
  /** 清空已绘要素 */
  clear(): void;
  /** 结束绘制、移除交互与自动创建的图层 */
  destroy(): void;
}
