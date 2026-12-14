import { flatBar } from './mounts.js';
import { spec } from './socket-library.js';
import { readStock } from './stock.js';

// Local u across the fastener pair, v along the pair, w into the plastic.
// These bases are right-handed. Each origin is the centre of the mounting face.
const z = [0, 0, 1],
  x = [1, 0, 0],
  y = [0, 1, 0],
  neg = (a) => a.map((q) => -q);
export const frames = {
  top: { at: [55, 10, 16], axes: [x, z, neg(y)] },
  bottom: { at: [55, 0, 16], axes: [neg(x), z, y] },
  handle: { at: [13.5, 115, 36.5], axes: [neg(x), neg(z), neg(y)] },
  left: { at: [0, 5, 16], axes: [y, z, x] },
  right: { at: [160, 5, 16], axes: [neg(y), z, neg(x)] },
};
export const pitch = (key) => (key === 'ends' ? 9.2 : 16.5);
export const track = (key, receiver) =>
  key === 'ends'
    ? { mouth: 5.35, base: 7.65, start: -9.35, stop: 9.15, edge: 10.5 }
    : {
        mouth: 12.2,
        base: 15.4,
        start: receiver === 'handle' ? -22 : -15,
        stop: 14,
        edge: receiver === 'handle' ? 42 : 16,
      };
