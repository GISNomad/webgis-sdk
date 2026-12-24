import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fromLonLat } from 'ol/proj';
import { OlEngine } from '../src/engines/ol/ol-engine';
import { jpegToPdf } from '../src/shared/pdf-writer';
import { TimelineClock, normalizeFrames } from '../src/shared/timeline-core';

// 最小 JPEG 字节（仅用于 PDF 封装测试，SOF 缺省时按默认尺寸适配）
const MIN_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9]);

beforeAll(() => {
  const proto = HTMLCanvasElement.prototype;
  const orig = proto.getContext;
  proto.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    const ctx = orig.apply(this, [type, ...rest] as never) as CanvasRenderingContext2D | null;
    if (ctx) return ctx;
    if (type === '2d') {
      return {
        canvas: this,
        createLinearGradient: () => ({ addColorStop() {} }),
        fillStyle: '', globalAlpha: 1,
        fillRect() {}, clearRect() {}, drawImage() {}, save() {}, restore() {},
        scale() {}, translate() {}, setTransform() {}, beginPath() {}, rect() {}, clip() {},
      } as unknown as CanvasRenderingContext2D;
    }
    return null;
  } as never;
  proto.toBlob = function (cb: BlobCallback, type?: string) {
    cb(new Blob([MIN_JPEG as BlobPart], { type: type ?? 'image/jpeg' }));
  } as never;
});

function makeEngine(): OlEngine {
  const host = document.createElement('div');
  host.style.width = '800px';
  host.style.height = '600px';
  document.body.appendChild(host);
  return new OlEngine(host, { center: [116.4, 39.9], zoom: 10 });
}

const POINTS = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 'p1', geometry: { type: 'Point', coordinates: [116.40, 39.90] }, properties: { name: 'A', time: '2024-01-01' } },
    { type: 'Feature', id: 'p2', geometry: { type: 'Point', coordinates: [116.42, 39.92] }, properties: { name: 'B', time: '2024-01-02' } },
    { type: 'Feature', id: 'p3', geometry: { type: 'Point', coordinates: [117.40, 39.90] }, properties: { name: 'C', time: '2024-01-03' } },
  ],
};

describe('G 类导出与反导（G2 / G4 / G5 / G7）', () => {
  it('G2 exportPdf 返回合法单页 PDF Blob', async () => {
    const engine = makeEngine();
    const blob = await engine.exportPdf({ autoDownload: false, title: 'Test Map' });
    expect(blob.type).toBe('application/pdf');
    const text = await blob.text();
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Type /Page');
    expect(text).toContain('/DCTDecode');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    engine.destroy();
  });

  it('jpegToPdf 拒绝非 JPEG 输入', () => {
    expect(() => jpegToPdf('data:image/png;base64,AAAA')).toThrow(/JPEG/);
  });

  it('G4 toWkt 支持要素 ID 与图层 ID 两种模式', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    expect(engine.toWkt('p1')).toMatch(/^POINT\(116\.4 39\.9\)/);
    const all = engine.toWkt('pts') as string[];
    expect(all).toHaveLength(3);
    expect(all[0]).toContain('POINT');
    expect(engine.toWkt('missing')).toBeNull();
    engine.destroy();
  });

  it('G5 toKml 导出 KML 文档并包含要素名称', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    const kml = engine.toKml('pts');
    expect(kml).toContain('<kml');
    expect(kml).toContain('<Placemark id="p1">');
    expect(kml).toContain('<Point><coordinates>');
    engine.destroy();
  });

  it('G7 getFeaturesInExtent 仅返回范围内要素并附带 layerId', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    const hits = engine.getFeaturesInExtent([116.3, 39.8, 116.5, 40.0]);
    expect(hits).toHaveLength(2);
    expect(hits[0].properties?.layerId).toBe('pts');
    expect(engine.getFeaturesInExtent([116.3, 39.8, 116.5, 40.0], { layerIds: ['other'] })).toHaveLength(0);
    engine.destroy();
  });
});

