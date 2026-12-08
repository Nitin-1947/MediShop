-- ============================================================================
-- Medishop Connect: PostGIS Spatial Nearby Verified Shops RPC
-- Migration 003: get_nearby_verified_shops
-- ============================================================================

CREATE OR REPLACE FUNCTION get_nearby_verified_shops(
  user_lat DOUBLE PRECISION,
  user_lng DOUBLE PRECISION,
  radius_meters DOUBLE PRECISION DEFAULT 5000.0,
  medicine_ids UUID[] DEFAULT NULL
)
RETURNS TABLE (
  shop_id UUID,
  shop_name VARCHAR,
  address TEXT,
  city_zone VARCHAR,
  drug_license_no VARCHAR,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  distance_km NUMERIC,
  rating NUMERIC,
  is_24_7 BOOLEAN,
  net_basket_price NUMERIC,
  total_discount_percent NUMERIC,
  in_stock_count INT,
  requested_count INT
) AS $$
DECLARE
  user_point GEOGRAPHY := ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography;
  req_cnt INT := COALESCE(array_length(medicine_ids, 1), 0);
BEGIN
  RETURN QUERY
  SELECT
    s.id AS shop_id,
    s.shop_name,
    s.address,
    s.city_zone,
    s.drug_license_no,
    ST_Y(s.location::geometry) AS lat,
    ST_X(s.location::geometry) AS lng,
    ROUND((ST_Distance(s.location, user_point) / 1000.0)::NUMERIC, 2) AS distance_km,
    s.rating,
    s.is_24_7,
    CASE
      WHEN req_cnt = 0 THEN 0.00
      ELSE COALESCE(SUM(
        COALESCE(NULLIF(si.selling_price, 0), m.mrp * (1 - COALESCE(si.discount_percent, s.flat_store_discount) / 100.0))
      ), 0.00)::NUMERIC(10,2)
    END AS net_basket_price,
    CASE
      WHEN req_cnt = 0 OR COALESCE(SUM(m.mrp), 0) = 0 THEN s.flat_store_discount
      ELSE ROUND((((SUM(m.mrp) - SUM(COALESCE(NULLIF(si.selling_price, 0), m.mrp * (1 - COALESCE(si.discount_percent, s.flat_store_discount) / 100.0)))) / SUM(m.mrp)) * 100.0)::NUMERIC, 1)
    END AS total_discount_percent,
    CASE
      WHEN req_cnt = 0 THEN 0
      ELSE COUNT(CASE
        WHEN si.id IS NOT NULL
         AND si.stock_qty > 0
         AND si.expiry_date > CURRENT_DATE
         AND si.authenticity_status = 'VERIFIED_AUTHENTIC'
         AND m.is_banned = FALSE
        THEN 1
      END)::INT
    END AS in_stock_count,
    req_cnt AS requested_count
  FROM shops s
  LEFT JOIN UNNEST(COALESCE(medicine_ids, ARRAY[]::UUID[])) AS req_med_id ON TRUE
  LEFT JOIN medicines m ON m.id = req_med_id
  LEFT JOIN shop_inventory si ON si.shop_id = s.id AND si.medicine_id = m.id
  WHERE s.verification_status = 'verified'
    AND s.is_open = TRUE
    AND ST_DWithin(s.location, user_point, radius_meters)
  GROUP BY s.id, s.shop_name, s.address, s.city_zone, s.drug_license_no, s.location, s.rating, s.is_24_7, s.flat_store_discount
  ORDER BY
    CASE WHEN req_cnt > 0 THEN COUNT(CASE WHEN si.stock_qty > 0 AND si.authenticity_status = 'VERIFIED_AUTHENTIC' AND si.expiry_date > CURRENT_DATE THEN 1 END) ELSE 0 END DESC,
    net_basket_price ASC,
    distance_km ASC;
END;
$$ LANGUAGE plpgsql STABLE;
