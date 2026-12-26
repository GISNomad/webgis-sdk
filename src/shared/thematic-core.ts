/**
 * E4/E5/E6 专题图纯逻辑：网格统计、六边形聚合、Marching Squares 等值线/等值面
 * 零引擎依赖，输入为 EPSG:4326 经纬度与米制参数，输出可直接转 GeoJSON/OpenLayers 几何。
 */

import type { Bounds, GeoJsonFeature } from '../types';
import type { LegendItem } from '../types/analysis';
import type {
  GridCell,
  GridStatOptions,
  ThematicClassOptions,
  HexbinOptions,
  HexCell,
  IsolineGridData,
  IsolineOptions,
  IsolineResult,
  ThematicClassification,
  ThematicDatum,
  ThematicPointInput,
  ThematicValueAccessor,
} from '../types/thematic';

const DEFAULT_COLORS = ['#eff3ff', '#bdd7e7', '#6baed6', '#3182bd', '#08519c'];
const DEFAULT_ISO_COLORS = ['#deebf7', '#9ecae1', '#6baed6', '#3182bd', '#08519c', '#08306b'];
const EARTH_M_PER_DEG = 111320;
const SQRT3 = Math.sqrt(3);

function metersPerDegLng(latDeg: number): number {
  const rad = (Math.max(-85, Math.min(85, latDeg)) * Math.PI) / 180;
  return EARTH_M_PER_DEG * Math.max(0.01, Math.cos(rad));
}

function toNumber(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '') return Number(v);
  return NaN;
}

function valueOf(properties: Record<string, unknown>, accessor: ThematicValueAccessor | undefined, fallback: number): number {
  if (!accessor) return fallback;
  const raw = typeof accessor === 'function'
    ? accessor(properties)
    : properties[accessor];
  const v = toNumber(raw);
  return Number.isFinite(v) ? v : fallback;
}

/** 解析 [lng,lat] / [lng,lat,value] / {lng,lat} / GeoJSON / WKT 点集为统一输入 */
export function parseThematicPoints(
  input: ThematicPointInput,
  valueField?: ThematicValueAccessor,
): ThematicDatum[] {
  const out: ThematicDatum[] = [];
  const push = (lng: unknown, lat: unknown, props: Record<string, unknown> = {}, third?: unknown) => {
    const x = toNumber(lng);
    const y = toNumber(lat);
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 180 || Math.abs(y) > 90) return;
    const val = valueField
      ? valueOf(props, valueField, 1)
      : (third !== undefined && Number.isFinite(toNumber(third)) ? toNumber(third) : 1);
    out.push({ lng: x, lat: y, value: val });
  };

  if (typeof input === 'string') {
    const pairs = input.match(/(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g) ?? [];
    for (const p of pairs) {
      const [lng, lat] = p.split(/\s+/).map(Number);
      push(lng, lat);
    }
    return out;
  }

  if (Array.isArray(input)) {
    if (input.length === 0) return out;
    const first = input[0];
    if (Array.isArray(first)) {
      for (const row of input as readonly unknown[]) {
        if (!Array.isArray(row)) continue;
        push(row[0], row[1], {}, row[2]);
      }
    } else if (first && typeof first === 'object' && 'type' in (first as object) && (first as GeoJsonFeature).type === 'Feature') {
      return parseThematicPoints({ type: 'FeatureCollection', features: input as GeoJsonFeature[] }, valueField);
    } else if (first && typeof first === 'object') {
      for (const item of input as readonly Record<string, unknown>[]) {
        const coords = item.coordinates as unknown[] | undefined;
        if (Array.isArray(coords)) push(coords[0], coords[1], item, coords[2]);
        else push(item.lng ?? item.lon ?? item.x, item.lat ?? item.y, item);
      }
    }
    return out;
  }

  if (input && typeof input === 'object' && 'type' in input && input.type === 'FeatureCollection') {
    const features = (input as { features: GeoJsonFeature[] }).features ?? [];
    for (const f of features) {
      const g = f.geometry;
      if (!g) continue;
      if (g.type === 'Point') {
        const c = g.coordinates as number[];
        push(c[0], c[1], f.properties ?? {});
      } else if (g.type === 'MultiPoint') {
        for (const c of g.coordinates as number[][]) push(c[0], c[1], f.properties ?? {});
      }
    }
  }
  return out;
}

