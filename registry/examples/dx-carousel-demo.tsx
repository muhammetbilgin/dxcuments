'use client';

import { useBlockPreviewMode } from '@/components/docs/block-preview';
import AgentScanCarousel from '@/registry/ui/dx-carousel';

export function DxCarouselDemo() {
  const mode = useBlockPreviewMode();

  return (
    <AgentScanCarousel
      className="w-full"
      height={mode === 'fullscreen' ? '100svh' : '44rem'}
    />
  );
}
