/**
 * 几何与 WKT 工具契约（零引擎依赖）
 * 兼容旧版 OL2 SDK 的 WKT 投影转换、范围/点数组提取、球面面积与长度计算
 */

import type { Bounds, LngLat } from './common';

/** 面积单位，默认平方米 */
export type AreaUnits = 'meters' | 'kilometers' | 'hectares' | 'acres' | 'squareMiles';
/** 长度单位，默认米 */
export type LengthUnits = 'meters' | 'kilometers' | 'miles' | 'nauticalmiles' | 'feet';

/** 长度 / 面积计算选项 */
export interface GeometryMeasureOptions {
  /** 面积单位，默认 meters（平方米）；长度单位默认 meters（米） */
  units?: AreaUnits | LengthUnits;
  /** 结果小数位，默认不取整 */
  precision?: number;
}

/** WKT 工具方法集合（挂到 MapInstance 上） */
export interface WktUtils {
  /**
   * WKT 坐标系转换。
   * @param wkt 源 WKT 字符串
   * @param fromProjection 源投影，如 'EPSG:4326'
   * @param toProjection 目标投影，如 'EPSG:3857'；需为 OL 已注册投影
   */
  transformWkt(wkt: string, fromProjection: string, toProjection: string): string;
  /** 提取 WKT 的经纬度外接矩形 [west, south, east, north]（EPSG:4326） */
  getWktBounds(wkt: string): Bounds;
  /** 提取 WKT 几何的顶点坐标数组（EPSG:4326）；点返回单点，线/面返回首环顶点 */
  getWktPoints(wkt: string): LngLat[];
  /** 计算 WKT 几何的球面测地面积（默认平方米） */
  getWktArea(wkt: string, opts?: GeometryMeasureOptions): number;
  /** 计算 WKT 线/面几何的球面测地长度（默认米） */
  getWktLength(wkt: string, opts?: GeometryMeasureOptions): number;
}
