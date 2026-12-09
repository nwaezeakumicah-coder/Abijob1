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

## Access control

The portal checks the signed-in Supabase user against `platform_admins` and grants access only when the matching record has `status = active`. Role permissions are loaded from `admin_permissions`. No authenticator-app/TOTP enrollment is required by the portal.

A user must already be an active administrator or complete the approved invitation flow. This local setup does not create or promote administrator accounts.
