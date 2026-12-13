import { z } from 'zod';

const settingsPath = 'Metadata/project_settings.config';
export const plateInfoPath = 'Metadata/tau_plate.config';
const storageKey = 'tau:plate-presets:v1';
const maxSettingsBytes = 512 * 1024;
const maxProjectBytes = 128 * 1024 * 1024;

/** The model face that rests on the bed. */
export const bedFaces = ['-Z', '+Z', '-Y', '+Y', '-X', '+X'] as const;

const nonempty = z.string().trim().min(1);
/* eslint-disable @typescript-eslint/naming-convention -- Bambu Studio project settings use fixed field names. */
const settingsSchema = z.looseObject({
  printer_settings_id: nonempty,
  print_settings_id: nonempty,
  filament_settings_id: z.array(nonempty).length(1),
  curr_bed_type: nonempty,
  printable_area: z.array(z.string().regex(/^-?\d+(?:\.\d+)?x-?\d+(?:\.\d+)?$/u)).min(3),
  printable_height: z.string().refine((value) => Number.isFinite(Number(value)) && Number(value) > 0),
  layer_height: z.string().optional(),
  version: z.string().optional(),
  post_process: z.array(z.string()).length(0).optional(),
});
/* eslint-enable @typescript-eslint/naming-convention -- End of Bambu Studio settings. */
const presetSchema = z.object({
  name: nonempty.max(80).regex(/^[^\p{Cc}]+$/u),
  face: z.enum(bedFaces),
  settings: settingsSchema,
});

/** An opt-in, device-local Bambu Studio setup. No source geometry or toolpaths are kept. */
export type PlatePreset = z.infer<typeof presetSchema>;

const presetList = z.array(presetSchema);

/** Read on demand so the export pane remains usable when browser storage is blocked. */
export function readPlatePresets(): PlatePreset[] {
  try {
    return presetList.parse(JSON.parse(globalThis.localStorage.getItem(storageKey) ?? '[]'));
  } catch {
    throw new Error('Saved plate presets are unavailable. Check storage access for Tau on this device.');
  }
}

/** Save or remove one named preset without replacing changes made in another pane. */
export function changePlatePresets(change: { save: PlatePreset } | { remove: PlatePreset }): PlatePreset[] {
  const current = readPlatePresets();
  const next =
    'save' in change
      ? [...current, presetSchema.parse(change.save)]
      : current.filter((preset) => preset.name !== change.remove.name);
  if ('save' in change && current.some(({ name }) => name.toLowerCase() === change.save.name.trim().toLowerCase())) {
    throw new Error('That preset name is taken. Choose another name.');
  }
  try {
    globalThis.localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    throw new Error('Tau could not update plate presets. Check the space available on this device.');
  }
  return next;
}

/**
 * Read only the global profile of a trusted project. Printer startup and shutdown macros belong
 * to that profile. Dropping them would silently substitute generic machine instructions.
 */
export async function readPlatePreset(file: File): Promise<PlatePreset> {
  if (file.size > maxProjectBytes) {
    throw new Error('Choose a project smaller than 128 MB. A simple part with the same settings works.');
  }
  const { unzipSync, strFromU8 } = await import('fflate');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const members = { isSliced: false, hasModel: false, profiles: 0 };
  try {
    const contents = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        members.isSliced ||= /\.gcode$/iu.test(name);
        members.hasModel ||= name === '3D/3dmodel.model';
        if (name === plateInfoPath) {
          return originalSize <= 2048;
        }
        if (name !== settingsPath) {
          return false;
        }
        members.profiles += 1;
        return originalSize <= maxSettingsBytes;
      },
    });
    if (members.isSliced) {
      throw new RangeError('Open the project in Bambu Studio and save an unsliced .3mf file.');
    }
    const raw = contents[settingsPath];
    if (!members.hasModel || members.profiles !== 1 || !raw || raw.length > maxSettingsBytes) {
      throw new RangeError('Choose a Bambu Studio project with print settings. Geometry alone has no plate preset.');
    }
    const parsed = settingsSchema.safeParse(JSON.parse(strFromU8(raw)));
    if (!parsed.success) {
      throw new RangeError('Choose a single-filament Bambu Studio project without post-processing scripts.');
    }
    // Exclude connection details and notes even if a third-party writer added them.
    const settings = settingsSchema.parse(
      Object.fromEntries(
        Object.entries(parsed.data).filter(
          ([key]) =>
            !/host|password|token|secret|api_key|access_code|serial_number|user_id|notes|device_id/iu.test(key),
        ),
      ),
    );
    const info = contents[plateInfoPath];
    const saved = info ? presetSchema.pick({ name: true, face: true }).parse(JSON.parse(strFromU8(info))) : undefined;
    return { settings, name: saved?.name ?? file.name.replace(/\.3mf$/iu, '').slice(0, 80), face: saved?.face ?? '-Z' };
  } catch (error) {
    if (error instanceof RangeError) {
      throw error;
    }
    throw new Error('Could not read this 3MF. Choose an unsliced project saved by Bambu Studio.', { cause: error });
  }
}
