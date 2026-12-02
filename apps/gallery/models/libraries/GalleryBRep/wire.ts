import type * as Cascade from 'libcascade';

export type Point3 = readonly [number, number, number];

/** Build a closed wire from straight edges with constructors available in both OCCT builds. */
export function closedWire(
  oc: Pick<typeof Cascade, 'BRepBuilderAPI_MakeEdge' | 'BRepBuilderAPI_MakeWire' | 'gp_Pnt'>,
  vertices: readonly Point3[],
) {
  const builder = new oc.BRepBuilderAPI_MakeWire();
  try {
    for (let i = 0; i < vertices.length; i++) {
      const start = new oc.gp_Pnt(...vertices[i]!);
      const end = new oc.gp_Pnt(...vertices[(i + 1) % vertices.length]!);
      const segment = new oc.BRepBuilderAPI_MakeEdge(start, end);
      const edge = segment.Edge();
      builder.Add(edge);
      edge.delete();
      segment.delete();
      end.delete();
      start.delete();
    }
    return builder.Wire();
  } finally {
    builder.delete();
  }
}

/** Revolve the radius/height section. Both runtimes retain an analytic conical face. */
export function frustum(
  oc: Parameters<typeof closedWire>[0] &
    Pick<typeof Cascade, 'BRepBuilderAPI_MakeFace' | 'BRepPrimAPI_MakeRevol' | 'gp_Ax1' | 'gp_Dir'>,
  bottom: number,
  top: number,
  height: number,
) {
  const vertices: Point3[] = [[0, 0, 0]];
  if (bottom > 0) vertices.push([bottom, 0, 0]);
  if (top > 0) vertices.push([top, 0, height]);
  vertices.push([0, 0, height]);
  const wire = closedWire(oc, vertices);
  const faceBuilder = new oc.BRepBuilderAPI_MakeFace(wire, true);
  const face = faceBuilder.Face();
  const origin = new oc.gp_Pnt(0, 0, 0);
  const direction = new oc.gp_Dir(0, 0, 1);
  const axis = new oc.gp_Ax1(origin, direction);
  const revolve = new oc.BRepPrimAPI_MakeRevol(face, axis, false);
  const solid = revolve.Shape();
  revolve.delete();
  axis.delete();
  direction.delete();
  origin.delete();
  face.delete();
  faceBuilder.delete();
  wire.delete();
  return solid;
}
