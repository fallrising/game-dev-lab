// 相機稽核：主角站到柱子、樹幹、牆邊，鏡頭繞一圈，數主角有多少像素真的看得到；另量俯仰對距離的影響。
// 「白化開」是反過來的提醒：主角本來就看得清楚，畫面卻有一成以上被化掉。牆上破洞一定是錯；柱子、屏風、布簾貼在鏡頭旁整件淡掉則是該讓，要看圖分辨。
// 「壞點」是算出負值或無效值的像素：泛光一擴散就是一團黑斑，一個都不該有。
//   npm run build && npm run camera -- [--zones village,inn1] [--n 每區幾個位置] [--yaws 幾個方向] [--tier mid] [--shots 目錄]
// --edges 只重測村口山坡、石匠村臺階與客棧櫃檯的遮擋，主角露出不到一半就失敗。
// DIST=另一份建置 可以拿舊版來比。
import { mkdirSync, writeFileSync } from 'node:fs';
import { open, serve, stage } from './browser.mjs';

const av = process.argv.slice(2), opt = (k, d) => { const i = av.indexOf('--' + k); return i < 0 ? d : av[i + 1]; };
// --compare --shots 目錄 檢查人形本就可見、畫面仍大幅變動的機位。雙張共用同一格，切換僅限測量。
const compare = av.includes('--compare');
const revisit = av.includes('--revisit'), edges = av.includes('--edges') || revisit, props = av.includes('--props');
// 從全量掃描抽出的貼邊情境。方向編號與預設的八向掃描一致。
const trouble = compare ? {
  village: [[-3.75, -16.5, 5, 4, 3], [4.5, -16.5, 3, 4, 5], [-26, 7.75, 3, 0]],
  mason: [[6.5, 4, 7, 1], [2, -19, 4], [13.25, 7.25, 0]]
} : revisit ? { village: [[-19, 11.75, 0, 1]] } : {
  village: [[-47.25, -35.25, 5, 6, 7], [-44.25, -40.75, 4, 5, 6], [-39.75, -39.5, 4, 5]],
  mason: [[13.25, 7.25, 4, 5, 6, 7], [-5.5, 8, 4, 5, 6, 7], [-16.75, -12.25, 2, 3], [-12.5, -10.75, 3, 4, 5], [11.5, -11.5, 3, 4, 5]],
  inn1: [[-4.5, -4, 0, 1, 2, 3, 4, 5, 6, 7]],
};
const ZONES = opt('zones', compare ? 'village,mason' : edges ? 'village,mason,inn1' : 'village,trail,mason,arena,inn1,inn2,smithy,clinic,grocery,shrine,wang,farmer').split(','), N = Number(opt('n', '14')), YAWS = Number(opt('yaws', '8')), tier = opt('tier', 'mid'), shots = opt('shots', '');
if (shots) mkdirSync(shots, { recursive: true });
const srv = await serve(), { browser, page, errors } = await open(edges && shots ? { width: 1024, height: 576 } : { width: 640, height: 360 }), S = await stage(page, srv.url, tier); await S.fresh(); let bad = 0;
await S.ev(() => {
  const w = window.__wy, gfx = w.gfx, r = gfx.renderer, W = 160, H = 90, T = gfx.half.constructor; let rt = null; const px = new Uint8Array(W * H * 4);
  /** 把主角塗成洋紅再畫一次：看得到的像素數（濃霧裡也認得出來）。alone 時只留主角。 */
  const count = alone => {
    rt ??= new T(W, H, { samples: 0 }); const B = w.dir.hero.body, hide = [], hit = B.cm.hit.value, keep = hit.clone(), was = B.root.visible; if (alone) { for (const c of gfx.scene.children) if (c !== B.root && c.visible && !c.isLight) { c.visible = false; hide.push(c); } B.root.visible = true; }
    hit.set(90, 0, 90, 1); const s = gfx.sky.sun.shadow, au = s.autoUpdate; s.autoUpdate = false; r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(); r.render(gfx.scene, gfx.camera); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(null); s.autoUpdate = au; hit.copy(keep); for (const c of hide) c.visible = true; B.root.visible = was;
    let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > 250 && px[i + 2] > 250 && px[i + 1] < 215) n++; return n;
  };
  /** 不化開時主角已經看得清楚的話，回傳化開改掉了幾成畫面；本來就擋著的回傳 0。 */
  const shotOf = () => { const s = gfx.sky.sun.shadow, au = s.autoUpdate; s.autoUpdate = false; r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(); r.render(gfx.scene, gfx.camera); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(null); s.autoUpdate = au; return px.slice(); };
  /** 化開的總開關是各材質共用的 uniform，從任何一個已編譯的材質拿；沒有這個開關的舊版一律回傳 0。 */
  const master = () => { let K = null; gfx.scene.traverse(o => { if (!K && o.isMesh) for (const m of [o.material].flat()) K ??= r.properties.get(m)?.uniforms?.uSeeK ?? null; }); return K; };
  w.compare = () => {
    const K = master(), saved = K.value;
    const capture = k => {
      K.value = k;
      gfx.render();
      return r.domElement.toDataURL('image/png').split(',')[1];
    };
    try { return [capture(0), capture(saved)]; } finally { K.value = saved; }
  };
  // 量道具自身的覆蓋率：同一相機、同一份正式材質，單獨畫出該件的索引範圍。
  // 關閉遮擋取得分母，開啟後再數一次。保留所有物件的主角測量另由 probe() 執行。
  w.coverage = ([kind,x,z]) => {
    const v=w.dir.view, K=master(), k=K.value, scene=gfx.scene;
    const mesh=v.group.children.find(m=>m.geometry?.userData?.props?.some(p=>p.kind===kind && p.x===x && p.z===z));
    if(!mesh) throw Error('Missing prop mesh '+kind);
    const geo=mesh.geometry, range=geo.userData.props.find(p=>p.kind===kind && p.x===x && p.z===z);
    const hide=[], original={...geo.drawRange}, bg=scene.background;
    const area=()=>{
      r.setRenderTarget(rt); r.setClearColor(0,0); r.clear();
      r.render(scene,gfx.camera); r.readRenderTargetPixels(rt,0,0,W,H,px);
      let n=0; for(let i=3;i<px.length;i+=4) if(px[i]) n++;
      return n;
    };
    try {
      scene.background=null;
      for(const m of [...scene.children,...v.group.children]) if(m!==v.group && m!==mesh && !m.isLight && m.visible) { hide.push(m); m.visible=false; }
      geo.setDrawRange(range.start,range.count);
      K.value=0; const whole=area(); K.value=k;
      return {whole,retained:area()/Math.max(whole,1)};
    } finally {
      r.setRenderTarget(null); r.setClearColor(0,1); scene.background=bg;
      geo.setDrawRange(original.start,original.count); K.value=k;
      for(const m of hide) m.visible=true;
    }
  };
  w.waste = all => { const K = master(); if (!K) return 0; const k = K.value; K.value = 0; const see = count(false) / Math.max(1, all), a = shotOf(); K.value = k; const b = shotOf(); if (see < 0.95) return 0; let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 36) n++; return n / (W * H); };
  /** 直接讀場景緩衝（半精度浮點、含多重取樣），數負值與無效值。 */
  let buf = null; w.rot = () => { const t = gfx.rt; r.setRenderTarget(t); r.setClearColor(0, 1); r.clear(); r.render(gfx.scene, gfx.camera); buf ??= new Uint16Array(t.width * t.height * 4); r.readRenderTargetPixels(t, 0, 0, t.width, t.height, buf); r.setRenderTarget(null); let n = 0; for (let i = 0; i < buf.length; i += 4) for (let k = 0; k < 3; k++) { const v = buf[i + k]; if (v > 0x8400 || (v & 0x7c00) === 0x7c00) { n++; break; } } return n; };
  w.probe = (silhouette = false) => { const all = count(true), c = gfx.camera.position, h = w.dir.heroAt; const v = h.clone(); v.y += 1; v.project(gfx.camera); return { see: count(false) / Math.max(1, all), waste: silhouette ? undefined : w.waste(all), rot: silhouette ? undefined : w.rot(), all, side: v.x, dist: Math.hypot(c.x - h.x, c.y - h.y - 1.2, c.z - h.z), up: Math.atan2(c.y - h.y - 1.2, Math.hypot(c.x - h.x, c.z - h.z)) }; };
  /** 柱子、樹幹、牆角旁邊站得下的位置。 */
  w.spots = n => { const g = w.game, sp = g.battle.space, R = 0.36, out = [], p0 = g.battle.player, seen = new Set(), C = 0.25, q = [[Math.round(p0.x / C) * C, Math.round(p0.z / C) * C]], key = (x, z) => Math.round(x / C) + ',' + Math.round(z / C), ok = (x, z) => { if (!sp.walkable(x, z)) return false; const m = sp.move(x, z, 0, 0, R); return Math.hypot(m.x - x, m.z - z) < 0.02; };
    while (q.length && seen.size < 200000) { const [x, z] = q.pop(); for (const [a, b] of [[C, 0], [-C, 0], [0, C], [0, -C]]) { const k = key(x + a, z + b); if (seen.has(k) || !ok(x + a, z + b)) continue; seen.add(k); q.push([x + a, z + b]); } }
    const near = [...seen].map(k => k.split(',').map(v => v * C)).filter(([x, z]) => sp.circles.some(c => c.h > 1.6 && Math.hypot(x - c.x, z - c.z) < c.r + 1.1) || sp.boxes.some(b => { if (b.h < 1.6) return false; const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.c - dz * b.s) < b.hw + 1 && Math.abs(dx * b.s + dz * b.c) < b.hd + 1; }));
    near.sort((a, b) => a[0] - b[0] || a[1] - b[1]); for (let i = 0; i < n && near.length; i++) out.push(near[Math.floor((i * 0.618034 % 1) * near.length)]); return out; };
  /** 沿著牆走：離牆四十公分，鏡頭在身後順著牆看。回傳 [x, z, 偏航]。 */
  w.along = n => { const g = w.game, sp = g.battle.space, zone = g.zone, all = [], add = (x, z, yaw) => { const m = sp.move(x, z, 0, 0, 0.36); if (sp.walkable(x, z) && Math.hypot(m.x - x, m.z - z) < 0.03 && sp.raycast(x, z, x + Math.sin(yaw) * 3.2, z + Math.cos(yaw) * 3.2) >= 1) all.push([x, z, yaw]); };
    if (zone.kind === 'interior') { const [x0, z0, x1, z1] = zone.bounds; for (let k = 0.1; k < 0.95; k += 0.1) for (const d of [0, Math.PI]) { for (const x of [x0 + 0.36, x1 - 0.36]) add(x, z0 + (z1 - z0) * k, d); for (const z of [z0 + 0.36, z1 - 0.36]) add(x0 + (x1 - x0) * k, z, d + Math.PI / 2); } }
    else for (const b of sp.boxes) if (b.h >= 2 && Math.max(b.hw, b.hd) >= 1.5) for (const [u, v, r] of [[0, b.hd + 0.42, 0], [0, -b.hd - 0.42, 0], [b.hw + 0.42, 0, 1], [-b.hw - 0.42, 0, 1]]) for (const j of [-0.5, 0, 0.5]) for (const d of [0, Math.PI]) { const p = u + (r ? 0 : j * b.hw), q = v + (r ? j * b.hd : 0); add(b.x + p * b.c + q * b.s, b.z - p * b.s + q * b.c, Math.atan2(b.s, b.c) + (r ? 0 : Math.PI / 2) + d); }
    const out = []; for (let i = 0; i < n && all.length; i++) out.push(all[Math.floor((i * 0.618034 % 1) * all.length)]); return out; };
});
const start = Object.fromEntries(Object.entries(await S.ev(() => window.__wy.game.data.zones)).map(([k, z]) => [k, Object.keys(z.spawns)[0]])), name = await S.ev(() => Object.fromEntries(Object.entries(window.__wy.game.data.zones).map(([k, z]) => [k, z.name])));
const all = [], beside = []; await S.clock('11:30');
for (const z of ZONES) {
  await S.goto(z, start[z]); await page.waitForFunction(q => window.__wy.game.core.state.zone === q && window.__wy.game.mode === 'play', z); await S.step(6, 1 / 30, true); const list = (compare || edges || props) ? [] : await S.ev(n => window.__wy.spots(n), N), got = [], side = [];
  const look = (x, z, yaw, first) => S.ev(([x, z, yaw, first, silhouette]) => { const w = window.__wy, g = w.game, p = g.battle.player; g.battle.foes.length = 0; p.x = x; p.z = z; p.vx = p.vz = 0; g.battle.sync(); const r = w.dir.rig; r.yaw = yaw; r.pitch = 0.16; r.wantDist = 4.4; r.cut(); w.step(1 / 30, 12, first); /* 剛換位置要真的畫過一格，骨架才跟上 */ w.gfx.scene.updateMatrixWorld(true); return w.probe(silhouette); }, [x, z, yaw, first, edges || props]);
  if (compare) {
    for (const [x, zz, ...ids] of trouble[z]) for (const i of ids) {
      const q = await look(x, zz, i * Math.PI / 4 + .2, true);
      console.log(z, x, zz, i, '露出', q.see.toFixed(3), '多餘淡出', q.waste.toFixed(3), '距離', q.dist.toFixed(2));
      if (shots) {
        const pair = await S.ev(() => window.__wy.compare());
        pair.forEach((data, j) => writeFileSync(`${shots}/${z}_${x}_${zz}_${i}_${j}.png`, Buffer.from(data, 'base64')));
      }
      const alongShrine = z === 'village' && zz === -16.5;
      if (q.see < .5 || q.rot || q.all < 30 || (alongShrine && q.waste > .1)) bad++;
    }
    continue;
  }
  if (props) {
    for (const [kind,cx,cz,x,pz,yaw] of [
      ['well',3.6,-3.2,3.6,-1.18,Math.PI], ['stall',5.6,3.9,4.1,2.45,.8], ['cart',26.6,4.3,25,4.3,1.57]
    ]) {
      for (const turn of [0,-.45,.45,Math.PI]) {
        const q=await look(x,pz,yaw+turn,true);
        const a=await S.ev(p=>window.__wy.coverage(p),[kind,cx,cz]);
        console.log(kind,turn,'人形',q.see.toFixed(3),'道具',a.retained.toFixed(3),'原始像素',a.whole);
        if(q.all<30 || q.see<.5 || a.whole<40 || a.retained<(turn === Math.PI ? .99 : .65)) bad++;
      }
    }
    break;
  }
  if (edges) {
    if (!trouble[z]) throw new Error('沒有指定的貼邊機位 ' + z);
    for (const [x, zz, ...ids] of trouble[z]) for (const i of ids) {
      const yaw = i * Math.PI / 4 + 0.2, q = await look(x, zz, yaw, i === ids[0]);
      const pass = q.all >= 30 && q.see >= 0.5;
      console.log(`${name[z]} (${x}, ${zz}) ${i} 露出 ${(q.see * 100).toFixed(0)}%（原始人形 ${q.all} 像素）`);
      if (!pass) bad++;
      if (shots && (revisit || !pass || i === 6)) await S.shot(`${shots}/${z}_${x}_${zz}_${i}.png`, 1);
      all.push(q);
    }
    // 輸出一般跟拍作人工比對，讓進區字幕退完才拍照，拍完恢復掃描時辰。
    if (shots && z === 'mason') {
      await S.goto(z, 'upper'); await S.step(210);
      for (const [time, label] of [['18:45', 'dusk'], ['21:00', 'night']]) {
        await S.clock(time); await S.step(60); await S.shot(`${shots}/mason_${label}.png`);
      }
      for (const [label, time] of [['hearth', '07:10'], ['plaza', '10:00'], ['quarry', '14:40']]) {
        await S.clock(time); await S.goto(z, label); await S.step(210);
        if (label === 'quarry') {
          // 石獅高八米多，由車道入口稍向上看，保留左側吊架與整尊石獅。
          await S.put(-17.8, 1.85, -1.48, 1.525);
          await S.ev(() => { const rig = window.__wy.dir.rig; rig.pitch = -0.12; rig.wantDist = 5.2; });
          await S.step(24);
        }
        await S.shot(`${shots}/mason_${label}.png`);
      }
      await S.clock('11:30');
    }
    if (shots && z === 'inn1') {
      await S.clock('09:00'); await S.step(210);
      for (const [label, x, zz, yaw, pitch] of [['inn', -6.6, 4.5, -0.97, 0.16], ['inn2', -6.6, 4.5, -0.46, 0.16], ['inn3', 6.6, 3.8, 1.04, 0.37]]) {
        await S.put(x, zz, yaw + Math.PI, yaw);
        await S.ev(p => { window.__wy.dir.rig.pitch = p; }, pitch);
        await S.step(15); await S.shot(`${shots}/${label}.png`);
      }
      await S.clock('11:30');
    }
    continue;
  }
  for (const [x, zz] of list) for (let i = 0; i < YAWS; i++) {
    const yaw = i / YAWS * Math.PI * 2 + 0.2; const q = await look(x, zz, yaw, !i);
    got.push({ ...q, x, z: zz, yaw }); if (shots && (q.see < 0.35 || q.waste > 0.1)) await S.shot(`${shots}/${z}_${x}_${zz}_${i}.png`, 1);
  }
  let j = 0; for (const [x, zz, yaw] of await S.ev(n => window.__wy.along(n), N)) { const q = await look(x, zz, yaw, true); side.push({ ...q, x, z: zz, yaw }); if (shots && (q.see < 0.35 || q.waste > 0.1)) await S.shot(`${shots}/${z}_沿牆${j++}.png`, 1); } beside.push(...side);
  // 停在最後一個位置一路拖俯仰：距離該維持不變
  const sweep = await S.ev(() => { const w = window.__wy, r = w.dir.rig, out = []; for (let i = 0; i < 9; i++) { r.orbit(0, i ? 0.17 : -9); w.step(1 / 30, 14, false); const q = w.probe(); out.push([+q.up.toFixed(2), +q.dist.toFixed(2)]); } return out; });
  const see = got.map(q => q.see).sort((a, b) => a - b), pct = f => (got.filter(f).length / got.length * 100).toFixed(1) + '%', worst = got.reduce((a, b) => (b.see < a.see ? b : a)); all.push(...got); if (got.some(q => q.see < 0.2)) bad++;
  console.log(`${name[z]}（${got.length} 個機位）：看不到主角（<20%）${pct(q => q.see < 0.2)}　不到一半 ${pct(q => q.see < 0.5)}　中位 ${(see[see.length >> 1] * 100).toFixed(0)}%　鏡頭貼臉（<1.2 米）${pct(q => q.dist < 1.2)}　主角偏離中央最多 ${(Math.max(...got.map(q => Math.abs(q.side))) * 100).toFixed(0)}%　白化開 ${pct(q => q.waste > 0.1)}　壞點 ${got.filter(q => q.rot).length + side.filter(q => q.rot).length} 處　最差 ${(worst.see * 100).toFixed(0)}% 在 (${worst.x}, ${worst.z}) 偏航 ${worst.yaw.toFixed(2)}`);
  for (const q of got.filter(q => q.see < 0.5)) console.log(`   被擋住一半以上：(${q.x}, ${q.z}) 偏航 ${q.yaw.toFixed(2)}，看得到 ${(q.see * 100).toFixed(0)}%`);
  const sp = f => (side.filter(f).length / Math.max(1, side.length) * 100).toFixed(1) + '%'; console.log(`   沿牆走（${side.length} 個機位）：看不到主角 ${sp(q => q.see < 0.2)}　不到一半 ${sp(q => q.see < 0.5)}　白化開 ${sp(q => q.waste > 0.1)}`);
  for (const q of [...got, ...side].filter(q => q.waste > 0.1).sort((a, b) => b.waste - a.waste).slice(0, 6)) console.log(`   白化開：(${q.x}, ${q.z}) 偏航 ${q.yaw.toFixed(2)}，畫面的 ${(q.waste * 100).toFixed(0)}%`);
  for (const q of [...got, ...side].filter(q => q.rot).slice(0, 6)) console.log(`   壞點：(${q.x}, ${q.z}) 偏航 ${q.yaw.toFixed(2)}，${q.rot} 個像素`);
  console.log(`   俯仰掃過整段：${sweep.map(([a, d]) => `${Math.round(a * 57.3)}°/${d}`).join('　')}`);
}
if (compare) console.log("過度淡出檢查",bad ? "失敗":"完成");
else if (props) console.log("道具與人形雙重檢查",bad ? "失敗":"完成");
else if (edges) { console.log(`貼邊機位 ${all.length} 個，主角露出不到一半 ${bad} 處`); if (bad) process.exitCode = 1; }
else console.log(`合計 ${all.length} 個機位：看不到主角 ${(all.filter(q => q.see < 0.2).length / all.length * 100).toFixed(1)}%，不到一半 ${(all.filter(q => q.see < 0.5).length / all.length * 100).toFixed(1)}%，白化開 ${(all.filter(q => q.waste > 0.1).length / all.length * 100).toFixed(1)}%\n沿牆走 ${beside.length} 個機位：看不到主角 ${(beside.filter(q => q.see < 0.2).length / Math.max(1, beside.length) * 100).toFixed(1)}%，白化開 ${(beside.filter(q => q.waste > 0.1).length / Math.max(1, beside.length) * 100).toFixed(1)}%\n壞點 ${[...all, ...beside].filter(q => q.rot).length} 處`);
if (errors.length) { console.log('錯誤', errors); process.exitCode = 1; } await browser.close(); srv.stop(); if ((compare || props || av.includes('--strict')) && bad) process.exitCode = 1;
