// 配樂排程：沒有聲音可聽，改查「每個音都在響之前就接好」與「每格接幾個」。假的音訊環境只記下誰在什麼時候被叫起來。
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AIRS } from '../src/score.ts';
import { DialogueCue, DialogueNode } from '../src/data/schema.ts';
import { workSound } from '../src/workSounds.ts';
import { GameAudio } from '../src/audio.ts';
import { DATA } from './helpers.ts';
import { DEFAULTS } from '../src/save.ts';

const real = (globalThis as { AudioContext?: unknown }).AudioContext; let solo: [number, number][] = [];
let now = 0, starts: number[] = [], strings = 0;
class Fake {
  state = 'running'; sampleRate = 44100; destination = {}; get currentTime() { return now; }
  private node(): unknown { const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} }), n: Record<string, unknown> = { connect: (x: unknown) => x, disconnect() {}, stop() {}, start: (t = 0, _offset?: number, duration?: number) => {
    starts.push(t - now);
    if (duration !== undefined) solo.push([t, duration]);
  } }; for (const k of ['gain', 'frequency', 'Q', 'pan', 'detune', 'playbackRate', 'threshold', 'ratio', 'attack', 'release']) n[k] = param(); return n; }
  createGain() { return this.node(); } createDynamicsCompressor() { return this.node(); } createConvolver() { return this.node(); } createOscillator() { return this.node(); } createBufferSource() { return this.node(); } createBiquadFilter() { return this.node(); } createStereoPanner() { return this.node(); }
  createBuffer(ch: number, n: number, sampleRate: number) { if (ch === 1 && n !== 44100 * 3) strings++; const d = Array.from({ length: ch }, () => new Float32Array(n)); return { sampleRate, length: n, getChannelData: (i: number) => d[i]! }; }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  resume() { this.state = 'running'; return Promise.resolve(); }
}
beforeAll(() => { (globalThis as { AudioContext?: unknown }).AudioContext = Fake; }); afterAll(() => { (globalThis as { AudioContext?: unknown }).AudioContext = real; });
/** 用固定的每秒格數跑一段，回傳最晚接的音差多少秒，以及單格最多接幾個音源。 */
const run = (music: string, kind: string, sec: number, fps: number, fight: (t: number) => boolean) => {
  now = 0; const a = new GameAudio(); a.volumes(DEFAULTS); a.scene(music, 'village', kind); a.unlock(); let late = 9, most = 0, first = 0; const dt = 1 / fps;
  for (let i = 0; i < sec * fps; i++) { starts = []; a.update(dt, { hour: 12, rain: 1, combat: fight(now), boss: kind === 'arena' && fight(now), indoor: true, wind: 1, pos: { x: 0, y: 0, z: 90 } as never, yaw: 0, spots: [] }); if (i) { for (const s of starts) late = Math.min(late, s); most = Math.max(most, starts.length); } else first = starts.length; now += dt; }
  return { late, most, first };
};
describe('配樂排程', () => {
  it('每秒 60、30、20 格都趕在音響起之前接好，開打換曲也一樣', () => { for (const fps of [60, 30, 20]) for (const [m, k] of [['village', 'village'], ['trail', 'trail'], ['boss', 'arena'], ['mason', 'mason']] as const) { const r = run(m, k, 40, fps, t => t > 14 && t < 30); expect(r.late, `${m} 每秒 ${fps} 格`).toBeGreaterThanOrEqual(-0.02); } });
  it('一小節的音分到好幾格去接，不擠在同一格', () => { for (const [m, k] of [['trail', 'trail'], ['boss', 'arena']] as const) { const r = run(m, k, 60, 60, t => t > 8); expect(r.most, m).toBeLessThan(24); } });
  it('弦音在要彈之前就趁空檔算好', () => { strings = 0; now = 0; const a = new GameAudio(); a.volumes(DEFAULTS); a.scene('trail', 'trail', 'trail'); a.unlock(); const s = { hour: 12, rain: 0, boss: false, indoor: true, wind: 1, pos: { x: 0, y: 0, z: 90 } as never, yaw: 0, spots: [] }; for (let i = 0; i < 900; i++) { a.update(1 / 60, { ...s, combat: false }); now += 1 / 60; } const ready = strings; expect(ready).toBeGreaterThan(10); for (let i = 0; i < 3600; i++) { a.update(1 / 60, { ...s, combat: true }); now += 1 / 60; } expect(strings).toBe(ready); });
});

