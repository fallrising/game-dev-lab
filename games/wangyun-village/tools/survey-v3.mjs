// Run with DIST pointing to either production build, same camera and clock.
import { mkdirSync } from 'node:fs';
import { open, serve, stage } from './browser.mjs';
import sharp from 'sharp';

const out = process.argv[2] || 'shots/survey';
mkdirSync(out, { recursive: true });
const srv = await serve(), b = await open({width: 960,height: 540});
try {
  const s = await stage(b.page, srv.url, 'mid');
  await s.fresh();
  await s.ev(()=>{window.__wy.game.teach=()=>{};});
  const shot = async (name) => {
    await s.step(30);
    await s.step(1, 1/30, true);
    await sharp(await b.page.screenshot()).webp({quality:90}).toFile(out+'/'+name+'.webp');
    console.log(name);
  };
  await s.clock('07:05');
  await s.goto('village','plaza');
  await s.step(180);
  for (const [name,x,z,yaw] of [
    ['well',3.6,-1.18,Math.PI],['stall',4.1,2.45,.8],['cart',25,4.3,1.57],
    ['work',1.6,-1.35,-1.45],['entry',-12,-2.4,0]
  ]) {
    await s.put(x,z,yaw+Math.PI,yaw);
    await shot(name);
  }
  for(const zone of ['inn1','inn2','smithy','grocery','clinic','wang','shrine','farmer','mason','trail','arena']) {
    await s.clock('09:00');
    const spawn = await s.ev(z=>Object.keys(window.__wy.game.data.zones[z].spawns)[0],zone);
    await s.goto(zone,spawn);
    await s.step(180);
    await shot(zone);
    if(['mason','trail','arena'].includes(zone)) continue;
    await s.ev(()=>{const r=window.__wy.dir.rig;r.yaw=Math.PI;r.pitch=.14;r.cut();});
    await shot(zone+'-out');
    await s.clock('21:00');
    await s.step(90);
    await shot(zone+'-night');
  }
  if(b.errors.length) throw Error(b.errors.join('\n'));
} finally { await b.browser.close(); srv.stop(); }
