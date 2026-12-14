import { Document, WebIO } from '@gltf-transform/core';
import Module from 'manifold-3d/manifold';
import { unzlibSync } from 'fflate';
import { createEngine } from './geometry.js';
import { createEngine as createSockets } from './sockets.js';
import { description } from './socket-library.js';
import { spec, fmt } from './library.js';
import { configuration, validate, plateName } from './parameters.js';
import { bedLayout, socketLayout } from './print.js';
import { plateInfo, profile } from './process.js';
import { plate } from './plate.js';
import { createMounts, compactDeck } from './mounts.js';
import { openRig } from './phone-rig.js';

function inspection(p, model, parts) {
  const view = p.view;
  if (p.job === 'gauge' || p.layout === 'original' || view === 'plate') return parts;
  if (p.layout === 'sockets') {
    if (model.sections[view]) return model.sections[view];
    const name = view === 'handle' ? 'Handle' : 'Midfoot';
    return [
      { ...model.parts[name], kind: 'body' },
      ...(model.deck && name === 'Midfoot' ? [compactDeck(model.deck, false)] : []),
      ...model.visual.filter((o) => o.name === name),
    ];
  }
  if (view === 'section') return model.section;
  if (view === 'joint') return model.detail;
  const exploded = view === 'exploded';
  return [
    { ...model.parts.Middle, kind: 'body' },
    ...(model.deck ? [compactDeck(model.deck, exploded)] : []),
    ...['Left-arm', 'Right-arm'].map((key) => ({
      ...model.parts[key],
      kind: 'arm',
      offset: exploded ? model.motion : undefined,
    })),
    ...model.visual.map((o) => {
      if (!exploded) return o;
      const offset = [...o.move];
      if (o.kind === 'screw' && p.layout === 'split' && p.mode === 'slot') offset[1] += model.motion[1];
      return { ...o, offset };
    }),
  ];
}

async function glb(parts, bedCoordinates) {
  const doc = new Document(),
    buffer = doc.createBuffer(),
    scene = doc.createScene();
  doc.getRoot().setDefaultScene(scene);
  const colours = {
    body: [0.095, 0.255, 0.38],
    arm: [0.075, 0.52, 0.49],
    metal: [0.99, 0.54, 0.1],
    screw: [0.22, 0.25, 0.3],
    carrier: [0.075, 0.52, 0.49],
  };
  for (const { key, kind, pos, idx, offset = [0, 0, 0] } of parts) {
    const xyz = new Float32Array(pos.length);
    // Assembly stock is Y-up. Plate placements are Z-up in both slicer formats.
    for (let j = 0; j < pos.length; j += 3) {
      xyz[j] = (pos[j] + offset[0]) / 1000;
      const y = (pos[j + 1] + offset[1]) / 1000,
        z = (pos[j + 2] + offset[2]) / 1000;
      xyz[j + 1] = bedCoordinates ? z : y;
      xyz[j + 2] = bedCoordinates ? -y : z;
    }
    const material = doc
      .createMaterial()
      .setBaseColorFactor([...(colours[kind] ?? colours.arm), 1])
      .setMetallicFactor(kind === 'metal' ? 0.5 : 0)
      .setRoughnessFactor(0.55);
    const primitive = doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(xyz).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(idx).setBuffer(buffer));
    scene.addChild(doc.createNode(key ?? kind).setMesh(doc.createMesh().addPrimitive(primitive)));
  }
  return new WebIO().writeBinary(doc);
}

function stl(parts) {
  const count = parts.reduce((n, m) => n + m.idx.length / 3, 0);
  const bytes = new Uint8Array(84 + count * 50),
    view = new DataView(bytes.buffer);
  view.setUint32(80, count, true);
  let j = 84;
  function put(v) {
    view.setFloat32(j, v, true);
    j += 4;
  }
  for (const { pos, idx, offset } of parts) {
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3,
        b = idx[i + 1] * 3,
        c = idx[i + 2] * 3;
      const u = pos[b] - pos[a],
        v = pos[b + 1] - pos[a + 1],
        w = pos[b + 2] - pos[a + 2];
      const x = pos[c] - pos[a],
        y = pos[c + 1] - pos[a + 1],
        z = pos[c + 2] - pos[a + 2];
      const p = v * z - w * y,
        q = w * x - u * z,
        r = u * y - v * x,
        n = Math.hypot(p, q, r);
      if (!n) throw Error('Collapsed triangle in the plate');
      put(p / n);
      put(q / n);
      put(r / n);
      for (const k of [a, b, c]) {
        put(pos[k] + offset[0]);
        put(pos[k + 1] + offset[1]);
        put(pos[k + 2]);
      }
      j += 2;
    }
  }
  return bytes;
}

