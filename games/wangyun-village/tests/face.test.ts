import { readFileSync } from 'node:fs';
import { DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Texture, Vector3, type SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { expect, it } from 'vitest';
import { Human, type CharLib } from '../src/render/actors.ts';
import { AnimLib } from '../src/render/anim.ts';
import { Rig } from '../src/render/camera.ts';
import { spaceOf } from '../src/sim/layout.ts';
import { portrait } from '../src/render/face.ts';
import { DATA, root } from './helpers.ts';

const ids = ['hero', ...Object.keys(DATA.npcs), 'blade', 'archer'];
it('可見的人臉各有一組不同骨相，主角換裝保留原貌', () => {
  const shapes = ids.map(id => portrait(id)?.slice(0, 7));
  expect(shapes).not.toContain(undefined);
  expect(new Set(shapes.map(s => JSON.stringify(s))).size).toBe(ids.length);
  for (const id of ['hero_mianpao', 'hero_xuanyi']) expect(portrait(id)).toBe(portrait('hero'));
});

it('套用到實際網格，兩階細節共用一張臉，重建人物不會越雕越深', async () => {
  const asset = (file: string) => Uint8Array.from(readFileSync(root + 'public/assets/chars/' + file)).buffer;
  const human = new AnimLib(asset('human.anim'), 'pelvis', ['foot_l', 'foot_r']);
  const chars = { human, atlas: new Texture() } as CharLib;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const id of [...ids, 'hero_mianpao', 'hero_xuanyi']) {
    const g = await loader.parseAsync(asset(id + '.glb'), '');
    const m = g.scene.getObjectByName('body') as SkinnedMesh;
    const { position, normal, color } = m.geometry.attributes;
    const read = () => Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
    const before = read();
    const h = new Human(chars, id, g);
    expect(h.body.cm.expression.value.length(), id).toBe(0);
    expect(h.body.lod1!.geometry.attributes.position, id).toBe(position);
    const dq = h.body.cm.dq.value;
    const after = read();
    let moved = 0, worst = 0;
    for (const [i, p] of after.entries()) {
      if (color.getZ(i) > .06 || p.distanceTo(before[i]) * dq.w < .0005) continue;
      moved++;
      worst = Math.max(worst, Math.abs(1 - new Vector3().fromBufferAttribute(normal, i).length()));
    }
    if (id === 'water' || id === 'zaopo') {
      // 從正面朝額角或側面朝白鬢打光線，第一層應為髮殼。單位跟 sculptFace 一樣是瞳距 62mm。
      const eye = (name: string) => h.body.by.get(name)!.getWorldPosition(new Vector3());
      const left = eye('eye_l'), right = eye('eye_r'), mm = left.distanceTo(right) / 62;
      const center = left.lerp(right, .5).sub(new Vector3(dq.x, dq.y, dq.z));
      const surface = new Mesh(m.geometry, new MeshBasicMaterial({ side: DoubleSide }));
      const points = id === 'water'
        ? [-34, -31, -28].map(x => new Vector3(x, 75, 130))
        : [new Vector3(130, 28, -43), new Vector3(130, 28, -19), new Vector3(130, 34, -41)];
      const direction = id === 'water' ? new Vector3(0, 0, -1) : new Vector3(-1, 0, 0);
      for (const point of points) {
        const origin = point.multiplyScalar(mm).add(center).divideScalar(dq.w);
        const hits = new Raycaster(origin, direction).intersectObject(surface);
        expect(Math.floor(color.getZ(hits[0]!.face!.a) * 255 / 16)).toBe(10);
        expect((hits[1]!.distance - hits[0]!.distance) * dq.w / mm).toBeGreaterThan(.4);
      }
      // 檢查上移的頸口不會從下巴前側露出。從正面看到的第一層皮膚必須屬於臉圖集。
      for (const x of [-7, 2, 7]) for (const y of [-89, -91, -93]) {
        const origin = new Vector3(x, y, 130).multiplyScalar(mm).add(center).divideScalar(dq.w);
        const hits = new Raycaster(origin, new Vector3(0, 0, -1)).intersectObject(surface);
        expect(hits[0]!.uv!.x, id).toBeGreaterThan(.5);
      }
      surface.material.dispose();
    }
    expect(moved, id).toBeGreaterThan(80);
    expect(worst, id).toBeLessThan(.02);
    const second = new Human(chars, id, g);
    expect(read().every((p, i) => p.equals(after[i])), id).toBe(true);
    h.dispose();
    second.dispose();
  }
});

