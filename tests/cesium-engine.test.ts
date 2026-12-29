/** Cesium 引擎契约与三维算法单测（无需 WebGL） */

import { describe, expect, it } from 'vitest';
import {
  CESIUM_CAPABILITY_MATRIX, CESIUM_ENGINE_ID, createCesiumMapPage,
} from '../src/cesium';
import { SdkError } from '../src/types/common';
import { normalizeGeometryInput, parseWkt, stringifyWkt } from '../src/shared/wkt-parser';
import { resolveVectorData } from '../src/engines/cesium/cesium-data';
import {
  applyClippingPlanes, clearClippingPlanes, computeCutFillVolume3D,
  computeViewshed3D, createSceneElevationSampler, lineOfSight3D,
} from '../src/engines/cesium/cesium-3d';
import type { CesiumLayerRecord } from '../src/engines/cesium/cesium-layers';
import {
  hasExplicitExportResolution, resolveExportResolutionScale, withExportResolution,
} from '../src/engines/cesium/cesium-export';

function mockViewer(heightAt: (lng: number, lat: number) => number = () => 100) {
  return {
    scene: {
      sampleHeight: (carto: { longitude: number; latitude: number }) =>
        heightAt((carto.longitude * 180) / Math.PI, (carto.latitude * 180) / Math.PI),
    },
  } as unknown as import('cesium').Viewer;
}

describe('零依赖 WKT 解析', () => {
  it('解析常见几何并可逆序列化', () => {
    const cases = [
      'POINT (116.4 39.9)',
      'LINESTRING (116.3 39.8, 116.5 40.0)',
      'POLYGON ((116 39, 117 39, 117 40, 116 39))',
      'MULTIPOINT (116.1 39.1, 116.2 39.2)',
      'MULTILINESTRING ((116 39, 117 39), (116 40, 117 40))',
      'MULTIPOLYGON (((116 39, 117 39, 117 40, 116 39)))',
    ];
    for (const wkt of cases) {
      const geom = parseWkt(wkt);
      expect(geom.type).toBeTruthy();
      const back = stringifyWkt(geom);
      expect(stringifyWkt(parseWkt(back))).toBe(back);
    }
  });

  it('支持 SRID / Z / EMPTY / GeometryCollection', () => {
    expect(parseWkt('SRID=4326;POINT Z (116.4 39.9 88)').coordinates).toEqual([116.4, 39.9, 88]);
    expect(parseWkt('POLYGON EMPTY').coordinates).toEqual([]);
    expect(parseWkt('GEOMETRYCOLLECTION (POINT(116 39), LINESTRING(116 39, 117 40))').type)
      .toBe('GeometryCollection');
  });

  it('非法 WKT 抛 INVALID_COORD', () => {
    expect(() => parseWkt('NOTAGEOM (1 2)')).toThrowError(SdkError);
    try { parseWkt('POINT (abc def)'); } catch (e) {
      expect((e as SdkError).code).toBe('INVALID_COORD');
    }
  });

  it('normalizeGeometryInput 支持 WKT / GeoJSON / Feature', () => {
    expect(normalizeGeometryInput('POINT(116 39)').type).toBe('Point');
    expect(normalizeGeometryInput({ type: 'Feature', geometry: { type: 'Point', coordinates: [116, 39] }, properties: {} }).type)
      .toBe('Point');
  });
});

describe('Cesium 矢量数据解析', () => {
  it('解析 GeoJSON / WKT / CSV / KML / TopoJSON', async () => {
    const geo = await resolveVectorData({ id: 'g', type: 'geojson', data: {
      type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [116, 39] } }],
    } });
    expect(geo.features).toHaveLength(1);
    expect((await resolveVectorData({ id: 'w', type: 'wkt', data: 'LINESTRING(116 39, 117 40)' })).features).toHaveLength(1);
    expect((await resolveVectorData({ id: 'c', type: 'csv', data: 'lng,lat,name\n116.4,39.9,A\n' })).features).toHaveLength(1);
    expect((await resolveVectorData({ id: 'k', type: 'kml', data: '<kml><Document><Placemark><name>P</name><Point><coordinates>116.4,39.9</coordinates></Point></Placemark></Document></kml>' })).features).toHaveLength(1);
    expect((await resolveVectorData({ id: 't', type: 'topojson', data: {
      type: 'Topology',
      objects: { a: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [116, 39] }] } },
      arcs: [],
    } })).features).toHaveLength(1);
  });
});

