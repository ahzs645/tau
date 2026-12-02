import clipping from './vendor/polygon-clipping.cjs';
import { simplifyStrokes } from './svg-strokes.js';
import type { StrokeSegment, Vec2 } from './svg-strokes.js';

export type Polygon = Vec2[][]; // Outer loop, followed by holes.
export type Artwork = { fills: Polygon[]; strokes: { segments: StrokeSegment[]; width: number }[] };

/** A round-capped stroke, with a maximum chord error of 0.005 mm. */
function capsule({ from, to }: StrokeSegment, radius: number): Polygon {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const steps = Math.max(4, Math.ceil(Math.PI / (2 * Math.acos(Math.max(-1, 1 - 0.005 / radius)))));
  const ring: Vec2[] = [];
  for (const [center, start] of [
    [to, angle - Math.PI / 2],
    [from, angle + Math.PI / 2],
  ] as const) {
    for (let i = 0; i <= steps; i++) {
      const a = start + (Math.PI * i) / steps;
      ring.push([center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)]);
    }
  }
  return [ring];
}

/** Merge the artwork in its drawing plane; extruding every overlapping stroke separately is expensive. */
export function artworkProfiles(art: Artwork): Polygon[] {
  const shapes = [...art.fills];
  for (const { segments, width } of art.strokes) {
    if (width <= 0) continue;
    for (const segment of segments) {
      if (Math.hypot(segment.to[0] - segment.from[0], segment.to[1] - segment.from[1]) > 1e-9) {
        shapes.push(capsule(segment, width / 2));
      }
    }
  }
  if (!shapes.length)
    throw new Error('The artwork contains no visible vector shapes. Convert text or images to SVG paths.');
  // Each clipping result repeats its first point. The CAD wire builder closes the loop itself.
  const merged: Polygon[] = clipping.union(shapes);
  return merged.map((polygon) => polygon.map((ring) => ring.slice(0, -1)));
}

type Upload = { fills: Polygon[]; strokes: { points: Vec2[]; width: number }[] };

export function placeUploadedArtwork(
  upload: Upload,
  p: {
    svgScale: number;
    svgAdjustX: number;
    svgAdjustY: number;
    svgMirror: boolean;
    svgStrokeWidth: number;
    simplifyAngleDeg: number;
  },
): Artwork {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const ring of [...upload.fills.flat(), ...upload.strokes.map((s) => s.points)]) {
    for (const [x, y] of ring) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  const cx = (minX + maxX) / 2,
    cy = (minY + maxY) / 2;
  const place = ([x, y]: Vec2): Vec2 => [
    (x - cx) * (p.svgMirror ? -1 : 1) * p.svgScale + p.svgAdjustX,
    (cy - y) * p.svgScale + p.svgAdjustY,
  ];
  const fills = upload.fills.map((polygon) => polygon.map((ring) => ring.map(place)));
  const strokes = upload.strokes.map(({ points, width }) => {
    const placed = points.map(place);
    const segments = placed.slice(1).map((to, i) => ({ from: placed[i]!, to }));
    return {
      width: width * p.svgScale + p.svgStrokeWidth,
      segments: simplifyStrokes(
        { segments, strokeWidth: width, bounds: { min: [minX, minY], max: [maxX, maxY] } },
        p.simplifyAngleDeg,
      ).segments,
    };
  });
  // Match the source stamp's offset on filled outlines, including the inside edges of holes.
  if (p.svgStrokeWidth > 0) {
    for (const ring of fills.flat()) {
      strokes.push({
        width: p.svgStrokeWidth,
        segments: ring.map((from, i) => ({ from, to: ring[(i + 1) % ring.length]! })),
      });
    }
  }
  return { fills, strokes };
}
