import { box } from './GalleryBRep/features.js';

export const defaultParams = {
  card_width: 87,
  card_height: 56,
  card_clearance: 0.5,
  wall_thickness: 2.2,
  base_height: 1.2,
  wall_height: 2.5,
  border_width: 5,
  connector_height: 3,
  connector_width: 6,
  connector_depth: 3,
  connector_tolerance: 0.3,
  connector_gap: 2,
};

export default function main(p = defaultParams) {
  const w = p.card_width + 2 * p.card_clearance;
  const h = p.card_height + 2 * p.card_clearance;
  const t = p.wall_thickness;
  const height = p.base_height + p.wall_height;
  let frame = box(0, 0, 0, w + 2 * t, h + 2 * t, height);
  frame = frame.cut(box(t, t, p.base_height, w, h, p.wall_height + 1));
  frame = frame.cut(
    box(t + p.border_width, t + p.border_width, 0, w - 2 * p.border_width, h - 2 * p.border_width, height),
  );
  for (const y of [0, t + h]) frame = frame.cut(box(t + w / 2 - 15, y, 0, 30, t, height + 1));
  const { connector_width: cw, connector_height: ch, connector_depth: cd, connector_tolerance: play } = p;
  const xMid = t + (w - cw) / 2;
  const yMid = t + (h - cw) / 2;
  const tabs = [
    [w + 2 * t, yMid],
    [xMid, h + 2 * t + p.connector_gap],
    [-cd, yMid],
    [xMid, -cd - p.connector_gap],
  ];
  for (const [x, y] of tabs) frame = frame.fuse(box(x, y, 0, cw, cd, ch));
  for (const [i, [x, y]] of tabs.entries()) {
    const sideways = i === 0 || i === 2;
    frame = frame.cut(
      box(x - (sideways ? play : play / 2), y - (sideways ? play / 2 : play), 0, cw + play, cd + play, ch + play),
    );
  }
  return frame;
}
