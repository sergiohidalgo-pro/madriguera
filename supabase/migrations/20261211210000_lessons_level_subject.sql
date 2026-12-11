-- v0.4: each lesson is for a course (or adults) and a subject. Values are catalog slugs from
-- engine/catalog.js; older lessons stay null. Additive only: readers that ignore them keep working.
alter table public.lessons add column if not exists level text;
alter table public.lessons add column if not exists subject text;
create index if not exists lessons_level_subject_idx on public.lessons (level, subject, created_at desc);
