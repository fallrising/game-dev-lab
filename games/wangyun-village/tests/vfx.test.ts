// 特效的網格與材質要重複使用。材質丟掉，three.js 就連編好的著色器一起丟，下一次出招得當場重編，畫面會頓一下。
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HitShape } from '../src/data/schema.ts';
import type { Body } from '../src/render/body.ts';
import { Vfx, WIND_C } from '../src/render/vfx.ts';
import type { Hazard, Projectile } from '../src/sim/battle.ts';

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), SHAPES: HitShape[] = [{ type: 'arc', reach: 2, arc: 120 }, { type: 'line', reach: 4, width: 1 }, { type: 'circle', radius: 1.5, offset: 1 }];
/** 一個只有兩根骨頭的假人，夠讓殘影抄骨架。 */
const dummy = (): Body => { const g = new THREE.BoxGeometry(1, 2, 1), n = g.getAttribute('position').count, bones = [new THREE.Bone(), new THREE.Bone()]; g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4)); const m = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial()); m.add(...bones); m.bind(new THREE.Skeleton(bones)); return { root: new THREE.Group(), lod0: m, atlas: null, cm: { leg: { value: new Float32Array(24) }, legR: { value: new Float32Array(6) }, fwd: { value: new THREE.Vector3(0, 0, 1) } } } as unknown as Body; };
const mats = (v: Vfx) => { const s = new Set<THREE.Material>(); v.group.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) s.add(m); }); return s; };
/** 每種招式的特效各來一輪，直到全部散掉。回傳過程中出現過的材質。 */
const round = (v: Vfx, b: Body) => {
  const all = new Set<THREE.Material>(), tick = (n: number, f?: (i: number) => void) => { for (let i = 0; i < n; i++) { f?.(i); v.update(1 / 60); for (const m of mats(v)) all.add(m); } }, P = { x: 0, y: 1, z: 0, vx: 0, vz: 9 };
  for (const [i, s] of SHAPES.entries()) { v.telegraph('e' + i, 0, i, 0, s, 30, i === 1); tick(45); } v.gather(0, 0, 0, 5); v.ghosts.snap(b, WIND_C, 1, 0.3); tick(12, i => v.dash(0, 0, i * 0.4, 0, 1)); v.arrive(0, 5, 0, 1); tick(90); v.bolt(1, 1); v.veil(0, 0, 0.8); tick(170);
  v.seal({ x: [-2, 2], z: 0 }, true, at(0, 1, 2), 1 / 60); tick(30); v.seal(null, false, at(0, 1, 2), 1 / 60); tick(8, i => v.trail('sword', at(0, 1, i * 0.1), at(0, 2, i * 0.1), at(0, 1.5, 0), true, WIND_C, 1));
  v.projectiles([{ ...P, id: 1, vfx: 'arrow' }, { ...P, id: 2, vfx: 'mist_blade' }] as unknown as Projectile[], 0); v.hazards([{ x: 0, z: 0, id: 1, radius: 1, arm: 0, vfx: 'sword_rain' }] as unknown as Hazard[], 1 / 60); tick(5); v.projectiles([], 0); v.hazards([], 1 / 60); tick(60); return all;
};
describe('特效的網格與材質', () => {
  let drop: ReturnType<typeof vi.spyOn>; beforeEach(() => { drop = vi.spyOn(THREE.Material.prototype, 'dispose'); }); afterEach(() => drop.mockRestore());
  it('暖機過的材質之後一直沿用，打完一輪不會冒出新的', () => { const v = new Vfx(new THREE.MeshBasicMaterial()), b = dummy(); v.warm(b); const warm = mats(v); v.clear(); const kinds = new Set([...warm].map(m => (m as THREE.ShaderMaterial).fragmentShader)); for (let k = 0; k < 3; k++) { for (const m of round(v, b)) expect(kinds.has((m as THREE.ShaderMaterial).fragmentShader), '有一種特效沒列進 warm()').toBe(true); v.clear(); } expect(drop).not.toHaveBeenCalled(); });
  it('同一種預警連放三十次，只用到一份材質', () => { const v = new Vfx(new THREE.MeshBasicMaterial()), s = new Set<THREE.Material>(), base = mats(v); for (let i = 0; i < 30; i++) { v.telegraph('a', 0, 0, i, SHAPES[0]!, 20, false); for (const m of mats(v)) if (!base.has(m)) s.add(m); for (let k = 0; k < 24; k++) v.update(1 / 60); } expect(s.size).toBe(1); expect(drop).not.toHaveBeenCalled(); });
  it('同時出現的預警各有各的顏色與進度', () => { const v = new Vfx(new THREE.MeshBasicMaterial()), base = mats(v); v.telegraph('a', 0, 0, 0, SHAPES[0]!, 60, false); v.telegraph('b', 3, 0, 0, SHAPES[2]!, 20, true); for (let k = 0; k < 10; k++) v.update(1 / 60); const [a, b] = [...mats(v)].filter(m => !base.has(m)) as THREE.ShaderMaterial[]; expect(a!.uniforms.uK!.value).toBeLessThan(b!.uniforms.uK!.value); expect((a!.uniforms.uC!.value as THREE.Vector4).x).not.toBe((b!.uniforms.uC!.value as THREE.Vector4).x); });
  it('換場景時全部收掉，只留常駐的四樣', () => { const v = new Vfx(new THREE.MeshBasicMaterial()), b = dummy(), stay = v.group.children.length; v.warm(b); expect(v.group.children.length).toBeGreaterThan(stay + 6); v.clear(); expect(v.group.children.length).toBe(stay); expect(v.ghosts.group.children.length).toBe(0); });
});

