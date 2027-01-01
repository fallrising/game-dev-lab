// 演員：把模擬層的狀態翻成動作。主角、村民、敵人共用；走獸另有對照表。只讀狀態，不改狀態。
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Actor } from '../sim/battle.ts';
import { AnimLib } from './anim.ts';
import type { Assets } from './assets.ts';
import { url } from './assets.ts';
import { Body, dequant, type GroundFn } from './body.ts';
import { CHISEL_TIP, heldGeo, heldMaterial, sheathGeo, SWORDS } from './held.ts';
import { lin, patch, U } from './shared.ts';
import { Workshop, TASK } from './chores.ts';
import { WaterYoke, waterLean } from './water.ts';
import COLORS from './colors.json';

/** 一招的動作剪接（都是占原片段的比例）：a 起、p 蓄勢頂點、h 兵刃掃到對手胸口的那一格、e 揮完、z 收尾；rec 為收招另接的片段。
 *  h 由量測刀尖軌跡得來（tools/strike.mjs），判定第一幀與頓幀都落在這個姿勢上。 */
interface Cut { c: string; a?: number; p?: number; h: number; e: number; z?: number; rec?: string; rz?: number; hold?: number }
export const HUMAN_MOVES: Record<string, Cut> = {
  slash_a: { c: 'sword-regular-a', a: 0.08, p: 0.40, h: 0.575, e: 0.72, rec: 'sword-regular-a-rec', rz: 0.9 }, slash_b: { c: 'sword-regular-b', a: 0, p: 0.36, h: 0.455, e: 0.58, rec: 'sword-regular-b-rec', rz: 0.88 }, slash_c: { c: 'sword-regular-c', a: 0.22, p: 0.345, h: 0.40, e: 0.46, z: 0.9 }, slash_d: { c: 'sword-attack', a: 0.06, p: 0.225, h: 0.283, e: 0.335, z: 0.86 },
  heavy: { c: 'two-handed-overhead-slam', a: 0.02, p: 0.29, h: 0.388, e: 0.45, z: 0.95 }, thrust: { c: 'spear-thrust', a: 0.06, p: 0.16, h: 0.305, e: 0.36, z: 0.95 }, dash: { c: 'sword-dash-rm', a: 0.08, p: 0.155, h: 0.197, e: 0.30, z: 0.85 }, cast_ground: { c: 'attack-ground-pound', a: 0.30, p: 0.45, h: 0.545, e: 0.62, z: 0.98 }, cast_reach: { c: 'spell-simple-enter', a: 0, h: 0.96, e: 1, rec: 'spell-simple-exit', rz: 0.9 }, cast_sky: { c: 'power-burst', a: 0.0, h: 0.18, e: 0.34, z: 0.8 }, stance: { c: 'sword-block', a: 0, h: 0.10, e: 0.55, z: 1 },
  bow: { c: 'bow-pull', a: 0, h: 0.46, e: 0.48, rec: 'bow-release', rz: 0.9 }, kick: { c: 'kick-front', a: 0, p: 0.13, h: 0.30, e: 0.38, z: 1 }, claw: { c: 'zombie-scratch', a: 0.05, p: 0.27, h: 0.338, e: 0.40, z: 0.95 }, leap: { c: 'jump-attack', a: 0.05, p: 0.40, h: 0.50, e: 0.56, z: 0.9 }, draw: { c: 'two-handed-horizontal-swing', a: 0, p: 0.24, h: 0.358, e: 0.44, z: 0.95 }, idle: { c: 'idle-a', h: 0.4, e: 0.6 },
};
/** 前搖怎麼走：先收到蓄勢頂點並停住，最後幾幀急劈，正好在判定開始時劈到。 */
export function windup(c: Cut, t: number, S: number, dur: number): number {
  const a = c.a ?? 0; if (c.p === undefined) { const k = t / S, w = S > 20 ? 1 - Math.pow(1 - Math.min(1, k * 1.25), 2.2) : k; return a + (c.h - a) * w * (S > 20 ? (k < 0.82 ? 0.94 : 0.94 + 0.06 * (k - 0.82) / 0.18) : 1); }
  const n = Math.max(2, Math.min(S * 0.45, (c.h - c.p) * dur * 60 / 1.35)), b = S - n; if (t >= b) return c.p + (c.h - c.p) * Math.pow((t - b) / n, 1.45); const k = t / b; return a + (c.p - a) * (S > 16 ? 0.9 * (1 - Math.pow(1 - Math.min(1, k / 0.72), 2.4)) + 0.1 * k : k);
}
export const BEAST_MOVES: Record<string, Cut> = { bite: { c: 'jump', a: 0.02, h: 0.16, e: 0.40, z: 0.62 }, snap: { c: 'bite', a: 0, h: 0.22, e: 0.45, z: 1 }, gore: { c: 'bite', a: 0, h: 0.20, e: 0.5, z: 1 }, charge: { c: 'run', h: 0, e: 1 } };
/** 各人平時站姿與走法。 */
interface Style { idle: string; walk: string; run: string; talk: string; armed?: string; held?: string; stiff?: number }
const DEF: Style = { idle: 'idle-a', walk: 'walk-relaxed', run: 'jog', talk: 'idle-talking', armed: 'idle-sword' };
export const STYLES: Record<string, Partial<Style>> = {
  hero: { idle: 'idle-subtle', walk: 'walk-relaxed', run: 'jog' }, girl: { walk: 'walk-female', run: 'run-female' }, innkeeper: { idle: 'idle-foldarms' }, fubo: { idle: 'idle-foldarms', walk: 'walk-formal' }, doctor: { walk: 'walk-formal' }, scholar: { walk: 'walk-formal' }, wang: { walk: 'walk-female' }, water: { walk: 'walk-female' }, shiliu: { walk: 'walk-female', run: 'run-female' }, douzi: { idle: 'idle-a' }, chess: { walk: 'walk-formal' }, gu: { idle: 'idle-foldarms' }, lu: { idle: 'idle-sword', walk: 'walk-formal', run: 'jog' }, wraith: { idle: 'idle-hurt', walk: 'zombie-walk-2', run: 'zombie-walk-2', armed: 'idle-hurt' }, shigan: { armed: 'idle-sword' }, zaopo: { walk: 'walk-female' }, blade: {}, archer: { armed: 'idle-a' },
};
/** 生活動作：片段、手上拿什麼、是否坐著。 */
export const ACTS: Record<string, { c: string; held?: string; hand?: 'l' | 'r' | 'two'; seat?: boolean; rate?: number; drawn?: boolean }> = {
  idle: { c: '' }, stand: { c: 'idle-a', drawn: true }, talk: { c: 'idle-talking' }, sit: { c: 'sitting-idle', seat: true }, rest: { c: 'sit-ground-idle' }, calm: { c: 'idle-subtle' }, study: { c: 'idle-a' }, read: { c: 'sitting-writing', seat: true }, wash: { c: 'fixing-kneeling' }, sell: { c: 'idle-a' }, tongs: { c: 'idle-a' }, chess: { c: 'sitting-idle', seat: true }, sweep: { c: 'idle-a' }, loom: { c: 'sitting-idle', seat: true }, sort: { c: 'idle-a' }, wipe: { c: 'idle-a' }, pound: { c: 'idle-a' }, bellows: { c: 'idle-a' }, haul: { c: 'idle-a' }, pick: { c: 'idle-a' }, hammer: { c: 'hammering', held: 'hammer', hand: 'r' }, guard: { c: 'idle-sword' }, kneel: { c: 'pray' }, bow: { c: 'kneel' }, crouch: { c: 'fixing-kneeling' }, carve: { c: 'sitting-idle', held: 'chisel', hand: 'r', seat: true }, stir: { c: 'idle-a' }, plant: { c: 'idle-a' }, carry: { c: 'walk-carry' }, lantern: { c: 'idle-lantern' },
};
/** 資料裡的「幹活」依地點分成不同的手上動作。 */
const CHORE: Record<string, string> = { mortar: 'pound', forge: 'bellows', forge_side: 'bellows', well_side: 'haul', hearth_side: 'stir', rope_side: 'haul', tea2: 'pick', tea3: 'plant', wash: 'wash', stove: 'stir', loom: 'loom' };
export const actAt = (act: string, place: string): string => (act === 'work' ? CHORE[place.split(/\.|__/).pop()!] ?? 'sort' : act);
const tq = new THREE.Quaternion(), tv = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export interface CharLib { human: AnimLib; beast: AnimLib; bird: AnimLib; atlas: THREE.Texture; get(id: string): Promise<GLTF>; have(id: string): GLTF | undefined; held: THREE.MeshStandardMaterial }
export async function loadChars(a: Assets, ids: string[]): Promise<CharLib> {
  const bin = (f: string) => fetch(url('chars/' + f)).then(r => { if (!r.ok) throw new Error('載入失敗 ' + f); return r.arrayBuffer(); }), got = new Map<string, GLTF>(); const get = async (id: string) => { const g = got.get(id) ?? await a.glb(`chars/${id}.glb`); got.set(id, g); return g; };
  const [h, b, d, atlas] = await Promise.all([bin('human.anim'), bin('beast.anim'), bin('bird.anim'), a.tex('chars/atlas.ktx2'), ...ids.map(get)]); atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping; atlas.flipY = false; return { human: new AnimLib(h, 'pelvis', ['foot_l', 'foot_r']), beast: new AnimLib(b, 'hips', ['front_leg_foot_l', 'back_leg_foot_l', 'front_leg_foot_r', 'back_leg_foot_r']), bird: new AnimLib(d, 'hips', []), atlas, get, have: id => got.get(id), held: heldMaterial() };
}
const upperMask = (lib: AnimLib) => { const m = new Float32Array(lib.bones.length); lib.bones.forEach((b, i) => { m[i] = b.n === 'spine_01' ? 0.5 : b.n === 'spine_02' ? 0.8 : /^spine_03|clavicle|arm|hand|thumb|index|middle|ring|pinky|neck/.test(b.n) ? 1 : 0; }); return m; };
let UPPER: Float32Array | null = null, FINGERS: Float32Array | null = null, GRIP: Float32Array | null = null; const fingerMask = (lib: AnimLib) => Float32Array.from(lib.bones, b => (/thumb|index|middle|ring|pinky/.test(b.n) ? 1 : 0));
export interface Drive { x: number; z: number; y: number; face: number; vx: number; vz: number }
/** 走跑混合：依實際速度挑步態，播放速率與步幅對齊，腳不打滑。 */
class Gait { ph = Math.random(); v = 0; twist = 0; back = 0; landed = false;
  write(b: Body, lib: AnimLib, d: Drive, dt: number, idle: string, walk: string, run: string, time: number, tw = true) {
    const sp = Math.hypot(d.vx, d.vz), k = Math.min(1, dt * 12); this.v += (sp - this.v) * k; const s = b.ps, ws = lib.speed(walk) * s, rs = lib.speed(run) * s, v = this.v; const run0 = THREE.MathUtils.smoothstep(v, Math.min(ws * 1.9, rs * 0.55), Math.max(ws * 2, rs * 0.78)), mv = THREE.MathUtils.smoothstep(v, 0.06, Math.min(0.7, ws * 0.6));
    let rel = 0, bk = 0; if (sp > 0.15 && tw) { rel = Math.atan2(d.vx, d.vz) - d.face; rel = Math.atan2(Math.sin(rel), Math.cos(rel)); if (Math.abs(rel) > 1.9) { bk = 1; rel -= Math.sign(rel) * Math.PI; } } this.twist += (rel * (sp > 0.15 ? 1 : 0) - this.twist) * k; this.back += (bk - this.back) * k; const dir = this.back > 0.5 ? -1 : 1;
    const run01 = run0 * (1 - 0.42 * Math.abs(Math.sin(this.twist))); const stride = lib.stride(walk, run, run01) * s;
    // jog 原片段的貼地步幅可達 4.57 m，半推搖桿時落腳頻率會掉到走路的一半。
    // 依速度限制步幅，縮短的是腳相對軀幹的前後擺幅，著地前由兩段 IK 重解膝、踝。
    const cyc = run === 'jog' && run01 > 0 ? Math.max(v / stride, Math.min(v / (1.13 * s), 1.29 + 0.055 * v)) : v / stride;
    b.strideScale = cyc > 0 ? v / (stride * cyc) : 1;
    b.strideYaw = this.twist;
    // 左右落腳相差半個週期，走跑混合仍保留相位。倒走從支撐期另一端踩地。
    const next = this.ph + dir * cyc * dt, heel = dir < 0 ? 0.10 : 0.015;
    this.landed = Math.floor((this.ph - heel) * 2) !== Math.floor((next - heel) * 2);
    this.ph = (next + 10) % 1;
    lib.sample(idle, time, b.pose); if (mv > 0.001) { const pw = this.ph + lib.phase0(walk), pr = this.ph + lib.phase0(run); if (run01 < 1) lib.sample(walk, pw * lib.dur(walk), b.pose, mv); if (run01 > 0) lib.sample(run, pr * lib.dur(run), b.pose, run01); }
    // jog 的骨盆只橫移 3.4 公分，胸椎扭擺卻把頭帶出 35 公分。
    // 只收這段跑姿的側傾與扭轉，保留繞局部 X 軸的前傾、髖部重心與落腳相位。
    if (run === 'jog' && run01 > 0) {
      const keep = 1 - 0.75 * run01;
      for (const name of ['spine_02', 'spine_03']) {
        const i = lib.index.get(name)! * 4;
        tq.fromArray(b.pose.q, i);
        tq.y *= keep;
        tq.z *= keep;
        tq.normalize().toArray(b.pose.q, i);
      }
    }
    // walk-female 會以脊柱反向補償 10 cm 的髖移。收髖時也收同一側的脊柱傾斜。
    if (walk === 'walk-female') {
      const diff = (b.pose.p[0]! - lib.rest.p[0]!) * (1 - run01) * 0.55;
      b.pose.p[0]! -= diff;
      b.lean = diff * s / (b.height * 0.18);
    }
    return { mv, run01 };
  }
}
/** 骨盆朝移動方向轉、上身轉回來，鎖定目標時側移才不會滑。 */
const upOf = (lib: AnimLib): THREE.Vector3 => { let a = axes.get(lib); if (!a) { const q = new THREE.Quaternion(); for (let i = lib.bones[lib.index.get('pelvis')!]!.p; i >= 0; i = lib.bones[i]!.p) q.premultiply(lib.bones[i]!.q); a = UP.clone().applyQuaternion(q.invert()); axes.set(lib, a); } return a; }, axes = new Map<AnimLib, THREE.Vector3>();
/** 腰部左右轉（掃地用），下盤不動。 */
function twistSpine(b: Body, lib: AnimLib, a: number) { const P = b.pose, i = lib.index.get('spine_01')! * 4, pv = new THREE.Quaternion().fromArray(P.q, lib.index.get('pelvis')! * 4), ax = tv.copy(upOf(lib)).applyQuaternion(pv.invert()); tq.setFromAxisAngle(ax, a).multiply(new THREE.Quaternion().fromArray(P.q, i)).normalize().toArray(P.q, i); }
function twistLegs(b: Body, lib: AnimLib, a: number) { if (Math.abs(a) < 0.02) return; const up = upOf(lib), P = b.pose, set = (n: string, ang: number) => { const i = lib.index.get(n)! * 4; tq.setFromAxisAngle(up, ang).multiply(new THREE.Quaternion().fromArray(P.q, i)).normalize().toArray(P.q, i); }; set('pelvis', a); const i = lib.index.get('spine_01')! * 4, pv = new THREE.Quaternion().fromArray(P.q, lib.index.get('pelvis')! * 4), sp = new THREE.Quaternion().fromArray(P.q, i); const w = pv.clone().multiply(sp); w.premultiply(tq.setFromAxisAngle(up, -a * 0.85)); pv.invert().multiply(w).normalize().toArray(P.q, i); }

