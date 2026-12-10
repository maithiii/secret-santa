create extension if not exists pgcrypto;
create table if not exists public.event_state(
 id int primary key default 1 check(id=1), event_name text not null default 'Secret Santa · Đà Lạt',
 event_date date not null default '2026-12-19',
 event_location text not null default 'Nhà Rum Rôn, 15A/2 Lê Hồng Phong, Phường 4, Đà Lạt, Lâm Đồng, Việt Nam',
 event_description text not null default 'A little gift, a little mystery. Let’s make this Christmas a little warmer.',
 gift_budget_vnd int not null default 100000,target_count int not null default 11,
 registration_deadline timestamptz not null default '2026-12-12 23:59:59+07',
 chat_close_at timestamptz not null default '2026-12-19 23:59:59+07',
 status text not null default 'OPEN' check(status in('OPEN','MATCHED')),
 matched_at timestamptz,match_reason text check(match_reason in('CAPACITY','DEADLINE'))
);
insert into public.event_state(id) values(1) on conflict do nothing;
create table if not exists public.participants(
 id uuid primary key default gen_random_uuid(),user_id uuid not null unique references auth.users(id) on delete cascade,
 display_name text not null check(length(display_name) between 1 and 60),wishlist text[] not null default '{}',
 message_to_santa text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(cardinality(wishlist)<=5),check(message_to_santa is null or length(message_to_santa)<=1000)
);
create table if not exists public.assignments(
 id uuid primary key default gen_random_uuid(),santa_id uuid not null unique references participants(id) on delete cascade,
 recipient_id uuid not null unique references participants(id) on delete cascade,
 created_at timestamptz not null default now(),check(santa_id<>recipient_id)
);
create table if not exists public.conversations(
 id uuid primary key default gen_random_uuid(),assignment_id uuid not null unique references assignments(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table if not exists public.messages(
 id uuid primary key default gen_random_uuid(),conversation_id uuid not null references conversations(id) on delete cascade,
 sender_user_id uuid not null references auth.users(id) on delete cascade,
 content text not null check(length(content) between 1 and 2000),created_at timestamptz not null default now()
);
create index if not exists messages_chat_created_idx on messages(conversation_id,created_at);
alter table event_state enable row level security;alter table participants enable row level security;
alter table assignments enable row level security;alter table conversations enable row level security;alter table messages enable row level security;
revoke all on assignments,conversations,messages from anon,authenticated;
revoke all on participants from anon,authenticated;
grant select on event_state to anon,authenticated;grant select on participants to authenticated;
create policy public_read_event_config on event_state for select to anon,authenticated using(true);
create policy participant_select_own on participants for select to authenticated using(user_id=auth.uid());
create policy participant_insert_own on participants for insert to authenticated with check(user_id=auth.uid());
create policy participant_update_own_open on participants for update to authenticated using(user_id=auth.uid() and (select status from event_state where id=1)='OPEN') with check(user_id=auth.uid());

create or replace function public.run_matching(p_reason text default 'DEADLINE') returns jsonb
language plpgsql security definer set search_path=public as $$
declare v_status text;v_target int;v_deadline timestamptz;v_count int;v_ids uuid[];v_n int;i int;v_a uuid;
begin
 select status,target_count,registration_deadline into v_status,v_target,v_deadline from event_state where id=1 for update;
 if v_status='MATCHED' then return jsonb_build_object('status','ALREADY_MATCHED');end if;
 select count(*) into v_count from participants;
 if p_reason='CAPACITY' and v_count<v_target then return jsonb_build_object('status','WAITING','registered',v_count,'target',v_target);end if;
 if p_reason='DEADLINE' and now()<v_deadline then return jsonb_build_object('status','NOT_DUE','registered',v_count);end if;
 if v_count<2 then return jsonb_build_object('status','NOT_ENOUGH_PARTICIPANTS','registered',v_count);end if;
 select array_agg(id order by gen_random_uuid()) into v_ids from participants;
 v_n:=array_length(v_ids,1);
 for i in 1..v_n loop
  insert into assignments(santa_id,recipient_id) values(v_ids[i],v_ids[case when i=v_n then 1 else i+1 end]) returning id into v_a;
  insert into conversations(assignment_id) values(v_a);
 end loop;
 update event_state set status='MATCHED',matched_at=now(),match_reason=p_reason where id=1;
 return jsonb_build_object('status','MATCHED','registered',v_count,'reason',p_reason);
end $$;

create or replace function public.register_participant(p_name text,p_wishlist text[],p_note text) returns void
language plpgsql security definer set search_path=public,auth as $$
declare v_user uuid:=auth.uid();v_status text;v_deadline timestamptz;
begin
 if v_user is null then raise exception 'Authentication required';end if;
 select status,registration_deadline into v_status,v_deadline from event_state where id=1 for update;
 if v_status<>'OPEN' or now()>v_deadline then raise exception 'Registration is closed';end if;
 if length(trim(p_name)) not between 1 and 60 then raise exception 'Display name is required (max 60)';end if;
 if coalesce(cardinality(p_wishlist),0)>5 then raise exception 'Wishlist maximum is five items';end if;
 if length(coalesce(p_note,''))>1000 then raise exception 'Note maximum is 1,000 characters';end if;
 insert into participants(user_id,display_name,wishlist,message_to_santa) values(v_user,trim(p_name),coalesce(p_wishlist,'{}'),nullif(trim(p_note),''))
 on conflict(user_id) do update set display_name=excluded.display_name,wishlist=excluded.wishlist,message_to_santa=excluded.message_to_santa,updated_at=now();
 perform run_matching('CAPACITY');
end $$;

create or replace function public.my_gift() returns jsonb
language plpgsql security definer set search_path=public,auth as $$
declare v_user uuid:=auth.uid();v_out jsonb;
begin
 if v_user is null then raise exception 'Authentication required';end if;
 select jsonb_build_object(
  'recipientName',baby.display_name,'wishlist',baby.wishlist,'note',baby.message_to_santa,
  'babyChatId',baby_chat.id,'santaChatId',santa_chat.id
 ) into v_out
 from participants me
 join assignments outgoing on outgoing.santa_id=me.id
 join participants baby on baby.id=outgoing.recipient_id
 join conversations baby_chat on baby_chat.assignment_id=outgoing.id
 join assignments incoming on incoming.recipient_id=me.id
 join conversations santa_chat on santa_chat.assignment_id=incoming.id
 where me.user_id=v_user;
 if v_out is null then raise exception 'Assignment not available';end if;
 return v_out;
end $$;

create or replace function public.chat_history(p_chat uuid) returns jsonb
language plpgsql security definer set search_path=public,auth as $$
declare v_user uuid:=auth.uid();v_out jsonb;
begin
 if v_user is null then raise exception 'Authentication required';end if;
 if not exists(select 1 from conversations c join assignments a on a.id=c.assignment_id
 join participants s on s.id=a.santa_id join participants r on r.id=a.recipient_id
 where c.id=p_chat and v_user in(s.user_id,r.user_id)) then raise exception 'Not allowed';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'content',m.content,'createdAt',m.created_at,'mine',m.sender_user_id=v_user) order by m.created_at),'[]'::jsonb)
 into v_out from messages m where m.conversation_id=p_chat;
 return v_out;
end $$;

create or replace function public.send_chat(p_chat uuid,p_content text) returns void
language plpgsql security definer set search_path=public,auth as $$
declare v_user uuid:=auth.uid();v_close timestamptz;
begin
 if v_user is null then raise exception 'Authentication required';end if;
 select chat_close_at into v_close from event_state where id=1;
 if now()>v_close then raise exception 'Chat is read-only';end if;
 if length(trim(p_content)) not between 1 and 2000 then raise exception 'Message must be 1-2,000 characters';end if;
 if not exists(select 1 from conversations c join assignments a on a.id=c.assignment_id
 join participants s on s.id=a.santa_id join participants r on r.id=a.recipient_id
 where c.id=p_chat and v_user in(s.user_id,r.user_id)) then raise exception 'Not allowed';end if;
 insert into messages(conversation_id,sender_user_id,content) values(p_chat,v_user,trim(p_content));
end $$;
revoke all on function run_matching(text) from public,anon,authenticated;
revoke all on function register_participant(text,text[],text),my_gift(),chat_history(uuid),send_chat(uuid,text) from public;
grant execute on function register_participant(text,text[],text),my_gift(),chat_history(uuid),send_chat(uuid,text) to authenticated;
grant execute on function run_matching(text) to service_role;
