/* oxlint-disable no-await-in-loop -- A sole live session measures an actual parameter edit after the initial render. */
import { writeFile } from 'node:fs/promises';
import { loadNodeProjectFiles, readNodeCatalog } from '#scripts/catalog-node.js';
import { measureGlb } from '#scripts/measure-glb.js';
import { verifyGalleryExports } from '#scripts/verification-exports.js';
import { createNodeGallerySession } from '#runtime/node.js';

// Each pair describes the same physical edit in the TypeScript and preserved SCAD source.
type Overrides = Record<string, unknown>;
/* eslint-disable @typescript-eslint/naming-convention -- Parameter edits must use each model’s authored public keys. */
const edits: Record<string, readonly [Overrides, Overrides?]> = {
  '3d-rack-scad': [{ rackWidth: 180 }, { rack_width: 180 }],
  'bottle-separator': [{ guide_height: 55 }],
  'saboteur-card-holder': [{ card_width: 92 }],
  'catan-insert': [{ insertHeight: 80 }, { catanboxinsertthick: 80 }],
  'tray-scad': [{ hole_depth: 15 }],
  'keyguard-with-raised-tabs': [{ number_of_rows: 4 }],
  'gel-comb-scad': [{ tooth_count: 20 }],
  'periodic-table': [{ BoxLengthUnits: 4 }],
  'pet-bottle-opener': [{ body: { thickness: 18 } }],
  networking: [{ rack_height: 92 }],
  'networking-rack-scad': [{ rack_height: 92 }],
  'opencascade-box': [{ profile: 'sharp', width: 60 }],
  'openscad-bracket': [{ hole_radius: 4.5 }],
  'parametric-gel-comb': [{ toothCount: 32 }, { tooth_count: 32 }],
  'pendant-lamp': [{ radius: 90 }],
  'vane-trap': [{ vaneHeight: 125 }, { vane_h: 125 }],
  'pre-chamber-nozzle-insert': [{ overallLength: 37 }, { overall_len: 37 }],
  'pulley-swing-bar': [{ crankAngle: 90, includeGuide: true }],
  'replicad-tray': [{ width: 100 }],
  stamp: [{ plateWidth: 34 }, { wrapper_rect: [34, 40] }],
};

/* eslint-enable @typescript-eslint/naming-convention -- Restore the naming rule after authored model keys. */

const [projectId, variantId, output] = process.argv.slice(2);
const catalog = await readNodeCatalog();
const entry = catalog.find(({ project }) => project.id === projectId);
const variant = entry?.project.variants.find(({ id }) => id === variantId);
const pair = projectId && edits[projectId];
if (!entry || !variant || !pair || !output) {
  throw new Error('Expected project ID, variant ID and output JSON path.');
}
const override = variant.id === 'openscad' ? (pair[1] ?? pair[0]) : pair[0];
const session = await createNodeGallerySession({
  kernel: variant.kernel,
  entryPath: variant.entry,
  constructionEntry: variant.constructionEntry,
  files: await loadNodeProjectFiles(entry),
  parameters: variant.id === entry.project.defaultVariantId ? entry.project.initialParameters : {},
  renderOptions: variant.renderOptions,
  operationTimeout: variant.renderTimeout ?? 180_000,
});
const results = [];
try {
  for (const parameters of [undefined, override]) {
    const start = performance.now();
    const render = await session.render(parameters);
    const milliseconds = performance.now() - start;
    if (!(render.artifact.content instanceof Uint8Array)) {
      throw new Error('Expected binary geometry.');
    }
    const geometry = await measureGlb(new Uint8Array(render.artifact.content));
    const row = { parameters: parameters ?? {}, milliseconds, ...geometry };
    results.push(row);
    await writeFile(output, JSON.stringify({ projectId, variantId, results }, null, 2));
    if (parameters && variant.exportFormats.includes('step')) {
      const exports = await verifyGalleryExports({ session, geometry, formats: ['step'] });
      await writeFile(output, JSON.stringify({ projectId, variantId, results, exports }, null, 2));
      if (exports.some((item) => item.error)) {
        throw new Error(exports[0]?.error);
      }
    }
  }
} finally {
  await session.dispose();
}
