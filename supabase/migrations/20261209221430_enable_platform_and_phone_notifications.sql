create extension if not exists pg_net with schema extensions;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Users can view own push subscriptions" on public.push_subscriptions;
create policy "Users can view own push subscriptions"
on public.push_subscriptions for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Users can delete own push subscriptions" on public.push_subscriptions;
create policy "Users can delete own push subscriptions"
on public.push_subscriptions for delete to authenticated
using (user_id = (select auth.uid()));

create index if not exists push_subscriptions_user_id_idx
on public.push_subscriptions(user_id);

create or replace function public.dispatch_abijob_push_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'abijob_push_webhook_secret'
  limit 1;

  if v_secret is null then
    raise warning 'Abijob push webhook secret is not configured';
    return new;
  end if;

  perform net.http_post(
    url := 'https://abijob.ng/api/notifications/push-delivery',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-abijob-push-auth', v_secret),
    body := jsonb_build_object('id', new.id, 'user_id', new.user_id, 'title', new.title, 'description', new.description, 'href', new.href, 'category', new.category),
    timeout_milliseconds := 5000
  );
  return new;
end;
$$;

drop trigger if exists notifications_push_delivery on public.notifications;
create trigger notifications_push_delivery
after insert on public.notifications
for each row execute function public.dispatch_abijob_push_notification();

create or replace function public.notify_admins_of_platform_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_description text;
  v_href text := '/dashboard';
begin
  v_title := 'Platform activity: ' || replace(new.table_name, '_', ' ');
  v_description := lower(new.operation) || ' action recorded in ' ||
    replace(new.table_name, '_', ' ') ||
    case when cardinality(new.changed_fields) > 0
      then '. Updated fields: ' || array_to_string(new.changed_fields, ', ')
      else '.' end;

  if new.table_name = 'jobs' then v_href := '/jobs'; end if;
  if new.table_name = 'job_applications' then v_href := '/users'; end if;
  if new.table_name like '%verification%' then v_href := '/verifications'; end if;
  if new.table_name in ('profiles','job_seeker_profiles','professional_profiles','employer_profiles') then v_href := '/users'; end if;

  insert into public.notifications(user_id, title, description, category, href)
  select pa.auth_user_id, v_title, v_description, 'admin_activity', v_href
  from public.platform_admins pa
  where pa.status = 'active' and pa.auth_user_id is not null;
  return new;
end;
$$;

drop trigger if exists platform_activity_notify_admins on public.platform_activity_events;
create trigger platform_activity_notify_admins
after insert on public.platform_activity_events
for each row execute function public.notify_admins_of_platform_activity();

do $
declare t record;
begin
  for t in select tablename from pg_tables
    where schemaname = 'public'
      and tablename not in ('notifications','platform_activity_events','push_subscriptions')
  loop
    if not exists (
      select 1 from information_schema.triggers tr
      where tr.event_object_schema='public'
        and tr.event_object_table=t.tablename
        and tr.trigger_name='abijob_platform_activity_capture'
    ) then
      execute format(
        'create trigger abijob_platform_activity_capture after insert or update or delete on public.%I for each row execute function public.capture_platform_activity_event()',
        t.tablename
      );
    end if;
  end loop;
end $;
