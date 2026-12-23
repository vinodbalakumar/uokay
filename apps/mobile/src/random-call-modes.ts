import type { CallMode } from '@uokay/contracts';

export type RandomCallModeChoice = { mode: CallMode; enabled: boolean };

export function getRandomCallModeChoices(preferences: { audioCallsEnabled?: boolean; videoCallsEnabled?: boolean } | null | undefined): RandomCallModeChoice[] {
  return [
    { mode: 'AUDIO', enabled: preferences?.audioCallsEnabled === true },
    { mode: 'VIDEO', enabled: preferences?.videoCallsEnabled === true },
  ];
}
