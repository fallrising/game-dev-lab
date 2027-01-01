// 碰撞對畫面：把實際畫出來的網格在膝到胸口的高度投影成平面圖，跟角色真正走得到的範圍逐格比。
// 找兩種毛病：擋住人卻看不到東西（隱形牆），看得到實心物卻走得進去（穿模）。
//   npm run build && npm run walls -- [--zones village,trail] [--shots 輸出目錄] [--strict [容許公尺]]
import { mkdirSync, writeFileSync } from 'node:fs';
import { open, serve, stage } from './browser.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] ?? '').startsWith('--') || process.argv[i + 1] === undefined ? true : process.argv[i + 1]; };
const only = arg('zones', ''), out = arg('shots', ''), strict = arg('strict', false); if (out) mkdirSync(out, { recursive: true });
const srv = await serve(), { browser, page } = await open({ width: 480, height: 270 }), S = await stage(page, srv.url, 'low'); await S.fresh();

/** 在頁面裡執行：回傳這個區域的隱形牆、穿模清單與平面圖。 */
function audit(want) {
  const g = window.__wy.game, V = g.dir.view, Sp = V.space, T = V.layout.terrain, Z = V.zone, C = 0.1, R = 0.36, SEEN = 0.12, LO = 0.3, HI = 1.5, pad = 3; // 高過腳踝就算看得見的理由；高過小腿還走得進去才算穿模
  const [bx0, bz0, bx1, bz1] = Z.kind === 'interior' ? [-Z.size[0] / 2, -Z.size[1] / 2, Z.size[0] / 2, Z.size[1] / 2] : Z.bounds, x0 = bx0 - pad, z0 = bz0 - pad, W = Math.ceil((bx1 - bx0 + pad * 2) / C), H = Math.ceil((bz1 - bz0 + pad * 2) / C), at = (x, z) => { const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
  // ---- 看得見的實心物 ----
  const base = new Float32Array(W * H).fill(-1e9), foot = k => { if (base[k] < -1e8) { const x = x0 + (k % W + 0.5) * C, z = z0 + (Math.floor(k / W) + 0.5) * C; base[k] = Sp.solid(x, z, 0.03) ? T.ground(x, z) : Sp.height(x, z); } return base[k]; }; // 台基側面那種站不上去的地方，從地面量起
  const vis = new Uint8Array(W * H), ankle = new Uint8Array(W * H), tri = (a, b, c) => {
    const minX = Math.min(a[0], b[0], c[0]), maxX = Math.max(a[0], b[0], c[0]), minZ = Math.min(a[2], b[2], c[2]), maxZ = Math.max(a[2], b[2], c[2]); if (maxX < x0 || minX > x0 + W * C || maxZ < z0 || minZ > z0 + H * C) return;
    const gy = Sp.height((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3), top = Math.max(a[1], b[1], c[1]), low = Math.min(a[1], b[1], c[1]); if (top < gy + LO - 1.2 || low > gy + HI + 1.2) return;
    const L = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2])), n = Math.max(1, Math.min(220, Math.ceil(L / 0.07)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v, x = a[0] * w + b[0] * u + c[0] * v, y = a[1] * w + b[1] * u + c[1] * v, z = a[2] * w + b[2] * u + c[2] * v, k = at(x, z); if (k < 0 || vis[k]) continue; const h = y - foot(k); if (h > SEEN && h < HI) { ankle[k] = 1; if (h > LO) vis[k] = 1; } }
  };
  const mesh = (geo, m) => { const p = geo.getAttribute('position'), ix = geo.index, e = m?.elements, q = i => { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); return e ? [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]] : [x, y, z]; }, n = ix ? ix.count : p.count; for (let i = 0; i < n; i += 3) { const o = ix ? [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)] : [i, i + 1, i + 2]; tri(q(o[0]), q(o[1]), q(o[2])); } };
  V.group.updateMatrixWorld(true); V.group.traverse(o => { if (o.isMesh && o.visible && (o.material === V.lib.tile || o.material === V.lib.tileIn)) mesh(o.geometry, o.matrixWorld); });
  for (const t of V.flora.trees) { const sp = V.lib.species[t.sp]; if (sp?.trunk && t.x > x0 - 3 && t.x < x0 + W * C + 3 && t.z > z0 - 3 && t.z < z0 + H * C + 3) mesh(sp.trunk_lo ?? sp.trunk, t.m); }
  // 到最近實心物的距離（倒角距離，夠準）
  const dist = new Float32Array(W * H).fill(99); for (let k = 0; k < W * H; k++) if (ankle[k]) dist[k] = 0; const rel = (k, q, d) => { if (dist[q] + d < dist[k]) dist[k] = dist[q] + d; }, D2 = C * Math.SQRT2;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (i) rel(k, k - 1, C); if (j) { rel(k, k - W, C); if (i) rel(k, k - W - 1, D2); if (i < W - 1) rel(k, k - W + 1, D2); } }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) { const k = j * W + i; if (i < W - 1) rel(k, k + 1, C); if (j < H - 1) { rel(k, k + W, C); if (i < W - 1) rel(k, k + W + 1, D2); if (i) rel(k, k + W - 1, D2); } }
  // ---- 走得到的範圍 ----
  const free = new Int8Array(W * H).fill(-1), px = k => x0 + (k % W + 0.5) * C, pz = k => z0 + (Math.floor(k / W) + 0.5) * C, ok = k => { if (free[k] < 0) { const x = px(k), z = pz(k); free[k] = Sp.walkable(x, z) && !Sp.solid(x, z, R) ? 1 : 0; } return free[k] === 1; };
  const reach = new Uint8Array(W * H), st = []; for (const s of Object.values(Z.spawns)) { const k = at(s.pos[0], s.pos[1]); if (k >= 0 && ok(k)) st.push(k); } while (st.length) { const k = st.pop(); if (reach[k]) continue; reach[k] = 1; const i = k % W; for (const q of [i ? k - 1 : -1, i < W - 1 ? k + 1 : -1, k - W, k + W]) if (q >= 0 && q < W * H && !reach[q] && ok(q)) st.push(q); }
  // ---- 邊界逐格問：這裡為什麼過不去？ ----
  const slope = (x, z) => Math.hypot(T.ground(x + 0.3, z) - T.ground(x - 0.3, z), T.ground(x, z + 0.3) - T.ground(x, z - 0.3)) / 0.6, kind = new Uint8Array(W * H); let border = 0; const why = { 實心物: 0, 水邊: 0, 陡坡: 0, 出入口: 0, 看不見: 0 }, door = (x, z) => Z.portals.some(p => { const [a, b] = p.span ?? [0, 0], l = a * a + b * b, dx = x - p.pos[0], dz = z - p.pos[1], t = l ? Math.max(-1, Math.min(1, (dx * a + dz * b) / l)) : 0; return Math.hypot(dx - a * t, dz - b * t) < p.r + 0.8; });
  for (let k = 0; k < W * H; k++) {
    if (!reach[k]) continue; let dx = 0, dz = 0; for (const [q, a, b] of [[k - 1, -1, 0], [k + 1, 1, 0], [k - W, 0, -1], [k + W, 0, 1]]) if (q >= 0 && q < W * H && !ok(q)) { dx += a; dz += b; } if (!dx && !dz) continue; border++;
    const n = Math.hypot(dx, dz), x = px(k), z = pz(k), gy = T.ground(x, z); let r = door(x, z) ? '出入口' : '看不見'; if (dist[k] < R + 0.32) r = '實心物'; else for (let s = 0.2; s <= 1.3; s += 0.2) { const qx = x + dx / n * s, qz = z + dz / n * s, y = T.ground(qx, qz); if (Z.kind === 'village' && y < -0.42) { r = '水邊'; break; } if (Z.kind !== 'interior' && (slope(qx, qz) > 0.72 || Math.abs(y - gy) > 0.62 + s * 0.4)) { r = '陡坡'; break; } }
    why[r]++; kind[k] = r === '看不見' ? 2 : 1;
  }
  const cluster = (test, gap) => { const seen = new Uint8Array(W * H), list = []; for (let k = 0; k < W * H; k++) { if (seen[k] || !test(k)) continue; const c = [], q = [k]; seen[k] = 1; while (q.length) { const p = q.pop(), i = p % W, j = Math.floor(p / W); c.push(p); for (let a = -gap; a <= gap; a++) for (let b = -gap; b <= gap; b++) { const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= W || v >= H) continue; const t = v * W + u; if (!seen[t] && test(t)) { seen[t] = 1; q.push(t); } } } list.push(c); } return list; };
  const culprit = (x, z) => { let b = '可走範圍的界線', d = R + 0.12; for (const c of Sp.circles) { const e = Math.hypot(x - c.x, z - c.z) - c.r; if (e < d) { d = e; b = `圓 (${c.x.toFixed(1)}, ${c.z.toFixed(1)}) 半徑 ${c.r.toFixed(2)}`; } } for (const o of Sp.boxes) { const lx = (x - o.x) * o.c - (z - o.z) * o.s, lz = (x - o.x) * o.s + (z - o.z) * o.c, e = Math.hypot(lx - Math.max(-o.hw, Math.min(o.hw, lx)), lz - Math.max(-o.hd, Math.min(o.hd, lz))); if (e < d) { d = e; b = `盒 (${o.x.toFixed(1)}, ${o.z.toFixed(1)}) ${(o.hw * 2).toFixed(1)}×${(o.hd * 2).toFixed(1)}`; } } return b; };
  const mid = c => { let x = 0, z = 0; for (const k of c) { x += px(k); z += pz(k); } x /= c.length; z /= c.length; let best = c[0], bd = 1e9; for (const k of c) { const d = Math.hypot(px(k) - x, pz(k) - z); if (d < bd) { bd = d; best = k; } } return best; };
  const walls = cluster(k => kind[k] === 2, 3).filter(c => c.length >= 5).map(c => { const m = mid(c); return { 長: +(c.length * C).toFixed(1), x: +px(m).toFixed(1), z: +pz(m).toFixed(1), 離最近實心物: +Math.min(9.9, dist[m]).toFixed(2), 擋住的是: culprit(px(m), pz(m)) }; }).sort((a, b) => b.長 - a.長);
  const ghosts = cluster(k => reach[k] && vis[k], 2).filter(c => c.length >= 4).map(c => { const m = mid(c); return { 面積: +(c.length * C * C).toFixed(2), x: +px(m).toFixed(1), z: +pz(m).toFixed(1) }; }).sort((a, b) => b.面積 - a.面積);
  let png = ''; if (want) { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g2 = cv.getContext('2d'), im = g2.createImageData(W, H); for (let k = 0; k < W * H; k++) { const c = reach[k] && vis[k] ? [255, 150, 0] : vis[k] ? [58, 52, 46] : reach[k] ? [214, 222, 206] : [150, 156, 150]; im.data.set([...c, 255], k * 4); } g2.putImageData(im, 0, 0); for (let k = 0; k < W * H; k++) if (kind[k]) { g2.fillStyle = kind[k] === 2 ? '#f0142d' : '#3f8f5a'; const e = kind[k] === 2 ? 3 : 1; g2.fillRect(k % W - (e >> 1), Math.floor(k / W) - (e >> 1), e, e); } png = cv.toDataURL('image/png'); }
  const bad = why.看不見; return { zone: V.id, name: Z.name, 邊界公尺: +(border * C).toFixed(0), 隱形牆公尺: +(bad * C).toFixed(1), 比例: +(bad / border * 100).toFixed(1), 理由: Object.fromEntries(Object.entries(why).map(([k, v]) => [k, +(v * C).toFixed(0)])), walls, ghosts, png };
}
const zones = (await S.ev(() => Object.entries(window.__wy.game.data.zones).map(([id, z]) => [id, Object.keys(z.spawns)[0]]))).filter(([id]) => !only || only.split(',').includes(id)); let bad = 0; const all = [];
for (const [id, sp] of zones) {
  // 地圖讀取順序未必從望雲村開始。每張地圖都要確實進去再量。
  await S.goto(id, sp);
  await page.waitForFunction(z => window.__wy.game.core.state.zone === z && window.__wy.game.mode === 'play', id); const r = await S.ev(audit, !!out); bad += r.隱形牆公尺; if (out && r.png) writeFileSync(`${out}/walls_${id}.png`, Buffer.from(r.png.split(',')[1], 'base64')); delete r.png; all.push(r);
  console.log(`${r.name}：邊界 ${r.邊界公尺} m，隱形牆 ${r.隱形牆公尺} m（${r.比例}%）　${Object.entries(r.理由).map(([k, v]) => `${k} ${v}`).join('、')}`);
  for (const w of r.walls.slice(0, 14)) console.log(`   隱形牆 ${w.長} m 在 (${w.x}, ${w.z})　離最近實心物 ${w.離最近實心物} m　← ${w.擋住的是}`); for (const w of r.ghosts.slice(0, 10)) console.log(`   穿模 ${w.面積} m² 在 (${w.x}, ${w.z})`);
}
if (out) writeFileSync(`${out}/walls.json`, JSON.stringify(all, null, 1)); console.log(`合計隱形牆 ${bad.toFixed(1)} m`); await browser.close(); srv.stop(); process.exit(strict && bad > Number(strict === true ? 0 : strict) ? 1 : 0);
