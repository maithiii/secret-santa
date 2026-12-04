create extension if not exists pgcrypto;

do $$ begin create type public.event_status as enum ('REGISTRATION_OPEN','MATCHED','COMPLETED'); exception when duplicate_object then null; end $$;
do $$ begin create type public.account_role as enum ('ADMIN','PARTICIPANT'); exception when duplicate_object then null; end $$;
do $$ begin create type public.registration_status as enum ('VALID','INVALID'); exception when duplicate_object then null; end $$;
do $$ begin create type public.gift_status as enum ('PENDING','GIFT_PREPARED'); exception when duplicate_object then null; end $$;

create table if not exists public.events (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 event_date date not null default date '2026-12-19',
 timezone text not null default 'Asia/Ho_Chi_Minh',
 location text not null default 'Nhà Rum Rôn',
 address text not null default '15A/2 Lê Hồng Phong, Phường 4, Đà Lạt, Lâm Đồng, Việt Nam',
 gift_budget integer not null default 100000 check (gift_budget > 0),
 status public.event_status not null default 'REGISTRATION_OPEN',
 matched_at timestamptz,
 chat_closes_at timestamptz not null default '2026-12-19 23:59:59+07',
 created_at timestamptz not null default now()
);

create table if not exists public.participants (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.events(id) on delete cascade,
 login_name text not null,
 normalized_login_name text not null,
 display_name text not null,
 password_hash text not null,
 unwanted_gifts text not null default '',
 message_to_santa text not null default '',
 registration_status public.registration_status not null default 'VALID',
 created_at timestamptz not null default now(),
 unique(event_id, normalized_login_name),
 unique(event_id,id)
);
create table if not exists public.account_roles (
 id uuid primary key default gen_random_uuid(),
 participant_id uuid not null references public.participants(id) on delete cascade,
 role public.account_role not null,
 created_at timestamptz not null default now(),
 unique(participant_id,role)
);
create table if not exists public.wishlist_items (
 id uuid primary key default gen_random_uuid(),
 participant_id uuid not null references public.participants(id) on delete cascade,
 content text not null check(length(trim(content)) between 1 and 120),
 sort_order smallint not null default 0 check(sort_order between 0 and 4),
 created_at timestamptz not null default now(),
 unique(participant_id,sort_order)
);
create table if not exists public.assignments (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.events(id) on delete cascade,
 santa_participant_id uuid not null,
 recipient_participant_id uuid not null,
 gift_status public.gift_status not null default 'PENDING',
 gift_prepared_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(event_id,santa_participant_id) references public.participants(event_id,id),
 foreign key(event_id,recipient_participant_id) references public.participants(event_id,id),
 check(santa_participant_id <> recipient_participant_id),
 unique(event_id,santa_participant_id),
 unique(event_id,recipient_participant_id)
);
create table if not exists public.conversations (
 id uuid primary key default gen_random_uuid(),
 assignment_id uuid not null unique references public.assignments(id) on delete cascade,
 santa_participant_id uuid not null references public.participants(id),
 recipient_participant_id uuid not null references public.participants(id),
 created_at timestamptz not null default now()
);
create table if not exists public.messages (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 sender_participant_id uuid not null references public.participants(id),
 content text not null check(length(trim(content)) between 1 and 2000),
 created_at timestamptz not null default now()
);
create table if not exists public.notifications (
 id uuid primary key default gen_random_uuid(),
 recipient_participant_id uuid not null references public.participants(id) on delete cascade,
 assignment_id uuid not null references public.assignments(id) on delete cascade,
 type text not null check(type='GIFT_PREPARED'),
 title text not null,
 content text not null,
 read_at timestamptz,
 created_at timestamptz not null default now(),
 unique(assignment_id,type)
);

create or replace function public.enforce_wishlist_limit() returns trigger language plpgsql as $$
declare item_count integer;
begin
 if tg_op='INSERT' then
  perform pg_advisory_xact_lock(hashtextextended(new.participant_id::text,0));
  select count(*) into item_count from public.wishlist_items where participant_id=new.participant_id;
  if item_count >= 5 then raise exception 'Wishlist can contain at most 5 items.'; end if;
 end if;
 return new;
