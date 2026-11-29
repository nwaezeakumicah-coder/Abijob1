# Abijob notification delivery setup

The application now has a private notification outbox, device subscription storage, a service worker, and a Supabase Edge Function worker. The worker is intentionally not activated until the delivery credentials are configured.

## Required secrets

1. Generate a VAPID key pair locally:
   `node scripts/generate-vapid-keys.mjs`
2. Add the public key to the web app environment as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
   - Local: add it to `.env.local`.
   - Production: add it to the hosting environment before the one planned manual production deployment.
3. In Supabase > Edge Functions > Secrets, configure:
   - `ABIJOB_VAPID_PUBLIC_KEY`
   - `ABIJOB_VAPID_PRIVATE_KEY` (private; never expose to the browser or commit it)
   - `ABIJOB_VAPID_SUBJECT` (a verified support email using `mailto:`)
   - `RESEND_API_KEY`
   - `ABIJOB_FROM_EMAIL` (a sender address verified with Resend)
   - `ABIJOB_SITE_URL` (the final Abijob production origin)
4. Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Do not add the service-role key to client-side environment variables.

Email delivery requires a Resend account, an API key and a verified sender domain/address. Push delivery requires the VAPID public/private key pair. Without these secrets, the UI remains safe and the queue will not be delivered.

## Apply and deploy

1. Apply the migration:
   `supabase/migrations/20261129120000_add_notification_delivery_preferences_and_outbox.sql`
2. Deploy the Edge Function:
   `supabase/functions/notification-delivery/index.ts`
   Function name: `notification-delivery`; keep JWT verification enabled. The worker additionally checks that the bearer token is the Supabase service-role key.
3. Configure a trusted scheduler to POST to:
   `https://euwxnwypcdpwoqbbbtib.supabase.co/functions/v1/notification-delivery`
   Run it once per minute. Send `Authorization: Bearer <service-role JWT>` and `Content-Type: application/json`. Store the service-role JWT in Supabase Vault and reference the Vault secret from the scheduler; never hardcode it in source control or a public client.
4. Confirm the scheduler receives a JSON result with `processed`, `delivered`, `failed` and `skipped` counts.

The project currently has `pg_cron` and Supabase Vault enabled. `pg_net` was not enabled at the time this setup was inspected; enable it before using a database-scheduled HTTP call, or use another trusted scheduler.

## User experience

- The notification page contains per-account email preferences and per-device phone push controls.
- The browser asks for notification permission before creating a device subscription.
- The service worker displays push notifications even when the user is logged out, provided the browser/device still allows background notifications and the device has network connectivity.
- iPhone users need a supported iOS version and must add the website to the Home Screen before enabling web push.
- Messages, new applications, application status changes, interview changes and employment-offer events create in-app notifications. The outbox fans those notifications out to email and subscribed devices according to the user's preferences.
- The queue retries transient failures with backoff and removes expired push subscriptions after provider 404/410 responses.

## Operational checks

After setup, test each of these using dedicated test accounts:
- New application: employer receives a notification.
- Application shortlisted, rejected and hired: applicant receives a notification.
- Employment offer sent, accepted, declined, withdrawn and expired: the relevant party receives a notification.
- New application message and direct message: recipient receives a notification.
- Push enabled: device receives an alert with the browser closed or the account logged out.
- Email enabled: message arrives at the account email address.
- Push/email disabled: no delivery occurs through that channel.