describe('借燈獨奏與江湖異聞', () => {
  const runScene = (scene: string, kind: string, fight = false) => {
    now = 0; solo = [];
    const a = new GameAudio();
    a.volumes(DEFAULTS); a.scene(scene, 'village', kind); a.unlock();
    for (let i = 0; i < 30 * 35; i++) {
      now = i / 30;
      a.update(1 / 30, { hour: 11, rain: 0, boss: fight && kind === 'arena', combat: fight,
        indoor: kind === 'interior', wind: 1, pos: { x: 0, y: 0, z: 90 } as never, yaw: 0, spots: [] });
    }
    return solo;
  };
  it('標題與入村都先留風聲；每句六個音，日常句間留白', () => {
    for (const [scene, kind] of [['title', 'village'], ['village', 'village'], ['trail', 'trail']] as const) {
      const notes = runScene(scene, kind);
      expect(notes.length).toBeGreaterThanOrEqual(7);
      expect(notes[0]![0]).toBeGreaterThanOrEqual(1.5);
      expect(notes[6]![0] - notes[5]![0] - notes[5]![1]).toBeGreaterThanOrEqual(2.99);
    }
    for (const air of Object.values(AIRS)) for (const line of air.lines) expect(line).toHaveLength(6);
  });
  it('過門收琴，劍塚未交手時不搶風聲。交手後指法變急但不疊奏', () => {
    expect(runScene('village', 'interior')).toEqual([]);
    expect(runScene('boss', 'arena')).toEqual([]);
    const notes = runScene('boss', 'arena', true);
    expect(notes.length).toBeGreaterThan(36);
    for (let i = 1; i < notes.length; i++) {
      const [prev, duration] = notes[i-1]!;
      expect(notes[i]![0] - prev).toBeGreaterThanOrEqual(duration - 1e-6);
    }
  });
  it('彈劍、收劍、石碑回叩跟字幕走，不能排到不存在的一行', () => {
    const all = Object.values(DATA.dialogues).flatMap(d => Object.values(d.nodes));
    const cues = all.flatMap(n => n.cues ?? []).filter(c => c !== null);
    expect(new Set(cues)).toEqual(new Set(DialogueCue.options));
    expect(DialogueNode.safeParse({ lines: ['一聲。'], cues: [null, 'call'] }).success).toBe(false);
    const a = new GameAudio(); a.volumes(DEFAULTS); a.unlock();
    for (const cue of ['strike', 'echo', 'reply'] as const) {
      now += 3; starts = [];
      a.dialogue(cue);
      expect(starts.filter(t => t < .05)).toHaveLength(2);
      expect(starts.filter(t => t > .35 && t < .39)).toHaveLength(2);
    }
  });
});

