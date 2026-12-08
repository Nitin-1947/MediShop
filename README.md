# Medishop Connect 💊🏥
### 3-Portal Multi-Tenant RBAC Pharmacy Network, Live Spatial Map, Vision AI OCR & State FDA Compliance Platform
**Clinical Teal & Clean Slate Edition**

[![License: MIT](https://img.shields.io/badge/License-MIT-teal.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-v18%2B%20%7C%20v20%2B-darkgreen.svg)](https://nodejs.org/)
[![Express.js](https://img.shields.io/badge/Express-4.19.2-lightgrey.svg)](https://expressjs.com/)
[![React](https://img.shields.io/badge/React-18.3.1-blue.svg)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.3.1-purple.svg)](https://vitejs.dev/)
[![Leaflet](https://img.shields.io/badge/Leaflet-1.9.4-199900.svg)](https://leafletjs.com/)
[![Gemini Vision](https://img.shields.io/badge/Gemini%202.5%20Flash-Vision%20OCR-4285F4.svg)](https://ai.google.dev/)
[![Compliance](https://img.shields.io/badge/Compliance-Drugs%20%26%20Cosmetics%20Act%201940-emerald.svg)](https://cdsco.gov.in/)

> **Medishop Connect** is a full-stack hyperlocal pharmacy marketplace and regulatory compliance platform built on a **3-Dashboard Multi-Tenant RBAC Architecture** serving **Customers** (`(customer)`), **Verified Pharmacy Partners** (`(partner)`), and **State FDA Drug Inspectors** (`(admin)`). It combines live PostGIS-compatible spatial discovery on **Leaflet + OpenStreetMap** (centered on **Indore, Madhya Pradesh** with live browser GPS), **Gemini 2.5 Flash Vision AI OCR** for doctor prescriptions and wholesale distributor bills, a **5-step regulation-compliant OTC Symptom Triage Chatbot**, near-expiry clearance discounting, and automated Schedule H/H1 & banned-drug enforcement.

---

## 📑 Table of Contents
1. [Architecture Overview & Role-Based Portals](#-architecture-overview--role-based-portals)
2. [Key Features Across Portals](#-key-features-across-portals)
3. [Backend Technology & Persistence](#-backend-technology--persistence)
4. [External APIs, Maps & Third-Party Services](#-external-apis-maps--third-party-services)
5. [Complete REST API Reference](#-complete-rest-api-reference)
6. [Database Schema & PostGIS Migrations](#-database-schema--postgis-migrations)
7. [Installation, Environment & Running Locally](#-installation-environment--running-locally)
8. [Automated Verification & Integration Tests](#-automated-verification--integration-tests)
9. [Project Directory Layout](#-project-directory-layout)
10. [Regulatory & Legal Framework](#-regulatory--legal-framework)
11. [License](#-license)

---

## 🏛 Architecture Overview & Role-Based Portals

Medishop Connect enforces unified authentication (JWT in HTTP-only/SameSite cookie + `Authorization: Bearer` header via `backend/middleware/auth.js`) and strict tenant isolation across three role-gated portals:

| Role | Default Route | Permitted Scope | Isolation & Security Guards |
| :--- | :--- | :--- | :--- |
| **`customer`** | `/search` | `/search`, `/basket`, `/holds`, `/assistant` | Sees **only** `verification_status = 'verified'` & `is_open = true` pharmacies and non-expired, non-banned stock. Blocked (`403`) from `/partner/*` & `/admin/*`. |
| **`shop_owner`** | `/partner/dashboard` | `/partner/dashboard`, `/partner/inventory`, `/partner/holds`, `/partner/kyc` | New shops start `verification_status = 'pending'` and stay hidden from Customer Search until approved by State FDA. Strict ownership guard (`req.ownedShop.id`). |
| **`admin`** | `/admin/compliance` | `/admin/compliance`, `/admin/verify-shops`, `/admin/analytics`, `/admin/banned-drugs` | State FDA / Drug Inspector oversight: KYC approval/suspension, banned/NSQ stock confiscation, compliance logs, geospatial heatmaps, and AI chatbot audit. |

---

## 🌟 Key Features Across Portals

### 1. `(customer)` Customer Portal
- **Live Nearby Pharmacy Map & Split-View (`/search`):**
  - Client-only dynamic **Leaflet (`react-leaflet`) + OpenStreetMap** map (`src/components/map/NearbyShopsMap.tsx`), centered via live `navigator.geolocation.getCurrentPosition` with **Indore, MP (`22.7196, 75.8577`)** fallback and radius pills (`1 km`, `3 km`, `5 km`, `10 km`).
  - Custom `L.divIcon` price-badge pins highlighting lowest basket price, stock fulfillment status, and bidirectional map ↔ pharmacy card focus.
- **Vision AI Prescription Scanner (`<PrescriptionOcrModal />`):**
  - Available on both `/search` and `/basket`. Calls `POST /api/ocr/extract` (`mode: 'prescription'`) with Gemini 2.5 Flash Vision to parse handwritten/printed shorthand (`Tab.`, `Cap.`, dosages, strip quantities).
  - Fuzzy matches extracted items against active medicines to display `Schedule H / H1 / X / OTC` badges, bioequivalent **Generic Salt Swap** dropdowns with savings calculations, checkbox/quantity editing, and automatic `prescription_url` attachment for 1-hour holds.
- **Multi-Item Basket Optimizer & 1-Hour Pickup Holds (`/basket`, `/holds`):**
  - Ranks verified open pharmacies by 100% stock fulfillment, lowest net discounted price, and shortest distance.
  - Locks quoted prices in a 60-minute pickup hold (`HLD-XXXXXX`) with mandatory prescription attachment whenever Schedule `H`, `H1`, or `X` items are present.
- **5-Step Regulation-Compliant OTC Symptom Triage Chatbot (`/assistant` & bottom-left Doctor Mascot widget):**
  - Interactive floating **Doctor Cartoon Mascot** widget (`DoctorCartoonMascot`) anchored at the bottom-left of the Customer Dashboard.
  - Enforces a **5-step clinical safety triage** before any OTC medicine suggestion:
    1. **Age Group** (Adult 18+ vs Pediatric `<18`)
    2. **Patient Weight (`kg`)** (e.g., `<50 kg` lower-dose threshold vs standard adult dosing; `<35 kg` escalates to Doctor Consult)
    3. **Duration & Severity** (mild `1–2 days` vs `>102°F` / `>3 days`)
    4. **Chronic Conditions — Diabetes, Blood Pressure (BP), or Other Diseases** (excludes contraindicated decongestants like Oxymetazoline for BP patients and glucose/sodium ORS for Diabetes/BP patients, adding disease-specific safety precautions)
    5. **Drug Allergies / Liver / Stomach History**
  - **Hard Regulatory Guardrails:** Strictly `WHERE schedule_type = 'OTC'` (never prescribes Schedule `H`, `H1`, or `X` drugs); escalates red-flag symptoms (chest pain, breathing difficulty, stiff neck, pregnancy, fever `>102°F`/`>3 days`, weight `<35 kg`, serious chronic cardiac/renal conditions) directly to a registered physician via **Consult a Doctor** (`POST /api/chat/consult`).
  - Streams responses token-by-token via Server-Sent Events (`text/event-stream`).

### 2. `(partner)` Pharmacy Partner Portal
- **Vision AI Wholesale Distributor Bill OCR (`<BillOcrReviewModal />`):**
  - Drag-and-drop & mobile camera capture (`capture="environment"`) uploader for JPEG, PNG, WEBP, and PDF supplier invoices (`POST /api/ocr/extract`, `mode: 'distributor_bill'`).
  - Human-in-the-loop editable review table highlighting `confidence === 'low'` or missing `batch_no`/`expiry_date` rows in amber, with `+ Add Row`, live margin/discount recalculation, and batch commit via `POST /api/partner/inventory/bulk-upsert` (upserting matched on `medicine_id + batch_no`).
- **Side-by-Side Nearest Expiry & Discount/Clearance Section (`/partner/inventory`):**
  - Left card displays non-expired stock sorted soonest-first by `days_until_expiry` with 1-click per-batch clearance buttons (`15%`, `25%`, `35%`, `50%`).
  - Right card sits directly alongside Nearest Expiry for **Bulk Near-Expiry Clearance Discounts** (`POST /api/partner/inventory/near-expiry-discount` across 30/60/90-day windows) and **Store-Wide Default Discount (`%`)** management.
- **3-Month Expiry Notification Popup & AI Out-of-Stock Restock Advisor (`/partner/dashboard`):**
  - Automatically displays a month-by-month **3-Month Expiry Alert Popup** (`Month 1 <=30d`, `Month 2: 31–60d`, `Month 3: 61–90d`) on dashboard load with total at-risk stock value and 1-click 30% clearance discounting.
  - **`GET /api/partner/ai-insights`:** Analyzes depleted (`0`-unit) batches, low-stock items, and unstocked catalog demand to generate prioritized **AI Out-of-Stock & Restock Recommendations** with suggested reorder quantities and 1-click Quick Restock.
- **1-Hour Pickup Hold Redemption & KYC Management (`/partner/holds`, `/partner/kyc`):**
  - Accept, inspect attached customer prescriptions, reject, or complete holds with automatic inventory deduction and Schedule H/H1 audit logging.
  - Manage Form 20/21 Drug License credentials, Pharmacist Registration ID, store open status, and live GPS store pin coordinates.

### 3. `(admin)` State FDA / Drug Inspector Portal
- **Shop Verification Gate (`/admin/verify-shops`):** Inspect uploaded Form 20/21 licenses and Pharmacist registrations to **Approve (`verified`)** or **Suspend (`suspended`)** shops in real time.
- **Banned / Spurious NSQ Drug Enforcement (`/admin/banned-drugs`, `/admin/compliance`):** Publish CDSCO Gazette FDC bans or NSQ batch recalls (`bannedDrugs`), scan retail inventories automatically, confiscate prohibited/NSQ stock across pharmacies, and review immutable compliance logs.
- **Geospatial Heatmap & AI Compliance Audit (`/admin/analytics`):** Zone-level risk & inventory density telemetry (`GET /api/admin/analytics/heatmap`) plus live verification (`GET /api/admin/ai-audit`) ensuring `0` non-OTC violations in the Symptom Assistant.

---

## 💻 Backend Technology & Persistence

| Layer | Technology | Details |
| :--- | :--- | :--- |
| **Runtime** | **Node.js (v18+ / v20+)** | Native ES Modules (`"type": "module"`), built-in `fetch` for Gemini REST calls |
| **Web Server** | **Express.js 4.19.2** | Modular RBAC routes, SSE streaming, `/uploads` static serving, SPA fallback |
| **Auth & Security** | **HMAC-SHA256 JWT + Cookies** | `backend/middleware/auth.js` (`signJwt`, `authenticateJwt`, `requireRole`, `requireOwnedShop`) |
| **File Persistence** | **JSON Relational Mirror (`backend/db/store.js`)** | Automatic disk flush (`backend/db/medishop_db.json`) after every successful mutating request (`DB_FILE` configurable for tests) |
| **Spatial Engine** | **Haversine + PostGIS SQL Mirror** | Sub-millisecond distance & radial queries mirroring PostgreSQL `ST_DWithin` / `ST_Distance` |
| **File Uploads** | **Multer 1.4.5-lts.1** | Validated multipart image/PDF ingestion (`10 MB` limit, `.jpg`, `.png`, `.webp`, `.pdf`) |
| **Frontend Stack** | **React 18.3.1 + Vite 5.3.1 + Tailwind CSS 3.4.4** | Split-view Leaflet map, QR code generation (`qrcode.react`), icons (`lucide-react`), clean silent Clinical Teal UI |

---

## 🌐 External APIs, Maps & Third-Party Services

1. **Google Gemini 2.5 Flash Vision API (`generativelanguage.googleapis.com`):**
   - Powers `POST /api/ocr/extract` for both **Mode A (`prescription`)** and **Mode B (`distributor_bill`)** using structured JSON output (`responseMimeType: "application/json"` + `responseSchema`).
   - Requires `process.env.GEMINI_API_KEY` configured on the server; returns explicit HTTP `503` user-facing error banners when unconfigured rather than failing silently.
2. **OpenStreetMap & Leaflet (`react-leaflet` v4 / `leaflet` v1.9.4):**
   - Renders interactive nearby verified pharmacy pins, customer GPS marker, and live radius rings (`1 km`, `3 km`, `5 km`, `10 km`).
3. **PostgreSQL 15+ & PostGIS Production Schema (`backend/db/migrations/`):**
   - Full relational SQL + Row-Level Security (RLS) + `GEOGRAPHY(Point, 4326)` GIST index scripts ready for Supabase / managed PostgreSQL deployment.

---

## 📚 Complete REST API Reference

### Auth & Session
- `GET /api/health` — System health and architecture version
- `POST /api/auth/register` — Register `customer` or `shop_owner` (new shops default to `verification_status: 'pending'`)
- `POST /api/auth/login` — Authenticate by phone / drug license / FDA badge ID
- `POST /api/auth/logout` — Clear auth session cookie
- `GET /api/auth/demo-accounts` — List seeded demo accounts across all 3 roles
- `GET /api/auth/me` — Retrieve authenticated profile, shop metadata, and role default redirect

### Customer Portal (`(customer)`)
- `GET /api/customer/medicines` — Search non-banned medicines & generic bioequivalent alternatives (`q`, `category`, `schedule`)
- `GET /api/customer/shops` — List verified open pharmacies within `radius_km`
- `GET /POST /api/shops/nearby` — PostGIS-aligned spatial lookup (`user_lat`, `user_lng`, `radius_meters`, `medicine_ids[]`)
- `POST /api/customer/basket/estimate` — Single-store optimal basket price & fulfillment ranking
- `POST /api/ocr/extract` — Unified Vision AI OCR endpoint (`mode: 'prescription'` for customers; `mode: 'distributor_bill'` for shop owners)
- `POST /api/customer/prescription-ocr` — Legacy sample Rx parser
- `POST /api/customer/holds` — Create 1-hour counter pickup hold (enforces Rx upload for Schedule `H`/`H1`/`X`)
- `GET /api/customer/holds` — List customer's active & past holds
- `GET /api/customer/reviews/:shopId` & `POST /api/customer/reviews` — Verified store feedback

### OTC Symptom Triage Chatbot (`(customer)` & FDA Audit)
- `GET /api/chat/sessions` — Customer chat history & doctor consultation tickets
- `POST /api/chat/triage` — 5-step clinical triage & OTC recommendation engine (SSE + JSON)
- `POST /api/chat/basket-add` — Validate & push OTC items directly to customer basket
- `POST /api/chat/consult` — Escalate triage summary to Registered Medical Practitioner queue
- `GET /api/admin/ai-audit` — Verify zero Schedule `H`/`H1`/`X` violations across chat logs

### Pharmacy Partner Portal (`(partner)`)
- `GET /api/partner/shop` — Owned pharmacy profile, stock KPIs, 3-month expiry alerts, AI restock recommendations, and compliance logs
- `GET /api/partner/ai-insights` — Detailed 3-month month-by-month expiry breakdown and AI out-of-stock reorder suggestions
- `PUT /api/partner/kyc` — Update Form 20/21 license, open status, `flat_store_discount`, and `lat`/`lng`
- `GET /api/partner/medicines-catalog` — Master catalog lookup
- `GET /POST /api/partner/inventory` — View & add isolated batches (sorted nearest-expiry first)
- `PUT /DELETE /api/partner/inventory/:itemId` — Update qty/discount/expiry or remove owned batch
- `POST /api/partner/inventory/near-expiry-discount` — Bulk apply clearance discount % across batches expiring within `days_threshold` days
- `POST /api/partner/inventory/bulk-upsert` — Human-in-the-loop OCR distributor bill commit (matched on `shop_id + medicine_id + batch_no`)
- `POST /api/partner/inventory/upload-csv` — Sync sample POS ERP CSV batches
- `POST /api/partner/invoice/ocr` & `POST /api/partner/invoice/commit` — Legacy sample distributor invoice ingestion
- `GET /api/partner/holds` & `PATCH /api/partner/holds/:holdId/status` — Manage incoming pickup holds & log Schedule H/H1 dispenses

### State FDA / Drug Inspector Portal (`(admin)`)
- `GET /api/admin/shops` — List all pharmacies with KYC & stock compliance summaries
- `PATCH /api/admin/shops/:shopId/verification` — Approve (`verified`) or suspend (`suspended`) pharmacies
- `GET /api/admin/compliance` — System-wide audit logs & flagged inventory inspection
- `POST /api/admin/shops/:shopId/confiscate` — Confiscate flagged/NSQ batches from a pharmacy
- `GET /POST /DELETE /api/admin/banned-drugs` — Manage banned FDC formulations & NSQ batch alerts
- `GET /api/admin/analytics/heatmap` — Zone-level compliance & risk analytics

---

## 🗄 Database Schema & PostGIS Migrations

SQL migration scripts in `backend/db/migrations/`:
1. `001_multi_tenant_rbac_postgis.sql` — Core RBAC tables (`users`, `shops` with `GEOGRAPHY(Point, 4326)`, `medicines`, `shop_inventory`, `pickup_holds`, `compliance_logs`, `banned_drugs`, `reviews`) and RLS policies.
2. `002_otc_triage_chatbot.sql` — `chat_sessions`, `chat_messages`, and `doctor_consults` schema.
3. `003_nearby_shops_postgis_rpc.sql` — Spatial RPC function (`ST_DWithin` / `ST_Distance`) for verified open pharmacies.
4. `004_auth_profile_trigger_and_indore_seed.sql` — Auth signup profile trigger and Indore, MP seed records.

---

## 🚀 Installation, Environment & Running Locally

### 1. Prerequisites
- **Node.js v18+ or v20+**
- **Google Gemini API Key** (required for live Vision AI OCR on `/api/ocr/extract`)

### 2. Install Dependencies
```bash
# Root & dependencies
cd backend
npm install

cd ../frontend
npm install
cd ..
```

### 3. Configure Environment Variable (Optional for Dev, Required for Live Vision OCR)
Set `GEMINI_API_KEY` before starting the backend so `POST /api/ocr/extract` can analyze uploaded prescription and distributor bill images/PDFs:
```powershell
# Windows PowerShell
$env:GEMINI_API_KEY="your_google_gemini_api_key"
```
```bash
# macOS / Linux
export GEMINI_API_KEY="your_google_gemini_api_key"
```

### 4. Build Frontend & Start Unified Server
```bash
npm run build:frontend
npm start
```
Open **`http://localhost:5000`** (if port `5000` is in use, the server automatically retries `5001+`).

### 5. Development Mode (Hot Reloading)
```bash
# Terminal 1: Express API Server
npm run dev:backend

# Terminal 2: Vite Dev Server (http://localhost:5173, proxies /api/* -> :5000)
npm run dev:frontend
```

---

## 🧪 Automated Verification & Integration Tests

Run the full 13-suite API integration suite covering registration persistence, RBAC guards, admin verification gate, Indore PostGIS nearby queries, 1-hour holds, OTC 5-step chatbot (including weight & Diabetes/BP checks and `0` non-OTC violations), Vision OCR validation & partner bulk upsert, and near-expiry clearance discounts:

```bash
# Start backend in one terminal (or use the test script against a running server)
npm start

# In a second terminal:
npm run test:api
```

---

## 📁 Project Directory Layout

```
medishop/
├── .gitignore
├── package.json
├── README.md
│
├── backend/
│   ├── package.json
│   ├── server.js                              # Unified RBAC Express server, Vision OCR, Triage & Spatial APIs
│   ├── test_api.js                            # 13-suite automated API & RBAC test runner
│   ├── middleware/
│   │   └── auth.js                            # JWT signing/verification & role/tenant middleware
│   ├── db/
│   │   ├── store.js                           # File-backed database persistence helper
│   │   └── migrations/                        # PostgreSQL + PostGIS + RLS SQL migrations (001–004)
│   └── uploads/                               # Uploaded prescription previews (/uploads/*)
│
└── frontend/
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── index.html
    └── src/
        ├── App.jsx                            # Root RBAC router & shared cart/prescription state
        ├── index.css                          # Clinical Teal & Clean Slate Tailwind theme utilities
        ├── main.jsx
        ├── utils/
        │   └── api.js                         # Auth token storage & FormData-safe apiFetch wrapper
        ├── components/
        │   ├── CartoonMascots.jsx             # Doctor cartoon mascot for bottom-left AI widget
        │   ├── Navbar.jsx                     # Role-aware navigation bar
        │   ├── UnifiedAuthPortal.jsx          # Unified login/signup + live GPS shop registration
        │   ├── map/
        │   │   └── NearbyShopsMap.tsx         # Client-only Leaflet + OpenStreetMap spatial map
        │   └── ocr/
        │       ├── BillOcrReviewModal.jsx     # Partner distributor bill Vision OCR review modal
        │       └── PrescriptionOcrModal.jsx   # Customer prescription Vision OCR + salt swap modal
        └── portals/
            ├── customer/                      # SearchView, BasketView, HoldsView, SymptomAssistant, CustomerLayout
            ├── partner/                       # PartnerDashboardView, PartnerInventoryView, PartnerHoldsView, PartnerKycView, PartnerLayout
            └── admin/                         # ComplianceView, VerifyShopsView, AnalyticsView, AdminLayout
```

---

## ⚖️ Regulatory & Legal Framework

1. **Drugs and Cosmetics Act, 1940 & Rules, 1945:** Form 20/21 verification gates, Schedule `H` / `H1` prescription attachment enforcement, digital Schedule H1 dispensing logs, and State FDA banned-drug confiscation workflows.
2. **Telemedicine Practice Guidelines (India):** The AI Symptom Assistant strictly operates on `OTC` catalog drugs only, mandates 5-step safety triage (Age, Weight, Duration/Severity, Diabetes/BP/Other Diseases, Allergies), and halts self-care recommendations in favor of Doctor Consultation on clinical red flags.
3. **DPDP Act 2023:** Role-scoped data visibility, explicit upload handling, and consent-driven location discovery.

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

---

*GitHub Repository:* [Nitin-1947/MediShop](https://github.com/Nitin-1947/MediShop)
