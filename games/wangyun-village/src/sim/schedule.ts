// 村民作息：位置是時鐘的純函數。不需要逐幀模擬，也不必入存檔；
// 讀檔、快轉、在客棧睡一覺，村民都會出現在該出現的地方。
import type { GameData, Npc, Zone } from '../data/schema.ts';
import type { GameState } from './state.ts';
import { advance, DAY, isRaining, rainWindow, dayOf, secondsBetween, timeOfDay, toMin } from './clock.ts';
import { evalCondition } from './dsl.ts';

export interface NpcPose { zone: string; x: number; z: number; face: number; act: string; moving: boolean; place: string; waterTime?: number }

/** 'zone:place' 或同區簡寫 'place'（預設 village）。 */
const split = (p: string): [string, string] => { const i = p.indexOf('__'); return i < 0 ? ['village', p] : [p.slice(0, i), p.slice(i + 2)]; };
export const placeRef = split;

const pathCache = new Map<string, { pts: [number, number][]; len: number }>();
export function findPath(zoneId: string, zone: Zone, from: string, to: string): { pts: [number, number][]; len: number } {
  const key = `${zoneId}|${from}|${to}`; const hit = pathCache.get(key); if (hit) return hit;
  const adj = new Map<string, [string, number][]>();
  const P = (n: string) => { const p = zone.places[n]; if (!p) throw new Error(`${zoneId} 沒有地點 ${n}`); return p.pos; };
  for (const [a, b] of zone.links) {
    const d = Math.hypot(P(a)[0] - P(b)[0], P(a)[1] - P(b)[1]);
    (adj.get(a) ?? adj.set(a, []).get(a)!).push([b, d]); (adj.get(b) ?? adj.set(b, []).get(b)!).push([a, d]);
  }
  const dist = new Map([[from, 0]]), prev = new Map<string, string>(), open = new Set([from]);
  while (open.size) {
    let cur = '', best = Infinity;
    for (const n of open) if (dist.get(n)! < best) { best = dist.get(n)!; cur = n; }
    if (cur === to) break;
    open.delete(cur);
    for (const [n, d] of adj.get(cur) ?? []) { const nd = best + d; if (nd < (dist.get(n) ?? Infinity)) { dist.set(n, nd); prev.set(n, cur); open.add(n); } }
  }
  if (from !== to && !prev.has(to)) throw new Error(`${zoneId} 路網不通：${from} → ${to}`);
  const names = [to]; while (names[0] !== from) names.unshift(prev.get(names[0]!)!);
  const r = { pts: names.map(P) as [number, number][], len: dist.get(to) ?? 0 };
  pathCache.set(key, r); return r;
}
function along(pts: [number, number][], d: number): { x: number; z: number; face: number } {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!; const l = Math.hypot(bx - ax, bz - az);
    if (d <= l || i === pts.length - 1) { const t = l ? Math.min(1, d / l) : 1; return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, face: Math.atan2(bx - ax, bz - az) }; }
    d -= l;
  }
  const p = pts[0]!; return { x: p[0], z: p[1], face: 0 };
}

interface Stop { t: number; place: string; act: string }
interface Leg { zone: string; a: string; b: string; len: number }
interface Trip { start: number; end: number; from: string; to: string; act: string; legs: Leg[] }

