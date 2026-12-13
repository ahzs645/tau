import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { ExportFile } from '@taucad/types';
import { plateInfoPath } from '#components/print/plate-preset.js';
import type { PlatePreset } from '#components/print/plate-preset.js';

// 3MF stores three basis vectors and a translation, in that order.
const rotations: Record<PlatePreset['face'], readonly number[]> = {
  '-Z': [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
  '+Z': [1, 0, 0, 0, -1, 0, 0, 0, -1, 0, 0, 0],
  '-Y': [1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, 0],
  '+Y': [1, 0, 0, 0, 0, -1, 0, 1, 0, 0, 0, 0],
  '-X': [0, 0, 1, 0, 1, 0, -1, 0, 0, 0, 0, 0],
  '+X': [0, 0, -1, 0, 1, 0, 1, 0, 0, 0, 0, 0],
};

const compose = (parent: readonly number[], element: Element): number[] => {
  const local = element.getAttribute('transform')?.trim().split(/\s+/u).map(Number) ?? rotations['-Z'];
  if (local.length !== 12 || !local.every((value) => Number.isFinite(value))) {
    throw new Error('The 3MF model has an invalid placement.');
  }
  return local.map((_, index) => {
    const axis = index % 3;
    const base = index - axis;
    return (
      parent[axis]! * local[base]! +
      parent[axis + 3]! * local[base + 1]! +
      parent[axis + 6]! * local[base + 2]! +
      (base === 9 ? parent[axis + 9]! : 0)
    );
  });
};

const parse = (data: Uint8Array<ArrayBuffer>): XMLDocument => {
  const document = new DOMParser().parseFromString(strFromU8(data), 'application/xml');
  if (document.doctype ?? document.querySelector('parsererror')) {
    throw new Error('The exported 3MF contains unsupported XML.');
  }
  return document;
};

const projectModel = (model: XMLDocument, preset: PlatePreset): string => {
  const root = model.documentElement;
  if ((root.getAttribute('unit') ?? 'millimeter') !== 'millimeter') {
    throw new Error('Set the 3MF export unit to millimeters to use a plate preset.');
  }
  const objects = new Map(
    [...root.querySelectorAll('resources > object')].map((element) => [element.getAttribute('id'), element]),
  );
  const items = [...root.querySelectorAll('build > item')];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  // Bound the actual instances, including transforms on nested components. Only the build
  // transforms are edited, so reused meshes and relative assembly positions stay intact.
  const measure = (element: Element, parent: readonly number[], depth: number): number[] => {
    const transform = compose(parent, element);
    const object = objects.get(element.getAttribute('objectid'));
    if (!object || depth > 64) {
      throw new Error('The 3MF has an unresolved component. Try a geometry-only export.');
    }
    for (const child of object.querySelectorAll('components > component')) {
      measure(child, transform, depth + 1);
    }
    for (const vertex of object.querySelectorAll('vertex')) {
      const x = Number(vertex.getAttribute('x'));
      const y = Number(vertex.getAttribute('y'));
      const z = Number(vertex.getAttribute('z'));
      for (let axis = 0; axis < 3; axis += 1) {
        const value = transform[axis]! * x + transform[axis + 3]! * y + transform[axis + 6]! * z + transform[axis + 9]!;
        min[axis] = Math.min(min[axis]!, value);
        max[axis] = Math.max(max[axis]!, value);
      }
    }
    return transform;
  };
  const transforms = items.map((item) => measure(item, rotations[preset.face], 0));
  const bed = preset.settings.printable_area.map((point) => point.split('x').map(Number));
  const shift = min.map((low, axis) => {
    const coordinates = bed.map((point) => point[axis] ?? 0);
    const start = Math.min(...coordinates);
    const end = axis === 2 ? Number(preset.settings.printable_height) : Math.max(...coordinates);
    const span = max[axis]! - low;
    if (!Number.isFinite(span) || !Number.isFinite(end - start) || span > end - start + 0.001) {
      throw new Error('Check the model size and orientation. It must fit on the selected plate without scaling.');
    }
    return axis === 2 ? -low : start + (end - start - span) / 2 - low;
  });
  const config = new DOMParser().parseFromString('<config/>', 'application/xml');
  const add = (parent: Element, tag: string, attributes: Record<string, string> = {}): Element => {
    const child = config.createElement(tag);
    for (const [key, value] of Object.entries(attributes)) {
      child.setAttribute(key, value);
    }
    parent.append(child);
    return child;
  };
  const meta = (parent: Element, key: string, value: string): Element => add(parent, 'metadata', { key, value });
  const instances = new Map<string, number>();
  const plate = config.createElement('plate');
  meta(plate, 'plater_id', '1');
  meta(plate, 'plater_name', preset.name);
  meta(plate, 'filament_maps', '1');
  for (const [index, item] of items.entries()) {
    const transform = transforms[index]!;
    item.setAttribute('transform', transform.map((value, slot) => value + (shift[slot - 9] ?? 0)).join(' '));
    const id = item.getAttribute('objectid')!;
    const count = instances.get(id) ?? 0;
    if (count === 0) {
      const entry = add(config.documentElement, 'object', { id });
      meta(entry, 'name', objects.get(id)?.getAttribute('name') ?? `Part ${id}`);
      meta(entry, 'extruder', '1');
    }
    instances.set(id, count + 1);
    const instance = add(plate, 'model_instance');
    meta(instance, 'object_id', id);
    meta(instance, 'instance_id', String(count));
    meta(instance, 'identify_id', String(index + 1));
  }
  config.documentElement.append(plate);
  root.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:BambuStudio', 'http://schemas.bambulab.com/package/2021');
  // Studio only loads the plate profile when Application names its project format.
  const { version } = preset.settings;
  const compatibility = version && /^\d+\.\d+\.\d+\.\d+$/u.test(version) ? version : '02.06.00.51';
  for (const [key, text] of [
    ['Application', `BambuStudio-${compatibility}`],
    ['BambuStudio:3mfVersion', '1'],
  ] as const) {
    const metadata =
      root.querySelector(`metadata[name="${key}"]`) ?? model.createElementNS(root.namespaceURI, 'metadata');
    metadata.setAttribute('name', key);
    metadata.textContent = text;
    root.prepend(metadata);
  }
  return new XMLSerializer().serializeToString(config);
};

/** Apply a trusted plate profile to the current Tau geometry before either export destination. */
export function applyPlatePreset<T extends Pick<ExportFile, 'name' | 'bytes'>>(
  files: readonly T[],
  preset: PlatePreset,
): T[] {
  const path = '3D/3dmodel.model';
  const typesPath = '[Content_Types].xml';
  const file = files[0];
  if (files.length !== 1 || !file?.name.toLowerCase().endsWith('.3mf')) {
    throw new Error('This export did not produce a single 3MF model.');
  }
  const archive = unzipSync(file.bytes);
  if (!archive[path] || !archive[typesPath] || Object.keys(archive).some((name) => /\.gcode$/iu.test(name))) {
    throw new Error('Choose an unsliced 3MF model to use a plate preset.');
  }
  const model = parse(archive[path]);
  const types = parse(archive[typesPath]);
  const serializer = new XMLSerializer();
  if (!types.querySelector('Default[Extension="config"]')) {
    const config = types.createElementNS(types.documentElement.namespaceURI, 'Default');
    config.setAttribute('Extension', 'config');
    config.setAttribute('ContentType', 'application/octet-stream');
    types.documentElement.append(config);
  }
  archive['Metadata/model_settings.config'] = strToU8(projectModel(model, preset));
  archive['Metadata/project_settings.config'] = strToU8(JSON.stringify(preset.settings));
  archive[plateInfoPath] = strToU8(JSON.stringify({ name: preset.name, face: preset.face }));
  archive[typesPath] = strToU8(serializer.serializeToString(types));
  archive[path] = strToU8(serializer.serializeToString(model));
  return [{ ...file, bytes: Uint8Array.from(zipSync(archive, { level: 4 })) }];
}
