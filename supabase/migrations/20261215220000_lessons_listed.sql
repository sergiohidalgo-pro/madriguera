-- v0.6: lessons made through the owner API can stay off the public wall. Existing lessons and the
-- ones visitors make stay listed (default true). The anon key now sees listed lessons only; the
-- lesson page reads by id with the service role, so an unlisted lesson still opens from its link.
-- Safe before the deploy: every existing row is listed, so nothing the site shows changes.
alter table public.lessons add column if not exists listed boolean not null default true;

drop policy "lessons are public" on public.lessons;
create policy "listed lessons are public" on public.lessons
  for select to anon, authenticated using (listed);
