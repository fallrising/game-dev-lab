// 導演：把核心狀態與戰鬥模擬映成畫面。只讀狀態；位置在兩個模擬幀之間內插。
import * as THREE from 'three';
import { nearestLog } from './drape.ts';
import type { Figure, GameData } from '../data/schema.ts';
import { type Beat, BEATS, gradeOf } from '../feel.ts';
import type { Actor, Battle, BattleEvent } from '../sim/battle.ts';
import { rainAmount, timeOfDay } from '../sim/clock.ts';
import type { GameCore } from '../sim/core.ts';
import { evalCondition } from '../sim/dsl.ts';
import { npcPose, placeRef, type NpcPose } from '../sim/schedule.ts';
import { actAt, Beast, type CharLib, Human, loadChars } from './actors.ts';
import type { Assets } from './assets.ts';
import { Body } from './body.ts';
import { Rig } from './camera.ts';
import { Critters } from './critters.ts';
import { workSound } from '../workSounds.ts';
import { WaterYoke } from './water.ts';
import type { Spot } from '../audio.ts';
import type { Doll } from './doll.ts';
import type { Gfx } from './gfx.ts';
import { pickupMesh } from './pickups.ts';
import { SIDE_CUT, seeUpdate, wallCut } from './see.ts';
import { U } from './shared.ts';
import { COLD_C, GOLD, INK, RED, SPARK, Vfx, WIND_C } from './vfx.ts';
import type { Lamp } from './arch.ts';
import { LampPool, type Lib, loadLib, ZoneView } from './zoneview.ts';

