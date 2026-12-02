import { box, regularPolygon } from './GalleryBRep/features.js';

export const defaultParams = {
  base_length: 150,
  base_width: 100,
  base_height: 50,
  hole_diameter: 20,
  hole_depth: 10,
  rows: 4,
  columns: 4,
  row_spacing: 30,
  column_spacing: 30,
  center_hole: true,
  center_hole_diameter: 40,
};

export default function main(p = defaultParams) {
  let body = box(0, 0, 0, p.base_length, p.base_width, p.base_height);
  const z = p.base_height - p.hole_depth;
  // The SCAD source uses the classic $fa=12 and $fs=2 defaults.
  function bore(x: number, y: number, d: number, depth: number) {
    const facets = Math.ceil(Math.max(5, Math.min(30, (Math.PI * d) / 2)));
    const tool = regularPolygon(d / 2, facets)
      .sketchOnPlane('XY', z)
      .extrude(depth);
    body = body.cut(tool.translate([x, y, 0]));
  }
  for (let r = 0; r < p.rows; r++) {
    for (let c = 0; c < p.columns; c++) {
      bore((c + 0.5) * p.column_spacing, (r + 0.5) * p.row_spacing, p.hole_diameter, p.hole_depth);
    }
  }
  if (p.center_hole) bore(p.base_length / 2, p.base_width / 2, p.center_hole_diameter, p.base_height);
  return body;
}
