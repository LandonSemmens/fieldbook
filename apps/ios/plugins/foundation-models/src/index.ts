import { registerPlugin } from '@capacitor/core';

export interface FoundationModelsPlugin {
  /** Whether Apple's on-device model can answer, and if not, why (not eligible, Apple Intelligence off, model downloading). */
  availability(): Promise<{ available: boolean; reason: string }>;
  /** One prompt, one answer, and how long it took. */
  ask(options: { prompt?: string }): Promise<{ text: string; ms: number }>;
}

/** Native only. On the web (dev server, Windows) every call rejects with "not implemented". */
export const FoundationModels = registerPlugin<FoundationModelsPlugin>('FoundationModels');
