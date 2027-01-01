// 在 tools/faces.mjs 產生的目錄裡另做兩張盲測用圖。只交 match-*.png 給看圖的人。
// 每排從左到右編號，從 1 開始。側臉可以重複配到同一張正臉，作答後才查 match-key.json。
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const dir = process.argv[2] ?? 'shots/faces';
// 重拍同一目錄時，上次產出的盲配題不是一位新角色。
const ids = readdirSync(dir).filter(f => f.endsWith('-front.png') && f !== 'match-front.png').map(f => f.slice(0, -10)).sort();
let seed = 19019;
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    seed = seed * 48271 % 2147483647;
    const j = seed % (i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
async function sheet(order, angle) {
  const tiles = await Promise.all(order.map(async (id, i) => ({
    input: await sharp(join(dir, id + '-' + angle + '.png'))
      .extract({ left: angle === 'turn' ? 50 : 89, top: 144, width: 300, height: 266 })
      .resize(240).png().toBuffer(),
    left: i % 4 * 244, top: Math.floor(i / 4) * 218,
  })));
  const create = { width: 976, height: Math.ceil(order.length / 4) * 218, channels: 3, background: '#292826' };
  await sharp({ create }).composite(tiles).png().toFile(join(dir, 'match-' + angle + '.png'));
}

const people = ids.filter(id => !id.startsWith('hero_'));
const front = shuffle([...people]);
const turn = shuffle([...people, ...ids.filter(id => id.startsWith('hero_'))]);
await sheet(front, 'front');
await sheet(turn, 'turn');
const key = turn.map(id => 1 + front.indexOf(id.replace(/^hero_.+/, 'hero')));
writeFileSync(join(dir, 'match-key.json'), JSON.stringify({ front, turn, key }, null, 2) + '\n');
