/** Leaflet 示例中心注册、独立导航与 API 文档契约 */

import { describe, expect, it } from 'vitest';
import { ENGINE_MAP, ENGINE_OPTIONS, resolveEngineId } from '../demo/engines';
import { CATEGORIES, CATEGORIES_BY_ENGINE, EXAMPLE_MAP, EXAMPLES } from '../demo/catalog';

describe('示例中心与文档引擎注册', () => {
  it('ENGINE_OPTIONS 包含 leaflet 且指向独立文档', () => {
    const opt = ENGINE_MAP.get('leaflet');
    expect(opt).toBeDefined();
    expect(opt?.label).toContain('Leaflet');
    expect(opt?.docFile).toBe('api/leaflet.md');
    expect(resolveEngineId('leaflet')).toBe('leaflet');
    expect(ENGINE_OPTIONS.map((e) => e.id)).toContain('leaflet');
  });

  it('Leaflet 独立示例分类与 OpenLayers 对齐（不含不支持的 ECharts 分类）', () => {
    const cats = CATEGORIES_BY_ENGINE.leaflet;
    expect(cats.length).toBe(9);
    expect(cats.every((c) => c.engine === 'leaflet')).toBe(true);
    expect(CATEGORIES.filter((c) => c.engine === 'leaflet').length).toBe(cats.length);
    expect(cats.map((c) => c.id)).toEqual([
      'leaflet-start', 'leaflet-data', 'leaflet-analysis', 'leaflet-layers',
      'leaflet-composition', 'leaflet-time-view', 'leaflet-services', 'leaflet-effects', 'leaflet-extensions',
    ]);
    const olCategories = CATEGORIES_BY_ENGINE.ol.map((c) => c.id);
    expect(cats.every((c) => olCategories.includes(c.id.replace(/^leaflet-/, '')))).toBe(true);
  });

  it('Leaflet 示例自包含且按需加载引擎', () => {
    const items = EXAMPLES.filter((e) => e.engine === 'leaflet');
    expect(items.length).toBe(EXAMPLES.filter((e) => e.engine === 'ol').length);
    expect(new Set(items.map((e) => e.id)).size).toBe(items.length);
    for (const item of items) {
      expect(item.source).toContain('loadLeaflet()');
      expect(item.source).toContain('createLeafletMapPage');
      expect(item.source).toContain('setPage(page)');
      expect(CATEGORIES_BY_ENGINE.leaflet.some((c) => c.id === item.category)).toBe(true);
      expect(EXAMPLE_MAP.get(item.id)).toBe(item);
    }
    expect(items.map((e) => e.id)).toContain('leaflet-page-shell');
    expect(items.map((e) => e.id)).toContain('leaflet-compare');
    expect(items.map((e) => e.id)).toContain('leaflet-export');
    expect(items.map((e) => e.id)).toContain('leaflet-draw-marker');
    expect(items.map((e) => e.id)).toContain('leaflet-service-public-wfs');
    expect(items.map((e) => e.id)).toContain('leaflet-service-eox-wmts');
    expect(items.map((e) => e.id)).toContain('leaflet-service-arcgis');
    expect(items.map((e) => e.id)).toContain('leaflet-service-ogc-batch');
  });
});
