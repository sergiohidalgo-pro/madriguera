-- Private generation log: one row per lesson, used for the per-IP quota and the daily budget.
-- It lives apart from lessons because lessons is readable by anyone, and ip_hash must not be.
create table public.generation_log (
  id bigint generated always as identity primary key,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  ip_hash text not null,
  mode text not null check (mode in ('rapida', 'completa')),
  model text,
  input_tokens integer,
  output_tokens integer,
  voice_chars integer,
  cost_usd numeric(10, 5) not null,
  estimated boolean not null default true,
  created_at timestamptz not null default now()
);

create index generation_log_created_at on public.generation_log (created_at);
create index generation_log_ip on public.generation_log (ip_hash, created_at);

-- RLS on and no policies: only the service role (the server) reads or writes it.
alter table public.generation_log enable row level security;
revoke all on public.generation_log from anon, authenticated;
grant all on public.generation_log to service_role;
