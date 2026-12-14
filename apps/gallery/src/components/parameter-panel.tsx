import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw, Upload } from 'lucide-react';
import { ParameterSelect } from '@taucad/viewer/parameters/parameter-select';
import { Parameters } from '@taucad/viewer/parameters/parameters';
import { Button } from '@taucad/ui/components/button';
import { Heading } from '@taucad/ui/components/heading';
import { Skeleton } from '@taucad/ui/components/skeleton';
import type {
  GalleryComponents,
  GalleryFiles,
  GalleryProject,
  GalleryUpload,
  GalleryVariant,
  GalleryVariantId,
} from '#catalog/types.js';
import type { GalleryParameterDescription } from '#runtime.js';
import { ModelControls } from '#components/model-controls.jsx';
import { ParameterPresets } from '#components/parameter-presets.jsx';
import type { UploadedAsset, UploadedAssets } from '#components/use-gallery-model.js';
import { errorMessage } from '#components/download.js';
import { projectGalleryParameters } from '#components/parameter-presentation.js';

const units: React.ComponentProps<typeof Parameters>['units'] = { length: { displaySymbol: 'mm' } };
const parameterEdit: React.ComponentProps<typeof Parameters>['parameterEdit'] = { kind: 'transient' };

const componentValue = (
  components: GalleryComponents,
  parameters: Record<string, unknown>,
  projected: unknown,
): string => {
  const value = projected ?? parameters[components.parameter];
  return typeof value === 'string' ? value : (components.options[0]?.value ?? '');
};

const imageMimeTypes: Readonly<Record<string, string>> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
};

const UploadField = memo(
  ({
    slot,
    asset,
    original,
    onUpload,
    onReset,
  }: {
    readonly slot: GalleryUpload;
    readonly asset?: UploadedAsset;
    readonly original?: Uint8Array<ArrayBuffer>;
    readonly onUpload: (slot: GalleryUpload, asset: UploadedAsset) => void;
    readonly onReset: (slot: GalleryUpload) => void;
  }): React.JSX.Element => {
    const [error, setError] = useState<string>();
    const [busy, setBusy] = useState(false);
    const [previewUrl, setPreviewUrl] = useState<string>();
    const bytes = asset?.bytes ?? original;
    const mimeType = asset?.mimeType.startsWith('image/')
      ? asset.mimeType
      : imageMimeTypes[(asset?.name ?? slot.filePath).split('.').at(-1)?.toLowerCase() ?? ''];
    useEffect(() => {
      if (!bytes || !mimeType) {
        setPreviewUrl(undefined);
        return;
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
      setPreviewUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    }, [bytes, mimeType]);
    const choose = useCallback(
      async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file) {
          return;
        }
        setError(undefined);
        const accepted = slot.accept
          .split(',')
          .map((entry) => entry.trim().toLowerCase())
          .filter(Boolean);
        if (
          accepted.length > 0 &&
          !accepted.some((entry) =>
            entry.startsWith('.')
              ? file.name.toLowerCase().endsWith(entry)
              : entry.endsWith('/*')
                ? file.type.startsWith(entry.slice(0, -1))
                : file.type === entry,
          )
        ) {
          setError(`Choose a file matching ${slot.accept}.`);
          return;
        }
        if (file.size > (slot.maxBytes ?? 64 * 1024 * 1024)) {
          setError(`Choose a file smaller than ${Math.round((slot.maxBytes ?? 64 * 1024 * 1024) / 1024 / 1024)} MB.`);
          return;
        }
        setBusy(true);
        try {
          onUpload(slot, {
            name: file.name,
            bytes: new Uint8Array(await file.arrayBuffer()),
            mimeType: file.type || 'application/octet-stream',
          });
        } catch (error) {
          setError(errorMessage(error));
        } finally {
          setBusy(false);
        }
      },
      [onUpload, slot],
    );
    const reset = useCallback(() => {
      onReset(slot);
    }, [onReset, slot]);
    return (
      <div className='flex flex-col gap-2 border-t py-3'>
        <span className='text-sm font-medium'>{slot.label}</span>
        {slot.description ? <p className='text-xs text-muted-foreground'>{slot.description}</p> : null}
        <div className='flex w-full flex-col gap-2'>
          <label className='relative flex h-(--param-field-h) w-full cursor-action items-center gap-2 rounded-md border border-border/50 bg-muted px-2 text-sm text-muted-foreground hover:border-border hover:text-foreground has-[:focus-visible]:focus-outline'>
            <Upload aria-hidden className='size-4' />
            <span>{busy ? 'Reading file…' : asset ? 'Replace file' : 'Choose file'}</span>
            <input
              type='file'
              accept={slot.accept}
              aria-label={slot.label}
              disabled={busy}
              onChange={choose}
              className='absolute inset-0 w-full cursor-action opacity-0'
            />
          </label>
          {asset ? (
            <Button variant='ghost' size='touch' onClick={reset} aria-label={`Reset ${slot.label}`}>
              <RotateCcw aria-hidden />
              Reset
            </Button>
          ) : null}
        </div>
        <p className='text-xs break-all text-muted-foreground'>{asset ? asset.name : `Original: ${slot.filePath}`}</p>
        {previewUrl ? (
          <img
            src={previewUrl}
            alt={`${slot.label} artwork preview`}
            className='h-28 w-full rounded-md border bg-muted/30 object-contain p-2'
          />
        ) : null}
        {error ? (
          <p role='alert' className='text-sm'>
            {error}
          </p>
        ) : null}
      </div>
    );
  },
);

