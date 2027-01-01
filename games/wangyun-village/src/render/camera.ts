// 第三人稱相機：環繞、鎖定取景、遮擋、對話與過場機位、震動。
// 規矩：俯仰只改角度，不改距離；只有實牆、大石與山壁會把鏡頭推近，柱子、樹幹、家具交給 see.ts 淡出。
// 推近也有底線：看得見自己比什麼都重要。離牆太近時鏡頭改退到牆後，那道牆（整棟房子）由 see.ts 淡掉，不擠到主角臉上。
import * as THREE from 'three';
import type { Zone } from '../data/schema.ts';
import type { Space } from '../sim/space.ts';
import { steer } from '../sim/steer.ts';

export type Mode = 'follow' | 'talk' | 'shot' | 'doll';
/** 平時俯仰的範圍（弧度，正值是由上往下看）。拖到底也只有四十度出頭，不會翻到頭頂。 */
export const PITCH: Record<'out' | 'in', readonly [number, number]> = { out: [-0.14, 0.72], in: [-0.08, 0.42] };
/** 鏡頭到主角的距離：滾輪可調的範圍、室內的上限、戶外背後是牆時最近貼到多近。 */
export const DIST = { min: 2.6, max: 7, start: 4.4, room: 3.2, near: 1.05 };
/** 背後是陡坡時鏡頭會自己抬高，連同玩家的俯仰最多到這個角度。 */
const STEEP = 0.95, LIFTS = [0, 0.12, 0.24, 0.36, 0.48, 0.6, 0.72];
/** 室內的牆背面不畫，鏡頭可以退到牆外看進來：小房間裡也能維持固定距離。 */
export const OUTSIDE = 1.7;
/** 山壁的背面同樣不畫：貼著峭壁時鏡頭可以退進岩壁裡這麼深，不必擠到主角臉上。 */
const SINK = 1.5;
/** 實牆：鏡頭最近推到離主角 keep 公尺；再近就改退到牆後，最多深入 sink 公尺。 */
export const WALL = { keep: 2.4, sink: 2.1 };
/** 對話取景。over：靠在一人肩後看另一人（u 往後、v 往旁幾米）；two：從側面把兩人都收進來，一坐一站、台階上下時用；one：只拍說話的人（u 是偏離連線的角度），直式畫面塞不下兩人，或肩後都被擋住時用。 */
interface Way { kind: 'over' | 'two' | 'one'; side: number; u: number; v: number; /** 沒有東西礙事時的偏好 */ base: number }
const way = (kind: Way['kind'], u: number, v: number, base: number): Omit<Way, 'side'> => ({ kind, u, v, base });
const WAYS = [way('over', 0.3, 0.68, 0.9), way('over', 0.05, 0.95, 0.5), way('over', 1.15, 1.02, 0), way('over', 0.7, 1.2, 0), way('over', 1.5, 0.75, 0), way('two', 0, -0.75, -0.6), way('two', 0, 0.2, -0.6), ...[0.55, 0.35, 0.85, 1.2].map(u => way('one', u, 0, -1 - Math.abs(u - 0.55) * 0.6))];
const TALL_WAYS = [0.55, 0.35, 0.75, 0.95, 1.2, 1.5].map(u => way('one', u, 0, -Math.abs(u - 0.55) * 0.6));
/** 只拍一人時鏡頭離臉多遠；離地這麼高以下的東西不擋對話的視線。 */
const ONE = 1.95, EYE = 1.2;
const cl = THREE.MathUtils.clamp, damp = THREE.MathUtils.damp, smooth = THREE.MathUtils.smoothstep;
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
/** 機位是照橫式定的；直式照搬會切掉兩側的人物，把視野放寬到至少看得見原本一半的寬度。 */
const wider = (fov: number, aspect: number) => 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.max(1, 0.72 / aspect)) * 180 / Math.PI;
/** 一個鏡位：從 eye 看向 look，慢慢移到 eye2／look2。 */
export interface Pose { eye: THREE.Vector3; look: THREE.Vector3; fov: number; eye2?: THREE.Vector3; look2?: THREE.Vector3 }
/** 演出頁裡要看得見的人或物：位置與半徑。 */
export interface Keep { x: number; z: number; r: number }
/** 一頁裡的人物與道具。慢慢走的人取走了兩秒的位置；跑過去的只求開頭看得到。 */
export function keepers(q: { cast?: readonly { at: readonly [number, number]; go?: readonly [number, number] | undefined }[] | undefined; props?: readonly { x: number; z: number }[] | undefined }): Keep[] {
  return [...(q.cast ?? []).map(f => { const [u, v] = f.go ?? [0, 0], t = Math.hypot(u, v) > 1.2 ? 0 : 2; return { x: f.at[0] + u * t, z: f.at[1] + v * t, r: 0.42 }; }), ...(q.props ?? []).map(p => ({ x: p.x, z: p.z, r: 0.3 }))];
}
/** 直式畫面窄，照橫式的機位拍會把人切掉：先轉向他們，還裝不下才放寬視野（最多 GATHER 度）。原本對準的東西也算在內。回傳要轉多少弧度、視野幾度。 */
const GATHER = 80;
export function gather(eye: THREE.Vector3, look: THREE.Vector3, fov: number, aspect: number, keep: readonly Keep[]): [number, number] {
  const yaw = Math.atan2(look.x - eye.x, look.z - eye.z), half = Math.atan(Math.tan(fov * Math.PI / 360) * aspect); let lo = 0, hi = 0;
  for (const k of keep) { const d = Math.hypot(k.x - eye.x, k.z - eye.z), a = angDiff(yaw, Math.atan2(k.x - eye.x, k.z - eye.z)), m = Math.min(0.16, k.r / Math.max(d, 0.1)); if (Math.abs(a) < 1.2) { lo = Math.min(lo, a - m); hi = Math.max(hi, a + m); } }
  const need = (hi - lo) / 2; return need <= half ? [cl(0, hi - half, lo + half), fov] : [(lo + hi) / 2, Math.min(GATHER, Math.atan(Math.tan(need) / aspect) * 360 / Math.PI)];
}
export interface View { lock: THREE.Vector3 | null; space: Space | null; ground: (x: number, z: number) => number; zone: Pick<Zone, 'kind' | 'bounds'>; fight: boolean; auto: boolean; height?: number }
/** 從主角指向鏡頭的方向。 */
const aim = (yaw: number, pitch: number) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
export class Rig {
  yaw = Math.PI / 2; pitch = 0.16; /** 玩家用滾輪選的距離。 */ wantDist = DIST.start; mode: Mode = 'follow'; private pos = new THREE.Vector3(); private look = new THREE.Vector3(); private sh = 0; private seed = 0; private kick = new THREE.Vector3(); fov = 50; private snap = true; private near = 1; private room = 9; shake01 = 1; private range = PITCH.out;
  shot: Pose & { dur: number; t: number; /** 直式另取的機位 */ tall?: Pose; /** 直式時也要看得見的人與物 */ keep?: Keep[] } | null = null; talk: { a: THREE.Vector3; b: THREE.Vector3; speaker: 'a' | 'b' } | null = null; private side = 1; private idle = 9;
  constructor(public cam: THREE.PerspectiveCamera) {}
  /** 玩家轉動視角（弧度）。 */
  orbit(dx: number, dy: number) { this.yaw -= dx; this.pitch = cl(this.pitch + dy, this.range[0], this.range[1]); this.idle = 0; }
  zoom(d: number) { this.wantDist = cl(this.wantDist * (1 + d), DIST.min, DIST.max); }
  shake(k: number, dx = 0, dz = 0) { this.sh = Math.min(1, this.sh + k * this.shake01); this.kick.x += dx * k * 0.10 * this.shake01; this.kick.z += dz * k * 0.10 * this.shake01; }
  /** 鏡頭收緊：視野窄 deg 度、往前 near 成，停 hold 秒再放開；負的度數是放寬，給衝刺與閃避。直式畫面窄，收得少一點，兩個人才都留在框裡。跟震動同一個設定，關掉就都不動。 */
  punch(deg: number, near = 0, hold = 0) { const k = this.shake01 * (deg > 0 ? cl(this.cam.aspect / 1.2, 0.5, 1) : 1); if (this.push.t > 0 && Math.abs(deg * k) < Math.abs(this.push.deg)) return; /* 正在收緊時，較輕的一下不會把它打斷 */ this.push = { deg: deg * k, near: near * k, t: Math.max(0.05, hold) }; }
  private push = { deg: 0, near: 0, t: 0 }; private zoomK = 0; private nearK = 0; private base = 50;
  cut() { this.snap = true; }
  /** 搖桿「前」所指的方向：平時是鏡頭朝向，鎖定時是正對手。 */ get moveYaw() { return (this.facing ?? this.yaw) + (this.carry?.turn ?? 0); } private facing: number | null = null; private ls = 1; private lift = 0; private wide = false; private stuck = 0; private hold = 0;
  /** 面向移動方向的水平角：相機空間輸入 → 世界方向。 */
  move(x: number, y: number): [number, number] {
    const l = Math.hypot(x, y); if (this.fresh) { this.fresh = false; this.carry = l > 0.3 ? { x: x / l, y: y / l, turn: Math.atan2(x, y) } : null; }
    const c = this.carry; if (c && (l < 0.3 || (x * c.x + y * c.y) / l < 0.9)) this.carry = null; return steer(this.moveYaw, x, y);
  }
  /** 走進另一個地方：鏡頭站到身後。還按著的方向一律當作「往前走」，不會因為鏡頭換了邊就掉頭走回門裡；放開或換個方向才照新鏡頭算。 */
  arrive(face: number) { this.yaw = face + Math.PI; this.pitch = 0.14; this.mode = 'follow'; this.carry = null; this.fresh = true; this.cut(); } private fresh = false; private carry: { x: number; y: number; turn: number } | null = null;
  /** 布招、晾布等只擋視線的東西。 */
  veils: { x: number; y: number; z: number; rot: number; w: number; h: number }[] = [];
  private way: Way = { ...WAYS[0]!, side: 1 }; private upright = false; private stay = false; private where: [Space | null, readonly number[] | null] = [null, null];
  /** 兩人的鏡頭都站在連線的同一側，切換說話的人時視線方向才接得上。回傳機位、注視點、視角，以及鏡頭靠在誰身邊（被擋住時往誰那裡縮）。 */
  private frame(w: Way, onB: boolean, a: THREE.Vector3, b: THREE.Vector3, tall: boolean): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; from: THREE.Vector3 } {
    const p = onB ? a : b, q = onB ? b : a, d = b.clone().sub(a).setY(0).normalize(), n = new THREE.Vector3(d.z, 0, -d.x).multiplyScalar(w.side), look = q.clone();
    if (w.kind === 'one') { look.y -= tall ? 0.20 : 0.09; return { eye: q.clone().addScaledVector(d, Math.cos(w.u) * (onB ? -ONE : ONE)).addScaledVector(n, Math.sin(w.u) * ONE).setY(q.y + 0.03), look, fov: tall ? 32 : 20, from: q }; }
    if (w.kind === 'two') {
      const lo = Math.min(a.y, b.y);
      look.copy(a).lerp(b, onB ? .53 : .47);
      const eye = look.clone().addScaledVector(n, 1.55).addScaledVector(d, (onB ? -.7 : .7) * w.v).setY(lo + .34);
      look.y = (lo + q.y) / 2 - .27;
      // 站位隔著桌子或高低差大時，避免旁聽者只剩半張臉貼在畫面邊緣。
      const aspect = this.cam.aspect;
      const fov = Math.max(36, 2 * Math.atan((.55 * a.distanceTo(b) + .25) / (1.55 * aspect)) * 180 / Math.PI);
      return { eye, look, fov, from: p };
    }
    // 越肩鏡頭保留原本避障的站位，依頭部距離調鏡頭焦距，讓正說話的人佔約三分之一畫高。
    const eye = p.clone().addScaledVector(d, onB ? -w.u : w.u).addScaledVector(n, w.v).setY(p.y * 0.35 + q.y * 0.65 + 0.05);
    const fov = cl(Math.atan(.345 / eye.distanceTo(q)) * 360 / Math.PI, 15, 31);
    look.addScaledVector(n, -.10); look.y -= .095;
    return { eye, look, fov, from: p };
  }
  /** 有東西擋著就把機位往 from 那邊收，在屋裡不穿牆；只拍一人時改用視角補回來，臉不會因此變大。回傳收到幾成。 */
  private seat(f: { eye: THREE.Vector3; fov: number; from: THREE.Vector3 }, one: boolean, [space, room]: [Space | null, readonly number[] | null]): number {
    const e = f.eye, o = f.from, k = space ? space.raycast(o.x, o.z, e.x, e.z, 0.12, EYE) : 1; e.x = o.x + (e.x - o.x) * k; e.z = o.z + (e.z - o.z) * k; if (room) { e.x = cl(e.x, room[0]! + 0.04, room[2]! - 0.04); e.z = cl(e.z, room[1]! + 0.04, room[3]! + 0.06); e.y = cl(e.y, 0.4, 2.75); }
    const d = Math.hypot(e.x - o.x, e.z - o.z); if (one && d < ONE - 0.01) f.fov = Math.min(62, Math.atan(Math.tan(f.fov * Math.PI / 360) * ONE / Math.max(0.5, d)) * 360 / Math.PI); return k;
  }
  /** 說話的人頭頂留在畫面裡（站在台階上也一樣），左右落在畫面半寬的 lo..hi 之間；選項固定排在右側，臉要讓開。 */
  private headroom(eye: THREE.Vector3, look: THREE.Vector3, q: THREE.Vector3, fov: number, lo: number, hi: number) {
    const l = Math.hypot(look.x - eye.x, look.z - eye.z) || 1, fx = (look.x - eye.x) / l, fz = (look.z - eye.z) / l, dx = q.x - eye.x, dz = q.z - eye.z, t = dx * fx + dz * fz, half = Math.tan(fov * Math.PI / 360) * this.cam.aspect * t, r = (dx * -fz + dz * fx) / half, x = cl(r, lo, hi) * half;
    if (t > 0.2 && (r < lo || r > hi)) { look.x = q.x + fz * x; look.z = q.z - fx * x; } const up = Math.atan2(q.y + 0.16 - eye.y, Math.max(0.3, Math.hypot(dx, dz))) - fov * Math.PI / 450; look.y = Math.max(look.y, eye.y + Math.tan(up) * Math.hypot(look.x - eye.x, look.z - eye.z));
  }
  private get tallView() { return this.cam.aspect < 0.95; }
  private veiled(a: THREE.Vector3, b: THREE.Vector3): boolean { for (const v of this.veils) { const c = Math.cos(v.rot), s = Math.sin(v.rot), l = (p: THREE.Vector3) => [(p.x - v.x) * c - (p.z - v.z) * s, (p.x - v.x) * s + (p.z - v.z) * c] as const, [ax, az] = l(a), [bx, bz] = l(b); if (Math.abs(az) < 0.3 && Math.abs(ax) < v.w / 2 + 0.25 || Math.abs(bz) < 0.45 && Math.abs(bx) < v.w / 2 + 0.35) return true; if (az * bz > 0) continue; const t = az / (az - bz), x = ax + (bx - ax) * t, y = a.y + (b.y - a.y) * t; if (Math.abs(x) < v.w / 2 + 0.3 && y < v.y + 0.35 && y > v.y - v.h - 0.35) return true; } return false; }
  /** 細柱、竹竿、小樹擋不住鏡頭，卻會剛好豎在臉前面，或貼著鏡頭佔掉半個畫面。 */
  private posted(e: THREE.Vector3, q: THREE.Vector3, space: Space): boolean {
    const dx = q.x - e.x, dz = q.z - e.z, l = Math.hypot(dx, dz) || 1; return space.circles.some(c => { if (c.r >= 0.35 || c.h < 1.6) return false; const ux = c.x - e.x, uz = c.z - e.z, t = (ux * dx + uz * dz) / (l * l); return Math.hypot(ux, uz) < c.r + 0.15 || (t > 0 && t < 0.97 && Math.abs(ux * dz - uz * dx) / l < c.r + 0.08 + 0.12 * t); });
  }
  /** 畫面上正拍著誰：對焦與補光跟著這張臉。 */
  get face(): THREE.Vector3 | null { return this.talk && (this.talk.speaker === 'b' || this.stay ? this.talk.b : this.talk.a); }
  get talkSide() { return this.way.side; }
  /** 每種取景、左右兩側都試一遍，比的是收過之後實際落腳的機位：看得見臉、不貼臉、兩人中間沒杵著東西的優先。 */
  startTalk(a: THREE.Vector3, b: THREE.Vector3, space: Space | null, room: readonly number[] | null = null) {
    this.talk = { a: a.clone(), b: b.clone(), speaker: 'b' }; this.mode = 'talk'; this.where = [space, room]; const tall = this.upright = this.tallView, high = Math.abs(a.y - b.y) > 0.35; // 低頭工作的站姿，仍優先正面越肩
    let best = -1e9;
    for (const c of tall ? TALL_WAYS : WAYS) for (const side of [1, -1]) {
      const w: Way = { ...c, side }; let v = c.kind === 'two' && high ? .42 : c.base, back = 0;
      for (const onB of [true, false]) {
        const f = this.frame(w, onB, a, b, tall), q = onB ? b : a, k = this.seat(f, c.kind === 'one', this.where), e = f.eye; let bad = 3 * (1 - k) + 1.7 * Math.max(0, 1.5 - Math.hypot(e.x - q.x, e.z - q.z));
        if (space) { bad += 4 * (1 - space.raycast(q.x, q.z, e.x, e.z, 0.1, EYE)); if (c.kind !== 'one' && space.raycast((a.x + b.x) / 2, (a.z + b.z) / 2, e.x, e.z, 0.1, EYE) < 1) bad += 0.8; } if (this.veiled(e, q) || (space && this.posted(e, q, space))) bad += 3;
        v -= onB ? bad * 2 : Math.min(1.5, bad); if (!onB) back = bad; else v -= Math.abs(angDiff(this.yaw, Math.atan2(e.x - b.x, e.z - b.z))) * 0.3;
      }
      if (v > best) { best = v; this.way = w; this.stay = back > 1.5; } // 拍不到主角就不切過去，留在對方臉上
    }
  }
  update(dt: number, hero: THREE.Vector3, vel: THREE.Vector3, o: View) {
    const indoor = o.zone.kind === 'interior'; let eye = new THREE.Vector3(), look = new THREE.Vector3(), fov = this.fov, rate = 14; this.idle += dt;
    { /* 收緊要快、放開要慢 */ const P = this.push, on = (P.t -= dt) > 0 && this.mode === 'follow', z = on ? P.deg : 0, n = on ? P.near : 0; this.zoomK = this.snap ? 0 : damp(this.zoomK, z, Math.abs(z) > Math.abs(this.zoomK) || z * this.zoomK < 0 ? 24 : 7, dt); this.nearK = this.snap ? 0 : damp(this.nearK, n, n > this.nearK ? 18 : 6, dt); }
    if (this.mode === 'shot' && this.shot) {
      const s = this.shot, tall = this.tallView, p = (tall && s.tall) || s, e2 = p.eye2 ?? p.eye, l2 = p.look2 ?? p.look; s.t += dt; const k0 = cl(s.t / Math.max(0.01, s.dur), 0, 1), k = k0 * k0 * (3 - 2 * k0); eye.lerpVectors(p.eye, e2, k); look.lerpVectors(p.look, l2, k); fov = wider(p.fov, this.cam.aspect);
      if (tall && s.keep?.length) { // 起訖兩個機位各算一次：轉向跟著走，視野取大的固定住，才不會邊推邊放
        const A = this.cam.aspect, [t0, f0] = gather(p.eye, p.look, fov, A, s.keep), [t1, f1] = gather(e2, l2, fov, A, s.keep), q = t0 + (t1 - t0) * k, dx = look.x - eye.x, dz = look.z - eye.z; fov = Math.max(f0, f1); look.x = eye.x + dx * Math.cos(q) + dz * Math.sin(q); look.z = eye.z + dz * Math.cos(q) - dx * Math.sin(q);
      }
      this.pos.copy(eye); this.look.copy(look); }
    else if (this.mode === 'talk' && this.talk) {
      if (this.upright !== this.tallView) { const w = this.talk.speaker; this.startTalk(this.talk.a, this.talk.b, ...this.where); this.talk.speaker = w; } // 說到一半把手機轉了個方向
      const { a, b } = this.talk, onB = this.face === b, f = this.frame(this.way, onB, a, b, this.upright); this.seat(f, this.way.kind === 'one', this.where); ({ eye, look, fov } = f); rate = 5; const right = this.upright || !onB ? 0.62 : this.way.kind === 'two' ? 0.18 : -0.1; this.headroom(eye, look, onB ? b : a, fov, -0.62, right); this.ease(eye, look, dt, rate);
    } else {
      [eye, look] = this.follow(dt, hero, vel, o, indoor); if (indoor) fov += 6;
      /* 從對話切回來：帶著剛才的機位慢慢歸零，平時轉動視角則不拖泥帶水 */ if (this.was !== 'follow' && !this.snap && this.pos.distanceTo(eye) < 14) { this.offP.copy(this.pos).sub(eye); this.offL.copy(this.look).sub(look); } if (this.snap) { this.offP.set(0, 0, 0); this.offL.set(0, 0, 0); }
      this.offP.multiplyScalar(Math.exp(-dt * 7)); this.offL.multiplyScalar(Math.exp(-dt * 8)); this.pos.copy(eye).add(this.offP); this.look.copy(look).add(this.offL);
    }
    this.was = this.mode; this.sh = Math.max(0, this.sh - dt * 2.6); this.kick.multiplyScalar(Math.exp(-dt * 9)); this.seed += dt * 34; const s2 = this.sh * this.sh, n = (i: number) => Math.sin(this.seed * (1 + i * 0.31) + i * 7.7) * Math.cos(this.seed * 0.73 + i * 3.1); const c = this.cam; c.position.copy(this.pos).add(this.kick); c.position.x += n(1) * s2 * 0.16; c.position.y += n(2) * s2 * 0.14; c.lookAt(this.look.x + n(3) * s2 * 0.12, this.look.y + n(4) * s2 * 0.12, this.look.z); c.rotateZ(n(5) * s2 * 0.03); this.base = this.snap ? fov : damp(this.base, fov, 9, dt); const f = this.base - this.zoomK; if (Math.abs(c.fov - f) > 0.01) { c.fov = f; c.updateProjectionMatrix(); } this.snap = false; c.updateMatrixWorld();
  }
  private was: Mode = 'follow'; private offP = new THREE.Vector3(); private offL = new THREE.Vector3();
  /** 平滑後的水平角、俯仰、距離、注視點。分開平滑，甩得再快鏡頭也沿著圓弧走，不會抄近路忽遠忽近。 */
  private sy = Math.PI / 2; private sp = 0.16; private sd = DIST.start; private at = new THREE.Vector3(); private lead = new THREE.Vector3(); private lockK = 0; private foe = new THREE.Vector3();
  private follow(dt: number, hero: THREE.Vector3, vel: THREE.Vector3, o: View, indoor: boolean): [THREE.Vector3, THREE.Vector3] {
    const R = indoor ? PITCH.in : PITCH.out, ex = (l: number) => (this.snap ? 1 : 1 - Math.exp(-dt * l)), h = o.height ?? 1.7, lk = o.lock; this.range = R; let far = Math.min(this.wantDist, indoor ? DIST.room : DIST.max);
    if (lk) far = this.duel(dt, hero, lk, o, indoor); else { this.facing = null; if (o.auto && this.idle > 1.6 && vel.length() > 1.2) { const da = angDiff(this.yaw, Math.atan2(-vel.x, -vel.z)); if (Math.abs(da) < 2.4) this.yaw += da * (1 - Math.exp(-dt * 0.9)); } }
    this.sy += angDiff(this.sy, this.yaw) * ex(28); this.sp += (cl(this.pitch, R[0], R[1]) - this.sp) * ex(28); this.sd += (far - this.sd) * ex(lk ? 2.4 : 6);
    // 注視點：水平跟得緊、上下跟得鬆；跑動時往前多看一點，交手時不加，免得閃避時晃
    this.lockK = this.snap ? +!!lk : damp(this.lockK, lk ? 1 : 0, 6, dt); if (lk) this.foe.copy(lk).setY(lk.y + 0.9); const run = lk || o.fight || indoor || vel.length() > 7 ? 0 : 0.17; this.lead.x += (vel.x * run - this.lead.x) * ex(3); this.lead.z += (vel.z * run - this.lead.z) * ex(3);
    const K = this.lockK, t = new THREE.Vector3(hero.x + this.lead.x, hero.y + h * (0.86 - 0.2 * K), hero.z + this.lead.z); if (K > 0.001) t.lerp(this.foe, 0.24 * K); const kh = this.at.distanceTo(t) > 6 ? 1 : ex(13); this.at.x += (t.x - this.at.x) * kh; this.at.z += (t.z - this.at.z) * kh; this.at.y += (t.y - this.at.y) * (kh === 1 ? 1 : ex(9));
    /* 流光那種一瞬六公尺的位移，平滑會落後到主角衝出畫面（直式尤其窄）：落後有上限，橫向留得下整個人——衝刺時身體比腳再往前探出八十幾公分 */
    { const rx = Math.cos(this.sy), rz = -Math.sin(this.sy), dx = t.x - this.at.x, dz = t.z - this.at.z, s = dx * rx + dz * rz, f = dx * -rz + dz * rx, of = f - cl(f, -1.5, 0.6), half = Math.max(1, this.sd * this.near - Math.max(0, f - of)) * Math.tan(this.cam.fov * Math.PI / 360) * this.cam.aspect, room = Math.max(Math.abs(this.beside) + 0.02, Math.min(half * 0.5, half - 0.85)), os = s - cl(s, this.beside - room, this.beside + room); this.at.x += rx * os - rz * of; this.at.z += rz * os + rx * of; }
    // 主角略偏左，看得到前方；背後沒有空間時再往旁邊讓一些、鏡頭略抬。直式畫面窄，偏得少
    const tight = cl((1 - this.room / 2.5) / 0.55, 0, 1), rx = Math.cos(this.sy), rz = -Math.sin(this.sy), a = this.at; let side = ((indoor ? 0.22 : 0.36) + 0.46 * tight) * (1 - 0.6 * K) * cl(this.cam.aspect / 1.2, 0.35, 1); side = Math.min(side, 0.45 * this.room * Math.tan(this.cam.fov * Math.PI / 360) * this.cam.aspect); /* 鏡頭貼得近時別把主角推到畫面邊上 */
    if (!indoor) { if (o.space) side = Math.max(0, Math.min(side, (side + 0.3) * o.space.sight(a.x, a.y, a.z, a.x + rx * (side + 0.3), a.y, a.z + rz * (side + 0.3), 0) - 0.3)); while (side > 0 && o.ground(a.x + rx * (side + 0.2), a.z + rz * (side + 0.2)) > a.y - 0.2) side = Math.max(0, side - 0.08); } /* 旁邊就是牆或山壁：注視點不能跑進去 */ side = this.beside = this.snap ? side : damp(this.beside, side, side < this.beside ? 14 : 4, dt);
    const p = new THREE.Vector3(a.x + rx * side, a.y + 0.16 * tight, a.z + rz * side), D = this.sd; let k = 1, sunk = 0, wall = 1;
    if (indoor) {
      /* 正對著牆退出去看不出破綻；斜著退，畫面旁邊會露出屋外的黑。越斜就越往屋裡平移，視線方向不變，只是主角偏向靠牆那一側 */
      const d = aim(this.sy, this.sp), flat = Math.hypot(d.x, d.z), [x0, z0, x1, z1] = o.zone.bounds, w = Math.tan(this.cam.fov * Math.PI / 360) * this.cam.aspect, s = w / Math.hypot(1, w); this.lift = 0;
      const inside = (at: number, q: number, lo: number, hi: number) => { const out = q > 0 ? at + q * D - hi : lo - at - q * D, over = out - OUTSIDE * smooth(Math.abs(q) / flat, s * 0.72, s * 1.15); return over > 0 ? at - Math.sign(q) * over : at; }; p.x = inside(p.x, d.x, x0, x1); p.z = inside(p.z, d.z, z0, z1);
    }
    else {
      // 背後是上坡：先抬高越過坡面；怎麼抬都過不去就挑看得最遠的角度，再拉近。背後是石壁就別抬，平平地退進去
      let up = 0, bs = -1, close = false; for (const q of LIFTS) { if (q && this.sp + q > STEEP) break; const r = this.reach(p, this.sy, this.sp + q, D, o), clear = r >= 0.98 || r >= this.wallAt - 0.02, v = r - q * 0.3; if (!q) close = this.behind; if (clear) { up = q; close = false; break; } if (v > bs) { bs = v; up = q; } } if (close) up = 0;
      this.lift = this.snap ? up : damp(this.lift, up, up > this.lift ? 6 : 1.6, dt); const pt = this.sp + this.lift; k = this.reach(p, this.sy, pt, D, o); sunk = this.sunk; wall = this.wallAt;
      /* 兩側各探兩條：快轉到牆邊時提早開始靠近，不會忽然跳進去 */ for (const q of [0.11, 0.22]) for (const s of [-1, 1]) k = Math.min(k, this.reach(p, this.sy + q * s, pt, D, o) + q * 3.2);
    }
    this.near = this.snap ? k : k < this.near ? this.near + (k - this.near) * ex(20) : damp(this.near, k, 2.4, dt); const len = Math.min(Math.max(DIST.near, D * this.near), D * wall), eye = p.clone().addScaledVector(aim(this.sy, this.sp + this.lift), Math.max(Math.min(len, 1.7), len * (1 - this.nearK)));
    /* 退進土裡時要整個在地面以下（背面不畫，看得穿）；剛好卡在地表會被草皮蓋掉半個畫面 */ const gy = indoor ? 0 : o.ground(eye.x, eye.z); eye.y = indoor ? Math.max(eye.y, 0.4) : sunk > 0.05 && gy > hero.y + 1 ? Math.max(hero.y + 0.6, Math.min(eye.y, gy - 0.35)) : Math.max(eye.y, gy + 0.35); this.room = this.snap ? len : damp(this.room, len, 5, dt); return [eye, p];
  }
  /** 從注視點朝 (水平角, 俯仰) 退 D 公尺，碰到實牆、大石或地面前能退多遠（0..1）。離牆太近、或背後是陡壁，可以再退進去一段。 */
  private reach(p: THREE.Vector3, yaw: number, pitch: number, D: number, o: View): number {
    const d = aim(yaw, pitch).multiplyScalar(D), G = o.ground, raw = o.space ? o.space.sight(p.x, p.y, p.z, p.x + d.x, p.y + d.y, p.z + d.z, 0.24) : 1, top = Math.max(raw, Math.min(1, WALL.keep / D, raw + WALL.sink / D));
    // 村外草坡是凸面，肩線看得過去，衣襬仍可能被土坡截斷。人這端往下多查到腰，鏡頭端仍留 35 cm。
    const waist = o.zone.kind === 'village' ? 0.64 : 0;
    const low = (q: number) => p.y + d.y * q < G(p.x + d.x * q, p.z + d.z * q) + 0.35 + waist * (1 - q);
    this.wallAt = top; this.behind = top > raw; this.sunk = 0;
    for (let i = 1, a = 0; i <= 10; i++) { const q = Math.min(top, i / 10); if (low(q)) { let b = q; for (let j = 0; j < 4; j++) { const m = (a + b) / 2; if (low(m)) b = m; else a = m; } const x = p.x + d.x * b, z = p.z + d.z * b, g = Math.hypot(G(x + 0.4, z) - G(x - 0.4, z), G(x, z + 0.4) - G(x, z - 0.4)) / 0.8; this.sunk = Math.min(top - a, SINK / D) * smooth(g, 0.9, 1.7) * D; return a + this.sunk / D; } if (q >= top) break; a = q; } return top;
  }
  private sunk = 0; private behind = false; private beside = 0.36;
  private wallAt = 1;
  /** 鎖定對手：斜後方取景，越近讓得越開，主角才不會擋住對手。回傳想要的距離。 */
  private duel(dt: number, hero: THREE.Vector3, lk: THREE.Vector3, o: View, indoor: boolean): number {
    const dx = lk.x - hero.x, dz = lk.z - hero.z, d = Math.hypot(dx, dz), base = Math.atan2(-dx, -dz), cur = angDiff(base, this.yaw), slim = cl(this.cam.aspect / 1.3, 0.5, 1), o1 = cl(1.0 - d * 0.13, 0.24, 0.76) * slim, off = (w: boolean) => (w ? 1.2 * slim : o1), far = cl(4.7 + d * 0.16, 4.7, 6.6); this.facing = base;
    /* 往現在比較靠近的那側讓 */ this.hold -= dt; if (cur * this.ls < -0.2 && this.hold <= 0) this.ls = -this.ls;
    if (!indoor) { /* 背後是山壁：與其貼到主角臉上，不如繞到另一側，或轉到兩人的側面 */
      const p = new THREE.Vector3(hero.x, hero.y + 1.15, hero.z), clear = (y: number) => this.reach(p, y, this.pitch + 0.2, far, o), now = clear(base + off(this.wide) * this.ls); this.stuck = now < 0.6 ? this.stuck + dt : 0;
      if (this.stuck > 0.15) { let best = now + 0.15, bl = this.ls, bw = this.wide; for (const l of [this.ls, -this.ls]) for (const w of [false, true]) { const k = clear(base + off(w) * l); if (k > best) { best = k; bl = l; bw = w; } } this.ls = bl; this.wide = bw; this.hold = 1.5; this.stuck = 0; }
      else if (this.wide && this.hold <= 0 && clear(base + o1 * this.ls) > 0.9) this.wide = false;
    }
    const da = angDiff(this.yaw, base + off(this.wide) * this.ls); if (Math.abs(da) > 0.1) this.yaw += da * (1 - Math.exp(-dt * 4.2)); this.pitch = damp(this.pitch, cl(0.36 - d * 0.012, 0.18, 0.36), 2.4, dt); return far;
  }
  private ease(eye: THREE.Vector3, look: THREE.Vector3, dt: number, rate: number) { if (this.snap || this.pos.distanceTo(eye) > 14) { this.pos.copy(eye); this.look.copy(look); return; } const k = 1 - Math.exp(-dt * rate); this.pos.lerp(eye, k); this.look.lerp(look, Math.min(1, k * 1.25)); }
}
