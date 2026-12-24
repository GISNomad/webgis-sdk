import { describe, expect, it } from 'vitest';
import {
  formatCursorCoord,
  gcj02ToBd09,
  toDms,
  toUtm,
  transformCoord,
  wgs84ToGcj02,
} from '../src/shared/coord-transform';

describe('坐标系转换', () => {
  it('境外坐标不做 GCJ-02 偏移', () => {
    expect(wgs84ToGcj02([121.5, 31.2])).not.toEqual([121.5, 31.2]); // 上海在境内
    expect(wgs84ToGcj02([-73.98, 40.75])).toEqual([-73.98, 40.75]); // 纽约在境外
  });

  it('北京 WGS84 → GCJ-02 → BD-09 偏移量在合理范围', () => {
    const gcj = wgs84ToGcj02([116.397, 39.908]);
    expect(gcj[0] - 116.397).toBeGreaterThan(0.004);
    expect(gcj[0] - 116.397).toBeLessThan(0.008);
    const bd = gcj02ToBd09(gcj);
    expect(bd[0] - gcj[0]).toBeGreaterThan(0.005);
    expect(bd[1] - gcj[1]).toBeGreaterThan(0.005);
  });

  it('transformCoord 正确处理四种 CRS', () => {
    const wgs: [number, number] = [116.397, 39.908];
    expect(transformCoord(wgs, 'EPSG:4326')).toEqual(wgs);
    expect(transformCoord(wgs, 'CGCS2000')).toEqual(wgs);
    expect(transformCoord(wgs, 'GCJ-02')).toEqual(wgs84ToGcj02(wgs));
    expect(transformCoord(wgs, 'BD-09')).toEqual(gcj02ToBd09(wgs84ToGcj02(wgs)));
  });
});

describe('坐标格式化', () => {
  it('度分秒带半球标识', () => {
    expect(toDms(116.5, false, 2)).toBe('116°30′00.00″E');
    expect(toDms(-39.908, true, 1)).toBe('39°54′28.8″S');
  });

  it('北京坐标落 UTM 50N 带', () => {
    const u = toUtm([116.397, 39.908]);
    expect(u.zone).toBe(50);
    expect(u.hemisphere).toBe('N');
    expect(u.easting).toBeGreaterThan(400000);
    expect(u.easting).toBeLessThan(600000);
  });

  it('formatCursorCoord 支持 decimal / dms / utm 三种格式', () => {
    const coord: [number, number] = [116.397, 39.908];
    expect(formatCursorCoord(coord, { format: 'decimal', precision: 3, showLabel: false })).toBe('116.397, 39.908');
    expect(formatCursorCoord(coord, { format: 'dms', precision: 6, showLabel: true })).toContain('经度');
    expect(formatCursorCoord(coord, { format: 'utm', precision: 2 })).toMatch(/^50N \d+ m E/);
    expect(formatCursorCoord(coord, { format: 'decimal', crs: 'GCJ-02', precision: 6, showLabel: false }))
      .not.toBe(formatCursorCoord(coord, { format: 'decimal', crs: 'EPSG:4326', precision: 6, showLabel: false }));
  });
});
