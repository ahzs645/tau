import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, test } from 'playwright/test';
import type { Locator, Page } from 'playwright/test';
import { measureGlb } from '#scripts/measure-glb.js';
import {
  validateDrawingStructure,
  validateStepStructure,
  validateThreeMfStructure,
} from '#scripts/export-structure.js';
import { readNodeCatalog } from '#scripts/catalog-node.js';
import { readGalleryLocation } from '#sharing/location.js';

const waitForPreview = async (page: Page): Promise<void> => {
  await expect(page.getByRole('img', { name: '3D model preview', exact: true })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole('region', { name: 'Interactive model viewer' })).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByLabel('Model dimensions', { exact: true })).toContainText('mm');
  await expect(page.getByRole('alert')).toHaveCount(0);
};

const waitForModel = async (page: Page): Promise<void> => {
  await waitForPreview(page);
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeEnabled({ timeout: 120_000 });
};

const chooseOption = async (page: Page, label: string, option: string): Promise<void> => {
  const field = page.getByRole('combobox', { name: label, exact: true });
  await field.click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await expect(field).toHaveText(option);
};

const exportControlSize = async (container: Locator, height: number) => {
  const [picker, action] = await Promise.all([
    container.getByRole('combobox', { name: 'Export format' }).boundingBox(),
    container.getByRole('button', { name: 'Export', exact: true }).boundingBox(),
  ]);
  expect(picker).toBeTruthy();
  expect(action).toBeTruthy();
  expect(picker?.height).toBe(height);
  expect(action?.height).toBe(height);
  expect(action?.width).toBe(picker?.width);
  return picker?.width;
};

test('static routes, searchable catalogue and legacy model links', async ({ page, request }, testInfo) => {
  const response = await page.goto('/');
  expect(response?.headers()['cross-origin-opener-policy']).toBeUndefined();
  expect(await page.evaluate(() => globalThis.crossOriginIsolated)).toBe(false);
  await expect(page.getByRole('link', { name: /^Open /u })).toHaveCount(22);
  await page.screenshot({ path: testInfo.outputPath('gallery-desktop.png'), fullPage: true });
  await page.getByRole('searchbox', { name: 'Search gallery' }).fill('bottle separator');
  await expect(page.getByRole('link', { name: /^Open /u })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Open Bottle Separator' })).toBeVisible();

  const metadata = await request.get('/build-meta.json');
  expect(metadata.ok()).toBe(true);
  const build: unknown = await metadata.json();
  expect(build).toMatchObject({ application: '@taucad/gallery', publicProjects: 22 });
  const cname = await request.get('/CNAME');
  const hostname = await cname.text();
  expect(hostname.trim()).toBe('3dd.ahmadjalil.com');

  await Promise.all(
    [
      { url: '/GALLERY-LICENSE.txt', text: 'Gallery component licenses' },
      { url: '/licenses/openscad/LICENSE', text: 'GNU GENERAL PUBLIC LICENSE' },
      { url: '/licenses/openscad/NOTICE.md', text: 'openscad-wasm-prebuilt@1.2.0' },
      { url: '/licenses/openscad/ENGINE-COPYING.txt', text: 'GNU GENERAL PUBLIC LICENSE' },
      { url: '/licenses/openscad/fonts/OFL.txt', text: 'SIL OPEN FONT LICENSE Version 1.1' },
    ].map(async ({ url, text }) => {
      const notice = await request.get(url);
      expect(notice.ok(), url).toBe(true);
      const contents = await notice.text();
      expect(contents, url).toContain(text);
      expect(contents, url).not.toMatch(/<!doctype\s+html|<html(?:\s|>)/iu);
    }),
  );

  // Inspect the bytes fetched by the real worker, including the production asset URL rewrite.
  const fonts = [
    {
      path: /\/Geist-Regular-[^/]+\.ttf$/u,
      sha256: '8177983fd81e22d440b343d931c508aa87eeb7a43907223b648e4c66214a3999',
    },
    {
      path: /\/Geist-Bold-[^/]+\.ttf$/u,
      sha256: '45e6b30280949f1aa0208a4b05f47e1984719aba0b7fcc2bc993a15b9199f644',
    },
  ];
  await Promise.all([
    ...fonts.map(async (font) => {
      const asset = await page.waitForResponse((item) => font.path.test(new URL(item.url()).pathname), {
        timeout: 120_000,
      });
      expect(asset.ok(), asset.url()).toBe(true);
      expect(
        createHash('sha256')
          .update(await asset.body())
          .digest('hex'),
        asset.url(),
      ).toBe(font.sha256);
    }),
    page.goto('/tau/playground/?model=openscad-bracket'),
  ]);
  await expect(page.getByRole('heading', { level: 1, name: 'OpenSCAD bracket' })).toBeVisible();
  await waitForModel(page);
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Share link' })).toHaveValue(/\/openscad-bracket\?p=1\.raw\./u);
});

test('SCAD renders changed parameters and downloads the committed geometry', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const postRadiusParameter = 'post_radius';
  const holeRadiusParameter = 'hole_radius';
  const payload = Buffer.from(
    JSON.stringify({ plate: [100, 38, 6], [postRadiusParameter]: 8, [holeRadiusParameter]: 3.2 }),
  ).toString('base64url');
  await page.goto(`/openscad-bracket/?p=1.raw.${payload}`);
  await waitForModel(page);
  await expect(page.getByRole('navigation', { name: 'Model panels' })).toBeHidden();
  await expect(page.getByLabel('Model dimensions', { exact: true })).toContainText('100');
  await chooseOption(page, 'Export format', 'GLB');
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toMatch(/\.glb$/u);
  const filename = await download.path();
  expect(filename).not.toBeNull();
  if (!filename) {
    throw new Error('The browser did not write the model download.');
  }
  const bytes = await readFile(filename);
  expect(bytes.subarray(0, 4).toString()).toBe('glTF');
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  const geometry = await measureGlb(new Uint8Array(bytes));
  expect(geometry.boundsMm.size[0]).toBeCloseTo(100, 2);
  await page.screenshot({ path: testInfo.outputPath('model-desktop.png'), fullPage: true });

  await page.getByRole('button', { name: 'Reset parameters' }).click();
  await waitForModel(page);
  await expect(page.getByLabel('Model dimensions', { exact: true })).toContainText('70');
  expect(errors).toEqual([]);
});

