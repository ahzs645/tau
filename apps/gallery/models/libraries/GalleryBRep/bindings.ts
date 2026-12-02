import { getOC } from 'replicad';

type Direct = typeof import('libcascade');
type Replicad = ReturnType<typeof getOC>;
type SharedBindings = Pick<Direct, keyof Direct & keyof Replicad>;

/**
 * Both generated bindings implement the native OCCT calling convention. Their declarations
 * differ on unrelated instance methods (e.g. the reduced build types gp_Trsf.Form() as
 * unknown). Limit the bridge to symbols declared by both builds. Each model requests
 * only the constructors it uses, and shapes stay in the kernel which created them.
 */
export function replicadBindings(): SharedBindings {
  return getOC() as unknown as SharedBindings;
}
