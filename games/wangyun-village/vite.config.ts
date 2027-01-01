import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { packModels } from './tools/pack-models.ts';
import { yamlData } from './tools/yaml-data.ts';

export default defineConfig({
  base: './',
  plugins: [packModels(fileURLToPath(new URL('./public', import.meta.url))), yamlData(fileURLToPath(new URL('./data', import.meta.url)))],
  build: {
    target: 'es2022', chunkSizeWarningLimit: 1200, assetsInlineLimit: 2048,
    rollupOptions: { output: { manualChunks: (id: string) => (id.includes('node_modules/three') ? 'three' : undefined) } },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 30_000 /* 逐機位算鏡頭的測試在慢的機器上會超過預設的 5 秒 */ },
});
