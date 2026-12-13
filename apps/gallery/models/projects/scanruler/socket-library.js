import { metric, families, inserts } from './library.js';
export const labels = { original: 'Original', heat: 'Heat-set', slot: 'Slot-in nut', dove: 'Dovetail' };
export function defaults() {
  const opt = (mode) => ({ mode, thread: '3', family: 'iso', insert: 'M3', gap: 0.15, slide: 0.2, adjust: 0 });
  return { face: opt('dove'), ends: opt('heat'), receiver: 'top', match: true };
}
export function spec(cfg) {
  const heat = cfg.mode === 'heat';
  const [thread, bore, length, wall] = inserts[cfg.insert];
  const size = metric[heat ? thread : cfg.thread];
  const [norm, style, sides] = families[cfg.family];
  const height = ['thin', 'square'].includes(cfg.family) ? size.thin : size.h;
  const d = +(bore + cfg.adjust).toFixed(2);
  if (
    !labels[cfg.mode] ||
    !(cfg.gap >= 0.1 && cfg.gap <= 0.2 && cfg.slide >= 0.12 && cfg.slide <= 0.25 && Math.abs(cfg.adjust) <= 0.1)
  )
    throw Error('Outside the checked fit range.');
  return {
    ...size,
    height,
    norm,
    style,
    sides,
    cutAF: size.af + 2 * cfg.gap,
    cutH: height + 0.2,
    bore: d,
    depth: length + 1,
    wall,
    length,
  };
}
export const fmt = (n) => Number(n.toFixed(3)).toString();
export function description(c, key) {
  const cfg = c[key],
    d = spec(cfg),
    end = key === 'ends';
  if (cfg.mode === 'original') return 'Unmodified holes. Use the original hardware.';
  const where = end
    ? 'Both Midfoot ends'
    : { top: 'Midfoot, raised side', bottom: 'Midfoot, flat side', handle: 'Handle, flat mounting face' }[c.receiver];
  const count = end ? 4 : 2;
  const lines = [where + '  /  ' + labels[cfg.mode] + '  /  ' + count + ' positions'];
  if (cfg.mode === 'heat') {
    lines.push(
      count +
        ' × CNC Kitchen ' +
        cfg.insert +
        ' insert, length ' +
        fmt(d.length) +
        ' mm. Bore Ø' +
        fmt(d.bore) +
        ' × ' +
        fmt(d.depth) +
        ' mm deep. Press flush from the receiving face. Confirm the pilot size for your brand.',
    );
  } else {
    lines.push(
      count +
        ' × M' +
        d.diam +
        ' ' +
        d.norm +
        ' ' +
        d.style.toLowerCase() +
        ', ' +
        d.af +
        ' mm across flats × ' +
        d.height +
        ' mm high. Pocket ' +
        fmt(d.cutAF) +
        ' × ' +
        fmt(d.cutH) +
        ' mm (flats × depth).',
    );
    if (cfg.mode === 'dove') {
      lines.push(
        'Print ' +
          (end ? '2 × End-carrier, one per end' : '1 × Face-carrier') +
          '. Place two nuts in the wide back face, then slide the loaded rail into the open end of its groove until it stops. Narrow face outward. Fit both screws before tightening. Side clearance ' +
          fmt(cfg.slide) +
          ' mm.',
      );
    } else
      lines.push(
        'Slide each nut in from the nearest edge, flats parallel to the channel. Align it over the bore and start the screw. The screw retains the loose nut.',
      );
  }
  lines.push(
    count +
      ' × M' +
      d.diam +
      ' screws, pitch ' +
      fmt(d.pitch) +
      ' mm. ' +
      (end
        ? c.match
          ? 'Handle rim holes resized to Ø' + d.pass + ' mm.'
          : 'Handle rim holes left unchanged.'
        : 'Opposite part drilled to Ø' + d.pass + ' mm.'),
  );
  if (end)
    lines.push(
      'Blind end bores. Keep screw projection into the Midfoot below ' +
        fmt(cfg.mode === 'heat' ? d.depth : 9) +
        ' mm.',
    );
  if (!end && c.receiver === 'handle' && cfg.mode !== 'slot')
    lines.push('A local backing pad extends 3 mm into the Handle behind its mounting face.');
  return lines.join('\n');
}
