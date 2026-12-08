-- ============================================================================
-- Medishop Connect: Auth->Profile DB Trigger & Indore, MP PostGIS Seed
-- Migration 004
-- ============================================================================

-- Update default city/pincode on shops table to Indore, Madhya Pradesh
ALTER TABLE shops ALTER COLUMN pincode SET DEFAULT '452001';
ALTER TABLE shops ALTER COLUMN city_zone SET DEFAULT 'Indore Central';

-- 1. Automatic Database Trigger: Sync new auth signups into public.users / profiles
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
DECLARE
  assigned_role TEXT := COALESCE(NULLIF(NEW.raw_user_meta_data->>'role', ''), 'customer');
  user_name TEXT := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), 'Medishop User');
  user_phone TEXT := COALESCE(NULLIF(NEW.raw_user_meta_data->>'phone', ''), NEW.phone, NEW.id::text);
  user_pincode TEXT := COALESCE(NULLIF(NEW.raw_user_meta_data->>'pincode', ''), '452001');
BEGIN
  IF assigned_role NOT IN ('customer', 'shop_owner', 'admin') THEN
    assigned_role := 'customer';
  END IF;

  INSERT INTO public.users (id, full_name, phone, email, role, pincode, created_at)
  VALUES (
    NEW.id,
    user_name,
    user_phone,
    NEW.email,
    assigned_role,
    user_pincode,
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    phone = EXCLUDED.phone,
    email = COALESCE(EXCLUDED.email, public.users.email),
    role = EXCLUDED.role;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Attach trigger cleanly when Supabase auth.users exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'auth' AND table_name = 'users'
  ) THEN
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();
  END IF;
END $$;

-- 2. Indore, Madhya Pradesh Seed Users & Verified Pharmacies (ST_MakePoint(lng, lat))
INSERT INTO users (id, full_name, phone, email, role, pincode)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'Nitin Singh', '9845012345', 'nitin.singh@example.in', 'customer', '452010'),
  ('22222222-2222-4222-8222-222222222201', 'Chirag Sharma', '9845022334', 'chirag@sanjivanichemist.in', 'shop_owner', '452010'),
  ('22222222-2222-4222-8222-222222222202', 'Apollo Retail Ops', '7312525678', 'hub.palasia@apollopharmacy.in', 'shop_owner', '452001'),
  ('22222222-2222-4222-8222-222222222203', 'Dinesh Patel', '9845144556', 'ganesh.bhawarkua@medishop.in', 'shop_owner', '452001'),
  ('22222222-2222-4222-8222-222222222204', 'Rajeev Nambiar', '9448033445', 'rajeev@medplusrajwada.in', 'shop_owner', '452002'),
  ('22222222-2222-4222-8222-222222222205', 'Meera Krishnan', '9900112233', 'meera@arogyalig.in', 'shop_owner', '452011'),
  ('33333333-3333-4333-8333-333333333301', 'Dr. Kavitha Deshpande, M.Pharm', '9000000001', 'kavitha.fda@mp.gov.in', 'admin', '452001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO shops (id, owner_id, shop_name, address, pincode, city_zone, location, drug_license_no, pharmacist_reg_no, verification_status, is_open, is_24_7, flat_store_discount)
VALUES
  (
    'aaaa1111-1111-4111-8111-111111111101',
    '22222222-2222-4222-8222-222222222201',
    'Sanjivani 24/7 Medico & Chemist',
    'Shop #12, Vijay Nagar Square, AB Road, Indore, MP',
    '452010',
    'Vijay Nagar',
    ST_SetSRID(ST_MakePoint(75.8937, 22.7533), 4326)::geography,
    'MP-IND-DL-2023-88219',
    'MPPC-REG-44102',
    'verified',
    TRUE,
    TRUE,
    14.00
  ),
  (
    'aaaa1111-1111-4111-8111-111111111102',
    '22222222-2222-4222-8222-222222222202',
    'Apollo Pharmacy Super Hub (Palasia)',
    'Plot 42, 56 Dukan Road, New Palasia, Indore, MP',
    '452001',
    'Palasia',
    ST_SetSRID(ST_MakePoint(75.8839, 22.7244), 4326)::geography,
    'MP-IND-DL-2021-34901',
    'MPPC-REG-29110',
    'verified',
    TRUE,
    TRUE,
    16.00
  ),
  (
    'aaaa1111-1111-4111-8111-111111111103',
    '22222222-2222-4222-8222-222222222203',
    'Shree Ganesh Medical & Surgical',
    'Bhawarkua Main Road, Near Tower Square, Indore, MP',
    '452001',
    'Bhawarkua',
    ST_SetSRID(ST_MakePoint(75.8676, 22.6926), 4326)::geography,
    'MP-IND-DL-2019-99412',
    'MPPC-REG-18442',
    'verified',
    TRUE,
    FALSE,
    22.00
  ),
  (
    'aaaa1111-1111-4111-8111-111111111104',
    '22222222-2222-4222-8222-222222222204',
    'MedPlus Discount Pharmacy (Rajwada)',
    'MG Road, Near Rajwada Palace, Indore, MP',
    '452002',
    'Rajwada',
    ST_SetSRID(ST_MakePoint(75.8545, 22.7177), 4326)::geography,
    'MP-IND-DL-2020-11204',
    'MPPC-REG-31008',
    'verified',
    TRUE,
    FALSE,
    20.00
  ),
  (
    'aaaa1111-1111-4111-8111-111111111105',
    '22222222-2222-4222-8222-222222222205',
    'Arogya Jan Aushadhi Kendra (LIG)',
    'LIG Square, Ring Road, Indore, MP',
    '452011',
    'LIG Square',
    ST_SetSRID(ST_MakePoint(75.8907, 22.7347), 4326)::geography,
    'MP-IND-DL-2026-55019',
    'MPPC-REG-77801',
    'pending',
    TRUE,
    FALSE,
    25.00
  )
ON CONFLICT (id) DO NOTHING;