/** 把當日作息與避雨時段攤平成絕對時間軸（含前一日，跨夜才接得上）。 */
function timeline(npc: Npc, day: number): Stop[] {
  const stops: Stop[] = [];
  for (const base of [(day - 2) * DAY, (day - 1) * DAY]) {
    const list = npc.schedule.map(e => ({ t: base + toMin(e.at), place: e.place, act: e.act })).sort((a, b) => a.t - b.t);
    const w = npc.rain && base >= 0 ? rainWindow(base / DAY + 1) : null;
    if (!w) { stops.push(...list); continue; }
    const r0 = base + w[0], r1 = base + w[1];
    const during = list.filter(s => s.t <= r1).at(-1) ?? stops.at(-1);
    stops.push(...list.filter(s => s.t < r0), { t: r0, place: npc.rain!.place, act: npc.rain!.act });
    if (during) stops.push({ ...during, t: r1 });
    stops.push(...list.filter(s => s.t > r1));
  }
  return stops;
}
/** 從一處走到另一處的分段；跨區時經過門口（規約：村莊的 `door_<zone>` 對室內的 `exit`）。 */
function route(data: GameData, from: string, to: string): Leg[] {
  if (from === to) return [];
  const [z0, n0] = split(from), [z1, n1] = split(to), legs: [string, string, string][] = [];
  if (z0 === z1) legs.push([z0, n0, n1]);
  else if (z0 === 'inn1' && z1 === 'inn2') legs.push([z0, n0, 'stairs_foot'], [z1, 'exit', n1]);
  else if (z0 === 'inn2' && z1 === 'inn1') legs.push([z0, n0, 'exit'], [z1, 'stairs_foot', n1]);
  else {
    if (z0 === 'inn2') legs.push([z0, n0, 'exit'], ['inn1', 'stairs_foot', 'exit']); else if (z0 !== 'village') legs.push([z0, n0, 'exit']);
    const door = (z: string) => 'door_' + (z === 'inn2' ? 'inn1' : z);
    legs.push(['village', z0 === 'village' ? n0 : door(z0), z1 === 'village' ? n1 : door(z1)]);
    if (z1 === 'inn2') legs.push(['inn1', 'exit', 'stairs_foot'], [z1, 'exit', n1]); else if (z1 !== 'village') legs.push([z1, 'exit', n1]);
  }
  return legs.map(([zone, a, b]) => ({ zone, a, b, len: findPath(zone, data.zones[zone]!, a, b).len }));
}
/** 每日行程只算一次。前一段還沒走完時，下一段順延，不會瞬移。 */
const trips = new WeakMap<GameData, Map<string, Trip[]>>();
export function tripsOf(data: GameData, id: string, day: number): Trip[] {
  let m = trips.get(data); if (!m) trips.set(data, m = new Map());
  const key = `${id}|${day}`; const hit = m.get(key); if (hit) return hit;
  const npc = data.npcs[id]!, out: Trip[] = [];
  for (const s of timeline(npc, day)) {
    const prev = out.at(-1), from = prev?.to ?? s.place, start = Math.max(s.t, prev?.end ?? -Infinity), legs = route(data, from, s.place);
    out.push({ start, end: advance(start, legs.reduce((n, l) => n + l.len, 0) / npc.speed), from, to: s.place, act: s.act, legs });
  }
  if (m.size > 400) m.clear();
  m.set(key, out); return out;
}

// 井與攤前花缸，單趟 3.6 米，腳程沿用村民資料。收工前只接來得及走完的一趟。
// 時間由世界時鐘還原，對話時停在原格，不依賴上一個畫面或存檔新增欄位。
export const WATER_PERIOD = 25;
function waterRun(p: NpcPose, speed: number, elapsed: number, remaining: number): NpcPose {
  const t = elapsed % WATER_PERIOD;
  if (remaining + t < WATER_PERIOD) return { ...p, act: 'idle' };
  p.waterTime = t;
  const stride = (start: number, len: number) => Math.max(0, Math.min(len, (t - start) * speed));
  p.z += stride(11, .6) + stride(12.5, 3) - stride(20.4, 3.6);
  p.moving = (t >= 11 && t < 11.5) || (t >= 12.5 && t < 15) || (t >= 20.4 && t < 23.4);
  const turn = (s: number) => { const k = Math.min(1, Math.max(0, t - s)); return k * k * (3 - 2 * k); };
  p.face = Math.PI * (1 - turn(11.5) + turn(19.4));
  return p;
}

export function npcPose(data: GameData, npcId: string, s: GameState, clock = s.clock): NpcPose | null {
  const npc = data.npcs[npcId]!;
  if (!evalCondition(npc.when, s)) return null;
  const at = (place: string, act: string): NpcPose => {
    const [zone, name] = split(place), p = data.zones[zone]?.places[name];
    if (!p) throw new Error(`${npcId} 的地點不存在：${place}`);
    return { zone, x: p.pos[0], z: p.pos[1], face: p.face, act, moving: false, place };
  };
  const forced = npc.overrides.find(o => evalCondition(o.when, s));
  if (forced) return at(forced.place, forced.act);
  const list = tripsOf(data, npcId, dayOf(clock));
  let i = list.length - 1; while (i > 0 && list[i]!.start > clock) i--;
  const cur = list[i]!;
  if (clock >= cur.end) {
    const p = at(cur.to, cur.act);
    return cur.act === 'haul' && npcId === 'water'
      ? waterRun(p, npc.speed, secondsBetween(cur.end, clock), secondsBetween(clock, list[i + 1]?.start ?? clock + DAY))
      : p;
  }
  let d = secondsBetween(cur.start, clock) * npc.speed; // speed 是公尺／真實秒
  for (const l of cur.legs) {
    if (d < l.len) return { zone: l.zone, ...along(findPath(l.zone, data.zones[l.zone]!, l.a, l.b).pts, d), act: 'walk', moving: true, place: cur.to };
    d -= l.len;
  }
  return at(cur.to, cur.act);
}
export const isSheltering = (npc: Npc, clock: number) => !!npc.rain && isRaining(clock) && timeOfDay(clock) >= 0;
