// 室內：四面牆與梁架，外加只投影的遮光殼，讓陽光從窗格落進屋裡。
// 每間屋子各有一份設定（牆身、裙板、地面、屋頂、窗型、燈具），走進門就認得出是誰家。
import type * as THREE from 'three';
import type { Zone } from '../data/schema.ts';
import { roof, lattice, lantern, leaf, type Out } from './arch.ts';
import { FLAG_LINING, Kit, S, type Surf } from './kit.ts';
import { OUTSIDE } from './camera.ts';

type Win = 'grid' | 'step' | 'ice' | 'bars' | 'moon';
type LampKind = 'red' | 'paper' | 'hex' | 'oil';
interface Room {
  H: number; /** 北牆開間數；奇數時正中沒有柱，匾額才不會被切到。 */ nb: number; wood: string; dark: string; log?: boolean; wall: Surf;
  dado?: { h: number; s: Surf; frame?: string }; floor: 'board' | 'tile' | 'flag' | 'earth'; fc: string[]; roof: Surf; rafter: string;
  win: { n: number[]; e: number[]; w: number[]; st: Win; W: number; h: number; y: number }; moon?: [('e' | 'w'), number]; lamps: [number, number, LampKind][];
}
const ROOMS: Record<string, Room> = {
  // 客棧：紅木、暖白牆、三盞紅燈籠，熱鬧
  inn: { H: 3.7, nb: 6, wood: '#7a4630', dark: '#4b362a', wall: S('linen', '#cbbd9f', { wear: 0.5 }), dado: { h: 0.84, s: S('plank', '#8a6248') }, floor: 'board', fc: ['#b7a084', '#a69077', '#af987c'], roof: S('plank', '#6b5442', { ao: 0.6 }), rafter: '#7d5b42', win: { n: [1, 3, 5], e: [1, 2], w: [1, 2], st: 'grid', W: 1.5, h: 1.15, y: 1.72 }, lamps: [[-3.9, 0.6, 'red'], [3.7, 0.6, 'red'], [0.3, -2.0, 'red']] },
  shrine: { H: 4.4, nb: 5, wood: '#7e3426', dark: '#4b2c24', wall: S('plaster', '#cfc3a8'), dado: { h: 0.84, s: S('brick', '#a9a69e') }, floor: 'flag', fc: ['#a9a699'], roof: S('plank', '#5d4538', { ao: 0.6 }), rafter: '#7d5b42', win: { n: [], e: [1, 2], w: [1, 2], st: 'step', W: 1.5, h: 1.3, y: 1.9 }, lamps: [[-3, 1.0, 'paper'], [3, 1.0, 'paper']] },
  // 鐵匠鋪：磚牆砌到一人高，上頭土牆燻黑；高處只有透氣的直欞小窗，光靠爐火與油燈
  smithy: { H: 3.9, nb: 4, wood: '#4a382c', dark: '#33271f', wall: S('mud', '#8d7a60'), dado: { h: 1.72, s: S('brick', '#8f857a') }, floor: 'flag', fc: ['#938d82'], roof: S('plank', '#43362c', { ao: 0.5 }), rafter: '#54422f', win: { n: [1, 2], e: [1], w: [1], st: 'bars', W: 1.5, h: 0.52, y: 2.86 }, lamps: [[3.9, 0.9, 'oil'], [-1.4, 1.7, 'oil']] },
  // 王家：蜜色松木、米黃牆、一盞紙燈罩著飯桌
  home: { H: 3.0, nb: 3, wood: '#9a7350', dark: '#6b4e37', wall: S('linen', '#d6c39a', { wear: 0.5 }), dado: { h: 0.62, s: S('plank', '#b08a62') }, floor: 'board', fc: ['#cfb08a', '#c2a27c', '#c9aa86'], roof: S('plank', '#8f6f50', { ao: 0.62 }), rafter: '#a07c58', win: { n: [2], e: [1], w: [1], st: 'step', W: 1.7, h: 1.05, y: 1.72 }, lamps: [[0.3, -0.5, 'paper']] },
  // 老農家：夯土地、黃泥牆、原木柱、茅草頂，矮
  farm: { H: 2.72, nb: 3, wood: '#8a7050', dark: '#6d5840', log: true, wall: S('mud', '#cbb083'), dado: { h: 0.36, s: S('block', '#9d998c') }, floor: 'earth', fc: ['#b89f78'], roof: S('thatch', '#a08c60', { ao: 0.7 }), rafter: '#8f7a58', win: { n: [2], e: [], w: [1], st: 'bars', W: 1.15, h: 0.82, y: 1.66 }, lamps: [[0.35, 0.35, 'oil']] },
  // 藥舖：青白牆、方磚地、淺木高裙板、月洞窗、六角宮燈，清爽
  clinic: { H: 3.4, nb: 5, wood: '#8d6c4c', dark: '#5f4836', wall: S('linen', '#d5dccb', { wear: 0.35 }), dado: { h: 1.02, s: S('plank', '#a68560'), frame: '#8d6c4c' }, floor: 'tile', fc: ['#8f938c', '#858982', '#999c93'], roof: S('plank', '#7f6750', { ao: 0.62 }), rafter: '#92735a', win: { n: [0, 4], e: [0], w: [], st: 'ice', W: 1.35, h: 1.2, y: 1.86 }, moon: ['e', 1], lamps: [[-2.9, 0.3, 'hex'], [2.0, 0.9, 'hex']] },
  // 雜貨：綠漆裙板、朱柱、深色地板，櫃檯上一盞紅燈，其餘的顏色靠貨
  shop: { H: 3.3, nb: 3, wood: '#7a3a2a', dark: '#4c2a22', wall: S('plank', '#f6d6a4'), dado: { h: 1.12, s: S('plank', '#5b7464'), frame: '#47604f' }, floor: 'board', fc: ['#8f7560', '#846b57', '#99806a'], roof: S('plank', '#5a4434', { ao: 0.6 }), rafter: '#6f5240', win: { n: [], e: [0, 2], w: [2], st: 'grid', W: 1.3, h: 1.0, y: 1.9 }, lamps: [[2.3, 0.4, 'red'], [-2.5, 1.0, 'paper']] },
};

