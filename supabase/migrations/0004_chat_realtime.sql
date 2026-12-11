create function public.can_receive_chat_broadcast() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.conversations c
    join public.assignments a on a.id = c.assignment_id
    join public.participants s on s.id = a.santa_id
    join public.participants r on r.id = a.recipient_id
    where (select realtime.topic()) = 'hk15-chat:' || c.id::text
      and (select auth.uid()) in (s.user_id, r.user_id)
  );
$$;

revoke all on function public.can_receive_chat_broadcast() from public, anon, authenticated;
grant execute on function public.can_receive_chat_broadcast() to authenticated;

create policy chat_members_receive_broadcast on realtime.messages
for select to authenticated
using (extension = 'broadcast' and (select public.can_receive_chat_broadcast()));

create function public.notify_chat_message_added() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send('{}'::jsonb, 'message_added', 'hk15-chat:' || new.conversation_id::text, true);
  return new;
exception when others then
  raise warning 'Could not broadcast HK15 chat update (SQLSTATE %)', sqlstate;
  return new;
end;
$$;

revoke all on function public.notify_chat_message_added() from public, anon, authenticated;

create trigger notify_chat_message_added
after insert on public.messages
for each row execute function public.notify_chat_message_added();
