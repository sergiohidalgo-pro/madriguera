-- v0.3: a lesson can be stored as data (scenes, drawings, facts) drawn by the static player,
-- instead of a full HTML document. Old lessons keep their html and data stays null.
alter table public.lessons add column if not exists data jsonb;
