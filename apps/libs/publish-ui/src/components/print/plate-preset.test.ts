import { afterEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { ExportFile } from '@taucad/types';
import { changePlatePresets, readPlatePresets, readPlatePreset } from '#components/print/plate-preset.js';
import type { PlatePreset } from '#components/print/plate-preset.js';
import { applyPlatePreset } from '#components/print/plate-project.js';

const modelPath = '3D/3dmodel.model';
const configPath = 'Metadata/project_settings.config';
/* eslint-disable @typescript-eslint/naming-convention -- Bambu Studio project settings use fixed field names. */
const settings = {
  printer_settings_id: 'Bambu Lab P1S 0.4 nozzle',
  filament_settings_id: ['PETG'],
  print_settings_id: '0.20 mm',
  curr_bed_type: 'Textured PEI Plate',
  printable_area: ['0x0', '256x0', '256x256', '0x256'],
  printable_height: '250',
  machine_start_gcode: '; Printer-specific initialization',
  wall_loops: '3',
};
/* eslint-enable @typescript-eslint/naming-convention -- End of Bambu Studio settings. */
const preset: PlatePreset = { name: 'P1S & PETG', face: '-Y', settings };
const model = `<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Application">Tau</metadata>
<resources><object id="2" name="New part"><mesh><vertices>
<vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="4" z="8"/>
</vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>
<object id="3"><components><component objectid="2" transform="1 0 0 0 1 0 0 0 1 1 2 3"/></components></object>
</resources><build><item objectid="3"/><item objectid="3" transform="1 0 0 0 1 0 0 0 1 20 0 0"/></build></model>`;

const archive = (xml: string): ExportFile => ({
  name: 'model.3mf',
  mimeType: 'model/3mf',
  bytes: Uint8Array.from(
    zipSync({
      [modelPath]: strToU8(xml),
      '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    }),
  ),
});
const asFile = (bytes: Uint8Array<ArrayBuffer>): File => {
  const file = new File([], 'From Studio.3mf');
  // The jsdom File does not provide Blob.arrayBuffer in every supported version.
  Object.defineProperty(file, 'arrayBuffer', { value: async () => Uint8Array.from(bytes).buffer });
  return file;
};

describe('3MF plate presets', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    globalThis.localStorage.removeItem('tau:plate-presets:v1');
  });

  it('should retain named settings on this device and leave existing entries intact on errors', () => {
    changePlatePresets({ save: preset });
    expect(() => changePlatePresets({ save: { ...preset, name: 'p1s & petg' } })).toThrow('name is taken');
    expect(readPlatePresets()).toEqual([preset]);
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage full');
    });
    expect(() => changePlatePresets({ remove: preset })).toThrow('space available');
    blocked.mockRestore();
    expect(readPlatePresets()).toEqual([preset]);
    expect(changePlatePresets({ remove: preset })).toEqual([]);
  });

  it('should read only trusted project settings and exclude connection data and old geometry', async () => {
    const file = asFile(
      zipSync({
        [modelPath]: strToU8('old geometry'),
        // eslint-disable-next-line @typescript-eslint/naming-convention -- Bambu Studio field names are fixed.
        [configPath]: strToU8(JSON.stringify({ ...settings, print_host: 'private', printhost_apikey: 'private' })),
      }),
    );
    expect(await readPlatePreset(file)).toEqual({ settings, face: '-Z', name: 'From Studio' });
  });

  it('should refuse toolpaths, post-processing scripts and geometry-only archives', async () => {
    const template = { [modelPath]: strToU8(model), [configPath]: strToU8(JSON.stringify(settings)) };
    await expect(
      readPlatePreset(asFile(zipSync({ ...template, 'Metadata/plate_1.gcode': strToU8('') }))),
    ).rejects.toThrow('unsliced');
    await expect(
      readPlatePreset(
        asFile(
          // eslint-disable-next-line @typescript-eslint/naming-convention -- Bambu Studio field names are fixed.
          zipSync({ ...template, [configPath]: strToU8(JSON.stringify({ ...settings, post_process: ['script'] })) }),
        ),
      ),
    ).rejects.toThrow('post-processing');
    await expect(readPlatePreset(asFile(archive(model).bytes))).rejects.toThrow('Geometry alone');
  });

  it('should rotate and center the current instances together, retaining the relative placement and preset on reimport', async () => {
    const file = archive(model);
    const [result] = applyPlatePreset([file], preset);
    const content = unzipSync(result!.bytes);
    const parser = new DOMParser();
    const output = parser.parseFromString(strFromU8(content[modelPath]!), 'application/xml');
    expect([...output.querySelectorAll('item')].map((item) => item.getAttribute('transform'))).toEqual([
      '1 0 0 0 0 1 0 -1 0 112 135 -2',
      '1 0 0 0 0 1 0 -1 0 132 135 -2',
    ]);
    expect(output.querySelectorAll('metadata[name="Application"]')).toHaveLength(1);
    expect(output.querySelector('metadata[name="Application"]')?.textContent).toMatch(/^BambuStudio-/u);
    expect(strFromU8(content['Metadata/model_settings.config']!)).toContain('P1S &amp; PETG');
    expect(await readPlatePreset(asFile(result!.bytes))).toEqual(preset);
    expect(strFromU8(unzipSync(file.bytes)[modelPath]!)).toBe(model);
  });

  it('should never shrink oversize geometry or reinterpret units to force a fit', () => {
    expect(() => applyPlatePreset([archive(model.replace('x="10"', 'x="300"'))], preset)).toThrow('without scaling');
    expect(() => applyPlatePreset([archive(model.replace('millimeter', 'inch'))], preset)).toThrow('millimeters');
  });
});
