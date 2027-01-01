// 擺放：建築、道具、植被的位置與碰撞體積。同一份結果餵給碰撞（Space）與渲染（mesh）。
import type { Collider, Condition, Zone } from '../data/schema.ts';
import { Space } from './space.ts';
import { ARENA, BRIDGE, MASON, PIER, RIVER_HALF, STEPS, brinkZ, fbm, hillFoot, riverC, roadEW, roadNS, streetZ, terrainOf, trailNearest, trailX, TRAIL_ENDS, TRAIL_HALF, type Terrain } from './terrain.ts';
import { deckHeight, deckOf, houseColliders } from './house.ts';
import { farHouses, masonColliders, WALLS } from './mason.ts';
import { nextRandom } from './rng.ts';

export interface Building { id: string; x: number; z: number; w: number; d: number; rot: number; floors: number; sign?: string; style?: string; door?: string; wall?: string; roof?: string; open?: boolean; /** 沒人住：窗紙破、不點燈、不冒煙 */ vacant?: boolean; /** 石屋的簷下灶在哪一側（-1 左、1 右），以及什麼時候點著 */ hearth?: number; fire?: Condition | true; /** 山坡上的遠景，走不到 */ far?: boolean }
export interface Prop { k: string; x: number; z: number; rot?: number; s?: number; y?: number; [extra: string]: unknown }
export interface Plant { k: string; x: number; z: number; s: number; rot: number }
/** 散石：i 決定形狀，sink 是埋進土裡的比例。 */
export interface Stone { x: number; z: number; i: number; s: number; rot: number; sink: number }

/** 道具腳印：[寬, 深] 為方形、[半徑] 為圓形；沒列出的不擋路。 */
export const FOOTPRINT: Record<string, [number, number] | [number]> = {
  well: [1.15], water_crock: [.21], old_tree: [1.85], paifang_post: [0.35], stone_lantern: [0.38], stone_table: [0.62], stone_stool: [0.24],
  stall: [2.6, 1.3], dummy: [0.35], woodpile: [1.8, 0.7], jar: [0.42], jars: [1.3, 0.7], rack: [2.2, 0.5], fence: [2, 0.16], prayer_rail: [2, 0.2],
  anvil: [0.5], forge: [1.9, 1.5], grindstone: [0.55], bench: [1.6, 0.45], stone_bench: [1.35, 0.46], notice: [1.5, 0.3], stele: [1.5, 0.6],
  counter: [3.2, 0.8], table: [1.5, 1.5], table_s: [1.1, 0.8], stool: [0.26], shelf: [2.2, 0.55], shelf_tall: [1.8, 0.6], cabinet: [2.4, 0.6], herb_cabinet: [3.0, 0.6], bed: [1.5, 2.3],
  stairs: [1.5, 3.4], stove: [2.0, 1.1], screen: [2.4, 0.25], altar: [3.2, 1.1], incense: [0.6], pillar: [0.24], loom: [1.5, 1.6], chest: [0.9, 0.6],
  sword_giant: [2.2, 1.0], tent: [2.6, 2.4], barricade: [2.4, 0.5], pavilion_post: [0.28], scarecrow: [0.26], winnow: [0.34], cloth_rolls: [0.85, 0.55], campfire: [0.7], crate: [0.8, 0.8], jar_rack: [2.2, 0.55], brazier: [0.42], log: [2.0, 0.45], stump: [0.34], cairn: [0.42], signpost: [0.12], washstand: [0.3], orchid: [0.2], candle_row: [1.5, 0.4], tools_lean: [1.0, 0.42], umbrella_stand: [0.17], bamboo_pole: [0.16], sacks: [1.1, 0.8], weapon_rack: [1.8, 0.45],
  lion: [0.8, 1.0], lion_rough: [0.72, 0.82], lion_cat: [0.28, 0.34], lion_row: [1.9, 0.44], work_lion: [0.62, 0.58], cutstone: [1.4, 1.62], stone_bench_w: [2.0, 0.8], sledge: [1.1, 2.3], stone_well: [1.02],
};
/** 由好幾件東西圍成的道具：各自的 [x, z, 半徑, 高]，中間走得過去。攤子的桌面矮，撐布棚的四根竿子高。 */
const LEGS: Record<string, [number, number, number, number?][]> = { stall: [[-1.3, -0.68, 0.05, 2.4], [1.3, -0.68, 0.05, 2.4], [-1.3, 0.68, 0.05, 2.05], [1.3, 0.68, 0.05, 2.05]], laundry: [[-1.6, 0, 0.16], [1.6, 0, 0.16]], gate_brush: [[-1.15, 0, 0.13], [1.15, 0, 0.13]], sword_l: [[0.05, 0, 0.24]], boat: [[0, -1.8, 0.36], [0, -0.95, 0.56], [0, 0, 0.6], [0, 0.95, 0.56], [0, 1.8, 0.36]],
  mason_shed: [[-2.35, -1.65, 0.18], [2.35, -1.65, 0.18], [-2.35, 1.65, 0.18], [2.35, 1.65, 0.18]], derrick: [0, 1, 2].map(i => [Math.sin(i * 2.094 + 0.5) * 1.55, Math.cos(i * 2.094 + 0.5) * 1.55, 0.12]), great_hearth: [[-1.95, 1.15, 0.15], [1.95, 1.15, 0.15]], stone_well: [[-1.16, 0, 0.17], [1.16, 0, 0.17]] };