describe('Cesium 三维分析算法', () => {
  it('场景高程采样器封装 scene.sampleHeight', () => {
    const sampler = createSceneElevationSampler(mockViewer((lng) => 100 + lng));
    expect(sampler.sample(116, 39)).toBe(216);
  });

  it('通视分析识别遮挡与可见', async () => {
    const flat = await lineOfSight3D(mockViewer(() => 100), [116.3, 39.9], [116.5, 39.9], { observerHeight: 20, targetHeight: 10 });
    expect(flat.visible).toBe(true);
    const blocked = await lineOfSight3D(mockViewer((lng) => (lng > 116.38 && lng < 116.42 ? 800 : 100)), [116.3, 39.9], [116.5, 39.9]);
    expect(blocked.visible).toBe(false);
    expect(blocked.maxBlockage).toBeGreaterThan(0);
  });

  it('可视域输出网格统计与轮廓', () => {
    const result = computeViewshed3D(mockViewer(() => 50), [116.4, 39.9], { radius: 1200, cellSize: 200 });
    expect(result.totalCount).toBeGreaterThan(30);
    expect(result.visibleCount).toBeGreaterThan(0);
    expect(result.visibleHull.length).toBeGreaterThan(8);
  });

  it('挖填方量按设计高程面统计', () => {
    const result = computeCutFillVolume3D(mockViewer(() => 200), [116.39, 39.89, 116.41, 39.91], {
      designHeight: 150, sampleSpacing: 100,
    });
    expect(result.cutVolume).toBeGreaterThan(0);
    expect(result.fillVolume).toBe(0);
    expect(result.sampleCount).toBeGreaterThan(0);
  });

  it('3D Tiles 裁剪面应用与清除', () => {
    const tileset = {
      boundingSphere: { center: { x: 1, y: 2, z: 3 }, radius: 100 },
      clippingPlanes: undefined as unknown,
    };
    const records = [{ id: 'tiles', kind: 'tileset', tileset }] as unknown as CesiumLayerRecord[];
    const applied = applyClippingPlanes(records, { planes: [{ normal: [0, 0, 1], distance: 10 }] });
    expect(applied).toBe(1);
    expect(tileset.clippingPlanes).toBeTruthy();
    expect(clearClippingPlanes(records)).toBe(1);
  });
});

describe('Cesium 高分辨率出图', () => {
  it('解析 scale / resolutionScale / dpi 并钳制安全边界', () => {
    expect(resolveExportResolutionScale()).toBe(1);
    expect(resolveExportResolutionScale({ scale: 2 })).toBe(2);
    expect(resolveExportResolutionScale({ resolutionScale: 3 })).toBe(3);
    expect(resolveExportResolutionScale({ dpi: 192 })).toBe(2);
    expect(resolveExportResolutionScale({ scale: 2, resolutionScale: 3, dpi: 96 })).toBe(2);
    expect(resolveExportResolutionScale({ scale: 99 })).toBe(4);
    expect(resolveExportResolutionScale({ scale: 0.1 })).toBe(0.5);
    expect(resolveExportResolutionScale({ scale: Number.NaN })).toBe(1);
    expect(resolveExportResolutionScale({ scale: -2 })).toBe(1);
    expect(hasExplicitExportResolution()).toBe(false);
    expect(hasExplicitExportResolution({ scale: 1 })).toBe(true);
    expect(hasExplicitExportResolution({ dpi: 192 })).toBe(true);
  });

  it('取帧期间临时提升分辨率，完成后恢复并重绘', async () => {
    let resizeCount = 0;
    let renderCount = 0;
    const viewer = {
      resolutionScale: 1,
      resize() { resizeCount += 1; },
      scene: { render() { renderCount += 1; } },
    };
    const seen: number[] = [];
    const blob = await withExportResolution(viewer, { scale: 2 }, async () => {
      seen.push(viewer.resolutionScale);
      return new Blob(['hi-dpi']);
    });
    expect(seen).toEqual([2]);
    expect(viewer.resolutionScale).toBe(1);
    expect(resizeCount).toBe(2);
    expect(renderCount).toBe(2);
    expect(blob.size).toBe(6);
  });

  it('默认倍率不扰动 Viewer，取帧异常仍恢复原分辨率', async () => {
    let resizeCount = 0;
    const viewer = {
      resolutionScale: 1.5,
      resize() { resizeCount += 1; },
      scene: { render() { /* noop */ } },
    };
    await withExportResolution(viewer, {}, async () => { expect(viewer.resolutionScale).toBe(1.5); });
    expect(resizeCount).toBe(0);

    await expect(withExportResolution(viewer, { dpi: 288 }, async () => {
      expect(viewer.resolutionScale).toBe(3);
      throw new Error('capture failed');
    })).rejects.toThrow('capture failed');
    expect(viewer.resolutionScale).toBe(1.5);
    expect(resizeCount).toBe(2);

    const seen: number[] = [];
    await withExportResolution(viewer, { scale: 1 }, async () => { seen.push(viewer.resolutionScale); });
    expect(seen).toEqual([1]);
    expect(viewer.resolutionScale).toBe(1.5);
    expect(resizeCount).toBe(4);
  });
});

describe('Cesium 入口契约', () => {
  it('暴露引擎标识与能力矩阵', () => {
    expect(CESIUM_ENGINE_ID).toBe('cesium');
    expect(CESIUM_CAPABILITY_MATRIX['layer:3d-tiles'].supported).toBe(true);
    expect(CESIUM_CAPABILITY_MATRIX['compare:swipe'].supported).toBe(true);
    expect(CESIUM_CAPABILITY_MATRIX['basemap:switch'].supported).toBe(true);
    expect(CESIUM_CAPABILITY_MATRIX['layer:thematic'].supported).toBe(true);
    expect(CESIUM_CAPABILITY_MATRIX['service:ogc'].supported).toBe(true);
    expect(CESIUM_CAPABILITY_MATRIX['timeline:viewport'].supported).toBe(true);
    expect(CESIUM_CAPABILITY_MATRIX['interaction:edit'].supported).toBe(true);
    expect(CESIUM_CAPABILITY_MATRIX['layer:mvt'].supported).toBe(true);
    expect(CESIUM_CAPABILITY_MATRIX['layer:pmtiles'].supported).toBe(true);
  });

  it('拒绝非 cesium 引擎配置', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      createCesiumMapPage(host, { engine: 'ol' });
      throw new Error('should not reach');
    } catch (e) {
      expect((e as SdkError).code).toBe('INVALID_CONFIG');
    } finally {
      host.remove();
    }
  });
});