/** 冰裂紋：把窗面反覆用斜線切開。 */
function ice(k: Kit, w: number, h: number, c: Surf) {
  let q = 77 + Math.round(w * 100); const r = () => (q = (q * 16807) % 2147483647) / 2147483647; type P = [number, number]; const cut = (poly: P[], d: number) => {
    let A = 0; poly.forEach((p, i) => { const n = poly[(i + 1) % poly.length]!; A += p[0] * n[1] - n[0] * p[1]; }); if (d <= 0 || Math.abs(A) < 0.06) return; const L = poly.map((p, i) => { const n = poly[(i + 1) % poly.length]!; return Math.hypot(n[0] - p[0], n[1] - p[1]); }), a = L.indexOf(Math.max(...L)); let b = (a + (poly.length >> 1) + (r() < 0.4 ? 1 : 0)) % poly.length; if (b === a) b = (a + 1) % poly.length;
    const at = (i: number): P => { const t = 0.32 + 0.36 * r(), p = poly[i]!, n = poly[(i + 1) % poly.length]!; return [p[0] + (n[0] - p[0]) * t, p[1] + (n[1] - p[1]) * t]; }, x = at(a), y = at(b); k.beam([x[0], x[1], 0.008], [y[0], y[1], 0.008], 0.017, 0.028, c, { skip: 'z' }); const one: P[] = [x], two: P[] = [y]; for (let i = (a + 1) % poly.length; ; i = (i + 1) % poly.length) { one.push(poly[i]!); if (i === b) break; } one.push(y); for (let i = (b + 1) % poly.length; ; i = (i + 1) % poly.length) { two.push(poly[i]!); if (i === a) break; } two.push(x); cut(one, d - 1); cut(two, d - 1);
  }; cut([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], 6);
}
function windowOf(k: Kit, st: Win, w: number, h: number, c: string) {
  if (st === 'grid' || st === 'step') { lattice(k, w, h, { c, lit: 1, style: st }); return; } const wd = S('timber', c), b = 0.055; if (st === 'moon') {
    const r = h / 2; k.disc2(r, 32, 0, S('linen', '#e8e2cc', { e: 1, wear: 0.05 })); k.in(0, 0, 0, 0, () => k.lathe([[r - 0.03, -0.02], [r - 0.03, 0.05], [r, 0.07], [r + 0.075, 0.07], [r + 0.1, 0.045], [r + 0.1, -0.02]], 40, wd), Math.PI / 2); const t = 0.02; for (let i = -3; i <= 3; i++) { const o = i * r / 3.6, l = Math.sqrt(r * r - o * o) * 2 - 0.02; if (i) { k.box(o, 0, 0.02, t, l, 0.03, wd, { skip: 'z' }); k.box(0, o, 0.02, l, t, 0.03, wd, { skip: 'z' }); } } k.in(0, 0, 0.012, 0, () => k.lathe([[r / 3.6 + 0.10, 0], [r / 3.6 + 0.10, 0.03], [r / 3.6 + 0.14, 0.03], [r / 3.6 + 0.14, 0]], 28, wd), Math.PI / 2); return;
  }
  k.quad([[-w / 2, -h / 2, -0.012], [w / 2, -h / 2, -0.012], [w / 2, h / 2, -0.012], [-w / 2, h / 2, -0.012]], S('linen', st === 'bars' ? '#cdbf9a' : '#e8e4d2', { e: st === 'bars' ? 0.8 : 1, wear: 0.05 }), [0.8, 0.8, 0.8, 0.8]);
  for (const s of [1, -1]) { k.box(s * (w - b) / 2, 0, 0.01, b, h, 0.08, wd, { bevel: 0.008, skip: 'z' }); k.box(0, s * (h - b) / 2, 0.01, w, b, 0.08, wd, { bevel: 0.008, skip: 'z' }); }
  if (st === 'ice') { ice(k, w - b * 2, h - b * 2, wd); return; } const n = Math.round(w / 0.125); for (let i = 1; i < n; i++) k.in(-w / 2 + w * i / n, 0, 0.012, Math.PI / 4, () => k.box(0, 0, 0, 0.034, h - b, 0.034, wd)); if (h > 0.7) k.box(0, 0, 0.018, w - b, 0.04, 0.05, wd, { skip: 'z' });
}
/** 六角宮燈：木骨紗面，下垂穗子。 */
function hexlamp(k: Kit, x: number, y: number, z: number, str: number) {
  k.in(x, y, z, 0, () => { const w = S('furn', '#5f3a28'), r = 0.19; k.lathe([[r * 0.9, -0.19], [r, -0.18], [r, 0.18], [r * 0.9, 0.19]], 6, S('linen', '#ece3c6', { e: 2, wear: 0 }), { hard: true }); for (const h of [-0.2, 0.2]) k.lathe([[0.02, h - 0.022], [r + 0.03, h - 0.022], [r + 0.035, h], [r + 0.03, h + 0.022], [0.02, h + 0.022]], 6, w, { hard: true }); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; k.in(Math.sin(a) * (r + 0.005), 0, Math.cos(a) * (r + 0.005), a, () => k.box(0, 0, 0, 0.018, 0.38, 0.018, w)); k.tube([[Math.sin(a) * 0.21, 0.21, Math.cos(a) * 0.21], [Math.sin(a) * 0.27, 0.235, Math.cos(a) * 0.27], [Math.sin(a) * 0.285, 0.28, Math.cos(a) * 0.285]], 0.009, 5, w); }
    k.lathe([[0.17, 0.22], [0.09, 0.27], [0.03, 0.31], [0.001, 0.33]], 6, w, { hard: true }); k.tube([[0, 0.3, 0], [0, 0.3 + str, 0]], 0.008, 4, S('sack', '#3a2a20')); k.lathe([[0.016, -0.23], [0.024, -0.28], [0.03, -0.46], [0.02, -0.47]], 7, S('sack', '#b0823a')); });
}
/** 吊著的鐵油燈：淺盤、三條鐵鍊、一苗火。 */
function oillamp(k: Kit, out: Out, x: number, y: number, z: number, top: number) {
  k.in(x, y, z, 0, () => { const fe = S('iron', '#4a4640'); k.lathe([[0.001, -0.05], [0.10, -0.03], [0.19, 0.03], [0.205, 0.055], [0.19, 0.055], [0.10, 0.0], [0.001, -0.015]], 18, fe); k.disc(0.15, 0.022, 16, S('silt', '#2e241a')); for (let i = 0; i < 3; i++) { const a = i * 2.094; k.tube([[Math.sin(a) * 0.195, 0.05, Math.cos(a) * 0.195], [0, 0.55, 0]], 0.006, 4, fe); } k.tube([[0, 0.55, 0], [0, top - y, 0]], 0.008, 4, fe); k.lathe([[0.035, 0.52], [0.045, 0.55], [0.001, 0.6]], 8, fe); k.lathe([[0.012, 0.0], [0.014, 0.05], [0.004, 0.08]], 6, S('sack', '#d8c8a0')); });
  const w = k.world(x, y + 0.05, z); out.flames.push({ x: w.x, y: w.y, z: w.z, s: 0.24 });
}

