// Print orientation, object placement and the on-screen grid share one coordinate system.
export function printMesh(name, mesh) {
  const { pos, idx } = mesh,
    coords = new Float32Array(pos.length);
  const lo = [Infinity, Infinity, Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i],
      y = pos[i + 1],
      z = pos[i + 2];
    const point = mesh.bed
      ? [x, y * mesh.bed, z * mesh.bed]
      : name === 'Middle' || name === 'Middle-sample'
        ? [x, -z, y]
        : [x, z, -y];
    for (let k = 0; k < 3; k++) lo[k] = Math.min(lo[k], (coords[i + k] = point[k]));
  }
  for (let i = 0; i < pos.length; i++) coords[i] -= lo[i % 3];
  return { pos: coords, idx };
}
export function bedLayout(parts, layout, job, gauges) {
  const side = layout === 'side',
    handle = layout === 'handles';
  const list = job === 'gauge' ? gauges : parts;
  const offsets =
    job === 'fit'
      ? { 'Arm-sample': [103, side ? 123 : 113], 'Middle-sample': [137, side ? 123 : 113] }
      : side
        ? { Middle: [76, 87], 'Left-arm': [76, 158], 'Right-arm': [145, 158] }
        : handle
          ? { Middle: [48, 69], 'Left-arm': [76, 123], 'Right-arm': [149, 123] }
          : { Middle: [77, 86], 'Left-arm': [77, 138], 'Right-arm': [145, 138] };
  return Object.entries(list).flatMap(([key, mesh]) => {
    const o = job === 'gauge' ? mesh.at : offsets[key];
    return o
      ? [{ ...printMesh(key, mesh), key, kind: key.startsWith('Middle') ? 'body' : 'arm', offset: [...o, 0] }]
      : [];
  });
}

// Handle and Midfoot are printed separately. Two end carriers service the
// finished part, but a single coupon only needs one of them.
export function socketLayout(parts, job) {
  const full = job === 'set';
  const offsets =
    job === 'midfoot'
      ? { Midfoot: [48, 112] }
      : job === 'handle'
        ? { Handle: [114.5, 96.25] }
        : full
          ? { Midfoot: [48, 54], Handle: [51, 115], 'Face-carrier': [119, 133], 'End-carrier': [156, 133] }
          : {
              'End-sample': [105, 112],
              'Face-sample': [70, 110],
              'Face-carrier': [137, 113],
              'End-carrier': [166, 113],
            };
  return Object.entries(parts).flatMap(([key, mesh]) => {
    const loc = offsets[key];
    if (!loc) return [];
    const coords = new Float32Array(mesh.pos.length);
    const lo = [Infinity, Infinity, Infinity];
    for (let i = 0; i < coords.length; i += 3) {
      const x = mesh.pos[i],
        y = mesh.pos[i + 1],
        z = mesh.pos[i + 2];
      const pt =
        key === 'Handle'
          ? [x, z, -y]
          : key === 'Midfoot'
            ? [x, -z, y]
            : key.includes('sample')
              ? [x, -y, -z]
              : [x, y, z];
      for (let k = 0; k < 3; k++) lo[k] = Math.min(lo[k], (coords[i + k] = pt[k]));
    }
    for (let i = 0; i < coords.length; i++) coords[i] -= lo[i % 3];
    return Array.from({ length: full && key === 'End-carrier' ? 2 : 1 }, (_, j) => ({
      key: key + (j ? '-2' : ''),
      pos: coords,
      idx: mesh.idx,
      kind: key.includes('carrier') ? 'arm' : 'body',
      offset: [loc[0] + j * 24, loc[1], 0],
    }));
  });
}