export const plateDepth = (cfg, handle) => (cfg.mode === 'slot' && handle ? 1.4 : 2);
export function createEngine(module, data) {
  const M = module.Manifold,
    cache = {},
    pool = [];
  function save(s) {
    pool.push(s);
    return s;
  }
  const cylinder = (diam, w0, w1, u = 0, v = 0, n = 72) =>
    save(save(M.cylinder(w1 - w0, diam / 2, diam / 2, n)).translate([u, v, w0]));
  const box = (u, v, w, a, b, c) => save(save(M.cube([a, b, c])).translate([u, v, w]));
  const prism = (p, w0, w1) => save(save(M.extrude([p], w1 - w0)).translate([0, 0, w0]));
  const put = (m, { axes, at }) => save(m.transform([...axes.flatMap((a) => [...a, 0]), ...at, 1]));
  const remove = (m, cuts) => (cuts.length ? save(M.difference([m, ...cuts])) : m);
  function stock(name, face, ends) {
    const id = name + face + ends;
    if (!cache[id]) {
      const obj = new M(new module.Mesh(readStock(data[name], face, ends)));
      if (obj.status() !== 'NoError') throw Error('Source mesh: ' + obj.status());
      cache[id] = obj;
    }
    return cache[id];
  }
  function output(s) {
    const status = s.status();
    if (status !== 'NoError' || s.isEmpty() || s.volume() <= 0) throw Error('Invalid solid: ' + status);
    const mesh = s.getMesh();
    return { pos: mesh.vertProperties, idx: mesh.triVerts, volume: s.volume() };
  }
  function nut(a, sides, v, flatEnd = false) {
    const t = a / 2,
      h = a / Math.sqrt(3);
    return (
      sides === 4
        ? [
            [-t, -t],
            [t, -t],
            [t, t],
            [-t, t],
          ]
        : [
            [0, -h],
            [t, -h / 2],
            [t, h / 2],
            [0, h],
            [-t, h / 2],
            [-t, -h / 2],
          ]
    ).map(([p, q]) => (flatEnd ? [q, v - p] : [p, q + v]));
  }
  function channel(d, v, edge, w0) {
    // A straight passage between parallel flats, ending in a shaped seat.
    const t = d.cutAF / 2,
      h = d.cutAF / Math.sqrt(3);
    const nose =
      d.sides === 4
        ? [
            [t, d.af / 2 + 0.05],
            [-t, d.af / 2 + 0.05],
          ]
        : [
            [t, h / 2 - (d.cutAF - d.af) / Math.sqrt(3) + 0.05],
            [0, d.af / Math.sqrt(3) + 0.05],
            [-t, h / 2 - (d.cutAF - d.af) / Math.sqrt(3) + 0.05],
          ];
    const points = [[-t, -edge - 2], [t, -edge - 2], ...nose.map(([a, b]) => [a, b - Math.abs(v)])];
    return prism(v < 0 ? points : points.map(([a, b]) => [-a, -b]), w0, w0 + d.cutH);
  }
  // A trapezoidal neck flares out into a straight section so a square or
  // hex nut retains a full rim even in the narrow 10 mm end pads.
  function rail(tr, g, tool = false) {
    const a = tr.mouth / 2 + g,
      b = tr.base / 2 + g;
    const lo = tool ? -1 : 0.14,
      hi = tool ? 4.6 + g : 4.6;
    const v0 = tool ? -tr.edge - 2 : tr.start;
    const profile = [
      [-a, lo],
      [a, lo],
      [a, 0.36],
      [b, 1.86],
      [b, hi],
      [-b, hi],
      [-b, 1.86],
      [-a, 0.36],
    ];
    // u,w on the sketch plane. Its normal is -v.
    return put(prism(profile, 0, tr.stop - v0), { axes: [x, z, neg(y)], at: [0, tr.stop, 0] });
  }
  function makeLocal(key, cfg, receiver) {
    const end = key === 'ends',
      handle = !end && receiver === 'handle';
    const d = spec(cfg),
      tr = track(key, receiver),
      half = pitch(key) / 2;
    const depth = handle ? 8 : 10,
      offset = plateDepth(cfg, handle);
    const cuts = [],
      nuts = [],
      through = [],
      carrierCuts = [],
      add = [];
    let carrier = null;
    if (handle && (cfg.mode === 'dove' || cfg.mode === 'heat')) {
      // Interior reinforcement only. The original 5 mm face stays flush.
      add.push(box(-8.5, -13.7, 4.4, 17, 27.4, 3.6));
      cuts.push(cylinder(8.04, 4.2, 9));
    }
    for (const v of [-half, half]) {
      if (cfg.mode === 'heat') {
        cuts.push(cylinder(d.bore, -1, d.depth, 0, v));
        // Simplified brass silhouette for preview only, no modelled threads.
        const brass = remove(cylinder(d.bore - 0.03, 0, d.length, 0, v), [
          cylinder(d.diam - 0.35, -1, d.length + 1, 0, v),
        ]);
        nuts.push(brass);
        if (!end) cuts.push(cylinder(d.pass, d.depth - 0.25, depth + 1, 0, v));
      } else if (cfg.mode !== 'original') {
        const hole = cylinder(d.pass, -1, end ? 9 : depth + 1, 0, v);
        through.push(hole);
        if (cfg.mode === 'slot') cuts.push(channel(d, v, tr.edge, offset));
        // Turn the face nut so its flat faces the centre bore. This keeps
        // at least 1.1 mm of web even at the largest M3 clearance.
        const flatEnd = cfg.mode === 'dove' && !end;
        if (cfg.mode === 'dove') carrierCuts.push(prism(nut(d.cutAF, d.sides, v, flatEnd), 4.6 - d.cutH, 5.4));
        const w0 = cfg.mode === 'slot' ? offset + 0.1 : 4.6 - d.cutH + 0.1;
        const metal = remove(prism(nut(d.af, d.sides, v, flatEnd), w0, w0 + d.height), [
          cylinder(d.diam - 0.35, w0 - 0.1, w0 + d.height + 0.1, 0, v),
        ]);
        nuts.push(metal);
      }
    }
    if (cfg.mode === 'dove') {
      const groove = rail(tr, cfg.slide, true);
      cuts.push(groove);
      if (!end) carrierCuts.push(cylinder(8.4, -1, 6));
      carrier = remove(rail(tr, 0), [...carrierCuts, ...through]);
    }
    return { cuts: [...cuts, ...through], add, carrier, nuts, tr };
  }
  function generate(cfg, verify = false) {
    try {
      const parts = {},
        visual = [],
        tests = [],
        sections = {};
      const useFace = cfg.face.mode !== 'original',
        useEnds = cfg.ends.mode !== 'original';
      const base = {
        Midfoot: stock('Midfoot', useFace, useEnds),
        Handle: stock('Handle', useFace, useEnds && cfg.match),
      };
      if (!cfg.pocket) base.Midfoot = flatBar(base.Midfoot, save);
      const tools = { Midfoot: [], Handle: [] },
        adds = { Midfoot: [], Handle: [] };
      for (const key of ['face', 'ends']) {
        const opt = cfg[key],
          end = key === 'ends';
        if (opt.mode === 'original') continue;
        const onHandle = !end && cfg.receiver === 'handle';
        const name = onHandle ? 'Handle' : 'Midfoot',
          other = onHandle ? 'Midfoot' : 'Handle';
        const d = spec(opt),
          group = makeLocal(key, opt, cfg.receiver);
        const targets = end ? ['left', 'right'] : [cfg.receiver];
        const passAt = onHandle ? 'top' : 'handle';
        const half = pitch(key) / 2;
        if (!end) {
          for (const v of [-half, half]) tools[other].push(put(cylinder(d.pass, -1, 11, 0, v), frames[passAt]));
        } else if (cfg.match) {
          for (const v of [-half, half])
            tools.Handle.push(put(cylinder(d.pass, -1, 28, 0, v), { axes: [y, z, x], at: [0, 5, 31] }));
        }
        if (group.carrier) parts[end ? 'End-carrier' : 'Face-carrier'] = output(group.carrier);
        for (const target of targets) {
          const f = frames[target];
          tools[name].push(...group.cuts.map((o) => put(o, f)));
          adds[name].push(...group.add.map((o) => put(o, f)));
          const hw = group.nuts.map((o) => put(o, f));
          const slider = group.carrier ? put(group.carrier, f) : null;
          if (verify) tests.push({ name, hw, slider, f, opt, end, group });
          const show = (s, kind, motion) => visual.push({ name, kind, key, target, motion, ...output(s) });
          const along = (i, dist) => f.axes[i].map((t) => t * dist);
          const distance = group.tr.stop + group.tr.edge + 3;
          if (slider) show(slider, 'carrier', along(1, -distance));
          hw.forEach((s, i) =>
            show(
              s,
              'metal',
              slider
                ? along(1, -distance)
                : opt.mode === 'heat'
                  ? along(2, -10)
                  : along(1, (i ? 1 : -1) * (group.tr.edge - half + 6)),
            ),
          );
        }
        // Coupon reproduces the selected mounting pattern and seat geometry.
        // For the long Handle heel keep the actual track length and 1.4 mm lip.
        const tr = group.tr;
        const v0 = onHandle ? -27 : -tr.edge,
          v1 = onHandle ? 36.5 : tr.edge;
        const width = end ? 10 : 22;
        let blank = box(-width / 2, v0, 0, width, v1 - v0, onHandle ? (opt.mode === 'slot' ? 5 : 8) : 10);
        const cuts = group.cuts.slice();
        if (!end) cuts.push(cylinder(8, -1, 11));
        const sample = remove(blank, cuts);
        parts[end ? 'End-sample' : 'Face-sample'] = output(sample);
        // An actual solid section through the fastener axes, for the viewer.
        const clip = box(0, v0 - 1, -1, width, v1 - v0 + 2, 13);
        const section = (s, kind) => ({ kind, ...output(save(s.intersect(clip))) });
        sections[key] = [section(sample, 'body'), ...group.nuts.map((s) => section(s, 'metal'))];
        if (group.carrier) sections[key].push(section(group.carrier, 'carrier'));
      }
      for (const name of ['Midfoot', 'Handle']) {
        const solid = adds[name].length ? save(M.union([base[name], ...adds[name]])) : base[name];
        base[name] = remove(solid, tools[name]);
        // Remove slivers below 0.00005 mm before placing the rim 110 mm
        // above the bed, where binary STL Float32 precision is lower.
        parts[name] = output(
          name === 'Handle' && useEnds && cfg.match ? save(base[name].simplify(0.00005)) : base[name],
        );
      }
      if (verify)
        for (const { name, hw, slider, f, opt, end, group } of tests) {
          const host = base[name];
          const check = (a, b, msg) => {
            const v = save(a.intersect(b)).volume();
            if (Math.abs(v) > 1e-5) throw Error(msg + ' collision ' + v + ' mm3');
          };
          const move = (s, i, r) => save(s.translate(f.axes[i].map((q) => q * r)));
          if (slider) check(host, slider, name + ' fitted rail');
          if (!end) {
            const center = put(cylinder(7.95, -1, 11), f);
            check(host, center, 'centre passage');
            if (slider) check(slider, center, 'carrier passage');
          }
          for (let i = 0; i < 2; i++) {
            const metal = hw[i];
            check(host, metal, name + ' seat');
            if (slider) check(slider, metal, name + ' pocket');
            for (const amount of [0.25, 1.8, 4, 9, 16, 28, 44]) {
              const axis = opt.mode === 'heat' ? 2 : 1;
              const delta = amount * (slider || opt.mode === 'heat' || !i ? -1 : 1);
              if (slider && i === 0) check(host, move(slider, axis, delta), name + ' track');
              check(host, move(metal, axis, delta), name + ' entry');
            }
            const v = ((i ? 1 : -1) * pitch(end ? 'ends' : 'face')) / 2;
            const shaft = put(cylinder(spec(opt).diam, -1, opt.mode === 'heat' ? spec(opt).depth - 0.1 : 8.5, 0, v), f);
            check(host, shaft, 'screw');
            if (!end || cfg.match) {
              const opposite = end
                ? { axes: [y, z, x], at: [0, 5, 31] }
                : frames[name === 'Midfoot' ? 'handle' : 'top'];
              const other = base[name === 'Midfoot' ? 'Handle' : 'Midfoot'];
              check(
                other,
                put(cylinder(spec(opt).diam, -1, end ? 28 : 11, 0, v), opposite),
                'opposite screw clearance',
              );
            }
            if (slider) check(slider, shaft, 'screw through carrier');
          }
        }
      return { parts, visual, sections };
    } finally {
      while (pool.length) pool.pop().delete();
    }
  }
  return { generate };
}
