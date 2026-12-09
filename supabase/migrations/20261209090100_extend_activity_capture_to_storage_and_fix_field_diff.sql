create or replace function public.capture_platform_activity_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_old jsonb := case when TG_OP in ('UPDATE','DELETE') then to_jsonb(OLD) else '{}'::jsonb end;
 v_new jsonb := case when TG_OP in ('INSERT','UPDATE') then to_jsonb(NEW) else '{}'::jsonb end;
 v_record_id text;
 v_fields text[];
 v_actor uuid;
begin
 begin
  v_actor := auth.uid();
 exception when others then
  v_actor := null;
 end;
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
  select coalesce(array_agg(changed.key order by changed.key),'{}'::text[]) into v_fields
  from (
   select coalesce(n.key,o.key) as key,n.value as new_value,o.value as old_value
   from jsonb_each(v_new) as n(key,value)
   full join jsonb_each(v_old) as o(key,value) using (key)
  ) as changed
  where changed.new_value is distinct from changed.old_value
   and changed.key !~* '(password|token|secret|hash|credential|resume|cv|document|message|content|body|email|phone|address|bank|account_number|api_key)';
 end if;
 insert into public.platform_activity_events(actor_user_id,schema_name,table_name,operation,record_id,changed_fields)
 values(v_actor,TG_TABLE_SCHEMA,TG_TABLE_NAME,TG_OP,v_record_id,v_fields);
 if TG_OP='DELETE' then return OLD; end if;
 return NEW;
end;
$$;

drop trigger if exists abijob_platform_activity_capture on storage.objects;
create trigger abijob_platform_activity_capture
after insert or update or delete on storage.objects
for each row execute function public.capture_platform_activity_event();