describe('第一次手勢與中斷恢復', () => {
  it('剛建立時就要呼叫 resume，系統中斷後與切回分頁也要再試', async () => {
    const opened: Fake[] = [];
    class Locked extends Fake {
      state = 'suspended';
      constructor() { super(); opened.push(this); }
      resume = vi.fn(() => super.resume());
    }
    vi.useFakeTimers();
    vi.stubGlobal('AudioContext', Locked);
    try {
      const a = new GameAudio();
      a.volumes(DEFAULTS);
      a.unlock();
      const c = opened[0]!;
      expect(c.resume).toHaveBeenCalledOnce();
      a.unlock();
      expect(c.resume).toHaveBeenCalledOnce();
      c.state = 'interrupted';
      a.unlock();
      expect(c.state).toBe('running');
      a.suspend(true);
      expect(c.state).toBe('suspended');
      a.suspend(false);
      expect(c.resume).toHaveBeenCalledTimes(3);
      c.state = 'closed';
      a.unlock();
      expect(opened).toHaveLength(2);
      expect(opened[1]!.state).toBe('running');
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });
  it('第一次被瀏覽器擋下，只提示一次，下一次手勢可以重試', async () => {
    let allowed = false;
    class Locked extends Fake {
      state = 'suspended';
      resume() { return allowed ? super.resume() : Promise.reject(new Error('NotAllowedError')); }
    }
    vi.useFakeTimers();
    vi.stubGlobal('AudioContext', Locked);
    try {
      const a = new GameAudio();
      a.volumes(DEFAULTS);
      const warn = a.onBlocked = vi.fn();
      a.unlock(); a.unlock();
      await vi.advanceTimersByTimeAsync(1600);
      expect(warn).toHaveBeenCalledOnce();
      starts = [];
      a.ui('choose');
      expect(starts).toHaveLength(0);
      allowed = true; a.unlock(); a.ui('choose');
      expect(starts.length).toBeGreaterThan(0);
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });
});

it('開啟正式對話時，先讓招呼淡出再發下一句', async () => {
  const stops: number[] = [], fades: number[] = [];
  class Voice extends Fake {
    decodeAudioData() { return Promise.resolve({}); }
    override createBufferSource() {
      return Object.assign(super.createBufferSource() as object, {stop: (t: number) => stops.push(t)});
    }
    override createGain() {
      const n = super.createGain() as GainNode;
      n.gain.linearRampToValueAtTime = (v, t) => { if (!v) fades.push(t); return n.gain; };
      return n;
    }
  }
  vi.stubGlobal('AudioContext', Voice);
  vi.stubGlobal('fetch', async () => new Response(new Uint8Array([1])));
  try {
    now = 8;
    const a = new GameAudio();
    a.volumes(DEFAULTS); a.unlock(); starts = [];
    a.voice('gu', '慢走。', true);
    await vi.waitFor(() => expect(a.isSpeaking).toBe(true));
    a.stopBark();
    expect(a.isSpeaking).toBe(false);
    expect(fades.at(-1)).toBeCloseTo(8.065, 5);
    expect(stops.at(-1)).toBeCloseTo(8.065, 5);
    a.voice('lu', '拔劍。');
    await vi.waitFor(() => expect(starts.length).toBe(2));
    expect(starts[1]).toBeCloseTo(.065, 5);
  } finally { vi.unstubAllGlobals(); }
});

it('翻頁、關聲或離開對話後才解完的上一句不會出聲', async () => {
  let finish!: (b: unknown) => void;
  class Late extends Fake {
    decodeAudioData() { return new Promise(resolve => { finish = resolve; }); }
  }
  vi.stubGlobal('AudioContext', Late);
  const load = vi.fn(async () => new Response(new Uint8Array([1])));
  vi.stubGlobal('fetch', load);
  try {
    const a = new GameAudio();
    a.volumes(DEFAULTS); a.unlock(); starts = [];
    a.voice('gu', '（轉身）');
    expect(load).not.toHaveBeenCalled();
    a.voice('gu', '慢走。', true);
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    const bark = finish;
    a.stopBark(); // 閒話逾時或進入戰鬥
    bark({}); await Promise.resolve();
    expect(starts).toHaveLength(0);
    a.voice('gu', '你來了。');
    await vi.waitFor(() => expect(finish).not.toBe(bark));
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    const late = finish;
    a.voice('lu', '拔劍。');
    await vi.waitFor(() => expect(finish).not.toBe(late));
    late({}); await Promise.resolve();
    expect(starts).toHaveLength(0);
    a.stopBark(); // 不應取消正式對話
    finish({}); await Promise.resolve();
    expect(starts).toHaveLength(1);
    const played = finish;
    a.voice('lu', '且慢。');
    await vi.waitFor(() => expect(finish).not.toBe(played));
    a.volumes({ ...DEFAULTS, speech: false });
    finish({}); await Promise.resolve();
    a.voice('gu', '不妨。');
    expect(starts).toHaveLength(1);
    expect(load).toHaveBeenCalledTimes(4);
  } finally { vi.unstubAllGlobals(); }
});

it('開場只聞彈劍，晴有木杵兩下，守有劍鞘兩下，同守兩人搶答四下', () => {
  const a = new GameAudio();
  a.volumes(DEFAULTS); a.unlock();
  for (const [end, cue, taps] of [['opening', 'call', 0], ['broken', 'wood', 2], ['guard', 'reply', 2], ['oath', 'both', 4]] as const) {
    expect(DATA.endings[end]!.pages.filter(p => p.cue).map(p => p.cue)).toEqual([cue]);
    now += 3; starts = [];
    a.swordCall(cue);
    expect(starts.some(t => t < .05)).toBe(true);
    expect(new Set(starts.filter(t => t > .5)).size).toBe(taps);
  }
});

describe('井上弦與動作接觸', () => {
  const frame = { hour: 12, rain: 0, combat: false, boss: false, indoor: false, wind: 1,
    pos: { x: 0, z: 0 } as never, yaw: 0, spots: [] };
  it('晨霧、雨與夜橋。雨勢進退採不同門檻，結局不隨鏡頭重起', () => {
    const a = new GameAudio();
    now = 0;
    a.volumes(DEFAULTS); a.scene('village', 'village', 'village'); a.unlock();
    const tick = (hour = 12, rain = 0) => {
      now += .05;
      a.update(.05, { ...frame, hour, rain });
      return a['cur']?.k;
    };
    expect(tick(6)).toBe('dawn');
    expect(tick(11)).toBe('village');
    expect(tick(11, .51)).toBe('village');
    expect(tick(11, .55)).toBe('rain');
    expect(tick(11, .27)).toBe('rain');
    expect(tick(11, .22)).toBe('village');
    expect(tick(21)).toBe('night');
    for (const amb of ['inn', 'forge']) {
      a.scene('village', amb, 'interior');
      expect(tick()).toBe(amb);
    }
    for (const id of ['broken', 'guard', 'oath']) {
      a.ending(id);
      expect(tick()).toBe(id);
      const score = a['cur'];
      a.scene('boss_calm', 'summit', 'arena');
      expect(tick()).toBe(id);
      expect(a['cur']).toBe(score);
      a.ending(null);
      expect(tick()).toBeUndefined();
    }
  });
  it('打鐵、鑿石和搗藥各用自己的時間，20、30、60 fps 都只在越過落點時響一次', () => {
    for (const fps of [20, 30, 60]) {
      const hits = (id: string, act: string) => {
        const ts: number[] = [];
        for (let i = 1; i <= fps * 10; i++) {
          const human = { time: i / fps, lib: { dur: () => .9583 } as never };
          if (workSound(id, act, '', human, 1 / fps)) ts.push(human.time);
          expect(workSound(id, act, '', human, 0)).toBeNull();
        }
        return ts;
      };
      const hammer = hits('smith', 'hammer');
      expect(hammer).toHaveLength(11);
      expect(hammer[0]).toBeGreaterThanOrEqual(.9583 * .41);
      expect(hammer[0]).toBeLessThan(.9583 * .41 + 1 / fps);
      expect(hits('shitou', 'carve')).toHaveLength(9);
      expect(hits('doctor', 'pound')).toHaveLength(8);
      expect(hits('doctor', 'talk')).toHaveLength(0);
    }
  });
  it('近處兩個同種接觸事件不互相吞聲，遠處不發聲，空格不重播', () => {
    const a = new GameAudio();
    now = 0;
    a.volumes(DEFAULTS); a.unlock();
    const strike = (x: number) => ({ k: 'bucket' as const, x, z: 0 });
    starts = [];
    a.update(.016, { ...frame, spots: [strike(1)] });
    const one = starts.length;
    expect(one).toBeGreaterThan(0);
    starts = [];
    a.update(.016, { ...frame, spots: [strike(-1), strike(1)] });
    expect(starts).toHaveLength(2 * one);
    starts = [];
    a.update(.016, { ...frame, spots: [strike(-60)] });
    a.update(.016, frame);
    expect(starts).toHaveLength(0);
  });
});

it('抵達劍塚，正在響的音可淡出，尚未起音的下一撥必須完整截斷', () => {
  now = 0;
  const a = new GameAudio();
  a.volumes(DEFAULTS); a.scene('trail', 'mountain', 'trail'); a.unlock();
  const frame = { hour: 11, rain: 0, combat: true, boss: false, indoor: false, wind: 1,
    pos: { x: 0, z: 0 } as never, yaw: 0, spots: [] };
  a.update(.05, frame);
  const first = a['pending'][0]!;
  const cut = vi.spyOn(first.gate.gain, 'setValueAtTime');
  now = first.time - .02;
  a.scene('boss', 'summit', 'arena');
  a.update(.05, { ...frame, combat: false });
  expect(cut).toHaveBeenCalledWith(0, now);
  expect(a['pending']).toHaveLength(0);
});
