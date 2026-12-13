// Profile copied from the two supplied Bambu projects, minus identifying metadata.
// All adjustments use Bambu Studio keys. No device connection or toolpath export.
import base from './p1s.json' with { type: 'json' };
export function profile(layout, job) {
  const side = layout === 'side',
    grip = layout === 'handles',
    full = job === 'set';
  const tree = side && full,
    enabled = full || (grip && job === 'fit');
  const tune =
    layout === 'original'
      ? {
          ironing_type: 'no ironing',
          bridge_no_support: '1',
          ...(job === 'handle'
            ? { support_style: 'tree_hybrid', support_critical_regions_only: '1' }
            : {
                support_type: 'normal(auto)',
                support_style: 'snug',
                brim_width: '4',
                brim_object_gap: '0.15',
                detect_floating_vertical_shell: '0',
                initial_layer_speed: ['25', '50'],
                initial_layer_infill_speed: ['45', '105'],
              }),
        }
      : {
          ...(full || grip ? { detect_floating_vertical_shell: '0' } : {}),
          ironing_type: 'no ironing',
          wall_loops: '3',
          sparse_infill_density: '12%',
          initial_layer_speed: ['25', '50'],
          initial_layer_infill_speed: ['45', '105'],
          brim_type: side && job !== 'gauge' ? 'outer_only' : grip && full ? 'auto_brim' : 'no_brim',
          brim_width: '4',
          brim_object_gap: '0.15',
          enable_support: enabled ? '1' : '0',
          support_type: tree ? 'tree(auto)' : grip ? 'normal(manual)' : 'normal(auto)',
          support_style: tree ? 'tree_hybrid' : 'snug',
          support_critical_regions_only: tree ? '1' : '0',
          support_object_xy_distance: tree ? '0.4' : '0.35',
          support_expansion: grip && full ? '0.6' : '0',
          ...(grip && full ? { support_base_pattern_spacing: '3.5' } : {}),
          bridge_no_support: '1',
          support_on_build_plate_only: grip ? '0' : '1',
        };
  const changes = [...base.different_settings_to_system];
  const keys = new Set([...changes[0].split(';'), ...Object.keys(tune)]);
  keys.delete('ironing_type');
  changes[0] = Array.from(keys).sort().join(';');
  return { ...base, ...tune, different_settings_to_system: changes };
}
export function plateInfo(layout, job) {
  if (layout === 'original')
    return [
      job === 'handle' ? 'Hybrid tree' : 'Snug',
      'Automatic brim',
      'This plate preserves the original mounting holes and contains one unmodified part.',
    ];
  if (layout === 'sockets')
    return [
      job === 'set' ? 'Snug' : 'No support',
      'No brim',
      'Check the bridges over the nut pockets. Slide each carrier in with the narrow face outward.',
    ];
  const side = layout === 'side',
    handle = layout === 'handles';
  if (job === 'gauge')
    return [
      'No support',
      'No brim',
      'Match the hole counts on each pair. One hole means 0.15 mm, two mean 0.20 mm and three mean 0.25 mm per side. Slide the parts together vertically. Test hardware separately.',
    ];
  if (job === 'fit')
    return [
      handle ? 'Painted' : 'No support',
      side ? '4 mm outer' : 'No brim',
      side
        ? 'Start both pieces on their flat ends. Trim the brim and slide the tongue down to the stop. Check the screw and hardware before printing the full set.'
        : handle
          ? 'Remove support from the tongue and the socket roof. Test the screw fit in the inner wall. The outer access wall is omitted.'
          : 'Try the fastener and inspect the underside of the bridge over any nut slot. Keep the socket facing up.',
    ];
  if (side)
    return [
      'Hybrid tree',
      '4 mm outer',
      'Stand the arms on the ends where the rails are flush. Keep the socket entrances up. Check for support under the raised holder and the outer ends of both arms.',
    ];
  if (handle)
    return [
      'Painted',
      'Automatic',
      'Keep both handles upright on the closed bases. Check for support beneath both tongues, under the upper openings and in each end groove. Clear the grooves before assembly.',
    ];
  return [
    'Snug',
    'No brim',
    'Keep the sockets up and the wide faces of the tongues on the plate. Inspect the centre recess and bridges over any nut slots before printing.',
  ];
}

// Select down-facing facets on the two original grips and their new joints.
// 3MF support painting code 4 means "enforce". Never paint the fastener bores.
export function gripSupport(key, job, pos, a, b, c) {
  const ax = pos[a],
    ay = pos[a + 1],
    bx = pos[b],
    by = pos[b + 1],
    cx = pos[c],
    cy = pos[c + 1];
  const nz = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (nz >= 0) return false;
  const x = (ax + bx + cx) / 3,
    z = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
  if (key.startsWith('Middle')) {
    // Dovetail ledges, and the flat annular recess under the raised bracket.
    return (
      (Math.min(x, 160 - x) < 3.6 && z >= 7.75 && z <= 9.15) || (x > 97.4 && x < 112.6 && Math.abs(z - 6.5) < 0.0005)
    );
  }
  if (job === 'fit') return x > 3.5 && z >= 1.1 && z <= 2.3;
  const y = (ay + by + cy) / 3;
  return (
    (z > 99 && z < 100.3 && y > 20 && y < 40 && nz < -0.01) ||
    ((key === 'Left-arm' ? x > 27 : x < 3.22) && z >= 106.1 && z <= 107.3)
  );
}