/** 握把座標：由手骨與指根位置推得，任何體型都貼手。 */
const grips = new WeakMap<GLTF, Record<string, THREE.Matrix4>>();
function gripOf(g: GLTF): Record<string, THREE.Matrix4> {
  let r = grips.get(g); if (r) return r; g.scene.updateMatrixWorld(true); const P = (n: string) => { const o = g.scene.getObjectByName(n)!; return new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); }; r = {};
  for (const s of ['l', 'r']) { const h = g.scene.getObjectByName('hand_' + s)!, H = P('hand_' + s), idx = P('index_01_' + s), pk = P('pinky_01_' + s), mid = P('middle_01_' + s), m2 = P('middle_03_' + s), fwd = mid.clone().sub(H), L = fwd.length(); fwd.normalize(); const y = idx.clone().sub(pk).normalize().addScaledVector(fwd, 0.22).normalize(), curl = m2.clone().sub(mid).normalize(), palm = y.clone().cross(fwd).normalize(); if (palm.dot(curl) < 0) palm.negate(); const z = fwd.clone().addScaledVector(y, -fwd.dot(y)).normalize(), x = y.clone().cross(z); const c = H.clone().addScaledVector(fwd, L * 0.92).addScaledVector(palm, 0.030 * L / 0.09); const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(c); r[s] = h.matrixWorld.clone().invert().multiply(m); }
  grips.set(g, r); return r;
}
export class Human {
  body: Body; lib: AnimLib; st: Style; gait = new Gait(); key = ''; time = Math.random() * 20; private kt = 0; held = new Map<string, THREE.Object3D>(); armed = 0; wantArmed = false; private swap = 0; id: string; talking = false; private lastRel = 0; swordTip = new THREE.Vector3(); swordBase = new THREE.Vector3(); sword: string | null = null; bladeLen = 0; private alt = 0;
  constructor(public cl: CharLib, id: string, g: GLTF, colors?: string[]) { this.id = id; this.lib = cl.human; this.g = g; this.body = new Body(g, cl.human, cl.atlas, colors ?? (COLORS as Record<string, string[]>)[id] ?? (COLORS as Record<string, string[]>).hero!, id); this.st = { ...DEF, ...STYLES[id.replace(/_.*/, '')] }; UPPER ??= upperMask(cl.human); }
  private g: GLTF;
  /** 掛件：手（握把座標）或任意骨頭。 */
  attach(slot: string, geo: THREE.BufferGeometry | null, bone: string, m: THREE.Matrix4 | null, mat: THREE.Material = this.cl.held) { const o = this.held.get(slot); if (o) { o.removeFromParent(); this.held.delete(slot); } if (!geo) return null; const me = new THREE.Mesh(geo, mat); me.castShadow = true; me.receiveShadow = true; if (m) { m.decompose(me.position, me.quaternion, me.scale); } this.body.by.get(bone)!.add(me); this.held.set(slot, me); return me; }
  /** 人貼到鏡頭前會化開，手上的東西也要一起收掉；離開後交還給動作決定拿不拿。 */
  bare(on: boolean, act?: () => void) { if (this.hid && !on) for (const o of this.held.values()) o.visible = true; act?.(); if (on) for (const o of this.held.values()) o.visible = false; this.hid = on; } hid = false;
  hand(n: string | null, s: 'l' | 'r' = 'r', slot = 'hand', tweak?: THREE.Matrix4) { const g = gripOf(this.g)[s]!.clone(); if (tweak) g.multiply(tweak); return this.attach(slot, n ? heldGeo(n) : null, 'hand_' + s, g); }
  /** 佩劍：鞘掛左腰，未出鞘時劍在鞘裡。 */
  equipSword(n: string | null) { if (this.sword === n) return; this.sword = n; this.attach('sheath', null, 'pelvis', null); this.attach('hip', null, 'pelvis', null); this.attach('hand', null, 'hand_r', null); if (!n) return; const hip = this.hipFrame(); this.attach('sheath', sheathGeo(n), 'pelvis', hip); this.attach('hip', heldGeo(n), 'pelvis', hip.clone().multiply(new THREE.Matrix4().makeRotationZ(Math.PI)).multiply(new THREE.Matrix4().makeTranslation(0, -0.085, 0))); this.hand(n); this.showSword(); }
  private hipFrame() { const pv = this.g.scene.getObjectByName('pelvis')!; this.g.scene.updateMatrixWorld(true); const c = new THREE.Vector3().setFromMatrixPosition(pv.matrixWorld), th = new THREE.Vector3().setFromMatrixPosition(this.g.scene.getObjectByName('thigh_l')!.matrixWorld), k = this.body.height / 1.7; const p = new THREE.Vector3(Math.sign(th.x - c.x) * 0.205 * k, c.y + 0.03, c.z + 0.075), m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(1.02, 0, 0.16, 'XYZ')).setPosition(p); return pv.matrixWorld.clone().invert().multiply(m); }
  private showSword() { const a = this.armed > 0.5; const h = this.held.get('hand'), s = this.held.get('hip'); if (h && s) { h.visible = a; s.visible = !a; } }
  bind(bone: string, name: string, slot: string, at: (bw: THREE.Matrix4, h: number) => THREE.Matrix4) { this.g.scene.updateMatrixWorld(true); const b = this.g.scene.getObjectByName(bone)!; this.attach(slot, heldGeo(name), bone, b.matrixWorld.clone().invert().multiply(at(b.matrixWorld, this.body.height))); }
  private go(key: string, cut = 0.16) { if (this.key !== key) { const first = !this.key; this.key = key; this.kt = 0; this.body.cut(first ? 0 : cut); } }
  place(d: Drive) { const r = this.body.root; r.position.set(d.x, d.y, d.z); r.rotation.set(0, d.face, 0); }
  /** 固定片段（過場、對話姿勢）。 */
  clip(c: string, t: number, loop = true) { this.lib.sample(c, t, this.body.pose, 1, loop); this.inPlace(0.10); }
  /** 去掉片段自帶的位移，位置完全由模擬層決定。 */
