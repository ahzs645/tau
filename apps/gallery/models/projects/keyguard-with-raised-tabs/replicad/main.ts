import { Drawing } from 'replicad';
import type { Shape3D } from 'replicad';
import { readConstruction } from './construction.js';
import type { Node } from './construction.js';
import { buildFeature } from './geometry.js';

// The gallery compiles the same OpenSCAD document and parameters for each edit.
export const defaultParams = { construction: '' };

type Part = Drawing | { shape: Shape3D; color: string; opacity: number };

// OpenSCAD applies each outer color to a complete body. Keep those owners
// through STEP export, including the optional two-color frame assembly.
const hasBodyColor = (node: Node): boolean =>
  node.op === 'color' || (node.op === 'group' && node.children.some(hasBodyColor));

function parts(node: Node): Part[] {
  if (node.op === 'group' && node.children.some(hasBodyColor)) return node.children.flatMap(parts);
  const shape = buildFeature(node);
  if (!shape) return [];
  if (shape instanceof Drawing) return [shape];
  const rgba = node.op === 'color' ? node.args.value : [1, 1, 1, 1];
  const color =
    '#' +
    rgba
      .slice(0, 3)
      .map((value) =>
        Math.round(value * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  return [{ shape, color, opacity: rgba[3] }];
}

export default function main({ construction } = defaultParams) {
  const result = parts(readConstruction(construction));
  if (!result.length) throw new Error('Current top level object is empty.');
  return result.length === 1 ? result[0] : result;
}
