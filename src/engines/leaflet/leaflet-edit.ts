/**
 * Leaflet 要素顶点编辑与吸附控制器（editFeature / snapToFeature）。
 * 编辑态使用独立 pane，提交时通过引擎的 commitFeature 写回源图层。
 */

import * as L from 'leaflet';
import type { GeoJsonFeature, GeoJsonGeometry, LngLat } from '../../types';
import type { EditFeatureHandle, EditFeatureOptions, SnapHandle, SnapOptions } from '../../types/interaction';
import { collectPositions } from '../../shared/geometry-analysis';
import { styleToPathOptions, toLatLng } from './leaflet-utils';
import type { LeafletLayerRecord } from './leaflet-layers';

export interface LeafletEditDeps {
  map: L.Map;
  getLayers(): LeafletLayerRecord[];
  commitFeature(layerId: string, feature: GeoJsonFeature): boolean;
  snapTarget?(lngLat: LngLat, opts: SnapOptions): LngLat | null;
}

let editSeq = 0;

/** 将几何拆为可编辑的折线/环序列，并记录回写路径 */
interface EditablePath {
  ring: LngLat[];
  /** 在 geometry.coordinates 中的层级索引 */
  path: number[];
  closed: boolean;
}

function editablePaths(geom: GeoJsonGeometry): EditablePath[] {
  const coords = (geom as unknown as { coordinates?: unknown }).coordinates;
  if (!coords) return [];
  const out: EditablePath[] = [];
  const push = (ring: unknown, path: number[], closed: boolean): void => {
    if (!Array.isArray(ring)) return;
    const pts: LngLat[] = ring
      .filter((p) => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number')
      .map((p) => [Number(p[0]), Number(p[1])] as LngLat);
    if (pts.length) out.push({ ring: pts, path, closed });
  };
  switch (geom.type) {
    case 'LineString': push(coords, [], false); break;
    case 'Polygon': (coords as unknown[]).forEach((r, i) => push(r, [i], true)); break;
    case 'MultiLineString': (coords as unknown[]).forEach((r, i) => push(r, [i], false)); break;
    case 'MultiPolygon':
      (coords as unknown[]).forEach((poly, i) =>
        (poly as unknown[]).forEach((r, j) => push(r, [i, j], true)));
      break;
    default: break;
  }
  return out;
}

function cloneGeometry(geom: GeoJsonGeometry): GeoJsonGeometry {
  return JSON.parse(JSON.stringify(geom)) as GeoJsonGeometry;
}

function writePaths(geom: GeoJsonGeometry, paths: EditablePath[]): GeoJsonGeometry {
  const next = cloneGeometry(geom);
  let root = (next as unknown as { coordinates: unknown }).coordinates;
  for (const p of paths) {
    if (!p.path.length) { root = p.ring; continue; }
    let target: unknown = root;
    for (let i = 0; i < p.path.length - 1; i++) target = (target as unknown[])[p.path[i]];
    (target as unknown[])[p.path[p.path.length - 1]] = p.ring;
  }
  if (!paths.some((p) => p.path.length === 0)) {
    (next as unknown as { coordinates: unknown }).coordinates = root;
  }
  return next;
}

function findFeature(
  layers: LeafletLayerRecord[],
  id: string,
  layerId?: string,
): { layerId: string; feature: GeoJsonFeature } | null {
  for (const rec of layers) {
    if (layerId && rec.id !== layerId) continue;
    if (rec.kind !== 'vector' || !rec.features) continue;
    const f = rec.features.find((x) => String(x.id) === id || String(x.properties?.id) === id);
    if (f) return { layerId: rec.id, feature: f };
  }
  return null;
}

function snapToTargets(
  lngLat: LngLat,
  layers: LeafletLayerRecord[],
  opts: SnapOptions,
  project: (ll: L.LatLngExpression) => L.Point,
  unproject: (pt: L.Point) => LngLat,
): LngLat | null {
  const tol = Math.max(1, opts.pixelTolerance ?? 10);
  const wantVertex = opts.type !== 'edge';
  const wantEdge = opts.type !== 'vertex';
  const cursor = project(toLatLng(lngLat));
  let best: { dist: number; point: LngLat } | null = null;
  const consider = (ll: LngLat): void => {
    const pt = project(toLatLng(ll));
    const dist = cursor.distanceTo(pt);
    if (dist <= tol && (!best || dist < best.dist)) best = { dist, point: unproject(pt) };
  };
  for (const rec of layers) {
    if (opts.layerIds?.length && !opts.layerIds.includes(rec.id)) continue;
    if (rec.kind !== 'vector' || !rec.features) continue;
    for (const f of rec.features) {
      if (!f.geometry) continue;
      for (const pos of collectPositions(f.geometry)) consider([pos[0], pos[1]] as LngLat);
      if (wantEdge) {
        for (const path of editablePaths(f.geometry)) {
          for (let i = 1; i < path.ring.length; i++) {
            const a = project(toLatLng(path.ring[i - 1]));
            const b = project(toLatLng(path.ring[i]));
            const dx = b.x - a.x; const dy = b.y - a.y;
            const len2 = dx * dx + dy * dy;
            if (!len2) continue;
            const t = Math.max(0, Math.min(1, ((cursor.x - a.x) * dx + (cursor.y - a.y) * dy) / len2));
            consider(unproject(L.point(a.x + t * dx, a.y + t * dy)) as unknown as LngLat);
          }
        }
      }
    }
  }
  void wantVertex;
  return best ? (best as { dist: number; point: LngLat }).point : null;
}

export class LeafletEditController {
  private active: EditFeatureHandle | null = null;
  private snap: SnapHandle | null = null;
  private snapMarker: L.CircleMarker | null = null;

  constructor(private readonly deps: LeafletEditDeps) {}

  editFeature(id: string, opts: EditFeatureOptions = {}): EditFeatureHandle {
    this.active?.cancel();
    const found = findFeature(this.deps.getLayers(), id, opts.layerId);
    if (!found) throw new Error(`未找到待编辑要素：${id}`);
    const { layerId, feature } = found;
    const original = cloneGeometry(feature.geometry as GeoJsonGeometry);
    const working = cloneGeometry(original);
    let paths = editablePaths(working);
    const group = L.layerGroup().addTo(this.deps.map);
    const pane = 'wgs-edit-pane';
    if (!this.deps.map.getPane(pane)) {
      const el = this.deps.map.createPane(pane);
      el.style.zIndex = '710';
      el.style.pointerEvents = 'none';
    }
    const handles: L.CircleMarker[] = [];
    let outline: L.Path | null = null;
    const resolved = opts.style ? styleToPathOptions(opts.style as never) : {};

    const render = (): void => {
      group.clearLayers();
      handles.length = 0;
      paths = editablePaths(working);
      pathLoop: for (const path of paths) {
        const latlngs = path.ring.map(toLatLng);
        if (path.closed && latlngs.length > 2) {
          outline = L.polygon(latlngs, { ...resolved, pane, fillOpacity: 0.12, weight: 2, color: '#2563eb' }).addTo(group);
        } else if (latlngs.length > 1) {
          outline = L.polyline(latlngs, { ...resolved, pane, weight: 2, color: '#2563eb' }).addTo(group);
        }
        for (let i = 0; i < path.ring.length; i++) {
          const ll = path.ring[i];
          const marker = L.circleMarker(toLatLng(ll), {
            pane, radius: opts.vertexRadius ?? 6, color: '#1d4ed8', fillColor: '#ffffff',
            fillOpacity: 1, weight: 2,
          }).addTo(group);
          const ringIdx = paths.indexOf(path);
          const vertexIdx = i;
          marker.on('drag', (ev: L.LeafletEvent) => {
            const p = (ev.target as L.CircleMarker).getLatLng();
            let next: LngLat = [p.lng, p.lat];
            if (this.snapEnabled) {
              const snapped = this.snapTarget(next);
              if (snapped) next = snapped;
            }
            const targetPath = paths[ringIdx];
            if (targetPath) targetPath.ring[vertexIdx] = next;
            applyGeometry();
          });
          marker.on('dblclick', (ev: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(ev);
            if (opts.allowRemoveVertex === false) return;
            const min = path.closed ? 3 : 2;
            const targetPath = paths[ringIdx];
            if (!targetPath || targetPath.ring.length <= min) return;
            const removed = targetPath.ring.splice(vertexIdx, 1)[0];
            if (path.closed && vertexIdx === 0) targetPath.ring[targetPath.ring.length - 1] = [...removed] as LngLat;
            applyGeometry();
          });
          handles.push(marker);
        }
      }
      if (opts.allowTranslate !== false && outline) {
        outline.on('dragstart', () => (outline as unknown as { _original?: EditablePath[] })._original = paths.map((p) => ({ ...p, ring: p.ring.map((r) => [...r] as LngLat) })));
        outline.on('drag', (ev: L.LeafletEvent) => {
          const marker = ev.target as L.Path;
          const orig = (marker as unknown as { _original?: EditablePath[] })._original;
          const start = (marker as unknown as { _dragStartLatLng?: L.LatLng })._dragStartLatLng;
          const now = (marker as unknown as { _latlng?: L.LatLng })._latlng;
          if (!orig || !start || !now) return;
          const dx = now.lng - start.lng; const dy = now.lat - start.lat;
          paths.forEach((p, idx) => {
            if (orig[idx]) p.ring = orig[idx].ring.map((r) => [r[0] + dx, r[1] + dy] as LngLat);
          });
          applyGeometry();
        });
      }
    };

    const applyGeometry = (): void => {
      (feature as { geometry: GeoJsonGeometry }).geometry = writePaths(working, paths);
      opts.onGeometryChange?.((feature as { geometry: GeoJsonGeometry }).geometry);
      render();
    };

    if (handles.length === 0 && feature.geometry?.type === 'Point') {
      const c = (feature.geometry as { coordinates: number[] }).coordinates;
      const marker = L.marker(toLatLng([c[0], c[1]]), { draggable: true, pane }).addTo(group);
      marker.on('drag', (ev: L.LeafletEvent) => {
        const p = (ev.target as L.Marker).getLatLng();
        (feature as { geometry: GeoJsonGeometry }).geometry = { type: 'Point', coordinates: [p.lng, p.lat] } as GeoJsonGeometry;
        opts.onGeometryChange?.((feature as { geometry: GeoJsonGeometry }).geometry);
      });
    } else {
      render();
    }
    for (const h of handles) (h as unknown as { dragging?: { enable(): void } }).dragging?.enable();
    if (outline) (outline as unknown as { dragging?: { enable(): void } }).dragging?.enable();

    const handle: EditFeatureHandle = {
      id: opts.id ?? `edit-${++editSeq}`,
      getGeometry: () => cloneGeometry((feature as { geometry: GeoJsonGeometry }).geometry),
      commit: () => {
        this.deps.commitFeature(layerId, feature);
        group.remove();
        this.active = null;
        opts.onComplete?.(feature);
        return feature;
      },
      cancel: () => {
        (feature as { geometry: GeoJsonGeometry }).geometry = original;
        group.remove();
        this.active = null;
        opts.onCancel?.();
      },
      destroy: () => {
        group.remove();
        this.active = null;
      },
    };
    this.active = handle;
    return handle;
  }

  private snapTarget(lngLat: LngLat): LngLat | null {
    const map = this.deps.map;
    const project = (ll: L.LatLngExpression) => map.latLngToContainerPoint(ll);
    const unproject = (pt: L.Point) => {
      const ll = map.containerPointToLatLng(pt);
      return [ll.lng, ll.lat] as LngLat;
    };
    return snapToTargets(lngLat, this.deps.getLayers(), this.snapOpts, project, unproject);
  }

  private snapOpts: SnapOptions = {};
  private snapEnabled = false;

  snapToFeature(opts: SnapOptions = {}): SnapHandle {
    this.snap?.destroy();
    this.snapOpts = { ...opts };
    let enabled = opts.enabled !== false;
    this.snapEnabled = enabled;
    const show = (pt: LngLat | null): void => {
      this.snapMarker?.remove();
      this.snapMarker = null;
      if (!pt || !enabled) return;
      const pane = 'wgs-edit-pane';
      if (!this.deps.map.getPane(pane)) {
        const el = this.deps.map.createPane(pane);
        el.style.zIndex = '710';
        el.style.pointerEvents = 'none';
      }
      this.snapMarker = L.circleMarker(toLatLng(pt), {
        pane, radius: 7, color: '#f59e0b', weight: 2, fillOpacity: 0.25,
      }).addTo(this.deps.map);
    };
    const onMove = (ev: L.LeafletMouseEvent): void => {
      if (!enabled) return;
      show(this.snapTarget([ev.latlng.lng, ev.latlng.lat]));
    };
    this.deps.map.on('mousemove', onMove);
    const handle: SnapHandle = {
      id: opts.id ?? `snap-${++editSeq}`,
      enable: () => { enabled = true; this.snapEnabled = true; },
      disable: () => { enabled = false; this.snapEnabled = false; show(null); },
      update: (next) => {
        this.snapOpts = { ...this.snapOpts, ...next };
        if (next.enabled !== undefined) { enabled = next.enabled; this.snapEnabled = enabled; }
        if (!enabled) show(null);
      },
      destroy: () => {
        this.snapEnabled = false;
        this.deps.map.off('mousemove', onMove);
        show(null);
      },
    };
    this.snap = handle;
    return handle;
  }

  destroy(): void {
    this.active?.cancel();
    this.snap?.destroy();
    this.snapMarker?.remove();
  }
}