/** 由数值集合生成分档断点、色阶与图例 */
export function classifyValues(values: readonly number[], opts: ThematicClassOptions = {}): ThematicClassification {
  const colors = opts.colors?.length ? [...opts.colors] : [...DEFAULT_COLORS];
  const valid = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  let thresholds: number[];
  if (opts.breaks?.length) {
    thresholds = [...new Set(opts.breaks.filter((v) => Number.isFinite(v)))].sort((a, b) => a - b);
  } else {
    const n = Math.max(1, opts.classes ?? colors.length);
    thresholds = !valid.length
      ? []
      : [...new Set(Array.from({ length: n - 1 }, (_, i) =>
          valid[Math.min(valid.length - 1, Math.floor((valid.length * (i + 1)) / n))]))];
  }
  const boundaries = [Number.NEGATIVE_INFINITY, ...thresholds, Number.POSITIVE_INFINITY];
  const legend: LegendItem[] = [];
  const breaks = [];
  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const lo = boundaries[i];
    const hi = boundaries[i + 1];
    const color = colors[Math.min(i, colors.length - 1)];
    const label = lo === Number.NEGATIVE_INFINITY
      ? `< ${hi}`
      : hi === Number.POSITIVE_INFINITY
        ? `≥ ${lo}`
        : `${lo} – ${hi}`;
    breaks.push({ min: lo === Number.NEGATIVE_INFINITY ? valid[0] ?? 0 : lo, max: hi === Number.POSITIVE_INFINITY ? valid[valid.length - 1] ?? 0 : hi, color, label });
    legend.push({
      label,
      color,
      shape: 'fill',
      range: [lo === Number.NEGATIVE_INFINITY ? Number.NEGATIVE_INFINITY : lo, hi === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : hi],
      note: opts.legendTitle,
    });
  }
  return {
    breaks,
    thresholds,
    colors,
    legend,
    indexOf(value: number): number {
      if (!Number.isFinite(value)) return -1;
      const idx = thresholds.findIndex((t) => value < t);
      return idx === -1 ? thresholds.length : idx;
    },
  };
}

function closedRing(points: [number, number][]): [number, number][] {
  const first = points[0];
  const last = points[points.length - 1];
  if (first && last && first[0] === last[0] && first[1] === last[1]) return points;
  return [...points, [first[0], first[1]]];
}

/** E4 网格统计：按米制 cellSize 在 bounds 内划分网格并聚合点数值 */
export function computeGridStat(
  bounds: Bounds,
  cellSize: number,
  points: readonly ThematicDatum[],
  opts: GridStatOptions = {},
): { cells: GridCell[]; classification: ThematicClassification; total: number; cellSizeMeters: number } {
  const [minLng, minLat, maxLng, maxLat] = bounds;
  const size = Math.max(1, cellSize || 1000);
  const lat0 = (minLat + maxLat) / 2;
  const mPerLng = metersPerDegLng(lat0);
  let dLng = size / mPerLng;
  let dLat = size / EARTH_M_PER_DEG;
  let cols = Math.max(1, Math.ceil((maxLng - minLng) / dLng));
  let rows = Math.max(1, Math.ceil((maxLat - minLat) / dLat));
  const maxCells = Math.max(1, opts.maxCells ?? 20000);
  if (cols * rows > maxCells) {
    let scale = Math.sqrt((cols * rows) / maxCells) * 1.01;
    for (let i = 0; i < 6 && cols * rows > maxCells; i += 1) {
      dLng *= scale;
      dLat *= scale;
      cols = Math.max(1, Math.ceil((maxLng - minLng) / dLng));
      rows = Math.max(1, Math.ceil((maxLat - minLat) / dLat));
      scale = 1.01;
    }
  }
  const dLngActual = dLng * mPerLng;
  const sums = new Float64Array(cols * rows);
  const counts = new Int32Array(cols * rows);
  for (const p of points) {
    const c = Math.floor((p.lng - minLng) / dLng);
    const r = Math.floor((maxLat - p.lat) / dLat);
    if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
    const i = r * cols + c;
    sums[i] += p.value;
    counts[i] += 1;
  }
  const values: number[] = [];
  for (let i = 0; i < sums.length; i += 1) {
    if (counts[i] > 0) values.push(sums[i]);
  }
  const classification = classifyValues(values, opts);
  const cells: GridCell[] = [];
  let total = 0;
  for (let r = 0; r < rows; r += 1) {
    const y1 = maxLat - r * dLat;
    const y0 = Math.max(minLat, y1 - dLat);
    for (let c = 0; c < cols; c += 1) {
      const x0 = minLng + c * dLng;
      const x1 = Math.min(maxLng, x0 + dLng);
      const i = r * cols + c;
      const count = counts[i];
      const value = sums[i];
      total += value;
      const ring = closedRing([[x0, y1], [x1, y1], [x1, y0], [x0, y0]]);
      cells.push({
        bounds: [x0, y0, x1, y1],
        polygon: ring,
        count,
        value,
        level: count ? classification.indexOf(value) : -1,
      });
    }
  }
  return { cells, classification, total, cellSizeMeters: dLngActual };
}

