// 同一局、同一條聲軌。軟體算圖比遊戲慢，讓 Web Audio 在每幀邊界等畫面。
// 執行 node tools/route-v3.mjs shots/walk [--dry]。--dry 僅驗證路線及聲音。
import { open, serve, stage } from './browser.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const dir = process.argv[2] || 'shots/walk', dry = process.argv.includes('--dry');
// --cart 從東口推車旁走到井邊，用偏側的正常跟隨鏡頭讓開主角背影。
const cart = process.argv.includes('--cart');
const fps = Number(process.env.FPS || 10), seconds = cart ? 35 : 83, sr = 32000;
mkdirSync(dir, {recursive:true});
const srv = await serve(), b = await open({width:768, height:432});
try {
  const h = await stage(b.page, srv.url, 'mid');
  await h.fresh();
  await h.goto('village','start');
  await h.put(cart ? 30.4 : 24,cart ? 2.6 : .25,-Math.PI/2,Math.PI/2);
  await h.step(180);
  await h.ev(({sr,seconds,cart})=>{
    const w=window.__wy,g=w.game;
    g.teach=()=>{};
    g.secs=0;
    g.core.state.clock=407.5-(cart?6*.3:0);
    const c=new OfflineAudioContext(2,sr*seconds,sr);
    Object.defineProperty(c,'state',{get:()=> 'running'});
    window.AudioContext=function(){return c};
    w.off=c;
    w.audio.unlock();
    const poll=g.input.poll.bind(g.input);
    g.input.poll=dt=>{
      poll(dt);
      const p=g.battle.player, a=w.goal;
      if (!a) return;
      const dx=a[0]-p.x,dz=a[1]-p.z,l=Math.hypot(dx,dz),r=g.dir.rig.moveYaw;
      const mag=Math.min(a[2],l*1.3)/Math.max(l,.01);
      g.input.run=true;
      g.input.mx=mag*(dx*Math.cos(r)-dz*Math.sin(r));
      g.input.my=-mag*(dx*Math.sin(r)+dz*Math.cos(r));
    };
  },{sr,seconds,cart});
  for(let i=0;i<fps*seconds;i++){
    const state=await h.ev(async ([i,fps,seconds,cart])=>{
      const w=window.__wy,g=w.game,p=g.battle.player,r=g.dir.rig,c=w.off,t=i/fps-(cart?6:0);
      const aim=(x,z,speed,yaw)=>{
        w.goal=[x,z,speed];
        const d=yaw-r.yaw;
        r.yaw+=Math.max(-1.9/fps,Math.min(1.9/fps,Math.atan2(Math.sin(d),Math.cos(d))*.25));
      };
      const water=g.dir.npcs.get('water');
      w.goal=null;
      if(t< -4.6) aim(25,2.52,1,2.14);
      else if(t< -3.3) aim(25,4.22,.7,1.56);
      else if(t< -1.7) aim(25,3.9,.55,-1.27);
      else if(t<0) aim(24,.25,1,1.57);
      else if(t<5.6) aim(1.65,.25,1,1.57);
      else if(t<27){
        const z=water.z;
        aim(1.95,z+.52,.45,Math.atan2(p.x-3.6,p.z-z)+(cart ? .64 : 0));
        r.wantDist=Math.max(cart?3.35:2.6,4.4-(t-5.6));
        if(cart) r.pitch=.34;
      }
      else if(t<30) aim(3.5,4.4,.76,-1.7);
      else if(t<33) aim(.55,.4,.85,.45);
      else if(t<36) aim(1.6,-4.8,.72,-1.55);
      else if(t<38) aim(.2,-2.9,.7,-2.45);
      else if(t<42) aim(-12,-3.35,1,1.57);
      else if(t<43) aim(-12,-4.3,.42,0);
      if(i===43*fps) g.input.press('interact');
      if(t>=44 && t<48) aim(0,2.5,.4,Math.PI);
      if(t>=48 && t<51) aim(-.75,-1.65,.58,0);
      if(t>=51 && t<54) aim(-4.4,-1.95,.6,.5);
      if(i===54*fps) g.input.press('interact');
      if([62,65,69].includes(t)) g.input.press('interact');
      if(t===73) g.endTalk();
      if(t>=73 && t<75) aim(-.75,-1.6,.73,-1.5);
      if(t>=75 && t<78) aim(0,4,.7,Math.PI);
      if(t===78) g.input.press('interact');
      if(t>=79) aim(-7,0,.51,-2.4);
      const steps=Math.ceil(30/fps);
      w.step(1/fps/steps,steps,false);
      const next=i+1<fps*seconds?c.suspend((i+1)/fps):null;
      if(!i) w.result=c.startRendering(); else await c.resume();
      await (next || w.result);
      return [g.core.state.zone,g.mode,p.x.toFixed(2),p.z.toFixed(2),g.target?.id,g.talkNpc,water?.z?.toFixed(1)];
    },[i,fps,seconds,cart]);
    if(!(i%fps)) console.log(i/fps,state.join(' '));
    if(state[1]==='fade') await b.page.waitForFunction(()=>window.__wy.game.mode!=='fade');
    if(!dry) {
      await h.ev(()=>window.__wy.step(1/30,0,true));
      writeFileSync(dir+'/'+String(i).padStart(5,'0')+'.jpg',await b.page.screenshot({type:'jpeg',quality:94}));
    }
    if(cart && i===16*fps) assert.equal(state[4],'water');
    if(i===46*fps) assert.equal(state[0],'inn1');
    if(i===56*fps) assert.equal(state[5],'innkeeper');
    if(i===81*fps) assert.equal(state[0],'village');
  }
  const bytes=await h.ev(async()=>{
    const a=await window.__wy.result, l=a.getChannelData(0),r=a.getChannelData(1),pcm=new Int16Array(a.length*2);
    for(let i=0;i<a.length;i++){pcm[2*i]=Math.max(-1,Math.min(1,l[i]))*32767;pcm[2*i+1]=Math.max(-1,Math.min(1,r[i]))*32767;}
    return await new Promise(ok=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.readAsDataURL(new Blob([pcm]));});
  });
  writeFileSync(dir+'/mix.pcm',Buffer.from(bytes,'base64'));
  assert.deepEqual(b.errors,[]);
  if(!dry) execFileSync('ffmpeg',['-y','-loglevel','error','-framerate',String(fps),'-i',dir+'/%05d.jpg','-f','s16le','-ar',String(sr),'-ac','2','-i',dir+'/mix.pcm','-c:v','libx264','-crf','21','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart',dir+'/walk.mp4']);
} finally {await b.browser.close();srv.stop();}