/** 每間屋子的出口都長一個樣：門楣上一張「出入平安」，門內一塊滾紅邊的草墊。 */
function doorway(k: Kit, out: Out, hd: number, dh: number) {
  const red = S('sack', '#8c3a28'), w = 1.7, d = 0.95, z = hd - 0.75; k.box(0, 0.012, z, w, 0.024, d, S('sack', '#b39a68')); for (const s of [-1, 1]) { k.box(s * (w / 2 - 0.07), 0.018, z, 0.08, 0.026, d - 0.06, red); k.box(0, 0.018, z + s * (d / 2 - 0.07), w - 0.06, 0.026, 0.08, red); }
  out.signs.push({ x: 0, y: dh + 0.3, z: hd - 0.045, rot: Math.PI, w: 1.36, h: 0.34, text: '出入平安', style: 'couplet' });
}
/** 二樓門外的樓梯間：門檻外一小段平台，欄杆順著樓梯往下斜，底下透上來大堂的燈火。踏階尺寸單位為米。 */
const WELL = { land: 0.62, n: 11, run: 0.34, rise: 0.24, half: 1.24 };
function stairwell(k: Kit, out: Out, hd: number, H: number, R: Room, wood: Surf, dark: Surf) {
  const y0 = 0.07, z0 = hd + 0.1, z1 = hd + WELL.land, hx = WELL.half, L = WELL.n * WELL.run, bottom = y0 - WELL.n * WELL.rise, end = z1 + L + 0.6, deck = S('floor', R.fc[0]), tread = S('plank', '#8d6a4b');
  for (let i = 0; i < 3; i++) k.box(0, y0 - 0.03, z0 + (i + 0.5) * (z1 - z0) / 3, hx * 2, 0.06, (z1 - z0) / 3 - 0.012, deck, { bevel: 0.006 });
  for (let i = 1; i <= WELL.n; i++) { const y = y0 - i * WELL.rise, z = z1 + (i - 0.5) * WELL.run; k.box(0, y - 0.03, z, hx * 2 - 0.1, 0.06, WELL.run + 0.05, tread, { bevel: 0.01 }); k.box(0, y + WELL.rise / 2 - 0.03, z - WELL.run / 2 + 0.01, hx * 2 - 0.1, WELL.rise, 0.02, S('plank', '#6d5039')); }
  // 扶手：平台上兩根望柱，之後一路往下。收在門洞看得見的寬度裡，站在房裡就讀得出那是樓梯
  for (const s of [-1, 1]) { const x = s * 0.5; k.box(x, y0 + 0.52, z1 - 0.05, 0.12, 1.06, 0.12, wood, { bevel: 0.014 }); k.at_(x, y0 + 1.05, z1 - 0.05); k.lathe([[0.075, 0], [0.085, 0.03], [0.04, 0.06], [0.075, 0.12], [0.06, 0.18], [0.001, 0.2]], 12, wood); k.pop(); k.beam([x, y0 + 0.92, z1 - 0.05], [x, bottom + 0.92, z1 + L], 0.075, 0.085, S('furn', R.wood)); k.beam([x, y0 + 0.42, z1 - 0.05], [x, bottom + 0.42, z1 + L], 0.045, 0.05, wood); for (let i = 1; i < WELL.n; i++) { const t = i / WELL.n; k.box(x, y0 - WELL.rise * WELL.n * t + 0.46, z1 + L * t, 0.036, 0.92, 0.036, wood); } }
  // 三面牆、天花與盡頭的窗；只有朝裡的一面，鏡頭退到外頭時不擋
  const mid = (H + bottom) / 2, tall = H - bottom, D = R.dado?.s ?? R.wall; for (const s of [-1, 1]) k.in(s * hx, 0, (hd + end) / 2, -s * Math.PI / 2, () => { k.box(0, mid, -0.03, end - hd, tall, 0.06, R.wall, { skip: 'xXyYz', aoB: 0.5, aoT: 0.7 }); });
  for (const s of [-1, 1]) k.beam([s * (hx - 0.03), y0 + 0.2, z1], [s * (hx - 0.03), bottom + 0.2, z1 + L], 0.03, 0.34, D);
  k.in(0, 0, end, Math.PI, () => { k.box(0, mid, -0.03, hx * 2, tall, 0.06, R.wall, { skip: 'xXyYz', aoB: 0.45, aoT: 0.7 }); k.box(0, 0.9, 0.02, hx * 2, 0.1, 0.08, dark, { skip: 'z' }); k.in(0, 1.75, 0.03, 0, () => windowOf(k, 'grid', 1.3, 1.0, R.wood)); });
  k.quad([[-hx, H - 0.12, end], [-hx, H - 0.12, hd], [hx, H - 0.12, hd], [hx, H - 0.12, end]], S('plank', R.dark, { ao: 0.6 }));
  lantern(k, 0, 2.5, z1 + 1.1, { s: 0.9, string: H - 2.9, c: '#b8462c', e: 3 }); out.lamps.push({ x: 0, y: 2.35, z: z1 + 1.1, c: '#ffa75c', i: 7, r: 6, night: false }, { x: 0, y: bottom + 1.3, z: z1 + L - 0.3, c: '#ffb870', i: 9, r: 5.5, night: false, halo: false });
}

