import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { type CharLib, Human } from '../src/render/actors.ts';
import { AnimLib } from '../src/render/anim.ts';
import { heldMaterial } from '../src/render/held.ts';
import { WaterYoke } from '../src/render/water.ts';
import { advance, START_CLOCK } from '../src/sim/clock.ts';
import { layoutOf } from '../src/sim/layout.ts';
import { npcPose, WATER_PERIOD } from '../src/sim/schedule.ts';
import { DATA, newGame, root, spaceOf } from './helpers.ts';

const c = newGame();
const pose = (clock: number) => npcPose(DATA, 'water', c.state, clock)!;
const start = advance(START_CLOCK, WATER_PERIOD - pose(START_CLOCK).waterTime!);

it('挑水路徑、時鐘、雨天、換區及日夜交接', () => {
  const space = spaceOf('village', DATA.zones.village!);
  let last = pose(start);
  for (let i = 1; i <= WATER_PERIOD * 60; i++) {
    const t = advance(start, i / 60), p = pose(t);
    expect(p.zone).toEqual('village');
    expect(space.free(p.x, p.z, .26)).toBe(true);
    expect(Math.hypot(p.x - last.x, p.z - last.z)).toBeLessThan(.021);
    if (i === 17 * 60) expect(p.z).toBeCloseTo(1.9);
    last = p;
  }
  expect(last.z).toBeCloseTo(-1.7);
  const saved = pose(start);
  expect(pose(580).place).toBe('under_eaves');
  expect(pose(580).waterTime).toBeUndefined();
  expect(pose(1350).zone).toBe('wang');
  expect(pose(start)).toEqual(saved);
});

it('灶婆婆的手繩上端連到窗繩紅結，補償石階高差', () => {
  const zone = DATA.zones.mason!;
  const rope = layoutOf('mason', zone).props.find(p => p.k === 'pull_rope')!;
  const [x, z] = zone.places.rope_side!.pos;
  const floor = spaceOf('mason', zone).height;
  const knot = floor(rope.x, rope.z) + rope.y! + Number(rope.dy);
  expect(rope.x + Number(rope.dx)).toBeCloseTo(x);
  expect(rope.z + Number(rope.dz)).toBeCloseTo(z + .57);
  const palm = floor(x, z) + 1.18;
  expect(palm).toBeGreaterThan(knot - .18);
  expect(palm).toBeLessThan(knot - .02);
});

const asset = (name: string) => {
  const data = readFileSync(root + 'public/assets/chars/' + name);
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
};
it('正式骨架取樣：兩桶依次入井、掛擔、澆花、空桶返程，腳底和握距可量', async () => {
  const human = new AnimLib(asset('human.anim'), 'pelvis', ['foot_l', 'foot_r']);
  const chars = { human, atlas: new Texture(), held: heldMaterial() } as CharLib;
  const model = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(asset('water.glb'), '');
  const h = new Human(chars, 'water', model), rig = new WaterYoke(chars.held);
  h.body.cloth = false; h.time = h.gait.ph = 0;
  const hand: number[] = [], feet: Vector3[][] = [], slip: number[] = [], dips = [0, 0];
  const joint = (name: string) => new Vector3().setFromMatrixPosition(h.body.by.get(name)!.matrixWorld);
  let bottom = 10, rim = 10, hooks = 0;
  const dt = 1 / 30;
  for (let i = 1; i < WATER_PERIOD / dt; i++) {
    const t = i * dt, p = pose(advance(start, t));
    h.carry({ ...p, y: 0, vx: 0, vz: p.moving ? (t < 20 ? 1.2 : -1.2) : 0 }, t, dt, () => 0, rig);
    for (const [i, { pail, water, rope }] of rig.buckets.entries()) {
      const { x, y, z } = pail.getWorldPosition(new Vector3()), r = Math.hypot(x - 3.6, z + 3.2);
      bottom = Math.min(y, bottom);
      if (r > .55 && r < 1.18) rim = Math.min(y, rim);
      if (r < .55 && y < .3) dips[i]!++;
      if (t > 12.7 && t < 14.8) {
        hooks++;
        const finger = joint('middle_02_' + (i === 0 ? 'r' : 'l'));
        const yoke = rig.pole.worldToLocal(finger);
        hand.push(Math.hypot(yoke.y + .012, yoke.z));
        expect(water.visible).toBe(true);
        expect(rope.position.distanceTo(rig.pole.position)).toBeCloseTo(.504, 2);
      }
      if (t > 21) expect(water.visible).toBe(false);
    }
    if (t > 12.7 && t < 14.8) feet.push([joint('foot_l'), joint('foot_r')]);
  }
  const lo = Math.min(...feet.flat().map(p => p.y)) + .035;
  for (let i = 1; i < feet.length; i++) for (const k of [0, 1]) {
    const a = feet[i - 1]![k]!, b = feet[i]![k]!;
    if (Math.max(a.y, b.y) < lo) slip.push(Math.hypot(a.x - b.x, a.z - b.z) / dt);
  }
  const median = slip.sort((a, b) => a - b)[slip.length >> 1]!;
  console.table({ bottom, rim, hooks, maxHand: Math.max(...hand), median });
  expect(Math.min(...dips)).toBeGreaterThan(10);
  expect(bottom).toBeGreaterThan(-.01);
  expect(rim).toBeGreaterThan(.86);
  expect(hooks).toBeGreaterThan(120);
  expect(Math.max(...hand)).toBeLessThan(.035);
  expect(median).toBeLessThan(.07);
  expect(rig.sounds.filter(q => q.k === 'splash')).toHaveLength(2);
  for (const k of ['rope', 'loadedStep', 'emptyStep', 'bucket', 'fullBucket', 'pour']) expect(rig.sounds.some(s => s.k === k)).toBe(true);
  // 汲水中、挑擔中和卸桶時打斷。復讀同一秒不應補發舊聲或重建木桶。
  const pails = rig.buckets.map(q => q.pail);
  for (const t of [2.4, 13.3, 17.1]) {
    const p = pose(advance(start, t)), d = { ...p, y: 0, vx: 0, vz: 0 };
    rig.sounds.length = 0;
    h.talking = true;
    for (let i = 0; i < 25; i++) h.carry(d,t,dt,() => 0,rig, i < 20 ? 1.8 : 0);
    expect(rig.sounds).toHaveLength(0);
    h.talking = false;
    h.carry(d,t + dt,dt,() => 0,rig);
    for (const [i, bucket] of rig.buckets.entries()) {
      expect(bucket.pail).toBe(pails[i]);
      expect(bucket.pail.visible && bucket.rope.visible).toBe(true);
    }
  }
  rig.leave(3.6,0,-1.7);
  for (const bucket of rig.buckets) expect(bucket.water.visible).toBe(false);
}, 30000);

