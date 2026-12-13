import { createRuntimeClient } from '@taucad/runtime/client';
import { createWebWorkerClientOptions } from '@taucad/runtime/transport/web';
import { createGallerySessionWithClient } from '#runtime/session.js';
import type { GalleryKernel, GallerySession, GallerySessionInput, GallerySessionOptions } from '#runtime/types.js';

const createWorker = (kernel: Exclude<GalleryKernel, 'manifold'>): Worker => {
  switch (kernel) {
    case 'openscad': {
      return new Worker(new URL('workers/openscad.worker.ts', import.meta.url), { type: 'module' });
    }
    case 'opencascade': {
      return new Worker(new URL('workers/opencascade.worker.ts', import.meta.url), { type: 'module' });
    }
    case 'replicad': {
      return new Worker(new URL('workers/replicad.worker.ts', import.meta.url), { type: 'module' });
    }
    case 'openrscad': {
      return new Worker(new URL('workers/openrscad.worker.ts', import.meta.url), { type: 'module' });
    }
  }
};

/** Start one selected kernel in a dedicated worker; parameter changes reuse its document. */
export const createGallerySession = async (
  input: GallerySessionInput,
  options?: GallerySessionOptions,
): Promise<GallerySession> => {
  if (input.kernel === 'manifold') {
    const { createManifoldSession } = await import('#runtime/manifold.js');
    return createManifoldSession(
      input,
      options,
      () => new Worker(new URL('workers/manifold.worker.ts', import.meta.url), { type: 'module' }),
    );
  }
  const makeClient = (kernel: Exclude<GalleryKernel, 'manifold'>) => {
    const client = createRuntimeClient(
      createWebWorkerClientOptions({
        createWorker: () => createWorker(kernel),
        operationTimeout: input.operationTimeout ?? 120_000,
      }),
    );
    client.setTranscodeTimeout(input.operationTimeout ?? 120_000);
    return client;
  };
  return createGallerySessionWithClient(makeClient(input.kernel), input, {
    ...options,
    compiler: input.constructionEntry ? makeClient('openscad') : undefined,
  });
};
