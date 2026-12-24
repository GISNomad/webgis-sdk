/**
 * OL 数据格式解析集合：数据上图 + 标注几何定位
 * 仅依赖 ol 与 shared/*、types/*
 */

import GeoJSONFormat from 'ol/format/GeoJSON';
import WKBFormat from 'ol/format/WKB';
import KMLFormat from 'ol/format/KML';
import GPXFormat from 'ol/format/GPX';
import TopoJSONFormat from 'ol/format/TopoJSON';
import Feature from 'ol/Feature';
import Point from 'ol/geom/Point';
import LineString from 'ol/geom/LineString';
import Polygon from 'ol/geom/Polygon';
import MultiPolygon from 'ol/geom/MultiPolygon';
import MultiLineString from 'ol/geom/MultiLineString';
import Geometry from 'ol/geom/Geometry';
import type { Coordinate } from 'ol/coordinate';

import {
  SdkError,
  type CoordListOptions,
  type CsvOptions,
  type DataLayerOptions,
  type GeoJsonFeature,
  type ShapefileOptions,
  type TopoJsonOptions,
} from '../../types';
import { parseCoordList, parseCsvWithCoords } from '../../shared/data-parsers';
import { parseXmlElement } from './xml-fallback';

interface ReadOptions {
  dataProjection?: string;
  featureProjection?: string;
}

const DEFAULT_DATA_PROJECTION = 'EPSG:4326';
const DEFAULT_FEATURE_PROJECTION = 'EPSG:3857';

function readOpts(opts: ReadOptions = {}) {
  return {
    dataProjection: opts.dataProjection ?? DEFAULT_DATA_PROJECTION,
    featureProjection: opts.featureProjection ?? DEFAULT_FEATURE_PROJECTION,
  };
}

function wrapParse(label: string, fn: () => Feature<Geometry>[]): Feature<Geometry>[] {
  try {
    return fn();
  } catch (err) {
    if (err instanceof SdkError) throw err;
    throw new SdkError('INVALID_CONFIG', `${label} 解析失败：${(err as Error)?.message ?? String(err)}`, { cause: err });
  }
}

export function readGeoJsonFeatures(data: unknown, opts: DataLayerOptions = {}): Feature<Geometry>[] {
  const format = new GeoJSONFormat();
  const raw = typeof data === 'string' ? JSON.parse(data) : data;
  return wrapParse('GeoJSON', () => format.readFeatures(raw as object, readOpts(opts)));
}

export function readWkbFeatures(input: ArrayBuffer | Uint8Array | string, opts: DataLayerOptions = {}): Feature<Geometry>[] {
  const isHex = typeof input === 'string';
  const format = new WKBFormat({ hex: isHex });
  const payload: ArrayBuffer | string = isHex
    ? input.replace(/^0x/i, '')
    : input instanceof Uint8Array ? input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer : input;
  return wrapParse('WKB', () => format.readFeatures(payload, readOpts(opts)));
}

export function readKmlFeatures(source: string | Document, opts: DataLayerOptions = {}): Feature<Geometry>[] {
  const format = new KMLFormat({ extractStyles: false });
  return wrapParse('KML', () => {
    let features = format.readFeatures(source as string, readOpts(opts));
    if (features.length === 0 && typeof source === 'string') {
      const el = parseXmlElement(source, 'http://www.opengis.net/kml/2.2', 'kml');
      if (el) features = format.readFeatures(el as unknown as Document, readOpts(opts));
    }
    return features;
  });
}

export function readGpxFeatures(source: string | Document, opts: DataLayerOptions = {}): Feature<Geometry>[] {
  const format = new GPXFormat();
  return wrapParse('GPX', () => {
    let features = format.readFeatures(source as string, readOpts(opts));
    if (features.length === 0 && typeof source === 'string') {
      const el = parseXmlElement(source, 'http://www.topografix.com/GPX/1/1', 'gpx');
      if (el) features = format.readFeatures(el as unknown as Document, readOpts(opts));
    }
    return features;
  });
}

export function readTopoJsonFeatures(data: unknown, opts: TopoJsonOptions = {}): Feature<Geometry>[] {
  const format = new TopoJSONFormat({ layers: opts.objectName ? [opts.objectName] : undefined, layerName: opts.layerName });
  const raw = typeof data === 'string' ? JSON.parse(data) : data;
  return wrapParse('TopoJSON', () => format.readFeatures(raw as object, readOpts(opts)));
}

export function readCsvFeatures(csv: string, opts: CsvOptions = {}): Feature<Geometry>[] {
  const features = parseCsvWithCoords(csv, opts);
  return readGeoJsonFeatures({ type: 'FeatureCollection', features }, opts);
}

export function readCoordListFeatures(coords: unknown, opts: CoordListOptions = {}): Feature<Geometry>[] {
  const features = parseCoordList(coords, opts);
  return readGeoJsonFeatures({ type: 'FeatureCollection', features }, opts);
}

export async function readShapefileFeatures(
  zip: ArrayBuffer | Uint8Array | string,
  opts: ShapefileOptions = {},
): Promise<Feature<Geometry>[]> {
  try {
    const { default: shpjs } = await import('shpjs');
    const payload = zip instanceof Uint8Array
      ? zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer
      : zip;
    const raw = await shpjs(payload, opts.whiteList ? [...opts.whiteList] : undefined);
    const list = Array.isArray(raw) ? raw : [raw];
    const format = new GeoJSONFormat();
    return list.flatMap((fc) => format.readFeatures(fc as object, readOpts(opts)));
  } catch (err) {
    throw new SdkError('INVALID_CONFIG', `Shapefile 解析失败：${(err as Error)?.message ?? String(err)}`, { cause: err });
  }
}

/** 计算标注锚点——点取自身、线取中点、面取内部点 */
export function labelAnchor(geometry: Geometry): Coordinate | null {
  if (geometry instanceof Point) return geometry.getCoordinates();
  if (geometry instanceof LineString) return geometry.getCoordinateAt(0.5);
  if (geometry instanceof MultiLineString) {
    const lines = geometry.getLineStrings();
    if (!lines.length) return null;
    lines.sort((a, b) => b.getLength() - a.getLength());
    return lines[0].getCoordinateAt(0.5);
  }
  if (geometry instanceof Polygon) {
    const interior = geometry.getInteriorPoint();
    return interior ? interior.getCoordinates() : null;
  }
  if (geometry instanceof MultiPolygon) {
    const polys = geometry.getPolygons();
    if (!polys.length) return null;
    polys.sort((a, b) => b.getArea() - a.getArea());
    const interior = polys[0].getInteriorPoint();
    return interior ? interior.getCoordinates() : null;
  }
  const extent = geometry.getExtent();
  if (!extent.every(Number.isFinite)) return null;
  return [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2];
}

export function geometryToGeoJson(geometry: Geometry): GeoJsonFeature['geometry'] {
  return new GeoJSONFormat().writeGeometryObject(geometry) as unknown as GeoJsonFeature['geometry'];
}

export { GeoJSONFormat, Feature, Geometry };
