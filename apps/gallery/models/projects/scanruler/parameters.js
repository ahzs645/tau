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
  deck: 'Phone mount',
  rigPocket: 'DJI Pocket holder',
  keeper: 'Tripod nut keeper',
};
const grips = ['leftGrip', 'rightGrip'];

export const defaultParameters = {
  joint: 'side',
  includeHandles: true,
  bar: true,
  leftGrip: true,
  rightGrip: true,
  deck: true,
  keeper: true,
  rigPocket: false,
  pocketMount: 'bolt',
  barLength: 210,
  mountGap: 0, // Zero keeps the deck centered as the length changes.
  pocketSide: 'left',
  phone: false,
  pocket: true,
  ...defaults(),
  job: 'set',
  view: 'plate',
  receiver: options.receiver,
  match: options.match,
  ...Object.fromEntries(pairs.flatMap((pair) => socketKeys.map((key) => [keyFor(pair, key), options[pair][key]]))),
};

const arms = { side: 'Side dovetail', split: 'Top dovetail', handles: 'Handle arms', original: 'Original parts' };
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
  cfg.pocket = p.pocket;
  if (p.layout === 'original') return { ...cfg, face: { mode: 'original' }, ends: { mode: 'original' }, match: false };
  if (p.layout === 'sockets') {
    for (const pair of pairs) cfg[pair] = Object.fromEntries(socketKeys.map((key) => [key, p[keyFor(pair, key)]]));
    // The phone deck occupies the original 16.5 mm pair.
    if (p.phone && p.job === 'set') cfg.face.mode = 'original';
    cfg.receiver = p.receiver;
    cfg.match = p.match;
  }
  return cfg;
}

export function builtInPocket(p) {
  return p.rigPocket && p.pocketMount === 'built';
}

// The two bases are 60 and 44 mm wide. Keep the Pocket center 39 mm
// from its end. The opposite span needs 76 mm for the deck seats, the
// rounded accessory slots (28 to 35 mm) and the handle joint.
const halfWidths = 30 + 22;
export const pocketInset = 39;
const minGap = 4;
const oppositeInset = 76;
const mm = (value) => Number(value.toFixed(3));

const maxGap = (length) => mm(length - pocketInset - halfWidths - oppositeInset);

export function mountSpacing(p) {
  const half = p.barLength / 2;
  const custom = p.deck && p.rigPocket && Number.isFinite(p.mountGap) && p.mountGap !== 0;
  const gap = custom ? p.mountGap : mm(half - pocketInset - halfWidths);
  const distance = mm(halfWidths + gap);
  const inset = mm(pocketInset + distance);
  const deckX = custom ? (p.pocketSide === 'left' ? inset : p.barLength - inset) : half;
  return { gap, min: minGap, max: maxGap(p.barLength), distance, inset, deckX };
}

// Both the exporter and the controls use the same selection, including on
// older shared links that stored an individual part as the print job.
export function selectedRigParts(p) {
  return Object.keys(rigParts).filter(
    (key) => p[key] && (!grips.includes(key) || p.includeHandles) && !(key === 'rigPocket' && builtInPocket(p)),
  );
}

function normalize(parameters) {
  const p = { ...defaultParameters, ...parameters };
  delete p.comb;
  if (p.includeMount === false) p.deck = p.keeper = false;
  delete p.includeMount;
  if (p.layout !== 'rig') p.joint = p.layout;
  if (p.layout === 'rig') {
    if (Object.hasOwn(rigParts, p.job) || p.job === 'comb') {
      p.includeHandles = true;
      p.pocketMount = 'bolt';
      for (const id of Object.keys(rigParts)) p[id] = p.job === id;
      p.job = 'set';
    }
    if (builtInPocket(p)) p.bar = true;
    if (Number.isFinite(p.mountGap) && p.mountGap !== 0) {
      p.mountGap = Math.max(minGap, Math.min(maxGap(p.barLength), p.mountGap));
    }
    if (selectedRigParts(p).length < 2) p.view = 'plate';
  }
  return p;
}

