-- Atomic, one-time matching. Uses a row lock to serialize concurrent admin requests.
create or replace function public.perform_secret_santa_draw(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 ev public.events%rowtype;
 ids uuid[];
 shuffled uuid[];
 n integer;
 i integer;
 attempt integer:=0;
 tmp uuid;
 jobs integer:=0;
begin
 if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Service role only'; end if;
 select * into ev from public.events where id=p_event_id for update;
 if not found then raise exception 'Event not found'; end if;
 if ev.event_status <> 'NOT_STARTED' then raise exception 'Matching has already started'; end if;
 select array_agg(user_id order by user_id),count(*) into ids,n from public.participants where event_id=p_event_id and registration_status='valid';
 if n<2 then raise exception 'At least two valid participants are required'; end if;
 shuffled:=ids;
 -- Random permutation then reject self-matches. random() is generated server-side; for high-stakes lotteries use pgcrypto random bytes.
 loop
  attempt:=attempt+1;
  for i in reverse n..2 loop
   declare raw bytea; j integer; begin
    raw:=extensions.gen_random_bytes(4);
    j:=(get_byte(raw,0)::bigint*16777216 + get_byte(raw,1)*65536 + get_byte(raw,2)*256 + get_byte(raw,3)) % i + 1;
    tmp:=shuffled[i];shuffled[i]:=shuffled[j];shuffled[j]:=tmp;
   end;
  end loop;
  exit when not exists(select 1 from generate_subscripts(ids,1) s where ids[s]=shuffled[s]);
  if attempt>10000 then raise exception 'Unable to generate derangement'; end if;
 end loop;
 for i in 1..n loop
  insert into public.secret_santa_assignments(event_id,santa_user_id,recipient_participant_id)
  select p_event_id,ids[i],p.id from public.participants p where p.event_id=p_event_id and p.user_id=shuffled[i];
 end loop;
 update public.events set event_status='MATCHED',matched_at=now() where id=p_event_id;
 insert into public.email_notifications(event_id,user_id,idempotency_key)
 select p_event_id,a.santa_user_id,p_event_id::text||':'||a.santa_user_id::text
 from public.secret_santa_assignments a where a.event_id=p_event_id
 on conflict(idempotency_key) do nothing;
 get diagnostics jobs=row_count;
 return jsonb_build_object('count',n,'email_jobs',jobs);
end; $$;
revoke all on function public.perform_secret_santa_draw(uuid) from public,anon,authenticated;
grant execute on function public.perform_secret_santa_draw(uuid) to service_role;
-- Note: Edge Function validates admin identity, then calls this function with service role.