describe('K 类时间轴与时空（K1–K17）', () => {
  it('纯时钟：排序去重、播放/暂停/停止/循环/速度/范围', () => {
    const ticks: number[] = [];
    const clock = new TimelineClock({
      frames: ['2024-01-03', '2024-01-01', '2024-01-02'],
      speed: 2,
      loop: true,
      events: { tick: (t) => ticks.push(t) },
    });
    expect(clock.getFrames().map((f) => f.time)).toEqual(
      normalizeFrames(['2024-01-01', '2024-01-02', '2024-01-03']).map((f) => f.time),
    );
    expect(clock.range[0]).toBeLessThan(clock.range[1]);
    clock.seek('2024-01-02');
    expect(clock.frameIndex).toBe(1);
    clock.play();
    expect(clock.isPlaying).toBe(true);
    clock.advance(200);
    expect(clock.time).toBeGreaterThan(Date.parse('2024-01-02'));
    clock.setSpeed(4);
    expect(clock.playSpeed).toBe(4);
    clock.setRange('2024-01-01', '2024-01-02');
    expect(clock.time).toBeLessThanOrEqual(Date.parse('2024-01-02'));
    clock.pause();
    expect(clock.isPlaying).toBe(false);
    clock.stop();
    expect(clock.time).toBe(clock.range[0]);
    expect(ticks.length).toBeGreaterThan(0);
    clock.dispose();
  });

  it('K1–K11 时间轴 DOM 控制器完整可用', () => {
    const engine = makeEngine();
    const frames = ['2024-01-01', '2024-01-02', '2024-01-03'];
    const tl = engine.createTimeline({ frames, initialTime: frames[0] });
    expect(tl.element.classList.contains('wgs-timeline')).toBe(true);
    expect(tl.getFrames()).toHaveLength(3);
    const seen: number[] = [];
    const off = tl.onTick((t) => seen.push(t));
    tl.addFrames(['2024-01-04']);
    expect(tl.getFrames()).toHaveLength(4);
    tl.seek('2024-01-03');
    expect(seen.length).toBeGreaterThan(0);
    tl.setSpeed(2); tl.setLoop(true);
    expect(tl.getStatus().speed).toBe(2);
    expect(tl.getStatus().loop).toBe(true);
    tl.play();
    expect(tl.getStatus().playing).toBe(true);
    tl.pause(); tl.stop();
    expect(tl.getCurrentTime()).toBe(Date.parse('2024-01-01'));
    off();
    tl.remove();
    engine.destroy();
  });

  it('K12 addTimeSeriesService 按时相切换图层', () => {
    const engine = makeEngine();
    const svc = engine.addTimeSeriesService({
      id: 'ts', url: 'https://example.com/wms', layer: 'base',
      times: ['2024-01-01', '2024-01-02'],
    });
    expect(svc.layerIds).toHaveLength(2);
    expect((engine.getLayer(svc.layerIds[0]) as { visible: boolean }).visible).toBe(true);
    svc.seek('2024-01-02');
    expect((engine.getLayer(svc.layerIds[0]) as { visible: boolean }).visible).toBe(false);
    expect((engine.getLayer(svc.layerIds[1]) as { visible: boolean }).visible).toBe(true);
    svc.remove();
    engine.destroy();
  });

  it('K13/K14 移动要素与轨迹回放插值位置并绘制轨迹线', () => {
    const engine = makeEngine();
    const track = [
      { time: '2024-01-01', lngLat: [116.40, 39.90] as [number, number] },
      { time: '2024-01-03', lngLat: [116.44, 39.94] as [number, number] },
    ];
    const moving = engine.addMovingFeature(track);
    moving.seek('2024-01-02');
    expect(moving.getPosition()[0]).toBeCloseTo(116.42, 4);
    expect(moving.getPosition()[1]).toBeCloseTo(39.92, 4);
    moving.remove();

    const onEnd = vi.fn();
    const playback = engine.addTrajectoryPlayback(track, { onEnd, autoPlay: false });
    expect(engine.getAllLayers().some((l) => (l as { id?: string }).id === `${playback.id}-line`)).toBe(true);
    playback.timeline.seek('2024-01-03');
    expect(onEnd).toHaveBeenCalled();
    playback.remove();
    engine.destroy();
  });

  it('K15/K16 图层时间绑定与多时间轴联动', () => {
    const engine = makeEngine();
    engine.addGeoJSON(POINTS, { id: 'pts' });
    const a = engine.createTimeline({ frames: ['2024-01-01', '2024-01-02', '2024-01-03'] });
    const b = engine.createTimeline({ frames: ['2024-01-01', '2024-01-02', '2024-01-03'] });
    const unbind = a.bindTimelineToLayers(['pts']);
    expect((engine.getLayer('pts') as { hasTimeBinding?: boolean }).hasTimeBinding).toBe(true);
    const unsync = a.sync(b);
    a.seek('2024-01-02');
    expect(b.getCurrentTime()).toBe(a.getCurrentTime());
    unsync(); unbind();
    a.remove(); b.remove();
    engine.destroy();
  });

  it('K17 exportTimelineFrames 逐帧导出 Blob 数组', async () => {
    const engine = makeEngine();
    const tl = engine.createTimeline({ frames: ['2024-01-01', '2024-01-02'] });
    const frames = await engine.exportTimelineFrames();
    expect(frames).toHaveLength(2);
    expect(frames[0].size).toBeGreaterThan(0);
    expect(tl.getCurrentTime()).toBe(Date.parse('2024-01-01'));
    tl.remove();
    engine.destroy();
  });
});

