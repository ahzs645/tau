import type { OpenCascadeInstance } from 'libcascade';

type Bindings = Pick<
  OpenCascadeInstance,
  | 'FS'
  | 'StlAPI_Reader'
  | 'TopoDS_Shape'
  | 'TopoDS'
  | 'BRepBuilderAPI_Sewing'
  | 'ShapeFix_Solid'
  | 'ShapeUpgrade_UnifySameDomain'
>;

/** Keep the original mating surfaces. STL stores disconnected triangles, so sew them before exporting a solid. */
export function templateSolid(oc: Bindings, bytes: Uint8Array, name: string) {
  const shape = new oc.TopoDS_Shape();
  const reader = new oc.StlAPI_Reader();
  const sewing = new oc.BRepBuilderAPI_Sewing(1e-6, true, true, true, false);
  const fixer = new oc.ShapeFix_Solid();
  oc.FS.writeFile(name, bytes);
  try {
    if (!reader.Read(shape, name)) throw new Error(`Could not read ${name}.`);
    sewing.Add(shape);
    sewing.Perform();
    const sewed = sewing.SewedShape();
    const shell = oc.TopoDS.Shell(sewed);
    const solid = fixer.SolidFromShell(shell);
    shell.delete();
    sewed.delete();
    const unify = new oc.ShapeUpgrade_UnifySameDomain(solid, true, true, false);
    unify.Build();
    const result = unify.Shape();
    unify.delete();
    solid.delete();
    return result;
  } finally {
    oc.FS.unlink(name);
    fixer.delete();
    sewing.delete();
    reader.delete();
    shape.delete();
  }
}
