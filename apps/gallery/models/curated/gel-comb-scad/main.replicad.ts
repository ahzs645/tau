import { drawRoundedRectangle } from 'replicad';

export const defaultParams = {
  tooth_count: 28,
  tooth_length: 20,
  tooth_width: 3,
  tooth_thickness: 0.8,
  tooth_gap: 1.5,
  bar_height: 18,
  bar_thickness: 1.2,
  side_overhang: 4,
  slot_count: 2,
  slot_height: 3,
  slot_gap: 4,
  slot_side_margin: 6,
  show_side_hooks: true,
};

export default function main(p = defaultParams) {
  const width = p.tooth_count * p.tooth_width + (p.tooth_count - 1) * p.tooth_gap + 2 * p.side_overhang;
  const slotWidth = (width - 2 * p.slot_side_margin - (p.slot_count - 1) * p.slot_gap) / p.slot_count;
  let profile = drawRoundedRectangle(width, p.bar_height, 0.6).translate(0, p.bar_height / 2);
  for (let i = 0; i < p.slot_count; i++) {
    const x = -width / 2 + p.slot_side_margin + slotWidth / 2 + i * (slotWidth + p.slot_gap);
    const slot = drawRoundedRectangle(slotWidth, p.slot_height, p.slot_height / 2);
    profile = profile.cut(slot.translate(x, p.bar_height * 0.58));
  }
  let body = profile.sketchOnPlane('XY').extrude(p.bar_thickness);
  for (let i = 0; i < p.tooth_count; i++) {
    const x = -width / 2 + p.side_overhang + p.tooth_width / 2 + i * (p.tooth_width + p.tooth_gap);
    const tooth = drawRoundedRectangle(p.tooth_width, p.tooth_length, 0.25).translate(x, -p.tooth_length / 2);
    body = body.fuse(tooth.sketchOnPlane('XY').extrude(p.tooth_thickness));
  }
  if (p.show_side_hooks) {
    for (const side of [-1, 1]) {
      const hook = drawRoundedRectangle(2.2, 12, 0.25)
        .rotate(side * 8)
        .translate(side * (width / 2 - 1), -5);
      body = body.fuse(hook.sketchOnPlane('XY').extrude(p.tooth_thickness));
    }
  }
  return body;
}