describe('H 类编排（H2/H3/H5/H7/H8/H11）', () => {
  it('H2 multiPaneLayout 创建多个窗格与同步控制器', () => {
    const engine = makeEngine();
    const panes = engine.multiPaneLayout({
      panes: [{ id: 'left', title: '左', center: [116.4, 39.9], zoom: 8 }, { id: 'right', title: '右', zoom: 12 }],
      sync: true,
    });
    expect(panes.panes).toHaveLength(2);
    expect(panes.element.querySelector('[data-pane-id="left"]')).not.toBeNull();
    panes.setLayout('vertical');
    expect(panes.element.style.flexDirection).toBe('column');
    panes.remove();
    engine.destroy();
  });

  it('H3 syncMaps 同步两图视图', () => {
    const e1 = makeEngine();
    const e2 = makeEngine();
    const sync = e1.syncMaps([e1.map, e2.map]);
    e1.view.setCenter([1000, 2000]);
    e1.map.dispatchEvent('moveend');
    expect(e2.view.getCenter()?.[0]).toBeCloseTo(1000, 2);
    sync.stop();
    e1.destroy(); e2.destroy();
  });

  it('H5 differenceHighlight 计算 A−B 差异并上图', () => {
    const engine = makeEngine();
    const a = 'POLYGON((116.40 39.90, 116.42 39.90, 116.42 39.92, 116.40 39.92, 116.40 39.90))';
    const b = 'POLYGON((116.41 39.90, 116.42 39.90, 116.42 39.92, 116.41 39.92, 116.41 39.90))';
    const diff = engine.differenceHighlight(a, b);
    expect(diff.result.features.length).toBeGreaterThan(0);
    expect(engine.getLayer(diff.layerId)).toBeDefined();
    diff.remove();
    expect(engine.getLayer(diff.layerId)).toBeUndefined();
    engine.destroy();
  });

  it('H7 insetMap 与 H8 magnifier 创建辅助视图', () => {
    const engine = makeEngine();
    const inset = engine.insetMap([116.39, 39.89, 116.41, 39.91], { title: '画中画' });
    expect(inset.element.classList.contains('wgs-inset')).toBe(true);
    inset.setBounds([116.40, 39.90, 116.42, 39.92]);
    inset.remove();
    const mag = engine.magnifier(116.4, 39.9, 3);
    expect(mag.element.classList.contains('wgs-magnifier')).toBe(true);
    mag.setPosition(116.41, 39.91);
    mag.setFactor(4);
    mag.remove();
    engine.destroy();
  });

  it('H11 responsiveLayout 返回可停止句柄', () => {
    const engine = makeEngine();
    const responsive = engine.responsiveLayout();
    expect(typeof responsive.stop).toBe('function');
    responsive.remove();
    engine.destroy();
  });
});

