// 幾何工具箱：把建築、道具、岩石寫進同一種頂點格式，全場景共用一個材質（tilemat.ts），以區塊合併繪製。
// 頂點：位置、法線、公尺制 UV、aT（層＋旗標、遮蔽、離地高、發光）、aC（染色）。
import * as THREE from 'three';
import { LAYER, LAYERS, type LayerName } from './layers.ts';

export interface Surf { l: LayerName; c?: string; ao?: number; e?: number; band?: boolean; tri?: boolean; rep?: number; wear?: number }
export const FLAG_BAND = 32, FLAG_TRI = 64, FLAG_LINING = 128;
type V3 = readonly [number, number, number];
const srgb = new Map<string, [number, number, number]>();
const rgb = (h = '#ffffff') => { let v = srgb.get(h); if (!v) { const n = parseInt(h.slice(1), 16); v = [n >> 16, (n >> 8) & 255, n & 255]; srgb.set(h, v); } return v; };
export const S = (l: LayerName, c?: string, x: Partial<Surf> = {}): Surf => ({ l, c, ...x });

export interface Cover { x: number; y: number; z: number; c: number; s: number; w: number; d: number; up: number; hip: boolean }
export class Kit {
  pos = new Float32Array(3 * 4096); nrm = new Int8Array(4 * 4096); uv = new Float32Array(2 * 4096); at = new Uint8Array(4 * 4096); col = new Uint8Array(4 * 4096); idx: number[] = []; n = 0;
  m = new THREE.Matrix4(); private stack: THREE.Matrix4[] = []; base = 0; seed = 1; private nm = new THREE.Matrix3(); private flip = false; private v = new THREE.Vector3();
  constructor() { this.sync(); }
  /** 直接改過 m 之後要呼叫。 */
  sync() { this.nm.getNormalMatrix(this.m); this.flip = this.m.determinant() < 0; }
  /** 進入子座標系：平移＋繞 Y（再繞 X、Z）旋轉＋縮放。 */
  at_(x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, s: number | V3 = 1): this {
    this.stack.push(this.m.clone()); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, sc)); this.sync(); return this;
  }
  pop(): this { this.m = this.stack.pop()!; this.sync(); return this; }
  in(x: number, y: number, z: number, ry: number, f: () => void, rx = 0, rz = 0, s: number | V3 = 1): this { this.at_(x, y, z, ry, rx, rz, s); f(); return this.pop(); }
  /** 記下一片遮雨的屋面（半寬、半深、簷口高、翹角高）；雨絲不會穿過去，簷口會滴水。 */
  covers: Cover[] = [];
  cover(w: number, d: number, y: number, up = 0, hip = true) { const e = this.m.elements, p = this.world(0, y, 0), k = Math.hypot(e[8]!, e[10]!); this.covers.push({ x: p.x, y: p.y, z: p.z, c: e[10]! / k, s: e[8]! / k, w: w * k, d: d * k, up: up * k, hip }); }
  /** 大件裡可以單獨淡出的零件（亭柱、橋燈）；top 是淡到多高為止。 */
  parts: { from: number; to: number; x: number; y: number; z: number; rot: number; top: number }[] = [];
  part(f: () => void, top = 1e9) { const e = this.m.elements, from = this.n; f(); this.parts.push({ from, to: this.n, x: e[12]!, y: e[13]!, z: e[14]!, rot: Math.atan2(e[8]!, e[10]!), top: e[13]! + top }); }
  rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  world(x: number, y: number, z: number): THREE.Vector3 { return new THREE.Vector3(x, y, z).applyMatrix4(this.m); }
  private grow() {
    const g = <T extends Float32Array | Int8Array | Uint8Array>(a: T) => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a as never); return b; };
    this.pos = g(this.pos); this.nrm = g(this.nrm); this.uv = g(this.uv); this.at = g(this.at); this.col = g(this.col);
  }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, s: Surf, ao = 1): number {
    const i = this.n++; if (i * 3 + 3 > this.pos.length) this.grow(); const p = this.v.set(x, y, z).applyMatrix4(this.m); this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z; const gy = p.y - this.base;
    p.set(nx, ny, nz).applyMatrix3(this.nm).normalize(); this.nrm[i * 4] = p.x * 127; this.nrm[i * 4 + 1] = p.y * 127; this.nrm[i * 4 + 2] = p.z * 127;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v; const c = rgb(s.c);
    this.at[i * 4] = LAYER[s.l] + (s.band ? FLAG_BAND : 0) + (s.tri ? FLAG_TRI : 0); this.at[i * 4 + 1] = Math.max(0, Math.min(1, (s.ao ?? 1) * ao)) * 255; this.at[i * 4 + 2] = Math.max(0, Math.min(255, gy * 40)); this.at[i * 4 + 3] = Math.min(255, (s.e ?? 0) * 50);
    this.col[i * 4] = c[0]; this.col[i * 4 + 1] = c[1]; this.col[i * 4 + 2] = c[2]; this.col[i * 4 + 3] = (s.wear ?? 1) * 127; return i;
  }
  tri(a: number, b: number, c: number) { if (this.flip) this.idx.push(a, c, b); else this.idx.push(a, b, c); }
  quadI(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  /** 逆時針四角面；UV 以邊長（公尺）鋪，木紋自動沿長邊。 */
  quad(p: readonly [V3, V3, V3, V3], s: Surf, ao: readonly [number, number, number, number] = [1, 1, 1, 1], along?: 'u' | 'v', n?: V3, off?: [number, number]) {
    const [a, b, c, d] = p, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; if (n) [nx, ny, nz] = n;
    const L = LAYERS[LAYER[s.l]]!, rep = s.rep ?? L.rep, lu = Math.hypot(ux, uy, uz), lv = Math.hypot(vx, vy, vz), g = 'grain' in L ? L.grain : undefined, long = along ?? (lu >= lv ? 'u' : 'v'), sw = !!g && g !== long;
    const o = off ?? [this.rnd(), this.rnd()], U = lu / rep, V = lv / rep, e = (i: number, u: number, v: number) => this.vert(p[i]![0], p[i]![1], p[i]![2], nx, ny, nz, o[0] + (sw ? v : u), o[1] + (sw ? u : v), s, ao[i]);
    const i0 = e(0, 0, 0), i1 = e(1, U, 0), i2 = e(2, U, V), i3 = e(3, 0, V); this.quadI(i0, i1, i2, i3);
  }
  /** 方塊，中心在 (x,y,z)。bevel 給受光的稜邊；skip 省略看不到的面（字母 xXyYzZ，大寫為正向）。 */
  box(x: number, y: number, z: number, w: number, h: number, d: number, s: Surf, o: { bevel?: number; skip?: string; aoB?: number; aoT?: number; along?: 'x' | 'y' | 'z' } = {}) {
    const X = w / 2, Y = h / 2, Z = d / 2, b = Math.min(o.bevel ?? 0, X * 0.49, Y * 0.49, Z * 0.49), sk = o.skip ?? '', B = o.aoB ?? 1, T = o.aoT ?? 1, ax = o.along ?? (w >= h && w >= d ? 'x' : h >= d ? 'y' : 'z');
    const f = (k: string, p: [V3, V3, V3, V3], u: 'x' | 'y' | 'z') => { if (!sk.includes(k)) { const q = p.map(([a, c, e]) => [x + a, y + c, z + e] as V3) as [V3, V3, V3, V3]; const L = LAYERS[LAYER[s.l]]!; this.quad(q, s, p.map(v => (v[1] > 0 ? T : B)) as [number, number, number, number], 'grain' in L ? (u === ax ? 'u' : 'v') : 'u'); } };
    const xi = X - b, yi = Y - b, zi = Z - b;
    f('Z', [[-xi, -yi, Z], [xi, -yi, Z], [xi, yi, Z], [-xi, yi, Z]], 'x'); f('z', [[xi, -yi, -Z], [-xi, -yi, -Z], [-xi, yi, -Z], [xi, yi, -Z]], 'x');
    f('X', [[X, -yi, zi], [X, -yi, -zi], [X, yi, -zi], [X, yi, zi]], 'z'); f('x', [[-X, -yi, -zi], [-X, -yi, zi], [-X, yi, zi], [-X, yi, -zi]], 'z');
    f('Y', [[-xi, Y, zi], [xi, Y, zi], [xi, Y, -zi], [-xi, Y, -zi]], 'x'); f('y', [[-xi, -Y, -zi], [xi, -Y, -zi], [xi, -Y, zi], [-xi, -Y, zi]], 'x');
    if (!b) return;
    const hi: Surf = { ...s, wear: 2 }; const E = (k: string, p: [V3, V3, V3, V3], u: 'x' | 'y' | 'z') => { if (![...k].some(c => sk.includes(c))) { const q = p.map(([a, c, e]) => [x + a, y + c, z + e] as V3) as [V3, V3, V3, V3]; this.quad(q, hi, p.map(v => (v[1] > 0 ? T : B)) as [number, number, number, number], u === ax ? 'u' : 'v'); } };
    for (const sx of [1, -1]) for (const sz of [1, -1]) { const A: V3 = [sx * xi, -yi, sz * Z], C: V3 = [sx * X, -yi, sz * zi], D: V3 = [sx * X, yi, sz * zi], F: V3 = [sx * xi, yi, sz * Z]; E((sx > 0 ? 'X' : 'x') + (sz > 0 ? 'Z' : 'z'), sx * sz > 0 ? [A, C, D, F] : [C, A, F, D], 'z'); }
    for (const sy of [1, -1]) for (const sz of [1, -1]) { const A: V3 = [-xi, sy * yi, sz * Z], C: V3 = [xi, sy * yi, sz * Z], D: V3 = [xi, sy * Y, sz * zi], F: V3 = [-xi, sy * Y, sz * zi]; E((sy > 0 ? 'Y' : 'y') + (sz > 0 ? 'Z' : 'z'), sy * sz > 0 ? [A, C, D, F] : [C, A, F, D], 'x'); }
    for (const sy of [1, -1]) for (const sx of [1, -1]) { const A: V3 = [sx * X, sy * yi, zi], C: V3 = [sx * X, sy * yi, -zi], D: V3 = [sx * xi, sy * Y, -zi], F: V3 = [sx * xi, sy * Y, zi]; E((sy > 0 ? 'Y' : 'y') + (sx > 0 ? 'X' : 'x'), sy * sx > 0 ? [A, C, D, F] : [C, A, F, D], 'z'); }
    // 小於三公分的倒角在近景也看得見。每角補一個三角面，避免重複第四點形成零面積三角形。
    const span = b * Math.SQRT2 / (s.rep ?? LAYERS[LAYER[s.l]]!.rep);
    for (const sx of [1,-1]) for (const sy of [1,-1]) for (const sz of [1,-1]) {
      if (sk.includes(sx>0?'X':'x') || sk.includes(sy>0?'Y':'y') || sk.includes(sz>0?'Z':'z')) continue;
      // 大倒角仍消耗原本的兩筆種子，讓鄰近物件的木紋和擺設保持原位。
      const u = b>.03 ? this.rnd() : .37, v = b>.03 ? this.rnd() : .51, ao = sy>0 ? T : B;
      const a = this.vert(x+sx*X,y+sy*yi,z+sz*zi,sx,sy,sz,u,v,hi,ao);
      const c = this.vert(x+sx*xi,y+sy*Y,z+sz*zi,sx,sy,sz,u+span,v,hi,ao);
      const d = this.vert(x+sx*xi,y+sy*yi,z+sz*Z,sx,sy,sz,u+.5*span,v+.866*span,hi,ao);
      if (sx*sy*sz>0) this.tri(a,c,d); else this.tri(c,a,d);
    }
  }
  /** 兩點間的方樑。 */
  beam(a: V3, b: V3, w: number, h: number, s: Surf, o: { bevel?: number; skip?: string; ao?: number } = {}) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz); if (L < 1e-4) return;
    this.in((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(dx, dz), () => this.box(0, 0, 0, w, h, L, { ...s, ao: (s.ao ?? 1) * (o.ao ?? 1) }, { bevel: o.bevel, skip: o.skip, along: 'z' }), -Math.asin(dy / L));
  }
  /** 旋轉體：profile 為 [半徑, 高] 由下而上；hard 為逐段平面法線。 */
  lathe(profile: readonly (readonly [number, number])[], n: number, s: Surf, o: { ao?: (i: number) => number; hard?: boolean; arc?: number; flute?: number } = {}) {
    const L = LAYERS[LAYER[s.l]]!, rep = s.rep ?? L.rep, sw = 'grain' in L && L.grain === 'u', arc = o.arc ?? Math.PI * 2, rm = Math.max(...profile.map(p => p[0])), U = Math.max(1, Math.round(rm * arc / rep * 2) / 2) , off = this.rnd(); let len = 0; const row: number[] = [];
    const ring = (i: number, nr: number, ny: number, v: number) => { const [r, y] = profile[i]!; const st = this.n; for (let k = 0; k <= n; k++) { const a = k / n * arc, rr = r * (1 + (o.flute ? o.flute * (k % 2 ? 1 : -1) : 0)), sx = Math.sin(a), cz = Math.cos(a), u = k / n * U; this.vert(sx * rr, y, cz * rr, sx * nr, ny, cz * nr, off + (sw ? v : u), off + (sw ? u : v), s, o.ao?.(i) ?? 1); } return st; };
    for (let i = 0; i < profile.length; i++) {
      const p = profile[i]!, a = profile[Math.max(0, i - 1)]!, b = profile[Math.min(profile.length - 1, i + 1)]!; if (i) len += Math.hypot(p[0] - a[0], p[1] - a[1]);
      if (o.hard) { if (i < profile.length - 1) { const dr = b[0] - p[0], dy = b[1] - p[1], l = Math.hypot(dr, dy) || 1, v = len / rep, A = ring(i, dy / l, -dr / l, v), B = ring(i + 1, dy / l, -dr / l, v + l / rep); for (let k = 0; k < n; k++) this.quadI(A + k, A + k + 1, B + k + 1, B + k); } }
      else { const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; row.push(ring(i, dy / l, -dr / l, len / rep)); if (i) for (let k = 0; k < n; k++) this.quadI(row[i - 1]! + k, row[i - 1]! + k + 1, row[i]! + k + 1, row[i]! + k); }
    }
  }
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, n: number, s: Surf, o: { cap?: boolean; bot?: boolean; ao?: number } = {}) {
    this.at_(x, y, z); this.lathe([[r0, 0], [r1, h]], n, { ...s, ao: (s.ao ?? 1) * (o.ao ?? 1) }); if (o.cap !== false) this.disc(r1, h, n, s); if (o.bot) this.disc(r0, 0, n, s, true); this.pop();
  }
  lathe2(x: number, r: number, h: number, s: Surf) { this.cyl(x, 0, 0, r, r * 0.9, h, 9, s); }
  disc(r: number, y: number, n: number, s: Surf, down = false) { const rep = s.rep ?? LAYERS[LAYER[s.l]]!.rep, c = this.vert(0, y, 0, 0, down ? -1 : 1, 0, 0.5, 0.5, s), st = this.n; for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2; this.vert(Math.sin(a) * r, y, Math.cos(a) * r, 0, down ? -1 : 1, 0, 0.5 + Math.sin(a) * r / rep, 0.5 + Math.cos(a) * r / rep, s); } for (let k = 0; k < n; k++) if (down) this.tri(c, st + k + 1, st + k); else this.tri(c, st + k, st + k + 1); }
  /** 立起來的圓盤，朝 +z，厚 t（瓦當、鑼、鏡）。 */
  disc2(r: number, n: number, t: number, s: Surf) { const c = this.vert(0, 0, t, 0, 0, 1, 0.5, 0.5, s), st = this.n; for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2; this.vert(Math.cos(a) * r, Math.sin(a) * r, t * 0.6, Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.8, 0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r, s, 0.85); } for (let k = 0; k < n; k++) this.tri(c, st + k, st + k + 1); }
  /** 沿路徑掃掠截面（x 側向、y 向上），路徑可彎。 */
  sweep(path: readonly V3[], prof: readonly (readonly [number, number])[], s: Surf, o: { closed?: boolean; scale?: (t: number) => number; caps?: boolean; up?: V3; hard?: boolean } = {}) {
    const m = path.length, up = o.up ?? [0, 1, 0], rep = s.rep ?? LAYERS[LAYER[s.l]]!.rep, k = prof.length, rows: number[][] = []; let len = 0; const pl: number[] = [0]; for (let j = 1; j < k; j++) pl.push(pl[j - 1]! + Math.hypot(prof[j]![0] - prof[j - 1]![0], prof[j]![1] - prof[j - 1]![1]));
    const L = LAYERS[LAYER[s.l]]!, sw = 'grain' in L && L.grain === 'v';
    for (let i = 0; i < m; i++) {
      const a = path[Math.max(0, i - 1)]!, b = path[Math.min(m - 1, i + 1)]!, p = path[i]!; let d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const dl = Math.hypot(...d) || 1; d = [d[0] / dl, d[1] / dl, d[2] / dl]; if (i) len += Math.hypot(p[0] - path[i - 1]![0], p[1] - path[i - 1]![1], p[2] - path[i - 1]![2]);
      const U: V3 = Math.abs(up[0] * d[0] + up[1] * d[1] + up[2] * d[2]) > 0.985 ? (Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]) : up; let r: V3 = [U[1] * d[2] - U[2] * d[1], U[2] * d[0] - U[0] * d[2], U[0] * d[1] - U[1] * d[0]]; const rl = Math.hypot(...r) || 1; r = [r[0] / rl, r[1] / rl, r[2] / rl]; const u: V3 = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]], sc = o.scale?.(i / (m - 1)) ?? 1, row: number[] = [];
      const seg = o.hard === false ? k : (k - 1) * 2;
      for (let j = 0; j < seg; j++) {
        let q: readonly [number, number], n2: [number, number], w: number;
        if (o.hard === false) { q = prof[j]!; const A = prof[Math.max(0, j - 1)]!, B = prof[Math.min(k - 1, j + 1)]!; n2 = [B[1] - A[1], -(B[0] - A[0])]; w = pl[j]!; } else { const e = j >> 1, A = prof[e]!, B = prof[e + 1]!; q = j & 1 ? B : A; n2 = [B[1] - A[1], -(B[0] - A[0])]; w = pl[e + (j & 1)]!; }
        const nl = Math.hypot(...n2) || 1; n2 = [-n2[0] / nl, -n2[1] / nl]; row.push(this.vert(p[0] + (r[0] * q[0] + u[0] * q[1]) * sc, p[1] + (r[1] * q[0] + u[1] * q[1]) * sc, p[2] + (r[2] * q[0] + u[2] * q[1]) * sc, r[0] * n2[0] + u[0] * n2[1], r[1] * n2[0] + u[1] * n2[1], r[2] * n2[0] + u[2] * n2[1], (sw ? w : len) / rep, (sw ? len : w) / rep, s));
      } rows.push(row);
    }
    const step = o.hard === false ? 1 : 2; for (let i = 1; i < m; i++) for (let j = 0; j + 1 < rows[0]!.length; j += step) this.quadI(rows[i - 1]![j]!, rows[i - 1]![j + 1]!, rows[i]![j + 1]!, rows[i]![j]!);
    if (o.caps !== false) for (const [i, dir] of [[0, 1], [m - 1, -1]] as const) { const st = this.n, a = path[Math.max(0, i - 1)]!, b = path[Math.min(m - 1, i + 1)]!, d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; for (const r of rows[i]!) { this.dup(r, dir > 0 ? d as unknown as V3 : [-d[0]!, -d[1]!, -d[2]!]); } for (let j = 1; j + 1 < rows[i]!.length; j++) dir > 0 ? this.tri(st, st + j + 1, st + j) : this.tri(st, st + j, st + j + 1); }
  }
  private dup(i: number, n: V3) { const j = this.n++; if (j * 3 + 3 > this.pos.length) this.grow(); for (let k = 0; k < 3; k++) this.pos[j * 3 + k] = this.pos[i * 3 + k]!; for (let k = 0; k < 2; k++) this.uv[j * 2 + k] = this.uv[i * 2 + k]!; for (let k = 0; k < 4; k++) { this.at[j * 4 + k] = this.at[i * 4 + k]!; this.col[j * 4 + k] = this.col[i * 4 + k]!; } const p = this.v.set(...n).applyMatrix3(this.nm).normalize(); this.nrm[j * 4] = p.x * 127; this.nrm[j * 4 + 1] = p.y * 127; this.nrm[j * 4 + 2] = p.z * 127; }
  /** 圓管（繩、枝、把手）。 */
  tube(path: readonly V3[], r: number | ((t: number) => number), n: number, s: Surf, o: { caps?: boolean } = {}) { const R = typeof r === 'number' ? () => r : r; this.sweep(path, Array.from({ length: n + 1 }, (_, k) => [Math.cos(-k / n * Math.PI * 2), Math.sin(-k / n * Math.PI * 2)] as const), s, { hard: false, scale: R, caps: o.caps ?? false }); }
  /** 參數曲面 f(u,v)，(0..1)²；法線由差分取得。 */
  grid(f: (u: number, v: number) => V3, nu: number, nv: number, s: Surf, o: { ao?: (u: number, v: number) => number; uv?: (u: number, v: number) => [number, number]; flip?: boolean; skip?: (u: number, v: number) => boolean } = {}) {
    const st = this.n, e = 1e-3, rep = s.rep ?? LAYERS[LAYER[s.l]]!.rep;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = f(u, v), a = f(Math.min(1, u + e), v), b = f(Math.max(0, u - e), v), c = f(u, Math.min(1, v + e)), d = f(u, Math.max(0, v - e)), x = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], y = [c[0] - d[0], c[1] - d[1], c[2] - d[2]], k = o.flip ? -1 : 1, q = o.uv?.(u, v) ?? [p[0] / rep, p[2] / rep];
      this.vert(p[0], p[1], p[2], (x[1]! * y[2]! - x[2]! * y[1]!) * k, (x[2]! * y[0]! - x[0]! * y[2]!) * k, (x[0]! * y[1]! - x[1]! * y[0]!) * k, q[0], q[1], s, o.ao?.(u, v) ?? 1);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { if (o.skip?.((i + 0.5) / nu, (j + 0.5) / nv)) continue; const a = st + j * (nu + 1) + i; if (o.flip) this.quadI(a, a + nu + 1, a + nu + 2, a + 1); else this.quadI(a, a + 1, a + nu + 2, a + nu + 1); }
  }
  /** 平面多邊形（凸或星形，繞第一點）。 */
  poly(p: readonly V3[], s: Surf, n: V3, uvAxis: [V3, V3] = [[1, 0, 0], [0, 1, 0]]) { const rep = s.rep ?? LAYERS[LAYER[s.l]]!.rep, st = this.n, d = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; for (const q of p) this.vert(q[0], q[1], q[2], n[0], n[1], n[2], d(q, uvAxis[0]) / rep, d(q, uvAxis[1]) / rep, s); for (let i = 1; i + 1 < p.length; i++) this.tri(st, st + i, st + i + 1); }
  /** 併入現成網格（岩石等）；預設三面投影。 */
  mesh(g: THREE.BufferGeometry, s: Surf, o: { ao?: (x: number, y: number, z: number) => number; /** 遮蔽烘在頂點色的紅色通道 */ baked?: boolean } = {}) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv'), st = this.n, ix = g.getIndex(), ca = o.baked ? g.getAttribute('color') : undefined; for (let i = 0; i < p.count; i++) this.vert(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0, s, ca ? ca.getX(i) : o.ao?.(p.getX(i), p.getY(i), p.getZ(i)) ?? 1);
    if (ix) for (let i = 0; i < ix.count; i += 3) this.tri(st + ix.getX(i), st + ix.getX(i + 1), st + ix.getX(i + 2)); else for (let i = 0; i < p.count; i += 3) this.tri(st + i, st + i + 1, st + i + 2);
  }
  /** 以頂點法線為準統一三角形繞向：掃掠與鏡射會讓部分面反掉，單面材質會看穿、雙面材質會變成掠射反光。 */
  private wind() { const P = this.pos, N = this.nrm, I = this.idx; for (let t = 0; t < I.length; t += 3) { const a = I[t]!, b = I[t + 1]!, c = I[t + 2]!, ax = P[a * 3]!, ay = P[a * 3 + 1]!, az = P[a * 3 + 2]!, ex = P[b * 3]! - ax, ey = P[b * 3 + 1]! - ay, ez = P[b * 3 + 2]! - az, fx = P[c * 3]! - ax, fy = P[c * 3 + 1]! - ay, fz = P[c * 3 + 2]! - az; const nx = N[a * 4]! + N[b * 4]! + N[c * 4]!, ny = N[a * 4 + 1]! + N[b * 4 + 1]! + N[c * 4 + 1]!, nz = N[a * 4 + 2]! + N[b * 4 + 2]! + N[c * 4 + 2]!; if ((ey * fz - ez * fy) * nx + (ez * fx - ex * fz) * ny + (ex * fy - ey * fx) * nz < 0) { I[t + 1] = c; I[t + 2] = b; } } }
  build(): THREE.BufferGeometry {
    this.wind();
    const g = new THREE.BufferGeometry(), n = this.n; g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.slice(0, n * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('aT', new THREE.BufferAttribute(this.at.slice(0, n * 4), 4)); g.setAttribute('aC', new THREE.BufferAttribute(this.col.slice(0, n * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.idx) : new Uint32Array(this.idx), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
/** 依位置分格的工具箱集合：合併繪製又保留視錐剔除。 */
export class Kits { map = new Map<string, Kit>(); constructor(public cell = 30) {} at(x: number, z: number): Kit { const k = `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`; let q = this.map.get(k); if (!q) { q = new Kit(); this.map.set(k, q); } return q; } }
