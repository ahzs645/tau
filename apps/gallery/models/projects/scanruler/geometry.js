import { flatBar } from './mounts.js';
import { spec } from './library.js';
import { readStock } from './stock.js';
const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1],
  neg = (a) => a.map((v) => -v);
const axisX = [Y, Z, X],
  axisY = [Z, X, Y];
export function createEngine(module, data) {
  const M = module.Manifold,
    stock = {},
    pool = [];
  const own = (s) => {
    pool.push(s);
    return s;
  };
  function blank(name) {
    if (!stock[name]) {
      const mesh = readStock(data[name], false, name === 'Midfoot' ? false : true);
      if (name === 'Midfoot')
        for (let i = 2; i < mesh.vertProperties.length; i += 3) {
          const z = mesh.vertProperties[i];
          if (Math.abs(z) < 0.00002) mesh.vertProperties[i] = 0;
          if (Math.abs(z - 32) < 0.00002) mesh.vertProperties[i] = 32;
        }
      if (name === 'Handle') {
        // Remove float roundoff at the two nominally flat side faces.
        for (let i = 0; i < mesh.vertProperties.length; i += 3) {
          const x = mesh.vertProperties[i];
          if (Math.abs(x) < 0.00002) mesh.vertProperties[i] = 0;
          if (Math.abs(x - 27) < 0.00002) mesh.vertProperties[i] = 27;
        }
      }
      stock[name] = new M(new module.Mesh(mesh));
    }
    return stock[name];
  }
  function closedEnds() {
    if (!stock.closed) stock.closed = new M(new module.Mesh(readStock(data.Midfoot, false, true)));
    return stock.closed;
  }
  const translate = (s, v) => own(s.translate(v));
  const orient = (s, axes, at) => own(s.transform([...axes.flatMap((v) => [...v, 0]), ...at, 1]));
  const box = (x, y, z, a, b, c) => translate(own(M.cube([a, b, c])), [x, y, z]);
  const prism = (p, l, h) => translate(own(M.extrude([p], h - l)), [0, 0, l]);
  const cyl = (d, l, h) => translate(own(M.cylinder(h - l, d / 2, d / 2, 64)), [0, 0, l]);
  const cut = (s, ...tools) => own(M.difference([s, ...tools]));
  const fuse = (...shapes) => own(M.union(shapes));
  const clip = (s, b) => own(s.intersect(b));
  const mesh = (s) => {
    if (s.status() !== 'NoError' || s.volume() <= 0 || s.isEmpty()) throw Error('Invalid part: ' + s.status());
    const { vertProperties: pos, triVerts: idx } = s.getMesh();
    return { pos, idx, volume: s.volume() };
  };
  function poly(af, sides) {
    const t = af / 2,
      h = af / Math.sqrt(3);
    return sides === 4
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
        ];
  }
  // Access is from negative local v. Keep parallel anti-rotation flats all the
  // way to the edge. Locate the tip against a shaped stop with 0.05 mm relief.
  function channel(d, reach, lo) {
    const t = d.cutAF / 2,
      a = d.af / Math.sqrt(3) + 0.05;
    const stop =
      d.sides === 4
        ? [
            [t, d.af / 2 + 0.05],
            [-t, d.af / 2 + 0.05],
          ]
        : [
            [t, a - t / Math.sqrt(3)],
            [0, a],
            [-t, a - t / Math.sqrt(3)],
          ];
    return prism([[-t, -reach], [t, -reach], ...stop], lo, lo + d.cutH);
  }
  const hardware = (d, start) =>
    cut(
      d.heat ? cyl(d.bore - 0.03, start, start + d.length) : prism(poly(d.af, d.sides), start, start + d.height),
      cyl(d.diam - 0.4, start - 0.2, start + 8),
    );
  function bolt(d, seat, sign) {
    const lo = sign > 0 ? seat : seat - d.bolt,
      hi = lo + d.bolt;
    const shaft = cyl(d.diam, lo - (sign > 0 ? 0.02 : 0), hi + (sign < 0 ? 0.02 : 0));
    const head = sign > 0 ? cyl(d.head, seat - d.diam, seat) : cyl(d.head, seat, seat + d.diam);
    const hex = prism(
      poly({ 2: 1.5, 2.5: 2, 3: 2.5 }[d.diam], 6),
      sign > 0 ? seat - d.diam - 0.1 : seat + d.diam * 0.45,
      sign > 0 ? seat - 0.45 * d.diam : seat + d.diam + 0.1,
    );
    return { shaft, solid: cut(fuse(shaft, head), hex) };
  }
  function handles(d) {
    const centreTools = [],
      arms = [],
      metal = [],
      checks = [];
    // Local X points into the Midfoot, local Z is the direction of travel.
    // The tongue grows continuously from the side wall of each Handle.
    const tongue = (g, tool) => {
      const neck = 2.8 + g,
        tip = 3.8 + g,
        deep = 3.2 + (tool ? g : 0);
      return prism(
        [
          [-0.85, -neck],
          [0, -neck],
          [3.2, -tip],
          [deep + 0.01, -tip],
          [deep + 0.01, tip],
          [3.2, tip],
          [0, neck],
          [-0.85, neck],
        ],
        tool ? -13 : -9.15,
        9.15,
      );
    };
    const male = tongue(0, false),
      female = tongue(d.slide, true);
    const gapDepth = 3.21 + d.slide;
    const endCuts = [female],
      armCuts = [],
      bolts = [],
      nutParts = [];
    for (const side of [-1, 1]) {
      const byAxis = (s) => orient(s, side < 0 ? axisX : [neg(Y), neg(Z), X], [0, 0, side * 4.6]);
      const nutX = d.heat ? gapDepth : 5.05;
      endCuts.push(byAxis(cyl(d.pass, -1, 10.5)));
      endCuts.push(byAxis(d.heat ? cyl(d.bore, gapDepth - 0.15, gapDepth + d.depth) : channel(d, 8, nutX)));
      armCuts.push(byAxis(cyl(d.pass, -5, 4.5)), byAxis(cyl(d.access, -29, -22)));
      const b = bolt(d, -3.51, 1),
        nut = byAxis(hardware(d, nutX + (d.heat ? 0 : 0.1)));
      nutParts.push(nut);
      bolts.push({ solid: byAxis(b.solid), shaft: byAxis(b.shaft) });
    }
    const b = translate(blank('Handle'), [-27, -5, -31]);
    const mirrored = orient(translate(blank('Handle'), [0, -5, -31]), [neg(X), Y, Z], [0, 0, 0]);
    const shape = (s) => own(cut(fuse(s, male), ...armCuts).simplify(0.00006));
    for (let i = 0; i < 2; i++) {
      const world = (s) => orient(s, i ? [neg(X), Y, Z] : [X, Y, Z], [160 * i, 5, 16]);
      const arm = world(shape(i ? mirrored : b));
      arms.push(arm);
      centreTools.push(...endCuts.map(world));
      for (const [j, n] of nutParts.entries()) {
        const screw = world(bolts[j].solid),
          nut = world(n);
        metal.push(
          { obj: screw, kind: 'screw', side: i, move: [i ? 36 : -36, 0, 0] },
          { obj: nut, kind: 'metal', side: i, move: [0, 0, 0] },
        );
        checks.push({
          i,
          nut,
          screw,
          shaft: world(bolts[j].shaft),
          nutMove: d.heat ? [i ? 1 : -1, 0, 0] : [0, 0, j ? 1 : -1],
          screwMove: [i ? 1 : -1, 0, 0],
        });
      }
    }
    const middle = cut(closedEnds(), ...centreTools);
    // Matching test blocks repeat the loaded wall and blind socket at full scale.
    const sampleArm = shape(box(-3.5, -5, -10.5, 3.5, 10, 21));
    const sampleMiddle = cut(box(0, -5, -10.5, 12, 10, 21), ...endCuts);
    return {
      arms,
      middle,
      metal,
      checks,
      motion: [0, 0, -27],
      sampleArm,
      sampleMiddle,
      close: [
        { obj: sampleMiddle, kind: 'body' },
        { obj: sampleArm, kind: 'arm' },
        ...nutParts.map((obj) => ({ obj, kind: 'metal' })),
        ...bolts.map((b) => ({ obj: b.solid, kind: 'screw' })),
      ],
      section: box(-10, -8, -4.6, 28, 16, 17),
    };
  }
  function split(d) {
    // Reinstate material only where the original longitudinal and transverse
    // ventilation slots would open into the joints. Keep the raised bracket.
    const stock = blank('Midfoot');
    const seam = [34, 136],
      pad = (a, b) => [box(a, 0, 2, b - a, 10, 28), box(a, 1, 0, b - a, 8, 32)];
    const full = fuse(stock, ...pad(26.5, 46.8), ...pad(126, 141.5));
    const arms = [],
      centreTools = [],
      metal = [],
      checks = [];
    const axis = (s) => orient(s, [neg(X), Z, Y], [4.8, 0, 0]);
    const floor = d.floor;
    function jaw(g, tool) {
      const a = 4.8 + g,
        b = 7.8 + g,
        x = 9.5 + g;
      const profile = [
        [-0.85, -a],
        [0, -a],
        [9.5, -b],
        [x + 0.01, -b],
        [x + 0.01, b],
        [9.5, b],
        [0, a],
        [-0.85, a],
      ];
      return orient(prism(profile, floor, tool ? 12 : 10), [X, neg(Z), Y], [0, 0, 0]);
    }
    const male = jaw(0, false),
      socket = jaw(d.slide, true);
    const pass = axis(cyl(d.pass, -1, 11));
    const b = bolt(d, d.heat ? 0 : 10, d.heat ? 1 : -1);
    const screw = axis(b.solid),
      shaft = axis(b.shaft);
    const nut = axis(hardware(d, d.heat ? 10 - d.length : 1.3));
    const femaleCuts = [socket, pass],
      maleCuts = [pass];
    if (d.heat) maleCuts.push(axis(cyl(d.bore, 10 - d.depth, 11)));
    else femaleCuts.push(axis(channel(d, 18, 1.2)));
    for (let i = 0; i < 2; i++) {
      const world = (s) => orient(s, i ? [neg(X), Y, Z] : [X, Y, Z], [seam[i], 0, 16]);
      const stub = clip(full, i ? box(136 + d.slide, -2, -2, 30, 14, 36) : box(-1, -2, -2, 35 - d.slide, 14, 36));
      const arm = cut(fuse(stub, world(male)), ...maleCuts.map(world));
      arms.push(arm);
      centreTools.push(...femaleCuts.map(world));
      const nutObj = world(nut),
        screwObj = world(screw);
      metal.push(
        { obj: screwObj, kind: 'screw', side: i, move: [0, d.heat ? -18 : 18, 0] },
        { obj: nutObj, kind: 'metal', side: i, move: [0, d.heat ? 20 : 0, 0] },
      );
      checks.push({
        i,
        nut: nutObj,
        screw: screwObj,
        shaft: world(shaft),
        nutMove: d.heat ? [0, 1, 0] : [0, 0, -1],
        screwMove: [0, d.heat ? -1 : 1, 0],
      });
    }
    const middle = own(cut(clip(full, box(34, -1, -1, 102, 52, 34)), ...centreTools).simplify(0.00008));
    const sampleArm = cut(fuse(box(-8, 0, -16, 8 - d.slide, 10, 32), male), ...maleCuts);
    const sampleMiddle = cut(box(0, 0, -16, 14, 10, 32), ...femaleCuts);
    return {
      arms,
      middle,
      metal,
      checks,
      motion: [0, 20, 0],
      sampleArm,
      sampleMiddle,
      close: [
        { obj: sampleMiddle, kind: 'body' },
        { obj: sampleArm, kind: 'arm' },
        { obj: nut, kind: 'metal' },
        { obj: screw, kind: 'screw' },
      ],
      section: box(-10, -4, 0, 28, 22, 18),
    };
  }
  // X points into the middle at the seam, +Z toward the chosen open edge.
  // With an integral tongue overhanging the seam, the screws are accessible
  // through the upper socket lip, even with both end arms fully seated.
  const run = 12.65;
  function rail(g, negative) {
    const a = 3 - g,
      b = 1.6 - g,
      tip = 10.2 + g;
    const p = [
      [-0.85, a],
      [0, a],
      [2.6, b],
      [tip, b],
      [tip, 10 - b],
      [2.6, 10 - b],
      [0, 10 - a],
      [-0.85, 10 - a],
    ];
    return prism(p, -run, negative ? 18 : 16);
  }
  function slipGauges() {
    // Plain 4 mm slices of the same section as the rail, away from its screw.
    const out = {};
    for (const [i, g] of [0.15, 0.2, 0.25].entries()) {
      const mark = (x) =>
        Array.from({ length: i + 1 }, (_, j) => translate(cyl(1.6, -1, 5), [x, 5 + (j - i / 2) * 2.55, 0]));
      const male = cut(fuse(box(-8, 0, 0, 8 - g, 10, 4), clip(rail(0, false), box(-2, -1, 0, 16, 12, 4))), ...mark(-5));
      const female = cut(box(0, 0, 0, 15, 10, 4), rail(g, true), ...mark(12.75));
      if (Math.abs(clip(male, female).volume()) > 1e-6) throw Error('Gauge overlap');
      const tag = '-' + (i + 1) + '-gap-' + g.toFixed(2);
      out['Arm' + tag] = { ...mesh(male), bed: 1, at: [105, 143 - 20 * i] };
      out['Middle' + tag] = { ...mesh(female), bed: 1, at: [135, 143 - 20 * i] };
    }
    return out;
  }
  function sideEntry(d) {
    const seam = [34, 137],
      edge = d.edge,
      boltX = 5.35;
    const pad = (a, b) => [box(a, 0, 2, b - a, 10, 28), box(a, 1, 0, b - a, 8, 32)];
    // Bring the right landing into the rounded end with a short bevel.
    const landing = orient(
      prism(
        [
          [125.85, 0],
          [138, 0],
          [140, 1],
          [140, 31],
          [138, 32],
          [125.85, 32],
        ],
        1,
        9,
      ),
      [X, Z, Y],
      [0, 0, 0],
    );
    const full = fuse(blank('Midfoot'), ...pad(26.5, 46.8), box(126, 0, 2, 14, 10, 28), landing);
    const arms = [],
      centreTools = [],
      metal = [],
      checks = [];
    // A 4 mm neck flares over the first 2.6 mm. The land behind the
    // flare gives the metal seat 6.8 mm of constant thickness.
    const axis = (s) => orient(s, [neg(X), Z, Y], [boltX, 0, 0]);
    const pass = axis(cyl(d.pass, -1, 11)),
      seat = 5 - d.cutH / 2;
    // Load a nut from the leading end before sliding in. The shoulder
    // closing the far end of the socket also closes the nut slot.
    const pocket = d.heat ? cyl(d.bore, 1.4, d.depth === 6.8 ? 8.6 : 1.6 + d.depth) : channel(d, run + 1, seat);
    const tongue = cut(rail(0, false), pass, axis(pocket));
    const slot = rail(d.slide, true);
    const b = bolt(d, 10, -1),
      screw = axis(b.solid),
      shaft = axis(b.shaft);
    const nut = axis(hardware(d, d.heat ? 1.6 : seat + 0.1));
    for (let i = 0; i < 2; i++) {
      const world = (s) => orient(s, [i ? neg(X) : X, Y, edge < 0 ? neg(Z) : Z], [seam[i], 0, 16]);
      const stub = clip(
        full,
        i ? box(seam[i] + d.slide, -1, -1, 26, 12, 34) : box(-1, -1, -1, seam[i] + 1 - d.slide, 12, 34),
      );
      arms.push(own(fuse(stub, world(tongue)).simplify(0.00006)));
      centreTools.push(world(slot), world(pass));
      const nutObj = world(nut),
        screwObj = world(screw);
      metal.push(
        { obj: screwObj, kind: 'screw', side: i, move: [0, 17, 0] },
        { obj: nutObj, kind: 'metal', side: i, move: [0, 0, edge * 39] },
      );
      checks.push({
        i,
        nut: nutObj,
        screw: screwObj,
        shaft: world(shaft),
        nutMove: d.heat ? [0, -1, 0] : [0, 0, -edge],
        screwMove: [0, 1, 0],
      });
    }
    const middle = own(
      cut(clip(full, box(seam[0], -1, -1, seam[1] - seam[0], 52, 34)), ...centreTools).simplify(0.00008),
    );
    const sampleArm = fuse(box(-8, 0, -16, 8 - d.slide, 10, 32), tongue);
    const sampleMiddle = cut(box(0, 0, -16, 15, 10, 32), slot, pass);
    // Test blocks are always in the local frame, open edge on +Z.
    return {
      arms,
      middle,
      metal,
      checks,
      motion: [0, 0, edge * 39],
      sampleMotion: [0, 0, 39],
      sampleArm,
      sampleMiddle,
      close: [
        { obj: sampleMiddle, kind: 'body' },
        { obj: sampleArm, kind: 'arm' },
        { obj: nut, kind: 'metal' },
        { obj: screw, kind: 'screw' },
      ],
      section: box(-10, -4, -18, 28, 22, 18),
    };
  }
  function verify(g, d) {
    const clash = (a, b, msg) => {
      const overlap = Math.abs(clip(a, b).volume());
      if (overlap > 1e-5) throw Error(msg + ' interference ' + overlap + ' mm3');
    };
    const shift = (o, axis, r) =>
      translate(
        o,
        axis.map((v) => v * r),
      );
    for (const [i, arm] of g.arms.entries()) {
      for (const t of [0, 0.01, 0.09, 0.25, 0.5, 0.82, 1])
        clash(g.middle, shift(arm, g.motion, t), 'Arm ' + i + ' at ' + t);
    }
    for (const { i, nut, screw, shaft, nutMove, screwMove } of g.checks) {
      const arm = g.arms[i],
        nutHost = d.side || (d.split && d.heat) ? arm : g.middle;
      clash(nut, arm, 'Seated hardware vs arm');
      clash(nut, g.middle, 'Seated hardware vs middle');
      for (const k of [0, 0.1, 1, 3, 6, 9, 12, 16, 24, 29, 36]) {
        const moving = shift(screw, screwMove, k);
        clash(moving, g.middle, 'Screw vs middle at ' + k);
        clash(moving, arm, 'Screw vs arm at ' + k);
        clash(shift(nut, nutMove, k), nutHost, 'Nut or pilot vs seat at ' + k);
      }
      if (d.side) {
        // Both the nut and the insert ride in the moving arm. The bolt
        // must be fully removable before the rail can move across the joint.
        const pulled = shift(screw, screwMove, 17);
        for (const t of [0, 0.02, 0.1, 0.25, 0.5, 0.75, 0.94, 1]) {
          clash(shift(nut, g.motion, t), g.middle, 'Loaded rail vs socket at ' + t);
          clash(shift(arm, g.motion, t), pulled, 'Retracted screw vs moving rail');
        }
        const driver = translate(orient(cyl(d.head + 0.2, 10.05, 80), axisY, [0, 0, 0]), [i ? 131.65 : 39.35, 0, 16]);
        clash(driver, g.middle, 'Driver access');
        clash(driver, arm, 'Driver access on arm');
        const overrun = shift(arm, g.motion, -0.5 / 39);
        if (clip(g.middle, overrun).volume() < 5) throw Error('Missing rail stop');
        for (const sign of [-1, 1]) {
          const offset = shift(arm, g.motion, (sign * 1.2) / 39);
          if (clip(shaft, offset).volume() < 0.25) throw Error('Screw does not lock the rail');
        }
      }
      if (clip(nut, shaft).volume() < 0.25) throw Error('Bolt misses hardware');
    }
    for (const t of [0, 0.05, 0.5, 1])
      clash(g.sampleMiddle, shift(g.sampleArm, g.sampleMotion || g.motion, t), 'Fit test');
  }
  function generate(c, check = false) {
    try {
      const d = spec(c),
        g = d.side ? sideEntry(d) : d.split ? split(d) : handles(d);
      if (!c.pocket) g.middle = flatBar(g.middle, own);
      if (check) verify(g, d);
      const parts = {
        Middle: mesh(g.middle),
        'Left-arm': mesh(g.arms[0]),
        'Right-arm': mesh(g.arms[1]),
        'Arm-sample': mesh(g.sampleArm),
        'Middle-sample': mesh(g.sampleMiddle),
      };
      if (d.side) {
        // Print grooves opening upward and tongues flush on the bed, avoiding
        // a suspended first layer of the tongue. Samples are in local +Z.
        parts.Middle.bed = d.edge;
        parts['Left-arm'].bed = parts['Right-arm'].bed = -d.edge;
        parts['Arm-sample'].bed = -1;
        parts['Middle-sample'].bed = 1;
      }
      const visual = g.metal.map(({ obj, ...rest }) => ({ ...rest, ...mesh(obj) }));
      const detail = g.close.map(({ obj, kind }) => ({ kind, ...mesh(obj) }));
      const section = g.close.map(({ obj, kind }) => ({ kind, ...mesh(clip(obj, g.section)) }));
      return { parts, visual, detail, section, motion: g.motion, gauges: d.side ? slipGauges() : null };
    } finally {
      while (pool.length) pool.pop().delete();
    }
  }
  return { generate };
}