/**
 * 貼牆退鏡時會撤去鏡頭這一側的牆。若又正好在角落，部分視線根本不進房間。
 * 將地板、護牆板和梁架向牆外接一圈，讓越過屋角的視線落在同一間屋子的材質上。
 * 只畫內面，與房殼合批，不參與投影、碰撞或牆面淡出。樓上須留出完整樓梯井。
 */
function lining(k: Kit, R: Room, hw: number, hd: number, upstairs: boolean) {
  const from = k.n, x = hw + OUTSIDE + 0.5, z = hd + (upstairs ? WELL.land + WELL.n * WELL.run + 0.7 : 6.6);
  const ceiling = R.H + 1.1, height = ceiling + (upstairs ? WELL.n * WELL.rise + 0.25 : 0.06);
  const wood = S('timber', R.dark), deck = S(R.floor === 'board' ? 'floor' : R.floor === 'earth' ? 'dirt' : 'flag', R.fc[0]);
  const floor = (a: number, b: number, end: number) => k.quad([[a, -0.02, end], [b, -0.02, end], [b, -0.02, -z], [a, -0.02, -z]], deck);
  if (upstairs) {
    const h = WELL.half;
    floor(-x, -h, z); floor(h, x, z); floor(-h, h, hd + WELL.land);
    // 樓梯的斜面低於地板。撤去南牆時，樓梯下方由下層的地板接住。
    const low = -WELL.rise * WELL.n - 0.2;
    k.quad([[-h, low, z], [h, low, z], [h, low, hd], [-h, low, hd]], deck);
    for (const side of [-1, 1]) k.box(side * (h + 0.01), low / 2, (z + hd) / 2, 0.02, -low, z - hd, wood);
  } else floor(-x, x, z);
  k.quad([[-x, ceiling, z], [-x, ceiling, -z], [x, ceiling, -z], [x, ceiling, z]], S('plank', R.rafter));
  const panel = (span: number) => {
    const W = 2 * span, step = W / Math.ceil(W / 2.2);
    k.box(0, ceiling - height / 2, -0.04, W, height, 0.08, R.wall, { skip: 'xXyYz', aoB: 0.55, aoT: 0.6 });
    if (R.dado) k.box(0, R.dado.h / 2, 0.02, W, R.dado.h, 0.04, R.dado.s, { skip: 'xXyz', aoB: 0.65 });
    for (let u = -span; u < span; u += step) k.box(u, ceiling / 2, 0.05, 0.16, ceiling, 0.1, wood, { skip: 'yYz' });
    for (const y of [R.dado?.h ?? 0.14, R.H - 0.2]) k.box(0, y, 0.06, W, 0.1, 0.08, wood, { skip: 'xXz' });
  };
  for (const s of [-1, 1]) {
    k.in(s * x, 0, 0, -s * Math.PI / 2, () => panel(z));
    k.in(0, 0, s * z, s > 0 ? Math.PI : 0, () => panel(x));
  }
  for (let i = from; i < k.n; i++) k.at[i * 4] = k.at[i * 4]! | FLAG_LINING;
}

