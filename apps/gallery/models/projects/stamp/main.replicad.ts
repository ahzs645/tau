import { cast, getOC } from 'replicad';
import { replicadBindings } from './GalleryBRep/bindings.js';
import { createModel, defaultParams } from './model.js';
export { defaultParams, jsonSchema } from './model.js';

export default function main(params = defaultParams) {
  const result = createModel({ ...replicadBindings(), FS: getOC().FS })(params);
  return cast(result);
}
