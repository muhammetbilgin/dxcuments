'use client';

import { useBlockPreviewMode } from '@/components/docs/block-preview';
import { cn } from '@/lib/utils';
import { PlatformShowcase } from '@/registry/ui/PlatformShowcase';

export function PlatformShowcaseDemo() {
  const mode = useBlockPreviewMode();

  return (
    <div className={cn('w-full', mode === 'fullscreen' ? 'h-full min-h-0' : 'h-[40rem]')}>
      <PlatformShowcase />
    </div>
  );
}
