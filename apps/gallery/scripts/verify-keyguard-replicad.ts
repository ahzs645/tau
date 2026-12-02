import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { compileKeyguardConstruction, classicSvgPolygon } from '#runtime/classic/keyguard-construction.js';
import { runClassicOpenScad } from '#runtime/classic/engine.js';
import { loadClassicFonts } from '#runtime/classic/fonts.js';
import { transformVertexArray, writeGlb } from '@taucad/geometry-core';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { createNodeGallerySession } from '#runtime/node.js';
import { measureGlb, assertBoundsParity } from '#scripts/measure-glb.js';
import { validateStepStructure } from '#scripts/export-structure.js';
import { readNodeCatalog, loadNodeProjectFiles } from '#scripts/catalog-node.js';
import { verificationScenarios } from '#scripts/verification-scenarios.js';
import type { VerificationScenario } from '#scripts/verification-scenarios.js';

const { values } = parseArgs({
  options: {
    case: { type: 'string' },
    output: { type: 'string' },
    list: { type: 'boolean' },
  },
});
const catalogue = await readNodeCatalog();
const entry = catalogue.find(({ project }) => project.id === 'keyguard-with-raised-tabs');
assert.ok(entry);
const variant = entry.project.variants.find(({ id }) => id === 'openscad');
assert.ok(variant);
const presets = verificationScenarios(entry.project, variant, true);
const framePreset = presets.find(({ name }) => name === 'preset-2');
assert.ok(framePreset?.parameters);
/* eslint-disable @typescript-eslint/naming-convention -- The source project defines the public parameter names. */
const frame = { ...framePreset.parameters, have_a_keyguard_frame: 'yes' };
const laser = { type_of_keyguard: 'Laser-Cut' };
const scenarios: VerificationScenario[] = [
  ...presets,
  { name: 'four-rows', parameters: { number_of_rows: 4 } },
  { name: 'circle-grid', parameters: { cell_shape: 'circular', cell_diameter: 18 } },
  { name: 'merged-grid', parameters: { cover_these_cells: [2], merge_cells_horizontally_starting_at: [5] } },
  {
    name: 'coarse-round-insert',
    parameters: { generate: 'cell insert', cell_shape: 'circular', smoothness_of_circles_and_arcs: 5 },
  },
  { name: 'coarse-plate', parameters: { case_opening_corner_radius: 18, smoothness_of_circles_and_arcs: 8 } },
  { name: 'resized-artwork' },
  { name: 'hybrid-artwork', parameters: { unit_of_measure_for_screen: 'mm' } },
  { name: 'cell-ridge', parameters: { add_a_ridge_around_these_cells: [1, 6] } },
  { name: 'frame', parameters: frame },
  { name: 'frame-posts', parameters: { ...frame, mount_keyguard_with: 'posts' } },
  { name: 'frame-split', parameters: { ...frame, generate: 'keyguard frame - split' } },
  { name: 'first-half', parameters: { generate: 'first half of keyguard' } },
  { name: 'dovetail-half', parameters: { generate: 'second half of keyguard', split_line_type: 'dovetails' } },
  { name: 'braille-insert', parameters: { generate: 'cell insert', Braille_text: 'go' } },
  { name: 'engraved-insert', parameters: { generate: 'cell insert', engraved_text: 'GO' } },
  { name: 'circular-insert', parameters: { generate: 'cell insert', cell_shape: 'circular' } },
  ...[
    'Slide-in Tabs',
    'Raised Tabs',
    'Clip-on Straps',
    'Suction Cups',
    'Velcro',
    'Screw-on Straps',
    'Posts',
    'Shelf',
  ].map((method) => ({
    name: 'mount-' + method.toLowerCase().replaceAll(' ', '-'),
    parameters: {
      mounting_method: method,
      have_a_case: ['Suction Cups', 'Velcro', 'Screw-on Straps'].includes(method) ? 'no' : 'yes',
    },
  })),
  ...['horizontal', 'vertical'].flatMap((direction) =>
    ['clip', 'mini clip1', 'mini clip2'].map((clip) => ({
      name: (direction + '-' + clip).replaceAll(' ', '-'),
      parameters: {
        generate: direction + ' ' + clip,
        ...(direction === 'vertical' ? { unequal_bottom_side_of_case: 12 } : {}),
      },
    })),
  ),
  { name: 'laser-solid', parameters: laser },
  { name: 'laser-outline', parameters: { ...laser, generate: 'first layer for SVG/DXF file' } },
  {
    name: 'laser-tab-outline',
    parameters: { ...laser, generate: 'first layer for SVG/DXF file', mounting_method: 'Slide-in Tabs' },
  },
];
/* eslint-enable @typescript-eslint/naming-convention -- Restore the naming rule after authored model keys. */
if (values.list) {
  console.log(scenarios.map(({ name }) => name).join('\n'));
  process.exit(0);
}
const selected = scenarios.filter(({ name }) => !values.case || name === values.case);
assert.ok(selected.length, 'Unknown case: ' + values.case);
const files = await loadNodeProjectFiles(entry);
const baseSources = { entryPath: variant.entry, files };
const artworkSources = {
  ...baseSources,
  files: {
    ...files,
    'keyguard-test.svg': new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm" viewBox="0 0 10 10"><path d="M0 0H10L5 10Z"/></svg>',
    ),
    'openings_and_additions.txt': new TextEncoder().encode(
      'screen_openings=[[1,85,75,20,12,"svg",0,0,0,0,-2,"keyguard-test.svg"]];\n' +
        'case_openings=[[1,10,10,7,7,"c",90,90,90,90,0]];\n' +
        'case_additions=[[1,245,70,12,18,"crr",0,-999,-999,-999,-999,2]];',
    ),
  },
};

