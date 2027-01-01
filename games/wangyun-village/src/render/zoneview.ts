// 一個區域的靜態場景：地形＋建築＋道具＋植被＋環境生命。由資料與 layoutOf() 決定，和碰撞同源。
import * as THREE from 'three';
import type { Condition, Zone } from '../data/schema.ts';
import { baseOf, frameOf } from '../sim/house.ts';
import { layoutOf, spaceOf, type ZoneLayout } from '../sim/layout.ts';
import type { Space } from '../sim/space.ts';
import { stairCurbs, WALLS } from '../sim/mason.ts';
import { MASON, trailNearest } from '../sim/terrain.ts';
import { building, newOut, type Lamp, type Out } from './arch.ts';
import type { Assets } from './assets.ts';
import { doorView, fade, peekMesh, birdMesh, clothMesh, driftMesh, mistMesh, signMesh, smokeMesh, flameMesh, fogWall, shaftMesh } from './ambient.ts';
import { Flora, floatGeo, leafMaterials, speciesOf, trunkMaterial } from './flora.ts';
import type { Gfx } from './gfx.ts';
import { buildGround, buildRiver, pitOf, waterLamps } from './ground.ts';
import { Kit, Kits } from './kit.ts';
import { PROPS, type Ctx } from './props.ts';
import { U } from './shared.ts';
import { bankBox, rockBox, shrineBank, seeBox, seeGlow, wallBox, type SeeBox } from './see.ts';
import type { ZoneLook } from './sky.ts';
import type { StageProp } from '../data/schema.ts';
import { kite } from './pickups.ts';
import { DECOR, dress } from './decor.ts';
import { interior } from './rooms.ts';
import { alt, CRAFT, masonWorks, stoneHouse } from './mason.ts';
import { arenaWorks, patches, trailWorks, villageWorks } from './structures.ts';
import { RAIN, Rain } from './rain.ts';
import { tileMaterial } from './tilemat.ts';

