/**
 * 零引擎依赖的数据解析纯逻辑：CSV 带经纬度列、坐标数组
 */

import type { CoordListOptions, CsvOptions, GeoJsonFeature } from '../types';

const LNG_ALIASES = ['lng', 'lon', 'long', 'longitude', 'x', '经度'];
const LAT_ALIASES = ['lat', 'latitude', 'y', '纬度'];

function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function detectDelimiter(sample: string): string {
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestCount = -1;
  for (const d of candidates) {
    const count = parseCsvLine(sample, d).length;
    if (count > bestCount) {
      bestCount = count;
      best = d;
    }
  }
  return best;
}

function parseNumeric(value: string): number | string {
  if (value === '') return '';
  const n = Number(value);
  return Number.isFinite(n) ? n : value;
}

/** 解析带经纬度列的 CSV 为 GeoJSON 要素数组 */
export function parseCsvWithCoords(csv: string, opts: CsvOptions = {}): GeoJsonFeature[] {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length === 0) return [];
  const delimiter = opts.delimiter ?? detectDelimiter(lines[0]);
  const hasHeader = opts.hasHeader !== false;
  const header = hasHeader ? parseCsvLine(lines[0], delimiter) : [];
  const start = hasHeader ? 1 : 0;
  const normalized = header.map((h) => h.toLowerCase().trim());
  const lngIdx = opts.lngField
    ? normalized.indexOf(opts.lngField.toLowerCase())
    : normalized.findIndex((h) => LNG_ALIASES.includes(h));
  const latIdx = opts.latField
    ? normalized.indexOf(opts.latField.toLowerCase())
    : normalized.findIndex((h) => LAT_ALIASES.includes(h));
  const lngCol = hasHeader ? (lngIdx >= 0 ? lngIdx : 0) : 0;
  const latCol = hasHeader ? (latIdx >= 0 ? latIdx : 1) : 1;

  const features: GeoJsonFeature[] = [];
  for (let r = start; r < lines.length; r++) {
    const cells = parseCsvLine(lines[r], delimiter);
    const lng = Number(cells[lngCol]);
    const lat = Number(cells[latCol]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) continue;
    const properties: Record<string, unknown> = {};
    for (let c = 0; c < cells.length; c++) {
      if (c === lngCol || c === latCol) continue;
      const key = hasHeader ? (header[c] || `col_${c}`) : `col_${c}`;
      properties[key] = parseNumeric(cells[c]);
    }
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lng, lat] },
      properties,
    });
  }
  return features;
}

function isPairArray(v: unknown): v is [number, number][] {
  return Array.isArray(v) && v.length > 0 && Array.isArray(v[0]) && v[0].length >= 2
    && typeof v[0][0] === 'number' && typeof v[0][1] === 'number';
}

function nestingDepth(value: unknown): number {
  if (!Array.isArray(value) || value.length === 0) return 0;
  return 1 + nestingDepth(value[0]);
}

/** 将坐标数组转为 GeoJSON 要素数组 */
export function parseCoordList(coords: unknown, opts: CoordListOptions = {}): GeoJsonFeature[] {
  if (!Array.isArray(coords) || coords.length === 0) return [];
  const props = opts.properties ?? {};
  const depth = nestingDepth(coords);
  const type = opts.geometryType ?? (
    depth === 1 ? 'Point' : depth === 2 ? 'LineString' : depth >= 3 ? 'Polygon' : undefined
  );
  if (!type) return [];

  if (type === 'Point') {
    // 扁平 [lng, lat] 或 [[lng, lat], [lng, lat]] 均按逐点生成
    const list = typeof coords[0] === 'number' ? [coords] : coords;
    return list
      .filter((p): p is [number, number] => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number')
      .map((p) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [p[0], p[1]] }, properties: { ...props } }));
  }

  const geometryMap: Record<string, string> = {
    MultiPoint: 'MultiPoint',
    LineString: 'LineString',
    MultiLineString: 'MultiLineString',
    Polygon: 'Polygon',
    MultiPolygon: 'MultiPolygon',
  };
  const gjType = geometryMap[type];
  if (!gjType) return [];
  if (type === 'Polygon' && !isPairArray(coords as unknown)) {
    // 若传入的是单个环 [[lng,lat],...]，自动补外环包裹
    return [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] }, properties: { ...props } }];
  }
  return [{
    type: 'Feature',
    geometry: { type: gjType as NonNullable<GeoJsonFeature['geometry']>['type'], coordinates: coords },
    properties: { ...props },
  }];
}
