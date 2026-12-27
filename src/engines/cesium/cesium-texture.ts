/** Cesium 纹理与动效补齐：图案填充、沿线图片、精灵动画、视频贴合 */

import * as Cesium from 'cesium';
import type {
  Bounds, EffectHandle, EventHandler, ImageTrackOptions, PatternFillOptions,
  SpriteAnimationOptions, VideoOverlayOptions,
} from '../../types';
import { parseWkt } from '../../shared/wkt-parser';
import { geoJsonToEntities, parseColor } from './cesium-utils';
import type { CesiumEngine } from './cesium-engine';

let seq = 0;

function makeHandle(id: string, effectType: string, entityIds: string[], removeFn: () => void): EffectHandle {
  const listeners = new Map<string, Set<EventHandler>>();
  const handle: EffectHandle = {
    id, effectType, paused: false, destroyed: false,
    remove: () => handle.stop(),
    stop: () => {
      if (handle.destroyed) return;
      handle.destroyed = true;
      removeFn();
    },
    update: () => { /* 纹理参数在构造时绑定 */ },
    on: (event, cb) => {
      let set = listeners.get(event);
      if (!set) { set = new Set(); listeners.set(event, set); }
      set.add(cb);
      void entityIds;
    },
    off: (event, cb) => { listeners.get(event)?.delete(cb); },
    pause: () => { handle.paused = true; for (const cb of listeners.get('pause') ?? []) cb({}); },
    resume: () => { handle.paused = false; for (const cb of listeners.get('resume') ?? []) cb({}); },
  };
  return handle;
}

export function createCesiumTexture(engine: CesiumEngine) {
  const viewer = engine.viewer;
  return {
    addPatternFill(wkt: string, imgUrl: string, opts: PatternFillOptions = {}): EffectHandle {
      const id = opts.id ?? `pattern-${++seq}`;
      const geometry = parseWkt(wkt);
      const entities = geoJsonToEntities({ type: 'Feature', properties: {}, geometry }, { idPrefix: id });
      const color = Cesium.Color.fromCssColorString(opts.fallbackColor ?? '#3b82f6').withAlpha(opts.opacity ?? 0.75);
      const material = imgUrl
        ? new Cesium.ImageMaterialProperty({
            image: imgUrl,
            repeat: new Cesium.Cartesian2(Math.max(1, Math.round((opts.tileSize ?? 64) / 16)), Math.max(1, Math.round((opts.tileSize ?? 64) / 16))),
            color,
          })
        : new Cesium.ColorMaterialProperty(color);
      for (const e of entities) {
        if (e.polygon) e.polygon.material = material;
        if (opts.strokeColor && e.polygon) {
          e.polygon.outline = new Cesium.ConstantProperty(true);
          e.polygon.outlineColor = new Cesium.ConstantProperty(parseColor(opts.strokeColor, Cesium.Color.WHITE));
          e.polygon.outlineWidth = new Cesium.ConstantProperty(opts.strokeWidth ?? 2);
        }
        e.show = opts.visible !== false;
        viewer.entities.add(e);
      }
      return makeHandle(id, 'patternFill', entities.map((e) => String(e.id)), () => {
        entities.forEach((e) => viewer.entities.remove(e));
      });
    },

    addWktImageTrack(wkt: string, imgUrl: string, opts: ImageTrackOptions = {}): EffectHandle {
      const id = opts.id ?? `track-${++seq}`;
      const geometry = parseWkt(wkt);
      const pts = (geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : []) as number[][][];
      const spacing = Math.max(20, opts.spacing ?? 80);
      const added: Cesium.Entity[] = [];
      for (const line of pts) {
        let acc = 0;
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1];
          const b = line[i];
          const dist = Math.hypot((b[0] - a[0]) * 111320, (b[1] - a[1]) * 110540);
          if (dist < 1) continue;
          const steps = Math.max(1, Math.floor(dist / spacing));
          for (let s = 0; s < steps; s++) {
            const t = (s * spacing + acc) / dist;
            if (t >= 1) continue;
            added.push(viewer.entities.add({
              id: `${id}-${added.length}`,
              position: Cesium.Cartesian3.fromDegrees(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t),
              billboard: {
                image: imgUrl,
                width: opts.width ?? 28,
                height: opts.height ?? 28,
                rotation: opts.followLine === false ? 0 : Cesium.Math.toRadians(-Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI),
                color: Cesium.Color.WHITE.withAlpha(opts.opacity ?? 1),
                show: opts.visible !== false,
              },
            }));
          }
          acc = (acc + dist) % spacing;
        }
      }
      return makeHandle(id, 'wktImageTrack', added.map((e) => String(e.id)), () => {
        added.forEach((e) => viewer.entities.remove(e));
      });
    },

    addSpriteAnimation(lng: number, lat: number, frames: string[], opts: SpriteAnimationOptions = {}): EffectHandle {
      const id = opts.id ?? `sprite-${++seq}`;
      const fps = Math.max(1, opts.fps ?? 8);
      let active = opts.autoPlay !== false;
      let index = 0;
      const start = performance.now();
      const entity = viewer.entities.add({
        id,
        position: Cesium.Cartesian3.fromDegrees(lng, lat),
        billboard: {
          image: new Cesium.CallbackProperty(() => {
            if (!frames.length) return undefined;
            if (!active) return frames[index % frames.length];
            const elapsed = (performance.now() - start) / 1000;
            index = Math.floor(elapsed * fps * (opts.speed ?? 1));
            if (!opts.loop && index >= frames.length) index = frames.length - 1;
            return frames[Math.max(0, index % frames.length)];
          }, false) as unknown as Cesium.Property,
          width: opts.frameSize?.[0],
          height: opts.frameSize?.[1],
          color: Cesium.Color.WHITE.withAlpha(opts.opacity ?? 1),
          show: opts.visible !== false,
        },
      });
      const h = makeHandle(id, 'sprite', [id], () => viewer.entities.remove(entity));
      const origPause = h.pause;
      const origResume = h.resume;
      h.pause = () => { active = false; origPause(); };
      h.resume = () => { active = true; origResume(); };
      return h;
    },

    addVideoOverlay(bounds: Bounds, videoUrl: string, opts: VideoOverlayOptions = {}): EffectHandle {
      const id = opts.id ?? `video-${++seq}`;
      const video = document.createElement('video');
      video.src = videoUrl;
      video.loop = opts.loop !== false;
      video.muted = opts.muted !== false;
      video.playsInline = true;
      video.crossOrigin = 'anonymous';
      if (opts.autoPlay !== false) void video.play().catch(() => { /* 自动播放受限时等待用户交互 */ });
      const [w, s, e, n] = bounds;
      const entity = viewer.entities.add({
        id,
        polygon: {
          hierarchy: Cesium.Cartesian3.fromDegreesArray([w, s, e, s, e, n, w, n]),
          material: new Cesium.ImageMaterialProperty({
            image: video,
            color: Cesium.Color.WHITE.withAlpha(opts.opacity ?? 1),
          }),
          show: opts.visible !== false,
        },
      });
      const h = makeHandle(id, 'videoOverlay', [id], () => {
        video.pause();
        video.removeAttribute('src');
        video.load();
        viewer.entities.remove(entity);
      });
      const origPause = h.pause;
      const origResume = h.resume;
      h.pause = () => { video.pause(); origPause(); };
      h.resume = () => { void video.play().catch(() => {}); origResume(); };
      return h;
    },
  };
}