it('對話越肩鏡頭中 22 公分的臉在 1080p 佔 300–410 像素，切回主角仍在框內', () => {
  for (const distance of [1.5, 1.8, 2.1]) {
    const cam = new PerspectiveCamera(50, 16 / 9, .15, 420), rig = new Rig(cam);
    const a = new Vector3(0, 1.55, 0), b = new Vector3(0, 1.53, distance);
    rig.startTalk(a, b, null);
    for (const who of ['b', 'a'] as const) {
      rig.talk!.speaker = who;
      rig.cut();
      rig.update(1 / 60, a, new Vector3(), {
        space: null, ground: () => 0, zone: DATA.zones.village!, auto: false, height: 1.7, fight: false, lock: null,
      });
      cam.updateMatrixWorld();
      const point = (dy: number) => rig.face!.clone().add(new Vector3(0, dy, 0)).project(cam);
      const height = 540 * (point(.11).y - point(-.11).y);
      expect(height).toBeGreaterThan(300);
      expect(height).toBeLessThan(410);
      expect(point(.16).y).toBeLessThan(1);
      expect(point(-.13).y).toBeGreaterThan(-.4);
    }
  }
});

it('實體眼瞼眨合再張開，收聲時下頜與唇回位，十指沿各自的指骨展開', async () => {
  const asset = (file: string) => Uint8Array.from(readFileSync(root + 'public/assets/chars/' + file)).buffer;
  const human = new AnimLib(asset('human.anim'), 'pelvis', ['foot_l', 'foot_r']);
  const chars = { human, atlas: new Texture() } as CharLib;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const h = new Human(chars, 'innkeeper', await loader.parseAsync(asset('innkeeper.glb'), ''));
  const body = h.body, { uv, skinIndex } = body.lod0.geometry.attributes;
  const tips = new Set<string>();
  for (let i = 0; i < uv.count; i++) {
    const bone = body.lod0.skeleton.bones[skinIndex.getX(i)]!;
    if (!/^(index|middle|ring|pinky|thumb)_03_/.test(bone.name)) continue;
    if (uv.getX(i) > .36 && uv.getX(i) < .5) tips.add(bone.name);
  }
  expect(tips.size).toBe(10);
  body.cloth = false;
  const jaw = body.by.get('jaw')!, rest = jaw.quaternion.clone(), lid = body.by.get('lid_r')!;
  const eyeOpen = lid.quaternion.clone(), talk: number[] = [], blink: number[] = [];
  for (let i = 0; i < 150; i++) {
    body.talk = i < 120 ? 1 : 0;
    body.apply(1 / 60, null);
    talk.push(jaw.quaternion.angleTo(rest));
    blink.push(lid.quaternion.angleTo(eyeOpen));
  }
  expect(Math.max(...blink)).toBeGreaterThan(.70);
  expect(blink.at(-1)).toBeLessThan(.05);
  expect(Math.max(...talk)).toBeGreaterThan(.07);
  expect(talk.at(-1)).toBeLessThan(.001);
  expect(body.cm.expression.value.w).toBeCloseTo(0);
  h.dispose();
});

it('隔櫃低頭工作時仍拍到掌櫃正臉，身高差不會觸發半張側臉的雙人鏡位', () => {
  const zone = DATA.zones.inn1!, space = spaceOf('inn1', zone);
  const [x, z] = zone.places.counter!.pos;
  for (const d of [1.5, 1.9]) for (const height of [1.34, 1.42, 1.5]) {
    const cam = new PerspectiveCamera(50, 16 / 9, .15, 420), rig = new Rig(cam);
    const a = new Vector3(x, 1.63, z + d), b = new Vector3(x, height, z);
    rig.yaw = 0;
    rig.startTalk(a, b, space, zone.bounds);
    rig.cut();
    rig.update(1 / 60, a, new Vector3(), {
      space, ground: space.height, zone, auto: false, height: 1.7, fight: false, lock: null,
    });
    expect(cam.fov).toBeLessThan(25);
    expect(cam.position.clone().sub(b).normalize().z).toBeGreaterThan(.8);
    expect(Math.abs(b.clone().project(cam).x)).toBeLessThan(.4);
  }
});
