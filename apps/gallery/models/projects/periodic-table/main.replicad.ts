import { drawEllipse, drawRectangle, drawText } from 'replicad';
import type { Drawing, Shape3D } from 'replicad';
import { box, polygon } from './GalleryBRep/features.js';

export const defaultParams = {
  BoxUnits: 40,
  BoxHeight: 40,
  BoxWall: 1,
  BoxFloor: 2,
  BoxWidthUnits: 0,
  BoxLengthUnits: 6,
  FitFactor: 0.18,
  RoundedBottom: 'EW',
  NorthWallOpen: 0,
  SouthWallOpen: 0,
  SuppressFemaleDT: 1,
  SuppressMaleDT: 0,
  DTInsideLength: 1.1,
  DTAngle: 45,
  DTWidth: 1.5,
  EnableCardSlot: true,
  CardWidth: 30,
  CardSlotHeight: 2,
  CardSlotDepth: 15,
  CardClearance: 0.5,
  CardSlotYPos: 10,
  CardSlotSide: 1,
};

export const jsonSchema = {
  type: 'object',
  properties: {
    ...Object.fromEntries(
      Object.entries(defaultParams).map(([name, value]) => [name, { type: typeof value, default: value }]),
    ),
    RoundedBottom: { type: 'string', enum: ['N', 'EW', 'NS'] },
    FitFactor: { type: 'number', minimum: 0, maximum: 0.4 },
    ...Object.fromEntries(
      ['NorthWallOpen', 'SouthWallOpen', 'SuppressFemaleDT', 'SuppressMaleDT'].map((name) => [
        name,
        { type: 'number', enum: [0, 1] },
      ]),
    ),
    CardSlotSide: { type: 'number', enum: [0, 1, 2, 3] },
  },
};

export default function main(p = defaultParams) {
  const { BoxWall: t, BoxFloor: floor, BoxHeight: h, DTWidth: d, FitFactor: fit } = p;
  const w = p.BoxWidthUnits > 0 ? p.BoxUnits * p.BoxWidthUnits : 2 * t;
  const len = p.BoxLengthUnits * p.BoxUnits;
  const neck = p.DTInsideLength / 2,
    spread = d * Math.tan((p.DTAngle * Math.PI) / 180);
  const trapezoid = polygon([
    [-neck, 0],
    [neck, 0],
    [neck + spread, d],
    [-neck - spread, d],
  ]);
  const male = trapezoid.translate(0, 2 * d * fit).fuse(drawRectangle(neck * 2, d).translate(0, d / 2));
  let body = box(0, 0, 0, len, w, h);
  function locate(profile: Drawing, x: number, y: number, angle: number, scale: number, z: number, depth: number) {
    return profile.scale(scale, [0, 0]).rotate(angle).translate(x, y).sketchOnPlane('XY', z).extrude(depth);
  }
  function dovetail(x: number, y: number, angle: number, female: boolean) {
    if (female) {
      body = body.cut(locate(trapezoid, x, y, angle, 1 + fit, 0, h));
      body = body.cut(locate(trapezoid, x, y, angle, 1 + 3 * fit, 0, 1));
    } else {
      body = body.fuse(locate(male, x, y, angle, 1 - 2 * fit, 0, 1));
      body = body.fuse(locate(male, x, y, angle, 1, 1, h - 1));
    }
  }
  for (let i = 0; i < p.BoxLengthUnits; i++) {
    const x = (i + 0.5) * p.BoxUnits;
    if (!p.SuppressMaleDT) dovetail(x, w, 0, false);
    if (!p.SuppressFemaleDT) dovetail(x, 0, 0, true);
  }
  for (let i = 0; i < p.BoxWidthUnits; i++) {
    const y = (i + 0.5) * p.BoxUnits;
    if (!p.SuppressMaleDT) dovetail(0, y, 90, false);
    if (!p.SuppressFemaleDT) dovetail(len, y, 90, true);
  }
  function remove(x: number, y: number, z: number, dx: number, dy: number, dz: number) {
    if (dx > 0 && dy > 0 && dz > 0) body = body.cut(box(x, y, z, dx, dy, dz));
  }
  remove(t, d + t, floor, len - 2 * t - d, w - 2 * t - d, h);
  const extra = d * (1 + 2 * fit);
  if (p.NorthWallOpen) remove(-extra, t + d, floor, t + extra, w - 2 * t - d, h);
  if (p.SouthWallOpen) remove(len - t - d, t + d, floor, t + d, w - 2 * t - d, h);
  const slotW = p.CardWidth + 2 * p.CardClearance,
    slotY = (w - p.CardWidth) / 2;
  if (p.EnableCardSlot) {
    if ([1, 3].includes(p.CardSlotSide)) {
      remove(len, slotY, p.CardSlotYPos, t + 0.01, slotW, p.CardSlotHeight);
      remove(len - p.CardSlotDepth, slotY, p.CardSlotYPos, p.CardSlotDepth, slotW, p.CardSlotHeight);
    }
    if ([2, 3].includes(p.CardSlotSide)) {
      remove(-t, slotY, p.CardSlotYPos, t + 0.01, slotW, p.CardSlotHeight);
      remove(0, slotY, p.CardSlotYPos, p.CardSlotDepth, slotW, p.CardSlotHeight);
    }
  }
  for (const [label, top] of [
    [`DT:${d}x${p.DTInsideLength}`, false],
    [`${p.BoxUnits}x${h}x${t}`, true],
  ] as const) {
    const letters = drawText(label, { fontSize: 4 / 0.72 });
    const [[left, bottom], [right, upper]] = letters.boundingBox.bounds;
    const text = letters.translate((len - left - right) / 2, w / 2 + (top ? -upper : 1 - bottom));
    body = body.cut(text.sketchOnPlane('XY', 1).extrude(1));
  }
  const ew = p.RoundedBottom === 'EW';
  const width = (ew ? w : len) - d - t;
  const length = (ew ? len : w) - d - t;
  if ((ew || p.RoundedBottom === 'NS') && width > 0 && length > 0 && h > floor) {
    const rise = h - floor;
    const section = drawRectangle(width, rise)
      .translate(0, rise / 2)
      .cut(drawEllipse(width / 2, rise).translate(0, rise));
    let bottom: Shape3D = section.sketchOnPlane('XZ').extrude(length).translateY(length);
    if (ew) bottom = bottom.rotate(-90).translate([0, w / 2 + t, floor]);
    else bottom = bottom.translate([len / 2 - t, d + t / 2, floor]);
    body = body.fuse(bottom);
  }
  return body;
}