it('各職業以正式骨架連續工作，停工後不拖著上一件工具', async () => {
  const human = new AnimLib(asset('human.anim'), 'pelvis', ['foot_l', 'foot_r']);
  const chars = { human, atlas: new Texture(), held: heldMaterial() } as CharLib;
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const list = [
    ['girl', 'pound', 'mortar', 'pestle'],
    ['girl', 'sort', 'teaBag', 'herb'],
    ['smith', 'bellows', 'pumpBox', 'pumpHandle'],
    ['wang', 'loom', 'shuttle'],
    ['water', 'wash', 'basin', 'laundry'],
    ['innkeeper', 'wipe', 'rag'],
    ['innkeeper', 'sweep', 'broom'],
    ['farmer', 'pick', 'teaBag', 'herb'],
    ['farmer', 'plant', 'hoe'],
    ['peddler', 'sell', 'cup'],
    ['scholar', 'read', 'book'],
    ['scholar', 'study', 'book'],
    ['chess', 'chess', 'piece'],
    ['zaopo', 'haul', 'hemp'],
    ['zaopo', 'tongs', 'tongs'],
    ['doctor', 'study', 'book'],
    ['fubo', 'sell', 'cup'],
    ['zaopo', 'stir', 'ladle'],
    ['wang', 'stir', 'ladle'],
    ['shitou', 'carve', 'chisel'],
    ['achui', 'hammer', 'hammer'],
  ];
  const drive = {x:0, y:0, z:0, vx:0, vz:0, face:0};
  for (const [id, act, ...tools] of list) {
    const h = new Human(chars, id!, await gltf.parseAsync(asset(id + '.glb'), ''));
    h.body.cloth = false; h.time = 0;
    const glove = () => new Vector3().setFromMatrixPosition(h.body.by.get(act === 'tongs' ? 'middle_02_l' : 'middle_02_r')!.matrixWorld);
    const tool = (name: string) => h.body.root.getObjectByName(name) ?? h.held.get('tool');
    let max = 0;
    for (let i = 0; i < 48; i++) {
      if (act === 'tongs') h.elbow = new Vector3(.22, 1.02, 1.34);
      h.live(drive, act!, 1/24, () => 0);
      for (const name of tools) expect(tool(name)?.visible, id + ' ' + name).toBe(true);
      const item = tool(tools.at(-1)!)!;
      const hand = item.worldToLocal(glove());
      const shaft = ['broom', 'ladle', 'pestle', 'hoe', 'hemp'].includes(tools.at(-1)!);
      const dx = shaft ? Math.hypot(hand.x, hand.z) : hand.length();
      max = Math.max(max, dx);
      if (act === 'tongs' && i > 24) {
        const jaw = item.localToWorld(new Vector3(0, .832, 0));
        expect(jaw.distanceTo(h.elbow!)).toBeLessThan(.002);
      }
    }
    expect(Number.isFinite(max), act).toBe(true);
    // 有柄的量指節到軸線，拈起的小物量指節到物件中心。
    if (['pound', 'sweep', 'plant', 'haul', 'stir'].includes(act!)) expect(max, id + ' ' + act).toBeLessThan(.061);
    if (['pick', 'chess'].includes(act!) || id === 'girl' && act === 'sort') expect(max, act).toBeLessThan(.023);
    h.live({...drive, vz:1}, 'walk', 1/24, () => 0);
    for (const name of tools) expect(tool(name)?.visible, id + ' ' + name).not.toBe(true);
    h.dispose();
  }
}, 30000);
