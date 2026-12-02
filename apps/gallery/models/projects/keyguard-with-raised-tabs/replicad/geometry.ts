import {
  Drawing,
  Transformation,
  cast,
  draw,
  drawRectangle,
  drawRoundedRectangle,
  makeBox,
  loft,
  organiseBlueprints,
  makeCompound,
  drawFaceOutline,
  getOC,
  Face,
} from 'replicad';
import type { Shape3D } from 'replicad';
import type { Node, Resolution } from './construction.js';

type Geometry = Shape3D | Drawing | undefined;
type Matrix = number[][];
const translation = (m: Matrix) =>
  m.slice(0, 3).every((row, i) => row.slice(0, 3).every((v, j) => v === Number(i === j)));
const polygon = (points: [number, number][]) => {
  const pen = draw(points[0]);
  for (const point of points.slice(1)) pen.lineTo(point);
  return pen.close();
};

function segments(args: Resolution, radius: number) {
  return args['$fn'] > 0
    ? Math.max(3, Math.trunc(args['$fn']))
    : Math.ceil(Math.max(5, Math.min(360 / args['$fa'], (2 * Math.PI * radius) / args['$fs'])));
}

function disc(radius: number, n: number) {
  return polygon(
    Array.from({ length: n }, (_, i) => {
      const angle = (i * 2 * Math.PI) / n;
      return [radius * Math.cos(angle), radius * Math.sin(angle)] as [number, number];
    }),
  );
}

function roundedPolygon(width: number, height: number, radius: number, n: number) {
  const corners = [
    [width / 2, height / 2],
    [-width / 2, height / 2],
    [-width / 2, -height / 2],
    [width / 2, -height / 2],
  ];
  const quarter = Math.PI / 2;
  const points: [number, number][] = [];
  for (const [index, [x, y]] of corners.entries()) {
    for (let step = 0; step <= Math.ceil(n / 4); step++) {
      const angle = index * quarter + Math.min(quarter, (step * 2 * Math.PI) / n);
      points.push([x + radius * Math.cos(angle), y + radius * Math.sin(angle)]);
    }
  }
  return polygon(points);
}

function place(shape: Geometry, m: Matrix): Geometry {
  if (!shape) return;
  if (shape instanceof Drawing) {
    if (!translation(m)) {
      if (m[2][0] || m[2][1] || m[0][2] || m[1][2]) throw new Error('Tilted planar Keyguard feature');
      const angle = (Math.atan2(m[1][0], m[0][0]) * 180) / Math.PI;
      const det = m[0][0] * m[1][1] - m[0][1] * m[1][0];
      if (Math.abs(Math.abs(det) - 1) > 0.00001) throw new Error('Scaled planar Keyguard feature');
      if (det < 0) shape = shape.mirror([1, 0], [0, 0], 'plane');
      shape = shape.rotate(angle, [0, 0]);
    }
    return shape.translate(m[0][3], m[1][3]);
  }
  const transform = new Transformation();
  try {
    transform.wrapped.SetValues(
      m[0][0],
      m[0][1],
      m[0][2],
      m[0][3],
      m[1][0],
      m[1][1],
      m[1][2],
      m[1][3],
      m[2][0],
      m[2][1],
      m[2][2],
      m[2][3],
    );
    return cast(transform.transform(shape.wrapped)).asShape3D();
  } finally {
    transform.delete();
  }
}

// Work on coplanar OCCT faces so overlapping holes, tangencies and disjoint
// cutters follow the same set operations as the 3D body.
function planarBoolean(op: string, a: Drawing, b: Drawing): Drawing | undefined {
  const faces = (drawing: Drawing) => {
    const sketch = drawing.sketchOnPlane('XY');
    return makeCompound(['face' in sketch ? sketch.face() : sketch.faces()]).asShape3D();
  };
  const left = faces(a);
  const right = faces(b);
  const combined =
    op === 'difference' ? left.cut(right) : op === 'intersection' ? left.intersect(right) : left.fuse(right);
  const contours = combined.simplify().faces.flatMap((face) => {
    const wires = [face.clone().outerWire(), ...face.clone().innerWires()];
    return wires.map((wire) => {
      const oc = getOC();
      const plane = new oc.gp_Pln();
      const builder = new oc.BRepBuilderAPI_MakeFace(plane, wire.wrapped, true);
      try {
        return drawFaceOutline(new Face(builder.Face())).blueprint;
      } finally {
        builder.delete();
        plane.delete();
      }
    });
  });
  if (!contours.length) return;
  return contours.length === 1 ? new Drawing(contours[0]) : new Drawing(organiseBlueprints(contours));
}

