/**
 * 交互绘制标绘 · OpenLayers 实现
 * 兼容旧版 OL2 SDK 的 CustomPointMarker / CustomLineMarker / CustomPolygonMarker / DrawRect / ClearSelection
 */

import type OlMap from 'ol/Map';
import type BaseLayer from 'ol/layer/Base';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import Feature from 'ol/Feature';
import type Geometry from 'ol/geom/Geometry';
import type { FeatureLike } from 'ol/Feature';
import Draw, { createBox, type GeometryFunction } from 'ol/interaction/Draw';
import type { StyleFunction } from 'ol/style/Style';
import { Circle as CircleStyle, Fill, Stroke, Style } from 'ol/style';
import WKTFormat from 'ol/format/WKT';

import type { GeoJsonFeature } from '../../types';
import type { DrawHandle, DrawOptions, DrawType } from '../../types/interaction';
import type { StyleInput, StyleRuleFn } from '../../types/style';
import { olFeatureToGeoJson } from './ol-analysis';

export interface DrawHost {
  readonly map: OlMap;
  styleForSpec(spec?: StyleInput | StyleRuleFn): (feature: FeatureLike | undefined, resolution: number) => Style | Style[];
  registerRawLayer(id: string, layer: BaseLayer): void;
  removeLayer(id: string): void;
  getRawLayer(id: string): BaseLayer | undefined;
  emit(event: string, payload?: unknown): void;
}

const WKT = new WKTFormat();
let drawSeq = 0;
const nextId = (prefix: string, custom?: string) => custom ?? `${prefix}-${++drawSeq}`;

const DEFAULT_STYLE = new Style({
  image: new CircleStyle({
    radius: 6,
    fill: new Fill({ color: 'rgba(37, 99, 235, 0.9)' }),
    stroke: new Stroke({ color: '#ffffff', width: 2 }),
  }),
  stroke: new Stroke({ color: '#2563eb', width: 2.5 }),
  fill: new Fill({ color: 'rgba(37, 99, 235, 0.18)' }),
});

function cleanWkt(wkt: string): string {
  return wkt.replace(/-?\d+\.\d{8,}/g, (m) => String(Number(Number(m).toFixed(8))));
}

export class OlDrawController {
  private host: DrawHost;

  constructor(host: DrawHost) {
    this.host = host;
  }

  draw(opts: DrawOptions = {}): DrawHandle {
    const id = nextId('draw', opts.id);
    const existing = opts.layerId ? this.host.getRawLayer(opts.layerId) : undefined;
    let ownsLayer = false;
    let layerId = opts.layerId ?? id;
    let layer: VectorLayer<VectorSource<Feature<Geometry>>>;

    if (existing instanceof VectorLayer && existing.getSource()) {
      layer = existing as VectorLayer<VectorSource<Feature<Geometry>>>;
      layerId = opts.layerId!;
    } else {
      const source = new VectorSource<Feature<Geometry>>();
      const style = opts.style ? (this.host.styleForSpec(opts.style) as StyleFunction) : DEFAULT_STYLE;
      layer = new VectorLayer({
        source,
        style,
        visible: true,
        zIndex: 30,
      });
      layer.set('id', layerId);
      layer.set('name', opts.name ?? '绘制标绘');
      layer.set('type', 'draw');
      this.host.registerRawLayer(layerId, layer);
      ownsLayer = true;
    }

    const source = layer.getSource()!;
    let interaction: Draw | null = null;
    let currentType: DrawType = 'none';
    let destroyed = false;

    const wktOf = (feature: Feature<Geometry>): string => {
      const geom = feature.getGeometry();
      if (!geom) return '';
      return cleanWkt(WKT.writeGeometry(geom, {
        featureProjection: this.host.map.getView().getProjection(),
        dataProjection: 'EPSG:4326',
      }));
    };

    const handle: DrawHandle = {
      id,
      get type() { return currentType; },
      getType: () => currentType,
      setType: (type: DrawType) => {
        if (destroyed) return;
        currentType = type;
        if (interaction) {
          this.host.map.removeInteraction(interaction);
          interaction = null;
        }
        if (type === 'none') return;
        const config: Record<DrawType, { type: 'Point' | 'LineString' | 'Polygon' | 'Circle'; geometryFunction?: GeometryFunction }> = {
          point: { type: 'Point' },
          line: { type: 'LineString' },
          polygon: { type: 'Polygon' },
          circle: { type: 'Circle' },
          rectangle: { type: 'Circle', geometryFunction: createBox() },
          none: { type: 'Point' },
        };
        const cfg = config[type];
        interaction = new Draw({
          source,
          type: cfg.type,
          ...(cfg.geometryFunction ? { geometryFunction: cfg.geometryFunction } : {}),
          style: opts.style ? (this.host.styleForSpec(opts.style) as StyleFunction) : DEFAULT_STYLE,
        });
        interaction.on('drawend', (evt) => {
          const feature = evt.feature as Feature<Geometry>;
          if (opts.singleFeature) {
            source.clear();
            source.addFeature(feature);
          }
          feature.setId(`${id}-${source.getFeatures().length}`);
          const gj = olFeatureToGeoJson(feature);
          const wkt = wktOf(feature);
          opts.onDraw?.(gj, wkt);
          opts.onDrawEnd?.(gj, wkt);
          this.host.emit('draw:feature', { id, layerId, feature: gj, wkt });
          if (opts.continuous === false) interaction?.setActive(false);
        });
        this.host.map.addInteraction(interaction);
      },
      getFeatures: (): GeoJsonFeature[] => source.getFeatures().map((f) => olFeatureToGeoJson(f)),
      toWkt: (): string[] => source.getFeatures().map((f) => wktOf(f)).filter(Boolean),
      undo: () => {
        const features = source.getFeatures();
        if (features.length) source.removeFeature(features[features.length - 1]);
      },
      clear: () => source.clear(),
      destroy: () => {
        if (destroyed) return;
        destroyed = true;
        if (interaction) {
          this.host.map.removeInteraction(interaction);
          interaction = null;
        }
        if (ownsLayer) this.host.removeLayer(layerId);
      },
    };

    handle.setType(opts.type ?? 'point');
    return handle;
  }
}