for (const model of [
  { id: 'opencascade-box', title: 'OpenCascade direct' },
  { id: 'replicad-tray', title: 'Replicad tray' },
]) {
  test(`${model.title} preserves authored parameters and STEP export`, async ({ page }) => {
    await page.goto(`/${model.id}/`);
    await expect(page.getByRole('heading', { level: 1, name: model.title, exact: true })).toBeVisible();
    await waitForModel(page);
    await expect(page.getByRole('complementary', { name: 'Model parameters' })).not.toContainText(
      'no additional editable parameters',
    );
    await chooseOption(page, 'Export format', 'STEP');
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const download = await pending;
    expect(download.suggestedFilename()).toMatch(/\.(?:step|stp)$/u);
    const filename = await download.path();
    if (!filename) {
      throw new Error(`No STEP download was written for ${model.id}.`);
    }
    const contents = await readFile(filename, 'utf8');
    expect(contents.trimStart()).toMatch(/^ISO-10303-21;/u);
  });
}

test('mobile layout keeps the viewer and parameter controls usable', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/openscad-bracket/');
  await waitForPreview(page);
  await expect(page.getByRole('navigation', { name: 'Model panels' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Interactive model viewer' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const toolbar = page.locator('[data-slot="viewer-controls"]');
  const cube = page.locator('.viewport-gizmo-cube');
  await page.setViewportSize({ width: 320, height: 844 });
  await expect
    .poll(async () => {
      const [barBounds, cubeBounds] = await Promise.all([toolbar.boundingBox(), cube.boundingBox()]);
      return Boolean(
        barBounds &&
        cubeBounds &&
        Math.abs(barBounds.x + barBounds.width / 2 - 160) <= 1 &&
        cubeBounds.y + cubeBounds.height < barBounds.y,
      );
    })
    .toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  const actions = page.locator('header').getByRole('button', { name: 'Share & export' });
  const sheet = page.getByRole('dialog', { name: 'Share & export' });
  await actions.click();
  await expect(sheet.getByRole('button', { name: 'Export', exact: true })).toBeEnabled();
  await exportControlSize(sheet, 44);
  await expect(sheet.getByRole('textbox', { name: 'Share link' })).toHaveValue(/openscad-bracket/u);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await page.screenshot({ path: testInfo.outputPath('model-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: 'Parameters', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Model parameters' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reset parameters' })).toBeVisible();
  await actions.click();
  await chooseOption(page, 'Export format', 'GLB');
  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Export', exact: true }).click();
  const exported = await download;
  expect(exported.suggestedFilename()).toMatch(/\.glb$/u);
  await page.keyboard.press('Escape');
  await expect(actions).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('parameters-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: '3D view', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Interactive model viewer' })).toBeVisible();
});

test('mobile Parameters fills the viewport and opens the 22-tooth comb preset', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/parametric-gel-comb/');
  await page.getByRole('button', { name: 'Parameters', exact: true }).click();
  const pane = page.getByRole('complementary', { name: 'Model parameters' });
  await expect(pane.getByRole('combobox', { name: 'Preset' })).toHaveText('22 teeth (5 mm wide, 2 mm gap)');
  await expect(pane.getByText(/^Customizable gel comb/u)).toHaveCount(0);
  const list = pane.locator('[data-slot="pane-virtual-list"]').first();
  await expect(list.getByRole('listitem').first()).toBeVisible({ timeout: 120_000 });
  const tabs = page.getByRole('navigation', { name: 'Model panels' });
  const expectFit = async (width: number, height: number): Promise<void> => {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => {
        const [fields, bar] = await Promise.all([list.boundingBox(), tabs.boundingBox()]);
        return Boolean(
          fields &&
          bar &&
          fields.x === 0 &&
          fields.width === width &&
          fields.height > 0 &&
          Math.abs(fields.y + fields.height - bar.y) <= 1,
        );
      })
      .toBe(true);
  };
  await expectFit(390, 844);
  await expectFit(740, 360);
  await expectFit(320, 740);
  const scroller = list.locator('[data-virtuoso-scroller]');
  await scroller.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await expect.poll(async () => scroller.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await expect(tabs).toBeInViewport();
});

test('mobile parameter presets survive a reload and restore the model values', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/openscad-bracket/');
  await waitForPreview(page);
  const tab = page.getByRole('button', { name: 'Parameters', exact: true });
  const preset = page.getByRole('combobox', { name: 'Preset', exact: true });
  await tab.click();
  await preset.click();
  await page.getByRole('option', { name: 'Wide', exact: true }).click();
  await page.getByRole('button', { name: 'Save parameter preset' }).click();
  await page.getByLabel('Preset name', { exact: true }).fill('My bracket');
  await page.getByRole('button', { name: 'Save preset', exact: true }).click();
  await expect(preset).toHaveText('My bracket');
  await page.getByRole('button', { name: 'Reset parameters' }).click();
  await expect(preset).toHaveText('Default');
  await page.reload();
  await tab.click();
  await preset.click();
  await page.getByRole('option', { name: 'My bracket' }).click();
  await expect(preset).toHaveText('My bracket');
  expect(readGalleryLocation(new URL(page.url())).parameters['plate']).toEqual([90, 42, 6]);
  await page.getByRole('button', { name: 'Delete parameter preset' }).click();
  await page.getByRole('button', { name: 'Delete preset', exact: true }).click();
  await expect(preset).toHaveText('Wide');
  await preset.click();
  await expect(page.getByRole('option', { name: 'My bracket' })).toHaveCount(0);
});

test('mobile 3MF exports carry the selected plate settings and current geometry', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/openscad-bracket/?variant=replicad');
  await waitForPreview(page);
  await page.getByRole('button', { name: 'Share & export' }).click();
  const sheet = page.getByRole('dialog', { name: 'Share & export' });
  await chooseOption(page, 'Export format', '3MF');
  const selector = sheet.getByRole('combobox', { name: 'Plate preset' });
  await expect(selector).toHaveText('Geometry only');
  await sheet.getByRole('button', { name: 'Save from 3MF…' }).click();
  const settings = strToU8(`{
    "printer_settings_id": "Test printer",
    "print_settings_id": "0.20 mm",
    "curr_bed_type": "Textured PEI Plate",
    "filament_settings_id": ["Test filament"],
    "printable_area": ["0x0", "256x0", "256x256", "0x256"],
    "printable_height": "250"
  }`);
  const configPath = 'Metadata/project_settings.config';
  const modelPath = '3D/3dmodel.model';
  const buffer = Buffer.from(zipSync({ [configPath]: settings, [modelPath]: strToU8('old mesh') }));
  await page.getByLabel('Bambu Studio project').setInputFiles({ name: 'Sample.3mf', mimeType: 'model/3mf', buffer });
  await expect(page.getByLabel('Preset name')).toHaveValue('Sample');
  await page.getByRole('button', { name: 'Save preset', exact: true }).click();
  await expect(selector).toHaveText('Sample');
  const pending = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await pending;
  const archive = unzipSync(new Uint8Array(await readFile(await file.path())));
  expect(JSON.parse(strFromU8(archive[configPath]!))).toEqual(JSON.parse(strFromU8(settings)));
  expect(strFromU8(archive[modelPath]!)).toContain('<triangle ');
  expect(JSON.parse(strFromU8(archive['Metadata/tau_plate.config']!))).toEqual({ name: 'Sample', face: '-Z' });
  await chooseOption(page, 'Export format', 'STL');
  await expect(selector).toHaveCount(0);
});

