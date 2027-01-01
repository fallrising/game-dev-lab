// 原尺寸證據。遊戲畫面只轉無損 WebP，逐像素驗證。固定鏡位組圖只並排，不縮放。
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const [oldFaces, faces, oldPlay, play, out = 'docs/img/face-v3'] = process.argv.slice(2);
assert(play, 'node tools/face-export.mjs shots/old shots/faces shots/play-old shots/play [out]');
mkdirSync(out, { recursive: true });

async function convert(dir, id, suffix = '') {
  const input = join(dir, id + '.png'), file = join(out, id + suffix + '.webp');
  const { width, height } = await sharp(input).webp({ lossless: true }).toFile(file);
  assert.equal(width, 1920);
  assert.equal(height, 1080);
  const rgb = file => sharp(file).removeAlpha().raw().toBuffer();
  assert((await rgb(input)).equals(await rgb(file)), file + ' 有色差');
  console.log(file, width, height);
}
for (const id of ['innkeeper', 'water', 'gu']) await convert(oldPlay, id, '-v2');
for (const id of ['hero', 'innkeeper', 'water', 'gu', 'shiliu', 'zaopo', 'lu']) await convert(play, id);

const pairs = ['hero', 'water', 'innkeeper', 'gu', 'lu', 'shiliu', 'zaopo', 'farmer'];
const tiles = pairs.flatMap((id, i) => [oldFaces, faces].map((dir, j) => ({
  input: join(dir, id + '-front.png'), left: (i % 2 * 2 + j) * 480, top: Math.floor(i / 2) * 480,
})));
await sharp({ create: { width: 1920, height: 1920, channels: 3, background: '#e7dfc8' } })
  .composite(tiles).webp({ lossless: true }).toFile(join(out, 'compare.webp'));
for (const name of ['front.webp', 'turn.webp', 'match-front.png', 'match-turn.png', 'match-key.json']) {
  copyFileSync(join(faces, name), join(out, name));
}
