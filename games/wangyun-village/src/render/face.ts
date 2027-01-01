// 工筆肖像。基模雕的是年齡與體格，這一層用眼骨定位，同一組數字也能套用換裝模型。
// 造型單位為毫米（以瞳距 62 mm 計），表情維持原來的眨眼、說話與轉頭骨架。
import { Vector3, type SkinnedMesh, type Vector4 } from 'three';

// 下顎兩側收放、下巴長短、顴骨高低、鼻樑前伸、外眼角上揚、眼裂收窄、嘴角上提。
// 最後三欄是工筆的眉勢、眉厚、局部筆觸，交給著色器，避免把皮膚色差烘死在光影裡。
type Face = readonly [jaw: number, chin: number, cheek: number, bridge: number, cant: number,
  narrow: number, smile: number, brow: number, weight: number, detail: number];
const portraits: Record<string, Face> = {
  hero:      [ 3, -3,  2,  3,  1,  .25,  2,  -.6, .94, 1],
  gu:        [ 7,  3,  4,  5,  1,  .04, -1,   .4, 1.2, 2],
  scholar:   [-4, -2, -1,  1, -1,  .07,  2, -1.3, .72, 0],
  peddler:   [-3,  4,  4,  7,  2,  .08,  4,   .7, .88, 0],
  lu:        [ 3, -2,  1,  2,  2,   .2,  0,  1.1, 1.2, 3],
  girl:      [ 1, -1, -2, -2, -1,  .28,  3,  -.2, 1.1, 0],
  shiliu:    [ 6, -1,  0,  1,  1,  .12, -1,   .7, 1.4, 4],
  water:     [ 6, -1,  1, -1,  1,  .16,  4,   .5, 1.3, 0],
  innkeeper: [ 4, -4, -3, -3, -1,  .04,  4,  -.5, .88, 0],
  smith:     [ 1,  1,  3,  2, -1,  .03,  0,  -.2, 1.2, 4],
  achui:     [ 4, -4, -2, -2, -2,  .06,  4, -1.2, 1.1, 4],
  shigan:    [ 7,  2,  4, -2,  2,   .1, -1,  1.1, 1.3, 0],
  shitou:    [ 5,  4,  2,  3,  0,    0,  1,    0,   1, 5],
  fubo:      [ 4, -2,  2,  2, -2,  .04,  3,  -.7, 1.1, 5],
  doctor:    [-4,  3,  2,  4,  0,  .04,  0,   .2, .78, 5],
  chess:     [-3,  1,  4,  5,  1,  .06,  2,   .6, 1.1, 5],
  wang:      [ 4, -3, -2, -3, -2,  .03,  4,  -.7, 1.1, 5],
  zaopo:     [ 4,  0, -1,  2, -1,  .02,  3,   .4, .78, 5],
  douzi:     [ 4, -4, -3, -3,  0,  .13,  2,  -.3, .84, 4],
  farmer:    [ 2,  2,  4, -2, -2,  .04, -1,    0, 1.2, 5],
  blade:     [ 6,  3, -2,  3,  1,  .06, -1,   .5, 1.2, 0],
  archer:    [ 3,  1, -1,  4,  1,  .09,  1,   .3, .74, 0],
};
export function portrait(id: string): Face | undefined { return portraits[id.replace(/^hero_.+/, 'hero')]; }

export function brush(f?: Face) {
  return f ? new Vector3(f[7], f[8], f[9]) : new Vector3(0, 1, 0);
}

