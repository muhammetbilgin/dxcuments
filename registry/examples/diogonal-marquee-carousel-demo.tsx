'use client';

import { useBlockPreviewMode } from '@/components/docs/block-preview';
import { cn } from '@/lib/utils';
import DiagonalMarqueeCarousel from '@/registry/ui/diogonal-marquee-carousel';

export function DiagonalMarqueeCarouselDemo() {
  const mode = useBlockPreviewMode();

  return (
    <DiagonalMarqueeCarousel
      className={cn('w-full', mode === 'fullscreen' ? 'h-full' : 'h-[28rem]')}
      cardClassName="h-[180px] w-[240px]"
    />
  );
}
