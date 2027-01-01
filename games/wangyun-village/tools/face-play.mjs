// V3 同機位複拍，供「辨認人物」之外的清晰度和表情檢查。
// DIST 指向待測建置。只佈置任務、時間和站位，使用正式對話與跟隨鏡頭、保留字幕。
// node tools/face-play.mjs shots/face-play [innkeeper water ...]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, serve, stage } from './browser.mjs';
const out = process.argv[2] ?? 'shots/face-play', only = process.argv.slice(3);
mkdirSync(out, { recursive: true });
const srv = await serve(), b = await open({ width: 640, height: 360 });
try {
  // 固定呼吸、視線、待機片段起始相位。未替換材質、角色或特效。
  await b.page.addInitScript(() => {
    let state = 1943;
    Math.random = () => ((state = Math.imul(1664525, state) + 1013904223 >>> 0) / 4294967296);
  });
  const h = await stage(b.page, srv.url);
  await h.fresh();
  await b.page.setViewportSize({ width: 1920, height: 1080 });
  await h.wait(200);
  if (!only.length || only.includes('hero')) {
    const old = await h.ev(() => {
      const { dir, game } = window.__wy;
      const { wantDist, yaw, pitch } = dir.rig;
      dir.rig.zoom(-9);
      dir.rig.orbit(dir.rig.yaw - game.battle.player.face, -.1);
      dir.rig.cut();
      return { wantDist, yaw, pitch };
    });
    await h.shot(join(out, 'hero.png'), 35);
    await h.ev(old => { Object.assign(window.__wy.dir.rig, old); }, old);
  }
  for (const [id, hour, zone, spot, skip = 0] of [
    ['innkeeper', '08:30', 'inn1', 'door'],
    ['water', '06:07', 'village', 'plaza'],
    ['gu', '11:15', 'village', 'plaza'],
    ['shiliu', '20:10', 'village', 'plaza', 1],
    ['zaopo', '11:00', 'mason', 'hearth', 1],
    ['lu', '17:40', 'arena', 'gate', 1],
  ]) {
    if (only.length && !only.includes(id)) continue;
    if (id === 'lu' || id === 'shiliu') await h.ev(id => {
      const q = window.__wy.game.core.state.quests;
      if (id === 'lu') q.main = 'tomb';
      else q.thief = 'active';
    }, id);
    await h.clock(hour);
    await h.goto(zone, spot);
    await h.ev(id => window.__wy.dir.ensure([id]), id);
    // 先讓動態載入的演員進場，即使從村中心還看不見巷尾。
    if (id === 'shiliu') await h.put(-27.38, 9.85, 1.74);
    await h.step(40);
    await h.wait(500);
    try { await h.face(id); } catch { await h.face(id, 1.9); }
    await h.step(20);
    await h.talk(id, skip);
    // 等候 CSS 時鐘，劇情步進不會令 HUD 和地名的轉場跟著快轉。
    await b.page.waitForFunction(() => ['.hud', '.banner', '.qban'].every(sel => {
      const el = document.querySelector(sel);
      return !el || +getComputedStyle(el).opacity < .01;
    }));
    await h.shot(join(out, id + '.png'), 12);
    console.log(id, await h.ev(() => {
      const { dir, gfx } = window.__wy, f = dir.rig.face;
      if (!f) throw new Error('對話鏡頭未啟動');
      const p = f.clone().project(gfx.camera);
      const cam = gfx.camera, canvas = gfx.renderer.domElement;
      const py = dy => f.clone().setY(f.y + dy).project(cam).y;
      const height22cm = (py(.11) - py(-.11)) * canvas.height / 2;
      if (canvas.width !== 1920 || canvas.height !== 1080) throw new Error('渲染解析度非 1080p');
      return { xy: [p.x, p.y], distance: f.distanceTo(cam.position), fov: cam.fov, focus: gfx.focus, height22cm };
    }));
    await h.endTalk();
  }
  if (b.errors.length) process.exitCode = 1;
} finally { await b.browser.close(); srv.stop(); }
