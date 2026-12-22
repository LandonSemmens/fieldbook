-- Phase 3: the day-sheet photo reader.

-- What the reader sent back (packages/core/src/sheet/reading.ts, as JSON), so he
-- can paste an answer on one device and check it on the other.
alter table public.source_docs add column reading text;

-- His Claude and Gemini apps read the sheet. There is no local model.
alter table public.source_docs drop constraint source_docs_reader_check;
alter table public.source_docs add constraint source_docs_reader_check check (reader in ('claude', 'gemini', 'manual', 'vision', 'key'));
