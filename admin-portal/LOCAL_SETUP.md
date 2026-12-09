# Running the Abijob Admin Portal locally

The admin portal is a separate Next.js app. It runs on port **3001** and does not require a Vercel deployment.

## 1. Install dependencies

From the repository root:

```powershell
cd admin-portal
npm install
```

## 2. Configure local environment variables

Copy `.env.example` to `.env.local` inside the `admin-portal` folder:

```powershell
Copy-Item .env.example .env.local
```

Set these values in `admin-portal/.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`: the Abijob Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: the project's publishable key (or legacy anon key if that is what the project currently uses).
- `SUPABASE_SERVICE_ROLE_KEY`: the project's service-role key. This is server-only; never add a `NEXT_PUBLIC_` prefix or commit this value.

Do not paste real keys into GitHub or chat.

## 3. Allow local authentication redirects in Supabase

In Supabase Authentication URL Configuration, add this exact redirect URL:

```
http://localhost:3001/auth/callback
```

Keep the production callback URL too if the main website still uses it. The admin portal's team-admin magic link returns through this local callback while the portal is running locally.

The Super Admin email-code flow verifies the code in the portal and continues to `/auth/complete`. Team administrators use the magic link. Passkey sign-in is also available where the browser, device, and Supabase project support it.

## 4. Start the admin portal

From inside `admin-portal`:

```powershell
npm run dev
```

Open:

```
http://localhost:3001/login
```

Stop the local server with `Ctrl+C`.


## 5. Establish the first Super Admin after the reset

The reset removed all Auth users and administrator records. The portal intentionally does not allow public self-registration or automatic promotion to Super Admin.

1. In the Supabase Dashboard for the Abijob project, open **Authentication → Users** and invite the email address that should own the first Super Admin account.
2. Complete the email verification/invitation so the account exists in `auth.users`.
3. In the Supabase SQL Editor, replace `YOUR_VERIFIED_ADMIN_EMAIL` below with that exact email and run the statement once:

```sql
do $
begin
  if exists (
    select 1 from public.platform_admins
    where role = 'super_admin' and status = 'active'
  ) then
    raise exception 'An active Super Admin already exists; bootstrap stopped.';
  end if;

  if not exists (
    select 1 from auth.users
    where lower(email) = lower('YOUR_VERIFIED_ADMIN_EMAIL')
  ) then
    raise exception 'No Auth user found for the supplied email.';
  end if;
end $;

insert into public.platform_admins
  (auth_user_id, email, role, status, approved_at)
select id, lower(email), 'super_admin', 'active', now()
from auth.users
where lower(email) = lower('YOUR_VERIFIED_ADMIN_EMAIL')
on conflict (auth_user_id) do update
set email = excluded.email,
    role = 'super_admin',
    status = 'active',
    approved_at = now();
```

4. Sign in at `http://localhost:3001/login` using the same email. Super Admin uses the email one-time-code flow; team administrators use the invitation magic link.

Do not share the service-role key or use an unverified email. This bootstrap is deliberately a one-time dashboard operation, not a public website route.

## Main website administrator links

The old in-site `/admin` screens now redirect to the separate local portal. The default destination is `http://localhost:3001/login`. If you run the portal on another local address, set `NEXT_PUBLIC_ADMIN_PORTAL_URL` in the main website's root `.env.local` to that full login URL.

## Access control

The portal checks the signed-in Supabase user against `platform_admins` and grants access only when the matching record has `status = active`. Role permissions are loaded from `admin_permissions`. No authenticator-app/TOTP enrollment is required by the portal.

A user must already be an active administrator or complete the approved invitation flow. This local setup does not create or promote administrator accounts.
