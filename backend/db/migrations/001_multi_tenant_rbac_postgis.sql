-- ============================================================================
-- Medishop Connect: 3-Dashboard Multi-Tenant RBAC + PostGIS Migration Script
-- Database: PostgreSQL 15+ with PostGIS Extension
-- Roles: 'customer' | 'shop_owner' | 'admin'
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "postgis";

-- Helper functions for session/JWT-backed RLS (compatible with pg SET LOCAL or Supabase auth.uid())
CREATE OR REPLACE FUNCTION current_app_user_id() RETURNS UUID AS $$
BEGIN
  RETURN COALESCE(
    NULLIF(current_setting('app.current_user_id', true), '')::UUID,
    NULLIF(current_setting('request.jwt.claim.sub', true), '')::UUID
  );
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION current_app_user_role() RETURNS TEXT AS $$
BEGIN
  RETURN COALESCE(
    NULLIF(current_setting('app.current_user_role', true), ''),
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    'anonymous'
  );
END;
$$ LANGUAGE plpgsql STABLE;

-- ============================================================================
-- 1. USERS / PROFILES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  full_name VARCHAR(160) NOT NULL,
  phone VARCHAR(24) UNIQUE NOT NULL,
  email VARCHAR(160) UNIQUE,
  role VARCHAR(20) NOT NULL CHECK (role IN ('customer', 'shop_owner', 'admin')),
  badge_id VARCHAR(64), -- Optional for 'admin' Drug Inspector profile
  pincode VARCHAR(12),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- ============================================================================
-- 2. SHOPS TABLE (With Verification Gate & PostGIS GIST Index)
-- ============================================================================
CREATE TABLE IF NOT EXISTS shops (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_name VARCHAR(200) NOT NULL,
  address TEXT NOT NULL,
  pincode VARCHAR(12) NOT NULL DEFAULT '452001',
  city_zone VARCHAR(100) NOT NULL DEFAULT 'Indore Central',
  location GEOGRAPHY(Point, 4326) NOT NULL,
  drug_license_no VARCHAR(80) UNIQUE NOT NULL, -- Form 20 / Form 21
  pharmacist_reg_no VARCHAR(80) NOT NULL,
  license_doc_url TEXT,
  verification_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'suspended')),
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  is_24_7 BOOLEAN NOT NULL DEFAULT FALSE,
  flat_store_discount NUMERIC(5,2) NOT NULL DEFAULT 12.00,
  rating NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  reviews_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- PostGIS Spatial GIST Index for millisecond ST_DWithin queries
CREATE INDEX IF NOT EXISTS idx_shops_location_gist ON shops USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_shops_verification_status ON shops(verification_status);
CREATE INDEX IF NOT EXISTS idx_shops_owner_id ON shops(owner_id);

-- ============================================================================
-- 3. MEDICINES MASTER TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS medicines (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  brand_name VARCHAR(200) NOT NULL,
  generic_salt VARCHAR(255) NOT NULL,
  schedule_type VARCHAR(10) NOT NULL CHECK (schedule_type IN ('OTC', 'H', 'H1', 'X')),
  mrp NUMERIC(10,2) NOT NULL CHECK (mrp >= 0),
  manufacturer VARCHAR(180),
  pack_size VARCHAR(80),
  category VARCHAR(100),
  is_banned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_medicines_schedule_type ON medicines(schedule_type);
CREATE INDEX IF NOT EXISTS idx_medicines_generic_salt ON medicines(LOWER(generic_salt));

-- ============================================================================
-- 4. SHOP INVENTORY TABLE (Strict Shop-Owner Isolation)
-- ============================================================================
CREATE TABLE IF NOT EXISTS shop_inventory (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
  selling_price NUMERIC(10,2) NOT NULL CHECK (selling_price >= 0),
  discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (discount_percent >= 0 AND discount_percent <= 90),
  stock_qty INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  batch_no VARCHAR(80) NOT NULL,
  expiry_date DATE NOT NULL,
  authenticity_status VARCHAR(30) NOT NULL DEFAULT 'VERIFIED_AUTHENTIC'
    CHECK (authenticity_status IN ('VERIFIED_AUTHENTIC', 'SUSPECT_NSQ', 'PROHIBITED_SALE')),
  wholesaler_dl VARCHAR(80),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (shop_id, medicine_id, batch_no)
);

CREATE INDEX IF NOT EXISTS idx_shop_inventory_shop ON shop_inventory(shop_id);
CREATE INDEX IF NOT EXISTS idx_shop_inventory_expiry ON shop_inventory(expiry_date);

-- ============================================================================
-- 5. PICKUP HOLDS TABLE (1-Hour Reservation Queue)
-- ============================================================================
CREATE TABLE IF NOT EXISTS pickup_holds (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  hold_code VARCHAR(32) UNIQUE NOT NULL,
  customer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  items JSONB NOT NULL, -- [{ medicine_id, brand_name, qty, mrp, selling_price, discount_percent, schedule_type }]
  prescription_url TEXT, -- Mandatory if any item has schedule_type IN ('H', 'H1')
  has_restricted_schedule BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'completed', 'expired', 'rejected')),
  total_mrp NUMERIC(10,2) NOT NULL,
  total_net_price NUMERIC(10,2) NOT NULL,
  total_savings NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '60 minutes')
);

