-- Run once, in the Supabase SQL Editor, after every migration and BEFORE anyone signs in.
-- Put in your own email and name. Don't save the edit in the repo: it is public.
select private.first_admin('CHANGE_ME@example.com', 'CHANGE_ME');