function boolean(op: string, children: Geometry[]): Geometry {
  let result = children[0];
  for (const child of children.slice(1)) {
    if (!child || !result) {
      if (op === 'intersection') return;
      if (op === 'union') result ??= child;
      continue;
    }
    if (child instanceof Drawing && result instanceof Drawing) {
      result = planarBoolean(op, result, child);
      continue;
    }
    if (child instanceof Drawing || result instanceof Drawing) throw new Error('Mixed 2D and 3D Keyguard features');
    if (op === 'difference') result = result.cut(child);
    else if (op === 'intersection') result = result.intersect(child);
    else result = result.fuse(child);
  }
  return result;
}

type Section = {
  w: number;
  h: number;
  radius: number;
  x: number;
  y: number;
  z: number;
  height: number;
  sides: number;
} & ({ circle: false } | { circle: true; inset: number; sourceRadius: number });

function roundedSection(node: Node, offset = [0, 0, 0]): Section {
  if (node.op === 'multmatrix' && translation(node.args.value) && node.children.length === 1) {
    return roundedSection(
      node.children[0],
      offset.map((v, i) => v + node.args.value[i][3]),
    );
  }
  if (node.op !== 'linear_extrude' || node.children.length !== 1) throw new Error('Unsupported Keyguard hull section');
  const profile = node.children[0];
  const radius = profile.op === 'offset' ? (profile.args.r ?? 0) : 0;
  const rect = profile.op === 'offset' ? profile.children[0] : profile;
  if (rect?.op === 'circle') {
    const [x, y, z] = offset;
    return {
      w: 0,
      h: 0,
      radius: rect.args.r + radius,
      x,
      y,
      z,
      height: node.args.height,
      circle: true,
      sides: segments(rect.args, rect.args.r),
      inset: radius,
      sourceRadius: rect.args.r,
    };
  }
  if (rect?.op !== 'square' || (profile.op === 'offset' && profile.args.r === undefined)) {
    throw new Error('Keyguard hull requires rounded rectangular sections');
  }
  const [w, h] = rect.args.size;
  const [x, y, z] = offset;
  return {
    w: w + Math.min(0, 2 * radius),
    h: h + Math.min(0, 2 * radius),
    radius: Math.max(0, radius),
    x: x + (rect.args.center ? 0 : w / 2),
    y: y + (rect.args.center ? 0 : h / 2),
    z: z - (node.args.center ? node.args.height / 2 : 0),
    height: node.args.height,
    circle: false,
    sides: profile.op === 'offset' ? segments(profile.args, radius) : 4,
  };
}
function profileOf(s: Section, faceted: boolean) {
  if (s.circle) {
    const drawing = disc(s.sourceRadius, s.sides);
    return (s.inset ? drawing.offset(s.inset, { lineJoinType: 'miter' }) : drawing).translate(s.x, s.y);
  }
  const profile =
    faceted && s.radius > 0
      ? roundedPolygon(s.w, s.h, s.radius, s.sides)
      : drawRoundedRectangle(s.w + 2 * s.radius, s.h + 2 * s.radius, s.radius);
  return profile.translate(s.x, s.y);
}

// The original cutter takes the convex hull of two horizontal wafers. Compare the
// support functions of the rounded rectangles across all four quadrants to find
// which wafer contributes its second face to the outer wall.
function contains(outer: Section, inner: Section) {
  const dx = Math.abs(inner.x - outer.x) + (inner.w - outer.w) / 2;
  const dy = Math.abs(inner.y - outer.y) + (inner.h - outer.h) / 2;
  const furthest = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
  // The compiler serializes the size and placement separately at six significant digits.
  return furthest + inner.radius - outer.radius < 0.0001;
}

