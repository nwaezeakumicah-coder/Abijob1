-- Restore baseline configuration after the intentional account/data reset.
insert into public.admin_permissions (role, permission_key, description)
select role, permission_key, description
from (values
 ('super_admin','dashboard.view','View the administration dashboard'),
 ('super_admin','users.view','View platform users'),('super_admin','users.manage','Manage platform users'),
 ('super_admin','jobs.view','View job listings'),('super_admin','jobs.review','Review and moderate job listings'),('super_admin','jobs.manage','Manage job listings'),
 ('super_admin','recruitment.view','View recruitment, interview and employment metrics'),
 ('super_admin','employers.view','View employer accounts'),('super_admin','employers.manage','Manage employer accounts'),
 ('super_admin','verifications.review','Review verification submissions'),('super_admin','verifications.manage','Manage verification workflows'),
 ('super_admin','events.manage','Manage events and workshops'),('super_admin','communities.manage','Moderate communities'),('super_admin','content.review','Review user-generated content'),
 ('super_admin','payments.view','View payment transactions'),('super_admin','payments.manage','Manage payment administration'),
 ('super_admin','subscriptions.view','View subscriptions and plans'),('super_admin','subscriptions.manage','Manage subscription administration'),
 ('super_admin','reports.view','View platform reports'),('super_admin','reports.manage','Manage and export platform reports'),
 ('super_admin','admins.manage','Invite and manage administrators'),('super_admin','settings.manage','Manage platform settings'),
 ('super_admin','audit.view','View platform audit events'),('super_admin','support.manage','Manage support requests'),
 ('admin','dashboard.view','View the administration dashboard'),
 ('admin','users.view','View platform users'),('admin','users.manage','Manage platform users'),
 ('admin','jobs.view','View job listings'),('admin','jobs.review','Review and moderate job listings'),('admin','jobs.manage','Manage job listings'),
 ('admin','recruitment.view','View recruitment, interview and employment metrics'),
 ('admin','employers.view','View employer accounts'),('admin','employers.manage','Manage employer accounts'),
 ('admin','verifications.review','Review verification submissions'),('admin','verifications.manage','Manage verification workflows'),
 ('admin','events.manage','Manage events and workshops'),('admin','communities.manage','Moderate communities'),('admin','content.review','Review user-generated content'),
 ('admin','payments.view','View payment transactions'),('admin','payments.manage','Manage payment administration'),
 ('admin','subscriptions.view','View subscriptions and plans'),('admin','subscriptions.manage','Manage subscription administration'),
 ('admin','reports.view','View platform reports'),('admin','reports.manage','Manage and export platform reports'),
 ('admin','audit.view','View platform audit events'),('admin','support.manage','Manage support requests'),
 ('moderator','dashboard.view','View the administration dashboard'),('moderator','jobs.view','View job listings'),
 ('moderator','jobs.review','Review and moderate job listings'),('moderator','verifications.review','Review verification submissions'),
 ('moderator','events.manage','Manage events and workshops'),('moderator','communities.manage','Moderate communities'),
 ('moderator','content.review','Review user-generated content'),('moderator','audit.view','View platform audit events'),
 ('support_staff','dashboard.view','View the administration dashboard'),('support_staff','users.view','View platform users'),
 ('support_staff','support.manage','Manage support requests'),('support_staff','audit.view','View platform audit events')
) as defaults(role, permission_key, description)
on conflict (role, permission_key) do nothing;

insert into public.subscription_plans
 (account_role, billing_interval, amount_kobo, currency, trial_days, trial_access_percent)
values
 ('job_seeker','monthly',200000,'NGN',30,100),('job_seeker','yearly',2016000,'NGN',30,100),
 ('professional','monthly',200000,'NGN',30,100),('professional','yearly',2016000,'NGN',30,100),
 ('employer','monthly',200000,'NGN',30,100),('employer','yearly',2016000,'NGN',30,100)
on conflict (account_role, billing_interval) do nothing;

create table if not exists public.platform_activity_events (
 id bigint generated always as identity primary key,
 occurred_at timestamptz not null default now(),
 actor_user_id uuid null,
 schema_name text not null,
 table_name text not null,
 operation text not null check (operation in ('INSERT','UPDATE','DELETE')),
 record_id text null,
 changed_fields text[] not null default '{}',
 source text not null default 'database_trigger'
);
create index if not exists platform_activity_events_occurred_at_idx on public.platform_activity_events (occurred_at desc);
create index if not exists platform_activity_events_table_time_idx on public.platform_activity_events (table_name, occurred_at desc);
create index if not exists platform_activity_events_actor_time_idx on public.platform_activity_events (actor_user_id, occurred_at desc);
alter table public.platform_activity_events enable row level security;
revoke all on public.platform_activity_events from anon, authenticated;
grant select, insert, update, delete on public.platform_activity_events to service_role;
grant usage, select on sequence public.platform_activity_events_id_seq to service_role;

create or replace function public.capture_platform_activity_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
 v_old jsonb := case when TG_OP in ('UPDATE','DELETE') then to_jsonb(OLD) else '{}'::jsonb end;
 v_new jsonb := case when TG_OP in ('INSERT','UPDATE') then to_jsonb(NEW) else '{}'::jsonb end;
 v_record_id text;
 v_fields text[];
 v_actor uuid;
begin
 begin v_actor := auth.uid(); exception when others then v_actor := null; end;
 v_record_id := coalesce(v_new->>'id',v_new->>'user_id',v_new->>'auth_user_id',v_old->>'id',v_old->>'user_id',v_old->>'auth_user_id');
 if TG_OP = 'INSERT' then
  select coalesce(array_agg(key order by key),'{}'::text[]) into v_fields
  from jsonb_object_keys(v_new) as keys(key)
  where key !~* '(password|token|secret|hash|credential|resume|cv|document|message|content|body|email|phone|address|bank|account_number|api_key)';
 elsif TG_OP = 'DELETE' then
  select coalesce(array_agg(key order by key),'{}'::text[]) into v_fields
  from jsonb_object_keys(v_old) as keys(key)
  where key !~* '(password|token|secret|hash|credential|resume|cv|document|message|content|body|email|phone|address|bank|account_number|api_key)';
 else
  select coalesce(array_agg(n.key order by n.key),'{}'::text[]) into v_fields
  from jsonb_each(v_new) as n(key,value)
  full join jsonb_each(v_old) as o(key,value) using (key)
  where n.value is distinct from o.value
    and n.key !~* '(password|token|secret|hash|credential|resume|cv|document|message|content|body|email|phone|address|bank|account_number|api_key)';
 end if;
 insert into public.platform_activity_events(actor_user_id,schema_name,table_name,operation,record_id,changed_fields)
 values(v_actor,TG_TABLE_SCHEMA,TG_TABLE_NAME,TG_OP,v_record_id,v_fields);
 if TG_OP='DELETE' then return OLD; end if;
 return NEW;
end;
$$;
revoke all on function public.capture_platform_activity_event() from public, anon, authenticated;
do $$
declare r record;
begin
 for r in select schemaname,tablename from pg_tables
  where schemaname='public' and tablename not in ('platform_activity_events','admin_audit_logs')
 loop
  execute format('drop trigger if exists abijob_platform_activity_capture on %I.%I',r.schemaname,r.tablename);
  execute format('create trigger abijob_platform_activity_capture after insert or update or delete on %I.%I for each row execute function public.capture_platform_activity_event()',r.schemaname,r.tablename);
 end loop;
end $$;
