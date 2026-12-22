/**
 * Ask AI's engine lives in the connector package (it runs the connector's own
 * tools and rules). The apps hand the screens a loader, so it only loads when
 * Ask AI is opened.
 */
import type { Context } from '@fieldbook/core/ask-ai';
import type { Schedule } from '@fieldbook/core/slots';
import type { ChangeAssistant } from '@fieldbook/core/schema';
import { createContext } from 'react';
import type { AppData } from './data';
import type { LiveData } from './live';

export interface AskStep {
  tool: string;
  summary: string;
  before: string | null;
  after: string | null;
  problem: string | null;
}
export interface AskTrial {
  steps: AskStep[];
  ok: boolean;
}
export interface AskAnswer {
  actions: readonly unknown[];
  say: string | null;
}
export interface AskSource {
  ownerId: string;
  assistant: ChangeAssistant;
  now(): Date;
  data(): Promise<AppData>;
  commit: LiveData['commit'];
}

export interface AskEngine {
  buildQuestion(request: string, rows: Pick<AppData, 'leads' | 'appointments' | 'callbacks'>, now: Date, schedule?: Schedule, only?: readonly string[]): { prompt: string; context: Context };
  parseAnswer(text: string, context: Pick<Context, 'refs'>): AskAnswer;
  tryAnswer(answer: AskAnswer, source: AskSource): Promise<AskTrial>;
  saveAnswer(answer: AskAnswer, source: AskSource): Promise<AskTrial & { saved: boolean }>;
}

/** Left out on a build that doesn't have it: the Ask AI page then says so. */
export const AskContext = createContext<(() => Promise<AskEngine>) | null>(null);

/** The connector's own errors say what to do in plain words. */
export const isAskError = (e: unknown): e is Error => e instanceof Error && e.name === 'AskError';
