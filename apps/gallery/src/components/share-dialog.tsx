import { useCallback, useState } from 'react';
import { Check, Copy, Share2, X } from 'lucide-react';
import { Button } from '@taucad/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@taucad/ui/components/dialog';
import {
  Drawer,
  DrawerAction,
  DrawerBar,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerDivider,
  DrawerTitle,
  DrawerTrigger,
  drawerBarTitleClass,
} from '@taucad/ui/components/drawer';
import { Input } from '@taucad/ui/components/input';
import { errorMessage } from '#components/download.js';

export const ShareDialog = ({
  url,
  title,
  hasUploads,
  exportControls,
  exportError,
}: {
  readonly url: string;
  readonly title: string;
  readonly hasUploads: boolean;
  readonly exportControls?: React.JSX.Element;
  readonly exportError?: string;
}): React.JSX.Element => {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setError(undefined);
    } catch {
      setError('Copy was unavailable. Select the link below and copy it.');
    }
  }, [url]);
  const share = useCallback(async () => {
    try {
      await navigator.share({ url, title });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setError(errorMessage(error));
      }
    }
  }, [url, title]);
  const resetFeedback = useCallback(() => {
    setCopied(false);
    setError(undefined);
  }, []);
  const shareControls = (
    <>
      <Input
        aria-label='Share link'
        value={url}
        readOnly
        onFocus={(event) => {
          event.currentTarget.select();
        }}
        className='h-11 text-base'
      />
      {hasUploads ? (
        <p className='text-sm'>Uploaded files stay in this browser and are not included in this link.</p>
      ) : null}
      <div className='flex flex-wrap gap-2'>
        <Button onClick={copy} size='touch'>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? 'Copied' : 'Copy link'}
        </Button>
        {typeof navigator.share === 'function' ? (
          <Button variant='outline' size='touch' onClick={share}>
            Share to…
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role='alert' className='text-sm'>
          {error}
        </p>
      ) : null}
    </>
  );
  if (exportControls) {
    return (
      <Drawer onOpenChange={resetFeedback}>
        <DrawerTrigger asChild>
          <Button variant='outline' size='sm'>
            <Share2 aria-hidden />
            Share &amp; export
          </Button>
        </DrawerTrigger>
        <DrawerContent className='mx-auto w-full max-w-lg'>
          <DrawerBar>
            <DrawerTitle className={drawerBarTitleClass}>Share &amp; export</DrawerTitle>
            <DrawerClose asChild>
              <DrawerAction aria-label='Close'>
                <X aria-hidden className='size-4' />
              </DrawerAction>
            </DrawerClose>
          </DrawerBar>
          <DrawerDivider />
          <div className='grid min-h-0 gap-4 overflow-y-auto p-4'>
            <DrawerDescription>{title}</DrawerDescription>
            <div className='grid gap-2'>
              <h3 className='text-sm font-medium'>Share a link</h3>
              {shareControls}
            </div>
            <div className='grid gap-2 border-t pt-4'>
              <h3 className='text-sm font-medium'>Export a file</h3>
              {exportControls}
              {exportError ? (
                <p role='alert' className='text-sm'>
                  {exportError}
                </p>
              ) : null}
            </div>
          </div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog onOpenChange={resetFeedback}>
      <DialogTrigger asChild>
        <Button variant='outline' size='sm'>
          <Share2 aria-hidden />
          Share
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Share {title}</DialogTitle>
        <DialogDescription>This link opens the selected variant with your current parameters.</DialogDescription>
        {shareControls}
      </DialogContent>
    </Dialog>
  );
};
