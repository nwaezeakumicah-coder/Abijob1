grant select, insert, update, delete on public.push_subscriptions to authenticated, service_role;
notify pgrst, 'reload schema';
