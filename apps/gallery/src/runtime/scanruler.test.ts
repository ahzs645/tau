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

  it('should allow the holder to print alone or as part of the adjustable crossbar', () => {
    const holder = controls({ layout: 'rig', job: 'rigPocket' });
    const field = (options: typeof holder, key: string) => options.find((item) => item.key === key);
    expect(field(holder, 'pocketMount')?.value).toBe('bolt');
    expect(field(holder, 'barLength')).toMatchObject({ value: 210, min: 190, max: 320 });
    const built = controls(field(holder, 'pocketMount')!.change('built'));
    expect(field(built, 'bar')).toMatchObject({ value: true, isDisabled: true });
    expect(field(built, 'view')).toBeUndefined();
    expect(field(built, 'rigPocket')?.isDisabled).toBeFalsy();
    const bar = controls(field(built, 'rigPocket')!.change(false));
    expect(field(bar, 'pocketMount')).toBeUndefined();
    expect(field(bar, 'pocketSide')).toBeUndefined();
    expect(field(bar, 'bar')?.value).toBe(true);
    const resized = controls(field(built, 'barLength')!.change(240));
    const compact = controls(field(resized, 'width')!.change('compact'));
    expect(field(compact, 'barLength')).toBeUndefined();
    expect(field(compact, 'pocketMount')).toBeUndefined();
    const restored = controls(field(compact, 'width')!.change('wide'));
    expect(field(restored, 'barLength')?.value).toBe(240);
    expect(field(restored, 'pocketMount')?.value).toBe('built');
  });

  it('should limit the gap between both mounts as the bar changes length', () => {
    const initial = { layout: 'rig', rigPocket: true, barLength: 196.12 };
    const field = (parameters: Record<string, unknown>, key: string) =>
      controls(parameters).find((item) => item.key === key);
    const gap = (parameters: Record<string, unknown>) => field(parameters, 'mountGap');
    expect(field(initial, 'autoGap')?.value).toBe(true);
    expect(gap(initial)).toMatchObject({ min: 4, value: 7.06, max: 29.12 });
    const longer = field(initial, 'barLength')!.change(240);
    expect(gap(longer)).toMatchObject({ value: 29, max: 73 });
    const manual = gap(longer)!.change(50);
    expect(field(manual, 'autoGap')?.value).toBe(false);
    expect(gap({ ...manual, pocketSide: 'right', pocketMount: 'built' })?.value).toBe(50);
    const shorter = field(manual, 'barLength')!.change(190);
    expect(shorter['mountGap']).toBe(23);
    expect(gap(shorter)).toMatchObject({ min: 4, value: 23, max: 23 });
    const reset = field(shorter, 'autoGap')!.change(true);
    expect(gap(reset)?.value).toBe(4);
    expect(gap(field(reset, 'barLength')!.change(210))?.value).toBe(14);
    expect(gap({ ...initial, mountGap: 1 })?.value).toBe(4);
    expect(gap({ ...initial, mountGap: 100 })?.value).toBe(29.12);
    for (const change of [{ deck: false }, { rigPocket: false }, { layout: 'handles' }]) {
      const single = { ...manual, ...change };
      expect(gap(single)).toBeUndefined();
      expect(field(single, 'autoGap')).toBeUndefined();
    }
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