/** E5 六边形聚合：按米制 radius 归集点并生成 pointy-top 六边形 */
export function computeHexbin(
  points: readonly ThematicDatum[],
  opts: HexbinOptions = {},
): { cells: HexCell[]; classification: ThematicClassification; total: number; radius: number } {
  const radius = Math.max(10, opts.radius ?? 500);
  const lat0 = points.length
    ? points.reduce((s, p) => s + p.lat, 0) / points.length
    : 39.9;
  const mPerLng = metersPerDegLng(lat0);
  const mPerLat = EARTH_M_PER_DEG;
  const dx = SQRT3 * radius;
  const dy = 1.5 * radius;
  const bins = new Map<string, { x: number; y: number; sum: number; count: number }>();

  for (const p of points) {
    const x = p.lng * mPerLng;
    const y = p.lat * mPerLat;
    const row = Math.round(y / dy);
    let bestKey = '';
    let bestDist = Infinity;
    let bestX = 0;
    let bestY = 0;
    for (let dr = -1; dr <= 1; dr += 1) {
      const rr = row + dr;
      const offset = Math.abs(rr) % 2 === 1 ? dx / 2 : 0;
      const col = Math.round((x - offset) / dx);
      for (let dc = -1; dc <= 1; dc += 1) {
        const cc = col + dc;
        const cx = cc * dx + offset;
        const cy = rr * dy;
        const dist = (cx - x) ** 2 + (cy - y) ** 2;
        if (dist < bestDist) {
          bestDist = dist;
          bestKey = `${rr}:${cc}`;
          bestX = cx;
          bestY = cy;
        }
      }
    }
    const bin = bins.get(bestKey) ?? { x: bestX, y: bestY, sum: 0, count: 0 };
    bin.sum += p.value;
    bin.count += 1;
    bins.set(bestKey, bin);
  }

  const values = [...bins.values()].map((b) => b.sum);
  const classification = classifyValues(values, opts);
  const cells: HexCell[] = [];
  let total = 0;
  for (const bin of bins.values()) {
    const centerLng = bin.x / mPerLng;
    const centerLat = bin.y / mPerLat;
    const polygon: [number, number][] = [];
    for (let i = 0; i < 6; i += 1) {
      const angle = ((30 + i * 60) * Math.PI) / 180;
      polygon.push([
        (bin.x + radius * Math.cos(angle)) / mPerLng,
        (bin.y + radius * Math.sin(angle)) / mPerLat,
      ]);
    }
    const value = bin.sum;
    total += value;
    cells.push({
      center: [centerLng, centerLat],
      polygon: closedRing(polygon),
      count: bin.count,
      value,
      level: classification.indexOf(value),
    });
  }
  return { cells, classification, total, radius };
}

function niceInterval(span: number): number {
  const target = Math.max(1e-6, span / 8);
  const exp = Math.floor(Math.log10(target));
  const base = 10 ** exp;
  return ([1, 2, 5, 10].find((m) => m * base >= target) ?? 10) * base;
}

