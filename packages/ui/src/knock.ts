import type { DoorStatus } from '@fieldbook/core/schema';
import type { ChipTone } from './components/Chip';

/** A door's result in words, with the chip color that backs it up. */
export const DOOR_STATE: Record<DoorStatus, [label: string, tone: ChipTone]> = {
  open: ['Not knocked', 'note'],
  not_home: ['Not home', 'note'],
  come_back: ['Come back', 'time'],
  not_interested: ['Not interested', 'note'],
  dont_knock: ["Don't knock", 'late'],
  booked: ['Booked', 'spot'],
  closed: ['Closed', 'spot'],
};
