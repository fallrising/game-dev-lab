// 挑水嫂。共用同一副擔子，連卸桶、講話、下工都不切換模型。
// 以人物腳下為原點，沿 +Z 朝井，雙手握孔和提梁繩結決定索端。
import * as THREE from 'three';
import type { Body } from './body.ts';
import { heldGeo } from './held.ts';
import type { Spot } from '../audio.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const up = V(0, 1, 0), ease = THREE.MathUtils.smoothstep;
const windowed = (t: number, a: number, b: number, c: number, d: number) => ease(t, a, b) - ease(t, c, d);
export const shoulder = (t: number) => windowed(t, 10, 11, 15, 15.83) + windowed(t, 18.6, 19.4, 23.4, 24.4);
export const burden = (t: number) => windowed(t, 2.2, 2.7, 16.6, 17.8) + windowed(t, 7.2, 7.7, 16.6, 17.8);
export const waterLean = (t: number) => .49 + .19 * windowed(t % 5, .4, 1.1, 3.75, 4.6) * (t < 10 ? 1 : 0) - shoulder(t) * (.45 - burden(t) * .055);

const strikes: [number, Spot['k']][] = [
  [.42, 'rope'], [2.05, 'splash'], [2.75, 'rope'], [4.53, 'fullBucket'],
  [5.42, 'rope'], [7.05, 'splash'], [7.75, 'rope'], [9.53, 'fullBucket'],
  [10.39, 'rope'], [15.8, 'fullBucket'], [16.72, 'pour'], [18.45, 'bucket'], [24.36, 'bucket'],
];

function link(mesh: THREE.Mesh, start: THREE.Vector3, end: THREE.Vector3) {
  const v = end.clone().sub(start);
  mesh.position.copy(start);
  mesh.scale.y = v.length();
  mesh.quaternion.setFromUnitVectors(up, v.normalize());
}

// 拇指靠內，四指依各節真實長度沿握柄切向彎曲。以明確的握軸覆蓋
// 原來長兵器動畫中左掌張開的形狀，左右手使用相反的捲曲方向。
export function grasp(body: Body, side: 'r' | 'l', center: THREE.Vector3, line: THREE.Vector3, radius: number) {
  const axis = line.clone().multiplyScalar(side === 'r' ? 1 : -1);
  for (const finger of ['index', 'middle', 'ring', 'pinky']) {
    for (let j = 1; j <= 3; j++) {
      const bone = body.by.get(finger + '_0' + j + '_' + side)!;
      const child = body.by.get(finger + (j < 3 ? '_0' + (j + 1) : '_04_leaf') + '_' + side)!;
      const from = V().setFromMatrixPosition(bone.matrixWorld);
      const dir = V().setFromMatrixPosition(child.matrixWorld).sub(from).normalize();
      const normal = from.clone().sub(center);
      normal.addScaledVector(axis, -normal.dot(axis));
      const k = Math.min(1, radius / Math.max(.001, normal.length()));
      const tangent = axis.clone().cross(normal.normalize());
      const aim = tangent.multiplyScalar(k).addScaledVector(normal, -Math.sqrt(1 - k * k));
      const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
      const q = new THREE.Quaternion().setFromUnitVectors(dir, aim);
      bone.quaternion.premultiply(parent).premultiply(q).premultiply(parent.invert());
      bone.updateMatrixWorld(true);
    }
  }
}

