// 工作點座標沿用村民的根節點。道具、IK、聲音都用同一個動作時鐘。
// 棋翁坐在石凳，王大娘坐在織機木凳，書生也只在有凳子時才坐。
import * as THREE from 'three';
import { heldGeo } from './held.ts';
import type { Body } from './body.ts';
import { grasp } from './water.ts';

type Point = [number, number, number];
type Side = 'l' | 'r';
const V = (p: Point) => new THREE.Vector3(...p);
const UP = V([0, 1, 0]);
const { sin, cos } = Math;
export const TASK = new Set(['sweep', 'stir', 'tongs', 'wash', 'chess', 'sell', 'plant', 'pick', 'pound', 'bellows', 'wipe', 'sort', 'loom', 'haul', 'read', 'study']);

export class Workshop {
  private items = new Map<string, THREE.Mesh>();
  private hands: { s: Side; p: Point; axis?: THREE.Vector3 }[] = [];
  constructor(private b: Body, private mat: THREE.Material) {}
  clear() { for (const m of this.items.values()) m.visible = false; this.hands.length = 0; }
  private put(name: string, p: Point, rot = 0) {
    let m = this.items.get(name);
    if (!m) {
      m = new THREE.Mesh(heldGeo(name), this.mat);
      m.castShadow = m.receiveShadow = true; m.name = name;
      this.items.set(name, m); this.b.root.add(m);
    }
    m.visible = true; m.position.set(...p); m.rotation.set(rot, 0, 0); return m;
  }
  // 由工具方向、手腕長度和握孔反解前臂；沒有柄時，用掌向目標的方向。
  apply(grip: Record<string, THREE.Matrix4>) {
    const b = this.b;
    for (const {s, p, axis} of this.hands) {
      const sign = s === 'r' ? -1 : 1;
      const line = axis?.clone() ?? V([-sign, 0, 0]);
      const fwd = V([0, -.36, 1]);
      const cross = line.clone().cross(fwd).normalize();
      const basis = new THREE.Matrix4().makeBasis(cross, line, cross.clone().cross(line)).setPosition(V(p));
      const offset = new THREE.Matrix4().makeTranslation(.05 * sign, 0, .008);
      const wrist = basis.premultiply(b.root.matrixWorld).multiply(offset).multiply(grip[s]!.clone().invert());
      b.grip(s, wrist);
      if (!axis && s === 'r') {
        // 拈棋與揀茶的物件跟真正的指節走，避免小物在手先收回時浮在空中。
        const tip = new THREE.Vector3().setFromMatrixPosition(b.by.get('middle_02_r')!.matrixWorld);
        b.root.worldToLocal(tip);
        for (const kind of ['piece', 'herb']) {
          const item = this.items.get(kind);
          if (!item?.visible) continue;
          item.position.copy(tip); item.position.y -= .012;
          if (kind === 'piece') item.position.y = Math.max(.725, item.position.y);
        }
      }
      if (axis) {
        const center = new THREE.Vector3().setFromMatrixPosition(b.by.get('hand_' + s)!.matrixWorld.clone().multiply(grip[s]!).multiply(offset.invert()));
        grasp(b, s, center, line.applyQuaternion(b.root.quaternion), .022);
      }
    }
  }
  private thrust = 0;
  private aim = V([.22, 1.02, 1.34]);
  arrange(act: string, time: number, id: string, dt: number, elbow: THREE.Vector3 | null) {
    const w = time * 1.6, horizontal = (s: Side) => V([s === 'r' ? 1 : -1, 0, 0]);
    const hand = (s: Side, p: Point, axis?: THREE.Vector3) => this.hands.push({s, p, axis});
    const b = this.b;
    b.leanF = .44;
    if (act !== 'tongs') this.thrust = 0;
    if (act === 'tongs') {
      // 左手持爐鉗，封住對面握劍的右肘。退回時沿原軌跡收鉗。
      if (elbow) this.aim.copy(b.root.worldToLocal(elbow.clone()));
      this.thrust += ((elbow ? 1 : 0) - this.thrust) * (1 - Math.exp(-11 * dt));
      const tip = V([.313, .31, .851]).lerp(this.aim, this.thrust);
      const dir = tip.clone().sub(V([.215, .982, .178])).normalize();
      const palm = tip.clone().addScaledVector(dir, -.832);
      const iron = this.put('tongs', palm.toArray());
      iron.quaternion.setFromUnitVectors(UP, dir);
      hand('l', palm.toArray(), dir);
      b.leanF = .11 + .385 * this.thrust;
    } else if (act === 'sweep') {
      const a = time * 2, sw = sin(a - .35 * sin(a));
      const tip = V([-.10 - .4 * sw, .038 + .046 * Math.max(0, cos(a)) ** 3, .92]);
      const ax = V([-.05 + .08 * sw, 1.1, .4]).sub(tip).normalize();
      const broom = this.put('broom', tip.clone().addScaledVector(ax, .97).toArray());
      broom.quaternion.setFromUnitVectors(UP, ax);
      hand('r', tip.clone().addScaledVector(ax, 1.02).toArray(), ax);
      hand('l', tip.clone().addScaledVector(ax, 1.26).toArray(), ax);
      b.leanF = .53;
    } else if (act === 'stir') {
      const a = time * 1.7, home = id === 'wang';
      const tip = V([.03 - .1 * cos(a), .913, (home ? .948 : .80) + .08 * sin(a)]);
      const ax = V([-.15 - .03 * cos(a - .4), 1.22, .44 + .03 * sin(a - .4)]).sub(tip).normalize();
      const spoon = this.put('ladle', tip.clone().addScaledVector(ax, .44).toArray());
      spoon.quaternion.setFromUnitVectors(UP, ax);
      hand('r', tip.clone().addScaledVector(ax, home ? .656 : .561).toArray(), ax);
      hand('l', [.208, .944, home ? .527 : .439]);
      b.leanF = .497;
    } else if (act === 'wipe') {
      const x = -.095 + .116 * cos(1.9 * w), z = .631 + .028 * sin(1.9 * w);
      this.put('rag', [x, 1.021, z]);
      hand('r', [x, 1.066, z]); hand('l', [.206, 1.065, .558]);
      b.leanF = .61;
    } else if (act === 'bellows') {
      const f = .393 + .116 * sin(w * 1.5);
      this.put('pumpBox', [0, 0, 0]);
      this.put('pumpHandle', [0, .855, f]);
      for (const s of ['r', 'l'] as const) hand(s, [s === 'r' ? -.079 : .079, .855, f], horizontal(s));
      b.leanF = .55 + .12 * sin(w * 1.5);
    } else if (act === 'pound') {
      const y = .958 + .157 * Math.abs(sin(w * 1.6)) ** .7;
      this.put('mortar', [.054, .741, .61]);
      this.put('pestle', [.054, y, .61], .038 * cos(w * 1.6));
      hand('r', [.054, y + .045, .61], UP);
      hand('l', [.179, .872, .564]);
      b.leanF = .77;
    } else if (act === 'chess') {
      const k = .5 - .5 * cos(w);
      const p: Point = [-.23 + .18 * k, .82 - .09 * k + .09 * sin(w) ** 2, .54 + .212 * k];
      this.put('piece', p);
      hand('r', [p[0], p[1] + .016, p[2] - .013]);
      b.leanF = .47 + .47 * k;
    } else if (act === 'wash') {
      const y = .268 + .073 * sin(w * 1.8), f = .514 + .062 * cos(w * 1.8);
      this.put('basin', [0, 0, .52]);
      this.put('laundry', [0, y, f], .27 * sin(w * 1.8));
      hand('r', [-.106, y + .036, f]); hand('l', [.106, y + .036, f]);
      b.leanF = .51;
    } else if (act === 'plant') {
      // 鋤刃向前，握柄上端在身前；刃著地的一格對應落土聲。
      const k = .5 + .5 * cos(w * 1.4);
      const ax = V([.19, -.84 + .25 * k, .54 + .18 * k]).normalize();
      const tip = V([.084, .085 + .28 * k, .839 + .14 * k]);
      const hoe = this.put('hoe', [0, 0, 0]);
      hoe.quaternion.setFromUnitVectors(UP, ax);
      hoe.position.copy(tip).addScaledVector(ax, -.66);
      hand('r', hoe.position.clone().addScaledVector(ax, -.55).toArray(), ax.clone().negate());
      hand('l', hoe.position.clone().addScaledVector(ax, -.235).toArray(), ax.clone().negate());
      b.leanF = .785 - .446 * k;
    } else if (act === 'pick' || (act === 'sort' && id === 'girl')) {
      const pick = act === 'pick', a = sin(w * 1.2);
      const p: Point = [-.18 + .063 * cos(w * 1.2), (pick ? .823 : .943) + .086 * cos(w * 1.2), (pick ? .437 : .57) + (pick ? .179 : .138) * a];
      this.put('teaBag', [-.219, .619, .179], -.18);
      this.put('herb', p, -.29 * a);
      hand('r', p); hand('l', [.173, pick ? .795 : .878, .519 + .09 * sin(w * 1.2 + 2.4)]);
      b.leanF = .717;
    } else if (act === 'sell') {
      const y = 1.025 + .114 * sin(w * 1.3);
      this.put('cup', [-.082, y, .392]);
      hand('r', [-.116, y + .018, .392]); hand('l', [-.025, y - .026, .383]);
      b.leanF = .14;
    } else if (act === 'loom') {
      const x = sin(w * 1.3) * .219;
      this.put('shuttle', [x, .785, .494]);
      hand('r', [Math.min(.049, x - .049), .812, .473]);
      hand('l', [Math.max(-.049, x + .049), .812, .473]);
      b.leanF = .441;
    } else if (act === 'haul') {
      const y = .81 + .098 * sin(w * 1.7);
      const rope = this.put('hemp', [0, y, .394]);
      const v = V([0, 1.18 - y, .176]);
      rope.scale.y = v.length(); rope.quaternion.setFromUnitVectors(UP, v.normalize());
      hand('r', [0, y + .046, .415], v);
      hand('l', [0, y + .162, .489], v);
    } else if (act === 'read' || act === 'study') {
      const y = (act === 'read' ? .894 : 1.053) + .018 * sin(time * 1.3);
      this.put('book', [0, y, .354], -.67);
      hand('l', [.095, y - .012, .345]); hand('r', [-.092, y + .015 * cos(time * 3), .345]);
      b.leanF = .181;
    }
  }
}
