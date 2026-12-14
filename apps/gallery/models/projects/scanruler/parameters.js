import { defaults, families, inserts, layouts, metric } from './library.js';
import { defaults as socketDefaults } from './socket-library.js';

const keyFor = (prefix, key) => (prefix ? prefix + key[0].toUpperCase() + key.slice(1) : key);
const options = socketDefaults();
const pairs = ['face', 'ends'];
const socketKeys = Object.keys(options.face);
export const rigParts = {
  bar: 'Crossbar',
  leftGrip: 'Left handle',
  rightGrip: 'Right handle',
  deck: '¼″-20 mount',
  keeper: 'Tripod nut keeper',
  comb: '22-tooth comb',
};
export const defaultParameters = {
  ...Object.fromEntries(Object.keys(rigParts).map((key) => [key, true])),
  ...defaults(),
  job: 'set',
  view: 'plate',
  receiver: options.receiver,
  match: options.match,
  ...Object.fromEntries(pairs.flatMap((pair) => socketKeys.map((key) => [keyFor(pair, key), options[pair][key]]))),
};
const armNames = {
  side: 'Side dovetail',
  split: 'Top dovetail',
  handles: 'Handle arms',
  rig: 'Phone rig · H2S',
  sockets: 'Face and end fasteners',
  original: 'Original parts',
};
const jobs = { set: 'Full set', fit: 'Fit test', gauge: 'Slide gauges' };
const standards = Object.fromEntries(
  Object.entries(families).map(([key, [code, label]]) => [key, code + ' · ' + label]),
);
const heatsets = Object.fromEntries(
  Object.entries(inserts).map(([name, [, , length]]) => [name, name + ' · ' + length + ' mm long']),
);
const measures = (values) => values.map((value) => [value, value.toFixed(2) + ' mm']);
const choices = (items) =>
  (Array.isArray(items) ? items : Object.entries(items)).map(([value, label]) => ({ value, label }));

export function configuration(parameters) {
  const p = { ...defaultParameters, ...parameters };
  const cfg = Object.fromEntries(Object.keys(defaults()).map((key) => [key, p[key]]));
  if (p.layout === 'original') return { ...cfg, face: { mode: 'original' }, ends: { mode: 'original' }, match: false };
  if (p.layout === 'sockets') {
    for (const pair of pairs) cfg[pair] = Object.fromEntries(socketKeys.map((key) => [key, p[keyFor(pair, key)]]));
    cfg.receiver = p.receiver;
    cfg.match = p.match;
  }
  return cfg;
}