export class WaterYoke {
  root = new THREE.Group();
  pole: THREE.Mesh;
  buckets: { pail: THREE.Mesh; rope: THREE.Mesh; water: THREE.Mesh; stream: THREE.Mesh }[];
  private last = -2;
  sounds: Spot[] = [];
  constructor(material: THREE.Material) {
    const item = (name: string) => {
      const m = new THREE.Mesh(heldGeo(name), material);
      m.name = name; m.castShadow = m.receiveShadow = true;
      this.root.add(m); return m;
    };
    this.pole = item('yoke');
    this.buckets = [0, 1].map(() => {
      const pail = item('pail'), water = item('waterline');
      pail.add(water);
      return { pail, water, rope: item('hemp'), stream: item('stream') };
    });
    this.root.name = 'water-yoke';
  }
  // 下工後留在井邊木叉，手放開，擔子不跟著人走。
  leave(x: number, y: number, z: number) {
    if (this.last === -1) return;
    this.root.position.set(x, y, z); this.root.rotation.set(0, Math.PI, 0);
    this.pose(0, 0, false);
    this.last = -1;
  }
  pose(t: number, step: number, landed: boolean, body?: Body, grip?: Record<string, THREE.Matrix4>) {
    const lift = shoulder(t), load = burden(t), moving = !!body && t !== this.last;
    if (body) {
      this.root.position.copy(body.root.position);
      this.root.quaternion.copy(body.root.quaternion);
      if (moving && this.last >= 0 && t - this.last < .3) {
        const { x, z } = this.root.position;
        for (const [at, k] of strikes) if (this.last < at && t >= at) this.sounds.push({ k, x, z });
        if (landed && lift > .98) this.sounds.push({ k: load ? 'loadedStep' : 'emptyStep', x, z });
      }
    }
    this.last = t;
    this.root.updateMatrixWorld();
    const center = this.pole.position.set(0, .91, .255);
    // 依左右肩實際高度及步態重心定擔，不用角色身高推算。
    let tilt = 0;
    if (body && lift > 0) {
      const arm = (s: string) => this.root.worldToLocal(V().setFromMatrixPosition(body.by.get('upperarm_' + s)!.matrixWorld));
      const a = arm('l'), b = arm('r');
      tilt = Math.atan2(a.y - b.y, a.x - b.x) * lift;
      center.lerp(a.lerp(b, .5).add(V(0, .083, .076)), lift);
    }
    // 到花缸邊先讓兩桶落地，稍歇後雙手抬擔、傾倒，避免桶先離地而人未動。
    const pour = windowed(t, 16.05, 16.54, 18, 18.5);
    const tip = windowed(t, 16.5, 16.99, 17.68, 18.04);
    center.lerp(V(0, 1.27, .414 + .085 * tip), pour);
    this.pole.rotation.z = tilt;
    for (const [i, { pail, rope, water, stream }] of this.buckets.entries()) {
      const s = i === 0 ? -1 : 1, side = s < 0 ? 'r' : 'l';
      const pole = (x: number, y: number) => V(s * x, y, 0).applyQuaternion(this.pole.quaternion).add(center);
      const hook = pole(.503, -.037), u = t - i * 5;
      const loose = windowed(u, .34, .56, 4.39, 4.65);
      const unhook = windowed(u, .02, .37, 4.63, 4.99);
      const raised = windowed(u, .48, 1.07, 3.81, 4.49);
      const cast = windowed(u, 1.03, 1.8, 3.18, 3.81);
      const dip = windowed(u, 1.81, 2.33, 2.6, 3.17);
      const fill = ease(u, 2.17, 2.55) - ease(t, 16.74, 17.66);
      // 桶底先升出井沿才橫移；提到肩上後，踏步的週期擺與起停的阻尼擺疊加。
      const damp = (at: number) => t < at ? 0 : Math.sin((t - at) * 4.3) * Math.exp(-(t - at) * 2.2);
      const travel = t < 15 ? windowed(t, 11, 11.3, 15, 15.6) : windowed(t, 20.4, 20.6, 23.4, 24);
      const swing = lift * ((.095 - .022 * load) * Math.sin(step * Math.PI * 2 + s * .39) * travel
        + .13 * (damp(11) - damp(12.5) + damp(15) - damp(20.4) + damp(23.4)));
      pail.position.copy(hook);
      pail.position.y -= .866;
      pail.position.y += .86 * (1 - Math.cos(swing));
      pail.position.z += .86 * Math.sin(swing);
      pail.position.x += s * .235 * windowed(u, .41, .74, 4.23, 4.56);
      pail.position.lerp(V(.72 * s, .947, .31), raised);
      pail.position.lerp(V(.095 * s, .947 - .881 * dip, 1.017), cast);
      pail.position.y += (.105 + .09 * tip) * pour;
      pail.position.z -= .126 * tip;
      pail.rotation.x = -swing + .27 * dip + 1.39 * tip;
      water.visible = fill > .001;
      water.scale.setScalar(.822 + .16 * fill);
      water.position.y = .026 + fill * .181;
      water.rotation.x = -pail.rotation.x * (1 - tip);
      stream.visible = tip > .46 && fill > 0;
      if (stream.visible) {
        const lip = V(0, .246, .136).applyQuaternion(pail.quaternion).add(pail.position);
        link(stream, lip, V(i ? .4 : -.52, .224, .69));
        stream.scale.x = stream.scale.z = Math.min(1, fill * 5) * (.9 + .1 * Math.sin(46 * t));
      }
      const hand = pole(.32, -.012).lerp(hook, unhook);
      const gripTop = V(s * (.43 - .29 * cast), 1.345 - .343 * dip, .36 + .274 * cast);
      hand.lerp(gripTop, raised);
      let anchor = hook;
      if (body && grip) {
        const axis = V(-s * Math.cos(loose * 1.57), Math.sin(loose * 1.57), 0);
        const fwd = V(0, .78 * lift, 1 - .69 * lift);
        const cross = axis.clone().cross(fwd).normalize();
        const basis = new THREE.Matrix4().makeBasis(cross, axis, cross.clone().cross(axis)).setPosition(hand);
        const offset = new THREE.Matrix4().makeTranslation(.051 * s, 0, .005);
        const wrist = basis.premultiply(this.root.matrixWorld).multiply(offset).multiply(grip[side]!.clone().invert());
        body.grip(side, wrist);
        const palm = V().setFromMatrixPosition(body.by.get('hand_' + side)!.matrixWorld.clone().multiply(grip[side]!).multiply(offset.invert()));
        grasp(body, side, palm, axis.applyQuaternion(this.root.quaternion), .023 - loose * .008);
        anchor = hook.clone().lerp(this.root.worldToLocal(palm), loose);
      }
      link(rope, anchor, V(0, .408, 0).applyQuaternion(pail.quaternion).add(pail.position));
    }
    this.root.updateMatrixWorld();
  }
}
