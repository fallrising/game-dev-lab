// 地形高度與可走範圍。純函數，模擬（腳底高度、碰撞）與渲染（地面網格、水、橋）共用。
export const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = (v: number) => v - Math.floor(v);
const h2 = (x: number, z: number) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453);
export function noise2(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v;
}
export const fbm = (x: number, z: number) => noise2(x, z) * 0.55 + noise2(x * 2.17, z * 2.17) * 0.28 + noise2(x * 4.63, z * 4.63) * 0.17;

export interface Terrain {
  height(x: number, z: number): number;        // 腳底高度（含橋面、台階）
  ground(x: number, z: number): number;        // 地面網格高度（不含橋）
  walkable(x: number, z: number): boolean;
  surface(x: number, z: number): 'grass' | 'dirt' | 'stone' | 'wood' | 'mud' | 'snow';
}

// ---------- 望雲村 ----------
export const riverC = (x: number) => 17.5 + Math.sin(x * 0.11) * 1.8;
export const RIVER_HALF = 3.1;
export const roadEW = (x: number) => Math.sin(x * 0.10) * 1.1;
export const roadNS = (z: number) => 1.5 + Math.sin(z * 0.12) * 0.9;
export const BRIDGE = { x: roadNS(17.5), z: riverC(roadNS(17.5)), len: 11, w: 2.8 };
export const PIER = { x: 31, z0: 12.2, z1: 17.0, w: 2.4 };
/** 官道往縣城的方向塌了一段，土石堆在這裡。 */
export const SLIDE = { x: 50.4, h: 1.5 };
export const STEPS = { x: 0.4, w: 4.4, z0: -12.6, z1: -17.4, h: 2.6 };
/** 往山道的小徑中心線（村西北）。 */
export const trailX = (z: number) => -21.5 + Math.sin(z * 0.16) * 1.4;

/** 四周山勢。 */
const rim = (x: number, z: number) => { const out = Math.max(smooth(41, 70, Math.abs(x)), smooth(-35, -66, z), smooth(42, 72, z)); return out > 0 ? out * (13 + fbm(x * 0.05 + 7, z * 0.05) * 17) : 0; };
/** 山腳抬到這個高度就起一道走不上去的土坎：村子的盡頭看得見，不是一條線。 */
const FOOT = 2.3;
/** 官道與山徑從山裡切出來的缺口，路心是 1。 */
const lane = (x: number, z: number) => Math.max(1 - smooth(2.2, 5.5, Math.abs(z - roadEW(x))), z < 0 ? 1 - smooth(1.4, 3.6, Math.abs(x - trailX(z))) : 0);

