import { box, pockets, regularPolygon } from './features.js';

export const defaultParams = {
  rack_width: 120,
  rack_depth: 80,
  rack_height: 100,
  wall_thickness: 2,
  poe_switch_width: 100,
  poe_switch_height: 25,
  patch_panel_width: 100,
  patch_panel_height: 20,
  vent_hole_size: 3,
  vent_spacing: 8,
};

export function networkRack(p: typeof defaultParams, vents: 'single-column' | 'grid') {
  const { rack_width: w, rack_depth: d, rack_height: h, wall_thickness: t } = p;
  if (p.vent_spacing <= 0) throw new Error('Vent spacing must be positive.');
  let body = box(0, 0, 0, w, d, h).cut(box(t, t, t, w - 2 * t, d - 2 * t, h));
  for (const [width, height, z] of [
    [p.poe_switch_width, p.poe_switch_height, 20],
    [p.patch_panel_width, p.patch_panel_height, 50],
  ]) {
    body = body.cut(box((w - width) / 2, -1, z, width, t + 2, height));
  }
  for (const x of [w / 4, (3 * w) / 4 - 10]) body = body.cut(box(x, d - t - 1, 30, 10, t + 2, 8));
  const ys: number[] = [];
  if (vents === 'grid') {
    for (let y = 18; y <= d - 18; y += p.vent_spacing) ys.push(y);
  } else if (w >= 30) {
    // In the preserved Networking source the x loop repeats the same vent column.
    ys.push(d / 3);
  }
  const tools = [];
  for (const x of [-1, w - t - 1]) {
    for (const y of ys) {
      for (let z = 15; z <= h - 15; z += p.vent_spacing) {
        const hole = regularPolygon(p.vent_hole_size / 2, 8)
          .sketchOnPlane('XY')
          .extrude(t + 2);
        tools.push(hole.rotate(90, [0, 0, 0], [0, 1, 0]).translate([x, y, z]));
      }
    }
  }
  body = pockets(body, tools);
  for (const z of [22 + p.poe_switch_height, 52 + p.patch_panel_height]) {
    body = body.fuse(box(t, t, z, w - 2 * t, d - 2 * t, 2));
  }
  return body;
}
