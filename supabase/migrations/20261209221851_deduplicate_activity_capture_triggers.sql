do $$
declare t record;
begin
  for t in select tablename from pg_tables
    where schemaname = 'public'
      and tablename not in ('notifications','platform_activity_events','push_subscriptions')
  loop
    execute format('drop trigger if exists abijob_capture_activity on public.%I', t.tablename);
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
end $$;
