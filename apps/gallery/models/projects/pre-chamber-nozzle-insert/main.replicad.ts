import { cast } from 'replicad';
import { replicadBindings } from './GalleryBRep/bindings.js';
import { createModel, defaultParams } from './model.js';
export { defaultParams } from './model.js';

export default function main(params = defaultParams) {
  const oc = replicadBindings();
  const build = createModel(oc, (origin, direction, radius, length) => {
    const point = new oc.gp_Pnt(...origin);
    const normal = new oc.gp_Dir(...direction);
    const axis = new oc.gp_Ax2(point, normal);
    const drill = new oc.BRepPrimAPI_MakeCylinder(axis, radius, length);
    const tool = drill.Shape();
    drill.delete();
    axis.delete();
    normal.delete();
    point.delete();
    return tool;
  });
  return cast(build(params));
}