// Both frame sizes expose the same mount choices. The 160 mm reference
// includes its cradle in the bar. The adjustable bar also accepts a bolt-on shoe.
function describe(p) {
  const fields = [];
  let section = 'Mounts';
  const add = (key, label, items, value = p[key]) =>
    fields.push({ key, label, value, options: choices(items), section });
  const toggle = (key, label, isDisabled = false, isNested = false, value = p[key]) =>
    fields.push({ key, label, value, isDisabled, isNested, section });
  const side = p.layout === 'side',
    sockets = p.layout === 'sockets',
    rig = p.layout === 'rig';
  const selected = rig ? selectedRigParts(p) : [];
  const part = (key, nested) =>
    toggle(
      key,
      rigParts[key],
      (selected.length === 1 && selected[0] === key) || (key === 'bar' && builtInPocket(p)),
      nested,
    );
  if (rig) {
    part('deck');
    part('rigPocket');
    if (p.rigPocket) {
      add('pocketMount', 'Attachment', { bolt: 'Bolt-on', built: 'Built-in' });
      if (p.bar) add('pocketSide', 'Holder side', { left: 'Left', right: 'Right' });
    }
  } else if (p.job === 'set' || p.job === 'midfoot') {
    toggle('phone', rigParts.deck);
    toggle('pocket', rigParts.rigPocket);
  }
  section = 'Frame';
  add('width', 'Bar type', { compact: 'Fixed · 160 mm', wide: 'Adjustable' }, rig ? 'wide' : 'compact');
  if (rig) {
    fields.push({ section, key: 'barLength', label: 'Length (mm)', min: 190, max: 320 });
    if (p.deck && p.rigPocket) {
      const { gap, min, max } = mountSpacing(p);
      toggle('autoGap', 'Auto gap', false, false, p.mountGap === 0);
      fields.push({ section, key: 'mountGap', label: 'Mount gap (mm)', min, max, value: gap });
    }
    part('bar');
    const active = grips.filter((id) => selected.includes(id));
    toggle(
      'includeHandles',
      'Handles',
      active.length > 0 && active.length === selected.length,
      false,
      active.length > 0,
    );
    if (active.length) for (const id of grips) part(id, true);
    part('keeper');
    section = 'Output';
    if (selected.length > 1)
      add('view', 'Inspect', { plate: 'Print plate', assembly: 'Assembly', exploded: 'Exploded assembly' });
    return fields;
  }
  const original = sockets || p.layout === 'original';
  add('arms', 'Arms', arms, original ? 'original' : p.layout);
  if (original) {
    toggle('customize', 'Customize fasteners', false, false, sockets);
    if (!sockets) {
      section = 'Output';
      add('job', 'Print plate', { midfoot: 'Midfoot', handle: 'Handle' });
      return fields;
    }
  }
  if (side) add('entry', 'Groove opening', { front: 'Front edge', rear: 'Rear edge' });
  section = 'Output';
  const deckUsesFace = sockets && p.phone && p.job === 'set';
  const samples = !sockets || (!deckUsesFace && p.faceMode !== 'original') || p.endsMode !== 'original';
  add(
    'job',
    'Print plate',
    Object.fromEntries(Object.entries(jobs).filter(([key]) => (key === 'gauge' ? side : key !== 'fit' || samples))),
  );
  const views = { plate: 'Print plate' };
  if (p.job !== 'gauge') {
    if (sockets) {
      Object.assign(views, { midfoot: 'Midfoot with hardware', handle: 'Handle with hardware' });
      if (!deckUsesFace && p.faceMode !== 'original') views.face = 'Face section';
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
    section = prefix === 'face' ? 'Face hardware' : prefix === 'ends' ? 'End hardware' : 'Fasteners';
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
          { section, key: 'af', label: 'Across flats (mm)', min: (metric[p.thread]?.diam ?? 3) + 1.6, max: 6.4 },
          { section, key: 'height', label: 'Thickness (mm)', min: 1, max: 3.2 },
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
    if (!deckUsesFace) hardware('face', 'Face pair · 16.5 mm');
    hardware('ends', 'End pairs · 9.2 mm');
  } else if (p.job !== 'gauge') hardware('', 'Arm lock');
  return [...fields.filter((f) => f.section !== 'Output'), ...fields.filter((f) => f.section === 'Output')];
}

function change(p, key, value) {
  const next = { ...p };
  if (key === 'width') {
    const wide = value === 'wide';
    if (wide === (p.layout === 'rig')) return p;
    if (wide) {
      next.deck = p.phone;
      next.rigPocket = p.pocket;
      if (!selectedRigParts(next).length) next.bar = true;
    } else {
      next.phone = p.deck;
      next.pocket = p.rigPocket;
    }
    next.layout = wide ? 'rig' : p.joint;
    next.job = 'set';
    next.view = 'plate';
  } else if (key === 'autoGap') {
    next.mountGap = value ? 0 : mountSpacing(p).gap;
  } else if (key === 'arms') {
    if (value === 'original' && p.layout === 'sockets') return p;
    next.layout = value;
  } else if (key === 'customize') {
    next.layout = value ? 'sockets' : 'original';
  } else {
    next[key] = value;
    if (builtInPocket(next)) next.bar = true;
    if (key === 'includeHandles' && value && !next.leftGrip && !next.rightGrip) next.leftGrip = next.rightGrip = true;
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
  if (!Object.hasOwn(arms, p.joint) && p.joint !== 'sockets') throw Error('Unknown ScanRuler joint.');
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
    if (builtInPocket(p) && selected.length === 1) return 'H2S · Bar with Pocket holder';
    return 'H2S · ' + (selected.length === 1 ? rigParts[selected[0]] : 'Rig · ' + selected.length + ' parts');
  }
  if (p.layout === 'original' && p.job === 'midfoot' && (p.phone || !p.pocket)) return 'P1S · Midfoot';
  if (p.layout === 'original') return 'P1S · Original ' + (p.job === 'handle' ? 'Handle' : 'Midfoot');
  return 'P1S · ' + (p.job === 'gauge' ? jobs.gauge : (layouts[p.layout] ?? 'Mounting pairs') + ' · ' + jobs[p.job]);
}
