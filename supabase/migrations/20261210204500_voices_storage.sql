-- Real voice for full-mode lessons: one ElevenLabs mp3 per scene, stored in Supabase Storage.
alter table public.lessons add column audio jsonb;

insert into storage.buckets (id, name, public)
values ('voces', 'voces', true)
on conflict (id) do nothing;