const bell = (x: number, radius: number) => {
  const k = Math.max(0, 1 - x * x / (radius * radius));
  return k * k;
};
function sculpt(out: Vector3, f: Face, x: number, y: number, z: number) {
  const [jaw, chin, cheek, bridge, cant, narrow, smile] = f;
  const side = Math.abs(x), eye = side - 31;
  // 後腦和頸肩不動，鬢髮、鬍鬚、眼線與貼著它們的皮膚一起移動，避免接縫。
  const front = bell(Math.min(0, z + 16), 48) * bell(Math.max(0, side - 70), 22);
  const mandible = bell(y + 88, 58) * bell(side - 51, 47);
  const malar = bell(y + 30, 41) * bell(side - 48, 43);
  const point = bell(y + 110, 42) * bell(x, 52);
  const lid = bell(eye, 30) * bell(y, 23);
  const corner = bell(Math.abs(eye) - 14, 11) * bell(y, 14);
  const ridge = bell(x, 22) * bell(y + 33, 47);
  const mouth = bell(side - 24, 24) * bell(y + 74, 33);
  // 眶上骨稜、眼窩、上瞼脂墊。石榴與小豆子臉頰仍圓，不沿用成年人的頰凹與頦溝。
  const young = f === portraits.shiliu || f === portraits.douzi;
  const elder = f[9] === 5;
  const slope = bell(eye, 34) * bell(y - 16, 19);
  const hollow = bell(side - 50, 28) * bell(y + 61, 32);
  const lidPad = bell(eye, 20) * bell(y - 6, 6);
  const tip = bell(x, 13) * bell(y + 44, 16);
  const wing = bell(side - 12, 9) * bell(y + 47, 9);
  const lip = bell(x, 24) * bell(y + 78, 7);
  const chinFold = bell(x, 21) * bell(y + 94, 13);
  const ear = bell(side - 74, 20) * bell(y + 24, 32) * bell(z + 64, 35);
  const round = young ? 5 : f === portraits.water ? 2.2 : elder ? -1.9 : -.7;
  return out.set(
    x + front * Math.sign(x) * (jaw * mandible + cheek * .64 * malar + smile * .44 * mouth - corner * eye * .093
      + round * hollow - .8 * wing) + Math.sign(x) * ear * (elder ? 2 : -.9),
    y + front * (-chin * point + smile * mouth + lid * (cant * eye / 9 - narrow * y) - corner * y * .32
      + (young ? 5 * point : 0) + .95 * tip - .7 * wing) - ear * (elder ? 3 : .5),
    z + front * (bridge * ridge + cheek * .75 * malar + jaw * .2 * point + ridge * 1.6 + lid * .9
      + slope * (young ? .9 : 2.3) + .95 * lidPad + round * hollow
      + 1.2 * tip + 1.6 * wing + 1.1 * lip - (young ? 0 : .9) * chinFold) + ear * 2,
  );
}

// 手背原本是無貼圖皮膚。沿各指骨展開縱向座標，保留 UV.x < .5 的無圖集標誌。
// 骨架、握把接觸面和蒙皮權重不變，指甲和指節跟著手指彎。
function mapFingers(m: SkinnedMesh, dq: Vector4) {
  const { position, normal, skinIndex, uv, color } = m.geometry.attributes;
  const fingers = m.skeleton.bones.map(b => {
    const joint = /^(index|middle|ring|pinky|thumb)_0([1-3])_([lr])$/.exec(b.name);
    if (!joint || !b.children.length) return;
    const root = new Vector3().setFromMatrixPosition(b.matrixWorld);
    const axis = new Vector3().setFromMatrixPosition(b.children[0]!.matrixWorld).sub(root);
    const length = axis.length();
    if (length < .001) return;
    const back = joint[1] === 'thumb' ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
    axis.divideScalar(length);
    back.addScaledVector(axis, -back.dot(axis)).normalize();
    return { root, axis, back, length, segment: Number(joint[2]) - 1 };
  });
  const p = new Vector3(), n = new Vector3(), shift = new Vector3(dq.x, dq.y, dq.z);
  for (let i = 0; i < position.count; i++) {
    const finger = fingers[skinIndex.getX(i)];
    if (!finger || color.getZ(i) > .06 || uv.getX(i) >= .5) continue;
    const { root, axis, back, length, segment } = finger;
    p.fromBufferAttribute(position, i).multiplyScalar(dq.w).add(shift).sub(root);
    n.fromBufferAttribute(normal, i);
    const t = Math.min(3, Math.max(0, segment + p.dot(axis) / length));
    uv.setXY(i, .15 * t, .5 + .49 * n.dot(back));
  }
}

