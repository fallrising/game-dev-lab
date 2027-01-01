// 植被：葉片圖集材質（風、背光、alpha-to-coverage）與實例池。玩家移動時依距離重排高低模與草叢。
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Zone } from '../data/schema.ts';
import type { Plant, ZoneLayout } from '../sim/layout.ts';
import { fbm, MASON } from '../sim/terrain.ts';
import { LAYER } from './layers.ts';
import { SIGHT } from './see.ts';
import { patch, U } from './shared.ts';
import { TILE_PARS } from './tilemat.ts';
import { splat } from './ground.ts';
import type { TierSpec } from './gfx.ts';

const WINDV = (k: string) => `{ vec4 o_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\n o_=instanceMatrix*o_;\n#endif\n vec3 w_=(modelMatrix*o_).xyz; vec3 q_=windAt(w_,${k});\n#ifdef USE_INSTANCING\n q_=transpose(mat3(instanceMatrix))*q_/dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz);\n#endif\n transformed+=q_; }`;
/** 鏡頭到主角之間、以及貼近鏡頭的枝葉以網點溶掉，不擋視線。 */
const FADE = /* glsl */`if(uHero.y>-50.){
  vec3 e=cameraPosition, s=uHero+vec3(0.,1.05,0.)-e;
  float along=dot(vW-e,s)/max(.001,dot(s,s)), t=clamp(along,0.,1.);
  // 枝條會伸到人的肩側。逐像素投影到人身，不讓貼身的多層花葉因深度衰減重新合攏。
  vec3 silhouette=(vW-e-s*along)/max(.18,along);
  silhouette.y-=clamp(silhouette.y,-.69,.51);
  float body=(1.-smoothstep(.30,.53,length(silhouette)))*(1.-smoothstep(1.,1.035,along));
  // 草坡上葉叢可能比人還高。往下多讓到膝蓋，越過主角後的草和樹仍保持完整。
  vec3 o=vW-(e+s*t); o.y*=o.y<0.?.66:1.;
  float r=mix(1.5,.95,t), f=(1.-smoothstep(r*.56,r,length(o)))*(1.-smoothstep(.93,1.,t));
  f=max(f,max(body,1.-smoothstep(.9,2.1,length(vW-e))));
  // 無 MSAA 時透明度不會減少覆蓋的像素。完全擋住的部分必須確實丟棄。
  float g=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  if(f>.5+.49*g) discard;
  diffuseColor.a*=1.-f;
}`;
/** 葉片面剛好側對鏡頭時會變成一條亮線：漸漸溶掉，讓前後的葉團接上。 */
const EDGE = `{ vec3 gx=cross(dFdx(vW),dFdy(vW)); float el=abs(dot(normalize(gx+1e-9),normalize(cameraPosition-vW))); float ef=smoothstep(.06,.34,el); float eg=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); diffuseColor.a*=clamp(ef*1.15+(eg-.5)*.22*step(ef,.98),0.,1.); if(diffuseColor.a<.03) discard; }`;
/** 竹子不擋路：主角走進去，竿子連葉往兩旁彎開，離開就彈回來。aBend 只有竹子的網格才有，其他樹讀到 0。 */
const BEND = `
#ifdef USE_INSTANCING
 if(aBend>.5){ vec2 b_=instanceMatrix[3].xz-uHero.xz; float s_=length(instanceMatrix[1].xyz), l_=length(b_), y_=transformed.y*s_, k_=smoothstep(1.15,.2,l_)*step(abs(instanceMatrix[3].y-uHero.y),2.5); vec2 o_=(l_>.02?b_/l_:vec2(1.,0.))*k_*(.52*smoothstep(0.,1.,y_)+.10*max(0.,y_-1.)); transformed+=transpose(mat3(instanceMatrix))*vec3(o_.x,-k_*.05*max(0.,y_-1.),o_.y)/(s_*s_); }
#endif
`;
export function leafMaterials(atlas: THREE.Texture, nmap: THREE.Texture) {
  const sway = WINDV('color.b,color.a*.34'), push = `{ vec4 h_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\n h_=instanceMatrix*h_; vec2 dh=h_.xz-uHero.xz; float k_=smoothstep(.75,.15,length(dh))*step(abs(h_.y-uHero.y),1.1)*color.a; vec2 pd=normalize(dh+1e-4)*k_*.45; vec3 pl=transpose(mat3(instanceMatrix))*vec3(pd.x,-k_*.18,pd.y); transformed+=pl/dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz); float lo=0.; for(int i=0;i<6;i++){ vec4 f=uFoes[i]; if(f.w>.01) lo=max(lo,f.w*smoothstep(3.2,.9,length(instanceMatrix[3].xz-f.xz))); } transformed.y*=1.-.62*lo;\n#endif\n }`;
  const mk = (grass: boolean) => patch(new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.78, side: THREE.DoubleSide, vertexColors: true, alphaToCoverage: true }), {
    key: 'leaf' + grass, uniforms: { tNl: { value: nmap }, uWet: U.uWet, uHero: U.uHero, uFoes: U.uFoes }, vPars: `uniform vec3 uHero; uniform vec4 uFoes[6]; varying float vH; ${grass ? '' : 'attribute float aBend;'}`, vMain: `vH=position.y; ${sway} ${grass ? push : BEND}`,
    fPars: 'uniform sampler2D tNl; uniform float uWet; uniform vec3 uHero; varying float vH; float lAo; float lDap=1.,lSun=1.;',
    fMap: `{ vec2 ts=vec2(textureSize(map,0)); vec2 dx=dFdx(vMapUv*ts),dy=dFdy(vMapUv*ts); float mip=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); float a=diffuseColor.a*(1.+mip*.28); ${grass ? '' : '{ float fr=clamp(mip-.9,0.,1.6)/1.6, lv=clamp(8.4-mip,3.6,7.4), f0=exp2(floor(lv)), n1=mix(vn(vMapUv*f0+vW.xy*.7),vn(vMapUv*f0*2.+vW.xy*.7+5.),fract(lv)), n2=vn(vMapUv*f0*2.7+9.); float n=n1*.65+n2*.35; a-=fr*.80*smoothstep(.52,.24,n); lDap=mix(1.,.62+.76*n,fr); lSun=mix(1.,.10+1.35*smoothstep(.34,.68,n1*.5+n2*.5),fr); }'} /* 遠看貼圖糊成一片：補回疏密與深淺，顆粒固定佔 4–6 個像素 */ float fw=max(fwidth(a),.0001); diffuseColor.a=clamp((a-.42)/fw+.5,0.,1.); if(diffuseColor.a<.03) discard; ${FADE} ${grass ? '' : EDGE} }`,
    fRough: 'roughnessFactor=mix(.72,.38,uWet);',
    fNormal: `{ vec3 n0=normalize(vNormal); vec3 tx=texture2D(tNl,vMapUv).xyz*2.-1.; vec3 sv=(viewMatrix*vec4(uSunDir,0.)).xyz; normal=normalize(n0+vec3(tx.xy*.55,0.)+sv*${grass ? '.55' : '.42'}); }`,
    fEnd: '',
  });
  const fix = (m: THREE.MeshStandardMaterial, grass: boolean) => { const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `{ float big=fbm3(vW.xz*.09+3.), t=vColor.g; vec3 c=diffuseColor.rgb; c*=.72+.62*t; c=mix(c,c*vec3(1.28,1.10,.62),smoothstep(.52,.86,big)*.75); c=mix(c,c*vec3(.78,.96,.86),smoothstep(.5,.2,big)*.7); c*=(1.-.25*uWet)*lDap; lAo=vColor.r; ${grass ? 'lAo*=mix(.45,1.,smoothstep(0.,.35,vH));' : ''} diffuseColor.rgb=c; }`).replace('#include <lights_pars_begin>', THREE.ShaderChunk.lights_pars_begin.replace('max( pow( lightDistance, decayExponent ), 0.01 )', 'max( pow( lightDistance, decayExponent ), 5.0 )') /* 貼著燈籠的葉子不會亮成火 */).replace('#include <aomap_fragment>', '{ float a_=lAo*lAo; reflectedLight.indirectDiffuse*=a_; reflectedLight.directDiffuse*=lSun*mix(.34,1.,smoothstep(.30,.85,lAo)); { vec3 sv=(viewMatrix*vec4(uSunDir,0.)).xyz; float bs=max(0.,-dot(normalize(vViewPosition),sv)); bs*=bs; reflectedLight.directDiffuse*=mix(vec3(1.),vec3(.52,.46,.22),bs); } /* 逆光：透下來的是暗綠金，不是反光 */ reflectedLight.indirectSpecular*=a_*.5; reflectedLight.directSpecular*=lSun*lAo*mix(.16,.6,uWet); /* 葉卡是一整片平面，高光照單全收就成了發白的紙片 */ }'); }; };
  const leaf = mk(false), grass = mk(true); fix(leaf, false); fix(grass, true);
  const depth = patch(new THREE.MeshDepthMaterial({ map: atlas, alphaTest: 0.45, side: THREE.DoubleSide, depthPacking: THREE.RGBADepthPacking }), { key: 'leafD', vPars: 'attribute vec4 color;', vMain: sway });
  return { leaf, grass, depth };
}
export function trunkMaterial(tiles: { a: THREE.Texture; n: THREE.Texture }): THREE.MeshStandardMaterial {
  return patch(new THREE.MeshStandardMaterial({ roughness: 1 }), { key: 'trunk', uniforms: { tA: { value: tiles.a }, tN: { value: tiles.n }, uWet: U.uWet, uMoss: U.uMoss, uHero: U.uHero }, vPars: 'uniform vec3 uHero; attribute float aBend; attribute vec4 color; attribute vec4 aC; attribute float aL; varying vec4 vC; varying vec2 vM; varying float vL,vAo,vY,vCane;', vMain: `vC=aC; vM=uv; vL=aL; vAo=color.r; vY=position.y; vCane=aBend; ${WINDV('color.b,color.a*.34')} ${BEND}`,
    fPars: `${TILE_PARS} uniform float uWet,uMoss,uSeeK; uniform vec4 uSee; uniform vec3 uHero; varying vec4 vC; varying vec2 vM; varying float vL,vAo,vY,vCane; vec4 tCol; vec2 tNxy;`, fMap: `{ if(uSeeK>.01){ ${SIGHT} float f_=localFade*(vCane>.5?1.:vColor.r-1.); if(f_*uSeeK>fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*.96+.02) discard; } float l=floor(vL+.5); tCol=texture(tA,vec3(vM,l)); tNxy=texture(tN,vec3(vM,l)).ra*2.-1.; vec3 c=tCol.rgb*pow(vC.rgb,vec3(2.2)); float m=smoothstep(1.05-uMoss*.7,1.2-uMoss*.5,fbm3(vW.xz*2.+vW.y*.8)+.5*exp(-max(vY,0.)*.7)); if(l<${LAYER.linen}.-.5||l>${LAYER.linen}.+.5) c=mix(c,vec3(.075,.11,.035),m*.6); diffuseColor.rgb=c*(1.-.35*uWet)/vColor.rgb; }`,
    fRough: 'roughnessFactor=mix(tCol.a,tCol.a*.45,uWet);', fNormal: 'normal=bumpN(normal,-vViewPosition,vM,tNxy,1.);', fAO: '{ float a_=vAo*vAo; reflectedLight.indirectDiffuse*=a_; reflectedLight.indirectSpecular*=a_*a_; }' });
}
interface Species { trunk?: THREE.BufferGeometry; leaf?: THREE.BufferGeometry; trunk_lo?: THREE.BufferGeometry; leaf_lo?: THREE.BufferGeometry }
/** 量化座標先轉回浮點，否則套用節點矩陣時會被裁在 ±1。 */
export function floatGeo(src: THREE.BufferGeometry): THREE.BufferGeometry { const g = src.clone(); for (const k of ['position', 'normal']) { const at = g.getAttribute(k); if (!at) continue; const b = new Float32Array(at.count * 3); for (let i = 0; i < at.count; i++) { b[i * 3] = at.getX(i); b[i * 3 + 1] = at.getY(i); b[i * 3 + 2] = at.getZ(i); } g.setAttribute(k, new THREE.BufferAttribute(b, 3)); } return g; }
export function speciesOf(g: GLTF): Record<string, Species> {
  const out: Record<string, Species> = {}; g.scene.updateMatrixWorld(true);
  g.scene.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const nm = (m.userData.name as string) ?? m.name, mt = /^(.*?)\/?(trunk_lo|leaf_lo|trunk|leaf)$/.exec(nm); if (!mt) return; const geo = floatGeo(m.geometry).applyMatrix4(m.matrixWorld), sp = (out[mt[1]!] ??= {}), k = mt[2] as keyof Species;
    if (k.startsWith('trunk')) { const n = geo.getAttribute('position').count, bam = mt[1]!.startsWith('bamboo'), pine = /pine/.test(mt[1]!), aC = new Uint8Array(n * 4), aL = new Float32Array(n), uv = geo.getAttribute('uv'), q = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const node = bam ? uv.getY(i) : 0; aL[i] = bam ? LAYER.linen : pine ? LAYER.bark_pine : LAYER.bark; aC.set(bam ? (node > 0.5 ? [150, 146, 112, 255] : [92, 116, 58, 255]) : /plum/.test(mt[1]!) ? [120, 100, 92, 255] : [226, 214, 200, 255], i * 4); q[i * 2] = uv.getX(i) * 1; q[i * 2 + 1] = bam ? geo.getAttribute('position').getY(i) : uv.getY(i) / (pine ? 1.1 : 1.3); } geo.setAttribute('uv', new THREE.BufferAttribute(q, 2)); geo.setAttribute('aC', new THREE.BufferAttribute(aC, 4, true)); geo.setAttribute('aL', new THREE.BufferAttribute(aL, 1)); }
    if (mt[1]!.startsWith('bamboo')) geo.setAttribute('aBend', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count).fill(1), 1)); sp[k] = geo; }); return out;
}
interface Pool { mesh: THREE.InstancedMesh; n: number }
interface Tree extends Item { m: THREE.Matrix4; /** 淡出程度 */ v: number; at: Pool | null; i: number }
/** 樹幹的中軸：由根往上每四分之一公尺取一點（跟著主幹走，不被枝條帶偏），歪脖子樹也算得準；大枝另外每半公尺取一點，免得主幹沒擋到、一截橫枝卻杵在鏡頭前。 */
const spines = new WeakMap<THREE.BufferGeometry, { x: number; y: number; z: number; r: number }[]>();
function spineOf(g: THREE.BufferGeometry) {
  let s = spines.get(g); if (s) return s; s = []; const p = g.getAttribute('position'); let cx = 0, cz = 0;
  for (let y = 0; y < 4; y += 0.25) { let n = 0, sx = 0, sz = 0; for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - y) < 0.3 && Math.hypot(p.getX(i) - cx, p.getZ(i) - cz) < 0.75) { n++; sx += p.getX(i); sz += p.getZ(i); } if (!n) { if (s.length) break; continue; } cx = sx / n; cz = sz / n; let r = 0; for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i) - cx, p.getZ(i) - cz); if (Math.abs(p.getY(i) - y) < 0.3 && d < 0.75) r += d / n; } s.push({ x: cx, y, z: cz, r: Math.min(0.5, r) }); }
  const limb = new Map<string, number[]>(), main = s.slice(); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = main[Math.min(main.length - 1, Math.round((y - (main[0]?.y ?? 0)) / 0.25))]; if (y > 9 || (q && y < 4 && Math.hypot(x - q.x, z - q.z) < q.r * 1.6 + 0.12)) continue; const k = `${Math.round(x * 2)},${Math.round(y * 2)},${Math.round(z * 2)}`, c = limb.get(k) ?? [0, 0, 0, 0]; c[0]! += x; c[1]! += y; c[2]! += z; c[3]!++; limb.set(k, c); }
  for (const [x, y, z, n] of limb.values() as Iterable<[number, number, number, number]>) s.push({ x: x / n, y: y / n, z: z / n, r: 0.1 });
  spines.set(g, s); return s;
}
const VA = new THREE.Vector3(), VB = new THREE.Vector3(), VC = new THREE.Vector3();
type Mats = ReturnType<typeof leafMaterials> & { trunk: THREE.MeshStandardMaterial };
export interface Item { sp: string; x: number; y: number; z: number; s: number; rot: number; tx: number; tz: number }
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), SC = new THREE.Vector3();
/** 一格（六公尺見方）草花種到哪裡了：第幾株、亂數走到哪。 */
interface Bed { cx: number; cz: number; i: number; s: number; out: Item[] }
const PLOT = 6, plotKey = (cx: number, cz: number) => (cx + 4096) * 8192 + cz + 4096;
/** 由近到遠的四周各格。 */
const AROUND = Array.from({ length: 169 }, (_, i) => [Math.floor(i / 13) - 6, i % 13 - 6] as const).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
export class Flora {
  group = new THREE.Group(); private pools = new Map<string, Pool>(); trees: Tree[] = []; private boles: Tree[] = []; private cells = new Map<number, Item[]>(); private bed: Bed | null = null; private full = -1; /** 眼前還沒種到的格子，近的排在最後（先拿） */ private want: { cx: number; cz: number }[] = []; private last = new THREE.Vector3(1e9, 0, 0); private fr = new THREE.Frustum(); private lastDir = new THREE.Vector3(); private sph = new THREE.Sphere();
  constructor(private sp: Record<string, Species>, private mats: Mats, private spec: () => TierSpec, private zone: Zone, private lay: ZoneLayout, private seed = 1) {}
  private pool(key: string, geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, cast: boolean): Pool { let p = this.pools.get(key); if (!p) { const im = new THREE.InstancedMesh(geo, mat, cap); im.count = 0; im.frustumCulled = false; im.castShadow = cast; im.receiveShadow = true; if (mat !== this.mats.trunk) im.customDepthMaterial = this.mats.depth; else { im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); im.instanceColor.setUsage(THREE.DynamicDrawUsage); } im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(im); p = { mesh: im, n: 0 }; this.pools.set(key, p); } return p; }
  static mat(i: Item, m = new THREE.Matrix4()) { return m.compose(P.set(i.x, i.y, i.z), Q.setFromEuler(E.set(i.tx, i.rot, i.tz)), SC.set(i.s, i.s, i.s)); }
  add(i: Item) { const t: Tree = { ...i, m: Flora.mat(i), v: 0, at: null, i: 0 }; this.trees.push(t); if (this.sp[i.sp]?.trunk && !i.sp.startsWith('bamboo')) this.boles.push(t); }
  /** 每格更新：樹幹擋在鏡頭與主角之間、或貼在鏡頭前，更新局部遮擋的淡入淡出係數。 */
  veil(eye: THREE.Vector3, hero: THREE.Vector3, dt: number, on: boolean) {
    const dirty = new Set<Pool>(), k = Math.min(1, dt * 7), kIn = Math.min(1, dt * 20); /* 淡掉要快（流光時鏡頭一格就甩出半公尺），長回來可以慢 */ VA.copy(hero); VA.y += 1.05; VB.copy(VA).sub(eye); const L = Math.max(0.01, VB.lengthSq());
    for (const t of this.boles) {
      let to = 0; if (on && Math.hypot(t.x - eye.x, t.z - eye.z) < 11) for (const q of spineOf(this.sp[t.sp]!.trunk!)) { VC.set(q.x, q.y, q.z).applyMatrix4(t.m).sub(eye); const r = q.r * t.s, u = Math.max(0, VC.dot(VB) / L); if (VC.length() - r < 0.8 || (u < 1.02 && VC.addScaledVector(VB, -u).length() - r < 0.5)) { to = 1; break; } }
      if (to === t.v) continue; t.v += (to - t.v) * (to > t.v ? kIn : k); if (Math.abs(to - t.v) < 0.01) t.v = to; if (t.at) { t.at.mesh.instanceColor!.setXYZ(t.i, 1 + t.v, 1 + t.v, 1 + t.v); dirty.add(t.at); }
    } for (const p of dirty) p.mesh.instanceColor!.needsUpdate = true;
  }
  /** 樹根落在腳下最低的一側，斜坡與崖壁上才不會露出平切的樹腳。 */
  private root(x: number, z: number, s: number) { const G = this.lay.terrain.ground, c = G(x, z), r = 0.42 * s; return Math.max(c - 1.1, Math.min(c, G(x + r, z), G(x - r, z), G(x, z + r), G(x, z - r))); }
  plant(p: Plant, sp: string, sink = 0.05) { this.add({ sp, x: p.x, y: this.root(p.x, p.z, p.s) - sink, z: p.z, s: p.s, rot: p.rot, tx: Math.sin(p.rot * 7) * 0.04, tz: Math.cos(p.rot * 5) * 0.04 }); }
  /** 種一格草與野花，密度由地表混合權重決定。一格要查地形上千次，一口氣種好幾格會頓一下，所以最多試 most 株就停，下次接著種；種滿了回傳真。 */
  private sow(bed: Bed, most: number): boolean {
    const kind = this.zone.kind, T = this.lay.terrain, S = PLOT, { cx, cz, out: c } = bed, tries = kind === 'interior' ? 0 : kind === 'arena' ? 30 : 210, r = () => { let s = bed.s; s = Math.imul(s ^ (s >>> 15), 2246822519) ^ Math.imul(s ^ (s >>> 13), 3266489917); bed.s = s ^= s >>> 16; return (s >>> 0) / 4294967296; };
    for (const end = Math.min(tries, bed.i + most); bed.i < end; bed.i++) {
      const x = (cx + r()) * S, z = (cz + r()) * S, w = splat(kind, x, z, this.lay), mason = kind === 'mason', bare = mason ? Math.max(w[0] * 0.92, w[1] * 1.3, w[2] * 1.12) : Math.max(w[0], w[1], w[2] * 0.8), n = fbm(x * 0.22 + 4, z * 0.22), y = T.ground(x, z); if (y < -0.5) { if (kind === 'village' && w[2] > 0.3 && y > -0.95 && r() < 0.30 && fbm(x * 0.3, z * 0.3) > 0.48) c.push({ sp: 'reed', x, y: y - 0.05, z, s: 0.7 + r() * 0.5, rot: r() * 6.28, tx: 0, tz: 0 }); continue; }
      // 採石場車轍不能排一行草。保留牆根與不規則石縫裡的小簇。
      if (mason && x < -17 && x > MASON.pit.x + 1 && z > MASON.pit.z0 + 1 && z < MASON.pit.z1 - 1) {
        const seam = Math.abs(fbm(x * 0.47, z * 0.62) - 0.52);
        if (seam > 0.035 || Math.abs(z + 0.6 + Math.sin(x * 0.4) * 1.1) < 1.35) continue;
      }
      const tuft = kind === 'village' || mason ? fbm(x * 0.85 + 20, z * 0.85 + 7) : 1; if (r() < bare * 1.15 || r() > (kind === 'village' || mason ? Math.min(1.25, Math.max(0.05, (tuft - 0.43) * 6.5)) * (0.45 + n * 0.9) : 0.30 + n * 1.1)) continue; const nyx = T.ground(x + 0.3, z) - T.ground(x - 0.3, z), nyz = T.ground(x, z + 0.3) - T.ground(x, z - 0.3); if (Math.hypot(nyx, nyz) > 0.75) continue;
      if (this.lay.buildings.some(b => { const cc = Math.cos(b.rot), ss = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; return Math.abs(dx * cc - dz * ss) < b.w / 2 + 0.5 && Math.abs(dx * ss + dz * cc) < b.d / 2 + 0.95; })) continue;
      const q = r(), wood = w[3], sp = wood > 0.5 && q < 0.22 ? 'fern' : n > 0.62 && q < 0.10 ? 'flower' : q < 0.16 ? 'weed' : q < 0.55 ? 'grass_b' : 'grass_a'; c.push({ sp, x, y: y - 0.02, z, s: (sp === 'fern' ? 0.7 : 0.62) + r() * 0.65 + (kind === 'trail' ? 0.12 : 0), rot: r() * 6.28, tx: -nyz * 0.8, tz: nyx * 0.8 });
    } if (bed.i < tries) return false; this.cells.set(plotKey(cx, cz), c); if (this.bed === bed) this.bed = null; return true;
  }
  private dig(cx: number, cz: number): Bed { return { cx, cz, i: 0, s: (cx * 73856093) ^ (cz * 19349663) ^ this.seed, out: [] }; }
  private plot(cx: number, cz: number): Item[] { const c = this.cells.get(plotKey(cx, cz)); if (c) return c; const q = this.bed, b = q && q.cx === cx && q.cz === cz ? q : this.dig(cx, cz); this.sow(b, Infinity); return b.out; }
  /** 每幀在四周由近到遠多種幾株，轉身、往前走時眼前已經是現成的。 */
  private grow(focus: THREE.Vector3, R: number) {
    const cx = Math.floor(focus.x / PLOT), cz = Math.floor(focus.z / PLOT), at = plotKey(cx, cz); if (!this.bed) { if (this.full === at) return; const q = AROUND.find(([a, b]) => Math.hypot(Math.max(0, Math.abs(a) - 1), Math.max(0, Math.abs(b) - 1)) * PLOT < R && !this.cells.has(plotKey(cx + a, cz + b))); if (!q) { this.full = at; return; } this.bed = this.dig(cx + q[0], cz + q[1]); } this.sow(this.bed, this.full < 0 ? 120 : 60);
  }
  /** 以相機與玩家位置重排實例。每移動 1.2 公尺或轉頭 8 度更新一次。 */
  update(cam: THREE.PerspectiveCamera, focus: THREE.Vector3, force = false) {
    const dir = cam.getWorldDirection(new THREE.Vector3()), S = this.spec(), R = 13 + 15 * S.grass, moved = this.last.distanceToSquared(cam.position), turn = this.lastDir.dot(dir), wild = this.zone.kind !== 'interior';
    const jump = force || moved > 9 || turn < 0.7; let fill = false; // 剛進區、換了鏡頭：眼前與身邊的一次種齊。平常每幀只種一點；轉得比種得快時先補眼前的，每補四格才重排一次
    if (wild && !jump) { const q = this.want.pop(); if (q) { this.plot(q.cx, q.cz); fill = this.want.length % 4 === 0; } else this.grow(focus, R); }
    if (!jump && !fill && moved < 1.4 && turn > 0.990) return; this.last.copy(cam.position); this.lastDir.copy(dir); this.want.length = 0;
    const fov = cam.fov; cam.fov = fov + 16; cam.updateProjectionMatrix(); this.fr.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); cam.fov = fov; cam.updateProjectionMatrix(); for (const p of this.pools.values()) p.n = 0;
    const put = (key: string, geo: THREE.BufferGeometry | undefined, mat: THREE.Material, m: THREE.Matrix4, cast: boolean, cap: number, t?: Tree) => { if (!geo) return true; const p = this.pool(key, geo, mat, cap, cast); if (p.n >= cap) return false; if (t) { t.at = p; t.i = p.n; p.mesh.instanceColor!.setXYZ(p.n, 1 + t.v, 1 + t.v, 1 + t.v); } p.mesh.setMatrixAt(p.n++, m); return true; };
    for (const t of this.trees) { t.at = null; const g = this.sp[t.sp]; if (!g) continue; const d = Math.hypot(t.x - cam.position.x, t.z - cam.position.z); this.sph.center.set(t.x, t.y + 3.4 * t.s, t.z); this.sph.radius = 6.5 * t.s; const near = d < 12; if (!near && !this.fr.intersectsSphere(this.sph)) continue; const small = !g.trunk, lo = d > (small ? S.tree * 0.8 : S.tree), cap = 900; if (small && d > 60) continue;
      if (lo) { put(t.sp + 'TL', g.trunk_lo ?? g.trunk, this.mats.trunk, t.m, d < 44 && false, cap, t); put(t.sp + 'LL', g.leaf_lo ?? g.leaf, this.mats.leaf, t.m, false, cap); } else { put(t.sp + 'T', g.trunk, this.mats.trunk, t.m, true, 160, t); if (!put(t.sp + 'L', g.leaf, this.mats.leaf, t.m, true, small ? 420 : 160)) put(t.sp + 'LL', g.leaf_lo ?? g.leaf, this.mats.leaf, t.m, false, cap); } }
    const dens = S.grass, C = PLOT, cx = Math.floor(focus.x / C), cz = Math.floor(focus.z / C), rc = Math.ceil(R / C) + 1;
    if (wild) for (let i = -rc; i <= rc; i++) for (let j = -rc; j <= rc; j++) { this.sph.center.set((cx + i + 0.5) * C, focus.y + 0.5, (cz + j + 0.5) * C); this.sph.radius = 5.5; const far = Math.hypot(Math.max(0, (cx + i) * C - focus.x, focus.x - (cx + i + 1) * C), Math.max(0, (cz + j) * C - focus.z, focus.z - (cz + j + 1) * C)); if (far > R) continue;
      const seen = this.fr.intersectsSphere(this.sph); if (!this.cells.has(plotKey(cx + i, cz + j)) && !(jump && (seen || far < 12))) { if (seen) this.want.push({ cx: cx + i, cz: cz + j }); continue; }
      const c = this.plot(cx + i, cz + j); if (!seen) continue; const N = Math.ceil(c.length * dens); for (let q = 0; q < N; q++) { const t = c[q]!, d = Math.hypot(t.x - focus.x, t.z - focus.z); if (d > R) continue; const f = d > R * 0.75 ? 1 - (d - R * 0.75) / (R * 0.25) : 1; Flora.mat({ ...t, s: t.s * f }, M); const g = this.sp[t.sp]!; put('g' + t.sp, d < 9 ? g.leaf : g.leaf, this.mats.grass, M, false, 5000); } }
    for (const p of this.pools.values()) { p.mesh.count = p.n; p.mesh.visible = p.n > 0; p.mesh.instanceMatrix.needsUpdate = true; p.mesh.instanceMatrix.clearUpdateRanges(); p.mesh.instanceMatrix.addUpdateRange(0, p.n * 16); if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true; }
    this.want.sort((a, b) => Math.hypot(b.cx - cx, b.cz - cz) - Math.hypot(a.cx - cx, a.cz - cz));
  }
  dispose() { for (const p of this.pools.values()) p.mesh.dispose(); }
}
