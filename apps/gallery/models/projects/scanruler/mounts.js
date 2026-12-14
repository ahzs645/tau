import { pocketInset } from './parameters.js';
import { readStock } from './stock.js';

// The original Midfoot is Y-up. Its flat mounting face is at Y=10.
// Keep the base (including its original through-hole) when omitting the cage.
export function flatBar(solid, own) {
  return own(own(solid.trimByPlane([0, -1, 0], -10)).simplify(0.00005));
}

// Build the mounts and adjustable bar in print orientation. Only triangle
// arrays survive a build, so changing switches never retains WASM solids.
export function createMounts(module, midfoot) {
  const M = module.Manifold;
  const pool = [];
  const own = (s) => {
    pool.push(s);
    return s;
  };
  const move = (s, x, y, z) => own(s.translate([x, y, z]));
  const box = (x, y, z, w, d, h) => move(own(M.cube([w, d, h])), x, y, z);
  const cylinder = (x, y, low, high, diameter, sides = 64) =>
    move(own(M.cylinder(high - low, diameter / 2, diameter / 2, sides)), x, y, low);
  const hex = (x, y, low, high, flats) => cylinder(x, y, low, high, (2 * flats) / Math.sqrt(3), 6);
  const blank = (height) => own(M.hull([3, 41].flatMap((x) => [3, 29].map((y) => cylinder(x, y, 0, height, 6, 32)))));
  const cache = {};
  function build(id, generate) {
    if (!cache[id]) {
      try {
        const shape = own(generate().simplify(0.00005));
        if (shape.status() !== 'NoError' || shape.isEmpty() || shape.volume() <= 0) throw Error('Invalid mount: ' + id);
        const { vertProperties: pos, triVerts: idx } = shape.getMesh();
        cache[id] = { pos, idx, kind: 'arm' };
      } finally {
        while (pool.length) pool.pop().delete();
      }
    }
    return cache[id];
  }

  // 160 mm bar. The foot bolts to the original 16.5 mm pair at X=55.
  // Offset the clamp axis to X=43, clear of the cradle and the joint head.
  function phone() {
    const cuts = [box(-1, -1, 16, 28, 34, 7), cylinder(22, 16, -1, 23, 7), cylinder(22, 16, 8.6, 23, 13)];
    for (const y of [7.75, 24.25]) {
      cuts.push(cylinder(34, y, -1, 23, 3.55), hex(34, y, -1, 4.8, 5.86));
      // Stepped bridge above each face-down nut recess.
      cuts.push(box(30.6, y - 1.8, 4.6, 6.8, 3.6, 0.4), box(32.2, y - 1.8, 4.7, 3.6, 3.6, 0.5));
    }
    return own(M.difference([blank(22), ...cuts]));
  }

  // Both attachment methods reuse the walls, windows and lips from the
  // reference cradle. Its floor is flush with the bar when printed in place.
  function cradle() {
    const stock = readStock(midfoot, false, false);
    // Remove STL roundoff where the outer walls meet the sides of the bar.
    for (let i = 2; i < stock.vertProperties.length; i += 3) {
      const z = stock.vertProperties[i];
      if (Math.abs(z) < 0.00002) stock.vertProperties[i] = 0;
      if (Math.abs(z - 32) < 0.00002) stock.vertProperties[i] = 32;
    }
    const source = own(new M(new module.Mesh(stock)));
    const cage = own(source.intersect(box(84, 9.8, -1, 42, 41, 34)));
    const upright = own(cage.transform([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, -83, 32, 0, 1]));
    return own(M.union([blank(10), upright]));
  }

  function pocket() {
    const body = cradle();
    // Two diagonal M5 bolts through the existing 6.7 mm slots. Both nuts
    // load from above, recessed below the device seating plane.
    const cuts = [cylinder(22, 16, -1, 11, 7.3)];
    for (const [x, y] of [
      [13, 10],
      [31, 22],
    ]) {
      cuts.push(cylinder(x, y, -1, 11, 5.5), hex(x, y, 4.4, 11, 8.5));
    }
    return own(M.difference([body, ...cuts]));
  }

  // The H2S stock has dovetails at both ends and four deck seats around
  // the central tripod socket. Move those three regions as rigid bodies.
  // Only the two straight spans between them change length.
  function crossbar(stock, length, side, deckX) {
    try {
      const original = own(new M(new module.Mesh({ numProp: 3, vertProperties: stock.pos, triVerts: stock.idx })));
      // Close the old slots before splitting so their rounded ends do not
      // leave nearly coincident vertices along the new slot walls.
      const filled = own(M.union([original, box(24, 5, 0, 45, 22, 10), box(141, 5, 0, 45, 22, 10)]));
      const bar = own(own(filled.asOriginal()).setTolerance(0.0001));
      const before = (s, x) => own(s.trimByPlane([-1, 0, 0], -x));
      const after = (s, x) => own(s.trimByPlane([1, 0, 0], x));
      const center = move(after(before(bar, 140), 70), deckX - 105, 0, 0);
      const body = [center, before(bar, 30), move(after(bar, 180), length - 210, 0, 0)];
      const cuts = [];
      for (const edge of ['left', 'right']) {
        const x = (u) => (edge === 'left' ? u : length - u);
        const span = (a, b, y, w) => box(Math.min(x(a), x(b)), y, 0, b - a, w, 10);
        const available = x(deckX);
        body.push(span(29, available - 34, 0, 32));
        if (side === edge) {
          // A solid floor replaces both slots under the cage. Its seating
          // plane is the top of the bar, with no separate shoe or M5 holes.
          body.push(move(cradle(), x(pocketInset) - 22, 0, 0));
          cuts.push(cylinder(x(pocketInset), 16, -1, 11, 7.3));
        }
        const start = side === edge ? 69 : 28;
        const end = available - 41;
        if (end > start + 6) {
          for (const y of [10, 22]) {
            cuts.push(own(M.hull([start, end].map((u) => cylinder(x(u), y, -1, 11, 6.7, 48)))));
          }
        }
      }
      const cut = own(M.difference([own(M.union(body)), ...cuts]));
      const shape = own(own(cut.asOriginal()).simplify(0.0002));
      if (shape.status() !== 'NoError' || shape.isEmpty()) throw Error('Unable to build the crossbar.');
      const { vertProperties: pos, triVerts: idx } = shape.getMesh();
      return { pos, idx };
    } finally {
      while (pool.length) pool.pop().delete();
    }
  }
  return {
    crossbar,
    phone: () => build('phone', phone),
    pocket: () => build('pocket', pocket),
  };
}

export function compactDeck(deck, exploded) {
  const pos = new Float32Array(deck.pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = deck.pos[i] + 21;
    pos[i + 1] = 32 - deck.pos[i + 2] + (exploded ? 52 : 0);
    pos[i + 2] = deck.pos[i + 1];
  }
  return { ...deck, pos, key: 'Phone mount' };
}
