import type { NCollection_List_TopoDS_Shape as NCollection_List_TopoDS_ShapeInstance } from 'libcascade';
import { closedWire } from './GalleryBRep/wire.js';
/**
 * Stamp — OpenCASCADE variant of `Main.scad`, rendering the artwork the
 * OpenSCAD original cannot.
 *
 * The shipped `yaa.svg` is a stroke drawing: 1624 `<line>` elements with
 * `fill: none` and a 2.27 px stroke. OpenSCAD's `import()` builds geometry from
 * fill area, so it imports as nothing and the model's `offset()` thickens
 * emptiness into radial slivers across the stamp face. Here the strokes are
 * read directly (`lib/svg-strokes.ts`) and given width as solids, which is both
 * simpler and correct.
 *
 * The artwork arrives through the bundler's `?raw` import, so it is the
 * project's own file — or a viewer-uploaded one written to the same name.
 *
 * Deviation from the original: the OpenSCAD version imports two STL templates
 * for the handle and knub. Meshes are not BRep, so this variant builds the
 * stamp plate and its artwork only; `component_selection` therefore has no
 * handle option.
 */
import artworkSource from './yaa.svg?raw';
import type { TopoDS_Shape } from 'libcascade';
import { parseSvgStrokes, placeStrokes, simplifyStrokes } from './lib/svg-strokes.js';
import type { StrokeSegment, Vec2 } from './lib/svg-strokes.js';
export const defaultParams = {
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
  /**
   * Direction change tolerated when merging the artwork's consecutive line
   * segments. Every segment costs a boolean, so this is the knob between the
   * drawing's fidelity and its cost. Measured on `yaa.svg`'s 1624 plotter
   * segments: 30° renders in 45 s but melts the speech bubble's lettering into
   * the bubble; 14° takes 81 s and reads correctly; 8° costs 124 s and is not
   * visibly better than 14°.
   */
  simplifyAngleDeg: 14,
};

export function createModel(
  oc: Pick<
    typeof import('libcascade'),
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
    Parameters<typeof closedWire>[0],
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

    const parts: TopoDS_Shape[] = [
      polygonPrism(
        [
          [-halfWidth + radius, -halfLength],
          [halfWidth - radius, -halfLength],
          [halfWidth - radius, halfLength],
          [-halfWidth + radius, halfLength],
        ],
        height,
      ),
      polygonPrism(
        [
          [-halfWidth, -halfLength + radius],
          [halfWidth, -halfLength + radius],
          [halfWidth, halfLength - radius],
          [-halfWidth, halfLength - radius],
        ],
        height,
      ),
    ];
    for (const x of [-halfWidth + radius, halfWidth - radius]) {
      for (const y of [-halfLength + radius, halfLength - radius]) {
        parts.push(cylinderAt([x, y], radius, height));
      }
    }

    return fuse(...parts);
  }

  /** One stroke body: a rectangle the length of the segment, extruded. */
  function strokeBody(segment: StrokeSegment, width: number, height: number, baseZ: number): TopoDS_Shape | undefined {
    const [x1, y1] = segment.from;
    const [x2, y2] = segment.to;
    const [dx, dy] = [x2 - x1, y2 - y1];
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) {
      return undefined;
    }

    // Unit normal, so the rectangle straddles the segment by half a stroke width.
    const radius = width / 2;
    const [nx, ny] = [(-dy / length) * radius, (dx / length) * radius];
    return polygonPrism(
      [
        [x1 + nx, y1 + ny],
        [x2 + nx, y2 + ny],
        [x2 - nx, y2 - ny],
        [x1 - nx, y1 - ny],
      ],
      height,
      baseZ,
    );
  }

  /**
   * Every distinct stroke end, once.
   *
   * `yaa.svg` declares `stroke-linecap: round` and `stroke-linejoin: round`, and
   * both are the same thing here: a disc of the stroke's radius centred on the
   * point. Without them a turn leaves an uncovered wedge on its outer side, which
   * survives the cut as a hair of material along the artwork.
   */
  function strokeJoints(segments: readonly StrokeSegment[], tolerance = 1e-6): Vec2[] {
    const seen = new Map<string, Vec2>();
    for (const segment of segments) {
      for (const point of [segment.from, segment.to]) {
        const key = `${Math.round(point[0] / tolerance)},${Math.round(point[1] / tolerance)}`;
        if (!seen.has(key)) {
          seen.set(key, point);
        }
      }
    }

    return [...seen.values()];
  }

  /**
   * Applies the artwork in batches, building each batch's solids only when it is
   * about to be consumed.
   *
   * Building every stroke first and then booleaning holds ~1000 solids live at
   * once, which exhausts the wasm heap before the booleans even start. Generating
   * a batch, consuming it, and moving on keeps the live count at `batchSize`.
   */
  function applyArtwork(
    plate: TopoDS_Shape,
    tools: ReadonlyArray<() => TopoDS_Shape | undefined>,
    raised: boolean,
    // Fifteen, not a hundred: BOPAlgo's cost is superlinear in how many tools in
    // one operation intersect *each other*, and chained strokes all touch their
    // neighbours. Profiling batches of 100 gave 4.6 s, 185 s, 239 s, 58 s — the
    // spikes are the dense passages of the drawing, not a growing base. Fifteen
    // makes every batch 0.2–1.4 s and the whole render 20x faster.
    batchSize = 15,
  ): TopoDS_Shape {
    let result = plate;
    for (let index = 0; index < tools.length; index += batchSize) {
      const batch = tools
        .slice(index, index + batchSize)
        .map((build) => build())
        .filter((solid): solid is TopoDS_Shape => solid !== undefined);
      if (batch.length === 0) {
        continue;
      }

      result = raised ? fuse(result, ...batch) : cut(result, ...batch);
    }

    return result;
  }

  function main(params: Params = defaultParams): TopoDS_Shape {
    const p = { ...defaultParams, ...params };
    const strokes = placeStrokes(
      simplifyStrokes(parseSvgStrokes(artworkSource, p.svgStrokeWidth), p.simplifyAngleDeg),
      {
        scale: p.svgScale,
        offset: [p.svgAdjustX, p.svgAdjustY],
        mirrorX: p.svgMirror,
      },
    );
    // The document's own stroke width, scaled, plus the model's thickening —
    // the role `offset(r = svg_stroke_width / 2)` plays in the original.
    const strokeWidth = strokes.strokeWidth + p.svgStrokeWidth;

    const seamOverlap = 0.1;
    const toolHeight = p.plateThickness + 2 * seamOverlap;
    const raised = p.svgStyle === 'positive';
    const artworkZ = raised ? p.plateThickness - seamOverlap : -seamOverlap;

    const toolHeightForStyle = raised ? p.stampRidgeHeight + seamOverlap : toolHeight;
    const tools = [
      ...strokes.segments.map((segment) => () => strokeBody(segment, strokeWidth, toolHeightForStyle, artworkZ)),
      ...strokeJoints(strokes.segments).map(
        (point) => () => cylinderAt(point, strokeWidth / 2, toolHeightForStyle, artworkZ),
      ),
    ];

    return applyArtwork(roundedPlate(p, p.plateThickness), tools, raised);
  }

  return main;
}
