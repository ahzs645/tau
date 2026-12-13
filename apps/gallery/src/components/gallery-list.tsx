import { memo, useCallback, useMemo, useState } from 'react';
import { ArrowUpRight, Box, Layers, Search, Tags, X } from 'lucide-react';
import { Button } from '@taucad/ui/components/button';
import { Heading } from '@taucad/ui/components/heading';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@taucad/ui/components/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@taucad/ui/components/select';
import { Input } from '@taucad/ui/components/input';
import { listPublicProjects } from '#catalog/catalog.js';
import type { GalleryProject } from '#catalog/types.js';
import { navigate } from '#sharing/location.js';
import { ThemeToggle } from '#components/theme.jsx';

const kernelLabel = (kernel: string): string =>
  kernel === 'openscad' || kernel === 'openrscad'
    ? 'OpenSCAD'
    : kernel === 'opencascade'
      ? 'OpenCASCADE'
      : kernel === 'replicad'
        ? 'Replicad'
        : kernel === 'manifold'
          ? 'Manifold'
          : kernel;
const projectKernels = (project: GalleryProject): string[] => [
  ...new Set(project.variants.map((variant) => variant.kernel)),
];

const GalleryCard = memo(
  ({
    project,
    onPreview,
  }: {
    readonly project: GalleryProject;
    readonly onPreview: (project: GalleryProject) => void;
  }): React.JSX.Element => {
    const open = useCallback(
      (event: React.MouseEvent<HTMLAnchorElement>) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }
        event.preventDefault();
        navigate(`/${encodeURIComponent(project.id)}`);
      },
      [project.id],
    );
    const preview = useCallback(() => {
      onPreview(project);
    }, [onPreview, project]);
    return (
      <article className='gallery-card group relative flex min-w-0 overflow-hidden rounded-lg border bg-background focus-within:border-foreground/30 hover:border-foreground/30'>
        <a
          href={`/${encodeURIComponent(project.id)}`}
          onClick={open}
          aria-label={`Open ${project.title}`}
          className='absolute inset-0 z-10 rounded-lg focus-visible:focus-outline'
        />
        <div className='gallery-card-media relative shrink-0 overflow-hidden bg-muted/30'>
          {project.imageUrl ? (
            <>
              <button
                type='button'
                onClick={preview}
                className='relative z-20 size-full focus-visible:focus-outline sm:hidden'
                aria-label={`Preview ${project.title}`}
              >
                <img src={project.imageUrl} alt={project.title} loading='lazy' className='size-full object-cover' />
              </button>
              <img src={project.imageUrl} alt='' loading='lazy' className='hidden size-full object-cover sm:block' />
            </>
          ) : (
            <div className='flex size-full items-center justify-center text-muted-foreground'>
              <Box aria-hidden className='size-10' />
            </div>
          )}
          <div className='pointer-events-none absolute top-2 right-2 flex gap-1 max-sm:hidden'>
            {projectKernels(project).map((engine) => (
              <span key={engine} className='rounded-sm border bg-background/90 px-1.5 py-0.5 text-xs'>
                {kernelLabel(engine)}
              </span>
            ))}
          </div>
        </div>
        <div className='pointer-events-none flex min-w-0 flex-1 flex-col p-3 sm:p-4'>
          <Heading level={2} variant='item' className='truncate text-sm'>
            {project.title}
          </Heading>
          <p className='mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground'>{project.description}</p>
          <div className='mt-auto flex items-center justify-between gap-2 pt-3 text-xs sm:pt-4'>
            <span className='truncate text-muted-foreground'>
              {[project.category, project.presets.length > 0 && `${project.presets.length} presets`]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <span className='flex items-center gap-1 text-primary'>
              <span className='max-sm:hidden'>Open</span>
              <ArrowUpRight aria-hidden className='size-4' />
            </span>
          </div>
        </div>
      </article>
    );
  },
);

