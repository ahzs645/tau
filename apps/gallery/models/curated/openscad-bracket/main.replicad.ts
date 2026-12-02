import { box, regularPolygon } from './GalleryBRep/features.js';

export const defaultParams = { plate: [70, 38, 6], post_radius: 8, hole_radius: 3.2 };

export default function main(p = defaultParams) {
  const [width, depth, height] = p.plate;
  let body = box(-width / 2, -depth / 2, 0, width, depth, height);
  for (const x of [-22, 22]) {
    const post = regularPolygon(p.post_radius, 64).sketchOnPlane('XY', height).extrude(18);
    body = body.fuse(post.translateX(x));
  }
  for (const x of [-22, 22]) {
    const bore = regularPolygon(p.hole_radius, 64).sketchOnPlane('XY', -1).extrude(28);
    body = body.cut(bore.translateX(x));
  }
  const crossBore = regularPolygon(9, 64).sketchOnPlane('XY', -25).extrude(50);
  return body.cut(crossBore.rotate(90, [0, 0, 0], [1, 0, 0]).translateZ(height + 9));
}
