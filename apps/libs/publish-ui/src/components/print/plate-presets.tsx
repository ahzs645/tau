import { useState } from 'react';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@taucad/ui/components/select';
import { bedFaces, changePlatePresets, readPlatePresets, readPlatePreset } from '#components/print/plate-preset.js';
import type { PlatePreset } from '#components/print/plate-preset.js';

function ProfileSummary({ settings }: { readonly settings: PlatePreset['settings'] }): React.JSX.Element {
  return (
    <div className='space-y-1 text-xs wrap-anywhere text-muted-foreground'>
      <p>
        {settings.printer_settings_id} · {settings.curr_bed_type}
      </p>
      <p>
        {settings.print_settings_id} · {settings.filament_settings_id[0]}
      </p>
      {typeof settings['support_type'] === 'string' && settings['support_type'].includes('manual') ? (
        <p>Repaint manual supports in Bambu Studio before slicing.</p>
      ) : null}
    </div>
  );
}

function SavePreset({ onSave }: { readonly onSave: (preset: PlatePreset) => void }): React.JSX.Element {
  const [name, setName] = useState('');
  const [face, setFace] = useState<PlatePreset['face']>('-Z');
  const [settings, setSettings] = useState<PlatePreset['settings']>();
  const [problem, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const load = async (file: File): Promise<void> => {
    setLoading(true);
    setError(undefined);
    setSettings(undefined);
    try {
      const preset = await readPlatePreset(file);
      setName(preset.name);
      setFace(preset.face);
      setSettings(preset.settings);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not read this 3MF.');
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>Save a plate preset</DialogTitle>
        <DialogDescription>
          Choose a trusted, unsliced Bambu Studio 3MF with one filament. Tau saves its global print settings and printer
          macros on this device. Parts, placements and painted supports stay in the original file.
        </DialogDescription>
      </DialogHeader>
      <form
        className='flex min-w-0 flex-col gap-3'
        onSubmit={(event) => {
          event.preventDefault();
          if (!settings || !name.trim()) {
            return;
          }
          try {
            onSave({ name: name.trim(), settings, face });
          } catch (error) {
            setError(error instanceof Error ? error.message : 'Could not save the preset.');
          }
        }}
      >
        <Input
          type='file'
          className='h-auto max-w-full min-w-0 py-2'
          aria-label='Bambu Studio project'
          accept='.3mf'
          disabled={loading}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) {
              void load(file);
            }
          }}
        />
        {loading ? (
          <p role='status' className='text-xs text-muted-foreground'>
            Reading settings…
          </p>
        ) : null}
        {settings ? (
          <>
            <ProfileSummary settings={settings} />
            <label className='min-w-0 space-y-1 text-sm'>
              Preset name
              <Input
                value={name}
                required
                maxLength={80}
                onChange={(event) => {
                  setName(event.currentTarget.value);
                  setError(undefined);
                }}
              />
            </label>
            <div className='min-w-0 space-y-1 text-sm'>
              <span>Face on the bed</span>
              <Select
                value={face}
                onValueChange={(value) => {
                  const next = bedFaces.find((option) => option === value);
                  if (next) {
                    setFace(next);
                  }
                }}
              >
                <SelectTrigger className='w-full min-w-0 pointer-coarse:h-11' aria-label='Face on the bed'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {bedFaces.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option === '-Z' ? '−Z · As modeled' : option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className='text-xs text-muted-foreground'>
                Tau centers the model as one group without resizing it. Check part spacing and bed exclusions in the
                slicer.
              </p>
            </div>
          </>
        ) : null}
        {problem ? (
          <p role='alert' className='text-sm text-destructive'>
            {problem}
          </p>
        ) : null}
        <DialogFooter>
          <Button type='submit' disabled={!settings || !name.trim()}>
            Save preset
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

const readLibrary = () => {
  try {
    return { presets: readPlatePresets(), error: undefined };
  } catch (error) {
    return { presets: [], error: error instanceof Error ? error.message : 'Could not read plate presets.' };
  }
};

/** Named plate setups are shared on this device. Applying one is explicit in every new pane. */
export function PlatePresets({
  value,
  builtIn,
  onChange,
}: {
  readonly builtIn?: { readonly name: string; readonly summary: string; readonly active: boolean };
  readonly value: PlatePreset | undefined;
  readonly onChange: (next: PlatePreset | undefined, useBuiltIn?: boolean) => void;
}): React.JSX.Element {
  const [library, setLibrary] = useState(readLibrary);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<string>();
  const options =
    value && !library.presets.some(({ name }) => name === value.name) ? [value, ...library.presets] : library.presets;
  return (
    <div className='flex min-w-0 flex-col gap-2'>
      <div className='flex items-center justify-between gap-1'>
        <span className='text-[13px] font-medium'>Plate preset</span>
        <Dialog open={saving} onOpenChange={setSaving}>
          <DialogTrigger asChild>
            <Button size='xs' variant='outline' className='pointer-coarse:h-10'>
              Save from 3MF…
            </Button>
          </DialogTrigger>
          <DialogContent>
            <SavePreset
              onSave={(preset) => {
                setLibrary({ presets: changePlatePresets({ save: preset }), error: undefined });
                onChange(preset);
                setSaving(false);
              }}
            />
          </DialogContent>
        </Dialog>
      </div>
      <Select
        size='md'
        value={builtIn?.active ? 'builtin:' : value ? 'saved:' + value.name : 'none:'}
        onValueChange={(name) => {
          onChange(
            options.find((preset) => 'saved:' + preset.name === name),
            name === 'builtin:',
          );
        }}
      >
        <SelectTrigger className='w-full min-w-0 pointer-coarse:h-11' aria-label='Plate preset'>
          <SelectValue placeholder='Geometry only' />
        </SelectTrigger>
        <SelectContent>
          {builtIn ? <SelectItem value='builtin:'>{builtIn.name}</SelectItem> : null}
          <SelectItem value='none:'>Geometry only</SelectItem>
          {options.map(({ name }) => (
            <SelectItem key={name} value={'saved:' + name}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {builtIn?.active ? <p className='text-xs text-muted-foreground'>{builtIn.summary}</p> : null}
      {library.error ? (
        <p role='alert' className='text-xs text-destructive'>
          {library.error}
        </p>
      ) : null}
      {value ? (
        <>
          <ProfileSummary settings={value.settings} />
          <div className='flex items-center justify-between gap-2'>
            <span className='text-xs text-muted-foreground'>{value.face} down · Centered</span>
            <Dialog open={deleting} onOpenChange={setDeleting}>
              <DialogTrigger asChild>
                <Button size='xs' variant='ghost' className='pointer-coarse:h-10'>
                  Delete preset…
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Delete “{value.name}”?</DialogTitle>
                  <DialogDescription>
                    This removes the preset from this device. Previously exported projects stay unchanged.
                  </DialogDescription>
                </DialogHeader>
                {failure ? (
                  <p role='alert' className='text-sm text-destructive'>
                    {failure}
                  </p>
                ) : null}
                <DialogFooter>
                  <Button
                    variant='outline'
                    onClick={() => {
                      setDeleting(false);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant='destructive'
                    onClick={() => {
                      try {
                        setLibrary({ presets: changePlatePresets({ remove: value }), error: undefined });
                        onChange(undefined);
                        setDeleting(false);
                      } catch (error) {
                        setFailure(error instanceof Error ? error.message : 'Could not delete the preset.');
                      }
                    }}
                  >
                    Delete preset
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </>
      ) : null}
    </div>
  );
}