function hardware(cfg) {
  if (cfg.layout === 'sockets') return [description(cfg, 'face'), description(cfg, 'ends')].join('\n');
  const d = spec(cfg);
  const seat = d.heat
    ? 'CNC Kitchen ' + cfg.insert + ' inserts, Ø' + fmt(d.bore) + ' × ' + fmt(d.depth) + ' mm pilots'
    : d.norm + ' ' + d.style.toLowerCase() + 's, ' + fmt(d.af) + ' mm across flats × ' + fmt(d.height) + ' mm high';
  return d.count + ' × M' + d.diam + ' × ' + d.bolt + ' mm socket head screws and ' + d.count + ' × ' + seat + '.';
}

// The worker owns the WASM solids. Only the preview or requested plate crosses
// the thread boundary. Neither a stale render nor preview hardware is printable.
export async function openModel(files, wasmUrl) {
  const module = await Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
  module.setup();
  const stock = Object.fromEntries(
    ['Handle', 'Midfoot'].map((name) => [name, unzlibSync(files[name + '.dat']).buffer]),
  );
  const arms = createEngine(module, stock),
    sockets = createSockets(module, stock);
  const mounts = createMounts(module, stock.Midfoot);
  let latest, rig;
  return async function run(request) {
    if (request.type === 'render') {
      latest = undefined;
      const p = validate(request.parameters);
      if (p.layout === 'rig') {
        rig ??= openRig(files['H2S.dat'], mounts);
        const { pieces, preview, details, settings, summary } = rig(p);
        const bytes = await glb(preview, true);
        const name = plateName(p);
        latest = { pieces, p, name, bytes, settings };
        return { bytes, details, plate: { name, summary } };
      }
      const cfg = configuration(p);
      const pairs = p.layout === 'sockets' || p.layout === 'original';
      const model = (pairs ? sockets : arms).generate(cfg, request.verify);
      const pieces = pairs ? socketLayout(model.parts, p.job) : bedLayout(model.parts, p.layout, p.job, model.gauges);
      if (!pieces.length) throw Error('Choose a mounting pair to print a fit test.');
      if (p.phone && (p.job === 'set' || p.job === 'midfoot')) {
        model.deck = mounts.phone();
        pieces.push({ ...model.deck, key: 'Phone mount', offset: [106, pairs ? 185 : 24, 0] });
      }
      const preview = inspection(p, model, pieces);
      const bytes = await glb(preview, preview === pieces);
      const name = plateName(p);
      const [support, brim, tip] = plateInfo(p.layout, p.job);
      const settings = profile(p.layout, p.job);
      const details = [
        pieces.length + (pieces.length === 1 ? ' part' : ' parts') + ' · P1S · PETG · 0.4 mm nozzle',
        tip,
      ];
      if (p.layout === 'original' && p.job === 'midfoot' && (p.phone || !p.pocket))
        details[1] = 'The bar keeps the original hole pattern.';
      if (model.deck) {
        details.push(
          'Phone mount',
          'Fit a ¼″-20 × ½″ cap screw from below before attaching the deck. Allow 4.1 mm of socket depth in the clamp. Use two M3 × 30 screws from below the bar and M3 hex nuts in the top pockets.',
        );
        if (p.pocket)
          details.push(
            'Using both mounts',
            'Start with the phone upright. The centers are 62 mm apart. Check clamp and gimbal clearance before use.',
          );
      }
      if (p.pocket && (p.job === 'set' || p.job === 'midfoot'))
        details.push(
          'DJI Pocket holder',
          'The holder is part of the 160 mm bar. Check the fit against your original cradle.',
        );
      if (p.job !== 'gauge' && p.layout !== 'original') details.push('Full set hardware', hardware(cfg));
      latest = { pieces, p, name, bytes };
      return {
        bytes,
        details,
        plate: {
          name,
          summary:
            'PETG · 0.4 mm nozzle · Textured PEI · 0.20 mm layers · ' +
            settings.wall_loops +
            ' walls · ' +
            settings.sparse_infill_density +
            ' infill. ' +
            support +
            ' · ' +
            brim +
            ' · ' +
            pieces.length +
            (pieces.length === 1 ? ' part' : ' parts') +
            '.',
        },
      };
    }
    if (!latest) throw Error('Render the plate before exporting.');
    const { p, pieces, name, bytes } = latest;
    if (request.format === '3mf')
      return { bytes: plate(pieces, p.layout, p.job, request.optimized, name, latest.settings) };
    if (request.format === 'stl') return { bytes: stl(pieces) };
    if (request.format === 'glb') return { bytes };
    throw Error('Unsupported ScanRuler export.');
  };
}
