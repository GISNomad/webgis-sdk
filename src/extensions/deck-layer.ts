/**
 * 大数据可视化 · deck.gl WebGL 叠加渲染层
 * 非底图引擎，通过 map 实例接入；同步 OL 视图状态，所有图层共享一个 Deck 实例。
 * addL7Layer 按类型映射到等价 deck.gl 图层，避免引入第二套 WebGL 运行时。
 */

import { Deck, MapView, type Layer, type PickingInfo } from '@deck.gl/core';
import {
  ScatterplotLayer,
  ArcLayer,
  LineLayer,
  PolygonLayer,
  IconLayer,
  TextLayer,
  PathLayer,
  GeoJsonLayer,
} from '@deck.gl/layers';
import { TileLayer, TripsLayer } from '@deck.gl/geo-layers';
import { HeatmapLayer, ScreenGridLayer, HexagonLayer } from '@deck.gl/aggregation-layers';
import { mercatorToLonLat } from '../shared/web-mercator';

import { SdkError, type EventHandler, type LngLat } from '../types';
import type { DeckDataInput, DeckDataRecord, DeckLayerHandle, DeckLayerOptions, DeckPickInfo, L7LayerOptions } from '../types/deck';
import { removeOverlayListener, type OverlayHost, type OverlayHostMap } from '../shared/overlay-host';

export interface DeckHost extends OverlayHost {}

interface DeckEntry {
  id: string;
  layer: Layer;
  onHover?: EventHandler;
  onClick?: EventHandler;
}

let seq = 0;
const nextId = (prefix: string, id?: string) => id ?? `${prefix}-${++seq}`;

/** 将 CSS / 数组颜色归一化为 deck.gl RGBA 数组 */
export function colorToRgba(value: unknown, fallback: [number, number, number, number] = [56, 189, 248, 220]): [number, number, number, number] {
  if (Array.isArray(value) && value.length >= 3) {
    return [Number(value[0]), Number(value[1]), Number(value[2]), value.length >= 4 ? Number(value[3]) : 255];
  }
  if (typeof value === 'string') {
    const hex = value.trim().replace('#', '');
    if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex)) {
      return [
        parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16),
        hex.length === 8 ? parseInt(hex.slice(6, 8), 16) : 255,
      ];
    }
    if (/^[0-9a-f]{3}$/i.test(hex)) {
      return [
        parseInt(hex[0] + hex[0], 16), parseInt(hex[1] + hex[1], 16), parseInt(hex[2] + hex[2], 16), 255,
      ];
    }
    const m = value.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?/);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Math.round(Number(m[4]) * 255) : 255];
  }
  if (typeof value === 'function') return fallback;
  return fallback;
}

export function normalizeData(data: DeckDataInput): unknown {
  if (typeof data === 'string') return data;
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object' && 'type' in data && data.type === 'FeatureCollection') return data;
  return data ? [data] : [];
}

function accessor<T>(value: unknown, fallback: T): T | ((d: DeckDataRecord) => T) {
  if (typeof value === 'function') return value as (d: DeckDataRecord) => T;
  return value === undefined ? fallback : value as T;
}

function getPosition(d: DeckDataRecord, index: number): [number, number] {
  const p = d.position ?? d.source ?? d.target ?? (Array.isArray(d.path) ? d.path[0] : undefined);
  if (Array.isArray(p) && p.length >= 2) return [Number(p[0]), Number(p[1])];
  return [116.397, 39.908 + index * 0.0001];
}

export class DeckLayerExtension {
  private host: DeckHost;
  private deck: Deck<MapView> | null = null;
  private container: HTMLDivElement | null = null;
  private entries = new Map<string, DeckEntry>();
  private syncView = true;
  private viewState = { longitude: 116.397, latitude: 39.908, zoom: 10, pitch: 0, bearing: 0 };
  private animFrame: number | null = null;
  private postrender = () => {
    if (this.syncView) this.syncMapView();
  };
  private destroyed = false;

  constructor(host: DeckHost) {
    this.host = host;
    host.map.on('postrender', this.postrender);
  }