function hull(nodes: Node[]): Shape3D | undefined {
  const sections = nodes
    .map((n) => roundedSection(n))
    .filter((s) => (s.circle ? s.radius > 0 : s.w > 0 && s.h > 0))
    .sort((a, b) => a.z - b.z);
  if (!sections.length) return;
  const [a, b] = sections;
  if (!b) return profileOf(a, false).blueprint.sketchOnPlane('XY', a.z).extrude(a.height);
  if (sections.length === 3) {
    const c = sections[2];
    if (
      a.z + a.height > b.z ||
      b.z + b.height > c.z ||
      !contains(b, a) ||
      !contains(b, c) ||
      !contains(a, c) ||
      !contains(c, a)
    )
      throw new Error('Unsupported three-section Keyguard hull');
    const bottom = profileOf(a, true).blueprint.sketchOnPlane('XY', a.z);
    const middle = profileOf(b, true).blueprint.sketchOnPlane('XY', b.z);
    const middleTop = profileOf(b, true).blueprint.sketchOnPlane('XY', b.z + b.height);
    const top = profileOf(c, true).blueprint.sketchOnPlane('XY', c.z + c.height);
    return bottom.loftWith([middle, middleTop, top], { ruled: true });
  }
  if (sections.length !== 2 || a.z + a.height >= b.z)
    throw new Error('Unsupported overlapping or multi-section Keyguard hull');
  const up = contains(b, a);
  if (!up && !contains(a, b)) throw new Error('Keyguard hull sections cross');
  const first = profileOf(a, false);
  const last = profileOf(b, false);
  const bottom = first.blueprint.sketchOnPlane('XY', a.z);
  if (contains(a, b) && up) return bottom.extrude(b.z + b.height - a.z);
  const loftStart = up ? a.z : a.z + a.height;
  const loftEnd = up ? b.z : b.z + b.height;
  const wall = first.blueprint
    .sketchOnPlane('XY', loftStart)
    .loftWith(last.blueprint.sketchOnPlane('XY', loftEnd), { ruled: true });
  const rim = up ? last.blueprint.sketchOnPlane('XY', b.z).extrude(b.height) : bottom.extrude(a.height);
  return wall.fuse(rim);
}

// The sensor cutter is two abutting tapers of the same rounded rectangle.
// OpenSCAD overlaps their 5-micron end wafers for mesh booleans. Build the
// continuous outside wall in one loft so the shared ring has a single topology.
function translatedTaper(node: Node, offset = [0, 0, 0]): Section[] | undefined {
  if (node.op === 'group' && node.children.length === 1) return translatedTaper(node.children[0], offset);
  if (node.op === 'multmatrix' && translation(node.args.value) && node.children.length === 1) {
    return translatedTaper(
      node.children[0],
      offset.map((v, i) => v + node.args.value[i][3]),
    );
  }
  if (node.op !== 'hull' || node.children.length !== 2) return;
  return node.children.map((child) => roundedSection(child, offset)).sort((a, b) => a.z - b.z);
}

function continuousTaper(nodes: Node[]): Shape3D | undefined {
  if (nodes.length !== 2) return;
  const first = translatedTaper(nodes[0]);
  const second = translatedTaper(nodes[1]);
  if (!first || !second) return;
  const [a, b] = first;
  const [c, d] = second;
  // The sensor and capsule openings leave a 0.002 mm rectangular core
  // between arcs. Ordinary grid cells can keep their compact analytic walls.
  if (Math.min(a.w, a.h) > 0.00201) return;
  if (![a, b, c, d].every((s) => !s.circle && s.w > 0 && s.h > 0 && s.radius > 0 && s.sides === a.sides)) return;
  if (!(a.z < c.z && c.z <= b.z && d.z > b.z + b.height && contains(b, a) && contains(d, c))) return;
  const interpolate = (start: Section, end: Section, z: number): Section => {
    const fraction = (z - start.z) / (end.z - start.z);
    const mix = (key: 'w' | 'h' | 'radius' | 'x' | 'y') => start[key] + fraction * (end[key] - start[key]);
    return { ...start, z, w: mix('w'), h: mix('h'), radius: mix('radius'), x: mix('x'), y: mix('y') };
  };
  // The independently rounded coordinates in the CSG file can differ by
  // a few tens of nanometres. Check both ends of the overlap in every direction.
  const join = interpolate(a, b, c.z);
  if (!(contains(join, c) && contains(c, join) && contains(interpolate(c, d, b.z), b))) return;
  const sketch = (section: Section, z: number) => profileOf(section, true).blueprint.sketchOnPlane('XY', z);
  return sketch(a, a.z).loftWith([sketch(c, c.z), sketch(d, d.z), sketch(d, d.z + d.height)], { ruled: true });
}