/** 骨架是 Z 向上：p[0]、p[1] 是水平位移，p[2] 是骨盆高度。只收水平位移，蹲低與倒地要保留。 */
  private inPlace(lim: number) { const p = this.body.pose.p, r = this.lib.rest.p, l = Math.hypot(p[0]! - r[0]!, p[1]! - r[1]!); if (l > lim) { const k = lim * (1 + Math.log(l / lim) * 0.25) / l; p[0] = r[0]! + (p[0]! - r[0]!) * k; p[1] = r[1]! + (p[1]! - r[1]!) * k; } }
  /** 戰鬥角色。 */
  fight(a: Actor, d: Drive, dt: number, ground: GroundFn | null, inFight: boolean) {
    if (this.id === 'shigan') { const dao = this.held.get('hand'); if (dao) dao.visible = true; }
    this.time += dt; this.kt += dt; this.place(d); const L = this.lib, P = this.body.pose, f = a.freeze > 0 ? 0 : 1; this.wantArmed = inFight || a.state === 'attack' || a.state === 'guard'; if (this.sword) { const want = this.wantArmed ? 1 : 0; if (want !== Math.round(this.armed)) { this.swap += dt; if (this.swap > (a.state === 'free' ? (want ? 0.16 : 0.42) : 0)) { this.armed = want; this.swap = 0; this.showSword(); } } else this.swap = 0; } else this.armed = 1;
    let ik = true; this.body.breath = inFight ? 1.8 : 1; this.body.leanF += ((a.state === 'free' ? Math.min(0.16, Math.max(0, Math.hypot(d.vx, d.vz) - 2.5) * 0.05) : 0) - this.body.leanF) * Math.min(1, dt * 8);
    if (a.state === 'attack' && a.move) {
      const m = a.move, c = HUMAN_MOVES[m.anim] ?? HUMAN_MOVES.slash_a!, S0 = Math.max(1, a.startup), A = m.active, R = m.recovery, t = Math.max(0, a.t - 1 + f * 0); this.go('a' + a.moveId + (a.t < this.lastRel ? ++this.alt : this.alt), Math.min(0.12, S0 / 60 * 0.6)); this.lastRel = a.t; const a0 = c.a ?? 0, D = L.dur(c.c); let u: number;
      if (t < S0) u = windup(c, t, S0, D); else if (t < S0 + A) u = c.h + (c.e - c.h) * Math.min(1, (t - S0) / A); else u = -1; if (u >= 0) L.sample(c.c, u * D, P, 1, false); else { const k = Math.min(1, (t - S0 - A) / R), e = 1 - Math.pow(1 - k, 1.7); if (c.rec) { L.sample(c.c, c.e * D, P, 1, false); L.sample(c.rec, e * (c.rz ?? 1) * L.dur(c.rec), P, Math.min(1, k * 5), false); } else L.sample(c.c, (c.e + ((c.z ?? 1) - c.e) * e) * D, P, 1, false); if (k > 0.72) L.sample(this.armed > 0.5 ? this.st.armed! : this.st.idle, this.time, P, THREE.MathUtils.smoothstep(k, 0.72, 1) * 0.85); }
      this.inPlace(0.14); ik = m.anim !== 'leap' && m.anim !== 'kick';
    } else if (a.state === 'dodge') { this.go('dodge', 0.05); let rel = Math.atan2(a.dodgeDir[0], a.dodgeDir[1]) - d.face; rel = Math.atan2(Math.sin(rel), Math.cos(rel)); const k = Math.min(1, a.t / 27), c = Math.abs(rel) > 2.3 ? 'dodge-back' : 'sword-dash-rm'; if (c === 'dodge-back') L.sample(c, (0.12 + 0.68 * k) * L.dur(c), P, 1, false); else { L.sample('sprint', (0.10 + 0.55 * k) * L.dur('sprint'), P); this.body.leanF = 0.42 * Math.sin(k * Math.PI); P.p[1] = P.p[1]! - 0.20 * Math.sin(k * Math.PI); twistLegs(this.body, L, rel * 0.85); } this.inPlace(0.12); }
    else if (a.state === 'guard') { this.go('guard', 0.08); this.gait.write(this.body, L, d, dt, this.st.armed!, this.st.walk, this.st.run, this.time); L.sample('sword-block', Math.min(0.30, this.kt + 0.12) * L.dur('sword-block'), P, 0.96, false, UPPER!); twistLegs(this.body, L, this.gait.twist); }
    else if (a.state === 'hurt') { const big = a.stun > 28 || Math.hypot(a.kx, a.kz) > 5; const c = big ? 'hit-knockback' : a.id.length % 2 ? 'hit-chest' : 'hit-head'; this.go('hurt' + (a.t < this.lastRel ? ++this.alt : this.alt) + c, 0.05); this.lastRel = a.t; const k = Math.min(1, a.t / Math.max(8, a.stun)); L.sample(c, (0.05 + 0.75 * k) * L.dur(c), P, 1, false); if (k > 0.6) L.sample(this.st.armed!, this.time, P, THREE.MathUtils.smoothstep(k, 0.6, 1)); this.inPlace(0.16); }
    else if (a.state === 'stagger') { this.go('stagger', 0.12); L.sample('tired-hunched', this.time, P); this.body.breath = 3.2; }
    else if (a.state === 'drink') { this.go('drink', 0.12); this.gait.write(this.body, L, d, dt, this.st.idle, this.st.walk, this.st.run, this.time); L.sample('consume', this.kt * 1.6, P, 1, false, UPPER!); }
    else if (a.state === 'dead') { const c = this.id === 'wraith' ? 'death-b' : a.id === 'player' ? 'death-b' : a.id.length % 2 ? 'death-a' : 'death-d', D = L.dur(c), s0 = c === 'death-a' ? 0 : 0.02; this.go('dead', 0.08); L.sample(c, Math.min(D * 0.97, s0 * D + this.kt * (c === 'death-a' ? 1.5 : 1.05)), P, 1, false); this.inPlace(0.7); ik = false; this.body.eyesShut = true; this.body.breath = 0; }
    else if (a.state === 'yield') { this.go('yield', 0.3); L.sample('tired-kneeling', this.time, P); this.body.breath = 2.6; }
    else { this.go('free', 0.16); const idle = this.armed > 0.5 && this.wantArmed ? this.st.armed! : this.st.idle; const g = this.gait.write(this.body, L, d, dt, idle, this.st.walk, this.st.run, this.time); if (this.armed > 0.5 && this.wantArmed && g.mv > 0) L.sample(this.st.armed!, this.time, P, 0.55 * g.mv * (1 - g.run01 * 0.7), true, UPPER!); twistLegs(this.body, L, this.gait.twist); if (this.swap > 0 && this.sword) L.sample('weapon-draw', (0.18 + this.swap * 1.4) * 1.0, P, Math.min(1, this.swap * 9), false, UPPER!); }
    if (a.state !== 'dead') this.body.eyesShut = false; this.body.footIK = ik; this.body.plant = a.state === 'dodge' ? 0.92 : a.state === 'attack' && a.move?.anim !== 'leap' ? 0.85 : 0; this.body.turn = a.state === 'free'; this.body.apply(dt * (f || 0.05), ground); this.track();
  }
  // 手離開扁擔時，手指改攏繩頭。腳步仍走原本的速度混合和落地 IK。
  private station?: Workshop;
  elbow: THREE.Vector3 | null = null;
  private glance = 0;
  carry(d: Drive, t: number, dt: number, ground: GroundFn, yoke: WaterYoke, look = 0) {
    const b = this.body;
    this.place(d);
    this.station?.clear();
    this.go('well', .2);
    this.time += dt;
    b.talk += ((this.talking ? 1 : 0) - b.talk) * Math.min(1, dt * 6);
    this.glance += (THREE.MathUtils.clamp(look, -1.12, 1.12) - this.glance) * (1 - Math.exp(-8 * dt));
    b.leanF = waterLean(t) * (1 - .7 * Math.abs(this.glance));
    b.cm.sit.value = b.plant = 0;
    b.turn = false; b.footIK = true; b.reach = null;
    this.gait.write(b, this.lib, d, dt, this.st.idle, this.st.walk, this.st.run, this.time);
    if (Math.abs(this.glance) > .001) {
      twistSpine(b, this.lib, this.glance);
      if (b.look && Math.abs(look) > 1.7) {
        const yaw = d.face + Math.sign(look) * 1.35;
        b.look.set(d.x + Math.sin(yaw) * 2, b.look.y, d.z + Math.cos(yaw) * 2);
      }
    }
    this.lib.sample('polearm-idle', .38, b.pose, 1, true, FINGERS ??= fingerMask(this.lib));
    b.apply(dt, ground);
    yoke.pose(t, this.gait.ph, this.gait.landed, b, gripOf(this.g));
  }
  /** 村民與非戰鬥時的主角：act 為生活動作。 */
  live(d: Drive, act: string, dt: number, ground: GroundFn | null, seatY = 0) { this.hands = this.nib = null;
    this.time += dt; this.kt += dt; this.place(d); const L = this.lib, P = this.body.pose, A = ACTS[act] ?? (act[0] === '@' ? { c: act.slice(1) } : ACTS.idle!), mv = Math.hypot(d.vx, d.vz) > 0.1; this.wantArmed = act === 'guard' || !!A.drawn; if (this.sword) { this.armed = this.wantArmed ? 1 : 0; this.showSword(); const sh = this.held.get('sheath'), hip = this.held.get('hip'), off = act !== 'carve'; if (sh) sh.visible = off; if (hip && !off) hip.visible = false; } this.body.talk += ((this.talking ? 1 : 0) - this.body.talk) * Math.min(1, dt * 6);
    // 石敢回家後改拿石錘。交談時也讓出右手，不讓持刀姿勢跟著手勢穿過肩背。
    if (this.id === 'shigan') {
      const dao = this.held.get('hand');
      if (dao) dao.visible = act === 'guard' && !this.talking;
    }
    const pl = this.held.get('pole'); if (pl) pl.visible = mv; const tool = this.held.get('tool'); if ((tool?.userData.n ?? '') !== (mv ? '' : A.held ?? '')) { if (!mv && A.held) { const t = A.hand === 'two' ? new THREE.Matrix4().makeRotationZ(Math.PI) : undefined, o = this.hand(A.held, A.hand === 'l' ? 'l' : 'r', 'tool', t); if (o) o.userData.n = A.held; } else this.attach('tool', null, 'hand_r', null); }
    this.station?.clear();
    if (!mv && TASK.has(act)) {
      const b = this.body;
      this.go('station-' + act, .28);
      L.sample(A.c, act === 'wash' ? L.dur(A.c) * (.49 + .039 * Math.sin(this.time * 2.88)) : this.time, P);
      if (act === 'sweep') {
        const angle = this.time * 2;
        twistSpine(b, L, -.26 * Math.sin(angle - .35 * Math.sin(angle)));
      }
      this.inPlace(.10);
      if (A.seat) { P.p[0] = L.rest.p[0]!; P.p[1] = L.rest.p[1]!; P.p[2]! += seatY / b.ps; }
      b.plant = act === 'wash' ? 1 : 0;
      b.footIK = !A.seat && !b.plant; b.turn = false; b.reach = null;
      b.cm.sit.value += ((A.seat ? 1 : 0) - b.cm.sit.value) * Math.min(1, dt * 7);
      this.station ??= new Workshop(b, this.cl.held);
      this.station.arrange(act, this.time, this.id, dt, this.elbow);
      b.apply(dt, ground);
      this.station.apply(gripOf(this.g));
      return;
    }
    if (act === 'carve' && !this.key) this.body.leanF = 0.31; // 過場第一格就坐定，手才夠得到石面。
    if (mv || !A.c) { this.go('walk' + (mv ? 1 : 0), 0.28); this.gait.write(this.body, L, d, dt, this.talking && !mv ? this.st.talk : this.st.idle, this.st.walk, this.st.run, this.time); twistLegs(this.body, L, this.gait.twist); } else { this.go('act' + act + (this.talking && !A.seat ? 't' : ''), 0.35); const c = this.talking ? (A.seat ? 'sitting-talking' : act === 'guard' || act === 'kneel' ? A.c : this.st.talk) : A.c; if (act[0] === '@') { /* 擺拍用：@動作名:比例，把任一動作定在某一格 */ const [n, t] = act.slice(1).split(':'); L.sample(n!, Number(t) * L.dur(n!), P, 1, false); } else if (c === 'fixing-kneeling') { const q = L.dur(c), u = (this.time / (q * 0.44)) % 2; L.sample(c, q * (0.28 + 0.44 * (u < 1 ? u : 2 - u)), P); /* 這段動作頭尾會站起來，只在跪著的中段來回 */ } else if (act === 'carve') { /* 坐著刻石：左手扶住石頂，右手執鑿，一下一下往下劃 */ L.sample(c, this.time, P); const w = (this.time * 0.9) % 1, st = w < 0.7 ? w / 0.7 : (1 - w) / 0.3; L.sample('hammering', 0.4, P, 1, true, GRIP ??= Float32Array.from(L.bones, b => (/(thumb|index|middle|ring|pinky).*_r$/.test(b.n) ? 1 : 0))); this.nib = this.local(d, [0.05 - 0.02 * st, 0.47 - 0.07 * st, 0.655 + 0.01 * st]); this.hands = { r: this.local(d, [0.04, 0.60 - 0.07 * st - 0.008 * Math.sin(w * 25), 0.50]), l: this.local(d, [-0.03, 0.80, 0.66]) }; } else L.sample(c, this.time * (A.rate ?? 1), P); this.inPlace(0.25); } if (this.talking) L.sample('idle-a', this.time, P, 0.82, true, FINGERS ??= fingerMask(L)); /* 說話的手勢只用手臂，手指維持自然微彎 */
    this.body.plant = !mv && /kneel|crouch/.test(act) ? 1 : 0; this.body.leanF += ((act === 'carve' ? 0.31 : 0) - this.body.leanF) * Math.min(1, dt * 5); this.body.footIK = (!A.seat && !this.body.plant && act !== 'rest') || mv; this.body.cm.sit.value += ((A.seat && !mv ? 1 : 0) - this.body.cm.sit.value) * Math.min(1, dt * 7); if (A.seat && !mv) { P.p[0] = L.rest.p[0]!; P.p[1] = L.rest.p[1]!; P.p[2] = P.p[2]! + seatY / this.body.ps; } const tl = this.held.get('tool');
    this.body.reach = this.hands;
    this.body.turn = !A.seat && !this.hands && !!ground;
    this.body.apply(dt, ground);
    if (tl && act === 'hammer') tl.visible = !this.talking; if (tl?.visible && (this.nib || act === 'hammer')) this.toolGrip(tl, this.nib); this.track();
  }
  /** 量動作當下的握孔。石錘隨腕擺動，刻字時則要轉腕，讓鑿尖落在指定位置。 */
  private toolGrip(tool: THREE.Object3D, tip: THREE.Vector3 | null) {
    const joints = this.body.by;
    const pos = (name: string) => new THREE.Vector3().setFromMatrixPosition(joints.get(name)!.matrixWorld);
    const knuckle = (finger: string, i: number) => pos(finger + '_0' + i + '_r');
    const middle = knuckle('middle', 1).lerp(knuckle('middle', 3), 0.5);
    const ring = knuckle('ring', 1).lerp(knuckle('ring', 3), 0.5);
    const axis = knuckle('index', 1).sub(knuckle('pinky', 1)).normalize();
    const center = middle.lerp(ring, 0.5), wristBone = tool.parent!, parentQ = new THREE.Quaternion();
    const m = new THREE.Matrix4();
    if (tip) {
      const wrist = pos('hand_r'), toTip = tip.clone().sub(wrist);
      const offset = center.clone().sub(wrist);
      offset.addScaledVector(axis, -offset.dot(axis));
      // 腕與鑿尖的距離固定，解柄與握孔的交點。
      const ray = offset.clone().addScaledVector(axis, -Math.sqrt(Math.max(0, toTip.lengthSq() - offset.lengthSq())));
      const rotate = new THREE.Quaternion().setFromUnitVectors(ray.normalize(), toTip.normalize());
      wristBone.parent!.getWorldQuaternion(parentQ);
      wristBone.quaternion.premultiply(parentQ).premultiply(rotate).premultiply(parentQ.invert());
      wristBone.updateMatrixWorld(true);
      axis.applyQuaternion(rotate);
      // 老石頭臂展較短，配一柄長鑿，手指才不會握到柄端外面。
      const length = this.id === 'shitou' ? 1.3 : 1;
      center.copy(tip).addScaledVector(axis, CHISEL_TIP * length);
      m.makeRotationFromQuaternion(tq.setFromUnitVectors(UP, axis)).scale(tv.set(1, length, 1));
    } else {
      // 保持錘面與腕部方向一致。
      const fwd = center.clone().sub(pos('hand_r')), x = axis.clone().cross(fwd).normalize();
      m.makeBasis(x, axis, x.clone().cross(axis));
    }
    m.setPosition(center).premultiply(wristBone.matrixWorld.clone().invert()).decompose(tool.position, tool.quaternion, tool.scale);
    // 握錘的原動作握得較緊。從掌指關節依次繞著木柄切線收指，留出指腹厚度。
    for (const finger of ['index', 'middle', 'ring', 'pinky']) for (let i = 1; i <= 3; i++) {
      const joint = joints.get(finger + '_0' + i + '_r')!;
      const a = knuckle(finger, i), b = i === 3 ? pos(finger + '_04_leaf_r') : knuckle(finger, i + 1);
      const radial = a.clone().sub(center);
      radial.addScaledVector(axis, -radial.dot(axis));
      const radius = (finger === 'pinky' ? 0.018 : 0.0195) + (tip ? 0 : 0.003);
      const sin = Math.min(1, radius / Math.max(1e-6, radial.length()));
      const tangent = axis.clone().cross(radial.normalize());
      const dir = tangent.multiplyScalar(sin).addScaledVector(radial, -Math.sqrt(1 - sin * sin));
      joint.parent!.getWorldQuaternion(parentQ);
      joint.quaternion.premultiply(parentQ).premultiply(tq.setFromUnitVectors(b.sub(a).normalize(), dir)).premultiply(parentQ.invert());
      joint.updateMatrixWorld(true);
    }
    if (!tip) return;
    // 左掌按住石頭，指間稍微分開。
    const palm = pos('middle_01_l').sub(pos('hand_l')).cross(pos('index_01_l').sub(pos('pinky_01_l'))).normalize();
    for (const [name, a] of [['index', 0.12], ['ring', -0.08], ['pinky', -0.18]] as const) {
      const finger = joints.get(name + '_01_l')!;
      finger.parent!.getWorldQuaternion(parentQ);
      finger.quaternion.premultiply(parentQ).premultiply(tq.setFromAxisAngle(palm, a)).premultiply(parentQ.invert());
      finger.updateMatrixWorld(true);
    }
  }
  private local(d: Drive, [r, y, f]: readonly [number, number, number], k = 1) { const s = Math.sin(d.face), c = Math.cos(d.face); return new THREE.Vector3(d.x + (s * f - c * r) * k, d.y + y * k, d.z + (s * r + c * f) * k); }
  private nib: THREE.Vector3 | null = null;
  private hands: { l: THREE.Vector3; r: THREE.Vector3 } | null = null;
  private track() { const h = this.held.get('hand'); if (h && (this.sword || this.bladeLen)) { const L = this.sword ? SWORDS[this.sword]!.len : this.bladeLen; h.updateWorldMatrix(true, false); this.swordBase.set(0, 0.2, 0).applyMatrix4(h.matrixWorld); this.swordTip.set(0, 0.085 + L, 0).applyMatrix4(h.matrixWorld); } }
  head(out: THREE.Vector3) { return out.setFromMatrixPosition(this.body.by.get('head')!.matrixWorld); }
  dispose() { this.body.dispose(); }
}
/** 走獸皮毛：多層殼。每層外推一點、以雜訊鏤空，一次實例化繪製。 */
export function furMaterial(shells: number, len: number, wolf = false) {
  const hit = { value: new THREE.Vector4() }, dis = { value: 0 }, dq = { value: new THREE.Vector4(0, 0, 0, 1) }; const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.9, alphaTest: 0.5 }), { key: 'fur' + shells, uniforms: { uHit: hit, uFurL: { value: len }, uWolf: { value: wolf }, uDis: dis, uDq: dq },
    vPars: 'attribute vec4 color; attribute float aShell; varying vec4 vC; varying vec3 vR; varying float vS; uniform bool uWolf; uniform float uFurL; uniform vec4 uDq;', vMain: 'vC=color; vR=position*uDq.w+uDq.xyz; vS=aShell; { float L=color.a*uFurL/uDq.w; if(uWolf) L*=1.+.52*smoothstep(.15,.33,vR.z)*(1.-smoothstep(.50,.64,vR.z)); transformed+=objectNormal*aShell*L+vec3(0.,-.55,-.75)*aShell*aShell*L*1.1; }',
    fPars: 'varying vec4 vC; varying vec3 vR; varying float vS; uniform bool uWolf; uniform vec4 uHit; uniform float uDis;', fMap: `{ vec3 c=pow(vC.rgb,vec3(2.2)); bool eye=vC.a>.05&&vC.a<.10; if(vS>.001){ if(vC.a<.12) discard; vec2 q=vec2(vR.x*300.+vR.y*120.,vR.z*150.+vR.y*230.); float n=vn(q)*.86+vn(q*.23+4.)*.14; if(n<.22+vS*.52) discard; }
      if(!eye && vC.a>.12){
        float nr=clamp(1.35-length(fwidth(vR))*300.,0.,1.);
        if(uWolf) {
          // 用靜止姿勢的座標梳毛，鬃毛斜向後、喉頭往下，轉頭時眉斑不會游動。
          vec3 p = vec3(abs(vR.x), vR.yz);
          float comb = smoothstep(.06,.42,p.z)*(1.-smoothstep(.52,.69,p.z));
          vec2 uv=vec2(p.x*.83+p.y*.93-p.z*.14,p.z+p.y*comb);
          float clump=vn(uv*vec2(86.,16.));
          float barb=vn(vec2(uv.x*360.+clump*2.7, uv.y*42.));
          float tuft=mix(clump,barb,.55*nr+.18);
          float face=smoothstep(.30,.54,p.z)*(1.-smoothstep(1.075,1.15,p.y));
          float cheek=smoothstep(.89,1.04,1.83-p.y+.95*p.x+.065*tuft);
          float muzzle=smoothstep(.64,.78,p.z)*smoothstep(.02,.055,p.x);
          float throat=comb*(1.-smoothstep(.69,.9,p.y))*(1.-smoothstep(.06,.165,p.x));
          float cream=max(throat,max(cheek*face,muzzle));
          c=mix(c,vec3(.52,.455,.36),.62*cream);
          float brow=length((p-vec3(.068,1.072,.616))*vec3(22.,43.,16.));
          c+=vec3(.24,.193,.13)*(1.-smoothstep(.25,1.15,brow+.3*tuft));
          float mask=length((p-vec3(.054,1.040,.642))*vec3(22.,33.,18.));
          c*=mix(.29,1.,smoothstep(.38,1.19,mask+.23*tuft));
          c*=(.72+.58*vS)*(.58+.89*tuft);
        } else {
          float st=vn(vec2(vR.x*150.+vR.y*110.,vR.z*26.+vR.y*20.));
          c*=mix(.88,(.42+.70*vS)*(.72+.55*st),nr*.85+.15*vS);
        }
      }
      diffuseColor=vec4(c,1.); if(uDis>0.){ float n=fbm3(vW.xy*7.+vW.zz*5.); if(n*.98+.01<uDis) discard; } if(uDis<0.){ float nd=smoothstep(.65,1.65,length(vViewPosition)); if(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>nd-.02) discard; } }`,
    fRough: 'roughnessFactor=vC.a<.05? .32 : vC.a<.10? .12 : .92;', fAO: 'reflectedLight.indirectDiffuse*=.55+.45*vS; if(uWolf&&vC.a>.12){ reflectedLight.directSpecular*=.23; reflectedLight.indirectSpecular*=.2; } { float r=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.); reflectedLight.indirectDiffuse+=uFogCol*r*.16*vS; }', fEmis: 'totalEmissiveRadiance=uHit.rgb*uHit.a; if(vC.a>.05&&vC.a<.10) totalEmissiveRadiance+=pow(vC.rgb,vec3(2.2))*.35;' }); return { mat, hit, dis, dq };
}
/** 毛層順序：底、頂、再逐次對半，畫幾層都均勻。 */
const shellAt = (i: number) => { if (i < 2) return i; let f = 0.5, r = 0, n = i - 1; while (n) { if (n & 1) r += f; n >>= 1; f /= 2; } return r; };
const shellGeo = new Map<string, THREE.InstancedBufferGeometry>();
export class Beast {
  /** 畫質檔位允許的最多毛層。 */ static cap = 10;
  body: Body; lib: AnimLib; gait = new Gait(); time = Math.random() * 9; private key = ''; private kt = 0; private last = 0; private alt = 0; hit: { value: THREE.Vector4 }; dis: { value: number }; tilt = 0; sleepy = false;
  constructor(cl: CharLib, public id: string, g: GLTF, shells: number) {
    this.lib = cl.beast; const src = g.scene.getObjectByName('hips')!, r = this.lib.bones[this.lib.index.get('hips')!]!.t; g.scene.userData.pelvisScale = src.position.length() / r.length(); g.scene.userData.height = 1; this.body = new Body(g, cl.beast, cl.atlas, []); const L = { wolf: 0.034, boar: 0.022, dog: 0.012, cat: 0.010 }[id] ?? 0.02, f = furMaterial(shells, L, id === 'wolf'); this.hit = f.hit; this.dis = f.dis; const m = this.body.lod0; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) f.dq.value.copy(dequant(o as THREE.SkinnedMesh)); }); m.material = f.mat;
    const k = id + shells; let ig = shellGeo.get(k); if (!ig) { ig = new THREE.InstancedBufferGeometry(); ig.index = m.geometry.index; for (const n in m.geometry.attributes) ig.setAttribute(n, m.geometry.attributes[n]!); ig.setAttribute('aShell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: shells }, (_, i) => shellAt(i)), 1)); ig.instanceCount = shells; ig.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 2.5); shellGeo.set(k, ig); } m.geometry = ig; const G = ig, len = L * (g.scene.userData.pelvisScale as number), wp = new THREE.Vector3(); m.onBeforeRender = (r, _s, cam) => { const pc = cam as THREE.PerspectiveCamera, px = len * r.domElement.height * pc.projectionMatrix.elements[5]! / 2 / Math.max(0.5, wp.setFromMatrixPosition(this.body.root.matrixWorld).distanceTo(pc.position)); G.instanceCount = Math.max(1, Math.min(shells, Beast.cap, Math.round(px * 1.4 + 1))); }; m.onBeforeShadow = () => { G.instanceCount = 1; }; this.body.footIK = false; this.body.cloth = false;
  }
  private go(k: string, c: number) { if (this.key !== k) { const first = !this.key; this.key = k; this.kt = 0; this.body.cut(first ? 0 : c); } }
  private place(d: Drive, ground: GroundFn | null, dt: number) { const r = this.body.root; r.position.set(d.x, d.y, d.z); if (ground) { const s = Math.sin(d.face), c = Math.cos(d.face), sl = Math.atan2(ground(d.x + s * 0.5, d.z + c * 0.5) - ground(d.x - s * 0.5, d.z - c * 0.5), 1); this.tilt += (Math.max(-0.5, Math.min(0.5, sl)) - this.tilt) * Math.min(1, dt * 8); } r.rotation.set(-this.tilt, d.face, 0, 'YXZ'); }
  fight(a: Actor, d: Drive, dt: number, ground: GroundFn | null, inFight: boolean) {
    this.time += dt; this.kt += dt; this.place(d, ground, dt); const L = this.lib, P = this.body.pose, r0 = L.rest.p; if (a.state === 'attack' && a.move) { const m = a.move, c = BEAST_MOVES[m.anim] ?? BEAST_MOVES.snap!, S = Math.max(1, a.startup), A = m.active, R = m.recovery, t = a.t; this.go('a' + a.moveId + (a.t < this.last ? ++this.alt : this.alt), 0.1); this.last = a.t; const D = L.dur(c.c);
      if (m.anim === 'charge') { if (t < S) { L.sample('sneak', 0.3, P); L.sample('trot', this.kt * 0.9, P, 0.45); P.p[1] = P.p[1]! - 0.10; this.tilt += 0; } else if (t < S + A) L.sample('run', this.kt * 1.1, P); else { L.sample('idle-alert', this.time, P); } }
      else { const a0 = c.a ?? 0, u = t < S ? a0 + (c.h - a0) * Math.pow(t / S, 1.6) : t < S + A ? c.h + (c.e - c.h) * (t - S) / A : c.e + ((c.z ?? 1) - c.e) * Math.min(1, (t - S - A) / R); if (t < S) { L.sample('sneak', 0.2, P); L.sample(c.c, u * D, P, THREE.MathUtils.smoothstep(t / S, 0.45, 1), false); P.p[1] = P.p[1]! - 0.16 * Math.sin(Math.min(1, t / S) * Math.PI) * 0.6; } else L.sample(c.c, u * D, P, 1, false); } }
    else if (a.state === 'dead') { this.go('dead', 0.06); L.sample('death', Math.min(L.dur('death') * 0.98, 0.15 + this.kt * 1.2), P, 1, false); } else if (a.state === 'hurt' || a.state === 'stagger') { this.go('hurt', 0.06); if (a.state === 'stagger') { L.sample('sneak', 0.3, P); L.sample('shake-off', this.kt * 0.8, P, 0.22); } else L.sample('idle-alert', this.time, P); P.p[1] = P.p[1]! - 0.14 * Math.sin(Math.min(1, a.t / Math.max(8, a.stun)) * Math.PI); }
    else { this.go('free', 0.15); const sp = Math.hypot(d.vx, d.vz); this.gait.write(this.body, L, d, dt, inFight ? 'idle-alert' : 'idle', inFight && sp < 2.4 ? 'walk' : 'walk', sp > 3.4 ? 'run' : 'trot', this.time, false); }
    for (const i of [0, 2]) P.p[i] = r0[i]! + Math.max(-0.12, Math.min(0.12, P.p[i]! - r0[i]!)); this.body.apply(dt * (a.freeze > 0 ? 0.05 : 1), null);
  }
  live(d: Drive, clip: string, dt: number, ground: GroundFn | null) { this.time += dt; this.place(d, ground, dt); this.go(clip, 0.3); if (Math.hypot(d.vx, d.vz) > 0.08) this.gait.write(this.body, this.lib, d, dt, 'idle', 'walk', 'trot', this.time, false); else this.lib.sample(clip, this.time, this.body.pose); this.body.apply(dt, null); }
  dispose() { this.body.dispose(); }
}
void lin; void tv; void U;
