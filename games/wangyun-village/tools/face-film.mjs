// 正式遊戲許掌櫃第一句。等候自然眨眼，不修改表情、動作、台詞、攝影機或補光。
// node tools/face-film.mjs shots/face-movie [docs/media/portrait-v3.mp4]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { open, serve, stage } from './browser.mjs';

const out = process.argv[2] ?? 'shots/face-movie', movie = process.argv[3] ?? 'docs/media/portrait-v3.mp4';
mkdirSync(out, { recursive: true });
mkdirSync(dirname(movie), { recursive: true });
const frames = 30, fps = 12;
const srv = await serve(), b = await open({ width: 640, height: 360 });
try {
  await b.page.addInitScript(() => {
    let seed = 1943;
    Math.random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  });
  const h = await stage(b.page, srv.url);
  await h.fresh();
  await b.page.setViewportSize({ width: 960, height: 540 });
  await h.clock('08:30');
  await h.goto('inn1', 'door');
  await h.step(40);
  await h.face('innkeeper');
  await h.step(20);
  const wait = await h.ev(() => {
    const w = window.__wy, body = w.dir.npcs.get('innkeeper').h.body;
    let count = 0;
    while (body.blinkT < 1.9 && count < 180) { w.step(1 / 30, 1, false); count++; }
    while (body.blinkT > 1.92 && count < 360) { w.step(1 / 30, 1, false); count++; }
    const g = w.game;
    if (g.target?.id === 'innkeeper') g.interact();
    if (g.mode !== 'talk') g.talk(g.data.npcs.innkeeper.dialogue, 'innkeeper');
    return [count, body.blinkT, g.talkNpc];
  });
  console.log('等待自然眨眼', wait);
  assert.equal(wait[2], 'innkeeper');
  await h.wait(650);
  const blink = [], jaw = [];
  for (let i = 0; i < frames; i++) {
    if (i === 0) await h.step(27, 1 / 30, true); // 等越肩轉場穩定
    else await h.step(2, 1 / 24, true);
    await b.page.screenshot({ path: join(out, String(i).padStart(3, '0') + '.png') });
    const [eye, mouth] = await h.ev(() => {
      const { dir, game, gfx } = window.__wy, body = dir.npcs.get('innkeeper').h.body;
      if (dir.rig.mode !== 'talk' || game.talkNpc !== 'innkeeper') throw Error('對話鏡頭中斷');
      if (gfx.renderer.domElement.width !== 960 || gfx.renderer.domElement.height !== 540) throw Error('畫布解析度改變');
      return [body.cm.expression.value.y, body.by.get('jaw').quaternion.angleTo(body.rest.jaw)];
    });
    blink.push(eye);
    jaw.push(mouth);
    console.log(i, eye.toFixed(3), mouth.toFixed(3));
  }
  assert(!b.errors.length, b.errors.join('\n'));
  assert(Math.max(...blink) > .85 && blink[0] < .1 && blink.at(-1) < .1);
  assert(Math.max(...jaw) - Math.min(...jaw) > .05);
} finally { await b.browser.close(); srv.stop(); }
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(fps), '-i', join(out, '%03d.png'),
  '-frames:v', String(frames), '-c:v', 'libx264', '-crf', '13', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', movie]);
