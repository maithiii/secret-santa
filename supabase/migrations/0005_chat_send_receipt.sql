create function public.send_chat_message(p_chat uuid, p_content text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sender_id uuid := auth.uid();
  closes_at timestamptz;
  message_id uuid;
  sent_at timestamptz;
begin
  if sender_id is null then raise exception 'Authentication required'; end if;
  select chat_close_at into closes_at from public.event_state where id = 1;
  if now() > closes_at then raise exception 'Chat is read-only'; end if;
  if p_content is null or length(trim(p_content)) not between 1 and 2000 then
    raise exception 'Message must be 1-2,000 characters';
  end if;

  if not exists (
    select 1
    from public.conversations c
    join public.assignments a on a.id = c.assignment_id
    join public.participants s on s.id = a.santa_id
    join public.participants r on r.id = a.recipient_id
    where c.id = p_chat and sender_id in (s.user_id, r.user_id)
  ) then raise exception 'Not allowed'; end if;

  insert into public.messages(conversation_id, sender_user_id, content)
  values (p_chat, sender_id, trim(p_content))
  returning id, created_at into message_id, sent_at;

  return jsonb_build_object(
    'id', message_id, 'content', trim(p_content), 'createdAt', sent_at, 'mine', true
  );
end;
$$;

revoke all on function public.send_chat_message(uuid, text) from public, anon, authenticated;
grant execute on function public.send_chat_message(uuid, text) to authenticated;

create or replace function public.send_chat(p_chat uuid, p_content text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.send_chat_message(p_chat, p_content);
end;
$$;