  initDeckLayer(_map?: OverlayHostMap, opts: DeckLayerOptions = {}): DeckLayerHandle {
    const id = nextId('deck', opts.id);
    this.syncView = opts.syncView !== false;
    this.disposeDeck(false);
    const viewport = this.host.map.getViewport();
    const container = (opts.container as HTMLDivElement | undefined) ?? this.createOverlay(viewport, opts.pointerEvents);
    this.container = container;
    this.syncMapView();
    const deck = new Deck<MapView>({
      parent: container,
      views: new MapView({ id: 'map' }),
      viewState: this.viewState,
      useDevicePixels: opts.useDevicePixels ?? true,
      deviceProps: ((opts as Record<string, unknown>).deviceProps
        ?? { webgl: { alpha: true, preserveDrawingBuffer: true, antialias: false } }) as never,
      style: { backgroundColor: 'transparent', pointerEvents: opts.pointerEvents ?? 'none' },
      layers: [],
      getCursor: () => 'grab',
      onHover: (info) => this.dispatch('hover', info),
      onClick: (info) => this.dispatch('click', info),
      onError: (err) => this.host.emit('error', { api: 'deck', error: err }),
    });
    this.deck = deck;
    return {
      id,
      deck,
      getLayer: (layerId) => this.entries.get(layerId)?.layer,
      setProps: (props) => deck.setProps(props),
      redraw: () => deck.redraw(),
      remove: () => this.disposeDeckLayer(),
    };
  }

  private createOverlay(viewport?: HTMLElement, pointerEvents: 'auto' | 'none' = 'none'): HTMLDivElement {
    let el = viewport?.querySelector<HTMLDivElement>('.wgs-deck-overlay');
    if (!el) {
      el = document.createElement('div');
      el.className = 'wgs-deck-overlay';
      viewport?.appendChild(el);
    }
    Object.assign(el.style, {
      position: 'absolute', inset: '0', pointerEvents, zIndex: '6', background: 'transparent',
    });
    return el;
  }

  private ensureDeck(): Deck<MapView> {
    if (!this.deck) this.initDeckLayer(this.host.map);
    return this.deck!;
  }

  private syncMapView(): void {
    const overlay = this.host.map.getOverlayView?.();
    let next = this.viewState;
    if (overlay?.deck) {
      next = overlay.deck;
    } else {
      const view = this.host.map.getView?.();
      const center = view?.getCenter ? mercatorToLonLat(view.getCenter() ?? [0, 0]) : ([0, 0] as LngLat);
      next = {
        longitude: center[0],
        latitude: center[1],
        zoom: Math.max(0, (view as unknown as { getZoom?: () => number | undefined })?.getZoom?.() ?? 0),
        pitch: 0,
        bearing: -((view?.getRotation?.() ?? 0) * 180) / Math.PI,
      };
    }
    const prev = this.viewState;
    this.viewState = next;
    if (prev.longitude === next.longitude && prev.latitude === next.latitude
      && prev.zoom === next.zoom && prev.pitch === next.pitch && prev.bearing === next.bearing) return;
    this.deck?.setProps({ viewState: this.viewState });
  }

  private dispatch(event: 'hover' | 'click', info: PickingInfo): void {
    const layerId = (info.layer?.id ?? undefined) as string | undefined;
    const payload: DeckPickInfo = {
      object: info.object,
      index: info.index,
      layerId,
      coordinate: info.coordinate ? [info.coordinate[0], info.coordinate[1]] : undefined,
      pixel: info.pixel ? [info.pixel[0], info.pixel[1]] : undefined,
      lngLat: info.coordinate ? [info.coordinate[0], info.coordinate[1]] : undefined,
    };
    if (layerId) {
      const entry = this.entries.get(layerId);
      if (event === 'hover') entry?.onHover?.(payload);
      else entry?.onClick?.(payload);
    }
    this.host.emit(event === 'hover' ? 'deckhover' : 'deckclick', payload);
  }

  private commit(layer: Layer, entry?: Partial<DeckEntry>): void {
    const id = layer.id;
    this.entries.set(id, { id, layer, ...entry });
    this.ensureDeck().setProps({ layers: Array.from(this.entries.values()).map((e) => e.layer) });
  }

