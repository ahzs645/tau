import { runClassicOpenScad } from '#runtime/classic/engine.js';
import type { ClassicFonts } from '#runtime/classic/fonts.js';
import type { ClassicSources } from '#runtime/classic/sources.js';
import type { RuntimeLogger } from '@taucad/runtime/kernel';

const decoder = new TextDecoder();
const encoder = new TextEncoder();

// The pinned OpenSCAD SVG writer emits closed straight-line contours in millimetres.
// These are the source font and artwork outlines, before any 3D CAD operations.
export function classicSvgPolygon(svg: string): string {
  const path = /<path d="([^"]+)"/u.exec(svg)?.[1];
  if (!path) {
    throw new Error('Keyguard outline has no SVG path.');
  }
  const points: number[][] = [];
  const paths: number[][] = [];
  for (const contour of path
    .trim()
    .split(/\s*z\s*/u)
    .filter(Boolean)) {
    const vertices: number[] = [];
    for (const coordinate of contour
      .split(/[ML]/u)
      .map((token) => token.trim())
      .filter(Boolean)) {
      const pair = coordinate.split(',').map(Number);
      if (pair.length !== 2 || !pair.every((value) => Number.isFinite(value))) {
        throw new Error('Invalid Keyguard outline coordinate.');
      }
      vertices.push(points.length);
      points.push([pair[0]!, -pair[1]!]);
    }
    if (vertices.length < 3) {
      throw new Error('Invalid Keyguard outline contour.');
    }
    paths.push(vertices);
  }
  return 'polygon(points = ' + JSON.stringify(points) + ', paths = ' + JSON.stringify(paths) + ');';
}

export async function compileKeyguardConstruction(input: {
  sources: ClassicSources;
  fonts: ClassicFonts;
  parameters: Readonly<Record<string, unknown>>;
  signal: AbortSignal;
  logger: RuntimeLogger;
}): Promise<string> {
  const output = await runClassicOpenScad({
    ...input,
    format: 'csg',
    parameters: { ...input.parameters, $preview: false },
  });
  const source = decoder.decode(output.bytes);
  const outlines = new Map<string, string>();
  for (const match of source.matchAll(/^\s*((?:text|import)\(.*\);)$/gmu)) {
    const feature = match[1]!;
    if (outlines.has(feature)) {
      continue;
    }
    const entryPath = 'keyguard-outline.scad';
    // oxlint-disable-next-line no-await-in-loop -- A single WASM heap at a time bounds memory on detailed artwork.
    const result = await runClassicOpenScad({
      ...input,
      format: 'svg',
      parameters: {},
      sources: { entryPath, files: { ...input.sources.files, [entryPath]: encoder.encode(feature) } },
    });
    outlines.set(feature, classicSvgPolygon(decoder.decode(result.bytes)));
  }
  return source
    .split('\n')
    .map((line) => outlines.get(line.trim()) ?? line)
    .join('\n');
}
