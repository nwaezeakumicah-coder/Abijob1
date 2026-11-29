-- Persistent device subscriptions and transactional notification delivery queue.
create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  push_enabled boolean not null default false,
  email_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  expiration_time bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists idx_notification_push_subscriptions_user
  on public.notification_push_subscriptions(user_id);

create table if not exists public.notification_delivery_queue (
  id bigint generated always as identity primary key,
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null check (channel in ('push','email')),
  status text not null default 'pending'
    check (status in ('pending','processing','delivered','failed','skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  last_error text,
  delivered_at timestamptz,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (notification_id, channel)
);

create index if not exists idx_notification_delivery_queue_pending
  on public.notification_delivery_queue(available_at, created_at)
  where status in ('pending','failed');

alter table public.notification_preferences enable row level security;
alter table public.notification_push_subscriptions enable row level security;
alter table public.notification_delivery_queue enable row level security;

drop policy if exists "Users manage their own notification preferences" on public.notification_preferences;
create policy "Users manage their own notification preferences"
  on public.notification_preferences
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage their own push subscriptions" on public.notification_push_subscriptions;
create policy "Users manage their own push subscriptions"
  on public.notification_push_subscriptions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- The delivery queue is intentionally inaccessible to browser roles.
revoke all on public.notification_delivery_queue from anon, authenticated;
grant select, insert, update, delete on public.notification_preferences to authenticated;
grant select, insert, update, delete on public.notification_push_subscriptions to authenticated;
grant all on public.notification_delivery_queue to service_role;

create or replace function public.enqueue_notification_deliveries()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email_enabled boolean := true;
  v_push_enabled boolean := false;
  v_has_email boolean := false;
begin
  select
    coalesce(np.email_enabled, true),
    coalesce(np.push_enabled, false)
  into v_email_enabled, v_push_enabled
  from (select 1) seed
  left join public.notification_preferences np on np.user_id = new.user_id;

  select exists (
    select 1 from auth.users au
    where au.id = new.user_id and nullif(trim(au.email), '') is not null
  ) into v_has_email;

  if v_email_enabled and v_has_email then
    insert into public.notification_delivery_queue(notification_id,user_id,channel)
    values(new.id,new.user_id,'email')
    on conflict (notification_id,channel) do nothing;
  end if;

  if v_push_enabled and exists (
    select 1 from public.notification_push_subscriptions ps
    where ps.user_id = new.user_id
  ) then
    insert into public.notification_delivery_queue(notification_id,user_id,channel)
    values(new.id,new.user_id,'push')
    on conflict (notification_id,channel) do nothing;
  end if;

  return new;
end;
$$;

revoke all on function public.enqueue_notification_deliveries() from public, anon, authenticated;

drop trigger if exists enqueue_notification_deliveries_trigger on public.notifications;
create trigger enqueue_notification_deliveries_trigger
  after insert on public.notifications
  for each row execute function public.enqueue_notification_deliveries();


create or replace function public.claim_notification_delivery_jobs(p_limit integer default 25)
returns setof public.notification_delivery_queue
language plpgsql
security definer
set search_path = ''
as $
begin
  if not exists (select 1 from pg_roles where rolname = current_user and (rolsuper or rolbypassrls)) then
    raise exception 'Not authorised to claim notification delivery jobs' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select q.id
    from public.notification_delivery_queue q
    where (
        (q.status in ('pending','failed') and q.available_at <= now())
        or (q.status='processing' and q.locked_at < now() - interval '15 minutes')
      )
      and q.attempts < 6
    order by q.available_at, q.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit,25),100))
  )
  update public.notification_delivery_queue q
  set status='processing', attempts=q.attempts+1, locked_at=now(), last_error=null
  from candidates c
  where q.id=c.id
  returning q.*;
end;
$;

revoke all on function public.claim_notification_delivery_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_notification_delivery_jobs(integer) to service_role;


-- New message notifications cover both application and direct conversations.
create or replace function public.notify_recipient_of_new_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
begin
  if new.recipient_id is null or new.sender_id = new.recipient_id then
    return new;
  end if;

  insert into public.notifications(user_id,title,description,category,href)
  values(
    new.recipient_id,
    'You received a new message',
    'You have a new message in your Abijob inbox.',
    'message',
    '/messages'
  );

  return new;
end;
$;

revoke all on function public.notify_recipient_of_new_message() from public, anon, authenticated;

drop trigger if exists notify_recipient_of_new_application_message on public.messages;
create trigger notify_recipient_of_new_application_message
  after insert on public.messages
  for each row execute function public.notify_recipient_of_new_message();

drop trigger if exists notify_recipient_of_new_direct_message on public.direct_messages;
create trigger notify_recipient_of_new_direct_message
  after insert on public.direct_messages
  for each row execute function public.notify_recipient_of_new_message();

comment on table public.notification_delivery_queue is
  'Private transactional notification outbox. Process only from a trusted server or Supabase Edge Function.';
comment on table public.notification_push_subscriptions is
  'Per-user Web Push device subscriptions; endpoint credentials are private.';
