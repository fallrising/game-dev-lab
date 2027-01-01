// 相機規矩（試玩報告 P1-6）：俯仰夾在合理範圍且不改變距離、實牆才推近鏡頭而且有底線、柱子與樹幹不推、室內不貼臉、鎖定時兩人都在畫面裡。
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DIST, keepers, PITCH, Rig, WALL, type View } from '../src/render/camera.ts';
import { bankBox, shrineBank, crosses, goneAt, seeGlow, seeUpdate, wallBox, type SeeBox } from '../src/render/see.ts';
import { U } from '../src/render/shared.ts';
import { poseOf, SHOTS } from '../src/render/shots.ts';
import { layoutOf, spaceOf } from '../src/sim/layout.ts';
import { WALLS } from '../src/sim/mason.ts';
import { Space } from '../src/sim/space.ts';
import { DATA } from './helpers.ts';

const flat = () => 0, DT = 1 / 60, still = new THREE.Vector3();
const OPEN = { kind: 'village', bounds: [-60, -60, 60, 60] } as View['zone'], ROOM = { kind: 'interior', bounds: [-4.5, -3.8, 4.5, 3.8] } as View['zone'];
const view = (o: Partial<View> = {}): View => ({ lock: null, space: null, ground: flat, zone: OPEN, fight: false, auto: false, height: 1.7, ...o });
function rig(aspect = 16 / 9): Rig { const r = new Rig(new THREE.PerspectiveCamera(50, aspect, 0.1, 200)); r.shake01 = 0; return r; }
const run = (r: Rig, hero: THREE.Vector3, v: View, n = 90, vel = still) => { for (let i = 0; i < n; i++) r.update(DT, hero, vel, v); };
/** 鏡頭到注視點（主角肩上）的距離。 */
const dist = (r: Rig, hero: THREE.Vector3) => r.cam.position.distanceTo(new THREE.Vector3(hero.x, hero.y + 1.7 * 0.86, hero.z));
const elev = (r: Rig) => { const d = r.cam.getWorldDirection(new THREE.Vector3()); return -Math.asin(d.y); };
const lab = (c: ConstructorParameters<typeof Space>[0]) => new Space(c, flat, () => true);

