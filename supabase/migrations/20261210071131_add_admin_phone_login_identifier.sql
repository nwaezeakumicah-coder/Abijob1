ALTER TABLE public.platform_admins
  ADD COLUMN IF NOT EXISTS phone_number text;

CREATE UNIQUE INDEX IF NOT EXISTS platform_admins_phone_number_unique
  ON public.platform_admins (phone_number)
  WHERE phone_number IS NOT NULL;

ALTER TABLE public.platform_admins
  DROP CONSTRAINT IF EXISTS platform_admins_phone_number_e164_check;

ALTER TABLE public.platform_admins
  ADD CONSTRAINT platform_admins_phone_number_e164_check
  CHECK (phone_number IS NULL OR phone_number ~ '^\+[1-9][0-9]{7,14}$');

UPDATE public.platform_admins
SET phone_number = '+2349042481206',
    updated_at = now()
WHERE lower(email) = 'nwaezeakumicah@gmail.com'
  AND role = 'super_admin'
  AND status = 'active';
