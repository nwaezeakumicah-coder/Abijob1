drop policy if exists "Users can register own push subscriptions" on public.push_subscriptions;
create policy "Users can register own push subscriptions"
on public.push_subscriptions for insert to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "Users can update own push subscriptions" on public.push_subscriptions;
create policy "Users can update own push subscriptions"
on public.push_subscriptions for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
