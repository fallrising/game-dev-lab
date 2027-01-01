// 特效：水墨劍光、墨點與火星、塵土、地面預警、四種劍意、投射物與場地。全部走幾個實例化網格，不逐粒子建物件。
import * as THREE from 'three';
import type { Hazard, Projectile } from '../sim/battle.ts';
import type { HitShape } from '../data/schema.ts';
import { heldGeo } from './held.ts';
import { FOG, lin, NOISE, U, WIND } from './shared.ts';
import type { Lamp } from './arch.ts';
import type { Body } from './body.ts';
import { Ghosts } from './ghost.ts';

type C3 = readonly [number, number, number];
const N = 900;
/** 粒子：廣告牌，種類決定圖樣（0 墨點 1 火星 2 塵霧 3 火焰 4 水珠 5 光點 6 葉片 7 電屑 8 刀痕）。 */
class Particles {
  mesh: THREE.Mesh; private g = new THREE.InstancedBufferGeometry(); private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private p = new Float32Array(N * 3); private v = new Float32Array(N * 3); private life = new Float32Array(N); private max = new Float32Array(N); private sz = new Float32Array(N); private grow = new Float32Array(N); private grav = new Float32Array(N); private drag = new Float32Array(N); private kind = new Float32Array(N); private i = 0; private rot = new Float32Array(N);
  constructor() {
    const q = new THREE.PlaneGeometry(1, 1); this.g.index = q.index; this.g.setAttribute('position', q.attributes.position!); this.g.setAttribute('uv', q.attributes.uv!); const mk = (n: number) => { const x = new THREE.InstancedBufferAttribute(new Float32Array(N * n), n); x.setUsage(THREE.DynamicDrawUsage); return x; }; this.g.setAttribute('aP', (this.a = mk(4))); this.g.setAttribute('aC', (this.b = mk(4))); this.g.setAttribute('aK', (this.c = mk(4))); this.g.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, uniforms: U as never, vertexShader: `attribute vec4 aP,aC,aK; varying vec2 vU; varying vec4 vC,vK; varying vec3 vW; void main(){ vU=uv*2.-1.; vC=aC; vK=aK; vec3 f=(viewMatrix*vec4(aP.xyz,1.)).xyz; float c=cos(aK.y),s=sin(aK.y); vec2 q=position.xy; if(aK.x>.5&&aK.x<1.5||aK.x>6.5) q.x*=.22; if(aK.x>2.5&&aK.x<3.5){ c=1.; s=0.; q=vec2(q.x*1.12,q.y*1.55+.70); } if(aK.x>5.5&&aK.x<6.5) vC.a*=smoothstep(1.1,2.8,-f.z); if(aK.x>1.5&&aK.x<2.5) vC.a*=smoothstep(1.2+aP.w*.3,3.6+aP.w*.3,-f.z); /* 塵霧貼近鏡頭就淡掉，不然疊幾片就把畫面糊成一塊灰 */ f.xy+=mat2(c,s,-s,c)*q*aP.w; vW=aP.xyz; gl_Position=projectionMatrix*vec4(f,1.); if(aK.x>1.5&&aK.x<3.5){ float z_=min(f.z+(aK.x>2.5? .30 : .12+aP.w*.25),-.2); gl_Position.z=(projectionMatrix[2][2]*z_+projectionMatrix[3][2])/(-z_)*gl_Position.w; } /* 火與塵的深度往鏡頭挪一點，斜坡才不會把底邊切成一條直線 */ }`,
      fragmentShader: `varying vec2 vU; varying vec4 vC,vK; varying vec3 vW; uniform float uLamp; ${NOISE} ${FOG} void main(){ float r=length(vU),k=vK.x,t=vK.z,a; vec3 c=vC.rgb; float add=0.; float n=vn(vU*3.+vK.w*17.);
if(k<.5){ a=smoothstep(.95,.55,r+(n-.5)*.7); } else if(k<1.5){ a=smoothstep(1.,.2,abs(vU.x))*smoothstep(1.,.0,abs(vU.y)); add=1.; c*=3.2*(1.-t*.6); } else if(k<2.5){ a=smoothstep(1.,.1,r)*(.35+.65*fbm3(vU*1.6+vK.w*9.+t*.6)); a*=.55; c*=mix(1.,.26,uLamp); /* 塵與霧不自己發光，夜裡跟著暗 */ } else if(k<3.5){ float h=vU.y*.5+.5; float f=fbm3(vec2(vU.x*2.2,vU.y*1.5-t*4.2)+vK.w*13.),g=vn(vec2(vU.x*5.,vU.y*3.4-t*7.)+vK.w*31.); float w=mix(.92,.12,pow(smoothstep(0.,1.,h),.72))*sqrt(smoothstep(-.03,.17+.10*g,h)); /* 底是圓的，往上收 */ float d=abs(vU.x+(f-.5)*h*1.6)/max(w,.02); float b=(1.-d)*(1.12-h*.72)+(g-.5)*(.35+h*.9)-t*.38-smoothstep(.62,1.,h)*.5; a=smoothstep(.02,.34,b)*smoothstep(-.02,.10,h+(g-.5)*.10); c=mix(vec3(1.1,.11,.02),vec3(2.3,.62,.09),smoothstep(.12,.50,b)); c=mix(c,vec3(3.,1.75,.52),smoothstep(.55,.95,b)); add=.94; a*=smoothstep(.98,.7,abs(vU.x)); } else if(k<4.5){ a=smoothstep(1.,.7,r)*(.35+.65*smoothstep(.3,.95,r)); add=.4; } else if(k<5.5){ a=pow(max(0.,1.-r),2.2); add=1.; c*=2.; } else if(k<6.5){ a=step(abs(vU.y),.42*(1.-vU.x*vU.x)); } else if(k<7.5){ a=smoothstep(1.,.0,abs(vU.x))*smoothstep(1.,.3,abs(vU.y)); add=1.; c*=4.; }
else { /* 一道兩頭尖的弧：外緣是墨、中間透亮，越到後面越細 */ float y=vU.y,w=(1.-y*y)*(1.-t*.75),d=abs(vU.x+(y*y-.5)*.55)/max(w*.62,.02); a=smoothstep(1.,.80,d)*(1.-t*t); float co=smoothstep(.62,.16,d); c=mix(vec3(.012,.018,.018),c*(1.+2.6*co),smoothstep(.92,.60,d)); add=co*.55; }
a*=vC.a; if(a<.004) discard; c=k<3.5&&k>2.5||add>.5? c : applyMist(c,vW); gl_FragColor=vec4(c*a,a*(1.-add)); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  clear() { this.life.fill(0); }
  emit(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, c: C3, al = 1, grav = 0, drag = 1, grow = 0, rot = Math.random() * 6.28) { const i = this.i; this.i = (i + 1) % N; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.life[i] = this.max[i] = life; this.sz[i] = size; this.grav[i] = grav; this.drag[i] = drag; this.grow[i] = grow; this.kind[i] = kind; this.rot[i] = rot; (this.b.array as Float32Array).set([c[0], c[1], c[2], al], i * 4); (this.c.array as Float32Array)[i * 4 + 3] = Math.random(); }
  update(dt: number) {
    const A = this.a.array as Float32Array, B = this.b.array as Float32Array, K = this.c.array as Float32Array; let top = 0; for (let i = 0; i < N; i++) { if (this.life[i]! <= 0) { A[i * 4 + 3] = 0; continue; } this.life[i]! -= dt; const t = 1 - Math.max(0, this.life[i]!) / this.max[i]!, d = Math.exp(-this.drag[i]! * dt); for (let k = 0; k < 3; k++) { this.v[i * 3 + k]! *= d; this.p[i * 3 + k]! += this.v[i * 3 + k]! * dt; } this.v[i * 3 + 1]! -= this.grav[i]! * dt; const fade = Math.min(1, t * 9) * (1 - t * t); const k = this.kind[i]!; A[i * 4] = this.p[i * 3]!; A[i * 4 + 1] = this.p[i * 3 + 1]!; A[i * 4 + 2] = this.p[i * 3 + 2]!; A[i * 4 + 3] = this.sz[i]! * (1 + this.grow[i]! * t) * Math.sqrt(Math.max(0, fade)); K[i * 4] = k; K[i * 4 + 1] = k === 1 || k >= 7 ? this.rot[i]! : this.rot[i]! + t * 1.2; K[i * 4 + 2] = t; top = i + 1; if (this.life[i]! <= 0) A[i * 4 + 3] = 0; }
    void B; this.g.instanceCount = top; this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
  }
}
/** 劍光：取劍身兩端的軌跡做成帶子，乾筆飛白。 */
const vc = new THREE.Vector3(), vo = new THREE.Vector3();
/** 單位向量的球面內插，u 可以超出 0..1；幾乎同向或反向時退回直線。 */
function slerp(a: THREE.Vector3, b: THREE.Vector3, u: number, out: THREE.Vector3) { const w = Math.acos(Math.max(-1, Math.min(1, a.dot(b)))); if (w < 0.02 || w > 3.0) return out.copy(a).lerp(b, Math.max(-0.5, Math.min(1.5, u))).normalize(); const q = Math.sin(w), x = Math.sin((1 - u) * w) / q, y = Math.sin(u * w) / q, ax = a.x, ay = a.y, az = a.z; return out.set(ax * x + b.x * y, ay * x + b.y * y, az * x + b.z * y); }
class Trail {
  // 劍尖掄到身後時也是最新的樣本。只看時間會把收劍畫得比出手還亮，另量與攻擊方向的投影。
  private axis = { value: new THREE.Vector3(0, 0, 2) };
  private life = 0.23;
  mesh: THREE.Mesh; private n = 26; private A: THREE.Vector3[] = []; private B: THREE.Vector3[] = []; private C: THREE.Vector3[] = []; private T: number[] = []; private g = new THREE.BufferGeometry(); private pos: Float32Array; private uv: Float32Array; col = { value: new THREE.Vector4(1, 1, 1, 1) };
  constructor() { const n = this.n * 3; this.pos = new Float32Array(n * 6); this.uv = new Float32Array(n * 4); const side = new Float32Array(n * 2).map((_, i) => i & 1); this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('side', new THREE.BufferAttribute(side, 1)); const id: number[] = []; for (let i = 0; i + 1 < n; i++) id.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); this.g.setIndex(id);
    this.mesh = new THREE.Mesh(this.g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uC: this.col, uAxis: this.axis }, vertexShader: 'attribute float side; uniform vec3 uAxis; varying vec3 v; varying float vD,vFront; void main(){ vFront=dot(uAxis,vec3(position.xz,1.)); v=vec3(uv,side); vec4 m=modelViewMatrix*vec4(position,1.); vD=-m.z; gl_Position=projectionMatrix*m; }', fragmentShader: `varying vec3 v; varying float vD,vFront; uniform vec4 uC; ${NOISE} void main(){
  // x 新舊、y 沿弧位置（1＝劍身所在）、z 由內而外；筆鋒在外緣，內側是順著弧走的飛白
  float age=v.x, l=v.y, e=v.z; float hair=vn(vec2(l*2.6,e*30.))*.6+vn(vec2(l*7.+3.,e*64.))*.4, tp=smoothstep(0.,.42,l)*smoothstep(1.02,.93,l), w=mix(.14,1.,tp)*(1.-age*.4);
  float in_=smoothstep(1.-w,1.-w*.35,e), core=smoothstep(.90,.975,e)*smoothstep(1.,.985,e)*tp, body=in_*smoothstep(.16+age*.46,.56+age*.34,hair+e*.24)*.86;
  float rag=(hair-.5)*.34+(1.-e)*.10, ends=smoothstep(.0,.30,l-rag*.6)*smoothstep(1.,.80,l+rag); /* 首尾都要散成筆鋒，不能齊齊切斷 */ float front=smoothstep(.05,1.85,vFront);
  float a=max(core,body)*ends*(1.-smoothstep(.45,1.,age))*uC.a*smoothstep(.7,2.2,vD)*front; if(a<.004) discard; vec3 c=mix(uC.rgb*.62,uC.rgb*1.7+.2,core); gl_FragColor=vec4(c*a,a*(.72-.5*core)); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 21; }
  wipe() { this.A.length = this.B.length = this.C.length = this.T.length = 0; this.mesh.visible = false; }
  /** 以肩心為軸在兩次取樣之間走球面弧，低幀率時仍是圓順的弧，不會折成三角片。 */
  push(base: THREE.Vector3, tip: THREE.Vector3, piv: THREE.Vector3, t: number, live: boolean, face?: number) {
    if (face !== undefined) {
      const fx = Math.sin(face), fz = Math.cos(face);
      this.axis.value.set(fx, fz, -fx * piv.x - fz * piv.z);
      this.life = 0.14;
    } else {
      this.axis.value.set(0, 0, 2);
      this.life = 0.23;
    }
    if (live) { const l = this.B[this.B.length - 1]; if (!l || l.distanceToSquared(tip) > 4e-4) { this.A.push(base.clone().lerp(tip, 0.30)); this.B.push(tip.clone().lerp(base, -0.12)); this.C.push(piv.clone()); this.T.push(t); } } while (this.T.length && (t - this.T[0]! > this.life || this.T.length > this.n)) { this.A.shift(); this.B.shift(); this.C.shift(); this.T.shift(); } this.build(t); }
  /** 以持劍肩為軸的球面樣條（Barry–Goldman，向心參數）：每段都是弧，段與段之間方向連續，低幀率也不出折角。 */
  private arc(P: THREE.Vector3[], i: number, u: number, o: number) {
    const m = P.length, k = Math.min(m - 1, i + 1), id = [Math.max(0, i - 1), i, k, Math.min(m - 1, i + 2)], D = this.D; let la = 0, lb = 0;
    for (let q = 0; q < 4; q++) { const v = D[q]!.copy(P[id[q]!]!).sub(this.C[id[q]!]!), l = v.length() || 1; v.divideScalar(l); if (q === 1) la = l; else if (q === 2) lb = l; }
    const w = (a: THREE.Vector3, b: THREE.Vector3) => Math.sqrt(Math.max(1e-3, Math.acos(Math.max(-1, Math.min(1, a.dot(b)))))), d0 = w(D[0]!, D[1]!), d1 = w(D[1]!, D[2]!), d2 = w(D[2]!, D[3]!), t = u * d1;
    const A2 = slerp(D[1]!, D[2]!, u, this.E[1]!), first = id[0] === i, last = id[3] === k;
    const B1 = first ? A2 : slerp(slerp(D[0]!, D[1]!, (t + d0) / d0, this.E[0]!), A2, (t + d0) / (d0 + d1), this.E[3]!), B2 = last ? A2 : slerp(A2, slerp(D[2]!, D[3]!, (t - d1) / d2, this.E[2]!), t / (d1 + d2), this.E[4]!);
    slerp(B1, B2, u, vo).multiplyScalar(la + (lb - la) * u).add(vc.copy(this.C[i]!).lerp(this.C[k]!, u)); this.pos[o] = vo.x; this.pos[o + 1] = vo.y; this.pos[o + 2] = vo.z;
  }
  private D = [0, 1, 2, 3].map(() => new THREE.Vector3()); private E = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
  private build(t: number) { const m = this.T.length, n = this.n * 3; if (m < 2) { this.mesh.visible = false; return; } this.mesh.visible = true;
    for (let j = 0; j < n; j++) { const x = Math.min(m - 1.0001, j / (n - 1) * (m - 1)), i = Math.floor(x), u = x - i, y = j / (n - 1), age = Math.min(1, (t - (this.T[i]! * (1 - u) + this.T[Math.min(m - 1, i + 1)]! * u)) / this.life); this.arc(this.A, i, u, j * 6); this.arc(this.B, i, u, j * 6 + 3); this.uv[j * 4] = this.uv[j * 4 + 2] = age; this.uv[j * 4 + 1] = this.uv[j * 4 + 3] = y; } this.g.attributes.position!.needsUpdate = this.g.attributes.uv!.needsUpdate = true; }
}
/** 地面貼花：預警扇形／直線／圓、火域、水紋、落雷焦痕。貼著地形起伏。 */
const DECAL_FS = `varying vec2 v; varying vec3 vW; varying float vCut; uniform vec4 uS; uniform vec4 uC; uniform float uK,uM,uLamp; ${NOISE} ${FOG}
void main(){ vec2 p=v; float r=length(p),a=0.,ol=0.; vec3 c=uC.rgb; float n=fbm3(vW.xz*3.1),add=0.;
if(uM<.5){ float an=abs(atan(p.x,p.y)); float in_=smoothstep(uS.y+.02,uS.y-.03,an)*smoothstep(1.,.985,r); float front=smoothstep(.06,.0,abs(r-uK))*in_; float rim=in_*(smoothstep(.93,.985,r)+smoothstep(uS.y-.07,uS.y-.02,an)); float dry=fbm3(vec2(an*2.4,r*15.)+vW.xz*.12)*.75+fbm3(vec2(an*5.,r*2.2))*.25; ol=in_*max(smoothstep(.945,.965,r),smoothstep(uS.y-.045,uS.y-.03,an)*smoothstep(.12,.3,r))*(.55+.6*dry); a=in_*(.05+.40*step(r,uK)*smoothstep(.34,.66,dry))+rim*.42*(.45+dry)+front*.72; }
else if(uM<1.5){ float fi=fbm3(vec2(p.x*24.,p.y*2.6)+vW.xz*.35), e=1.-abs(p.x)-(n-.5)*.22-(fi-.5)*.16; float in_=smoothstep(0.,.22,e)*smoothstep(0.,.10,p.y)*smoothstep(1.,.90,p.y+(n-.5)*.05+(fi-.5)*.10); float dry=fbm3(vec2(p.x*7.,p.y*1.6-uK*.6)+vW.xz*.2)*.62+fi*.38; float rim=smoothstep(.26,.10,e)*in_; ol=in_*smoothstep(.17,.13,e)*(.5+.7*dry); a=in_*(.05+.42*step(p.y,uK)*smoothstep(.36,.66,dry))+rim*.42*(.5+dry)+in_*smoothstep(.07,.0,abs(p.y-uK))*.75; }
else if(uM<2.5){ float in_=smoothstep(1.,.985,r); ol=in_*smoothstep(.955,.97,r)*(.6+.6*n); a=in_*(.10+.30*step(r,uK))*(.6+.6*n)+smoothstep(.93,.985,r)*in_*.55+smoothstep(.06,.0,abs(r-uK))*in_*.7; }
/* 淺地上只畫淺色看不清：白天外緣加一道墨，夜裡提示壓暗，不當成燈 */
if(uM<2.5){ ol=clamp(ol,0.,1.)*(1.-uLamp); vec3 nc=c.r>c.g*2.? c*.8 : vec3(.62,.36,.13); c=mix(mix(c*(c.r>c.g*2.?.72:1.45),nc,uLamp),vec3(.010,.012,.016),ol); a=max(a*mix(1.3,1.1,uLamp),ol*1.9); }
else if(uM<3.5){ float f=fbm3(vW.xz*2.4+vec2(0.,-uTime*.7)),g=fbm3(vW.xz*5.5+uTime*.5); float in_=smoothstep(1.02,.62,r+(f-.5)*.5); a=in_*(.35+.65*smoothstep(.35,.75,g)); c=mix(vec3(.05,.015,.008),vec3(3.2,.85,.14),smoothstep(.40,.78,g*.6+f*.4)*in_); add=.55; a*=uC.a; }
else if(uM<4.5){ float w=sin((r-uK)*42.)*exp(-abs(r-uK)*9.); a=smoothstep(1.,.86,r)*max(0.,w)*uC.a; add=.7; c*=1.6; }
else if(uM<5.5){ float cr=smoothstep(.10,.0,abs(vn(vec2(atan(p.x,p.y)*3.2,r*1.5)+3.)-.5))*smoothstep(1.,.1,r); a=(smoothstep(.75,.0,r)*.75+cr*.6)*uC.a; c=mix(vec3(.02),c*2.4,cr*uK); add=uK*.6; }
else if(uM<6.5){ float in_=smoothstep(1.,.2,r); a=in_*uC.a; }
else { /* 風痕：貼地掃過去的一筆飛白，兩緣是墨、中間是風色；uK 是筆鋒走到哪裡，uS.x 是從起筆那頭乾掉多少 */ float l=p.y*.5+.5,hair=vn(vec2(p.x*9.+uS.y,l*2.3))*.55+vn(vec2(p.x*27.+uS.y,l*4.7))*.45,w=1.-abs(p.x)-(1.-smoothstep(0.,.22,l))*.62-(1.-smoothstep(0.,.12,uK-l))*.45;
  float sh=smoothstep(.0,.16,w-(hair-.5)*.55)*step(l,uK),gone=smoothstep(0.,.14,l+(hair-.5)*.12-uS.x),dry=smoothstep(.40+uS.x*.22,.60+uS.x*.24,hair+w*.12+(l-.5)*.10); a=sh*gone*(.05+.80*dry)*uC.a;
  float ink=max(smoothstep(.46,.10,w-(hair-.5)*.3),smoothstep(.56,.70,vn(vec2(p.x*19.+uS.y*2.,l*2.9)))*.8); c=mix(c*mix(1.05,.45,uLamp),vec3(.018,.026,.026),ink*.86); }
a*=(uM<2.5? uC.a : 1.)*(1.-smoothstep(.05,.9,vCut+(n-.5)*.5*step(.01,vCut))); if(a<.004) discard; if(add<.1) c=applyMist(c,vW); gl_FragColor=vec4(c*a,a*(1.-add)); }`;
interface Decal { m: THREE.Mesh; u: Record<string, { value: unknown }>; t: number; dur: number; kind: number; key?: string; f?: (d: Decal, k: number) => void }
/**
 * 把預警圖案貼到地面。從出招者腳下的格子往外鋪：橋邊、崖邊、陡壁就停（停在哪裡都淡出，aCut，不留一格一格的鋸齒），不垂進水裡也不爬上山壁；
 * 台階上改鋪成一片貼著階緣的斜面，圖案才不會一級一級錯開；可以走的長坡照鋪。
 */
export const wrapGeo = (cx: number, cz: number, rot: number, hw: number, z0: number, z1: number, ground: (x: number, z: number) => number, n = 12) => {
  const m = n + 1, N = m * m, pos = new Float32Array(N * 3), uv = new Float32Array(N * 2), Y = new Float64Array(N), s = Math.sin(rot), c = Math.cos(rot), cu = 2 * hw / n, cv = (z1 - z0) / n, lim = 0.25 + Math.max(cu, cv) * 1.5;
  for (let j = 0, a = 0; j < m; j++) for (let i = 0; i < m; i++, a++) { const u = i / n * 2 - 1, v = j / n, lx = u * hw, lz = z0 + (z1 - z0) * v, x = cx + lx * c + lz * s, z = cz - lx * s + lz * c; pos[a * 3] = x; pos[a * 3 + 2] = z; Y[a] = ground(x, z) + 0.035; uv[a * 2] = u; uv[a * 2 + 1] = v; }
  /** 沿 u 或 v 方向這一段的坡度；超出範圍回傳 0。 */
  const slope = (i: number, j: number, u: boolean) => { if (i < 0 || j < 0 || i > (u ? n - 1 : n) || j > (u ? n : n - 1)) return 0; const a = j * m + i; return u ? Math.abs(Y[a]! - Y[a + 1]!) / cu : Math.abs(Y[a]! - Y[a + m]!) / cv; };
  const near = (i: number, j: number, u: boolean, k: number) => (u ? slope(i + k, j, u) : slope(i, j + k, u));
  const riser = (i: number, j: number, u: boolean) => { if (slope(i, j, u) <= 0.5) return false; const flat = 0.28 + 0.01 / (u ? cu : cv); return (near(i, j, u, 1) < flat || near(i, j, u, 2) < flat) && (near(i, j, u, -1) < flat || near(i, j, u, -2) < flat); };
  const wall = (i: number, j: number, u: boolean) => slope(i, j, u) > 1.05 && (near(i, j, u, 1) > 1.05 || near(i, j, u, -1) > 1.05);
  const open = (i: number, j: number) => { const a = j * m + i, p = Y[a]!, q = Y[a + 1]!, r = Y[a + m]!, t = Y[a + m + 1]!; return Math.max(p, q, r, t) - Math.min(p, q, r, t) < lim && !wall(i, j, true) && !wall(i, j + 1, true) && !wall(i, j, false) && !wall(i + 1, j, false); };
  const on = new Uint8Array(n * n), id: number[] = [], todo = [Math.min(n - 1, Math.max(0, Math.floor(-z0 / (z1 - z0) * n))) * n + (n >> 1)]; let steps = false;
  while (todo.length) { const k = todo.pop()!; if (on[k]) continue; const i = k % n, j = (k - i) / n; if (!open(i, j)) continue; on[k] = 1; const a = j * m + i; steps ||= riser(i, j, true) || riser(i, j, false); id.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); if (i + 1 < n) todo.push(k + 1); if (i > 0) todo.push(k - 1); if (j + 1 < n) todo.push(k + n); if (j > 0) todo.push(k - n); }
  if (steps) { // 先把高度抹平成坡（取鄰域平均，用前綴和一次掃完），再整片抬到不低於任何一級階緣
    const use = new Uint8Array(N), w = m + 1, S = new Float64Array(w * w), C = new Int32Array(w * w), flat = new Float64Array(N), ru = Math.max(1, Math.round(0.5 / cu)), rv = Math.max(1, Math.round(0.5 / cv)); for (const a of id) use[a] = 1;
    for (let j = 0, a = 0; j < m; j++) for (let i = 0; i < m; i++, a++) { const k = (j + 1) * w + i + 1; S[k] = S[k - 1]! + S[k - w]! - S[k - w - 1]! + (use[a] ? Y[a]! : 0); C[k] = C[k - 1]! + C[k - w]! - C[k - w - 1]! + use[a]!; }
    let top = 0; for (let j = 0, a = 0; j < m; j++) for (let i = 0; i < m; i++, a++) { if (!use[a]) continue; const l = Math.max(0, i - ru), r = Math.min(m, i + ru + 1), u = Math.max(0, j - rv) * w, d = Math.min(m, j + rv + 1) * w; flat[a] = (S[d + r]! - S[d + l]! - S[u + r]! + S[u + l]!) / (C[d + r]! - C[d + l]! - C[u + r]! + C[u + l]!); top = Math.max(top, Y[a]! - flat[a]!); }
    /* 邊上取不到對稱的鄰格，抬升量會跳；整片用同一個值，圖案就是一片平順的坡 */ for (let a = 0; a < N; a++) if (use[a]) Y[a] = flat[a]! + Math.min(top, 0.22);
  }
  for (let a = 0; a < N; a++) pos[a * 3 + 1] = Y[a]!; const cut = new Float32Array(N); for (let k = 0; k < n * n; k++) if (!on[k]) { const a = k + Math.floor(k / n); cut[a] = cut[a + 1] = cut[a + m] = cut[a + m + 1] = 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aCut', new THREE.BufferAttribute(cut, 1)); g.setIndex(id); return g;
};
export const COLD_C: C3 = lin('#a9dbe6') as C3, INK: C3 = lin('#1a1c20') as C3, RED = lin('#c8432c') as C3, COLD = lin('#a9dbe6') as C3, GOLD = lin('#e6c878') as C3, SPARK = lin('#ffd9a0') as C3, WIND_C = lin('#b9dcc8') as C3, LEAF: C3[] = [WIND_C, lin('#8fbf9c') as C3, lin('#5f8f62') as C3, lin('#3c6a49') as C3];
/** 流光：六道風痕在身前合成劍鋒，跟著出招方向走。背後只留最後一小段。 */
class Rush {
  mesh: THREE.Mesh; d: Decal | null = null; live = false; len = 0; t = 9; private origin = new THREE.Vector3(); private u = { uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uP: { value: 0 }, uC: { value: new THREE.Vector4(...WIND_C, 1) } };
  constructor() {
    const B: [number, number, number][] = [[-0.34, 0.34, 0.060], [0.30, 0.62, 0.085], [-0.16, 0.98, 0.135], [0.24, 1.26, 0.075], [-0.38, 1.44, 0.050], [0.05, 0.18, 0.050]], n = 22, a: number[] = [], b: number[] = [], id: number[] = []; B.forEach((q, k) => { for (let i = 0; i <= n; i++) for (const s of [-1, 1]) { a.push(i / n, s, k); b.push(...q); } for (let i = 0; i < n; i++) { const o = (k * (n + 1) + i) * 2; id.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(b, 3)); g.setIndex(id);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, ...this.u } as never, vertexShader: `attribute vec3 aB; uniform vec3 uA,uB; uniform float uP,uTime; varying vec3 v; varying float vD; varying vec3 vW; void main(){ float l=position.x,k=position.z; vec3 d=uB-uA,t=normalize(d+vec3(1e-4,0.,0.)); vec3 s=normalize(vec3(t.z,0.,-t.x)); float spread=1.-smoothstep(.50,1.,l);
  vec3 p=mix(uA,uB,l)+vec3(0.,1.05,0.)+spread*(s*(aB.x*1.40+sin(l*7.+k*2.3)*.055)+vec3(0.,aB.y-1.05+sin(l*5.+k*1.7)*.04,0.));
  vec3 e=normalize(cross(t,normalize(cameraPosition-p))); float w=aB.z*pow(max(sin(3.1416*clamp(l*.97+.015,0.,1.)),0.),.7)*clamp(distance(cameraPosition,p)*.21,.22,1.25)*mix(.55,1.,l); p+=e*position.y*w; v=vec3(l,position.y,k); vW=p; vec4 m=viewMatrix*vec4(p,1.); vD=-m.z; gl_Position=projectionMatrix*m; }`,
      fragmentShader: `varying vec3 v; varying float vD; varying vec3 vW; uniform vec4 uC; uniform float uP,uLamp; ${NOISE} ${FOG} void main(){ float l=v.x,e=abs(v.y),hair=vn(vec2(l*4.5+v.z*9.,v.y*5.+v.z*3.))*.62+vn(vec2(l*10.+v.z*4.,v.y*13.+v.z))*.38, near=smoothstep(.8,2.4,vD);
  float head=smoothstep(.68,.95,l)*(1.-smoothstep(.965,1.,l)), core=1.-smoothstep(.04,.65,e);
  float body=(1.-smoothstep(.45,1.,e+(hair-.5)*.8))*smoothstep(.30,.60,hair+(1.-e)*.16)*smoothstep(0.,.4,l);
  float a=max(body*(.12+.53*smoothstep(.46,.85,l)),head*core)*uC.a*near*(1.-smoothstep(0.,1.,uP)); if(a<.004) discard;
  vec3 c=mix(vec3(.018,.028,.027),uC.rgb*mix(.9,.65,uLamp),1.-smoothstep(.30,.8,e+(hair-.5)*.5));
  c+=(uC.rgb+.34)*core*head*1.35; gl_FragColor=vec4(applyMist(c,vW)*a,a*(1.-.30*core*head)); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 19; this.mesh.visible = false;
  }
  start(x: number, y: number, z: number) { this.origin.set(x, y, z); this.u.uP.value = 0; this.len = 0; this.t = 0; this.live = true; this.mesh.visible = false; }
  to(x: number, y: number, z: number, fx: number, fz: number) {
    this.len = Math.hypot(x - this.origin.x, z - this.origin.z);
    const tail = Math.min(1.5, this.len);
    this.u.uA.value.set(x - fx * tail, y, z - fz * tail);
    this.u.uB.value.set(x + fx * 1.95, y, z + fz * 1.95);
    this.mesh.visible = true;
  }
  stop() { this.live = false; this.t = 9; this.d = null; this.mesh.visible = false; }
  update(dt: number) { if (this.live || !this.mesh.visible) return; this.t += dt; this.u.uP.value = Math.min(1, this.t / 0.18); if (this.t >= 0.18) this.mesh.visible = false; }
}
/**
 * 一種特效的網格倉：用完收回來再用，材質只造不丟。
 * three.js 在最後一份同款材質丟掉時，會連編好的著色器一起銷毀；每圈預警都新造、用完就丟，等於敵人每次出招都得當場重編一次。
 */
class Stock {
  private free: THREE.Mesh[] = [];
  constructor(private into: THREE.Group, private order: number, private make: () => THREE.ShaderMaterial) {}
  take(g: THREE.BufferGeometry) { let m = this.free.pop(); if (!m) { m = new THREE.Mesh(g, this.make()); m.frustumCulled = false; m.renderOrder = this.order; } m.geometry = g; this.into.add(m); return m; }
  back(m: THREE.Mesh) { m.removeFromParent(); m.geometry.dispose(); this.free.push(m); }
}
const uni = (m: THREE.Mesh) => (m.material as THREE.ShaderMaterial).uniforms;
export class Vfx {
  group = new THREE.Group(); ghosts = new Ghosts(); parts = new Particles(); trails = new Map<string, Trail>(); private idle: Trail[] = []; private decals: Decal[] = []; ground: (x: number, z: number) => number = () => 0; private bolts: { m: THREE.Mesh; t: number }[] = []; private veils: { m: THREE.Mesh; t: number; dur: number }[] = []; private proj = new Map<number, { o: THREE.Object3D; k: string; y: number }>(); private haz = new Map<number, { d: Decal; sw?: THREE.InstancedMesh; h: Hazard; flames: number; embers: number }>(); private held: THREE.Material; private tele = new Map<string, Decal>(); flashLight = new THREE.PointLight(0xffffff, 0, 14, 1.6); private fl = 0; private time = 0;
  constructor(held: THREE.Material) { this.held = held; this.group.add(this.parts.mesh, this.flashLight, this.ghosts.group, this.rush.mesh); }
  /** 換場景時全部收掉，連還飄著的塵土與還亮著的閃光也不帶過去。 */
  clear() {
    this.ghosts.clear(); this.rush.stop(); this.parts.clear(); this.fl = 0; this.lift(); for (const d of this.decals) this.kill(d); this.decals = []; for (const b of this.bolts) this.zaps.back(b.m); this.bolts = []; for (const b of this.veils) this.falls.back(b.m); this.veils = []; this.tele.clear();
    for (const p of this.proj.values()) p.o.removeFromParent(); this.proj.clear(); for (const h of this.haz.values()) h.sw?.removeFromParent(); this.haz.clear(); for (const t of this.trails.values()) { t.mesh.removeFromParent(); t.wipe(); this.idle.push(t); } this.trails.clear();
  }
  /** 載入畫面還蓋著時，把每種特效各放一份。著色器第一次畫到才編：留到出招那一刻，第一劍、第一次流光就會頓一下。新增特效時在這裡補一筆。 */
  warm(b: Body) {
    const { x, y, z } = b.root.position, at = (h: number) => new THREE.Vector3(x, y + h, z), P = { x, z, y: 1, vx: 0, vz: 1 }; this.bolt(x, z); this.veil(x, z, 1); this.gather(x, z, 0, 2); this.rush.to(x, y, z + 2, 0, 1); this.ghosts.snap(b, WIND_C, 1, 1); this.seal({ x: [x - 1, x + 1], z }, true, at(1), 1); for (const h of [0, 1]) this.trail('', at(h), at(h + 1), at(0.5), true, WIND_C, 1);
    this.projectiles([{ ...P, id: -1, vfx: 'arrow' }, { ...P, id: -2, vfx: 'mist_blade' }] as unknown as Projectile[], 0); this.hazards([{ x, z, id: -1, radius: 1, arm: 0, vfx: 'sword_rain' }] as unknown as Hazard[], 0);
  }
  trail(id: string, base: THREE.Vector3, tip: THREE.Vector3, piv: THREE.Vector3, live: boolean, c: C3, al: number, face?: number) { let t = this.trails.get(id); if (!t) { if (!live) return; t = this.idle.pop() ?? new Trail(); this.trails.set(id, t); this.group.add(t.mesh); } t.col.value.set(c[0], c[1], c[2], al); t.push(base, tip, piv, this.time, live, face); }
  light(x: number, y: number, z: number, c: string, i: number) { this.flashLight.position.set(x, y, z); this.flashLight.color.set(c); this.fl = i; }
  private flats = new Stock(this.group, 6, () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, uS: { value: new THREE.Vector4() }, uC: { value: new THREE.Vector4() }, uK: { value: 0 }, uM: { value: 0 } } as never, vertexShader: `attribute float aCut; varying float vCut; varying vec2 v; varying vec3 vW; uniform float uM; void main(){ vCut=aCut; v=uM<.5||uM>1.5? vec2(uv.x,uv.y*2.-1.) : uv; vW=position; vec4 p_=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p_; float z_=min(p_.z+.045,-.2); gl_Position.z=(projectionMatrix[2][2]*z_+projectionMatrix[3][2])/(-z_)*gl_Position.w; }`, fragmentShader: DECAL_FS }));
  private decal(kind: number, geo: THREE.BufferGeometry, c: C3, al: number, dur: number, s: [number, number, number, number] = [1, 1, 0, 0], f?: Decal['f']): Decal { const m = this.flats.take(geo), u = uni(m); (u.uS!.value as THREE.Vector4).set(...s); (u.uC!.value as THREE.Vector4).set(c[0], c[1], c[2], al); u.uK!.value = 0; u.uM!.value = kind; const d: Decal = { m, u, t: 0, dur, kind, f }; this.decals.push(d); return d; }
  // ---------- 流光：亮處在劍尖，風痕跟著腳步消散 ----------
  /** 起步：腳下一圈風、往身上捲的葉子，先告訴玩家這一下按到了。 */
  gather(x: number, z: number, face: number, len: number) {
    const y = this.ground(x, z); this.ring(x, z, 1.7, WIND_C, 0.22, 0.3); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + Math.random() * 0.4, r = 1.5 + Math.random() * 0.5; this.parts.emit(6, x + Math.cos(a) * r, y + 0.3 + Math.random() * 1.1, z + Math.sin(a) * r, -Math.cos(a) * 6 - Math.sin(a) * 4, 0.6, -Math.sin(a) * 6 + Math.cos(a) * 4, 0.24, 0.06 + Math.random() * 0.05, WIND_C, 0.52, 0, 2); }
    const S = this.rush; S.start(x, y, z);
    const d = this.decal(7, wrapGeo(x, z, face, 0.60, 0, len + 0.5, this.ground, 26), WIND_C, 0.36, 0.26, [0, Math.random() * 20, 0, 0]);
    d.f = q => {
      if (S.d === q && S.live) q.t = 0;
      if (S.d === q) q.u.uK!.value = Math.min(1, S.len / (len + 0.5));
      const s = q.u.uS!.value as THREE.Vector4;
      s.x = Math.max(0, S.len - 1.8) / (len + 0.5) + q.t / q.dur;
      (q.u.uC!.value as THREE.Vector4).w = 0.36 * (1 - q.t / q.dur);
    }; S.d = d;
  }
  /** 風痕跟隨實際位移，葉片從身前捲起，朝出招方向飛。 */
  dash(x: number, y: number, z: number, fx: number, fz: number) {
    const S = this.rush; if (!S.live) return;
    const l0 = S.len; S.to(x, y, z, fx, fz);
    const n = Math.min(9, Math.round((S.len - l0) * 5));
    for (let i = 0; i < n; i++) {
      const k = Math.random(), o = (Math.random() - 0.5) * 1.1, h = 0.15 + Math.random() * 1.5, speed = 2 + Math.random() * 4;
      this.parts.emit(6, x + fx * k + fz * o, y + h, z + fz * k - fx * o, fx * speed + fz * o * 2.4, 0.7 + Math.random() * 1.5, fz * speed - fx * o * 2.4, 0.20 + Math.random() * 0.16, 0.05 + Math.random() * 0.07, LEAF[Math.floor(Math.random() * 4)]!, 0.58, 1.7, 1.9);
    }
  }
  /** 到位：落腳的塵、一圈風，身前的劍光原地收掉。 */
  arrive(x: number, z: number, fx: number, fz: number) { const S = this.rush; if (!S.live) return; S.live = false; S.t = 0; const y = this.ground(x, z); this.ring(x + fx * 0.7, z + fz * 0.7, 1.55, WIND_C, 0.32, 0.48); this.dust(x + fx * 0.3, z + fz * 0.3, 7, 2.2, 0.5); this.light(x + fx * 1.5, y + 1.1, z + fz * 1.5, '#b9f2d6', 16); }
  /** 劍意掃過身上留下的刀痕：兩道交叉的弧，加上順著去向甩出去的碎屑。 */
  slash(x: number, y: number, z: number, nx: number, nz: number, c: C3, k = 1) { const r = 0.55 + Math.random() * 0.5; for (const [a, s] of [[r, 1], [r - 1.75, 0.72]] as const) this.parts.emit(8, x - nx * 0.25, y, z - nz * 0.25, nx * 0.5, 0, nz * 0.5, 0.34, 2.5 * s * k, c, 1, 0, 1, 0.12, a); this.sparks(x - nx * 0.2, y, z - nz * 0.2, 10, c, 6.5); }
  private rush = new Rush();
  private kill(d: Decal) { this.flats.back(d.m); }
  private disc(x: number, z: number, r: number, rot = 0) { return wrapGeo(x, z, rot, r, -r, r, this.ground, Math.min(28, Math.max(9, Math.ceil(r * 7)))); }
  /** 敵方出招預警：形狀與判定一致，墨圈隨前搖填滿；不可格擋者為朱色。 */
  telegraph(id: string, x: number, z: number, face: number, s: HitShape, startup: number, red: boolean, reach = 0) {
    this.stopTele(id); const c = red ? RED : lin('#e8dcc0') as C3, al = red ? 0.95 : 0.55, dur = startup / 60; let d: Decal | null = null;
    if (s.type === 'arc') d = this.decal(0, wrapGeo(x, z, face, s.reach + 0.3, -s.reach - 0.3, s.reach + 0.3, this.ground, 26), c, al, dur, [1, Math.min(3.15, s.arc * Math.PI / 360), 0, 0]); else if (s.type === 'line') d = this.decal(1, wrapGeo(x, z, face, s.width / 2 + 0.25, 0, Math.max(s.reach + 0.3, reach), this.ground, Math.min(32, Math.max(14, Math.ceil(s.reach * 4)))), c, al, dur); else if (s.type === 'circle' || s.type === 'zone') { const f = s.offset; d = this.decal(2, this.disc(x + Math.sin(face) * f, z + Math.cos(face) * f, s.radius + 0.2), c, al, dur); }
    if (d) { d.key = id; d.f = (q, k) => { q.u.uK!.value = Math.min(1, k * 1.02); (q.u.uC!.value as THREE.Vector4).w = al * Math.min(1, k * 6) * (0.75 + 0.25 * k); }; this.tele.set(id, d); }
  }
  moveTele(id: string, x: number, z: number, dx: number, dz: number) { void x; void z; void dx; void dz; void id; }
  stopTele(id: string) { const d = this.tele.get(id); if (d) { d.t = d.dur; this.tele.delete(id); } }
  ink(x: number, y: number, z: number, dx: number, dz: number, n: number, c: C3 = INK, sp = 3) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.random(); this.parts.emit(0, x, y, z, dx * sp * (0.4 + r) + Math.cos(a) * 1.3, 1.2 + Math.random() * 2.2, dz * sp * (0.4 + r) + Math.sin(a) * 1.3, 0.35 + r * 0.35, 0.05 + 0.16 * Math.random() ** 2, c, 0.9, 9, 1.6, 0.4); } }
  sparks(x: number, y: number, z: number, n: number, c: C3 = SPARK, sp = 5) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, e = Math.random() * 1.4 - 0.2; this.parts.emit(1, x, y, z, Math.cos(a) * sp * Math.random(), Math.sin(e) * sp * 0.8, Math.sin(a) * sp * Math.random(), 0.18 + Math.random() * 0.25, 0.14 + Math.random() * 0.2, c, 1, 8, 2.2); } this.parts.emit(5, x, y, z, 0, 0, 0, 0.12, 0.9, c, 0.8); }
  dust(x: number, z: number, n: number, sp = 1.4, size = 0.5, c: C3 = lin('#8f8672') as C3) { const y = this.ground(x, z); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = 0.4 + Math.random() * 0.6; this.parts.emit(2, x + Math.cos(a) * 0.15, y + 0.12, z + Math.sin(a) * 0.15, Math.cos(a) * sp * r, 0.35 + Math.random() * 0.5, Math.sin(a) * sp * r, 0.5 + Math.random() * 0.5, size * (0.6 + Math.random() * 0.6), c, 0.42, 0.2, 2.6, 1.5); } }
  mist(x: number, y: number, z: number, n: number, sp = 1, c: C3 = lin('#c9d6da') as C3) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.random(); this.parts.emit(2, x + Math.cos(a) * 0.3 * r, y + (Math.random() - 0.3) * 0.9, z + Math.sin(a) * 0.3 * r, Math.cos(a) * sp * r, 0.2 + Math.random() * 0.5, Math.sin(a) * sp * r, 0.7 + Math.random() * 0.7, 0.7 + Math.random() * 0.6, c, 0.6, -0.1, 1.8, 1.2); } }
  /** 收招方向的弧光（遠看也讀得到攻擊範圍）。 */
  ring(x: number, z: number, r: number, c: C3, dur = 0.7, al = 0.9) { const d = this.decal(4, this.disc(x, z, r), c, al, dur); d.f = (q, k) => { q.u.uK!.value = k * 0.95; (q.u.uC!.value as THREE.Vector4).w = al * (1 - k * k); }; }
  private zaps = new Stock(this.group, 22, () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 1 } }, vertexShader: 'varying float e,g; void main(){ e=uv.x; g=step(uv.y,0.); vec4 p=modelViewMatrix*vec4(position,1.); p.x+=uv.x*abs(uv.y)*max(1.,-p.z*.12); gl_Position=projectionMatrix*p; }', fragmentShader: 'varying float e,g; uniform float uA; void main(){ float k=1.-abs(e); gl_FragColor=vec4((g>.5? vec3(.26,.44,1.)*k*k*1.1 : mix(vec3(.7,.85,1.),vec3(1.),k)*smoothstep(0.,.5,k)*7.)*uA,1.); }' }));
  bolt(x: number, z: number) {
    // 主幹先粗折再細折，越近地越直；細亮心＋寬暈各一條帶子，旁枝向下岔開
    const y = this.ground(x, z), H = 17, R = () => Math.random() - 0.5, jag = (a: THREE.Vector3, b: THREE.Vector3, amp: number, lv: number): THREE.Vector3[] => { if (!lv) return [a]; const m = a.clone().lerp(b, 0.42 + Math.random() * 0.16); m.x += R() * amp; m.z += R() * amp; m.y += R() * amp * 0.25; return [...jag(a, m, amp * 0.55, lv - 1), ...jag(m, b, amp * 0.55, lv - 1)]; };
    const end = new THREE.Vector3(x, y, z), top = new THREE.Vector3(x + R() * 5, y + H, z + R() * 5), pts = [...jag(top, end, 3.4, 5), end], pos: number[] = [], uv: number[] = [], id: number[] = [];
    const add = (P: THREE.Vector3[], w: number) => { for (const W of [w, w * 8]) { const s = pos.length / 3; P.forEach((p, i) => { const q = W * (w < 0.03 ? 1 - i / P.length : 1); for (const e of [-1, 1]) { pos.push(p.x, p.y, p.z); uv.push(e, W > 0.13 ? -q : q); } if (i) { const a = s + i * 2; id.push(a - 2, a - 1, a, a - 1, a + 1, a); } }); } };
    add(pts, 0.05); for (let b = 0; b < 7; b++) { const s = 3 + Math.floor(Math.random() * 22), a = pts[s]!, L = 1.2 + Math.random() * 2.6, t = a.clone().add(new THREE.Vector3(R() * 2.2 * L, -L * (0.5 + Math.random() * 0.6), R() * 2.2 * L)); add([...jag(a, t, 0.9, 3), t], 0.018); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); const m = this.zaps.take(g); uni(m).uA!.value = 1; this.bolts.push({ m, t: 0 }); const d = this.decal(5, this.disc(x, z, 2.2), COLD, 0.95, 2.6); d.f = (q, k) => { q.u.uK!.value = Math.max(0, 1 - k * 5); (q.u.uC!.value as THREE.Vector4).w = 0.95 * (1 - k); }; this.light(x, y + 2, z, '#bcd8ff', 60); for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28; this.parts.emit(7, x, y + 0.2, z, Math.cos(a) * (2 + Math.random() * 6), 1 + Math.random() * 6, Math.sin(a) * (2 + Math.random() * 6), 0.2 + Math.random() * 0.35, 0.25 + Math.random() * 0.4, COLD, 1, 9, 1.5); } this.dust(x, z, 12, 3, 0.8);
  }
  private falls = new Stock(this.group, 19, () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uA: { value: 0 }, uTime: U.uTime }, vertexShader: 'varying vec2 v; varying vec3 n,q; void main(){ v=uv; vec4 p=viewMatrix*vec4(position,1.); q=normalize(-p.xyz); n=normalize(mat3(viewMatrix)*normal); gl_Position=projectionMatrix*p; }', fragmentShader: `varying vec2 v; varying vec3 n,q; uniform float uA,uTime; ${NOISE} void main(){ float a6=v.x*6.2832, sp=uTime*2.6; vec2 c=vec2(cos(a6+sp),sin(a6+sp)); float f=fbm3(c*1.5+vec2(v.y*1.7,uTime*.35)), g=fbm3(vec2(c.x*2.2+c.y*.8,c.y*2.2+v.y*6.));
  // 水幕是幾道斜繞而上的流，不是龜裂紋：主流向水平，粗細隨水勢，尾端飛散
  float st=v.y*3.4-v.x+sin(a6*2.+sp*.7)*.10+(f-.5)*.75, th=abs(fract(st)-.5)*2., br=smoothstep(.30,.62,g); float body=smoothstep(.30,.95,th)*.42*br, ln=smoothstep(.86,.98,th)*smoothstep(.42,.60,g), wash=.10+.14*f;
  float fc=abs(dot(normalize(n),q)), xs=sqrt(max(0.,1.-fc*fc)), sil=smoothstep(1.,.50+.5*(g-.5),xs), edge=(1.-fc)*sil, lim=smoothstep(0.,.10,v.y)*smoothstep(1.,.45,v.y+(g-.5)*.7)*sil*sil; float a=(ln*.72+body+wash+edge*.18)*lim*uA; vec3 col=mix(vec3(.13,.38,.46),vec3(.84,1.10,1.14),clamp(ln+body*.55+edge*.35,0.,1.)); gl_FragColor=vec4(col*a,a*.55); }` }));
  /** 聽溪：一圈流轉的水幕，罩住守勢。 */
  veil(x: number, z: number, dur: number) { const g = new THREE.CylinderGeometry(1.02, 1.3, 2.15, 40, 1, true); g.translate(x, 1.0, z); { const P = g.attributes.position!, g0 = this.ground(x, z); for (let i = 0; i < P.count; i++) { const v = g.attributes.uv!.getY(i); P.setY(i, P.getY(i) + this.ground(P.getX(i), P.getZ(i)) * (1 - v * 0.7) + g0 * v * 0.7); } } /* 裙邊順著坡 */ const m = this.falls.take(g); uni(m).uA!.value = 0; this.veils.push({ m, t: 0, dur }); }
  /** 封路的劍霧：一排垂直的劍意，近看才濃，貼著鏡頭時淡掉。 */
  private bars = new Stock(this.group, 19, () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uA: { value: 0 }, uTime: U.uTime, uH: { value: new THREE.Vector3() } }, vertexShader: 'varying vec2 v; varying vec3 w; varying float d; void main(){ v=uv; w=position; vec4 p=viewMatrix*vec4(position,1.); d=-p.z; gl_Position=projectionMatrix*p; }', fragmentShader: `varying vec2 v; varying vec3 w; varying float d; uniform float uA,uTime; uniform vec3 uH; ${NOISE} void main(){
  /* 每格一口倒插的劍影：劍身、劍格、劍柄、劍首，高低錯落，輪流亮起 */
  float x=w.x*1.55, i=floor(x), r=fract(sin(i*91.7)*4375.5), f=(fract(x)-.5+(r-.5)*.24)/1.55, y=w.y+.4-r*.42-.05*sin(uTime*1.1+r*20.), e=max(fwidth(w.x),.004);
  float bw=(.030+.012*clamp(y,0.,1.8))*smoothstep(-.55,.25,y), bl=max(abs(f)-bw,y-1.80), gy=y-1.83-f*f*2.2, gd=max(abs(gy)-.022+abs(f)*.06,abs(f)-.135), gp=max(abs(f)-.017,abs(y-2.03)-.20), pm=abs(length(vec2(f,y-2.275))-.032)-.007, sd=min(min(bl,gd),min(gp,pm));
  /* 不塗實：描邊、劍脊一線、裡面是往上流的飛白，越往上越淡 */
  float ln=smoothstep(e*1.3+.005,0.,abs(sd)), fl=smoothstep(e,-e,sd), dry=vn(vec2(f*70.+r*9.,y*1.7-uTime*.5))*.6+vn(vec2(f*150.,y*4.-uTime*.8))*.4, rdg=smoothstep(e*1.2+.004,0.,abs(f))*step(y,1.78);
  float pul=.55+.45*sin(uTime*1.7+r*31.), sw=smoothstep(.22,.0,abs(fract(y*.32-uTime*.22+r)-.5)), blade=(ln*(.45+.55*dry)+rdg*.8+fl*(.06+.55*smoothstep(.42,.75,dry)+.5*sw))*(.45+.55*pul)*mix(1.,.32,smoothstep(.9,2.3,y)), glow=(exp(-abs(f)*13.)*.22+exp(-max(sd,0.)*38.)*.26)*smoothstep(2.5,.2,y);
  float m=fbm3(vec2(w.x*.55+uTime*.12,w.y*.8-uTime*.18)), mist=smoothstep(.62,.0,v.y+(m-.5)*.7)*(.25+.55*m), near=smoothstep(5.5,.6,distance(w.xy*vec2(1.,.6),uH.xy*vec2(1.,.6)+vec2(0.,.6))+max(0.,w.z-uH.z)), side=smoothstep(0.,.10,v.x)*smoothstep(1.,.90,v.x);
  float a=(blade*(.50+.50*near)+glow*(.4+.6*near)+mist*(.42+.3*near))*side*uA*smoothstep(1.2,4.5,d)*mix(1.,.03,smoothstep(-.6,.5,cameraPosition.z-w.z)); /* 鏡頭在外側時不擋戰況 */ vec3 c=mix(vec3(.34,.46,.52),vec3(.80,1.12,1.10),clamp(blade*1.2,0.,1.)); gl_FragColor=vec4(c*a,a*mix(.75,.30,blade)); }` }));
  private gate: THREE.Mesh | null = null;
  private lift() { if (this.gate) this.bars.back(this.gate); this.gate = null; }
  seal(q: { x: readonly number[]; z: number } | null, on: boolean, hero: THREE.Vector3, dt: number) {
    if (!q || (!on && !this.gate)) { if (!q) this.lift(); return; }
    if (!this.gate) { const w = q.x[1]! - q.x[0]!, g = new THREE.PlaneGeometry(w, 4.2, 1, 1); g.translate((q.x[0]! + q.x[1]!) / 2, 1.7, q.z + 0.45); this.gate = this.bars.take(g); uni(this.gate).uA!.value = 0; }
    const u = uni(this.gate); u.uA!.value += ((on ? 1 : 0) - u.uA!.value) * Math.min(1, dt * 2.2); u.uH!.value.copy(hero); if (!on && u.uA!.value < 0.01) this.lift();
  }
  leaves(x: number, y: number, z: number, dx: number, dz: number, n: number, c: C3) { for (let i = 0; i < n; i++) this.parts.emit(i % 3 ? 5 : 6, x + (Math.random() - 0.5), y + Math.random() * 0.8 - 0.3, z + (Math.random() - 0.5), dx * (2 + Math.random() * 5), Math.random() * 1.2, dz * (2 + Math.random() * 5), 0.3 + Math.random() * 0.5, i % 3 ? 0.10 : 0.12, c, 0.8, 0.6, 2.4); }
  // ---------- 投射物與場地 ----------
  projectiles(list: readonly Projectile[], a: number) {
    const seen = new Set<number>(); for (const p of list) { seen.add(p.id); let e = this.proj.get(p.id); if (!e) { const arrow = p.vfx === 'arrow' || (!p.vfx && p.move.shape.type === 'projectile' && p.move.anim === 'bow'); let o: THREE.Object3D; const k = arrow ? 'arrow' : p.vfx; if (arrow) { o = new THREE.Group(); const m = new THREE.Mesh(heldGeo('arrow'), this.held); m.rotation.x = Math.PI / 2; m.position.z = -0.45; o.add(m); } else o = k === 'mist_blade' ? this.blade() : new THREE.Object3D(); this.group.add(o); e = { o, k, y: p.y }; this.proj.set(p.id, e); }
      const x = p.x + p.vx * a / 60, z = p.z + p.vz * a / 60, y = this.ground(x, z) + p.y; e.o.position.set(x, y, z); e.o.rotation.y = Math.atan2(p.vx, p.vz); if (e.k === 'arrow') { if (Math.random() < 0.6) this.parts.emit(2, x, y, z, 0, 0.1, 0, 0.22, 0.10, lin('#d9d2be') as C3, 0.4, 0, 0, 1); } else if (e.k === 'mist_blade') { if (Math.random() < 0.7) this.parts.emit(2, x, y, z, 0, 0.3, 0, 0.6, 0.6, COLD, 0.35, 0, 1, 1.4); } else for (let i = 0; i < 2; i++) this.parts.emit(i ? 5 : 2, x + (Math.random() - 0.5) * 0.24, y + (Math.random() - 0.5) * 0.24, z + (Math.random() - 0.5) * 0.24, p.vx * 0.2, 0.2, p.vz * 0.2, 0.35, i ? 0.42 : 0.62, i ? lin('#7fb4bd') as C3 : lin('#46545c') as C3, 0.8, 0, 1, 0.6); }
    for (const [k, e] of this.proj) if (!seen.has(k)) { const q = e.o.position; if (e.k === 'arrow') this.dust(q.x, q.z, 3, 0.8, 0.25); else this.mist(q.x, q.y, q.z, 5, 1.6, COLD); e.o.removeFromParent(); this.proj.delete(k); }
  }
  private mold: THREE.Mesh | null = null;
  /** 霧刃：形狀與材質共用一份，每一道都是分身。 */
  private blade() { if (this.mold) return this.mold.clone(); const g = new THREE.RingGeometry(0.95, 1.5, 28, 1, Math.PI * 0.14, Math.PI * 0.72); g.rotateX(-Math.PI / 2); g.translate(0, 0, 0.9); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec3 p; ${NOISE} void main(){ float r=length(p.xz-vec2(0.,.9)); float a=smoothstep(.95,1.35,r)*smoothstep(1.0,.4,abs(p.x)/1.4)*(.5+.7*vn(p.xz*9.)); gl_FragColor=vec4(vec3(.75,1.05,1.2)*a*1.7,a*.35); }` })); return (this.mold = m).clone(); }
  /** 地上的火照亮四周的草木與人。 */
  fires: Lamp[] = [];
  hazards(list: readonly Hazard[], dt: number) {
    const on = list.filter(h => h.vfx === 'fire'); this.fires = on.map(h => this.fires.find(f => f.x === h.x && f.z === h.z) ?? { x: h.x, y: this.ground(h.x, h.z) + 1.0, z: h.z, c: '#ff7a2e', i: 13, r: 6 + h.radius, night: false, flick: 0.7, pri: 4, halo: false });
    const seen = new Set<number>(); for (const h of list) { seen.add(h.id); let e = this.haz.get(h.id); if (!e) { const fire = h.vfx === 'fire'; const d = this.decal(fire ? 3 : 2, this.disc(h.x, h.z, h.radius + 0.25), fire ? GOLD : COLD, fire ? 1 : 0.7, 999); if (!fire) d.f = q => { q.u.uK!.value = 0.5 + 0.5 * Math.sin(this.time * 6); }; e = { d, h, flames: 0, embers: 0 }; if (h.vfx === 'sword_rain') { const im = new THREE.InstancedMesh(heldGeo('lu'), this.held, 22); im.frustumCulled = false; this.group.add(im); e.sw = im; } this.haz.set(h.id, e); if (fire) this.light(h.x, this.ground(h.x, h.z) + 1, h.z, '#ff9a4a', 26); }
      if (h.vfx === 'fire') {
        // 以特效時間計算。慢動作和選單內粒子活得較久，不能再按螢幕幀數疊加。
        e.flames += 120 * dt;
        e.embers += 12 * dt;
        const y = this.ground(h.x, h.z);
        for (; e.flames >= 1; e.flames--) {
          const a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()) * h.radius;
          const fx = h.x + Math.cos(a) * r, fz = h.z + Math.sin(a) * r;
          // 地火重心放在膝下，外緣仍有火舌標示範圍。保留火星和隨地勢起伏的光。
          const size = .29 + (.23 + .27 * (1 - r / h.radius)) * Math.random() ** 1.6;
          this.parts.emit(3, fx, this.ground(fx, fz) - .04, fz, 0, .05, 0, .32 + Math.random() * .4, size, SPARK, .67, -.3, .6, .42);
        }
        for (; e.embers >= 1 - 1e-8; e.embers--) {
          const a = Math.random() * 2 * Math.PI;
          this.parts.emit(1, h.x + Math.cos(a) * h.radius * .7, y + .3, h.z + Math.sin(a) * h.radius * .7, 0, 2.6, 0, .6, .10, SPARK, 1, -1, .4);
        }
        this.fl = Math.max(this.fl, 30 + 7 * Math.sin(this.time * 17));
        this.flashLight.position.set(h.x, y + .85, h.z);
        this.flashLight.color.set('#ff9a4a');
      }
      if (e.sw) { const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1); for (let i = 0; i < 22; i++) { const cyc = 0.62, t = (this.time * 1 + i * 0.137) % cyc / cyc, sd = Math.floor((this.time + i * 0.137) / cyc) * 31 + i * 17, a = (sd * 0.618 % 1) * 6.28, r = Math.sqrt((sd * 0.377) % 1) * h.radius, x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r, gy = this.ground(x, z), drop = t < 0.45 ? 9 * (1 - t / 0.45) : 0; if (h.arm > 0 && t < 0.45) s.setScalar(0.001); else s.setScalar(1); q.setFromEuler(new THREE.Euler(Math.PI, a, 0.1 * Math.sin(sd))); m.compose(new THREE.Vector3(x, gy + 0.62 + drop, z), q, s); e.sw.setMatrixAt(i, m); if (t > 0.45 && t < 0.5 && Math.random() < 0.5) this.sparks(x, gy + 0.1, z, 2, COLD, 2.4); } e.sw.instanceMatrix.needsUpdate = true; } }
    for (const [k, e] of this.haz) if (!seen.has(k)) { e.d.t = 0; e.d.dur = 0.4; const w = (e.d.u.uC!.value as THREE.Vector4).w; e.d.f = (q, kk) => { (q.u.uC!.value as THREE.Vector4).w = w * (1 - kk); }; e.sw?.removeFromParent(); this.haz.delete(k); }
  }
  update(dt: number) {
    this.time += dt; this.parts.update(dt); this.ghosts.update(dt); this.rush.update(dt); this.decals = this.decals.filter(d => { d.t += dt; const k = Math.min(1, d.t / d.dur); d.f?.(d, k); if (k >= 1) { this.kill(d); return false; } return true; }); this.veils = this.veils.filter(b => { b.t += dt; const q = b.t / b.dur; uni(b.m).uA!.value = Math.min(1, b.t * 9) * Math.max(0, 1 - Math.max(0, q - 0.7) / 0.3); if (q >= 1) { this.falls.back(b.m); return false; } return true; }); this.bolts = this.bolts.filter(b => { b.t += dt; const u = uni(b.m).uA!; u.value = b.t < 0.05 ? 1 : b.t < 0.09 ? 0.25 : Math.max(0, 0.9 - (b.t - 0.09) * 4.5); if (b.t > 0.30) { this.zaps.back(b.m); return false; } return true; }); this.fl = Math.max(0, this.fl - dt * Math.max(30, this.fl * 7)); this.flashLight.intensity = this.fl;
  }
}
void WIND;
