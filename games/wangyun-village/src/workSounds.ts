// 動作取樣的同一個時鐘。只在越過接觸點的那一格出聲，離場、停工、對話都不預排下一次。
import type { Human } from './render/actors.ts';

export type WorkCue = 'chisel' | 'loom' | 'anvil' | 'bellows' | 'pound' | 'wash' | 'sweep' | 'wipe'
  | 'stir' | 'pick' | 'sort' | 'chess' | 'plant' | 'read' | 'rope' | 'splash' | 'bucket'
  | 'fullBucket' | 'loadedStep' | 'emptyStep' | 'pour';

export function workSound(id: string, act: string, place: string, h: Pick<Human, 'lib' | 'time'>, dt: number): WorkCue | null {
  if (dt <= 0) return null;
  const cross = (period: number, phase: number) =>
    Math.floor(h.time / period - phase) > Math.floor((h.time - dt) / period - phase);
  const wave = (rate: number, phase: number) => cross(2 * Math.PI / rate, phase);
  switch (act) {
    // 原動作長 0.9583 秒。量人形骨架握點沿指軸外推 0.285m，錘頭最低點在 41%。
    case 'hammer': return cross(h.lib.dur('hammering'), .41) ? (id === 'shigan' ? 'chisel' : 'anvil') : null;
    case 'carve': return cross(1 / .9, .7) ? 'chisel' : null;
    case 'sweep': return wave(2, .35) ? 'sweep' : null;
    case 'wipe': return wave(1.6 * 1.9 * 2, .16) ? 'wipe' : null;
    case 'pound': return wave(1.6 * 1.6 * 2, 0) ? 'pound' : null;
    case 'bellows': return wave(1.6 * 1.5, .84) ? 'bellows' : null;
    case 'haul': return wave(1.6 * 1.7, .25) ? 'rope' : null;
    case 'wash': return wave(1.6 * 1.8, .75) ? 'wash' : null;
    case 'pick': return wave(1.6 * 1.2, .25) || wave(1.6 * 1.2, .25 - 2.4 / (2 * Math.PI)) ? 'pick' : null;
    case 'loom': case 'sort':
      if (place.endsWith('herb_rack')) return wave(1.6 * 1.2, .25) ? 'pick' : null;
      return wave(1.6 * 1.3 * 2, .5) ? 'loom' : null;
    case 'sell': return wave(1.6 * 1.3, .75) ? 'sort' : null;
    case 'chess': return wave(1.6, .5) ? 'chess' : null;
    case 'stir': return wave(1.7, .25) ? 'stir' : null;
    case 'read': case 'study': return wave(1.3, .75) ? 'read' : null;
    case 'plant': return wave(1.6 * 1.4, .5) ? 'plant' : null;
    default: return null;
  }
}
