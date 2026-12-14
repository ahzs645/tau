import { describe, expect, it } from 'vitest';
import { controls } from '#models/projects/scanruler/parameters.js';

const parts = ['deck', 'rigPocket', 'bar', 'leftGrip', 'rightGrip', 'keeper'];
const selected = (parameters: Record<string, unknown>) =>
  controls(parameters)
    .filter((field) => parts.includes(field.key) && field.value === true)
    .map((field) => field.key);

describe('ScanRuler setup', () => {
  it('should preserve single-part links and ignore retired parts in mixed plates', () => {
    for (const job of parts) {
      expect(selected({ layout: 'rig', job })).toEqual([job]);
    }
    expect(selected({ layout: 'rig', comb: true, leftGrip: false })).toEqual(['deck', 'bar', 'rightGrip', 'keeper']);
    expect(selected({ layout: 'rig', includeMount: false })).toEqual(['bar', 'leftGrip', 'rightGrip']);
    // A retired job must never silently become a full print.
    const retired = { layout: 'rig', job: 'comb' };
    expect(selected(retired)).toEqual([]);
    const crossbar = controls(retired).find(({ key }) => key === 'bar')!;
    const corrected = crossbar.change(true);
    expect(selected(corrected)).toEqual(['bar']);
    expect(corrected).not.toHaveProperty('comb');
  });

  it('should prevent empty plates while allowing every nonempty selection', () => {
    const selections: string[][] = [[]];
    for (const part of parts) {
      selections.push(...selections.map((selection) => [...selection, part]));
    }
    for (const selection of selections.slice(1)) {
      const parameters = { layout: 'rig', ...Object.fromEntries(parts.map((key) => [key, selection.includes(key)])) };
      expect(selected(parameters)).toEqual(selection);
      const fields = controls(parameters);
      expect(fields.some(({ key }) => key === 'view')).toBe(selection.length > 1);
      for (const field of fields) {
        if (typeof field.value === 'boolean') {
          const next = field.change(!field.value);
          expect(Boolean(field.isDisabled)).toBe(selected(next).length === 0);
        }
      }
    }
  });
});
