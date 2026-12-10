-- Two speeds: 'rapida' (light and fast, phone-friendly) and 'completa' (richer, slower).
alter table public.lessons
  add column mode text not null default 'completa' check (mode in ('rapida', 'completa'));
