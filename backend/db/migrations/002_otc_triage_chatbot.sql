-- ============================================================================
-- Medishop Connect: Regulation-Compliant Symptom Triage & OTC Chatbot Schema
-- Migration 002: chat_sessions, chat_messages, doctor_consults + Strict OTC RLS
-- ============================================================================

-- Expand compliance_logs event types to audit AI chatbot OTC & Red-Flag events
ALTER TABLE compliance_logs DROP CONSTRAINT IF EXISTS compliance_logs_event_type_check;
ALTER TABLE compliance_logs ADD CONSTRAINT compliance_logs_event_type_check CHECK (
  event_type IN (
    'KYC_SUBMITTED',
    'LICENSE_APPROVED',
    'LICENSE_SUSPENDED',
    'LICENSE_REINSTATED',
    'EXPIRED_STOCK_FLAG',
    'SCHEDULE_H1_DISPENSED',
    'PROHIBITED_DRUG_FLAG',
    'AI_OTC_SUGGESTION',
    'AI_RED_FLAG_ESCALATION'
  )
);

-- ============================================================================
-- 1. CHAT SESSIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS chat_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  triage_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  escalated_to_doctor BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_sessions_customer ON chat_sessions(customer_id);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_escalated ON chat_sessions(escalated_to_doctor);

-- ============================================================================
-- 2. CHAT MESSAGES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  sender VARCHAR(16) NOT NULL CHECK (sender IN ('user', 'bot', 'doctor')),
  message_text TEXT NOT NULL,
  suggested_medicines JSONB NOT NULL DEFAULT '[]'::jsonb, -- Strictly OTC medicine UUIDs only
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id, created_at);

-- ============================================================================
-- 3. DOCTOR CONSULTS HANDOFF QUEUE
-- ============================================================================
CREATE TABLE IF NOT EXISTS doctor_consults (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id UUID REFERENCES chat_sessions(id) ON DELETE SET NULL,
  symptoms_summary TEXT NOT NULL,
  doctor_notes TEXT,
  e_prescription_url TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_doctor_consults_customer ON doctor_consults(customer_id);
CREATE INDEX IF NOT EXISTS idx_doctor_consults_status ON doctor_consults(status);

-- ============================================================================
-- 4. STRICT OTC-ONLY POSTGIS SEARCH RPC FOR AI CHATBOT TOOL CALLING
-- Never returns Schedule H, H1, or X medicines under any condition.
-- ============================================================================
CREATE OR REPLACE FUNCTION search_otc_medicines_nearby(
  p_symptom_tag TEXT,
  p_generic_salt TEXT,
  p_user_lat DOUBLE PRECISION,
  p_user_lng DOUBLE PRECISION,
  p_radius_meters DOUBLE PRECISION DEFAULT 5000.0
)
RETURNS TABLE (
  medicine_id UUID,
  brand_name VARCHAR,
  generic_salt VARCHAR,
  schedule_type VARCHAR,
  mrp NUMERIC,
  nearest_shop_id UUID,
  nearest_shop_name VARCHAR,
  distance_km NUMERIC,
  lowest_net_price NUMERIC
) AS $$
DECLARE
  user_point GEOGRAPHY := ST_SetSRID(ST_MakePoint(p_user_lng, p_user_lat), 4326)::geography;
BEGIN
  RETURN QUERY
  SELECT DISTINCT ON (m.id)
    m.id AS medicine_id,
    m.brand_name,
    m.generic_salt,
    m.schedule_type,
    m.mrp,
    s.id AS nearest_shop_id,
    s.shop_name AS nearest_shop_name,
    ROUND((ST_Distance(s.location, user_point) / 1000.0)::NUMERIC, 2) AS distance_km,
    ROUND(COALESCE(NULLIF(si.selling_price, 0), m.mrp * (1 - COALESCE(si.discount_percent, 0) / 100.0))::NUMERIC, 2) AS lowest_net_price
  FROM medicines m
  LEFT JOIN shop_inventory si
    ON si.medicine_id = m.id
   AND si.stock_qty > 0
   AND si.expiry_date > CURRENT_DATE
   AND si.authenticity_status = 'VERIFIED_AUTHENTIC'
  LEFT JOIN shops s
    ON s.id = si.shop_id
   AND s.verification_status = 'verified'
   AND s.is_open = TRUE
   AND ST_DWithin(s.location, user_point, p_radius_meters)
  WHERE m.schedule_type = 'OTC' -- HARD REGULATORY GUARDRAIL: OTC ONLY
    AND m.is_banned = FALSE
    AND (
      COALESCE(p_generic_salt, '') = ''
      OR m.generic_salt ILIKE '%' || p_generic_salt || '%'
      OR m.category ILIKE '%' || COALESCE(p_symptom_tag, '') || '%'
      OR m.brand_name ILIKE '%' || COALESCE(p_symptom_tag, '') || '%'
    )
  ORDER BY m.id, lowest_net_price ASC NULLS LAST, distance_km ASC NULLS LAST;
END;
$$ LANGUAGE plpgsql STABLE;

-- ============================================================================
-- 5. ROW-LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_consults ENABLE ROW LEVEL SECURITY;

-- CHAT SESSIONS: Customer sees/writes only own sessions; Admin has read-only compliance audit access
CREATE POLICY chat_sessions_customer_rw ON chat_sessions
  FOR ALL USING (customer_id = current_app_user_id())
  WITH CHECK (customer_id = current_app_user_id() AND current_app_user_role() = 'customer');

CREATE POLICY chat_sessions_admin_readonly ON chat_sessions
  FOR SELECT USING (current_app_user_role() = 'admin');

-- CHAT MESSAGES: Customer sees/writes messages belonging to own session; Admin read-only audit
CREATE POLICY chat_messages_customer_rw ON chat_messages
  FOR ALL USING (
    session_id IN (SELECT id FROM chat_sessions WHERE customer_id = current_app_user_id())
  )
  WITH CHECK (
    current_app_user_role() = 'customer'
    AND session_id IN (SELECT id FROM chat_sessions WHERE customer_id = current_app_user_id())
  );

CREATE POLICY chat_messages_admin_readonly ON chat_messages
  FOR SELECT USING (current_app_user_role() = 'admin');

-- DOCTOR CONSULTS: Customer sees/creates own consult tickets; Admin read-only audit
CREATE POLICY doctor_consults_customer_rw ON doctor_consults
  FOR ALL USING (customer_id = current_app_user_id())
  WITH CHECK (customer_id = current_app_user_id() AND current_app_user_role() = 'customer');

CREATE POLICY doctor_consults_admin_readonly ON doctor_consults
  FOR SELECT USING (current_app_user_role() = 'admin');
