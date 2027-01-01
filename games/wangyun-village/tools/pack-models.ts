// Pages 不一定壓縮 GLB。保留原檔給不支援串流解壓縮的瀏覽器和素材檢查工具。
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import type { Plugin } from 'vite';

export function packModels(publicDir: string): Plugin {
  return {
    name: 'pack-models',
    apply: 'build',
    generateBundle() {
      for (const folder of ['env', 'chars']) {
        const dir = join(publicDir, 'assets', folder);
        for (const file of readdirSync(dir)) {
          if (!file.endsWith('.glb')) continue;
          const source = deflateSync(readFileSync(join(dir, file)), { level: 9 });
          this.emitFile({ type: 'asset', fileName: `assets/${folder}/${file}.dfl`, source });
        }
      }
    },
  };
}
