/** Cesium 交互能力：量测、绘制、查询、悬停提示、右键菜单、弹窗、要素高亮 */

import * as Cesium from 'cesium';
import type {
  ContextMenuItem, ContextMenuOptions, ContextMenuHandle,
  DrawHandle, DrawOptions, DrawType,
  HighlightHandle, HighlightOptions,
  LngLat, PickedFeature, PickOptions, PopupHandle, PopupOptions,
  TooltipHandle, TooltipOptions, Bounds, GeoJsonFeature,
} from '../../types';
import { SdkError } from '../../types/common';
import { fromCartesian3, parseColor, toCartesian3 } from './cesium-utils';
import { stringifyWkt } from '../../shared/wkt-parser';

const EARTH_RADIUS = 6378137;

export interface CesiumInteractionDeps {
  viewer: Cesium.Viewer;
  mapHost: HTMLElement;
  getLayerIdOfEntity?: (entity: Cesium.Entity) => string | undefined;
  onEvent: (event: string, payload?: unknown) => void;
}

function geodesicDistance(a: LngLat, b: LngLat): number {
  return new Cesium.EllipsoidGeodesic(
    Cesium.Cartographic.fromDegrees(a[0], a[1]),
    Cesium.Cartographic.fromDegrees(b[0], b[1]),
  ).surfaceDistance;
}

function sphericalPolygonArea(ring: LngLat[]): number {
  if (ring.length < 3) return 0;
  const rad = Math.PI / 180;
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    sum += ((q[0] - p[0]) * rad) * (Math.sin(p[1] * rad) + Math.sin(q[1] * rad)) / 2;
  }
  return Math.abs(sum) * EARTH_RADIUS * EARTH_RADIUS;
}

function pointInBounds(p: LngLat, b: Bounds): boolean {
  return p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
}

export class CesiumInteractionController {
  private activeEntities: Cesium.Entity[] = [];
  private activeHandler: Cesium.ScreenSpaceEventHandler | null = null;
  private popups = new Map<string, HTMLDivElement>();
  private tooltips = new Map<string, HTMLDivElement>();
  private menus = new Map<string, HTMLDivElement>();
  private highlights = new Map<string, HighlightHandle>();
  private seq = 0;

  constructor(private readonly deps: CesiumInteractionDeps) {}

  /** 屏幕坐标 → 地表经纬度（优先 pickPosition 支持 3D Tiles/地形） */
  pickLngLat(position: Cesium.Cartesian2): LngLat | null {
    const { viewer } = this.deps;
    let cartesian: Cesium.Cartesian3 | undefined = viewer.scene.pickPosition(position);
    if (!cartesian) {
      const ray = viewer.camera.getPickRay(position);
      if (ray) cartesian = viewer.scene.globe.pick(ray, viewer.scene);
    }
    const hit = cartesian as Cesium.Cartesian3 | undefined;
    if (!hit) return null;
    const c = fromCartesian3(hit);
    return [c.lng, c.lat];
  }

  pickFeature(pixel: number[], _opts?: PickOptions): PickedFeature | null {
    if (pixel.length < 2) return null;
    const picked = this.deps.viewer.scene.pick(new Cesium.Cartesian2(pixel[0], pixel[1]));
    if (!picked || !(picked.id instanceof Cesium.Entity)) return null;
    const entity = picked.id as Cesium.Entity;
    const properties = entity.properties instanceof Cesium.PropertyBag
      ? ((entity.properties.getValue(Cesium.JulianDate.now()) as Record<string, unknown>) ?? {})
      : {};
    const ll = this.pickLngLat(new Cesium.Cartesian2(pixel[0], pixel[1])) ?? [0, 0];
    const geometryType = entity.polyline ? 'LineString' : entity.polygon ? 'Polygon' : entity.position ? 'Point' : 'Unknown';
    return {
      feature: { type: 'Feature', id: entity.id, geometry: null as never, properties },
      layerId: this.deps.getLayerIdOfEntity?.(entity),
      geometryType,
      pixel: [pixel[0], pixel[1]],
      ...({ lngLat: ll } as Record<string, unknown>),
    } as unknown as PickedFeature;
  }

  private clearActive(): void {
    this.activeHandler?.destroy();
    this.activeHandler = null;
    for (const e of this.activeEntities) this.deps.viewer.entities.remove(e);
    this.activeEntities = [];
  }

  private addMeasurePoint(p: LngLat): Cesium.Entity {
    const e = this.deps.viewer.entities.add({
      position: toCartesian3(p, 0),
      point: { pixelSize: 8, color: Cesium.Color.WHITE, outlineColor: Cesium.Color.fromCssColorString('#2468f2'), outlineWidth: 2 },
    });
    this.activeEntities.push(e);
    return e;
  }

