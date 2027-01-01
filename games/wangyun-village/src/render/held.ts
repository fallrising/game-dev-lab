// 手持物與隨身小件：劍、刀、弓、工具。用同一套幾何工具箱與材質陣列做，掛在手骨或腰骨上。
import * as THREE from 'three';
import { LAYER as LY } from './layers.ts';
import { patch } from './shared.ts';
import { Kit, S } from './kit.ts';

export const CHISEL_TIP = 0.201; // 握柄中心至刃口，公尺
type V3 = [number, number, number];
const cache = new Map<string, THREE.BufferGeometry>();
const make = (key: string, f: (k: Kit) => void) => { let g = cache.get(key); if (!g) { const k = new Kit(); k.base = -3; k.seed = 7; f(k); g = k.build(); cache.set(key, g); } return g; };
/** 直劍：握柄中心在原點，劍身朝 +Y，劍脊沿 Z 薄。 */
function jian(k: Kit, o: { blade: string; w: number; len: number; guard: string; grip: string; cord: string; ridge?: string }) {
  const bl = S('iron', o.blade, { wear: 0.25 }), L = o.len, n = 9, W = (t: number) => o.w * (1 - 0.30 * t) * (t > 0.93 ? Math.max(0.02, (1 - t) / 0.07) : 1), T = 0.0052;
  for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, sq = (t: number) => (t < 0.8 ? t : t), a = sq(t0), b = sq(t1), y0 = 0.085 + a * L, y1 = 0.085 + b * L, wa = W(a), wb = W(Math.min(1, b)); for (const s of [1, -1]) { const q = (x0: number, z0: number, x1: number, z1: number, c = bl) => k.quad(s > 0 ? [[x0 * wa, y0, z0], [x1 * wa, y0, z1], [x1 * wb, y1, z1], [x0 * wb, y1, z0]] : [[x1 * wa, y0, -z1], [x0 * wa, y0, -z0], [x0 * wb, y1, -z0], [x1 * wb, y1, -z1]], c); q(-1, 0, -0.16, T); q(-0.16, T, 0.16, T, o.ridge ? S('iron', o.ridge, { wear: 0.2 }) : bl); q(0.16, T, 1, 0); } }
  const g = S('iron', o.guard, { wear: 0.6 }); k.sweep([[-0.058, 0.074, 0], [-0.034, 0.078, 0], [0, 0.071, 0], [0.034, 0.078, 0], [0.058, 0.074, 0]], [[-0.012, -0.008], [-0.012, 0.008], [0.012, 0.008], [0.012, -0.008], [-0.012, -0.008]], g, { scale: t => 0.75 + 0.6 * Math.abs(t - 0.5) * 2 }); k.box(0, 0.078, 0, 0.044, 0.030, 0.026, g, { bevel: 0.006 });
  k.lathe([[0.0125, -0.07], [0.0145, -0.03], [0.0135, 0.0], [0.0145, 0.03], [0.0125, 0.066]], 10, S('sack', o.grip, { rep: 0.09 })); for (let i = 0; i < 6; i++) k.in(0, -0.058 + i * 0.023, 0, i, () => k.lathe([[0.0143, -0.003], [0.0168, 0], [0.0143, 0.003]], 10, S('sack', o.cord))); k.lathe([[0.012, -0.072], [0.021, -0.079], [0.023, -0.092], [0.014, -0.104], [0.001, -0.106]], 10, g);
  k.tube([[0, -0.104, 0], [0.004, -0.128, 0.004], [0.002, -0.155, 0]], 0.0028, 5, S('sack', o.cord)); k.lathe([[0.002, -0.155], [0.011, -0.163], [0.012, -0.175], [0.003, -0.182]].map(([a, b]) => [a!, b!] as const).reverse() as never, 7, S('sack', o.cord)); k.lathe([[0.017, -0.275], [0.014, -0.22], [0.007, -0.18]], 8, S('sack', o.cord, { rep: 0.05 }));
}
/** 劍鞘：口在原點，鞘身朝 -Y。 */
function scabbard(k: Kit, len: number, w: number, c: string, m: string) { const s = S('furn', c, { rep: 0.5 }), P = (x: number): [number, number][] => Array.from({ length: 11 }, (_, i) => { const a = -i / 10 * Math.PI * 2; return [Math.cos(a) * w * x, Math.sin(a) * 0.0135 * x]; }); k.sweep([[0, 0.012, 0], [0, -len * 0.5, 0], [0, -len, 0]], P(1.12), s, { hard: false, scale: t => 1 - t * 0.22, up: [0, 0, 1] }); for (const [y, h] of [[0.004, 0.032], [-len * 0.26, 0.022], [-len * 0.45, 0.022], [-len + 0.012, 0.05]] as const) k.sweep([[0, y + h / 2, 0], [0, y - h / 2, 0]], P(1.26 - 0.25 * Math.abs(y) / len), S('iron', m, { wear: 0.7 }), { hard: false, up: [0, 0, 1] }); k.tube([[w * 1.1, -len * 0.26, 0], [w * 2.0, -len * 0.33, 0.01], [w * 1.0, -len * 0.45, 0]], 0.004, 5, S('sack', '#4a3427')); }
export const SWORDS: Record<string, { blade: string; w: number; len: number; guard: string; grip: string; cord: string; ridge?: string; sheath: string; metal: string; glow?: string }> = {
  qingfeng: { blade: '#a9b8b2', w: 0.020, len: 0.78, guard: '#8a7440', grip: '#3a2a22', cord: '#5b6f66', sheath: '#3c4a44', metal: '#8a7440' },
  tiexian: { blade: '#b4b9bd', w: 0.023, len: 0.82, guard: '#5c5f63', grip: '#26211f', cord: '#7e2d22', ridge: '#54595f', sheath: '#2b2523', metal: '#6c6f73' },
  tingyu: { blade: '#d4e2ea', w: 0.0165, len: 0.86, guard: '#cfd6d8', grip: '#e6e2d6', cord: '#6f98a8', ridge: '#9cc4d2', sheath: '#d5d8d2', metal: '#a9b4b8', glow: '#7fd0e6' },
  gu: { blade: '#aeb4b6', w: 0.020, len: 0.80, guard: '#7a6238', grip: '#4a3b30', cord: '#8a8f94', sheath: '#4d4038', metal: '#7a6238' },
  lu: { blade: '#e4eef2', w: 0.018, len: 0.94, guard: '#d8dcdc', grip: '#efece4', cord: '#dfe8ea', ridge: '#b8d4de', sheath: '#e2e0d8', metal: '#b4bcc0', glow: '#a6e4f4' },
};
export const HELD: Record<string, (k: Kit) => void> = {
  dao: k => { const bl = S('iron', '#9ea2a4', { wear: 0.8 }), n = 12, L = 0.72, at = (t: number) => { const y = 0.07 + t * L, bend = 0.10 * t * t, w = 0.026 + 0.022 * Math.sin(Math.min(1, t * 1.08) * 2.2); return { y, b: -0.016 - bend * 0.9 + (t > 0.88 ? (t - 0.88) * 0.30 : 0), e: -0.016 - bend * 0.9 + w * 1.55 * (t > 0.9 ? 1 - (t - 0.9) * 8.5 : 1) }; }; for (let i = 0; i < n; i++) { const a = at(i / n), b = at((i + 1) / n), T = 0.004; k.quad([[a.b, a.y, T], [a.e, a.y, 0], [b.e, b.y, 0], [b.b, b.y, T]], bl); k.quad([[a.e, a.y, 0], [a.b, a.y, -T], [b.b, b.y, -T], [b.e, b.y, 0]], bl); k.quad([[a.b, a.y, -T], [a.b, a.y, T], [b.b, b.y, T], [b.b, b.y, -T]], bl); } k.in(0, 0.066, 0, 0, () => k.lathe([[0.001, -0.004], [0.046, -0.003], [0.048, 0.002], [0.001, 0.006]], 14, S('iron', '#5d5648'))); k.tube([[0.004, -0.13, 0], [0, -0.05, 0], [0, 0.066, 0]], 0.0145, 8, S('sack', '#5a3a26', { rep: 0.08 })); k.in(0.004, -0.135, 0, 0, () => k.lathe([[0.001, -0.012], [0.02, -0.008], [0.021, 0.004], [0.012, 0.01]], 10, S('iron', '#5d5648'))); k.quad([[0.0, -0.14, 0], [0.03, -0.15, 0.01], [0.05, -0.34, 0.03], [0.01, -0.32, 0]], S('sack', '#8a2f22')); k.quad([[0.03, -0.15, 0.01], [0.0, -0.14, 0], [0.01, -0.32, 0], [0.05, -0.34, 0.03]], S('sack', '#8a2f22')); },
  bigdao: k => { k.in(0, 0, 0, 0, () => HELD.dao!(k), 0, 0, 1.35); },
  bow: k => { const c = S('furn', '#6a3d22', { rep: 0.4 }), p: V3[] = []; for (let i = 0; i <= 16; i++) { const t = i / 8 - 1; p.push([0.0 - 0.30 * t * t + 0.10 * Math.max(0, Math.abs(t) - 0.8) * 5 * 0.3, t * 0.66, 0]); } k.tube(p, t => 0.008 + 0.008 * Math.sin(t * Math.PI), 7, c); k.lathe([[0.017, -0.06], [0.018, 0], [0.017, 0.06]], 8, S('sack', '#3a2a20')); },
  arrow: k => { k.tube([[0, 0, 0], [0, 0.78, 0]], 0.0042, 5, S('bamboo', '#b7a26c')); k.lathe([[0.004, 0.77], [0.011, 0.79], [0.0005, 0.85]], 4, S('iron', '#8f9496')); for (let i = 0; i < 3; i++) k.in(0, 0, 0, i * 2.09, () => { for (const s of [1, -1]) k.quad(s > 0 ? [[0.003, 0.02, 0], [0.024, 0.01, 0], [0.02, 0.12, 0], [0.003, 0.15, 0]] : [[0.024, 0.01, 0], [0.003, 0.02, 0], [0.003, 0.15, 0], [0.02, 0.12, 0]], S('sack', '#6d3a24')); }); },
  // 肩上橫挑。扁竹削薄兩端，茅編護肩，朱繩止滑，末端削鉤套桶繩。
  yoke: k => {
    const bamboo = S('bamboo', '#cfa462'), cord = S('sack', '#8e3529'), pad = S('sack', '#674934');
    k.sweep([[-.56, -.042, 0], [-.32, -.012, 0], [0, 0, 0], [.32, -.012, 0], [.56, -.042, 0]],
      [[-.022, -.006], [-.017, -.012], [.017, -.012], [.022, -.006], [.022, .006], [.017, .012], [-.017, .012], [-.022, .006], [-.022, -.006]], bamboo, { up: [0, 1, 0] });
    for (const side of [-1, 1]) {
      k.tube([[.495 * side, -.042, 0], [.54 * side, -.032, 0], [.553 * side, .014, 0]], .014, 7, bamboo);
      k.tube([[.064 * side, -.014, -.008], [.118 * side, -.017, -.016], [.173 * side, -.021, -.025]], .032, 9, pad);
      for (const x of [.069, .085, .1, .15, .165, .456, .468, .48, .523, .532]) {
        const h = x < .2;
        k.tube([[(x - .004) * side, h ? -.016 : -.037, h ? -.016 : 0], [(x + .004) * side, h ? -.016 : -.037, h ? -.016 : 0]], h ? .034 : .026, 9, cord);
      }
    }
  },
  // 桶口有厚度，逐塊杉板帶縫，銅耳、雙道熟鐵箍。提梁頂為繩結錨點。
  pail: k => {
    const iron = S('iron', '#63635d'), brass = S('iron', '#ad8543');
    k.lathe([[.001, 0], [.114, 0], [.143, .244], [.14, .252], [.128, .252], [.1, .022], [.001, .022]], 18, S('furn', '#815536'));
    for (let i = 0; i < 18; i++) k.in(0, 0, 0, Math.PI * i / 9, () => {
      k.quad([[-.019, .004, .114], [.019, .004, .114], [.024, .247, .143], [-.024, .247, .143]], S('furn', ['#b68352', '#bd8958', '#ae7444', '#ce935c'][i % 4]!));
    });
    for (const y of [.035, .19, .235]) {
      const r = .122 + y * .115;
      k.lathe([[r - .005, y - .009], [r, y - .008], [r + .001, y + .008], [r - .003, y + .009]], 18, iron);
    }
    for (const s of [-1, 1]) k.box(.146 * s, .215, 0, .016, .061, .03, brass, { bevel: .005 });
    k.tube([[-.151, .22, 0], [-.125, .337, 0], [-.081, .38, 0], [0, .394, 0], [.081, .38, 0], [.125, .337, 0], [.151, .22, 0]], .008, 6, iron);
    k.tube([[-.065, .386, 0], [0, .394, 0], [.065, .386, 0]], .014, 8, S('bamboo', '#c69857'));
    k.in(0, .395, 0, 0, () => k.lathe([[.013, -.018], [.019, -.01], [.017, .012], [.007, .036]], 8, S('sack', '#a66b3b')));
  },
  waterline: k => {
    k.disc(.124, 0, 22, S('plaster', '#70959a'));
    k.lathe([[.115, 0], [.119, .004], [.122, 0]], 22, S('plaster', '#b1d2ce'));
  },
  hemp: k => {
    k.tube([[0, 0, 0], [0, 1, 0]], .008, 7, S('sack', '#a37a47'));
    k.tube(Array.from({ length: 64 }, (_, i) => [.007 * Math.sin(i * 1.1), i / 63, .007 * Math.cos(i * 1.1)] as V3), .0025, 4, S('sack', '#d9bb84'));
  },
  stream: k => k.tube([[0, 0, 0], [0, .5, 0], [0, 1, 0]], t => .012 + .009 * t, 8, S('plaster', '#9dbbc0')),
  tongs: k => {
    const iron = S('iron', '#35313a'), brass = S('iron', '#a78546');
    for (const s of [-1, 1]) {
      k.tube([[.018*s,-.1,0],[.015*s,.34,0],[.004*s,.56,0],[-.036*s,.795,0],[-.011*s,.832,0]], .009, 7, iron);
      k.tube([[.018*s,-.103,0],[.018*s,.101,0]], .013, 8, S('furn','#7b4c31'));
      for (const y of [-.087,.087]) k.tube([[.018*s,y,0],[.018*s,y+.012,0]], .014, 8, brass);
    }
    k.tube([[0,.56,-.021],[0,.56,.021]], .018, 9, brass);
  },
  shuttle: k => {
    k.tube([[-.115, 0, 0], [0, 0, 0], [.115, 0, 0]], t => .012 + .024 * Math.sin(Math.PI * t), 6, S('furn', '#6c4221'));
    k.tube([[-.044, 0, 0], [.044, 0, 0]], .037, 10, S('sack', '#ddbc8f'));
  },
  rag: k => {
    for (let i = 0; i < 3; i++) k.in(.008 * i, .006 * i, 0, .07 * i, () => k.box(0, .004, 0, .144, .009, .098, S('sack', i === 1 ? '#6b908d' : '#c2c7b6'), { bevel: .003 }));
    for (let j = 0; j < 8; j++) k.tube([[-.061, .011, -.043 + .012 * j], [-.09, .006, -.041 + .012 * j]], .003, 4, S('linen', '#c2c7b6'));
  },
  pestle: k => k.lathe([[.001, -.164], [.028, -.157], [.041, -.135], [.034, -.089], [.018, -.056], [.016, .142], [.023, .163], [.001, .176]], 12, S('furn', '#a88757')),
  mortar: k => {
    k.lathe([[.002, 0], [.104, 0], [.106, .023], [.083, .045], [.13, .081], [.132, .133], [.106, .133], [.096, .076], [.03, .038], [.001, .038]], 16, S('plaster', '#8e9183'));
    k.disc(.084, .059, 16, S('linen', '#697342'));
    for (let i = 0; i < 8; i++) k.in(0, .06, 0, i * 2.4, () => k.box(0, .004, .063, .028, .012, .025, S('furn', '#996f3a')));
  },
  pumpBox: k => {
    const wood = S('furn', '#78492e'), band = S('iron', '#514c45');
    k.box(0, .78, .73, .39, .34, .304, wood, {bevel:.009});
    for (const x of [-.149, .149]) {
      k.box(x, .774, .733, .024, .37, .348, band);
      k.box(x, .36, .697, .045, .72, .05, wood);
    }
    k.box(0, .855, .559, .1, .113, .041, band, {bevel:.01});
    k.tube([[.142, .837, .7], [.239, .987, .722], [.311, .978, 1.12]], .037, 10, band);
  },
  pumpHandle: k => {
    k.tube([[0, 0, 0], [0, 0, .394]], .018, 8, S('furn', '#995431'));
    k.tube([[-.165, 0, 0], [.165, 0, 0]], .02, 10, S('furn', '#cb9e62'));
  },
  basin: k => {
    k.lathe([[.001, -.035], [.223, -.035], [.278, .20], [.266, .20], [.212, .03], [.001, .03]], 16, S('furn', '#a47144'));
    for (const y of [.04, .164]) k.lathe([[.24 + y * .215, y], [.241 + y * .215, y + .024]], 16, S('iron', '#474c4c'));
    k.disc(.256, .166, 16, S('plaster', '#85a9a9'));
    for (let i = 0; i < 7; i++) k.in(0, .173, 0, 2.4 * i, () => k.tube([[0, 0, .19], [.047, .008, .18], [.09, .003, .15]], .007, 5, S('plaster', '#bcc8be')));
  },
  laundry: k => {
    for (let i = 0; i < 7; i++) k.tube([[-.12, .01, -.087 + .025 * i], [0, -.045, -.087 + .026 * i], [.12, .01, -.087 + .024 * i]], .022, 6, S('sack', i === 1 ? '#a5ac94' : '#4a6575'));
  },
  herb: k => {
    const twig = S('furn', '#59642c');
    k.tube([[0, -.067, 0], [0, .076, .03]], .004, 4, twig);
    for (let i = 0; i < 5; i++) k.in(0, .014 * i, .008 * i, i * 2.3, () => k.tube([[0, 0, 0], [.014, .019, .034], [.01, .037, .06]], t => .003 + .009 * Math.sin(t * Math.PI), 5, S('sack', i%2?'#6f892e':'#a3a742')));
  },
  teaBag: k => {
    k.lathe([[.002, 0], [.103, 0], [.126, .15], [.106, .183], [.099, .176], [.086, .12], [.001, .12]], 14, S('sack', '#a7804e'));
    for (const y of [.03,.07,.11,.15]) k.lathe([[.119, y], [.125, y+.006], [.119, y+.012]], 14, S('sack', '#c29d62'));
    for (let i=0; i<6; i++) k.in(.068 * Math.sin(i), .14, .068 * Math.cos(i), i, () => HELD.herb!(k), -.3, .2, .68);
    k.tube([[0, .15, -.106], [.086, .265, 0], [0, .15, .106]], .008, 6, S('sack', '#a7804e'));
  },
  hammer: k => { k.tube([[0, -0.12, 0], [0, 0.26, 0]], t => 0.013 + 0.002 * t, 8, S('furn', '#7a5a38')); k.box(0, 0.285, 0.01, 0.062, 0.062, 0.15, S('iron', '#4a4d50'), { bevel: 0.012 }); },
  chisel: k => {
    const steel = S('iron', '#7d8184', { wear: 0.9 });
    k.tube([[0, -CHISEL_TIP, 0], [0, -0.07, 0]], t => 0.0045 + 0.004 * t, 8, steel);
    k.lathe([[0.009, -0.08], [0.012, -0.06], [0.013, 0.02], [0.016, 0.070]], 10, S('furn', '#81472b'));
    for (const y of [-0.067, 0.07]) k.in(0, y, 0, 0, () => k.lathe([[0.013, -0.006], [0.016, 0.004], [0.015, 0.008]], 10, steel));
    k.lathe([[0.016, 0.077], [0.014, 0.083], [0.001, 0.086]], 10, S('iron', '#595d60'));
  },
  broom: k => { k.tube([[0, -0.55, 0], [0, 0.48, 0]], 0.0125, 7, S('bamboo', '#a68d56')); k.in(0, -0.55, 0, 0, () => { for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.02 + 0.085 * Math.sqrt(i / 26); k.tube([[Math.sin(a) * 0.012, 0.08, Math.cos(a) * 0.012], [Math.sin(a) * r * 0.5, -0.12, Math.cos(a) * r * 0.5], [Math.sin(a) * r * 1.3, -0.42, Math.cos(a) * r * 1.3]], t => 0.006 - 0.003 * t, 4, S('thatch', '#b69a5c')); } k.lathe([[0.03, -0.03], [0.034, 0.0], [0.03, 0.03]], 8, S('sack', '#5a4630')); }); },
  ladle: k => { k.tube([[0, -0.44, 0], [0, 0.302, 0]], t => 0.0085 + 0.003 * t, 7, S('furn', '#8a6a48')); k.in(0, -0.44, 0.03, 0, () => k.lathe([[0.001, -0.034], [0.03, -0.028], [0.05, 0.006], [0.045, 0.006], [0.027, -0.018], [0.001, -0.022]], 14, S('furn', '#7a5a3c')), 0.5); },
  hoe: k => { k.tube([[0, -0.62, 0], [0, 0.68, 0]], 0.0135, 7, S('furn', '#84643e')); k.in(0, 0.66, 0, 0, () => { k.lathe([[0.022, -0.03], [0.022, 0.03]], 8, S('iron', '#4d4a46')); k.quad([[-0.06, 0.0, 0.0], [0.06, 0.0, 0.0], [0.075, -0.10, 0.20], [-0.075, -0.10, 0.20]], S('iron', '#6a665e')); k.quad([[0.06, -0.006, 0.0], [-0.06, -0.006, 0.0], [-0.075, -0.106, 0.20], [0.075, -0.106, 0.20]], S('iron', '#6a665e')); }); },
  book: k => { for (const s of [1, -1]) k.in(s * 0.052, 0, 0, 0, () => { k.box(0, 0, 0, 0.105, 0.008, 0.155, S('linen', '#e9dfc6')); k.box(0, -0.006, 0, 0.110, 0.004, 0.162, S('sack', '#2f4256')); }, 0, s * -0.16); },
  cup: k => { k.lathe([[0.014, 0], [0.022, 0.004], [0.034, 0.03], [0.037, 0.048], [0.034, 0.047], [0.028, 0.02], [0.001, 0.012]], 14, S('plaster', '#cfd8d0')); },
  brush: k => { k.tube([[0, -0.03, 0], [0, 0.17, 0]], 0.0045, 6, S('bamboo', '#8a7446')); k.lathe([[0.0005, -0.075], [0.006, -0.05], [0.0055, -0.03]], 6, S('sack', '#1c1a1a')); },
  piece: k => { k.lathe([[0.001, -0.006], [0.012, -0.003], [0.012, 0.003], [0.001, 0.006]], 12, S('plaster', '#22252a')); },
  pole: k => { const c = S('bamboo', '#a88d54'); k.sweep([[0, 0.0, -0.95], [0, 0.05, -0.4], [0, 0.06, 0], [0, 0.05, 0.4], [0, 0.0, 0.95]], [[-0.018, -0.01], [-0.018, 0.01], [0.018, 0.01], [0.018, -0.01], [-0.018, -0.01]], c); for (const s of [1, -1]) k.in(0, 0, s * 0.92, 0, () => { const w = S('bamboo', '#b69a5c', { rep: 0.3 }); for (const a of [0, 1.57, 3.14, 4.71]) k.tube([[0, -0.01, 0], [Math.sin(a + 0.78) * 0.17, -0.62, Math.cos(a + 0.78) * 0.17]], 0.0035, 4, S('sack', '#7d6a48')); k.in(0, -0.86, 0, 0, () => { k.lathe([[0.001, 0.0], [0.14, 0.0], [0.19, 0.12], [0.20, 0.26], [0.185, 0.26], [0.17, 0.10], [0.001, 0.08]], 16, w); k.lathe([[0.001, 0.31], [0.10, 0.28], [0.18, 0.2]].reverse() as never, 12, S('sack', s > 0 ? '#7c4a3a' : '#49616a')); }); }); },
  zhuzan: k => { k.in(0, 0, 0, 0, () => k.tube([[-0.085, 0, 0], [0.095, 0.006, 0]], t => 0.0032 + 0.0016 * t, 6, S('bamboo', '#8fa05c'))); },
  yupei: k => { k.tube([[0, 0.05, 0], [0, 0.0, 0]], 0.0022, 4, S('sack', '#7e2d22')); k.in(0, -0.03, 0, 0, () => { k.disc2(0.028, 18, 0.005, S('plaster', '#9cc7a8')); k.in(0, 0, 0, Math.PI, () => k.disc2(0.028, 18, 0.005, S('plaster', '#9cc7a8'))); }); for (const s of [-1, 0, 1]) k.tube([[s * 0.004, -0.06, 0], [s * 0.008, -0.17, 0]], t => 0.003 + 0.0015 * t, 4, S('sack', '#7e2d22')); },
  wolf_charm: k => { k.tube([[0, 0.05, 0], [0, 0, 0]], 0.0022, 4, S('sack', '#b03426')); k.tube([[0, 0.0, 0], [0.006, -0.03, 0], [0.022, -0.062, 0]], t => 0.0085 * (1 - t) + 0.0008, 7, S('plaster', '#e8dec4')); },
  half_jade: k => { k.tube([[0, 0.05, 0], [0, 0.0, 0]], 0.0022, 4, S('sack', '#d8cfb4')); k.box(0, -0.045, 0, 0.042, 0.075, 0.008, S('plaster', '#e2e8dc'), { bevel: 0.003 }); k.box(0, -0.045, 0.0045, 0.012, 0.05, 0.002, S('plaster', '#6f8a78')); k.tube([[0, -0.085, 0], [0, -0.19, 0]], t => 0.003 + 0.003 * t, 5, S('sack', '#4f6f66')); },
  quiver: k => { k.sweep([[0, -0.24, 0], [0, 0.22, 0]], Array.from({ length: 11 }, (_, i) => [Math.cos(-i / 10 * 6.283) * 0.055, Math.sin(-i / 10 * 6.283) * 0.04] as [number, number]), S('sack', '#5a3d28', { rep: 0.3 }), { hard: false, up: [0, 0, 1] }); for (let i = 0; i < 7; i++) k.in(Math.sin(i * 2) * 0.03, -0.42, Math.cos(i * 2) * 0.02, i, () => k.in(0, 0.72, 0, 0, () => { k.in(0, 0.14, 0, 0, () => HELD.arrow!(k), Math.PI); })); },
};
export const heldGeo = (n: string) => (SWORDS[n] ? make(n, k => jian(k, SWORDS[n]!)) : make(n, HELD[n]!));
export const sheathGeo = (n: string) => make('sheath_' + n, k => scabbard(k, SWORDS[n]!.len + 0.04, SWORDS[n]!.w * 1.25, SWORDS[n]!.sheath, SWORDS[n]!.metal));
/** 手持物材質：物件座標雜訊，移動時紋理不會漂。層碼當材質種類：iron 金屬、furn 漆木、plaster 瓷玉、其餘織物竹木。 */
export function heldMaterial(glow = { value: new THREE.Vector4() }): THREE.MeshStandardMaterial {
  return patch(new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide }), { key: 'held', uniforms: { uGlow: glow },
    vPars: 'attribute vec4 aT,aC; varying vec4 vT,vC; varying vec3 vR;', vMain: 'vT=aT; vC=aC; vR=position;', fPars: 'varying vec4 vT,vC; varying vec3 vR; uniform vec4 uGlow; float hL,hH;',
    fMap: `{ hL=mod(floor(vT.x+.5),32.); vec3 c=pow(vC.rgb,vec3(2.2)); float a=vn(vR.xy*vec2(60.,9.)+vR.z*31.),b=vn(vR.xy*vec2(240.,240.)+vR.z*200.); if(hL==${LY.iron}.){ c*=.82+.3*a; float r=smoothstep(.62,.9,fbm3(vR.xy*vec2(26.,12.)+vR.z*9.)); c=mix(c,vec3(.10,.055,.03),r*.35*step(.5,vC.a*2.)); hH=a*.4; } else if(hL==${LY.furn}.){ c*=.7+.55*vn(vec2(vR.x*90.+vR.z*90.,vR.y*7.)); hH=b*.4; } else if(hL==${LY.plaster}.){ c*=.86+.22*vn(vR.xy*40.); hH=0.; } else { c*=.68+.5*b; hH=b*1.4; } diffuseColor.rgb=c; }`,
    fRough: `roughnessFactor=hL==${LY.iron}.? .30+.18*hH : hL==${LY.furn}.? .46 : hL==${LY.plaster}.? .20 : .88; metalnessFactor=hL==${LY.iron}.? .92 : 0.;`,
    fEmis: `if(uGlow.a>0.&&hL==${LY.iron}.&&vR.y>.085) totalEmissiveRadiance=uGlow.rgb*uGlow.a*(.5+.5*sin(vR.y*14.-uTime*3.));`, fAO: 'if(metalnessFactor>.5) reflectedLight.indirectSpecular+=uFogCol*.10*material.specularColor;' });
}
