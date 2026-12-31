/**
 * MapLibre 要素编辑与吸附：顶点拖拽、整体平移、双击删点、顶点/边像素吸附，commit 写回源图层。
 * 使用 map.project / map.unproject 与临时 GeoJSON 编辑层，天然兼容 bearing / pitch 视图。
 */

import type * as maplibregl from 'maplibre-gl';
import type {
  EditFeatureHandle, EditFeatureOptions, GeoJsonFeature, GeoJsonGeometry,
  LngLat, SnapHandle, SnapOptions,
} from '../../types';
import { nextId, whenStyleReady } from './maplibre-utils';
import type { MapLibreLayerManager, MapLibreLayerRecord } from './maplibre-layers';

type MLMap = maplibregl.Map;

export interface MapLibreEditDeps {
  map: MLMap;
  mapHost: HTMLElement;
  layers: MapLibreLayerManager;
  commitFeature(layerId: string, feature: GeoJsonFeature): boolean;
}

const PIXEL_SNAP = 12;

const isPosition = (v: unknown): v is LngLat =>
  Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number';

/** 返回原始坐标环引用（而非拷贝）：编辑时修改环中顶点会直接写回要素几何 */
function geometryPositions(geom: GeoJsonGeometry | null | undefined): LngLat[][] {
  const rings: LngLat[][] = [];
  if (!geom) return rings;
  if (isPosition(geom.coordinates)) {
    rings.push([geom.coordinates as LngLat]);
    return rings;
  }
  const walk = (coords: unknown): void => {
    if (!Array.isArray(coords) || !coords.length) return;
    if (coords.every(isPosition)) {
      rings.push(coords as LngLat[]);
      return;
    }
    coords.forEach(walk);
  };
  walk(geom.coordinates);
  return rings;
}

export class MapLibreEditController {
  private active: {
    handle: EditFeatureHandle;
    feature: GeoJsonFeature;
    layerId: string;
    sourceId: string;
    layerIds: string[];
    dirty: boolean;
    cleanup(): void;
  } | null = null;
  private snap: { enabled: boolean; tolerance: number; layerIds?: readonly string[] } = { enabled: false, tolerance: PIXEL_SNAP };
  private readonly snapMarker: HTMLDivElement;

  constructor(private readonly deps: MapLibreEditDeps) {
    this.snapMarker = document.createElement('div');
    this.snapMarker.className = 'wgs-ml-snap-indicator';
    this.snapMarker.style.cssText = 'position:absolute;width:10px;height:10px;border:2px solid #f59e0b;border-radius:50%;background:#fff;pointer-events:none;display:none;z-index:30;transform:translate(-50%,-50%);';
    deps.mapHost.appendChild(this.snapMarker);
  }

  private candidates(layerIds?: readonly string[]): { vertices: LngLat[]; edges: Array<[LngLat, LngLat]> } {
    const vertices: LngLat[] = [];
    const edges: Array<[LngLat, LngLat]> = [];
    const records = this.deps.layers.getAll();
    for (const rec of records) {
      if (layerIds && !layerIds.includes(rec.id)) continue;
      if (!rec.features) continue;
      for (const f of rec.features.features) {
        for (const ring of geometryPositions(f.geometry)) {
          ring.forEach((p) => vertices.push(p));
          for (let i = 0; i < ring.length - 1; i++) edges.push([ring[i], ring[i + 1]]);
        }
      }
    }
    return { vertices, edges };
  }