function GalleryFilter({
  label,
  value,
  onChange,
  options,
  allLabel,
  icon,
  format = String,
  className,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly options: readonly string[];
  readonly allLabel: string;
  readonly icon: React.ReactNode;
  readonly format?: (value: string) => string;
  readonly className?: string;
}): React.JSX.Element {
  const selection = value === 'all' ? allLabel : format(value);
  return (
    <div className={className}>
      <Select size='md' value={value} onValueChange={onChange}>
        <SelectTrigger
          aria-label={`${label}: ${selection}`}
          title={`${label}: ${selection}`}
          data-active={value !== 'all'}
          className='shadow-xs max-sm:flex max-sm:size-8 max-sm:justify-center max-sm:p-0 max-sm:data-[active=true]:bg-accent max-sm:[&>svg:last-child]:hidden'
        >
          <span aria-hidden className='sm:hidden'>
            {icon}
          </span>
          <span className='max-sm:sr-only'>
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent position='popper'>
          <SelectItem value='all'>{allLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {format(option)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export const GalleryList = (): React.JSX.Element => {
  const projects = useMemo(() => listPublicProjects(), []);
  const categories = useMemo(
    () => [...new Set(projects.flatMap((project) => (project.category ? [project.category] : [])))].sort(),
    [projects],
  );
  const kernels = useMemo(() => [...new Set(projects.flatMap((project) => projectKernels(project)))], [projects]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [kernel, setKernel] = useState('all');
  const [preview, setPreview] = useState<GalleryProject>();
  const filtered = useMemo(
    () =>
      projects.filter((project) => {
        if (category !== 'all' && project.category !== category) {
          return false;
        }
        if (kernel !== 'all' && !projectKernels(project).includes(kernel)) {
          return false;
        }
        const searchText = [
          project.title,
          project.description,
          project.category,
          ...project.tags,
          ...projectKernels(project).map((kernel) => kernelLabel(kernel)),
          ...project.variants.map((variant) => variant.entry),
        ]
          .join(' ')
          .toLowerCase();
        return searchText.includes(query.trim().toLowerCase());
      }),
    [projects, query, category, kernel],
  );
  const reset = useCallback(() => {
    setQuery('');
    setCategory('all');
    setKernel('all');
  }, []);
  const closePreview = useCallback((open: boolean) => {
    if (!open) {
      setPreview(undefined);
    }
  }, []);
  return (
    <main className='gallery-home min-h-dvh bg-background text-foreground'>
      <section className='mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-5 md:px-6'>
        <header className='sticky top-0 z-20 flex items-center gap-1.5 border-b bg-background py-2 sm:gap-3'>
          <Heading level={1} variant='title' className='shrink-0 whitespace-nowrap'>
            3D gallery
          </Heading>
          <div className='relative min-w-0 flex-1'>
            <Search
              aria-hidden
              className='pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground'
            />
            <Input
              type='search'
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
              className='pl-7'
              aria-label='Search gallery'
              placeholder='Search'
            />
          </div>
          <GalleryFilter
            label='Filter by category'
            allLabel='All categories'
            value={category}
            onChange={setCategory}
            options={categories}
            icon={<Tags />}
          />
          <GalleryFilter
            label='Filter by engine'
            allLabel='All engines'
            value={kernel}
            onChange={setKernel}
            options={kernels}
            format={kernelLabel}
            icon={<Layers />}
            className='lg:hidden'
          />
          <div role='group' aria-label='Filter by engine' className='hidden items-center gap-1.5 lg:flex'>
            {['all', ...kernels].map((engine) => (
              <Button
                key={engine}
                size='sm'
                variant={engine === kernel ? 'default' : 'outline'}
                aria-pressed={engine === kernel}
                onClick={() => {
                  setKernel(engine);
                }}
              >
                {engine === 'all' ? 'All' : kernelLabel(engine)}
              </Button>
            ))}
          </div>
          <ThemeToggle />
        </header>
        <p role='status' className='text-xs text-muted-foreground'>
          {filtered.length} of {projects.length} projects
        </p>
        <div className='grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3'>
          {filtered.map((project) => (
            <GalleryCard key={project.id} project={project} onPreview={setPreview} />
          ))}
        </div>
        {filtered.length === 0 ? (
          <div className='flex flex-col items-center gap-3 py-12'>
            <Heading level={2} variant='item'>
              No matching projects
            </Heading>
            <p className='text-sm text-muted-foreground'>Try another search or clear the filters.</p>
            <Button variant='outline' onClick={reset}>
              <X aria-hidden />
              Clear filters
            </Button>
          </div>
        ) : null}
        <footer className='flex flex-wrap justify-between gap-3 border-t py-4 text-xs text-muted-foreground'>
          <span>Models run in your browser. Download the result or the project source.</span>
          <div className='flex flex-wrap gap-4'>
            <a href='https://github.com/ahzs645/tau' className='underline underline-offset-4'>
              Source on GitHub
            </a>
            <a href={`${import.meta.env.BASE_URL}GALLERY-LICENSE.txt`} className='underline underline-offset-4'>
              Licenses
            </a>
          </div>
        </footer>
      </section>
      <Dialog open={Boolean(preview)} onOpenChange={closePreview}>
        <DialogContent className='max-w-4xl'>
          <DialogTitle>{preview?.title}</DialogTitle>
          <DialogDescription>{preview?.description}</DialogDescription>
          {preview?.imageUrl ? (
            <img src={preview.imageUrl} alt={preview.title} className='max-h-[70dvh] w-full object-contain' />
          ) : null}
          <Button asChild>
            <a href={preview ? `/${encodeURIComponent(preview.id)}` : '/'}>Open model</a>
          </Button>
        </DialogContent>
      </Dialog>
    </main>
  );
};
