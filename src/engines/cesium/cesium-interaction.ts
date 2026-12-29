/** Cesium 交互能力：量测、绘制、查询、悬停提示、右键菜单、弹窗、要素高亮 */

import * as Cesium from 'cesium';
import type {
  ContextMenuItem, ContextMenuOptions, ContextMenuHandle,
  DrawHandle, DrawOptions, DrawType,
  EditFeatureHandle, EditFeatureOptions, SnapHandle, SnapOptions,
  HighlightHandle, HighlightOptions,
  LngLat, PickedFeature, PickOptions, PopupHandle, PopupOptions,
  TooltipHandle, TooltipOptions, Bounds, GeoJsonFeature,
} from '../../types';
import { SdkError } from '../../types/common';
import { CesiumEditController } from './cesium-edit';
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

/** 恒向线方位角（0–360°，与 Mars3D measureUtil.getAngle / turf.rhumbBearing 一致） */
function rhumbBearing(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180;
  const lat1 = a[1] * rad;
  const lat2 = b[1] * rad;
  const dLng = (b[0] - a[0]) * rad;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) / rad) + 360) % 360;
}

/** 从起点沿正北方向推进 distance 米的点，用于方位角参考虚线 */
function northPoint(a: LngLat, distance: number): LngLat {
  return [a[0], a[1] + (distance / EARTH_RADIUS) * (180 / Math.PI)];
}

/** 多边形标签定位点（顶点均值；小范围球面足够准确） */
function polygonCenter(ring: LngLat[]): LngLat {
  if (!ring.length) return [0, 0];
  let x = 0;
  let y = 0;
  for (const p of ring) { x += p[0]; y += p[1]; }
  return [x / ring.length, y / ring.length];
}

export class CesiumInteractionController {
  /** 当前绘制/量测过程中的临时实体（结束时清除） */
  private activeEntities: Cesium.Entity[] = [];
  /** 已完成量测的持久实体（点/线/面/标签），由 clearMeasurements 统一清除 */
  private measureEntities: Cesium.Entity[] = [];
  private activeHandler: Cesium.ScreenSpaceEventHandler | null = null;
  /** 交互过程中创建的浮层，与绘制状态互不干扰 */
  private popups = new Map<string, HTMLDivElement>();
  private tooltips = new Map<string, HTMLDivElement>();
  private menus = new Map<string, HTMLDivElement>();
  private highlights = new Map<string, HighlightHandle>();
  private seq = 0;
  private readonly edit: CesiumEditController;

  constructor(private readonly deps: CesiumInteractionDeps) {
    // Viewer 默认双击会缩放到选中要素，导致绘制/量测双击结束时相机突然「下钻」；
    // 移除该默认动作后，由当前激活的绘制/量测 handler 自行接管 LEFT_DOUBLE_CLICK。
    this.deps.viewer.screenSpaceEventHandler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    this.edit = new CesiumEditController({
      viewer: deps.viewer,
      getLayerIdOfEntity: deps.getLayerIdOfEntity,
      onEvent: deps.onEvent,
      addInternal: (options) => this.addInternal(options),
      isInternalEntity: (entity) => this.isInternalEntity(entity),
      pickLngLat: (position) => this.pickLngLat(position),
    });
  }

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

  /** 结束当前交互监听，但保留已绘制的临时/结果实体（用于量测完成） */
  private finishActive(): void {
    this.activeHandler?.destroy();
    this.activeHandler = null;
  }

  /** 交互产生的实体统一标记，避免被要素点选弹窗误当成业务数据 */
  private addInternal(options: Cesium.Entity.ConstructorOptions): Cesium.Entity {
    const e = this.deps.viewer.entities.add(options);
    (e as Cesium.Entity & { _wgsInternal?: boolean })._wgsInternal = true;
    return e;
  }

  isInternalEntity(entity: Cesium.Entity): boolean {
    return Boolean((entity as Cesium.Entity & { _wgsInternal?: boolean })._wgsInternal);
  }

