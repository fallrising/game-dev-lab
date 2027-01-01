import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { DATA } from './helpers.ts';
import { Kit, FLAG_LINING } from '../src/render/kit.ts';
import { newOut } from '../src/render/arch.ts';
import { interior } from '../src/render/rooms.ts';

// 只留下真正的建築與家具。射線不能靠外層保險殼或遠山景片接住。
describe('回身看出口', () => {
  for (const [id,zone] of Object.entries(DATA.zones)) {
    if(zone.kind!=='interior') continue;
    it(id + ' 能穿過門洞，看到踏步及實景',()=>{
      const k=new Kit(),out=newOut();
      interior(k,zone,out).dispose();
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.BufferAttribute(k.pos.subarray(0,k.n*3),3));
      geo.setIndex(k.idx.filter(i=>!(k.at[i*4]! & FLAG_LINING)));
      const material=new THREE.MeshBasicMaterial(), mesh=new THREE.Mesh(geo,material);
      const hd=zone.size![1]/2+.3;
      const ray=new THREE.Raycaster();
      // 樓梯往下走，平台比地面高 7 cm。院落的三道視線要分別落在踏步、石路、偏廂。
      const hit=(x:number,y:number,z:number,dy:number,dz:number)=>{
        ray.set(new THREE.Vector3(x,y,hd+z),new THREE.Vector3(0,dy,dz).normalize());
        return ray.intersectObject(mesh)[0]!.point;
      };
      expect(hit(0,1,.34,-1,0).y).toBeCloseTo(.07,2);
      if(zone.layout.up) {
        expect(hit(0,1,1.4,-1,0).y).toBeLessThan(-.4);
        expect(hit(0,1.6,-2,0,1).z-hd).toBeGreaterThan(4);
      } else {
        expect(hit(.1,1,2.3,-1,0).y).toBeCloseTo(.007,2);
        for(const x of [-.12,0,.12]){
          const d=hit(x,1.58,-2,0,1).z-hd;
          expect(d).toBeGreaterThan(4);
          expect(d).toBeLessThan(5.4);
        }
      }
      geo.dispose(); material.dispose();
    });
  }
});

it('櫃上小盒的八個倒角從外側都看得到',()=>{
  const k=new Kit();
  k.box(0,0,0,.26,.26,.26,{l:'furn'},{bevel:.025});
  const m=new THREE.Mesh(k.build(),new THREE.MeshBasicMaterial());
  for(const x of [1,-1]) for(const y of [1,-1]) for(const z of [1,-1]){
    const eye=new THREE.Vector3(x,y,z);
    const hits=new THREE.Raycaster(eye,eye.clone().negate().normalize()).intersectObject(m);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.point.x*x).toBeCloseTo(.13-2*.025/3,5);
  }
  m.geometry.dispose(); m.material.dispose();
});