/** 門外先接石徑、低院牆和一間偏廂。鏡頭平移時門柱、院牆和遠景各按真實深度移動。
 * 獨立於碰撞，仍屬南牆，從屋外倒看時跟著南牆退開。 */
function yard(k: Kit, hd: number, style: string) {
  const farm = style === 'farm', temple = style === 'shrine';
  const timber = S('timber', temple ? '#954735' : '#674735');
  const stone = S('block', '#88877c'), cap = S('block', '#49565a');
  const paper = S('plaster_worn', farm ? '#bea584' : '#d4c6ab');
  const tones = ['#acaa9a', '#a4a292', '#939688', '#b7b2a1', '#96968a'];
  k.in(0, 0, hd, 0, () => {
    // 為門洞補內側厚度和收口，落差由兩道青石踏步接住。
    for (const side of [-1, 1]) {
      k.box(.64 * side, 1.31, .13, .10, 2.52, .23, timber, { bevel: .012 });
      k.box(.64 * side, .15, .16, .18, .28, .29, stone, { bevel: .02 });
    }
    k.box(0, .032, .36, 2.15, .075, .41, stone, { bevel:.014 });
    k.box(0, -.015, .74, 2.42, .09, .36, stone, { bevel:.012 });
    k.box(0, -.11, 3.45, 12, .16, 6.2, S('dirt', '#766d55'));
    for (let row=0; row<11; row++) for(let col=-6; col<=6; col++) {
      const x = (col + (row%2)*.5)*.81, z = 1.15+row*.45;
      k.box(x, -.035, z, .802, .084, .443, S('flag',tones[(row*13+col*col)%5]!), { bevel:.009, skip:'y' });
    }
    // 檐下掛燈，對著門縫留出側巷。不同住家讓出不同側。
    const side = farm || style==='shop' ? 1 : -1;
    k.in(side * 1.98, 0, 5.12, Math.PI, () => {
      k.box(0, 1.27, 0, 4.36, 2.54, .22, paper);
      k.box(0, .28, .12, 4.42, .56, .12, stone);
      for(const x of [-2,0,2]) k.box(x, 1.26, .16, .14, 2.52, .15, timber, {bevel:.012});
      for(const x of [-1,1]) k.in(x,1.43,.15,0,()=>windowOf(k, temple?'step':'grid',1.5,1.1,'#604333'));
      for(const y of [.63,2.23]) k.box(0,y,.22,4.4,.12,.13,timber);
      roof(k,{w:5.2,d:2.2,y:2.52,h:.82,up:.15,kind:farm?'thatch':'tile',tile:'#455259',gableWall:paper});
      lantern(k, side*1.63,1.81,.77,{ s:.8, string:.46, c:'#ac4027', e:3 });
    });
    k.in(-side*2.5,0,3.77,0,()=>{
      k.box(0,.51,0,3.7,1.02,.22,paper);
      for(const y of [.12,1.03]) k.box(0,y,0,3.8,.15,.34,y<1?stone:cap,{bevel:.02});
      for(const x of [-1.78,1.78]) k.box(x,.59,0,.21,1.18,.31,stone,{bevel:.015});
      for(let j=0;j<14;j++) {
        const x=.24*j-1.47, h=1.65+.78*Math.sin(j*3.21)+.4*Math.cos(j*6.2);
        const stalk=S('bamboo',j%2?'#66724b':'#818257');
        k.tube([[x,0,.4],[x+.18,1.35,.42],[x+.45,h+1,.53]],.038,7,stalk);
        for(let i=0;i<5;i++){
          const a=x+.21+.042*i, y=1.18+h*i/5, d=(i%2?1:-1)*.45;
          k.quad([[a,y,.36],[a+d*.42,y+.15,.35],[a+d,y+.14,.36],[a+d*.44,y+.07,.36]],stalk);
        }
      }
    });
  });
}

