import { createNodeClient } from '@taucad/runtime/node';
import type { AnyRuntimeDefinition } from '@taucad/runtime/worker';
import { openModel } from '#models/projects/scanruler/scanruler.js';
import { createGallerySessionWithClient } from '#runtime/session.js';
import type { GalleryKernel, GallerySession, GallerySessionInput, GallerySessionOptions } from '#runtime/types.js';

const loadRuntime = async (kernel: Exclude<GalleryKernel, 'manifold'>): Promise<AnyRuntimeDefinition> => {
  switch (kernel) {
    case 'openscad': {
      const { runtime } = await import('#runtime/definitions/openscad.js');
      return runtime;
    }
    case 'opencascade': {
      const { runtime } = await import('#runtime/definitions/opencascade.js');
      return runtime;
    }
    case 'replicad': {
      const { runtime } = await import('#runtime/definitions/replicad.js');
      return runtime;
    }
    case 'openrscad': {
      const { runtime } = await import('#runtime/definitions/openrscad.js');
      return runtime;
    }
  }
};

/**
 * The same gallery document and export policy in Node, without browser globals or a DOM.
 * Run this entry in a child process when a hard deadline is needed: an in-process native call cannot be preempted.
 */
export const createNodeGallerySession = async (
  input: GallerySessionInput,
  options?: GallerySessionOptions,
): Promise<GallerySession> => {
  if (input.kernel === 'manifold') {
    const { createManifoldSession } = await import('#runtime/manifold.js');
    return createManifoldSession(input, options, openModel);
  }
  options?.signal?.throwIfAborted();
  const runtime = await loadRuntime(input.kernel);
  const client = await createNodeClient({ runtime });
  client.setTranscodeTimeout(0);
  if (!input.constructionEntry) {
    return createGallerySessionWithClient(client, input, options);
  }
  try {
    const compiler = await createNodeClient({ runtime: await loadRuntime('openscad') });
    compiler.setTranscodeTimeout(0);
    return await createGallerySessionWithClient(client, input, { ...options, compiler });
  } catch (error) {
    await client.shutdown();
    throw error;
  }
};
