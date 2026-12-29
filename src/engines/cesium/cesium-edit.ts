/** Cesium 要素顶点编辑与吸附：Entity 拾取、屏幕拖拽、顶点/边捕捉 */

import * as Cesium from 'cesium';
import type {
  EditFeatureHandle, EditFeatureOptions, GeoJsonFeature, SnapHandle, SnapOptions, LngLat,
} from '../../types';
import { SdkError } from '../../types/common';
import { entitiesToGeoJson, fromCartesian3, parseColor, toCartesian3 } from './cesium-utils';
import {
  findNearestVertexIndex, findSnapPoint, getEditableVertices,
  moveVertex, removeVertex, setEditableVertices, translateGeometry,
  type EditableGeometry, type SnapCandidate,
} from './cesium-edit-core';

export interface CesiumEditDeps {
  viewer: Cesium.Viewer;
  getLayerIdOfEntity?: (entity: Cesium.Entity) => string | undefined;
  onEvent: (event: string, payload?: unknown) => void;
  addInternal: (options: Cesium.Entity.ConstructorOptions) => Cesium.Entity;
  isInternalEntity: (entity: Cesium.Entity) => boolean;
  pickLngLat: (position: Cesium.Cartesian2) => LngLat | null;
}

interface SnapState {
  handle: SnapHandle;
  opts: SnapOptions;
  candidates: SnapCandidate[];
  enabled: boolean;
  indicator: Cesium.Entity;
}

/** 收集所有业务实体（viewer 默认源 + 各 CustomDataSource） */
function collectEntities(viewer: Cesium.Viewer): Cesium.Entity[] {
  const seen = new Set<Cesium.Entity>();
  const push = (e: Cesium.Entity) => { if (!seen.has(e)) seen.add(e); };
  for (const e of viewer.entities.values) push(e);
  for (let i = 0; i < viewer.dataSources.length; i++) {
    for (const e of viewer.dataSources.get(i).entities.values) push(e);
  }
  return [...seen];
}

function findEntityById(viewer: Cesium.Viewer, id: string): Cesium.Entity | undefined {
  const direct = viewer.entities.getById(id);
  if (direct) return direct;
  for (let i = 0; i < viewer.dataSources.length; i++) {
    const entity = viewer.dataSources.get(i).entities.getById(id);
    if (entity) return entity;
  }
  return undefined;
}

function cloneGeometry(geometry: EditableGeometry): EditableGeometry {
  return JSON.parse(JSON.stringify(geometry)) as EditableGeometry;
}

function entityHeight(entity: Cesium.Entity): number {
  const now = Cesium.JulianDate.now();
  if (entity.position) {
    const p = entity.position.getValue(now);
    if (p) return fromCartesian3(p).height;
  }
  if (entity.polyline?.positions) {
    const ps = entity.polyline.positions.getValue(now) as Cesium.Cartesian3[] | undefined;
    if (ps?.length) return fromCartesian3(ps[0]).height;
  }
  return 0;
}

function applyGeometry(entity: Cesium.Entity, geometry: EditableGeometry, height: number): void {
  const pts = getEditableVertices(geometry);
  const cartesians = pts.map((p) => toCartesian3(p, height));
  if (geometry.type === 'Point') {
    entity.position = cartesians[0]
      ? new Cesium.ConstantPositionProperty(cartesians[0])
      : undefined;
  } else if (geometry.type === 'LineString' || geometry.type === 'MultiLineString') {
    entity.polyline = entity.polyline ?? new Cesium.PolylineGraphics();
    entity.polyline.positions = new Cesium.ConstantProperty(cartesians);
  } else if (geometry.type === 'Polygon') {
    entity.polygon = entity.polygon ?? new Cesium.PolygonGraphics();
    entity.polygon.hierarchy = cartesians.length
      ? new Cesium.ConstantProperty(new Cesium.PolygonHierarchy(cartesians))
      : undefined;
  }
}

function featureFromGeometry(
  id: string | number,
  properties: Record<string, unknown>,
  geometry: EditableGeometry,
): GeoJsonFeature {
  return { type: 'Feature', id, geometry, properties };
}

export class CesiumEditController {
  private snapState: SnapState | null = null;
  private activeEdit: EditFeatureHandle | null = null;

  constructor(private readonly deps: CesiumEditDeps) {}

  /** 屏幕像素投影（Cesium worldToWindowCoordinates 与 ScreenSpaceEventHandler 坐标同源） */
  private toPixel = (lngLat: LngLat): [number, number] | null => {
    const win = Cesium.SceneTransforms.worldToWindowCoordinates(
      this.deps.viewer.scene,
      toCartesian3(lngLat, 0),
    );
    return win ? [win.x, win.y] : null;
  };