/** 由好幾塊方形湊成的道具：各自的 [x, z, 寬, 深]。車是車斗加前面兩根車轅。 */
const PARTS: Record<string, [number, number, number, number][]> = { cart: [[0, 0.1, 1.6, 1.76], [0, 1.62, 0.86, 1.34]], great_hearth: [[0, 0, 3.0, 1.0], [-2.35, 0.1, 0.72, 0.62]], derrick: [[0, 0, 1.0, 0.7]], paifang_stone: [[-2.75, 0, 0.86, 1.14], [2.75, 0, 0.86, 1.14]] };
/** 樹幹離地 0.3–1.2 米的位置與粗細 [x, z, 半徑]，量自 plants.glb，單位大小是 1。樹會斜，圓心不在種下去的那一點；斜得厲害的用兩個圓。 */
const TRUNK: Record<string, [number, number, number][]> = { tree_a: [[-0.07, -0.11, 0.37]], tree_b: [[-0.11, -0.03, 0.32]], pine_a: [[0.13, 0.03, 0.33]], pine_b: [[0.23, -0.04, 0.29]], plum: [[0.28, -0.09, 0.23]], willow: [[0.2, 0.24, 0.46]], dead_pine: [[0.32, -0.08, 0.22], [0.62, -0.18, 0.2]], maple: [[0.05, -0.15, 0.3], [0.12, -0.5, 0.28], [0.5, -0.5, 0.2]] };
/** 六種石頭離地兩成高處的外框：中心、半徑、沿哪個軸拉長多少，以及全高；尺寸量自 rocks.glb，單位大小是 1。 */
const STONES: { c: [number, number]; r: number; along: [number, number]; y: number }[] = [
  { c: [-0.01, -0.04], r: 0.24, along: [0, 0.2], y: 0.44 }, { c: [-0.03, 0.1], r: 0.12, along: [0, 0.1], y: 0.23 }, { c: [-0.02, 0.04], r: 0.33, along: [0, 0.11], y: 0.56 },
  { c: [0.04, 0.01], r: 0.27, along: [0.17, 0], y: 0.49 }, { c: [0.01, 0.02], r: 0.45, along: [0, 0], y: 0.75 }, { c: [0, -0.02], r: 0.33, along: [0, 0.12], y: 0.45 }];
