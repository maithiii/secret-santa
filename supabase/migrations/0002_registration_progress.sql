create or replace function public.registration_progress()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'registered', (select count(*) from public.participants),
    'target', (select target_count from public.event_state where id = 1),
    'deadline', (select registration_deadline from public.event_state where id = 1),
    'matched', (select status = 'MATCHED' from public.event_state where id = 1)
  );
$$;
revoke all on function public.registration_progress() from public, anon;
grant execute on function public.registration_progress() to authenticated;