  private common(id: string, data: unknown, opts: Record<string, unknown>): Record<string, unknown> {
    return {
      id,
      data,
      pickable: opts.pickable ?? true,
      visible: opts.visible !== false,
      opacity: opts.opacity ?? 0.8,
      parameters: { depthTest: false },
      ...(opts.transitions ? { transitions: opts.transitions } : {}),
    };
  }

 // ---------- 散点 ----------
  addScatterplotLayer(data: DeckDataInput, opts: Record<string, unknown> = {}): string {
    const id = nextId('deck-scatter', opts.id as string | undefined);
    const color = accessor<[number, number, number, number]>(opts.getColor, colorToRgba(opts.color));
    const layer = new ScatterplotLayer({
      ...this.common(id, normalizeData(data), opts),
      getPosition: accessor(opts.getPosition, getPosition) as never,
      getFillColor: color as never,
      getRadius: accessor(opts.getSize, 100) as never,
      radiusUnits: 'pixels',
      stroked: Boolean(opts.stroked),
    } as never);
    this.commit(layer, { onHover: opts.onHover as EventHandler | undefined, onClick: opts.onClick as EventHandler | undefined });
    return id;
  }

 // ---------- 弧线 / OD ----------
  addArcLayer(data: DeckDataInput, opts: Record<string, unknown> = {}): string {
    const id = nextId('deck-arc', opts.id as string | undefined);
    const color = colorToRgba(opts.color);
    const layer = new ArcLayer({
      ...this.common(id, normalizeData(data), opts),
      getSourcePosition: accessor(opts.getSourcePosition, (d: DeckDataRecord) => (Array.isArray(d.source) ? d.source : getPosition(d, 0))) as never,
      getTargetPosition: accessor(opts.getTargetPosition, (d: DeckDataRecord) => (Array.isArray(d.target) ? d.target : getPosition(d, 1))) as never,
      getSourceColor: accessor(opts.getColor, color) as never,
      getTargetColor: accessor(opts.getTargetColor, color) as never,
      getWidth: accessor(opts.getSize, 2) as never,
      getHeight: typeof opts.odMode === 'undefined' ? 0.4 : 0.6,
      greatCircle: opts.odMode === true,
    } as never);
    this.commit(layer, { onHover: opts.onHover as EventHandler | undefined, onClick: opts.onClick as EventHandler | undefined });
    return id;
  }

 // ---------- 折线 ----------
  addLineLayer(data: DeckDataInput, opts: Record<string, unknown> = {}): string {
    const id = nextId('deck-line', opts.id as string | undefined);
    const layer = new LineLayer({
      ...this.common(id, normalizeData(data), opts),
      getSourcePosition: accessor(opts.getSourcePosition, (d: DeckDataRecord) => (Array.isArray(d.source) ? d.source : getPosition(d, 0))) as never,
      getTargetPosition: accessor(opts.getTargetPosition, (d: DeckDataRecord) => (Array.isArray(d.target) ? d.target : getPosition(d, 1))) as never,
      getColor: accessor(opts.getColor, colorToRgba(opts.color)) as never,
      getWidth: accessor(opts.getSize, 3) as never,
    } as never);
    this.commit(layer, { onHover: opts.onHover as EventHandler | undefined, onClick: opts.onClick as EventHandler | undefined });
    return id;
  }

 // ---------- 多边形（含 3D 拉伸） ----------
  addPolygonLayer(data: DeckDataInput, opts: Record<string, unknown> = {}): string {
    const id = nextId('deck-polygon', opts.id as string | undefined);
    const layer = new PolygonLayer({
      ...this.common(id, normalizeData(data), opts),
      getPolygon: accessor(opts.getPolygon, (d: DeckDataRecord) => d.polygon ?? d.coordinates ?? []) as never,
      getFillColor: accessor(opts.getColor, colorToRgba(opts.color, [56, 189, 248, 90])) as never,
      getLineColor: accessor(opts.getLineColor, colorToRgba(opts.lineColor, [37, 99, 235, 255])) as never,
      getLineWidth: accessor(opts.getLineWidth, 1) as never,
      extruded: opts.extruded ?? false,
      getElevation: accessor(opts.getElevation, 0) as never,
      wireframe: opts.wireframe ?? false,
    } as never);
    this.commit(layer, { onHover: opts.onHover as EventHandler | undefined, onClick: opts.onClick as EventHandler | undefined });
    return id;
  }

