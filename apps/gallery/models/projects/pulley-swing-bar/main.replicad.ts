import { cast } from 'replicad';
import { replicadBindings } from './GalleryBRep/bindings.js';
import { createModel, defaultParams } from './model.js';
export { defaultParams, jsonSchema } from './model.js';

export default function main(params = defaultParams) {
  const result = createModel(replicadBindings())(params);
  return result.map((part) => ({ ...part, shape: cast(part.shape) }));
}
