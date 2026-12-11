-- Apply only after the deploy that sends topics through /api/lessons.
-- From here on only the server creates lessons, so the quota cannot be skipped.
drop policy "anyone can send a topic" on public.lessons;
revoke insert on public.lessons from anon, authenticated;