 // ---------- GPU 图标 ----------
  addIconLayer(data: DeckDataInput, opts: Record<string, unknown> = {}): string {
    const id = nextId('deck-icon', opts.id as string | undefined);
    const url = String(opts.iconUrl ?? opts.iconAtlas ?? 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCI+PGNpcmNsZSBjeD0iMTIiIGN5PSIxMiIgcj0iMTAiIGZpbGw9IiMzOGJkZjgiLz48L3N2Zz4=');
    const layer = new IconLayer({
      ...this.common(id, normalizeData(data), opts),
      iconAtlas: opts.iconAtlas ?? url,
      iconMapping: (opts.iconMapping ?? { marker: { x: 0, y: 0, width: 24, height: 24, anchorY: 24 } }) as never,
      getIcon: accessor(opts.getIcon, 'marker') as never,
      getPosition: accessor(opts.getPosition, getPosition) as never,
      getSize: accessor(opts.getSize, 24) as never,
      getColor: accessor(opts.getColor, colorToRgba(opts.color)) as never,
      sizeUnits: 'pixels',
    } as never);
    this.commit(layer, { onHover: opts.onHover as EventHandler | undefined, onClick: opts.onClick as EventHandler | undefined });
    return id;
  }

 // ---------- 海量文字 ----------
  addTextLayer(data: DeckDataInput, opts: Record<string, unknown> = {}): string {
    const id = nextId('deck-text', opts.id as string | undefined);
    const layer = new TextLayer({
      ...this.common(id, normalizeData(data), opts),
      getPosition: accessor(opts.getPosition, getPosition) as never,
      getText: accessor(opts.getText, (d: DeckDataRecord) => String(d.text ?? d.name ?? d.label ?? '')) as never,
      getSize: accessor(opts.getSize, 14) as never,
      getColor: accessor(opts.getColor, colorToRgba(opts.color, [15, 23, 42, 255])) as never,
      getTextAnchor: accessor(opts.getTextAnchor, 'middle') as never,
      getAlignmentBaseline: accessor(opts.getAlignmentBaseline, 'center') as never,
      fontFamily: opts.fontFamily ?? 'sans-serif',
      sizeUnits: 'pixels',
    } as never);
    this.commit(layer, { onHover: opts.onHover as EventHandler | undefined, onClick: opts.onClick as EventHandler | undefined });
    return id;
  }

 // ---------- 路径层 ----------
  addPathLayer(data: DeckDataInput, opts: Record<string, unknown> = {}): string {
    const id = nextId('deck-path', opts.id as string | undefined);
    const layer = new PathLayer({
      ...this.common(id, normalizeData(data), opts),
      getPath: accessor(opts.getPath, (d: DeckDataRecord) => d.path ?? []) as never,
      getColor: accessor(opts.getColor, colorToRgba(opts.color)) as never,
      getWidth: accessor(opts.getSize, 4) as never,
      widthUnits: 'pixels',
      widthMinPixels: 1,
      jointRounded: true,
      capRounded: true,
      ...(opts.animationDuration ? { getDashArray: [8, 4] } : {}),
    } as never);
    this.commit(layer, { onHover: opts.onHover as EventHandler | undefined, onClick: opts.onClick as EventHandler | undefined });
    return id;
  }

 // ---------- 轨迹动画 ----------
  addTripLayer(data: DeckDataInput, opts: Record<string, unknown> = {}): string {
    const id = nextId('deck-trip', opts.id as string | undefined);
    const duration = Number(opts.animationDuration ?? 10000);
    const trail = Number(opts.trailLength ?? 1800);
    const layer = new TripsLayer({
      ...this.common(id, normalizeData(data), opts),
      getPath: accessor(opts.getPath, (d: DeckDataRecord) => d.path ?? []) as never,
      getTimestamps: accessor(opts.getTimestamp, (d: DeckDataRecord) => (d.path ?? []).map((_, i) => d.timestamp ?? i * 100)) as never,
      getColor: accessor(opts.getColor, colorToRgba(opts.color, [251, 146, 60, 255])) as never,
      getWidth: accessor(opts.getSize, 4) as never,
      widthMinPixels: 2,
      currentTime: 0,
      trailLength: trail,
      fadeTrail: true,
    } as never);
    this.commit(layer, { onHover: opts.onHover as EventHandler | undefined, onClick: opts.onClick as EventHandler | undefined });
    const start = performance.now();
    const tick = () => {
      if (this.destroyed || !this.entries.has(id)) { this.animFrame = null; return; }
      const entry = this.entries.get(id)!;
      const t = ((performance.now() - start) % duration) + trail;
      const updated = entry.layer.clone({ currentTime: t } as never);
      this.entries.set(id, { ...entry, layer: updated });
      this.ensureDeck().setProps({ layers: Array.from(this.entries.values()).map((e) => e.layer) });
      this.animFrame = requestAnimationFrame(tick);
    };
    if (typeof requestAnimationFrame === 'function') this.animFrame = requestAnimationFrame(tick);
    return id;
  }

 // ---------- GeoJSON ----------
  addGeoJsonLayer(data: DeckDataInput, opts: Record<string, unknown> = {}): string {
    const id = nextId('deck-geojson', opts.id as string | undefined);
    const layer = new GeoJsonLayer({
      ...this.common(id, normalizeData(data) as never, opts),
      filled: true,
      stroked: true,
      getFillColor: accessor(opts.getColor, colorToRgba(opts.color, [56, 189, 248, 80])) as never,
      getLineColor: accessor(opts.getLineColor, colorToRgba(opts.lineColor, [37, 99, 235, 255])) as never,
      getLineWidth: accessor(opts.getLineWidth, 1) as never,
      getPointRadius: accessor(opts.getSize, 4) as never,
      extruded: opts.extruded ?? false,
      getElevation: accessor(opts.getElevation, 0) as never,
    } as never);
    this.commit(layer, { onHover: opts.onHover as EventHandler | undefined, onClick: opts.onClick as EventHandler | undefined });
    return id;
  }

 // ---------- 瓦片层 ----------
  addTileLayer(url: string, opts: Record<string, unknown> = {}): string {
    const id = nextId('deck-tile', opts.id as string | undefined);
    const dataType = (opts.dataType ?? 'mvt') as string;
    const tileLayer = new TileLayer({
      id,
      data: url,
      minZoom: opts.minZoom as number | undefined,
      maxZoom: opts.maxZoom as number | undefined,
      pickable: opts.pickable ?? true,
      visible: opts.visible !== false,
      opacity: opts.opacity ?? 1,
      renderSubLayers: ((props: Record<string, unknown>) => {
        const tile = props.tile as { bbox?: { west: number; south: number; east: number; north: number } } | undefined;
        const bbox = tile?.bbox;
        const polygon = bbox
          ? [[[bbox.west, bbox.south], [bbox.east, bbox.south], [bbox.east, bbox.north], [bbox.west, bbox.north], [bbox.west, bbox.south]]]
          : [];
        return new PolygonLayer({
          ...props,
          data: polygon,
          getPolygon: (d: unknown) => d,
          getFillColor: dataType === 'raster' ? [0, 0, 0, 0] : colorToRgba(opts.color, [56, 189, 248, 30]),
          getLineColor: [56, 189, 248, 120],
          lineWidthMinPixels: 1,
          stroked: true,
        } as never);
      }) as never,
    } as never);
    this.commit(tileLayer as unknown as Layer);
    return id;
  }

 // ---------- 类型映射 ----------
  addL7Layer(type: L7LayerOptions['type'], data: DeckDataInput, opts: Record<string, unknown> = {}): string {
    const norm = normalizeData(data) as DeckDataInput;
    switch (type) {
      case 'point': return this.addScatterplotLayer(norm, opts);
      case 'line': return this.addLineLayer(norm, opts);
      case 'polygon': return this.addPolygonLayer(norm, opts);
      case 'arc': return this.addArcLayer(norm, opts);
      case 'heatmap': {
        const id = nextId('deck-heatmap', opts.id as string | undefined);
        const layer = new HeatmapLayer({
          ...this.common(id, normalizeData(data), opts),
          getPosition: accessor(opts.getPosition, getPosition) as never,
          getWeight: accessor(opts.getWeight, 1) as never,
          radiusPixels: Number(opts.radius ?? opts.gridSize ?? 30),
          intensity: Number(opts.intensity ?? 1),
          threshold: Number(opts.threshold ?? 0.05),
        } as never);
        this.commit(layer);
        return id;
      }
      case 'grid': {
        const id = nextId('deck-grid', opts.id as string | undefined);
        const layer = new ScreenGridLayer({
          ...this.common(id, normalizeData(data), opts),
          getPosition: accessor(opts.getPosition, getPosition) as never,
          getWeight: accessor(opts.getWeight, 1) as never,
          cellSizePixels: Number(opts.gridSize ?? 40),
        } as never);
        this.commit(layer);
        return id;
      }
      case 'hexbin': {
        const id = nextId('deck-hexbin', opts.id as string | undefined);
        const layer = new HexagonLayer({
          ...this.common(id, normalizeData(data), opts),
          getPosition: accessor(opts.getPosition, getPosition) as never,
          getColorRange: (opts.colorRange ?? [
            [255, 255, 178], [254, 217, 118], [254, 178, 76], [253, 141, 60], [240, 59, 32], [189, 0, 38],
          ]) as never,
          radius: Number(opts.gridSize ?? 1000),
          extruded: opts.extruded ?? true,
          elevationScale: Number(opts.elevationScale ?? 4),
        } as never);
        this.commit(layer);
        return id;
      }
      default:
        throw new SdkError('INVALID_CONFIG', `不支持的 L7 图层类型：${type}`);
    }
  }

 // ---------- 交互与增量更新 ----------
  setLayerPickable(id: string, pickable: boolean): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.set(id, { ...entry, layer: entry.layer.clone({ pickable } as never) });
    this.refresh();
  }

