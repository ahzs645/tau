import { Fragment, useState } from 'react';
import { Heading } from '@taucad/ui/components/heading';
import { SearchInput } from '@taucad/ui/components/search-input';
import { cn } from '@taucad/ui/utils/cn';
import { ParameterSelect } from '@taucad/viewer/parameters/parameter-select';
import { ParametersBoolean } from '@taucad/viewer/parameters/parameters-boolean';
import { ParametersNumber } from '@taucad/viewer/parameters/parameters-number';
import type { GalleryParameterDescription } from '#runtime.js';

/** Dependent model fields use the same widgets as schema fields, retaining inactive values in shared links. */
export function ModelControls({
  children,
  controls,
  parameters,
  defaults,
  onReplace,
  details,
}: {
  readonly children: React.ReactNode;
  readonly controls: NonNullable<GalleryParameterDescription['controls']>;
  readonly parameters: Record<string, unknown>;
  readonly defaults: Record<string, unknown>;
  readonly onReplace: (next: Record<string, unknown>) => void;
  readonly details?: readonly string[];
}): React.JSX.Element {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const fields = controls(parameters).filter(({ label, section }) =>
    (section + ' ' + label).toLowerCase().includes(query),
  );
  return (
    <div data-slot='parameters' className='flex w-full min-w-0 flex-col gap-2 pb-6 pointer-coarse:[&_input]:text-base'>
      <div className='flex border-b bg-sidebar px-2 py-1.5'>
        <SearchInput
          aria-label='Filter parameters…'
          placeholder='Filter parameters…'
          value={search}
          className='h-6 w-full bg-background text-sm pointer-coarse:h-10'
          onChange={(event) => {
            setSearch(event.target.value);
          }}
          onClear={() => {
            setSearch('');
          }}
        />
      </div>
      <div className='flex flex-col gap-1.5 px-2.5'>
        {fields.length === 0 ? (
          <p role='status' className='text-sm text-muted-foreground'>
            No matching parameters
          </p>
        ) : null}
        {fields.map(({ key, section, label, value, change, options, min, max, isDisabled, isNested }, index) => {
          const id = 'gallery-field-' + key;
          const initial = defaults[key];
          const isToggle = typeof value === 'boolean' && !options;
          return (
            <Fragment key={key}>
              {fields[index - 1]?.section === section ? null : (
                <Heading level={3} variant='label' className={cn('pt-1', index > 0 && 'mt-1 border-t pt-3')}>
                  {section}
                </Heading>
              )}
              <div
                data-slot='parameter-field'
                className={cn(
                  'relative flex min-h-(--param-field-h) min-w-0 items-center gap-2',
                  isNested && 'ml-2 border-l pl-3',
                )}
              >
                <label
                  htmlFor={id}
                  className={
                    isToggle
                      ? 'flex-1 cursor-action text-sm text-muted-foreground'
                      : 'w-2/5 shrink-0 text-sm text-muted-foreground'
                  }
                >
                  {label}
                </label>
                {options ? (
                  <ParameterSelect
                    id={id}
                    label={label}
                    value={String(value)}
                    groups={[{ options: options.map((item) => ({ value: String(item.value), label: item.label })) }]}
                    onChange={(selected) => {
                      const chosen = options.find((item) => String(item.value) === selected);
                      if (chosen) {
                        onReplace(change(chosen.value));
                      }
                    }}
                  />
                ) : isToggle ? (
                  <ParametersBoolean
                    id={id}
                    value={value}
                    disabled={isDisabled}
                    className="cursor-action after:absolute after:inset-0 after:content-['']"
                    onChange={(checked) => {
                      onReplace(change(checked));
                    }}
                  />
                ) : typeof initial === 'number' ? (
                  <div className='flex min-w-0 flex-1 flex-col'>
                    <ParametersNumber
                      id={id}
                      aria-label={label}
                      value={typeof value === 'number' ? value : initial}
                      defaultValue={initial}
                      min={min}
                      max={max}
                      step={0.01}
                      fieldProjection={{
                        status: 'unit-bearing',
                        instancePointer: '/' + key,
                        guessed: false,
                        nativeUnit: 'mm',
                        displayUnit: 'mm',
                        constraints: { minimum: min, maximum: max, multipleOf: 0.01 },
                      }}
                      edit={{ kind: 'transient' }}
                      onChange={(number) => {
                        onReplace(change(number));
                      }}
                    />
                  </div>
                ) : null}
              </div>
            </Fragment>
          );
        })}
      </div>
      <div className='flex flex-col gap-2 px-3 pt-2'>
        {children}
        <p className='text-xs text-muted-foreground'>
          STL and 3MF export the selected print plate. GLB saves the current view.
        </p>
        {details ? (
          <div className='flex flex-col gap-2 border-t pt-3 text-xs text-muted-foreground'>
            <p aria-live='polite' className='font-medium text-foreground'>
              {details[0]}
            </p>
            {details.slice(1).map((line) => (
              <p key={line} className='whitespace-pre-line odd:font-medium odd:text-foreground'>
                {line}
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
