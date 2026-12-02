import { drawRectangle } from 'replicad';
import type { Drawing, Shape3D } from 'replicad';
import { pockets, polygon, regularPolygon } from './GalleryBRep/features.js';

export const defaultParams = {
  layout: 'Honeycomb',
  rows: 3,
  bottles_per_row: 3,
  bottle_diameter: 95,
  side_clearance: 1,
  wall_thickness: 2.4,
  bottle_gap: 0,
  guide_height: 65,
  output_part: 'Whole rack',
  joint_clearance: 0.25,
  bed_width: 180,
  bed_depth: 180,
};

export const jsonSchema = {
  type: 'object',
  properties: {
    layout: { type: 'string', enum: ['Honeycomb', 'Inline'] },
    rows: { type: 'integer', minimum: 1, maximum: 12 },
    bottles_per_row: { type: 'integer', minimum: 1, maximum: 12 },
    bottle_diameter: { type: 'number', minimum: 20, maximum: 160 },
    side_clearance: { type: 'number', minimum: 0, maximum: 5 },
    wall_thickness: { type: 'number', minimum: 1, maximum: 6 },
    bottle_gap: { type: 'number', minimum: 0, maximum: 20 },
    guide_height: { type: 'number', minimum: 15, maximum: 160 },
    output_part: { type: 'string', enum: ['Whole rack', 'Print one cell', 'Joint test pair', 'Modular layout'] },
    joint_clearance: { type: 'number', minimum: 0.1, maximum: 0.45 },
    bed_width: { type: 'number', minimum: 30, maximum: 500 },
    bed_depth: { type: 'number', minimum: 30, maximum: 500 },
  },
};

export default function main(p = defaultParams) {
  const hex = p.layout === 'Honeycomb';
  const sides = hex ? 6 : 4;
  const opening = p.bottle_diameter + 2 * p.side_clearance;
  const divider =
    p.bottle_gap === 0 ? p.wall_thickness : Math.round(1000 * (p.bottle_gap - 2 * p.side_clearance)) / 1000;
  if (divider < 1)
    throw new Error(
      `Bottle gap must be at least ${2 * p.side_clearance + 1} mm for this clearance, or zero to use Wall thickness.`,
    );
  const pitch = opening + divider;
  const flat = pitch / 2;
  const tangent = Math.tan(Math.PI / sides);
  const contour = (width: number) => regularPolygon(width / (2 * Math.cos(Math.PI / sides)), sides, Math.PI / sides);
  const centers: [number, number][] = [];
  for (let row = 0; row < p.rows; row++) {
    const staggered = hex && p.rows > 1 && row % 2 === 0;
    for (let col = 0; col < Math.max(1, p.bottles_per_row - Number(staggered)); col++) {
      centers.push([(col + (staggered ? 0.5 : 0)) * pitch, row * pitch * (hex ? Math.sin(Math.PI / 3) : 1)]);
    }
  }
  function repeat(profile: Drawing) {
    return centers.map(([x, y]) => profile.translate(x, y)).reduce((a, b) => a.fuse(b));
  }
  const drawWalls = (profile: Drawing) => profile.sketchOnPlane('XY').extrude(p.guide_height);
  const rim = Math.min(p.guide_height / 5, 2 * divider);
  const peak = p.guide_height - rim;
  function windowTool(limit = Infinity) {
    const half = Math.min(0.36 * opening * tangent, 0.4 * (peak - rim), limit);
    const face = polygon([
      [-half, rim],
      [half, rim],
      [half, peak - half],
      [0, peak],
      [-half, peak - half],
    ]);
    return face.sketchOnPlane('YZ', flat - divider / 2 - 0.02).extrude(divider + 0.04);
  }
  if (p.output_part === 'Whole rack') {
    const outer = drawWalls(repeat(contour(opening + 2 * divider)));
    const bores = centers.map(([x, y]) =>
      contour(opening)
        .translate(x, y)
        .sketchOnPlane('XY', -1)
        .extrude(p.guide_height + 2),
    );
    const rack = pockets(outer, bores);
    // Two cells sharing a wall have precisely the same opening.
    const seen = new Set<string>();
    const openings: Shape3D[] = [];
    for (const [x, y] of centers) {
      for (let i = 0; i < sides; i++) {
        const theta = (i * 2 * Math.PI) / sides;
        const key = [x + flat * Math.cos(theta), y + flat * Math.sin(theta)]
          .map((n) => Math.round(n * 10000))
          .join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        openings.push(
          windowTool()
            .rotate((i * 360) / sides)
            .translate([x, y, 0]),
        );
      }
    }
    return pockets(rack, openings);
  }
  const depth = 1.8,
    neck = 1.3,
    head = 2.5;
  const padWidth = head + p.joint_clearance + 1.2;
  const padDepth = Math.max(divider / 2, depth + p.joint_clearance + 1.2);
  const keyY = (opening / 2) * tangent - padWidth - 0.7;
  const limit = keyY - padWidth - 1;
  if (limit <= 1 || Math.hypot(flat - padDepth, keyY - padWidth) < opening / 2)
    throw new Error('Insufficient corner room for these keys.');
  const points = [
    [-0.5, -neck],
    [0, -neck],
    [depth, -head],
    [depth, head],
    [0, neck],
    [-0.5, neck],
  ] as const;
  const rail = polygon(points);
  const socket = polygon(points.map(([x, y]) => [-x, y])).offset(p.joint_clearance, { lineJoinType: 'miter' });
  function fit(shape: Shape3D, w: number, h: number) {
    if (w <= p.bed_width && h <= p.bed_depth) return shape;
    if (h <= p.bed_width && w <= p.bed_depth) return shape.rotate(90);
    throw new Error(`Usable bed is ${p.bed_width} x ${p.bed_depth} mm. Part needs ${w} x ${h} mm.`);
  }
  if (p.output_part === 'Joint test pair') {
    const half = padWidth + 1;
    const male = drawRectangle(divider / 2, 2 * half)
      .translate(-divider / 4, 0)
      .fuse(rail);
    const female = drawRectangle(padDepth, 2 * half)
      .translate(-padDepth / 2, 0)
      .cut(socket)
      .translate(0, 2 * half + 3);
    return fit(
      male.fuse(female).sketchOnPlane('XY').extrude(Math.min(12, p.guide_height)),
      padDepth + depth,
      4 * half + 3,
    );
  }
  let profile = contour(pitch).cut(contour(opening));
  for (let i = 0; i < sides; i++) {
    const angle = (i * 360) / sides;
    const pad = drawRectangle(padDepth, 2 * padWidth)
      .translate(flat - padDepth / 2, -keyY)
      .rotate(angle);
    profile = profile.fuse(pad.intersect(contour(pitch))).fuse(rail.translate(flat, keyY).rotate(angle));
  }
  for (let i = 0; i < sides; i++) profile = profile.cut(socket.translate(flat, -keyY).rotate((i * 360) / sides));
  let cell = drawWalls(profile);
  for (let i = 0; i < sides; i++) cell = cell.cut(windowTool(limit).rotate((i * 360) / sides));
  if (p.output_part === 'Print one cell') return fit(cell, profile.boundingBox.width, profile.boundingBox.height);
  return centers.map(([x, y]) => cell.clone().translate([x, y, 0])).reduce((a, b) => a.fuse(b));
}
