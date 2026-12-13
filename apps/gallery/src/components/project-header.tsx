import { memo, useCallback, useSyncExternalStore } from 'react';
import { Download, LayoutGrid } from 'lucide-react';
import type { PlatePreset } from '@taucad/publish-ui/components/print/plate-preset';
import { PlatePresets } from '@taucad/publish-ui/components/print/plate-presets';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@taucad/ui/components/dialog';
import { Button } from '@taucad/ui/components/button';
import { Heading } from '@taucad/ui/components/heading';
import type {
  GalleryExportFormat,
  GalleryFiles,
  GalleryProject,
  GalleryVariant,
  GalleryVariantId,
} from '#catalog/types.js';
import { navigate } from '#sharing/location.js';
import { ShareDialog } from '#components/share-dialog.jsx';
import { SourceDialog } from '#components/source-dialog.jsx';
import { ThemeToggle } from '#components/theme.jsx';

const compactLayout = '(width < 80rem)';
const isCompact = (): boolean =>
  typeof globalThis.matchMedia === 'function' && globalThis.matchMedia(compactLayout).matches;
const subscribeToLayout = (notify: () => void): (() => void) => {
  if (typeof globalThis.matchMedia !== 'function') {
    return () => undefined;
  }
  const media = globalThis.matchMedia(compactLayout);
  media.addEventListener('change', notify);
  return () => {
    media.removeEventListener('change', notify);
  };
};

export const ProjectHeader = memo(
  ({
    project,
    variant,
    variantId,
    files,
    shareUrl,
    hasUploads,
    exportError,
    formats,
    selectedFormat,
    isBusy,
    isExporting,
    isReady,
    platePreset,
    builtIn,
    onPlateChange,
    onFormatChange,
    onExport,
    onSwitchVariant,
  }: {
    readonly project: GalleryProject;
    readonly variant?: GalleryVariant;
    readonly variantId: string;
    readonly files: GalleryFiles;
    readonly shareUrl: string;
    readonly exportError?: string;
    readonly hasUploads: boolean;
    readonly formats: readonly GalleryExportFormat[];
    readonly selectedFormat?: GalleryExportFormat;
    readonly isBusy: boolean;
    readonly isExporting: boolean;
    readonly isReady: boolean;
    readonly platePreset: PlatePreset | undefined;
    readonly builtIn?: { readonly name: string; readonly summary: string; readonly active: boolean };
    readonly onPlateChange: (preset: PlatePreset | undefined, useBuiltIn?: boolean) => void;
    readonly onFormatChange: (format: string) => void;
    readonly onExport: () => Promise<void>;
    readonly onSwitchVariant: (variant: GalleryVariantId) => void;
  }): React.JSX.Element => {
    const isScad = variant?.kernel === 'openscad' || variant?.kernel === 'openrscad';
    const backToGallery = useCallback((event: React.MouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      navigate('/');
    }, []);
    const changeFormat = useCallback(
      (event: React.ChangeEvent<HTMLSelectElement>) => {
        onFormatChange(event.target.value);
      },
      [onFormatChange],
    );
    const switchVariant = useCallback(
      (event: React.MouseEvent<HTMLButtonElement>) => {
        const variant = project.variants.find((item) => item.id === event.currentTarget.dataset['variant']);
        if (variant) {
          onSwitchVariant(variant.id);
        }
      },
      [project.variants, onSwitchVariant],
    );
    const compact = useSyncExternalStore(subscribeToLayout, isCompact, () => false);
    const plateControls =
      selectedFormat === '3mf' ? (
        <PlatePresets builtIn={builtIn} value={platePreset} onChange={onPlateChange} />
      ) : undefined;
    const exportControls = (
      <div className='grid w-full grid-cols-2 items-center gap-2 xl:w-58'>
        <label className='sr-only' htmlFor='gallery-export-format'>
          Export format
        </label>
        <select
          id='gallery-export-format'
          value={selectedFormat ?? ''}
          onChange={changeFormat}
          className='gallery-select h-11 w-full px-2 xl:h-8 xl:min-h-8 xl:text-xs'
          disabled={formats.length === 0 || isBusy || isExporting}
        >
          {formats.length > 0 ? (
            formats.map((format) => (
              <option key={format} value={format}>
                {format === 'step' && isScad ? 'STEP (faceted)' : format.toUpperCase()}
              </option>
            ))
          ) : (
            <option value=''>Format</option>
          )}
        </select>
        <Button
          size={compact ? 'touch' : 'sm'}
          onClick={onExport}
          disabled={!isReady || isExporting || !selectedFormat}
        >
          <Download aria-hidden />
          {isExporting ? 'Exporting…' : 'Export'}
        </Button>
        {compact && plateControls ? <div className='col-span-2 min-w-0'>{plateControls}</div> : null}
      </div>
    );
    return (
      <header className='flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-3 py-2'>
        <div className='flex min-w-0 flex-1 items-center gap-2 max-sm:basis-full'>
          <Button asChild variant='outline' size='icon'>
            <a href='/' onClick={backToGallery} aria-label='Back to gallery'>
              <LayoutGrid aria-hidden />
            </a>
          </Button>
          <Heading level={1} variant='item' className='min-w-0 flex-1'>
            {project.title}
          </Heading>
          {compact ? (
            <ShareDialog
              title={project.title}
              url={shareUrl}
              hasUploads={hasUploads}
              exportControls={exportControls}
              exportError={exportError}
            />
          ) : null}
        </div>
        <div className='flex max-w-full flex-wrap items-center gap-2'>
          <ThemeToggle />
          {import.meta.env['VITE_GALLERY_CODE_MODE'] === 'true' ? (
            <SourceDialog project={project} entry={variant?.entry} currentFiles={files} />
          ) : null}
          {compact ? null : <ShareDialog title={project.title} url={shareUrl} hasUploads={hasUploads} />}
        </div>
        <div className='flex max-w-full flex-wrap items-center gap-2'>
          {project.variants.length > 1 ? (
            <div role='group' aria-label='Kernel variant' className='flex max-w-full flex-wrap gap-1'>
              {project.variants.map((item) => (
                <Button
                  key={item.id}
                  data-variant={item.id}
                  variant={item.id === variantId ? 'secondary' : 'ghost'}
                  size='sm'
                  className={item.id === variantId ? undefined : 'border border-transparent'}
                  aria-pressed={item.id === variantId}
                  onClick={switchVariant}
                >
                  <span className='sm:hidden'>{item.shortLabel}</span>
                  <span className='max-sm:hidden'>{item.label}</span>
                </Button>
              ))}
            </div>
          ) : (
            <span className='text-xs text-muted-foreground'>{variant?.label ?? '3D model'}</span>
          )}
          {!compact && plateControls ? (
            <Dialog>
              <DialogTrigger asChild>
                <Button variant='outline' size='sm' disabled={isExporting} aria-label='Plate preset'>
                  <span className='max-w-44 truncate'>
                    {builtIn?.active ? builtIn.name : (platePreset?.name ?? 'Plate preset')}
                  </span>
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogTitle>3MF export</DialogTitle>
                <DialogDescription>Choose print settings for this model or export geometry only.</DialogDescription>
                {plateControls}
              </DialogContent>
            </Dialog>
          ) : null}
          {compact ? null : exportControls}
        </div>
      </header>
    );
  },
);