/** 石頭的碰撞體：貼著實際外形的一或兩個圓。露出地面不到一掌高的不擋路。 */
export function stoneFeet(q: Stone): Collider[] {
  const g = STONES[((q.i % 6) + 6) % 6]!, h = (g.y - q.sink) * q.s; if (h < 0.3) return []; const a = q.rot + q.i * 1.7, c = Math.cos(a), s = Math.sin(a), long = Math.hypot(...g.along) > 0;
  return (long ? [-1, 1] : [0]).map(d => { const u = (g.c[0] + g.along[0] * d) * q.s, v = (g.c[1] + g.along[1] * d) * q.s; return { circle: [q.x + u * c + v * s, q.z - u * s + v * c, g.r * q.s], h, ...(g.r * q.s > 0.9 && h > 1.6 ? { wall: true } : {}) }; });
}
/** 擺在場景資料裡的大石與泉眼石圈。 */
const stonesOf = (p: Prop, i: number): Stone[] => { const s = p.s ?? 1, rot = p.rot ?? 0, v = p.v as number | undefined; if (p.k === 'rock_l') return [{ x: p.x, z: p.z, i: v ?? i, s: 2.6 * s, rot, sink: 0.12 }]; if (p.k === 'rock_m') return [{ x: p.x, z: p.z, i: v ?? i + 2, s: 1.55 * s, rot, sink: 0.12 }]; const set = p.k === 'spring' ? SPRING : p.k === 'sword_giant' ? GIANT : null; return set ? set.map(q => ({ ...q, x: p.x + (q.x * Math.cos(rot) + q.z * Math.sin(rot)) * s, z: p.z + (-q.x * Math.sin(rot) + q.z * Math.cos(rot)) * s, s: q.s * s, rot: q.rot + rot })) : []; };
export const SPRING: Stone[] = Array.from({ length: 6 }, (_, i) => { const a = -1.4 + i * 0.55; return { x: Math.sin(a) * 1.9 - 0.2, z: -Math.cos(a) * 1.5, i: i + 3, s: 1.8 + 0.4 * Math.sin(i * 3), rot: i, sink: 0.12 }; });
/** 巨劍插著的亂石堆。 */
export const GIANT: Stone[] = Array.from({ length: 7 }, (_, i) => ({ x: Math.sin(i * 0.9) * 1.5, z: Math.cos(i * 0.9) * 0.9, i, s: 1.9 - 0.12 * i, rot: i * 0.9, sink: 0.12 }));
const TALL = new Set(['jar_rack', 'cabinet', 'shelf_tall', 'herb_cabinet', 'screen', 'paifang_post', 'stele', 'tent', 'notice', 'old_tree', 'pillar', 'loom', 'stairs', 'sword_giant', 'forge', 'mason_shed', 'derrick', 'paifang_stone']);
const MID: Record<string, number> = { water_crock: .35, rack: 1.65, weapon_rack: 1.65, stone_lantern: 1.6, shelf: 1.6, stove: 1.5, boat: 0.6, lion: 1.65, lion_cat: 0.5, lion_row: 0.55, work_lion: 0.82, cutstone: 1.1, stone_bench_w: 0.76 };
/** 亭子四柱離中心的距離。 */
export const PAVILION = 1.75;

const rng = (seed: number) => { const s = { s: seed >>> 0 }; return () => nextRandom(s); };
const buildings = (z: Zone) => [...((z.layout.buildings ?? []) as Building[]), ...(z.kind === 'mason' ? farHouses() : [])];
const props = (z: Zone) => (z.layout.props ?? []) as Prop[];

/** 泊松式撒點：密度由遮罩控制，讓植被成群而不是均勻撒佈。 */
function scatter(seed: number, box: [number, number, number, number], tries: number, minD: number, mask: (x: number, z: number) => number, out: [number, number][] = []): [number, number][] {
  const r = rng(seed), start = out.length;
  for (let i = 0; i < tries; i++) {
    const x = box[0] + r() * (box[2] - box[0]), z = box[1] + r() * (box[3] - box[1]);
    if (r() > mask(x, z)) continue; let ok = true;
    for (let j = start; j < out.length; j++) if ((out[j]![0] - x) ** 2 + (out[j]![1] - z) ** 2 < minD * minD) { ok = false; break; }
    if (ok) out.push([x, z]);
  }
  return out;
}

export interface ZoneLayout { terrain: Terrain; buildings: Building[]; props: Prop[]; trees: Plant[]; bamboo: Plant[]; /** 散落的石頭 */ stones: Stone[]; keepClear(x: number, z: number, m: number): boolean }