type Edge = 'top' | 'right' | 'bottom' | 'left';

/** Marching Squares 单格线段（端点为边编号） */
function marchingCase(code: number): Array<[Edge, Edge]> {
  switch (code) {
    case 1: case 14: return [['left', 'bottom']];
    case 2: case 13: return [['bottom', 'right']];
    case 3: case 12: return [['left', 'right']];
    case 4: case 11: return [['top', 'right']];
    case 5: return [['left', 'top'], ['bottom', 'right']];
    case 6: case 9: return [['top', 'bottom']];
    case 7: case 8: return [['left', 'top']];
    case 10: return [['top', 'right'], ['left', 'bottom']];
    default: return [];
  }
}

function stitchSegments(segments: Array<[[number, number], [number, number]]>, precision = 6): [number, number][][] {
  if (!segments.length) return [];
  const key = (p: [number, number]) => `${p[0].toFixed(precision)},${p[1].toFixed(precision)}`;
  const unused = new Set(segments.map((_, i) => i));
  const adj = new Map<string, number[]>();
  segments.forEach((seg, i) => {
    for (const k of [key(seg[0]), key(seg[1])]) {
      const list = adj.get(k) ?? [];
      list.push(i);
      adj.set(k, list);
    }
  });
  const chains: [number, number][][] = [];
  while (unused.size) {
    const startIdx = unused.values().next().value as number;
    unused.delete(startIdx);
    const chain: [number, number][] = [segments[startIdx][0], segments[startIdx][1]];
    // 向尾部延伸
    for (let guard = 0; guard < segments.length + 1; guard += 1) {
      const tailKey = key(chain[chain.length - 1]);
      const next = (adj.get(tailKey) ?? []).find((i) => unused.has(i));
      if (next === undefined) break;
      unused.delete(next);
      const seg = segments[next];
      chain.push(key(seg[0]) === tailKey ? seg[1] : seg[0]);
    }
    // 向头部延伸
    for (let guard = 0; guard < segments.length + 1; guard += 1) {
      const headKey = key(chain[0]);
      const next = (adj.get(headKey) ?? []).find((i) => unused.has(i));
      if (next === undefined) break;
      unused.delete(next);
      const seg = segments[next];
      chain.unshift(key(seg[0]) === headKey ? seg[1] : seg[0]);
    }
    chains.push(chain);
  }
  return chains;
}

