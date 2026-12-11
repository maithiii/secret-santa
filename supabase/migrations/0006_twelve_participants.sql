alter table public.event_state alter column target_count set default 12;

update public.event_state
set target_count = 12
where id = 1 and status = 'OPEN';