  private collectSnapCandidates(layerIds?: readonly string[]): SnapCandidate[] {
    const allowed = layerIds ? new Set(layerIds.map(String)) : null;
    const selected: Cesium.Entity[] = [];
    for (const entity of collectEntities(this.deps.viewer)) {
      if (this.deps.isInternalEntity(entity)) continue;
      const layerId = this.deps.getLayerIdOfEntity?.(entity);
      if (allowed && (!layerId || !allowed.has(layerId))) continue;
      selected.push(entity);
    }
    const fc = entitiesToGeoJson(selected);
    const out: SnapCandidate[] = [];
    for (const f of fc.features) {
      const geom = f.geometry as EditableGeometry | null;
      if (!geom) continue;
      const vertices = getEditableVertices(geom);
      if (!vertices.length) continue;
      out.push({ featureId: String(f.id), vertices, closed: geom.type === 'Polygon' });
    }
    return out;
  }

  /** 供顶点拖拽调用；命中时同步移动吸附指示点 */
  private findSnap(pixel: [number, number], excludeFeatureId?: string) {
    const state = this.snapState;
    if (!state || !state.enabled) return null;
    const candidates = excludeFeatureId
      ? state.candidates.filter((c) => c.featureId !== excludeFeatureId)
      : state.candidates;
    const hit = findSnapPoint(pixel, candidates, this.toPixel, {
      pixelTolerance: state.opts.pixelTolerance ?? 10,
      type: state.opts.type ?? 'vertex,edge',
    });
    if (hit) {
      state.indicator.position = new Cesium.ConstantPositionProperty(toCartesian3(hit.lngLat, 0));
      state.indicator.show = true;
    } else {
      state.indicator.show = false;
    }
    return hit;
  }