export function buildFeature(node: Node): Geometry {
  const { op, args, children } = node;
  switch (op) {
    case 'union':
      return continuousTaper(children) ?? boolean('union', children.map(buildFeature));
    case 'group':
    case 'render':
    case 'color':
      return boolean('union', children.map(buildFeature));
    case 'difference':
    case 'intersection': {
      const base = children[0] && buildFeature(children[0]);
      if (!base) return;
      return boolean(op, [base, ...children.slice(1).map(buildFeature)]);
    }
    case 'multmatrix':
      return place(boolean('union', children.map(buildFeature)), args.value);
    case 'square': {
      const [w, h] = args.size;
      if (w <= 0 || h <= 0) return;
      const p = drawRectangle(w, h);
      return args.center ? p : p.translate(w / 2, h / 2);
    }
    case 'circle':
      return args.r > 0 ? disc(args.r, segments(args, args.r)) : undefined;
    case 'polygon':
      if (args.paths !== undefined) {
        const outlines = args.paths.map((path: number[]) => polygon(path.map((index) => args.points[index])).blueprint);
        return new Drawing(organiseBlueprints(outlines));
      }
      return polygon(args.points);
    case 'offset': {
      const square = children[0];
      if (args.r !== undefined && args.r > 0 && children.length === 1 && square.op === 'square') {
        const [w, h] = square.args.size;
        if (w <= 0 || h <= 0) return;
        const outline = roundedPolygon(w, h, args.r, segments(args, args.r));
        return square.args.center ? outline : outline.translate(w / 2, h / 2);
      }
      const child = boolean('union', children.map(buildFeature));
      if (!child) return;
      if (!(child instanceof Drawing)) throw new Error('Expected a planar offset');
      const distance = args.r ?? args.delta;
      return distance
        ? child.offset(distance, { lineJoinType: args.r !== undefined ? 'round' : args.chamfer ? 'bevel' : 'miter' })
        : child;
    }
    case 'resize': {
      const extrude = children[0];
      if (children.length !== 1 || extrude.op !== 'linear_extrude' || extrude.args.center) {
        throw new Error('Unsupported Keyguard resize feature');
      }
      const profile = boolean('union', extrude.children.map(buildFeature));
      if (!(profile instanceof Drawing)) throw new Error('Keyguard artwork requires a planar outline');
      const [width, height, depth] = args.newsize;
      const box = profile.boundingBox;
      // OCCT affinity scales perpendicular to the supplied axis.
      return profile
        .stretch(width / box.width, [0, 1], [0, 0])
        .stretch(height / box.height, [1, 0], [0, 0])
        .sketchOnPlane('XY')
        .extrude(depth);
    }
    case 'linear_extrude':
    case 'rotate_extrude': {
      const child = boolean('union', children.map(buildFeature));
      if (!child) return;
      if (!(child instanceof Drawing)) throw new Error('Expected a planar profile');
      if (op === 'rotate_extrude') return child.sketchOnPlane('XZ').revolve([0, 0, 1], { angle: args.angle ?? 360 });
      if (args.twist) throw new Error('Unsupported twisted Keyguard extrusion');
      const start = args.center ? -args.height / 2 : 0;
      const bottom = child.sketchOnPlane('XY', start);
      if (args.scale !== undefined && args.scale !== 1) {
        if (typeof args.scale !== 'number' || args.scale <= 0) throw new Error('Unsupported Keyguard extrusion scale');
        const top = child.scale(args.scale, [0, 0]).blueprint.sketchOnPlane('XY', start + args.height);
        return child.blueprint.sketchOnPlane('XY', start).loftWith(top, { ruled: true });
      }
      return bottom.extrude(args.height);
    }
    case 'cube': {
      const [x, y, z] = args.size;
      if (Math.min(x, y, z) <= 0) return;
      return args.center ? makeBox([-x / 2, -y / 2, -z / 2], [x / 2, y / 2, z / 2]) : makeBox([0, 0, 0], [x, y, z]);
    }
    case 'cylinder': {
      if (args.h <= 0 || Math.max(args.r1, args.r2) <= 0) return;
      const z = args.center ? -args.h / 2 : 0;
      const sides = segments(args, Math.max(args.r1, args.r2));
      const bottom = args.r1 > 0 ? disc(args.r1, sides).blueprint.sketchOnPlane('XY', z) : undefined;
      if (args.r1 === args.r2) return bottom!.extrude(args.h);
      const top = args.r2 > 0 ? disc(args.r2, sides).blueprint.sketchOnPlane('XY', z + args.h) : undefined;
      if (bottom && top) return bottom.loftWith(top, { ruled: true });
      if (bottom) return loft([bottom.wire], { endPoint: [0, 0, z + args.h], ruled: true });
      return loft([top!.wire], { startPoint: [0, 0, z], ruled: true });
    }
    case 'sphere': {
      if (args.r <= 0) return;
      // OpenSCAD caps the sphere at the outermost latitude rings. This sets
      // the physical height of the raised Braille dots in the original model.
      const sides = segments(args, args.r);
      const count = Math.ceil(sides / 2);
      const rings = Array.from({ length: count }, (_, i) => {
        const angle = (Math.PI * (i + 0.5)) / count;
        return disc(args.r * Math.sin(angle), sides).blueprint.sketchOnPlane('XY', -args.r * Math.cos(angle));
      });
      return rings[0].loftWith(rings.slice(1), { ruled: true });
    }
    case 'hull':
      return hull(children);
    default:
      throw new Error('Unsupported Keyguard construction: ' + op);
  }
}
