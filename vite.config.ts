/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

/** Single file: the ifc-lite engine inlined gzip-packed (see src/geometry.ts), no geometry workers. */
function inlineIfcLite(): Plugin {
  let dataUrl = '';
  return {
    name: 'inline-ifc-lite',
    enforce: 'pre',
    transform(code, id) {
      if (id.includes('@ifc-lite/wasm/pkg-core/ifc-lite.js')) {
        if (!dataUrl) {
          const wasm = readFileSync(new URL('./node_modules/@ifc-lite/wasm/pkg-core/ifc-lite_bg.wasm', import.meta.url));
          dataUrl = `data:application/wasm+gzip;base64,${gzipSync(wasm, { level: 9 }).toString('base64')}`;
        }
        return `const __IFC_LITE_WASM__ = ${JSON.stringify(dataUrl)};\n` + code.replaceAll("new URL('ifc-lite_bg.wasm', import.meta.url)", '__IFC_LITE_WASM__');
      }
      if (id.includes('@ifc-lite/geometry') && code.includes("new URL('./geometry.worker.js', import.meta.url)")) {
        return code.replace("new Worker(new URL('./geometry.worker.js', import.meta.url), { type: 'module' })", "(() => { throw new Error('no geometry workers in the single file'); })()");
      }
      return null;
    },
  };
}

/** ifc-lite names the full engine as a fallback beside the core one; leave it out (10 MB). */
function skipFullIfcLite(): Plugin {
  return {
    name: 'skip-full-ifc-lite',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('@ifc-lite/geometry') || !code.includes("new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url)")) return null;
      return code.replace("new URL('../../wasm/pkg/ifc-lite_bg.wasm', import.meta.url)", 'null');
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [preact(), skipFullIfcLite(), ...(mode === 'single' ? [inlineIfcLite(), viteSingleFile()] : [])],
  resolve: { alias: [{ find: /^@ifc-lite\/wasm$/, replacement: '@ifc-lite/wasm/core' }] },
  worker: { format: 'es' },
  build: mode === 'lib' ? {
    // The discipline package for a host: ifc-lite stays the host's (peer dependency), the rest is bundled.
    outDir: 'dist-lib',
    copyPublicDir: false,
    lib: { entry: 'src/extension.tsx', formats: ['es'], fileName: 'admp-interiors', cssFileName: 'admp-interiors' },
    rollupOptions: { external: [/^@ifc-lite\//] },
    target: 'es2022',
    chunkSizeWarningLimit: 8000,
  } : {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    assetsInlineLimit: mode === 'single' ? 100_000_000 : 4096,
    chunkSizeWarningLimit: 8000,
    target: 'es2022',
  },
  test: { environment: 'node' },
}));