  snapToFeature(opts: SnapOptions = {}): SnapHandle {
    this.snapState?.handle.destroy();
    const config: SnapOptions = { pixelTolerance: 10, type: 'vertex,edge', ...opts };
    const indicator = this.deps.addInternal({
      position: toCartesian3([0, 0], 0),
      show: false,
      point: {
        pixelSize: 14,
        color: Cesium.Color.fromCssColorString('rgba(16, 185, 129, 0.45)'),
        outlineColor: Cesium.Color.fromCssColorString('#059669'),
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    const state: SnapState = {
      handle: null as unknown as SnapHandle,
      opts: config,
      candidates: this.collectSnapCandidates(config.layerIds),
      enabled: opts.enabled !== false,
      indicator,
    };
    const id = `cesium-snap-${opts.id ?? Math.random().toString(36).slice(2, 8)}`;
    state.handle = {
      id,
      enable: () => { state.enabled = true; },
      disable: () => { state.enabled = false; indicator.show = false; },
      update: (next) => {
        Object.assign(state.opts, next);
        if (next.layerIds !== undefined) state.candidates = this.collectSnapCandidates(state.opts.layerIds);
        if (next.enabled !== undefined) {
          state.enabled = next.enabled;
          if (!next.enabled) indicator.show = false;
        }
      },
      destroy: () => {
        this.deps.viewer.entities.remove(indicator);
        if (this.snapState === state) this.snapState = null;
      },
    };
    this.snapState = state;
    return state.handle;
  }

  editFeature(id: string, opts: EditFeatureOptions = {}): EditFeatureHandle {
    this.activeEdit?.cancel();
    const target = findEntityById(this.deps.viewer, String(id));
    if (!target || this.deps.isInternalEntity(target)) {
      throw new SdkError('INVALID_CONFIG', `要素不存在：${id}`);
    }
    const layerId = this.deps.getLayerIdOfEntity?.(target);
    if (opts.layerId && layerId !== opts.layerId) {
      throw new SdkError('INVALID_CONFIG', `要素 ${id} 不属于图层 ${opts.layerId}`);
    }
    const source = entitiesToGeoJson([target]).features[0];
    const geom = source?.geometry as EditableGeometry | null;
    if (!geom || !getEditableVertices(geom).length) {
      throw new SdkError('INVALID_CONFIG', `要素几何为空或不可编辑：${id}`);
    }

    const height = entityHeight(target);
    const properties = (source.properties ?? {}) as Record<string, unknown>;
    const original = cloneGeometry(geom);
    let editing = cloneGeometry(original);
    const strokeColor = opts.style && typeof opts.style === 'object' && 'strokeColor' in opts.style
      ? parseColor((opts.style as { strokeColor?: unknown }).strokeColor, Cesium.Color.fromCssColorString('#f59e0b'))
      : Cesium.Color.fromCssColorString('#f59e0b');
    const vertexRadius = opts.vertexRadius ?? 6;
    const allowTranslate = opts.allowTranslate !== false;
    const overlays: Cesium.Entity[] = [];

    const redraw = () => {
      for (const e of overlays) this.deps.viewer.entities.remove(e);
      overlays.length = 0;
      const outlinePts = getEditableVertices(editing);
      if (editing.type === 'Polygon' && outlinePts.length) outlinePts.push(outlinePts[0]);
      const outline = this.deps.addInternal({
        polyline: {
          positions: outlinePts.map((p) => toCartesian3(p, height)),
          width: 3,
          material: strokeColor,
          clampToGround: height === 0,
        },
      });
      overlays.push(outline);
      if (editing.type === 'Polygon') {
        const ring = getEditableVertices(editing);
        if (ring.length >= 3) {
          overlays.push(this.deps.addInternal({
            polygon: {
              hierarchy: new Cesium.PolygonHierarchy(ring.map((p) => toCartesian3(p, height))),
              material: strokeColor.withAlpha(0.18),
              height,
            },
          }));
        }
      }
      for (const p of getEditableVertices(editing)) {
        overlays.push(this.deps.addInternal({
          position: toCartesian3(p, height),
          point: {
            pixelSize: vertexRadius * 2,
            color: Cesium.Color.WHITE,
            outlineColor: Cesium.Color.fromCssColorString('#ea580c'),
            outlineWidth: 2,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        }));
      }
    };
    redraw();

    const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.canvas);
    let shiftDown = false;
    const onPointerDown = (e: PointerEvent) => { shiftDown = e.shiftKey; };
    this.deps.viewer.canvas.addEventListener('pointerdown', onPointerDown);

    type DragMode = 'vertex' | 'translate' | null;
    let mode: DragMode = null;
    let dragIndex = -1;
    let startLngLat: LngLat | null = null;
    let startGeometry = cloneGeometry(editing);
    const controller = this.deps.viewer.scene.screenSpaceCameraController;
    let rotateBefore = controller.enableRotate;

    const pixelOf = (pos?: Cesium.Cartesian2 | null): [number, number] | null =>
      pos ? [pos.x, pos.y] : null;
    const emitGeometry = () => opts.onGeometryChange?.(cloneGeometry(editing));
    const stopDrag = () => {
      mode = null;
      dragIndex = -1;
      startLngLat = null;
      controller.enableRotate = rotateBefore;
      if (this.snapState) this.snapState.indicator.show = false;
    };

    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      const pixel = pixelOf(movement.position);
      if (!pixel) return;
      const start = this.deps.pickLngLat(movement.position);
      if (!start) return;
      const vIdx = findNearestVertexIndex(pixel, getEditableVertices(editing), this.toPixel, vertexRadius + 8);
      if (vIdx >= 0) {
        mode = 'vertex';
        dragIndex = vIdx;
      } else if (allowTranslate && shiftDown) {
        mode = 'translate';
        dragIndex = -1;
      } else {
        return;
      }
      rotateBefore = controller.enableRotate;
      controller.enableRotate = false;
      startLngLat = start;
      startGeometry = cloneGeometry(editing);
    }, Cesium.ScreenSpaceEventType.LEFT_DOWN);

    handler.setInputAction((movement: { endPosition: Cesium.Cartesian2 }) => {
      if (!mode || !startLngLat) return;
      const pixel = pixelOf(movement.endPosition);
      const cur = this.deps.pickLngLat(movement.endPosition);
      if (!pixel || !cur) return;
      const snap = this.findSnap(pixel, String(id));
      if (mode === 'vertex') {
        if (snap) {
          const pts = getEditableVertices(startGeometry);
          pts[dragIndex] = snap.lngLat;
          editing = setEditableVertices(startGeometry, pts);
        } else {
          editing = moveVertex(startGeometry, dragIndex, [cur[0] - startLngLat[0], cur[1] - startLngLat[1]]);
        }
      } else {
        const delta: LngLat = snap
          ? [snap.lngLat[0] - startLngLat[0], snap.lngLat[1] - startLngLat[1]]
          : [cur[0] - startLngLat[0], cur[1] - startLngLat[1]];
        editing = translateGeometry(startGeometry, delta);
      }
      redraw();
      emitGeometry();
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    handler.setInputAction(() => { stopDrag(); }, Cesium.ScreenSpaceEventType.LEFT_UP);

    if (opts.allowRemoveVertex !== false) {
      handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
        const pixel = pixelOf(movement.position);
        if (!pixel) return;
        const vIdx = findNearestVertexIndex(pixel, getEditableVertices(editing), this.toPixel, vertexRadius + 8);
        if (vIdx < 0) return;
        const next = removeVertex(editing, vIdx);
        if (!next) return;
        editing = next;
        redraw();
        emitGeometry();
      }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    }

    let active = true;
    const cleanup = () => {
      if (!active) return;
      active = false;
      stopDrag();
      handler.destroy();
      this.deps.viewer.canvas.removeEventListener('pointerdown', onPointerDown);
      for (const e of overlays) this.deps.viewer.entities.remove(e);
      overlays.length = 0;
      if (this.activeEdit === handle) this.activeEdit = null;
    };

    const handle: EditFeatureHandle = {
      id: opts.id ?? `cesium-edit-${id}`,
      getGeometry: () => active ? cloneGeometry(editing) : null,
      commit: () => {
        if (!active) return null;
        applyGeometry(target, editing, height);
        const feature = featureFromGeometry(target.id, properties, cloneGeometry(editing));
        cleanup();
        opts.onComplete?.(feature);
        this.deps.onEvent('featurechange', { id, layerId, feature });
        return feature;
      },
      cancel: () => {
        if (!active) return;
        cleanup();
        opts.onCancel?.();
      },
      destroy: () => handle.cancel(),
    };
    this.activeEdit = handle;
    return handle;
  }

  destroy(): void {
    this.activeEdit?.cancel();
    this.snapState?.handle.destroy();
  }
}