export function layoutOf(zoneId: string, zone: Zone): ZoneLayout {
  const terrain = terrainOf(zone.kind, zone.size), bs = buildings(zone), ps = props(zone); const trees: Plant[] = [], bamboo: Plant[] = [], stones: Stone[] = [];
  const hitB = (x: number, z: number, m: number) => bs.some(b => { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.w / 2 + m && Math.abs(dx * s + dz * c) < b.d / 2 + m; });
  const hitP = (x: number, z: number, m: number) => ps.some(p => { const f = FOOTPRINT[p.k], big = p.k === 'rock_l' ? 0.8 : p.k === 'rock_m' ? 0.45 : f ? Math.max(...f) * 0.6 : 0.3; return Math.hypot(x - p.x, z - p.z) < big * (p.s ?? 1) + m; });
  const steep = (x: number, z: number) => Math.hypot(terrain.ground(x + 0.7, z) - terrain.ground(x - 0.7, z), terrain.ground(x, z + 0.7) - terrain.ground(x, z - 0.7)) / 1.4; // 陡壁上種樹，樹腳一定懸空
  let clear: ZoneLayout['keepClear'] = () => true;
  if (zone.kind === 'village') {
    clear = (x, z, m) => {
      if (Math.abs(z - roadEW(x)) < 2.4 + m && Math.abs(x) < 58) return false;
      if (z > 0 && z < 25 && Math.abs(x - roadNS(z)) < 2.1 + m) return false;
      if (z < -2 && Math.abs(x - trailX(z)) < 1.7 + m) return false;
      if (Math.abs(x - STEPS.x) < 2.8 + m && z < -5 && z > -21) return false;
      if (Math.hypot(x, z) < 8 + m) return false;
      if (Math.abs(z - riverC(x)) < RIVER_HALF + 1.2 + m) return false;
      if (Math.abs(x - PIER.x) < 2 + m && z > 3 && z < 18) return false;
      if (Math.hypot(x - BRIDGE.x, z - 25) < 3 + m) return false;
      if (z > 25 && z < 38 && x > -17 && x < 11) return false; // 茶壟
      if (zone.bounds && Math.abs(z + 17.4) < 1.0 + m && Math.abs(x) < 19) return false; // 擋土牆
      return !hitB(x, z, 0.9 + m) && !hitP(x, z, 0.4 + m) && !Object.values(zone.places).some(p => Math.hypot(p.pos[0] - x, p.pos[1] - z) < 1.0 + m) && !zone.links.some(([a, b]) => segDist(x, z, zone.places[a]!.pos, zone.places[b]!.pos) < 0.9 + m * 0.6);
    };
    // 竹林：村西與祠堂後山成片
    const grove = (x: number, z: number) => Math.max(gauss(x, z, -33, 9, 7, 6), gauss(x, z, 13, -27, 9, 4.5), gauss(x, z, -11, -28, 5.5, 4), gauss(x, z, -31, -20, 7, 8));
    for (const [x, z] of scatter(11, [-42, -36, 30, 24], 5200, 0.55, (x, z) => (clear(x, z, 0.3) ? grove(x, z) : 0))) bamboo.push(plant('bamboo', x, z, x * 7 + z, 0.75, 0.5));
    const wood = (x: number, z: number) => Math.min(1, fbm(x * 0.12 + 3, z * 0.12) * 1.7 - 0.55) * (Math.abs(x) > 34 || z < -30 || z > 38 ? 1 : 0.35) * (grove(x, z) > 0.25 ? 0 : 1);
    const spots = scatter(23, [-62, -58, 60, 64], 2600, 3.6, (x, z) => (clear(x, z, 1.3) && steep(x, z) < 0.95 ? wood(x, z) : 0));
    for (const [x, z] of spots) { const high = terrain.ground(x, z) > 3 || z < -26; trees.push(plant(high ? (h(x, z) < 0.5 ? 'pine_a' : 'pine_b') : h(x, z) < 0.5 ? 'tree_a' : 'tree_b', x, z, x + z * 3, 0.85, 0.5)); }
    for (const [x, z] of [[-13, 13.2], [-26, 13.5], [18.5, 13.4], [35, 12.2], [-7.5, 22.8]] as const) trees.push(plant('willow', x, z, x, 0.95, 0.25));
    for (const [x, z, r = 6.2] of [[-13, 13.2], [-26, 13.5], [18.5, 13.4], [35, 12.2], [-7.5, 22.8], [-6.3, -22.5], [7.8, -21.4], [8.4, -29.5], [-19, 12.6], [26.5, -11.5], [-3.6, -11.2], /* 標題與開場的鏡頭從這裡往村口推 */ [42.6, 5.5, 3.2]] as [number, number, number?][]) for (let i = trees.length; i--;) { const t = trees[i]!; if (t.k !== 'willow' && Math.hypot(t.x - x, t.z - z) < r) trees.splice(i, 1); } // 指定的柳與梅周圍不留雜樹
    for (const [x, z] of [[-6.3, -22.5], [7.8, -21.4], [8.4, -29.5], [-19, 12.6], [26.5, -11.5], [-3.6, -11.2]] as const) trees.push(plant('plum', x, z, x, 0.9, 0.3));
    let q = 5; const r = () => (q = (q * 16807) % 2147483647) / 2147483647; // 河岸石與水中石
    for (let i = 0; i < 110; i++) { const x = -46 + 92 * r(), side = r() < 0.5 ? -1 : 1, off = 2.0 + r() * 2.2; if (Math.abs(x - BRIDGE.x) < 2.3 || Math.abs(x - PIER.x) < 1.9 || (Math.abs(x - 33.4) < 1.6 && side < 0)) continue; const s = 0.25 + r() ** 2.2 * 1.25; stones.push({ x, z: riverC(x) + side * off, i: i * 5, s, rot: r() * 6.28, sink: 0.22 }); }
  } else if (zone.kind === 'trail') {
    clear = (x, z, m) => trailNearest(x, z).d > TRAIL_HALF + 0.5 + m && !hitP(x, z, 0.5 + m);
    const grove = (x: number, z: number) => gauss(x, z, -6, 38, 16, 13) + gauss(x, z, -14, 20, 8, 7) * 0.8;
    for (const [x, z] of scatter(31, [-34, 18, 22, 66], 6000, 0.62, (x, z) => (clear(x, z, 0.1) && steep(x, z) < 0.95 ? grove(x, z) : 0))) bamboo.push(plant('bamboo', x, z, x * 5 + z, 0.8, 0.6));
    for (const [x, z] of scatter(37, [-52, -104, 46, 78], 5200, 2.9, (x, z) => { const d = trailNearest(x, z).d; return steep(x, z) < 0.95 && clear(x, z, 0.7) && grove(x, z) < 0.3 ? Math.min(1, fbm(x * 0.14, z * 0.14) * 2.1 - 0.6) * (d < 14 ? 1 : 0.55) : 0; }))
      trees.push(plant(z < 0 ? (h(x, z) < 0.55 ? 'pine_a' : 'pine_b') : h(x, z) < 0.35 ? 'pine_a' : h(x, z) < 0.7 ? 'tree_a' : 'tree_b', x, z, x + z, 0.85, 0.55));
    for (const [x, z] of scatter(41, [-30, -90, 34, 66], 1500, 3.4, (x, z) => { const d = trailNearest(x, z).d; return d > TRAIL_HALF + 0.6 && d < TRAIL_HALF + 4 && steep(x, z) < 0.9 ? 0.5 : 0; })) { const t = plant('rock', x, z, x - z, 0.6, 0.9); stones.push({ x, z, i: Math.floor(t.rot * 9), s: 1.7 * t.s, rot: t.rot, sink: 0.2 }); }
    // 路緣還是平的地方（坎與崖交接處）補一塊石頭：走到那裡為什麼停下來，要看得見
    const rim = TRAIL_HALF + 0.2, near = (x: number, z: number) => trailNearest(x, z).d; for (let z = TRAIL_ENDS.north - 1; z < TRAIL_ENDS.south + 1; z += 0.35) for (let x = -34; x < 34; x += 0.35) {
      const d = near(x, z); if (d < rim + 0.25 || d > rim + 0.6) continue; const gx = near(x + 0.2, z) - near(x - 0.2, z), gz = near(x, z + 0.2) - near(x, z - 0.2), l = Math.hypot(gx, gz) || 1, y = terrain.ground(x - gx / l * 0.5, z - gz / l * 0.5);
      if ([0.4, 0.7, 1].some(k => Math.abs(terrain.ground(x + gx / l * k, z + gz / l * k) - y) > 0.55) || stones.some(q => Math.hypot(q.x - x, q.z - z) < 0.5 + q.s * 0.42) || hitP(x, z, 0.5)) continue; const v = h(x, z); stones.push({ x: x + gx / l * 0.25, z: z + gz / l * 0.25, i: [0, 2, 4, 5][Math.floor(v * 4)]!, s: 1.35 + 0.6 * h(z, x), rot: v * 40, sink: 0.16 });
    }
  } else if (zone.kind === 'mason') {
    const M = MASON; clear = (x, z, m) => {
      if (x > -18 && x < 46 && Math.abs(z - streetZ(x)) < 2.7 + m) return false;
      if (x > -6.6 - m && x < 4.8 + m && z > M.up.z - 1 && z < PLAZA) return false; // 灶前的小廣場與望谷的平臺
      if (x < -16.4 + m && x > M.pit.x - 7.5 && z > M.pit.z0 - 9 && z < M.pit.z1 + m) return false; // 採石場
      if (x > M.up.x0 - m && x < M.up.x1 + m && z > M.up.back + 2.4 - m && z < M.up.z + m) return false; // 上頭三戶的院子
      if (WALLS.some(w => Math.abs(x - w.x) < w.w / 2 + 0.3 + m && Math.abs(z - w.z) < w.d / 2 + 0.3 + m)) return false;
      return !hitB(x, z, 0.9 + m) && !hitP(x, z, 0.4 + m) && !Object.values(zone.places).some(p => Math.hypot(p.pos[0] - x, p.pos[1] - z) < 0.9 + m);
    };
    for (const [x, z] of scatter(53, [-58, -74, 62, 46], 6400, 3.1, (x, z) => { const up = hillFoot(x) - z, dn = z - brinkZ(x); return (up > 2 || dn > 4 || (x < M.pit.x - 8 && dn < -1)) && steep(x, z) < 1.12 && clear(x, z, 1.1) ? Math.min(1, fbm(x * 0.13 + 5, z * 0.13) * 1.9 - 0.52) : 0; }))
      trees.push(plant(z > 0 ? (h(x, z) < 0.6 ? 'pine_b' : 'tree_b') : h(x, z) < 0.5 ? 'pine_a' : h(x, z) < 0.88 ? 'pine_b' : 'maple', x, z, x + z, 0.85, 0.5));
    // 出村的山路：臨谷一側擺一排路石，山腳散著滾下來的石頭
    for (let x = 21.8; x < M.east + 12; x += 1.12) { const v = h(x, 3), z = brinkZ(x) - 0.2 + (v - 0.5) * 0.3; stones.push({ x: x + (v - 0.5) * 0.3, z, i: [0, 2, 4, 5][Math.floor(v * 4)]!, s: 1.5 + 0.8 * h(3, x), rot: v * 40, sink: 0.16 }); }
    for (const [x, z] of scatter(59, [14, -30, 60, 4], 700, 2.6, (x, z) => { const d = hillFoot(x) - z; return d > 0.4 && d < 3.4 && steep(x, z) < 1.5 ? 0.42 : 0; })) { const t = plant('rock', x, z, x - z, 0.6, 0.9); stones.push({ x, z, i: Math.floor(t.rot * 9), s: 1.5 * t.s, rot: t.rot, sink: 0.2 }); }
    for (const [x, z] of scatter(61, [M.pit.x + 0.6, M.pit.z0 + 0.6, -17.8, M.pit.z1 - 0.9], 900, 1.5, (x, z) => { const d = Math.min(x - M.pit.x, z - M.pit.z0, M.pit.z1 - z); return !hitP(x, z, 0.5) && Math.abs(z - M.lion.z) > 7 && d < 3.2 ? 0.35 : 0; })) { const v = h(x, z); stones.push({ x, z, i: Math.floor(v * 6), s: 0.55 + 1.1 * h(z, x) ** 2, rot: v * 40, sink: 0.14 }); }
  } else if (zone.kind === 'arena') clear = (x, z, m) => Math.hypot(x, z) > ARENA.r + m;
  return { terrain, buildings: bs, props: ps, trees, bamboo, stones, keepClear: clear };
}
const h = (x: number, z: number) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
/** 小廣場一路開到臨谷矮牆前。 */
const PLAZA = 10.4;
const plant = (k: string, x: number, z: number, sd: number, s0: number, sv: number): Plant => ({ k, x, z, s: s0 + h(sd, x) * sv, rot: h(z, sd) * 6.283 });
const gauss = (x: number, z: number, cx: number, cz: number, rx: number, rz: number) => { const q = ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2; return q > 1.4 ? 0 : Math.min(1, 1.35 * Math.exp(-q * 1.1) - 0.2); };
function segDist(x: number, z: number, a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

/** 一件道具的碰撞體，尺寸跟畫出來的一致。 */
function feetOf(p: Prop, i: number): Collider[] {
  const s = p.s ?? 1, rot = p.rot ?? 0, at = (u: number, v: number): [number, number] => [p.x + (u * Math.cos(rot) + v * Math.sin(rot)) * s, p.z + (-u * Math.sin(rot) + v * Math.cos(rot)) * s];
  if (p.k === 'pavilion') return [...[-1, 1].flatMap(sx => [-1, 1].map((sz): Collider => ({ circle: [...at(sx * PAVILION, sz * PAVILION), 0.24] }))), { box: [...at(0, -PAVILION), 3.4, 0.4], rot, h: 1.1 }];
  if ((p.y ?? 0) > 0.5) return []; // 掛在樑上、擱在桌上的
  const f = FOOTPRINT[p.k], h = TALL.has(p.k) ? 3 : (MID[p.k] ?? 1.1), out: Collider[] = stonesOf(p, i).flatMap(stoneFeet); // 矮物不擋鏡頭與視線
  if (p.k === 'basket') out.push({ circle: [p.x, p.z, (typeof p.r === 'number' ? p.r : 0.28) * s], h: 0.4 });
  for (const [u, v, r, t] of LEGS[p.k] ?? []) out.push({ circle: [...at(u, v), r * s], h: t ?? h }); for (const [u, v, w, d] of PARTS[p.k] ?? []) out.push({ box: [...at(u, v), w * s, d * s], rot, h });
  for (const [u, v, r] of TRUNK[p.k] ?? []) out.push({ circle: [...at(u, v), r * s] });
  if (f) out.push(f.length === 1 ? { circle: [p.x, p.z, f[0] * s], h } : { box: [p.x, p.z, (p.k === 'log' && typeof p.l === 'number' ? p.l : f[0]) * s, f[1] * s], rot, h }); return out;
}
export function spaceOf(zoneId: string, zone: Zone, layout = layoutOf(zoneId, zone)): Space {
  const G = layout.terrain.ground, cs: Collider[] = [...zone.colliders, ...layout.props.flatMap(feetOf), ...layout.stones.flatMap(stoneFeet)];
  for (const b of layout.buildings) if (!b.open) cs.push(...houseColliders(b));
  for (const t of layout.trees) cs.push(...feetOf({ k: t.k, x: t.x, z: t.z, s: t.s, rot: t.rot }, 0)); // 竹子撥得開，不擋路
  if (zone.kind === 'mason') cs.push(...masonColliders());
  if (zone.kind === 'village') for (const sx of [-1, 1]) cs.push({ box: [STEPS.x + sx * (STEPS.w / 2 + 8.52), -17.4, 16.84, 0.86], h: 3, wall: true }, { box: [STEPS.x + sx * (STEPS.w / 2 + 0.25), -15, 0.5, 5.2], h: 3 }, { box: [BRIDGE.x + sx * (BRIDGE.w / 2 + 0.1), BRIDGE.z, 0.24, BRIDGE.len], h: 1 });
  // 台基踩得上去：腳要落在磚面，邊緣留一階緩坡。
  const decks = layout.buildings.map(b => deckOf(b, G)), pv = layout.props.filter(p => p.k === 'pavilion').map(p => ({ x: p.x, z: p.z, c: Math.cos(p.rot ?? 0), s: Math.sin(p.rot ?? 0), y: G(p.x, p.z) + 0.43 })), base = layout.terrain.height;
  const height = !pv.length && !decks.length ? base : (x: number, z: number) => { let y = base(x, z); for (const q of decks) y = deckHeight(q, x, z, y); for (const q of pv) { const dx = x - q.x, dz = z - q.z, e = Math.max(Math.abs(dx * q.c - dz * q.s), Math.abs(dx * q.s + dz * q.c)); if (e < 2.95) y = Math.max(y, e < 2.5 ? q.y : y + (q.y - y) * (2.95 - e) / 0.45); } return y; };
  return new Space(cs, height, layout.terrain.walkable);
}
