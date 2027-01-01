// 靜態場景材質：貼圖陣列＋公尺制 UV。同一個材質涵蓋牆、瓦、木、石、布，磨損與髒污由離地高度、朝向與世界雜訊決定。
import * as THREE from 'three';
import { LAYER } from './layers.ts';
import { FLAG_LINING } from './kit.ts';
import { see, SEE_BOX_PARS, SEE_ROOM } from './see.ts';
import { patch, U } from './shared.ts';

const L = LAYER;
export const TILE_PARS = /* glsl */`
precision highp sampler2DArray; uniform sampler2DArray tA,tN;
vec3 bumpN(vec3 N,vec3 q,vec2 uv,vec2 n,float k){ // 由 UV 導數求切線，免存 tangent
  vec3 dx=dFdx(q),dy=dFdy(q); vec2 du=dFdx(uv),dv=dFdy(uv); vec3 px=cross(dy,N),py=cross(N,dx); vec3 T=px*du.x+py*dv.x,B=px*du.y+py*dv.y; float m=1./sqrt(max(max(dot(T,T),dot(B,B)),1e-12));
  float z=sqrt(max(0.,1.-dot(n,n))); return normalize(T*m*n.x*k+B*m*n.y*k+N*max(z,.2)); }`;
export function tileMaterial(tiles: { a: THREE.Texture; n: THREE.Texture }, opt: { side?: THREE.Side; interior?: boolean } = {}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: opt.side ?? THREE.FrontSide, emissive: 0xffffff });
  return patch(mat, {
    key: 'tile' + (opt.interior ? 'i' : ''),
    uniforms: { tA: { value: tiles.a }, tN: { value: tiles.n }, uLamp: U.uLamp, uWin: U.uWin, uWet: opt.interior ? { value: 0 } : U.uWet, uMoss: opt.interior ? { value: 0 } : U.uMoss, uHero: U.uHero },
    vPars: `attribute vec4 aT; attribute vec4 aC; varying vec4 vT; varying vec4 vC; varying vec2 vM; varying vec3 vNw;\n#ifdef USE_INSTANCING_COLOR\n#endif`,
    vMain: `vT=aT; vC=aC; vM=uv; { vec3 n_=objectNormal;\n#ifdef USE_INSTANCING\n n_=mat3(instanceMatrix)*n_;\n#endif\n vNw=mat3(modelMatrix)*n_; }`,
    fPars: `${TILE_PARS}\n${SEE_BOX_PARS} uniform vec3 uHero; ${opt.interior ? 'uniform vec4 uRoom,uCut;' : ''} uniform float uLamp,uWet,uMoss; uniform vec3 uWin; varying vec4 vT; varying vec4 vC; varying vec2 vM; varying vec3 vNw; vec3 tTn; float tMoss,tWet; vec2 tNxy; vec4 tCol; bool tTri; float tLay; float tBand;`,
    fMap: /* glsl */`{ float code=floor(vT.x+.5);
  ${opt.interior ? `if(code>=${FLAG_LINING}.) code-=${FLAG_LINING}.; else { ${SEE_ROOM} ${see(true)} }` : see(false)}
  tTri=code>=64.; code=mod(code,64.); bool band=code>=32.; tLay=mod(code,32.); vec3 nw=normalize(vNw); float hgt=vT.z/40.;
  if(tTri){ vec3 b=pow(abs(nw),vec3(6.)); b/=b.x+b.y+b.z; vec3 q=vW*.42; tCol=texture(tA,vec3(q.zy,tLay))*b.x+texture(tA,vec3(q.xz,tLay))*b.y+texture(tA,vec3(q.xy,tLay))*b.z; vec2 n1=texture(tN,vec3(q.zy,tLay)).ra*2.-1.,n2=texture(tN,vec3(q.xz,tLay)).ra*2.-1.,n3=texture(tN,vec3(q.xy,tLay)).ra*2.-1.; tTn=vec3(0.,n1.y,n1.x)*b.x+vec3(n2.x,0.,n2.y)*b.y+vec3(n3.x,n3.y,0.)*b.z; tNxy=vec2(0.); }
  else { tCol=texture(tA,vec3(vM,tLay)); tNxy=texture(tN,vec3(vM,tLay)).ra*2.-1.;
    if(tLay<2.5){ /* 灰泥、土牆：疊一份轉向的取樣，抹痕才不會整面牆重複 */ vec2 u2=vec2(-vM.y,vM.x)*.71+.37; float mk=smoothstep(.34,.66,vn(vec2((vW.x+vW.z)*.83,vW.y*.9)+5.)); vec2 n2=texture(tN,vec3(u2,tLay)).ra*2.-1.; tCol=mix(tCol,texture(tA,vec3(u2,tLay)),mk); tNxy=mix(tNxy,vec2(n2.y,-n2.x),mk)*${opt.interior ? '.34' : '.9'}; ${opt.interior ? 'tCol.rgb=mix(tCol.rgb,textureLod(tA,vec3(vM,tLay),5.).rgb,.5);' : ''} } }
  ${opt.interior ? `if(tLay==${L.linen}.&&hgt>.02) tCol.rgb=mix(tCol.rgb,textureLod(tA,vec3(vM,tLay),7.).rgb,.5),tNxy*=.5; /* 裱布的牆面很大，織紋重複起來會變成一條條直紋 */` : ''}
  vec3 tint=pow(vC.rgb,vec3(2.2)); float wear=vC.a*2.; if(tLay==${L.plaster_worn}.) tCol.rgb=mix(tCol.rgb,vec3(dot(tCol.rgb,vec3(.35,.5,.15)))*vec3(1.08,1.02,.92),.62)*1.18; vec3 c=tCol.rgb*tint; float ep_=vT.w/50.; if(ep_>.5&&ep_<2.4) c*=${opt.interior ? '.7' : 'mix(.50,1.,uLamp)'};
  float big=fbm3(vW.xz*.23+vW.y*.31+11.), mid=vn(vec2(vW.x+vW.z,vW.y*1.3)*1.7);
  c*=.80+.40*big; c=mix(c,c*vec3(1.06,.99,.90),mid*.5);
  tBand=0.; if(band){ float s=fract(vM.y*${(0.9 / 0.21).toFixed(4)}), id=floor(vM.y*${(0.9 / 0.21).toFixed(4)}); tBand=smoothstep(.0,.16,s)-smoothstep(.84,1.,s)*.5; c*=(.50+.55*tBand)*(.82+.36*h21(vec2(id,floor(vM.x*3.)+7.))); tNxy.y+=(.5-s)*.35; }
  // 近地返潮與泥濺、雨痕
  float grime=exp(-hgt*2.6)*(.45+.9*vn(vW.xz*2.3+vW.y)), up=nw.y; bool isWall=abs(up)<.4;
  if(isWall&&wear>.1){ c=mix(c,c*vec3(.52,.50,.42),min(1.,grime*.75*min(wear,1.))); float streak=smoothstep(.62,.95,vn(vec2((vW.x+vW.z)*3.1,vW.y*.16)))*smoothstep(.0,1.8,hgt); c*=1.-${opt.interior ? '.05' : '.22'}*streak*min(wear,1.); }
  if(wear>1.5) c=mix(c,c*1.35+.012,.55*smoothstep(.35,.8,vn(vW.xz*5.+vW.y*7.))); // 稜邊磨亮
  tMoss=0.; bool stone=tLay==${L.block}.||tLay==${L.flag}.||tLay==${L.crazy}.||tLay==${L.brick}.||tLay==${L.clay}.||tLay==${L.rock}.||tLay==${L.cliff}.||tLay==${L.thatch}.;
  if(stone&&uMoss>0.){ float m=fbm3(vec2(vW.x+vW.y*(1.-abs(up))*.6,vW.z+vW.y*(1.-abs(up))*.6)*.9); tMoss=smoothstep(1.02-uMoss*.62,1.12-uMoss*.45,m+(tLay==${L.cliff}.? (vn(vW.xz*3.7+vW.y*5.1)-.5)*.42-.10 : 0.)+.17*max(up,0.)+.26*exp(-hgt*1.5)+(.30-dot(tCol.rgb,vec3(.33)))*1.1); c=mix(c,vec3(.085,.110,.040)*(.35+.6*mid+2.6*dot(tCol.rgb,vec3(.33))),tMoss*.66); /* 苔先長在石縫裡，石面的紋路要透出來 */ }
  tWet=uWet*(.35+.65*clamp(up+.35,0.,1.)); c*=1.-.42*tWet; diffuseColor.rgb=c;
}`,
    fRough: `roughnessFactor=clamp(mix(tCol.a,.92,tMoss),.16,1.); roughnessFactor=mix(roughnessFactor,roughnessFactor*.32+.05,tWet); if(tLay==${L.iron}.){ metalnessFactor=.75; roughnessFactor=clamp(roughnessFactor*.8,.2,1.); } if(tLay==${L.furn}.||tLay==${L.floor}.) roughnessFactor*=.72;`,
    fNormal: `if(!tTri) normal=bumpN(normal,-vViewPosition,vM,tNxy,1.0-.5*tMoss); else normal=normalize(normal+(viewMatrix*vec4(tTn,0.)).xyz*(1.1-.5*tMoss));`,
    fAO: `{ float ao_=vT.y/255.; ao_=ao_*ao_*.6+ao_*.4; reflectedLight.indirectDiffuse*=ao_; reflectedLight.indirectSpecular*=ao_*ao_; reflectedLight.directDiffuse*=mix(1.,ao_,.35);${opt.interior ? '' : ' reflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(mix(.45,1.8,tWet))); /* 遠處瓦稜的高光只有一個像素寬，不壓住會滿屋頂閃白點 */'} }`,
    fEmis: `{ float e_=vT.w/50.; totalEmissiveRadiance=vec3(0.); if(e_>.02){ float f_=.92+.08*sin(uTime*7.+vW.x*3.+vW.z*5.), w_=fbm3(vec2((vW.x+vW.z)*1.9,vW.y*2.3)),nv_=clamp(dot(normal,normalize(vViewPosition)),0.,1.); vec3 k_=vec3(0.),add_=vec3(0.);
      if(e_>2.4) { float q_=(e_-2.)*${opt.interior ? 'mix(.55,1.,uLamp)' : 'uLamp'}; k_=vec3(1.,.36,.10)*q_*(1.3+2.6*nv_); /* 紙燈籠：燭火在中央透出暖黃，邊緣是紙色 */ add_=vec3(1.9,.72,.17)*pow(nv_,3.)*q_*.46; } else if(e_>1.5) k_=vec3(1.,.62,.30)*2.6*${opt.interior ? 'mix(.5,1.,uLamp)' : 'uLamp'}; else k_=${opt.interior ? 'uWin*(.46+.32*w_)*(.84+.16*smoothstep(.5,2.4,vW.y))' : 'mix(vec3(.95,.45,.12),vec3(1.,.62,.27),smoothstep(.25,.75,w_))*(.45+.8*w_)*uLamp*2.6'}*e_;
      totalEmissiveRadiance=(diffuseColor.rgb*k_+add_)*f_; } }`,
  });
}
