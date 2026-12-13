import { defaultParameters, controls } from '#models/projects/scanruler/parameters.js';
import type { ModelProcessor, ModelRequest, ModelOutput } from '#models/projects/scanruler/scanruler.js';
import { resolveGalleryParameters } from '#runtime/parameters.js';
import type {
  GallerySession,
  GallerySessionInput,
  GallerySessionOptions,
  GalleryParameterDescription,
} from '#runtime/types.js';

type OpenRequest = { type: 'open'; files: GallerySessionInput['files'] };
type OpenModel = (files: GallerySessionInput['files']) => Promise<ModelProcessor> | Worker;

function workerTransport(worker: Worker, renderTimeout: number, signal: AbortSignal) {
  const send = async (request: ModelRequest | OpenRequest): Promise<ModelOutput> => {
    signal.throwIfAborted();
    const result = Promise.withResolvers<ModelOutput>();
    const abort = () => {
      result.reject(new DOMException('Model closed', 'AbortError'));
    };
    const timer = setTimeout(() => {
      worker.terminate();
      result.reject(new Error('Model timed out. Reload to start a new session.'));
    }, renderTimeout);
    signal.addEventListener('abort', abort);
    const message = ({ data }: MessageEvent<ModelOutput | { error: string }>) => {
      if ('error' in data) {
        result.reject(new Error(data.error));
      } else {
        result.resolve(data);
      }
    };
    const failed = (event: ErrorEvent) => {
      result.reject(new Error(event.message || 'Model worker failed.'));
    };
    try {
      worker.addEventListener('message', message);
      worker.addEventListener('error', failed);
      worker.postMessage(request);
      return await result.promise;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      worker.removeEventListener('message', message);
      worker.removeEventListener('error', failed);
    }
  };
  signal.addEventListener(
    'abort',
    () => {
      worker.terminate();
    },
    { once: true },
  );
  return send;
}

/** Run the bundled ScanRuler entry with identical model code in Node and a browser worker. */
export async function createManifoldSession(
  input: GallerySessionInput,
  options: GallerySessionOptions | undefined,
  open: OpenModel,
): Promise<GallerySession> {
  options?.signal?.throwIfAborted();
  if (input.entryPath !== 'scanruler.js') {
    throw new Error('Unknown Manifold entry.');
  }
  const lifecycle = new AbortController();
  const close = () => {
    lifecycle.abort();
  };
  options?.signal?.addEventListener('abort', close, { once: true });
  const dispose = async () => {
    options?.signal?.removeEventListener('abort', close);
    close();
  };
  const parameterDescription: GalleryParameterDescription = {
    defaultParameters,
    controls,
    jsonSchema: undefined,
    parameterManifest: undefined,
  };
  let processModel: ModelProcessor;
  try {
    const backend = open(input.files);
    if (backend instanceof Promise) {
      processModel = await backend;
    } else {
      const send = workerTransport(backend, input.operationTimeout ?? 120_000, lifecycle.signal);
      await send({ type: 'open', files: input.files });
      processModel = send;
    }
    lifecycle.signal.throwIfAborted();
  } catch (error) {
    await dispose();
    throw error;
  }
  // Serialize WASM calls and skip superseded edits before starting their booleans.
  let queue = Promise.resolve();
  const run = async (request: ModelRequest, signal?: AbortSignal) => {
    const check = () => {
      lifecycle.signal.throwIfAborted();
      signal?.throwIfAborted();
    };
    const previous = queue;
    const next = Promise.withResolvers<void>();
    queue = next.promise;
    try {
      await previous;
      check();
      const output = await processModel(request);
      check();
      return output;
    } finally {
      next.resolve();
    }
  };
  let current = resolveGalleryParameters(defaultParameters, input.parameters ?? {});
  let ready = false;
  return {
    parameterDescription,
    dispose,
    async render(parameters, operation) {
      ready = false;
      if (parameters) {
        current = resolveGalleryParameters(defaultParameters, parameters);
      }
      const snapshot = current;
      const { bytes, plate, details } = await run({ type: 'render', parameters: snapshot }, operation?.signal);
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      operation?.signal?.throwIfAborted();
      ready = current === snapshot;
      return {
        ...parameterDescription,
        plate,
        details,
        parameters: snapshot,
        artifact: { mimeType: 'model/gltf-binary', content: bytes },
        artifactHash: Array.from(digest, (v) => v.toString(16).padStart(2, '0')).join(''),
        formats: ['3mf', 'stl', 'glb'],
        issues: [],
      };
    },
    async export(format, operation) {
      if (!ready) {
        throw new Error('Wait for the plate to finish rendering.');
      }
      const name = ['ScanRuler', current['layout'], current['job']].join('-') + '.' + format;
      const { bytes } = await run(
        { type: 'export', format, optimized: operation?.optimizedPlate ?? true },
        operation?.signal,
      );
      return [
        {
          name,
          bytes,
          mimeType: format === '3mf' ? 'model/3mf' : format === 'stl' ? 'model/stl' : 'model/gltf-binary',
        },
      ];
    },
  };
}
