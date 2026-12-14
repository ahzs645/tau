import { unzipSync } from 'fflate';
import { builtInPocket, mountSpacing, pocketInset, rigParts, selectedRigParts } from './parameters.js';

// Z-up assembly coordinates in millimetres. The grips and deck print upside down.
function placement(length, side, deckX) {
  const pocketX = side === 'right' ? length - pocketInset : pocketInset;
  return {
    bar: { bed: [170 - length / 2, 132, 0], assembled: [0, 0, 0] },
    leftGrip: { bed: [69, 182, 0], assembled: [-27, 46.998197, 115], flip: true, travel: [0, 36, 0] },
    rightGrip: { bed: [241, 182, 0], assembled: [length - 3.210007, 46.998197, 115], flip: true, travel: [0, 36, 0] },
    deck: { bed: [140, 181, 0], assembled: [deckX - 30, 32, 26.4], flip: true, travel: [0, 0, 52] },
    rigPocket: { bed: [148, 78, 0], assembled: [pocketX - 22, 0, 10], travel: [0, 0, 52] },
    keeper: { bed: [159, 225, 0], assembled: [deckX - 11, 5, 7.6], travel: [0, 0, 27] },
  };
}

// Boolean operations change triangle indices. Repaint only the undersides of
// the two dovetail lips using the same envelope as the original H2S plate.
function supports({ pos, idx }, length) {
  const paint = new Uint8Array(idx.length / 3);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3,
      b = idx[i + 1] * 3,
      c = idx[i + 2] * 3;
    const x = (pos[a] + pos[b] + pos[c]) / 3;
    const z = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
    if (Math.min(x, length - x) >= 3.6 || z <= 7.74 || z >= 9.15) continue;
    const nz = (pos[b] - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[b + 1] - pos[a + 1]) * (pos[c] - pos[a]);
    if (nz < 0) paint[i / 3] = 4;
  }
  return paint;
}

export function openRig(data, mounts) {
  const files = unzipSync(data);
  const mesh = (key) => ({
    pos: new Float32Array(files[key + '/vertices'].buffer),
    idx: new Uint32Array(files[key + '/triangles'].buffer),
    paint: files[key + '/supports'],
  });
  const parts = Object.fromEntries(
    Object.keys(rigParts)
      .filter((id) => id !== 'rigPocket')
      .map((id) => [id, mesh(id)]),
  );
  // Keep at most one regenerated bar while switching inspection modes.
  let last;
  function crossbar(length, side, deckX) {
    if (length === 210 && !side && deckX === 105) return parts.bar;
    if (!last || last.length !== length || last.side !== side || last.deckX !== deckX) {
      const shape = mounts.crossbar(parts.bar, length, side, deckX);
      last = { length, side, deckX, shape: { ...shape, paint: supports(shape, length) } };
    }
    return last.shape;
  }
  const screw = { ...mesh('capScrew'), key: 'Clamp screw', kind: 'metal' };
  const nut = { ...mesh('tripodNut'), key: 'Tripod nut', kind: 'metal' };

  return (p) => {
    const selected = new Set(selectedRigParts(p));
    const integrated = builtInPocket(p);
    const { deckX, gap, min, max, distance, inset } = mountSpacing(p);
    const positions = placement(p.barLength, p.pocketSide, deckX);
    const centerShift = deckX - 105;
    const pieces = [...selected].map((id) => {
      const shape =
        id === 'bar'
          ? crossbar(p.barLength, integrated ? p.pocketSide : undefined, deckX)
          : id === 'rigPocket'
            ? mounts.pocket()
            : parts[id];
      return {
        ...shape,
        id,
        key: id === 'bar' && integrated ? 'Crossbar with DJI Pocket holder' : rigParts[id],
        kind: id === 'bar' ? 'body' : 'arm',
        offset: positions[id].bed,
      };
    });
    if (!pieces.length) throw Error('Select at least one part to print.');
    const exploded = p.view === 'exploded';
    const preview =
      p.view === 'plate'
        ? pieces
        : pieces.map((piece) => {
            const { flip, travel, assembled } = positions[piece.id];
            const offset = exploded && travel ? assembled.map((v, i) => v + travel[i]) : assembled;
            // Rotate 180° about X only in the preview, leaving plate coordinates untouched.
            const pos = flip ? piece.pos.map((v, i) => (i % 3 ? -v : v)) : piece.pos;
            return { ...piece, pos, offset };
          });
    const summary =
      (p.bar ? p.barLength + ' mm bar · ' : '') +
      pieces.length +
      (pieces.length === 1 ? ' part' : ' parts') +
      ' · H2S · PETG · 0.4 mm nozzle';
    const details = [summary, 'Textured PEI · 0.20 mm layers · 4 walls · 18% gyroid.'];
    if (pieces.length === 1 && !integrated) details[1] += ' Add another part before removing the last one.';
    if (selected.has('deck')) {
      if (p.view !== 'plate') preview.push({ ...screw, offset: [centerShift, 0, exploded ? 36 : 0] });
      details.push(
        'Phone mount',
        'Flip the deck after printing. Use a ¼″-20 × ½″ socket-head cap screw from below. Secure the deck with four M3 × 20 socket-head screws, four 7 × 0.5 mm flat washers and four M3 hex nuts. The clamp needs a matching socket and at least 4.1 mm of usable depth.',
      );
    }
    if (p.rigPocket) {
      details.push(
        'DJI Pocket holder',
        integrated
          ? 'Prints with the crossbar as one piece on the ' +
              p.pocketSide +
              '. The camera sits 10 mm lower than on the bolt-on holder. No holder bolts or nuts are needed.'
          : 'Fit two M5 hex nuts into the floor. Use two M5 × 20 socket-head screws with 12 × 1 mm flat washers from below the ' +
              p.pocketSide +
              ' slots. Check that both screw tips are below the floor before inserting the camera.',
      );
      if (selected.has('deck'))
        details.push(
          'Using both mounts',
          `The bases have a ${gap} mm gap (range ${min}–${max} mm). The centers are ${distance} mm apart. ` +
            (p.mountGap === 0
              ? 'Auto gap centers the phone and tripod socket. '
              : `The phone and tripod socket sit ${inset} mm from the ${p.pocketSide} end. `) +
            'Start with the phone upright. Check clearance around the clamp and gimbal before use.',
        );
    }
    if (selected.has('keeper')) {
      if (p.view !== 'plate' && selected.has('bar'))
        preview.push({ ...nut, offset: [centerShift, 0, exploded ? 14 : 0] });
      details.push('Tripod connection', 'Trap a ¼″-20 steel nut under the keeper in the crossbar.');
    }
    const grips = Number(selected.has('leftGrip')) + Number(selected.has('rightGrip'));
    if (grips) {
      details.push(
        'Handle hardware',
        (grips === 2
          ? 'Four M3 × 12 socket-head screws and four M3 hex nuts, two per grip.'
          : 'Two M3 × 12 socket-head screws and two M3 hex nuts.') +
          ' Slide each tongue into the open end of its groove.',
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
