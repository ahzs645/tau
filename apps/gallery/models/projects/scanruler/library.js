// Millimetres. Nominal wrench size, maximum height and coarse pitch checked
// against FreeCAD Fasteners Workbench FsData in the sources listed in README.
export const families = {
  iso: ['ISO 4032', 'Hex nut', 6],
  din: ['DIN 934', 'Hex nut', 6],
  thin: ['ISO 4035', 'Thin hex nut', 6],
  square: ['DIN 562', 'Thin square nut', 4],
};
export const metric = {
  2: { diam: 2, pitch: 0.4, af: 4, h: 1.6, thin: 1.2, pass: 2.4 },
  2.5: { diam: 2.5, pitch: 0.45, af: 5, h: 2.0, thin: 1.6, pass: 2.9 },
  3: { diam: 3, pitch: 0.5, af: 5.5, h: 2.4, thin: 1.8, pass: 3.4 },
};
// CNC Kitchen D3, length, minimum radial wall. In this envelope M4 and
// up fail either the wall rule or the clear space around the centre bore.
export const inserts = {
  M2: [2, 3.2, 3, 1.3],
  'M2.5': [2.5, 4, 4, 1.6],
  M3: [3, 4, 5.7, 1.6],
  'M3 short': [3, 4, 3, 1.6],
  'M3 Voron': [3, 4.4, 4, 1.3],
};
export const fmt = (n) => Number(n.toFixed(3)).toString();
export const layouts = { handles: 'Handle arms', split: 'Split Midfoot', side: 'Side entry' };
export const labels = { slot: 'Slot-in nut', heat: 'Heat-set' };
export const defaults = () => ({
  layout: 'side',
  entry: 'front',
  mode: 'slot',
  thread: '3',
  family: 'iso',
  insert: 'M3',
  shape: 6,
  af: 5.5,
  height: 2.4,
  gap: 0.15,
  slide: 0.2,
  adjust: 0,
});
export function spec(c) {
  const heat = c.mode === 'heat',
    split = c.layout !== 'handles',
    side = c.layout === 'side',
    custom = c.family === 'custom';
  if (
    !Object.hasOwn(layouts, c.layout) ||
    !Object.hasOwn(labels, c.mode) ||
    !Object.hasOwn(metric, c.thread) ||
    !Object.hasOwn(inserts, c.insert) ||
    (!custom && !Object.hasOwn(families, c.family))
  )
    throw Error('Select a supported hardware preset.');
  if (!['front', 'rear'].includes(c.entry ?? 'front')) throw Error('Choose a front or rear opening.');
  const [thread, nominal, length, wall] = inserts[c.insert];
  const size = metric[heat ? thread : c.thread];
  const [norm, style, sides] = custom
    ? ['Measured', c.shape === 4 ? 'Square nut' : 'Hex nut', c.shape]
    : families[c.family];
  const af = custom ? c.af : size.af;
  const height = custom ? c.height : ['thin', 'square'].includes(c.family) ? size.thin : size.h;
  const bore = +(nominal + c.adjust).toFixed(2);
  if (
    ![0.1, 0.15, 0.2].includes(c.gap) ||
    ![0.12, 0.15, 0.2, 0.25, 0.3].includes(c.slide) ||
    ![-0.1, -0.05, 0, 0.05, 0.1].includes(c.adjust)
  )
    throw Error('Select a listed print clearance.');
  if (!heat && custom) {
    if (![4, 6].includes(sides) || !Number.isFinite(af) || af < size.diam + 1.6 || af > 6.4)
      throw Error('Use a width between ' + fmt(size.diam + 1.6) + ' and 6.4 mm across flats for this thread.');
    if (!Number.isFinite(height) || height < 1 || height > 3.2) throw Error('This seat fits a nut 1.0–3.2 mm thick.');
  }
  const cutH = height + 0.2,
    cutAF = af + 2 * c.gap;
  const bolt = split ? 10 : 12,
    count = split ? 2 : 4;
  const floor = heat ? 2.8 : 1.2 + cutH + 1.4;
  // For the full-length M3, continue the pilot through the last 0.1 mm
  // of the 6.8 mm rail rather than leaving an unsupported sliver.
  const depth = side && length === 5.7 ? 6.8 : length + 1;
  const head = { 2: 3.8, 2.5: 4.5, 3: 5.5 }[size.diam];
  return {
    ...size,
    split,
    side,
    edge: c.entry === 'rear' ? -1 : 1,
    heat,
    custom,
    norm,
    style,
    sides,
    af,
    height,
    cutH,
    cutAF,
    bore,
    length,
    wall,
    depth,
    bolt,
    count,
    floor,
    head,
    access: head + 0.8,
    slide: c.slide,
  };
}
