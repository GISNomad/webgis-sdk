/**
 * 360° 全景球（Photosphere）接入。
 *
 * 对齐官方案例 `enter-a-360-photosphere`：
 * 点击蓝色标记平滑进入固定点 360° 全景，与实时底图混合；拖拽环视，退出后恢复原相机视角。
 *
 * 依赖 `maplibre-gl-photosphere` 按需动态加载。
 */

import * as maplibregl from 'maplibre-gl';
import { setCenterClampedToGround } from './maplibre-map-options';
import { whenStyleReady } from './maplibre-utils';

export interface MapLibrePhotosphereOptions {
  /** 全景拍摄点经纬度 */
  lngLat: [number, number];
  /** 等距柱状投影全景图地址（equirectangular jpg/png，需 CORS） */
  imageUrl: string;
  /** 进入后的缩放级别，默认 18.5 */
  zoom?: number;
  /** 视点高度（米），默认 1.7 */
  eyeHeight?: number;
  /** 退出后恢复的视角，默认进入前的视角 */
  exitView?: { center: [number, number]; zoom: number; pitch: number; bearing: number };
  /** 是否创建可点击的蓝色标记，默认 true */
  showMarker?: boolean;
  /** 是否自动准备相机（centerClampedToGround:false + maxPitch:175），默认 true */
  autoPrepareCamera?: boolean;
  /** 最大俯仰角，默认 175 */
  maxPitch?: number;
  onEnter?: () => void;
  onExit?: () => void;
}

export interface MapLibrePhotosphereHandle {
  photosphere: any;
  marker?: maplibregl.Marker;
  enter(): void;
  exit(): void;
  getMode(): string;
  remove(): void;
}

/**
 * 挂载 360° 全景；返回的 handle 支持 enter / exit / remove。
 */
export async function addPhotosphere(
  map: maplibregl.Map,
  opts: MapLibrePhotosphereOptions,
): Promise<MapLibrePhotosphereHandle> {
  const mod = await import('maplibre-gl-photosphere');
  const PhotosphereCtor = mod.Photosphere;
  await new Promise<void>((resolve) => whenStyleReady(map, resolve));

  if (opts.autoPrepareCamera !== false) {
    setCenterClampedToGround(map, false);
    map.setMinPitch(5);
    map.setMaxPitch(opts.maxPitch ?? 175);
  }

  let marker: maplibregl.Marker | undefined;
  // 插件在构造时用 map.loaded() 决定立即 addLayer 还是等 load 事件；
  // 底图瓦片未全部到达时 load 可能长期不触发，样式已就绪时让插件走立即挂载分支
  const hadOwnLoaded = Object.prototype.hasOwnProperty.call(map, 'loaded');
  const originalLoaded = map.loaded;
  (map as unknown as { loaded: () => boolean }).loaded = () => true;
  let photosphere: any;
  try {
    photosphere = new PhotosphereCtor(map, {
      lngLat: opts.lngLat,
      imageUrl: opts.imageUrl,
      zoom: opts.zoom ?? 18.5,
      eyeHeight: opts.eyeHeight ?? 1.7,
      exitView: opts.exitView,
      onEnter: () => {
        if (marker) marker.getElement().style.display = 'none';
        opts.onEnter?.();
      },
      onExit: () => {
        if (marker) marker.getElement().style.display = '';
        opts.onExit?.();
      },
    });
  } finally {
    if (hadOwnLoaded) (map as unknown as { loaded: () => boolean }).loaded = originalLoaded;
    else delete (map as unknown as { loaded?: () => boolean }).loaded;
  }

  if (opts.showMarker !== false) {
    const element = document.createElement('div');
    element.className = 'wgs-photosphere-marker';
    element.title = '进入 360° 全景';
    element.setAttribute('data-testid', 'photosphere-marker');
    marker = new maplibregl.Marker({ element }).setLngLat(opts.lngLat).addTo(map);
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      photosphere.enter();
    });
  }

  return {
    photosphere,
    marker,
    enter: () => photosphere.enter(),
    exit: () => photosphere.exit(),
    getMode: () => photosphere.mode,
    remove() {
      photosphere.remove();
      marker?.remove();
    },
  };
}
