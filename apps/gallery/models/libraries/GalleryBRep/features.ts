import { draw, makeBox, makeCompound } from 'replicad';
import type { Shape3D } from 'replicad';

export function box(x: number, y: number, z: number, width: number, depth: number, height: number) {
  return makeBox([x, y, z], [x + width, y + depth, z + height]);
}

export function polygon(points: readonly (readonly [number, number])[]) {
  let path = draw([...points[0]!]);
  for (const [x, y] of points.slice(1)) path = path.lineTo([x, y]);
  return path.close();
}

/** OpenSCAD starts the first vertex on +X. Keep the authored facets for mating profiles. */
export function regularPolygon(radius: number, sides: number, angle = 0) {
  return polygon(
    Array.from({ length: sides }, (_, i) => {
      const a = angle + (2 * Math.PI * i) / sides;
      return [radius * Math.cos(a), radius * Math.sin(a)] as const;
    }),
  );
}

/** Group disjoint tools for a single boolean operation. */
export function pockets(body: Shape3D, tools: Shape3D[]) {
  return tools.length ? body.cut(makeCompound(tools) as Shape3D) : body;
}
