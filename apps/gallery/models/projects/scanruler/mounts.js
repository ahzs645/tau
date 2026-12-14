import { readStock } from './stock.js';

// The original Midfoot is Y-up. Its flat mounting face is at Y=10.
// Keep the base (including its original through-hole) when omitting the cage.
export function flatBar(solid, own) {
  return own(own(solid.trimByPlane([0, -1, 0], -10)).simplify(0.00005));
}

// Build the two add-ons in print orientation once per worker. Only triangle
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

  // 210 mm bar. Reuse the actual curved walls, windows and lips of the
  // uploaded cradle, replacing only its integral floor with a bolt-on shoe.
  function pocket() {
    const source = own(new M(new module.Mesh(readStock(midfoot, false, false))));
    const cage = own(source.intersect(box(84, 9.8, -1, 42, 41, 34)));
    const upright = own(cage.transform([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, -83, 32, 0, 1]));
    const body = own(M.union([blank(10), upright]));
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
  return {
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
