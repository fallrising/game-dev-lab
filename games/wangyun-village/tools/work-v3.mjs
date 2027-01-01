// 逐站檢查工作工具及伸手距離。只使用正式相機、角色與材質，直接存 WebGL 畫布。
import { open, serve, stage } from './browser.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';

const frames = [
  0.05,
  1.3,
  2.5,
  3.25,
  10.85,
  13.4,
  15.7,
  17.4,
  22.5,
  ["innkeeper","village",6.5,[-1,1,2.3]],
  ["achui","village",7,[-0.4,1.3,-2]],
  ["smith","village",7,[-1.6,1.2,-1.25]],
  ["peddler","village",8,[-1,1.15,-2]],
  ["chess","village",8,[1.2,1,-1.7]],
  ["girl","village",8,[1.8,1.3,0.2]],
  ["farmer","village",8,[1.7,1,0.5]],
  ["water","village",8,[-1.6,0.8,0.72]],
  ["scholar","village",11,[0.1,1.1,2.2]],
  ["farmer","village",14,[1.9,1.1,0.6]],
  ["innkeeper","inn1",8,[1.4,1.43,1.65]],
  ["girl","clinic",12,[-1.3,1.35,-1.6]],
  ["wang","wang",12,[-1.6,1.5,0.3]],
  ["wang","wang",15,[-0.45,1.1,-2]],
  ["zaopo","mason",12,[-1.9,1.48,0.46]],
  ["shitou","mason",12,[-0.64,1,-1.71]],
  ["fubo","village",6.8,[-1.75,1.24,-1.44]],
  ["doctor","clinic",12,[0.65,1.48,2]],
  ["zaopo","mason",8.9,[1.93,1,0.25]],
  ["smith","smithy",13,[1.6,1.3,0.62]]
];
const out = process.argv[2] ?? 'shots/work-v3';
mkdirSync(out, { recursive:true });
const server = await serve(), browser = await open({width:640,height:360});
try {
  const {ev} = await stage(browser.page, server.url, 'mid');
  await ev(async () => {
    const w = window.__wy;
    await w.dir.ensure(Object.keys(w.game.data.npcs));
    w.ui.title(false);
    w.game.shot('title');
    w.dir.showHero = false;
    w.game.core.state.pos = [0, 0];
    w.gfx.renderer.domElement.style.display = 'block';
  });
  const indices = process.argv[3] ? process.argv[3].split(',').map(Number) : [...frames.keys()];
  for (const i of indices) {
    const image = await ev(entry => {
      const w = window.__wy, {dir, gfx} = w;
      const pos = (x,y,z) => gfx.camera.position.clone().set(x,y,z);
      const draw = !Array.isArray(entry);
      const [id, zone, hour, eye] = draw
        ? ['water', 'village', (340 + (7.591587 + entry) * .3) / 60, [-1.85,1,-.38]]
        : entry;
      if (dir.view.id !== zone) dir.enter(zone);
      dir.hourOverride = hour;
      dir.rig.mode = 'shot';
      w.step(1/30, 4, false);
      const n = dir.npcs.get(id);
      if (!n?.seen || !n.h.body.root.visible) throw Error('找不到 ' + id + ' ' + hour);
      const {z,x} = n, y = n.h.body.root.position.y, [dx,dy,dz] = eye;
      const f = z + (draw && entry < 11 ? -.42 : draw && entry > 15 && entry < 19 ? .28 : 0);
      dir.rig.shot = { eye:pos(x+dx,y+dy,f+dz), look:pos(x,y+.83,f), fov:48, dur:10, t:0 };
      dir.rig.cut();
      w.step(1/30, 12, true);
      return gfx.renderer.domElement.toDataURL('image/png').split(',')[1];
    }, frames[i]);
    writeFileSync(out+'/'+i+'.png', Buffer.from(image,'base64'));
    console.log(i, frames[i]);
  }
  if (browser.errors.length) throw Error(browser.errors.join('\n'));
} finally {
  await browser.browser.close();
  server.stop();
}
