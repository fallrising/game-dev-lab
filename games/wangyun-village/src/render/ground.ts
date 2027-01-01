// 地面：高度網格＋多層混合（草、土、石、泥、落葉、崖）；河水；草叢實例。
import * as THREE from 'three';
import type { Zone } from '../data/schema.ts';
import type { ZoneLayout } from '../sim/layout.ts';
import { ARENA, CREASE, MASON, RIVER_HALF, STEPS, brinkZ, fbm, hillFoot, streetZ, riverC, roadEW, roadNS, smooth, trailNearest, trailX, TRAIL_HALF, CLEARINGS } from '../sim/terrain.ts';
import { LAYER as L } from './layers.ts';
import { FOG, NOISE, patch, U } from './shared.ts';
import { TILE_PARS } from './tilemat.ts';
import { SEE_BANK, SEE_BOX_PARS } from './see.ts';

export const WATER_Y = -0.62;
type W4 = [number, number, number, number]; // 土、石、泥、落葉
const gaussAt = (x: number, z: number, cx: number, cz: number, r: number) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));
export function splat(kind: string, x: number, z: number, lay: ZoneLayout): W4 {
  const n = fbm(x * 0.55 + 3, z * 0.55), n2 = fbm(x * 0.16, z * 0.16 + 9);
  if (kind === 'village') {
    const e = (n - 0.5) * 2.2, road = 1 - smooth(1.7, 2.9, Math.abs(z - roadEW(x)) + e * 0.6), ns = z > 0 && z < 26 ? 1 - smooth(1.2, 2.2, Math.abs(x - roadNS(z)) + e * 0.5) : 0, tr = z < 0 ? 1 - smooth(0.7, 1.7, Math.abs(x - trailX(z)) + e * 0.5) : 0, pier = x > 26 && z > 0 && z < 13 ? 1 - smooth(0.8, 1.8, Math.abs(x - 31) + e * 0.4) : 0;
    let yard = 0; for (const b of lay.buildings) { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z, u = dx * c - dz * s, v = dx * s + dz * c; yard = Math.max(yard, (1 - smooth(0.4, 2.2, Math.max(Math.abs(u) - b.w / 2 - 0.4, Math.abs(v) - b.d / 2 - 0.9) + e * 0.7)) * (b.style === 'shrine' ? 0.3 : 0.9)); }
    const plaza = 1 - smooth(5.9, 7.4, Math.hypot(x, z) + e * 0.8), walk = Math.abs(x - STEPS.x) < 4 && z < -4 && z > -13 ? 1 - smooth(1.4, 2.0, Math.abs(x - STEPS.x) + e * 0.3) : 0, up = z < -18 && z > -22.5 ? 1 - smooth(4.2, 6.5, Math.abs(x) + e) : 0;
    const rd = Math.abs(z - riverC(x)), mud = 1 - smooth(RIVER_HALF - 0.2, RIVER_HALF + 1.7, rd + e * 0.6), tea = z > 24.5 && z < 38 && x > -17 && x < 11 ? 0.55 : 0, forest = Math.max(gaussAt(x, z, -33, 9, 8), gaussAt(x, z, 13, -27, 8), gaussAt(x, z, -11, -28, 6), gaussAt(x, z, -31, -20, 9), smooth(38, 46, Math.abs(x)), smooth(-32, -38, z)) * (0.6 + n);
    return [Math.min(1, Math.max(road, ns, tr, pier, yard * 0.85, tea)), Math.max(plaza, walk, up), mud, Math.min(1, forest)];
  }
  if (kind === 'trail') { const d = trailNearest(x, z).d, e = (n - 0.5) * 2.4, p = 1 - smooth(0.8, TRAIL_HALF + 0.2, d + e * 0.7), g = lay.terrain.ground, slope = Math.hypot(g(x + 0.7, z) - g(x - 0.7, z), g(x, z + 0.7) - g(x, z - 0.7)) / 1.4, old = smooth(-46, -52, z) * (1 - smooth(1.6, 3.4, d + e)), st = old * (1 - smooth(0.07, 0.15, slope)) * smooth(0.40, 0.50, fbm(x * 0.33 + 3, z * 0.33 + 8)), /* 古道石板只剩平處的殘片，坡上早已散進土裡 */ sp = gaussAt(x, z, -16.6, 18.2, 2.4), camp = 1 - smooth(6, 9.5, Math.hypot(x + 8, z + 28) + e); void CLEARINGS; return [Math.max(p, camp, old), st, sp, Math.min(1, smooth(0.35, 0.7, n2 + 0.2) * 0.9)]; }
  if (kind === 'mason') {
    const M = MASON, e = (n - 0.5) * 2.2, d = Math.abs(z - streetZ(x)), way = 1 - smooth(2.3, 3.2, d + e * 0.5), out = smooth(23, 28, x), pit = smooth(-16.4, -18.2, x + e * 0.5) * smooth(M.pit.x - 0.7, M.pit.x, x) * smooth(-21.5, -19.5, z) * (1 - smooth(9.4, 11, z)), foot = hillFoot(x) - z, edge = z - brinkZ(x);
    const plaza = Math.max(smooth(-6.2, -5.2, x) * (1 - smooth(4.0, 5.2, x + e * 0.3)) * smooth(-13, -12.2, z) * (1 - smooth(8.8, 10.4, z + e * 0.5)), 0), upper = x > M.up.x0 && x < M.up.x1 && z < M.up.z && z > M.up.back - 1, path = upper ? 1 - smooth(1.0, 1.9, Math.abs(z + 15.6) + e * 0.5) : 0;
    let yard = 0; for (const b of lay.buildings) { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; if (dx * dx + dz * dz > 90) continue; const u = dx * c - dz * s, v = dx * s + dz * c; yard = Math.max(yard, 1 - smooth(0.4, b.far ? 3.2 : 2.6, Math.max(Math.abs(u) - b.w / 2 - 0.4, Math.abs(v) - b.d / 2 - 0.9) + e * 0.7)); }
    const track = pit * (1 - smooth(0.5, 1.5, Math.abs(z + 0.6 + Math.sin(x * 0.4) * 1.1) + e * 0.4)), st = Math.max(way * (1 - out) * (x > -17.6 ? 1 : 0), plaza * (0.82 + 0.3 * (n - 0.5)), path * 0.9);
    return [Math.min(1, Math.max(yard * 0.85, upper ? 0.7 : 0, way * out * 0.95, track * 0.8, !upper && foot < 0.5 && edge < -0.3 && x > -17 && x < 22 ? 0.55 + 0.5 * e * 0.4 : 0)), Math.min(1, st * (1 - pit * 0.6)), pit * (0.72 + 0.42 * n) * (1 - track * 0.5), Math.min(1, smooth(0.42, 0.7, n2 + 0.12) * 0.9 * smooth(1, 5, Math.max(foot, edge)))];
  }
  const r = Math.hypot(x, z), ring = Math.abs(((r + 0.4) % 5.2) - 2.6); return [smooth(0.62, 0.72, n) * 0.6, 1 - smooth(ARENA.r - 1.5, ARENA.r + 0.6, r + (n - 0.5) * 3) * 0.9, 0, ring < 0.2 ? 0.2 : 0.35 * smooth(0.5, 0.8, n2)];
}
export function groundMaterial(tiles: { a: THREE.Texture; n: THREE.Texture }, kind: string): THREE.MeshStandardMaterial {
  const base = kind === 'arena' ? 'rock' : kind === 'trail' ? 'forest' : 'grass', stone = kind === 'arena' || kind === 'mason' ? 'flag' : kind === 'trail' ? 'block' : 'crazy', cl = 'cliff', mat = new THREE.MeshStandardMaterial({ roughness: 1 });
  return patch(mat, {
    key: 'ground' + kind, uniforms: { tA: { value: tiles.a }, tN: { value: tiles.n }, uWet: U.uWet },
    vPars: 'attribute vec4 aS; varying vec4 vS; varying vec3 vNw;', vMain: 'vS=aS; vNw=mat3(modelMatrix)*objectNormal;',
    fPars: /* glsl */`${TILE_PARS} ${kind === 'mason' ? SEE_BOX_PARS + ' uniform vec3 uHero;' : ''} uniform float uWet,uLamp; varying vec4 vS; varying vec3 vNw; vec2 tNxy; float tR,tPud; vec2 gU;
void cliffAt(vec2 q,float mid,float up,out vec4 c,out vec2 cn){ float rk=smoothstep(.36,.64,fbm3(q*.21+13.)); vec2 qr=mat2(.94,.34,-.34,.94)*q/7.4+.37; c=mix(texture(tA,vec3(q/3.6,${L[cl]}.)),texture(tA,vec3(qr,${L[cl]}.)),rk); cn=mix(texture(tN,vec3(q/3.6,${L[cl]}.)).ra,texture(tN,vec3(qr,${L[cl]}.)).ra,rk)*2.-1.;
    // 高度當唯一的岩層座標，入夜會形成橫跨山坡的等高條紋。橫向也取樣，混入被侵蝕的節理。
    vec2 fracture=q*vec2(.26,.49)+vn(q*.17)*1.7;
    float st=mix(vn(fracture),vn(mat2(.84,.54,-.54,.84)*q*.64),.24+.36*uLamp),dr=smoothstep(.55,.85,vn(vec2(q.x*1.5+vn(q*.5),q.y*.10)))*smoothstep(.2,.7,vn(q*.23+9.)),ms=smoothstep(.56,.78,mid*.7+vn(q*.33+4.)*.45+up*.25-.12); c.rgb*=mix(vec3(.50,.53,.55),vec3(.80,.74,.64),st)*mix(.78,1.12,vn(q*.11+21.)); c.rgb*=1.-.42*dr; c.rgb=mix(c.rgb,vec3(.072,.090,.042)*(.55+.9*mid),ms*.50*(.35+.65*smoothstep(.30,.62,vn(q*6.3)*.6+vn(q*17.)*.4))); }
vec2 rip(vec2 p){ vec2 o=vec2(0.); if(uWet<.05||length(vW-uEye)>22.) return o; for(int i=0;i<2;i++){ vec2 g=p*(2.3+float(i)*1.4)+float(i)*7.3,c=floor(g),r=fract(g)-.5; float k=h21(c+float(i)*13.),ph=fract(uTime*(1.1+.5*k)+k*7.); vec2 q=r-(vec2(h21(c+3.),h21(c+5.))-.5)*.45; float d=length(q),R=ph*.42; o+=q/max(d,1e-3)*sin((d-R)*70.)*smoothstep(.07,.0,abs(d-R))*(1.-ph); } return o*.55; } // 雨點打出的圈
void lay(float l,vec2 uv,float w,inout vec4 A,inout vec2 N,inout float H){ if(w<=.004) return; vec4 a=texture(tA,vec3(uv,l)); vec2 n=texture(tN,vec3(uv,l)).ra*2.-1.; float h=w+ (dot(a.rgb,vec3(.6,1.1,.3))-.35)*.55*w; float k=clamp((h-H*.0-(1.-w)*.55)*3.2,0.,1.)*step(.01,w); k=smoothstep(0.,1.,k); A=mix(A,a,k); N=mix(N,n,k); }`,
    fMap: /* glsl */`{ ${kind === 'mason' ? SEE_BANK : ''} vec2 p=vW.xz; vec4 s_=clamp(vS,0.,1.); /* 三角形邊緣的取樣點會落在三角形外，權重外插出界 */ vec3 nw=normalize(vNw); float big=fbm3(p*.12+5.), mid=fbm3(p*.75+2.);
  vec4 A=texture(tA,vec3(p/2.6,${L[base]}.)); vec4 A2=texture(tA,vec3(mat2(.8,.6,-.6,.8)*p/5.3,${L[base]}.)); float mm=smoothstep(.35,.65,vn(p*.31)); A=mix(A,A2,mm*.7); vec2 N=texture(tN,vec3(p/2.6,${L[base]}.)).ra*2.-1.;
  // 暗坡上反光仍按主紋的週期重複。第二層法線也要轉回同一切線空間再混合。
  mat2 turn=mat2(.8,.6,-.6,.8);
  vec2 altN=texture(tN,vec3(turn*p/5.3,${L[base]}.)).ra*2.-1.;
  N=mix(N,transpose(turn)*altN,mm*.7); float H=0.;
  ${kind === 'village' ? '{ float tf=smoothstep(.40,.58,fbm3(p*.85+vec2(20.,7.))); A.rgb*=mix(vec3(.60,.76,.42),vec3(.96,.98,.62),smoothstep(.3,.7,big))*mix(1.,.70,tf)*mix(vec3(1.),vec3(.50,.58,.46),smoothstep(20.,42.,length(p)))*(1.-.62*uLamp*smoothstep(22.,33.,length(p))); }' : kind === 'arena' ? 'A.rgb*=vec3(.86,.88,.9);' : kind === 'mason' ? 'A.rgb*=mix(vec3(.66,.74,.46),vec3(1.02,.94,.64),smoothstep(.3,.7,big))*mix(1.,.74,smoothstep(.42,.6,fbm3(p*.85+vec2(20.,7.))));' : 'A.rgb*=mix(vec3(.82,.92,.72),vec3(1.1,1.04,.86),big);'}
  lay(${L.litter}.,p/3.2,s_.w,A,N,H); lay(${kind === 'village' ? L.path : L.dirt}.,p/3.1,s_.x,A,N,H); ${kind === 'trail' ? `lay(${L.pebble}.,p/2.3,s_.x*.56*smoothstep(.46,.74,fbm3(p*.62+11.)),A,N,H); lay(${L.litter}.,p/2.7,s_.x*smoothstep(.42,.70,fbm3(p*.30+40.))*.72,A,N,H); A.rgb=mix(A.rgb,A.rgb*vec3(.62,.80,.40),smoothstep(.56,.74,fbm3(p*.42+70.))*.8*s_.x);` : ''} ${kind === 'mason' ? `{ /* 採石場：鑿平的岩床、踩實的石粉，石屑只在幾處成堆 */ float bed=smoothstep(.38,.58,fbm3(p*.19+3.)), chip=smoothstep(.55,.72,fbm3(p*.46+11.)); lay(${L.silt}.,p/3.,s_.z*.9,A,N,H); A.rgb=mix(A.rgb,A.rgb*vec3(1.16,1.07,.92)+.02,s_.z); lay(${L.rock}.,p/3.6,s_.z*bed*.96,A,N,H); lay(${L.pebble}.,p/1.1,s_.z*chip*.78,A,N,H); A.rgb*=mix(1.,.78+.4*mid,s_.z); }` : `lay(${L.silt}.,p/3.,s_.z*.8,A,N,H); lay(${L.pebble}.,p/2.,smoothstep(.55,1.,s_.z)*.9,A,N,H);`} lay(${L[stone]}.,p/${kind === 'arena' ? '3.' : '3.2'},s_.y,A,N,H); ${kind === 'trail' ? `lay(${L.litter}.,p/2.7,s_.y*smoothstep(.50,.72,fbm3(p*.36+22.))*.62,A,N,H); A.rgb=mix(A.rgb,A.rgb*vec3(.50,.68,.28)*1.1,s_.y*smoothstep(.45,.70,fbm3(p*.55+9.))*.75);` : ''}
  vec3 gn=abs(normalize(cross(dFdx(vW),dFdy(vW)))); float fw_=smoothstep(.66,.80,nw.y), steep=max(smoothstep(.80,.62,nw.y+(mid-.5)*.16),smoothstep(.60,.40,gn.y)*fw_); /* 面法線每個三角形跳一次，只在平滑法線量不出陡面的崖腳才用 */
  if(steep>.01){ vec3 b=mix(abs(nw),gn,gn.y<.6? fw_ : 0.); vec4 c,c2; vec2 cn,cn2; float bx=smoothstep(.36,.64,b.x/(b.x+b.z+1e-4)); cliffAt(vW.xy,mid,nw.y,c,cn); cliffAt(vW.zy,mid,nw.y,c2,cn2); c=mix(c,c2,bx); cn=mix(cn,cn2,bx); /* 兩個投影面要漸變相接，硬切會在崖面留一條直縫 */ A=mix(A,c,steep); N=mix(N,cn*1.15,steep); }
  ${kind === 'arena' ? 'float rr=length(p); if(rr<17.4){ float bnd=smoothstep(.34,.28,abs(rr-7.2))+smoothstep(.30,.24,abs(rr-14.6))+smoothstep(2.35,2.28,rr)*.6; vec4 bc=texture(tA,vec3(vec2(atan(p.x,p.y)*rr/1.6,rr/1.6),'+L.block+'.)); A.rgb=mix(A.rgb,bc.rgb*vec3(.62,.66,.70),clamp(bnd,0.,1.)); float cr=abs(vn(p*.42+3.)-.5); A.rgb*=mix(.45,1.,smoothstep(.0,.022,cr+ (vn(p*3.)-.5)*.012)); float mo=smoothstep(.52,.72,fbm3(p*.5+20.)+.18*smoothstep(8.,17.,rr)); A.rgb=mix(A.rgb,vec3(.055,.075,.035),mo*.62); }' : ''}
  // 石板原來只有一套固定比例。保留縫的位置，用兩個不同尺度的侵蝕、苔色打散週期。
  float pore = vn(p * 5.3 + 2.8);
  float wearStone = smoothstep(.38,.71,.46*mid + .36*big + .18*pore)*s_.y;
  A.rgb *= mix(vec3(1.),vec3(.79,.85,.81),wearStone);
  A.a = mix(A.a,.64,wearStone);
  ${kind === 'village' ? `
    // 井邊積濕，水腳過處留下斷續的兩排深色水痕，避開正中央的腳步。
    vec2 well = p - vec2(3.6,-3.2);
    float edge = length(well) + .54*(mid-.5) + .16*(pore-.5);
    float splash = 1.-smoothstep(1.04,1.86,edge);
    float trail = abs(abs(well.x+.09*sin(well.y*4.))-.51);
    float drops = (1.-smoothstep(.01,.18,trail))*smoothstep(.42,.72,pore)
                * smoothstep(1.,1.4,well.y)*(1.-smoothstep(5.5,6.,well.y));
    float damp = max(splash,drops*.72);
    A.rgb *= mix(vec3(1.),vec3(.50,.60,.61),damp);
    A.a = mix(A.a,.36,damp);
    // 東口碎石道兩側的車轍，進廣場後收掉。
    float rut = abs(abs(p.y-.12*sin(.45*p.x))-.68);
    float wheel = smoothstep(6.,11.,p.x)*(1.-smoothstep(.04,.23,rut))*s_.x;
    A.rgb *= 1.-wheel*(.07+.28*mid);
  ` : kind === 'trail' ? `
    float soil = smoothstep(.5,.77,mid*.62+pore*.38)*s_.x;
    A.rgb *= mix(vec3(1.),vec3(.79,.70,.56),soil);
  ` : kind === 'mason' ? `
    float chalk = s_.z*smoothstep(.45,.72,mid*.6+pore*.4);
    A.rgb = mix(A.rgb,vec3(.49,.44,.36),.22*chalk);
  ` : `
    // 石環中殘存的銅嵌線，缺口和磨蝕沿用石紋，在遠處用導數收邊。
    float groove = min(abs(rr-7.2),abs(rr-14.6));
    float aa = max(.005,fwidth(rr));
    float brass = (1.-smoothstep(.012,.025+aa,groove))*smoothstep(.25,.64,mid*.67+pore*.33);
    A.rgb=mix(A.rgb,vec3(.38,.24,.095),.70*brass);
    A.a=mix(A.a,.36,brass);
  `}
  float ed=s_.x*(1.-s_.x)*4.; A.rgb*=1.-.22*ed*mid; A.rgb*=.80+.42*big; tNxy=N; tR=A.a; tPud=uWet*smoothstep(.54,.68,fbm3(p*.42+31.)*(.72+.5*max(s_.x,s_.y)))*smoothstep(.93,.98,nw.y); A.rgb*=1.-.45*uWet; A.rgb=mix(A.rgb,A.rgb*.42,tPud); diffuseColor.rgb=A.rgb; gU=p/3.; }`,
    fRough: 'roughnessFactor=mix(clamp(tR,.35,1.),mix(.46,.11,tPud),uWet);', fNormal: 'normal=bumpN(normal,-vViewPosition,gU,tNxy*(1.-tPud)+tPud*.16*vec2(vn(vW.xz*8.+vec2(uTime*2.1,-uTime*1.3))-.5,vn(vW.zx*8.+vec2(-uTime*1.7,uTime*2.4)+17.)-.5)+rip(vW.xz)*uWet*(.25+.75*tPud),.9);',
    // 貼地看積水，倒映的是樹與屋腳而不是整片天光
    fAO: 'reflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(mix(9.,.55,uWet))); if(tPud>.01){ vec3 e_=normalize(uEye-vW); float sk=smoothstep(.16,.46,e_.y+(vn(vW.xz*vec2(1.7,2.3))-.5)*.10); reflectedLight.indirectSpecular*=mix(1.,.36+.52*sk,tPud); }',
  });
}
export function buildGround(zone: Zone, lay: ZoneLayout, tiles: { a: THREE.Texture; n: THREE.Texture }): THREE.Mesh[] {
  const [x0, z0, x1, z1] = zone.bounds, kind = zone.kind, m = 26, step = kind === 'arena' ? 0.4 : 0.55, X0 = x0 - m, Z0 = z0 - m, w = x1 - x0 + m * 2, d = z1 - z0 + m * 2, mat = groundMaterial(tiles, kind), out: THREE.Mesh[] = [];
  // 近處細、外圍粗：以非均勻座標軸達成
  const axis = (a: number, b: number, lo: number, hi: number, at: readonly number[] = []) => { const r: number[] = []; let x = a; while (x < b) { r.push(x); const o = Math.max(0, lo - x, x - hi); x += step * (1 + Math.min(4, o * 0.16)); } r.push(b); return at.length ? [...r.filter(v => at.every(q => Math.abs(q - v) > 0.11)), ...at].sort((p, q) => p - q) : r; }; // at：坎邊的座標，網格要剛好切在那裡
  const cut = kind === 'mason' ? CREASE : { x: [], z: [] }, xs = axis(X0, X0 + w, x0, x1, cut.x), zs = axis(Z0, Z0 + d, z0, z1, cut.z), nx = xs.length, nz = zs.length, tile = 64;
  for (let bz = 0; bz < nz - 1; bz += tile) for (let bx = 0; bx < nx - 1; bx += tile) {
    const cx = Math.min(tile, nx - 1 - bx), cz = Math.min(tile, nz - 1 - bz), n = (cx + 1) * (cz + 1), pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), sp = new Uint8Array(n * 4), idx: number[] = [], e = 0.25;
    for (let j = 0, i = 0; j <= cz; j++) for (let k = 0; k <= cx; k++, i++) {
      const x = xs[bx + k]!, z = zs[bz + j]!, g = lay.terrain.ground, y = g(x, z); pos.set([x, y, z], i * 3); const v = new THREE.Vector3(g(x - e, z) - g(x + e, z), 2 * e, g(x, z - e) - g(x, z + e)).normalize(); nrm.set([v.x, v.y, v.z], i * 3); const s = splat(kind, x, z, lay); sp.set(s.map(q => Math.max(0, Math.min(255, q * 255))), i * 4);
      if (j < cz && k < cx) { const a = i, b = i + cx + 1; (k + j) % 2 ? idx.push(a, b, a + 1, a + 1, b, b + 1) : idx.push(a, b, b + 1, a, b + 1, a + 1); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); geo.setAttribute('aS', new THREE.BufferAttribute(sp, 4, true)); geo.setIndex(idx); geo.computeBoundingSphere(); const me = new THREE.Mesh(geo, mat); me.receiveShadow = true; me.castShadow = kind !== 'village' && kind !== 'mason'; out.push(me);
  }
  return out;
}
/** 河面：順流的細波、岸邊浮沫、隨水深加濃。 */
export function buildRiver(lay: ZoneLayout): THREE.Mesh {
  const nu = 150, nv = 14, pos: number[] = [], dep: number[] = [], fl: number[] = [], idx: number[] = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const x = -74 + 148 * i / nu, z = riverC(x) + (j / nv * 2 - 1) * 5.0; pos.push(x, WATER_Y, z); dep.push(WATER_Y - lay.terrain.ground(x, z)); const s = Math.cos(x * 0.11) * 0.198; fl.push(1 / Math.hypot(1, s), s / Math.hypot(1, s)); if (i < nu && j < nv) { const a = i * (nv + 1) + j; idx.push(a, a + 1, a + nv + 2, a, a + nv + 2, a + nv + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(dep, 1)); g.setAttribute('aF', new THREE.Float32BufferAttribute(fl, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, waterMaterial()); m.userData.lamps = (m.material as THREE.Material).userData.lamps; m.receiveShadow = true; m.renderOrder = 2; return m;
}
export function waterMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.07, metalness: 0, transparent: true, envMapIntensity: 1.25 }), own = { uWL: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }, uWC: { value: Array.from({ length: 10 }, () => new THREE.Color()) } }; mat.userData.lamps = own;
  return patch(mat, { key: 'water', uniforms: { uRainK: U.uWet, ...own }, vPars: 'attribute float aD; attribute vec2 aF; varying float vDp; varying vec2 vF;', vMain: 'vDp=aD; vF=aF;', fPars: 'varying float vDp; varying vec2 vF; uniform float uRainK; uniform float uLamp; uniform vec4 uWL[10]; uniform vec3 uWC[10]; vec2 wN; float wF; float hW(vec2 p){ return vn(p*vec2(1.1,2.3))*.55+vn(p*vec2(2.9,4.7)+3.1)*.3+vn(p*vec2(6.,9.)+7.7)*.15; }',
    fMap: /* glsl */`{ vec2 f=vF; vec2 q=vec2(dot(vW.xz,f),dot(vW.xz,vec2(-f.y,f.x))); float t=uTime*.55; vec2 a=q-vec2(t,0.),b=q*1.7-vec2(t*1.5,.3*sin(t)); float e=.07; float h0=hW(a)+.6*hW(b),hx=hW(a+vec2(e,0.))+.6*hW(b+vec2(e,0.)),hy=hW(a+vec2(0.,e))+.6*hW(b+vec2(0.,e)); wN=vec2(h0-hx,h0-hy)/e*.055*smoothstep(60.,6.,length(vW-uEye)); wN=mat2(f.x,f.y,-f.y,f.x)*wN;
  if(uRainK>.05){ vec2 c=floor(vW.xz*3.),r=fract(vW.xz*3.)-.5; float k=h21(c),ph=fract(uTime*1.3+k); float d=length(r-(vec2(h21(c+3.),h21(c+5.))-.5)*.5); wN+=normalize(r+1e-4)*sin(d*50.-ph*30.)*smoothstep(.5*ph+.02,.5*ph-.06,d)*(1.-ph)*.35*uRainK; }
  float dp=max(vDp,0.); vec3 deep=vec3(.020,.050,.046),shal=vec3(.085,.115,.070); diffuseColor.rgb=mix(shal,deep,smoothstep(0.,.75,dp)); float sh=vn(vec2(q.x*1.4-t*1.8,q.y*5.)); wF=smoothstep(.17,.02,dp+ (sh-.5)*.12)*smoothstep(.35,.75,sh)*.55; float cres=smoothstep(.84,.95,hW(a*.9+vec2(9.,1.)))*.10; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.78,.76),wF+cres); diffuseColor.a=smoothstep(-.02,.13,dp)*mix(.72,.97,smoothstep(0.,.6,dp)); }`,
    fRough: 'roughnessFactor=mix(.06,.6,wF);', fNormal: 'normal=normalize((viewMatrix*vec4(normalize(vec3(wN.x,1.,wN.y)),0.)).xyz);',
    // 水裡的燈影：沿岸每盞燈各拉出一道隨波碎開的光，不佔真正的光源
    fEmis: /* glsl */`if(uLamp>.02){ vec3 V=normalize(vW-uEye), R=reflect(V,normalize(vec3(wN.x*1.7,1.,wN.y*1.7))); vec3 g=vec3(0.); for(int i=0;i<10;i++){ if(uWL[i].w<=0.) continue; vec3 L=uWL[i].xyz-vW; float d=length(L), c=max(dot(R,L/d),0.); g+=uWC[i]*uWL[i].w*(pow(c,380.)*2.2+pow(c,46.)*.13)/(1.+d*.10); } totalEmissiveRadiance+=g*uLamp*(.12+.88*pow(1.-abs(V.y),2.5))*(1.-wF); }` });
}
export function waterLamps(m: THREE.Mesh, lamps: readonly { x: number; y: number; z: number; c: string; i: number; halo?: boolean }[]) {
  const u = m.userData.lamps as { uWL: { value: THREE.Vector4[] }; uWC: { value: THREE.Color[] } }, near = lamps.filter(l => l.halo !== false && l.y > WATER_Y && Math.abs(l.z - riverC(l.x)) < 17).sort((a, b) => Math.abs(a.z - riverC(a.x)) - Math.abs(b.z - riverC(b.x)));
  u.uWL.value.forEach((v, i) => { const l = near[i]; if (!l) { v.w = 0; return; } v.set(l.x, l.y, l.z, Math.min(1.6, 0.35 + l.i * 0.12)); u.uWC.value[i]!.set(l.c); });
}
/** 鏡頭退進山壁裡時，從背面看地形什麼都沒有，腳底以下會露出一塊天空。這時多鋪一層暗的土石：跟著地形走，但最高只到主角腳底，山體裡面就成了一片平地。 */
const PIT = new THREE.ShaderMaterial({ toneMapped: false, uniforms: Object.fromEntries((['uHero', 'uFog', 'uFogCol', 'uFogSun', 'uSunDir', 'uEye', 'uFogMax', 'uTime'] as const).map(k => [k, U[k]])), vertexShader: 'uniform vec3 uHero; varying vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; vP.y=min(vP.y,uHero.y-.05)-.04; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }',
  fragmentShader: `${NOISE}\n${FOG}\nvarying vec3 vP; void main(){ float n=fbm3(vP.xz*1.7); gl_FragColor=vec4(applyMist(mix(vec3(.055,.049,.040),vec3(.135,.122,.100),n)*(.2+dot(uFogCol,vec3(.45))),vP),1.); }` });
export function pitOf(ms: THREE.Mesh[]): THREE.Group { const g = new THREE.Group(); g.visible = false; for (const m of ms) { const b = new THREE.Mesh(m.geometry, PIT); b.position.copy(m.position); b.frustumCulled = false; g.add(b); } return g; }
