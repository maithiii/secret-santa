drop function public.register_participant(text, text[], text);

create function public.register_participant(p_name text, p_wishlist text[], p_note text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_status text;
  v_deadline timestamptz;
  v_profile public.participants%rowtype;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  -- Share the event lock with the draw so a name cannot change after matching.
  select status, registration_deadline
  into strict v_status, v_deadline
  from public.event_state
  where id = 1
  for update;

  select * into v_profile from public.participants where user_id = v_user;

  if v_profile.id is null and (v_status <> 'OPEN' or clock_timestamp() > v_deadline) then
    raise exception 'Registration is closed';
  end if;
  if v_status = 'OPEN' and coalesce(length(trim(p_name)), 0) not between 1 and 60 then
    raise exception 'Display name is required (max 60)';
  end if;
  if coalesce(cardinality(p_wishlist), 0) > 5 then
    raise exception 'Wishlist maximum is five items';
  end if;
  if length(coalesce(p_note, '')) > 1000 then
    raise exception 'Note maximum is 1,000 characters';
  end if;

  if v_profile.id is null then
    insert into public.participants(user_id, display_name, wishlist, message_to_santa)
    values (v_user, trim(p_name), coalesce(p_wishlist, '{}'), nullif(trim(p_note), ''))
    returning * into v_profile;

    perform public.run_matching('CAPACITY');
    select status into strict v_status from public.event_state where id = 1;
  else
    update public.participants
    set display_name = case when v_status = 'MATCHED' then display_name else trim(p_name) end,
        wishlist = coalesce(p_wishlist, '{}'),
        message_to_santa = nullif(trim(p_note), ''),
        updated_at = now()
    where id = v_profile.id and user_id = v_user
    returning * into v_profile;
  end if;

  return jsonb_build_object(
    'profile', jsonb_build_object(
      'display_name', v_profile.display_name,
      'wishlist', v_profile.wishlist,
      'message_to_santa', v_profile.message_to_santa
    ),
    'matched', v_status = 'MATCHED'
  );
end;
$$;

revoke all on function public.register_participant(text, text[], text) from public, anon, authenticated;
grant execute on function public.register_participant(text, text[], text) to authenticated;