  private formatDistance(m: number): string {
    return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m.toFixed(1)} m`;
  }

  private formatArea(m2: number): string {
    return m2 >= 1e6 ? `${(m2 / 1e6).toFixed(3)} km²` : `${m2.toFixed(1)} m²`;
  }

  measureDistance(opts: Record<string, unknown> = {}): { destroy(): void } {
    this.clearActive();
    const points: LngLat[] = [];
    const line = this.deps.viewer.entities.add({
      polyline: {
        positions: new Cesium.CallbackProperty(() =>
          Cesium.Cartesian3.fromDegreesArrayHeights(points.flatMap((p) => [p[0], p[1], 0])), false),
        width: 3,
        material: Cesium.Color.fromCssColorString('#2468f2'),
      },
    });
    const label = this.deps.viewer.entities.add({
      position: new Cesium.CallbackProperty(() => points.length ? toCartesian3(points[points.length - 1], 0) : undefined, false) as unknown as Cesium.CallbackPositionProperty,
      label: {
        text: new Cesium.CallbackProperty(() => {
          let total = 0;
          for (let i = 1; i < points.length; i++) total += geodesicDistance(points[i - 1], points[i]);
          return this.formatDistance(total);
        }, false),
        font: '13px sans-serif',
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString('#0f172acc'),
        fillColor: Cesium.Color.WHITE,
        pixelOffset: new Cesium.Cartesian2(0, -18),
      },
    });
    this.activeEntities.push(line, label);
    const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.scene.canvas);
    this.activeHandler = handler;
    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      const ll = this.pickLngLat(movement.position);
      if (!ll) return;
      points.push(ll);
      this.addMeasurePoint(ll);
      let total = 0;
      for (let i = 1; i < points.length; i++) total += geodesicDistance(points[i - 1], points[i]);
      const text = this.formatDistance(total);
      (opts.onSuccess as ((s: string) => void) | undefined)?.(text);
      this.deps.onEvent('measure', { type: 'distance', text, points: [...points] });
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    handler.setInputAction(() => {
      if (points.length >= 2) handler.destroy();
    }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    return { destroy: () => this.clearActive() };
  }

  measureArea(opts: Record<string, unknown> = {}): { destroy(): void } {
    this.clearActive();
    const points: LngLat[] = [];
    const polygon = this.deps.viewer.entities.add({
      polygon: {
        hierarchy: new Cesium.CallbackProperty(() =>
          points.length >= 3
            ? new Cesium.PolygonHierarchy(Cesium.Cartesian3.fromDegreesArray(points.flatMap((p) => [p[0], p[1]])))
            : undefined, false),
        material: Cesium.Color.fromCssColorString('#2468f2').withAlpha(0.25),
        outline: true,
        outlineColor: Cesium.Color.fromCssColorString('#2468f2'),
        height: 0,
      },
    });
    const label = this.deps.viewer.entities.add({
      position: new Cesium.CallbackProperty(() => points.length ? toCartesian3(points[points.length - 1], 0) : undefined, false) as unknown as Cesium.CallbackPositionProperty,
      label: {
        text: new Cesium.CallbackProperty(() => this.formatArea(sphericalPolygonArea(points)), false),
        font: '13px sans-serif', showBackground: true, pixelOffset: new Cesium.Cartesian2(0, -18),
      },
    });
    this.activeEntities.push(polygon, label);
    const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.scene.canvas);
    this.activeHandler = handler;
    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      const ll = this.pickLngLat(movement.position);
      if (!ll) return;
      points.push(ll);
      this.addMeasurePoint(ll);
      const text = this.formatArea(sphericalPolygonArea(points));
      (opts.onSuccess as ((s: string) => void) | undefined)?.(text);
      this.deps.onEvent('measure', { type: 'area', text, points: [...points] });
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    handler.setInputAction(() => {
      if (points.length >= 3) handler.destroy();
    }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    return { destroy: () => this.clearActive() };
  }

  measureAngle(opts: Record<string, unknown> = {}): void {
    this.clearActive();
    const points: LngLat[] = [];
    const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.scene.canvas);
    this.activeHandler = handler;
    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      const ll = this.pickLngLat(movement.position);
      if (!ll) return;
      points.push(ll);
      this.addMeasurePoint(ll);
      if (points.length === 3) {
        const v1 = [points[0][0] - points[1][0], points[0][1] - points[1][1]];
        const v2 = [points[2][0] - points[1][0], points[2][1] - points[1][1]];
        const dot = v1[0] * v2[0] + v1[1] * v2[1];
        const len = Math.hypot(...v1) * Math.hypot(...v2);
        const deg = len > 0 ? (Math.acos(Math.max(-1, Math.min(1, dot / len))) * 180) / Math.PI : 0;
        const text = `${deg.toFixed(2)}°`;
        (opts.onSuccess as ((s: string) => void) | undefined)?.(text);
        this.deps.onEvent('measure', { type: 'angle', text, points: [...points] });
        this.clearActive();
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  }

  /** 交互式绘制点/线/面 */
  draw(opts: DrawOptions = {}): DrawHandle {
    this.clearActive();
    const features: GeoJsonFeature[] = [];
    let type: DrawType = opts.type ?? 'polygon';
    const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.scene.canvas);
    this.activeHandler = handler;
    const points: LngLat[] = [];
    const flush = (): void => {
      if (!points.length) return;
      let geometry: GeoJsonFeature['geometry'] = null;
      if ((type === 'point' || type === 'circle') && points.length >= 1) {
        geometry = { type: 'Point', coordinates: points[0] };
      } else if (type === 'line' && points.length >= 2) {
        geometry = { type: 'LineString', coordinates: points.map((p) => [p[0], p[1]]) };
      } else if ((type === 'polygon' || type === 'rectangle') && points.length >= 3) {
        geometry = { type: 'Polygon', coordinates: [[...points.map((p) => [p[0], p[1]]), [points[0][0], points[0][1]]]] };
      }
      if (geometry) {
        const feature: GeoJsonFeature = { type: 'Feature', properties: {}, geometry };
        features.push(feature);
        this.deps.onEvent('draw', feature);
        (opts.onDraw as ((f: GeoJsonFeature, wkt: string) => void) | undefined)?.(feature, stringifyWkt(feature.geometry));
      }
      points.length = 0;
      this.clearActive();
    };
    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      const ll = this.pickLngLat(movement.position);
      if (!ll) return;
      if (type === 'point' || type === 'circle') {
        points.push(ll);
        flush();
        return;
      }
      points.push(ll);
      const e = this.deps.viewer.entities.add({
        position: toCartesian3(ll, 0),
        point: { pixelSize: 7, color: Cesium.Color.fromCssColorString('#22c55e') },
      });
      this.activeEntities.push(e);
      if (points.length >= 2) {
        const line = this.deps.viewer.entities.add({
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(points.flatMap((p) => [p[0], p[1], 0])),
            width: 2,
            material: Cesium.Color.fromCssColorString('#22c55e'),
          },
        });
        this.activeEntities.push(line);
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    handler.setInputAction(() => { if (points.length) flush(); }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

    return {
      id: `draw-${++this.seq}`,
      type,
      getType: () => type,
      setType: (t: DrawType) => { type = t; points.length = 0; },
      getFeatures: () => [...features],
      toWkt: () => features.map((f) => stringifyWkt(f.geometry)).filter(Boolean),
      undo: () => {
        const removed = features.pop();
        if (removed) this.deps.onEvent('draw:undo', removed);
      },
      clear: () => { features.length = 0; points.length = 0; this.clearActive(); },
      destroy: () => { this.clearActive(); },
    };
  }

  queryByPoint(lng: number, lat: number, opts: Record<string, unknown> = {}): unknown[] {
    const results: Array<{ id: unknown; properties: Record<string, unknown>; lngLat: LngLat }> = [];
    const now = Cesium.JulianDate.now();
    for (let di = 0; di < this.deps.viewer.dataSources.length; di++) {
      const ds = this.deps.viewer.dataSources.get(di);
      if (!ds) continue;
      for (const e of ds.entities.values) {
        const props = e.properties instanceof Cesium.PropertyBag
          ? ((e.properties.getValue(now) as Record<string, unknown>) ?? {})
          : {};
        const pos = e.position?.getValue(now) as Cesium.Cartesian3 | undefined;
        if (pos) {
          const c = fromCartesian3(pos);
          if (Math.hypot((c.lng - lng) * 111320, (c.lat - lat) * 111320) < Number(opts.tolerance ?? 500)) {
            results.push({ id: e.id, properties: props, lngLat: [c.lng, c.lat] });
          }
        }
      }
    }
    (opts.onSuccess as ((r: unknown[]) => void) | undefined)?.(results);
    return results;
  }

  queryByBox(bounds: Bounds, opts: Record<string, unknown> = {}): unknown[] {
    const results: Array<{ id: unknown; properties: Record<string, unknown>; lngLat: LngLat }> = [];
    const now = Cesium.JulianDate.now();
    for (let di = 0; di < this.deps.viewer.dataSources.length; di++) {
      const ds = this.deps.viewer.dataSources.get(di);
      if (!ds) continue;
      for (const e of ds.entities.values) {
        const pos = e.position?.getValue(now) as Cesium.Cartesian3 | undefined;
        if (!pos) continue;
        const c = fromCartesian3(pos);
        const ll: LngLat = [c.lng, c.lat];
        if (!pointInBounds(ll, bounds)) continue;
        const props = e.properties instanceof Cesium.PropertyBag
          ? ((e.properties.getValue(now) as Record<string, unknown>) ?? {})
          : {};
        results.push({ id: e.id, properties: props, lngLat: ll });
      }
    }
    (opts.onSuccess as ((r: unknown[]) => void) | undefined)?.(results);
    return results;
  }

  hoverTooltip(opts: TooltipOptions = {}): TooltipHandle {
    const id = `tooltip-${++this.seq}`;
    const el = document.createElement('div');
    el.className = 'wgs-cesium-tooltip';
    el.style.cssText = 'position:absolute;z-index:20;pointer-events:none;background:#0f172aee;color:#fff;padding:4px 8px;border-radius:4px;font-size:12px;display:none;white-space:nowrap;';
    this.deps.mapHost.appendChild(el);
    this.tooltips.set(id, el);
    const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.scene.canvas);
    handler.setInputAction((movement: { endPosition: Cesium.Cartesian2 }) => {
      const picked = this.deps.viewer.scene.pick(movement.endPosition);
      if (!(picked?.id instanceof Cesium.Entity)) { el.style.display = 'none'; return; }
      const entity = picked.id;
      const props = entity.properties instanceof Cesium.PropertyBag
        ? ((entity.properties.getValue(Cesium.JulianDate.now()) as Record<string, unknown>) ?? {})
        : {};
      const template = opts.title;
      el.textContent = typeof template === 'function'
        ? template(props)
        : typeof template === 'string'
          ? template.replace(/\{([^}]+)\}/g, (_, k: string) => String(props[k.trim()] ?? ''))
          : String(props.name ?? props.title ?? entity.name ?? entity.id ?? '');
      const rect = this.deps.mapHost.getBoundingClientRect();
      el.style.left = `${movement.endPosition.x + 12}px`;
      el.style.top = `${movement.endPosition.y + 12}px`;
      el.style.display = 'block';
      void rect;
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    return {
      id,
      update: (patch) => { if (patch.title !== undefined) opts.title = patch.title; },
      hide: () => { el.style.display = 'none'; },
      destroy: () => { handler.destroy(); el.remove(); this.tooltips.delete(id); },
    };
  }

  addContextMenu(items: ContextMenuItem[], _opts: ContextMenuOptions = {}): ContextMenuHandle {
    const id = `menu-${++this.seq}`;
    const el = document.createElement('div');
    el.className = 'wgs-cesium-context-menu';
    el.style.cssText = 'position:absolute;z-index:30;min-width:140px;background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:6px;padding:4px 0;display:none;box-shadow:0 8px 24px #0006;';
    this.deps.mapHost.appendChild(el);
    this.menus.set(id, el);
    let currentItems = items;
    const render = (): void => {
      el.innerHTML = '';
      for (const item of currentItems) {
        if (item.divider) {
          const hr = document.createElement('div');
          hr.style.cssText = 'height:1px;background:#334155;margin:4px 0;';
          el.appendChild(hr);
          continue;
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = item.label;
        btn.disabled = Boolean(item.disabled);
        btn.style.cssText = 'display:block;width:100%;text-align:left;border:0;background:transparent;color:inherit;padding:6px 12px;cursor:pointer;font-size:12px;';
        btn.onclick = () => {
          item.onClick?.({
            lngLat: (el.dataset.lng ?? '0,0').split(',').map(Number) as LngLat,
            pixel: (el.dataset.pixel ?? '0,0').split(',').map(Number) as [number, number],
          });
          el.style.display = 'none';
        };
        el.appendChild(btn);
      }
    };
    render();
    const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.scene.canvas);
    this.activeHandler = handler;
    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      const ll = this.pickLngLat(movement.position);
      el.dataset.lng = ll ? `${ll[0]},${ll[1]}` : '0,0';
      el.dataset.pixel = `${movement.position.x},${movement.position.y}`;
      el.style.left = `${movement.position.x}px`;
      el.style.top = `${movement.position.y}px`;
      el.style.display = 'block';
    }, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
    const handle: ContextMenuHandle = {
      id,
      show: (pixel, ctx) => {
        el.dataset.pixel = `${pixel[0]},${pixel[1]}`;
        if (ctx?.lngLat) el.dataset.lng = `${ctx.lngLat[0]},${ctx.lngLat[1]}`;
        el.style.left = `${pixel[0]}px`;
        el.style.top = `${pixel[1]}px`;
        el.style.display = 'block';
      },
      hide: () => { el.style.display = 'none'; },
      update: (next) => { currentItems = next; render(); },
      destroy: () => { handler.destroy(); el.remove(); this.menus.delete(id); },
    };
    void _opts;
    return handle;
  }

  addPopup(lngLat: LngLat, html: string, opts: PopupOptions = {}): PopupHandle {
    const id = `popup-${++this.seq}`;
    const el = document.createElement('div');
    el.className = 'wgs-cesium-popup';
    el.style.cssText = 'position:absolute;z-index:25;max-width:280px;background:#fff;color:#0f172a;border:1px solid #cbd5e1;border-radius:6px;padding:8px 10px;box-shadow:0 6px 20px #0003;font-size:12px;transform:translate(-50%,-100%);';
    el.innerHTML = html;
    this.deps.mapHost.appendChild(el);
    this.popups.set(id, el);
    if (!opts.multiple) {
      for (const [otherId, other] of this.popups) {
        if (otherId !== id) { other.remove(); this.popups.delete(otherId); }
      }
    }
    const position = (ll: LngLat): void => {
      const cartesian = toCartesian3(ll, 0);
      const screen = Cesium.SceneTransforms.worldToWindowCoordinates(this.deps.viewer.scene, cartesian);
      const host = this.deps.mapHost.getBoundingClientRect();
      if (screen) {
        el.style.left = `${screen.x - host.left}px`;
        el.style.top = `${screen.y - host.top - 8}px`;
      }
    };
    position(lngLat);
    this.deps.viewer.scene.postRender.addEventListener(position);
    return {
      id,
      remove: () => {
        this.deps.viewer.scene.postRender.removeEventListener(position);
        el.remove();
        this.popups.delete(id);
      },
      update: (nextHtml: string) => { el.innerHTML = nextHtml; },
      setPosition: position,
    };
  }

  highlight(target: Cesium.Entity | string, _opts: HighlightOptions = {}): HighlightHandle | null {
    let entity = typeof target === 'string'
      ? this.deps.viewer.entities.getById(target)
      : target;
    if (!entity) {
      for (let di = 0; di < this.deps.viewer.dataSources.length; di++) {
      const ds = this.deps.viewer.dataSources.get(di);
      if (!ds) continue;
        const found = ds.entities.getById(String(target));
        if (found) { entity = found; break; }
      }
    }
    if (!entity) return null;
    const original = {
      point: entity.point?.color,
      polyline: entity.polyline?.material,
      polygon: entity.polygon?.material,
    };
    const styleObj = (typeof _opts.style === 'object' ? _opts.style : {}) as Record<string, unknown>;
    const accent = parseColor(styleObj.color ?? (styleObj.fill as unknown), Cesium.Color.fromCssColorString('#facc15'));
    if (entity.point) entity.point.color = new Cesium.ConstantProperty(accent);
    if (entity.polyline) entity.polyline.material = new Cesium.ColorMaterialProperty(accent);
    if (entity.polygon) entity.polygon.material = new Cesium.ColorMaterialProperty(accent.withAlpha(0.6));
    const id = `highlight-${++this.seq}`;
    const clear = (): void => {
      if (entity?.point) entity.point.color = original.point;
      if (entity?.polyline && original.polyline) entity.polyline.material = original.polyline;
      if (entity?.polygon && original.polygon) entity.polygon.material = original.polygon;
    };
    const handle: HighlightHandle = {
      id,
      featureId: String(entity.id ?? target),
      clear,
      remove: () => { clear(); this.highlights.delete(id); },
    };
    this.highlights.set(id, handle);
    return handle;
  }

  destroy(): void {
    this.clearActive();
    for (const el of this.popups.values()) el.remove();
    for (const el of this.tooltips.values()) el.remove();
    for (const el of this.menus.values()) el.remove();
    this.popups.clear();
    this.tooltips.clear();
    this.menus.clear();
    this.highlights.clear();
  }
}

export function unsupported(name: string, alternative?: string): never {
  throw new SdkError(
    'CAPABILITY_UNSUPPORTED',
    `Cesium 引擎暂未实现 ${name}${alternative ? `；${alternative}` : '；请关注后续版本或使用 OL 引擎'}`,
    { context: { engine: 'cesium', capability: name } },
  );
}
