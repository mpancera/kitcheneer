/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The ifc-lite geometry engine (Rust compiled to WebAssembly), one per page.
 * In the single-file build its binary is inlined as a data: URL; a hosted page
 * may not fetch those, so such fetches are answered here from the inlined bytes.
 */

import { GeometryProcessor, type MeshData } from '@ifc-lite/geometry';

let installed = false;
function installInlineWasmFetch(): void {
  if (installed || typeof globalThis.fetch !== 'function') return;
  installed = true;
  const real = globalThis.fetch.bind(globalThis);
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith('data:')) return real(input, init);
    const comma = url.indexOf(',');
    const head = url.slice(5, comma);
    const body = url.slice(comma + 1);
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const type = head.replace(/;base64$/, '');
    const headers = { 'Content-Type': type.includes('wasm') ? 'application/wasm' : type };
    if (type.endsWith('+gzip')) {
      const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Response(stream).arrayBuffer().then((buf) => new Response(buf, { status: 200, headers }));
    }
    return Promise.resolve(new Response(bytes as BlobPart, { status: 200, headers }));
  }) as typeof fetch;
}
installInlineWasmFetch();

let processor: Promise<GeometryProcessor> | null = null;
export function engine(): Promise<GeometryProcessor> {
  if (!processor) {
    processor = (async () => {
      const p = new GeometryProcessor();
      await p.init();
      return p;
    })();
    processor.catch(() => (processor = null));
  }
  return processor;
}

let queue: Promise<unknown> = Promise.resolve();
/** Meshes for an IFC text or file; one run at a time, the engine is not re-entrant. */
export function meshes(bytes: Uint8Array): Promise<MeshData[]> {
  const run = queue.then(async () => {
    const p = await engine();
    const r = await p.process(bytes);
    return r.meshes;
  });
  queue = run.catch(() => undefined);
  return run;
}

export type { MeshData };
