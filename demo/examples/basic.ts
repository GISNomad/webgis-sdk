/** 基础能力独立示例：页面壳 / 数据解析 / 分析专题 / 图层 / 编排 / 时序视图 */

import type { MapPage } from '../../src/types/map-page';
import type { HighlightHandle } from '../../src/types/data';
import {
  BASIC_TOOLBAR_ITEMS, DEMO_GEOJSON, PUBLIC_WFS_URL, SQ_A, SQ_B, POLYGON_TYPES,
  ensureCustomTool, ensureDemoData, ensureOverlay, removeIfExists,
} from './common';

export interface ExampleContext {
  page: MapPage;
  key: string;
  log: (...args: unknown[]) => void;
  hint: (text: string) => void;
  /** 按自定义配置重建当前示例地图页 */
  remount: (config: Record<string, unknown>) => MapPage;
}

export type ExampleRunner = (ctx: ExampleContext) => void | (() => void) | Promise<void | (() => void)>;

type LooseMap = Record<string, (...args: unknown[]) => unknown>;
const M = (page: MapPage): LooseMap => page.map as unknown as LooseMap;

export const BASIC_RUNNERS: Record<string, ExampleRunner> = {
  // ---------- 快速入门 ----------
  'page-standard': ({ page, key, log }) => {
    log(key.trim()
      ? '标准页面已就绪，左上角可切换天地图矢量 / 影像底图'
      : '标准页面已就绪，使用内置离线经纬网底图；填写天地图 key 后可切换矢量 / 影像底图');
    page.map.on('click', (e: unknown) => log('[点击]', (e as { lngLat?: unknown }).lngLat));
  },

  'page-blank': ({ remount, log }) => {
    remount({ preset: 'blank' });
    log('preset: blank 已生效，仅保留地图画布与底图');
  },

  'page-toolbar': ({ page, log }) => {
    const positions = ['top-right', 'left', 'bottom-center', 'top-left'];
    let i = 0;
    const apply = () => {
      const pos = positions[i % positions.length];
      page.updateConfig({
        toolbar: {
          position: pos as 'top-right' | 'left' | 'bottom-center' | 'top-left',
          orientation: 'vertical',
          grouped: true,
          items: ['zoom-in', 'zoom-out', 'reset-view', '-', 'measure-distance', 'measure-area', '-', 'fullscreen'],
        },
      });
      log(`工具条位置切换为 ${pos}`);
      i++;
    };
    apply();
    const btn = document.createElement('button');
    btn.className = 'g-btn';
    btn.textContent = '切换工具条方位';
    btn.classList.add('active');
    btn.onclick = apply;
    document.getElementById('r-controls')!.appendChild(btn);
    return () => btn.remove();
  },

  'page-statusbar': ({ page, log }) => {
    const formats = ['decimal', 'dms', 'utm'] as const;
    let i = 0;
    const apply = () => {
      const format = formats[i % formats.length];
      page.updateConfig({
        statusbar: {
          position: 'bottom-right',
          items: ['cursor-coord', 'zoom', 'scale', 'crs'],
          cursorCoord: { format, precision: 6, crs: 'EPSG:4326', showLabel: true },
        },
      });
      log(`鼠标经纬度格式：${format}`);
      i++;
    };
    apply();
    const btn = document.createElement('button');
    btn.className = 'g-btn';
    btn.textContent = '切换坐标格式';
    btn.onclick = apply;
    document.getElementById('r-controls')!.appendChild(btn);
    return () => btn.remove();
  },

  'page-theme': ({ page, log }) => {
    let dark = false;
    const apply = () => {
      dark = !dark;
      page.updateConfig({ ui: { theme: dark ? 'dark' : 'light' } });
      log(`当前主题：${dark ? 'dark' : 'light'}`);
    };
    const btn = document.createElement('button');
    btn.className = 'g-btn';
    btn.textContent = '切换明暗主题';
    btn.onclick = apply;
    document.getElementById('r-controls')!.appendChild(btn);
    return () => btn.remove();
  },

  'page-update': ({ page, log }) => {
    let n = 0;
    const apply = () => {
      n++;
      if (n % 2) {
        page.updateConfig({
          toolbar: { position: 'bottom-center', orientation: 'horizontal', items: ['zoom-in', 'zoom-out', 'locate', 'fullscreen'] },
          statusbar: { position: 'bottom-right', cursorCoord: { format: 'dms', precision: 6, crs: 'EPSG:4326' } },
          ui: { theme: 'dark' },
        });
        log('updateConfig → 底部工具条 + DMS + 深色');
      } else {
        page.updateConfig({
          toolbar: { position: 'top-right', orientation: 'vertical', grouped: true,
            items: ['zoom-in', 'zoom-out', 'reset-view', 'measure-distance', 'fullscreen'] },
          statusbar: { position: 'bottom-left', cursorCoord: { format: 'decimal', precision: 6, crs: 'EPSG:4326' } },
          ui: { theme: 'light' },
        });
        log('updateConfig → 右上工具条 + Decimal + 浅色');
      }
    };
    apply();
    const btn = document.createElement('button');
    btn.className = 'g-btn';
    btn.textContent = '热更新配置';
    btn.onclick = apply;
    document.getElementById('r-controls')!.appendChild(btn);
    return () => btn.remove();
  },

  'page-custom-tool': ({ page, log }) => {
    ensureCustomTool();
    page.updateConfig({
      toolbar: {
        position: 'top-right', orientation: 'vertical', grouped: true,
        items: ['zoom-in', 'zoom-out', '-', 'reset-demo-view', 'fullscreen'],
      },
    });
    log('自定义工具 reset-demo-view 已注册并写入工具条');
  },

  // ---------- 数据解析与上图 ----------
  'data-geojson-style': ({ page, log }) => {
    ensureDemoData(page);
    log('GeoJSON 点/线/面已按 pop 字段着色与标注');
  },

  'data-csv-topo': ({ page, log }) => {
    const map = M(page);
    map.addCsvWithCoords('name,lng,lat,pop\n监测点A,116.380,39.905,82\n监测点B,116.420,39.915,64\n监测点C,116.405,39.935,95',
      { id: 'demo-csv', name: 'CSV 带经纬度', onSuccess: (f: unknown[]) => log('CSV 要素数：', f.length) });
    map.addCoordList([[116.36, 39.93], [116.40, 39.93], [116.44, 39.92]], {
      id: 'demo-coords', name: '坐标数组（线）', geometryType: 'LineString',
      style: { type: 'line', lineColor: '#7c3aed', lineWidth: 3 },
    });
    map.addTopoJSON({
      type: 'Topology',
      transform: { scale: [0.0002, 0.0002], translate: [116.37, 39.88] },
      arcs: [[[0, 0], [350, 0], [0, 250], [-350, 0], [0, -250]]],
      objects: { area: { type: 'Polygon', arcs: [[0]] } },
    }, {
      id: 'demo-topo', name: 'TopoJSON 面', objectName: 'area',
      style: { type: 'fill', fillColor: 'rgba(14, 165, 233, 0.25)', fillOutlineColor: '#0ea5e9' },
    });
    log('CSV / 坐标数组 / TopoJSON 已上图');
  },

  'data-kml-gpx': ({ page, log }) => {
    const map = M(page);
    map.addKml('<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>KML 点</name><Point><coordinates>116.43,39.91</coordinates></Point></Placemark></Document></kml>',
      { id: 'demo-kml', name: 'KML', style: { type: 'circle', circleColor: '#dc2626', circleRadius: 8, textField: 'KML 点' } });
    map.addGpx('<gpx version="1.1" creator="webgis-sdk" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="39.945" lon="116.39"><name>GPX 航点</name></wpt></gpx>',
      { id: 'demo-gpx', name: 'GPX', style: { type: 'circle', circleColor: '#059669', circleRadius: 8, textField: 'GPX 航点' } });
    log('KML 与 GPX 已上图');
  },

  'data-wkb': ({ page, log }) => {
    const buf = new ArrayBuffer(21);
    const dv = new DataView(buf);
    dv.setUint8(0, 1); dv.setUint32(1, 1, true);
    dv.setFloat64(5, 116.410, true); dv.setFloat64(13, 39.920, true);
    M(page).addWkb(buf, {
      id: 'demo-wkb', name: 'WKB 点',
      style: { type: 'circle', circleColor: '#f59e0b', circleRadius: 9, circleStrokeColor: '#fff', circleStrokeWidth: 2, textField: 'WKB 点' },
    });
    log('WKB Point 已解析上图');
  },

  'data-shapefile': ({ page, log }) => {
    const box = document.createElement('label');
    box.className = 'g-btn';
    box.style.cursor = 'pointer';
    box.textContent = '选择 Shapefile(.zip)';
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.zip'; input.hidden = true;
    box.appendChild(input);
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      removeIfExists(page, 'demo-shp');
      try {
        const h = await M(page).addShapefile(await file.arrayBuffer(), { id: 'demo-shp', name: `Shapefile · ${file.name}` }) as { id: string };
        log('Shapefile 已加载：', h.id);
      } catch (err) { log('失败：', String(err)); }
    };
    document.getElementById('r-controls')!.appendChild(box);
    return () => box.remove();
  },

  'data-label-highlight': ({ page, log }) => {
    ensureDemoData(page);
    const map = M(page);
    map.addLabel('LINESTRING(116.35 39.885, 116.45 39.885)', '示例线段（沿线标注）', {
      id: 'demo-label', name: '标注', textColor: '#92400e', textSize: 14, textHaloWidth: 3,
    });
    let h: HighlightHandle | null = null;
    const gj = page.map.toGeoJSON('demo-geojson') as { features?: Array<{ id?: string | number; properties?: { name?: string } }> };
    const first = gj.features?.[0];
    if (first?.id !== undefined) {
      h = page.map.highlight(String(first.id), { layerId: 'demo-geojson' });
      log('已高亮要素：', first.properties?.name ?? first.id);
    }
    const btn = document.createElement('button');
    btn.className = 'g-btn';
    btn.textContent = '切换高亮';
    btn.onclick = () => {
      if (h) { h.remove(); h = null; log('高亮已撤销'); }
      else if (first?.id !== undefined) {
        h = page.map.highlight(String(first.id), { layerId: 'demo-geojson' });
        log('已重新高亮');
      }
    };
    document.getElementById('r-controls')!.appendChild(btn);
    return () => { btn.remove(); h?.remove(); };
  },

  'data-pick': ({ page, log }) => {
    ensureDemoData(page);
    const handler = (ev: unknown) => {
      const pixel = (ev as { pixel?: number[] }).pixel;
      if (!pixel) return;
      log('像素拾取结果：', page.map.pickFeature(pixel, { hitTolerance: 6 }));
    };
    page.map.on('click', handler);
    log('请点击地图上的矢量要素');
    return () => page.map.off('click', handler);
  },

  // ---------- 空间分析与专题图 ----------
  'analysis-buffer': ({ page, log }) => {
    const map = M(page);
    removeIfExists(page, 'demo-buffer');
    const buffered = map.buffer('POINT(116.397 39.908)', 2, {
      units: 'kilometers', addToMap: true, id: 'demo-buffer', name: '2km 缓冲区',
      style: { type: 'fill', fillColor: 'rgba(16,185,129,0.28)', fillOutlineColor: '#059669' },
    });
    const inter = map.intersect(SQ_A, SQ_B) as { features: unknown[] };
    const uni = map.union(SQ_A, SQ_B) as { features: unknown[] };
    const diff = map.difference(SQ_A, SQ_B) as { features: unknown[] };
    const near = map.nearestPoint([116.398, 39.909], DEMO_GEOJSON.features);
    log('缓冲/求交/求并/求差/最近要素：', {
      buffered: Boolean(buffered), intersect: inter.features.length, union: uni.features.length,
      difference: diff.features.length, nearest: near,
    });
  },

  'analysis-spatial': ({ page, log }) => {
    ensureDemoData(page);
    const map = M(page);
    const circle = map.queryByCircle([116.397, 39.908], 3000) as Array<{ properties?: { name?: string } }>;
    const poly = map.queryByPolygon(SQ_A) as Array<{ properties?: { name?: string } }>;
    log('圆选命中：', circle.map((f) => f.properties?.name));
    log('多边形命中：', poly.map((f) => f.properties?.name));
  },

  'thematic': ({ page, log }) => {
    const map = M(page);
    const pts = DEMO_GEOJSON.features.filter((f) => f.geometry.type === 'Point')
      .map((f) => [...(f.geometry.coordinates as number[]), Number(f.properties.pop)]);
    ['demo-heatmap', 'demo-cluster', 'demo-choro'].forEach((id) => removeIfExists(page, id));
    map.addHeatmap(pts, { id: 'demo-heatmap', name: '热力图', weightField: 'weight', radius: 18 });
    map.addCluster(pts, { id: 'demo-cluster', name: '点聚合', distance: 60 });
    const choro = map.addChoropleth(DEMO_GEOJSON, 'pop', {
      id: 'demo-choro', name: '分级填色', breaks: [50, 80], colors: ['#dbeafe', '#60a5fa', '#1d4ed8'],
    });
    log('热力/聚合/分级填色已上图，图例：', (choro as { legend?: unknown })?.legend);
  },

  // ---------- 图层操作 ----------
  'layer-ops': ({ page, log }) => {
    ensureDemoData(page);
    const map = M(page);
    const firstId = (page.map.toGeoJSON('demo-geojson') as { features?: Array<{ id?: string | number }> }).features?.[0]?.id;
    const off = map.onLayerEvent('demo-geojson', 'change:visible', (e: unknown) => log('图层事件：', e)) as () => void;
    if (firstId !== undefined) map.setFeatureStyle('demo-geojson', String(firstId), { type: 'circle', circleColor: '#dc2626', circleRadius: 12 });
    map.setStyleByRule('demo-geojson', (f: { properties?: { pop?: number } }) => ({ type: 'circle', circleColor: Number(f.properties?.pop) > 80 ? '#dc2626' : '#2563eb', circleRadius: 8 }));
    map.setLayerFilter('demo-geojson', ['>=', ['get', 'pop'], 40]);
    map.setLayerMinMaxZoom('demo-geojson', 3, 18);
    map.layerBlend('demo-geojson', 'normal');
    map.lockLayer('demo-geojson');
    try { map.layerBlend('demo-geojson', 'multiply'); } catch { log('锁定生效，已阻止样式变更'); }
    map.unlockLayer('demo-geojson');
    log('图例：', map.getLayerLegend('demo-geojson'));
    return () => { off(); };
  },

  'layer-group': ({ page, log }) => {
    ensureDemoData(page);
    const map = M(page);
    map.addLabel('LINESTRING(116.35 39.885, 116.45 39.885)', '分组内标注', { id: 'demo-label' });
    const group = map.layerGroup('演示分组', ['demo-geojson', 'demo-label']) as { remove(): void; layerIds: readonly string[] };
    log('图层组已创建：', group.layerIds);
    return () => group.remove();
  },

  // ---------- 地图编排 ----------
  'compare-swipe': ({ page, log }) => {
    ensureDemoData(page);
    ensureOverlay(page);
    page.map.flyTo([116.397, 39.908], { zoom: 14 });
    page.map.swipeCompare('demo-geojson', 'demo-overlay', {
      position: 50, orientation: 'vertical',
      labelA: '示意数据', labelB: '规划范围',
    });
    log('卷帘已启用，按住中间分割线左右拖动');
  },

  'compare-public-wfs': ({ page, log }) => {
    const load = (typeName: string, id: string, color: string) => {
      page.map.addWfs(PUBLIC_WFS_URL, typeName, {
        id, name: `天地图公开 · ${typeName.split(':')[1]}`,
        version: '2.0.0', strategy: 'bbox', count: 40,
        style: POLYGON_TYPES.has(typeName)
          ? { type: 'fill', fillColor: `${color}66`, fillOutlineColor: color }
          : { type: 'line', lineColor: color, lineWidth: 2.2 },
        onSuccess: (features: unknown[]) => log(`[公开 WFS] ${typeName} 本批 ${features.length} 个要素`),
        onError: (err: unknown) => log(`[公开 WFS] ${typeName} 失败：`, String(err)),
      });
    };
    load('TDTService:BOUA', 'pub-boua', '#0d9488');
    load('TDTService:LRDL', 'pub-lrdl', '#dc2626');
    page.map.swipeCompare('pub-boua', 'pub-lrdl', {
      position: 50, orientation: 'vertical',
      labelA: '行政区划面 BOUA', labelB: '公路 LRDL',
    });
    log('公开 WFS 卷帘已建立，数据加载中请稍候');
  },

  'layout-panes': ({ page, log }) => {
    ensureDemoData(page);
    const h = M(page).multiPaneLayout({
      panes: [
        { id: 'pane-a', title: '窗格 A（zoom 9）', center: [116.397, 39.908], zoom: 9, layers: ['demo-geojson'] },
        { id: 'pane-b', title: '窗格 B（zoom 12）', center: [116.397, 39.908], zoom: 12, layers: ['demo-geojson'] },
      ],
      sync: true,
    }) as { remove(): void; panes: Array<{ id: string }> };
    log('双窗格联动：', h.panes.map((p) => p.id));
    return () => h.remove();
  },

  'layout-diff': ({ page, log }) => {
    const h = M(page).differenceHighlight(SQ_A, SQ_B) as { remove(): void; layerId: string; result: { features: unknown[] } };
    log('差异高亮图层：', h.layerId, '要素数：', h.result.features.length);
    return () => h.remove();
  },

  'layout-inset': ({ page, log }) => {
    ensureOverlay(page);
    const inset = M(page).insetMap([116.36, 39.87, 116.44, 39.95], { title: '画中画', size: [200, 140] }) as { remove(): void };
    const mag = M(page).magnifier(116.397, 39.908, 3, { size: 140 }) as { remove(): void };
    log('画中画与 3x 放大镜已创建');
    return () => { inset.remove(); mag.remove(); };
  },

  'layout-overview': ({ page, log }) => {
    ensureOverlay(page);
    let on = true;
    let el = page.map.overviewMap({ enabled: true, collapsed: false, size: [180, 120] });
    page.map.responsiveLayout();
    log('鹰眼与响应式已开启');
    const btn = document.createElement('button');
    btn.className = 'g-btn';
    btn.textContent = '开关鹰眼';
    btn.onclick = () => {
      on = !on;
      el = page.map.overviewMap({ enabled: on, collapsed: false, size: [180, 120] });
      log('鹰眼：', on ? '开启' : '关闭', Boolean(el));
    };
    document.getElementById('r-controls')!.appendChild(btn);
    return () => btn.remove();
  },

  // ---------- 时序、视图与导出 ----------
  'timeline': ({ page, log }) => {
    ensureDemoData(page);
    const tl = page.map.createTimeline({
      frames: ['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04'],
      initialTime: '2024-01-01',
    });
    tl.bindTimelineToLayers(['demo-geojson']);
    log('时间轴已挂载并绑定 demo-geojson');
    return () => tl.remove();
  },

  'trajectory': ({ page, log }) => {
    const track = page.map.addTrajectoryPlayback([
      { time: '2024-01-01', lngLat: [116.36, 39.89] as [number, number] },
      { time: '2024-01-02', lngLat: [116.39, 39.91] as [number, number] },
      { time: '2024-01-03', lngLat: [116.42, 39.93] as [number, number] },
      { time: '2024-01-04', lngLat: [116.45, 39.90] as [number, number] },
    ], { autoPlay: true, speed: 1 });
    log('轨迹回放已启动：', track.id, track.layerId);
    return () => track.remove();
  },

  'frames-export': async ({ page, log }) => {
    ensureDemoData(page);
    const map = page.map;
    const tl = map.createTimeline({
      frames: ['2024-01-01', '2024-01-02', '2024-01-03'],
      initialTime: '2024-01-01',
    });
    const gj = map.toGeoJSON('demo-geojson') as { features?: Array<{ id?: string | number }> };
    const firstId = gj.features?.[0]?.id;
    const frames = await map.exportTimelineFrames();
    const pdf = await map.exportPdf({ autoDownload: false, title: 'WebGIS SDK Demo' });
    const snap = map.serializeState();
    map.setLayerOpacity('demo-geojson', 0.2);
    map.restoreState(snap);
    log('导出结果：', {
      frames: frames.length, pdfBytes: pdf.size,
      wkt: firstId !== undefined ? map.toWkt(String(firstId)) : null,
      kmlLength: map.toKml('demo-geojson').length,
      inExtent: map.getFeaturesInExtent([116.3, 39.8, 116.5, 40.0]).length,
      restoredOpacity: (map.getLayer('demo-geojson') as { opacity?: number } | undefined)?.opacity,
    });
    return () => tl.remove();
  },

  'view-locate': ({ page, log }) => {
    const map = page.map;
    const history = map.viewHistory();
    map.flyTo([116.42, 39.92], { zoom: 12 });
    setTimeout(() => { if (history.canBack()) history.back(); }, 600);
    const lock = map.lockView({ allowZoom: true });
    lock.unlock();
    const along = map.animateAlong([[116.37, 39.89], [116.42, 39.93]], { duration: 1200, followBearing: true });
    setTimeout(() => along.stop(), 1400);
    const loc = map.showLocation(116.397, 39.908, { pulse: true });
    map.setLocateStyle({ circleColor: '#059669', pulse: true });
    setTimeout(() => map.rotateView(30), 900);
    log('视图历史 / 锁定 / 漫游 / 定位 / 旋转已依次触发', loc.layerId);
    return () => loc.remove();
  },

  'popup-measure': ({ page, log }) => {
    page.updateConfig({
      toolbar: {
        position: 'top-right', orientation: 'vertical',
        items: [...BASIC_TOOLBAR_ITEMS, '-', 'measure-angle'],
      },
    });
    page.map.addPopup([116.397, 39.908], '<div class="wgs-popup-title">示例位置</div><div>addPopup 创建的 HTML 弹窗，内容已做安全转义。</div>', {
      anchor: 'bottom', maxWidth: 300,
    });
    page.getTool('measure-angle')?.activate();
    log('弹窗已创建，测角工具已激活（连续点击三点）');
  },

};