export interface Lib { tiles: { a: THREE.Texture; n: THREE.Texture }; rocks: Record<string, THREE.BufferGeometry>; statues: Record<string, THREE.BufferGeometry>; species: ReturnType<typeof speciesOf>; leaf: ReturnType<typeof leafMaterials>; trunk: THREE.MeshStandardMaterial; tile: THREE.MeshStandardMaterial; tileIn: THREE.MeshStandardMaterial; shadowOnly: THREE.MeshBasicMaterial }
export async function loadLib(a: Assets, gfx: Gfx): Promise<Lib> {
  const [tiles, rk, sc, pl, fa, fn] = await Promise.all([a.tileArrays(gfx.spec.drop, gfx.spec.aniso), a.glb('env/rocks.glb'), a.glb('env/statues.glb'), a.glb('env/plants.glb'), a.tex('env/foliage_a.ktx2'), a.tex('env/foliage_n.ktx2', false)]);
  const geos = (s: THREE.Group) => { const r: Record<string, THREE.BufferGeometry> = {}; s.updateMatrixWorld(true); s.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) r[(m.userData.name as string) ?? m.name] = floatGeo(m.geometry).applyMatrix4(m.matrixWorld); }); return r; }, rocks = geos(rk.scene), statues = geos(sc.scene);
  const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); shadowOnly.side = THREE.DoubleSide; return { tiles, rocks, statues, species: speciesOf(pl), leaf: leafMaterials(fa, fn), trunk: trunkMaterial(tiles), tile: tileMaterial(tiles), tileIn: tileMaterial(tiles, { interior: true }), shadowOnly };
}
export const LOOKS: Record<string, ZoneLook> = {
  village: { mist: 0.42, far: 0.7, hills: 1, mistY: -1.0 }, trail: { mist: 0.55, far: 1.0, hills: 1.15, mistY: -1, tint: [0.96, 1.0, 1.0], moon: 2.1 }, arena: { mist: 1.0, far: 1.35, hills: 1.3, mistY: -6, sat: 0.86, tint: [0.92, 0.97, 1.04], moon: 1.8 }, mason: { mist: 0.62, far: 0.95, hills: 1.25, mistY: -5, sat: 0.94, tint: [0.98, 1.0, 1.0], moon: 1.6 }, interior: { interior: true },
};
export const PLANT_PROP: Record<string, [string, number]> = { old_tree: ['old_tree', 1], dead_pine: ['dead_pine', 1], pine: ['pine_a', 1.1], maple: ['maple', 1] };
/** 天上的鳥（隻數、高、半徑）與空中飄的東西。 */
const AIR: Record<string, { birds: [number, number, number]; drift: ['petal' | 'leaf' | 'ash', number] }> = { village: { birds: [15, 17, 44], drift: ['petal', 90] }, trail: { birds: [15, 20, 60], drift: ['leaf', 130] }, arena: { birds: [9, 20, 60], drift: ['ash', 160] }, mason: { birds: [9, 24, 52], drift: ['leaf', 60] } };
/** 石匠村的霧：山谷裡、山腰上、採石場後頭。[x, 離地高, z, 大小] */
const MASON_MIST: [number, number, number, number][] = [[-30, 3, 26, 15], [-8, 2, 24, 15], [12, 3, 27, 15], [32, 3, 18, 14], [46, 2, 4, 13], [-10, 2.5, -40, 13], [12, 3, -44, 14], [30, 3, -40, 13], [-34, 5, -30, 14], [-46, 3, -4, 15], [40, 1.2, -9, 9], [-22, 1.2, -17, 8]];
export class ZoneView {
  group = new THREE.Group(); layout: ZoneLayout; space: Space; flora: Flora; lamps: Lamp[]; rain: Rain | null = null; petals: THREE.Mesh | null = null; flies: THREE.Mesh | null = null; look: ZoneLook; indoor: boolean; dummies: THREE.Mesh[] = []; cloths: Out['cloths'] = []; private own: { dispose(): void }[] = []; lib: Lib;
  constructor(public id: string, public zone: Zone, lib: Lib, gfx: Gfx) {
    this.lib = lib; this.layout = layoutOf(id, zone); this.space = spaceOf(id, zone, this.layout); this.indoor = zone.kind === 'interior'; this.look = LOOKS[zone.kind]!; let river: THREE.Mesh | null = null; const out: Out = newOut(), ks = new Kits(this.indoor ? 200 : 30), G = this.layout.terrain.ground, ctx: Ctx = { out, rocks: lib.rocks, statues: lib.statues, ground: G, indoor: this.indoor };
    /** 擺在簷廊上的東西落在台基面，不埋進台基裡。 */
    const onDeck = (x: number, z: number) => (this.layout.buildings.length ? this.space.height(x, z) : -99);
    this.flora = new Flora(lib.species, { ...lib.leaf, trunk: lib.trunk }, () => gfx.spec, zone, this.layout); this.group.add(this.flora.group);
    for (const b of this.layout.buildings) { const y = baseOf(b, G), k = ks.at(b.x, b.z), n0 = k.n; k.base = y; k.in(b.x, y, b.z, b.rot, () => { if (b.style === 'stone') stoneHouse(k, b, ctx); else { building(k, b, out); dress(k, b, ctx); } }); k.base = 0; const w = this.space.boxes.find(q => q.wall && Math.hypot(q.x - b.x, q.z - b.z) < 0.01); if (w) this.see.push(wallBox(k.pos, n0, k.n, [w.x, w.z, w.c, w.s, w.hw, w.hd, w.top], y + frameOf(b).P + 0.015)); }
    // 保留批次內索引邊界供像素回歸檢查。正常渲染仍用單一 draw call。
    const ranges = new Map<Kit, { kind:string; x:number; z:number; start:number; count:number }[]>();
    this.layout.props.forEach((p, i) => {
      const pp = PLANT_PROP[p.k]; if (pp) { this.flora.add({ sp: pp[0], x: p.x, y: G(p.x, p.z) - 0.04, z: p.z, s: (p.s ?? 1) * pp[1], rot: p.rot ?? 0, tx: 0, tz: 0 }); return; }
      if (p.k === 'dummy') { const k = new Kit(); PROPS.dummy!(k, ctx, p, i); const g = k.build(), m = new THREE.Mesh(g, lib.tile); m.castShadow = m.receiveShadow = true; m.position.set(p.x, G(p.x, p.z), p.z); m.rotation.y = p.rot ?? 0; this.group.add(m); this.own.push(g); this.dummies.push(m); return; }
      if (p.k === 'sword_giant') this.giant = [p.x, p.z]; const f = PROPS[p.k] ?? DECOR[p.k] ?? CRAFT[p.k]; if (!f) { console.warn('未實作的道具', p.k); return; } const k = p.when ? alt(out, ks.at(p.x, p.z), p.when as Condition) : ks.at(p.x, p.z), y = (p.y ?? 0) + (this.indoor || p.k === 'boat' ? 0 : Math.max(G(p.x, p.z), p.k === 'pavilion' ? -99 : onDeck(p.x, p.z))); k.seed = i * 577 + 13; k.base = y; const n0 = k.n, np = k.parts.length, start = k.idx.length; k.in(p.x, y, p.z, p.rot ?? 0, () => f(k, ctx, p, i), 0, 0, p.s ?? 1); k.base = 0; if (p.when) return;
      if (['well','cart','stall','counter','screen','lantern'].includes(p.k)) {
        if (!ranges.has(k)) ranges.set(k, []);
        ranges.get(k)!.push({ kind:p.k, x:p.x, z:p.z, start, count:k.idx.length-start });
      }
      const q = seeBox(k.pos, n0, k.n, p.x, p.z, p.rot ?? 0); if (q) { this.see.push(q); k.parts.length = np; }
    });
    if (!this.indoor) {
      { const ms = buildGround(zone, this.layout, lib.tiles); for (const m of ms) { this.group.add(m); this.own.push(m.geometry); } this.pit = pitOf(ms); this.group.add(this.pit); }
      for (const t of this.layout.trees) this.flora.plant(t, t.k); this.layout.bamboo.forEach((b, i) => this.flora.plant(b, `bamboo_${i % 3}`));
      if (zone.kind === 'village') {
        villageWorks(ks, ctx, this.layout); const r = (river = buildRiver(this.layout)); this.group.add(r); this.own.push(r.geometry); for (const p of patches(zone, this.layout)) this.flora.add({ ...p, y: G(p.x, p.z) - 0.03, tx: 0, tz: 0 });
        // 牆角灌木與花草，讓建築長在地裡
        let q = 3; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647; for (const b of this.layout.buildings) for (let i = 0; i < 9; i++) { const side = i % 4, c = Math.cos(b.rot), s = Math.sin(b.rot), u = side < 2 ? (side ? 1 : -1) * (b.w / 2 + 0.95 + rnd() * 0.5) : (rnd() - 0.5) * b.w, v = side < 2 ? (rnd() - 0.5) * b.d : side === 2 ? -b.d / 2 - 1.0 - rnd() * 0.6 : b.d / 2 + 1.25; if (side === 3 && Math.abs(u) < b.w * 0.33) continue; const x = b.x + u * c + v * s, z = b.z - u * s + v * c; if (Math.hypot(x, z) < 7.5 || !this.layout.keepClear(x, z, -0.85)) continue; this.flora.add({ sp: rnd() < 0.5 ? 'bush_a' : rnd() < 0.5 ? 'bush_b' : 'fern', x, y: G(x, z) - 0.05, z, s: 0.55 + rnd() * 0.6, rot: rnd() * 6.28, tx: 0, tz: 0 }); }
      } else if (zone.kind === 'trail') trailWorks(ks, ctx, this.layout, trailNearest); else if (zone.kind === 'mason') for (const p of masonWorks(ks, ctx, this.layout)) this.flora.add({ ...p, tx: 0, tz: 0 }); else for (const p of arenaWorks(ks, ctx, this.layout)) { this.flora.add({ sp: 'pine_b', ...p, rot: p.x * 3, tx: 0, tz: 0 }); this.flora.add({ sp: 'bush_a', x: p.x + 0.7, y: p.y - 0.1, z: p.z + 0.3, s: 0.7, rot: p.z, tx: 0, tz: 0 }); }
      let q = 77; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, [x0, z0, x1, z1] = zone.bounds; for (let i = 0; i < (zone.kind === 'arena' ? 0 : 420); i++) { const x = x0 - 8 + rnd() * (x1 - x0 + 16), z = z0 - 8 + rnd() * (z1 - z0 + 16); if (!this.layout.keepClear(x, z, 0.4) || G(x, z) < -0.3 || rnd() < 0.35) continue; this.flora.add({ sp: ['bush_a', 'bush_b', 'fern', 'fern'][i % 4]!, x, y: G(x, z) - 0.06, z, s: 0.7 + rnd() * 0.8, rot: rnd() * 6.28, tx: 0, tz: 0 }); }
      // 村外遠景林帶
      if (zone.kind === 'village') for (let i = 0; i < 420; i++) { const a = rnd() * 6.283, d = 50 + rnd() ** 1.5 * 26, x = Math.sin(a) * d * 1.08, z = Math.cos(a) * d; if (Math.abs(z) < 5 && Math.abs(x) < 66) continue; const y = G(x, z); if (y < -0.3 || this.layout.terrain.walkable(x, z) || Math.hypot(G(x + 0.6, z) - G(x - 0.6, z), G(x, z + 0.6) - G(x, z - 0.6)) > 1.3) continue; /* 走得到的地方只種有碰撞的樹 */ this.flora.add({ sp: ['tree_a', 'pine_b', 'tree_b', 'maple', 'pine_a'][Math.floor(rnd() * 5)]!, x, y: y - 0.1, z, s: 0.9 + rnd() * 0.8, rot: rnd() * 6.28, tx: 0, tz: 0 }); }
      if (zone.kind === 'arena') for (let i = 0; i < 60; i++) { const a = rnd() * 6.283, d = 20 + rnd() * 14, x = Math.sin(a) * d, z = Math.cos(a) * d; if (z > 12 && Math.abs(x) < 7) continue; this.flora.add({ sp: rnd() < 0.6 ? 'pine_b' : 'dead_pine', x, y: G(x, z) - 0.2, z, s: 0.6 + rnd() * 0.5, rot: rnd() * 6.28, tx: 0, tz: 0 }); }
      const life = AIR[zone.kind]!; this.group.add(birdMesh(...life.birds)); this.petals = driftMesh(...life.drift); this.flies = driftMesh('fly', 46, 30); this.group.add(this.petals, this.flies);
      const spots: [number, number, number, number][] = zone.kind === 'mason' ? MASON_MIST.map(([x, h, z, s]) => [x, Math.max(G(x, z), -9) + h, z, s]) : zone.kind === 'village' ? [[-20, -0.1, 18, 9], [4, -0.2, 17, 8], [24, -0.1, 18, 9], [-34, 0.8, 4, 9], [14, 3.6, -30, 11], [-24, 1.4, -26, 9], [38, 0.6, -6, 10], [0, 2.4, 36, 11]] : zone.kind === 'trail' ? Array.from({ length: 16 }, (_, i) => { const x = -26 + ((i * 37) % 50), z = 55 - i * 9; return [x, G(x, z) + 1.2, z, 10 + (i % 3) * 3]; }) : Array.from({ length: 12 }, (_, i) => { const a = i * 0.524; return [Math.sin(a) * 27, -2.5 + (i % 3), Math.cos(a) * 27, 13] as [number, number, number, number]; }).concat(Array.from({ length: 10 }, (_, i) => { const a = i * 0.628 + 0.3; return [Math.sin(a) * 18.5, 0.1, Math.cos(a) * 18.5, 7]; })); this.group.add(mistMesh(spots));
    } else {
      const shell = new Kit(), sg = interior(shell, zone, out), g = shell.build(), me = new THREE.Mesh(g, lib.tileIn); me.receiveShadow = true; this.group.add(me); this.own.push(g); const sm = new THREE.Mesh(sg, lib.shadowOnly); sm.castShadow = true; this.group.add(sm); this.own.push(sg); this.petals = driftMesh('mote', 60, 12); this.group.add(this.petals); if (!zone.layout.up) { const dv = doorView((zone.size?.[1] ?? 8) / 2 + 6.5); this.own.push(dv.geometry, dv.material as THREE.Material); this.group.add(dv); } /* 樓上的門外是樓梯間，見 rooms.ts */
    }
    { const homes = new Set(this.see.filter(q => q.core).map(q => q.x + ',' + q.z)), L = zone.kind === 'mason' ? MASON.lion : null; for (const o of [...this.space.boxes, ...this.space.circles.map(q => ({ ...q, c: 1, s: 0, hw: q.r, hd: q.r }))]) if (o.wall && !homes.has(o.x + ',' + o.z)) { const q = (zone.kind === 'village' ? shrineBank(o) : null) ?? rockBox(o, G); if (L && Math.abs(o.z - L.z) < 1 && Math.abs(o.x - L.x) < L.s * 0.3) { q.x = L.x - 0.05 * L.s; q.z = L.z; q.hx = 0.36 * L.s; q.hz = 0.75 * L.s; q.y1 = L.s * 1.4 + G(L.x + L.s, L.z); } /* 整尊石獅一起淡，不留半截腳爪 */ this.see.push(q); }
      if (L) for (const w of [...WALLS, ...stairCurbs()]) if (w.k === 'dry') this.see.push(bankBox(w)); }
    for (const k of ks.map.values()) for (const p of k.parts) { const q = seeBox(k.pos, p.from, p.to, p.x, p.z, p.rot, 0.2); if (q) { q.y1 = Math.min(q.y1, p.top); q.near = 0.85; /* 底座是逐點化開的，燈要跟它同時淡 */ this.see.push(q); } }
    for (const p of zone.portals) if (p.veil) { const m = fogWall(p.veil[0], p.veil[1], p.veil[2], p.veil[3], G); this.fogs.push({ p, k: (m.material as THREE.ShaderMaterial).uniforms.uK!, m }); this.group.add(m); this.own.push(m.geometry, m.material as THREE.Material); }
    this.breakSword(false); for (const k of ks.map.values()) if (k.n) { const g = k.build(), m = new THREE.Mesh(g, this.indoor ? lib.tileIn : lib.tile); g.userData.props = ranges.get(k); m.castShadow = m.receiveShadow = true; this.group.add(m); this.own.push(g); }
    for (const c of out.cloths) if (c.w > 0.3) this.see.push({ x: c.x, z: c.z, c: Math.cos(c.rot), s: Math.sin(c.rot), hx: c.w / 2 + 0.12, hz: 0.30, y0: c.y - c.h - 0.1, y1: c.y + 0.1, w: 0, near: 0.7, by: 3.4 }); /* 旗布自己也要讓開視線；布面大，貼近鏡頭就先淡 */
    const pk = peekMesh(out.peeks); if (pk) { this.group.add(pk); this.own.push(pk.geometry, pk.material as THREE.Material); } const s = signMesh(out.signs); if (s) { this.group.add(s.mesh); this.own.push(s.mesh.geometry, s.tex); } this.cloths = out.cloths.filter(c => c.w > 0.35); const c = clothMesh(out.cloths); if (c) { this.group.add(c); this.own.push(c.geometry); } this.kindle(out, zone); const sf = shaftMesh(out.shafts, zone.bounds); if (sf) { this.group.add(sf); this.own.push(sf.geometry, sf.material as THREE.Material); } if (!this.indoor) { this.rain = new Rain([...ks.map.values()].flatMap(k => k.covers), RAIN[gfx.tier], (x, z) => this.space.height(x, z), gfx); this.group.add(this.rain.group); this.own.push(this.rain); } this.lamps = out.lamps; if (river) waterLamps(river, this.lamps);
  }
  /** 隨劇情點著或熄掉的東西：灶火、炊煙、燈、霧，以及只在某個階段才有的物件。沒寫條件的一直都在。 */
  private live: { on: Condition; k: number; set(k: number): void }[] = [];
  private kindle(out: Out, zone: Zone) {
    const groups = new Map<string, { on: Condition | undefined; flames: Out['flames']; smokes: Out['smokes']; lamps: Lamp[] }>(), of = (on?: Condition) => { const key = JSON.stringify(on ?? null); let g = groups.get(key); if (!g) groups.set(key, (g = { on, flames: [], smokes: [], lamps: [] })); return g; };
    for (const f of out.flames) of(f.on).flames.push(f); for (const s of out.smokes) of(s.on).smokes.push(s); for (const l of out.lamps) if (l.on) of(l.on).lamps.push(l);
    const put = (m: THREE.Mesh | null) => { if (m) { this.group.add(m); this.own.push(m.geometry, m.material as THREE.Material); } return m; }, act = (on: Condition | undefined, set: (k: number) => void) => { if (on) { set(0); this.live.push({ on, k: 0, set }); } };
    for (const g of groups.values()) { const ms = [put(flameMesh(g.flames)), put(smokeMesh(g.smokes))].filter(m => !!m), full = g.lamps.map(l => l.i); act(g.on, k => { for (const m of ms) fade(m, k); g.lamps.forEach((l, i) => (l.i = full[i]! * k)); }); }
    for (const { on, kit } of out.alts.values()) if (kit.n) { const geo = kit.build(), m = new THREE.Mesh(geo, this.lib.tile); m.castShadow = m.receiveShadow = true; this.group.add(m); this.own.push(geo); act(on, k => (m.visible = k > 0.35)); }
    for (const q of (zone.layout.mists ?? []) as { spots: [number, number, number, number][]; when?: Condition }[]) { const G = this.layout.terrain.ground, m = put(mistMesh(q.spots.map(([x, h, z, s]) => [x, G(x, z) + h, z, s])))!; act(q.when, k => fade(m, k)); }
  }
  /** 依目前的進度更新；剛進場（snap）時直接到位，平時一兩秒內慢慢亮起來。 */
  sync(test: (c: Condition) => boolean, dt: number, snap = false) { for (const a of this.live) { const to = test(a.on) ? 1 : 0; if (a.k === to) continue; a.k = snap ? to : to > a.k ? Math.min(1, a.k + dt * 0.7) : Math.max(0, a.k - dt * 0.35); a.set(a.k); } }
  /** 擋著路的霧牆：能過了就慢慢散開。 */
  private fogs: { p: Zone['portals'][number]; k: THREE.IUniform; m: THREE.Mesh }[] = [];
  fog(shut: (p: Zone['portals'][number]) => boolean, dt: number, snap = false) { for (const f of this.fogs) { const to = shut(f.p) ? 1 : 0; f.k.value += (to - f.k.value) * (snap ? 1 : Math.min(1, dt * 0.8)); f.m.visible = f.k.value > 0.01; } }
  /** 山體裡的暗色地面，鏡頭退進山壁裡時才畫。 */ pit: THREE.Group | null = null;
  /** 擋住視線會整件淡出的道具外框。 */
  see: SeeBox[] = [];
  private giant: [number, number] | null = null; private blades: Record<string, THREE.Group> = {};
  /** 換上完整或折斷的巨劍。 */
  private setObj: THREE.Group | null = null; private setOwn: { dispose(): void }[] = []; kites: { o: THREE.Object3D; p: StageProp }[] = [];
  /** 結局分鏡的臨時道具：換頁時整組換掉。 */
  stage(props: StageProp[] | null) {
    this.setObj?.removeFromParent(); for (const o of this.setOwn) o.dispose(); this.setObj = null; this.setOwn = []; this.kites = []; if (!props?.length) return; const g = (this.setObj = new THREE.Group()), k = new Kit(), out = newOut(), G = this.layout.terrain.ground;
    props.forEach((p, i) => { const y = (p.y ?? 0) + (this.indoor ? 0 : G(p.x, p.z)); if (p.k === 'kite') { const o = kite(); o.position.set(p.x, y, p.z); o.rotation.set(-0.35, p.rot ?? 0, 0.25); o.scale.setScalar(p.s ?? 1); g.add(o); if (p.go) this.kites.push({ o, p: { ...p, y } }); return; } const f = PROPS[p.k] ?? DECOR[p.k] ?? CRAFT[p.k]; if (!f) { console.warn('未實作的道具', p.k); return; } k.seed = i * 91 + 7; k.base = y; k.in(p.x, y, p.z, p.rot ?? 0, () => f(k, { out, rocks: this.lib.rocks, statues: this.lib.statues, ground: G, indoor: this.indoor }, { ...p, k: p.k }, i), 0, 0, p.s ?? 1); });
    if (k.n) { const geo = k.build(), m = new THREE.Mesh(geo, this.indoor ? this.lib.tileIn : this.lib.tile); m.castShadow = m.receiveShadow = true; g.add(m); this.setOwn.push(geo); } const s = signMesh(out.signs); if (s) { g.add(s.mesh); this.setOwn.push(s.mesh.geometry, s.tex); } this.group.add(g);
  }
  breakSword(broken: boolean) {
    if (!this.giant) return; const id = broken ? 'sword_broken' : 'sword_whole', [x, z] = this.giant; if (!this.blades[id]) { const k = new Kit(), out = newOut(), y = this.layout.terrain.ground(x, z), g = new THREE.Group(); k.in(x, y, z, 0, () => PROPS[id]!(k, { out, rocks: this.lib.rocks, statues: this.lib.statues, ground: this.layout.terrain.ground, indoor: false }, {}, 0)); const geo = k.build(), m = new THREE.Mesh(geo, this.lib.tile); m.castShadow = m.receiveShadow = true; g.add(m); this.own.push(geo); const s = signMesh(out.signs); if (s) { g.add(s.mesh); this.own.push(s.mesh.geometry, s.tex); } this.group.add(g); this.blades[id] = g; }
    for (const k in this.blades) this.blades[k]!.visible = k === id;
    for (const l of this.lamps ?? []) if (l.c === '#7fd8d0') l.i = broken ? 0 : 9;
  }
  update(cam: THREE.PerspectiveCamera, hero: THREE.Vector3, rain: number, dt = 0, force = false) { this.flora.update(cam, hero, force); this.rain?.update(dt, rain, hero); if (this.flies) this.flies.visible = U.uLamp.value > 0.5 && rain < 0.1; }
  dispose() { this.flora.dispose(); for (const o of this.own) o.dispose(); this.group.removeFromParent(); }
}
/** 燈光池：依距離與亮度把最重要的燈指派給有限的點光源，切換時淡入淡出。 */
/** 室內滿屋都是暖光，眼睛會適應：燈色往中性靠，木地板才不會整片發紅。 */
const NEUTRAL = new THREE.Color('#ffe9cc');
const FAR = 48, col = new THREE.Color();
/** 這盞燈現在該有幾成亮：夜裡才點的跟著天色，火一直亮，但大白天看起來沒那麼亮。 */
const lit = (p: Lamp, night: number) => (p.night ? night : p.day !== undefined ? p.day + (1 - p.day) * night : p.flick ? 1 : 0.4 + 0.6 * night);
export class LampPool {
  lights: { l: THREE.PointLight; lamp: Lamp | null; k: number }[] = [];
  constructor(scene: THREE.Scene, private gfx: Gfx, n = 7) { for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xffaa66, 0, 8, 1.7); scene.add(l); this.lights.push({ l, lamp: null, k: 0 }); } }
  /** 體積光暈只算最近八盞；其餘的燈用同一條衰減公式畫成貼片，遠處的燈才不會只剩一塊亮紙。 */
  private far = (() => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const p = new THREE.InstancedBufferAttribute(new Float32Array(FAR * 3), 3).setUsage(THREE.DynamicDrawUsage), c = new THREE.InstancedBufferAttribute(new Float32Array(FAR * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', p); g.setAttribute('aC', c); g.instanceCount = 0;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, vertexShader: 'attribute vec3 aP,aC; varying vec2 vU; varying vec3 vC; void main(){ vU=position.xy*2.2; vC=aC; vec4 q=viewMatrix*vec4(aP,1.); q.xyz*=1.-min(.5,.45/length(q.xyz)); q.xy+=vU; gl_Position=projectionMatrix*q; }', fragmentShader: 'varying vec2 vU; varying vec3 vC; void main(){ float h=max(.14,length(vU)); gl_FragColor=vec4(vC*max(0.,3.1*exp(-h*.9)/h-.195),1.); }' })); m.frustumCulled = false; m.renderOrder = 7; m.visible = false; return { m, p, c, k: new Map<Lamp, number>() };
  })();
  update(lamps: Lamp[], eye: THREE.Vector3, hero: THREE.Vector3, dt: number, snap = false) {
    const n = Math.min(this.gfx.spec.lights, this.lights.length), night = U.uLamp.value, t = U.uTime.value; const sc = lamps.map(p => ({ p, s: lit(p, night) * p.i * (p.pri ?? 1) / (3 + Math.hypot(p.x - hero.x, p.z - hero.z) + 0.35 * Math.hypot(p.x - eye.x, p.z - eye.z)) })).filter(q => q.s > 0.02).sort((a, b) => b.s - a.s), want = new Set(sc.slice(0, n).map(q => q.p));
    for (const q of this.lights) if (q.lamp && want.has(q.lamp)) want.delete(q.lamp); else q.lamp && (q.k -= dt * 3, (snap || q.k <= 0) && ((q.lamp = null), (q.k = 0)));
    const rest = [...want]; this.lights.forEach((q, i) => { if (i < n && !q.lamp && rest.length) { q.lamp = rest.shift()!; q.k = snap ? 1 : 0; } if (q.lamp && sc.slice(0, n).some(s => s.p === q.lamp)) q.k = Math.min(1, q.k + dt * 3); const p = q.lamp, I = p ? p.i * lit(p, night) * q.k * (1 - (p.flick ?? 0) * 0.28 * (0.5 + 0.5 * Math.sin(t * 11 + p.x) * Math.sin(t * 7.3 + p.z))) * (0.97 + 0.03 * Math.sin(t * 5 + p.x * 3)) : 0; q.l.intensity = I * 1.5; if (p) { q.l.position.set(p.x, p.y, p.z); q.l.color.set(p.c); if (this.gfx.sky?.look.interior) q.l.color.lerp(NEUTRAL, 0.30); q.l.distance = p.r * 1.35; } });
    const glow = sc.filter(q => q.p.i > 5.5 && q.p.halo !== false).slice(0, 8); this.gfx.lampPos.forEach((v, i) => { const g = glow[i]; if (!g) { this.gfx.lampCol[i]!.w = 0; return; } v.set(g.p.x, g.p.y, g.p.z, 1); const c = new THREE.Color(g.p.c); this.gfx.lampCol[i]!.set(c.r, c.g, c.b, g.p.i * (this.gfx.sky?.look.interior ? 0.16 : 0.35) * (g.p.night ? 1 : 0.5 / Math.max(0.35, night)) * (this.lights.length ? 1 : 0) * (this.gfx.sky?.look.interior ? 1 : seeGlow(g.p.x, g.p.y, g.p.z, eye, hero))); });
    const F = this.far; if (!F.m.parent) this.gfx.scene.add(F.m); let j = 0; const on = night > 0.05 && !this.gfx.sky?.look.interior; if (on) for (const p of lamps) { if (p.halo === false || !p.night || p.i <= 4.5 || j >= FAR || Math.hypot(p.x - eye.x, p.z - eye.z) > 70) continue; const w = glow.some(g => g.p === p) ? 0 : 1, k0 = F.k.get(p) ?? w, k = snap ? w : k0 + Math.sign(w - k0) * Math.min(Math.abs(w - k0), dt * 3); F.k.set(p, k); if (k < 0.01) continue; col.set(p.c).multiplyScalar(p.i * 0.35 * 0.012 * night * k); F.p.setXYZ(j, p.x, p.y, p.z); F.c.setXYZ(j++, col.r, col.g, col.b); } else F.k.clear(); F.p.needsUpdate = F.c.needsUpdate = true; (F.m.geometry as THREE.InstancedBufferGeometry).instanceCount = j; F.m.visible = j > 0;
  }
}
