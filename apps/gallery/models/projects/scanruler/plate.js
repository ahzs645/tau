import { zipSync, strToU8 } from 'fflate';
import { profile, gripSupport } from './process.js';
const xml = '<?xml version="1.0" encoding="UTF-8"?>';
export function plate(pieces, layout, job, bambu, name, rigSettings) {
  const objects = [],
    items = [],
    settings = [],
    instances = [];
  const title =
    layout === 'original' || layout === 'rig'
      ? name
      : job === 'set'
        ? 'Print set'
        : job === 'fit'
          ? 'Joint fit'
          : 'Clearance gauges';
  for (const { key, pos, idx, offset, paint: supports } of pieces) {
    const id = objects.length + 1,
      vs = [],
      fs = [];
    for (let i = 0; i < pos.length; i += 3)
      vs.push('<vertex x="' + pos[i] + '" y="' + pos[i + 1] + '" z="' + pos[i + 2] + '"/>');
    for (let i = 0; i < idx.length; i += 3) {
      const paint =
        bambu &&
        (supports?.[i / 3] === 4 ||
          (layout === 'handles' && gripSupport(key, job, pos, 3 * idx[i], 3 * idx[i + 1], 3 * idx[i + 2])));
      fs.push(
        '<triangle v1="' +
          idx[i] +
          '" v2="' +
          idx[i + 1] +
          '" v3="' +
          idx[i + 2] +
          '"' +
          (paint ? ' paint_supports="4"' : '') +
          '/>',
      );
    }
    objects.push(
      '<object type="model" id="' +
        id +
        '" name="' +
        key +
        '"><mesh><vertices>' +
        vs.join('') +
        '</vertices><triangles>' +
        fs.join('') +
        '</triangles></mesh></object>',
    );
    items.push('<item objectid="' + id + '" transform="1 0 0 0 1 0 0 0 1 ' + offset.join(' ') + '"/>');
    const name = '<metadata key="name" value="' + key + '"/>';
    settings.push(
      '<object id="' +
        id +
        '">' +
        name +
        '<metadata key="extruder" value="1"/><metadata face_count="' +
        fs.length +
        '"/><part id="' +
        id +
        '" subtype="normal_part">' +
        name +
        '</part></object>',
    );
    instances.push(
      '<model_instance><metadata key="object_id" value="' +
        id +
        '"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="' +
        id +
        '"/></model_instance>',
    );
  }
  if (!items.length) throw Error('No parts for this plate');
  const meta = bambu
    ? '<metadata name="Application">BambuStudio-' +
      (rigSettings ? '02.09.02.65' : '02.06.00.51') +
      '</metadata><metadata name="BambuStudio:3mfVersion">1</metadata>'
    : '';
  const ns = bambu ? ' xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"' : '';
  const config = bambu ? '<Default Extension="config" ContentType="application/octet-stream"/>' : '';
  const files = {
    '[Content_Types].xml': strToU8(
      xml +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>' +
        (bambu && rigSettings ? '<Default Extension="xml" ContentType="application/xml"/>' : '') +
        config +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      xml +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    ),
    '3D/3dmodel.model': strToU8(
      xml +
        '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"' +
        ns +
        '>' +
        meta +
        '<metadata name="Title">' +
        title +
        '</metadata><resources>' +
        objects.join('') +
        '</resources><build>' +
        items.join('') +
        '</build></model>',
    ),
  };
  if (bambu) {
    files['Metadata/tau_plate.config'] = strToU8(JSON.stringify({ name, face: '-Z' }));
    files['Metadata/project_settings.config'] = rigSettings ?? strToU8(JSON.stringify(profile(layout, job)));
    if (rigSettings) {
      // The same first 2 mm on every part lands layers at the tooth, web and ridge heights.
      const ranges = pieces.map(
        (_, i) =>
          '<object id="' +
          (i + 1) +
          '"><range min_z="0.2" max_z="0.8"><option opt_key="layer_height">0.1</option></range>' +
          '<range min_z="0.8" max_z="2"><option opt_key="layer_height">0.15</option></range></object>',
      );
      files['Metadata/layer_config_ranges.xml'] = strToU8(xml + '<objects>' + ranges.join('') + '</objects>');
    }
    files['Metadata/model_settings.config'] = strToU8(
      xml +
        '<config>' +
        settings.join('') +
        '<plate><metadata key="plater_id" value="1"/><metadata key="plater_name" value="' +
        title +
        '"/><metadata key="locked" value="false"/><metadata key="filament_maps" value="1"/>' +
        instances.join('') +
        '</plate></config>',
    );
  }
  return zipSync(files, { level: 4 });
}
