'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, XIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type PreviewMode = 'inline' | 'fullscreen';

const BlockPreviewModeContext = createContext<PreviewMode>('inline');

export function useBlockPreviewMode() {
  return useContext(BlockPreviewModeContext);
}

interface BlockPreviewProps {
  children: ReactNode;
  className?: string;
  align?: 'center' | 'start' | 'end';
}

export function BlockPreview({
  children,
  className,
  align = 'center',
}: BlockPreviewProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;

    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const overlay =
    open && mounted
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Fullscreen preview"
            className="fixed inset-0 z-[200] flex flex-col bg-background"
          >
            <BlockPreviewModeContext.Provider value="fullscreen">
              <div className="flex min-h-0 flex-1 flex-col">{children}</div>
            </BlockPreviewModeContext.Provider>
            <div className="pointer-events-none absolute inset-x-0 top-0 z-[210] flex justify-end p-3">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                className="pointer-events-auto bg-background shadow-xs"
                aria-label="Exit fullscreen preview"
                onClick={() => setOpen(false)}
              >
                <XIcon />
              </Button>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <div className="not-prose my-6">
        <div className="mb-2 flex items-center justify-end">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Open fullscreen preview"
            onClick={() => setOpen(true)}
          >
            <Maximize2 />
          </Button>
        </div>
        <div
          className={cn(
            'overflow-hidden rounded-xl border border-fd-border',
            className,
          )}
        >
          <div
            className={cn(
              'flex min-h-[160px] bg-background p-8',
              open && 'min-h-[36rem]',
              align === 'center' && 'items-center justify-center',
              align === 'start' && 'items-start justify-start',
              align === 'end' && 'items-end justify-end',
            )}
          >
            {!open ? (
              <BlockPreviewModeContext.Provider value="inline">
                {children}
              </BlockPreviewModeContext.Provider>
            ) : null}
          </div>
        </div>
      </div>
      {overlay}
    </>
  );
}
