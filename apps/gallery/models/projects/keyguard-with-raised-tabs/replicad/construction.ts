// Read the resolved CSG emitted by the pinned OpenSCAD compiler. Arguments are data.
// Keep empty groups in place: an empty first operand of a difference is significant.
export type Resolution = { $fn: number; $fa: number; $fs: number };
type Point = [number, number];
type Operations = {
  group: object;
  union: object;
  render: object;
  color: { value: [number, number, number, number] };
  hull: object;
  intersection: object;
  difference: object;
  multmatrix: { value: number[][] };
  square: { size: Point; center?: boolean };
  cube: { size: [number, number, number]; center?: boolean };
  cylinder: Resolution & { r1: number; r2: number; h: number; center?: boolean };
  sphere: Resolution & { r: number };
  circle: Resolution & { r: number };
  polygon: { points: Point[]; paths?: number[][] };
  offset: Resolution & { r?: number; delta?: number; chamfer?: boolean };
  resize: { newsize: [number, number, number] };
  linear_extrude: Resolution & { height: number; center?: boolean; scale?: number; twist?: number };
  rotate_extrude: Resolution & { angle?: number };
};
export type Node = {
  [K in keyof Operations]: { op: K; args: Operations[K]; children: Node[] };
}[keyof Operations];

export function readConstruction(source: string): Node {
  const root: Node = { op: 'group', args: {}, children: [] };
  const stack: Node[] = [root];
  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line === '}') {
      if (stack.length === 1) throw new Error('Unexpected end of CSG group');
      stack.pop();
      continue;
    }
    const match = /^#?\s*(\w+)\((.*)\)\s*([;{])$/.exec(line);
    if (!match) throw new Error('Unknown Keyguard construction: ' + line);
    const [, op, argumentsText, end] = match;
    // CSG vectors are JSON arrays and parameter names never appear inside arrays.
    // Match the end of a value before consuming the next named argument.
    const args: Record<string, unknown> = {};
    if (argumentsText.startsWith('[')) {
      args.value = JSON.parse(argumentsText);
    } else if (argumentsText) {
      const decoder = /([\w$]+)\s*=\s*("(?:[^"\\]|\\.)*"|[^"]*?)(?:,\s*(?=[\w$]+\s*=)|$)/gy;
      while (decoder.lastIndex < argumentsText.length) {
        const part = decoder.exec(argumentsText);
        if (!part) throw new Error('Unrecognized CSG arguments on ' + op);
        args[part[1]] = part[2] === 'undef' ? undefined : JSON.parse(part[2]);
      }
    }
    // The pinned compiler defines the argument schema for each operator.
    const node = { op, args, children: [] } as Node;
    stack.at(-1)!.children.push(node);
    if (end === '{') stack.push(node);
  }
  if (stack.length !== 1) throw new Error('Unclosed CSG group');
  return root;
}