  onLayerHover(id: string, cb: EventHandler): () => void {
    const entry = this.entries.get(id);
    if (entry) this.entries.set(id, { ...entry, onHover: cb });
    return () => {
      const cur = this.entries.get(id);
      if (cur) this.entries.set(id, { ...cur, onHover: undefined });
    };
  }

  onLayerClick(id: string, cb: EventHandler): () => void {
    const entry = this.entries.get(id);
    if (entry) this.entries.set(id, { ...entry, onClick: cb });
    return () => {
      const cur = this.entries.get(id);
      if (cur) this.entries.set(id, { ...cur, onClick: undefined });
    };
  }

  updateLayerData(id: string, data: DeckDataInput): void {
    const entry = this.entries.get(id);
    if (!entry) throw new SdkError('INVALID_CONFIG', `图层不存在：${id}`);
    const next = entry.layer.clone({ data: normalizeData(data) } as never);
    this.entries.set(id, { ...entry, layer: next });
    this.refresh();
  }

  private refresh(): void {
    this.deck?.setProps({ layers: Array.from(this.entries.values()).map((e) => e.layer) });
  }

 // ---------- 销毁 ----------
  disposeDeckLayer(): void {
    this.disposeDeck(true);
  }

  private disposeDeck(removeOverlay: boolean): void {
    if (this.animFrame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.animFrame);
    this.animFrame = null;
    this.entries.clear();
    this.deck?.finalize();
    this.deck = null;
    if (removeOverlay) {
      removeOverlayListener(this.host.map, 'postrender', this.postrender);
      this.container?.remove();
      this.container = null;
      this.destroyed = true;
    }
  }
}

export { colorToRgba as normalizeDeckColor, normalizeData as normalizeDeckData };
