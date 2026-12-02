import type { NCollection_List_TopoDS_Shape as NCollection_List_TopoDS_ShapeInstance } from 'libcascade';
import { closedWire } from './GalleryBRep/wire.js';
import { templateSolid } from './lib/template.js';
import handleMesh from './stamp_template_handle.stl?binary';
import knubMesh from './stamp_template_knub.stl?binary';
import artworkSource from './yaa.svg?raw';
import type { TopoDS_Shape } from 'libcascade';
import { parseSvgStrokes, placeStrokes, simplifyStrokes } from './lib/svg-strokes.js';
import { artworkProfiles, placeUploadedArtwork } from './lib/profiles.js';
import uploadedArtwork from './lib/uploaded-artwork.json';
import type { Polygon } from './lib/profiles.js';
export const defaultParams = {
  component_selection: 'stamp',
  /** 'negative' engraves the artwork into the face; 'positive' raises it. */
  svgStyle: 'negative',
  svgStrokeWidth: 0.7,
  /**
   * The original's `svg_scale = 0.16` puts `yaa.svg` at 33.1 x 20.2 mm on a
   * 30 x 40 mm plate — three millimetres of the drawing hang off each side. It
   * is not a value anyone could have checked, because the artwork imported as
   * nothing; 0.125 gives 25.8 x 15.8 mm and a two-millimetre margin.
   */
  svgScale: 0.125,
  svgAdjustX: -0.7,
  svgAdjustY: 0,
  /** `reverse_svg` — a stamp prints mirrored, so the artwork is laid mirrored. */
  svgMirror: true,
  plateWidth: 30,
  plateLength: 40,
  plateThickness: 2.5,
  roundedRadius: 5,
  stampRidgeHeight: 2.5,
  /** Maximum direction change when simplifying a run of plotter lines, in degrees. */
  simplifyAngleDeg: 14,
};

export const jsonSchema = {
  type: 'object',
  required: Object.keys(defaultParams),
  properties: {
    ...Object.fromEntries(
      Object.entries(defaultParams).map(([key, value]) => [
        key,
        {
          type: typeof value,
          default: value,
          title: key
            .replace(/^svg/, 'SVG')
            .replace(/([a-zG])([A-Z])/g, '$1 $2')
            .replace(/^./, (c) => c.toUpperCase()),
        },
      ]),
    ),
    component_selection: { type: 'string', title: 'Component', enum: ['stamp', 'handle'], default: 'stamp' },
    svgStyle: { type: 'string', title: 'SVG style', enum: ['negative', 'positive'], default: 'negative' },
  },
};