describe('跟隨', () => {
  it('背貼著實牆、鏡頭又往牆那側轉：不擠到臉上，改退到牆後，那道牆同時讓開', () => {
    const s = lab([{ box: [0, -3, 12, 6], h: 5, wall: true }]), w = s.boxes[0]!, core = [w.x, w.z, w.c, w.s, w.hw, w.hd, w.top] as const;
    for (const gap of [0.42, 0.7, 1, 1.6, 2.2]) for (let off = -1.3; off <= 1.3; off += 0.26) { const r = rig(), h = new THREE.Vector3(0, 0, gap), at = `離牆 ${gap} 米、偏 ${off.toFixed(2)}`; r.yaw = Math.PI + off; run(r, h, view({ space: s }), 60); const c = r.cam.position; expect(dist(r, h), at).toBeGreaterThan(WALL.keep - 0.25); expect(c.z, at).toBeGreaterThan(-WALL.sink); if (c.z < 0) expect(crosses([...core], c.x, c.y, c.z, h.x, h.y + 1.3, h.z), at).toBe(true); }
    const r = rig(), h = new THREE.Vector3(0, 0, 3.4); r.yaw = Math.PI; run(r, h, view({ space: s }), 60); expect(r.cam.position.z, '離牆還夠遠就留在牆外').toBeGreaterThan(0.1); expect(crosses([...core], r.cam.position.x, r.cam.position.y, r.cam.position.z, h.x, h.y + 1.3, h.z)).toBe(false);
  });
  it('兩座村子裡貼著任何一道牆、朝任何方向：鏡頭離得夠遠，頭到腰都在畫面裡，也不會半埋在地表', () => {
    for (const id of ['village', 'mason']) { const z = DATA.zones[id]!, s = spaceOf(id, z), G = s.height; let n = 0;
      for (const b of s.boxes) if (b.wall) for (const [u, v] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0.8, 1], [-0.8, -1]] as const) {
        const a = u * b.hw + (v ? 0 : Math.sign(u) * 0.4), d = v ? v * b.hd + Math.sign(v) * 0.4 : 0, x = b.x + a * b.c + d * b.s, zz = b.z - a * b.s + d * b.c; if (!s.walkable(x, zz) || Math.hypot(...((m: { x: number; z: number }) => [m.x - x, m.z - zz] as const)(s.move(x, zz, 0, 0, 0.36))) > 0.02) continue;
        for (const aspect of [16 / 9, 390 / 844]) for (let i = 0; i < 8; i++) { const r = rig(aspect), h = new THREE.Vector3(x, G(x, zz), zz), at = `${id} (${x.toFixed(1)}, ${zz.toFixed(1)}) ${i} ${aspect.toFixed(2)}`; r.yaw = i / 8 * Math.PI * 2; run(r, h, view({ space: s, ground: G, zone: z }), 4); r.cam.updateMatrixWorld(); const c = r.cam.position; n++; expect(dist(r, h), at).toBeGreaterThan(1.6); for (const y of [0.95, 1.65]) { const q = h.clone().setY(h.y + y).project(r.cam); expect(Math.max(Math.abs(q.x), Math.abs(q.y)), at).toBeLessThan(1); } expect(Math.abs(c.y - G(c.x, c.z)), at).toBeGreaterThan(0.3); } } expect(n, id).toBeGreaterThan(200); }
  });
  it('流光一瞬衝出六公尺，不管往哪個方向，主角都留在畫面裡（直式也是）', () => {
    for (const aspect of [16 / 9, 9 / 16, 9 / 19.5]) for (let dir = 0; dir < 6.28; dir += 0.52) {
      const r = rig(aspect), h = new THREE.Vector3(), v = view({ fight: true }); run(r, h, v, 60);
      for (let i = 0; i < 40; i++) { if (i < 10) h.add(new THREE.Vector3(Math.sin(dir) * 0.6, 0, Math.cos(dir) * 0.6)); r.update(DT, h, i < 10 ? new THREE.Vector3(Math.sin(dir) * 36, 0, Math.cos(dir) * 36) : still, v); const lean = i < 10 ? 0.6 : 0, q = new THREE.Vector3(h.x + Math.sin(dir) * lean, h.y + 0.9, h.z + Math.cos(dir) * lean), d = q.distanceTo(r.cam.position); /* 衝刺姿勢：胸口在腳前六十公分 */ q.project(r.cam); expect(Math.abs(q.x), `寬高比 ${aspect.toFixed(2)} 方向 ${dir.toFixed(2)} 第 ${i} 格`).toBeLessThan(0.95); expect(d).toBeGreaterThan(1.5); }
    }
  });
});
describe('讓開', () => {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** 牆面在 z = 0 的一棟房子，淡到穩定之後交給著色器的外框：kind 1 是整棟淡掉幾成，2 是保持完整的牆身。 */
  const settle = (eye: THREE.Vector3, hero: THREE.Vector3, q: SeeBox = wallBox(new Float32Array(0), 0, 0, [0, -3, 1, 0, 6, 3, 5], 0.3)) => { U.uSeeK.value = 1; for (let i = 0; i < 60; i++) seeUpdate([q], eye, hero, 1 / 30); return Array.from({ length: U.uSeeN.value }, (_, i) => ({ kind: U.uSeeB.value[i]!.z, w: U.uSeeB.value[i]!.w, hz: +U.uSeeB.value[i]!.y.toFixed(2), top: U.uSeeY.value[i]!.y })); };
  it('沿著牆走，牆是完整的，不會在旁邊化出一個洞', () => {
    for (const z of [0.3, 0.42, 0.7, 1]) expect(settle(V(-4, 2, z), V(0, 0, 0.42)), `鏡頭離牆 ${z} 米`).toEqual([{ kind: 2, w: 0, hz: 3.2, top: 5 }]);
    expect(settle(V(-4, 2, 4), V(0, 0, 4)), '離牆還遠就不必理會').toEqual([]);
  });
  it('牆真的擋住主角才整棟淡掉，走出來又恢復完整', () => { expect(settle(V(0, 2, -2), V(0, 0, 0.42))).toEqual([{ kind: 1, w: 1, hz: 3.05, top: 5.1 }]); expect(settle(V(0, 2, 4), V(0, 0, 0.42)).map(q => q.kind)).toEqual([2]); });
  it('牆上的字畫：沿牆走時留著，鏡頭退到牆後才讓開；站在路中間的木牌照樣要讓', () => {
    const plate = (hz: number): SeeBox => ({ x: 0, z: 0, c: 1, s: 0, hx: 0.4, hz, y0: 0.9, y1: 2.6, w: 0 }), fade = (eye: THREE.Vector3, hero: THREE.Vector3, hz = 0.06) => { const q = plate(hz); settle(eye, hero, q); return q.w; };
    expect(fade(V(-0.6, 1.9, 0.4), V(3, 0, 0.42)), '貼著字畫走過').toBe(0); expect(fade(V(0, 1.9, -1.2), V(0, 0, 0.5)), '鏡頭在牆的另一面').toBe(1); expect(fade(V(-0.6, 1.9, 0.4), V(3, 0, 0.42), 0.3), '有厚度的東西貼在鏡頭旁').toBe(1);
  });
  it('房子整棟淡掉時，掛在屋上的燈連光暈一起消失，別處的燈不受影響', () => {
    const eye = V(0, 2, -7), hero = V(0, 0, 0.42), lamp = [3, 2.4, -0.2] as const, away = [9, 2.4, 6] as const;
    settle(eye, hero); expect(goneAt(...lamp)).toBe(1); expect(seeGlow(...lamp, eye, hero)).toBe(0); expect(goneAt(...away)).toBe(0); expect(seeGlow(...away, eye, hero)).toBe(1);
    settle(V(0, 2, 5), hero); expect(goneAt(...lamp), '走出來就亮回來').toBe(0); expect(seeGlow(...lamp, V(0, 2, 5), hero)).toBeGreaterThan(0.9);
  });
  it('石匠村上層西南轉角，正面和側面兩段石帽都不能擋腰', () => {
    const eye = V(-12.6, 5.3, -13.5), hero = V(-16.75, 3.15, -12.25);
    const banks = WALLS.map(bankBox);
    U.uSeeK.value = 1;
    seeUpdate(banks, eye, hero, 1);
    expect(banks.filter(q => q.w === 1)).toHaveLength(2);
  });
  it('祠堂兩側的擋土牆只容許視線開口，牆頭與階梯不能整排消失', () => {
    const village = spaceOf('village', DATA.zones.village!);
    const banks = village.boxes.filter(b => b.wall).map(shrineBank).filter(b => b !== null);
    expect(banks).toHaveLength(2);
    for (const q of banks) {
      const hero = V(q.x, 0, -16.5);
      expect(settle(V(q.x, 2, -18), hero, q)).toMatchObject([{ kind: 3, w: 1 }]);
      expect(settle(V(q.x + 2, 2, -16.4), hero, q)).toMatchObject([{ kind: 3, w: 0 }]);
    }
  });
  it('擋土牆貼著走是完整的；真的擋到人，才准在視線周圍開洞（kind 3 的 w 是開洞的程度）', () => {
    const bank = () => bankBox({ x: 0, z: 0, w: 11, d: 0.6, y0: 0, y1: 3 });
    expect(settle(V(-4, 2, 0.9), V(0, 0, 0.9), bank()).map(q => [q.kind, q.w])).toEqual([[3, 0]]); expect(settle(V(0, 2, -4), V(0, 0, 0.9), bank()).map(q => [q.kind, q.w])).toEqual([[3, 1]]);
    const low = bankBox({ x: 0, z: 0, w: 11, d: 0.6, y0: 0, y1: 1.5 }); expect(settle(V(0, 2.4, -3.2), V(0, 0, 1.2), low)[0]!.w, '牆頂低於胸口的視線，但腰以下都被擋住').toBe(1);
    const rail = bankBox({ x: 0, z: 0, w: 11, d: 0.5, y0: 0, y1: 0.78 }); expect(settle(V(0, 2.4, -3.4), V(0, 0, 0.8), rail)[0]!.w, '只遮到小腿的矮牆留著').toBe(0);
  });
});
describe('俯仰', () => {
  it('拖再久也停在範圍內：戶外最多約 41 度，室內約 24 度', () => {
    for (const [zone, R] of [[OPEN, PITCH.out], [ROOM, PITCH.in]] as const) { const r = rig(), h = new THREE.Vector3(), v = view({ zone }); run(r, h, v, 5); r.orbit(0, 9); run(r, h, v); expect(r.pitch).toBeCloseTo(R[1], 5); expect(elev(r)).toBeLessThan(0.76); r.orbit(0, -9); run(r, h, v); expect(r.pitch).toBeCloseTo(R[0], 5); }
    expect(PITCH.out[1]).toBeLessThan(0.8); expect(PITCH.in[1]).toBeLessThan(0.5);
  });
  it('只改角度，不改距離', () => {
    for (const zone of [OPEN, ROOM]) { const r = rig(), h = new THREE.Vector3(), v = view({ zone }), ds: number[] = []; run(r, h, v); r.orbit(0, -9); for (let i = 0; i < 12; i++) { run(r, h, v, 60); ds.push(dist(r, h)); r.orbit(0, 0.08); } const lo = Math.min(...ds), hi = Math.max(...ds); expect(hi / lo).toBeLessThan(1.05); }
  });
  it('背後是陡坡會自己抬高，但不會翻成俯視', () => {
    const slope = (x: number, _z: number) => Math.max(0, -x - 0.5) * 1.1, r = rig(), h = new THREE.Vector3(); r.yaw = -Math.PI / 2; r.orbit(0, 9); run(r, h, view({ ground: slope }), 240); expect(elev(r)).toBeLessThan(0.98); const c = r.cam.position; expect(c.y).toBeGreaterThan(slope(c.x, c.z) + 0.3);
  });
});
describe('距離', () => {
  it('甩鏡頭時沿著圓弧走，不會抄近路忽遠忽近', () => {
    const r = rig(), h = new THREE.Vector3(), v = view(); run(r, h, v); const d0 = dist(r, h); let lo = 1e9, hi = 0; for (let i = 0; i < 60; i++) { r.orbit(0.12, 0); r.update(DT, h, still, v); const d = dist(r, h); lo = Math.min(lo, d); hi = Math.max(hi, d); } expect(lo).toBeGreaterThan(d0 * 0.95); expect(hi).toBeLessThan(d0 * 1.05);
  });
  it('背後是實牆就平順拉近，最近到兩米四；離開後回到原距離', () => {
    const s = lab([{ box: [-2.2, 0, 0.6, 40], h: 3, wall: true }]), r = rig(), h = new THREE.Vector3(6, 0, 0), v = view({ space: s }); r.yaw = -Math.PI / 2; run(r, h, v); const far = dist(r, h); let prev = far, jump = 0;
    for (let i = 0; i < 180; i++) { h.x = Math.max(0, h.x - 5 * DT); r.update(DT, h, new THREE.Vector3(h.x > 0 ? -5 : 0, 0, 0), v); const d = dist(r, h); jump = Math.max(jump, Math.abs(d - prev)); prev = d; expect(r.cam.position.x).toBeGreaterThan(-1.9 - WALL.sink); /* 牆面在 −1.9：退到牆後也有限度 */ }
    expect(prev).toBeLessThan(far * 0.6); expect(prev).toBeGreaterThan(WALL.keep - 0.1); expect(jump).toBeLessThan(0.3); for (let i = 0; i < 240; i++) { h.x = Math.min(6, h.x + 5 * DT); r.update(DT, h, still, v); } expect(dist(r, h)).toBeGreaterThan(far * 0.97);
  });
  it('柱子、樹幹不會把鏡頭推到臉上（交給淡出處理）', () => {
    const s = lab([{ circle: [-2, 0, 0.3], h: 6 }, { box: [-3, 0.4, 0.4, 0.4], h: 4 }]), a = rig(), b = rig(), h = new THREE.Vector3(); a.yaw = b.yaw = -Math.PI / 2; run(a, h, view({ space: s })); run(b, h, view()); expect(dist(a, h)).toBeCloseTo(dist(b, h), 2);
  });
  it('背貼峭壁：鏡頭退進岩壁裡看，仍離主角兩公尺以上，也不會鑽到腳底下', () => {
    const cliff = (x: number, _z: number) => (x < -0.6 ? Math.min(9, (-0.6 - x) * 4) : 0); for (const pitch of [-9, 0.1, 9]) { const r = rig(), h = new THREE.Vector3(); r.yaw = -Math.PI / 2; const v = view({ ground: cliff }); run(r, h, v, 5); r.orbit(0, pitch); run(r, h, v, 200); expect(dist(r, h)).toBeGreaterThan(2); expect(r.cam.position.y).toBeGreaterThan(0.5); }
  });
  it('小房間裡不管怎麼轉，主角都留在畫面裡', () => {
    for (const aspect of [16 / 9, 390 / 844]) for (const id of ['inn1', 'wang', 'grocery']) { const z = DATA.zones[id]!, [x0, z0, x1, z1] = z.bounds, s = spaceOf(id, z); for (const x of [x0 + 0.4, x1 - 0.4]) for (const zz of [z0 + 0.4, 0, z1 - 0.4]) for (let i = 0; i < 16; i++) { const r = rig(aspect), h = new THREE.Vector3(x, 0, zz); r.yaw = i / 16 * Math.PI * 2; run(r, h, view({ space: s, zone: z }), 40); r.cam.updateMatrixWorld(); expect(Math.abs(h.clone().setY(1).project(r.cam).x), `${id} ${aspect.toFixed(2)} ${x} ${zz} ${i}`).toBeLessThan(0.72); } }
  });
  it('小房間裡不管站哪個角落、朝哪個方向，鏡頭都不貼臉', () => {
    for (const id of ['inn1', 'wang', 'farmer', 'grocery']) { const z = DATA.zones[id]!, [x0, z0, x1, z1] = z.bounds, s = spaceOf(id, z); let lo = 1e9;
      for (const x of [x0 + 0.4, 0, x1 - 0.4]) for (const zz of [z0 + 0.4, 0, z1 - 0.4]) for (let i = 0; i < 12; i++) { const r = rig(), h = new THREE.Vector3(x, 0, zz); r.yaw = i / 12 * Math.PI * 2; run(r, h, view({ space: s, zone: z }), 20); lo = Math.min(lo, dist(r, h)); } expect(lo, id).toBeGreaterThan(1.9); }
  });
  it('只有房屋、擋土牆與大石算實牆；其他一律淡出', () => {
    const n: Record<string, number> = {}; for (const [id, z] of Object.entries(DATA.zones)) { const s = spaceOf(id, z), all = [...s.boxes.map(b => ({ size: 2 * Math.min(b.hw, b.hd), h: b.h, wall: b.wall })), ...s.circles.map(c => ({ size: c.r * 2, h: c.h, wall: c.wall }))]; for (const c of all) if (c.wall) { n[id] = (n[id] ?? 0) + 1; expect(c.size, id).toBeGreaterThan(0.5); expect(c.h, id).toBeGreaterThan(1.5); } }
    expect(n.village).toBeGreaterThan(8); for (const [id, z] of Object.entries(DATA.zones)) if (z.kind === 'interior') expect(n[id] ?? 0, id).toBe(0);
  });
});
describe('鎖定', () => {
  it('橫式直式、遠近都把兩個人框在畫面裡，而且不重疊', () => {
    for (const aspect of [16 / 9, 390 / 844]) for (const d of [1.6, 3, 6, 9]) {
      const r = rig(aspect), h = new THREE.Vector3(), f = new THREE.Vector3(0, 0, -d); r.yaw = 0.2; run(r, h, view({ lock: f, fight: true }), 400); r.cam.updateMatrixWorld(); const P = (p: THREE.Vector3, y: number) => p.clone().setY(p.y + y).project(r.cam), a = P(h, 1.0), b = P(f, 1.0);
      expect(Math.abs(a.x), `主角 ${aspect.toFixed(2)} ${d}`).toBeLessThan(0.8); expect(Math.abs(b.x), `對手 ${aspect.toFixed(2)} ${d}`).toBeLessThan(0.8); expect(Math.abs(a.x - b.x) * aspect, `錯開 ${aspect.toFixed(2)} ${d}`).toBeGreaterThan(0.12); expect(P(h, 0).y).toBeGreaterThan(-1.05); expect(P(f, 1.9).y).toBeLessThan(0.95);
    }
  });
});
describe('對話', () => {
  it('說話的人頭頂不出畫面，也不落在右側的選項底下；坐著、站著、台階上下都一樣', () => {
    for (const aspect of [16 / 9, 844 / 390, 390 / 844]) for (const by of [0.95, 1.2, 1.5, 1.75, 2.1]) for (let i = 0; i < 8; i++) for (const wall of [0, 1, -1]) {
      const t = i / 8 * Math.PI * 2, a = new THREE.Vector3(0, 1.55, 0), b = new THREE.Vector3(Math.sin(t) * 1.5, by, Math.cos(t) * 1.5), nx = Math.cos(t), nz = -Math.sin(t), space = wall ? lab([{ box: [b.x / 2 + nx * 1.1 * wall, b.z / 2 + nz * 1.1 * wall, 0.3, 8], rot: t, h: 4 }]) : null; // 一側有牆時只能從另一側拍
      const r = rig(aspect); r.yaw = t + 0.6; r.startTalk(a, b, space); run(r, a, view({ space }), 120); r.cam.updateMatrixWorld(); const P = (y: number) => b.clone().setY(b.y + y).project(r.cam), at = `${aspect.toFixed(2)} 頭高 ${by} 方向 ${i} 牆 ${wall}`;
      expect(P(0.16).y, at).toBeLessThan(0.97); expect(P(0).y, at).toBeGreaterThan(-0.1); expect(P(0).x, at).toBeGreaterThan(-0.9); expect(P(0).x, at).toBeLessThan(aspect > 1 ? 0.24 : 0.6);
    }
  });
  it('每位村民的每個站位、從每個走得到的方向搭話：看得見臉、不貼臉、頭不出框，臉前沒有柱子；拍不到主角就留在對方臉上', () => {
    const seen = new Set<string>(), lay: Record<string, Space> = {}; let n = 0, stay = 0;
    for (const c of Object.values(DATA.npcs)) for (const q of [...c.schedule, ...(c.rain ? [c.rain] : [])]) {
      const [id, spot] = (q.place.includes('__') ? q.place : `village__${q.place}`).split('__') as [string, string], key = `${id}/${spot}/${q.act}`; if (seen.has(key)) continue; seen.add(key);
      const z = DATA.zones[id]!, s = lay[id] ??= spaceOf(id, z), G = s.height, [x, zz] = z.places[spot]!.pos, b = new THREE.Vector3(x, G(x, zz) + (['sit', 'kneel', 'crouch', 'carve'].includes(q.act ?? '') ? 1.15 : 1.5), zz);
      for (const aspect of [16 / 9, 844 / 390, 390 / 844]) for (let i = 0; i < 8; i++) {
        const t = i / 4 * Math.PI, px = x + Math.sin(t) * 2.4, pz = zz + Math.cos(t) * 2.4; if (!s.walkable(px, pz) || !s.free(px, pz, 0.36)) continue;
        const to = s.approach(px, pz, x, zz, 1.5, 0.36), a = new THREE.Vector3(to.x, G(to.x, to.z) + 1.5, to.z), r = rig(aspect); r.yaw = t + 0.3; r.startTalk(a, b, s, z.kind === 'interior' ? z.bounds : null);
        for (const who of ['b', 'a'] as const) {
          r.talk!.speaker = who; r.cut(); run(r, a, view({ space: s, ground: G, zone: z }), 1); r.cam.updateMatrixWorld(); const f = r.face!, e = r.cam.position, P = (y: number) => f.clone().setY(f.y + y).project(r.cam), at = `${key} ${aspect.toFixed(2)} 方向 ${i} ${who}`; n++; if (who === 'a' && f === r.talk!.b) stay++;
          expect(Math.hypot(e.x - f.x, e.z - f.z), `${at} 離臉`).toBeGreaterThan(1.2); expect(s.raycast(f.x, f.z, e.x, e.z, 0, 1.2), `${at} 視線`).toBeGreaterThan(0.95); expect(s.circles.some(c => { const dx = f.x - e.x, dz = f.z - e.z, l = Math.hypot(dx, dz), ux = c.x - e.x, uz = c.z - e.z, k = (ux * dx + uz * dz) / l / l; return c.h > 1.6 && k > 0 && k < 0.97 && Math.abs(ux * dz - uz * dx) / l < c.r + 0.12 * k; }), `${at} 臉前有柱子`).toBe(false); expect(P(0.16).y, `${at} 頭頂`).toBeLessThan(0.97); expect(Math.abs(P(0).x), `${at} 左右`).toBeLessThan(0.7); if (aspect > 1 && who === 'b') expect(P(0).x, `${at} 選項`).toBeLessThan(0.24);
        }
      }
    }
    expect(n).toBeGreaterThan(1500); expect(stay / n).toBeLessThan(0.05);
  });
});

