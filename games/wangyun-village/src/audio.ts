// Web Audio 即時合成。配樂只撥一根弦，場景聲、語音與打擊各走音效軌。
import type { WorkCue } from './workSounds.ts';
import { AIRS } from './score.ts';
import type * as THREE from 'three';
import { type Beat, BEATS, gradeOf } from './feel.ts';
import type { DialogueCue } from './data/schema.ts';
import type { Options } from './save.ts';
import type { Battle, BattleEvent } from './sim/battle.ts';
import { spoken } from './spoken.ts';
import { riverC } from './sim/terrain.ts';

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const QIN = .42;
const pan = (dx: number, dz: number, yaw: number) =>
  Math.max(-.85, Math.min(.85, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(2, Math.hypot(dx, dz))));
/** 一根撥弦（Karplus–Strong）。一個音十幾萬個取樣點，整個現算畫面會頓一下，所以可以分很多格慢慢算。 */
class Pluck {
  readonly buf: AudioBuffer; private d: Float32Array; private r: Float32Array; private i = 0; private at = 0; private pv = 0; private a: number; private f: number; private k0: number; private k1: number;
  constructor(C: BaseAudioContext, m: number, bright: number, solo: boolean) {
    const sr = C.sampleRate, P = sr / hz(m) - (solo ? .5 - bright * .22 : 0), L = solo ? Math.ceil(P) - 1 : Math.floor(P), dec = bright > 0.8 ? 0.990 : 0.9975 - Math.max(0, m - 60) * 0.0001; this.buf = C.createBuffer(1, Math.floor(sr * (bright > 0.8 ? 1.3 : 3.6)), sr); this.d = this.buf.getChannelData(0); this.f = solo ? L + 1 - P : P - L; this.k0 = (0.5 + bright * 0.22) * dec; this.k1 = (0.5 - bright * 0.22) * dec;
    const r = (this.r = new Float32Array(L + 1)); let lp = 0; for (let i = 0; i <= L; i++) { lp += ((Math.random() * 2 - 1) - lp) * (0.25 + bright * 0.6); r[i] = lp; } const pp = Math.max(1, Math.floor(L * 0.13)), q = r.slice(); for (let i = 0; i <= L; i++) r[i] = q[i]! - q[(i + pp) % (L + 1)]!;
    // 琴弦先被撥離，再放手。保留短促指噪，固定頭幾個泛音，避免一次隨機激發把整支曲子的某根弦抵消。
    // 迴路長 L+1，內插縮短 f，低通再延遲約 .5 - bright * .22 個取樣。
    if (solo) for (let i = 0; i < r.length; i++) {
      const a = 2 * Math.PI * i / r.length;
      // 撥點到橋的距離決定哪些泛音會被抵消，並留一點指甲擦弦聲。
      const point = Math.PI * (.235 - bright * .19);
      let displaced = 0;
      for (let h = 1; h <= 14; h++) {
        displaced += Math.sin(h * point) / Math.sin(point) * Math.sin(h * a) / (h * h);
      }
      r[i] = (.24 + .18 * bright) * r[i]! + .39 * displaced
        + .08 * Math.sin(3 * a + .43) + .042 * Math.sin(6 * a - .64);
    }
    this.a = r[0]!;
  }
  /** 往下算 k 個取樣點；整個音算完了回傳真。 */
  run(k: number): boolean {
    const { d, r, f, k0, k1 } = this, n = d.length, L = r.length - 1, g = 1 - f; if (this.i >= n) return true; let { i, at, pv, a } = this; for (const end = Math.min(n, i + k); i < end; i++) { let j = at + 1; if (j > L) j = 0; const nx = r[j]!, v = a * g + nx * f; r[at] = v * k0 + pv * k1; pv = v; d[i] = v; a = nx; at = j; } this.i = i; this.at = at; this.pv = pv; this.a = a; if (i < n) return false;
    for (let q = 0; q < 40; q++) d[q]! *= q / 40; const e = Math.floor(this.buf.sampleRate * 0.06); for (let q = 0; q < e; q++) d[n - 1 - q]! *= q / e; return true;
  }
}
/** 一次接觸只送一次，時間來自模型或挑水循環。 */
export interface Spot { k: WorkCue; x: number; z: number }
export class GameAudio {
  private c: AudioContext | null = null; private master!: GainNode; private mus!: GainNode; private sfx!: GainNode; private amb!: GainNode; /** 配樂與環境音共用的一道閘：決勝時讓開 */ private low!: GainNode; private lowEnd = 0; private fxSend!: GainNode; private wet!: GainNode; private noise!: AudioBuffer; private ks = new Map<string, Pluck>(); private todo: [number, number][] = []; private ahead: string | null = null; private opt: Options | null = null;
  private dialogueBed!: GainNode;
  private brook!: StereoPannerNode;
  private coda: string | null = null;
  private rainCue = false;
  private lines = new Map<string, number>();
  private zoneTheme = 'title';
  private cur: { k: string; g: GainNode; next: number; line: number; note: number } | null = null;
  private pending: { time: number; gate: GainNode }[] = [];
  private pauseUntil = 0;
  private preview?: GainNode;
  private amb_: Record<string, GainNode> = {}; private ambience = 'village'; private kind = 'village'; private rippleT = 0.7; private birdT = 2; private crackT = 1; private hold = 0; private tick_ = 0; private env = { hour: 6, rain: 0 }; private last: Record<string, number> = {};
  get playing() { return this.c?.state === 'running'; }
  private warned = false;
  onBlocked?: () => void;
  private blocked() {
    if (this.playing || this.warned || !this.opt?.master || (!this.opt.sfx && !this.opt.music)) return;
    this.warned = true;
    this.onBlocked?.();
  }
  /** 直接在手勢內啟動。Safari 來電後可能是 interrupted，觸控按下時也可能尚未獲准。 */
  unlock() {
    if (this.playing) return;
    if (!this.c || this.c.state === 'closed') {
      try {
        const session = (globalThis.navigator as Navigator & { audioSession?: { type: string } })?.audioSession;
        if (session && this.opt?.master) session.type = 'playback';
      } catch { /* 瀏覽器未開放切換音訊類別 */ }
      try {
        this.stopVoice(0);
        this.voiceReady = 0;
        this.cur = null;
        this.pending = [];
        this.pauseUntil = 0;
        this.preview = undefined;
        this.ks.clear();
        this.ahead = null;
        this.todo = [];
        this.tick_ = this.lowEnd = 0;
        this.last = {};
        this.init();
      } catch (err) {
        console.warn('無法啟動遊戲音訊', err);
        void this.c?.close().catch(() => {});
        this.c = null;
        this.blocked();
        return;
      }
    }
    if (!this.playing) this.resume();
    else this.warned = false;
  }
  private resume() {
    const c = this.c!;
    // 沒有使用者手勢時（例如只按手把）resume 可能一直等，下一次點按仍要重試。
    void c.resume().then(() => { this.warned = false; }, () => this.blocked());
    setTimeout(() => { if (this.c === c && !globalThis.document?.hidden) this.blocked(); }, 1500);
  }
  private init() {
    const C = (this.c = new AudioContext({ latencyHint: 'interactive' })); this.master = C.createGain(); const cp = C.createDynamicsCompressor(); cp.threshold.value = -14; cp.ratio.value = 4; cp.attack.value = 0.004; cp.release.value = 0.18; const end = C.createGain(); end.gain.value = 0.92; /* 音量開到最大時，幾下重擊疊在一起偶爾會頂到 1.06 而破音，出口留一點餘裕 */ this.master.connect(cp).connect(end).connect(C.destination); const g = (to = this.master) => { const q = C.createGain(); q.connect(to); return q; }; this.low = g(); this.dialogueBed = g(this.low); this.mus = g(this.dialogueBed); this.sfx = g(); this.amb = g(this.dialogueBed); const room = C.createConvolver(); const n = Math.floor(C.sampleRate * 2.4), ir = C.createBuffer(2, n, C.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += ((Math.random() * 2 - 1) - lp) * (0.75 - 0.6 * t); d[i] = lp * (1 - t) ** 3.2 * (i < 400 ? i / 400 : 1); } } room.buffer = ir; this.wet = C.createGain(); this.wet.gain.value = 0.7; room.connect(this.wet).connect(this.master);
    // 混響也要跟著音量走。配樂從淡入與壓低之後的總線取，音效各自決定送多少。
    this.fxSend = C.createGain(); this.fxSend.connect(room);
    const send = C.createGain(); send.gain.value = 0.38; this.low.connect(send).connect(room);
    this.brook = C.createStereoPanner();
    this.brook.connect(this.amb);
    const N = C.sampleRate * 3; this.noise = C.createBuffer(1, N, C.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < N; i++) d[i] = Math.random() * 2 - 1; const bed = (k: string, type: BiquadFilterType, f: number, q: number, lfo: number, depth: number) => { const s = C.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.9 + Math.random() * 0.2; const fl = C.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const w = C.createGain(); w.gain.value = 0; if (lfo) { const o = C.createOscillator(), od = C.createGain(); o.frequency.value = lfo; od.gain.value = depth; o.connect(od).connect(fl.frequency); o.start(); } s.connect(fl).connect(w).connect(k.startsWith('water') ? this.brook : this.amb); s.start(0, Math.random() * 2); this.amb_[k] = w; };
    bed('wind', 'bandpass', 300, 1.1, 0.061, 132); bed('wind2', 'bandpass', 815, 2.8, 0.113, 310); bed('water', 'bandpass', 1500, 0.5, 0.5, 280); bed('water2', 'lowpass', 420, 0.4, 0.3, 90); bed('rain', 'highpass', 2600, 0.3, 0, 0); bed('rain2', 'lowpass', 900, 0.3, 0.2, 100); bed('room', 'lowpass', 180, 0.5, 0.05, 30); bed('murmur', 'bandpass', 380, 3, 1.9, 130); bed('embers', 'bandpass', 165, 1.1, .27, 74);
    bed('canyon', 'bandpass', 172, 7.2, .052, 22);
    if (this.opt) this.volumes(this.opt, true);
    // 在使用者手勢裡就把底聲接好，載入過場或首格編譯中也能聽到。
    this.amb_.wind!.gain.setTargetAtTime(this.kind === 'interior' ? .03 : .18, C.currentTime, .08);
    this.amb_.wind2!.gain.setTargetAtTime(.035, C.currentTime, .08);
    this.score(C.currentTime);
  }
  suspend(on: boolean) {
    if (!this.c || this.c.state === 'closed') return;
    if (on) void this.c.suspend().catch(() => {});
    else this.resume();
  }
  volumes(o: Options, initial = false) {
    this.opt = o; if (!o.master || !o.sfx || !o.speech) this.stopVoice(0); if (!this.c) return;
    const set = (node: GainNode, v: number) => {
      if (initial) node.gain.value = v;
      else node.gain.setTargetAtTime(v, this.c!.currentTime, 0.035);
    };
    set(this.master, o.master); set(this.mus, o.music * 0.84);
    set(this.sfx, o.sfx); set(this.amb, o.sfx * 0.8); set(this.fxSend, o.sfx);
  }
  /** 配樂與環境音退到一半（−6 dB），刀劍聲不變；s 秒後慢慢回來。 */
  duck(s: number) { if (!this.c) return; const t = this.c.currentTime, g = this.low.gain; this.lowEnd = Math.max(this.lowEnd, t + s); g.cancelScheduledValues(t); g.setTargetAtTime(0.5, t, 0.035); g.setTargetAtTime(1, this.lowEnd, 0.22); }
  scene(music: string, ambience: string, kind: string) {
    this.stopVoice();
    this.stopPreview();
    this.zoneTheme = music;
    this.ambience = ambience;
    this.kind = kind;
    this.hold = this.tick_ = 0;
    this.boss = this.combat = false;
  }
  // ---------- 樂器 ----------
  private string(m: number, bright: number, solo = false) {
    // 兩個撥點共用弦樣本，實際明暗再由每次下指的濾波器塑形。
    if (solo) bright = bright >= .54 ? .67 : .38;
    const key = [m, bright, solo].join('|');
    let s = this.ks.get(key);
    if (!s) this.ks.set(key, (s = new Pluck(this.c!, m, bright, solo)));
    return s;
  }
  /** 閒時分幀算好下一場可能用到的琴弦，開打不必現算整個樂句。 */
  private prep(k: string) {
    if (this.ahead !== k) {
      this.ahead = k;
      const next = k === 'trail' || k === 'village' || k === 'dawn' || k === 'rain' || k === 'night' ? 'fight' : k === 'boss_calm' ? 'boss' : '';
      this.todo = [];
      for (const name of [next, k]) {
        const air = AIRS[name];
        if (!air) continue;
        const pitches = new Set(air.lines.flat().map(([m]) => m));
        for (const m of [...pitches].reverse()) this.todo.push([m, air.bright]);
      }
    }
    const q = this.todo.at(-1);
    if (q && this.string(...q, true).run(12000)) this.todo.pop();
  }
  private pluck(t: number, m: number, v: number, out: AudioNode, o: { bright?: number; bend?: number; duration?: number } = {}) {
    const C = this.c!, s = C.createBufferSource(), g = C.createGain();
    const q = this.string(m, o.bright ?? QIN, o.duration !== undefined);
    q.run(Infinity);
    s.buffer = q.buf;
    g.gain.value = v;
    if (o.duration && o.duration > .8) {
      // 長音落指後才吟，短促的戰鬥撥弦不加顫音。
      const vib = C.createOscillator(), depth = C.createGain();
      vib.frequency.value = 3.9 + .55 * Math.random();
      depth.gain.setValueAtTime(0, t + .23);
      depth.gain.linearRampToValueAtTime(o.bend ? 14 : 7, t + .56);
      depth.gain.linearRampToValueAtTime(2, t + o.duration);
      vib.connect(depth).connect(s.detune);
      vib.start(t); vib.stop(t + o.duration);
    }
    let signal: AudioNode = s;
    if (o.duration) {
      const duration = Math.min(o.duration, 3.48), end = t + duration;
      const bright = o.bright ?? QIN;
      const slide = Math.min(.26, duration * .39);
      if (o.bend) {
        s.detune.setValueAtTime(-100 * o.bend, t);
        s.detune.linearRampToValueAtTime(-84 * o.bend, t + slide * .29);
        s.detune.linearRampToValueAtTime(6 * o.bend, t + slide * .84);
        s.detune.linearRampToValueAtTime(0, t + slide);
        this.burst(t + slide * .35, 1280, .95, slide * .72, .027 * v, out, 'bandpass', 2450, .009);
      }
      // 指甲先擦過弦；短音收得快。木面共鳴在低中頻，尾音比起音暗。
      const wood = C.createBiquadFilter();
      wood.type = 'peaking'; wood.frequency.value = 304; wood.Q.value = 1.6; wood.gain.value = 2.6;
      const soft = C.createBiquadFilter();
      soft.type = 'lowpass'; soft.Q.value = .01;
      soft.frequency.setValueAtTime(1100 + (bright + v) * 2750, t);
      soft.frequency.exponentialRampToValueAtTime(760 + 900 * bright, t + Math.min(.31, duration * .64));
      signal = s.connect(wood).connect(soft);
      // 起音帶出琴面兩個短而不等距的共鳴峰，跟著撥弦的力度走。
      this.burst(t, 2280, .8, .047, v * (.12 + bright * .12), out, 'bandpass', 710);
      this.burst(t, 388, 8, .21, v * .49, out, 'bandpass', 329);
      this.burst(t, 746, 13, .16, v * .38, out, 'bandpass', 719);
      g.gain.setValueAtTime(v, t);
      const release = Math.min(.14, duration * .36);
      g.gain.exponentialRampToValueAtTime(v * .68, t + Math.min(.13, duration * .38));
      g.gain.exponentialRampToValueAtTime(v * .34, end - release);
      g.gain.linearRampToValueAtTime(0, end);
      s.start(t, 0, duration);
      s.stop(end);
    } else s.start(t);
    signal.connect(g).connect(out);
    if (out === this.sfx) {
      const w = C.createGain(); w.gain.value = .35; g.connect(w).connect(this.fxSend);
    }
  }
  private burst(t: number, f: number, q: number, dur: number, v: number, out: AudioNode, type: BiquadFilterType = 'bandpass', f2?: number, atk = 0.002) { const C = this.c!, s = C.createBufferSource(); s.buffer = this.noise; const fl = C.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur); fl.Q.value = q; const g = C.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + atk + dur); s.connect(fl).connect(g).connect(out); s.start(t, Math.random() * 2); s.stop(t + dur + atk + 0.05); return g; }
  private tone(t: number, f: number, dur: number, v: number, out: AudioNode, o: { type?: OscillatorType; f2?: number; wet?: number; atk?: number } = {}) { const C = this.c!, s = C.createOscillator(), g = C.createGain(); s.type = o.type ?? 'sine'; s.frequency.setValueAtTime(f, t); if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (o.atk ?? 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(g).connect(out); if (o.wet) { const w = C.createGain(); w.gain.value = o.wet; g.connect(w).connect(this.fxSend); } s.start(t); s.stop(t + dur + 0.05); }
  /** 金屬：幾個不成整數比的泛音。 */
  private metal(t: number, f: number, dur: number, v: number, out: AudioNode, wet = 0.3) { for (const [m, a, k] of [[1, 1, 1], [2.76, 0.6, 0.7], [5.4, 0.42, 0.45], [8.93, 0.25, 0.28], [11.3, 0.14, 0.2]] as const) this.tone(t, f * m * (0.995 + Math.random() * 0.01), dur * k, v * a, out, { wet }); }
  // ---------- 配樂 ----------
  private boss = false;
  private combat = false;
  /** 讓結局的琴句跨過字幕與機位切換，回到標題才卸下。 */
  ending(id: string | null) {
    this.coda = id;
    if (id) this.lines.delete(id);
  }
  private cue() {
    if (this.coda) return this.coda;
    if (this.zoneTheme === 'boss') return this.boss ? 'boss' : 'boss_calm'; // 守劍人出手前只留山風
    if (this.combat) return 'fight';
    if (this.kind === 'interior' && this.zoneTheme !== 'shrine') {
      return this.ambience === 'inn' || this.ambience === 'forge' ? this.ambience : '';
    }
    const h = this.env.hour;
    if ((this.zoneTheme === 'village' || this.zoneTheme === 'mason') && (h < 5 || h > 19.2)) return 'night';
    if (this.zoneTheme === 'village') {
      if (this.rainCue) return 'rain';
      if (h < 8.5) return 'dawn';
    }
    return this.zoneTheme;
  }
  private hush(t: number) {
    const old = this.cur;
    if (!old) return;
    // 轉場及問劍後從下一句接，不因重複進門而反覆奏第一句。
    if (old.note && old.next - t < 3.5) this.lines.set(old.k, (old.line + 1) % AIRS[old.k]!.lines.length);
    // 只淡出正在響的弦。預排但還沒起音的指噪也一起切斷，避免下一句在淡出中冒出半個字。
    for (const { time, gate } of this.pending) if (time >= t) gate.gain.setValueAtTime(0, t);
    this.pending = [];
    old.g.gain.setTargetAtTime(0, t, .065);
    this.cur = null;
  }
  private score(t: number) {
    const k = this.cue(), air = AIRS[k];
    if (this.cur && this.cur.k !== k) this.hush(t);
    this.prep(k);
    if (!air || t < this.pauseUntil) return;
    if (!this.cur) {
      const g = this.c!.createGain();
      g.connect(this.mus);
      this.cur = { k, g, next: t + air.lead, line: this.lines.get(k) ?? 0, note: 0 };
    }
    const q = this.cur;
    // 以聲卡時鐘排程。背景分頁或卡幀後從下一音續，不把錯過的音一起擠出來。
    if (q.next < t) q.next = t + .04;
    while (q.next < t + .5) {
      const line = air.lines[q.line]!;
      const [pitch, beats, strength, bend, sustain = 1] = line[q.note++]!;
      const fight = k === 'boss' || k === 'fight';
      const length = beats * air.beat * (fight ? 1 : .97 + Math.random() * .06);
      const level = (fight ? .59 : .72) * strength * (.96 + Math.random() * .08);
      const gate = this.c!.createGain();
      gate.connect(q.g);
      while (this.pending.length && this.pending[0]!.time < t) this.pending.shift();
      this.pending.push({ time: q.next, gate });
      this.pluck(q.next, pitch, level, gate, { bright: air.bright, bend, duration: length * sustain });
      q.next += length;
      if (q.note === line.length) {
        q.note = 0;
        q.line = (q.line + 1) % air.lines.length;
        this.lines.set(k, q.line);
        q.next += air.gap + (fight ? 0 : Math.random() * Math.min(4, air.gap * .3));
      }
    }
  }
  // ---------- 每幀：環境與切換 ----------
  update(dt: number, s: { hour: number; rain: number; combat: boolean; boss: boolean; indoor: boolean; wind: number; pos: THREE.Vector3; yaw: number; spots: Spot[] }) {
    if (!this.c || this.c.state !== 'running') return;
    // 進出驟雨使用兩個門檻，強度停在邊界時也不會切曲。
    this.rainCue = s.rain >= .52 || (this.rainCue && s.rain > .23);
    this.env.hour = s.hour; this.env.rain = s.rain; this.boss = s.boss;
    if (s.combat) { this.combat = true; this.hold = 3.2; }
    else if ((this.hold -= dt) <= 0) this.combat = false;
    this.score(this.c.currentTime);
    this.tick_ -= dt;
    if (this.tick_ <= 0) {
      this.tick_ = .2;
      const out = !s.indoor, t = this.c.currentTime;
      const set = (k: string, v: number) => this.amb_[k]!.gain.setTargetAtTime(v, t, s.indoor ? .21 : .58);
      const mt = this.kind === 'trail' ? 1.45 : this.kind === 'mason' ? 1.15 : this.kind === 'arena' ? 1.9 : .84;
      const dz = this.kind === 'village' ? riverC(s.pos.x) - s.pos.z : 99;
      const wv = out ? .119 / (1 + (dz / 6) ** 2) : 0;
      this.brook.pan.setTargetAtTime(.65 * pan(0, dz, s.yaw), t, .18);
      set('wind', out ? .146 * mt * s.wind : .023);
      set('wind2', out ? .03 * mt * s.wind : .003);
      set('water', wv); set('water2', wv * 1.48);
      set('rain', s.rain * (out ? .047 : .006));
      set('rain2', s.rain * (out ? .138 : .085));
      set('room', out ? 0 : .15);
      set('embers', this.ambience === 'forge' ? .22 : this.ambience === 'inn' ? .05 : 0);
      set('canyon', this.kind === 'arena' ? .18 : this.kind === 'trail' ? .075 : 0);
      const inn = this.ambience === 'inn' && s.hour > 7 && s.hour < 22;
      const market = this.zoneTheme === 'village' && out && s.hour > 8 && s.hour < 18;
      set('murmur', inn ? .053 : market ? .037 * (1 - s.rain) / (1 + ((s.pos.x - 6) ** 2 + (s.pos.z - 3) ** 2) / 60) : 0);
      this.wet.gain.setTargetAtTime(s.indoor ? .41 : this.kind === 'arena' ? .97 : .64, t, .5);
    }
    // 溪邊石縫的水泡，隨遠近淡出，和持續的水聲分開。
    if (this.kind === 'village' && !s.indoor && (this.rippleT -= dt) <= 0) {
      this.rippleT = 0.65 + Math.random() * 2;
      const d = Math.abs(s.pos.z - riverC(s.pos.x));
      if (d < 10) for (const delay of [0, 0.09, 0.24]) {
        const f = 430 + Math.random() * 750;
        this.tone(this.c.currentTime + delay, f, 0.095, 0.04 * (1 - d / 10), this.brook, { f2: f * 1.8 });
      }
    }
    this.birdT -= dt; const day = s.hour > 5 && s.hour < 18.6, t = this.c.currentTime + 0.02; if (this.birdT <= 0 && !s.indoor && s.rain < 0.3) { if (this.kind === 'arena') { this.birdT = 9 + Math.random() * 9; this.burst(t, 500, 9, 2.2, .08, this.amb, 'bandpass', 760, .7); } else if (day) { this.birdT = 1.2 + Math.random() * (this.kind === 'trail' ? 6 : 4); this.bird(t); } else { this.birdT = 0.5 + Math.random() * 0.8; this.cricket(t); if (this.kind === 'village' && Math.random() < 0.12) this.frog(t); } } this.crackT -= dt; if (this.crackT <= 0 && s.indoor && /inn|home|forge|shop/.test(this.ambience)) { this.crackT = 0.06 + Math.random() * 0.5; this.burst(t, 1400 + Math.random() * 3200, 3, 0.012, 0.05 * Math.random(), this.amb);  }
    for (const p of s.spots) this.spot(p, t, s.pos, s.yaw);
  }
  /** 每個聲源來自一次實際接觸。遠處先失高頻，落在配音與交手都會壓低的環境軌。 */
  private spot(p: Spot, t: number, at: THREE.Vector3, yaw: number) {
    const dx = p.x - at.x, dz = p.z - at.z;
    const radius = p.k === 'chisel' || p.k === 'anvil' ? 7 : p.k === 'read' || p.k === 'pick' ? 2.2 : 4;
    const near = 1 / (1 + (Math.hypot(dx, dz) / radius) ** 2);
    if (near < .045) return;
    const c = this.c!, o = c.createBiquadFilter(), stereo = c.createStereoPanner(), g = c.createGain();
    o.type = 'lowpass'; o.frequency.value = 680 + 7100 * near; o.Q.value = .01;
    stereo.pan.value = pan(dx, dz, yaw);
    g.gain.value = near * (.88 + Math.random() * .24);
    o.connect(stereo).connect(g).connect(this.amb);

    const r = .95 + Math.random() * .1;
    // 擦過與水流的主體有延續時間。單用撞擊的指數衰減只會剩一個短促的「啪」。
    const rub = (delay: number, f: number, to: number, length: number, level: number, resonance = .84) => {
      const s = c.createBufferSource(), shape = c.createBiquadFilter(), env = c.createGain();
      const start = t + delay;
      s.buffer = this.noise;
      shape.type = 'bandpass'; shape.Q.value = resonance;
      shape.frequency.setValueAtTime(f * r, start);
      shape.frequency.exponentialRampToValueAtTime(to * r, start + length);
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(level, start + length * .21);
      env.gain.linearRampToValueAtTime(level * .68, start + length * .57);
      env.gain.linearRampToValueAtTime(0, start + length);
      s.connect(shape).connect(env).connect(o);
      s.start(start, Math.random() * 1.62); s.stop(start + length);
    };
    const wood = (freq: number, v: number) => {
      this.tone(t, freq * r, .18, v, o, { f2: freq * .84 });
      this.tone(t + .003, freq * 2.27, .14, v * .51, o);
      this.burst(t, 570, 2.6, .16, v * 1.21, o);
      this.burst(t, 1040 * r, 1.35, .065, v, o);
    };
    const water = (v: number, length: number) => {
      this.burst(t + .012, 480, .54, length, v, o, 'bandpass', 1200, .027);
      this.burst(t + .038, 3100, .84, .29, v * .39, o, 'bandpass', 1180, .025);
      rub(.02, 1280, 335, length * .86, v * .46);
      rub(.01, 3900, 1480, length * .72, v * .235);
      const count = length > .5 ? 13 : 5;
      for (let i = 0; i < count; i++) {
        const f = 226 + Math.random() * (i % 2 ? 670 : 1240);
        this.tone(t + (i + Math.random()) * length / count, f, .068 + Math.random() * .085, v * (.14 + Math.random() * .2), o, { f2: f * 2.37 });
      }
    };
    switch (p.k) {
      case 'rope':
        rub(0, 1260, 465, .43, .19, 2);
        rub(.053, 386, 581, .44, .24, 13);
        for (let i = 0; i < 6; i++) this.burst(t + .027 + .039 * i + .003 * i * i, 1520 + i * 150, 1.14, .081, .124, o);
        break;
      case 'splash': wood(205, .18); water(.4, .78); break;
      case 'pour': water(.354, 1.12); rub(.05, 610, 1860, .91, .118); break;
      case 'bucket': wood(265, .23); break;
      case 'fullBucket': wood(153, .28); water(.125, .35); break;
      case 'loadedStep': case 'emptyStep': {
        const loaded = p.k === 'loadedStep';
        this.tone(t, loaded ? 117 : 164, .105, loaded ? .215 : .14, o, { f2: 78 });
        this.burst(t, 1460 * r, .88, .122, loaded ? .25 : .19, o, 'bandpass', 380);
        if (loaded) this.burst(t + .092, 850, .6, .25, .087, o, 'bandpass', 1600, .033);
        break;
      }
      case 'anvil':
        this.metal(t, 761 * r, .79, .108, o, 0);
        this.burst(t, 2700, 1, .085, .32, o);
        this.tone(t, 236, .14, .17, o, { f2: 149 });
        break;
      case 'chisel':
        this.metal(t, 1440 * r, .28, .085, o, 0);
        this.burst(t, 4200, 1.2, .025, .18, o);
        this.burst(t + .032, 2600, .6, .2, .064, o, 'bandpass', 900);
        break;
      case 'pound': wood(192, .24); this.tone(t, 556, .16, .09, o); break;
      case 'chess': wood(551, .127); this.tone(t, 1210 * r, .086, .093, o); break;
      case 'loom': wood(203, .17); this.burst(t + .085, 1250, .8, .28, .12, o, 'bandpass', 2130, .024); break;
      case 'stir':
        this.tone(t, 652 * r, .24, .085, o);
        this.burst(t, 1300, 1.42, .08, .12, o);
        water(.072, .56);
        break;
      case 'plant': wood(113, .17); this.burst(t, 1350, .62, .29, .21, o, 'bandpass', 540); break;
      case 'wash': wood(164, .15); water(.265, .47); break;
      case 'sweep': rub(0, 925, 3420, .68, .124); rub(.19, 4310, 1720, .36, .049); break;
      case 'wipe': rub(0, 660, 1390, .435, .122); break;
      case 'bellows':
        wood(138, .076);
        rub(0, 216, 935, .96, .265);
        this.burst(t + .19, 1640, 1.6, .67, .082, o, 'bandpass', 650, .16);
        break;
      case 'pick': rub(.015, 2830, 1100, .18, .118); this.burst(t, 3200, .85, .058, .2, o); break;
      case 'sort': wood(372, .063); this.tone(t, 1512 * r, .24, .076, o); this.tone(t, 2791 * r, .145, .042, o); break;
      case 'read': rub(0, 1820, 3320, .19, .073); rub(.127, 3250, 1260, .125, .081); break;
    }
  }
  private bird(t: number) { const f = 2300 + Math.random() * 2200, n = 2 + Math.floor(Math.random() * 5), p = this.c!.createStereoPanner(); p.pan.value = Math.random() * 1.8 - 0.9; p.connect(this.amb); const v = 0.009 + Math.random() * 0.013, up = Math.random() < 0.5; for (let i = 0; i < n; i++) this.tone(t + i * (0.09 + Math.random() * 0.05), f * (1 + (Math.random() - 0.5) * 0.14), 0.07 + Math.random() * 0.05, v, p, { f2: f * (up ? 1.25 : 0.8), wet: 0.5, atk: 0.012 }); }
  private cricket(t: number) { const f = 4200 + Math.random() * 500, p = this.c!.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; p.connect(this.amb); for (let i = 0; i < 4; i++) this.tone(t + i * 0.045, f, 0.03, 0.009, p, { atk: 0.006 }); }
  private frog(t: number) { for (let i = 0; i < 2; i++) this.tone(t + i * 0.22, 190, 0.13, 0.035, this.amb, { type: 'sawtooth', f2: 130, atk: 0.02 }); }
  // ---------- 音效 ----------
  private ready(k: string, gap: number) { if (!this.c || this.c.state !== 'running') return 0; const t = this.c.currentTime + 0.003; if (t - (this.last[k] ?? -9) < gap) return 0; this.last[k] = t; return t; }
  step(surface: string, run: boolean) { const t = this.ready('step', 0.12); if (!t) return; const v = (run ? 0.22 : 0.14) * (0.8 + Math.random() * 0.4), r = 0.9 + Math.random() * 0.2; if (this.env.rain > 0.4 && surface !== 'wood') this.burst(t, 1900 * r, 0.8, 0.12, v * 0.8, this.sfx, 'bandpass', 700); if (surface === 'wood') { this.tone(t, 128 * r, 0.09, v * 1.5, this.sfx, { f2: 78 }); this.burst(t, 520 * r, 1.4, 0.075, v * 1.25, this.sfx); } else if (surface === 'stone') { this.burst(t, 2300 * r, 1.3, 0.055, v * 0.94, this.sfx); this.tone(t, 160 * r, 0.05, v, this.sfx, { f2: 90 }); } else if (surface === 'grass') { this.burst(t, 3100 * r, 0.6, 0.135, v * 0.72, this.sfx, 'bandpass', 1700, 0.02); this.tone(t, 92 * r, 0.06, v * 0.8, this.sfx, { f2: 60 }); } else { this.burst(t, 950 * r, 0.8, 0.075, v, this.sfx, 'bandpass', 420); this.tone(t, 95 * r, 0.06, v, this.sfx, { f2: 58 }); } }
  private request?: AbortController;
  private speech?: AudioBufferSourceNode;
  private speechGain?: GainNode;
  private voiceReady = 0;
  get isSpeaking() { return !!this.speech && this.playing; }
  private voiceSpace(gain: number) {
    if (this.c && this.dialogueBed) this.dialogueBed.gain.setTargetAtTime(gain, this.c.currentTime, gain < 1 ? .036 : .26);
  }
  private barking = false;
  stopBark() { if (this.barking) this.stopVoice(); }
  // 收起閒話時，正式對白立即下載。只讓上一句的最後幾毫秒收音，避免切在波峰。
  stopVoice(release = this.barking ? .065 : .018) {
    this.barking = false;
    this.request?.abort();
    this.request = undefined;
    if (this.speech) this.voiceSpace(1);
    if (this.speech && this.c && this.playing && this.speechGain && release > 0) {
      const t = this.c.currentTime, g = this.speechGain.gain;
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + release);
      this.speech.stop(t + release);
      this.voiceReady = Math.max(this.voiceReady, t + release);
    } else this.speech?.stop();
    this.speech = undefined;
    this.speechGain = undefined;
  }
  /** 只串流當前一句。即使翻頁發生在解碼中，上一句也不能追上來播放。 */
  voice(id: string | null, line: string, bark = false) {
    this.stopVoice();
    const c = this.c, part = id && spoken(id, line);
    if (!part || !c || !this.playing || !this.opt?.speech || !this.opt.sfx || !this.opt.master) return;
    this.barking = bark;
    const request = this.request = new AbortController();
    const { signal } = request;
    const load = async () => {
      const res = await fetch(import.meta.env.BASE_URL + 'assets/voice/' + part.file, { signal });
      if (!res.ok || signal.aborted) return;
      const buf = await c.decodeAudioData(await res.arrayBuffer());
      if (signal.aborted || c !== this.c || !this.playing) return;
      const src = this.speech = c.createBufferSource(), gain = this.speechGain = c.createGain();
      src.buffer = buf;
      gain.gain.value = bark ? .72 : 1.45;
      src.connect(gain).connect(this.sfx);
      this.voiceSpace(bark ? .65 : .39);
      src.onended = () => {
        if (this.speech !== src) return;
        this.speech = undefined;
        this.speechGain = undefined;
        this.voiceSpace(1);
      };
      src.start(Math.max(c.currentTime, this.voiceReady));
    };
    void load().catch(() => { /* 缺檔或離線時保留字幕與手動翻頁。 */ });
  }
  /** 目光轉到水面時，劍仍在鞘裡。碑裡的回聲與山上的劍鞘用不同材質。 */
  dialogue(cue: DialogueCue) {
    if (cue === 'call') return this.swordCall('call');
    const t = this.ready(cue, .1);
    if (!t) return;
    this.stopPreview();
    this.hush(t);
    this.pauseUntil = t + 1.6;
    if (cue === 'gust' || cue === 'return') {
      const back = cue === 'return';
      this.burst(t, back ? 1860 : 340, 1.35, .7, .24, this.sfx, 'bandpass', back ? 340 : 1860, .19);
      if (back) this.burst(t + .18, 1250, .8, .5, .16, this.sfx, 'lowpass', 550, .05);
      return;
    }
    const f = cue === 'strike' ? 686 : cue === 'echo' ? 264 : 381;
    for (const dt of [0, .36]) {
      this.burst(t + dt, 3 * f, 1.3, .06, .17, this.sfx);
      this.tone(t + dt, f, .23, .17, this.sfx, { f2: .74 * f, wet: cue === 'echo' ? .9 : .2 });
    }
    if (cue === 'strike') this.burst(t + .4, 355, .5, 1.1, .48, this.sfx, 'lowpass', 72, .07);
  }
  /** 彈劍問安。木杵、劍鞘、兩人搶答分別對應三個結局。 */
  swordCall(cue: 'call' | 'wood' | 'reply' | 'both') {
    const t = this.ready('swordCall', .2);
    if (!t) return;
    this.stopPreview();
    this.hush(t);
    this.pauseUntil = t + 2;
    this.metal(t, 716, 1.35, .12, this.sfx, .22);
    if (cue === 'call') return;
    const wood = cue === 'wood';
    const tap = (dt: number, f: number) => {
      this.burst(t + dt, wood ? 970 : 1720, 1.2, .052, .17, this.sfx);
      this.tone(t + dt, f, .13, .17, this.sfx, { f2: f * .7, wet: .12 });
    };
    for (const time of [.78, 1.14]) {
      tap(time, wood ? 236 : 381);
      if (cue === 'both') tap(time + .14, 485);
    }
  }
  private stopPreview() {
    if (this.preview && this.c) this.preview.gain.setTargetAtTime(0, this.c.currentTime, .025);
    this.preview = undefined;
  }
  testSound() {
    this.unlock();
    const c = this.c;
    if (!c) return;
    const play = () => {
      if (c !== this.c || !this.playing || !this.opt?.master) return;
      const t = this.ready('preview', .5);
      if (!t) return;
      this.stopPreview();
      if (this.opt.sfx) this.metal(t, 587, 1.4, .2, this.sfx, .14);
      if (!this.opt.music) return;
      this.hush(t);
      const g = this.preview = c.createGain();
      g.connect(this.mus);
      let next = this.opt.sfx ? t + .65 : t;
      for (const [m, beats, strength, bend] of AIRS.title!.lines[0]!.slice(0, 3)) {
        const duration = beats * .46;
        this.pluck(next, m, .64 * strength, g, { duration, bend, bright: AIRS.title!.bright });
        next += duration;
      }
      this.pauseUntil = next;
    };
    if (this.playing) play();
    else void c.resume().then(play, () => this.blocked());
  }
  ui(k: string) {
    const t = this.ready('ui' + k, 0.03); if (!t) return; const S = this.sfx; switch (k) {
      case 'tick': this.burst(t, 2600, 3, 0.02, 0.05, S); break; case 'page': this.burst(t, 2600, 0.5, 0.11, 0.07, S, 'bandpass', 5200, 0.03); break; case 'choose': this.tone(t, 160, 0.12, 0.14, S, { f2: 90 }); this.burst(t, 900, 1, 0.05, 0.12, S); break; case 'open': this.burst(t, 1400, 0.5, 0.22, 0.10, S, 'bandpass', 4200, 0.06); this.pluck(t, 57, 0.10, S); break; case 'close': this.burst(t, 3800, 0.5, 0.16, 0.08, S, 'bandpass', 1200, 0.03); break; case 'pickup': case 'item': this.pluck(t, 74, 0.16, S, { bright: 0.6 }); this.pluck(t + 0.08, 78, 0.13, S, { bright: 0.6 }); break; case 'coin': for (let i = 0; i < 3; i++) this.metal(t + i * 0.05, 2300 + i * 180, 0.16, 0.035, S, 0.1); break; case 'equip': this.burst(t, 700, 0.7, 0.16, 0.12, S, 'bandpass', 2200, 0.03); this.metal(t + 0.05, 1500, 0.22, 0.02, S, 0.15); break; case 'drink': for (let i = 0; i < 3; i++) this.tone(t + i * 0.15, 260 + i * 40, 0.09, 0.09, S, { f2: 480 + i * 40 }); break; case 'forge': for (let i = 0; i < 3; i++) { this.metal(t + i * 0.34, 760, 0.7, 0.10, S, 0.5); this.burst(t + i * 0.34, 3000, 1, 0.04, 0.16, S); } this.burst(t + 1.15, 3500, 0.4, 1.1, 0.10, S, 'highpass', 1500, 0.05); break; case 'door': this.burst(t, 540, 9, .32, .17, S, 'bandpass', 245, .045); this.tone(t + .21, 155, .14, .12, S, { f2: 99 }); this.burst(t + 0.2, 300, 1, 0.09, 0.22, S); break; case 'deny': this.tone(t, 196, 0.07, 0.16, S, { type: 'triangle', f2: 150 }); this.tone(t + 0.085, 165, 0.09, 0.14, S, { type: 'triangle', f2: 122 }); break; case 'ready': this.pluck(t, 81, 0.09, S, { bright: 0.5 }); this.metal(t + 0.02, 1760, 0.35, 0.012, S, 0.5); break; case 'locked': for (const q of [0, 0.13]) this.burst(t + q, 380, 2, 0.06, 0.2, S); break; case 'lock': this.metal(t, 1900, 0.18, 0.03, S, 0.1); break;
      case 'quest': this.pluck(t, 62, 0.22, S); this.pluck(t + 0.14, 69, 0.2, S); this.pluck(t + 0.30, 74, 0.2, S); break; case 'level': [62, 66, 69, 74, 78, 81].forEach((m, i) => this.pluck(t + i * 0.085, m, 0.2, S, { bright: 0.55 })); this.metal(t + 0.5, 520, 2.4, 0.045, S, 0.9); break; case 'learn': this.metal(t, 392, 3.2, 0.09, S, 1); [69, 74, 76, 81].forEach((m, i) => this.pluck(t + 0.2 + i * 0.13, m, 0.18, S)); break; default: break;
    }
  }
  private swing(t: number, v: number, f = 900, dur = 0.16) { this.burst(t, f, 1.1, dur, v, this.sfx, 'bandpass', f * 3.2, dur * 0.45); this.burst(t + dur * 0.3, f * 4, 2.5, dur * 0.7, v * 0.35, this.sfx, 'bandpass', f * 7, 0.02); }
  battle(ev: BattleEvent[], b: Battle) {
    if (!this.c || this.c.state !== 'running') return; const t = this.c.currentTime + 0.002, S = this.sfx; for (const e of ev) { const q = gradeOf(e, b), d = q && (BEATS[q] as Beat).duck; if (d) this.duck(d); } for (const e of ev) switch (e.type) {
      case 'start': { const a = b.find(e.id), sfx = b.core.data.moves[e.move]!.sfx; if (e.id === 'player' && sfx === 'skill_wind') this.burst(t, 420, 0.9, 0.16, 0.30, S, 'bandpass', 1500, 0.08); if (a?.team === 'foe') this.foeCue(t, sfx ?? '', a.kind, e.startup / 60); break; }
      case 'swing': { const m = b.core.data.moves[e.move]!, k = m.sfx ?? ''; if (k === 'swing_light') this.swing(t, 0.30, 900 + Math.random() * 250); else if (k === 'swing_heavy' || k === 'slam') this.swing(t, 0.46, 420, 0.26); else if (k === 'skill_wind') { this.swing(t, 0.62, 620, 0.32); this.burst(t, 900, 0.6, 0.55, 0.30, S, 'bandpass', 4200, 0.06); this.metal(t + 0.02, 1318, 1.1, 0.055, S, 0.9); this.burst(t + 0.20, 5200, 1.4, 0.40, 0.16, S, 'bandpass', 1500, 0.03); /* 前鋒先鳴，風聲接在後面 */ this.metal(t, 1976, 0.42, 0.05, S, 0.65); } else if (k === 'skill_fire') { this.burst(t, 180, 0.6, 0.9, 0.55, S, 'lowpass', 900, 0.03); this.burst(t + 0.05, 1400, 0.5, 0.9, 0.16, S, 'bandpass', 500, 0.05); } else if (k === 'skill_water') { this.metal(t, 700, 1.6, 0.07, S, 1); this.burst(t, 900, 1, 0.7, 0.16, S, 'bandpass', 2600, 0.15); } else if (k === 'skill_thunder') { this.burst(t, 4200, 0.3, 0.09, 0.8, S, 'highpass'); this.burst(t + 0.03, 120, 0.4, 1.7, 0.95, S, 'lowpass', 50, 0.01); this.tone(t, 70, 1.1, 0.5, S, { f2: 30 }); } else if (k === 'bow') { this.tone(t, 340, 0.13, 0.16, S, { type: 'triangle', f2: 120 }); this.swing(t, 0.2, 1500, 0.12); } else if (/wraith/.test(k)) this.burst(t, 600, 3, 0.5, 0.25, S, 'bandpass', 220, 0.08); else if (/boss/.test(k)) { this.swing(t, 0.5, 520, 0.3); this.metal(t, 1240, 1.3, 0.035, S, 1); } else if (/wolf/.test(k)) this.burst(t, 700, 2, 0.1, 0.3, S); else this.swing(t, 0.32, 760); break; }
      case 'hit': if (e.id !== 'player' && b.find(e.id)?.kind === 'dummy') { this.tone(t, 150, 0.1, 0.4, S, { f2: 90 }); this.burst(t, 800, 1, 0.06, 0.4, S); } else { const h = e.heavy || e.crit; this.burst(t, h ? 900 : 1500, 0.7, h ? 0.13 : 0.08, h ? 0.62 : 0.42, S, 'bandpass', 380); this.tone(t, h ? 120 : 160, h ? 0.2 : 0.11, h ? 0.6 : 0.38, S, { f2: 48 }); // 手機小喇叭聽不清低頻，補一層短促的劍身振動。揮空不響。
        this.tone(t + 0.006, h ? 410 : 630, h ? 0.105 : 0.065, h ? 0.15 : 0.1, S, { type: 'triangle', f2: h ? 170 : 260 });
        if (e.id !== 'player') this.metal(t, 1700, 0.12, 0.03, S, 0.1); if (e.crit) this.metal(t, 980, 0.7, 0.06, S, 0.6); if (e.by === 'player' && /^skill_/.test(e.move)) { this.metal(t + 0.01, 2349, 0.5, 0.05, S, 0.7); this.burst(t, 3800, 1.2, 0.12, 0.30, S, 'bandpass', 1300); } } break;
      case 'block': this.metal(t, 1180 + Math.random() * 200, 0.4, 0.14, S, 0.35); this.burst(t, 3200, 1, 0.05, 0.4, S); break; case 'parry': this.metal(t, 1680, 1.4, 0.15, S, 0.75); this.metal(t, 2240, 1.1, 0.08, S, 0.75); this.burst(t, 5200, 0.8, 0.09, 0.5, S); this.tone(t, 90, 0.25, 0.4, S, { f2: 45 }); break; case 'absorb': this.metal(t, 523, 2, 0.14, S, 1); this.burst(t, 700, 0.8, 0.5, 0.3, S, 'bandpass', 2400, 0.04); break; case 'break': this.metal(t, 420, 1.4, 0.16, S, 0.7); this.burst(t, 260, 0.6, 0.4, 0.6, S, 'lowpass'); break;
      case 'dodge': this.burst(t, 600, 0.8, 0.18, 0.2, S, 'bandpass', 1500, 0.04); break; case 'evade': this.burst(t, 2400, 1.5, 0.22, 0.12, S, 'bandpass', 6000, 0.03); break; case 'drink': this.ui('drink'); break; case 'no_mp': case 'cooldown': case 'no_tonic': this.ui('deny'); break; case 'death': { const k = b.find(e.id)?.kind; if (k === 'wolf') this.tone(t, 620, 0.5, 0.12, S, { type: 'triangle', f2: 240, atk: 0.03, wet: 0.3 }); else if (k === 'boar') this.tone(t, 210, 0.7, 0.22, S, { type: 'sawtooth', f2: 80, atk: 0.03 }); else this.tone(t, 180, 0.35, 0.14, S, { type: 'sawtooth', f2: 90, atk: 0.02 }); this.burst(t + 0.28, 220, 0.6, 0.2, 0.4, S, 'lowpass'); break; } case 'vanish': this.burst(t, 1800, 1.4, 0.5, 0.18, S, 'bandpass', 300, 0.05); break; case 'appear': this.burst(t, 300, 1.4, 0.35, 0.2, S, 'bandpass', 1900, 0.2); break; case 'crash': this.burst(t, 200, 0.5, 0.5, 0.9, S, 'lowpass'); this.tone(t, 80, 0.4, 0.5, S, { f2: 40 }); break;
      case 'phase': this.metal(t, 196, 4, 0.22, S, 1); this.burst(t, 200, 0.6, 1.6, 0.6, S, 'lowpass', 1200, 0.5); break; case 'alert': { const k = b.find(e.id)?.kind; if (k === 'wolf') this.growl(t, 0.6); else if (k === 'boar') this.growl(t, 0.5, 70); else if (k === 'wraith') this.burst(t, 500, 6, 1.2, 0.2, S, 'bandpass', 800, 0.4); break; } case 'player_down': this.metal(t, 147, 4, 0.2, S, 1); break; case 'yield': this.metal(t, 880, 1.6, 0.1, S, 0.8); break; default: break;
    }
  }
  private growl(t: number, dur: number, f = 95) { const C = this.c!, o = C.createOscillator(), m = C.createOscillator(), md = C.createGain(), fl = C.createBiquadFilter(), g = C.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.35, t + dur); m.frequency.value = 31; md.gain.value = f * 0.4; m.connect(md).connect(o.frequency); fl.type = 'bandpass'; fl.frequency.value = f * 6; fl.Q.value = 1.2; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.32, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur); o.connect(fl).connect(g).connect(this.sfx); o.start(t); m.start(t); o.stop(t + dur); m.stop(t + dur); }
  /** 敵人起手的聲音預告，長度對齊前搖。 */
  private foeCue(t: number, k: string, kind: string, d: number) { this.duck(Math.max(.12, d)); const S = this.sfx; if (kind === 'wolf') this.growl(t, Math.min(0.5, d), 120); else if (kind === 'boar') { this.growl(t, Math.max(0.3, d * 0.9), 66); for (let i = 0; i < 3; i++) this.burst(t + i * d / 3.4, 300, 1, 0.07, 0.35, S); } else if (k === 'bow') this.tone(t, 190, Math.max(0.2, d), 0.06, S, { type: 'sawtooth', f2: 310, atk: d * 0.7 }); else if (kind === 'wraith') this.burst(t, 300, 5, Math.max(0.25, d), 0.2, S, 'bandpass', 900, d * 0.7); else { this.metal(t + Math.max(0, d - 0.22), kind === 'lu' ? 1560 : 1100, 0.3, 0.035, S, 0.5); this.burst(t, 700, 1.5, 0.12, 0.10, S); if (/heavy|slam|draw|rain/.test(k)) this.tone(t, 74, d, 0.2, S, { f2: 120, atk: d * 0.8 }); } }
}