export function createModel(
  oc: Pick<
    typeof import('libcascade'),
    | 'gp_Ax1'
    | 'gp_Trsf'
    | 'BRepBuilderAPI_Transform'
    | 'BRepAlgoAPI_Cut'
    | 'BRepAlgoAPI_Fuse'
    | 'BRepBuilderAPI_MakeFace'
    | 'BRepPrimAPI_MakeCylinder'
    | 'BRepPrimAPI_MakePrism'
    | 'NCollection_List_TopoDS_Shape'
    | 'gp_Ax2'
    | 'gp_Dir'
    | 'gp_Pnt'
    | 'gp_Vec'
  > &
    Parameters<typeof closedWire>[0] &
    Parameters<typeof templateSolid>[0],
) {
  const {
    BRepAlgoAPI_Cut,
    BRepAlgoAPI_Fuse,
    BRepBuilderAPI_MakeFace,
    BRepPrimAPI_MakeCylinder,
    BRepPrimAPI_MakePrism,
    gp_Ax2,
    gp_Dir,
    gp_Pnt,
    gp_Vec,
    NCollection_List_TopoDS_Shape,
  } = oc;

  type Params = typeof defaultParams;

  type ShapeMaker = { Shape(): TopoDS_Shape; delete(): void };

  const shapeOf = (maker: ShapeMaker): TopoDS_Shape => {
    const shape = maker.Shape();
    maker.delete();
    return shape;
  };

  function shapeList(shapes: readonly TopoDS_Shape[]): NCollection_List_TopoDS_ShapeInstance {
    const list = new NCollection_List_TopoDS_Shape();
    for (const shape of shapes) {
      list.Append(shape);
    }

    return list;
  }

  type MultiBooleanOperation = new () => {
    SetArguments(shapes: NCollection_List_TopoDS_ShapeInstance): void;
    SetTools(shapes: NCollection_List_TopoDS_ShapeInstance): void;
    Build(): void;
    Shape(): TopoDS_Shape;
    delete(): void;
  };

  /** Consumes its inputs, like the other OCCT ports' helpers. */
  function booleanOf(
    Operation: MultiBooleanOperation,
    args: readonly TopoDS_Shape[],
    tools: readonly TopoDS_Shape[],
  ): TopoDS_Shape {
    const operation = new Operation();
    const argumentList = shapeList(args);
    const toolList = shapeList(tools);
    operation.SetArguments(argumentList);
    operation.SetTools(toolList);
    operation.Build();
    const result = operation.Shape();
    operation.delete();
    argumentList.delete();
    toolList.delete();
    for (const shape of [...args, ...tools]) {
      shape.delete();
    }

    return result;
  }

  const fuse = (...shapes: TopoDS_Shape[]): TopoDS_Shape =>
    shapes.length === 1 ? shapes[0]! : booleanOf(BRepAlgoAPI_Fuse, [shapes[0]!], shapes.slice(1));

  const cut = (base: TopoDS_Shape, ...tools: TopoDS_Shape[]): TopoDS_Shape =>
    tools.length === 0 ? base : booleanOf(BRepAlgoAPI_Cut, [base], tools);

  /** A polygon in the XY plane extruded along +Z. */
  function polygonPrism(points: ReadonlyArray<readonly [number, number]>, height: number, baseZ = 0): TopoDS_Shape {
    const vertices: [number, number, number][] = [];
    for (const [x, y] of points) {
      vertices.push([x, y, baseZ]);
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

  /** Cylinder along +Z with its base at `[x, y, 0]`. */
  function cylinderAt([x, y]: readonly [number, number], radius: number, height: number, baseZ = 0): TopoDS_Shape {
    const origin = new gp_Pnt(x, y, baseZ);
    const direction = new gp_Dir(0, 0, 1);
    const axes = new gp_Ax2(origin, direction);
    const solid = shapeOf(new BRepPrimAPI_MakeCylinder(axes, radius, height));
    axes.delete();
    direction.delete();
    origin.delete();
    return solid;
  }

  /** `rounded_rectangle()` — the plate outline, as a slab plus corner rods. */
  function roundedPlate(p: Params, height: number): TopoDS_Shape {
    const halfWidth = p.plateWidth / 2;
    const halfLength = p.plateLength / 2;
    const radius = Math.min(p.roundedRadius, Math.min(halfWidth, halfLength));

    const rectangle = (x: number, y: number) =>
      polygonPrism(
        [
          [-x, -y],
          [x, -y],
          [x, y],
          [-x, y],
        ],
        height,
      );
    if (radius <= 0) return rectangle(halfWidth, halfLength);
    const xInset = halfWidth - radius;
    const yInset = halfLength - radius;
    const parts: TopoDS_Shape[] = [];
    if (xInset > 0) parts.push(rectangle(xInset, halfLength));
    if (yInset > 0) parts.push(rectangle(halfWidth, yInset));
    for (const x of new Set([-xInset, xInset])) {
      for (const y of new Set([-yInset, yInset])) {
        parts.push(cylinderAt([x, y], radius, height));
      }
    }

    return fuse(...parts);
  }

  function artworkPrism([outer, ...holes]: Polygon, height: number, baseZ: number) {
    const prism = (ring: Polygon[number]) => polygonPrism(ring, height, baseZ);
    return cut(prism(outer!), ...holes.map(prism));
  }

  function main(params: Params = defaultParams): TopoDS_Shape {
    const p = { ...defaultParams, ...params };
    if (p.component_selection === 'handle') {
      return templateSolid(oc, handleMesh, '/stamp-handle.stl');
    }
    const originalArtwork = () => {
      const strokes = placeStrokes(
        simplifyStrokes(parseSvgStrokes(artworkSource, p.svgStrokeWidth), p.simplifyAngleDeg),
        { scale: p.svgScale, offset: [p.svgAdjustX, p.svgAdjustY], mirrorX: p.svgMirror },
      );
      return { fills: [], strokes: [{ segments: strokes.segments, width: strokes.strokeWidth + p.svgStrokeWidth }] };
    };
    const profiles = artworkProfiles(uploadedArtwork ? placeUploadedArtwork(uploadedArtwork, p) : originalArtwork());
    const raised = p.svgStyle === 'positive';
    const overlap = 0.1;
    const height = raised ? p.stampRidgeHeight + overlap : p.plateThickness + 2 * overlap;
    const baseZ = raised ? p.plateThickness - overlap : -overlap;
    const relief = profiles.map((polygon) => artworkPrism(polygon, height, baseZ));
    const plate = roundedPlate(p, p.plateThickness);
    const face = raised ? fuse(plate, ...relief) : cut(plate, ...relief);
    const sleeveHeight = 10;
    const sleeve = cut(roundedPlate(p, sleeveHeight), cylinderAt([0, 0], 9.9, sleeveHeight));
    const knub = templateSolid(oc, knubMesh, '/stamp-knub.stl');
    const transform = new oc.gp_Trsf();
    const origin = new gp_Pnt(0, 0, 0);
    const direction = new gp_Dir(0, 0, 1);
    const axis = new oc.gp_Ax1(origin, direction);
    transform.SetRotation(axis, Math.PI / 6);
    const rotatedKnub = shapeOf(new oc.BRepBuilderAPI_Transform(knub, transform, false));
    const lift = new gp_Vec(0, 0, sleeveHeight);
    transform.SetTranslation(lift);
    const liftedFace = shapeOf(new oc.BRepBuilderAPI_Transform(face, transform, false));
    lift.delete();
    axis.delete();
    direction.delete();
    origin.delete();
    transform.delete();
    face.delete();
    knub.delete();
    return fuse(sleeve, rotatedKnub, liftedFace);
  }

  return main;
}