end $$;
drop trigger if exists wishlist_limit_trigger on public.wishlist_items;
create trigger wishlist_limit_trigger before insert on public.wishlist_items for each row execute function public.enforce_wishlist_limit();

-- Run this function manually in Supabase SQL Editor once to create the event.
insert into public.events(id,name,event_date,location,address,gift_budget,chat_closes_at)
values ('00000000-0000-4000-8000-000000000001','Secret Santa Đà Lạt 2026','2026-12-19','Nhà Rum Rôn','15A/2 Lê Hồng Phong, Phường 4, Đà Lạt, Lâm Đồng, Việt Nam',100000,'2026-12-19 23:59:59+07')
on conflict (id) do nothing;

-- Admin account is provisioned securely by the event owner, never via public registration.
-- Replace the login/display/hash values and run once. Generate hash with bcrypt (cost 12) outside SQL.
-- insert into participants(event_id,login_name,normalized_login_name,display_name,password_hash)
-- values ('00000000-0000-4000-8000-000000000001','admin','admin','Event Admin','<BCRYPT_HASH>') returning id;
-- Then insert ADMIN and PARTICIPANT roles for that returned participant_id.

create or replace function public.start_secret_santa_matching(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 ids uuid[]; shuffled uuid[]; n integer; i integer; attempts integer:=0; event_row public.events%rowtype;
begin
 select * into event_row from public.events where id=p_event_id for update;
 if not found then raise exception 'Event not found.'; end if;
 if event_row.status <> 'REGISTRATION_OPEN' then raise exception 'Matching can only be started once.'; end if;
 select array_agg(id order by id) into ids from public.participants where event_id=p_event_id and registration_status='VALID';
 n:=coalesce(array_length(ids,1),0);
 if n<2 then raise exception 'At least two valid participants are required.'; end if;
 loop
  attempts:=attempts+1;
  select array_agg(id order by random()) into shuffled from unnest(ids) as id;
  exit when not exists(select 1 from generate_subscripts(ids,1) s where ids[s]=shuffled[s]);
  if attempts>10000 then raise exception 'Could not generate a valid random matching.'; end if;
 end loop;
 for i in 1..n loop
  insert into public.assignments(event_id,santa_participant_id,recipient_participant_id)
  values(p_event_id,ids[i],shuffled[i]);
 end loop;
 insert into public.conversations(assignment_id,santa_participant_id,recipient_participant_id)
 select id,santa_participant_id,recipient_participant_id from public.assignments where event_id=p_event_id;
 update public.events set status='MATCHED',matched_at=now() where id=p_event_id;
 return jsonb_build_object('matched',n,'status','MATCHED');
end $$;
revoke all on function public.start_secret_santa_matching(uuid) from public, anon, authenticated;
grant execute on function public.start_secret_santa_matching(uuid) to service_role;

create or replace function public.mark_gift_prepared(p_assignment_id uuid,p_santa_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare a public.assignments%rowtype;
begin
 select * into a from public.assignments where id=p_assignment_id for update;
 if not found or a.santa_participant_id<>p_santa_id then raise exception 'Assignment not found.'; end if;
 if a.gift_status='GIFT_PREPARED' then return jsonb_build_object('ok',true,'alreadyPrepared',true); end if;
 update public.assignments set gift_status='GIFT_PREPARED',gift_prepared_at=now() where id=p_assignment_id;
 insert into public.notifications(recipient_participant_id,assignment_id,type,title,content)
 values(a.recipient_participant_id,a.id,'GIFT_PREPARED','A little Christmas update','Your Secret Santa has prepared your gift!')
 on conflict(assignment_id,type) do nothing;
 return jsonb_build_object('ok',true,'alreadyPrepared',false);
end $$;
revoke all on function public.mark_gift_prepared(uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_gift_prepared(uuid,uuid) to service_role;