export interface FrameInput { dt: number; alpha: number; clock: number; battle: Battle | null; lock: string | null; talking: string | null; /** 對話的人還沒轉過身來 */ back?: boolean; heroTalk: boolean; speaking?: boolean; blockElbow?: boolean; auto: boolean; paused: boolean; heroAct?: string | null; /** 停著模擬、但主角正走向定位 */ heroWalk?: boolean }
interface NpcView { h: Human; x: number; z: number; face: number; vx: number; vz: number; pose: NpcPose | null; seen: boolean; /** 站在鏡頭與主角之間時變淡的程度 */ veil: number; aside?: number }
type FoeView = { h: Human | Beast | null; fade: number; dead: number; /** 退場：最後站的地方 */ leave?: Actor; /** 近身互讓時模型往外挪的量 */ px: number; pz: number };
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const SWORD_BY_FOE: Record<string, string> = { gu: 'gu', lu: 'lu' };
export const FOE_MODEL: Record<string, 'human' | 'beast' | 'none'> = { wolf: 'beast', boar: 'beast', blade: 'human', archer: 'human', wraith: 'human', gu: 'human', shigan: 'human', lu: 'human', dummy: 'none' };
const PIV = new THREE.Vector3(), BODY = ['head', 'spine_03', 'pelvis'];
const TRAILS: Record<string, [readonly [number, number, number], number]> = { slash: [[0.80, 0.86, 0.88], 0.85], slash_big: [[0.92, 0.93, 0.90], 1], thrust: [[0.85, 0.9, 0.92], 0.8], wind: [[0.62, 0.95, 0.80], 1], water: [[0.55, 0.85, 1.0], 1], fire: [[1.0, 0.55, 0.2], 1], thunder: [[0.75, 0.85, 1.0], 1], slash_cold: [[0.70, 1.0, 1.15], 1], slash_boss: [[0.80, 1.1, 1.25], 1.1], mist_blade: [[0.70, 1.0, 1.15], 1] };
/** 四種劍意命中時的顏色。燎原每半秒燒一下，不另畫刀痕。 */
const SKILL_C: Record<string, readonly [number, number, number]> = { wind: WIND_C, water: COLD_C, thunder: [0.72, 0.80, 1.0] };
/** 進場景前要備妥的村民：一進來就看得到、又沒幾個人的地方，不能讓人憑空冒出來。其餘在背景補齊，敵人由區域資料推得。 */
export const CAST: Record<string, string[]> = { mason: ['zaopo', 'shitou'] };
export class Director {
  /** 對話時補在說話者斜前方的一盞柔光，讓五官有明暗。 */ private key: Lamp = { x: 0, y: 0, z: 0, c: '#ffebd9', i: 1.72, r: 2.6, night: false, pri: 9 };
  rig: Rig; view: ZoneView | null = null; lib!: Lib; chars!: CharLib; vfx!: Vfx; lamps!: LampPool; hero!: Human; private heroSkin = ''; npcs = new Map<string, NpcView>(); foes = new Map<string, FoeView>(); private views = new Map<string, ZoneView>(); private pick = new Map<string, THREE.Object3D>(); private cr: Critters | null = null; private prev = new Map<string, [number, number, number]>(); private heroPos = new THREE.Vector3(); private heroVel = new THREE.Vector3(); private wind = 1; private gust = 0; rain = 0; hourOverride: number | null = null; private pickKey = ''; private loading = new Set<string>(); private gearKey = ''; private inFightT = 0; private stepDelay = 0; onStep: ((surface: string, run: boolean) => void) | null = null; private slow = 1; private slowT = 0; private dummyT = new Map<THREE.Mesh, number>(); quiet = false; shotHour = false; private tmp = new THREE.Vector3(); showHero = true; doll: Doll | null = null; dollOn = false;
  constructor(public gfx: Gfx, public assets: Assets, public data: GameData) { this.rig = new Rig(gfx.camera); }
  async load(first: string[], progress: (k: number) => void) {
    let n = 0; const tick = <T>(p: Promise<T>) => p.then(v => { progress(++n / 3); return v; }); const [lib, chars] = await Promise.all([tick(loadLib(this.assets, this.gfx)), tick(loadChars(this.assets, first))]); this.lib = lib; this.chars = chars; this.lamps = new LampPool(this.gfx.scene, this.gfx); this.vfx = new Vfx(chars.held); this.gfx.scene.add(this.vfx.group); progress(1);
  }
  async ensure(ids: string[]) { await Promise.all(ids.map(i => this.chars.get(i))); }
  /** 載入畫面還蓋著時呼叫：每種特效、對話的景深、裝備欄的紙娃娃各先畫一次。著色器第一次用到才編，留到出劍或開口的那一刻，畫面就會頓一下。up 是標題淡入，本來就要等的那一秒多正好給背景去編。 */
  async warm(core: GameCore, up: Promise<unknown>) {
    const g = this.gfx, D = this.doll!; this.vfx.warm(this.hero.body); D.sync(core, this.chars); D.scene.environment = g.scene.environment; g.compile(); g.compile(D); await up;
    g.dof = 1; g.render(); g.dof = 0; D.render(0); D.forget(); this.vfx.clear();
  }
  private want(id: string) { if (this.chars.have(id) || this.loading.has(id)) return; this.loading.add(id); void this.chars.get(id).catch(() => undefined).finally(() => this.loading.delete(id)); }
  // ---------- 場景 ----------
  enter(zone: string) {
    if (this.view?.id === zone) { this.reset(); return; } if (this.view) this.view.group.visible = false; let v = this.views.get(zone); if (!v) { v = new ZoneView(zone, this.data.zones[zone]!, this.lib, this.gfx); this.gfx.scene.add(v.group); this.views.set(zone, v); if (this.views.size > 4) for (const [k, o] of this.views) if (k !== zone && k !== 'village' && o !== this.view) { o.dispose(); this.views.delete(k); break; } }
    this.fresh = true; this.view = v; this.rig.veils = v.cloths; v.group.visible = true; this.vfx.ground = v.space.height; this.reset(); this.cr?.dispose(); this.cr = v.indoor ? null : new Critters(this.chars, v, this.want.bind(this)); if (this.cr) v.group.add(this.cr.group);
  }
  private heroY = 0; /** 剛換場景：第一格把人和敵人都擺好之後，趁黑幕還在先編著色器。 */ private fresh = false;
  private reset() { this.hushT = this.gfx.hush = 0; for (const f of this.foes.values()) f.h?.dispose(); this.foes.clear(); this.vfx.clear(); this.rush.on = this.rush.done = false; this.prev.clear(); for (const o of this.pick.values()) o.removeFromParent(); this.pick.clear(); this.pickKey = ''; for (const n of this.npcs.values()) { n.seen = false; n.h.body.root.visible = false; } this.rig.cut(); this.hero?.body.teleport(); this.heroVel.set(0, 0, 0); }
  // ---------- 主角外觀 ----------
  async dress(core: GameCore) {
    const e = core.state.equipment, skin = e.body === 'mianpao' ? 'hero_mianpao' : e.body === 'xuanyi' ? 'hero_xuanyi' : 'hero', key = JSON.stringify(e); if (key === this.gearKey) return; this.gearKey = key; const need = [skin, ...(e.back === 'suoyi' ? ['gear_suoyi'] : []), ...(e.head === 'douli' ? ['gear_douli'] : [])]; await this.ensure(need); if (key !== this.gearKey) return;
    if (this.heroSkin !== skin) { this.vfx.ghosts.clear(); this.hero?.dispose(); this.hero = new Human(this.chars, skin, this.chars.have(skin)!); this.heroSkin = skin; this.gfx.scene.add(this.hero.body.root); } dressHuman(this.hero, this.chars, e);
  }
  // ---------- 每幀 ----------
  capture(b: Battle) { const put = (a: Actor) => { const p = this.prev.get(a.id); if (p) { p[0] = a.x; p[1] = a.z; p[2] = a.face; } else this.prev.set(a.id, [a.x, a.z, a.face]); }; put(b.player); for (const f of b.foes) put(f); }
  private lerp(a: Actor, k: number): [number, number, number] { const p = this.prev.get(a.id); if (!p || Math.hypot(p[0] - a.x, p[1] - a.z) > 2.2) return [a.x, a.z, a.face]; return [p[0] + (a.x - p[0]) * k, p[1] + (a.z - p[1]) * k, p[2] + angDiff(p[2], a.face) * k]; }
  /** 命中時的短暫慢放倍率，由主迴圈套在模擬時間上。 */
  get timeScale() { return this.slow; }
  /** 正在放慢的時候，較輕的那一次不會把較重的截短。 */
  slowmo(k: number, s: number) { if (this.slowT > s && this.slow <= k) return; this.slow = k; this.slowT = s; }
  /** 一擊的份量：震動、收緊、慢放、收暗。(nx, nz) 是力道的方向。 */
  private weigh(q: Beat, nx = 0, nz = 0) { if (q.shake) this.rig.shake(q.shake, nx, nz); if (q.zoom) this.rig.punch(q.zoom, q.near, q.hold); if (q.slow) this.slowmo(...q.slow); if (q.hush && (this.hushT <= 0 || q.hush >= this.hushK)) { this.hushK = q.hush; this.hushT = Math.max(0.12, q.hold ?? 0); } }
  private hushK = 0; private hushT = 0;
  frame(core: GameCore, o: FrameInput) {
    const v = this.view!, s = core.state, dt = o.dt, zone = this.data.zones[v.id]!, G = v.space.height, hour = this.hourOverride ?? timeOfDay(o.clock) / 60; this.rain = this.hourOverride === null ? rainAmount(o.clock) : 0; if (this.slowT > 0 && (this.slowT -= dt) <= 0) this.slow = 1;
    Body.robes = 0; Body.robeMax = { high: 6, mid: 3, low: 0 }[this.gfx.tier]; U.uTime.value += dt; const t = U.uTime.value; this.gust += dt * (0.25 + 0.2 * Math.sin(t * 0.13)); this.wind = 0.75 + 0.35 * Math.sin(this.gust) + 0.25 * Math.sin(this.gust * 2.7 + 1) + this.rain * 0.7; const wk = v.indoor ? 0.05 : zone.kind === 'arena' ? this.wind * 1.35 : this.wind; U.uWind.value.set(0.8, 0.6, Math.max(0.05, wk), t); U.uBlow.value += dt * Math.max(0.05, wk); U.uWet.value += ((v.indoor ? 0 : Math.min(1, this.rain * 1.3)) - U.uWet.value) * Math.min(1, dt * 0.25 + (this.rig['snap'] ? 1 : 0)); this.gfx.sky.set(hour, v.indoor ? this.rain * 0.8 : this.rain, this.clear ? { ...v.look, mist: (v.look.mist ?? 1) * 0.12, far: (v.look.far ?? 1) * 0.55, hills: this.peaks || (v.look.hills ?? 1) } : v.look);
    // 主角
    const b = o.battle; let hx = s.pos[0], hz = s.pos[1], hf = s.face; if (b) { [hx, hz, hf] = this.lerp(b.player, o.alpha); } const gy = G(hx, hz), hy = (this.heroY = this.rig['snap'] || Math.abs(gy - this.heroY) > 0.7 ? gy : this.heroY + (gy - this.heroY) * (1 - Math.exp(-dt * 20))); /* 上下台階是抬腳，不是瞬間跳一截 */ this.heroPos.set(hx, hy, hz); this.heroVel.set(b?.player.vx ?? 0, 0, b?.player.vz ?? 0); const fight = !!b?.inCombat; this.inFightT = fight || b?.player.state === 'attack' || b?.player.state === 'guard' ? 2.6 : Math.max(0, this.inFightT - dt);
    nearestLog(v.layout.props, G, hx, hz, this.hero.body.cm.log.value);
    const H = this.hero; H.body.root.visible = this.showHero; H.body.cm.hit.value.w = Math.max(0, H.body.cm.hit.value.w - dt * 6); if (this.showHero) { const d = { x: hx, y: hy, z: hz, face: hf, vx: this.heroVel.x, vz: this.heroVel.z }; const lk = o.talking ? this.npcs.get(o.talking) : null; H.body.look = lk ? lk.h.head(new THREE.Vector3()) : o.lock && b?.find(o.lock) ? this.at(o.lock, 0.75, new THREE.Vector3()) : null; H.talking = o.heroTalk && o.speaking !== false; if (b && !o.paused) H.fight(b.player, d, dt * this.slow, G, this.inFightT > 0); else H.live(o.heroWalk ? d : { ...d, vx: 0, vz: 0 }, o.heroAct ?? 'idle', dt, G); this.footsteps(d, b?.player.state === 'free' && !o.paused, dt, zone.surface); }
    { const r = U.uRim.value, k = v.indoor ? 0 : U.uLamp.value * (this.inFightT > 0 ? 1 : 0.3); r.w += (k - r.w) * Math.min(1, dt * 3); } // 夜裡的月光輪廓：交手時加重
    U.uHero.value.copy(this.heroPos); if (this.rig.mode === 'shot') U.uHero.value.y = -100; /* 固定機位不替主角挖開枝葉 */ this.drawCast(dt, G);
    if (!b) U.uSee.value.w = 0; const cut = !!this.rig['snap']; if (b) this.drawFoes(b, o, dt * (o.paused ? 0.0001 : this.slow), G); this.drawNpcs(core, this.hourOverride === null ? o : { ...o, clock: Math.floor(o.clock / 1440) * 1440 + this.hourOverride * 60 }, dt, G, v); this.drawPickups(core, v); this.cr?.update(dt, this.heroPos, hour, this.rain, this.gfx.camera);
    // 劍光
    if (b && this.showHero) { this.trailOf('player', b.player, H); this.rushOf(b.player, H, hx, hy, hz, hf); for (const f of b.foes) { const q = this.foes.get(f.id); if (q?.h instanceof Human) this.trailOf(f.id, f, q.h); } this.vfx.projectiles(b.projectiles, o.paused ? 0 : o.alpha); this.vfx.hazards(b.hazards, dt * (o.paused ? 0.2 : this.slow)); } this.vfx.seal(this.data.zones[core.state.zone]?.seal ?? null, !!b?.sealed, this.heroPos, dt); v.fog(p => !evalCondition(p.when, s), dt, !!this.rig['snap']); v.sync(c => evalCondition(c, s), dt, !!this.rig['snap']); this.vfx.update(dt * (o.paused ? 0.2 : this.slow));
    for (const m of v.dummies) { const k = this.dummyT.get(m) ?? 9; if (k < 2) { this.dummyT.set(m, k + dt); m.rotation.z = Math.sin(k * 26) * 0.09 * Math.exp(-k * 4.5); m.rotation.x = Math.cos(k * 21) * 0.05 * Math.exp(-k * 4.5); } }
    if (this.rig.mode === 'talk' && this.rig.talk && o.talking) for (const [v, id] of [[this.rig.talk.a, 'player'], [this.rig.talk.b, o.talking]] as const) { const d = this.headOf(id)?.sub(v), l = d?.length() ?? 0; if (d && l > 0.06) v.addScaledVector(d, (1 - 0.06 / l) * (1 - Math.exp(-dt * 6))); } /* 開口時會直起身、轉過來：對話鏡頭跟著頭走，六公分以內的晃動不理 */
    const lock = o.lock && b?.find(o.lock) ? this.at(o.lock, 0, new THREE.Vector3()) : null; this.rig.update(dt, this.heroPos, this.heroVel, { lock, space: v.space, ground: G, zone, fight, auto: o.auto, height: H.body.height }); const c = this.gfx.camera, follow = this.rig.mode === 'follow'; if (follow) { const near = c.position.distanceTo(this.tmp.copy(this.heroPos).setY(hy + 1.3)); H.body.root.visible = this.showHero && near > 0.45; H.body.cm.dis.value = near < 1.3 ? -3 : 0; } else H.body.cm.dis.value = 0;
    // 擋在鏡頭與主角之間的道具淡出；室內鏡頭退到牆外時，那面牆讓開
    U.uSeeK.value = follow ? 1 : 0; if (follow) seeUpdate(v.see, c.position, this.heroPos, cut ? 1 : dt);
    // 淡去砌石下方的土埂時，仍要看得到腳下的土面。
    if (v.pit) v.pit.visible = follow && (c.position.y < G(c.position.x, c.position.z) - 0.02 ||
      (zone.kind === 'mason' && U.uSeeB.value.some((b, i) => i < U.uSeeN.value && b.z > 2.5 && b.w > 0.01)));
    v.flora.veil(c.position, this.heroPos, cut ? 1 : dt, follow);
    if (v.indoor) {
      const [x0, z0, x1, z1] = zone.bounds, e = c.position, q = U.uCut.value;
      const g = (over: number, last: number) => follow ? wallCut(over, cut ? 0 : last, cut ? 1 : dt) : 0;
      U.uRoom.value.set(x0 - SIDE_CUT, z0 - 0.05, x1 + SIDE_CUT, z1 + 0.05);
      q.set(g(x0 - e.x, q.x), g(z0 - e.z, q.y), g(e.x - x1, q.z), g(e.z - z1, q.w));
    }
    { const T = this.rig.mode === 'talk' ? this.rig.face : null; if (T) this.gfx.focus = c.position.distanceTo(T); this.gfx.dof += ((T ? 1 : 0) - this.gfx.dof) * Math.min(1, dt * 5); }
    const foc = this.rig.mode === 'follow' || this.rig.mode === 'talk' ? this.heroPos : c.getWorldDirection(new THREE.Vector3()).setY(0).normalize().multiplyScalar(11).add(c.position); if (foc !== this.heroPos) foc.y = G(foc.x, foc.z); // 過場鏡頭離主角很遠：草木跟著鏡頭長，不跟主角
    v.update(c, foc, this.rain, dt); { const T = this.rig.mode === 'talk' ? this.rig.face : null; if (T) { const f = T, e = this.tmp.copy(c.position).sub(f).setY(0).normalize(); this.key.x = f.x + e.x * 0.85 + e.z * 0.96 * this.rig.talkSide; this.key.z = f.z + e.z * 0.85 - e.x * 0.96 * this.rig.talkSide; this.key.y = f.y + 0.52; } this.lamps.update(T ? [...v.lamps, this.key] : this.vfx.fires.length ? [...v.lamps, ...this.vfx.fires] : v.lamps, c.position, this.heroPos, dt); } this.gfx.hurt = Math.max(0, this.gfx.hurt - dt * 1.6); this.gfx.flash = Math.max(0, this.gfx.flash - dt * 4.5); /* 交手時四周略暗，決勝的那一刻再收緊；收得快、放得慢 */ { const G_ = this.gfx, k = (this.hushT -= dt) > 0 ? this.hushK : fight ? 0.16 : 0; G_.hush += (k - G_.hush) * (1 - Math.exp(-dt * (k > G_.hush ? 14 : 3.5))); }
    if (this.fresh) { this.fresh = false; this.gfx.compile(); }
  }
  private footsteps(d: { x: number; z: number; vx: number; vz: number }, on: boolean, dt: number, surface: string) { const sp = Math.hypot(d.vx, d.vz);
    // 鞋聲與落塵跟著同一隻腳著地。急轉向時避免重複觸發。
    this.stepDelay = Math.max(0, this.stepDelay - dt);
    if (on && sp >= 0.5 && this.hero.gait.landed && !this.stepDelay) {
      this.stepDelay = 0.12;
      const run = sp > 2.6; this.onStep?.(surface, run); if (run && U.uWet.value < 0.4 && !this.view!.indoor) this.vfx.dust(d.x - d.vx * 0.05, d.z - d.vz * 0.05, 2, 0.4, 0.26); else if (U.uWet.value >= 0.4) for (let i = 0; i < 4; i++) { const a = Math.random() * 6.28; this.vfx.parts.emit(4, d.x, this.view!.space.height(d.x, d.z) + 0.04, d.z, Math.cos(a) * 0.9, 1.3, Math.sin(a) * 0.9, 0.3, 0.05, [0.7, 0.8, 0.85], 0.7, 9); } } }
  /** 流光的劍鋒始終在前，每走一段路留一個淡影。 */
  private rushOf(a: Actor, h: Human, x: number, y: number, z: number, face: number) {
    const on = a.state === 'attack' && a.move?.vfx === 'wind', fx = Math.sin(face), fz = Math.cos(face), R = this.rush; if (!on && !R.on) { R.done = false; return; } if (R.done) return;
    if (!R.on) { R.on = true; R.next = 0.45; /* 人離開原位才留影，免得疊在自己身上 */ R.x = x; R.z = z; } const d = Math.hypot(x - R.x, z - R.z); this.vfx.dash(x, y, z, fx, fz); if (d >= R.next) { R.next = d + 1.5; this.vfx.ghosts.snap(h.body, WIND_C, 0.38, 0.18 + d * 0.014); }
    if (!on || a.t > a.startup + a.move!.active) { R.on = false; R.done = on; this.vfx.arrive(x, z, fx, fz); }
  }
  private rush = { on: false, done: false, next: 0, x: 0, z: 0 };
  private trailOf(id: string, a: Actor, h: Human) { const m = a.move, on = a.state === 'attack' && !!m && a.t > a.startup - 3 && a.t <= a.startup + m.active + 2; const key = m?.vfx ?? 'slash', tr = TRAILS[key] ?? TRAILS.slash!; if (!on && !this.vfx.trails.has(id)) return; if (h.sword || h.bladeLen) this.vfx.trail(id, h.swordBase, h.swordTip, PIV.copy(h.body.root.position).setY(h.body.root.position.y + 1.15), on && !['kick', 'bow', 'cast_ground'].includes(m!.anim), tr[0], tr[1], id === 'player' ? a.face : undefined); }
  // ---------- 敵人 ----------
  private makeFoe(a: Actor): FoeView | null {
    const kind = FOE_MODEL[a.kind], model = a.kind; if (kind === 'none' || !kind) return { h: null, fade: 1, dead: 0, px: 0, pz: 0 }; const g = this.chars.have(model); if (!g) { this.want(model); return null; } let h: Human | Beast; if (kind === 'beast') h = new Beast(this.chars, model, g, this.gfx.tier === 'high' ? 14 : this.gfx.tier === 'mid' ? 9 : 5); else { h = new Human(this.chars, model, g); armFoe(h, a.kind, SWORD_BY_FOE[a.kind]); } this.gfx.scene.add(h.body.root); return { h, fade: 0, dead: 0, px: 0, pz: 0 };
  }
  /** 退場的敵人在原地淡去，不憑空消失。 */
  leave(list: Actor[]) { for (const a of list) { const q = this.foes.get(a.id); if (q?.h?.body.root.visible) q.leave = a; } }
  private drawFoes(b: Battle, o: FrameInput, dt: number, G: (x: number, z: number) => number) {
    { const f = (o.lock && b.find(o.lock)) || b.foes.filter(q => q.alert && q.kind !== 'dummy').sort((p, q) => Math.hypot(p.x - this.heroPos.x, p.z - this.heroPos.z) - Math.hypot(q.x - this.heroPos.x, q.z - this.heroPos.z))[0], u = U.uSee.value, near = f && Math.hypot(f.x - this.heroPos.x, f.z - this.heroPos.z) < 11; if (near) { if (u.w < 0.02) u.set(f.x, G(f.x, f.z) + 1.05, f.z, u.w); u.x += (f.x - u.x) * Math.min(1, dt * 12); u.y = G(f.x, f.z) + 1.05; u.z += (f.z - u.z) * Math.min(1, dt * 12); } u.w += ((near ? 1 : 0) - u.w) * Math.min(1, dt * 5); }
    { let i = 0; for (const f of b.foes) if (i < 6 && f.alert && f.kind !== 'dummy' && Math.hypot(f.x - this.heroPos.x, f.z - this.heroPos.z) < 14) { const u = U.uFoes.value[i++]!; if (Math.hypot(u.x - f.x, u.z - f.z) > 2) u.w = 0; u.set(f.x, 0, f.z, Math.min(1, u.w + dt * 2)); } for (; i < 6; i++) { const u = U.uFoes.value[i]!; u.w = Math.max(0, u.w - dt * 0.8); } } // 交手的地方草伏低，看得見對手的腳
    const seen = new Set<string>(); for (const a of b.foes) {
      seen.add(a.id); let q = this.foes.get(a.id); if (!q) { const n = this.makeFoe(a); if (!n) continue; q = n; this.foes.set(a.id, q); } if (!q.h) continue; const [x, z, f] = this.lerp(a, o.alpha), y = G(x, z), dist = Math.hypot(x - this.heroPos.x, z - this.heroPos.z), h = q.h; h.body.root.visible = dist < 52; if (!h.body.root.visible) continue; if (h instanceof Human) { h.body.setLod(dist > this.gfx.spec.lod * 0.7); h.body.look = a.alert && a.state !== 'dead' ? this.hero.head(new THREE.Vector3()) : null; h.body.cloth = dist < 16; }
      const d = { x: x + q.px, y, z: z + q.pz, face: f, vx: a.vx, vz: a.vz }; const nr = this.rig.mode === 'follow' ? this.gfx.camera.position.distanceTo(this.tmp.set(x, y + 1.1, z)) : 9; if (h instanceof Human) h.bare(nr < 1.7, () => h.fight(a, d, dt, G, a.alert || a.state === 'attack')); else h.fight(a, d, dt, G, a.alert || a.state === 'attack'); if (a.state === 'dead') q.dead += dt; const gone = a.state === 'dead' ? Math.max(0, (q.dead - 1.7) / 1.5) : 0, vis = Math.min(1, a.visible); q.fade += (vis - q.fade) * Math.min(1, dt * 9); const dis = Math.max(gone, 1 - q.fade), D = h instanceof Human ? h.body.cm.dis : h.dis, hit = h instanceof Human ? h.body.cm.hit : h.hit; D.value = dis > 0.02 ? Math.min(1, dis) : nr < 2.6 ? -1 : 0; hit.value.w = Math.max(0, hit.value.w - dt * 7); if (gone > 0.02 && gone < 0.9 && Math.random() < dt * 34) this.vfx.mist(x, y + 0.4, z, 1, 0.5, INK); if (a.kind === 'wraith' && a.state !== 'dead' && Math.random() < dt * 7) this.vfx.mist(x, y + 0.5 + Math.random() * 0.8, z, 1, 0.4, [0.30, 0.37, 0.41]);
      if (a.kind === 'lu' && a.phase > 0 && Math.random() < dt * 9 * a.phase) this.vfx.parts.emit(5, x + (Math.random() - 0.5) * 0.9, y + Math.random() * 1.7, z + (Math.random() - 0.5) * 0.9, 0, 0.8, 0, 0.8, 0.14, COLD_C, 0.7);
      this.yieldBody(q, a, b.player, dt);
      delete q.leave;
    } for (const [k, q] of this.foes) if (!seen.has(k)) {
      const a = q.leave; if (a && q.h && (q.fade -= dt * 0.8) > 0) { const y = G(a.x, a.z); (q.h instanceof Human ? q.h.body.cm.dis : q.h.dis).value = 1 - q.fade; q.h.fight(a, { x: a.x, y, z: a.z, face: a.face, vx: 0, vz: 0 }, dt, G, false); if (Math.random() < dt * 26) this.vfx.mist(a.x, y + 0.4 + Math.random() * 0.9, a.z, 1, 0.5, a.kind === 'wraith' ? [0.30, 0.37, 0.41] : INK); continue; }
      q.h?.dispose(); this.foes.delete(k);
    }
  }
  /** 近身時雙方彎腰、突進，軀幹會插進對方身體：量胸、頭、骨盆的水平距離，不夠就把對手的模型往外讓一點（只動畫面，不動判定）。 */
  private yieldBody(q: { h: unknown; px: number; pz: number }, a: Actor, p: Actor, dt: number) {
    const dx = a.x - p.x, dz = a.z - p.z, D = Math.hypot(dx, dz), H = this.hero, through = p.state === 'dodge' || p.moveId === 'skill_wind'; let want = 0; const cur = Math.hypot(q.px, q.pz);
    if (q.h instanceof Human && D < 2.6 && D > 0.05 && !through && a.state !== 'dead') { let m = 9; for (const i of BODY) for (const j of BODY) { const A = this.va.setFromMatrixPosition(q.h.body.by.get(i)!.matrixWorld), B = this.vb.setFromMatrixPosition(H.body.by.get(j)!.matrixWorld); if (Math.abs(A.y - B.y) < 0.55) m = Math.min(m, ((A.x - B.x) * dx + (A.z - B.z) * dz) / D); } want = Math.max(0, Math.min(0.62, cur + 0.46 - m)); }
    const k = cur + (want - cur) * Math.min(1, dt * (want > cur ? 16 : 5)); q.px = D > 0.05 ? dx / D * k : 0; q.pz = D > 0.05 ? dz / D * k : 0;
  }
  private va = new THREE.Vector3(); private vb = new THREE.Vector3();
  // ---------- 村民 ----------
  private yoke?: WaterYoke;
  private work = new Map<string, Spot>();
  private drawNpcs(core: GameCore, o: FrameInput, dt: number, G: (x: number, z: number) => number, v: ZoneView) {
    Beast.cap = this.gfx.spec.fur;
    this.work.clear();
    if (v.id === 'village' && !this.yoke) {
      this.yoke = new WaterYoke(this.chars.held);
      v.group.add(this.yoke.root);
      const [x, z] = this.data.zones.village!.places.well_side!.pos;
      this.yoke.leave(x, G(x, z), z);
    }
    if (this.yoke) {
      this.yoke.root.visible = !this.cast;
      this.yoke.sounds.length = 0;
    }
    for (const id of Object.keys(this.data.npcs)) {
      const p = o.battle?.foes.some(f => f.kind === id && f.state !== 'dead') ? null : this.cast ? null : npcPose(this.data, id, core.state, o.clock); let n = this.npcs.get(id);
      if (id === 'water' && v.id === 'village' && p?.waterTime === undefined) {
        const [x, z] = this.data.zones.village!.places.well_side!.pos;
        this.yoke!.leave(x, G(x, z), z);
      }
      if (!p || p.zone !== v.id) { if (n) { n.h.body.root.visible = false; n.seen = false; n.pose = p; } continue; }
      const dist = Math.hypot(p.x - this.heroPos.x, p.z - this.heroPos.z); if (!n) { if (dist > 46) continue; const g = this.chars.have(id); if (!g) { this.want(id); continue; } const h = new Human(this.chars, id, g); armFoe(h, id, SWORD_BY_FOE[id]); n = { h, x: p.x, z: p.z, face: p.face, vx: 0, vz: 0, pose: p, seen: false, veil: 0 }; this.npcs.set(id, n); this.gfx.scene.add(h.body.root); }
      const talk = o.talking === id; if (!n.seen || Math.hypot(n.x - p.x, n.z - p.z) > 2.5) { n.x = p.x; n.z = p.z; n.face = p.face; n.h.body.teleport(); n.seen = true; n.aside = 0; } n.pose = p; n.h.body.root.visible = dist < 46; if (!n.h.body.root.visible) { n.x = p.x; n.z = p.z; continue; } const px = n.x, pz = n.z, k = Math.min(1, dt * 10); if (!talk) { n.x += (p.x - n.x) * k; n.z += (p.z - n.z) * k; } const vx = dt > 0 ? (n.x - px) / dt : 0, vz = dt > 0 ? (n.z - pz) / dt : 0; n.vx += (vx - n.vx) * Math.min(1, dt * 8); n.vz += (vz - n.vz) * Math.min(1, dt * 8); const place = this.data.zones[p.zone]!.places[placeRef(p.place)[1]], seat = !p.moving && !!place?.seat; const back = talk && !!o.back, want = talk && !seat && !back ? Math.atan2(this.heroPos.x - n.x, this.heroPos.z - n.z) : p.face; n.face += angDiff(n.face, want) * Math.min(1, dt * (talk ? 6 : 8)); const y = G(n.x, n.z) + (place?.y ?? 0) * (p.moving ? 0 : 1);
      n.h.body.setLod(dist > this.gfx.spec.lod * 0.62); n.h.body.cloth = dist < 13; const near = dist < 4.2; n.h.body.look = (near || talk) && !back ? this.hero.head(new THREE.Vector3()) : null; n.h.talking = talk && !back && !o.heroTalk && o.speaking !== false; const mv = p.moving && !talk;
      if (p.waterTime !== undefined) { n.x = p.x; n.z = p.z; }
      // 挑水嫂與其他人同樣只在擋住主角時讓視線穿過。木擔、桶與繩子仍在原位。
      const f = this.rig.mode === 'follow';
      const nr = f ? this.gfx.camera.position.distanceTo(this.tmp.set(n.x, y + 1.1, n.z)) : 9;
      n.veil += ((f ? this.between(n.x, n.z) : 0) - n.veil) * Math.min(1, dt * 8);
      n.h.body.cm.dis.value = n.veil > 0.02 || nr < 2.6 ? -1 - n.veil * 0.78 : 0;
      if (p.waterTime !== undefined) {
        // 井沿的桶和木叉留在原位。挑擔途中才連人帶擔轉向來客。
        const canTurn = p.waterTime > 11.55 && p.waterTime < 14.64 || p.waterTime > 19.42 && p.waterTime < 22.8;
        const room = p.waterTime < 15 ? 15 - p.waterTime : 23.4 - p.waterTime;
        n.aside = talk && canTurn ? angDiff(p.face, n.face) : (n.aside ?? 0) * Math.exp(-dt * 8);
        n.face = p.face + n.aside * Math.max(0, Math.min(1, room / .36));
        if (!talk) {
          const working = p.waterTime < 10 || p.waterTime > 15 && p.waterTime < 18.6;
          n.h.body.look = working ? new THREE.Vector3(p.x, y + .62, p.z + (p.waterTime < 10 ? -1 : 1)) : null;
        }
        n.h.carry({ x: p.x, y, z: p.z, face: n.face, vx: 0, vz: mv ? (p.waterTime < 20 ? 1 : -1) * this.data.npcs[id]!.speed : 0 }, p.waterTime, dt, G, this.yoke!, talk && !back && !canTurn ? angDiff(p.face, want) : 0);
        if (!talk && dist < 12 && this.yoke!.sounds.some(q => q.k === 'splash')) {
          this.drops(p.x, y + .31, p.z - 1.06, 12);
        }
        continue;
      }
      n.aside = 0;
      const tongs = talk && !seat && id === 'zaopo';
      n.h.elbow = tongs && o.blockElbow
        ? new THREE.Vector3().setFromMatrixPosition(this.hero.body.by.get('lowerarm_r')!.matrixWorld)
        : null;
      n.h.bare(nr < 1.2 || n.veil > 0.5, () => n.h.live({ x: n.x, y, z: n.z, face: n.face, vx: mv ? n.vx : 0, vz: mv ? n.vz : 0 }, tongs ? 'tongs' : talk && !back && !seat ? 'talk' : actAt(p.act, p.place), dt, seat ? null : G, seat ? SEAT_Y : 0));
      if (!talk && !p.moving) {
        const cue = workSound(id, actAt(p.act, p.place), p.place, n.h, dt);
        if (!cue) continue;
        const reach = cue === 'wash' ? .52 : cue === 'chisel' ? .66 : .91;
        const x = n.x + Math.sin(n.face) * reach, z = n.z + Math.cos(n.face) * reach;
        this.work.set(id, {k: cue, x, z});
        if (dist >= 12) continue;
        if (cue === 'anvil' || cue === 'bellows') this.vfx.sparks(x, y + (cue === 'anvil' ? .9 : 1.04), z, 5, SPARK, 1.35);
        if (cue === 'chisel') this.vfx.sparks(x, y + .47, z, 3, [.43, .38, .35], .62);
        if (cue === 'wash') this.drops(x, y + .19, z, 6);
        if ((cue === 'sweep' && this.rain < .15) || cue === 'plant') this.vfx.dust(x, z, 2, .32, .125);
        if (cue === 'stir') this.vfx.mist(x, y + .95, z, 2, .23);
      }
    }
  }
  private drops(x: number, y: number, z: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = 2.4 * i, v = count > 6 ? 1.09 : .64;
      this.vfx.parts.emit(0, x, y, z, Math.cos(a) * .47, v * (1.4 + Math.random()), Math.sin(a) * .47, .28, .014, COLD_C, .76, 0, 4.4, 1);
    }
  }
  /** 站在鏡頭與主角連線上的人淡出。櫃檯後兩人距離很近，依身前的實際距離判定。 */
  private between(x: number, z: number): number {
    const e = this.gfx.camera.position, dx = e.x - this.heroPos.x, dz = e.z - this.heroPos.z, len = Math.hypot(dx, dz);
    if (len < 0.7) return 0;
    const a = x - this.heroPos.x, b = z - this.heroPos.z;
    const front = (a * dx + b * dz) / len, side = Math.abs(a * dz - b * dx) / len;
    if (front >= len * 0.98 || front <= 0.04) return 0;
    // 貼身擦過的人只有與主角真正重疊才讓，走在兩旁仍看得見。
    const width = 0.42 + 0.36 * Math.min(1, front / 0.55);
    return Math.min(1, (front - 0.04) / 0.12) * Math.max(0, Math.min(1, (width - side) / 0.3));
  }
  // ---------- 結局的演出 ----------
  private cast: { h: Human; f: Figure; x: number; z: number }[] | null = null; /** 霧散 */ clear = false; /** 結局「看清山的樣子」：遠山抬高幾倍，0＝照區域設定。 */ peaks = 0;
  /** 擺上這一頁的人物；null 表示照平日作息。 */
  async tableau(list: Figure[] | null) {
    const ids = [...new Set((list ?? []).map(f => (f.who === 'hero' ? this.heroSkin : f.who)))]; await this.ensure(ids); for (const c of this.cast ?? []) c.h.dispose(); this.cast = null; if (!list) return;
    this.cast = list.map(f => { const id = f.who === 'hero' ? this.heroSkin : f.who, h = new Human(this.chars, id, this.chars.have(id)!); if (f.who === 'hero') h.equipSword(this.hero.sword); else if (f.who !== 'shigan') armFoe(h, f.who, SWORD_BY_FOE[f.who]); this.gfx.scene.add(h.body.root); return { h, f, x: f.at[0], z: f.at[1] }; });
  }
  private drawCast(dt: number, G: (x: number, z: number) => number) { for (const { o, p } of this.view!.kites) { p.x += p.go![0] * dt; p.z += p.go![1] * dt; p.y ??= 0; const t = performance.now() / 1000; o.position.set(p.x, p.y + 0.35 * Math.sin(t * 0.9) + 0.12 * Math.sin(t * 2.3), p.z); o.rotation.z = 0.25 + 0.22 * Math.sin(t * 1.3); } for (const c of this.cast ?? []) { const [vx, vz] = c.f.go ?? [0, 0]; c.x += vx * dt; c.z += vz * dt; c.h.body.cloth = true; c.h.live({ x: c.x, y: G(c.x, c.z) + (c.f.up ?? 0), z: c.z, face: c.f.face, vx, vz }, c.f.act, dt, c.f.up ? null : G, 0); } }
  private drawPickups(core: GameCore, v: ZoneView) {
    const list = this.data.zones[v.id]!.pickups.filter(p => core.pickupReady(v.id, p.id)), key = list.map(p => p.id).join(); if (key !== this.pickKey) { this.pickKey = key; for (const [k, o] of this.pick) if (!list.some(p => p.id === k)) { o.removeFromParent(); this.pick.delete(k); } for (const p of list) if (!this.pick.has(p.id)) { const o = pickupMesh(p.look, this.lib, this.chars.held), y = v.space.height(p.pos[0], p.pos[1]); o.position.set(p.pos[0], y, p.pos[1]); o.rotation.y = p.pos[0] * 3.7; v.group.add(o); this.pick.set(p.id, o); } }
    for (const p of list) if (Math.random() < 0.05 && Math.hypot(p.pos[0] - this.heroPos.x, p.pos[1] - this.heroPos.z) < 16) { const o = this.pick.get(p.id)!; this.vfx.parts.emit(5, p.pos[0] + (Math.random() - 0.5) * 0.5, o.position.y + 0.15 + (o.userData.h ?? 0) + Math.random() * 0.35, p.pos[1] + (Math.random() - 0.5) * 0.5, 0, 0.28, 0, 1.1, 0.10, GOLD, 0.75); }
  }
  // ---------- 查詢 ----------
  /** 胸口位置：人取胸椎骨，蹲下、彎腰、倒地都跟著走；獸取身體中段。 */
  chest(id: string, out: THREE.Vector3): THREE.Vector3 { const h = this.foes.get(id)?.h ?? this.npcs.get(id)?.h ?? null; if (!(h instanceof Human)) return this.at(id, 0.6, out); return out.setFromMatrixPosition(h.body.by.get('spine_03')!.matrixWorld); }
  /** 某人頭頂或胸口的世界座標（k 為身高比例）。 */
  at(id: string, k: number, out: THREE.Vector3): THREE.Vector3 { const f = this.foes.get(id)?.h ?? this.npcs.get(id)?.h ?? (id === 'player' ? this.hero : null); if (!f) return out.copy(this.heroPos); out.copy(f.body.root.position); const h = f instanceof Human ? f.body.height : 0.95; out.y += h * k; return out; }
  headOf(id: string): THREE.Vector3 | null { const h = id === 'player' ? this.hero : (this.npcs.get(id)?.h ?? this.foes.get(id)?.h); return h instanceof Human ? h.head(new THREE.Vector3()) : null; }
  project(p: THREE.Vector3): { x: number; y: number; on: boolean; d: number } { const c = this.gfx.camera, d = p.distanceTo(c.position), q = this.tmp.copy(p).project(c); return { x: (q.x * 0.5 + 0.5) * this.gfx.w, y: (-q.y * 0.5 + 0.5) * this.gfx.h, on: q.z < 1 && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.1, d }; }
  /** 看得見的村民正弄出什麼聲響。 */
  sounds(talking: string | null): Spot[] {
    const o: Spot[] = [];
    for (const [id, n] of this.npcs) {
      if (!n.seen || !n.pose || id === talking || !n.h.body.root.visible) continue;
      if (n.pose.waterTime !== undefined) {
        o.push(...this.yoke!.sounds); continue;
      }
      const event = this.work.get(id);
      if (event) o.push(event);
    }
    return o;
  }
  npcAt(id: string) { const n = this.npcs.get(id); return n?.seen && n.h.body.root.visible ? n : null; }
  get heroAt() { return this.heroPos; }
  // ---------- 戰鬥事件 → 打擊感 ----------
  events(list: BattleEvent[], b: Battle) {
    const X = this.vfx, G = this.view!.space.height; for (const e of list) { const g = gradeOf(e, b), q: Beat = g ? BEATS[g] : {}; if (e.type !== 'hit' && e.type !== 'swing') this.weigh(q); switch (e.type) {
      case 'start': { const a = b.find(e.id); if (a?.team === 'player' && a.move?.vfx === 'wind') X.gather(a.x, a.z, a.face, a.move.lunge); if (!a || a.team !== 'foe' || !a.move || a.move.telegraph === 'none') break; const m = a.move; X.telegraph(e.id, a.x, a.z, a.face, m.shape.type === 'projectile' ? { type: 'line', reach: 9, width: 0.5 } : m.lunge > 1.5 && m.shape.type !== 'circle' ? { type: 'line', reach: m.lunge + (m.shape.type === 'arc' ? m.shape.reach : 'reach' in m.shape ? m.shape.reach : 1), width: 1.3 } : m.shape, e.startup, m.telegraph === 'red' || !m.guardable); break; }
      case 'swing': { const a = b.find(e.id), m = this.data.moves[e.move]!; if (!a) break; const fx = Math.sin(a.face), fz = Math.cos(a.face), y = G(a.x, a.z); X.stopTele(e.id); this.weigh(q, g === 'sweep' ? fx : 0, g === 'sweep' ? fz : 0); if (m.vfx === 'fire') X.sparks(a.x + fx, y + 1, a.z + fz, 14, SPARK, 5); else if (m.vfx === 'water') { X.ring(a.x, a.z, 3.2, COLD_C, 0.9, 0.8); X.veil(a.x, a.z, m.active / 60 + 0.3); for (let i = 0; i < 14; i++) { const q = Math.random() * 6.283; X.parts.emit(2, a.x + Math.cos(q) * 1.2, y + 0.15, a.z + Math.sin(q) * 1.2, Math.cos(q) * 0.7, 0.3, Math.sin(q) * 0.7, 0.8, 0.5, COLD_C, 0.4, 0, 1.4, 1.2); } } else if (m.vfx === 'thunder' && m.shape.type === 'circle') { const r = b.reachOf(a, m.shape.offset), x = a.x + fx * r, z = a.z + fz * r; X.bolt(x, z); this.gfx.flash = 0.42; } else if (/slash_big|dust|slash_boss/.test(m.vfx ?? '')) X.dust(a.x + fx * 1.4, a.z + fz * 1.4, 9, 2, 0.6); else if (m.vfx === 'mist') X.mist(a.x + fx, y + 1, a.z + fz, 10, 2, COLD_C); break; }
      case 'hit': { const v = b.find(e.id), a = b.find(e.by), y = G(e.x, e.z), dx = e.x - (a?.x ?? e.x), dz = e.z - (a?.z ?? e.z), l = Math.hypot(dx, dz) || 1, nx = dx / l, nz = dz / l, cy = y + (v?.def?.brain === 'wolf' || v?.def?.brain === 'boar' ? 0.55 : 1.12); const sk = a?.team === 'player' && this.data.moves[e.move]?.scale === 'ling' ? SKILL_C[this.data.moves[e.move]!.vfx ?? ''] : undefined; if (sk) X.slash(e.x, cy, e.z, nx, nz, sk, v?.def?.boss ? 1.25 : 1);
        this.weigh(q, nx, nz); if (v?.kind === 'dummy') { X.leaves(e.x, cy, e.z, nx, nz, 9, [0.72, 0.6, 0.32]); for (const m of this.view!.dummies) this.dummyT.set(m, 0); break; }
        const heavy = e.heavy || e.crit; X.ink(e.x - nx * 0.2, cy, e.z - nz * 0.2, nx, nz, heavy ? 20 : 11, v?.kind === 'wraith' ? [0.28, 0.36, 0.40] : INK, heavy ? 4.2 : 3); X.sparks(e.x - nx * 0.25, cy, e.z - nz * 0.25, heavy ? 12 : 6, e.id === 'player' ? RED : SPARK, heavy ? 6 : 4); if (e.crit) X.ink(e.x, cy, e.z, nx, nz, 8, RED, 4.5); const h = e.id === 'player' ? this.hero : this.foes.get(e.id)?.h; if (h) { h.body.push(nx, nz, heavy ? 5.5 : 3.2); const u = h instanceof Human ? h.body.cm.hit : h.hit; u.value.set(1.0, 0.72, 0.55, e.id === 'player' ? 0.25 : 0.42); }
        if (e.id === 'player') this.gfx.hurt = Math.min(1, this.gfx.hurt + 0.55); break; }
      case 'block': X.sparks(e.x, G(e.x, e.z) + 1.15, e.z, 9, SPARK, 4); break;
      case 'parry': X.sparks(e.x, G(e.x, e.z) + 1.2, e.z, 26, [1, 0.92, 0.7], 8); X.ring(e.x, e.z, 2.0, GOLD, 0.5, 0.9); X.light(e.x, G(e.x, e.z) + 1.3, e.z, '#ffe0a8', 30); this.gfx.flash = 0.12; break;
      case 'absorb': { const a = b.player; X.ring(a.x, a.z, 3.4, COLD_C, 0.7, 1); break; }
      case 'break': { const a = b.find(e.id); if (a) { X.sparks(a.x, G(a.x, a.z) + 1.2, a.z, 18, RED, 6); X.ring(a.x, a.z, 1.8, RED, 0.6, 0.9); } break; }
      case 'death': { const a = b.find(e.id); X.stopTele(e.id); if (a) { X.ink(a.x, G(a.x, a.z) + 0.9, a.z, 0, 0, 18, INK, 1); if (a.def?.boss) this.gfx.flash = 0.3; } break; }
      case 'dodge': { const a = b.find(e.id); if (a) X.dust(a.x, a.z, 5, 1, 0.35); break; }
      case 'evade': { const a = b.player; X.ring(a.x, a.z, 1.3, [0.75, 0.82, 0.8], 0.35, 0.5); break; }
      case 'vanish': case 'appear': { const a = b.find(e.id); if (a) X.mist(a.x, G(a.x, a.z) + 0.9, a.z, 16, 1.6, a.kind === 'lu' ? COLD_C : [0.32, 0.39, 0.43]); break; }
      case 'crash': { const a = b.find(e.id); if (a) { X.dust(a.x, a.z, 16, 3, 0.8); } break; }
      case 'phase': { const a = b.find(e.id); if (a) { X.ring(a.x, a.z, 6, COLD_C, 1.4, 1); X.mist(a.x, G(a.x, a.z) + 1, a.z, 24, 5, COLD_C); this.gfx.flash = 0.35; } break; }
      case 'yield': case 'duel_lost': X.stopTele(e.id); break; default: break;
    } }
  }
  /** 圖鑑、換裝用的立繪角色由 doll.ts 另建。 */
  condition(c: Parameters<typeof evalCondition>[0], core: GameCore) { return evalCondition(c, core.state); }
}
/** 坐姿動畫的座高與凳面差。 */
export const SEAT_Y = 0;
export function armFoe(h: Human, kind: string, sword?: string) {
  if (sword) h.equipSword(sword); else if (kind === 'blade' || kind === 'shigan') { h.hand(kind === 'blade' ? 'dao' : 'bigdao'); h.bladeLen = kind === 'blade' ? 0.8 : 1.08; } else if (kind === 'archer') { h.hand('bow', 'l'); h.bind('spine_03', 'quiver', 'quiver', (bw, H) => { const c = new THREE.Vector3().setFromMatrixPosition(bw), k = H / 1.7; return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.12, 0, 0.42)).setPosition(c.x - 0.03 * k, c.y + 0.02 * k, c.z - 0.175 * k); }); } else if (kind === 'peddler') h.bind('spine_03', 'pole', 'pole', (bw, H) => { const c = new THREE.Vector3().setFromMatrixPosition(bw), k = H / 1.7; return new THREE.Matrix4().setPosition(c.x + 0.13 * k, c.y + 0.21 * k, c.z + 0.02); });
}
/** 依裝備換掛件；主角與紙娃娃共用。 */
export function dressHuman(h: Human, cl: CharLib, e: Partial<Record<string, string | null>>) {
  h.equipSword(e.hand ?? null); const sy = cl.have('gear_suoyi'), dl = cl.have('gear_douli'); if (sy) h.body.wear(sy, e.back === 'suoyi', 'suoyi'); if (dl) h.body.wear(dl, e.head === 'douli', 'douli');
  h.attach('head', null, 'head', null); if (e.head === 'zhuzan') h.bind('head', 'zhuzan', 'head', (bw, H) => { const c = new THREE.Vector3().setFromMatrixPosition(bw), k = H / 1.7; return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, 0.25, 0.18)).setPosition(c.x, c.y + 0.194 * k, c.z - 0.0595 * k); });
  h.attach('acc', null, 'pelvis', null); if (e.acc === 'yupei' || e.acc === 'wolf_charm' || e.acc === 'half_jade') h.bind('pelvis', e.acc, 'acc', (bw, H) => { const c = new THREE.Vector3().setFromMatrixPosition(bw), k = H / 1.7; return new THREE.Matrix4().makeRotationY(-0.35).scale(new THREE.Vector3(1.35, 1.35, 1.35)).setPosition(c.x - 0.115 * k, c.y - 0.02 * k, c.z + 0.155 * k); });
  h.body.setShoes(e.feet === 'buxue' ? '#23262b' : e.feet ? '#6d5836' : '#2c2723');
}