describe('主角劍光的方向與殘留', () => {
  const uniforms = (m: THREE.Mesh) => (m.material as THREE.ShaderMaterial).uniforms;
  it.each([0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5, Math.PI * 0.25])('沿攻擊軸量前後，轉向 %f 弧度也一樣', face => {
    const v = new Vfx(new THREE.MeshBasicMaterial()), pivot = at(14, 1, -6);
    const fx = Math.sin(face), fz = Math.cos(face), point = (d: number) => at(pivot.x + fx * d, 1, pivot.z + fz * d);
    v.trail('player', point(0.3), point(1.6), pivot, true, WIND_C, 1, face);
    const axis = uniforms(v.trails.get('player')!.mesh).uAxis!.value as THREE.Vector3;
    const projection = (p: THREE.Vector3) => axis.dot(at(p.x, p.z, 1));
    expect(projection(point(1.6))).toBeCloseTo(1.6);
    expect(projection(point(-1.2))).toBeCloseTo(-1.2);
    v.gather(pivot.x, pivot.z, face, 6);
    const rush = v.group.children.find(o => o instanceof THREE.Mesh && uniforms(o).uB) as THREE.Mesh;
    for (const d of [0, 0.4, 2, 6]) {
      const p = point(d);
      v.dash(p.x, 0, p.z, fx, fz);
      const u = uniforms(rush);
      expect(projection(u.uB!.value) - d).toBeCloseTo(1.95);
      expect(d - projection(u.uA!.value)).toBeCloseTo(Math.min(1.5, d));
    }
    v.arrive(point(6).x, point(6).z, fx, fz);
    v.update(0.1); expect(rush.visible).toBe(true);
    v.update(0.1); expect(rush.visible).toBe(false);
  });
  it('主角收劍 0.15 秒後殘光已消，敵方仍沿用原時長', () => {
    const v = new Vfx(new THREE.MeshBasicMaterial());
    for (const t of [0, 0.02, 0.15]) {
      v.update(t);
      for (const id of ['player', 'foe']) v.trail(id, at(0, 1, 0), at(t * 20, 1, 1), at(0, 1, 0), t < 0.15, WIND_C, 1, id === 'player' ? 0 : undefined);
      expect(v.trails.get('player')!.mesh.visible).toBe(t === 0.02);
      expect(v.trails.get('foe')!.mesh.visible).toBe(t > 0);
    }
  });
});

it.each([20, 30, 60, 120])('燎原在每秒 %i 格保留同樣的火舌、火星與範圍', fps => {
  const v = new Vfx(new THREE.MeshBasicMaterial());
  const emit = vi.spyOn(v.parts, 'emit');
  const field = { id: 1, x: 1, z: 2, radius: 2, vfx: 'fire' } as Hazard;
  for (let i = 0; i < fps; i++) v.hazards([field], 1 / fps);
  v.hazards([field], 0);
  const flames = emit.mock.calls.filter(p => p[0] === 3);
  expect(flames.length).toBe(120);
  expect(emit.mock.calls.filter(p => p[0] === 1).length).toBe(12);
  for (const [, x, , z] of flames) expect(Math.hypot(x - field.x, z - field.z)).toBeLessThanOrEqual(field.radius);
  v.hazards([], 1 / fps);
  expect(v.fires).toHaveLength(0);
});
