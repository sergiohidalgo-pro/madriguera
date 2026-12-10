-- Lessons: one row per absurd topic the room sends in.
create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (char_length(topic) between 2 and 140),
  style text not null default 'normal' check (style in ('normal', 'pirata', 'trailer', 'nino')),
  status text not null default 'pending' check (status in ('pending', 'ready', 'error')),
  html text,
  created_at timestamptz not null default now()
);

alter table public.lessons enable row level security;

-- Anyone can read the library and drop a new topic; nobody edits or deletes from the client.
create policy "lessons are public" on public.lessons
  for select to anon, authenticated using (true);

create policy "anyone can send a topic" on public.lessons
  for insert to anon, authenticated
  with check (status = 'pending' and html is null);

grant select, insert on public.lessons to anon, authenticated;
grant all on public.lessons to service_role;

-- The live wall listens to inserts and updates.
alter publication supabase_realtime add table public.lessons;