function villageGround(x: number, z: number): number {
  const plaza = Math.hypot(x, z), flat = smooth(8, 20, plaza);
  let y = (Math.sin(x * 0.3) * Math.cos(z * 0.26) * 0.28 + Math.sin(x * 0.11 + z * 0.13) * 0.4) * flat;
  // 主街壓平
  y *= 1 - 0.75 * (1 - smooth(2, 5, Math.abs(z - roadEW(x))));
  // 北側祠堂台地：中段是擋土牆，兩翼是緩坡
  const wing = smooth(16, 20, Math.abs(x)), wall = smooth(-17.1, -17.7, z), slope = smooth(-9, -25, z);
  y = y * (1 - smooth(-14, -18, z) * 0.7) + STEPS.h * (wall * (1 - wing) + slope * wing);
  const rd = Math.abs(z - riverC(x));
  if (rd < 5.4) y = y * smooth(2.4, 5.4, rd) - 1.45 * (1 - smooth(1.7, 4.6, rd));
  // 南岸茶壟梯田
  if (z > 24) { const t = (z - 25) / 3.1, step = Math.floor(t) + smooth(0.72, 1, fract(t)); y += Math.max(0, step + 0.5) * 0.62 * smooth(24, 26, z) * smooth(5.4, 9.5, Math.hypot(x - 17, z - 29)); }
  { const f = 1 - smooth(5, 8.5, Math.hypot(x - 17, z - 29)); if (f > 0) y += (-0.1 - y) * f; } // 老農家的宅基是整平的，屋簷才不會一頭高一頭低
  if (Math.abs(x - PIER.x) < 2.8 && z > PIER.z0 - 3.6) y += (0.17 - y) * (1 - smooth(1.4, 2.8, Math.abs(x - PIER.x))) * smooth(PIER.z0 - 3.6, PIER.z0 - 0.6, z) * (1 - smooth(PIER.z0 + 0.3, PIER.z0 + 1.4, z)); // 碼頭前墊高的引道，與木板齊平
  const r = rim(x, z); if (r > 0) { // 官道塌方以外逐漸回到山脊，避免將道路的窄剖面一直拉到遠景峰頂。
    const cut = lane(x, z) * (1 - smooth(49, 64, x)); y += (r * (1 - cut * 0.55) + 1.3 * smooth(FOOT, FOOT + 0.8, r) * (1 - cut)) * smooth(2.6, 5, rd); } // 溪水與道路把山切開
  if (x > 44) { const dz = z - roadEW(x); y += SLIDE.h * (1.35 - .35 * smooth(-1.4, .85, dz)) * Math.exp(-(((x - SLIDE.x) / 1.9) ** 2)) * (1 - smooth(3.4, 6.4, Math.abs(dz))); }
  return y;
}
const onBridge = (x: number, z: number) => Math.abs(x - BRIDGE.x) < BRIDGE.w / 2 && Math.abs(z - BRIDGE.z) < BRIDGE.len / 2 + 0.4;
export const bridgeY = (z: number) => { const t = Math.max(0, Math.min(1, (z - BRIDGE.z + BRIDGE.len / 2) / BRIDGE.len)); return Math.sin(t * Math.PI) * 1.35 + 0.12; };
const onPier = (x: number, z: number) => Math.abs(x - PIER.x) < PIER.w / 2 && z > PIER.z0 - 0.4 && z < PIER.z1;
const village: Terrain = {
  ground: villageGround,
  height(x, z) {
    if (onBridge(x, z)) return Math.max(bridgeY(z), villageGround(x, z));
    if (onPier(x, z)) return 0.22;
    if (Math.abs(x - STEPS.x) < STEPS.w / 2 && z < STEPS.z0 && z > STEPS.z1 - 0.4) return STEPS.h * Math.min(1, (STEPS.z0 - z) / (STEPS.z0 - STEPS.z1));
    return villageGround(x, z);
  },
  walkable(x, z) {
    if (rim(x, z) > FOOT + 0.15) return false;
    if (Math.abs(z - riverC(x)) < RIVER_HALF - 0.1) return onBridge(x, z) || onPier(x, z);
    return true;
  },
  surface(x, z) {
    if (onBridge(x, z) || (Math.abs(x - STEPS.x) < 2.4 && z < -12 && z > -19)) return 'stone';
    if (onPier(x, z)) return 'wood';
    if (Math.hypot(x, z) < 6.6) return 'stone';
    if (Math.abs(z - riverC(x)) < 5) return 'mud';
    if (Math.abs(z - roadEW(x)) < 2.2 || (z > 0 && Math.abs(x - roadNS(z)) < 1.8)) return 'dirt';
    return 'grass';
  },
};

// ---------- 望雲山道 ----------
export const TRAIL: [number, number, number][] = [ // x z y；兩頭都還有路，只是交給下一個區域
  [0, 96, -1.4], [0, 64, 0], [2, 50, 1.2], [-6, 36, 2.8], [-2, 21, 4.8], [10, 11, 6.6], [15, -4, 8.2], [6, -19, 10.2], [-8, -28, 11.6], [-17, -42, 13.8], [-7, -56, 15.8], [3, -69, 17.8], [3, -84, 19.6], [3, -116, 24]];