describe('結局頁', () => {
  const v3 = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]), pages = Object.entries(DATA.endings).flatMap(([id, e]) => e.pages.map((q, i) => ({ q, name: `${id} 第 ${i + 1} 頁` }))).filter(p => p.q.cast?.length);
  /** 這一頁在開頭（k=0）與鏡頭推到底（k=1）時，畫面上每個人的橫向位置（±1 是左右邊）。 */
  const place = (q: (typeof pages)[number]['q'], aspect: number, k: number) => { const s = SHOTS[q.scene]!, r = rig(aspect); r.mode = 'shot'; r.shot = { ...poseOf(s), ...(s.tall && { tall: poseOf(s.tall) }), dur: 16, t: 16 * k, keep: keepers(q) }; r.cut(); r.update(1e-6, still, still, view()); return { x: q.cast!.map(f => new THREE.Vector3(f.at[0], (s.eye[1] + s.look[1]) / 2, f.at[1]).project(r.cam).x), r, s }; };
  it('直拿手機時，這一頁寫到的人都在畫面裡', () => {
    expect(pages.length).toBeGreaterThan(20);
    for (const { q, name } of pages) for (const aspect of [390 / 844, 0.75]) for (const k of [0, 1]) for (const x of place(q, aspect, k).x) expect(Math.abs(x), `${name}（${aspect.toFixed(2)}，${k}）`).toBeLessThan(0.93);
  });
  it('標題、開場、結局的鏡頭一路推過去，近處都沒有樹擋著', () => {
    const woods = new Map<string, ReturnType<typeof layoutOf>['trees']>(); // 一個區域只算一次，佈局不便宜
    for (const [name, s] of Object.entries(SHOTS)) { const z = DATA.zones[s.zone]!; if (z.kind === 'interior') continue; const trees = woods.get(s.zone) ?? layoutOf(s.zone, z).trees; woods.set(s.zone, trees);
      for (const p of [s, ...(s.tall ? [s.tall] : [])]) for (let k = 0; k <= 1; k += 0.05) { const x = p.eye[0] + (p.eye2[0] - p.eye[0]) * k, y = p.eye[2] + (p.eye2[2] - p.eye[2]) * k, fx = p.look[0] - x, fz = p.look[2] - y, l = Math.hypot(fx, fz); for (const t of trees) { const dx = t.x - x, dz = t.z - y; if ((dx * fx + dz * fz) / l > -1) expect(Math.hypot(dx, dz), `${name}：${t.k} (${t.x.toFixed(1)}, ${t.z.toFixed(1)})`).toBeGreaterThan(2.6); } } }
  });
  it('橫式照原本的機位，不受影響', () => { for (const { q } of pages) { const { r, s } = place(q, 16 / 9, 0), d = v3(s.look).sub(v3(s.eye)).normalize(); expect(r.cam.getWorldDirection(new THREE.Vector3()).dot(d)).toBeGreaterThan(0.99999); expect(r.cam.fov).toBeCloseTo(s.fov, 3); } });
});