test('the Replicad Keyguard carries edits across engines and exports the laser drawing', async ({ page }) => {
  test.setTimeout(300_000);
  const rowParameter = 'number_of_rows';
  const payload = Buffer.from(JSON.stringify({ [rowParameter]: 4 })).toString('base64url');
  await page.goto('/keyguard-with-raised-tabs/?p=1.raw.' + payload);
  await waitForModel(page);
  const header = page.locator('header');
  const initialExportWidth = await exportControlSize(header, 32);
  const variants = page.getByRole('group', { name: 'Kernel variant' });
  await variants.getByRole('button', { name: 'Replicad', exact: true }).click();
  await expect(variants.getByRole('button', { name: 'Replicad', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await waitForModel(page);
  expect(await exportControlSize(header, 32)).toBe(initialExportWidth);
  const download = async (format: string) => {
    await chooseOption(page, 'Export format', format.toUpperCase());
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const file = await pending;
    const path = await file.path();
    if (!path) {
      throw new Error('The browser did not write the Keyguard ' + format + ' export.');
    }
    return new Uint8Array(await readFile(path));
  };
  const mesh = await measureGlb(await download('glb'));
  // Four rows cut more material from the same tablet plate.
  expect(mesh.signedVolumeMm3).toBeGreaterThan(129_000);
  expect(mesh.signedVolumeMm3).toBeLessThan(130_000);
  validateStepStructure(await download('step'));
  const panel = page.getByRole('complementary', { name: 'Model parameters' });
  const choose = async (field: string, option: string) => {
    await panel.getByRole('searchbox', { name: 'Filter parameters…', exact: true }).fill(field);
    await panel.getByRole('combobox', { name: 'Select for ' + field, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  await choose('type_of_keyguard', 'Laser-Cut');
  await choose('generate', 'first layer for SVG/DXF file');
  await waitForModel(page);
  expect(validateDrawingStructure('dxf', await download('dxf'))['entities']).toBeGreaterThan(0);
  expect(validateDrawingStructure('svg', await download('svg'))['paths']).toBeGreaterThan(0);
});

test('a failing saved keyguard link stays editable and recovers without exporting a stale preview', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const catalogue = await readNodeCatalog();
  const project = catalogue.find((entry) => entry.project.id === 'keyguard-with-raised-tabs')?.project;
  const preset = project?.presets.find(({ id }) => id === 'preset-2');
  if (!project || !preset) {
    throw new Error('Missing the preserved keyguard frame preset.');
  }
  const frameParameter = 'have_a_keyguard_frame';
  expect(preset.parameters['generate']).toBe('keyguard frame');
  expect(preset.parameters[frameParameter]).toBe('no');
  const payload = Buffer.from(JSON.stringify(preset.parameters)).toString('base64url');
  await page.goto(`/${project.id}/?p=1.raw.${payload}`);
  const actionableError =
    'Keyguard frame output requires Have a case and Have a keyguard frame set to yes. Enable both, or choose keyguard output.';
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(actionableError, { timeout: 120_000 });
  await alert.getByText('Error details', { exact: true }).click();
  await expect(alert.getByText(/Keyguard frame output requires/u)).toBeVisible();
  const downloadButton = page.getByRole('button', { name: 'Export', exact: true });
  await expect(downloadButton).toBeDisabled();
  const panel = page.getByRole('complementary', { name: 'Model parameters' });
  await expect(panel.getByRole('status', { name: 'Loading model parameters' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Reset parameters' })).toBeEnabled();
  // Search mounts the matching group in this large virtualized form; authored field titles keep underscores.
  await panel.getByRole('searchbox', { name: 'Filter parameters…', exact: true }).fill(frameParameter);
  const frame = panel.getByRole('combobox', { name: `Select for ${frameParameter}`, exact: true });
  await expect(frame).toHaveText('no');
  await frame.click();
  await page.getByRole('option', { name: 'yes', exact: true }).click();
  await waitForModel(page);
  await expect(frame).toHaveText('yes');
  const corrected = readGalleryLocation(new URL(page.url())).parameters;
  expect(corrected).not.toHaveProperty(frameParameter);
  expect(corrected['Keyguard Frame Info']).toMatchObject({ [frameParameter]: 'yes' });
  expect(corrected['Keyguard Basics']).toMatchObject({ generate: 'keyguard frame' });

  await chooseOption(page, 'Export format', 'GLB');
  const pending = page.waitForEvent('download');
  await downloadButton.click();
  const download = await pending;
  const filename = await download.path();
  if (!filename) {
    throw new Error('No corrected keyguard GLB download was written.');
  }
  const geometry = await measureGlb(new Uint8Array(await readFile(filename)));
  expect(geometry.triangles).toBeGreaterThan(0);
  expect(geometry.surfaceAreaMm2).toBeGreaterThan(0);

  const dimensions = await page.getByLabel('Model dimensions', { exact: true }).textContent();
  await panel.getByRole('combobox', { name: 'Preset', exact: true }).click();
  await page.getByRole('option', { name: 'New set 2', exact: true }).click();
  await expect(downloadButton).toBeDisabled();
  await expect(alert).toContainText(actionableError, { timeout: 120_000 });
  await expect(alert).toContainText('The last successful preview is still visible.');
  await expect(page.getByRole('img', { name: '3D model preview', exact: true })).toBeVisible();
  await expect(page.getByLabel('Model dimensions', { exact: true })).toHaveText(dimensions ?? '');
  await expect(downloadButton).toBeDisabled();
  await panel.getByRole('button', { name: 'Reset parameters' }).click();
  await waitForModel(page);
  await expect(frame).toHaveText('no');
  expect(readGalleryLocation(new URL(page.url())).parameters).toEqual(project.initialParameters);
});

for (const [query, label] of [
  ['', 'OpenCASCADE'],
  ['?p=1.raw.e30', 'OpenSCAD'],
  ['?variant=replicad', 'Replicad'],
] as const) {
  test(`Gel Comb link ${query || '(no query)'} opens ${label}`, async ({ page }) => {
    await page.goto(`/parametric-gel-comb/${query}`);
    const variants = page.getByRole('group', { name: 'Kernel variant' });
    await expect(variants.getByRole('button', { name: label, exact: true })).toHaveAttribute('aria-pressed', 'true');
  });
}

const exportStampGeometry = async (page: Page) => {
  await chooseOption(page, 'Export format', 'GLB');
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const download = await pending;
  const filename = await download.path();
  if (!filename) {
    throw new Error('No stamp GLB download was written.');
  }
  return measureGlb(new Uint8Array(await readFile(filename)));
};

test('stamp artwork and the handle selector change the real exported geometry', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/stamp/?variant=openscad');
  await waitForModel(page);
  const original = await exportStampGeometry(page);
  await page.getByLabel('Artwork (SVG)', { exact: true }).setInputFiles({
    name: 'test-artwork.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80"/></svg>',
    ),
  });
  await expect(page.getByText('test-artwork.svg', { exact: true })).toBeVisible();
  await waitForModel(page);
  const uploaded = await exportStampGeometry(page);
  expect(Math.abs(original.signedVolumeMm3 - uploaded.signedVolumeMm3)).toBeGreaterThan(1);

  const component = page.getByRole('combobox', { name: 'Component', exact: true });
  await expect(component).toHaveCount(1);
  await expect(page.getByRole('combobox', { name: /Select for Component/iu })).toHaveCount(0);
  await component.click();
  await page.getByRole('option', { name: 'Handle', exact: true }).click();
  await waitForModel(page);
  await expect(component).toHaveText('Handle');
  const handle = await exportStampGeometry(page);
  // The preserved handle STL is Z-up 20 × 23.094 × 50 mm; GLB downloads use canonical Y-up metres.
  expect(handle.boundsMm.size[0]).toBeCloseTo(20, 2);
  expect(handle.boundsMm.size[1]).toBeCloseTo(50, 2);
  expect(handle.boundsMm.size[2]).toBeCloseTo(23.094, 2);
  // The viewer maps canonical GLB into Tau's Z-up world before reporting physical bounds for the label.
  await expect(page.getByLabel('Model dimensions', { exact: true })).toHaveText('X 20 · Y 23.09 · Z 50 mm');

  // These formats use the browser Assimp worker; STEP is a faceted conversion of the authored SCAD mesh.
  expect(await page.evaluate(() => globalThis.crossOriginIsolated)).toBe(false);
  const exportConverted = async (format: '3mf' | 'step', label: string): Promise<Uint8Array<ArrayBuffer>> => {
    await chooseOption(page, 'Export format', label);
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 120_000 }),
      page.getByRole('button', { name: 'Export', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(format === '3mf' ? /\.3mf$/u : /\.(?:step|stp)$/u);
    const filename = await download.path();
    if (!filename) {
      throw new Error(`No stamp ${format.toUpperCase()} download was written.`);
    }
    await expect(page.getByRole('alert')).toHaveCount(0);
    return new Uint8Array(await readFile(filename));
  };
  const threeMf = await exportConverted('3mf', '3MF');
  expect(validateThreeMfStructure(threeMf)['triangles']).toBeGreaterThan(0);
  const step = await exportConverted('step', 'STEP (faceted)');
  expect(validateStepStructure(step)['surfaces']).toBeGreaterThan(0);

  const parametersPanel = page.getByRole('complementary', { name: 'Model parameters' });
  await expect(parametersPanel.getByRole('link', { name: 'Project source and attribution' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Uploaded files stay in this browser');
});

test('Replicad Stamp uses styled controls and preserves a hole in uploaded artwork', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/stamp/?variant=replicad&p=1.raw.e30');
  await waitForModel(page);
  const component = page.getByRole('combobox', { name: 'Component', exact: true });
  const style = page.getByRole('combobox', { name: /Select for SVG style/iu });
  await expect(component).toHaveText('Stamp');
  await expect(style).toHaveText('negative');
  const input = page.getByLabel('Artwork (SVG)', { exact: true });
  await input.setInputFiles({
    name: 'ring.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="M0 0H80V80H0Z M20 20V60H60V20Z"/></svg>',
    ),
  });
  await expect(page.getByText('ring.svg', { exact: true })).toBeVisible();
  await waitForModel(page);
  const stroke = page.getByRole('spinbutton', { name: 'Input for SVG Stroke Width', exact: true });
  await stroke.fill('0');
  await stroke.press('Enter');
  await waitForModel(page);
  const negative = await exportStampGeometry(page);
  await style.click();
  await page.getByRole('option', { name: 'positive', exact: true }).click();
  await waitForModel(page);
  const positive = await exportStampGeometry(page);
  // The 10 × 10 mm square has a 5 × 5 mm hole. Each style changes 2.5 mm of face height.
  expect(positive.signedVolumeMm3 - negative.signedVolumeMm3).toBeCloseTo(2 * 2.5 * (100 - 25), 0);
  await component.click();
  await page.getByRole('option', { name: 'Handle', exact: true }).click();
  await waitForModel(page);
  await expect(page.getByLabel('Model dimensions', { exact: true })).toHaveText('X 20 · Y 23.09 · Z 50 mm');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Parameters', exact: true }).click();
  await expect(component).toBeVisible();
  const [picker, upload] = await Promise.all([component.boundingBox(), input.locator('..').boundingBox()]);
  expect(picker?.width).toBeGreaterThan(200);
  expect(upload?.width).toBe(picker?.width);
  expect(upload?.height).toBe(picker?.height);
  await component.click();
  await expect(page.getByRole('option', { name: 'Stamp', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(component).toBeFocused();
});

test('PET lower-module controls retain edits and honor presets', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/pet-bottle-opener/');
  await waitForModel(page);
  const panel = page.getByRole('complementary', { name: 'Model parameters' });
  await expect(panel.getByText('Handle hole Ø (mm)', { exact: true })).toHaveCount(0);
  await expect(panel.getByText('Module spacing (mm)', { exact: true })).toHaveCount(0);
  await expect(panel.getByText('Neck width (mm)', { exact: true })).toHaveCount(0);
  const module = panel.getByRole('combobox', { name: 'Select for Module', exact: true });
  await expect(module).toHaveText('None');
  await page.getByRole('combobox', { name: 'Preset', exact: true }).click();
  await page.getByRole('option', { name: 'Thin handle', exact: true }).click();
  await waitForModel(page);
  await expect(panel.getByText('Handle hole Ø (mm)', { exact: true })).toBeVisible();
  await expect(panel.getByText('Handle radius (mm)', { exact: true })).toBeVisible();
  await expect(panel.getByText('Module spacing (mm)', { exact: true })).toBeVisible();
  await expect(panel.getByText('Neck width (mm)', { exact: true })).toBeVisible();
  await expect(panel.getByText('Second opener size', { exact: true })).toHaveCount(0);
  const hole = panel.getByRole('spinbutton', { name: 'Input for Handle hole Ø (mm)', exact: true });
  await expect(hole).toHaveValue('25');
  await hole.fill('27');
  await hole.press('Enter');
  await expect(hole).toHaveValue('27');
  await waitForModel(page);
  await module.click();
  await page.getByRole('option', { name: 'None', exact: true }).click();
  await expect(panel.getByText('Handle hole Ø (mm)', { exact: true })).toHaveCount(0);
  await expect(panel.getByText('Neck width (mm)', { exact: true })).toHaveCount(0);
  await module.click();
  await page.getByRole('option', { name: 'Handle', exact: true }).click();
  await expect(hole).toHaveValue('27');
  await waitForModel(page);
  await page.getByRole('combobox', { name: 'Preset', exact: true }).click();
  await page.getByRole('option', { name: 'Dual opener (smaller)', exact: true }).click();
  await waitForModel(page);
  await expect(panel.getByText('Second opener size', { exact: true })).toBeVisible();
  await expect(panel.getByText('Second cap diameter (mm)', { exact: true })).toBeVisible();
  await expect(panel.getByRole('spinbutton', { name: 'Input for Second cap diameter (mm)', exact: true })).toHaveValue(
    '19',
  );
  await expect(panel.getByText('Module spacing (mm)', { exact: true })).toBeVisible();
  await expect(panel.getByText('Neck width (mm)', { exact: true })).toBeVisible();
  await expect(panel.getByText('Handle hole Ø (mm)', { exact: true })).toHaveCount(0);
});

test('ScanRuler mobile plate follows the job and excludes inspection hardware', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/scanruler/');
  await waitForPreview(page);
  await page.getByRole('button', { name: 'Parameters', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Preset', exact: true })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Setup' })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'DJI Pocket holder' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Phone mount' })).not.toBeChecked();
  await expect(page.getByText(/Hybrid tree/u)).toHaveCount(0);
  await chooseOption(page, 'Arms', 'Top dovetail');
  await expect(page.getByRole('combobox', { name: 'Groove opening' })).toHaveCount(0);
  await chooseOption(page, 'Arms', 'Side dovetail');
  const filter = page.getByRole('searchbox', { name: 'Filter parameters…' });
  await filter.fill('groove');
  await expect(page.getByRole('combobox', { name: 'Arm lock' })).toHaveCount(0);
  await chooseOption(page, 'Groove opening', 'Rear edge');
  await page.getByRole('button', { name: 'Clear search', exact: true }).click();
  await expect(filter).toHaveValue('');
  await chooseOption(page, 'Nut standard', 'Measured nut');
  const flats = page.getByRole('spinbutton', { name: 'Across flats (mm)' });
  await expect(flats).toHaveValue('5.5');
  await flats.fill('5.65');
  await flats.press('Enter');
  await expect.poll(() => readGalleryLocation(new URL(page.url())).parameters['af']).toBe(5.65);
  await chooseOption(page, 'Clearance per flat', '0.20 mm');
  expect(readGalleryLocation(new URL(page.url())).parameters['gap']).toBe(0.2);
  await chooseOption(page, 'Arms', 'Handle arms');
  await expect(page.getByRole('combobox', { name: 'Groove opening' })).toHaveCount(0);
  await chooseOption(page, 'Arm lock', 'Heat-set insert');
  await expect(flats).toHaveCount(0);
  await chooseOption(page, 'Print plate', 'Fit test');
  await chooseOption(page, 'Inspect', 'Joint section');
  await page.getByRole('button', { name: 'Share & export' }).click();
  const sheet = page.getByRole('dialog', { name: 'Share & export' });
  const plate = sheet.getByRole('combobox', { name: 'Plate preset' });
  await expect(plate).toHaveText('P1S · Handle arms · Fit test', { timeout: 90_000 });
  const download = async () => {
    const pending = page.waitForEvent('download');
    await sheet.getByRole('button', { name: 'Export', exact: true }).click();
    const file = await pending;
    return unzipSync(new Uint8Array(await readFile(await file.path())));
  };
  const archive = await download();
  expect(strFromU8(archive['Metadata/project_settings.config']!)).toContain('normal(manual)');
  const mesh = strFromU8(archive['3D/3dmodel.model']!);
  expect(mesh.match(/<item /gu)).toHaveLength(2);
  expect(mesh).toContain('paint_supports="4"');
  await plate.click();
  await page.getByRole('option', { name: 'Geometry only' }).click();
  const plain = await download();
  expect(plain['Metadata/project_settings.config']).toBeUndefined();
  expect(strFromU8(plain['3D/3dmodel.model']!)).not.toContain('paint_supports');
});

test('ScanRuler keeps only the chosen H2S parts when sharing and exporting an assembly', async ({ page }) => {
  await page.goto('/scanruler/?p=1.raw.eyJsYXlvdXQiOiJyaWcifQ');
  await waitForModel(page);
  const panel = page.getByRole('complementary', { name: 'Model parameters' });
  const part = (name: string) => panel.getByRole('switch', { name, exact: true });
  const plate = page.getByRole('button', { name: 'Plate preset' });
  await expect(plate).toHaveText('H2S · Rig · 5 parts');
  await expect(panel.getByRole('combobox', { name: 'Bar type' })).toHaveText('Adjustable');
  await expect(part('Phone mount')).toBeChecked();
  await expect(part('DJI Pocket holder')).not.toBeChecked();
  await part('DJI Pocket holder').click();
  await expect(plate).toHaveText('H2S · Rig · 6 parts');
  await chooseOption(page, 'Holder side', 'Right');
  await expect(panel.getByRole('combobox', { name: /^(Preset|Print plate)$/u })).toHaveCount(0);
  await expect(panel.getByText(/tooth comb/iu)).toHaveCount(0);
  await part('Left handle').click();
  await part('Handles').click();
  await expect(part('Right handle')).toHaveCount(0);
  await expect(panel.getByText('Handle hardware')).toHaveCount(0);
  await part('Phone mount').click();
  await part('Tripod nut keeper').click();
  await part('DJI Pocket holder').click();
  await expect(panel.getByRole('combobox', { name: 'Holder side' })).toHaveCount(0);
  await expect(part('Crossbar')).toBeDisabled();
  await expect(panel.getByRole('combobox', { name: 'Inspect' })).toHaveCount(0);
  await expect(plate).toHaveText('H2S · Crossbar');
  await part('Phone mount').click();
  await part('DJI Pocket holder').click();
  await part('Tripod nut keeper').click();
  await chooseOption(page, 'Inspect', 'Exploded assembly');
  await page.reload();
  await waitForModel(page);
  await expect(part('Handles')).not.toBeChecked();
  await expect(part('Left handle')).toHaveCount(0);
  await expect(panel.getByRole('combobox', { name: 'Inspect' })).toHaveText('Exploded assembly');
  await expect(panel.getByRole('combobox', { name: 'Holder side' })).toHaveText('Right');
  await expect(plate).toHaveText('H2S · Rig · 4 parts');

  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await pending;
  const project = unzipSync(new Uint8Array(await readFile(await file.path())));
  const mesh = strFromU8(project['3D/3dmodel.model']!);
  expect(mesh.match(/<item /gu)).toHaveLength(4);
  expect(mesh).toContain('Crossbar');
  expect(mesh).toContain('Phone mount');
  expect(mesh).toContain('DJI Pocket holder');
  expect(mesh).toContain('Tripod nut keeper');
  expect(mesh).not.toMatch(/Clamp screw|name="Tripod nut"|handle|tooth comb/u);
  expect(mesh).toContain('paint_supports="4"');
  expect(project['Metadata/layer_config_ranges.xml']).toBeUndefined();
  const settings: unknown = JSON.parse(strFromU8(project['Metadata/project_settings.config']!));
  expect(settings).toHaveProperty('printer_settings_id', 'Bambu Lab H2S 0.4 nozzle');
  expect(settings).toHaveProperty('filament_settings_id', ['Generic PETG @BBL H2S']);

  await part('Tripod nut keeper').click();
  await part('Crossbar').click();
  await part('Phone mount').click();
  await expect(part('DJI Pocket holder')).toBeDisabled();
  await expect(page.getByLabel('Model dimensions', { exact: true })).toHaveText('X 44 · Y 32 · Z 49 mm');
  await part('Handles').click();
  await expect(part('Left handle')).not.toBeChecked();
  await expect(part('Right handle')).toBeChecked();
  await chooseOption(page, 'Bar type', 'Fixed · 160 mm');
  await expect(part('DJI Pocket holder')).toBeChecked();
  await expect(part('Phone mount')).not.toBeChecked();
  await chooseOption(page, 'Arms', 'Original parts');
  await expect(panel.getByRole('combobox', { name: 'Print plate' })).toHaveText('Midfoot');
  await part('Customize fasteners').click();
  const face = panel.getByRole('combobox', { name: 'Face pair · 16.5 mm' });
  await expect(face).toHaveText('Dovetail nut carrier');
  await part('Phone mount').click();
  await expect(face).toHaveCount(0);
  await chooseOption(page, 'Bar type', 'Adjustable');
  await expect(part('Left handle')).not.toBeChecked();
  await expect(part('Phone mount')).toBeChecked();
  await expect(part('DJI Pocket holder')).toBeChecked();
  await expect(plate).toHaveText('H2S · Rig · 3 parts');
});

test('ScanRuler prints the Pocket holder in a resized bar and remembers the attachment', async ({ page }) => {
  await page.goto('/scanruler/?p=1.raw.eyJsYXlvdXQiOiJyaWciLCJyaWdQb2NrZXQiOnRydWUsInZpZXciOiJhc3NlbWJseSJ9');
  await waitForModel(page);
  const panel = page.getByRole('complementary', { name: 'Model parameters' });
  const length = panel.getByRole('spinbutton', { name: 'Length (mm)' });
  const plate = page.getByRole('button', { name: 'Plate preset' });
  const fasteners = panel.getByText(/M5 × 20/u);
  await expect(length).toHaveValue('210');
  await expect(fasteners).toBeVisible();
  await chooseOption(page, 'Attachment', 'Built-in');
  await expect(panel.getByRole('switch', { name: 'Crossbar' })).toBeDisabled();
  await expect(plate).toHaveText('H2S · Rig · 5 parts');
  await expect(fasteners).toHaveCount(0);
  await chooseOption(page, 'Holder side', 'Right');
  await length.fill('240');
  await length.press('Enter');
  await expect.poll(() => readGalleryLocation(new URL(page.url())).parameters['barLength']).toBe(240);
  await page.reload();
  await waitForModel(page);
  await expect(length).toHaveValue('240');
  await expect(panel.getByRole('combobox', { name: 'Attachment' })).toHaveText('Built-in');
  await expect(panel.getByText(/centers are 81 mm/u)).toBeVisible();
  const gap = panel.getByRole('spinbutton', { name: 'Mount gap (mm)' });
  const auto = panel.getByRole('switch', { name: 'Auto gap' });
  await expect(auto).toBeChecked();
  await expect(gap).toHaveValue('29');
  await gap.fill('50');
  await gap.press('Enter');
  await expect(auto).not.toBeChecked();
  await expect(panel.getByText(/centers are 102 mm/u)).toBeVisible();
  await length.fill('196.12');
  await length.press('Enter');
  await expect(gap).toHaveValue('29.12');
  await expect.poll(() => readGalleryLocation(new URL(page.url())).parameters['mountGap']).toBe(29.12);
  await page.reload();
  await waitForModel(page);
  await expect(gap).toHaveValue('29.12');
  await expect(panel.getByText(/120.12 mm from the right end/u)).toBeVisible();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await pending;
  const project = unzipSync(new Uint8Array(await readFile(await file.path())));
  const model = strFromU8(project['3D/3dmodel.model']!);
  expect(model.match(/<item /gu)).toHaveLength(5);
  expect(model).toContain('name="Crossbar with DJI Pocket holder"');
  expect(model).not.toContain('name="DJI Pocket holder"');
  // The phone and tripod share an axis. Measure the keeper seat in the
  // printed bar, 196.12 − 39 − (22 + 29.12 + 30) = 76 mm from the left.
  const bar = model.slice(0, model.indexOf('</object>'));
  const seat = [...bar.matchAll(/<vertex x="([^"]+)" y="[^"]+" z="([^"]+)"/gu)]
    .filter((vertex) => Math.abs(Number(vertex[2]) - 7.6) < 0.001)
    .map((vertex) => Number(vertex[1]));
  expect((Math.min(...seat) + Math.max(...seat)) / 2).toBeCloseTo(76, 2);
  await chooseOption(page, 'Attachment', 'Bolt-on');
  await expect(fasteners).toBeVisible();
  await expect(plate).toHaveText('H2S · Rig · 6 parts');
  await expect(gap).toHaveValue('29.12');
  await auto.click();
  await expect(gap).toHaveValue('7.06');
  await panel.getByRole('switch', { name: 'Phone mount' }).click();
  await expect(gap).toHaveCount(0);
});
