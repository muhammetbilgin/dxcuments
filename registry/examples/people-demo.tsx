'use client';

import { useBlockPreviewMode } from '@/components/docs/block-preview';
import { cn } from '@/lib/utils';
import ColdEmailCrowdHero, { type Reach } from '@/registry/ui/people';

const DEMO_DATA: Reach[] = [
  {
    tag: 'Stop',
    tc: 'caution',
    signal: 'Maya updated machine stop details',
    lab: 'Route · Maintenance',
    line: 'Maya updated machine stop details',
    rtag: 'Ack',
    rc: 'route',
    reply: 'Maintenance ack — heading to the line.',
  },
  {
    tag: 'Scrap',
    tc: 'route',
    signal: 'Jordan created a new scrap record',
    lab: 'Route · Quality',
    line: 'Jordan created a new scrap record',
    rtag: 'Review',
    rc: 'plain',
    reply: 'Quality reviewing the scrap record.',
  },
  {
    tag: 'Work',
    tc: 'plain',
    signal: 'Sam assigned a work order to Pack',
    lab: 'Route · Pack',
    line: 'Sam assigned a work order to Pack',
    rtag: 'Taken',
    rc: 'route',
    reply: 'Pack claimed the work order.',
  },
  {
    tag: 'Hold',
    tc: 'caution',
    signal: 'Alex opened a quality hold on Lot 88',
    lab: 'Route · Shift lead',
    line: 'Alex opened a quality hold on Lot 88',
    rtag: 'Escalated',
    rc: 'caution',
    reply: 'Shift lead reviewing Lot 88.',
  },
];

export function PeopleDemo() {
  const mode = useBlockPreviewMode();

  return (
    <ColdEmailCrowdHero
      className={cn(
        'w-full',
        mode === 'fullscreen' ? 'h-full !min-h-0' : '!h-[36rem] !min-h-0',
      )}
      brand="DX"
      data={DEMO_DATA}
    />
  );
}
