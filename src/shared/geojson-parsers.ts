/** 引擎无关的 GeoJSON / KML / GPX 归一化工具 */

import type { GeoJsonFeature, GeoJsonFeatureCollection, GeoJsonGeometry } from '../types';

export function asFeatureCollection(input: unknown): GeoJsonFeatureCollection {
  if (input && typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
      return { type: 'FeatureCollection', features: obj.features as GeoJsonFeature[] };
    }
    if (obj.type === 'Feature') return { type: 'FeatureCollection', features: [obj as unknown as GeoJsonFeature] };
    if (typeof obj.type === 'string' && 'coordinates' in obj) {
      return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: obj as unknown as GeoJsonGeometry }] };
    }
  }
  return { type: 'FeatureCollection', features: [] };
}

export function parseKmlGpx(text: string, kind: 'kml' | 'gpx'): GeoJsonFeatureCollection {
  if (typeof DOMParser === 'undefined') return { type: 'FeatureCollection', features: [] };
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const features: GeoJsonFeature[] = [];
  if (kind === 'kml') {
    for (const pm of Array.from(doc.getElementsByTagName('Placemark'))) {
      const name = pm.getElementsByTagName('name')[0]?.textContent ?? '';
      const pt = pm.getElementsByTagName('Point')[0];
      const line = pm.getElementsByTagName('LineString')[0];
      const poly = pm.getElementsByTagName('Polygon')[0];
      const coordText = (pt ?? line ?? poly)?.getElementsByTagName('coordinates')[0]?.textContent ?? '';
      const coords = coordText.trim().split(/\s+/).filter(Boolean).map((s) => {
        const [x, y] = s.split(',').map(Number);
        return [x, y];
      });
      if (!coords.length) continue;
      const geometry: GeoJsonGeometry = pt
        ? { type: 'Point', coordinates: coords[0] }
        : line
          ? { type: 'LineString', coordinates: coords }
          : { type: 'Polygon', coordinates: [coords] };
      features.push({ type: 'Feature', properties: { name }, geometry });
    }
  } else {
    for (const node of Array.from(doc.getElementsByTagName('wpt'))) {
      const lng = Number(node.getAttribute('lon'));
      const lat = Number(node.getAttribute('lat'));
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
      features.push({
        type: 'Feature',
        properties: { name: node.getElementsByTagName('name')[0]?.textContent ?? '' },
        geometry: { type: 'Point', coordinates: [lng, lat] },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}
