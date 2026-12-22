-- ChatGPT joins Claude and Gemini: his own app reads a day sheet and answers
-- "Ask AI" questions by copy and paste. Fieldbook never talks to it.

alter table public.source_docs drop constraint source_docs_reader_check;
alter table public.source_docs add constraint source_docs_reader_check check (reader in ('claude', 'gemini', 'chatgpt', 'manual', 'vision', 'key'));

-- A change he saved from a pasted answer is logged under the app that gave it.
-- Connected apps (ai_apps) stay as they were: ChatGPT is not connected, only pasted.
alter table public.ai_changes drop constraint ai_changes_assistant_check;
alter table public.ai_changes add constraint ai_changes_assistant_check check (assistant in ('claude', 'gemini', 'chatgpt', 'claude_code', 'other'));