export function interior(k: Kit, zone: Zone, out: Out): THREE.BufferGeometry {
  const [w, d] = zone.size ?? [10, 8], st = (zone.layout.style as string) ?? 'home', R = ROOMS[st] ?? ROOMS.home!, H = R.H, nb = st === 'inn' ? Math.round(w / 2.4) : R.nb, wood = S('timber', R.wood), dark = S('timber', R.dark), hw = w / 2 + 0.35, hd = d / 2 + 0.3;
  k.seed = Math.round(w * 13 + d * 7);
  // 地面
  if (R.floor === 'board') { const n = Math.ceil((d + 1.2) / 0.55); for (let i = 0; i < n; i++) k.quad([[-hw, 0, hd + 0.5 - i * 0.55], [hw, 0, hd + 0.5 - i * 0.55], [hw, 0, hd + 0.5 - (i + 1) * 0.55], [-hw, 0, hd + 0.5 - (i + 1) * 0.55]], S('floor', R.fc[i % R.fc.length]), [1, 1, 1, 1], 'u', undefined, [(i * 0.37) % 1, i * 0.25]); }
  else if (R.floor === 'tile') { const t = 0.62, nx = Math.ceil(hw / t), nz = Math.ceil((hd + 0.4) / t), g = 0.007; k.quad([[-hw, -0.006, hd + 0.5], [hw, -0.006, hd + 0.5], [hw, -0.006, -hd], [-hw, -0.006, -hd]], S('silt', '#5a5a54')); for (let i = -nx; i < nx; i++) for (let j = -nz; j < nz; j++) { const x0 = Math.max(-hw, i * t + g), x1 = Math.min(hw, (i + 1) * t - g), z0 = j * t + g, z1 = Math.min(hd + 0.5, (j + 1) * t - g); if (x1 <= x0 || z1 <= z0) continue; const h = Math.abs(Math.sin(i * 12.9 + j * 78.2) * 43758) % 1; k.quad([[x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]], S('furn', R.fc[Math.floor(h * R.fc.length)], { wear: 0.1, rep: 2.6 }), [1, 1, 1, 1], undefined, undefined, [h * 3, h * 7]); } }
  else k.grid((u, v) => [(u - 0.5) * hw * 2, 0, (0.5 - v) * (d + 1.4) + 0.2], 8, 8, S(R.floor === 'earth' ? 'dirt' : 'flag', R.fc[0]));
  // 柱與牆
  const bw = hw * 2 / nb, ns = Math.max(3, Math.round(d / 2.4)), bs = (hd * 2) / ns, post = (x: number, z: number) => { k.at_(x, 0, z); if (R.log) { k.lathe([[0.17, 0], [0.18, 0.07], [0.13, 0.1]], 9, S('block', '#97948a')); k.lathe([[0.105, 0.08], [0.098, H * 0.4], [0.108, H * 0.7], [0.09, H]], 9, S('bark', '#a89272', { rep: 0.8 })); } else { k.lathe([[0.2, 0], [0.21, 0.06], [0.16, 0.14]], 10, S('block', '#a7a49a')); k.lathe([[0.13, 0.12], [0.12, H]], 10, wood); } k.pop(); };
  for (let i = 0; i <= nb; i++) post(-hw + i * bw, -hd); for (const s of [-1, 1]) for (let i = 1; i <= ns; i++) post(s * hw, -hd + i * bs);
  const panel = (W: number, win: Win | null, i: number, wy = R.win.y) => {
    const D = R.dado; k.box(0, H / 2, -0.03, W, H, 0.08, R.wall, { skip: 'xXyYz', aoB: 0.72, aoT: 0.7 }); if (D) { k.box(0, D.h / 2, 0.015, W, D.h, 0.05, D.s, { skip: 'xXyz', aoB: 0.7 }); if (D.frame) { const f = S('timber', D.frame), n = Math.max(2, Math.round(W / 0.8)), q = (W - 0.24) / n; for (let j = 0; j < n; j++) { const x = -W / 2 + 0.12 + (j + 0.5) * q; for (const e of [-1, 1]) { k.box(x + e * (q / 2 - 0.05), D.h / 2, 0.05, 0.045, D.h - 0.16, 0.03, f, { bevel: 0.007, skip: 'z' }); k.box(x, D.h / 2 + e * (D.h / 2 - 0.11), 0.05, q - 0.1, 0.045, 0.03, f, { bevel: 0.007, skip: 'z' }); } } } if (st !== 'farm') k.box(0, D.h + 0.02, 0.04, W, 0.07, 0.1, st === 'smithy' ? S('block', '#7f7a70') : wood, { bevel: 0.01, skip: 'z' }); }
    if (st !== 'farm' && st !== 'smithy') k.box(0, H - 0.5, 0.03, W, 0.12, 0.12, wood, { skip: 'z' }); k.box(0, H - 0.1, 0.03, W, 0.24, 0.16, dark, { bevel: 0.014, skip: 'z' }); if (win) k.in(0, wy, 0.05, 0, () => windowOf(k, win, win === 'moon' ? 1.6 : Math.min(R.win.W, W - 0.5), win === 'moon' ? 1.6 : R.win.h, R.wood)); void i;
  };
  for (let i = 0; i < nb; i++) k.in(-hw + (i + 0.5) * bw, 0, -hd, 0, () => panel(bw, (st === 'inn' ? (zone.layout.up ? [1, 3] : [3]) : R.win.n).includes(i) ? R.win.st : null, i));
  for (const [s, side] of [[-1, 'w'], [1, 'e']] as const) for (let i = 0; i < ns; i++) k.in(s * hw, 0, -hd + (i + 0.5) * bs, -s * Math.PI / 2, () => panel(bs, R.moon?.[0] === side && R.moon[1] === i ? 'moon' : R.win[side].includes(i) ? R.win.st : null, i, R.moon?.[0] === side && R.moon[1] === i ? 1.98 : R.win.y));
  // 梁架與屋頂：桁、椽、望板或茅草，全部看得到
  const bark = S('bark', '#9c8664', { rep: 0.8 }), log = (a: [number, number, number], b: [number, number, number], r: number) => k.tube([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.02, (a[2] + b[2]) / 2], b], r, 7, bark);
  const flat = st === 'inn' && !zone.layout.up; // 客棧一樓上面還有一層：大樑、擱柵、樓板
  if (flat) { for (let i = 1; i < nb; i++) { const x = -hw + i * bw; k.beam([x, H + 0.02, -hd], [x, H + 0.02, hd], 0.24, 0.30, dark, { bevel: 0.02 }); } const nj = Math.round(hd * 2 / 0.58); for (let i = 0; i <= nj; i++) k.box(0, H + 0.23, -hd + i * hd * 2 / nj, hw * 2, 0.15, 0.10, S('timber', R.rafter, { ao: 0.8 }), { skip: 'xXY' }); const nb2 = Math.ceil(hw * 2 / 0.34); for (let i = 0; i < nb2; i++) { const x0 = -hw + i * 0.34, x1 = Math.min(hw, x0 + 0.333); k.quad([[x0, H + 0.305, -hd], [x1, H + 0.305, -hd], [x1, H + 0.305, hd], [x0, H + 0.305, hd]], S('floor', ['#8a6a4e', '#7d5f46', '#836449'][(i * 7) % 3]!), [0.8, 0.8, 0.8, 0.8], 'v', undefined, [(i * 0.37) % 1, i * 0.21]); } for (const s of [-1, 1]) k.box(s * hw, H + 0.05, 0, 0.2, 0.24, hd * 2, dark); }
  else {
  for (let i = 1; i < nb; i++) { const x = -hw + i * bw; if (R.log) { log([x, H + 0.02, -hd], [x, H + 0.02, hd], 0.105); log([x, H + 0.05, 0], [x, H + 0.82, 0], 0.07); for (const s of [-1, 1]) log([x, H + 0.1, s * hd * 0.6], [x, H + 0.78, 0], 0.055); continue; } k.beam([x, H + 0.02, -hd], [x, H + 0.02, hd], 0.2, 0.26, dark, { bevel: 0.018 }); k.box(x, H + 0.42, 0, 0.14, 0.6, 0.14, wood); for (const s of [-1, 1]) k.beam([x, H + 0.12, s * hd * 0.62], [x, H + 0.78, 0], 0.1, 0.12, wood); }
  for (const z of [-0.98, -0.5, 0, 0.5, 0.98]) { const y = R.log ? H + 0.18 + 0.62 * (1 - Math.abs(z)) : H + 0.115 + 0.66 * (1 - Math.abs(z)); if (R.log) log([-hw, y, z * hd], [hw, y, z * hd], 0.075); else k.box(0, y, z * hd, hw * 2, 0.15, 0.15, wood); } for (const s of [-1, 1]) k.box(s * hw, H + 0.05, 0, 0.2, 0.24, hd * 2, dark);
  const nr = Math.round(hw * 2 / (R.log ? 0.62 : 0.46)); for (let i = 0; i <= nr; i++) for (const s of [-1, 1]) { const x = -hw + i * hw * 2 / nr; if (R.log) k.tube([[x, H + 0.26, s * hd], [x + 0.03 * Math.sin(i * 3), H + 0.92, 0]], 0.036, 6, S('bamboo', '#a08c58')); else k.beam([x, H + 0.26, s * hd], [x, H + 0.92, 0], 0.075, 0.09, S('timber', R.rafter, { ao: 0.7 }), { skip: 'Y' }); }
  for (const s of [-1, 1]) k.grid((u, v) => [(u - 0.5) * hw * 2, H + 0.34 + 0.66 * v, s * hd * (1 - v)], 6, 3, R.roof, { flip: s > 0, uv: (u, v) => [u * hw, v * hd / 1.8] });
  }
  for (const s of [-1, 1]) k.box(0, H + 0.2, s * hd, hw * 2, 0.44, 0.07, R.log ? R.wall : S('plank', R.dark, { ao: 0.6 }), { skip: 'xXyY' });
  // 南牆：大門居中、兩側窗
  for (const s of [-1, 1]) k.in(s * hw, H + 0.35, 0, -s * Math.PI / 2, () => k.poly([[-hd, -0.35, 0], [hd, -0.35, 0], [0, 0.66, 0]], R.wall, [0, 0, 1])); const dw = 2.4, sw = hw - dw / 2, np = Math.max(1, Math.round(sw / 2.2)), pw2 = sw / np, sy = Math.min(R.win.y, 1.9), sWin: Win = st === 'smithy' ? 'grid' : R.win.st;
  for (const s of [-1, 1]) for (let i = 0; i < np; i++) { const x = s * (dw / 2 + (i + 0.5) * pw2); k.in(x, 0, hd, Math.PI, () => panel(pw2, sWin, i, sy)); out.shafts.push([x, sy, hd - 0.08, Math.min(R.win.W, pw2 - 0.5), st === 'smithy' ? 1.0 : R.win.h]); } for (const s of [-1, 1]) { post(s * dw / 2, hd); }
  k.in(0, 0, hd, Math.PI, () => { const dh = Math.min(H - 0.84, 2.6); k.box(0, (H + dh) / 2, 0, dw, H - dh, 0.08, R.wall, { skip: 'xXyYz' }); k.box(0, dh, 0.03, dw, 0.14, 0.14, wood, { bevel: 0.012, skip: 'z' }); for (const s of [-1, 1]) { k.in(s * 0.86, 0.1, 0.0, 0, () => leaf(k, 0.52, dh - 0.18, R.wood, 1)); } if (!zone.layout.up) for (const s of [-1, 1]) k.in(s * 0.6, 0.1, 0.0, s * -1.2, () => k.in(-s * 0.3, 0, 0, 0, () => leaf(k, 0.58, dh - 0.18, R.wood, 1))); });
  k.box(0, 0.05, hd + 0.02, 2.4, 0.12, 0.22, dark, { bevel: 0.015 }); doorway(k, out, hd, Math.min(H - 0.84, 2.6)); if (zone.layout.up) stairwell(k, out, hd, H, R, wood, dark);
  if (!zone.layout.up) { yard(k, hd, st); out.shafts.push([0, 1.35, hd - 0.05, 1.06, 2.3]); }
  // 燈
  for (const [x, z, kd] of R.lamps) { const y = kd === 'oil' ? Math.min(H - 0.62, 2.42) : H - (H < 3.2 ? 0.86 : 0.98), str = H - y - 0.03; if (kd === 'hex') hexlamp(k, x, y, z, str - 0.3); else if (kd === 'oil') oillamp(k, out, x, y, z, H + 0.1); else lantern(k, x, y, z, { s: 1.05, string: str - 0.2, c: kd === 'red' ? '#b8462c' : '#e0cda0', e: kd === 'red' ? 3 : 2 }); const p = k.world(x, y + (kd === 'oil' ? 0.22 : -0.1), z); out.lamps.push({ x: p.x, y: p.y, z: p.z, c: kd === 'red' ? '#ffa75c' : kd === 'oil' ? '#ff9c50' : '#ffc081', i: kd === 'oil' ? 8 : st === 'home' ? 12 : 9.5, r: st === 'home' || st === 'smithy' ? 9 : 7.5, night: false }); }
  // 匾額
  const plaque = (x: number, y: number, W: number, h: number, text: string) => { k.box(x, y, -hd + 0.17, W + 0.2, h + 0.08, 0.06, S('furn', '#33251c'), { bevel: 0.015 }); out.signs.push({ x, y, z: -hd + 0.205, rot: 0, w: W, h, text, style: 'board' }); };
  if (st === 'inn' && !zone.layout.up) { const b = k.world(-4.4, 2.3, -4.1); out.signs.push({ x: b.x, y: b.y + 0.3, z: b.z, rot: 0, w: 1.5, h: 0.5, text: '賓至如歸', style: 'board' }); k.box(-4.4, 2.6, -4.14, 1.7, 0.62, 0.05, S('furn', '#33251c'), { bevel: 0.014 }); for (let i = 0; i < 5; i++) out.signs.push({ x: -1.79 + i * 0.28, y: 2.5, z: -hd + 0.09, rot: 0, w: 0.2, h: 0.72, text: ['女兒紅', '竹葉青', '醬牛肉', '陽春麵', '桂花糕'][i]!, style: 'couplet' }); }
  if (st === 'shrine') { k.box(0, 3.25, -hd + 0.16, 2.9, 0.82, 0.08, S('furn', '#2e211a'), { bevel: 0.02 }); out.signs.push({ x: 0, y: 3.25, z: -hd + 0.23, rot: 0, w: 2.6, h: 0.72, text: '望雲守劍', style: 'board' }); for (const s of [-1, 1]) out.signs.push({ x: s * 1.95, y: 2.2, z: -hd + 0.10, rot: 0, w: 0.42, h: 2.0, text: s < 0 ? '劍在雲深不知處' : '人歸霧散見青山', style: 'couplet' }); }
  if (st === 'clinic') plaque(0, 2.86, 1.72, 0.5, '妙手回春'); if (st === 'shop') plaque(0, 2.78, 2.0, 0.5, '貨真價實'); if (st === 'smithy') plaque(-1.33, 2.24, 1.9, 0.5, '百鍊成鋼');
  lining(k, R, hw, hd, !!zone.layout.up);
  // 影子用的屋頂與南牆（留出門洞與窗格）
  const sh = new Kit(), s0 = S('plank'); sh.box(0, H + 0.6, -hd / 2, hw * 2 + 1.6, 0.1, hd + 0.4, s0); sh.box(0, H + 0.3, hd * 0.55, hw * 2 + 1.6, 0.1, hd * 1.1, s0); for (const s of [-1, 1]) sh.box(s * (hw + 0.1), H / 2, 0, 0.1, H + 1.6, hd * 2 + 0.6, s0); sh.box(0, H + 0.3, hd + 0.12, hw * 2 + 0.6, 0.9, 0.1, s0); sh.box(0, H / 2, -hd - 0.1, hw * 2 + 0.6, H + 1.6, 0.1, s0); if (zone.layout.up) { const L = WELL.land + WELL.n * WELL.run + 0.7; for (const s of [-1, 1]) sh.box(s * 1.3, H / 2 - 1.5, hd + L / 2, 0.08, H + 3.4, L, s0); sh.box(0, H + 0.1, hd + L / 2, 2.7, 0.1, L, s0); sh.box(0, H / 2 - 1.5, hd + L, 2.7, H + 3.4, 0.1, s0); } sh.box(0, H + 0.45, 0, hw * 2 + 0.4, 0.5, 0.1, s0); const nv = Math.max(4, Math.round(hw * 2 / 1.5)), vw = hw * 2 / nv; for (let i = 0; i < nv; i++) { const x = -hw + (i + 0.5) * vw; if (Math.abs(x) < 1.1) continue; sh.box(x, 0.4, hd + 0.1, vw, 0.8, 0.08, s0); sh.box(x, H - 0.3, hd + 0.1, vw, 0.7, 0.08, s0); sh.box(x - vw / 2 + 0.1, H / 2, hd + 0.1, 0.24, H, 0.08, s0); for (let j = 0; j < 5; j++) sh.box(x - vw / 2 + 0.25 + j * (vw - 0.3) / 5, H / 2, hd + 0.1, 0.045, H, 0.05, s0); for (let j = 0; j < 5; j++) sh.box(x, 0.95 + j * 0.36, hd + 0.1, vw, 0.04, 0.05, s0); } return sh.build();
}