/** 山道走得到的兩頭。 */
export const TRAIL_ENDS = { south: 63.5, north: -86 };
export const CLEARINGS: { id: string; x: number; z: number; r: number; y: number }[] = [
  { id: 'bamboo', x: -6, z: 36, r: 8.5, y: 2.8 }, { id: 'cliff', x: 14, z: -3, r: 8.5, y: 8.2 },
  { id: 'camp', x: -8, z: -28, r: 10.5, y: 11.6 }, { id: 'stele', x: -7, z: -56, r: 9.5, y: 15.8 },
  { id: 'spring', x: -15, z: 19, r: 4.6, y: 5.0 }, { id: 'pine', x: 19, z: -21, r: 4.0, y: 10.4 }, { id: 'gate', x: 3, z: -82, r: 5.5, y: 19.6 }];
const NOOKS: [number, number, number, number, number, number][] = [[-2, 21, 4.8, -15, 19, 5.0], [6, -19, 10.2, 19, -21, 10.4]];
export const TRAIL_HALF = 2.5;
/** 路段攤平成一串數字：起點、走向、長度平方、起點高、高低差、加寬。每一根草、每一步找路都要查好幾次，照物件一段段展開會慢上好幾倍，走在山道上就會頓。 */
const LEGS = new Float64Array([...TRAIL.slice(1).map((b, i) => [...TRAIL[i]!, ...b, 0] as const), ...NOOKS.map(n => [...n, 1.1] as const)].flatMap(([ax, az, ay, bx, bz, by, wide]) => [ax, az, bx - ax, bz - az, (bx - ax) ** 2 + (bz - az) ** 2, ay, by - ay, wide]));
/** 離山道多遠，以及那裡該有的高度。各路段的高度按遠近混合；空地中央壓平，往外漸漸接回路面的坡度，路在空地裡才不會變成一道土稜。 */
export function trailNearest(x: number, z: number): { d: number; y: number } {
  let d = Infinity, sw = 0, sy = 0;
  for (let i = 0; i < LEGS.length; i += 8) {
    const px = x - LEGS[i]!, pz = z - LEGS[i + 1]!, dx = LEGS[i + 2]!, dz = LEGS[i + 3]!, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / LEGS[i + 4]!)), ex = px - dx * t, ez = pz - dz * t;
    const q = Math.sqrt(ex * ex + ez * ez) + LEGS[i + 7]!, h = Math.sqrt(q * q + 0.35 * 0.35) + 0.4, w = 1 / (h * h * h * h); if (q < d) d = q; sw += w; sy += w * (LEGS[i + 5]! + LEGS[i + 6]! * t);
  }
  let y = sy / sw; for (const c of CLEARINGS) { const dx = x - c.x, dz = z - c.z, r = Math.sqrt(dx * dx + dz * dz); d = Math.min(d, Math.max(0, r - c.r + TRAIL_HALF)); y += (c.y - y) * smooth(c.r + 3, c.r * 0.5, r); }
  return { d, y };
}
/** 走得到嗎：同一把尺，但只問遠近、不算高度，碰到第一段就收工。 */
function onTrail(x: number, z: number): boolean {
  const lim = TRAIL_HALF + 0.2; if (z >= TRAIL_ENDS.south || z <= TRAIL_ENDS.north) return false;
  for (let i = 0; i < LEGS.length; i += 8) {
    const px = x - LEGS[i]!, pz = z - LEGS[i + 1]!, dx = LEGS[i + 2]!, dz = LEGS[i + 3]!, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / LEGS[i + 4]!)), ex = px - dx * t, ez = pz - dz * t, r = lim - LEGS[i + 7]!; if (ex * ex + ez * ez < r * r) return true;
  }
  for (const c of CLEARINGS) { const dx = x - c.x, dz = z - c.z, r = c.r + 0.2; if (dx * dx + dz * dz < r * r) return true; } return false;
}
const trail: Terrain = {
  ground(x, z) {
    const n = trailNearest(x, z), w = TRAIL_HALF;
    const base = 8.6 - z * 0.145 - x * 0.62 + (fbm(x * 0.09, z * 0.09) - 0.5) * 9;
    const k = smooth(w * 0.9, w + 6.5, n.d); let edge = 0;
    if (n.d > w) { // 路是從山腰切出來的：靠山一側起坎，臨崖一側陡落，走不過去的地方都看得出來
      const t = (base - n.y) / 0.8, side = t / Math.sqrt(1 + t * t), s = side > 0 ? side : side * 0.6;
      edge = Math.min(3.2, (n.d - w) * 0.8) * s * (1 - k) * smooth(w, w + 1.5, n.d) + 0.95 * side * smooth(w + 0.15, w + 0.95, n.d) * (1 - smooth(w + 4, w + 9, n.d));
    }
    return n.y + (fbm(x * 0.5, z * 0.5) - 0.5) * 0.35 + edge + (base - n.y) * k;
  },
  height(x, z) { return trail.ground(x, z); },
  walkable: onTrail,
  surface: (x, z) => (z < -48 ? 'stone' : trailNearest(x, z).d < 1.8 ? 'dirt' : 'grass'),
};

