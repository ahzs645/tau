import { useMemo, useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { Button } from '@taucad/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@taucad/ui/components/dialog';
import { Input } from '@taucad/ui/components/input';
import { ParameterSelect } from '@taucad/viewer/parameters/parameter-select';
import { z } from 'zod';
import type { GalleryProject, GalleryVariant, GalleryVariantId } from '#catalog/types.js';
import { resolveGalleryParameters } from '#runtime/parameters.js';
import { decodeParameters, encodeParameters } from '#sharing/location.js';

const storedPresets = z.array(z.object({ name: z.string().trim().min(1).max(80), token: z.string() }));
type SavedPreset = z.infer<typeof storedPresets>[number];
const readSaved = (key: string): SavedPreset[] => {
  const list = storedPresets.parse(JSON.parse(globalThis.localStorage.getItem(key) ?? '[]'));
  for (const entry of list) {
    decodeParameters(entry.token);
  }
  return list;
};
const load = (key: string) => {
  try {
    return { saved: readSaved(key), unavailable: false };
  } catch {
    return { saved: [], unavailable: true };
  }
};

/** One gallery model may have multiple independent parameter schemas. Keep their saved values separate. */
export function ParameterPresets({
  project,
  variant,
  isSetup,
  parameters,
  defaults,
  onReplace,
  onSwitchPreset,
}: {
  readonly project: GalleryProject;
  readonly isSetup: boolean;
  readonly variant: GalleryVariant;
  readonly parameters: Record<string, unknown>;
  readonly defaults: Record<string, unknown>;
  readonly onReplace: (parameters: Record<string, unknown>) => void;
  readonly onSwitchPreset: (variant: GalleryVariantId, parameters: Record<string, unknown>) => void;
}): React.JSX.Element {
  const key = JSON.stringify(['tau:gallery:parameters:v1', project.id, variant.parameterGroup ?? variant.id]);
  const [{ saved, unavailable }, setLibrary] = useState(() => load(key));
  const [dialog, setDialog] = useState<'save' | 'delete'>();
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');
  const initial = variant.id === project.defaultVariantId ? project.initialParameters : {};
  const builtIn = project.presets.filter((preset) => preset.variantIds.includes(variant.id));
  const other = project.presets.filter((preset) => !builtIn.some((item) => item.name === preset.name));
  const personal = useMemo(
    () =>
      saved.map((entry) => ({
        name: entry.name,
        id: 'local:' + entry.name,
        parameters: decodeParameters(entry.token),
      })),
    [saved],
  );
  const showPicker = !isSetup || personal.length + project.presets.length > 0;
  const options = [...personal, ...builtIn, { id: 'default', name: 'Default', parameters: initial }];
  const matches = (values: Record<string, unknown>) => JSON.stringify(resolveGalleryParameters(defaults, values));
  const current = matches(parameters);
  const [chosen, setChosen] = useState<string>();
  const preferred = options.find((option) => option.id === chosen);
  const active =
    preferred && matches(preferred.parameters) === current
      ? preferred
      : options.find((option) => matches(option.parameters) === current);
  const selected = personal.find((entry) => entry.id === active?.id);
  const select = (id: string): void => {
    const entry = options.find((option) => option.id === id);
    if (entry) {
      setChosen(entry.id);
      onReplace(entry.parameters);
      return;
    }
    const preset = other.find((option) => option.id === id);
    const target = preset?.variantIds[0];
    if (target) {
      onSwitchPreset(target, preset.parameters);
    }
  };
  const store = (): void => {
    try {
      const latest = readSaved(key);
      let next: SavedPreset[];
      if (dialog === 'delete' && selected) {
        next = latest.filter((entry) => entry.name !== selected.name);
      } else if (dialog === 'save') {
        const label = name.trim();
        if (!label) {
          return;
        }
        if (
          ['Default', ...project.presets.map((entry) => entry.name), ...latest.map((entry) => entry.name)].some(
            (existing) => existing.toLowerCase() === label.toLowerCase(),
          )
        ) {
          setProblem('That name is already in use.');
          return;
        }
        next = [{ name: label, token: encodeParameters(parameters) }, ...latest];
      } else {
        return;
      }
      globalThis.localStorage.setItem(key, JSON.stringify(next));
      setLibrary({ saved: next, unavailable: false });
      setChosen(dialog === 'save' ? 'local:' + name.trim() : undefined);
      setDialog(undefined);
    } catch {
      setProblem('Could not update presets. Check storage access and available space.');
    }
  };
  return (
    <div className='flex min-w-0 items-center gap-1'>
      {showPicker ? (
        <>
          <label className='mr-1 text-sm' htmlFor='gallery-preset'>
            Preset
          </label>
          <ParameterSelect
            id='gallery-preset'
            label='Preset'
            value={active?.id ?? ''}
            placeholder='Custom settings'
            groups={[
              {
                options: [
                  { value: 'default', label: 'Default' },
                  ...builtIn.map((item) => ({ value: item.id, label: item.name })),
                ],
              },
              ...(personal.length > 0
                ? [
                    {
                      label: 'Saved on this device',
                      options: personal.map((item) => ({ value: item.id, label: item.name })),
                    },
                  ]
                : []),
              ...other.map((item) => ({
                options: [
                  {
                    value: item.id,
                    label: item.name,
                    secondary: project.variants.find((engine) => engine.id === item.variantIds[0])?.shortLabel,
                  },
                ],
              })),
            ]}
            onChange={select}
          />
        </>
      ) : null}
      <Dialog
        open={dialog !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            setDialog(undefined);
          }
        }}
      >
        <DialogTrigger asChild>
          <Button
            aria-label='Save parameter preset'
            title='Save parameter preset'
            variant='ghost'
            size={showPicker ? 'icon' : 'touch'}
            className={showPicker ? 'shrink-0 pointer-coarse:size-11' : 'shrink-0'}
            disabled={unavailable}
            onClick={() => {
              setName('');
              setProblem('');
              setDialog('save');
            }}
          >
            <Save aria-hidden />
            {showPicker ? null : 'Save setup'}
          </Button>
        </DialogTrigger>
        {selected ? (
          <Button
            aria-label='Delete parameter preset'
            title='Delete parameter preset'
            variant='ghost'
            size='icon'
            className='shrink-0 pointer-coarse:size-11'
            onClick={() => {
              setProblem('');
              setDialog('delete');
            }}
          >
            <Trash2 aria-hidden />
          </Button>
        ) : null}
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog === 'save' ? 'Save parameter preset' : 'Delete parameter preset?'}</DialogTitle>
            <DialogDescription>
              {dialog === 'save'
                ? 'Save the current model settings in this browser. Uploaded files are excluded.'
                : 'Remove “' + (selected?.name ?? '') + '” from this browser. The current model stays unchanged.'}
            </DialogDescription>
          </DialogHeader>
          <form
            className='flex flex-col gap-4'
            onSubmit={(event) => {
              event.preventDefault();
              store();
            }}
          >
            {dialog === 'save' ? (
              <label className='grid gap-2 text-sm'>
                Preset name
                <Input
                  required
                  maxLength={80}
                  value={name}
                  onChange={(event) => {
                    setName(event.currentTarget.value);
                    setProblem('');
                  }}
                />
              </label>
            ) : null}
            {problem ? (
              <p role='alert' className='text-sm text-destructive'>
                {problem}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type='button'
                variant='outline'
                onClick={() => {
                  setDialog(undefined);
                }}
              >
                Cancel
              </Button>
              <Button
                type='submit'
                variant={dialog === 'delete' ? 'destructive' : 'default'}
                disabled={dialog === 'save' && !name.trim()}
              >
                {dialog === 'save' ? 'Save preset' : 'Delete preset'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {unavailable ? <span className='text-xs text-muted-foreground'>Storage unavailable</span> : null}
    </div>
  );
}
