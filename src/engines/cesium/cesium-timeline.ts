/** Cesium 简易时间轴控制器：复用 TimelineClock 并与 viewer.clock 同步 */

import * as Cesium from 'cesium';
import type { EventHandler, TimelineController, TimelineFrame, TimelineOptions, TimelineStatus, TimelineTime } from '../../types';
import { formatTimelineTime, normalizeFrames, normalizeTime, TimelineClock } from '../../shared/timeline-core';
import { EventBus } from './cesium-utils';

let seq = 0;

export function createCesiumTimeline(
  viewer: Cesium.Viewer,
  opts: TimelineOptions = {},
): TimelineController {
  const bus = new EventBus();
  const element = document.createElement('div');
  element.className = 'wgs-cesium-timeline';
  element.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 10px;background:#0f172ae8;color:#e2e8f0;font-size:12px;border-radius:6px;';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = '▶';
  btn.style.cssText = 'border:0;background:#2468f2;color:#fff;border-radius:4px;width:26px;height:24px;cursor:pointer;';
  const range = document.createElement('input');
  range.type = 'range';
  range.min = '0';
  range.max = '100';
  range.value = '0';
  range.style.cssText = 'flex:1;min-width:120px;';
  const label = document.createElement('span');
  label.style.cssText = 'font-variant-numeric:tabular-nums;min-width:120px;text-align:right;';
  element.append(btn, range, label);

  let frames: TimelineFrame[] = normalizeFrames(opts.frames ?? []);
  let removed = false;
  let clock = new TimelineClock({
    frames,
    range: opts.range as [TimelineTime, TimelineTime] | undefined,
    initialTime: opts.initialTime,
    speed: opts.speed,
    loop: opts.loop,
    events: {
      timechange: (t) => {
        try { viewer.clock.currentTime = Cesium.JulianDate.fromDate(new Date(t)); } catch { /* 忽略无效时间 */ }
        label.textContent = formatTimelineTime(t);
        bus.emit('tick', t);
        opts.onTick?.(t);
      },
      play: () => { btn.textContent = '❚❚'; bus.emit('play'); },
      pause: () => { btn.textContent = '▶'; bus.emit('pause'); },
      stop: () => { btn.textContent = '▶'; bus.emit('stop'); },
    },
  });
  const [start, end] = clock.range;
  range.min = String(start);
  range.max = String(Math.max(start + 1, end));
  range.value = String(clock.time);
  label.textContent = formatTimelineTime(clock.time);

  const syncRange = (time: number): void => {
    range.value = String(time);
    const r = clock.range;
    range.min = String(r[0]);
    range.max = String(Math.max(r[0] + 1, r[1]));
  };
  clock.onTick(syncRange);
  range.addEventListener('input', () => clock.seek(Number(range.value)));
  btn.addEventListener('click', () => {
    if (clock.isPlaying) clock.pause();
    else clock.play(clock.playSpeed);
  });

  const controller: TimelineController = {
    id: `cesium-timeline-${++seq}`,
    element,
    addFrames: (next, cb) => { clock.addFrames(next); frames = [...clock.getFrames()]; syncRange(clock.time); cb?.onSuccess?.(controller); },
    play: (speed) => { if (speed) clock.setSpeed(speed); clock.play(); },
    pause: () => clock.pause(),
    stop: () => clock.stop(),
    seek: (time: TimelineTime) => clock.seek(time),
    setSpeed: (n) => clock.setSpeed(n),
    setLoop: (loop) => clock.setLoop(loop),
    setRange: (s, e) => {
      const [ns, ne] = [normalizeTime(s), normalizeTime(e)];
      const current = clock.time;
      clock.pause();
      clock = new TimelineClock({
        frames,
        range: [ns, ne],
        initialTime: Math.max(Math.min(ns, ne), Math.min(Math.max(ns, ne), current)),
        speed: clock.playSpeed,
        loop: clock.isLoop,
        events: {
          timechange: (t) => {
            try { viewer.clock.currentTime = Cesium.JulianDate.fromDate(new Date(t)); } catch { /* 忽略 */ }
            label.textContent = formatTimelineTime(t);
            bus.emit('tick', t);
            opts.onTick?.(t);
          },
        },
      });
      clock.onTick(syncRange);
    },
    onTick: (cb) => clock.onTick(cb),
    getCurrentTime: () => clock.time,
    getFrames: () => frames,
    getStatus: (): TimelineStatus => ({
      playing: clock.isPlaying,
      speed: clock.playSpeed,
      loop: clock.isLoop,
      currentTime: clock.time,
      range: clock.range,
      frameCount: frames.length,
      time: clock.time,
      frameIndex: clock.frameIndex,
    } as unknown as TimelineStatus),
    bindTimelineToLayers: () => () => {},
    sync: () => () => {},
    update: (patch) => {
      if (patch.speed !== undefined) clock.setSpeed(patch.speed);
      if (patch.loop !== undefined) clock.setLoop(patch.loop);
      if (patch.frames) clock.addFrames(patch.frames);
    },
    on: (event, cb: EventHandler) => bus.on(event, cb),
    off: (event, cb: EventHandler) => bus.off(event, cb),
    remove: () => {
      if (removed) return;
      removed = true;
      clock.pause();
      element.remove();
      bus.clear();
    },
  };
  void end;
  return controller;
}