const done = new WeakSet<object>();
/** 兩階細節、重複出場的同一人與紙娃娃共用頂點。只在第一次建立時雕一次。 */
export function sculptFace(m: SkinnedMesh, f: Face, dq: Vector4) {
  const { position: pos, normal, color, uv } = m.geometry.attributes;
  if (done.has(pos)) return;
  const l = m.skeleton.getBoneByName('eye_l'), r = m.skeleton.getBoneByName('eye_r');
  if (!l || !r) return;
  const left = new Vector3().setFromMatrixPosition(l.matrixWorld);
  const right = new Vector3().setFromMatrixPosition(r.matrixWorld);
  const scale = 62 / left.distanceTo(right);
  const origin = left.lerp(right, .5).sub(new Vector3(dq.x, dq.y, dq.z)).divideScalar(dq.w);
  const k = scale * dq.w;
  const iris = f === portraits.shiliu || f === portraits.douzi ? 1.12 : 1.25;
  const spread = (u: number) => Math.max(-.24, Math.min(.24, u * iris));
  const v = new Vector3(), p = new Vector3(), n = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    const y = (pos.getY(i) - origin.y) * k;
    if (y > 91 || y < -300) continue;
    const x = (pos.getX(i) - origin.x) * k, z = (pos.getZ(i) - origin.z) * k;
    if (z < -100 || Math.abs(x) > 96) continue;
    const kind = Math.floor(color.getZ(i) * 255 / 16);
    const beard = kind === 2 && z > -10 && y < -35;
    if (y < -152 && !beard) continue;
    if (kind === 5) {
      // 眼球保持圓形，沿眼骨內收半毫米，視線轉動時不會擠穿上眼瞼。
      p.set(x, y, z).lerp(v.set(Math.sign(x) * 31, 0, 0), .025);
      // 圖集裡第一顆虹膜的中心是 (1.25/4, 1.25/2)，壓縮後 UV 落在 [0.5, 1]。
      // 眼白留出呼吸，取樣始終落在該格，避免眼球轉動時串色。
      uv.setXY(i, .5 + (1.25 + spread((uv.getX(i) - .5) * 8 - 1.25)) / 8,
        .5 + (1.25 + spread((uv.getY(i) - .5) * 4 - 1.25)) / 4);
      // 同一張圖集另有冷灰虹膜，給劍塚的守劍人。
      if (f === portraits.lu) uv.setX(i, uv.getX(i) + 1 / 16);
    } else {
      // 白髮不能連睫毛一起染白。
      const lash = kind === 6 && Math.abs(y) < 18 && z > 0;
      if (lash) color.setX(i, (9 * 16 + 8) / 255);
      sculpt(p, f, x, y, z);
      // 用變形後的兩條切線還原法線，保留基模手修過的平滑面，眼球則維持原法線。
      n.fromBufferAttribute(normal, i).normalize();
      a.set(0, 1, 0);
      if (Math.abs(n.y) > .9) a.set(1, 0, 0);
      a.cross(n).normalize().multiplyScalar(.05);
      b.crossVectors(n, a);
      sculpt(c, f, x + a.x, y + a.y, z + a.z).sub(p);
      sculpt(v, f, x + b.x, y + b.y, z + b.z).sub(p);
      n.crossVectors(c, v).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
      if (lash) p.z -= .55; // 低面數的眼線收進瞼緣，避免上瞼留兩道斷線。
    }
    // 下頜與頸部是兩塊獨立簡化的皮膚；頸口往頭裡搭一點，避免背光時下巴透出亮縫。
    if (kind === 0 && uv.getX(i) < .5) {
      const joint = bell(y + 106, 52);
      p.y += 9 * joint;
      p.z -= 2.35 * joint; // 只往內搭，避免頸口從下唇下方穿出。
    }
    if (f === portraits.zaopo && kind === 0 && uv.getX(i) >= .5) {
      // 灶婆婆白鬢與頭巾下的顳骨。鬢角窄於其他人，耳朵以上向內收。
      p.x -= Math.sign(x) * 2.45 * bell(Math.abs(x) - 69, 21) * bell(y - 31, 25) * bell(z + 34, 36);
    }
    // 額角露出頭皮的小三角位於髮殼回捲處，順額骨內收上緣，避開眉頭。
    if (kind === 0 && uv.getX(i) >= .5 && y > 34) {
      p.z -= 2 * bell(x, 49) * bell(y - 61, 27);
      // 挑水嫂的額頭在頭巾下仍有約 0.3 mm 穿出髮殼。只收額角，髮絲輪廓不變。
      if (f === portraits.water) p.z -= 2.2 * bell(Math.abs(x) - 31, 32) * bell(y - 75, 23);
    }
    if (beard) {
      // 鬚根隨面部，鬚尖才分開。石敢寬長，鐵匠短窄，掌櫃留一抹翹鬚。
      const tip = Math.min(1, Math.max(0, (-y - 118) / 50));
      p.z += 1.7 * bell(y + 78, 48);
      // 鬍根朝皮膚貼近，唇上短鬚帶弧，長鬚末端分開。
      p.z -= 1.8 * bell(y + 66, 13);
      p.y += 1.5 * bell(y + 71, 12) * bell(Math.abs(x) - 12, 8);
      p.x += tip * Math.sin(x * .35) * 1.35;
      if (f === portraits.shigan) p.x *= 1 + .65 * tip;
      if (f === portraits.smith) p.y += 24 * tip;
      if (f === portraits.innkeeper) p.y += 8 * bell(Math.abs(x) - 28, 22) * bell(y + 82, 26);
    }
    p.divideScalar(k).add(origin);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  mapFingers(m, dq);
  done.add(pos);
}

