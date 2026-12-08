import http from 'http';
import assert from 'assert';

const TEST_PORT = Number(process.env.PORT || 5000);

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = {};
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request({ host: 'localhost', port: TEST_PORT, path, method, headers }, (res) => {
      let data = '';
      res.on('data', chunk => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  console.log('--- STARTING MEDISHOP CONNECT 3-DASHBOARD RBAC TESTS ---');

  // 1. Health check
  const health = await request('GET', '/api/health');
  assert.strictEqual(health.status, 200);
  console.log('1. /api/health:', health.status, health.data.system, 'v' + health.data.version);

  // 2. Register Customer
  const custReg = await request('POST', '/api/auth/register', {
    role: 'customer',
    full_name: 'Priya Nair',
    phone: '9845099887',
    pincode: '452010',
    lat: 22.7196,
    lng: 75.8577
  });
  assert.strictEqual(custReg.status, 201);
  assert.strictEqual(custReg.data.redirectTo, '/search');
  const customerToken = custReg.data.token;
  console.log('2. Customer Register -> Token & Redirect:', custReg.data.redirectTo);

  // 3. Register New Shop Partner -> Must default to verification_status = 'pending' & save real lat/lng
  const shopReg = await request('POST', '/api/auth/register', {
    role: 'shop_owner',
    full_name: 'Suresh Pillai',
    phone: '9845088776',
    shop_name: 'CureWell Verification Gate Pharmacy',
    address: '24 AB Road, Vijay Nagar, Indore',
    city_zone: 'Vijay Nagar',
    pincode: '452010',
    lat: 22.7510,
    lng: 75.8910,
    drug_license_no: 'MP-IND-DL-2026-91823',
    pharmacist_reg_no: 'MPPC-REG-91823'
  });
  assert.strictEqual(shopReg.status, 201);
  assert.strictEqual(shopReg.data.shop.verification_status, 'pending');
  assert.strictEqual(shopReg.data.shop.lat, 22.751);
  assert.strictEqual(shopReg.data.shop.lng, 75.891);
  assert.strictEqual(shopReg.data.redirectTo, '/partner/dashboard');
  const newShopId = shopReg.data.shop.id;
  const newShopToken = shopReg.data.token;
  console.log('3. Shop Partner Register -> status:', shopReg.data.shop.verification_status, 'Redirect:', shopReg.data.redirectTo);

  // 4. RBAC Enforcement Checks (401/403)
  const noAuthShops = await request('GET', '/api/customer/shops');
  assert.strictEqual(noAuthShops.status, 401);

  const custHitPartner = await request('GET', '/api/partner/shop', null, customerToken);
  assert.strictEqual(custHitPartner.status, 403);
  assert.strictEqual(custHitPartner.data.redirectTo, '/search');

  const custHitAdmin = await request('GET', '/api/admin/compliance', null, customerToken);
  assert.strictEqual(custHitAdmin.status, 403);

  const shopHitAdmin = await request('GET', '/api/admin/compliance', null, newShopToken);
  assert.strictEqual(shopHitAdmin.status, 403);
  assert.strictEqual(shopHitAdmin.data.redirectTo, '/partner/dashboard');

  // Strict Tenant Isolation: newShopToken cannot modify shop-1's inventory ('inv-1')
  const crossTenantUpdate = await request('PUT', '/api/partner/inventory/inv-1', { stock_qty: 999 }, newShopToken);
  assert.strictEqual(crossTenantUpdate.status, 403);
  console.log('4. RBAC & Tenant Isolation Guards Verified (401 & 403 enforced)');

  // 5. Verification Gate Check: New pending shop MUST be excluded from Customer Search
  const custShopsBefore = await request('GET', '/api/customer/shops?radius=10', null, customerToken);
  assert.strictEqual(custShopsBefore.data.shops.some(s => s.id === newShopId), false);
  console.log('5. Verification Gate Verified: Pending shop excluded from Customer Search');

  // 6. Admin Login -> Approve Shop -> Now visible in Customer Search
  const adminLogin = await request('POST', '/api/auth/login', { identifier: 'FDA-MP-INSP-042', role: 'admin' });
  assert.strictEqual(adminLogin.status, 200);
  assert.strictEqual(adminLogin.data.redirectTo, '/admin/compliance');
  const adminToken = adminLogin.data.token;

  const approveRes = await request('PATCH', `/api/admin/shops/${newShopId}/verification`, {
    verification_status: 'verified',
    notes: 'Form 20/21 & Pharmacist Reg verified cleanly.'
  }, adminToken);
  assert.strictEqual(approveRes.status, 200);

  const custShopsAfter = await request('GET', '/api/customer/shops?lat=22.7196&lng=75.8577&radius=10', null, customerToken);
  assert.strictEqual(custShopsAfter.data.shops.some(s => s.id === newShopId), true);
  console.log('6. Admin Verification Approved -> Shop now discoverable in Customer PostGIS Search');

  // 7. Customer Basket Estimate & Schedule H/H1 Prescription Mandatory Check
  const basketEst = await request('POST', '/api/customer/basket/estimate', {
    user_lat: 22.7196,
    user_lng: 75.8577,
    radius_km: 10,
    items: [{ id: 'med-1', qty: 1 }, { id: 'med-7', qty: 1 }]
  }, customerToken);
  assert.strictEqual(basketEst.status, 200);
  assert.strictEqual(basketEst.data.requires_prescription, true);

  const holdWithoutRx = await request('POST', '/api/customer/holds', {
    shop_id: 'shop-1',
    items: [{ id: 'med-7', qty: 1 }]
  }, customerToken);
  assert.strictEqual(holdWithoutRx.status, 400);

  const holdWithRx = await request('POST', '/api/customer/holds', {
    shop_id: 'shop-1',
    prescription_url: '/uploads/rx-test-h1.pdf',
    items: [{ id: 'med-7', qty: 1 }]
  }, customerToken);
  assert.strictEqual(holdWithRx.status, 201);
  console.log('7. Schedule H/H1 Prescription Gate & 1-Hr Hold Creation Verified:', holdWithRx.data.hold.hold_code);

  // 8. Shop Owner Accepts & Completes Hold
  const owner1Login = await request('POST', '/api/auth/login', { identifier: 'MP-IND-DL-2023-88219', role: 'shop_owner' });
  const owner1Token = owner1Login.data.token;
  const acceptRes = await request('PATCH', `/api/partner/holds/${holdWithRx.data.hold.id}/status`, { status: 'accepted' }, owner1Token);
  assert.strictEqual(acceptRes.status, 200);
  const completeRes = await request('PATCH', `/api/partner/holds/${holdWithRx.data.hold.id}/status`, { status: 'completed' }, owner1Token);
  assert.strictEqual(completeRes.status, 200);
  console.log('8. Partner Hold Accept -> Dispense Completed & H1 Logged');

  // 9. Admin Compliance & PostGIS Shortage Heatmap
  const compRes = await request('GET', '/api/admin/compliance', null, adminToken);
  assert.strictEqual(compRes.status, 200);
  assert.ok(compRes.data.flagged_expired_batches.length >= 1);

  const heatRes = await request('GET', '/api/admin/analytics/heatmap', null, adminToken);
  assert.strictEqual(heatRes.status, 200);
  assert.ok(heatRes.data.zones.length >= 4);
  console.log('9. Admin Compliance Flags & PostGIS Geospatial Heatmap Verified (Zones:', heatRes.data.zones.length + ')');

  // 10. Regulation-Compliant Symptom Triage & OTC Chatbot Tests (incl. Weight & Diabetes/BP/Other Disease checks)
  // 10a. Initial symptom MUST ask missing triage fields before recommending any OTC drug
  const triageStep1 = await request('POST', '/api/chat/triage', {
    message: 'Fever & Body Ache',
    triage_patch: { symptom: 'fever' }
  }, customerToken);
  assert.strictEqual(triageStep1.status, 200);
  assert.strictEqual(triageStep1.data.message.suggested_cards.length, 0);

  // 10b. Providing age + duration + allergies WITHOUT weight or Diabetes/BP MUST pause & ask for weight first
  const triageNeedWeight = await request('POST', '/api/chat/triage', {
    session_id: triageStep1.data.session_id,
    message: 'Patient is an adult (18+ years)',
    triage_patch: { age_group: 'Adult (18+ years)' }
  }, customerToken);
  assert.strictEqual(triageNeedWeight.status, 200);
  assert.strictEqual(triageNeedWeight.data.message.suggested_cards.length, 0);
  assert.ok(triageNeedWeight.data.message.message_text.toLowerCase().includes('weight'));

  // 10c. Providing weight + duration WITHOUT chronic disease check MUST pause & ask about Diabetes/BP/other diseases
  const triageNeedChronic = await request('POST', '/api/chat/triage', {
    session_id: triageStep1.data.session_id,
    message: 'Weight is 65 kg, duration 1-2 days mild',
    triage_patch: {
      weight_kg: '65 kg',
      duration_severity: '1-2 days, mild'
    }
  }, customerToken);
  assert.strictEqual(triageNeedChronic.status, 200);
  assert.strictEqual(triageNeedChronic.data.message.suggested_cards.length, 0);
  assert.ok(triageNeedChronic.data.message.message_text.toLowerCase().includes('diabetes'));
  assert.ok(triageNeedChronic.data.message.message_text.toLowerCase().includes('bp'));

  // 10d. Completing 5-step triage with Diabetes & BP + no drug allergies returns strictly OTC medicines with disease precautions
  const triageStep2 = await request('POST', '/api/chat/triage', {
    session_id: triageStep1.data.session_id,
    message: 'Patient has Diabetes and BP, no drug allergies or liver issues',
    triage_patch: {
      chronic_conditions: 'Diabetes & Blood Pressure (BP)',
      allergies_conditions: 'None'
    }
  }, customerToken);
  assert.strictEqual(triageStep2.status, 200);
  const otcCards = triageStep2.data.message.suggested_cards;
  assert.ok(otcCards.length >= 1);
  assert.ok(otcCards.every(c => c.schedule_type === 'OTC'));
  assert.ok(!otcCards.some(c => c.medicine_id === 'med-14')); // ORS glucose/sodium excluded for Diabetes/BP
  assert.ok(otcCards[0].safety_warning.toLowerCase().includes('diabetes'));
  assert.ok(otcCards[0].safety_warning.toLowerCase().includes('bp'));

  // 10c. Red-Flag symptom (>102F / chest pain) MUST stop OTC suggestions & offer Doctor Consult
  const redFlagRes = await request('POST', '/api/chat/triage', {
    message: 'I have chest pain and high fever 103F for 4 days'
  }, customerToken);
  assert.strictEqual(redFlagRes.status, 200);
  assert.strictEqual(redFlagRes.data.escalated_to_doctor, true);
  assert.strictEqual(redFlagRes.data.message.suggested_cards.length, 0);
  assert.ok(redFlagRes.data.message.red_flag_alert);

  // 10d. Doctor Consult handoff + Admin AI Audit Verification
  const consultRes = await request('POST', '/api/chat/consult', {
    session_id: redFlagRes.data.session_id,
    symptoms_summary: 'Chest pain + high fever >102F'
  }, customerToken);
  assert.strictEqual(consultRes.status, 201);
  assert.strictEqual(consultRes.data.consult.status, 'requested');

  const aiAuditRes = await request('GET', '/api/admin/ai-audit', null, adminToken);
  assert.strictEqual(aiAuditRes.status, 200);
  assert.strictEqual(aiAuditRes.data.audit_summary.zero_schedule_h_h1_x_verified, true);
  assert.strictEqual(aiAuditRes.data.audit_summary.non_otc_schedule_violations, 0);
  console.log('10. OTC Triage Chatbot, Red-Flag Escalation, Doctor Consult & Admin AI Audit Verified (0 non-OTC violations)');

  // 11. Live PostGIS /api/shops/nearby Spatial Map Query Verification (Indore, MP)
  const nearbyMapRes = await request('POST', '/api/shops/nearby', {
    user_lat: 22.7196,
    user_lng: 75.8577,
    radius_meters: 10000,
    medicine_ids: ['med-1', 'med-3']
  }, customerToken);
  assert.strictEqual(nearbyMapRes.status, 200);
  assert.ok(nearbyMapRes.data.shops.length >= 4);
  const firstShop = nearbyMapRes.data.shops[0];
  assert.ok(typeof firstShop.lat === 'number' && typeof firstShop.lng === 'number');
  assert.ok(firstShop.lat > 22 && firstShop.lat < 23);
  assert.ok(firstShop.lng > 75 && firstShop.lng < 76);
  console.log('11. /api/shops/nearby Indore PostGIS Spatial Query Verified:', nearbyMapRes.data.count, 'verified Indore shops');

  // 12. Unified Vision OCR (/api/ocr/extract) Guardrails & Bulk Inventory Upsert Verification
  const ocrBaseUrl = `http://localhost:${TEST_PORT}/api/ocr/extract`;

  // 12a. Missing file returns explicit 400 error
  const emptyForm = new FormData();
  emptyForm.append('mode', 'prescription');
  const missingFileRes = await fetch(ocrBaseUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: emptyForm
  });
  const missingFileJson = await missingFileRes.json();
  assert.strictEqual(missingFileRes.status, 400);
  assert.ok(missingFileJson.error);

  // 12b. Unsupported file format returns explicit 400 error
  const badMimeForm = new FormData();
  badMimeForm.append('mode', 'prescription');
  badMimeForm.append('file', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');
  const badMimeRes = await fetch(ocrBaseUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: badMimeForm
  });
  const badMimeJson = await badMimeRes.json();
  assert.strictEqual(badMimeRes.status, 400);
  assert.ok(badMimeJson.error.toLowerCase().includes('unsupported'));

  // 12c. RBAC mode enforcement (customer blocked from distributor_bill, shop_owner blocked from prescription)
  const wrongRoleForm = new FormData();
  wrongRoleForm.append('mode', 'distributor_bill');
  wrongRoleForm.append('file', new Blob([Uint8Array.from([137, 80, 78, 71])], { type: 'image/png' }), 'bill.png');
  const wrongRoleRes = await fetch(ocrBaseUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: wrongRoleForm
  });
  assert.strictEqual(wrongRoleRes.status, 403);

  const wrongShopRoleForm = new FormData();
  wrongShopRoleForm.append('mode', 'prescription');
  wrongShopRoleForm.append('file', new Blob([Uint8Array.from([137, 80, 78, 71])], { type: 'image/png' }), 'rx.png');
  const wrongShopRoleRes = await fetch(ocrBaseUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${newShopToken}` },
    body: wrongShopRoleForm
  });
  assert.strictEqual(wrongShopRoleRes.status, 403);

  // 12d. Missing GEMINI_API_KEY returns explicit 503 error (no silent failure)
  if (!process.env.GEMINI_API_KEY) {
    const validImgForm = new FormData();
    validImgForm.append('mode', 'prescription');
    validImgForm.append('file', new Blob([Uint8Array.from([137, 80, 78, 71])], { type: 'image/png' }), 'rx.png');
    const noKeyRes = await fetch(ocrBaseUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
      body: validImgForm
    });
    const noKeyJson = await noKeyRes.json();
    assert.strictEqual(noKeyRes.status, 503);
    assert.ok(noKeyJson.error.includes('GEMINI_API_KEY'));
  }

  // 12e. Bulk Upsert: creates new medicine + batch, then increments stock_qty on same batch
  const bulkBlocked = await request('POST', '/api/partner/inventory/bulk-upsert', { items: [] }, customerToken);
  assert.strictEqual(bulkBlocked.status, 403);

  const uniqueBatch = `OCR-${Date.now()}`;
  const bulkRes1 = await request('POST', '/api/partner/inventory/bulk-upsert', {
    invoice_no: 'INV-TEST-881',
    supplier_name: 'Central Pharma Stockists',
    items: [
      {
        medicine_name: `Calpol 650 OCR Test ${uniqueBatch}`,
        generic_salt: 'Paracetamol (650mg)',
        batch_no: uniqueBatch,
        expiry_date: '2028-06-30',
        stock_qty: 25,
        mrp: 35,
        selling_price: 29.75,
        discount_percent: 15
      }
    ]
  }, newShopToken);
  assert.strictEqual(bulkRes1.status, 200);
  assert.strictEqual(bulkRes1.data.added_count, 1);
  assert.strictEqual(bulkRes1.data.created_medicines_count, 1);

  const bulkRes2 = await request('POST', '/api/partner/inventory/bulk-upsert', {
    invoice_no: 'INV-TEST-882',
    supplier_name: 'Central Pharma Stockists',
    items: [
      {
        medicine_name: `Calpol 650 OCR Test ${uniqueBatch}`,
        generic_salt: 'Paracetamol (650mg)',
        batch_no: uniqueBatch,
        expiry_date: '2028-06-30',
        stock_qty: 15,
        mrp: 35,
        selling_price: 29.75,
        discount_percent: 15
      }
    ]
  }, newShopToken);
  assert.strictEqual(bulkRes2.status, 200);
  assert.strictEqual(bulkRes2.data.updated_count, 1);
  assert.strictEqual(bulkRes2.data.items[0].stock_qty, 40);
  console.log('12. Unified Vision OCR Validation/RBAC + Partner Bulk Inventory Upsert Verified!');

  // 13. Partner Near-Expiry Clearance Discount Section API Verification
  const nearExpiryBatch = `NE-${Date.now()}`;
  const soonDate = new Date(Date.now() + 25 * 86400000).toISOString().split('T')[0];
  const addNearExpiry = await request('POST', '/api/partner/inventory', {
    medicine_id: 'med-3',
    batch_no: nearExpiryBatch,
    expiry_date: soonDate,
    stock_qty: 12,
    discount_percent: 10
  }, newShopToken);
  assert.strictEqual(addNearExpiry.status, 201);

  const applyClearance = await request('POST', '/api/partner/inventory/near-expiry-discount', {
    discount_percent: 35,
    days_threshold: 60
  }, newShopToken);
  assert.strictEqual(applyClearance.status, 200);
  assert.ok(applyClearance.data.updated_count >= 1);
  const discountedItem = applyClearance.data.items.find(i => i.batch_no === nearExpiryBatch);
  assert.ok(discountedItem);
  assert.strictEqual(discountedItem.discount_percent, 35);
  console.log('13. Partner Near-Expiry Clearance Discount Verified (35% applied to batch', nearExpiryBatch + ')');

  // 14. Partner 3-Month Expiry Alerts & AI Out-of-Stock Restock Insights Verification
  const insightsDenied = await request('GET', '/api/partner/ai-insights', null, customerToken);
  assert.strictEqual(insightsDenied.status, 403);

  const zeroStockBatch = `OOS-${Date.now()}`;
  const addZeroStock = await request('POST', '/api/partner/inventory', {
    medicine_id: 'med-5',
    batch_no: zeroStockBatch,
    expiry_date: new Date(Date.now() + 75 * 86400000).toISOString().split('T')[0], // Month 3 bucket (61-90 days)
    stock_qty: 0,
    discount_percent: 15
  }, newShopToken);
  assert.strictEqual(addZeroStock.status, 201);

  const partnerShopInsights = await request('GET', '/api/partner/shop', null, newShopToken);
  assert.strictEqual(partnerShopInsights.status, 200);
  assert.ok(partnerShopInsights.data.expiry_alerts.total_count >= 2); // nearExpiryBatch (25d -> month_1) + zeroStockBatch (75d -> month_3)
  assert.ok(partnerShopInsights.data.expiry_alerts.month_1_count >= 1);
  assert.ok(partnerShopInsights.data.expiry_alerts.month_3_count >= 1);

  const oosRec = partnerShopInsights.data.ai_restock_recommendations.find(
    r => r.medicine_id === 'med-5' && r.status_tag === 'OUT_OF_STOCK'
  );
  assert.ok(oosRec);
  assert.strictEqual(oosRec.priority, 'CRITICAL');
  assert.ok(oosRec.ai_suggestion && oosRec.recommended_reorder_qty > 0);

  const aiInsightsRes = await request('GET', '/api/partner/ai-insights', null, newShopToken);
  assert.strictEqual(aiInsightsRes.status, 200);
  assert.ok(aiInsightsRes.data.ai_executive_summary);
  assert.ok(aiInsightsRes.data.restock_stats.out_of_stock_count >= 1);
  console.log('14. Partner 3-Month Expiry Popup Alerts & AI Out-of-Stock Restock Recommendations Verified!');

  console.log('--- ALL 3-DASHBOARD RBAC + OTC CHATBOT + LIVE MAP + VISION OCR + PARTNER AI TESTS PASSED! ---');
}

runTests().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
