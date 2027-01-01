// 遊戲主控：把輸入交給模擬、把模擬交給導演與介面。流程（標題、遊玩、對話、選單、過場、敗北、結局）都在這裡切換。
import * as THREE from 'three';
import type { GameAudio } from './audio.ts';
import type { Ending, GameData } from './data/schema.ts';
import { type Act, Input } from './input.ts';
import { keepers } from './render/camera.ts';
import { CAST, type Director } from './render/director.ts';
import { poseOf, SHOTS } from './render/shots.ts';
import { clearSlot, type Options, readOptions, readSlot, writeOptions, writeSlot } from './save.ts';
import { Battle, HZ, type PlayerInput } from './sim/battle.ts';
import { advance, dayOf, secondsBetween, shichen, TIME_STEP, timeOfDay } from './sim/clock.ts';
import { type Command, GameCore } from './sim/core.ts';
import { DialogueRunner } from './sim/dialogue.ts';
import { nearest, through } from './sim/door.ts';
import { evalCondition, type Signal } from './sim/dsl.ts';
import { portalGap } from './sim/goals.ts';
import type { Ui } from './ui/ui.ts';

export type Mode = 'load' | 'title' | 'play' | 'talk' | 'menu' | 'pages' | 'dead' | 'fade';
export interface Target { kind: 'npc' | 'inspect' | 'pickup' | 'portal'; id: string; label: string; verb: string; x: number; z: number; y: number }
/** 互動鍵提早按下仍算數的時間（秒），與戰鬥的輸入緩衝同級。 */
const EARLY = 0.16;
/** 玩家與村民的身體最近能靠到多近。 */
const BODY = 0.62;
export class Game {
  core: GameCore; battle: Battle | null = null; mode: Mode = 'load'; input: Input; opt: Options = readOptions(); lock: string | null = null; target: Target | null = null; runner: DialogueRunner | null = null; talkNpc: string | null = null; private acc = 0; private secs = 0; private sig: Signal[] = []; private queue: Act[] = []; private scan = 0; private afterTalk: (() => void)[] = []; private pages: { list: Ending['pages']; i: number; done: () => void } | null = null; slot = 0; private busy = false; private hitstopped = false; ending: string | null = null; private bark = { id: '', next: 4 }; tut = new Set<string>(); private last = 0; private perf = { t: 0, n: 0, low: 0 }; started = false; private yieldT = 0; private lineT = 0; private stick = 0; /** 走到過不去的盡頭時，隔多久才再提醒一次 */ private nag = 0; /** 朝門洞裡走了多久：擦過門邊不算出門 */ private push = 0; /** 按了互動、對象還差一步：記著多久 */ private want = 0; /** 開口前要走到的位置 */ private stride: { x: number; z: number } | null = null;
  constructor(public data: GameData, public dir: Director, public ui: Ui, public audio: GameAudio, canvas: HTMLElement) { this.input = new Input(canvas); this.core = new GameCore(data); this.bind(this.core); this.dir.onStep = (s, run) => this.audio.step(this.surfaceAt(s), run); }
  private bind(c: GameCore) { c.onSignals.push((s, cmd) => { this.sig.push(...s); this.onCommand(cmd); }); }
  private onCommand(c: Command) { if (c.type === 'equip' || c.type === 'unequip') void this.dir.dress(this.core); }
  // ---------- 流程 ----------
  async newGame() { this.core = new GameCore(this.data, (Math.random() * 2 ** 31) | 0); this.secs = 0; this.bind(this.core); this.sig = []; this.tut.clear(); await this.dir.dress(this.core); this.core.dispatch({ type: 'event', name: 'new_game' }); this.sig = []; this.started = true; this.play('opening', () => { void this.go('village', 'start', () => { this.ui.zone('望雲村', '清溪縣外・卯時'); this.teach('move'); this.sig.push({ type: 'quest', quest: 'main', stage: 'arrive' }); }); }); }
  async load(i: number) { const s = readSlot(i); if (!s) return false; const c = new GameCore(this.data, s.meta.seed); try { c.load(s); } catch (e) { this.ui.toast(String((e as Error).message), 'warn'); return false; } this.core = c; this.secs = 0; this.bind(c); this.sig = []; this.started = true; this.slot = i; this.mode = 'fade'; this.ui.closeAll(); await this.ui.fade(1); await this.dir.dress(c); await this.build(); this.resume(); await this.ui.fade(0); this.ui.zone(this.zone.name, `第${han(dayOf(c.state.clock))}日・${shichen(c.state.clock)}`); return true; }
  save(i: number): boolean { this.battle?.sync(); const s = this.core.save(`${this.zone.name}・第${han(dayOf(this.core.state.clock))}日 ${shichen(this.core.state.clock)}`); return writeSlot(i, s); }
  get zone() { return this.data.zones[this.core.state.zone]!; }
  /** 畫面用的時刻：存檔裡的時鐘加上還沒入帳的秒數。 */
  get now() { return advance(this.core.state.clock, this.secs); }
  /** 依目前狀態建立場景與戰鬥。 */
  private async build() { const z = this.core.state.zone, need = [...new Set([...this.zone.enemies.map(e => e.kind).filter(k => k !== 'dummy'), ...(CAST[z] ?? [])])]; await this.dir.ensure(need); this.dir.enter(z); const space = this.dir.view!.space, [px, pz] = this.core.state.pos; if (!space.open(px, pz, 0.36, Object.values(this.zone.spawns).map(s => s.pos))) this.core.dispatch({ type: 'enter', zone: z, spawn: nearest(this.zone, px, pz) }); this.battle = new Battle(this.core, { zone: z, space, seed: (this.core.state.rng.s ^ this.core.state.tick * 2654435761) >>> 0 }); this.battle.assist = this.opt.easy ? 0.7 : 1; this.lock = null; this.acc = 0; this.dir.rig.arrive(this.core.state.face); this.dir.hourOverride = null; this.dir.showHero = true; this.dir.gfx.sky.sun.shadow.needsUpdate = true; this.audio.scene(this.zone.music, this.zone.ambience, this.zone.kind); }
  private resume() { this.mode = 'play'; this.input.active = true; this.input.take(); this.ui.hud(true); }
  /** 走進另一個區域。 */
  async go(zone: string, spawn: string, then?: () => void, dispatched = false) {
    if (this.busy) return; this.busy = true; this.mode = 'fade'; this.input.active = false; this.target = null; this.ui.hud(false); await this.ui.fade(1); if (this.battle && !dispatched && this.started) this.battle.sync(); const was = this.core.state.zone; if (!dispatched) this.core.dispatch({ type: 'enter', zone, spawn }); await this.build(); this.resume(); this.busy = false; const z = this.zone; void this.ui.fade(0); if (z.kind === 'interior') { if (this.core.state.quests.main === 'arrive') this.teach('exit'); } else if (was !== zone) this.ui.zone(z.name, z.sub ?? shichen(this.core.state.clock)); this.save(0); then?.();
  }
  /** 字幕頁：開場與結局。按鍵翻頁，不自動翻。 */
  play(id: string, done: () => void) { const e = this.data.endings[id]!; this.pages = { list: e.pages.filter(p => evalCondition(p.when, this.core.state)), i: -1, done }; this.mode = 'pages'; this.input.active = false; this.ui.hud(false); this.ui.closeAll(); void this.nextPage(); }
  private async nextPage() { const p = this.pages; if (!p || this.busy) return; const from = p.list[p.i]?.scene; p.i++; const q = p.list[p.i]; this.busy = true; if (!q) { this.pages = null; this.ui.page(null); await this.ui.fade(1); this.dir.clear = false; this.dir.view?.breakSword(false); this.dir.view?.stage(null); await this.dir.tableau(null); this.busy = false; p.done(); return; } if (q.scene !== from || q.cast || q.props) { this.ui.page(null); await this.ui.fade(1); if (q.scene !== 'black') { await this.scene(q); await wait(120); void this.ui.fade(0, 900); } } this.ui.page(q.text, p.i === p.list.length - 1); if (q.cue) this.audio.swordCall(q.cue); this.busy = false; }
  /** 擺好這一頁：機位、天氣、道具、人物。 */
  async scene(q: Ending['pages'][number]) { this.shot(q.scene); this.dir.clear = !!q.clear; this.dir.peaks = q.scene === 'mountains' ? 2.7 : 0; this.dir.view!.breakSword(!!q.broken); this.dir.view!.stage(q.props ?? null); await this.dir.tableau(q.cast ?? null); this.dir.rig.shot!.keep = keepers(q); }
  shot(k: string) { const s = SHOTS[k]!; this.battle = null; this.dir.enter(s.zone); this.dir.showHero = false; this.dir.hourOverride = s.hour; const r = this.dir.rig; r.mode = 'shot'; r.shot = { ...poseOf(s), ...(s.tall && { tall: poseOf(s.tall) }), dur: 16, t: 0 }; r.cut(); this.audio.scene(k === 'arena' ? 'boss_calm' : k === 'trail' ? 'trail' : s.zone === 'mason' ? 'mason' : 'village', this.data.zones[s.zone]!.ambience, this.data.zones[s.zone]!.kind); }
  async title() { this.audio.ending(null); this.mode = 'title'; this.input.active = false; this.input.release(); this.ui.hud(false); this.ui.closeAll(); this.shot('title'); this.dir.rig.shot!.dur = 60; this.audio.scene('title', 'village', 'village'); this.ui.title(true); await this.ui.fade(0, 1200); }
  finish(id: string) { this.audio.ending(id); this.ending = id; this.play(id, () => this.play('common', () => { this.shot('title'); this.dir.rig.shot!.dur = 90; void this.ui.credits(this.data.endings[id]!.name).then(() => this.title()); })); }
  // ---------- 每幀 ----------
  frame(now: number) { const dt = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000)); this.last = now; this.tick(dt); }
  tick(dt: number) {
    this.input.sens = this.opt.sens; this.input.invert = this.opt.invert; this.dir.rig.shake01 = this.opt.shake; this.input.poll(dt); const acts = this.input.take(), look = this.input.takeLook();
    if (this.input.device === 'pad' && acts.length) this.audio.unlock();
    if (this.mode === 'play') { this.dir.rig.orbit(look[0], look[1]); if (look[2]) this.dir.rig.zoom(look[2]); this.stepPlay(dt, acts); } else if (this.ui.credOn) this.ui.nav(acts); else if (this.mode === 'talk') this.stepTalk(acts); else if (this.mode === 'pages') { if (acts.some(a => ADV.has(a))) void this.nextPage(); } else if (this.mode === 'menu' || this.mode === 'title' || this.mode === 'dead') this.ui.nav(acts);
    this.walkUp(dt); this.flush(); const b = this.battle, talkLine = this.runner?.view(); const heroTalk = this.mode === 'talk' && talkLine?.speaker === '沈雲歸';
    const voiced = this.mode === 'talk' && this.audio.isSpeaking;
    this.mouthTime = voiced ? 0 : Math.max(0, this.mouthTime - dt);
    const speaking = this.mode === 'talk' && !talkLine?.aside && (voiced || this.mouthTime > 0);
    this.dir.gfx.flash *= this.opt.flash; this.dir.frame(this.core, { dt, alpha: this.acc * HZ, clock: this.now, battle: b, lock: this.lock, talking: this.talkNpc, back: this.back, heroTalk, speaking, blockElbow: this.talkNpc === 'zaopo' && !!talkLine?.text.includes('火鉗往前'), heroWalk: !!this.stride, auto: this.opt.autoCam && this.input.device !== 'keys', paused: this.mode !== 'play' && this.mode !== 'dead' });
    this.audio.update(dt, { hour: this.dir.hourOverride ?? timeOfDay(this.now) / 60, rain: this.dir.rain, combat: !!b?.inCombat, boss: !!b?.foes.some(f => f.def?.boss && f.alert && f.state !== 'dead'), indoor: this.dir.view?.indoor ?? this.zone.kind === 'interior', wind: 1, pos: this.dir.heroAt, yaw: this.dir.rig.moveYaw, spots: this.dir.view ? this.dir.sounds(this.talkNpc) : [] }); this.ui.update(dt, this); this.watch(dt);
  }
  private stepPlay(dt: number, acts: Act[]) {
    const b = this.battle!, s = this.core.state; const P: PlayerInput = { mx: 0, mz: 0, run: this.input.run, light: false, heavy: false, dodge: false, guard: this.input.guard, skill: false, drink: false };
    for (const a of acts) switch (a) {
      case 'light': P.light = true; break; case 'heavy': case 'dodge': case 'skill': case 'drink': P[a] = true; break; case 'lock': this.toggleLock(); break; case 'interact': if (this.input.device === 'pad' && b.inCombat) break; this.want = EARLY; this.scan = 0; break; case 'skill1': case 'skill2': case 'skill3': case 'skill4': this.pickSkill(Number(a[5]) - 1); break; case 'bag': this.open('gear'); return; case 'map': this.open('map'); return; case 'journal': this.open('journal'); return; case 'menu': case 'back': this.open('gear'); return; case 'left': case 'right': if (this.input.device !== 'keys') this.cycleSkill(a === 'left' ? -1 : 1); break; default: break;
    }
    if (this.want > 0) { if (this.scan <= 0) this.findTarget(); if (this.target) { this.want = 0; P.dodge = P.light = false; this.interact(); } else this.want -= dt; }
    if (this.mode !== 'play') return; const [mx, mz] = this.dir.rig.move(this.input.mx, this.input.my); P.mx = mx; P.mz = mz; if (this.lock && !b.find(this.lock)) this.lock = null;
    b.space.people = [...this.dir.npcs.values()].filter(k => k.seen).map(k => ({ x: k.x, z: k.z, r: BODY - b.player.radius }));
    this.acc += dt * this.dir.timeScale; let n = 0; while (this.acc >= 1 / HZ && n < 8) { this.dir.capture(b); P.lock = this.lock; b.step(P); this.lock = b.lock; P.light = P.heavy = P.dodge = P.skill = P.drink = false; this.crowd(); this.acc -= 1 / HZ; n++; } if (n === 8) this.acc = 0; if (P.light || P.heavy || P.dodge || P.skill || P.drink) { for (const k of ['light', 'heavy', 'dodge', 'skill', 'drink'] as const) if (P[k]) this.input.press(k); }
    const ev = b.drain(); if (ev.length) { this.dir.events(ev, b); this.audio.battle(ev, b); this.battleEvents(ev); this.ui.battle(ev, this); }
    this.secs += dt; for (;;) { const c = this.core.state.clock, k = secondsBetween(c, c + TIME_STEP); if (this.secs < k) break; this.secs -= k; this.core.dispatch({ type: 'time', m: TIME_STEP, sec: Math.round(k) }); for (const e of this.zone.enemies) if (e.respawn && Math.hypot(e.pos[0] - b.player.x, e.pos[1] - b.player.z) > 26) b.trySpawn(e); }
    if (this.lock) { const t = b.find(this.lock); if (t && Math.hypot(t.x - b.player.x, t.z - b.player.z) > 20) this.lock = null; } if ((this.scan -= dt) <= 0) { this.scan = 0.08; this.findTarget(); } this.barks(dt); if (this.yieldT > 0 && (this.yieldT -= dt) <= 0) this.afterDuel(); void s;
    this.nag -= dt; for (const p of this.zone.portals) if (p.auto && !this.busy && portalGap(p, b.player.x, b.player.z) < p.r) { if (this.barred(p)) { if (this.nag <= 0) { this.nag = 9; this.ui.toast(p.locked!); this.audio.ui('locked'); } } else if (evalCondition(p.when, this.core.state)) { void this.go(p.to[0], p.to[1]); break; } }
    const q = this.busy || b.player.state !== 'free' ? undefined : this.zone.portals.find(k => through(k, b.player.x, b.player.z, mx, mz) && !this.barred(k)); this.push = q ? this.push + dt : 0; if (q && this.push > 0.1) { this.push = 0; this.audio.ui('door'); void this.go(q.to[0], q.to[1]); }
  }
  /** 村民有身體：玩家不能穿過去。走路時會自己繞開（space.glide），這裡管的是站著被人撞上。 */
  private crowd() { const b = this.battle!, p = b.player; for (const n of this.dir.npcs.values()) { if (!n.seen) continue; const dx = p.x - n.x, dz = p.z - n.z, d = Math.hypot(dx, dz), m = BODY; if (d >= m || d < 1e-4) continue; const r = b.space.move(p.x, p.z, dx / d * (m - d), dz / d * (m - d), p.radius); p.x = r.x; p.z = r.z; } }
  private toggleLock() { const b = this.battle!; if (this.lock) { this.lock = null; return; } const c = this.dir.gfx.camera, f = new THREE.Vector3(); c.getWorldDirection(f); let best = 1e9; for (const e of b.foes) { if (e.state === 'dead' || e.state === 'yield') continue; const dx = e.x - b.player.x, dz = e.z - b.player.z, d = Math.hypot(dx, dz); if (d > 17) continue; const a = Math.acos(THREE.MathUtils.clamp((dx * f.x + dz * f.z) / (d || 1) / (Math.hypot(f.x, f.z) || 1), -1, 1)), v = d + a * 6; if (v < best) { best = v; this.lock = e.id; } } if (this.lock) this.audio.ui('lock'); }
  private pickSkill(i: number) { const id = Object.keys(this.data.skills)[i]; if (!id) return; if (!this.core.state.skills[id]) { this.ui.toast('這一式還沒學會', 'warn'); return; } if (this.core.state.activeSkill !== id) { this.core.dispatch({ type: 'set_skill', skill: id }); this.audio.ui('tick'); } }
  cycleSkill(d: number) { const have = Object.keys(this.data.skills).filter(k => this.core.state.skills[k]), i = have.indexOf(this.core.state.activeSkill); if (have.length > 1) { this.core.dispatch({ type: 'set_skill', skill: have[(i + d + have.length) % have.length]! }); this.audio.ui('tick'); } }
  // ---------- 互動 ----------
  private findTarget() {
    const b = this.battle!, p = b.player; if (b.inCombat || p.state !== 'free') { this.target = null; return; } let best: Target | null = null, bs = 1e9; const G = this.dir.view!.space.height, S = this.core.state; const cand = (t: Omit<Target, 'y'>, r: number, bias = 0, y?: number) => { const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz); if (d > r) return; const a = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - p.face), Math.cos(Math.atan2(dx, dz) - p.face))); const v = d + a * 0.45 + bias; if (v < bs) { bs = v; best = { ...t, y: (y ?? G(t.x, t.z)) }; } };
    for (const [id, n] of this.dir.npcs) if (n.seen && n.h.body.root.visible) cand({ kind: 'npc', id, label: this.data.npcs[id]!.name, verb: '交談', x: n.x, z: n.z }, 2.8, -0.4, n.h.body.root.position.y + n.h.body.height + 0.22); for (const q of this.zone.inspects) if (evalCondition(q.when, S)) cand({ kind: 'inspect', id: q.id, label: q.label, verb: q.verb, x: q.pos[0], z: q.pos[1] }, q.r + 0.3, 0.1, G(q.pos[0], q.pos[1]) + 1.25); for (const q of this.zone.pickups) if (this.core.pickupReady(S.zone, q.id)) cand({ kind: 'pickup', id: q.id, label: q.label, verb: '拾取', x: q.pos[0], z: q.pos[1] }, 1.7, -0.6, G(q.pos[0], q.pos[1]) + 0.75); for (const q of this.zone.portals) if (!q.auto && (q.locked || evalCondition(q.when, S))) cand({ kind: 'portal', id: q.id, label: q.label, verb: this.barred(q) ? '察看' : q.verb, x: q.pos[0], z: q.pos[1] }, q.r + 0.2, 0.35, G(q.pos[0], q.pos[1]) + 1.5); this.target = best;
  }
  /** 上鎖的門：沒寫條件就是永遠鎖著，寫了條件則條件成立時打開。 */
  private barred(p: { locked?: string | undefined; when?: Parameters<typeof evalCondition>[0] }) { return !!p.locked && (!p.when || !evalCondition(p.when, this.core.state)); }
  interact() { const t = this.target; if (!t || this.busy || this.mode !== 'play') return; const b = this.battle!; if (t.kind === 'npc') this.talk(this.data.npcs[t.id]!.dialogue ?? t.id, t.id); else if (t.kind === 'inspect') this.talk(this.zone.inspects.find(q => q.id === t.id)!.dialogue, null); else if (t.kind === 'pickup') { b.sync(); this.core.dispatch({ type: 'pickup', zone: this.core.state.zone, id: t.id }); this.audio.ui('pickup'); this.target = null; this.respawnFoes(); } else { const p = this.zone.portals.find(q => q.id === t.id)!; if (this.barred(p)) { this.ui.toast(p.locked!); this.audio.ui('locked'); return; } this.audio.ui('door'); void this.go(p.to[0], p.to[1]); } }
  talk(file: string, npc: string | null) {
    const b = this.battle!, p = b.player; b.sync(); this.input.active = false; this.input.release(); this.mode = 'talk'; this.lock = null; p.vx = p.vz = 0; this.talkNpc = npc && this.dir.npcAt(npc) ? npc : null; const n = this.talkNpc ? this.dir.npcAt(this.talkNpc) : null;
    if (n) { // 隔著兩三公尺就開口，鏡頭框不住兩個人：先走近再說話；櫃檯、矮桌擋著就停在桌前
      const S = this.dir.view!.space, to = S.approach(p.x, p.z, n.x, n.z, 1.5, p.radius), h = this.dir.hero.head(new THREE.Vector3()), q = n.h.head(new THREE.Vector3()); h.x += to.x - p.x; h.z += to.z - p.z; h.y += S.height(to.x, to.z) - S.height(p.x, p.z);
      this.core.dispatch({ type: 'sync', pos: [to.x, to.z], face: Math.atan2(n.x - to.x, n.z - to.z) }); p.face = this.core.state.face; this.stride = to; this.dir.rig.startTalk(h, q, S, this.zone.kind === 'interior' ? this.zone.bounds : null);
    }
    this.runner = new DialogueRunner(this.core, file, npc); this.back = true; this.ui.hud(false); this.runner.start(); this.showLine();
  }
  /** 對話中主角走到定位；戰鬥模擬停著，由這裡推。 */
  private walkUp(dt: number) { const s = this.stride, b = this.battle; if (!s || !b) return; const p = b.player, dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz), v = 2.4; if (d <= v * dt || this.mode !== 'talk') { p.x = s.x; p.z = s.z; p.vx = p.vz = 0; this.stride = null; } else { p.vx = dx / d * v; p.vz = dz / d * v; p.x += p.vx * dt; p.z += p.vz * dt; } this.dir.capture(b); }
  /** 對話的人還背對著（節點標了 back 的開頭旁白）；開口之後就一直面對著。 */ private back = false;
  // 配音尚未載入、關閉或無聲時按字數估計動口時間。語音開始後跟隨播畢，字幕仍等玩家翻頁。
  private mouthTime = 0;
  private showLine() { const r = this.runner!, v = r.view(); if (!v) { this.endTalk(); return; } if (!v.aside) this.back = false; const who = v.speaker === '—' ? null : (v.speaker ?? (r.npc ? this.data.npcs[r.npc]!.name : null)); if (this.dir.rig.talk) this.dir.rig.talk.speaker = who === '沈雲歸' ? 'a' : 'b'; this.lineT = performance.now();
    // aside 只表示背對玩家的旁白，面對玩家的整句括號動作也不動口。
    this.mouthTime = who && !v.aside && !/^（[^）]*）$/.test(v.text) ? v.text.replace(/[，。？！、…\s]/g, '').length * .22 : 0;
    this.ui.say(who, v.text, v.options, v.last && !v.options.length, (i: number) => this.choose(i), () => this.advance()); this.audio.voice(who ? r.npc : null, v.text);
    if (v.cue) this.audio.dialogue(v.cue);
   }
  private stepTalk(acts: Act[]) { for (const a of acts) { if (this.mode !== 'talk') return; if (a === 'up' || a === 'down') { this.ui.pick(a === 'up' ? -1 : 1); this.audio.ui('tick'); } else if (a === 'left' || a === 'right') this.ui.across(a === 'left' ? -1 : 1); else if (/^skill[1-4]$/.test(a)) this.ui.choose(Number(a[5]) - 1); else if (a === 'interact' || a === 'dodge' || a === 'light') this.ui.confirm(); } }
  advance() { if (this.mode !== 'talk' || !this.runner || performance.now() - this.lineT < 120) return; this.audio.ui('page'); this.runner.advance(); this.showLine(); }
  private choose(i: number) { this.audio.ui('choose'); this.runner!.choose(i); this.showLine(); }
  private endTalk() { this.audio.stopVoice(); this.runner = null; this.talkNpc = null; this.dir.rig.talk = null; this.dir.rig.mode = 'follow'; this.ui.say(null, null); this.input.take(); if (this.mode === 'talk') { this.mode = 'play'; this.input.active = true; this.ui.hud(true); } this.respawnFoes(); this.flush(); const q = this.afterTalk; this.afterTalk = []; for (const f of q) f(); }
  /** 條件改變後出現的對手（比試、石敢、守劍人）從本人站的地方接手；條件不再成立的退場。 */
  private respawnFoes() { const b = this.battle; if (!b) return; this.dir.leave(b.retire()); for (const e of this.zone.enemies) { if (!e.when) continue; const n = this.dir.npcs.get(e.kind), was = b.foes.some(f => f.id === e.id), a = b.trySpawn(e); if (a && !was) { const at = n?.seen ? n : null; if (at) { a.x = at.x; a.z = at.z; a.face = at.face; } a.brain.rest = b.frame + 70; if (evalCondition({ or: [{ var: 'global.gu_duel', value: true }, { var: 'global.shigan_fight', value: true }, { var: 'global.boss_active', value: true }] }, this.core.state)) { a.alert = true; this.lock = a.id; } } } }
  private afterDuel() { const b = this.battle!; const f = b.foes.find(x => x.state === 'yield'); if (!f || b.foes.some(x => x.alert && x.state !== 'dead' && x.state !== 'yield')) { if (f) this.yieldT = 0.5; return; } b.foes = b.foes.filter(x => x !== f); this.lock = null; const n = this.dir.npcs.get(f.kind); if (n) { n.seen = false; } this.talkFoe(f.kind, f.x, f.z); }
  /** 交手之後的對話在原地進行。 */
  private talkFoe(kind: string, _x: number, _z: number) { this.dir.frame(this.core, { dt: 0.016, alpha: 0, clock: this.now, battle: this.battle, lock: null, talking: null, heroTalk: false, auto: false, paused: true }); this.talk(this.data.npcs[kind]?.dialogue ?? kind, kind); }
  private battleEvents(ev: ReturnType<Battle['drain']>) { for (const e of ev) { if (e.type === 'yield' || e.type === 'duel_lost') this.yieldT = 1.7; else if (e.type === 'player_down') this.down(); else if (e.type === 'death' && e.kind === 'lu') { this.save(0); this.yieldT = 0; const talk = () => { if (this.core.state.zone !== 'arena') return; if (this.mode === 'play') this.talk('lu', 'lu'); else if (this.mode === 'menu') setTimeout(talk, 400); /* 剛好開著行囊：收起來再說 */ }; setTimeout(talk, 4200); } } }
  private down() { this.mode = 'dead'; this.input.active = false; this.input.release(); this.lock = null; this.ui.hud(false); setTimeout(() => this.ui.death(this), 1500); }
  async revive() { const k = this.zone.kind, z = this.core.state.zone; const [to, sp] = k === 'arena' ? ['arena', 'gate'] : k === 'trail' ? (this.battle!.player.z < -30 ? ['trail', 'camp'] : ['trail', 'village']) : k === 'mason' ? ['mason', 'hearth'] : ['village', 'inn1']; void z; this.mode = 'fade'; await this.ui.fade(1); this.core.dispatch({ type: 'revive', zone: to!, spawn: sp! }); await this.build(); this.resume(); this.save(0); void this.ui.fade(0); }
  // ---------- 信號 ----------
  private flush() {
    if (!this.sig.length) return; const list = this.sig; this.sig = []; for (const s of list) { this.ui.signal(s, this); if (s.type === 'level') this.audio.ui('level'); else if (s.type === 'quest') this.audio.ui('quest'); else if (s.type === 'learn') this.audio.ui('learn'); else if (s.type === 'item' && s.count > 0) this.audio.ui('item');
      if (s.type === 'teleport' && !this.busy && this.mode === 'talk') this.afterTalk.push(() => void this.go(s.zone, s.spawn, undefined, true)); if (s.type === 'signal') this.stage(s.name, s.arg); }
  }
  private stage(name: string, arg?: string) { if (name === 'shop') this.afterTalk.push(() => this.open('shop', arg)); else if (name === 'refine') this.afterTalk.push(() => this.open('refine')); else if (name === 'journal') this.afterTalk.push(() => this.open('journal')); else if (name === 'tutorial') this.afterTalk.push(() => this.teach(arg ?? '')); else if (name === 'ending') this.afterTalk.push(() => this.finish(arg!)); else if (name === 'cutscene' && arg === 'sleep') { this.secs = 0; this.afterTalk.push(() => void this.sleep()); } }
  private async sleep() { this.mode = 'fade'; this.input.active = false; this.ui.hud(false); await this.ui.fade(1); this.ui.page(`第${han(dayOf(this.core.state.clock))}日　${shichen(this.core.state.clock)}`, false, true); await wait(1500); this.ui.page(null); await this.build(); this.resume(); this.save(0); await this.ui.fade(0); }
  open(tab: string, arg?: string) { if (this.mode !== 'play') return; this.battle?.sync(); this.mode = 'menu'; this.input.active = false; this.input.release(); this.ui.hud(false); this.ui.open(tab, this, arg); this.audio.ui('open'); }
  close() { this.ui.closeAll(); if (!this.started || !this.battle) { this.mode = 'title'; return; } this.audio.ui('close'); this.respawnFoes(); this.resume(); this.battle.assist = this.opt.easy ? 0.7 : 1; }
  teach(k: string) { if (this.tut.has(k)) return; this.tut.add(k); this.ui.teach(k, this); }
  // ---------- 村民閒話 ----------
  private barks(dt: number) { const b = this.bark; b.next -= dt; if (b.next > 0 || this.battle!.inCombat) return; let best = '', bd = 5.2; for (const [id, n] of this.dir.npcs) { if (!n.seen || id === b.id) continue; const d = Math.hypot(n.x - this.dir.heroAt.x, n.z - this.dir.heroAt.z); if (d > 1.6 && d < bd) { bd = d; best = id; } } b.next = 1.2; if (!best) return; const list = this.data.npcs[best]!.barks.filter(q => evalCondition(q.when, this.core.state)); if (!list.length) return; b.id = best; b.next = 13; const line = (list.find(q => q.must) ?? list[Math.floor(Math.random() * Math.min(3, list.length))]!).text; this.ui.bark(best, line); this.audio.voice(best, line, true); }
  private surfaceAt(s: string) { const p = this.dir.heroAt; if (this.zone.kind === 'village') { if (Math.abs(p.y) > 0.02 && p.z > 10 && p.z < 25 && this.dir.view!.space.height(p.x, p.z) > 0.1 && Math.abs(p.x) < 6) return 'wood'; } return s; }
  setOption<K extends keyof Options>(k: K, v: Options[K]) { this.opt[k] = v; writeOptions(this.opt); if (k === 'tier') this.applyTier(); this.audio.volumes(this.opt); if (k === 'bigText') document.documentElement.classList.toggle('big', !!v); }
  applyTier() { const t = this.opt.tier === 'auto' ? this.guess : this.opt.tier; if (this.dir.gfx.tier !== t) this.dir.gfx.setTier(t); }
  guess: 'low' | 'mid' | 'high' = 'high';
  /** 自動畫質：連續數秒低於門檻就降一檔；只降不升，避免來回跳。 */
  private watch(dt: number) { if (this.opt.tier !== 'auto' || this.mode !== 'play' || document.hidden || this.stick < 0) return; const p = this.perf; p.t += dt; p.n++; if (p.t < 2.5) return; const fps = p.n / p.t; p.t = p.n = 0; p.low = fps < (this.guess === 'high' ? 42 : 27) ? p.low + 1 : 0; if (p.low >= 3 && this.guess !== 'low') { p.low = 0; this.guess = this.guess === 'high' ? 'mid' : 'low'; this.applyTier(); this.ui.toast('畫質已自動調低，可在設定改回'); } }
  /** 自動化測試固定畫質用。 */
  freezeTier() { this.stick = -1; }
  deleteSlot(i: number) { clearSlot(i); }
  peek(i: number) { return readSlot(i); }
  /** 最近一次存檔的欄位。 */
  latest(): number { let b = 0, t = -1; for (let i = 0; i < 4; i++) { const s = readSlot(i); if (s && s.meta.savedAt > t) { t = s.meta.savedAt; b = i; } } return b; }
}
const ADV = new Set<Act>(['interact', 'dodge', 'light', 'back']);
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const N = '零一二三四五六七八九十';
export const han = (n: number): string => (n <= 10 ? N[n]! : n < 20 ? '十' + N[n - 10]! : N[Math.floor(n / 10)]! + '十' + (n % 10 ? N[n % 10] : ''));
void HZ;
