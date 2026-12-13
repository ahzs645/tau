import { Input } from '@taucad/ui/components/input';
import type { GalleryParameterDescription } from '#runtime.js';

/** Model-owned, dependent choices. Labels stack above their full-width values on narrow screens. */
export function ModelControls({
  controls,
  parameters,
  onReplace,
  details,
}: {
  readonly controls: NonNullable<GalleryParameterDescription['controls']>;
  readonly parameters: Record<string, unknown>;
  readonly onReplace: (next: Record<string, unknown>) => void;
  readonly details?: readonly string[];
}): React.JSX.Element {
  const update = (key: string, value: unknown) => {
    const next = { ...parameters, [key]: value };
    // A change of arm can invalidate both a plate and an inspection view.
    for (const field of controls(next)) {
      const first = field.options?.[0];
      if (first && !field.options.some((option) => option.value === next[field.key])) {
        next[field.key] = first.value;
      }
    }
    onReplace(next);
  };
  return (
    <div className='flex w-full min-w-0 flex-col gap-3 px-3 pt-1 pb-6'>
      {controls(parameters).map(({ key, label, options, min, max }) => (
        <label key={key} className='flex min-w-0 flex-col gap-1 text-xs font-medium'>
          {label}
          {options ? (
            <select
              className='h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm font-normal focus-visible:focus-outline pointer-coarse:h-11'
              value={String(parameters[key])}
              onChange={(event) => {
                const chosen = options.find((item) => String(item.value) === event.currentTarget.value);
                if (chosen) {
                  update(key, chosen.value);
                }
              }}
            >
              {options.map(({ value, label: optionLabel }) => (
                <option key={String(value)} value={String(value)}>
                  {optionLabel}
                </option>
              ))}
            </select>
          ) : (
            <Input
              key={String(parameters[key])}
              type='number'
              min={min}
              max={max}
              step={0.01}
              required
              defaultValue={String(parameters[key])}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.currentTarget.blur();
                }
              }}
              onBlur={(event) => {
                const input = event.currentTarget;
                if (input.checkValidity()) {
                  update(key, input.valueAsNumber);
                } else {
                  input.value = String(parameters[key]);
                }
              }}
            />
          )}
        </label>
      ))}
      <p className='text-xs text-muted-foreground'>
        STL and 3MF export the selected print plate. GLB saves the current view.
      </p>
      {details ? (
        <div className='flex flex-col gap-2 border-t pt-3 text-xs text-muted-foreground'>
          {details.map((line) => (
            <p key={line} className='whitespace-pre-line odd:font-medium odd:text-foreground'>
              {line}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
