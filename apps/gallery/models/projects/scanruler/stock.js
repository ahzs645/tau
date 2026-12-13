// Convert only the original cylindrical walls into stock. Reuse their boundary
// loops and the existing triangle winding. This avoids overlapping plugs and
// does not require re-meshing the curved shells or the decorative openings.
export function stockFromSTL(bytes, name) {
  const mid = name === 'Midfoot',
    origin = mid ? [0, 0, 0.118169] : [1.0967655, 0.005769, 0];
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const verts = [],
    tris = [],
    ids = new Map();
  for (let f = 0; f < data.getUint32(80, true); f++) {
    for (let j = 0; j < 3; j++) {
      const p = origin.map((v, k) => data.getFloat32(96 + 50 * f + 12 * j + 4 * k, true) - v);
      const key = p.join(',');
      if (!ids.has(key)) {
        ids.set(key, verts.length / 3);
        verts.push(...p);
      }
      tris.push(ids.get(key));
    }
  }
  // axis, transverse coordinates, radius, minimum and maximum axial bounds
  const rows = mid
    ? [
        [7.75, 24.25].map((z) => [1, 55, z, 1.625, 0, 10]),
        [0, 150].flatMap((x) => [11.4, 20.6].map((z) => [0, 5, z, 2.325, x, x + 10])),
      ]
    : [
        [28.25, 44.75].map((z) => [1, 13.5, z, 1.625, 110, 115]),
        [0, 23.5].flatMap((x) => [26.4, 35.6].map((z) => [0, 5, z, 1.5, x, x + 3.5])),
      ];
  const keep = [],
    walls = [[], []],
    caps = [[], []];
  const tags = new Int8Array(verts.length / 3).fill(-1);
  rows.flat().forEach(([a, b, z, r, l, h], i) => {
    for (let k = 0; k < tags.length; k++) {
      const v = verts[3 * k + a];
      if (v >= l - 0.01 && v <= h + 0.01 && Math.hypot(verts[3 * k + 1 - a] - b, verts[3 * k + 2] - z) < r + 0.01)
        tags[k] = i;
    }
  });
  const edges = rows.flat().map(() => new Map());
  for (let i = 0; i < tris.length; i += 3) {
    const face = tris.slice(i, i + 3),
      tag = tags[face[0]];
    if (tag < 0 || !face.every((t) => tags[t] === tag)) {
      keep.push(...face);
      continue;
    }
    walls[+(tag >= 2)].push(...face);
    const map = edges[tag];
    face.forEach((a, j) => {
      const b = face[(j + 1) % 3];
      if (!map.delete(b + ':' + a)) map.set(a + ':' + b, [a, b]);
    });
  }
  edges.forEach((map, t) => {
    const [a, b, z, r, l, h] = rows.flat()[t];
    for (const k of [l, h]) {
      const loop = [...map.values()].filter(([i]) => Math.abs(verts[3 * i + a] - k) < 0.01);
      if (!loop.length && mid && t >= 2) continue; // the far end of a blind bore
      if (loop.length < 24) throw Error('Missing hole boundary in ' + name);
      const c = verts.length / 3;
      verts.push(...(a ? [b, k, z] : [k, b, z]));
      for (const [i, j] of loop) caps[+(t >= 2)].push(i, j, c);
    }
  });
  // Little-endian 32-bit records. Only one copy of the detailed exterior is stored.
  const rowsOut = [verts, keep, ...walls, ...caps];
  const buf = new ArrayBuffer(4 * (6 + rowsOut.reduce((s, r) => s + r.length, 0)));
  new Uint32Array(buf, 0, 6).set(rowsOut.map((r) => r.length));
  let off = 24;
  rowsOut.forEach((r, i) => {
    new (i ? Uint32Array : Float32Array)(buf, off, r.length).set(r);
    off += 4 * r.length;
  });
  return new Uint8Array(buf);
}
export function readStock(buf, face, ends) {
  let at = 24;
  const [pos, rest, fw, ew, fc, ec] = Array.from(new Uint32Array(buf, 0, 6), (n, i) => {
    const a = new (i ? Uint32Array : Float32Array)(buf, at, n);
    at += 4 * n;
    return a;
  });
  const tris = new Uint32Array([...rest, ...(face ? fc : fw), ...(ends ? ec : ew)]);
  const map = new Int32Array(pos.length / 3).fill(-1),
    xyz = [];
  for (let i = 0; i < tris.length; i++) {
    const j = tris[i];
    if (map[j] === -1) {
      map[j] = xyz.length / 3;
      xyz.push(pos[3 * j], pos[3 * j + 1], pos[3 * j + 2]);
    }
    tris[i] = map[j];
  }
  return { numProp: 3, triVerts: tris, vertProperties: new Float32Array(xyz) };
}
