import { unzipSync } from 'fflate';
import { rigParts } from './parameters.js';

// Original placements on the 340 × 320 mm plate, then the translations for
// inspection in Z-up millimetres. The grips and deck print upside down.
const positions = {
  bar: { bed: [65, 132, 0], assembled: [0, 0, 0], kind: 'body' },
  leftGrip: { bed: [69, 182, 0], assembled: [-27, 46.998197, 115], flip: true, travel: [0, 36, 0] },
  rightGrip: { bed: [241, 182, 0], assembled: [206.789993, 46.998197, 115], flip: true, travel: [0, 36, 0] },
  deck: { bed: [140, 181, 0], assembled: [75, 32, 26.4], flip: true, travel: [0, 0, 52] },
  keeper: { bed: [159, 225, 0], assembled: [94, 5, 7.6], travel: [0, 0, 27] },
  comb: { bed: [89.288, 83, 0], assembled: [24.288, -65, 0], kind: 'body' },
};

export function openRig(data) {
  const files = unzipSync(data);
  const mesh = (key) => ({
    pos: new Float32Array(files[key + '/vertices'].buffer),
    idx: new Uint32Array(files[key + '/triangles'].buffer),
    paint: files[key + '/supports'],
  });
  const parts = Object.entries(rigParts).map(([id, key]) => ({
    ...mesh(id),
    id,
    key,
    kind: positions[id].kind ?? 'arm',
    offset: positions[id].bed,
  }));
  const screw = { ...mesh('capScrew'), key: 'Clamp screw', kind: 'metal' };
  const nut = { ...mesh('tripodNut'), key: 'Tripod nut', kind: 'metal' };

  return (p) => {
    const pieces = parts.filter(({ id }) => (p.job === 'set' ? p[id] : p.job === id));
    if (!pieces.length) throw Error('Select at least one part to print.');
    const selected = new Set(pieces.map(({ id }) => id));
    const exploded = p.view === 'exploded';
    const preview =
      p.view === 'plate'
        ? pieces
        : pieces.map((piece) => {
            const { assembled, flip, travel } = positions[piece.id];
            const offset = exploded && travel ? assembled.map((v, i) => v + travel[i]) : assembled;
            // Rotate 180° about X only in the preview, leaving plate coordinates untouched.
            const pos = flip ? piece.pos.map((v, i) => (i % 3 ? -v : v)) : piece.pos;
            return { ...piece, pos, offset };
          });
    const summary = pieces.length + (pieces.length === 1 ? ' part' : ' parts') + ' · H2S · PETG · 0.4 mm nozzle';
    const tip =
      p.job !== 'set'
        ? 'Use Choose parts to combine items.'
        : pieces.length === 1
          ? 'Add another part before removing the last one.'
          : 'Use the switches to change the plate.';
    const details = [summary, 'Textured PEI · 4 walls · 18% gyroid. ' + tip];
    if (selected.has('deck')) {
      if (p.view !== 'plate') preview.push({ ...screw, offset: [0, 0, exploded ? 36 : 0] });
      details.push(
        'Phone or camera mount',
        'Flip the deck after printing. Use a ¼″-20 × ½″ cap screw from below. Check for a matching bottom socket and 4.1 mm of usable depth. A DJI Osmo without that socket needs an adapter.',
      );
    }
    if (selected.has('bar') || selected.has('keeper') || selected.has('deck')) {
      if (p.view !== 'plate' && selected.has('bar')) preview.push({ ...nut, offset: [0, 0, exploded ? 14 : 0] });
      details.push(
        'Tripod connection',
        'Trap a ¼″-20 steel nut under the keeper in the crossbar. Secure the deck with four M3 × 20 screws, washers and M3 hex nuts.',
      );
    }
    if (selected.has('leftGrip') || selected.has('rightGrip')) {
      details.push(
        'Handle hardware',
        'Each grip uses two M3 × 12 screws and two M3 hex nuts. Slide each tongue into the open end of its groove.',
      );
    }
    return {
      pieces,
      preview,
      details,
      settings: files['project_settings.config'],
      summary: summary + ' · Textured PEI · 0.10–0.20 mm layers · 4 walls · 18% gyroid.',
    };
  };
}
