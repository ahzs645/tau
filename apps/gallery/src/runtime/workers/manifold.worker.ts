import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { openModel } from '#models/projects/scanruler/scanruler.js';
import type { ModelProcessor, ModelRequest } from '#models/projects/scanruler/scanruler.js';
import type { GallerySessionInput } from '#runtime/types.js';

let processModel: ModelProcessor | undefined;
globalThis.addEventListener(
  'message',
  async ({ data }: MessageEvent<ModelRequest | { type: 'open'; files: GallerySessionInput['files'] }>) => {
    try {
      if (data.type === 'open') {
        processModel = await openModel(data.files, wasmUrl);
        globalThis.postMessage({ bytes: new Uint8Array() });
        return;
      }
      if (!processModel) {
        throw new Error('Open the model before rendering.');
      }
      globalThis.postMessage(await processModel(data));
    } catch (error) {
      globalThis.postMessage({ error: error instanceof Error ? error.message : String(error) });
    }
  },
);