  /** 顶点与边像素吸附，返回吸附后的经纬度；exclude 可传要素 id 或要素本身，避免拖拽时吸回自身顶点 */
  snapPoint(ll: LngLat, exclude?: string | GeoJsonFeature): LngLat {
    if (!this.snap.enabled) {
      this.snapMarker.style.display = 'none';
      return ll;
    }
    const map = this.deps.map;
    const px = map.project(ll as never);
    const excluded = new Set<string>();
    if (typeof exclude === 'string') {
      for (const rec of this.deps.layers.getAll()) {
        for (const f of rec.features?.features ?? []) {
          if (String(f.id) === exclude || String(f.properties?.id ?? '') === exclude) {
            for (const ring of geometryPositions(f.geometry)) ring.forEach((p) => excluded.add(p.join(',')));
          }
        }
      }
    } else if (exclude) {
      for (const ring of geometryPositions(exclude.geometry)) ring.forEach((p) => excluded.add(p.join(',')));
    }
    const { vertices, edges } = this.candidates(this.snap.layerIds);
    let best: { dist: number; pos: LngLat } | null = null;
    // 顶点优先：距候选顶点在容差内时直接吸附到顶点
    for (const p of vertices) {
      if (excluded.has(p.join(','))) continue;
      const q = map.project(p as never);
      const d = Math.hypot(q.x - px.x, q.y - px.y);
      if (d <= this.snap.tolerance && (!best || d < best.dist)) best = { dist: d, pos: p };
    }
    // 边吸附：将鼠标像素投影到候选线段，容差内返回投影点对应的经纬度
    if (!best) {
      for (const [a, b] of edges) {
        if (excluded.has(a.join(',')) && excluded.has(b.join(','))) continue;
        const qa = map.project(a as never);
        const qb = map.project(b as never);
        const vx = qb.x - qa.x, vy = qb.y - qa.y;
        const len2 = vx * vx + vy * vy;
        if (len2 < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((px.x - qa.x) * vx + (px.y - qa.y) * vy) / len2));
        const fx = qa.x + t * vx, fy = qa.y + t * vy;
        const d = Math.hypot(fx - px.x, fy - px.y);
        if (d <= this.snap.tolerance && (!best || d < best.dist)) {
          const geo = map.unproject([fx, fy] as never);
          best = { dist: d, pos: [geo.lng, geo.lat] };
        }
      }
    }
    if (best) {
      const q = map.project(best.pos as never);
      this.snapMarker.style.left = `${q.x}px`;
      this.snapMarker.style.top = `${q.y}px`;
      this.snapMarker.style.display = 'block';
      return best.pos;
    }
    this.snapMarker.style.display = 'none';
    return ll;
  }

  snapToFeature(opts: SnapOptions = {}): SnapHandle {
    this.snap = { enabled: true, tolerance: opts.pixelTolerance ?? PIXEL_SNAP, layerIds: opts.layerIds };
    return {
      id: opts.id ?? nextId('snap'),
      enable: () => { this.snap.enabled = true; },
      disable: () => { this.snap.enabled = false; this.snapMarker.style.display = 'none'; },
      update: (next) => {
        this.snap.enabled = Boolean(next.enabled ?? true);
        if (next.pixelTolerance !== undefined) this.snap.tolerance = next.pixelTolerance;
        if (next.layerIds !== undefined) this.snap.layerIds = next.layerIds;
      },
      destroy: () => {
        this.snap.enabled = false;
        this.snapMarker.style.display = 'none';
      },
    };
  }

  editFeature(id: string, opts: EditFeatureOptions = {}): EditFeatureHandle {
    this.active?.cleanup();
    const map = this.deps.map;
    let found: { rec: MapLibreLayerRecord; feature: GeoJsonFeature } | null = null;
    for (const rec of this.deps.layers.getAll()) {
      if (opts.layerId && rec.id !== opts.layerId) continue;
      const f = rec.features?.features.find((x) => String(x.id) === id || x.properties?.id === id);
      if (f) { found = { rec, feature: f }; break; }
    }
    if (!found) {
      throw new Error(`未找到可编辑要素：${id}`);
    }
    const { rec, feature } = found;
    const layerId = rec.id;
    const cloned: GeoJsonFeature = JSON.parse(JSON.stringify(feature)) as GeoJsonFeature;
    // 吸附排除集只取编辑开始时的原始顶点；若把实时 cloned 全部排除，吸附到参考点后的坐标会在下一帧被当作自身顶点排除
    const excludeSelf: GeoJsonFeature = JSON.parse(JSON.stringify(feature)) as GeoJsonFeature;
    const sourceId = nextId('wgs-edit-src');
    const editLids = [`${sourceId}-fill`, `${sourceId}-line`, `${sourceId}-circle`];
    const fc = (): GeoJsonFeatureCollectionLike => ({
      type: 'FeatureCollection', features: [cloned],
    });
    whenStyleReady(map, () => {
      if (!map.getSource(sourceId)) map.addSource(sourceId, { type: 'geojson', data: fc() as never });
      if (!map.getLayer(editLids[0])) map.addLayer({ id: editLids[0], type: 'fill', source: sourceId, paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.25 } } as never);
      if (!map.getLayer(editLids[1])) map.addLayer({ id: editLids[1], type: 'line', source: sourceId, paint: { 'line-color': '#f59e0b', 'line-width': 3, 'line-dasharray': [2, 1] } } as never);
      if (!map.getLayer(editLids[2])) map.addLayer({ id: editLids[2], type: 'circle', source: sourceId, paint: { 'circle-radius': 7, 'circle-color': '#fff', 'circle-stroke-color': '#f59e0b', 'circle-stroke-width': 2.5 } } as never);
    });

    type RingRef = { ring: LngLat[]; index: number };
    const rings: RingRef[] = geometryPositions(cloned.geometry).map((ring) => ({ ring, index: 0 }));
    let dragging: { ring: LngLat[]; index: number; moved: boolean } | null = null;
    let panStart: { x: number; y: number; snapshot: LngLat[][]; moved?: boolean } | null = null;

    const updateSource = (): void => {
      // Point / MultiPoint 的坐标数组本身是单值而非坐标环，需把编辑后的顶点写回几何
      if (cloned.geometry?.type === 'Point' && rings.length) {
        cloned.geometry.coordinates = [...rings[0].ring[0]] as LngLat;
      } else if (cloned.geometry?.type === 'MultiPoint') {
        cloned.geometry.coordinates = rings.map((r) => [...r.ring[0]] as LngLat);
      }
      (map.getSource(sourceId) as maplibregl.GeoJSONSource)?.setData(fc() as never);
      opts.onGeometryChange?.(cloned.geometry);
    };

    const nearestVertex = (px: { x: number; y: number }): { ring: LngLat[]; index: number; dist: number } | null => {
      let best: { ring: LngLat[]; index: number; dist: number } | null = null;
      for (const r of rings) {
        r.ring.forEach((p, i) => {
          const q = map.project(p as never);
          const d = Math.hypot(q.x - px.x, q.y - px.y);
          if (d <= 14 && (!best || d < best.dist)) best = { ring: r.ring, index: i, dist: d };
        });
      }
      return best;
    };

    const onDown = (e: maplibregl.MapMouseEvent): void => {
      const hit = nearestVertex(e.point);
      if (hit) {
        dragging = { ring: hit.ring, index: hit.index, moved: false };
        map.dragPan.disable();
      } else if (opts.allowTranslate !== false) {
        panStart = { x: e.point.x, y: e.point.y, snapshot: rings.map((r) => r.ring.map((p) => [...p] as LngLat)) };
      }
    };
    const onMove = (e: maplibregl.MapMouseEvent): void => {
      if (dragging) {
        const raw = map.unproject([e.point.x, e.point.y] as never);
        dragging.ring[dragging.index] = this.snapPoint([raw.lng, raw.lat], excludeSelf);
        dragging.moved = true;
        updateSource();
      } else if (panStart) {
        const dx = e.point.x - panStart.x;
        const dy = e.point.y - panStart.y;
        rings.forEach((r, ri) => {
          const base = panStart!.snapshot[ri];
          r.ring.forEach((_p, i) => {
            const q = map.project(base[i] as never);
            const ll = map.unproject([q.x + dx, q.y + dy] as never);
            r.ring[i] = [ll.lng, ll.lat];
          });
        });
        panStart.moved = true;
        updateSource();
      } else {
        // 悬停顶点时提前禁用 dragPan，避免 mousedown 时 MapLibre 的拖拽平移先于编辑接管手势
        const hit = nearestVertex(e.point);
        if (hit) {
          map.dragPan.disable();
          map.getCanvas().style.cursor = 'move';
        } else {
          map.dragPan.enable();
          map.getCanvas().style.cursor = '';
        }
      }
    };
    const onUp = (): void => {
      dragging = null;
      panStart = null;
      map.dragPan.enable();
    };
    const onDblClick = (e: maplibregl.MapMouseEvent): void => {
      const hit = nearestVertex(e.point);
      if (!hit) return;
      e.preventDefault();
      const ring = hit.ring;
      if (ring.length > 4) {
        ring.splice(hit.index, 1);
        if (cloned.geometry && (cloned.geometry.type === 'Polygon' || cloned.geometry.type === 'MultiPolygon')) {
          const first = ring[0], last = ring[ring.length - 1];
          if (first[0] !== last[0] || first[1] !== last[1]) ring.push([...first] as LngLat);
        }
        updateSource();
      }
    };
    map.on('mousedown', onDown);
    map.on('mousemove', onMove);
    map.on('mouseup', onUp);
    map.on('dblclick', onDblClick);

    const cleanup = (): void => {
      map.off('mousedown', onDown);
      map.off('mousemove', onMove);
      map.off('mouseup', onUp);
      map.off('dblclick', onDblClick);
      map.dragPan.enable();
      map.getCanvas().style.cursor = '';
      editLids.forEach((lid) => { if (map.getLayer(lid)) map.removeLayer(lid); });
      if (map.getSource(sourceId)) map.removeSource(sourceId);
      this.snapMarker.style.display = 'none';
      if (this.active?.cleanup === cleanup) this.active = null;
    };
    const handle: EditFeatureHandle = {
      id: opts.id ?? nextId('edit'),
      getGeometry: () => cloned.geometry,
      commit: () => {
        const ok = this.deps.commitFeature(layerId, cloned);
        if (ok) opts.onComplete?.(cloned);
        cleanup();
        return ok ? cloned : null;
      },
      cancel: () => { opts.onCancel?.(); cleanup(); },
      destroy: cleanup,
    };
    this.active = { handle, feature: cloned, layerId, sourceId, layerIds: editLids, dirty: false, cleanup };
    return handle;
  }

  destroy(): void {
    this.active?.cleanup();
    this.snapMarker.remove();
  }
}

type GeoJsonFeatureCollectionLike = {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
};
