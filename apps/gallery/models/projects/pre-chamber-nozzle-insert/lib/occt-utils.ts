import type { NCollection_List_TopoDS_Shape as NCollection_List_TopoDS_ShapeInstance } from 'libcascade';
import type { gp_Trsf as gp_TrsfInstance } from 'libcascade';
import { closedWire, frustum } from '../GalleryBRep/wire.js';
/* eslint-disable @typescript-eslint/naming-convention -- OCCT C++ classes/methods use PascalCase. */
/**
 * Minimal OpenCASCADE helpers for the OpenCASCADE variant of this project.
 *
 * Mirrors the OpenSCAD idioms the original model uses — centered cubes,
 * `$fn=6` hex cylinders, `hull()` capsules, booleans, transforms — so the
 * ported model reads like the source. Helpers consume their shape inputs
 * (Emscripten objects are freed as soon as a derived shape exists); build a
 * fresh shape per use like an OpenSCAD module call instead of reusing one.
 */
import type { TopoDS_Shape, TopoDS_Wire } from 'libcascade';
export type Vec3 = readonly [number, number, number];

export function createTools(
  oc: Partial<Pick<typeof import('libcascade'), 'BRepFeat_MakeCylindricalHole'>> &
    Pick<
      typeof import('libcascade'),
      | 'BOPAlgo_GlueEnum'
      | 'BRepAlgoAPI_Common'
      | 'BRepAlgoAPI_Cut'
      | 'BRepAlgoAPI_Fuse'
      | 'BRepBuilderAPI_MakeEdge'
      | 'BRepBuilderAPI_MakeFace'
      | 'BRepBuilderAPI_MakeSolid'
      | 'BRepBuilderAPI_MakeWire'
      | 'BRepBuilderAPI_Sewing'
      | 'BRepBuilderAPI_Transform'
      | 'BRepPrimAPI_MakeCylinder'
      | 'BRepPrimAPI_MakePrism'
      | 'BRepPrimAPI_MakeRevol'
      | 'Geom_ConicalSurface'
      | 'NCollection_List_TopoDS_Shape'
      | 'TopoDS'
      | 'gp_Ax1'
      | 'gp_Ax2'
      | 'gp_Ax3'
      | 'gp_Circ'
      | 'gp_Dir'
      | 'gp_Pnt'
      | 'gp_Trsf'
      | 'gp_Vec'
    > &
    Parameters<typeof closedWire>[0] &
    Parameters<typeof frustum>[0],
) {
  const {
    BOPAlgo_GlueEnum,
    BRepFeat_MakeCylindricalHole,
    BRepAlgoAPI_Common,
    BRepAlgoAPI_Cut,
    BRepAlgoAPI_Fuse,
    BRepBuilderAPI_MakeEdge,
    BRepBuilderAPI_MakeFace,
    BRepBuilderAPI_Transform,
    BRepBuilderAPI_MakeSolid,
    BRepBuilderAPI_MakeWire,
    BRepBuilderAPI_Sewing,
    BRepPrimAPI_MakeCylinder,
    BRepPrimAPI_MakePrism,
    BRepPrimAPI_MakeRevol,
    gp_Ax1,
    gp_Ax2,
    gp_Ax3,
    gp_Circ,
    Geom_ConicalSurface,
    gp_Dir,
    gp_Pnt,
    gp_Trsf,
    gp_Vec,
    NCollection_List_TopoDS_Shape,
    TopoDS,
  } = oc;

  const degToRad = (degrees: number): number => (degrees * Math.PI) / 180;

  type ShapeMaker = { Shape(): TopoDS_Shape; delete(): void };

  /** Run a maker, take its shape, free the maker. */
  function shapeOf(maker: ShapeMaker): TopoDS_Shape {
    const shape = maker.Shape();
    maker.delete();
    return shape;
  }

  /** Cylinder along +Z starting at the origin, like `cylinder(r, h)`. */
  function cylinder(radius: number, height: number): TopoDS_Shape {
    return shapeOf(new BRepPrimAPI_MakeCylinder(radius, height));
  }

  /** Conical frustum along +Z starting at the origin — `cylinder(r1, r2, h)`. */
  function cone(bottomRadius: number, topRadius: number, height: number): TopoDS_Shape {
    if (Math.abs(bottomRadius - topRadius) < 1e-9) {
      return cylinder(bottomRadius, height);
    }

    return frustum(oc, bottomRadius, topRadius, height);
  }

  /**
   * Analytic conical frustum built from several bounded conical faces sewn into
   * one solid. This keeps circular cross-sections while avoiding OCCT boolean
   * failures caused by cutting several oblique ports through one conical face.
   */
  function segmentedCone(
    bottomRadius: number,
    topRadius: number,
    height: number,
    options: {
      readonly segments?: number;
      readonly seamOffsetTurns?: number;
    } = {},
  ): TopoDS_Shape {
    const segments = options.segments ?? 3;
    const seamOffsetTurns = options.seamOffsetTurns ?? 0;
    if (segments < 1) {
      throw new Error('segmentedCone() needs at least one segment');
    }
    if (bottomRadius <= 0 || topRadius <= 0) {
      return cone(bottomRadius, topRadius, height);
    }
    if (Math.abs(bottomRadius - topRadius) < 1e-9) {
      return cylinder(bottomRadius, height);
    }

    const semiAngle = Math.atan((topRadius - bottomRadius) / height);
    const slantHeight = height / Math.cos(semiAngle);
    const sewing = new BRepBuilderAPI_Sewing(1e-6, true, true, true, false);
    const faces: TopoDS_Shape[] = [];
    const addFace = (face: TopoDS_Shape): void => {
      faces.push(face);
      sewing.Add(face);
    };

    for (let index = 0; index < segments; index += 1) {
      addFace(
        conicalPatch(
          bottomRadius,
          semiAngle,
          slantHeight,
          seamOffsetTurns + index / segments,
          seamOffsetTurns + (index + 1) / segments,
        ),
      );
    }
    addFace(circularFace(bottomRadius, 0));
    addFace(circularFace(topRadius, height));

    sewing.Perform();
    const sewed = sewing.SewedShape();
    const shell = TopoDS.Shell(sewed);
    const solidMaker = new BRepBuilderAPI_MakeSolid(shell);
    const solid = solidMaker.Solid();

    solidMaker.delete();
    shell.delete();
    sewed.delete();
    sewing.delete();
    for (const face of faces) {
      face.delete();
    }

    return solid;
  }

  function conicalPatch(
    bottomRadius: number,
    semiAngle: number,
    slantHeight: number,
    startTurn: number,
    endTurn: number,
  ): TopoDS_Shape {
    const origin = new gp_Pnt(0, 0, 0);
    const zDirection = new gp_Dir(0, 0, 1);
    const xDirection = new gp_Dir(1, 0, 0);
    const axes = new gp_Ax3(origin, zDirection, xDirection);
    const coneSurface = new Geom_ConicalSurface(axes, semiAngle, bottomRadius);
    const faceMaker = new BRepBuilderAPI_MakeFace(
      coneSurface,
      startTurn * 2 * Math.PI,
      endTurn * 2 * Math.PI,
      0,
      slantHeight,
      1e-7,
    );
    const face = faceMaker.Face();

    faceMaker.delete();
    coneSurface.delete();
    axes.delete();
    xDirection.delete();
    zDirection.delete();
    origin.delete();
    return face;
  }

  function circularFace(radius: number, z: number): TopoDS_Shape {
    const center = new gp_Pnt(0, 0, z);
    const zDirection = new gp_Dir(0, 0, 1);
    const axes = new gp_Ax2(center, zDirection);
    const circle = new gp_Circ(axes, radius);
    const edgeMaker = new BRepBuilderAPI_MakeEdge(circle);
    const edge = edgeMaker.Edge();
    const wireMaker = new BRepBuilderAPI_MakeWire(edge);
    const wire = wireMaker.Wire();
    const faceMaker = new BRepBuilderAPI_MakeFace(wire, true);
    const face = faceMaker.Face();

    faceMaker.delete();
    wire.delete();
    wireMaker.delete();
    edge.delete();
    edgeMaker.delete();
    circle.delete();
    axes.delete();
    zDirection.delete();
    center.delete();
    return face;
  }

  /**
   * Regular polygonal prism along +Z — OpenSCAD's `cylinder(d, h, $fn=sides)`.
   * OpenSCAD places vertices on the circumscribed circle starting at angle 0,
   * so `circumradius` is `d / 2` and `rotateDeg` matches a wrapping `rotate()`.
   */
  function regularPrism(circumradius: number, height: number, sides: number, rotateDeg = 0): TopoDS_Shape {
    const vertices: [number, number, number][] = [];
    for (let index = 0; index < sides; index += 1) {
      const angle = degToRad(rotateDeg + (index * 360) / sides);
      vertices.push([circumradius * Math.cos(angle), circumradius * Math.sin(angle), 0]);
    }

    const wire = closedWire(oc, vertices);
    const faceMaker = new BRepBuilderAPI_MakeFace(wire, true);
    const face = faceMaker.Face();
    const extrusion = new gp_Vec(0, 0, height);
    const prism = shapeOf(new BRepPrimAPI_MakePrism(face, extrusion, false, true));
    extrusion.delete();
    face.delete();
    faceMaker.delete();
    wire.delete();
    return prism;
  }

  /**
   * Revolve a closed polygon profile around the Z axis — `rotate_extrude()`
   * over `polygon(points)`, with profile points given as `[radius, z]`.
   */
  function revolveZ(profile: ReadonlyArray<readonly [number, number]>): TopoDS_Shape {
    const vertices: [number, number, number][] = [];
    for (const [radius, z] of profile) {
      vertices.push([radius, 0, z]);
    }

    const wire = closedWire(oc, vertices);
    const faceMaker = new BRepBuilderAPI_MakeFace(wire, true);
    const face = faceMaker.Face();
    const origin = new gp_Pnt(0, 0, 0);
    const zDirection = new gp_Dir(0, 0, 1);
    const axis = new gp_Ax1(origin, zDirection);
    const solid = shapeOf(new BRepPrimAPI_MakeRevol(face, axis, false));
    axis.delete();
    zDirection.delete();
    origin.delete();
    face.delete();
    faceMaker.delete();
    wire.delete();
    return solid;
  }

  function transformed(shape: TopoDS_Shape, applyTo: (transform: gp_TrsfInstance) => void): TopoDS_Shape {
    const transform = new gp_Trsf();
    applyTo(transform);
    const operation = new BRepBuilderAPI_Transform(shape, transform, true, false);
    const result = operation.Shape();
    operation.delete();
    transform.delete();
    shape.delete();
    return result;
  }

  function translate(shape: TopoDS_Shape, offset: Vec3): TopoDS_Shape {
    return transformed(shape, (transform) => {
      const vector = new gp_Vec(offset[0], offset[1], offset[2]);
      transform.SetTranslation(vector);
      vector.delete();
    });
  }

  function rotated(shape: TopoDS_Shape, axis: Vec3, degrees: number): TopoDS_Shape {
    return transformed(shape, (transform) => {
      const origin = new gp_Pnt(0, 0, 0);
      const direction = new gp_Dir(axis[0], axis[1], axis[2]);
      const rotationAxis = new gp_Ax1(origin, direction);
      transform.SetRotation(rotationAxis, degToRad(degrees));
      rotationAxis.delete();
      direction.delete();
      origin.delete();
    });
  }

  function rotateZ(shape: TopoDS_Shape, degrees: number): TopoDS_Shape {
    return rotated(shape, [0, 0, 1], degrees);
  }

  function drillCylindricalHole(base: TopoDS_Shape, origin: Vec3, direction: Vec3, radius: number): TopoDS_Shape {
    const length = Math.hypot(direction[0], direction[1], direction[2]);
    if (length < 1e-9) {
      throw new Error('drillCylindricalHole() needs a non-zero direction');
    }

    const center = new gp_Pnt(origin[0], origin[1], origin[2]);
    const axisDirection = new gp_Dir(direction[0] / length, direction[1] / length, direction[2] / length);
    const axis = new gp_Ax1(center, axisDirection);
    if (!BRepFeat_MakeCylindricalHole)
      throw new Error('This drilling operation requires the direct OpenCASCADE binding.');
    const hole = new BRepFeat_MakeCylindricalHole();
    hole.Init(base, axis);
    // Local feature drilling keeps an analytic cylindrical face where a generic
    // cut with an analytic cylinder leaves retained cutter/chamber faces.
    hole.PerformUntilEnd(radius, false);
    const result = hole.Shape();

    hole.delete();
    axis.delete();
    axisDirection.delete();
    center.delete();
    base.delete();
    return result;
  }

  type MultiBooleanOperation = new () => {
    SetArguments(shapes: NCollection_List_TopoDS_ShapeInstance): void;
    SetFuzzyValue?(value: number): void;
    SetGlue?(glue: (typeof BOPAlgo_GlueEnum)[keyof typeof BOPAlgo_GlueEnum]): void;
    SetTools(shapes: NCollection_List_TopoDS_ShapeInstance): void;
    Build(): void;
    SimplifyResult?(unifyEdges?: boolean, unifyFaces?: boolean, angularTolerance?: number): void;
    Shape(): TopoDS_Shape;
    delete(): void;
  };

  type BooleanOptions = {
    /** Additional OCCT coincidence tolerance in model units (millimeters). */
    readonly fuzzyValue?: number;
    readonly glue?: (typeof BOPAlgo_GlueEnum)[keyof typeof BOPAlgo_GlueEnum];
    readonly simplifyResult?: boolean;
  };

  function shapeList(shapes: ReadonlyArray<TopoDS_Shape>): NCollection_List_TopoDS_ShapeInstance {
    const list = new NCollection_List_TopoDS_Shape();
    for (const shape of shapes) {
      list.Append(shape);
    }

    return list;
  }

  /**
   * One multi-tool boolean via the BOPAlgo list API. Passing a compound as a
   * boolean operand silently misbehaves in this build; `SetArguments` +
   * `SetTools` is the supported multi-shape path.
   */
  function booleanOf(
    Operation: MultiBooleanOperation,
    args: ReadonlyArray<TopoDS_Shape>,
    tools: ReadonlyArray<TopoDS_Shape>,
    options: BooleanOptions = {},
  ): TopoDS_Shape {
    const operation = new Operation();
    const argList = shapeList(args);
    const toolList = shapeList(tools);
    if (options.fuzzyValue !== undefined) {
      operation.SetFuzzyValue?.(options.fuzzyValue);
    }
    if (options.glue !== undefined) {
      operation.SetGlue?.(options.glue);
    }
    operation.SetArguments(argList);
    operation.SetTools(toolList);
    operation.Build();
    if (options.simplifyResult) {
      operation.SimplifyResult?.(true, true, 1e-5);
    }
    const result = operation.Shape();
    operation.delete();
    argList.delete();
    toolList.delete();
    for (const shape of [...args, ...tools]) {
      shape.delete();
    }

    return result;
  }

  /** `union()` — fuses all arguments into one solid. */
  function fuse(...shapes: TopoDS_Shape[]): TopoDS_Shape {
    const [first, ...rest] = shapes;
    if (!first) {
      throw new Error('fuse() needs at least one shape');
    }

    return rest.length === 0 ? first : booleanOf(BRepAlgoAPI_Fuse, [first], rest);
  }

  /** `union()` with OCCT same-domain healing for top-level body seams. */
  function healedFuse(...shapes: TopoDS_Shape[]): TopoDS_Shape {
    const [first, ...rest] = shapes;
    if (!first) {
      throw new Error('healedFuse() needs at least one shape');
    }

    return rest.length === 0
      ? first
      : booleanOf(BRepAlgoAPI_Fuse, [first], rest, {
          fuzzyValue: 1e-4,
          glue: BOPAlgo_GlueEnum.BOPAlgo_GlueShift,
          simplifyResult: true,
        });
  }

  /** `difference()` — subtracts every tool from the base in one boolean. */
  function cut(base: TopoDS_Shape, ...tools: TopoDS_Shape[]): TopoDS_Shape {
    return tools.length === 0 ? base : booleanOf(BRepAlgoAPI_Cut, [base], tools);
  }

  /** `difference()` applied one tool at a time for overlapping cutter sets. */
  function cutSequentially(base: TopoDS_Shape, ...tools: TopoDS_Shape[]): TopoDS_Shape {
    let result = base;
    for (const tool of tools) {
      result = booleanOf(BRepAlgoAPI_Cut, [result], [tool]);
    }

    return result;
  }

  /** `intersection()` of two solids. */
  function intersect(left: TopoDS_Shape, right: TopoDS_Shape): TopoDS_Shape {
    return booleanOf(BRepAlgoAPI_Common, [left], [right]);
  }

  return {
    cylinder,
    cone,
    segmentedCone,
    regularPrism,
    revolveZ,
    translate,
    rotateZ,
    drillCylindricalHole,
    fuse,
    healedFuse,
    cutSequentially,
    intersect,
  };
}
