// 用正式版混音離線算 WAV、響度、峰值及頻譜。lantern、listen、echo、duel、work 用預設總音量，work 關琴，其他情境總音量全開。
//   npm run build && node tools/audio.mjs [情境…] [--out 目錄] [--sec 40]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { open, serve } from './browser.mjs';

const av = process.argv.slice(2), opt = (k, d) => { const i = av.indexOf('--' + k); return i < 0 ? d : av.splice(i, 2)[1]; }; const out = opt('out', 'shots/audio'), sec = Number(opt('sec', '40')); mkdirSync(out, { recursive: true });
const base = { hour: 9, rain: 0, combat: false, boss: false, indoor: false, wind: 1, z: 0, yaw: 0, spots: [] };
const S = {
  dawn: { m: 'village', a: 'village', k: 'village', hour: 6.3 },
  forge: { m: 'village', a: 'forge', k: 'interior', indoor: true },
  work: { m: 'village', a: 'village', k: 'village', hour: 6.3, work: true },
  duel: { m: 'trail', a: 'mountain', k: 'trail', combat: true, duel: true },
  ...Object.fromEntries(['broken', 'guard', 'oath'].map(ending => [ending, { m: 'village', a: 'village', k: 'village', ending }])),
  lantern: { m: 'title', a: 'village', k: 'village', lantern: true },
  echo: { m: 'village', a: 'village', k: 'village', echo: true },
  listen: { m: 'title', a: 'village', k: 'village', listen: true },
  title: { m: 'title', a: 'village', k: 'village' }, village: { m: 'village', a: 'village', k: 'village', walk: 'dirt' }, night: { m: 'village', a: 'village', k: 'village', hour: 21 }, rain: { m: 'village', a: 'village', k: 'village', hour: 15, rain: 1, walk: 'stone' }, inn: { m: 'village', a: 'inn', k: 'interior', hour: 19, indoor: true, walk: 'wood' },
  mason: { m: 'mason', a: 'village', k: 'mason', walk: 'stone', quarry: true }, trail: { m: 'trail', a: 'trail', k: 'trail', walk: 'grass' }, fight: { m: 'trail', a: 'trail', k: 'trail', combat: true, hits: true }, arena: { m: 'boss', a: 'arena', k: 'arena', hour: 17.7 }, boss: { m: 'boss', a: 'arena', k: 'arena', hour: 17.7, combat: true, boss: true, hits: true }, ui: { m: 'none', a: 'none', k: 'interior', ui: true, indoor: true },
};
const srv = await serve(), b = await open({ width: 640, height: 360 }); await b.page.goto(`${srv.url}/?test&manual&tier=low`); await b.page.waitForFunction(() => window.__wy?.game.mode === 'title'); await b.page.evaluate(() => window.__wy.manual(true)); const rows = [];
for (const n of av.length ? av : Object.keys(S)) {
  const b64 = await b.page.evaluate(async ({ s, sec }) => {
    const sr = 44100, off = new OfflineAudioContext(2, sr * sec, sr); Object.defineProperty(off, 'state', { get: () => 'running' }); const Real = window.AudioContext; window.AudioContext = function () { return off; };
    const live = window.__wy.game.audio, A = new live.constructor(); A.volumes({ ...window.__wy.game.opt, music: s.work ? 0 : window.__wy.game.opt.music, master: s.listen || s.echo || s.lantern || s.duel || s.work ? window.__wy.game.opt.master : 1 });
    if (s.ending) A.ending(s.ending);
    A.scene(s.m, s.a, s.k); A.unlock(); window.AudioContext = Real; const dt = 0.05, pos = { x: 0, y: 0, z: s.z }; let step = 0, ev = 0;
    // 一秒 20 格，沿用遊戲招式表與實際混音；只替代站位和輸入，讓每次重聽都有同樣的時間點。
    const listen = i => {
      if (i === 100) A.scene('village', 'village', 'village');
      if (i === 150) pos.z = 17.5;
      if (i === 210) pos.z = 0;
      if (i === 270) s.rain = 1;
      if (i === 330) { s.rain = 0; s.combat = true; A.scene('trail', 'trail', 'trail'); }
      if (i === 510) { s.combat = false; A.scene('village', 'inn', 'interior'); s.indoor = true; }
      if (i >= 210 && i < 270 && i % 10 === 0) A.step(['stone', 'wood', 'grass'][Math.floor((i - 210) / 20)], true);
      const swing = move => ({ type: 'swing', id: 'player', move });
      const hit = move => ({ type: 'hit', by: 'player', id: 'foe', move, heavy: move === 'heavy' });
      const events = {
        350: swing('light1'), 370: swing('light2'), 373: hit('light2'),
        395: swing('heavy'), 400: hit('heavy'), 423: { type: 'block', id: 'player' },
        443: { type: 'parry', id: 'player' }, 473: { type: 'start', id: 'player', move: 'skill_wind' },
        475: swing('skill_wind'), 478: hit('skill_wind'),
      };
      if (events[i]) A.battle([events[i]], { core: { data: window.__wy.game.data }, find: id => ({ team: id, kind: 'blade' }) });
      if (i >= 520 && i < 600 && i % 20 === 0) A.ui(['open', 'page', 'choose', 'close'][(i - 520) / 20]);
    };
    // 留完整的六音句和句尾。過橋、熄琴、守劍人拔劍，音效與配樂都走遊戲匯流排。
    const lantern = i => {
      if (i === 160) A.scene('village', 'village', 'village');
      if (i === 190 || i === 219) s.spots = [{ k: 'anvil', x: 7, z: 5 }];
      if (i === 240) { pos.z = 17.5; s.spots = []; }
      if (i === 330) { s.hour = 21; A.swordCall('call'); }
      if (i === 350) A.dialogue('gust');
      if (i === 371) A.dialogue('return');
      if (i === 390) A.scene('boss', 'summit', 'arena');
      if (i === 460) s.combat = s.boss = true;
      if (i === 566) { s.combat = s.boss = false; A.swordCall('both'); }
    };
    // 單次接觸事件。工作音色表按固定順序試聽，不當成同步錄影。
    const work = ['rope', 'splash', 'fullBucket', 'loadedStep', 'pour', 'bucket', 'emptyStep',
      'sweep', 'wipe', 'anvil', 'bellows', 'pound', 'wash', 'pick', 'plant', 'chess', 'stir', 'sort', 'read', 'chisel', 'loom'];
    const tick = i => {
      s.spots = [];
      if (s.work && i % 24 === 10) {
        const j = Math.floor(i / 24);
        if (work[j]) s.spots = [{ k: work[j], x: j % 2 ? .9 : -.9, z: -1 }];
      }
      if (s.quarry && i % 22 === 16) s.spots = [{ k: 'chisel', x: 6, z: 4 }];
      if (s.duel && i === 240) { A.scene('boss', 'summit', 'arena'); s.combat = false; }
      if (s.duel && i === 280) s.combat = s.boss = true;
      if (s.lantern) lantern(i); if (s.echo && i % 50 === 0) A.swordCall(['call', 'wood', 'reply', 'both'][i / 50]); if (s.listen) listen(i); A.update(dt, { ...s, pos }); if (s.walk && i > 60 && (step -= dt) <= 0) { step = 0.36; A.step(s.walk, true); } if (s.hits && i > 40 && (ev -= dt) <= 0) { ev = 0.5; const data = window.__wy.game.data, mv = Object.entries(data.moves).filter(([, m]) => m.sfx).map(([k]) => k), mock = { core: { data }, inCombat: true, find: id => (id === 'player' ? { team: 'player', kind: 'player' } : { team: 'foe', kind: 'blade', def: { boss: s.boss } }) }; const n = Math.floor(i / 10); const E = [{ type: 'start', id: 'f', move: mv[n % mv.length], startup: 24 }, { type: 'swing', id: 'player', move: mv[(n * 3) % mv.length] }, { type: 'hit', id: 'f', crit: n % 8 === 2 }, { type: 'block', id: 'player' }, { type: 'parry', id: 'player' }, { type: 'dodge', id: 'player' }, { type: 'break', id: 'f' }, { type: 'death', id: 'f', kind: 'blade' }][n % 8]; A.battle([E], mock); } if (s.ui && i % 14 === 0) A.ui(['tick', 'open', 'page', 'close', 'choose', 'coin', 'quest', 'level', 'equip', 'learn'][(i / 14) % 10]); };
    for (let i = 1; i * dt < sec; i++) void off.suspend(i * dt).then(() => { try { tick(i); } catch (e) { window.__ae = e.message; } void off.resume(); }); tick(0);
    const r = await off.startRendering(), L = r.getChannelData(0), R = r.getChannelData(1), o = new Int16Array(L.length * 2); let pk = 0; for (let i = 0; i < L.length; i++) { pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); o[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    const u = new Uint8Array(o.buffer); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return { d: btoa(t), pk, err: window.__ae };
  }, { s: { ...base, ...S[n] }, sec: n === 'work' ? 26 : n === 'duel' ? 28 : n === 'lantern' ? 32 : n === 'listen' ? 30 : n === 'echo' ? 10 : sec });
  const pcm = Buffer.from(b64.d, 'base64'), hd = Buffer.alloc(44); hd.write('RIFF', 0); hd.writeUInt32LE(36 + pcm.length, 4); hd.write('WAVEfmt ', 8); hd.writeUInt32LE(16, 16); hd.writeUInt16LE(1, 20); hd.writeUInt16LE(2, 22); hd.writeUInt32LE(44100, 24); hd.writeUInt32LE(176400, 28); hd.writeUInt16LE(4, 32); hd.writeUInt16LE(16, 34); hd.write('data', 36); hd.writeUInt32LE(pcm.length, 40); const f = `${out}/${n}.wav`; writeFileSync(f, Buffer.concat([hd, pcm]));
  const ff = process.env.FFMPEG ?? 'ffmpeg', log = execFileSync('sh', ['-c', `"${ff}" -hide_banner -nostats -i "${f}" -af ebur128=framelog=quiet -f null - 2>&1`]).toString(); const g = k => Number(new RegExp(k + ':\\s+(-?[\\d.]+)').exec(log.slice(log.lastIndexOf('Summary')))?.[1]); execFileSync(ff, ['-y', '-loglevel', 'error', '-i', f, '-lavfi', 'showspectrumpic=s=900x260:legend=0:scale=log:fscale=log', `${out}/${n}.png`]);
  rows.push({ n, LUFS: g('I'), range: g('LRA'), peak: +b64.pk.toFixed(2), err: b64.err }); console.log(JSON.stringify(rows.at(-1)));
}
await b.browser.close(); srv.stop(); process.exit(rows.some(r => r.err || !(r.peak > 0 && r.peak <= 1)) ? 1 : 0);