// 圖集位置見 tools/assets/chars/paint_faces.py。筆觸跟 UV 走，低細節與動態表情不會漂移。
export const PORTRAIT_INK = /* glsl */`
uniform vec3 uPortrait;
uniform vec4 uExpression; // 說話提眉、眼瞼、嘴角、收唇
// 線寬以臉部 UV 計，寬度小於一個像素時以覆蓋率收淡。
float lineInk(float d,float w,float aa) {
  return 1.-smoothstep(w-aa,w+aa,abs(d));
}
vec3 cornea(vec2 uv) {
  // 眼球圖集座標已經隨眼骨轉動。虹膜不用壓縮貼圖決定邊界，遠處仍保留 mip。
  vec2 d=fract(uv*vec2(8.,4.))-.5;
  float r=length(d), aa=max(.004,.48*fwidth(r));
  vec3 sclera=vec3(.86,.77,.64)*mix(.63,1.,smoothstep(-.16,.06,d.y));
  sclera=mix(sclera,vec3(.46,.20,.16),smoothstep(.27,.50,r)*.65);
  vec3 top=vec3(.035,.014,.008), low=vec3(.34,.134,.047);
  if(uPortrait.z==3.) { top=vec3(.043,.070,.082); low=vec3(.31,.51,.51); }
  if(uPortrait.z==5.) low=mix(low,vec3(.32,.23,.18),.53);
  float a=atan(d.y,d.x+.00001);
  float fibres=sin(31.*a+1.6*sin(a*9.))*.09+sin(45.*a+32.*r)*.08;
  vec3 iris=mix(top,low,smoothstep(-.095,.18,d.y));
  iris*=1.+fibres*(1.-smoothstep(.008,.035,aa));
  iris=mix(iris,vec3(.014,.007,.006),smoothstep(.165,.221,r));
  iris=mix(iris,vec3(.004,.002,.002),lineInk(r,.097,aa));
  vec3 c=mix(sclera,iris,lineInk(r,.232,aa));
  // 一主一副兩點反光，與眸子一同移動。
  float light=lineInk(length(d-vec2(-.063,-.044)),.035,aa);
  float bounce=lineInk(length(d-vec2(.100,.084)),.019,aa);
  c+=vec3(1.,.95,.82)*(1.36*light+.49*bounce);
  return c;
}
vec4 facialInk(vec2 uv0) {

  vec2 tile=vec2(4.,2.);
  vec2 p=fract(uv0*tile), q=p-.5;
  float side=abs(q.x), mark=uPortrait.z;
  // 依骨相收放眉峰，把原圖鼻翼上的淡墨移回鼻底。
  float brow=1.-smoothstep(.035,.095,abs(p.y-.30));
  float tilt=uPortrait.x*clamp(side-.16,-.105,.13)*.235;
  float dy=brow*(tilt+uExpression.x*(1.+q.x*1.45)+(p.y-.30)*(1./uPortrait.y-1.));
  dy+=.029*(1.-smoothstep(.05,.105,side))*(1.-smoothstep(.025,.09,abs(p.y-.58)));
  vec4 t=texture2D(tAtlas,uv0+vec2(0.,dy)/tile,-.48);
  vec2 cheek=(abs(q)-vec2(.225,.045))*vec2(1.,1.45);
  float blush=.18*(1.-smoothstep(.015,.142,length(cheek)));
  t=mix(t,vec4(.68,.135,.084,.54),blush);
  // 眉頭先散後聚，收尾留鋒。眉下留一道薄薄的瞼褶，眨眼時隨上瞼收窄。
  float aa=max(.001,fwidth(p.y)*.66);
  bool lady=uv0.x>.75;
  float tEye=clamp((side-.07)/.205,0.,1.);
  float arch=sin(tEye*3.14159);
  float lidLine=.390-.036*arch-.017*tEye+uExpression.y*.018;
  float lash=lineInk(p.y-lidLine,.002+.002*arch,aa)*arch;
  t=mix(t,vec4(.095,.027,.015,.94),lash*(lady?.85:.58));
  float lower=.415+.019*arch-.008*tEye;
  t=mix(t,vec4(.24,.076,.047,.85),lineInk(p.y-lower,.002,aa)*arch*.58);
  float forehead=.318-.031*sin(min(tEye*1.25,1.)*1.95)+.065*max(tEye-.62,0.)+tilt;
  float hair=vn(vec2(side*55.,(p.y-forehead)*390.));
  t.a=min(1.,t.a+(.13+hair*.22)*smoothstep(.24,.85,t.a)*brow);
  t.rgb*=1.-.21*brow*smoothstep(.42,.68,t.a);

  // 唇珠、弓形上唇和下唇微光，讓張嘴後的唇線仍跟著下頜。
  float lipT=clamp(side/.108,0.,1.), lipW=1.-lipT*lipT;
  float seam=.722-.004*lipT;
  float bow=.022+.010*exp(-3025.*(side-.021)*(side-.021));
  float lip=smoothstep(seam-bow*lipW-.006,seam-bow*lipW+.006,p.y)
          * (1.-smoothstep(seam+.034*lipW-.006,seam+.034*lipW+.006,p.y))*smoothstep(0.,.26,lipW);
  vec3 red=lady?vec3(.46,.050,.039):vec3(.32,.069,.047);
  t=mix(t,vec4(red*mix(.68,1.16,smoothstep(.709,.738,p.y)),.86),lip*(lady?.53:.40));
  t=mix(t,vec4(.071,.020,.012,.97),lineInk(p.y-seam,.0026,aa)*lipW*.78);
  t=mix(t,vec4(.94,.53,.39,.9),lineInk(p.y-.741-.002*lipT,.003,aa)*.30*(1.-smoothstep(.012,.043,side)));
  // 鼻翼淡墨，鼻樑和顴骨上緣提亮。只在額頭以外使用，免得蓋住眼角。
  vec2 naris=(vec2(side,p.y)-vec2(.037,.582))*vec2(.7,1.45);
  t=mix(t,vec4(.112,.037,.015,.94),lineInk(length(naris),.007,aa)*.68);
  float nose=exp(-dot(vec2(side*41.,(p.y-.51)*13.),vec2(side*41.,(p.y-.51)*13.)));
  t=mix(t,vec4(.95,.63,.50,.78),nose*.21);
  if(mark==5.) {
    float wrinkles=0.;
    for(int i=0;i<3;i++){
      float crease=.396+float(i)*.018+(side-.260)*(.29*float(i)-.33);
      wrinkles+=lineInk(p.y-crease,.0028,aa);
    }
    wrinkles*=smoothstep(.225,.268,side)*(1.-smoothstep(.275,.34,side));
    float bag=lineInk(p.y-(lower+.021+.018*arch),.003,aa)*arch;
    t=mix(t,vec4(.205,.077,.043,.82),clamp((wrinkles+bag)*.57,0.,1.));
  }
  if (mark==1.) { // 舊傷截斷一側眉尾
    float d=abs(q.x-.196+(p.y-.29)*.42);
    t.a*=1.-.95*(1.-smoothstep(.006,.011,d))*brow;
  } else if (mark==2.) { // 頰上的斜痕
    float h=clamp((p.y-.475)/.16,0.,1.);
    float d=q.x-.31+h*.139;
    float w=sin(h*3.14159);
    t=mix(t,vec4(.34,.105,.065,.7),w*(1.-smoothstep(.003,.013,abs(d))));
    t=mix(t,vec4(.92,.61,.38,.8),w*(1.-smoothstep(.002,.007,abs(d-.006))));
  } else if (mark==3.) { // 眼下一點痣
    t=mix(t,vec4(.034,.012,.009,.93),1.-smoothstep(.005,.009,length((p-vec2(.72,.485))*vec2(1.,1.1))));
  } else if (mark==4.) { // 日曬細斑
    vec2 a=p*43.;
    vec2 offset=vec2(vn(floor(a)*8.),vn(floor(a)*7.1));
    float d=length(fract(a)-.5-(offset-.5)*.62);
    float k=1.-smoothstep(.06,.12,length((abs(q)-vec2(.195,.037))*vec2(1.,1.65)));
    t=mix(t,vec4(.20,.064,.026,.65),k*smoothstep(.36,.86,vn(floor(a)*3.))*(1.-smoothstep(.045,.20,d)));
  } else if (mark==5.) {
    t.a=min(1.,t.a*1.38);
  }
  return t;
}`;