  /** 仿 Mars3D 量测标签：白字黑描边、半透明底、不随地形遮挡、随距离缩放 */
  private createMeasureLabel(
    text: string | Cesium.CallbackProperty,
    position: Cesium.Cartesian3 | Cesium.CallbackPositionProperty,
  ): Cesium.Entity {
    return this.addInternal({
      position,
      label: {
        text,
        font: 'bold 13px "Microsoft YaHei", "PingFang SC", sans-serif',
        fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.fromCssColorString('#000000'),
        outlineWidth: 3,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString('#0f172acc'),
        backgroundPadding: new Cesium.Cartesian2(7, 5),
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        pixelOffset: new Cesium.Cartesian2(0, -12),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        scaleByDistance: new Cesium.NearFarScalar(1000, 1.0, 800000, 0.6),
      },
    });
  }

  /** 将本次量测实体从临时集合转入持久结果集合 */
  private persistMeasurement(entities: Cesium.Entity[]): void {
    for (const e of entities) {
      const idx = this.activeEntities.indexOf(e);
      if (idx >= 0) this.activeEntities.splice(idx, 1);
      this.measureEntities.push(e);
    }
  }

  /** 清除全部持久量测结果（点/线/面/标签） */
  clearMeasurements(): void {
    const { viewer } = this.deps;
    if (!viewer.isDestroyed()) {
      for (const e of this.measureEntities) viewer.entities.remove(e);
    }
    this.measureEntities = [];
  }

  private clearActive(): void {
    this.finishActive();
    const { viewer } = this.deps;
    if (!viewer.isDestroyed()) {
      for (const e of this.activeEntities) viewer.entities.remove(e);
    }
    this.activeEntities = [];
  }

  /** 将绘制完成的要素作为持久实体上图（不受绘制结束清理影响） */
  private addResultEntity(feature: GeoJsonFeature, style?: unknown): Cesium.Entity {
    const spec = (typeof style === 'function'
      ? (style as (f: GeoJsonFeature) => Record<string, unknown>)(feature)
      : style) as Record<string, unknown> | undefined;
    const stroke = parseColor(
      spec?.lineColor ?? spec?.fillOutlineColor ?? spec?.circleStrokeColor,
      Cesium.Color.fromCssColorString('#ea580c'),
    );
    const fill = parseColor(
      spec?.fillColor ?? spec?.circleColor,
      Cesium.Color.fromCssColorString('#ea580c').withAlpha(0.28),
    );
    const width = Number(spec?.lineWidth ?? spec?.circleStrokeWidth ?? 2.5);
    const g = feature.geometry;
    if (g?.type === 'Point') {
      return this.addInternal({
        position: toCartesian3(g.coordinates as LngLat, 1),
        point: {
          pixelSize: Math.max(6, Number(spec?.circleRadius ?? 7) * 2),
          color: fill, outlineColor: Cesium.Color.WHITE, outlineWidth: 2,
        },
      });
    }
    if (g?.type === 'LineString') {
      return this.addInternal({
        polyline: {
          positions: Cesium.Cartesian3.fromDegreesArrayHeights(
            (g.coordinates as LngLat[]).flatMap((p) => [p[0], p[1], 1])),
          width, material: stroke,
        },
      });
    }
    if (g?.type === 'Polygon') {
      const outer = (g.coordinates as LngLat[][])[0] ?? [];
      return this.addInternal({
        polygon: {
          hierarchy: new Cesium.PolygonHierarchy(
            Cesium.Cartesian3.fromDegreesArrayHeights(outer.flatMap((p) => [p[0], p[1], 1]))),
          material: fill, outline: true, outlineColor: stroke,
          perPositionHeight: true,
        },
      });
    }
    return this.addInternal({});
  }