CREATE INDEX IF NOT EXISTS idx_pickup_holds_customer ON pickup_holds(customer_id);
CREATE INDEX IF NOT EXISTS idx_pickup_holds_shop_status ON pickup_holds(shop_id, status);

-- ============================================================================
-- 6. COMPLIANCE LOGS TABLE (Admin / Drug Inspector Audit Trail)
-- ============================================================================
CREATE TABLE IF NOT EXISTS compliance_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID REFERENCES shops(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type VARCHAR(40) NOT NULL CHECK (event_type IN (
    'KYC_SUBMITTED',
    'LICENSE_APPROVED',
    'LICENSE_SUSPENDED',
    'LICENSE_REINSTATED',
    'EXPIRED_STOCK_FLAG',
    'SCHEDULE_H1_DISPENSED',
    'PROHIBITED_DRUG_FLAG'
  )),
  severity VARCHAR(16) NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compliance_logs_shop ON compliance_logs(shop_id);
CREATE INDEX IF NOT EXISTS idx_compliance_logs_event ON compliance_logs(event_type);

-- ============================================================================
-- 7. UPDATED POSTGIS BASKET-RANKING RPC (STRICTLY VERIFIED SHOPS ONLY)
-- ============================================================================
CREATE OR REPLACE FUNCTION rank_nearby_verified_shops_for_basket(
  user_lat DOUBLE PRECISION,
  user_lng DOUBLE PRECISION,
  radius_meters DOUBLE PRECISION,
  basket JSONB -- e.g. '[{"medicine_id": "...", "qty": 2}]'
)
RETURNS TABLE (
  shop_id UUID,
  shop_name VARCHAR,
  address TEXT,
  distance_km NUMERIC,
  items_available_count INT,
  total_items_requested INT,
  is_fully_stocked BOOLEAN,
  total_mrp NUMERIC,
  total_net_price NUMERIC,
  total_savings NUMERIC,
  requires_prescription BOOLEAN
) AS $$
DECLARE
  user_point GEOGRAPHY := ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography;
  req_count INT := jsonb_array_length(basket);
BEGIN
  RETURN QUERY
  WITH req_items AS (
    SELECT
      (elem->>'medicine_id')::UUID AS medicine_id,
      GREATEST(1, (elem->>'qty')::INT) AS req_qty
    FROM jsonb_array_elements(basket) AS elem
  ),
  nearby_verified_shops AS (
    SELECT
      s.id,
      s.shop_name,
      s.address,
      ROUND((ST_Distance(s.location, user_point) / 1000.0)::NUMERIC, 2) AS dist_km
    FROM shops s
    WHERE s.verification_status = 'verified' -- STRICT VERIFICATION GATE
      AND s.is_open = TRUE
      AND ST_DWithin(s.location, user_point, radius_meters)
  ),
  shop_calc AS (
    SELECT
      nvs.id AS s_id,
      nvs.shop_name,
      nvs.address,
      nvs.dist_km,
      COUNT(CASE
        WHEN si.id IS NOT NULL
         AND si.stock_qty >= ri.req_qty
         AND si.expiry_date > CURRENT_DATE
         AND si.authenticity_status = 'VERIFIED_AUTHENTIC'
         AND m.is_banned = FALSE
        THEN 1
      END)::INT AS avail_cnt,
      SUM(m.mrp * ri.req_qty)::NUMERIC(10,2) AS sum_mrp,
      SUM(
        COALESCE(
          NULLIF(si.selling_price, 0),
          m.mrp * (1 - COALESCE(si.discount_percent, 0) / 100.0)
        ) * ri.req_qty
      )::NUMERIC(10,2) AS sum_net,
      BOOL_OR(m.schedule_type IN ('H', 'H1')) AS needs_rx
    FROM nearby_verified_shops nvs
    CROSS JOIN req_items ri
    JOIN medicines m ON m.id = ri.medicine_id
    LEFT JOIN shop_inventory si
      ON si.shop_id = nvs.id
     AND si.medicine_id = ri.medicine_id
    GROUP BY nvs.id, nvs.shop_name, nvs.address, nvs.dist_km
  )
  SELECT
    sc.s_id,
    sc.shop_name,
    sc.address,
    sc.dist_km,
    sc.avail_cnt,
    req_count,
    (sc.avail_cnt = req_count),
    sc.sum_mrp,
    sc.sum_net,
    ROUND((sc.sum_mrp - sc.sum_net)::NUMERIC, 2),
    sc.needs_rx
  FROM shop_calc sc
  ORDER BY (sc.avail_cnt = req_count) DESC, sc.avail_cnt DESC, sc.sum_net ASC, sc.dist_km ASC;
END;
$$ LANGUAGE plpgsql STABLE;

-- ============================================================================
-- 8. ROW-LEVEL SECURITY (RLS) POLICIES — STRICT MULTI-TENANT ISOLATION
-- ============================================================================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicines ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE pickup_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE compliance_logs ENABLE ROW LEVEL SECURITY;

-- USERS: Self-read or Admin full audit visibility
CREATE POLICY users_self_or_admin_select ON users
  FOR SELECT USING (
    id = current_app_user_id() OR current_app_user_role() = 'admin'
  );

-- MEDICINES: Readable by all authenticated users; modifiable only by Admin
CREATE POLICY medicines_read_all ON medicines
  FOR SELECT USING (
    (is_banned = FALSE) OR current_app_user_role() IN ('admin', 'shop_owner')
  );
CREATE POLICY medicines_admin_write ON medicines
  FOR ALL USING (current_app_user_role() = 'admin');

-- SHOPS: Customers only see verified shops; Shop Owners see their own shop; Admin sees all
CREATE POLICY shops_visibility_policy ON shops
  FOR SELECT USING (
    verification_status = 'verified'
    OR owner_id = current_app_user_id()
    OR current_app_user_role() = 'admin'
  );
CREATE POLICY shops_owner_insert ON shops
  FOR INSERT WITH CHECK (
    owner_id = current_app_user_id() AND current_app_user_role() = 'shop_owner'
  );
CREATE POLICY shops_owner_or_admin_update ON shops
  FOR UPDATE USING (
    owner_id = current_app_user_id() OR current_app_user_role() = 'admin'
  );

-- SHOP INVENTORY: Strict Isolation — Shop Owners can ONLY CRUD rows for their own shop_id
CREATE POLICY inventory_customer_verified_select ON shop_inventory
  FOR SELECT USING (
    (
      current_app_user_role() = 'customer'
      AND authenticity_status = 'VERIFIED_AUTHENTIC'
      AND expiry_date > CURRENT_DATE
      AND shop_id IN (SELECT id FROM shops WHERE verification_status = 'verified' AND is_open = TRUE)
    )
    OR shop_id IN (SELECT id FROM shops WHERE owner_id = current_app_user_id())
    OR current_app_user_role() = 'admin'
  );

CREATE POLICY inventory_shop_owner_insert ON shop_inventory
  FOR INSERT WITH CHECK (
    current_app_user_role() = 'shop_owner'
    AND shop_id IN (SELECT id FROM shops WHERE owner_id = current_app_user_id())
  );

CREATE POLICY inventory_shop_owner_update ON shop_inventory
  FOR UPDATE USING (
    current_app_user_role() = 'shop_owner'
    AND shop_id IN (SELECT id FROM shops WHERE owner_id = current_app_user_id())
  );

CREATE POLICY inventory_shop_owner_delete ON shop_inventory
  FOR DELETE USING (
    current_app_user_role() = 'shop_owner'
    AND shop_id IN (SELECT id FROM shops WHERE owner_id = current_app_user_id())
  );

-- PICKUP HOLDS: Customer sees own holds; Shop Owner sees/updates holds for own shop; Admin sees all
CREATE POLICY holds_select_policy ON pickup_holds
  FOR SELECT USING (
    customer_id = current_app_user_id()
    OR shop_id IN (SELECT id FROM shops WHERE owner_id = current_app_user_id())
    OR current_app_user_role() = 'admin'
  );
CREATE POLICY holds_customer_insert ON pickup_holds
  FOR INSERT WITH CHECK (
    customer_id = current_app_user_id() AND current_app_user_role() = 'customer'
  );
CREATE POLICY holds_shop_owner_update ON pickup_holds
  FOR UPDATE USING (
    (current_app_user_role() = 'shop_owner' AND shop_id IN (SELECT id FROM shops WHERE owner_id = current_app_user_id()))
    OR (current_app_user_role() = 'customer' AND customer_id = current_app_user_id())
    OR current_app_user_role() = 'admin'
  );

-- COMPLIANCE LOGS: Admin full audit visibility; Shop Owner can read logs for their own shop
CREATE POLICY compliance_logs_read_policy ON compliance_logs
  FOR SELECT USING (
    current_app_user_role() = 'admin'
    OR (current_app_user_role() = 'shop_owner' AND shop_id IN (SELECT id FROM shops WHERE owner_id = current_app_user_id()))
  );
CREATE POLICY compliance_logs_admin_insert ON compliance_logs
  FOR INSERT WITH CHECK (
    current_app_user_role() IN ('admin', 'shop_owner')
  );
