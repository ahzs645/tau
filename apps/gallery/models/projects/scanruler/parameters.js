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
};
const groups = {
  includeHandles: { label: 'Handles', parts: ['leftGrip', 'rightGrip'] },
  includeMount: { label: 'Camera mount', parts: ['deck', 'keeper'] },
};

export const defaultParameters = {
  joint: 'side',
  includeHandles: true,
  includeMount: true,
  ...Object.fromEntries(Object.keys(rigParts).map((key) => [key, true])),
  ...defaults(),
  job: 'set',
  view: 'plate',
  receiver: options.receiver,
  match: options.match,
  ...Object.fromEntries(pairs.flatMap((pair) => socketKeys.map((key) => [keyFor(pair, key), options[pair][key]]))),
};
const setups = { ruler: 'Scan ruler', rig: 'Phone rig', original: 'Original parts' };
const joints = { side: 'Side dovetail', split: 'Top dovetail' };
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

// Both the exporter and the controls use the same selection, including on
// older shared links that stored an individual part as the print job.
export function selectedRigParts(p) {
  const selected = p.bar ? ['bar'] : [];
  for (const [key, group] of Object.entries(groups)) {
    if (p[key]) selected.push(...group.parts.filter((id) => p[id]));
  }
  return selected;
}

function normalize(parameters) {
  const p = { ...defaultParameters, ...parameters };
  delete p.comb;
  if (Object.hasOwn(joints, p.layout)) p.joint = p.layout;
  if (p.layout === 'rig') {
    if (Object.hasOwn(rigParts, p.job) || p.job === 'comb') {
      for (const id of Object.keys(rigParts)) p[id] = p.job === id;
      p.job = 'set';
    }
    if (selectedRigParts(p).length < 2) p.view = 'plate';
  }
  return p;
}

// Keep the existing layout IDs in shared URLs while deriving a short setup
// selector and showing only the options that apply to that setup.
function setupFor(p) {
  if (p.layout === 'rig') return 'rig';
  return p.layout === 'sockets' || p.layout === 'original' ? 'original' : 'ruler';
}

function describe(p) {
  const fields = [];
  const add = (key, label, items, value = p[key]) => fields.push({ key, label, value, options: choices(items) });
  const side = p.layout === 'side',
    sockets = p.layout === 'sockets';
  const setup = setupFor(p);
  add('setup', 'Setup', setups, setup);
  if (setup === 'rig') {
    const selected = selectedRigParts(p);
    const part = (key, isNested = false) =>
      fields.push({ key, label: rigParts[key], isNested, isDisabled: selected.length === 1 && p[key] });
    part('bar');
    for (const [key, { label, parts }] of Object.entries(groups)) {
      const active = parts.filter((id) => selected.includes(id));
      const value = active.length > 0;
      fields.push({ key, label, value, isDisabled: value && active.length === selected.length });
      if (value) for (const id of parts) part(id, true);
    }
    if (selected.length > 1)
      add('view', 'Inspect', { plate: 'Print plate', assembly: 'Assembly', exploded: 'Exploded assembly' });
    return fields;
  }
  if (setup === 'original') {
    fields.push({ key: 'customize', label: 'Customize fasteners', value: sockets });
    if (!sockets) {
      add('job', 'Print plate', { midfoot: 'Midfoot', handle: 'Handle' });
      return fields;
    }
  } else {
    const handles = p.layout === 'handles';
    fields.push({ key: 'handleArms', label: 'Handle arms', value: handles });
    if (!handles) add('layout', 'Joint', joints);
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

function change(p, key, value) {
  const next = { ...p };
  if (key === 'setup') {
    if (value === setupFor(p)) return p;
    next.layout = value === 'ruler' ? p.joint : value;
    next.job = value === 'original' ? 'midfoot' : 'set';
    next.view = 'plate';
  } else if (key === 'handleArms') {
    next.layout = value ? 'handles' : p.joint;
  } else if (key === 'customize') {
    next.layout = value ? 'sockets' : 'original';
  } else {
    next[key] = value;
    // A group switch preserves its child selections. Restore both when the
    // user previously switched the children off individually.
    if (Object.hasOwn(groups, key) && value) {
      const { parts } = groups[key];
      if (!parts.some((id) => next[id])) for (const id of parts) next[id] = true;
    }
  }
  for (const field of describe(next)) {
    if (field.options && !field.options.some((option) => option.value === field.value)) {
      next[field.key] = field.options[0].value;
    }
  }
  if (next.job === 'gauge' || next.layout === 'original') next.view = 'plate';
  return normalize(next);
}

export function controls(parameters) {
  const p = normalize(parameters);
  return describe(p).map((field) => ({
    value: p[field.key],
    ...field,
    change: (value) => change(p, field.key, value),
  }));
}

export function validate(parameters) {
  const p = normalize(parameters);
  if (!Object.hasOwn(joints, p.joint)) throw Error('Unknown ScanRuler joint.');
  if (!Object.hasOwn(layouts, p.layout) && !['sockets', 'original', 'rig'].includes(p.layout))
    throw Error('Unknown ScanRuler setup.');
  if (p.layout === 'rig' && p.job !== 'set') throw Error('Unknown phone rig part.');
  for (const [key, value] of Object.entries(p)) {
    if (!Object.hasOwn(defaultParameters, key) || typeof value !== typeof defaultParameters[key])
      throw Error('Invalid ScanRuler parameter ' + key);
  }
  for (const field of controls(p)) {
    const { value } = field;
    if (typeof value === 'boolean' && !field.options) continue;
    if (
      field.options
        ? !field.options.some((option) => option.value === value)
        : !(value >= field.min && value <= field.max)
    )
      throw Error('Check ' + field.label + ' for this configuration.');
  }
  return p;
}

export function plateName(p) {
  if (p.layout === 'rig') {
    const selected = selectedRigParts(p);
    return 'H2S · ' + (selected.length === 1 ? rigParts[selected[0]] : 'Phone rig · ' + selected.length + ' parts');
  }
  if (p.layout === 'original') return 'P1S · Original ' + (p.job === 'handle' ? 'Handle' : 'Midfoot');
  return 'P1S · ' + (p.job === 'gauge' ? jobs.gauge : (layouts[p.layout] ?? 'Mounting pairs') + ' · ' + jobs[p.job]);
}