// ---------- 劍塚 ----------
export const ARENA = { r: 17, steps: { z0: 16, z1: 27, w: 3.2, drop: 3.4 } };
/** 走得到的邊界：崖邊的欄杆；巨劍兩側插滿了劍，要在劍林前停下。 */
export const arenaRim = (x: number, z: number) => ARENA.r + 0.25 - (z < 0 ? 1.95 * (1 - smooth(0.5, 0.8, Math.abs(Math.atan2(x, -z)))) : 0);
const arena: Terrain = {
  ground(x, z) {
    const r = Math.hypot(x, z), s = ARENA.steps;
    let y = (fbm(x * 0.35, z * 0.35) - 0.5) * 0.16 - smooth(ARENA.r + 1.6, ARENA.r + 9, r + (fbm(x * 0.2, z * 0.2) - 0.5) * 5) * 26;
    if (Math.abs(x) < s.w + 1.5 && z > s.z0) { const t = Math.max(0, Math.min(3.4, (z - s.z0) / (s.z1 - s.z0))); /* 走不到的下半段一路沒入雲霧 */ const k = smooth(s.w + 1.5, s.w - 0.2, Math.abs(x)); y = y * (1 - k) - (s.drop * t + Math.max(0, t - 1) ** 2 * 4.6) * k; }
    if (z < -ARENA.r + 0.5) { // 北面山壁：錯落的石峰，不是一面圓丘
      const n = fbm(x * 0.11 + 7, z * 0.09), c = Math.abs(noise2(x * 0.31 + 2, z * 0.27) * 2 - 1), k = smooth(25, 7, Math.abs(x) + (n - 0.5) * 9);
      y += smooth(-ARENA.r + 0.5, -ARENA.r - 7, z + (c - 0.5) * 3) * (3.5 + 6 * n - 2 * c) * k * smooth(1.5, 7, Math.abs(x)) + smooth(-ARENA.r - 8, -ARENA.r - 18, z) * 7 * n * k * smooth(3, 10, Math.abs(x));
    }
    return y;
  },
  /** 石階的踏面比底下的坡高一截（structures.ts 的階石頂面），腳與地上的圖案都要落在踏面上。 */
  height(x, z) { const s = ARENA.steps; return arena.ground(x, z) + (Math.abs(x) < s.w ? 0.14 * smooth(s.z0 - 0.15, s.z0 + 0.45, z) : 0); },
  walkable: (x, z) => Math.hypot(x, z) < arenaRim(x, z) || (Math.abs(x) < ARENA.steps.w - 0.5 && z > 0 && z < ARENA.steps.z1 - 0.5),
  surface: () => 'stone',
};

