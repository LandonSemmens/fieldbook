import { FIELDS } from '@fieldbook/core/sheet/clean';
import type { SheetReading } from '@fieldbook/core/sheet/reading';
import { type AnswerSheet, type FieldScore, scoreSheet, type SheetScore } from '@fieldbook/core/sheet/score';
import type { ShellSheets } from '../sheets';

/** What electron/lab-preload.cjs gives the page. Files are in ~/FieldbookData/test-sheets. */
export interface LabShell {
  sheets: ShellSheets;
  scoreOnly(): Promise<boolean>;
  files(): Promise<string[]>;
  photo(name: string): Promise<Uint8Array<ArrayBuffer>>;
  load<T>(name: string): Promise<T | null>;
  save(name: string, value: unknown): Promise<void>;
  say(line: string): void;
  done(): void;
}
declare global {
  interface Window {
    lab: LabShell;
  }
}

/** The drafted answers also say which fields to look at hardest. */
export type Draft = Omit<AnswerSheet, 'rows'> & { rows: (AnswerSheet['rows'][number] & { unsure?: string[] })[] };

const stem = (photo: string) => photo.replace(/\.\w+$/, '');
export const answersFile = (photo: string) => `${stem(photo)}.answers.json`;
export const readingFile = (photo: string, reader: string) => `${stem(photo)}.read.${reader}.json`;
export const photosIn = (files: readonly string[]) => files.filter((f) => /\.(jpe?g|png)$/i.test(f)).sort();

const line = (name: string, s: FieldScore) =>
  `  ${name.padEnd(8)} right ${String(s.right).padStart(3)}/${s.of}  close ${String(s.close).padStart(2)}  wrong+unmarked ${String(s.silent).padStart(2)}  marked+right ${String(s.extraChecks).padStart(2)}  letters ${(s.letters * 100).toFixed(0)}%`;

export interface Result {
  photo: string;
  reader: string;
  /** Someone hasn't checked the answer sheet yet. */
  provisional: boolean;
  score: SheetScore;
}

/** Scores every saved reading. The terminal gets numbers only. */
export async function score(): Promise<Result[]> {
  const files = await window.lab.files();
  const out: Result[] = [];
  for (const photo of photosIn(files)) {
    const answers = await window.lab.load<AnswerSheet>(answersFile(photo));
    if (!answers) continue;
    const start = `${stem(photo)}.read.`;
    for (const f of files.filter((x) => x.startsWith(start))) {
      const reading = await window.lab.load<SheetReading>(f);
      if (!reading) continue;
      const result = scoreSheet(reading.rows, answers);
      const reader = f.slice(start.length, -'.json'.length);
      out.push({ photo, reader, provisional: !answers.checked, score: result });
      window.lab.say(`${photo} · ${reader}${answers.checked ? '' : ' · PROVISIONAL (answer sheet not checked yet)'}  missed rows ${result.missedRows}, made up ${result.madeUpRows}`);
      for (const k of FIELDS) window.lab.say(line(k, result.fields[k]));
      window.lab.say(line('ALL', result.all));
    }
  }
  if (!out.length) window.lab.say('No readings to score yet.');
  await window.lab.save('scores.json', out);
  return out;
}
