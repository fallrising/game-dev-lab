// 角色身體：姿勢混合之後的程序層——呼吸、看人、眨眼、說話、腳踩地形、下襬與髮尾的布料模擬、受擊抖動。
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { AnimLib, nlerp, Pose } from './anim.ts';
import { DRAPE_MAIN, DRAPE_PARS, DRAPE_POST, tagLegs } from './drape.ts';
import { brush, portrait, PORTRAIT_INK, sculptFace } from './face.ts';
import { Robe } from './robe.ts';
import { lin, patch, U } from './shared.ts';

const V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion();
const PALN = 16;
export interface CharMat { expression: { value: THREE.Vector4 }; log: { value: THREE.Vector4 }; mat: THREE.MeshStandardMaterial; pal: { value: Float32Array }; dis: { value: number }; hit: { value: THREE.Vector4 }; mist: { value: number }; dq: { value: THREE.Vector4 }; leg: { value: Float32Array }; legR: { value: Float32Array }; fwd: { value: THREE.Vector3 }; sit: { value: number }; robe: { value: number } }
/** 量化座標還原：骨架靜止矩陣 × 反綁定矩陣就是頂點的還原矩陣。 */
export function dequant(m: THREE.SkinnedMesh): THREE.Vector4 { const e = new THREE.Matrix4().multiplyMatrices(m.skeleton.bones[0]!.matrixWorld, m.skeleton.boneInverses[0]!).elements; return new THREE.Vector4(e[12], e[13], e[14], Math.hypot(e[0], e[1], e[2])); }
/** 角色材質：調色盤＋種類碼；布有織紋、皮膚有透紅、頭髮有流向高光。 */
export function charMaterial(atlas: THREE.Texture, colors: string[], id = ''): CharMat {
  const ink = brush(portrait(id));
  const expression = { value: new THREE.Vector4(0, 0, 0, 0) };
  const log = { value: new THREE.Vector4(0, 0, 0, 0) };
  const pal = { value: new Float32Array(PALN * 3) }; colors.forEach((c, i) => pal.value.set(lin(c), i * 3)); const dis = { value: 0 }, hit = { value: new THREE.Vector4() }, mist = { value: 0 }, dq = { value: new THREE.Vector4(0, 0, 0, 1) }, leg = { value: new Float32Array(24) }, legR = { value: new Float32Array(6) }, fwd = { value: new THREE.Vector3(0, 0, 1) }, sit = { value: 0 }, robe = { value: 0 };
  const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.85, alphaToCoverage: true, side: THREE.DoubleSide, shadowSide: THREE.BackSide }), {
    key: 'char', uniforms: { uExpression: expression, uPortrait: { value: ink }, uLog: log, tAtlas: { value: atlas }, uPal: pal, uDis: dis, uHit: hit, uMistK: mist, uWet: U.uWet, uDq: dq, uLeg: leg, uLegR: legR, uFwd: fwd, uSit: sit, uRobe: robe }, vPars: `uniform vec4 uExpression; attribute vec4 color; varying vec4 vC; varying vec2 vU2; varying vec3 vR,vRn; uniform vec4 uDq; ${DRAPE_PARS}`, vSkin: DRAPE_MAIN, vPost: DRAPE_POST, vMain: /* glsl */`
    vC=color; vU2=uv*2.-1.; vR=position*uDq.w+uDq.xyz; vRn=normal;
    if(color.b<.06 && vU2.x>=0.) {
      vec2 p=fract(vU2*vec2(4.,2.))-.5;
      float x=abs(p.x), corner=(1.-smoothstep(.02,.097,abs(x-.102)))*(1.-smoothstep(.018,.105,abs(p.y-.218)));
      float lip=1.-smoothstep(.012,.09,abs(p.y-.22));
      lip*=1.-smoothstep(.025,.123,x);
      transformed+=vec3(-sign(p.x)*lip*uExpression.w,corner*uExpression.z,lip*uExpression.w*.8)/uDq.w;
    }`,
    fPars: /* glsl */`uniform sampler2D tAtlas; uniform vec3 uPal[${PALN}]; uniform float uDis,uMistK,uWet; uniform vec4 uHit,uRim; varying vec4 vC; varying vec2 vU2; varying vec3 vR,vRn; float kd; vec4 aT; float hB; float cAo;
${PORTRAIT_INK}
float weave(vec2 p){ vec2 q=p*1700.; float f=clamp(1.5-max(length(dFdx(q)),length(dFdy(q)))*1.9,0.,1.); float a=sin(q.x)*.5+.5,b=sin(q.y)*.5+.5; float c=step(.5,fract((floor(q.x/3.1416)+floor(q.y/3.1416))*.5)); return mix(.5,mix(a,b,c),f); }
float linen(vec2 p){ vec2 fw=fwidth(p)*560.; float f=clamp(1.35-max(fw.x,fw.y)*.62,0.,1.); if(f<=0.) return .5; float a=vn(vec2(p.x*560.,p.y*15.)),b=vn(vec2(p.x*15.+7.,p.y*560.)); return mix(.5,(a+b)*.5+.35*(max(a,b)-.62),f); } /* 粗麻的竹節紗：經緯兩向的細長濃淡 */
float rg(float n){ n=2.*n-1.; return exp(-8.*n*n); } /* 褶頂要圓：尖稜的導數會跳，畫面上是一串白點 */
float folds(vec3 p,int pal){ float s=abs(p.x),y=p.y,sd=sign(p.x)*3.7; vec2 r2=p.xz/max(length(p.xz),.02);
  if(pal==3||pal==4){ float a=(p.z+.02)*9.+sd; float w=.25+exp(-pow((y-.47)/.10,2.))+1.1*exp(-pow((y-.20)/.07,2.))+.7*exp(-pow((y-.80)/.09,2.)); return rg(vn(vec2(y*24.+sin(a)*.8,a*.42+s*5.)))*min(w,1.); }
  float arm=smoothstep(.195,.245,s)*smoothstep(1.02,1.10,y),af=0.; if(arm>.001){ float a=atan(y-1.32,p.z+.001); float w=.48+.75*exp(-pow((s-.42)/.10,2.))+.7*exp(-pow((s-.62)/.06,2.)); af=rg(vn(vec2(s*21.+sin(a*1.+sd)*1.1,cos(a)*1.2+sd)))*min(w,1.); if(arm>.999) return af; } /* 袖與身漸變相接，不留接縫 */
  float sk=rg(vn(r2*3.6+vec2(y*.75,-y*.5)+3.)), up=smoothstep(.93,.98,y); float skirt=sk*mix(.55,1.,clamp((.9-y)/.6,0.,1.));
  float ga=rg(vn(r2*4.6+vec2(y*2.2,y*1.6)))*smoothstep(1.20,1.0,y); vec2 ap=vec2(s-.17,y-1.22); float ar=rg(vn(vec2((ap.x*.75-ap.y*.65)*30.+sd,p.z*7.)))*exp(-dot(ap,ap)/.014)*smoothstep(.215,.175,s)*1.3; return mix(mix(skirt,max(ga*.8,ar),up),af,arm); }`,
    // 衣褶：以靜止姿勢的位置決定，袖子繞臂成圈、腰上收攏、裙身直垂、膝與腳踝堆褶
    fMap: /* glsl */`{ kd=floor(vC.b*255./16.+.01); int pi_=int(floor(vC.r*255./16.+.01)); vec3 base=uPal[clamp(pi_,0,${PALN - 1})]; cAo=vC.g; bool tx=vU2.x>=0.&&(kd<.5||kd==2.||kd==5.||kd==10.); aT=tx? (kd<.5? facialInk(vU2) : texture2D(tAtlas,vU2)) : vec4(0.); float al=1.; hB=0.; vec3 c=base; vec3 rn=abs(vRn); vec2 rp=rn.y>.75? vR.xz : rn.x>rn.z? vR.zy : vR.xy;
  if(kd<.5){ c=mix(base,aT.rgb*(.55+.75*base/max(vec3(.708,.376,.224),.001)*.6),aT.a); c*=mix(vec3(.92,.80,.78),vec3(1.),smoothstep(.2,.9,cAo)); float mo=fbm3(vR.xy*34.+vR.z*19.),m2=vn(vR.xy*150.+vR.z*90.); c*=mix(vec3(.93,.86,.83),vec3(1.05,1.07,1.05),smoothstep(.28,.68,mo))*(.978+.044*m2);
    float closeSkin=1.-smoothstep(1.5,3.8,length(vViewPosition));
    hB=vn(vR.xy*620.)*.07+m2*.12;
    if(!tx){ // 肩頸衣領下留暗部，手背關節有微紅。
      float hand=smoothstep(.36,.55,abs(vR.x));
      c*=mix(vec3(.88,.78,.74),vec3(1.),smoothstep(.5,.97,cAo));
      c*=mix(vec3(1.),vec3(1.04,.93,.87),hand*closeSkin);
      if(hand>0. && vU2.x>-.98){
        float digit=(vU2.x+1.)/.3, joint=abs(fract(digit+.5)-.5);
        float crease=1.-smoothstep(.02,.12,joint);
        float nail=(1.-smoothstep(.135,.265,abs(digit-2.66)))*smoothstep(.50,.84,vU2.y);
        c*=1.-crease*.215*closeSkin;
        c=mix(c,base*vec3(1.18,1.09,1.18),nail*closeSkin*.83);
        hB+=nail*.75-crease*.18;
      }
    } }
  else if(kd==2.){ float s=aT.r; float nr=smoothstep(3.6,1.4,length(vViewPosition)), ig=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); al=clamp((aT.a-mix(.30,.42,nr))/max(fwidth(aT.a),mix(.02,.60,nr))+.5+(ig-.5)*.22*nr,0.,1.); /* 近看髮梢由密到疏，遠看收緊 */ c=base*mix(.40+1.6*s,.80+.45*s,smoothstep(.12,.45,dot(base,vec3(.33)))); }
  else if(kd==10.){
    // 額前髮流沿頭殼捲入髻，降低原圖 UV 接縫的直線反光。
    float strand=atan(vR.x,vR.z+.01)+vR.y*.05;
    float roots=vn(vec2(strand*158.+sin(strand*8.+vR.y*7.)*1.7,vR.y*9.));
    float hairs=vn(vec2(strand*314.+roots,vR.y*26.));
    float fine=(1.-smoothstep(.001,.011,fwidth(strand)))*(1.-smoothstep(1.8,3.8,length(vViewPosition)));
    c=base*(.65+.14*aT.r+.58*roots+.16*(hairs-.5)*fine);
    hB=roots*.09+hairs*.045*fine; if(vC.a>.02){ float th=1.-vC.a, az=atan(vR.x,vR.z+.02); /* 頭皮與鬍根的邊緣：一根根由密到疏 */ float n=vn(vec2(az*190.+vn(vR.xy*60.)*2.,vR.y*46.+az*9.))*.55+vn(vec2(az*420.,vR.y*90.))*.45; al=clamp((th*1.45-n)/.62+.05,0.,1.); al=min(al,smoothstep(0.,.14,th)); } }
  else if(kd==5.){
    float farEye=smoothstep(3.4,6.,length(vViewPosition));
    c=mix(cornea(vU2),aT.rgb,farEye);
  }
  else if(kd==1.||kd==7.){ float w=weave(rp),li=linen(rp); float fo=fbm3(rp*vec2(13.,3.4)+vR.z*2.),fo2=vn(rp*vec2(34.,8.)+vR.z*5.); float F=folds(vR,pi_); float seam=smoothstep(.68,.98,F), cuff=smoothstep(.28,.5,abs(vR.x));
    float drape=.5+.5*sin(72.*vR.x+9.*fo+vR.y*6.);
    float under=1.-smoothstep(.03,.14,abs(vR.y-1.2));
    hB=w*.7+li*.54+fo*7.+fo2*3.+F*8.+seam*1.5+cuff*li*.17+under*drape*2.1; float fd=fbm3(rp*vec2(5.,2.)+3.); c=base*(.78+.30*fd)*(.93+.12*w)*(.925+.15*li)*(.92+.16*fo)*mix(.80,1.07,smoothstep(.0,.55,F)); c=mix(c,c*vec3(.70,.64,.56),smoothstep(.55,.0,vR.y)*.45*fbm3(rp*9.)); c*=.98+.09*seam+.05*under*(drape-.5); if(kd==7.) c*=1.06; }
  else if(kd==3.){ float g=vn(rp*220.)*.6+vn(rp*90.)*.4; hB=g*2.2; c=base*(.72+.5*vn(rp*14.)); }
  else if(kd==4.){ c=base*(.8+.4*vn(rp*60.)); hB=vn(rp*90.)*.6; }
  else if(kd==8.){ float s=abs(fract(rp.x*70.+rp.y*22.)-.5)*2.; float t=abs(fract(rp.y*70.-rp.x*22.)-.5)*2.; hB=max(s,t)*3.; c=base*(.55+.6*max(s,t))*(.85+.3*vn(rp*20.)); }
  /* 毛順著頸根往外、往下長：橫向用繞頸角度，縱向用離頸的距離 */
  else if(kd==9.){ float hx=atan(vR.x,vR.z+.03)*.20, al_=length(vR.xz)+1.6-vR.y; float tf=vn(vec2(hx*62.+vn(vec2(hx*20.,al_*7.))*1.4,al_*13.)); float s=vn(vec2(hx*210.+tf*2.,al_*18.))*.6+vn(vec2(hx*430.+tf*3.,al_*26.))*.4; hB=s*2.2+tf*5.; c=base*(.42+.62*s+.38*tf)*(.84+.32*vn(vR.xz*11.)); c=mix(c,vec3(dot(c,vec3(.33))),.25); }
  else c=base*(.86+.26*vn(rp*40.));
  if(uDis>0.){ float n=fbm3(vW.xy*vec2(4.6,3.2)+vW.zz*4.); if(n*.98+.01<uDis) discard; } if(uDis<0.){ /* -1 貼近鏡頭的部分化開；-1 到 -2 再整個人一起變淡；-3 是主角自己，離得更近才化開 */ float l_=length(vViewPosition), nd=uDis<-2.5? smoothstep(.3,.75,l_) : min(smoothstep(.65,1.65,l_),2.+uDis); if(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>nd-.02) discard; }
  if(!gl_FrontFacing&&(kd==1.||kd==7.)) c*=.46; /* 袖口與下襬的內裡壓暗，開口才看得出是開口 */
  if(kd!=5.) c=mix(vec3(dot(c,vec3(.3,.55,.15))),c,kd<.5? .80 : .74); c*=1.-.38*uWet*step(.5,kd); if(al<.03) discard; diffuseColor=vec4(c,al); /* 不用內建的 alphaTest：它會把覆蓋率壓回全有全無 */ }`,
    fRough: `roughnessFactor=kd<.5? mix(.66,.52,smoothstep(.35,.9,cAo)) : (kd==2.||kd==10.)? .60-.22*aT.r : kd==3.? .58 : kd==4.? .36 : kd==5.? .32 : kd==6.? .5 : .90; metalnessFactor=kd==4.? .85 : 0.; roughnessFactor=mix(roughnessFactor,roughnessFactor*.5,uWet*step(.5,kd));`,
    /* 衣褶被推開後，看得見的面可能帶著背對鏡頭的法線：彎回可見側，免得出現黑條 */
    fNormal: /* glsl */`if(!gl_FrontFacing&&dot(normal,vViewPosition)<0.) normal=-normal;
 { vec3 v_=normalize(vViewPosition); float nv=dot(normal,v_); if(nv<.10) normal=normalize(normal+v_*(.10-nv)); }
 { vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition); vec3 r1=cross(sy,normal),r2=cross(normal,sx); float dt=dot(sx,r1); vec3 an=abs(vRn); float pid=kd*4.+(an.y>.75? 0. : an.x>an.z? 1. : 2.); float cut=fwidth(pid)>.01? 0. : 1.; float k=(kd==9.||kd==8.)? .0011 : (kd==1.||kd==7.)? .00075 : .0005; vec3 g=sign(dt)*(dFdx(hB)*r1+dFdy(hB)*r2)*k*cut; vec3 n_=abs(dt)*normal-g*smoothstep(9.,2.,length(vViewPosition)); float l_=dot(n_,n_); if(l_>1e-24&&l_<1e24) normal=n_*inversesqrt(l_); }`,
    fAO: /* glsl */`{ if(kd==5.){ vec3 en=normalize(normal); float g1=smoothstep(.993,.998,dot(en,normalize(vec3(-.16,.12,.98)))); totalEmissiveRadiance+=vec3(g1*.10); } /* 眼神光 */
  float a_=mix(1.,cAo,.85); float lh=kd==2.||kd==10.? smoothstep(.12,.45,dot(diffuseColor.rgb,vec3(.33))) : 0.; a_=mix(a_,max(a_,.72),lh); reflectedLight.indirectDiffuse*=1.+.75*lh; /* 白髮透光：光在髮絲間散開，背光處不會變成黑灰 */ reflectedLight.indirectDiffuse*=a_; reflectedLight.indirectSpecular*=a_*a_; reflectedLight.directDiffuse*=mix(.62,1.,a_);
  vec3 vd=normalize(vViewPosition); float ndv=clamp(dot(normal,vd),0.,1.), rim=pow(1.-ndv,3.5); vec3 up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz; float sky=clamp(dot(normal,up)*.5+.6,0.,1.);
  if(kd<.5){ vec3 sl=(viewMatrix*vec4(uSunDir,0.)).xyz; float nl=dot(normal,sl); reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.55,.13,.06)*reflectedLight.indirectDiffuse*.9; reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.10,.035,.02)*(.5+.5*smoothstep(-.3,.3,nl))*(1.-smoothstep(.0,.5,nl))*uFogSun; }
  reflectedLight.indirectDiffuse+=uFogCol*rim*sky*a_*(kd<.5? .10 : .20)*(diffuseColor.rgb*1.6+.12); reflectedLight.indirectDiffuse+=uRim.rgb*uRim.w*a_*(pow(1.-ndv,2.2)*(.25+.75*sky)*(.30+diffuseColor.rgb*.9)+diffuseColor.rgb*.16*sky); }`,
    fEmis: `totalEmissiveRadiance=uHit.rgb*uHit.a*(.35+.65*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.)); if(uDis>0.){ float n=fbm3(vW.xy*vec2(4.6,3.2)+vW.zz*4.)*.98+.01; totalEmissiveRadiance+=vec3(.42,.70,.74)*pow(smoothstep(uDis+.045,uDis,n),2.)*.7; }`,
    fEnd: /* 直射日光下膚色與白衣會糊成一片：亮部收肩，留住五官與衣褶 */ 'float lm=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)), kn=kd<.5? .42 : .55; if(lm>kn&&kd!=5.&&kd!=4.) outgoingLight*=(kn+(lm-kn)/(1.+(lm-kn)*1.8))/lm; if(uMistK>0.){ float lo=smoothstep(.75,.0,vR.y)*uMistK; outgoingLight=mix(outgoingLight,uFogCol*.9,lo*.5); diffuseColor.a*=mix(1.,smoothstep(.0,.6,vR.y+vn(vW.xy*6.+uTime)*.5),uMistK); }',
  });
  return { mat, expression, log, pal, dis, hit, mist, dq, leg, legR, fwd, sit, robe };
}
/** 影子也要套布料遮罩：髮片與溶解。 */
interface Chain { b: THREE.Bone[]; lq: THREE.Quaternion[]; lp: THREE.Vector3[]; len: number[]; x: THREE.Vector3[]; o: THREE.Vector3[]; parent: THREE.Object3D; p0: THREE.Vector3 }
const G = -9.8, tv = V(), tv2 = V(), tv3 = V(), tq = Qn(), tq2 = Qn(), tq3 = Qn(), tm = new THREE.Matrix4(), one = V().set(1, 1, 1);
export interface GroundFn { (x: number, z: number): number }
export class Body {
  /** 一格裡最多幾個人的衣襬在 CPU 上解（依畫質），其餘用著色器的近似。 */
  static robes = 0; static robeMax = 8; private robe: Robe | null = null;
  root = new THREE.Group(); inner: THREE.Object3D; lod0: THREE.SkinnedMesh; lod1: THREE.SkinnedMesh | null; bones: (THREE.Bone | null)[]; by = new Map<string, THREE.Object3D>(); pose: Pose; private snap: Pose; private blendT = 1; private blendD = 0.18; ps: number; height: number; cm: CharMat; private chains: Chain[] = []; private tail: Chain | null = null; private inited = false;
  look: THREE.Vector3 | null = null; private lookK = 0; private yaw = 0; private pitch = 0; talk = 0; private blinkT = 2; private t0 = Math.random() * 100; private rest: Record<string, THREE.Quaternion> = {}; lean = 0; leanF = 0; kick = V(); private kickV = V(); breath = 1; footIK = true; plant = 0; private sink = 0; seat = 0; pelvisY = 0; cloth = true; extra: THREE.SkinnedMesh[] = []; eyesShut = false; private feetY = [0, 0]; private pivot = 0; time = 0; private acc = 0;
  constructor(gltf: GLTF, public lib: AnimLib, public atlas: THREE.Texture, colors: string[], id = '') {
    const sc = SkeletonUtils.clone(gltf.scene); this.inner = sc; this.root.add(sc); const u = (gltf.scene.userData ?? {}) as { pelvisScale?: number; height?: number }; this.ps = u.pelvisScale ?? 1; this.height = u.height ?? 1.7; this.cm = charMaterial(atlas, colors, id); let a: THREE.SkinnedMesh | null = null, b: THREE.SkinnedMesh | null = null;
    sc.traverse(o => { this.by.set(o.name, o); const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.material = this.cm.mat; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (/lo$/.test(m.name)) b = m; else a = m; } }); this.lod0 = a!; this.lod1 = b;
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      const q = dequant(m), shape = portrait(id);
      if (shape) sculptFace(m, shape, q);
      if (!/lo$/.test(m.name)) this.cm.dq.value.copy(q);
    });
    for (const m of [a, b] as (THREE.SkinnedMesh | null)[]) if (m) { const r = tagLegs(m); if (m === a && r.length) { this.cm.legR.value.set(r); this.cm.legR.value[5] = r[5]! * this.cm.dq.value.w + this.cm.dq.value.y; } } if (b) (b as THREE.SkinnedMesh).visible = false;
    this.bones = lib.bones.map(d => (this.by.get(d.n) as THREE.Bone) ?? null); this.pose = new Pose(lib.bones.length); this.pose.copy(lib.rest); this.snap = new Pose(lib.bones.length);
    for (const n of ['eye_l', 'eye_r', 'lid_l', 'lid_r', 'jaw']) { const o = this.by.get(n); if (o) this.rest[n] = o.quaternion.clone(); }
    const chain = (names: string[]): Chain | null => { const bs = names.map(n => this.by.get(n) as THREE.Bone); if (bs.some(x => !x)) return null; const lp = bs.map(x => x.position.clone()), len = bs.map((_, i) => (i + 1 < bs.length ? lp[i + 1]!.length() : lp[i]!.length())); return len[0]! < 0.02 ? null : { b: bs, lq: bs.map(x => x.quaternion.clone()), lp, len, x: bs.map(V), o: bs.map(V), parent: bs[0]!.parent!, p0: V() }; };
    for (let k = 0; k < 8; k++) { const c = chain([0, 1, 2].map(i => `skirt_${k}_${i}`)); if (c) this.chains.push(c); } this.tail = chain([0, 1, 2, 3].map(i => `tail_${i}`));
  }
  /** 把另一件（共用骨架命名）的蒙皮外掛件掛上來：蓑衣、斗笠。 */
  wear(gltf: GLTF, on: boolean, key: string) {
    let m = this.extra.find(e => e.userData.key === key); if (!on) { if (m) m.visible = false; return; } if (!m) { let src: THREE.SkinnedMesh | null = null; gltf.scene.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh && !/lo$/.test(o.name)) src = o as THREE.SkinnedMesh; }); const s = src! as THREE.SkinnedMesh; m = new THREE.SkinnedMesh(s.geometry, this.cm.mat); m.userData.key = key; m.bind(new THREE.Skeleton(s.skeleton.bones.map(b => this.by.get(b.name) as THREE.Bone), s.skeleton.boneInverses), s.bindMatrix); m.position.copy(s.position); m.quaternion.copy(s.quaternion); m.scale.copy(s.scale); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.lod0.parent!.add(m); this.extra.push(m); } m.visible = true;
  }
  /** 換鞋只換配色：鞋面。 */
  setShoes(c: string) { this.cm.pal.value.set(lin(c), 4 * 3); }
  cut(d = 0.18) { this.snap.copy(this.pose); this.blendT = 0; this.blendD = d; }
  setLod(lo: boolean) { if (!this.lod1) return; this.lod1.visible = lo; this.lod0.visible = !lo; }
  push(x: number, z: number, k: number) { this.kickV.x += x * k; this.kickV.z += z * k; }
  private world(name: string, out: THREE.Vector3) { const o = this.by.get(name); return o ? out.setFromMatrixPosition(o.matrixWorld) : out.set(0, 0, 0); }
  /** 以世界旋轉改寫某根骨頭。 */
  private rotW(o: THREE.Object3D, dq: THREE.Quaternion) { o.parent!.getWorldQuaternion(tq2); o.quaternion.premultiply(tq2).premultiply(dq).premultiply(tq2.invert()); }
  /** 動作端已把目標姿勢寫進 this.pose；此處混合並套用程序層。 */
  apply(dt: number, ground: GroundFn | null) {
    this.time += dt; const T = this.time + this.t0, P = this.pose, nb = this.bones.length; if (this.blendT < 1) { this.blendT = Math.min(1, this.blendT + dt / this.blendD); const k = this.blendT * this.blendT * (3 - 2 * this.blendT); if (k < 1) { for (let b = 0; b < nb; b++) nlerp(P.q, b * 4, this.snap.q, b * 4, P.q, b * 4, k); for (let i = 0; i < 3; i++) P.p[i] = this.snap.p[i]! * (1 - k) + P.p[i]! * k; } }
    for (let b = 0; b < nb; b++) this.bones[b]?.quaternion.fromArray(P.q, b * 4); const pv = this.by.get(this.lib.root)!; pv.position.set(P.p[0]!, P.p[1]!, P.p[2]!).multiplyScalar(this.ps); pv.position.y += 0;
    // 受擊彈簧
    this.kickV.addScaledVector(this.kick, -190 * dt).multiplyScalar(Math.exp(-15 * dt)); this.kick.addScaledVector(this.kickV, dt); this.root.updateMatrixWorld(true);
    const br = Math.sin(T * 1.75) * 0.016 * this.breath, right = tv.set(1, 0, 0).applyQuaternion(this.root.quaternion).clone(), fwd = tv2.set(0, 0, 1).applyQuaternion(this.root.quaternion).clone(), sp = this.by.get('spine_02'), s3 = this.by.get('spine_03');
    if (sp && s3) {
      this.followTurn(dt, pv, sp); tq.setFromAxisAngle(right, -br + this.leanF * 0.5 + this.kick.dot(fwd) * 0.5); tq3.setFromAxisAngle(fwd, -this.lean * 0.5 - this.kick.dot(right) * 0.5); this.rotW(sp, tq.multiply(tq3)); tq.setFromAxisAngle(right, -br * 1.4 + this.leanF * 0.3 + this.kick.dot(fwd) * 0.5); this.rotW(s3, tq); for (const [n, s] of [['clavicle_l', 1], ['clavicle_r', -1]] as const) { const c = this.by.get(n); if (c) { tq.setFromAxisAngle(fwd, s * br * 1.1); this.rotW(c, tq); } } pv.updateMatrixWorld(true); }
    if (this.plant > 0) { const lo = Math.min(...['foot_l', 'foot_r', 'ball_l', 'ball_r', 'calf_l', 'calf_r'].map(n => this.world(n, tv).y - (n[0] === 'f' ? 0.085 : n[0] === 'c' ? 0.055 : 0.025))) - this.root.position.y; this.sink += (lo * this.plant - this.sink) * Math.min(1, dt * 24); pv.position.y -= this.sink; pv.updateMatrixWorld(true); } else this.sink = 0; if (ground && this.footIK) this.feet(dt, ground, pv); else for (const l of this.lk) { l.on = false; l.ox = l.oz = 0; } this.strideScale = 1; this.lean = 0; if (this.reach) for (const h of ['r', 'l'] as const) this.limb('upperarm_' + h, 'lowerarm_' + h, 'hand_' + h, this.reach[h]); this.gaze(dt, T);
    if (this.cloth) { this.acc = Math.min(0.05, this.acc + dt); if (!this.inited) { this.initCloth(); this.inited = true; } let n = 0; while (this.acc >= 1 / 60 && n < 3) { this.simCloth(1 / 60); this.acc -= 1 / 60; n++; } this.applyCloth(dt); } else this.restCloth();
    this.root.updateMatrixWorld(true); if (this.cm.legR.value[0]! > 0) { const L = this.cm.leg.value; ['thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_l', 'ball_r'].forEach((n, i) => this.world(n, tv).toArray(L, i * 3)); this.cm.fwd.value.set(0, 0, 1).applyQuaternion(this.root.quaternion);
      let on = this.cloth && this.lod0.visible && this.root.visible; if (on) { this.robe ??= new Robe(this.lod0, this.cm.dq.value.w); on = this.robe.ok; /* 站著沒動的人沿用上一次的結果，把算力留給正在動的 */ if (on && !this.robe.still(L, this.cm.sit.value)) { on = Body.robes < Body.robeMax; if (on) { Body.robes++; const p = this.root.position; this.robe.solve(L, this.cm.legR.value, this.cm.fwd.value, this.cm.sit.value, p.x, p.y, p.z); } else this.robe.stale(); } } this.cm.robe.value = on ? 1 : 0; }
  }
  // 大轉身時頭先帶路，肩與髖各延後約 90 毫秒。倒向與跨過 ±π 都走短弧。
  // 出劍、受擊和定點工作直接用片段的朝向，避免視覺刀鋒偏離命中判定。
  turn = false;
  private shoulders = NaN;
  private hips = NaN;
  private followTurn(dt: number, pelvis: THREE.Object3D, spine: THREE.Object3D) {
    const yaw = this.root.rotation.y;
    if (!this.turn || !Number.isFinite(this.hips)) {
      this.hips = this.shoulders = yaw;
      return;
    }
    const delay = (current: number, target: number, limit: number) => {
      const diff = Math.atan2(Math.sin(current - target), Math.cos(current - target));
      return target + THREE.MathUtils.clamp(diff * Math.exp(-dt / 0.10), -limit, limit);
    };
    this.shoulders = delay(this.shoulders, yaw, 0.69);
    this.hips = delay(this.hips, this.shoulders, 0.56);
    if (Math.abs(this.hips - yaw) + Math.abs(this.shoulders - yaw) < 0.0001) return;
    const axis = tv.set(0, 1, 0);
    this.rotW(pelvis, tq.setFromAxisAngle(axis, this.hips - yaw));
    this.rotW(spine, tq.setFromAxisAngle(axis, this.shoulders - this.hips));
    this.rotW(this.by.get('neck_01')!, tq.setFromAxisAngle(axis, yaw - this.shoulders));
  }
  strideScale = 1;
  strideYaw = 0;
  private lk = [0, 1].map(() => ({ on: false, x: 0, z: 0, ox: 0, oz: 0 }));
  private feet(dt: number, ground: GroundFn, pv: THREE.Object3D) {
    const y0 = this.root.position.y, a = this.world('foot_l', V()), b = this.world('foot_r', V()), H = 0.085; const lift = [a, b].map(p => { const g = ground(p.x, p.z) - y0; return Math.max(-0.38, Math.min(0.38, g)) * Math.max(0, 1 - Math.max(0, p.y - y0 - H - 0.02) * 3.2); }); const k = Math.min(1, dt * 14); this.feetY[0]! += (lift[0]! - this.feetY[0]!) * k; this.feetY[1]! += (lift[1]! - this.feetY[1]!) * k; const drop = Math.min(this.feetY[0]!, this.feetY[1]!, 0); this.pivot += (drop - this.pivot) * Math.min(1, dt * 10); 
    if (this.strideScale < 0.999) {
      const yaw = this.root.rotation.y + this.strideYaw, ux = Math.sin(yaw), uz = Math.cos(yaw);
      for (const p of [a, b]) {
        const dz = ((p.x - this.root.position.x) * ux + (p.z - this.root.position.z) * uz) * (this.strideScale - 1);
        p.x += dz * ux; p.z += dz * uz;
      }
    }
    // 落地的腳釘在原地：動畫步幅與實際位移的差，最多替它補十一公分，抬腳後再滑順地放掉
    const lim = 0.11 * this.height / 1.7; let off = 0; [a, b].forEach((p, i) => { const l = this.lk[i]!, h = p.y - y0 - H - lift[i]!; if (h < (l.on ? 0.055 : 0.03)) { if (!l.on || Math.hypot(l.x - p.x, l.z - p.z) > 0.6) { l.on = true; l.x = p.x + l.ox; l.z = p.z + l.oz; } l.ox = l.x - p.x; l.oz = l.z - p.z; const m = Math.hypot(l.ox, l.oz); if (m > lim) { l.ox *= lim / m; l.oz *= lim / m; l.x = p.x + l.ox; l.z = p.z + l.oz; } } else { l.on = false; const q = Math.exp(-dt * 16); l.ox *= q; l.oz *= q; } off += Math.abs(l.ox) + Math.abs(l.oz); });
    if (Math.abs(this.feetY[0]!) + Math.abs(this.feetY[1]!) + Math.abs(this.pivot) + off < 0.006 && this.strideScale >= 0.999) return;
    pv.position.y += this.pivot; pv.parent!.updateMatrixWorld(true); for (const [i, s] of [[0, 'l'], [1, 'r']] as const) { const p = i ? b : a, l = this.lk[i]!; this.leg(s, p.clone().set(p.x + l.ox, p.y + this.feetY[i]!, p.z + l.oz)); }
  }
  /** 兩段骨 IK：把腳踝帶到目標點，膝蓋維持原朝向。 */
  private leg(s: 'l' | 'r', tgt: THREE.Vector3) { this.limb('thigh_' + s, 'calf_' + s, 'foot_' + s, tgt); }
  /** 雙手要握住的世界座標（掃帚柄）。 */
  reach: { l: THREE.Vector3; r: THREE.Vector3 } | null = null;
  /** 先指定握孔與手腕的方向，再解肩、肘，避免掌心落在原本的腕關節上。 */
  grip(side: 'l' | 'r', wrist: THREE.Matrix4) {
    const hand = this.by.get('hand_' + side)!;
    const pole = new THREE.Vector3(side === 'r' ? -.55 : .55, -1, -.55).applyQuaternion(this.root.quaternion);
    this.limb('upperarm_' + side, 'lowerarm_' + side, 'hand_' + side, V().setFromMatrixPosition(wrist), pole);
    hand.quaternion.copy(hand.parent!.getWorldQuaternion(Qn()).invert()).multiply(Qn().setFromRotationMatrix(wrist));
    hand.updateMatrixWorld(true);
  }
  private limb(n1: string, n2: string, n3: string, tgt: THREE.Vector3, elbow?: THREE.Vector3) {
    const th = this.by.get(n1)!, ca = this.by.get(n2)!, ft = this.by.get(n3)!; if (!th) return; const fq = ft.getWorldQuaternion(Qn()), A = V().setFromMatrixPosition(th.matrixWorld), B = V().setFromMatrixPosition(ca.matrixWorld), C = V().setFromMatrixPosition(ft.matrixWorld), l1 = A.distanceTo(B), l2 = B.distanceTo(C), d = Math.min(l1 + l2 - 0.003, Math.max(0.12, A.distanceTo(tgt))), dir = tgt.clone().sub(A).normalize(), pole = elbow ?? B.clone().sub(A); pole.addScaledVector(dir, -pole.dot(dir)); if (pole.lengthSq() < 1e-6) pole.set(0, 0, 1).applyQuaternion(this.root.quaternion); pole.normalize(); const c = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), K = A.clone().addScaledVector(dir, c * l1).addScaledVector(pole, Math.sqrt(1 - c * c) * l1), E = A.clone().addScaledVector(dir, d);
    tq.setFromUnitVectors(tv.copy(B).sub(A).normalize(), tv2.copy(K).sub(A).normalize()); this.rotW(th, tq); th.updateMatrixWorld(true); const B2 = V().setFromMatrixPosition(ca.matrixWorld), C2 = V().setFromMatrixPosition(ft.matrixWorld); tq.setFromUnitVectors(tv.copy(C2).sub(B2).normalize(), tv2.copy(E).sub(B2).normalize()); this.rotW(ca, tq); ca.updateMatrixWorld(true); ca.getWorldQuaternion(tq2); ft.quaternion.copy(tq2.invert().multiply(fq)); ft.updateMatrixWorld(true);
  }
  private gaze(dt: number, T: number) {
    const hd = this.by.get('head'); if (!hd) return; const h = V().setFromMatrixPosition(hd.matrixWorld); let ty = 0, tp = 0, on = 0; if (this.look) { const d = this.look.clone().sub(h).applyQuaternion(tq.copy(this.root.quaternion).invert()), y = Math.atan2(d.x, d.z), p = Math.atan2(d.y, Math.hypot(d.x, d.z)); if (Math.abs(y) < 1.9) { ty = Math.max(-1.0, Math.min(1.0, y)); tp = Math.max(-0.5, Math.min(0.5, p)); on = 1; } }
    this.lookK += (on - this.lookK) * Math.min(1, dt * 5); const sac = Math.sin(T * 0.37) * 0.5 + Math.sin(T * 0.83 + 2) * 0.5, iy = (1 - this.lookK) * sac * 0.12; this.yaw += (ty - this.yaw) * Math.min(1, dt * 6); this.pitch += (tp - this.pitch) * Math.min(1, dt * 6); const up = V().set(0, 1, 0), r = V().set(1, 0, 0).applyQuaternion(this.root.quaternion), nod = this.talk * (Math.sin(T * 5.1) * 0.028 + Math.sin(T * 2.3) * 0.02);
    for (const [n, k] of [['neck_01', 0.38], ['head', 0.42]] as const) { const o = this.by.get(n); if (!o) continue; tq.setFromAxisAngle(up, (this.yaw + iy) * k); tq3.setFromAxisAngle(r, -this.pitch * k + nod * k); this.rotW(o, tq.multiply(tq3)); o.updateMatrixWorld(true); }
    // 視線先於頭部到達。小移視有加減速，不再以布林閾值直接跳六度。
    const glance = THREE.MathUtils.smoothstep(Math.sin(T * 1.9), .79, .99);
    const ex = .22 * this.yaw + .21 * (ty - this.yaw) + iy * .5 + glance * .055 * Math.sin(T * .69);
    const ey = -.22 * this.pitch - .18 * (tp - this.pitch) + glance * .018;
    for (const n of ['eye_l', 'eye_r']) {
      const eye = this.by.get(n);
      const converge = this.lookK * (n === 'eye_l' ? -.014 : .014);
      if (eye && this.rest[n]) eye.quaternion.copy(this.rest[n]!).multiply(tq.setFromEuler(new THREE.Euler(ey, ex + converge, 0)));
    }
    this.blinkT -= dt;
    if (this.blinkT < -.21) this.blinkT = 1.9 + Math.random() * 3.4;
    // 約 70ms 閉、20ms 停、120ms 開。向下看時上眼瞼也跟著落下。
    const blink = this.eyesShut ? 1 : THREE.MathUtils.smoothstep(-this.blinkT, 0, .07) *
      (1 - THREE.MathUtils.smoothstep(-this.blinkT, .09, .21));
    const syllable = Math.max(0, Math.sin(T * 16.1) * .48 + Math.sin(T * 24.3 + 1.1) * .35 + .29);
    const phrase = THREE.MathUtils.smoothstep(Math.sin(T * 3.2 + Math.sin(T * .8)), -.98, -.56);
    const speaking = this.talk * phrase, open = speaking * syllable;
    const emphasis = Math.sin(T * 3.8) * speaking;
    this.cm.expression.value.set(.009 * emphasis + .002 * sac, blink,
      .0017 * emphasis + .0008 * sac, .0018 * Math.sin(T * 11.) * open);
    for (const n of ['lid_l', 'lid_r']) {
      const lid = this.by.get(n);
      const amount = blink * .755 + (1 - blink) * (.45 * ey - emphasis * .025);
      if (lid && this.rest[n]) lid.quaternion.copy(this.rest[n]!).multiply(tq.setFromEuler(new THREE.Euler(amount, 0, 0)));
    }
    const jaw = this.by.get('jaw');
    if (jaw && this.rest.jaw) jaw.quaternion.copy(this.rest.jaw).multiply(tq.setFromEuler(new THREE.Euler(open * .125, 0, 0)));
  }
  private each(f: (c: Chain, tail: boolean) => void) { for (const c of this.chains) f(c, false); if (this.tail) f(this.tail, true); }
  private restCloth() { this.each(c => c.b.forEach((b, i) => b.quaternion.copy(c.lq[i]!))); this.inited = false; }
  private initCloth() { this.tailTwist.length = 0; this.each(c => { c.b.forEach((b, i) => b.quaternion.copy(c.lq[i]!)); c.b[0]!.updateMatrixWorld(true); c.p0.setFromMatrixPosition(c.b[0]!.matrixWorld); c.b.forEach((b, i) => { const nx = c.b[i + 1]; if (nx) c.x[i]!.setFromMatrixPosition(nx.matrixWorld); else c.x[i]!.copy(c.lp[i]!).applyMatrix4(b.matrixWorld); c.o[i]!.copy(c.x[i]!); }); }); }
  private caps: [THREE.Vector3, THREE.Vector3, number][] = Array.from({ length: 6 }, () => [V(), V(), 0]);
  private simCloth(h: number) {
    const w = U.uWind.value, T = this.time + this.t0, sk = this.height / 1.7; let n = 0; const cap = (a: string, b: string, r: number) => { const c = this.caps[n++]!; this.world(a, c[0]); this.world(b, c[1]); c[2] = r * sk; }; cap('thigh_l', 'calf_l', 0.092); cap('thigh_r', 'calf_r', 0.092); cap('calf_l', 'foot_l', 0.066); cap('calf_r', 'foot_r', 0.066); cap('spine_03', 'neck_01', 0.105); { const c = this.caps[n++]!; this.world('neck_01', c[0]); this.world('head', c[1]); tv.copy(c[1]).sub(c[0]).normalize(); c[0].copy(c[1]).addScaledVector(tv, 0.045 * sk); c[1].addScaledVector(tv, 0.115 * sk); c[2] = 0.092 * sk; }
    const rf = tq.identity(); this.by.get('pelvis')!.getWorldQuaternion(rf); const pq = Qn(), gx = (0.7 + 0.5 * Math.sin(T * 1.7)) * w.z;
    this.each((c, tail) => {
      c.parent.getWorldQuaternion(pq); const p0 = tv.copy(c.lp[0]!).applyMatrix4(c.parent.matrixWorld).clone(); const lx = (p0.x - c.p0.x) * (tail ? 0.4 : 0.5), lz = (p0.z - c.p0.z) * (tail ? 0.4 : 0.5), lk = Math.min(1, (tail ? 0.028 : 0.022) / Math.max(1e-6, Math.hypot(lx, lz))), mvx = p0.x - c.p0.x - lx * lk, mvy = (p0.y - c.p0.y) * 0.8, mvz = p0.z - c.p0.z - lz * lk; /* 突進時衣料只落後一點，不會被扯成橫的 */ c.p0.copy(p0); let prev = p0, wq = pq.multiply(c.lq[0]!); const stiff = tail ? 0.035 : 0.10;
      for (let i = 0; i < c.x.length; i++) {
        const x = c.x[i]!, o = c.o[i]!, L = c.len[i]!, vx = x.x - o.x, vy = x.y - o.y, vz = x.z - o.z; o.copy(x); x.x += mvx; x.y += mvy; x.z += mvz; o.x += mvx; o.y += mvy; o.z += mvz; const D = tail ? 0.94 : 0.90, wp = 0.6 * (i + 1) / c.x.length; x.x += vx * D + w.x * gx * wp * 1.6 * h * h; x.y += vy * D + G * h * h * (tail ? 0.8 : 0.85); x.z += vz * D + w.y * gx * wp * 1.6 * h * h;
        const cp = c.lp[i + 1] ?? c.lp[i]!, rd = tv2.copy(cp).applyQuaternion(wq).normalize(); tv3.copy(prev).addScaledVector(rd, L); x.lerp(tv3, stiff * (1 - i * 0.22));
        for (let k = tail ? 4 : 0; k < (tail ? 6 : 4); k++) { const [a, b, r0] = this.caps[k]!, r = r0 + (tail ? 0.02 : 0.024), abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z, t = Math.max(0, Math.min(1.08, ((x.x - a.x) * abx + (x.y - a.y) * aby + (x.z - a.z) * abz) / (abx * abx + aby * aby + abz * abz || 1))), dx = x.x - a.x - abx * t, dy = x.y - a.y - aby * t, dz = x.z - a.z - abz * t, d = Math.hypot(dx, dy, dz); if (d < r && d > 1e-5) { const m = (r - d) / d; x.x += dx * m; x.y += dy * m; x.z += dz * m; } }
        const dx = x.x - prev.x, dy = x.y - prev.y, dz = x.z - prev.z, d = Math.hypot(dx, dy, dz) || 1, s = L / d; x.set(prev.x + dx * s, prev.y + dy * s, prev.z + dz * s); const gy = this.root.position.y + 0.03; if (x.y < gy) x.y = gy;
        if (!tail) { // 裙襬揚起的角度有上限；底下的大腿抬多高，衣料才跟著抬多高
          const ex = x.x - prev.x, ey = x.y - prev.y, ez = x.z - prev.z, eh = Math.hypot(ex, ez); let lim = 0.86 + i * 0.10; for (const q of [0, 1]) { const [a, b] = this.caps[q]!, hx = b.x - a.x, hz = b.z - a.z, hh = Math.hypot(hx, hz); if (hh > 0.05 && eh > 1e-4 && (hx * ex + hz * ez) / (hh * eh) > 0.35) lim = Math.max(lim, Math.atan2(hh, a.y - b.y) + 0.12); } const an = Math.atan2(eh, -ey); if (an > lim && eh > 1e-4) { const q = L * Math.sin(lim) / eh; x.set(prev.x + ex * q, prev.y - L * Math.cos(lim), prev.z + ez * q); if (x.y < gy) x.y = gy; } }
        else { const ex = x.x - prev.x, ey = x.y - prev.y, ez = x.z - prev.z, eh = Math.hypot(ex, ez), lim = 0.62 + i * 0.13; if (Math.atan2(eh, -ey) > lim) { const q = eh > 1e-4 ? L * Math.sin(lim) / eh : 0; x.set(prev.x + ex * q, prev.y - L * Math.cos(lim), prev.z + ez * q); } } // 髮束根部先往上拱再落下，角度放大一點就會整條豎到頭頂
        // 下一節的靜止方向跟著這一節轉
        const cur = tv.copy(x).sub(prev).normalize(); tq3.setFromUnitVectors(rd, cur); wq = Qn().copy(tq3).multiply(wq); if (c.lq[i + 1]) wq.multiply(c.lq[i + 1]!); prev = x;
      }
      if (p0.distanceToSquared(c.x[0]!) > 1.5) this.inited = false;
    });
  }
  // 髮束的軸線由布料解出，繞軸的扭轉則由根到尾逐節遞延。
  private tailTwist: THREE.Quaternion[] = [];
  private applyCloth(dt: number) {
    this.each((c, tail) => { c.parent.getWorldQuaternion(tq); const wq = Qn().copy(tq), inv = Qn(); let prev = tv.copy(c.lp[0]!).applyMatrix4(c.parent.matrixWorld).clone();
      for (let i = 0; i < c.b.length; i++) { inv.copy(wq).invert(); const rw = Qn().copy(wq).multiply(c.lq[i]!), cp = c.lp[i + 1] ?? c.lp[i]!, rd = tv2.copy(cp).applyQuaternion(rw).normalize(), cur = tv3.copy(c.x[i]!).sub(prev).normalize(); tq3.setFromUnitVectors(rd, cur); rw.premultiply(tq3);
        if (tail) {
          const last = this.tailTwist[i] ??= rw.clone();
          // 前一格的轉向帶到新的髮束軸線，只延遲扭轉，不能改變髮束長度。
          const axis = tv.copy(cp).normalize().applyQuaternion(last);
          last.premultiply(tq3.setFromUnitVectors(axis, cur));
          last.slerp(rw, 1 - Math.exp(-dt / (0.022 + i * 0.015)));
          rw.copy(last);
        }
        c.b[i]!.quaternion.copy(inv.multiply(rw)); wq.copy(rw); prev = c.x[i]!; } });
  }
  teleport() { this.hips = this.shoulders = NaN; this.inited = false; }
  dispose() { this.root.removeFromParent(); this.robe?.dispose(); this.robe = null; this.cm.mat.dispose(); }
}
void tm; void one;
