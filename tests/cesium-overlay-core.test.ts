import { describe, expect, it } from 'vitest';
import {
  cameraPoseSignature, computeDeckViewState, computeEnuCameraPose,
  ecefToThreeEnu, geodeticToEcef, heightToDeckZoom, isUnitVector,
  type CesiumCameraPose,
} from '../src/engines/cesium/cesium-overlay-core';

const ORIGIN: [number, number] = [116.397, 39.908];
const RAD = Math.PI / 180;

function topDownPose(height = 1000): CesiumCameraPose {
  const pos = geodeticToEcef(ORIGIN, height);
  const ground = geodeticToEcef(ORIGIN, 0);
  const len = Math.hypot(pos.x - ground.x, pos.y - ground.y, pos.z - ground.z);
  const lat = ORIGIN[1] * RAD;
  const lon = ORIGIN[0] * RAD;
  return {
    position: pos,
    direction: { x: (ground.x - pos.x) / len, y: (ground.y - pos.y) / len, z: (ground.z - pos.z) / len },
    // 正北方向（航向 0° 时 Cesium 相机 up 指向当地正北，而非地轴 +Z）
    up: {
      x: -Math.sin(lat) * Math.cos(lon),
      y: -Math.sin(lat) * Math.sin(lon),
      z: Math.cos(lat),
    },
    fovy: 60 * RAD,
    aspect: 16 / 9,
    height,
    center: ORIGIN,
    heading: 0,
    pitch: -Math.PI / 2,
  };
}

describe('Cesium → Three.js / deck.gl 相机同步核心', () => {
  it('ECEF 原点与 ENU 三个方向映射正确（+X 东、+Y 天、-Z 北）', () => {
    const o = geodeticToEcef(ORIGIN);
    expect(ecefToThreeEnu(o, ORIGIN, true)).toEqual({ x: 0, y: 0, z: 0 });
    const east = { x: o.x - Math.sin(ORIGIN[0] * RAD) * 1000, y: o.y + Math.cos(ORIGIN[0] * RAD) * 1000, z: o.z };
    const up = { x: o.x + Math.cos(ORIGIN[0] * RAD) * Math.cos(ORIGIN[1] * RAD) * 1000,
      y: o.y + Math.sin(ORIGIN[0] * RAD) * Math.cos(ORIGIN[1] * RAD) * 1000,
      z: o.z + Math.sin(ORIGIN[1] * RAD) * 1000 };
    const e = ecefToThreeEnu(east, ORIGIN, true);
    const u = ecefToThreeEnu(up, ORIGIN, true);
    expect(e.x).toBeCloseTo(1000, 3);
    expect(Math.abs(e.y)).toBeLessThan(1e-6);
    expect(Math.abs(e.z)).toBeLessThan(1e-6);
    expect(u.y).toBeCloseTo(1000, 3);
    expect(Math.abs(u.x)).toBeLessThan(1e-6);
    expect(Math.abs(u.z)).toBeLessThan(1e-6);
  });

  it('垂直俯视时 Three.js 相机在原点正上方，视线朝下，视场角按弧度转角度', () => {
    const pose = computeEnuCameraPose(topDownPose(2000), ORIGIN);
    expect(pose.position.y).toBeCloseTo(2000, 2);
    expect(Math.abs(pose.position.x)).toBeLessThan(1e-6);
    expect(Math.abs(pose.position.z)).toBeLessThan(1e-6);
    expect(pose.direction.y).toBeCloseTo(-1, 6);
    expect(pose.up.z).toBeCloseTo(-1, 6);
    expect(pose.fov).toBeCloseTo(60, 6);
    expect(pose.aspect).toBeCloseTo(16 / 9, 6);
    expect(pose.near).toBeGreaterThan(0);
    expect(pose.far).toBeGreaterThan(pose.near);
    expect(isUnitVector(pose.direction)).toBe(true);
    expect(isUnitVector(pose.up)).toBe(true);
  });

  it('deck.gl 视图状态将 Cesium 俯仰/航向转换为 MapView 约定', () => {
    const pose = topDownPose(4000);
    const deck = computeDeckViewState(pose);
    expect(deck.longitude).toBe(ORIGIN[0]);
    expect(deck.latitude).toBe(ORIGIN[1]);
    expect(deck.pitch).toBe(0);
    expect(deck.bearing).toBe(0);
    expect(deck.zoom).toBeCloseTo(heightToDeckZoom(4000), 6);

    const tilted = { ...pose, pitch: -35 * RAD, heading: 45 * RAD };
    expect(computeDeckViewState(tilted).pitch).toBeCloseTo(55, 6);
    expect(computeDeckViewState(tilted).bearing).toBeCloseTo(45, 6);
    expect(computeDeckViewState(tilted, 1).zoom).toBeCloseTo(deck.zoom + 1, 6);
  });

  it('相机签名对相同位姿稳定，位姿变化后改变', () => {
    const a = topDownPose(1000);
    expect(cameraPoseSignature(a)).toBe(cameraPoseSignature(topDownPose(1000)));
    expect(cameraPoseSignature(a)).not.toBe(cameraPoseSignature(topDownPose(1500)));
    expect(cameraPoseSignature(a, 1)).not.toBe(cameraPoseSignature(a, 2));
  });
});
