// 用正式版的音訊入口和瀏覽器預設播放政策，旁聽實際送往喇叭的訊號。
// npm run build && node tools/audio-live.mjs
import assert from 'node:assert/strict';
import { open, serve } from './browser.mjs';

const srv = await serve(), { browser, page, errors } = await open({ width: 480, height: 320, touch: true });
try {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...args) {
      if (to === this.context.destination) {
        window.meter = this.context.createAnalyser();
        window.meter.fftSize = 4096;
        connect.call(this, window.meter);
      }
      return connect.call(this, to, ...args);
    };
  });
  await page.goto(srv.url + '/?test&manual&tier=low');
  await page.waitForFunction(() => window.__wy?.game.mode === 'title');
  await page.evaluate(() => window.__wy.manual(true));
  // 第一張標題畫面真正合成到螢幕後再點按，避免 WebGL 初次編譯卡住主執行緒的讀值。
  await page.screenshot();
  assert.equal(await page.evaluate(() => !!window.meter), false);
  // 在遊戲的解鎖事件後立即開始旁聽。等 tap 往返完成，慢速算圖機可能已過 1.3 秒的取樣窗。
  // 一樣使用真實觸控、預設音量、瀏覽器時鐘與原來的振幅門檻。
  await page.evaluate(() => {
    const listen = async () => {
      const w = window.__wy, a = w.audio, c = window.meter.context;
      const tap = node => {
        const meter = c.createAnalyser();
        meter.fftSize = 2048;
        node.connect(meter);
        return meter;
      };
      const amb = tap(a.amb), music = tap(a.mus);
      const buf = new Float32Array(2048);
      const peak = node => {
        node.getFloatTimeDomainData(buf);
        let v = 0;
        for (const x of buf) v = Math.max(v, Math.abs(x));
        return v;
      };
      const v = { attached: c.currentTime, firstSample: null, windSamples: 0, wind: 0, before: 0, solo: 0, outWind: 0, outSolo: 0 };
      for (let i = 0; i < 120; i++) {
        w.step(1 / 30, 1, false);
        await new Promise(r => setTimeout(r, 30));
        v.firstSample ??= c.currentTime;
        if (c.currentTime < 1.3) {
          v.windSamples++;
          v.wind = Math.max(v.wind, peak(amb));
          v.before = Math.max(v.before, peak(music));
          v.outWind = Math.max(v.outWind, peak(window.meter));
        } else if (c.currentTime > 1.8) {
          v.solo = Math.max(v.solo, peak(music));
          v.outSolo = Math.max(v.outSolo, peak(window.meter));
          if (v.outSolo > .05 && v.solo > .05) break;
        }
      }
      a.amb.disconnect(amb); a.mus.disconnect(music);
      return v;
    };
    window.addEventListener('pointerdown', () => {
      window.firstMix = listen();
    }, { capture: true, once: true });
  });
  await page.touchscreen.tap(430, 50);
  // 軟體算圖時一格可能等很久，音訊狀態獨立於畫面更新。
  const waitForState = state => page.waitForFunction(s => window.meter?.context.state === s, state, { polling: 40, timeout: 5000 });
  await waitForState('running');
  const measure = async (name, master, music, sfx, hit = false) => {
    const peak = await page.evaluate(async ({ master, music, sfx, hit }) => {
      const w = window.__wy, a = w.audio;
      a.volumes({ ...w.game.opt, master, music, sfx });
      let highest = 0;
      const buf = new Float32Array(window.meter.fftSize);
      // 混響長 2.4 秒，關閉分軌時等舊音散盡再打。
      if (!music && !sfx) await new Promise(r => setTimeout(r, 2400));
      for (let i = 0; i < 45; i++) {
        w.step(1 / 30, 1, false);
        if (i === 32 && hit) a.battle([{ type: 'hit', id: 'f', by: 'player', move: 'heavy', heavy: true }], { find: () => ({ kind: 'blade' }) });
        await new Promise(r => setTimeout(r, 33));
        if (i >= 30) {
          window.meter.getFloatTimeDomainData(buf);
          for (const x of buf) highest = Math.max(highest, Math.abs(x));
        }
      }
      return highest;
    }, { master, music, sfx, hit });
    console.log(name, peak.toFixed(5));
    return peak;
  };
  const first = await page.evaluate(() => window.firstMix);
  assert.ok(first.windSamples > 0 && first.firstSample < 1.3, '錯過了第一個風聲取樣窗');
  console.log('首次觸控・環境先響、獨奏後入', first);
  assert.ok(first.wind > .005 && first.outWind > .002);
  assert.equal(first.before, 0);
  assert.ok(first.solo > .05 && first.outSolo > .05);
  assert.ok(await measure('僅開配樂', .8, .6, 0) > .001);
  await page.evaluate(() => window.__wy.audio.suspend(true));
  await waitForState('suspended');
  await page.keyboard.press('ArrowDown');
  await waitForState('running');
  assert.ok(await measure('鍵盤恢復・風聲', 0.8, 0, 0.8) > 0.001);
  assert.ok(await measure('重劈命中', 0.8, 0, 0.8, true) > 0.1);
  assert.ok(await measure('總音量關閉仍出招', 0, 0.6, 0.8, true) < 0.0001);
  assert.ok(await measure('配樂、音效分別關閉', 0.8, 0, 0, true) < 0.0001);
  // 設定與手冊走實際觸控入口，按下試聽時不得強制修改舊音量。
  await page.evaluate(() => window.__wy.audio.volumes({ ...window.__wy.game.opt, music: 0 }));
  await page.locator('.title button').filter({ hasText: /設\s*定/ }).tap();
  const ring = page.getByRole('button', { name: '試聽' });
  await ring.tap();
  const peak = () => page.evaluate(() => {
    const buf = new Float32Array(window.meter.fftSize);
    window.meter.getFloatTimeDomainData(buf);
    return Math.max(...buf.map(Math.abs));
  });
  await page.waitForTimeout(100);
  const bell = await peak();
  console.log('設定試聽', bell.toFixed(5));
  assert.ok(bell > .01);
  // 音效關閉仍可單獨試琴。從畫面切換，確認試聽不會覆蓋音量設定。
  const volume = (label, value) => page.locator('.opt span').filter({ hasText: label })
    .locator('xpath=following-sibling::*[1]').getByRole('button', { name: value, exact: true }).tap();
  await volume('音效', '無');
  await page.waitForTimeout(2600);
  await ring.tap();
  let qin = 0;
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(45);
    qin = Math.max(qin, await peak());
  }
  console.log('音效關閉，單獨試琴', qin.toFixed(5));
  assert.ok(qin > .03);
  assert.equal(await page.evaluate(() => window.__wy.game.opt.sfx), 0);
  await volume('音效', '高');
  await page.getByRole('button', { name: '遊戲手冊' }).tap();
  await page.getByText('一　找店', { exact: true }).waitFor();
  await page.getByRole('button', { name: '交手', exact: true }).tap();
  await page.getByText('紅圈只能閃', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__wy.step(.04, 1, false));
  await ring.waitFor();
  assert.ok(await page.evaluate(() => document.fonts.check('16px "Wangyun Song"', '望雲村')));
  await page.evaluate(() => {
    const w = window.__wy;
    w.audio.voice('innkeeper', w.game.data.dialogues.innkeeper.nodes.welcome.lines[0]);
  });
  await page.waitForFunction(() => window.__wy.audio.speech?.buffer?.duration > 1, null, { timeout: 10000 });
  let voice = 0;
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(50);
    voice = Math.max(voice, await peak());
  }
  console.log('掌櫃第一句', voice.toFixed(5));
  assert.ok(voice > .05);
  assert.ok(await page.evaluate(() => {
    const w = window.__wy;
    w.audio.volumes({ ...w.game.opt, speech: false });
    return !w.audio.speech;
  }));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  srv.stop();
}