describe('L 类定位与视图（L3/L4/L8/L10–L17）', () => {
  it('L3 viewHistory 记录与前进后退', () => {
    const engine = makeEngine();
    const history = engine.viewHistory();
    engine.view.setCenter(fromLonLat([116.5, 40.0]));
    engine.map.dispatchEvent('moveend');
    expect(history.canBack()).toBe(true);
    history.back();
    expect(engine.getViewState().center[0]).toBeCloseTo(116.4, 3);
    expect(history.canForward()).toBe(true);
    history.forward();
    expect(engine.getViewState().center[0]).toBeCloseTo(116.5, 3);
    engine.destroy();
  });

  it('L4 lockView / unlockView 禁用并恢复交互', () => {
    const engine = makeEngine();
    const lock = engine.lockView({});
    expect(lock.locked).toBe(true);
    expect(engine.map.getInteractions().getArray().every((i) => i.getActive())).toBe(false);
    engine.unlockView();
    expect(engine.map.getInteractions().getArray().every((i) => i.getActive())).toBe(true);
    engine.destroy();
  });

  it('L8 animateAlong 沿路径更新中心并触发 onEnd', () => {
    const engine = makeEngine();
    const onEnd = vi.fn();
    engine.animateAlong([[116.4, 39.9], [116.42, 39.92]], { duration: 120, onEnd });
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        expect(engine.getViewState().center[0]).toBeGreaterThan(116.4);
        expect(onEnd).toHaveBeenCalled();
        engine.destroy();
        resolve();
      }, 260);
    });
  });

  it('L10/L14 定位点显示与样式更新', () => {
    const engine = makeEngine();
    const loc = engine.showLocation(116.4, 39.9, { pulse: true });
    expect(engine.getLayer(loc.layerId)).toBeDefined();
    loc.setPosition(116.41, 39.91);
    engine.setLocateStyle({ circleColor: '#dc2626', pulse: false });
    loc.remove();
    expect(engine.getLayer(loc.layerId)).toBeUndefined();
    engine.destroy();
  });

  it('L11–L13/L15 持续跟踪、跟随与当前位置', async () => {
    const engine = makeEngine();
    const stopWatch = vi.fn();
    let onUpdateCb: ((p: [number, number]) => void) | null = null;
    const tracker = engine.trackLocation({
      watchProvider: (onUpdate) => { onUpdateCb = onUpdate; return stopWatch; },
      follow: true,
      onUpdate: vi.fn(),
    });
    onUpdateCb!([116.45, 39.95]);
    expect(engine.getViewState().center[0]).toBeCloseTo(116.45, 3);
    expect(await engine.getCurrentPosition()).toEqual([116.45, 39.95]);
    engine.stopTracking();
    expect(stopWatch).toHaveBeenCalled();
    engine.followLocation(false);
    tracker.stop();
    engine.destroy();
  });

  it('L15 getCurrentPosition 无 provider 且无Browser定位时拒绝', async () => {
    const engine = makeEngine();
    await expect(engine.getCurrentPosition()).rejects.toThrow(/定位/);
    engine.destroy();
  });

  it('L16/L17 地理编码与逆地理编码支持 provider 注入', async () => {
    const engine = makeEngine();
    const coords = await engine.addressToCoord('北京市', {
      provider: async (addr) => (addr === '北京市' ? [[116.4, 39.9]] : []),
    });
    expect(coords).toEqual([[116.4, 39.9]]);
    const addr = await engine.coordToAddress(116.4, 39.9, {
      provider: async () => '北京市东城区',
    });
    expect(addr).toBe('北京市东城区');
    engine.destroy();
  });
});
