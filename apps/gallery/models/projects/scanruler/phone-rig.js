import { unzipSync } from 'fflate';
import { rigParts, selectedRigParts } from './parameters.js';

// Original placements on the 340 × 320 mm plate, then the translations for
// inspection in Z-up millimetres. The grips and deck print upside down.
const positions = {
  bar: { bed: [65, 132, 0], assembled: [0, 0, 0], kind: 'body' },
  leftGrip: { bed: [69, 182, 0], assembled: [-27, 46.998197, 115], flip: true, travel: [0, 36, 0] },
  rightGrip: { bed: [241, 182, 0], assembled: [206.789993, 46.998197, 115], flip: true, travel: [0, 36, 0] },
  deck: { bed: [140, 181, 0], assembled: [75, 32, 26.4], flip: true, travel: [0, 0, 52] },
  rigPocket: { bed: [148, 78, 0], assembled: [17, 0, 10], travel: [0, 0, 52] },
  keeper: { bed: [159, 225, 0], assembled: [94, 5, 7.6], travel: [0, 0, 27] },
};

export function openRig(data, mounts) {
  const files = unzipSync(data);
  const mesh = (key) => ({
    pos: new Float32Array(files[key + '/vertices'].buffer),
    idx: new Uint32Array(files[key + '/triangles'].buffer),
    paint: files[key + '/supports'],
  });
  const parts = Object.entries(rigParts)
    .filter(([id]) => id !== 'rigPocket')
    .map(([id, key]) => ({
      ...mesh(id),
      id,
      key,
      kind: positions[id].kind ?? 'arm',
      offset: positions[id].bed,
    }));
  const screw = { ...mesh('capScrew'), key: 'Clamp screw', kind: 'metal' };
  const nut = { ...mesh('tripodNut'), key: 'Tripod nut', kind: 'metal' };

  return (p) => {
    const selected = new Set(selectedRigParts(p));
    const pieces = parts.filter(({ id }) => selected.has(id));
    if (selected.has('rigPocket')) {
      pieces.push({ ...mounts.pocket(), key: rigParts.rigPocket, id: 'rigPocket', offset: positions.rigPocket.bed });
    }
    if (!pieces.length) throw Error('Select at least one part to print.');
    const exploded = p.view === 'exploded';
    const preview =
      p.view === 'plate'
        ? pieces
        : pieces.map((piece) => {
            const position = positions[piece.id];
            const { flip, travel } = position;
            const assembled = piece.id === 'rigPocket' && p.pocketSide === 'right' ? [149, 0, 10] : position.assembled;
            const offset = exploded && travel ? assembled.map((v, i) => v + travel[i]) : assembled;
            // Rotate 180° about X only in the preview, leaving plate coordinates untouched.
            const pos = flip ? piece.pos.map((v, i) => (i % 3 ? -v : v)) : piece.pos;
            return { ...piece, pos, offset };
          });
    const summary = pieces.length + (pieces.length === 1 ? ' part' : ' parts') + ' · H2S · PETG · 0.4 mm nozzle';
    const details = [summary, 'Textured PEI · 0.20 mm layers · 4 walls · 18% gyroid.'];
    if (pieces.length === 1) details[1] += ' Add another part before removing the last one.';
    if (selected.has('deck')) {
      if (p.view !== 'plate') preview.push({ ...screw, offset: [0, 0, exploded ? 36 : 0] });
      details.push(
        'Phone mount',
        'Flip the deck after printing. Use a ¼″-20 × ½″ cap screw from below. Secure the deck with four M3 × 20 screws, washers and M3 hex nuts. The clamp needs a matching socket and at least 4.1 mm of usable depth.',
      );
    }
    if (selected.has('rigPocket')) {
      details.push(
        'DJI Pocket holder',
        'Fit two M5 hex nuts into the floor from above. Use M5 × 20 screws with 1 mm thick, 12 mm wide washers from below the ' +
          p.pocketSide +
          ' slots. Check that both screw tips are below the floor before inserting the camera.',
      );
      if (selected.has('deck'))
        details.push(
          'Using both mounts',
          'Start with the phone upright. The centers are 66 mm apart. Check clearance around the clamp and gimbal before use.',
        );
    }
    if (selected.has('keeper')) {
      if (p.view !== 'plate' && selected.has('bar')) preview.push({ ...nut, offset: [0, 0, exploded ? 14 : 0] });
      details.push('Tripod connection', 'Trap a ¼″-20 steel nut under the keeper in the crossbar.');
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
      summary: summary + ' · Textured PEI · 0.20 mm layers · 4 walls · 18% gyroid.',
    };
  };
}