// An asymmetric engraving can fit inside the plate even when its axes are swapped.
const resizedArtwork = {
  entryPath: 'artwork.scad',
  files: {
    ...artworkSources.files,
    'artwork.scad': new TextEncoder().encode(
      'resize([20,12,2]) linear_extrude(1) import("keyguard-test.svg", center=true);',
    ),
  },
};
const sourcesByCase: Record<string, typeof baseSources> = {
  'hybrid-artwork': artworkSources,
  'resized-artwork': resizedArtwork,
};
const fonts = await loadClassicFonts();
const { signal } = new AbortController();
const noop = (): undefined => undefined;
const logger = { debug: noop, log: noop, warn: noop, error: noop, trace: noop, custom: noop };
const candidateFiles = Object.fromEntries(Object.entries(files).filter(([name]) => name.startsWith('replicad/')));
const compile = async (sources: typeof baseSources, parameters: Record<string, unknown>) =>
  compileKeyguardConstruction({ sources, fonts, signal, logger, parameters });
const renderReference = async (sources: typeof baseSources, parameters: Record<string, unknown>, planar: boolean) => {
  let comparisonSource = sources;
  let contourCount: number | undefined;
  if (planar) {
    const drawing = await runClassicOpenScad({ sources, fonts, signal, logger, format: 'svg', parameters });
    const svg = new TextDecoder().decode(drawing.bytes);
    contourCount = svg.match(/\bM\s/gu)?.length ?? 0;
    assert.ok(contourCount > 0);
    const polygon = classicSvgPolygon(svg);
    comparisonSource = {
      entryPath: 'measure.scad',
      files: { 'measure.scad': new TextEncoder().encode('linear_extrude(1) ' + polygon) },
    };
  }
  const output = await runClassicOpenScad({
    sources: comparisonSource,
    fonts,
    signal,
    logger,
    format: 'stl',
    parameters,
  });
  const mesh = new STLLoader().parse(output.bytes.buffer);
  try {
    const positions = transformVertexArray(mesh.getAttribute('position').array);
    const content = writeGlb({
      nodes: [{ name: 'OpenSCAD reference', primitives: [{ mode: 4, positions, material: {} }] }],
    });
    return { content, contourCount };
  } finally {
    mesh.dispose();
  }
};
const renderCandidate = async (plan: string, measureDrawing = false) => {
  const entryPath = measureDrawing ? 'replicad/measure.ts' : 'replicad/main.ts';
  const session = await createNodeGallerySession({
    kernel: 'replicad',
    entryPath,
    parameters: { construction: plan },
    files: {
      ...candidateFiles,
      'replicad/measure.ts':
        "import drawing from './main.js'; export { defaultParams } from './main.js'; export default function main(params) { return drawing(params).sketchOnPlane('XY').extrude(1); }",
    },
  });
  try {
    const { artifact } = await session.render();
    const [step] = await session.export('step');
    assert.ok(step);
    validateStepStructure(step.bytes);
    return { content: artifact.content, mimeType: artifact.mimeType, step: step.bytes };
  } finally {
    await session.dispose();
  }
};
async function compare(scenario: VerificationScenario) {
  const parameters = scenario.parameters ?? {};
  const sources = sourcesByCase[scenario.name] ?? baseSources;
  if (scenario.expectedError) {
    const expected = scenario.expectedError;
    await assert.rejects(compile(sources, parameters), (error: Error) => error.message.includes(expected));
    return { name: scenario.name, diagnostic: expected };
  }
  const plan = await compile(sources, parameters);
  if (scenario.name === 'hybrid-artwork') {
    assert.match(plan, /resize\(/u);
    assert.match(plan, /polygon\(points/u);
  }
  const planar = parameters['generate'] === 'first layer for SVG/DXF file';
  const reference = await renderReference(sources, parameters, planar);
  const candidate = await renderCandidate(plan);
  if (planar) {
    assert.equal(candidate.mimeType, 'image/svg+xml');
    assert.ok(typeof candidate.content === 'string');
    assert.equal(candidate.content.match(/\bM\s/gu)?.length, reference.contourCount, 'Laser outline contour count');
  }
  const measured = planar ? await renderCandidate(plan, true) : candidate;
  assert.ok(measured.content instanceof Uint8Array && measured.mimeType === 'model/gltf-binary');
  const [original, port] = await Promise.all([measureGlb(reference.content), measureGlb(measured.content)]);
  if (values.output) {
    await mkdir(values.output, { recursive: true });
    const prefix = join(values.output, scenario.name);
    await Promise.all([
      writeFile(prefix + '-openscad.glb', reference.content),
      writeFile(prefix + '-replicad.glb', measured.content),
      writeFile(prefix + '.step', candidate.step),
      ...(typeof candidate.content === 'string' ? [writeFile(prefix + '.svg', candidate.content)] : []),
    ]);
  }
  assertBoundsParity(original, port, 0.15);
  const volumeDifference = Math.abs(port.signedVolumeMm3 / original.signedVolumeMm3 - 1);
  const areaDifference = Math.abs(port.surfaceAreaMm2 / original.surfaceAreaMm2 - 1);
  assert.ok(
    volumeDifference < 0.005 && areaDifference < 0.005,
    'Volume difference ' +
      (100 * volumeDifference).toFixed(3) +
      '%, surface area difference ' +
      (100 * areaDifference).toFixed(3) +
      '%',
  );
  return {
    name: scenario.name,
    volumeDifferencePercent: 100 * volumeDifference,
    surfaceAreaDifferencePercent: 100 * areaDifference,
    original,
    port,
  };
}
for (const scenario of selected) {
  try {
    // oxlint-disable-next-line no-await-in-loop -- Each case owns two native WASM runtimes.
    const result = await compare(scenario);
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(
      JSON.stringify({ name: scenario.name, error: error instanceof Error ? error.message : String(error) }),
    );
    process.exitCode = 1;
  }
}