export const ParameterPanel = ({
  project,
  variant,
  parameters,
  parameterDescription,
  details,
  files,
  uploads,
  onChange,
  onReplace,
  onSwitchPreset,
  onUpload,
  onResetUpload,
}: {
  readonly project: GalleryProject;
  readonly variant?: GalleryVariant;
  readonly parameters: Record<string, unknown>;
  readonly parameterDescription?: GalleryParameterDescription;
  readonly details?: readonly string[];
  readonly files: GalleryFiles;
  readonly uploads: UploadedAssets;
  readonly onChange: (next: Record<string, unknown>, base: Record<string, unknown>) => void;
  readonly onReplace: (parameters: Record<string, unknown>) => void;
  readonly onSwitchPreset: (variant: GalleryVariantId, parameters: Record<string, unknown>) => void;
  readonly onUpload: (slot: GalleryUpload, asset: UploadedAsset) => void;
  readonly onResetUpload: (slot: GalleryUpload) => void;
}): React.JSX.Element => {
  const reset = useCallback(() => {
    onReplace(variant?.id === project.defaultVariantId ? project.initialParameters : {});
  }, [project, variant, onReplace]);
  const components = variant && project.components?.variantIds.includes(variant.id) ? project.components : undefined;
  const presentation = useMemo(
    () =>
      parameterDescription
        ? projectGalleryParameters(parameterDescription, parameters, components?.parameter)
        : undefined,
    [parameterDescription, parameters, components?.parameter],
  );
  const controls = parameterDescription?.controls;
  const presets = variant ? (
    <ParameterPresets
      key={JSON.stringify([project.id, variant.parameterGroup ?? variant.id])}
      project={project}
      variant={variant}
      isSetup={Boolean(controls)}
      defaults={parameterDescription?.defaultParameters ?? {}}
      parameters={parameters}
      onReplace={onReplace}
      onSwitchPreset={onSwitchPreset}
    />
  ) : null;
  return (
    <aside
      className='gallery-parameters flex min-h-0 min-w-0 flex-col overflow-y-auto border-l bg-background [--param-field-color-focus:var(--color-foreground)] [--param-field-color:var(--color-muted-foreground)] [--param-field-h:1.5rem] pointer-coarse:[--param-field-h:2.5rem]'
      aria-label='Model parameters'
    >
      <div className='flex w-full shrink-0 flex-col gap-2 px-3 py-2'>
        <div className='flex items-center justify-between gap-3'>
          <Heading level={2} variant='label'>
            Parameters
          </Heading>
          <Button variant='ghost' size='touch' onClick={reset} aria-label='Reset parameters'>
            <RotateCcw aria-hidden />
            Reset
          </Button>
        </div>
        {controls ? null : presets}
        {variant?.notes ? <p className='text-xs text-muted-foreground'>{variant.notes}</p> : null}
        {components ? (
          <div className='flex flex-col gap-1 text-sm'>
            <label htmlFor='gallery-component'>{components.label}</label>
            <div className='flex'>
              <ParameterSelect
                id='gallery-component'
                label={components.label}
                value={componentValue(components, parameters, presentation?.componentValue)}
                groups={[{ options: components.options }]}
                onChange={(value) => {
                  onReplace({ ...parameters, [components.parameter]: value });
                }}
              />
            </div>
          </div>
        ) : null}
        {project.uploads.map((slot) => (
          <UploadField
            key={slot.id}
            slot={slot}
            asset={uploads[slot.filePath]}
            original={files[slot.filePath]}
            onUpload={onUpload}
            onReset={onResetUpload}
          />
        ))}
      </div>
      {controls && presentation ? (
        <ModelControls
          controls={controls}
          defaults={presentation.defaultParameters}
          parameters={presentation.parameters}
          onReplace={onReplace}
          details={details}
        >
          {presets}
        </ModelControls>
      ) : presentation?.jsonSchema && parameterDescription?.parameterManifest ? (
        <div className='gallery-parameter-fields flex min-h-36 w-full flex-1 flex-col'>
          <Parameters
            className='min-h-0 flex-1'
            parameters={presentation.parameters}
            defaultParameters={presentation.defaultParameters}
            jsonSchema={presentation.jsonSchema}
            onParametersChange={onChange}
            parameterManifest={parameterDescription.parameterManifest}
            parameterEdit={parameterEdit}
            units={units}
            enableSearch
            isInitialExpanded
            presentation='embedded'
          />
        </div>
      ) : parameterDescription ? (
        <p className='px-4 pb-6 text-sm text-muted-foreground'>This model has no additional editable parameters.</p>
      ) : (
        <div role='status' aria-label='Loading model parameters' aria-busy='true' className='flex flex-col gap-4 p-4'>
          <Skeleton aria-hidden className='h-10 w-full' />
          <Skeleton aria-hidden className='h-10 w-full' />
          <Skeleton aria-hidden className='h-10 w-full' />
        </div>
      )}
    </aside>
  );
};
