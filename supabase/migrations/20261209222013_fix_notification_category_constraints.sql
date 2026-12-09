
create or replace function public.notify_admins_of_platform_activity()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_title text;
  v_description text;
  v_admin_href text := '/dashboard';
  v_category text := 'system';
  v_row jsonb;
  v_recipient_text text;
  v_recipient uuid;
  v_recipients uuid[] := array[]::uuid[];
  v_job_employer uuid;
  v_recipient_role text;
  v_recipient_href text;
begin
  v_title := 'Platform activity: ' || replace(new.table_name, '_', ' ');
  v_description := lower(new.operation) || ' action recorded in ' || replace(new.table_name, '_', ' ') ||
    case when cardinality(new.changed_fields) > 0 then '. Updated fields: ' || array_to_string(new.changed_fields, ', ') else '.' end;

  if new.table_name = 'jobs' then
    v_title := 'Job listing update'; v_description := 'A job listing was created or updated.';
    v_admin_href := '/jobs'; v_category := 'job';
  elsif new.table_name = 'job_applications' then
    v_title := 'Application update';
    v_description := case when new.operation = 'INSERT' then 'A new application has been submitted.' else 'A job application has been updated.' end;
    v_admin_href := '/users'; v_category := 'application';
  elsif new.table_name in ('messages','direct_messages') then
    v_title := 'New message'; v_description := 'You have received a new message on Abijob.'; v_category := 'application';
  elsif new.table_name in ('interviews','interview_messages','interview_reminders') then
    v_title := 'Interview update'; v_description := 'There is a new update about an interview.'; v_category := 'application';
  elsif new.table_name = 'employment_offers' then
    v_title := 'Employment offer update'; v_description := 'There is an update to an employment offer.'; v_category := 'application';
  elsif new.table_name like '%verification%' then
    v_title := 'Verification update'; v_description := 'Your verification request has a new update.';
    v_admin_href := '/verifications'; v_category := 'account';
  elsif new.table_name in ('profiles','job_seeker_profiles','professional_profiles','employer_profiles') then
    v_title := 'Account profile update'; v_description := 'Your Abijob account profile has been updated.';
    v_admin_href := '/users'; v_category := 'account';
  elsif new.table_name in ('subscriptions','payment_transactions') then
    v_title := 'Subscription and payment update'; v_description := 'There is a new update to your Abijob subscription or payment.'; v_category := 'account';
  elsif new.table_name = 'service_requests' then
    v_title := 'Service request update'; v_description := 'There is a new update to your service request.'; v_category := 'service_request';
  end if;

  begin
    execute format('select to_jsonb(t) from public.%I t where coalesce(to_jsonb(t)->>''id'',to_jsonb(t)->>''user_id'',to_jsonb(t)->>''auth_user_id'') = $1 limit 1', new.table_name)
      into v_row using new.record_id;
  exception when others then v_row := null;
  end;

  if v_row is not null then
    foreach v_recipient_text in array array[
      case when new.table_name = 'profiles' then v_row->>'id' end,
      v_row->>'user_id', v_row->>'auth_user_id', v_row->>'applicant_id',
      v_row->>'employer_id', v_row->>'professional_id', v_row->>'recipient_id', v_row->>'owner_id'
    ] loop
      if v_recipient_text is not null then
        begin
          v_recipient := v_recipient_text::uuid;
          if (new.actor_user_id is null or v_recipient <> new.actor_user_id) and not (v_recipient = any(v_recipients)) then
            v_recipients := array_append(v_recipients, v_recipient);
          end if;
        exception when invalid_text_representation then null;
        end;
      end if;
    end loop;

    if new.table_name = 'job_applications' and v_row->>'job_id' is not null then
      begin
        select employer_id into v_job_employer from public.jobs where id = (v_row->>'job_id')::uuid;
        if v_job_employer is not null and (new.actor_user_id is null or v_job_employer <> new.actor_user_id)
          and not (v_job_employer = any(v_recipients)) then
          v_recipients := array_append(v_recipients, v_job_employer);
        end if;
      exception when others then null;
      end;
    end if;
  end if;

  foreach v_recipient in array v_recipients loop
    v_recipient_role := null; v_recipient_href := '/dashboard';
    select role::text into v_recipient_role from public.profiles where id = v_recipient limit 1;
    if v_recipient_role = 'employer' then v_recipient_href := '/employer/dashboard';
    elsif v_recipient_role in ('professional','skilled_professional','artisan') then v_recipient_href := '/professional/dashboard';
    end if;
    insert into public.notifications(user_id,title,description,category,href)
    values(v_recipient,v_title,v_description,v_category,v_recipient_href);
  end loop;

  insert into public.notifications(user_id,title,description,category,href)
  select pa.auth_user_id,'Admin: ' || v_title,v_description,'system',v_admin_href
  from public.platform_admins pa where pa.status='active' and pa.auth_user_id is not null;
  return new;
end;
$$;
