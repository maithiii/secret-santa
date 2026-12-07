-- Christmas Secret Santa 2026
create extension if not exists pgcrypto with schema extensions;
create type public.event_status as enum ('NOT_STARTED','MATCHED');
create type public.app_role as enum ('participant','admin');

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text not null unique,
 role public.app_role not null default 'participant',
 created_at timestamptz not null default now()
);
create table public.events (
 id uuid primary key default gen_random_uuid(),
 event_name text not null default 'Christmas Secret Santa 2026',
 event_date date not null default '2026-12-19',
 location text not null default 'Nhà Rum Rôn',
 address text not null default '15A/2 Lê Hồng Phong, Phường 4, Đà Lạt, Lâm Đồng, Việt Nam',
 gift_budget integer not null default 100000,
 event_status public.event_status not null default 'NOT_STARTED',
 matched_at timestamptz,
 created_at timestamptz not null default now()
);
create table public.participants (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.events(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 display_name text not null check (char_length(trim(display_name)) between 1 and 80),
 wishlist text[] not null default '{}',
 dislikes text,
 message text,
 registration_status text not null default 'valid' check (registration_status in ('valid','incomplete')),
 registered_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(event_id,user_id),
 check (cardinality(wishlist) <= 5)
);
create table public.secret_santa_assignments (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.events(id) on delete cascade,
 santa_user_id uuid not null references public.profiles(id),
 recipient_participant_id uuid not null references public.participants(id),
 created_at timestamptz not null default now(),
 unique(event_id,santa_user_id),
 unique(event_id,recipient_participant_id)
);
create table public.email_notifications (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.events(id),
 user_id uuid not null references public.profiles(id),
 idempotency_key text not null unique,
 delivery_status text not null default 'queued' check (delivery_status in ('queued','sent','failed')),
 provider_message_id text,
 last_error text,
 sent_at timestamptz,
 created_at timestamptz not null default now()
);
insert into public.events(event_name) values ('Christmas Secret Santa 2026');

-- Role is assigned server-side by a trusted trigger. Never accept a role from the browser.
create or replace function public.assign_profile_role()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.profiles(id,email)
 values(new.id, lower(new.email))
 on conflict(id) do update set email=excluded.email;
 return new;
end; $$;
create trigger on_auth_user_created_profile after insert on auth.users
 for each row execute procedure public.assign_profile_role();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;
create or replace view public.admin_participant_overview with (security_invoker=true) as
 select p.id,p.event_id,p.display_name,p.registration_status,p.registered_at,pr.email
 from public.participants p join public.profiles pr on pr.id=p.user_id
 where public.is_admin();

-- Private RPC returns only the authenticated giver's own recipient. Assignment table has no direct client grants.
create or replace function public.get_my_secret_santa_recipient(p_event_id uuid)
returns table(display_name text,wishlist text[],dislikes text,message text)
language sql security definer set search_path=public as $$
 select recipient.display_name,recipient.wishlist,recipient.dislikes,recipient.message
 from public.secret_santa_assignments a
 join public.participants giver on giver.user_id=a.santa_user_id and giver.event_id=a.event_id
 join public.participants recipient on recipient.id=a.recipient_participant_id
 where a.event_id=p_event_id and a.santa_user_id=auth.uid()
 and exists(select 1 from public.events e where e.id=p_event_id and e.event_status='MATCHED');
$$;

alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.participants enable row level security;
alter table public.secret_santa_assignments enable row level security;
alter table public.email_notifications enable row level security;

create policy "profiles read self or admin" on public.profiles for select to authenticated using(id=auth.uid() or public.is_admin());
create policy "events readable to signed in" on public.events for select to authenticated using(true);
create policy "participant reads own row" on public.participants for select to authenticated using(user_id=auth.uid() or public.is_admin());
create policy "participant inserts own row before match" on public.participants for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.events e where e.id=event_id and e.event_status='NOT_STARTED'));
create policy "participant updates own row before match" on public.participants for update to authenticated using(user_id=auth.uid() and exists(select 1 from public.events e where e.id=event_id and e.event_status='NOT_STARTED')) with check(user_id=auth.uid());
create policy "admin reads participant overview" on public.participants for select to authenticated using(public.is_admin());
-- No SELECT/INSERT/UPDATE/DELETE grants to client roles on assignments. Edge Function uses service role.
revoke all on public.secret_santa_assignments from anon, authenticated;
revoke all on public.email_notifications from anon, authenticated;
revoke all on public.profiles, public.events, public.participants, public.admin_participant_overview from anon, authenticated;
grant select on public.profiles, public.events, public.admin_participant_overview to authenticated;
grant select, insert, update on public.participants to authenticated;
grant all on public.profiles, public.events, public.participants, public.secret_santa_assignments, public.email_notifications to service_role;
revoke all on function public.get_my_secret_santa_recipient(uuid) from public, anon;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.get_my_secret_santa_recipient(uuid) to authenticated;
grant execute on function public.is_admin() to authenticated;

-- Prevent any participant edits after the event is matched, even if an RLS policy is changed accidentally.
create or replace function public.prevent_participant_edit_after_match()
returns trigger language plpgsql as $$
begin
 if exists(select 1 from public.events where id=old.event_id and event_status='MATCHED') then
  raise exception 'Registration is locked because Secret Santa matching has started.';
 end if;
 return new;
end; $$;
create trigger lock_participant_after_match before update or delete on public.participants
 for each row execute procedure public.prevent_participant_edit_after_match();