  private addMeasurePoint(p: LngLat, border = '#2468f2'): Cesium.Entity {
    const e = this.addInternal({
      position: toCartesian3(p, 1),
      point: { pixelSize: 8, color: Cesium.Color.WHITE, outlineColor: Cesium.Color.fromCssColorString(border), outlineWidth: 2 },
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
    const vertexEntities: Cesium.Entity[] = [];
    let cursor: LngLat | null = null;
    const line = this.addInternal({
      polyline: {
        positions: new Cesium.CallbackProperty(() => {
          const pts = cursor && points.length ? [...points, cursor] : points;
          return pts.length >= 2
            ? Cesium.Cartesian3.fromDegreesArrayHeights(pts.flatMap((p) => [p[0], p[1], 1]))
            : undefined;
        }, false),
        width: 3,
        material: Cesium.Color.fromCssColorString('#2563eb'),
      },
    });
    const label = this.createMeasureLabel(
      new Cesium.CallbackProperty(() => {
        const pts = cursor && points.length ? [...points, cursor] : points;
        let total = 0;
        for (let i = 1; i < pts.length; i++) total += geodesicDistance(pts[i - 1], pts[i]);
        return this.formatDistance(total);
      }, false),
      new Cesium.CallbackProperty(() => {
        const last = cursor ?? points[points.length - 1];
        return last ? toCartesian3(last, 1) : undefined;
      }, false) as unknown as Cesium.CallbackPositionProperty,
    );
    this.activeEntities.push(line, label);
    const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.scene.canvas);
    this.activeHandler = handler;
    handler.setInputAction((movement: { endPosition: Cesium.Cartesian2 }) => {
      cursor = this.pickLngLat(movement.endPosition);
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      const ll = this.pickLngLat(movement.position);
      if (!ll) return;
      points.push(ll);
      vertexEntities.push(this.addMeasurePoint(ll));
      let total = 0;
      for (let i = 1; i < points.length; i++) total += geodesicDistance(points[i - 1], points[i]);
      const text = this.formatDistance(total);
      (opts.onSuccess as ((s: string) => void) | undefined)?.(text);
      this.deps.onEvent('measure', { type: 'distance', text, points: [...points] });
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    handler.setInputAction(() => {
      if (points.length < 2) return;
      // 冻结为常量属性，避免 points 清空后 CallbackProperty 使结果消失
      const finalPts = [...points];
      line.polyline!.positions = new Cesium.ConstantProperty(Cesium.Cartesian3.fromDegreesArrayHeights(
        finalPts.flatMap((p) => [p[0], p[1], 1]))) as unknown as Cesium.PositionProperty;
      let total = 0;
      for (let i = 1; i < finalPts.length; i++) total += geodesicDistance(finalPts[i - 1], finalPts[i]);
      label.label!.text = new Cesium.ConstantProperty(this.formatDistance(total));
      label.position = new Cesium.ConstantPositionProperty(toCartesian3(finalPts[finalPts.length - 1], 1));
      this.persistMeasurement([line, label, ...vertexEntities]);
      points.length = 0;
      cursor = null;
      this.finishActive();
    }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    return { destroy: () => this.clearMeasurements() };
  }

  measureArea(opts: Record<string, unknown> = {}): { destroy(): void } {
    this.clearActive();
    const points: LngLat[] = [];
    const vertexEntities: Cesium.Entity[] = [];
    let cursor: LngLat | null = null;
    // 与 Mars3D 水平面积一致的青色半透明填充 + 黄色描边
    const polygon = this.addInternal({
      polygon: {
        hierarchy: new Cesium.CallbackProperty(() => {
          const pts = cursor && points.length >= 2 ? [...points, cursor] : points;
          return pts.length >= 3
            ? new Cesium.PolygonHierarchy(
              Cesium.Cartesian3.fromDegreesArrayHeights(pts.flatMap((p) => [p[0], p[1], 1])))
            : undefined;
        }, false),
        material: Cesium.Color.fromCssColorString('#00fff2').withAlpha(0.4),
        outline: true,
        outlineColor: Cesium.Color.fromCssColorString('#fafa5a'),
        outlineWidth: 2,
        perPositionHeight: true,
      },
    });
    const label = this.createMeasureLabel(
      new Cesium.CallbackProperty(() => {
        const pts = cursor && points.length >= 2 ? [...points, cursor] : points;
        return pts.length >= 3 ? '面积: ' + this.formatArea(sphericalPolygonArea(pts)) : '';
      }, false),
      new Cesium.CallbackProperty(() => {
        const pts = cursor && points.length >= 2 ? [...points, cursor] : points;
        return pts.length >= 3 ? toCartesian3(polygonCenter(pts), 1) : undefined;
      }, false) as unknown as Cesium.CallbackPositionProperty,
    );
    this.activeEntities.push(polygon, label);
    const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.scene.canvas);
    this.activeHandler = handler;
    handler.setInputAction((movement: { endPosition: Cesium.Cartesian2 }) => {
      cursor = this.pickLngLat(movement.endPosition);
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      const ll = this.pickLngLat(movement.position);
      if (!ll) return;
      points.push(ll);
      vertexEntities.push(this.addMeasurePoint(ll, '#fafa5a'));
      const text = this.formatArea(sphericalPolygonArea(points));
      (opts.onSuccess as ((s: string) => void) | undefined)?.(text);
      this.deps.onEvent('measure', { type: 'area', text, points: [...points] });
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    handler.setInputAction(() => {
      if (points.length < 3) return;
      const text = this.formatArea(sphericalPolygonArea(points));
      (opts.onSuccess as ((s: string) => void) | undefined)?.(text);
      // 冻结为常量属性，避免 points 清空后 CallbackProperty 使面积面/标签消失
      const finalPts = [...points];
      polygon.polygon!.hierarchy = new Cesium.ConstantProperty(new Cesium.PolygonHierarchy(
        Cesium.Cartesian3.fromDegreesArrayHeights(finalPts.flatMap((p) => [p[0], p[1], 1]))));
      label.label!.text = new Cesium.ConstantProperty('面积: ' + text);
      label.position = new Cesium.ConstantPositionProperty(toCartesian3(polygonCenter(finalPts), 1));
      this.persistMeasurement([polygon, label, ...vertexEntities]);
      points.length = 0;
      cursor = null;
      this.finishActive();
    }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    return { destroy: () => this.clearMeasurements() };
  }

  /**
   * 方位角测量（参考 Mars3D MeasureAngle）：起点→终点箭头线 + 正北红色虚线 +
   * 「角度 / 距离」标签，两点即完成；传 opts.mode = 'interior' 可切回三点夹角模式。
   */
  measureAngle(opts: Record<string, unknown> = {}): void {
    this.clearActive();
    if (opts.mode === 'interior') {
      this.measureInteriorAngle(opts);
      return;
    }
    const start: LngLat[] = [];
    const vertexEntities: Cesium.Entity[] = [];
    let end: LngLat | null = null;
    const vecLine = this.addInternal({
      polyline: {
        positions: new Cesium.CallbackProperty(() =>
          end && start.length
            ? Cesium.Cartesian3.fromDegreesArrayHeights([start[0][0], start[0][1], 1, end[0], end[1], 1])
            : undefined, false),
        width: 5,
        material: new Cesium.PolylineArrowMaterialProperty(Cesium.Color.fromCssColorString('#ebe967')),
      },
    });
    const northLine = this.addInternal({
      polyline: {
        positions: new Cesium.CallbackProperty(() => {
          if (!end || !start.length) return undefined;
          const np = northPoint(start[0], geodesicDistance(start[0], end));
          return Cesium.Cartesian3.fromDegreesArrayHeights([start[0][0], start[0][1], 1, np[0], np[1], 1]);
        }, false),
        width: 2,
        material: new Cesium.PolylineDashMaterialProperty({
          color: Cesium.Color.fromCssColorString('#ef4444'), dashLength: 10,
        }),
      },
    });
    const label = this.createMeasureLabel(
      new Cesium.CallbackProperty(() => {
        if (!end || !start.length) return '';
        const bearing = rhumbBearing(start[0], end);
        return `角度: ${bearing.toFixed(1)}°\n距离: ${this.formatDistance(geodesicDistance(start[0], end))}`;
      }, false),
      new Cesium.CallbackProperty(() =>
        end ? toCartesian3(end, 1) : undefined, false) as unknown as Cesium.CallbackPositionProperty,
    );
    this.activeEntities.push(vecLine, northLine, label);
    const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.scene.canvas);
    this.activeHandler = handler;
    handler.setInputAction((movement: { endPosition: Cesium.Cartesian2 }) => {
      if (start.length) end = this.pickLngLat(movement.endPosition);
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      const ll = this.pickLngLat(movement.position);
      if (!ll) return;
      if (!start.length) {
        start.push(ll);
        vertexEntities.push(this.addMeasurePoint(ll, '#ebe967'));
        return;
      }
      end = ll;
      vertexEntities.push(this.addMeasurePoint(ll, '#ebe967'));
      const bearing = rhumbBearing(start[0], end);
      const text = `${bearing.toFixed(1)}°`;
      (opts.onSuccess as ((s: string) => void) | undefined)?.(text);
      this.deps.onEvent('measure', { type: 'angle', text, bearing, points: [start[0], end] });
      this.persistMeasurement([vecLine, northLine, label, ...vertexEntities]);
      this.clearActive();
      this.measureAngle(opts); // 连续测下一组方位角
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    handler.setInputAction(() => { this.clearActive(); }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  }

  /** 三点夹角模式（兼容 OL 同构语义），在 ENU 切平面内计算精确夹角并保留图形 */
  private measureInteriorAngle(opts: Record<string, unknown>): void {
    const points: LngLat[] = [];
    const vertexEntities: Cesium.Entity[] = [];
    let cursor: LngLat | null = null;
    const angleOf = (pts: LngLat[]): number => {
      if (pts.length < 3) return 0;
      const [a, v, c] = pts;
      const enu = Cesium.Transforms.eastNorthUpToFixedFrame(toCartesian3(v, 0));
      const inv = Cesium.Matrix4.inverseTransformation(enu, new Cesium.Matrix4());
      const local = (p: LngLat) => Cesium.Matrix4.multiplyByPoint(inv, toCartesian3(p, 0), new Cesium.Cartesian3());
      const o = local(v);
      const v1 = Cesium.Cartesian3.subtract(local(a), o, new Cesium.Cartesian3());
      const v2 = Cesium.Cartesian3.subtract(local(c), o, new Cesium.Cartesian3());
      return Cesium.Math.toDegrees(Cesium.Cartesian3.angleBetween(v1, v2));
    };
    const line = this.addInternal({
      polyline: {
        positions: new Cesium.CallbackProperty(() => {
          const pts = cursor && points.length ? [...points, cursor] : points;
          return pts.length >= 2
            ? Cesium.Cartesian3.fromDegreesArrayHeights(pts.flatMap((p) => [p[0], p[1], 1]))
            : undefined;
        }, false),
        width: 3,
        material: Cesium.Color.fromCssColorString('#f59e0b'),
      },
    });
    const label = this.createMeasureLabel(
      new Cesium.CallbackProperty(() => {
        const pts = cursor && points.length ? [...points, cursor] : points;
        return pts.length >= 3 ? `夹角: ${angleOf(pts).toFixed(2)}°` : '';
      }, false),
      new Cesium.CallbackProperty(() =>
        points.length >= 2 ? toCartesian3(points[1], 1) : undefined, false) as unknown as Cesium.CallbackPositionProperty,
    );
    this.activeEntities.push(line, label);
    const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.scene.canvas);
    this.activeHandler = handler;
    handler.setInputAction((movement: { endPosition: Cesium.Cartesian2 }) => {
      cursor = this.pickLngLat(movement.endPosition);
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      const ll = this.pickLngLat(movement.position);
      if (!ll) return;
      points.push(ll);
      vertexEntities.push(this.addMeasurePoint(ll, '#f59e0b'));
      if (points.length === 3) {
        const text = `${angleOf(points).toFixed(2)}°`;
        (opts.onSuccess as ((s: string) => void) | undefined)?.(text);
        this.deps.onEvent('measure', { type: 'angle', text, points: [...points] });
        this.persistMeasurement([line, label, ...vertexEntities]);
        this.clearActive();
        this.measureInteriorAngle(opts);
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    handler.setInputAction(() => { this.clearActive(); }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  }

  /** 交互式绘制点/线/面/圆/矩形，带实时橡皮筋预览与持久结果上图 */
  draw(opts: DrawOptions = {}): DrawHandle {
    this.clearActive();
    const features: GeoJsonFeature[] = [];
    const resultEntities: Cesium.Entity[] = [];
    let type: DrawType = opts.type ?? 'polygon';
    const points: LngLat[] = [];
    let cursor: LngLat | null = null;

    const circleRing = (center: LngLat, edge: LngLat): LngLat[] => {
      const radius = geodesicDistance(center, edge);
      const latRad = (center[1] * Math.PI) / 180;
      const dLat = (radius / EARTH_RADIUS) * (180 / Math.PI);
      const dLng = dLat / Math.max(0.01, Math.cos(latRad));
      const ring: LngLat[] = [];
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        ring.push([center[0] + dLng * Math.cos(a), center[1] + dLat * Math.sin(a)]);
      }
      return ring;
    };

    const previewRing = (): LngLat[] | null => {
      if (type === 'circle' && points.length >= 1 && cursor) return circleRing(points[0], cursor);
      if (type === 'rectangle' && points.length >= 1 && cursor) {
        const a = points[0], b = cursor;
        return [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]], [a[0], a[1]]];
      }
      if ((type === 'polygon' || type === 'line') && points.length >= 1 && cursor) return [...points, cursor];
      return null;
    };

    const buildGeometry = (): GeoJsonFeature['geometry'] => {
      if (type === 'point' && points.length >= 1) return { type: 'Point', coordinates: points[0] };
      if (type === 'circle' && points.length >= 2) {
        return { type: 'Polygon', coordinates: [circleRing(points[0], points[1])] };
      }
      if (type === 'rectangle' && points.length >= 2) {
        const a = points[0], b = points[1];
        return { type: 'Polygon', coordinates: [[[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]], [a[0], a[1]]]] };
      }
      if (type === 'line' && points.length >= 2) {
        return { type: 'LineString', coordinates: points.map((p) => [p[0], p[1]]) };
      }
      if (type === 'polygon' && points.length >= 3) {
        return { type: 'Polygon', coordinates: [[...points.map((p) => [p[0], p[1]]), [points[0][0], points[0][1]]]] };
      }
      return null;
    };

    const startSession = (): void => {
      this.clearActive();
      if (type === 'none') return;
      const previewLine = this.addInternal({
        polyline: {
          positions: new Cesium.CallbackProperty(() => {
            const ring = previewRing();
            const pts = ring ?? points;
            return pts.length >= 2
              ? Cesium.Cartesian3.fromDegreesArrayHeights(pts.flatMap((p) => [p[0], p[1], 1]))
              : undefined;
          }, false),
          width: 2.5,
          material: Cesium.Color.fromCssColorString('#22c55e'),
        },
      });
      const previewPoly = this.addInternal({
        polygon: {
          hierarchy: new Cesium.CallbackProperty(() => {
            const ring = previewRing();
            const pts = ring ?? points;
            if (type === 'line' || type === 'point') return undefined;
            return pts.length >= 3
              ? new Cesium.PolygonHierarchy(
                Cesium.Cartesian3.fromDegreesArrayHeights(pts.flatMap((p) => [p[0], p[1], 1])))
              : undefined;
          }, false),
          material: Cesium.Color.fromCssColorString('#22c55e').withAlpha(0.2),
          outline: true,
          outlineColor: Cesium.Color.fromCssColorString('#22c55e'),
          perPositionHeight: true,
        },
      });
      this.activeEntities.push(previewLine, previewPoly);

      const handler = new Cesium.ScreenSpaceEventHandler(this.deps.viewer.scene.canvas);
      this.activeHandler = handler;
      handler.setInputAction((movement: { endPosition: Cesium.Cartesian2 }) => {
        cursor = this.pickLngLat(movement.endPosition);
      }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
      handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
        const ll = this.pickLngLat(movement.position);
        if (!ll) return;
        if (type === 'point') {
          points.push(ll);
          finish();
          return;
        }
        if ((type === 'circle' || type === 'rectangle') && points.length >= 1) {
          points.push(ll);
          finish();
          return;
        }
        points.push(ll);
        const e = this.addInternal({
          position: toCartesian3(ll, 1),
          point: { pixelSize: 7, color: Cesium.Color.fromCssColorString('#22c55e') },
        });
        this.activeEntities.push(e);
      }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
      handler.setInputAction(() => { if (points.length) finish(); }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    };

    const finish = (): void => {
      if (!points.length) return;
      const geometry = buildGeometry();
      if (geometry) {
        const feature: GeoJsonFeature = { type: 'Feature', properties: {}, geometry };
        features.push(feature);
        const entity = this.addResultEntity(feature, opts.style);
        resultEntities.push(entity);
        const wkt = stringifyWkt(geometry);
        this.deps.onEvent('draw', feature);
        opts.onDraw?.(feature, wkt);
        opts.onDrawEnd?.(feature, wkt);
      }
      points.length = 0;
      cursor = null;
      if (opts.continuous === false) this.clearActive();
      else startSession();
    };

    const removeResults = (): void => {
      const { viewer } = this.deps;
      for (const e of resultEntities) {
        if (!viewer.isDestroyed()) viewer.entities.remove(e);
      }
      resultEntities.length = 0;
    };

    startSession();
    return {
      id: `draw-${++this.seq}`,
      type,
      getType: () => type,
      setType: (t: DrawType) => {
        type = t;
        points.length = 0;
        cursor = null;
        startSession();
      },
      getFeatures: () => [...features],
      toWkt: () => features.map((f) => stringifyWkt(f.geometry)).filter(Boolean),
      undo: () => {
        const removed = features.pop();
        const entity = resultEntities.pop();
        if (entity && !this.deps.viewer.isDestroyed()) {
          this.deps.viewer.entities.remove(entity);
        }
        if (removed) this.deps.onEvent('draw:undo', removed);
      },
      clear: () => {
        removeResults();
        features.length = 0;
        points.length = 0;
        cursor = null;
        this.clearActive();
      },
      destroy: () => {
        removeResults();
        this.clearActive();
      },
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
      if (!(picked?.id instanceof Cesium.Entity) || this.isInternalEntity(picked.id)) {
        el.style.display = 'none';
        return;
      }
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

  addPopup(lngLatInput: LngLat, html: string, opts: PopupOptions = {}): PopupHandle {
    let lngLat = lngLatInput;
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
    // postRender 会把 Cesium 事件对象作为参数传入，不能直接复用 setPosition(ll) 的签名
    const follow = (): void => position(lngLat);
    this.deps.viewer.scene.postRender.addEventListener(follow);
    return {
      id,
      remove: () => {
        this.deps.viewer.scene.postRender.removeEventListener(follow);
        el.remove();
        this.popups.delete(id);
      },
      update: (nextHtml: string) => { el.innerHTML = nextHtml; },
      setPosition: (next: LngLat) => { lngLat = next; position(next); },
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

  editFeature(id: string, opts: EditFeatureOptions = {}): EditFeatureHandle {
    return this.edit.editFeature(id, opts);
  }

  snapToFeature(opts: SnapOptions = {}): SnapHandle {
    return this.edit.snapToFeature(opts);
  }

  destroy(): void {
    this.edit.destroy();
    this.clearActive();
    this.clearMeasurements();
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
