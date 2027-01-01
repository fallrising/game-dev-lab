// 素材載入：KTX2（材質陣列、圖集）、meshopt GLB。帶進度回報；路徑相對於頁面，靜態部署免設定。
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LAYERS } from './layers.ts';

const BASE = import.meta.env.BASE_URL ?? './';
export const url = (p: string) => `${BASE}assets/${p}`;
export class Assets {
  ktx: KTX2Loader; gltf: GLTFLoader; private cache = new Map<string, Promise<unknown>>(); loaded = 0; total = 0; onProgress: (k: number) => void = () => {};
  constructor(public renderer: THREE.WebGLRenderer) {
    this.ktx = new KTX2Loader().setTranscoderPath(`${BASE}basis/`).detectSupport(renderer); this.gltf = new GLTFLoader(); this.gltf.setMeshoptDecoder(MeshoptDecoder); this.gltf.setKTX2Loader(this.ktx);
  }
  private once<T>(key: string, f: () => Promise<T>): Promise<T> {
    let p = this.cache.get(key) as Promise<T> | undefined; if (p) return p;
    this.total++; p = f().finally(() => { this.loaded++; this.onProgress(this.loaded / Math.max(1, this.total)); }); this.cache.set(key, p); return p;
  }
  glb(path: string): Promise<GLTF> {
    return this.once(path, async () => {
      const src = url(path);
      if (import.meta.env.PROD && typeof DecompressionStream !== 'undefined') {
        const response = await fetch(src + '.dfl');
        if (response.ok && response.body) {
          const stream = response.body.pipeThrough(new DecompressionStream('deflate'));
          const buffer = await new Response(stream).arrayBuffer();
          return this.gltf.parseAsync(buffer, src.slice(0, src.lastIndexOf('/') + 1));
        }
      }
      return this.gltf.loadAsync(src);
    });
  }
  tex(path: string, srgb = true): Promise<THREE.CompressedTexture> { return this.once(path, async () => { const t = await this.ktx.loadAsync(url(path)); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.flipY = false; t.needsUpdate = true; return t; }); }
  /** 逐層載入後併成一張壓縮貼圖陣列；drop 捨去最高的幾級 mip（低畫質省記憶體）。 */
  tileArrays(drop = 0, aniso = 8): Promise<{ a: THREE.Texture; n: THREE.Texture }> {
    return this.once('tiles', async () => {
      const load = async (k: 'a' | 'n') => {
        const ts = await Promise.all(LAYERS.map(l => this.once(`tex/${l.name}_${k}`, () => this.ktx.loadAsync(url(`tex/${l.name}_${k}.ktx2`)))));
        const m0 = ts[0]!.mipmaps!.slice(drop) as { data: Uint8Array; width: number; height: number }[], n = ts.length;
        const mips = m0.map((m, i) => { const out = new Uint8Array(m.data.length * n); ts.forEach((t, j) => out.set((t.mipmaps![i + drop] as { data: Uint8Array }).data, j * m.data.length)); return { data: out, width: m.width, height: m.height }; });
        const t = new THREE.CompressedArrayTexture(mips as unknown as ImageData[], mips[0]!.width, mips[0]!.height, n, ts[0]!.format as THREE.CompressedPixelFormat, ts[0]!.type);
        t.colorSpace = k === 'a' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true; ts.forEach(x => x.dispose()); return t as THREE.Texture;
      };
      const [a, n] = await Promise.all([load('a'), load('n')]); return { a, n };
    });
  }
}