/** E6 等值线/等值面：对规则栅格执行 Marching Squares 并生成色带与图例 */
export function computeIsolines(grid: IsolineGridData, opts: IsolineOptions = {}): IsolineResult {
  const { bounds, width, height, values } = grid;
  const [minLng, minLat, maxLng, maxLat] = bounds;
  const dx = (maxLng - minLng) / Math.max(1, width - 1);
  const dy = (maxLat - minLat) / Math.max(1, height - 1);
  const finite = values.filter((v) => Number.isFinite(v));
  const dataMin = finite.length ? Math.min(...finite) : 0;
  const dataMax = finite.length ? Math.max(...finite) : 0;
  const interval = opts.interval && opts.interval > 0 ? opts.interval : niceInterval(dataMax - dataMin);
  const levels = opts.levels?.length
    ? [...opts.levels].filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
    : (() => {
        const out: number[] = [];
        const first = Math.ceil(dataMin / interval) * interval;
        for (let v = first; v <= dataMax + interval * 1e-6 && out.length < 64; v += interval) {
          out.push(Math.round(v * 1e8) / 1e8);
        }
        return out;
      })();

  const at = (r: number, c: number): number => values[r * width + c];
  const coord = (r: number, c: number): [number, number] => [minLng + c * dx, maxLat - r * dy];
  const interp = (a: [number, number], va: number, b: [number, number], vb: number, level: number): [number, number] => {
    const t = vb === va ? 0.5 : Math.max(0, Math.min(1, (level - va) / (vb - va)));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };

  const lines: Array<{ level: number; coordinates: [number, number][] }> = [];
  const labels: Array<{ level: number; coordinate: [number, number] }> = [];
  for (const level of levels) {
    const segments: Array<[[number, number], [number, number]]> = [];
    for (let r = 0; r < height - 1; r += 1) {
      for (let c = 0; c < width - 1; c += 1) {
        const v0 = at(r, c), v1 = at(r, c + 1), v2 = at(r + 1, c + 1), v3 = at(r + 1, c);
        if (![v0, v1, v2, v3].every(Number.isFinite)) continue;
        const code = (v0 >= level ? 8 : 0) | (v1 >= level ? 4 : 0) | (v2 >= level ? 2 : 0) | (v3 >= level ? 1 : 0);
        const p0 = coord(r, c), p1 = coord(r, c + 1), p2 = coord(r + 1, c + 1), p3 = coord(r + 1, c);
        const edgePoint = (edge: Edge): [number, number] => {
          switch (edge) {
            case 'top': return interp(p0, v0, p1, v1, level);
            case 'right': return interp(p1, v1, p2, v2, level);
            case 'bottom': return interp(p3, v3, p2, v2, level);
            case 'left': return interp(p0, v0, p3, v3, level);
          }
        };
        for (const [ea, eb] of marchingCase(code)) {
          segments.push([edgePoint(ea), edgePoint(eb)]);
        }
      }
    }
    const stitched = stitchSegments(segments);
    for (const chain of stitched) lines.push({ level, coordinates: chain });
    if (opts.showLabels !== false) {
      const longest = stitched.slice().sort((a, b) => b.length - a.length)[0];
      if (longest && longest.length >= 2) {
        labels.push({ level, coordinate: longest[Math.floor(longest.length / 2)] });
      }
    }
  }

  const colors = opts.colors?.length ? [...opts.colors] : [...DEFAULT_ISO_COLORS];
  const bandRanges: Array<{ min: number; max: number; color: string }> = [];
  for (let i = 0; i <= levels.length; i += 1) {
    bandRanges.push({
      min: i === 0 ? Number.NEGATIVE_INFINITY : levels[i - 1],
      max: i === levels.length ? Number.POSITIVE_INFINITY : levels[i],
      color: colors[i % colors.length],
    });
  }
  const legend: LegendItem[] = bandRanges.map((b) => ({
    label: b.min === Number.NEGATIVE_INFINITY
      ? `< ${b.max}`
      : b.max === Number.POSITIVE_INFINITY
        ? `≥ ${b.min}`
        : `${b.min} – ${b.max}`,
    color: b.color,
    shape: 'fill',
    range: [b.min, b.max],
    note: opts.legendTitle,
  }));

  const bands: IsolineResult['bands'] = [];
  if (opts.bands !== false) {
    const byBand = bandRanges.map(() => [] as [number, number][][]);
    for (let r = 0; r < height - 1; r += 1) {
      let c = 0;
      while (c < width - 1) {
        const v = at(r, c);
        const center = Number.isFinite(v) ? v : NaN;
        const bandIdx = Number.isFinite(center)
          ? levels.findIndex((l) => center < l) === -1 ? levels.length : levels.findIndex((l) => center < l)
          : -1;
        if (bandIdx < 0) { c += 1; continue; }
        // 沿行合并同色带相邻单元格，减少多边形数量
        let end = c + 1;
        while (end < width - 1) {
          const nv = at(r, end);
          const nIdx = Number.isFinite(nv)
            ? levels.findIndex((l) => nv < l) === -1 ? levels.length : levels.findIndex((l) => nv < l)
            : -1;
          if (nIdx !== bandIdx) break;
          end += 1;
        }
        const x0 = minLng + c * dx;
        const x1 = minLng + end * dx;
        const y0 = maxLat - (r + 1) * dy;
        const y1 = maxLat - r * dy;
        byBand[bandIdx].push(closedRing([[x0, y1], [x1, y1], [x1, y0], [x0, y0]]));
        c = end;
      }
    }
    bandRanges.forEach((b, i) => {
      if (byBand[i].length) bands.push({ level: i, min: b.min, max: b.max, color: b.color, polygons: byBand[i] });
    });
  }

  return { lines, bands, labels, levels, legend };
}
