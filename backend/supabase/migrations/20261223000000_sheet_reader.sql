-- Phase 3: the day-sheet photo reader.

-- What the reader sent back (packages/core/src/sheet/reading.ts, as JSON), so the
-- PC can read a photo the phone took and he can check it on either one.
alter table public.source_docs add column reading text;

-- The PC reader is a local model started by the Windows app, not Ollama.
alter table public.source_docs drop constraint source_docs_reader_check;
alter table public.source_docs add constraint source_docs_reader_check check (reader in ('vision', 'pc', 'gemini', 'assistant', 'manual'));