// Describe controls from the same tables that size the pockets. Keep inactive
// fields in the link so switching away and back restores each hardware choice.
export function controls(parameters) {
  const p = { ...defaultParameters, ...parameters };
  const fields = [];
  const add = (key, label, items) => fields.push({ key, label, options: choices(items) });
  const side = p.layout === 'side',
    sockets = p.layout === 'sockets';
  add('layout', 'Configuration', armNames);
  if (p.layout === 'rig') {
    add('job', 'Print plate', { set: 'Choose parts', ...rigParts });
    add('view', 'Inspect', { plate: 'Print plate', assembly: 'Assembly', exploded: 'Exploded assembly' });
    if (p.job === 'set') {
      const count = Object.keys(rigParts).filter((key) => p[key]).length;
      for (const [key, label] of Object.entries(rigParts)) {
        fields.push({ key, label, isDisabled: count === 1 && p[key] });
      }
    }
    return fields;
  }
  if (p.layout === 'original') {
    add('job', 'Print plate', { midfoot: 'Midfoot', handle: 'Handle' });
    return fields;
  }
  if (side) add('entry', 'Groove opening', { front: 'Front edge', rear: 'Rear edge' });
  const samples = !sockets || p.faceMode !== 'original' || p.endsMode !== 'original';
  add(
    'job',
    'Print plate',
    Object.fromEntries(Object.entries(jobs).filter(([key]) => (key === 'gauge' ? side : key !== 'fit' || samples))),
  );
  const views = { plate: 'Print plate' };
  if (p.job !== 'gauge') {
    if (sockets) {
      Object.assign(views, { midfoot: 'Midfoot with hardware', handle: 'Handle with hardware' });
      if (p.faceMode !== 'original') views.face = 'Face section';
      if (p.endsMode !== 'original') views.ends = 'End section';
    } else
      Object.assign(views, {
        assembly: 'Assembly',
        exploded: 'Exploded assembly',
        joint: 'Locking joint',
        section: 'Joint section',
      });
    add('view', 'Inspect', views);
  }
  function hardware(prefix, label) {
    const field = (name, title, items) => add(keyFor(prefix, name), title, items);
    const mode = p[keyFor(prefix, 'mode')];
    field('mode', label, {
      slot: 'Slot-in nut',
      heat: 'Heat-set insert',
      ...(prefix ? { dove: 'Dovetail nut carrier', original: 'Original holes' } : {}),
    });
    if (mode === 'original') return;
    if (prefix === 'face')
      add('receiver', 'Receiving face', {
        top: 'Midfoot · raised side',
        bottom: 'Midfoot · flat side',
        handle: 'Handle',
      });
    if (prefix === 'ends')
      add('match', 'Handle rim holes', [
        [true, 'Match end screws'],
        [false, 'Keep original'],
      ]);
    if (mode === 'heat') {
      field('insert', 'CNC Kitchen insert', heatsets);
      field('adjust', 'Pilot adjustment', measures([-0.1, -0.05, 0, 0.05, 0.1]));
    } else {
      field('family', 'Nut standard', prefix ? standards : { ...standards, custom: 'Measured nut' });
      field('thread', 'Thread', { 2: 'M2', 2.5: 'M2.5', 3: 'M3' });
      if (!prefix && p.family === 'custom') {
        field('shape', 'Nut shape', [
          [6, 'Hexagon'],
          [4, 'Square'],
        ]);
        fields.push(
          { key: 'af', label: 'Across flats (mm)', min: (metric[p.thread]?.diam ?? 3) + 1.6, max: 6.4 },
          { key: 'height', label: 'Thickness (mm)', min: 1, max: 3.2 },
        );
      }
      field('gap', 'Clearance per flat', measures([0.1, 0.15, 0.2]));
    }
    if (!prefix || mode === 'dove')
      field(
        'slide',
        'Dovetail clearance per side',
        measures(prefix ? [0.12, 0.15, 0.2, 0.25] : [0.12, 0.15, 0.2, 0.25, 0.3]),
      );
  }
  if (sockets) {
    hardware('face', 'Face pair · 16.5 mm');
    hardware('ends', 'End pairs · 9.2 mm');
  } else if (p.job !== 'gauge') hardware('', 'Arm lock');
  return fields;
}

export function validate(p) {
  for (const [key, value] of Object.entries(p)) {
    if (!Object.hasOwn(defaultParameters, key) || typeof value !== typeof defaultParameters[key])
      throw Error('Invalid ScanRuler parameter ' + key);
  }
  for (const field of controls(p)) {
    const value = p[field.key];
    if (typeof value === 'boolean' && !field.options) continue;
    if (
      field.options
        ? !field.options.some((option) => option.value === value)
        : !(value >= field.min && value <= field.max)
    )
      throw Error('Check ' + field.label + ' for this configuration.');
  }
}

export function plateName(p) {
  if (p.layout === 'rig') {
    const selected = Object.keys(rigParts).filter((key) => (p.job === 'set' ? p[key] : key === p.job));
    return 'H2S · ' + (selected.length === 1 ? rigParts[selected[0]] : 'Phone rig · ' + selected.length + ' parts');
  }
  if (p.layout === 'original') return 'P1S · Original ' + (p.job === 'handle' ? 'Handle' : 'Midfoot');
  return 'P1S · ' + (p.job === 'gauge' ? jobs.gauge : (layouts[p.layout] ?? 'Mounting pairs') + ' · ' + jobs[p.job]);
}