// ---------- 石匠村 ----------
/** 村街分四層，由三段石階接起來，一路往西上到採石場：x0 是階腳，x1 是階頂。 */
export const FLIGHTS = [{ x0: 13.6, x1: 11.5 }, { x0: -5.2, x1: -7.3 }, { x0: -15.1, x1: -17.2 }] as const;
export const MASON = {
  rise: 1.05, half: 2.5,                               // 每段石階的高與半寬
  up: { z: -12.4, back: -25.4, x0: -15.6, x1: 12.8, y: 3.85 }, // 上頭三戶的臺地：擋土牆、後緣、東西兩端、地面高
  stair: { x: -2.2, w: 3.2, z0: -7.5, z1: -12.3 },     // 從街上到臺地
  pit: { x: -35.4, z0: -20, z1: 10.4, y: 3.15 },       // 採石場：西壁、北壁、臨谷的一側、地面高
  lion: { x: -33.2, z: -1.6, s: 8.8 },                 // 崖上那尊還沒開眼的獅子
  east: 36,                                            // 往望雲村的山路，走到這裡就換區
};
/** 地面在這些座標上有一道坎，網格要剛好切在兩側。 */
export const CREASE = { x: [...FLIGHTS.flatMap(f => [f.x0, f.x0 + (f.x1 - f.x0) * 0.42, f.x0 + (f.x1 - f.x0) * 0.58, f.x1]), MASON.up.x0 - 0.16, MASON.up.x0 + 0.16, MASON.up.x1 - 0.16, MASON.up.x1 + 0.16, MASON.pit.x, MASON.pit.x - 0.3], z: [-MASON.half - 0.1, 0.02 - MASON.half, MASON.half - 0.02, MASON.half + 0.1, MASON.up.z - 0.16, MASON.up.z + 0.16, MASON.pit.z0, MASON.pit.z0 - 0.3] };
/** 山坡上走不到的人家：[x, z, 地面高]。宅基是整平的。 */
export const PADS: readonly (readonly [number, number, number])[] = [[7.5, -33.6, 9.6], [-3.6, -32.8, 8.9], [-13.0, -34.6, 10.4], [15.8, -36.8, 14.6], [2.4, -42.2, 16.6], [-9.4, -43.4, 17.6], [22.6, -26.8, 9.6], [25.2, -38.6, 18.4], [11.2, -48.6, 22.6], [-2.2, -52.2, 24.6], [-19.6, -46.4, 20.6], [31.4, -30.4, 13.6], [19.4, -53.4, 28.2]];
/** 街心：村裡是直的，出了村口就繞著山腳彎過去。 */
export const streetZ = (x: number) => (x > 21 ? -0.034 * (x - 21) ** 2 : 0);
const cl = (v: number) => Math.max(0, Math.min(1, v));
/** 山腳線與崖邊線：北邊過了這裡就是山，南邊過了這裡就是谷。 */
export const hillFoot = (x: number) => { const a = MASON.up.back + (-10.8 - MASON.up.back) * smooth(12.7, 13.7, x), k = smooth(21, 25.5, x); return a + (streetZ(x) - 3.3 - a) * k; };
export const brinkZ = (x: number) => 10.9 + (streetZ(x) + 3.6 - 10.9) * smooth(20.6, 25.5, x);
/** 街面高：石階範圍內是斜的，兩旁是一道石坎。 */
const levels = (x: number, z: number) => { const way = 1 - smooth(MASON.half - 0.02, MASON.half + 0.1, Math.abs(z)); let y = 0; for (const f of FLIGHTS) { const t = (f.x0 - x) / (f.x0 - f.x1); y += MASON.rise * (cl(t) * way + smooth(0.42, 0.58, t) * (1 - way)); } return y - Math.max(0, x - 23) * 0.06; };
/** 採石壁：一階一階往上退，每階留一條窄臺；再往上是原來的山坡，越靠近山谷越低，稜線才不會像刀切的。 */
const bench = (d: number, x: number, z: number) => (d <= 0 ? 0 : 2.5 * smooth(0, 0.3, d) + 2.7 * smooth(1.7, 2.0, d) + 3.0 * smooth(3.6, 3.9, d) + 2.6 * smooth(6.2, 6.5, d) + Math.max(0, d - 6.5) * 0.66 * (1 - 0.82 * smooth(-16, 13, z)) + (fbm(x * 0.055 + 2, z * 0.055 + 6) - 0.42) * 9 * smooth(7, 22, d));
function masonGround(x: number, z: number): number {
  const M = MASON, n = fbm(x * 0.4, z * 0.4) - 0.5, way = 1 - smooth(2.2, 3.4, Math.abs(z - streetZ(x)));
  let y = levels(x, z) + n * 0.16 * (1 - way);
  if (x > -30 && x < 30) { const k = smooth(M.up.z + 0.16, M.up.z - 0.16, z) * smooth(M.up.x0 - 0.16, M.up.x0 + 0.16, x) * (1 - smooth(M.up.x1 - 0.16, M.up.x1 + 0.16, x)); y += (M.up.y + n * 0.1 - y) * k; }
  { const k = smooth(M.up.z + 0.16, M.up.z - 0.16, z) * smooth(M.up.x0 + 0.16, M.up.x0 - 0.16, x); y += (M.pit.y - y) * k; } // 臺地西緣外面就是採石場
  const slope = (d: number) => (d > 0 ? 1.55 * smooth(0, 1.0, d) + d * 0.74 + (fbm(x * 0.075 + 4, z * 0.075) - 0.42) * 9 * smooth(3, 13, d) : 0), west = 1 - smooth(-19.5, -15.7, x);
  const h = slope(hillFoot(x) - z), pd = Math.max(M.pit.x - x, x < -15.7 ? M.pit.z0 - z : 0);
  y += h * (1 - west) + bench(pd, x, z) * west;
  for (const [px, pz, py] of PADS) { const d = Math.max(Math.abs(x - px) - 3.9, Math.abs(z - pz - 0.3) - 3.6); if (d < 2.4) y += (py - y) * (1 - smooth(0, 2.4, d)); }
  const e = z - brinkZ(x) + (fbm(x * 0.3 + 9, z * 0.2) - 0.5) * 0.7; if (e > 0) y -= Math.min(30, 3.8 * smooth(0, 1.5, e) + Math.max(0, e - 1) * (0.72 + 0.5 * fbm(x * 0.12, z * 0.12 + 5)));
  return y;
}
const mason: Terrain = {
  ground: masonGround,
  height(x, z) {
    const M = MASON, s = M.stair; if (Math.abs(x - s.x) < s.w / 2 + 0.1 && z < s.z0 && z > s.z1 - 0.3) { const y0 = levels(x, z); return y0 + (M.up.y - y0) * cl((s.z0 - z) / (s.z0 - s.z1)); }
    return masonGround(x, z) + (Math.abs(z) < M.half && FLIGHTS.some(f => x < f.x0 + 0.1 && x > f.x1 - 0.1) ? 0.07 : 0);
  },
  walkable: (x, z) => x < MASON.east + 1.5 && x > MASON.pit.x + 0.35 && z < brinkZ(x) - 0.4 && z > (x < -15.7 ? MASON.pit.z0 + 0.35 : hillFoot(x) + 0.12),
  surface(x, z) { const s = MASON.stair; return Math.abs(z - streetZ(x)) < 2.6 && x > -18 && x < 26 || (x > -6 && x < 5 && z < 3 && z > -12.4) || (Math.abs(x - s.x) < 1.7 && z > -14) || x < -17 ? 'stone' : 'dirt'; },
};

const interior = (w: number, d: number): Terrain => ({
  ground: () => 0, height: () => 0, surface: () => 'wood',
  walkable: (x, z) => Math.abs(x) < w / 2 && Math.abs(z) < d / 2,
});
export function terrainOf(kind: string, size?: [number, number]): Terrain {
  if (kind === 'village') return village; if (kind === 'trail') return trail; if (kind === 'arena') return arena; if (kind === 'mason') return mason;
  return interior(size?.[0] ?? 10, size?.[1] ?? 8);
}
